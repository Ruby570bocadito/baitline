// "Bait or real?": a stack of made-up videos under the torch. Swipe a card, press ← or →, or use the two buttons. The light
// goes out for a moment and opens again on what the card really is: the words that give it away turn yellow, one sentence
// of web/src/kinds.json says why, and behind the picture of a bait is the creature that was holding it.
//
// The answer is a second face of the card, cut by the outline of the light (as the lit fish of the first screen is), so it
// is the light that shows it. One loop moves the card, the light and the two faces, and only while something moves. Without
// motion the game is a list of the same videos with their answers, and it can still be played card by card.
import KINDS from 'virtual:kinds';
import { useCallback, useEffect, useRef, useState } from 'react';
import { creatureOf } from '../art/creatures.js';
import { T } from '../copy.js';
import { useLang } from '../i18n.jsx';
import { beam, clamp } from '../lib/light.js';
import { calm, every, spring, useCalm } from '../lib/motion.js';
import { Perch } from '../sections/Swimmer.jsx';
import { Art } from '../ui.jsx';
import { NOT_SAFE, ROUNDS, reasonOf, split } from './cards.js';
import { THUMBS } from './thumbs.js';

const G = T.game;
/** How far a card has to go to be an answer, in pixels, and how fast a flick is. */
const FAR = 92, FLICK = 520;

/** A text with the words that give it away: they light up one after another. `from` goes on with an earlier text. */
function Marked({ text, marks, from = 0 }) {
  let n = from;
  return split(text, marks).map((p, i) => (p.mark ? <mark key={i}>{p.text.split(' ').map((w, k, all) => <span key={k} style={{ '--n': n++ }}>{w}{k < all.length - 1 ? ' ' : ''}</span>)}</mark> : <span key={i}>{p.text}</span>));
}
const words = (text, marks) => split(text, marks).filter((p) => p.mark).reduce((a, p) => a + p.text.split(' ').length, 0);

const Thumb = ({ card }) => <Art box={[0, 0, 320, 180]} svg={THUMBS[card.pic]} tone="thumb" />;

/** What the light finds: the creature behind a bait, or the same picture, well lit. */
function Found({ card }) {
  const { tr } = useLang();
  if (card.answer === 'real') return <div className="card-pic"><Thumb card={card} /></div>;
  const c = creatureOf(card.kind);
  return <div className={`card-pic found found-${card.kind}`}><Art box={c.box} svg={c.svg} tone={c.tone === 'lit' ? 'lit' : 'on-deep'} label={tr(T.hook.art[card.kind])} /></div>;
}

function Text({ card, marks }) {
  const { lang, tr } = useLang();
  const title = tr(card.title), text = tr(card.text);
  const m = marks ? card.marks[lang] : [];
  return (
    <div className="card-text">
      <p className="card-t"><Marked text={title} marks={m} /></p>
      <p className="card-d"><Marked text={text} marks={m} from={words(title, m)} /></p>
      <p className="card-m">{tr(G.made)}</p>
    </div>
  );
}

