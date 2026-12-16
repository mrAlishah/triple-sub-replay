package com.kienhoang.dualsubreplay.ui

import com.kienhoang.dualsubreplay.data.FORK_SETTING_SPECS
import com.kienhoang.dualsubreplay.data.SettingScope
import com.kienhoang.dualsubreplay.data.SettingType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The fullscreen overlay's own font size, the auto-hide timing and where the setting lives. */
class FullscreenOverlayControlsTest {
    private val tolerance = 0.0001f

    private fun up(scale: Float) = steppedFullscreenFontScale(scale, 1)

    private fun down(scale: Float) = steppedFullscreenFontScale(scale, -1)

    @Test
    fun eachPressMovesTheScaleByExactlyFivePercentagePoints() {
        assertEquals(1.05f, up(1.0f), tolerance)
        assertEquals(1.10f, up(up(1.0f)), tolerance)
        assertEquals(1.05f, down(up(up(1.0f))), tolerance)
        assertEquals(1.00f, down(down(up(up(1.0f)))), tolerance)
    }

    @Test
    fun manyPressesNeverDrift() {
        var scale = 1.0f
        repeat(8) { scale = up(scale) }
        assertEquals(1.40f, scale, tolerance)
        repeat(8) { scale = down(scale) }
        assertEquals(1.00f, scale, tolerance)
    }

    @Test
    fun theSafeLimitsStopTheScaleAndDisableTheButton() {
        assertEquals(MAX_FONT_SCALE, up(MAX_FONT_SCALE), tolerance)
        assertFalse(canStepFullscreenFontScale(MAX_FONT_SCALE, 1))
        assertTrue(canStepFullscreenFontScale(MAX_FONT_SCALE, -1))
        assertEquals(MIN_FONT_SCALE, down(MIN_FONT_SCALE), tolerance)
        assertFalse(canStepFullscreenFontScale(MIN_FONT_SCALE, -1))
        assertTrue(canStepFullscreenFontScale(MIN_FONT_SCALE, 1))
        // Climbing from the middle ends exactly on the limit, never past it.
        var scale = 1.0f
        repeat(40) { scale = up(scale) }
        assertEquals(MAX_FONT_SCALE, scale, tolerance)
        repeat(60) { scale = down(scale) }
        assertEquals(MIN_FONT_SCALE, scale, tolerance)
    }

    @Test
    fun aNormalScaleBetweenTheStepsStillMovesByFivePoints() {
        assertEquals(1.02f, up(0.97f), tolerance)
        assertEquals(0.92f, down(0.97f), tolerance)
    }

    @Test
    fun withNothingSavedFullscreenLooksAsItAlwaysDidAndAfterThatItIsIndependent() {
        // Existing users: nothing is stored, so the fullscreen size is the normal one, unchanged.
        assertEquals(1.3f, fullscreenFontScale(saved = null, normal = 1.3f), tolerance)
        // The first press stores a value; the normal scale can then move without moving it.
        val stored = up(fullscreenFontScale(saved = null, normal = 1.3f))
        assertEquals(1.35f, stored, tolerance)
        assertEquals(1.35f, fullscreenFontScale(saved = stored, normal = 1.0f), tolerance)
        assertEquals(1.35f, fullscreenFontScale(saved = stored, normal = 1.8f), tolerance)
    }

    @Test
    fun aSavedScaleOutsideTheSafeLimitsIsBroughtBackInside() {
        assertEquals(MAX_FONT_SCALE, fullscreenFontScale(saved = 9f, normal = 1f), tolerance)
        assertEquals(MIN_FONT_SCALE, fullscreenFontScale(saved = 0.1f, normal = 1f), tolerance)
        assertEquals(DEFAULT_FONT_SCALE, fullscreenFontScale(saved = Float.NaN, normal = 1f), tolerance)
    }

    @Test
    fun slotsKeepTheirRelativeSizesWhateverTheFullscreenScale() {
        val slots = SlotFontScale(original = 1.0f, second = 1.2f, third = 0.8f)
        listOf(1.0f, 1.35f, MAX_FONT_SCALE, MIN_FONT_SCALE).forEach { fullscreen ->
            // The overlay draws each slot at the scale times the slot's own multiplier.
            val drawn = SubtitleSlot.entries.associateWith { fullscreen * slots[it] }
            assertEquals(1.2f, drawn.getValue(SubtitleSlot.SECOND) / drawn.getValue(SubtitleSlot.ORIGINAL), tolerance)
            assertEquals(0.8f, drawn.getValue(SubtitleSlot.THIRD) / drawn.getValue(SubtitleSlot.ORIGINAL), tolerance)
        }
    }

