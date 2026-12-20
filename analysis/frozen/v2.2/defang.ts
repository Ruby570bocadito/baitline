// Links found in lure videos must never be published in a clickable form.
// defang() turns https://evil.example/x into hxxps://evil[.]example/x.

const URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/gi;

export function defang(url: string): string {
  return url.replace(/^http/i, 'hxxp').replace(/\./g, '[.]');
}

export function defangText(text: string): string {
  return text.replace(URL_RE, (u) => defang(u));
}

export function extractUrls(text: string): string[] {
  return (text.match(URL_RE) ?? []).map((u) => u.replace(/[.,;:!?]+$/, ''));
}

/** Hostname without "www.", lower case. Returns null for anything that does not parse. */
export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
}

/** True if the string still contains something a browser or chat app would turn into a live link. */
export function hasLiveLink(text: string): boolean {
  return /\bhttps?:\/\//i.test(text);
}
