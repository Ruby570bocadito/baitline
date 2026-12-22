// The template finding as a picture in the site's own look: every fish is one of every 100 views on lures, the lit ones
// went to the videos that copy one description, and the anglerfish that hang that same bait are the channels. It is
// drawn from data/public/claims.json alone. No dependencies: the census job on GitHub runs it with Node only
// (dev/readme-census.mjs), and dev/readme-gif.mjs uses it for the PNG of Devpost.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANGLER, ROD_ROOT } from '../web/src/abismo/art/angler.js';
import { r1, rng } from '../web/src/abismo/art/util.js';

const FONTS = fileURLToPath(new URL('../web/src/abismo/fonts/', import.meta.url));

/** The three font files the picture uses: the site's own (SIL Open Font License, its text beside the files). */
export function loadFonts(dir = FONTS) {
  const b64 = (f) => readFileSync(join(dir, f)).toString('base64');
  return { text: b64('google-sans-flex-text.woff2'), display: b64('google-sans-flex-display.woff2'), code: b64('google-sans-code-500.woff2') };
}

const face = (family, data, more) => `@font-face { font-family: '${family}'; src: url(data:font/woff2;base64,${data}) format("woff2"); ${more} }`;
export const fontFaces = (f) => [
  face('Google Sans Flex', f.text, 'font-weight: 400 690;'),
  face('Google Sans Flex', f.display, 'font-weight: 700 900; font-stretch: 100% 125%;'),
  face('Google Sans Code', f.code, 'font-weight: 500;'),
].join('\n');

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Splits text into lines of at most `max` characters. */
function wrap(text, max) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last && last.length + 1 + word.length > max) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines;
}

const W = 1200;
const H = 800;
const M = 48; // the outer margin

/** The bait: one description, drawn as bars of text. Only the white parts change from one copy to the next. */
const CARD = { x: 520, y: 214, w: 252, h: 258 };
/** The shoal's place, to the left of the bait it swims to. */
const SHOAL = { x0: 40, x1: 508, y0: 206, y1: 474 };

/** A hundred fish inside a long leaf that narrows towards the bait, the nearest ones first. */
function shoal() {
  const r = rng(753);
  const { x0, x1, y0, y1 } = SHOAL;
  const mid = (y0 + y1) / 2;
  const half = (u) => ((y1 - y0) / 2) * Math.pow(Math.sin(Math.PI * (0.1 + 0.78 * u)), 0.7);
  let list = [];
  // Rows of fish at a given spacing, kept when they fall inside the leaf; the spacing shrinks until a hundred do.
  for (let k = 44; k > 12; k *= 0.985) {
    list = [];
    for (let y = y0 + k * 0.4, row = 0; y < y1; y += k * 0.7, row++) {
      for (let x = x0 + k * 0.5 + (row % 2) * k * 0.62; x < x1 - k * 0.4; x += k * 1.24) {
        if (Math.abs(y - mid) < half((x - x0) / (x1 - x0)) - k * 0.18) list.push({ x: x + (r() - 0.5) * k * 0.34, y: y + (r() - 0.5) * k * 0.24, k });
      }
    }
    if (list.length >= 100) break;
  }
  const far = (p) => Math.hypot(p.x - (CARD.x + 20), (p.y - mid) * 1.15);
  return list.sort((a, b) => far(a) - far(b)).slice(0, 100).map((p) => ({ ...p, s: r1(p.k * (0.94 + r() * 0.2)), group: Math.floor(r() * 3) }));
}

/** Where each anglerfish goes: in one, two or three columns that fill the same space, the ones behind a little smaller. */
function anglers(count) {
  const shown = Math.min(count, 12);
  const cols = shown <= 3 ? 1 : shown <= 8 ? 2 : 3;
  const rows = Math.ceil(shown / cols);
  const [left, right, top, tall] = [808, 1172, 138, 428];
  const size = Math.min(tall / (0.8 + 0.7 * (rows - 1)), cols === 3 ? 150 : 236);
  const step = rows > 1 ? (tall - 0.8 * size) / (rows - 1) : 0;
  const across = cols > 1 ? (right - left - size * 0.9) / (cols - 1) : 0;
  const x0 = cols > 1 ? left : (left + right - size) / 2 - 20;
  const y0 = rows > 1 ? top : top + (tall - 0.8 * size) / 2;
  const list = Array.from({ length: shown }, (_, i) => {
    const col = i % cols;
    const w = size * (1 - col * 0.1);
    return { x: r1(x0 + col * across), y: r1(y0 + Math.floor(i / cols) * step - (col % 2) * step * 0.45), s: w / 1200, col };
  });
  return { list, more: count - shown };
}

