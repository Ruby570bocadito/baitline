// The one request of "Check a YouTube link": POST /api/video on the site itself (the CSP's connect-src 'self') with the
// video's id and nothing else. No cookies, no cache, no redirects. What comes back is checked before it is shown: a
// known verdict that agrees with the number of signals, known signal ids, short texts, and no live link.
import { VIDEO_ID } from './link.js';
import { LISTS } from '../explain/facts.js';

export const ENDPOINT = '/api/video';
const VERDICTS = ['lure', 'suspicious', 'clean'];
const SIGNAL_IDS = LISTS.signals;

/** Which of the page's messages (C.tryit.link.errors in content.js) an error code shows; any other code: "generic". */
export const MESSAGE = Object.freeze({
  empty: 'empty',
  'not-youtube': 'notYouTube',
  'not-video': 'notVideo',
  'not-found': 'notFound',
  'daily-limit': 'daily',
  quota: 'daily',
  'rate-limited': 'rate',
  disabled: 'disabled',
  offline: 'offline',
  network: 'offline',
});

const short = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max && !s.includes('://');

/** The answer of /api/video, or null if it is not one. */
function readAnswer(data) {
  if (!data || typeof data !== 'object' || !VERDICTS.includes(data.verdict) || !Array.isArray(data.signals)) return null;
  if (data.signals.length > SIGNAL_IDS.length || !short(data.title, 400)) return null;
  const signals = [];
  for (const s of data.signals) {
    if (!s || typeof s !== 'object' || !SIGNAL_IDS.includes(s.id) || signals.some((x) => x.id === s.id)) return null;
    if (s.quote !== null && !short(s.quote, 200)) return null;
    signals.push({ id: s.id, quote: s.quote });
  }
  const n = signals.length;
  if (data.verdict !== (n >= 2 ? 'lure' : n === 1 ? 'suspicious' : 'clean')) return null;
  return { verdict: data.verdict, signals, title: data.title };
}

/**
 * Asks /api/video about one video.
 * @param {string} id
 * @param {{ signal?: AbortSignal, timeoutMs?: number, endpoint?: string, fetch?: typeof fetch, online?: () => boolean }} [options]
 * @returns {Promise<{ ok: true, verdict: 'lure' | 'suspicious' | 'clean', signals: { id: string, quote: string | null }[], title: string }
 *   | { ok: false, error: string }>}
 */
export async function checkVideo(id, { signal, timeoutMs = 15_000, endpoint = ENDPOINT, fetch: f = globalThis.fetch, online = () => globalThis.navigator?.onLine !== false } = {}) {
  if (typeof id !== 'string' || !VIDEO_ID.test(id)) return { ok: false, error: 'invalid' };
  if (!online()) return { ok: false, error: 'offline' };
  const timer = new AbortController();
  const stop = setTimeout(() => timer.abort(), timeoutMs);
  const onAbort = () => timer.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await f(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id }),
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
    const answer = readAnswer(data);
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
