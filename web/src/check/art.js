// The drawings of /check. A file is something picked up in the sea, still shut:
//   chest      an archive (ZIP, RAR, 7z, a disk image): the home page's loot chest with its lid down
//   submarine  a program or an installer: a machine that does things once it is started
//   bottle     anything else: a message inside (a document, a script's orders, a shortcut, a picture)
// Each one is drawn twice on the same 800 × 640 box: `shut`, in the k1–k6 tones of web/src/abismo/art/art.css, for the
// dark and for the edge of the light; and `xray`, its walls only, for the light itself. What is inside is never drawn
// here: the page puts the real contents of the file there (xray.js). Classes only, no style attribute and no text.
import { r1 } from '../abismo/art/util.js';

export const VESSEL_BOX = [0, 0, 800, 640];

const zip = (cls) => Array.from({ length: 21 }, (_, i) => `<path class="${cls}" d="M${150 + i * 25} ${i % 2 ? 486 : 474}h13v18h-13z"/>`).join('');
const dots = (cls, list) => list.map(([x, y, r]) => `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}"/>`).join('');

// --- the chest ----------------------------------------------------------------------------------------------------------
const LID = 'M104 338C94 198 188 120 400 116C612 120 706 198 696 338Z';
const BASE = 'M106 388L694 388L664 604C662 616 654 622 642 622L158 622C146 622 138 616 136 604Z';
const RIM = 'M96 328L704 328C714 328 720 336 718 346L712 384C710 392 704 396 696 396L104 396C96 396 90 392 88 384L82 346C80 336 86 328 96 328Z';
const STRAPS = 'M330 120C300 170 288 238 290 330L330 330C328 236 340 172 372 117ZM500 121C526 172 538 240 536 330L574 330C576 238 562 178 534 125Z';
const LEGS = 'M362 396L396 396L398 622L364 622ZM506 396L540 396L532 622L498 622Z';
const LOCK = {
  loop: 'M196 424C196 378 266 378 266 424L266 456L248 456L248 428C248 404 214 404 214 428L214 456L196 456Z',
  body: 'M184 446L278 446C286 446 292 452 292 460L288 530C288 540 280 546 270 546L192 546C182 546 174 540 174 530L170 460C170 452 176 446 184 446Z',
  side: 'M252 446L278 446C286 446 292 452 292 460L288 530C288 540 280 546 270 546L244 546C252 514 256 480 252 446Z',
  hole: 'M231 474a14 14 0 0 1 8 25.500l5 21h-26l5 -21a14 14 0 0 1 8 -25.500Z',
};

export const CHEST = {
  shut: `<path class="k3" d="${LID}"/>
<path class="k2" d="M104 338C94 198 188 120 400 116C420 116 440 117 458 118C268 128 196 208 202 338ZM330 120C300 170 288 238 290 338L330 338C328 236 340 172 372 117ZM500 121C526 172 538 240 536 338L574 338C576 238 562 178 534 125Z"/>
<path class="k4" d="M150 232C168 180 210 152 262 140C222 168 194 206 186 258C172 262 152 252 150 232Z"/>
<path class="k3" d="${BASE}"/>
<path class="k2" d="M106 388L250 388L268 622L158 622C146 622 138 616 136 604ZM360 388L396 388L398 622L364 622ZM506 388L542 388L532 622L498 622Z"/>
<path class="k1" d="M122 458L678 458L670 508L130 508Z"/>${zip('k6')}
<path class="k5" d="${RIM}"/><path class="k2" d="M84 358L716 358L715 365L85 365Z"/><path class="k6" d="M96 335L520 335C420 345 240 347 96 347C88 345 88 337 96 335Z"/>
${dots('k2', [[150, 379, 6], [250, 379, 6], [350, 379, 6], [450, 379, 6], [550, 379, 6], [650, 379, 6]])}
<path class="k1" d="${LOCK.loop}"/><path class="k6" d="${LOCK.body}"/><path class="k5" d="${LOCK.side}"/><path class="black" d="${LOCK.hole}"/>`,
  xray: `<path class="x-wall" d="${LID}"/><path class="x-wall" d="${BASE}"/>
<path class="x-strap" d="${STRAPS}"/><path class="x-strap" d="${LEGS}"/>
<path class="x-rim" d="${RIM}"/>${zip('x-bone')}`,
  lock: `<path class="x-lock" d="${LOCK.loop}"/><path class="x-lock" d="${LOCK.body}"/><path class="x-hole" d="${LOCK.hole}"/>`,
};

