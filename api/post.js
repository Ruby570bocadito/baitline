// POST /api/post: "Check a link" on Baitline's website for a post on X or Bluesky, a Vercel Node serverless function, the
// sister of api/video.js. The page takes the post's id out of a pasted link (web/src/video/link.js); this function asks
// the platform's own public service for the post's text, with no key and no account, runs the same signal code as the
// census and the extension on it (api/_signals.js) and answers with the verdict.
//
//   X        https://publish.x.com/oembed (X's service for showing a post on another page)
//   Bluesky  https://public.api.bsky.app: app.bsky.feed.getPosts, and com.atproto.identity.resolveHandle when the link
//            names the account by its handle
//
// What goes in and out. A request is {"platform": "x", "id": "<up to 20 digits>"} or {"platform": "bluesky", "handle" or
// "did", "rkey"} and nothing else, each part with a strict shape: the function writes the platform's address itself and
// never takes one. The answer is the verdict, the signals with the line each one quotes, and a short excerpt of the post,
// with every link in them cut to its site and disarmed (mediafire[.]com/…), every password hidden and every @name masked:
// Baitline never names an account, since many are stolen. The full text never leaves this function.
//
// What it never does. It never opens, resolves or downloads a link found in a post: its only requests go to the two hosts
// above, and a redirect is refused. It stores neither the id nor the text: answers stay in this instance's memory for 5
// minutes and are gone when it stops. The log holds a platform's name and status codes, never an id, a name or a text.
//
// How a post is read. It has no title, so its words stand for both the title and the description the signals read. X puts
// its own t.co address in place of every link in a post: that says nothing about the author, so it does not count as a
// link shortener here (and where it leads stays unknown: X does not say, and Baitline does not follow it). On Bluesky a
// link's address travels beside the text, so the signals read it too, with the title and text of the link's card. A post
// whose author asks Bluesky to show it only to people with an account is treated as not public.
//
// Abuse limits, per instance and in memory: the same limiter and numbers per IP as /api/video (10 a minute, 100 a day;
// each function counts on its own, as they share no memory), POST, JSON, at most 512 bytes, from the site's own pages; a
// daily cap of calls to the platforms (POST_CHECK_DAILY_CAP, default 1,000); a 5-minute pause for a platform that says it
// is busy; timeouts. A kill switch: nothing is called unless POST_CHECK_ENABLED is "1". Errors are short codes.
//
// Environment on Vercel: POST_CHECK_ENABLED=1; optional POST_CHECK_DAILY_CAP (calls a day per instance) and
// POST_CHECK_ORIGINS (more allowed origins, comma-separated). No key.
//
// Tests: test/post.test.ts (no network). The page's side: web/src/video/. On this machine: dev/video-preview.mjs (the
// built site with every function and stand-in platforms), dev/video-check.mjs (the whole flow in Chrome) and
// dev/post-smoke.mjs (the real services, 3 posts at most).

import { QUOTE_MAX, evidence, scoreVideo } from './_signals.js';
import { createBudget, createLimiter, ipKey } from './explain.js';
import { LIMITS as VIDEO_LIMITS, SITE, safeText } from './video.js';

export { SITE };
export const X_API = 'https://publish.x.com/oembed';
export const BLUESKY_API = 'https://public.api.bsky.app/xrpc';

