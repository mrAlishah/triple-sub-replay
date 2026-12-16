// Watch-page UI: a subtitle overlay on the player (the original and up to two translations), a clickable transcript beside it,
// and a word card.
const state = { videoId: null, lang: '', trackKey: null, lines: [], rows: [], active: -1, ccTried: false, since: 0, requested: new Set(), splitDone: false };
let target = 'en'; // Subtitle 1's language: what the word card explains an original word in
let translator = 'google'; // or 'ai'
let settings = DualSub.normalizeSlots(null); // the three subtitle slots (data/slots.js)
const jobs = DualSub.jobBoard(); // translation requests; an answer that is no longer wanted is dropped
let overlaySettings = DualSub.normalizeOverlay(null); // whether the subtitles over the video are shown, and where (data/overlay.js)
let overlay;
let ccButton; // restores the overlay when it is hidden
let resizeWatch;
let panel;
let card;

// Until the person picks a language, Subtitle 1 is the browser's language (or English), as the app follows the phone's.
const browserTarget = () => DualSub.defaultTarget(chrome.i18n.getUILanguage());
const slotLang = (id) => DualSub.targetCode(DualSub.slotLanguage(settings, id, browserTarget()) || '');
const neededNow = () => DualSub.neededTargets(settings, state.lang, browserTarget(), DualSub.targetCode);
function applySettings(slots, legacyTarget) {
  settings = DualSub.normalizeSlots(slots, legacyTarget ? DualSub.targetCode(legacyTarget) : '');
  target = slotLang('second') || browserTarget();
  document.documentElement.style.setProperty('--ds-font-fa', DualSub.persianFontStack(settings.persianFont));
}
chrome.storage.sync.get({ target: '', translator: 'google', slots: null, overlay: null }, (v) => {
  applySettings(v.slots, v.target);
  overlaySettings = DualSub.normalizeOverlay(v.overlay);
  applyOverlay();
  translator = v.translator;
  if (state.lines.length) {
    renderPanel();
    translateAll();
  }
});
// Learning options (ui/options.html): translations blurred until pointed at, and the A/S/D line keys.
let learning = { blurTranslations: false, shortcuts: true };
const applyLearning = () => document.documentElement.classList.toggle('dualsub-blur', !!learning.blurTranslations);
chrome.storage.sync.get(learning, (v) => {
  learning = v;
  applyLearning();
});
chrome.storage.onChanged.addListener((change, area) => {
  if (area === 'sync') {
    for (const key of Object.keys(learning)) if (change[key]) learning[key] = change[key].newValue;
    applyLearning();
  }
  if (area === 'local') {
    if (change.videoTitles) {
      customTitles = change.videoTitles.newValue || {}; // a title typed in another tab of the video; nothing is translated
      refreshTitle();
    }
    return void (change.ai && translateAll());
  }
  if (change.overlay) {
    overlaySettings = DualSub.normalizeOverlay(change.overlay.newValue); // shown, hidden or moved: nothing is translated or reloaded
    applyOverlay();
  }
  if (!change.target && !change.translator && !change.slots) return;
  if (change.translator) translator = change.translator.newValue;
  if (change.slots) applySettings(change.slots.newValue);
  else if (change.target) applySettings(DualSub.withSlot(settings, 'second', { lang: DualSub.targetCode(change.target.newValue) }));
  if (change.translator) return void translateAll();
  // Appearance, order and visibility apply at once; only a language that is not translated yet is asked for.
  renderPanel();
  state.active = -1;
  ensureTranslations();
});

const currentVideoId = () => (location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null);
const video = () => document.querySelector('#movie_player video');
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  node.dir = 'auto';
  return node;
};
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const htmlText = (html) => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('style').forEach((s) => s.remove()); // Wiktionary inlines CSS in some definitions
  return doc.body.textContent.replace(/\s+/g, ' ').trim();
};

async function ask(message) {
  try {
    return (await chrome.runtime.sendMessage(message)) || { error: 'no reply' };
  } catch (error) {
    return { error: error.message };
  }
}

// What a word card is about: the word's language, and the language it is explained in. An original word is explained in
// Subtitle 1's language; a word of a translation is explained in the caption language (as the Android app does).
const origCtx = () => ({ lang: state.lang, into: target });
const slotCtx = (lang) => ({ lang, into: DualSub.targetCode(lang) === DualSub.targetCode(state.lang) ? target : state.lang || 'en' });

// Word lookups by "type|language|word", kept as promises so a hover or line prefetch and a click share one request.
const lookups = new Map();
function remember(key, reply) {
  lookups.set(key, reply.then((r) => (r.error && lookups.delete(key), r))); // a failure is asked again next time
  return lookups.get(key);
}
function lookup(type, word, ctx = origCtx()) {
  const key = `${type}|${ctx.into}|${word}${ctx.lang === state.lang ? '' : `|${ctx.lang}`}`;
  return lookups.get(key) || remember(key, ask(type === 'define' ? { type, word } : { type, texts: [word], target: ctx.into, source: ctx.lang }));
}

// Translates every word of [line] in one request, so a click on any of them shows its translation at once.
function prefetchWords(line) {
  const words = [...new Set(DualSub.tokens(line.text, state.lang).filter((t) => t.word).map((t) => t.text))]
    .filter((w) => !lookups.has(`translate|${target}|${w}`));
  if (!words.length) return;
  const reply = ask({ type: 'translate', texts: words, target, source: state.lang });
  words.forEach((w, i) => remember(`translate|${target}|${w}`, reply.then((r) => (r.error ? r : { texts: [r.texts[i]] }))));
}

window.addEventListener('message', (event) => {
  const data = event.data;
  if (event.source !== window || event.origin !== location.origin || !data || data.dualsub !== 'track' || data.videoId !== currentVideoId()) return;
  let lines;
  let pieces;
  try {
    pieces = DualSub.parseCaptions(data.text);
    lines = DualSub.sentenceLines(DualSub.splitAtSentenceEnds(pieces));
  } catch {
    return;
  }
  const key = `${data.videoId}|${data.lang}|${lines.length}`;
  if (!lines.length || key === state.trackKey) return; // the player re-downloads the same track often
  state.trackKey = key;
  state.lang = data.lang;
  state.pieces = pieces; // the track as YouTube cut it, which the AI can split into sentences again
  state.lines = lines;
  state.status = null;
  state.active = -1;
  renderPanel();
  translateAll();
  analyzeLines(state.lang);
  // Opening the dictionary connection takes seconds through slow networks; do it now, not on the first click.
  const first = DualSub.tokens(lines[0].text, state.lang).find((t) => t.word);
  if (first) lookup('define', first.text);
});

function reset(videoId) {
  Object.assign(state, { videoId, lang: '', trackKey: null, pieces: null, lines: [], rows: [], active: -1, ccTried: false, ccRetried: false, since: Date.now(), status: null, requested: new Set(), splitDone: false });
  jobs.reset();
  lookups.clear();
  closeCard();
  document.documentElement.classList.remove('dualsub-on');
  if (overlay) overlay.replaceChildren();
  if (panel) renderPanel();
}

