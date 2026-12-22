// Is it bait? Three ways to ask, one place where the answer lights up. The text is checked for real (lib/read-text.js,
// with the repo's signals); "What does it ask you to do?" is the repo's src/asks.ts as it is; the link answers with a
// labelled example, because this preview has no server to look a link up.
import REPO from 'virtual:repo';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ASKS, combine, toggle } from '@baitline/src/asks.ts';
import { SITE, T } from '../copy.js';
import { useLang } from '../i18n.jsx';
import { readText } from '../lib/read-text.js';
import { beam } from '../lib/light.js';
import { calm, every, spring, useRises } from '../lib/motion.js';
import { AskIcon } from './AskIcon.jsx';
import { Perch } from './Swimmer.jsx';

const K = T.check;
const Q = REPO.texts.asks; // the repo's own words round the ask picker
const MODES = ['text', 'link', 'asks'];

/** Pieces of a text, some of them marked. */
function pieces(text, marks) {
  const out = [];
  let at = 0;
  for (const m of marks) {
    if (m.start > at) out.push([text.slice(at, m.start), false]);
    out.push([text.slice(m.start, m.end), true]);
    at = m.end;
  }
  out.push([text.slice(at), false]);
  return out;
}

/** A text box whose bait words light up in place: the words are drawn by a twin behind a box with see-through letters. */
function LitBox({ id, value, marks, onChange, onFocus, placeholder, clear }) {
  const twin = useRef(null);
  const sync = (e) => { twin.current.scrollTop = e.target.scrollTop; };
  return (
    <div className="litbox">
      <div className="twin" ref={twin} aria-hidden="true">{pieces(value, marks).map(([t, on], i) => (on ? <mark key={i}>{t}</mark> : <span key={i}>{t}</span>))}{'\n'}</div>
      <textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} onScroll={sync} onFocus={onFocus} placeholder={placeholder} spellCheck="false" autoComplete="off" rows={7} />
      {value && <button type="button" className="clear" onClick={() => { onChange(''); document.getElementById(id).focus(); }}>{clear}</button>}
    </div>
  );
}

/** The torch again: a disc of light just large enough for the answer, and the cone that reaches it from the small fish.
 *  It is small while there is nothing to read, and dips for a moment when the answer changes. */
