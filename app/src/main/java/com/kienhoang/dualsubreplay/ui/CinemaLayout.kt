package com.kienhoang.dualsubreplay.ui

import android.content.SharedPreferences
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.webkit.WebView
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Fullscreen
import androidx.compose.material.icons.filled.Theaters
import androidx.compose.material.icons.filled.VerticalSplit
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.kienhoang.dualsubreplay.R
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive

// Split Screen Cinema (docs/specs/2026-12-02-tv-split-screen-cinema.md): in the landscape split (and always on TV) the video
// fills the whole left panel and the transcript stays on the right. Fork-owned; the one WebView, the one player and the
// existing divider (LANDSCAPE_VIDEO_FRACTION_PREFERENCE) are reused. The page is only restyled, reversibly, never reloaded.

/** Per tab: how the video is shown beside the transcript. */
internal const val SCREEN_LAYOUT_PREFERENCE = "screen_layout_mode"

internal enum class ScreenLayoutMode(
    val storageValue: String,
) {
    STANDARD("standard"),
    CINEMA("cinema"),
}

/** The saved layout; anything unknown is the standard one. */
internal fun storedScreenLayout(raw: String?): ScreenLayoutMode =
    ScreenLayoutMode.entries.firstOrNull { it.storageValue == raw } ?: ScreenLayoutMode.STANDARD

/**
 * Whether the page should be restyled: only with the video and the panel side by side, and never in fullscreen, which stays its
 * own presentation.
 */
internal fun cinemaWanted(
    mode: ScreenLayoutMode,
    sideBySide: Boolean,
    fullscreen: Boolean,
): Boolean = mode == ScreenLayoutMode.CINEMA && sideBySide && !fullscreen

/** Published by [DualSubApp]; read by the page scripts and by Back, like [youtubeFullscreenActive]. */
internal val cinemaPageWanted = MutableStateFlow(false)

/** What the last page check found: "on", "off" or "fallback" (the standard layout stayed). */
internal val cinemaPageStatus = MutableStateFlow("off")

private const val CINEMA_CHECK_MS = 1_000L

/** The preference key and the class names the script uses; tests pin them. */
internal const val CINEMA_HTML_CLASS = "dualsub-cinema"
internal const val CINEMA_PATH_CLASS = "dualsub-cinema-path"
internal const val CINEMA_PLAYER_CLASS = "dualsub-cinema-player"
internal const val CINEMA_FILL_CLASS = "dualsub-cinema-fill"

/**
 * Turns the cinema restyle on, or (when [enabled] is false) removes every trace of it. Idempotent: the app runs it again every
 * second, since a YouTube page changes video without reloading. It only moves and sizes YouTube's player box: on the touch site
 * (m.youtube.com, the TV layout) that is `#player-container-id`, which holds `#movie_player` and, beside it, the native controls
 * (`#player-control-container`: play, seek bar, time, settings, captions, fullscreen); on the desktop site the controls are inside
 * `#movie_player`, so the box is the player itself. The box fills the WebView; nothing inside it is hidden, restyled or made
 * unclickable, so YouTube keeps showing and auto-hiding its own controls. Everything else on the page is made transparent and
 * unclickable, not removed, so its transcript and description stay readable for the app. Every rule hangs on the `<html>` class,
 * and the page's own fullscreen always wins: while it is on, the restyle is removed. It returns "on", "off" or "fallback"; on
 * "fallback" nothing is left changed.
 */
