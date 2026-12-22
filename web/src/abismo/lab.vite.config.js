// Baitline · V1 Abismo. The page's facts are read from the repository and from the lab at build time and never typed here:
//   @baitline      the repo, read-only (src/signals.ts and src/asks.ts run in the page's checker)
//   virtual:repo   the texts, census numbers, the extension's own words and warning, and the weekly sheet, in EN and ES
//   virtual:kinds  ../tipos.json, each kind with its first two facts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LAB = fileURLToPath(new URL('..', import.meta.url)).replace(/\\/g, '/');
const REPO = LAB.replace(/lab\/$/, 'baitline');
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const load = (p) => import(pathToFileURL(`${REPO}/${p}`).href);

async function repoData() {
  const { C } = await load('web/src/content.js');
  const { SPECIMENS, refang } = await load('web/src/specimens.js');
  const { scoreVideo } = await load('src/signals.ts');
  const { evidence, lureTitleKey } = await load('extension/src/logic.ts');
  const { fillMessage } = await load('web/src/ext-fill.js');
  const { warningModel } = await load('web/src/warning.js');
  const { lureCard } = await load('web/src/week/card.js');
  const claims = json(`${REPO}/data/public/claims.json`);
  const week = json(`${REPO}/data/public/week.json`);
  const locales = { en: json(`${REPO}/extension/_locales/en/messages.json`), es: json(`${REPO}/extension/i18n/es.json`) };
  const both = (f) => ({ en: f('en'), es: f('es') });

  // The extension's warning about a made-up video, worked out with the extension's own code and words. The file host is
  // a real kind of place written defanged, as the site's specimens are; nothing here leads anywhere.
  const example = {
    en: { id: 'example', title: 'FREE Fortnite aimbot 2026 (undetected)', description: 'Download: hxxps://www[.]mediafire[.]com/folder/…\nPassword: 1234\nTurn off your antivirus before you open it' },
    es: { id: 'example', title: 'Aimbot GRATIS para Fortnite 2026 (indetectable)', description: 'Descarga: hxxps://www[.]mediafire[.]com/folder/…\nContraseña: 1234\nDesactiva el antivirus antes de abrirlo' },
  };
  const msg = (lang) => (key, ...subs) => fillMessage(locales, lang, key, ...subs);
  const c = claims.census;
  return {
    census: { date: c.date, seen: c.videosSeen.value, lures: c.lures.value, views: c.viewsOnLures.value, half: c.luresHoldingHalfOfViews.value, set: claims.ships.signalSet },
    evaluation: { sample: claims.evaluation.labels.sample, precision: claims.evaluation.precision, recall: claims.evaluation.recall.value, control: claims.evaluation.controlFalseAlarms },
    texts: { install: C.extension.install, steps: C.extension.steps, noDev: C.extension.noDev, asks: C.tryit.asks, ai: C.footer.ai },
    ext: both((l) => Object.fromEntries(['tagText', 'tagTextShort', 'choiceTitle', 'choiceBack', 'choiceOpen'].map((k) => [k, msg(l)(k)]).concat([['choiceFileHost', msg(l)('choiceFileHost', 'mediafire.com')]]))),
    reasons: both((l) => Object.fromEntries(Object.keys(locales.en).filter((k) => k.startsWith('reason_') || k.startsWith('signal_')).map((k) => [k, msg(l)(k)]))),
    warning: both((l) => warningModel({ scoreVideo, evidence, lureTitleKey, refang, msg: msg(l) }, example[l], true)),
    card: both((l) => lureCard(l, { ...week.lure, weekFrom: week.weekFrom, weekTo: week.weekTo }, SPECIMENS[0])),
  };
}

function kindsData() {
  const t = json(`${LAB}tipos.json`);
  return {
    checkedOn: t.checkedOn,
    kinds: t.types.map((k) => ({ ...k, evidence: k.evidence.slice(0, 2) })),
    audience: t.audience,
  };
}

function facts() {
  const make = { 'virtual:repo': repoData, 'virtual:kinds': kindsData };
  return {
    name: 'baitline-facts',
    resolveId: (id) => (make[id] ? `\0${id}` : null),
    async load(id) {
      const f = make[id.replace('\0', '')];
      return f && id.startsWith('\0') ? `export default ${JSON.stringify(await f())}` : null;
    },
  };
}

// Without scripts the first screen still has its picture: the same drawing, lit, as a plain file (colours written into the
// shapes, because an image cannot read the page's stylesheet).
function stillPicture() {
  return {
    name: 'still-picture',
    apply: 'build',
    async generateBundle() {
      const { ANGLER } = await import(pathToFileURL(fileURLToPath(new URL('./src/art/angler.js', import.meta.url))).href);
      const css = readFileSync(fileURLToPath(new URL('./src/art/art.css', import.meta.url)), 'utf8');
      const lit = Object.fromEntries([.../\.art\.lit \{([^}]+)\}/.exec(css)[1].matchAll(/--([\w-]+): (#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
      const name = { tooth: 'white', 'tooth-s': 'shade', 'rim-lip': 'k5' };
      const svg = ANGLER.replace(/ class="([^"]+)"/g, (_, c) => { const k = c.split(' ').map((x) => lit[name[x] ?? x]).find(Boolean); return k ? ` fill="${k}"` : ''; });
      this.emitFile({ type: 'asset', fileName: 'anglerfish.svg', source: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 960">${svg}</svg>` });
    },
  };
}

// The first screen's two faces come with the HTML, so the headline never changes shape.
function preloadFonts() {
  return {
    name: 'preload-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html, ctx) => ({
        html,
        tags: Object.keys(ctx.bundle ?? {})
          .filter((f) => /google-sans-flex-(display|text)-[\w-]+\.woff2$/.test(f))
          .map((f) => ({ tag: 'link', attrs: { rel: 'preload', href: `./${f}`, as: 'font', type: 'font/woff2', crossorigin: '' }, injectTo: 'head' })),
      }),
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), facts(), stillPicture(), preloadFonts()],
  resolve: { alias: { '@baitline': REPO } },
  server: { port: 4351, strictPort: true, fs: { allow: [LAB, REPO] } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsDir: 'static',
    assetsInlineLimit: 0, // no data: URLs: the site's policy allows only its own files
    modulePreload: { polyfill: false },
    target: 'es2022',
  },
});
