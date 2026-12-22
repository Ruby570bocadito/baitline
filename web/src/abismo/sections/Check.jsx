// "Is it bait?": three ways to ask, and one place where the answer lights up.
//
//   text   a title, a description, a message or a command, read in this page and never sent (lib/read-text.js, with the
//          rules of the census and the extension, and the reader of commands)
//   link   a video on YouTube, or a post on X or Bluesky: only its id goes to /api/video or /api/post, and only when the
//          person checks it (../../video). A link nobody can read from outside says so and opens the third way right there
//   asks   "What does it ask you to do?" (src/asks.ts): said by hand, answered here, never sent
//
// Under an answer with signs, the optional "Explain it to me" (../../explain) gets the signs found, never the text.
import REPO from 'virtual:repo';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ASKS, combine, toggle } from '../../../../src/asks.ts';
import { reasonKey } from '../../../../extension/src/logic.ts';
import { TRYIT } from '../../content.js';
import { Explain } from '../../explain/Explain.jsx';
import { MAX_INPUT, onlyTarget, readTarget } from '../../video/link.js';
import { Breaks } from '../ui.jsx';
import { SITE, messageKey, needsAsks, useAnswerFacts, useLinkCheck, wayOut } from '../../video/useLinkCheck.js';
import { T } from '../copy.js';
import { useLang } from '../i18n.jsx';
import { calm } from '../lib/motion.js';
import { MAX_TEXT, readText } from '../lib/read-text.js';
import { AskIcon } from './AskIcon.jsx';
import { Light } from './Light.jsx';
import { Perch } from './Swimmer.jsx';

const K = T.check;
const L = TRYIT.link, P = TRYIT.post, Q = TRYIT.asks;
const MODES = ['text', 'link', 'asks'];
/** Reading waits until the person stops typing for this long, so a long paste is read once. */
const TYPING_PAUSE = 250;

/** Pieces of a text, some of them lit. */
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
      <textarea id={id} value={value} maxLength={MAX_TEXT} onChange={(e) => onChange(e.target.value)} onScroll={sync} onFocus={onFocus} placeholder={placeholder} spellCheck="false" autoComplete="off" rows={5} />
      {value && <button type="button" className="clear" onClick={() => { onChange(''); document.getElementById(id).focus(); }}>{clear}</button>}
    </div>
  );
}

/** The signs found, each with the words behind it and why they are one; `reason` is a message of the extension. */
function Signs({ list }) {
  const { lang } = useLang();
  const say = REPO.reasons[lang];
  return <ul className="signs">{list.map((s) => <li key={s.id} data-signal={s.id}>{s.quote && <q><Breaks text={s.quote} /></q>}<span>{say[s.reason]}</span></li>)}</ul>;
}
const title = (verdict) => (verdict === 'lure' ? K.lure : verdict === 'clean' ? K.clean : K.one);

function TextAnswer({ r }) {
  const { lang, tr } = useLang();
  const c = r.command;
  if (c && (c.known ? !r.ids.length : r.ids.includes('run_command'))) {
    const rest = r.signs.filter((s) => s.id !== 'run_command');
    return (
      <>
        <h3>{tr(c.known ? K.known : K.command)}</h3>
        <p>{tr(c.known ? K.knownText : K.commandText)}</p>
        <div className="signs"><q><Breaks text={c.quote} /></q><ul className="steps">{c.steps.map((s) => <li key={s.en}>{tr(s)}</li>)}</ul></div>
        {rest.length > 0 && <Signs list={rest} />}
        <p><b>{tr(c.known ? K.knownEnd : K.commandEnd)}</b></p>
      </>
    );
  }
  return (
    <>
      <h3>{tr(title(r.verdict))}</h3>
      {r.verdict !== 'suspicious' && <p className="count">{r.ids.length ? TRYIT.found[lang](r.ids.length, r.verdict) : tr(K.cleanText)}</p>}
      {r.verdict === 'suspicious' && <p>{tr(K.oneText)}</p>}
      {r.signs.length > 0 && <Signs list={r.signs} />}
    </>
  );
}

