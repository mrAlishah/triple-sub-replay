// The three subtitle slots (Original, Subtitle 1, Subtitle 2): their settings and how old settings become them, which
// languages need translating, how a slot looks, Persian font stacks, and the board that drops stale translation answers.
// Fork-owned. A port of the Android fork's slot model (ui/SubtitleSlotLayout.kt, ui/TripleSubtitles.kt): slots are named by
// role, never by language, and settings are keyed by the slot. No DOM here, so Node can test it.

const SLOT_IDS = ['original', 'second', 'third'];
const SLOT_LABELS = { original: 'Original', second: 'Subtitle 1', third: 'Subtitle 2' };

// The app's per-slot size range.
const SLOT_SIZE_MIN = 0.7;
const SLOT_SIZE_MAX = 1.6;
const SLOT_DIRECTIONS = ['auto', 'ltr', 'rtl'];
const SLOT_ALIGNMENTS = ['auto', 'left', 'center', 'right'];
const PERSIAN_FONTS = ['vazirmatn', 'tahoma', 'system'];

// Subtitle 2 is off and has no language until the person picks one, so a dual-subtitle user sees nothing new.
const slotDefaults = (id) => ({ visible: id !== 'third', ...(id === 'original' ? {} : { lang: '' }), dir: 'auto', align: 'auto', size: 1, panelSize: 1 });

const oneOf = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

// [stored] settings made safe, or the defaults; [legacyTarget] is the language the extension stored before slots existed
// (`target`), which becomes Subtitle 1's language. Unknown, missing or wrong values fall back one by one, so a half-written
// object (or one from a newer version) never breaks the page. The order is always a permutation of the three slots.
function normalizeSlots(stored, legacyTarget = '') {
  const input = stored && typeof stored === 'object' ? stored : {};
  const slots = {};
  for (const id of SLOT_IDS) {
    const base = slotDefaults(id);
    const given = input.slots && typeof input.slots[id] === 'object' && input.slots[id] ? input.slots[id] : {};
    const size = Number(given.size);
    const clampSize = (n) => Math.round(Math.min(SLOT_SIZE_MAX, Math.max(SLOT_SIZE_MIN, n)) * 100) / 100;
    const overlaySize = Number.isFinite(size) ? clampSize(size) : base.size;
    // The transcript panel's size is its own; settings saved before it existed keep the one size they had, so nothing changes.
    const panelSize = given.panelSize === undefined || !Number.isFinite(Number(given.panelSize)) ? overlaySize : clampSize(Number(given.panelSize));
    slots[id] = {
      visible: typeof given.visible === 'boolean' ? given.visible : base.visible,
      ...(id === 'original' ? {} : { lang: typeof given.lang === 'string' ? given.lang.trim() : base.lang }),
      dir: oneOf(given.dir, SLOT_DIRECTIONS, base.dir),
      align: oneOf(given.align, SLOT_ALIGNMENTS, base.align),
      size: overlaySize,
      panelSize,
    };
  }
  if (!slots.second.lang && typeof legacyTarget === 'string') slots.second.lang = legacyTarget.trim();
  const wanted = Array.isArray(input.order) ? input.order.filter((id, i, all) => SLOT_IDS.includes(id) && all.indexOf(id) === i) : [];
  const order = [...wanted, ...SLOT_IDS.filter((id) => !wanted.includes(id))];
  return { v: 1, slots, order, persianFont: oneOf(input.persianFont, PERSIAN_FONTS, 'vazirmatn') };
}

// The language a translation slot shows: its own, Subtitle 1's falling back to [fallback] (the browser's language), Subtitle 2 to
// none. '' means the slot has nothing to show.
const slotLanguage = (settings, id, fallback = '') => (id === 'second' ? settings.slots.second.lang || fallback : id === 'third' ? settings.slots.third.lang : '');

// The slots on screen, top to bottom: visible ones in the person's order; a translation slot without a language is not there.
function shownSlots(settings, fallback = '') {
  return settings.order.filter((id) => settings.slots[id].visible && (id === 'original' || slotLanguage(settings, id, fallback)));
}

