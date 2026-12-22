// Free cheats: a mimic. The loot chest that every player has met: it shines inside, it is locked with a password, and it
// has teeth. The band across it is a zip, because the download is one. viewBox 0 0 800 640.
import { on, tooth } from './util.js';

export const CHEST_BOX = [0, 0, 800, 640];
const row = (list, b, up) => list.map(([t, len, base, lean = 0, bend = 0]) => {
  const p = on(b, t);
  const k = tooth(p.x, p.y, (up ? -90 : 90) + lean, len, base, bend, up ? -1 : 1);
  return `<path class="tooth" d="${k.body}"/><path class="tooth-s" d="${k.shade}"/>`;
}).join('');
const RIM_TOP = [128, 254, 300, 226, 500, 226, 672, 254];
const RIM_LOW = [112, 372, 300, 384, 500, 384, 688, 372];
const zip = Array.from({ length: 21 }, (_, i) => `<path class="k6" d="M${150 + i * 25} ${i % 2 ? 486 : 474}h13v18h-13z"/>`).join('');

export const CHEST = `
<g class="c-inside">
  <path class="mouth" d="M112 246C250 206 550 206 688 246L700 388L100 388Z"/>
  <path class="lamp" d="M138 388C150 340 190 318 230 330C250 292 312 284 342 312C372 280 440 280 462 314C496 288 556 296 572 334C612 322 652 344 662 388Z"/>
  <path class="lamp-s" d="M176 388C186 362 214 350 240 360C256 336 292 332 312 352C300 366 292 376 288 388ZM388 388C394 360 420 344 448 352C470 334 508 340 522 362C516 372 512 380 510 388Z"/>
  <g class="c-eyes">
    <circle class="black" cx="318" cy="292" r="40"/><circle class="white" cx="318" cy="292" r="31"/><g class="a-pupil"><circle class="black" cx="308" cy="298" r="14"/><circle class="white" cx="303" cy="292" r="4.500"/></g>
    <circle class="black" cx="462" cy="280" r="52"/><circle class="white" cx="462" cy="280" r="42"/><g class="a-pupil"><circle class="black" cx="448" cy="288" r="18"/><circle class="white" cx="441" cy="280" r="6"/></g>
    <path class="mouth" d="M268 262C292 238 340 240 362 272L362 246L268 238ZM404 246C436 216 498 226 516 268L520 222L404 216Z"/>
  </g>
</g>
<g class="c-lid">
  <path class="k3" d="M108 262C96 116 190 40 400 36C610 40 704 116 692 262C560 222 240 222 108 262Z"/>
  <path class="k2" d="M108 262C96 116 190 40 400 36C420 36 440 37 458 38C268 48 196 128 202 238C166 244 134 252 108 262ZM330 40C300 90 290 160 294 226L330 224C328 158 340 92 370 37ZM500 41C526 92 536 160 532 227L568 231C572 160 560 98 534 45Z"/>
  <path class="k5" d="M100 250C240 206 560 206 700 250C710 254 712 270 702 276C694 282 684 278 676 276C550 240 250 240 124 276C114 280 102 282 96 274C90 264 92 254 100 250Z"/>
  <path class="k6" d="M104 258C240 216 440 212 560 226C420 220 240 228 112 266C104 268 100 262 104 258Z"/>
  <g class="k2"><circle cx="150" cy="258" r="6"/><circle cx="246" cy="240" r="6"/><circle cx="350" cy="232" r="6"/><circle cx="450" cy="232" r="6"/><circle cx="554" cy="240" r="6"/><circle cx="650" cy="258" r="6"/></g>
  <path class="k4" d="M150 150C168 100 210 72 262 60C222 88 194 126 186 178C172 182 152 172 150 150Z"/>
  ${row([[0.05, 54, 14, -4], [0.15, 82, 17, 4, 6], [0.27, 40, 13], [0.4, 62, 15, -4], [0.6, 44, 13, 4], [0.72, 90, 18, -4, -8], [0.84, 48, 14], [0.95, 64, 15, 4]], RIM_TOP, false)}
</g>
<g class="c-base">
  ${row([[0.04, 58, 15, 6], [0.14, 34, 12], [0.23, 78, 17, -4, 6], [0.77, 56, 15, 4, -4], [0.87, 86, 18, -4, 6], [0.96, 44, 13]], RIM_LOW, true)}
  <path class="k3" d="M104 372L696 372L664 604C662 616 654 622 642 622L158 622C146 622 138 616 136 604Z"/>
  <path class="k2" d="M104 372L250 372L268 622L158 622C146 622 138 616 136 604ZM360 372L396 372L398 622L364 622ZM506 372L542 372L532 622L498 622Z"/>
  <path class="k5" d="M96 360L704 360C714 360 720 368 718 378L714 396C712 404 706 408 698 408L102 408C94 408 88 404 86 396L82 378C80 368 86 360 96 360Z"/>
  <path class="k6" d="M96 366L520 366C420 376 240 378 96 378C88 376 88 368 96 366Z"/>
  <path class="k1" d="M122 458L678 458L670 508L130 508Z"/>${zip}
</g>
<g class="c-tongue">
  <path class="tongue" d="M330 366C330 344 452 340 456 366C460 420 440 452 470 490C500 528 560 520 566 560C572 604 504 632 452 604C396 574 340 520 332 440Z"/>
  <path class="tongue-s" d="M392 362C390 430 404 494 452 540C476 562 512 566 540 560C520 584 484 590 456 574C408 546 372 480 370 362Z"/>
</g>
<g class="c-lock">
  <path class="k1" d="M196 430C196 384 266 384 266 430L266 462L248 462L248 434C248 410 214 410 214 434L214 462L196 462Z"/>
  <path class="k6" d="M184 452L278 452C286 452 292 458 292 466L288 536C288 546 280 552 270 552L192 552C182 552 174 546 174 536L170 466C170 458 176 452 184 452Z"/>
  <path class="k5" d="M252 452L278 452C286 452 292 458 292 466L288 536C288 546 280 552 270 552L244 552C252 520 256 486 252 452Z"/>
  <path class="black" d="M231 480a14 14 0 0 1 8 25.500l5 21h-26l5 -21a14 14 0 0 1 8 -25.500Z"/>
</g>
`;
