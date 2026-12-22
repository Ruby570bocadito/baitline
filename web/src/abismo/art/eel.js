// "Paste this command": a gulper eel whose body is the line itself. The real one is mostly mouth, and it does carry a
// light at the tip of its tail. Two drawings, tail and head; the page sets the command between them as real text on a
// bar of the same colour, so its height is BODY / HEAD height.
import { on, tooth } from './util.js';

export const EEL_HEAD_BOX = [0, 0, 520, 420];
export const EEL_TAIL_BOX = [0, 0, 420, 420];
/** The body's top edge and height where it meets the head and the tail, in both drawings. */
export const EEL_BODY = { y: 96, h: 92 };

const UP = [150, 188, 260, 214, 380, 196, 486, 120];
const LOW = [120, 208, 170, 392, 380, 440, 500, 214];
const row = (list, b, up) => list.map(([t, len, base, lean = 0, bend = 0]) => {
  const p = on(b, t); const k = tooth(p.x, p.y, (up ? -90 : 90) + lean, len, base, bend, up ? -1 : 1);
  return `<path class="tooth" d="${k.body}"/><path class="tooth-s" d="${k.shade}"/>`;
}).join('');

export const EEL_HEAD = `
<path class="mouth" d="M120 188C230 220 390 206 492 112C512 150 512 190 500 220C400 440 180 400 110 210Z"/>
<path class="tongue" d="M196 322C220 270 290 262 340 282C380 296 416 284 446 262C400 344 330 384 262 370C234 364 212 346 196 322Z"/>
<path class="tongue-s" d="M196 322C250 342 330 334 446 262C400 344 330 384 262 370C234 364 212 346 196 322Z"/>
${row([[0.3, 30, 9, 0], [0.45, 46, 11, 4], [0.6, 34, 9, 0], [0.75, 54, 12, 6, 4], [0.9, 38, 10, 10]], UP, false)}
<path class="eel" d="M0 96L150 96C240 96 300 84 370 54C420 32 474 40 498 74C512 94 506 118 484 132C390 212 230 226 110 192L0 188Z"/>
<path class="k4" d="M0 96L150 96C240 96 300 84 370 54C410 36 452 38 478 56C410 58 360 92 296 112C220 134 110 126 0 124Z"/>
<circle class="k5" cx="424" cy="82" r="32"/><circle class="white" cx="426" cy="82" r="25"/><g class="a-pupil"><circle class="black" cx="434" cy="86" r="12"/><circle class="white" cx="429" cy="80" r="4"/></g>
<path class="eel" d="M394 72C400 44 446 42 456 74C436 64 414 64 394 72Z"/>
<g class="e-jaw">
${row([[0.24, 40, 11, 4], [0.38, 62, 13, -4, 6], [0.52, 36, 10], [0.66, 70, 14, 4, -6], [0.8, 44, 11, -4], [0.92, 58, 12, -8, 4]], LOW, true)}
<path class="eel" d="M40 188C100 178 124 190 134 216C190 384 392 404 478 210C486 194 508 196 512 214C516 232 506 260 492 284C430 398 300 440 196 396C110 360 50 270 40 188Z"/>
<path class="k4" d="M474 218C484 198 506 200 510 216C512 232 504 256 494 276C448 356 372 402 288 408C378 380 440 316 474 218Z"/>
</g>
`;
export const EEL_TAIL = `
<path class="eel" d="M420 96L420 188C300 186 216 214 160 262C110 304 84 334 50 326C24 320 18 292 34 274C46 260 66 264 70 280C92 274 110 250 138 220C196 156 290 98 420 96Z"/>
<path class="k4" d="M420 96L420 124C300 122 214 164 160 220C130 252 104 282 74 294C72 290 72 284 70 280C92 274 110 250 138 220C196 156 290 98 420 96Z"/>
<circle class="lamp" cx="46" cy="300" r="34"/><path class="lamp-s" d="M46 334A34 34 0 0 1 14 308C28 322 56 322 78 290A34 34 0 0 1 46 334Z"/>
`;
