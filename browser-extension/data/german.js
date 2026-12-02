// German learner help: verbs, nouns and adjectives of the bundled word lists, a line read word by word with Apache OpenNLP's German
// part-of-speech model, noun phrases and what the word card says about a word. Ports of the Android app's data/GermanConjugation.kt,
// GermanLexicon.kt, GermanFunctionWords.kt, GermanSentence.kt, GermanWordDetails.kt and GermanMorphology.kt, rule for rule, so the
// same line gives the same answer on the phone and here. No DOM and no fetch: the service worker passes the data in.
//
// Kotlin enums are strings here: cases 'NOMINATIVE' 'GENITIVE' 'DATIVE' 'ACCUSATIVE', genders 'MASCULINE' 'FEMININE' 'NEUTER', tenses
// 'PRESENT' 'PRETERITE' 'SUBJUNCTIVE_I' 'SUBJUNCTIVE_II' 'IMPERATIVE' 'PARTICIPLE_I' 'PARTICIPLE_II' 'INFINITIVE'. Data: Wiktionary (via
// Wiktextract) and FrequencyWords, CC BY-SA 4.0; the tagger model is Apache OpenNLP's, Apache License 2.0 (THIRD_PARTY_NOTICES.md).

const GERMAN_VOWELS = 'aeiouäöüy';
const GERMAN_SIBILANTS = 'sßxz';
const GERMAN_CASES = ['NOMINATIVE', 'GENITIVE', 'DATIVE', 'ACCUSATIVE'];
const GERMAN_GENDERS = ['MASCULINE', 'FEMININE', 'NEUTER'];
const GERMAN_TENSE_CODES = { PRESENT: 'pres', PRETERITE: 'prat', SUBJUNCTIVE_I: 'k1', SUBJUNCTIVE_II: 'k2', IMPERATIVE: 'imp', PARTICIPLE_I: 'pa1', PARTICIPLE_II: 'pa2', INFINITIVE: 'inf' };

const germanLast = (text) => text[text.length - 1];
const germanDropLast = (text, n) => text.slice(0, Math.max(0, text.length - n));
const germanCellKey = (tense, person, plural) => `${tense}|${person}|${plural ? 1 : 0}`;
const germanCell = (tense, person = 0, plural = false) => ({ tense, person, plural, code: GERMAN_TENSE_CODES[tense] + (person > 0 ? `${person}${plural ? 'p' : 's'}` : '') });
const germanIsUpper = (text) => /^\p{Lu}/u.test(text);

// ---- Verbs ----
const germanStem = (base) => (base.endsWith('en') ? germanDropLast(base, 2) : germanDropLast(base, 1));

// Whether -st, -t and -te take an e: arbeitet, atmet, rechnet, öffnet, but wohnt, kennt, lernt, kommt.
function germanNeedsE(stem) {
  if (stem.endsWith('d') || stem.endsWith('t')) return true;
  if (stem.length < 2 || !'mn'.includes(germanLast(stem))) return false;
  const before = stem[stem.length - 2];
  if (GERMAN_VOWELS.includes(before) || before === 'l' || before === 'r' || before === germanLast(stem)) return false;
  return !(before === 'h' && stem.length > 2 && GERMAN_VOWELS.includes(stem[stem.length - 3]));
}

const GERMAN_INSEPARABLE = ['be', 'emp', 'ent', 'er', 'ge', 'miss', 'ver', 'zer'];

function germanWeakParticiple(infinitive, base, prefix) {
  const stem = germanStem(base);
  const ending = germanNeedsE(stem) ? 'et' : 't';
  if (prefix) return `${prefix}ge${stem}${ending}`;
  if (infinitive.endsWith('ieren') || GERMAN_INSEPARABLE.some((p) => infinitive.startsWith(p))) return stem + ending;
  return `ge${stem}${ending}`;
}

// The cells of one verb's conjugation table while it is built.
function germanFormTable() {
  const cells = new Map(); // key -> { cell, set }
  return {
    cells,
    add(tense, person, plural, ...forms) {
      const key = germanCellKey(tense, person, plural);
      if (!cells.has(key)) cells.set(key, { cell: germanCell(tense, person, plural), set: new Set() });
      for (const form of forms) if (form) cells.get(key).set.add(form);
    },
    forms: (tense, person, plural) => [...cells.get(germanCellKey(tense, person, plural)).set],
  };
}

// A verb of de-verbs.txt. Only the principal parts the rules cannot derive are stored; the rest are derived exactly as
// tools/german/build_german_data.py does. `prefix` is a separable prefix; `base` is the verb without it.
class GermanVerb {
  constructor(infinitive, auxiliaries, modal, reflexive, prefix, present3Given, past3Given, participlesGiven, subjunctive2Given) {
    Object.assign(this, { infinitive, auxiliaries, modal, reflexive, prefix, present3Given, past3Given, participlesGiven, subjunctive2Given });
    this.base = prefix && infinitive.startsWith(prefix) ? infinitive.slice(prefix.length) : infinitive;
    this.stem = germanStem(this.base);
    this.present3 = present3Given || this.stem + (germanNeedsE(this.stem) ? 'et' : 't');
    this.past3 = past3Given || this.stem + (germanNeedsE(this.stem) ? 'ete' : 'te');
    this.participle = participlesGiven[0] ?? germanWeakParticiple(infinitive, this.base, prefix);
    this.participles = participlesGiven.length ? participlesGiven : [this.participle];
  }

  get separable() {
    return this.prefix.length > 0;
  }

  get takesSein() {
    return this.auxiliaries.includes('s');
  }

  get takesHaben() {
    return this.auxiliaries.includes('h') || this.auxiliaries === '';
  }

  get hasRegularPast() {
    return this.past3Given === '';
  }

  get weakType() {
    return this.past3Given === '' || this.past3.endsWith('te');
  }

  // Every form of every cell. The finite cells are the detached forms (steht); see `attached`.
  get forms() {
    return (this._forms ??= this.buildForms());
  }

  // The finite cells of a separable verb with its prefix in front (aufsteht), as in a subordinate clause.
  get attached() {
    return (this._attached ??= new Map([...this.forms].map(([key, { cell, set }]) => [key, cell.person > 0 && this.separable ? new Set([...set].map((f) => this.prefix + f)) : set])));
  }

  // Principal parts the rules cannot derive, as the stems analysis may meet them (gib, ging, hielt).
  get irregularStems() {
    if (this._irregular) return this._irregular;
    const out = new Set();
    // A regular verb is found by stripping endings, so its table is not built just to index it.
    if (!(this.present3Given === '' && this.past3Given === '' && this.subjunctive2Given.length === 0 && this.infinitive !== 'sein')) {
      for (const part of [this.present3Given, this.past3Given, ...this.subjunctive2Given]) if (part) out.add(part);
      if (this.present3Given.endsWith('t')) out.add(germanDropLast(this.present3Given, 1));
      if (this.present3Given) {
        out.add(this.presentSecond());
        if (!this.modal) for (const form of this.imperativeSingular()) if (form) out.add(form);
      }
      if (this.infinitive === 'sein') for (const { set } of this.forms.values()) for (const form of set) out.add(form);
    }
    return (this._irregular = out);
  }

