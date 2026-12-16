// Saved words in chrome.storage.local ("words") and their FSRS-5 review schedule.
// Port of the Android app's data/FsrsScheduler.kt, data/SavedWord.kt, and VocabularyRepository.kt.

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const RATINGS = ['again', 'hard', 'good', 'easy'];

const FSRS_WEIGHTS = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
  1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
];
const FSRS_DESIRED_RETENTION = 0.9;
const FSRS_DECAY = -0.5;
const FSRS_FACTOR = 19 / 81;
const FSRS_MIN_DIFFICULTY = 1;
const FSRS_MAX_DIFFICULTY = 10;
const FSRS_MIN_STABILITY = 0.1;
const FSRS_LEGACY_DIFFICULTY = 5;
const FSRS_AGAIN_MS = 10 * MINUTE_MS;
const FSRS_MAX_INTERVAL_DAYS = 3650;

const fsrsClamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const fsrsGrade = (rating) => ({ again: 1, hard: 2, good: 3, easy: 4 }[rating] || 3);
const fsrsInitialStability = (grade) => Math.max(FSRS_MIN_STABILITY, FSRS_WEIGHTS[grade - 1]);
const fsrsInitialDifficulty = (grade) => fsrsClamp(FSRS_WEIGHTS[4] - Math.exp(FSRS_WEIGHTS[5] * (grade - 1)) + 1, FSRS_MIN_DIFFICULTY, FSRS_MAX_DIFFICULTY);
const fsrsForgettingCurve = (elapsedDays, stability) => Math.pow(1 + FSRS_FACTOR * elapsedDays / stability, FSRS_DECAY);

function fsrsNextDifficulty(difficulty, grade) {
  const delta = -FSRS_WEIGHTS[6] * (grade - 3);
  const damped = difficulty + delta * (10 - difficulty) / 9;
  const meanReverted = FSRS_WEIGHTS[7] * fsrsInitialDifficulty(4) + (1 - FSRS_WEIGHTS[7]) * damped;
  return fsrsClamp(meanReverted, FSRS_MIN_DIFFICULTY, FSRS_MAX_DIFFICULTY);
}

const fsrsShortTermStability = (stability, grade) =>
  Math.max(FSRS_MIN_STABILITY, stability * Math.exp(FSRS_WEIGHTS[17] * (grade - 3 + FSRS_WEIGHTS[18])));

function fsrsNextRecallStability(difficulty, stability, retrievability, grade) {
  const hardPenalty = grade === 2 ? FSRS_WEIGHTS[15] : 1;
  const easyBonus = grade === 4 ? FSRS_WEIGHTS[16] : 1;
  const growth = Math.exp(FSRS_WEIGHTS[8]) * (11 - difficulty) * Math.pow(stability, -FSRS_WEIGHTS[9]) *
    (Math.exp(FSRS_WEIGHTS[10] * (1 - retrievability)) - 1) * hardPenalty * easyBonus;
  return Math.max(FSRS_MIN_STABILITY, stability * (1 + growth));
}

function fsrsNextForgetStability(difficulty, stability, retrievability) {
  const computed = FSRS_WEIGHTS[11] * Math.pow(difficulty, -FSRS_WEIGHTS[12]) *
    (Math.pow(stability + 1, FSRS_WEIGHTS[13]) - 1) * Math.exp(FSRS_WEIGHTS[14] * (1 - retrievability));
  return Math.max(FSRS_MIN_STABILITY, Math.min(stability, computed));
}

function fsrsNextIntervalDays(stability) {
  const raw = (stability / FSRS_FACTOR) * (Math.pow(FSRS_DESIRED_RETENTION, 1 / FSRS_DECAY) - 1);
  return fsrsClamp(Math.round(raw), 1, FSRS_MAX_INTERVAL_DAYS);
}