/**
 * docs/img/template.svg: N channels hang the same description, and the share of all the views on lures it holds, with
 * its scope. With `fonts` (from loadFonts) the site's fonts travel inside the SVG, so it looks the same wherever it is
 * shown, GitHub included (an SVG shown as an image may not load fonts from anywhere else).
 */
export function templateSvg(claims, { fonts = null } = {}) {
  const c = claims.census;
  const t = c.mostViewedTemplateShareOfViews;
  const share = (t.value * 100).toFixed(1);
  const when = new Date(c.date);
  const day = when.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const time = when.toISOString().slice(11, 16);
  const n = (v) => v.toLocaleString('en-US');

  const lit = Math.round(t.value * 100);
  const FISH = 'M.5 0Q.18 -.34 -.26 -.05L-.54 -.24L-.46 0L-.54 .24L-.26 .05Q.18 .34 .5 0Z';
  const fish = shoal().map((p, i) => ({ ...p, on: i < lit }));
  const swim = [0, 1, 2].map((g) => `<g class="swim s${g}">${fish.filter((p) => p.group === g).map((p) => `<use href="#fish" class="${p.on ? 'on' : 'off'}" transform="translate(${r1(p.x)} ${r1(p.y)}) scale(${p.s})"/>`).join('')}</g>`).join('\n');

  // The anglerfish, from the back column to the front, each one's rod ending at its own place on the bait's edge.
  const { list, more } = anglers(t.channels);
  const edge = CARD.x + CARD.w;
  const byHeight = [...list].sort((a, b) => a.y - b.y);
  const ends = byHeight.map((_, i) => r1(CARD.y + 34 + ((CARD.h - 68) * (i + 0.5)) / byHeight.length));
  const rods = byHeight
    .map((a, i) => {
      const x = r1(a.x + ROD_ROOT[0] * a.s);
      const y = r1(a.y + ROD_ROOT[1] * a.s);
      return `<path class="rod" d="M${x} ${y}C${r1(x - 12)} ${r1(y - 52 - a.col * 14)} ${r1(edge + (x - edge) * 0.52)} ${ends[i]} ${edge} ${ends[i]}"/>`;
    })
    .join('\n');
  const knots = ends.map((y) => `<circle class="knot" cx="${edge}" cy="${y}" r="6"/>`).join('');
  const heads = [...list]
    .sort((a, b) => b.col - a.col)
    .map((a) => `<use href="#angler" class="${a.col ? 'half' : 'lit'}" transform="translate(${a.x} ${a.y}) scale(${a.s.toFixed(4)})"/>`)
    .join('\n');

  const bar = (x, y, w) => `<rect x="${x}" y="${y - 5}" width="${w}" height="10" rx="5"/>`;
  const slot = (x, y, label) => `<rect class="slot" x="${x}" y="${y - 14}" width="${label.length * 9.6 + 18}" height="28" rx="14"/><text class="code" x="${x + 9}" y="${y + 5.5}">${esc(label)}</text>`;
  const L = CARD.x + 26;
  const row = (i) => CARD.y + 40 + i * 36;
  const text = [bar(L, row(0), 64), bar(L + 74, row(0), 44), bar(L + 128, row(0), 70), bar(L, row(1), 80), slot(L + 92, row(1), '[link]'), bar(L, row(2), 58), slot(L + 70, row(2), '[password]'), bar(L, row(3), 46), slot(L + 58, row(3), '[number]'), bar(L, row(4), 92), bar(L + 102, row(4), 62), bar(L, row(5), 40), bar(L + 50, row(5), 104)].join('');

  const two = t.topTwoChannels && t.channels > 2 ? ` Two of its ${t.channels} channels hold ${Math.round(t.topTwoChannels.share * 100)}% of its views.` : '';
  const scope = wrap(
    `Census of ${day}, ${time} UTC: ${n(c.videosSeen.value)} videos from ${c.searches} YouTube searches for free cheats, published in the ${c.windowDays} days before. Baitline flagged ${n(c.lures.value)} of them as lures: its own verdict (signal set ${c.signalSet}), not confirmed malware. ${share}% is the share of the views on those ${n(c.lures.value)} lures held by the most-viewed description that 2 or more channels share, compared with links, numbers and passwords removed (MinHash of 5-word shingles, similarity of 0.5 or more).${two} Source: data/public/claims.json, census.mostViewedTemplateShareOfViews.`,
    150,
  );
  const scopeY = H - 30 - (scope.length - 1) * 21;
  const title = ['One copied description', `holds ${t.value >= 0.5 ? 'most' : `${Math.round(t.value * 100)}%`} of the views`];

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title desc">
<title id="title">${t.channels} channels, 1 description template, ${share}% of all the views on lures</title>
<desc id="desc">${esc(scope.join(' '))}</desc>
<style>
${fonts ? `${fontFaces(fonts)}\n` : ''}text { font-family: 'Google Sans Flex', 'Segoe UI', Arial, sans-serif; }
.big { font-weight: 800; font-stretch: 104%; fill: #F2F6F7; }
.code { font-family: 'Google Sans Code', Consolas, monospace; font-weight: 500; font-size: 16px; fill: #06141B; }
.small { font-weight: 430; font-size: 17px; fill: #F2F6F7; }
.scope { font-weight: 430; font-size: 15px; fill: #B4CBD2; }
.lit { --k1: #0B2C38; --k2: #1F6374; --k3: #2F8294; --k4: #57A9B8; --k5: #8FD0DA; --k6: #C9ECF0; --rim: #57A9B8; --mouth: #3B141C; --tongue: #FF7A6B; --tongue-s: #D9564D; --white: #F2F6F7; --shade: #B5D3DA; --black: #06141B; }
.half { --k1: #0A222D; --k2: #14404D; --k3: #1A4F5E; --k4: #256473; --k5: #33788A; --k6: #4C93A3; --rim: #256473; --mouth: #0A1C25; --tongue: #5C3A40; --tongue-s: #4A2E35; --white: #6FA7B3; --shade: #4C8493; --black: #071821; }
.k1 { fill: var(--k1) } .k2 { fill: var(--k2) } .k3 { fill: var(--k3) } .k4 { fill: var(--k4) } .k5 { fill: var(--k5) } .k6 { fill: var(--k6) }
.rim { fill: var(--rim) } .mouth { fill: var(--mouth) } .tongue { fill: var(--tongue) } .tongue-s { fill: var(--tongue-s) }
.tooth, .white { fill: var(--white) } .tooth-s, .shade { fill: var(--shade) } .black { fill: var(--black) }
.on { fill: #8FD0DA } .off { fill: #1B4C5A } .rod { fill: none; stroke: #57A9B8; stroke-width: 3; stroke-linecap: round } .knot { fill: #06141B; stroke: #57A9B8; stroke-width: 3 }
.lines { fill: #C9971B } .slot { fill: #F2F6F7 }
@media (prefers-reduced-motion: no-preference) {
  .swim { animation: swim 3.6s ease-in-out infinite alternate } .s1 { animation-delay: -1.3s } .s2 { animation-delay: -2.5s }
  @keyframes swim { from { transform: translate(-3px, 1.5px) } to { transform: translate(4px, -1.5px) } }
}
</style>
<defs>
<path id="fish" d="${FISH}"/>
<g id="angler">${ANGLER.trim()}</g>
</defs>
<rect width="${W}" height="${H}" fill="#06141B"/>
<circle cx="${CARD.x + CARD.w / 2}" cy="${CARD.y + CARD.h / 2}" r="216" fill="#0A222D"/>
<circle cx="${CARD.x + CARD.w / 2}" cy="${CARD.y + CARD.h / 2}" r="176" fill="#0F3340"/>
<g class="big" font-size="62" letter-spacing="-2">
<text x="${M - 3}" y="88">${title[0]}</text>
<text x="${M - 3}" y="150">${title[1]}</text>
</g>
${swim}
${rods}
${heads}
<rect x="${CARD.x}" y="${CARD.y}" width="${CARD.w}" height="${CARD.h}" rx="26" fill="#FFCF3F"/>
<g class="lines">${text}</g>
${knots}
<g class="big">
<text x="${M - 4}" y="574" font-size="104" letter-spacing="-4">${share}%</text>
<text x="${M}" y="614" font-size="30" letter-spacing="-0.6">of all the views on lures</text>
<text x="${CARD.x}" y="614" font-size="30" letter-spacing="-0.6">1 description</text>
<text x="846" y="614" font-size="30" letter-spacing="-0.6">${t.channels} channels</text>
</g>
<g class="small">
<text x="${M}" y="641">${n(c.viewsOnLures.value)} views, not people. One fish is 1 view in 100.</text>
<text x="${CARD.x}" y="641">${t.videos} videos; only the white parts change</text>
<text x="846" y="641">never named${more > 0 ? ` (${list.length} drawn here)` : ''}</text>
</g>
<g class="scope">
${scope.map((line, i) => `<text x="${M}" y="${scopeY + i * 21}">${esc(line)}</text>`).join('\n')}
</g>
</svg>
`;
}
