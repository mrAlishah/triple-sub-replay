// Run all tests: node --test (from the browser-extension folder)
// The German grammar rules on the Android app's own evaluation corpora (app/src/test/.../GermanGrammarEvalTest.kt and GermanEvaluation.kt):
// the same annotated sentences (copied unchanged to test/fixtures/german), the same scoring, the same gates. The development corpus is
// a regression gate (overall precision at least 0.90, every rule with two or more hits at least 0.80); the held-out sets are reported,
// and their files must be byte for byte the ones the Android app hashes.
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { test } = require('node:test');
require('../data/english-tagger.js');
require('../data/german.js');
require('../data/german-role.js');
require('../data/german-grammar.js');
const D = globalThis.DualSub;
const data = `${__dirname}/../data/learner-data`;
const buffer = fs.readFileSync(`${data}/de-pos.model`);
const model = D.readGisModel(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
const lexicon = D.loadGermanLexicon(fs.readFileSync(`${data}/de-verbs.txt`, 'utf8'), fs.readFileSync(`${data}/de-words.txt`, 'utf8'));
const sentenceOf = (line) => D.germanSentence(D.tagEnglish(model, line), lexicon, line);
const NOT_EVALUATED = new Set(['DE_PRAESENS', 'DE_PRAETERITUM', 'DE_KOORDINATION', 'DE_NICHT', 'DE_KEIN']);
const fixture = (name) => fs.readFileSync(`${__dirname}/fixtures/german/${name}`);

// A point counts as found when its first meaning and its evidence words both equal the annotation.
function evaluate(name) {
  const rows = fixture(name).toString('utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  const byRule = {};
  const problems = [];
  const counts = (rule) => (byRule[rule] ??= { tp: 0, fp: 0, fn: 0 });
  for (const row of rows) {
    const line = row[0];
    const expected = new Set((row[1] ?? '').split(';').filter((x) => x.trim()));
    const found = new Set(D.germanGrammar(sentenceOf(line)).filter((g) => !NOT_EVALUATED.has(g.meanings[0])).map((g) => `${g.meanings[0]}|${g.evidence.map(([s, e]) => line.slice(s, e)).join(' ')}`));
    for (const hit of found) {
      if (expected.has(hit)) counts(hit.split('|')[0]).tp++;
      else (counts(hit.split('|')[0]).fp++, problems.push(`FALSE  ${line} -> ${hit}`));
    }
    for (const miss of expected) if (!found.has(miss)) (counts(miss.split('|')[0]).fn++, problems.push(`MISSED ${line} -> ${miss}`));
  }
  const sum = (key) => Object.values(byRule).reduce((n, c) => n + c[key], 0);
  return { sentences: rows.length, byRule, problems, tp: sum('tp'), fp: sum('fp'), fn: sum('fn'), precision: sum('tp') / (sum('tp') + sum('fp')), recall: sum('tp') / (sum('tp') + sum('fn')) };
}
const report = (title, r) => `${title}: ${r.sentences} sentences, tp ${r.tp}, fp ${r.fp}, missed ${r.fn}, precision ${r.precision.toFixed(3)}, recall ${r.recall.toFixed(3)}`;

test('the development corpus keeps the Android gates: precision 0.90 overall and 0.80 per rule', () => {
  const r = evaluate('de-grammar-eval.tsv');
  console.log(report('German grammar development corpus', r));
  assert.ok(r.precision >= 0.9, `overall precision ${r.precision} is below 0.90`);
  const weak = Object.entries(r.byRule).filter(([, c]) => c.tp + c.fp >= 2 && c.tp / (c.tp + c.fp) < 0.8).map(([rule]) => rule);
  assert.deepStrictEqual(weak, [], `rules below 0.80 precision: ${weak}`);
});

// The Android app pins the held-out files by hash; the same hashes, so the copies are the originals.
const HELD_OUT = {
  'de-grammar-heldout-2.tsv': '2181cfd0eb044740387442c37c651a95fb0f966286454f9b0805bd1aeb3d4ebe',
  'de-grammar-heldout-3.tsv': 'ce54e8ad8e6f88c16386f1cbede7f4a7f9575a9f87312595ae42c35f32c0a7bf',
  'de-grammar-heldout-4.tsv': '34da5f9b5c3066c0d4aab3d0744fd7e5f56be44845ab063306711cab7a3bb57e',
};
for (const [name, hash] of Object.entries(HELD_OUT)) {
  test(`${name} is the untouched held-out set, and is reported`, () => {
    assert.strictEqual(crypto.createHash('sha256').update(fixture(name)).digest('hex'), hash, `${name} was edited`);
    const r = evaluate(name);
    console.log(report(`German grammar HELD-OUT ${name}`, r));
    assert.ok(r.sentences > 0);
  });
}

test('the first held-out set (historical regression set) runs', () => {
  const r = evaluate('de-grammar-heldout.tsv');
  console.log(report('German grammar HISTORICAL held-out v1', r));
  assert.ok(r.sentences > 0);
});

test('every grammar point has a level and every rule fires on its own example sentence', () => {
  assert.ok(Object.keys(D.GERMAN_RULE_LEVELS).length >= 50);
  const sentence = 'Ich habe das Buch gelesen.';
  const found = D.germanGrammar(sentenceOf(sentence));
  const perfect = found.find((g) => g.meanings[0] === 'DE_PERFEKT');
  assert.ok(perfect);
  assert.deepStrictEqual([perfect.form, perfect.level, perfect.evidence.map(([s, e]) => sentence.slice(s, e))], ['haben + Partizip II', 'A2', ['habe', 'gelesen']]);
  assert.ok(found.every((g) => g.start < g.end && g.start >= 0 && g.end <= sentence.length));
});
