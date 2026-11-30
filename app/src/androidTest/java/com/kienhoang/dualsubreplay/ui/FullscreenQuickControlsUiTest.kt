package com.kienhoang.dualsubreplay.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.click
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performMouseInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.kienhoang.dualsubreplay.ui.theme.DualSubTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/** The fullscreen quick controls in isolation: hidden by default, shown by a touch or a mouse, never blocking what is behind. */
class FullscreenQuickControlsUiTest {
    @get:Rule
    val composeRule = createComposeRule()

    private var scale by mutableFloatStateOf(1.0f)
    private var settingsOpened by mutableIntStateOf(0)
    private var behindClicks by mutableIntStateOf(0)

    private fun show(layoutDirection: LayoutDirection = LayoutDirection.Ltr) {
        composeRule.setContent {
            CompositionLocalProvider(LocalLayoutDirection provides layoutDirection) {
                DualSubTheme {
                    // The page behind the controls, as the fullscreen video is.
                    Box(Modifier.fillMaxSize().clickable { behindClicks++ }) {
                        FullscreenQuickControls(
                            fontScale = scale,
                            onFontScaleChange = { scale = it },
                            onSettings = { settingsOpened++ },
                        )
                    }
                }
            }
        }
    }

    private fun reveal() {
        composeRule.onNodeWithTag("fullscreen_controls_area").performTouchInput { click(center) }
        composeRule.onNodeWithTag("fullscreen_controls").assertIsDisplayed()
    }

    @Test
    fun theControlsAreHiddenUntilTheTopRightCornerIsTouched() {
        show()
        composeRule.onNodeWithTag("fullscreen_controls").assertDoesNotExist()
        composeRule.onNodeWithTag("fullscreen_controls_font_up").assertDoesNotExist()
        reveal()
        composeRule.onNodeWithTag("fullscreen_controls_font_up").assertIsDisplayed()
        composeRule.onNodeWithTag("fullscreen_controls_font_down").assertIsDisplayed()
        composeRule.onNodeWithTag("fullscreen_controls_settings").assertIsDisplayed()
    }

    @Test
    fun aMouseEnteringTheCornerShowsThemAndLeavingHidesThemAfterAboutTwoAndAHalfSeconds() {
        show()
        composeRule.onNodeWithTag("fullscreen_controls_area").performMouseInput { moveTo(center) }
        composeRule.onNodeWithTag("fullscreen_controls").assertIsDisplayed()
        composeRule.onNodeWithTag("fullscreen_controls_area").performMouseInput { exit() }
        // Still there right after leaving, gone once the delay has passed.
        composeRule.onNodeWithTag("fullscreen_controls").assertIsDisplayed()
        composeRule.waitUntil(timeoutMillis = 6_000) {
            composeRule.onAllNodes(hasTestTag("fullscreen_controls")).fetchSemanticsNodes().isEmpty()
        }
    }

    @Test
    fun thePressInTheCornerStillReachesThePageBehind() {
        show()
        reveal()
        assertEquals(1, behindClicks)
    }

    @Test
    fun upAndDownMoveTheFullscreenScaleByFivePointsAndStopAtTheLimits() {
        show()
        reveal()
        composeRule.onNodeWithTag("fullscreen_controls_font_up").performClick()
        composeRule.runOnIdle { assertEquals(1.05f, scale, 0.0001f) }
        composeRule.onNodeWithTag("fullscreen_controls_font_down").performClick()
        composeRule.runOnIdle { assertEquals(1.0f, scale, 0.0001f) }
        composeRule.runOnIdle { scale = MAX_FONT_SCALE }
        composeRule.onNodeWithTag("fullscreen_controls_font_up").assertIsNotEnabled()
        composeRule.onNodeWithTag("fullscreen_controls_font_down").assertIsEnabled()
        composeRule.runOnIdle { scale = MIN_FONT_SCALE }
        composeRule.onNodeWithTag("fullscreen_controls_font_down").assertIsNotEnabled()
    }

    @Test
    fun theGearAsksForTheExistingLanguageSettingsOnce() {
        show()
        reveal()
        composeRule.onNodeWithTag("fullscreen_controls_settings").performClick()
        composeRule.runOnIdle { assertEquals(1, settingsOpened) }
    }

    @Test
    fun theControlsStayAtTheRightInARightToLeftLanguage() {
        show(LayoutDirection.Rtl)
        reveal()
        val area = composeRule.onNodeWithTag("fullscreen_controls_area").getUnclippedBoundsInRoot()
        val root = composeRule.onRoot().getUnclippedBoundsInRoot()
        assertTrue("area $area root $root", area.right >= root.right - 1.dp)
        val up = composeRule.onNodeWithTag("fullscreen_controls_font_up").getUnclippedBoundsInRoot()
        val gear = composeRule.onNodeWithTag("fullscreen_controls_settings").getUnclippedBoundsInRoot()
        assertTrue("the arrows come before the gear from the left", up.left < gear.left)
    }
}
