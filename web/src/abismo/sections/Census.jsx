// The census as a shoal: one fish per video checked, a lit lamp on each one flagged as bait. The numbers are the last
// census's own (data/public/claims.json), and the shoal is counted from them, so the picture is the figure.
import DATA from 'virtual:repo';
import { useEffect, useRef } from 'react';
import { REPO, T } from '../copy.js';
import { useLang } from '../i18n.jsx';
import { rng } from '../art/util.js';
import { calm, every, useCalm } from '../lib/motion.js';

const C = T.census;
const { census, evaluation } = DATA;

/** Places for n fish inside a long leaf shape, evenly spread, and which of them carry a lamp. */
function shoal(n, lit, w, h) {
  const r = rng(753);
  const mid = (u) => h * (0.5 + 0.075 * Math.sin(u * 3.6 - 0.5));
  const half = (u) => h * 0.4 * Math.pow(Math.sin(Math.PI * Math.min(0.999, Math.max(0.001, 0.045 + u * 0.93))), 0.62);
  const area = Array.from({ length: 200 }, (_, i) => 2 * half((i + 0.5) / 200)).reduce((a, b) => a + b, 0) * (w / 200);
  const cell = Math.sqrt(area / n);
  let list = [];
  // Rows and columns of that size, shaken a little, kept when they fall inside; the size is tuned until n of them do.
  for (let k = cell * 1.12, tries = 0; tries < 60; tries++, k *= 0.985) {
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

function Shoal({ label }) {
  const ref = useRef(null);
  const still = useCalm();
  useEffect(() => {
    const cv = ref.current, ctx = cv.getContext('2d');
    const m = { x: -999, y: -999 };
    let w = 0, h = 0, S = null;
    const tones = ['#1F5A69', '#2A6F80', '#3B8796'];
    const fit = () => {
      const b = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
      w = b.width; h = b.height; cv.width = w * d; cv.height = h * d; ctx.setTransform(d, 0, 0, d, 0, 0);
      S = shoal(census.seen, census.lures, w, h);
    };
    const body = (L) => { ctx.beginPath(); ctx.moveTo(L * 0.5, 0); ctx.quadraticCurveTo(L * 0.18, -L * 0.34, -L * 0.26, -L * 0.04); ctx.lineTo(-L * 0.54, -L * 0.24); ctx.lineTo(-L * 0.46, 0); ctx.lineTo(-L * 0.54, L * 0.24); ctx.lineTo(-L * 0.26, L * 0.04); ctx.quadraticCurveTo(L * 0.18, L * 0.34, L * 0.5, 0); ctx.fill(); };
    const draw = (t, dt = 0) => {
      ctx.clearRect(0, 0, w, h);
      const L = S.k * 0.86;
      for (const pass of [0, 1]) {
        for (const f of S.fish) {
          if (f.lit !== !!pass) continue;
          if (dt) {
            const ex = f.x + f.dx - m.x, ey = f.y + f.dy - m.y, n = Math.hypot(ex, ey) || 1, push = Math.max(0, 1 - n / 120) * 46;
            f.dx += ((ex / n) * push - f.dx) * Math.min(1, dt * 5); f.dy += ((ey / n) * push - f.dy) * Math.min(1, dt * 5);
          }
          const x = f.x + f.dx + Math.sin(t * 0.9 + f.a + f.y * 0.01) * S.k * 0.22, y = f.y + f.dy + Math.cos(t * 1.3 + f.a) * S.k * 0.13;
          ctx.save(); ctx.translate(x, y); ctx.rotate(Math.cos(t * 0.9 + f.a) * 0.12 + f.dy * 0.012); ctx.scale(f.s, f.s);
          if (f.lit) {
            const lx = L * 0.72, ly = -L * 0.5;
            ctx.fillStyle = '#2A2F1F'; ctx.beginPath(); ctx.arc(lx, ly, L * (0.56 + 0.05 * Math.sin(t * 2.1 + f.a)), 0, 6.3); ctx.fill();
            ctx.fillStyle = '#7CC4CE'; body(L);
            ctx.strokeStyle = '#7CC4CE'; ctx.lineWidth = Math.max(1.4, L * 0.08); ctx.beginPath(); ctx.moveTo(L * 0.26, -L * 0.14); ctx.quadraticCurveTo(L * 0.34, -L * 0.6, lx, ly); ctx.stroke();
            ctx.fillStyle = '#FFCF3F'; ctx.beginPath(); ctx.arc(lx, ly, L * 0.21, 0, 6.3); ctx.fill();
          } else { ctx.fillStyle = tones[f.t]; body(L); }
          ctx.restore();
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
  }, [still]);
  return <canvas className="shoal" ref={ref} role="img" aria-label={label} />;
}

export function Census() {
  const { tr, num, day } = useLang();
  const p = evaluation.precision;
  return (
    <section className="section census" id="census" aria-labelledby="census-h">
      <div className="wrap census-top">
        <h2 id="census-h" data-rise>{tr(C.h)}</h2>
        <p className="lead" data-rise style={{ '--i': 1 }}>{tr(C.lead)}</p>
      </div>
      <Shoal label={tr(C.shoal)(num(census.seen), num(census.lures))} />
      <div className="wrap">
        <dl className="figures">
          <div data-rise><dt>{tr(C.seen)}</dt><dd>{num(census.seen)}</dd></div>
          <div className="lit" data-rise style={{ '--i': 1 }}><dt>{tr(C.lures)}</dt><dd>{num(census.lures)}</dd></div>
          <div data-rise style={{ '--i': 2 }}><dt>{tr(C.views)}</dt><dd>{num(census.views)}</dd></div>
        </dl>
        <div className="honest">
          <h3 data-rise>{tr(C.how)}</h3>
          <div data-rise style={{ '--i': 1 }}>
            <p>{tr(C.eval)(num(evaluation.sample), { lures: p.lures, of: p.of, control: evaluation.control.of })}</p>
          </div>
          <div data-rise style={{ '--i': 2 }}>
            <p>{tr(C.miss)}</p>
            <a className="link" href={`${REPO}/blob/main/docs/EVALUATION.md`} target="_blank" rel="noreferrer">{tr(C.full)}</a>
          </div>
        </div>
        <p className="small when" data-rise>{tr(C.date)(day(census.date))}</p>
      </div>
    </section>
  );
}
