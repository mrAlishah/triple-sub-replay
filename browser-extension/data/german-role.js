// What a tapped German word is doing in its sentence (pronoun, article, preposition, adverb, ...), and which table and row of its
// conjugation a tapped verb form belongs to. Ports of the Android app's data/GermanWordRole.kt and the selection part of
// GermanConjugationTable.kt, rule for rule. Depends on data/german.js. No DOM.

// Roles are strings: PERSONAL_PRONOUN REFLEXIVE_PRONOUN RELATIVE_PRONOUN DEMONSTRATIVE_PRONOUN INDEFINITE_PRONOUN INTERROGATIVE
// DEFINITE_ARTICLE INDEFINITE_ARTICLE NEGATIVE_ARTICLE POSSESSIVE DEMONSTRATIVE_DETERMINER OTHER_DETERMINER PREPOSITION COORDINATOR
// SUBORDINATOR ADVERB DEGREE_WORD ADJECTIVE_ATTRIBUTIVE ADJECTIVE_PREDICATIVE ADJECTIVE_ADVERBIAL INFINITIVE_ZU.

// Verbs with a fixed preposition and the case it takes: infinitive (without sich), preposition, case.
const GERMAN_VERB_PREPOSITIONS = [
  ['warten', 'auf', 'ACCUSATIVE'], ['denken', 'an', 'ACCUSATIVE'], ['glauben', 'an', 'ACCUSATIVE'], ['hoffen', 'auf', 'ACCUSATIVE'], ['achten', 'auf', 'ACCUSATIVE'],
  ['antworten', 'auf', 'ACCUSATIVE'], ['freuen', 'auf', 'ACCUSATIVE'], ['freuen', 'über', 'ACCUSATIVE'], ['interessieren', 'für', 'ACCUSATIVE'], ['ärgern', 'über', 'ACCUSATIVE'],
  ['erinnern', 'an', 'ACCUSATIVE'], ['kümmern', 'um', 'ACCUSATIVE'], ['vorbereiten', 'auf', 'ACCUSATIVE'], ['bewerben', 'um', 'ACCUSATIVE'], ['verlieben', 'in', 'ACCUSATIVE'],
  ['danken', 'für', 'ACCUSATIVE'], ['sorgen', 'für', 'ACCUSATIVE'], ['entscheiden', 'für', 'ACCUSATIVE'], ['bitten', 'um', 'ACCUSATIVE'], ['diskutieren', 'über', 'ACCUSATIVE'],
  ['berichten', 'über', 'ACCUSATIVE'], ['nachdenken', 'über', 'ACCUSATIVE'], ['lachen', 'über', 'ACCUSATIVE'], ['beschweren', 'über', 'ACCUSATIVE'], ['träumen', 'von', 'DATIVE'],
  ['fragen', 'nach', 'DATIVE'], ['suchen', 'nach', 'DATIVE'], ['riechen', 'nach', 'DATIVE'], ['teilnehmen', 'an', 'DATIVE'], ['bestehen', 'aus', 'DATIVE'], ['gehören', 'zu', 'DATIVE'],
  ['helfen', 'bei', 'DATIVE'], ['abhängen', 'von', 'DATIVE'], ['warnen', 'vor', 'DATIVE'], ['fürchten', 'vor', 'DATIVE'], ['halten', 'von', 'DATIVE'], ['anfangen', 'mit', 'DATIVE'],
  ['aufhören', 'mit', 'DATIVE'], ['beginnen', 'mit', 'DATIVE'], ['telefonieren', 'mit', 'DATIVE'], ['erzählen', 'von', 'DATIVE'], ['sprechen', 'mit', 'DATIVE'],
  ['sprechen', 'über', 'ACCUSATIVE'], ['sprechen', 'von', 'DATIVE'],
];

