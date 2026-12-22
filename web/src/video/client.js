// The one request of "Check a link": POST /api/video with a YouTube video's id, or POST /api/post with the id of a post on
// X or Bluesky, on the site itself (the CSP's connect-src 'self') and with nothing else. No cookies, no cache, no
// redirects. What comes back is checked before it is shown: a known verdict that agrees with its signals, known
// signal ids, short texts, and no live link.
import { DID, HANDLE, RKEY, VIDEO_ID, X_ID } from './link.js';
import { LISTS } from '../explain/facts.js';
import { scoreOf } from '../../../src/signals.ts';

export const ENDPOINT = '/api/video';
export const POST_ENDPOINT = '/api/post';
const VERDICTS = ['lure', 'suspicious', 'clean'];
const SIGNAL_IDS = LISTS.signals;

/** Which of the page's messages (C.tryit.link.errors in content.js) an error code shows; any other code: "generic". */
export const MESSAGE = Object.freeze({
  empty: 'empty',
  'not-link': 'notLink',
  'not-video': 'notVideo',
  'not-found': 'notFound',
  'daily-limit': 'daily',
  quota: 'daily',
  'rate-limited': 'rate',
  disabled: 'disabled',
  offline: 'offline',
  network: 'offline',
});

/** The same for a post on X or Bluesky (C.tryit.post.errors), for a site whose posts cannot be read ("closed", or "chat"
 *  for messages) and for any other page ("unknown-link"). */
export const POST_MESSAGE = Object.freeze({
  closed: 'closed',
  chat: 'chat',
  'unknown-link': 'unknownLink',
  'not-post': 'notPost',
  'not-found': 'notFound',
  'no-text': 'noText',
  'daily-limit': 'daily',
  quota: 'daily',
  'rate-limited': 'rate',
  disabled: 'disabled',
  offline: 'offline',
  network: 'offline',
});

const short = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max && !s.includes('://');

/** The answer of /api/video (its text is the video's `title`) or /api/post (an `excerpt` of the post), or null if it is
 *  not one. */
function readAnswer(data, field) {
  if (!data || typeof data !== 'object' || !VERDICTS.includes(data.verdict) || !Array.isArray(data.signals)) return null;
  if (data.signals.length > SIGNAL_IDS.length || !short(data[field], 400)) return null;
  const signals = [];
  for (const s of data.signals) {
    if (!s || typeof s !== 'object' || !SIGNAL_IDS.includes(s.id) || signals.some((x) => x.id === s.id)) return null;
    if (s.quote !== null && !short(s.quote, 200)) return null;
    signals.push({ id: s.id, quote: s.quote });
  }
  const score = scoreOf(signals.map((s) => s.id)); // a strong signal, a command to paste, counts as two
  if (data.verdict !== (score >= 2 ? 'lure' : score === 1 ? 'suspicious' : 'clean')) return null;
  return { verdict: data.verdict, signals, [field]: data[field] };
}

/**
 * @typedef {{ signal?: AbortSignal, timeoutMs?: number, endpoint?: string, fetch?: typeof fetch, online?: () => boolean }} Options
 * @typedef {{ ok: true, verdict: 'lure' | 'suspicious' | 'clean', signals: { id: string, quote: string | null }[] }} Found
 */

/**
 * Asks /api/video about one video.
 * @param {string} id
 * @param {Options} [options]
 * @returns {Promise<(Found & { title: string }) | { ok: false, error: string }>}
 */
export async function checkVideo(id, options) {
  if (typeof id !== 'string' || !VIDEO_ID.test(id)) return { ok: false, error: 'invalid' };
  return /** @type {any} */ (ask(ENDPOINT, { id }, 'title', options));
}

/** Exactly the parts of a post the server takes, in its order; null if one is missing or has another shape. */
function partsOf(post) {
  const is = (v, shape) => typeof v === 'string' && shape.test(v);
  if (post?.platform === 'x') return is(post.id, X_ID) ? { platform: 'x', id: post.id } : null;
  if (post?.platform !== 'bluesky' || !is(post.rkey, RKEY)) return null;
  if (is(post.did, DID)) return { platform: 'bluesky', did: post.did, rkey: post.rkey };
  return is(post.handle, HANDLE) ? { platform: 'bluesky', handle: post.handle, rkey: post.rkey } : null;
}

/**
 * Asks /api/post about one post on X or Bluesky.
 * @param {import('./link.js').Post} post
 * @param {Options} [options]
 * @returns {Promise<(Found & { excerpt: string }) | { ok: false, error: string }>}
 */
export async function checkPost(post, options) {
  const parts = partsOf(post);
  return parts ? /** @type {any} */ (ask(POST_ENDPOINT, parts, 'excerpt', options)) : { ok: false, error: 'invalid' };
}

/** The request itself, the same for both. @param {Options} [options] */
async function ask(/** @type {string} */ to, /** @type {object} */ body, /** @type {'title' | 'excerpt'} */ field, { signal, timeoutMs = 15_000, endpoint = to, fetch: f = globalThis.fetch, online = () => globalThis.navigator?.onLine !== false } = {}) {
  if (!online()) return { ok: false, error: 'offline' };
  const timer = new AbortController();
  const stop = setTimeout(() => timer.abort(), timeoutMs);
  const onAbort = () => timer.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await f(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: timer.signal,
    });
    /** @type {any} */
    let data = null;
    try {
      data = await res.json();
    } catch {
      /* not JSON */
    }
    if (!res.ok) return { ok: false, error: typeof data?.error === 'string' && /^[a-z-]{1,24}$/.test(data.error) ? data.error : 'unavailable' };
    const answer = readAnswer(data, field);
    return answer ? { ok: true, ...answer } : { ok: false, error: 'unavailable' };
  } catch {
    if (signal?.aborted) return { ok: false, error: 'aborted' };
    if (timer.signal.aborted) return { ok: false, error: 'timeout' };
    return { ok: false, error: online() ? 'network' : 'offline' };
  } finally {
    clearTimeout(stop);
    signal?.removeEventListener('abort', onAbort);
  }
}
