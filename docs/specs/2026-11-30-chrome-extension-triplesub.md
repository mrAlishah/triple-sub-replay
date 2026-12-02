# Chrome extension: TripleSub Replay upgrade

## Status

Implemented in worktree `feat_chrome_extension_triplesub` (branch from `mydevelop` `d24b647b`), not committed. Automated Node tests
ran (see Validation). No real Chrome run: the browser acceptance list below is UNVERIFIED. Stage 5 (ChatGPT Subscription) is a
documented blocker, not code (see Stage 5).

## Context

The extension (`browser-extension/`, Manifest V3, plain JavaScript, no build step) shows one translation under the original. The
Android fork has three independent subtitle slots, per-slot appearance, Persian typography and a ChatGPT Subscription service. This
upgrade ports the first three and investigates the fourth, with the Android app as the reference for learner-facing behavior and the
extension's rules (`AGENTS.md` → Browser extension) kept: only `background.js` makes requests, text reaches the page through
`textContent`, `data/*.js` stay free of DOM and attach to `globalThis.DualSub`, saved words keep loading.

## Stage 1: three subtitle slots

- Slots **Original**, **Subtitle 1** (`second`), **Subtitle 2** (`third`), named by role as on Android. Settings object `slots` in
  `chrome.storage.sync` (module `data/slots.js`): per slot `visible`, `dir`, `align`, `size`, and `lang` for Subtitle 1 and 2; plus
  `order`. Original is visible, Subtitle 1 visible, **Subtitle 2 hidden and without a language by default**.
- **Migration**: no `slots` stored means the old shape: Subtitle 1's language is the stored `target` (or the browser's language, as
  before), everything else default. `target` is still written (mirrored from Subtitle 1's language) so an older copy and every reader of
  `target` keep working; storage keys are not renamed.
- **Translation**: each distinct language a visible slot needs is translated from the **Original**, never from another slot. Two slots
  with one language make one request; a slot whose language is the caption language makes none. Google, the AI, the AI cache
  (`aic:` keys carry the target language, so languages never share an entry), request pacing (10 a minute per key and model) and Google
  fallback are unchanged; each language is its own job.
- **Stale answers**: one job board (`jobBoard` in `data/slots.js`): a reset (new video, track or translator) invalidates every job; a new job
  for a language supersedes the older one; an answer for a language no slot needs any more is dropped.
- **One timeline**: all slots hang off the same line objects (`line.trs[lang]`), so sentence boundaries and times are shared. With AI
  sentence splitting the AI splits and translates for one language (Subtitle 1's, else Subtitle 2's); the other language is translated
  from the **final** sentences afterwards, so no track is ever made for lines that were replaced.
- **Words**: words in Subtitle 1 and 2 are clickable; the card is in that word's language and explains it in the caption language (the
  Android rule: a translation word is explained in the learning language, an original word in Subtitle 1's language).

## Stage 2: appearance

Per slot: **language, visibility, direction** (Auto, LTR, RTL), **alignment** (Auto, Left, Center, Right), **font size** (0.7 to 1.6,
default 1, the app's slot range) and **order** (move up and down). All are applied to the video overlay, the fullscreen overlay (the same
element inside the player) and the transcript panel, at once, with no new translation request. Auto keeps today's look. Stored in `slots`.

## Stage 3: Persian typography

- **Vazirmatn** (SIL Open Font License 1.1, v33.003, one variable woff2, 111 KB) is bundled in `browser-extension/fonts/` with its
  `OFL.txt`; it is listed in `THIRD_PARTY_NOTICES.md`. No font CDN and no request at run time.
- Setting **Persian font**: Vazirmatn (default), Tahoma (the visitor's own installed Tahoma; Vazirmatn when there is none; no Tahoma file
  is bundled), or System. Applied only to elements marked `lang="fa"` inside the extension's own UI (overlay, panel, word card, saved
  words, Practice), never to YouTube's content: the `@font-face` family is private (`DualSub Vazirmatn`) and the rules are scoped to
  `.dualsub-*` elements.
- Shaping and mixed text: `lang` and `dir` per line, `unicode-bidi: plaintext`, a taller line height for Persian, `font-kerning` and
  `text-rendering: optimizeLegibility`.

## Stage 4: navigation and settings pages

