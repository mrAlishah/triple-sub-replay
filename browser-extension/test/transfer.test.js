// Run all tests: node --test (from the browser-extension folder)
// Saved words, JSON backup and Anki TSV against the Android app's formats. The fixtures are the Android tests' own
// (app/src/test/.../PracticeTransferTest.kt, SavedWordTest.kt and the real Anki 26.8 export copied to test/fixtures).
const assert = require('node:assert');
const fs = require('node:fs');
const { test } = require('node:test');
require('../data/words.js');
require('../data/vocabulary.js');
const D = globalThis.DualSub;
const pos = () => 'other';

// PracticeTransferTest's `word`, as the Android app writes it to a backup.
const androidFixture = {
  id: 'id', word: 'hello\t"世界"', wordLanguage: 'en', meaningLanguage: 'vi', meaning: 'xin chào\nnext', sentence: 'a sentence', translatedSentence: 'một câu',
  videoId: 'dQw4w9WgXcQ', startMs: 100, endMs: 200, translated: false, online: true, dueAt: 5000, intervalMs: 1000,
};
const backupOf = (...words) => JSON.stringify({ format: 'DualSubReplay', version: 1, words });
// A TripleSub word with everything Subtitle 2 adds: two meanings, two sentence translations, notes in Persian over several lines.
const full = {
  ...androidFixture, id: 'full', word: 'Haus', wordLanguage: 'de', meaningLanguage: 'en', meaning: 'house', reading: 'haʊs', sentence: 'Das Haus ist groß.',
  translatedSentence: 'The house is big.', sentenceTranslations: { fa: 'خانه بزرگ است.', es: 'La casa es grande.' }, meanings: { fa: 'خانه', es: 'casa' },
  personalNotes: 'خط اول\nخط دوم می‌خواهم', sourceTitle: 'Ein Titel', deck: 'Deutsch', dueAt: 9, intervalMs: 86_400_000,
};

test('Android JSON to Chrome and back keeps every field', () => {
  const { words, invalid } = D.parseBackup(backupOf(androidFixture), pos);
  assert.strictEqual(invalid, 0);
  assert.deepStrictEqual(JSON.parse(D.exportBackup(words)).words, [androidFixture]);
});

test('every Triple field survives Android to Chrome to Android, Persian and multiline text included', () => {
  const { words } = D.parseBackup(backupOf(full), pos);
  assert.deepStrictEqual(words[0].sentenceTranslations, full.sentenceTranslations);
  assert.deepStrictEqual(words[0].meaningTexts, full.meanings);
  assert.strictEqual(words[0].notes, full.personalNotes);
  assert.deepStrictEqual(JSON.parse(D.exportBackup(words)).words, [full]);
});

test('Chrome JSON is written in Android\'s field order, with null fields left out as org.json does', () => {
  const [word] = JSON.parse(D.exportBackup([{ ...D.parseBackup(backupOf(full), pos).words[0], reading: undefined, deck: undefined }])).words;
  const keys = Object.keys(word);
  const order = ['id', 'word', 'wordLanguage', 'meaningLanguage', 'meaning', 'sentence', 'translatedSentence', 'videoId', 'startMs', 'endMs', 'translated', 'online', 'dueAt', 'intervalMs', 'sentenceTranslations', 'meanings', 'personalNotes', 'sourceTitle'];
  assert.deepStrictEqual(keys, order);
  const bare = JSON.parse(D.exportBackup([{ id: 'b', word: 'w', translation: 'm', sentence: '', lang: 'en', target: 'fa', time: 0, end: 0 }])).words[0];
  assert.ok(!('reading' in bare) && !('deck' in bare) && !('videoId' in bare) && !('translatedSentence' in bare) && !('sentenceTranslations' in bare) && !('personalNotes' in bare));
});

