package com.kienhoang.dualsubreplay.ui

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
