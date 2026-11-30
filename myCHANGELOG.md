# TripleSub Replay — Fork Changelog

All notable changes made in this fork. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Upstream releases are tracked in `CHANGELOG.md`; fork entries live only here.

**Version history:** [Release guides](docs/releases/README.md) · [Fork APK releases](https://github.com/mrAlishah/triple-sub-replay/releases). **Unreleased** is for changes not yet in a published APK. Published entries are based on verified GitHub Releases. Previously unversioned technical notes are retained in a historical appendix; they span multiple releases and should not all be assigned to v2.8.12.

## [Unreleased]

### Added

- **Fullscreen quick controls.** In fullscreen, three small buttons appear at the top right when a mouse enters that corner or a finger touches it, and fade away about 2.5 seconds later: a larger and a smaller arrow that change the fullscreen subtitle size by 5 points a click (its own size, separate from the normal one, kept per tab; until you press one it stays the same as before), and a gear that opens the language settings without leaving fullscreen ([spec](docs/specs/2026-11-30-fullscreen-overlay-quick-controls.md)).
- **Re-translate with AI survives a timeout.** A manual refresh whose request timed out is asked again as two halves (once, never more), keeps the old text until a reply is whole, does not rest the AI for a timeout it recovered from, and reports how many sentences were replaced when it still fails ([spec](docs/specs/2026-11-30-re-translate-timeout-halves.md)).
- **Subtitle 2 tries again and keeps its lines.** A failed Subtitle 2 request is retried after 10 seconds or at the next seek, and lines it already translated stay (with their Google, AI or device source) when you seek away and back, so they are not asked for again ([spec](docs/specs/2026-11-30-subtitle2-retry-and-kept-translations.md)).
- **AnkiDroid deck organization.** Settings → Flashcards & Anki has a new choice for AnkiDroid: **Single deck** (default, everything in `TripleSub Replay`) or **Subdecks** (`TripleSub Replay::German`, or the Practice deck's name). It applies to every send, keeps the `TripleSub Replay v5` note type and its fields, and never renames or moves cards already in Anki ([spec](docs/specs/2026-11-19-anki-language-subdecks.md)).
- **Chat thinking and Subtitle translation thinking are separate.** Settings → AI Connection → **Chat thinking** now changes the chat only (it no longer reloads or changes the subtitles), and Settings → Captions & translation → **Subtitle translation thinking** sets the level for Subtitle 1 and Subtitle 2, per service and per tab. Only the levels the model takes are offered, High and above show a warning, and ChatGPT Subscription stays Automatic. Everyone keeps the level their subtitles used before the update ([spec](docs/specs/2026-11-30-independent-chat-and-translation-thinking.md)).
- **Upstream sync (2026-11-30).** Adopted upstream's Beta settings (Bilibili; the TV layout now sits there), Listening practice, slow replay, tap bar buttons with Add to Anki, Translate again with AI, the Meaning and Fill the gap card fronts, song lyrics and saved transcripts, Show while playing, the logo gradient on the playing line, and Traditional Chinese as its own language (Subtitle 2 too). Kept the fork's Subtitle 2 slot, per-service AI Thinking, Google Translate hand-off, play-or-pause Play button and `TripleSub Replay v5` cards. Not tested on a device.
- **Subtitle 1 and Subtitle 2 in Whole transcript export.** Export now has two boxes, "Include Subtitle 1 (language)" (on) and "Include Subtitle 2 (language)" (off), for both SRT and Text files: Original first, then the chosen subtitles, one combined file. Subtitle 2 is translated for the whole video straight from the Original with the same service, pacing and fallbacks as the playing Subtitle 2; if it is off or repeats another line, its box is disabled and says why. A file with lines a chosen subtitle could not translate now says so instead of "saved"; a stopped, changed-video or failed export says its file may be incomplete (it is never deleted); and a note warns that AI translation of a long video can use the selected service's quota or credits, and that in Google-first mode one file can mix Google and AI lines ([spec](docs/specs/2026-11-19-srt-export-subtitle-2.md)).

- **Upstream sync (2026-11-18).** Adopted upstream's word-card action bar (Save to Practice, Ask AI, Anki, More), the whole line's meanings asked at once (and Prepare meanings ahead, off by default), English IPA and the tap bar's reading, read-aloud card backs with a "Sentence from the video" label, Practice speaker buttons and picture, the Sleep timer in Settings → Playback, Whole transcript (off by default), the AI transcript and free synced lyrics for songs, the Custom repeat count, a card link that opens the app at its line, the Anki card moved into its deck, and CI retry of failed device tests. The fork keeps its Subtitle 2 meanings on the word card and in Practice, Send to with the Subtitle 2 sentence and saved notes, selectable words in Practice, the ChatGPT/keyed translation choice for the new meaning requests, and Google Translate. The word card keeps its own Online example box (it starts from the new Video example setting). AnkiDroid cards still go to the TripleSub Replay deck; per-language subdecks are left for a later feature. Upstream's separate AI thinking for translation is not added: the per-service Thinking under AI Connection stays shared by chat and translation. Nothing was tested on a device.

- **Upstream sync (2026-11-15).** Adopted upstream's German review fixes (the word's role inside Grammar), closed subtitles that stay closed, the sentence sound after a long pause, the AI request budget (refused settings retry on the key's next turn) and the new drawer logo. Kept the fork README and the fork's ChatGPT Subscription and AI connection rules.

- **Quality checks pass again.** `formatCheck` now finds `python3`, `python` or `py -3` (and says so clearly if none exists), the Default-tab settings editor is split into smaller parts (no change in what it shows or saves), and formatting findings in fork files are fixed. See `docs/specs/2026-11-12-quality-gates-green.md`.
- **Subtitle 2 uses the selected Translation AI Service.** Gemini API and the other keyed services now translate Subtitle 2 too (before, only ChatGPT Subscription did), straight from the Original, with the same mode rules (Google only, AI with Google, AI only, on-device). Subtitle 2's language picker also shows a Recent group of its own (kept separately from Subtitle 1's, saved in backups). Not tested on a device or with real AI services yet. See `docs/specs/2026-11-12-subtitle2-ai-service-and-recent-languages.md`.
- **Upstream sync (2026-11-12).** Adopted upstream's backup and shared setups, settings groups with current values and Search entries, Flashcards section, Hide while playing in the quick language popup, Dictation play mode, AI subtitles for videos without captions, Meaning in this sentence (AI), card sound, picture and card front, smaller and retried app updates. Cards for Anki now use the new note type `TripleSub Replay v5` (v4 plus word and sentence sound); older cards are untouched. The fork keeps its three subtitle slots instead of upstream's third line.

- **Upstream sync (2026-11-07).** Adopted upstream's line-loop button on the playing line, Search settings with Often changed, the video picture and channel in the media notification, and the merged Reading and Default view section. Languages and Reading (with Default view) are now upstream's single-open sections; Settings → Languages keeps the fork's independent Original / Subtitle 1 / Subtitle 2 accordions, and Search settings opens the slot's accordion before scrolling to its language button; upstream's third-line setting, AI-translation model and thinking rows stay out. The Per-tab settings card stays at the top of the page, and the Loop button setting stays global.

- **Per-tab settings.** Each YouTube tab now keeps its own subtitle languages, Subtitle 2 switch, translation mode (Google, AI with Google, AI only, on-device), Translation AI Service with its model and thinking, text size, per-subtitle size, alignment and RTL, subtitle order, caption format and visibility, subtitle colors and highlight, panel and subtitle-button positions, landscape split, playback speed and word-learning options, and restores them when you switch tabs and after a restart. Settings → Current tab | Default for new tabs: the Default is copied into each new tab at creation and never changes existing tabs or the playing video; "Reset this tab to the default" replaces only the open tab, and "Use the settings of this tab as the default" copies the open tab (positions, play modes, AI model included) into the Default. Accounts, API keys, the ChatGPT sign-in, the Chat AI Service, saved words, Practice, Anki, the app language and theme stay global. Existing users keep what they had: on the first start the Default and every tab begin with the current settings. Tab ids are never reused, even after a tab is closed or the saved tab list cannot be read. A Settings screen closes when the open tab changes, and the assistant's waiting cards and Undo buttons are dropped, so nothing can write to the wrong tab. Not tested on a device yet. See `docs/specs/2026-11-02-per-tab-settings-profiles.md`.

### Changed

- **Backup file names say TripleSub.** The settings backup is saved as `TripleSub-Backup-<date>.json` and the Practice backup as `TripleSub-Practice.json` (was `DualSub-…`). The backup format value inside the file is unchanged, so old backups still restore.

- **Smaller Codex instruction context.** Codex uses a generated core and reads the existing area rules when needed; the shared drift check detects stale instructions.

- **Smaller Claude Code context.** Claude Code now loads a short `CLAUDE.md` core (memory files 7.2k tokens in total, measured with `/context`) instead of all of `AGENTS.md` (21.9k in total before). The area rules in `.claude/rules/` and the PR and release skill load on demand and are generated from `AGENTS.md`, and a CI test fails when they drift. `AGENTS.md` and the app are unchanged.

### Fixed

- **Android TV drawer navigation.** With the menu open, the remote's arrows, OK and Back now belong to the menu even over a playing video (before, the video's line keys could take them first), and focus can no longer leave the menu for TV home or the page behind it. Not tested on a real TV yet.
- **Search settings on Android TV.** On a TV, Search settings is now a button: moving over it with the remote no longer opens the keyboard, and OK or a click opens a search box of its own (Back closes the keyboard, then the box). It no longer bounces the remote between Search and Per-tab Settings. Search settings now comes first on the settings page, above Per-tab Settings, on every device. New switch Settings → Android TV (beta) → Show Search Settings on TV (on by default; Reset all settings turns it on). Not tested on a real TV yet.
- **Android TV remote navigation.** The menu (hamburger) button now shows in the TV layout, also over TV home, and opens the drawer with OK or a mouse click; the remote enters the drawer, walks all of it, and Back closes it with focus back on the button. ▲/▼ now leave every text field (including Search settings) and every slider (including Font Size and Portrait Panel Position), falling back to the next or previous control when the spatial move finds none; ◀/▶ still change sliders. Focus rings were added to section headers, switches and the update row. Not tested on a real TV yet.