internal fun webCinemaScript(enabled: Boolean): String =
    """
    (function() {
      const host = window.location.hostname.toLowerCase().replace(/\.${'$'}/, '');
      if (window.location.protocol !== 'https:' || !(host === 'youtube.com' || host.endsWith('.youtube.com'))) return 'off';
      const html = document.documentElement;
      const state = window.__dualSubCinema;
      const undo = function() {
        html.classList.remove('$CINEMA_HTML_CLASS');
        if (state) {
          state.marked.forEach(function(element) {
            element.classList.remove('$CINEMA_PATH_CLASS', '$CINEMA_PLAYER_CLASS', '$CINEMA_FILL_CLASS');
          });
          if (state.style && state.style.parentNode) state.style.parentNode.removeChild(state.style);
          window.__dualSubCinema = null;
          window.dispatchEvent(new Event('resize'));
        }
      };
      if (!$enabled || document.fullscreenElement || document.webkitFullscreenElement) { undo(); return 'off'; }
      const watch = window.location.pathname === '/watch';
      const id = watch ? new URLSearchParams(window.location.search).get('v') : null;
      const player = watch ? document.getElementById('movie_player') : null;
      const video = player ? player.querySelector('video') : null;
      if (!id || !player || !video || window.__dualSubCinemaFailed === id) { undo(); return 'fallback'; }
      const container = document.getElementById('player-container-id');
      const box = container && container.contains(player) ? container : player;
      if (state && state.box === box && state.player === player && state.id === id && state.style.isConnected &&
        html.classList.contains('$CINEMA_HTML_CLASS')) {
        const rect = box.getBoundingClientRect();
        const fills = rect.width >= window.innerWidth - 2 && rect.height >= window.innerHeight - 2;
        if (!fills && Date.now() - state.at > 1500) { window.__dualSubCinemaFailed = id; undo(); return 'fallback'; }
        return 'on';
      }
      undo();
      const marked = [box];
      for (let element = box.parentElement; element && element !== html; element = element.parentElement) {
        element.classList.add('$CINEMA_PATH_CLASS');
        marked.push(element);
      }
      for (let element = player; element && element !== box; element = element.parentElement) {
        element.classList.add('$CINEMA_FILL_CLASS');
        marked.push(element);
      }
      box.classList.add('$CINEMA_PLAYER_CLASS');
      const style = document.createElement('style');
      style.textContent =
        'html.$CINEMA_HTML_CLASS,html.$CINEMA_HTML_CLASS body{overflow:hidden !important;overscroll-behavior:none !important;}' +
        'html.$CINEMA_HTML_CLASS .$CINEMA_PATH_CLASS{transform:none !important;filter:none !important;perspective:none !important;' +
        'contain:none !important;will-change:auto !important;clip-path:none !important;opacity:1 !important;isolation:auto !important;' +
        'z-index:auto !important;overflow:visible !important;container-type:normal !important;content-visibility:visible !important;' +
        'backdrop-filter:none !important;translate:none !important;scale:none !important;rotate:none !important;mask:none !important;}' +
        'html.$CINEMA_HTML_CLASS .$CINEMA_PATH_CLASS > :not(.$CINEMA_PATH_CLASS):not(.$CINEMA_PLAYER_CLASS){opacity:0 !important;' +
        'pointer-events:none !important;}' +
        'html.$CINEMA_HTML_CLASS .$CINEMA_PLAYER_CLASS{position:fixed !important;top:0 !important;left:0 !important;right:0 !important;' +
        'bottom:0 !important;width:100vw !important;height:100vh !important;max-width:none !important;max-height:none !important;' +
        'margin:0 !important;padding:0 !important;z-index:2147483000 !important;background:#000 !important;}' +
        'html.$CINEMA_HTML_CLASS .$CINEMA_FILL_CLASS{position:absolute !important;top:0 !important;left:0 !important;' +
        'width:100% !important;height:100% !important;max-width:none !important;max-height:none !important;margin:0 !important;' +
        'padding:0 !important;}' +
        'html.$CINEMA_HTML_CLASS #movie_player .html5-video-container{position:absolute !important;top:0 !important;' +
        'left:0 !important;width:100% !important;height:100% !important;}' +
        'html.$CINEMA_HTML_CLASS #movie_player video{position:absolute !important;top:0 !important;left:0 !important;' +
        'width:100% !important;height:100% !important;object-fit:contain !important;}';
      (document.head || html).appendChild(style);
      html.classList.add('$CINEMA_HTML_CLASS');
      window.__dualSubCinema = { box: box, player: player, id: id, style: style, marked: marked, at: Date.now() };
      window.dispatchEvent(new Event('resize'));
      return 'on';
    })();
    """.trimIndent()

// The three-state screen mode button (docs/specs/2026-12-04-tv-overlay-interaction-refinements.md). The mode is never stored a
// second time: fullscreen is the page's own native fullscreen (youtubeFullscreenActive), the rest is the saved layout above.

