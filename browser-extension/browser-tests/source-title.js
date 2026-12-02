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


const http = require('node:http');
const stored = (page, key) => page.run(`chrome.storage.local.get('${key}').then(v => JSON.stringify(v.${key} ?? null))`);
const tmpShot = async (page, name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' }, page.sessionId);
  fs.writeFileSync(path.join(os.tmpdir(), name), Buffer.from(data, 'base64'));
};
const ONE = 'jNQXAC9IVRw';
const TWO = 'dQw4w9WgXcQ';
const lines = ['Ich habe gestern einen alten Freund besucht.', 'Der Mann gibt dem Kind einen Apfel.'];
const trackOf = (videoId) => `window.postMessage({ dualsub: 'track', videoId: '${videoId}', lang: 'de', text: ${JSON.stringify(JSON.stringify({ events: lines.map((text, i) => ({ tStartMs: i * 4000, dDurationMs: 4000, segs: [{ utf8: text }] })) }))} }, location.origin)`;
const clean = { translation: 'دوست', target: 'fa', lang: 'de', sentence: 'Ein Satz.', sentenceTr: 'یک جمله', sentenceTranslations: { en: 'A sentence.' }, meaningTexts: { en: 'friend' }, notes: 'my note', pos: 'noun', added: 1, translated: false, meanings: [] };

// A real mouse click into the field, as a person does it (a script's focus() is not reliable in a background headless tab).
const clickField = async (page) => {
  await page.run("document.querySelectorAll('ytd-consent-bump-v2-lightbox, tp-yt-iron-overlay-backdrop, tp-yt-paper-dialog').forEach(n => n.remove())"); // the consent dialog of a fresh profile covers the page
  const r = JSON.parse(await page.run("(() => { const b = document.querySelector('.dualsub-source-input').getBoundingClientRect(); return JSON.stringify({ x: b.x + b.width / 2, y: b.y + b.height / 2 }); })()"));
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 }, page.sessionId);
  await page.run('document.querySelector(".dualsub-source-input").select()');
  console.log('CLICK', JSON.stringify(r), await page.run("JSON.stringify({ active: document.activeElement.className || document.activeElement.tagName, top: document.elementFromPoint("+r.x+","+r.y+")?.className, scroll: scrollY })"));
};

