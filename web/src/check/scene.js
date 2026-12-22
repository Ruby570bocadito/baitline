// The light of /check. A small fish holds a torch over the file, which hangs in the dark, still shut: where the light
// falls, the file is seen as an X-ray. One light, five uses:
//   idle   it looks around by itself, or follows the pointer over the picture
//   drag   it goes to the file being dragged over the page
//   read   it passes over the file while the worker reads it: how far it has gone is how much has been read
//   done   it opens over the whole answer (page.js writes the answer in it)
//   still  with reduced motion it stands still over the middle, and changes place at once
// Decoration only: everything here is aria-hidden, and every word of the report is in the page's own text. The names
// drawn inside the file come from it, so they are set as text, never as markup.
import { beam, clamp } from '../abismo/lib/light.js';
import { calm, every, onCalm, spring } from '../shell/motion.js';
import { outside } from './xray.js';

/** The fish's box and where its lamp is in it (web/src/abismo/art/pal.js: PAL_BOX and PAL_LAMP). */
const FISH = { w: 240, h: 190, lamp: [194, 38] };
/** The shortest time the light takes to cross a file, so a small one is seen being read too. */
const PASS = 0.85;
const SVG = 'http://www.w3.org/2000/svg';

const el = (/** @type {string} */ tag, /** @type {string} */ cls, /** @type {(Node | string)[]} */ ...kids) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
};
/** A small picture of the page's own <defs> (web/src/check/art.js). */
function icon(/** @type {string} */ id) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 96 96');
  svg.setAttribute('class', `ico ico-${id}`);
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `#i-${id}`);
  svg.append(use);
  return svg;
}