// Adjectives with a fixed preposition and the case it takes: adjective, preposition, case.
const GERMAN_ADJECTIVE_PREPOSITIONS = [
  ['stolz', 'auf', 'ACCUSATIVE'], ['gespannt', 'auf', 'ACCUSATIVE'], ['neugierig', 'auf', 'ACCUSATIVE'], ['eifersüchtig', 'auf', 'ACCUSATIVE'], ['neidisch', 'auf', 'ACCUSATIVE'],
  ['wütend', 'auf', 'ACCUSATIVE'], ['sauer', 'auf', 'ACCUSATIVE'], ['böse', 'auf', 'ACCUSATIVE'], ['angewiesen', 'auf', 'ACCUSATIVE'], ['verliebt', 'in', 'ACCUSATIVE'],
  ['glücklich', 'über', 'ACCUSATIVE'], ['froh', 'über', 'ACCUSATIVE'], ['traurig', 'über', 'ACCUSATIVE'], ['verantwortlich', 'für', 'ACCUSATIVE'], ['bekannt', 'für', 'ACCUSATIVE'],
  ['typisch', 'für', 'ACCUSATIVE'], ['dankbar', 'für', 'ACCUSATIVE'], ['gewöhnt', 'an', 'ACCUSATIVE'], ['allergisch', 'gegen', 'ACCUSATIVE'], ['interessiert', 'an', 'DATIVE'],
  ['reich', 'an', 'DATIVE'], ['arm', 'an', 'DATIVE'], ['beteiligt', 'an', 'DATIVE'], ['schuld', 'an', 'DATIVE'], ['überzeugt', 'von', 'DATIVE'], ['begeistert', 'von', 'DATIVE'],
  ['abhängig', 'von', 'DATIVE'], ['zufrieden', 'mit', 'DATIVE'], ['verheiratet', 'mit', 'DATIVE'], ['verwandt', 'mit', 'DATIVE'], ['fertig', 'mit', 'DATIVE'], ['bereit', 'zu', 'DATIVE'],
  ['fähig', 'zu', 'DATIVE'], ['freundlich', 'zu', 'DATIVE'], ['nett', 'zu', 'DATIVE'], ['höflich', 'zu', 'DATIVE'],
];

const GERMAN_DATIVE_VERBS = new Set(['helfen', 'danken', 'gefallen', 'gehören', 'antworten', 'folgen', 'passen', 'schmecken', 'fehlen', 'gratulieren', 'begegnen', 'gelingen', 'zuhören']);

const germanPronoun = (person, plural, gender, kase) => ({ person, plural, gender, case: kase });
const GERMAN_PERSONAL_PRONOUNS = new Map([
  ['ich', [germanPronoun(1, false, null, 'NOMINATIVE')]],
  ['mich', [germanPronoun(1, false, null, 'ACCUSATIVE')]],
  ['mir', [germanPronoun(1, false, null, 'DATIVE')]],
  ['du', [germanPronoun(2, false, null, 'NOMINATIVE')]],
  ['dich', [germanPronoun(2, false, null, 'ACCUSATIVE')]],
  ['dir', [germanPronoun(2, false, null, 'DATIVE')]],
  ['er', [germanPronoun(3, false, 'MASCULINE', 'NOMINATIVE')]],
  ['ihn', [germanPronoun(3, false, 'MASCULINE', 'ACCUSATIVE')]],
  ['ihm', [germanPronoun(3, false, 'MASCULINE', 'DATIVE'), germanPronoun(3, false, 'NEUTER', 'DATIVE')]],
  ['es', [germanPronoun(3, false, 'NEUTER', 'NOMINATIVE'), germanPronoun(3, false, 'NEUTER', 'ACCUSATIVE')]],
  ['sie', [germanPronoun(3, false, 'FEMININE', 'NOMINATIVE'), germanPronoun(3, false, 'FEMININE', 'ACCUSATIVE'), germanPronoun(3, true, null, 'NOMINATIVE'), germanPronoun(3, true, null, 'ACCUSATIVE')]],
  ['ihr', [germanPronoun(2, true, null, 'NOMINATIVE'), germanPronoun(3, false, 'FEMININE', 'DATIVE')]],
  ['ihnen', [germanPronoun(3, true, null, 'DATIVE')]],
  ['wir', [germanPronoun(1, true, null, 'NOMINATIVE')]],
  ['uns', [germanPronoun(1, true, null, 'ACCUSATIVE'), germanPronoun(1, true, null, 'DATIVE')]],
  ['euch', [germanPronoun(2, true, null, 'ACCUSATIVE'), germanPronoun(2, true, null, 'DATIVE')]],
]);

