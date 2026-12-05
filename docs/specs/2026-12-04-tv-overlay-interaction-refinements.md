# Android TV and overlay interaction refinements

Owner request 2026-12-04, after manual TV testing of Hide/Show, independent font sizes and Split Screen Cinema (all accepted and
already merged into `mydevelop`). Worktree `integration_android_tv_overlay_refinements` (from `mydevelop` `dedc8d07`), not committed.

## 1. Three-state screen mode button

The top bar Cinema button (`CinemaToggleButton`, shown while video and transcript are side by side) cycles
Standard -> Split Screen Cinema -> Fullscreen -> Standard.

- The mode is never stored twice: it is `FULLSCREEN` while `youtubeFullscreenActive` is true (the native `onShowCustomView`
  session), otherwise the saved per-tab `screen_layout_mode`. Native controls and Back therefore keep the button right without
  extra state. Fullscreen stays temporary: leaving it natively or with Back returns to the saved layout.
- Standard -> Cinema saves `cinema`. Cinema -> Fullscreen asks the page for its own native fullscreen (below); with no video on the
  page it goes back to Standard instead. Fullscreen -> Standard saves `standard` and leaves fullscreen through the same
  `onHideCustomView` path Back uses.
- In fullscreen the top bar is covered, so the same button (current-mode icon and label) is the first button of the subtitle
  box's control bar there.
- Entering native fullscreen: a page script (`webFullscreenArmScript`, YouTube origin re-checked) arms a one-shot capture
  listener for 1.5 s; the app then sends one real tap to the WebView's centre. Inside that trusted tap the listener stops the event
  from reaching YouTube and clicks YouTube's own fullscreen button (or `requestFullscreen` on `#movie_player`). The page needs a
  real user gesture for fullscreen, so `evaluateJavascript` alone cannot do it. No reload, no second WebView, the video keeps its
  time and play state. If the page refuses, the button simply stays on Cinema.
- Icons: Standard `VerticalSplit`, Cinema `Theaters`, Fullscreen `Fullscreen`. Label: "Screen mode: <current>. Switch to <next>".

## 2. Fullscreen overlay controls on Android TV

Root cause (source inspection; the TV failure was NOT reproduced here, there is no TV or emulator run):

1. The bar's hover watcher (`PointerWatchNode`) sat on the box's outer layout node, a direct sibling of the fullscreen video's
   `AndroidView` inside the fullscreen `Dialog`, and returned `sharePointerInputWithSiblings() = true`. Compose then hit-tests
   every press on the box and its buttons into the video view as well. The YouTube view gets the press (it toggles its own
   controls or playback), and once Chromium asks its parent not to intercept, Compose's interop filter hands it the rest of the
   gesture and consumes it, so the button never sees a clean release.
2. Fullscreen is its own `Dialog` window. Remote keys go to that window, never through `MainActivity.dispatchKeyEvent` and
   `TvRemoteKeys`, so the CC key and every remote route to the box did not exist there; focus sits in the YouTube view, which
   takes the arrows.

Fix: the sharing hover watcher is removed (Task 3 no longer needs hover). Presses on the box or its bar stay with them; a press
anywhere else still reaches the video because nothing there is hit. The fullscreen dialog's window gets a key hook
(`FullscreenRemoteKeys`, TV layout only): the CC key, or holding OK on the video, moves the focus to the box and shows its bar;
a short OK still reaches the video. D-pad then moves between box and buttons, OK presses them.

## 3. Long press shows the bar

> **Superseded 2026-12-05** ([spec](2026-12-05-tv-native-player-and-hover-overlay.md)): a moving mouse shows the bar again, it
> hides after 8 s (not 2.5 s) and at once on a background click; the long press stays only as the touch path. The fullscreen
> entry in section 1 now asks YouTube's player box with its controls, not `#movie_player`.

- Hidden by default. Shown by: a long press (touch, or mouse click-and-hold) on the box's background, padding or the space
  beside a line; OK on the box from the remote; remote focus entering the box (the D-pad-left jump from the transcript, the CC
  key, holding OK in fullscreen). Mouse hover and a short tap no longer show it.
