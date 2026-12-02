// Run all tests: node --test (from the browser-extension folder)
// The source filter against Android's SourceFilter.kt, the page-title capture, and the title in JSON, TSV and the Anki fields.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
require('../data/words.js');
require('../data/vocabulary.js');
require('../data/anki.js');
const D = globalThis.DualSub;
const pos = () => 'other';

const word = (over) => ({ id: over.word, word: 'w', lang: 'en', target: 'fa', translation: 'm', sentence: 's', time: 1, end: 2, videoId: '', title: '', ...over });

test('a page title becomes a source title: no suffix, no notification count, never "YouTube" alone', () => {
  assert.strictEqual(D.sourceTitleFromPage('Me at the zoo - YouTube'), 'Me at the zoo');
  assert.strictEqual(D.sourceTitleFromPage('(3) Me  at\tthe zoo - YouTube'), 'Me at the zoo');
  assert.strictEqual(D.sourceTitleFromPage('YouTube'), '');
  assert.strictEqual(D.sourceTitleFromPage(''), '');
  assert.strictEqual(D.sourceTitleFromPage('x'.repeat(300)).length, 200);
});

test('a source is the video id, else the title, else unknown', () => {
  assert.strictEqual(D.sourceKeyOf(word({ videoId: 'abc', title: 'A' })), 'v:abc');
  assert.strictEqual(D.sourceKeyOf(word({ title: '  Ärger  ' })), 't:ärger');
  assert.strictEqual(D.sourceKeyOf(word({})), '');
});

test('options: videos with one title stay apart, a renamed video stays together, unknown is last', () => {
  const words = [
    word({ word: 'a', videoId: 'v1', title: 'Same' }), word({ word: 'b', videoId: 'v2', title: 'same' }),
    word({ word: 'c', videoId: 'v3', title: 'Old name' }), word({ word: 'd', videoId: 'v3', title: 'New name' }), word({ word: 'e', videoId: 'v3', title: 'New name' }),
    word({ word: 'f', title: 'Imported' }), word({ word: 'g' }), word({ word: 'h', videoId: 'v4' }),
  ];
  const options = D.sourceOptionsOf(words);
  assert.deepStrictEqual(options.map((o) => [o.key, o.title, o.count, o.sharesTitle]), [
    ['t:imported', 'Imported', 1, false], ['v:v3', 'New name', 3, false], ['v:v1', 'Same', 1, true], ['v:v2', 'same', 1, true], ['v:v4', null, 1, false], ['', null, 1, false],
  ]);
  assert.deepStrictEqual(D.filterSourceOptions(options, 'sAm').map((o) => o.key), ['v:v1', 'v:v2']);
  assert.strictEqual(D.filterSourceOptions(options, '  ').length, options.length);
});

test('the source filter keeps All sources, one source or the unknown group, and combines with a search', () => {
  const words = [word({ word: 'a', videoId: 'v1', title: 'One' }), word({ word: 'b', videoId: 'v2', title: 'One' }), word({ word: 'c' })];
  assert.strictEqual(words.filter((w) => D.sourceMatches(w, null)).length, 3);
  assert.deepStrictEqual(words.filter((w) => D.sourceMatches(w, 'v:v2')).map((w) => w.word), ['b']);
  assert.deepStrictEqual(words.filter((w) => D.sourceMatches(w, '')).map((w) => w.word), ['c']);
  assert.deepStrictEqual(words.filter((w) => D.sourceMatches(w, 'v:v1') && w.word.includes('b')), []);
});

test('the source title survives a re-save that has none, and a legacy record stays without one', async () => {
  const stored = {};
  globalThis.chrome = { storage: { local: { get: async (k) => (typeof k === 'string' ? { [k]: stored[k] } : { words: stored.words }), set: async (o) => Object.assign(stored, o) } } };
  const first = { word: 'zoo', lang: 'en', target: 'fa', translation: 'باغ وحش', sentence: 'At the zoo.', videoId: 'jNQXAC9IVRw', title: 'Me at the zoo', time: 1, end: 3 };
  await D.saveWord(first);
  await D.saveWord({ ...first, title: '' });
  const [saved] = await D.savedWords();
  assert.strictEqual(saved.title, 'Me at the zoo');
  const merged = D.mergeResaved(D.androidWord({ ...saved, title: '' }), D.androidWord(saved));
  assert.ok(merged);
  delete globalThis.chrome;
});

