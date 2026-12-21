// POST /api/video: "Check a YouTube link" on Baitline's website, a Vercel Node serverless function. Most students watch
// on a phone, where the extension cannot run and copying a description out of the YouTube app is clumsy. The page takes
// the video's id out of a pasted link (web/src/video/link.js) and asks this function, which reads the video's public
// title and description through the YouTube Data API v3 (videos.list, part=snippet: 1 quota unit) and runs the same
// signal code as the census and the extension on them (api/_signals.js, bundled from src/signals.ts, src/defang.ts and
// extension/src/logic.ts by dev/build-api-signals.mjs).
//
// What goes in and out. A request is {"id": "<the 11 characters of a video id>"} and nothing else: the page never sends
// the rest of the link (YouTube's "si" sharing code, a time). The answer is the verdict, the signals with the line each
// one quotes (the extension's own quotes: a link cut to its site, a password never repeated) and the video's title,
// with every link in them cut to its site and disarmed (mediafire[.]com/…). The description never leaves this function.
//
// What it never does. It never opens, resolves or downloads a link found in a title or a description: its one request
// goes to YouTube's API. It stores neither the id nor the text: answers stay in this instance's memory for 5 minutes
// (so a class checking the same video does not ask YouTube thirty times) and are gone when the instance stops. The log
// holds status codes and Google's error reason, never an id, a title, a description or the key.
//
// Abuse limits, per instance and in memory: POST, JSON, at most 256 bytes, from the site's own pages (Origin or
// Referer); a token bucket per IP (10 a minute, 100 a day; the same limiter as /api/explain); a daily cap of calls to
// YouTube (VIDEO_CHECK_DAILY_CAP, default 1,000), because the census spends about 5,600 of the project's 10,000 daily
// quota units and must keep them; a 10-minute pause once YouTube says the quota is spent; timeouts. A kill switch:
// nothing is called unless VIDEO_CHECK_ENABLED is "1". Errors are short codes.
//
// Environment on Vercel: YOUTUBE_API_KEY (secret), VIDEO_CHECK_ENABLED=1; optional VIDEO_CHECK_DAILY_CAP (calls a day
// per instance) and VIDEO_CHECK_ORIGINS (more allowed origins, comma-separated).
//
// Tests: test/video.test.ts (no network). The page's side: web/src/video/. On this machine: dev/video-preview.mjs (the
// built site with both functions and a stand-in YouTube), dev/video-check.mjs (the whole flow in Chrome) and
// dev/video-smoke.mjs (the real API, a few calls).

import { QUOTE_MAX, defang, evidence, findLinks, hostOf, scoreVideo } from './_signals.js';
import { createBudget, createLimiter, ipKey } from './explain.js';

export const SITE = 'https://baitline.vercel.app';
export const API_URL = 'https://www.googleapis.com/youtube/v3/videos';
/** A YouTube video id: 11 characters of A-Z, a-z, 0-9, "_" and "-". */
export const ID_SHAPE = /^[A-Za-z0-9_-]{11}$/;

export const LIMITS = Object.freeze({
  /** Largest request body accepted, in bytes ({"id":"…"} is 18). */
  bodyBytes: 256,
  /** Per IP: a bucket of 10 that refills in a minute, and 100 a day (UTC). */
  perMinute: 10,
  perDay: 100,
  /** Calls to YouTube a day (UTC) for this instance, all visitors together. */
  dailyCap: 1000,
  /** IPs remembered at once; the oldest is forgotten first. */
  maxKeys: 10_000,
  /** Time to receive the request body, and to get YouTube's answer. */
  bodyMs: 5_000,
  upstreamMs: 6_000,
  /** Largest answer read from YouTube (a description holds 5,000 characters). */
  upstreamBytes: 256 * 1024,
  /** The most of a title and a description that is read (YouTube allows 100 and 5,000 characters). */
  titleChars: 1_000,
  descriptionChars: 20_000,
  /** The title sent back, in characters before its links are disarmed, and the longest title or quote sent back. */
  titleOut: 150,
  titleMax: 300,
  quoteMax: 120,
  /** Answers kept, and for how long. */
  cacheSize: 500,
  cacheMs: 5 * 60_000,
  /** No call to YouTube for this long after it says the quota is spent. */
  quotaPauseMs: 10 * 60_000,
});

