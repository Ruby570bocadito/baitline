// Fake AI apps: an octopus behind a robot mask. The mask smiles and has a star on its aerial; the one that wants you to
// install something is behind it. viewBox 0 0 900 700.
import { r1 } from './util.js';

export const OCTO_BOX = [0, 0, 900, 700];

/** A tentacle: a tapering ribbon along a cubic, with suckers on its inner side. */
function arm(b, w0, w1, tone, n, side = 1, flip = 0) {
  const P = (t) => { const u = 1 - t; const f = (i) => u * u * u * b[i] + 3 * u * u * t * b[i + 2] + 3 * u * t * t * b[i + 4] + t * t * t * b[i + 6]; const g = (i) => 3 * u * u * (b[i + 2] - b[i]) + 6 * u * t * (b[i + 4] - b[i + 2]) + 3 * t * t * (b[i + 6] - b[i + 4]); const dx = g(0), dy = g(1), l = Math.hypot(dx, dy) || 1; return [f(0), f(1), -dy / l, dx / l]; };
  const N = 18; const L = [], R = [];
  for (let i = 0; i <= N; i++) { const t = i / N, [x, y, nx, ny] = P(t), w = w0 + (w1 - w0) * Math.pow(t, 0.8); L.push(`${r1(x + nx * w)} ${r1(y + ny * w)}`); R.push(`${r1(x - nx * w)} ${r1(y - ny * w)}`); }
  let s = `<path class="${tone}" d="M${L.join('L')}A${w1} ${w1} 0 0 ${flip} ${R[N]}L${R.reverse().join('L')}Z"/>`;
  for (let i = 0; i < n; i++) { const t = 0.2 + (0.72 * i) / (n - 1), [x, y, nx, ny] = P(t), w = w0 + (w1 - w0) * Math.pow(t, 0.8); s += `<circle class="k5" cx="${r1(x + nx * w * 0.52 * side)}" cy="${r1(y + ny * w * 0.52 * side)}" r="${r1(Math.max(2.6, w * 0.3))}"/>`; }
  return s;
}

export const OCTOPUS = `
<g class="o-back">${arm([560, 470, 700, 470, 800, 560, 860, 470], 40, 9, 'k2', 7, 1)}${arm([520, 500, 640, 600, 740, 690, 830, 640], 40, 9, 'k2', 7, -1)}${arm([480, 440, 380, 600, 230, 700, 120, 640], 44, 9, 'k2', 7, 1)}</g>
<g class="o-head">
  <path class="k3" d="M470 150C560 70 720 90 770 200C812 296 768 392 706 446C640 520 520 540 440 500C380 420 392 220 470 150Z"/>
  <path class="k2" d="M600 100C700 84 768 150 780 226C800 330 750 406 706 446C640 520 520 540 440 500C560 500 690 420 706 290C716 210 676 130 600 100Z"/>
  <g class="k2"><circle cx="636" cy="164" r="13"/><circle cx="672" cy="196" r="8"/><circle cx="614" cy="200" r="7"/></g>
  <g class="k3"><circle cx="742" cy="236" r="10"/><circle cx="752" cy="276" r="6"/><circle cx="726" cy="330" r="8"/></g>
  <circle class="k4" cx="652" cy="312" r="58"/><circle class="white" cx="646" cy="312" r="47"/><g class="a-pupil"><circle class="black" cx="630" cy="318" r="20"/><circle class="white" cx="622" cy="309" r="6.500"/></g>
  <path class="k3" d="M593 304C596 246 690 236 709 302C672 284 630 284 593 304Z"/>
</g>
<g class="o-front">${arm([600, 480, 640, 560, 600, 640, 520, 660], 42, 10, 'k3', 6, -1)}${arm([470, 500, 440, 590, 380, 660, 280, 670], 44, 10, 'k3', 7, 1)}</g>
<g class="o-mask">
  <path class="o-aerial" d="M282 112L282 66"/>
  <path class="lamp o-star" d="M282 -34C288 6 300 20 340 28C300 36 288 50 282 90C276 50 264 36 224 28C264 20 276 6 282 -34Z"/>
  <rect class="k5" x="58" y="222" width="40" height="112" rx="18"/><rect class="k5" x="466" y="222" width="40" height="112" rx="18"/>
  <path class="k6" d="M146 104L418 104C458 104 486 132 486 172L486 384C486 424 458 452 418 452L146 452C106 452 78 424 78 384L78 172C78 132 106 104 146 104Z"/>
  <path class="k5" d="M418 104C458 104 486 132 486 172L486 384C486 424 458 452 418 452L146 452C116 452 92 436 82 410C250 432 420 380 440 106C434 104 426 104 418 104Z"/>
  <path class="k1" d="M158 158L406 158C426 158 440 172 440 192L440 330C440 350 426 364 406 364L158 364C138 364 124 350 124 330L124 192C124 172 138 158 158 158Z"/>
  <path class="lamp o-blink" d="M196 218C206 208 222 208 232 218L232 266C222 276 206 276 196 266ZM332 218C342 208 358 208 368 218L368 266C358 276 342 276 332 266Z"/>
  <path class="o-smile" d="M226 312C258 334 306 334 338 312"/>
  <g class="k3"><circle cx="110" cy="138" r="7"/><circle cx="454" cy="138" r="7"/><circle cx="110" cy="418" r="7"/><circle cx="454" cy="418" r="7"/></g>
  <g class="k3"><rect x="216" y="394" width="16" height="30" rx="8"/><rect x="246" y="394" width="16" height="30" rx="8"/><rect x="276" y="394" width="16" height="30" rx="8"/><rect x="306" y="394" width="16" height="30" rx="8"/><rect x="336" y="394" width="16" height="30" rx="8"/></g>
</g>
<g class="o-grip">
  ${arm([600, 440, 560, 540, 470, 560, 420, 430], 34, 15, 'k3', 5, 1)}
  <path class="k3" d="M404 446C386 420 388 384 412 372C436 360 462 374 462 398C462 414 448 422 438 414C440 402 432 396 424 402C414 412 424 434 438 448Z"/>
</g>
`;