  get pluralStem() {
    return this.base === 'tun' ? 'tu' : this.stem;
  }

  pluralEnding() {
    return this.pluralStem + (germanNeedsE(this.stem) ? 'et' : 't');
  }

  buildForms() {
    const table = germanFormTable();
    this.addPresent(table);
    this.addPreterite(table);
    this.addSubjunctiveI(table);
    this.addSubjunctiveII(table);
    this.addImperativeAndParticiples(table);
    return table.cells;
  }

  addPresent(table) {
    const sein = this.infinitive === 'sein';
    const stem = this.stem;
    let first;
    if (sein) first = ['bin'];
    else if (this.modal) first = [this.present3];
    else if (this.base.endsWith('eln')) first = [`${germanDropLast(stem, 2)}le`, `${stem}e`, stem];
    else if (this.base.endsWith('ern')) first = [`${stem}e`, `${germanDropLast(stem, 2)}re`, stem];
    else first = [`${stem}e`];
    table.add('PRESENT', 1, false, ...first);
    table.add('PRESENT', 2, false, this.presentSecond());
    table.add('PRESENT', 3, false, sein ? 'ist' : this.present3);
    table.add('PRESENT', 1, true, sein ? 'sind' : this.base);
    table.add('PRESENT', 2, true, sein ? 'seid' : this.pluralEnding());
    table.add('PRESENT', 3, true, sein ? 'sind' : this.base);
  }

  // Präteritum: the stored form is the 1st and 3rd person singular; the rest are its endings.
  addPreterite(table) {
    const past = this.past3;
    const dentalEnd = past.endsWith('d') || past.endsWith('t') || past.endsWith('sch');
    const sibilantEnd = GERMAN_SIBILANTS.includes(germanLast(past));
    table.add('PRETERITE', 1, false, past);
    table.add('PRETERITE', 3, false, past);
    if (past.endsWith('e')) {
      table.add('PRETERITE', 2, false, `${past}st`);
      table.add('PRETERITE', 1, true, `${past}n`);
      table.add('PRETERITE', 2, true, `${past}t`);
    } else {
      if (sibilantEnd) table.add('PRETERITE', 2, false, `${past}t`, `${past}est`);
      else if (dentalEnd) table.add('PRETERITE', 2, false, `${past}st`, `${past}est`);
      else table.add('PRETERITE', 2, false, `${past}st`);
      table.add('PRETERITE', 1, true, `${past}en`);
      table.add('PRETERITE', 2, true, past + (dentalEnd ? 'et' : 't'));
    }
    table.add('PRETERITE', 3, true, ...table.forms('PRETERITE', 1, true));
  }

  addSubjunctiveI(table) {
    if (this.infinitive === 'sein') {
      table.add('SUBJUNCTIVE_I', 1, false, 'sei');
      table.add('SUBJUNCTIVE_I', 2, false, 'seist', 'seiest');
      table.add('SUBJUNCTIVE_I', 3, false, 'sei');
      table.add('SUBJUNCTIVE_I', 1, true, 'seien');
      table.add('SUBJUNCTIVE_I', 2, true, 'seiet');
      table.add('SUBJUNCTIVE_I', 3, true, 'seien');
      return;
    }
    // -eln and -ern verbs drop one e (sammle, wandre) or keep both (sammele, wandere).
    const contracts = this.base.endsWith('eln') || this.base.endsWith('ern');
    const stem = this.stem;
    const kStems = [stem, ...(contracts ? [germanDropLast(stem, 2) + germanLast(stem)] : [])];
    const plural = this.base === 'tun' ? 'tuen' : this.base;
    table.add('SUBJUNCTIVE_I', 1, false, ...kStems.map((s) => `${s}e`));
    table.add('SUBJUNCTIVE_I', 2, false, ...kStems.map((s) => `${s}est`));
    table.add('SUBJUNCTIVE_I', 3, false, ...kStems.map((s) => `${s}e`));
    table.add('SUBJUNCTIVE_I', 1, true, plural);
    table.add('SUBJUNCTIVE_I', 2, true, ...kStems.map((s) => `${s}et`));
    table.add('SUBJUNCTIVE_I', 3, true, plural);
  }

  // Konjunktiv II: the stored forms, or the preterite of a weak verb.
  addSubjunctiveII(table) {
    const second = this.subjunctive2Given.length ? this.subjunctive2Given : this.weakType ? [this.past3] : [];
    for (const form of second) {
      const bare = form.endsWith('e') ? form.slice(0, -1) : form;
      const ends = form.endsWith('e');
      table.add('SUBJUNCTIVE_II', 1, false, form);
      table.add('SUBJUNCTIVE_II', 3, false, form);
      table.add('SUBJUNCTIVE_II', 2, false, ends ? `${form}st` : `${form}est`, `${bare}st`);
      table.add('SUBJUNCTIVE_II', 1, true, ends ? `${form}n` : `${form}en`);
      table.add('SUBJUNCTIVE_II', 3, true, ends ? `${form}n` : `${form}en`);
      table.add('SUBJUNCTIVE_II', 2, true, ends ? `${form}t` : `${form}et`, `${bare}t`);
    }
  }

  addImperativeAndParticiples(table) {
    const sein = this.infinitive === 'sein';
    if (!this.modal) {
      table.add('IMPERATIVE', 2, false, ...this.imperativeSingular());
      table.add('IMPERATIVE', 2, true, sein ? 'seid' : this.pluralEnding());
    }
    const presentParticiple = sein ? 'seiend' : this.base === 'tun' ? `${germanDropLast(this.infinitive, 1)}end` : `${this.infinitive}d`;
    table.add('PARTICIPLE_I', 0, false, presentParticiple);
    table.add('PARTICIPLE_II', 0, false, ...this.participles);
    table.add('INFINITIVE', 0, false, this.infinitive);
  }

  presentSecond() {
    const p3 = this.present3;
    const stem = this.stem;
    if (this.infinitive === 'sein') return 'bist';
    if (this.base === 'werden') return 'wirst';
    if (this.modal) return p3 + (GERMAN_SIBILANTS.includes(germanLast(p3)) ? 't' : 'st');
    if (this.present3Given) {
      if (p3.endsWith('st') || p3.endsWith('ßt') || p3.endsWith('zt') || p3.endsWith('xt')) return p3;
      if (stem.endsWith('t')) return `${p3}st`;
      if (p3.endsWith('t')) return `${germanDropLast(p3, 1)}st`;
      return `${p3}st`;
    }
    if (GERMAN_SIBILANTS.includes(germanLast(stem))) return `${stem}t`;
    if (germanNeedsE(stem)) return `${stem}est`;
    return `${stem}st`;
  }

