# Fork customization registry (TripleSub Replay)

The authoritative list of what this fork adds to DualSub Replay and what must survive an upstream sync. Read it before any upstream integration (rules: [upstream-integration.md](upstream-integration.md)). Paths are under `app/src/main/java/com/kienhoang/dualsubreplay/` unless they start with `app/`. Baseline measured 2026-10-30 against local `main` (merge base `6bf6510`); statuses mean "present in code", never "tested on a device" (the owner tests on a device).

Ownership: **Fork** = file exists only here. **Shared** = upstream file with fork edits (churn is lines changed against `main`). Refresh the numbers with `git diff --numstat main HEAD -- app/src/main`.

## FC-01 Triple subtitles (three slots)

- Ownership: Fork, with Shared integration. Status: Implemented.
- Whole transcript export (2026-11-19, [spec](../specs/2026-11-19-srt-export-subtitle-2.md)): `ui/TranscriptTracks.kt` is fork-owned (a `TranscriptTrack` per translation line, the export options and outcome); the upstream-owned `WholeTranscript.kt`, `TranscriptExporter.kt` and `WholeTranscriptSheet.kt` only take Subtitle 1 and Subtitle 2 through it, and `ThirdLineTranslation.start` hands out Subtitle 2's engine through `onTrack`. Keep those hooks when syncing upstream.
- Purpose: Original, Subtitle 1 and Subtitle 2 as independent slots with their own language, visibility, RTL, alignment, size and order.
- Fullscreen quick controls (2026-11-30, [spec](../specs/2026-11-30-fullscreen-overlay-quick-controls.md)): `ui/FullscreenOverlayControls.kt` is fork-owned (the hidden-until-needed bar, the 5-point step math, the pointer watcher that never consumes events); the only edits in upstream-owned files are in `LearningPlayerRoot.kt` (the fullscreen box takes `fullscreen_font_scale` instead of `state.fontScale`, and the bar is drawn last in `fullscreenLearningOverlay`). The gear is the existing `requestSubtitleSettings` path to `QuickLanguageSettingsDialog`. Absent `fullscreen_font_scale` means "same as `font_scale`"; the key is per tab, in `TRIPLE_SETTING_KEYS` and `FORK_SETTING_SPECS`.
- Overlay visibility (2026-12-02, [spec](../specs/2026-12-02-android-overlay-visibility.md)): per-tab `overlay_hidden` (`OVERLAY_HIDDEN_PREFERENCE`, `ui/MovableSubtitleFab.kt`); `AppViewModel.setOverlayHidden` and `reopenSubtitles`; the box's ✕ and the CC bubble condition in `LearningPlayerRoot.kt` are the only edits in upstream-owned files. `subtitlesClosedByUser` (panel closed) is unchanged. Invariants: hiding never touches the panel, the slots, the store or translation.
- Independent font sizes (2026-12-02, [spec](../specs/2026-12-02-android-independent-font-sizes.md)): `font_scale_<id>` stays the box on the video; new tab-owned `font_scale_panel_<id>` is the transcript panel (`SubtitleSlotLayout.kt`, `TripleSlotSettings.kt`, `SubtitleCard.kt` reads `panelFontScales`). A panel without a saved value follows the box until the box first changes (`panelScalesToFreeze`). Invariants: no startup migration; fullscreen scale replaces only the text size.
- Split Screen Cinema (2026-12-02, [spec](../specs/2026-12-02-tv-split-screen-cinema.md)): `ui/CinemaLayout.kt` is fork-owned (setting, activation rule, reversible page script, settings chips). Edits in upstream-owned files are single lines: `CinemaPageScript` next to `TvPageScripts` and Back in `YouTubeBrowserScreen.kt`, the top-bar button and the published flag in `DualSubApp.kt`, one `ScreenLayoutSetting()` call in `SubtitleSettingsDialog.kt`, the key in `TabSettings.kt`, `TripleSubtitles.kt`, `SettingsSearch.kt` and `ForkSettingSpecs.kt`. Invariants: one WebView and one player, never reloaded; the script touches only YouTube `/watch` and the player box (`#player-container-id` around `#movie_player` on the touch site), never the native controls inside it; fullscreen stays separate; Standard is the default.
- Screen mode button and overlay interaction (2026-12-04, [spec](../specs/2026-12-04-tv-overlay-interaction-refinements.md)): fork-owned code only in `ui/CinemaLayout.kt` (three-state `ScreenMode`, derived from `youtubeFullscreenActive` and the saved layout, never stored; `webFullscreenArmScript` plus one real tap for the page's own fullscreen), `ui/FullscreenOverlayControls.kt` (hover/long-press bar with the 8 s timer, `watchOverlayPresses` that never shares with siblings, `hideOverlayBarsOnPressElsewhere`), the TV pointer rule in `ui/TvPageScripts.kt` (2026-12-05, [spec](../specs/2026-12-05-tv-native-player-and-hover-overlay.md)), `ui/TvOverlayFocus.kt` (`FullscreenRemoteKeys` on the fullscreen dialog window) and `ui/HostedSubtitleOverlay.kt` (`pauseThenOpen`). Upstream-owned edits: `LearningPlayerRoot.kt` (root observer, fullscreen key hook and press layer, the box's `combinedClickable`, Back hides the bar), one argument in `DualSubApp.kt`. Gesture ownership: subtitle line presses belong to the line, drag to the box, mouse movement and a long press on the background to the bar, a click on the background hides it; nothing on the box may share presses or hover with the video.
- Box buttons and sizing (2026-12-05 sync): upstream's Replay/Next pass through `OverlayHost.lineButtons` (`ui/HostedSubtitleOverlay.kt`) to every surface; the box is content-sized while each slot keeps its alignment; Listening practice dots show Subtitle 2 by `showThird()`.
- Play button and flat lines (2026-12-03 sync): the row's Play/Pause button stays the classic circle (`ReplayButton` in `ui/SubtitleCard.kt`, no gradient, the card body is not clickable); upstream's Flat subtitle lines only restyle the card border and fill. Listen first's replay shows every slot that is not Never; Subtitle 2 follows Subtitle 1 and stays shown when Subtitle 1 is Never.
- Fork files: `ui/TripleSubtitles.kt`, `ui/SubtitleSlotLayout.kt`, `ui/TripleSlotSettings.kt` (the slot setters, since 2026-10-30), `ui/ThirdLineTranslation.kt` (the Subtitle 2 translation loop and `noteAiFallback`, since 2026-10-30), `ui/TranslationSourceTag.kt`, `res/values*/strings_subtitle_roles.xml`.
- Integration files (Shared): `ui/AppViewModel.kt` (state fields `tripleSubtitlesEnabled`, `thirdLanguage`, `thirdLines`, `slotRtl`, `subtitleOrder`, `slotFontScale`, `slotAlignment`; property `thirdLineTranslation` and its one call `thirdLineTranslation.start(...)` in the load; delegating setters), `ui/DualSubApp.kt`, `ui/LearningPlayerRoot.kt`, `ui/SubtitleCard.kt`, `ui/SubtitleSettingsDialog.kt`, `ui/SubtitleColors.kt`, `ui/CaptionPresentation.kt`, `ui/PlaybackTranslation.kt`, `ui/PhraseSelection.kt`.
- Upstream dependency: caption selection state, the display `SubtitleStore`, the playback clock, `TranslationOrigin`, `Translated`.
- Invariants: slot identity (`stableId`) is separate from visual order; settings stay keyed by slot; hidden slots keep their place; the third line is translated from the Original, never from Subtitle 1; alignment follows direction unless set; exactly one WebView.
- Persistence: preferences `triple_subtitles_enabled`, third language, `subtitle_order`, `font_scale_<id>`, `subtitle_alignment_<id>`, per-slot RTL. Reset all settings must clear them (`TRIPLE_SETTING_KEYS`).
- Conflict sensitivity: high (`AppViewModel`, `DualSubApp`, `SubtitleCard`, `SubtitleSettingsDialog`).
- Update guidance: take upstream changes to captions, clock and cards; keep the three-slot contract; adapt only the call into fork code. Subtitle language UI (Settings → Languages accordions) follows the fork rule in `AGENTS.md`.
- Tests: `app/src/androidTest/.../ui/SubtitleSlotLayoutUiTest.kt` and the triple unit tests under `app/src/test`.