export function Game() {
  const { lang, tr } = useLang();
  const still = useCalm();
  const [round, setRound] = useState(0);
  const [i, setI] = useState(0); // the card on top; past the last one, the result
  const [told, setTold] = useState(null); // { said, right } once answered
  const [score, setScore] = useState([]);
  const [gone, setGone] = useState(null); // the card that is leaving: bait sinks, the rest floats up
  const [asked, setAsked] = useState(null); // null: a list only for whoever asks for less motion
  const cards = ROUNDS[round];
  const card = cards[i];
  const done = i >= cards.length;
  const list = asked ?? still;

  const section = useRef(null), table = useRef(null), turn = useRef(null), ctl = useRef(null);
  const reason = card && reasonOf(card, KINDS.kinds, lang);
  const verdict = told && tr(G.told[`${card.answer}${told.right ? 'Right' : 'Wrong'}`]);
  const mood = done ? 'happy' : !told ? 'focus' : told.right ? 'happy' : card.answer === 'bait' ? 'alarmed' : 'doubt';

  const answer = useCallback((said, by) => {
    if (told || done) return;
    const right = said === card.answer;
    setTold({ said, right });
    setScore((s) => [...s, right]);
    // The two buttons give way to one: whoever used them, or the keyboard, finds the focus on it.
    if (by !== 'drag') requestAnimationFrame(() => turn.current?.querySelector('.next')?.focus({ preventScroll: true }));
  }, [told, done, card]);

  const next = useCallback(() => {
    if (!told) return;
    if (!calm()) { setGone(card); setTimeout(() => setGone(null), 620); }
    setTold(null);
    setI(i + 1);
    requestAnimationFrame(() => turn.current?.querySelector('.pick, .result')?.focus({ preventScroll: true }));
  }, [told, card, i]);

  const start = useCallback((r) => {
    setRound(r); setI(0); setTold(null); setScore([]);
    requestAnimationFrame(() => turn.current?.querySelector('.pick')?.focus({ preventScroll: true }));
  }, []);

  // ← bait, → real, while the game is what is on screen and nothing else needs the arrows.
  const keys = useRef({});
  keys.current = { answer, next, told, done };
  useEffect(() => {
    if (list) return undefined;
    let here = false;
    const io = new IntersectionObserver(([e]) => { here = e.isIntersecting; }, { threshold: 0.45 });
    io.observe(table.current);
    const on = (e) => {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat || e.defaultPrevented) return;
      if (e.target.closest?.('input, textarea, select, [role="tablist"], .torch, dialog')) return;
      const k = keys.current;
      if (!here || k.done) return;
      e.preventDefault();
      if (k.told) k.next(); else k.answer(e.key === 'ArrowLeft' ? 'bait' : 'real', 'key');
    };
    addEventListener('keydown', on);
    return () => { removeEventListener('keydown', on); io.disconnect(); };
  }, [list]);

  // The card, the light that follows it, and the outline that lets the answer be seen.
  useEffect(() => {
    if (list) return undefined;
    const el = table.current, svg = el.querySelector('.patch'), [half, lit] = svg.querySelectorAll('path');
    const s = { x: { x: 0, v: 0 }, cx: { x: 0, v: 0 }, cy: { x: 0, v: 0 }, r: { x: 0, v: 0 }, open: { x: 0, v: 0 }, hold: 0, told: false, grab: null, set: false };
    let g = null, stop = null;
    const top = () => el.querySelector('.card.top');
    const goal = () => {
      const b = el.getBoundingClientRect(), slot = el.querySelector('.slot').getBoundingClientRect(), f = el.querySelector('.perch').getBoundingClientRect();
      const w = slot.width, h = slot.height;
      g = { x: slot.left - b.left + w / 2, y: slot.top - b.top + h / 2, w, h, r: Math.hypot(w, h) / 2, l: { x: f.left - b.left + f.width * 0.8, y: f.top - b.top + f.height * 0.2 } };
    };
    const paint = () => {
      const c = { x: g.x + s.cx.x, y: g.y + s.cy.x }, r = Math.max(0, s.r.x), open = Math.max(0, s.open.x);
      half.setAttribute('d', beam(c, r * 1.05, g.l));
      lit.setAttribute('d', beam(c, Math.min(open, r * 1.05)));
      const t = top();
      if (!t) return;
      t.style.transform = s.x.x ? `translate(${s.x.x}px, ${Math.abs(s.x.x) * 0.06}px) rotate(${s.x.x * 0.035}deg)` : '';
      t.style.setProperty('--bait', clamp(-s.x.x / FAR, 0, 1));
      t.style.setProperty('--real', clamp(s.x.x / FAR, 0, 1));
      const a = t.querySelector('.answer-side');
      if (a) a.style.clipPath = open > g.r + 90 ? 'none' : `circle(${open}px at ${g.w / 2 - s.x.x + s.cx.x}px ${g.h / 2}px)`;
    };
    const rest = () => { s.x.x = 0; s.cx.x = 0; s.cy.x = 0; s.r.x = g.r + 26; s.open.x = s.told ? g.r + 100 : 0; paint(); };
    const run = () => {
      if (stop) return;
      if (calm()) { rest(); return; }
      stop = every((t, dt) => {
        if (s.grab) { s.x.x = s.grab.dx; s.x.v = 0; } else spring(s.x, 0, 240, 19, dt);
        spring(s.cx, s.x.x * 0.8, 70, 11, dt); spring(s.cy, 0, 70, 11, dt);
        const dark = t < s.hold;
        spring(s.r, dark ? g.r * 0.35 : g.r + 26, dark ? 260 : 80, dark ? 30 : 12, dt);
        if (s.told && !dark) spring(s.open, g.r + 100, 46, 12.5, dt);
        paint();
        const slow = [s.x, s.cx, s.r].every((k) => Math.abs(k.v) < 3) && Math.abs(s.x.x) < 0.4 && Math.abs(s.r.x - g.r - 26) < 0.6;
        if (slow && !s.grab && !dark && (!s.told || s.open.x > g.r + 94)) { rest(); stop(); stop = null; }
      });
    };
    goal();
    // The light comes on when the companion gets here.
    const perch = el.querySelector('.perch');
    const on = () => { if (s.set) return; s.set = true; s.r.x = 0; run(); };
    perch.addEventListener('arrive', on);
    const late = new IntersectionObserver(([e]) => { if (e.isIntersecting) { late.disconnect(); setTimeout(on, 1100); } }, { threshold: 0.35 });
    late.observe(el);
    if (calm()) { s.set = true; rest(); } else paint();

    const down = (e) => {
      const t = top();
      if (!t || s.told || !t.contains(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return;
      s.grab = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, on: false, at: e.timeStamp, v: 0 };
      s.touched = true;
    };
    const move = (e) => {
      const k = s.grab;
      if (!k || e.pointerId !== k.id) return;
      const dx = e.clientX - k.x0, dy = e.clientY - k.y0;
      if (!k.on) {
        if (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(dy)) return;
        k.on = true; k.x0 += Math.sign(dx) * 7;
        try { el.setPointerCapture(k.id); } catch { /* the finger has already gone */ }
        el.classList.add('dragging');
      }
      const now = e.clientX - k.x0, ms = Math.max(1, e.timeStamp - k.at);
      k.v = 0.7 * k.v + 0.3 * ((now - k.dx) / ms) * 1000; k.at = e.timeStamp; k.dx = now;
      run();
    };
    const up = (e) => {
      const k = s.grab;
      if (!k || e.pointerId !== k.id) return;
      s.grab = null;
      el.classList.remove('dragging');
      if (!k.on) return;
      s.x.v = k.v;
      const far = e.type !== 'pointercancel' && (Math.abs(k.dx) > FAR || (Math.abs(k.v) > FLICK && Math.abs(k.dx) > 24 && Math.sign(k.v) === Math.sign(k.dx)));
      run();
      if (far) keys.current.answer(k.dx < 0 ? 'bait' : 'real', 'drag');
    };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    const ro = new ResizeObserver(() => { goal(); if (stop) return; if (s.set) rest(); else paint(); });
    ro.observe(el);
    ctl.current = {
      /** The light goes out for a moment and opens on the answer. */
      tell: () => { s.told = true; s.open.x = 0; s.open.v = 0; s.hold = performance.now() / 1000 + 0.24; s.set = true; run(); if (calm()) rest(); },
      /** The next card, in half light. */
      fresh: () => { s.told = false; s.open.x = 0; s.open.v = 0; s.x.x = 0; s.x.v = 0; if (s.set) { s.r.v -= 500; run(); } if (calm()) rest(); else paint(); },
      /** A small shake that says it slides, if nobody has touched it. */
      shake: () => { if (!s.touched && !s.told && s.set && !s.grab) { s.x.v = -430; run(); } },
    };
    return () => { stop?.(); ro.disconnect(); late.disconnect(); perch.removeEventListener('arrive', on); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }, [list]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (told) ctl.current?.tell(); else ctl.current?.fresh();
  }, [told, i, round]);
  // Once, on the first card, a while after it can be seen.
  useEffect(() => {
    if (list || calm()) return undefined;
    let id = 0;
    const io = new IntersectionObserver(([e]) => { clearTimeout(id); if (e.isIntersecting) id = setTimeout(() => { ctl.current?.shake(); io.disconnect(); }, 4200); }, { threshold: 0.6 });
    io.observe(table.current);
    return () => { clearTimeout(id); io.disconnect(); };
  }, [list]);

  const got = score.filter(Boolean).length;
  const line = got === cards.length ? 2 : got >= cards.length - 2 ? 1 : 0;

  return (
    <section className={`section game${list ? ' as-list' : ''}`} id="game" ref={section} aria-labelledby="game-h">
      <div className={`wrap game-grid${told || done ? ' answered' : ''}`}>
        <div className="game-say">
          <h2 id="game-h" data-rise>{tr(G.h)}</h2>
          {!list && <p className="lead" data-rise style={{ '--i': 1 }}>{tr(G.lead)}</p>}
        </div>
        {list ? <Answers cards={cards} onPlay={() => setAsked(false)} onMore={() => start((round + 1) % ROUNDS.length)} /> : (
          <>
            <div className={`game-table${told ? ` told is-${card.answer}` : ''}${done ? ' over' : ''}`} ref={table}>
              <svg className="patch" aria-hidden="true" focusable="false"><path className="half" /><path className="lit" /></svg>
              <Perch mood={mood} face="right" className="perch-game" hop={told ? `${round}-${i}${told.right ? '+' : '-'}` : ''} />
              <div className="slot">
                {[3, 2, 1].map((k) => <span key={k} className={`under u${k}${i + k >= cards.length ? ' none' : ''}`} aria-hidden="true" />)}
                {gone && <div className={`card leaving ${gone.answer === 'bait' ? 'sinks' : 'floats'}`} data-ui aria-hidden="true"><div className="side lit-side"><Found card={gone} /><Text card={gone} marks /></div></div>}
                {!done && (
                  <article className="card top" key={card.id} data-ui aria-label={`${tr(G.of)(i + 1, cards.length)}. ${tr(G.made)}: ${tr(card.title)}`}>
                    <div className="side" aria-hidden={!!told}><div className="card-pic"><Thumb card={card} /></div><Text card={card} /></div>
                    <span className="stamp stamp-bait" aria-hidden="true">{tr(G.bait)}</span><span className="stamp stamp-real" aria-hidden="true">{tr(G.real)}</span>
                    {told && <div className="side answer-side lit-side"><Found card={card} /><Text card={card} marks /></div>}
                  </article>
                )}
                {done && <p className="big-score" aria-hidden="true"><b>{got}</b>/{cards.length}</p>}
              </div>
              <ol className="tally" aria-label={tr(G.score5)}>
                {cards.map((c, k) => <li key={c.id} className={k < score.length ? (score[k] ? 'got' : 'missed') : k === i ? 'now' : ''}>{k < score.length && <span className="sr">{tr(score[k] ? G.got : G.missed)}</span>}</li>)}
              </ol>
            </div>
            <div className="game-turn" ref={turn}>
              {done ? (
                <div className="turn result" tabIndex={-1} key="done">
                  <h3>{tr(G.score)(got, cards.length)}</h3>
                  <p>{tr(G.after[line])}</p>
                  <div className="actions">
                    <a className="btn" href="#check">{tr(G.now)}</a>
                    <button type="button" className="link" onClick={() => start((round + 1) % ROUNDS.length)}>{tr(round + 1 < ROUNDS.length ? G.more : G.again)}</button>
                  </div>
                </div>
              ) : told ? (
                <div className="turn" key={`t${card.id}`}>
                  <h3>{verdict}</h3>
                  <p className="why">{reason}{card.answer === 'real' ? ` ${tr(NOT_SAFE)}` : ''}</p>
                  <button type="button" className="btn next" onClick={next}>{tr(i + 1 < cards.length ? G.next : G.finish)}</button>
                </div>
              ) : (
                <div className="turn" key="ask">
                  <div className="picks" role="group" aria-label={tr(G.h)}>
                    <button type="button" className="pick pick-bait" onClick={() => answer('bait', 'button')}><Arrow left />{tr(G.bait)}</button>
                    <button type="button" className="pick pick-real" onClick={() => answer('real', 'button')}>{tr(G.real)}<Arrow /></button>
                  </div>
                  <p className="keys small"><span className="keys-too">{tr(G.keys)} </span><button type="button" className="as-text" onClick={() => setAsked(true)}>{tr(G.list)}</button></p>
                </div>
              )}
            </div>
            <p className="sr" role="status">{told ? `${verdict} ${reason} ${card.answer === 'real' ? tr(NOT_SAFE) : ''}` : done ? tr(G.score)(got, cards.length) : ''}</p>
          </>
        )}
      </div>
    </section>
  );
}

const Arrow = ({ left }) => <svg className={`arrow${left ? ' left' : ''}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 12h15M13 5.500l6.500 6.500-6.500 6.500" /></svg>;

/** The same videos as a list with their answers, for whoever asks for less motion or prefers to read. */
function Answers({ cards, onPlay, onMore }) {
  const { lang, tr } = useLang();
  return (
    <div className="answers">
      <p className="lead">{tr(G.listTitle)}</p>
      <ol>
        {cards.map((c) => (
          <li key={c.id}>
            <Found card={c} />
            <div>
              <Text card={c} marks />
              <p className="why"><b>{tr(G[c.answer])}.</b> {reasonOf(c, KINDS.kinds, lang)}{c.answer === 'real' ? ` ${tr(NOT_SAFE)}` : ''}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="actions">
        <a className="btn" href="#check">{tr(G.now)}</a>
        <button type="button" className="link" onClick={onMore}>{tr(G.more)}</button>
        <button type="button" className="link" onClick={onPlay}>{tr(G.play)}</button>
      </div>
    </div>
  );
}