test('the title reaches JSON, TSV and the Anki Source Title field, and comes back on import', async () => {
  const w = word({ word: 'zoo', videoId: 'jNQXAC9IVRw', title: 'Me at the zoo', time: 1, end: 3 });
  const json = JSON.parse(D.exportBackup([w])).words[0];
  assert.strictEqual(json.sourceTitle, 'Me at the zoo');
  assert.strictEqual(D.parseBackup(D.exportBackup([w]), pos).words[0].title, 'Me at the zoo');
  const tsv = D.exportAnkiTsv([w]);
  assert.strictEqual((await D.parseTsvTransfer(tsv, pos, { wordLanguage: 'en', meaningLanguage: 'fa' })).words[0].title, 'Me at the zoo');
  assert.ok(D.tripleNoteFields(D.androidWord(w)).includes('Me at the zoo'));
  assert.strictEqual(JSON.parse(D.exportBackup([word({ word: 'old' })])).words[0].sourceTitle, undefined); // never invented
});

test('the saved words page has a source picker and no whole-row replay remains in the watch page', () => {
  const root = path.join(__dirname, '..');
  const page = fs.readFileSync(path.join(root, 'ui/saved-words.js'), 'utf8');
  assert.ok(page.includes('sourceOptionsOf') && page.includes('sourceMatches'));
  const content = fs.readFileSync(path.join(root, 'ui/content.js'), 'utf8');
  assert.ok(!/row\.onclick|overlay\.onclick/.test(content));
  assert.ok(content.includes('replayOrPause'));
  assert.ok(!/dualsub-tagged/.test(content));
});

// ---- Editable source title (Android's ManualVideoTitles + retitleVideo) ----
const memory = () => {
  const stored = {};
  globalThis.chrome = { storage: { local: { get: async (k) => (typeof k === 'string' ? { [k]: stored[k] } : { ...stored }), set: async (o) => Object.assign(stored, o) } } };
  return stored;
};
const zoo = { word: 'zoo', lang: 'en', target: 'fa', translation: 'باغ وحش', sentence: 'At the zoo.', sentenceTr: 'در باغ وحش.', sentenceTranslations: { en: 'x' }, meaningTexts: { de: 'Zoo' }, notes: 'my note', videoId: 'jNQXAC9IVRw', title: 'Original title', time: 1, end: 3 };
const other = { ...zoo, word: 'cat', sentence: 'A cat.', videoId: 'dQw4w9WgXcQ', title: 'Original title', time: 5, end: 6 };

test('a typed title retitles that video\'s words only and keeps ids, notes, meanings and the review schedule', async () => {
  memory();
  const a = await D.saveWord(zoo);
  await D.saveWord(other);
  await D.updateWord(a.id, { dueAt: 123456, intervalMs: 999 });
  assert.strictEqual(await D.setVideoTitle('jNQXAC9IVRw', '  My   own\ntitle '), 'My own title');
  const words = await D.savedWords();
  const mine = words.find((w) => w.id === a.id);
  assert.deepStrictEqual([mine.title, mine.notes, mine.translation, mine.sentenceTr, mine.dueAt, mine.intervalMs, mine.videoId, mine.time], ['My own title', 'my note', 'باغ وحش', 'در باغ وحش.', 123456, 999, 'jNQXAC9IVRw', 1]);
  assert.deepStrictEqual(mine.meaningTexts, { de: 'Zoo' });
  assert.strictEqual(words.find((w) => w.word === 'cat').title, 'Original title'); // another video is untouched
  assert.strictEqual(words.length, 2);
  delete globalThis.chrome;
});

