# Android TV: native YouTube player in Cinema and Fullscreen, mouse pointer, hover bar

Owner request 2026-12-05, after manual Android TV testing of the
[2026-12-04 refinements](2026-12-04-tv-overlay-interaction-refinements.md) (merged into `mydevelop` as `7b93b13e`). Worktree
`fix_android_tv_native_player_overlay` (from `mydevelop` `7b93b13e`), not committed.

Principle: change the size and place of the YouTube player, never the player itself. Standard is the normal page, Split Screen
Cinema is the same player filling the left panel, Fullscreen is YouTube's own fullscreen.

## Findings (what was reproduced, what was read, what is assumed)

The TV layout loads m.youtube.com, the touch site (`tvUserAgent`). Its current page (fetched 2026-12-05) builds the player as:

```text
#player-container-id.player-container      ← YouTube's own fullscreen target (mweb toggleFullscreen: requestFullscreen(_.Vp.tb))
 ├─ #player.player-api.player-size         ← 16:9 by padding-bottom:56.25%
 │   └─ #movie_player.html5-video-player   ← video; .ytp-autohide{cursor:none} while controls are hidden (mweb.css)
 └─ #player-control-container              ← ytm-custom-control: play, seek bar, time, settings, captions, .fullscreen-icon
```

1. **Missing native controls in Cinema (reproduced in desktop Chrome, mobile emulation, live m.youtube.com).** The 2026-12-02 restyle
   fixed `#movie_player` over the page and made every unmarked sibling on the ancestor path `opacity:0; pointer-events:none`.
   `#player-control-container` is such a sibling, so the controls were invisible and unclickable, and they were also left at the
   old player position under the fixed player (`elementFromPoint` at the fullscreen icon returned the `<video>`).
2. **Missing native controls and exit button in Fullscreen (source finding, live DOM confirmed; headless Chrome cannot show
   fullscreen).** `webFullscreenArmScript` looked for `.fullscreen-icon` inside `#movie_player`, where the touch site has none, and
   fell back to `#movie_player.requestFullscreen()`. That made only the video fullscreen, without `#player-control-container`.
3. **Hidden mouse pointer (page mechanism reproduced in desktop Chrome; Android resolution read from the Compose 1.12.1 bytecode;
   not reproduced on a TV).** The touch site sets `cursor:none` on `#movie_player.ytp-autohide`, and a mouse move does not clear
   `ytp-autohide` there (measured). In Standard the player is a small part of the page; in Cinema and Fullscreen it covers the
   whole WebView. `AndroidComposeView.onResolvePointerIcon` answers only for a stylus and otherwise takes the icon of the View
   under the pointer (the WebView), so the page's `cursor:none` also hid the pointer over the Compose subtitle box drawn above it.
   No app code hid the pointer: the app had no `PointerIcon`, `pointerHoverIcon` or CSS `cursor` rule.
4. Not causes: the TV focus script (no player CSS), the fullscreen key hook (short OK is replayed to the video, arrows pass), the
   fullscreen press layer (it shares with the video).

## Requirements

1. **Cinema** moves and sizes YouTube's player box only: `#player-container-id` when it holds `#movie_player` (touch site), else
   `#movie_player` (desktop site, whose controls are inside it). The box fills the WebView; elements between the box and
   `#movie_player` fill the box (sizing only); `#movie_player`'s video container and video fill it with `object-fit:contain`.
   Nothing inside the box is hidden, restyled or made unclickable; YouTube shows and auto-hides its own controls. Only page parts
   outside the box (suggestions, comments, description, header) are made transparent and unclickable, as before.
