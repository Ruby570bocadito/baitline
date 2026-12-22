// GTA 6 for PC, phone or beta: no official version (Rockstar has not announced one), so what hangs here is a prop, a
// fairground 6 with light bulbs on a line, and it is really a hook.
// viewBox 0 0 520 760; the line runs up and out of the drawing. Deliberately plain: no game's own lettering or colours.
import { on, r1 } from './util.js';

export const SIX_BOX = [0, 0, 520, 760];
// The 6 as one stroke: shank down the left, round the bowl, and back in to the point.
const S1 = [372, 150, 236, 178, 104, 330, 104, 498];
const S2 = [104, 498, 104, 612, 176, 684, 270, 684];
const S3 = [270, 684, 368, 684, 432, 616, 432, 530];
const S4 = [432, 530, 432, 446, 374, 390, 300, 390];
const D = `M372 150C236 178 104 330 104 498C104 612 176 684 270 684C368 684 432 616 432 530C432 446 374 390 300 390`;
const bulbs = [[S1, [0.1, 0.27, 0.44, 0.62, 0.8, 0.97]], [S2, [0.24, 0.5, 0.78]], [S3, [0.08, 0.36, 0.64, 0.9]], [S4, [0.18, 0.44, 0.7]]]
  .flatMap(([b, ts]) => ts.map((t) => on(b, t)))
  .map((p, i) => `<g class="s-bulb s-b${i % 3}"><circle class="lamp-s" cx="${r1(p.x)}" cy="${r1(p.y)}" r="15"/><circle class="white" cx="${r1(p.x)}" cy="${r1(p.y - 1)}" r="10.500"/></g>`).join('');

export const SIX = `<g class="s-all">
<path class="s-line" d="M404 -110L404 86"/>
<path class="s-ring" d="M404 84a30 30 0 1 1 -.1 0Z"/>
<path class="s-back" d="${D}" transform="translate(16 14)"/>
<path class="s-face" d="${D}"/>
<g>${bulbs}</g>
<path class="tongue" d="M318 354C262 340 196 372 152 438C190 424 226 420 254 430C250 448 240 466 226 482C268 474 300 454 318 427Z"/>
<path class="tongue-s" d="M226 482C268 474 300 454 318 427L318 398C292 412 268 424 254 430C250 448 240 466 226 482Z"/>
</g>`;
