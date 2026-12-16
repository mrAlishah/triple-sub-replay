# TripleSub Replay for Chrome (preview)

Maintainer: @parastouh

Learn a language with YouTube on a computer: a Chrome extension that brings TripleSub Replay's learning to the desktop. It is the browser version of the fork of DualSub Replay.

- **Three subtitle lines over the video:** Original, Subtitle 1 and Subtitle 2. Subtitle 1 and 2 are translations of the original, each with
  its own language, visibility, direction (auto, left to right, right to left), alignment, size and order. Subtitle 2 is off by default.
  Settings: the gear on the subtitles, or the extension's Settings page (Settings, Languages, Appearance, AI connection, Saved words,
  Practice, Guide & help).
- **Subtitle box over the video:** drag it anywhere (normal mode and fullscreen remember their own place), hide it with ✕ and bring it
  back with the small CC button; separate font sizes for the video and for the list beside it.
- **German learning, as in the Android app:** part-of-speech colors in context for a German Original line (a German translation slot keeps its plain color but its words open the same card), the word card with dictionary form,
  gender, case, tense, the word's role in the sentence, 50 grammar points (A1–B2) and conjugation tables. Runs in the browser on bundled data.
- **Saved words that keep Subtitle 2:** a meaning and a sentence translation for every subtitle language that is on; JSON backup and Anki
  text file in the Android formats; **Send to Anki** with the TripleSub Replay v5 note type through AnkiConnect.
- **Play and Pause per line, as on Android:** a round button on each transcript line plays from it or pauses it; clicking the text never does.
  Part-of-speech colors are on the Original only.