function Light({ open, turn }) {
  const ref = useRef(null);
  const s = useRef({ r: { x: 0, v: 0 }, x: { x: 0, v: 0 }, y: { x: 0, v: 0 }, set: false });
  useEffect(() => {
    const svg = ref.current, side = svg.parentElement, st = s.current;
    const [half, lit] = svg.querySelectorAll('path');
    let stop = null;
    const goal = () => {
      const b = side.getBoundingClientRect(), a = side.querySelector('.answer').getBoundingClientRect(), f = side.querySelector('.perch-check').getBoundingClientRect();
      const c = { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 };
      return { c, r: open ? Math.hypot(a.width, a.height) / 2 + 14 : Math.hypot(a.width, a.height) / 2 - 6, l: { x: f.left - b.left + f.width * 0.8, y: f.top - b.top + f.height * 0.2 } };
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

function TextAnswer({ r }) {
  const { lang, tr } = useLang();
  if (r.command) {
    return (
      <>
        <h3>{tr(K.command)}</h3>
        <p>{tr(K.commandText)}</p>
        <ul className="signs">{r.command.pieces.map((p) => <li key={p.id}><q>{p.code}</q><span>{tr(p.say)}</span></li>)}</ul>
        <p><b>{tr(K.commandEnd)}</b></p>
      </>
    );
  }
  const none = r.verdict === 'clean';
  const say = REPO.reasons[lang];
  return (
    <>
      <h3>{tr(r.verdict === 'lure' ? K.lure : none ? K.clean : K.one)}</h3>
      <p>{tr(r.verdict === 'lure' ? K.lureText : none ? K.cleanText : K.oneText)}</p>
      {!none && (
        <ul className="signs">
          {r.signs.map((s) => (s.quote ? <li key={s.id}><q>{s.quote}</q><span>{say[`reason_${s.id}`]}</span></li> : <li key={s.id}><span>{say[`signal_${s.id}`]}</span></li>))}
        </ul>
      )}
    </>
  );
}

function AsksAnswer({ a, did, setDid }) {
  const { tr } = useLang();
  return (
    <>
      <h3>{tr(a.title)}</h3>
      <p>{tr(a.lead)}</p>
      <ul className="whys">{a.asks.map((x) => <li key={x.id}><AskIcon name={x.icon} /><span>{tr(x.why)}</span></li>)}</ul>
      <h4>{tr(a.level === 'none' ? Q.next : Q.instead)}</h4>
      <ul className="advice">{a.advice.map((t) => <li key={t.en}>{tr(t)}</li>)}</ul>
      {a.level !== 'none' && (
        <div className={`did${did ? ' open' : ''}`}>
          <button type="button" className="did-btn" aria-expanded={did} onClick={() => setDid(!did)}>{tr(Q.already)}</button>
          {did && a.already && (
            <div className="did-what">
              <h4>{tr(a.already.title)}</h4>
              <ol>{a.already.moves.map((m) => <li key={m.en}>{tr(m)}</li>)}</ol>
              <a className="btn dark" href={`${SITE}${a.already.href}`}>{tr(a.already.button)}</a>
              {a.already.hint && <p className="small">{tr(a.already.hint)}</p>}
            </div>
          )}
        </div>
      )}
    </>
  );
}

export default function Check() {
  const { lang, tr } = useLang();
  const id = useId();
  const [mode, setMode] = useState('text');
  const [text, setText] = useState('');
  const [sample, setSample] = useState(null);
  const [link, setLink] = useState('');
  const [sent, setSent] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [did, setDid] = useState(false);
  const tabs = useRef([]);
  const bench = useRef(null);
  useRises('check');

  // The first visit shows the tool working: once it is well in view, the first made-up sample is read and the light opens.
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSample((s) => s ?? K.samples[0].id); io.disconnect(); } }, { threshold: 0.45 });
    io.observe(bench.current);
    return () => io.disconnect();
  }, []);

  // A sample follows the page's language while nobody has changed it.
  useEffect(() => { if (sample) setText(tr(K.samples.find((s) => s.id === sample).text)); }, [lang, sample, tr]);

  const read = useMemo(() => readText(text), [text]);
  const asks = useMemo(() => combine(chosen, did), [chosen, did]);
  const example = useMemo(() => readText(tr(K.samples[0].text)), [tr]);

  const checkLink = (e) => {
    e.preventDefault();
    const v = link.trim();
    let host = '';
    try { host = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`).hostname.replace(/^(www|m|music)\./, ''); } catch { /* not an address */ }
    setSent(!v || !host.includes('.') ? 'empty' : /^(youtube\.com|youtu\.be|x\.com|twitter\.com|bsky\.app)$/.test(host) ? 'ok' : 'other');
  };

  let level = 'idle';
  let answer = null;
  if (mode === 'text' && read) {
    level = read.command || read.verdict === 'lure' ? 'stop' : read.verdict === 'clean' ? 'none' : 'careful';
    answer = <TextAnswer r={read} />;
  } else if (mode === 'asks' && asks) {
    level = asks.level;
    answer = <AsksAnswer a={asks} did={did} setDid={setDid} />;
  } else if (mode === 'link' && sent === 'ok') {
    level = 'stop';
    answer = <><p className="example"><b>{tr(K.link.example)}.</b> {tr(K.link.exampleText)}</p><TextAnswer r={example} /></>;
  } else if (mode === 'link' && sent) {
    level = 'careful';
    answer = <><h3>{tr(K.careful)}</h3><p>{tr(sent === 'empty' ? K.link.empty : K.link.other)}</p></>;
  }
  const mood = { idle: 'focus', stop: 'alarmed', careful: 'doubt', none: 'curious' }[level];

  const onTabs = (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const n = (MODES.indexOf(mode) + d + MODES.length) % MODES.length;
    setMode(MODES[n]);
    tabs.current[n].focus();
  };

  return (
    <div className="bench-check" ref={bench} data-rise>
      <div className="ask-side">
        <div className="tabs" role="tablist" aria-label={tr(K.tabs.label)} onKeyDown={onTabs}>
          {MODES.map((m, i) => (
            <button key={m} ref={(n) => { tabs.current[i] = n; }} type="button" role="tab" id={`${id}t${m}`} aria-controls={`${id}p`} aria-selected={mode === m} tabIndex={mode === m ? 0 : -1} onClick={() => setMode(m)}>{tr(K.tabs[m])}</button>
          ))}
        </div>
        <div className="panel" role="tabpanel" id={`${id}p`} aria-labelledby={`${id}t${mode}`}>
          {mode === 'text' && (
            <>
              <label htmlFor={`${id}x`}>{tr(K.text.field)}</label>
              <LitBox id={`${id}x`} value={text} marks={read?.marks ?? []} onChange={(v) => { setSample(null); setText(v); }} onFocus={(e) => { if (sample) e.target.select(); }} placeholder={tr(K.text.place)} clear={tr(K.text.clear)} />
              <p className="samples">
                <span>{tr(K.text.try)}</span>
                {K.samples.map((s) => <button key={s.id} type="button" className="link" aria-pressed={sample === s.id} onClick={() => setSample(s.id)}>{tr(s.name)}</button>)}
              </p>
            </>
          )}
          {mode === 'link' && (
            <form onSubmit={checkLink} noValidate>
              <label htmlFor={`${id}l`}>{tr(K.link.field)}</label>
              <input id={`${id}l`} className="field" type="url" inputMode="url" value={link} onChange={(e) => { setLink(e.target.value); setSent(null); }} placeholder="https://youtu.be/…" aria-describedby={`${id}h`} autoComplete="off" />
              <p id={`${id}h`} className="hint">{tr(K.link.hint)}</p>
              <button className="btn" type="submit">{tr(K.link.go)}</button>
            </form>
          )}
          {mode === 'asks' && (
            <fieldset>
              <legend>{tr(Q.legend)}</legend>
              <p className="hint">{tr(Q.hint)}. {tr(Q.stays)}</p>
              <div className="asks">
                {ASKS.map((a) => (
                  <label key={a.id} className="ask">
                    <input type="checkbox" checked={chosen.includes(a.id)} onChange={() => { setChosen(toggle(chosen, a.id)); setDid(false); }} />
                    <AskIcon name={a.icon} /><span>{tr(a.label)}</span>
                  </label>
                ))}
              </div>
              {chosen.length > 0 && <button type="button" className="link again" onClick={() => { setChosen([]); setDid(false); }}>{tr(Q.clear)}</button>}
            </fieldset>
          )}
        </div>
      </div>
      <div className={`light-side ${level}`} aria-live="polite">
        <Light open={level !== 'idle'} turn={`${mode}${level}${sample ?? ''}`} />
        <Perch mood={mood} face="right" className="perch-check" />
        <div className="answer" key={`${mode}${level}${mode === 'text' ? sample : ''}`}>
          {answer ?? <><h3>{tr(mode === 'asks' ? Q.idle.title : K.idle)}</h3><p>{tr(mode === 'asks' ? Q.idle.body : K.idleText)}</p></>}
        </div>
      </div>
    </div>
  );
}
