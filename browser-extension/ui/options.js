// The full settings page: Settings, Languages (the three subtitle slots), Appearance and AI connection. Fork-owned.
// Every change is saved at once and applies to open YouTube tabs without translating again (the page listens to storage).
const $ = (id) => document.getElementById(id);

const SECTIONS = ['settings', 'languages', 'appearance', 'ai'];
const DIRECTION_LABELS = { auto: 'Auto (follows the text)', ltr: 'Left to right', rtl: 'Right to left' };
const ALIGN_LABELS = { auto: 'Auto', left: 'Left', center: 'Center', right: 'Right' };
const openSlots = new Set(['second']);
let settings = DualSub.normalizeSlots(null);
let overlaySettings = DualSub.normalizeOverlay(null);

const fallbackLanguage = () => DualSub.defaultTarget(chrome.i18n.getUILanguage());
const save = () => chrome.storage.sync.set(DualSub.slotsForStorage(settings));
const saveOverlay = () => chrome.storage.sync.set({ overlay: overlaySettings });
const percent = (size) => `${Math.round(size * 100)}%`;

function option(select, value, label, chosen) {
  const o = new Option(label, value);
  o.selected = value === chosen;
  select.append(o);
}

function field(label, control, wide) {
  const wrap = document.createElement('div');
  if (wide) wrap.className = 'wide';
  const text = document.createElement('label');
  text.textContent = label;
  text.htmlFor = control.id;
  wrap.append(text, control);
  return wrap;
}

function choice(id, labels, value, onChange) {
  const select = document.createElement('select');
  select.id = id;
  for (const [v, label] of Object.entries(labels)) option(select, v, label, value);
  select.onchange = () => onChange(select.value);
  return select;
}

function languageSelect(slotId, slot) {
  const select = document.createElement('select');
  select.id = `${slotId}-lang`;
  if (slotId === 'third') option(select, '', 'None', slot.lang);
  const chosen = slotId === 'second' ? DualSub.targetCode(slot.lang || fallbackLanguage()) : slot.lang;
  for (const [code, name] of DualSub.TRANSLATION_LANGUAGES) option(select, code, name, chosen);
  select.onchange = () => change(slotId, { lang: select.value });
  return select;
}

function change(id, patch) {
  settings = DualSub.withSlot(settings, id, patch);
  save();
  renderSlots();
  renderOverview();
}

function pickedLanguageName(code) {
  return DualSub.TRANSLATION_LANGUAGES.find(([c]) => c === DualSub.targetCode(code))?.[1] || code;
}

function slotSummary(id) {
  const slot = settings.slots[id];
  if (!slot.visible) return 'Hidden';
  if (id === 'original') return 'Shown';
  const lang = DualSub.slotLanguage(settings, id, fallbackLanguage());
  return lang ? pickedLanguageName(lang) : 'Pick a language';
}

function slotCard(id, index) {
  const slot = settings.slots[id];
  const card = document.createElement('details');
  card.className = 'slot';
  card.id = `slot-${id}`;
  card.open = openSlots.has(id);
  card.ontoggle = () => (card.open ? openSlots.add(id) : openSlots.delete(id));
  const title = document.createElement('summary');
  title.append(`${index + 1}. ${DualSub.SLOT_LABELS[id]}`);
  const state = document.createElement('span');
  state.className = 'state';
  state.textContent = slotSummary(id);
  title.append(state);

  const body = document.createElement('div');
  body.className = 'slot-body';
  const shown = document.createElement('label');
  shown.className = 'check wide';
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = slot.visible;
  box.onchange = () => {
    const patch = { visible: box.checked };
    // Turning Subtitle 2 on starts with a language, so something shows: English, or Spanish when Subtitle 1 is English.
    if (id === 'third' && box.checked && !slot.lang) patch.lang = DualSub.slotLanguage(settings, 'second', fallbackLanguage()) === 'en' ? 'es' : 'en';
    change(id, patch);
  };
  shown.append(box, 'Show this line');
  body.append(shown);
  if (id !== 'original') body.append(field('Language', languageSelect(id, slot)));
  body.append(
    field('Text direction', choice(`${id}-dir`, DIRECTION_LABELS, slot.dir, (dir) => change(id, { dir }))),
    field('Alignment', choice(`${id}-align`, ALIGN_LABELS, slot.align, (align) => change(id, { align }))),
  );

  const order = document.createElement('div');
  order.className = 'order wide';
  for (const [label, step] of [['Move up', -1], ['Move down', 1]]) {
    const button = document.createElement('button');
    button.className = 'secondary';
    button.textContent = label;
    button.disabled = index + step < 0 || index + step >= settings.order.length;
    button.onclick = () => {
      settings = DualSub.movedSlot(settings, id, step);
      save();
      renderSlots();
    };
    order.append(button);
  }
  body.append(order);
  card.append(title, body);
  return card;
}