// English and German lines are tagged in context by the service worker (Android's EnglishMorphology and GermanMorphology), which recolors
// their words and gives the word card its dictionary form, level and grammar. Any slot in such a language is tagged: the original with its
// own text, a translation with its translated text. An answer applies only while the line still has the text it was asked about.
const LEARNER_LANGS = ['en', 'de'];
const learnerBase = (lang) => String(lang || '').split('-')[0].toLowerCase();
// The text of [line] in the slot language [lang]: the caption line itself, or its translation.
const slotText = (line, lang) => (DualSub.targetCode(lang) === DualSub.targetCode(state.lang) ? line.text : DualSub.lineTranslation(line, DualSub.targetCode(lang)));

async function analyzeLines(lang, lines = state.lines) {
  const base = learnerBase(lang);
  if (!LEARNER_LANGS.includes(base) || !lines.length) return;
  const pending = lines.filter((l) => {
    const text = slotText(l, lang);
    return text && l.an?.[lang]?.text !== text;
  });
  if (!pending.length) return;
  const texts = pending.map((l) => slotText(l, lang));
  const reply = await ask({ type: 'learnerLines', lang: base, texts });
  if (!reply.lines || !state.lines.includes(lines[0])) return; // replaced meanwhile by a newer track or the AI's sentences
  reply.lines.forEach((analysis, i) => {
    if (slotText(pending[i], lang) !== texts[i]) return; // the line changed meanwhile
    (pending[i].an ||= {})[lang] = { text: texts[i], ...analysis };
    if (base === 'en' && DualSub.targetCode(lang) === DualSub.targetCode(state.lang)) pending[i].en = pending[i].an[lang]; // the English card reads it
  });
  renderPanel();
  state.active = -1; // redraw the overlay in the new colors
}

// A translation language is tagged shortly after its lines arrive, in one request for the lines that came together.
const analysisTimers = new Map();
function scheduleAnalysis(lang) {
  if (!LEARNER_LANGS.includes(learnerBase(lang))) return;
  clearTimeout(analysisTimers.get(lang));
  analysisTimers.set(lang, setTimeout(() => analyzeLines(lang), 400));
}

function replay(index) {
  const v = video();
  if (!v || !state.lines[index]) return;
  v.currentTime = state.lines[index].start;
  v.play().catch(() => {}); // a quick Pause right after Play rejects the first request
}

// A row's Play button as on Android (replayOrPause): it pauses when this row's line is the one playing now, otherwise it plays the line from its start.
function replayOrPause(index) {
  const v = video();
  if (v && !v.paused && index === state.active) v.pause();
  else replay(index);
}

// The button of the playing row shows Pause while the video plays; every other row shows Play.
function syncPlayButtons(v) {
  const playing = !!v && !v.paused;
  state.rows.forEach((row, i) => {
    const button = row.firstChild;
    const pause = playing && i === state.active;
    if (button.dataset.pause === String(pause)) return;
    button.dataset.pause = String(pause);
    button.textContent = pause ? '⏸' : '▶';
    button.title = pause ? 'Pause' : `Play from ${clock(state.lines[i].start)}`;
    button.setAttribute('aria-label', button.title);
  });
}

// The word the open card started from, so a click on another word of the same line selects the phrase between them.
let picked = null;
// Each drawn original line's tokens, so words selected with the mouse open their card.
const drawnLines = new WeakMap();

// Tokens [from]…[to] of a drawn line as one card token: the word itself, or the phrase between them.
function phrase(tokens, from, to) {
  if (from === to) return tokens[from];
  return { text: tokens.slice(from, to + 1).map((t) => t.text).join('').trim(), word: true, pos: 'other', start: tokens[from].start, end: tokens[to].end };
}

// The original line with each word clickable.
function original(line) {
  const node = el('div', 'dualsub-orig');
  const tokens = DualSub.tokens(line.text, state.lang);
  const times = DualSub.wordTimes(line, tokens);
  const found = line.an?.[state.lang];
  const tagged = found && found.text === line.text && new Map(found.words.map((w) => [w.start, w]));
  let offset = 0;
  tokens.forEach((token, index) => {
    token.start = offset;
    token.end = offset += token.text.length;
    const analysis = tagged && tagged.get(token.start);
    if (analysis && analysis.end === token.end) token.pos = analysis.pos; // the tagger's part of speech in this sentence
    if (!token.word) {
      node.append(token.text);
      return;
    }
    const word = el('span', 'dualsub-word', token.text);
    word.style.setProperty('--pos', DualSub.PARTS_OF_SPEECH[token.pos][1]);
    if (times && times[index] != null) word.dataset.t = times[index];
    word.onmouseenter = () => lookup('define', token.text); // gets a head start on the slow dictionary
    word.onclick = (event) => {
      event.stopPropagation();
      if (!getSelection().isCollapsed) return; // the end of a mouse selection, which opens its own card
      if (card && picked && picked.line === line && picked.index !== index) {
        // A second word in the same line selects the phrase from the first to it, as on Android.
        const start = picked.index;
        openCard(word, phrase(tokens, Math.min(start, index), Math.max(start, index)), line, origCtx());
        picked = { line, index: start };
        return;
      }
      openCard(word, token, line, origCtx());
      picked = { line, index };
    };
    node.append(word);
  });
  drawnLines.set(node, { line, tokens });
  // The line stays put while words are selected: playing on would redraw the overlay and scroll the panel.
  node.onmousedown = () => video()?.pause();
  return node;
}

