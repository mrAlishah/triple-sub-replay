package com.kienhoang.dualsubreplay.ui

import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import com.kienhoang.dualsubreplay.R
import com.kienhoang.dualsubreplay.data.AnalyzedToken
import com.kienhoang.dualsubreplay.data.CefrLevel
import com.kienhoang.dualsubreplay.data.EnglishIpa
import com.kienhoang.dualsubreplay.data.EnglishMorphology
import com.kienhoang.dualsubreplay.data.LearningWordSelection
import com.kienhoang.dualsubreplay.data.PartOfSpeech
import com.kienhoang.dualsubreplay.data.SavedWord
import com.kienhoang.dualsubreplay.data.validClipRange
import com.kienhoang.dualsubreplay.data.wordReading
import com.kienhoang.dualsubreplay.ui.theme.IconButton
import com.kienhoang.dualsubreplay.ui.theme.TextButton
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Locale

@Composable
internal fun WordLearningDialog(
    selection: LearningWordSelection,
    autoPronounce: Boolean,
    onTranslateWord: suspend () -> String,
    onSave: suspend (meaning: String, online: Boolean, meanings: Map<String, String>) -> Unit,
    onSpeak: () -> Unit,
    speechMessage: String?,
    onDismiss: () -> Unit,
    existingWord: SavedWord? = null,
    onSpeechSettings: (() -> Unit)? = null,
    onSpeakPart: (AnalyzedToken) -> Unit = {},
    onTranslateMeaning: suspend (language: String) -> String = { "" },
    deck: String? = null,
    namedDecks: List<String> = emptyList(),
    onDeckChange: ((String?) -> Unit)? = null,
    onMeaningInContext: suspend () -> ContextMeaning = { ContextMeaning.None },
    /** More → Word card settings: opens Settings at Word learning; hidden when null. */
    onOpenSettings: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val word =
        remember(selection) {
            WordMeaningState(existingWord?.meaning.orEmpty(), readMeaningInContextFirst(context), readDictionaryMeaningShown(context))
        }
    val saving = remember(selection) { WordSaving(saved = existingWord != null) }
    val extras = remember(selection) { ExtraMeanings(existingWord?.meanings.orEmpty(), onTranslateMeaning) { saving.saved = false } }
    var characterPage by remember(selection) { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val canClip = validClipRange(selection.videoId, selection.segment?.startMs ?: -1, selection.segment?.endMs ?: -1)
    // Settings → Flashcards & Anki → Video example for saved words; a saved word keeps its own choice.
    val studySettings by rememberStudySettings()
    val send = rememberWordCardSend(selection)
    // The setting is where the card's own Online example box starts; the box changes it for this word.
    var onlineChoice by remember(selection) { mutableStateOf(existingWord?.online ?: studySettings.savedWordVideoExample) }
    val online = onlineChoice && canClip
    val tools = LocalStudyTools.current

    fun cardWord() = wordForSendTo(selection, word.saved, extras, online, tools)

    LaunchedEffect(selection) {
        extras.loadMissing(selection.extraMeaningLanguages)
    }
    LaunchedEffect(selection) {
        if (autoPronounce) onSpeak()
        if (existingWord == null) word.load(onTranslateWord, onMeaningInContext) else word.loading = false
    }
    val save: () -> Unit = {
        saving.saving = true
        scope.launch {
            try {
                onSave(word.saved, online, extras.texts.toMap())
                saving.saved = true
                word.error = null
                // Also send saved words (off by default): Save to Practice sends the card too.
                val card = cardWord()
                if (send != null && send.sendsOnSave && !send.isSent(card)) send.start(card)
            } catch (cancel: CancellationException) {
                throw cancel
            } catch (_: Exception) {
                word.error = R.string.practice_save_failed
            } finally {
                saving.saving = false
            }
        }
    }
    Dialog(onDismissRequest = onDismiss) {
        Surface(
            modifier = Modifier.testTag("word_learning_dialog"),
            shape = RoundedCornerShape(24.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            tonalElevation = 6.dp,
        ) {
            Column(Modifier.heightIn(max = 560.dp)) {
                Column(
                    Modifier
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState())
                        .padding(start = 20.dp, end = 8.dp, top = 8.dp, bottom = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    WordCardHeader(selection.token.text, onSpeak, onDismiss)
                    Column(Modifier.padding(end = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        val openCharacter = characterPage
                        if (openCharacter != null) {
                            CharacterPage(openCharacter, selection, onBack = { characterPage = null }, onAskedAi = onDismiss)
                            return@Column
                        }
                        WordMeaningSection(word, selection, enabled = !saving.saving) { saving.saved = false }
                        ExtraMeaningPanels(extras, selection.extraMeaningLanguages, enabled = !saving.saving)
                        WordCardDetails(selection, speechMessage, onSpeechSettings)
                        CharacterSection(selection) { characterPage = it }
                        GrammarExplanations(selection)
                        if (canClip) {
                            OnlineExampleChoice(selection, onlineChoice) {
                                onlineChoice = it
                                saving.saved = false
                            }
                        }
                        // The deck shows once there is more than the language's own deck to pick.
                        if (onDeckChange != null && (namedDecks.isNotEmpty() || deck != null)) {
                            DeckChip(
                                deck,
                                selection.wordLanguage,
                                namedDecks,
                                { onDeckChange(it).also { saving.saved = false } },
                                enabled = !saving.saving,
                            )
                        }
                        if (selection.isPhrase) WordByWord(selection.parts, onSpeakPart)
                    }
                }
                if (characterPage == null) {
                    WordCardBottom(selection, word, saving, send, cardWord(), extras.loading.isNotEmpty(), save, onDismiss, onOpenSettings)
                }
            }
        }
    }
}

/** A lookup slower than this counts as failed, so one stuck language never holds Save back. */
private const val LOOKUP_TIMEOUT_MS = 20_000L

/**
 * Meanings in the other subtitle languages: each loads, fails and is edited on its own, keyed by language
 * code. [translate] looks one language up; [onChanged] runs whenever a text arrives or is edited.
 */
private class ExtraMeanings(
    initial: Map<String, String>,
    private val translate: suspend (String) -> String,
    private val onChanged: () -> Unit,
) {
    val texts = mutableStateMapOf<String, String>().apply { putAll(initial) }
    val loading = mutableStateListOf<String>()
    val failed = mutableStateListOf<String>()
    private val savedLanguages = initial.keys.toList()

    /** The texts of the languages now selected, so a language dropped from the subtitle slots is not sent. */
    fun activeTexts(selection: LearningWordSelection): Map<String, String> = texts.filterKeys { it in selection.extraMeaningLanguages }

    /** The [selected] languages in slot order, then any other language the saved word already has a meaning in. */
    fun languages(selected: List<String>): List<String> = selected + (savedLanguages - selected.toSet())

    fun edit(
        language: String,
        text: String,
    ) {
        texts[language] = text
        onChanged()
    }

    /** Looks up, all at once, every one of [languages] that has no text yet. */
    suspend fun loadMissing(languages: List<String>) =
        coroutineScope {
            languages.filter { it !in texts }.forEach { language -> launch { lookUp(language) } }
        }

    /** A failure or a blank reply marks only this language as failed; the others are untouched. */
    suspend fun lookUp(language: String) {
        failed.remove(language)
        loading.add(language)
        try {
            val text = withTimeoutOrNull(LOOKUP_TIMEOUT_MS) { translate(language).trim() }
            if (text.isNullOrEmpty()) failed.add(language) else edit(language, text)
        } catch (cancel: CancellationException) {
            throw cancel
        } catch (_: Exception) {
            failed.add(language)
        } finally {
            loading.remove(language)
        }
    }
}

/** Whether the word card's word is being saved, or was saved. */
@Stable
private class WordSaving(
    saved: Boolean,
) {
    var saved by mutableStateOf(saved)
    var saving by mutableStateOf(false)
}

/** The bar under the card's scrolling part, always in view, and the lines under it. */
@Composable
private fun WordCardBottom(
    selection: LearningWordSelection,
    word: WordMeaningState,
    saving: WordSaving,
    send: WordCardSend?,
    card: SavedWord,
    extrasLoading: Boolean,
    onSave: () -> Unit,
    onDismiss: () -> Unit,
    onOpenSettings: (() -> Unit)?,
) {
    val known = knownWordToggle(selection)
    HorizontalDivider(Modifier.padding(horizontal = 20.dp))
    Column(Modifier.padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        WordCardActionBar(
            save =
                when {
                    saving.saving -> SaveToPracticeState.SAVING
                    saving.saved -> SaveToPracticeState.SAVED
                    else -> SaveToPracticeState.READY
                },
            saveEnabled = !word.loading && !extrasLoading,
            onSave = onSave,
            askAi = askAiAboutLine(selection, onAsked = onDismiss),
            anki =
                send?.takeIf { it.showsButton }?.let { shown ->
                    { modifier ->
                        WordCardAnkiButton(
                            shown,
                            card,
                            enabled = word.saved.isNotBlank() && !extrasLoading,
                            modifier = modifier,
                        )
                    }
                },
            known = known,
            onOpenSettings = onOpenSettings,
        )
        WordCardStatus(saved = saving.saved, send = send, word = card, known = known)
    }
}

/** The word card's meaning: the dictionary meaning, the AI's meaning in the sentence, and what is saved. */
@Stable
private class WordMeaningState(
    existing: String,
    /** Settings → Word learning → Show first: the meaning in the sentence (default) or the dictionary meaning. */
    val contextFirst: Boolean = true,
    /** False with Show first → Only the meaning in this sentence. */
    val withDictionary: Boolean = true,
) {
    var meaning by mutableStateOf(existing)

    /** The meaning in the sentence (see WordMeaningInContext.kt); cleared once the learner edits the meaning. */
    var inContext by mutableStateOf<String?>(null)
    var contextLoading by mutableStateOf(false)
    var contextNoKey by mutableStateOf(false)
    var loading by mutableStateOf(true)
    var error by mutableStateOf<Int?>(null)

    val saved: String get() = combinedMeaning(inContext, meaning, contextFirst, withDictionary)

    fun edit(text: String) {
        meaning = text
        inContext = null
    }

    /** The dictionary meaning shows as soon as it arrives; the AI's meaning in the sentence follows. */
    suspend fun load(
        translate: suspend () -> String,
        meaningInContext: suspend () -> ContextMeaning,
    ) = coroutineScope {
        launch {
            contextLoading = true
            when (val found = meaningInContext()) {
                is ContextMeaning.Found -> inContext = found.text
                ContextMeaning.NoKey -> contextNoKey = true
                ContextMeaning.None -> Unit
            }
            contextLoading = false
        }
        try {
            meaning = translate()
        } catch (cancel: CancellationException) {
            throw cancel
        } catch (_: Exception) {
            error = R.string.practice_word_translation_unavailable
        } finally {
            loading = false
        }
    }
}

@Composable
private fun ExtraMeaningPanels(
    extras: ExtraMeanings,
    selected: List<String>,
    enabled: Boolean,
) {
    val scope = rememberCoroutineScope()
    extras.languages(selected).forEach { language ->
        val busy = language in extras.loading
        MeaningPanel(
            meaning = extras.texts[language].orEmpty(),
            language = languageDisplayName(language, currentInterfaceLocale()),
            loading = busy,
            enabled = enabled && !busy,
            onChange = { extras.edit(language, it) },
            tagSuffix = "_$language",
        )
        if (language in extras.failed) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    stringResource(R.string.practice_word_translation_unavailable),
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.weight(1f),
                )
                TextButton(onClick = { scope.launch { extras.lookUp(language) } }, modifier = Modifier.testTag("retry_meaning_$language")) {
                    Text(stringResource(R.string.practice_meaning_retry))
                }
            }
        }
    }
}

