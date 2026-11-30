# Fullscreen overlay quick controls

## Status

Implemented in worktree `feat_fullscreen_overlay_controls` (branch from `mydevelop` `43678021`), not committed. JVM unit tests ran
(see Validation); the UI tests are compiled only. No device, TV or mouse check: the manual tests below are UNVERIFIED.

## Context

In fullscreen the subtitles are the floating box over the video (`fullscreenLearningOverlay`, drawn inside the fullscreen
`Dialog` that holds the page's custom view). Changing the text size or a language meant leaving fullscreen. Owner request
2026-11-30: three small controls at the top right, hidden until needed.

## Behavior

- **Controls** (`ui/FullscreenOverlayControls.kt`, fork-owned): a compact dark rounded bar with three icon buttons, left to right:
  Up arrow (larger), Down arrow (smaller), Gear (language settings). Semi-transparent dark background (`colorScheme.scrim`), light
  icons, 40 dp touch targets. Fixed at the top right of the fullscreen viewport inside the safe area, apart from the draggable box.
  Always physically on the right and in that order, also with a right-to-left interface language.
- **Only in fullscreen**: they are drawn by the fullscreen overlay slot, so they never appear in the panel, the normal overlay or
  split view.
- **Hidden by default.** A mouse cursor entering (or moving in) the activation area at the top right, or a finger pressing there,
  shows them with a fade. They stay while the cursor is in the area or a button has focus, and hide 2.5 s after the cursor
  leaves (a press or click restarts the 2.5 s). Hidden, they are not in the tree: nothing intercepts the page.
- **Activation area never blocks the page**: the watcher shares pointer input with the siblings behind it
  (`sharePointerInputWithSiblings`) and never consumes an event, so YouTube's or Bilibili's own top-right controls still get every
  press and hover.
- **Font size**: Up and Down change the fullscreen overlay scale by 5 percentage points per click (100 → 105 → 110 → 105 → 100),
  immediately, with no reload. Limits are the app's safe ones (`MIN_FONT_SCALE` 0.8, `MAX_FONT_SCALE` 2.0); a button is disabled
  at its limit. The scale replaces only the global scale in the fullscreen box: each slot keeps its own multiplier
  (`font_scale_<slot>`), so Original, Subtitle 1 and Subtitle 2 keep their relative sizes. The box's travel and bottom padding use the
  same scale, so it stays inside the viewport.
- **Gear**: the existing `requestSubtitleSettings` path, which opens the existing `QuickLanguageSettingsDialog` from
  `DualSubApp` (the same dialog the box's own Settings button opens in fullscreen). No second dialog; nothing pauses, replays or
  reloads by opening or closing it.
- **TV remote**: buttons are focusable and keep the controls shown while focused. A hidden bar is not focusable, so it never takes
  focus from the video. A remote cannot reveal it (no pointer on TV); see Limitations.

## Storage and migration

- New preference `fullscreen_font_scale` (float). **Absent means "same as the normal scale"**, which is how fullscreen looked before,
  so nothing changes for anyone until they press Up or Down; the first press stores `current ± 5` points, and from then on the
  fullscreen scale is independent of `font_scale`. Existing `font_scale` and `font_scale_<slot>` values are never read for writing or
  changed here.
- Per tab: the key is in `TAB_SETTING_KINDS` (float), so each tab, the Default profile and "Use this tab's settings as the default"
  carry it with the existing code. Reset all settings clears it (`TRIPLE_SETTING_KEYS`). Backup: `FORK_SETTING_SPECS` (SHARE, float,
  like the other sizes), validated by `BackupSharingTest`.
- Survives leaving and re-entering fullscreen, restart, a new video, rotation and tab switches (preferences, read by the same
  listener helper as the other settings).

## Rules

- One WebView; no new settings dialog; no change to the box's own buttons (Settings, Close, Re-translate), dragging, word
  selection or source tags.
- Colors come from theme roles and `subtitleColor` (the overlay stays dark on every theme); text comes from string resources.

## Limitations

- Android TV: no hover, so only a touch or a mouse reveals the bar; D-pad focus is kept once it is shown. A remote-only way to reveal
  it is not part of this request.
- The quick settings dialog is a separate window over the fullscreen window; whether Android keeps the system bars hidden while it
  is open is a device behavior to confirm.

## Validation

Passed: `FullscreenOverlayControlsTest` (step math, limits, independence from the normal scale, hide timing, keys: per tab, reset,
backup), `TabSettingsTest`, `BackupSharingTest`, `SettingsSearchTest`, the reset-keys test, `formatCheck`, `complexityCheck`.
Compiled, not run: `FullscreenQuickControlsUiTest`. Not run: device, emulator, TV, mouse.

## Manual acceptance

1. Phone, fullscreen: the bar is not visible; touching the top right shows it, it fades about 2.5 s after the last touch.
2. Up and Down change the box size by small steps; at 80 % and 200 % the button is disabled; leaving fullscreen shows the normal size
   unchanged; fullscreen again keeps the new size; restart keeps it.
3. Original, Subtitle 1 and Subtitle 2 keep their relative sizes; rotate, drag the box, it stays on screen.
4. Gear opens the language dialog over the video; the video keeps playing; closing returns to the same fullscreen.
5. With a mouse (DeX or Bluetooth): hover shows it, leaving hides it; YouTube's own top-right buttons still work.
6. Arabic or Persian interface: the bar is still at the right, arrows first.
7. A second tab keeps its own fullscreen size; Reset all settings returns to "same as normal".
