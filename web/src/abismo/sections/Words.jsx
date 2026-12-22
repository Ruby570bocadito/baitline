// The page's one piece of character art, near the end: the same monster, made only of what a lure is made of. It decodes
// as it comes into view; then the torch goes over it and the words can be read. 30 frames a second at most, nothing off
// screen, and one still picture without motion.
import { useEffect, useRef } from 'react';
import { T } from '../copy.js';
import { useLang } from '../i18n.jsx';
import { every, spring, useCalm } from '../lib/motion.js';
import { DIM, DIM_BG, LIT, LIT_BG, wordGrid } from '../lib/words.js';
import { Perch } from './Swimmer.jsx';

const W = T.words;
const TEXT = { en: 'hxxps://free-menu[.]example/download·password:1234·undetected·', es: 'hxxps://menu-gratis[.]example/descarga·contrase\u00f1a:1234·indetectable·' };
const SIGN = { en: 'FREE DOWNLOAD', es: 'DESCARGA GRATIS' };
const NOISE = '#%&*+=?/<>:;01';

function Monster({ label }) {
  const { lang } = useLang();
  const ref = useRef(null);
  const still = useCalm();
  useEffect(() => {
    const cv = ref.current, ctx = cv.getContext('2d');
    const font = (px) => `500 ${px}px "Google Sans Code", monospace`;
    const s = { done: 0, start: 0, x: { x: 0, v: 0 }, y: { x: 0, v: 0 }, want: null, at: -99 };
    let g = null, dim = null, lit = null, w = 0, h = 0, d = 1, cw = 8, ch = 14, off = null, gone = false, order = [];

    const runs = (c, colors, back, reveal) => {
      c.textBaseline = 'middle'; c.font = font(ch * 0.9);
      g.forEach((row, y) => {
        let run = '', from = 0, tone = 0;
        const flush = () => {
          if (run) {
            if (tone !== 11) { c.fillStyle = back[tone]; c.fillRect(from * cw - 0.4, y * ch - 0.4, run.length * cw + 0.8, ch + 0.8); }
            c.fillStyle = colors[tone]; c.fillText(run, from * cw, (y + 0.54) * ch);
          }
          run = '';
        };
        row.forEach((cell, x) => {
          let c1 = cell?.c, t1 = cell?.g ?? 0;
          if (cell && reveal !== undefined) { const o = order[y * row.length + x]; if (o > reveal) { if (o > reveal + 0.22) t1 = 0; else c1 = NOISE[(Math.random() * NOISE.length) | 0]; } }
          if (!t1) { flush(); tone = 0; return; }
          if (t1 !== tone) { flush(); tone = t1; from = x; }
          run += c1;
        });
        flush();
      });
    };
    const sheet = (colors, back) => { const o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height; const c = o.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); runs(c, colors, back); return o; };
    const fit = () => {
      const b = cv.getBoundingClientRect();
      if (b.width < 80 || b.height < 80) return; // no room to draw in, for a moment, while the page is laid out
      d = Math.min(2, devicePixelRatio || 1); w = b.width; h = b.height; cv.width = Math.round(w * d); cv.height = Math.round(h * d);
      const phone = w < 640;
      ch = phone ? 10.5 : Math.max(12.5, Math.min(17, w / 82));
      ctx.font = font(ch * 0.9); cw = ctx.measureText('0'.repeat(40)).width / 40;
      const cols = Math.floor(w / cw), rows = Math.floor(h / ch), ratio = ch / cw;
      // The fish fills the height, with room above it for the rod; on a phone it is as wide as the screen and a little more.
      const fw = Math.min(cols * (phone ? 1.12 : 0.93), (rows * ratio) / 0.9);
      const at = { x: phone ? cols * 0.06 : cols - fw * 0.985, y: rows - (fw * 0.768) / ratio - 0.4, w: fw };
      const lamp = { x: Math.max((SIGN[lang].length + 6) / 2, at.x + fw * (phone ? 0.2 : 0.045)), y: at.y + (fw * 0.03) / ratio };
      g = wordGrid(cols, rows, ratio, at, lamp, TEXT[lang], SIGN[lang]);
      order = Array.from({ length: cols * rows }, (_, i) => 0.72 * ((i % cols) / cols) + 0.28 * Math.random());
      dim = sheet(DIM, DIM_BG); lit = sheet(LIT, LIT_BG);
      s.home = { x: (at.x + fw * 0.4) * cw, y: (at.y + (fw * 0.44) / ratio) * ch }; s.R = Math.min(w * 0.3, h * 0.36);
      if (!s.x.x) { s.x.x = s.home.x; s.y.x = s.home.y; }
    };
    const show = () => {
      if (!g) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
      if (still) { ctx.drawImage(lit, 0, 0); return; }
      ctx.drawImage(dim, 0, 0);
      ctx.save(); ctx.beginPath(); ctx.arc(s.x.x * d, s.y.x * d, s.R * d, 0, 7); ctx.clip();
      ctx.fillStyle = '#0E3340'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(lit, 0, 0); ctx.restore();
    };
    const step = (t, dt) => {
      if (s.done < 1) {
        if (!s.start) s.start = t;
        s.done = Math.min(1, (t - s.start) / 1.9);
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(d, 0, 0, d, 0, 0);
        runs(ctx, LIT, LIT_BG, s.done * 1.24 - 0.22);
        return;
      }
      const idle = !s.want || t - s.at > 8;
      const to = idle ? { x: s.home.x + Math.sin(t * 0.37) * w * 0.17, y: s.home.y + Math.sin(t * 0.55) * h * 0.13 } : s.want;
      spring(s.x, to.x, idle ? 10 : 80, idle ? 6 : 14, dt); spring(s.y, to.y, idle ? 10 : 80, idle ? 6 : 14, dt);
      show();
    };
    let acc = 0;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !off && !still) off = every((t, dt) => { acc += dt; if (acc < 0.032 || !g) return; step(t, Math.min(0.05, acc)); acc = 0; });
      else if (!e.isIntersecting && off) { off(); off = null; }
    }, { threshold: 0.12 });
    const go = () => { if (gone) return; fit(); if (still) show(); io.observe(cv); };
    document.fonts.load(font(14)).then(go, go);
    const ro = new ResizeObserver(() => { if (!g) return; fit(); if (still || s.done >= 1) show(); });
    ro.observe(cv);
    const move = (e) => { const b = cv.getBoundingClientRect(); s.want = { x: e.clientX - b.left, y: e.clientY - b.top }; s.at = performance.now() / 1000; };
    const out = () => { s.want = null; };
    cv.addEventListener('pointermove', move, { passive: true }); cv.addEventListener('pointerleave', out, { passive: true });
    return () => { gone = true; off?.(); io.disconnect(); ro.disconnect(); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerleave', out); };
  }, [lang, still]);
  return <canvas className="monster" ref={ref} role="img" aria-label={label} />;
}

export function Words() {
  const { tr } = useLang();
  return (
    <section className="words" id="words" aria-labelledby="words-h">
      <div className="wrap words-grid">
        <div className="words-say">
          <h2 id="words-h" data-rise>{tr(W.h)}</h2>
          <p className="lead" data-rise style={{ '--i': 1 }}>{tr(W.p)}</p>
          <Perch mood="curious" face="right" className="perch-words" />
        </div>
        <Monster label={tr(W.label)} />
      </div>
    </section>
  );
}
