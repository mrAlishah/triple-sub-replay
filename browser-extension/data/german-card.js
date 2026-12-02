// What the word card says about a tapped German word, as plain text built from the Android app's English strings (data/german-text.js):
// ports of the Android app's ui/GermanWordForm.kt (dictionary form, tense, gender, case), ui/GermanWordRoleCard.kt ("Grammar in this
// sentence", the conjugation tables) and the grammar explanations. The service worker answers one request per tapped word with this
// model; the page only draws it. Depends on data/german.js, german-role.js, german-grammar.js and german-text.js. No DOM.

// Fills %1$s / %2$d placeholders of an Android string.
function germanText(name, ...args) {
  const template = DualSub.GERMAN_STRINGS[name];
  if (template == null) return '';
  return template.replace(/%(\d)\$[sd]/g, (_, n) => String(args[Number(n) - 1] ?? '')).replace(/%%/g, '%');
}

const GERMAN_TENSE_NAMES = {
  PRESENT: 'german_tense_present', PRETERITE: 'german_tense_preterite', SUBJUNCTIVE_I: 'german_tense_subjunctive_i', SUBJUNCTIVE_II: 'german_tense_subjunctive_ii',
  IMPERATIVE: 'german_tense_imperative', PARTICIPLE_I: 'german_tense_participle_i', PARTICIPLE_II: 'german_tense_participle_ii', INFINITIVE: 'german_tense_infinitive',
};
const GERMAN_CASE_NAMES = { NOMINATIVE: 'german_case_nominative', GENITIVE: 'german_case_genitive', DATIVE: 'german_case_dative', ACCUSATIVE: 'german_case_accusative' };
const GERMAN_GENDER_NAMES = { MASCULINE: 'german_word_masculine', FEMININE: 'german_word_feminine', NEUTER: 'german_word_neuter' };
const GERMAN_GENDER_LETTERS = { MASCULINE: 'german_gender_letter_masculine', FEMININE: 'german_gender_letter_feminine', NEUTER: 'german_gender_letter_neuter' };
const GERMAN_ARTICLES = { MASCULINE: 'german_article_masculine', FEMININE: 'german_article_feminine', NEUTER: 'german_article_neuter' };
const GERMAN_ROLE_NAMES = {
  PERSONAL_PRONOUN: 'german_role_personal', REFLEXIVE_PRONOUN: 'german_role_reflexive', RELATIVE_PRONOUN: 'german_role_relative', DEMONSTRATIVE_PRONOUN: 'german_role_demonstrative_pronoun',
  INDEFINITE_PRONOUN: 'german_role_indefinite_pronoun', INTERROGATIVE: 'german_role_interrogative', DEFINITE_ARTICLE: 'german_role_def_article', INDEFINITE_ARTICLE: 'german_role_indef_article',
  NEGATIVE_ARTICLE: 'german_role_neg_article', POSSESSIVE: 'german_role_possessive', DEMONSTRATIVE_DETERMINER: 'german_role_demo_det', OTHER_DETERMINER: 'german_role_other_det',
  PREPOSITION: 'german_role_preposition', COORDINATOR: 'german_role_coordinator', SUBORDINATOR: 'german_role_subordinator', ADVERB: 'german_role_adverb', DEGREE_WORD: 'german_role_degree',
  ADJECTIVE_ATTRIBUTIVE: 'german_role_adj_attr', ADJECTIVE_PREDICATIVE: 'german_role_adj_pred', ADJECTIVE_ADVERBIAL: 'german_role_adj_adv', INFINITIVE_ZU: 'german_role_infinitive_zu',
};
const GERMAN_ADVERB_NAMES = { TIME: 'german_adverb_time', PLACE: 'german_adverb_place', MANNER: 'german_adverb_manner', ATTITUDE: 'german_adverb_attitude', CONNECTIVE: 'german_adverb_connective', NEGATION: 'german_adverb_negation' };
const GERMAN_DECLENSION_NAMES = { WEAK: 'german_decl_weak', MIXED: 'german_decl_mixed', STRONG: 'german_decl_strong' };
const GERMAN_KIND_NAMES = {
  WEAK: 'german_conj_kind_weak', STRONG: 'german_conj_kind_strong', MIXED: 'german_conj_kind_mixed', MODAL: 'german_conj_kind_modal',
  PRETERITE_PRESENT: 'german_conj_kind_preterite_present', AUXILIARY: 'german_conj_kind_auxiliary',
};
const GERMAN_TABLE_NAMES = { PRESENT: 'german_tense_table_present', PRETERITE: 'german_tense_table_preterite', PERFECT: 'german_tense_table_perfect', PLUPERFECT: 'german_tense_table_pluperfect' };

const germanCaseOrder = (list) => [...list].sort((a, b) => DualSub.GERMAN_CASES.indexOf(a) - DualSub.GERMAN_CASES.indexOf(b));
const germanNumberName = (plural) => germanText(plural ? 'german_word_plural_number' : 'german_word_singular');

function germanCellLabel(cell) {
  const name = germanText(GERMAN_TENSE_NAMES[cell.tense]);
  return cell.person === 0 ? name : `${name} · ${germanText('german_word_person', cell.person, germanNumberName(cell.plural))}`;
}