// Words selected with the mouse in one line (a drag, a double or a triple click) open the card for those words.
document.addEventListener('mouseup', () =>
  // After the click that ends the selection, which sees it and does nothing.
  setTimeout(() => {
    const selection = getSelection();
    if (selection.isCollapsed || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    const inside = range.commonAncestorContainer;
    const node = (inside.nodeType === Node.ELEMENT_NODE ? inside : inside.parentElement)?.closest('.dualsub-orig');
    const drawn = node && drawnLines.get(node);
    if (!drawn) return;
    const before = document.createRange();
    before.selectNodeContents(node);
    before.setEnd(range.startContainer, range.startOffset);
    const from = before.toString().length;
    const span = DualSub.selectedTokens(drawn.tokens, from, from + range.toString().length);
    selection.removeAllRanges();
    if (span) openCard(range, phrase(drawn.tokens, span[0], span[1]), drawn.line, origCtx());
  }),
);

// Google's voice, as on Android; the browser's own voice when Google cannot be reached or the page refuses the audio.
async function speak(text, lang = state.lang) {
  const reply = await ask({ type: 'speech', text, lang });
  try {
    if (reply.url) return await new Audio(reply.url).play();
  } catch {}
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang || 'en';
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}

function mount() {
  const player = document.querySelector('#movie_player');
  if (player && !player.contains(overlay)) {
    if (!overlay) {
      overlay = el('div', 'dualsub-overlay');
      overlay.onmousedown = (e) => e.stopPropagation(); // the player's own mouse handling would stop a selection
      enableDrag(overlay);
    }
    player.appendChild(overlay);
    resizeWatch?.disconnect();
    resizeWatch = new ResizeObserver(placeOverlay); // theater mode, fullscreen and window changes resize the player
    resizeWatch.observe(player);
    applyOverlay();
  }
  const column = document.querySelector('#secondary-inner') || document.querySelector('#secondary');
  if (column && !column.contains(panel)) {
    panel = panel || el('div', 'dualsub-panel');
    column.prepend(panel);
    renderPanel();
  }
}

// The panel's status line; [link] adds an action such as "Set up AI". It is kept in state, so a redrawn panel shows
// it again.
function status(text, link) {
  state.status = { text, link };
  const line = panel && panel.querySelector('.dualsub-status');
  if (!line) return;
  line.textContent = text;
  if (link) {
    const a = el('a', null, link.label);
    a.onclick = () => ask({ type: link.open, page: link.page });
    line.append(' · ', a);
  }
}

// The panel's title: the caption language and the languages of the shown translation slots.
function panelTitle() {
  if (!state.lang) return 'TripleSub Replay';
  const names = [...new Set(DualSub.shownSlots(settings, browserTarget()).filter((id) => id !== 'original').map((id) => DualSub.languageName(slotLang(id))))];
  return `${DualSub.languageName(state.lang)} → ${names.join(' + ') || '…'}`;
}

// One slot of [line] as it is shown: the original with its words, or a translation with its words, in the slot's direction,
// alignment and size, and tagged with its language so its font fits.
function slotNode(line, id, surface = 'overlay') {
  const slot = settings.slots[id];
  const lang = id === 'original' ? state.lang : slotLang(id);
  const node = id === 'original' ? original(line) : translation(line, lang);
  node.classList.add('dualsub-slot', `dualsub-slot-${id}`);
  node.dataset.slot = id;
  const look = DualSub.slotAppearance(slot, surface);
  node.dir = look.dir; // 'auto' lets the browser take the line's direction from its first letter; never reverse text by hand
  if (look.textAlign) node.style.textAlign = look.textAlign;
  if (look.scale !== 1) node.style.setProperty('--ds-scale', look.scale);
  if (lang) node.lang = lang;
  return node;
}
const slotsOf = (line, surface = 'overlay') => DualSub.shownSlots(settings, browserTarget()).map((id) => slotNode(line, id, surface));

// A translation with each word clickable: its card is in the translation's language, explained in the caption language.
function translation(line, lang) {
  const node = el('div', 'dualsub-tr');
  const text = DualSub.lineTranslation(line, lang);
  if (!text) return node;
  // The words of a translation are analysed for their cards but keep the slot's own color: only the Original shows parts of speech.
  const found = line.an?.[lang];
  const tagged = found && found.text === text && new Map(found.words.map((w) => [w.start, w]));
  let offset = 0;
  for (const token of DualSub.tokens(text, lang)) {
    token.start = offset;
    token.end = offset += token.text.length;
    if (!token.word) {
      node.append(token.text);
      continue;
    }
    const analysis = tagged && tagged.get(token.start);
    const known = analysis && analysis.end === token.end;
    if (known) token.pos = analysis.pos;
    const word = el('span', 'dualsub-word dualsub-trword', token.text);
    word.onmouseenter = () => lookup('define', token.text, slotCtx(lang));
    word.onclick = (event) => {
      event.stopPropagation();
      openCard(word, { text: token.text, word: true, pos: token.pos || 'other', start: token.start, end: token.end }, line, slotCtx(lang));
    };
    node.append(word);
  }
  return node;
}

// ---- The source title of this video: the video's own title, or the one the learner typed (kept per video id) ----
// It is what a saved word carries as its source (Android's ManualVideoTitles and retitleVideo); the page's own title never changes.
let customTitles = {};
let titleBox = null;
const pageTitle = () => DualSub.sourceTitleFromPage(document.title);
const effectiveTitle = () => (state.videoId && customTitles[state.videoId]) || pageTitle();

function refreshTitle() {
  if (!titleBox) return;
  const { input, save, reset } = titleBox;
  if (document.activeElement !== input) input.value = effectiveTitle(); // never overwrites what is being typed
  save.hidden = input.value.trim() === effectiveTitle();
  reset.hidden = !(state.videoId && customTitles[state.videoId]);
}

function titleControls() {
  if (titleBox) return titleBox.node;
  const input = el('input', 'dualsub-source-input');
  input.type = 'text';
  input.maxLength = 200;
  input.placeholder = 'Source title';
  input.title = 'The title saved words keep as their source (Enter saves, Esc undoes)';
  input.setAttribute('aria-label', 'Source title of this video');
  const save = el('button', 'dualsub-source-btn', '✓');
  save.title = 'Save this source title (also for the words already saved from this video)';
  const reset = el('button', 'dualsub-source-btn', '↺');
  reset.title = "Back to the video's own title";
  const commit = async () => {
    const clean = await DualSub.setVideoTitle(state.videoId, input.value);
    if (clean) customTitles = { ...customTitles, [state.videoId]: clean };
    input.blur();
    refreshTitle();
  };
  save.onclick = commit;
  reset.onclick = async () => {
    await DualSub.resetVideoTitle(state.videoId, pageTitle());
    const { [state.videoId]: _gone, ...rest } = customTitles;
    customTitles = rest;
    input.blur();
    refreshTitle();
  };
  input.oninput = refreshTitle;
  // YouTube's shortcuts (space, k, f, arrows…) listen on the page: keys typed here stay here.
  for (const type of ['keydown', 'keyup', 'keypress']) input.addEventListener(type, (event) => event.stopPropagation());
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') commit();
    else if (event.key === 'Escape') {
      input.value = effectiveTitle();
      input.blur();
      refreshTitle();
    }
  });
  const node = el('div', 'dualsub-source-edit');
  node.dir = 'ltr';
  node.append(input, save, reset);
  titleBox = { node, input, save, reset };
  refreshTitle();
  return node;
}
chrome.storage.local.get('videoTitles', (v) => {
  customTitles = v.videoTitles || {};
  refreshTitle();
});