const GERMAN_INDEFINITE_PRONOUNS = new Set(['man', 'jemand', 'niemand', 'etwas', 'nichts', 'alles', 'jemanden', 'jemandem']);
// The subject pronoun a reflexive pronoun repeats: mich with ich, uns with wir, and so on.
const GERMAN_REFLEXIVE_SUBJECT = new Map([['mich', 'ich'], ['mir', 'ich'], ['dich', 'du'], ['dir', 'du'], ['uns', 'wir'], ['euch', 'ihr']]);
const GERMAN_COPULAS = new Set(['sein', 'werden', 'bleiben', 'scheinen']);
// Adverbs that have comparative forms (gern, lieber, am liebsten). Every other listed adverb is marked not comparable.
const GERMAN_COMPARABLE_ADVERBS = new Set(['gern', 'gerne', 'oft', 'bald', 'lange', 'sehr', 'wohl']);
const GERMAN_POSSESSIVE_STEMS = ['mein', 'dein', 'sein', 'ihr', 'unser', 'euer'];
const GERMAN_DEFINITE_FORMS = new Set(['der', 'die', 'das', 'den', 'dem', 'des']);

const germanRole = (role, props = {}) => ({
  role, person: 0, plural: null, genders: new Set(), cases: new Set(), function: null, governor: null, declension: null, ending: '', target: null, adverbKind: null,
  comparable: null, government: null, fixedWith: null, verbLast: false, verbSecond: false, contractedWith: null, tentative: false, ...props,
});

const germanSingle = (values) => {
  const distinct = [...new Set(values)];
  return distinct.length === 1 ? distinct[0] : null;
};

function germanFiniteVerbIn(sentence, word) {
  return sentence.clauseRange(word.index).map((i) => sentence.words[i]).find((w) => w.index !== word.index && w.finite.length > 0) ?? null;
}
const germanLemmaOf = (word) => word?.finite[0]?.verb.infinitive ?? null;

// True when the clause of [word] ends in a finite verb (the verb-final order a subordinate clause has).
function germanEndsInFiniteVerb(sentence, word) {
  const words = sentence.clauseWords(word.index);
  const last = words[words.length - 1];
  return !!last && last.finite.length > 0;
}
const germanOpensClause = (sentence, word) => sentence.clauseWords(word.index)[0]?.index === word.index;
const germanPrevious = (sentence, word) => sentence.words[word.index - 1] ?? null;

function germanDeterminerRole(sentence, word) {
  const readings = DualSub.GERMAN_DETERMINERS.get(word.lower);
  if (!readings) return null;
  const phrase = DualSub.germanNounPhraseOf(sentence, word);
  if (!phrase || phrase.determiner !== word.index) return null;
  const features = [...phrase.features.values()];
  let role;
  if (GERMAN_DEFINITE_FORMS.has(word.lower)) role = 'DEFINITE_ARTICLE';
  else if (word.lower.startsWith('kein')) role = 'NEGATIVE_ARTICLE';
  else if (word.lower.startsWith('ein')) role = 'INDEFINITE_ARTICLE';
  else if (GERMAN_POSSESSIVE_STEMS.some((s) => word.lower.startsWith(s))) role = 'POSSESSIVE';
  else if (word.lower.startsWith('dies') || word.lower.startsWith('jen')) role = 'DEMONSTRATIVE_DETERMINER';
  else role = 'OTHER_DETERMINER';
  return germanRole(role, {
    genders: new Set(features.map((f) => f.gender).filter(Boolean)), plural: germanSingle(features.map((f) => f.plural)), cases: phrase.cases,
    declension: readings[0].declension, target: sentence.words[phrase.noun].text, tentative: !phrase.consistent || phrase.cases.size > 1,
  });
}

