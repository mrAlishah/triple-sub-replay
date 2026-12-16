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

This fork publishes no ready-made extension download yet, so you install it from the source files. It takes about two minutes in Chrome on a computer (other Chromium browsers are not tested).

### 1. Get the files

Either:

- **Download the ZIP.** Open [`mydevelop.zip`](https://github.com/mrAlishah/triple-sub-replay/archive/refs/heads/mydevelop.zip). It holds the whole project (tens of MB), of which the extension is about 6 MB.
- **Or clone it:** `git clone --branch mydevelop https://github.com/mrAlishah/triple-sub-replay.git`.

### 2. Extract the ZIP

Extract it to a folder you will keep, such as your Documents. Chrome reads the extension from there every time it starts, so do not delete or move the folder afterwards. You get `triple-sub-replay-mydevelop`, with the extension inside it as `browser-extension`.

### 3. Turn on Developer mode

Open `chrome://extensions` (paste it in the address bar). Turn on **Developer mode** at the top right.

### 4. Load the extension

1. Click **Load unpacked**.
2. Choose `triple-sub-replay-mydevelop/browser-extension`.

Choose the folder that **directly contains `manifest.json`**. Open it in the file picker first: you should see `manifest.json`, `background.js`, `ui` and `icons` inside. If you only see `app`, `docs` and `README.md`, you are one level too high. If Chrome says "Manifest file is missing or unreadable", that is the cause.

The card **TripleSub Replay: Triple Subtitles for YouTube** now appears. Click the puzzle icon in Chrome's toolbar and pin it.

### 5. Update later

First open **Saved words & practice** and use **Export backup**. Then replace the files **in the same folder** (extract the new ZIP over it, or `git pull`), press the circular arrow on the extension's card in `chrome://extensions` and reload the YouTube tab. Chrome ties an unpacked extension's saved words and settings to the folder's path, so loading it from a different folder starts empty; **Import backup** restores them.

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

## Credits

TripleSub Replay for Chrome is built on the DualSub Replay extension by Hoang Trung Kien and its contributors ([original repository](https://github.com/hoangkien1703/dual-sub-replay)). The original project's own extension build and install guide are separate from this fork: <a href="https://hoangkien1703.github.io/dual-sub-replay/chrome-extension/">original install guide</a>.

## For contributors

Read [AGENTS.md](../AGENTS.md) and the
[technical context](../docs/project/browser-extension.md).
