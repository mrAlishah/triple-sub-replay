# Technical context

This is the top-level index of stack configuration, architectural areas, and delivery
boundaries. [AGENTS.md](../../AGENTS.md) holds operational commands and contributor
rules. Read this index and **only the area file(s) under `areas/`** that your change
touches. Follow source/build files if a version snapshot here drifts, and update the
matching area file in the same PR when a change moves a boundary or invariant.

## Stack and authoritative configuration

| Area | Current context | Source of truth |
| --- | --- | --- |
| Android application | `:app`, `com.kienhoang.dualsubreplay`; min SDK 26, compile SDK 37.2, target SDK 36 | [App build](../../app/build.gradle.kts) |
| Language/build | Kotlin and AGP (versions in the root build, raised monthly by Dependabot), JDK 17; committed Gradle wrapper | [Root build](../../build.gradle.kts), [wrapper](../../gradle/wrapper/gradle-wrapper.properties), [CI](../../.github/workflows/android.yml) |
| UI | Jetpack Compose / Material 3; Compose BOM (version in the app build) | [App dependencies](../../app/build.gradle.kts) |
| Translation/network | ML Kit Translate 17.0.3, OkHttp, Kotlin coroutines | [App dependencies](../../app/build.gradle.kts) |
| Japanese words | Kuromoji 0.9.0 (Apache-2.0, pure Java); its 13 MB IPADIC dictionary downloads on first Japanese use | [App dependencies](../../app/build.gradle.kts), [spec](../specs/archive/2026-09-29-word-audio-jump-back-japanese-words.md) |
| English words | Data files only, extracted at build time into `assets/learner-data/`: Apache OpenNLP's UD English part-of-speech model (Apache-2.0) and WordNet 3.1's word and irregular-form lists (WordNet licence), plus the committed CEFR-J word levels (`app/src/main/learner-data/`, free with citation); no library code | [App dependencies](../../app/build.gradle.kts), [spec](../specs/archive/2026-10-18-english-learner-help.md) |
| Spanish words | Data files only: Apache OpenNLP's UD Spanish GSD part-of-speech model (Apache-2.0, extracted at build time) and verb and word lists made from Wiktionary and FrequencyWords by `tools/spanish/build_spanish_data.py` (CC BY-SA 4.0, committed in `app/src/main/learner-data/`); no library code | [App dependencies](../../app/build.gradle.kts), [spec](../specs/archive/2026-11-13-spanish-learner-help.md) |
| Chinese words | Data files only, extracted at build time into `assets/learner-data/`: jieba's word list (MIT) and HanLP's pinyin and traditional-to-simplified tables (Apache-2.0); no library code | [App dependencies](../../app/build.gradle.kts), [spec](../specs/archive/2026-10-18-chinese-learner-help.md) |
| Media controls | `androidx.media` 1.7.1 media session and notification (no player library) | [App dependencies](../../app/build.gradle.kts) |
| Tests | JUnit4 4.13.2; Compose/Android instrumentation, API 36 AOSP x86_64 managed Pixel 2 | [App test configuration](../../app/build.gradle.kts) |
| Performance | Separate test-only `:benchmark` module, Macrobenchmark and app Baseline Profile | [Benchmark build](../../benchmark/build.gradle.kts), [methodology](../quality-and-performance.md) |
| Browser extension | Chrome extension in `browser-extension/` (Manifest V3, plain JavaScript); see [its technical context](browser-extension.md) | [manifest](../../browser-extension/manifest.json) |
| Website | Static landing site in `site/` (13-language home pages generated from `tools/site_i18n/` via `tools/build_site.py`, plus English/Vietnamese guides), published to GitHub Pages from `main`; offline checks in `tools/tests/test_site.py` | [Pages workflow](../../.github/workflows/pages.yml), [discoverability](../promotion/discoverability.md) |

## Architecture invariants

