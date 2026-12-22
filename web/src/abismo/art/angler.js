// The anglerfish: big jaw, wrong teeth, two eyes that disagree, a mouse pointer still stuck between its teeth, and what
// it has swallowed: a key, a cookie, somebody's login. viewBox 0 0 1200 960, facing left. Colours come from classes
// (art.css), so the same drawing is used in the dark, at the edge of the beam and in full light. The rod is drawn by the
// scene, because its tip follows the button.
import { blob, on, tooth } from './util.js';

export const ANGLER_BOX = [0, 0, 1200, 960];
/** Where the rod leaves the forehead, in the drawing's own units. */
export const ROD_ROOT = [506, 176];
/** Centre and reach of each eye's pupil. */
export const EYES = { near: { x: 566, y: 350, reach: 24 }, far: { x: 380, y: 226, reach: 9 } };

// The lips, as Béziers from the front of the mouth to its corner.
const UPPER = [326, 452, 410, 566, 600, 612, 790, 548];
const LOWER = [148, 506, 206, 716, 530, 846, 790, 548];

const teeth = (list, lip, up) =>
  list.map(([t, len, base, lean, bend, side]) => {
    const p = on(lip, t);
    return tooth(p.x, p.y, (up ? -90 : 90) + lean, len, base, bend, side ?? 1);
  });
const draw = (list) => list.map((k) => `<path class="tooth" d="${k.body}"/><path class="tooth-s" d="${k.shade}"/>`).join('');

const upperBack = teeth([[0.1, 60, 13, 6, 0], [0.31, 66, 14, -4, 4], [0.58, 60, 13, 4, 0], [0.78, 42, 11, 0, 0]], UPPER, false);
const upperTeeth = teeth([[0.04, 92, 14, 12, 6], [0.19, 138, 19, 5, -10], [0.47, 150, 20, 0, 10], [0.67, 98, 16, -6, 6], [0.88, 34, 10, 0, 0]], UPPER, false);
const lowerBack = teeth([[0.1, 92, 14, 10, 0], [0.35, 62, 14, -6, 0], [0.7, 60, 12, 0, 0]], LOWER, true);
const lowerTeeth = teeth([[0.025, 150, 19, -8, 16], [0.2, 214, 24, 1, 20], [0.285, 96, 15, 10, -6], [0.665, 150, 20, 6, -14], [0.75, 66, 13, -4, 4], [0.82, 52, 12, 4, 0]], LOWER, true);

// Speckles on the dark back, placed by hand so none touches its wavy edge.
const speckles = [[560, 184, 5], [588, 174, 3.4], [612, 192, 6.4], [646, 172, 4], [672, 186, 7], [704, 164, 4.4], [724, 184, 3], [744, 212, 6.4], [768, 176, 7.600], [792, 204, 3.6], [812, 232, 5], [836, 196, 8], [862, 224, 4], [880, 262, 6.400], [908, 228, 5], [900, 290, 3.6], [934, 266, 8], [962, 300, 4.6], [958, 334, 6], [990, 322, 3.4], [1004, 356, 7], [1036, 366, 4], [1050, 396, 5]]
  .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('');

const BODY = 'M322 446C296 330 366 214 492 170C540 153 580 164 622 148C700 118 800 128 880 176C920 198 944 238 984 262C1030 292 1052 352 1092 392L1092 500C1050 520 1036 590 1002 652C950 776 842 868 690 900C520 936 330 888 226 770C164 698 134 610 138 512C196 640 270 560 322 446Z';

