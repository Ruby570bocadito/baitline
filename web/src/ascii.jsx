// The ASCII signature, adapted from Rafa's design kit (rby_skill_desing): a textmode field with the census number
// inside. It stops off screen and respects reduced motion.
import { useEffect, useRef } from 'react';
import { useReducedMotion, useVisible } from './ui.jsx';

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
