// Run all tests: node --test (from the browser-extension folder)
// Anki notes against the Android app's TripleSub Replay v5 note type (app/src/test/.../AnkiTripleNoteTest.kt, AnkiConnectNotesTest.kt),
// and the AnkiConnect flow against a mock. Nothing here talks to a real Anki.
const assert = require('node:assert');
const { test } = require('node:test');
require('../data/vocabulary.js');
require('../data/anki.js');
const D = globalThis.DualSub;

// AnkiTripleNoteTest's `german` word.
const german = {
  id: '1', word: 'Verletzten', wordLanguage: 'de', meaningLanguage: 'en', meaning: 'injured', sentence: 'Er kümmert sich um die Verletzten.',
  translatedSentence: 'He takes care of the injured.', videoId: 'abcdefghijk', startMs: 971_000, endMs: 974_500, translated: false,
  sentenceTranslations: { fa: 'او از مجروحان مراقبت می‌کند.' }, meanings: { fa: 'مجروح شد' }, personalNotes: 'Plural of der Verletzte.\n\nدستور <نکته>',
};
const fields = (a) => Object.fromEntries(D.TRIPLE_FIELDS.map((name, i) => [name, D.tripleNoteFields(a)[i]]));

test('the note type, its versions and its fields are the Android ones', () => {
  assert.strictEqual(D.TRIPLE_NOTE_TYPE_NAME, 'TripleSub Replay v5');
  assert.strictEqual(D.TRIPLE_V4_NOTE_TYPE_NAME, 'TripleSub Replay v4');
  assert.strictEqual(D.TRIPLE_V3_NOTE_TYPE_NAME, 'TripleSub Replay v3');
  assert.deepStrictEqual(D.TRIPLE_V3_FIELDS, ['Word', 'Subtitle 1', 'Subtitle 2', 'Reading', 'Sentence', 'Translation', 'Text', 'Source', 'Online Example']);
  assert.deepStrictEqual(D.TRIPLE_V4_FIELDS, [...D.TRIPLE_V3_FIELDS, 'Source Title']);
  assert.deepStrictEqual(D.TRIPLE_FIELDS, [...D.TRIPLE_V4_FIELDS, 'Word audio', 'Sentence audio']);
  assert.strictEqual(D.tripleNoteFields(german).length, D.TRIPLE_FIELDS.length);
  assert.strictEqual(D.ANKI_DECK_NAME, 'DualSub Replay');
  assert.strictEqual(D.ANKI_TAG, 'DualSubReplay');
});

test('Subtitle 1 and Subtitle 2 are the two meanings; Translation holds every sentence translation', () => {
  const f = fields(german);
  assert.strictEqual(f['Subtitle 1'], 'injured');
  assert.strictEqual(f['Subtitle 2'], 'مجروح شد');
  assert.ok(!f['Subtitle 2'].includes('fa'), 'no language label');
  assert.strictEqual(f.Translation, '<span dir="auto">He takes care of the injured.</span><br><span dir="auto">او از مجروحان مراقبت می‌کند.</span>');
  assert.strictEqual(fields({ ...german, sentence: 'Verletzten.' }).Sentence, '<b>Verletzten</b>.');
  assert.strictEqual(f.Text, 'Plural of der Verletzte.<br><br>دستور &lt;نکته&gt;');
  assert.strictEqual(fields({ ...german, personalNotes: '' }).Text, '');
});

test('blank, missing and repeated translations and meanings are left out', () => {
  assert.strictEqual(D.ankiLinesHtml({ ...german, sentenceTranslations: {} }), '<span dir="auto">He takes care of the injured.</span>');
  assert.strictEqual(D.ankiLinesHtml({ ...german, translatedSentence: undefined, sentenceTranslations: { fa: '  ' } }), '');
  assert.strictEqual(D.ankiLinesHtml({ ...german, sentenceTranslations: { en: 'He takes care of the injured.' } }), '<span dir="auto">He takes care of the injured.</span>');
  assert.strictEqual(D.ankiMeaning2Html({ ...german, meanings: {} }), '');
  assert.strictEqual(D.ankiMeaning2Html({ ...german, meanings: { fa: ' ' } }), '');
  assert.strictEqual(D.ankiMeaning2Html({ ...german, meanings: { fa: 'a', es: 'a', de: 'b' } }), 'a<br>b');
});