function fsrsExistingState(word) {
  if (Number.isFinite(word.fsrsStability) && word.fsrsStability > 0 && Number.isFinite(word.fsrsDifficulty)) {
    return {
      stability: Math.max(FSRS_MIN_STABILITY, word.fsrsStability),
      difficulty: fsrsClamp(word.fsrsDifficulty, FSRS_MIN_DIFFICULTY, FSRS_MAX_DIFFICULTY),
      reps: Math.max(0, Math.trunc(word.fsrsReps || 0)),
      lapses: Math.max(0, Math.trunc(word.fsrsLapses || 0)),
      lastReviewAt: Math.max(0, Math.trunc(word.fsrsLastReviewAt || 0)),
    };
  }
  const intervalMs = Number.isFinite(word.intervalMs) ? word.intervalMs : 0;
  if (intervalMs >= DAY_MS) {
    const dueAt = Number.isFinite(word.dueAt) ? word.dueAt : 0;
    return {
      stability: fsrsClamp(intervalMs / DAY_MS, FSRS_MIN_STABILITY, FSRS_MAX_INTERVAL_DAYS),
      difficulty: FSRS_LEGACY_DIFFICULTY,
      reps: 1,
      lapses: 0,
      lastReviewAt: dueAt > intervalMs ? dueAt - intervalMs : 0,
    };
  }
  return null;
}

// Schedule [word] for [rating] at [now] ms, matching Android's FsrsScheduler.review.
function reviewWord(word, rating, now = Date.now()) {
  const grade = fsrsGrade(rating);
  const existing = fsrsExistingState(word || {});
  let stability;
  let difficulty;
  let reps;
  let lapses;
  if (!existing) {
    stability = fsrsInitialStability(grade);
    difficulty = fsrsInitialDifficulty(grade);
    reps = 1;
    lapses = grade === 1 ? 1 : 0;
  } else {
    const elapsedDays = existing.lastReviewAt > 0
      ? Math.max(0, (now - existing.lastReviewAt) / DAY_MS)
      : Math.max(0, (word.intervalMs || 0) / DAY_MS);
    const retrievability = fsrsForgettingCurve(elapsedDays, existing.stability);
    difficulty = fsrsNextDifficulty(existing.difficulty, grade);
    if (elapsedDays < 1) stability = fsrsShortTermStability(existing.stability, grade);
    else if (grade === 1) stability = fsrsNextForgetStability(existing.difficulty, existing.stability, retrievability);
    else stability = fsrsNextRecallStability(existing.difficulty, existing.stability, retrievability, grade);
    reps = existing.reps + 1;
    lapses = grade === 1 ? existing.lapses + 1 : existing.lapses;
  }
  const intervalMs = grade === 1 ? FSRS_AGAIN_MS : fsrsNextIntervalDays(stability) * DAY_MS;
  return {
    ...word,
    dueAt: now + intervalMs,
    intervalMs,
    fsrsStability: stability,
    fsrsDifficulty: difficulty,
    fsrsReps: reps,
    fsrsLapses: lapses,
    fsrsLastReviewAt: now,
  };
}

// Next review interval after [rating] for a word with [previous] ms interval, as Android's reviewInterval.
function reviewInterval(previous, rating) {
  return reviewWord({ dueAt: 0, intervalMs: Math.max(0, previous || 0) }, rating, 0).intervalMs;
}

// The FSRS state of [w] as a backup holds it: only valid values, so a word never reviewed carries none.
function fsrsOut(w) {
  return {
    ...(Number.isFinite(w.fsrsStability) && w.fsrsStability > 0 && { fsrsStability: w.fsrsStability }),
    ...(Number.isFinite(w.fsrsDifficulty) && w.fsrsDifficulty >= FSRS_MIN_DIFFICULTY && w.fsrsDifficulty <= FSRS_MAX_DIFFICULTY && { fsrsDifficulty: w.fsrsDifficulty }),
    ...(w.fsrsReps > 0 && { fsrsReps: Math.trunc(w.fsrsReps) }),
    ...(w.fsrsLapses > 0 && { fsrsLapses: Math.trunc(w.fsrsLapses) }),
    ...(w.fsrsLastReviewAt > 0 && { fsrsLastReviewAt: Math.trunc(w.fsrsLastReviewAt) }),
  };
}

// The same state from a backup record [j], with the defaults a saved word carries.
function fsrsIn(j) {
  const count = (n) => (Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0);
  return {
    fsrsStability: Number.isFinite(j.fsrsStability) && j.fsrsStability > 0 ? j.fsrsStability : null,
    fsrsDifficulty: Number.isFinite(j.fsrsDifficulty) && j.fsrsDifficulty >= FSRS_MIN_DIFFICULTY && j.fsrsDifficulty <= FSRS_MAX_DIFFICULTY ? j.fsrsDifficulty : null,
    fsrsReps: count(j.fsrsReps), fsrsLapses: count(j.fsrsLapses), fsrsLastReviewAt: count(j.fsrsLastReviewAt),
  };
}