/** An X post's id: a number of up to 20 digits. */
export const X_ID = /^[1-9]\d{0,19}$/;
/** A Bluesky post's key: a TID, 13 characters of the sortable base32 alphabet. */
export const RKEY = /^[2-7a-j][2-7a-z]{12}$/;
/** A Bluesky account's name, a domain name in lower case ("name.bsky.social"), at most 253 characters. */
export const HANDLE = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
/** A Bluesky account's permanent id: did:plc:… or did:web:<domain>. */
export const DID = /^did:(?:plc:[a-z2-7]{24}|web:(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?)$/;

export const LIMITS = Object.freeze({
  /** Largest request body accepted, in bytes (the longest valid one is about 330). */
  bodyBytes: 512,
  /** Per IP, the numbers of /api/video. */
  perMinute: VIDEO_LIMITS.perMinute,
  perDay: VIDEO_LIMITS.perDay,
  maxKeys: VIDEO_LIMITS.maxKeys,
  /** Calls to X and Bluesky a day (UTC) for this instance, all visitors together. */
  dailyCap: 1000,
  /** Time to receive the request body, and to get a platform's whole answer (both calls, on Bluesky). */
  bodyMs: 5_000,
  upstreamMs: 6_000,
  /** Largest answer read from a platform. */
  upstreamBytes: 128 * 1024,
  /** The most of a post that is read, and of the addresses beside it on Bluesky. */
  textChars: 20_000,
  links: 20,
  linkChars: 2_048,
  /** The excerpt sent back, in characters before its links are disarmed; the longest excerpt or quote sent back. */
  excerptOut: 160,
  excerptMax: 320,
  quoteMax: 120,
  /** Answers kept, and for how long. */
  cacheSize: 500,
  cacheMs: 5 * 60_000,
  /** No call to a platform for this long after it says it is busy. */
  busyPauseMs: 5 * 60_000,
});

/** Every error code this function answers with. The page says each in words (web/src/video/client.js POST_MESSAGE). */
export const ERRORS = Object.freeze([
  'method', 'disabled', 'origin', 'type', 'too-large', 'bad-json', 'slow', 'invalid', 'rate-limited', 'daily-limit',
  'quota', 'busy', 'not-found', 'no-text', 'unavailable', 'timeout', 'server',
]);

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const matches = (v, shape) => typeof v === 'string' && shape.test(v);

/**
 * @typedef {{ platform: 'x', id: string } | { platform: 'bluesky', rkey: string, handle: string, did?: undefined }
 *   | { platform: 'bluesky', rkey: string, did: string, handle?: undefined }} Post
 */

/**
 * Checks a request body: exactly the parts of one post, nothing more.
 * @param {unknown} input
 * @returns {{ ok: true, post: Post } | { ok: false }}
 */
export function validateRequest(input) {
  if (!isPlainObject(input)) return { ok: false };
  const o = /** @type {Record<string, unknown>} */ (input);
  const keys = Object.keys(o).sort().join();
  if (o.platform === 'x' && keys === 'id,platform' && matches(o.id, X_ID)) return { ok: true, post: { platform: 'x', id: /** @type {string} */ (o.id) } };
  if (o.platform === 'bluesky' && matches(o.rkey, RKEY)) {
    const rkey = /** @type {string} */ (o.rkey);
    if (keys === 'handle,platform,rkey' && matches(o.handle, HANDLE)) return { ok: true, post: { platform: 'bluesky', handle: /** @type {string} */ (o.handle), rkey } };
    if (keys === 'did,platform,rkey' && matches(o.did, DID)) return { ok: true, post: { platform: 'bluesky', did: /** @type {string} */ (o.did), rkey } };
  }
  return { ok: false };
}

// --- reading a platform's answer ------------------------------------------------------------------------------------------

/** A string with no lone half of a surrogate pair (cut text can end in one). */
const wellFormed = (s) => (typeof s.toWellFormed === 'function' ? s.toWellFormed() : s);

const NAMED = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"], ['nbsp', ' '], ['hellip', '…'], ['mdash', '—'], ['ndash', '–']]);
/** HTML entities as the characters they stand for, in one pass: "&amp;lt;" is the text "&lt;", never a "<". */
const decodeEntities = (s) =>
  s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,6}));/gi, (all, dec, hex, name) => {
    if (name) return NAMED.get(name.toLowerCase()) ?? all;
    const cp = dec ? Number(dec) : parseInt(hex, 16);
    return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : '';
  });

/**
 * The words of a post in the HTML X gives for it: the paragraph inside the quote, without its tags. The line after it
 * (the account's name and the date) is not read. Null if this is not a post's HTML.
 * @param {unknown} html
 */
