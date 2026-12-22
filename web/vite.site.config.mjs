// The published site: the home page (design "Abismo", web/src/abismo) and, once it is built, the pages beside it.
//   npm run web:build   →  web/dist
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
/** A module loaded by Node itself (not bundled into this config), so it reads the repository's files as they are. */
const load = (p) => import(pathToFileURL(here(p)).href);
/** The faces of the first screen, by the names of their files in web/src/abismo/fonts. */
const FIRST_FACES = /(^|\/)google-sans-flex-(?:display|text)-[\w-]+\.woff2$/;
const ARCHIVO = /(^|\/)archivo-latin-standard-normal-[\w-]+\.woff2$/;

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

// The 404 page (site/not-found.html → dist/404.html, which Vercel serves at any missing address): the site's own
// stylesheet and first font, by their hashed names, so it looks like the site without a script or a style of its own.
function notFoundPage() {
  return {
    name: 'baitline-404',
    apply: 'build',
    writeBundle(options, bundle) {
      const files = Object.keys(bundle);
      const css = files.find((f) => /^static\/index-[\w-]+\.css$/.test(f));
      const font = files.find((f) => FIRST_FACES.test(f) && f.includes('-display-'));
      if (!css || !font) throw new Error('404 page: the site stylesheet or its headline font is missing from the build');
      const html = readFileSync(here('./site/not-found.html'), 'utf8').replace('"%CSS%"', `"/${css}"`).replace('"%FONT%"', `"/${font}"`);
      writeFileSync(join(options.dir, '404.html'), html);
    },
  };
}

// The pages beside the site, /demo (the extension's real scripts on a page that imitates a YouTube video) and /week (the
// lure of the week as an A4 sheet): web/pages.mjs writes them into dist once the site is there. They and /check
// (web/check-page.mjs) are still set in Archivo and Space Mono, which the home page no longer uses: the two files are
// put in static/ under the names those builders look for.
function extraPages() {
  return {
    name: 'baitline-pages',
    apply: 'build',
    generateBundle() {
      for (const p of ['@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2', '@fontsource/space-mono/files/space-mono-latin-400-normal.woff2']) {
        this.emitFile({ type: 'asset', name: p.split('/').at(-1), source: readFileSync(here(`../node_modules/${p}`)) });
      }
    },
    async writeBundle(options, bundle) {
      const font = Object.keys(bundle).find((f) => ARCHIVO.test(f));
      if (!font) throw new Error('/demo and /week: the Archivo font is missing from the build');
      const { buildPages } = await load('./pages.mjs');
      await buildPages(options.dir, { font: `/${font}` });
    },
  };
}

export default defineConfig({
  root: here('./site'),
  base: './',
  publicDir: here('./public'),
  plugins: [react(), facts(), firstScreen(), preloadFirstFonts(), notFoundPage(), extraPages()],
  server: { port: 5191, fs: { allow: [here('..')] } },
  build: {
    outDir: here('./dist'),
    emptyOutDir: true,
    assetsDir: 'static',
    assetsInlineLimit: 0, // no data: URLs, so the CSP can stay strict
    modulePreload: { polyfill: false }, // every browser that runs these modules knows modulepreload
  },
});