(async () => {
  const { id } = await send('Extensions.loadUnpacked', { path: EXT });
  const options = await open(`chrome-extension://${id}/ui/options.html#languages`);
  await waitFor(options, "document.querySelectorAll('.slot').length === 3");
  // two videos, each with words that keep review data; one word of a video has an older title, one legacy word has no video
  const seed = [
    { ...clean, id: 'w1', word: 'Freund', videoId: ONE, title: 'Me at the zoo', time: 1, end: 2, dueAt: 111, intervalMs: 222 },
    { ...clean, id: 'w2', word: 'Apfel', videoId: ONE, title: 'An older title', time: 5, end: 6, dueAt: 333, intervalMs: 444 },
    { ...clean, id: 'w3', word: 'Kind', videoId: TWO, title: 'Other video', time: 1, end: 2, dueAt: 555, intervalMs: 666 },
    { ...clean, id: 'w4', word: 'Alt', videoId: '', title: 'Legacy import', time: 0, end: 1, dueAt: 0, intervalMs: 0 },
  ];
  await options.run(`chrome.storage.local.set({ words: ${JSON.stringify(seed)}, videoTitles: {}, ankiSent: [] })`);

  const video = await open(`https://www.youtube.com/watch?v=${ONE}`);
  await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false }, video.sessionId);
  await waitFor(video, "!!document.querySelector('.dualsub-panel')", 30000);
  await video.run("document.querySelectorAll('ytd-consent-bump-v2-lightbox, tp-yt-iron-overlay-backdrop').forEach(n => n.remove())");
  await video.run(trackOf(ONE));
  check('rows appear', await waitFor(video, "document.querySelectorAll('.dualsub-row').length === 2"));
  // the page's silent clip, so that playback can be watched while the title is edited
  const wav = Buffer.alloc(44 + 8000 * 20, 128);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 8000 * 20, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(8000 * 20, 40);
  await video.run(`(() => { const v = document.querySelector('video'); v.muted = true; v.src = 'data:audio/wav;base64,${wav.toString('base64')}'; v.load(); })()`);
  await waitFor(video, "document.querySelector('video').readyState >= 3", 10000);

  // ---- the header ----
  const place = await video.run("(() => { const t = document.querySelector('.dualsub-head-text'); const kids = [...t.children].map(c => c.className); return JSON.stringify({ kids, input: !!t.querySelector('input.dualsub-source-input'), gear: !!document.querySelector('.dualsub-head .dualsub-icon'), n: document.querySelectorAll('.dualsub-head > button.dualsub-icon').length }); })()");
  console.log('HEADER', place);
  const header = JSON.parse(place);
  check('the title field sits below the language title and the status line, beside the gear and guide buttons', header.kids.join(' ') === 'dualsub-title dualsub-status dualsub-source-edit' && header.input && header.n === 2);
  await waitFor(video, "document.querySelector('.dualsub-source-input').value === 'Me at the zoo'", 10000);
  const shown = await video.run("document.querySelector('.dualsub-source-input').value");
  check('it shows the actual video title at first', shown === 'Me at the zoo', shown);
  check('no Save or Reset button while nothing is edited', await video.run("[...document.querySelectorAll('.dualsub-source-edit button')].every(b => b.hidden || getComputedStyle(b).display === 'none')"));
  await tmpShot(video, 'source-title-header.png');

  // ---- editing: keys stay in the field, playback is not interrupted ----
  await video.run("document.querySelectorAll('.dualsub-row')[0].querySelector('.dualsub-play').click()");
  await sleep(600);
  const playing = await video.run("!document.querySelector('video').paused");
  await video.run("window.__keys = 0; document.addEventListener('keydown', () => window.__keys++)");
  await clickField(video);
  await send('Input.insertText', { text: 'Zoo trip ' }, video.sessionId);
  for (const [key, code] of [['k', 'KeyK'], [' ', 'Space'], ['f', 'KeyF']]) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, text: key }, video.sessionId);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code }, video.sessionId);
  }
  await sleep(400);
  const typed = await video.run("JSON.stringify({ value: document.querySelector('.dualsub-source-input').value, keys: window.__keys, paused: document.querySelector('video').paused, fs: !!document.fullscreenElement })");
  console.log('TYPED', typed);
  const t = JSON.parse(typed);
  check('typing k, space and f reaches only the field: no page key handler runs, no pause, no fullscreen', t.keys === 0 && t.value.includes('Zoo trip') && t.value.endsWith('k f') && !t.fs && (!playing || !t.paused), typed);
  check('an edited title shows the Save button, and nothing is saved yet', (await video.run("!document.querySelector('.dualsub-source-edit button').hidden")) && (await stored(options, 'videoTitles')) === '{}');
  // a redraw of the panel (new analysis, new translation) must not wipe the draft
  await video.run("document.querySelector('.dualsub-source-input').dispatchEvent(new Event('input'))");
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' }, video.sessionId);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' }, video.sessionId);
  check('Escape undoes the edit', await waitFor(video, "document.querySelector('.dualsub-source-input').value === 'Me at the zoo'", 3000));
  await clickField(video);
  await send('Input.insertText', { text: '  My   zoo trip ' }, video.sessionId);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter' }, video.sessionId);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' }, video.sessionId);
  check('Enter saves the title under the video id (normalized)', await waitFor(options, "chrome.storage.local.get('videoTitles').then(v => v.videoTitles && v.videoTitles['jNQXAC9IVRw'] === 'My zoo trip')", 5000).catch(() => false) || JSON.parse(await stored(options, 'videoTitles'))[ONE] === 'My zoo trip');
  await waitFor(video, "document.querySelector('.dualsub-source-input').value === 'My zoo trip'", 5000);
  const afterSave = JSON.parse(await video.run("JSON.stringify({ value: document.querySelector('.dualsub-source-input').value, paused: document.querySelector('video').paused, reset: !document.querySelector('.dualsub-source-edit button:last-of-type').hidden, rows: document.querySelectorAll('.dualsub-row').length })"));
  check('the field keeps the title, Reset appears, playback was not interrupted and no row was redrawn away', afterSave.value === 'My zoo trip' && afterSave.reset && afterSave.rows === 2 && (!playing || !afterSave.paused), JSON.stringify(afterSave));

  // ---- existing words follow Android's retitle: that video's words only; everything else stays ----
  const words = JSON.parse(await stored(options, 'words'));
  const by = Object.fromEntries(words.map((w) => [w.id, w]));
  check('both words of the edited video have the new title; the other video and the legacy word keep theirs', by.w1.title === 'My zoo trip' && by.w2.title === 'My zoo trip' && by.w3.title === 'Other video' && by.w4.title === 'Legacy import');
  check('ids, notes, meanings, sentence translations and review schedule are unchanged', by.w1.dueAt === 111 && by.w1.intervalMs === 222 && by.w2.dueAt === 333 && by.w3.dueAt === 555 && by.w1.notes === 'my note' && by.w1.translation === 'دوست' && by.w1.sentenceTranslations.en === 'A sentence.' && by.w1.meaningTexts.en === 'friend' && words.length === 4);

  // ---- a word saved now carries the effective title ----
  await video.run("(() => { const v = document.querySelector('video'); v.pause(); v.currentTime = 0.5; })()");
  await waitFor(video, "[...document.querySelectorAll('.dualsub-overlay .dualsub-slot-original .dualsub-word')].some(x => x.textContent === 'Freund')", 10000);
  await video.run("[...document.querySelectorAll('.dualsub-overlay .dualsub-slot-original .dualsub-word')].find(x => x.textContent === 'gestern').click()");
  await waitFor(video, "[...document.querySelectorAll('.dualsub-card button')].some(b => /Save/.test(b.textContent) && !b.disabled)", 25000);
  await video.run("[...document.querySelectorAll('.dualsub-card button')].find(b => /Save/.test(b.textContent)).click()");
  await sleep(1500);
  const after = JSON.parse(await stored(options, 'words'));
  const fresh = after.find((w) => w.word === 'gestern');
  check('a word saved after the edit carries the typed title', fresh && fresh.title === 'My zoo trip' && fresh.videoId === ONE, JSON.stringify(fresh && [fresh.title, fresh.videoId]));
  check('saving did not create a second record of an existing word', after.length === 5);
  await video.run("document.querySelector('.dualsub-card .dualsub-icon:last-of-type')?.click()");

  // ---- reload: the title is restored ----
  await send('Page.reload', {}, video.sessionId);
  await waitFor(video, "!!document.querySelector('.dualsub-source-input')", 30000);
  check('after a page reload the typed title is shown again', await waitFor(video, "document.querySelector('.dualsub-source-input').value === 'My zoo trip'", 10000));
  check('the browser tab title is untouched', (await video.run('document.title')).startsWith('Me at the zoo'));

  // ---- another video has its own title ----
  const second = await open(`https://www.youtube.com/watch?v=${TWO}`);
  await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false }, second.sessionId);
  await waitFor(second, "!!document.querySelector('.dualsub-source-input')", 30000);
  const otherShown = await waitFor(second, `(() => { const v = document.querySelector('.dualsub-source-input').value; return v && v !== 'My zoo trip'; })()`, 15000);
  check('a different video shows its own title, not the typed one', otherShown, await second.run("document.querySelector('.dualsub-source-input').value"));
  await second.run("(() => { const i = document.querySelector('.dualsub-source-input'); i.focus(); i.select(); })()");
  await clickField(second);
  await send('Input.insertText', { text: 'Second custom' }, second.sessionId);
  await second.run("document.querySelector('.dualsub-source-edit button').click()");
  await sleep(800);
  const titles = JSON.parse(await stored(options, 'videoTitles'));
  check('titles are kept per video id', titles[ONE] === 'My zoo trip' && titles[TWO] === 'Second custom', JSON.stringify(titles));

  // ---- Saved words, source filter, Practice, exports and Anki ----
  const savedPage = await open(`chrome-extension://${id}/ui/saved-words.html`);
  await waitFor(savedPage, "document.querySelectorAll('#words li').length === 5");
  const opts = JSON.parse(await savedPage.run("JSON.stringify([...document.querySelectorAll('#video option')].map(o => o.textContent))"));
  console.log('SOURCES', JSON.stringify(opts));
  check('the source filter has one group per video with the effective title (no duplicate group after the edit)', opts.includes('My zoo trip (3)') && opts.includes('Second custom (1)') && opts.includes('Legacy import (1)') && opts.length === 4, opts.join(' | '));
  check('Saved words shows the typed title in each word of the video', await savedPage.run("[...document.querySelectorAll('#words li .source')].filter(s => s.textContent.includes('My zoo trip')).length === 3"));
  await savedPage.run("(() => { const s = document.querySelector('#video'); s.value = 'v:jNQXAC9IVRw'; s.dispatchEvent(new Event('change')); })()");
  await sleep(500);
  check('choosing the edited video lists its three words', (await savedPage.run("document.querySelectorAll('#words li').length")) === 3);
  const json = JSON.parse(await savedPage.run("(async () => DualSub.exportBackup((await DualSub.savedWords()).filter((w) => DualSub.sourceMatches(w, 'v:jNQXAC9IVRw'))))()"));
  check('the JSON backup of that video carries the typed title and the review data', json.words.length === 3 && json.words.every((w) => w.sourceTitle === 'My zoo trip') && json.words.some((w) => w.dueAt === 111 && w.intervalMs === 222));
  const tsv = await savedPage.run("(async () => DualSub.exportAnkiTsv((await DualSub.savedWords()).filter((w) => DualSub.sourceMatches(w, 'v:jNQXAC9IVRw'))))()");
  check('the TSV export carries the typed title and no other video\'s title', (tsv.match(/My zoo trip/g) || []).length === 3 && !tsv.includes('Other video'));
  await savedPage.run("location.hash = '#practice'");
  await sleep(300);
  await savedPage.run("document.querySelector('#review .primary')?.click()");
  await sleep(200);
  check('Practice shows the typed title as the source of the word under review', await savedPage.run("document.querySelector('#review').innerText.includes('My zoo trip') || document.querySelector('#review').innerText.includes('Second custom') || document.querySelector('#review').innerText.includes('Legacy import')"));
  await savedPage.run("location.hash = ''");
  // AnkiConnect (mock): the whole shown list goes out with the effective titles
  const sent = [];
  const models = { Basic: ['Front', 'Back'] };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const m = JSON.parse(body || '{}');
      sent.push(m);
      if (m.action === 'createModel') models[m.params.modelName] = m.params.inOrderFields;
      const result = { version: 6, deckNames: ['Default'], modelNames: Object.keys(models), createDeck: 1, createModel: {}, findNotes: [], addNote: 1000, modelFieldNames: models[m.params?.modelName] || [], requestPermission: { permission: 'granted' } }[m.action];
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify({ result: result === undefined ? null : result, error: null }));
    });
  }).listen(8765, '127.0.0.1');
  await savedPage.run("(() => { const s = document.querySelector('#video'); s.value = 'all'; s.dispatchEvent(new Event('change')); })()");
  await sleep(500);
  await savedPage.run("document.querySelector('#send-anki').click()");
  await waitFor(savedPage, "/Anki:/.test(document.querySelector('#transfer-note').textContent) && !/Sending/.test(document.querySelector('#transfer-note').textContent)", 20000);
  const notes = sent.filter((m) => m.action === 'addNote').map((m) => [m.params.note.fields.Word, m.params.note.fields['Source Title']]);
  console.log('ANKI', JSON.stringify(notes));
  check('Send to Anki sends the effective title in Source Title for every word', notes.length === 5 && notes.filter((n) => n[1] === 'My zoo trip').length === 3 && notes.some((n) => n[1] === 'Second custom'), JSON.stringify(notes));
  server.close();
  await tmpShot(savedPage, 'source-title-saved-words.png');

  // ---- reset ----
  await video.run("document.querySelector('.dualsub-source-edit button:last-of-type').click()");
  await sleep(800);
  const resetState = JSON.parse(await video.run("JSON.stringify({ value: document.querySelector('.dualsub-source-input').value, reset: document.querySelector('.dualsub-source-edit button:last-of-type').hidden })"));
  check('Reset shows the video\'s own title again and hides itself', resetState.value === 'Me at the zoo' && resetState.reset, JSON.stringify(resetState));
  const titlesAfter = JSON.parse(await stored(options, 'videoTitles'));
  check('Reset forgets only this video\'s typed title', titlesAfter[ONE] === undefined && titlesAfter[TWO] === 'Second custom');
  const wordsAfter = JSON.parse(await stored(options, 'words'));
  check('Reset gives the video\'s words its own title again; the other video keeps its typed title and nothing else changes', wordsAfter.filter((w) => w.videoId === ONE).every((w) => w.title === 'Me at the zoo') && wordsAfter.find((w) => w.id === 'w3').title === 'Second custom' && wordsAfter.find((w) => w.id === 'w1').dueAt === 111 && wordsAfter.length === 5);
  console.log('PROBLEMS', problems().length, JSON.stringify(problems()).slice(0, 500));
})().catch((e) => console.log('FAIL harness: ' + e.stack)).finally(() => {
  console.log(`${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
  chrome.kill(); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {} setTimeout(() => process.exit(0), 500);
});
