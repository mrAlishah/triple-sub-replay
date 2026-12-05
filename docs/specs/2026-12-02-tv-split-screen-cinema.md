# Split Screen Cinema

## Status

Implemented in worktree `feat_tv_split_screen_cinema` (branch from `mydevelop` `bc1582e3`), not committed. JVM unit tests ran
(see Validation). The page script was proven on a real **desktop** YouTube watch page in Chrome; it has **not** been run on
m.youtube.com in the app's WebView, on a phone, on Android TV or with a remote: the manual tests below are UNVERIFIED.

## Context

In the landscape split (and always on Android TV) the left panel is the one WebView showing the YouTube watch page: the video
takes only part of it, under suggestions, description and comments. Owner request 2026-12-02: an optional mode where the video
fills the whole left panel and the transcript stays on the right. Theater mode was rejected (it keeps the page around the video).
This is not fullscreen: fullscreen stays its own presentation.

## Behavior

- **Setting** (`ui/CinemaLayout.kt`, fork-owned): Settings → Screen layout → **Landscape video layout**: **Standard** (default,
  the existing behavior) or **Split Screen Cinema**. Stored per tab as `screen_layout_mode` (`standard` / `cinema`); in the tab
  profile, the Default, "Use this tab as default", backup/share (SHARE, string) and Reset all.
- **Quick toggle:** a button in the top bar (`cinema_toggle`, a theater icon) enters and leaves Cinema while the video and the panel
  are side by side. **Back** leaves Cinema first (the next Back is the page's own), so Back never traps. The hamburger menu and
  Settings are untouched and stay reachable.
- **When it is on:** `cinemaWanted(mode, sideBySide, fullscreen)`: the Cinema choice, the video and the panel side by side
  (landscape split on, or the TV layout), and not in fullscreen. In portrait, with the panel hidden, or in fullscreen the page is
  left as it is. Panel widths are the existing landscape divider (`LANDSCAPE_VIDEO_FRACTION_PREFERENCE`, per tab): 60/40,
  70/30 or 80/20 are just divider positions. No second divider.
- **Page script** (`webCinemaScript`, applied every second by `CinemaPageScript` like `TvPageScripts`, so it follows YouTube's
  single-page navigation and video changes): only on `https://*.youtube.com/watch`, only on `#movie_player` (the player element
  the app's other scripts already use; present on the touch and desktop pages). It
  1. marks the player's ancestors with `dualsub-cinema-path` and the player with `dualsub-cinema-player`, and `<html>` with
     `dualsub-cinema`;
  2. adds one `<style>` with six rules, all starting with `html.dualsub-cinema` or `.dualsub-cinema-path`: no scrolling; the
     ancestors lose transform, filter, contain, container-type and the like so a fixed box is the viewport's; every other child
     of an ancestor becomes transparent and unclickable (`.dualsub-cinema-path > :not(path):not(player)`: suggestions,
     comments, description, header, popups; covered and kept, so the app's transcript reading still works); the player becomes
     `position:fixed` over the whole WebView (the left panel) on black; its video container and `video` fill it with
     `object-fit:contain` (**aspect ratio kept, letterboxed, never stretched or cropped**).
  3. dispatches a `resize` so YouTube re-lays out its controls. Nothing else: no play, pause, seek, source, reload, navigation,
     cookie or network call. The same `<video>` keeps playing, so the position is kept.
- **Fallback:** if the page is not a watch page, there is no `#movie_player` or video, or after 1.5 s the player does not fill the
  viewport, the script removes every class and the style and returns `fallback` (remembered per video so it does not retry in a
  loop); the Standard layout stays. Turning Cinema off, leaving the watch page, fullscreen or portrait removes it the same way.
- **Other sites:** the script runs only for YouTube addresses (`isYouTubeWebUrl`); Bilibili and the rest are unchanged (no
  Cinema there: limitation).
- **Kept:** Play/Pause buttons, triple subtitles, the movable overlay and its hide/show, the independent font sizes, the
  fullscreen quick controls, Source Title, AI translation and ChatGPT Subscription, per-tab settings, word learning, grammar.

## Selectors (the whole DOM contract)

> **Superseded 2026-12-05** ([spec](2026-12-05-tv-native-player-and-hover-overlay.md)): on m.youtube.com (the TV layout) the
> native controls live in `#player-control-container`, beside `#player`, so making `#movie_player` the fixed box hid them. The box
> is now `#player-container-id` when it holds `#movie_player` (else `#movie_player`); nothing inside it is hidden or restyled.

`#movie_player`, `#movie_player video`, `#movie_player .html5-video-container`, and the player's ancestors and their children by
structure only. No YouTube class names other than these (the first two are used elsewhere in the app already).

## Acceptance criteria

1. Standard stays the default and changes nothing.
2. With Cinema on in landscape or on TV, the video fills the left panel and the transcript stays on the right.
3. The aspect ratio is kept; the position and playback state survive entering and leaving Cinema, a tab switch, rotation and a video change.
4. Fullscreen still works and is not Cinema.
5. D-pad, OK, Back, mouse and touch work; no focus trap; hamburger menu and Settings reachable.
6. A page without the expected player stays Standard.

## Validation

- Run: `CinemaLayoutTest` (layout choice and default; activation table incl. fullscreen; per tab, reset, backup, one setting only,
  existing divider; script scope: https and youtube host, watch only, `#movie_player` only, six rules all scoped, `object-fit:contain`,
  no playback/navigation/network/account calls; fallbacks; cleanup; no second player), `SubtitleWordHighlightTest`, `TabSettingsTest`,
  `BackupSharingTest`, `AppLanguageTest`, `PlaybackArchitectureTest`.
- Proof of concept (executed, desktop Chrome, a public video): on a `/watch` page the script filled the 1680x928 viewport, the
  masthead and suggestions became transparent, `object-fit:contain` kept 4:3 and 16:9 pictures letterboxed, the same `<video>`
  element kept playing (time advanced, also across YouTube's own autoplay navigation), a second run was a no-op and the off script
  removed every class, the style and the transparency.
- Not executed: m.youtube.com in the app's WebView (the touch DOM differs; the player element is the same), any phone, TV, remote,
  Bilibili. Risks: a touch-site ancestor with a property the script does not reset (then the fill check fails and it falls back),
  YouTube's own layout code fighting the fixed player, TV focus (the page script keeps arrows for the app on watch pages).
