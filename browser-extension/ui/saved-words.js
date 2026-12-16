// Saved words page: the list (search, delete, open the line on YouTube) and Practice with Android's review intervals.
// Classic scripts share one global scope with data/*.js, so their names are used through DualSub only.
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  node.dir = 'auto';
  return node;
};
let words = [];
let revealed = false;
let sourceFilter = null; // a source key (data/vocabulary.js sourceKeyOf), or null for All sources, as on Android

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const intervalLabel = (ms) =>
  ms < DualSub.DAY_MS ? '10 min' : ms < 30 * DualSub.DAY_MS ? `${Math.round(ms / DualSub.DAY_MS)} d` : ms < 365 * DualSub.DAY_MS ? `${Math.round(ms / 30 / DualSub.DAY_MS)} mo` : `${(ms / 365 / DualSub.DAY_MS).toFixed(1)} y`;
const inVideo = (w) => DualSub.sourceMatches(w, sourceFilter);
const due = () => words.filter((w) => inVideo(w) && w.dueAt <= Date.now()).sort((a, b) => a.dueAt - b.dueAt);

function head(w) {
  const node = el('div', 'head');
  const [label, color] = DualSub.PARTS_OF_SPEECH[w.pos] || DualSub.PARTS_OF_SPEECH.other;
  node.style.setProperty('--pos', color);
  const text = el('span', 'word', w.word);
  if (w.lang) text.lang = w.lang;
  node.append(text);
  if (w.pos !== 'other') node.append(el('span', 'tag', label));
  if (w.level) node.append(el('span', `level level-${w.level[0]}`, w.level));
  const extra = [w.ipa && `/${w.ipa}/`, w.base && w.base !== w.word.toLowerCase() && `→ ${w.base}`].filter(Boolean).join('  ');
  if (extra) node.append(el('div', 'word-info', extra));
  return node;
}

// The sentence with the saved word marked.
function sentence(w) {
  const node = el('p', 'sentence');
  if (w.lang) node.lang = w.lang;
  const at = w.sentence.indexOf(w.word);
  if (at < 0) node.textContent = w.sentence;
  else node.append(w.sentence.slice(0, at), el('mark', null, w.word), w.sentence.slice(at + w.word.length));
  return node;
}

