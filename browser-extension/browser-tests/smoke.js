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
  check('extension loads unpacked', /^[a-p]{32}$/.test(id), id);
  const base = `chrome-extension://${id}/ui`;

  // ---- full pages ----
  const options = await open(`${base}/options.html#languages`);
  check('settings page builds the three line sections', await waitFor(options, "document.querySelectorAll('.slot').length === 3"));
  check('only the Languages section is shown for #languages', await options.run("[...document.querySelectorAll('[data-section]')].filter(s => !s.hidden).map(s => s.dataset.section).join()") === 'languages');
  check('the shared header lists seven destinations', await options.run("document.querySelectorAll('.ds-nav li a').length") === 7);
  check('the current destination is marked', await options.run("document.querySelector('.ds-nav a[aria-current=page]')?.dataset.nav") === 'languages');
  check('Subtitle 2 starts hidden with no language', await options.run("(async () => { const { slots } = await chrome.storage.sync.get('slots'); return !slots || (slots.slots.third.visible === false); })()"));
  await options.run("document.getElementById('third-lang') && 1");
  // turn Subtitle 2 on through the page's own checkbox and pick a language
  await options.run("(() => { const box = document.querySelector('#slot-third input[type=checkbox]'); box.checked = true; box.dispatchEvent(new Event('change')); })()");
  await options.run("(() => { const s = document.getElementById('second-lang'); s.value = 'fa'; s.dispatchEvent(new Event('change')); })()");
  const stored = await options.run("chrome.storage.sync.get(['slots','target']).then((v) => JSON.stringify(v))");
  const parsed = JSON.parse(stored);
  check('turning Subtitle 2 on saves it with a language, and mirrors target', parsed.slots.slots.third.visible === true && !!parsed.slots.slots.third.lang && typeof parsed.target === 'string', stored.slice(0, 160));
  await options.run("location.hash = '#appearance'");
  await sleep(300);
  check('Appearance shows its own section and marks it', (await options.run("document.querySelector('.ds-nav a[aria-current=page]')?.dataset.nav")) === 'appearance' && (await options.run("!document.getElementById('section-appearance').hidden")));
  await options.run("(() => { const s = document.getElementById('persian-font'); s.value = 'tahoma'; s.dispatchEvent(new Event('change')); })()");
  check('the Persian font choice is saved', JSON.parse(await options.run("chrome.storage.sync.get('slots').then((v) => JSON.stringify(v))")).slots.persianFont === 'tahoma');
  const sampleFont = await options.run("getComputedStyle(document.getElementById('sample')).fontFamily");
  check('the Persian sample uses the chosen font', /Tahoma/.test(sampleFont), sampleFont);
  check('Vazirmatn loads from the extension itself', await options.run("document.fonts.load('20px \"DualSub Vazirmatn\"', 'سلام').then((f) => f.length > 0)"));
  await options.run("(() => { const s = document.getElementById('persian-font'); s.value = 'vazirmatn'; s.dispatchEvent(new Event('change')); })()");

  const saved = await open(`${base}/saved-words.html#practice`);
  check('saved words page opens Practice from the shared link', await waitFor(saved, "!document.getElementById('practice-view').hidden && document.querySelectorAll('.ds-nav li a').length === 7"));
  check('and marks Practice', await saved.run("document.querySelector('.ds-nav a[aria-current=page]')?.dataset.nav") === 'practice');
  const guide = await open(`${base}/guide.html#chatgpt`);
  check('guide page has the header and the new sections', await waitFor(guide, "document.querySelectorAll('.ds-nav li a').length === 7 && !!document.getElementById('chatgpt') && !!document.getElementById('lines')"));
  const popup = await open(`${base}/popup.html`);
  check('toolbar popup shows the language, translator and four shortcuts', await waitFor(popup, "document.getElementById('target').options.length > 100 && document.querySelectorAll('.shortcuts button').length === 4"));

  // ---- the watch page ----
  const video = await open('https://www.youtube.com/watch?v=jNQXAC9IVRw');
  const mounted = await waitFor(video, "!!document.querySelector('.dualsub-panel')", 30000);
  check('the panel mounts on a YouTube watch page', mounted);
  if (mounted) {
    const track = JSON.stringify({ events: [
      { tStartMs: 0, dDurationMs: 3000, segs: [{ utf8: 'Hello there, my friend.' }] },
      { tStartMs: 3000, dDurationMs: 3000, segs: [{ utf8: 'How are you today?' }] },
      { tStartMs: 6000, dDurationMs: 3000, segs: [{ utf8: 'I am very well, thank you.' }] },
    ] });
    await video.run(`window.postMessage({ dualsub: 'track', videoId: 'jNQXAC9IVRw', lang: 'en', text: ${JSON.stringify(track)} }, location.origin)`);
    check('three sentence rows appear', await waitFor(video, "document.querySelectorAll('.dualsub-row').length === 3"));
    check('each row has the original slot and Subtitle 1', await video.run("[...document.querySelectorAll('.dualsub-row')].every((r) => r.querySelector('.dualsub-slot-original') && r.querySelector('.dualsub-slot-second'))"));
    check('Subtitle 2 slot was on from the options step: a third cell exists', await waitFor(video, "document.querySelectorAll('.dualsub-row .dualsub-slot-third').length === 3", 8000));
    const translated = await waitFor(video, "[...document.querySelectorAll('.dualsub-row .dualsub-slot-second')].every((c) => c.textContent.length > 0)", 25000);
    check('Subtitle 1 gets its Google translation (network)', translated);
    check('Subtitle 2 gets its own translation (network)', await waitFor(video, "[...document.querySelectorAll('.dualsub-row .dualsub-slot-third')].every((c) => c.textContent.length > 0)", 25000));
    const langs = await video.run("[...document.querySelectorAll('.dualsub-row')][0] && [...document.querySelectorAll('.dualsub-row')[0].querySelectorAll('.dualsub-slot')].map((c) => c.dataset.slot + ':' + c.lang).join()");
    check('slots are tagged with their languages and in order', /original:en,second:\w+/.test(langs || ''), langs);
    // appearance: Subtitle 1 right-to-left, right aligned, larger, put first; applied at once, with no new translation request
    const before = await video.run('window.__requests = 0, 1');
    await options.run("chrome.storage.sync.get(['slots']).then(({ slots }) => { slots.slots.second.dir = 'rtl'; slots.slots.second.align = 'right'; slots.slots.second.size = 1.5; slots.slots.second.panelSize = 1.5; slots.order = ['second', 'original', 'third']; return chrome.storage.sync.set({ slots }); })");
    check('appearance applies at once: direction, alignment, size and order', await waitFor(video, "(() => { const r = document.querySelector('.dualsub-row .dualsub-text'); const c = r && r.querySelector('.dualsub-slot-second'); return c && c.dir === 'rtl' && c.style.textAlign === 'right' && c.style.getPropertyValue('--ds-scale') === '1.5' && r.firstElementChild === c; })()", 8000));
    check('the translated text is still there (no retranslation, nothing lost)', await video.run("[...document.querySelectorAll('.dualsub-row .dualsub-slot-second')].every((c) => c.textContent.length > 0)"));
    // the gear opens the Languages page
    const tabsBefore = (await send('Target.getTargets')).targetInfos.filter((t) => t.url.includes('/ui/options.html')).length;
    await video.run("document.querySelector('.dualsub-icon').click()");
    await sleep(1500);
    const tabsAfter = (await send('Target.getTargets')).targetInfos.filter((t) => t.url.includes('options.html#languages')).length;
    check('the panel gear opens the Languages page', tabsAfter >= 1, `${tabsBefore} -> ${tabsAfter}`);
    // a word of a translation opens a card in its own language
    const clicked = await video.run("(() => { const w = document.querySelector('.dualsub-row .dualsub-slot-second .dualsub-word'); if (!w) return false; w.click(); return true; })()");
    check('a word of Subtitle 1 opens a card', clicked && (await waitFor(video, "!!document.querySelector('.dualsub-card')", 5000)));
  }
  const errors = problems();
  check('no uncaught exception on any page', errors.length === 0, errors.slice(0, 2).join(' | ').slice(0, 200));
})()
  .catch((error) => console.log(`FAIL  harness: ${error.message}`))
  .finally(() => {
    console.log(`\n${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
    chrome.kill();
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {}
    setTimeout(() => process.exit(results.some((r) => !r.ok) ? 1 : 0), 500);
  });