test('the source title is escaped and keeps Unicode; the online example is a clip link only when valid', () => {
  assert.strictEqual(D.tripleNoteFields({ ...german, sourceTitle: 'A <b>&"x" عربي' })[D.TRIPLE_FIELDS.indexOf('Source Title')], 'A &lt;b&gt;&amp;&quot;x&quot; عربي');
  assert.strictEqual(D.tripleNoteFields({ ...german, sourceTitle: undefined })[D.TRIPLE_FIELDS.indexOf('Source Title')], '');
  assert.strictEqual(D.ankiOnlineExampleHtml({ ...german, online: true }), '<a href="https://www.youtube.com/watch?v=abcdefghijk&amp;t=971s">YouTube 16:11-16:14</a>');
  assert.strictEqual(D.ankiOnlineExampleHtml({ ...german, online: false }), '');
  assert.strictEqual(D.ankiOnlineExampleHtml({ ...german, online: true, videoId: undefined }), '');
  assert.strictEqual(D.ankiOnlineExampleHtml({ ...german, online: true, endMs: german.startMs }), '');
  assert.match(D.ankiSourceLink('abcdefghijk', 971_000), /href="https:\/\/www\.youtube\.com\/watch\?v=abcdefghijk&amp;t=971s">YouTube<\/a>$/);
  assert.strictEqual(D.ankiSourceLink('bad id!', 0), '');
});

test('tags: the app tag, and yt_<video> only for a valid id', () => {
  assert.deepStrictEqual(D.ankiTags({ ...german, videoId: 'abcdefghijk' }), ['DualSubReplay', 'yt_abcdefghijk']);
  assert.deepStrictEqual(D.ankiTags({ ...german, videoId: undefined }), ['DualSubReplay']);
  assert.deepStrictEqual(D.ankiTags({ ...german, videoId: 'bad id!' }), ['DualSubReplay']);
});

test('fields for each note type a collection may have: v5, v4, v3, upstream audio type, and any other as front and back', () => {
  const withClip = { ...german, online: true };
  assert.deepStrictEqual(Object.keys(D.ankiConnectFields(D.TRIPLE_FIELDS, withClip)), D.TRIPLE_FIELDS);
  assert.deepStrictEqual(D.ankiConnectFields(D.TRIPLE_FIELDS, withClip), fields(withClip));
  assert.deepStrictEqual(Object.keys(D.ankiConnectFields(D.TRIPLE_V4_FIELDS, withClip)), D.TRIPLE_V4_FIELDS);
  assert.strictEqual(D.ankiConnectFields(D.TRIPLE_V4_FIELDS, { ...german, sourceTitle: 'T' })['Source Title'], 'T'); // v4 has the title field
  const v3 = D.ankiConnectFields(D.TRIPLE_V3_FIELDS, { ...german, sourceTitle: 'T' });
  assert.deepStrictEqual(Object.keys(v3), D.TRIPLE_V3_FIELDS);
  assert.ok(v3.Source.startsWith('T<br><a href='), 'v3 has no title field: the title goes above the link');
  assert.deepStrictEqual(v3['Subtitle 2'], 'مجروح شد', 'both meanings and both sentence translations survive on a fallback type');
  assert.ok(v3.Translation.includes('او از مجروحان'));
  const audio = D.ankiConnectFields(D.ANKI_FIELDS, withClip);
  assert.deepStrictEqual(Object.keys(audio), D.ANKI_FIELDS);
  assert.ok(audio.Meaning.startsWith('injured') && audio.Meaning.includes('مجروح شد'));
  const back = D.ankiConnectFields(['Front', 'Back'], withClip);
  assert.ok(back.Back.includes('injured') && back.Back.includes('مجروح شد') && back.Back.includes('Plural of') && back.Back.includes('t=971s'));
  assert.ok(back.Front.startsWith('Verletzten<br><br>') && back.Front.includes('<b>Verletzten</b>'));
  assert.deepStrictEqual(Object.keys(D.ankiConnectFields(['Only'], withClip)), ['Only']);
  assert.deepStrictEqual(D.ankiConnectFields([], withClip), {});
});

test('the v5 template shows Subtitle 1, Subtitle 2 and the extra fields only when filled, and the source link stays', () => {
  const params = D.ankiNoteTypeParams();
  assert.deepStrictEqual([params.modelName, params.inOrderFields, params.isCloze], ['TripleSub Replay v5', D.TRIPLE_FIELDS, false]);
  const [card] = params.cardTemplates;
  assert.ok(card.Back.includes('{{Subtitle 1}}') && card.Back.includes('{{#Subtitle 2}}') && !card.Back.includes('{{Meaning}}'));
  for (const name of ['Text', 'Online Example', 'Source Title']) assert.ok(card.Back.includes(`{{#${name}}}`) && card.Back.includes(`{{/${name}}}`), name);
  assert.ok(card.Back.includes('{{Source}}') && card.Front.includes('{{Word}}') && card.Front.includes('{{Sentence}}'));
});

