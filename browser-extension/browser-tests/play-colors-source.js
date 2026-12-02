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


const stored = (page, key) => page.run(`chrome.storage.local.get('${key}').then(v => JSON.stringify(v.${key} ?? null))`);
const shotTo = async (page, name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' }, page.sessionId);
  fs.writeFileSync(path.join(os.tmpdir(), name), Buffer.from(data, 'base64'));
};

(async () => {
  const { id } = await send('Extensions.loadUnpacked', { path: EXT });
  const options = await open(`chrome-extension://${id}/ui/options.html#languages`);
  await waitFor(options, "document.querySelectorAll('.slot').length === 3");
  const pick = (sel, value) => options.run(`(() => { const s = document.querySelector('${sel}'); s.value = '${value}'; s.dispatchEvent(new Event('change')); })()`);
  await pick('#second-lang', 'fa');
  await options.run("(() => { const b = document.querySelector('#slot-third input[type=checkbox]'); b.checked = true; b.dispatchEvent(new Event('change')); })()");
  await pick('#third-lang', 'en');

  const video = await open('https://www.youtube.com/watch?v=jNQXAC9IVRw');
  await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false }, video.sessionId);
  await waitFor(video, "!!document.querySelector('.dualsub-panel')", 30000);
  await video.run("document.querySelectorAll('ytd-consent-bump-v2-lightbox, tp-yt-iron-overlay-backdrop').forEach(n => n.remove())");
  const lines = ['Ich habe gestern einen alten Freund besucht.', 'Der Mann, der dort wohnt, gibt dem Kind einen Apfel.', 'Wir müssen morgen früh aufstehen.'];
  const track = JSON.stringify({ events: lines.map((text, i) => ({ tStartMs: i * 4000, dDurationMs: 4000, segs: [{ utf8: text }] })) });
  await video.run(`window.postMessage({ dualsub: 'track', videoId: 'jNQXAC9IVRw', lang: 'de', text: ${JSON.stringify(track)} }, location.origin)`);
  check('three rows appear', await waitFor(video, "document.querySelectorAll('.dualsub-row').length === 3"));
  await video.run("(() => { const v = document.querySelector('video'); v.currentTime = 0.5; v.pause(); })()");
  await waitFor(video, "document.querySelector('.dualsub-overlay .dualsub-slot-original .dualsub-word')");
  await waitFor(video, "document.querySelectorAll('.dualsub-row')[0].querySelectorAll('.dualsub-slot-second, .dualsub-slot-third').length === 2 && [...document.querySelectorAll('.dualsub-row')[0].querySelectorAll('.dualsub-slot-second, .dualsub-slot-third')].every(x => x.textContent.length > 0)", 30000);

  // ---- 1. Play/Pause ----
  check('every row has a dedicated Play button', await video.run("document.querySelectorAll('.dualsub-row > button.dualsub-play').length === 3"));
  check('no row or overlay click handler remains (the row is not a button)', await video.run("document.querySelector('.dualsub-row').onclick === null && document.querySelector('.dualsub-overlay').onclick === null"));
  const state = () => video.run("JSON.stringify({ t: document.querySelector('video').currentTime, paused: document.querySelector('video').paused })");
  const before = JSON.parse(await state());
  await video.run("document.querySelectorAll('.dualsub-row')[2].click()");
  await video.run("document.querySelectorAll('.dualsub-row')[2].querySelector('.dualsub-text').click()");
  await video.run("document.querySelectorAll('.dualsub-row')[2].querySelector('.dualsub-slot-second').click()");
  await video.run("document.querySelector('.dualsub-overlay').click()");
  await video.run("document.querySelector('.dualsub-overlay .dualsub-slot-second').click()");
  await sleep(500);
  const after = JSON.parse(await state());
  check('clicking a row, its text or the overlay does not seek, play or pause', Math.abs(after.t - before.t) < 0.4 && after.paused === before.paused, JSON.stringify([before, after]));
  check('every Play button shows Play while paused', await video.run("[...document.querySelectorAll('.dualsub-play')].every(b => b.textContent === '▶')"));

  // The headless page has no playable video: give the element 20 s of silent audio so that play and pause can really happen.
  const wavBytes = Buffer.alloc(44 + 8000 * 20, 128);
  wavBytes.write('RIFF', 0); wavBytes.writeUInt32LE(36 + 8000 * 20, 4); wavBytes.write('WAVEfmt ', 8); wavBytes.writeUInt32LE(16, 16); wavBytes.writeUInt16LE(1, 20); wavBytes.writeUInt16LE(1, 22);
  wavBytes.writeUInt32LE(8000, 24); wavBytes.writeUInt32LE(8000, 28); wavBytes.writeUInt16LE(1, 32); wavBytes.writeUInt16LE(8, 34); wavBytes.write('data', 36); wavBytes.writeUInt32LE(8000 * 20, 40);
  await video.run(`(() => { const v = document.querySelector('video'); v.muted = true; v.src = 'data:audio/wav;base64,${wavBytes.toString('base64')}'; v.load(); })()`);
  await waitFor(video, "document.querySelector('video').readyState >= 3", 10000);
  await video.run("document.querySelectorAll('.dualsub-row')[1].querySelector('.dualsub-play').click()");
  await sleep(800);
  const played = JSON.parse(await state());
  check('Play on a row seeks to that sentence (4 s)', played.t >= 3.9 && played.t < 6, JSON.stringify(played));
  const canPlay = !played.paused;
  if (canPlay) {
    check('the playing row shows Pause and the other rows Play', await waitFor(video, "(() => { const b = [...document.querySelectorAll('.dualsub-play')].map(x => x.textContent); return b[1] === '⏸' && b[0] === '▶' && b[2] === '▶'; })()", 5000));
    await video.run("document.querySelectorAll('.dualsub-row')[1].querySelector('.dualsub-play').click()");
    await sleep(500);
    check('Pause on the playing row pauses the video', (await state()).includes('"paused":true'));
    check('the icon returns to Play after pausing', await waitFor(video, "document.querySelectorAll('.dualsub-play')[1].textContent === '▶'", 4000));
  } else {
    console.log('NOTE the headless video cannot play here: the Pause icon and pausing were not exercised in the browser');
  }

  // ---- 2. Part-of-speech colors only on the Original ----
  const sameColor = (area, slot) => `(() => { const ws = [...document.querySelectorAll('${area} .dualsub-slot-${slot} .dualsub-word')]; return ws.length > 0 && ws.every(w => getComputedStyle(w).color === getComputedStyle(w.parentElement).color); })()`;
  const posColors = (area) => `new Set([...document.querySelectorAll('${area} .dualsub-slot-original .dualsub-word')].map(w => getComputedStyle(w).color)).size > 2`;
  check('overlay: the Original has part-of-speech colors', await waitFor(video, posColors('.dualsub-overlay'), 25000));
  check('overlay: Subtitle 1 and Subtitle 2 words keep the slot color', (await video.run(sameColor('.dualsub-overlay', 'second'))) && (await video.run(sameColor('.dualsub-overlay', 'third'))));
  check('panel: the Original has part-of-speech colors', await video.run(posColors('.dualsub-row')));
  check('panel: Subtitle 1 and Subtitle 2 words keep the slot color', (await video.run(sameColor('.dualsub-row', 'second'))) && (await video.run(sameColor('.dualsub-row', 'third'))));
  const themeColors = JSON.parse(await video.run("JSON.stringify({ tr: getComputedStyle(document.querySelector('.dualsub-overlay .dualsub-slot-second')).color, panel: getComputedStyle(document.querySelector('.dualsub-row .dualsub-slot-second')).color })"));
  check('the translation slots use the extension theme colors, not a hard-coded white', themeColors.tr !== 'rgb(255, 255, 255)' && themeColors.panel !== 'rgb(255, 255, 255)', JSON.stringify(themeColors));
  // reorder: Subtitle 2 first, the Original last: the coloring follows the role
  await options.run("chrome.storage.sync.get('slots').then(v => chrome.storage.sync.set({ slots: { ...(v.slots || {}), order: ['third', 'second', 'original'] } }))");
  check('after reordering the slots the Original is last', await waitFor(video, "(() => { const ids = [...document.querySelectorAll('.dualsub-row')[0].querySelectorAll('.dualsub-slot')].map(x => x.dataset.slot); return ids[ids.length - 1] === 'original'; })()", 15000));
  check('after reordering the Original keeps its colors and the translations do not get any', (await video.run(posColors('.dualsub-row'))) && (await video.run(sameColor('.dualsub-row', 'second'))) && (await video.run(sameColor('.dualsub-row', 'third'))));
  await shotTo(video, 'refine-reordered.png');
  await options.run("chrome.storage.sync.get('slots').then(v => chrome.storage.sync.set({ slots: { ...(v.slots || {}), order: ['original', 'second', 'third'] } }))");
  await sleep(800);

  // ---- word cards still work ----
  await video.run("(() => { const v = document.querySelector('video'); v.pause(); v.currentTime = 0.5; })()");
  await waitFor(video, "[...document.querySelectorAll('.dualsub-overlay .dualsub-slot-original .dualsub-word')].some(x => x.textContent === 'Freund')", 8000);
  await video.run("[...document.querySelectorAll('.dualsub-overlay .dualsub-slot-original .dualsub-word')].find(x => x.textContent === 'Freund').click()");
  check('a click on an Original word opens its card', await waitFor(video, "!!document.querySelector('.dualsub-card')", 10000));
  await video.run("document.querySelector('.dualsub-card .dualsub-icon:last-of-type')?.click()");
  await video.run("document.querySelector('.dualsub-row .dualsub-slot-second .dualsub-word').click()");
  check('a click on a Subtitle 1 word opens its card', await waitFor(video, "!!document.querySelector('.dualsub-card')", 10000));
  await video.run("document.querySelector('.dualsub-card .dualsub-icon:last-of-type')?.click()");

  // ---- 3. Source title: capture and save ----
  const pageTitle = await video.run("document.title");
  console.log('PAGE TITLE', pageTitle);
  await video.run("[...document.querySelectorAll('.dualsub-overlay .dualsub-slot-original .dualsub-word')].find(x => x.textContent === 'Freund').click()");
  await waitFor(video, "[...document.querySelectorAll('.dualsub-card button')].some(b => /Save/.test(b.textContent) && !b.disabled)", 25000);
  await video.run("[...document.querySelectorAll('.dualsub-card button')].find(b => /Save/.test(b.textContent)).click()");
  await sleep(1500);
  const words = JSON.parse((await stored(options, 'words')) || '[]') || [];
  const w = words[0] || {};
  const expectedTitle = pageTitle.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '');
  check('the video title is saved with the word, with the video id and the time', w.title === expectedTitle && w.title.length > 0 && w.videoId === 'jNQXAC9IVRw' && typeof w.time === 'number', JSON.stringify([w.title, w.videoId, w.time]));
  // saving again without a title keeps it
  await options.run("chrome.storage.local.get('words').then(v => chrome.storage.local.set({ words: v.words.map(x => ({ ...x })) }))");
  const record = JSON.stringify(w);

  // ---- 3. Source filter on the Saved words page ----
  const clean = { translation: 'Freund', target: 'fa', lang: 'de', sentence: 'Ein Satz.', sentenceTr: '', pos: 'noun', dueAt: 0, intervalMs: 0, added: 1, translated: false, meanings: [] };
  const seed = [
    { ...clean, id: 'a1', word: 'Alpha', videoId: 'AAAAAAAAAAA', title: 'Shared title', time: 1, end: 2 },
    { ...clean, id: 'a2', word: 'Beta', videoId: 'BBBBBBBBBBB', title: 'Shared title', time: 3, end: 4 },
    { ...clean, id: 'a3', word: 'Gamma', videoId: 'CCCCCCCCCCC', title: 'Zebra video', time: 5, end: 6 },
    { ...clean, id: 'a4', word: 'Delta', videoId: 'DDDDDDDDDDD', title: '', time: 7, end: 8 },
    { ...clean, id: 'a5', word: 'Legacy', videoId: '', title: 'Old import', time: 0, end: 1 },
    { ...clean, id: 'a6', word: 'Nowhere', videoId: '', title: '', time: 0, end: 1 },
  ];
  await options.run(`chrome.storage.local.set({ words: ${JSON.stringify(seed)}, ankiSent: [] })`);
  const saved = await open(`chrome-extension://${id}/ui/saved-words.html`);
  await waitFor(saved, "document.querySelectorAll('#words li').length === 6");
  const optionTexts = JSON.parse(await saved.run("JSON.stringify([...document.querySelectorAll('#video option')].map(o => o.textContent))"));
  console.log('SOURCES', JSON.stringify(optionTexts));
  check('the source picker lists All sources, titles with counts, tells same-title videos apart and puts Unknown last', optionTexts[0] === 'All sources' && optionTexts.some((t) => /^Shared title · AAAAAAAAAAA \(1\)$/.test(t)) && optionTexts.some((t) => /^Shared title · BBBBBBBBBBB \(1\)$/.test(t)) && optionTexts.includes('Old import (1)') && optionTexts.includes('Zebra video (1)') && /Unknown source/.test(optionTexts[optionTexts.length - 1]), optionTexts.join(' | '));
  const choose = (value) => saved.run(`(() => { const s = document.querySelector('#video'); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change')); })()`);
  const listed = () => saved.run("JSON.stringify([...document.querySelectorAll('#words li .word')].map(x => x.textContent).sort())");
  await choose('v:BBBBBBBBBBB');
  await sleep(500);
  check('choosing one of two videos with the same title shows only that video', (await listed()) === '["Beta"]', await listed());
  await choose('t:old import');
  await sleep(500);
  check('a legacy word without a video id is filtered by its title', (await listed()) === '["Legacy"]', await listed());
  check('a legacy word shows its title and no broken link', await saved.run("(() => { const s = document.querySelector('#words li .source'); return s && s.tagName === 'SPAN' && s.textContent === 'Old import'; })()"));
  await choose('-');
  await sleep(500);
  check('the Unknown source group holds the words with neither video nor title', (await listed()) === '["Nowhere"]', await listed());
  await choose('v:DDDDDDDDDDD');
  await sleep(300);
  check('a video without a stored title is listed by its video id, not an invented title', await saved.run("[...document.querySelectorAll('#video option')].some(o => o.textContent === 'DDDDDDDDDDD (1)')"));
  await choose('v:AAAAAAAAAAA');
  await saved.run("(() => { const s = document.querySelector('#search'); s.value = 'beta'; s.dispatchEvent(new Event('input')); })()");
  await sleep(300);
  check('the source filter combines with the search', (await listed()) === '[]');
  await saved.run("(() => { const s = document.querySelector('#search'); s.value = 'alpha'; s.dispatchEvent(new Event('input')); })()");
  await sleep(300);
  check('the same source with a matching search shows the word', (await listed()) === '["Alpha"]');
  await saved.run("(() => { const s = document.querySelector('#search'); s.value = ''; s.dispatchEvent(new Event('input')); })()");
  check('the selected source sets the word count and the due count (Practice)', (await saved.run("document.querySelector('#count').textContent")) === '1' && (await saved.run("document.querySelector('#due').textContent")) === '1');
  await saved.run("location.hash = '#practice'");
  await sleep(400);
  check('Practice reviews only the selected source', await saved.run("document.querySelector('#review').innerText.includes('Alpha') && !document.querySelector('#review').innerText.includes('Beta')"));
  // exports and Anki follow the selected source and keep the title
  const exportJson = JSON.parse(await saved.run("(async () => DualSub.exportBackup((await DualSub.savedWords()).filter((w) => DualSub.sourceMatches(w, 'v:AAAAAAAAAAA'))))()"));
  check('the JSON export of one source keeps its title', exportJson.words.length === 1 && exportJson.words[0].sourceTitle === 'Shared title');
  const tsv = await saved.run("(async () => DualSub.exportAnkiTsv((await DualSub.savedWords()).filter((w) => DualSub.sourceMatches(w, 'v:CCCCCCCCCCC'))))()");
  check('the TSV export of one source keeps its title', tsv.includes('Zebra video') && !tsv.includes('Shared title'));
  await shotTo(saved, 'refine-source-filter.png');

  // the page's own export and send buttons honour the filter: mock AnkiConnect and capture what is sent
  const sent = [];
  const models = { Basic: ['Front', 'Back'] };
  const http = require('node:http');
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const m = JSON.parse(body || '{}');
      sent.push(m);
      if (m.action === 'createModel') models[m.params.modelName] = m.params.inOrderFields;
      const result = { version: 6, deckNames: ['Default'], modelNames: Object.keys(models), createDeck: 1, createModel: {}, findNotes: [], notesInfo: [], addNotes: (m.params?.notes || []).map((_, i) => 1000 + i), addNote: 1000, canAddNotes: (m.params?.notes || []).map(() => true), modelFieldNames: models[m.params?.modelName] || [], requestPermission: { permission: 'granted' } }[m.action];
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify({ result: result === undefined ? null : result, error: null }));
    });
  }).listen(8765, '127.0.0.1');
  await choose('v:CCCCCCCCCCC');
  await saved.run("location.hash = ''");
  await sleep(300);
  await saved.run("document.querySelector('#send-anki').click()");
  await waitFor(saved, "/Anki:/.test(document.querySelector('#transfer-note').textContent) && !/Sending/.test(document.querySelector('#transfer-note').textContent)", 15000);
  const notes = sent.filter((m) => m.action === 'addNotes' || m.action === 'addNote').flatMap((m) => m.params.notes || [m.params.note]);
  console.log('ANKI ACTIONS', sent.map((m) => m.action).join(','));
  console.log('ANKI NOTE', JSON.stringify(notes.map((n) => [n.fields.Word, n.fields['Source Title']])));
  check('Send to Anki sends only the selected source and keeps its title in Source Title', notes.length === 1 && notes[0].fields.Word === 'Gamma' && notes[0].fields['Source Title'] === 'Zebra video');
  server.close();

  // search narrows the source picker when there are many sources
  const many = Array.from({ length: 9 }, (_, i) => ({ ...clean, id: `m${i}`, word: `Word${i}`, videoId: `M${String(i).repeat(10)}`, title: `Series ${i}`, time: 0, end: 1 }));
  await options.run(`chrome.storage.local.set({ words: ${JSON.stringify(many)} })`);
  await waitFor(saved, "document.querySelectorAll('#words li').length === 9");
  check('with many sources a find box appears', await saved.run("!document.querySelector('#source-search').hidden"));
  await saved.run("(() => { const s = document.querySelector('#source-search'); s.value = 'ries 3'; s.dispatchEvent(new Event('input')); })()");
  check('the find box narrows the sources by title', (await saved.run("document.querySelectorAll('#video option').length")) === 2);

  // the saved word from the watch page reappears when the first record is restored
  await options.run(`chrome.storage.local.set({ words: [${record}] })`);
  console.log('PROBLEMS', problems().length, JSON.stringify(problems()).slice(0, 600));
})().catch((e) => console.log('FAIL harness: ' + e.stack)).finally(() => {
  console.log(`${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
  chrome.kill(); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {} setTimeout(() => process.exit(0), 500);
});