## FC-02 Central AI Connection

- Ownership: Fork, with Shared integration. Status: Implemented.
- Purpose: one place for API keys, ChatGPT sign-in, model list and thinking level, kept per service.
- Fork files: `assistant/AiConnection.kt`, `ui/AiConnectionPanel.kt`, `ui/AiModelPicker.kt`, `res/values*/strings_ai_connection.xml`.
- Integration files (Shared): `ui/AiAssistantSettings.kt` (+155 after Stage 6; fork-only ChatGPT and Chat AI Service parts live in `ui/AiChatGptSettings.kt`), `assistant/AiSettings.kt`, `assistant/AiAssistantController.kt`, `assistant/AiProvider.kt`.
- Invariants: models and Chat thinking are per service (`thinkingFor(provider)`, chat only since 2026-11-30); the AI service row only chooses what is shown; keys stay encrypted and out of backups.
- Persistence: `models`, `thinkings`, per-service key preferences (`ai_assistant_keys`).
- Conflict sensitivity: high (`AiAssistantSettings.kt`, `AiSettings.kt`).
- Update guidance: when upstream changes `thinking` or `modelFor`, keep the per-service accessors; upstream helpers that read `settings.thinking` must read `thinkingFor(settings.provider)` (done for `aiAssistantEffort`).
- Tests: `app/src/test/.../assistant/AiConnectionStateTest.kt`, `app/src/androidTest/.../ui/AiConnectionPanelUiTest.kt`.