  imperativeSingular() {
    if (this.infinitive === 'sein') return ['sei'];
    if (this.base === 'werden') return ['werde'];
    const given = this.present3Given;
    if (given && this.eChangesToI(given)) return [this.stem.endsWith('t') ? given : given.replace(/t$/, '')];
    const dropped = this.base.endsWith('eln') || this.base.endsWith('ern') ? `${germanDropLast(this.stem, 2)}${germanLast(this.stem)}e` : '';
    return [this.stem, `${this.stem}e`, dropped];
  }

  eChangesToI(p3) {
    const bare = this.stem.endsWith('t') ? p3 : p3.replace(/t$/, '');
    for (let at = 0; at < bare.length; at++) {
      if (at < this.stem.length && bare[at] !== this.stem[at]) return this.stem[at] === 'e' && bare[at] === 'i';
    }
    return false;
  }
}

// Parses a line of de-verbs.txt: lemma|flags(+prefix)|3sg|preterite|participle|subjunctive II (a/b).
function parseGermanVerb(line) {
  const parts = line.split('|');
  if (parts.length < 6 || !parts[0]) return null;
  const plus = parts[1].indexOf('+');
  const flags = plus < 0 ? parts[1] : parts[1].slice(0, plus);
  const prefix = plus < 0 ? '' : parts[1].slice(plus + 1);
  return new GermanVerb(
    parts[0],
    [...flags].filter((c) => c === 'h' || c === 's').join(''),
    flags.includes('m'),
    flags.includes('r'),
    prefix,
    parts[2],
    parts[3],
    parts[4].split('/').filter(Boolean),
    parts[5].split('/').filter(Boolean),
  );
}

// ---- Lexicon ----
const germanExpand = (lemma, field) => (field === '-' ? null : field === '=' ? lemma : field.startsWith('+') ? lemma + field.slice(1) : field);

function parseGermanNoun(parts) {
  const genders = [...parts[2]].map((c) => ({ m: 'MASCULINE', f: 'FEMININE', n: 'NEUTER' })[c]).filter(Boolean);
  if (!genders.length) return null;
  const lemma = parts[1];
  const genitives = parts[3].split('/').map((f) => germanExpand(lemma, f)).filter((f) => f != null);
  const plurals = parts[4].split('/').map((f) => germanExpand(lemma, f)).filter((f) => f != null);
  return { lemma, genders, genitives: genitives.length ? genitives : [lemma], plurals, weak: parts[5].includes('w') };
}

function parseGermanAdjective(parts) {
  const lemma = parts[1];
  const comparative = parts[2] || (lemma.endsWith('e') ? `${lemma}r` : `${lemma}er`);
  const given = parts[3].replace(/en$/, '');
  const superlative = given || lemma + (lemma.endsWith('d') || lemma.endsWith('t') || 'sßxz'.includes(germanLast(lemma)) || lemma.endsWith('sch') ? 'est' : 'st');
  return { lemma, comparative, superlative };
}

const germanDativePlural = (plural) => (plural.endsWith('n') || plural.endsWith('s') ? plural : `${plural}n`);
const GERMAN_VERB_ENDINGS = ['e', 'est', 'st', 't', 'et', 'en', 'n', 'te', 'test', 'ten', 'tet', 'ete', 'etest', 'eten', 'etet', 'd'];
const GERMAN_ADJECTIVE_ENDING_LIST = ['', 'e', 'en', 'em', 'er', 'es'];

class GermanLexicon {
  constructor(verbs, nouns, adjectives) {
    this.verbs = new Map(verbs.map((v) => [v.infinitive, v]));
    this.byBase = new Map();
    this.byStem = new Map();
    this.byParticiple = new Map();
    const push = (map, key, value) => (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));
    for (const verb of verbs) {
      push(this.byBase, verb.base, verb);
      for (const stem of verb.irregularStems) push(this.byStem, stem, verb);
      for (const part of verb.participles) push(this.byParticiple, part, verb);
    }
    this.prefixes = [...new Set(verbs.map((v) => v.prefix).filter(Boolean))].sort((a, b) => b.length - a.length);
    this.nouns = new Map(nouns.map((n) => [n.lemma, n]));
    this.adjectives = new Map(adjectives.map((a) => [a.lemma, a]));
    this.comparatives = new Map(adjectives.map((a) => [a.comparative, a]));
    this.superlatives = new Map(adjectives.map((a) => [a.superlative, a]));
    this.nounForms = new Map();
    const all = new Set(GERMAN_CASES);
    const put = (form, reading) => push(this.nounForms, form, reading);
    for (const noun of nouns) {
      // Frau lists the genitives Frau and Frauen: the lemma itself is a genitive, so it has all four cases.
      const same = noun.genitives.includes(noun.lemma);
      const singular = noun.weak ? new Set(['NOMINATIVE']) : same ? all : new Set(['NOMINATIVE', 'DATIVE', 'ACCUSATIVE']);
      put(noun.lemma, { noun, cases: singular, plural: false });
      for (const genitive of noun.genitives.filter((g) => g !== noun.lemma)) {
        put(genitive, { noun, cases: noun.weak ? new Set(['GENITIVE', 'DATIVE', 'ACCUSATIVE']) : new Set(['GENITIVE']), plural: false });
      }
      // The old dative -e (dem Hause), still used in set phrases, for masculine and neuter nouns.
      if (!noun.weak && !noun.genders.includes('FEMININE') && !noun.lemma.endsWith('e')) put(`${noun.lemma}e`, { noun, cases: new Set(['DATIVE']), plural: false });
      // A plural equal to the lemma next to a real plural is a collective use (zehn Mann), not a reading to offer.
      const real = noun.plurals.filter((p) => p !== noun.lemma);
      for (const plural of real.length ? real : noun.plurals) {
        const dative = germanDativePlural(plural);
        put(plural, { noun, cases: plural === dative ? all : new Set(['NOMINATIVE', 'GENITIVE', 'ACCUSATIVE']), plural: true });
        if (dative !== plural) put(dative, { noun, cases: new Set(['DATIVE']), plural: true });
      }
    }
  }

  // Every reading of the verb form [surface] (any capitalisation), likeliest verbs first by lexicon order.
  verbReadings(surface) {
    const word = surface.toLowerCase();
    const candidates = new Set();
    this.collect(word, candidates);
    for (const prefix of this.prefixes) if (word.length > prefix.length + 2 && word.startsWith(prefix)) this.collect(word.slice(prefix.length), candidates);
    for (const verb of this.byParticiple.get(word) ?? []) candidates.add(verb);
    const out = [];
    const seen = new Set();
    const ids = (this._ids ??= new Map());
    const idOf = (verb) => ids.get(verb) ?? (ids.set(verb, ids.size), ids.get(verb));
    for (const verb of candidates) {
      for (const [key, { cell, set }] of verb.forms) {
        const attached = verb.attached.get(key);
        const add = (isAttached) => {
          const id = `${idOf(verb)}|${key}|${isAttached}`;
          if (!seen.has(id)) (seen.add(id), out.push({ verb, cell, attached: isAttached }));
        };
        if (set.has(word)) add(false);
        if (verb.separable && cell.person > 0 && attached.has(word)) add(true);
      }
    }
    return out;
  }

  collect(word, into) {
    const add = (list) => list && list.forEach((v) => into.add(v));
    add(this.byBase.get(word));
    // The bare stem is the imperative of a regular verb (geh, komm, wander).
    add(this.byBase.get(`${word}en`));
    add(this.byBase.get(`${word}n`));
    add(this.byStem.get(word));
    for (const ending of GERMAN_VERB_ENDINGS) {
      if (!word.endsWith(ending) || word.length <= ending.length) continue;
      const stem = word.slice(0, word.length - ending.length);
      add(this.byBase.get(stem)); // a present participle is the infinitive plus -d (liegend)
      add(this.byBase.get(`${stem}en`));
      add(this.byBase.get(`${stem}n`));
      if (stem.endsWith('l') || stem.endsWith('r')) add(this.byBase.get(`${germanDropLast(stem, 1)}e${germanLast(stem)}n`));
      add(this.byStem.get(stem));
    }
  }

  // The noun readings of [surface] as it is written (nouns are capitalised); empty when it is not a listed noun form.
  nounReadings(surface) {
    return this.nounForms.get(surface) ?? [];
  }

  adjectiveReadings(surface) {
    const word = surface.toLowerCase();
    const out = [];
    const seen = new Set();
    const add = (adjective, degree, ending) => {
      const key = `${adjective.lemma}|${degree}|${ending}`;
      if (!seen.has(key)) (seen.add(key), out.push({ adjective, degree, ending }));
    };
    for (const ending of GERMAN_ADJECTIVE_ENDING_LIST) {
      if (!word.endsWith(ending) || word.length - ending.length < 2) continue;
      const stem = word.slice(0, word.length - ending.length);
      const positives = new Set([stem, `${stem}e`]);
      if (stem.length > 2) positives.add(`${germanDropLast(stem, 1)}e${germanLast(stem)}`); // teur-er -> teuer, dunkl-e -> dunkel
      for (const candidate of positives) if (this.adjectives.has(candidate)) add(this.adjectives.get(candidate), 'POSITIVE', ending);
      if (this.comparatives.has(stem)) add(this.comparatives.get(stem), 'COMPARATIVE', ending);
      if (this.superlatives.has(stem)) add(this.superlatives.get(stem), 'SUPERLATIVE', ending);
    }
    return out;
  }

  isAdjectiveLemma(word) {
    return this.adjectives.has(word);
  }
}

