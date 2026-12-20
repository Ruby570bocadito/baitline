// Links found in lure videos must never be published in a clickable form.
// defang() turns https://evil.example/x into hxxps://evil[.]example/x.

const URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/gi;

export function defang(url: string): string {
  return url.replace(/^http/i, 'hxxp').replace(/\./g, '[.]');
}

export function defangText(text: string): string {
  return text.replace(URL_RE, (u) => defang(u));
}

const trimEnd = (link: string) => link.replace(/[.,;:!?]+$/, '');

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
  for (const m of text.matchAll(BARE_LINK)) {
    const link = trimEnd(m[0]);
    if (found.some((f) => !f.bare && m.index < f.end && m.index + link.length > f.start)) continue; // part of a full link
    found.push({ start: m.index, end: m.index + link.length, url: `https://${link}`, bare: true });
  }
  return found.sort((a, b) => a.start - b.start);
}

/** The addresses of findLinks(): full links as written, links without a scheme with "https://" added. The signals read these. */
export const extractLinks = (text: string): string[] => findLinks(text).map((l) => l.url);

/** Hostname in lower case, without "www." or a final dot ("mediafire.com." is mediafire.com). Null if it does not parse. */
export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/\.+$/, '').replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** True if the string still contains something a browser or chat app would turn into a live link. */
export function hasLiveLink(text: string): boolean {
  return /\bhttps?:\/\//i.test(text);
}
