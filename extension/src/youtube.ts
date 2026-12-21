// YouTube URL helpers shared by the page bridge, the content script and the tests.
// Pure functions: no DOM and no chrome.* APIs.

/** Relative links on YouTube pages are resolved against this, so the result never depends on where a fixture runs. */
export const YOUTUBE = 'https://www.youtube.com/';

export function isYouTubeHost(host: string): boolean {
  const h = host.toLowerCase();
  return h === 'youtu.be' || h === 'youtube.com' || h.endsWith('.youtube.com');
}

/**
 * The id of the video on a watch page, or null anywhere else (home, search, channels, Shorts).
 * YouTube only puts ?v= on watch pages; Shorts use /shorts/<id> and are left out on purpose.
 */
export function watchVideoId(href: string): string | null {
  try {
    const u = new URL(href, YOUTUBE);
    if (u.pathname.startsWith('/shorts/')) return null;
    const v = u.searchParams.get('v');
    return v && /^[\w-]{6,32}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * The video a link in one of YouTube's lists leads to: a plain watch link on YouTube ("/watch?v=…"), or null for
 * anything else, a playlist or a mix ("&list=…": the tag is about one video, not the first of a list) and Shorts
 * included.
 */
export function listVideoId(href: string | null | undefined): string | null {
  if (!href) return null;
  try {
    const u = new URL(href, YOUTUBE);
    if (!isYouTubeHost(u.hostname) || u.pathname !== '/watch' || u.searchParams.has('list')) return null;
  } catch {
    return null;
  }
  return watchVideoId(href);
}

/** Parses an http(s) link; relative links resolve against base (pass null to require a full address). */
function parseHttp(href: string, base: string | null): URL | null {
  try {
    const u = base === null ? new URL(href) : new URL(href, base);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u : null;
  } catch {
    return null;
  }
}

/**
 * True for a link that leaves YouTube, directly or through YouTube's /redirect page (which is how YouTube writes
 * every outside link in descriptions and comments). Timestamps, hashtags, channels and other videos are left alone.
 */
export function isOutboundLink(href: string): boolean {
  const u = parseHttp(href, YOUTUBE);
  if (!u) return false;
  return !isYouTubeHost(u.hostname) || u.pathname === '/redirect';
}

/** Where an outbound link really leads: the q= target of a /redirect link, or the link itself. Null if unknown. */
export function linkTarget(href: string): URL | null {
  const u = parseHttp(href, YOUTUBE);
  if (!u) return null;
  if (!isYouTubeHost(u.hostname)) return u;
  if (u.pathname !== '/redirect') return null;
  const q = u.searchParams.get('q');
  return q ? parseHttp(q, null) : null;
}

/** The host a student would recognise ("mediafire.com"), without "www.". */
export function displayHost(url: URL): string {
  return url.hostname.replace(/^www\./, '').toLowerCase();
}

/** The comment id in a comment permalink (…&lc=<id>). Tells a recycled comment element from the one we marked. */
export function commentIdFromHref(href: string | null | undefined): string | null {
  if (!href) return null;
  try {
    return new URL(href, YOUTUBE).searchParams.get('lc');
  } catch {
    return null;
  }
}
