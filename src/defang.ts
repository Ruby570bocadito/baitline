// Links found in lure videos must never be published in a clickable form.
// defang() turns https://evil.example/x into hxxps://evil[.]example/x.

const URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/gi;

export function defang(url: string): string {
  return url.replace(/^http/i, 'hxxp').replace(/\./g, '[.]');
}

export function defangText(text: string): string {
  return text.replace(URL_RE, (u) => defang(u));
}

/** A link without the punctuation that ends the sentence after it. A loop, not /[.,;:!?]+$/: that pattern takes
 *  quadratic time on a link with a long run of dots inside it. */
export function trimEnd(link: string): string {
  let end = link.length;
  while (end > 0 && '.,;:!?'.includes(link[end - 1])) end--;
  return end === link.length ? link : link.slice(0, end);
}

/** A host name without its final dots ("mediafire.com." is mediafire.com), in linear time like trimEnd. */
export function trimDots(host: string): string {
  let end = host.length;
  while (end > 0 && host[end - 1] === '.') end--;
  return end === host.length ? host : host.slice(0, end);
}

/** Every http(s) link written in full, as written (without trailing punctuation). The census keeps these as destinations. */
export function extractUrls(text: string): string[] {
  return (text.match(URL_RE) ?? []).map(trimEnd);
}

// A link written without a scheme: "mediafire.com/file/…", "www.cutt.ly/abc", "mega.nz./folder/…". YouTube turns these
// into links too, so a lure can drop "https://" and stay just as clickable. A path is required ("ft.Broke" or "v1.2" are
// not links), and a token glued to a word, an address (@), a dotted name or a longer link is not one.
const BARE_LINK = /(?<![\p{L}\p{N}_@./:-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\.?\/[^\s<>"')\]]*/giu;

/** A link found in a text: where it is, and its address ("https://" added when it was written without a scheme). */
export interface FoundLink {
  start: number;
  end: number;
  url: string;
  /** Written without "http://" or "https://". */
  bare: boolean;
}

/** Every link in a text, written in full or without a scheme, in reading order. Nothing is visited or resolved. */
export function findLinks(text: string): FoundLink[] {
  const found: FoundLink[] = [];
  for (const m of text.matchAll(URL_RE)) {
    const link = trimEnd(m[0]);
    found.push({ start: m.index, end: m.index + link.length, url: link, bare: false });
  }
  // Full links come in order and never overlap, and so do links without a scheme: one pass finds the full link a bare
  // one is part of (checking every full link for every bare one took quadratic time on thousands of links).
  const full = found.length;
  let k = 0;
  for (const m of text.matchAll(BARE_LINK)) {
    const link = trimEnd(m[0]);
    const end = m.index + link.length;
    while (k < full && found[k].end <= m.index) k++;
    if (k < full && found[k].start < end) continue; // part of a full link
    found.push({ start: m.index, end, url: `https://${link}`, bare: true });
  }
  return found.sort((a, b) => a.start - b.start);
}

/** The addresses of findLinks(): full links as written, links without a scheme with "https://" added. The signals read these. */
export const extractLinks = (text: string): string[] => findLinks(text).map((l) => l.url);

/** Hostname in lower case, without "www." or a final dot ("mediafire.com." is mediafire.com). Null if it does not parse. */
export function hostOf(url: string): string | null {
  try {
    return trimDots(new URL(url).hostname.toLowerCase()).replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** True if the string still contains something a browser or chat app would turn into a live link. */
export function hasLiveLink(text: string): boolean {
  return /\bhttps?:\/\//i.test(text);
}
