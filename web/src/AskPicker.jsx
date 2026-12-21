// "What does it ask you to do?": the choices and their answer. For whatever Baitline cannot read (a TikTok video, a
// Discord message, a post that is only a picture), the person says what it asks. The list, the advice and how several
// asks combine are in src/asks.ts, the words around them in content.js (C.tryit.asks), the look in styles/asks.css: this
// file only draws them. Nothing is sent or stored.
//
//   const asks = useAsks();
//   <AskChoices asks={asks} onSee={...} />  and  <AskAnswer asks={asks} ref={...} />     side by side, in two places
//   <AskPicker asks={asks} />                                                            one under the other, in one box
//
// Each choice is a real checkbox as big as its tile, so Tab and Space, a thumb and a screen reader all work as usual.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ASKS, combine, toggle } from '../../src/asks.ts';
import { C } from './content.js';
import { useT } from './i18n.jsx';
import { useReducedMotion } from './ui.jsx';
import './styles/asks.css';

const W = C.tryit.asks;

// Drawn for this page on a 24 × 24 grid, one path each. The names are the asks' `icon` in src/asks.ts.
const PICTURES = {
  download: 'M12 3v12M7 10l5 5 5-5M4 20h16',
  lock: 'M5 10h14v10H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v2',
  'shield-off': 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9.5 9l5 5M14.5 9l-5 5',
  terminal: 'M3 5h18v14H3zM7 10l3 2.5L7 15M13 15h4',
  'phone-app': 'M7 3h10v18H7zM12 6.5v6M9.5 10l2.5 2.5 2.5-2.5M11 17h2',
  puzzle: 'M4 9h4.2a2.3 2.3 0 1 1 3.6 0H16v4.2a2.3 2.3 0 1 1 0 3.6V21H4z',
  gamepad: 'M7 7h10a5 5 0 0 1 5 5v2.5a3 3 0 0 1-5.6 1.5l-.9-1h-7l-.9 1A3 3 0 0 1 2 14.5V12a5 5 0 0 1 5-5zM8 9.5v3M6.5 11h3M15.5 10v.01M17.5 12v.01',
  key: 'M8 19a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM11 12l9-9M16 7l3 3',
  'qr-code': 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v2M14 20h2M20 20v.01',
  link: 'M10 14l4-4M12.5 6.5l1.6-1.6a3.9 3.9 0 0 1 5.5 5.5L18 12M11.5 17.5l-1.6 1.6a3.9 3.9 0 0 1-5.5-5.5L6 12',
  send: 'M21 3L3 10l7 4 4 7zM21 3L10 14',
  clipboard: 'M6 5h12v16H6zM9 3h6v4H9zM9.5 12h5M9.5 16h3',
  gift: 'M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7c-1.5-4-6-4.5-6-2 0 1.6 2.5 2 6 2zM12 7c1.5-4 6-4.5 6-2 0 1.6-2.5 2-6 2z',
  minus: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 12h7',
  'level-stop': 'M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3zM8 12h8',
  'level-careful': 'M12 3.5l9.5 17h-19zM12 10v4.5M12 17.4v.01',
  'level-none': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.4 9.6a2.6 2.6 0 1 1 3.8 2.3c-.9.5-1.2.9-1.2 1.8M12 16.8v.01',
};

function Picture({ name }) {
  return (
    <svg className="ask-picture" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true" focusable="false">
      <path d={PICTURES[name]} />
    </svg>
  );
}

/** What is chosen, whether it is already done, and what to say about it. One for the whole checker. */
export function useAsks() {
  const [chosen, setChosen] = useState(/** @type {import('../../src/asks.ts').AskId[]} */ ([]));
  const [done, setDone] = useState(false);
  const choose = useCallback((id) => setChosen((c) => toggle(c, id)), []);
  const clear = useCallback(() => setChosen([]), []);
  // "I already did it" is about what is chosen: with nothing chosen it starts again too.
  useEffect(() => {
    if (!chosen.length) setDone(false);
  }, [chosen]);
  const answer = useMemo(() => combine(chosen, done), [chosen, done]);
  return { chosen, choose, done, setDone, clear, answer };
}

/** A checkbox as big as its tile: the picture, the words and the box. */
function Tile({ picture, checked, onChange, children, ...rest }) {
  return (
    <label className={`ask${checked ? ' is-on' : ''}`} {...rest}>
      <input type="checkbox" checked={checked} onChange={onChange} />
      {picture ? <Picture name={picture} /> : null}
      <span className="ask-label">{children}</span>
      <span className="ask-box" aria-hidden="true" />
    </label>
  );
}