internal enum class ScreenMode { STANDARD, CINEMA, FULLSCREEN }

internal fun currentScreenMode(
    layout: ScreenLayoutMode,
    fullscreen: Boolean,
): ScreenMode =
    when {
        fullscreen -> ScreenMode.FULLSCREEN
        layout == ScreenLayoutMode.CINEMA -> ScreenMode.CINEMA
        else -> ScreenMode.STANDARD
    }

/** One press: Standard, Cinema, Fullscreen, Standard again. With no video to make fullscreen, Cinema goes back to Standard. */
internal fun nextScreenMode(
    current: ScreenMode,
    canFullscreen: Boolean,
): ScreenMode =
    when (current) {
        ScreenMode.STANDARD -> ScreenMode.CINEMA
        ScreenMode.CINEMA -> if (canFullscreen) ScreenMode.FULLSCREEN else ScreenMode.STANDARD
        ScreenMode.FULLSCREEN -> ScreenMode.STANDARD
    }

/** What a move does: the layout to save (null keeps it) and whether to enter (true) or leave (false) fullscreen (null: neither). */
internal data class ScreenModeChange(
    val save: ScreenLayoutMode?,
    val fullscreen: Boolean?,
)

/** Fullscreen keeps the saved layout (it is temporary); leaving it for Standard saves Standard, so native exits return to Cinema. */
internal fun screenModeChange(
    current: ScreenMode,
    next: ScreenMode,
): ScreenModeChange =
    when (next) {
        ScreenMode.FULLSCREEN -> ScreenModeChange(save = null, fullscreen = true)
        ScreenMode.CINEMA -> ScreenModeChange(ScreenLayoutMode.CINEMA, fullscreen = false.takeIf { current == ScreenMode.FULLSCREEN })
        ScreenMode.STANDARD -> ScreenModeChange(ScreenLayoutMode.STANDARD, fullscreen = false.takeIf { current == ScreenMode.FULLSCREEN })
    }

/** Asks the open page ([CinemaPageScript]) to enter (true) or leave (false) its native fullscreen. */
internal val youtubeFullscreenRequests = MutableSharedFlow<Boolean>(extraBufferCapacity = 1)

internal fun applyScreenModeChange(
    preferences: SharedPreferences,
    change: ScreenModeChange,
) {
    change.save?.let { preferences.saveScreenLayout(it) }
    change.fullscreen?.let { youtubeFullscreenRequests.tryEmit(it) }
}

/** How long the page waits for the app's tap that carries the fullscreen request. */
internal const val FULLSCREEN_ARM_MS = 1_500L

/**
 * Native fullscreen needs a real user gesture in the page, which `evaluateJavascript` cannot give. So this arms a one-shot
 * listener on a YouTube watch page, and the app then sends one tap to the WebView: inside that trusted tap the listener keeps the
 * tap from YouTube and presses YouTube's own fullscreen button (or asks the player box with its controls), so the page enters
 * fullscreen with YouTube's own controls and exit button, the way its own button does (`onShowCustomView`). Returns "armed",
 * "busy" (a request is still pending: YouTube's button is a toggle, so a second tap could turn fullscreen off again), "none" (no
 * video, or already fullscreen) or "off" (not YouTube). At the tap it checks again that the page is not fullscreen yet and still
 * shows the same video; every way out removes the listeners and the pending mark.
 */