// Parses de-verbs.txt and de-words.txt (comment lines start with #).
function loadGermanLexicon(verbsText, wordsText) {
  const lines = (text) => text.split(/\r\n|\r|\n/).filter((l) => !l.startsWith('#') && l.trim());
  const verbs = lines(verbsText).map(parseGermanVerb).filter(Boolean);
  const nouns = [];
  const adjectives = [];
  for (const line of lines(wordsText)) {
    const parts = line.split('|');
    if (parts[0] === 'N' && parts.length >= 6) {
      const noun = parseGermanNoun(parts);
      if (noun) nouns.push(noun);
    } else if (parts[0] === 'A' && parts.length >= 4) adjectives.push(parseGermanAdjective(parts));
  }
  return new GermanLexicon(verbs, nouns, adjectives);
}

// ---- Function words (closed classes) ----
const germanFeature = (kase, gender, plural) => ({ case: kase, gender, plural, key: `${kase}|${gender ?? ''}|${plural ? 1 : 0}` });
const germanSg = (kase, ...genders) => genders.map((g) => germanFeature(kase, g, false));
const germanPl = (...cases) => cases.map((c) => germanFeature(c, null, true));
const germanFeatureSet = (list) => new Map(list.map((f) => [f.key, f]));
const germanIntersect = (a, b) => new Map([...a].filter(([key]) => b.has(key)));
const [M, F, N] = GERMAN_GENDERS;
const [NOM, GEN, DAT, ACC] = GERMAN_CASES;

const GERMAN_DER_WORD_ENDINGS = {
  er: [...germanSg(NOM, M), ...germanSg(DAT, F), ...germanSg(GEN, F), ...germanPl(GEN)],
  e: [...germanSg(NOM, F), ...germanSg(ACC, F), ...germanPl(NOM, ACC)],
  es: [...germanSg(NOM, N), ...germanSg(ACC, N), ...germanSg(GEN, M, N)],
  en: [...germanSg(ACC, M), ...germanPl(DAT)],
  em: germanSg(DAT, M, N),
};
const germanEinWordEndings = (plural) => ({
  '': [...germanSg(NOM, M, N), ...germanSg(ACC, N)],
  e: [...germanSg(NOM, F), ...germanSg(ACC, F), ...(plural ? germanPl(NOM, ACC) : [])],
  en: [...germanSg(ACC, M), ...(plural ? germanPl(DAT) : [])],
  em: germanSg(DAT, M, N),
  er: [...germanSg(DAT, F), ...germanSg(GEN, F), ...(plural ? germanPl(GEN) : [])],
  es: germanSg(GEN, M, N),
});
const GERMAN_DEFINITE = {
  der: [...germanSg(NOM, M), ...germanSg(DAT, F), ...germanSg(GEN, F), ...germanPl(GEN)],
  die: [...germanSg(NOM, F), ...germanSg(ACC, F), ...germanPl(NOM, ACC)],
  das: [...germanSg(NOM, N), ...germanSg(ACC, N)],
  den: [...germanSg(ACC, M), ...germanPl(DAT)],
  dem: germanSg(DAT, M, N),
  des: germanSg(GEN, M, N),
};

// Determiners by lowercase form, each with the readings it can have: { features: Map, declension }.
const GERMAN_DETERMINERS = new Map();
{
  const put = (form, features, declension) => {
    const reading = { features: germanFeatureSet(features), declension };
    GERMAN_DETERMINERS.has(form) ? GERMAN_DETERMINERS.get(form).push(reading) : GERMAN_DETERMINERS.set(form, [reading]);
  };
  for (const [form, f] of Object.entries(GERMAN_DEFINITE)) put(form, f, 'WEAK');
  for (const stem of ['dies', 'jen', 'jed', 'welch', 'manch', 'solch']) for (const [ending, f] of Object.entries(GERMAN_DER_WORD_ENDINGS)) put(stem + ending, f, 'WEAK');
  for (const stem of ['kein', 'mein', 'dein', 'sein', 'ihr', 'unser', 'euer', 'ein']) {
    for (const [ending, f] of Object.entries(germanEinWordEndings(stem !== 'ein'))) {
      // unser/euer drop an e before an ending: unsre, eure
      put(stem + ending, f, 'MIXED');
      if (stem === 'euer' && ending) put(`eur${ending}`, f, 'MIXED');
      if (stem === 'unser' && ending) put(`unsr${ending}`, f, 'MIXED');
    }
  }
}