export function textOfX(html) {
  if (typeof html !== 'string' || !/^\s*<blockquote\s[^<>]*\btwitter-tweet\b/.test(html)) return null;
  const open = /<p(?:\s[^<>]*)?>/.exec(html);
  if (!open) return null;
  const start = open.index + open[0].length;
  const end = html.indexOf('</p>', start);
  if (end < 0) return null;
  return decodeEntities(html.slice(start, end).replace(/<br\s*\/?>/gi, '\n').replace(/<[^<>]*>/g, ''));
}

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
/** An address as the author wrote it, http or https only. */
const webAddress = (v) => (typeof v === 'string' && v.length <= LIMITS.linkChars && /^https?:\/\/\S+$/i.test(v) ? v : null);

/**
 * The words of a post in Bluesky's record of it, and the addresses that travel beside them: a link's shown text can be
 * anything ("Download"), so its address is read with it, and so are the title, the text and the address of a link card.
 * @param {any} record
 * @returns {{ text: string, card: string, links: string[] } | null}
 */
export function textOfBluesky(record) {
  if (record?.$type !== 'app.bsky.feed.post' || typeof record.text !== 'string') return null;
  const links = [];
  for (const facet of Array.isArray(record.facets) ? record.facets : []) {
    for (const f of Array.isArray(facet?.features) ? facet.features : []) if (f?.$type === 'app.bsky.richtext.facet#link') links.push(webAddress(f.uri));
  }
  const external = record.embed?.external ?? record.embed?.media?.external;
  links.push(webAddress(external?.uri));
  return {
    text: record.text.slice(0, LIMITS.textChars),
    card: [str(external?.title, 500), str(external?.description, 2_000)].filter(Boolean).join('\n'),
    links: [...new Set(links.filter((l) => l !== null))].slice(0, LIMITS.links),
  };
}

// --- what goes back: the extension's quotes and an excerpt, with no live link, no password and no account name -----------

// X's own addresses: t.co in place of every link, and the picture or video of a post.
const X_LINK = /(?<![\p{L}\p{N}_@.-])(?:https?:\/\/)?t\.co\/[A-Za-z0-9]{1,40}/giu;
const X_PICTURE = /(?<![\p{L}\p{N}_@.-])(?:https?:\/\/)?pic\.(?:twitter|x)\.com\/[A-Za-z0-9]{1,40}/giu;
// "@name" and "@name[.]bsky[.]social" (safeText has disarmed the dots) without the full stop after it, and a Bluesky name
// without its "@".
const AT_NAME = /@[\p{L}\p{N}_](?:(?:[\p{L}\p{N}\p{M}_.-]|\[\.\])*[\p{L}\p{N}\p{M}_-])?/gu;
const BLUESKY_NAME = /(?:[\p{L}\p{N}-]+\[\.\])+bsky\[\.\]social/giu;
const noNames = (s) => s.replace(AT_NAME, '@…').replace(BLUESKY_NAME, '…[.]bsky[.]social');

/** How many words before a ":" or "=" are tried as a password's label, fewest first ("P a s s w o r d" is eight). */
const LABEL_WORDS = [1, 2, 3, 4, 6, 10];
const isPasswordLabel = (/** @type {string[]} */ words) =>
  LABEL_WORDS.some((n, i) => words.length > (LABEL_WORDS[i - 1] ?? 0) && scoreVideo('', `${words.slice(-n).join(' ')}: x`).signals.includes('archive_password'));
// The value after the sign: one run of characters, or characters spaced out one by one.
const VALUE = /^ ?(?:\S(?: \S)+(?!\S)|\S+)/u;

/** A one-line text without the passwords it gives ("Password: …"). The labels are the ones the signal itself reads, so a
 *  disguised one ("Pаssword" with a Cyrillic а) counts too. */
function hidePasswords(line) {
  let out = '';
  let from = 0;
  for (const m of line.matchAll(/(?<![:=]) ?[:=]/gu)) {
    if (m.index < from) continue;
    if (!isPasswordLabel(line.slice(from, m.index).slice(-80).split(' ').filter(Boolean))) continue;
    const sign = m.index + m[0].length;
    const value = VALUE.exec(line.slice(sign));
    if (!value) continue;
    out += `${line.slice(from, sign)} …`;
    from = sign + value[0].length;
  }
  return out + line.slice(from);
}

