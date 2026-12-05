package com.kienhoang.dualsubreplay.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.click
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performMouseInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeUp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.kienhoang.dualsubreplay.ui.theme.DualSubTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/**
 * The one control bar of the subtitle box (floating, fullscreen and Split Screen Cinema), in isolation and on the real box:
 * shown by a mouse moving over the box (or a long press, for touch), hidden by a click on the box's background, a press elsewhere
 * or 8 s without movement, at the box's physical top-right corner, never moving the box,
 * never blocking the page behind. Instrumented: runs on a device or emulator only.
 */
class SubtitleOverlayControlsUiTest {
    @get:Rule
    val composeRule = createComposeRule()

    private var scale by mutableFloatStateOf(1.0f)
    private var settingsOpened by mutableIntStateOf(0)
    private var hidden by mutableIntStateOf(0)
    private var behindClicks by mutableIntStateOf(0)

    private val content = LearningOverlayContent(originalText = "Hello world", translatedText = "Xin chao", statusText = null)

    private var positionChanges by mutableIntStateOf(0)

    private fun show(
        layoutDirection: LayoutDirection = LayoutDirection.Ltr,
        fullscreen: Boolean = false,
    ) {
        composeRule.setContent {
            CompositionLocalProvider(LocalLayoutDirection provides layoutDirection) {
                DualSubTheme {
                    // The page behind the box, as the video is; the left 60% is the video panel, the right is the transcript.
                    // The root watches presses elsewhere, as the player screen's root does.
                    Row(Modifier.fillMaxSize().hideOverlayBarsOnPressElsewhere()) {
                        Box(
                            Modifier
                                .weight(0.6f)
                                .fillMaxHeight()
                                .clickable { behindClicks++ }
                                .testTag("video_panel"),
                        ) {
                            LearningSubtitleOverlay(
                                content = content,
                                fontScale = scale,
                                modifier = Modifier.align(Alignment.BottomCenter),
                                isFullscreen = fullscreen,
                                onPositionChange = { positionChanges++ },
                                onSettings = { settingsOpened++ },
                                onClose = { hidden++ },
                                onFontScaleChange = { scale = it },
                            )
                        }
                        Box(
                            Modifier
                                .weight(0.4f)
                                .fillMaxHeight()
                                .background(Color.DarkGray)
                                .testTag("transcript_panel"),
                        )
                    }
                }
            }
        }
    }

    private fun reveal() {
        composeRule.onNodeWithTag("learning_subtitle_overlay").performTouchInput { longClick(centerRight - Offset(8f, 0f)) }
        composeRule.onNodeWithTag("subtitle_overlay_controls").assertIsDisplayed()
    }

    @Test
    fun touchShowsTheBarWithALongPressAndAShortTapNeverShowsIt() {
        show()
        composeRule.onNodeWithTag("subtitle_overlay_controls").assertDoesNotExist()
        composeRule.onNodeWithTag("learning_subtitle_overlay").performTouchInput { click(centerRight - Offset(8f, 0f)) }
        composeRule.onNodeWithTag("subtitle_overlay_controls").assertDoesNotExist()
        reveal()
        composeRule.onNodeWithTag("subtitle_overlay_font_up").assertIsDisplayed()
        composeRule.onNodeWithTag("subtitle_overlay_font_down").assertIsDisplayed()
        composeRule.onNodeWithTag("subtitle_overlay_settings").assertIsDisplayed()
        composeRule.onNodeWithTag("subtitle_overlay_hide").assertIsDisplayed()
    }

    @Test
    fun aMouseMovingOverTheBoxShowsTheBarAndItsButtonsTakeAClick() {
        show()
        composeRule.onNodeWithTag("learning_subtitle_overlay").performMouseInput { moveTo(center) }
        composeRule.onNodeWithTag("learning_subtitle_overlay").performMouseInput { moveTo(centerRight - Offset(8f, 0f)) }
        composeRule.onNodeWithTag("subtitle_overlay_controls").assertIsDisplayed()
        composeRule.onNodeWithTag("subtitle_overlay_font_up").performMouseInput { click(center) }
        composeRule.runOnIdle { assertEquals(1.05f, scale, 0.0001f) }
        assertEquals("neither the hover nor the click reaches the video behind", 0, behindClicks)
    }

    @Test
    fun aClickOnTheBoxBackgroundHidesTheBarUntilTheMouseMovesAgain() {
        show()
        composeRule.onNodeWithTag("learning_subtitle_overlay").performMouseInput { moveTo(centerRight - Offset(8f, 0f)) }
        composeRule.onNodeWithTag("subtitle_overlay_controls").assertIsDisplayed()
        composeRule.onNodeWithTag("learning_subtitle_overlay").performMouseInput { click(centerRight - Offset(8f, 0f)) }
        composeRule.onNodeWithTag("subtitle_overlay_controls").assertDoesNotExist()
        composeRule.onNodeWithTag("learning_subtitle_overlay").assertIsDisplayed()
        assertEquals(0, behindClicks)
        composeRule.onNodeWithTag("learning_subtitle_overlay").performMouseInput { moveTo(centerRight - Offset(20f, 0f)) }
        composeRule.onNodeWithTag("subtitle_overlay_controls").assertIsDisplayed()
    }

