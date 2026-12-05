package com.kienhoang.dualsubreplay.ui

import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/**
 * Runs the real Cinema and fullscreen scripts on an offline copy of m.youtube.com's player structure (checked against the live
 * page on 2026-12-05): `#player-container-id` holds `#player` (with `#movie_player`) and, beside it, the native controls in
 * `#player-control-container`. Instrumented: runs on a device or emulator only; it never loads YouTube.
 */
class CinemaNativePlayerWebViewTest {
    @Test
    fun cinemaKeepsYouTubesControlsVisibleAndClickableAndUndoesCleanly() {
        val result =
            run(
                webCinemaScript(enabled = true),
                """
                (function() {
                  const style = function(id) { return getComputedStyle(document.getElementById(id)); };
                  const on = {
                    controlsOpacity: style('player-control-container').opacity,
                    controlsPointer: style('player-control-container').pointerEvents,
                    buttonPointer: getComputedStyle(document.querySelector('.fullscreen-icon')).pointerEvents,
                    relatedOpacity: style('related').opacity,
                    relatedPointer: style('related').pointerEvents,
                    boxPosition: style('player-container-id').position,
                    playerPadding: style('player').paddingBottom,
                  };
                  ${webCinemaScript(enabled = false)}
                  on.marksLeft = document.querySelectorAll('[class*="dualsub-cinema"]').length;
                  on.htmlClass = document.documentElement.className;
                  on.paused = document.querySelector('video').paused;
                  on.time = document.querySelector('video').currentTime;
                  return JSON.stringify(on);
                })();
                """.trimIndent(),
            )
        assertEquals("1", result.getString("controlsOpacity"))
        assertEquals("auto", result.getString("controlsPointer"))
        assertEquals("auto", result.getString("buttonPointer"))
        assertEquals("0", result.getString("relatedOpacity"))
        assertEquals("none", result.getString("relatedPointer"))
        assertEquals("fixed", result.getString("boxPosition"))
        assertEquals("0px", result.getString("playerPadding"))
        assertEquals(0, result.getInt("marksLeft"))
        assertEquals("", result.getString("htmlClass"))
        assertTrue(result.getBoolean("paused"))
        assertEquals(12.0, result.getDouble("time"), 0.001)
    }

    @Test
    fun theRestyleStepsAsideWhileThePageIsFullscreen() {
        val result =
            run(
                webCinemaScript(enabled = true),
                """
                (function() {
                  const box = document.getElementById('player-container-id');
                  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: function() { return box; } });
                  const status = ${webCinemaScript(enabled = true).removeSuffix(";")};
                  return JSON.stringify({ status: status, marks: document.querySelectorAll('[class*="dualsub-cinema"]').length });
                })();
                """.trimIndent(),
            )
        assertEquals("off", result.getString("status"))
        assertEquals(0, result.getInt("marks"))
    }

    @Test
    fun theArmedTapPressesYouTubesOwnFullscreenButtonBesideThePlayerAndNothingElse() {
        val result =
            run(
                webFullscreenArmScript(),
                """
                (function() {
                  document.querySelector('video').dispatchEvent(new Event('touchend', { bubbles: true, cancelable: true }));
                  return JSON.stringify({
                    fullscreenPresses: window.fullscreenPresses,
                    videoTaps: window.videoTaps,
                    pending: !!window.__dualSubFullscreenArm,
                    paused: document.querySelector('video').paused,
                    time: document.querySelector('video').currentTime,
                  });
                })();
                """.trimIndent(),
            )
        assertEquals(1, result.getInt("fullscreenPresses"))
        assertEquals("the app's tap never reaches YouTube's player", 0, result.getInt("videoTaps"))
        assertEquals(false, result.getBoolean("pending"))
        assertTrue(result.getBoolean("paused"))
        assertEquals(12.0, result.getDouble("time"), 0.001)
    }

    /** Loads the fixture, runs [first], then [second], and returns what [second] reported. */
    private fun run(
        first: String,
        second: String,
    ): JSONObject {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val done = CountDownLatch(1)
        val result = AtomicReference<String>()
        val web = AtomicReference<WebView>()
        try {
            instrumentation.runOnMainSync {
                val view = WebView(instrumentation.targetContext)
                web.set(view)
                view.settings.javaScriptEnabled = true
                view.webViewClient =
                    object : WebViewClient() {
                        override fun onPageFinished(
                            view: WebView,
                            url: String,
                        ) {
                            view.evaluateJavascript(first) {
                                view.evaluateJavascript(second) { value ->
                                    result.set(value)
                                    done.countDown()
                                }
                            }
                        }
                    }
                view.loadDataWithBaseURL("https://m.youtube.com/watch?v=jNQXAC9IVRw", FIXTURE, "text/html", "UTF-8", null)
            }
            assertTrue(done.await(15, TimeUnit.SECONDS))
            return JSONObject(JSONObject("{\"v\":${result.get()}}").getString("v"))
        } finally {
            instrumentation.runOnMainSync { web.get()?.destroy() }
        }
    }

    private companion object {
        val FIXTURE =
            """
            <html><body>
            <div id="page">
              <div id="player-container-id" class="player-container" style="position:absolute;top:48px;left:0;right:0">
                <div id="player" class="player-size" style="position:relative;width:100%;padding-bottom:56.25%">
                  <div id="movie_player" class="html5-video-player"><div class="html5-video-container"><video></video></div></div>
                </div>
                <div id="player-control-container"><ytm-custom-control>
                  <button class="fullscreen-icon" onclick="window.fullscreenPresses++">full</button>
                </ytm-custom-control></div>
              </div>
              <div id="related">Related videos</div>
            </div>
            <script>
            window.fullscreenPresses = 0;
            window.videoTaps = 0;
            const video = document.querySelector('video');
            Object.defineProperty(video, 'paused', { get: function() { return true; } });
            Object.defineProperty(video, 'currentTime', { get: function() { return 12; } });
            document.getElementById('movie_player').addEventListener('touchend', function() { window.videoTaps++; });
            </script>
            </body></html>
            """.trimIndent()
    }
}