function germanRelativeRole(sentence, word) {
  if (!DualSub.GERMAN_RELATIVE_PRONOUNS.has(word.lower) || word.lower === 'was' || word.lower === 'wo') return null;
  const before = germanPrevious(sentence, word);
  if (!before) return null;
  // The pronoun opens a clause after a comma, perhaps after a preposition (in dem ich wohne).
  const preposition = DualSub.GERMAN_PREPOSITIONS.has(before.lower) ? before : null;
  const comma = preposition ? germanPrevious(sentence, before) : before;
  if (!comma || comma.text !== ',') return null;
  const next = sentence.words[word.index + 1];
  if (next && next.nouns.length && !DualSub.GERMAN_SUBJECT_PRONOUNS.has(next.lower)) return null;
  if (!germanEndsInFiniteVerb(sentence, word)) return null;
  const antecedent = sentence.words.slice(0, comma.index).filter((w) => w.nouns.length && /^\p{Lu}/u.test(w.text)).pop() ?? null;
  const forms = (DualSub.GERMAN_DETERMINERS.get(word.lower) ?? []).flatMap((r) => [...r.features.values()]);
  let matching = [];
  if (antecedent) {
    const plural = antecedent.nouns.some((n) => n.plural);
    const genders = new Set(antecedent.nouns.flatMap((n) => n.noun.genders));
    matching = forms.filter((f) => (f.plural ? plural : !plural && genders.has(f.gender)));
  }
  const usable = matching.length ? matching : forms;
  const clauseWords = sentence.clauseWords(word.index);
  return germanRole('RELATIVE_PRONOUN', {
    genders: new Set(usable.map((f) => f.gender).filter(Boolean)), plural: germanSingle(usable.map((f) => f.plural)), cases: new Set(usable.map((f) => f.case)),
    governor: antecedent?.text ?? null, target: germanLemmaOf(clauseWords[clauseWords.length - 1]), government: null, fixedWith: preposition?.lower ?? null, verbLast: true,
    tentative: matching.length === 0 || new Set(usable.map((f) => f.case)).size > 1,
  });
}

function germanInterrogativeRole(sentence, word) {
  if (!DualSub.GERMAN_QUESTION_WORDS.has(word.lower) || (word.nouns.length && !germanOpensClause(sentence, word))) return null;
  if (!germanOpensClause(sentence, word) && germanPrevious(sentence, word)?.text !== ',') return null;
  const indirect = germanPrevious(sentence, word)?.text === ',';
  const nextIndex = sentence.nextInClause(word.index);
  return germanRole('INTERROGATIVE', {
    verbLast: indirect && germanEndsInFiniteVerb(sentence, word),
    verbSecond: !indirect && (sentence.words[nextIndex]?.finite.length ?? 0) > 0,
  });
}

// The readings of a personal pronoun that the preposition before it, a dative verb or the verb's number leave possible.
function germanNarrowPronoun(readings, word, government, verbLemma, verbWord) {
  let usable = readings;
  if (government != null && government !== 'TWO_WAY') {
    const required = government === 'DATIVE' ? 'DATIVE' : government === 'ACCUSATIVE' ? 'ACCUSATIVE' : null;
    const narrowed = usable.filter((r) => r.case === required);
    usable = narrowed.length ? narrowed : usable;
  } else if (GERMAN_DATIVE_VERBS.has(verbLemma) && usable.some((r) => r.case === 'DATIVE') && usable.every((r) => r.case !== 'NOMINATIVE')) {
    usable = usable.filter((r) => r.case === 'DATIVE');
  }
  if (word.lower === 'sie' || word.lower === 'es') usable = germanNarrowByVerbNumber(usable, verbWord);
  return usable;
}

function germanNarrowByVerbNumber(readings, verb) {
  const numbers = [...new Set((verb?.finite ?? []).map((r) => r.cell.plural))];
  if (numbers.length !== 1) return readings;
  const narrowed = readings.filter((r) => r.plural === numbers[0] || r.gender === 'NEUTER');
  return narrowed.length ? narrowed : readings;
}

function germanReflexiveRole(word, readings, verbLemma) {
  const cases = new Set((readings ?? []).map((r) => r.case));
  return germanRole('REFLEXIVE_PRONOUN', {
    person: readings ? germanSingle(readings.map((r) => r.person)) ?? 0 : 0, plural: readings ? germanSingle(readings.map((r) => r.plural)) : null, cases,
    governor: verbLemma, tentative: (word.lower === 'sich' && verbLemma == null) || cases.size > 1,
  });
}