// One card per sentence with its play button.
function panelList() {
  const list = el('ol', 'dualsub-list');
  state.rows = state.lines.map((line, i) => {
    const row = el('li', 'dualsub-row');
    const play = el('button', 'dualsub-play', '▶');
    play.title = `Play from ${clock(line.start)}`;
    play.setAttribute('aria-label', play.title);
    play.onclick = (event) => {
      event.stopPropagation();
      replayOrPause(i);
    };
    const body = el('div', 'dualsub-text');
    body.append(...slotsOf(line, 'panel'));
    const keep = el('button', 'dualsub-keep', '☆');
    keep.title = 'Save this sentence';
    keep.setAttribute('aria-label', keep.title);
    keep.onclick = (event) => {
      event.stopPropagation();
      openCard(keep, { text: line.text.trim(), word: true, pos: 'other', start: 0, end: line.text.length }, line, origCtx());
    };
    row.append(play, body, keep);
    line.row = row; // kept on the line, so a translation for a line the AI has since replaced finds no row
    list.appendChild(row);
    return row;
  });
  return list;
}

// The panel as on Android: a header with the languages, a status line, the languages and appearance settings and the guide,
// then one card per sentence with its play button.
function renderPanel() {
  if (!panel) return;
  // A redraw (a new analysis, a translation) must not take the keyboard from the source title being typed: moving the field would blur it.
  if (titleBox && document.activeElement === titleBox.input && panel.contains(titleBox.input)) {
    panel.querySelector('.dualsub-title').textContent = panelTitle();
    panel.querySelector('.dualsub-list').replaceWith(panelList());
    if (state.status && state.lines.length) status(state.status.text, state.status.link);
    return;
  }
  const head = el('div', 'dualsub-head');
  const text = el('div', 'dualsub-head-text');
  text.append(
    el('div', 'dualsub-title', panelTitle()),
    el('div', 'dualsub-status', state.lines.length ? `${state.lines.length} lines` : 'Waiting for captions…'),
    titleControls(),
  );
  const settingsButton = el('button', 'dualsub-icon', '⚙');
  settingsButton.title = 'Languages and appearance';
  settingsButton.onclick = () => ask({ type: 'openSettings', page: 'languages' });
  const guide = el('button', 'dualsub-icon', '?');
  guide.title = 'Guide: how to use TripleSub Replay and AI translation';
  guide.onclick = () => ask({ type: 'openGuide' });
  const logo = document.createElement('img');
  logo.className = 'dualsub-logo';
  logo.src = chrome.runtime.getURL('icons/icon32.png');
  logo.alt = 'TripleSub Replay';
  head.append(logo, text, settingsButton, guide);

  panel.replaceChildren(head, panelList());
  if (state.status && state.lines.length) status(state.status.text, state.status.link);
}

function setTranslation(line, lang, tr) {
  DualSub.setLineTranslation(line, lang, tr);
  scheduleAnalysis(lang);
  if (line.row && line.row.isConnected) {
    // Only the translation slots are drawn again; the original's words stay.
    for (const cell of line.row.querySelectorAll('.dualsub-slot:not(.dualsub-slot-original)')) cell.replaceWith(slotNode(line, cell.dataset.slot, 'panel'));
  }
  state.active = -1; // redraw the overlay with its translation
}

// Starts every translation a slot needs that has not been asked for yet, for the whole video: Google translates every line; with AI
// translation chosen the AI runs at the same time and replaces Google's lines as its requests answer, as the Android app does.
// Captions without punctuation are split into sentences by the AI in the same requests, when the track has word timing
// (docs/specs/2026-11-21-browser-extension-ai-sentence-splitting.md). Subtitle 1 and 2 are each translated from the Original.
async function translateAll() {
  jobs.reset();
  state.requested = new Set();
  state.splitDone = false;
  state.lines.forEach((l) => delete l.ai);
  if (state.status) {
    // A note about an earlier language or a failed try no longer applies.
    state.status = null;
    const line = panel && panel.querySelector('.dualsub-status');
    if (line) line.textContent = `${state.lines.length} lines`;
  }
  await ensureTranslations();
}

async function ensureTranslations() {
  if (!state.lines.length) return;
  const langs = neededNow();
  // Captions already in the language picked (an English browser on an English video, say): no requests.
  if (!langs.length) {
    const shown = DualSub.shownSlots(settings, browserTarget()).filter((id) => id !== 'original');
    if (shown.length) status(`The captions are already in ${DualSub.languageName(state.lang)}`, { label: 'Pick your language', open: 'openSettings', page: 'languages' });
    return;
  }
  const fresh = langs.filter((lang) => !state.requested.has(lang));
  if (!fresh.length) return;
  fresh.forEach((lang) => state.requested.add(lang));
  const pieces = state.pieces;
  const split = translator === 'ai' && pieces && !state.splitDone && DualSub.isUnpunctuated(pieces) && DualSub.captionWords(pieces);
  if (!split) return void (await Promise.all(fresh.map((lang) => translateLanguage(lang, false))));
  // The AI makes the sentences once, translating them into the first language; every other language is then translated from those
  // sentences, so all tracks share the same boundaries and times.
  const [first, ...rest] = fresh;
  await translateLanguage(first, true);
  state.splitDone = true;
  await Promise.all(rest.map((lang) => translateLanguage(lang, false)));
}

async function translateLanguage(lang, split) {
  const job = jobs.start(lang);
  await Promise.all([translateWithGoogle(job, lang), translator === 'ai' && (split ? splitWithAi(job, lang, state.pieces) : translateWithAi(job, lang))]);
  // An answer nobody wanted any more leaves the language free to be asked for again.
  if (job.epoch === jobs.epoch && !jobs.valid(job, neededNow())) state.requested.delete(lang);
}

// A language's name after a status when several languages are being translated.
const langNote = (lang) => (neededNow().length > 1 ? ` (${DualSub.languageName(lang)})` : '');

async function translateWithGoogle(job, lang) {
  const lines = state.lines;
  let offset = 0;
  const batches = DualSub.batches(lines.map((l) => l.text)).map((texts) => ({ texts, from: (offset += texts.length) - texts.length }));
  for (const { texts, from } of playingFirst(batches, lines)) {
    const reply = await ask({ type: 'translate', texts, target: lang, source: state.lang });
    if (!jobs.valid(job, neededNow())) return; // a newer video, track or language took over
    if (reply.error) return status(`Translation failed${langNote(lang)}: ${reply.error}`);
    reply.texts.forEach((tr, i) => lines[from + i].ai?.[lang] || setTranslation(lines[from + i], lang, tr));
  }
}

// Where playback is, or where the address says it starts (?t=1234s, 1h2m3s) while the player has not jumped there yet.
function playingTime() {
  const t = new URLSearchParams(location.search).get('t') || '';
  const [, h = 0, m = 0, sec = 0] = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/) || [];
  const now = video() ? video().currentTime : 0;
  return now >= 1 ? now : h * 3600 + m * 60 + +sec; // the address only counts before playback has moved
}

// Batches ({ from, texts }) reordered to start with the one being played, then the rest of the video, then its
// start: a video opened at minute 20 (a saved word's line) gets its translation there first, as on Android.
function playingFirst(batches, lines) {
  const now = playingTime();
  const first = Math.max(0, batches.findIndex((b) => lines[b.from + b.texts.length - 1].end > now));
  return [...batches.slice(first), ...batches.slice(0, first)];
}

