// The template finding as a picture, drawn from data/public/claims.json alone. No dependencies: the census job on
// GitHub runs it with Node only (dev/readme-census.mjs), and dev/readme-gif.mjs uses it for the PNG of Devpost.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FONTS = fileURLToPath(new URL('../docs/img/fonts/', import.meta.url));

/** The three font files the picture uses (copies of the site's, SIL Open Font License: docs/img/fonts/LICENSE-*). */
export function loadFonts(dir = FONTS) {
  const b64 = (f) => readFileSync(join(dir, f)).toString('base64');
  return {
    archivo: b64('archivo-latin-wdth-normal.woff2'),
    mono400: b64('space-mono-latin-400-normal.woff2'),
    mono700: b64('space-mono-latin-700-normal.woff2'),
  };
}

function fontStyle(f) {
  return `<style>
@font-face { font-family: Archivo; src: url(data:font/woff2;base64,${f.archivo}) format("woff2"); font-weight: 100 900; font-stretch: 62% 125%; }
@font-face { font-family: 'Space Mono'; src: url(data:font/woff2;base64,${f.mono400}) format("woff2"); font-weight: 400; }
@font-face { font-family: 'Space Mono'; src: url(data:font/woff2;base64,${f.mono700}) format("woff2"); font-weight: 700; }
</style>
`;
}

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Splits text into lines of at most `max` characters (the scope line is monospace, so characters measure width). */
function wrap(text, max) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last && last.length + 1 + word.length > max) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines;
}

/**
 * docs/img/template.svg: N channels → 1 description template → its share of all the views on lures, with its scope.
 * With `fonts` (from loadFonts) the site's fonts travel inside the SVG, so it looks the same wherever it is shown,
 * GitHub included (an SVG shown as an image may not load fonts from anywhere else).
 */