// A mock AnkiConnect: decks, note types with fields, the notes added, and every call it received.
function mockAnki({ decks = ['Default'], models = {}, canCreate = true, existingNotes = [] } = {}) {
  const state = { decks: [...decks], models: { ...models }, notes: [], calls: [] };
  const call = async (action, params = {}) => {
    state.calls.push([action, params]);
    switch (action) {
      case 'deckNames': return [...state.decks];
      case 'modelNames': return Object.keys(state.models);
      case 'modelFieldNames': return state.models[params.modelName];
      case 'createDeck':
        if (!canCreate) return 'AnkiConnect v.6'; // AnkiConnect Android answers an unknown action with its version text
        state.decks.push(params.deck);
        return 1;
      case 'createModel':
        if (!canCreate) return 'AnkiConnect v.6';
        state.models[params.modelName] = params.inOrderFields;
        return {};
      case 'addNote': {
        const key = `${params.note.modelName}|${params.note.fields[Object.keys(params.note.fields)[0]]}`;
        if (!params.note.options.allowDuplicate && (existingNotes.includes(key) || state.notes.some((n) => `${n.modelName}|${n.fields[Object.keys(n.fields)[0]]}` === key))) throw new Error('cannot create note because it is a duplicate');
        state.notes.push(params.note);
        return state.notes.length;
      }
      default: throw new Error(`unsupported action ${action}`);
    }
  };
  return { state, call };
}
const MUTATING = ['deleteDeck', 'deleteModel', 'renameModel', 'updateModelTemplates', 'updateModelStyling', 'updateNoteFields', 'changeDeck', 'removeEmptyNotes', 'deleteNotes'];

test('sending makes the deck and the v5 note type when they are missing, with both subtitle meanings and every sentence translation', async () => {
  const { state, call } = mockAnki();
  const result = await D.sendWordsToAnki(call, [german]);
  assert.deepStrictEqual([result.sent, result.skipped, result.deck, result.noteType], [1, 0, 'DualSub Replay', 'TripleSub Replay v5']);
  assert.deepStrictEqual(state.models['TripleSub Replay v5'], D.TRIPLE_FIELDS);
  const [note] = state.notes;
  assert.deepStrictEqual([note.deckName, note.modelName, note.tags], ['DualSub Replay', 'TripleSub Replay v5', ['DualSubReplay', 'yt_abcdefghijk']]);
  assert.deepStrictEqual(note.options, { allowDuplicate: false, duplicateScope: 'deck' });
  assert.strictEqual(note.fields['Subtitle 2'], 'مجروح شد');
  assert.ok(note.fields.Translation.includes('He takes care') && note.fields.Translation.includes('او از مجروحان'));
});

test('an existing user collection is never renamed, deleted, restyled or migrated', async () => {
  const mine = { Default: 1 };
  const { state, call } = mockAnki({ decks: ['Default', 'Mine', 'DualSub Replay'], models: { Basic: ['Front', 'Back'], 'TripleSub Replay v5': D.TRIPLE_FIELDS, 'TripleSub Replay v4': D.TRIPLE_V4_FIELDS } });
  await D.sendWordsToAnki(call, [german], { chosenDeck: 'Mine' });
  assert.ok(!state.calls.some(([action]) => MUTATING.includes(action)), state.calls.map((c) => c[0]).join());
  assert.ok(!state.calls.some(([action]) => action === 'createModel' || action === 'createDeck'), 'v5 and the deck exist: nothing is created');
  assert.strictEqual(state.notes[0].deckName, 'Mine');
  assert.deepStrictEqual(Object.keys(state.models).sort(), ['Basic', 'TripleSub Replay v4', 'TripleSub Replay v5']);
  assert.ok(mine);
});

test('a chosen deck that is gone falls back to the DualSub Replay deck, then to Default', async () => {
  const gone = mockAnki({ decks: ['Default', 'DualSub Replay'], models: { 'TripleSub Replay v5': D.TRIPLE_FIELDS } });
  await D.sendWordsToAnki(gone.call, [german], { chosenDeck: 'Not there' });
  assert.strictEqual(gone.state.notes[0].deckName, 'DualSub Replay');
  const android = mockAnki({ decks: ['Default'], models: { 'TripleSub Replay v4': D.TRIPLE_V4_FIELDS, Basic: ['Front', 'Back'] }, canCreate: false });
  const result = await D.sendWordsToAnki(android.call, [german]);
  assert.deepStrictEqual([result.deck, result.noteType], ['Default', 'TripleSub Replay v4']); // AnkiConnect Android cannot make decks or note types
  assert.strictEqual(android.state.notes[0].fields['Subtitle 2'], 'مجروح شد');
});

