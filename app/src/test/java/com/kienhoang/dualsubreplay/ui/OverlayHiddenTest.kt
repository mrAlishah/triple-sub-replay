package com.kienhoang.dualsubreplay.ui

import com.kienhoang.dualsubreplay.data.FORK_SETTING_SPECS
import com.kienhoang.dualsubreplay.data.SettingScope
import com.kienhoang.dualsubreplay.data.SettingType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Hiding the box on the video: it is a per-tab setting that leaves the panel, the lines and the subtitle slots alone. */
class OverlayHiddenTest {
    @Test
    fun theBoxIsShownUntilThePersonHidesIt() {
        assertFalse(DualSubUiState().overlayHidden)
        assertFalse(DualSubUiState().withTabSettings(ProfilePreferences(emptyMap())).overlayHidden)
    }

    @Test
    fun aTabProfileRestoresTheHiddenBoxAndNothingElseChanges() {
        val profile = TabSettingsProfile().with(OVERLAY_HIDDEN_PREFERENCE, true).with("font_scale", 1.2f)
        val restored = decodeTabSettings(encodeTabSettings(profile))!!
        val state = DualSubUiState().withTabSettings(ProfilePreferences(restored.values))
        assertTrue(state.overlayHidden)
        // Hiding is not closing: the panel flag and the closed-by-person flag are not touched.
        assertTrue(state.subtitlePanelVisible)
        assertFalse(state.subtitlesClosedByUser)
        assertEquals(1.2f, state.fontScale, 0.0001f)
    }

    @Test
    fun eachTabKeepsItsOwnChoiceAndANewTabFollowsTheDefault() {
        val hidden = TabSettingsProfile().with(OVERLAY_HIDDEN_PREFERENCE, true)
        val other = TabSettingsProfile()
        assertTrue(DualSubUiState().withTabSettings(ProfilePreferences(hidden.values)).overlayHidden)
        assertFalse(DualSubUiState().withTabSettings(ProfilePreferences(other.values)).overlayHidden)
        // A tab without a value has none stored, so it shows the box like the factory default.
        assertNull(decodeTabSettings(encodeTabSettings(other))!!.values[OVERLAY_HIDDEN_PREFERENCE])
    }

    @Test
    fun theSettingIsPerTabResetAndBackedUp() {
        assertTrue(OVERLAY_HIDDEN_PREFERENCE in TAB_SETTING_KEYS)
        assertTrue(OVERLAY_HIDDEN_PREFERENCE in RESETTABLE_SETTING_KEYS)
        val spec = FORK_SETTING_SPECS.getValue(OVERLAY_HIDDEN_PREFERENCE)
        assertEquals(SettingScope.SHARE, spec.scope)
        assertEquals(SettingType.BOOLEAN, spec.type)
    }

    @Test
    fun theBubbleKeepsItsOwnPositionPerTab() {
        assertTrue(COLLAPSED_CC_HORIZONTAL_POSITION_PREFERENCE in TAB_SETTING_KEYS)
        assertTrue(COLLAPSED_CC_VERTICAL_POSITION_PREFERENCE in TAB_SETTING_KEYS)
    }
}
