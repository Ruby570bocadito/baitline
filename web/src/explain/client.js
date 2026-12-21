// The one request of the optional explanation: POST /api/explain on the site itself (the CSP's connect-src 'self'), with
// the facts of facts.js and nothing else. No cookies, no cache, no redirects; an answer is checked before it is shown.
import { cleanFacts } from './facts.js';

export const ENDPOINT = '/api/explain';

/**
 * @param {Record<string, any>} facts
 * @param {{ signal?: AbortSignal, timeoutMs?: number, endpoint?: string, fetch?: typeof fetch }} [options]
 * @returns {Promise<{ ok: true, paragraphs: string[], steps: string[] } | { ok: false, error: string }>}
 */
export async function requestExplanation(facts, { signal, timeoutMs = 20_000, endpoint = ENDPOINT, fetch: f = globalThis.fetch } = {}) {
  const body = cleanFacts(facts);
  if (!body) return { ok: false, error: 'invalid' };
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
    const texts = (/** @type {any} */ v, /** @type {number} */ max) =>
      Array.isArray(v) && v.length <= max && v.every((s) => typeof s === 'string' && s.length > 0 && s.length <= 2000);
    if (!texts(data?.paragraphs, 12) || !data.paragraphs.length || !texts(data?.steps, 3)) return { ok: false, error: 'unavailable' };
    return { ok: true, paragraphs: data.paragraphs, steps: data.steps };
  } catch {
    return { ok: false, error: signal?.aborted ? 'aborted' : timer.signal.aborted ? 'timeout' : 'network' };
  } finally {
    clearTimeout(stop);
    signal?.removeEventListener('abort', onAbort);
  }
}
