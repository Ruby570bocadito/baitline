// "Link" in the home page's checker (TryIt in sections.jsx): the form, the state of a check, and the answer, drawn in the
// same result card as a pasted description: the verdict, the signals, and the lines of the video or post the extension
// would quote, in the extension's own words. The link is read in the page (link.js); only the id of a YouTube video goes
// to /api/video, or of a post on X or Bluesky to /api/post (client.js), and only when the person checks a link: pressing
// the button, pressing Enter or pasting one into the box. A link nobody can read from outside (TikTok, Discord, any other
// page) sends nothing: the card says so, and TryIt opens "What does it ask you to do?" right under it (needsAsks).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../i18n.jsx';
import { C, SIGNAL_LABELS } from '../content.js';
import { extMsg } from '../ext-copy.js';
import { offersDownload, orderSignals, reasonKey } from '../../../extension/src/logic.ts';
import { MAX_INPUT, readTarget } from './link.js';
import { MESSAGE, POST_MESSAGE, checkPost, checkVideo } from './client.js';

const L = C.tryit.link;
const P = C.tryit.post;
const SITE = { x: 'X', bluesky: 'Bluesky' };
/** The errors of a video after which its description is the way forward: the link check cannot help right now. */
const TRY_TEXT = new Set(['notLink', 'daily', 'disabled', 'offline', 'generic']);
/** The errors after which the person can still say what it asks: every one but "that is not a post" and "wait a moment". */
const TRY_ASKS = new Set(['closed', 'chat', 'unknownLink', 'notFound', 'noText', 'daily', 'disabled', 'offline', 'generic']);

/** What a target that cannot be checked says: a video's messages, or a post's (with the site's name). */
const whyNot = (/** @type {import('./link.js').Target} */ t) => {
  if (t.kind === 'closed') return { of: 'post', error: t.chat ? 'chat' : 'closed', site: t.name };
  if (t.kind === 'not-post') return { of: 'post', error: 'not-post', site: t.name };
  return { of: t.kind === 'unknown-link' ? 'post' : 'video', error: t.kind };
};

/**
 * A link check: { status: 'idle' } | { status: 'checking', of, site } | { status: 'done', of, site, answer } | { status:
 * 'error', of, site, error }; `of` is 'video' or 'post', `site` the name of a post's site. A new check replaces the one
 * under way; the same video or post already being checked is not asked again.
 */
export function useLinkCheck({ video = checkVideo, post = checkPost } = {}) {
  const [state, setState] = useState(/** @type {any} */ ({ status: 'idle' }));
  const pending = useRef(/** @type {{ key: string, stop: AbortController } | null} */ (null));
  useEffect(() => () => pending.current?.stop.abort(), []);
  const run = useCallback(
    async (/** @type {string} */ text) => {
      const t = readTarget(text);
      const asked = t.kind === 'video' || t.kind === 'post';
      const key = JSON.stringify(t);
      if (asked && pending.current?.key === key) return;
      pending.current?.stop.abort();
      pending.current = null;
      if (!asked) {
        setState({ status: 'error', ...whyNot(t) });
        return;
      }
      const mine = { key, stop: new AbortController() };
      pending.current = mine;
      const about = t.kind === 'post' ? { of: 'post', site: SITE[t.post.platform] } : { of: 'video' };
      setState({ status: 'checking', ...about });
      const options = { signal: mine.stop.signal };
      const out = t.kind === 'post' ? await post(t.post, options) : await video(t.id, options);
      if (pending.current !== mine) return; // another check started meanwhile
      pending.current = null;
      setState(out.ok ? { status: 'done', ...about, answer: out } : { status: 'error', ...about, error: out.error });
    },
    [video, post],
  );
  return { state, run };
}

/** The key of an error's message, in C.tryit.link.errors or C.tryit.post.errors. */
const messageKey = (state) => (state.of === 'post' ? POST_MESSAGE : MESSAGE)[state.error] ?? 'generic';
/** Whether the way forward is to say what it asks: the picker opens under the message. */
export const needsAsks = (state) => state.status === 'error' && state.of === 'post' && TRY_ASKS.has(messageKey(state));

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
              if (!['empty', 'not-link'].includes(readTarget(v).kind)) onCheck(v);
            }
          }}
        />
      </label>
      <button type="submit" className="btn try-link-go" aria-disabled={busy || undefined}>
        {tr(busy ? L.checking : L.check)}
      </button>
      <p className="try-link-note" id="try-link-note">
        {tr(L.note)} <a href={`/privacy.html#${lang}-video`}>{tr(L.privacy)}</a>, <a href={`/privacy.html#${lang}-post`}>{tr(L.privacyPost)}</a>.
      </p>
    </form>
  );
}

/** The signal ids of an answer in census order, and the facts the optional explanation may send (never the text). Only
 *  for a video: the explanation speaks of "the video" (api/explain.js knows no posts yet). */
export function useAnswerFacts(state) {
  return useMemo(() => {
    if (state.status !== 'done') return { ids: [], facts: null };
    const ids = orderSignals(state.answer.signals.map((s) => s.id));
    return { ids, facts: ids.length && state.of === 'video' ? { context: 'video', signals: ids, offersDownload: offersDownload(ids) } : null };
  }, [state]);
}

/** What the result card says about a link check. */
export function LinkResult({ state, ids, onUseText, onUseAsks }) {
  const { tr, lang } = useT();
  /** A text of the page; one that names the site is a function of its name. */
  const say = (v) => {
    const t = tr(v);
    return typeof t === 'function' ? t(state.site) : t;
  };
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
        <p className="try-message">{say(state.of === 'post' ? P.asking : L.asking)}</p>
      </>
    );
  }
  if (state.status === 'error') {
    const key = messageKey(state);
    const m = (state.of === 'post' ? P : L).errors[key];
    return (
      <>
        <p className="try-verdict">{say(m.title)}</p>
        <p className="try-message">{say(m.body)}</p>
        {state.of === 'video' && TRY_TEXT.has(key) && (
          <button type="button" className="try-alt" onClick={onUseText}>
            {tr(L.useText)}
          </button>
        )}
        {state.of === 'video' && key === 'notFound' && (
          <button type="button" className="try-alt" onClick={onUseAsks}>
            {tr(P.useAsks)}
          </button>
        )}
      </>
    );
  }
  const { answer } = state;
  const post = state.of === 'post';
  const quoted = answer.signals.filter((s) => s.quote);
  return (
    <>
      <p className="try-verdict">{tr(C.tryit.verdict[answer.verdict])}</p>
      <p className="try-count">{C.tryit.found[lang](ids.length, answer.verdict)}</p>
      <p className="try-video">
        <span>{tr(post ? P.label : L.video)}</span> {post ? answer.excerpt : answer.title}
      </p>
      {ids.length ? (
        <ul className="try-signals">
          {ids.map((id) => (
            <li key={id} data-signal={id}>{tr(SIGNAL_LABELS[id])}</li>
          ))}
        </ul>
      ) : (
        <p className="try-none">{tr(post ? P.none : L.none)}</p>
      )}
      {quoted.length > 0 && (
        <div className="try-quotes">
          <p>{post ? tr(P.evidence) : extMsg(lang, 'bannerEvidence')}</p>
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
      {state.site === SITE.x && answer.verdict !== 'lure' && <p className="try-none">{tr(P.xLinks)}</p>}
      {ids.length === 0 && (
        <button type="button" className="try-alt" onClick={onUseAsks}>
          {tr(P.useAsks)}
        </button>
      )}
    </>
  );
}