// The id this extension gave a word before Android-style ids: the word and its sentence. Kept so a word saved earlier is found again.
const legacyWordId = (word, sentence) => `${word}\n${sentence}`;

// Persian spelling variants as one key (Android's PersianText.kt normalizePersian): Arabic yeh and kaf become Persian ones, vowel marks
// and tatweel go, and the zero-width non-joiner stays because it is part of the word.
const normalizePersian = (text) => String(text).replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[ً-ْـ]/g, '');

const sha256Hex = async (text) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

// Android's savedWordId: the same word, languages and line get the same id on the phone and here, so a backup merges instead of duplicating.
function androidWordId(word, wordLanguage, meaningLanguage, videoId, startMs, endMs) {
  const spelling = wordLanguage === 'fa' ? normalizePersian(word) : word.toLowerCase();
  return sha256Hex([spelling, wordLanguage, meaningLanguage, videoId || '', String(startMs), String(endMs)].join('\u0000'));
}

const secondsToMs = (seconds) => Math.round((seconds || 0) * 1000);

// Every saved word, newest first. Words saved before ids and review data existed get them here.
async function savedWords() {
  const { words = [] } = await chrome.storage.local.get('words');
  return words.map((w) => ({ dueAt: 0, intervalMs: 0, pos: 'other', ...fsrsIn({}), ...w, id: w.id || legacyWordId(w.word, w.sentence) }));
}

// Android's mergeResaved: saving a word again keeps its review schedule and everything already stored; new languages are added.
// Sentence translations already stored win over the new ones; the new meanings win; notes and title are kept when the new save has none.
function mergeResaved(old, entry) {
  const filled = (map) => Object.fromEntries(Object.entries(map || {}).filter(([, text]) => typeof text === 'string' && text.trim()));
  const merged = {
    ...entry,
    added: old.added,
    dueAt: old.dueAt,
    intervalMs: old.intervalMs,
    ...fsrsIn(old),
    sentenceTranslations: { ...filled(entry.sentenceTranslations), ...filled(old.sentenceTranslations) },
    meaningTexts: { ...filled(old.meaningTexts), ...filled(entry.meaningTexts) },
    notes: entry.notes || old.notes || '',
    title: entry.title || old.title || '',
    reading: entry.reading || old.reading,
    deck: entry.deck === undefined ? old.deck : entry.deck, // never clears a deck the learner chose
  };
  for (const key of ['reading', 'deck']) if (merged[key] === undefined) delete merged[key];
  return merged;
}

async function saveWord(entry) {
  const words = await savedWords();
  const startMs = secondsToMs(entry.time);
  const endMs = Math.max(startMs, secondsToMs(entry.end ?? entry.time));
  const id = entry.id || (await androidWordId(entry.word, entry.lang || 'en', entry.target || 'fa', entry.videoId, startMs, endMs));
  const old = words.find((w) => w.id === id || w.id === legacyWordId(entry.word, entry.sentence));
  const word = old ? mergeResaved(old, { ...entry, id: old.id }) : { ...entry, id, added: Date.now(), dueAt: 0, intervalMs: 0 };
  await chrome.storage.local.set({ words: [word, ...words.filter((w) => w.id !== word.id)] });
  return word;
}

async function updateWord(id, change) {
  const words = await savedWords();
  await chrome.storage.local.set({ words: words.map((w) => (w.id === id ? { ...w, ...change } : w)) });
}

async function deleteWord(id) {
  const words = await savedWords();
  await chrome.storage.local.set({ words: words.filter((w) => w.id !== id) });
}

// ---- Titles the learner typed for videos, by video id (Android's ManualVideoTitles): kept apart from the words, so a title exists
// before any word is saved, and given to every word of that video (VocabularyRepository.retitleVideo). Nothing else of a word changes.
async function videoTitles() {
  return (await chrome.storage.local.get('videoTitles')).videoTitles || {};
}

// Gives every word of a video in [titles] ({videoId: title}) that title in one write; returns how many words changed.
async function retitleVideos(titles) {
  const words = await savedWords();
  let changed = 0;
  const next = words.map((w) => {
    const title = w.videoId && titles[w.videoId];
    if (!title || w.title === title) return w;
    changed++;
    return { ...w, title };
  });
  if (changed) await chrome.storage.local.set({ words: next });
  return changed;
}