function germanDemonstrativeRole(sentence, word) {
  if (!GERMAN_DEFINITE_FORMS.has(word.lower) && !word.lower.startsWith('dies')) return null;
  // No noun follows, so the word stands on its own (Das ist gut), but a single reading is not claimed.
  const next = sentence.words[word.index + 1];
  if (next && (next.nouns.length || next.adjectives.some((a) => a.ending))) return null;
  const features = (DualSub.GERMAN_DETERMINERS.get(word.lower) ?? []).flatMap((r) => [...r.features.values()]);
  return germanRole('DEMONSTRATIVE_PRONOUN', { cases: new Set(features.map((f) => f.case)), genders: new Set(features.map((f) => f.gender).filter(Boolean)), tentative: true });
}

function germanPronounRole(sentence, word) {
  if (GERMAN_INDEFINITE_PRONOUNS.has(word.lower)) return germanRole('INDEFINITE_PRONOUN', { person: 3, plural: false });
  const readings = GERMAN_PERSONAL_PRONOUNS.get(word.lower);
  const clause = sentence.clauseWords(word.index);
  const verbWord = germanFiniteVerbIn(sentence, word);
  const verbLemma = germanLemmaOf(verbWord);
  const subject = GERMAN_REFLEXIVE_SUBJECT.get(word.lower);
  if (word.lower === 'sich' || (readings && subject && clause.some((w) => w.lower === subject))) return germanReflexiveRole(word, readings, verbLemma);
  if (!readings) return germanDemonstrativeRole(sentence, word);
  const before = germanPrevious(sentence, word);
  const preposition = before && DualSub.GERMAN_PREPOSITIONS.has(before.lower) ? before : null;
  const government = preposition ? DualSub.GERMAN_PREPOSITIONS.get(preposition.lower) : null;
  const usable = germanNarrowPronoun(readings, word, government, verbLemma, verbWord);
  const persons = [...new Set(usable.map((r) => r.person))];
  const numbers = [...new Set(usable.map((r) => r.plural))];
  const cases = new Set(usable.map((r) => r.case));
  let fn = null;
  if (preposition && government) fn = 'AFTER_PREPOSITION';
  else if (cases.size === 1 && cases.has('NOMINATIVE')) fn = 'SUBJECT';
  else if (cases.size === 1 && cases.has('ACCUSATIVE')) fn = 'DIRECT_OBJECT';
  else if (cases.size === 1 && cases.has('DATIVE')) fn = 'DATIVE_OBJECT';
  return germanRole('PERSONAL_PRONOUN', {
    person: persons.length === 1 ? persons[0] : 0, plural: numbers.length === 1 ? numbers[0] : null, genders: new Set(usable.map((r) => r.gender).filter(Boolean)), cases,
    function: fn, governor: fn === 'AFTER_PREPOSITION' ? preposition.lower : verbLemma, tentative: cases.size > 1 || persons.length > 1 || numbers.length > 1,
  });
}

function germanConjunctionRole(sentence, word) {
  if (DualSub.GERMAN_COORDINATORS.has(word.lower) && !word.nouns.length) return germanRole('COORDINATOR');
  if (!DualSub.GERMAN_SUBORDINATORS.has(word.lower)) return null;
  // da, als and wie are also adverbs and comparisons; only a clause that really ends in its verb is called subordinate.
  if (!germanEndsInFiniteVerb(sentence, word)) return null;
  const words = sentence.clauseWords(word.index);
  return germanRole('SUBORDINATOR', { verbLast: true, target: germanLemmaOf(words[words.length - 1]) });
}

// The noun phrase right after a preposition; a German noun is capitalised, so a lowercase noun reading (zu sehen) does not count.
function germanGovernedPhraseAfter(sentence, word) {
  const next = sentence.words[word.index + 1];
  if (!next) return null;
  const phrase = DualSub.germanNounPhraseOf(sentence, next);
  if (!phrase) return null;
  return phrase.first === word.index + 1 && /^\p{Lu}/u.test(sentence.words[phrase.noun].text) ? phrase : null;
}

function germanPrepositionCases(fixedCase, government, phrase) {
  if (fixedCase) return new Set([fixedCase]);
  if (government === 'ACCUSATIVE') return new Set(['ACCUSATIVE']);
  if (government === 'DATIVE') return new Set(['DATIVE']);
  if (government === 'GENITIVE') return new Set(['GENITIVE']);
  return new Set(phrase ? [...phrase.cases].filter((c) => c === 'ACCUSATIVE' || c === 'DATIVE') : []);
}

