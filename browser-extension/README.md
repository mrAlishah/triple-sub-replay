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

1. Download [DualSub-Chrome-extension.zip](https://github.com/hoangkien1703/dual-sub-replay/releases/download/extension-preview/DualSub-Chrome-extension.zip) (rebuilt from `main` on every change to this folder) and unzip it,
   or use this folder from a clone of the repository.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `browser-extension` folder.
3. Open a YouTube video that has captions. Pick the translation language from the extension's toolbar icon (default: your browser's language, or English).
   The same menu opens **Saved words & practice**.

The guide (the panel's **?** or the menu's **Guide & AI setup**) shows how to set up AI translation with a free
Gemini key or another service.

**Send to Anki** needs Anki open with the [AnkiConnect](https://ankiweb.net/shared/info/2055492159) add-on. Anki asks once to allow DualSub.

## For contributors

Read [AGENTS.md](../AGENTS.md) and the
[technical context](../docs/project/browser-extension.md).