/**
 * The question and its choices. When something is chosen, a bar at the end of the list says the answer in two words and
 * leads to it (`onSee`); it stays at the bottom of the screen while the list is longer than a phone. `alone`: nothing
 * around the choices asks the question or shows the answer beside them, so the question is written over them and the bar
 * is there on a wide screen too.
 */
export function AskChoices({ asks, onSee, alone = false }) {
  const { tr } = useT();
  const hint = useId();
  const group = useRef(/** @type {HTMLFieldSetElement | null} */ (null));
  const { chosen, choose, clear, answer } = asks;
  // The button goes with the answer: the focus moves to the first choice, where one starts again.
  const startAgain = () => {
    clear();
    group.current?.querySelector('input')?.focus();
  };
  return (
    <div className="asks">
      <fieldset aria-describedby={hint} ref={group}>
        <legend className={alone ? 'try-label' : 'asks-unseen'}>{tr(W.legend)}</legend>
        <p className={alone ? 'asks-hint' : 'try-label'} id={hint}>{tr(W.hint)}</p>
        <p className="asks-hint">{tr(W.stays)}</p>
        <div className="asks-list">
          {ASKS.map((a) => (
            <Tile key={a.id} picture={a.icon} checked={chosen.includes(a.id)} onChange={() => choose(a.id)} data-ask={a.id}>
              {tr(a.label)}
            </Tile>
          ))}
        </div>
      </fieldset>
      {answer && (
        <button type="button" className={`ask-see${alone ? ' is-alone' : ''}`} onClick={onSee}>
          <span>{tr(answer.title)}</span>
          <span className="ask-see-go">{tr(W.see)}</span>
        </button>
      )}
      {answer && <button type="button" className="btn-ghost ask-clear" onClick={startAgain}>{tr(W.clear)}</button>}
    </div>
  );
}

/** The answer: the strongest level first, why, what to do instead, and "I already did it" with the way to /check. With
 *  nothing chosen it says how to start, or nothing at all if `quiet`. It can take the focus (`ref`). */
export function AskAnswer({ asks, quiet = false, ref }) {
  const { tr } = useT();
  const { answer, done, setDone } = asks;
  const now = answer?.already;
  return (
    <div className="ask-answer" ref={ref} tabIndex={-1} data-level={answer?.level}>
      <div aria-live="polite">
        {!answer && !quiet && (
          <>
            <p className="try-verdict">{tr(W.idle.title)}</p>
            <p className="try-message">{tr(W.idle.body)}</p>
          </>
        )}
        {answer && (
          <>
            <p className="try-verdict ask-verdict">
              <Picture name={`level-${answer.level}`} />
              {tr(answer.title)}
            </p>
            <p className="ask-lead">{tr(answer.lead)}</p>
            <h3>{tr(W.why)}</h3>
            {answer.level === 'none' ? (
              <p>{tr(answer.asks[0].why)}</p>
            ) : (
              <ul className="ask-whys">
                {answer.asks.map((a) => (
                  <li key={a.id} data-ask={a.id}>
                    <b>{tr(a.label)}</b>
                    <span>{tr(a.why)}</span>
                  </li>
                ))}
              </ul>
            )}
            <h3>{tr(answer.level === 'none' ? W.next : W.instead)}</h3>
            <Steps list={answer.advice} />
          </>
        )}
      </div>
      {answer && answer.level !== 'none' && (
        <div className="ask-already">
          <Tile checked={done} onChange={() => setDone(!done)}>{tr(W.already)}</Tile>
          <div aria-live="polite">
            {now && (
              <div className="ask-now">
                <h3>{tr(now.title)}</h3>
                <Steps list={now.moves} />
                <a className="btn" href={now.href}>{tr(now.button)}</a>
                {now.hint && <p className="ask-note">{tr(now.hint)}</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** One sentence as it is; several, in order. */
function Steps({ list }) {
  const { tr } = useT();
  if (list.length === 1) return <p className="ask-step">{tr(list[0])}</p>;
  return (
    <ol className="ask-steps">
      {list.map((t) => <li key={t.en}>{tr(t)}</li>)}
    </ol>
  );
}

/** Brings the answer into view and gives it the focus, for `onSee`. */
export function useSeeAnswer(target) {
  const reduce = useReducedMotion();
  return useCallback(() => {
    target.current?.focus({ preventScroll: true });
    target.current?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  }, [target, reduce]);
}

/** The choices with their answer under them, for one box. */
export function AskPicker({ asks }) {
  const answer = useRef(null);
  const see = useSeeAnswer(answer);
  return (
    <div className="ask-picker">
      <AskChoices asks={asks} onSee={see} alone />
      <AskAnswer asks={asks} ref={answer} quiet />
    </div>
  );
}