// Which adjective endings are possible for each declension, and the features each ending marks.
const GERMAN_ADJECTIVE_ENDINGS = {
  WEAK: { e: germanFeatureSet([...germanSg(NOM, M, F, N), ...germanSg(ACC, F, N)]), en: germanFeatureSet([...germanSg(ACC, M), ...germanSg(GEN, M, F, N), ...germanSg(DAT, M, F, N), ...germanPl(NOM, GEN, DAT, ACC)]) },
  MIXED: {
    er: germanFeatureSet(germanSg(NOM, M)),
    e: germanFeatureSet([...germanSg(NOM, F), ...germanSg(ACC, F)]),
    es: germanFeatureSet([...germanSg(NOM, N), ...germanSg(ACC, N)]),
    en: germanFeatureSet([...germanSg(ACC, M), ...germanSg(GEN, M, F, N), ...germanSg(DAT, M, F, N), ...germanPl(NOM, GEN, DAT, ACC)]),
  },
  STRONG: {
    er: germanFeatureSet([...germanSg(NOM, M), ...germanSg(GEN, F), ...germanSg(DAT, F), ...germanPl(GEN)]),
    e: germanFeatureSet([...germanSg(NOM, F), ...germanSg(ACC, F), ...germanPl(NOM, ACC)]),
    es: germanFeatureSet([...germanSg(NOM, N), ...germanSg(ACC, N)]),
    en: germanFeatureSet([...germanSg(ACC, M), ...germanSg(GEN, M, N), ...germanPl(DAT)]),
    em: germanFeatureSet(germanSg(DAT, M, N)),
  },
};

// What a preposition governs; a Wechselpräposition takes the accusative for a direction and the dative for a place.
const GERMAN_PREPOSITIONS = new Map();
for (const w of ['durch', 'für', 'gegen', 'ohne', 'um', 'bis', 'entlang']) GERMAN_PREPOSITIONS.set(w, 'ACCUSATIVE');
for (const w of ['aus', 'bei', 'mit', 'nach', 'seit', 'von', 'zu', 'gegenüber', 'ab', 'außer']) GERMAN_PREPOSITIONS.set(w, 'DATIVE');
for (const w of ['wegen', 'trotz', 'während', 'statt', 'anstatt', 'innerhalb', 'außerhalb', 'aufgrund', 'anlässlich']) GERMAN_PREPOSITIONS.set(w, 'GENITIVE');
for (const w of ['an', 'auf', 'hinter', 'in', 'neben', 'über', 'unter', 'vor', 'zwischen']) GERMAN_PREPOSITIONS.set(w, 'TWO_WAY');

// Contractions of a preposition and an article: the government and the article's features (im = in dem).
const GERMAN_CONTRACTIONS = new Map([
  ['im', ['in', germanSg(DAT, M, N)]], ['am', ['an', germanSg(DAT, M, N)]], ['vom', ['von', germanSg(DAT, M, N)]], ['beim', ['bei', germanSg(DAT, M, N)]],
  ['zum', ['zu', germanSg(DAT, M, N)]], ['zur', ['zu', germanSg(DAT, F)]], ['ins', ['in', germanSg(ACC, N)]], ['ans', ['an', germanSg(ACC, N)]],
  ['aufs', ['auf', germanSg(ACC, N)]], ['ums', ['um', germanSg(ACC, N)]], ['fürs', ['für', germanSg(ACC, N)]], ['durchs', ['durch', germanSg(ACC, N)]],
]);

const GERMAN_REFLEXIVE_PRONOUNS = new Set(['mich', 'dich', 'sich', 'uns', 'euch', 'mir', 'dir']);
const GERMAN_SUBORDINATORS = new Set(['dass', 'weil', 'da', 'wenn', 'als', 'ob', 'obwohl', 'obgleich', 'damit', 'bevor', 'nachdem', 'während', 'falls', 'sobald', 'solange', 'seitdem', 'sodass', 'indem', 'bis', 'seit', 'ehe']);
const GERMAN_QUESTION_WORDS = new Set(['wer', 'was', 'wo', 'wann', 'warum', 'wie', 'wen', 'wem', 'wessen', 'wohin', 'woher', 'welche', 'welcher', 'welches', 'welchen', 'welchem', 'weshalb', 'wieso', 'wieviel']);
const GERMAN_RELATIVE_PRONOUNS = new Set(['der', 'die', 'das', 'den', 'dem', 'dessen', 'deren', 'denen', 'welche', 'welcher', 'welches', 'welchen', 'welchem', 'was', 'wo']);
const GERMAN_SUBJECT_PRONOUNS = new Set(['ich', 'du', 'er', 'sie', 'es', 'wir', 'ihr', 'man']);
const GERMAN_THIRD_PERSON_SUBJECTS = new Set(['er', 'sie', 'es', 'man']);
// Degree words that may stand between a determiner and an adjective (ein ganz neues Kleid); they are not adjectives.
const GERMAN_INTENSIFIERS = new Set(['sehr', 'ganz', 'so', 'zu', 'ziemlich', 'besonders', 'äußerst', 'recht', 'relativ', 'wirklich', 'total', 'völlig', 'richtig', 'echt', 'extrem', 'unglaublich', 'überaus', 'höchst', 'reichlich', 'ausgesprochen', 'fast', 'etwas', 'ungemein']);
const GERMAN_COORDINATORS = new Set(['und', 'aber', 'oder', 'denn', 'sondern']);

// Every word the closed classes are known to contain. The tagger gives an unknown word one of these classes as a guess, so a word
// with such a tag that is not in this set is not trusted to be a function word.
const GERMAN_FUNCTION_WORDS = new Set([
  ...GERMAN_PREPOSITIONS.keys(), ...GERMAN_CONTRACTIONS.keys(), ...GERMAN_DETERMINERS.keys(), ...GERMAN_SUBORDINATORS, ...GERMAN_COORDINATORS,
  ...GERMAN_QUESTION_WORDS, ...GERMAN_RELATIVE_PRONOUNS, ...GERMAN_SUBJECT_PRONOUNS, ...GERMAN_REFLEXIVE_PRONOUNS,
  'zu', 'nicht', 'nur', 'auch', 'noch', 'schon', 'sehr', 'so', 'wie', 'als', 'dann', 'denn', 'doch', 'ja', 'nein',
]);

// The cases a personal pronoun can stand in (mir is only dative, sie is nominative or accusative).
const GERMAN_PRONOUN_CASES = new Map([
  ['ich', [NOM]], ['du', [NOM]], ['er', [NOM]], ['wir', [NOM]], ['mich', [ACC]], ['dich', [ACC]], ['ihn', [ACC]], ['mir', [DAT]], ['dir', [DAT]],
  ['ihm', [DAT]], ['ihnen', [DAT]], ['uns', [DAT, ACC]], ['euch', [DAT, ACC]], ['sie', [NOM, ACC]], ['es', [NOM, ACC]],
]);

