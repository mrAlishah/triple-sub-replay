// Run all tests: node --test (from the browser-extension folder)
// The three subtitle slots: settings and their migration, which languages are translated, appearance, Persian fonts and the
// board that drops stale translation answers.
const assert = require('node:assert');
const { test } = require('node:test');
require('../data/languages.js');
require('../data/language-codes.js');
require('../data/slots.js');
require('../data/captions.js');
require('../translation/ai.js');
const D = globalThis.DualSub;
const needed = (settings, source, fallback = 'en') => D.neededTargets(settings, source, fallback, D.targetCode);

test('a new install shows the original and Subtitle 1; Subtitle 2 is off and has no language', () => {
  const s = D.normalizeSlots(null);
  assert.deepStrictEqual(s.order, ['original', 'second', 'third']);
  assert.strictEqual(s.slots.original.visible, true);
  assert.strictEqual(s.slots.second.visible, true);
  assert.strictEqual(s.slots.third.visible, false);
  assert.strictEqual(s.slots.third.lang, '');
  assert.deepStrictEqual(D.shownSlots(s, 'en'), ['original', 'second']);
  assert.strictEqual(s.persianFont, 'vazirmatn');
});

test('an existing user keeps the language they chose: the old target becomes Subtitle 1', () => {
  const s = D.normalizeSlots(null, 'fa');
  assert.strictEqual(s.slots.second.lang, 'fa');
  assert.strictEqual(s.slots.third.visible, false);
  assert.deepStrictEqual(needed(s, 'en'), ['fa']);
  // Their look is the old look: automatic direction and alignment, normal size, original on top.
  for (const id of D.SLOT_IDS) assert.deepStrictEqual([s.slots[id].dir, s.slots[id].align, s.slots[id].size], ['auto', 'auto', 1]);
});

test('a stored slot language wins over the old target, which is only a fallback', () => {
  const stored = D.normalizeSlots({ slots: { second: { lang: 'de' } } }, 'fa');
  assert.strictEqual(stored.slots.second.lang, 'de');
});

test('settings are saved with target mirrored for older readers, and read back unchanged', () => {
  const s = D.withSlot(D.normalizeSlots(null, 'fa'), 'third', { visible: true, lang: 'es' });
  const stored = D.slotsForStorage(s);
  assert.strictEqual(stored.target, 'fa');
  assert.deepStrictEqual(D.normalizeSlots(JSON.parse(JSON.stringify(stored.slots)), stored.target), s);
});

test('wrong or unknown stored values fall back one by one and never break the page', () => {
  const s = D.normalizeSlots({
    slots: { original: { visible: 'yes', dir: 'sideways', align: 7, size: 'big' }, second: { lang: 42, size: 9 }, third: { size: 0.1, visible: true, lang: ' es ' } },
    order: ['third', 'bogus', 'third', 'original'],
    persianFont: 'comic',
  });
  assert.strictEqual(s.slots.original.visible, true);
  assert.strictEqual(s.slots.original.dir, 'auto');
  assert.strictEqual(s.slots.original.align, 'auto');
  assert.strictEqual(s.slots.original.size, 1);
  assert.strictEqual(s.slots.second.lang, '');
  assert.strictEqual(s.slots.second.size, D.SLOT_SIZE_MAX);
  assert.strictEqual(s.slots.third.size, D.SLOT_SIZE_MIN);
  assert.strictEqual(s.slots.third.lang, 'es');
  assert.deepStrictEqual(s.order, ['third', 'original', 'second']); // always all three, each once
  assert.strictEqual(s.persianFont, 'vazirmatn');
  assert.deepStrictEqual(D.normalizeSlots('junk').order, ['original', 'second', 'third']);
});

test('each slot has its own language and visibility, and each language is translated from the original once', () => {
  let s = D.normalizeSlots(null, 'fa');
  s = D.withSlot(s, 'third', { visible: true, lang: 'es' });
  assert.deepStrictEqual(needed(s, 'en'), ['fa', 'es']);
  // Hiding Subtitle 1 stops translating it; Subtitle 2 is unaffected.
  assert.deepStrictEqual(needed(D.withSlot(s, 'second', { visible: false }), 'en'), ['es']);
  // Hiding the original changes nothing about the translations.
  assert.deepStrictEqual(needed(D.withSlot(s, 'original', { visible: false }), 'en'), ['fa', 'es']);
});

