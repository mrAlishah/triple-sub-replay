package com.kienhoang.dualsubreplay.ui

import android.os.SystemClock
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.PointerEvent
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.PointerInputModifierNode
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.offset
import com.kienhoang.dualsubreplay.R
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

/**
 * Fullscreen overlay font scale (owner request 2026-11-30). Absent means "the same as the normal scale", which is how fullscreen
 * looked before this existed; the first Up or Down press stores a value, and from then on it is independent of `font_scale`.
 * The slots keep their own multipliers (`font_scale_<slot>`) on top of it.
 */
internal const val FULLSCREEN_FONT_SCALE_PREFERENCE = "fullscreen_font_scale"

/**
 * The same for the box in the normal view and in Split Screen Cinema (owner request 2026-12-02): per tab, independent of both the
 * transcript and the fullscreen size. Absent means "the global text size", as the box looked before this existed.
 */
internal const val OVERLAY_FONT_SCALE_PREFERENCE = "overlay_font_scale"

/** Percentage points one press of Up or Down changes the fullscreen scale by. */
internal const val FULLSCREEN_FONT_SCALE_STEP_PERCENT = 5

/** The bar hides this long after the cursor left or the last press. */
internal const val FULLSCREEN_CONTROLS_HIDE_MS = 2_500L

/** The fullscreen scale in force: the saved one, else the normal-mode scale; always inside the app's safe limits. */
internal fun fullscreenFontScale(
    saved: Float?,
    normal: Float,
): Float = normalizeFontScale(saved ?: normal)

private fun percentOf(scale: Float): Int = (normalizeFontScale(scale) * 100f).roundToInt()

/** The scale after one press: [direction] 1 is Up, -1 is Down. Whole percentages, so repeated presses never drift. */
internal fun steppedFullscreenFontScale(
    current: Float,
    direction: Int,
): Float = normalizeFontScale((percentOf(current) + direction.coerceIn(-1, 1) * FULLSCREEN_FONT_SCALE_STEP_PERCENT) / 100f)

/** False at the minimum for Down and at the maximum for Up. */
internal fun canStepFullscreenFontScale(
    current: Float,
    direction: Int,
): Boolean = percentOf(steppedFullscreenFontScale(current, direction)) != percentOf(current)

/** How long until the bar hides: null while the cursor is in the area or a button has focus, else what is left of the 2.5 s. */
internal fun fullscreenControlsHideDelayMs(
    pointerInside: Boolean,
    focused: Boolean,
    lastActivityMs: Long,
    nowMs: Long,
): Long? =
    if (pointerInside || focused) {
        null
    } else {
        (FULLSCREEN_CONTROLS_HIDE_MS - (nowMs - lastActivityMs)).coerceIn(0L, FULLSCREEN_CONTROLS_HIDE_MS)
    }

/** The height of the strip above the box that holds the bar. It is always reserved, so showing or hiding the bar moves and resizes nothing. */
internal val OVERLAY_CONTROLS_BAND_HEIGHT = 48.dp

/** The widest the bar gets (five 40 dp buttons and their gaps); a box narrower than this is widened, so the bar never hangs out of it. */
internal val OVERLAY_CONTROLS_MIN_WIDTH = 224.dp

/** Shared by a subtitle box and its bar: whether the bar shows, and what keeps it showing. */
@Stable
internal class OverlayControlsState {
    var visible by mutableStateOf(false)
        private set
    var pointerInside by mutableStateOf(false)
        private set
    var focused by mutableStateOf(false)
        private set
    var lastActivityMs by mutableLongStateOf(SystemClock.uptimeMillis())
        private set

    /** The Re-translate dialog is open: its window takes the focus, but the bar it came from stays. */
    var dialogOpen by mutableStateOf(false)

    fun interacted() {
        lastActivityMs = SystemClock.uptimeMillis()
        visible = true
    }

    fun pointer(inside: Boolean) {
        if (pointerInside == inside) return
        pointerInside = inside
        interacted()
    }

    fun focus(hasFocus: Boolean) {
        if (focused == hasFocus) return
        focused = hasFocus
        if (hasFocus) interacted()
    }

    fun hide() {
        visible = false
    }
}

@Composable
internal fun rememberOverlayControlsState(): OverlayControlsState {
    val state = remember { OverlayControlsState() }
    LaunchedEffect(state.visible, state.pointerInside, state.focused, state.dialogOpen, state.lastActivityMs) {
        if (!state.visible) return@LaunchedEffect
        val wait =
            fullscreenControlsHideDelayMs(
                state.pointerInside,
                state.focused || state.dialogOpen,
                state.lastActivityMs,
                SystemClock.uptimeMillis(),
            )
                ?: return@LaunchedEffect
        delay(wait)
        state.hide()
    }
    return state
}

/**
 * A subtitle box with its control band: [bar] sits at the physical top-right corner of [box], in a strip above it that is
 * always reserved, whatever the interface direction. The mouse inside the box or the strip, or focus on any part, keeps the bar
 * showing; the presses are only watched, so the page behind keeps every press.
 */