// --- the submarine --------------------------------------------------------------------------------------------------------
const HULL = 'M84 376C84 296 162 244 280 244L556 244C650 244 712 300 716 376C712 452 650 508 556 508L280 508C162 508 84 456 84 376Z';
const TOWER = 'M336 250L352 166C354 154 364 146 376 146L476 146C488 146 498 154 500 166L516 250Z';
const FIN = 'M628 262L694 184C704 174 722 180 722 196L716 336Z';
const FIN_LOW = 'M628 490L694 568C704 578 722 572 722 556L716 416Z';
const BLADES = 'M752 376C738 336 742 292 764 276C788 294 788 342 766 376C788 410 788 460 764 476C742 462 738 416 752 376Z';
const port = (x, y, r) => `<circle class="k5" cx="${x}" cy="${y}" r="${r}"/><circle class="k1" cx="${x}" cy="${y}" r="${r1(r * 0.72)}"/><path class="k4" d="M${x - r * 0.46} ${y - r * 0.06}A${r1(r * 0.5)} ${r1(r * 0.5)} 0 0 1 ${x - 2} ${r1(y - r * 0.5)}L${x} ${r1(y - r * 0.3)}A${r1(r * 0.3)} ${r1(r * 0.3)} 0 0 0 ${r1(x - r * 0.27)} ${y}Z"/>`;

export const SUB = {
  shut: `<path class="k2" d="M444 150L444 92C444 74 432 62 414 62L388 62C378 62 372 68 372 77C372 86 378 92 388 92L412 92C416 92 418 94 418 98L418 150Z"/><circle class="k6" cx="380" cy="77" r="20"/><circle class="k1" cx="380" cy="77" r="11"/>
<path class="k2" d="${FIN}"/><path class="k2" d="${FIN_LOW}"/>
<path class="k4" d="${BLADES}"/><path class="k5" d="M752 376C738 336 742 292 764 276C762 310 760 346 758 376Z"/>
<path class="k2" d="${TOWER}"/><path class="k3" d="M372 250L386 172C387 166 391 162 397 162L476 162C484 162 489 166 490 174L504 250Z"/>
<rect class="k5" x="338" y="136" width="176" height="24" rx="12"/>
<path class="k3" d="${HULL}"/>
<path class="k2" d="M88 402C104 466 178 508 280 508L556 508C638 508 698 466 712 402C686 446 628 470 552 470L284 470C188 470 116 448 88 402Z"/>
<path class="k4" d="M172 296C200 274 238 262 286 260L452 260C392 274 306 272 246 292C216 302 196 318 182 334C166 332 160 308 172 296Z"/>
<path class="k2" d="M306 245h9v262h-9zM598 249h9v254h-9z"/>
${port(208, 372, 52)}${port(382, 372, 38)}${port(500, 372, 38)}
${dots('k2', [[330, 272, 5], [330, 330, 5], [330, 420, 5], [330, 478, 5], [622, 290, 5], [622, 346, 5], [622, 404, 5], [622, 460, 5]])}
<path class="k5" d="M708 348L752 360L752 392L708 404Z"/>`,
  xray: `<path class="x-wall thin" d="${FIN}"/><path class="x-wall thin" d="${FIN_LOW}"/><path class="x-wall thin" d="${BLADES}"/><path class="x-line" d="M431 146V92C431 82 425 76 415 76H388"/><circle class="x-ring" cx="380" cy="77" r="17"/>
<path class="x-wall" d="${TOWER}"/><path class="x-rim" d="M350 136H502A12 12 0 0 1 502 160H350A12 12 0 0 1 350 136Z"/><path class="x-line" d="M400 184V230M452 184V230M400 200H452M400 216H452"/>
<path class="x-wall" d="${HULL}"/>`,
  lock: '',
};

// --- the bottle -----------------------------------------------------------------------------------------------------------
const GLASS = 'M120 318C120 262 160 230 214 230L486 230C536 230 566 262 596 302C610 320 626 328 650 328L702 328L702 420L650 420C626 420 610 428 596 446C566 486 536 518 486 518L214 518C160 518 120 486 120 430Z';
const CORK = 'M716 338L764 332C772 331 778 336 778 344L778 404C778 412 772 417 764 416L716 410Z';
const TILT = 'rotate(-9 420 374)';

export const BOTTLE = {
  shut: `<g transform="${TILT}"><path class="k2" d="${CORK}"/><path class="k4" d="M716 338L764 332C772 331 778 336 778 344L778 362L716 364Z"/>
<path class="k3" d="${GLASS}"/>
<path class="k2" d="M120 404L120 430C120 486 160 518 214 518L486 518C536 518 566 486 596 446C610 428 626 420 650 420L702 420L702 392C660 392 616 392 586 414C552 440 536 474 478 474L222 474C166 474 130 452 120 404Z"/>
<path class="k4" d="M160 306C168 274 194 258 226 256L420 256C360 268 276 266 226 280C200 288 186 302 178 326C164 328 158 318 160 306Z"/>
<path class="k5" d="M214 296L470 296C480 296 486 302 486 312L486 442C486 452 480 458 470 458L214 458C204 458 198 452 198 442L198 312C198 302 204 296 214 296Z"/>
<path class="k4" d="M230 326h176v16H230zM230 360h222v16H230zM230 394h140v16H230z"/>
<rect class="k5" x="686" y="316" width="36" height="116" rx="14"/></g>`,
  xray: `<g transform="${TILT}"><path class="x-wall thin" d="${CORK}"/><path class="x-wall" d="${GLASS}"/><rect class="x-rim" x="686" y="316" width="36" height="116" rx="14"/></g>`,
  lock: '',
};