const germanArticleFor = (feature) => (feature.case === 'DATIVE' ? 'dem' : feature.case === 'ACCUSATIVE' ? 'das' : null);

function germanPrepositionRole(sentence, word) {
  const contraction = DualSub.GERMAN_CONTRACTIONS.get(word.lower);
  const government = DualSub.GERMAN_PREPOSITIONS.get(word.lower) ?? (contraction ? DualSub.GERMAN_PREPOSITIONS.get(contraction[0]) : undefined);
  if (!government) return null;
  const next = sentence.words[word.index + 1];
  const phrase = germanGovernedPhraseAfter(sentence, word);
  const pronoun = next && DualSub.GERMAN_PRONOUN_CASES.has(next.lower) ? next : null;
  // Without a phrase or pronoun after it the word is not read as a preposition (zu before an infinitive, um zu, bis).
  if (!phrase && !pronoun && !contraction) return null;
  const lemma = germanLemmaOf(germanFiniteVerbIn(sentence, word));
  const verbEntry = lemma ? GERMAN_VERB_PREPOSITIONS.find((e) => e[0] === lemma && e[1] === word.lower) : undefined;
  const before = germanPrevious(sentence, word);
  const adjectiveEntry = before && before.adjectives.length ? GERMAN_ADJECTIVE_PREPOSITIONS.find((e) => e[0] === before.lower && e[1] === word.lower) : undefined;
  const fixedCase = verbEntry?.[2] ?? adjectiveEntry?.[2] ?? null;
  const cases = germanPrepositionCases(fixedCase, government, phrase);
  return germanRole('PREPOSITION', {
    cases, government: fixedCase ? null : government, fixedWith: verbEntry?.[0] ?? adjectiveEntry?.[0] ?? null,
    target: phrase ? sentence.words[phrase.noun].text : pronoun ? next.text : null, contractedWith: contraction && contraction[1][0] ? germanArticleFor(contraction[1][0]) : null, tentative: cases.size !== 1,
  });
}

function germanAdjectiveRole(sentence, word) {
  const reading = word.adjectives[0];
  if (!reading) return null;
  if (DualSub.GERMAN_ADVERB_KINDS.has(word.lower) || DualSub.GERMAN_DEGREE_WORDS.has(word.lower) || (word.nouns.length && /^\p{Lu}/u.test(word.text))) return null;
  const phrase = DualSub.germanNounPhraseOf(sentence, word);
  if (phrase && phrase.adjectives.includes(word.index)) {
    const attributive = word.adjectives.find((a) => a.ending) ?? reading;
    const features = [...phrase.features.values()];
    return germanRole('ADJECTIVE_ATTRIBUTIVE', {
      genders: new Set(features.map((f) => f.gender).filter(Boolean)), plural: germanSingle(features.map((f) => f.plural)), cases: phrase.cases, declension: phrase.declension,
      ending: attributive.ending, target: sentence.words[phrase.noun].text, tentative: !phrase.consistent || phrase.cases.size > 1,
    });
  }
  if (reading.ending && !word.adjectives.some((a) => !a.ending)) return null;
  const clause = sentence.clauseRange(word.index).map((i) => sentence.words[i]);
  const copula = clause.find((w) => w.finite.some((r) => GERMAN_COPULAS.has(r.verb.infinitive)));
  const verb = clause.find((w) => w.finite.length > 0);
  if (copula) return germanRole('ADJECTIVE_PREDICATIVE', { target: copula.text });
  if (verb) return germanRole('ADJECTIVE_ADVERBIAL', { target: verb.text, comparable: true });
  return null;
}