## [v2.8.12] - 2026-10-31

Published fork APK building on **v2.8.5**, with upstream base **DualSub Replay v1.8.12**. This release includes compatible upstream improvements alongside the TripleSub Replay customizations.

### Added

- **ChatGPT Subscription integration.** Optional browser-based ChatGPT sign-in enables eligible accounts to use their plan for streamed AI Assistant chat and subtitle translation without an OpenAI API key. Chat and translation share the authenticated connection and respect account eligibility, usage limits, and cancellation. Google Chrome is recommended as the default Android browser for reliable sign-in redirects.
- **Centralized AI Connection.** Configure OAuth and API-key providers, models, and thinking levels in one place; select independent **Chat AI Service** and **Translation AI Service** assignments, with model suggestions and manual model IDs.
- **Re-translate with AI.** Request fresh translations for Subtitle 1, Subtitle 2, or both, across the current sentence, playback window, whole video, or an individual subtitle segment. The per-card dropdown is separate from the word-selection popup; failures preserve existing valid translations.
- **Translation and chat source diagnostics.** Optional labels show the actual translation/provider source, cache status, AI model and recent request information, including AI Assistant response-source debugging.
- **Source-aware vocabulary and Practice.** Save and edit video **Source Title**, filter saved words and due-word reviews by source, and include source information in supported Anki notes, JSON backups, and TSV exports while accepting legacy data.
- **Android TV support (beta).** TV launcher entry, remote-focused navigation and controls for videos, subtitles, Practice and Settings.
- **Improved problem reporting.** More accessible report actions, including email, alongside clearer update/security information.

