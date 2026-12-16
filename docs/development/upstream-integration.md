# Upstream integration guide (for future syncs)

Use with [fork-customizations.md](fork-customizations.md). This guide describes how to decide, not a permission to merge: start a sync only when the owner asks, and follow the Git rules in `AGENTS.md`.

## Before touching a conflict

1. Find the feature in the registry (FC-xx) for each conflicted file.
2. Read the upstream change and the fork's invariants. Neither side wins by default.
3. Prefer the smallest change at the seam (a call, a field, a parameter) over editing fork-owned files.
4. After resolving, grep the other fork paths for the same upstream change (the third-line translation path, the ChatGPT path) because a conflict-free merge can still miss them.

## Decision matrix

| Change category | Strategy |
| --- | --- |
| Pure upstream-owned functionality | Take upstream |
| Pure fork-owned functionality | Keep the fork |
| Upstream bug fix in shared core | Take the fix, keep the fork behavior |
| Upstream API or signature change | Adapt the fork seam only |
| Shared file changed by both | Compare behavior and invariants, reconcile both |
| Upstream feature overlapping a fork feature | Check whether it can replace fork logic without losing a requirement; otherwise ask |
| Fork persistence | Keep stored formats and key names |
| Upstream removes or deprecates something | Trace fork uses before accepting |
| Ambiguous behavior conflict | Stop and ask the owner |

## Known seams to adapt first

- Per-service thinking: upstream code reading `settings.thinking` should read `thinkingFor(settings.provider)`.
- Translation thinking: upstream code that sends an effort for subtitles must take it from `AiTranslationConfig` (`choices.effort(id)`, through `aiEffortWire`), never from `thinkingFor(...)`, which is the chat's level only (2026-11-30).
- Translation effort rules: edit `aiTranslationEffort` in `assistant/AiTranslationChoice.kt`.
- Triple slot settings: `ui/TripleSlotSettings.kt`; `AppViewModel` only delegates.
- Translation problem and notices: apply upstream additions to both `followGoogleTranslation` and `ThirdLineTranslation.start` where they fit.
- Settings reset: add new upstream preference groups to the reset list in `ui/SubtitleColors.kt`.

## Validation after a sync

Compile with `./gradlew :app:assembleDebug --console=plain`; the owner runs tests and device checks. Do not claim device behavior.

## Third-line translation seam (Stage 2)

- Fork code: `ui/ThirdLineTranslation.kt`. Upstream-compatible code touching it: one property and one call in `AppViewModel` (`thirdLineTranslation`, `thirdLineTranslation.start(...)` in the translation run) plus one `noteAiFallback` call in `followGoogleTranslation`.
- When upstream changes `followGoogleTranslation`, `translateOnDevice`, `aiFillTexts`, `currentGoogleWaitMs`, `isCurrentLoad`, `aiTranslator`, `googleTranslator`, `playbackRequests` or `GoogleWebTranslator.translate`, update the constructor arguments or the class's use of them; do not copy upstream logic into the class.
- Adopt upstream improvements to Google or on-device translation for Subtitle 1 and check that `translateFallback` in the class still matches their semantics (wait, then device).
- Preserve: Subtitle 2 comes from the Original; stale-load protection; `noteAiFallback` rules.
- After an integration, run (owner): `ThirdLine`/triple-subtitle unit tests, the translation tests under `app/src/test`, and a device check of the third line while seeking.

## AI settings: ChatGPT parts (Stage 4)

- Fork code: `ui/AiChatGptSettings.kt` (`AiChatGptStateCard`, `AiChatGptModelSettings`, `aiModelSummary`, `aiConnectionLabel`, `aiConnectionSummary`), moved unchanged from `ui/AiAssistantSettings.kt`; they read the existing `AiAssistantUiState` and `ChatGptActions` and own no state.
- Still inline in upstream-shaped `AiAssistantSettingsSection`, `AiServiceMenu`, `AiKeySettings` (+187 vs `main`): the `AiConnectionTarget` branches. Take upstream layout changes there and re-apply those branches; do not move them without a design review, they are interleaved with upstream rows.
- Chat AI Service (`provider`/`chatGptService`) and Translation AI Service (`ai_translation_provider`) stay independent; credentials stay in `AiKeyStore` and the `chatgpt/` store.
- Owner checks after a sync: AI Connection screen per service, ChatGPT sign-in states, model box and picker, Thinking, chat card when ChatGPT cannot answer.