test('a word saved in Chrome (Subtitle 2 included) exports every language it holds', () => {
  const chrome = {
    id: 'c1', word: 'Verletzten', translation: 'injured', meaningTexts: { fa: 'مجروح', es: 'herido' }, sentence: 'Er kümmert sich um die Verletzten.', sentenceTr: 'He takes care of the injured.',
    sentenceTranslations: { fa: 'او از مجروحان مراقبت می‌کند.' }, lang: 'de', target: 'en', videoId: 'abcdefghijk', title: 'T', time: 971, end: 974.5, dueAt: 3, intervalMs: 4, notes: 'a\nb',
  };
  const out = JSON.parse(D.exportBackup([chrome])).words[0];
  assert.deepStrictEqual([out.meaning, out.meanings, out.translatedSentence, out.sentenceTranslations, out.personalNotes, out.startMs, out.endMs, out.sourceTitle],
    ['injured', { fa: 'مجروح', es: 'herido' }, 'He takes care of the injured.', { fa: 'او از مجروحان مراقبت می‌کند.' }, 'a\nb', 971_000, 974_500, 'T']);
  const tsv = D.exportAnkiTsv([chrome]); // the Subtitle 2 cell holds a line break inside its quotes, so rows are not split on it
  assert.match(tsv, /"fa: او از مجروحان مراقبت می‌کند\."/);
  assert.match(tsv, /"fa: مجروح\nes: herido"/);
});

test('legacy records: upstream notes and third line, an older Chrome export, invalid and duplicate records', () => {
  const legacy = { ...androidFixture, id: 'old', notes: 'upstream note', thirdSentence: 'Dritter Satz', thirdLanguage: 'de' };
  const both = { ...androidFixture, id: 'both', thirdSentence: 'x', thirdLanguage: 'de', sentenceTranslations: { de: 'explicit wins' } };
  const bad = [{ ...androidFixture, id: 'a', meaning: '' }, { ...androidFixture, id: 'b', wordLanguage: 'english' }, { ...androidFixture, id: 'c', online: true, endMs: 100 }, { ...androidFixture, id: 'd', videoId: 'short' }, { ...androidFixture, id: 'e', dueAt: -1 }];
  const { words, invalid } = D.parseBackup(backupOf(legacy, both, ...bad, androidFixture, androidFixture), pos);
  assert.strictEqual(invalid, 5);
  assert.deepStrictEqual([words[0].notes, words[0].sentenceTranslations], ['upstream note', { de: 'Dritter Satz' }]);
  assert.deepStrictEqual(words[1].sentenceTranslations, { de: 'explicit wins' });
  const merged = D.mergeImport([], words);
  assert.strictEqual(merged.added, 3); // 'old', 'both' and one 'id'
  assert.strictEqual(merged.duplicates, 1); // the second 'id'
  assert.throws(() => D.parseBackup(backupOf().replace('"version":1', '"version":99'), pos), /Unsupported/);
});

test('review schedule and id of a saved word survive an import; an existing record is kept as it is', () => {
  const [incoming] = D.parseBackup(backupOf({ ...androidFixture, dueAt: 777, intervalMs: 888 }), pos).words;
  assert.deepStrictEqual([incoming.id, incoming.dueAt, incoming.intervalMs], ['id', 777, 888]);
  const saved = { ...incoming, translation: 'mine', notes: 'my note', dueAt: 1, intervalMs: 2 };
  const result = D.mergeImport([saved], [incoming]);
  assert.strictEqual(result.words[0].translation, 'mine');
  assert.strictEqual(result.words[0].notes, 'my note');
  assert.strictEqual(result.words[0].dueAt, 1);
});

const tsvExpected = [
  '#separator:Tab', '#html:false',
  '#columns:word\tsubtitle1\treading\twordLanguage\tsubtitle1Language\tsentence\ttranslatedSentence\tsource\tstartMs\tendMs\tsourceTitle\tsentenceTranslations\tsubtitle2\ttext\tdeck',
  ['"hello\t""世界"""', '"xin chào\nnext"', '""', '"en"', '"vi"', '"a sentence"', '"một câu"', '"https://www.youtube.com/watch?v=dQw4w9WgXcQ"', '"100"', '"200"', '""', '""', '""', '""', '""'].join('\t'),
].join('\n');

test('Anki TSV is exactly Android\'s: header, columns, every cell quoted, no trailing newline', () => {
  const [word] = D.parseBackup(backupOf(androidFixture), pos).words;
  assert.strictEqual(D.exportAnkiTsv([word]), tsvExpected);
});