## FC-03 ChatGPT Subscription (OAuth, translation and chat)

- Ownership: Fork (almost fully). Status: Implemented; live sign-in unverified on a device when it landed.
- Purpose: translate and chat with the user's own ChatGPT plan, without a key.
- Fork files: `chatgpt/ChatGptOAuth.kt`, `ChatGptSession.kt`, `ChatGptSignIn.kt`, `ChatGptLoopback.kt`, `ChatGptHttpApi.kt`, `ChatGptResponses.kt`, `ChatGptChatBackend.kt`, `ChatGptTranslationModel.kt`, `ChatGptSubscription.kt`; `assistant/AiChatGptWire.kt`, `assistant/AiResponseSource.kt`; `ui/ChatGptSubscriptionSettings.kt`, `ui/AiResponseSourceUi.kt`.
- Integration files (Shared): `assistant/AiAssistantController.kt` (+172; `attachChatGpt`, `requestChatGpt`, run trace), `assistant/AiChatClient.kt`, `ui/AiAssistantChatParts.kt`.
- Invariants: no ChatGPT website, cookies or undocumented endpoints; never fall back from it to a keyed service; the wire format reaches only `ChatGptChatTransport`; every answer is stamped with who really ran it; tokens sealed and excluded from backups.
- Persistence: `chatgpt_subscription` preferences.
- Conflict sensitivity: medium (only the controller seam).
- Update guidance: take upstream chat-loop fixes inside `answer()`/`request()`; keep the transport router separation.
- Tests: `app/src/test/.../chatgpt/ChatGptChatTest.kt`, `ChatGptHttpApiTest.kt`, `ChatGptOAuthTest.kt`; `assistant/AiChatGptWireTest.kt`, `AiResponseSourceTest.kt`; `app/src/androidTest/.../ui/AiChatGptChatUiTest.kt`.

