// Run all tests: node --test (from the browser-extension folder)
// The full backup (data/full-backup.js): words in the Android format plus a section for settings, the translator, source titles and
// Anki-sent state. API keys stay out unless asked for. Older files and the words-only readers keep working. A restore checks the
// whole file first and is all or nothing.
const assert = require('node:assert');
const fs = require('node:fs');
const { test, beforeEach, afterEach } = require('node:test');
require('../data/words.js');
require('../data/vocabulary.js');
require('../data/full-backup.js');
const D = globalThis.DualSub;
const pos = () => 'other';

// chrome.storage with get(null | key | keys | defaults), set and remove over plain objects; [failOn] makes a set throw.
const area = (data, failOn) => ({
  get: async (keys) => {
    if (keys == null) return structuredClone(data);
    if (typeof keys === 'string') keys = [keys];
    if (Array.isArray(keys)) return structuredClone(Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])));
    return structuredClone({ ...keys, ...Object.fromEntries(Object.keys(keys).filter((k) => k in data).map((k) => [k, data[k]])) });
  },
  set: async (values) => {
    if (failOn && failOn(values, data)) throw new Error('quota exceeded');
    Object.assign(data, structuredClone(values));
  },
  remove: async (keys) => [].concat(keys).forEach((k) => delete data[k]),
});
let sync;
let local;
const install = (syncData, localData, { failSync, failLocal } = {}) => {
  sync = syncData;
  local = localData;
  globalThis.chrome = { storage: { sync: area(sync, failSync), local: area(local, failLocal) } };
};
afterEach(() => delete globalThis.chrome);

const word = (id, extra = {}) => ({
  id, word: `w${id}`, translation: 'm', meanings: [], sentence: 's', sentenceTr: '', lang: 'en', target: 'fa', videoId: 'dQw4w9WgXcQ', title: '', time: 1, end: 2,
  added: 1, dueAt: 0, intervalMs: 0, ...extra,
});
const settings = () => ({
  target: 'fa', translator: 'ai', slots: { second: { lang: 'fa' }, third: { lang: 'es' } }, overlay: { size: 3 }, blurTranslations: true, shortcuts: false,
});
const state = () => ({
  words: [word('a'), word('b')], videoTitles: { dQw4w9WgXcQ: 'A title' }, ankiSent: { a: true }, ankiDeck: 'Deutsch',
  ai: { service: 'gemini', model: 'gemini-flash-lite-latest', key: 'SECRET-KEY-123' },
});
const withSection = (section, words = [word('c')]) => JSON.stringify({ ...JSON.parse(D.exportBackup(words)), tripleSubExtension: section });
const goodSection = () => ({ version: 1, settings: { translator: 'ai' }, videoTitles: {}, ankiSent: [], ankiDeck: '' });

beforeEach(() => install(settings(), state()));

test('the file is an ordinary Android backup with one extra section', async () => {
  const json = JSON.parse(await D.exportFullBackup());
  assert.deepStrictEqual(Object.keys(json), ['format', 'version', 'words', 'tripleSubExtension']);
  assert.strictEqual(json.format, 'DualSubReplay');
  assert.strictEqual(json.version, 1);
  assert.strictEqual(json.words.length, 2);
  assert.deepStrictEqual(json.tripleSubExtension.settings, settings());
  assert.deepStrictEqual(json.tripleSubExtension.videoTitles, { dQw4w9WgXcQ: 'A title' });
  assert.deepStrictEqual(json.tripleSubExtension.ankiSent, ['a']);
  assert.strictEqual(json.tripleSubExtension.ankiDeck, 'Deutsch');
});

test('the AI key is never in the file by default, and is there only when asked for', async () => {
  const plain = await D.exportFullBackup();
  assert.ok(!plain.includes('SECRET-KEY-123') && !/"key"/.test(plain));
  assert.deepStrictEqual(JSON.parse(plain).tripleSubExtension.ai, { service: 'gemini', model: 'gemini-flash-lite-latest' });
  const withKey = JSON.parse(await D.exportFullBackup({ includeAiKey: true }));
  assert.strictEqual(withKey.tripleSubExtension.ai.key, 'SECRET-KEY-123');
});

test('older readers still read a full file: the extension\'s own words parser and the fields Android reads', async () => {
  const text = await D.exportFullBackup({ includeAiKey: true });
  const { words, invalid } = D.parseBackup(text, pos);
  assert.strictEqual(invalid, 0);
  assert.deepStrictEqual(words.map((w) => w.id).sort(), ['a', 'b']);
  const json = JSON.parse(text);
  // Android's PracticeTransfer reads getString("format"), getInt("version") and getJSONArray("words"), nothing else.
  assert.ok(json.format === 'DualSubReplay' && json.version === 1 && Array.isArray(json.words));
});