- Gesture ownership: a press on a selectable subtitle line belongs to the line (tap selects a word, long press selects a
  phrase), even between its words; `PhraseSelectionController.pressedSubtitle` tells the box it was a line press. Drag
  belongs to the box (a drag cancels the long press). The empty strip above the box owns nothing, so it never blocks the video.
- Hidden again after 2.5 s without activity, or at once by a press outside the box and its bar (`OverlayPressesElsewhere`, an
  observer that never consumes: on the player screen's root and as a top layer in fullscreen). The timer waits while a finger
  or button is held, while focus is in the box or bar, while the Re-translate dialog is open, and while the window has lost
  focus to another window (Quick language settings, the word card). Back with the bar showing hides it first.

## 4. Pause when a word card opens from the box

Selecting a word or phrase already paused (`PhraseSelectionController.select`). Opening the word card from the box (Translate in
the tap bar, any slot) now also pauses through the same `PhraseActions.pause` (the page's pause script: idempotent, no seek).
Nothing resumes when the card or the bar closes. Bar buttons, drag, size and hide never pause. The removed sharing (Task 2) also
stops the tap from reaching YouTube, which could toggle playback.

## 5. Integration

Each surface (normal box, Cinema box, fullscreen box) has its own bar state, so a mode switch never carries a visible bar over.
Fonts, hide state and position are untouched by mode switches (same keys). Word card and settings are windows above the video and
take Back first. No new AI requests or subtitle reloads.

## Acceptance criteria

- [ ] (UNVERIFIED on device) Button cycles Standard -> Cinema -> Fullscreen -> Standard; shows the actual mode after native fullscreen or Back.
- [ ] (UNVERIFIED on device) Fullscreen bar buttons respond to mouse, touch and remote OK; CC key or held OK reaches them on TV.
- [ ] (UNVERIFIED on device) Long press on the box background shows the bar; hover and short tap do not; outside press and 2.5 s hide it.
- [ ] (UNVERIFIED on device) Long press on subtitle text still selects; drag still moves the box.
- [ ] (UNVERIFIED on device) Opening a word card from the box pauses and never resumes; bar actions never pause.

## Deviations

- The box is widened to the bar when the bar is wider (fullscreen has six buttons, `OVERLAY_CONTROLS_FULLSCREEN_MIN_WIDTH` 266 dp),
  because Compose does not deliver presses outside a parent's bounds: without it the last buttons of a wide bar would be dead.
- A short tap between words no longer shows the bar (it did before); only a long press does.

## Fullscreen entry audit (2026-12-04)

Fixed three defects found by reading the code: a second press while a request was pending armed a second tap, and YouTube's
toggle button could turn fullscreen off again (now the page answers "busy"); the tap did not re-check that the page was still not
fullscreen and on the same video before pressing the button; the page was armed even when the WebView had no size, which swallowed
the person's own touches for 1.5 s. Validation after the fix: formatCheck, complexityCheck, lintDebug, assembleDebug and
testDebugUnitTest (2158 tests, 0 failures) pass.

## Validation

Ran on this worktree, all passing: `formatCheck`, `complexityCheck`, `:app:testDebugUnitTest` (2156 tests, 0 failures, 0 errors,
0 skipped; earlier baseline 2111, plus the upstream sync and 15 new in `TvOverlayRefinementsTest`), `:app:lintDebug`,
`:app:assembleDebug`, `:app:assembleDebugAndroidTest`.

Compiled only, not run: the updated `SubtitleOverlayControlsUiTest` (long press, hover never shows, mouse click-and-hold and
click, auto-hide, outside press hides and reaches the page, drag, fullscreen screen mode button, presses never reach the video).
UNVERIFIED (no TV, emulator or phone run): the fullscreen TV click fix, the remote route (CC key, held OK), native fullscreen entry
from the button, Back order, pause on a real video, focus return after dialogs. The TV bug was analysed from source, not reproduced.
