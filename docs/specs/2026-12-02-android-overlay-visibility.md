# Hide and show the subtitle box on the video

## Status

Implemented in worktree `feat_android_overlay_visibility` (branch from `mydevelop` `bc1582e3`), not committed. JVM unit tests ran
(see Validation). No phone, emulator, TV or mouse check: the manual tests below are UNVERIFIED.

## Context

The Chrome extension (accepted, `browser-extension/ui/content.js`, `withOverlayHidden`) hides its box on the video with a ✕ and
brings it back with a CC button; only the box is hidden, the transcript list and the lines are untouched. Android already had the
pieces: the box's ✕ (`LearningSubtitleOverlay`) and the draggable CC bubble (`MovableSubtitleFab`, tag `show_subtitles`). Gaps:
the ✕ in the normal view switched the player to the transcript view, in fullscreen it called `closeSubtitles` (which also closes the
panel), and the choice lived in memory only (`subtitlesClosedByUser`): lost on restart and shared by every tab.

## Behavior

- The box's ✕ (shown by tapping the box; "Hide subtitles") calls `AppViewModel.setOverlayHidden(true)` in the normal view and in
  fullscreen. The existing CC bubble then shows where it was last left (its own per-tab position); tapping it, or picking a player
  view, calls `reopenSubtitles`, which also clears the setting.
- Hiding changes one boolean. It does not pause, seek or reload the video, does not touch the panel, the three slots' visibility or
  settings, the subtitle store, translation or its caches, and starts no request. The box keeps its dragged position (a separate
  setting), so it comes back where it was.
- `subtitlesClosedByUser` stays what it was: the person closing the panel. Either one shows the bubble instead of the box.
- Where it shows: wherever the box shows today (overlay view, automatic landscape overlay, fullscreen, phone and tablet; the TV
  layout shows the box only in fullscreen, and the transcript panel is never hidden by this).

## Settings and persistence

- `overlay_hidden` (boolean, `OVERLAY_HIDDEN_PREFERENCE` in `ui/MovableSubtitleFab.kt`), a tab-owned setting in `TAB_SETTING_KINDS`:
  each tab has its own, a new tab copies the Default, "Use this tab's settings as the default" and "Reset this tab" carry it,
  backup and a shared link carry it (`FORK_SETTING_SPECS`, SHARE), "Reset all settings" clears it (`TRIPLE_SETTING_KEYS`).
- No migration: absent means shown, as before.

## Validation

- Executed: `OverlayHiddenTest` (default shown, profile restore, per-tab isolation, key lists and backup scope, bubble position per
  tab) and `SubtitleWordHighlightTest` (the reset-key list).
- Not executed: Compose UI and device tests; D-pad reach of the ✕ in TV fullscreen; Bilibili and other sites.
- Manual acceptance (phone, TV): see the final report of the task.
