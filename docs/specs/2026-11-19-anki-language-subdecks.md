# AnkiDroid deck organization: Single deck or Subdecks

## Status

Implemented in worktree `feat_anki_deck_organization` (branch from `mydevelop` `bf9007fe`, not committed). It reuses the
2026-11-19 work of `feat_anki_subdecks` (commit `d15029b6`, a switch, never merged), re-applied on the current
`mydevelop`, and changes the switch into the two-option selector the owner asked for on 2026-11-30. The old worktree is
untouched. JVM unit tests ran (see Validation). No device, emulator or real AnkiDroid check: the manual acceptance tests
below are UNVERIFIED.

## Context

The fork sends every AnkiDroid card to the one `TripleSub Replay` deck (owner decision 2026-11-18, which
left `ankiDeckName` in place for a later feature). Learners with several languages or Practice decks asked
for separate decks without losing the default.

## Behavior

Settings → Flashcards & Anki → **AnkiDroid deck organization**, two chips (owner request 2026-11-30, superseding the
2026-11-18 decision to take no subdecks): **Single deck** (default) and **Subdecks**. The choice is the boolean
`anki_subdecks` (Subdecks = on), so the 2026-11-19 key, backup scope and reset keep working and no migration is needed.
Shown only when Send to is AnkiDroid; AnkiConnect keeps its one chosen deck.

- Single deck: unchanged. New cards go to `TripleSub Replay`.
- Subdecks: parent `TripleSub Replay`; each new card goes to `TripleSub Replay::<Practice deck>` when the word has
  a Practice deck, else `TripleSub Replay::<language in English>` (`German`, `Spanish`, ...), by `ankiDeckName`.

## Rules

- Nothing already in Anki is renamed, moved or migrated, in either direction. Changing the choice
  only changes where the next cards go.
- Note type `TripleSub Replay v5`, its fields, tags, media, Subtitle 1/2, meanings, notes and source title
  are untouched; only the deck id given to `moveToDeck` differs (test `subdecksChangeOnlyTheDeckNotTheNoteTypeOrTheFields`).
- Duplicates: a word is sent once by its id (`ankidroid_sent_v2`), whatever the mode. A deck is looked up
  ignoring case (Anki deck names are case-insensitive) before one is made, and looked up once per send.
- Names: `::` and quotes are removed, whitespace collapsed; a name that is empty after that falls back to the
  language, then to the parent deck. The parent is always passed explicitly as `TRIPLE_DECK_NAME`; the upstream
  default parent is `DualSub Replay` and would put cards in the old deck.
- The setting is `backup(B)` in `SETTING_SPECS` (kept in a full backup, not in a shared setup: it describes the
  person's own Anki collection) and is reset with the other Study settings (`STUDY_SETTING_KEYS`).
- If AnkiDroid refuses a subdeck, the send stops with the existing deck problem; earlier cards stay sent.

## Review of upstream `ankiDeckName`

Reused as is (sanitizing, Practice deck over language, English language name). Changes: the sender, not the
function, owns the parent; deck lookup became case-insensitive. Not changed: language names come from the
platform's ICU data (`Locale.getDisplayName`), so a rare name could differ between Android versions
(for example Filipino/Tagalog) and a later send would then start a new sibling subdeck.

## Migration risks

1. Two places for one language. Cards sent before the switch stay in `TripleSub Replay`; later ones go to
   `TripleSub Replay::German`. Anki still reviews the parent with its subdecks, so study is unaffected; the
   learner can drag old cards in AnkiDroid's browser.
2. Re-sending (`again`) a word after toggling creates a second note in the other deck (the existing "send
   again" behavior; nothing is deduplicated across decks).
3. A deck the learner renamed or deleted in Anki is recreated under the exact name on the next send.
   Renaming `TripleSub Replay` itself makes the sender make a new one (existing behavior).
4. A subdeck name that equals an existing deck, ignoring case, reuses that deck.
5. ICU language-name drift (above). A Practice deck renamed in the app starts a new subdeck.
6. The note type's default deck (set only when the type is first created) is the first word's deck; cards are
   always moved explicitly, so it does not matter.
7. Not verified against a real AnkiDroid: that `decks.insert` of `Parent::Child` creates the parent, and that
   the provider reports the new deck's id the same way for subdecks as for the top deck.

## Validation (2026-11-19)

Passed: `AnkiDroidSenderTest` (28, five new: off keeps one deck; on routes by Practice deck/language with the
`TripleSub Replay` parent; existing subdeck found ignoring case and no duplicate on toggling; fields and note type
identical in both modes; a refused subdeck stops with `DECK_FAILED`), `AnkiDroidNotesTest`, `SubtitleWordHighlightTest`
(reset keys), `StudyPlaybackTest`, `BackupSharingTest`, `AppLanguageTest`, `AiActionsTest`, `BackupRulesTest`,
`formatCheck`, `complexityCheck`, `lintDebug` (9 locales have both strings).

Also passed (2026-11-19): the full `testDebugUnitTest` suite and `assembleDebug`.

Not run: device and Python suites (not requested), any Compose screenshot,
the Light theme check of the new row.

Deviations: the AI assistant cannot change this setting (not added; scope). `AGENTS.md` still says the fork has no
subdecks; it is upstream-owned and CI-checked against `.claude/rules/*`, so it is left for the owner to update
with `python3 tools/claude_instructions.py sync`.

## Manual AnkiDroid acceptance tests (UNVERIFIED, run on a phone with a real AnkiDroid)

Use a throwaway profile or back up the collection first. Words: one German, one Spanish, one German saved to a
Practice deck called `Anime N3`.

1. Fresh install, switch OFF (default). Send all three. Expect: a single `TripleSub Replay` deck with 3 cards;
   no subdecks.
2. Switch ON. Send three new words (same languages and deck). Expect: `TripleSub Replay::German`, `::Spanish`,
   `::Anime N3` with one card each; the 3 cards from test 1 still in `TripleSub Replay`.
3. Study the parent deck. Expect: cards from the parent and all subdecks appear.
4. Existing deck: create `triplesub replay::german` by hand (other case). Send a German word. Expect: it lands
   in that deck; no second German deck.
5. Duplicates: send the same words again. Expect: skipped, no new notes. Switch OFF, send again: still skipped.
6. Card content in a subdeck card: Subtitle 1/2, meanings, notes, source title, tags, Source links, and the
   `TripleSub Replay v5` note type are the same as in test 1; word, sentence and meaning audio play; the picture
   shows; a sentence sent before its line ended gets its clip later and stays in its subdeck.
7. Delete `TripleSub Replay::Spanish` in AnkiDroid, send a new Spanish word. Expect: the subdeck is recreated.
8. A Practice deck named `A::B "C"`: Expect `TripleSub Replay::A B C`.
9. Send with AnkiConnect selected: no setting row; the chosen deck is used.
10. Backup and Restore: switch ON, make a full backup, Reset all settings (switch OFF), restore. Expect ON.
    Share setup: the switch is not included. Reset all settings: back to OFF.
11. Pick the switch through Settings search ("subdecks"): it opens Flashcards & Anki on the row.
12. Upgrade: install over an existing OFF install with old cards. Expect no deck or card changes until a send
    with the switch on.