// ---- A line, word by word ----
const GERMAN_NON_VERB_TAGS = new Set(['NOUN', 'PROPN', 'PUNCT', 'DET', 'ADP', 'CCONJ', 'SCONJ', 'NUM', 'SYM', 'PRON']);
const GERMAN_NOUN_TAGS = new Set(['NOUN', 'PROPN', 'X', 'ADJ']);
const GERMAN_ADJECTIVE_TAGS = new Set(['ADJ', 'ADV', 'VERB']);
const GERMAN_NOUNISH_TAGS = new Set(['PROPN', 'NOUN', 'X']);
const GERMAN_CLOSED_CLASS_TAGS = new Set(['ADP', 'CCONJ', 'SCONJ', 'DET', 'PRON', 'PART', 'INTJ']);
const GERMAN_CLAUSE_MARKS = ',;:.!?';

function makeGermanWord(index, text, start, end, tag, punctuation, verbs, nouns, adjectives) {
  return {
    index, text, start, end, tag, punctuation, verbs, nouns, adjectives, lower: text.toLowerCase(),
    isTag: (...tags) => tags.includes(tag),
    get finite() {
      return this.verbs.filter((r) => r.cell.person > 0);
    },
    verbWith(tense, person = 0) {
      return this.verbs.filter((r) => r.cell.tense === tense && (person === 0 || r.cell.person === person));
    },
    isForm(lemma, tense = null) {
      return this.verbs.some((r) => r.verb.base === lemma && (tense == null || r.cell.tense === tense));
    },
  };
}

// A line split into words and clauses; clauses end at a comma, semicolon, colon or sentence mark.
class GermanSentence {
  constructor(text, words) {
    this.text = text;
    this.words = words;
    this.clauseOf = new Array(words.length);
    let clause = 0;
    words.forEach((word, i) => {
      this.clauseOf[i] = clause;
      if (word.punctuation && GERMAN_CLAUSE_MARKS.includes(word.text)) clause++;
    });
  }

  clauseRange(index) {
    const clause = this.clauseOf[index];
    const first = this.clauseOf.indexOf(clause);
    const last = this.clauseOf.lastIndexOf(clause);
    return Array.from({ length: last - first + 1 }, (_, k) => first + k);
  }

  // The words of the clause around [index] that are not punctuation.
  clauseWords(index) {
    return this.clauseRange(index).map((i) => this.words[i]).filter((w) => !w.punctuation);
  }

  // The index of the next word after [index] in the same clause, or -1.
  nextInClause(index) {
    const next = index + 1;
    return next < this.words.length && this.clauseOf[next] === this.clauseOf[index] && !this.words[next].punctuation ? next : -1;
  }

  isSentenceStart(index) {
    return this.words.slice(0, index).every((w) => w.punctuation && '"\'„“«('.includes(w.text));
  }

  // The terminating mark of the sentence the word [index] is in: "?", "!", "." or "" when there is none.
  endMark(index) {
    for (let i = index; i < this.words.length; i++) if (this.words[i].punctuation && '.!?'.includes(this.words[i].text)) return this.words[i].text;
    return '';
  }
}

// Whether a word the tagger gave a noun tag, or a closed-class tag it is not a member of, is really a verb. German nouns are
// capitalised, so a lowercase "noun" is a mis-tag (ruf mich an), unless the line has no capitals at all, where spelling says nothing.
function germanMistaggedVerb(tokens, index, nouns, readings, lineHasCapitals) {
  const word = tokens[index].text;
  if (!germanIsUpper(word)) return lineHasCapitals;
  const opens = index === 0 || ['.', '!', '?'].includes(tokens[index - 1].text);
  if (!opens) return false;
  if (!nouns.length) return true;
  const next = tokens[index + 1]?.text.toLowerCase();
  const objectFollows = next != null && (GERMAN_DETERMINERS.has(next) || GERMAN_PRONOUN_CASES.has(next));
  return objectFollows && readings.some((r) => r.cell.tense === 'IMPERATIVE');
}

// A capitalised adjective that opens a sentence before a noun (Frische Milch) is often tagged as a noun.
function germanOpeningAdjective(tokens, index, lexicon) {
  if (index !== 0 || !germanIsUpper(tokens[index].text)) return false;
  const next = tokens[index + 1]?.text;
  return next != null && germanIsUpper(next) && lexicon.nounReadings(next).length > 0;
}

// An adjective the lexicon does not list: its ending guessed from the spelling, so the noun phrase can still be read.
function germanGuessedAdjective(word) {
  const lower = word.toLowerCase();
  const ending = ['en', 'em', 'er', 'es', 'e'].find((e) => lower.endsWith(e) && lower.length > e.length + 1);
  return ending ? [{ adjective: { lemma: lower, comparative: lower, superlative: lower }, degree: 'POSITIVE', ending }] : [];
}

// The words of a line with the lexicon's readings. [tokens] are DualSub.tagEnglish's: { text, start, tag, isWord }.
function germanSentence(tokens, lexicon, text) {
  const anyCapital = tokens.some((t) => t.isWord && germanIsUpper(t.text));
  const words = tokens.map((token, index) => {
    const word = token.text;
    const start = token.start;
    const end = start + word.length;
    if (!token.isWord) return makeGermanWord(index, word, start, end, 'PUNCT', true, [], [], []);
    const tag = token.tag;
    const capital = germanIsUpper(word);
    const nouns = capital && GERMAN_NOUN_TAGS.has(tag) ? lexicon.nounReadings(word) : [];
    const readings = lexicon.verbReadings(word);
    const unreliable = GERMAN_NOUNISH_TAGS.has(tag) || (GERMAN_CLOSED_CLASS_TAGS.has(tag) && !GERMAN_FUNCTION_WORDS.has(word.toLowerCase()));
    const verbForNoun = unreliable && readings.length > 0 && germanMistaggedVerb(tokens, index, nouns, readings, anyCapital);
    let adjectives = GERMAN_ADJECTIVE_TAGS.has(tag) || germanOpeningAdjective(tokens, index, lexicon) ? lexicon.adjectiveReadings(word) : [];
    if (!adjectives.length && tag === 'ADJ') adjectives = germanGuessedAdjective(word);
    return makeGermanWord(index, word, start, end, verbForNoun ? 'VERB' : tag, false, GERMAN_NON_VERB_TAGS.has(tag) && !verbForNoun ? [] : readings, nouns, adjectives);
  });
  return new GermanSentence(text, words);
}

// The app's part of speech key for a UD tag; articles and other determiners are grammar words.
function germanPartOfSpeech(tag) {
  switch (tag) {
    case 'NOUN': case 'PROPN': return 'noun';
    case 'VERB': case 'AUX': return 'verb';
    case 'ADJ': return 'adjective';
    case 'ADV': return 'adverb';
    case 'PRON': return 'pronoun';
    case 'ADP': return 'preposition';
    case 'CCONJ': case 'SCONJ': return 'conjunction';
    case 'DET': case 'PART': return 'particle';
    default: return 'other';
  }
}