@Composable
private fun WordMeaningSection(
    word: WordMeaningState,
    selection: LearningWordSelection,
    enabled: Boolean,
    onEdited: () -> Unit,
) {
    MeaningPanel(
        meaning = word.meaning,
        language = languageDisplayName(selection.meaningLanguage, currentInterfaceLocale()),
        loading = word.loading,
        enabled = !word.loading && enabled,
        onChange = {
            word.edit(it)
            onEdited()
        },
        inContext = word.inContext,
        contextLoading = word.contextLoading,
        contextFirst = word.contextFirst,
        withDictionary = word.withDictionary,
    )
    if (word.contextNoKey) {
        Text(
            stringResource(R.string.practice_meaning_in_sentence_no_key),
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.testTag("meaning_in_context_no_key"),
        )
    }
    word.error?.let { Text(stringResource(it), color = MaterialTheme.colorScheme.error) }
}

/**
 * The meaning, the answer the learner opened the card for: a tinted panel with an accent bar and
 * large bold text right under the word (owner request 2026-10-24). The pencil turns it into a
 * text field to correct the meaning before saving. Practice shows saved words with the same panel:
 * read-only in a review ([editable] false), and [onDone] saves a corrected meaning.
 */
@Composable
internal fun MeaningPanel(
    meaning: String,
    language: String,
    loading: Boolean,
    enabled: Boolean,
    onChange: (String) -> Unit,
    tagSuffix: String = "",
    editable: Boolean = true,
    onDone: () -> Unit = {},
    textTag: String = "word_meaning_text",
    inContext: String? = null,
    contextLoading: Boolean = false,
    contextFirst: Boolean = true,
    withDictionary: Boolean = true,
) {
    var editing by remember { mutableStateOf(false) }
    val differs = differsFromDictionary(inContext, meaning)
    val showsContext = !editing && differs && contextFirst
    val colors = MaterialTheme.colorScheme
    // Content direction so a Persian or Arabic meaning is laid out right-to-left whatever the interface language.
    val direction = androidx.compose.ui.text.style.TextDirection.Content
    Surface(
        color = colors.primaryContainer,
        contentColor = colors.onPrimaryContainer,
        shape = RoundedCornerShape(16.dp),
        modifier = Modifier.fillMaxWidth().testTag("word_meaning_panel$tagSuffix"),
    ) {
        Row(Modifier.height(IntrinsicSize.Min)) {
            Box(Modifier.width(6.dp).fillMaxHeight().background(colors.primary))
            Column(Modifier.weight(1f).padding(start = 14.dp, top = 10.dp, bottom = 12.dp)) {
                Text(
                    if (showsContext) {
                        stringResource(R.string.practice_meaning_in_sentence_label, language)
                    } else {
                        slotRoleLabel(SubtitleSlot.SECOND, languageDisplayName(language, currentInterfaceLocale()))
                    },
                    style = MaterialTheme.typography.labelLarge,
                    color = colors.primary,
                )
                when {
                    showsContext -> MeaningInContextText(inContext.orEmpty(), meaning.takeUnless { loading || !withDictionary })
                    loading -> LinearProgressIndicator(Modifier.fillMaxWidth().padding(top = 12.dp, end = 14.dp))
                    editing ->
                        OutlinedTextField(
                            meaning,
                            onChange,
                            enabled = enabled,
                            textStyle = MaterialTheme.typography.titleLarge.copy(textDirection = direction),
                            modifier =
                                Modifier
                                    .tvArrowsLeave()
                                    .fillMaxWidth()
                                    .padding(top = 4.dp, end = 4.dp)
                                    .testTag("word_meaning$tagSuffix"),
                        )
                    else ->
                        Text(
                            meaning.ifBlank { "…" },
                            style = MaterialTheme.typography.headlineSmall.copy(textDirection = direction),
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.fillMaxWidth().padding(top = 2.dp, end = 4.dp).testTag("word_meaning_text$tagSuffix"),
                        )
                }
                // Show first → Dictionary meaning: the meaning in the sentence goes under it, smaller.
                if (!contextFirst && differs && !editing && !loading) {
                    Text(
                        stringResource(R.string.practice_meaning_in_sentence_under, inContext.orEmpty()),
                        style = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier.padding(top = 2.dp, end = 14.dp).testTag("meaning_in_context_under"),
                    )
                }
                if (contextLoading && !showsContext && !editing) {
                    Text(
                        stringResource(R.string.practice_meaning_in_sentence_loading),
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(top = 4.dp, end = 14.dp).testTag("meaning_in_context_loading"),
                    )
                }
            }
            if (editable) {
                IconButton(onClick = {
                    if (editing) onDone()
                    // The field holds what is saved: the meaning in the sentence with the dictionary meaning.
                    if (!editing && differs) onChange(combinedMeaning(inContext, meaning, contextFirst, withDictionary))
                    editing = !editing
                }, enabled = enabled, modifier = Modifier.testTag("edit_meaning$tagSuffix")) {
                    Icon(
                        if (editing) Icons.Default.Check else Icons.Default.Edit,
                        contentDescription =
                            stringResource(
                                if (editing) R.string.practice_meaning_done else R.string.practice_meaning_edit,
                            ),
                        tint = colors.primary,
                    )
                }
            }
        }
    }
}

