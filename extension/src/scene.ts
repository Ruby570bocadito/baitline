// The picture at the top of the popup: the companion fish holds its light on what Baitline found in this tab.
//   lure      the light shows who is holding the bait: an anglerfish
//   caution   a bait shines on its line, and the light shows nothing behind it yet
//   clean     the light finds only water; around it, it is still dark (no sign does not make a video safe)
//   checking  the light is still looking
//   video     a video to open: there is nothing to look at in this tab yet
// It is drawn like the first screen of the website: the same things laid three times, in the dark, at the edge of the
// light and in the middle of it, the last two cut by the outline of the beam. The light follows the pointer over the
// picture; with reduced motion it stands still. It says nothing the words below do not say, so it is hidden from
// screen readers.

import { EYE, HEAD, JAW, type Piece } from './angler.ts';
import { fishParts, LAMP_AT, type Mood } from './fish.ts';
import { HOOK, hookPath } from './mark.ts';

export type Find = 'lure' | 'caution' | 'clean' | 'checking' | 'video';

/** The size of the picture, in the popup's pixels. */
export const SCENE = { width: 340, height: 152 };

interface Light {
  x: number;
  y: number;
  r: number;
}
/** Where the light rests for each find. */
const LIGHT: Record<Find, Light> = {
  lure: { x: 240, y: 95, r: 55 },
  caution: { x: 218, y: 88, r: 42 },
  clean: { x: 236, y: 94, r: 49 },
  checking: { x: 228, y: 88, r: 40 },
  video: { x: 230, y: 90, r: 46 },
};
/** Where the bait hangs. */
const BAIT = { lure: { x: 161, y: 68 }, caution: { x: 218, y: 78 } };
/** The fish: its place, its size, and the point it turns around, in its own units. */
const FISH = { x: 12, y: 55, scale: 0.37, pivot: { x: 118, y: 100 } };

const NS = 'http://www.w3.org/2000/svg';
type Attributes = Record<string, string | number>;
function make(tag: string, attributes: Attributes = {}, ...children: (Element | null)[]): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) e.setAttribute(name, String(value));
  e.append(...children.filter((c) => c !== null));
  return e;
}
const path = (cls: string, d: string) => make('path', { class: cls, d });
/** Shapes as SVG elements. The store's pictures (dev/store-shots.mjs) are drawn with these too. */
export const pieces = (list: readonly Piece[]): SVGElement[] =>
  list.map(([paint, at, y, r]) => (typeof at === 'string' ? path(paint, at) : make('circle', { class: paint, cx: at, cy: y as number, r: r as number })));

const n1 = (n: number) => Math.round(n * 10) / 10;

/** The outline of the light: a disc, and the cone that reaches it from the lamp. */
export function beam({ x, y, r }: Light, lamp: { x: number; y: number }): string {
  if (r < 0.5) return 'M0 0Z';
  const [dx, dy] = [x - lamp.x, y - lamp.y];
  const far = Math.hypot(dx, dy);
  if (far <= r + 4) return `M${n1(x - r)} ${n1(y)}a${n1(r)} ${n1(r)} 0 1 1 ${n1(2 * r)} 0a${n1(r)} ${n1(r)} 0 1 1 ${n1(-2 * r)} 0Z`;
  const back = Math.atan2(dy, dx) + Math.PI;
  const open = Math.acos(r / far);
  const edge = (a: number) => `${n1(x + Math.cos(a) * r)} ${n1(y + Math.sin(a) * r)}`;
  return `M${n1(lamp.x)} ${n1(lamp.y)}L${edge(back + open)}A${n1(r)} ${n1(r)} 0 1 1 ${edge(back - open)}Z`;
}

/** Specks in the water, always the same ones, none beside the name in the header (it would read as a full stop). */
const SPECKS = [[146, 128, 1.8], [176, 30, 1.2], [205, 142, 1.5], [222, 62, 1.3], [262, 118, 1.7], [254, 72, 1.2], [286, 92, 1.5], [300, 58, 1.3], [318, 122, 1.8], [198, 104, 1.2], [276, 140, 1.3], [128, 84, 1.2], [322, 82, 1.2]];

/** What is out there, the same in every level of light. */
function things(find: Find): Element[] {
  if (find === 'lure') {
    return [
      path('rod', `M250 40C240 -8 178 -4 ${BAIT.lure.x} ${BAIT.lure.y - 16}`),
      make('g', { transform: 'translate(167 9) scale(0.87)' }, ...pieces(HEAD), make('g', { class: 'jaw' }, ...pieces(JAW)), ...pieces(EYE)),
    ];
  }
  if (find === 'caution') return [path('rod', `M352 30C326 -8 232 -8 ${BAIT.caution.x} ${BAIT.caution.y - 16}`)];
  if (find === 'clean') {
    return [
      path('weed', 'M214 146C206 132 220 124 212 110M228 148C236 132 222 122 232 102M243 147C238 136 248 130 243 118'),
    ];
  }
  if (find === 'video') return [make('rect', { class: 'screen', x: 200, y: 70, width: 60, height: 40, rx: 9 }), path('play', 'M224 81.500L240 90L224 98.500Z')];
  return [];
}