Tests enforce most of these. [AGENTS.md](../../AGENTS.md#architecture-invariants) keeps one
line per area with the rules that must never break; each area file below holds its
component boundaries and current invariants. Specs in [docs/specs](../specs/README.md)
are dated records of each change, so an older spec can be superseded by a later one:
these area files and the code describe the app as it is now. Update the matching area
file in the same PR when a change moves one of these rules.

Paths inside the area files are relative to
[`app/src/main/java/com/kienhoang/dualsubreplay`](../../app/src/main/java/com/kienhoang/dualsubreplay).

### Player and YouTube page

See [areas/player.md](areas/player.md) — `SingleYouTubePage`, `DualSubApp`, `AppViewModel`, `YouTubeWebScripts`, `WebVideoPlaybackService`, tabs, resume, navigation/origin checks.

### Captions

See [areas/captions.md](areas/captions.md) — `CaptionProvider`, `PageFirstCaptionProvider`, `PageTokenScript`, `SubtitleMerger`, `SubtitleStore`, `WholeTranscript`, auto-caption word times, live streams.

### Translation

See [areas/translation.md](areas/translation.md) — `GoogleWebTranslator`, `OnDeviceTranslator`, `AiSubtitleTranslator`, YouTube fallback, quick switch, online-only languages, Chinese Simplified/Traditional.

### AI features

See [areas/ai.md](areas/ai.md) — `assistant/`, `AiChatClient`, `AiKeyStore`, `AiActions`, full access, web search/screen, AI subtitles, translate-again, meaning-in-context.

### Interface languages

See [areas/interface-languages.md](areas/interface-languages.md) — `AppLanguage`, `locales_config.xml`, `res/values*/strings_<area>.xml`.

### Learner languages

See [areas/learner-languages.md](areas/learner-languages.md) — Japanese, Chinese, English, Spanish and German tokenizers, grammar catalogues, English IPA, kanji/hanzi details and stories.

### Study tools and Anki

See [areas/study-tools-and-anki.md](areas/study-tools-and-anki.md) — play modes, dictation, listening practice, known words, word card & tap bar, AnkiDroid/AnkiConnect, card sound & pictures, Practice, sleep timer, Bilibili beta, blur box.

### App updates, remote switches and problem reports

See [areas/updates-and-reports.md](areas/updates-and-reports.md) — `AppUpdater`, `update-info.json`, patches, security update dialog, star/milestone cards, remote switches, problem log.

### Ads and sponsors

See [areas/ads-and-sponsors.md](areas/ads-and-sponsors.md) — `WEB_AD_SKIP_SCRIPT`, SponsorBlock (`SponsorSegments`).

### Settings backup and sharing

See [areas/settings-and-first-launch.md#settings-backup-and-sharing](areas/settings-and-first-launch.md#settings-backup-and-sharing) — `SETTING_SPECS`, `BackupSharingTest`.

### First launch

See [areas/settings-and-first-launch.md#first-launch](areas/settings-and-first-launch.md#first-launch) — `LanguageSetupScreen` → `GuideScreen` migration and data preservation.

### Releases

See [areas/releases.md](areas/releases.md) — Google Play build (`IS_PLAY_BUILD`, `src/github` vs `src/play`, manifest/DEX checks) and signing continuity.

## Validation and delivery boundaries

Plain JUnit4 tests exercise small `internal` functions without Robolectric or mocking
libraries. Android framework calls return defaults in local unit tests, so these
cannot establish actual Android/WebView behavior. Compose instrumentation and WebView
fixtures run offline; they do not establish live YouTube or physical-device behavior.
Choose evidence appropriate to the change in its [spec](../specs/README.md).

[Android CI](../../.github/workflows/android.yml) runs formatting/complexity checks,
unit tests, lint, APK builds, optimized-build checks, and managed-device tests.
[PR previews](../../.github/workflows/pr-preview-auto.yml) publish the APK of a PR whose build job
passed (device tests may still be running), including fork PRs, and clean up closed-PR previews.
[UI screenshots](../../.github/workflows/ui-screenshots.yml) compares a PR's device-test screenshots
with main's last green run and posts the ones that changed as a before/after comment (own-branch PRs only;
[spec](../specs/2026-12-11-ui-screenshots-on-prs.md)).
CodeQL runs as GitHub's default setup (no workflow file in the repo). Its Kotlin scan builds every
app variant in one Kotlin daemon, so `kotlin.daemon.jvmargs` in `gradle.properties` keeps a heap above
Gradle's own; lower it only if that scan still passes.

Merges publish nothing. When the owner decides to release, [release-on-main.yml](../../.github/workflows/release-on-main.yml)
and [automatic_release.py](../../tools/automatic_release.py) verify final-head PR CI of every
PR merged since the last release, reserve monotonic versions, and build `main` via a release-only
commit; [next-release-notes.yml](../../.github/workflows/next-release-notes.yml) keeps a draft list of
what is waiting. Production signature/package/version checks, APK/checksum publication, serialized
reservations and retries are existing safeguards. See
[release operation and recovery](../releasing.md#official-releases-only-when-we-decide)
and [PR preparation](../agents/pr-and-testing-guide.md#preparing-prs-for-owner-merge); specs do not control automation.

## TripleSub Replay additions (fork)

Bullets the fork added or changed in the sections upstream moved to [areas/](areas/) in the 2026-12-16 sync; where one repeats an upstream bullet, this version is the fork's.

- ChatGPT Subscription (`chatgpt/`, owner request 2026-10-29, [spec](../specs/2026-10-29-chatgpt-subscription-translation.md)):
  an optional second way to run the AI subtitle translation with the user's own ChatGPT plan through OpenAI's
  official Sign in with ChatGPT plan-usage preview, with no API key. `ChatGptOAuth.kt` (PKCE, callback parsing,
  RS256 ID-token checks), `ChatGptLoopback.kt` (one-shot `127.0.0.1` listener for the documented loopback redirect),
  `ChatGptSignIn.kt`, `ChatGptSession.kt` (Keystore-sealed credentials, single-flight rotating refresh, disconnect),
  `ChatGptHttpApi.kt` and `ChatGptResponses.kt` (models and `POST /v1/responses`, SSE, error mapping) and
  `ChatGptTranslationModel.kt`, an `AiTranslationModel` that serves Subtitle 1 and Subtitle 2. Credentials live in the
  `chatgpt_subscription` preferences, excluded from backups. Off unless chosen; a missing or failing session falls back
  to Google or the device and never to a keyed service.
- AI provider, model and effort for translation ([spec](../specs/2026-10-29-ai-translation-provider-selector.md)): one
  dropdown each in Settings → Captions & translation. `assistant/AiTranslationChoice.kt` holds the provider options, the
  effort rules per provider and the per-provider saved choices; `ui/AiTranslationConfig.kt` loads model lists (Claude's
  `GET /v1/models` reports each model's effort levels) and runs Test translation. Claude and Gemini are API-key
  providers only.
- Split Screen Cinema (owner request 2026-12-02, [spec](../specs/2026-12-02-tv-split-screen-cinema.md)): an optional per-tab layout for the landscape split and the TV layout. The page is only restyled, reversibly, by `webCinemaScript` (`ui/CinemaLayout.kt`, run every second like `TvPageScripts`): on YouTube `/watch` pages YouTube's player box becomes a fixed box over the whole WebView (on the touch site `#player-container-id`, which holds `#movie_player` and the native controls beside it; else `#movie_player`), the video uses `object-fit:contain`, nothing inside the box is hidden or restyled ([2026-12-05 spec](../specs/2026-12-05-tv-native-player-and-hover-overlay.md)), and the rest of the page is made transparent and unclickable. No second WebView or player, no reload; it never applies in fullscreen; if the player is missing or does not fill the viewport the page stays as it was.
- Screen mode button (owner request 2026-12-04, [spec](../specs/2026-12-04-tv-overlay-interaction-refinements.md)): the top bar button cycles Standard, Split Screen Cinema, Fullscreen; in fullscreen the same button leads the subtitle box's bar. Fullscreen is the page's own native fullscreen (one `onShowCustomView` session), entered by `webFullscreenArmScript` and one real tap, left like Back; the mode is derived, never stored, so native controls and Back keep it right. The box's bar shows when a mouse moves over the box or bar, on a long press (touch) or remote focus/OK, and hides 8 s after the last movement, on a click on the box background or a press elsewhere ([2026-12-05 spec](../specs/2026-12-05-tv-native-player-and-hover-overlay.md)). Fullscreen presses YouTube's own button in the player box (or asks that box), so YouTube's controls and exit button come with it. On the TV layout the page style keeps the mouse pointer visible over the player (`.ytp-autohide{cursor:auto}`): the touch site hides it with its controls and never shows it on a mouse move. Fullscreen is its own dialog window, so `FullscreenRemoteKeys` gives the TV remote the CC key and a held OK to reach the box there. Opening a word card from the box pauses the video (never resumes it).
- Subtitle 2 keeps its lines and tries again (owner request 2026-11-30, [spec](../specs/2026-11-30-subtitle2-retry-and-kept-translations.md)): `ThirdLineTranslation` remembers the rows it translated in one run, with who wrote each (Google, device, AI, ChatGPT), so a seek away and back asks for nothing again, and a failed request is tried again after 10 s or at the next seek (`known` and `retryAfterFailureMs` of `translatePlaybackWindowTracked`). The memory lasts for one translation run, so another video, language, tab, service, model or effort never reuses it; Subtitle 2 is still translated from the Original, never from Subtitle 1.
- Re-translate with AI survives a timeout (owner request 2026-11-30, [spec](../specs/2026-11-30-re-translate-timeout-halves.md)): a forced request for several sentences that timed out is asked again as its two halves, once and never split further, without resting the AI; the old text stays until a reply is whole, and a failure reports the sentences already replaced. Only timeouts split (never a refused key, a quota or an unreadable reply). Subtitle 2's playing window already gets the same halving from the shared `AiSubtitleTranslator.translateNow`.
- The word card's bar (owner design 2026-11-17, [spec](../specs/2026-11-17-word-card-action-bar.md), `ui/WordCardActions.kt`) sits under the scrolling part, always in view: a wide Save to Practice, then Ask AI (only while the assistant is on) and Anki (only while Send to shows), and More always at the far right ("I know this word" while Known words is on, and Word card settings, which opens Settings → Word learning); a hidden button leaves its space empty. The deck chip shows only when named decks exist. Settings → Flashcards & Anki holds Video example for saved words (`saved_word_video_example`, on: where the card's own Online example box starts, which still changes the choice for that one word, owner decision 2026-11-18) and Also send saved words (`send_saved_words`, off: Save to Practice sends the card too and the Anki button hides until a send fails). Features that need setup never show on the card before they are set up.
- AnkiDroid deck: the provider's single-note insert ignores a `deckId` and uses the note type's default deck, which drifts (last deck used in AnkiDroid's Add screen, or Default after the deck was deleted), so the fork's `AnkiDroidSender` (`data/AnkiDroidProvisioning.kt`) moves each new card into the `TripleSub Replay` deck through `notes/<id>/cards/0` right after adding it (2026-11-16). The fork keeps its one `TripleSub Replay` deck by default. Settings → Flashcards & Anki → AnkiDroid deck organization (Single deck by default, or Subdecks, stored as the boolean `anki_subdecks`; owner decision 2026-11-30, which supersedes the 2026-11-18 decision to take no subdecks; [spec](../specs/2026-11-19-anki-language-subdecks.md)) sends AnkiDroid cards to `TripleSub Replay::<Practice deck, else language>` through `ankiDeckName`; no existing deck or card is renamed, moved or migrated. AnkiConnect keeps its one chosen deck (the default is the `ANKI_DECK_NAME` technical contract). The line's sound in the Sentence audio field starts with a small "Sentence from the video" label (`labeledSentenceSound`; a card that waits for its clip gets the label with it). The Source link is two links with no text between them (a picture-front template hides only `a` and `br`): "DualSub Replay 1:23", an `intent://www.youtube.com/watch?...#Intent;scheme=https;package=<applicationId>;end` link, because Android hands youtube.com links to the verified YouTube app; then a plain "YouTube" link for desktop Anki. Released AnkiDroid opens intent links freely; its unreleased main branch asks for "allow cards to open other apps" first. Shared and opened links keep their `t=` start (`YouTubeUrlParser.extractStartSeconds`).
- App updates (owner request 2026-10-20, [spec](../specs/2026-10-20-check-for-updates.md)): the drawer's Check for updates asks GitHub's releases API only when tapped; Settings → App updates → Update automatically (off by default) checks once a day on opening, downloads on Wi-Fi and installs when the app leaves the screen, never while a video plays. Downloads come only from GitHub hosts, must match GitHub's SHA-256 digest and be a newer version of this package before `update/AppUpdater.kt` hands them to `PackageInstaller` (`REQUEST_INSTALL_PACKAGES`, allowed in `tools/report_apk.py` for this only). Preview builds update to newer builds of the same PR from the `preview` release; local builds only open GitHub. Interrupted updates (owner pick 2026-11-08, [spec](../specs/2026-11-08-retry-interrupted-updates.md)): the download lives in `cacheDir/app-update/` with `update.json` describing it, so it survives the app being closed, a broken one carries on with an HTTP `Range` request, an install Android never answered shows Install again when the app returns, and the APK is deleted once the new version opens. Smaller updates (owner pick 2026-11-08, [spec](../specs/2026-11-08-smaller-app-updates.md)): each release publishes patches from its last 15 releases (`tools/apk_patch.py`, listed in `update-info.json`'s `patches`), and each preview build one from the build it replaces; the app rebuilds the new APK from its installed one (`data/UpdatePatches.kt`), which must still match the release's SHA-256, and downloads the whole APK when anything about the patch fails. The release APK carries ARM libraries only (`abiFilters` in `app/build.gradle.kts`; debug and benchmark builds keep every ABI), so a device that can't run ARM apps gets `UpdateChannel.UnsupportedDevice`. Never add a project server or a store. Scale readiness (owner request 2026-10-30, [spec](../specs/2026-10-30-scale-readiness.md)): Settings → App updates → Tell me about new versions (on by default) makes the daily check read the latest release's `update-info.json` (download hosts, not the rate-limited API) and show a banner for a new version (at most once a week whatever the version, so daily releases never bring a daily banner, and not in the week after the app was installed or updated; Skip this version) or, below the newest `security:critical` release, a Security update dialog (no skip; after Not now daily for that fix's first 3 days, then weekly, and a newer fix starts again), never over a playing video; turning the setting off sends nothing and says that security updates go unannounced too; the release workflow writes that file and publishing requires it. The same check reads `remote-config/switches.json` (remote switches, switches only: reorder or drop built-in Google addresses, slow background translation, turn Skip ads, Skip sponsors or page-token captions off, show a built-in notice); never let it carry code, scripts, selectors or addresses. Menu → Report a problem shows the local problem log (`data/ProblemLog.kt`: step names, statuses, Google addresses; never video IDs, titles or text) and opens a prefilled GitHub issue on this fork's page (`SUPPORT_REPOSITORY` in `data/ForkSupport.kt`; the fork has no support email and sends nothing to upstream, owner decision 2026-12-02) in an in-app browser tab, which the person sends; nothing is uploaded by itself.
