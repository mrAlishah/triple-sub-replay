package com.kienhoang.dualsubreplay.ui

import android.view.KeyEvent
import android.view.Window
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider

// How a remote without a CC key reaches the subtitle box and its CC bubble (they sit over the video, where the page takes the
// arrow keys): ◀ on a transcript row's Play button jumps to them, ▶ on them jumps back to the panel, and the remote's CC key and
// Back work from anywhere (TvRemote.kt). Fork-owned; nothing here acts outside the TV layout.

/** In the TV layout, [direction] on this element runs [jump]; when it says no (nothing to jump to) the key keeps its normal move. */
internal fun Modifier.tvJumpOnArrow(
    direction: Key,
    jump: () -> Boolean,
): Modifier =
    composed {
        if (!LocalTvLayout.current) return@composed Modifier
        // The press that jumped is the press whose release is taken too; nothing else is held back.
        var tookDown by remember { mutableStateOf(false) }
        Modifier.onPreviewKeyEvent { event ->
            if (event.key != direction) return@onPreviewKeyEvent false
            when (event.type) {
                KeyEventType.KeyDown -> jump().also { tookDown = it }
                KeyEventType.KeyUp -> tookDown.also { tookDown = false }
                else -> false
            }
        }
    }

/** A transcript row's Play button: ◀ jumps to the subtitle box or its CC bubble, when one is on screen. */
internal fun Modifier.tvToOverlay(): Modifier = tvJumpOnArrow(Key.DirectionLeft) { TvRemoteKeys.focusOverlay() }

/**
 * The subtitle box (its surface) and the CC bubble: where the remote's focus lands, and ▶ goes back to the playing line. With
 * [takeFocusFromBox] the bubble also takes the focus when it replaces a box that had it (the cross was pressed), so it is not lost.
 */
internal fun Modifier.tvOverlayTarget(takeFocusFromBox: Boolean = false): Modifier =
    composed {
        if (!LocalTvLayout.current) return@composed Modifier
        if (takeFocusFromBox) {
            LaunchedEffect(Unit) {
                if (TvRemoteKeys.overlayFocused) {
                    TvRemoteKeys.overlayFocused = false
                    TvRemoteKeys.focusOverlay()
                }
            }
        }
        Modifier
            .focusRequester(TvRemoteKeys.overlayEntry)
            .tvJumpOnArrow(Key.DirectionRight) { TvRemoteKeys.focusPanel?.invoke() == true }
    }

/** The subtitle box with its bar: tells [TvRemoteKeys] while the focus is anywhere in it, so Back goes back to the video. */
internal fun Modifier.tvOverlayWatch(): Modifier =
    composed {
        if (!LocalTvLayout.current) return@composed Modifier
        Modifier.onFocusChanged { TvRemoteKeys.overlayFocused = it.hasFocus }
    }

/** What the fullscreen window does with a remote key ([FullscreenOkKeys]). */
internal enum class FullscreenKey {
    /** Hand it on to the video or the focused button, as before. */
    PASS,

    /** Keep it for now: an OK press that may become a hold. */
    HOLD,

    /** Move the focus to the subtitle box (its bar shows), and keep the key. */
    FOCUS_OVERLAY,

    /** A short OK: hand on the held press and then this release, so the video gets the whole press. */
    REPLAY,

    /** Keep it: the rest of a press already used. */
    TAKE,
}

/**
 * Fullscreen is its own dialog window, so the remote's keys never pass MainActivity and [TvRemoteKeys]: this is the way to the
 * subtitle box there. The CC key, or OK held on the video, moves the focus to the box; a short OK still reaches the video, handed
 * on when it is let go. With the focus already in the box or its bar, keys go to them unchanged.
 */
internal class FullscreenOkKeys {
    private var held = false
    private var used = false

    fun onKey(
        keyCode: Int,
        down: Boolean,
        repeat: Int,
        overlayFocused: Boolean,
    ): FullscreenKey {
        if (keyCode == KeyEvent.KEYCODE_CAPTIONS) return if (down && repeat == 0) FullscreenKey.FOCUS_OVERLAY else FullscreenKey.TAKE
        val ok = keyCode == KeyEvent.KEYCODE_DPAD_CENTER || keyCode == KeyEvent.KEYCODE_ENTER || keyCode == KeyEvent.KEYCODE_NUMPAD_ENTER
        if (!ok || (overlayFocused && !held && !used)) return FullscreenKey.PASS
        if (!down) {
            val action = if (held) FullscreenKey.REPLAY else FullscreenKey.TAKE
            held = false
            used = false
            return action
        }
        if (repeat == 0) {
            held = true
            return FullscreenKey.HOLD
        }
        if (!held) return FullscreenKey.TAKE
        held = false
        used = true
        return FullscreenKey.FOCUS_OVERLAY
    }
}

/** Puts [FullscreenOkKeys] on the fullscreen dialog's window, in the TV layout only. */
@Composable
internal fun FullscreenRemoteKeys() {
    if (!LocalTvLayout.current) return
    val window = (LocalView.current.parent as? DialogWindowProvider)?.window ?: return
    DisposableEffect(window) {
        val original = window.callback
        val hook = FullscreenKeyHook(original)
        window.callback = hook
        onDispose { if (window.callback === hook) window.callback = original }
    }
}

private class FullscreenKeyHook(
    private val original: Window.Callback,
) : Window.Callback by original {
    private val keys = FullscreenOkKeys()
    private var heldDown: KeyEvent? = null

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action != KeyEvent.ACTION_DOWN && event.action != KeyEvent.ACTION_UP) return original.dispatchKeyEvent(event)
        val down = event.action == KeyEvent.ACTION_DOWN
        return when (keys.onKey(event.keyCode, down, event.repeatCount, TvRemoteKeys.overlayFocused)) {
            FullscreenKey.PASS -> original.dispatchKeyEvent(event)
            FullscreenKey.HOLD -> {
                heldDown = event
                true
            }
            FullscreenKey.FOCUS_OVERLAY -> {
                heldDown = null
                TvRemoteKeys.focusOverlay()
                true
            }
            FullscreenKey.REPLAY -> {
                heldDown?.let(original::dispatchKeyEvent)
                heldDown = null
                original.dispatchKeyEvent(event)
            }
            FullscreenKey.TAKE -> true
        }
    }
}
