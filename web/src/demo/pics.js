// The picture in the player of each made-up video of the test page, by the video's id: 640 by 320, flat, in the tones of the
// game's thumbnails (art/art.css, .art.thumb). They leave the middle free for the play button. Yellow is bait here as on
// the whole site, so only the lure's picture shouts in it. The one word they carry reads the same in both languages.
const rects = (cls, list, rx = 0) => list.map(([x, y, w, h]) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}"${rx ? ` rx="${rx}"` : ''}/>`).join('');
const ring = (cls, x, y, R, r) => `<path class="${cls}" fill-rule="evenodd" d="M${x - R} ${y}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0ZM${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z"/>`;
const disc = (cls, x, y, r) => `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}"/>`;
const cloud = (x, y, s) => `<path class="k4" d="M${x} ${y}h${70 * s}a${14 * s} ${14 * s} 0 0 0 ${-6 * s} ${-26 * s}a${20 * s} ${20 * s} 0 0 0 ${-36 * s} ${-8 * s}a${15 * s} ${15 * s} 0 0 0 ${-26 * s} ${12 * s}a${11 * s} ${11 * s} 0 0 0 ${-2 * s} ${22 * s}Z"/>`;
/** A person seen from far away: a head and a coat, standing at x on the line y. */
const person = (x, y, s = 1) => `${disc('k1', x, y - 74 * s, 17 * s)}<path class="k1" d="M${x - 15 * s} ${y - 53 * s}h${30 * s}l${8 * s} ${53 * s}h${-46 * s}Z"/>`;

// One block of a texture pack: a square, a band of another tone on top and a few loose pixels.
const tile = (x, y, base, dots) =>
  `${rects(base, [[x, y, 48, 50]], 6)}${rects(dots, [[x, y, 48, 13]], 6)}${rects(dots, [[x + 8, y + 22, 8, 8], [x + 28, y + 18, 8, 8], [x + 20, y + 34, 8, 8], [x + 36, y + 34, 6, 6]], 1)}`;
const TILES = [['k3', 'k5'], ['k4', 'k6'], ['k5', 'k3'], ['k2', 'k4'], ['k6', 'k4'], ['k3', 'k6'], ['k4', 'k2'], ['k5', 'k6'], ['k4', 'k5'], ['k2', 'k5'], ['k6', 'k3'], ['k3', 'k4']];

export const PICS = {
  // The aim that never misses: the sight sits on the head of someone who has just built a wall.
  bltDemoLure: `<rect class="k3" width="640" height="320"/>${disc('k4', 524, 150, 132)}
<path class="k2" d="M0 236C90 190 190 206 300 236S520 236 640 204V320H0Z"/>
<path class="k6" d="M404 292V182H500V292ZM560 292V136H640V292Z"/><path class="k5" d="M500 292L560 212V292ZM500 182H560V212L500 262Z"/>
<path class="k2" d="M404 230H500V240H404ZM447 182H457V292H447ZM560 208H640V218H560ZM596 136H606V292H596ZM500 281L560 201V216L500 296Z"/>
<path class="k1" d="M0 290C150 268 420 276 640 290V320H0Z"/>
${person(452, 182)}${person(96, 288, 1.25)}<path class="k1" d="M104 224L164 200L168 209L112 238Z"/>
${[[182, 199], [214, 188], [246, 177], [278, 166], [358, 139], [390, 128]].map(([x, y]) => `<path class="white" d="M${x} ${y}l17 -6l2 5l-17 6Z"/>`).join('')}
${ring('white', 452, 108, 40, 33)}${rects('white', [[448.5, 54, 7, 26], [448.5, 136, 7, 26], [398, 104.5, 26, 7], [480, 104.5, 26, 7]])}
<g transform="rotate(-4 40 100)"><text class="lamp t-word" x="28" y="98" font-size="77">AIMBOT</text></g>
<g transform="rotate(-4 40 140)"><rect class="lamp" x="32" y="116" width="104" height="42" rx="10"/><text class="black t-word" x="42" y="148" font-size="34">2026</text></g>`,

  // A window with the blocks of a texture pack, and the blocky character who wears them.
  bltDemoSign: `<rect class="k3" width="640" height="320"/>${cloud(368, 88, 1.1)}<path class="k2" d="M0 246H640V320H0Z"/>
<rect class="k1" x="30" y="34" width="250" height="246" rx="20"/><path class="k4" d="M50 34H260a20 20 0 0 1 20 20V70H30V54a20 20 0 0 1 20 -20Z"/>${[52, 74, 96].map((x) => disc('k6', x, 52, 7)).join('')}
${TILES.map(([base, dots], i) => tile(48 + (i % 4) * 55, 88 + Math.floor(i / 4) * 60, base, dots)).join('')}
<g transform="translate(-26 -14) scale(1.06)"><path class="k4" d="M432 176h40v84h-40ZM560 176h40v84h-40Z"/><rect class="k6" x="476" y="172" width="80" height="84" rx="8"/><path class="k4" d="M476 256h38v64h-38ZM518 256h38v64h-38Z"/>
<rect class="k5" x="470" y="86" width="92" height="82" rx="16"/><rect class="k1" x="493" y="112" width="11" height="20" rx="5"/><rect class="k1" x="528" y="112" width="11" height="20" rx="5"/><rect class="k1" x="500" y="144" width="32" height="7" rx="3"/></g>`,

  // Practice: a target with its hits in the middle, and the five tips of the title.
  bltDemoTips: `<rect class="k4" width="640" height="320"/>${cloud(300, 78, 1)}<path class="k3" d="M0 238C120 208 250 250 380 230S560 214 640 234V320H0Z"/><path class="k2" d="M0 286C160 268 420 276 640 290V320H0Z"/>
<path class="k1" d="M78 304L114 214H130L98 304ZM212 304L180 214H196L232 304Z"/>
${disc('k1', 155, 146, 122)}${disc('k6', 155, 146, 112)}${disc('k3', 155, 146, 88)}${disc('k6', 155, 146, 64)}${disc('k3', 155, 146, 40)}${disc('white', 155, 146, 18)}
${disc('k1', 162, 139, 8)}${disc('k1', 144, 151, 8)}${disc('k1', 176, 166, 8)}
<text class="white t-word" x="424" y="262" font-size="270">5</text>`,
};