function LinkAnswer({ state, ids, onText, onAsks }) {
  const { lang, tr } = useLang();
  /** A text of the site; one that names a site is a function of its name. */
  const say = (v) => { const t = tr(v); return typeof t === 'function' ? t(state.site) : t; };
  if (state.status === 'idle') return <><h3>{tr(L.idle)}</h3><ol className="howto">{L.steps.map((s) => <li key={s.en}>{tr(s)}</li>)}</ol></>;
  if (state.status === 'checking') return <><h3>{tr(L.checking)}</h3><p>{say(state.of === 'post' ? P.asking : L.asking)}</p></>;
  if (state.status === 'error') {
    const m = (state.of === 'post' ? P : L).errors[messageKey(state)];
    const out = wayOut(state);
    return (
      <>
        <h3>{say(m.title)}</h3>
        <p className="message">{say(m.body)}</p>
        {out && <button type="button" className="btn way-out" onClick={out === 'text' ? onText : onAsks}>{tr(out === 'text' ? L.useText : P.useAsks)}</button>}
      </>
    );
  }
  const { answer } = state;
  const post = state.of === 'post';
  const signs = ids.map((id) => { const { quote } = answer.signals.find((s) => s.id === id); return { id, quote, reason: quote ? reasonKey(id, quote, ids) : `signal_${id}` }; });
  return (
    <>
      <h3>{tr(title(answer.verdict))}</h3>
      <p className="about"><b>{tr(post ? P.label : L.video)}</b> {post ? answer.excerpt : answer.title}</p>
      {ids.length > 0 ? <><p className="count">{TRYIT.found[lang](ids.length, answer.verdict)}</p><Signs list={signs} /></> : <p className="none">{tr(post ? P.none : L.none)}</p>}
      {state.site === SITE.x && answer.verdict !== 'lure' && <p className="none">{tr(P.xLinks)}</p>}
      {ids.length === 0 && <button type="button" className="btn way-out" onClick={onAsks}>{tr(P.useAsks)}</button>}
    </>
  );
}