## Subtitle settings dialog (Stage 5)

`ui/SubtitleSettingsDialog.kt` stays a shared file (+160/-67): the Languages accordions (`SlotAccordion`, the `SubtitleSlotRow` calls, picker modes in `LanguagePickerButtons` / `showLanguagePickerIfOpen`) are woven into upstream's picker. On a sync, take upstream's changes to the dialog, sections and `SettingsExpandableCard`, then re-check that Original, Subtitle 1 and Subtitle 2 each keep their own accordion, language card and `TripleSubtitleControls` rows (`AGENTS.md` fork rule). Fork-owned pieces called from it: `SubtitleSlotLayout.kt`, `TripleSubtitles.kt`.

## AI settings: remaining inline seams (Stage 6)

`AiAssistantSettingsSection` is reshaped by the fork (two modes: `chatOnly` for the chat gear, otherwise Settings → AI Connection) so it needs semantic reconciliation on every sync; do not take upstream's version wholesale. Chat AI Service row now lives in `AiChatServiceSettings` (`AiChatGptSettings.kt`, takes `aiState`, `controller`, `chatGpt`, `chatTarget`).

Intentional inline seams (kept because they interleave with upstream rows or state):
- `AiAssistantSettingsSection`: `chatTarget`/`shownId`/`target` selection, the AI service row, the one-call `chatOnly` branch, section filter (KEYS/MODEL hidden in chat), KEYS title and the `AiConnectionBody` / `aiConnectionSummary` / `aiModelSummary` hooks. Invariant: Chat AI Service and Translation AI Service stay independent; the row here only chooses which service is shown.
- `AiServiceMenu` (now `internal`, parameters `target`, `offered`, `tag`, `showChatGpt`): ChatGPT row. `AiKeySettings` / `AiKeyRow` / `AiModelSettings`: `AiConnectionTarget` branches for key vs ChatGPT; ChatGPT never takes a key and keeps no thinking control.
- On a sync: take upstream's key, model and section changes, then re-apply those branches and check ChatGPT shows sign-in, not keys.

## Application shell: `ui/DualSubApp.kt` (Stage 7)

