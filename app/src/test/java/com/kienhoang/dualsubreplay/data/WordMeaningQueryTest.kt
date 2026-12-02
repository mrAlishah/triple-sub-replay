package com.kienhoang.dualsubreplay.data

import org.junit.Assert.assertEquals
import org.junit.Test

/** The verb the sentence means is what every meaning language translates, not the word's own reading. */
class WordMeaningQueryTest {
    private fun token(
        text: String,
        meaningQuery: String? = null,
    ) = AnalyzedToken(text, 0, text.length, PartOfSpeech.NOUN, meaningQuery = meaningQuery)

    private fun selection(
        token: AnalyzedToken,
        parts: List<AnalyzedToken> = listOf(token),
    ) = LearningWordSelection(token, "ja", "en", null, null, false, parts)

    @Test
    fun aSingleWordTranslatesItsMeaningQuery() {
        assertEquals("降る", selection(token("降り", "降る")).meaningQuery())
    }

    @Test
    fun aWordWithoutOneTranslatesItsOwnText() {
        assertEquals("雨", selection(token("雨")).meaningQuery())
    }

    @Test
    fun aPhraseTranslatesWhatWasTapped() {
        val verb = token("降り", "降る")
        assertEquals("降り", selection(verb, listOf(verb, token("始めた"))).meaningQuery())
    }
}