@Composable
internal fun OverlayWithControls(
    controls: OverlayControlsState,
    bar: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    box: @Composable () -> Unit,
) {
    val bandPx = with(LocalDensity.current) { OVERLAY_CONTROLS_BAND_HEIGHT.roundToPx() }
    val minWidthPx = with(LocalDensity.current) { OVERLAY_CONTROLS_MIN_WIDTH.roundToPx() }
    Layout(
        contents = listOf(bar, box),
        modifier =
            modifier
                .then(PointerWatchElement(onHover = controls::pointer, onPress = controls::interacted))
                .onFocusChanged { controls.focus(it.hasFocus) },
    ) { (barMeasurables, boxMeasurables), constraints ->
        val boxConstraints =
            constraints.offset(vertical = -bandPx).copy(
                minWidth = maxOf(constraints.minWidth, minOf(constraints.maxWidth, minWidthPx)),
                minHeight = 0,
            )
        val boxes = boxMeasurables.map { it.measure(boxConstraints) }
        val bars = barMeasurables.map { it.measure(Constraints(maxWidth = constraints.maxWidth)) }
        val width = boxes.maxOfOrNull { it.width } ?: 0
        val height = (boxes.maxOfOrNull { it.height } ?: 0) + bandPx
        layout(width, height) {
            // place, not placeRelative: the bar is at the right whatever the interface direction.
            bars.forEach { it.place((width - it.width).coerceAtLeast(0), 0) }
            boxes.forEach { it.place(0, bandPx) }
        }
    }
}

/**
 * The one bar of every surface that shows the subtitle box (floating, fullscreen, Split Screen Cinema): Re-translate where a line
 * uses the AI, larger and smaller subtitles, the language settings, and hide. It is in the tree only while [controls] says so.
 */
@Composable
internal fun SubtitleOverlayControls(
    controls: OverlayControlsState,
    fontScale: Float,
    onFontScaleChange: (Float) -> Unit,
    onSettings: () -> Unit,
    onHide: () -> Unit,
    retranslate: RefreshActions?,
) {
    if (!controls.visible) return
    CompositionLocalProvider(
        LocalLayoutDirection provides LayoutDirection.Ltr,
        LocalContentColor provides subtitleColor(DEFAULT_TRANSLATED_COLOR_KEY),
    ) {
        Row(
            modifier =
                Modifier
                    .padding(bottom = 6.dp)
                    .background(MaterialTheme.colorScheme.scrim.copy(alpha = 0.6f), RoundedCornerShape(24.dp))
                    .padding(horizontal = 4.dp)
                    .testTag("subtitle_overlay_controls"),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            RetranslateButton(
                retranslate,
                modifier = Modifier.size(40.dp).tvFocusRing(CircleShape),
                onOpenChanged = { controls.dialogOpen = it },
            )
            ControlButton(
                icon = Icons.Default.KeyboardArrowUp,
                description = stringResource(R.string.fullscreen_controls_larger),
                enabled = canStepFullscreenFontScale(fontScale, 1),
                tag = "subtitle_overlay_font_up",
            ) {
                controls.interacted()
                onFontScaleChange(steppedFullscreenFontScale(fontScale, 1))
            }
            ControlButton(
                icon = Icons.Default.KeyboardArrowDown,
                description = stringResource(R.string.fullscreen_controls_smaller),
                enabled = canStepFullscreenFontScale(fontScale, -1),
                tag = "subtitle_overlay_font_down",
            ) {
                controls.interacted()
                onFontScaleChange(steppedFullscreenFontScale(fontScale, -1))
            }
            ControlButton(
                icon = Icons.Default.Settings,
                description = stringResource(R.string.player_dual_subtitle_settings),
                enabled = true,
                tag = "subtitle_overlay_settings",
            ) {
                controls.interacted()
                onSettings()
            }
            ControlButton(
                icon = Icons.Default.Close,
                description = stringResource(R.string.player_hide_dual_subtitles),
                enabled = true,
                tag = "subtitle_overlay_hide",
                onClick = onHide,
            )
        }
    }
}

@Composable
private fun ControlButton(
    icon: ImageVector,
    description: String,
    enabled: Boolean,
    tag: String,
    onClick: () -> Unit,
) {
    // The overlay stays dark on every app theme, so its icons take the light subtitle color, as the overlay's other buttons do.
    val tint = subtitleColor(DEFAULT_TRANSLATED_COLOR_KEY)
    IconButton(onClick = onClick, enabled = enabled, modifier = Modifier.size(40.dp).tvFocusRing(CircleShape).testTag(tag)) {
        Icon(icon, contentDescription = description, tint = tint.copy(alpha = if (enabled) 1f else 0.38f))
    }
}

/**
 * Tells [onHover] when a mouse or pen enters or leaves the area and [onPress] on any press in it, and shares the pointer input with
 * the siblings behind: it never consumes an event, so the video page underneath keeps working in this corner.
 */
private data class PointerWatchElement(
    val onHover: (Boolean) -> Unit,
    val onPress: () -> Unit,
) : ModifierNodeElement<PointerWatchNode>() {
    override fun create() = PointerWatchNode(onHover, onPress)

    override fun update(node: PointerWatchNode) {
        node.onHover = onHover
        node.onPress = onPress
    }
}

private class PointerWatchNode(
    var onHover: (Boolean) -> Unit,
    var onPress: () -> Unit,
) : Modifier.Node(),
    PointerInputModifierNode {
    override fun onPointerEvent(
        pointerEvent: PointerEvent,
        pass: PointerEventPass,
        bounds: IntSize,
    ) {
        if (pass != PointerEventPass.Initial) return
        val hovering = pointerEvent.changes.any { it.type == PointerType.Mouse || it.type == PointerType.Stylus }
        when (pointerEvent.type) {
            PointerEventType.Enter, PointerEventType.Move -> if (hovering) onHover(true)
            PointerEventType.Exit -> if (hovering) onHover(false)
            PointerEventType.Press -> onPress()
        }
    }

    override fun onCancelPointerInput() = Unit

    override fun sharePointerInputWithSiblings(): Boolean = true
}