// Font sizes: one slider per slot for each surface ('size' is the video overlay, also used in fullscreen; 'panelSize' the transcript).
function sizeSlider(surface, field, id) {
  const slot = settings.slots[id];
  const input = document.createElement('input');
  input.type = 'range';
  input.id = `${surface}-${id}-size`;
  input.min = DualSub.SLOT_SIZE_MIN;
  input.max = DualSub.SLOT_SIZE_MAX;
  input.step = 0.05;
  input.value = slot[field];
  const readout = document.createElement('output');
  readout.textContent = percent(slot[field]);
  input.oninput = () => (readout.textContent = percent(+input.value)); // the label follows the finger; saving waits for the release
  input.onchange = () => {
    settings = DualSub.withSlot(settings, id, { [field]: +input.value });
    save();
    renderSizes();
  };
  const range = document.createElement('div');
  range.className = 'range';
  range.append(input, readout);
  return field_(`${DualSub.SLOT_LABELS[id]}`, range, input.id);
}
function field_(label, control, forId) {
  const wrap = document.createElement('div');
  const text = document.createElement('label');
  text.textContent = label;
  text.htmlFor = forId;
  wrap.append(text, control);
  return wrap;
}
function renderSizes() {
  $('sizes-overlay').replaceChildren(...DualSub.SLOT_IDS.map((id) => sizeSlider('overlay', 'size', id)));
  $('sizes-panel').replaceChildren(...DualSub.SLOT_IDS.map((id) => sizeSlider('panel', 'panelSize', id)));
}
function resetSizes(field) {
  for (const id of DualSub.SLOT_IDS) settings = DualSub.withSlot(settings, id, { [field]: 1 });
  save();
  renderSizes();
}
$('reset-sizes-overlay').onclick = () => resetSizes('size');
$('reset-sizes-panel').onclick = () => resetSizes('panelSize');

$('overlay-shown').onchange = () => {
  overlaySettings = DualSub.withOverlayHidden(overlaySettings, !$('overlay-shown').checked);
  saveOverlay();
};
$('reset-position').onclick = () => {
  overlaySettings = DualSub.resetOverlayPositions(overlaySettings);
  saveOverlay();
  $('reset-note').textContent = 'The subtitle box is back at the bottom of the video, in normal mode and in fullscreen.';
};

function renderSlots() {
  $('slots').replaceChildren(...settings.order.map(slotCard));
}

function renderOverview() {
  $('overview').replaceChildren(
    ...settings.order.map((id) => {
      const item = document.createElement('li');
      item.textContent = `${DualSub.SLOT_LABELS[id]}: ${slotSummary(id)}`;
      return item;
    }),
  );
}

function showSection() {
  const wanted = location.hash.replace('#', '');
  const section = SECTIONS.includes(wanted) ? wanted : 'settings';
  for (const node of document.querySelectorAll('[data-section]')) node.hidden = node.dataset.section !== section;
  document.title = `TripleSub Replay · ${$(`h-${section}`).textContent}`;
}

// ---- Settings and Appearance ----
chrome.storage.sync.get({ target: '', translator: 'google', slots: null, overlay: null }, (v) => {
  settings = DualSub.normalizeSlots(v.slots, v.target ? DualSub.targetCode(v.target) : '');
  overlaySettings = DualSub.normalizeOverlay(v.overlay);
  $('overlay-shown').checked = !overlaySettings.hidden;
  renderSizes();
  $('translator').value = v.translator;
  $('persian-font').value = settings.persianFont;
  $('sample').style.fontFamily = DualSub.persianFontStack(settings.persianFont);
  renderSlots();
  renderOverview();
});
$('translator').onchange = () => chrome.storage.sync.set({ translator: $('translator').value });
chrome.storage.sync.get({ blurTranslations: false, shortcuts: true }, (v) => {
  $('blur').checked = v.blurTranslations === true;
  $('shortcuts').checked = v.shortcuts !== false;
});
$('blur').onchange = () => chrome.storage.sync.set({ blurTranslations: $('blur').checked });
$('shortcuts').onchange = () => chrome.storage.sync.set({ shortcuts: $('shortcuts').checked });
$('persian-font').onchange = () => {
  settings = { ...settings, persianFont: $('persian-font').value };
  $('sample').style.fontFamily = DualSub.persianFontStack(settings.persianFont);
  save();
};
$('reset-look').onclick = () => {
  const fresh = DualSub.normalizeSlots(null);
  const slots = {};
  // Languages and visibility stay; only how the lines look and their order go back to the start.
  for (const id of DualSub.SLOT_IDS) slots[id] = { ...fresh.slots[id], visible: settings.slots[id].visible, ...(id === 'original' ? {} : { lang: settings.slots[id].lang }) };
  settings = { ...fresh, slots, persianFont: 'vazirmatn' };
  save();
  $('persian-font').value = settings.persianFont;
  $('sample').style.fontFamily = DualSub.persianFontStack(settings.persianFont);
  renderSlots();
  $('reset-note').textContent = 'Direction, alignment, size, order and the Persian font are back to the start.';
};

// ---- Anki: the deck name (kept in this browser, as the extension's other local data) ----
chrome.storage.local.get({ ankiDeck: '' }, ({ ankiDeck }) => ($('anki-deck').value = ankiDeck));
$('anki-deck').onchange = () => chrome.storage.local.set({ ankiDeck: $('anki-deck').value.trim().slice(0, 100) });

// ---- AI connection: the service, key and model stay in this browser (storage.local, never synced) ----
for (const [id, service] of Object.entries(DualSub.AI_SERVICES)) $('service').append(new Option(service.label, id));
function showService() {
  const service = DualSub.AI_SERVICES[$('service').value];
  $('get-key').href = service.keys;
  $('model').placeholder = service.model;
  $('key-note').textContent = `Your key stays in this browser, unencrypted in the Chrome profile, and is sent only to ${service.label}.`;
}
chrome.storage.local.get({ ai: {} }, ({ ai }) => {
  $('service').value = DualSub.AI_SERVICES[ai.service] ? ai.service : 'gemini';
  $('key').value = ai.key || '';
  $('model').value = ai.model || '';
  showService();
});
// Saved on change (not on each keystroke): every save makes open videos translate again.
const saveAi = () => chrome.storage.local.set({ ai: { service: $('service').value, key: $('key').value.trim(), model: $('model').value.trim() } });
$('service').onchange = () => {
  showService();
  saveAi();
};
$('key').onchange = saveAi;
$('model').onchange = saveAi;

showSection();
window.addEventListener('hashchange', showSection);