## FC-04 Translation and Chat AI service assignment

- Ownership: Fork, Shared at the translator. Status: Implemented.
- Purpose: Translation AI Service (`ai_translation_provider`) and Chat AI Service (`provider` / `chatGptService`) are independent.
- Fork files: `assistant/AiTranslationChoice.kt`, `ui/AiTranslationConfig.kt`, `ui/AiTranslationSettings.kt`, `ui/TranslationChoice.kt`, `res/values*/strings_ai_translation.xml`.
- Integration files (Shared): `assistant/AiTranslationAccess.kt`, `translation/AiSubtitleTranslator.kt` (+205), `ui/AiWindowTranslation.kt`.
- Invariants: the translation row is frozen from what translated before (`AiTranslationChoices.accessId`); saved models and efforts under `ai_translation_model_<id>` / `ai_translation_effort_<id>` are never deleted; effort goes through `aiEffortWire`; Automatic keeps the old cache scope. Subtitle translation thinking (2026-11-30) is the per-service, per-tab `ai_translation_effort_<id>` and never follows the chat's Thinking: the chat level that translation used before is frozen once into the global `ai_translation_effort_frozen_<id>` (the level a tab has until it picks its own; Reset all settings clears it; marker `ai_translation_efforts_frozen`).
- Conflict sensitivity: medium-high.
- Update guidance: upstream effort rules (for example `openAiNoThinkingEffort`) belong in `aiTranslationEffort` in `AiTranslationChoice.kt`, not in `AiTranslationAccess.kt`.
- Tests: `app/src/test/.../assistant/AiTranslationChoiceTest.kt`, `AiTranslationAccessTest.kt`; `app/src/androidTest/.../ui/AiTranslationSettingsUiTest.kt`.

## FC-05 Translation modes, fallback, cache and re-translate

- Ownership: Shared. Status: Implemented.
- Purpose: Google, AI with Google first, AI only, on-device; Google first with AI upgrades; manual Re-translate.
- Fork files: `ui/AiUpgrades.kt`, `ui/TranslationRefresh.kt`, `ui/RetranslateUi.kt`, `translation/TranslationOrigin.kt`.
- Integration files (Shared): `ui/AppViewModel.kt` (`followGoogleTranslation`, `runStoredTranslation`, refresh), `ui/PlaybackTranslation.kt` (+134), `translation/TranslationEngine.kt`, `ui/OnlineTranslationNotice.kt`.
- Invariants: Google keeps what the AI leaves out; saved mode survives restart; provenance (`TranslationOrigin`) is kept per row.
- Subtitle 2 (`ThirdLineTranslation`) receives the same AI model as Subtitle 1, keyed or ChatGPT Subscription, never a filtered one ([spec](../specs/2026-11-12-subtitle2-ai-service-and-recent-languages.md)); its recent languages are `recent_third_languages`.
- Update guidance: semantic review of every upstream change to `AppViewModel` translation methods; upstream additions (such as `aiTranslationProblem`) must also reach the fork's third-line path if they apply.
- Tests: `app/src/androidTest/.../ui/RetranslateUiTest.kt`, `TranslationSourceUiTest.kt`.

## FC-06 Practice, saved words, Source Title and filtering