export const ANGLER = `
<g class="a-tail">
  <path class="k2" d="M1072 398C1098 356 1128 318 1160 300C1164 322 1160 340 1164 352C1178 350 1188 352 1200 356C1196 380 1184 396 1180 414C1190 420 1198 430 1204 440C1190 452 1180 462 1176 474C1186 484 1192 498 1194 512C1180 514 1170 516 1160 522C1160 542 1160 560 1152 580C1118 566 1090 536 1072 500Z"/>
  <path class="k3" d="M1078 420C1104 382 1126 352 1150 330C1140 366 1124 400 1092 436ZM1088 446C1122 432 1154 424 1186 422C1154 444 1122 456 1090 460ZM1086 474C1118 482 1146 494 1170 508C1138 512 1106 504 1080 492Z"/>
</g>
<g class="a-dorsal">
  <path class="k2" d="M856 172C858 126 876 88 906 64C914 84 916 98 926 112C940 100 954 94 972 92C972 112 974 126 982 140C994 136 1006 138 1018 144C1012 184 1000 226 978 268Z"/>
  <path class="k3" d="M880 176C882 142 890 114 904 92C912 126 914 156 910 192ZM924 204C930 168 942 138 960 116C964 150 960 184 948 222ZM962 240C972 208 984 182 1000 162C1002 194 994 226 980 258Z"/>
</g>
<g class="a-far">
  <circle class="k2" cx="398" cy="222" r="60"/>
  <circle class="white" cx="388" cy="220" r="41"/>
  <g class="a-pupil-far"><circle class="black" cx="380" cy="226" r="17"/><circle class="white" cx="373" cy="218" r="5.500"/></g>
  <path class="k3 a-lid-far" d="M337 214C344 162 402 144 446 176C426 200 390 212 337 214Z"/>
</g>
<path class="k3" d="${BODY}"/>
<path class="k2" d="M492 170C540 153 580 164 622 148C700 118 800 128 880 176C920 198 944 238 984 262C1030 292 1052 352 1092 392L1092 436C1058 440 1052 408 1026 398C1006 390 996 402 978 388C960 374 966 350 944 336C920 320 902 336 882 316C864 298 866 276 838 262C806 246 786 268 756 254C730 242 724 216 690 214C654 212 640 240 606 232C574 224 566 196 530 200C470 208 400 250 362 318C338 360 328 402 322 446C296 330 366 214 492 170Z"/>
<path class="rim" d="M322 446C300 336 362 222 486 172C400 226 350 300 336 380C332 404 328 426 322 446Z"/>
<g class="k3">${speckles}</g>
<path class="k4" d="M226 770C330 888 520 936 690 900C842 868 950 776 1002 652C930 730 850 742 780 800C700 866 560 880 440 850C350 828 280 800 226 770Z"/>
<g class="a-belly">
  <path class="k2" d="${blob([[700, 716], [800, 668], [908, 676], [950, 730], [900, 806], [800, 846], [704, 838], [664, 780]], 0.5)}"/>
  <g transform="translate(726 742) rotate(-24)"><path class="k6" fill-rule="evenodd" d="M0 0A24 24 0 1 1 44 12L104 12L104 30L94 30L94 22L84 22L84 34L72 34L72 22L44 22A24 24 0 0 1 0 0ZM12 5A10 10 0 1 0 32 5A10 10 0 1 0 12 5Z"/></g>
  <g transform="translate(872 716) rotate(12)"><path class="k5" d="M0 -34A34 34 0 1 0 33 6C24 8 18 2 20 -6C10 -4 4 -12 8 -20C2 -22 -2 -28 0 -34Z"/><circle class="k2" cx="-14" cy="-10" r="5"/><circle class="k2" cx="-6" cy="12" r="6"/><circle class="k2" cx="12" cy="14" r="4.500"/><circle class="k2" cx="-20" cy="8" r="3.500"/></g>
  <g transform="translate(788 786) rotate(-8)"><rect class="k6" x="0" y="0" width="98" height="38" rx="9"/><circle class="k2" cx="18" cy="19" r="6"/><circle class="k2" cx="36" cy="19" r="6"/><circle class="k2" cx="54" cy="19" r="6"/><circle class="k2" cx="72" cy="19" r="6"/></g>
</g>
<path class="k2" d="M838 470C872 520 878 584 850 640C842 656 822 652 826 634C840 580 838 530 818 488C810 470 826 456 838 470ZM880 486C906 526 910 572 892 614C886 628 868 624 872 608C880 570 878 536 862 502C854 486 870 472 880 486Z"/>
<g class="a-fin">
  <path class="k4" d="M930 560C968 520 1010 506 1052 512C1044 530 1040 540 1042 552C1056 554 1068 562 1078 572C1062 584 1052 592 1048 604C1056 612 1060 622 1062 634C1020 646 966 636 930 604Z"/>
  <path class="k3" d="M944 566C974 540 1004 528 1034 526C1010 544 980 562 948 576ZM950 582C986 572 1020 570 1056 574C1022 586 986 592 952 592ZM948 600C978 602 1008 610 1040 624C1006 628 974 620 948 608Z"/>
</g>
<path class="k2" d="M700 420a16 12 20 1 0 .1 0ZM748 452a9 7 0 1 0 .1 0ZM676 466a8 6 0 1 0 .1 0ZM960 452a18 13 -16 1 0 .1 0ZM1004 486a9 8 0 1 0 .1 0ZM918 424a8 7 0 1 0 .1 0ZM430 388a11 9 0 1 0 .1 0ZM406 430a7 6 0 1 0 .1 0ZM456 432a6 5 0 1 0 .1 0Z"/>
<g class="a-mouth">
  <path class="mouth" d="M326 452C410 566 600 612 790 548C530 846 206 716 148 506C200 552 262 520 326 452Z"/>
  <path class="tongue" d="M340 724C344 650 420 606 512 616C552 620 574 640 606 632C660 620 706 604 752 578C676 690 566 762 452 752C408 748 368 740 340 724Z"/>
  <path class="tongue-s" d="M340 724C410 732 486 716 552 684C614 654 668 622 716 592C664 682 566 762 452 752C408 748 368 740 340 724Z"/>
</g>
${draw(upperBack)}${draw(upperTeeth)}
<path class="k4" d="M314 440C334 430 352 436 364 452C444 548 616 588 782 532C806 524 820 540 808 560C798 576 772 578 748 584C604 618 424 586 326 484C310 468 302 450 314 440Z"/>
<path class="k5" d="M322 446C336 440 348 446 358 458C392 500 440 530 496 550C430 544 366 512 330 470C322 460 318 452 322 446Z"/>
${draw(lowerBack)}
<g class="a-cursor" transform="translate(402 604) rotate(-12) scale(1.12)"><path class="black" d="M-7 -14L-7 106L20 82L38 124L64 112L46 72L82 70Z"/><path class="white" d="M1 4L1 88L22 67L42 110L53 105L34 63L64 62Z"/></g>
<g class="a-jaw">
${draw(lowerTeeth)}
  <path class="k4" d="M138 492C156 480 172 490 178 508C240 706 530 818 770 570C792 550 820 562 812 588C720 780 540 852 392 820C258 790 160 678 130 536C126 516 126 500 138 492Z"/>
  <path class="k5 rim-lip" d="M146 506C156 500 164 506 168 518C204 640 310 740 446 760C306 764 186 668 144 536C140 522 140 512 146 506Z"/>
  <path class="k3" d="M300 742a10 8 0 1 0 .1 0ZM340 770a7 6 0 1 0 .1 0ZM262 706a7 6 0 1 0 .1 0ZM560 776a10 8 0 1 0 .1 0ZM604 758a7 6 0 1 0 .1 0ZM500 796a6 5 0 1 0 .1 0Z"/>
</g>
<g class="a-beard">
  <path class="k4" d="M196 716C184 740 172 760 150 774C152 750 158 720 172 694ZM238 772C232 806 220 832 196 852C196 822 204 786 218 756ZM292 818C292 850 284 880 264 904C258 874 262 838 270 806ZM352 850C356 880 352 906 338 930C328 904 326 872 330 844Z"/>
</g>
<g class="a-eye">
  <path class="k2" d="M452 356C450 284 506 238 572 240C640 242 688 292 684 360C680 424 630 464 566 460C500 458 454 416 452 356Z"/>
  <circle class="k4" cx="568" cy="354" r="96"/>
  <circle class="white" cx="566" cy="350" r="80"/>
  <g class="a-pupil"><circle class="k3" cx="566" cy="350" r="46"/><circle class="black" cx="566" cy="350" r="34"/><circle class="white" cx="549" cy="333" r="12"/><circle class="white" cx="582" cy="366" r="5"/></g>
  <path class="k3 a-lid" d="M458 322C472 256 532 222 594 238C644 250 676 290 682 336C612 282 528 278 458 322Z"/>
  <path class="k2" d="M452 330C466 252 536 214 602 230C652 242 684 284 690 334C684 340 678 338 674 332C656 286 626 258 584 250C530 242 482 272 466 326C464 336 452 340 452 330Z"/>
</g>
`;