function germanFeatureLabel(feature) {
  const kase = germanText(GERMAN_CASE_NAMES[feature.case]);
  return feature.plural || !feature.gender ? germanText('german_feature_plural', kase) : germanText('german_feature_singular', kase, germanText(GERMAN_GENDER_LETTERS[feature.gender]));
}

// The lines under the word: dictionary form, tense and person, noun gender and plural, adjective degree, case in its phrase.
function germanFormLines(details) {
  const lines = [];
  const verb = details.verb;
  if (verb) {
    lines.push(germanText('german_word_lemma', verb.infinitive));
    const readings = details.cells.map(germanCellLabel);
    if (readings.length) lines.push(readings.join(' / '));
    // Only what the data says: a verb with no auxiliary listed shows none, and one that takes both shows both.
    const auxiliaries = [verb.auxiliaries.includes('h') ? 'haben' : null, verb.auxiliaries.includes('s') ? 'sein' : null].filter(Boolean).join(' / ');
    const notes = [verb.modal ? germanText('german_word_modal') : null, verb.separable ? germanText('german_word_separable', verb.prefix) : null, verb.reflexive ? germanText('german_word_reflexive') : null,
      auxiliaries ? germanText('german_word_auxiliary', auxiliaries) : null].filter(Boolean);
    if (notes.length) lines.push(notes.join(' · '));
  }
  const noun = details.noun;
  if (noun) {
    lines.push(germanText('german_word_noun', noun.genders.map((g) => germanText(GERMAN_GENDER_NAMES[g])).join(' / ')));
    const singular = noun.genders.map((g) => `${germanText(GERMAN_ARTICLES[g])} ${noun.lemma}`).join(' / ');
    const plural = noun.plurals.find((p) => p !== noun.lemma) ?? noun.plurals[0];
    lines.push(plural == null ? singular : `${singular} · ${germanText('german_word_plural', `${germanText('german_article_feminine')} ${plural}`)}`);
    const genitive = noun.genitives.find((g) => g !== noun.lemma);
    if (genitive != null) lines.push(germanText('german_word_noun_genitive', genitive));
  }
  if (details.adjective) {
    const degree = details.degree === 'COMPARATIVE' ? ` · ${germanText('german_degree_comparative')}` : details.degree === 'SUPERLATIVE' ? ` · ${germanText('german_degree_superlative')}` : '';
    lines.push(germanText('german_word_adjective', details.adjective.lemma) + degree);
  }
  if (details.features.length) lines.push(details.features.map(germanFeatureLabel).join(' / '));
  return lines;
}

function germanRoleTitle(role) {
  const name = germanText(GERMAN_ROLE_NAMES[role.role]);
  const kind = role.adverbKind ? germanText(GERMAN_ADVERB_NAMES[role.adverbKind]) : null;
  const person = role.person > 0 && role.plural != null ? germanText('german_word_person', role.person, germanNumberName(role.plural)) : null;
  const genders = role.plural === true ? [] : [...role.genders].sort((a, b) => DualSub.GERMAN_GENDERS.indexOf(a) - DualSub.GERMAN_GENDERS.indexOf(b)).map((g) => germanText(GERMAN_GENDER_NAMES[g]));
  const cases = germanCaseOrder(role.cases).map((c) => germanText(GERMAN_CASE_NAMES[c]));
  return [name, kind, person, genders.length ? genders.join('/') : null, cases.length ? cases.join(' / ') : null].filter(Boolean).join(' · ');
}

