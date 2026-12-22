// The movement of the pages beside the home page, without React: one clock for everything that runs every frame, and the
// same damped springs as the home page's web/src/abismo/lib/motion.js.
const query = matchMedia('(prefers-reduced-motion: reduce)');
/** True when the reader asks for less motion: things then change place at once. */
export const calm = () => query.matches;
/** Calls f when that preference changes. */
export const onCalm = (/** @type {() => void} */ f) => query.addEventListener('change', f);

/** @type {Set<(seconds: number, delta: number) => void>} */
const jobs = new Set();
let raf = 0;
let last = 0;
function tick(/** @type {number} */ t) {
  raf = jobs.size ? requestAnimationFrame(tick) : 0;
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
  last = t;
  for (const f of jobs) f(t / 1000, dt);
}
/** Runs f(seconds, delta) every frame until the function it returns is called. */
export function every(/** @type {(seconds: number, delta: number) => void} */ f) {
  jobs.add(f);
  if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
  return () => {
    jobs.delete(f);
  };
}

/** A damped spring towards a target; k is stiffness, c damping. Changes and returns s. */
export function spring(/** @type {{ x: number, v: number }} */ s, /** @type {number} */ target, /** @type {number} */ k, /** @type {number} */ c, /** @type {number} */ dt) {
  const steps = dt > 0.024 ? 2 : 1;
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    s.v += (-k * (s.x - target) - c * s.v) * h;
    s.x += s.v * h;
  }
  return s;
}
