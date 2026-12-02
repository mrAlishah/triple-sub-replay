// Run all tests: node --test (from the browser-extension folder)
// The movable subtitle box (visibility, normalized positions per mode) and the separate font sizes of the overlay and the panel.
const assert = require('node:assert');
const fs = require('node:fs');
const { test } = require('node:test');
require('../data/slots.js');
require('../data/overlay.js');
const D = globalThis.DualSub;

test('a new install shows the overlay at its default place', () => {
  assert.deepStrictEqual(D.normalizeOverlay(undefined), { v: 1, hidden: false, positions: { normal: null, fullscreen: null } });
  assert.deepStrictEqual(D.normalizeOverlay({ hidden: 'yes', positions: { normal: { x: 'a', y: 0.5 }, fullscreen: { x: 2, y: -1 } } }).positions, { normal: null, fullscreen: { x: 1, y: 0 } });
});

test('hiding and restoring touches only the visibility, so the position and the subtitles are kept', () => {
  let s = D.withOverlayPosition(D.normalizeOverlay(null), 'normal', { x: 0.3, y: 0.4 });
  s = D.withOverlayHidden(s, true);
  assert.strictEqual(s.hidden, true);
  s = D.withOverlayHidden(s, false);
  assert.deepStrictEqual(s.positions.normal, { x: 0.3, y: 0.4 });
});

test('normal and fullscreen positions are independent, and reset clears both', () => {
  let s = D.withOverlayPosition(D.normalizeOverlay(null), 'normal', { x: 0.2, y: 0.2 });
  s = D.withOverlayPosition(s, 'fullscreen', { x: 0.8, y: 0.9 });
  assert.deepStrictEqual([s.positions.normal, s.positions.fullscreen], [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.9 }]);
  assert.strictEqual(D.withOverlayPosition(s, 'fullscreen', null).positions.fullscreen, null);
  assert.deepStrictEqual(D.withOverlayPosition(s, 'fullscreen', null).positions.normal, { x: 0.2, y: 0.2 });
  assert.deepStrictEqual(D.resetOverlayPositions(s).positions, { normal: null, fullscreen: null });
  assert.strictEqual(D.withOverlayPosition(s, 'sideways', { x: 0, y: 0 }).positions.normal.x, 0.2); // unknown mode ignored
});

test('the box always stays fully inside the video, whatever the size', () => {
  const box = { w: 400, h: 100 };
  const big = { w: 1000, h: 500 };
  assert.deepStrictEqual(D.overlayPlacement({ x: 0.5, y: 0.5 }, box, big), { left: 300, top: 200 });
  assert.deepStrictEqual(D.overlayPlacement({ x: 0, y: 0 }, box, big), { left: 0, top: 0 });
  assert.deepStrictEqual(D.overlayPlacement({ x: 1, y: 1 }, box, big), { left: 600, top: 400 });
  // After the video shrinks (theater mode off, resize, zoom) the same position still fits.
  assert.deepStrictEqual(D.overlayPlacement({ x: 1, y: 1 }, box, { w: 500, h: 300 }), { left: 100, top: 200 });
  assert.deepStrictEqual(D.overlayPlacement({ x: 0.5, y: 0.5 }, { w: 800, h: 100 }, { w: 500, h: 300 }), { left: 0, top: 100 }); // wider than the video
  assert.strictEqual(D.overlayPlacement(null, box, big), null);
});

test('a dropped box becomes a normalized center, clamped, and placement returns the same spot', () => {
  const box = { w: 400, h: 100 };
  const c = { w: 1000, h: 500 };
  const p = D.overlayPositionFrom(300, 200, box, c);
  assert.deepStrictEqual(p, { x: 0.5, y: 0.5 });
  assert.deepStrictEqual(D.overlayPlacement(p, box, c), { left: 300, top: 200 });
  assert.deepStrictEqual(D.overlayPositionFrom(-50, 9999, box, c), { x: 0.2, y: 0.9 }); // dragged outside: held at the edge
});

test('a press is a drag only after it moved a few pixels', () => {
  assert.ok(!D.isDrag(2, 2) && !D.isDrag(0, 4) && D.isDrag(5, 0) && D.isDrag(4, 4));
});

test('the overlay and the transcript panel have separate sizes, and old settings keep their one size for both', () => {
  const old = D.normalizeSlots({ slots: { original: { size: 1.2 }, second: { size: 0.8 } } }); // saved before the panel had its own
  assert.deepStrictEqual([old.slots.original.size, old.slots.original.panelSize, old.slots.second.size, old.slots.second.panelSize], [1.2, 1.2, 0.8, 0.8]);
  assert.strictEqual(D.normalizeSlots(null).slots.third.panelSize, 1);
  let s = D.withSlot(old, 'original', { panelSize: 1.5 });
  assert.deepStrictEqual([s.slots.original.size, s.slots.original.panelSize], [1.2, 1.5]); // the panel moved, the overlay did not
  s = D.withSlot(s, 'original', { size: 0.9 });
  assert.deepStrictEqual([s.slots.original.size, s.slots.original.panelSize], [0.9, 1.5]);
  assert.strictEqual(D.withSlot(s, 'original', { panelSize: 9 }).slots.original.panelSize, D.SLOT_SIZE_MAX);
  assert.strictEqual(D.slotAppearance(s.slots.original, 'overlay').scale, 0.9);
  assert.strictEqual(D.slotAppearance(s.slots.original, 'panel').scale, 1.5);
  assert.strictEqual(D.slotAppearance(s.slots.original).scale, 0.9); // fullscreen uses the overlay's
  // Sizes never change what is translated.
  const needs = (x) => D.neededTargets(x, 'en', 'fa', (c) => c);
  assert.deepStrictEqual(needs(s), needs(D.withSlot(s, 'second', { panelSize: 0.7, size: 1.6 })));
});

test('the page wires hide, CC restore, drag and reset without reloading or translating', () => {
  const js = fs.readFileSync(`${__dirname}/../ui/content.js`, 'utf8');
  assert.match(js, /slotsOf\(line, 'panel'\)/);
  assert.match(js, /change\.overlay/);
  // Overlay changes return before any translation is asked for.
  const handler = js.slice(js.indexOf('chrome.storage.onChanged'), js.indexOf('const currentVideoId'));
  assert.ok(handler.indexOf('change.overlay') < handler.indexOf('ensureTranslations'));
  assert.ok(!/translateAll|ensureTranslations/.test(js.slice(js.indexOf('function saveOverlay'), js.indexOf('function placeOverlay'))));
  assert.match(js, /closest\('\.dualsub-word, button, a'\)/);
});
