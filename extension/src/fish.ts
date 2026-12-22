// The companion: the small pale fish with a headlamp and a school backpack that goes with the reader on the website
// (web/src/abismo/art/pal.js draws the same one). It stands for the student, and its light is Baitline's. On YouTube only
// its face is shown, still, in the header of a warning or a note; the popup shows the whole fish, with the face of the
// tab's state. Plain data turned into SVG elements one by one: no markup is parsed, so it works under any page's rules.

const SVG = 'http://www.w3.org/2000/svg';

export type Mood = 'curious' | 'alarmed' | 'doubt' | 'happy' | 'focus';

const PAINT = {
  body: '#F2F6F7', shade: '#C3DEE4', band: '#8FD0DA', fin: '#3C97A6', bag: '#1B5A6B', pocket: '#2F8294', strap: '#0E3846',
  white: '#FFFFFF', ring: '#A9D6DE', black: '#06141B', tongue: '#FF7A6B',
} as const;

/** A shape: its paint and its path, a circle (x, y, radius), or a dark line (its path and its width). */
type Shape =
  | readonly [paint: keyof typeof PAINT, d: string]
  | readonly [paint: keyof typeof PAINT, x: number, y: number, r: number]
  | readonly [paint: 'line', d: string, width: number];

const r1 = (n: number) => Math.round(n * 10) / 10;

export function draw(parent: SVGElement, shapes: readonly Shape[], doc: Document = document): SVGElement {
  for (const [paint, at, y, r] of shapes) {
    const e = doc.createElementNS(SVG, typeof at === 'number' ? 'circle' : 'path');
    const set = (name: string, value: string | number) => e.setAttribute(name, String(value));
    if (typeof at === 'number') {
      set('cx', at);
      set('cy', y as number);
      set('r', r as number);
    } else set('d', at);
    if (paint === 'line') {
      set('fill', 'none');
      set('stroke', PAINT.black);
      set('stroke-width', y as number);
      set('stroke-linecap', 'round');
      set('stroke-linejoin', 'round');
    } else set('fill', PAINT[paint]);
    parent.append(e);
  }
  return parent;
}

// --- the face: the near eye, the far eye, their lids and the mouth, in the fish's own units (240 × 170) -----------------
const NEAR = { x: 152, y: 98 };
const FAR = { x: 191, y: 93 };

function eye(at: typeof NEAR, size: number, pupil: number, lookX: number, lookY: number): Shape[] {
  const [x, y] = [at.x + lookX, at.y + lookY];
  return [
    ['ring', at.x, at.y, size + 5], ['white', at.x, at.y, size], ['black', r1(x), r1(y), pupil],
    ['white', r1(x - pupil * 0.34), r1(y - pupil * 0.36), r1(pupil * 0.33)],
  ];
}

/** A half-closed lid: the part of the eye above a slanted line, and its lashes along that line. */
function lid(at: typeof NEAR, size: number, cut: number, tilt: number): Shape[] {
  const half = Math.sqrt(size * size - cut * cut);
  const [x1, y1, x2, y2] = [r1(at.x - half), r1(at.y - cut - tilt), r1(at.x + half), r1(at.y - cut + tilt)];
  return [
    ['body', `M${x1} ${y1}A${size} ${size} 0 0 1 ${x2} ${y2}Z`],
    ['line', `M${r1(x1 + 2)} ${y1}L${r1(x2 - (at === FAR ? 5 : 2))} ${y2}`, 5],
  ];
}

const FACE: Record<Mood, () => Shape[]> = {
  curious: () => [...eye(FAR, 19, 11.5, 3.5, 0), ...eye(NEAR, 26, 16, 5, 0), ['line', 'M174 134Q181 141 190 135', 5]],
  alarmed: () => [
    ...eye(FAR, 22, 6, 4.2, 1), ...eye(NEAR, 30, 8, 6, 1),
    ['black', 'M172 141C171 132 180 128 187 131C194 134 193 148 185 151C177 153 172 149 172 141Z'],
    ['tongue', 'M176 147C179 142 187 142 190 145C187 152 179 153 176 147Z'],
  ],
  doubt: () => [
    ...eye(FAR, 18, 9, 5.6, 4), ...lid(FAR, 23.6, 3.6, -0.6), ...eye(NEAR, 25, 12.5, 8, 4), ...lid(NEAR, 30.6, 5, -1),
    ['line', 'M174 139L191 134', 5],
  ],
  happy: () => [
    ['line', 'M130 104Q152 78 174 102M183 97Q193 83 205 95', 7],
    ['black', 'M164 128Q179 135 195 126Q194 149 179 149Q166 148 164 128Z'], ['tongue', 'M171 142Q180 136 190 140Q186 149 179 149Q174 148 171 142Z'],
  ],
  focus: () => [
    ...eye(FAR, 18, 10, 4.9, 2), ...lid(FAR, 23.6, 10.1, 1.8), ...eye(NEAR, 25, 14, 7, 2), ...lid(NEAR, 30.6, 14, 3),
    ['line', 'M175 138Q182 135 190 138', 5],
  ],
};

