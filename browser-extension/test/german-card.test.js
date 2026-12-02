// Run all tests: node --test (from the browser-extension folder)
// What the card says about German words (the Android card's wording from data/german-text.js), and the rules for what saving a word keeps.
const assert = require('node:assert');
const fs = require('node:fs');
const { test } = require('node:test');
require('../data/languages.js');
require('../data/language-codes.js');
require('../data/slots.js');
require('../data/english-tagger.js');
require('../data/german.js');
require('../data/german-role.js');
require('../data/german-grammar.js');
require('../data/german-text.js');
require('../data/german-card.js');
require('../data/word-save.js');
const D = globalThis.DualSub;
const data = `${__dirname}/../data/learner-data`;
const buffer = fs.readFileSync(`${data}/de-pos.model`);
const model = D.readGisModel(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
const lexicon = D.loadGermanLexicon(fs.readFileSync(`${data}/de-verbs.txt`, 'utf8'), fs.readFileSync(`${data}/de-words.txt`, 'utf8'));
const help = (line, word, occurrence = 0) => {
  let from = -1;
  for (let i = 0; i <= occurrence; i++) from = line.indexOf(word, from + 1);
  return D.germanWordHelp(D.germanSentence(D.tagEnglish(model, line), lexicon, line), lexicon, from, from + word.length);
};

test('strings from the Android app are filled in like Android does', () => {
  assert.strictEqual(D.germanText('german_word_lemma', 'haben'), 'Dictionary form: haben');
  assert.strictEqual(D.germanText('german_feature_singular', 'Akkusativ', 'm.'), 'Akkusativ Sg. m.');
  assert.strictEqual(D.germanText('no_such_string'), '');
  assert.strictEqual(Object.keys(D.GERMAN_GRAMMAR_TEXT).length, 57);
  for (const meaning of Object.keys(D.GERMAN_RULE_LEVELS)) assert.ok(D.GERMAN_GRAMMAR_TEXT[meaning], `${meaning} has a text`);
});

test('a noun card has gender, article, plural, genitive and the case it has in its phrase', () => {
  const card = help('Ich habe gestern einen alten Freund besucht.', 'Freund');
  const text = card.formLines.join('\n');
  assert.match(text, /Noun, masculine/);
  assert.match(text, /der Freund/);
  assert.match(text, /Freunde/);
  assert.match(text, /Genitiv: Freundes/);
  assert.match(text, /Akkusativ Sg\. m\./);
  assert.strictEqual(card.base, 'Freund');
  assert.ok(card.grammar.points.some((p) => /Adjektivendung/.test(p.form)));
});

test('a verb card has the dictionary form, the tense in the sentence, the Perfekt point and four tables with this form marked', () => {
  const card = help('Ich habe gestern einen alten Freund besucht.', 'habe');
  assert.match(card.formLines.join('\n'), /Dictionary form: haben/);
  assert.match(card.formLines.join('\n'), /Präsens · 1\. Person Singular/);
  assert.ok(card.grammar.own && card.grammar.points.some((p) => /Partizip II/.test(p.form) && /Perfekt/.test(p.text)));
  const tables = card.conjugation.tables.map((t) => t.label);
  assert.deepStrictEqual(tables, ['Präsens', 'Präteritum', 'Perfekt', 'Plusquamperfekt']);
  assert.strictEqual(card.conjugation.selectedTense, 'PRESENT');
  assert.strictEqual(card.conjugation.selectedRow, 0);
  assert.deepStrictEqual(card.conjugation.tables[0].rows[0], { pronoun: 'ich', forms: ['habe'] });
});

test('a word the line gives a job to has its role explained, and what is open is said so', () => {
  const rel = help('Das ist der Mann, den ich kenne.', 'den').role;
  assert.match(rel.title, /Relative pronoun/);
  assert.match(rel.title, /Akkusativ/);
  assert.ok(rel.lines.length > 0);
  const sie = help('Wir sehen sie.', 'sie').role;
  assert.ok(sie.tentative === null || typeof sie.tentative === 'string');
  assert.match(help('Ich fahre mit meinem Freund.', 'mit').role.title, /Preposition/);
  assert.strictEqual(help('Xyzzy plugh.', 'Xyzzy').role, null);
});

test('words the tagger calls no verb get no conjugation, and the whole sentence is listed when the word is in no point', () => {
  assert.strictEqual(help('Ich bleibe heute zu Hause.', 'heute').conjugation, null);
  const card = help('Das Haus ist schön.', 'Haus');
  assert.strictEqual(card.grammar.own, false);
  assert.ok(card.grammar.points.length > 0, 'the points of the whole sentence');
});

test('a reflexive verb shows its tables with the pronoun, and a separable one with its prefix', () => {
  const reflexive = help('Ich freue mich.', 'freue').conjugation;
  assert.ok(reflexive.reflexive && reflexive.tables[0].rows[0].forms[0].includes('mich'));
  const separable = help('Wir stehen früh auf.', 'stehen').conjugation;
  assert.ok(separable.tables[0].rows[3].forms[0].endsWith(' auf'));
});

test('what saving a word keeps: the meaning languages of every other subtitle that is on, and real sentence texts only', () => {
  const code = D.targetCode;
  // Caption German, Subtitle 1 Persian, Subtitle 2 English: a German word gets Persian as its main meaning and English as an extra.
  assert.deepStrictEqual(D.extraMeaningLanguages('de', 'fa', 'de', ['fa', 'en'], code), ['en']);
  // A word of the Persian line: its meaning is German (the caption language), plus English.
  assert.deepStrictEqual(D.extraMeaningLanguages('fa', 'de', 'de', ['fa', 'en'], code), ['en']);
  // A word of the English line: German is the main meaning, Persian the extra.
  assert.deepStrictEqual(D.extraMeaningLanguages('en', 'de', 'de', ['fa', 'en'], code), ['fa']);
  // Only one translation on: no extras beyond the caption language, which is the word's own.
  assert.deepStrictEqual(D.extraMeaningLanguages('de', 'fa', 'de', ['fa'], code), []);
  const line = { text: 'Hallo.', trs: { fa: 'سلام.', en: '  ', es: 'Hola.' } };
  const texts = D.savedSentenceTexts(line, 'fa', ['fa', 'en', 'es'], D.lineTranslation);
  assert.deepStrictEqual(texts, { sentenceTr: 'سلام.', sentenceTranslations: { es: 'Hola.' } }); // blank English is left out
  assert.deepStrictEqual(D.savedSentenceTexts({ text: 'x' }, 'fa', ['fa'], D.lineTranslation), { sentenceTr: '', sentenceTranslations: {} });
  assert.strictEqual(D.realMeaning({ texts: ['  Haus '] }), 'Haus');
  for (const bad of [{ error: 'Translation failed' }, { texts: [''] }, { texts: [] }, {}, null, { texts: [null] }]) assert.strictEqual(D.realMeaning(bad), '', JSON.stringify(bad));
});