Mostly upstream-owned. Fork hunks: (1) in `DualSubApp`, the `CompositionLocalProvider(LocalVideoTitleEditor provides titleEditor)` wrapper around `DualSubExperience` (this re-indents the whole 55-line argument list, so any upstream change to those arguments conflicts: take upstream's arguments, then re-wrap them in the provider); `onOpenVideo` and the `BindPhraseActions(..., viewModel::translateThirdLine)` argument; (2) `SubtitlePanel` / `SideSubtitlePanel` call `PanelHeaderActions` (fork-owned, `ui/RetranslateUi.kt`) instead of upstream's inline Settings and Close buttons; (3) small `SelectedWordDialog`, `SubtitleTimeline` and `DualSubExperience` argument edits.
- Invariant for the provider: it must wrap only `DualSubExperience`. Widening it would show the title-edit pencil inside Saved words (`SavedWordsScreen` reads the same local and currently gets null, a behavior change), so move it only with owner approval.
- Navigation, back handling, `showVocabulary` / `showProgress` state and `LifecycleStartEffect` are upstream shape; keep them.

## AI subtitle translator and assistant controller (Stage 8)

- `translation/AiSubtitleTranslator.kt` (+202/-3) stays shared on purpose. Almost purely additive: `forceTranslate` / `forceNow` (about 104 lines, Re-translate with AI), `originOf` / `owes` / `restMs` / `notOnDisk` (provenance and level-triggered asking), `diagnostics`, `forcing`, `written`, `isBlocked`. They read and write the class's private state (`cache`, `attempted`, `asking`, `requests`, `restUntil`, `recent`, `arrivals`, `save`), so moving them would mean exposing that state and raise coupling. Upstream changes to the request, cache, parse or batch code must be mirrored in `forceNow` (it duplicates the ask, parse, commit steps by design: not streamed, replace only after a valid reply, commit under `NonCancellable`).
- On a sync: take upstream's changes in `translate`, `translateNow`, `missing`, `save` and the cache; then re-read `forceNow` against them. Keep: one request lock, the local failure rest ignored only by force, stale entries replaced only after a whole valid reply, `arrivals` raised after commit.
- `assistant/AiAssistantController.kt` (+134/-31): fork parts are members using private state (`attachChatGpt`, `requestChatGpt`, effort retry, trace handling), so they stay. `AiRunTrace` (pure, no controller state) is fork-owned in `assistant/AiRunTrace.kt`.
- Tests after a sync (owner): the AI translation unit tests under `app/src/test`, ChatGPT chat tests, and a device check of Re-translate with AI and each translation mode.

## Practice and vocabulary (Stage 9)

- Fork-owned: `ui/PracticeMeanings.kt` (`editableMeanings`, `ReviewMeanings`, `EditMeanings`, `withPendingEdits`, `withMeanings`: Subtitle 2 meanings in review and edit; pure UI and one pure copy function, no storage), `ui/PracticeSelectableText.kt`, `ui/PracticeSendToAnki.kt`, `data/AnkiTripleNote.kt`, `data/AnkiDroidProvisioning.kt`.
- Still shared (diff vs `main`): `SavedWordsScreen.kt` +86/-20 (calls into the helpers, the send flow, search `matchesSearch`), `data/SavedWord.kt` +65/-7, `data/VocabularyRepository.kt` +48/-7, `data/PracticeTransfer.kt` +59/-7, `data/AnkiConnectNotes.kt` +52/-14, `data/AnkiDroidNotes.kt` +39/-96. These carry stored fields and note mappings: do not change keys, ids, defaults or note type names without a migration plan and owner approval (`AGENTS.md`: v4 note type `TripleSub Replay v4`, `Subtitle 1`/`Subtitle 2`/`Text`, `Source Title`; JSON backup keys `meaning`/`meanings`/`personalNotes`).
- On a sync: take upstream's list, search and review-flow changes, keep the three calls into `PracticeMeanings.kt`, and check `SavedWord` serialization stays backward compatible (old backups and TSV headers still import).
- Tests after a sync (owner): vocabulary, import/export and Anki unit tests under `app/src/test`, then a device check of saving, editing meanings, Practice and send to Anki.

## Re-translate with AI session seam (Stage 10)

- Fork code: `ui/RefreshSession.kt` (3 inputs: the UI state flow, `isCurrentLoad`, the `TranslationRefresher`). It owns the installed `RefreshContext`, the cached whole-video texts and the `slots` flow. `AppViewModel` keeps `refresher` (read by `LearningPlayerRoot`), `refreshSession`, `refreshSlots`, three one-line delegates (`refreshTranslation`, `cancelRefresh`, `refreshSentenceCount`) and two calls in the translation run (`refreshSession.install(...)` before it, `refreshSession.end(...)` in `finally`).
- Invariants: `end` ignores a context a newer run replaced; the context's `isCurrent` uses `isCurrentLoad`; `refreshSession` must be declared after `_state` in the ViewModel (initialization order).
- On a sync: if upstream changes the translation run or `isCurrentLoad`, keep those two calls and the run's `finally`; check `rowTranslationTexts` / `translationTexts` still give the AI's form of the rows. Test (owner): `ForceRetranslateTest`, then Re-translate with AI for sentence, window and video on a device.

## Per-tab settings profiles (FC-09)

Upstream code keeps reading and writing `dual_sub_preferences` as before: it is the open tab's effective settings, and a preference listener copies the whitelisted keys into the open tab's profile. When merging, keep the additive seams in `AppViewModel` (`tabSettings` bootstrap and listener, `showActiveTabWithSettings`, `changeTabs`) and the `next_tab_id` field of `BrowserTabs`. If upstream adds a setting that should differ per tab, add its key to `TAB_SETTING_KINDS` and its reader to `withTabSettings` in `ui/TabSettings.kt`; do not duplicate the setting.

## Sync of upstream PR #298 (2026-12-02)

- Taken: the mailbox, lyrics-language detection, the Japanese meaning query, Google's untranslated-echo fix, the `.play` package and the Play bundle workflow, Compose BOM 2026.11.01 (material3 1.5.0), AGP 9.5.3, Gradle 9.9.2, compile SDK 37.2, the Privacy policy link.
- Adapted: the menu button keeps the fork's TV focus ring and focus requester and gains upstream's unread dot (`ui/AppNavigation.kt`); `translateSelection` keeps its `language` parameter and translates `selection.meaningQuery()`; `ExposedDropdownMenu` is imported as the material3 1.5 extension (`ui/AiTranslationSettings.kt`).
- Excluded: upstream's "See the GitHub repo" label (the fork's labeled links stay) and (until 2026-12-02) every mailbox message; since then `data/ForkMailboxPolicy.kt` allows all of upstream's messages (the Play build still skips GitHub-build-only ones). The Privacy policy link (both builds) points at this fork's `PRIVACY.md`, rewritten as the TripleSub Replay policy.
- Play: `play-bundle.yml` runs only on `hoangkien1703/dual-sub-replay`; nothing in it is enabled for the fork. The Play build is `com.kienhoang.dualsubreplay.play`; the debug build keeps `.triple`.
- Support: Report a problem and Report this answer go to the fork's GitHub issues (`data/ForkSupport.kt`); upstream's support email, its helpers (`problemEmailUri`, `aiAnswerReportEmailUri`), the email buttons and `report_problem_email`, `report_problem_no_email`, `ai_report_no_email` are removed in all locales. Hotspots next time also include `data/ProblemLog.kt`, `ui/AppNotices.kt`, `ui/AiAnswerReport.kt`.
- Hotspots next time: `ui/AppNavigation.kt` (menu button), `ui/AppViewModel.kt` (`translateSelection`), `data/Mailbox.kt` (`messagesForBuild`), `ui/DrawerFooter.kt`.