- Ownership: Shared + Fork. Status: Implemented.
- Purpose: source video title and id on saved words, editable title, filtering Practice and Due Words by source, personal notes.
- Word card (2026-11-18): the bar is upstream's `ui/WordCardActions.kt`; the fork keeps Subtitle 2 meanings (`ExtraMeanings` in `WordLearningSheet.kt`), the per-card Online example box, `wordToSend` (`ui/StudyTools.kt`) for Send to, and selectable Practice text.
- Fork files: `data/ManualVideoTitles.kt`, `data/SourceFilter.kt`, `ui/SourceFilterPicker.kt`, `ui/VideoTitleHeader.kt`, `ui/PersonalNotesEditor.kt`, `ui/PracticeSelectableText.kt`.
- Integration files (Shared): `data/SavedWord.kt`, `data/VocabularyRepository.kt`, `ui/SavedWordsScreen.kt` (+183), `ui/WordLearningSheet.kt`, `data/PracticeTransfer.kt`. Since 2026-11-18 the word card's bar is upstream's `ui/WordCardActions.kt`; the fork keeps `ExtraMeanings` in `WordLearningSheet.kt`, `wordToSend` in `ui/StudyTools.kt` and the Practice card's selectable text.
- Invariants: do not rename `SavedWord.meaning`/`meanings`/`personalNotes` or JSON backup keys; old backups still import; review history and scheduling unchanged.
- Persistence: saved-word JSON, `files/known-words/`, backups.
- Conflict sensitivity: medium-high (`SavedWordsScreen.kt`).
- Tests: `app/src/androidTest/.../data/PersonalNotesRepositoryTest.kt`, `PracticeSelectableTextUiTest.kt`.

## FC-07 Anki mapping and transfer

- Ownership: Shared + Fork. Status: Implemented.
- Purpose: note type `TripleSub Replay v5` (fields `Subtitle 1`, `Subtitle 2`, `Text`, `Source Title`, `Word audio`, `Sentence audio`; card sound, picture in `Source` and card front through `tripleCardTemplate`, since 2026-11-12), v4 and v3 kept as AnkiConnect fallbacks; TSV columns `subtitle1`, `subtitle1Language`, `subtitle2`, `text`, old headers still imported.
- Fork files: `data/AnkiTripleNote.kt`, `data/AnkiDroidProvisioning.kt`, `ui/PracticeSendToAnki.kt`.
- Integration files (Shared): `data/AnkiDroidNotes.kt` (+135), `data/AnkiConnectNotes.kt`, `data/PracticeTransfer.kt`, `data/AnkiCardLayout.kt` (upstream-owned; `MEANING_HTML` and `SOURCE_HTML` are `internal` for `tripleCardTemplate`). `AnkiDroidNotes.send` only delegates to `AnkiDroidSender` (media, card front and pending sentence audio go through it), and so do the card's meaning and translation sounds and the sentence label. AnkiDroid cards go to the one `TripleSub Replay` deck by default; Settings → Flashcards & Anki → AnkiDroid deck organization → Subdecks (owner decision 2026-11-30, superseding 2026-11-18) sends them to `TripleSub Replay::<Practice deck or language>` through `AnkiDroidSender` (`CardOptions.subdecks`, key `anki_subdecks`); nothing is renamed or moved. Upstream's Meaning and Fill the gap fronts reach v5 through `tripleCardTemplate` (2026-11-30); `MEANING_FRONT_HTML` is also `internal`.
- Invariants: never change an existing note type's field list; a field change needs a new note type name; export and import keep backward compatibility.
- Tests: `app/src/androidTest/.../ui/PracticeSendToAnkiUiTest.kt`.

## FC-08 Customized navigation and Settings

