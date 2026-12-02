package com.kienhoang.dualsubreplay.ui

import android.content.SharedPreferences
import android.webkit.WebView
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Theaters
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.kienhoang.dualsubreplay.R
import kotlinx.coroutines.delay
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

/**
 * Turns the cinema restyle on, or (when [enabled] is false) removes every trace of it. Idempotent: the app runs it again every
 * second, since a YouTube page changes video without reloading. It restyles only `#movie_player` (the player YouTube uses on its
 * touch and desktop pages) and clears what could trap a fixed box; everything else on the page is made transparent and unclickable, not removed, so its transcript
 * and description stay readable for the app. It returns "on", "off" or "fallback"; on "fallback" nothing is left changed.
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
          state.marked.forEach(function(element) { element.classList.remove('$CINEMA_PATH_CLASS', '$CINEMA_PLAYER_CLASS'); });
          if (state.style && state.style.parentNode) state.style.parentNode.removeChild(state.style);
          window.__dualSubCinema = null;
          window.dispatchEvent(new Event('resize'));
        }
      };
      if (!$enabled) { undo(); return 'off'; }
      const watch = window.location.pathname === '/watch';
      const id = watch ? new URLSearchParams(window.location.search).get('v') : null;
      const player = watch ? document.getElementById('movie_player') : null;
      const video = player ? player.querySelector('video') : null;
      if (!id || !player || !video || window.__dualSubCinemaFailed === id) { undo(); return 'fallback'; }
      if (state && state.player === player && state.id === id && state.style.isConnected) {
        const box = player.getBoundingClientRect();
        const fills = box.width >= window.innerWidth - 2 && box.height >= window.innerHeight - 2;
        if (!fills && Date.now() - state.at > 1500) { window.__dualSubCinemaFailed = id; undo(); return 'fallback'; }
        return 'on';
      }
      undo();
      const marked = [player];
      for (let element = player.parentElement; element && element !== html; element = element.parentElement) {
        element.classList.add('$CINEMA_PATH_CLASS');
        marked.push(element);
      }
      player.classList.add('$CINEMA_PLAYER_CLASS');
      const style = document.createElement('style');
      style.textContent =
        'html.$CINEMA_HTML_CLASS,html.$CINEMA_HTML_CLASS body{overflow:hidden !important;overscroll-behavior:none !important;}' +
        '.$CINEMA_PATH_CLASS{transform:none !important;filter:none !important;perspective:none !important;contain:none !important;' +
        'will-change:auto !important;clip-path:none !important;opacity:1 !important;isolation:auto !important;z-index:auto !important;' +
        'overflow:visible !important;container-type:normal !important;content-visibility:visible !important;' +
        'backdrop-filter:none !important;translate:none !important;scale:none !important;rotate:none !important;mask:none !important;}' +
        '.$CINEMA_PATH_CLASS > :not(.$CINEMA_PATH_CLASS):not(.$CINEMA_PLAYER_CLASS){opacity:0 !important;pointer-events:none !important;}' +
        'html.$CINEMA_HTML_CLASS #movie_player.$CINEMA_PLAYER_CLASS{position:fixed !important;top:0 !important;left:0 !important;' +
        'right:0 !important;bottom:0 !important;width:100vw !important;height:100vh !important;max-width:none !important;' +
        'max-height:none !important;margin:0 !important;padding:0 !important;z-index:2147483000 !important;background:#000 !important;}' +
        'html.$CINEMA_HTML_CLASS #movie_player.$CINEMA_PLAYER_CLASS .html5-video-container{position:absolute !important;top:0 !important;' +
        'left:0 !important;width:100% !important;height:100% !important;}' +
        'html.$CINEMA_HTML_CLASS #movie_player.$CINEMA_PLAYER_CLASS video{position:absolute !important;top:0 !important;left:0 !important;' +
        'width:100% !important;height:100% !important;object-fit:contain !important;}';
      (document.head || html).appendChild(style);
      html.classList.add('$CINEMA_HTML_CLASS');
      window.__dualSubCinema = { player: player, id: id, style: style, marked: marked, at: Date.now() };
      window.dispatchEvent(new Event('resize'));
      return 'on';
    })();
    """.trimIndent()

/** Applies the cinema restyle to the YouTube page while [wanted] is true, and removes it when it turns false. */
@Composable
internal fun CinemaPageScript(
    webView: WebView,
    wanted: StateFlow<Boolean>,
    active: StateFlow<Boolean>,
) {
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

/** The top bar button that enters and leaves Cinema while the video and the panel are side by side. */
@Composable
internal fun CinemaToggleButton(visible: Boolean) {
    if (!visible) return
    val context = LocalContext.current
    val preferences = remember(context) { studyPreferences(context) }
    val cinema = rememberScreenLayout().value == ScreenLayoutMode.CINEMA
    IconButton(
        onClick = { preferences.saveScreenLayout(if (cinema) ScreenLayoutMode.STANDARD else ScreenLayoutMode.CINEMA) },
        modifier = Modifier.testTag("cinema_toggle"),
    ) {
        Icon(
            Icons.Default.Theaters,
            contentDescription = stringResource(if (cinema) R.string.screen_layout_exit else R.string.screen_layout_enter),
            tint = if (cinema) MaterialTheme.colorScheme.primary else LocalContentColor.current,
        )
    }
}