/** The meaning in the sentence in large bold text, and the dictionary meaning under it once it is there. */
@Composable
private fun MeaningInContextText(
    inContext: String,
    dictionary: String?,
) {
    Text(
        inContext,
        style = MaterialTheme.typography.headlineSmall,
        fontWeight = FontWeight.Bold,
        modifier = Modifier.padding(top = 2.dp).testTag("meaning_in_context_text"),
    )
    dictionary?.takeIf { it.isNotBlank() }?.let {
        Text(
            stringResource(R.string.practice_meaning_dictionary, it),
            style = MaterialTheme.typography.bodyLarge,
            modifier = Modifier.padding(top = 2.dp, end = 14.dp).testTag("dictionary_meaning_text"),
        )
    }
}

/**
 * Part of speech (or "Phrase") with an English word's CEFR level, reading, an English word's
 * dictionary form, and any speech problem with its settings shortcut.
 */
@Composable
private fun WordCardDetails(
    selection: LearningWordSelection,
    speechMessage: String?,
    onSpeechSettings: (() -> Unit)?,
) {
    val wordLevel = remember(selection) { selection.takeUnless { it.isPhrase }?.let { englishWordLevel(it) } }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(if (selection.isPhrase) R.string.practice_phrase else partOfSpeechLabel(selection.token.partOfSpeech)))
        wordLevel?.let { LevelBadge(it, stringResource(R.string.practice_word_level_description, it.code), tag = "word_level") }
    }
    // An English word's IPA comes from bundled data that loads on first use.
    val ipaLoaded by EnglishIpa.revision.collectAsState()
    remember(selection, ipaLoaded) { wordReading(selection) }
        ?.let { Text(it, modifier = Modifier.testTag("word_reading")) }
    selection.token.baseForm
        ?.takeIf { !selection.isPhrase && it.isNotBlank() }
        ?.let { Text(stringResource(R.string.practice_dictionary_form, it), modifier = Modifier.testTag("dictionary_form")) }
    if (!selection.isPhrase) {
        SpanishVerbForm(selection)
        GermanWordForm(selection)
    }
    speechMessage?.let { Text(it) }
    onSpeechSettings?.let { open ->
        TextButton(onClick = open, modifier = Modifier.testTag("speech_settings")) {
            Text(stringResource(R.string.practice_speech_settings))
        }
    }
}