test('titles are per video id, survive in storage, and a blank title or a bad id is refused', async () => {
  memory();
  await D.setVideoTitle('jNQXAC9IVRw', 'One');
  await D.setVideoTitle('dQw4w9WgXcQ', 'Two');
  assert.deepStrictEqual(await D.videoTitles(), { jNQXAC9IVRw: 'One', dQw4w9WgXcQ: 'Two' });
  assert.strictEqual(await D.setVideoTitle('jNQXAC9IVRw', '   '), null);
  assert.strictEqual(await D.setVideoTitle('bad', 'x'), null);
  assert.strictEqual((await D.videoTitles()).jNQXAC9IVRw, 'One');
  delete globalThis.chrome;
});

test('reset forgets the typed title and gives the words the video\'s own title', async () => {
  memory();
  await D.saveWord(zoo);
  await D.setVideoTitle('jNQXAC9IVRw', 'Mine');
  await D.resetVideoTitle('jNQXAC9IVRw', 'Original title');
  assert.deepStrictEqual(await D.videoTitles(), {});
  assert.strictEqual((await D.savedWords())[0].title, 'Original title');
  delete globalThis.chrome;
});

test('a word saved after the edit carries the typed title and is the same record on re-save; applying titles repairs other words', async () => {
  const stored = memory();
  const first = await D.saveWord(zoo);
  await D.setVideoTitle('jNQXAC9IVRw', 'Mine');
  await D.saveWord({ ...zoo, title: 'Mine' });
  assert.strictEqual((await D.savedWords()).length, 1);
  stored.words = [{ ...(await D.savedWords())[0], title: 'Imported old title' }, { ...first, id: 'legacy', videoId: '', title: 'No video' }];
  assert.strictEqual(await D.applyVideoTitles(), 1);
  const words = await D.savedWords();
  assert.strictEqual(words[0].title, 'Mine');
  assert.strictEqual(words[1].title, 'No video'); // a legacy word without a video id is not retitled
  assert.strictEqual(await D.applyVideoTitles(), 0);
  delete globalThis.chrome;
});

test('after an edit the source filter has one group for the video, and JSON, TSV and Anki carry the new title', async () => {
  memory();
  await D.saveWord(zoo);
  await D.saveWord({ ...zoo, word: 'bear', sentence: 'A bear.', time: 7, end: 8, title: 'Different older title' });
  await D.setVideoTitle('jNQXAC9IVRw', 'Zoo trip');
  const words = await D.savedWords();
  const options = D.sourceOptionsOf(words);
  assert.deepStrictEqual(options.map((o) => [o.key, o.title, o.count]), [['v:jNQXAC9IVRw', 'Zoo trip', 2]]);
  assert.ok(words.filter((w) => D.sourceMatches(w, 'v:jNQXAC9IVRw')).length === 2);
  assert.ok(JSON.parse(D.exportBackup(words)).words.every((w) => w.sourceTitle === 'Zoo trip'));
  assert.ok(D.exportAnkiTsv(words).split('Zoo trip').length - 1 >= 2);
  assert.ok(D.tripleNoteFields(D.androidWord(words[0])).includes('Zoo trip'));
  delete globalThis.chrome;
});

test('the panel header has the title field, keeps keys away from the page and never translates or plays', () => {
  const content = fs.readFileSync(path.join(__dirname, '../ui/content.js'), 'utf8');
  const field = content.slice(content.indexOf('function titleControls'), content.indexOf('chrome.storage.local.get(\'videoTitles\''));
  assert.ok(/stopPropagation/.test(field) && /'keydown', 'keyup', 'keypress'/.test(field));
  assert.ok(!/translateAll|ensureTranslations|replay|\.play\(|\.pause\(/.test(field));
  const css = fs.readFileSync(path.join(__dirname, '../ui/content.css'), 'utf8');
  assert.ok(css.includes('.dualsub-source-input'));
});