/** Words of a post, fit to send back and show: one line in plain letters (NFKC: "﹕" is a ":", "﹫" an "@"; "…" stays),
 *  nothing invisible, links cut to their disarmed site, no password and no account name. */
function shownText(/** @type {string} */ text, /** @type {number} */ max, /** @type {number} */ hard) {
  return noNames(hidePasswords(safeText(text.replace(/[^…]+/gu, (x) => x.normalize('NFKC')), max, hard)));
}

/** The first words of a post, as shownText() leaves them. A longer stretch is read than shown, so a password or a name
 *  is never cut in two before it is hidden. */
export function excerptOf(/** @type {string} */ text, limits = LIMITS) {
  const { excerptOut: out } = limits;
  return safeText(shownText(wellFormed(text.slice(0, 3 * out)), 3 * out, 6 * out), out, limits.excerptMax);
}

/**
 * The answer for a post: the verdict, every signal with the line the extension would quote for it (or null), and an
 * excerpt. Null when the post has no words to read (only a picture, a video or a link).
 * @param {'x' | 'bluesky'} platform
 * @param {{ text: string, card?: string, links?: string[] }} post
 * @returns {{ verdict: 'lure' | 'suspicious' | 'clean', signals: { id: string, quote: string | null }[], excerpt: string } | null}
 */
export function analyse(platform, { text, card = '', links = [] }, limits = LIMITS) {
  const written = wellFormed(String(text ?? '').slice(0, limits.textChars));
  const shown = platform === 'x' ? written.replace(X_PICTURE, '') : written;
  const words = [platform === 'x' ? shown.replace(X_LINK, '(…)') : shown, wellFormed(card)].filter(Boolean).join('\n');
  if (!/[\p{L}\p{N}]/u.test(words)) return null;
  const all = [words, ...links].join('\n');
  const { signals, verdict } = scoreVideo(words, all);
  return {
    verdict,
    // One signal's quote can run over another's password ("Get it, pass: 1234, in our Discord…"), so all are read for one.
    signals: evidence({ id: '', title: words, description: all }, signals).map((e) => ({
      id: e.signal,
      quote: (e.quote !== null && shownText(e.quote, QUOTE_MAX + 1, limits.quoteMax)) || null,
    })),
    excerpt: excerptOf(shown.trim() ? shown : card, limits),
  };
}

// --- the calls to X and Bluesky -------------------------------------------------------------------------------------------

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

/** What an error status of a platform means here. Bluesky answers 400 when an account or a post cannot be found. */
function failure(platform, status) {
  if (status === 404 || status === 410 || (platform === 'bluesky' && status === 400)) return [404, 'not-found'];
  if (status === 429 || status === 503) return [503, 'busy'];
  if (status === 408 || status === 504) return [504, 'timeout'];
  return [502, 'unavailable'];
}

/** How many calls a post costs: one more on Bluesky to turn a handle into the account's permanent id. */
export const callsFor = (/** @type {Post} */ post) => (post.platform === 'bluesky' && post.handle ? 2 : 1);

/**
 * A post's words from its platform's public service.
 * @param {{ post: Post, fetch?: typeof fetch, xUrl?: string, blueskyUrl?: string, timeoutMs?: number, maxBytes?: number }} o
 * @returns {Promise<{ ok: true, text: string, card: string, links: string[], ms: number }
 *   | { ok: false, status: number, error: string, upstream: number, reason: string | null, ms: number }>}
 */