function AsksAnswer({ a, did, setDid }) {
  const { tr } = useLang();
  if (!a) return <><h3>{tr(Q.idle.title)}</h3><p>{tr(Q.idle.body)}</p></>;
  return (
    <>
      <h3>{tr(a.title)}</h3>
      <p>{tr(a.lead)}</p>
      <ul className="whys">{a.asks.map((x) => <li key={x.id} data-ask={x.id}><AskIcon name={x.icon} /><span>{tr(x.why)}</span></li>)}</ul>
      <h4>{tr(a.level === 'none' ? Q.next : Q.instead)}</h4>
      <ul className="advice">{a.advice.map((t) => <li key={t.en}>{tr(t)}</li>)}</ul>
      {a.level !== 'none' && (
        <div className="did">
          <button type="button" className="did-btn" aria-expanded={did} onClick={() => setDid(!did)}>{tr(Q.already)}</button>
          {did && a.already && (
            <div className="did-what">
              <h4>{tr(a.already.title)}</h4>
              <ol>{a.already.moves.map((m) => <li key={m.en}>{tr(m)}</li>)}</ol>
              <a className="btn dark" href={a.already.href}>{tr(a.already.button)}</a>
              {a.already.hint && <p className="small">{tr(a.already.hint)}</p>}
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** The fourteen things a post can ask for, each a real checkbox as big as its tile, and on a small screen a bar that says
 *  the answer at the foot of the list and leads to it. */
function Asks({ chosen, setChosen, answer, onSee, hint }) {
  const { tr } = useLang();
  const id = useId(), group = useRef(null);
  return (
    <>
      <fieldset aria-describedby={id} ref={group}>
        <legend>{tr(Q.legend)}</legend>
        <p className="hint" id={id}>{hint ?? `${tr(Q.hint)}. ${tr(Q.stays)}`}</p>
        <div className="asks">
          {ASKS.map((a) => (
            <label key={a.id} className={`ask${chosen.includes(a.id) ? ' on' : ''}`} data-ask={a.id}>
              <input type="checkbox" checked={chosen.includes(a.id)} onChange={() => setChosen(toggle(chosen, a.id))} />
              <AskIcon name={a.icon} /><span>{tr(a.label)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {answer && <button type="button" className="see" onClick={onSee}><b>{tr(answer.title)}</b><span>{tr(Q.see)}</span></button>}
      {answer && <button type="button" className="link again" onClick={() => { setChosen([]); group.current.querySelector('input').focus(); }}>{tr(Q.clear)}</button>}
    </>
  );
}

function Bench() {
  const { lang, tr } = useLang();
  const id = useId();
  const [mode, setMode] = useState('text');
  // It starts with a made-up sample already read, so the first visit shows what it does; the light opens on the answer when
  // it is well in view. A sample follows the page's language while nobody has changed it.
  const [sample, setSample] = useState(K.samples[0].id);
  const [text, setText] = useState(() => tr(K.samples[0].text));
  const [typed, setTyped] = useState(null); // a text still being typed: it is read when the person stops
  const [lit, setLit] = useState(calm);
  const [link, setLink] = useState('');
  const { state, run } = useLinkCheck();
  const { ids, facts } = useAnswerFacts(state);
  const [chosen, choose] = useState([]);
  const [did, setDid] = useState(false);
  const setChosen = useCallback((list) => { choose(list); if (!list.length) setDid(false); }, []);
  const tabs = useRef([]), bench = useRef(null), answerBox = useRef(null), linkBox = useRef(null), pasted = useRef(false);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setLit(true); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(bench.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => { if (sample) { setText(tr(K.samples.find((s) => s.id === sample).text)); setTyped(null); } }, [lang, sample, tr]);
  useEffect(() => {
    if (typed === null) return undefined;
    const t = setTimeout(() => { setText(typed); setTyped(null); }, TYPING_PAUSE);
    return () => clearTimeout(t);
  }, [typed]);

  const shown = typed ?? text;
  const read = useMemo(() => readText(text), [text]);
  // A link pasted where a text goes: offered as a link check, and nothing is sent until it is pressed.
  const found = useMemo(() => (sample ? null : onlyTarget(text)), [sample, text]);
  const asks = useMemo(() => combine(chosen, did), [chosen, did]);
  // A link nobody can read: the choices open under the message.
  const askHere = mode === 'link' && needsAsks(state);

  const see = useCallback(() => {
    answerBox.current?.focus({ preventScroll: true });
    answerBox.current?.closest('.light-side').scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
  }, []);
  const check = (value) => {
    // On a touch screen the keyboard closes, so the answer below the form can be seen.
    if (matchMedia('(pointer: coarse)').matches) linkBox.current?.blur();
    setChosen([]); // another link, other asks
    run(value);
  };
  const go = (m, focus) => {
    setMode(m);
    if (focus) requestAnimationFrame(() => (focus === 'tab' ? tabs.current[MODES.indexOf(m)] : document.getElementById(`${id}${focus}`))?.focus({ preventScroll: focus === 'tab' }));
  };
  const toText = () => { setSample(''); setText(''); setTyped(null); go('text', 'x'); };
  const checkFound = () => { const v = text.trim(); setLink(v); go('link', 'tab'); run(v); };

  // An answer that lands below the screen (on a phone it is under the form) is brought into view.
  useEffect(() => {
    const el = answerBox.current?.closest('.light-side');
    if (mode !== 'link' || state.status === 'idle' || askHere || !el) return;
    if (el.getBoundingClientRect().top > innerHeight - 96) el.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
  }, [mode, state.status, askHere]);

  let level = 'idle', answer, explain = null;
  if (mode === 'asks' || askHere) {
    level = asks?.level ?? 'idle';
    answer = <AsksAnswer a={asks} did={did} setDid={setDid} />;
  } else if (mode === 'link') {
    level = state.status === 'done' ? { lure: 'stop', suspicious: 'careful', clean: 'none' }[state.answer.verdict] : state.status === 'error' ? 'careful' : 'idle';
    answer = <LinkAnswer state={state} ids={ids} onText={toText} onAsks={() => go('asks', 'tab')} />;
    explain = facts;
  } else if (found) {
    level = 'careful';
    answer = <><h3>{tr(L.found.title)}</h3><p>{tr(L.found.body)}</p><button type="button" className="btn found-go" onClick={checkFound}>{tr(L.found.button)}</button></>;
  } else if (read) {
    level = { lure: 'stop', suspicious: 'careful', clean: read.command ? 'careful' : 'none' }[read.verdict];
    answer = <TextAnswer r={read} />;
    explain = read.facts;
  } else answer = <><h3>{tr(K.idle)}</h3><p>{tr(K.idleText)}</p></>;
  const mood = { idle: 'focus', stop: 'alarmed', careful: 'doubt', none: 'curious' }[level];
  const errors = askHere && P.errors[messageKey(state)];
  const say = (v) => { const t = tr(v); return typeof t === 'function' ? t(state.site) : t; };
  const turn = `${mode}${level}${mode === 'text' ? sample ?? '' : state.status}`;

  const onTabs = (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    go(MODES[(MODES.indexOf(mode) + d + MODES.length) % MODES.length], 'tab');
  };

  return (
    <div className="bench-check" ref={bench} data-rise>
      <div className="ask-side">
        <div className="tabs" role="tablist" aria-label={tr(K.tabs.label)} onKeyDown={onTabs}>
          {MODES.map((m, i) => (
            <button key={m} ref={(n) => { tabs.current[i] = n; }} type="button" role="tab" id={`${id}t${m}`} data-mode={m} aria-controls={`${id}p`} aria-selected={mode === m} tabIndex={mode === m ? 0 : -1} onClick={() => go(m, m === 'link' ? 'l' : null)}>{tr(K.tabs[m])}</button>
          ))}
        </div>
        <div className="panel" role="tabpanel" id={`${id}p`} aria-labelledby={`${id}t${mode}`}>
          {mode === 'text' && (
            <>
              <label htmlFor={`${id}x`}>{tr(K.text.field)}</label>
              <LitBox id={`${id}x`} value={shown} marks={typed === null ? read?.marks ?? [] : []} onChange={(v) => { setSample(''); if (v) setTyped(v); else { setText(''); setTyped(null); } }} onFocus={(e) => { if (sample) e.target.select(); }} placeholder={tr(K.text.place)} clear={tr(K.text.clear)} />
              <p className="samples">
                <span>{tr(K.text.try)}</span>
                {K.samples.map((s) => <button key={s.id} type="button" className="link" aria-pressed={sample === s.id} onClick={() => setSample(s.id)}>{tr(s.name)}</button>)}
              </p>
            </>
          )}
          {mode === 'link' && (
            <form onSubmit={(e) => { e.preventDefault(); check(link); }} noValidate>
              <label htmlFor={`${id}l`}>{tr(L.field)}</label>
              <div className="link-row">
                <input
                  id={`${id}l`} ref={linkBox} className="field" type="text" inputMode="url" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go" maxLength={MAX_INPUT}
                  placeholder={L.placeholder} aria-describedby={`${id}h`} value={link}
                  onPaste={() => { pasted.current = true; }}
                  onChange={(e) => {
                    const v = e.target.value;
                    setLink(v);
                    // A link pasted into the box is checked at once: that is what the box is for.
                    if (pasted.current) { pasted.current = false; if (!['empty', 'not-link'].includes(readTarget(v).kind)) check(v); }
                  }}
                />
                <button className="btn check-go" type="submit" aria-disabled={state.status === 'checking' || undefined}>{tr(state.status === 'checking' ? L.checking : L.check)}</button>
              </div>
              <p id={`${id}h`} className="hint">{tr(K.link.hint)}</p>
              <details className="sent">
                <summary>{tr(L.sent)}</summary>
                <p>{tr(L.note)} <a href={`/privacy.html#${lang}-video`}>{tr(L.privacy)}</a>, <a href={`/privacy.html#${lang}-post`}>{tr(L.privacyPost)}</a>.</p>
              </details>
            </form>
          )}
          {askHere && <div className="cannot" role="status"><h3>{say(errors.title)}</h3><p className="message">{say(errors.body)}</p></div>}
          {(mode === 'asks' || askHere) && <Asks chosen={chosen} setChosen={setChosen} answer={asks} onSee={see} />}
        </div>
      </div>
      <div className={`light-side ${level}${mode === 'asks' || askHere ? ' beside-asks' : ''}`}>
        <Light open={lit && level !== 'idle'} turn={turn} />
        <Perch mood={mood} face="right" className="perch-check" />
        <div className="answer" ref={answerBox} tabIndex={-1} data-level={level}>
          <div className="says" aria-live="polite" key={turn}>{answer}</div>
          {/* Outside the live region: the explanation has its own status line and takes the focus when it arrives. */}
          {__EXPLAIN__ && explain && <details className="explain-more"><summary>{tr(K.explain)}</summary><Explain key={mode} lang={lang} facts={explain} /></details>}
        </div>
      </div>
    </div>
  );
}

export function CheckSection() {
  const { tr } = useLang();
  return (
    <section className="section check" id="check" aria-labelledby="check-h">
      <div className="wrap">
        <div className="check-top">
          <h2 id="check-h" data-rise>{tr(K.h)}</h2>
          <p className="lead" data-rise style={{ '--i': 1 }}>{tr(K.lead)}</p>
        </div>
        <Bench />
      </div>
    </section>
  );
}
