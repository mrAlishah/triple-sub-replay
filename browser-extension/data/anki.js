// Notes for Anki through AnkiConnect, the same as the Android app's: the "TripleSub Replay v5" note type and its fields, the v4, v3 and
// upstream "DualSub Replay audio" types on a collection that already has one, and any other note type as front and back. Ports of
// data/AnkiTripleNote.kt, AnkiDroidNotes.kt and AnkiConnectNotes.kt. Words here are Android-shaped (DualSub.androidWord). No DOM and no
// fetch: the caller passes the function that talks to AnkiConnect, so Node can test it with a mock.
//
// Not reproduced: the word's voice, the line's sound clip and the picture (their fields are sent empty), the card-front options (the
// default front, word and sentence, is the one made) and AnkiDroid's subdecks. See docs/specs/2026-11-30-chrome-extension-triplesub.md.

const ANKI_DECK_NAME = 'DualSub Replay'; // a technical name shared with the Android app and its cards: never renamed
const ANKI_DEFAULT_DECK = 'Default';
const ANKI_TAG = 'DualSubReplay';
const ANKI_NOTE_TYPE_NAME = 'DualSub Replay audio';
const TRIPLE_NOTE_TYPE_NAME = 'TripleSub Replay v5';
const TRIPLE_V4_NOTE_TYPE_NAME = 'TripleSub Replay v4';
const TRIPLE_V3_NOTE_TYPE_NAME = 'TripleSub Replay v3';
const ANKI_WORD_AUDIO_FIELD = 'Word audio';
const ANKI_SENTENCE_AUDIO_FIELD = 'Sentence audio';
const TRIPLE_V3_FIELDS = ['Word', 'Subtitle 1', 'Subtitle 2', 'Reading', 'Sentence', 'Translation', 'Text', 'Source', 'Online Example'];
const TRIPLE_V4_FIELDS = [...TRIPLE_V3_FIELDS, 'Source Title'];
const TRIPLE_FIELDS = [...TRIPLE_V4_FIELDS, ANKI_WORD_AUDIO_FIELD, ANKI_SENTENCE_AUDIO_FIELD];
const ANKI_FIELDS = ['Word', 'Meaning', 'Reading', 'Sentence', 'Translation', 'Source', ANKI_WORD_AUDIO_FIELD, ANKI_SENTENCE_AUDIO_FIELD];
const ANKI_APP_PACKAGE = 'com.kienhoang.dualsubreplay';
const ANKI_SOURCE_INDEX = 7;

const ANKI_CSS =
  '.card{font-family:sans-serif;font-size:22px;text-align:center;}.word{font-size:34px;}' +
  '.sentence,.translation{font-size:18px;margin-top:12px;}.reading{font-size:18px;}.source{font-size:14px;margin-top:12px;}';
const TRIPLE_CSS = `${ANKI_CSS}.meaning2{font-size:20px;margin-top:8px;}.desc{font-size:16px;margin-top:12px;text-align:start;}.online{font-size:14px;margin-top:12px;}.sourcetitle{font-size:13px;margin-top:12px;opacity:.7;}`;

// The v5 card template of Android's default front (word and sentence): tripleCardTemplate(WORD_AND_SENTENCE).
const TRIPLE_CARD_FRONT = '<div class=word>{{Word}}</div><div class=sentence>{{Sentence}}</div>{{Word audio}}';
const TRIPLE_CARD_BACK =
  '{{FrontSide}}<hr id=answer><div class=reading>{{Reading}}</div>' +
  '<div class=meaning dir=auto>{{Subtitle 1}}</div>{{#Subtitle 2}}<div class=meaning2 dir=auto>{{Subtitle 2}}</div>{{/Subtitle 2}}' +
  '<div class=translation>{{Translation}}</div>{{Sentence audio}}' +
  '{{#Text}}<div class=desc dir=auto>{{Text}}</div>{{/Text}}{{#Online Example}}<div class=online>{{Online Example}}</div>{{/Online Example}}' +
  '{{#Source Title}}<div class=sourcetitle dir=auto>{{Source Title}}</div>{{/Source Title}}<div class=source>{{Source}}</div>';

