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
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.PointerInputModifierNode
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.kienhoang.dualsubreplay.R
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

/**
 * Fullscreen overlay font scale (owner request 2026-11-30). Absent means "the same as the normal scale", which is how fullscreen
 * looked before this existed; the first Up or Down press stores a value, and from then on it is independent of `font_scale`.
 * The slots keep their own multipliers (`font_scale_<slot>`) on top of it.
 */
internal const val FULLSCREEN_FONT_SCALE_PREFERENCE = "fullscreen_font_scale"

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

private val ACTIVATION_WIDTH = 160.dp
private val ACTIVATION_HEIGHT = 64.dp

/**
 * The three quick controls at the top right of the fullscreen video: larger and smaller subtitles, and the language settings.
 * Hidden until a mouse enters or a finger presses the small area they sit in; hidden, they are not in the tree, and the area only
 * watches pointers without consuming them, so the page's own controls underneath still get every press and hover.
 */
@Composable
internal fun BoxScope.FullscreenQuickControls(
    fontScale: Float,
    onFontScaleChange: (Float) -> Unit,
    onSettings: () -> Unit,
) {
    var visible by remember { mutableStateOf(false) }
    var inside by remember { mutableStateOf(false) }
    var focused by remember { mutableStateOf(false) }
    var lastActivity by remember { mutableLongStateOf(SystemClock.uptimeMillis()) }

    fun interacted() {
        lastActivity = SystemClock.uptimeMillis()
        visible = true
    }
    LaunchedEffect(visible, inside, focused, lastActivity) {
        if (!visible) return@LaunchedEffect
        val wait = fullscreenControlsHideDelayMs(inside, focused, lastActivity, SystemClock.uptimeMillis()) ?: return@LaunchedEffect
        delay(wait)
        visible = false
    }
    // Physically at the right whatever the interface direction: the arrows come first from the left, as drawn.
    val topRight = Alignment { size, space, _ -> IntOffset(space.width - size.width, 0) }
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Box(
            Modifier
                .align(topRight)
                .safeDrawingPadding()
                .size(ACTIVATION_WIDTH, ACTIVATION_HEIGHT)
                .then(
                    PointerWatchElement(
                        onHover = { hovering ->
                            if (inside != hovering) {
                                inside = hovering
                                interacted()
                            }
                        },
                        onPress = ::interacted,
                    ),
                ).testTag("fullscreen_controls_area"),
            contentAlignment = Alignment.TopEnd,
        ) {
            AnimatedVisibility(visible = visible, enter = fadeIn(), exit = fadeOut()) {
                Row(
                    modifier =
                        Modifier
                            .padding(8.dp)
                            .background(MaterialTheme.colorScheme.scrim.copy(alpha = 0.6f), RoundedCornerShape(24.dp))
                            .padding(horizontal = 4.dp)
                            .onFocusChanged { focused = it.hasFocus }
                            .testTag("fullscreen_controls"),
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    ControlButton(
                        icon = Icons.Default.KeyboardArrowUp,
                        description = stringResource(R.string.fullscreen_controls_larger),
                        enabled = canStepFullscreenFontScale(fontScale, 1),
                        tag = "fullscreen_controls_font_up",
                    ) {
                        interacted()
                        onFontScaleChange(steppedFullscreenFontScale(fontScale, 1))
                    }
                    ControlButton(
                        icon = Icons.Default.KeyboardArrowDown,
                        description = stringResource(R.string.fullscreen_controls_smaller),
                        enabled = canStepFullscreenFontScale(fontScale, -1),
                        tag = "fullscreen_controls_font_down",
                    ) {
                        interacted()
                        onFontScaleChange(steppedFullscreenFontScale(fontScale, -1))
                    }
                    ControlButton(
                        icon = Icons.Default.Settings,
                        description = stringResource(R.string.player_dual_subtitle_settings),
                        enabled = true,
                        tag = "fullscreen_controls_settings",
                    ) {
                        interacted()
                        onSettings()
                    }
                }
            }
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
