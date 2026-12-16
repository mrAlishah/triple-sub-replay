# Lean agent context: one source per rule

Owner request 2026-12-16. Replaces [2026-11-15-claude-context-optimization](archive/2026-11-15-claude-context-optimization.md).

## Status

Implemented, uncommitted, for owner review. Release intent: `release:skip` (no app source changes).

## Problem

After the 2026-12-16 sync, upstream's slimmer `AGENTS.md` (2,058 words) was smaller than the fork's generated Claude core (`CLAUDE.md`, 2,160 words) and Codex core (`AGENTS.override.md`, 2,226 words). The same rules were also copied into ten path-scoped `.claude/rules/*`, the `pr-handoff-release` skill, `tech-stack.md` and the fork docs. The generator (`tools/claude_instructions.py`) no longer passed its check, no CI workflow ran it, and the merge had dropped the Personal SoT block from `AGENTS.md`.

## Decisions

- `AGENTS.md` is the only startup file for every agent: upstream's sections unchanged (Personal SoT `coding_agent_bootstrap_structure`), the Personal SoT block restored, and one fork section with a task routing table and must-never-break digests (including the old core's "never approve your own PR" and the migration/background part of Default settings, which upstream's shorter text dropped).
- `CLAUDE.md` is exactly `@AGENTS.md` (Personal SoT `claude_agents_delegation` default). Claude Code loads imports at launch.
- `AGENTS.override.md` is removed: Codex reads it instead of `AGENTS.md` in the same directory and has no import syntax, so any pointer there would hide `AGENTS.md` from startup.
- `start_language` is a client-adapter setting (`system/presentation/start_language.md`); repository files must not fix it. Codex already sets it in `~/.codex/AGENTS.md`; Claude's place is `~/.claude/CLAUDE.md` (owner's choice).
- The `pr-handoff-release` skill stays as a short entry point (its description is what lets Claude invoke it automatically) and links to `docs/agents/pr-and-testing-guide.md` and the other canonical files. Its stale `release:patch/minor/major` and `Release-Version` triggers are gone (those labels now do nothing).
- `.claude/rules/*` are removed: `AGENTS.md` is always loaded and routes by task, and path-scoped rules load only on built-in Read/Write/Edit or a Bash read, never through Serena.
- `tools/claude_instructions.py`, its test and its map are removed: nothing else used them.

## Canonical owners

| Rule category | Owner |
| --- | --- |
| Repository-wide rules, guardrails, invariants, routing | `AGENTS.md` |
| Fork features, contracts, branding, technical details | `docs/development/fork-customizations.md` |
| Upstream merge procedure, conflict priorities, seams, data contracts | `docs/development/upstream-integration.md` |
| Past syncs (history only) | `docs/development/upstream-sync-history.md` |
| Upstream architecture by area | `docs/project/tech-stack.md`, `docs/project/areas/*.md` |
| PR, CI, tests, UI conventions | `docs/agents/*.md` |
| Feature behavior and evidence | `docs/specs/*.md` (archive: history only) |

## Validation

- Measured with `git` and a script (no tokenizer installed; tokens are estimates at 4 characters per token):

| | Before (HEAD) | After |
| --- | --- | --- |
| Claude startup files | `CLAUDE.md` + 1 skill description | `CLAUDE.md` → `AGENTS.md` + 1 skill description |
| Claude startup words + skill description (est. tokens) | 2,160 + 48 (~3,970) | 1,548 + 41 (~3,470) |
| Codex startup files | `AGENTS.override.md` (shadows `AGENTS.md`) | `AGENTS.md` |
| Codex startup words (est. tokens) | 2,226 (~4,120) | 1,547 (~3,470) |
| Normative lines (≥ 60 chars) in 2+ agent files | 397 | 1 (upstream's area-file boilerplate) |

- Relative links and anchors in every edited file: 0 broken. No references to the removed tooling outside dated specs and history.
- Doc claims checked against code: three-state `ScreenMode` with the TV top-bar button skipping Fullscreen (`DualSubApp.kt`, commit `040088fe`), `FULLSCREEN_CONTROLS_HIDE_MS = 8_000L`, the TV cursor rule in `TvPageScripts.kt`, the mailbox allowing every upstream message (`ForkMailboxPolicy.kt`), the FSRS fields in `SavedWord.kt` (data-contract rows corrected), `tripleNoteFields`, the per-card Online example box. Every file named in the fork docs exists.
- Not run: Gradle, Python tests, device tests (owner instruction). Claude and Codex discovery are taken from their docs (code.claude.com memory and skills pages; Codex AGENTS.md guide, read as a summary), not tested in a live session.
