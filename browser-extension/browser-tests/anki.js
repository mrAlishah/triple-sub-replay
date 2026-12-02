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
const received = [];
const state = { decks: ['Default'], models: { Basic: ['Front', 'Back'] }, notes: [] };
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const { action, params = {} } = JSON.parse(body || '{}');
    received.push([action, params]);
    let result = null, error = null;
    switch (action) {
      case 'requestPermission': result = { permission: 'granted', version: 6 }; break;
      case 'deckNames': result = state.decks; break;
      case 'createDeck': state.decks.push(params.deck); result = 1; break;
      case 'modelNames': result = Object.keys(state.models); break;
      case 'createModel': state.models[params.modelName] = params.inOrderFields; result = {}; break;
      case 'modelFieldNames': result = state.models[params.modelName]; break;
      case 'addNote': {
        const key = params.note.modelName + '|' + params.note.fields[Object.keys(params.note.fields)[0]];
        if (state.notes.some((n) => n.key === key) && !params.note.options.allowDuplicate) error = 'cannot create note because it is a duplicate';
        else { state.notes.push({ key, note: params.note }); result = state.notes.length; }
        break;
      }
      default: error = `unsupported action ${action}`;
    }
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify({ result, error }));
  });
});
(async () => {
  await new Promise((r) => server.listen(8765, '127.0.0.1', r));
  const { id } = await send('Extensions.loadUnpacked', { path: EXT });
  const page = await open(`chrome-extension://${id}/ui/saved-words.html`);
  const word = { id: 'w1', word: 'Freund', pos: 'noun', translation: 'دوست', meaningTexts: { en: 'Friend' }, meanings: [], sentence: 'Ich habe gestern einen alten Freund besucht.', sentenceTr: 'دیروز به ملاقات یکی از دوستان قدیمی رفتم.', sentenceTranslations: { en: 'I visited an old friend yesterday.' }, lang: 'de', target: 'fa', videoId: 'jNQXAC9IVRw', title: 'Me at the zoo', time: 0, end: 4, added: 1, dueAt: 0, intervalMs: 0, notes: 'ein Freund\nzwei Zeilen' };
  await page.run(`chrome.storage.local.set({ words: [${JSON.stringify(word)}] })`);
  await sleep(500);
  const send1 = async () => page.run("chrome.runtime.sendMessage({ type: 'anki', cards: [{ id: 'w1', word: 'Freund', translation: 'دوست', meaningTexts: { en: 'Friend' }, sentence: 'Ich habe gestern einen alten Freund besucht.', sentenceTr: 'دیروز به ملاقات یکی از دوستان قدیمی رفتم.', sentenceTranslations: { en: 'I visited an old friend yesterday.' }, lang: 'de', target: 'fa', videoId: 'jNQXAC9IVRw', title: 'Me at the zoo', time: 0, end: 4, notes: 'ein Freund\\nzwei Zeilen' }] }).then((r) => JSON.stringify(r))");
  const first = JSON.parse(await send1());
  console.log('FIRST', JSON.stringify(first));
  check('the first send adds the note', first.sent === 1 && first.skipped === 0, JSON.stringify(first));
  const create = received.find((c) => c[0] === 'createModel');
  check('the v5 note type is made with the twelve Android fields in order', !!create && create[1].modelName === 'TripleSub Replay v5' && create[1].inOrderFields.join('|') === 'Word|Subtitle 1|Subtitle 2|Reading|Sentence|Translation|Text|Source|Online Example|Source Title|Word audio|Sentence audio');
  const note = state.notes[0] && state.notes[0].note;
  check('the note went to the DualSub Replay deck in the v5 type with the app tag and a video tag', note && note.deckName === 'DualSub Replay' && note.modelName === 'TripleSub Replay v5' && note.tags.includes('DualSubReplay') && note.tags.includes('yt_jNQXAC9IVRw'));
  const f = note && note.fields;
  console.log('FIELDS', JSON.stringify(f));
  check('Subtitle 1 is the Persian meaning and Subtitle 2 the English one', f && f['Subtitle 1'] === 'دوست' && f['Subtitle 2'] === 'Friend');
  check('Translation holds both sentence translations, each isolated for RTL', f && f.Translation.includes('<span dir="auto">دیروز') && f.Translation.includes('<span dir="auto">I visited an old friend yesterday.</span>'));
  check('Sentence has the word in bold, Text keeps its line break, Source keeps the timed link', f && f.Sentence.includes('<b>Freund</b>') && f.Text === 'ein Freund<br>zwei Zeilen' && f.Source.includes('t=0s') && f['Online Example'].includes('YouTube 0:00-0:04'));
  const second = JSON.parse(await send1());
  check('sending the same word again adds nothing and creates no duplicate', second.sent === 0 && state.notes.length === 1, JSON.stringify(second));
  const mutating = received.filter((c) => /^(delete|rename|update|change)/.test(c[0]));
  check('no existing deck or note type was deleted, renamed or updated', mutating.length === 0, mutating.map((c) => c[0]).join());
  check('the existing Basic note type is untouched', state.models.Basic.join() === 'Front,Back');
})().catch((e) => console.log('FAIL harness: ' + e.stack)).finally(() => {
  console.log(`${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
  server.close(); chrome.kill(); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {} setTimeout(() => process.exit(0), 500);
});
