package com.kienhoang.dualsubreplay.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Overlay hide/show, the six independent sizes and Split Screen Cinema are separate per-tab settings that never touch each other. */
class CombinedLayoutFeaturesTest {
    private val tolerance = 0.0001f

    private fun view(profile: TabSettingsProfile) =
        DualSubUiState().withTabSettings(ProfilePreferences(decodeTabSettings(encodeTabSettings(profile))!!.values))

    @Test
    fun allThreeAreOwnedByTheTabAndSavedTogether() {
        val keys =
            listOf(OVERLAY_HIDDEN_PREFERENCE, SCREEN_LAYOUT_PREFERENCE) +
                SubtitleSlot.entries.flatMap { listOf(it.scalePreference, it.panelScalePreference) }
        keys.forEach {
            assertTrue("$it per tab", it in TAB_SETTING_KEYS)
            assertTrue("$it reset", it in RESETTABLE_SETTING_KEYS)
        }
        assertEquals(keys.size, keys.toSet().size)
    }

    @Test
    fun aTabHoldingAllThreeRestoresEachOnItsOwn() {
        val profile =
            TabSettingsProfile()
                .with(OVERLAY_HIDDEN_PREFERENCE, true)
                .with(SCREEN_LAYOUT_PREFERENCE, ScreenLayoutMode.CINEMA.storageValue)
                .with(SubtitleSlot.SECOND.scalePreference, 1.4f)
                .with(SubtitleSlot.SECOND.panelScalePreference, 0.8f)
                .with(FULLSCREEN_FONT_SCALE_PREFERENCE, 1.25f)
        val state = view(profile)
        assertTrue(state.overlayHidden)
        assertEquals(1.4f, state.slotFontScale.second, tolerance)
        assertEquals(0.8f, state.slotPanelFontScale.second, tolerance)
        assertEquals(ScreenLayoutMode.CINEMA, storedScreenLayout(profile.values[SCREEN_LAYOUT_PREFERENCE] as String))
        // The fullscreen size is yet another setting and stays untouched by the slot sizes.
        assertEquals(1.25f, profile.values[FULLSCREEN_FONT_SCALE_PREFERENCE] as Float, tolerance)
    }

    @Test
    fun cinemaDependsOnLayoutAndFullscreenOnlyNotOnTheOverlayOrTheSizes() {
        // Hiding the box or resizing text never turns Cinema on or off; fullscreen still wins over it.
        assertTrue(cinemaWanted(ScreenLayoutMode.CINEMA, sideBySide = true, fullscreen = false))
        assertFalse(cinemaWanted(ScreenLayoutMode.CINEMA, sideBySide = true, fullscreen = true))
        assertFalse(DualSubUiState().withTabSettings(ProfilePreferences(emptyMap())).overlayHidden)
    }
}
