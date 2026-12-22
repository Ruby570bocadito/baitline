// The frame of the pages beside the home page (web/src/shell) and the static files that use it: /check, /week, /demo, the
// privacy policy and the 404. Its stylesheet is the home page's own tokens and drawings plus the header and footer, and
// loads only the site's fonts; every page keeps the site's policy (no inline script or style, no data: address, nothing
// from another site), is in both languages, and never says where or how old the author is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PAL_BOX, PAL_LAMP } from '../web/src/abismo/art/pal.js';
import { footer, header, writeShell } from '../web/src/shell/shell.mjs';

const ROOT = join(import.meta.dirname, '..');
const read = (...p: string[]) => readFileSync(join(ROOT, ...p), 'utf8');
const inTemp = (fn: (out: string) => void) => {
  const out = mkdtempSync(join(tmpdir(), 'baitline-shell-'));
  try {
    fn(out);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
};

test('the stylesheet carries the home page’s tokens and loads only fonts that are in the built site', () => {
  inTemp((out) => {
    const { css: address, fonts } = writeShell(out);
    const css = readFileSync(join(out, address), 'utf8');
    for (const token of ['--ground', '--ink', '--lamp', '--trap', '--w1', '--w6', '--font', '--float', '--s-h1']) assert.match(css, new RegExp(`${token}:`), token);
    // The three colours that mean something are the home page's.
    const base = read('web', 'src', 'abismo', 'styles', 'base.css');
    for (const token of ['--lamp', '--trap', '--ink', '--ground']) assert.equal(new RegExp(`${token}: (#\\w+)`).exec(css)?.[1], new RegExp(`${token}: (#\\w+)`).exec(base)?.[1], token);
    const urls = [...css.matchAll(/url\(\s*['"]?([^'")]+)/g)].map((m) => m[1]);
    assert.ok(urls.length >= 3);
    for (const u of urls) assert.ok(u.startsWith('/static/') && existsSync(join(out, u)), u);
    assert.deepEqual([...new Set(urls)].sort(), Object.values(fonts).sort());
    assert.doesNotMatch(css, /@import|data:/);
  });
});

test('the pages written by hand get the fonts of the build in their head, once', () => {
  inTemp((out) => {
    writeFileSync(join(out, 'privacy.html'), read('web', 'public', 'privacy.html'));
    writeFileSync(join(out, '404.html'), read('web', 'site', 'not-found.html'));
    const { fonts } = writeShell(out);
    writeShell(out);
    for (const page of ['privacy.html', '404.html']) {
      const html = readFileSync(join(out, page), 'utf8');
      assert.deepEqual([...html.matchAll(/<link rel="preload" href="([^"]+)" as="font" type="font\/woff2" crossorigin>/g)].map((m) => m[1]), [fonts.display, fonts.text], page);
      assert.ok(html.indexOf('rel="preload"') < html.indexOf('rel="stylesheet"'), page);
    }
  });
});

test('a font the home page already serves is used, not written twice', () => {
  inTemp((out) => {
    mkdirSync(join(out, 'static'));
    writeFileSync(join(out, 'static', 'google-sans-flex-text-Ab_12-xY.woff2'), 'the home page’s copy');
    const { fonts } = writeShell(out);
    assert.equal(fonts.text, '/static/google-sans-flex-text-Ab_12-xY.woff2');
    assert.equal(readdirSync(join(out, 'static')).filter((f) => f.startsWith('google-sans-flex-text-')).length, 1);
    assert.deepEqual(writeShell(out).fonts, fonts, 'written again, the same addresses');
  });
});

test('header and footer: both languages, no address but the site’s own and the repository', () => {
  for (const html of [header({ here: '/check' }), footer({ here: '/week', first: [['/#help', { en: 'Help', es: 'Ayuda' }]] })]) {
    assert.equal((html.match(/data-l="en"/g) ?? []).length, (html.match(/data-l="es"/g) ?? []).length);
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) assert.match(href, /^(\/|#|https:\/\/github\.com\/Ruby570bocadito\/baitline)/, href);
    assert.doesNotMatch(html, /\sstyle=|<script|\son\w+=/);
  }
  assert.match(header({ here: '/check' }), /href="\/check" aria-current="page"/);
  assert.doesNotMatch(footer({ here: '/week' }), /href="\/week"/, 'no link to the page one is on');
  // Each language's link to the policy opens it in that language.
  assert.match(footer(), /<a data-l="es" lang="es" href="\/privacy\.html#es">/);
});

test('the fish’s lamp is where the light of /check starts', () => {
  const m = /const FISH = \{ w: (\d+), h: (\d+), lamp: \[(\d+), (\d+)\] \}/.exec(read('web', 'src', 'check', 'scene.js'));
  assert.deepEqual(m?.slice(1).map(Number), [PAL_BOX[2], PAL_BOX[3], ...PAL_LAMP]);
});

test('the static pages keep the site’s policy, and nobody’s age or city is in any of them', () => {
  const pages: Record<string, string> = { 'privacy.html': read('web', 'public', 'privacy.html'), '404': read('web', 'site', 'not-found.html') };
  for (const [name, html] of Object.entries(pages)) {
    assert.doesNotMatch(html, /<script|<style|\sstyle=|\son\w+=|javascript:|(?<!-)data:/i, name);
    assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]), ['/shell/shell.css', name === '404' ? '/404.css' : '/privacy.css'], name);
    for (const [, src] of html.matchAll(/\ssrc="([^"]+)"/g)) assert.match(src, /^\//, src);
  }
  for (const css of ['privacy.css', '404.css']) assert.doesNotMatch(read('web', 'public', css), /url\(|@import/, css);
  // The way home from a missing address, in each language.
  assert.match(pages['404'], /<a class="btn" href="\/">/);
  assert.match(pages['404'], /<a class="btn" href="\/\?lang=es" lang="es">/);
  const all = [...Object.values(pages), read('web', 'src', 'shell', 'shell.mjs'), read('web', 'check-page.mjs'), read('web', 'pages.mjs'), read('web', 'og', 'og.html')];
  for (const text of all) assert.doesNotMatch(text, /M[áa]laga|\b17[- ](?:year|años)|, 17\b/i);
});

test('the policy shows one language at a time, chosen by the address, and both where a browser cannot', () => {
  const css = read('web', 'public', 'privacy.css');
  assert.match(css, /html:has\(#es:target, #es :target\) #es \{ display: contents; \}/);
  assert.match(css, /@supports not selector\(:has\(a\)\) \{\s*main, #en, #es \{ display: block; \}/);
  // Nothing in the page points at a part of no language: it would turn the Spanish page English.
  const html = read('web', 'public', 'privacy.html');
  for (const [, id] of html.matchAll(/href="#([\w-]+)"/g)) {
    assert.match(id, /^(en|es)(-|$)/, id);
    assert.ok(html.includes(`id="${id}"`), id);
  }
});

test('the pictures of the site: the share image, the favicon and its copies', () => {
  const png = readFileSync(join(ROOT, 'web', 'public', 'og.png'));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.ok(png.length < 120_000, `${png.length} bytes`);
  const touch = readFileSync(join(ROOT, 'web', 'public', 'apple-touch-icon.png'));
  assert.deepEqual([touch.readUInt32BE(16), touch.readUInt32BE(20)], [180, 180]);
  const ico = readFileSync(join(ROOT, 'web', 'public', 'favicon.ico'));
  assert.deepEqual([ico.readUInt16LE(2), ico.readUInt16LE(4), ico[6], ico[22]], [1, 2, 32, 16]);
  const svg = read('web', 'public', 'favicon.svg');
  assert.ok(statSync(join(ROOT, 'web', 'public', 'favicon.svg')).size < 600);
  assert.doesNotMatch(svg, /<style|style=|<script|href/, 'it looks the same wherever it is drawn');
  // Its lamp is the bait's yellow and its hook is Baitline's white, on water light enough for a dark tab.
  assert.match(svg, /stroke="#FFFFFF"/);
  assert.match(svg, /fill="#FFCF3F"/);
});