internal fun webFullscreenArmScript(): String =
    """
    (function() {
      const host = window.location.hostname.toLowerCase().replace(/\.${'$'}/, '');
      if (window.location.protocol !== 'https:' || !(host === 'youtube.com' || host.endsWith('.youtube.com'))) return 'off';
      const player = window.location.pathname === '/watch' ? document.getElementById('movie_player') : null;
      const fullscreen = function() { return !!(document.fullscreenElement || document.webkitFullscreenElement); };
      const videoId = function() { return new URLSearchParams(window.location.search).get('v'); };
      if (!player || !player.querySelector('video') || fullscreen()) return 'none';
      if (window.__dualSubFullscreenArm) return 'busy';
      window.__dualSubFullscreenArm = true;
      const id = videoId();
      const until = Date.now() + $FULLSCREEN_ARM_MS;
      const types = ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click'];
      const done = function() {
        types.forEach(function(type) { window.removeEventListener(type, swallow, true); });
        window.__dualSubFullscreenArm = false;
      };
      const swallow = function(event) {
        if (Date.now() > until) { done(); return; }
        event.stopImmediatePropagation();
        if (event.cancelable) event.preventDefault();
        if (event.type !== 'touchend') return;
        done();
        if (fullscreen() || videoId() !== id || !player.isConnected) return;
        // The touch site keeps its controls beside the player, in #player-container-id, and makes that box fullscreen itself.
        const container = document.getElementById('player-container-id');
        const box = container && container.contains(player) ? container : player;
        const button = box.querySelector('.ytp-fullscreen-button, .fullscreen-icon');
        if (button) { button.click(); return; }
        const enter = box.requestFullscreen || box.webkitRequestFullscreen;
        if (enter) enter.call(box);
      };
      types.forEach(function(type) { window.addEventListener(type, swallow, { capture: true, passive: false }); });
      setTimeout(done, $FULLSCREEN_ARM_MS);
      return 'armed';
    })();
    """.trimIndent()

private fun WebView.enterNativeFullscreen() {
    // Not laid out: no tap could follow, and the armed page would swallow the person's own touches until the timeout.
    if (width <= 0 || height <= 0) return
    evaluateJavascript(webFullscreenArmScript()) { result ->
        if (result?.trim('"') == "armed") tapCenter()
    }
}

/** One real tap at the middle of the page (the video), the gesture the page needs for fullscreen. */
private fun WebView.tapCenter() {
    val x = width / 2f
    val y = height / 2f
    val time = SystemClock.uptimeMillis()
    listOf(MotionEvent.ACTION_DOWN to time, MotionEvent.ACTION_UP to time + TAP_MS).forEach { (action, at) ->
        val event = MotionEvent.obtain(time, at, action, x, y, 0)
        event.source = InputDevice.SOURCE_TOUCHSCREEN
        dispatchTouchEvent(event)
        event.recycle()
    }
}

private const val TAP_MS = 50L

/** Applies the cinema restyle to the YouTube page while [wanted] is true, and removes it when it turns false. */
@Composable
internal fun CinemaPageScript(
    webView: WebView,
    wanted: StateFlow<Boolean>,
    active: StateFlow<Boolean>,
) {
    // The screen mode button's fullscreen requests: enter the page's own way; leave the way Back does.
    LaunchedEffect(webView) {
        youtubeFullscreenRequests.collect { enter ->
            if (enter) webView.enterNativeFullscreen() else webView.webChromeClient?.onHideCustomView()
        }
    }
    val on by wanted.collectAsStateWithLifecycle()
    var installed by remember(webView) { mutableStateOf(false) }
    LaunchedEffect(webView, on, active) {
        active.whileOn {
            if (!on) {
                if (installed) webView.evaluateJavascript(webCinemaScript(enabled = false), null)
                installed = false
                cinemaPageStatus.value = "off"
                return@whileOn
            }
            installed = true
            val script = webCinemaScript(enabled = true)
            while (isActive) {
                if (isYouTubeWebUrl(webView.url.orEmpty())) {
                    webView.evaluateJavascript(script) { result -> cinemaPageStatus.value = result.orEmpty().trim('"') }
                }
                delay(CINEMA_CHECK_MS)
            }
        }
    }
}

/** The saved layout of the open tab, following every change (the settings page, the top bar button, a tab switch). */
@Composable
internal fun rememberScreenLayout(): State<ScreenLayoutMode> {
    val context = LocalContext.current
    val preferences = remember(context) { studyPreferences(context) }
    val mode = remember(preferences) { mutableStateOf(storedScreenLayout(preferences.getString(SCREEN_LAYOUT_PREFERENCE, null))) }
    DisposableEffect(preferences) {
        val listener =
            SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
                if (key == null || key == SCREEN_LAYOUT_PREFERENCE) {
                    mode.value = storedScreenLayout(preferences.getString(SCREEN_LAYOUT_PREFERENCE, null))
                }
            }
        preferences.registerOnSharedPreferenceChangeListener(listener)
        mode.value = storedScreenLayout(preferences.getString(SCREEN_LAYOUT_PREFERENCE, null))
        onDispose { preferences.unregisterOnSharedPreferenceChangeListener(listener) }
    }
    return mode
}