### Changed

- **Subtitle card playback.** A segment's **Play** button owns seek-and-play; tapping card background or text does not replay. A separate small triangle opens a per-segment AI refresh menu.
- **Subtitle and Settings interface.** Refined language selection dialogs, clearer close controls, remembered Settings position, peek/video-preview interactions, subtitle text-size and slider behavior, editable video titles, and compact subtitle-panel header spacing.
- **Fork identity and GitHub links.** User-facing naming and the AI Assistant identify **TripleSub Replay**; navigation distinguishes fork source/releases from **DualSub Replay (Original)** while retaining the original project's credits, copyright, and licenses.
- **Low-divergence integration.** Isolated fork-owned settings, third-line translation, AI UI, refresh session, and Practice helpers for easier future upstream merges, while incorporating compatible upstream changes.
- **Documentation.** Added the dedicated README, illustrated guides, historical release pages, and a six-scene animated feature tour, marked as illustrative rather than a real screen recording.

### Fixed

- **Translation mode survives restart.** AI translation and AI-only choices remain saved; temporary Google/on-device fallback does not reset the selected mode.
- **Translation retries and refresh.** Better AI failure feedback, cached-result bypass for explicit forced refreshes, request handling and preservation of previous valid text on failure.
- **Subtitle accuracy.** Improved Japanese/Chinese auto-caption merging across speech pauses and removal of repeated original text in generated AI translations.
- **Fork update source.** The built-in updater checks **TripleSub Replay** releases and the `TripleSub-Replay.apk` asset, rather than the original project's APK. Update reminders and Google Translate retry/backoff behavior were improved.