test('Android TSV imports into Chrome with every field, and exports back unchanged', async () => {
  const { words, invalid } = await D.parseTsvTransfer(tsvExpected, pos, { wordLanguage: 'ja', meaningLanguage: 'en' });
  assert.strictEqual(invalid, 0);
  const [w] = words;
  assert.deepStrictEqual([w.word, w.translation, w.lang, w.target, w.sentence, w.sentenceTr, w.videoId, w.time, w.end], ['hello\t"世界"', 'xin chào\nnext', 'en', 'vi', 'a sentence', 'một câu', 'dQw4w9WgXcQ', 0.1, 0.2]);
  assert.match(w.id, /^[0-9a-f]{64}$/); // Android's id for an imported row: the SHA-256 of its identity
  assert.strictEqual(D.exportAnkiTsv(words), tsvExpected);
  // The same file again finds the saved word by its identity, so nothing is added twice.
  const again = await D.parseTsvTransfer(tsvExpected, pos, {}, words);
  assert.strictEqual(D.mergeImport(words, again.words).added, 0);
});

test('TSV carries both meanings, both sentence translations, Persian text and multiline notes both ways', async () => {
  const [word] = D.parseBackup(backupOf(full), pos).words;
  const tsv = D.exportAnkiTsv([word]);
  const [back] = (await D.parseTsvTransfer(tsv, pos)).words;
  assert.deepStrictEqual(back.sentenceTranslations, full.sentenceTranslations);
  assert.deepStrictEqual(back.meaningTexts, full.meanings);
  assert.strictEqual(back.notes, 'خط اول\nخط دوم می‌خواهم');
  assert.deepStrictEqual([back.title, back.deck, back.reading], ['Ein Titel', 'Deutsch', 'haʊs']);
  assert.strictEqual(D.encodeLanguageMap({ fa: 'خانه\nبزرگ', ar: 'بيت' }), 'fa: خانه بزرگ\nar: بيت'); // line breaks inside a text become spaces
  assert.deepStrictEqual(D.decodeLanguageMap('fa: x\nbad line\nxx-: y\nen: '), { fa: 'x' });
});

test('older TSV headers still import: meaning, meanings and desc; a header with only word and meaning', async () => {
  const old = '#separator:Tab\n#html:false\n#columns:word\tmeaning\tmeanings\tdesc\n"Haus"\t"house"\t"fa: خانه"\t"note"';
  const [w] = (await D.parseTsvTransfer(old, pos, { wordLanguage: 'en', meaningLanguage: 'vi' })).words;
  assert.deepStrictEqual([w.translation, w.meaningTexts, w.notes, w.lang, w.target], ['house', { fa: 'خانه' }, 'note', 'en', 'vi']);
  const [plain] = (await D.parseTsvTransfer('#separator:Tab\n#html:false\n#columns:word\tmeaning\n"Haus"\t"house"', pos, { wordLanguage: 'en', meaningLanguage: 'vi' })).words;
  assert.strictEqual(plain.sentenceTranslations, undefined);
  // The earlier extension's own export (notes and one third line).
  const earlier = '#columns:word\tmeaning\treading\twordLanguage\tmeaningLanguage\tsentence\ttranslatedSentence\tsource\tstartMs\tendMs\tdeck\tsourceTitle\tnotes\tthirdSentence\tthirdLanguage\n"Haus"\t"house"\t""\t"de"\t"en"\t"Das Haus."\t""\t""\t"0"\t"0"\t""\t""\t"n"\t"La casa"\t"es"';
  const [e] = (await D.parseTsvTransfer(earlier, pos)).words;
  assert.deepStrictEqual([e.notes, e.sentenceTranslations], ['n', { es: 'La casa' }]);
});

test('the real Anki 26.8 export of the Android tests imports; hash words are not comments; bad rows are counted', async () => {
  const text = fs.readFileSync(`${__dirname}/fixtures/anki-26.8-export.tsv`, 'utf8');
  const result = await D.parseTsvTransfer(text, pos, { wordLanguage: 'en', meaningLanguage: 'vi' });
  assert.strictEqual(result.invalid, 0);
  assert.deepStrictEqual([result.words[0].word, result.words[0].translation, result.words[0].videoId], ['hello\t"世界"', 'xin chào next', 'dQw4w9WgXcQ']); // Anki flattens line breaks
  const [hash] = (await D.parseTsvTransfer(D.exportAnkiTsv([{ id: 'h', word: '#tag', translation: 'm', sentence: 's', lang: 'en', target: 'vi', time: 0, end: 0 }]), pos)).words;
  assert.strictEqual(hash.word, '#tag');
  const rows = await D.parseTsvTransfer('hello\tmeaning\n\tmissing\nonly-one', pos, { wordLanguage: 'en', meaningLanguage: 'vi' });
  assert.deepStrictEqual([rows.words.length, rows.invalid], [1, 2]);
  await assert.rejects(D.parseTsvTransfer('"unfinished', pos), /Unclosed quote/);
});

