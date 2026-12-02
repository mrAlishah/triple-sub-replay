// Run all tests: node --test (from the browser-extension folder)
// The German lexicon and conjugation rules against Wiktionary's own forms: the Android app's GermanLexiconTest, same golden files
// (test/fixtures/german, copied from app/src/test/resources), same thresholds.
const assert = require('node:assert');
const fs = require('node:fs');
const { test } = require('node:test');
require('../data/german.js');
const D = globalThis.DualSub;
const root = `${__dirname}/..`;
const lexicon = D.loadGermanLexicon(fs.readFileSync(`${root}/data/learner-data/de-verbs.txt`, 'utf8'), fs.readFileSync(`${root}/data/learner-data/de-words.txt`, 'utf8'));
const golden = (name) =>
  fs.readFileSync(`${__dirname}/fixtures/german/${name}`, 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
const TENSES = { pres: 'PRESENT', prat: 'PRETERITE', k1: 'SUBJUNCTIVE_I', k2: 'SUBJUNCTIVE_II', imp: 'IMPERATIVE', pa1: 'PARTICIPLE_I', pa2: 'PARTICIPLE_II', inf: 'INFINITIVE' };
const cellOf = (code) => {
  const prefix = Object.keys(TENSES).find((p) => code.startsWith(p));
  const rest = code.slice(prefix.length);
  return rest ? { tense: TENSES[prefix], person: Number(rest[0]), plural: rest[1] === 'p' } : { tense: TENSES[prefix], person: 0, plural: false };
};
const same = (a, b) => a.tense === b.tense && a.person === b.person && a.plural === b.plural;
const has = (word, lemma, cell) => lexicon.verbReadings(word).some((r) => r.verb.infinitive === lemma && same(r.cell, cell));

test('the lexicon loads the verbs, nouns and adjectives', () => {
  assert.ok(lexicon.verbs.size > 600 && lexicon.nouns.size > 300);
  assert.ok(lexicon.nouns.has('Haus') && lexicon.verbs.has('gehen') && lexicon.isAdjectiveLemma('alt'));
});

test('conjugation reproduces Wiktionary\'s tables (at least 97%, as Android)', () => {
  const rows = golden('de-verbs-golden.tsv');
  let matched = 0;
  for (const [lemma, code, form] of rows) {
    const verb = lexicon.verbs.get(lemma);
    const cell = cellOf(code);
    const key = D.germanCellKey(cell.tense, cell.person, cell.plural);
    const generated = cell.person > 0 ? verb.attached.get(key) : verb.forms.get(key)?.set;
    if (generated && generated.has(form)) matched++;
  }
  assert.ok(matched / rows.length >= 0.97, `only ${((matched / rows.length) * 100).toFixed(1)}% of ${rows.length}`);
});

test('noun forms are known with their cases (at least 95%, as Android)', () => {
  const rows = golden('de-nouns-golden.tsv');
  let matched = 0;
  for (const [lemma, code, form] of rows) {
    const kase = D.GERMAN_CASES.find((c) => c.slice(0, 3).toLowerCase() === code.slice(0, 3));
    const plural = code.endsWith('p');
    if (lexicon.nounReadings(form).some((r) => r.noun.lemma === lemma && r.plural === plural && r.cases.has(kase))) matched++;
  }
  assert.ok(matched / rows.length >= 0.95, `only ${((matched / rows.length) * 100).toFixed(1)}% of ${rows.length}`);
});

test('common verb forms have their lemma and cell; unknown words have none', () => {
  assert.ok(has('gehe', 'gehen', { tense: 'PRESENT', person: 1, plural: false }));
  assert.ok(has('gehe', 'gehen', { tense: 'SUBJUNCTIVE_I', person: 1, plural: false }), 'gehe is also Konjunktiv I');
  assert.ok(has('gegangen', 'gehen', { tense: 'PARTICIPLE_II', person: 0, plural: false }));
  assert.ok(has('hätte', 'haben', { tense: 'SUBJUNCTIVE_II', person: 1, plural: false }));
  assert.ok(has('hätte', 'haben', { tense: 'SUBJUNCTIVE_II', person: 3, plural: false }));
  assert.ok(has('wissen', 'wissen', { tense: 'INFINITIVE', person: 0, plural: false }));
  assert.ok(has('ist', 'sein', { tense: 'PRESENT', person: 3, plural: false }));
  assert.ok(has('aufgestanden', 'aufstehen', { tense: 'PARTICIPLE_II', person: 0, plural: false }));
  assert.ok(has('Gibst', 'geben', { tense: 'PRESENT', person: 2, plural: false }));
  assert.deepStrictEqual([lexicon.verbReadings('Xyzzy').length, lexicon.verbReadings('').length], [0, 0]);
});

test('separable verbs come with their prefix attached or not', () => {
  const detached = lexicon.verbReadings('stehe').filter((r) => r.verb.infinitive === 'aufstehen');
  assert.ok(detached.length && detached.every((r) => !r.attached));
  assert.ok(lexicon.verbReadings('aufsteht').filter((r) => r.verb.infinitive === 'aufstehen').some((r) => r.attached && r.cell.code === 'pres3s'));
});

test('nouns and adjectives keep every reading', () => {
  const man = lexicon.nounReadings('Männer');
  assert.strictEqual(man.length, 1);
  assert.strictEqual(man[0].noun.lemma, 'Mann');
  assert.ok(man[0].plural && man[0].cases.has('GENITIVE') && !man[0].cases.has('DATIVE'));
  assert.deepStrictEqual([...lexicon.nounReadings('Männern')[0].cases], ['DATIVE']);
  const boy = lexicon.nounReadings('Jungen').find((r) => r.noun.lemma === 'Junge');
  assert.ok(boy.cases.has('ACCUSATIVE') || boy.plural);
  assert.ok(lexicon.adjectiveReadings('älteren').some((r) => r.adjective.lemma === 'alt' && r.degree === 'COMPARATIVE'));
  assert.ok(lexicon.adjectiveReadings('alten').some((r) => r.adjective.lemma === 'alt' && r.degree === 'POSITIVE'));
  assert.strictEqual(lexicon.nounReadings('xyz').length, 0);
});

test('every generated verb form analyses back to its lemma and cell (at least 98%, as Android)', () => {
  const rows = golden('de-verbs-golden.tsv');
  let found = 0;
  for (const [lemma, code, form] of rows) if (has(form, lemma, cellOf(code))) found++;
  assert.ok(found / rows.length >= 0.98, `only ${((found / rows.length) * 100).toFixed(1)}% of ${rows.length}`);
});

test('a conjugation has its tables: present, preterite, perfect and pluperfect, with reflexive and separable verbs', () => {
  const gehen = D.germanConjugation(lexicon.verbs.get('gehen'), lexicon);
  assert.deepStrictEqual(gehen.tables.map((t) => t.tense), ['PRESENT', 'PRETERITE', 'PERFECT', 'PLUPERFECT']);
  assert.strictEqual(gehen.kind, 'STRONG');
  assert.deepStrictEqual(gehen.tables[0].rows[2], { pronoun: 'er/sie/es', forms: ['geht'] });
  assert.deepStrictEqual(gehen.tables[2].rows[0].forms, ['bin gegangen']);
  const aufstehen = D.germanConjugation(lexicon.verbs.get('aufstehen'), lexicon);
  assert.strictEqual(aufstehen.tables[0].rows[0].forms[0], 'stehe auf');
  assert.strictEqual(D.germanVerbKind(lexicon.verbs.get('können')), 'MODAL');
  assert.strictEqual(D.germanVerbKind(lexicon.verbs.get('sein')), 'AUXILIARY');
});