[Published v2.8.12 release](https://github.com/mrAlishah/triple-sub-replay/releases/tag/v2.8.12) · [Changes since v2.8.5](https://github.com/mrAlishah/triple-sub-replay/compare/v2.8.5...v2.8.12)

## [v2.8.5] - 2026-10-29

### Added

- **AI subtitle translation modes.** The published APK offers Google, AI best quality, AI only and on-device choices, with AI progress, batching and cache optimizations.
- **Offline German part-of-speech highlighting.** Context-aware grammatical colors on Original German subtitles.

### Fixed

- **Translation reliability.** Sentence merging, punctuation, alignment, unwanted HTML and fallback handling were improved.

[User-facing guide](docs/releases/v2.8.5.md) · [Published release](https://github.com/mrAlishah/triple-sub-replay/releases/tag/v2.8.5)

## [v2.8.2] - 2026-10-28

### Added

- **Open in Google Translate.** Selected subtitle and Practice text can be shared to the installed Google Translate app.

### Changed

- **Subtitle settings.** Collapsible Original/Subtitle 1/Subtitle 2 panels and Whole sentence as the initial caption format.

[User-facing guide](docs/releases/v2.8.2.md) · [Published release](https://github.com/mrAlishah/triple-sub-replay/releases/tag/v2.8.2)

## [v2.8.0] - 2026-10-27

### Added

- **YouTube tabs.** Up to 10 video tabs and optional multi-account WebView profiles where supported.
- **Extended AnkiDroid integration.** TripleSub Replay v3 note fields, preserving older note data.

### Changed

- **Advanced triple subtitles.** Updated three-slot controls, size, alignment, ordering, RTL, fullscreen and floating panel behavior.

[User-facing guide](docs/releases/v2.8.0.md) · [Published release](https://github.com/mrAlishah/triple-sub-replay/releases/tag/v2.8.0)

## [v2.7.14] - 2026-10-26

### Added

- **First public TripleSub Replay APK.** Triple subtitle slots, multilingual word learning, Practice, AnkiDroid support, Persian RTL and import/export.

[User-facing guide](docs/releases/v2.7.14.md) · [Published release](https://github.com/mrAlishah/triple-sub-replay/releases/tag/v2.7.14)

> **Historical reference, not current Unreleased changes.** These notes were previously collected without release assignments. They span multiple versions through v2.8.12 and preserve implementation details, tests, and older Anki field mappings. For a specific APK, rely on its versioned section and linked release.

## Historical fork implementation notes (previously unversioned)

### Added

- **Low-divergence fork architecture (refactor, no behavior change).** The third-line (Subtitle 2) translation loop also moved to fork-owned `ui/ThirdLineTranslation.kt` (`AppViewModel` keeps one property and one call). The six triple-subtitle slot setters of `AppViewModel` now live in fork-owned `ui/TripleSlotSettings.kt`; `AppViewModel` keeps its public methods and delegates. New `docs/development/fork-customizations.md` (what the fork adds and must keep) and `docs/development/upstream-integration.md` (how to decide in future syncs); spec `docs/specs/2026-10-30-low-divergence-fork-architecture.md`. Stage 4: the ChatGPT parts of the AI settings (state card, model settings, summaries) moved to fork-owned `ui/AiChatGptSettings.kt`; `AiAssistantSettings.kt` diff against `main` +299 to +187. Stage 5: audit only; registry hotspot metrics corrected, no code change. Stage 6: the Chat AI Service block moved to `AiChatServiceSettings` in `ui/AiChatGptSettings.kt`; `AiAssistantSettings.kt` +187 to +155. Stage 7: DualSubApp audited; the fork-only `PanelHeaderActions` moved to `ui/RetranslateUi.kt`; `DualSubApp.kt` +114/-102 to +86/-103. Stage 8: `AiSubtitleTranslator.kt` audited and kept as is; `AiRunTrace` moved to fork-owned `assistant/AiRunTrace.kt` (`AiAssistantController.kt` +172 to +134). Stage 9: the further-language meaning helpers of Practice/Vocabulary moved to fork-owned `ui/PracticeMeanings.kt` (`SavedWordsScreen.kt` +163 to +86); no data or storage change. Stage 10: "Re-translate with AI" run state (install, end, texts, start, estimate) moved to fork-owned `ui/RefreshSession.kt`; `AppViewModel.kt` +370 to +297. Stage 11: verification only (1,394 JVM tests pass, lint 0 errors, build passes; complexityCheck fails on two functions, formatCheck could not run); data contract table added.

- **Open in Google Translate from the selection popup.** A button next to Pronounce shares the selected word, phrase or line to the installed Google Translate app (`ACTION_SEND`, `text/plain`, aimed at that app only). It never opens a web page; a toast says when the app is missing or cannot take the text. The app picks its own languages, because sharing text carries none. In Practice, the saved word, example sentence, translations and review meanings can be selected the same way, with Copy, Pronounce and Google Translate. See `docs/specs/2026-10-28-open-in-google-translate.md`.
- **Send to AnkiDroid from Practice.** The saved-word details in Practice (Vocabulary view, and a review after Reveal) have a Send to AnkiDroid button above Back and Delete. It sends the saved word through the same AnkiDroid send as the word card, with every saved meaning, the notes and the online example, so the note has the same nine `TripleSub Replay v2` fields. Meaning, notes or other edits still pending are saved first, never dropped or sent stale. The button shows progress, ignores taps while sending, and ends as "Sent to AnkiDroid" or shows the failed step in red.
- **Desc: your own notes on a saved word.** Vocabulary and Practice (after Reveal) have a multiline `Desc` field for grammar notes, usage and extra examples in any script, with Save notes, an unsaved-changes hint, and auto-save on Back and on a review rating. Notes are stored with the word (older words start empty), kept when the word is saved again or its meanings or review change, searchable, and carried by backups and the Anki TSV export (trailing `desc` column; older files still import and never erase saved notes). Send to Anki copies them into the `Desc` field once; Anki and Practice are not synced afterwards. See `docs/specs/2026-10-26-anki-third-meaning-and-online-example.md`.
- **Tap words on the third line.** With Word learning and Tap to learn on, the third subtitle line works like the others: select a word or phrase, hear it, translate it (into the learning language), and save it as a word of the third language. No Persian dictionary or analyzer is added; part-of-speech colors do not apply to the third line.
- **Triple subtitles.** The Subtitle languages dialog now has three slots, Original, Second and Third, each with a checkbox and a language list; checked slots show on the video and in the panel in that order. The Third slot is off by default and defaults to Persian, which is laid out right-to-left. Its line is translated from the video's own captions and a failure of it never hides the other lines. See `docs/specs/2026-10-25-triple-subtitles.md`.
- **See which AI really answered.** Settings in the chat's gear: Show AI response source (debug), off by default. Under each answer one line names the provider that actually ran the request and how it was authorized (ChatGPT Subscription · OAuth, Google Gemini API · API key, …); tapping it lists the API, the model asked for and the model the server named, the status (completed, failed, cancelled, incomplete), whether a fallback happened and, for ChatGPT, that the plan-usage permission was checked before sending. A failed or stopped question shows its real status and never a success label; the source is stored with each message and holds no key or token.
- **Chat with your ChatGPT plan.** Choosing ChatGPT Subscription as the Chat AI Service lets the AI assistant answer through the signed-in ChatGPT plan (OpenAI's official plan-usage Responses route): no API key, the reply streams into the chat, follow-ups keep their context, and the app's actions are offered when OpenAI accepts them. It shares the sign-in, refresh and usage-limit state with subtitle translation, never falls back to a keyed service, and shows the account's real state (not connected, not eligible, limit reached) instead of a generic error.
- **One place for every AI connection.** Settings → AI Assistant now holds all API keys and the ChatGPT Subscription sign-in. The AI service row chooses which service's Connection and Model and Thinking are shown; a new Chat AI Service row chooses the service chat uses, and Captions & translation has its own Translation AI Service row. Each service keeps its own model and thinking level. An Available models list sits above the Model box, which stays the only saved model and can hold any id.

### Fixed

- **AI translation and AI only now stay selected after the app restarts.** The two AI choices were saved but never read at start-up, so every start fell back to Google Translate. All three saved values of the translation mode are restored now; a Google or on-device fallback after an AI failure is only shown and never changes the saved mode.
- **Send to AnkiDroid says which step failed and no longer fakes success.** Sending now checks the `TripleSub Replay` deck, then the `TripleSub Replay v2` note type, then each note. A missing deck or note type is created and listed again to confirm; an existing one is reused; a note type of the same name with other fields stops the send instead of making a duplicate. A word is marked sent only after AnkiDroid returns the new note's id. AnkiDroid ignores the deck for a single insert, so each card is moved into the deck, and one it will not move is reported ("added, but left in another deck"). Each failure has its own message in all 8 languages, naming only the kind of error. Sent words are tracked per note type, so words sent before to the older `DualSub Replay` type can be sent to the new one. See `docs/specs/2026-10-26-anki-third-meaning-and-online-example.md`.
- **Send to Anki from the word card keeps every meaning.** The word card's Send button used to build the note from the tapped word alone, so the third-language meaning, the third sentence translation and the online example were lost. It now sends what the card shows (and waits while a meaning is still loading). Words go to a new `TripleSub Replay v2` note type with the fields `Word`, `Meaning 1` (second language), `Meaning 2` (third language), `Reading`, `Sentence`, `Translation` (the second then the third line's sentence, one per line, no language labels, right-to-left-safe), `Desc`, `Source` and `Online Example` (a link to the saved clip with its start and end, only when the checkbox is on and the clip is valid). The card back hides empty `Meaning 2`, `Desc` and `Online Example`. The older `DualSub Replay` note type, its notes and review history are never changed; AnkiConnect Android, which cannot create note types, keeps filling an existing six-field `DualSub Replay`. The first send creates the new note type in AnkiDroid. See `docs/specs/2026-10-26-anki-third-meaning-and-online-example.md`.

### Changed

- **Fork documentation and release guides.** Replaced the upstream-oriented README with a TripleSub Replay landing page, a task-based user guide, and release-note-backed version pages, retaining upstream credits and compatibility links. The README now displays a six-scene animated illustrated feature tour, clearly labeled as conceptual rather than actual app footage.
- **Captions & translation no longer duplicates AI settings.** The AI model, Reasoning effort, sign-in, refresh, disconnect and key controls moved to Settings → AI Assistant; Captions & translation keeps the Translation AI Service row, a one-line status with Manage AI connection, and Test translation. Existing choices are kept: the translation service is frozen from what translated before, a model or effort saved for translation keeps working until that service's Model box or Thinking level is edited, and no ChatGPT Subscription choice ever becomes a keyed service.
- **Subtitle languages in collapsible panels; Caption format defaults to Whole sentence.** In the Subtitle languages popup and the Languages card of Settings, Original Subtitle, Subtitle 1 and Subtitle 2 each sit in their own panel headed `Role · Language` (Auto when unresolved); all panels, and every card on the Settings page including Languages, start closed, and opening is presentation only. With no saved Caption format the app now uses Whole sentence; a saved choice is kept, and Reset all settings restores Whole sentence.
- **Word meanings in every subtitle language.** Tapping a word now shows a separately labeled meaning for each subtitle language that is on (for example English and Persian for a German word), each loaded, retried and edited on its own and laid out right-to-left when needed. Saving keeps every meaning under its language code; Vocabulary and Practice show them (Practice after the answer is revealed), search covers them, and the saved-word view edits each one. Backups keep them, the Anki TSV export gets a trailing `meanings` column (older files still import), and the Anki Meaning field lists each extra language as its own labeled block. Clearing a language's text in the word card and saving removes that saved meaning, and a lookup that takes over 20 s counts as failed so Save is never blocked. Existing saved words, their ids and review schedules are unchanged. See `docs/specs/2026-10-25-triple-subtitles.md` (Revision 2).
- **Exports carry the third line.** The Anki note's Translation field (AnkiDroid and AnkiConnect) lists each saved sentence translation after the second line, one right-to-left-safe block each; the note type and its fields are unchanged. The Anki TSV export gets a trailing `sentenceTranslations` column (`fa: text` per line) that import reads by name, so older files still import.
- **Persian words stay whole.** A zero-width non-joiner between two letters no longer splits a word in tap-to-learn (for example "می‌خواهم"). Saved Persian words with Arabic or Persian spellings of yeh and kaf, or with vowel marks, count as the same word.
- **Saved words keep the third line.** Saving a word while the third subtitle is shown also stores that line's real translation of the sentence under its language code (for example Persian). Pending or failed translations and the word's own two languages are never stored. Saving the same word again keeps its review schedule and earlier translations and adds new languages. Practice and the saved-word view show the extra translations after the answer is revealed; backups include them and older backups still import.
- **RTL checkbox per subtitle slot.** Each slot in the Subtitle languages dialog has an RTL checkbox that shows that line right-to-left (flush right). Only the Third slot is on by default, for Persian; unchecked slots keep upstream's automatic direction.
- **Default second language.** The translation language now defaults to English instead of Vietnamese.
- **Debug build identity.** The debug app is called "Triple Sub Replay" and installs as `com.kienhoang.dualsubreplay.triple`, beside the original app, and is never offered upstream updates.
