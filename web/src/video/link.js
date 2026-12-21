// What a pasted text points at, for "Check a link": one YouTube video, one post on X or Bluesky, or why it is neither. The
// page sends only the video's id to /api/video, or the post's to /api/post (client.js), never the link: a sharing code, a
// time, a playlist or the name in an X link stay in the browser. Nothing here opens or resolves anything; the text is only
// read. No imports, so the tests run it in Node as it is.
//
// readTarget() is what the link box uses; readLink(), its YouTube part, came first:
//
// A video, from any of these (with or without https://, www. or extra parameters, in any order):
//   youtube.com/watch?v=ID   m.youtube.com/watch?v=ID   music.youtube.com/watch?v=ID   youtu.be/ID
//   youtube.com/shorts/ID   youtube.com/live/ID   youtube.com/embed/ID   youtube-nocookie.com/embed/ID   youtube.com/v/ID
// or the bare 11-character id. A link may sit inside other text ("Look at this: https://youtu.be/ID"): the first one
// that is a video counts. Other YouTube pages (a channel, a playlist, a search) are "not-video"; any other site, and a
// YouTube-looking host on another domain (youtube.com.example.net), is "not-youtube".
//
// A post, from any of these:
//   x.com/NAME/status/ID   twitter.com/NAME/status/ID   x.com/i/status/ID   x.com/i/web/status/ID (and /photo/1 after it)
//   bsky.app/profile/NAME/post/KEY   bsky.app/profile/did:plc:…/post/KEY
// Bluesky names a post by its account (a handle or a did) and its key, so those two are sent; on X the number is enough.

/** A YouTube video id: 11 characters of A-Z, a-z, 0-9, "_" and "-" (the server checks it again). */
export const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
/** The longest text read; a link is far shorter. */
export const MAX_INPUT = 2048;

