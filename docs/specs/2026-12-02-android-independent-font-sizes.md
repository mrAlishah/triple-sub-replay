# Independent font sizes: video box and transcript panel

## Status

Implemented in worktree `feat_android_independent_font_sizes` (branch from `mydevelop` `bc1582e3`), not committed. JVM unit tests ran
(see Validation). No phone, emulator, TV or mouse check: the manual tests below are UNVERIFIED.

## Context

The Chrome extension keeps `size` (box and fullscreen) and `panelSize` (list) per slot. On Android one saved value per slot
(`font_scale_<id>`, 70 to 160%) multiplied the global text size in both the box on the video and the transcript panel, so the two
could not differ.

## Behavior

- Six values: per slot (Original, Subtitle 1, Subtitle 2), one for the box on the video and one for the transcript panel. Changing
  one never changes the other.
- Settings → Languages (the slot accordions; also the Subtitle languages dialog): under each slot, two sliders, "Caption video size" and
  "Transcript size", 70% to 160% in steps of 5 points with the percentage shown (the existing safe limits and step), applied at once;
  and two buttons, "Reset caption video sizes" and "Reset transcript sizes", which set all three slots of that surface back to 100%.
- Rendering: the box on the video uses `font_scale_<id>` as before (`LearningSubtitleOverlay`); the panel (`SubtitleCard`) uses
  `font_scale_panel_<id>`. Each is multiplied by the text size once. In fullscreen the box still uses `fullscreen_font_scale` in place
  of the text size, with the slot size on top and the 5% quick controls unchanged; nothing is applied twice.
- Direction, alignment, colors, order and RTL are separate settings and are not touched.

## Persistence and migration

- New keys `font_scale_panel_original|second|third` (floats), tab-owned like `font_scale_<id>`: per tab, copied to new tabs, part of
  the Default, "Use this tab's settings as the default", reset, backup and a shared link.
- Existing users keep their look: a panel without its own value shows the box value (what always drove both). Before any box size is
  changed or reset, the panel values are saved from what they show (`panelScalesToFreeze`), so from then on the box cannot move the
  panel. A tab profile written before this change has no panel keys and behaves the same. No startup migration runs.
- Appearance changes write preferences only; translation, subtitle loading and caches are untouched.

## Validation

- Executed: `IndependentFontSizesTest` (fallback and freeze, six values per tab, key lists, backup scope, limits, fullscreen
  independence), `SubtitleWordHighlightTest`, `TabSettingsTest`, `BackupSharingTest`, `AppLanguageTest`, `FullscreenOverlayControlsTest`.
- Not executed: Compose UI and device tests; the layout of two sliders and two buttons per slot on small phones and TV (D-pad
  focus on the sliders reuses `tvArrowsLeave`).
