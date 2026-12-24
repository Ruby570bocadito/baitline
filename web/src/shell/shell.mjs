// The frame every page beside the home page shares (/check, /week, /demo, the privacy policy and the 404): one
// stylesheet, the fonts, a static header and footer, the companion fish and Baitline's hook. Plain Node at build time;
// nothing here runs in the browser.
//
// The look has one source, the home page's own files in web/src/abismo, read here and never copied by hand:
//   styles/base.css   colours, type, buttons, links and focus, taken whole
//   art/art.css       the colours of the drawings
//   art/pal.js        the fish
//   fonts/            the font files. The built home page already serves them from /static under a hashed name: those are
//                     used if they are there, so a visitor downloads each one once; if not, they are written there.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAL, PAL_BOX, pal } from '../abismo/art/pal.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ABISMO = join(HERE, '..', 'abismo');
export const SITE = 'https://baitline.vercel.app';
export const REPO = 'https://github.com/Ruby570bocadito/baitline';
export const LANGS = ['en', 'es'];

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const pick = (v, lang) => (v == null ? '' : typeof v === 'string' ? v : (v[lang] ?? v.en));
/** A text in both languages; the shell's stylesheet shows the one marked on <html> before the page is drawn. */
export const both = (v) => LANGS.map((l) => `<span data-l="${l}" lang="${l}">${esc(pick(v, l))}</span>`).join('');

export const W = {
  skip: { en: 'Skip to the content', es: 'Saltar al contenido' },
  pages: { en: 'Pages', es: 'Páginas' },
  lang: { en: 'Language', es: 'Idioma' },
  is: { en: 'Is it bait?', es: '¿Es un cebo?' },
  check: { en: 'Already downloaded it?', es: '¿Ya lo has descargado?' },
  demo: { en: 'Try the extension', es: 'Prueba la extensión' },
  week: { en: 'For class', es: 'Para clase' },
  phone: { en: 'On your phone', es: 'En tu móvil' },
  privacy: { en: 'Privacy', es: 'Privacidad' },
  code: { en: 'Code on GitHub', es: 'Código en GitHub' },
  not: { en: 'Baitline is not an antivirus: keep yours on.', es: 'Baitline no es un antivirus: deja el tuyo encendido.' },
  made: { en: 'Made by Rafa (Ruby570bocadito) for Cosmo Hacks 2026.', es: 'Hecho por Rafa (Ruby570bocadito) para Cosmo Hacks 2026.' },
};

// --- the files -------------------------------------------------------------------------------------------------------

const FONTS = { text: 'google-sans-flex-text', display: 'google-sans-flex-display', code: 'google-sans-code-500' };

/** The address of each font file in the built site: the home page's own copy, or one written beside it. */
function fontFiles(out) {
  const dir = join(out, 'static');
  mkdirSync(dir, { recursive: true });
  const there = readdirSync(dir);
  return Object.fromEntries(
    Object.entries(FONTS).map(([key, name]) => {
      const built = there.find((f) => new RegExp(`^${name}-[\\w-]{6,12}\\.woff2$`).test(f));
      if (built) return [key, `/static/${built}`];
      const bytes = readFileSync(join(ABISMO, 'fonts', `${name}.woff2`));
      const file = `${name}-${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.woff2`;
      writeFileSync(join(dir, file), bytes);
      return [key, `/static/${file}`];
    }),
  );
}

/** The home page's base stylesheet with the fonts at their addresses in the site. Fails if a font is not one we ship. */
function baseCss(fonts) {
  const css = readFileSync(join(ABISMO, 'styles', 'base.css'), 'utf8').replace(/url\('\.\.\/fonts\/([\w-]+)\.woff2'\)/g, (_, name) => {
    const key = Object.keys(FONTS).find((k) => FONTS[k] === name);
    if (!key) throw new Error(`shell: web/src/abismo/styles/base.css asks for the font ${name}, which the shell does not know`);
    return `url('${fonts[key]}')`;
  });
  for (const f of Object.values(fonts)) if (!css.includes(f)) throw new Error(`shell: web/src/abismo/styles/base.css no longer uses ${f}`);
  return css;
}

