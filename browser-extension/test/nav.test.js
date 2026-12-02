// Run all tests: node --test (from the browser-extension folder)
// The extension's pages: one list of destinations, routes built from relative paths, and the shared header on every full page.
const assert = require('node:assert');
const fs = require('node:fs');
const { test } = require('node:test');
require('../data/nav.js');
const D = globalThis.DualSub;
const root = `${__dirname}/..`;
const read = (file) => fs.readFileSync(`${root}/${file}`, 'utf8');

test('every destination of the request is there, once, and its page exists', () => {
  assert.deepStrictEqual(
    D.NAV_ITEMS.map((i) => i.id),
    ['settings', 'languages', 'appearance', 'ai', 'saved-words', 'practice', 'guide'],
  );
  assert.strictEqual(new Set(D.NAV_ITEMS.map((i) => i.id)).size, D.NAV_ITEMS.length);
  for (const item of D.NAV_ITEMS) {
    assert.ok(fs.existsSync(`${root}/${item.page}`), item.page);
    assert.ok(item.label.length > 0);
  }
});

test('routes are built by chrome.runtime.getURL from relative paths, with the section as the hash', () => {
  const getUrl = (path) => `chrome-extension://SOME_ID/${path}`;
  assert.strictEqual(D.pageUrl('languages', getUrl), 'chrome-extension://SOME_ID/ui/options.html#languages');
  assert.strictEqual(D.pageUrl('practice', getUrl), 'chrome-extension://SOME_ID/ui/saved-words.html#practice');
  assert.strictEqual(D.pageUrl('guide', getUrl), 'chrome-extension://SOME_ID/ui/guide.html');
  assert.strictEqual(D.pageUrl('settings', getUrl), 'chrome-extension://SOME_ID/ui/options.html');
  assert.strictEqual(D.pageUrl('nope', getUrl), D.pageUrl('settings', getUrl), 'an unknown destination opens Settings');
});

test('the page being shown is the one marked', () => {
  assert.strictEqual(D.navItemFor('/ui/options.html', ''), 'settings');
  assert.strictEqual(D.navItemFor('/ui/options.html', '#languages'), 'languages');
  assert.strictEqual(D.navItemFor('/ui/options.html', '#ai'), 'ai');
  assert.strictEqual(D.navItemFor('/ui/options.html', '#unknown'), 'settings');
  assert.strictEqual(D.navItemFor('/ui/saved-words.html', ''), 'saved-words');
  assert.strictEqual(D.navItemFor('/ui/saved-words.html', '#practice'), 'practice');
  assert.strictEqual(D.navItemFor('/ui/guide.html', '#chatgpt'), 'guide');
  assert.strictEqual(D.navItemFor('/ui/popup.html', ''), '');
});

test('the extension\'s id is written nowhere', () => {
  const files = ['background.js', 'manifest.json', ...fs.readdirSync(`${root}/ui`).map((f) => `ui/${f}`), ...fs.readdirSync(`${root}/data`).filter((f) => f.endsWith('.js')).map((f) => `data/${f}`)];
  for (const file of files) {
    if (!fs.statSync(`${root}/${file}`).isFile()) continue;
    const text = read(file);
    assert.ok(!/chrome-extension:\/\/[a-p]{32}/.test(text), `${file} hard-codes an extension id`);
    assert.ok(!/[a-p]{32}\.chromiumapp\.org/.test(text), `${file} hard-codes a redirect id`);
  }
});

test('every full page carries the shared header, and the toolbar popup stays compact', () => {
  for (const page of ['ui/options.html', 'ui/saved-words.html', 'ui/guide.html']) {
    const html = read(page);
    assert.match(html, /<script src="\.\.\/data\/nav\.js"><\/script>/, `${page} loads the route list`);
    assert.match(html, /<script src="nav\.js"><\/script>/, `${page} loads the header`);
    assert.match(html, /<link rel="stylesheet" href="nav\.css">/, `${page} loads the header's styles`);
  }
  const popup = read('ui/popup.html');
  assert.ok(!/nav\.css/.test(popup), 'the popup has no big header');
  for (const id of ['languages', 'ai', 'settings', 'guide', 'open']) assert.ok(popup.includes(`id="${id}"`), `popup shortcut ${id}`);
  assert.ok(popup.split('\n').length < 60, 'the popup is small');
});

test('the gear, the guide and the saved words open their pages through the shared routes', () => {
  const background = read('background.js');
  assert.match(background, /pageUrl\(m\.page \|\| 'settings'/);
  assert.match(background, /pageUrl\('saved-words'/);
  assert.match(background, /pageUrl\('guide'/);
  assert.ok(!/ui\/(popup|options|guide|saved-words)\.html/.test(background), 'no page address is spelled out in the service worker');
  const content = read('ui/content.js');
  assert.ok((content.match(/type: 'openSettings', page: 'languages'/g) || []).length >= 2, 'a gear on the panel and one on the subtitles');
});

test('the guide explains the new features, the AI connection and troubleshooting', () => {
  const guide = read('ui/guide.html');
  for (const text of ['Subtitle 1', 'Subtitle 2', 'Persian', 'Vazirmatn', 'ChatGPT Subscription', 'Troubleshooting', 'id="ai"', 'id="chatgpt"']) assert.ok(guide.includes(text), text);
});
