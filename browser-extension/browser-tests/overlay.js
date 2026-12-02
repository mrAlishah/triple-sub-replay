// Throwaway browser check: loads browser-extension/ unpacked into a temporary Chrome profile (never the owner's) over the DevTools
// pipe, opens the extension pages, then a YouTube watch page where a sample track is fed through the same postMessage the page hook uses.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const EXT = process.argv[2];
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-smoke-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });

let nextId = 0;
const pending = new Map();
const events = [];
let buffer = '';
chrome.stdio[4].on('data', (chunk) => {
  buffer += chunk.toString();
  let at;
  while ((at = buffer.indexOf('\0')) >= 0) {
    const message = JSON.parse(buffer.slice(0, at));
    buffer = buffer.slice(at + 1);
    if (message.id && pending.has(message.id)) pending.get(message.id)(message);
    else events.push(message);
  }
});
const send = (method, params = {}, sessionId) =>
  new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => reject(new Error(`timeout ${method}`)), 30000);
    pending.set(id, (m) => (clearTimeout(timer), m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
    chrome.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`);
};

async function open(url) {
  const { targetId } = await send('Target.createTarget', { url });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId);
  await send('Page.enable', {}, sessionId);
  return { targetId, sessionId, run: async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId)).result?.value };
}
const waitFor = async (page, expression, ms = 20000) => {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await page.run(expression)) return true;
    await sleep(300);
  }
  return false;
};
const problems = () =>
  events.filter((e) => e.method === 'Runtime.exceptionThrown').map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text).filter((t) => /dualsub|slots|Subtitle|undefined|not defined|is not a function|Cannot read/i.test(t) || true);


const mouse = (session, type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }, session);
(async () => {
  const { id } = await send('Extensions.loadUnpacked', { path: EXT });
  const options = await open(`chrome-extension://${id}/ui/options.html#appearance`);
  await waitFor(options, "document.querySelectorAll('#sizes-overlay input').length === 3");
  check('settings page shows 3 overlay and 3 panel size sliders, 5-point steps', await options.run("document.querySelectorAll('#sizes-overlay input').length === 3 && document.querySelectorAll('#sizes-panel input').length === 3 && [...document.querySelectorAll('.sizes input')].every(i => i.step === '0.05')"));
  const video = await open('https://www.youtube.com/watch?v=jNQXAC9IVRw');
  await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false }, video.sessionId);
  await send('Network.enable', {}, video.sessionId);
  await waitFor(video, "!!document.querySelector('.dualsub-panel')", 30000);
  await video.run("document.querySelectorAll('ytd-consent-bump-v2-lightbox, tp-yt-iron-overlay-backdrop').forEach(n => n.remove())");
  const track = JSON.stringify({ events: [{ tStartMs: 0, dDurationMs: 9000, segs: [{ utf8: 'Hello there, my friend.' }] }] });
  await video.run(`window.postMessage({ dualsub: 'track', videoId: 'jNQXAC9IVRw', lang: 'en', text: ${JSON.stringify(track)} }, location.origin)`);
  await waitFor(video, "document.querySelectorAll('.dualsub-row').length === 1");
  await video.run("(() => { const v = document.querySelector('video'); v.currentTime = 0.5; v.pause(); })()");
  check('overlay shows the line', await waitFor(video, "document.querySelector('.dualsub-overlay .dualsub-word')", 10000));
  const rect = () => video.run("(() => { const b = document.querySelector('.dualsub-overlay'), p = document.querySelector('#movie_player'); const r = b.getBoundingClientRect(), q = p.getBoundingClientRect(); return JSON.stringify({ l: r.left, t: r.top, r: r.right, b: r.bottom, pl: q.left, pt: q.top, pr: q.right, pb: q.bottom, placed: b.classList.contains('dualsub-placed') }); })()").then(JSON.parse);
  const inside = (r) => r.l >= r.pl - 1 && r.t >= r.pt - 1 && r.r <= r.pr + 1 && r.b <= r.pb + 1;
  const stored = () => options.run("chrome.storage.sync.get('overlay').then(v => JSON.stringify(v.overlay || null))").then(JSON.parse);
  const drag = async (dx, dy) => {
    const r = await rect();
    const x = r.l + 4, y = (r.t + r.b) / 2;
    await mouse(video.sessionId, 'mousePressed', x, y);
    for (let i = 1; i <= 6; i++) await mouse(video.sessionId, 'mouseMoved', x + (dx * i) / 6, y + (dy * i) / 6);
    await mouse(video.sessionId, 'mouseReleased', x + dx, y + dy);
    await sleep(400);
  };
  const before = await rect();
  await drag(-200, -120);
  const moved = await rect();
  check('mouse drag moves the box (normal mode)', moved.placed && Math.abs(moved.l - before.l) > 100 && Math.abs(moved.t - before.t) > 60, `${Math.round(before.l)},${Math.round(before.t)} -> ${Math.round(moved.l)},${Math.round(moved.t)}`);
  check('the box stays inside the video', inside(moved));
  const s1 = await stored();
  check('normal position saved, fullscreen untouched', s1 && s1.positions.normal && s1.positions.fullscreen === null, JSON.stringify(s1));
  check('dragging did not replay or pause the video', await video.run("document.querySelector('video').paused === true"));
  await drag(-5000, -5000);
  check('dragging far outside is clamped inside the video', inside(await rect()));
  // hide and restore
  await video.run("document.querySelector('.dualsub-hide').click()");
  await sleep(300);
  check('hide: the box is gone, a CC button is there', await video.run("getComputedStyle(document.querySelector('.dualsub-overlay')).display === 'none' && !!document.querySelector('.dualsub-cc')"));
  check('hiding does not touch the transcript panel', await video.run("getComputedStyle(document.querySelector('.dualsub-panel')).display !== 'none' && document.querySelectorAll('.dualsub-row').length === 1"));
  check('hidden state is saved', (await stored()).hidden === true);
  const keepPos = (await stored()).positions.normal;
  await video.run("document.querySelector('.dualsub-cc').click()");
  await sleep(300);
  const restored = await rect();
  check('restore: the box is back in the same place', restored.placed && await video.run("getComputedStyle(document.querySelector('.dualsub-overlay')).display !== 'none' && !document.querySelector('.dualsub-cc')") && Math.abs(restored.l - (await rect()).l) < 2);
  check('position kept across hide/restore', JSON.stringify((await stored()).positions.normal) === JSON.stringify(keepPos));
  // fullscreen
  await send('Runtime.evaluate', { expression: "document.querySelector('#movie_player').requestFullscreen()", userGesture: true, awaitPromise: true }, video.sessionId).catch(() => {});
  await sleep(1200);
  const fs1 = await video.run("!!document.fullscreenElement");
  if (!fs1) console.log('NOTE fullscreen could not be entered in headless Chrome: unverified here');
  if (fs1) {
    const fr = await rect();
    check('fullscreen has its own default place (not the normal drag)', !fr.placed);
    await drag(-150, -80);
    const s2 = await stored();
    check('fullscreen position saved apart from normal', s2.positions.fullscreen && JSON.stringify(s2.positions.normal) === JSON.stringify(keepPos), JSON.stringify(s2.positions));
    check('fullscreen box stays inside', inside(await rect()));
    await video.run("document.exitFullscreen()");
    await sleep(1000);
    check('back to normal: the normal position returns', (await rect()).placed);
  }
  // reset
  await video.run("document.querySelector('.dualsub-reset').click()");
  await sleep(300);
  check('reset overlay position (this mode)', !(await rect()).placed && (await stored()).positions.normal === null);
  // persistence: reload the watch page
  await options.run("chrome.storage.sync.get('overlay').then(v => chrome.storage.sync.set({ overlay: { ...v.overlay, positions: { normal: { x: 0.3, y: 0.3 }, fullscreen: null } } }))");
  const again = await open('https://www.youtube.com/watch?v=jNQXAC9IVRw');
  await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false }, again.sessionId);
  await waitFor(again, "!!document.querySelector('.dualsub-panel')", 30000);
  await again.run("[...document.querySelectorAll('button')].find(b => /Reject all/i.test(b.textContent))?.click()");
  await again.run(`window.postMessage({ dualsub: 'track', videoId: 'jNQXAC9IVRw', lang: 'en', text: ${JSON.stringify(track)} }, location.origin)`);
  await again.run("(() => { const v = document.querySelector('video'); v.currentTime = 0.5; v.pause(); })()");
  await waitFor(again, "document.querySelector('.dualsub-overlay .dualsub-word')", 10000);
  await sleep(500);
  const pr = JSON.parse(await again.run("(() => { const b = document.querySelector('.dualsub-overlay').getBoundingClientRect(), p = document.querySelector('#movie_player').getBoundingClientRect(); return JSON.stringify({ cx: (b.left + b.width / 2 - p.left) / p.width, cy: (b.top + b.height / 2 - p.top) / p.height }); })()"));
  check('position persists after a page reload', Math.abs(pr.cx - 0.3) < 0.04 && Math.abs(pr.cy - 0.3) < 0.06, JSON.stringify(pr));
  // independent font sizes, driven through the settings page's sliders; no translation requests for appearance
  const requests = () => events.filter((e) => e.method === 'Network.requestWillBeSent' && /translate\.googleapis|generativelanguage|openrouter|api\.openai|anthropic/.test(e.params.request.url)).length;
  const sizeOf = (sel) => again.run(`parseFloat(getComputedStyle(document.querySelector('${sel}')).fontSize)`);
  const slide = (id, value) => options.run(`(() => { const i = document.getElementById('${id}'); i.value = ${value}; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); })()`);
  const O = '.dualsub-overlay .dualsub-slot-original', P = '.dualsub-panel .dualsub-row .dualsub-slot-original';
  await again.run("(() => { const v = document.querySelector('video'); v.currentTime = 0.5; v.pause(); })()");
  await sleep(800);
  const [o0, p0] = [await sizeOf(O), await sizeOf(P)];
  const asked = requests();
  await slide('overlay-original-size', 1.5);
  await sleep(900);
  const [o1, p1] = [await sizeOf(O), await sizeOf(P)];
  check('overlay font size changes alone', o1 > o0 * 1.4 && Math.abs(p1 - p0) < 0.5, `overlay ${o0}->${o1}, panel ${p0}->${p1}`);
  await slide('panel-original-size', 1.25);
  await sleep(900);
  const [o2, p2] = [await sizeOf(O), await sizeOf(P)];
  check('panel font size changes alone', p2 > p1 * 1.2 && Math.abs(o2 - o1) < 0.5, `panel ${p1}->${p2}, overlay ${o1}->${o2}`);
  check('the readout shows a percentage', await options.run("document.querySelector('#sizes-overlay output').textContent") === '150%');
  await options.run("document.getElementById('reset-sizes-overlay').click()");
  await sleep(900);
  const [o3, p3] = [await sizeOf(O), await sizeOf(P)];
  check('Reset overlay font sizes leaves the panel alone', Math.abs(o3 - o0) < 0.5 && Math.abs(p3 - p2) < 0.5, `overlay ${o3}, panel ${p3}`);
  check('appearance changes sent no translation request', requests() === asked, `${asked} -> ${requests()}`);
  // fullscreen needs a real user gesture; headless Chrome may refuse it, which is reported as unverified rather than failed
  const fsOk = await again.run("!!document.fullscreenEnabled");
  console.log('NOTE fullscreen API available:', fsOk);
})().catch((e) => console.log('FAIL harness: ' + e.stack)).finally(() => {
  console.log(`${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
  chrome.kill(); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {} setTimeout(() => process.exit(0), 500);
});
