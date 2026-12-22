// Free Robux and Nitro: a jellyfish that is a gumball machine. Coins you can see and never get; each arm is there for
// something of yours: a name, a password, a code. viewBox 0 0 760 980.
import { r1, rng } from './util.js';

export const JELLY_BOX = [0, 0, 760, 980];

const rand = rng(21);
const spots = [];
for (let tries = 0; spots.length < 58 && tries < 9000; tries++) {
  const x = 170 + rand() * 420, y = 130 + rand() * 230, r = 20 + rand() * 9;
  const dx = (x - 380) / 246, dy = (y - 330) / 238;
  if (dx * dx + dy * dy > 0.86 || y > 338 || y < 170 + Math.abs(x - 380) * 0.18) continue;
  if (spots.some((s) => Math.hypot(s[0] - x, s[1] - y) < (s[2] + r) * 0.74)) continue;
  spots.push([r1(x), r1(y), r1(r)]);
}
spots.sort((a, b) => a[1] - b[1]);
const coins = spots.map(([x, y, r], i) => `<circle class="${i % 4 === 1 ? 'lamp-s' : 'lamp'}" cx="${x}" cy="${y}" r="${r}"/><path class="${i % 4 === 1 ? 'lamp' : 'lamp-s'}" d="M${r1(x)} ${r1(y - r * 0.55)}L${r1(x + r * 0.55)} ${y}L${x} ${r1(y + r * 0.55)}L${r1(x - r * 0.55)} ${y}Z"/>`).join('');

export const JELLY = `
<g class="j-arms-b"><path class="j-arm-b" d="M250 420C230 520 290 590 250 690C220 770 260 830 240 920"/><path class="j-arm-b" d="M508 420C540 520 470 590 512 690C544 776 500 830 524 930"/><path class="j-arm-b" d="M380 420C360 540 410 620 380 730C356 810 396 860 380 950"/></g>
<g class="j-bell">
  <path class="k2" d="M118 352C104 190 222 74 380 74C538 74 656 190 642 352Z"/>
  ${coins}
  <path class="j-glass" d="M150 330C146 210 224 120 330 104C250 150 206 230 208 330C190 340 164 340 150 330Z"/>
  <path class="j-glass" d="M560 160C592 196 610 240 612 292C596 300 584 292 582 278C578 236 566 206 546 180C540 168 550 156 560 160Z"/>
  <path class="k4" d="M340 60C340 38 420 38 420 60L430 82C400 74 360 74 330 82Z"/>
  <path class="k3" d="M92 366C90 340 108 330 128 336C280 358 480 358 632 336C652 330 670 340 668 366C664 398 650 420 636 436C622 452 600 452 590 434C580 416 566 416 556 434C546 454 520 454 510 434C500 416 484 416 474 436C464 456 436 456 426 436C416 416 402 416 392 436C380 456 356 456 346 436C336 416 322 416 312 436C300 456 276 456 266 434C256 416 242 416 232 434C222 454 198 454 188 434C178 416 166 418 156 434C146 450 128 446 116 430C104 414 94 392 92 366Z"/>
  <path class="k4" d="M110 350C116 340 122 340 130 342C250 362 360 362 460 356C340 380 220 378 118 368C108 366 106 358 110 350Z"/>
  <g class="j-face"><circle class="white" cx="302" cy="386" r="21"/><g class="a-pupil"><circle class="black" cx="298" cy="389" r="11"/><circle class="white" cx="294" cy="385" r="3.500"/></g><circle class="white" cx="458" cy="386" r="21"/><g class="a-pupil"><circle class="black" cx="454" cy="389" r="11"/><circle class="white" cx="450" cy="385" r="3.500"/></g><path class="j-mouth" d="M358 391C370 403 390 403 402 391"/></g>
</g>
<g class="j-arms">
  <path class="j-arm" d="M176 430C120 520 190 600 130 690C110 722 112 748 126 772"/>
  <path class="j-arm" d="M330 440C300 540 350 620 318 720C308 760 316 790 330 812"/>
  <path class="j-arm" d="M580 430C640 520 570 610 624 700C640 732 634 760 620 782"/>
</g>
<g class="j-loot-1"><g transform="translate(40 762) rotate(-8)"><rect class="k6" width="196" height="76" rx="18"/><circle class="k3" cx="40" cy="38" r="21"/><circle class="k6" cx="40" cy="32" r="8"/><path class="k6" d="M26 52C28 42 52 42 54 52L52 56L28 56Z"/><rect class="k3" x="74" y="22" width="94" height="13" rx="6.500"/><rect class="k5" x="74" y="43" width="62" height="11" rx="5.500"/></g></g>
<g class="j-loot-2"><g transform="translate(250 806) rotate(6)"><rect class="k6" width="186" height="60" rx="18"/><g class="black"><circle cx="34" cy="30" r="9"/><circle cx="62" cy="30" r="9"/><circle cx="90" cy="30" r="9"/><circle cx="118" cy="30" r="9"/></g><rect class="tongue" x="144" y="14" width="5" height="32" rx="2.500"/></g></g>
<g class="j-loot-3"><g transform="translate(556 772) rotate(7)"><rect class="k6" width="132" height="132" rx="18"/><path class="black" fill-rule="evenodd" d="M18 18h36v36h-36ZM26 26h20v20h-20ZM78 18h36v36h-36ZM86 26h20v20h-20ZM18 78h36v36h-36ZM26 86h20v20h-20Z"/><path class="black" d="M31 31h10v10h-10ZM91 31h10v10h-10ZM31 91h10v10h-10ZM62 18h8v14h-8ZM62 40h8v22h-8ZM18 62h14v8h-14ZM40 62h22v8h-22ZM78 62h12v12h-12ZM98 62h16v8h-16ZM62 78h12v10h-12ZM80 82h14v14h-14ZM102 80h12v12h-12ZM62 98h10v16h-10ZM82 104h12v10h-12ZM102 100h12v14h-12Z"/></g></g>
`;