// Why the word has this form here, in the Android card's words.
function germanRoleLines(role, word) {
  const kase = germanCaseOrder(role.cases)[0];
  const caseName = kase ? germanText(GERMAN_CASE_NAMES[kase]) : null;
  const lines = [];
  switch (role.role) {
    case 'PERSONAL_PRONOUN':
      if (role.function === 'SUBJECT') lines.push(germanText('german_why_subject'));
      else if (role.function === 'DIRECT_OBJECT') lines.push(germanText('german_why_direct'));
      else if (role.function === 'DATIVE_OBJECT') lines.push(role.governor ? germanText('german_why_dative', role.governor) : germanText('german_why_dative_plain'));
      else if (role.function === 'AFTER_PREPOSITION' && role.governor && caseName) lines.push(germanText('german_why_after_prep', role.governor, caseName));
      break;
    case 'REFLEXIVE_PRONOUN':
      lines.push(role.governor ? germanText('german_why_reflexive_verb', role.governor) : germanText('german_why_reflexive'));
      break;
    case 'RELATIVE_PRONOUN':
      lines.push(role.governor ? germanText('german_why_relative', role.governor) : germanText('german_why_relative_plain'));
      break;
    case 'DEMONSTRATIVE_PRONOUN':
      lines.push(germanText('german_why_demonstrative'));
      break;
    case 'INTERROGATIVE':
      if (role.verbLast) lines.push(germanText('german_why_question_sub'));
      if (role.verbSecond) lines.push(germanText('german_why_question_main'));
      break;
    case 'DEFINITE_ARTICLE': case 'INDEFINITE_ARTICLE': case 'NEGATIVE_ARTICLE': case 'POSSESSIVE': case 'DEMONSTRATIVE_DETERMINER': case 'OTHER_DETERMINER':
      if (role.target) lines.push(germanText('german_why_determiner', role.target));
      if (role.declension) lines.push(germanText('german_why_after_determiner', germanText(GERMAN_DECLENSION_NAMES[role.declension])));
      break;
    case 'PREPOSITION': {
      if (role.contractedWith) lines.push(germanText('german_why_prep_contraction', role.contractedWith));
      const single = role.cases.size === 1;
      if (role.fixedWith) {
        lines.push(germanText('german_why_prep_fixed', role.fixedWith));
        if (caseName && single) lines.push(germanText('german_why_prep_case', word, caseName));
      } else if (role.government === 'TWO_WAY') {
        if (caseName && single) lines.push(germanText('german_why_prep_twoway', caseName));
      } else if (single && caseName) lines.push(germanText('german_why_prep_case', word, caseName));
      break;
    }
    case 'COORDINATOR': lines.push(germanText('german_why_coord')); break;
    case 'SUBORDINATOR': lines.push(germanText('german_why_subord', role.target ?? '')); break;
    case 'ADVERB':
      lines.push(role.target ? germanText('german_why_adv_verb', role.target) : germanText('german_why_adv_sentence'));
      if (role.verbSecond) lines.push(germanText('german_why_adv_front'));
      if (role.comparable != null) lines.push(germanText(role.comparable ? 'german_why_comparable' : 'german_why_not_comparable'));
      break;
    case 'DEGREE_WORD': if (role.target) lines.push(germanText('german_why_degree', role.target)); break;
    case 'ADJECTIVE_ATTRIBUTIVE': lines.push(germanText('german_why_adj_attr', role.target ?? '', role.ending, role.declension ? germanText(GERMAN_DECLENSION_NAMES[role.declension]) : '')); break;
    case 'ADJECTIVE_PREDICATIVE': lines.push(germanText('german_why_adj_pred', role.target ?? '')); break;
    case 'ADJECTIVE_ADVERBIAL': lines.push(germanText('german_why_adj_adv', role.target ?? '')); break;
    case 'INFINITIVE_ZU': lines.push(germanText('german_why_zu', role.target ?? '')); break;
    default: break;
  }
  return lines;
}

// The conjugation tables of a tapped verb, with the table and row this sentence uses.
function germanConjugationModel(selection) {
  const { conjugation } = selection;
  if (!conjugation.tables.length) return null;
  const first = conjugation.tables.some((t) => t.tense === selection.tense) ? selection.tense : conjugation.tables[0].tense;
  return {
    heading: germanText('german_conj_heading'), kind: germanText(GERMAN_KIND_NAMES[conjugation.kind]), reflexive: conjugation.reflexive ? germanText('german_conj_reflexive') : null,
    thisForm: germanText('german_conj_this_form'), first,
    tables: conjugation.tables.map((t) => ({ tense: t.tense, label: germanText(GERMAN_TABLE_NAMES[t.tense]), rows: t.rows.map((r) => ({ pronoun: r.pronoun, forms: r.forms })) })),
    selectedTense: selection.tense, selectedRow: selection.row,
    ersatz: conjugation.participles.length > 1 ? germanText('german_conj_ersatz', conjugation.participles.slice(1).join(' / ')) : null,
  };
}

// The grammar points that include the selection, or (when the word is part of none) those of the whole sentence; each point once.
function germanGrammarFor(matches, start, end) {
  const own = matches.filter((m) => m.evidence.some(([from, to]) => from < end && to > start));
  const points = own.length ? own : matches;
  return { own: own.length > 0, points: points.map((m) => ({ form: m.form, level: m.level, tentative: m.tentative, text: DualSub.GERMAN_GRAMMAR_TEXT[m.meanings[0]] ?? '' })) };
}

// Everything the card shows for the German word between [start, end) of [text], or null while nothing is known about it.
function germanWordHelp(sentence, lexicon, start, end) {
  const details = DualSub.germanWordDetails(sentence, start, end);
  const role = DualSub.germanWordRole(sentence, start, end);
  const selection = DualSub.germanSelectionConjugation(sentence, lexicon, start, end);
  const word = sentence.text.slice(start, end);
  const grammar = germanGrammarFor(DualSub.germanGrammar(sentence), start, end);
  return {
    formLines: details ? germanFormLines(details) : [],
    role: role ? { heading: germanText('german_role_heading'), title: germanRoleTitle(role), lines: germanRoleLines(role, word), tentative: role.tentative ? germanText('german_why_tentative') : null } : null,
    conjugation: selection ? germanConjugationModel(selection) : null,
    grammar,
    base: details?.verb?.infinitive ?? details?.noun?.lemma ?? details?.adjective?.lemma ?? null,
  };
}

globalThis.DualSub = Object.assign(globalThis.DualSub || {}, { germanText, germanWordHelp, germanFormLines, germanRoleTitle, germanRoleLines, germanConjugationModel, germanGrammarFor });
