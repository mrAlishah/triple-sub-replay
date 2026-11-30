package com.kienhoang.dualsubreplay.ui

import com.kienhoang.dualsubreplay.data.SubtitleSegment
import com.kienhoang.dualsubreplay.data.SubtitleStore
import com.kienhoang.dualsubreplay.translation.Translated
import com.kienhoang.dualsubreplay.translation.TranslationOrigin
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.nio.file.Files

/** Subtitle 2's loop: a failed request is tried again, and rows it already translated are not asked for again. */
class ThirdLineRetryTest {
    private val rows = List(200) { SubtitleSegment(it.toLong(), it * 3400L, (it + 1) * 3400L, "Caption $it") }

    private class Shown(
        val lines: Map<Long, String>,
        val origins: Map<Long, TranslationOrigin>,
    )

    @Test
    fun aFailedRequestIsTriedAgainAfterTheWaitWithoutASeek() =
        runBlocking {
            withStore { store ->
                val requests = MutableStateFlow(CaptionPlaybackRequest(0, paused = false, enabled = true))
                val shown = MutableStateFlow(Shown(emptyMap(), emptyMap()))
                var calls = 0
                val job =
                    launch {
                        runThirdLanguageTracked(
                            store,
                            requests,
                            { text ->
                                if (++calls == 1) throw IllegalStateException("offline")
                                Translated("third: $text", TranslationOrigin.GOOGLE)
                            },
                            retryAfterFailureMs = 50,
                        ) { lines, origins -> shown.value = Shown(lines, origins) }
                    }
                try {
                    val ready = withTimeout(5000) { shown.first { it.lines[0L] != null } }
                    assertEquals("third: Caption 0", ready.lines[0L])
                    assertTrue("asked again after the failure", calls >= 2)
                } finally {
                    job.cancelAndJoin()
                }
            }
        }

    @Test
    fun withoutARetryAFailedRequestStaysFailedUntilTheNextAttempt() =
        runBlocking {
            withStore { store ->
                val requests = MutableStateFlow(CaptionPlaybackRequest(0, paused = false, enabled = true))
                val shown = MutableStateFlow(Shown(emptyMap(), emptyMap()))
                var calls = 0
                val job =
                    launch {
                        runThirdLanguageTracked(
                            store,
                            requests,
                            {
                                calls++
                                throw IllegalStateException("offline")
                            },
                        ) { lines, origins -> shown.value = Shown(lines, origins) }
                    }
                try {
                    kotlinx.coroutines.delay(300)
                    assertEquals(1, calls)
                    assertNull(shown.value.lines[0L])
                } finally {
                    job.cancelAndJoin()
                }
            }
        }

    @Test
    fun rowsTranslatedBeforeASeekComeBackWithTheirWriterAndAreNotAskedAgain() =
        runBlocking {
            withStore { store ->
                val requests = MutableStateFlow(CaptionPlaybackRequest(0, paused = false, enabled = true))
                val shown = MutableStateFlow(Shown(emptyMap(), emptyMap()))
                val kept = KeptTranslations()
                val asked = mutableMapOf<String, Int>()
                val job =
                    launch {
                        runThirdLanguageTracked(
                            store,
                            requests,
                            { text ->
                                asked[text] = (asked[text] ?: 0) + 1
                                Translated("third: $text", TranslationOrigin.GOOGLE)
                            },
                            known = kept::get,
                            retryAfterFailureMs = THIRD_LINE_RETRY_MS,
                        ) { lines, origins ->
                            kept.remember(lines, origins)
                            shown.value = Shown(lines, origins)
                        }
                    }
                try {
                    withTimeout(5000) { shown.first { it.lines[0L] != null } }
                    requests.value = requests.value.copy(timeMs = 300_000, seekGeneration = 1)
                    withTimeout(5000) { shown.first { it.lines.keys.any { id -> id >= 80L } && it.lines[0L] == null } }
                    requests.value = requests.value.copy(timeMs = 0, seekGeneration = 2)
                    val back = withTimeout(5000) { shown.first { it.lines[0L] != null } }
                    assertEquals("third: Caption 0", back.lines[0L])
                    assertEquals(TranslationOrigin.GOOGLE, back.origins[0L])
                    assertEquals(1, asked["Caption 0"])
                } finally {
                    job.cancelAndJoin()
                }
            }
        }

    @Test
    fun keptTranslationsIgnoreBlankLinesAndKeepEachRowsOrigin() {
        val kept = KeptTranslations()
        kept.remember(mapOf(1L to "a", 2L to " "), mapOf(1L to TranslationOrigin.ON_DEVICE))
        assertEquals("a", kept.get(1L)?.text)
        assertEquals(TranslationOrigin.ON_DEVICE, kept.get(1L)?.origin)
        assertNull(kept.get(2L))
        assertNull(KeptTranslations().get(1L))
    }

    @Test
    fun cancellingTheRunEndsARetryWaitAndNoRequestFollows() =
        runBlocking {
            withStore { store ->
                val requests = MutableStateFlow(CaptionPlaybackRequest(0, paused = false, enabled = true))
                var calls = 0
                val failed = CompletableDeferred<Unit>()
                val job =
                    launch {
                        runThirdLanguageTracked(
                            store,
                            requests,
                            {
                                calls++
                                failed.complete(Unit)
                                throw IOException("down")
                            },
                            retryAfterFailureMs = 60_000L,
                        ) { _, _ -> }
                    }
                withTimeout(5000) { failed.await() }
                delay(200)
                withTimeout(2000) { job.cancelAndJoin() }
                val atCancel = calls
                delay(300)
                assertEquals(atCancel, calls)
                assertTrue(job.isCancelled)
            }
        }

    private suspend fun withStore(block: suspend (SubtitleStore) -> Unit) {
        val directory = Files.createTempDirectory("third-line-retry-test").toFile()
        try {
            SubtitleStore.create(directory, rows).use { block(it) }
        } finally {
            directory.deleteRecursively()
        }
    }
}