// Saves the title typed for a video (Android's setVideoTitle: a blank title or a bad video id is refused) and retitles its words.
async function setVideoTitle(videoId, title) {
  const clean = cleanSourceTitle(title);
  if (!clean || !VIDEO_ID.test(videoId || '')) return null;
  await chrome.storage.local.set({ videoTitles: { ...(await videoTitles()), [videoId]: clean } });
  await retitleVideos({ [videoId]: clean });
  return clean;
}

// Back to the video's own title: forgets the typed one and gives the words the video's title again ([original], when it is known).
async function resetVideoTitle(videoId, original) {
  const { [videoId]: _gone, ...rest } = await videoTitles();
  await chrome.storage.local.set({ videoTitles: rest });
  if (original) await retitleVideos({ [videoId]: original });
}

// Typed titles win over what a word carries (Android does this at start): makes words saved or imported another way consistent.
async function applyVideoTitles() {
  return retitleVideos(await videoTitles());
}

// Practice transfer in the Android app's formats (data/PracticeTransfer.kt and VocabularyRepository.kt encodeWord/decodeWord there), so
// words move between the phone and the browser without losing anything. A saved word here keeps its own field names; these functions
// translate to and from Android's SavedWord:
//   word, reading            ↔ word, reading
//   lang / target            ↔ wordLanguage / meaningLanguage
//   translation              ↔ meaning            (the meaning in `target`, "Subtitle 1" in Anki)
//   meaningTexts {lang:text} ↔ meanings           (further languages' meanings, "Subtitle 2" in Anki; NOT the dictionary list `meanings` here)
//   sentence, sentenceTr     ↔ sentence, translatedSentence
//   sentenceTranslations     ↔ sentenceTranslations  (further translations of the sentence)
//   notes ↔ personalNotes, title ↔ sourceTitle, deck ↔ deck, time/end (seconds) ↔ startMs/endMs
const MAX_TRANSFER_RECORDS = 20_000;
const MAX_TRANSFER_BYTES = 8 * 1024 * 1024;
const MAX_NOTES = 5000;
const MAX_DECK_NAME = 40;
const MAX_SOURCE_TITLE = 200;
const LANGUAGE_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
// The TSV columns in Android's order (transferColumns, with deck last so columns mapped by position keep their places).
const TSV_COLUMNS = ['word', 'subtitle1', 'reading', 'wordLanguage', 'subtitle1Language', 'sentence', 'translatedSentence', 'source', 'startMs', 'endMs', 'sourceTitle', 'sentenceTranslations', 'subtitle2', 'text', 'deck'];
// Header names of files exported before the Subtitle 1/2 and Text names; still read.
const TSV_LEGACY_COLUMNS = { subtitle1: 'meaning', subtitle1Language: 'meaningLanguage', subtitle2: 'meanings', text: 'desc' };

const cleanDeckName = (name) => String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_DECK_NAME).trim() || null;
const cleanSourceTitle = (title) => String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_SOURCE_TITLE).trim() || null;
const watchUrl = (videoId) => `https://www.youtube.com/watch?v=${videoId}`;
const validClip = (videoId, startMs, endMs) => VIDEO_ID.test(videoId || '') && startMs >= 0 && endMs > startMs;

// A video id from a TSV "source" cell: an 11-character id, or a YouTube watch, youtu.be, shorts, embed or live address.
function videoIdFrom(source) {
  const text = String(source || '').trim();
  if (VIDEO_ID.test(text)) return text;
  try {
    const url = new URL(text);
    const host = url.hostname.replace(/^www\.|^m\./, '');
    const candidate = host === 'youtu.be' ? url.pathname.slice(1) : /(^|\.)youtube\.com$/.test(host) ? url.searchParams.get('v') || url.pathname.split('/').filter(Boolean).pop() : '';
    return VIDEO_ID.test(candidate || '') ? candidate : null;
  } catch {
    return null;
  }
}

// Further translations as Android's text cell: one "language: text" line each, line breaks inside a text become spaces.
const encodeLanguageMap = (map) =>
  Object.entries(map || {})
    .filter(([, text]) => typeof text === 'string' && text.trim())
    .map(([language, text]) => `${language}: ${text.replace(/\s*[\r\n]+\s*/g, ' ')}`)
    .join('\n');

