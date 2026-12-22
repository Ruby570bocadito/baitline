// Cracked programs: a giant clam. The pearl is the program you wanted; what bites is the file beside it. The shell is
// cracked, of course, and somebody has put a plaster on it. viewBox 0 0 860 700.
import { r1, tooth } from './util.js';

export const CLAM_BOX = [0, 0, 860, 700];
const H = [430, 486]; // the hinge
const at = (deg, rx, ry) => { const a = (deg * Math.PI) / 180; return [r1(H[0] + Math.cos(a) * rx), r1(H[1] + Math.sin(a) * ry)]; };

/** A shell as ribs opening from the hinge: two tones by turns, each ending in a round lobe with a pale lip. */
function fan(from, to, n, rx, ry, lobe) {
  const step = (to - from) / n;
  let ribs = '', lip = '';
  for (let i = 0; i < n; i++) {
    const a = from + i * step, b = a + step, m = (a + b) / 2;
    const p = at(a, rx, ry), q = at(b, rx, ry), c = at(m, rx + lobe * 2, ry + lobe * 2);
    const p2 = at(a, rx - 30, ry - 30), q2 = at(b, rx - 30, ry - 30), c2 = at(m, rx + lobe * 2 - 44, ry + lobe * 2 - 44);
    ribs += `<path class="${i % 2 ? 'k2' : 'k3'}" d="M${H}L${p}Q${c} ${q}Z"/>`;
    const e = at(m, rx * 0.62, ry * 0.62), e1 = at(m - step * 0.16, rx * 0.93, ry * 0.93), e2 = at(m + step * 0.16, rx * 0.93, ry * 0.93);
    ribs += `<path class="${i % 2 ? 'k3' : 'k4'}" d="M${e}L${e1}L${e2}Z"/>`;
    lip += `<path class="k5" d="M${p}Q${c} ${q}L${q2}Q${c2} ${p2}Z"/>`;
  }
  return ribs + lip;
}
const bite = [[176, 44, 13, -8], [232, 66, 16, 6], [292, 40, 12, -4], [576, 58, 15, 4], [634, 42, 12, -6], [690, 62, 15, 8]]
  .map(([x, len, base, lean]) => { const y = 520 + Math.pow((x - 430) / 330, 2) * -46; const k = tooth(x, y, -90 + lean, len, base, 0, -1); return `<path class="tooth" d="${k.body}"/><path class="tooth-s" d="${k.shade}"/>`; }).join('');

export const CLAM = `
<g class="m-top">
  ${fan(192, 348, 7, 372, 352, 34)}
  <path class="k1" d="M604 156L560 214L596 232L548 292L588 306L566 348L622 288L584 274L630 216L594 200L630 164Z"/>
  <g transform="translate(624 236) rotate(-26)"><rect class="k6" x="-66" y="-21" width="132" height="42" rx="21"/><rect class="k5" x="-22" y="-21" width="44" height="42"/><circle class="k3" cx="-8" cy="-8" r="3.500"/><circle class="k3" cx="8" cy="-8" r="3.500"/><circle class="k3" cx="-8" cy="8" r="3.500"/><circle class="k3" cx="8" cy="8" r="3.500"/></g>
</g>
<g class="m-mantle">
  <path class="mouth" d="M88 470C120 420 220 392 430 392C640 392 740 420 772 470C740 560 600 600 430 600C260 600 120 560 88 470Z"/>
  <path class="tongue" d="M104 478C126 440 158 462 186 440C214 418 244 444 276 424C312 402 348 432 382 414C416 400 444 400 478 414C512 432 548 402 584 424C616 444 646 418 674 440C702 462 734 440 756 478C726 562 590 596 430 596C270 596 134 562 104 478Z"/>
</g>
<g class="m-eyes">
  <path class="k3" d="M196 474C188 430 218 402 252 406C288 410 304 446 290 482C258 496 218 492 196 474Z"/><circle class="white" cx="248" cy="444" r="26"/><g class="a-pupil"><circle class="black" cx="258" cy="448" r="13"/><circle class="white" cx="253" cy="442" r="4"/></g><path class="k2" d="M210 436C222 408 268 402 286 432C262 426 236 428 210 436Z"/>
  <path class="k3" d="M664 474C672 424 638 396 602 402C566 408 552 446 568 482C602 498 644 492 664 474Z"/><circle class="white" cx="608" cy="442" r="30"/><g class="a-pupil"><circle class="black" cx="595" cy="446" r="14"/><circle class="white" cx="589" cy="440" r="4.500"/></g>
</g>
<g class="m-pearl">
  <circle class="lamp" cx="430" cy="420" r="112"/>
  <path class="lamp-s" d="M430 532A112 112 0 0 1 324 458C360 494 408 506 452 498C502 488 536 452 542 412A112 112 0 0 1 430 532Z"/>
  <path class="white" d="M366 376C378 348 402 332 426 330C410 344 396 362 388 386C382 394 364 390 366 376Z"/>
</g>
<g class="m-low">${bite}
  <path class="k3" d="M58 452C64 440 84 440 96 452C116 476 136 460 160 480C184 502 206 484 236 504C268 526 296 506 330 522C366 540 396 526 430 526C464 526 494 540 530 522C564 506 592 526 624 504C654 484 676 502 700 480C724 460 744 476 764 452C776 440 796 440 802 452C806 590 650 690 430 690C210 690 54 590 58 452Z"/>
  <path class="k2" d="M160 480C184 502 206 484 236 504C250 570 300 640 384 688C318 684 262 672 214 652C182 604 164 540 160 480ZM330 522C366 540 396 526 430 526C434 584 440 640 452 690C424 690 408 690 394 689C362 640 342 582 330 522ZM530 522C564 506 592 526 624 504C616 566 584 630 540 680C518 684 496 687 474 689C502 640 522 582 530 522ZM700 480C724 460 744 476 764 452C770 520 738 596 676 640C658 650 640 658 620 664C668 610 694 546 700 480Z"/>
  <path class="k5" d="M58 452C64 440 84 440 96 452C116 476 136 460 160 480C184 502 206 484 236 504C268 526 296 506 330 522C366 540 396 526 430 526C464 526 494 540 530 522C564 506 592 526 624 504C654 484 676 502 700 480C724 460 744 476 764 452C776 440 796 440 802 452C802 464 802 474 799 484C780 480 764 502 742 500C716 498 706 526 676 524C644 522 632 550 598 546C566 542 546 564 512 562C482 562 462 554 430 554C398 554 378 562 348 562C314 564 294 542 262 546C228 550 216 522 184 524C154 526 144 498 118 500C96 502 80 480 61 484C58 474 58 464 58 452Z"/>
</g>
`;
