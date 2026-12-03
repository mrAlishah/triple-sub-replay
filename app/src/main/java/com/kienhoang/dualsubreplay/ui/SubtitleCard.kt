package com.kienhoang.dualsubreplay.ui

import androidx.annotation.StringRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.RepeatOne
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kienhoang.dualsubreplay.R
import com.kienhoang.dualsubreplay.data.AnalyzedToken
import com.kienhoang.dualsubreplay.data.LanguageAwareTokenizer
import com.kienhoang.dualsubreplay.data.SubtitleSegment
import com.kienhoang.dualsubreplay.data.WordTap
import com.kienhoang.dualsubreplay.translation.TranslationOrigin
import com.kienhoang.dualsubreplay.ui.theme.brandColors

@Composable
internal fun CompactSubtitleCard(
    segment: SubtitleSegment,
    active: Boolean,
    fontScale: Float,
    onReplay: () -> Unit,
    playing: Boolean = false,
    activeWordIndex: Int = -1,
    originalColor: Color = subtitleColor(DEFAULT_ORIGINAL_COLOR_KEY, appThemeIsLight()),
    translatedColor: Color = subtitleColor(DEFAULT_TRANSLATED_COLOR_KEY, appThemeIsLight()),
    highlightColor: Color = subtitleColor(DEFAULT_HIGHLIGHT_COLOR_KEY, appThemeIsLight()),
    wordLearningEnabled: Boolean = false,
    wordLearningTarget: String = DEFAULT_WORD_LEARNING_TARGET,
    wordLearningActiveOnly: Boolean = true,
    tapToLearnEnabled: Boolean = true,
    resolvedSourceLanguage: String? = null,
    targetLanguage: String = "vi",
    isDownloadingTranslationModel: Boolean = false,
    translationUnavailable: Boolean = false,
    onWordClick: (WordTap) -> Unit = {},
    replayEnabled: Boolean = true,
    showOriginal: Boolean = true,
    showTranslation: Boolean = true,
    translationPosition: TranslationPosition = TranslationPosition.BELOW,
    thirdText: String? = null,
    thirdOrigin: TranslationOrigin? = null,
    /** Goes before the row's click, for a focus requester (TV layout). */
    focusModifier: Modifier = Modifier,
    /** The loop button at the row's end (Study tools → Loop button on the playing line), or null for none. */
    loop: LineLoopButton? = null,
    /** Dictation and Listening practice: the line is hidden until revealed, and this (one dot per word) shows instead. */
    hiddenHint: String? = null,
    /** Listening practice: a tap on the dots shows the line (null: the dots are not a button, as in Dictation). */
    onRevealHidden: (() -> Unit)? = null,
    /** Listening practice: a line the learner showed gets a hide icon at its end, which turns it back into dots. */
    onHideLine: (() -> Unit)? = null,
    /** TV: OK on the line's text opens its words; the Play button keeps playing and pausing (null: the text is not a button). */
    onOpenWords: (() -> Unit)? = null,
) {
    if (hiddenHint == null && !showOriginal && !showTranslation && thirdText == null) return
    val slotControls = LocalTripleSubtitleControls.current
    val slotRtl = slotControls.rtl
    val rowState = stringResource(if (active) R.string.player_active_subtitle else R.string.player_subtitle)
    // Settings → Colors & theme → Flat subtitle lines: off (boxed lines) by default.
    val boxed = !LocalFlatSubtitleLines.current
    Card(
        modifier =
            Modifier
                .fillMaxWidth()
                .semantics { stateDescription = rowState }
                .tvFocusRing(),
        border = subtitleLineBorder(active, boxed),
        colors = CardDefaults.cardColors(subtitleLineColor(active, boxed), MaterialTheme.colorScheme.onSurface),
        shape = RoundedCornerShape(10.dp),
    ) {
        Row(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .padding(
                        horizontal = 8.dp,
                        vertical = 7.dp,
                    ).heightIn(min = if (replayEnabled) 60.dp else 0.dp)
                    .height(IntrinsicSize.Min),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (replayEnabled) {
                Box(Modifier.width(34.dp).fillMaxHeight(), contentAlignment = Alignment.Center) {
                    ReplayButton(active, playing, onReplay, focusModifier)
                }
            }
            if (replayEnabled) Spacer(Modifier.size(9.dp))
            if (hiddenHint != null) {
                HiddenLineText(hiddenHint, fontScale, Modifier.weight(1f), onRevealHidden)
            } else {
                Column(Modifier.weight(1f).tvOpenWords(onOpenWords)) {
                    val isSentenceEligibleForPos = !wordLearningActiveOnly || active
                    slotControls.order.forEach { slot ->
                        when (slot) {
                            SubtitleSlot.ORIGINAL ->
                                if (showOriginal) {
                                    LineDirection(slotRtl.original) {
                                        OriginalCardText(
                                            segment,
                                            active,
                                            activeWordIndex,
                                            fontScale * slotControls.panelFontScales.original,
                                            originalColor,
                                            translatedColor,
                                            highlightColor,
                                            wordLearningEnabled,
                                            wordLearningTarget,
                                            isSentenceEligibleForPos,
                                            tapToLearnEnabled,
                                            resolvedSourceLanguage,
                                            targetLanguage,
                                            isDownloadingTranslationModel,
                                            onWordClick,
                                        )
                                    }
                                }
                            SubtitleSlot.SECOND ->
                                if (showTranslation) {
                                    LineDirection(slotRtl.second) {
                                        TranslatedCardText(
                                            segment,
                                            active,
                                            activeWordIndex,
                                            fontScale * slotControls.panelFontScales.second,
                                            originalColor,
                                            translatedColor,
                                            highlightColor,
                                            wordLearningEnabled,
                                            wordLearningTarget,
                                            isSentenceEligibleForPos,
                                            tapToLearnEnabled,
                                            resolvedSourceLanguage,
                                            targetLanguage,
                                            stringResource(
                                                pendingTranslationTextRes(isDownloadingTranslationModel, translationUnavailable),
                                            ),
                                            onWordClick,
                                        )
                                    }
                                    if (segment.translatedText != null) {
                                        TranslationSourceTag(
                                            segment.translationOrigin,
                                            SubtitleSlot.SECOND,
                                            targetLanguage,
                                            translatedColor,
                                        )
                                    }
                                }
                            SubtitleSlot.THIRD ->
                                thirdText?.let {
                                    val learn = wordLearningEnabled && tapToLearnEnabled
                                    ThirdLine(
                                        it,
                                        fontScale * slotControls.panelFontScales.third,
                                        translatedColor,
                                        learn,
                                        segment,
                                        highlightColor,
                                        onWordClick,
                                        {},
                                    )
                                    TranslationSourceTag(thirdOrigin, SubtitleSlot.THIRD, slotControls.language, translatedColor)
                                }
                        }
                    }
                }
            }
            onHideLine?.let { HideLineIconButton(it) }
            loop?.let { LineLoopIconButton(it) }
            // At the row's end, never beside Play: a press there cannot be mistaken for it.
            if (replayEnabled) SegmentRetranslateMenu(segment, showTranslation, thirdText != null)
        }
    }
}

