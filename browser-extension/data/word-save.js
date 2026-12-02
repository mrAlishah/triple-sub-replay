// What saving a word keeps, by the Android app's rules (ui/TripleSubtitles.kt extraMeaningLanguages, data/SavedWord.kt learningSelection):
// the word's language is the tapped line's; its main meaning is in the other of the two (the caption language for a word of a
// translation, Subtitle 1's language for an original word); it also gets a meaning in every other subtitle language that is on. No DOM.

// Meaning languages beyond [primary], in slot order (the caption language, then the shown translations): without the word's own
// language, the primary one and repeats. [shown] is DualSub.neededTargets: the translation languages on screen, already without
// the caption language and without repeats.
function extraMeaningLanguages(wordLanguage, primary, source, shown, targetCode) {
  const skip = new Set([wordLanguage, primary].map((l) => targetCode(l)));
  return [...new Set([source, ...shown].filter(Boolean).map((l) => targetCode(l)))].filter((l) => l && !skip.has(l));
}

// The sentence's translations to keep: Subtitle 1's goes in `sentenceTr` (Android's translatedSentence), each other shown language in
// `sentenceTranslations`. Only real, non-blank text of a language that is on; never another language's text or a placeholder.
function savedSentenceTexts(line, target, shown, lineTranslation) {
  const own = (lang) => String(lineTranslation(line, lang) || '').trim();
  const sentenceTr = target ? own(target) : '';
  const sentenceTranslations = {};
  for (const lang of shown) if (lang !== target && own(lang)) sentenceTranslations[lang] = own(lang);
  return { sentenceTr, sentenceTranslations };
}

// A meaning is only real text: a failed lookup or a blank reply is not saved.
const realMeaning = (reply) => (reply && !reply.error && Array.isArray(reply.texts) && typeof reply.texts[0] === 'string' && reply.texts[0].trim() ? reply.texts[0].trim() : '');

globalThis.DualSub = Object.assign(globalThis.DualSub || {}, { extraMeaningLanguages, savedSentenceTexts, realMeaning });