export async function fetchPost(o) {
  const started = Date.now();
  const ms = () => Date.now() - started;
  const fail = (status, error, upstream = 0, reason = null) => ({ ok: /** @type {const} */ (false), status, error, upstream, reason, ms: ms() });
  const checked = validateRequest(o.post);
  if (!checked.ok) return fail(400, 'invalid');
  const { post } = checked;
  const signal = AbortSignal.timeout(o.timeoutMs ?? LIMITS.upstreamMs);
  const timedOut = (err) => signal.aborted || err?.name === 'TimeoutError' || err?.name === 'AbortError';

  /** One GET that answers JSON: { data } or the failure to give back. */
  const get = async (base, params) => {
    const url = new URL(base);
    url.search = new URLSearchParams(params).toString();
    let res;
    try {
      res = await (o.fetch ?? globalThis.fetch)(url.href, { method: 'GET', headers: { accept: 'application/json' }, signal, redirect: 'error', credentials: 'omit' });
    } catch (err) {
      return { failed: timedOut(err) ? fail(504, 'timeout') : fail(502, 'unavailable', 0, 'network') };
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      const [status, error] = failure(post.platform, res.status);
      return { failed: fail(status, error, res.status) };
    }
    let body;
    try {
      body = await readCapped(res, o.maxBytes ?? LIMITS.upstreamBytes);
    } catch (err) {
      return { failed: timedOut(err) ? fail(504, 'timeout', res.status) : fail(502, 'unavailable', res.status, 'read') };
    }
    if (body === null) return { failed: fail(502, 'unavailable', res.status, 'too_big') };
    try {
      const data = JSON.parse(body);
      return isPlainObject(data) ? { data } : { failed: fail(502, 'unavailable', res.status, 'bad_json') };
    } catch {
      return { failed: fail(502, 'unavailable', res.status, 'bad_json') };
    }
  };

  if (post.platform === 'x') {
    // "i" in place of the account's name: X only needs the id. dnt: not to be used for personalised suggestions or ads.
    const r = await get(o.xUrl ?? X_API, { url: `https://x.com/i/status/${post.id}`, omit_script: '1', dnt: '1' });
    if (r.failed) return r.failed;
    const text = textOfX(r.data.html);
    return text === null ? fail(502, 'unavailable', 200, 'no_post') : { ok: /** @type {const} */ (true), text, card: '', links: [], ms: ms() };
  }

  const api = o.blueskyUrl ?? BLUESKY_API;
  let { did } = post;
  if (!did) {
    const r = await get(`${api}/com.atproto.identity.resolveHandle`, { handle: post.handle });
    if (r.failed) return r.failed;
    if (!matches(r.data.did, DID)) return fail(502, 'unavailable', 200, 'bad_did');
    did = r.data.did;
  }
  const uri = `at://${did}/app.bsky.feed.post/${post.rkey}`;
  const r = await get(`${api}/app.bsky.feed.getPosts`, { uris: uri });
  if (r.failed) return r.failed;
  if (!Array.isArray(r.data.posts)) return fail(502, 'unavailable', 200, 'bad_posts');
  const found = r.data.posts.find((p) => p?.uri === uri);
  if (!found) return r.data.posts.length ? fail(502, 'unavailable', 200, 'other_post') : fail(404, 'not-found', 200);
  // The author's own setting "show my posts only to people with an account": respected, though the service still answers.
  const labels = Array.isArray(found.author?.labels) ? found.author.labels : [];
  if (labels.some((l) => l?.val === '!no-unauthenticated' && !l.neg)) return fail(404, 'not-found', 200, 'signed_in_only');
  const read = textOfBluesky(found.record);
  return read ? { ok: /** @type {const} */ (true), ...read, ms: ms() } : fail(502, 'unavailable', 200, 'no_post');
}

// --- the handler ------------------------------------------------------------------------------------------------------------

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

/** Under what an answer is kept in memory. */
const keyOf = (/** @type {Post} */ p) => (p.platform === 'x' ? `x ${p.id}` : `bluesky ${p.did ?? p.handle} ${p.rkey}`);

/**
 * The function. Everything it depends on can be given, for the tests and the local scripts; Vercel gets the default
 * export, which reads process.env.
 * @param {{ env?: Record<string, string | undefined>, fetch?: typeof fetch, now?: () => number,
 *   log?: (...args: any[]) => void, allowLocal?: boolean, trustProxy?: boolean, origins?: string[],
 *   limits?: Partial<Record<keyof typeof LIMITS, number>>, xUrl?: string, blueskyUrl?: string }} [options]
 */