const AI_REST_MS = 30_000;

// Sends an AI [message], resting 30 s while the service stays busy after its quick retries (Android's
// AI_FAILURE_REST_MS), Google's lines showing meanwhile; null when a newer video, track or language took over.
async function askAi(message, job) {
  for (;;) {
    status(`AI translating…${langNote(job.lang)}`);
    const reply = await ask(message);
    if (!jobs.valid(job, neededNow())) return null;
    if (!reply.busy) return reply;
    status(`AI is busy (${reply.error}). Showing Google; trying again in 30 s.`);
    await new Promise((r) => setTimeout(r, AI_REST_MS));
    if (!jobs.valid(job, neededNow())) return null;
  }
}

function aiStopped(reply, count) {
  if (reply.noKey) status(`${count} lines · Google translation (AI has no key yet)`, { label: 'Set up AI', open: 'openSettings', page: 'ai' });
  else status(`AI translation failed: ${reply.error}. Showing Google.`, { label: 'Help', open: 'openGuide' });
}

// The AI splits the track's timed words into sentences and translates them, a chunk at a time from the part being
// played; each chunk's lines replace the ones in its time range.
async function splitWithAi(job, lang, pieces) {
  const words = DualSub.captionWords(pieces);
  const trackEnd = pieces.at(-1).end;
  const chunkEnd = (to) => (to < words.length ? words[to].time : Math.max(trackEnd, words.at(-1).time + 1));
  const chunks = DualSub.wordChunks(words);
  const now = playingTime();
  const first = Math.max(0, chunks.findIndex(([, to]) => chunkEnd(to) > now));
  for (const [from, to] of [...chunks.slice(first), ...chunks.slice(0, first)]) {
    const start = words[from].time;
    const end = chunkEnd(to);
    const context = state.lines.filter((l) => l.end <= start).slice(-3).map((l) => l.text);
    const reply = await askAi({ type: 'aiSegment', source: state.lang || 'en', target: lang, words: words.slice(from, to).map((w) => w.text), context }, job);
    if (!reply) return;
    if (reply.error || reply.noKey) return aiStopped(reply, state.lines.length);
    const fresh = DualSub.segmentLines(reply.sentences, words.slice(from, to), end);
    fresh.forEach((l) => {
      DualSub.setLineTranslation(l, lang, l.tr); // the AI's translation of the new sentence, in the language it was asked for
      delete l.tr;
      l.ai = { [lang]: true };
    });
    state.lines = [...state.lines.filter((l) => !(l.start < end && l.end > start)), ...fresh].sort((a, b) => a.start - b.start);
    renderPanel();
    state.active = -1;
    analyzeLines(state.lang, fresh);
  }
  status(`${state.lines.length} sentences · AI translation`);
}

async function translateWithAi(job, lang) {
  const lines = state.lines;
  const texts = lines.map((l) => l.text);
  const ranges = DualSub.aiBatches(texts);
  // The request with the playing part of the video goes first.
  const now = playingTime();
  const first = Math.max(0, ranges.findIndex(([, to]) => lines[to - 1].end > now));
  for (const [from, to] of [...ranges.slice(first), ...ranges.slice(0, first)]) {
    const context = texts.slice(Math.max(0, from - DualSub.AI_CONTEXT_SENTENCES), from);
    const reply = await askAi({ type: 'aiTranslate', source: state.lang || 'en', target: lang, sentences: texts.slice(from, to), context }, job);
    if (!reply) return;
    if (reply.error || reply.noKey) return aiStopped(reply, lines.length);
    reply.texts.forEach((tr, i) => {
      if (!tr) return; // Google keeps what the AI leaves out
      (lines[from + i].ai ||= {})[lang] = true;
      setTranslation(lines[from + i], lang, tr);
    });
  }
  status(`${lines.length} lines · AI translation`);
}

function closeCard() {
  if (card) card.remove();
  card = null;
  picked = null;
}

// The German sections of the card: the word's form, its job in the sentence, the verb's tables and the grammar points.
function renderGermanHelp(help, grammar, info) {
  const sections = [];
  if (help.formLines.length) {
    const form = el('div', 'dualsub-german-form');
    help.formLines.forEach((line) => form.append(el('div', null, line)));
    info.after(form);
  }
  if (help.role) {
    const role = el('div', 'dualsub-german-role');
    role.append(el('div', 'dualsub-section', help.role.heading), el('div', 'dualsub-german-title', help.role.title));
    help.role.lines.forEach((line) => role.append(el('div', null, line)));
    if (help.role.tentative) role.append(el('div', 'dualsub-note-text', help.role.tentative));
    sections.push(role);
  }
  if (help.conjugation) sections.push(germanConjugation(help.conjugation));
  const points = help.grammar.points;
  const heading = help.grammar.own ? 'Grammar' : points.length ? 'Grammar in this sentence' : 'Grammar';
  const list = el('div', 'dualsub-german-grammar');
  list.append(el('div', 'dualsub-section', heading));
  if (!points.length) list.append(el('div', 'dualsub-note-text', 'No grammar point found in this sentence.'));
  for (const p of points) {
    const item = el('div', 'dualsub-grammar-point');
    const form = el('div', 'dualsub-grammar-form', p.form);
    form.append(el('span', `dualsub-level dualsub-level-${p.level[0]}`, p.level));
    item.append(form, el('div', null, p.text));
    if (p.tentative) item.append(el('div', 'dualsub-note-text', DualSub.germanText('german_why_tentative')));
    list.append(item);
  }
  sections.push(list);
  grammar.replaceChildren(...sections);
}

// The verb's tables, closed at first (they are long); the buttons pick the tense, and the row this sentence uses is marked.
function germanConjugation(model) {
  const box = document.createElement('details');
  box.className = 'dualsub-german-conj';
  const summary = el('summary', null, `${model.heading} (${model.tables.length})`);
  const tabs = el('div', 'dualsub-german-tabs');
  const table = el('div', 'dualsub-german-table');
  const show = (tense) => {
    tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tense === tense)));
    const current = model.tables.find((x) => x.tense === tense);
    table.replaceChildren(
      ...current.rows.map((row, i) => {
        const marked = model.selectedTense === tense && model.selectedRow === i;
        const line = el('div', `dualsub-german-row${marked ? ' dualsub-german-used' : ''}`);
        if (marked) line.title = model.thisForm;
        line.append(el('span', 'dualsub-german-pronoun', row.pronoun), el('span', null, row.forms.join(' / ')));
        line.lang = 'de';
        return line;
      }),
    );
  };
  for (const t of model.tables) {
    const button = el('button', null, t.label);
    button.dataset.tense = t.tense;
    button.onclick = () => show(t.tense);
    tabs.append(button);
  }
  box.append(summary, el('div', null, model.kind));
  if (model.reflexive) box.append(el('div', 'dualsub-note-text', model.reflexive));
  box.append(tabs, table);
  if (model.ersatz) box.append(el('div', 'dualsub-note-text', model.ersatz));
  show(model.first);
  return box;
}