export function makeScene(/** @type {HTMLElement} */ bench) {
  const q = (/** @type {string} */ s) => /** @type {any} */ (bench.querySelector(s));
  const pool = q('.pool');
  const [half, lit] = bench.querySelectorAll('.patch path');
  const layer = { half: q('.layer.half'), lit: q('.layer.lit') };
  const mate = q('.mate');
  const fish = q('.mate .fish');
  const box = q('.inside');
  const idleThings = [...box.childNodes];
  const s = {
    mode: 'idle',
    x: { x: 0, v: 0 }, y: { x: 0, v: 0 }, r: { x: 0, v: 0 }, fx: { x: 0, v: 0 }, fy: { x: 0, v: 0 },
    /** Where the pointer or the dragged file is, in the page. */
    want: /** @type {{ x: number, y: number } | null} */ (null),
    share: 0, from: 0, passed: /** @type {(() => void) | null} */ (null),
    seen: true, placed: false,
  };
  /** @type {{ w: number, h: number, pool: DOMRect | any, perch: any, open: any, fw: number }} */
  let g;

  function measure() {
    const b = bench.getBoundingClientRect();
    const at = (/** @type {Element} */ e) => {
      const r = e.getBoundingClientRect();
      return { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height };
    };
    const answer = [...bench.querySelectorAll('.say, .why, .pool')].map(at).filter((r) => r.w > 0);
    const x0 = Math.min(...answer.map((r) => r.x)), x1 = Math.max(...answer.map((r) => r.x + r.w));
    const y0 = Math.min(...answer.map((r) => r.y)), y1 = Math.max(...answer.map((r) => r.y + r.h));
    g = { w: b.width, h: b.height, pool: at(pool), perch: at((s.mode === 'done' && q('.say .perch')) || q('.deep .perch')), open: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: (Math.hypot(x1 - x0, y1 - y0) / 2) * 0.95 }, fw: mate.offsetWidth };
  }

  /** Where the light wants to be now: its centre and its reach. */
  function goal(/** @type {number} */ t) {
    const p = g.pool;
    const mid = { x: p.x + p.w * 0.5, y: p.y + p.h * (pool.dataset.in === 'chest' ? 0.47 : 0.58) };
    if (s.mode === 'done') return g.open;
    if (calm()) return { ...mid, r: p.w * 0.36 };
    if (s.mode === 'read') {
      const done = Math.min(s.share, (t - s.from) / PASS);
      return { x: p.x + p.w * (0.08 + 0.84 * done), y: mid.y + Math.sin(done * 9) * p.h * 0.06, r: p.w * 0.23 };
    }
    if (s.want) {
      const b = bench.getBoundingClientRect();
      const x = s.want.x - b.left, y = s.want.y - b.top;
      if (s.mode === 'drag') return { x: clamp(x, p.x, p.x + p.w), y: clamp(y, p.y, p.y + p.h), r: p.w * 0.3 };
      if (x > p.x - 20) return { x: clamp(x, p.x, p.x + p.w), y: clamp(y, p.y, p.y + p.h), r: p.w * 0.25 };
    }
    return { x: mid.x + Math.sin(t * 0.42) * p.w * 0.2, y: mid.y + Math.sin(t * 0.63 + 0.6) * p.h * 0.13, r: p.w * 0.25 };
  }

  function paint(/** @type {number} */ t) {
    const c = { x: s.x.x, y: s.y.x };
    const r = Math.max(0, s.r.x);
    const z = g.fw / FISH.w;
    const f = { x: s.fx.x, y: s.fy.x + (calm() ? 0 : Math.sin(t * 1.9) * 4) };
    const dx = c.x - f.x, dy = c.y - f.y;
    const face = dx < -30 ? -1 : 1;
    const tilt = s.mode === 'done' ? 0 : clamp(Math.atan2(dy, Math.abs(dx)) * 0.5, -0.4, 0.5);
    const ox = (FISH.lamp[0] - FISH.w / 2) * z, oy = (FISH.lamp[1] - FISH.h / 2) * z;
    const l = { x: f.x + face * (ox * Math.cos(tilt) - oy * Math.sin(tilt)), y: f.y + ox * Math.sin(tilt) + oy * Math.cos(tilt) };
    half.setAttribute('d', beam(c, r * 1.12, l));
    lit.setAttribute('d', beam(c, r));
    const off = (/** @type {{ x: number, y: number }} */ p) => ({ x: p.x - g.pool.x, y: p.y - g.pool.y });
    layer.half.style.clipPath = `path('${beam(off(c), r * 1.12, off(l))}')`;
    layer.lit.style.clipPath = `path('${beam(off(c), r)}')`;
    mate.style.transform = `translate(${f.x - g.fw / 2}px, ${f.y - (g.fw * FISH.h) / FISH.w / 2}px) scaleX(${face}) rotate(${tilt}rad)`;
  }

  const perchAt = () => ({ x: g.perch.x + g.perch.w / 2, y: g.perch.y + g.perch.h / 2 });
  function settle(t = performance.now() / 1000) {
    const to = goal(t), p = perchAt();
    s.x.x = to.x; s.y.x = to.y; s.r.x = to.r; s.fx.x = p.x; s.fy.x = p.y;
    for (const k of [s.x, s.y, s.r, s.fx, s.fy]) k.v = 0;
    paint(t);
  }
  function step(/** @type {number} */ t, /** @type {number} */ dt) {
    const to = goal(t), p = perchAt();
    const quick = s.mode === 'read' || s.mode === 'drag' || s.want;
    const [k, c] = s.mode === 'done' ? [38, 11.5] : quick ? [110, 18] : [14, 7];
    spring(s.x, to.x, k, c, dt); spring(s.y, to.y, k, c, dt);
    spring(s.r, to.r, s.mode === 'done' ? 34 : 60, s.mode === 'done' ? 10.5 : 11, dt);
    spring(s.fx, p.x, 26, 9, dt); spring(s.fy, p.y, 26, 9, dt);
    paint(t);
    if (s.mode === 'read' && s.share >= 1 && t - s.from >= PASS) finish();
    // Once the answer is open the light has nothing left to do: stop until something changes. All of the X-ray is lit
    // then, wherever scrolling takes it beside a long answer.
    if (s.mode === 'done' && Math.abs(s.r.x - to.r) < 0.5 && Math.abs(s.r.v) < 0.5 && Math.abs(s.fy.v) < 0.5 && Math.abs(s.fx.v) < 0.5) {
      layer.lit.style.clipPath = 'none';
      rest();
    }
  }
  function finish() {
    const f = s.passed;
    s.passed = null;
    f?.();
  }

  // --- running only while it is on screen and somebody can see it move -------------------------------------------------
  /** @type {(() => void) | null} */
  let stop = null;
  function rest() {
    stop?.();
    stop = null;
  }
  function wake() {
    if (calm()) {
      rest();
      settle();
      if (s.mode === 'done') layer.lit.style.clipPath = 'none';
    } else if (s.seen && !stop) stop = every(step);
  }
  const refit = () => {
    measure();
    if (!s.placed || calm()) {
      s.placed = true;
      settle();
    }
    wake();
  };
  const ro = new ResizeObserver(refit);
  ro.observe(bench);
  ro.observe(pool);
  new IntersectionObserver(([e]) => {
    s.seen = e.isIntersecting;
    if (s.seen) wake();
    else rest();
  }, { rootMargin: '80px' }).observe(bench);
  onCalm(refit);
  // The parts of a new answer move while they come up: measure again when they are in place.
  bench.addEventListener('animationend', (e) => {
    if (/** @type {Element} */ (e.target).closest('.why')) refit();
  });
  refit();

  // The light follows a mouse over the picture; a finger scrolls the page as always.
  bench.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch' && s.mode === 'idle') s.want = { x: e.clientX, y: e.clientY };
  }, { passive: true });
  bench.addEventListener('pointerleave', () => {
    if (s.mode === 'idle') s.want = null;
  }, { passive: true });

  // --- what is drawn ------------------------------------------------------------------------------------------------------
  function vessel(/** @type {string} */ out, /** @type {string} */ inn, { locked = false, disguised = false } = {}) {
    for (const u of bench.querySelectorAll('.shut')) u.setAttribute('href', `#shut-${out}`);
    q('.walls').setAttribute('href', `#walls-${inn}`);
    if (disguised) q('.pretends').setAttribute('href', `#line-${out}`);
    else q('.pretends').removeAttribute('href');
    pool.dataset.in = inn;
    pool.classList.toggle('locked', locked);
    pool.classList.toggle('disguised', disguised);
  }

  /** The bytes of the file itself, as many as fit: what the page really reads. */
  function bytes(/** @type {Uint8Array} */ head) {
    const hex = [...head].map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
    box.replaceChildren(el('pre', 'bytes', el('code', '', hex)));
  }

  function things(/** @type {ReturnType<typeof import('./xray.js').picture>} */ p) {
    if (p.cells.length) {
      const row = el('div', 'cells');
      for (const c of p.cells) {
        const cell = el('div', `cell cell-${c.tone}${c.wide ? ' wide' : ''}`, el('span', '', c.label, c.note ? el('small', '', c.note) : ''));
        cell.style.flexGrow = String(Math.max(1, Math.round(c.share)));
        row.append(cell);
      }
      box.replaceChildren(row);
    } else {
      const list = el('div', `things n${Math.min(6, p.items.length + (p.more ? 1 : 0))}`);
      for (const i of p.items) {
        const dot = i.label.lastIndexOf('.');
        const cut = dot > 2 && i.label.length - dot <= 9 ? dot - 2 : i.label.length; // a name too long is cut before its end: "Fortni…26.exe"
        const name = el('bdi', '', el('span', '', i.label.slice(0, cut)), i.label.slice(cut));
        list.append(el('div', `thing${i.runs ? ' runs' : ''}${i.tricky ? ' tricky' : ''}`, el('div', 'pic', icon(i.kind), ...(i.locked ? [icon('lock')] : [])), ...(i.label ? [name] : [])));
      }
      if (p.more) list.append(el('div', 'thing rest', `+${p.more}`));
      box.replaceChildren(list);
    }
    if (p.loot) box.append(el('div', 'loot', icon('key'), icon('cookie'), icon('password')));
  }
  /** Cuts a long name right beside its end; by itself the style sheet's cut leaves a hole of up to a letter. */
  function trim() {
    for (const start of box.querySelectorAll('.thing bdi span')) {
      const name = start.textContent ?? '';
      let n = name.length;
      while (n > 1 && start.scrollWidth > start.clientWidth) start.textContent = `${name.slice(0, --n)}…`;
      if (n < name.length) start.textContent = `${name.slice(0, n - 1)}…`; // one letter more, as those widths are rounded
    }
  }

  function mode(/** @type {string} */ m) {
    s.mode = m;
    bench.dataset.mode = m;
    measure();
    if (calm()) settle();
    wake();
  }

  return {
    mood(/** @type {string} */ m) {
      fish.dataset.mood = m;
    },
    /** Back to the shut chest of the first screen. */
    idle() {
      s.passed = null;
      s.want = null;
      vessel('chest', 'chest');
      box.replaceChildren(...idleThings);
      mode('idle');
      this.mood('curious');
    },
    /** A file is over the page (its place on the screen), or has left it (null). */
    drag(/** @type {{ x: number, y: number } | null} */ at) {
      if (s.mode !== 'idle' && s.mode !== 'drag') return;
      s.want = at;
      if (at && s.mode !== 'drag') mode('drag');
      if (!at && s.mode === 'drag') mode('idle');
      wake();
    },
    /** A file starts being read. */
    read(/** @type {File} */ file) {
      const out = outside(file.name);
      vessel(out, out);
      box.replaceChildren();
      file.slice(0, 640).arrayBuffer().then((b) => {
        if (s.mode === 'read') bytes(new Uint8Array(b));
      }, () => {});
      s.share = 0;
      s.want = null;
      s.from = performance.now() / 1000;
      mode('read');
      this.mood('focus');
    },
    progress(/** @type {number} */ share) {
      s.share = share;
    },
    /** Resolves when the light has crossed the file (at once with reduced motion, off screen or in a hidden tab). */
    crossed() {
      s.share = 1;
      if (calm() || !s.seen || document.hidden) return Promise.resolve();
      return new Promise((ok) => {
        s.passed = () => ok(undefined);
        setTimeout(finish, PASS * 1000 + 400);
      });
    },
    /** The answer is in the page: draw what is inside and open the light over all of it. */
    open(/** @type {ReturnType<typeof import('./xray.js').picture>} */ p) {
      vessel(p.outside, p.inside, p);
      things(p);
      mode('done');
      trim();
    },
  };
}