// ---- Noun phrases ----
// The noun phrase whose head is the noun at [noun], or null when that word is not a listed noun. [implied] are the features of an article
// contracted with the preposition before it (im, zum).
function germanNounPhrase(sentence, noun, implied = null) {
  const head = sentence.words[noun];
  if (!head.nouns.length) return null;
  let features = new Map();
  for (const reading of head.nouns) {
    if (reading.plural) for (const c of reading.cases) features.set(germanFeature(c, null, true).key, germanFeature(c, null, true));
    else for (const g of reading.noun.genders) for (const c of reading.cases) features.set(germanFeature(c, g, false).key, germanFeature(c, g, false));
  }
  let consistent = true;
  let i = noun - 1;
  const adjectives = [];
  const intensifiers = [];
  while (i >= 0 && sentence.clauseOf[i] === sentence.clauseOf[noun] && !sentence.words[i].punctuation) {
    const word = sentence.words[i];
    // A degree word is skipped only when an adjective follows it (ein ganz neues Kleid), never directly before the noun.
    if (GERMAN_INTENSIFIERS.has(word.lower) && adjectives.length && sentence.words[adjectives[0]].adjectives.length) {
      intensifiers.unshift(i);
      i--;
      continue;
    }
    if (GERMAN_DETERMINERS.has(word.lower) || !word.adjectives.some((a) => a.ending)) break;
    adjectives.unshift(i);
    i--;
  }
  const determiner = i >= 0 && sentence.clauseOf[i] === sentence.clauseOf[noun] && GERMAN_DETERMINERS.has(sentence.words[i].lower) ? i : null;
  let declension = 'STRONG';
  if (determiner == null && implied != null) {
    // A contraction (im = in dem) is the determiner: it narrows the features and makes the adjectives weak.
    const narrowed = germanIntersect(features, implied);
    if (!narrowed.size) consistent = false;
    else features = narrowed;
    declension = 'WEAK';
  }
  if (determiner != null) {
    const readings = GERMAN_DETERMINERS.get(sentence.words[determiner].lower);
    const allowed = new Map(readings.flatMap((r) => [...r.features]));
    const narrowed = germanIntersect(features, allowed);
    if (!narrowed.size) consistent = false;
    else features = narrowed;
    declension = readings[0].declension;
  }
  const endings = GERMAN_ADJECTIVE_ENDINGS[declension];
  for (const adjective of adjectives) {
    const allowed = new Map(sentence.words[adjective].adjectives.flatMap((a) => [...(endings[a.ending] ?? [])]));
    const narrowed = germanIntersect(features, allowed);
    if (!narrowed.size) consistent = false;
    else features = narrowed;
  }
  const phrase = { noun, determiner, adjectives, features, declension, consistent, intensifiers };
  phrase.first = determiner ?? intensifiers[0] ?? adjectives[0] ?? noun;
  phrase.cases = new Set([...features.values()].map((f) => f.case));
  phrase.indices = [...(determiner == null ? [] : [determiner]), ...intensifiers, ...adjectives, noun];
  return phrase;
}

const GERMAN_MAX_FEATURES = 3;
const GERMAN_PHRASE_REACH = 6;

// The noun phrase the word is the noun, the determiner or an adjective of.
function germanNounPhraseOf(sentence, word) {
  for (let k = word.index; k < Math.min(sentence.words.length, word.index + GERMAN_PHRASE_REACH); k++) {
    if (sentence.clauseOf[k] !== sentence.clauseOf[word.index] || sentence.words[k].punctuation) break;
    const phrase = germanNounPhrase(sentence, k);
    if (!phrase) continue;
    if (phrase.indices.includes(word.index)) return phrase;
  }
  return null;
}

// ---- Word details ----
const GERMAN_ADVERB_KINDS = new Map();
for (const [kind, words] of Object.entries({
  TIME: ['heute', 'gestern', 'morgen', 'jetzt', 'bald', 'immer', 'nie', 'niemals', 'oft', 'manchmal', 'selten', 'schon', 'noch', 'dann', 'danach', 'vorher', 'nachher', 'später', 'früher', 'damals', 'gleich', 'sofort', 'endlich', 'plötzlich', 'zuerst', 'inzwischen', 'lange'],
  PLACE: ['hier', 'dort', 'da', 'drüben', 'oben', 'unten', 'links', 'rechts', 'überall', 'draußen', 'drinnen', 'vorne', 'hinten', 'dorthin', 'hierher', 'irgendwo', 'nirgends'],
  MANNER: ['gern', 'gerne', 'zusammen', 'genauso', 'ebenfalls', 'kaum', 'fast', 'so'],
  ATTITUDE: ['leider', 'vielleicht', 'hoffentlich', 'wahrscheinlich', 'eigentlich', 'bestimmt', 'sicherlich', 'natürlich', 'übrigens', 'ja', 'doch', 'eben', 'halt', 'mal', 'wohl', 'nur', 'auch'],
  CONNECTIVE: ['deshalb', 'deswegen', 'darum', 'daher', 'trotzdem', 'außerdem', 'allerdings', 'jedoch', 'also', 'sonst', 'dennoch', 'zudem'],
  NEGATION: ['nicht', 'nie', 'niemals', 'nirgends', 'nirgendwo'],
})) for (const word of words) GERMAN_ADVERB_KINDS.set(word, kind); // a word listed twice keeps the last kind, as Kotlin's put does
const GERMAN_DEGREE_WORDS = new Set(['sehr', 'ganz', 'ziemlich', 'besonders', 'extrem', 'völlig', 'total', 'äußerst', 'recht', 'so', 'zu']);

const germanSubjectAgreement = (word) => {
  if (!word || word.punctuation) return null;
  if (word.text === 'Sie' && word.index > 0) return [3, true];
  switch (word.lower) {
    case 'ich': return [1, false];
    case 'du': return [2, false];
    case 'er': case 'es': case 'man': return [3, false];
    case 'wir': return [1, true];
    case 'ihr': return [2, true];
    default: return null;
  }
};

// Puts first, and keeps alone, the readings whose person and number agree with a subject pronoun beside the verb (Ich gehe is first
// person, not Konjunktiv I third person). Without such a pronoun, or if none agree, every reading stays: the sentence does not decide.
function germanAgreeingWithSubject(sentence, word, cells) {
  const subject = germanSubjectAgreement(sentence.words[word.index - 1]) ?? germanSubjectAgreement(sentence.words[word.index + 1]);
  const agreeing = subject ? cells.filter((c) => c.person === subject[0] && c.plural === subject[1]) : [];
  return agreeing.length ? agreeing : cells;
}

