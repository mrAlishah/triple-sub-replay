package com.kienhoang.dualsubreplay.ui

import com.kienhoang.dualsubreplay.data.FORK_SETTING_SPECS
import com.kienhoang.dualsubreplay.data.SettingScope
import com.kienhoang.dualsubreplay.data.SettingType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Split Screen Cinema: when it is on, where it is saved, and what its one page script may touch. */
class CinemaLayoutTest {
    private val on = webCinemaScript(enabled = true)
    private val off = webCinemaScript(enabled = false)

    @Test
    fun theStandardLayoutIsTheDefaultAndUnknownValuesFallBackToIt() {
        assertEquals(ScreenLayoutMode.STANDARD, storedScreenLayout(null))
        assertEquals(ScreenLayoutMode.STANDARD, storedScreenLayout("theater"))
        assertEquals(ScreenLayoutMode.CINEMA, storedScreenLayout("cinema"))
        ScreenLayoutMode.entries.forEach { assertEquals(it, storedScreenLayout(it.storageValue)) }
    }

    @Test
    fun cinemaNeedsTheCinemaChoiceTheSideBySideLayoutAndNoFullscreen() {
        assertTrue(cinemaWanted(ScreenLayoutMode.CINEMA, sideBySide = true, fullscreen = false))
        // Activation and deactivation: any one missing condition leaves the page as it is.
        assertFalse(cinemaWanted(ScreenLayoutMode.STANDARD, sideBySide = true, fullscreen = false))
        assertFalse(cinemaWanted(ScreenLayoutMode.CINEMA, sideBySide = false, fullscreen = false))
        // Fullscreen stays its own presentation.
        assertFalse(cinemaWanted(ScreenLayoutMode.CINEMA, sideBySide = true, fullscreen = true))
    }

    @Test
    fun theLayoutIsPerTabResetBackedUpAndReusesTheExistingDivider() {
        assertTrue(SCREEN_LAYOUT_PREFERENCE in TAB_SETTING_KEYS)
        assertTrue(SCREEN_LAYOUT_PREFERENCE in RESETTABLE_SETTING_KEYS)
        val spec = FORK_SETTING_SPECS.getValue(SCREEN_LAYOUT_PREFERENCE)
        assertEquals(SettingScope.SHARE, spec.scope)
        assertEquals(SettingType.STRING, spec.type)
        // The panel widths stay the existing per-tab landscape split; Cinema adds no second divider value.
        assertTrue(LANDSCAPE_VIDEO_FRACTION_PREFERENCE in TAB_SETTING_KEYS)
        assertEquals(1, TAB_SETTING_KEYS.count { it.contains("cinema") || it.startsWith("screen_layout") })
    }

    @Test
    fun eachTabKeepsItsOwnLayoutAndANewTabIsStandard() {
        val cinema = TabSettingsProfile().with(SCREEN_LAYOUT_PREFERENCE, ScreenLayoutMode.CINEMA.storageValue)
        val restored = decodeTabSettings(encodeTabSettings(cinema))!!
        assertEquals(ScreenLayoutMode.CINEMA, storedScreenLayout(restored.values[SCREEN_LAYOUT_PREFERENCE] as String))
        val other = decodeTabSettings(encodeTabSettings(TabSettingsProfile()))!!
        assertEquals(ScreenLayoutMode.STANDARD, storedScreenLayout(other.values[SCREEN_LAYOUT_PREFERENCE] as String?))
    }

    @Test
    fun theScriptRunsOnlyOnYouTubeWatchPagesAndOnlyRestylesTheOnePlayer() {
        assertTrue(on.contains("window.location.protocol !== 'https:'"))
        assertTrue(on.contains("host.endsWith('.youtube.com')"))
        assertTrue(on.contains("window.location.pathname === '/watch'"))
        assertTrue(on.contains("document.getElementById('movie_player')"))
        // Every rule is scoped to the cinema class on <html> or to the elements the script marked itself.
        val styleText = on.substringAfter("style.textContent =").substringBefore("(document.head")
        val css = Regex("'([^']*)'").findAll(styleText).joinToString("") { it.groupValues[1] }
        val selectors =
            css
                .split("}")
                .filter { it.isNotBlank() }
                .flatMap { it.substringBefore("{").split(",") }
                .map { it.trim() }
        assertEquals(7, css.split("}").count { it.isNotBlank() })
        // Every rule hangs on the <html> class, so removing that one class switches the whole restyle off at once.
        selectors.forEach { selector -> assertTrue(selector, selector.startsWith("html.$CINEMA_HTML_CLASS")) }
        // The video keeps its aspect ratio: contained, never stretched or cropped.
        assertTrue(on.contains("object-fit:contain !important"))
        assertFalse(on.contains("object-fit:cover"))
        assertFalse(on.contains("object-fit:fill"))
    }

