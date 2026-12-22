// The published site: the home page (design "Abismo", web/src/abismo) and, once it is built, the pages beside it, which
// share its fonts, colours and drawings through web/src/shell.
//   npm run web:build   →  web/dist
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { define } from './explain-on.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
/** A module loaded by Node itself (not bundled into this config), so it reads the repository's files as they are. */
const load = (p) => import(pathToFileURL(here(p)).href);
/** The faces of the first screen, by the names of their files in web/src/abismo/fonts. */
const FIRST_FACES = /(^|\/)google-sans-flex-(?:display|text)-[\w-]+\.woff2$/;

// Every number, fact and sentence that belongs to another part of Baitline, read from the repository at build time
// (web/src/abismo/facts.mjs): virtual:repo and virtual:kinds.
function facts() {
  const make = { 'virtual:repo': 'repoFacts', 'virtual:kinds': 'kindsFacts' };
  return {
    name: 'baitline-facts',
    resolveId: (id) => (make[id] ? `\0${id}` : null),
    async load(id) {
      const f = id.startsWith('\0') && make[id.slice(1)];
      return f ? `export default ${JSON.stringify((await load('./src/abismo/facts.mjs'))[f]())}` : null;
    },
  };
}

// The page before its script, and without it (web/src/abismo/first/html.mjs): the first screen in both languages, the
// small script in <head> that shows one of them before anything is painted, and what a visitor without scripts reads.
function firstScreen() {
  return {
    name: 'baitline-first-screen',
    async buildStart() {
      if (this.meta.watchMode) return;
      const { headScript } = await load('./src/abismo/first/html.mjs');
      this.emitFile({ type: 'asset', name: 'lang.js', source: await headScript() });
    },
    transformIndexHtml: {
      order: 'post',
      async handler(html, { bundle }) {
        const { firstHtml } = await load('./src/abismo/first/html.mjs');
        const lang = Object.keys(bundle ?? {}).find((f) => /^static\/lang-[\w-]+\.js$/.test(f));
        if (bundle && !lang) throw new Error('the script that picks the language is missing from the build');
        return firstHtml(html, { lang: lang && `./${lang}` });
      },
    },
  };
}

// The first screen's two faces come with the HTML, so the headline never changes shape. The other face (commands and
// the character art) loads when something needs it.
function preloadFirstFonts() {
  return {
    name: 'baitline-preload-first-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html, ctx) => ({
        html,
        tags: Object.keys(ctx.bundle ?? {})
          .filter((f) => FIRST_FACES.test(f))
          .map((f) => ({ tag: 'link', attrs: { rel: 'preload', href: `./${f}`, as: 'font', type: 'font/woff2', crossorigin: '' }, injectTo: 'head' })),
      }),
    },
  };
}

// The pages beside the home page: the 404 (site/not-found.html → dist/404.html, which Vercel serves at any missing
// address), /demo (the extension's real scripts on a page that imitates a YouTube video) and /week (the lure of the week as
// an A4 sheet). web/pages.mjs writes them once the home page is there, with the frame they share (web/src/shell).
// /check is written after the build, by web/check-page.mjs.
function extraPages() {
  return {
    name: 'baitline-pages',
    apply: 'build',
    async writeBundle(options) {
      copyFileSync(here('./site/not-found.html'), join(options.dir, '404.html'));
      const { buildPages } = await load('./pages.mjs');
      await buildPages(options.dir);
    },
  };
}

export default defineConfig({
  root: here('./site'),
  base: './',
  publicDir: here('./public'),
  define, // whether "Explain it to me" is offered
  plugins: [react(), facts(), firstScreen(), preloadFirstFonts(), extraPages()],
  server: { port: 5191, fs: { allow: [here('..')] } },
  build: {
    outDir: here('./dist'),
    emptyOutDir: true,
    assetsDir: 'static',
    assetsInlineLimit: 0, // no data: URLs, so the CSP can stay strict
    modulePreload: { polyfill: false }, // every browser that runs these modules knows modulepreload
  },
});
