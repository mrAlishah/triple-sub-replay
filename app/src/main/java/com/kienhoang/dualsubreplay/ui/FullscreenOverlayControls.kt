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
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.pointer.PointerEvent
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.PointerInputModifierNode
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.offset
import com.kienhoang.dualsubreplay.R
import com.kienhoang.dualsubreplay.ui.theme.IconButton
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

/** The bar hides this long after the last mouse movement over it or its box, or the last press on them. */
internal const val FULLSCREEN_CONTROLS_HIDE_MS = 8_000L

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

/**
 * How long until the bar hides: null while something holds it ([held]: a finger or button is down, or a dialog it opened has the
 * window, or a phrase is selected) or the remote's focus is in it, else what is left of the 8 s.
 */
internal fun fullscreenControlsHideDelayMs(
    held: Boolean,
    focused: Boolean,
    lastActivityMs: Long,
    nowMs: Long,
): Long? =
    if (held || focused) {
        null
    } else {
        (FULLSCREEN_CONTROLS_HIDE_MS - (nowMs - lastActivityMs)).coerceIn(0L, FULLSCREEN_CONTROLS_HIDE_MS)
    }

/** The height of the strip above the box that holds the bar. It is always reserved, so showing or hiding the bar moves and resizes nothing. */
internal val OVERLAY_CONTROLS_BAND_HEIGHT = 48.dp

/** The widest the bar gets (five 40 dp buttons and their gaps); a box narrower than this is widened, so the bar never hangs out of it. */
internal val OVERLAY_CONTROLS_MIN_WIDTH = 224.dp

/** The same in fullscreen, where the screen mode button leads the bar (six buttons). */
internal val OVERLAY_CONTROLS_FULLSCREEN_MIN_WIDTH = 266.dp

/** Shared by a subtitle box and its bar: whether the bar shows, and what keeps it showing. */
@Stable
internal class OverlayControlsState {
    var visible by mutableStateOf(false)
        private set
    var focused by mutableStateOf(false)
        private set
    var lastActivityMs by mutableLongStateOf(SystemClock.uptimeMillis())
        private set

    /** A finger, mouse button or pen is down on the box or the bar. */
    var holding by mutableStateOf(false)
        internal set

    /** The current press began on the box or the bar; a press that did not hides the bar ([overlayPressLanded]). */
    internal var pressedInside = false

    /** The Re-translate dialog is open: its window takes the focus, but the bar it came from stays. */
    var dialogOpen by mutableStateOf(false)

    /** Shows the bar and restarts the 8 s: a mouse moving over the box or bar, a long press on the box, OK, or remote focus. */
    fun interacted() {
        lastActivityMs = SystemClock.uptimeMillis()
        visible = true
    }

    /** A press on the box or the bar ended: restarts the 8 s when the bar shows, never shows it. */
    fun touched() {
        if (visible) lastActivityMs = SystemClock.uptimeMillis()
    }

    /** Focus moved; only focus moved by keys (the remote) shows the bar, so a mouse click never does. */
    fun focus(
        hasFocus: Boolean,
        byKeys: Boolean,
    ) {
        if (focused == hasFocus) return
        focused = hasFocus
        if (hasFocus && byKeys) interacted()
    }

    fun hide() {
        visible = false
    }

    /** Called once per press anywhere on a screen that shows a box. */
    fun pressEnded() {
        if (!pressedInside) hide()
        pressedInside = false
    }
}

/** Every box on screen; main thread only, like all pointer input. */
private val overlayBars = mutableSetOf<OverlayControlsState>()

/** A press landed somewhere: each bar it did not start on hides. */
internal fun overlayPressLanded() = overlayBars.toList().forEach { it.pressEnded() }