## Data contracts read from source (Stage 11, read-only)

Do not change any of these in a sync without a migration plan and owner approval.

| Contract | Source of truth | Stored form | Notes |
| --- | --- | --- | --- |
| Record id | `savedWordId` (`data/SavedWord.kt`) | SHA-256 hex of spelling (Persian normalized, else lowercase), word and meaning language, videoId, start and end ms | Saving again updates, never copies; `mergeResaved` keeps schedule and stored translations |
| Record body | `encodeWord` / `decodeWord` (`VocabularyRepository.kt`) | SQLite rows `id` + `payload` (JSON): `id, word, reading, wordLanguage, meaningLanguage, meaning, sentence, translatedSentence, videoId, startMs, endMs, translated, online, dueAt, intervalMs`; written only when non-empty: `sentenceTranslations, meanings, personalNotes, sourceTitle` | Optional keys read with `opt*`, so older rows without them load |
| Review state | `reviewWord`, `reviewInterval` | `dueAt` and `intervalMs`, epoch and interval in ms; interval clamped 10 min to 3650 days | Rating changes only these two |
| Source Title | `SavedWord.sourceTitle`, `normalizeSourceTitle` | `sourceTitle` key | Absent when none |
| JSON backup | `PracticeTransfer.kt` | `format` = `DualSubReplay`, `version` = 1, `words` array of the record body | Import requires exactly that format and version |
| TSV | `transferColumns`, `TRANSLATIONS_COLUMN`, `MEANINGS_COLUMN` = `subtitle2`, `NOTES_COLUMN` = `text` | header names; `subtitle1`, `subtitle1Language`, `sourceTitle` among them | Read by header name; `LEGACY_COLUMNS` map old headers; limits 8 MiB, 20,000 records |
| Anki note type | `AnkiTripleNote.kt` | `TripleSub Replay v5` = v4 fields + `Word audio`, `Sentence audio`; v4 (= v3 + `Source Title`) and v3 kept untouched | AnkiConnect: `allowDuplicate=false`, `duplicateScope=deck`, a duplicate error counts as skipped |
| Anki fields and tags | `ankiTriple fields` in `TRIPLE_FIELDS` order, `ankiTags` | no language names or codes in fields | A changed field list needs a new note type name |