// --- the rest of the fish ---------------------------------------------------------------------------------------------
const TAIL: Shape[] = [
  ['fin', 'M54 100C42 74 26 54 10 49C1 47 1 58 5 68C9 82 15 90 15 100C15 110 7 121 4 133C1 145 4 153 13 150C30 144 44 126 54 106Z'],
  ['band', 'M44 98C36 82 26 70 15 63C19 78 25 90 29 100C25 112 19 123 15 138C28 129 38 116 44 104Z'],
];
const BACKPACK: Shape[] = [
  ['strap', 'M64 22C67 9 92 4 100 14L106 27L97 30L91 20C86 16 78 18 76 25L72 36Z'],
  ['bag', 'M42 62C39 40 51 27 70 24L98 21C112 20 120 29 120 42L118 92L48 98Z'],
  ['pocket', 'M50 68C49 59 55 54 63 53L84 50C92 49 97 54 97 62L98 80L54 86Z'], ['strap', 'M61 62L86 59L86 65L62 68Z'],
];
const BODY: Shape[] = [
  ['body', 'M212 104C212 64 178 36 129 36C84 36 53 62 40 102C50 140 84 166 131 166C180 166 212 143 212 104Z'],
  ['shade', 'M43 111C56 145 89 166 131 166C178 166 210 144 212 109C200 134 168 147 131 147C93 147 62 135 43 111Z'],
  ['band', 'M107 38C92 64 90 126 104 163C112 165 122 166 131 166C113 128 114 66 130 36C122 36 113 37 107 38ZM74 52C63 74 62 124 72 146L86 156C75 126 76 78 90 43Z'],
  ['bag', 'M97 41C104 38 110 37 115 37C109 62 109 92 115 118L101 120C95 92 93 62 97 41Z'],
];
const SIDE_FIN: Shape[] = [
  ['fin', 'M112 120C92 112 73 116 60 129C68 132 72 135 73 142C80 143 83 147 84 154C101 154 115 144 121 129Z'],
  ['band', 'M109 124C96 121 86 123 77 129C84 131 88 136 90 142C100 141 107 136 111 129Z'],
];
const STRAP: Shape[] = [['strap', 'M112 37C160 32 204 60 212 100C196 68 160 47 111 47Z']];
const HEADLAMP: Shape[] = [
  ['bag', 'M147 24L177 19C184 18 188 22 190 28L193 44C194 51 190 55 184 56L158 60C151 61 147 58 146 51L143 34C142 28 143 25 147 24Z'],
  ['white', 'M179 18C188 17 196 26 198 37C199 48 194 56 186 57C179 56 174 48 173 38C172 28 174 20 179 18Z'],
  ['shade', 'M179 18C174 20 172 28 173 38C174 48 179 56 186 57C189 56 191 55 193 52C186 50 182 44 181 36C180 29 182 23 186 20C184 18 181 18 179 18Z'],
];

/** Where the light leaves the headlamp, in the fish's units. */
export const LAMP_AT = { x: 194, y: 38 };
/** The whole fish, and its face alone. */
export const FISH_BOX = [0, 6, 240, 162] as const;

const svgElement = (box: readonly number[], cls: string, doc: Document): SVGSVGElement => {
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', box.join(' '));
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  return svg;
};

/** The parts of the fish, back to front, each in a group of its own so the popup can move its tail and fin. */
export function fishParts(mood: Mood, doc: Document = document): SVGElement {
  const fish = doc.createElementNS(SVG, 'g');
  const parts: [string, Shape[]][] = [['tail', TAIL], ['bag', BACKPACK], ['body', BODY], ['fin', SIDE_FIN], ['face', [...STRAP, ...FACE[mood](), ...HEADLAMP]]];
  for (const [name, shapes] of parts) {
    const g = doc.createElementNS(SVG, 'g');
    g.setAttribute('class', `fish-${name}`);
    fish.append(draw(g, shapes, doc));
  }
  return fish;
}

/** The whole fish as a picture of its own. */
export function fishIcon(mood: Mood, cls = 'baitline-fish', doc: Document = document): SVGSVGElement {
  const svg = svgElement(FISH_BOX, cls, doc);
  svg.append(fishParts(mood, doc));
  return svg;
}
