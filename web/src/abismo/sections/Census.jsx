// The census as a shoal: one fish per video checked, a lit lamp on each one flagged as bait. The numbers are the last
// census's own (data/public/claims.json) and the shoal is counted from them, so the picture is the figure. The census has
// two families of searches, by turns: free cheats and, once it has had its first run, other fake downloads. Each one is its
// own shoal with its own numbers and scope; they are never added up.
import FACTS from 'virtual:repo';
import { useEffect, useRef } from 'react';
import { rng } from '../art/util.js';
import { REPO, T } from '../copy.js';
import { useLang } from '../i18n.jsx';
import { calm, every, useCalm } from '../lib/motion.js';
import { Fold, Out } from '../ui.jsx';

const C = T.census;
const FAMILIES = [['cheats', FACTS.census], ['downloads', FACTS.downloads]].filter(([, n]) => n);
const TWO = FAMILIES.length > 1;
/** The searches behind every number shown were asked as from the United States (docs/DATA.md, "Searches and quota"). */
const FROM_US = FAMILIES.every(([, n]) => n.region === 'US');

/** Places for n fish inside a long leaf shape, evenly spread, and which of them carry a lamp. */
function shoal(n, lit, w, h, seed) {
  const r = rng(seed);
  const mid = (u) => h * (0.5 + 0.075 * Math.sin(u * 3.6 - 0.5));
  const half = (u) => h * 0.42 * Math.pow(Math.sin(Math.PI * Math.min(0.999, Math.max(0.001, 0.045 + u * 0.93))), 0.62);
  const area = Array.from({ length: 200 }, (_, i) => 2 * half((i + 0.5) / 200)).reduce((a, b) => a + b, 0) * (w / 200);
  const cell = Math.sqrt(area / n);
  let list = [];
  // Rows and columns of that size, shaken a little, kept when they fall inside; the size is tuned until n of them do.
  for (let k = cell * 1.12, tries = 0; tries < 90; tries++, k *= 0.985) {
    list = [];
    for (let y = k * 0.5, row = 0; y < h; y += k * 0.82, row++) {
      for (let x = k * 0.5 + (row % 2) * k * 0.6; x < w; x += k * 1.22) {
        const u = x / w;
        if (Math.abs(y - mid(u)) < half(u) - k * 0.2) list.push({ x, y });
      }
    }
    if (list.length >= n) { list.k = k; break; }
  }
  const k = list.k ?? cell;
  while (list.length > n) list.splice(Math.floor(r() * list.length), 1);
  const order = list.map((_, i) => i).sort(() => r() - 0.5);
  const on = new Set(order.slice(0, lit));
  return { k, fish: list.map((p, i) => ({ x: p.x + (r() - 0.5) * k * 0.42, y: p.y + (r() - 0.5) * k * 0.36, a: r() * 6.28, s: 0.82 + r() * 0.36, t: Math.floor(r() * 3), lit: on.has(i), dx: 0, dy: 0 })) };
}

const TONES = ['#1F5A69', '#2A6F80', '#3B8796'];
/** The few drawings every fish is a copy of: three dim ones, one with its rod and lamp, and the lamp's glow. */
function sprites(L, d) {
  const make = (w, h, f) => { const o = document.createElement('canvas'); o.width = Math.ceil(w * d); o.height = Math.ceil(h * d); const c = o.getContext('2d'); c.setTransform(d, 0, 0, d, (w * d) / 2, (h * d) / 2); f(c); return { o, w, h }; };
  const body = (c, color) => { c.fillStyle = color; c.beginPath(); c.moveTo(L * 0.5, 0); c.quadraticCurveTo(L * 0.18, -L * 0.34, -L * 0.26, -L * 0.04); c.lineTo(-L * 0.54, -L * 0.24); c.lineTo(-L * 0.46, 0); c.lineTo(-L * 0.54, L * 0.24); c.lineTo(-L * 0.26, L * 0.04); c.quadraticCurveTo(L * 0.18, L * 0.34, L * 0.5, 0); c.fill(); };
  const dot = (c, x, y, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill(); };
  return {
    dim: TONES.map((t) => make(L * 1.3, L * 0.8, (c) => body(c, t))),
    glow: make(L * 1.3, L * 1.3, (c) => dot(c, 0, 0, L * 0.58, '#2A2F1F')),
    lit: make(L * 2.2, L * 1.8, (c) => {
      body(c, '#7CC4CE');
      c.strokeStyle = '#7CC4CE'; c.lineWidth = Math.max(1.3, L * 0.08); c.beginPath(); c.moveTo(L * 0.26, -L * 0.14); c.quadraticCurveTo(L * 0.34, -L * 0.6, L * 0.72, -L * 0.5); c.stroke();
      dot(c, L * 0.72, -L * 0.5, L * 0.21, '#FFCF3F');
    }),
  };
}

