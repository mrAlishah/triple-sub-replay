// The German grammar points of a line: compound tenses, moods, voice, separable and reflexive verbs, infinitive constructions, case after
// prepositions and verbs, adjective endings, comparison, clause types and question forms. Port of the Android app's data/GermanGrammar.kt
// and GermanRulePoints.kt, rule for rule. Points may overlap and may be made of words that are not next to each other, so each hit records
// the words that are its evidence. Levels are the author's CEFR placement (docs/specs/2026-11-14-german-grammar.md). Depends on
// data/german.js and data/german-role.js. No DOM.

// The CEFR level each German grammar point is taught at: the one place a level is decided.
const GERMAN_RULE_LEVELS = {
  DE_PRAESENS: 'A1', DE_PRAETERITUM: 'A2', DE_PERFEKT: 'A2', DE_PLUSQUAMPERFEKT: 'B1', DE_FUTUR_I: 'A2', DE_FUTUR_II: 'B2', DE_IMPERATIV: 'A1', DE_KONJUNKTIV_I: 'B2',
  DE_KONJUNKTIV_II: 'B1', DE_WUERDE_INFINITIV: 'B1', DE_KONJUNKTIV_II_VERGANGENHEIT: 'B2', DE_ERSATZINFINITIV: 'B2', DE_VORGANGSPASSIV: 'B1', DE_ZUSTANDSPASSIV: 'B2',
  DE_PASSIV_PERFEKT: 'B2', DE_MODALVERB: 'A2', DE_TRENNBARES_VERB: 'A2', DE_REFLEXIVES_VERB: 'A2', DE_ZU_INFINITIV: 'B1', DE_UM_ZU: 'B1', DE_OHNE_ZU: 'B2', DE_PREP_AKKUSATIV: 'A2',
  DE_PREP_DATIV: 'A1', DE_PREP_GENITIV: 'B1', DE_WECHSEL_AKKUSATIV: 'A2', DE_WECHSEL_DATIV: 'A2', DE_VERB_PREP_AKKUSATIV: 'B1', DE_VERB_PREP_DATIV: 'B1', DE_ADJEKTIV_PREP_AKKUSATIV: 'B1',
  DE_ADJEKTIV_PREP_DATIV: 'B1', DE_DATIV_VERB: 'A2', DE_DATIV_AKKUSATIV: 'A2', DE_GENITIVATTRIBUT: 'B1', DE_ADJEKTIV_SCHWACH: 'A2', DE_ADJEKTIV_GEMISCHT: 'A2', DE_ADJEKTIV_STARK: 'B1',
  DE_KOMPARATIV: 'A2', DE_SUPERLATIV: 'A2', DE_SUB_WEIL: 'A2', DE_SUB_DASS: 'A2', DE_SUB_OB: 'B1', DE_SUB_WENN: 'A2', DE_SUB_ALS: 'A2', DE_SUB_OBWOHL: 'B1', DE_SUB_DAMIT: 'B1',
  DE_SUB_ZEIT: 'B1', DE_SUB_FOLGE: 'B2', DE_RELATIVSATZ: 'B1', DE_INDIREKTE_FRAGE: 'B1', DE_W_FRAGE: 'A1', DE_JA_NEIN_FRAGE: 'A1', DE_INVERSION: 'A2', DE_KOORDINATION: 'A1',
  DE_NICHT: 'A1', DE_KEIN: 'A1', DE_ES_GIBT: 'A2', DE_KONDITIONAL_IRREAL: 'B1',
};

const GERMAN_DITRANSITIVE_VERBS = new Set(['geben', 'zeigen', 'schenken', 'bringen', 'schicken', 'sagen', 'erklären', 'kaufen', 'leihen', 'empfehlen', 'erzählen', 'schreiben', 'verkaufen']);
const GERMAN_MODAL_BASES = new Set(['können', 'müssen', 'wollen', 'sollen', 'dürfen', 'mögen']);
const GERMAN_VERBISH_TAGS = new Set(['VERB', 'AUX', 'ADJ']);
// Conjunctions that always send the verb to the end, whatever the model tags them (als, da, damit and the like need SCONJ).
const GERMAN_CLEAR_SUBORDINATORS = new Set(['dass', 'weil', 'obwohl', 'obgleich', 'ob', 'nachdem', 'bevor', 'falls', 'sobald', 'sodass', 'indem', 'wenn']);
// The model sometimes tags a participle or infinitive ADV (schon gegessen), so those are accepted for non-finite forms.
const GERMAN_NON_FINITE_TAGS = new Set([...GERMAN_VERBISH_TAGS, 'ADV']);
// The prefixes of separable verbs; a verb whose "prefix" is anything else (spazieren, hier) is not read as separable.
const GERMAN_SEPARABLE_PREFIXES = new Set([
  'ab', 'an', 'auf', 'aus', 'bei', 'ein', 'mit', 'nach', 'vor', 'zu', 'weg', 'her', 'hin', 'los', 'fest', 'fort', 'weiter', 'zurück', 'zusammen', 'um', 'durch', 'über', 'unter', 'wieder',
  'voran', 'vorbei', 'vorüber', 'vorher', 'empor', 'entgegen', 'entlang', 'heraus', 'herein', 'herauf', 'herunter', 'hinaus', 'hinein', 'hinauf', 'hinunter', 'herüber', 'hinüber', 'hervor',
  'heran', 'herum', 'umher', 'nieder', 'hoch', 'fern', 'frei', 'bereit', 'dabei', 'dazu', 'davon', 'dahin', 'daher', 'dar', 'gegenüber', 'gleich', 'statt', 'teil', 'nebenher', 'auseinander',
  'aneinander', 'beisammen', 'zurecht', 'zuvor', 'vorweg', 'hinterher', 'überein',
]);
// Words that open a sentence as an adverb even when the model tags them as nouns (Morgen werde ich kommen).
const GERMAN_FRONT_ADVERBS = new Set(['heute', 'morgen', 'gestern', 'jetzt', 'dann', 'danach', 'hier', 'dort', 'vielleicht', 'manchmal', 'oft', 'immer', 'deshalb', 'deswegen', 'trotzdem', 'außerdem', 'zuerst', 'später', 'bald', 'plötzlich', 'leider', 'natürlich', 'zuletzt']);
// Nouns of time: in dem Jahr is a time, not a place, so a Wechselpräposition card (wo?) would be wrong.
const GERMAN_TIME_NOUNS = new Set([
  'Jahr', 'Monat', 'Woche', 'Tag', 'Stunde', 'Minute', 'Sekunde', 'Moment', 'Augenblick', 'Wochenende', 'Abend', 'Morgen', 'Nacht', 'Mittag', 'Nachmittag', 'Vormittag', 'Sommer', 'Winter',
  'Frühling', 'Herbst', 'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag',
  'Freitag', 'Samstag', 'Sonntag', 'Zeit', 'Jahrhundert', 'Semester',
]);