- **Editable source title** in the panel header (Android's video title editor): kept per video, given to the words already saved from it.
- **Source filter:** the Saved words page filters the list, Practice, export and Send to Anki by video title (Android's source filter).
- **Persian typography:** Vazirmatn is bundled (SIL OFL 1.1, `fonts/OFL.txt`); Tahoma only if installed on the computer; or the system font.
  YouTube's own text is never changed.
- **ChatGPT Subscription is not available yet** in the browser (a Chrome extension cannot host OpenAI's loopback sign-in callback); Gemini,
  OpenAI, Claude and OpenRouter keys work as before. See `docs/specs/2026-11-30-chrome-extension-triplesub.md`.
- **Clickable transcript** beside the video. Click a line, here or on the video, to hear it again.
- **Words colored by part of speech**, as in the Android app (English tagged in context with the same model; Japanese by rules).
- **English grammar help:** the dictionary form, CEFR level and IPA of each word, and the grammar points around it
  (165 patterns, A1–B2), the Android app's own.
- **Word card:** click a word for its translation and dictionary meaning. **Save** it, or **Send to Anki**.
- **Saved words and Practice page:** review saved words with the Android app's spaced-repetition intervals.
- **Made for listening practice:** keys to replay sentences (A previous, S again, D next), translations blurred
  until you point at them, subtitles you can drag up, and quick settings inside the transcript panel.

No account, no server, no key.

## Install (developer mode)

This is the TripleSub Replay extension of this fork. It is loaded from a folder ("Load unpacked"); it is not in the Chrome Web Store. It takes about two minutes in Chrome on a computer (other Chromium browsers are not tested).

### 1. Get the files

- **Download the extension zip (recommended):** [TripleSub-Chrome-extension.zip](https://github.com/mrAlishah/triple-sub-replay/releases/download/triplesub-extension-preview/TripleSub-Chrome-extension.zip) from the [release page](https://github.com/mrAlishah/triple-sub-replay/releases/tag/triplesub-extension-preview). It holds only the extension (a few MB) and the licence files. The release page shows the version, the source commit and the SHA-256 of the zip it holds; to check your download run `shasum -a 256 TripleSub-Chrome-extension.zip` and compare ([checksum file](https://github.com/mrAlishah/triple-sub-replay/releases/download/triplesub-extension-preview/TripleSub-Chrome-extension.zip.sha256)).
- **Or download the source:** [`mydevelop.zip`](https://github.com/mrAlishah/triple-sub-replay/archive/refs/heads/mydevelop.zip), the whole project (tens of MB); the extension is its `browser-extension` folder. Or `git clone --branch mydevelop https://github.com/mrAlishah/triple-sub-replay.git`.

### 2. Extract

Extract the zip into a folder you will keep, such as your Documents. Chrome reads the extension from there every time it starts, so do not delete or move the folder afterwards. The extension zip gives you one folder, `TripleSub-Chrome-extension`. The source zip gives you `triple-sub-replay-mydevelop`, with the extension inside it as `browser-extension`.

### 3. Turn on Developer mode

Open `chrome://extensions` (paste it in the address bar). Turn on **Developer mode** at the top right.

### 4. Load the extension

1. Click **Load unpacked**.
2. Choose the `TripleSub-Chrome-extension` folder (from the source zip: `triple-sub-replay-mydevelop/browser-extension`).

Choose the folder that **directly contains `manifest.json`**. Open it in the file picker first: you should see `manifest.json`, `background.js`, `ui` and `icons` inside. If you see `app`, `docs` and `README.md`, you are one level too high. Chrome's message "Manifest file is missing or unreadable" means the wrong folder.

The card **TripleSub Replay: Triple Subtitles for YouTube** appears, with the ID **`libkabhcpghajchppipacbdpdplkijci`**. This ID is fixed for TripleSub Replay: it is the same wherever you put the folder. A different ID means this is another build (for example DualSub Replay's extension, or a TripleSub build from before 0.9.0, which had no fixed ID). Click the puzzle icon in Chrome's toolbar and pin the extension.

## Start using it

1. Open a YouTube video that has captions. The subtitle lines appear over the video and a transcript opens beside it.
2. Click the toolbar icon. **Subtitle 1 language** is the translation you read (default: your browser's language, or English). **Translate subtitles with** switches between Google and AI translation (best quality).
3. Add Subtitle 2 (off by default) and change each line's look in **Languages & appearance**.
4. Click a transcript line, or a line on the video, to hear it again. The round button on a line plays or pauses from it; the keys **A** (previous), **S** (again) and **D** (next) replay sentences.
5. Click a word for its card with the translation and dictionary meaning. **Save** it, or **Send to Anki**.
6. Review saved words from **Saved words & practice** in the toolbar menu.

For AI translation, open **AI connection** in the menu or the guide (**Guide & help**): it explains how to set up a free Gemini key, or an OpenAI, Claude or OpenRouter key. Your key stays in this browser. Google translation needs no key.

**Send to Anki** needs Anki open with the [AnkiConnect](https://ankiweb.net/shared/info/2055492159) add-on. Anki asks once to allow the extension.

If nothing appears on a video, reload the YouTube tab, check that the video has captions, and see **Troubleshooting** in the guide.

## Back up and restore

Chrome keeps the extension's data under its ID, so **make a backup before you remove the extension, move to a new build or change browser profile**. On the **Saved words** page:

- **Export full backup** saves one `.json` file with your saved words, your settings (languages, slots, look, shortcuts), the translator choice, your source titles and which words were sent to Anki. **Your AI key is not in it.**
- **Restore full backup** reads that file. Its words are added (words you already have are kept as they are). Its settings **replace** the current ones. Source titles, the Anki-sent marks, the Anki deck and the AI service are added only where you have none. Reload your YouTube tabs afterwards.
- **It is all or nothing.** Restore checks the whole file before it changes anything. A file that is damaged, not a backup, or made by a different version of the extension is refused and nothing is changed; if saving fails part-way, what was changed is put back.
- **Export backup** and **Import backup or Anki file** are the Android-format buttons: words only, and they work with the Android app. A full backup also opens as words-only in older builds and in the Android app, and **Restore full backup** accepts an older words-only backup (it restores the words and leaves your settings alone).

**Warning about the AI key.** If you tick **Put my AI key in the backup**, the file contains your API key **as plain text** (its name ends with `-CONTAINS-AI-KEY`). Anyone who gets the file can use your key and spend your quota. Keep it private, do not share it, upload it or leave it in a synced or shared folder, and delete it once you have restored it. Leave the box unticked if you can: after a restore you then enter the key again in **AI connection**.

## Update

1. **Export full backup** (above).
2. Download the new source and copy its `browser-extension` files **over the same folder** (replace the files), or `git pull`. Keep the `"key"` line in `manifest.json`.
3. In `chrome://extensions`, press the circular arrow on the extension's card, then reload the YouTube tabs.

The ID is fixed and the folder is the same, so your words and settings stay. If you load the files from a different folder, the ID is still `libkabhcpghajchppipacbdpdplkijci` and the data is still there.

## Moving from an earlier build (one time)

Builds before 0.9.0 had no fixed ID: Chrome gave them an ID from the folder path, so the new ID cannot open their data. Move it in this order, and **remove the old extension only at the end**. This was tried in Chrome with a test profile; it has not been tried on your computer.

**Part A: get everything out of the old extension (keeps your settings)**

1. Download the new source. Copy the new `browser-extension` files **over the old extension's folder** (replace the files). Do not move or rename that folder.
2. In that same folder open `manifest.json` in a text editor and **delete the one line that starts with `"key":`** (a very long line just under `"version"`). Save it. Now this folder behaves like the old build: same folder, no key, same old ID, your old data.
3. In `chrome://extensions` press the circular arrow on the old extension's card. Open **Saved words** and press **Export full backup**. Keep the file. (Only tick the AI key box if you accept the warning above.)

If you would rather not edit the file: in the old extension use **Export backup** (words only), and plan to enter your settings and AI key again by hand.

**Part B: install the new extension, restore, check, then remove the old one**

4. **Disable the old extension** with the switch on its card. Do not remove it yet: a disabled extension keeps its data, and two copies of the extension on one YouTube page can get in each other's way.
5. Extract a **fresh copy** of the new files to a **different folder**, with the `"key"` line in place, and **Load unpacked** it (steps above). Check that the ID is `libkabhcpghajchppipacbdpdplkijci`.
6. Open **Saved words** and press **Restore full backup** (or **Import backup or Anki file** for a words-only file). Enter your AI key again if it was not in the file. Reload your YouTube tabs. Anki asks once more to allow the extension.
7. **Check your data:** the number and meanings of your saved words, your languages and translator in the toolbar menu and in **Languages & appearance**, your source titles, your AI connection, and that **Send to Anki** skips words you already sent.
8. **Only when everything is there,** remove the old extension (**Remove** on its card) and delete its old folder. If something is missing, switch the old extension back on: its data is untouched, so you can export again.

## Credits

TripleSub Replay for Chrome is built on the DualSub Replay extension by Hoang Trung Kien and its contributors ([original repository](https://github.com/hoangkien1703/dual-sub-replay)); the project's MIT licence and the third-party notices are in the project's `LICENSE` and `THIRD_PARTY_NOTICES.md`. The original project's own extension build and install guide are separate from this fork: <a href="https://hoangkien1703.github.io/dual-sub-replay/chrome-extension/">original install guide</a>.

## For contributors

Read [AGENTS.md](../AGENTS.md) and the
[technical context](../docs/project/browser-extension.md).
