// The page /check as web/check-page.mjs writes it: CSP-safe HTML (scripts and styles from the site only, nothing
// inline, no data: URL), every fixed text in English and Spanish, the four questions, and bundles that hold no way to
// send anything (no fetch, XHR, beacon, socket; no eval) and none of the home page's scripts. Built into a temporary
// folder, where the shell (web/src/shell) puts the fonts too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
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
    const dir = await buildCheck(out);
    const html = readFileSync(join(dir, 'index.html'), 'utf8');
    assert.doesNotThrow(() => assertCspSafe(html));
    assert.deepEqual([...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]), ['/check/lang.js', '/check/page.js']);
    assert.match(html, /<link rel="stylesheet" href="\/check\/check.css">/);
    assert.match(html, /<link rel="canonical" href="https:\/\/baitline.vercel.app\/check">/);
    // The shell's stylesheet first, then the page's own; every font it asks for is in the built site.
    assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]), ['/shell/shell.css', '/check/check.css']);
    const fonts = [...html.matchAll(/<link rel="preload" href="([^"]+)" as="font" type="font\/woff2" crossorigin>/g)].map((m) => m[1]);
    assert.equal(fonts.length, 2);
    for (const f of fonts) assert.ok(existsSync(join(out, f)), f);
    // Every English text has its Spanish twin right after it.
    const en = [...html.matchAll(/<span data-l="en" lang="en">([^<]*)<\/span><span data-l="es" lang="es">([^<]*)<\/span>/g)];
    // (The link to the policy is a link per language, each to the policy in that language.)
    const links = [...html.matchAll(/<a data-l="en" lang="en" href="\/privacy\.html#en">[^<]+<\/a><a data-l="es" lang="es" href="\/privacy\.html#es">[^<]+<\/a>/g)];
    assert.equal(links.length, 1);
    assert.equal(en.length + links.length, (html.match(/data-l="en"/g) ?? []).length);
    assert.equal(en.length + links.length, (html.match(/data-l="es"/g) ?? []).length);
    assert.ok(en.length > 40);
    for (const m of en) assert.ok(m[1].trim() && m[2].trim(), m[0]);
    // The four questions: 4 + 3 + 7 + 4 options, each inside its label.
    assert.equal((html.match(/<fieldset/g) ?? []).length, 4);
    assert.equal((html.match(/<label class="opt"><input type="radio"/g) ?? []).length, 11);
    assert.equal((html.match(/<label class="opt"><input type="checkbox" name="accounts"/g) ?? []).length, 7);
    assert.match(html, /<input type="file" id="file" class="visually-hidden">\s*<label for="file" class="btn">/);
    assert.doesNotMatch(readFileSync(join(dir, 'check.css'), 'utf8'), /url\(|@import/, 'the page’s own stylesheet loads nothing');
    // Every picture used is one the page carries: no address of a picture, only its own <defs>.
    const ids = new Set([...html.matchAll(/<g id="([\w-]+)"/g)].map((m) => m[1]));
    for (const [, id] of html.matchAll(/<use [^>]*href="#([\w-]+)"/g)) assert.ok(ids.has(id), `#${id}`);
    assert.doesNotMatch(html, /<img|<image|xlink:href/);
    for (const name of ['page.js', 'worker.js', 'lang.js']) {
      const js = readFileSync(join(dir, name), 'utf8');
      assert.doesNotMatch(js, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|importScripts|\beval\(|new Function/, name);
      assert.doesNotMatch(js, /createElement\("canvas"\)|createRoot|react/i, `${name}: nothing of the home page's scripts`);
    }
    // Often opened on a phone by someone in a hurry: what must arrive before it works stays small.
    assert.ok(statSync(join(dir, 'page.js')).size < 125_000, 'page.js');
    assert.ok(Buffer.byteLength(html) < 50_000, 'index.html');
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
