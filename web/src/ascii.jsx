// ASCII signatures, adapted from Rafa's design kit (rby_skill_desing): a textmode field with a number inside, a
// Rich-style terminal, and a fishing hook drawn in characters. All stop off screen and respect reduced motion.
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { useVisible } from './ui.jsx';

/* ---------------------------------------------------------------- textmode field with a number in it */

export function TextField({ word, ink = '#4a4744', accent = '#FF5A1F', font = '"Space Mono", monospace', maskFont = 'Archivo, sans-serif', label, className = '' }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const visible = useVisible(ref, '80px');
  const shared = useRef({ mouse: { x: -1e4, y: -1e4 } });

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const s = shared.current;
    const CW = 11;
    const CH = 18;
    const RAMP = ' .·:-=+*#%';
    const fit = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(2, devicePixelRatio || 1);
      canvas.width = Math.max(1, r.width * dpr);
      canvas.height = Math.max(1, r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      s.w = r.width;
      s.h = r.height;
      s.cols = Math.ceil(r.width / CW);
      s.rows = Math.ceil(r.height / CH);
      const m = document.createElement('canvas');
      m.width = s.cols;
      m.height = s.rows;
      const mc = m.getContext('2d', { willReadFrequently: true });
      mc.fillStyle = '#fff';
      mc.textAlign = 'center';
      mc.textBaseline = 'middle';
      // As large as the field allows: the height sets the size, unless the (1.7× stretched) number is too wide.
      let size = Math.floor(s.rows * 0.95);
      mc.font = `800 ${size}px ${maskFont}`;
      const wide = mc.measureText(word).width * 1.7;
      if (wide > s.cols * 0.9) {
        size = Math.floor((size * s.cols * 0.9) / wide);
        mc.font = `800 ${size}px ${maskFont}`;
      }
      mc.save();
      mc.scale(1.7, 1);
      mc.fillText(word, (s.cols * 0.5) / 1.7, s.rows * 0.54);
      mc.restore();
      const md = mc.getImageData(0, 0, s.cols, s.rows).data;
      s.mask = new Float32Array(s.cols * s.rows).map((_, i) => md[i * 4 + 3] / 255);
    };
    const draw = (t) => {
      const time = t / 1000;
      ctx.clearRect(0, 0, s.w, s.h);
      ctx.font = `500 15px ${font}`;
      ctx.textBaseline = 'top';
      const hot = [];
      ctx.fillStyle = ink;
      for (let y = 0; y < s.rows; y++) {
        for (let x = 0; x < s.cols; x++) {
          const n = (Math.sin(x * 0.11 + time * 0.7) + Math.sin(y * 0.23 - time * 0.5) + Math.sin((x + y) * 0.06 + time * 0.35)) / 6 + 0.5;
          const ripple = Math.max(0, 1 - Math.hypot(x * CW - s.mouse.x, y * CH - s.mouse.y) / 160) * 0.6;
          const m = s.mask[y * s.cols + x];
          const v = Math.min(0.999, n * 0.42 + ripple + m * 0.62);
          const ch = RAMP[Math.floor(v * RAMP.length)];
          if (ch === ' ') continue;
          if (m > 0.5) hot.push([ch, x, y]);
          else ctx.fillText(ch, x * CW, y * CH);
        }
      }
      ctx.fillStyle = accent;
      for (const [ch, x, y] of hot) ctx.fillText(ch, x * CW, y * CH);
    };
    const start = () => {
      fit();
      s.draw = draw;
      draw(0);
    };
    // Wait for the web fonts, or the number is measured in a fallback face.
    if (document.fonts?.ready) document.fonts.ready.then(start);
    else start();
    const ro = new ResizeObserver(() => {
      fit();
      draw(performance.now());
    });
    ro.observe(canvas);
    const onMove = (e) => {
      const r = canvas.getBoundingClientRect();
      s.mouse.x = e.clientX - r.left;
      s.mouse.y = e.clientY - r.top;
    };
    addEventListener('pointermove', onMove, { passive: true });
    return () => {
      ro.disconnect();
      removeEventListener('pointermove', onMove);
    };
  }, [word, ink, accent, font, maskFont]);

  useEffect(() => {
    const s = shared.current;
    if (reduce || !visible) return undefined;
    let raf = 0;
    let last = 0;
    const loop = (t) => {
      raf = requestAnimationFrame(loop);
      if (t - last < 33 || !s.draw) return;
      last = t;
      s.draw(t);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [reduce, visible]);

  return <canvas ref={ref} className={`textfield ${className}`} role="img" aria-label={label} />;
}

/* ---------------------------------------------------------------- Rich-style terminal */

export function RichTerminal({ title, lines, feed = [], label, className = '' }) {
  const reduce = useReducedMotion();
  const box = useRef(null);
  const visible = useVisible(box, '0px');
  const [n, setN] = useState(Math.min(3, feed.length));
  useEffect(() => {
    if (reduce || !visible || feed.length === 0) return undefined;
    const id = setInterval(() => setN((v) => v + 1), 2200);
    return () => clearInterval(id);
  }, [reduce, visible, feed.length]);
  const shown = feed.length ? Array.from({ length: Math.min(4, n) }, (_, i) => feed[(n - Math.min(4, n) + i) % feed.length]) : [];
  return (
    <figure ref={box} className={`rich ${className}`} data-ui aria-label={label}>
      <figcaption className="rich-bar">
        <span>{title}</span>
        <span>bash</span>
      </figcaption>
      <pre className="rich-body">
        {lines.map((segs, i) => (
          <span key={i} className="ln">
            {segs.map(([text, cls], j) => (
              <span key={j} className={cls}>{text}</span>
            ))}
            {'\n'}
          </span>
        ))}
        {shown.map((segs, i) => (
          <span key={`f${n}-${i}`} className={`ln${i === shown.length - 1 && !reduce ? ' ln-new' : ''}`}>
            {segs.map(([text, cls], j) => (
              <span key={j} className={cls}>{text}</span>
            ))}
            {'\n'}
          </span>
        ))}
        <span className="cursor" aria-hidden="true">▍</span>
      </pre>
    </figure>
  );
}

/* ---------------------------------------------------------------- a fishing hook in characters */

const RAMP = ' .`:-=+*cs#%@';

// Draws a hook (shank, bend, barb and eye) on a small canvas, turns it into characters, and decrypts it on first view.
// Near the pointer the characters flicker.
export function AsciiHook({ cols = 64, label, className = '' }) {
  const pre = useRef(null);
  const box = useRef(null);
  const reduce = useReducedMotion();
  const visible = useVisible(box, '0px');
  const [grid, setGrid] = useState(null);

  useEffect(() => {
    const rows = Math.round(cols * 1.25 * 0.6);
    const W = cols * 8;
    const H = Math.round(rows / 0.6) * 8 * 0.6 * (1 / 0.6);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#fff';
    g.lineCap = 'round';
    g.lineWidth = W * 0.06;
    // eye
    g.beginPath();
    g.arc(W * 0.62, H * 0.1, W * 0.07, 0, Math.PI * 2);
    g.stroke();
    // shank and bend
    g.beginPath();
    g.moveTo(W * 0.62, H * 0.18);
    g.lineTo(W * 0.62, H * 0.62);
    g.bezierCurveTo(W * 0.62, H * 0.92, W * 0.22, H * 0.92, W * 0.24, H * 0.62);
    g.lineTo(W * 0.27, H * 0.5);
    g.stroke();
    // barb
    g.lineWidth = W * 0.045;
    g.beginPath();
    g.moveTo(W * 0.27, H * 0.5);
    g.lineTo(W * 0.36, H * 0.6);
    g.stroke();
    const s = document.createElement('canvas');
    s.width = cols;
    s.height = rows;
    const sg = s.getContext('2d', { willReadFrequently: true });
    sg.drawImage(c, 0, 0, cols, rows);
    const d = sg.getImageData(0, 0, cols, rows).data;
    const target = new Array(rows * cols);
    for (let i = 0; i < rows * cols; i++) {
      const l = d[i * 4] / 255;
      target[i] = l < 0.07 ? ' ' : RAMP[Math.min(RAMP.length - 1, Math.floor(Math.pow(l, 0.8) * RAMP.length))];
    }
    setGrid({ target, rows, cols, order: target.map(() => Math.random()) });
  }, [cols]);

  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => el.style.setProperty('--ascii-size', `${el.clientWidth / (cols * 0.6)}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, [cols]);

  useEffect(() => {
    if (!grid || !pre.current) return undefined;
    const { target, rows, cols: cs, order } = grid;
    const text = (p) => {
      let out = '';
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cs; x++) {
          const i = y * cs + x;
          const ch = target[i];
          if (ch === ' ' || order[i] < p) out += ch;
          else out += order[i] < p + 0.25 ? RAMP[(Math.random() * RAMP.length) | 0] : ' ';
        }
        out += '\n';
      }
      return out;
    };
    if (reduce || !visible) {
      pre.current.textContent = text(reduce || pre.current.dataset.done ? 1.3 : 0);
      return undefined;
    }
    let raf = 0;
    let start = 0;
    let last = 0;
    const done = pre.current.dataset.done === '1';
    const mouse = { x: -1, y: -1 };
    const el = pre.current;
    const onMove = (e) => {
      const r = el.getBoundingClientRect();
      mouse.x = ((e.clientX - r.left) / r.width) * cs;
      mouse.y = ((e.clientY - r.top) / r.height) * rows;
    };
    el.addEventListener('pointermove', onMove);
    const loop = (t) => {
      raf = requestAnimationFrame(loop);
      if (!start) start = t;
      if (t - last < 40) return;
      last = t;
      const p = done ? 1.3 : Math.min(1.3, (t - start) / 1600);
      if (p < 1.3) {
        el.textContent = text(p);
        return;
      }
      el.dataset.done = '1';
      const chars = text(1.3).split('');
      if (mouse.x >= 0) {
        for (let y = Math.max(0, (mouse.y | 0) - 4); y < Math.min(rows, mouse.y + 4); y++) {
          for (let x = Math.max(0, (mouse.x | 0) - 7); x < Math.min(cs, mouse.x + 7); x++) {
            const idx = y * (cs + 1) + x;
            if (chars[idx] !== ' ' && Math.random() < 0.35) chars[idx] = RAMP[(Math.random() * RAMP.length) | 0];
          }
        }
      }
      el.textContent = chars.join('');
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointermove', onMove);
    };
  }, [grid, reduce, visible]);

  return (
    <figure ref={box} className={`ascii-hook ${className}`} data-ui>
      <pre ref={pre} role="img" aria-label={label} />
    </figure>
  );
}
