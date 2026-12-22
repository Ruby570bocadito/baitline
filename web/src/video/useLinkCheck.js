// "A link" in the home page's checker (web/src/abismo/sections/Check.jsx): the state of a check, and which of the site's
// messages (C.tryit.link and C.tryit.post in content.js) it shows. The link is read in the page (link.js); only the id of a
// YouTube video goes to /api/video, or of a post on X or Bluesky to /api/post (client.js), and only when the person checks a
// link. A link nobody can read from outside (TikTok, Discord, any other page) sends nothing: the page says so and asks
// "What does it ask you to do?" instead (needsAsks). No drawing here.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { offersDownload, orderSignals } from '../../../extension/src/logic.ts';
import { readTarget } from './link.js';
import { MESSAGE, POST_MESSAGE, checkPost, checkVideo } from './client.js';

/** The names of the sites whose posts Baitline reads. */
export const SITE = { x: 'X', bluesky: 'Bluesky' };
/** The errors of a video after which its text is the way forward: the link check cannot help right now. */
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
export const messageKey = (state) => (state.of === 'post' ? POST_MESSAGE : MESSAGE)[state.error] ?? 'generic';
/** Whether the way forward is to say what it asks: the choices open under the message. */
export const needsAsks = (state) => state.status === 'error' && state.of === 'post' && TRY_ASKS.has(messageKey(state));
/** What else a video's error offers: its text to paste, or the same choices. */
export const wayOut = (state) => {
  if (state.status !== 'error' || state.of !== 'video') return null;
  const key = messageKey(state);
  return TRY_TEXT.has(key) ? 'text' : key === 'notFound' ? 'asks' : null;
};

/** The signal ids of an answer in census order, and the facts the optional explanation may send (never the text). Only
 *  for a video: the explanation speaks of "the video" (api/explain.js knows no posts yet). */
export function useAnswerFacts(state) {
  return useMemo(() => {
    if (state.status !== 'done') return { ids: [], facts: null };
    const ids = orderSignals(state.answer.signals.map((s) => s.id));
    return { ids, facts: ids.length && state.of === 'video' ? { context: 'video', signals: ids, offersDownload: offersDownload(ids) } : null };
  }, [state]);
}
