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


(async () => {
  const { id } = await send('Extensions.loadUnpacked', { path: EXT });
  const video = await open('https://www.youtube.com/watch?v=jNQXAC9IVRw');
  await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false }, video.sessionId);
  check('panel mounts', await waitFor(video, "!!document.querySelector('.dualsub-panel')", 30000));
  const text = 'سلام، این یک test است (Haus) با ۱۲۳ و می‌خواهم؟';
  const track = JSON.stringify({ events: [{ tStartMs: 0, dDurationMs: 4000, segs: [{ utf8: text }] }, { tStartMs: 4000, dDurationMs: 4000, segs: [{ utf8: 'Hello there.' }] }] });
  await video.run(`window.postMessage({ dualsub: 'track', videoId: 'jNQXAC9IVRw', lang: 'fa', text: ${JSON.stringify(track)} }, location.origin)`);
  check('rows', await waitFor(video, "document.querySelectorAll('.dualsub-row').length >= 1"));
  await video.run("document.querySelector('video').currentTime = 0.5; document.querySelector('video').pause()");
  await sleep(1500);
  // word order: in an RTL line the first word is the rightmost
  const pos = `(() => { const slot = document.querySelector('.dualsub-row .dualsub-slot-original'); const w = [...slot.querySelectorAll('.dualsub-word')]; return JSON.stringify({ dir: getComputedStyle(slot).direction, first: w[0].getBoundingClientRect().right, last: w[w.length-1].getBoundingClientRect().left, words: w.map(x => x.textContent), font: getComputedStyle(slot).fontFamily, zwnj: w.some(x => x.textContent.includes('\\u200c')) }); })()`;
  const r = JSON.parse(await video.run(pos));
  check('Persian line is laid out right to left (first word right of last)', r.dir === 'rtl' && r.first > r.last, JSON.stringify(r).slice(0,200));
  check('ZWNJ word stays one word', r.zwnj);
  check('Vazirmatn is the font', /Vazirmatn/.test(r.font));
  // Explicit LTR keeps words left to right, independent of alignment
  await video.run(`chrome.storage ? 0 : 0`);
  const shot = async (name) => { const { data } = await send('Page.captureScreenshot', { format: 'png' }, video.sessionId); fs.writeFileSync(path.join(os.tmpdir(), name), Buffer.from(data, 'base64')); };
  await shot('rtl-auto.png');
  const forced = async (dir) => {
    await video.run(`(() => { for (const s of document.querySelectorAll('.dualsub-slot-original')) s.dir = '${dir}'; })()`);
    return JSON.parse(await video.run(pos));
  };
  const ltr = await forced('ltr');
  check('forcing LTR puts the first word on the left', ltr.dir === 'ltr' && ltr.first < ltr.last);
  const rtl = await forced('rtl');
  check('forcing RTL puts the first word on the right', rtl.dir === 'rtl' && rtl.first > rtl.last);
  await shot('rtl-forced.png');
  console.log('words', r.words.join('|'));
})().catch((e) => console.log('FAIL harness: ' + e.message)).finally(() => {
  console.log(`${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
  chrome.kill(); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {} setTimeout(() => process.exit(0), 500);
});