// youtube.com and its subdomains (www, m, music...), and the short and the privacy-mode domains.
const isYouTube = (h) => h === 'youtube.com' || h.endsWith('.youtube.com');
const isNoCookie = (h) => h === 'youtube-nocookie.com' || h === 'www.youtube-nocookie.com';
const isShort = (h) => h === 'youtu.be' || h === 'www.youtu.be';
// Paths that carry the id: /shorts/ID, /live/ID, /embed/ID, /v/ID, /e/ID (a trailing "/" is fine).
const PATH_ID = /^\/(?:shorts|live|embed|v|e)\/([A-Za-z0-9_-]{11})\/?$/;
// Characters that show nothing (zero-width spaces, direction marks), which a copied link can carry, are dropped; control
// characters (line breaks, tabs) separate words.
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/gu;
const CONTROLS = /\p{Cc}/gu;
// Brackets and quotes around a link in a sentence, and the punctuation that ends the sentence after it.
const AROUND = /^[("'<[{«“‘]+|[)"'>\]}»”’.,;:!?]+$/g;

/**
 * @typedef {{ kind: 'video', id: string } | { kind: 'not-video' } | { kind: 'not-youtube' } | { kind: 'empty' }} LinkResult
 */

/** One token (no blanks) as an address, its "https://" added if missing; null if it is not one. */
function addressOf(/** @type {string} */ token) {
  const t = token.replace(AROUND, '');
  if (!t || !/[./]/.test(t)) return null;
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
  } catch {
    return null;
  }
}
/** A plain web address: no name or password in it (youtube.com@example.net is example.net), no odd port. */
const plain = (/** @type {URL} */ u) => (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password && !u.port;
const hostIn = (/** @type {URL} */ u) => u.hostname.toLowerCase().replace(/\.$/, '');

/** One token (no blanks) as a YouTube address. @returns {LinkResult} */
function readToken(token) {
  const u = addressOf(token);
  if (!u || !plain(u)) return { kind: 'not-youtube' };
  const host = hostIn(u);
  if (isShort(host)) {
    const m = /^\/([A-Za-z0-9_-]{11})\/?$/.exec(u.pathname);
    return m ? { kind: 'video', id: m[1] } : { kind: 'not-video' };
  }
  if (!isYouTube(host) && !isNoCookie(host)) return { kind: 'not-youtube' };
  if (isYouTube(host) && /^\/watch\/?$/.test(u.pathname)) {
    const v = u.searchParams.get('v');
    return v !== null && VIDEO_ID.test(v) ? { kind: 'video', id: v } : { kind: 'not-video' };
  }
  const m = PATH_ID.exec(u.pathname);
  if (m && (isYouTube(host) || u.pathname.startsWith('/embed/'))) return { kind: 'video', id: m[1] };
  return { kind: 'not-video' };
}

const cleaned = (/** @type {unknown} */ input) => String(input ?? '').slice(0, MAX_INPUT).replace(CONTROLS, ' ').replace(INVISIBLE, '').trim();

/**
 * The YouTube video a pasted text points at.
 * @param {unknown} input
 * @returns {LinkResult}
 */
export function readLink(input) {
  const text = cleaned(input);
  if (!text) return { kind: 'empty' };
  if (VIDEO_ID.test(text)) return { kind: 'video', id: text };
  let best = /** @type {LinkResult} */ ({ kind: 'not-youtube' });
  for (const token of text.split(/\s+/)) {
    const r = readToken(token);
    if (r.kind === 'video') return r;
    if (r.kind === 'not-video') best = r;
  }
  return best;
}

/**
 * The link alone, when a whole text is just one YouTube video link (the description box got a link instead of a
 * description): its id, else null. A bare id does not count here, since an 11-letter word is not a link.
 * @param {unknown} text
 */
export function onlyVideoLink(text) {
  const t = String(text ?? '').trim();
  if (!t || t.length > MAX_INPUT || /\s/.test(t) || VIDEO_ID.test(t)) return null;
  const r = readLink(t);
  return r.kind === 'video' ? r.id : null;
}

// --- posts, and the sites whose posts cannot be read ------------------------------------------------------------------------

// The shapes the server accepts (api/post.js checks them again; test/post.test.ts keeps the two the same).
/** An X post's id: a number of up to 20 digits. */
export const X_ID = /^[1-9]\d{0,19}$/;
/** A Bluesky post's key: 13 characters. */
export const RKEY = /^[2-7a-j][2-7a-z]{12}$/;
/** A Bluesky account's name (a domain name in lower case) and its permanent id. */
export const HANDLE = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const DID = /^did:(?:plc:[a-z2-7]{24}|web:(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?)$/;

const X_HOSTS = new Set(['x.com', 'twitter.com'].flatMap((h) => [h, `www.${h}`, `mobile.${h}`, `m.${h}`]));
const BLUESKY_HOSTS = new Set(['bsky.app', 'www.bsky.app']);
// /NAME/status/ID, /i/status/ID, /i/web/status/ID and the old /statuses/, with whatever X adds after it (/photo/1).
const X_POST = /^\/(?:i\/web|[A-Za-z0-9_]{1,20})\/status(?:es)?\/(\d+)(?:\/|$)/;
const BLUESKY_POST = /^\/profile\/([^/]+)\/post\/([^/]+)\/?$/;

/** Sites whose posts no program can read from outside: the person says what the post asks instead. `chat`: messages. */
const CLOSED = [
  { name: 'TikTok', hosts: ['tiktok.com'] },
  { name: 'Instagram', hosts: ['instagram.com', 'instagr.am'] },
  { name: 'Reddit', hosts: ['reddit.com', 'redd.it'] },
  { name: 'Discord', hosts: ['discord.com', 'discord.gg', 'discordapp.com'], chat: true },
  { name: 'Telegram', hosts: ['t.me', 'telegram.me', 'telegram.dog'], chat: true },
  { name: 'WhatsApp', hosts: ['whatsapp.com', 'wa.me'], chat: true },
  { name: 'Facebook', hosts: ['facebook.com', 'fb.com', 'fb.watch'] },
  { name: 'Threads', hosts: ['threads.net', 'threads.com'] },
  { name: 'Snapchat', hosts: ['snapchat.com'] },
  { name: 'Twitch', hosts: ['twitch.tv'] },
];
const under = (/** @type {string} */ host, /** @type {string} */ domain) => host === domain || host.endsWith(`.${domain}`);

/**
 * @typedef {{ platform: 'x', id: string } | { platform: 'bluesky', rkey: string, handle: string }
 *   | { platform: 'bluesky', rkey: string, did: string }} Post
 * @typedef {{ kind: 'video', id: string } | { kind: 'post', post: Post } | { kind: 'closed', name: string, chat: boolean }
 *   | { kind: 'not-video' } | { kind: 'not-post', name: 'X' | 'Bluesky' } | { kind: 'unknown-link' } | { kind: 'not-link' }
 *   | { kind: 'empty' }} Target
 */

/** One token (no blanks) as something Baitline can check, or why not. @returns {Target} */
function targetOf(/** @type {string} */ token) {
  const u = addressOf(token);
  if (!u) return { kind: 'not-link' };
  // "Password:1234" parses as an address of the kind "password:": only a real address on another scheme is a link.
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { kind: token.includes('://') ? 'unknown-link' : 'not-link' };
  const host = hostIn(u);
  if (!host.includes('.')) return { kind: 'not-link' }; // "and/or", "/status/1"
  if (!plain(u)) return { kind: 'unknown-link' };
  const video = readToken(token);
  if (video.kind === 'video' || video.kind === 'not-video') return video;
  if (X_HOSTS.has(host)) {
    const id = X_POST.exec(u.pathname)?.[1] ?? '';
    return X_ID.test(id) ? { kind: 'post', post: { platform: 'x', id } } : { kind: 'not-post', name: 'X' };
  }
  // X's short links say nothing about the post behind them, and Baitline does not follow them.
  if (host === 't.co') return { kind: 'not-post', name: 'X' };
  if (BLUESKY_HOSTS.has(host)) {
    const m = BLUESKY_POST.exec(u.pathname);
    let who = '';
    try {
      who = decodeURIComponent(m?.[1] ?? '').toLowerCase();
    } catch {
      /* not an account */
    }
    const rkey = m?.[2] ?? '';
    if (RKEY.test(rkey) && DID.test(who)) return { kind: 'post', post: { platform: 'bluesky', did: who, rkey } };
    if (RKEY.test(rkey) && HANDLE.test(who)) return { kind: 'post', post: { platform: 'bluesky', handle: who, rkey } };
    return { kind: 'not-post', name: 'Bluesky' };
  }
  const closed = CLOSED.find((c) => c.hosts.some((h) => under(host, h)));
  return closed ? { kind: 'closed', name: closed.name, chat: closed.chat === true } : { kind: 'unknown-link' };
}

/** When nothing in the text can be checked, the most helpful reason wins, not the first. */
const HELP = { 'not-link': 0, 'unknown-link': 1, 'not-post': 2, 'not-video': 2, closed: 3 };

/**
 * What a pasted text points at: the first video or post in it, else the best reason why there is none.
 * @param {unknown} input
 * @returns {Target}
 */
export function readTarget(input) {
  const text = cleaned(input);
  if (!text) return { kind: 'empty' };
  if (VIDEO_ID.test(text)) return { kind: 'video', id: text };
  let best = /** @type {Target} */ ({ kind: 'not-link' });
  for (const token of text.split(/\s+/)) {
    const r = targetOf(token);
    if (r.kind === 'video' || r.kind === 'post') return r;
    if (HELP[/** @type {keyof typeof HELP} */ (r.kind)] > HELP[/** @type {keyof typeof HELP} */ (best.kind)]) best = r;
  }
  return best;
}

/**
 * When a whole text is just one link the link box has something to say about (the description box got a link instead of a
 * description): a video, a post, or a site whose posts cannot be read. Else null: any other link is still a description,
 * which the signals can read (a file host, a shortener).
 * @param {unknown} input
 */
export function onlyTarget(input) {
  const t = String(input ?? '').trim();
  if (!t || t.length > MAX_INPUT || /\s/.test(t) || VIDEO_ID.test(t)) return null;
  const r = readTarget(t);
  return r.kind === 'video' || r.kind === 'post' || r.kind === 'closed' ? r : null;
}