async function openCard(anchor, token, line, ctx = origCtx()) {
  const word = token.text;
  closeCard();
  const v = video();
  if (v) v.pause();
  const current = (card = el('div', 'dualsub-card'));
  const [posLabel, posColor] = DualSub.PARTS_OF_SPEECH[token.pos];
  // The Android card: the word with Pronounce and Close, its part of speech, the meaning, grammar, dictionary, Save.
  const top = el('div', 'dualsub-card-top');
  const title = el('div', 'dualsub-card-word', word);
  title.style.setProperty('--pos', posColor);
  const pronounce = el('button', 'dualsub-icon', '🔊');
  pronounce.title = 'Pronounce';
  pronounce.onclick = () => speak(word, ctx.lang);
  const close = el('button', 'dualsub-icon', '✕');
  close.title = 'Close (Esc)';
  close.onclick = closeCard;
  top.append(title, pronounce, close);
  const info = el('div', 'dualsub-card-info');
  if (token.pos !== 'other') info.append(el('span', 'dualsub-pos-label', posLabel));
  const meaning = el('div', 'dualsub-meaning');
  // A textarea, as the note: YouTube's shortcuts ignore keys typed into form fields, not into contenteditable.
  const translation = el('textarea', 'dualsub-card-tr');
  translation.placeholder = '…'; // never the value, so it cannot end up in a saved meaning
  translation.rows = 1;
  translation.title = 'Click to change the meaning';
  meaning.append(el('span', 'dualsub-meaning-label', `Meaning (${ctx.into})`), translation);
  const notes = el('textarea', 'dualsub-card-notes');
  notes.placeholder = 'Note';
  notes.maxLength = 5000;
  // Typing here never reaches YouTube's keyboard shortcuts.
  for (const field of [translation, notes]) field.addEventListener('keydown', (e) => e.key !== 'Escape' && e.stopPropagation());
  const bare = (text) => text.replace(/[\s\p{P}]/gu, '');
  const wholeLine = bare(word) === bare(line.text);
  const long = DualSub.tokens(word, ctx.lang).filter((t) => t.word).length > 3; // Wiktionary has no sentences
  title.lang = ctx.lang;
  translation.lang = ctx.into;
  // The Android rules: the main meaning is in ctx.into, and every other subtitle language that is on gets its own meaning; the sentence
  // keeps Subtitle 1's translation and each other shown language's, so nothing of Subtitle 2 is lost.
  const shown = neededNow();
  const extras = DualSub.extraMeaningLanguages(ctx.lang, ctx.into, state.lang, shown, DualSub.targetCode);
  const { sentenceTr, sentenceTranslations } = DualSub.savedSentenceTexts(line, target, shown, DualSub.lineTranslation);
  // Further subtitle languages: one meaning block each, filled as the lookups arrive.
  const extraBlocks = extras.map((lang) => {
    const block = el('div', 'dualsub-meaning');
    const text = el('div', 'dualsub-card-tr', '…');
    text.lang = lang;
    block.append(el('span', 'dualsub-meaning-label', `Meaning (${lang})`), text);
    return { lang, block, text };
  });
  const grammar = el('div', 'dualsub-card-grammar');
  const defs = el('div', 'dualsub-card-defs');
  const save = el('button', 'dualsub-save', 'Save to vocabulary');
  const copy = el('button', null, 'Copy');
  copy.onclick = async () => {
    await navigator.clipboard.writeText(word);
    copy.textContent = 'Copied ✓';
  };
  const toAnki = el('button', null, 'Send to Anki');
  const note = el('div', 'dualsub-card-note');
  save.disabled = toAnki.disabled = true;
  const actions = el('div', 'dualsub-card-actions');
  actions.append(copy, toAnki);
  card.append(top, info, meaning, notes, ...extraBlocks.map((x) => x.block), grammar, ...(long ? [] : [el('div', 'dualsub-section', 'Dictionary'), defs]), save, actions, note);
  // In fullscreen only the player's subtree is drawn.
  (document.fullscreenElement || document.body).appendChild(card);

  const box = anchor.getBoundingClientRect();
  card.style.left = `${Math.max(8, Math.min(box.left, innerWidth - card.offsetWidth - 8))}px`;
  // Above the word when it is low on screen, below otherwise; never taller than the room there.
  const above = box.top > innerHeight / 2;
  if (above) card.style.bottom = `${innerHeight - box.top + 8}px`;
  else card.style.top = `${box.bottom + 8}px`;
  card.style.maxHeight = `min(60vh, ${above ? box.top - 16 : innerHeight - box.bottom - 16}px)`;

  const entry = {
    word, pos: token.pos, translation: '', meanings: [], sentence: line.text, sentenceTr,
    lang: ctx.lang, target: ctx.into, videoId: state.videoId, title: effectiveTitle(), time: line.start, end: line.end,
    translated: DualSub.targetCode(ctx.lang) !== DualSub.targetCode(state.lang), meaningTexts: {},
    ...(Object.keys(sentenceTranslations).length && { sentenceTranslations }),
  };
  // English: dictionary form (went → go), IPA, CEFR-J level and the grammar points of this word in its sentence,
  // from the tagged line (Android's word card for English). When the word itself is part of no point, the points of
  // the whole sentence are listed, so the card always says what grammar the sentence uses.
  if (/^en\b/.test(ctx.lang) && token.start != null) {
    grammar.replaceChildren(el('div', 'dualsub-section', 'Grammar'), el('div', 'dualsub-note-text', 'Reading the sentence…'));
    (line.en ? Promise.resolve({ lines: [line.en] }) : ask({ type: 'englishLines', texts: [line.text] })).then((reply) => {
      if (card !== current) return;
      if (!reply.lines) return grammar.replaceChildren(el('div', 'dualsub-section', 'Grammar'), el('div', 'dualsub-note-text', `Grammar is not available: ${reply.error || 'no reply'}`));
      const en = reply.lines[0];
      const help = en.words.find((w) => w.start === token.start && w.end === token.end);
      if (help) {
        Object.assign(entry, { base: help.base, ipa: help.ipa, level: help.level });
        if (help.ipa) info.append(el('span', 'dualsub-ipa', `/${help.ipa}/`));
        if (help.base && help.base !== word.toLowerCase()) info.append(el('span', null, `→ ${help.base}`));
        if (help.level) info.append(el('span', `dualsub-level dualsub-level-${help.level[0]}`, help.level));
      }
      const own = DualSub.grammarForSelection(en.grammar, token.start, token.end);
      const points = own.length ? own : DualSub.grammarForSelection(en.grammar, 0, line.text.length); // each point once
      entry.grammar = own.map(({ form, level, text }) => ({ form, level, text }));
      const heading = own.length ? 'Grammar' : points.length ? 'Grammar in this sentence' : 'Grammar';
      grammar.replaceChildren(
        el('div', 'dualsub-section', heading),
        ...(points.length ? points : [null]).map((p) => {
          if (!p) return el('div', 'dualsub-note-text', 'No grammar point found in this sentence.');
          const item = el('div', 'dualsub-grammar-point');
          const form = el('div', 'dualsub-grammar-form', p.form);
          form.append(el('span', `dualsub-level dualsub-level-${p.level[0]}`, p.level));
          item.append(form, el('div', null, p.text));
          return item;
        }),
      );
    });
  }
  if (learnerBase(ctx.lang) === 'de' && token.start != null) {
    // German: dictionary form, case, tense, the word's role, the verb's tables and the grammar points, all worked out in the browser from
    // the bundled model and word lists (no request leaves for it), as on Android.
    grammar.replaceChildren(el('div', 'dualsub-section', 'Grammar'), el('div', 'dualsub-note-text', 'Reading the sentence…'));
    ask({ type: 'germanWord', text: slotText(line, ctx.lang), start: token.start, end: token.end }).then((help) => {
      if (card !== current) return;
      if (help.error || !help.grammar) return grammar.replaceChildren(el('div', 'dualsub-section', 'Grammar'), el('div', 'dualsub-note-text', `German help is not available: ${help.error || 'no reply'}`));
      renderGermanHelp(help, grammar, info);
      if (help.base && help.base !== word.toLowerCase()) entry.base = help.base;
      entry.grammar = help.grammar.own ? help.grammar.points.map(({ form, level, text }) => ({ form, level, text })) : [];
    });
  }
  let edited = false;
  let saved = false;
  let ready = false; // the lookups are done, so what the person typed decides whether there is a meaning to save
  const changed = () => {
    if (ready) {
      save.disabled = toAnki.disabled = !entry.translation;
      if (entry.translation) note.textContent = '';
    }
    if (saved && entry.translation) {
      save.disabled = false;
      save.textContent = 'Save changes';
    }
  };
  translation.oninput = () => {
    edited = true;
    entry.translation = translation.value.trim();
    changed();
  };
  notes.oninput = () => {
    entry.notes = notes.value.trim();
    changed();
  };
  defs.textContent = 'Looking up…';
  // The translation shows as soon as it arrives; the dictionary is usually much slower. A whole line already has its
  // translation in the panel.
  const known = wholeLine && DualSub.targetCode(ctx.into) === target ? DualSub.lineTranslation(line, DualSub.targetCode(ctx.into)) : '';
  const translated = (known ? Promise.resolve({ texts: [known] }) : lookup('translate', word, ctx)).then((tr) => {
    if (card !== current || edited) return;
    entry.translation = tr.texts ? tr.texts[0] : '';
    translation.value = entry.translation;
    if (!entry.translation) translation.placeholder = `Translation failed: ${tr.error}`;
  });
  const extraLookups = extraBlocks.map(({ lang, text }) =>
    lookup('translate', word, { lang: ctx.lang, into: lang }).then((reply) => {
      if (card !== current) return;
      const real = DualSub.realMeaning(reply);
      if (real) entry.meaningTexts[lang] = real; // only real text is saved, never an error or a placeholder
      text.textContent = real || `Translation failed: ${reply.error || 'no text'}`;
    }),
  );
  const dict = long ? {} : await lookup('define', word, ctx);
  await translated;
  await Promise.all(extraLookups);
  if (card !== current) return;
  defs.replaceChildren();
  entry.meanings = dict.entries ? DualSub.meanings(dict.entries, ctx.lang, htmlText) : [];
  for (const m of entry.meanings) {
    defs.append(el('div', 'dualsub-card-pos', m.pos));
    const list = el('ol');
    m.defs.forEach((d) => list.append(el('li', null, d)));
    defs.append(list);
  }
  if (!entry.meanings.length) defs.textContent = dict.error ? `Dictionary failed: ${dict.error}` : 'No dictionary entry.';
  // A word is saved with its real meaning only: when the translation failed there is nothing to save yet.
  ready = true;
  save.disabled = toAnki.disabled = !entry.translation;
  if (!entry.translation) note.textContent = 'There is no meaning to save: the translation failed. Type one above, or close the card and tap the word again.';

  save.onclick = async () => {
    await DualSub.saveWord(entry);
    saved = true;
    save.disabled = true;
    save.textContent = 'Saved to vocabulary ✓';
    const open = el('a', 'dualsub-card-link', 'Open saved words');
    open.href = '#';
    open.onclick = (e) => {
      e.preventDefault();
      ask({ type: 'openSavedWords' });
    };
    note.replaceChildren(open);
  };
  toAnki.onclick = async () => {
    toAnki.disabled = true;
    note.textContent = 'Sending…';
    const reply = await ask({ type: 'anki', card: entry });
    note.textContent = reply.error ? `Anki: ${reply.error}` : reply.sent ? `Added to Anki (${reply.noteType}, deck ${reply.deck}).` : 'Already in Anki, so it was not added again.';
    toAnki.disabled = !reply.error;
  };
}