const germanSortedUnique = (list) => [...new Set(list)].sort((a, b) => a - b);

// The grammar points of [sentence] (a DualSub.germanSentence): [{ form, start, end, meanings, level, evidence: [[start, end]], tentative }].
function germanGrammar(sentence) {
  const D = DualSub;
  const s = sentence;
  const w = s.words;
  const hits = [];
  const consumed = new Set();
  const governedPrepositions = new Set();
  const lastOf = (range) => range[range.length - 1];
  const consume = (...indices) => indices.flat().forEach((i) => consumed.add(i));
  const add = (meaning, form, level, words, tentative = false, ...also) => hits.push({ meanings: [meaning, ...also], form, level, words, tentative });
  const features = (list) => D.germanFeatureSet(list);

  // ---- helpers
  const aux = (i, lemma) => w[i].finite.filter((r) => r.verb.infinitive === lemma && !r.attached);
  const isModalForm = (i) => w[i].finite.some((r) => r.verb.modal && GERMAN_MODAL_BASES.has(r.verb.base));
  const nearest = (clause, near, test) => {
    let best = null;
    for (const it of clause) {
      if (it === near || w[it].punctuation || !GERMAN_NON_FINITE_TAGS.has(w[it].tag) || !test(w[it])) continue;
      if (best == null || Math.abs(it - near) < Math.abs(best - near)) best = it;
    }
    return best;
  };
  const participle = (clause, near) => nearest(clause, near, (x) => x.verbWith('PARTICIPLE_II').length > 0 && x.lower !== 'worden');
  const infinitive = (clause, near, after = false) => nearest(clause, near, (x) => x.verbWith('INFINITIVE').length > 0 && (!after || x.index > near));
  const tensesOf = (readings) => new Set(readings.map((r) => r.cell.tense));

  const sentenceStarts = () => {
    const starts = [];
    let expect = true;
    for (let i = 0; i < w.length; i++) {
      if (w[i].punctuation && '"\'„“«('.includes(w[i].text)) continue;
      if (expect && !w[i].punctuation) {
        starts.push(i);
        expect = false;
      }
      if (w[i].punctuation && '.!?'.includes(w[i].text)) expect = true;
    }
    return starts;
  };
  const firstOfSentence = (i) => sentenceStarts().filter((x) => x <= i).pop() ?? 0;
  const hasLinkingVerb = (i) => s.clauseRange(i).some((c) => w[c].finite.some((r) => ['sein', 'werden', 'bleiben'].includes(r.verb.infinitive)));
  // A word with an adjective reading of its own spelling after sein, werden or bleiben (ist verliebt).
  const isPredicateAdjective = (i) => w[i].adjectives.some((a) => a.degree === 'POSITIVE' && !a.ending) && hasLinkingVerb(i);
  const isCommand = (i) => {
    const next = w[i + 1];
    const subject = !!next && ['ich', 'er', 'sie', 'es', 'wir', 'man', 'du', 'ihr'].includes(next.lower) && next.text !== 'Sie';
    return w[i].tag === 'VERB' && s.endMark(i) !== '?' && !subject;
  };

  // ---- compound tenses, voice
  // The two infinitives that end a double-infinitive clause (wissen müssen), or null.
  const doubleInfinitive = (clause, near) => {
    const infinitives = clause.filter((it) => it > near && !w[it].punctuation && w[it].verbWith('INFINITIVE').length > 0 && GERMAN_NON_FINITE_TAGS.has(w[it].tag));
    for (let k = 0; k < infinitives.length - 1; k++) {
      const modal = infinitives[k + 1];
      if (infinitives[k] + 1 === modal || infinitives[k] < modal) {
        if (w[modal].verbWith('INFINITIVE').some((r) => r.verb.modal && GERMAN_MODAL_BASES.has(r.verb.base))) return [infinitives[k], modal];
      }
    }
    return null;
  };

  const pastWith = (tenses, auxiliary, i, part, ...also) => {
    const form = auxiliary === 'haben' ? 'haben + Partizip II' : 'sein + Partizip II';
    let done = false;
    if (tenses.has('SUBJUNCTIVE_II') && !tenses.has('PRETERITE')) {
      add('DE_KONJUNKTIV_II_VERGANGENHEIT', auxiliary === 'haben' ? 'hätte + Partizip II' : 'wäre + Partizip II', 'B2', [i, part], false, ...also);
      done = true;
    } else if (tenses.has('PRESENT')) {
      add('DE_PERFEKT', form, 'A2', [i, part], false, ...also);
      done = true;
    } else if (tenses.has('PRETERITE')) {
      add('DE_PLUSQUAMPERFEKT', auxiliary === 'haben' ? 'hatte + Partizip II' : 'war + Partizip II', 'B1', [i, part], false, ...also);
      done = true;
    }
    // The participle belongs to the perfect, so it gets no simple-tense card of its own (erreicht is also present 3rd person).
    if (done) consumed.add(part);
    return done;
  };

  const isAdjectival = (part) => {
    const intensified = part > 0 && D.GERMAN_INTENSIFIERS.has(w[part - 1].lower);
    const governs = D.GERMAN_ADJECTIVE_PREPOSITIONS.some((e) => e[0] === w[part].lower && w[part + 1]?.lower === e[1]);
    return intensified || governs;
  };

  const compoundWithSein = (i, sein, clause) => {
    const part = participle(clause, i);
    if (part == null) return;
    const tenses = tensesOf(sein);
    const worden = clause.find((c) => w[c].lower === 'worden');
    if (worden != null) {
      add('DE_PASSIV_PERFEKT', 'sein + Partizip II + worden', 'B2', [i, part, worden]);
      consumed.add(i);
      return;
    }
    const verbs = w[part].verbWith('PARTICIPLE_II').map((r) => r.verb);
    if (verbs.some((v) => v.takesSein)) {
      // A verb that takes sein (gehen, fahren, kommen) makes the perfect; one that takes both can also be read as a state.
      const alsoState = verbs.some((v) => v.takesSein && v.auxiliaries.includes('h'));
      if (pastWith(tenses, 'sein', i, part, ...(alsoState ? ['DE_ZUSTANDSPASSIV'] : []))) consumed.add(i);
    } else if (tenses.has('PRESENT') || tenses.has('PRETERITE')) {
      // A participle with a degree word (sehr erschöpft) or an adjective's own preposition (begeistert von) is an adjective.
      if (isAdjectival(part)) return;
      // sein + Partizip II of a haben-verb is a state (Das Haus ist gebaut), but a predicate adjective reads the same.
      add('DE_ZUSTANDSPASSIV', 'sein + Partizip II', 'B2', [i, part], true);
      consumed.add(i);
    }
  };

  const compoundWithWerden = (i, werden, clause) => {
    const tenses = tensesOf(werden);
    const part = participle(clause, i);
    const inf = infinitive(clause, i);
    if (part != null) {
      const after = clause.filter((it) => it > part && ['haben', 'sein'].includes(w[it].lower));
      if (tenses.has('PRESENT') && after.length) add('DE_FUTUR_II', 'werden + Partizip II + haben/sein', 'B2', [i, part, after[0]]);
      else if (tenses.has('PRESENT') || tenses.has('PRETERITE') || tenses.has('SUBJUNCTIVE_II')) add('DE_VORGANGSPASSIV', 'werden + Partizip II', 'B1', [i, part]);
      else return;
      consumed.add(i);
    } else if (inf != null && w[inf].lower !== 'werden') {
      if (tenses.has('SUBJUNCTIVE_II') && !tenses.has('PRETERITE')) add('DE_WUERDE_INFINITIV', 'würde + Infinitiv', 'B1', [i, inf]);
      else if (tenses.has('PRESENT')) add('DE_FUTUR_I', 'werden + Infinitiv', 'A2', [i, inf]);
      else return;
      consume(i, inf);
    }
  };

  const compoundTenses = () => {
    for (let i = 0; i < w.length; i++) {
      if (w[i].punctuation) continue;
      const clause = s.clauseRange(i);
      const haben = aux(i, 'haben');
      const sein = aux(i, 'sein');
      const werden = aux(i, 'werden');
      if (haben.length) {
        const tenses = tensesOf(haben);
        const double = doubleInfinitive(clause, i);
        const part = participle(clause, i);
        if (double && w[i].verbWith('SUBJUNCTIVE_II').length) {
          add('DE_KONJUNKTIV_II_VERGANGENHEIT', 'hätte … Infinitiv + Modalverb', 'B2', [i, ...double], false, 'DE_ERSATZINFINITIV');
          consume(i, double);
        } else if (double && (tenses.has('PRESENT') || tenses.has('PRETERITE'))) {
          add('DE_ERSATZINFINITIV', 'haben … Infinitiv + Modalverb', 'B2', [i, ...double]);
          consume(i, double);
        } else if (part != null) {
          if (pastWith(tenses, 'haben', i, part)) consumed.add(i);
        }
      }
      if (sein.length) compoundWithSein(i, sein, clause);
      if (werden.length) compoundWithWerden(i, werden, clause);
    }
  };

  const modalAndInfinitives = () => {
    for (let i = 0; i < w.length; i++) {
      if (consumed.has(i) || !isModalForm(i)) continue;
      const inf = infinitive(s.clauseRange(i), i);
      if (inf == null) continue;
      add('DE_MODALVERB', 'Modalverb + Infinitiv', 'A2', [i, inf]);
      consume(i, inf);
    }
    for (let i = 0; i < w.length - 1; i++) {
      if (w[i].lower !== 'zu' || !w[i + 1].verbWith('INFINITIVE').length || !GERMAN_NON_FINITE_TAGS.has(w[i + 1].tag)) continue;
      const clause = s.clauseRange(i);
      const lead = clause.find((it) => it < i && ['um', 'ohne', 'statt', 'anstatt'].includes(w[it].lower));
      const kind = lead == null ? null : w[lead].lower;
      if (kind === 'um') add('DE_UM_ZU', 'um … zu + Infinitiv', 'B1', [lead, i, i + 1]);
      else if (kind === 'ohne') add('DE_OHNE_ZU', 'ohne … zu + Infinitiv', 'B2', [lead, i, i + 1]);
      else if (kind === 'statt' || kind === 'anstatt') add('DE_OHNE_ZU', '(an)statt … zu + Infinitiv', 'B2', [lead, i, i + 1]);
      else add('DE_ZU_INFINITIV', 'zu + Infinitiv', 'B1', [i, i + 1]);
      consumed.add(i + 1);
    }
  };

  const reflexiveFor = (cell) => {
    if (cell.person === 1 && !cell.plural) return ['mich', 'mir'];
    if (cell.person === 2 && !cell.plural) return ['dich', 'dir'];
    if (cell.person === 3) return ['sich'];
    if (cell.person === 1) return ['uns'];
    return ['euch'];
  };

  const separableAndReflexive = () => {
    for (let i = 0; i < w.length; i++) {
      if (w[i].punctuation || w[i].tag === 'NOUN') continue;
      const clause = s.clauseRange(i);
      const separable = w[i].finite.filter((r) => r.verb.separable && GERMAN_SEPARABLE_PREFIXES.has(r.verb.prefix) && !r.attached && ['PRESENT', 'PRETERITE', 'IMPERATIVE', 'SUBJUNCTIVE_II'].includes(r.cell.tense));
      for (const reading of separable) {
        // The particle ends the clause (Ich stehe früh auf); a preposition with its noun phrase after it does not.
        const last = [...clause].reverse().find((it) => !w[it].punctuation);
        const particle = clause.find((it) => it > i && it === last && w[it].lower === reading.verb.prefix);
        if (particle == null) continue;
        add('DE_TRENNBARES_VERB', reading.verb.infinitive, 'A2', [i, particle]);
        consumed.add(i);
        break;
      }
      const reflexiveReadings = w[i].finite.filter((r) => r.verb.reflexive && !r.verb.modal && !['haben', 'sein', 'werden', 'tun'].includes(r.verb.infinitive) && (r.cell.tense !== 'IMPERATIVE' || i === firstOfSentence(i)));
      for (const reading of reflexiveReadings) {
        const pronoun = clause.find((it) => it !== i && reflexiveFor(reading.cell).includes(w[it].lower));
        if (pronoun == null) continue;
        add('DE_REFLEXIVES_VERB', `sich ${reading.verb.infinitive}`, 'A2', [i, pronoun]);
        break;
      }
    }
  };

  // ---- verb + preposition, objects, prepositions
  // The noun phrase or pronoun that follows the word at [i] (a preposition), with its words and cases; null if none.
  const complementAfter = (i) => {
    const j = i + 1;
    if (j >= w.length || w[j].punctuation || s.clauseOf[j] !== s.clauseOf[i]) return null;
    const pronoun = D.GERMAN_PRONOUN_CASES.get(w[j].lower);
    if (pronoun) return { words: [j], cases: new Set(pronoun), consistent: true };
    const contraction = D.GERMAN_CONTRACTIONS.get(w[i].lower);
    const implied = contraction ? features(contraction[1]) : null;
    for (let k = j; k < Math.min(w.length, j + 5); k++) {
      if (w[k].punctuation || s.clauseOf[k] !== s.clauseOf[i]) return null;
      if (w[k].nouns.length) {
        const phrase = D.germanNounPhrase(s, k, implied);
        if (!phrase) return null;
        if (phrase.first !== j) return null;
        return { words: phrase.indices, cases: phrase.cases, consistent: phrase.consistent };
      }
      if (!D.GERMAN_DETERMINERS.has(w[k].lower) && !w[k].adjectives.some((a) => a.ending)) return null;
    }
    return null;
  };

  const verbPrepositions = () => {
    for (let i = 0; i < w.length; i++) {
      if (w[i].punctuation) continue;
      const clause = s.clauseRange(i);
      for (const [lemma, preposition, kase] of D.GERMAN_VERB_PREPOSITIONS) {
        if (!w[i].verbs.some((r) => r.verb.infinitive === lemma)) continue;
        if (isPredicateAdjective(i)) continue;
        const pronominal = ('aeiouäöü'.includes(preposition[0]) ? 'dar' : 'da') + preposition;
        const at = clause.find((it) => it !== i && (w[it].lower === pronominal || (w[it].lower === preposition && ['ADP', 'ADV', 'PART', 'X'].includes(w[it].tag))));
        if (at == null) continue;
        // darauf, daran, ... stand for the preposition and its object, so the case is the verb's.
        const complement = w[at].lower === pronominal ? { words: [], cases: new Set([kase]), consistent: true } : complementAfter(at);
        const ok = !!complement && complement.cases.has(kase);
        add(kase === 'ACCUSATIVE' ? 'DE_VERB_PREP_AKKUSATIV' : 'DE_VERB_PREP_DATIV', `${lemma} ${preposition} + ${kase === 'ACCUSATIVE' ? 'Akkusativ' : 'Dativ'}`, 'B1', [i, at, ...(ok ? complement.words : [])], !ok);
        governedPrepositions.add(at);
        break;
      }
    }
  };

  const adjectivePrepositions = () => {
    for (let i = 0; i < w.length - 1; i++) {
      if (w[i].punctuation || !hasLinkingVerb(i)) continue;
      const entry = D.GERMAN_ADJECTIVE_PREPOSITIONS.find((e) => e[0] === w[i].lower && e[1] === w[i + 1].lower);
      if (!entry) continue;
      const complement = complementAfter(i + 1);
      const ok = !!complement && complement.cases.has(entry[2]);
      const accusative = entry[2] === 'ACCUSATIVE';
      add(accusative ? 'DE_ADJEKTIV_PREP_AKKUSATIV' : 'DE_ADJEKTIV_PREP_DATIV', `${entry[0]} ${entry[1]} + ${accusative ? 'Akkusativ' : 'Dativ'}`, 'B1', [i, i + 1, ...(ok ? complement.words : [])], !ok);
      governedPrepositions.add(i + 1);
    }
  };

  // A preposition right after a predicate adjective is the adjective's (stolz auf), not a place or a direction.
  const followsPredicateAdjective = (i) => i > 0 && w[i - 1].tag === 'ADJ' && hasLinkingVerb(i);

  // What the preposition (or the one contracted into im, zum) governs, or null when the word is not used as one.
  const governmentOf = (i) => {
    const contraction = D.GERMAN_CONTRACTIONS.get(w[i].lower);
    const government = D.GERMAN_PREPOSITIONS.get(w[i].lower) ?? (contraction ? D.GERMAN_PREPOSITIONS.get(contraction[0]) : undefined);
    if (!government) return null;
    return ['ADP', 'SCONJ', 'PART', 'ADV'].includes(w[i].tag) || contraction ? government : null;
  };

  // ohne/(an)statt/um … zu + Infinitiv is a clause, not a prepositional phrase.
  const startsInfinitiveClause = (i) => ['ohne', 'statt', 'anstatt', 'um'].includes(w[i].lower) && s.clauseRange(i).some((it) => it > i && w[it].lower === 'zu' && (w[it + 1]?.verbWith('INFINITIVE').length ?? 0) > 0);

  const twoWayCard = (form, cases, phrase) => {
    const accusative = cases.has('ACCUSATIVE');
    const dative = cases.has('DATIVE');
    if (accusative && !dative) add('DE_WECHSEL_AKKUSATIV', `${form}Akkusativ (wohin?)`, 'A2', phrase);
    else if (dative && !accusative) add('DE_WECHSEL_DATIV', `${form}Dativ (wo?)`, 'A2', phrase);
    else if (accusative && dative) add('DE_WECHSEL_AKKUSATIV', `${form}Akkusativ / Dativ`, 'A2', phrase, true, 'DE_WECHSEL_DATIV');
  };

  const prepositionCard = (government, form, cases, phrase) => {
    if (government === 'ACCUSATIVE') {
      if (cases.has('ACCUSATIVE')) add('DE_PREP_AKKUSATIV', `${form}Akkusativ`, 'A2', phrase);
    } else if (government === 'DATIVE') {
      if (cases.has('DATIVE')) add('DE_PREP_DATIV', `${form}Dativ`, 'A1', phrase);
    } else if (government === 'GENITIVE') {
      if (cases.has('GENITIVE')) add('DE_PREP_GENITIV', `${form}Genitiv`, 'B1', phrase);
    } else twoWayCard(form, cases, phrase);
  };

  const prepositions = () => {
    for (let i = 0; i < w.length; i++) {
      if (governedPrepositions.has(i) || w[i].punctuation) continue;
      const government = governmentOf(i);
      if (!government) continue;
      if (startsInfinitiveClause(i)) continue;
      if (government === 'TWO_WAY' && followsPredicateAdjective(i)) continue;
      const complement = complementAfter(i);
      if (!complement) continue;
      // A prepositional complement is never the subject, so nominative is no reading here.
      const cases = new Set([...complement.cases].filter((c) => c !== 'NOMINATIVE'));
      if (!cases.size) continue;
      if (government === 'TWO_WAY' && complement.words.some((k) => w[k].nouns.some((n) => GERMAN_TIME_NOUNS.has(n.noun.lemma)))) continue;
      const form = `${D.GERMAN_CONTRACTIONS.get(w[i].lower)?.[0] ?? w[i].lower} + `;
      prepositionCard(government, form, cases, [i, ...complement.words]);
    }
  };

  const phraseAt = (i) => {
    if (i >= w.length || w[i].punctuation) return null;
    let head = null;
    for (let k = i; k < Math.min(w.length, i + 5); k++) {
      if (w[k].punctuation || s.clauseOf[k] !== s.clauseOf[i]) break;
      if (w[k].nouns.length) {
        head = k;
        break;
      }
    }
    if (head == null) return null;
    const phrase = D.germanNounPhrase(s, head);
    return phrase && phrase.first === i ? phrase : null;
  };

  const objects = () => {
    for (let i = 0; i < w.length; i++) {
      if (w[i].punctuation) continue;
      const lemmas = [...new Set(w[i].finite.map((r) => r.verb.infinitive))];
      if (!lemmas.length) continue;
      // The noun phrases after the verb, in order, with their cases (pronouns count as phrases).
      const phrases = [];
      let j = i + 1;
      while (j < w.length && s.clauseOf[j] === s.clauseOf[i] && !w[j].punctuation) {
        const phrase = phraseAt(j);
        if (phrase) {
          phrases.push([phrase.indices, phrase.cases]);
          j = phrase.noun + 1;
        } else if (D.GERMAN_PRONOUN_CASES.has(w[j].lower) && !['er', 'ich', 'du', 'wir'].includes(w[j].lower)) {
          phrases.push([[j], new Set(D.GERMAN_PRONOUN_CASES.get(w[j].lower))]);
          j++;
        } else j++;
      }
      if (lemmas.some((l) => GERMAN_DITRANSITIVE_VERBS.has(l))) {
        const dative = phrases.findIndex((p) => p[1].has('DATIVE'));
        const accusative = phrases.findIndex((p) => p[1].has('ACCUSATIVE'));
        if (dative >= 0 && accusative > dative) {
          add('DE_DATIV_AKKUSATIV', 'Dativ + Akkusativ', 'A2', [i, ...phrases[dative][0], ...phrases[accusative][0]]);
          continue;
        }
      }
      if (lemmas.some((l) => D.GERMAN_DATIVE_VERBS.has(l))) {
        const dative = phrases.find((p) => p[1].has('DATIVE'));
        if (!dative) continue;
        add('DE_DATIV_VERB', `${lemmas.find((l) => D.GERMAN_DATIVE_VERBS.has(l))} + Dativ`, 'A2', [i, ...dative[0]]);
      }
    }
  };

  // ---- noun phrases, comparison
  const nounPhrases = () => {
    for (let k = 0; k < w.length; k++) {
      const base = D.germanNounPhrase(s, k);
      if (!base) continue;
      const before = base.first - 1;
      // im, zum, am are preposition and article in one (im nächsten Jahr): the contracted article is the determiner.
      const contraction = base.determiner == null && before >= 0 ? D.GERMAN_CONTRACTIONS.get(w[before].lower) : null;
      const implied = contraction ? features(contraction[1]) : null;
      const phrase = implied ? D.germanNounPhrase(s, k, implied) ?? base : base;
      const previous = phrase.first - 1;
      // Adjective endings
      if (phrase.adjectives.length) {
        const meaning = { WEAK: 'DE_ADJEKTIV_SCHWACH', MIXED: 'DE_ADJEKTIV_GEMISCHT', STRONG: 'DE_ADJEKTIV_STARK' }[phrase.declension];
        add(meaning, 'Adjektivendung', phrase.declension === 'STRONG' ? 'B1' : 'A2', phrase.indices, !phrase.consistent);
      }
      // A genitive attribute: Die Bücher der Kinder
      const noun = previous >= 0 && w[previous].nouns.length && s.clauseOf[previous] === s.clauseOf[k] ? previous : null;
      if (noun == null) continue;
      const determiner = phrase.determiner;
      if (determiner == null) continue;
      const genitiveDeterminer = (D.GERMAN_DETERMINERS.get(w[determiner].lower) ?? []).some((d) => [...d.features.values()].some((f) => f.case === 'GENITIVE'));
      if (!genitiveDeterminer || !phrase.cases.has('GENITIVE')) continue;
      const unique = phrase.cases.size === 1;
      const head = D.germanNounPhrase(s, noun);
      add('DE_GENITIVATTRIBUT', 'Substantiv + Genitiv', 'B1', [...(head ? head.indices : [noun]), ...phrase.indices], !unique || !phrase.consistent);
    }
  };

  const comparison = () => {
    for (let i = 0; i < w.length; i++) {
      const readings = w[i].adjectives;
      if (!readings.length) continue;
      // leider and similar adverbs are no longer comparatives of their adjective.
      const comparative = GERMAN_FRONT_ADVERBS.has(w[i].lower) ? [] : readings.filter((a) => a.degree === 'COMPARATIVE');
      if (comparative.length) {
        const next = i + 1;
        const als = next < w.length && w[next].lower === 'als';
        const alsoPositive = readings.some((a) => a.degree === 'POSITIVE' && a.ending);
        const attributive = next < w.length && (w[next].nouns.length > 0 || w[next].adjectives.length > 0);
        // schöner Tag is a strong ending; the comparative needs als or a position where no noun follows.
        if (als || !alsoPositive || !attributive) add('DE_KOMPARATIV', 'Komparativ', 'A2', [i, ...(als ? [next] : [])]);
      }
      // nächste (Woche) is "next", a word of its own, not a comparison.
      if (readings.some((a) => a.degree === 'SUPERLATIVE') && !w[i].lower.startsWith('nächst')) {
        const am = i > 0 && w[i - 1].lower === 'am';
        add('DE_SUPERLATIV', 'Superlativ', 'A2', [...(am ? [i - 1] : []), i]);
      }
    }
  };

  // ---- simple tenses and moods
  const simpleTenses = () => {
    for (let i = 0; i < w.length; i++) {
      if (consumed.has(i) || w[i].punctuation || !GERMAN_VERBISH_TAGS.has(w[i].tag) || w[i].tag === 'ADJ') continue;
      const tenses = tensesOf(w[i].finite);
      if (tenses.has('PRESENT')) {
        if (i === firstOfSentence(i) && tenses.has('IMPERATIVE') && isCommand(i)) continue;
        add('DE_PRAESENS', 'Präsens', 'A1', [i], false, ...(tenses.has('SUBJUNCTIVE_I') ? ['DE_KONJUNKTIV_I'] : []));
      } else if (tenses.has('PRETERITE')) {
        add('DE_PRAETERITUM', 'Präteritum', 'A2', [i], false, ...(tenses.has('SUBJUNCTIVE_II') ? ['DE_KONJUNKTIV_II'] : []));
      } else if (tenses.has('SUBJUNCTIVE_II')) add('DE_KONJUNKTIV_II', 'Konjunktiv II', 'B1', [i]);
    }
  };

  const isPoliteCommand = (i) => w[i].tag === 'VERB' && w[i].verbWith('PRESENT', 3).some((r) => r.cell.plural) && w[i + 1]?.text === 'Sie' && s.endMark(i) !== '?';

  // Imperativ: a verb that opens the sentence, in imperative form, without a subject after it.
  const imperative = (i) => {
    if (i !== firstOfSentence(i)) return;
    if (w[i].verbWith('IMPERATIVE').length && isCommand(i)) add('DE_IMPERATIV', 'Imperativ', 'A1', [i]);
    else if (isPoliteCommand(i)) add('DE_IMPERATIV', 'Imperativ (Sie)', 'A1', [i, i + 1]);
  };

  // Konjunktiv I: a form that is not the indicative, after a third-person subject (Er sagte, er sei krank).
  const reportedSpeech = (i) => {
    if (!w[i].verbWith('SUBJUNCTIVE_I', 3).some((r) => !r.cell.plural)) return;
    // A capital Sie inside a sentence is the polite you (Gehen Sie bitte), not a third person.
    const formalSie = i > 0 && w[i - 1].text === 'Sie' && !s.isSentenceStart(i - 1);
    const indicative = w[i].verbWith('PRESENT', 3).some((r) => !r.cell.plural);
    const subject = i > 0 && D.GERMAN_THIRD_PERSON_SUBJECTS.has(w[i - 1].lower);
    if (formalSie || indicative || !subject || w[i].lower === 'bitte' || !GERMAN_VERBISH_TAGS.has(w[i].tag)) return;
    add('DE_KONJUNKTIV_I', 'Konjunktiv I (indirekte Rede)', 'B2', [i - 1, i]);
    consumed.add(i);
  };

  const isSubjunctiveTwo = (i) => aux(i, 'werden').some((r) => r.cell.tense === 'SUBJUNCTIVE_II') || w[i].verbWith('SUBJUNCTIVE_II').length > 0;

  // An unreal condition: Wenn ich Zeit hätte, würde ich kommen.
  const unrealConditions = () => {
    for (let i = 0; i < w.length; i++) {
      if (w[i].lower !== 'wenn' || w[i].punctuation) continue;
      const clause = s.clauseRange(i);
      const subjunctive = clause.find((it) => it > i && w[it].verbWith('SUBJUNCTIVE_II').length > 0 && w[it].verbWith('PRETERITE').length === 0);
      if (subjunctive == null) continue;
      let main = null;
      for (let it = lastOf(clause) + 1; it < w.length; it++) {
        if (!w[it].punctuation && isSubjunctiveTwo(it)) {
          main = it;
          break;
        }
      }
      if (main == null) continue;
      add('DE_KONDITIONAL_IRREAL', 'wenn … Konjunktiv II, … würde/Konjunktiv II', 'B1', [i, subjunctive, main]);
    }
  };

  const moods = () => {
    for (let i = 0; i < w.length; i++) {
      if (w[i].punctuation) continue;
      imperative(i);
      reportedSpeech(i);
    }
    unrealConditions();
  };

  // ---- questions, word order
  const subjectFollows = (verb) => {
    const next = w[verb + 1];
    return !!next && !next.punctuation && (D.GERMAN_SUBJECT_PRONOUNS.has(next.lower) || next.text === 'Sie' || D.GERMAN_DETERMINERS.has(next.lower) || next.nouns.length > 0);
  };

  // The finite verb that follows a sentence-opening adverb (Heute gehe ich), adverb and time noun (Heute Abend gehen wir) or preposition
  // with its noun phrase (Nach dem Essen trinken wir), when a subject follows it; null otherwise.
  const verbAfterOpener = (start) => {
    const first = w[start];
    let end;
    if ((first.tag === 'ADV' || GERMAN_FRONT_ADVERBS.has(first.lower)) && !D.GERMAN_QUESTION_WORDS.has(first.lower)) {
      end = w[start + 1]?.nouns.some((n) => GERMAN_TIME_NOUNS.has(n.noun.lemma)) ? start + 1 : start;
    } else if (D.GERMAN_PREPOSITIONS.has(first.lower) || D.GERMAN_CONTRACTIONS.has(first.lower)) {
      const complement = complementAfter(start);
      if (!complement || !complement.words.length) return null;
      end = lastOf(complement.words);
    } else return null;
    const verb = end + 1;
    const finite = verb < w.length && !w[verb].punctuation && w[verb].finite.length > 0 && ['VERB', 'AUX'].includes(w[verb].tag);
    return finite && subjectFollows(verb) ? verb : null;
  };

  const sentenceForms = () => {
    for (const start of sentenceStarts()) {
      const mark = s.endMark(start);
      const next = start + 1;
      if (D.GERMAN_QUESTION_WORDS.has(w[start].lower) && mark === '?') {
        let verb = null;
        for (let it = next; it < Math.min(w.length, next + 3); it++) {
          if (w[it].finite.length > 0 && !w[it].punctuation) {
            verb = it;
            break;
          }
        }
        if (verb != null) add('DE_W_FRAGE', 'W-Frage: Fragewort + Verb', 'A1', [start, verb]);
      } else if (mark === '?' && w[start].finite.length > 0 && ['VERB', 'AUX'].includes(w[start].tag)) {
        add('DE_JA_NEIN_FRAGE', 'Ja/Nein-Frage: Verb am Anfang', 'A1', [start]);
      } else {
        const verb = verbAfterOpener(start);
        if (verb != null) add('DE_INVERSION', 'Satzglied + Verb + Subjekt', 'A2', [start, verb]);
      }
    }
  };

  const clauseVerbCluster = (clause) => {
    const verbs = clause.filter((it) => !w[it].punctuation && w[it].verbs.length > 0 && ['VERB', 'AUX'].includes(w[it].tag));
    if (!verbs.length) return [];
    const cluster = [];
    let expected = lastOf(verbs);
    cluster.push(expected);
    for (const v of verbs.slice(0, -1).reverse()) {
      if (v === expected - 1) {
        cluster.push(v);
        expected = v;
      } else break;
    }
    return cluster.reverse();
  };

  const subordinatorMeaning = (lower) => {
    switch (lower) {
      case 'weil': case 'da': return ['DE_SUB_WEIL', 'A2'];
      case 'dass': return ['DE_SUB_DASS', 'A2'];
      case 'ob': return ['DE_SUB_OB', 'B1'];
      case 'wenn': case 'falls': return ['DE_SUB_WENN', 'A2'];
      case 'als': return ['DE_SUB_ALS', 'A2'];
      case 'obwohl': case 'obgleich': return ['DE_SUB_OBWOHL', 'B1'];
      case 'damit': return ['DE_SUB_DAMIT', 'B1'];
      case 'sodass': case 'indem': return ['DE_SUB_FOLGE', 'B2'];
      default: return ['DE_SUB_ZEIT', 'B1'];
    }
  };

  // A conjunction that sends the verb to the end of its clause (dass, weil, wenn …).
  const subordinator = (i) => {
    const lower = w[i].lower;
    if (!D.GERMAN_SUBORDINATORS.has(lower) || (!GERMAN_CLEAR_SUBORDINATORS.has(lower) && w[i].tag !== 'SCONJ')) return;
    const cluster = clauseVerbCluster(s.clauseRange(i)).filter((it) => it > i);
    const [meaning, level] = subordinatorMeaning(lower);
    add(meaning, `${lower} … Verb am Ende`, level, [i, ...cluster], cluster.every((it) => !w[it].finite.length));
  };

  // A relative pronoun after a noun and a comma, followed by a subject or a verb, not by a noun (that would be an article).
  const startsRelativeClause = (comma, first) => {
    const lower = w[first].lower;
    const afterWord = w[first + 1];
    const shape = D.GERMAN_RELATIVE_PRONOUNS.has(lower) && (!afterWord || (!afterWord.nouns.length && !D.GERMAN_DETERMINERS.has(afterWord.lower)) || ['dessen', 'deren'].includes(lower));
    const before = comma - 1;
    return shape && lower !== 'was' && lower !== 'wo' && before >= 0 && ['NOUN', 'PROPN', 'PRON'].includes(w[before].tag);
  };

  // The clause after a comma: a relative clause or an indirect question, when its verbs end it.
  const commaClause = (comma) => {
    const first = comma + 1;
    if (first >= w.length || w[first].punctuation) return;
    const clause = s.clauseRange(first);
    const cluster = clauseVerbCluster(clause).filter((it) => it > first);
    if (!cluster.some((it) => w[it].finite.length)) return;
    const verbFinal = lastOf(cluster) === lastOf(clause) || (lastOf(clause) > lastOf(cluster) && w[lastOf(clause)].punctuation && lastOf(cluster) === lastOf(clause) - 1);
    if (!verbFinal) return;
    const lower = w[first].lower;
    if (startsRelativeClause(comma, first)) add('DE_RELATIVSATZ', 'Relativsatz: Relativpronomen … Verb am Ende', 'B1', [first, ...cluster]);
    else if (D.GERMAN_QUESTION_WORDS.has(lower) && !['welche', 'welcher', 'welches'].includes(lower)) add('DE_INDIREKTE_FRAGE', 'indirekte Frage: Fragewort … Verb am Ende', 'B1', [first, ...cluster]);
  };

  const subordinateClauses = () => {
    for (let i = 0; i < w.length; i++) if (!w[i].punctuation) subordinator(i);
    for (let comma = 0; comma < w.length; comma++) if (w[comma].punctuation && w[comma].text === ',') commaClause(comma);
  };

  const small = () => {
    for (let i = 0; i < w.length; i++) {
      if (w[i].punctuation) continue;
      const lower = w[i].lower;
      if (D.GERMAN_COORDINATORS.has(lower) && w[i].tag === 'CCONJ') add('DE_KOORDINATION', 'und / aber / oder / denn / sondern', 'A1', [i]);
      if (lower === 'nicht') add('DE_NICHT', 'nicht', 'A1', [i]);
      if (lower.startsWith('kein') && D.GERMAN_DETERMINERS.has(lower)) add('DE_KEIN', 'kein-', 'A1', [i]);
      if (lower === 'es' && w[i + 1]?.lower === 'gibt') add('DE_ES_GIBT', 'es gibt + Akkusativ', 'A2', [i, i + 1]);
    }
  };

  compoundTenses();
  modalAndInfinitives();
  separableAndReflexive();
  verbPrepositions();
  adjectivePrepositions();
  simpleTenses();
  moods();
  sentenceForms();
  subordinateClauses();
  prepositions();
  objects();
  nounPhrases();
  comparison();
  small();

  const seen = new Set();
  return hits
    .filter((hit) => {
      const key = JSON.stringify([hit.meanings, germanSortedUnique(hit.words)]);
      return seen.has(key) ? false : (seen.add(key), true);
    })
    .map((hit) => {
      const ordered = germanSortedUnique(hit.words);
      return {
        form: hit.form, start: w[ordered[0]].start, end: w[lastOf(ordered)].end, meanings: hit.meanings, level: GERMAN_RULE_LEVELS[hit.meanings[0]] ?? hit.level,
        evidence: ordered.map((it) => [w[it].start, w[it].end]), tentative: hit.tentative,
      };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);
}

globalThis.DualSub = Object.assign(globalThis.DualSub || {}, { GERMAN_RULE_LEVELS, germanGrammar });