/** A line's outline: none on flat lines, the logo's gradient on the playing line in a box. */
@Composable
private fun subtitleLineBorder(
    active: Boolean,
    boxed: Boolean,
): BorderStroke? =
    when {
        !boxed -> null
        active -> activeLineBorder()
        else -> BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    }

/** A line's background: the playing line's is always soft; other lines are filled only in a box. */
@Composable
private fun subtitleLineColor(
    active: Boolean,
    boxed: Boolean,
): Color =
    when {
        active -> MaterialTheme.colorScheme.surfaceContainerHigh
        boxed -> MaterialTheme.colorScheme.surfaceContainerLow
        else -> Color.Transparent
    }

/**
 * The playing row's outline in the logo's gradient (owner pick 2026-11-21): the accent, with sapphire
 * fading in from the bottom-left corner; a plain accent outline when the person picked another accent.
 */
@Composable
private fun activeLineBorder(): BorderStroke =
    BorderStroke(
        2.dp,
        brandColors().brush(reachFraction = ACTIVE_LINE_SAPPHIRE_WIDTH_SHARE, maxReachInHeights = ACTIVE_LINE_SAPPHIRE_MAX_HEIGHTS),
    )

/** How far along the playing row's outline the sapphire reaches, as a share of the row's width. */
private const val ACTIVE_LINE_SAPPHIRE_WIDTH_SHARE = 0.45f
private const val ACTIVE_LINE_SAPPHIRE_MAX_HEIGHTS = 2f

/**
 * A hidden line: dots in place of its words, read out as "Hidden line". With [onReveal] (Listening
 * practice) the dots fill the row beside ▶ and a tap on them shows the line; ▶ still replays it.
 */
