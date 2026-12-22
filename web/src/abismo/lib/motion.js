// The page's movement: one clock for everything that runs every frame, springs, and entrances.
import { useEffect, useState } from 'react';

// At build time the first screen is drawn in Node (first/screen.jsx), where there is no window to ask.
const calmQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: true, addEventListener() {}, removeEventListener() {} };
export const calm = () => calmQuery.matches;
export function useCalm() {
  const [c, set] = useState(calmQuery.matches);
  useEffect(() => {
    const f = () => set(calmQuery.matches);
    calmQuery.addEventListener('change', f);
    return () => calmQuery.removeEventListener('change', f);
  }, []);
  return c;
}

const jobs = new Set();
let raf = 0;
let last = 0;
function tick(t) {
  raf = jobs.size ? requestAnimationFrame(tick) : 0;
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
  last = t;
  for (const f of jobs) f(t / 1000, dt);
}
/** Runs f(seconds, delta) every frame until the returned function is called. */
export function every(f) {
  jobs.add(f);
  if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
  return () => jobs.delete(f);
}

/** A damped spring towards a target; k is stiffness, c damping. Mutates and returns s = { x, v }. */
export function spring(s, target, k, c, dt) {
  const steps = dt > 0.024 ? 2 : 1;
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    s.v += (-k * (s.x - target) - c * s.v) * h;
    s.x += s.v * h;
  }
  return s;
}

/** True while the element is on screen (or within the margin). */
export function useSeen(ref, margin = '0px') {
  const [seen, set] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => set(e.isIntersecting), { rootMargin: margin });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, [ref, margin]);
  return seen;
}

/** Lets every [data-rise] part float up once, when it comes into view. A part waits (hidden) only while it is less than
 *  a screen away below the view: what is further down, or reached by a jump, is always simply there. */
export function useRises(dep) {
  useEffect(() => {
    if (calm()) return undefined;
    const parts = [...document.querySelectorAll('[data-rise]:not([data-in])')];
    if (!parts.length) return undefined;
    const seen = (e) => { e.target.setAttribute('data-in', ''); e.target.removeAttribute('data-wait'); near.unobserve(e.target); view.unobserve(e.target); };
    const near = new IntersectionObserver((list) => {
      for (const e of list) {
        const t = e.boundingClientRect.top;
        if (e.isIntersecting && t > innerHeight * 0.94) e.target.setAttribute('data-wait', '');
        else if (t < innerHeight * 0.94 || !e.isIntersecting) e.target.removeAttribute('data-wait');
      }
    }, { rootMargin: '0px 0px 85% 0px' });
    const view = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) seen(e); }, { rootMargin: '0px 0px -7% 0px', threshold: 0.01 });
    for (const p of parts) { near.observe(p); view.observe(p); }
    return () => { near.disconnect(); view.disconnect(); };
  }, [dep]);
}
