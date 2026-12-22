// What the home page's HTML carries before its script, and without it (web/vite.site.config.mjs calls it at build time):
//
//   headScript()       head.js as one small classic script: the language, before anything is painted
//   firstHtml(html)    web/site/index.html with its marks filled in: the title, description and social tags; that script;
//                      the first screen in both languages (screen.jsx); and, for a visitor without scripts, the game as a
//                      list of answers and the kinds of fake download, first in English and then in Spanish
//
// Everything comes from the page's own words (copy.js), the game's cards and web/src/kinds.json. Nothing here may write
// an inline script, a style attribute or a data: address: the site's policy allows none, and test/home.test.ts checks it.
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO, T } from '../copy.js';
import { kindsFacts } from '../facts.mjs';
import { CARDS, NOT_SAFE, reasonOf, split } from '../game/cards.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const SITE = 'https://baitline.vercel.app';
const LANGS = ['en', 'es'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export async function headScript() {
  const out = await build({ entryPoints: [here('../head.js')], bundle: true, write: false, minify: true, format: 'iife', target: ['es2020'], legalComments: 'none', logLevel: 'warning' });
  return out.outputFiles[0].text;
}

/** screen.jsx, compiled for Node and run once. */
async function firstScreen() {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-first-'));
  try {
    const file = join(dir, 'first.cjs');
    await build({ entryPoints: [here('./screen.jsx')], bundle: true, outfile: file, format: 'cjs', platform: 'node', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'warning' });
    return createRequire(import.meta.url)(file).firstScreen();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The title, the description and the social tags. The address is one for both languages, so the tags are in English and
 *  head.js puts the Spanish ones, which wait on <html>, when the page is in Spanish. */
const headTags = () => `<title>${esc(T.title.en)}</title>
  <meta name="description" content="${esc(T.description.en)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Baitline">
  <meta property="og:title" content="${esc(T.title.en)}">
  <meta property="og:description" content="${esc(T.description.en)}">
  <meta property="og:locale" content="en_US">
  <meta property="og:locale:alternate" content="es_ES">
  <meta property="og:url" content="${SITE}/">
  <meta property="og:image" content="${SITE}/og.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${SITE}/og.png">
  <link rel="canonical" href="${SITE}/">`;

const marked = (text, marks) => split(text, marks).map((p) => (p.mark ? `<mark>${esc(p.text)}</mark>` : esc(p.text))).join('');

/** The page without scripts, in one language: how to tell a fake download, the answers of the game and the eight kinds. */
function plain(l, kinds) {
  const G = T.game;
  const cards = CARDS.map(
    (c) => `<li><h3>${marked(c.title[l], c.marks[l])}</h3><p>${marked(c.text[l], c.marks[l])}</p><p><b>${esc(G[c.answer][l])}.</b> ${esc(reasonOf(c, kinds, l))}${c.answer === 'real' ? ` ${esc(NOT_SAFE[l])}` : ''}</p></li>`,
  );
  const list = kinds.map((k) => `<li><h3>${esc(k.name[l])}</h3><p>${esc(k.looksLike[l])}</p><p><b>${esc(T.hook.tell[l])}</b> ${esc(k.tell[l])}</p><p><b>${esc(T.hook.do[l])}</b> ${esc(k.do[l])}</p></li>`);
  return `<section class="plain" lang="${l}">
        ${l === 'en' ? '' : `<h2>${esc(T.hero.h[l].join(' '))}</h2>\n        <p>${esc(T.hero.sub[l])}</p>`}
        <p>${esc(T.plain.needs[l])}</p>
        <h2${l === 'en' ? ' id="game"' : ''}>${esc(G.listTitle[l])}</h2>
        <p>${esc(G.made[l])}.</p>
        <ol>${cards.join('\n        ')}</ol>
        <h2${l === 'en' ? ' id="hook"' : ''}>${esc(T.hook.h[l])}</h2>
        <ul>${list.join('\n        ')}</ul>
        <p><a href="/week">${esc(T.class.go[l])}</a> · <a href="/privacy.html#${l}">${esc(T.foot.privacy[l])}</a> · <a href="${REPO}">${esc(T.foot.code[l])}</a></p>
      </section>`;
}

/** `lang`: the address of the head script; without it (the dev server) head.js is asked for as a module. */
export async function firstHtml(html, { lang } = {}) {
  const { kinds } = kindsFacts();
  const fill = {
    lang: lang ? `<script src="${lang}"></script>` : '<script type="module" src="../src/abismo/head.js"></script>',
    head: headTags(),
    first: await firstScreen(),
    plain: `<noscript>${LANGS.map((l) => plain(l, kinds)).join('\n      ')}</noscript>`,
  };
  const out = html
    .replace('<html ', `<html data-title-es="${esc(T.title.es)}" data-description-es="${esc(T.description.es)}" `)
    .replace(/<!--%(\w+)%-->/g, (mark, name) => {
      if (!(name in fill)) throw new Error(`web/site/index.html: nothing to write at ${mark}`);
      return fill[name];
    });
  for (const name of Object.keys(fill)) if (!html.includes(`<!--%${name}%-->`)) throw new Error(`web/site/index.html lost its <!--%${name}%-->`);
  return out;
}
