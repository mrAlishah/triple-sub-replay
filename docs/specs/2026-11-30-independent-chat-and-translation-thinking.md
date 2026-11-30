# Independent Chat thinking and Subtitle translation thinking

## Status

Implemented in worktree `feat_ai_independent_thinking` (branch from `mydevelop` `bf9007fe`), not committed. JVM unit
tests ran and the UI tests compile (see Validation). No device or real AI request: the manual tests below are UNVERIFIED.

## Context

Until now one level per service, Settings → AI Connection → Thinking, drove both the chat and subtitle translation
(`aiTranslationSavedEffort(thinkings[provider], …)` made the chat level win), and changing it reloaded the playing video.
The owner decided on 2026-11-02 and 2026-11-13 that this per-service level covers translation. Owner request 2026-11-30
supersedes that: the two levels are independent.

## Behavior

- **Chat thinking**: Settings → AI Connection → (service) → **Chat thinking**: Auto, Low, Medium, High. Chat only. Changing it
  never changes the subtitles, their cache or reloads the video. The assistant's own "thinking" setting is the chat's.
- **Subtitle translation thinking**: Settings → Captions & translation → Translation AI Service → **Subtitle translation
  thinking**. One level per service, saved per tab like the model (`ai_translation_effort_<id>`; Default profile copies it).
  Subtitle 1 and Subtitle 2 use the same level.
- Only the levels the model takes are listed (`aiEffortOptions`: Gemini 2.5 and 3 have their own names, OpenAI and OpenRouter
  Low to High, Claude the levels its model list reports; other services Automatic only). A saved level the model does not
  take stays saved and shows "isn't available on this model, so Automatic is used".
- **High, Extra high and Max** show a warning (slow subtitles, much more of the AI allowance), also on each menu item.
- **ChatGPT Subscription** is Automatic only: the row is shown disabled, no reasoning parameter is sent.
- Changing the translation level translates the playing video again (it is part of the cache identity:
  `aiTranslationScope(provider, model, effort)` adds `@<level>`; Automatic keeps the old scope, so nothing is lost).
- The assistant has no tool for the translation level (`AiSetting` has none; `AiTranslationThinkingKeysTest`).

## Migration (existing users)

Once, on the first start of this version (`AiTranslationChoices.freezeEfforts`, marker `ai_translation_efforts_frozen`),
called by `AppViewModel` after the open tab's profile is applied: for each service whose chat Thinking was set, the level
translation used (the chat level) is written to the global `ai_translation_effort_frozen_<id>`. Anywhere a tab level was
already stored for that service, it is set to the same value, so what translated before still translates: the open tab's
preferences and, through `TabSettingsStore.replaceWhereSet`, the Default profile and every saved tab that is not open.
`effort(id)` is the tab's own level, else the frozen one, else Automatic, so tabs and the Default that never picked keep the
frozen level, and a later pick in one tab changes only that tab. A service with no chat level set stays as it was (its own
saved level, else Automatic). A profile without a stored level is never given one: it keeps following the frozen level.

Backups: the per-service chat level (`ai_thinking_<id>`) was never part of a backup, and a backed-up translation level is
restored as saved, so restoring a backup made before this version replaces nothing and loses nothing; the phone's frozen
levels stay as they are. A backup made by this version carries the frozen levels (BACKUP scope) and no marker (NEVER).

## Rules

- `thinkingFor(provider)` is the chat's only; `aiAssistantEffort` and the controller read it; `AiTranslationConfig` never does.
- Frozen levels are global (not in `TAB_SETTING_KEYS`, so a tab swap cannot drop them), included in "Reset all settings"
  and in backups (BACKUP, `FORK_SETTING_SPECS`); the marker is NEVER and never reset.
- A refused level is dropped for the run and remembered (`AiRefusedSettings`), as before; the saved choice stays.
- `AI_PROMPT_VERSION` is not changed.

## Validation

Passed (2026-11-30): `AiTranslationConfigTest` (30; six new: chat level no longer moves translation or reloads, the freeze
and its independence, its own level reloads and changes the scope, ChatGPT Automatic only), `AiConnectionStateTest` (7),
`TabSettingsTest` (29; two new: the frozen level reaches the Default and every saved tab that held an older one, and nothing is written when none did), `AiTranslationThinkingKeysTest` (4: frozen keys global, reset, backup scopes, no assistant tool), `AiTranslationChoiceTest`
(17), `AiTranslationAccessTest` (20), `BackupSharingTest`, `TabSettingsTest`, `SettingsSearchTest`, `AiActionsTest`.
Compiled, not run: `AiTranslationSettingsUiTest` (two new tests for the row).
Not run: the full suite here, instrumented and device tests, any real AI request.

Manual (owner): AI Connection shows "Chat thinking" and changing it leaves the video alone; Captions & translation shows the
new row with only the model's levels; High shows the warning; ChatGPT Subscription shows it disabled; an upgraded install
with chat level High keeps High for subtitles, then changing Chat thinking leaves subtitles at High; per-tab: pick Low in
one tab, another keeps its level; Reset all settings returns to Automatic.
