// One light level of the first screen: the water with its specks, the sea floor, the rod and the anglerfish. Hero.jsx lays
// it three times (dark, at the edge of the beam, lit); the dark one is also in the HTML, before the script (first/screen.jsx).
import { ANGLER, ANGLER_BOX } from '../art/angler.js';
import { rng } from '../art/util.js';
import { Art } from '../ui.jsx';

const snow = (n, seed) => {
  const r = rng(seed);
  return Array.from({ length: n }, () => `<circle cx="${Math.round(r() * 1600)}" cy="${Math.round(r() * 1000)}" r="${Math.round((1.2 + r() * 2.6) * 10) / 10}"/>`).join('');
};
const SNOW = `<g>${snow(46, 11)}</g>`;

/** The sea floor: rocks, and the pointers of everyone who pressed the button before. */
const FLOOR = `<path class="k2" d="M0 190C160 120 300 176 460 148C640 116 720 70 900 96C1080 122 1180 60 1360 84C1500 102 1560 80 1600 70L1600 320L0 320Z"/>
<path class="k1" d="M0 236C200 196 380 238 600 214C840 188 1000 226 1220 196C1400 172 1520 196 1600 186L1600 320L0 320Z"/>
${[[300, 170, -24, 0.9], [742, 150, 18, 1.15], [812, 178, -62, 0.8], [1150, 150, 34, 1], [1392, 140, -12, 0.86]].map(([x, y, a, s]) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path class="black" d="M-5 -8L-5 56L10 43L20 66L34 60L24 38L43 37Z"/><path class="shade" d="M0 3L0 46L11 35L22 58L28 55L18 32L33 31Z"/></g>`).join('')}`;

export function Water({ tone, children }) {
  return (
    <div className={`layer ${tone}`}>
      <svg className="snow" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: SNOW }} />
      <Art box={[0, 0, 1600, 320]} svg={FLOOR} tone={tone} className="floor" preserveAspectRatio="xMidYMax slice" />
      <svg className="rod" aria-hidden="true" focusable="false">
        {tone === 'dark' && <><circle className="glow g2" r="1" /><circle className="glow g1" r="1" /></>}
        <path className="rod-line" />
      </svg>
      <Art box={ANGLER_BOX} svg={ANGLER} tone={tone} className="angler" />
      {children}
    </div>
  );
}