@Composable
private fun HiddenLineText(
    dots: String,
    fontScale: Float,
    modifier: Modifier,
    onReveal: (() -> Unit)? = null,
) {
    val description = stringResource(R.string.dictation_hidden_line)
    val text: @Composable (Modifier) -> Unit = { textModifier ->
        Text(
            text = dots,
            modifier = textModifier,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = (16 * fontScale).sp,
            letterSpacing = 1.sp,
        )
    }
    if (onReveal == null) {
        text(modifier.semantics { contentDescription = description }.testTag("dictation_hidden_line"))
        return
    }
    Box(
        modifier
            .heightIn(min = 40.dp)
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClickLabel = stringResource(R.string.listening_show_line), role = Role.Button, onClick = onReveal)
            .semantics { contentDescription = description }
            .testTag("listening_hidden_line"),
        contentAlignment = Alignment.CenterStart,
    ) {
        text(Modifier)
    }
}

/** The loop button of one transcript row: whether its line loops, and what a tap does. */
internal data class LineLoopButton(
    val looping: Boolean,
    val onToggle: () -> Unit,
)

/** Listening practice: hides a line the learner showed again, as dots. */
@Composable
private fun HideLineIconButton(onHide: () -> Unit) {
    IconButton(onClick = onHide, modifier = Modifier.padding(start = 4.dp).size(40.dp).testTag("listening_hide_line")) {
        Icon(
            Icons.Default.VisibilityOff,
            contentDescription = stringResource(R.string.listening_hide_line),
            modifier = Modifier.size(20.dp),
            tint = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/** A small repeat-one icon; on a filled accent circle while the line loops. */
@Composable
private fun LineLoopIconButton(button: LineLoopButton) {
    val description = stringResource(if (button.looping) R.string.player_stop_loop_line else R.string.player_loop_line)
    IconButton(
        onClick = button.onToggle,
        modifier = Modifier.padding(start = 4.dp).size(40.dp).testTag("line_loop_button"),
    ) {
        Box(
            modifier =
                Modifier
                    .size(32.dp)
                    .background(
                        if (button.looping) MaterialTheme.colorScheme.primary else Color.Transparent,
                        CircleShape,
                    ),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                Icons.Default.RepeatOne,
                contentDescription = description,
                modifier = Modifier.size(20.dp),
                tint = if (button.looping) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

/** The classic round Play button at a row's start: a tap plays this line, or pauses it while it plays. */
@Composable
private fun ReplayButton(
    active: Boolean,
    playing: Boolean,
    onReplay: () -> Unit,
    focusModifier: Modifier,
) {
    Card(
        onClick = onReplay,
        modifier = focusModifier.tvToOverlay().size(34.dp),
        shape = CircleShape,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Icon(
                if (active && playing) Icons.Default.Pause else Icons.Default.PlayArrow,
                contentDescription = stringResource(if (active && playing) R.string.playback_pause else R.string.player_replay_paragraph),
                modifier = Modifier.size(22.dp),
                tint = MaterialTheme.colorScheme.onSurface,
            )
        }
    }
}

@Composable
private fun OriginalCardText(
    segment: SubtitleSegment,
    active: Boolean,
    activeWordIndex: Int,
    fontScale: Float,
    originalColor: Color,
    translatedColor: Color,
    highlightColor: Color,
    wordLearningEnabled: Boolean,
    wordLearningTarget: String,
    isSentenceEligibleForPos: Boolean,
    tapToLearnEnabled: Boolean,
    resolvedSourceLanguage: String?,
    targetLanguage: String,
    isDownloadingTranslationModel: Boolean,
    onWordClick: (WordTap) -> Unit,
) {
    val shouldHighlightPos =
        wordLearningEnabled && isSentenceEligibleForPos && (wordLearningTarget == "original" || wordLearningTarget == "both")
    val annotatedOriginal =
        rememberAnnotatedSubtitleText(
            text = segment.originalText,
            words = segment.words,
            activeWordIndex = if (active) activeWordIndex else -1,
            baseColor = originalColor,
            highlightColor = highlightColor,
            wordLearningEnabled = shouldHighlightPos,
            languageCode = resolvedSourceLanguage,
            markNewWords = true,
        )
    if (wordLearningEnabled && tapToLearnEnabled) {
        SelectableSubtitleText(
            text = segment.originalText,
            annotated = annotatedOriginal,
            style =
                TextStyle(
                    fontSize = (17 * fontScale).sp,
                    lineHeight = (22 * fontScale).sp,
                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                    color = originalColor,
                ),
            languageCode = resolvedSourceLanguage,
            segment = segment,
            translated = false,
            highlightColor = highlightColor,
            onWordClick = onWordClick,
            onBlankTap = {},
        )
    } else {
        Text(
            text = annotatedOriginal,
            modifier = Modifier.lineSide(annotatedOriginal, LocalLayoutDirection.current),
            style = LocalTextStyle.current.inLineDirection(),
            fontSize = (17 * fontScale).sp,
            lineHeight = (22 * fontScale).sp,
            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
            color = originalColor,
        )
    }
    Spacer(Modifier.height(2.dp))
}

@Composable
private fun TranslatedCardText(
    segment: SubtitleSegment,
    active: Boolean,
    activeWordIndex: Int,
    fontScale: Float,
    originalColor: Color,
    translatedColor: Color,
    highlightColor: Color,
    wordLearningEnabled: Boolean,
    wordLearningTarget: String,
    isSentenceEligibleForPos: Boolean,
    tapToLearnEnabled: Boolean,
    resolvedSourceLanguage: String?,
    targetLanguage: String,
    fallbackText: String,
    onWordClick: (WordTap) -> Unit,
) {
    val shouldHighlightTrans =
        wordLearningEnabled && isSentenceEligibleForPos && (wordLearningTarget == "translation" || wordLearningTarget == "both")
    val translatedText = segment.translatedText
    // Tokens only feed word colors and tap-to-learn, so skip tokenizing when neither is on.
    val needsOriginalTokens = shouldHighlightTrans || (wordLearningEnabled && tapToLearnEnabled)
    val originalTokens: List<AnalyzedToken> =
        remember(segment.originalText, resolvedSourceLanguage, needsOriginalTokens, tokenizerRevision()) {
            if (needsOriginalTokens) {
                LanguageAwareTokenizer.tokenize(segment.originalText, resolvedSourceLanguage)
            } else {
                emptyList()
            }
        }
    val annotatedTrans =
        if (shouldHighlightTrans && translatedText != null) {
            rememberAnnotatedSubtitleText(
                text = translatedText,
                words = emptyList(),
                activeWordIndex = -1,
                baseColor = translatedColor,
                highlightColor = highlightColor,
                wordLearningEnabled = true,
                languageCode = targetLanguage,
                alignedOriginalTokens = originalTokens,
            )
        } else {
            AnnotatedString(translatedText ?: fallbackText)
        }
    if (wordLearningEnabled && tapToLearnEnabled && translatedText != null) {
        SelectableSubtitleText(
            text = translatedText,
            annotated = annotatedTrans,
            style =
                TextStyle(
                    fontSize = (14 * fontScale).sp,
                    lineHeight = (18 * fontScale).sp,
                    color = translatedColor,
                ),
            languageCode = targetLanguage,
            segment = segment,
            translated = true,
            highlightColor = highlightColor,
            onWordClick = onWordClick,
            onBlankTap = {},
            alignedOriginalTokens = originalTokens,
        )
    } else {
        Text(
            text = annotatedTrans,
            modifier = Modifier.lineSide(annotatedTrans, LocalLayoutDirection.current),
            style = LocalTextStyle.current.inLineDirection(),
            fontSize = (14 * fontScale).sp,
            lineHeight = (18 * fontScale).sp,
            color = translatedColor,
        )
    }
}

/** What a row shows under its original line until its translation arrives. */
@StringRes
internal fun pendingTranslationTextRes(
    downloadingModel: Boolean,
    translationUnavailable: Boolean,
): Int =
    when {
        translationUnavailable -> R.string.player_translation_unavailable
        downloadingModel -> R.string.player_downloading_translation_model
        else -> R.string.player_translating
    }

/** The Play button of a card: pauses when this card's line is the one playing now, otherwise plays the line from its start. */
internal fun YouTubeWebController.replayOrPause(
    state: DualSubUiState,
    segment: SubtitleSegment,
    replay: (SubtitleSegment) -> Unit = { replayFrom(it.startMs / 1_000f) },
) {
    val playingThis = !state.playbackPaused && state.segments.getOrNull(state.currentIndex)?.id == segment.id
    if (playingThis) pause() else replay(segment)
}
