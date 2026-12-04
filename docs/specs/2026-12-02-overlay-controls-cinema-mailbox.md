# Overlay controls, Cinema overlay, TV Play, Play button look, mailbox, font-size names

## Status

Implemented in worktree `integration_tv_overlay_mailbox` (from `mydevelop` `976afa5e`), not committed. Each of the six pieces was first
edited in its own worktree (`feat_classic_play_pause_icons`, `fix_tv_play_button`, `feat_upstream_mailbox`,
`feat_font_size_terminology`); the overlay controls and the Cinema overlay were written together here because they share one
composable (`LearningSubtitleOverlay`). Validation results are in the last section. Nothing was tried on a phone, an emulator or a
TV: the manual tests are UNVERIFIED.

## 1. Play/Pause button of the active row

The active row's Play/Pause button had a gradient circle and a dark icon. It now looks like the other rows' button (same 34 dp
circle, `surfaceVariant` background, 22 dp icon, `onSurface` tint), so nothing shifts when a row becomes active. The icon is the
classic triangle or double bar by `active && playing`. The row's border, colours, word colouring and loop button are unchanged.

## 2. Play on Android TV

Root cause: on TV `panelRowTap` gave the row's Play button the "open this line's words" action (`TvLineWords` dialog), so OK on Play
opened that dialog instead of playing. Now Play/Pause calls `replayOrPause` on TV too (`panelPlayTap`); only a hidden Listening
practice line makes OK show the line first. On TV the line's text is its own focus stop (`onOpenWords`): OK there opens the words.
The TV remote shortcuts are untouched.

Per-segment Re-translate: the small drop-down triangle beside Play is gone. The same menu is now a three-dot button at the far end of
each row (after the hide and loop buttons, 32 x 40 dp, same Re-translate item, same rules for which lines it covers). It never plays
or seeks. On TV it is the last focus stop of the row: D-pad right past the line's text.

## 3. Subtitle box in Split Screen Cinema

`DualSubApp` hands a `cinemaOverlay` slot to `SingleYouTubePage` (`inPageOverlay`), drawn inside the page's own box, so the box cannot
leave the video panel. It is shown only while `cinemaPageWanted` is true (Cinema on, split on, not fullscreen), so the standard split,
fullscreen and the phone overlay mode are unchanged and the transcript is never hidden. The box keeps the shared position
(`overlay_vertical_position`, `overlay_horizontal_position`), its travel limited to the panel height. Hiding it shows the existing CC
bubble in the panel; the bubble brings the box back without touching the panel. No page reload: only Compose changes.

## 4. One control bar on the box

`SubtitleOverlayControls` replaces `FullscreenQuickControls` and the box's own Settings, Re-translate and Hide buttons. The bar is in a
strip (48 dp) above the box that is always reserved (`OverlayWithControls`), at the physical right edge in every interface
language; showing it moves and resizes nothing, and it moves with the box when dragged. Order: Re-translate (when a line uses the AI),
larger, smaller, language settings, hide.

- Superseded 2026-12-04 ([spec](2026-12-04-tv-overlay-interaction-refinements.md)): the bar now shows on a long press or remote focus, never on hover or a short tap, and hides on a press elsewhere. Original text:
  Shown by a tap or press on the box, the mouse over the box or the strip, or focus on any part of it (on TV the box is focusable, then
  D-pad up reaches the buttons); hidden 2.5 s after the last of these. An open Re-translate dialog keeps it.
- TV remote: the page takes the arrow keys, so the way to the box is from the transcript: D-pad left on a row's Play button jumps to the box
  (its bar shows, D-pad up reaches the buttons) or, while it is hidden, to its CC bubble; D-pad right on either jumps back to the playing
  row; Back returns to the video; hiding with the cross moves the focus to the bubble. The remote's CC key (`KEYCODE_CAPTIONS`) still does
  the jump from anywhere. Left falls through to the normal move when no box or bubble is on screen, so there is no trap. UNVERIFIED on a TV.