    @Test
    fun theBarStaysWhileHeldOrAButtonHasFocusAndHidesEightSecondsAfter() {
        assertEquals(8_000L, FULLSCREEN_CONTROLS_HIDE_MS)
        assertNull(fullscreenControlsHideDelayMs(held = true, focused = false, lastActivityMs = 0, nowMs = 60_000))
        assertNull(fullscreenControlsHideDelayMs(held = false, focused = true, lastActivityMs = 0, nowMs = 60_000))
        assertEquals(8_000L, fullscreenControlsHideDelayMs(held = false, focused = false, lastActivityMs = 1_000, nowMs = 1_000))
        // Each interaction (a mouse movement, a press) restarts the 8 s: what is left counts from the last one.
        assertEquals(7_000L, fullscreenControlsHideDelayMs(held = false, focused = false, lastActivityMs = 1_000, nowMs = 2_000))
        assertEquals(5_500L, fullscreenControlsHideDelayMs(held = false, focused = false, lastActivityMs = 1_000, nowMs = 3_500))
        assertEquals(0L, fullscreenControlsHideDelayMs(held = false, focused = false, lastActivityMs = 1_000, nowMs = 9_000))
    }

    @Test
    fun theSettingIsPerTabResetBackedUpAndLeavesTheNormalScaleAlone() {
        assertTrue(FULLSCREEN_FONT_SCALE_PREFERENCE in TAB_SETTING_KEYS)
        assertTrue(FULLSCREEN_FONT_SCALE_PREFERENCE in RESETTABLE_SETTING_KEYS)
        val spec = FORK_SETTING_SPECS.getValue(FULLSCREEN_FONT_SCALE_PREFERENCE)
        assertEquals(SettingScope.SHARE, spec.scope)
        assertEquals(SettingType.FLOAT, spec.type)
        // A tab profile carries it next to the normal scale, each its own value, through its saved text.
        val profile = TabSettingsProfile().with("font_scale", 1.0f).with(FULLSCREEN_FONT_SCALE_PREFERENCE, 1.25f)
        val restored = decodeTabSettings(encodeTabSettings(profile))!!
        assertEquals(1.0f, restored.values["font_scale"] as Float, tolerance)
        assertEquals(1.25f, restored.values[FULLSCREEN_FONT_SCALE_PREFERENCE] as Float, tolerance)
        // A tab that never pressed has no value of its own, so it keeps following the normal scale.
        assertNull(
            decodeTabSettings(encodeTabSettings(TabSettingsProfile().with("font_scale", 1.4f)))!!.values[FULLSCREEN_FONT_SCALE_PREFERENCE],
        )
    }

    @Test
    fun theBoxScaleIsPerTabResetBackedUpIndependentAndStartsFromTheGlobalSize() {
        assertTrue(OVERLAY_FONT_SCALE_PREFERENCE in TAB_SETTING_KEYS)
        assertTrue(OVERLAY_FONT_SCALE_PREFERENCE in RESETTABLE_SETTING_KEYS)
        val spec = FORK_SETTING_SPECS.getValue(OVERLAY_FONT_SCALE_PREFERENCE)
        assertEquals(SettingScope.SHARE, spec.scope)
        assertEquals(SettingType.FLOAT, spec.type)
        // Nothing stored: the box keeps the global size, so existing users see no change.
        assertEquals(1.3f, fullscreenFontScale(saved = null, normal = 1.3f), tolerance)
        // The first press stores a value; the global size (the transcript's) then moves without moving the box.
        val stored = up(fullscreenFontScale(saved = null, normal = 1.3f))
        assertEquals(1.35f, fullscreenFontScale(saved = stored, normal = 1.0f), tolerance)
        // Its own value next to the fullscreen one and the global one, each through the tab's saved text.
        val profile =
            TabSettingsProfile()
                .with("font_scale", 1.0f)
                .with(FULLSCREEN_FONT_SCALE_PREFERENCE, 1.25f)
                .with(OVERLAY_FONT_SCALE_PREFERENCE, 1.6f)
        val restored = decodeTabSettings(encodeTabSettings(profile))!!
        assertEquals(1.0f, restored.values["font_scale"] as Float, tolerance)
        assertEquals(1.25f, restored.values[FULLSCREEN_FONT_SCALE_PREFERENCE] as Float, tolerance)
        assertEquals(1.6f, restored.values[OVERLAY_FONT_SCALE_PREFERENCE] as Float, tolerance)
        // A tab that never pressed has none, so it keeps following the global size.
        assertNull(
            decodeTabSettings(encodeTabSettings(TabSettingsProfile().with("font_scale", 1.4f)))!!.values[OVERLAY_FONT_SCALE_PREFERENCE],
        )
    }
}