test('saving a word again keeps what was saved: schedule, notes, earlier translations; new languages are added', () => {
  const old = { id: 'x', word: 'Haus', added: 5, dueAt: 100, intervalMs: 200, notes: 'my note', title: 'Old title', deck: 'Mine', sentenceTranslations: { fa: 'old fa' }, meaningTexts: { fa: 'old', es: 'casa' } };
  const next = { id: 'x', word: 'Haus', translation: 'house', notes: '', title: '', sentenceTranslations: { fa: 'new fa', es: 'nueva' }, meaningTexts: { fa: 'new', it: 'casa' } };
  const merged = D.mergeResaved(old, next);
  assert.deepStrictEqual([merged.added, merged.dueAt, merged.intervalMs, merged.notes, merged.title, merged.deck], [5, 100, 200, 'my note', 'Old title', 'Mine']);
  assert.deepStrictEqual(merged.sentenceTranslations, { fa: 'old fa', es: 'nueva' }); // Android: the stored translation wins
  assert.deepStrictEqual(merged.meaningTexts, { fa: 'new', es: 'casa', it: 'casa' }); // Android: the new meaning wins
});

test('word ids follow Android: spelling variants of a Persian word are one id, and the video, line and languages tell words apart', async () => {
  const id = (word, lang = 'fa', into = 'en', video = 'abcdefghijk', start = 1000, end = 2000) => D.androidWordId(word, lang, into, video, start, end);
  assert.strictEqual(await id('كتاب'), await id('کتاب')); // Arabic kaf
  assert.strictEqual(await id('می‌خواهم'), await id('می‌خواهم')); // the zero-width non-joiner stays part of the word
  assert.notStrictEqual(await id('می‌خواهم'), await id('میخواهم'));
  assert.strictEqual(await id('Haus', 'de'), await id('haus', 'de')); // other languages: case-insensitive
  assert.notStrictEqual(await id('Haus', 'de'), await id('Haus', 'de', 'fa'));
  assert.notStrictEqual(await id('Haus', 'de', 'en', 'abcdefghijk', 1000, 2000), await id('Haus', 'de', 'en', 'abcdefghijk', 1000, 3000));
  assert.match(await id('Haus', 'de'), /^[0-9a-f]{64}$/);
});

test('saved words keep older records readable: ids, review fields and the dictionary meanings list', async () => {
  const store = { words: [{ word: 'old', sentence: 'An old one.', translation: 't', meanings: [{ pos: 'noun', defs: ['x'] }] }] };
  globalThis.chrome = { storage: { local: { get: async () => ({ words: store.words }), set: async (v) => Object.assign(store, v) } } };
  const saved = await D.saveWord({ word: 'new', pos: 'other', translation: 'n', meanings: [], meaningTexts: { fa: 'تازه' }, sentence: 'A new one.', sentenceTr: '', lang: 'en', target: 'de', videoId: 'abcdefghijk', title: 'T', time: 1, end: 2 });
  assert.match(saved.id, /^[0-9a-f]{64}$/);
  const all = await D.savedWords();
  assert.deepStrictEqual(all.map((w) => w.word), ['new', 'old']);
  assert.deepStrictEqual(all[1].meanings, [{ pos: 'noun', defs: ['x'] }]); // the list of dictionary definitions is untouched
  assert.strictEqual(all[1].id, 'old\nAn old one.'); // an earlier record keeps the id it always had
  const again = await D.saveWord({ ...saved, id: undefined, translation: 'n2', meaningTexts: { es: 'nuevo' } });
  assert.deepStrictEqual(again.meaningTexts, { fa: 'تازه', es: 'nuevo' });
  assert.strictEqual((await D.savedWords()).length, 2);
  delete globalThis.chrome;
});
