# TripleSub Chrome extension: download, fixed ID and full backup

Owner request 2026-12-16 (decisions 1-6 and the final checks in the same request). Extends [2026-11-30-chrome-extension-triplesub](2026-11-30-chrome-extension-triplesub.md).

## Status

Implemented, pushed to `mydevelop` and published once on 2026-12-16 (release `triplesub-extension-preview`, version 0.9.0, source commit `55a04c8518ed47e00aae885a0a7768ee89a865aa`, 3,459,899 bytes, SHA-256 `0f9cb36db31e3071993a8a0ee213101fea7eef57e01929a2912b023059068b67`). The old `extension-preview` release is untouched. Release intent: `release:skip` (no Android source changes; the extension has its own release).

## Problem

1. The fork has no download of its own for the Chrome extension. Its only zip, `extension-preview`, is upstream's `DualSub-Chrome-extension.zip`, re-published into the fork's Releases whenever the fork's `main` (an upstream mirror) is synced.
2. The manifest has no `key`, so Chrome derives the extension ID from the folder path. Moving or re-extracting the folder changes the ID and orphans the user's saved words and settings, which Chrome stores per ID.
3. The Export backup file holds the saved words only. Settings, the translator choice, source titles and Anki-sent state are not in it, so changing the ID would lose them.

## Decisions (owner)

- Public key in `manifest.json` itself; the private key stays offline, outside every repository, zip and workflow artifact. The owner moves the existing private key to secure offline storage; the repository never sees it.
- One rolling pre-release, tag `triplesub-extension-preview`, published by hand only, never latest.
- A repository guard on upstream's publishing job; the old `extension-preview` release is not deleted.
- One-folder zip named `TripleSub-Chrome-extension`.
- Version 0.9.0 (see Version).
- The backup is extended, API keys excluded by default and clearly warned about when included, old backup files still import, and a restore is all or nothing.
- The source ZIP stays the documented download until the release asset exists; the direct release link is added in a later commit, after a successful publication.

## Design

**Full backup** (`data/full-backup.js`, `ui/full-backup.js`, both new): the file is the existing Android-format backup (`format: DualSubReplay`, `version: 1`, `words`) plus one optional top-level section `tripleSubExtension` (`version: 1`). The extension's `parseBackup` and the Android importer (`PracticeTransfer.kt` `parseTransfer`: `getString("format")`, `getInt("version")`, `getJSONArray("words")`) read only those three, so a full file imports as words in an older build and an old file imports as before. The section holds:

| Section part | Storage | On restore |
| --- | --- | --- |
| `settings`: `target`, `translator`, `slots`, `overlay`, `blurTranslations`, `shortcuts` | `storage.sync` | replace the current value of each key present |
| `videoTitles` (source titles) | `storage.local` | add missing; existing titles win |
| `ankiSent` (ids sent to Anki) | `storage.local` | union |
| `ankiDeck` | `storage.local` | only if none is set |
| `ai`: `service`, `model`, and `key` only when the owner ticked the box | `storage.local` | only if no AI key is set |

**The AI key.** Never written unless the box "Put my AI key in the backup (sensitive)" is ticked (unticked by default). Ticking it shows a warning that the file will contain the key as plain text and that anyone with the file can use it, the file name ends `-CONTAINS-AI-KEY`, and the note after exporting repeats the warning. Both READMEs carry the same warning.