/** The word or phrase with its speaker button, and the close ✕ kept apart in the corner. */
@Composable
private fun WordCardHeader(
    title: String,
    onSpeak: () -> Unit,
    onDismiss: () -> Unit,
) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.weight(1f).padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(title, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f, fill = false))
            IconButton(onClick = onSpeak, modifier = Modifier.testTag("pronounce_word")) {
                Icon(Icons.AutoMirrored.Filled.VolumeUp, contentDescription = stringResource(R.string.practice_pronounce))
            }
        }
        IconButton(onClick = onDismiss, modifier = Modifier.align(Alignment.Top).testTag("close_word_card")) {
            Icon(Icons.Default.Close, contentDescription = stringResource(R.string.practice_close))
        }
    }
}

/** Each word of a phrase with its part of speech, reading, and its own pronunciation. */
@Composable
private fun WordByWord(
    parts: List<AnalyzedToken>,
    onSpeakPart: (AnalyzedToken) -> Unit,
) {
    Text(
        stringResource(R.string.practice_word_by_word),
        style = MaterialTheme.typography.labelLarge,
        modifier = Modifier.padding(top = 8.dp),
    )
    parts.forEachIndexed { index, part ->
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(part.text, style = MaterialTheme.typography.bodyLarge)
                val partOfSpeech = stringResource(partOfSpeechLabel(part.partOfSpeech))
                val details = listOfNotNull(partOfSpeech, part.reading?.takeIf { it.isNotBlank() }).joinToString(" · ")
                Text(details, style = MaterialTheme.typography.bodySmall, color = partOfSpeechColor(part.partOfSpeech, appThemeIsLight()))
            }
            IconButton(onClick = { onSpeakPart(part) }, modifier = Modifier.testTag("pronounce_part_$index")) {
                Icon(Icons.AutoMirrored.Filled.VolumeUp, contentDescription = stringResource(R.string.practice_pronounce_item, part.text))
            }
        }
    }
}

