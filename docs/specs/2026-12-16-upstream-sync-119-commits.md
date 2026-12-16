# Upstream sync: `main` 66349061 into `mydevelop`

Owner request 2026-12-16 (integration prompt). Record: [Sync 2026-12-16](../development/upstream-sync-history.md#sync-2026-12-16).

## Acceptance criteria

- No conflict markers; `:app:assembleDebug` and the test sources compile.
- Every fork customization FC-01 to FC-11 keeps its behavior; `mydevelop` wins for the Google Translate hand-off and the Settings Languages accordions.
- Upstream features and fixes that do not overlap a fork feature are kept.
- The merge is left uncommitted for the owner.

## Plan

Adopt upstream's controller split, Settings redesign and overlay layer; port the fork's seams into them; keep the fork's extension files where they conflicted; update `AGENTS.md`, `tech-stack.md`, the integration docs and `myCHANGELOG.md`.

## Validation

- Passed: `./gradlew :app:assembleDebug`, `:app:compileDebugUnitTestKotlin`, `:app:compileDebugAndroidTestKotlin`, `node --check` on extension scripts.
- Not run (owner tests manually): `formatCheck`, `complexityCheck`, `testDebugUnitTest`, `lintDebug`, `assembleDebugAndroidTest`, device and UI tests, Python and Node tests.
- Unverified: live behavior on a phone and TV; Chrome extension after the merge. The instruction generator was removed afterwards ([lean agent context](2026-12-16-lean-agent-context.md)).

## Deviations and open decisions

- Extension follow-up (owner asked for a port): FSRS practice, editable meanings and notes, mouse word selection, ☆ sentence save, A/S/D keys and blur were ported into the fork's files; the quick-settings sheet, size sliders and overlay lift were not (the fork's slot sizes and overlay drag cover them). Checked: `node --check` on every extension script and `node --test` (131 passed). Not checked: any behavior in Chrome on a live YouTube page.
- `PRIVACY.md` still says TripleSub Replay shows no project messages in the mailbox while `FORK_MAILBOX_MESSAGES` allows every upstream message; check which is intended.
