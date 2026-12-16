// Run all tests: node --test (from the browser-extension folder)
// The extension's own, fixed identity. Chrome gives an unpacked extension an ID from its folder path unless the manifest holds a public
// `key`; with the key, TripleSub Replay has one ID wherever it is loaded, and not DualSub Replay's. Only the PUBLIC key is committed;
// the private key stays offline (docs/specs/2026-12-16-triplesub-extension-distribution-and-identity.md).
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
// Change this only together with a migration note: every user's saved words and settings are stored under this ID.
const TRIPLESUB_EXTENSION_ID = 'libkabhcpghajchppipacbdpdplkijci';

// Chrome's rule: the first 128 bits of SHA-256 of the DER public key, each hex digit written as a letter from a to p.
const extensionId = (key) => crypto.createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32).replace(/[0-9a-f]/g, (c) => String.fromCharCode(97 + parseInt(c, 16)));

test('the manifest pins a public key, and it is a valid RSA public key', () => {
  assert.ok(manifest.key, 'no key');
  assert.match(manifest.key, /^[A-Za-z0-9+/]+=*$/, 'the key is base64 of the DER public key, with no PEM lines');
  const key = crypto.createPublicKey({ key: Buffer.from(manifest.key, 'base64'), format: 'der', type: 'spki' });
  assert.strictEqual(key.asymmetricKeyType, 'rsa');
  assert.ok(key.asymmetricKeyDetails.modulusLength >= 2048);
});

test('the key gives the fixed TripleSub Replay ID', () => {
  assert.strictEqual(extensionId(manifest.key), TRIPLESUB_EXTENSION_ID);
  assert.match(TRIPLESUB_EXTENSION_ID, /^[a-p]{32}$/);
});

test('the README names the ID, so people can check what Chrome shows', () => {
  assert.ok(fs.readFileSync(path.join(root, 'README.md'), 'utf8').includes(TRIPLESUB_EXTENSION_ID));
});

test('no private key or signed package is anywhere in the extension folder', () => {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else files.push(full);
    }
  };
  walk(root);
  assert.deepStrictEqual(files.filter((f) => /\.(pem|crx|key|p12|pfx)$/i.test(f)), []);
  for (const file of files.filter((f) => /\.(js|json|html|css|md|txt)$/.test(f))) {
    assert.ok(!/-----BEGIN (RSA |EC )?PRIVATE KEY-----/.test(fs.readFileSync(file, 'utf8')), `${file} holds a private key`);
  }
});
