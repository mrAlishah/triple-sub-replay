package com.kienhoang.dualsubreplay.ui

import android.content.SharedPreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update

/**
 * Fork-owned (see docs/development/fork-customizations.md, FC-01): saves and publishes the per-slot subtitle
 * settings of Triple subtitles. [AppViewModel] keeps its public setters and only delegates here, so upstream
 * changes to the ViewModel do not touch this logic.
 */
internal class TripleSlotSettings(
    private val preferences: SharedPreferences,
    private val state: MutableStateFlow<DualSubUiState>,
) {
    fun setEnabled(enabled: Boolean) {
        preferences.edit().putBoolean(TRIPLE_SUBTITLES_PREFERENCE, enabled).apply()
        state.update { it.copy(tripleSubtitlesEnabled = enabled) }
    }

    fun setThirdLanguage(language: String) {
        val normalized = storedThirdLanguage(language)
        val recent = rememberRecentLanguage(state.value.recentThirdLanguages, state.value.thirdLanguage, normalized)
        preferences
            .edit()
            .putString(THIRD_LANGUAGE_PREFERENCE, normalized)
            .putString(RECENT_THIRD_LANGUAGES_PREFERENCE, encodeRecentLanguages(recent))
            .apply()
        state.update { it.copy(thirdLanguage = normalized, recentThirdLanguages = recent) }
    }

    fun setRtl(
        slot: SubtitleSlot,
        rtl: Boolean,
    ) {
        preferences.edit().putBoolean(slot.rtlPreference, rtl).apply()
        state.update { it.copy(slotRtl = it.slotRtl.with(slot, rtl)) }
    }

    /** Moves a slot one place up or down in the display order; its identity and settings stay put. */
    fun move(
        slot: SubtitleSlot,
        delta: Int,
    ) {
        val order = state.value.subtitleOrder.moved(slot, delta)
        preferences.edit().putString(SUBTITLE_ORDER_PREFERENCE, order.serializedOrder()).apply()
        state.update { it.copy(subtitleOrder = order) }
    }

    fun setAlignment(
        slot: SubtitleSlot,
        alignment: SubtitleAlignment,
    ) {
        preferences.edit().putString(slot.alignmentPreference, alignment.storageValue).apply()
        state.update { it.copy(slotAlignment = it.slotAlignment.with(slot, alignment)) }
    }

    fun setFontScale(
        slot: SubtitleSlot,
        scale: Float,
    ) {
        val safe = normalizeSlotScale(scale)
        // The panel must not follow the box from now on: keep what it shows before the box changes.
        val editor = preferences.edit()
        panelScalesToFreeze(preferences).forEach { (key, value) -> editor.putFloat(key, value) }
        editor.putFloat(slot.scalePreference, safe).apply()
        state.update { it.copy(slotFontScale = it.slotFontScale.with(slot, safe)) }
    }

    fun setPanelFontScale(
        slot: SubtitleSlot,
        scale: Float,
    ) {
        val safe = normalizeSlotScale(scale)
        preferences.edit().putFloat(slot.panelScalePreference, safe).apply()
        state.update { it.copy(slotPanelFontScale = it.slotPanelFontScale.with(slot, safe)) }
    }

    /** Back to 100% for the three slots of the transcript panel, or of the box on the video; the other is left as it is. */
    fun resetFontScales(panel: Boolean) {
        val editor = preferences.edit()
        if (panel) {
            SubtitleSlot.entries.forEach { editor.putFloat(it.panelScalePreference, 1f) }
            editor.apply()
            state.update { it.copy(slotPanelFontScale = SlotFontScale()) }
        } else {
            panelScalesToFreeze(preferences).forEach { (key, value) -> editor.putFloat(key, value) }
            SubtitleSlot.entries.forEach { editor.remove(it.scalePreference) }
            editor.apply()
            state.update { it.copy(slotFontScale = SlotFontScale()) }
        }
    }
}