test('two slots in one language make one request, and a slot in the caption language makes none', () => {
  let s = D.withSlot(D.normalizeSlots(null, 'fa'), 'third', { visible: true, lang: 'fa' });
  assert.deepStrictEqual(needed(s, 'en'), ['fa']);
  assert.deepStrictEqual(needed(s, 'fa'), []); // the captions are already Persian
  s = D.withSlot(D.normalizeSlots(null, 'de'), 'third', { visible: true, lang: 'es' });
  assert.deepStrictEqual(needed(s, 'de'), ['es']);
  // Chinese scripts are different languages; a caption language written "zh-CN" is Simplified "zh".
  assert.deepStrictEqual(needed(D.withSlot(D.normalizeSlots(null, 'zh'), 'third', { visible: true, lang: 'zh-TW' }), 'en'), ['zh', 'zh-TW']);
  assert.deepStrictEqual(needed(D.normalizeSlots(null, 'zh'), 'zh-CN'), []);
});

test('Subtitle 1 without a language follows the browser; Subtitle 2 without one is not shown', () => {
  const s = D.withSlot(D.normalizeSlots(null), 'third', { visible: true });
  assert.deepStrictEqual(D.shownSlots(s, 'vi'), ['original', 'second']);
  assert.deepStrictEqual(needed(s, 'de', 'vi'), ['vi']);
});

test('the order is the person\'s, hidden slots are skipped, and moves stay inside the three places', () => {
  let s = D.withSlot(D.normalizeSlots(null, 'fa'), 'third', { visible: true, lang: 'es' });
  s = D.movedSlot(s, 'third', -1);
  assert.deepStrictEqual(D.shownSlots(s, 'en'), ['original', 'third', 'second']);
  s = D.movedSlot(s, 'original', 1);
  assert.deepStrictEqual(D.shownSlots(s, 'en'), ['third', 'original', 'second']);
  assert.strictEqual(D.movedSlot(s, 'third', -1), s); // already first
  assert.strictEqual(D.movedSlot(s, 'second', 1), s); // already last
  assert.deepStrictEqual(D.shownSlots(D.withSlot(s, 'original', { visible: false }), 'en'), ['third', 'second']);
});

test('direction, alignment and size are per slot, clamped, and tell the page what to apply', () => {
  let s = D.normalizeSlots(null, 'fa');
  s = D.withSlot(s, 'second', { dir: 'rtl', align: 'right', size: 1.234 });
  assert.deepStrictEqual(D.slotAppearance(s.slots.second), { dir: 'rtl', textAlign: 'right', scale: 1.23 });
  assert.deepStrictEqual(D.slotAppearance(s.slots.original), { dir: 'auto', textAlign: null, scale: 1 }); // untouched: today's look
  assert.strictEqual(D.withSlot(s, 'second', { size: 9 }).slots.second.size, D.SLOT_SIZE_MAX);
  assert.strictEqual(D.withSlot(s, 'second', { size: 0 }).slots.second.size, D.SLOT_SIZE_MIN);
  assert.strictEqual(D.withSlot(s, 'second', { dir: 'diagonal' }).slots.second.dir, 'auto');
  // Appearance never changes what is translated.
  assert.deepStrictEqual(needed(D.withSlot(s, 'second', { dir: 'ltr', align: 'center', size: 1.6 }), 'en'), needed(s, 'en'));
});

test('Persian text gets Vazirmatn by default, Tahoma only as the visitor\'s own copy, and nothing else is touched', () => {
  assert.ok(D.isPersian('fa') && D.isPersian('fa-IR') && D.isPersian('FA'));
  assert.ok(!D.isPersian('en') && !D.isPersian('far') && !D.isPersian('') && !D.isPersian(undefined) && !D.isPersian('ar'));
  assert.match(D.persianFontStack('vazirmatn'), /^"DualSub Vazirmatn"/);
  assert.match(D.persianFontStack(undefined), /^"DualSub Vazirmatn"/);
  assert.match(D.persianFontStack('tahoma'), /^Tahoma, "DualSub Vazirmatn"/); // Vazirmatn behind it when no Tahoma is installed
  assert.match(D.persianFontStack('system'), /^system-ui/);
  assert.ok(!/(^|,)\s*(Arial|Roboto)/.test(D.persianFontStack('vazirmatn')));
});