function decodeLanguageMap(text) {
  const result = {};
  for (const line of String(text || '').split(/\r\n|\r|\n/)) {
    const at = line.indexOf(':');
    const language = at < 0 ? '' : line.slice(0, at).trim();
    const value = at < 0 ? '' : line.slice(at + 1).trim();
    if (LANGUAGE_TAG.test(language) && value) result[language] = value;
  }
  return result;
}

// A JSON object of language → text as a map of the real (non-blank) texts only.
function decodeJsonMap(json) {
  const result = {};
  if (json && typeof json === 'object' && !Array.isArray(json)) for (const [language, text] of Object.entries(json)) if (typeof text === 'string' && text.trim()) result[language] = text;
  return result;
}

// One saved word as Android's SavedWord (the fields encodeWord writes, in its order; null becomes undefined so the key is left out, as
// org.json leaves out a null).
function androidWord(w) {
  const startMs = secondsToMs(w.time);
  const endMs = Math.max(startMs, secondsToMs(w.end ?? w.time));
  const sentenceTranslations = Object.fromEntries(Object.entries(w.sentenceTranslations || {}).filter(([, text]) => text && String(text).trim()));
  const meanings = Object.fromEntries(Object.entries(w.meaningTexts || {}).filter(([, text]) => text && String(text).trim()));
  return {
    id: w.id,
    word: w.word,
    reading: w.reading || undefined,
    wordLanguage: w.lang || 'en',
    meaningLanguage: w.target || 'fa',
    meaning: w.translation || w.word, // an older record without a translation: Android needs one, so the word itself (never an error text)
    sentence: w.sentence || '',
    translatedSentence: w.sentenceTr || undefined,
    videoId: w.videoId || undefined,
    startMs,
    endMs,
    translated: !!w.translated,
    online: w.online ?? validClip(w.videoId, startMs, endMs),
    dueAt: w.dueAt || 0,
    intervalMs: w.intervalMs || 0,
    ...fsrsOut(w),
    ...(Object.keys(sentenceTranslations).length && { sentenceTranslations }),
    ...(Object.keys(meanings).length && { meanings }),
    ...(w.notes && { personalNotes: w.notes }),
    ...(cleanSourceTitle(w.title) && { sourceTitle: cleanSourceTitle(w.title) }),
    ...(cleanDeckName(w.deck) && { deck: cleanDeckName(w.deck) }),
  };
}

function exportBackup(words) {
  if (words.length > MAX_TRANSFER_RECORDS) throw new Error('Export exceeds 20,000 records.');
  return JSON.stringify({ format: 'DualSubReplay', version: 1, words: words.map(androidWord) }, null, 2);
}

const tsvQuote = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;

// Android's exportAnkiTsv: the columns and their order, every cell quoted.
function exportAnkiTsv(words) {
  if (words.length > MAX_TRANSFER_RECORDS) throw new Error('Export exceeds 20,000 records.');
  const rows = words.map(androidWord).map((w) =>
    [w.word, w.meaning, w.reading || '', w.wordLanguage, w.meaningLanguage, w.sentence, w.translatedSentence || '', w.videoId ? watchUrl(w.videoId) : '',
      w.startMs, w.endMs, w.sourceTitle || '', encodeLanguageMap(w.sentenceTranslations), encodeLanguageMap(w.meanings), w.personalNotes || '', w.deck || ''].map(tsvQuote).join('\t'));
  return `#separator:Tab\n#html:false\n#columns:${TSV_COLUMNS.join('\t')}\n${rows.join('\n')}`;
}

// Android's validateTransferWord on an Android-shaped word.
function validTransferWord(a) {
  return !!(a.id && a.id.trim() && a.word && a.word.trim() && a.meaning && a.meaning.trim() && LANGUAGE_TAG.test(a.wordLanguage) && LANGUAGE_TAG.test(a.meaningLanguage) &&
    Number.isFinite(a.startMs) && a.startMs >= 0 && a.endMs >= a.startMs && a.dueAt >= 0 && a.intervalMs >= 0 && (a.videoId == null || VIDEO_ID.test(a.videoId)) &&
    (!a.online || validClip(a.videoId, a.startMs, a.endMs)));
}

