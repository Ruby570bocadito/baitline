// The page /check as web/check-page.mjs writes it: CSP-safe HTML (scripts and styles from the site only, nothing
// inline, no data: URL), every fixed text in English and Spanish, the four questions, and bundles that hold no way to
// send anything (no fetch, XHR, beacon, socket; no eval). Built into a temporary folder with stand-in font addresses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

// The builder bundles with esbuild, a dev dependency. The census job on GitHub installs nothing (it runs the tests with
// Node alone), so there these tests are skipped; CI and a local checkout run them.
const hasEsbuild = (() => {
  try {
    createRequire(import.meta.url).resolve('esbuild');
    return true;
  } catch {
    return false;
  }
})();
const mod: any = hasEsbuild ? await import('../web/check-page.mjs') : null;
const assertCspSafe = mod?.assertCspSafe;
const buildCheck = mod?.buildCheck;
const skip = !hasEsbuild && 'esbuild is not installed (the census job installs nothing)';

test('the page, its stylesheet and its scripts', { skip }, async () => {
  const out = mkdtempSync(join(tmpdir(), 'baitline-check-page-'));
  try {
    const dir = await buildCheck(out, { font: '/static/archivo-test.woff2', mono: '/static/space-mono-test.woff2' });
    const html = readFileSync(join(dir, 'index.html'), 'utf8');
    assert.doesNotThrow(() => assertCspSafe(html));
    assert.deepEqual([...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]), ['/check/lang.js', '/check/page.js']);
    assert.match(html, /<link rel="stylesheet" href="\/check\/check.css">/);
    assert.match(html, /<link rel="canonical" href="https:\/\/baitline.vercel.app\/check">/);
    assert.match(html, /<link rel="preload" href="\/static\/archivo-test.woff2" as="font" type="font\/woff2" crossorigin>/);
    // Every English text has its Spanish twin right after it.
    const en = [...html.matchAll(/<span data-l="en" lang="en">([^<]*)<\/span><span data-l="es" lang="es">([^<]*)<\/span>/g)];
    assert.equal(en.length, (html.match(/data-l="en"/g) ?? []).length);
    assert.equal(en.length, (html.match(/data-l="es"/g) ?? []).length);
    assert.ok(en.length > 40);
    for (const m of en) assert.ok(m[1].trim() && m[2].trim(), m[0]);
    // The four questions: 4 + 3 + 7 + 4 options, each inside its label.
    assert.equal((html.match(/<fieldset/g) ?? []).length, 4);
    assert.equal((html.match(/<label class="opt"><input type="radio"/g) ?? []).length, 11);
    assert.equal((html.match(/<label class="opt"><input type="checkbox" name="accounts"/g) ?? []).length, 7);
    assert.match(html, /<input type="file" id="file" class="visually-hidden">\s*<label for="file" class="btn">/);
    const css = readFileSync(join(dir, 'check.css'), 'utf8');
    assert.ok(css.includes("url('/static/archivo-test.woff2')") && css.includes("url('/static/space-mono-test.woff2')"));
    assert.doesNotMatch(css, /url\('%(ARCHIVO|MONO)%'\)|url\(\s*['"]?data:/);
    for (const name of ['page.js', 'worker.js', 'lang.js']) {
      const js = readFileSync(join(dir, name), 'utf8');
      assert.doesNotMatch(js, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|importScripts|\beval\(|new Function/, name);
    }
    // The worker posts to the page only, and the page starts it from the site.
    assert.match(readFileSync(join(dir, 'page.js'), 'utf8'), /new Worker\("\/check\/worker\.js"\)/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('the CSP guard refuses what the site\'s CSP would block', { skip }, () => {
  const ok = '<html><head><script src="/check/lang.js"></script></head><body><p data-l="en">x</p><script src="/check/page.js"></script></body></html>';
  assert.doesNotThrow(() => assertCspSafe(ok));
  assert.throws(() => assertCspSafe('<script>alert(1)</script>'), /inline script/);
  assert.throws(() => assertCspSafe('<script src="https://cdn.example/x.js"></script>'), /from elsewhere/);
  assert.throws(() => assertCspSafe('<p style="color:red">x</p>'), /style attribute/);
  assert.throws(() => assertCspSafe('<style>p{}</style>'), /<style>/);
  assert.throws(() => assertCspSafe('<button onclick="x()">x</button>'), /event handler/);
  assert.throws(() => assertCspSafe('<img src="data:image/png;base64,AAAA">'), /data: URL/);
});
