package com.kienhoang.dualsubreplay.ui

import com.kienhoang.dualsubreplay.assistant.AI_TRANSLATION_EFFORTS_FROZEN_PREFERENCE
import com.kienhoang.dualsubreplay.assistant.AiSetting
import com.kienhoang.dualsubreplay.assistant.aiTranslationChoiceKeys
import com.kienhoang.dualsubreplay.assistant.aiTranslationEffortFrozenKeys
import com.kienhoang.dualsubreplay.data.FORK_SETTING_SPECS
import com.kienhoang.dualsubreplay.data.SettingScope
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Subtitle translation thinking is its own setting: where its keys live, and what can and cannot change it. */
class AiTranslationThinkingKeysTest {
    @Test
    fun theFrozenLevelsAreGlobalNotPerTabAndTheMarkerIsNeverASetting() {
        val frozen = aiTranslationEffortFrozenKeys()
        assertTrue(frozen.isNotEmpty())
        // A tab swaps its own keys in and out; a frozen fallback inside that swap would vanish with it.
        assertTrue(frozen.none { it in TAB_SETTING_KEYS })
        assertTrue(AI_TRANSLATION_EFFORTS_FROZEN_PREFERENCE !in TAB_SETTING_KEYS)
        // The levels a tab picks are per tab, as the model is.
        assertTrue(aiTranslationChoiceKeys().filter { it.startsWith("ai_translation_effort_") }.all { it in TAB_SETTING_KEYS })
    }

    @Test
    fun resetClearsTheFrozenLevelsButNotTheMarker() {
        assertTrue(RESETTABLE_SETTING_KEYS.containsAll(aiTranslationEffortFrozenKeys()))
        assertTrue(AI_TRANSLATION_EFFORTS_FROZEN_PREFERENCE !in RESETTABLE_SETTING_KEYS)
    }

    @Test
    fun backupsKeepTheFrozenLevelsAndNeverMoveTheMarker() {
        aiTranslationEffortFrozenKeys().forEach { assertEquals(it, SettingScope.BACKUP, FORK_SETTING_SPECS[it]?.scope) }
        assertEquals(SettingScope.NEVER, FORK_SETTING_SPECS[AI_TRANSLATION_EFFORTS_FROZEN_PREFERENCE]?.scope)
        aiTranslationChoiceKeys().forEach { assertEquals(it, SettingScope.BACKUP, FORK_SETTING_SPECS[it]?.scope) }
    }

    @Test
    fun theAssistantHasNoToolForSubtitleTranslationThinking() {
        val names = AiSetting.entries.map { it.name }
        assertTrue(names.toString(), names.none { "TRANSLATION" in it && ("THINKING" in it || "EFFORT" in it) })
    }
}
