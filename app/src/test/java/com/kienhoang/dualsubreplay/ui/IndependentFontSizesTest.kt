package com.kienhoang.dualsubreplay.ui

import com.kienhoang.dualsubreplay.data.FORK_SETTING_SPECS
import com.kienhoang.dualsubreplay.data.SettingScope
import com.kienhoang.dualsubreplay.data.SettingType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The video box and the transcript panel each have their own size per slot (six values), kept per tab. */
class IndependentFontSizesTest {
    private val tolerance = 0.0001f

    private fun prefs(vararg values: Pair<String, Any>) = ProfilePreferences(mapOf(*values))

    @Test
    fun anUpgradedUserSeesTheSamePanelSizeAsBefore() {
        // Before this change one saved value drove both, so a panel without its own value follows the box.
        val saved = prefs(SubtitleSlot.SECOND.scalePreference to 1.3f, SubtitleSlot.THIRD.scalePreference to 0.8f)
        val panel = storedSlotPanelFontScale(saved)
        assertEquals(1f, panel.original, tolerance)
        assertEquals(1.3f, panel.second, tolerance)
        assertEquals(0.8f, panel.third, tolerance)
        assertEquals(1.3f, storedSlotFontScale(saved).second, tolerance)
    }

    @Test
    fun aSavedPanelSizeWinsOverTheBoxSize() {
        val saved = prefs(SubtitleSlot.ORIGINAL.scalePreference to 1.5f, SubtitleSlot.ORIGINAL.panelScalePreference to 0.9f)
        assertEquals(0.9f, storedSlotPanelFontScale(saved).original, tolerance)
        assertEquals(1.5f, storedSlotFontScale(saved).original, tolerance)
    }

    @Test
    fun changingTheBoxFirstSavesWhatThePanelShowsSoTheyPartForGood() {
        val before = mutableMapOf<String, Any>(SubtitleSlot.SECOND.scalePreference to 1.3f)
        val frozen = panelScalesToFreeze(ProfilePreferences(before))
        // Every slot without a panel value gets the size it shows now.
        assertEquals(SubtitleSlot.entries.map { it.panelScalePreference }.toSet(), frozen.keys)
        assertEquals(1.3f, frozen.getValue(SubtitleSlot.SECOND.panelScalePreference), tolerance)
        assertEquals(1f, frozen.getValue(SubtitleSlot.ORIGINAL.panelScalePreference), tolerance)
        before.putAll(frozen)
        before[SubtitleSlot.SECOND.scalePreference] = 0.7f
        assertEquals(0.7f, storedSlotFontScale(ProfilePreferences(before)).second, tolerance)
        assertEquals(1.3f, storedSlotPanelFontScale(ProfilePreferences(before)).second, tolerance)
        // Nothing is left to freeze once every slot has its own value.
        assertTrue(panelScalesToFreeze(ProfilePreferences(before)).isEmpty())
    }

    @Test
    fun theSixValuesAreTabSettingsResetBackedUpAndKeepTheSafeLimits() {
        SubtitleSlot.entries.forEach { slot ->
            listOf(slot.scalePreference, slot.panelScalePreference).forEach { key ->
                assertTrue("$key per tab", key in TAB_SETTING_KEYS)
                assertTrue("$key reset", key in RESETTABLE_SETTING_KEYS)
                assertEquals(SettingScope.SHARE, FORK_SETTING_SPECS.getValue(key).scope)
                assertEquals(SettingType.FLOAT, FORK_SETTING_SPECS.getValue(key).type)
            }
        }
        assertEquals(SLOT_SCALE_MAX, normalizeSlotScale(9f), tolerance)
        assertEquals(SLOT_SCALE_MIN, normalizeSlotScale(0.1f), tolerance)
    }

    @Test
    fun eachTabHoldsItsOwnSixValuesAndAProfileRestoresThemApart() {
        val one =
            SubtitleSlot.entries.fold(TabSettingsProfile()) { p, slot ->
                p.with(slot.scalePreference, 1.2f).with(slot.panelScalePreference, 0.8f)
            }
        val two = TabSettingsProfile().with(SubtitleSlot.THIRD.panelScalePreference, 1.5f)
        val restoredOne = decodeTabSettings(encodeTabSettings(one))!!
        val view = DualSubUiState().withTabSettings(ProfilePreferences(restoredOne.values))
        SubtitleSlot.entries.forEach {
            assertEquals(1.2f, view.slotFontScale[it], tolerance)
            assertEquals(0.8f, view.slotPanelFontScale[it], tolerance)
        }
        // The other tab's profile is a different object: its panel size is its own and its boxes follow the factory size.
        val other = DualSubUiState().withTabSettings(ProfilePreferences(two.values))
        assertEquals(1.5f, other.slotPanelFontScale.third, tolerance)
        assertEquals(1f, other.slotFontScale.third, tolerance)
        assertEquals(1f, other.slotPanelFontScale.original, tolerance)
    }

    @Test
    fun theFullscreenBoxSizeIsAnotherSettingAndIsNotMixedIn() {
        // The fullscreen size replaces the text size for the box; the slot sizes are applied once on top, never here.
        assertEquals(1.25f, fullscreenFontScale(null, 1.25f), tolerance)
        assertEquals(1.4f, fullscreenFontScale(1.4f, 1.25f), tolerance)
        assertTrue(FULLSCREEN_FONT_SCALE_PREFERENCE !in SubtitleSlot.entries.map { it.panelScalePreference })
    }
}