/** The colours of the drawings: the tones of a creature (lit, dark, on a bright ground…) and the fish's own. */
export const artCss = () => readFileSync(join(ABISMO, 'art', 'art.css'), 'utf8');

/** The faces of a first screen, asked for with the page, so its words do not change shape (or place) when they arrive. */
const preloads = (fonts) => [fonts.display, fonts.text].map((f) => `  <link rel="preload" href="${f}" as="font" type="font/woff2" crossorigin>`).join('\n');

/** The pages written by hand, which the site's build copies as they are. The fonts' names change with their content, so
 *  they are put in here; a link to a part of the policy needs them, or the text moves after the browser has gone to it. */
const BY_HAND = ['privacy.html', '404.html'];
function preloadByHand(out, fonts) {
  const sheet = '  <link rel="stylesheet" href="/shell/shell.css">';
  for (const page of BY_HAND.map((p) => join(out, p)).filter((p) => existsSync(p))) {
    const html = readFileSync(page, 'utf8').replace(/^ *<link rel="preload" [^>]*as="font"[^>]*>\r?\n/gm, '');
    if (!html.includes(sheet)) throw new Error(`shell: ${page} does not use /shell/shell.css`);
    writeFileSync(page, html.replace(sheet, () => `${preloads(fonts)}\n${sheet}`));
  }
}