export function templateSvg(claims, { fonts = null } = {}) {
  const c = claims.census;
  const t = c.mostViewedTemplateShareOfViews;
  const share = (t.value * 100).toFixed(1);
  const when = new Date(c.date);
  const day = when.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const time = when.toISOString().slice(11, 16);
  const n = (v) => v.toLocaleString('en-US');
  const DISPLAY = `Archivo, 'Archivo Variable', Arial, Helvetica, sans-serif`;
  const MONO = `'Space Mono', Consolas, 'Courier New', monospace`;
  const W = 1200;
  const H = 800;

  // Left: one avatar per channel, faceless (channels are never named), fanning into the template card.
  const cardX = 330;
  const cardY = 262;
  const cardW = 330;
  const cardH = 236;
  const mid = cardY + cardH / 2;
  const step = Math.min(52, 290 / Math.max(1, t.channels - 1));
  const ys = Array.from({ length: t.channels }, (_, i) => mid + (i - (t.channels - 1) / 2) * step);
  const ax = 108;
  const fans = ys.map((y) => `<path d="M${ax + 20} ${y} C ${ax + 120} ${y}, ${cardX - 110} ${mid}, ${cardX - 6} ${mid}" fill="none" stroke="#ff5a1f" stroke-width="2" opacity="0.75"/>`).join('');
  const avatars = ys
    .map((y) => `<g><circle cx="${ax}" cy="${y}" r="20" fill="#1a1a1a" stroke="#c6c4bf" stroke-width="1.5"/><circle cx="${ax}" cy="${y - 5}" r="6.5" fill="#6b6a66"/><path d="M${ax - 11} ${y + 13} a11 9 0 0 1 22 0 z" fill="#6b6a66"/></g>`)
    .join('');

  // Middle: a description drawn as bars of text; only the orange parts change from one copy to the next.
  const bar = (x, y, w) => `<rect x="${x}" y="${y - 9}" width="${w}" height="10" rx="2" fill="#4a4946"/>`;
  const slot = (x, y, label) => `<text x="${x}" y="${y}" font-family="${MONO}" font-size="15" font-weight="700" fill="#ff5a1f">${esc(label)}</text>`;
  const L = cardX + 24;
  const rows = [
    [bar(L, 300, 74), bar(L + 84, 300, 50), bar(L + 144, 300, 96)],
    [bar(L, 334, 92), slot(L + 102, 335, '[link]')],
    [bar(L, 368, 86), slot(L + 96, 369, '[password]')],
    [bar(L, 402, 58), bar(L + 68, 402, 40), slot(L + 118, 403, '[number]'), bar(L + 208, 402, 42)],
    [bar(L, 436, 104), bar(L + 114, 436, 70), bar(L + 194, 436, 58)],
    [bar(L, 470, 48), bar(L + 58, 470, 120)],
  ]
    .flat()
    .join('');

  // Right: the share, as a number and as a bar of all the views on lures.
  const bx = 742;
  const bw = W - 64 - bx;
  const scope = wrap(
    `Census of ${day}, ${time} UTC: ${n(c.videosSeen.value)} videos from ${c.searches} YouTube searches for free cheats, published in the ${c.windowDays} days before; ${n(c.lures.value)} flagged as lures by Baitline (signal set ${c.signalSet}). A lure pushes a free cheat download with warning signs; it is not confirmed malware. ${share} % is the share of the views (views, not people) on those ${n(c.lures.value)} lures held by the most-viewed description template shared by 2 or more channels. A template is the same description once links, numbers and passwords are removed (MinHash of 5-word shingles, similarity of 0.5 or more).${t.topTwoChannels ? ` Two of its ${t.channels} channels hold ${Math.round(t.topTwoChannels.share * 100)} % of its views.` : ''} Channels are never named. Source: data/public/claims.json, census.mostViewedTemplateShareOfViews.`,
    124,
  );
  const scopeY = H - 26 - (scope.length - 1) * 20;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title desc">
<title id="title">${t.channels} channels, 1 description template, ${share} % of all the views on lures</title>
<desc id="desc">${esc(scope.join(' '))}</desc>
${fonts ? fontStyle(fonts) : ''}<rect width="${W}" height="${H}" fill="#0b0b0b"/>
<text x="64" y="80" font-family="${MONO}" font-size="16" font-weight="700" letter-spacing="2" fill="#ff5a1f">WHAT THE CENSUS FOUND · ${esc(day.toUpperCase())}</text>
<text x="64" y="136" font-family="${DISPLAY}" font-size="42" font-weight="800" letter-spacing="-1" fill="#f4f4f2" style="font-stretch:112%">One copied description holds ${t.value >= 0.5 ? 'most' : 'a large share'} of the views</text>
${fans}
${avatars}
<rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="10" fill="#1a1a1a" stroke="#ff5a1f" stroke-width="2"/>
${rows}
<path d="M${cardX + cardW + 18} ${mid} H ${bx - 26}" stroke="#ff5a1f" stroke-width="3"/>
<path d="M${bx - 30} ${mid - 9} L ${bx - 16} ${mid} L ${bx - 30} ${mid + 9} Z" fill="#ff5a1f"/>
<text x="${bx - 6}" y="${mid + 12}" font-family="${DISPLAY}" font-size="128" font-weight="800" letter-spacing="-4" fill="#ff5a1f" style="font-stretch:112%">${share}<tspan font-size="64" dx="8">%</tspan></text>
<rect x="${bx}" y="${mid + 40}" width="${bw}" height="18" fill="#2a2a2a"/>
<rect x="${bx}" y="${mid + 40}" width="${(bw * t.value).toFixed(1)}" height="18" fill="#ff5a1f"/>
<text x="${bx}" y="${mid + 82}" font-family="${MONO}" font-size="14" fill="#c6c4bf">the whole bar: all the views on lures</text>
<g font-family="${DISPLAY}" font-weight="800" font-size="30" fill="#f4f4f2">
<text x="64" y="572">${t.channels} channels</text>
<text x="${cardX}" y="572">1 description template</text>
<text x="${bx}" y="572">of all the views on lures</text>
</g>
<g font-family="${MONO}" font-size="15" fill="#c6c4bf">
<text x="64" y="602">never named</text>
<text x="${cardX}" y="602">${t.videos} videos; only links, numbers</text>
<text x="${cardX}" y="622">and passwords change</text>
<text x="${bx}" y="602">${n(c.viewsOnLures.value)} views on ${n(c.lures.value)} lures</text>
<text x="${bx}" y="622">(views, not people)</text>
</g>
<path d="M64 ${scopeY - 30} H ${W - 64}" stroke="#2a2a2a"/>
<g font-family="${MONO}" font-size="14" fill="#a8a6a1">
${scope.map((line, i) => `<text x="64" y="${scopeY + i * 20}">${esc(line)}</text>`).join('\n')}
</g>
</svg>
`;
}
