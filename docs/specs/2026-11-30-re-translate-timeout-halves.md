# Re-translate with AI: timed-out requests are asked again as halves

## Status

Implemented in worktree `feat_ai_force_timeout_split` (branch from `mydevelop` `bf9007fe`), not committed.
JVM unit tests ran (see Validation). No device or real AI check: the manual tests below are UNVERIFIED.

## Context

Upstream (2026-11-17, lion737) made `AiSubtitleTranslator.translateNow` send a request that timed out before any
sentence arrived again at once with its first half (`halveOnTimeout`), instead of resting the AI for 30 s.
The fork's manual **Re-translate with AI** (`forceTranslate` / `forceNow`, which duplicates the ask, parse and commit
steps by design) did not: a timeout failed the whole refresh and rested the AI.

## Behavior

- `forceTranslate` asks each batch through `forceBatch`. A request for two or more sentences that fails with a
  timeout is asked again as its first half, then its second half. Each half is asked once and never split again:
  a batch costs at most three requests and there is no recursion.
- A timeout that is answered by halves does not put the AI to rest (as in `translateNow`); a failure of a half does.
- Only timeouts split (`isTimeout`: an `InterruptedIOException` in the error or its causes, also when the chat client
  wraps it). A refused key, a quota, a server error, an unreadable or empty reply and a single sentence are thrown
  at once, unchanged.
- Nothing is replaced until a reply is whole, as before: each half commits on its own, so a failed second half
  leaves the first half replaced and the second half's old translations in place. `onProgress` is called per
  committed half, so the progress count is exact.
- Partial success: when a refresh fails after some sentences were replaced, the diagnostics record
  "Re-translated · sentences: N" before "Re-translation failed · reason" (`TranslationRefresher`), and the line keeps
  its failure mark.

## Rules

- One request lock and the model's own pacing (`AiKeyPacer`, key rests, service limits) apply to every half; the
  locks are taken per request, so other requests may run between the halves.
- Cancellation ends the refresh at the next suspension point; `forcing` and `asking` are cleared in `finally` as before.
- No duplicated algorithm: the halving rule (`isTimeout`, half = `(size + 1) / 2`) is the one `translateNow` uses.

## Subtitle 2

Checked: Subtitle 2's playback window asks the AI through `AiWindowTranslation` and the shared
`AiSubtitleTranslator.translateNow`, so it already halves a timed-out request; nothing was duplicated for it. Its
manual Re-translate uses the same `forceTranslate`, so it gets this change too.

## Validation

Passed (2026-11-30): `ForceRefreshTimeoutTest` (6: halves replace every sentence and do not rest the AI; a wrapped
timeout splits; a second timeout is not split again and keeps old text; a failed second half keeps and reports the
first; a refused key is never taken for a timeout; a single sentence is not split), `ForceRetranslateTest` (20, one
new: partial failure diagnostics and cache), `AiSubtitleTranslatorTest` (32).
Not run: full suite, instrumented and device tests, real AI requests.

Manual (owner, needs your own AI key, so a paid request): Re-translate the whole video with a slow model or a
throttled network; expect most sentences replaced and, when it still fails, the "Re-translated · sentences" and
"failed" lines in the translation source details.