test('a value a restore would refuse is never exported, so a file always restores', async () => {
  install({ ...settings(), translator: 'weird', target: 'zh_CN', slots: { huge: 'x'.repeat(9000) } }, { ...state(), videoTitles: { notAnId: 'x', dQw4w9WgXcQ: 'ok' } });
  const section = JSON.parse(await D.exportFullBackup()).tripleSubExtension;
  assert.ok(!('translator' in section.settings) && !('target' in section.settings) && !('slots' in section.settings));
  assert.deepStrictEqual(section.videoTitles, { dQw4w9WgXcQ: 'ok' });
  const text = await D.exportFullBackup();
  install({}, {});
  await D.importFullBackup(text, pos, {});
  assert.strictEqual(local.words.length, 2);
});

test('a full backup restores everything onto a fresh install, except the key it did not carry', async () => {
  const text = await D.exportFullBackup();
  install({}, {});
  const result = await D.importFullBackup(text, pos, {});
  assert.strictEqual(result.added, 2);
  assert.deepStrictEqual(sync, settings());
  assert.deepStrictEqual(local.videoTitles, { dQw4w9WgXcQ: 'A title' });
  assert.deepStrictEqual(local.ankiSent, { a: true });
  assert.strictEqual(local.ankiDeck, 'Deutsch');
  assert.deepStrictEqual(local.ai, { service: 'gemini', model: 'gemini-flash-lite-latest' });
  assert.ok(!JSON.stringify(local).includes('SECRET-KEY-123'));
  assert.deepStrictEqual(result.restored, { section: true, settings: 6, titles: 1, ankiSent: 1, ankiDeck: true, ai: true });
});

test('a backup made with the key restores it', async () => {
  const text = await D.exportFullBackup({ includeAiKey: true });
  install({}, {});
  await D.importFullBackup(text, pos, {});
  assert.strictEqual(local.ai.key, 'SECRET-KEY-123');
});

test('what is already here is kept: saved words, titles, the Anki deck and an AI connection; settings are replaced', async () => {
  const text = await D.exportFullBackup({ includeAiKey: true });
  install({ target: 'de', translator: 'google' }, {
    words: [word('a', { translation: 'mine' })], videoTitles: { dQw4w9WgXcQ: 'My title' }, ankiSent: { z: true }, ankiDeck: 'Mine',
    ai: { service: 'openai', model: 'm', key: 'OTHER-KEY' },
  });
  const result = await D.importFullBackup(text, pos, {});
  assert.strictEqual(result.added, 1);
  assert.strictEqual(result.duplicates, 1);
  assert.strictEqual(local.words.find((w) => w.id === 'a').translation, 'mine');
  assert.deepStrictEqual(local.videoTitles, { dQw4w9WgXcQ: 'My title' });
  assert.deepStrictEqual(local.ankiSent, { z: true, a: true });
  assert.strictEqual(local.ankiDeck, 'Mine');
  assert.deepStrictEqual(local.ai, { service: 'openai', model: 'm', key: 'OTHER-KEY' });
  assert.deepStrictEqual(sync, settings());
});

test('a plain backup from before the full backup, or from the Android app, imports as words and touches nothing else', async () => {
  const before = structuredClone({ sync, local });
  const result = await D.importFullBackup(D.exportBackup([word('c')]), pos, {});
  assert.strictEqual(result.added, 1);
  assert.strictEqual(result.restored.section, false);
  assert.deepStrictEqual(sync, before.sync);
  assert.deepStrictEqual({ ...local, words: undefined }, { ...before.local, words: undefined });
});

test('a plain words file keeps upstream\'s rule: a damaged record is skipped and counted', async () => {
  const json = JSON.parse(D.exportBackup([word('c')]));
  json.words.push({ id: 'broken' });
  const result = await D.importFullBackup(JSON.stringify(json), pos, {});
  assert.strictEqual(result.added, 1);
  assert.strictEqual(result.invalid, 1);
});

// ---- all or nothing ----

const unchanged = async (text, message) => {
  const before = structuredClone({ sync, local });
  await assert.rejects(D.importFullBackup(text, pos, {}), (error) => error instanceof D.FullBackupError && /Nothing was changed/.test(error.message) && message.test(error.message));
  assert.deepStrictEqual({ sync, local }, before, 'a refused file changes nothing at all, not even the words list');
};

test('a file that is no backup is refused and changes nothing', async () => {
  await unchanged('{"format":"Other"}', /Unsupported backup/);
  await unchanged('{"format":"DualSubReplay","version":2,"words":[]}', /Unsupported backup/);
  await unchanged('{"format":"DualSubReplay"', /./);
});

