package com.kienhoang.dualsubreplay.ui

import android.view.KeyEvent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import com.kienhoang.dualsubreplay.data.AnalyzedToken
import com.kienhoang.dualsubreplay.data.PartOfSpeech
import com.kienhoang.dualsubreplay.data.WordTap
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** docs/specs/2026-12-04-tv-overlay-interaction-refinements.md: screen modes, fullscreen remote keys, the bar's activation, pausing. */
class TvOverlayRefinementsTest {
    // Screen modes

    @Test
    fun onePressMovesStandardCinemaFullscreenAndBackToStandard() {
        var mode = ScreenMode.STANDARD
        val seen = mutableListOf(mode)
        repeat(3) {
            mode = nextScreenMode(mode, canFullscreen = true)
            seen += mode
        }
        assertEquals(listOf(ScreenMode.STANDARD, ScreenMode.CINEMA, ScreenMode.FULLSCREEN, ScreenMode.STANDARD), seen)
    }

    @Test
    fun withoutAVideoCinemaGoesBackToStandardInsteadOfFullscreen() {
        assertEquals(ScreenMode.STANDARD, nextScreenMode(ScreenMode.CINEMA, canFullscreen = false))
        assertEquals(ScreenMode.CINEMA, nextScreenMode(ScreenMode.STANDARD, canFullscreen = false))
    }

    @Test
    fun theButtonFollowsTheNativeFullscreenWithoutAStateOfItsOwn() {
        // Native controls or Back change only youtubeFullscreenActive; the button reads it.
        assertEquals(ScreenMode.FULLSCREEN, currentScreenMode(ScreenLayoutMode.CINEMA, fullscreen = true))
        assertEquals(ScreenMode.FULLSCREEN, currentScreenMode(ScreenLayoutMode.STANDARD, fullscreen = true))
        // Leaving it natively returns to the saved layout: fullscreen is temporary.
        assertEquals(ScreenMode.CINEMA, currentScreenMode(ScreenLayoutMode.CINEMA, fullscreen = false))
        assertEquals(ScreenMode.STANDARD, currentScreenMode(ScreenLayoutMode.STANDARD, fullscreen = false))
    }

    @Test
    fun eachMoveSavesOrAsksForFullscreenAndNeverBoth() {
        assertEquals(ScreenModeChange(ScreenLayoutMode.CINEMA, null), screenModeChange(ScreenMode.STANDARD, ScreenMode.CINEMA))
        // Entering fullscreen keeps the saved layout (Cinema), so a native exit lands back in Cinema.
        assertEquals(ScreenModeChange(null, true), screenModeChange(ScreenMode.CINEMA, ScreenMode.FULLSCREEN))
        assertEquals(ScreenModeChange(ScreenLayoutMode.STANDARD, false), screenModeChange(ScreenMode.FULLSCREEN, ScreenMode.STANDARD))
        assertEquals(ScreenModeChange(ScreenLayoutMode.STANDARD, null), screenModeChange(ScreenMode.CINEMA, ScreenMode.STANDARD))
    }

    @Test
    fun applyingAMoveWritesOnlyThisTabsLayoutKey() {
        val preferences = FakePrefs()
        applyScreenModeChange(preferences, screenModeChange(ScreenMode.STANDARD, ScreenMode.CINEMA))
        assertEquals("cinema", preferences.map[SCREEN_LAYOUT_PREFERENCE])
        applyScreenModeChange(preferences, screenModeChange(ScreenMode.CINEMA, ScreenMode.FULLSCREEN))
        assertEquals("cinema", preferences.map[SCREEN_LAYOUT_PREFERENCE])
        applyScreenModeChange(preferences, screenModeChange(ScreenMode.FULLSCREEN, ScreenMode.STANDARD))
        assertEquals("standard", preferences.map[SCREEN_LAYOUT_PREFERENCE])
        assertEquals(setOf(SCREEN_LAYOUT_PREFERENCE), preferences.map.keys)
    }

    @Test
    fun theFullscreenScriptRunsOnlyOnAYouTubeVideoAndNeverReloadsOrNavigates() {
        val script = webFullscreenArmScript()
        assertTrue(script.contains("window.location.protocol !== 'https:'"))
        assertTrue(script.contains("host.endsWith('.youtube.com')"))
        assertTrue(script.contains("window.location.pathname === '/watch'"))
        assertTrue(script.contains("return 'none'"))
        assertTrue(script.contains("document.fullscreenElement"))
        // The page's own fullscreen button, or the player itself: the native path, no second player.
        assertTrue(script.contains(".ytp-fullscreen-button"))
        assertTrue(script.contains("requestFullscreen"))
        // The app's tap never reaches YouTube, and the listener cleans up after itself.
        assertTrue(script.contains("stopImmediatePropagation"))
        assertTrue(script.contains("setTimeout(done, $FULLSCREEN_ARM_MS)"))
        listOf("reload", "location.href", "location.assign", ".src =", "play()", "pause()", "currentTime").forEach {
            assertFalse(it, script.contains(it))
        }
    }

