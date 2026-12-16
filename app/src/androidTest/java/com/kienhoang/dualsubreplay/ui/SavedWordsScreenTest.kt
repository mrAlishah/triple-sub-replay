package com.kienhoang.dualsubreplay.ui

import android.content.Context
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import com.kienhoang.dualsubreplay.R
import com.kienhoang.dualsubreplay.data.*
import com.kienhoang.dualsubreplay.ui.theme.DualSubTheme
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.util.UUID

class SavedWordsScreenTest {
    @get:Rule val compose = createComposeRule()

    @Test
    fun firstWordReplacesTheEmptyGuideWithReviewControls() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val name = "first-word-${UUID.randomUUID()}.db"
        val repository = VocabularyRepository(context, name)
        val preferences = context.getSharedPreferences("dual_sub_preferences", Context.MODE_PRIVATE)
        val oldTheme = preferences.getString(APP_COLOR_THEME_PREFERENCE, null)
        val visible = androidx.compose.runtime.mutableStateOf(true)
        try {
            compose.setContent { DualSubTheme { if (visible.value) SavedWordsScreen(repository, {}, {}, {}) } }
            val search = context.getString(R.string.practice_search_label)
            val export = context.getString(R.string.practice_transfer_export)
            val save = context.getString(R.string.word_card_save_to_practice)
            compose.onNodeWithText(context.getString(R.string.practice_transfer_import)).assertIsDisplayed()
            saveUiEvidence("practice-first-word")
            compose.onNodeWithText(save, substring = true).assertIsDisplayed()
            compose.onNodeWithText(context.getString(R.string.practice_translate), substring = true).assertIsDisplayed()
            compose.onNodeWithText(search).assertDoesNotExist()
            compose.onNodeWithText(export).assertDoesNotExist()
            compose.onNodeWithTag("practice_words").assertDoesNotExist()
            compose.runOnIdle { preferences.edit().putString(APP_COLOR_THEME_PREFERENCE, AppColorThemeOption.LIGHT.key).commit() }
            compose.waitForIdle()
            saveUiEvidence("practice-first-word-light")

            val selection =
                LearningWordSelection(
                    AnalyzedToken("learn", 0, 5, PartOfSpeech.VERB),
                    "en",
                    "vi",
                    "abcdefghijk",
                    SubtitleSegment(1, 1000, 3000, "Learn a word", "Học một từ"),
                    false,
                )
            runBlocking { repository.save(savedWordFrom(selection, "học", false)) }
            compose.waitUntil(5_000) { compose.onAllNodesWithTag("practice_words").fetchSemanticsNodes().isNotEmpty() }
            compose.onNodeWithText(search).assertIsDisplayed()
            compose.onNodeWithText(export).assertIsDisplayed()
            compose.onNodeWithTag("practice_words").assertIsEnabled()
            compose.onNodeWithText(save, substring = true).assertDoesNotExist()
        } finally {
            compose.runOnIdle { visible.value = false }
            compose.waitForIdle()
            preferences.edit().putString(APP_COLOR_THEME_PREFERENCE, oldTheme).commit()
            repository.close()
            context.deleteDatabase(name)
        }
    }

    @Test fun practiceRevealsMeaningAndPersistsRatingWithoutAnyClips() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val name = "vocabulary-ui-${UUID.randomUUID()}.db"
        val repository = VocabularyRepository(context, name)
        val visible = androidx.compose.runtime.mutableStateOf(true)
        val word =
            savedWordFrom(
                LearningWordSelection(
                    AnalyzedToken("learn", 0, 5, PartOfSpeech.VERB),
                    "en",
                    "vi",
                    "dQw4w9WgXcQ",
                    SubtitleSegment(1, 1000, 3000, "Learn a word", "Học một từ"),
                    false,
                ),
                "học",
                false,
            )
        runBlocking { repository.save(word) }
        try {
            compose.setContent { DualSubTheme { if (visible.value) SavedWordsScreen(repository, {}, {}, {}) } }
            compose.waitForIdle()
            // The page rises in; let it settle before the screenshot.
            compose.mainClock.advanceTimeBy(PAGE_ENTER_MILLIS + 100L)
            compose.waitForIdle()
            saveUiEvidence("saved-words")
            compose.onNodeWithTag("practice_words").performClick()
            compose.onNodeWithTag("review_meaning").assertDoesNotExist()
            // Speaker buttons as on the Anki card: the word and its line on the front, then the meaning and translation.
            compose.onNodeWithTag("practice_pronounce").assertIsDisplayed()
            compose.onNodeWithTag("practice_play_line").assertIsDisplayed()
            compose.onNodeWithTag("practice_read_translation").assertDoesNotExist()
            compose.onNodeWithTag("reveal_meaning").performClick()
            compose.onNodeWithTag("review_meaning").assertTextEquals("học")
            compose.onNodeWithTag("practice_read_meaning").assertIsDisplayed()
            compose.onNodeWithTag("practice_read_translation").assertIsDisplayed()
            compose.onNodeWithTag("play_online_clip").assertDoesNotExist()
            compose.onNodeWithTag("play_offline_clip").assertDoesNotExist()
            saveUiEvidence("word-practice")
            compose.onNodeWithTag("review_good").performScrollTo().performClick()
            compose.waitUntil(5000) { repository.words.value.single().intervalMs == 3 * DAY_MS }
            compose.onNodeWithTag("practice_complete").assertIsDisplayed()
            assertTrue(
                repository.words.value
                    .single()
                    .dueAt > System.currentTimeMillis(),
            )
        } finally {
            // Dispose the screen before closing the isolated test database.
            compose.runOnIdle { visible.value = false }
            compose.waitForIdle()
            repository.close()
            context.deleteDatabase(name)
        }
    }

    private fun saved(
        id: String,
        text: String,
        videoId: String?,
        title: String?,
    ) = SavedWord(id, text, null, "de", "en", "meaning $text", "sentence", null, videoId, 1000, 3000, false, false, sourceTitle = title)

    @Test fun sourceFilterNarrowsTheListAndTheDueQueueAndTitlesCanBeCorrected() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val name = "vocabulary-ui-${UUID.randomUUID()}.db"
        val repository = VocabularyRepository(context, name)
        val visible = androidx.compose.runtime.mutableStateOf(true)
        runBlocking {
            repository.save(saved("a1", "Eins", "aaaaaaaaaaa", "Lesson"))
            repository.save(saved("a2", "Zwei", "aaaaaaaaaaa", "Lesson"))
            repository.save(saved("b1", "Drei", "bbbbbbbbbbb", "Lesson"))
            repository.save(saved("u1", "Vier", null, null))
        }
        try {
            compose.setContent { DualSubTheme { if (visible.value) SavedWordsScreen(repository, {}, {}, {}) } }
            compose.waitUntil(5000) { compose.onAllNodesWithTag("saved_word_u1").fetchSemanticsNodes().isNotEmpty() }
            compose.onNodeWithTag("source_filter").performClick()
            compose.onNodeWithTag("source_search").performTextInput("lesson")
            compose.onNodeWithTag("source_v:aaaaaaaaaaa").assertExists()
            compose.onNodeWithTag("source_v:bbbbbbbbbbb").assertExists()
            compose.onNodeWithTag("source_unknown").assertDoesNotExist()
            compose.onNodeWithTag("source_v:aaaaaaaaaaa").performClick()
            compose.onNodeWithTag("saved_word_a1").assertExists()
            compose.onNodeWithTag("saved_word_a2").assertExists()
            compose.onNodeWithTag("saved_word_b1").assertDoesNotExist()
            compose.onNodeWithTag("saved_word_u1").assertDoesNotExist()
            saveUiEvidence("saved-words-source-filter")
            compose.onNodeWithTag("practice_words").performClick()
            repeat(2) {
                compose.onNodeWithTag("practice_source").assertExists()
                compose.onNodeWithTag("reveal_meaning").performClick()
                compose.onNodeWithTag("review_good").performScrollTo().performClick()
                compose.waitForIdle()
            }
            compose.waitUntil(5000) {
                repository.words.value
                    .filter { it.videoId == "aaaaaaaaaaa" }
                    .all { it.intervalMs == 3 * DAY_MS }
            }
            compose.onNodeWithTag("practice_complete").assertIsDisplayed()
            assertTrue(
                repository.words.value
                    .filter { it.id in setOf("b1", "u1") }
                    .all { it.intervalMs == 0L && it.dueAt == 0L },
            )
            compose.onNodeWithText("Back to saved words").performClick()
            compose.onNodeWithTag("saved_word_a1").performClick()
            compose.onNodeWithTag("source_title_field").performTextReplacement("Renamed lesson")
            compose.onNodeWithTag("save_source_title").performScrollTo().performClick()
            compose.waitUntil(
                5000,
            ) {
                repository.words.value
                    .filter { it.videoId == "aaaaaaaaaaa" }
                    .all { it.sourceTitle == "Renamed lesson" }
            }
            assertEquals(
                "Lesson",
                repository.words.value
                    .first { it.id == "b1" }
                    .sourceTitle,
            )
        } finally {
            compose.runOnIdle { visible.value = false }
            compose.waitForIdle()
            repository.close()
            context.deleteDatabase(name)
        }
    }

    @Test fun closingAWordComesBackToItsPlaceInTheList() {
        // rim3l, Discussion #313: the list went back to the top after a word far down was opened and closed.
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val name = "vocabulary-ui-${UUID.randomUUID()}.db"
        val repository = VocabularyRepository(context, name)
        val visible = androidx.compose.runtime.mutableStateOf(true)
        val words =
            (1..40).map { n ->
                val text = "word$n"
                val selection =
                    LearningWordSelection(
                        AnalyzedToken(text, 0, text.length, PartOfSpeech.NOUN),
                        "en",
                        "vi",
                        "dQw4w9WgXcQ",
                        SubtitleSegment(n.toLong(), n * 1_000L, n * 1_000L + 900, "$text here", "từ $n"),
                        false,
                    )
                savedWordFrom(selection, "từ $n", false)
            }
        runBlocking { words.forEach { repository.save(it) } }
        try {
            compose.setContent { DualSubTheme { if (visible.value) SavedWordsScreen(repository, {}, {}, {}) } }
            compose.waitUntil(5000) { repository.words.value.size == 40 }
            // The list shows the words in the repository's order, so item 30 is the 31st word there.
            val shownId = repository.words.value[30].id
            compose.onNodeWithTag("saved_words_list").performScrollToIndex(30)
            compose.onNodeWithTag("saved_word_$shownId").performClick()
            compose.onNodeWithTag("saved_word_back").performClick()
            compose.waitForIdle()
            compose.onNodeWithTag("saved_word_$shownId").assertIsDisplayed()
            saveUiEvidence("saved-words-keeps-its-place")
        } finally {
            compose.runOnIdle { visible.value = false }
            compose.waitForIdle()
            repository.close()
            context.deleteDatabase(name)
        }
    }

    @Test fun onlineExampleShowsAFloatingReturnBarAndComesBack() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val name = "vocabulary-ui-${UUID.randomUUID()}.db"
        val repository = VocabularyRepository(context, name)
        val visible = androidx.compose.runtime.mutableStateOf(true)
        val played = mutableListOf<String>()
        val selection =
            LearningWordSelection(
                AnalyzedToken("due", 30, 33, PartOfSpeech.ADJECTIVE),
                "en",
                "vi",
                "dQw4w9WgXcQ",
                SubtitleSegment(1, 1000, 3000, "So just make sure you do your due diligence on", "Hãy thẩm định kỹ"),
                false,
            )
        val word = savedWordFrom(selection, "quá hạn", true)
        runBlocking { repository.save(word) }
        try {
            compose.setContent {
                DualSubTheme { if (visible.value) SavedWordsScreen(repository, { played += it.id }, {}, {}) }
            }
            compose.waitForIdle()
            compose.onNodeWithTag("practice_words").performClick()
            compose.onNodeWithTag("reveal_meaning").performClick()
            compose.onNodeWithTag("play_online_clip").performScrollTo()
            compose.onNodeWithTag("play_online_clip").performClick()
            compose.waitForIdle()
            assertEquals(listOf(word.id), played)
            compose.onNodeWithTag("online_example_bar").assertIsDisplayed()
            compose.onNodeWithTag("return_to_words").assertIsDisplayed()
            saveUiEvidence("online-example-return-bar")
            compose.onNodeWithTag("return_to_words").performClick()
            compose.mainClock.advanceTimeBy(PAGE_ENTER_MILLIS + 100L)
            compose.waitForIdle()
            compose.onNodeWithTag("online_example_bar").assertDoesNotExist()
            compose.onNodeWithTag("review_meaning").assertTextEquals("quá hạn")
        } finally {
            compose.runOnIdle { visible.value = false }
            compose.waitForIdle()
            repository.close()
            context.deleteDatabase(name)
        }
    }
}
