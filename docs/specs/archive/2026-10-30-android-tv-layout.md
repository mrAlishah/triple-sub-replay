# Android TV layout (beta)

## Status

Implemented (owner request 2026-10-29/30: "Full TV mode", with every recommendation from the
discussion, an Android TV setting marked "(beta)" that can never turn on on a phone). Merge waits
for the owner's check on the Android TV emulator and, if possible, a tester with a real TV.

## Context / problem

A Reddit user asked for the app on Android TV. The phone APK already installs on a TV (minSdk 26,
no ABI filter), but:

- it has no icon on the TV home screen (no `LEANBACK_LAUNCHER` entry or banner);
- a remote cannot use it: the app had no key handling, and picking words is touch only;
- browsing m.youtube.com with arrow keys does not work (it is a touch site);
- in landscape the player switches to the floating subtitle box, which a remote cannot reach.

The owner has no Android TV, so checks run on the Android TV emulator.

## Goals

- One APK for phones and TVs. On a TV the TV layout turns on by itself; Settings → Android TV
  (beta) → "TV layout (beta)" turns it off. On phones and tablets the switch is greyed out and
  off, with a note that it needs an Android TV, and nothing below changes for them.
- The app has an icon and a banner on the TV home screen; a touch screen is not required.
- **TV home**: a remote-friendly start page instead of the YouTube page: search YouTube (the
  app's own YouTube search, no key), results as a grid of big cards, the open tabs as "Continue
  watching", and buttons for the YouTube page, Saved words, Progress and Settings.
- **Remote on the video**: OK plays/pauses, ◀/▶ go to the previous/next line, ▲ replays the
  current line, ▼ moves to the subtitle panel, Back returns to TV home. Play/pause, rewind,
  fast-forward and previous/next media keys work everywhere in the TV layout.
- **Words without dragging**: OK on a subtitle line opens the line with a big "Replay line" button
  and each word as a big button; picking a word opens the usual word card.
- The video and the subtitle panel sit side by side; panel text is 1.25× larger and focused items
  get a clear ring.
- YouTube pages other than a video (home, channels, sign-in) move focus between links and buttons
  with the arrow keys; Back goes back in the page, then to TV home.

## Non-goals

- No Google Play / Leanback library, no separate TV APK, no voice search, no YouTube TV
  (youtube.com/tv) site.
- No change for touch devices: every new behavior is behind the TV layout.
- The AI assistant panel is not redesigned for remotes (it still works with the on-screen
  keyboard).

## User-visible behavior

- Phone: Settings → Android TV (beta) shows "TV layout (beta)", off and greyed out, and "Only on
  Android TV. Install this same app on an Android TV or Google TV to try it."
- TV, first start: language setup and guide as on phones, then TV home.
- TV home → search "japanese podcast" → pick a card → the video opens with the panel beside it and
  the video has focus. ▶ jumps to the next line, ▼ then OK on a line → Replay line / words → pick
  a word → word card. Back → TV home; Back on TV home with a video open returns to it, otherwise
  leaves the app as Home does.

## Technical constraints / invariants

- Still exactly one WebView (`SingleYouTubePage`): TV home covers it while shown and pauses the
  video; opening a result uses `acceptSharedText` like a shared link.
- Keys reach `MainActivity.dispatchKeyEvent` first; the TV layout's handler (`TvRemoteKeys`) acts
  only while the TV layout is on, and never on dialogs (they are their own windows).
- The page script for arrow-key focus re-verifies the executing origin (`https:` + `*.youtube.com`)
  like the other page scripts.
- User-visible text in `strings_tv.xml` in all 8 interface languages.

## Proposed approach / plan

1. `ui/TvLayout.kt`: TV detection (`UiModeManager` television mode, `FEATURE_LEANBACK`, Fire TV
   feature), the `tv_layout` preference (resettable), `LocalTvLayout`, the settings section, the
   focus ring.
2. Manifest: `LEANBACK_LAUNCHER`, `android:banner`, `touchscreen` and `leanback` not required.
3. `ui/TvRemote.kt`: pure key → action mapping (`tvRemoteAction`), line targets
   (`tvLineStartMs`), and the activity-level dispatcher.
4. `ui/TvHome.kt`: search (YouTube's web search request already used by the assistant), grid,
   continue-watching row, buttons.
5. `ui/TvLineWords.kt`: the line dialog with Replay line and word buttons.
6. `ui/TvPageScripts.kt`: arrow-key focus script for non-video YouTube pages; a mobile user agent
   only if the TV's WebView sends none.
7. Player: in the TV layout, no automatic landscape overlay; side-by-side panel; larger panel text;
   panel lines open the line dialog.
8. AI assistant: may read and change the TV layout setting (waits for a tap: it changes the
   interface).

## Acceptance criteria

- [ ] Phone (CI emulator): the TV switch is disabled and off; the player, panel and settings
      behave as before (existing UI tests pass).
- [ ] Unit tests cover TV detection rules, the stored setting, key mapping, line targets and the
      page script's origin check.
- [ ] Android TV emulator: the app shows on the TV home screen with its banner, TV home opens,
      search shows results, a result plays with the panel beside it, remote keys work as above,
      the line dialog and word card work with the D-pad.
- [ ] Turning "TV layout (beta)" off on the TV gives the normal app back.

## Validation plan

| Category | Command/scenario and expected result | Environment / applicability |
| --- | --- | --- |
| Unit tests | `testDebugUnitTest` incl. `TvLayoutTest` | Cloud container |
| Android lint/build | `formatCheck complexityCheck lintDebug assembleDebug` | Cloud container, PR CI |
| Managed-device/emulator | PR CI phone emulator suites unchanged | PR CI |
| Android TV emulator | Install the debug APK, walk the scenario above with D-pad keys | Owner's laptop (Remote Control) |
| Physical TV | Reddit tester with the preview APK | Optional, after merge decision |
| Live YouTube | Search and playback on the TV emulator | Owner's laptop |

## Risks / edge cases

- Some TV boxes report television mode wrongly: the switch lets the user turn the layout off.
- YouTube can change its search reply; the grid then shows "No videos found" and the YouTube page
  button still works.
- Old TV WebViews may not play m.youtube.com well; nothing the app can fix.

## Release intent

`release:minor` recommended (a new device type), but the standing default for APK changes is
patch; the owner picks before merge.

## Implementation result

- Detection and setting: `ui/TvLayout.kt` (`isTelevisionDevice`, `readTvLayout`, `LocalTvLayout`,
  More settings → Android TV (beta)); assistant setting `tv_layout`; reset all settings covers it.
- Launcher: `LEANBACK_LAUNCHER`, `drawable-xhdpi/tv_banner.png`, touchscreen and leanback not required.
- Remote: `MainActivity.dispatchKeyEvent` → `TvRemoteKeys` (`ui/TvRemote.kt`), actions run in
  `ui/TvExperience.kt`. ▼ to the panel pauses the video and focus follows the playing line.
- TV home: `ui/TvHome.kt` over the one WebView (never replacing it), search through
  `data/YouTubeVideoSearch.kt`; its state survives watching a video.
- Line words: `ui/TvLineWords.kt`. Page focus, unmute and mobile user agent: `ui/TvPageScripts.kt`
  (`mediaPlaybackRequiresUserGesture` is off while the app is on screen, on phones too since 2026-12-10).
- Remote fixes from the emulator walkthrough: the side menu button is hidden in the TV layout (the
  remote could open the drawer but not leave it), sliders and text fields let ▲/▼ leave
  (`tvArrowsLeave`), language pickers start on the list, stronger focus shading (`tvFocusShading`),
  and the guide's picture shrinks to fit a TV screen. Setup screens start with their main button
  focused and ringed; text size moves 5% a press on a TV; Continue watching lists only videos and
  "YouTube page" reuses a tab already on YouTube's pages.
- Known gap: with the side menu hidden, Check for updates and the interface-language button are not
  reachable in the TV layout; turning the TV layout off brings them back.

## Validation result

- Cloud container: `formatReport` + format ratchet, `complexityCheck`, `testDebugUnitTest`
  (incl. `TvLayoutTest`), `lintDebug` pass. PR CI green.
- Android TV emulator (owner's laptop, android-34 TV image, remote keys only, 2026-10-30): banner in
  the Apps row, TV home search and results kept after a video, ▼ pauses and focuses the playing line,
  OK opens the line words, word card, ◀/▶/▲ line jumps, media keys, sound on start, sliders and
  language pickers leave with ▲/▼, setting toggle. No crashes or ANRs (`logcat -b crash` empty).
- Not fixed: arrow focus on YouTube's own pages follows a nearest-element guess and can jump (for
  example ▶ from a list item to the filter chips); the video shows no focus marker while it holds
  the remote (it is the normal watching state). No test on a real TV yet.
- Screenshots: `docs/images/android-tv/` (debug build, so the launcher label says "Preview").

## Remote-first usability fixes (2026-11-13, branch `fix_android_tv`)

Owner report: the menu is gone in the TV layout, the remote gets stuck in Settings, and mouse clicks
sometimes need several tries.

### Root causes found

- Menu: `AppNavigation` hides the hamburger in the TV layout and TV home listed only Practice,
  Progress and Settings, so Check for updates, app language, Report a problem, licences and links
  had no remote path.
- Stuck remote: Material sliders turn ▲/▼ into value changes. Only three sliders called
  `tvArrowsLeave()`; the per-subtitle size slider (`SubtitleSlotLayout`) and the default text-size
  slider (`TabSettingsEditor`) did not. `tvArrowsLeave()` also consumed ▲/▼ even when focus could
  not move.
- Focus marker: expandable section headers, switches and the update row showed no ring.
- Mouse multi-click: NOT reproduced or fixed (no device here). No code in the TV path consumes
  pointer events or steals focus on press; the likely cause is Android's non-touch-mode rule that a
  first click only focuses a view, which needs a TV check before any change.

### Changes

- `tvArrowsLeave()` consumes ▲/▼ only when focus moved (`tvArrowDirection` is the tested key map).
- `tvArrowsLeave()` added to the two missing sliders.
- `tvFocusRing` on section headers, switches and Check for updates.
- TV home gets a Menu button (`tv_menu`) opening a dialog with app language, Check for updates,
  Report a problem, licences and links (the drawer footer), closed by Back.

### Manual TV checks (not provable offline)

- Menu opens from TV home, every item opens, Back returns to TV home with focus kept.
- In Settings, ▲/▼ pass every slider (including per-subtitle size and Tab settings), switches and
  section headers, and the focused item scrolls into view.
- Text fields: ▲/▼ leave a field (the on-screen keyboard, when open, keeps its own keys; Back closes it). See the 2026-11-13 corrections.
- Mouse: one click activates a control once, on TV home, Settings and the menu dialog.

### Follow-up evidence (2026-11-13, Compose 1.12.1 sources read; no device)

- Mouse multi-click: still NOT reproduced, so no code change. Read in the Compose sources:
  `clickable` never requests focus on press, so a click on a Compose control cannot be "focus only";
  `AndroidComposeView` is `isFocusableInTouchMode`; the mouse tap-to-clear-focus runs after the event
  and only for `AutoClearFocusBehavior.CursorBased` (the app does not set it). The app has no
  pointer handlers of its own on the TV path. The remaining suspects are the YouTube WebView (a
  touch page; the first click may only focus the view) and the TV's own pointer driver. Next step is
  a TV check with the mouse on TV home, the menu dialog, Settings and the WebView separately.
- Multi-line fields (CORRECTED below: single-line fields trap too): every multi-line field was a trap. `tvArrowsLeave()` now covers the AI instructions and memory fields,
  the assistant's message box, the saved-word notes and the Dictation answer box. (The claim that single-line
  fields let ▲/▼ through was wrong; see below.)
- Scrolling: `FocusableNode` calls `bringIntoView()` when it gains focus, so the Settings column
  scrolls to the focused control (manual check kept).
- Focus restoration: nothing in the app or Compose clears focus when a dialog window opens or
  closes, so the button that opened the TV menu keeps focus after it closes. The TV menu dialog now
  starts on its first item (`tvStartFocus`).
- Guard: `TvFocusGuardTest` fails when a slider (other than SettingsPeek's display-only copy) or a
  multi-line `OutlinedTextField` under `ui/` lacks `tvArrowsLeave()`. It first found the notes and
  Dictation fields.

## Owner TV test, round 2 (2026-11-13, branch `fix_android_tv`)

The owner tried the build on a real Android TV and confirmed three failures.

### Correction to the 2026-11-13 follow-up

I read `TextFieldKeyEventHandler` wrongly. Its `singleLine` checks are for Enter and Tab; `KeyCommand.UP`
and `DOWN` (`moveCursorUpByLine` / `DownByLine`) are consumed in every text field, single-line too
(`KeyMapping`: Up/Down map to them with no modifier). So no text field let ▲/▼ through. That is the
Search settings trap.

### Root causes

1. Search settings: the field consumes ▲/▼ for its cursor and had no `tvArrowsLeave()`. Same for every other
   text field in the app (about 25), which are all fixed now. A visible on-screen keyboard gets the keys
   before the app and keeps its own navigation; Back closes it, after which ▲/▼ reach the app again.
2. Hamburger: `AppNavigation` hid it in the TV layout, and `TvLayer` was a sibling over the whole Scaffold, so TV home
   also covered the top bar and would have covered the drawer's trigger. The drawer also stayed composed and
   focusable while closed, which was the first drawer focus trap.
3. Font Size and Portrait Panel Position sliders: both already had `tvArrowsLeave()`, and `moveFocus(Up/Down)`
   was the only move tried. NOT reproduced offline why the spatial search finds no candidate from these two
   sliders (the Compose 2D search and the sliders' modifier chains read correctly). The fix does not depend on
   it: if the spatial move fails, the focus order's Previous/Next is tried (`tvLeaveAttempts`). MANUAL TEST
   REQUIRED to confirm both sliders now leave.

### Changes

- `tvArrowsLeave(sequentialFallback = true)`: tries Up then Previous (Down then Next); KeyDown takes the press
  only if focus moved, and the matching KeyUp is taken only then. When nothing moves (top or bottom of the page)
  the press is not taken, so the field or slider keeps its own arrow: a documented boundary, not a swallow.
  Previous/Next wrap at the page ends, so the Search field (the first control) passes `false`.
- `tvArrowsLeave()` on every `OutlinedTextField` / `TextField` under `ui/` (`TvFocusGuardTest` now requires it).
- Hamburger shown in every layout (`AppNavigation`); `TvLayer` moved into the Scaffold body so the top bar and its
  hamburger stay above TV home; ▲ may leave TV home for the top bar, any other exit stays cancelled
  (`TvLayer`); the page and panels under TV home are not focus targets (`pageFocusable`).
- Drawer: focus enters it when it opens and returns to the hamburger when it closes; while it is closed the
  remote cannot reach it, and while it is open the remote cannot reach the screen behind the scrim (TV layout only).
  Back closes the drawer: TV home's Back handler is off while the drawer is open (`backEnabled`).
- The earlier TV home Menu button and dialog are gone: the drawer is the one menu (tabs, Practice, Progress,
  Settings, app language, Check for updates, Report a problem, licences, links).

### Tests

- JVM: `TvLayoutTest` (`tvLeaveAttempts`, `tvArrowDirection`), `TvFocusGuardTest` (modifier present on every slider
  and text field). They cannot prove runtime focus movement.
- Device (written, compiled, NOT run): `TvRemoteNavigationUiTest` presses ▼/▲ on a slider and a text field and checks
  the neighbours get focus, ◀/▶ still change the slider, and the drawer opens and Back returns focus to the hamburger.

### Acceptance (all MANUAL TEST REQUIRED on a TV)

1. Search settings ▼ reaches the next control; ▲ at the top does nothing and the field keeps focus.
2. Hamburger visible top-left in the TV layout, including over TV home; OK and one mouse click open the drawer.
3. Drawer: ▲/▼ walk every item and the footer; Back closes it and focus is back on the hamburger.
4. Font Size and Portrait Panel Position: ▲/▼ leave, ◀/▶ change the value.
5. The focused control is scrolled into view; focus after a dialog or Settings closes is usable.
6. Phones and tablets look and behave as before (the `canFocus` guards apply only in the TV layout).

## Owner TV test, round 3: Search settings (2026-11-13)

All earlier fixes were accepted on the TV except Search settings.

### Why the earlier fix failed

`tvArrowsLeave()` only changes what ▲/▼ do once the field already has focus. The field was the problem:
a text field that takes focus opens the TV keyboard by itself, the keyboard resizes the window and the
page re-lays out (`searchFocused` also inserted the Often changed list), and the remote then bounced between
Search and the Per-tab Settings accordion above it. No key handler can fix a control that is edited the
moment it is focused.

### Changes (TV layout only; phones and tablets keep the text field)

- On a TV, Search settings is a button that looks like the field (`TvSettingsSearchButton`, tag
  `settings_search`). Passing over it opens nothing. OK or a click opens the same search dialog TV home uses
  (`TvSearchDialog`, now with a title, label and `allowBlank`); the keyboard opens only there. Back closes the
  keyboard first, then the dialog; the button, not a text field, then holds focus, so nothing reopens it.
  Submitting an empty query clears the search. Results show under the accordion as before and are plain rows.
- Order on every device (`SubtitleSettingsDialog`): Search settings, Per-tab Settings accordion, then the
  groups. The Default-tab editor still takes the page below the accordion (`return@Column`); Search stays above it
  and the groups wait. Its results only show with the groups.
- Settings → Android TV (beta) → Show Search Settings on TV (`tv_settings_search_visible`, on by default, only
  read in the TV layout). Off: no search control exists (no hidden focus target) and the query is dropped.
  It is a backup setting, part of `TV_LAYOUT_SETTING_KEYS` (so Reset all settings restores on) and in Search
  settings (`SearchableSetting.TV_SEARCH_VISIBLE`); text in all 9 languages.
- Not done on purpose: the Often changed list no longer appears on a TV (it came with the field's focus), and
  nothing moves focus when the switch is turned off while Search holds focus: that can only happen from the
  assistant, because the switch sits lower on the page. Compose clears focus when the control leaves.

### Tests

- JVM: `TvLayoutTest` (`settingsSearchShown`, the key, reset and Search registration).
- Device (written and compiled, NOT run): `TvRemoteNavigationUiTest` checks that focusing Search opens no text
  field, ▼ passes over it, OK opens the dialog, a submitted query is kept, and a hidden Search leaves no node and
  no query.

### MANUAL TEST REQUIRED on the TV

1. Settings opens with Search first; ▼ goes to Per-tab Settings, ▲ comes back; no keyboard shows.
2. OK on Search opens the keyboard; typing and Search show results; ▼ walks the results.
3. Back closes the keyboard, Back again the dialog; the keyboard does not return and focus is on Search.
4. ▼ beyond Per-tab Settings walks the other groups with no loop.
5. Switch off Show Search Settings on TV: the page starts at Per-tab Settings; switch on: Search is back first.
6. Restart the app: the switch keeps its state. Reset all settings turns it on.
7. A mouse click on Search opens the dialog once. Hamburger, drawer and sliders still work.

## Owner TV test, round 4: the hamburger drawer and the navigation contract (2026-11-15)

Owner on a real TV: the hamburger shows and OK opens the drawer, but the arrow keys do not walk its items.

### Failure mechanism (what is demonstrated, and what is not)

Not reproduced offline (no device). From the code and the Compose 1.12.1 / Material3 1.4.0 sources:

1. DEMONSTRATED, key path. `MainActivity.dispatchKeyEvent` runs `TvRemoteKeys` before any view or Compose sees a key.
   On a watch page with the page holding view focus, `tvRemoteAction` takes ◀ ▶ ▲ ▼, OK and Back for the video
   (line jumps, replay, TV home). The drawer opened over a playing video was never told to the remote, so while the
   page held view focus (a mouse click on the menu button does not move it) the arrows and Back went to the video.
2. DEMONSTRATED, containment. Focus properties stop at the nearest focus target above a node
   (`FocusTargetNode.fetchFocusProperties`: `visitSelfAndAncestors(untilType = FocusTarget)`). The round-2 "screen
   behind the drawer is not focusable" guard therefore never reached TV home's focus group, and the drawer group had
   no exit rule, so ▲/▼/◀/▶ could leave the drawer for the TV home buttons behind the scrim.
3. HYPOTHESIS, timing. That guard also made the focused menu button unfocusable the moment the drawer opened, which
   clears focus asynchronously and can race with the drawer's own initial focus request.
4. Ruled out: Material3's drawer has no focus code of its own; entering a focus group with a `FocusRequester` picks the
   top-left-most child when children are focusable; the drawer items are `Surface(onClick)` and focusable.

### Fix (TV layout only)

- While the drawer is open the remote handler treats the screen as modal (`TvLayer`: `homeShown || navigationOpen`), so
  only media keys are taken; arrows, OK and Back reach Compose and the drawer's Back handler.
- The drawer's focus group cancels every exit while open (`onExit`), a real modal trap; no wrap, no escape to TV home
  or the page. While closed its children are not focusable. The screen-wide guard is gone.
- Unchanged: focus enters the drawer on open and returns to the menu button on close (`AppNavigation`).

### Audit of the other surfaces (code reading only; none run on a TV)

| Surface | Status |
|---|---|
| TV home, search dialog | Correct in code; emulator and owner tested |
| Hamburger drawer | Defects found and fixed above |
| Settings, sliders, switches, accordions | Correct in code (owner accepted); collapsed sections leave composition |
| Search settings | Button + dialog; owner flow in round 3 |
| Per-tab Settings | Sliders and fields carry `tvArrowsLeave`; device check |
| AI connection / chat | Fields carry `tvArrowsLeave`; dropdown and panel behaviour device-only |
| Player, subtitle panel, word card | Existing key map kept (`TvRemoteKeys`); device-only |
| Saved words, Progress | Plain clickable rows and buttons; no custom key handlers; device-only |
| Update dialog, language picker, other dialogs | Compose `Dialog` windows; the first D-pad press focuses their first item; device-only |
| Custom gestures | Only drags (split divider, subtitle button, panel position) are pointer-only; their settings have sliders |

No other `onKeyEvent` consumers exist in app UI. Not changed on purpose: a Compose dialog does not take initial focus
by itself on a TV (one extra key press).

### Tests

- JVM: `TvLayoutTest.anOpenModalSurfaceKeepsTheVideoKeysButNotTheArrowsOrBack` (a modal place hands arrows, OK and Back
  on to Android and keeps media keys).
- Device (compiled, NOT run): `TvRemoteNavigationUiTest.theDrawerTakesFocusKeepsItInsideAndGivesItBackEveryTimeItOpens`
  (first item focused, ▼/▲ walk, no exit past either end, nothing behind focused, Back returns to the menu button, opened twice).

### MANUAL TEST REQUIRED on the TV

1. Hamburger OK: the first drawer item (Tabs or Practice) has focus. ▼ walks every item to the footer; ▲ walks back.
2. ▲ on the first and ▼ on the last item do nothing; ◀ ▶ do not leave the drawer.
3. Settings from the drawer works; reopen the drawer: it still takes focus.
4. Back closes the drawer; the menu button has focus. Repeat with a video playing and the page last focused.
5. From the menu button ▼ reaches TV home without entering the page.
6. Open the drawer with a mouse click over a playing video: the arrows move in the drawer, not the video.
7. Switch between mouse and remote; a phone/tablet still opens the drawer by touch as before.

## Fullscreen remote route (2026-12-04)

Fullscreen is its own dialog window, so its keys never pass `MainActivity.dispatchKeyEvent`. `FullscreenRemoteKeys` (`ui/TvOverlayFocus.kt`) hooks that window in the TV layout only: the CC key, or OK held on the video, moves the focus to the subtitle box (its bar shows); a short OK is handed on to the video whole. With the focus in the box or bar, D-pad and OK work its buttons; Back hides the bar, then leaves fullscreen. See the [spec](2026-12-04-tv-overlay-interaction-refinements.md). UNVERIFIED on a TV.