// An Android-shaped word in this extension's shape; [partOfSpeech] colors it.
function fromAndroidWord(a, partOfSpeech) {
  const word = {
    id: a.id, word: a.word, pos: partOfSpeech(a.word, a.wordLanguage), translation: a.meaning, meanings: [], sentence: a.sentence,
    sentenceTr: a.translatedSentence || '', lang: a.wordLanguage, target: a.meaningLanguage, videoId: a.videoId || null,
    title: a.sourceTitle || '', time: a.startMs / 1000, end: a.endMs / 1000, added: Date.now(), dueAt: a.dueAt || 0, intervalMs: a.intervalMs || 0, ...fsrsIn(a),
    notes: String(a.personalNotes || '').slice(0, MAX_NOTES), translated: !!a.translated, online: !!a.online,
  };
  if (a.reading) word.reading = a.reading;
  if (a.deck) word.deck = a.deck;
  if (Object.keys(a.sentenceTranslations || {}).length) word.sentenceTranslations = a.sentenceTranslations;
  if (Object.keys(a.meaningTexts || {}).length) word.meaningTexts = a.meaningTexts;
  return word;
}

// An Android (or upstream DualSub, or earlier extension) JSON backup's words in this extension's shape. Invalid records are counted and
// skipped, with Android's validateTransferWord rules. Older names are read: `notes` (upstream) beside `personalNotes`, and an upstream
// single third line (`thirdSentence` + `thirdLanguage`) as one more sentence translation.
function parseBackup(text, partOfSpeech) {
  if (new TextEncoder().encode(text).length > MAX_TRANSFER_BYTES) throw new Error('Import is larger than 8 MiB.');
  const json = JSON.parse(text.replace(/^﻿/, ''));
  if (!json || json.format !== 'DualSubReplay' || json.version !== 1 || !Array.isArray(json.words)) throw new Error('Unsupported backup format or version.');
  if (json.words.length > MAX_TRANSFER_RECORDS) throw new Error('Import exceeds 20,000 records.');
  let invalid = 0;
  const words = [];
  for (const j of json.words) {
    try {
      if (!j || typeof j !== 'object') throw new Error('not a record');
      const third = typeof j.thirdSentence === 'string' && j.thirdSentence.trim() && LANGUAGE_TAG.test(String(j.thirdLanguage || '').trim()) ? { [String(j.thirdLanguage).trim()]: j.thirdSentence.trim() } : {};
      const a = {
        id: j.id, word: j.word, reading: typeof j.reading === 'string' ? j.reading : null, wordLanguage: j.wordLanguage, meaningLanguage: j.meaningLanguage,
        meaning: j.meaning, sentence: j.sentence, translatedSentence: typeof j.translatedSentence === 'string' ? j.translatedSentence : null,
        videoId: typeof j.videoId === 'string' && j.videoId.trim() ? j.videoId : null, startMs: j.startMs, endMs: j.endMs, translated: j.translated === true,
        online: j.online === true, dueAt: j.dueAt ?? 0, intervalMs: j.intervalMs ?? 0, ...fsrsIn(j),
        sentenceTranslations: { ...third, ...decodeJsonMap(j.sentenceTranslations) }, meaningTexts: decodeJsonMap(j.meanings),
        personalNotes: typeof j.personalNotes === 'string' && j.personalNotes ? j.personalNotes : typeof j.notes === 'string' ? j.notes : '',
        sourceTitle: cleanSourceTitle(j.sourceTitle), deck: typeof j.deck === 'string' ? cleanDeckName(j.deck) : null,
      };
      if (typeof a.id !== 'string' || typeof a.word !== 'string' || typeof a.meaning !== 'string' || typeof a.sentence !== 'string' || !validTransferWord(a)) throw new Error('invalid');
      words.push(fromAndroidWord(a, partOfSpeech));
    } catch {
      invalid++;
    }
  }
  return { words, invalid };
}

// Android's parseTsv: quoted cells may hold tabs, line breaks and doubled quotes; a row starting with # is a comment (the #columns: line
// names the columns).
function parseTsv(text) {
  const rows = [];
  const comments = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  let comment = false;
  const endCell = () => (row.push(cell), (cell = ''), (closed = false));
  const endRow = () => {
    endCell();
    if (comment) comments.push(row);
    else rows.push(row);
    row = [];
    comment = false;
    if (rows.length > MAX_TRANSFER_RECORDS + 20) throw new Error('Too many rows.');
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (!quoted && !closed && row.length === 0 && cell === '' && char === '#') comment = true;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') (cell += '"'), i++;
      else (quoted = false), (closed = true);
    } else if (char === '"') {
      if (cell !== '' || closed) throw new Error('Unexpected quote in TSV.');
      quoted = true;
    } else if (char === '\t') endCell();
    else if (char === '\r' || char === '\n') {
      endRow();
      if (char === '\r' && text[i + 1] === '\n') i++;
    } else {
      if (closed) throw new Error('Unexpected text after quoted field.');
      cell += char;
    }
    if (row.length > 100) throw new Error('Too many rows or columns.');
  }
  if (quoted) throw new Error('Unclosed quote in TSV.');
  if (cell !== '' || row.length || closed) endRow();
  return { rows: rows.filter((r) => !r.every((c) => !c.trim())), comments };
}