    @Test
    fun aSecondPressWhileARequestIsPendingNeverTapsAgain() {
        val script = webFullscreenArmScript()
        // YouTube's fullscreen button toggles: a second armed tap could turn fullscreen off again.
        assertTrue(script.contains("if (window.__dualSubFullscreenArm) return 'busy';"))
        assertTrue(script.indexOf("return 'busy'") < script.indexOf("window.addEventListener"))
        // Every way out (the tap, the timeout, a late event) runs done(), which clears the pending mark and every listener.
        val done = script.substringAfter("const done = function() {").substringBefore("};")
        assertTrue(done.contains("window.removeEventListener(type, swallow, true)"))
        assertTrue(done.contains("window.__dualSubFullscreenArm = false"))
        assertTrue(script.contains("if (Date.now() > until) { done(); return; }"))
    }

    @Test
    fun theTapActsOnlyIfThePageIsStillNotFullscreenOnTheSameVideo() {
        val handler = webFullscreenArmScript().substringAfter("if (event.type !== 'touchend') return;")
        val check = handler.indexOf("if (fullscreen() || videoId() !== id || !player.isConnected) return;")
        assertTrue(check >= 0)
        assertTrue("checked before the button is pressed", check < handler.indexOf("button.click()"))
        assertTrue("checked before the player is asked", check < handler.indexOf("enter.call(box)"))
    }

    @Test
    fun fullscreenPressesYouTubesOwnButtonBesideThePlayerOrAsksTheBoxWithTheControls() {
        val handler = webFullscreenArmScript().substringAfter("if (event.type !== 'touchend') return;")
        // On m.youtube.com the fullscreen button sits in #player-control-container, outside #movie_player; asking #movie_player
        // alone made only the video fullscreen, without YouTube's controls or exit button.
        assertTrue(handler.contains("const box = container && container.contains(player) ? container : player;"))
        assertTrue(handler.contains("box.querySelector('.ytp-fullscreen-button, .fullscreen-icon')"))
        assertTrue(handler.indexOf("button.click()") < handler.indexOf("enter.call(box)"))
        assertFalse(handler.contains("player.querySelector('.ytp-fullscreen-button"))
        assertFalse(handler.contains("enter.call(player)"))
    }

    @Test
    fun onATvThePlayerNeverHidesTheMousePointer() {
        // The touch site's .ytp-autohide{cursor:none} is never lifted by a mouse move; the TV style only puts the pointer back.
        val script = webTvFocusScript(true)
        assertTrue(script.contains(".ytp-autohide{cursor:auto !important;}"))
        assertEquals(1, Regex("cursor").findAll(script).count())
    }

    // Hover shows the bar

    private fun hover(
        type: PointerEventType = PointerEventType.Move,
        pointer: PointerType = PointerType.Mouse,
        pressed: Boolean = false,
        at: Offset = Offset(10f, 10f),
        last: Offset? = Offset(4f, 4f),
    ) = hoverRevealsOverlayBar(type, pointer, pressed, at, last)

    @Test
    fun aMovingMouseOrPenShowsTheBarAndAStillOneDoesNot() {
        assertTrue(hover())
        assertTrue(hover(type = PointerEventType.Enter, last = null))
        assertTrue(hover(pointer = PointerType.Stylus))
        // Standing still: the 8 s run out under a cursor that does not move.
        assertFalse(hover(last = Offset(10f, 10f)))
        // The hover Enter after a click that hid the bar comes at the same spot: the bar stays hidden until the mouse moves.
        assertFalse(hover(type = PointerEventType.Enter, last = Offset(10f, 10f)))
    }

    @Test
    fun touchDragsPressesAndExitsNeverShowTheBarByHover() {
        assertFalse(hover(pointer = PointerType.Touch))
        assertFalse(hover(pressed = true))
        assertFalse(hover(type = PointerEventType.Exit))
        assertFalse(hover(type = PointerEventType.Press))
        assertFalse(hover(type = PointerEventType.Release))
    }

    @Test
    fun aClickOnTheBackgroundHidesTheBarAndOnlyTheNextMovementBringsItBack() {
        val controls = OverlayControlsState()
        controls.interacted()
        assertTrue(controls.visible)
        controls.hide()
        assertFalse(controls.visible)
        // A press inside that ends does not bring it back; only the next movement does.
        controls.pressedInside = true
        controls.touched()
        controls.pressEnded()
        assertFalse(controls.visible)
    }

    // Fullscreen remote keys

    private fun FullscreenOkKeys.press(
        code: Int,
        repeats: Int = 0,
        overlayFocused: Boolean = false,
    ): List<FullscreenKey> =
        buildList {
            for (repeat in 0..repeats) add(onKey(code, down = true, repeat = repeat, overlayFocused = overlayFocused))
            add(onKey(code, down = false, repeat = 0, overlayFocused = overlayFocused))
        }

