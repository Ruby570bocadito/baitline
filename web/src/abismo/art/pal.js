// The companion: a small pale fish with a headlamp and a school backpack. It stands for the student. It faces right;
// the page turns it round when it swims the other way. Five moods share one body: eyes, lids and mouth change.
// viewBox 0 0 240 190.
import { r1 } from './util.js';

export const PAL_BOX = [0, 0, 240, 190];
/** Where the light leaves the headlamp. */
export const PAL_LAMP = [194, 38];
export const MOODS = ['curious', 'alarmed', 'doubt', 'happy', 'focus'];

const N = { x: 152, y: 98 }; // the near eye
const F = { x: 191, y: 93 }; // the far one

/** A lid: the part of a circle above (or below) a slanted chord, with the lash line along the chord. */
function lid(c, r, cut, tilt, low = false) {
  const h = Math.sqrt(Math.max(0, r * r - cut * cut));
  const s = low ? 1 : -1;
  const [x1, y1, x2, y2] = [c.x - h, c.y + s * cut - tilt, c.x + h, c.y + s * cut + tilt];
  const arc = `M${r1(x1)} ${r1(y1)}A${r} ${r} 0 0 ${low ? 0 : 1} ${r1(x2)} ${r1(y2)}Z`;
  return `<path class="p-lid" d="${arc}"/>${low ? '' : `<path class="p-line-s" d="M${r1(x1 + 2)} ${r1(y1)}L${r1(x2 - (c === F ? 5 : 2))} ${r1(y2)}"/>`}`;
}

const eye = (c, r, pr, look, spark) => `<circle class="p-ring" cx="${c.x}" cy="${c.y}" r="${r + 5}"/><circle class="p-white" cx="${c.x}" cy="${c.y}" r="${r}"/>
<g class="p-look"><circle class="p-black" cx="${c.x + look[0]}" cy="${c.y + look[1]}" r="${pr}"/><circle class="p-white" cx="${c.x + look[0] - pr * 0.34}" cy="${c.y + look[1] - pr * 0.36}" r="${r1(spark)}"/></g>`;

const eyes = ({ near = 25, far = 18, pn = 14, pf = 10, look = [5, 0], cut, tilt = 0, low }) => `
${eye(F, far, pf, [look[0] * 0.7, look[1]], pf * 0.32)}${cut !== undefined ? lid(F, far + 5.6, cut * 0.72, tilt * 0.6) : ''}
${eye(N, near, pn, look, pn * 0.33)}${cut !== undefined ? lid(N, near + 5.6, cut, tilt) : ''}${low !== undefined ? lid(N, near + 5.6, low, 0, true) : ''}`;

const FACE = {
  curious: `${eyes({ near: 26, far: 19, pn: 16, pf: 11.5, look: [5, 0] })}<path class="p-line-s" d="M174 134Q181 141 190 135"/>`,
  alarmed: `${eyes({ near: 30, far: 22, pn: 8, pf: 6, look: [6, 1] })}<path class="p-black" d="M172 141C171 132 180 128 187 131C194 134 193 148 185 151C177 153 172 149 172 141Z"/><path class="p-trap" d="M176 147C179 142 187 142 190 145C187 152 179 153 176 147Z"/>`,
  doubt: `${eyes({ near: 25, far: 18, pn: 12.5, pf: 9, look: [8, 4], cut: 5, tilt: -1 })}<path class="p-line-s" d="M174 139L191 134"/>`,
  happy: `<path class="p-line-s p-thick" d="M130 104Q152 78 174 102M183 97Q193 83 205 95"/><path class="p-black" d="M164 128Q179 135 195 126Q194 149 179 149Q166 148 164 128Z"/><path class="p-trap" d="M171 142Q180 136 190 140Q186 149 179 149Q174 148 171 142Z"/>`,
  focus: `${eyes({ near: 25, far: 18, pn: 14, pf: 10, look: [7, 2], cut: 14, tilt: 3 })}<path class="p-line-s" d="M175 138Q182 135 190 138"/>`,
};

/** The fish round a given face. */
const BODY = (face) => `
<g class="p-tail"><path class="p-fin" d="M54 100C42 74 26 54 10 49C1 47 1 58 5 68C9 82 15 90 15 100C15 110 7 121 4 133C1 145 4 153 13 150C30 144 44 126 54 106Z"/><path class="p-fin-l" d="M44 98C36 82 26 70 15 63C19 78 25 90 29 100C25 112 19 123 15 138C28 129 38 116 44 104Z"/></g>
<g class="p-bag"><path class="p-bag-d" d="M64 22C67 9 92 4 100 14L106 27L97 30L91 20C86 16 78 18 76 25L72 36Z"/><path class="p-bag-b" d="M42 62C39 40 51 27 70 24L98 21C112 20 120 29 120 42L118 92L48 98Z"/><path class="p-bag-p" d="M50 68C49 59 55 54 63 53L84 50C92 49 97 54 97 62L98 80L54 86Z"/><path class="p-bag-d" d="M61 62L86 59L86 65L62 68Z"/></g>
<path class="p-body" d="M212 104C212 64 178 36 129 36C84 36 53 62 40 102C50 140 84 166 131 166C180 166 212 143 212 104Z"/>
<path class="p-shade" d="M43 111C56 145 89 166 131 166C178 166 210 144 212 109C200 134 168 147 131 147C93 147 62 135 43 111Z"/>
<path class="p-band" d="M107 38C92 64 90 126 104 163C112 165 122 166 131 166C113 128 114 66 130 36C122 36 113 37 107 38ZM74 52C63 74 62 124 72 146L86 156C75 126 76 78 90 43Z"/>
<path class="p-bag-b" d="M97 41C104 38 110 37 115 37C109 62 109 92 115 118L101 120C95 92 93 62 97 41Z"/>
<g class="p-side"><path class="p-fin" d="M112 120C92 112 73 116 60 129C68 132 72 135 73 142C80 143 83 147 84 154C101 154 115 144 121 129Z"/><path class="p-fin-l" d="M109 124C96 121 86 123 77 129C84 131 88 136 90 142C100 141 107 136 111 129Z"/></g>
<path class="p-bag-d" d="M112 37C160 32 204 60 212 100C196 68 160 47 111 47Z"/>
${face}
<g class="p-head"><path class="p-bag-b" d="M147 24L177 19C184 18 188 22 190 28L193 44C194 51 190 55 184 56L158 60C151 61 147 58 146 51L143 34C142 28 143 25 147 24Z"/><path class="p-lamp" d="M179 18C188 17 196 26 198 37C199 48 194 56 186 57C179 56 174 48 173 38C172 28 174 20 179 18Z"/><path class="p-shade" d="M179 18C174 20 172 28 173 38C174 48 179 56 186 57C189 56 191 55 193 52C186 50 182 44 181 36C180 29 182 23 186 20C184 18 181 18 179 18Z"/></g>
`;
/** One mood of the fish as SVG markup. */
export const pal = (mood = 'curious') => BODY(FACE[mood]);
/** The fish with every face in it; art.css shows the one named by data-mood on the svg. */
export const PAL = BODY(MOODS.map((m) => `<g class="face f-${m}">${FACE[m]}</g>`).join(''));