export function createHandler(options = {}) {
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now;
  const log = options.log ?? ((...a) => console.warn('[post]', ...a));
  const cap = intFrom(env.POST_CHECK_DAILY_CAP, 0, 100_000);
  const limits = { ...LIMITS, ...(cap === null ? {} : { dailyCap: cap }), ...options.limits };
  const allowLocal = options.allowLocal ?? env.VERCEL_ENV !== 'production';
  const trustProxy = options.trustProxy ?? Boolean(env.VERCEL);
  const extra = String(env.POST_CHECK_ORIGINS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter((s) => ORIGIN_SHAPE.test(s));
  const origins = new Set([SITE, ...(options.origins ?? []), ...extra]);
  const limiter = createLimiter({ perMinute: limits.perMinute, perDay: limits.perDay, maxKeys: limits.maxKeys, now });
  const budget = createBudget({ cap: limits.dailyCap, now });
  const cache = createCache({ size: limits.cacheSize, ttl: limits.cacheMs, now });
  /** Until when each platform is left alone. */
  const pausedUntil = { x: 0, bluesky: 0 };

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
      if (env.POST_CHECK_ENABLED !== '1') return send(res, 503, { error: 'disabled' });
      if (!fromSite(req)) return send(res, 403, { error: 'origin' });
      if (!/^application\/json\s*(?:;\s*charset\s*=\s*"?utf-8"?\s*)?$/i.test(header(req, 'content-type'))) return send(res, 415, { error: 'type' });
      const body = await readBody(req, limits.bodyBytes, limits.bodyMs);
      if ('error' in body) return send(res, body.error === 'too-large' ? 413 : body.error === 'slow' ? 408 : 400, { error: body.error });
      const v = validateRequest(body.value);
      if (!v.ok) return send(res, 400, { error: 'invalid' });
      const { post } = v;
      // A post checked a moment ago is answered from memory: no call, and no use of this IP's limit.
      const key = keyOf(post);
      const hit = cache.get(key);
      if (hit) return send(res, hit.status, hit.body);
      const slot = limiter.take(clientIp(req));
      if (!slot.ok) return send(res, 429, { error: slot.reason === 'day' ? 'daily-limit' : 'rate-limited' }, { 'retry-after': String(slot.retryAfter) });
      const wait = pausedUntil[post.platform] - now();
      if (wait > 0) return send(res, 503, { error: 'busy' }, { 'retry-after': String(Math.ceil(wait / 1000)) });
      for (let i = callsFor(post); i > 0; i--) {
        if (!budget.spend()) return send(res, 503, { error: 'quota' }, { 'retry-after': String(toMidnight(now())) });
      }
      const out = await fetchPost({ post, fetch: options.fetch, xUrl: options.xUrl, blueskyUrl: options.blueskyUrl, timeoutMs: limits.upstreamMs, maxBytes: limits.upstreamBytes });
      const keep = (status, answer) => {
        cache.set(key, { status, body: answer });
        return send(res, status, answer);
      };
      if (!out.ok) {
        if (out.error === 'not-found') return keep(404, { error: 'not-found' });
        log(post.platform, 'failed', out.upstream || '-', out.reason ?? out.error, `${out.ms}ms`);
        if (out.error === 'busy') pausedUntil[post.platform] = now() + limits.busyPauseMs;
        return send(res, out.status, { error: out.error }, out.error === 'busy' ? { 'retry-after': String(Math.ceil(limits.busyPauseMs / 1000)) } : {});
      }
      const answer = analyse(post.platform, out, limits);
      return answer ? keep(200, answer) : keep(422, { error: 'no-text' });
    } catch (err) {
      log('unexpected error', err?.name ?? 'error'); // never the message: it can quote the text
      return send(res, 500, { error: 'server' });
    }
  }
  handler.budget = budget;
  handler.cache = cache;
  return handler;
}

export default createHandler();