function Shoal({ numbers, seed, label }) {
  const ref = useRef(null);
  const still = useCalm();
  useEffect(() => {
    const cv = ref.current, ctx = cv.getContext('2d');
    const m = { x: -999, y: -999 };
    let w = 0, h = 0, S = null, P = null;
    const fit = () => {
      const b = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
      if (!b.width || !b.height) return;
      w = b.width; h = b.height; cv.width = Math.round(w * d); cv.height = Math.round(h * d); ctx.setTransform(d, 0, 0, d, 0, 0);
      S = shoal(numbers.seen, numbers.lures, w, h, seed);
      P = sprites(S.k * 0.86, d);
    };
    const draw = (t, dt = 0) => {
      if (!S) return;
      ctx.clearRect(0, 0, w, h);
      const L = S.k * 0.86, near = m.x > -900;
      for (const pass of [false, true]) {
        for (const f of S.fish) {
          if (f.lit !== pass) continue;
          if (dt && (near || f.dx || f.dy)) {
            const ex = f.x + f.dx - m.x, ey = f.y + f.dy - m.y, n = Math.hypot(ex, ey) || 1, push = Math.max(0, 1 - n / 120) * 46;
            f.dx += ((ex / n) * push - f.dx) * Math.min(1, dt * 5); f.dy += ((ey / n) * push - f.dy) * Math.min(1, dt * 5);
            if (Math.abs(f.dx) + Math.abs(f.dy) < 0.05) f.dx = f.dy = 0;
          }
          const x = f.x + f.dx + Math.sin(t * 0.9 + f.a + f.y * 0.01) * S.k * 0.22, y = f.y + f.dy + Math.cos(t * 1.3 + f.a) * S.k * 0.13;
          const put = (p, px, py, s) => ctx.drawImage(p.o, px - (p.w * s) / 2, py - (p.h * s) / 2, p.w * s, p.h * s);
          if (!f.lit) put(P.dim[f.t], x, y, f.s);
          else {
            put(P.glow, x + L * 0.72 * f.s, y - L * 0.5 * f.s, f.s * (1 + 0.09 * Math.sin(t * 2.1 + f.a)));
            put(P.lit, x, y, f.s);
          }
        }
      }
    };
    fit(); draw(0);
    const ro = new ResizeObserver(() => { fit(); draw(0); });
    ro.observe(cv);
    if (still) return () => ro.disconnect();
    let stop = null, acc = 0;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !stop && !calm()) stop = every((t, dt) => { acc += dt; if (acc < 0.032) return; draw(t, acc); acc = 0; });
      else if (!e.isIntersecting && stop) { stop(); stop = null; }
    });
    io.observe(cv);
    const move = (e) => { const b = cv.getBoundingClientRect(); m.x = e.clientX - b.left; m.y = e.clientY - b.top; };
    const out = () => { m.x = m.y = -999; };
    cv.addEventListener('pointermove', move, { passive: true }); cv.addEventListener('pointerleave', out, { passive: true });
    return () => { stop?.(); io.disconnect(); ro.disconnect(); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerleave', out); };
  }, [still, numbers, seed]);
  return <canvas className="shoal" ref={ref} role="img" aria-label={label} />;
}

/** One family of searches: its shoal, its three numbers, and what they are of. */
function Family({ id, n, i }) {
  const { tr, num, day } = useLang();
  return (
    <div className={`family family-${id}`}>
      {TWO && <div className="wrap family-name" data-rise><h3>{tr(C.families[id])}</h3><p>{tr(C.what[id])}</p></div>}
      <Shoal numbers={n} seed={753 + i * 91} label={tr(C.shoal)(num(n.seen), num(n.lures))} />
      <dl className="wrap figures">
        <div data-rise><dt>{tr(C.seen)}</dt><dd>{num(n.seen)}</dd></div>
        <div className="lit" data-rise style={{ '--i': 1 }}><dt>{tr(C.lures)}</dt><dd>{num(n.lures)}</dd></div>
        {n.views !== null && <div data-rise style={{ '--i': 2 }}><dt>{tr(C.views)(n.half)}</dt><dd>{num(n.views)}</dd></div>}
      </dl>
      <p className="wrap small when" data-rise>{n.wrong && `${n.wrong.of === null ? tr(C.atLeast)(n.wrong.n) : tr(C.wrong)(num(n.wrong.n), num(n.wrong.of))} `}{tr(C.date)(day(n.date), n.days)}</p>
    </div>
  );
}

export function Census() {
  const { tr, num } = useLang();
  return (
    <section className={`section census${TWO ? ' two' : ''}`} id="census" aria-labelledby="census-h">
      <div className="wrap census-top">
        <h2 id="census-h" data-rise>{tr(C.h)}</h2>
        <p className="lead" data-rise style={{ '--i': 1 }}>{tr(TWO ? C.lead.two : C.lead.one)}</p>
      </div>
      <div className="families">{FAMILIES.map(([id, n], i) => <Family key={id} id={id} n={n} i={i} />)}</div>
      <div className="wrap">
        <Fold label={tr(C.how)} className="honest">
          <p>{tr(C.eval)(num(FACTS.evaluation.sample), FACTS.evaluation)}</p>
          <p>{tr(C.miss)}</p>
          {TWO && <p>{tr(C.unmeasured)} {tr(C.apart)}</p>}
          <p>{tr(C.reads)}{FROM_US && ` ${tr(C.country)}`}</p>
          <p><Out href={`${REPO}/blob/main/docs/EVALUATION.md`}>{tr(C.full)}</Out></p>
        </Fold>
      </div>
    </section>
  );
}