// ---- Field text ----
const ankiHtml = (text) =>
  String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/\r\n/g, '\n').replace(/\n/g, '<br>');

// The sentence as HTML with the first appearance of the word (any case) in bold.
function ankiSentenceHtml(sentence, word) {
  const at = !word || !word.trim() ? -1 : sentence.toLowerCase().indexOf(word.toLowerCase());
  if (at < 0) return ankiHtml(sentence);
  const end = at + word.length;
  return `${ankiHtml(sentence.slice(0, at))}<b>${ankiHtml(sentence.slice(at, end))}</b>${ankiHtml(sentence.slice(end))}`;
}

const ankiClock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const ANKI_VIDEO_KEY = /^[A-Za-z0-9_-]{11}$/;

// Links to the line's moment: the app's own link (for cards that sync to the phone) and the plain YouTube link.
function ankiSourceLink(videoId, startMs) {
  if (!videoId || !ANKI_VIDEO_KEY.test(videoId)) return '';
  const seconds = Math.floor(Math.max(0, startMs) / 1000);
  const watch = `www.youtube.com/watch?v=${videoId}&amp;t=${seconds}s`;
  return `<a href="intent://${watch}#Intent;scheme=https;package=${ANKI_APP_PACKAGE};end">DualSub Replay ${ankiClock(seconds)}</a><a style="margin-left:12px" href="https://${watch}">YouTube</a>`;
}

const ankiDistinctTexts = (values) => [...new Set(values.map((v) => String(v).trim()).filter(Boolean))];

// The word's meanings in the further subtitle language(s), as plain text, one per line; empty when there is none.
const ankiMeaning2Html = (a) => ankiDistinctTexts(Object.values(a.meanings || {})).map(ankiHtml).join('<br>');

// The sentence translations in slot order (Subtitle 1's, then the others), one per line, each isolated with dir=auto so Persian
// reads right to left beside English. Blank and repeated lines are left out.
const ankiLinesHtml = (a) =>
  ankiDistinctTexts([...(a.translatedSentence == null ? [] : [a.translatedSentence]), ...Object.values(a.sentenceTranslations || {})])
    .map((text) => `<span dir="auto">${ankiHtml(text)}</span>`)
    .join('<br>');

// A link to the saved clip with its start and end, only when the online example is on and the clip is valid.
function ankiOnlineExampleHtml(a) {
  if (!a.online || !a.videoId || !ANKI_VIDEO_KEY.test(a.videoId) || !(a.endMs > a.startMs)) return '';
  const start = Math.floor(a.startMs / 1000);
  const end = Math.floor(a.endMs / 1000);
  return `<a href="https://www.youtube.com/watch?v=${a.videoId}&amp;t=${start}s">YouTube ${ankiClock(start)}-${ankiClock(end)}</a>`;
}

// The fields of the word's note, in TRIPLE_FIELDS order. No field carries a language name or code; sounds and picture are empty here.
function tripleNoteFields(a) {
  return [
    ankiHtml(a.word),
    ankiHtml(a.meaning),
    ankiMeaning2Html(a),
    ankiHtml(a.reading || ''),
    ankiSentenceHtml(a.sentence, a.word),
    ankiLinesHtml(a),
    ankiHtml(a.personalNotes || ''),
    [ankiSourceLink(a.videoId, a.startMs)].filter(Boolean).join('<br>'),
    ankiOnlineExampleHtml(a),
    ankiHtml(a.sourceTitle || ''),
    '',
    '',
  ];
}

// The tags of the note: the app tag, and yt_<video id> so the cards of one video group in any note type.
const ankiTags = (a) => [ANKI_TAG, ...(a.videoId && ANKI_VIDEO_KEY.test(a.videoId) ? [`yt_${a.videoId}`] : [])];