2. Every Cinema rule hangs on the `<html>` class; undo removes every class, the style element and the state. While the page is
   fullscreen the script removes the restyle and reports "off" (YouTube's fullscreen always wins); leaving fullscreen puts it
   back on the next check if Cinema is still wanted.
3. **Fullscreen** presses YouTube's own fullscreen button in the box (`.ytp-fullscreen-button, .fullscreen-icon`), else asks the
   box itself, the same element the touch site makes fullscreen. Same WebView, player, time and play state; no reload. The
   three-state button and native exit both keep working (the mode is derived, not stored).
4. **Mouse pointer:** on the TV layout the page style sets `.ytp-autohide{cursor:auto !important}`: only the pointer comes
   back, control visibility stays YouTube's. No fake cursor, no Android pointer-icon override.
5. **Hover bar** (supersedes the 2026-12-04 long press and 2.5 s): a mouse or pen moving over the box or the bar shows the bar
   and restarts the timer; it hides 8 s after the last movement or press, at once on a click or tap on the box background, and
   on a press outside the box and bar (which still reaches its target). A still pointer never shows it or keeps it: the hover
   Enter Android sends after a click comes at the same spot, so a background click that hid the bar does not reopen it.
   Touch keeps the long press; the remote keeps focus, OK, CC and held OK. The timer waits while a button is held, while the
   remote's focus is in the box or bar, while a phrase is selected, and while a dialog or another window has the focus.
6. Hover is observed by the box's own non-sharing node, so it never reaches or duplicates anything on the video. Word and phrase
   (Translate) taps keep pausing the video without a seek and without resuming (`pauseThenOpen`); hover, the bar, background
   clicks, dragging, font size, settings and Hide/Show never touch playback.

## Plan

- `ui/CinemaLayout.kt`: the box choice and the fill class in `webCinemaScript`; the fullscreen guard; the box in
  `webFullscreenArmScript`.
- `ui/TvPageScripts.kt`: one CSS rule in the existing TV style.
- `ui/FullscreenOverlayControls.kt`: `FULLSCREEN_CONTROLS_HIDE_MS = 8_000`, `hoverRevealsOverlayBar` in `watchOverlayPresses`,
  `rememberOverlayControlsState(selecting)`.
- `ui/LearningPlayerRoot.kt`: background click or blank-line tap hides the bar; selection holds it.

## Acceptance criteria

- Cinema: the native control container stays visible and clickable, the fullscreen icon is the top element at its centre,
  the player fills the panel with its aspect ratio, and undo leaves no class or style.
- Fullscreen: the box with YouTube's controls is what goes fullscreen; no Cinema rule applies meanwhile; Cinema returns after.
- A rejected or unanswered fullscreen request leaves Cinema working and no pending listener.
- The pointer is visible over the video and the subtitle box in all three modes on a TV.
- Hover shows the bar, 8 s of no movement hides it, a background click hides it until the next movement, buttons take
  clicks, nothing reaches the video, outside presses still reach the page.
- Word or phrase translation pauses without a seek; overlay interactions never change playback.

## Deviations

- Spec written after the investigation and the first code change in this worktree (the owner's request was the plan); recorded
  here before validation.
- The pointer fix is page CSS, not app code: the Android side cannot override a View's own pointer icon from Compose for a mouse.
- The fixed-box choice relies on YouTube's current `#player-container-id`; if YouTube drops it, the script falls back to the
  previous behavior (`#movie_player` as the box).

## Validation

- PASSED: `./gradlew formatCheck complexityCheck :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
  :app:assembleDebugAndroidTest` (exit 0): 2,165 JVM tests, 0 failures (baseline 2,158). New or changed tests:
  `CinemaLayoutTest` (box choice, only sizing inside the box, one `pointer-events` rule, fullscreen guard before marking, every
  rule on the `<html>` class), `TvOverlayRefinementsTest` (fullscreen button in the box, fallback to the box, TV pointer rule,
  `hoverRevealsOverlayBar`, background click), `FullscreenOverlayControlsTest` (8 s).
- PASSED (desktop only, not proof of TV behavior): the real scripts in headless Chrome with Android mobile emulation on live
  m.youtube.com: before the fix, controls `opacity:0; pointer-events:none` and the fullscreen icon under the video; after it,
  the box fills the viewport, controls `opacity:1; pointer-events:auto`, the fullscreen icon is the top element at its centre,
  a tap toggles YouTube's own controls, an unanswered arm request clears itself and Cinema stays; `ytp-autohide` stays on a
  mouse move. Fullscreen itself could not be shown in headless Chrome, not even with YouTube's own button.
- COMPILED, NOT RUN: `CinemaNativePlayerWebViewTest` (real scripts on an offline copy of the touch-site player: controls kept,
  undo clean, fullscreen guard, armed tap presses the button beside the player, no pause or seek) and the updated
  `SubtitleOverlayControlsUiTest` (hover shows, buttons take a click with nothing behind, background click hides until the next
  movement, 8 s on the virtual clock).
- UNVERIFIED on Android TV: native controls and exit in Cinema and Fullscreen, the pointer over video and box, hover with a real
  mouse, remote focus/OK/CC, play state across mode changes.
- Not run: Python tests (owner instruction). `tools/claude_instructions.py check` was already failing on clean `mydevelop`
  (stale `webview-playback` rule and PR skill, an AGENTS map item); not synced here, since `sync` also rewrites the unrelated skill.

### Integration with the upstream sync of 2026-12-05 (branch `integration_upstream_tv_native_player`)

- Merged on top of `mydevelop` `567e2c93` (upstream `main` `77d6727f`) with no code conflicts; only the registry entry for Cinema and the overlay conflicted (both kept). Inside the bar's box, upstream's Replay/Next buttons and Listening practice dots consume their own clicks, so a background tap still hides the bar and hover still shows it.
- `LearningPlayerUiTest.learningOverlayHidesActionsUntilTapped` assumed a tap shows the bar; it is now `learningOverlayHidesActionsUntilLongPressed` (a tap leaves it hidden, a long press on the edge shows it). `SubtitlesStayClosedTest` already uses the long press.
- `tools/claude_instructions.py sync` (owner-approved generator) refreshed `.claude/rules/webview-playback.md` from this spec's `tech-stack.md` text; `check` passes.
- PASS: `./gradlew formatCheck complexityCheck :app:testDebugUnitTest :app:lintDebug :app:assembleDebug :app:assembleDebugAndroidTest` (2,173 unit tests, 0 failures). Device tests NOT RUN; everything under UNVERIFIED above still applies.
