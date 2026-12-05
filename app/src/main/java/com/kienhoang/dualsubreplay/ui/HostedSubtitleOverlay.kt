package com.kienhoang.dualsubreplay.ui

import android.content.SharedPreferences
import android.content.res.Configuration
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.kienhoang.dualsubreplay.data.WordTap

// The surfaces that draw the subtitle box (the video page, fullscreen and Split Screen Cinema) share this: what they take from the
// player screen, the sizes of the box, and the one call that draws it. Fork-owned, so LearningPlayerRoot stays short.

/** What every surface that draws the subtitle box takes from the player screen: the state, where the box is, and its actions. */
internal class OverlayHost(
    val state: DualSubUiState,
    val viewModel: AppViewModel,
    val movable: Boolean,
    val verticalPosition: Float,
    val horizontalPosition: Float,
    val backgroundColor: Color,
    val onPosition: (Float) -> Unit,
    val onHorizontalPosition: (Float) -> Unit,
    val onPositionFinished: () -> Unit,
    val onRetry: (() -> Unit)?,
    val onSettings: () -> Unit,
    /** Study tools → Replay and Next buttons on the subtitle box, or null while that setting is off. */
    val lineButtons: OverlayLineButtons? = null,
)

/**
 * The box's size on each surface, per tab. Fullscreen has its own (`fullscreen_font_scale`) and the box in the normal view and in
 * Split Screen Cinema has its own (`overlay_font_scale`); until one is set it is the global text size, as before this existed. Neither
 * is the transcript's size.
 */
internal class OverlayFontScales(
    val fullscreen: Float,
    val box: Float,
    private val preferences: SharedPreferences,
) {
    fun setFullscreen(scale: Float) = preferences.edit().putFloat(FULLSCREEN_FONT_SCALE_PREFERENCE, scale).apply()

    fun setBox(scale: Float) = preferences.edit().putFloat(OVERLAY_FONT_SCALE_PREFERENCE, scale).apply()
}

@Composable
internal fun rememberOverlayFontScales(
    preferences: SharedPreferences,
    globalScale: Float,
): OverlayFontScales {
    val fullscreen by rememberStoredSetting(FULLSCREEN_FONT_SCALE_PREFERENCE) { storedFloat(it, FULLSCREEN_FONT_SCALE_PREFERENCE) }
    val box by rememberStoredSetting(OVERLAY_FONT_SCALE_PREFERENCE) { storedFloat(it, OVERLAY_FONT_SCALE_PREFERENCE) }
    return OverlayFontScales(fullscreenFontScale(fullscreen, globalScale), fullscreenFontScale(box, globalScale), preferences)
}

private fun storedFloat(
    preferences: SharedPreferences,
    key: String,
): Float? = if (preferences.contains(key)) preferences.getFloat(key, 1f) else null

/** The box with everything the player screen knows about it; [position] is the vertical one for this surface. */
@Composable
internal fun HostedSubtitleOverlay(
    host: OverlayHost,
    content: LearningOverlayContent,
    fontScale: Float,
    position: Float,
    orientation: Int,
    onFontScaleChange: (Float) -> Unit,
    modifier: Modifier,
    isFullscreen: Boolean = false,
    viewportHeightDp: Int? = null,
) {
    val state = host.state
    val phrase = rememberPhraseSelection()
    LearningSubtitleOverlay(
        content = content,
        fontScale = fontScale,
        position = position,
        orientation = orientation,
        movableEnabled = host.movable,
        horizontalPosition = host.horizontalPosition,
        isFullscreen = isFullscreen,
        originalColor = effectiveOriginalColor(state),
        translatedColor = effectiveTranslatedColor(state),
        highlightColor = effectiveHighlightColor(state),
        backgroundColor = host.backgroundColor,
        wordLearningEnabled = state.wordLearningEnabled,
        wordLearningTarget = state.wordLearningTarget,
        tapToLearnEnabled = state.tapToLearnEnabled,
        originalLanguageCode = state.resolvedSourceLanguage ?: state.sourcePreference,
        targetLanguageCode = state.targetLanguage,
        lockToVideo = state.lockOverlayToVideo,
        translationPosition = state.translationPosition,
        onWordClick = pauseThenOpen({ phrase.actions.pause() }, host.viewModel::selectLearningWord),
        modifier = modifier,
        onPositionChange = host.onPosition,
        onHorizontalPositionChange = host.onHorizontalPosition,
        onPositionChangeFinished = host.onPositionFinished,
        onRetryTranscript = host.onRetry,
        onSettings = host.onSettings,
        lineButtons = host.lineButtons,
        onClose = { host.viewModel.setOverlayHidden(true) },
        onFontScaleChange = onFontScaleChange,
        viewportHeightDp = viewportHeightDp,
    )
}

/**
 * Studying a word from the box: the video pauses (the page's pause, so the time stays and nothing seeks) before the word card opens,
 * in every surface and slot. Nothing resumes it when the card closes; a video already paused stays paused.
 */
internal fun pauseThenOpen(
    pause: () -> Unit,
    open: (WordTap) -> Unit,
): (WordTap) -> Unit =
    { tap ->
        pause()
        open(tap)
    }

/** What the player screen must have finished before any surface may show the box. */
private fun DualSubUiState.readyForOverlay(): Boolean =
    onboardingCompleted && guideCompleted && dailyGoalPromptCompleted && activeVideoId != null

/**
 * Split Screen Cinema: the box over the video in the left panel, beside the transcript, which it never hides. It is drawn by the
 * page's own box, so it cannot leave the video panel, and only while the cinema layout is on (never in fullscreen). Hidden, the CC
 * bubble brings back the box alone; the panel is on screen and the layout must stay as it is.
 */
@Composable
internal fun CinemaSubtitleOverlay(
    host: OverlayHost,
    content: LearningOverlayContent?,
    scales: OverlayFontScales,
    cinemaOn: Boolean,
    dialogOpen: Boolean,
    drawerOpen: Boolean,
) {
    val state = host.state
    if (!cinemaOn || content == null || dialogOpen || drawerOpen || !state.readyForOverlay()) return
    if (state.subtitlesClosedByUser || state.overlayHidden || content.isEmpty()) {
        MovableSubtitleFab(
            onClick = { host.viewModel.reopenSubtitles(showPanel = state.subtitlePanelVisible) },
            modifier = Modifier.fillMaxSize(),
        )
        return
    }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val panelHeightDp = maxHeight.value.toInt()
        val bottom = overlayBottomPaddingDp(host.verticalPosition).coerceAtMost((panelHeightDp - CINEMA_BOX_RESERVE_DP).coerceAtLeast(0))
        HostedSubtitleOverlay(
            host = host,
            content = content,
            fontScale = scales.box,
            position = host.verticalPosition,
            orientation = Configuration.ORIENTATION_LANDSCAPE,
            onFontScaleChange = scales::setBox,
            modifier = Modifier.align(Alignment.BottomCenter).padding(start = 12.dp, end = 12.dp, bottom = bottom.dp),
            viewportHeightDp = panelHeightDp,
        )
    }
}

/** The room the box and its control strip need above the panel's bottom edge, so a high position never pushes them off the top. */
private const val CINEMA_BOX_RESERVE_DP = 160

/** The video panel: the page, and over it (Split Screen Cinema only) the subtitle box, so the box cannot leave the panel. */
@Composable
internal fun RowScope.VideoPanel(
    weight: Float,
    overlay: (@Composable BoxScope.() -> Unit)?,
    page: @Composable () -> Unit,
) {
    Box(Modifier.weight(weight).fillMaxHeight()) {
        page()
        overlay?.invoke(this)
    }
}
