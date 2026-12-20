'use strict';
/* Guards the privacy promise (#17): the shipped app makes no third-party requests, and the policy stays in step. */
const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

describe('privacy (#17)', () => {
  it('index.html, app code and CSS load nothing from another origin', () => {
    const allowed = /^https?:\/\/(www\.w3\.org\/|github\.com\/gaiuso33\/gpa-calculator-web)/;
    for (const f of ['index.html', 'js/app.js', 'js/pwa.js', 'css/style.css', 'sw.js']) {
      const urls = read(f).match(/https?:\/\/[^\s"'`)<>]+/g) || [];
      const bad = urls.filter(u => !allowed.test(u));
      assert.deepEqual(bad, [], `${f} references an external URL`);
    }
  });

  it('has no network calls in the app code', () => {
    const src = read('js/app.js');
    assert.doesNotMatch(src, /\bfetch\(|XMLHttpRequest|sendBeacon|new WebSocket/);
  });

  it('PRIVACY.md lists every localStorage key the app uses', () => {
    const policy = read('PRIVACY.md');
    const src = read('js/app.js') + read('index.html');
    const keys = new Set((src.match(/['"](gpapro_[a-z_]+|gpa_shortcuts_shown)['"]/g) || []).map(k => k.slice(1, -1)));
    assert.ok(keys.size >= 7, 'expected to find the storage keys');
    for (const k of keys) assert.ok(policy.includes('`' + k + '`'), `PRIVACY.md does not mention ${k}`);
  });

  it('the app links the notice, and the README points to the policy', () => {
    const html = read('index.html');
    assert.match(html, /id="privacy-btn"/);
    assert.match(html, /id="privacy-modal"[^>]*role="dialog"/);
    assert.match(read('README.md'), /\(PRIVACY\.md\)/);
    assert.match(read('PRIVACY.md'), /accounts/i);
  });
});