    @Test
    fun theCcKeyFocusesTheBoxInFullscreen() {
        assertEquals(listOf(FullscreenKey.FOCUS_OVERLAY, FullscreenKey.TAKE), FullscreenOkKeys().press(KeyEvent.KEYCODE_CAPTIONS))
    }

    @Test
    fun aShortOkStillReachesTheVideoWhole() {
        assertEquals(listOf(FullscreenKey.HOLD, FullscreenKey.REPLAY), FullscreenOkKeys().press(KeyEvent.KEYCODE_DPAD_CENTER))
        assertEquals(listOf(FullscreenKey.HOLD, FullscreenKey.REPLAY), FullscreenOkKeys().press(KeyEvent.KEYCODE_ENTER))
    }

    @Test
    fun holdingOkOnTheVideoFocusesTheBoxOnceAndKeepsTheRestOfThePress() {
        val keys = FullscreenOkKeys()
        assertEquals(
            listOf(FullscreenKey.HOLD, FullscreenKey.FOCUS_OVERLAY, FullscreenKey.TAKE, FullscreenKey.TAKE),
            keys.press(KeyEvent.KEYCODE_DPAD_CENTER, repeats = 2),
        )
        // The next press starts fresh.
        assertEquals(listOf(FullscreenKey.HOLD, FullscreenKey.REPLAY), keys.press(KeyEvent.KEYCODE_DPAD_CENTER))
    }

    @Test
    fun withTheFocusInTheBoxOrBarOkAndArrowsGoToTheButtons() {
        assertEquals(
            listOf(FullscreenKey.PASS, FullscreenKey.PASS, FullscreenKey.PASS),
            FullscreenOkKeys().press(KeyEvent.KEYCODE_DPAD_CENTER, repeats = 1, overlayFocused = true),
        )
        listOf(KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_BACK).forEach { code ->
            assertEquals(listOf(FullscreenKey.PASS, FullscreenKey.PASS), FullscreenOkKeys().press(code))
        }
    }

    // The bar's activation

    @Test
    fun theBarIsHiddenUntilALongPressOrTheRemoteAndATouchAloneNeverShowsIt() {
        val controls = OverlayControlsState()
        assertFalse(controls.visible)
        controls.touched()
        assertFalse(controls.visible)
        controls.focus(hasFocus = true, byKeys = false)
        assertFalse("a mouse click's focus is not the remote", controls.visible)
        controls.focus(hasFocus = false, byKeys = false)
        controls.focus(hasFocus = true, byKeys = true)
        assertTrue(controls.visible)
    }

    @Test
    fun aPressElsewhereHidesTheBarAndAPressOnItKeepsIt() {
        val controls = OverlayControlsState()
        controls.interacted()
        controls.pressedInside = true
        controls.pressEnded()
        assertTrue(controls.visible)
        controls.pressEnded()
        assertFalse(controls.visible)
    }

    @Test
    fun aHeldButtonOrADialogKeepsTheBarAndTheTimerCountsFromTheLastTouch() {
        assertNull(fullscreenControlsHideDelayMs(held = true, focused = false, lastActivityMs = 0, nowMs = 60_000))
        assertNull(fullscreenControlsHideDelayMs(held = false, focused = true, lastActivityMs = 0, nowMs = 60_000))
        assertEquals(FULLSCREEN_CONTROLS_HIDE_MS, fullscreenControlsHideDelayMs(false, false, lastActivityMs = 5_000, nowMs = 5_000))
        assertEquals(0L, fullscreenControlsHideDelayMs(false, false, lastActivityMs = 0, nowMs = 8_100))
    }

    // Pausing for the word card

    private val tap = WordTap(AnalyzedToken("Haus", 4, 8, PartOfSpeech.NOUN), segment = null, translated = false)

    @Test
    fun openingTheWordCardFromTheBoxPausesFirstAndOnlyOnce() {
        val calls = mutableListOf<String>()
        pauseThenOpen({ calls += "pause" }, { calls += "open ${it.token.text}" })(tap)
        assertEquals(listOf("pause", "open Haus"), calls)
    }

    @Test
    fun selectingAPhrasePausesAndClosingItNeverResumes() {
        var pauses = 0
        var speechStops = 0
        val controller = PhraseSelectionController()
        controller.actions = PhraseActions(pause = { pauses++ }, stopSpeech = { speechStops++ })
        val line = Any()
        controller.select(line, 0..1)
        assertEquals(1, pauses)
        // Growing the same selection does not pause again.
        controller.select(line, 0..2)
        assertEquals(1, pauses)
        controller.clear(line)
        assertEquals(1, pauses)
        assertEquals(1, speechStops)
        assertNull(controller.selection)
    }
}