@Composable
internal fun rememberOverlayControlsState(selecting: Boolean = false): OverlayControlsState {
    val state = remember { OverlayControlsState() }
    DisposableEffect(state) {
        overlayBars += state
        onDispose { overlayBars -= state }
    }
    // Another window (the language settings, the word card, Re-translate) has the focus: the bar it came from waits for it.
    val windowFocused = LocalWindowInfo.current.isWindowFocused
    val keys = LocalInputModeManager.current.inputMode == InputMode.Keyboard
    LaunchedEffect(state.visible, state.holding, state.focused, state.dialogOpen, state.lastActivityMs, windowFocused, keys, selecting) {
        if (!state.visible) return@LaunchedEffect
        val wait =
            fullscreenControlsHideDelayMs(
                state.holding || state.dialogOpen || !windowFocused || selecting,
                state.focused && keys,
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
 * always reserved, whatever the interface direction. The strip itself takes no input, so the page behind keeps every press
 * there; remote focus on any part keeps the bar showing.
 */
@Composable
internal fun OverlayWithControls(
    controls: OverlayControlsState,
    bar: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    minWidth: Dp = OVERLAY_CONTROLS_MIN_WIDTH,
    box: @Composable () -> Unit,
) {
    val bandPx = with(LocalDensity.current) { OVERLAY_CONTROLS_BAND_HEIGHT.roundToPx() }
    val minWidthPx = with(LocalDensity.current) { minWidth.roundToPx() }
    val inputMode = LocalInputModeManager.current
    Layout(
        contents = listOf(bar, box),
        modifier =
            modifier
                .onFocusChanged { controls.focus(it.hasFocus, byKeys = inputMode.inputMode == InputMode.Keyboard) },
    ) { (barMeasurables, boxMeasurables), constraints ->
        val bars = barMeasurables.map { it.measure(Constraints(maxWidth = constraints.maxWidth)) }
        // Never narrower than the bar: a press outside the box's bounds would never reach the bar's last buttons.
        val widest = maxOf(minWidthPx, bars.maxOfOrNull { it.width } ?: 0)
        val boxConstraints =
            constraints.offset(vertical = -bandPx).copy(
                minWidth = maxOf(constraints.minWidth, minOf(constraints.maxWidth, widest)),
                minHeight = 0,
            )
        val boxes = boxMeasurables.map { it.measure(boxConstraints) }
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
 * uses the AI, larger and smaller subtitles, the language settings, and hide. In fullscreen, where the top bar is covered, the
 * screen mode button comes first. It is in the tree only while [controls] says so.
 */
@Composable
internal fun SubtitleOverlayControls(
    controls: OverlayControlsState,
    fontScale: Float,
    onFontScaleChange: (Float) -> Unit,
    onSettings: () -> Unit,
    onHide: () -> Unit,
    retranslate: RefreshActions?,
    fullscreen: Boolean = false,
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
                    .watchOverlayPresses(controls)
                    .padding(horizontal = 4.dp)
                    .testTag("subtitle_overlay_controls"),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (fullscreen) {
                val preferences = studyPreferences(LocalContext.current)
                ControlButton(
                    icon = screenModeIcon(ScreenMode.FULLSCREEN),
                    description = screenModeDescription(ScreenMode.FULLSCREEN, ScreenMode.STANDARD),
                    enabled = true,
                    tag = "subtitle_overlay_screen_mode",
                ) {
                    applyScreenModeChange(preferences, screenModeChange(ScreenMode.FULLSCREEN, ScreenMode.STANDARD))
                }
            }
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
 * Whether a pointer event over the box or the bar shows the bar: a mouse or pen that really moved, with no button down. A pointer
 * that stays still never does, so a click that hid the bar (and the hover Enter Android sends after it, at the same spot) does not
 * bring it back; the next movement does.
 */
internal fun hoverRevealsOverlayBar(
    type: PointerEventType,
    pointer: PointerType,
    pressed: Boolean,
    position: Offset,
    lastPosition: Offset?,
): Boolean =
    (type == PointerEventType.Enter || type == PointerEventType.Move) &&
        (pointer == PointerType.Mouse || pointer == PointerType.Stylus) &&
        !pressed &&
        position != lastPosition

/**
 * Shows the bar while a mouse moves over the box or the bar ([hoverRevealsOverlayBar]). Marks presses that start on the box or
 * the bar ([OverlayControlsState.pressedInside], [OverlayControlsState.holding]) and, for the box, starts each press as "not on a
 * subtitle line" ([phrase]; the line says otherwise while it handles the press). It only watches (it never consumes), and it does
 * not share with the siblings behind: a press or a hover here is never also the video's (the TV fullscreen bug).
 */
internal fun Modifier.watchOverlayPresses(
    controls: OverlayControlsState,
    phrase: PhraseSelectionController? = null,
): Modifier = this then OverlayPressElement(controls, phrase)

private data class OverlayPressElement(
    val controls: OverlayControlsState,
    val phrase: PhraseSelectionController?,
) : ModifierNodeElement<OverlayPressNode>() {
    override fun create() = OverlayPressNode(controls, phrase)

    override fun update(node: OverlayPressNode) {
        node.controls = controls
        node.phrase = phrase
    }
}

private class OverlayPressNode(
    var controls: OverlayControlsState,
    var phrase: PhraseSelectionController?,
) : Modifier.Node(),
    PointerInputModifierNode {
    private var lastPosition: Offset? = null

    override fun onPointerEvent(
        pointerEvent: PointerEvent,
        pass: PointerEventPass,
        bounds: IntSize,
    ) {
        if (pass != PointerEventPass.Initial) return
        pointerEvent.changes.firstOrNull()?.let { change ->
            val reveals = hoverRevealsOverlayBar(pointerEvent.type, change.type, change.pressed, change.position, lastPosition)
            lastPosition = change.position
            if (reveals) controls.interacted()
        }
        when (pointerEvent.type) {
            PointerEventType.Press -> {
                controls.pressedInside = true
                controls.holding = true
                phrase?.pressedSubtitle = false
            }
            PointerEventType.Release ->
                if (pointerEvent.changes.none { it.pressed }) {
                    controls.holding = false
                    controls.touched()
                }
        }
    }

    override fun onCancelPointerInput() {
        controls.holding = false
    }
}

/**
 * Hides every box's bar after a press that did not start on that box or its bar. Put it on an ancestor of the box (the player
 * screen's root) or on a layer under it (fullscreen): it reads only the last pass, never consumes, and shares with the siblings
 * behind, so the video still gets every press it got before.
 */
internal fun Modifier.hideOverlayBarsOnPressElsewhere(): Modifier = this then PressElsewhereElement

private data object PressElsewhereElement : ModifierNodeElement<PressElsewhereNode>() {
    override fun create() = PressElsewhereNode()

    override fun update(node: PressElsewhereNode) = Unit
}

private class PressElsewhereNode :
    Modifier.Node(),
    PointerInputModifierNode {
    override fun onPointerEvent(
        pointerEvent: PointerEvent,
        pass: PointerEventPass,
        bounds: IntSize,
    ) {
        // The last pass: every box and bar has seen the press first, whatever the order of the siblings.
        if (pass == PointerEventPass.Final && pointerEvent.type == PointerEventType.Press) overlayPressLanded()
    }

    override fun onCancelPointerInput() = Unit

    override fun sharePointerInputWithSiblings(): Boolean = true
}
