// The torch, pointed at an answer: a disc of light just large enough for it, and the cone that reaches it from the small
// fish. It is small while there is nothing to read, and dips for a moment when the answer changes (`turn`). It comes on
// when the companion gets to its perch.
import { useEffect, useRef } from 'react';
import { beam } from '../lib/light.js';
import { calm, every, spring } from '../lib/motion.js';

export function Light({ open, turn }) {
  const ref = useRef(null);
  const s = useRef({ r: { x: 0, v: 0 }, x: { x: 0, v: 0 }, y: { x: 0, v: 0 }, set: false });
  useEffect(() => {
    const svg = ref.current, side = svg.parentElement, st = s.current;
    const [half, lit] = svg.querySelectorAll('path');
    let stop = null;
    const goal = () => {
      const b = side.getBoundingClientRect(), a = side.querySelector('.answer').getBoundingClientRect(), f = side.querySelector('.perch').getBoundingClientRect();
      const r = Math.hypot(a.width, a.height) / 2;
      return { c: { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 }, r: open ? r + 14 : r - 6, l: { x: f.left - b.left + f.width * 0.8, y: f.top - b.top + f.height * 0.2 } };
    };
    let g = goal();
    const paint = () => {
      const c = { x: st.x.x, y: st.y.x }, r = Math.max(0, st.r.x);
      half.setAttribute('d', beam(c, r * 1.09, g.l));
      lit.setAttribute('d', beam(c, r));
    };
    const settle = () => { st.r.x = g.r; st.x.x = g.c.x; st.y.x = g.c.y; paint(); };
    if (!st.set || calm()) { st.set = true; settle(); }
    const run = () => {
      stop?.();
      if (calm()) { settle(); return; }
      stop = every((t, dt) => {
        spring(st.r, g.r, 70, 11, dt); spring(st.x, g.c.x, 90, 17, dt); spring(st.y, g.c.y, 90, 17, dt);
        paint();
        if (Math.abs(st.r.x - g.r) < 0.4 && Math.abs(st.r.v) < 0.4) { settle(); stop(); stop = null; }
      });
    };
    if (!calm()) st.r.v -= 900;
    run();
    const ro = new ResizeObserver(() => { g = goal(); run(); });
    ro.observe(side); ro.observe(side.querySelector('.answer'));
    return () => { stop?.(); ro.disconnect(); };
  }, [open, turn]);
  return <svg className="patch" ref={ref} aria-hidden="true" focusable="false"><path className="half" /><path className="lit" /></svg>;
}