// The languages to translate into, each once, as codes: those of the shown translation slots, left out when they are the
// caption language ([sourceLang]) itself. Every language is translated from the Original, never from another slot.
function neededTargets(settings, sourceLang, fallback, targetCode) {
  const own = sourceLang ? targetCode(sourceLang) : '';
  const out = [];
  for (const id of shownSlots(settings, fallback)) {
    if (id === 'original') continue;
    const code = targetCode(slotLanguage(settings, id, fallback));
    if (code && code !== own && !out.includes(code)) out.push(code);
  }
  return out;
}

// What the page applies to a slot's element: `dir` attribute, text-align (null keeps the page's own), font scale.
// [surface] is 'overlay' (over the video and in fullscreen) or 'panel' (the transcript beside it): each has its own size.
const slotAppearance = (slot, surface = 'overlay') => ({ dir: slot.dir, textAlign: slot.align === 'auto' ? null : slot.align, scale: surface === 'panel' ? slot.panelSize : slot.size });

// A new settings object with [slot]'s [change] applied and normalized (never mutates [settings]).
function withSlot(settings, id, change) {
  return normalizeSlots({ ...settings, slots: { ...settings.slots, [id]: { ...settings.slots[id], ...change } } });
}

// A new settings object with [id] one place up or down in the order.
function movedSlot(settings, id, step) {
  const order = [...settings.order];
  const from = order.indexOf(id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= order.length) return settings;
  [order[from], order[to]] = [order[to], order[from]];
  return { ...settings, order };
}

// What goes into storage: the settings, and `target` mirrored from Subtitle 1's language for older readers.
const slotsForStorage = (settings) => ({ slots: settings, target: settings.slots.second.lang });

// ---- Persian typography ----
const isPersian = (lang) => /^fa(-|$)/i.test(String(lang || ''));

// The font-family for Persian text. Vazirmatn is bundled; Tahoma is only the visitor's own installed copy (no file is shipped), with
// Vazirmatn behind it when there is none; System leaves the choice to the browser.
function persianFontStack(setting) {
  if (setting === 'tahoma') return 'Tahoma, "DualSub Vazirmatn", sans-serif';
  if (setting === 'system') return 'system-ui, sans-serif';
  return '"DualSub Vazirmatn", Tahoma, sans-serif';
}

// ---- Stale translation answers ----
// Every translation request belongs to a job. [reset] (a new video, track or translator) ends every job; [start] for a language
// replaces that language's older job; an answer counts only while its job is the current one for a language still [needed].
function jobBoard() {
  let epoch = 0;
  let serial = 0;
  const jobs = new Map();
  return {
    get epoch() {
      return epoch;
    },
    reset() {
      epoch++;
      jobs.clear();
      return epoch;
    },
    start(lang) {
      const job = { epoch, id: ++serial, lang };
      jobs.set(lang, job);
      return job;
    },
    valid(job, needed) {
      return !!job && job.epoch === epoch && jobs.get(job.lang) === job && needed.includes(job.lang);
    },
  };
}

// ---- Translations on a line ----
// A caption line holds its translations by language, so all slots share the line's sentence and times.
const lineTranslation = (line, lang) => (line.trs && line.trs[lang]) || '';
function setLineTranslation(line, lang, text) {
  (line.trs ||= {})[lang] = text;
}

globalThis.DualSub = Object.assign(globalThis.DualSub || {}, {
  SLOT_IDS,
  SLOT_LABELS,
  SLOT_SIZE_MIN,
  SLOT_SIZE_MAX,
  SLOT_DIRECTIONS,
  SLOT_ALIGNMENTS,
  PERSIAN_FONTS,
  normalizeSlots,
  slotLanguage,
  shownSlots,
  neededTargets,
  slotAppearance,
  withSlot,
  movedSlot,
  slotsForStorage,
  isPersian,
  persianFontStack,
  jobBoard,
  lineTranslation,
  setLineTranslation,
});
