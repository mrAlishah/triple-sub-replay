# Upstream sync: `main` 66349061 into `mydevelop`

Owner request 2026-12-16 (integration prompt). Record: [Sync 2026-12-16](../development/upstream-sync-history.md#sync-2026-12-16).

## Acceptance criteria

- No conflict markers; `:app:assembleDebug` and the test sources compile.
- Every fork customization FC-01 to FC-11 keeps its behavior; `mydevelop` wins for the Google Translate hand-off and the Settings Languages accordions.
- Upstream features and fixes that do not overlap a fork feature are kept.
- The merge is left uncommitted for the owner.

## Plan

Adopt upstream's controller split, Settings redesign and overlay layer; port the fork's seams into them; keep the fork's extension files where they conflicted; update `AGENTS.md`, `tech-stack.md`, the integration docs and `myCHANGELOG.md`.

## Unit-test fixes after the merge

Ten `testDebugUnitTest` failures, each traced to its cause (owner review 2026-12-16):

- Fork files used `androidx.compose.material3` buttons that upstream now takes from `ui/theme/MotionButtons.kt` (15 files, imports only).
- `DictionaryChooser.kt` (upstream's new dialog): its two text fields now carry `tvArrowsLeave()`, so remote arrows can leave them.
- Settings reset: `FULLSCREEN_FONT_SCALE_PREFERENCE` was listed by upstream and by the fork's `TRIPLE_SETTING_KEYS`; the fork's copy is removed.
- Translation mode restore: the three saved values load in `AppSettingsStore` now; `TranslationModePersistenceTest` pins them there and pins that `AppViewModel` saves through it.
- Gemini Flash-Lite: Automatic thinking sends nothing for it (it rejects "none"); explicit levels are unchanged. The rule lives in `aiTranslationEffort` (`AiTranslationChoice.kt`).
- An unreadable AI reply is asked once more with a stricter prompt (upstream), through the same pacer and rest. At most one more request per set of lines, and none while the AI rests after a failure (`AiTranslationBehaviorTest`).
- A NaN fullscreen text size falls back to the app default (1.2), as `normalizeFontScale` does everywhere.
- Remote messages: see FC-08; the test no longer rewrites upstream's file.
- Complexity (`complexityCheck`): `AiServiceMenu` (fork-owned) delegates its provider row to `AiProviderMenuItem`; the five findings in upstream-owned code are in `config/quality/detekt-baseline.xml`, as the owner chose.
- Azerbaijani: three fork strings were missing and three still said DualSub Replay.

## Validation

- Passed: `./gradlew :app:assembleDebug`, `:app:compileDebugUnitTestKotlin`, `:app:compileDebugAndroidTestKotlin`, `node --check` on extension scripts.
- Not run (owner tests manually): `formatCheck`, `complexityCheck`, `testDebugUnitTest`, `lintDebug`, `assembleDebugAndroidTest`, device and UI tests, Python and Node tests.
- Unverified: live behavior on a phone and TV; Chrome extension after the merge. The instruction generator was removed afterwards ([lean agent context](2026-12-16-lean-agent-context.md)).

## Deviations and open decisions

- Extension follow-up (owner asked for a port): FSRS practice, editable meanings and notes, mouse word selection, ☆ sentence save, A/S/D keys and blur were ported into the fork's files; the quick-settings sheet, size sliders and overlay lift were not (the fork's slot sizes and overlay drag cover them). Checked: `node --check` on every extension script and `node --test` (131 passed). Not checked: any behavior in Chrome on a live YouTube page.
- Resolved 2026-12-16: the hourly request for the signed messages file is off (`FORK_SIGNED_MESSAGES_REQUESTED`), and `PRIVACY.md` now describes the mailbox as it is. Still the owner's call: `FORK_MAILBOX_MESSAGES` shows upstream's `play_testers` invitation (owner decision 2026-12-02); set it empty to show none.