    @Test
    fun theBarHidesAboutEightSecondsAfterTheLastMovementEvenUnderAStillCursor() {
        show()
        composeRule.onNodeWithTag("learning_subtitle_overlay").performMouseInput { moveTo(centerRight - Offset(8f, 0f)) }
        composeRule.onNodeWithTag("subtitle_overlay_controls").assertIsDisplayed()
        composeRule.mainClock.autoAdvance = false
        composeRule.mainClock.advanceTimeBy(5_000)
        composeRule.onNodeWithTag("subtitle_overlay_controls").assertIsDisplayed()
        composeRule.mainClock.advanceTimeBy(3_500)
        composeRule.onNodeWithTag("subtitle_overlay_controls").assertDoesNotExist()
    }

    @Test
    fun aPressOutsideTheBoxHidesTheBarAndStillReachesThePage() {
        show()
        reveal()
        composeRule.onNodeWithTag("video_panel").performTouchInput { click(topLeft + Offset(20f, 20f)) }
        composeRule.onNodeWithTag("subtitle_overlay_controls").assertDoesNotExist()
        assertEquals(1, behindClicks)
    }

    @Test
    fun draggingTheBoxStillMovesItAndNeverShowsTheBar() {
        show()
        composeRule.onNodeWithTag("learning_subtitle_overlay").performTouchInput { swipeUp(startY = centerY, endY = top) }
        composeRule.runOnIdle { assertTrue(positionChanges > 0) }
        assertEquals(0, behindClicks)
    }

    @Test
    fun inFullscreenTheBarStartsWithTheScreenModeButton() {
        show(fullscreen = true)
        reveal()
        val mode = composeRule.onNodeWithTag("subtitle_overlay_screen_mode").getUnclippedBoundsInRoot()
        val up = composeRule.onNodeWithTag("subtitle_overlay_font_up").getUnclippedBoundsInRoot()
        assertTrue(mode.left < up.left)
    }

    @Test
    fun theBarSitsAboveTheBoxAtItsRightEdgeAndTheBoxNeverMovesOrResizes() {
        show()
        val before = composeRule.onNodeWithTag("learning_subtitle_overlay").getUnclippedBoundsInRoot()
        reveal()
        val after = composeRule.onNodeWithTag("learning_subtitle_overlay").getUnclippedBoundsInRoot()
        assertEquals(before, after)
        val bar = composeRule.onNodeWithTag("subtitle_overlay_controls").getUnclippedBoundsInRoot()
        assertTrue("bar $bar box $after", bar.bottom <= after.top + 1.dp)
        assertTrue("bar $bar box $after", bar.right <= after.right + 1.dp && bar.right >= after.right - 8.dp)
    }

    @Test
    fun theBarStaysAtThePhysicalRightInARightToLeftLanguage() {
        show(LayoutDirection.Rtl)
        reveal()
        val box = composeRule.onNodeWithTag("learning_subtitle_overlay").getUnclippedBoundsInRoot()
        val bar = composeRule.onNodeWithTag("subtitle_overlay_controls").getUnclippedBoundsInRoot()
        assertTrue("bar $bar box $box", bar.right >= box.right - 8.dp)
        val up = composeRule.onNodeWithTag("subtitle_overlay_font_up").getUnclippedBoundsInRoot()
        val hide = composeRule.onNodeWithTag("subtitle_overlay_hide").getUnclippedBoundsInRoot()
        assertTrue("the arrows come before hide from the left", up.left < hide.left)
    }

    @Test
    fun theBoxAndItsBarStayInsideTheVideoPanelBesideTheTranscript() {
        show()
        reveal()
        val panel = composeRule.onNodeWithTag("video_panel").getUnclippedBoundsInRoot()
        val box = composeRule.onNodeWithTag("learning_subtitle_overlay").getUnclippedBoundsInRoot()
        val bar = composeRule.onNodeWithTag("subtitle_overlay_controls").getUnclippedBoundsInRoot()
        assertTrue("box $box panel $panel", box.left >= panel.left && box.right <= panel.right)
        assertTrue("bar $bar panel $panel", bar.left >= panel.left && bar.right <= panel.right && bar.top >= panel.top)
        composeRule.onNodeWithTag("transcript_panel").assertIsDisplayed()
    }

    @Test
    fun upAndDownMoveTheScaleByFivePointsAndStopAtTheLimits() {
        show()
        reveal()
        composeRule.onNodeWithTag("subtitle_overlay_font_up").performClick()
        composeRule.runOnIdle { assertEquals(1.05f, scale, 0.0001f) }
        composeRule.onNodeWithTag("subtitle_overlay_font_down").performClick()
        composeRule.runOnIdle { assertEquals(1.0f, scale, 0.0001f) }
        composeRule.runOnIdle { scale = MAX_FONT_SCALE }
        composeRule.onNodeWithTag("subtitle_overlay_font_up").assertIsNotEnabled()
        composeRule.onNodeWithTag("subtitle_overlay_font_down").assertIsEnabled()
        composeRule.runOnIdle { scale = MIN_FONT_SCALE }
        composeRule.onNodeWithTag("subtitle_overlay_font_down").assertIsNotEnabled()
    }

    @Test
    fun theGearAndTheCrossCallTheExistingActionsOnce() {
        show()
        reveal()
        composeRule.onNodeWithTag("subtitle_overlay_settings").performClick()
        composeRule.runOnIdle { assertEquals(1, settingsOpened) }
        composeRule.onNodeWithTag("subtitle_overlay_hide").performClick()
        composeRule.runOnIdle { assertEquals(1, hidden) }
        assertEquals("bar presses never reach the video behind", 0, behindClicks)
    }

    @Test
    fun aPressOnTheVideoPanelOutsideTheBoxStillReachesThePage() {
        show()
        composeRule.onNodeWithTag("video_panel").performTouchInput {
            click(topLeft + Offset(20f, 20f))
        }
        assertEquals(1, behindClicks)
    }
}
