// Premium apps for free: a hermit crab. It has moved into somebody else's app, and now it is holding your phone.
// viewBox 0 0 900 620.
import { r1 } from './util.js';

export const CRAB_BOX = [0, 0, 900, 620];

/** A leg in two pieces: a round thigh and a shin that ends in a point. */
const leg = (h, k, f, w, c, l) => {
  const dx = f[0] - k[0], dy = f[1] - k[1], n = Math.hypot(dx, dy), nx = (-dy / n) * w * 0.5, ny = (dx / n) * w * 0.5;
  return `<path class="r-thigh ${c}" d="M${h}L${k}"/><path class="${l}" d="M${r1(k[0] + nx)} ${r1(k[1] + ny)}L${f}L${r1(k[0] - nx)} ${r1(k[1] - ny)}A${w / 2} ${w / 2} 0 0 0 ${r1(k[0] + nx)} ${r1(k[1] + ny)}Z"/>`;
};

export const CRAB = `
<g class="r-legs-b">${leg([520, 500], [628, 520], [690, 606], 30, 's2', 'k2')}${leg([500, 510], [572, 542], [604, 612], 30, 's2', 'k2')}</g>
<g class="r-shell">
  <g transform="rotate(14 600 270)">
    <rect class="lamp" x="420" y="90" width="372" height="372" rx="92"/>
    <path class="lamp-s" d="M420 370L420 384C420 428 456 462 512 462L700 462C750 462 792 420 792 370L792 182C792 160 786 142 776 128C780 300 700 416 420 370Z"/>
    <path class="black" d="M520 330L500 214C498 204 510 198 518 206L558 246L596 180C601 172 611 172 616 180L654 246L694 206C702 198 714 204 712 214L692 330C690 338 684 342 676 342L536 342C528 342 522 338 520 330ZM530 362L682 362C688 362 692 366 692 372L692 382C692 388 688 392 682 392L530 392C524 392 520 388 520 382L520 372C520 366 524 362 530 362Z"/>
  </g>
</g>
<g class="r-body">
  <ellipse class="k1" cx="470" cy="424" rx="112" ry="104"/>
  <path class="k2" d="M330 344C372 300 452 300 496 344C540 388 548 456 508 500C468 540 380 536 344 500C308 462 292 388 330 344Z"/>
  <path class="k3" d="M300 372C340 318 430 314 476 356C520 396 524 460 484 496C440 532 350 526 314 488C284 454 276 408 300 372Z"/>
  <path class="k4" d="M300 372C330 332 384 318 430 328C372 340 330 380 322 438C320 462 322 478 326 498C284 464 272 410 300 372Z"/>
  <g class="k2"><circle cx="440" cy="386" r="8"/><circle cx="466" cy="412" r="6"/><circle cx="432" cy="418" r="5"/><circle cx="460" cy="446" r="7"/></g>
  <path class="mouth" d="M330 436C352 452 392 456 420 446C416 474 396 488 372 486C350 484 334 464 330 436Z"/><path class="tongue" d="M344 464C356 456 384 458 402 468C394 482 384 487 372 486C360 485 350 476 344 464Z"/><path class="tooth" d="M342 443L350 461L358 448ZM384 451L390 466L400 450Z"/>
</g>
<g class="r-eyes">
  <path class="r-stalk" d="M340 366C330 320 322 280 316 250M398 350C402 306 410 268 420 238"/>
  <circle class="k4" cx="314" cy="226" r="42"/><circle class="white" cx="310" cy="224" r="33"/><g class="a-pupil"><circle class="black" cx="300" cy="230" r="15"/><circle class="white" cx="294" cy="224" r="5"/></g>
  <circle class="k4" cx="426" cy="208" r="50"/><circle class="white" cx="422" cy="206" r="40"/><g class="a-pupil"><circle class="black" cx="410" cy="214" r="17"/><circle class="white" cx="404" cy="207" r="5.500"/></g>
  <path class="k3" d="M272 220C274 182 338 172 356 214C330 204 298 206 272 220ZM376 200C380 152 456 144 476 196C446 182 408 184 376 200Z"/>
</g>
<g class="r-claw-small"><path class="r-arm" d="M480 470C520 480 548 470 560 440"/><path class="k3" d="M540 446C520 420 526 384 554 366C552 388 560 400 574 404C584 392 598 386 616 388C624 420 604 452 574 460C560 462 548 458 540 446Z"/></g>
<g class="r-claw">
  <path class="r-arm" d="M322 476C270 500 224 486 206 440"/>
  <g class="r-phone" transform="rotate(-12 130 190)"><rect class="k1" x="62" y="40" width="150" height="284" rx="26"/><rect class="k6" x="74" y="56" width="126" height="252" rx="14"/><rect class="k5" x="88" y="76" width="66" height="14" rx="7"/>
    <g class="r-perm"><rect class="k5" x="88" y="110" width="58" height="12" rx="6"/><rect class="tongue" x="156" y="104" width="34" height="22" rx="11"/><circle class="white" cx="179" cy="115" r="8"/></g>
    <g class="r-perm"><rect class="k5" x="88" y="146" width="48" height="12" rx="6"/><rect class="tongue" x="156" y="140" width="34" height="22" rx="11"/><circle class="white" cx="179" cy="151" r="8"/></g>
    <g class="r-perm"><rect class="k5" x="88" y="182" width="54" height="12" rx="6"/><rect class="tongue" x="156" y="176" width="34" height="22" rx="11"/><circle class="white" cx="179" cy="187" r="8"/></g></g>
  <path class="k3" d="M228 470C168 482 108 452 90 392C78 350 88 306 118 276C120 304 132 326 152 338C168 318 196 308 226 314C240 262 224 232 196 206C252 204 298 246 304 306C312 386 286 456 228 470Z"/>
  <path class="k4" d="M118 276C120 304 132 326 152 338C144 350 142 366 146 382C112 372 100 330 118 276ZM196 206C252 204 298 246 304 306C290 268 262 244 230 236C222 226 210 216 196 206Z"/>
  <path class="tooth" d="M152 338L166 348L160 330ZM182 316L190 334L198 312ZM214 312L216 330L228 314Z"/>
  <g class="k2"><circle cx="200" cy="402" r="9"/><circle cx="232" cy="376" r="6"/><circle cx="222" cy="428" r="7"/><circle cx="170" cy="418" r="6"/></g>
</g>
<g class="r-legs-f">${leg([360, 508], [292, 548], [246, 612], 32, 's3', 'k4')}${leg([410, 522], [372, 566], [356, 616], 32, 's3', 'k4')}${leg([470, 516], [500, 562], [512, 616], 32, 's3', 'k4')}</g>
`;
