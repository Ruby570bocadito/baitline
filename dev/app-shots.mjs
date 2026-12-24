// The three pictures a phone shows before it installs Baitline: web/public/app/shot-*.png, named by the manifest of /app
// (web/app-page.mjs, SHOTS), and the same three in Spanish. They are the page itself, at the size of a phone, with a made-up
// video of dev/video-preview.mjs; nothing in them is anybody's.
//
//   npm run web:build && node dev/app-shots.mjs && npm run web:build      (the second build copies them into web/dist)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHOTS, SHOT_SIZE, shotFile } from '../web/app-page.mjs';
import { decode, indexed } from '../web/og/png.mjs';
import { launch, openTab, sleep } from './chrome.mjs';
import { startVideoPreview } from './video-preview.mjs';

const OUT = fileURLToPath(new URL('../web/public/app/', import.meta.url));
const say = (name) => `document.documentElement.dataset.say === '${name}'`;
/** What each picture shows, in the order of SHOTS. */
const STATES = {
  'shot-lure': { path: `/app?${new URLSearchParams({ text: 'https://youtube.com/watch?v=bltLureVid1&si=madeUp' })}`, until: say('lure') },
  'shot-start': { path: '/app', until: `document.documentElement.dataset.at === 'start'` },
  'shot-asks': { path: '/app#asks', until: say('idle'), then: `document.querySelectorAll('[data-ask]')[1].click(); document.querySelectorAll('[data-ask]')[2].click()` },
};

const { url, close } = await startVideoPreview({ port: 0 });
const origin = url.replace(/\/$/, '');
let failed = false;
mkdirSync(OUT, { recursive: true });
/** The three pictures in one language. */
async function take(lang) {
  const cdp = await launch(lang);
  try {
    await Promise.all(SHOTS.map(async (name) => {
      const { path, until, then } = STATES[name];
      const file = shotFile(name, lang);
      const tab = await openTab(cdp, origin, { width: SHOT_SIZE[0] / 2, height: SHOT_SIZE[1] / 2, mobile: true, calm: true, quiet: /favicon|\/app\//, out: tmpdir() });
      await tab.go(origin + path);
      if (!(await tab.waitFor(until, file))) failed = true;
      if (then) await tab.evaluate(then);
      await tab.evaluate('document.fonts.ready.then(() => true)');
      await tab.evaluate(`(document.activeElement?.blur(), document.documentElement.style.scrollbarWidth = 'none')`);
      await sleep(400);
      await tab.shot(null, `baitline-${file}.png`);
      const picture = decode(readFileSync(tab.pictures[0]));
      if (picture.w !== SHOT_SIZE[0] || picture.h !== SHOT_SIZE[1]) throw new Error(`${file}: ${picture.w} × ${picture.h}, not ${SHOT_SIZE.join(' × ')}`);
      const png = indexed(picture);
      writeFileSync(join(OUT, `${file}.png`), png);
      console.log(`wrote web/public/app/${file}.png: ${(png.length / 1024).toFixed(1)} KB`);
      await tab.close();
    }));
  } finally {
    await cdp.close();
  }
}
try {
  await Promise.all(['en', 'es'].map(take));
} finally {
  await close();
}
process.exit(failed ? 1 : 0);