document.addEventListener('mousedown', (e) => card && !card.contains(e.target) && !e.target.closest('.dualsub-word') && closeCard(), true);
document.addEventListener('keydown', (e) => e.key === 'Escape' && closeCard(), true);

// A (previous sentence), S (this one again) and D (next sentence); YouTube uses none of these keys. Never while typing,
// with a modifier, or while an input method composes.
document.addEventListener(
  'keydown',
  (e) => {
    const step = { KeyA: -1, KeyS: 0, KeyD: 1 }[e.code];
    if (step === undefined || !learning.shortcuts || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return;
    const field = e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
    const v = video();
    if (field || !v || !state.lines.length || !currentVideoId()) return;
    e.preventDefault();
    e.stopPropagation();
    replay(DualSub.stepLine(state.lines, v.currentTime, step));
  },
  true,
);

function tick() {
  // After the extension is reloaded or updated, this copy stays in open tabs but can no longer reach the extension
  // ("Extension context invalidated"). It removes its panel and subtitles and stops, so the new copy works alone.
  if (!chrome.runtime?.id) {
    clearInterval(ticker);
    for (const node of [panel, overlay, card]) node?.remove();
    panel = overlay = card = null; // the old message listener stays; renderPanel() then does nothing
    document.documentElement.classList.remove('dualsub-on');
    return;
  }
  const id = currentVideoId();
  if (id !== state.videoId) reset(id);
  if (!id) return;
  mount();
  refreshTitle();
  // During an ad the page's video is the ad: no subtitle for its time, and the wait for captions starts after it.
  if (document.querySelector('#movie_player.ad-showing')) {
    if (overlay) overlay.replaceChildren();
    state.active = -1;
    state.since = Date.now();
    return;
  }
  if (!state.lines.length) {
    // The player only downloads captions while CC is on, so press it once.
    const cc = document.querySelector('.ytp-subtitles-button');
    const waited = Date.now() - state.since;
    if (!state.ccTried && cc && waited > 1500) {
      state.ccTried = true;
      if (cc.getAttribute('aria-pressed') === 'false') cc.click();
    } else if (!state.ccRetried && cc && waited > 5000 && cc.getAttribute('aria-pressed') === 'true') {
      // After a page reload YouTube can show CC as on without loading the track (seen 2026-11-23 in Chrome 156):
      // turning it off and on makes the player download it.
      state.ccRetried = true;
      cc.click();
      setTimeout(() => cc.click(), 400);
    }
    if (state.ccTried && waited > 10000) status('No captions found for this video.');
    return;
  }
  document.documentElement.classList.add('dualsub-on');
  const v = video();
  const active = v ? DualSub.activeLine(state.lines, v.currentTime) : -1;
  if (active !== state.active) showLine(active);
  syncPlayButtons(v);
  if (v) highlightSpoken(v.currentTime); // after a redraw too, so the new line's spoken word shows at once
}

// A gear in the corner of the subtitles, for the languages and appearance settings.
function overlayGear() {
  const gear = el('button', 'dualsub-gear', '⚙');
  gear.title = 'Languages and appearance';
  gear.onclick = (event) => {
    event.stopPropagation();
    ask({ type: 'openSettings', page: 'languages' });
  };
  return gear;
}

// ---- The subtitle box over the video: hide and restore, drag, reset ----
const overlayMode = () => (document.fullscreenElement ? 'fullscreen' : 'normal');

function saveOverlay(next) {
  overlaySettings = next;
  applyOverlay();
  chrome.storage.sync.set({ overlay: next });
}

// Shows or hides the box (a small CC button brings it back) and puts it where the person left it in this mode.
function applyOverlay() {
  if (!overlay) return;
  overlay.classList.toggle('dualsub-overlay-hidden', overlaySettings.hidden);
  if (!ccButton) {
    ccButton = el('button', 'dualsub-cc', 'CC');
    ccButton.title = 'Show subtitles';
    ccButton.setAttribute('aria-label', 'Show TripleSub Replay subtitles');
    ccButton.onclick = (event) => {
      event.stopPropagation();
      saveOverlay(DualSub.withOverlayHidden(overlaySettings, false));
    };
  }
  const player = overlay.parentElement;
  if (overlaySettings.hidden && player && !player.contains(ccButton)) player.appendChild(ccButton);
  if (!overlaySettings.hidden) ccButton.remove();
  placeOverlay();
}

function placeOverlay() {
  if (!overlay || !overlay.parentElement || !overlay.firstChild) return;
  const parent = overlay.parentElement;
  const position = overlaySettings.positions[overlayMode()];
  overlay.classList.toggle('dualsub-placed', !!position);
  const spot = position && DualSub.overlayPlacement(position, { w: overlay.offsetWidth, h: overlay.offsetHeight }, { w: parent.clientWidth, h: parent.clientHeight });
  overlay.style.left = spot ? `${spot.left}px` : '';
  overlay.style.top = spot ? `${spot.top}px` : '';
}
document.addEventListener('fullscreenchange', () => setTimeout(placeOverlay, 50)); // the player has its new size a moment later
window.addEventListener('resize', placeOverlay);

// Dragging with the mouse from the box itself; a press on a word, a button or a link is theirs, and a short press is a click.
function enableDrag(box) {
  let justDragged = false;
  box.addEventListener('click', (event) => {
    if (!justDragged) return;
    justDragged = false;
    event.stopImmediatePropagation(); // a click that ends a drag does nothing
    event.preventDefault();
  }, true);
  box.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target.closest('.dualsub-word, button, a')) return;
    const parent = box.parentElement;
    const rect = box.getBoundingClientRect();
    const origin = parent.getBoundingClientRect();
    const start = { x: event.clientX, y: event.clientY, left: rect.left - origin.left, top: rect.top - origin.top };
    let moved = null;
    const move = (e) => {
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!moved && !DualSub.isDrag(dx, dy)) return;
      if (!moved) box.classList.add('dualsub-dragging');
      moved = DualSub.overlayPositionFrom(start.left + dx, start.top + dy, { w: box.offsetWidth, h: box.offsetHeight }, { w: parent.clientWidth, h: parent.clientHeight });
      overlaySettings = DualSub.withOverlayPosition(overlaySettings, overlayMode(), moved);
      placeOverlay();
    };
    const end = () => {
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('pointerup', end, true);
      document.removeEventListener('pointercancel', end, true);
      box.classList.remove('dualsub-dragging');
      if (!moved) return;
      justDragged = true;
      setTimeout(() => (justDragged = false), 0);
      chrome.storage.sync.set({ overlay: overlaySettings }); // saved once, when the box is dropped
    };
    // On the document, not the box: the pointer leaves a small box on the first quick move.
    document.addEventListener('pointermove', move, true);
    document.addEventListener('pointerup', end, true);
    document.addEventListener('pointercancel', end, true);
  });
}

