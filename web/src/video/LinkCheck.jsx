// "A YouTube link" in the home page's checker (TryIt in sections.jsx): the form, the state of a check, and the answer,
// drawn in the same result card as a pasted description: the verdict, the signals, and the lines of the video the
// extension would quote, in the extension's own words. The link is read in the page (link.js); only the video's id
// goes to /api/video (client.js), and only when the person checks a link: pressing the button, pressing Enter or
// pasting one into the box.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../i18n.jsx';
import { C, SIGNAL_LABELS } from '../content.js';
import { extMsg } from '../ext-copy.js';
import { offersDownload, orderSignals, reasonKey } from '../../../extension/src/logic.ts';
import { MAX_INPUT, readLink } from './link.js';
import { MESSAGE, checkVideo } from './client.js';

const L = C.tryit.link;
/** The errors after which the description is the way forward: the link check cannot help right now. */
const TRY_TEXT = new Set(['daily', 'disabled', 'offline', 'generic']);

/**
 * A link check: { status: 'idle' } | { status: 'checking', id } | { status: 'done', id, answer } | { status: 'error',
 * error }. A new check replaces the one under way; the same video already being checked is not asked again.
 */
export function useLinkCheck({ check = checkVideo } = {}) {
  const [state, setState] = useState(/** @type {any} */ ({ status: 'idle' }));
  const pending = useRef(/** @type {{ id: string, stop: AbortController } | null} */ (null));
  useEffect(() => () => pending.current?.stop.abort(), []);
  const run = useCallback(
    async (/** @type {string} */ text) => {
      const r = readLink(text);
      if (r.kind === 'video' && pending.current?.id === r.id) return;
      pending.current?.stop.abort();
      pending.current = null;
      if (r.kind !== 'video') {
        setState({ status: 'error', error: r.kind });
        return;
      }
      const mine = { id: r.id, stop: new AbortController() };
      pending.current = mine;
      setState({ status: 'checking', id: r.id });
      const out = await check(r.id, { signal: mine.stop.signal });
      if (pending.current !== mine) return; // another check started meanwhile
      pending.current = null;
      setState(out.ok ? { status: 'done', id: r.id, answer: out } : { status: 'error', error: out.error });
    },
    [check],
  );
  return { state, run };
}

/** The form: the link, "Check", and what is sent. */
export function LinkForm({ value, onChange, onCheck, busy, inputRef }) {
  const { tr, lang } = useT();
  const pasted = useRef(false);
  return (
    <form
      className="try-link"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onCheck(value);
      }}
    >
      <label className="field">
        <span>{tr(L.field)}</span>
        <input
          ref={inputRef}
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={MAX_INPUT}
          placeholder={tr(L.placeholder)}
          aria-describedby="try-link-note"
          value={value}
          onPaste={() => (pasted.current = true)}
          onChange={(e) => {
            const v = e.target.value;
            onChange(v);
            // A link pasted into the box is checked at once: that is what the box is for.
            if (pasted.current) {
              pasted.current = false;
              if (readLink(v).kind === 'video') onCheck(v);
            }
          }}
        />
      </label>
      <button type="submit" className="btn try-link-go" aria-disabled={busy || undefined}>
        {tr(busy ? L.checking : L.check)}
      </button>
      <p className="try-link-note" id="try-link-note">
        {tr(L.note)} <a href={`/privacy.html#${lang}-video`}>{tr(L.privacy)}</a>
      </p>
    </form>
  );
}

/** The signal ids of an answer in census order, and the facts the optional explanation may send (never the text). */
export function useAnswerFacts(state) {
  return useMemo(() => {
    if (state.status !== 'done') return { ids: [], facts: null };
    const ids = orderSignals(state.answer.signals.map((s) => s.id));
    return { ids, facts: ids.length ? { context: 'video', signals: ids, offersDownload: offersDownload(ids) } : null };
  }, [state]);
}

/** What the result card says about a link check. */
export function LinkResult({ state, ids, onUseText }) {
  const { tr, lang } = useT();
  if (state.status === 'idle') {
    return (
      <>
        <p className="try-verdict">{tr(L.idle)}</p>
        <ol className="try-howto">
          {L.steps.map((s, i) => (
            <li key={i}>{tr(s)}</li>
          ))}
        </ol>
      </>
    );
  }
  if (state.status === 'checking') {
    return (
      <>
        <p className="try-verdict">{tr(L.checking)}</p>
        <p className="try-message">{tr(L.asking)}</p>
      </>
    );
  }
  if (state.status === 'error') {
    const key = MESSAGE[state.error] ?? 'generic';
    const m = L.errors[key];
    return (
      <>
        <p className="try-verdict">{tr(m.title)}</p>
        <p className="try-message">{tr(m.body)}</p>
        {TRY_TEXT.has(key) && (
          <button type="button" className="try-alt" onClick={onUseText}>
            {tr(L.useText)}
          </button>
        )}
      </>
    );
  }
  const { answer } = state;
  const quoted = answer.signals.filter((s) => s.quote);
  return (
    <>
      <p className="try-verdict">{tr(C.tryit.verdict[answer.verdict])}</p>
      <p className="try-count">{C.tryit.found[lang](ids.length)}</p>
      <p className="try-video">
        <span>{tr(L.video)}</span> {answer.title}
      </p>
      {ids.length ? (
        <ul className="try-signals">
          {ids.map((id) => (
            <li key={id} data-signal={id}>{tr(SIGNAL_LABELS[id])}</li>
          ))}
        </ul>
      ) : (
        <p className="try-none">{tr(L.none)}</p>
      )}
      {quoted.length > 0 && (
        <div className="try-quotes">
          <p>{extMsg(lang, 'bannerEvidence')}</p>
          <ul>
            {quoted.map((s) => (
              <li key={s.id} data-signal={s.id}>
                <span className="try-quote">{extMsg(lang, 'quote', s.quote)}</span>{' '}
                <span className="try-reason">
                  <span aria-hidden="true">→ </span>
                  {extMsg(lang, reasonKey(s.id, s.quote, ids))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
