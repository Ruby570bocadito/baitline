// What a link check can say, without drawing anything: which of the site's messages (TRYIT.link and TRYIT.post in
// content.js) goes with each error, and what the person can do next. The home page's checker uses it through
// useLinkCheck.js, and the phone page (web/src/app) as it is. No React here.
import { MESSAGE, POST_MESSAGE } from './client.js';

/** The names of the sites whose posts Baitline reads. */
export const SITE = { x: 'X', bluesky: 'Bluesky' };
/** The errors of a video after which its text is the way forward: the link check cannot help right now. */
const TRY_TEXT = new Set(['notLink', 'daily', 'disabled', 'offline', 'generic']);
/** The errors after which the person can still say what it asks: every one but "that is not a post" and "wait a moment". */
const TRY_ASKS = new Set(['closed', 'chat', 'unknownLink', 'notFound', 'noText', 'daily', 'disabled', 'offline', 'generic']);

/** What a target that cannot be checked says: a video's messages, or a post's (with the site's name). */
export const whyNot = (/** @type {import('./link.js').Target} */ t) => {
  if (t.kind === 'closed') return { of: 'post', error: t.chat ? 'chat' : 'closed', site: t.name };
  if (t.kind === 'not-post') return { of: 'post', error: 'not-post', site: t.name };
  return { of: t.kind === 'unknown-link' ? 'post' : 'video', error: t.kind };
};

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