function overlayButton(cls, text, title, action) {
  const button = el('button', `dualsub-gear ${cls}`, text);
  button.title = title;
  button.setAttribute('aria-label', title);
  button.onclick = (event) => {
    event.stopPropagation();
    action();
  };
  return button;
}
const overlayTools = () => [
  overlayButton('dualsub-reset', '⤺', 'Reset subtitle position', () => saveOverlay(DualSub.withOverlayPosition(overlaySettings, overlayMode(), null))),
  overlayButton('dualsub-hide', '✕', 'Hide subtitles (the CC button brings them back)', () => saveOverlay(DualSub.withOverlayHidden(overlaySettings, true))),
  overlayGear(),
];

function showLine(active) {
  const previous = panel && panel.querySelector('.dualsub-active');
  if (previous) previous.classList.remove('dualsub-active');
  state.active = active;
  const line = state.lines[active];
  if (line) prefetchWords(line);
  overlay.replaceChildren(...(line ? [...slotsOf(line), ...overlayTools()] : []));
  placeOverlay();
  const row = state.rows[active];
  if (row) {
    row.classList.add('dualsub-active');
    const list = row.parentElement;
    list.scrollTop = row.offsetTop - list.offsetTop - list.clientHeight / 3; // scroll the list only, not the page
  }
}

// Underlines the word being spoken in the overlay and the active row, on auto-generated captions with word timing
// (Android's spoken-word highlight).
function highlightSpoken(now) {
  for (const box of [overlay, state.rows[state.active]]) {
    if (!box) continue;
    const words = box.querySelectorAll('.dualsub-word[data-t]');
    let spoken = null;
    for (const w of words) if (+w.dataset.t <= now) spoken = w;
    for (const w of words) w.classList.toggle('dualsub-spoken', w === spoken);
  }
}

const ticker = setInterval(tick, 150);
