// Run all tests: node --test (from the browser-extension folder)
// German in context with the bundled OpenNLP model and lexicon: the Android app's GermanMorphologyTest and GermanWordRoleTest, ported
// assertion for assertion (same sentences, same expected tags, roles and cases).
const assert = require('node:assert');
const fs = require('node:fs');
const { test } = require('node:test');
require('../data/english-tagger.js');
require('../data/german.js');
require('../data/german-role.js');
const D = globalThis.DualSub;
const data = `${__dirname}/../data/learner-data`;
const buffer = fs.readFileSync(`${data}/de-pos.model`);
const model = D.readGisModel(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
const lexicon = D.loadGermanLexicon(fs.readFileSync(`${data}/de-verbs.txt`, 'utf8'), fs.readFileSync(`${data}/de-words.txt`, 'utf8'));
const sentenceOf = (line) => D.germanSentence(D.tagEnglish(model, line), lexicon, line);
const words = (line) => D.tagEnglish(model, line).filter((t) => t.isWord).map((t) => ({ text: t.text, start: t.start, end: t.start + t.text.length, partOfSpeech: D.germanPartOfSpeech(t.tag) }));
const partOfSpeech = (line, word) => words(line).find((t) => t.text === word).partOfSpeech;
const roleOf = (line, word, occurrence = 0) => {
  let from = -1;
  for (let i = 0; i <= occurrence; i++) from = line.indexOf(word, from + 1);
  assert.ok(from >= 0, `${word} not in ${line}`);
  return D.germanWordRole(sentenceOf(line), from, from + word.length);
};
const cases = (...c) => new Set(c);

test('every category is tagged in context (GermanMorphologyTest)', () => {
  const line = 'Ich gehe mit dem Mann in das große Haus, weil er ein schönes Buch liest.';
  const expected = { Ich: 'pronoun', gehe: 'verb', mit: 'preposition', dem: 'particle', Mann: 'noun', große: 'adjective', Haus: 'noun', weil: 'conjunction', er: 'pronoun', ein: 'particle', schönes: 'adjective', Buch: 'noun', liest: 'verb' };
  const got = Object.fromEntries(words(line).filter((t) => t.text in expected).map((t) => [t.text, t.partOfSpeech]));
  assert.deepStrictEqual(got, expected);
  assert.strictEqual(partOfSpeech('Das Essen schmeckt gut, aber wir müssen auch arbeiten.', 'auch'), 'adverb');
  assert.strictEqual(partOfSpeech('Das Essen schmeckt gut, aber wir müssen auch arbeiten.', 'aber'), 'conjunction');
});

test('the same spelling is tagged by its context', () => {
  assert.strictEqual(partOfSpeech('Wir essen das Essen.', 'essen'), 'verb');
  assert.strictEqual(partOfSpeech('Wir essen das Essen.', 'Essen'), 'noun');
  assert.strictEqual(partOfSpeech('Ich weiß, dass das Haus groß ist.', 'dass'), 'conjunction');
  assert.strictEqual(partOfSpeech('Ich weiß, dass das Haus groß ist.', 'das'), 'particle');
});

test('umlauts, eszett and capitals keep exact offsets; hyphenated compounds stay one word', () => {
  const line = 'Die Größe des Fußballs ist wichtig.';
  const tokens = words(line);
  assert.deepStrictEqual(tokens.map((t) => t.text), ['Die', 'Größe', 'des', 'Fußballs', 'ist', 'wichtig']);
  for (const t of tokens) assert.strictEqual(line.slice(t.start, t.end), t.text);
  assert.strictEqual(tokens.find((t) => t.text === 'Größe').partOfSpeech, 'noun');
  assert.strictEqual(tokens.find((t) => t.text === 'wichtig').partOfSpeech, 'adjective');
  assert.deepStrictEqual(words('Schick mir die E-Mail, bitte.').map((t) => t.text), ['Schick', 'mir', 'die', 'E-Mail', 'bitte']);
  for (const [text, word] of [["Geht's dir gut?", "Geht's"], ["Wir hören Rock'n'Roll heute.", "Rock'n'Roll"], ['Das ist O’Neils Haus.', 'O’Neils']]) assert.ok(words(text).some((t) => t.text === word), word);
});

test('word boundaries are the spaced-language tokenizer\'s (the same words as DualSub.tokens)', () => {
  require('../data/words.js');
  for (const line of ["Geht's dir gut?", "Wir hören Rock'n'Roll heute.", 'Schick mir die E-Mail, bitte.', 'Die Größe des Fußballs ist wichtig.', 'Auf- und Abbau, 3,5 Prozent -- fertig!']) {
    assert.deepStrictEqual(words(line).map((t) => t.text), D.tokens(line, 'de').filter((t) => t.word).map((t) => t.text), line);
  }
});

test('tags match Apache OpenNLP 2.5.4\'s own POSTaggerME on the same model (the Android reference)', () => {
  const reference = {
    'Ich gehe mit dem Mann in das große Haus , weil er ein schönes Buch liest .': 'PRON VERB ADP DET NOUN ADP DET ADJ NOUN PUNCT SCONJ PRON DET ADJ NOUN VERB PUNCT',
    'Das Essen schmeckt gut , aber wir müssen auch arbeiten .': 'DET NOUN VERB ADJ PUNCT CCONJ PRON AUX ADV VERB PUNCT',
    'Er liest die Zeitung . Sie liest gern .': 'PRON VERB DET NOUN PUNCT PRON ADV ADV PUNCT',
    'Die Mädchen aus Österreich spielen draußen , doch die Straße ist nass .': 'DET NOUN ADP PROPN VERB ADV PUNCT ADV DET NOUN AUX SCONJ PUNCT',
  };
  for (const [line, tags] of Object.entries(reference)) assert.deepStrictEqual(D.tagEnglish(model, line).map((t) => t.tag), tags.split(' '), line);
});

test('universal tags map onto the existing categories', () => {
  const expected = { NOUN: 'noun', PROPN: 'noun', VERB: 'verb', AUX: 'verb', ADJ: 'adjective', ADV: 'adverb', PRON: 'pronoun', ADP: 'preposition', CCONJ: 'conjunction', SCONJ: 'conjunction', DET: 'particle', PART: 'particle', NUM: 'other', X: 'other' };
  for (const [tag, part] of Object.entries(expected)) assert.strictEqual(D.germanPartOfSpeech(tag), part, tag);
});

test('attributive adjectives explain their ending', () => {
  const strong = roleOf('Ich trinke kalten Tee.', 'kalten');
  assert.deepStrictEqual([strong.role, strong.declension, strong.ending, strong.target, strong.cases.has('ACCUSATIVE')], ['ADJECTIVE_ATTRIBUTIVE', 'STRONG', 'en', 'Tee', true]);
  const weak = roleOf('Der alte Mann kommt.', 'alte');
  assert.strictEqual(weak.declension, 'WEAK');
  assert.deepStrictEqual(weak.cases, cases('NOMINATIVE'));
  assert.strictEqual(roleOf('Ein alter Mann kommt.', 'alter').declension, 'MIXED');
  const neuter = roleOf('Das ist ein schönes Haus.', 'schönes');
  assert.deepStrictEqual([neuter.ending, neuter.target], ['es', 'Haus']);
  const dative = roleOf('Wir wohnen mit einem schönen Haus.', 'schönen');
  assert.deepStrictEqual([dative.role, dative.declension], ['ADJECTIVE_ATTRIBUTIVE', 'MIXED']);
  assert.deepStrictEqual(dative.cases, cases('DATIVE'));
});

test('predicative and adverbial adjectives carry no ending; true adverbs are told apart', () => {
  const predicative = roleOf('Das Haus ist schön.', 'schön');
  assert.deepStrictEqual([predicative.role, predicative.target], ['ADJECTIVE_PREDICATIVE', 'ist']);
  const adverbial = roleOf('Er fährt schnell.', 'schnell');
  assert.deepStrictEqual([adverbial.role, adverbial.target], ['ADJECTIVE_ADVERBIAL', 'fährt']);
  const time = roleOf('Heute gehe ich nach Hause.', 'Heute');
  assert.deepStrictEqual([time.role, time.adverbKind, time.verbSecond, time.comparable], ['ADVERB', 'TIME', true, false]);
  assert.strictEqual(roleOf('Dort wohnt meine Schwester.', 'Dort').adverbKind, 'PLACE');
  assert.strictEqual(roleOf('Ich komme trotzdem.', 'trotzdem').adverbKind, 'CONNECTIVE');
  assert.strictEqual(roleOf('Ich bin leider krank.', 'leider').comparable, false);
  assert.strictEqual(roleOf('Ich esse gern Brot.', 'gern').comparable, true);
  const degree = roleOf('Er arbeitet sehr schnell.', 'sehr');
  assert.deepStrictEqual([degree.role, degree.target], ['DEGREE_WORD', 'schnell']);
  assert.strictEqual(roleOf('Er arbeitet sehr schnell.', 'schnell').role, 'ADJECTIVE_ADVERBIAL');
});

test('personal pronouns get person, number, case and function', () => {
  const dative = roleOf('Er hilft mir.', 'mir');
  assert.deepStrictEqual([dative.role, dative.person, dative.plural, dative.function, dative.governor], ['PERSONAL_PRONOUN', 1, false, 'DATIVE_OBJECT', 'helfen']);
  assert.deepStrictEqual(dative.cases, cases('DATIVE'));
  const accusative = roleOf('Ich sehe ihn.', 'ihn');
  assert.deepStrictEqual([accusative.person, accusative.function], [3, 'DIRECT_OBJECT']);
  assert.deepStrictEqual(accusative.genders, new Set(['MASCULINE']));
  assert.strictEqual(roleOf('Er hilft mir.', 'Er').function, 'SUBJECT');
  const after = roleOf('Ich gehe mit ihm.', 'ihm');
  assert.deepStrictEqual([after.function, after.governor], ['AFTER_PREPOSITION', 'mit']);
  assert.deepStrictEqual(after.cases, cases('DATIVE'));
  assert.strictEqual(roleOf('Ich freue mich.', 'mich').role, 'REFLEXIVE_PRONOUN');
  assert.strictEqual(roleOf('Er freut sich.', 'sich').role, 'REFLEXIVE_PRONOUN');
  assert.strictEqual(roleOf('Er sieht mich.', 'mich').role, 'PERSONAL_PRONOUN');
});

test('ambiguous pronouns are never stated with false confidence', () => {
  const sie = roleOf('Sie kommen morgen.', 'Sie');
  assert.deepStrictEqual([sie.role, sie.plural], ['PERSONAL_PRONOUN', true]);
  const open = roleOf('Wir sehen sie.', 'sie');
  assert.ok(open.tentative || (open.cases.size === 1 && open.cases.has('ACCUSATIVE')));
  const ihr = roleOf('Ich helfe ihr.', 'ihr');
  assert.ok(ihr.tentative || ihr.cases.has('DATIVE'));
  assert.deepStrictEqual(roleOf('Er hilft uns.', 'uns').cases, cases('DATIVE'));
});

test('relative pronouns point back and get their case; articles are declined by their noun', () => {
  const relative = roleOf('Das ist der Mann, den ich kenne.', 'den');
  assert.deepStrictEqual([relative.role, relative.governor, relative.verbLast], ['RELATIVE_PRONOUN', 'Mann', true]);
  assert.deepStrictEqual(relative.cases, cases('ACCUSATIVE'));
  assert.strictEqual(roleOf('Ich kenne den Mann.', 'den').role, 'DEFINITE_ARTICLE');
  const dativeArticle = roleOf('Ich helfe dem Mann.', 'dem');
  assert.deepStrictEqual([dativeArticle.role, dativeArticle.target], ['DEFINITE_ARTICLE', 'Mann']);
  assert.deepStrictEqual(dativeArticle.cases, cases('DATIVE'));
  assert.deepStrictEqual(roleOf('Das Haus des Mannes ist alt.', 'des').cases, cases('GENITIVE'));
  const indefinite = roleOf('Das ist ein guter Freund.', 'ein');
  assert.deepStrictEqual([indefinite.role, indefinite.declension], ['INDEFINITE_ARTICLE', 'MIXED']);
  assert.strictEqual(roleOf('Das ist mein Freund.', 'mein').role, 'POSSESSIVE');
  assert.strictEqual(roleOf('Ich habe keine Zeit.', 'keine').role, 'NEGATIVE_ARTICLE');
});

test('prepositions give their case; two-way prepositions follow the governed phrase; a verb-fixed preposition is not two-way', () => {
  const mit = roleOf('Ich fahre mit meinem Freund.', 'mit');
  assert.deepStrictEqual([mit.role, mit.government, mit.target], ['PREPOSITION', 'DATIVE', 'Freund']);
  assert.deepStrictEqual(roleOf('Das Buch liegt auf den Tisch.', 'auf').cases, cases('ACCUSATIVE'));
  const dative = roleOf('Das Buch liegt auf dem Tisch.', 'auf');
  assert.deepStrictEqual([dative.government], ['TWO_WAY']);
  assert.deepStrictEqual(dative.cases, cases('DATIVE'));
  const fixed = roleOf('Ich warte auf den Bus.', 'auf');
  assert.deepStrictEqual([fixed.fixedWith, fixed.government], ['warten', null]);
  assert.deepStrictEqual(fixed.cases, cases('ACCUSATIVE'));
});

test('conjunctions tell where the verb goes; ambiguous words without their structure get no role', () => {
  const weil = roleOf('Ich bleibe, weil ich krank bin.', 'weil');
  assert.deepStrictEqual([weil.role, weil.verbLast, weil.target], ['SUBORDINATOR', true, 'sein']);
  assert.strictEqual(roleOf('Ich bleibe, obwohl es regnet.', 'obwohl').role, 'SUBORDINATOR');
  const und = roleOf('Ich bleibe und du gehst.', 'und');
  assert.deepStrictEqual([und.role, und.verbLast], ['COORDINATOR', false]);
  assert.strictEqual(roleOf('Da wohnt meine Schwester.', 'Da').role, 'ADVERB');
  const zu = roleOf('Er hofft, dich zu sehen.', 'zu');
  assert.deepStrictEqual([zu.role, zu.target], ['INFINITIVE_ZU', 'sehen']);
  assert.strictEqual(roleOf('Das ist zu teuer.', 'zu').role, 'DEGREE_WORD');
  const nicht = roleOf('Ich weiß es nicht.', 'nicht');
  assert.deepStrictEqual([nicht.role, nicht.adverbKind], ['ADVERB', 'NEGATION']);
  assert.strictEqual(roleOf('Das ist ja gut.', 'ja').adverbKind, 'ATTITUDE');
  assert.strictEqual(roleOf('Komm doch mit!', 'doch').adverbKind, 'ATTITUDE');
});

test('a word the tagger calls no verb is never given a verb reading or a table', () => {
  for (const [line, word] of [['Ich bleibe heute zu Hause.', 'heute'], ['Das Haus ist schön.', 'schön'], ['Er läuft schnell.', 'schnell']]) {
    const from = line.indexOf(word);
    const s = sentenceOf(line);
    assert.strictEqual(D.germanWordDetails(s, from, from + word.length)?.verb ?? null, null, `${word} got a verb`);
    assert.strictEqual(D.germanSelectionConjugation(s, lexicon, from, from + word.length), null, `${word} got a table`);
  }
  const line = 'Ich lese ein Buch.';
  assert.ok(D.germanSelectionConjugation(sentenceOf(line), lexicon, line.indexOf('lese'), line.indexOf('lese') + 4));
});

test('the same form gets another role in another sentence', () => {
  assert.strictEqual(roleOf('Der Mann kommt.', 'Der').role, 'DEFINITE_ARTICLE');
  assert.strictEqual(roleOf('Der Mann, der dort steht, ist alt.', 'der').role, 'RELATIVE_PRONOUN');
  assert.strictEqual(roleOf('Ich gehe in die Schule.', 'in').role, 'PREPOSITION');
  assert.deepStrictEqual(roleOf('Ich bin in der Schule.', 'in', 1)?.cases ?? roleOf('Ich bin in der Schule.', 'in').cases, cases('DATIVE'));
  assert.strictEqual(roleOf('Ein schönes Haus.', 'schönes').role, 'ADJECTIVE_ATTRIBUTIVE');
  assert.strictEqual(roleOf('Das Haus ist schön.', 'schön').role, 'ADJECTIVE_PREDICATIVE');
  assert.strictEqual(roleOf('Er läuft schnell.', 'schnell').role, 'ADJECTIVE_ADVERBIAL');
  assert.strictEqual(roleOf('Er sagt, dass er kommt.', 'dass').role, 'SUBORDINATOR');
  assert.strictEqual(roleOf('Ich komme, aber er bleibt.', 'aber').role, 'COORDINATOR');
});

test('finite verbs and auxiliaries get their tense from their sentence', () => {
  const placed = (line, word) => D.germanSelectionConjugation(sentenceOf(line), lexicon, line.indexOf(word), line.indexOf(word) + word.length);
  assert.strictEqual(placed('Ich habe es gesehen.', 'habe').conjugation.verb.infinitive, 'haben');
  assert.strictEqual(placed('Ich habe es gesehen.', 'habe').tense, 'PRESENT');
  assert.strictEqual(placed('Ich habe es gesehen.', 'gesehen').conjugation.verb.infinitive, 'sehen');
  assert.strictEqual(placed('Ich habe es gesehen.', 'gesehen').tense, 'PERFECT');
  assert.strictEqual(placed('Er sah den Mann.', 'sah').tense, 'PRETERITE');
  assert.strictEqual(placed('Ich kann schwimmen.', 'kann').conjugation.verb.infinitive, 'können');
});

test('punctuation, long lines and unknown words are safe', () => {
  assert.strictEqual(D.germanWordRole(sentenceOf('Hallo, wie geht es dir?'), 0, 0), null);
  assert.ok(roleOf('Hallo, wie geht es dir?', 'dir'));
  assert.strictEqual(roleOf('Xyzzy plugh.', 'Xyzzy'), null);
  const long = 'Obwohl es heute sehr kalt war, sind wir mit unseren Freunden, die schon lange hier wohnen, spazieren gegangen.';
  assert.strictEqual(roleOf(long, 'Obwohl').role, 'SUBORDINATOR');
  assert.strictEqual(roleOf(long, 'die').role, 'RELATIVE_PRONOUN');
  assert.strictEqual(roleOf('Die kleine Katze schläft.', 'kleine').role, 'ADJECTIVE_ATTRIBUTIVE');
});
