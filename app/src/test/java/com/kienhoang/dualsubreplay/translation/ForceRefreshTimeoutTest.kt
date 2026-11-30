package com.kienhoang.dualsubreplay.translation

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.IOException
import java.io.InterruptedIOException

/**
 * Re-translate with AI: a request for several sentences that timed out is asked again as its two halves, once;
 * what is shown stays until a reply is whole, and a failure says what was already replaced.
 */
class ForceRefreshTimeoutTest {
    private class Model(
        private val onAsk: (ids: List<Int>, number: Int) -> String,
    ) : AiTranslationModel {
        override val scope = "fake/model"
        val asked = mutableListOf<Int>()

        override suspend fun ask(
            system: String,
            user: String,
            onText: (String) -> Unit,
        ): String {
            val ids = Regex("\"id\":(\\d+)").findAll(user).map { it.groupValues[1].toInt() }.toList()
            asked += ids.size
            return onAsk(ids, asked.size)
        }
    }

    private val texts = List(4) { "Sentence number $it." }

    private fun reply(
        ids: List<Int>,
        word: String,
    ) = """{"sentences":[${ids.joinToString(",") { "{\"id\":$it,\"rows\":[\"$word $it.\"]}" }}]}"""

    private suspend fun seededTranslator(): AiSubtitleTranslator {
        val translator = AiSubtitleTranslator(cacheDirectory = null, now = { 0L })
        translator.translateAll(Model { ids, _ -> reply(ids, "Old") }, "en", "vi", texts)
        return translator
    }

    private suspend fun AiSubtitleTranslator.shown(
        model: AiTranslationModel,
        index: Int,
    ) = cachedTranslation(model, "en", "vi", texts[index])

    @Test fun aTimedOutRefreshIsAskedAsTwoHalvesAndReplacesEverySentence() =
        runBlocking {
            val translator = seededTranslator()
            val progress = mutableListOf<Int>()
            val model = Model { ids, number -> if (number == 1) throw InterruptedIOException("timeout") else reply(ids, "New") }
            val replaced = translator.forceTranslate(model, "en", "vi", texts) { done, _ -> progress += done }
            assertEquals(4, replaced)
            assertEquals(listOf(4, 2, 2), model.asked)
            assertEquals(listOf(2, 4), progress)
            texts.indices.forEach { assertTrue(translator.shown(model, it)!!.startsWith("New")) }
            // The timeout that was answered by halves did not put the AI to rest: the next ask goes out at once.
            val next = Model { ids, _ -> reply(ids, "Next") }
            translator.translateAll(next, "en", "vi", listOf("Another sentence."))
            assertEquals(listOf(1), next.asked)
        }

    @Test fun aTimeoutWrappedByTheChatClientIsAlsoHalved() =
        runBlocking {
            val translator = seededTranslator()
            val model =
                Model { ids, number ->
                    if (number == 1) throw IOException("The AI took too long", InterruptedIOException("timeout")) else reply(ids, "New")
                }
            assertEquals(4, translator.forceTranslate(model, "en", "vi", texts))
            assertEquals(listOf(4, 2, 2), model.asked)
        }

    @Test fun aRefreshThatTimesOutAgainIsNotSplitFurtherAndKeepsTheOldTranslations() =
        runBlocking {
            val translator = seededTranslator()
            val model = Model { _, _ -> throw InterruptedIOException("timeout") }
            try {
                translator.forceTranslate(model, "en", "vi", texts)
                fail("expected the timeout to be reported")
            } catch (_: InterruptedIOException) {
            }
            // One request, then its first half; the second half is not tried after the first failed, and nothing loops.
            assertEquals(listOf(4, 2), model.asked)
            texts.indices.forEach { assertTrue(translator.shown(model, it)!!.startsWith("Old")) }
        }

    @Test fun aFailureOfTheSecondHalfKeepsAndReportsTheFirstHalf() =
        runBlocking {
            val translator = seededTranslator()
            val progress = mutableListOf<Int>()
            val model =
                Model { ids, number ->
                    if (number == 2) reply(ids, "New") else throw InterruptedIOException("timeout")
                }
            try {
                translator.forceTranslate(model, "en", "vi", texts) { done, _ -> progress += done }
                fail("expected the second half to fail")
            } catch (_: InterruptedIOException) {
            }
            assertEquals(listOf(4, 2, 2), model.asked)
            assertEquals(listOf(2), progress)
            assertTrue(translator.shown(model, 0)!!.startsWith("New"))
            assertTrue(translator.shown(model, 1)!!.startsWith("New"))
            assertTrue(translator.shown(model, 2)!!.startsWith("Old"))
            assertTrue(translator.shown(model, 3)!!.startsWith("Old"))
        }

    @Test fun aRefusedKeyIsNeverTakenForATimeout() =
        runBlocking {
            val translator = seededTranslator()
            val model = Model { _, _ -> throw IOException("HTTP 401: the key was refused") }
            try {
                translator.forceTranslate(model, "en", "vi", texts)
                fail("expected the refusal to be reported")
            } catch (error: IOException) {
                assertEquals("HTTP 401: the key was refused", error.message)
            }
            assertEquals(listOf(4), model.asked)
            texts.indices.forEach { assertTrue(translator.shown(model, it)!!.startsWith("Old")) }
        }

    @Test fun aSingleSentenceThatTimesOutIsNotSplit() =
        runBlocking {
            val translator = AiSubtitleTranslator(cacheDirectory = null, now = { 0L })
            val model = Model { _, _ -> throw InterruptedIOException("timeout") }
            try {
                translator.forceTranslate(model, "en", "vi", listOf("One."))
                fail("expected the timeout to be reported")
            } catch (_: InterruptedIOException) {
            }
            assertEquals(listOf(1), model.asked)
        }
}