function germanAdverbRole(sentence, word) {
  if (word.nouns.length && /^\p{Lu}/u.test(word.text) && !sentence.isSentenceStart(word.index)) return null;
  const verb = germanFiniteVerbIn(sentence, word);
  const nextIndex = sentence.nextInClause(word.index);
  const next = sentence.words[nextIndex] ?? null;
  // The tagger marks the infinitive particle (PART); an infinitive must follow, else zu is a preposition or a degree word.
  if (word.lower === 'zu' && word.isTag('PART') && next && next.verbs.some((r) => r.verb.infinitive === next.lower)) return germanRole('INFINITIVE_ZU', { target: next.text });
  // A form like schnell can also be a verb reading (schnellen); the tagger's ADJ or ADV tag settles that it is the adjective here.
  const modifiable = !!next && next.verbs.every((r) => r.verb.infinitive !== next.lower) && ((next.adjectives.length > 0 && (next.finite.length === 0 || next.isTag('ADJ', 'ADV'))) || DualSub.GERMAN_ADVERB_KINDS.has(next.lower));
  if (DualSub.GERMAN_DEGREE_WORDS.has(word.lower) && next && modifiable) return germanRole('DEGREE_WORD', { target: next.text, comparable: GERMAN_COMPARABLE_ADVERBS.has(word.lower) });
  const kind = DualSub.GERMAN_ADVERB_KINDS.get(word.lower);
  if (!kind) return DualSub.GERMAN_DEGREE_WORDS.has(word.lower) && word.lower !== 'zu' && verb ? germanRole('DEGREE_WORD', { target: verb.text, comparable: GERMAN_COMPARABLE_ADVERBS.has(word.lower) }) : null;
  return germanRole('ADVERB', {
    adverbKind: kind, target: kind === 'ATTITUDE' || kind === 'CONNECTIVE' ? null : verb?.text ?? null, comparable: GERMAN_COMPARABLE_ADVERBS.has(word.lower),
    verbSecond: germanOpensClause(sentence, word) && (next?.finite.length ?? 0) > 0,
  });
}

// The analysis of the word at [start, end) in [sentence], or null when the sentence does not say what it is doing.
function germanWordRole(sentence, start, end) {
  const word = sentence.words.find((w) => !w.punctuation && w.start < end && w.end > start);
  if (!word) return null;
  return (
    germanDeterminerRole(sentence, word) ?? germanRelativeRole(sentence, word) ?? germanInterrogativeRole(sentence, word) ?? germanPronounRole(sentence, word) ??
    germanConjunctionRole(sentence, word) ?? germanPrepositionRole(sentence, word) ?? germanAdjectiveRole(sentence, word) ?? germanAdverbRole(sentence, word)
  );
}

// The conjugation of a tapped verb, with the table and row the tapped form belongs to when the line decides it.
const germanRowOf = (cell) => (cell.plural ? 3 : 0) + cell.person - 1;

function germanSelectionConjugation(sentence, lexicon, start, end) {
  const details = DualSub.germanWordDetails(sentence, start, end);
  const verb = details?.verb;
  if (!verb) return null;
  const word = sentence.words.find((w) => !w.punctuation && w.start < end && w.end > start);
  if (!word) return null;
  const reflexive = sentence.clauseWords(word.index).some((w) => germanWordRole(sentence, w.start, w.end)?.role === 'REFLEXIVE_PRONOUN');
  const conjugation = DualSub.germanConjugation(verb, lexicon, reflexive);
  const finite = details.cells.find((c) => c.person > 0 && (c.tense === 'PRESENT' || c.tense === 'PRETERITE'));
  if (finite) return { conjugation, tense: finite.tense === 'PRESENT' ? 'PRESENT' : 'PRETERITE', row: germanRowOf(finite) };
  if (details.cells.some((c) => c.tense === 'PARTICIPLE_II')) {
    // A participle belongs to the perfect tense of the auxiliary in its clause: haben or sein in the present, or in the past.
    let aux = null;
    for (const i of sentence.clauseRange(word.index)) {
      const found = sentence.words[i].finite.find((r) => r.verb.infinitive === 'haben' || r.verb.infinitive === 'sein');
      if (found) {
        aux = found.cell;
        break;
      }
    }
    const tense = aux?.tense === 'PRESENT' ? 'PERFECT' : aux?.tense === 'PRETERITE' ? 'PLUPERFECT' : null;
    return { conjugation, tense, row: aux ? germanRowOf(aux) : null };
  }
  return { conjugation, tense: null, row: null };
}

globalThis.DualSub = Object.assign(globalThis.DualSub || {}, { GERMAN_VERB_PREPOSITIONS, GERMAN_ADJECTIVE_PREPOSITIONS, GERMAN_DATIVE_VERBS, germanWordRole, germanSelectionConjugation });