/** The bait: the yellow button that shines in the dark. In the light of a lure its arrow turns out to be a hook. */
function bait(find: Find): Element | null {
  if (find !== 'lure' && find !== 'caution') return null;
  const { x, y } = BAIT[find];
  const icon =
    find === 'lure'
      ? make('g', { class: 'bait-hook', transform: `translate(${-HOOK.box[2] * 0.21} ${1.5 - HOOK.box[3] * 0.21}) scale(0.42) translate(${-HOOK.box[0]} ${-HOOK.box[1]})` }, path('bait-line', hookPath()), make('circle', { class: 'bait-dot', cx: HOOK.lamp.x, cy: HOOK.lamp.y, r: HOOK.lamp.r }))
      : path('bait-arrow', 'M0 -7V3M-4.500 -1L0 3.500L4.500 -1M-6 8H6');
  return make(
    'g',
    { transform: `translate(${x} ${y})` },
    make('g', { class: 'bait' }, make('circle', { class: 'bait-ring', cy: -16, r: 4 }), make('rect', { class: 'bait-button', x: -23, y: -13, width: 46, height: 27, rx: 13.5 }), icon),
  );
}
/** Its glow, which only shows in the dark. */
function glow(find: Find): Element[] {
  if (find !== 'lure' && find !== 'caution') return [];
  return [40, 27].map((r) => make('circle', { class: `glow-${r}`, cx: BAIT[find].x, cy: BAIT[find].y, r }));
}

const level = (find: Find, dark = false): Element[] => [
  make('rect', { class: 'water', width: SCENE.width, height: SCENE.height }),
  ...(dark ? glow(find) : []),
  make('g', { class: 'specks' }, ...SPECKS.map(([cx, cy, r]) => make('circle', { cx, cy, r }))),
  ...things(find),
];
/** The sea floor, where the words begin. */
const FLOOR = 'M0 139C44 128 96 145 150 136S262 127 340 138V153H0Z';

/** Where the lamp is when the fish is turned by `tilt`. */
function lampAt(tilt: number) {
  const { x, y, scale, pivot } = FISH;
  const [dx, dy] = [LAMP_AT.x - pivot.x, LAMP_AT.y - pivot.y];
  return { x: x + scale * (pivot.x + dx * Math.cos(tilt) - dy * Math.sin(tilt)), y: y + scale * (pivot.y + dx * Math.sin(tilt) + dy * Math.cos(tilt)) };
}

const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
let scenes = 0;

/** The picture for what was found, with the fish's face for it. */
export function drawScene(find: Find, mood: Mood): SVGSVGElement {
  const id = `light-${++scenes}`;
  const [edge, middle] = [make('path'), make('path')];
  const turn = make('g', {}, fishParts(mood));
  const svg = make(
    'svg',
    { class: `scene scene-${find}`, viewBox: `0 0 ${SCENE.width} ${SCENE.height}`, 'aria-hidden': 'true', focusable: 'false' },
    make('defs', {}, make('clipPath', { id: `${id}-edge` }, edge), make('clipPath', { id: `${id}-middle` }, middle)),
    make('g', { class: 'dark' }, ...level(find, true)),
    make('g', { class: 'half', 'clip-path': `url(#${id}-edge)` }, ...level(find)),
    make('g', { class: 'lit', 'clip-path': `url(#${id}-middle)` }, ...level(find)),
    bait(find),
    path('floor', FLOOR),
    make('g', { transform: `translate(${FISH.x} ${FISH.y}) scale(${FISH.scale})` }, make('g', { class: 'fish' }, turn)),
  ) as SVGSVGElement;

  const home = LIGHT[find];
  const now = { x: home.x, y: home.y, r: calm.matches ? home.r : 0 };
  const speed = { x: 0, y: 0, r: 0 };
  let goal: { x: number; y: number } | null = null;

  const show = () => {
    const tilt = Math.max(-0.35, Math.min(0.35, Math.atan2(now.y - 96, now.x - 60) * 0.6));
    const lamp = lampAt(tilt);
    turn.setAttribute('transform', `rotate(${n1((tilt * 180) / Math.PI)} ${FISH.pivot.x} ${FISH.pivot.y})`);
    edge.setAttribute('d', beam({ ...now, r: now.r * 1.17 }, lamp));
    middle.setAttribute('d', beam(now, lamp));
  };
  show();
  if (calm.matches) return svg;

  // The light goes where it is wanted on springs, and the clock stops as soon as it gets there.
  let frame = 0;
  let last = 0;
  const step = (time: number) => {
    const dt = Math.min(0.032, (time - last) / 1000 || 0.016);
    last = time;
    const looking = find === 'checking' && !goal;
    const to = goal ?? (looking ? { x: home.x + Math.sin(time / 520) * 44, y: home.y + Math.sin(time / 830) * 14 } : home);
    for (const [axis, target, pull, drag] of [['x', to.x, 70, 13], ['y', to.y, 70, 13], ['r', home.r, 90, 13]] as const) {
      speed[axis] += (pull * (target - now[axis]) - drag * speed[axis]) * dt;
      now[axis] += speed[axis] * dt;
    }
    now.r = Math.max(0, now.r);
    show();
    const still = Math.abs(speed.x) + Math.abs(speed.y) + Math.abs(speed.r) < 0.6 && Math.abs(to.x - now.x) + Math.abs(to.y - now.y) + Math.abs(home.r - now.r) < 0.3;
    frame = svg.isConnected && (looking || !still) ? requestAnimationFrame(step) : 0;
  };
  const wake = () => {
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(step);
  };
  svg.addEventListener('pointermove', (ev) => {
    const box = svg.getBoundingClientRect();
    goal = { x: Math.max(128, Math.min(330, ev.clientX - box.left)), y: Math.max(34, Math.min(146, ev.clientY - box.top)) };
    wake();
  });
  svg.addEventListener('pointerleave', () => {
    goal = null;
    wake();
  });
  requestAnimationFrame(wake); // once it is in the page
  return svg;
}