// Android's transferIdentity: what makes two imported rows the same word.
const transferIdentity = (a) => [a.word.trim().toLowerCase(), a.wordLanguage.toLowerCase(), a.meaningLanguage.toLowerCase(), a.videoId || '', String(a.startMs), String(a.endMs), a.sentence.trim()].join('\u0000');

// Words from a TSV (an Anki export of this app, or any tab file with a #columns: line or the word and Subtitle 1 in its first two
// columns). [defaults] gives the languages for rows that name none; [existing] lets a row that is already saved keep its id.
async function parseTsvTransfer(text, partOfSpeech, defaults = {}, existing = []) {
  if (new TextEncoder().encode(text).length > MAX_TRANSFER_BYTES) throw new Error('Import is larger than 8 MiB.');
  const { rows, comments } = parseTsv(text.replace(/^﻿/, ''));
  if (rows.length > MAX_TRANSFER_RECORDS) throw new Error('Import exceeds 20,000 records.');
  const header = comments.find((c) => (c[0] || '').startsWith('#columns:'));
  const columns = header ? [header[0].slice('#columns:'.length), ...header.slice(1)] : [];
  // Anki's own plain-text export has no #columns line: a file with at least the first ten of Android's columns (through endMs) is read by position.
  const positional = !columns.length && rows.length > 0 && rows[0].length >= 10 ? TSV_COLUMNS.filter((c) => !['sentenceTranslations', 'subtitle2', 'text'].includes(c)) : [];
  const index = (name) => {
    if (positional.length) return positional.indexOf(name);
    const found = columns.indexOf(name);
    return found >= 0 ? found : columns.indexOf(TSV_LEGACY_COLUMNS[name]);
  };
  const byIdentity = new Map();
  for (const w of existing) byIdentity.set(transferIdentity(androidWord(w)), w.id);
  let invalid = 0;
  const words = [];
  for (const row of rows) {
    try {
      const cell = (name, fallback = -1) => String(row[index(name) >= 0 ? index(name) : fallback] ?? '');
      const source = cell('source').trim();
      const videoId = videoIdFrom(source);
      if (source && !videoId) throw new Error('Invalid video source.');
      const startMs = Number(cell('startMs').trim() || '0');
      const endMs = Number(cell('endMs').trim() || '0');
      if (!Number.isInteger(startMs) || !Number.isInteger(endMs)) throw new Error('bad time');
      // Files of the earlier extension: `notes`, and one third line in `thirdSentence` + `thirdLanguage`.
      const thirdText = cell('thirdSentence').trim();
      const thirdLanguage = cell('thirdLanguage').trim();
      const third = thirdText && LANGUAGE_TAG.test(thirdLanguage) ? { [thirdLanguage]: thirdText } : {};
      const a = {
        id: 'pending', word: cell('word', 0).trim(), reading: cell('reading') || null, wordLanguage: (cell('wordLanguage') || defaults.wordLanguage || 'en').trim(),
        meaningLanguage: (cell('subtitle1Language') || defaults.meaningLanguage || 'fa').trim(), meaning: cell('subtitle1', 1).trim(), sentence: cell('sentence'),
        translatedSentence: cell('translatedSentence') || null, videoId, startMs, endMs, translated: false, online: validClip(videoId, startMs, endMs), dueAt: 0, intervalMs: 0,
        sentenceTranslations: { ...third, ...decodeLanguageMap(cell('sentenceTranslations')) }, meaningTexts: decodeLanguageMap(cell('subtitle2')), personalNotes: cell('text') || cell('notes'),
        sourceTitle: cleanSourceTitle(cell('sourceTitle')), deck: cleanDeckName(cell('deck')),
      };
      if (!validTransferWord(a)) throw new Error('invalid');
      const identity = transferIdentity(a);
      a.id = byIdentity.get(identity) || (await sha256Hex(identity));
      words.push(fromAndroidWord(a, partOfSpeech));
    } catch {
      invalid++;
    }
  }
  return { words, invalid };
}

