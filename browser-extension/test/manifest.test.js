// Run all tests: node --test (from the browser-extension folder)
// Manifest V3 permissions and content security policy, the bundled font, the branding and what stays the same.
const assert = require('node:assert');
const fs = require('node:fs');
const { test } = require('node:test');
const root = `${__dirname}/..`;
const manifest = JSON.parse(fs.readFileSync(`${root}/manifest.json`, 'utf8'));
const text = (file) => fs.readFileSync(`${root}/${file}`, 'utf8');
const pages = fs.readdirSync(`${root}/ui`).filter((f) => f.endsWith('.html')).map((f) => `ui/${f}`);

test('it is Manifest V3 and asks for no new permission', () => {
  assert.strictEqual(manifest.manifest_version, 3);
  assert.deepStrictEqual(manifest.permissions, ['storage']);
  assert.deepStrictEqual(manifest.host_permissions, [
    'https://translate.googleapis.com/*',
    'https://clients5.google.com/*',
    'https://en.wiktionary.org/*',
    'http://127.0.0.1:8765/*',
    'https://generativelanguage.googleapis.com/*',
    'https://openrouter.ai/*',
    'https://api.openai.com/*',
    'https://api.anthropic.com/*',
  ]);
  for (const permission of [...manifest.permissions, ...manifest.host_permissions]) assert.ok(!/<all_urls>|\*:\/\/\*\/|^https?:\/\/\*\//.test(permission), permission);
  assert.ok(!manifest.optional_permissions && !manifest.externally_connectable, 'nothing else may reach the extension');
});

test('the content security policy is the strict default: no remote code, no eval', () => {
  const policy = JSON.stringify(manifest.content_security_policy || {});
  assert.ok(!/unsafe-eval|unsafe-inline|wasm-unsafe-eval|https?:/.test(policy), policy);
  for (const page of pages) {
    const html = text(page);
    // Only external local scripts: an inline script would be refused by the policy.
    for (const [, tag] of html.matchAll(/<script\b([^>]*)>/g)) assert.match(tag, /\bsrc="(?!https?:|\/\/)[^"]+"/, `${page}: <script${tag}>`);
    assert.ok(!/\son[a-z]+\s*=/.test(html.replace(/<style[\s\S]*?<\/style>/g, '')), `${page} has an inline event handler`);
    assert.ok(!/<(script|link|img|iframe)\b[^>]*(src|href)="(https?:)?\/\//.test(html.replace(/<a\b[^>]*>/g, '')), `${page} loads something from the network`);
  }
});

test('the only resources YouTube pages may load are the icon and the bundled font', () => {
  assert.deepStrictEqual(manifest.web_accessible_resources, [
    { resources: ['icons/icon32.png', 'fonts/Vazirmatn-wght.woff2'], matches: ['https://www.youtube.com/*'] },
  ]);
});

test('Vazirmatn is bundled with its license, and nothing is loaded from a font service', () => {
  assert.ok(fs.statSync(`${root}/fonts/Vazirmatn-wght.woff2`).size > 50_000);
  assert.strictEqual(fs.readFileSync(`${root}/fonts/Vazirmatn-wght.woff2`).subarray(0, 4).toString(), 'wOF2');
  const license = text('fonts/OFL.txt');
  assert.match(license, /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.match(license, /Vazirmatn Project Authors/);
  assert.ok(!fs.readdirSync(`${root}/fonts`).some((f) => /tahoma/i.test(f)), 'no Tahoma file is shipped');
  for (const file of ['ui/content.css', 'ui/theme.css', 'ui/options.css', 'ui/saved-words.css', ...pages]) {
    assert.ok(!/fonts\.(googleapis|gstatic)|cdn\.|jsdelivr|unpkg|cloudflare/i.test(text(file)), `${file} uses a font or script CDN`);
  }
  // The font's family name is private to the extension, and the content CSS names the extension's own id by Chrome's placeholder.
  const css = text('ui/content.css');
  assert.match(css, /font-family: 'DualSub Vazirmatn'/);
  assert.match(css, /chrome-extension:\/\/__MSG_@@extension_id__\/fonts\/Vazirmatn-wght\.woff2/);
  // Persian rules are scoped to the extension's own elements, never to the page.
  for (const [, selector] of css.matchAll(/([^{}]*:lang\(fa\)[^{}]*)\{/g)) assert.ok(/\.dualsub-/.test(selector), `unscoped rule: ${selector}`);
});

test('the extension is TripleSub Replay, with its technical identifiers unchanged', () => {
  assert.match(manifest.name, /^TripleSub Replay/);
  assert.strictEqual(manifest.short_name, 'TripleSub Replay');
  assert.strictEqual(manifest.action.default_title, 'TripleSub Replay');
  assert.deepStrictEqual(manifest.options_ui, { page: 'ui/options.html', open_in_tab: true });
  for (const page of pages) assert.ok(!/<title>[^<]*DualSub Replay/.test(text(page)), `${page} title`);
  // Storage keys and the global namespace stay, so saved words and settings of earlier versions keep loading.
  const vocabulary = text('data/vocabulary.js');
  assert.match(vocabulary, /'words'/);
  assert.match(text('ui/content.js'), /storage\.sync\.get\(\{ target: '', translator: 'google', slots: null, overlay: null \}/);
  assert.match(text('background.js'), /storage\.local\.get\('ai'\)/);
  assert.match(text('README.md'), /DualSub Replay/, 'the upstream project stays credited');
});

test('the content scripts load the new modules in the right order, and every file the manifest names exists', () => {
  const content = manifest.content_scripts.find((c) => c.js.includes('ui/content.js')).js;
  assert.ok(content.indexOf('data/slots.js') > content.indexOf('data/language-codes.js'));
  assert.ok(content.indexOf('data/slots.js') < content.indexOf('ui/content.js'));
  for (const script of manifest.content_scripts) for (const file of [...script.js, ...(script.css || [])]) assert.ok(fs.existsSync(`${root}/${file}`), file);
  for (const file of Object.values(manifest.icons)) assert.ok(fs.existsSync(`${root}/${file}`), file);
  const worker = text('background.js');
  for (const [, list] of worker.matchAll(/importScripts\(([^)]*)\)/g)) for (const [, file] of list.matchAll(/'([^']+)'/g)) assert.ok(fs.existsSync(`${root}/${file}`), file);
});

test('Persian direction: slots take dir from their setting (auto included) and word spans never isolate themselves', () => {
  assert.match(text('ui/content.js'), /node\.dir = look\.dir;/);
  for (const file of ['ui/content.css', 'ui/theme.css']) {
    for (const [, selector] of text(file).matchAll(/([^{}]*)\{[^{}]*unicode-bidi:\s*plaintext/g)) {
      assert.ok(/:is\(div, p, li/.test(selector), `${file}: plaintext on an inline element: ${selector.trim()}`);
    }
  }
  assert.match(text('ui/content.css'), /\.dualsub-slot \{ unicode-bidi: isolate; \}/);
});