@Composable
internal fun ClipChoice(
    label: String,
    checked: Boolean,
    onChange: (Boolean) -> Unit,
    tag: String,
) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, modifier = Modifier.weight(1f).padding(top = 12.dp))
        Checkbox(checked, onChange, modifier = Modifier.testTag(tag))
    }
}

/** What Send to gets: the card's word with its Subtitle 2 meanings and the notes already saved for it. */
private fun wordForSendTo(
    selection: LearningWordSelection,
    meaning: String,
    extras: ExtraMeanings,
    online: Boolean,
    tools: StudyTools?,
): SavedWord =
    wordToSend(
        selection,
        meaning,
        extras.activeTexts(selection),
        online,
        tools?.uiState?.thirdSentenceFor(selection).orEmpty(),
        tools?.savedNotes.orEmpty(),
    )

/** The card's own Online example box (owner decision 2026-11-18); it starts from Settings → Flashcards & Anki → Video example. */
@Composable
private fun OnlineExampleChoice(
    selection: LearningWordSelection,
    checked: Boolean,
    onChange: (Boolean) -> Unit,
) {
    ClipChoice(stringResource(R.string.practice_online_example), checked, onChange, "online_clip_choice")
    if (selection.translated) {
        Text(stringResource(R.string.practice_example_plays_original), style = MaterialTheme.typography.bodySmall)
    }
}