// [incoming] added to [existing]; a word whose id is already saved keeps the saved copy (Android's keep-existing default).
function mergeImport(existing, incoming) {
  const ids = new Set(existing.map((w) => w.id));
  const added = [];
  for (const w of incoming) if (!ids.has(w.id)) ids.add(w.id), added.push(w); // the first of duplicates in one file wins
  return { words: [...added, ...existing], added: added.length, duplicates: incoming.length - added.length };
}

// A JSON backup or a TSV file, told apart as Android does (JSON starts with a brace).
async function importBackup(text, partOfSpeech, defaults = {}) {
  const existing = await savedWords();
  const clean = text.replace(/^﻿/, '');
  const { words: incoming, invalid } = clean.trimStart().startsWith('{') ? parseBackup(clean, partOfSpeech) : await parseTsvTransfer(clean, partOfSpeech, defaults, existing);
  const result = mergeImport(existing, incoming);
  await chrome.storage.local.set({ words: result.words });
  return { added: result.added, duplicates: result.duplicates, invalid };
}

// ---- Source filter (Android's SourceFilter.kt): a word's source is its video id, else its normalized title, else unknown ----
const SOURCE_UNKNOWN = '';
const sourceCaseless = (text) => text.normalize('NFC').toLowerCase();

// The watch page's title as a source title: YouTube's " - YouTube" suffix and the "(3) " notification count are not part of it, and a bare
// "YouTube" (the page has not got its title yet) is no title; a missing title stays missing.
const sourceTitleFromPage = (pageTitle) => {
  const title = cleanSourceTitle(String(pageTitle ?? '').replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '')) || '';
  return title === 'YouTube' ? '' : title;
};

const sourceKeyOf = (w) => (w.videoId ? `v:${w.videoId}` : cleanSourceTitle(w.title) ? `t:${sourceCaseless(cleanSourceTitle(w.title))}` : SOURCE_UNKNOWN);

// The sources found in [words], titled ones alphabetically, the unknown group last; [sharesTitle] tells two videos with one title apart.
function sourceOptionsOf(words) {
  const groups = new Map();
  for (const w of words) {
    const key = sourceKeyOf(w);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(w);
  }
  const options = [...groups].map(([key, group]) => {
    const counts = new Map();
    for (const w of group) {
      const title = cleanSourceTitle(w.title);
      if (title) counts.set(title, (counts.get(title) || 0) + 1);
    }
    const title = [...counts].sort((x, y) => y[1] - x[1])[0]?.[0] || null; // the most common title of the source
    return { key, title, videoId: group.find((w) => w.videoId)?.videoId || null, count: group.length, sharesTitle: false };
  });
  const titles = new Map();
  for (const o of options) if (o.title) titles.set(sourceCaseless(o.title), (titles.get(sourceCaseless(o.title)) || 0) + 1);
  for (const o of options) o.sharesTitle = !!o.title && titles.get(sourceCaseless(o.title)) > 1;
  const order = (o) => [o.key === SOURCE_UNKNOWN, !o.title, o.title ? sourceCaseless(o.title) : '', o.key];
  return options.sort((x, y) => {
    const [a, b] = [order(x), order(y)];
    for (let i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    return 0;
  });
}

const filterSourceOptions = (options, query) => {
  const needle = sourceCaseless(String(query || '').trim());
  return needle ? options.filter((o) => o.title && sourceCaseless(o.title).includes(needle)) : options;
};

// [selected] null is All sources.
const sourceMatches = (w, selected) => selected == null || sourceKeyOf(w) === selected;

globalThis.DualSub = Object.assign(globalThis.DualSub || {}, {
  DAY_MS, RATINGS, reviewInterval, reviewWord, savedWords, saveWord, updateWord, deleteWord, normalizePersian, androidWordId, mergeResaved, androidWord,
  encodeLanguageMap, decodeLanguageMap, sourceTitleFromPage, videoTitles, setVideoTitle, resetVideoTitle, applyVideoTitles, sourceKeyOf, sourceOptionsOf, filterSourceOptions, sourceMatches, SOURCE_UNKNOWN, exportBackup, exportAnkiTsv, parseBackup, parseTsv, parseTsvTransfer, mergeImport, importBackup, TSV_COLUMNS,
});