    @Test
    fun theScriptNeverTouchesPlaybackNavigationOrTheAccount() {
        listOf(
            ".play(",
            ".pause(",
            "currentTime",
            ".src",
            ".load(",
            "location.href",
            "location.assign",
            "location.reload",
            "history.",
            "cookie",
            "localStorage",
            "fetch(",
            "XMLHttpRequest",
            "iframe",
            "window.open",
        ).forEach { assertFalse("$it must not appear", on.contains(it)) }
    }

    @Test
    fun anUnsupportedPageOrAMissingPlayerLeavesTheStandardLayout() {
        // Not a watch page, no player, no video, or a player that did not fill the panel: undo everything and say "fallback".
        assertTrue(on.contains("if (!id || !player || !video || window.__dualSubCinemaFailed === id) { undo(); return 'fallback'; }"))
        assertTrue(on.contains("{ window.__dualSubCinemaFailed = id; undo(); return 'fallback'; }"))
        assertTrue(on.contains("return 'off'"))
    }

    @Test
    fun turningItOffRemovesEveryClassAndTheStyle() {
        assertTrue(off.contains("if (!false || document.fullscreenElement || document.webkitFullscreenElement) { undo(); return 'off'; }"))
        assertTrue(on.contains("html.classList.remove('$CINEMA_HTML_CLASS')"))
        assertTrue(on.contains("element.classList.remove('$CINEMA_PATH_CLASS', '$CINEMA_PLAYER_CLASS', '$CINEMA_FILL_CLASS')"))
        assertTrue(on.contains("state.style.parentNode.removeChild(state.style)"))
        assertTrue(on.contains("window.__dualSubCinema = null"))
    }

    @Test
    fun switchingLayoutsReappliesOrRestoresWithoutANewPlayer() {
        // The same player and video id keep the same restyle; a new video re-marks it; nothing creates or replaces a player.
        assertTrue(on.contains("state.box === box && state.player === player && state.id === id"))
        assertFalse(on.contains("createElement('video')"))
        assertFalse(on.contains("appendChild(player"))
        assertEquals(1, Regex("createElement\\(").findAll(on).count())
    }

    private val css: String
        get() {
            val styleText = on.substringAfter("style.textContent =").substringBefore("(document.head")
            val parts = Regex("'([^']*)'").findAll(styleText)
            return parts.joinToString("") { it.groupValues[1] }
        }

    @Test
    fun theNativeControlsBesideThePlayerAreNeverHiddenOrRestyled() {
        // m.youtube.com (the TV layout) keeps its controls in #player-control-container, beside #player inside
        // #player-container-id: that whole box is what moves, so the controls move with the video.
        assertTrue(on.contains("const container = document.getElementById('player-container-id');"))
        assertTrue(on.contains("const box = container && container.contains(player) ? container : player;"))
        // Only siblings outside the box are made transparent and unclickable; the box and what is inside it are exempt.
        assertTrue(css.contains(".$CINEMA_PATH_CLASS > :not(.$CINEMA_PATH_CLASS):not(.$CINEMA_PLAYER_CLASS){opacity:0"))
        val inside = css.split("}").filter { "#movie_player" in it }.map { it.substringBefore("{") }
        val sizing =
            listOf(
                "html.$CINEMA_HTML_CLASS #movie_player .html5-video-container",
                "html.$CINEMA_HTML_CLASS #movie_player video",
            )
        assertEquals(sizing, inside)
        val untouched = listOf("display:none", "visibility:hidden", "cursor", "ytp-chrome", "ytp-autohide", "player-control", "ytm-custom")
        untouched.forEach { assertFalse(it, css.contains(it)) }
        val pointerRules = Regex("pointer-events").findAll(css)
        assertEquals(1, pointerRules.count())
        // Between the box and #movie_player (the touch site's #player) only sizing: fill the box, no padding-made 16:9 height.
        val fill = css.substringAfter(".$CINEMA_FILL_CLASS{").substringBefore("}")
        val properties =
            fill
                .split(";")
                .filter { it.isNotBlank() }
                .map { it.substringBefore(":") }
                .toSet()
        assertEquals(setOf("position", "top", "left", "width", "height", "max-width", "max-height", "margin", "padding"), properties)
    }

    @Test
    fun thePagesOwnFullscreenAlwaysWinsOverTheRestyle() {
        // Checked before anything is marked, so a late tick during fullscreen removes the restyle instead of adding it.
        val guard = on.indexOf("document.fullscreenElement || document.webkitFullscreenElement) { undo(); return 'off'; }")
        assertTrue(guard >= 0)
        assertTrue(guard < on.indexOf("classList.add("))
        // The restyle is put back only if its <html> class is still there; anything else re-marks it from scratch.
        assertTrue(on.contains("html.classList.contains('$CINEMA_HTML_CLASS')"))
    }
}
