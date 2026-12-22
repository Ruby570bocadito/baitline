// The companion outside the first screen. A Perch is a place where it rests, with the face it has there; one fish swims
// from perch to perch as the reader goes down, so it is always beside what is being read. Without motion every perch
// simply has the fish in it.
import { useEffect, useRef } from 'react';
import { PAL, PAL_BOX } from '../art/pal.js';
import { clamp } from '../lib/light.js';
import { every, spring, useCalm } from '../lib/motion.js';
import { palStore } from '../lib/pal-store.js';
import { Art } from '../ui.jsx';

/** `hop`: a new value makes it jump: a somersault if it ends in "+", a start if it ends in "-". When the fish gets here it
 *  tells its perch (an "arrive" event), so a light can come on. `dock`: the fish is already drawn here, still, as in the
 *  extension's warning: the one that swims goes into it, and comes out of it when it leaves. */
export function Perch({ mood = 'curious', face = 'left', className = '', hop, dock = false }) {
  const still = useCalm();
  return (
    <span className={`perch ${className}`} data-perch={mood} data-face={face} data-hop={hop || undefined} data-dock={dock || undefined} aria-hidden="true">
      {still && !dock && <Art box={PAL_BOX} svg={PAL} data-mood={mood} className={face === 'left' ? 'flip' : ''} />}
    </span>
  );
}

export function Swimmer() {
  const still = useCalm();
  const ref = useRef(null);
  useEffect(() => {
    if (still) return undefined;
    const el = ref.current, page = el.closest('.page'), svg = el.querySelector('svg'), hero = document.getElementById('top');
    const torch = hero.querySelector('.torch');
    const s = { x: { x: 0, v: 0 }, y: { x: 0, v: 0 }, w: { x: 110, v: 0 }, face: 1, turn: { x: 1, v: 0 }, perches: [], out: false, mood: '', read: 0, at: null, hop: '', flip: 1, docked: false };
    const measure = () => {
      const top = page.getBoundingClientRect().top;
      s.perches = [...page.querySelectorAll('[data-perch]')].map((p) => {
        const r = p.getBoundingClientRect();
        return { p, x: r.left + r.width / 2, y: r.top - top + r.height / 2, w: r.width };
      }).filter((p) => p.w > 0);
      s.heroH = hero.offsetHeight;
    };
    // Asking the window for these makes it lay the page out there and then: not at every frame.
    const view = { y: scrollY, h: innerHeight };
    const look = () => { view.y = scrollY; view.h = innerHeight; };
    const place = () => { el.style.transform = `translate(${s.x.x - s.w.x / 2}px, ${s.y.x - s.w.x * 0.4}px)`; };
    const step = (t, dt) => {
      const mid = view.y + view.h * 0.46;
      const home = view.y < s.heroH * 0.5;
      if (home && !s.out) return;
      if (t - s.read > 0.35) { s.read = t; measure(); }
      let to, mood;
      if (home) {
        // Back to its torch, round the headline and not over it; where the words take the whole width, it is simply there.
        const h = palStore.hero, below = s.y.x > h.top;
        if (below && h.clear > h.wide - 40) { s.x.x = h.x; s.y.x = h.y; s.w.x = h.w; }
        to = { x: below ? Math.max(h.x, h.clear + h.w * 0.5) : h.x, y: h.y, w: h.w, face: h.face }; mood = 'curious';
      } else {
        let best = null, gap = Infinity;
        for (const p of s.perches) { const d = Math.abs(p.y - mid); if (d < gap) { gap = d; best = p; } }
        if (!best) return;
        to = { p: best.p, x: best.x, y: best.y, w: best.w, face: best.p.dataset.face === 'right' ? 1 : -1 }; mood = best.p.dataset.perch;
        if (!s.out) {
          const h = palStore.hero;
          s.x.x = h.x; s.y.x = h.y; s.w.x = h.w; s.x.v = 0; s.y.v = 0; s.out = true;
          el.classList.add('out'); torch.classList.add('gone');
        }
      }
      // It never falls a whole screen behind: it catches up from just outside the view.
      const far = to.y - s.y.x, reach = view.h * 1.1;
      if (Math.abs(far) > reach) { s.y.x = to.y - Math.sign(far) * reach; }
      const dock = to.p?.dataset.dock !== undefined;
      spring(s.x, to.x, 16, 6.6, dt); spring(s.y, to.y + (dock ? 0 : Math.sin(t * 1.7) * 6), 16, 6.6, dt); spring(s.w, to.w, 20, 9, dt);
      const travelling = Math.hypot(s.x.v, s.y.v) > 130;
      const docked = dock && Math.hypot(s.x.x - to.x, s.y.x - to.y) < 7;
      if (docked !== s.docked) { s.docked = docked; el.classList.toggle('docked', docked); }
      if (travelling && Math.abs(s.x.v) > 60) s.face = s.x.v < 0 ? -1 : 1;
      else if (!travelling) s.face = to.face;
      spring(s.turn, s.face, 120, 16, dt);
      const tilt = clamp(s.y.v / 1500, -0.5, 0.55);
      if (!home) {
        const p = to.p;
        if (s.at !== p && Math.hypot(s.x.x - to.x, s.y.x - to.y) < 40) { s.at = p; s.hop = p.dataset.hop ?? ''; p.dispatchEvent(new Event('arrive')); }
        const hop = p.dataset.hop ?? '';
        if (s.at === p && hop !== s.hop) {
          s.hop = hop;
          if (hop.endsWith('+')) { s.y.v -= 420; s.flip = 0; } else if (hop) { s.x.v -= 380; s.y.v -= 130; }
        }
      }
      s.flip = Math.min(1, s.flip + dt / 0.72);
      const roll = (1 - (1 - s.flip) ** 3) * Math.PI * 2;
      svg.style.transform = `scaleX(${s.turn.x}) rotate(${tilt - roll}rad)`;
      el.style.width = `${s.w.x}px`;
      place();
      const m = travelling && s.flip === 1 ? 'focus' : mood;
      if (m !== s.mood) { s.mood = m; svg.dataset.mood = m; }
      if (home && Math.hypot(s.x.x - to.x, s.y.x - to.y) < 8) { s.out = false; el.classList.remove('out'); torch.classList.remove('gone'); }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(page);
    addEventListener('scroll', look, { passive: true });
    addEventListener('resize', look);
    const stop = every(step);
    return () => { stop(); ro.disconnect(); removeEventListener('scroll', look); removeEventListener('resize', look); torch.classList.remove('gone'); };
  }, [still]);
  if (still) return null;
  return <div className="swimmer" ref={ref} aria-hidden="true"><Art box={PAL_BOX} svg={PAL} data-mood="curious" /></div>;
}
