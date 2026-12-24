// The picture of /app. What the student shared hangs from a fishing rod, shining in the dark; a small fish with a headlamp
// looks for whoever is holding it. The same drawing is laid three times, one per light level, as on the home page's first
// screen (web/src/abismo/sections/Hero.jsx): the dark one is always there, the other two are cut by the beam.
//
//   idle       the light looks around by itself, or follows a finger
//   checking   it goes over the video while Baitline reads it
//   lure       it finds the anglerfish
//   one        it finds only a shape: one sign is not proof
//   clean      nobody in the light, and the rod goes on into the dark: nothing found never means safe
//   error      it stays on the video
//
// Decoration only: all of it is aria-hidden, and page.js says the same in words. With reduced motion it stands still and
// changes place at once.
import { beam, clamp } from '../abismo/lib/light.js';
import { calm, every, onCalm, spring } from '../shell/motion.js';
import { RIG } from './rig.js';

/** Where the light goes to show who it is: between the eye and the teeth. */
const FACE = [486, 470];
/** How long the light stays where a finger left it, in seconds. */
const HELD = 5;

const of = (/** @type {number} */ x) => ({ x, v: 0 });

export function makeScene(/** @type {HTMLElement} */ scene) {
  const q = (/** @type {string} */ s) => /** @type {any} */ (scene.querySelector(s));
  const all = (/** @type {string} */ s) => /** @type {any[]} */ ([...scene.querySelectorAll(s)]);
  const part = {
    half: q('.layer.half'), lit: q('.layer.lit'), monster: q('.layer.dark .monster'), catch: q('.catch'), mate: q('.mate'), fish: q('.mate .fish'),
    rods: all('.rod-line'), glows: all('.glow'), pupils: all('.a-pupil'), far: all('.a-pupil-far'),
  };
  const words = /** @type {HTMLElement} */ (scene.parentElement?.querySelector('.say'));
  const s = {
    say: 'idle',
    x: of(0), y: of(0), r: of(0), lit: of(1), fx: of(0), fy: of(0), rx: of(0), ry: of(0), drop: of(0), sway: of(0),
    want: /** @type {{ x: number, y: number } | null} */ (null), wantAt: -99, face: 1,
  };
  /** @type {any} */
  let g;

  function measure() {
    const b = scene.getBoundingClientRect(), m = part.monster.getBoundingClientRect();
    const k = m.width / RIG.angler[0];
    const at = (/** @type {number[]} */ p) => ({ x: m.left - b.left + p[0] * k, y: m.top - b.top + p[1] * k });
    const wide = getComputedStyle(scene).position === 'sticky'; // the words beside the picture, not under it
    const cw = part.catch.offsetWidth, ch = part.catch.offsetHeight, fw = part.mate.offsetWidth;
    const tip = at(wide ? [40, 60] : [62, 40]);
    const left = wide ? words.getBoundingClientRect().right - b.left + 28 : 16;
    tip.x = clamp(tip.x, left + cw / 2, b.width - cw / 2 - 16);
    tip.y = Math.max(tip.y, wide ? b.height * 0.16 : 92, wide ? 104 : 0); // under the header
    const R = wide ? clamp(b.width * 0.15, 130, 270) : clamp(Math.min(b.width * 0.31, b.height * 0.36), 88, 190);
    const mid = { x: tip.x, y: tip.y + ch / 2 };
    g = {
      w: b.width, h: b.height, k, cw, ch, fw, tip, mid, R, wide,
      root: at(RIG.root), eye: at(RIG.eye), face: at(FACE),
      away: { x: b.width + 90, y: b.height * 0.3 },
      open: { x: clamp(tip.x + cw * 0.5 + R * 0.55, R * 0.6, b.width - R * 0.5), y: clamp(mid.y + ch * 0.45, R * 0.8, b.height - R * 0.7) },
      home: wide ? { x: clamp(tip.x - cw * 0.12, left + fw / 2, b.width), y: b.height * 0.76 } : { x: Math.max(b.width * 0.15, fw * 0.55 + 6), y: b.height - fw * 0.44 },
    };
  }

  /** Where the light wants to be: its centre, its reach, and how much of it is full light. */
  function goal(/** @type {number} */ t) {
    const move = calm() ? 0 : 1;
    if (s.want && t - s.wantAt < HELD && s.say !== 'checking') return { ...s.want, r: g.R, lit: s.say === 'one' ? 0 : 1, quick: true };
    if (s.say === 'lure') return { x: g.face.x + Math.sin(t * 0.7) * 5 * move, y: g.face.y + Math.sin(t * 0.9) * 4 * move, r: g.R * 1.24, lit: 1 };
    if (s.say === 'one') return { x: g.face.x + Math.sin(t * 0.5) * g.R * 0.12 * move, y: g.face.y, r: g.R * 1.04, lit: 0 };
    if (s.say === 'clean') return { x: g.open.x + Math.sin(t * 0.5) * g.R * 0.16 * move, y: g.open.y + Math.sin(t * 0.7) * g.R * 0.08 * move, r: g.R * 1.05, lit: 1 };
    if (s.say === 'checking') return { x: g.mid.x + Math.sin(t * 2.7) * g.cw * 0.4 * move, y: g.mid.y + Math.sin(t * 4.1) * g.ch * 0.22 * move, r: g.R * 0.78, lit: 1, quick: true };
    if (s.say === 'error') return { x: g.mid.x, y: g.mid.y, r: g.R * 0.86, lit: 1 };
    return { x: g.face.x + Math.sin(t * 0.42) * g.w * 0.07 * move, y: g.face.y + Math.sin(t * 0.63) * g.h * 0.05 * move, r: g.R, lit: 1 };
  }

  function paint(/** @type {number} */ t) {
    const c = { x: s.x.x, y: s.y.x };
    const r = Math.max(0, s.r.x);
    // The small fish, turned towards the light, and where its lamp is then.
    const z = g.fw / RIG.fish[0];
    const f = { x: s.fx.x, y: s.fy.x + (calm() ? 0 : Math.sin(t * 1.9) * 4) };
    const dx = c.x - f.x, dy = c.y - f.y;
    if (Math.abs(dx) > 24) s.face = dx < 0 ? -1 : 1;
    const tilt = clamp(Math.atan2(dy, Math.abs(dx)) * 0.6, -0.55, 0.5);
    const ox = (RIG.lamp[0] - RIG.fish[0] / 2) * z, oy = (RIG.lamp[1] - RIG.fish[1] / 2) * z;
    const l = { x: f.x + s.face * (ox * Math.cos(tilt) - oy * Math.sin(tilt)), y: f.y + ox * Math.sin(tilt) + oy * Math.cos(tilt) };
    part.half.style.clipPath = `path('${beam(c, r * 1.17, l)}')`;
    part.lit.style.clipPath = `path('${beam(c, r * clamp(s.lit.x, 0, 1))}')`;
    part.mate.style.transform = `translate(${f.x - g.fw / 2}px, ${f.y - (g.fw * RIG.fish[1]) / RIG.fish[0] / 2}px) scaleX(${s.face}) rotate(${tilt}rad)`;
    // The line, from whoever holds it to what hangs from it.
    const x = g.tip.x + s.sway.x, y = g.tip.y + s.drop.x, { k } = g;
    part.catch.style.transform = `translate(${x - g.cw / 2}px, ${y}px) rotate(${s.sway.x * 0.13}deg)`;
    const line = `M${s.rx.x} ${s.ry.x}C${s.rx.x - 44 * k} ${s.ry.x - 226 * k} ${x + 150 * k} ${y - 150 * k} ${x} ${y - 4}`;
    for (const p of part.rods) p.setAttribute('d', line);
    for (const p of part.glows) {
      p.setAttribute('cx', x);
      p.setAttribute('cy', y + g.ch / 2);
    }
    // Its eyes follow the small fish; in the light the near one narrows.
    const ex = f.x - g.eye.x, ey = f.y - g.eye.y, n = Math.hypot(ex, ey) || 1;
    for (const p of part.pupils) p.style.transform = `translate(${(ex / n) * 15}px, ${(ey / n) * 11}px)`;
    for (const p of part.far) p.style.transform = `translate(${(ex / n) * 8}px, ${(ey / n) * 6}px)`;
    scene.classList.toggle('glare', r * s.lit.x > 40 && Math.hypot(c.x - g.eye.x, c.y - g.eye.y) < r * 0.72);
  }

  const root = () => (s.say === 'clean' ? g.away : g.root);
  /** Everything at its place, at once. */
  function settle(t = performance.now() / 1000) {
    const to = goal(t), a = root();
    const put = { x: to.x, y: to.y, r: to.r, lit: to.lit, fx: g.home.x, fy: g.home.y, rx: a.x, ry: a.y, drop: 0, sway: 0 };
    for (const [name, value] of Object.entries(put)) Object.assign(/** @type {any} */ (s)[name], { x: value, v: 0 });
    paint(t);
  }
  function step(/** @type {number} */ t, /** @type {number} */ dt) {
    const to = goal(t), a = root();
    const [k, c] = to.quick ? [90, 15] : s.say === 'idle' ? [14, 7] : [34, 9];
    spring(s.x, to.x, k, c, dt); spring(s.y, to.y, k, c, dt);
    spring(s.r, to.r, 52, 10, dt); spring(s.lit, to.lit, 60, 14, dt);
    spring(s.fx, g.home.x, 20, 7.5, dt); spring(s.fy, g.home.y, 20, 7.5, dt);
    spring(s.rx, a.x, 16, 8, dt); spring(s.ry, a.y, 16, 8, dt);
    spring(s.drop, 0, 62, 8.5, dt);
    spring(s.sway, Math.sin(t * 0.9) * 7, 30, 4.2, dt);
    paint(t);
  }

  // --- running only while somebody can see it ---------------------------------------------------------------------------
  /** @type {(() => void) | null} */
  let stop = null;
  let seen = true;
  function run() {
    stop?.();
    stop = null;
    if (calm()) settle();
    else if (seen) stop = every(step);
  }
  measure();
  settle();
  scene.classList.add('ready');
  if (!calm()) s.r.x = 0; // the light opens
  run();
  onCalm(run);
  const again = () => {
    measure();
    if (calm()) settle();
  };
  const sizes = new ResizeObserver(again);
  sizes.observe(scene);
  sizes.observe(part.catch);
  if (words) sizes.observe(words);
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    scene.classList.toggle('asleep', !seen);
    run();
  }).observe(scene);

  // --- a finger or a mouse moves the light -------------------------------------------------------------------------------
  const aim = (/** @type {PointerEvent} */ e) => {
    const b = scene.getBoundingClientRect();
    s.want = { x: clamp(e.clientX - b.left, 0, g.w), y: clamp(e.clientY - b.top, 30, g.h) };
    s.wantAt = performance.now() / 1000;
    if (calm()) settle(s.wantAt);
  };
  scene.addEventListener('pointerdown', aim, { passive: true });
  scene.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch' || e.buttons) aim(e);
  }, { passive: true });
  scene.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'touch') s.want = null;
  });

  return {
    /** What the picture says (see the list above) and the small fish's face. */
    say(/** @type {string} */ say, /** @type {string} */ mood) {
      s.say = say;
      s.want = null;
      scene.dataset.say = say;
      part.fish.dataset.mood = mood;
      measure();
      if (calm()) settle();
    },
    /** Another video on the hook: it comes down on its line. */
    cast() {
      measure();
      if (calm()) return settle();
      s.drop.x = -(g.tip.y + g.ch + 30);
      s.drop.v = 0;
      s.sway.v = 90;
    },
  };
}