// The verb a word is most likely: a separable verb whose particle ends the clause, else a verb without prefix, else the first.
function germanLikeliestVerb(sentence, word) {
  // A lexicon form alone makes "heute" a past tense of "heuen" and "schön" a form of "schönen". The tagger is not trusted alone (it tags
  // "lese" as ADV), so only a word it does not call a verb AND that is a known adverb or adjective loses the reading.
  if (!word.isTag('VERB', 'AUX') && (word.adjectives.length || GERMAN_ADVERB_KINDS.has(word.lower) || GERMAN_DEGREE_WORDS.has(word.lower))) return null;
  const verbs = [...new Set(word.verbs.map((r) => r.verb))];
  if (!verbs.length) return null;
  const clause = sentence.clauseWords(word.index);
  const last = clause[clause.length - 1];
  const particle = last && last.index > word.index ? last.lower : null;
  return verbs.find((v) => v.separable && v.prefix === particle) ?? verbs.find((v) => !v.separable) ?? verbs[0];
}

// What the word card says about a tapped German word, read from its whole line: the verb with its likeliest readings, the noun with its
// gender and plural, the adjective with its degree, and the case, number and gender the word has in its noun phrase (at most 3).
function germanWordDetails(sentence, start, end) {
  const word = sentence.words.find((w) => !w.punctuation && w.start < end && w.end > start);
  if (!word) return null;
  const verb = germanLikeliestVerb(sentence, word);
  let cells = [];
  if (verb) {
    const own = [];
    const seen = new Set();
    for (const r of word.verbs) if (r.verb === verb && !seen.has(r.cell.code)) (seen.add(r.cell.code), own.push(r.cell));
    cells = germanAgreeingWithSubject(sentence, word, own).slice(0, GERMAN_MAX_FEATURES);
  }
  const noun = word.nouns[0]?.noun ?? null;
  const adjective = word.adjectives[0] ?? null;
  const phrase = germanNounPhraseOf(sentence, word);
  const features = phrase
    ? [...phrase.features.values()]
        .sort((a, b) => GERMAN_CASES.indexOf(a.case) - GERMAN_CASES.indexOf(b.case) || Number(a.plural) - Number(b.plural) || (a.gender ? GERMAN_GENDERS.indexOf(a.gender) : -1) - (b.gender ? GERMAN_GENDERS.indexOf(b.gender) : -1))
        .slice(0, GERMAN_MAX_FEATURES)
    : [];
  if (!verb && !noun && !adjective && !features.length) return null;
  return { verb, cells, noun, adjective: adjective?.adjective ?? null, degree: adjective?.degree ?? null, features };
}

// ---- Conjugation tables ----
const GERMAN_PERSONS = [['ich', 1, false], ['du', 2, false], ['er/sie/es', 3, false], ['wir', 1, true], ['ihr', 2, true], ['sie/Sie', 3, true]];
const germanReflexivePronoun = (person, plural) => ['mich', 'dich', 'sich', 'uns', 'euch', 'sich'][(plural ? 3 : 0) + person - 1];
const GERMAN_MODAL_VERBS = new Set(['können', 'müssen', 'wollen', 'sollen', 'dürfen', 'mögen']);

function germanVerbKind(verb) {
  if (['sein', 'haben', 'werden'].includes(verb.infinitive)) return 'AUXILIARY';
  if (verb.modal && GERMAN_MODAL_VERBS.has(verb.base)) return 'MODAL';
  if (verb.modal) return 'PRETERITE_PRESENT';
  if (verb.hasRegularPast) return 'WEAK';
  return verb.past3.endsWith('te') ? 'MIXED' : 'STRONG';
}

// The tables of [verb]: Präsens and Präteritum from its stored and derived forms, Perfekt and Plusquamperfekt from the auxiliary and
// the participle. A table is left out rather than guessed.
function germanConjugation(verb, lexicon, reflexive = false) {
  const rows = (tense, decorate) =>
    GERMAN_PERSONS.map(([pronoun, person, plural]) => {
      const entry = verb.forms.get(germanCellKey(tense, person, plural));
      const forms = [...new Set([...(entry ? entry.set : [])].map((f) => decorate(f, person, plural)))];
      return forms.length ? { pronoun, forms } : null;
    }).filter(Boolean);
  // A separable prefix leaves the verb and ends the clause (ich stehe auf); a reflexive pronoun follows the verb.
  const finite = (form, person, plural) => {
    const core = reflexive ? `${form} ${germanReflexivePronoun(person, plural)}` : form;
    return verb.separable ? `${core} ${verb.prefix}` : core;
  };
  const tables = [];
  const present = rows('PRESENT', finite);
  if (present.length === GERMAN_PERSONS.length) tables.push({ tense: 'PRESENT', rows: present });
  const preterite = rows('PRETERITE', finite);
  if (preterite.length === GERMAN_PERSONS.length) tables.push({ tense: 'PRETERITE', rows: preterite });
  const auxiliaries = [...(verb.auxiliaries.includes('h') ? ['haben'] : []), ...(verb.auxiliaries.includes('s') ? ['sein'] : [])];
  if (auxiliaries.length) {
    for (const [table, tense] of [['PERFECT', 'PRESENT'], ['PLUPERFECT', 'PRETERITE']]) {
      const perfect = GERMAN_PERSONS.map(([pronoun, person, plural]) => {
        const forms = [];
        for (const aux of auxiliaries) {
          const auxiliary = lexicon.verbs.get(aux);
          const entry = auxiliary && auxiliary.forms.get(germanCellKey(tense, person, plural));
          const first = entry ? [...entry.set][0] : undefined;
          if (first === undefined) continue;
          const tail = reflexive ? `${germanReflexivePronoun(person, plural)} ${verb.participles[0]}` : verb.participles[0];
          forms.push(`${first} ${tail}`);
        }
        const distinct = [...new Set(forms)];
        return distinct.length ? { pronoun, forms: distinct } : null;
      }).filter(Boolean);
      if (perfect.length === GERMAN_PERSONS.length) tables.push({ tense: table, rows: perfect });
    }
  }
  return { verb, kind: germanVerbKind(verb), tables, reflexive, participles: verb.participles, auxiliaries };
}

globalThis.DualSub = Object.assign(globalThis.DualSub || {}, {
  GERMAN_CASES, GERMAN_GENDERS, GermanVerb, parseGermanVerb, GermanLexicon, loadGermanLexicon, germanSentence, germanPartOfSpeech, germanNounPhrase, germanNounPhraseOf,
  germanWordDetails, germanConjugation, germanVerbKind, germanNeedsE, germanStem, germanFeatureSet, germanIntersect,
  GERMAN_DETERMINERS, GERMAN_ADJECTIVE_ENDINGS, GERMAN_PREPOSITIONS, GERMAN_CONTRACTIONS, GERMAN_REFLEXIVE_PRONOUNS, GERMAN_SUBORDINATORS, GERMAN_QUESTION_WORDS,
  GERMAN_RELATIVE_PRONOUNS, GERMAN_SUBJECT_PRONOUNS, GERMAN_THIRD_PERSON_SUBJECTS, GERMAN_INTENSIFIERS, GERMAN_COORDINATORS, GERMAN_FUNCTION_WORDS, GERMAN_PRONOUN_CASES,
  GERMAN_ADVERB_KINDS, GERMAN_DEGREE_WORDS, GERMAN_PERSONS, germanReflexivePronoun, germanCellKey,
});