export const VESSELS = { chest: CHEST, submarine: SUB, bottle: BOTTLE };
/** The outline alone, for what a disguised file pretends to be. */
export const OUTLINE = {
  chest: `<path d="${LID}"/><path d="${BASE}"/>`,
  submarine: `<path d="${TOWER}"/><path d="${HULL}"/>`,
  bottle: `<g transform="${TILT}"><path d="${GLASS}"/><path d="${CORK}"/></g>`,
};

// --- what can be inside: one small picture per kind of file, on a 96 × 96 box. i-b is its body, i-d what is cut in it. -----
const SHEET = 'M22 4H60L82 26V82A10 10 0 0 1 72 92H22A10 10 0 0 1 12 82V14A10 10 0 0 1 22 4Z';
const FOLD = 'M60 4L82 26H68A8 8 0 0 1 60 18Z';
export const ITEMS = {
  program: '<rect class="i-b" x="3" y="12" width="90" height="72" rx="13"/><path class="i-d" d="M3 32H93V37H3Z"/><circle class="i-d" cx="16" cy="22.500" r="4"/><circle class="i-d" cx="29" cy="22.500" r="4"/><path class="i-d" d="M40 48.500C40 46 42.600 44.500 44.800 45.700L61.500 55.200C63.700 56.500 63.700 59.500 61.500 60.800L44.800 70.300C42.600 71.500 40 70 40 67.500Z"/>',
  script: `<path class="i-b" d="${SHEET}"/><path class="i-d" d="${FOLD}"/><path class="i-l" d="M28 46L40 56L28 66M46 68H64"/>`,
  shortcut: `<path class="i-b" d="${SHEET}"/><path class="i-d" d="${FOLD}"/><path class="i-l" d="M32 72C32 56 40 48 60 48M50 37L61 48L50 59"/>`,
  installer: '<path class="i-b" d="M14 34H82V80A10 10 0 0 1 72 90H24A10 10 0 0 1 14 80Z"/><path class="i-b" d="M20 10H76L88 28H8Z"/><path class="i-l" d="M48 44V72M36 61L48 73L60 61"/>',
  archive: '<path class="i-b" d="M10 44C8 20 24 8 48 8C72 8 88 20 86 44Z"/><path class="i-b" d="M10 50H86L82 80A10 10 0 0 1 72 88H24A10 10 0 0 1 14 80Z"/><path class="i-d" d="M22 62h7v9h-7zM34 67h7v9h-7zM46 62h7v9h-7zM58 67h7v9h-7zM70 62h7v9h-7z"/>',
  disk: '<path class="i-b" fill-rule="evenodd" d="M48 6A42 42 0 1 1 48 90A42 42 0 0 1 48 6ZM48 38A10 10 0 1 0 48 58A10 10 0 0 0 48 38Z"/><path class="i-l" d="M20 48A28 28 0 0 1 48 20"/>',
  document: `<path class="i-b" d="${SHEET}"/><path class="i-d" d="${FOLD}"/><path class="i-l" d="M27 44H67M27 58H67M27 72H50"/>`,
  media: '<rect class="i-b" x="5" y="14" width="86" height="68" rx="12"/><circle class="i-d" cx="30" cy="36" r="8"/><path class="i-d" d="M14 72L38 48L52 60L66 42L84 64V70A4 4 0 0 1 80 74H16Z"/>',
  other: `<path class="i-b" d="${SHEET}"/><path class="i-d" d="${FOLD}"/><circle class="i-d" cx="31" cy="60" r="5"/><circle class="i-d" cx="47" cy="60" r="5"/><circle class="i-d" cx="63" cy="60" r="5"/>`,
  lock: '<path class="i-lock" fill-rule="evenodd" d="M30 44V30A18 18 0 0 1 66 30V44H72A8 8 0 0 1 80 52V82A8 8 0 0 1 72 90H24A8 8 0 0 1 16 82V52A8 8 0 0 1 24 44ZM40 44H56V30A8 8 0 0 0 40 30ZM48 56A8 8 0 0 0 44 71V79H52V71A8 8 0 0 0 48 56Z"/>',
  // What an account thief looks for, as in the anglerfish's belly: a key, a cookie and a password.
  key: '<path class="i-b" fill-rule="evenodd" d="M26 22A22 22 0 0 1 47 40H90V54H82V64H70V54H47A22 22 0 1 1 26 22ZM26 34A10 10 0 1 0 26 54A10 10 0 0 0 26 34Z"/>',
  cookie: '<path class="i-b" d="M48 8A40 40 0 1 0 88 50C78 54 70 48 72 38C60 40 52 32 56 22C50 20 46 14 48 8Z"/><circle class="i-d" cx="34" cy="38" r="6"/><circle class="i-d" cx="42" cy="62" r="7"/><circle class="i-d" cx="62" cy="66" r="5"/><circle class="i-d" cx="24" cy="56" r="4"/>',
  password: '<rect class="i-b" x="3" y="28" width="90" height="40" rx="12"/><circle class="i-d" cx="21" cy="48" r="6"/><circle class="i-d" cx="39" cy="48" r="6"/><circle class="i-d" cx="57" cy="48" r="6"/><circle class="i-d" cx="75" cy="48" r="6"/>',
};
