// The first screen. A button that says "Free download" shines in the dark; the light the visitor moves shows what is
// holding it. The same drawing is laid three times, one per light level: the dark one is always there, the other two are
// cut by the outline of the beam. Works with a mouse, a finger, the arrow keys and focus; without motion it stands still
// with the fish already lit.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ANGLER_BOX, EYES, ROD_ROOT } from '../art/angler.js';
import { PAL, PAL_BOX, PAL_LAMP } from '../art/pal.js';
import { T } from '../copy.js';
import { useLang } from '../i18n.jsx';
import { beam, clamp } from '../lib/light.js';
import { calm, every, spring, useCalm } from '../lib/motion.js';
import { palStore } from '../lib/pal-store.js';
import { Art } from '../ui.jsx';
import { HeroCopy } from './HeroCopy.jsx';
import { Water } from './Water.jsx';

/** Where the button hangs, in the drawing's units. */
const LAMP = { x: 62, y: 92 };

export function Hero() {
  const { tr } = useLang();
  const still = useCalm();
  const box = useRef(null);
  const ctl = useRef(null);
  const [snap, setSnap] = useState(false);
  const [told, setTold] = useState('');
  const help = useId();
  const finds = T.hero.finds;

  useEffect(() => {
    const el = box.current;
    const q = (s) => el.querySelector(s);
    const all = (s) => [...el.querySelectorAll(s)];
    const parts = {
      half: q('.layer.half'), lit: q('.layer.lit'), fish: q('.layer.dark .angler'), rods: all('.rod-line'), glows: all('.glow'), pupils: all('.a-pupil'), far: all('.a-pupil-far'),
      lure: q('.lure'), pal: q('.torch'), labels: all('.find'), finds: q('.finds'), copy: q('.hero-copy'),
    };
    const s = {
      w: 0, h: 0, k: 1, R: 200, lamp: { x: 0, y: 0 }, root: { x: 0, y: 0 }, eye: { x: 0, y: 0 }, home: { x: 0, y: 0 }, zone: { r: 0, t: 0 },
      x: { x: 0, v: 0 }, y: { x: 0, v: 0 }, r: { x: 0, v: 0 }, px: { x: 0, v: 0 }, py: { x: 0, v: 0 }, sway: { x: 0, v: 0 },
      face: 1, want: null, wantAt: -99, dark: 0, seen: true, t0: 0,
    };

    const measure = () => {
      const b = el.getBoundingClientRect(), f = parts.fish.getBoundingClientRect(), c = parts.copy.getBoundingClientRect();
      s.w = b.width; s.h = b.height; s.k = f.width / ANGLER_BOX[2];
      const at = (p) => ({ x: f.left - b.left + p.x * s.k, y: f.top - b.top + p.y * s.k });
      const phone = matchMedia('(max-width: 559px), (max-aspect-ratio: 1/1)').matches; // tall screens: the fish above, the words below
      s.phone = phone;
      s.one = phone || s.k < 0.6; // over a small fish one label at a time, or they hide it
      s.R = phone ? clamp(b.width * 0.33, 112, 250) : clamp(b.width * 0.172, 170, 300);
      s.lamp = at(phone ? { x: 62, y: 40 } : LAMP);
      s.lw = parts.lure.offsetWidth; s.lh = parts.lure.offsetHeight;
      // The button stays on the screen, and in a low window beside the words.
      s.lamp.x = Math.max(s.lamp.x, s.lw / 2 + 20 + (!phone && s.lamp.y + s.lh > c.top - b.top - 8 ? c.right - b.left : 0));
      s.root = at({ x: ROD_ROOT[0], y: ROD_ROOT[1] });
      s.eye = at(EYES.near);
      s.home = at(calm() ? { x: 600, y: 470 } : phone ? { x: 470, y: 440 } : { x: 478, y: 430 });
      s.palW = parts.pal.offsetWidth;
      s.palHome = phone ? { x: Math.max(b.width * 0.15, s.palW * 0.55 + 8), y: s.lamp.y + 150 } : { x: b.width * 0.2, y: b.height * 0.34 };
      s.zone = phone ? { r: b.width, t: c.top - b.top - 6 } : { r: c.right - b.left + 40, t: c.top - b.top - 10 };
      const o = parts.finds.getBoundingClientRect();
      s.spots = parts.labels.map((l) => {
        l.style.marginLeft = '0px';
        const y = o.top - b.top + l.offsetTop, w = l.offsetWidth, x = o.left - b.left + l.offsetLeft;
        const over = Math.min(0, b.width - 14 - x - w); // never past the edge of the screen
        l.style.marginLeft = `${over}px`;
        // On a short phone a label that would reach the headline stays out.
        return { l, x: x + over + w / 2, y: y + l.offsetHeight / 2, fits: !phone || y + l.offsetHeight < s.zone.t - 4 };
      });
    };

    /** Everything that follows from the springs' positions. */
    const paint = (t) => {
      const c = { x: s.x.x, y: s.y.x };
      const bob = calm() ? 0 : Math.sin(t * 1.9) * 5;
      const pal = { x: s.px.x, y: s.py.x + bob };
      const dx = c.x - pal.x, dy = c.y - pal.y;
      if (Math.abs(dx) > 30) s.face = dx < 0 ? -1 : 1;
      const tilt = clamp(Math.atan2(dy, Math.abs(dx)) * 0.62, -0.5, 0.62);
      const z = s.palW / PAL_BOX[2];
      const ox = (PAL_LAMP[0] - 120) * z, oy = (PAL_LAMP[1] - 95) * z;
      const l = { x: pal.x + s.face * (ox * Math.cos(tilt) - oy * Math.sin(tilt)), y: pal.y + ox * Math.sin(tilt) + oy * Math.cos(tilt) };
      const r = Math.max(0, s.r.x);
      parts.half.style.clipPath = `path('${beam(c, r * 1.17, l)}')`;
      parts.lit.style.clipPath = `path('${beam(c, r)}')`;
      parts.pal.style.transform = `translate(${pal.x - s.palW / 2}px, ${pal.y - s.palW * 0.4}px) scaleX(${s.face}) rotate(${tilt}rad)`;
      palStore.hero = { x: pal.x, y: pal.y, w: s.palW, face: s.face, clear: s.zone.r, top: s.zone.t, wide: s.w };
      const lx = s.lamp.x + s.sway.x, ly = s.lamp.y;
      parts.lure.style.transform = `translate(${lx - s.lw / 2}px, ${ly}px) rotate(${s.sway.x * 0.12}deg)`;
      const d = `M${s.root.x} ${s.root.y}C${s.root.x - 44 * s.k} ${s.root.y - 226 * s.k} ${lx + 150 * s.k} ${ly - 150 * s.k} ${lx} ${ly - 4}`;
      for (const p of parts.rods) p.setAttribute('d', d);
      const g = s.lh / 2;
      for (const p of parts.glows) { p.setAttribute('cx', lx); p.setAttribute('cy', ly + g); }
      const ex = pal.x - s.eye.x, ey = pal.y - s.eye.y, en = Math.hypot(ex, ey) || 1;
      // On the eyes themselves: a variable on the scene would restyle its hundreds of parts at every frame.
      for (const p of parts.pupils) p.style.transform = `translate(${(ex / en) * 15}px, ${(ey / en) * 11}px)`;
      for (const p of parts.far) p.style.transform = `translate(${(ex / en) * 8.25}px, ${(ey / en) * 6}px)`;
      el.classList.toggle('glare', r > 40 && Math.hypot(c.x - s.eye.x, c.y - s.eye.y) < r * 0.62);
      el.classList.toggle('lure-lit', r > 40 && Math.hypot(c.x - lx, c.y - ly - g) < r * 0.9);
      let best = null;
      for (const p of s.spots) { p.d = Math.hypot(c.x - p.x, c.y - p.y); if (!best || p.d < best.d) best = p; }
      for (const p of s.spots) p.l.classList.toggle('on', p.fits && p.d < r * 0.95 && (!s.one || p === best)); // whole, over the light: words are never cut by its edge
    };

    measure();
    s.x.x = s.home.x; s.y.x = s.home.y; s.r.x = calm() ? s.k * 520 : 0; s.px.x = s.palHome.x; s.py.x = s.palHome.y;
    paint(0);
    el.classList.add('ready');

    const step = (t, dt) => {
      if (!s.t0) s.t0 = t;
      const u = t - s.t0;
      // Where the light goes: the visitor's hand, or a slow look around the fish while nobody touches it.
      const idle = !s.want || t - s.wantAt > 9;
      const to = idle ? { x: s.home.x + Math.sin(u * 0.42) * s.w * 0.075, y: s.home.y + Math.sin(u * 0.63) * s.h * 0.055 } : s.want;
      spring(s.x, to.x, idle ? 14 : 90, idle ? 7 : 15, dt);
      spring(s.y, to.y, idle ? 14 : 90, idle ? 7 : 15, dt);
      spring(s.r, t < s.dark ? 0 : s.R, t < s.dark ? 260 : 60, t < s.dark ? 30 : 11, dt);
      // The small fish keeps the light on a loose lead: it swims only when the light goes too far or too near.
      let ax = s.px.x - s.x.x, ay = s.py.x - s.y.x;
      if (idle || t < s.dark) { ax = s.palHome.x - s.x.x; ay = s.palHome.y - s.y.x; }
      const n = Math.hypot(ax, ay) || 1, d = clamp(n, s.R * (s.phone ? 1.45 : 1.8), s.R * (s.phone ? 1.9 : 2.4));
      let tx = s.x.x + (ax / n) * d, ty = s.y.x + (ay / n) * d;
      const m = s.palW * 0.55;
      tx = clamp(tx, m + 8, s.w - m - 8); ty = clamp(ty, m + 72, s.h - m);
      // Never over the words: above them, or beside them when a low window leaves no room above. Coming from beside them it
      // goes round, up first and then across.
      const above = s.zone.t - m, room = s.phone || above > 60, words = s.zone.r + m;
      if (tx < words && ty > above) { if (room) ty = above; else tx = words; }
      // Nor over the button: beside it, or under it.
      const bx = s.lw / 2 + m, by = s.lh / 2 + m * 0.75, over = s.lamp.y + s.lh / 2;
      if (Math.abs(tx - s.lamp.x) < bx && Math.abs(ty - over) < by) { if (room && s.lamp.x - bx > m + 8) tx = s.lamp.x - bx; else ty = over + by; }
      if (!s.phone && room && s.py.x > above + 20 && tx < words) tx = words;
      spring(s.px, tx, 20, 7.5, dt); spring(s.py, ty, 20, 7.5, dt);
      spring(s.sway, Math.sin(u * 0.9) * 9 * Math.min(1, s.k * 1.2), 30, 5, dt);
      paint(u);
    };

    const aim = (x, y) => { s.want = { x: clamp(x, 0, s.w), y: clamp(y, 40, s.h) }; s.wantAt = performance.now() / 1000; if (calm()) { s.x.x = s.want.x; s.y.x = s.want.y; paint(0); } };
    const local = (e) => { const b = el.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    const onMove = (e) => {
      if (e.pointerType === 'touch' && !s.touch) return;
      const p = local(e);
      // Over the headline and the buttons the light goes back to its own business.
      if (e.pointerType !== 'touch' && p.x < s.zone.r - 40 && p.y > s.zone.t + 10) { s.want = null; return; }
      aim(p.x, p.y);
    };
    const onDown = (e) => { if (e.pointerType === 'touch' && !e.target.closest('a, .hero-copy')) { s.touch = true; const p = local(e); aim(p.x, p.y); } };
    const onUp = () => { s.touch = false; };
    const onLeave = () => { s.want = null; };
    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerdown', onDown, { passive: true });
    el.addEventListener('pointerup', onUp, { passive: true });
    el.addEventListener('pointercancel', onUp, { passive: true });
    el.addEventListener('pointerleave', onLeave, { passive: true });
    const ro = new ResizeObserver(() => { measure(); if (calm()) { s.x.x = s.home.x; s.y.x = s.home.y; s.r.x = s.k * 520; s.px.x = s.palHome.x; s.py.x = s.palHome.y; paint(0); } });
    ro.observe(el); ro.observe(parts.copy); ro.observe(parts.lure);

    let stop = null;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !stop && !calm()) stop = every(step);
      else if (!e.isIntersecting && stop) { stop(); stop = null; }
      el.classList.toggle('asleep', !e.isIntersecting);
    });
    io.observe(el);

    ctl.current = {
      aim, state: s,
      blackout: (sec) => { s.dark = performance.now() / 1000 + sec; },
      nearest: () => s.spots.find((p) => Math.hypot(s.want.x - p.x, s.want.y - p.y) < s.R * 0.8)?.l.dataset.id,
    };
    return () => {
      stop?.(); io.disconnect(); ro.disconnect();
      el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp); el.removeEventListener('pointerleave', onLeave);
    };
  }, [still]);

  const onKey = useCallback((e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step || !ctl.current) return;
    e.preventDefault();
    const { state: s, aim, nearest } = ctl.current;
    const from = s.want ?? { x: s.x.x, y: s.y.x };
    const by = e.shiftKey ? 130 : 54;
    aim(from.x + step[0] * by, from.y + step[1] * by);
    const id = nearest();
    setTold(id ? tr(finds.find((f) => f.id === id)) : '');
  }, [finds, tr]);

  const lookAt = useCallback((id) => {
    const p = ctl.current?.state.spots.find((x) => x.l.dataset.id === id);
    if (p) ctl.current.aim(p.x, p.y);
  }, []);

  const bite = useCallback(() => {
    if (snap) return;
    setSnap(true);
    ctl.current?.blackout(1.5);
    setTimeout(() => setSnap(false), calm() ? 5200 : 3600);
  }, [snap]);

  return (
    <section className={`hero${snap ? ' snap' : ''}`} ref={box} id="top">
      <div className="scene" role="group" aria-label={tr(T.hero.scene)}>
        <Water tone="dark" />
        <Water tone="half" />
        <Water tone="lit" />
        <ul className="finds" aria-label={tr(T.hero.behind)}>
          {finds.map((f) => (
            <li key={f.id}><button type="button" className={`find find-${f.id}`} data-id={f.id} onFocus={() => lookAt(f.id)} onClick={() => lookAt(f.id)}>{tr(f)}</button></li>
          ))}
        </ul>
        <button type="button" className="lure" onClick={bite} aria-describedby={`${help}l`}>
          <svg className="lure-ring" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /></svg>
          <svg className="lure-icon" viewBox="0 0 28 28" aria-hidden="true">
            <path className="i-arrow" d="M14 4v14M7.500 12.500L14 19l6.500-6.500M5 24h18" />
            <path className="i-hook" d="M17 3.500v14c0 7.500-11 7.500-11 0v-3.500l4.500 4" />
          </svg>
          <span>{tr(T.hero.lure)}</span>
        </button>
        <span className="sr" id={`${help}l`}>{tr(T.hero.lureHelp)}</span>
        <p className="snap-says" aria-live="polite">{snap && <><strong>{tr(T.hero.snap)}</strong> <span>{tr(T.hero.snapText)}</span></>}</p>
        <button type="button" className="torch" onKeyDown={onKey} aria-label={tr(T.hero.torchHelp)}>
          <Art box={PAL_BOX} svg={PAL} data-mood={snap ? 'alarmed' : 'curious'} />
        </button>
        <span className="sr" aria-live="polite">{told}</span>
        <p className="torch-hint small" aria-hidden="true">{tr(T.hero.torch)}</p>
      </div>
      <HeroCopy />
    </section>
  );
}
