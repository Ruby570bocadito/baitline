// The water of a scene: its specks (viewBox 0 0 1600 1000) and the sea floor (0 0 1600 320). Laid once per light level by the
// home page's first screen (sections/Water.jsx) and by the phone page (web/app-page.mjs).
import { rng } from './util.js';

const snow = (n, seed) => {
  const r = rng(seed);
  return Array.from({ length: n }, () => `<circle cx="${Math.round(r() * 1600)}" cy="${Math.round(r() * 1000)}" r="${Math.round((1.2 + r() * 2.6) * 10) / 10}"/>`).join('');
};
export const SNOW = `<g>${snow(46, 11)}</g>`;

/** The sea floor, which goes on under the words, and the pointers of everyone who pressed the button before. */
export const FLOOR = `<path class="k2" d="M0 190C160 120 300 176 460 148C640 116 720 70 900 96C1080 122 1180 60 1360 84C1500 102 1560 80 1600 70V3000H0Z"/>
<path class="k1" d="M0 236C200 196 380 238 600 214C840 188 1000 226 1220 196C1400 172 1520 196 1600 186V3000H0Z"/>
${[[300, 170, -24, 0.9], [742, 150, 18, 1.15], [812, 178, -62, 0.8], [1150, 150, 34, 1], [1392, 140, -12, 0.86]].map(([x, y, a, s]) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path class="black" d="M-5 -8L-5 56L10 43L20 66L34 60L24 38L43 37Z"/><path class="shade" d="M0 3L0 46L11 35L22 58L28 55L18 32L33 31Z"/></g>`).join('')}`;