function source(w) {
  if (!w.videoId) return el('span', 'source', w.title || 'Unknown source'); // an older or imported word: no video to open
  const link = el('a', 'source', `▶ ${w.title || 'YouTube'} · ${clock(w.time)}`);
  link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(w.videoId)}&t=${Math.floor(w.time)}s`;
  link.target = '_blank';
  return link;
}

function meaningList(w) {
  const node = el('div', 'meanings');
  for (const g of w.grammar || []) node.append(el('div', 'pos', `${g.form} · ${g.level}`), el('p', 'grammar-text', g.text));
  for (const m of w.meanings || []) {
    node.append(el('div', 'pos', m.pos));
    const list = el('ol');
    m.defs.forEach((d) => list.append(el('li', null, d)));
    node.append(list);
  }
  return node;
}

// A saved translation is in the word's target language.
function inTarget(w, node) {
  if (w.target) node.lang = w.target;
  return node;
}

// One line per language of a map {language: text}, each tagged so its font and direction fit.
function languageLines(map, cls) {
  return Object.entries(map || {}).map(([lang, text]) => {
    const node = el('p', cls, text);
    node.lang = lang;
    return node;
  });
}

// Every field the Android app keeps, in its order: the word, Subtitle 1's and the other meanings, the reading, the sentence with its
// translations, the notes, the source.
const allText = (w) =>
  [w.word, w.reading, w.translation, ...Object.values(w.meaningTexts || {}), w.sentence, w.sentenceTr, ...Object.values(w.sentenceTranslations || {}), w.notes, w.title, w.deck].filter(Boolean).join('\n').toLowerCase();

const readingNode = (w) => (w.reading ? [el('div', 'word-info', w.reading)] : []);

// A text the learner can change in place (a meaning or the sentence's translation), saved when it loses focus.
function editable(tag, cls, w, key) {
  const node = el(tag, `${cls} editable`, w[key] || '');
  node.contentEditable = 'plaintext-only';
  node.title = 'Click to edit';
  node.onblur = () => {
    const text = node.textContent.trim();
    if (text !== (w[key] || '')) DualSub.updateWord(w.id, { [key]: text });
  };
  return node;
}

function renderList() {
  const query = $('search').value.trim().toLowerCase();
  const shown = words.filter((w) => inVideo(w) && (!query || allText(w).includes(query)));
  $('empty').hidden = words.length > 0;
  $('words').replaceChildren(
    ...shown.map((w) => {
      const item = el('li', 'card');
      const remove = el('button', 'delete', '×');
      remove.title = `Delete ${w.word}`;
      remove.onclick = async () => {
        if (confirm(`Delete "${w.word}" from saved words?`)) await DualSub.deleteWord(w.id);
      };
      const foot = el('div', 'foot');
      foot.append(source(w), el('span', 'next', w.dueAt > Date.now() ? `Next review in ${intervalLabel(w.dueAt - Date.now())}` : 'Due now'));
      const notes = el('textarea', 'notes');
      notes.placeholder = 'Notes';
      notes.value = w.notes || '';
      notes.maxLength = 5000;
      notes.onchange = () => DualSub.updateWord(w.id, { notes: notes.value });
      item.append(remove, head(w), ...readingNode(w), inTarget(w, editable('div', 'translation', w, 'translation')), ...languageLines(w.meaningTexts, 'translation'), sentence(w), inTarget(w, editable('p', 'sentence-tr', w, 'sentenceTr')), ...languageLines(w.sentenceTranslations, 'sentence-tr'), notes, foot);
      return item;
    }),
  );
}

async function rate(w, rating) {
  const { dueAt, intervalMs, fsrsStability, fsrsDifficulty, fsrsReps, fsrsLapses, fsrsLastReviewAt } = DualSub.reviewWord(w, rating, Date.now());
  revealed = false;
  await DualSub.updateWord(w.id, { dueAt, intervalMs, fsrsStability, fsrsDifficulty, fsrsReps, fsrsLapses, fsrsLastReviewAt });
}

function renderPractice() {
  const box = $('review');
  const [w] = due();
  if (!w) {
    const next = words.reduce((min, x) => Math.min(min, x.dueAt), Infinity);
    box.replaceChildren(el('p', 'done', words.length ? `All done. The next word is due in ${intervalLabel(next - Date.now())}.` : 'Save words under a YouTube video to practice them here.'));
    return;
  }
  const front = [head(w), sentence(w)];
  if (!revealed) {
    const show = el('button', 'primary', 'Show answer');
    show.onclick = () => {
      revealed = true;
      renderPractice();
    };
    box.replaceChildren(...front, show);
    return;
  }
  const ratings = el('div', 'ratings');
  const now = Date.now();
  DualSub.RATINGS.forEach((rating, i) => {
    const button = el('button', `rating ${rating}`, `${rating[0].toUpperCase()}${rating.slice(1)} · ${intervalLabel(DualSub.reviewWord(w, rating, now).intervalMs)}`);
    button.title = `Key ${i + 1}`;
    button.onclick = () => rate(w, rating);
    ratings.append(button);
  });
  box.replaceChildren(...front, ...readingNode(w), inTarget(w, el('div', 'translation', w.translation)), ...languageLines(w.meaningTexts, 'translation'), meaningList(w), inTarget(w, el('p', 'sentence-tr', w.sentenceTr)), ...languageLines(w.sentenceTranslations, 'sentence-tr'), ...(w.notes ? [el('p', 'notes-text', w.notes)] : []), source(w), ratings);
}

// The source picker: All sources, then each video (or title) with its word count; two videos with one title are told apart by their id.
// A search box appears once there are many sources, as on Android.
const ALL = 'all';
function renderSources() {
  const all = DualSub.sourceOptionsOf(words);
  if (sourceFilter != null && !all.some((o) => o.key === sourceFilter)) sourceFilter = null;
  $('source-search').hidden = all.length < 8;
  const found = DualSub.filterSourceOptions(all, $('source-search').value);
  const label = (o) => `${o.title ? o.title + (o.sharesTitle && o.videoId ? ` · ${o.videoId}` : '') : o.videoId || 'Unknown source'} (${o.count})`;
  const options = found.map((o) => Object.assign(new Option(label(o), o.key || '-'), { title: o.title || '' }));
  if (sourceFilter != null && !found.some((o) => o.key === sourceFilter)) options.push(new Option(label(all.find((o) => o.key === sourceFilter)), sourceFilter || '-'));
  $('video').replaceChildren(new Option('All sources', ALL), ...options);
  $('video').value = sourceFilter == null ? ALL : sourceFilter || '-';
}

async function load() {
  await DualSub.applyVideoTitles(); // titles typed for a video win, also for words imported or saved another way
  words = await DualSub.savedWords();
  renderSources();
  $('count').textContent = words.filter(inVideo).length;
  $('due').textContent = due().length;
  renderList();
  renderPractice();
}

function show(practice) {
  $('list-view').hidden = practice;
  $('practice-view').hidden = !practice;
  $('tab-list').setAttribute('aria-pressed', String(!practice));
  $('tab-practice').setAttribute('aria-pressed', String(practice));
}

$('tab-list').onclick = () => show(false);
$('tab-practice').onclick = () => show(true);
$('search').oninput = renderList;
$('source-search').oninput = renderSources;
$('video').onchange = () => {
  const value = $('video').value;
  sourceFilter = value === ALL ? null : value === '-' ? '' : value;
  revealed = false;
  load();
};

// Export and import in the Android app's formats.
function download(name, text, type) {
  const link = el('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
const today = () => new Date().toISOString().slice(0, 10);
$('export-json').onclick = () => download(`dualsub-backup-${today()}.json`, DualSub.exportBackup(words.filter(inVideo)), 'application/json');
$('export-tsv').onclick = () => download(`dualsub-anki-${today()}.txt`, DualSub.exportAnkiTsv(words.filter(inVideo)), 'text/tab-separated-values');
$('import').onclick = () => $('import-file').click();
$('import-file').onchange = async () => {
  const file = $('import-file').files[0];
  $('import-file').value = '';
  if (!file) return;
  try {
    if (file.size > 8 * 1024 * 1024) throw new Error('Import is larger than 8 MiB.');
    const { slots, target } = await chrome.storage.sync.get({ slots: null, target: '' });
    const subtitle1 = DualSub.normalizeSlots(slots, target).slots.second.lang || DualSub.defaultTarget(chrome.i18n.getUILanguage());
    // A tab file with no language columns takes English as the word's language and Subtitle 1's language as the meaning's.
    const result = await DualSub.importBackup(await file.text(), DualSub.partOfSpeech, { wordLanguage: 'en', meaningLanguage: DualSub.targetCode(subtitle1) });
    $('transfer-note').textContent = `Imported ${result.added} words. ${result.duplicates} already saved, kept as they were. ${result.invalid} invalid, skipped.`;
  } catch (error) {
    $('transfer-note').textContent = `Import failed: ${error.message}`;
  }
};
// Send the words shown to Anki (through the extension's background, which talks to AnkiConnect at 127.0.0.1:8765).
$('send-anki').onclick = async () => {
  const shown = words.filter((w) => inVideo(w) && w.translation);
  $('send-anki').disabled = true;
  $('transfer-note').textContent = 'Sending…';
  try {
    const reply = await chrome.runtime.sendMessage({ type: 'anki', cards: shown });
    $('transfer-note').textContent = reply.error ? `Anki: ${reply.error}` : `Anki: ${reply.sent} added, ${reply.skipped} already there or sent before (${reply.noteType}, deck ${reply.deck || 'unchanged'}).`;
  } catch (error) {
    $('transfer-note').textContent = `Anki: ${error.message}`;
  }
  $('send-anki').disabled = false;
};
// Space shows the answer, 1–4 rate it.
document.addEventListener('keydown', (e) => {
  if ($('practice-view').hidden || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  const [w] = due();
  if (!w) return;
  if (e.key === ' ' && !revealed) {
    e.preventDefault();
    revealed = true;
    renderPractice();
  } else if (revealed && DualSub.RATINGS[e.key - 1]) rate(w, DualSub.RATINGS[e.key - 1]);
});
chrome.storage.onChanged.addListener((change, area) => area === 'local' && change.words && load()); // also words saved in a YouTube tab
if (location.hash === '#practice') show(true);
window.addEventListener('hashchange', () => show(location.hash === '#practice'));
load();