// The Source field of a note type with no field for the title: the title above the link, so it is never lost.
const ankiSourceWithTitle = (a, link) => [ankiHtml(a.sourceTitle || ''), link].filter((part) => part.trim()).join('<br>');

const ankiSameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// The note's fields for a note type with [fieldNames]: the TripleSub fields one by one, upstream's audio type with the second meaning
// and the extras joined into Meaning and Translation, and any other type as front and back (Android's default front).
function ankiConnectFields(fieldNames, a) {
  const values = tripleNoteFields(a);
  const zip = (names, list) => Object.fromEntries(names.map((name, i) => [name, list[i]]));
  if (ankiSameList(fieldNames, TRIPLE_FIELDS)) return zip(TRIPLE_FIELDS, values);
  if (ankiSameList(fieldNames, TRIPLE_V4_FIELDS)) return zip(TRIPLE_V4_FIELDS, values.slice(0, TRIPLE_V4_FIELDS.length));
  if (ankiSameList(fieldNames, TRIPLE_V3_FIELDS)) {
    return zip(TRIPLE_V3_FIELDS, values.slice(0, TRIPLE_V3_FIELDS.length).map((v, i) => (i === ANKI_SOURCE_INDEX ? ankiSourceWithTitle(a, v) : v)));
  }
  if (ankiSameList(fieldNames, ANKI_FIELDS)) {
    const meaning = ankiHtml(a.meaning) + Object.entries(a.meanings || {}).map(([language, text]) => `<div dir="auto">${ankiHtml(language)}: ${ankiHtml(text)}</div>`).join('');
    const translation = ankiHtml(a.translatedSentence || '') + Object.values(a.sentenceTranslations || {}).map((text) => `<div dir="auto">${ankiHtml(text)}</div>`).join('');
    const link = ankiSourceLink(a.videoId, a.startMs);
    return zip(ANKI_FIELDS, [ankiHtml(a.word), meaning, ankiHtml(a.reading || ''), ankiSentenceHtml(a.sentence, a.word), translation, ankiSourceWithTitle(a, link), '', '']);
  }
  if (!fieldNames.length) return {};
  // Any other note type: word and sentence on the front, everything else on the back.
  const meaning = [values[1], values[2]].filter((v) => v.trim()).join('<br>');
  const source = [values[6], values[8], values[9], values[ANKI_SOURCE_INDEX]].filter((v) => v.trim()).join('<br>');
  const [word, , reading, sentence, translation] = [values[0], meaning, values[3], values[4], values[5]];
  const front = [word, sentence].filter((v) => v.trim()).join('<br><br>');
  const back = [reading, meaning, translation, source].filter((v) => v.trim()).join('<br>');
  if (fieldNames.length === 1) return { [fieldNames[0]]: [front, back].filter((v) => v.trim()).join('<hr>') };
  return { [fieldNames[0]]: front, [fieldNames[1]]: back };
}

// ---- AnkiConnect ----
const ankiNoteTypeParams = () => ({
  modelName: TRIPLE_NOTE_TYPE_NAME,
  inOrderFields: TRIPLE_FIELDS,
  css: TRIPLE_CSS,
  isCloze: false,
  cardTemplates: [{ Name: 'Card 1', Front: TRIPLE_CARD_FRONT, Back: TRIPLE_CARD_BACK }],
});

// The deck the cards go to: the one chosen while it still exists, else the DualSub Replay deck, else null (the caller makes it).
const ankiConnectDeck = (decks, chosen) => (chosen && decks.includes(chosen) ? chosen : decks.includes(ANKI_DECK_NAME) ? ANKI_DECK_NAME : null);
const ankiConnectFallbackDeck = (decks) => (decks.includes(ANKI_DEFAULT_DECK) ? ANKI_DEFAULT_DECK : decks[0] || null);
const ankiConnectFallbackNoteType = (names) => names.find((n) => n === 'Basic') || names.find((n) => n.startsWith('Basic')) || names[0] || null;

