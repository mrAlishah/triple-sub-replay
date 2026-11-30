# Subtitle 2: retry after a failure and kept translations

## Status

Implemented in worktree `feat_subtitle2_retry_known` (branch from `mydevelop` `bf9007fe`), not committed.
JVM unit tests ran (see Validation). No device check: the manual tests below are UNVERIFIED.

## Context

Upstream's own third line (`ThirdSubtitleLine.kt`, not taken by the fork) tries a failed request again after 10 s
or at the next seek, and keeps the lines it already translated while the video moves. The shared window loop
(`translatePlaybackWindowTracked`) has had both hooks (`retryAfterFailureMs`, `known`) since the 2026-11-30 sync,
but the fork's Subtitle 2 loop (`runThirdLanguageTracked`) did not use them: a failed request stopped the line
until the next "Retry translation" attempt, and a seek dropped every translated row outside the new window.

## Behavior

- A failed Subtitle 2 request (Google, AI, device) is tried again after `THIRD_LINE_RETRY_MS` (10 s) or at the next
  seek, whichever comes first; the Original and Subtitle 1 never wait for it and never learn of the error.
- Rows Subtitle 2 translated earlier in the same run come back when the window returns to them, with who wrote
  them (Google, device, AI, ChatGPT): nothing is asked again, and the source tag stays right.
- An AI line that arrives later still replaces a kept Google or device line (the upgrade pass runs after the
  window reads its rows).
- All modes use the one loop: Google, AI with Google, AI only, on this device only.

## Rules

- Subtitle 2 is translated from the Original, never from Subtitle 1 (unchanged).
- The kept rows live in one `KeptTranslations` made inside `ThirdLineTranslation.start`, so they last only for one
  translation run. A new video, Subtitle 2 language, tab, translation mode, service, model, effort or a reload
  starts a run, so nothing carries into another. The map is read and written only by that run's loop; a stale load
  is still dropped by `isCurrentLoad` when publishing.
- Blank lines are never kept.
- `known` carries `Translated` (text and origin) in `translatePlaybackWindowTracked`; `translatePlaybackWindow`
  keeps upstream's string-only form and adapts it.
- Cancelling the run ends the loop; a retry wait is a `withTimeoutOrNull`, so it cannot outlive its scope.
- Retries are not a request flood: AI requests still go through `AiKeyPacer`; a retry happens at most every 10 s
  for one row while the failure lasts, and a seek makes one immediately, as in upstream.

## Not changed

Subtitle 1's loop (`followGoogleTranslation`) keeps its own failure handling ("Retry translation").

## Validation

Passed (2026-11-30): `ThirdLineRetryTest` (4: retry after the wait, no retry without the hook, kept rows keep their
origin and are not asked again after a seek away and back, `KeptTranslations` rules), `TranslationFailureTest` (12),
`TranslationSourceTest`.
Request safety (reviewed 2026-11-30): a retry does not ask the AI more often than before. The row's retry only calls the same
paths as any row: the AI window allows one request in flight, the translator rests the AI 30 s after a failure, and `AiKeyPacer`
paces each key. `AiRequestBudgetTest` has a scenario with the AI failing for five virtual minutes while Subtitle 2 retries every
10 s (stays within 10 requests per key per minute), and `ThirdLineRetryTest` checks that cancelling the run ends a retry wait with
no request after it. Google and the device translator have no per-request budget; they were already retried by the playing row.
Not run: full suite, instrumented and device tests.

Manual (owner): turn the network off with Subtitle 2 on and Google as the engine, wait 10 s, turn it on, expect the
line to fill without a seek; seek far and back, expect no flicker and no new Google requests for kept rows;
AI with Google first: expect Google lines kept, then AI lines replacing them.
