// One light level of the first screen: the water with its specks, the sea floor, the rod and the anglerfish. Hero.jsx lays
// it three times (dark, at the edge of the beam, lit); the dark one is also in the HTML, before the script (first/screen.jsx).
import { ANGLER, ANGLER_BOX } from '../art/angler.js';
import { FLOOR, SNOW } from '../art/water.js';
import { Art } from '../ui.jsx';

export function Water({ tone }) {
  return (
    <div className={`layer ${tone}`}>
      <svg className="snow" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: SNOW }} />
      <Art box={[0, 0, 1600, 320]} svg={FLOOR} tone={tone} className="floor" preserveAspectRatio="xMidYMax slice" />
      <svg className="rod" aria-hidden="true" focusable="false">
        {tone === 'dark' && <><circle className="glow g2" r="1" /><circle className="glow g1" r="1" /></>}
        <path className="rod-line" />
      </svg>
      <Art box={ANGLER_BOX} svg={ANGLER} tone={tone} className="angler" />
    </div>
  );
}