/** Every error code this function answers with. The page says each in words (web/src/video/client.js MESSAGE). */
export const ERRORS = Object.freeze([
  'method', 'disabled', 'origin', 'type', 'too-large', 'bad-json', 'slow', 'invalid', 'rate-limited', 'daily-limit',
  'quota', 'busy', 'not-found', 'unavailable', 'timeout', 'server',
]);

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;

/**
 * Checks a request body: exactly {"id": "<a video id>"}.
 * @param {unknown} input
 * @returns {{ ok: true, id: string } | { ok: false }}
 */
export function validateRequest(input) {
  if (!isPlainObject(input)) return { ok: false };
  const keys = Object.keys(/** @type {object} */ (input));
  if (keys.length !== 1 || keys[0] !== 'id') return { ok: false };
  const id = /** @type {{ id: unknown }} */ (input).id;
  return typeof id === 'string' && ID_SHAPE.test(id) ? { ok: true, id } : { ok: false };
}

// --- what goes back: the extension's quotes and the title, every link cut to its site and disarmed ---------------------

// Characters that show nothing or turn text around (zero-width spaces and joiners, direction marks and overrides, tags,
// variation selectors) and control characters. Blanks of every kind become one space first.
const BLANKS = /[\s\u2800]+/gu;
const HIDDEN = /[\p{Default_Ignorable_Code_Point}\p{Cc}]/gu;
// Fullwidth letters, digits and signs (ｍｅｇａ．ｎｚ) read as the plain ones, and so do the other full stops a browser
// accepts in a host name, so a link written with them is found and disarmed like any other.
const FULLWIDTH = /[\uFF01-\uFF5E]/g;
const OTHER_DOTS = /[\u2024\u3002\uFE52\uFF61]/g;
// A link with a scheme (https://, hxxps://, ftp://...), defanged or not.
const SCHEME_LINK = /\b[a-z][a-z0-9+.-]{1,15}:\/\/(?:\[\.\]|[^\s<>"'()[\]])*/gi;
// Host-like tokens and IPv4 addresses, as census/lib.ts finds them in published data (findBareHosts): any dotted name
// whose last label is 2 or more letters, whatever its ending. "ft.Broke" becomes "ft[.]Broke", which is harmless.
const LABEL = '[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]{0,61}[\\p{L}\\p{N}])?';
const BARE_HOST = new RegExp(`(?<![\\p{L}\\p{N}_-])(?:${LABEL}\\.)+(?:\\p{L}{2,63}|xn--[a-z0-9-]{1,59})(?![\\p{L}\\p{N}_-])`, 'giu');
const IPV4 = /(?<![\p{L}\p{N}.])(?:\d{1,3}\.){3}\d{1,3}(?![\p{L}\p{N}]|\.\d)/gu;
// A link on an IP address without a scheme (45.12.3.4/x.exe): cut to the address, like any other link.
const IP_LINK = /(?<![\p{L}\p{N}.])((?:\d{1,3}\.){3}\d{1,3})(?::\d{1,5})?\/[^\s<>"')\]]*/gu;

/** A string with no lone half of a surrogate pair (cut text can end in one). */
const wellFormed = (s) => (typeof s.toWellFormed === 'function' ? s.toWellFormed() : s);
/** A link's site, disarmed, and nothing of its path: "mediafire[.]com/…". */
const siteOf = (host) => (host ? `${defang(host)}/…` : '…');

/** At most `max` characters (code points), cut at a word with "…". */
function cut(s, max) {
  const chars = [...s];
  if (chars.length <= max) return s;
  const head = chars.slice(0, max - 1).join('');
  const space = head.lastIndexOf(' ');
  return `${(space > head.length / 2 ? head.slice(0, space) : head).replace(/[\s,;:.]+$/, '')}…`;
}

/**
 * A text safe to send back and show: one line, nothing invisible, at most `max` characters (cut at a word), every link
 * cut to its disarmed site, every other host name and IP address disarmed, and never longer than `hard`.
 * @param {string} text @param {number} max @param {number} hard
 */
export function safeText(text, max, hard) {
  let s = wellFormed(String(text ?? ''))
    .replace(BLANKS, ' ')
    .replace(HIDDEN, '')
    .replace(FULLWIDTH, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(OTHER_DOTS, '.')
    .replace(BLANKS, ' ')
    .trim();
  s = cut(s, max);
  s = s.replace(SCHEME_LINK, (link) => siteOf(hostOf(`http://${link.slice(link.indexOf('://') + 3).replace(/\[\.\]/g, '.')}`)));
  for (const l of findLinks(s).reverse()) if (l.bare) s = s.slice(0, l.start) + siteOf(hostOf(l.url)) + s.slice(l.end);
  s = s.replace(IP_LINK, (_, ip) => `${ip}/…`);
  s = s.replace(BARE_HOST, (h) => h.replaceAll('.', '[.]')).replace(IPV4, (ip) => ip.replaceAll('.', '[.]'));
  const chars = [...s];
  return chars.length > hard ? `${chars.slice(0, hard - 1).join('')}…` : s;
}

/**
 * The answer for a video's title and description: the verdict, every signal with the line the extension would quote for
 * it (or null), and the title, all of it made safe by safeText().
 * @param {unknown} rawTitle @param {unknown} rawDescription
 * @returns {{ verdict: 'lure' | 'suspicious' | 'clean', signals: { id: string, quote: string | null }[], title: string }}
 */
export function analyse(rawTitle, rawDescription, limits = LIMITS) {
  const title = wellFormed(String(rawTitle ?? '').slice(0, limits.titleChars));
  const description = wellFormed(String(rawDescription ?? '').slice(0, limits.descriptionChars));
  const { signals, verdict } = scoreVideo(title, description);
  return {
    verdict,
    signals: evidence({ id: '', title, description }, signals).map((e) => {
      const quote = e.quote === null ? '' : safeText(e.quote, QUOTE_MAX + 1, limits.quoteMax);
      return { id: e.signal, quote: quote || null };
    }),
    title: safeText(title, limits.titleOut, limits.titleMax),
  };
}

// --- the call to YouTube ------------------------------------------------------------------------------------------------

/** A Google API key's shape; anything else is never put in a header. */
const KEY_SHAPE = /^[A-Za-z0-9_-]{20,128}$/;
/** Only a machine reason from a Google error ("quotaExceeded"), for the log; never its message. */
const REASON_SHAPE = /^[A-Za-z_]{1,40}$/;
const QUOTA_REASONS = new Set(['quotaExceeded', 'dailyLimitExceeded', 'dailyLimitExceededUnreg']);
const RATE_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded', 'RATE_LIMIT_EXCEEDED']);

/** The machine-readable reason of a Google API error body, as census/youtube.ts reads it. */
function errorReason(body) {
  try {
    const e = JSON.parse(body ?? '')?.error;
    const r =
      (Array.isArray(e?.errors) ? e.errors.find((x) => typeof x?.reason === 'string')?.reason : undefined) ??
      (Array.isArray(e?.details) ? e.details.find((x) => typeof x?.reason === 'string')?.reason : undefined) ??
      e?.status;
    return typeof r === 'string' && REASON_SHAPE.test(r) ? r : null;
  } catch {
    return null;
  }
}

async function readCapped(res, max) {
  if (!res.body?.getReader) {
    const s = await res.text();
    return Buffer.byteLength(s) > max ? null : s;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

/**
 * One videos.list call for one id. The key goes in a header, never in the address.
 * @param {{ id: string, key: string, fetch?: typeof fetch, baseUrl?: string, timeoutMs?: number, maxBytes?: number }} o
 * @returns {Promise<{ ok: true, title: string, description: string, ms: number }
 *   | { ok: false, status: number, error: string, upstream: number, reason: string | null, ms: number }>}
 */
export async function fetchVideo(o) {
  const started = Date.now();
  const ms = () => Date.now() - started;
  const fail = (status, error, upstream = 0, reason = null) => ({ ok: /** @type {const} */ (false), status, error, upstream, reason, ms: ms() });
  if (!ID_SHAPE.test(o.id ?? '')) return fail(400, 'invalid');
  if (!KEY_SHAPE.test(o.key ?? '')) return fail(503, 'unavailable', 0, 'key_format');
  const url = new URL(o.baseUrl ?? API_URL);
  url.search = new URLSearchParams({ part: 'snippet', id: o.id, fields: 'items(id,snippet(title,description))' }).toString();
  const signal = AbortSignal.timeout(o.timeoutMs ?? LIMITS.upstreamMs);
  const timedOut = (err) => signal.aborted || err?.name === 'TimeoutError' || err?.name === 'AbortError';
  let res;
  try {
    res = await (o.fetch ?? globalThis.fetch)(url.href, {
      method: 'GET',
      headers: { accept: 'application/json', 'x-goog-api-key': o.key },
      signal,
      redirect: 'error',
    });
  } catch (err) {
    return timedOut(err) ? fail(504, 'timeout') : fail(502, 'unavailable', 0, 'network');
  }
  let body;
  try {
    body = await readCapped(res, o.maxBytes ?? LIMITS.upstreamBytes);
  } catch (err) {
    return timedOut(err) ? fail(504, 'timeout', res.status) : fail(502, 'unavailable', res.status, 'read');
  }
  if (!res.ok) {
    const reason = errorReason(body);
    if (reason && QUOTA_REASONS.has(reason)) return fail(503, 'quota', res.status, reason);
    if (res.status === 429 || res.status === 503 || (reason && RATE_REASONS.has(reason))) return fail(503, 'busy', res.status, reason);
    if (res.status === 404) return fail(404, 'not-found', res.status, reason);
    if (res.status === 504) return fail(504, 'timeout', res.status, reason);
    return fail(502, 'unavailable', res.status, reason);
  }
  if (body == null) return fail(502, 'unavailable', res.status, 'too_big');
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return fail(502, 'unavailable', res.status, 'bad_json');
  }
  if (!isPlainObject(data)) return fail(502, 'unavailable', res.status, 'bad_json');
  // With fields=items(...), Google leaves "items" out when nothing matched: a private, deleted or unknown video.
  const items = data.items ?? [];
  if (!Array.isArray(items)) return fail(502, 'unavailable', res.status, 'bad_items');
  const item = items.find((x) => x?.id === o.id);
  if (!item) return items.length ? fail(502, 'unavailable', res.status, 'other_id') : fail(404, 'not-found', res.status);
  const title = item.snippet?.title;
  const description = item.snippet?.description ?? '';
  if (typeof title !== 'string' || typeof description !== 'string') return fail(502, 'unavailable', res.status, 'no_snippet');
  return { ok: /** @type {const} */ (true), title, description, ms: ms() };
}

// --- the handler --------------------------------------------------------------------------------------------------------

const LOCAL_ORIGIN = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/;
const ORIGIN_SHAPE = /^https:\/\/[a-z0-9.-]+(?::\d{1,5})?$/;
const header = (req, name) => {
  const v = req.headers?.[name];
  return (Array.isArray(v) ? v[0] : v) ?? '';
};
const intFrom = (v, lo, hi) => (/^\d{1,6}$/.test(String(v ?? '')) && Number(v) >= lo && Number(v) <= hi ? Number(v) : null);
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
/** Seconds to the next UTC midnight (at least 1). */
const toMidnight = (t) => Math.max(1, Math.ceil((Date.parse(`${dayOf(t)}T00:00:00Z`) + 864e5 - t) / 1000));

function send(res, status, body, extra = {}) {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

/** The request body: from Vercel's helpers when they already read it (req.body), else from the stream, at most `max`
 *  bytes either way, within `ms`. */
async function readBody(req, max, ms) {
  const declared = header(req, 'content-length');
  if (declared && !(Number(declared) <= max)) return { error: 'too-large' };
  let raw;
  if ('body' in req) {
    let b;
    try {
      b = req.body; // a getter on Vercel: it parses the JSON and throws on bad JSON
    } catch {
      return { error: 'bad-json' };
    }
    if (b === undefined || b === null) return { error: 'bad-json' };
    if (typeof b === 'string' || Buffer.isBuffer(b)) raw = Buffer.from(b);
    else return Buffer.byteLength(JSON.stringify(b)) > max ? { error: 'too-large' } : { value: b };
  } else {
    raw = await new Promise((resolve) => {
      const chunks = [];
      let size = 0;
      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        req.off('data', onData);
        req.off('end', onEnd);
        req.off('error', onError);
        resolve(v);
      };
      const onData = (c) => {
        size += c.length;
        if (size > max) {
          finish({ error: 'too-large' });
          req.resume(); // the rest is read and dropped
        } else chunks.push(c);
      };
      const onEnd = () => finish(Buffer.concat(chunks));
      const onError = () => finish({ error: 'bad-json' });
      const timer = setTimeout(() => finish({ error: 'slow' }), ms);
      req.on('data', onData);
      req.on('end', onEnd);
      req.on('error', onError);
    });
    if (!Buffer.isBuffer(raw)) return raw;
  }
  if (raw.length > max) return { error: 'too-large' };
  try {
    return { value: JSON.parse(raw.toString('utf8')) };
  } catch {
    return { error: 'bad-json' };
  }
}

/** @param {{ size: number, ttl: number, now: () => number }} o */
function createCache({ size, ttl, now }) {
  const m = new Map();
  return {
    get(k) {
      const e = m.get(k);
      if (!e) return null;
      m.delete(k);
      if (now() - e.at > ttl) return null;
      m.set(k, e);
      return e.value;
    },
    set(k, value) {
      m.delete(k);
      while (m.size >= size) m.delete(m.keys().next().value);
      m.set(k, { value, at: now() });
    },
    size: () => m.size,
  };
}

/**
 * The function. Everything it depends on can be given, for the tests and the local scripts; Vercel gets the default
 * export, which reads process.env.
 * @param {{ env?: Record<string, string | undefined>, fetch?: typeof fetch, now?: () => number,
 *   log?: (...args: any[]) => void, allowLocal?: boolean, trustProxy?: boolean, origins?: string[],
 *   limits?: Partial<Record<keyof typeof LIMITS, number>>, baseUrl?: string }} [options]
 */
export function createHandler(options = {}) {
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now;
  const log = options.log ?? ((...a) => console.warn('[video]', ...a));
  const cap = intFrom(env.VIDEO_CHECK_DAILY_CAP, 0, 100_000);
  const limits = { ...LIMITS, ...(cap === null ? {} : { dailyCap: cap }), ...options.limits };
  const allowLocal = options.allowLocal ?? env.VERCEL_ENV !== 'production';
  const trustProxy = options.trustProxy ?? Boolean(env.VERCEL);
  const extra = String(env.VIDEO_CHECK_ORIGINS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter((s) => ORIGIN_SHAPE.test(s));
  const origins = new Set([SITE, ...(options.origins ?? []), ...extra]);
  const limiter = createLimiter({ perMinute: limits.perMinute, perDay: limits.perDay, maxKeys: limits.maxKeys, now });
  const budget = createBudget({ cap: limits.dailyCap, now });
  const cache = createCache({ size: limits.cacheSize, ttl: limits.cacheMs, now });
  let pausedUntil = 0;

  /** Only the site's own pages: the Origin header (sent with every POST), else the Referer's origin. */
  const fromSite = (req) => {
    const site = header(req, 'sec-fetch-site');
    if (site && site !== 'same-origin') return false;
    let origin = header(req, 'origin');
    if (!origin) {
      try {
        origin = new URL(header(req, 'referer')).origin;
      } catch {
        return false;
      }
    }
    origin = origin.toLowerCase();
    return origins.has(origin) || (allowLocal && LOCAL_ORIGIN.test(origin));
  };
  const clientIp = (req) => {
    const forwarded = trustProxy ? header(req, 'x-vercel-forwarded-for') || header(req, 'x-real-ip') || header(req, 'x-forwarded-for').split(',')[0] : '';
    return ipKey(forwarded || req.socket?.remoteAddress || '');
  };

  async function handler(req, res) {
    try {
      if (req.method !== 'POST') return send(res, 405, { error: 'method' }, { allow: 'POST' });
      if (env.VIDEO_CHECK_ENABLED !== '1') return send(res, 503, { error: 'disabled' });
      if (!fromSite(req)) return send(res, 403, { error: 'origin' });
      if (!/^application\/json\s*(?:;\s*charset\s*=\s*"?utf-8"?\s*)?$/i.test(header(req, 'content-type'))) return send(res, 415, { error: 'type' });
      const body = await readBody(req, limits.bodyBytes, limits.bodyMs);
      if ('error' in body) return send(res, body.error === 'too-large' ? 413 : body.error === 'slow' ? 408 : 400, { error: body.error });
      const v = validateRequest(body.value);
      if (!v.ok) return send(res, 400, { error: 'invalid' });
      // A video checked a moment ago is answered from memory: no quota, and no use of this IP's limit (a class behind
      // one school address checking the same video).
      const hit = cache.get(v.id);
      if (hit) return send(res, hit.status, hit.body);
      const slot = limiter.take(clientIp(req));
      if (!slot.ok) return send(res, 429, { error: slot.reason === 'day' ? 'daily-limit' : 'rate-limited' }, { 'retry-after': String(slot.retryAfter) });
      if (now() < pausedUntil) return send(res, 503, { error: 'quota' }, { 'retry-after': String(Math.ceil((pausedUntil - now()) / 1000)) });
      const key = env.YOUTUBE_API_KEY ?? '';
      if (!KEY_SHAPE.test(key)) {
        log(key ? 'YOUTUBE_API_KEY has an unexpected format' : 'YOUTUBE_API_KEY is not set');
        return send(res, 503, { error: 'unavailable' });
      }
      if (!budget.spend()) return send(res, 503, { error: 'quota' }, { 'retry-after': String(toMidnight(now())) });
      const out = await fetchVideo({ id: v.id, key, fetch: options.fetch, baseUrl: options.baseUrl, timeoutMs: limits.upstreamMs, maxBytes: limits.upstreamBytes });
      if (!out.ok) {
        if (out.error === 'not-found') {
          cache.set(v.id, { status: 404, body: { error: 'not-found' } });
          return send(res, 404, { error: 'not-found' });
        }
        log('youtube failed', out.upstream || '-', out.reason ?? out.error, `${out.ms}ms`);
        if (out.error === 'quota') pausedUntil = now() + limits.quotaPauseMs;
        return send(res, out.status, { error: out.error }, out.error === 'quota' ? { 'retry-after': String(Math.ceil(limits.quotaPauseMs / 1000)) } : {});
      }
      const answer = analyse(out.title, out.description, limits);
      cache.set(v.id, { status: 200, body: answer });
      return send(res, 200, answer);
    } catch (err) {
      log('unexpected error', err?.name ?? 'error'); // never the message: it can quote a header or the text
      return send(res, 500, { error: 'server' });
    }
  }
  handler.budget = budget;
  handler.cache = cache;
  return handler;
}

export default createHandler();