- New `ui/options.html` (the extension's full settings page, also `options_ui`): **Settings**, **Languages**, **Appearance**,
  **AI connection**. Sections are opened by the URL hash, so every destination has a link.
- Shared header `ui/nav.js` + `ui/nav.css` on the options, saved words and guide pages: Settings, Languages, Appearance, AI connection,
  Saved words, Practice, Guide & Help; the current page has `aria-current="page"`; keyboard focus rings, wraps on narrow screens.
- Routes are built with `chrome.runtime.getURL` from relative paths; no extension id appears anywhere.
- The toolbar popup stays compact: Subtitle 1 language, translator, and shortcuts to Languages, AI connection, Saved words, Guide. The key,
  service and model move to **AI connection**.
- A gear on the overlay and the panel opens **Languages**. The guide covers the new features and troubleshooting.

## Stage 5: ChatGPT Subscription (investigation)

Sources: OpenAI's Sign in with ChatGPT pages for open-source clients (`/siwc/token-sharing-open-source/*`) and Chrome's `identity` API.

**What OpenAI documents.** Authorization at `https://auth.openai.com/api/accounts/authorize` with PKCE (S256), `client_id=dynamic_agent_client`
registered implicitly in the first authorization (with `ext_agent_host_id`), scopes `openid profile email offline_access resource.invoke
chatgpt.tokens.use.direct`, `resource=https://api.openai.com/v1`; tokens at `https://auth.openai.com/api/accounts/oauth/token`; access
token 1 h, refresh token 30 days and rotating; inference only `POST https://api.openai.com/v1/responses` with `store:false`, `stream:true`,
no system-role items and a list of unsupported fields; errors such as `subscription_sharing_usage_limit_exceeded` (429). No client secret.

**The blocker.** The documented redirect is only an HTTP loopback: "Use an HTTP loopback callback on `127.0.0.1` from initial registration
onward", `http://127.0.0.1:<port>/auth/callback`, only the port may vary, never `localhost`. Nothing documents https redirects, custom
schemes or `chromiumapp.org`. `chrome.identity.launchWebAuthFlow` only finishes on `https://<extension-id>.chromiumapp.org/*`, and a
Manifest V3 extension cannot open a listening socket (no `chrome.sockets.tcpServer`; that was Chrome Apps only). Android's loopback
listener therefore cannot be copied. A registered client with another redirect needs OpenAI's "Request a client ID", currently for
selected commercial partners.

**Options, none implemented (approval needed for 2 to 4):**

1. **Wait or ask OpenAI** for a documented browser or extension redirect (a registered client with `https://<id>.chromiumapp.org/`). Secure
   and supported; depends on OpenAI.
2. **Catch the loopback redirect without a listener**: open the authorization URL in a tab with the documented loopback `redirect_uri` and read the
   `code` from the failed navigation (`webNavigation.onErrorOccurred`, needs the `webNavigation` permission and a host permission for
   `127.0.0.1`), then close the tab. It keeps the documented `redirect_uri`, but OpenAI does not document it for extensions, it adds a
   permission, and it cannot be tested without a real sign-in. A change of the permission surface: approval needed.
3. **Native messaging companion** (a tiny local helper that runs the loopback listener): supported by Chrome, secure, but a new app to install and
   maintain: an architecture change, approval needed.
4. **Keep API keys only** (today's four services) and say so in the guide.

If an option is approved, the inference side is plain: `background.js` calls `POST /v1/responses` (stream), tokens live only in
`chrome.storage.local` read by the service worker (never in content scripts, sync or backups), refresh runs in the service worker, 429 and
403 codes map to the messages above, and the provider shown is "ChatGPT Subscription". No cookie, `backend-api` or website automation, and no
fallback to a paid key. The AI connection page already lists ChatGPT Subscription as "needs approval: not available yet".

## Stage 6: branding

Name **TripleSub Replay** in the manifest (`name`, `short_name`, `action.default_title`), pages, panel, README and the guide. Technical
identifiers stay: the `DualSub` global, `dualsub-*` CSS classes, storage keys (`words`, `ai`, `target`, `translator`), the Anki deck `DualSub` and
tag, message types, the extension folder. Upstream credits and the MIT license text stay.

## Security and permissions

No new permission. `host_permissions` unchanged. `web_accessible_resources` gains only `fonts/Vazirmatn-wght.woff2` (for the content CSS) and
keeps the icon, for YouTube pages only. No remote code; the default extension CSP (`script-src 'self'; object-src 'self'`) is unchanged and
tested; all new page scripts are external files.

## Validation

- Automated: `cd browser-extension && node --test` (41 pass; slots, nav, manifest/permissions/CSP, AI cache/failure, saved-words compatibility) and `node --check` on every script.
- Browser (temporary Chrome profile, headless, unpacked extension, real YouTube page with an injected sample track, live Google translation): 27/27 checks passed: pages, navigation marking, Subtitle 2 persistence, Persian font, appearance applied at once, gear opens Languages, word card opens.
- Unverified: ChatGPT Subscription (not implemented, needs owner decision), AI providers with a real key (no paid requests were made), visual review of typography, fullscreen mode, Tahoma on a machine that has it.

## Acceptance fixes and Android parity (second pass, 2026-12-02)

Six work items after the owner's manual test; the Android app is untouched.

1. **Persian RTL.** Root cause: a slot set to Auto got no `dir` (it inherited the page's LTR), and `unicode-bidi: plaintext` on every word span made each word its own paragraph, so the word order never followed the direction. Fix: `dir` always set, `isolate` on the slot, plaintext only on blocks. Verified by measuring word positions in Chrome and by screenshot.
2. **German.** Ports of GermanConjugation, GermanLexicon, GermanFunctionWords, GermanSentence, GermanWordDetails, GermanWordRole, GermanGrammar and GermanRulePoints, the model use of GermanMorphology, and the English card wording. Equivalence evidence: Android's golden files (verbs 99.7%, reverse analysis 99.6%, nouns 95.6%; gates 97, 98 and 95%), its GermanMorphologyTest tags (equal to Apache OpenNLP's own) and GermanWordRoleTest (all assertions), its grammar corpora (development 93 sentences, 108 of 108, no false positive; held-out 2 to 4 reported, files byte-identical to Android's hashes).
3. **Overlay hide and restore.** `data/overlay.js`; the CC button; independent of the slot visibility and of the transcript panel.
4. **Overlay movement.** Normalized centre per mode, clamped, document-level pointer listeners, reset.
5. **Sizes.** `size` (overlay and fullscreen) and `panelSize` (list), migrated so existing users see no change.
6. **Vocabulary.** The Android contract through `DualSub.androidWord`, Android ids, `mergeResaved`, exact TSV, legacy names, `data/anki.js`.

Tests: `cd browser-extension && node --test` (117 pass); isolated-profile Chrome checks: Persian RTL 7, overlay 19, German 18, Anki end to end with a mock AnkiConnect 9, and the earlier smoke check 27.

Not equivalent to the Android app (see the final report): German help is English-only and has no known-word marking; the word's voice, sentence clip and picture are not made; only the default card front; no AnkiDroid subdecks; Bilibili ids are not read; real fullscreen dragging and Tahoma were not run in a browser here.

## Final acceptance refinements (third pass, 2026-12-02)

1. **Play/Pause as on Android.** Root cause: the whole row and the overlay replayed the line, and the row's ▶ was only decoration. Now only the button acts (`replayOrPause`); the icon follows the actual playback of the active line.
2. **Original-only coloring.** Root cause: translation words with an analysis took `--pos`. The class `dualsub-tagged` and its rule are gone; analysis stays for the cards.
3. **Source filter.** Already correct: `title` (= `sourceTitle`) was captured, merged on resave and exported in JSON, TSV and the Anki Source Title field. Missing: Android's source semantics in the picker (the old picker listed only words with a video id, by video id). Added Android's `SourceFilter` port, counts, same-title disambiguation, an Unknown group, a find box for many sources, and a title capture that drops "(3) " and a bare "YouTube".

Validation: `node --test` 124 pass; Chrome harnesses (isolated profile, mocked AnkiConnect): refinements 34, smoke 27, Persian RTL 7, overlay, German, Anki end to end (see the final report). A silent 20 s clip is loaded into the page's video element so that Play and Pause really run; real YouTube playback was not exercised.

## Editable source title (fourth pass, 2026-12-02)

The owner approved the Play/Pause buttons as they are (a request to restyle their icons was withdrawn): no Play/Pause code changed in this pass.

**Android reference.** `ManualVideoTitles` (typed titles by video id, kept apart from the words), `setVideoTitle` (normalize; blank or invalid id refused; store; `retitleVideo` gives every word of the video the title in one write, changing only `sourceTitle`), the start-up re-apply, `titleOf` (typed title wins over the page's), and `SourceTitleEditor` (field, a Save button that appears once the text differs). Android has its editor in the Saved words source picker; the owner asked for the same editor in the transcript panel header, which is where Chrome has it.

**Implemented.** A field under the status line of the panel header (`.dualsub-source-edit`): shows the typed or the video's own title; ✓/Enter saves, Esc undoes, ↺ resets. Per video id in `chrome.storage.local.videoTitles`; the words of that video are retitled; new saves use `effectiveTitle()`; the Saved words page re-applies typed titles on open. Reset (not in Android) forgets the typed title and gives the words the video's page title.

**Differences from Android.** Reset exists only here; a title typed for a video not yet open cannot be set (the field lives in the watch page); notes already sent to Anki keep the title they were sent with (the extension never updates existing notes); a word without a video id is not retitled by a video edit.

Validation: `node --test` (130 pass); browser harnesses now kept in `browser-extension/browser-tests/` (see the technical context); source-title harness 27 checks.