test('a collection with only v3 or only Basic still gets both meanings and both sentence translations', async () => {
  const v3 = mockAnki({ decks: ['Default'], models: { 'TripleSub Replay v3': D.TRIPLE_V3_FIELDS }, canCreate: false });
  await D.sendWordsToAnki(v3.call, [{ ...german, sourceTitle: 'T' }]);
  assert.strictEqual(v3.state.notes[0].modelName, 'TripleSub Replay v3');
  assert.ok(v3.state.notes[0].fields.Source.startsWith('T<br>'));
  const basic = mockAnki({ decks: ['Default'], models: { Basic: ['Front', 'Back'] }, canCreate: false });
  await D.sendWordsToAnki(basic.call, [german]);
  const { Front, Back } = basic.state.notes[0].fields;
  assert.ok(Front.includes('Verletzten') && Back.includes('injured') && Back.includes('مجروح شد') && Back.includes('او از مجروحان'));
});

test('a word is not sent twice: by id, by what was sent before, and by Anki\'s own duplicate check', async () => {
  const { state, call } = mockAnki({ models: { 'TripleSub Replay v5': D.TRIPLE_FIELDS }, existingNotes: ['TripleSub Replay v5|Haus'] });
  const sentBefore = new Set(['old']);
  const result = await D.sendWordsToAnki(call, [german, german, { ...german, id: 'old' }, { ...german, id: '2', word: 'Haus', sentence: 'Das Haus.' }], { wasSent: (id) => sentBefore.has(id) });
  // As Android counts: ids are distinct first (the copy of german is one word), "old" was sent before, Haus is already in Anki.
  assert.deepStrictEqual([result.sent, result.skipped], [1, 2]);
  assert.deepStrictEqual(result.ids, ['1', '2'], 'both are now in Anki and are remembered');
  assert.strictEqual(state.notes.length, 1);
  const again = await D.sendWordsToAnki(call, [german], { again: true });
  assert.strictEqual(again.sent, 1);
  assert.strictEqual(state.notes.at(-1).options.allowDuplicate, true, 'sending again is a second card on purpose');
});

test('a real AnkiConnect error is reported and nothing is marked sent', async () => {
  const { call } = mockAnki({ models: { 'TripleSub Replay v5': D.TRIPLE_FIELDS } });
  const broken = async (action, params) => {
    if (action === 'addNote') throw new Error('collection is not available');
    return call(action, params);
  };
  await assert.rejects(D.sendWordsToAnki(broken, [german]), /collection is not available/);
});

test('one card and a bulk send use the same field mapping', async () => {
  const one = mockAnki({ models: { 'TripleSub Replay v5': D.TRIPLE_FIELDS } });
  const bulk = mockAnki({ models: { 'TripleSub Replay v5': D.TRIPLE_FIELDS } });
  await D.sendWordsToAnki(one.call, [german]);
  await D.sendWordsToAnki(bulk.call, [{ ...german, id: 'x', word: 'Haus', sentence: 'Das Haus.' }, german]);
  assert.deepStrictEqual(bulk.state.notes.find((n) => n.fields.Word === 'Verletzten').fields, one.state.notes[0].fields);
});

test('a saved word in the browser reaches the same fields the phone would write', async () => {
  const saved = { id: 's', word: 'Verletzten', translation: 'injured', meaningTexts: { fa: 'مجروح شد' }, sentence: german.sentence, sentenceTr: german.translatedSentence, sentenceTranslations: german.sentenceTranslations,
    lang: 'de', target: 'en', videoId: 'abcdefghijk', time: 971, end: 974.5, notes: german.personalNotes, title: 'T' };
  const f = Object.fromEntries(D.TRIPLE_FIELDS.map((name, i) => [name, D.tripleNoteFields(D.androidWord(saved))[i]]));
  assert.deepStrictEqual([f['Subtitle 1'], f['Subtitle 2'], f.Text, f['Source Title']], ['injured', 'مجروح شد', fields(german).Text, 'T']);
  assert.strictEqual(f.Translation, fields(german).Translation);
  assert.strictEqual(f['Online Example'], '<a href="https://www.youtube.com/watch?v=abcdefghijk&amp;t=971s">YouTube 16:11-16:14</a>');
});