internal fun SharedPreferences.saveScreenLayout(mode: ScreenLayoutMode) {
    edit().putString(SCREEN_LAYOUT_PREFERENCE, mode.storageValue).apply()
}

/** Settings → Screen layout: Standard or Split Screen Cinema, saved per tab. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ScreenLayoutSetting() {
    val context = LocalContext.current
    val preferences = remember(context) { studyPreferences(context) }
    val mode by rememberScreenLayout()
    Column(Modifier.fillMaxWidth().settingAnchor("screen_layout")) {
        Text(stringResource(R.string.screen_layout_title), style = MaterialTheme.typography.bodyLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(
                ScreenLayoutMode.STANDARD to R.string.screen_layout_standard,
                ScreenLayoutMode.CINEMA to R.string.screen_layout_cinema,
            ).forEach { (option, label) ->
                FilterChip(
                    selected = mode == option,
                    onClick = { preferences.saveScreenLayout(option) },
                    label = { Text(stringResource(label)) },
                    modifier = Modifier.testTag("screen_layout_${option.storageValue}"),
                )
            }
        }
        Text(stringResource(R.string.screen_layout_description), style = MaterialTheme.typography.bodySmall)
    }
}

/** Publishes whether Cinema is on, for the page script and Back; here, so the screen composable stays small. */
@Composable
internal fun PublishCinemaState(sideBySide: Boolean) {
    val layout by rememberScreenLayout()
    val fullscreen by youtubeFullscreenActive.collectAsStateWithLifecycle()
    val wanted = cinemaWanted(layout, sideBySide, fullscreen)
    LaunchedEffect(wanted) { cinemaPageWanted.value = wanted }
    DisposableEffect(Unit) { onDispose { cinemaPageWanted.value = false } }
}

internal fun screenModeIcon(mode: ScreenMode): ImageVector =
    when (mode) {
        ScreenMode.STANDARD -> Icons.Default.VerticalSplit
        ScreenMode.CINEMA -> Icons.Default.Theaters
        ScreenMode.FULLSCREEN -> Icons.Default.Fullscreen
    }

/** "Screen mode: Standard. Switch to Split Screen Cinema", for screen readers and the remote's focus hint. */
@Composable
internal fun screenModeDescription(
    current: ScreenMode,
    next: ScreenMode,
): String = stringResource(R.string.screen_mode_button, screenModeName(current), screenModeName(next))

@Composable
private fun screenModeName(mode: ScreenMode): String =
    stringResource(
        when (mode) {
            ScreenMode.STANDARD -> R.string.screen_layout_standard
            ScreenMode.CINEMA -> R.string.screen_layout_cinema
            ScreenMode.FULLSCREEN -> R.string.screen_mode_fullscreen
        },
    )

/**
 * The top bar's screen mode button while the video and the panel are side by side: one press moves Standard, Split Screen
 * Cinema, Fullscreen, Standard. [hasVideo] says whether there is a video to make fullscreen.
 */
@Composable
internal fun CinemaToggleButton(
    visible: Boolean,
    hasVideo: Boolean,
) {
    if (!visible) return
    val context = LocalContext.current
    val preferences = remember(context) { studyPreferences(context) }
    val layout by rememberScreenLayout()
    val fullscreen by youtubeFullscreenActive.collectAsStateWithLifecycle()
    val current = currentScreenMode(layout, fullscreen)
    val next = nextScreenMode(current, hasVideo)
    IconButton(
        onClick = { applyScreenModeChange(preferences, screenModeChange(current, next)) },
        modifier = Modifier.testTag("cinema_toggle"),
    ) {
        Icon(
            screenModeIcon(current),
            contentDescription = screenModeDescription(current, next),
            tint = if (current == ScreenMode.STANDARD) LocalContentColor.current else MaterialTheme.colorScheme.primary,
        )
    }
}