test('an answer is used only while its job is the current one for a language still wanted', () => {
  const board = D.jobBoard();
  board.reset();
  const fa = board.start('fa');
  assert.ok(board.valid(fa, ['fa', 'es']));
  assert.ok(!board.valid(fa, ['es']), 'the language is no longer shown');
  const again = board.start('fa'); // the same language asked for again
  assert.ok(!board.valid(fa, ['fa']), 'the older job lost');
  assert.ok(board.valid(again, ['fa']));
  const es = board.start('es');
  assert.ok(board.valid(again, ['fa', 'es']) && board.valid(es, ['fa', 'es']), 'languages do not disturb each other');
  board.reset(); // another video, track or translator
  assert.ok(!board.valid(again, ['fa']) && !board.valid(es, ['es']));
  assert.ok(!board.valid(null, ['fa']));
});

test('rapid video and language changes: only the last request of the last video may write', () => {
  const board = D.jobBoard();
  const written = [];
  const answer = (job, wanted, text) => board.valid(job, wanted) && written.push(text);
  board.reset();
  const a1 = board.start('fa');
  const a2 = board.start('es');
  board.reset(); // the video changed before the answers came
  const b1 = board.start('fa');
  answer(a1, ['fa', 'es'], 'old video, fa');
  answer(a2, ['fa', 'es'], 'old video, es');
  answer(b1, ['fa'], 'new video, fa');
  const b2 = board.start('fa'); // the language was picked again at once
  answer(b1, ['fa'], 'superseded, fa');
  answer(b2, ['fa'], 'last, fa');
  assert.deepStrictEqual(written, ['new video, fa', 'last, fa']);
});

test('all translation slots hang off the same lines, so they share sentence boundaries and times', () => {
  const lines = [
    { start: 1, end: 3, text: 'Hello there.' },
    { start: 3, end: 5, text: 'How are you?' },
  ];
  D.setLineTranslation(lines[0], 'fa', 'سلام.');
  D.setLineTranslation(lines[0], 'es', 'Hola.');
  D.setLineTranslation(lines[1], 'es', '¿Cómo estás?');
  assert.strictEqual(D.lineTranslation(lines[0], 'fa'), 'سلام.');
  assert.strictEqual(D.lineTranslation(lines[0], 'es'), 'Hola.');
  assert.strictEqual(D.lineTranslation(lines[1], 'fa'), ''); // not translated yet: nothing, never another language's text
  assert.strictEqual(D.lineTranslation({ start: 0, end: 1, text: 'x' }, 'fa'), '');
  // One timeline: the same line object carries both languages, so its times cannot differ.
  assert.deepStrictEqual([lines[0].start, lines[0].end], [1, 3]);
});

test('AI sentence splitting makes sentences that every language is then translated from', () => {
  const words = ['hello', 'there', 'how', 'are', 'you'].map((text, i) => ({ text, time: i }));
  const lines = D.segmentLines([{ start: 0, text: 'Hello there.', translation: 'سلام.' }, { start: 2, text: 'How are you?', translation: 'حال شما؟' }], words, 5);
  assert.deepStrictEqual(lines.map((l) => [l.start, l.end, l.text]), [[0, 2, 'Hello there.'], [2, 5, 'How are you?']]);
  // The first language arrives with the split (as line.tr, which the page moves under its language); another is added by sentence.
  D.setLineTranslation(lines[0], 'fa', lines[0].tr);
  D.setLineTranslation(lines[0], 'es', 'Hola.');
  assert.strictEqual(D.lineTranslation(lines[0], 'fa'), 'سلام.');
  assert.deepStrictEqual(lines.map((l) => l.text), ['Hello there.', 'How are you?']);
});