test('a text that is not JSON is read as a tab file, as in upstream, and with no valid rows adds nothing', async () => {
  const before = structuredClone({ sync, local });
  const result = await D.importFullBackup('not json', pos, {});
  assert.strictEqual(result.added, 0);
  assert.strictEqual(result.restored.section, false);
  assert.deepStrictEqual(sync, before.sync);
  assert.deepStrictEqual({ ...local, words: undefined }, { ...before.local, words: undefined });
  assert.deepStrictEqual(local.words.map((w) => w.id), ['a', 'b']);
});

test('any damaged part refuses the whole file: no word, setting, title, mark or connection is written', async () => {
  const damaged = [
    [{ ...goodSection(), settings: { translator: 'evil' } }, /"translator"/],
    [{ ...goodSection(), settings: { target: { x: 1 } } }, /"target"/],
    [{ ...goodSection(), settings: { blurTranslations: 'yes' } }, /"blurTranslations"/],
    [{ ...goodSection(), settings: { slots: [1, 2] } }, /"slots"/],
    [{ ...goodSection(), settings: { overlay: { huge: 'x'.repeat(9000) } } }, /"overlay"/],
    [{ ...goodSection(), settings: 'x' }, /settings/],
    [{ ...goodSection(), videoTitles: { notAnId: 'x' } }, /source title/],
    [{ ...goodSection(), videoTitles: { dQw4w9WgXcQ: 42 } }, /source title/],
    [{ ...goodSection(), ankiSent: ['fine', 7] }, /Anki-sent/],
    [{ ...goodSection(), ankiSent: ['x'.repeat(200)] }, /Anki-sent/],
    [{ ...goodSection(), ankiDeck: 12 }, /Anki deck/],
    [{ ...goodSection(), ai: { service: 'Not Valid!', key: 'k' } }, /AI connection/],
    [{ ...goodSection(), ai: { service: 'gemini', key: 12 } }, /AI connection/],
    ['not an object', /damaged/],
  ];
  for (const [section, message] of damaged) await unchanged(withSection(section), message);
});

test('a section from another version of the extension is refused rather than half read', async () => {
  await unchanged(withSection({ ...goodSection(), version: 2 }), /different version/);
  await unchanged(withSection({ ...goodSection(), version: undefined }), /different version/);
});

test('a full backup with a damaged word is refused whole', async () => {
  const json = JSON.parse(withSection(goodSection()));
  json.words.push({ id: 'broken' });
  await unchanged(JSON.stringify(json), /1 saved words in this backup are damaged/);
});

test('if a write fails after others succeeded, everything it touched is put back, including keys that did not exist', async () => {
  const text = await D.exportFullBackup({ includeAiKey: true });
  // The settings are written first and the local data second: fail the second.
  const firstCall = () => { let calls = 0; return () => ++calls === 1; };
  install({ target: 'de' }, { words: [word('z')], ankiDeck: 'Mine' }, { failLocal: firstCall() });
  const before = structuredClone({ sync, local });
  await assert.rejects(D.importFullBackup(text, pos, {}), (error) => error instanceof D.FullBackupError && /put back as it was/.test(error.message));
  assert.deepStrictEqual({ sync, local }, before);
  // And the settings write failing leaves the words alone.
  install({ target: 'de' }, { words: [word('z')] }, { failSync: firstCall() });
  const second = structuredClone({ sync, local });
  await assert.rejects(D.importFullBackup(text, pos, {}), /put back as it was/);
  assert.deepStrictEqual({ sync, local }, second);
});

test('if the undo itself fails, the message says so', async () => {
  const text = await D.exportFullBackup();
  install({}, { words: [word('z')] }, { failLocal: () => true });
  await assert.rejects(D.importFullBackup(text, pos, {}), /could not put everything back/);
});

test('the Saved words page loads the logic before the buttons, warns about the key and starts with the box unticked', () => {
  const html = fs.readFileSync(`${__dirname}/../ui/saved-words.html`, 'utf8');
  for (const id of ['export-full', 'import-full', 'import-full-file', 'full-include-key', 'full-key-warning']) assert.match(html, new RegExp(`id="${id}"`));
  assert.ok(html.indexOf('../data/full-backup.js') > html.indexOf('../data/vocabulary.js'));
  assert.ok(html.indexOf('src="full-backup.js"') > html.indexOf('src="saved-words.js"'));
  assert.ok(!/id="full-include-key"[^>]*checked/.test(html), 'the key box starts unticked');
  assert.match(html, /id="full-key-warning"[^>]*hidden/);
  assert.match(html, /contains your AI API key as plain text/);
  const page = fs.readFileSync(`${__dirname}/../ui/full-backup.js`, 'utf8');
  assert.match(page, /-CONTAINS-AI-KEY/);
  assert.match(page, /full-key-warning/);
});
