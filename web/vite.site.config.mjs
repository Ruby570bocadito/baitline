// The published site (version A · Buoy).
//   npm run web:build   →  web/dist
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const ARCHIVO = /(^|\/)archivo-latin-standard-normal-[\w-]+\.woff2$/;

// The 404 page (site/not-found.html → dist/404.html, which Vercel serves at any missing address): the site's own
// stylesheet and first font, by their hashed names, so it looks like the site without a script or a style of its own.
function notFoundPage() {
  return {
    name: 'baitline-404',
    apply: 'build',
    writeBundle(options, bundle) {
      const files = Object.keys(bundle);
      const css = files.find((f) => /^static\/index-[\w-]+\.css$/.test(f));
      const font = files.find((f) => ARCHIVO.test(f));
      if (!css || !font) throw new Error('404 page: the site stylesheet or the Archivo font is missing from the build');
      const html = readFileSync(here('./site/not-found.html'), 'utf8').replace('"%CSS%"', `"/${css}"`).replace('"%FONT%"', `"/${font}"`);
      writeFileSync(join(options.dir, '404.html'), html);
    },
  };
}

// The first screen's text is set in Archivo (latin subset): fetch it with the HTML instead of after the script has
// drawn the page, so the first layout already has it and the page is not laid out a second time when it arrives.
// Only this face: Space Mono and the other subsets load when (and if) something below needs them.
function preloadFirstFont() {
  return {
    name: 'baitline-preload-first-font',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const font = Object.keys(ctx.bundle ?? {}).find((f) => ARCHIVO.test(f));
        if (!font) return html;
        return { html, tags: [{ tag: 'link', attrs: { rel: 'preload', href: `./${font}`, as: 'font', type: 'font/woff2', crossorigin: '' }, injectTo: 'head' }] };
      },
    },
  };
}

export default defineConfig({
  root: here('./site'),
  base: './',
  publicDir: here('./public'),
  plugins: [react(), preloadFirstFont(), notFoundPage()],
  server: { port: 5191, fs: { allow: [here('..')] } },
  build: {
    outDir: here('./dist'),
    emptyOutDir: true,
    assetsDir: 'static',
    assetsInlineLimit: 0, // no data: URLs, so the CSP can stay strict
    modulePreload: { polyfill: false }, // every browser that runs these modules knows modulepreload
  },
});