/** Writes /shell/shell.css and the fonts into the built site; returns their addresses. Safe to call more than once. */
export function writeShell(out) {
  const fonts = fontFiles(out);
  const css = `${baseCss(fonts)}\n${artCss()}\n${readFileSync(join(HERE, 'shell.css'), 'utf8')}`;
  for (const [, url] of css.matchAll(/url\(\s*['"]?([^'")]*)/g)) if (!Object.values(fonts).includes(url)) throw new Error(`shell: the stylesheet may load only the site’s own fonts, not ${url}`);
  if (/@import/.test(css)) throw new Error('shell: a stylesheet with an @import');
  mkdirSync(join(out, 'shell'), { recursive: true });
  writeFileSync(join(out, 'shell', 'shell.css'), squeeze(css));
  preloadByHand(out, fonts);
  return { css: '/shell/shell.css', fonts };
}

/** A stylesheet without its comments and indentation (the site is served compressed; this saves the words). */
export const squeeze = (css) =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/^\n+|\n+$/g, '') + '\n';

// --- the parts of a page ---------------------------------------------------------------------------------------------

/**
 * The head of a page: title and description in English (the page's first script swaps the title), the icon, the share
 * image, the two faces of the first screen and the stylesheets. `more`: other lines only one page needs.
 */
export function head({ path, title, description, shell, css = [], script, more = [] }) {
  return `<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title.en)}</title>
  <meta name="description" content="${esc(description.en)}">
  <meta name="theme-color" content="#06141B">
  <meta name="referrer" content="strict-origin">
  <link rel="canonical" href="${SITE}${path}">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${esc(title.en)}">
  <meta property="og:description" content="${esc(description.en)}">
  <meta property="og:url" content="${SITE}${path}">
  <meta property="og:image" content="${SITE}/og.png">
  <meta name="twitter:card" content="summary_large_image">
${more.map((line) => `  ${line}\n`).join('')}${preloads(shell.fonts)}
${[shell.css, ...css].map((href) => `  <link rel="stylesheet" href="${href}">`).join('\n')}${script ? `\n  <script src="${script}"></script>` : ''}
</head>`;
}

/** Baitline's hook, as on the home page (web/src/abismo/ui.jsx): its eye is the anglerfish's lamp. */
export const hook = (cls = '') =>
  `<svg class="hook${cls ? ` ${cls}` : ''}" viewBox="8 2 44 56" aria-hidden="true" focusable="false"><path d="M39 20v22c0 13-20 13-20 0v-6l8 7" fill="none" stroke="currentColor" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/><circle class="hook-eye" cx="39" cy="14" r="7.5"/></svg>`;

const tight = (svg) => svg.replace(/>\s+</g, '><').trim();
/** A drawing of web/src/abismo/art (or web/src/check/art.js) as inline SVG: classes only, no style attribute. */
export const art = (box, svg, { tone = 'lit', cls = '', label } = {}) =>
  `<svg class="art ${tone}${cls ? ` ${cls}` : ''}" viewBox="${box.join(' ')}" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'} focusable="false">${tight(svg)}</svg>`;

/** The companion with one face, or with every face (mood picks the one shown; a script can change data-mood). */
export const fish = (mood, { every = false, cls = '' } = {}) =>
  `<svg class="fish${cls ? ` ${cls}` : ''}" viewBox="${PAL_BOX.join(' ')}" data-mood="${mood}" aria-hidden="true" focusable="false">${tight(every ? PAL : pal(mood))}</svg>`;

// The group's name is the visible language's word only: the label is visually hidden, not hidden, so the other
// language's word (display: none) stays out of the name.
export const langSwitch = () => `<div class="lang" role="group" aria-labelledby="lang-label">
        <span id="lang-label" class="visually-hidden">${both(W.lang)}</span>
        <button type="button" data-set-lang="en" lang="en" aria-pressed="false">EN</button><button type="button" data-set-lang="es" lang="es" aria-pressed="false">ES</button>
      </div>`;

const link = (href, words, here) => `<a href="${href}"${here ? ' aria-current="page"' : ''}>${both(words)}</a>`;

/**
 * The header: the name, three pages, the language and, if the page has one, its own action.
 * @param {{ here?: string, extra?: string, langs?: string }} [options]
 */
export const header = ({ here = '', extra = '', langs = langSwitch() } = {}) => `<header class="top">
    <a class="btn skip" href="#main">${both(W.skip)}</a>
    <div class="wrap">
      <a class="brand" href="/">${hook()}Baitline</a>
      <nav aria-labelledby="pages-label"><span id="pages-label" class="visually-hidden">${both(W.pages)}</span><ul>
        <li>${link('/#check', W.is)}</li><li>${link('/check', W.check, here === '/check')}</li><li>${link('/week', W.week, here === '/week')}</li>
      </ul></nav>
      ${langs}${extra ? `\n      ${extra}` : ''}
    </div>
  </header>`;

/**
 * The footer: where to go next, and what Baitline is not. `first` are the page's own links, before the common ones.
 * @param {{ first?: [string, { en: string, es: string }][], here?: string }} [options]
 */
export const footer = ({ first = [], here = '' } = {}) => {
  const links = [
    ...first.map(([href, words]) => link(href, words)),
    ...[['/#check', W.is], ['/check', W.check], ['/app', W.phone], ['/week', W.week], ['/demo', W.demo]].filter(([href]) => href !== here).map(([href, words]) => link(href, words)),
    ...LANGS.map((l) => `<a data-l="${l}" lang="${l}" href="/privacy.html#${l}">${esc(W.privacy[l])}</a>`).slice(0, 2),
    `<a href="${REPO}" rel="noreferrer">${both(W.code)}</a>`,
  ];
  // The two privacy links are one item: only the one in the page's language shows, and it opens the policy in it.
  const items = [...links.slice(0, -3), links.slice(-3, -1).join(''), links.at(-1)];
  return `<footer class="shell-foot">
    <div class="wrap">
      <a class="brand" href="/">${hook()}Baitline</a>
      <ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>
      <p>${both(W.not)} ${both(W.made)}</p>
    </div>
  </footer>`;
};