**All or nothing.** `importFullBackup` first works out everything it would write (`prepareRestore`: reads the file, checks the words and the whole section, merges with what is stored) and writes nothing. A file that is not a backup, has any damaged part (a setting of the wrong type or over Chrome's 8 KB sync item limit, a bad source title, Anki id, deck or AI connection), a section of another version, or a damaged word is refused whole with "... Nothing was changed.", and not even the words list is re-saved. Only a plain words-only file keeps upstream's rule (a damaged record is skipped and counted). Then `writePlan` writes the settings first and the local data second; if a write fails it puts back every value it touched, and removes keys that did not exist, before reporting. The export drops any stored value a restore would refuse, so a file this extension writes always restores, and it checks its own output before returning it. Not in the backup, by design: the AI translation cache and anything Chrome can rebuild.

Upstream-owned edit: `ui/saved-words.html` gets two scripts and five controls (button, button, file input, key box, warning). `saved-words.js` and `vocabulary.js` are untouched.

**Fixed ID**: `manifest.json` gets `key` (the base64 DER public key) and `version` 0.9.0. The ID is `libkabhcpghajchppipacbdpdplkijci` (SHA-256 of the key, first 32 hex digits written a-p, derived with Python and with `openssl`). Upstream's manifest has no key, so its ID follows the folder and cannot equal this one. `test/triplesub-identity.test.js` pins the ID and fails if a private key or a `.pem`/`.crx` file is in the extension folder. `.gitignore` now also ignores `*.pem` and `*.crx`.

**Private key custody.** The key pair was made with `openssl` outside the repository. The private key is needed only to pack a signed `.crx` (not planned); Load unpacked and the zip need only the public key. It is excluded from: the repository (gitignore, the identity test, a tree scan), the zip (the builder refuses `.pem`/`.crx`/`.key`/`.p12`/`.pfx` and the zip contains only files from `browser-extension/` plus two notices), and the workflow (no `upload-artifact`, no secrets, only the zip and its checksum are attached to the release; tested).

**Zip** (`tools/build_chrome_extension_zip.py`, new): `TripleSub-Chrome-extension/` with `manifest.json` directly inside, all runtime files, `LICENSE` (MIT, upstream's author) and `THIRD_PARTY_NOTICES.md` added, and `test/`, `browser-tests/` and the READMEs left out. Sorted entries and fixed times, so the same files give the same zip. The script then fails if any file the manifest, a page, a stylesheet, `importScripts`, `getURL` or the learner data loader names is not in the zip, if the key is missing, or if a test or secret file slipped in.

**Workflow** (`.github/workflows/triplesub-extension.yml`, new, fork-only): PRs and pushes to `mydevelop` run the Node tests and build and check the zip, with no write permission. The `publish` job runs only on a manual run on `mydevelop` in `mrAlishah/triple-sub-replay`, creates or updates the pre-release (`--prerelease --latest=false`) and replaces the assets. It uses the same pinned checkout and the same release commands as upstream's `browser-extension.yml`. Android release and updater behavior is unchanged: the updater reads only `releases/latest` and the `preview` tag, and `tools/automatic_release.py` counts only `vX.Y.Z` tags.

**What each rolling publish updates.** Every manual run rebuilds the zip from the commit it runs on and then, in this order: rewrites the release notes (the extension version from `manifest.json`, the full source commit link, the SHA-256 of the zip, install and update steps), replaces `TripleSub-Chrome-extension.zip` and `TripleSub-Chrome-extension.zip.sha256` (`sha256sum` format, so `shasum -a 256 -c` works), and prints the same facts in the job log. The notes and the two assets are therefore always for the same build. The release tag is not moved: it stays on the commit of the first publish, so the page's "Source code" archives are not the build; the commit link in the notes is. Anyone verifying a download compares `shasum -a 256` with the notes or the checksum file.

Upstream-owned edit: `browser-extension.yml`'s publishing job gains `github.repository == 'hoangkien1703/dual-sub-replay' &&`, the same guard `play-testers.yml` already has, so a sync of the fork's `main` no longer re-creates the DualSub zip in the fork's Releases.

## Version

The manifest said 0.8.1 while upstream's was 0.9.0. Checked: the 12 most recent upstream commits that touch `browser-extension/`, up to `f183830b`, are all ancestors of `mydevelop`, `git diff HEAD...upstream/main -- browser-extension` is empty (no upstream change is missing), and the extension's Node tests pass. The fork differs from upstream in 65 files (48 added, 17 changed). 0.9.0 therefore says "contains upstream's 0.9.0 changes plus the fork's own"; it is the fork's own version line and does not promise parity with later upstream versions, which are merged and judged one by one.

## Acceptance criteria

- A full backup restores words, the six settings, source titles, Anki-sent marks, the Anki deck and the AI service and model; the AI key only when it was put in the file.
- A plain backup (older extension, Android) imports unchanged and touches no setting.
- A full backup imports as words in `parseBackup`.
- Any damaged or newer part refuses the whole file, leaving every stored value as it was; a failing write puts everything back.
- The zip contains every referenced file, both licence files, no test, doc or key file, and is identical across two builds.
- `manifest.json` has the key; the derived ID equals the documented one in real Chrome from any folder.
- The publish job cannot run on a push or a PR, outside the fork, or off `mydevelop`, and cannot mark a release latest.
- No change to Android source, the Android release workflows or the updater.

## Migration (a one-time cost of changing the ID)

Chrome keeps an extension's storage under its ID and cannot move it to another. A build before 0.9.0 has an ID from its folder path. The documented order (README "Moving from an earlier build") never removes the old extension before the new one is verified:

- **Part A, get the data out.** Copy the new files over the old extension's folder, delete the one `"key":` line from that folder's `manifest.json`, reload the old card (same folder and no key give the old ID, so the old data is visible), and press **Export full backup** there.
- **Part B.** Disable the old extension (do not remove it), load a fresh copy of the new files from a different folder, check the ID, **Restore full backup**, check the words, settings, translator, titles, AI connection and Anki skip, and only then remove the old extension. If anything is missing, the disabled old one still holds the data.
- Without editing the manifest, use the old build's **Export backup** (words only) and enter settings and the AI key again.

Limits: a build older than this one cannot export settings by itself, which is why Part A updates its files first. Settings are replaced, not merged. If a backup made without the AI key is restored, the AI key is entered again. The AnkiConnect permission prompt appears once again, because the extension's origin is new. `storage.sync` carrying settings across IDs through a signed-in Chrome profile is not relied on and was not tested. Running DualSub's and TripleSub's extensions on the same YouTube tab is not supported and was not tested, which is why the old one is disabled first.

## Risks

- Publishing to the Chrome Web Store later would give that ID unless the store item is created with this key's pair; otherwise users migrate a second time.
- The key can never change without another migration; losing the private key only blocks packing a signed `.crx`.
- `manifest.json` is an upstream-owned file with one more line (`key`) and a different `name`, `short_name`, `description` and `version`: a merge conflict on those lines is expected and resolved fork-wins.
- The tag `triplesub-extension-preview` stays on the commit of its first publish; the notes' commit link is the build's source.
- Editing the `"key"` line out of `manifest.json` by hand (Part A) can go wrong for a non-technical user; the fallback is the words-only backup.
- Not tested: real YouTube pages with the new buttons clicked by hand, the disable switch on a card, other browsers, a profile signed in to Chrome Sync. (The owner ran the manual Chrome checks before the first release.)

## Manual Chrome checklist (the owner runs it; the automated Chrome run below covered the logic, not the clicking)

Install: extract the source zip (or the extension zip once published) to a folder to keep, `chrome://extensions`, Developer mode, Load unpacked, pick the folder holding `manifest.json`. Expect: card "TripleSub Replay", ID `libkabhcpghajchppipacbdpdplkijci`, no errors. Remove it and load again from a different folder: expect the same ID.
Backup: on Saved words, tick the key box and confirm the warning appears; export; the file name ends `-CONTAINS-AI-KEY`. Untick, export again, open the file in a text editor: no `"key"` inside `ai`.
Restore: pick a damaged copy of the file (change `"translator": "ai"` to `"evil"`): expect a refusal that says nothing was changed and the page's data unchanged. Pick the good file: expect the counts message.
Migration: follow the README steps from a profile that has the old build with saved words, settings, a source title and an Anki-sent word. Expect everything back in the new extension before the old one is removed, and the old extension unchanged while disabled.
Update: Export full backup, replace the files in the same folder (keep the key line), press the reload arrow, reload YouTube: expect everything kept and the same ID.
After the first publish: download the zip from the release page, compare `shasum -a 256` with the notes, install it as above, then add the direct link to the READMEs.

## Validation

Run 2026-12-16 on the committed tree:

- Node: `node --check` on every extension script and `node --test` (152 tests: 131 existing, 17 for the backup, 4 for the identity).
- Python 3.12: `python3.12 -m unittest discover -s tools/tests` (all pass; 19 tests are new for the zip and the workflow, shown to fail when `--latest=false`, the manual-only trigger or the `mydevelop` branch is removed).
- Zip: built twice with identical bytes; ID derived with Python and with `openssl`.
- Publish script: its notes and commands checked with a stubbed `gh` (no release created).
- **Real Chrome, headless, temporary profiles (not the owner's), with a script outside the repository:**
  - The same ID `libkabhcpghajchppipacbdpdplkijci` from four folders (the extracted zip, a renamed folder, a path with spaces, the source folder); Chrome accepted the key and loaded the zip-built extension.
  - Migration: the 0.8.1 build (no key, path ID) was given words, settings, a title, Anki state and a key; its files were replaced in the same folder with the key line removed; the old ID and the old data came back and **Export full backup** produced the file; with no key it held no AI key, with the box it held it; the new keyed build (a different ID, empty) refused a damaged copy with nothing changed, restored the good file (words, settings, translator, title, Anki state, AI service and model, no key), restored it twice with no duplicates, and the old extension still held all its data.
- **First release (2026-12-16):** the push ran `build` green on GitHub (152 Node tests; the zip's SHA-256 equals the local build's); the manual dispatch ran `build` and `publish` green; the release is a pre-release, not latest; the asset's GitHub digest, the `.sha256` file, the release notes, the downloaded file and the local build all give the same SHA-256; the downloaded zip passes the builder's check and loads in headless Chrome with the ID `libkabhcpghajchppipacbdpdplkijci`; the Android latest release (v2.9.44) and the old `extension-preview` are unchanged.
- Not run: any AI request, real YouTube pages.
