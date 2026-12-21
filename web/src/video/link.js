// What a pasted text points at, for "Check a YouTube link": the id of one YouTube video, or why there is none. The page
// sends only that id to /api/video (client.js), never the link: YouTube's "si" sharing code, a time or a playlist stay
// in the browser. Nothing here opens or resolves anything; the text is only read. No imports, so the tests run it in
// Node as it is.
//
// A video, from any of these (with or without https://, www. or extra parameters, in any order):
//   youtube.com/watch?v=ID   m.youtube.com/watch?v=ID   music.youtube.com/watch?v=ID   youtu.be/ID
//   youtube.com/shorts/ID   youtube.com/live/ID   youtube.com/embed/ID   youtube-nocookie.com/embed/ID   youtube.com/v/ID
// or the bare 11-character id. A link may sit inside other text ("Look at this: https://youtu.be/ID"): the first one
// that is a video counts. Other YouTube pages (a channel, a playlist, a search) are "not-video"; any other site, and a
// YouTube-looking host on another domain (youtube.com.example.net), is "not-youtube".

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

/** One token (no blanks) as a YouTube address. @returns {LinkResult} */
function readToken(token) {
  const t = token.replace(AROUND, '');
  if (!t || !/[./]/.test(t)) return { kind: 'not-youtube' };
  let u;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
  } catch {
    return { kind: 'not-youtube' };
  }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password || u.port) return { kind: 'not-youtube' };
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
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

/**
 * What a pasted text points at.
 * @param {unknown} input
 * @returns {LinkResult}
 */
export function readLink(input) {
  const text = String(input ?? '').slice(0, MAX_INPUT).replace(CONTROLS, ' ').replace(INVISIBLE, '').trim();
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