Tests covering these (JVM, pass in the Stage 11 full run): `SavedWordTest`, `SourceTitleTest`, `PracticeTransferTest`, `LegacyVocabularyUpgradeTest`, `AnkiTripleNoteTest`, `AnkiConnectNotesTest`, `AnkiDroidNotesTest`, `AnkiDroidSenderTest`.

## Sync 2026-11-04

Record, accepted and excluded items and the manual checklist: [low-divergence spec](../specs/2026-10-30-low-divergence-fork-architecture.md#upstream-sync-record-main-83d21f9-into-merge_upstream-2026-11-04). Seams to remember: upstream's saved-word `notes` / `thirdSentence` map to `personalNotes` / `sentenceTranslations` (read in `decodeWord`, never written); `deck` is the only new saved-word field; upstream's per-slot or third-line UI and the AI-thinking settings stay out (use the fork's slots and per-service effort).

## Sync 2026-11-12

Record, accepted, adapted and excluded items and the manual checklist: [low-divergence spec](../specs/2026-10-30-low-divergence-fork-architecture.md#upstream-sync-record-main-ed6e09c-into-mydevelop-2026-11-12). Seams to remember: upstream's card sound, picture and card front go through the fork's `AnkiDroidSender` and `tripleCardTemplate` into note type v5; upstream's `thirdLine` UI, `ThirdSubtitleLine.kt` and the AI-thinking setting stay out; new fork preference keys go in `data/ForkSettingSpecs.kt`; upstream's Meaning in this sentence asks the model of `aiConfig.translationModel()`.

## Sync 2026-11-18

Record, accepted, adapted and excluded items and the manual checklist: [low-divergence spec](../specs/2026-10-30-low-divergence-fork-architecture.md#upstream-sync-record-main-f8bbffe-into-mydevelop-2026-11-18). Seams to remember: the word card is upstream's `WordCardActions.kt`; the fork's parts are `ExtraMeanings` / `ExtraMeaningPanels` in `WordLearningSheet.kt` and `wordToSend` in `StudyTools.kt`, passed to `WordCardSend` as the card's word; urgent AI requests go through `AiTranslationConfig.translationModel(urgent)`, never upstream's thinking-based `aiTranslationModel`; card sounds and labels reach AnkiDroid through `AnkiDroidSender` and `tripleNoteFields`. The card keeps its own Online example box (`ClipChoice`), which starts from upstream's Video example setting. Decided 2026-11-18: AnkiDroid subdecks are deferred (the deck stays `TripleSub Replay`; `ankiDeckName` is unused), and upstream's "AI thinking for translation" is not duplicated (the per-service Thinking under AI Connection is shared by chat and translation).

## Sync 2026-11-30

Record, accepted, adapted and excluded items and the manual checklist: [low-divergence spec](../specs/2026-10-30-low-divergence-fork-architecture.md#upstream-sync-record-main-22e6dc03-into-mydevelop-2026-11-30). Seams to remember: upstream's new card fronts (Meaning, Fill the gap) reach the v5 note type through `tripleCardTemplate`, which rewrites the question's `{{Meaning}}` to `Subtitle 1` and `Subtitle 2` (`MEANING_FRONT_HTML` is `internal` for that); keyed translation keeps `aiEffortWire` (not upstream's thinking-based `aiTranslationEffort`) and takes only upstream's refusal memory (`AiRefusedSettings`); `storedThirdLanguage` uses `targetCode` like Subtitle 1, so Traditional Chinese stays apart from Simplified; the TV layout and its fork switches (`tv_settings_search_visible`) live in Settings → Beta, not a TV section; the AI host (`attachChatGpt`, `openTabChanged`, `AiTranslationLink`) is built where upstream moved it in `LearningPlayerRoot`; the card's Play button keeps the fork's play-or-pause and takes upstream's slow replay through `replayOrPause(..., replay)`; `translatePlaybackWindowTracked` carries upstream's `known` and `retryAfterFailureMs`. Upstream's third subtitle line (`ThirdSubtitleLine.kt`, its tests, `thirdText` / `thirdSentence` fields and tap-to-learn) stays out, as before.

## Sync 2026-12-05

`main` `77d6727f` into `mydevelop` `7b93b13e` (merge base `3a23591f`, 9 upstream PRs #303 to #311). Conflicts: `LearningPlayerRoot.kt`, `README.md`, `config/quality/detekt-baseline.xml`.

- Taken: Listen first play counts (`listenHiddenPlays` / `listenShownPlays`, global like their siblings; the driver flag already feeds all three slots), Use overlay on Shorts (`auto_overlay_shorts`, global, on by default, not on TV), the fullscreen tap-outside that clears the word tap bar (observer only, never consumes), `DualSubTheme` around the box drawn beside `DualSubApp`, Kanji/Hanzi Parts before How to write, the dropped "Drag the handles" hint, the slim release-build PR preview, the move off `pull_request_target` (`dependency-review.yml`, scheduled `outside-pr-flags.yml` and preview cleanup), the landing page.
- Adapted: Replay/Next reach the box through one `OverlayHost.lineButtons` field, so the normal view, fullscreen and Split Screen Cinema all get them; `fullscreenOverlayTextMaxWidthDp` drops upstream's `actionsVisible` (the fork's bar sits above the box) and keeps `lineButtonsVisible` and `widthFraction`. The box is content-sized like upstream, but each slot keeps its own alignment (`Box.align` per slot) instead of upstream's forced center. Listening practice dots on the box: a revealed line shows Subtitle 2 by `showThird()`, the panel's rule, not upstream's `translatedVisibility != NEVER`. Upstream's new `SubtitlesStayClosedTest.aShortShowsTheBoxAndItsXOnlyHidesIt` uses the fork's long press and asserts `overlayHidden`.
- Already present: upstream's "X only hides the box" is the fork's per-tab `overlay_hidden` (`HostedSubtitleOverlay`), kept.
- Not applicable: README's Play-tester line (DualSub Replay's Play test).
- Instructions: `python3 tools/claude_instructions.py sync` (owner-approved) regenerated `.claude/rules/webview-playback.md` (also picking up the fork's 2026-12-04 Screen mode bullet from `tech-stack.md`), the `pr-handoff-release` skill and `docs/development/claude-instructions-map.json`; the `CLAUDE.md` PR digest needed no text change (`ack PR`).
- Tests: the fullscreen case in `SubtitlesStayClosedTest` now follows the fork contract (long press, X sets the per-tab `overlay_hidden`, the panel comes back after fullscreen, the bubble clears it); compiled, not run on a device.
- Android TV fixes (integrated after this sync, branch `integration_upstream_tv_native_player`): the native-player and hover-bar fixes ([spec](../specs/2026-12-05-tv-native-player-and-hover-overlay.md)) merged on top without code conflicts; the bar shows on mouse movement, a long press (touch) or the remote, hides 8 s after the last activity and at once on a background tap, and Replay/Next, the hidden-line dots and per-slot alignment are unchanged inside it. `LearningPlayerUiTest.learningOverlayHidesActionsUntilLongPressed` replaces the stale tap-to-show test.
- Hotspots next time: `LearningSubtitleOverlay` (fork bar, per-slot lines, upstream line buttons), `learningOverlayContent` / `listeningOverlayContent`, the overlay block in `LearningPlayerRoot`.

## Sync 2026-12-16

`main` `66349061` into `mydevelop` (merge base `77d6727f`, 119 upstream commits; merge left uncommitted). Spec: [2026-12-16-upstream-sync-119-commits.md](../specs/2026-12-16-upstream-sync-119-commits.md).

- Upstream refactors adopted, fork logic ported into them: `AppViewModel` is now a coordinator over `AppSettingsStore`, `BrowserTabController`, `SubtitleTranslationPipeline` and `WordLearningController`; the fork's per-tab `TabSettingsController`, `TranslationRefresher` / `RefreshSession`, `ThirdLineTranslation`, `TranslationDiagnostics`, `Translated` / `TranslationOrigin`, the ChatGPT path and the triple-slot state now live in or beside those classes (see the seam note in `fork-customizations.md`). `AppSettingsStore.loadInitialState` / `resetStateDefaults` carry the fork's fields (slots, order, RTL, sizes, alignment, `overlayHidden`, Subtitle 2 language, translation mode through `storedTranslationMode()`).
- Upstream UI taken: the Settings redesign (home and sub-pages, search, `AppIcons.kt` icon extensions, so no per-icon imports), `LearningOverlayLayer` with `playbackCursor`, drag range and fullscreen font scale, the drawer link bar, mailbox, holiday effects, Text on the video, FSRS, German help, crash reports. The fork's Google Translate hand-off and the Settings Languages accordions stay (`mydevelop` wins).
- Fork kept at the seams: Languages accordions and `expandForAnchor`, the tab-settings card on the Settings home, `PanelHeaderActions`, `OverlayHost` / `HostedSubtitleOverlay` / `CinemaSubtitleOverlay` (now takes the layer as a lambda with the panel height), Skip previous / next line buttons on the box, `AiTranslationConfig` (gained `buildPlain` so upstream's plain-text AI meanings use the selected provider), `FULLSCREEN_FONT_SCALE_PREFERENCE` (one definition, in `FullscreenOverlayControls.kt`).
- Docs: `AGENTS.md` and `docs/project/tech-stack.md` take upstream's restructured files; the fork-only sections (Fork maintenance, Branding, Merge conflict priorities, Fork architecture rules, Subtitle slot conventions; the fork's tech-stack bullets) are appended. `README.md` and `assistant-guide.md` keep the fork's text with upstream's new facts; `PRIVACY.md` merges both (Text on the video, crash reports, hourly switches).
- Chrome extension (FC-11): the fork's version was kept for the files that conflicted (`manifest.json`, `popup.*`, `guide.html`, `saved-words.js`, `content.css`, `content.js`, `data/vocabulary.js`, `test/vocabulary.test.js`). Ported afterwards (extension 2026-12-16): FSRS-5 practice (`reviewWord` in `data/vocabulary.js`, merged into the fork's vocabulary code with the fields kept through export, import and re-save), editable meanings and notes in the word card and the Saved words list, mouse selection of several words (`selectedTokens`), ☆ to save a whole sentence, the A/S/D line keys (`stepLine`) and blur-until-pointed-at (Settings → Learning). Not ported: the quick-settings sheet, the subtitle size sliders and `overlayLift` (the fork's per-slot sizes and overlay drag cover them); `data/text-size.js` stays without callers.
- Checked: `:app:assembleDebug` and the unit and androidTest sources compile. Not run: `formatCheck`, `complexityCheck`, `testDebugUnitTest`, `lintDebug`, `assembleDebugAndroidTest`, device and UI tests, the Python and Node tests; `tools/claude_instructions.py sync` is still to run (owner approval) because `AGENTS.md` changed.
- Hotspots next time: `AppSettingsStore` (fork fields), `SubtitleTranslationPipeline` (`runStoredTranslation`, `followGoogleTranslation`), `LearningOverlayLayer`, `SubtitleSettingsDialog` (`SettingsHomeBody`, `PageSectionSettings`), `AppViewModel` wrappers.
