// Run all tests: node --test (from the browser-extension folder)
// What the upgrade must not break: AI services and their cache, failure handling, saved words, and the ChatGPT boundary.
const assert = require('node:assert');
const fs = require('node:fs');
const { test } = require('node:test');
require('../data/languages.js');
require('../data/language-codes.js');
require('../translation/ai.js');
require('../data/words.js');
require('../data/vocabulary.js');
const D = globalThis.DualSub;
const root = `${__dirname}/..`;

test('a cached AI answer belongs to its prompt version, service, model, both languages and sentence', () => {
  const key = (over = {}) => D.aiCacheKey(over.service ?? 'gemini', over.model ?? 'm1', over.source ?? 'en', over.target ?? 'fa', over.text ?? 'Hello.');
  assert.strictEqual(key(), `aic:${D.AI_PROMPT_VERSION}|gemini|m1|en|fa|Hello.`, 'the key keeps the format of earlier versions, so nothing cached is lost');
  const all = [key(), key({ service: 'openai' }), key({ model: 'm2' }), key({ source: 'de' }), key({ target: 'es' }), key({ target: 'zh-TW' }), key({ text: 'Hello!' })];
  assert.strictEqual(new Set(all).size, all.length, 'two subtitle languages of one sentence never share an answer');
});

test('the AI services of the request are unchanged and ChatGPT Subscription is not one of them', () => {
  assert.deepStrictEqual(Object.keys(D.AI_SERVICES), ['gemini', 'openrouter', 'openai', 'claude']);
  for (const service of Object.values(D.AI_SERVICES)) {
    assert.ok(service.label && service.base.startsWith('https://') && service.model && service.keys.startsWith('https://'));
  }
  assert.strictEqual(D.AI_SERVICES.chatgpt, undefined);
  // Nothing in the extension may reach for ChatGPT's website, its private API or its cookies (docs/specs/2026-11-30-chrome-extension-triplesub.md).
  for (const file of ['background.js', 'translation/ai.js', 'manifest.json']) {
    assert.ok(!/chatgpt\.com|backend-api|chat\.openai\.com|auth\.openai\.com|__Secure-next-auth/i.test(fs.readFileSync(`${root}/${file}`, 'utf8')), file);
  }
});

test('a failed or unreadable AI reply is an error or a gap, never a wrong translation', () => {
  assert.throws(() => D.parseAiReply('I cannot help with that.', ['Hello.']), /no JSON/);
  assert.throws(() => D.parseAiReply('{"sentences": [oops', ['Hello.']), /JSON|unexpected|valid/i);
  assert.deepStrictEqual(D.parseAiReply('{"sentences":[{"id":2,"rows":["Hola."]}]}', ['Hi.', 'Hello.']), [null, 'Hola.']); // the first sentence is left to Google
  assert.deepStrictEqual(D.parseAiReply('{"sentences":[{"id":1,"rows":["Hello there friend."]}]}', ['Hello there friend.']), [null]); // a copy is no translation
});

test('the pacer still holds one key and model to ten requests a minute', () => {
  const sent = Array.from({ length: D.AI_REQUESTS_PER_MINUTE }, (_, i) => 1000 + i);
  assert.ok(D.aiPacerWait(sent, 2000).wait > 0);
  assert.strictEqual(D.aiPacerWait(sent, 1000 + 61_000).wait, 0);
});

test('a word saved from a translation line keeps its language and loads with the others', async () => {
  const stored = [
    // An entry from before ids and review data existed.
    { word: 'hello', sentence: 'Hello there.', translation: 'سلام', lang: 'en', target: 'fa', videoId: 'arj7oStGLkU', title: 'T', time: 1, end: 2, added: 5 },
    // A word of a Persian translation line (Subtitle 1 or 2), saved from the card: its language is the translation's.
    { id: 'x', word: 'سلام', pos: 'other', translation: 'hello', meanings: [], sentence: 'Hello there.', sentenceTr: 'سلام.', lang: 'fa', target: 'en', videoId: 'arj7oStGLkU', title: 'T', time: 1, end: 2, added: 6, dueAt: 7, intervalMs: 9 },
  ];
  globalThis.chrome = { storage: { local: { get: async () => ({ words: stored }), set: async () => {} } } };
  const words = await D.savedWords();
  assert.strictEqual(words.length, 2);
  assert.deepStrictEqual([words[0].pos, words[0].dueAt, words[0].intervalMs, words[0].id], ['other', 0, 0, 'hello\nHello there.']);
  assert.deepStrictEqual([words[1].lang, words[1].target, words[1].dueAt], ['fa', 'en', 7]);
  // Both survive the Android backup format and come back in the language they were saved in.
  const back = D.parseBackup(D.exportBackup(words), () => 'other').words;
  assert.deepStrictEqual(back.map((w) => [w.word, w.lang, w.target]), [['hello', 'en', 'fa'], ['سلام', 'fa', 'en']]);
  delete globalThis.chrome;
});