- The strip is not extra space in the layout: bottom-anchored boxes keep their place (the strip grows upward), the portrait box's
  top padding is reduced by the strip, a box narrower than the bar (224 dp) is widened to it, and the fullscreen height estimate
  includes the strip so a dragged box cannot push the bar off screen.
- Larger and smaller: 5 percentage points, 80% to 200%, whole percentages.
- Hide calls the existing `setOverlayHidden(true)`.

### Overlay scale

New per-tab key `overlay_font_scale` (SHARE, FLOAT), next to `fullscreen_font_scale`: the size of the box in the normal view and in
Cinema. Absent means the global `font_scale`, so existing users see no change until the first press; then it is independent of the
transcript (`font_scale`) and of fullscreen. The per-slot "Caption video size" multipliers stay on top of it. Per tab, tab default,
reset, backup and sharing follow `fullscreen_font_scale` (`TAB_SETTING_KEYS`, `TRIPLE_SETTING_KEYS`, `FORK_SETTING_SPECS`).

## 5. Mailbox

`FORK_MAILBOX_MESSAGES` allows every upstream message (the tester message's discussion link points at upstream's discussion, `UPSTREAM_REPOSITORY`); the Play build still skips GitHub-build-only ones. Fetching, caching (30 days for
the switches, 180 days for a listed message), unread state and the dot are upstream's, unchanged. Offline: the fetch's `IOException` is
logged and the saved copy is used; nothing is invented in production. The fetch only runs while "Tell me about new versions" is on: that is upstream's one switch for contacting its server, and the same fetch carries the remote ad-skip switches. Proposal, not done (it changes background network behaviour): fetch for the mailbox even when reminders are off, or give the mailbox its own fetch path, only after the owner decides.

## 6. Names

Settings → Languages: "Caption video size" (was "Video size") and "Reset caption video sizes", in the nine interface languages.
"Transcript size" is unchanged. No keys, defaults or ranges changed.

## Validation

Executed on this worktree, all passing: `formatCheck`, `complexityCheck`, `testDebugUnitTest` (2139 tests, 0 failures, 0 errors,
0 skipped), `lintDebug`, `assembleDebug`, `assembleDebugAndroidTest`. `complexityCheck` needed the baseline signatures of
`LearningSubtitleOverlay`, `CompactSubtitleCard` and `SingleYouTubePage` re-recorded (their parameter lists changed; same functions,
no new ones). New or changed unit tests: `PanelRowTapTest`, `MailboxTest`, `FullscreenOverlayControlsTest` (overlay scale key),
`OverlayDragRegressionTest`, `LearningPlayerRootTest`, `SubtitleHighlightTest`.

Compiled only, not run: `SubtitleOverlayControlsUiTest` (bar hidden/shown, mouse hover and auto-hide, bar above the box and at the
physical right in RTL, box and bar inside the video panel beside the transcript, 5-point steps and limits, settings and hide, press
passes through) and the existing instrumented tests. Not run at all (UNVERIFIED): D-pad and remote focus on a TV, mouse on a TV,
Cinema overlay on a TV, CC bubble restore in Cinema, dragging inside the panel, fullscreen in and out, the mailbox on a device, the
Play button look on a phone, tablet and TV.

## Complexity (Detekt, no baseline, base `mydevelop` -> now)

`LearningSubtitleOverlay` long 295 -> 293, cyclomatic 45 -> 42; `CompactSubtitleCard` long 120 -> 118; `SingleYouTubePage` 365/89 -> unchanged (the page is not touched; the box is drawn by a `VideoPanel` wrapper). `LearningPlayerRoot` 455/73 -> 428/68, `MovableSubtitleFab` 217 -> 210. Fork-owned helpers: `HostedSubtitleOverlay.kt`, `TvOverlayFocus.kt`. The baseline only changes signatures.