- Ownership: Shared. Status: Implemented.
- Integration files: `ui/SubtitleSettingsDialog.kt` (+227; Original, Subtitle 1, Subtitle 2 accordions are `mydevelop`-owned), `ui/DualSubApp.kt`, `ui/StudyTools.kt`, `ui/GoogleWaitSettings.kt`, `ui/GoogleTranslateLink.kt` (Google Translate hand-off is `mydevelop`-owned).
- Invariants: the merge priorities in `AGENTS.md` ("Merge conflict priorities") apply; the app theme and string-resource rules apply to every added UI.
- Since 2026-11-30 the TV layout and the fork's `tv_settings_search_visible` switch are in Settings → Beta (upstream moved the section); the fork keeps the TV menu focus handling in `ui/AppNavigation.kt`. Upstream's mailbox (2026-12-02 sync) adds the unread dot and its content description to that same menu button (`MailboxState`, `UnreadDot`); the button stays visible on TV (upstream hid it there), and the drawer footer shows upstream's Privacy policy link but not its "See the GitHub repo" label, which the fork's labeled fork/original links replace (`navigation_github_repository` dropped). The mailbox shows no upstream message to TripleSub users (`data/ForkMailboxPolicy.kt`, `FORK_MAILBOX_MESSAGES` is empty; upstream's only message is the DualSub Replay Play-test invitation), and the Privacy policy link opens this fork's `PRIVACY.md`. Report a problem and Report this answer go to this fork's GitHub issues only (`data/ForkSupport.kt` `SUPPORT_REPOSITORY`; owner decision 2026-12-02): upstream's `PROBLEM_REPORT_EMAIL`, its email helpers, buttons and strings are removed, so a sync keeps `problemIssueUrl` on `SUPPORT_REPOSITORY` and does not bring an email path back (`PRIVACY_POLICY_URL`) for both builds, not upstream's.

## FC-09 Per-tab settings profiles

- Ownership: Fork, Shared at several small seams. Status: Implemented (Stage 1 and Stage 2); device verification pending.
- Purpose: each tab keeps its own subtitle, translation and appearance settings; one Default profile seeds new tabs by copy. `dual_sub_preferences` stays the effective settings of the open tab, so no reader changes.
- Fork files: `ui/TabSettings.kt` (whitelist `TAB_SETTING_KEYS`, `TabSettingsStore`, `TabSettingsController`, `withTabSettings`, `ProfilePreferences`), `ui/TabSettingsEditor.kt`, `ui/TabPlaybackSpeed.kt`, `res/values*/strings_tab_settings.xml`, preferences file `tab_settings_profiles`, preference `browser_tab_id_floor`.
- Integration files (Shared): `ui/AppViewModel.kt` (bootstrap, listener, `showActiveTabWithSettings`, `changeTabs`), `ui/BrowserTabs.kt` (`next_tab_id`), `ui/SubtitleSettingsDialog.kt` (scope selector hook, close-on-tab-change; `TranslatorOptionRow`, `SubtitleColorSwatchRow`, `WordLearningSettings` are `internal`), `ui/LearningPlayerRoot.kt` (`LocalTabSettings`, assistant `openTabChanged`), `ui/DualSubApp.kt` (speed binder, landscape-split listener), `chatgpt/ChatGptSubscription.reloadChoice`, `ui/AiTranslationConfig.reloadChoice`, `assistant/AiAssistantController.openTabChanged`.
- Invariants: a new per-tab preference key is added only to `TAB_SETTING_KINDS`; profiles hold no secrets, no transcripts and no translated text; the write-through reads the current preferences and the current open tab (never a captured tab id); a tab switch saves the leaving tab, applies the entering one, then loads the video; tab ids only grow; keys, OAuth, Chat AI Service and the model catalog stay global.
- Conflict sensitivity: medium (the ViewModel seams are small and additive).
- Update guidance: upstream setters that write a whitelisted key keep working unchanged; a new upstream setting that should be per tab is one line in `TAB_SETTING_KINDS` plus its reader in `withTabSettings`.
- Tests: `app/src/test/.../ui/TabSettingsTest.kt`, `BrowserTabsTest.kt`.

## FC-10 Backup and sharing of fork settings

- Ownership: Fork, one Shared hook. Status: Implemented (2026-11-12 sync); JVM-checked by `BackupSharingTest`, device unverified.
- Purpose: every fork preference key has a scope and type for upstream's Backup & sharing (`SETTING_SPECS`): slots, per-slot size, alignment and RTL, Translation and Chat AI choices (backup only, never shared), per-tab and phone state (never).
- Fork files: `data/ForkSettingSpecs.kt` (`FORK_SETTING_SPECS`); the one hook is `+ FORK_SETTING_SPECS` at the end of `SETTING_SPECS` in `data/SettingsTransfer.kt`.
- Invariants: a new fork setting is added to `FORK_SETTING_SPECS`, not to upstream's map; anything that uses an API key or a session stays out of SHARE; `BackupSharingTest` fails for a key left out.

## FC-11 Chrome extension (`browser-extension/`)

Three subtitle slots with per-slot appearance, Settings pages with shared navigation, bundled Vazirmatn font and the TripleSub Replay name
(`data/slots.js`, `data/nav.js`, `ui/options.*`, `ui/nav.*`, `fonts/`). Preserve on upstream sync: storage keys, the `DualSub` namespace,
upstream credits, and `slotsForStorage` mirroring `target`; the `DualSub.androidWord` mapping and Android ids of saved words; the German ports (`data/german*.js`) and their Android golden fixtures (`test/fixtures/german`); the overlay and per-surface sizes (`data/overlay.js`, `slots.panelSize`). Spec: `docs/specs/2026-11-30-chrome-extension-triplesub.md`.

## Hotspots by remaining fork churn against `main` (Shared files)

Measured 2026-10-30 after Stage 4, working tree vs `main` (`git diff --numstat main`, insertions/deletions): `ui/AppViewModel.kt` +297/-92, `ui/AiAssistantSettings.kt` +155/-44, `ui/SubtitleSettingsDialog.kt` +160/-67, `ui/DualSubApp.kt` +86/-103, `translation/AiSubtitleTranslator.kt` +202/-3, `assistant/AiAssistantController.kt` +134/-31, `ui/SavedWordsScreen.kt` +86/-20. Earlier figures in this file and the spec were insertions plus deletions or pre-stage values.
## Seam: `ThirdLineTranslation` (Stage 2, 2026-10-30)

- Owner: fork (`ui/ThirdLineTranslation.kt`). `AppViewModel` owns the load lifecycle, `loadGeneration` and the translation scope; since the 2026-12-16 sync `SubtitleTranslationPipeline` (built by `AppViewModel` as `translations`) builds the class once (`thirdLineTranslation`) and calls `start(...)` once per translation run. The returned `Job` is cancelled with the run, as before.
- Inputs (9, all explicit): the UI state flow (read and publish), `isCurrentLoad`, `aiTranslator`, `translationDiagnostics`, `googleTranslator`, `playbackRequests`, and three ViewModel functions passed as lambdas: `aiFillTexts` (shared with the Google path), `translateOnDevice` (needs the device translator and the model-download notice), `currentGoogleWaitMs` (needs the network state).
- Invariants: Subtitle 2 is asked from the Original, never from Subtitle 1; AI only waits for the AI; Google first then the device; rows from a stale load are dropped by `isCurrentLoad`; `noteAiFallback` records only AI-only fallbacks.
- Shared code still calling fork code: `followGoogleTranslation` calls `translationDiagnostics.noteAiFallback(...)` for Subtitle 1.

## Seam: translation, tabs and settings after the controller split (2026-12-16)

- `AppViewModel` delegates to upstream's `AppSettingsStore`, `BrowserTabController`, `SubtitleTranslationPipeline` and `WordLearningController`. Fork state still has to be carried by them: per-tab settings (`BrowserTabController` takes `tabSettings`, `applyTabSettings`, `reloadActiveVideo`), Subtitle 2 and refresh (`SubtitleTranslationPipeline` owns `thirdLineTranslation`, `refresher`, `refreshSession`, `refreshSlots`), Anki deck and Subtitle 2 sentence (`WordLearningController.saveWord(..., deck)`), initial and reset state (`AppSettingsStore`).
- A new upstream setting that is part of a state must be added to both `loadInitialState` and `resetStateDefaults`, and the fork's per-tab keys (`TabSettings`) still decide whether it is tab-wide.