// The words not sent yet, each id once; [again] sends all (a second card on purpose).
function unsentAnkiWords(words, again, wasSent) {
  const seen = new Set();
  return words.filter((w) => !seen.has(w.id) && seen.add(w.id) && (again || !wasSent(w.id)));
}

// Sends [words] (Android-shaped) with [call] (AnkiConnect: call(action, params) → result, throwing Error with its message).
// Never renames, deletes or edits an existing deck or note type: only the v5 type and the deck are made, and only when missing.
// Returns {sent, skipped, ids}: ids are the words now in Anki (sent or already there), to be remembered so they are not sent twice.
async function sendWordsToAnki(call, words, { chosenDeck = null, again = false, wasSent = () => false } = {}) {
  const unsent = unsentAnkiWords(words, again, wasSent);
  let skipped = new Set(words.map((w) => w.id)).size - unsent.length;
  if (!unsent.length) return { sent: 0, skipped, ids: [] };
  const tryCall = async (action, params) => {
    try {
      const result = await call(action, params);
      return !(typeof result === 'string' && result.startsWith('AnkiConnect')); // AnkiConnect Android answers an unknown action with its version
    } catch {
      return false;
    }
  };
  const decks = await call('deckNames');
  let deck = ankiConnectDeck(decks, chosenDeck);
  if (!deck) {
    await tryCall('createDeck', { deck: ANKI_DECK_NAME });
    const after = await call('deckNames');
    deck = ankiConnectDeck(after, chosenDeck) || ankiConnectFallbackDeck(after);
  }
  if (!deck) throw new Error('Anki has no deck to add the cards to.');
  let names = await call('modelNames');
  if (!names.includes(TRIPLE_NOTE_TYPE_NAME)) {
    await tryCall('createModel', ankiNoteTypeParams());
    names = await call('modelNames');
  }
  const noteType = [TRIPLE_NOTE_TYPE_NAME, TRIPLE_V4_NOTE_TYPE_NAME, TRIPLE_V3_NOTE_TYPE_NAME, ANKI_NOTE_TYPE_NAME].find((n) => names.includes(n)) || ankiConnectFallbackNoteType(names);
  if (!noteType) throw new Error('Anki has no note type to add the cards to.');
  const fieldNames = await call('modelFieldNames', { modelName: noteType });
  let sent = 0;
  const ids = [];
  for (const word of unsent) {
    try {
      await call('addNote', {
        note: { deckName: deck, modelName: noteType, fields: ankiConnectFields(fieldNames, word), tags: ankiTags(word), options: { allowDuplicate: again, duplicateScope: 'deck' } },
      });
      sent++;
    } catch (error) {
      // Anki already has this note (sent from another device, or before a reinstall).
      if (!/duplicate/i.test(error.message || '')) throw error;
      skipped++;
    }
    ids.push(word.id);
  }
  return { sent, skipped, ids, deck, noteType };
}

globalThis.DualSub = Object.assign(globalThis.DualSub || {}, {
  ANKI_DECK_NAME, ANKI_TAG, ANKI_NOTE_TYPE_NAME, TRIPLE_NOTE_TYPE_NAME, TRIPLE_V4_NOTE_TYPE_NAME, TRIPLE_V3_NOTE_TYPE_NAME,
  TRIPLE_FIELDS, TRIPLE_V4_FIELDS, TRIPLE_V3_FIELDS, ANKI_FIELDS, TRIPLE_CSS,
  ankiHtml, ankiSentenceHtml, ankiSourceLink, ankiMeaning2Html, ankiLinesHtml, ankiOnlineExampleHtml, tripleNoteFields, ankiTags,
  ankiConnectFields, ankiNoteTypeParams, ankiConnectDeck, ankiConnectFallbackDeck, ankiConnectFallbackNoteType, unsentAnkiWords, sendWordsToAnki,
});
