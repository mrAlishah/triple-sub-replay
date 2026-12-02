// The movable subtitle box over the video: whether it is shown and where it sits. Fork-owned; the Android app's draggable subtitle
// overlay is the reference (docs/specs/2026-10-26-fullscreen-free-drag-and-rotation.md). No DOM here, so Node can test it.
// A position is the box's CENTER as fractions (0..1) of the video container, so it survives resizing, theater mode and browser zoom.
// Normal and fullscreen positions are kept apart: the video is a different size and shape in each.

const OVERLAY_MODES = ['normal', 'fullscreen'];

const fraction = (value) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null);

function normalizePosition(value) {
  const x = fraction(value && value.x);
  const y = fraction(value && value.y);
  return x === null || y === null ? null : { x, y };
}

// [stored] made safe: shown unless hidden, and a position per mode or null (the default place, bottom centre).
function normalizeOverlay(stored) {
  const input = stored && typeof stored === 'object' ? stored : {};
  const given = input.positions && typeof input.positions === 'object' ? input.positions : {};
  return { v: 1, hidden: input.hidden === true, positions: { normal: normalizePosition(given.normal), fullscreen: normalizePosition(given.fullscreen) } };
}

const withOverlayHidden = (settings, hidden) => normalizeOverlay({ ...settings, hidden });
const withOverlayPosition = (settings, mode, position) =>
  normalizeOverlay({ ...settings, positions: { ...settings.positions, [mode]: OVERLAY_MODES.includes(mode) ? position : settings.positions[mode] } });
const resetOverlayPositions = (settings) => normalizeOverlay({ ...settings, positions: {} });

// The pixel top-left of a box of [box] size at normalized [position] inside [container]: always fully inside it. A box larger than the
// container sits at its top-left corner. Null when there is no stored position.
function overlayPlacement(position, box, container) {
  if (!position) return null;
  const left = position.x * container.w - box.w / 2;
  const top = position.y * container.h - box.h / 2;
  return { left: Math.round(Math.max(0, Math.min(left, container.w - box.w))), top: Math.round(Math.max(0, Math.min(top, container.h - box.h))) };
}

// The normalized center for a box dropped with its top-left at [left],[top] (pixels), kept fully inside [container].
function overlayPositionFrom(left, top, box, container) {
  const clampedLeft = Math.max(0, Math.min(left, Math.max(0, container.w - box.w)));
  const clampedTop = Math.max(0, Math.min(top, Math.max(0, container.h - box.h)));
  return { x: container.w ? (clampedLeft + box.w / 2) / container.w : 0.5, y: container.h ? (clampedTop + box.h / 2) / container.h : 0.5 };
}

// A press is a drag only after the pointer moved this far, so a click on a word or on the box still works.
const DRAG_THRESHOLD_PX = 5;
const isDrag = (dx, dy) => Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX;

globalThis.DualSub = Object.assign(globalThis.DualSub || {}, {
  OVERLAY_MODES,
  normalizeOverlay,
  withOverlayHidden,
  withOverlayPosition,
  resetOverlayPositions,
  overlayPlacement,
  overlayPositionFrom,
  isDrag,
});