/** The CEFR-J level of a tapped English word, or null for other languages and unlisted words. */
private fun englishWordLevel(selection: LearningWordSelection): CefrLevel? =
    selection.wordLanguage
        .lowercase(Locale.ROOT)
        .takeIf { it == "en" || it.startsWith("en-") || it.startsWith("en_") }
        ?.let { EnglishMorphology.wordLevel(selection.token) }

/** The shown name of a part of speech, in the interface language. */
@StringRes
internal fun partOfSpeechLabel(partOfSpeech: PartOfSpeech): Int =
    when (partOfSpeech) {
        PartOfSpeech.NOUN -> R.string.practice_pos_noun
        PartOfSpeech.VERB -> R.string.practice_pos_verb
        PartOfSpeech.ADJECTIVE -> R.string.practice_pos_adjective
        PartOfSpeech.ADVERB -> R.string.practice_pos_adverb
        PartOfSpeech.PRONOUN -> R.string.practice_pos_pronoun
        PartOfSpeech.CONJUNCTION -> R.string.practice_pos_conjunction
        PartOfSpeech.PREPOSITION -> R.string.practice_pos_preposition
        PartOfSpeech.PARTICLE -> R.string.practice_pos_particle
        PartOfSpeech.UNALIGNED -> R.string.practice_pos_unaligned
        PartOfSpeech.OTHER -> R.string.practice_pos_other
    }

/** Japanese words list their kanji, Chinese words their characters (Settings → Study tools → Character details). */
@Composable
private fun CharacterSection(
    selection: LearningWordSelection,
    onOpen: (String) -> Unit,
) {
    if (!rememberStudySettings().value.kanjiDetails) return
    when {
        isJapaneseWord(selection) -> KanjiSection(selection, onOpen)
        isChineseWord(selection) -> HanziSection(selection, onOpen)
    }
}

/** The kanji or Chinese character page opened from [CharacterSection], shown in place of the card. */
@Composable
private fun CharacterPage(
    literal: String,
    selection: LearningWordSelection,
    onBack: () -> Unit,
    onAskedAi: () -> Unit,
) {
    if (isChineseWord(selection)) {
        HanziPage(literal, selection, onBack, onAskedAi)
    } else {
        KanjiPage(literal, selection, onBack, onAskedAi)
    }
}
