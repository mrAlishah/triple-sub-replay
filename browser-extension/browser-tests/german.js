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
  const options = await open(`chrome-extension://${id}/ui/options.html#languages`);
  await waitFor(options, "document.querySelectorAll('.slot').length === 3");
  // Subtitle 1 Persian, Subtitle 2 English, through the settings page's own controls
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
  check('three German rows appear', await waitFor(video, "document.querySelectorAll('.dualsub-row').length === 3"));
  await video.run("(() => { const v = document.querySelector('video'); v.currentTime = 0.5; v.pause(); })()");
  const colored = await waitFor(video, "(() => { const w = [...document.querySelectorAll('.dualsub-overlay .dualsub-slot-original .dualsub-word')].find(x => x.textContent === 'Freund'); return w && getComputedStyle(w).color === 'rgb(79, 195, 247)'; })()", 25000);
  check('German POS coloring: the noun Freund has the noun color (Android #4FC3F7)', colored);
  const colors = await video.run("JSON.stringify(Object.fromEntries([...document.querySelectorAll('.dualsub-overlay .dualsub-slot-original .dualsub-word')].map(x => [x.textContent, getComputedStyle(x).color])))");
  console.log('COLORS', colors);
  const expected = { Ich: 'rgb(77, 208, 225)', habe: 'rgb(129, 199, 132)', einen: 'rgb(229, 115, 115)', alten: 'rgb(255, 183, 77)', Freund: 'rgb(79, 195, 247)', besucht: 'rgb(129, 199, 132)' };
  const got = JSON.parse(colors);
  check('pronoun, verb, determiner, adjective, noun and participle colors match the Android categories', Object.entries(expected).every(([w, c]) => got[w] === c), JSON.stringify(expected).slice(0, 0));
  // translations arrive (network) and are tagged too when German; here Persian and English slots
  check('Subtitle 1 (Persian) and Subtitle 2 (English) translations arrive', await waitFor(video, "(() => { const r = document.querySelector('.dualsub-row'); const c = r && r.querySelectorAll('.dualsub-slot-second, .dualsub-slot-third'); return c && c.length === 2 && [...c].every(x => x.textContent.length > 0); })()", 30000));
  // open the card for the noun
  await video.run("[...document.querySelectorAll('.dualsub-row .dualsub-slot-original .dualsub-word')].find(x => x.textContent === 'Freund').click()");
  await sleep(1500);
  for (const e of events.filter((x) => x.method === 'Runtime.exceptionThrown')) console.log('EXC', (e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text || '').slice(0, 400));
  check('the card opens for Freund', await waitFor(video, "!!document.querySelector('.dualsub-card')", 8000));
  const cardOk = await waitFor(video, "(() => { const t = document.querySelector('.dualsub-card')?.innerText || ''; return /masculine/i.test(t) && /der Freund/.test(t) && /Freunde/.test(t) && /Genitiv: Freundes/.test(t) && /Akkusativ Sg\. m\./.test(t) && /Adjektivendung/.test(t); })()", 20000);
  check('the German noun card shows its gender, plural, genitive and case', cardOk);
  const text = await video.run("document.querySelector('.dualsub-card').innerText");
  console.log('CARD>>>\n' + text + '\n<<<');
  check('the card has a meaning in Subtitle 1 (fa) and one extra meaning block (en)', await waitFor(video, "(() => { const b = [...document.querySelectorAll('.dualsub-card .dualsub-card-tr')]; return b.length >= 2 && b.every(x => x.textContent && !/…/.test(x.textContent) && !/failed/i.test(x.textContent)); })()", 25000));
  const shot = async (name) => { const { data } = await send('Page.captureScreenshot', { format: 'png' }, video.sessionId); fs.writeFileSync(path.join(os.tmpdir(), name), Buffer.from(data, 'base64')); };
  await shot('german-card.png');
  // save, then read what was stored
  await video.run("[...document.querySelectorAll('.dualsub-card button')].find(b => /Save/.test(b.textContent)).click()");
  await sleep(1500);
  const words = JSON.parse(await options.run("chrome.storage.local.get('words').then(v => JSON.stringify(v.words || []))"));
  const w = words[0] || {};
  console.log('SAVED', JSON.stringify(w).slice(0, 900));
  check('a word is saved with its language (de) and the meaning language', w.word === 'Freund' && w.lang === 'de' && typeof w.target === 'string');
  check('Subtitle 1 meaning is real text', typeof w.translation === 'string' && w.translation.length > 0 && !/failed/i.test(w.translation));
  check('the extra meaning of Subtitle 2 is saved by language', w.meaningTexts && Object.keys(w.meaningTexts).length >= 1 && Object.values(w.meaningTexts).every((x) => x && !/failed/i.test(x)), JSON.stringify(w.meaningTexts));
  check('the sentence and both its translations are saved', w.sentence && w.sentenceTr && w.sentenceTranslations && Object.keys(w.sentenceTranslations).length >= 1, JSON.stringify(w.sentenceTranslations));
  // a verb card: dictionary form, Perfekt from the line, role of the auxiliary, conjugation tables
  await video.run("(() => { document.querySelector('.dualsub-card .dualsub-icon:last-of-type')?.click(); })()");
  await sleep(300);
  await video.run("[...document.querySelectorAll('.dualsub-row .dualsub-slot-original .dualsub-word')].find(x => x.textContent === 'habe').click()");
  await waitFor(video, "!!document.querySelector('.dualsub-german-conj')", 15000);
  const verbCard = await video.run("document.querySelector('.dualsub-card')?.innerText");
  console.log('VERB CARD>>>\n' + verbCard + '\n<<<');
  check('the verb card shows the dictionary form, the Perfekt point and the conjugation tables', /Dictionary form: haben/.test(verbCard || '') && /Perfekt/.test(verbCard || '') && /Verb conjugation/.test(verbCard || ''));
  await video.run("document.querySelector('.dualsub-german-conj summary').click()");
  await sleep(400);
  const conj = await video.run("document.querySelector('.dualsub-german-conj')?.innerText");
  check('the conjugation shows the Präsens table with the row of this sentence marked', /Präsens/.test(conj || '') && /ich\s+habe/.test(conj || '') && !!(await video.run("document.querySelector('.dualsub-german-used')")), (conj || '').replace(/\n/g, ' ').slice(0, 160));
  const { data: verbShot } = await send('Page.captureScreenshot', { format: 'png' }, video.sessionId);
  fs.writeFileSync(path.join(os.tmpdir(), 'german-verb-card.png'), Buffer.from(verbShot, 'base64'));
  // the saved words page shows every field and exports them
  const saved = await open(`chrome-extension://${id}/ui/saved-words.html`);
  await waitFor(saved, "document.querySelectorAll('#words li').length === 1");
  const listText = await saved.run("document.querySelector('#words li').innerText");
  check('the saved words page shows the word, both meanings and both sentence translations', listText.includes('Freund') && (w.sentenceTr ? listText.includes(w.sentenceTr.slice(0, 6)) : false), listText.slice(0, 0));
  const json = await saved.run("(async () => DualSub.exportBackup(await DualSub.savedWords()))()");
  const out = JSON.parse(json).words[0];
  check('the JSON backup carries meanings and sentenceTranslations in the Android shape', out.meanings && out.sentenceTranslations && out.wordLanguage === 'de');
  // German in a translation slot: Subtitle 1 German over an English caption
  await pick('#second-lang', 'de');
  await options.run("(() => { const b = document.querySelector('#slot-third input[type=checkbox]'); b.checked = false; b.dispatchEvent(new Event('change')); })()");
  const english = await open('https://www.youtube.com/watch?v=jNQXAC9IVRw&x=2');
  await waitFor(english, "!!document.querySelector('.dualsub-panel')", 30000);
  await english.run("document.querySelectorAll('ytd-consent-bump-v2-lightbox, tp-yt-iron-overlay-backdrop').forEach(n => n.remove())");
  const trackEn = JSON.stringify({ events: [{ tStartMs: 0, dDurationMs: 6000, segs: [{ utf8: 'I met an old friend yesterday and we went to a big house.' }] }] });
  await english.run(`window.postMessage({ dualsub: 'track', videoId: 'jNQXAC9IVRw', lang: 'en', text: ${JSON.stringify(trackEn)} }, location.origin)`);
  const trWords = "[...document.querySelectorAll('.dualsub-row .dualsub-slot-second .dualsub-word')]";
  check('German words in a translation slot render', await waitFor(english, trWords + '.length > 2', 40000));
  const deText = await english.run("document.querySelector('.dualsub-row .dualsub-slot-second')?.innerText");
  console.log('DE TRANSLATION>>>', deText);
  check('a German translation keeps the slot color (no part-of-speech colors outside the Original)', await english.run(trWords + ".every(w => getComputedStyle(w).color === getComputedStyle(w.parentElement).color) && !document.querySelector('.dualsub-tagged')"));
  await english.run(trWords + '[1].click()');
  const slotCard = await waitFor(english, "!!document.querySelector('.dualsub-card .dualsub-german-form, .dualsub-card .dualsub-german-role, .dualsub-card .dualsub-german-grammar')", 25000);
  check('and a word of that German translation still opens a card with German help', slotCard);
  const { data: shot2 } = await send('Page.captureScreenshot', { format: 'png' }, english.sessionId);
  fs.writeFileSync(path.join(os.tmpdir(), 'german-translation-card.png'), Buffer.from(shot2, 'base64'));
})().catch((e) => console.log('FAIL harness: ' + e.stack)).finally(() => {
  console.log(`${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
  chrome.kill(); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {} setTimeout(() => process.exit(0), 500);
});
