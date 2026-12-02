package com.kienhoang.dualsubreplay.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class PanelRowTapTest {
    @Test
    fun theTvPlayButtonPlaysAndPausesInsteadOfOpeningTheWords() {
        var plays = 0
        var words = 0
        panelPlayTap(tvLayout = true, reveal = null, replay = { plays++ })()
        assertEquals(1, plays)
        assertEquals(0, words)
        panelWordsTap(tvLayout = true, reveal = null, openTvWords = { words++ })!!()
        assertEquals(1, words)
        assertEquals(1, plays)
    }

    @Test
    fun aHiddenListeningLineIsShownBeforeAnythingElse() {
        var revealed = 0
        panelPlayTap(tvLayout = true, reveal = { revealed++ }, replay = { error("must not play") })()
        assertEquals(1, revealed)
        assertNull(panelWordsTap(tvLayout = true, reveal = {}, openTvWords = {}))
    }

    @Test
    fun aPhoneKeepsReplayAndHasNoWordsButton() {
        var plays = 0
        panelPlayTap(tvLayout = false, reveal = null, replay = { plays++ })()
        assertEquals(1, plays)
        assertNull(panelWordsTap(tvLayout = false, reveal = null, openTvWords = {}))
        assertNotNull(panelWordsTap(tvLayout = true, reveal = null, openTvWords = {}))
    }
}
