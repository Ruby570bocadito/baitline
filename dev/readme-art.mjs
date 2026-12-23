// The drawings and phone screens of the README, in the site's own look (dev/readme-gif.mjs makes the clip, and
// dev/readme-census.mjs the picture of the census):
//   docs/img/hero.svg       the cover: the anglerfish of the home page, lit by the student's headlamp
//   docs/img/how.svg        one set of rules, three places that use it
//   docs/img/phone-*.png    three screens of the built website on a phone, all with made-up examples
//
//   npm run web:build && node dev/readme-art.mjs            or --only=drawings, --only=phones
//
// The drawings carry the site's fonts inside and load nothing from outside. They hold no census number, so a new census
// never makes them old. Whoever asks for less motion gets them still.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANGLER, ROD_ROOT } from '../web/src/abismo/art/angler.js';
import { PAL_LAMP, pal } from '../web/src/abismo/art/pal.js';
import { r1, rng } from '../web/src/abismo/art/util.js';
import { fontFaces, loadFonts } from './template-svg.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const IMG = join(ROOT, 'docs', 'img');
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice(7);

/** The drawings' colours, from the site's own sheet, without its rules for the page (they start with .art or a dot). */
const ART_CSS = readFileSync(join(ROOT, 'web', 'src', 'abismo', 'art', 'art.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*/g, ' ').trim();

const TYPE = `text { font-family: 'Google Sans Flex', 'Segoe UI', Arial, sans-serif; fill: #F2F6F7; }
.big { font-weight: 800; font-stretch: 104%; } .mid { font-weight: 640; } .body { font-weight: 430; }
.ink { fill: #06141B; } .muted { fill: #B4CBD2; }`;

/** The hook of the logo, `s` units wide per unit of the favicon. */
const hook = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M20 13v7.500c0 8.600-12 8.600-12 0v-3l4.600 4" fill="none" stroke="#F2F6F7" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="20" cy="8" r="4.400" fill="#FFCF3F"/></g>`;

function heroSvg(fonts) {
  const [W, H] = [1280, 600];
  const A = { x: 596, y: 36, s: 0.68 };
  const light = { x: 882, y: 312, r: 226 };
  const P = { x: 300, y: 128, s: 0.6 };
  const lamp = [P.x + PAL_LAMP[0] * P.s, P.y + PAL_LAMP[1] * P.s];
  // The two edges of the beam: the tangents from the lamp to the circle of light.
  const d = Math.hypot(light.x - lamp[0], light.y - lamp[1]);
  const to = Math.atan2(lamp[1] - light.y, lamp[0] - light.x);
  const open = Math.acos((light.r + 34) / d);
  const edge = [to - open, to + open].map((a) => `${r1(light.x + (light.r + 34) * Math.cos(a))} ${r1(light.y + (light.r + 34) * Math.sin(a))}`);
  const root = [A.x + ROD_ROOT[0] * A.s, A.y + ROD_ROOT[1] * A.s];
  const bait = { x: 574, y: 118 };
  const rod = `M${r1(root[0])} ${r1(root[1])}C${r1(root[0] - 20)} 20 ${bait.x + 110} -8 ${bait.x} ${bait.y}`;
  const r = rng(41);
  const dust = Array.from({ length: 34 }, () => `<circle cx="${r1(r() * W)}" cy="${r1(r() * H)}" r="${r1(1 + r() * 2.2)}"/>`).join('');
  const bubbles = Array.from({ length: 7 }, (_, i) => `<circle class="bubble" style="animation-delay:-${r1(i * 1.7)}s" cx="${r1(690 + r() * 420)}" cy="${H + 14}" r="${r1(3 + r() * 5)}"/>`).join('');
  const fish = (tone, clip) => `<g class="art ${tone}"${clip ? ` clip-path="url(#${clip})"` : ''}><use href="#angler" transform="translate(${A.x} ${A.y}) scale(${A.s})"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t d">
<title id="t">Baitline: see the bait before you bite</title>
<desc id="d">A small fish with a headlamp lights up the anglerfish that hides behind a yellow “Free download” button.</desc>
<style>
${fontFaces(fonts)}
${TYPE}
${ART_CSS}
.bubble { fill: none; stroke: #2F8294; stroke-width: 2; opacity: 0; }
@media (prefers-reduced-motion: no-preference) {
  .on { animation: on 1.5s linear both }
  .bait { animation: sway 3.8s ease-in-out infinite alternate; transform-origin: ${bait.x}px ${bait.y}px }
  .pal { animation: bob 2.9s ease-in-out infinite alternate }
  .bubble { animation: rise 12s linear infinite }
  @keyframes on { 0%, 42% { opacity: 0 } 46% { opacity: 1 } 52% { opacity: .15 } 60%, 100% { opacity: 1 } }
  @keyframes sway { from { transform: rotate(-3.5deg) } to { transform: rotate(3.5deg) } }
  @keyframes bob { from { transform: translateY(-4px) } to { transform: translateY(5px) } }
  @keyframes rise { 0% { transform: translateY(0); opacity: 0 } 12% { opacity: .8 } 80% { opacity: .5 } 100% { transform: translateY(-${H}px); opacity: 0 } }
}
</style>
<defs>
<clipPath id="card"><rect width="${W}" height="${H}" rx="28"/></clipPath>
<clipPath id="wide"><circle cx="${light.x}" cy="${light.y}" r="${light.r + 34}"/></clipPath>
<clipPath id="near"><circle cx="${light.x}" cy="${light.y}" r="${light.r}"/></clipPath>
<g id="angler">${ANGLER.trim()}</g>
</defs>
<g clip-path="url(#card)">
<rect width="${W}" height="${H}" fill="#06141B"/>
<g fill="#16384A">${dust}</g>
<circle cx="${bait.x}" cy="${bait.y + 34}" r="168" fill="#121F1F"/><circle cx="${bait.x}" cy="${bait.y + 34}" r="112" fill="#1E2620"/>
${fish('dark')}
<g class="on">
<path d="M${r1(lamp[0])} ${r1(lamp[1])}L${edge[0]}L${edge[1]}Z" fill="#0B2B38"/>
<circle cx="${light.x}" cy="${light.y}" r="${light.r + 34}" fill="#0B2B38"/><circle cx="${light.x}" cy="${light.y}" r="${light.r}" fill="#114050"/>
${fish('half', 'wide')}
${fish('lit', 'near')}
</g>
${bubbles}
<path d="${rod}" fill="none" stroke="#2F8294" stroke-width="7" stroke-linecap="round"/>
<g class="bait"><circle cx="${bait.x}" cy="${bait.y}" r="9" fill="#06141B" stroke="#FFCF3F" stroke-width="6"/>
<rect x="${bait.x - 118}" y="${bait.y + 10}" width="240" height="60" rx="30" fill="#FFCF3F"/>
<path d="M${bait.x - 80} ${bait.y + 27}v17m-8 -8l8 8l8 -8M${bait.x - 90} ${bait.y + 53}h20" fill="none" stroke="#06141B" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
<text class="mid ink" x="${bait.x - 58}" y="${bait.y + 47}" font-size="22">Free download</text></g>
<g class="pal"><g class="p" transform="translate(${P.x} ${P.y}) scale(${P.s})">${pal('curious')}</g></g>
${hook(34, 30, 1.7)}
<text class="big" x="92" y="71" font-size="34" letter-spacing="-1">Baitline</text>
<g class="big" font-size="86" letter-spacing="-3.4"><text x="44" y="424">See the bait</text><text x="44" y="506">before you bite.</text></g>
<text class="body" x="48" y="554" font-size="25">Spots fake downloads before a student clicks.</text>
</g>
</svg>
`;
}

function howSvg(fonts) {
  const [W, H] = [1280, 560];
  const mark = (x, y, t, w) => `<rect x="${x}" y="${y - 25}" width="${w}" height="36" rx="8" fill="#FFCF3F"/><text class="mid ink" x="${x + 11}" y="${y}" font-size="21">${t}</text>`;
  const outs = [
    ['Extension', 'warns on the video and holds the click', 94],
    ['Website', 'checks what you paste, link or drop', 246],
    ['Census', 'counts lures on YouTube twice a day', 398],
  ];
  const c = { x: 588, y: 280, r: 150 };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t d">
<title id="t">How Baitline works</title>
<desc id="d">The public text of a video goes through twelve readable rules, and the same rules serve the extension, the website and the census.</desc>
<style>
${fontFaces(fonts)}
${TYPE}
${ART_CSS}
.wire { fill: none; stroke: #2F8294; stroke-width: 4; stroke-linecap: round; stroke-dasharray: 2 13; }
@media (prefers-reduced-motion: no-preference) { .wire { animation: flow 1.4s linear infinite } @keyframes flow { to { stroke-dashoffset: -15 } } }
</style>
<rect width="${W}" height="${H}" rx="28" fill="#06141B"/>
<text class="big" x="44" y="76" font-size="32" letter-spacing="-.8">What the video says</text>
<rect x="44" y="108" width="334" height="344" rx="26" fill="#0E2733"/>
<g class="body" font-size="21"><text x="72" y="160">Free executor 2026,</text>${mark(68, 208, 'undetected', 141)}
${mark(68, 262, 'mediafire[.]com/…', 212)}${mark(68, 316, 'Password: 1234', 176)}
<text x="72" y="370">If it does not open,</text>${mark(68, 418, 'turn off your antivirus', 244)}</g>
<text class="body muted" x="46" y="492" font-size="19">A made-up example. Title and</text><text class="body muted" x="46" y="517" font-size="19">description only, never the file.</text>
<path class="wire" d="M394 280H426"/>
<circle cx="${c.x}" cy="${c.y}" r="${c.r}" fill="#114050"/>
<g transform="translate(${c.x - 74} ${c.y - 142}) scale(.6)">${pal('focus')}</g>
<g text-anchor="middle"><text class="big" x="${c.x}" y="${c.y + 24}" font-size="36" letter-spacing="-1">12 readable</text><text class="big" x="${c.x}" y="${c.y + 62}" font-size="36" letter-spacing="-1">warning signs</text>
<text class="body" x="${c.x}" y="${c.y + 98}" font-size="19">2 or more: it warns</text></g>
${outs.map(([, , y]) => `<path class="wire" d="M${c.x + c.r + 12} ${c.y + (y + 34 - c.y) * 0.18}C${c.x + c.r + 62} ${c.y + (y + 34 - c.y) * 0.18} ${c.x + c.r + 34} ${y + 34} ${c.x + c.r + 88} ${y + 34}"/>`).join('')}
${outs.map(([h, t, y]) => `<rect x="842" y="${y - 26}" width="394" height="120" rx="26" fill="#16384A"/><text class="big" x="870" y="${y + 24}" font-size="30" letter-spacing="-.7">${h}</text><text class="body" x="870" y="${y + 60}" font-size="19.500">${t}</text>`).join('\n')}
</svg>
`;
}

/** Three screens of the site on a phone, each with the rounded corners of one. */
async function phones() {
  const { launch, openTab, sleep } = await import('./chrome.mjs');
  const { startPreview } = await import('../web/preview.mjs');
  const S = await import('../web/src/check/synth.js');
  const preview = await startPreview(4397, { dist: join(ROOT, 'web', 'dist') });
  const cdp = await launch('en');
  const [W, H] = [390, 700];
  const screens = [
    ['game', '/?lang=en#game', '#game .game-table', 118, (tab) => tab.click('.pick-bait')],
    ['check', '/?lang=en#check', '#check .answer', 104, (tab) => tab.click('#check .samples button:nth-of-type(1)')],
    [
      'file',
      '/check?lang=en',
      '#bench',
      -56,
      (tab) =>
        tab.evaluate(`(() => { const f = new File([Uint8Array.from(atob(${JSON.stringify(Buffer.from(S.lockedZipWithExe()).toString('base64'))}), (c) => c.charCodeAt(0))], 'FreeGame_v2.zip'); const dt = new DataTransfer(); dt.items.add(f); const i = document.querySelector('#file'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`),
    ],
  ];
  try {
    for (const [name, path, target, top, act] of screens) {
      const tab = await openTab(cdp, preview.url, { width: W, height: H, mobile: true });
      await tab.s('Emulation.setScrollbarsHidden', { hidden: true });
      await tab.go(`${preview.url}${path}`);
      await sleep(1500);
      await act(tab);
      await sleep(2500);
      for (let i = 0; i < 3; i++) {
        await tab.evaluate(`scrollBy({ top: document.querySelector(${JSON.stringify(target)}).getBoundingClientRect().top - ${top}, behavior: 'instant' })`);
        await sleep(500);
      }
      await sleep(900);
      const { data } = await tab.s('Page.captureScreenshot', { format: 'png' });
      await tab.close();
      // The same picture on a page of its own, with the frame, on nothing.
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      const s = (m, p) => cdp.send(m, p, sessionId);
      await s('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1.6, mobile: false });
      await s('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
      const { frameTree } = await s('Page.getFrameTree');
      await s('Page.setDocumentContent', { frameId: frameTree.frame.id, html: `<style>body{margin:0}img{display:block;width:${W}px;height:${H}px;border-radius:40px;border:7px solid #2F8294;box-sizing:border-box}</style><img src="data:image/png;base64,${data}">` });
      await sleep(500);
      const framed = await s('Page.captureScreenshot', { format: 'png' });
      const file = join(IMG, `phone-${name}.png`);
      writeFileSync(file, Buffer.from(framed.data, 'base64'));
      console.log(`docs/img/phone-${name}.png  ${Math.round(readFileSync(file).length / 1024)} KB`);
    }
  } finally {
    await cdp.close();
    await preview.close?.();
  }
}

if (ONLY !== 'phones') {
  const fonts = loadFonts();
  for (const [name, svg] of [['hero', heroSvg(fonts)], ['how', howSvg(fonts)]]) {
    writeFileSync(join(IMG, `${name}.svg`), svg);
    console.log(`docs/img/${name}.svg  ${Math.round(svg.length / 1024)} KB`);
  }
}
if (ONLY !== 'drawings') await phones();
process.exit(0);
