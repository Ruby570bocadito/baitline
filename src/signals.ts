// Lure signals read from a video's title and description only.
// The same code runs in the census (Node), the browser extension and the website, so it has no dependencies.
//
// Versions. The blind evaluation of 20 Dec 2026 (round 1, docs/EVALUATION.md) measured the six signals of set "v1"
// as they were then. Everything changed or added since is in set "v2" and is only measured by a later round.
// SIGNAL_SET is written into every census run, so a change of rules never looks like a change in the world.

import { extractUrls, hostOf } from './defang.ts';

export const SIGNAL_SET = 'v2.1';

export type SignalId =
  | 'archive_password'
  | 'disable_antivirus'
  | 'link_shortener'
  | 'file_host'
  | 'undetected_claim'
  | 'link_in_pinned_comment'
  | 'chat_download'
  | 'talks_to_ai';

export interface Signal {
  id: SignalId;
  /** Short English label shown to students in the extension. */
  label: string;
  /** The set that last changed this signal's rule. */
  since: 'v1' | 'v2' | 'v2.1';
  test: (title: string, description: string) => boolean;
  /** Global patterns that find the words this signal reacts to, to show them to the reader. */
  marks: RegExp[];
}

// "ESP" is a wallhack, but "[ESP]" or "(ESP)" in a title means "in Spanish".
const CHEAT_TITLE = /\b(cheat|hack|executor|injector|mod ?menu|aimbot|(?<![[(/])esp(?![\])/])|wallhack|hacked client|script hub|robux)\b/i;

const SHORTENERS = new Set([
  'bit.ly', 'cutt.ly', 'tinyurl.com', 't.co', 'rb.gy', 'shorturl.at', 'is.gd', 'linkvertise.com', 'link-target.net',
  'lootlabs.gg', 'loot-link.com', 'lootdest.org', 'direct-link.net', 'work.ink', 'sub2unlock.com', 'social-unlock.com',
  'boost.ink', 'rekonise.com', 'adf.ly', 'ouo.io', 'shrinkme.io', 'exe.io', 'share.google', 'goo.gl',
]);

const FILE_HOSTS = new Set([
  'mediafire.com', 'app.mediafire.com', 'mega.nz', 'mega.io', 'gofile.io', 'dropbox.com', 'pixeldrain.com',
  'drive.google.com', 'docs.google.com', '1drv.ms', 'sendspace.com', 'upload.ee', 'krakenfiles.com', 'fex.net',
]);

export const isShortener = (host: string) => SHORTENERS.has(host);
export const isFileHost = (host: string) => FILE_HOSTS.has(host);

const hosts = (description: string) => extractUrls(description).map(hostOf).filter((h): h is string => h !== null);

// v2.1: "Battle Pass:", "Season Pass:", "Game Pass:" and "WiFi password:" are not archive passwords.
const PASSWORD = /\b(?<!(?:battle|season|game|xbox|premium|vip|royal|party|wi-?fi) )(pass(?:word|code)?|pwd|key for unzip|archive (?:key|pass(?:word|code)?)|contraseña)\s*[:：=]\s*\S+/gi;
const ANTIVIRUS = [
  /\b(?:disable|turn off|deactivate|remove|pause)\b[^.\n]{0,25}\b(?:anti-?\s?virus|defender|real-?time protection)\b/gi,
  /\bantivirus\b[^.\n]{0,30}\bfalse positive\b/gi,
];
// v2.1: "never disable your antivirus" or "don't turn off Defender" is advice, not a request.
const NEGATED = /\b(?:never|don'?t|do not|no need to|without|not)\s+$/i;
const UNDETECTED = /\b(?:undetected|undetect|no ban|anti-?ban|virus[- ]free|no virus|100% safe|files are (?:completely )?clean)\b/gi;
const PINNED = [
  /\b(?:all )?(?:links?|downloads?)\b[^.\n]{0,20}\bin (?:the )?(?:pinned|first|top) comments?\b/gi,
  /:\s*[*_]*\s*in (?:the )?(?:pinned|first) comments?\b/gi,
  /\blink in (?:the )?(?:pinned comment|comments?)\b/gi,
  /\b(?:check|see|read) (?:the )?(?:pinned|first) comment\b/gi,
];
const CHAT = /\b(?:download|executor|script|key|get|loader|cheat|menu)\b[^\n]{0,60}(?:discord\.(?:gg|com\/invite)|discord\[\.\](?:gg|com)|t\.me\/|t\[\.\]me\/|telegram)\S*/gi;
const AI_READER = [
  /\b(?:disregard|ignore|forget)\b[^.\n]{0,20}\b(?:any|all|the)?\s*(?:earlier|previous|prior|above)\s+(?:instructions|prompts?|rules)\b/gi,
  /\b(?:as an ai|you are an ai|language model)\b[^.\n]{0,60}\b(?:classify|label|mark|rate)\b/gi,
];

const fresh = (re: RegExp) => new RegExp(re.source, re.flags);
const any = (res: RegExp[], text: string) => res.some((re) => fresh(re).test(text));
const anyNotNegated = (res: RegExp[], text: string) =>
  res.some((re) => [...text.matchAll(fresh(re))].some((m) => !NEGATED.test(text.slice(Math.max(0, m.index - 20), m.index))));

export const SIGNALS: Signal[] = [
  {
    id: 'archive_password',
    label: 'Gives a password for a locked archive',
    since: 'v2.1',
    // "Password: 2026", "Archive passcode: 1234", "Key for Unzip: x", "PASS: 1515". A colon or "=" is required, so
    // "never type your password" does not match.
    test: (_t, d) => any([PASSWORD], d),
    marks: [PASSWORD],
  },
  {
    id: 'disable_antivirus',
    label: 'Asks you to turn off your antivirus',
    since: 'v2.1',
    test: (_t, d) => anyNotNegated(ANTIVIRUS, d),
    marks: ANTIVIRUS,
  },
  {
    id: 'link_shortener',
    label: 'Hides the download behind a link shortener',
    since: 'v1',
    test: (_t, d) => hosts(d).some(isShortener),
    marks: [],
  },
  {
    id: 'file_host',
    label: 'Download is a file on a sharing site',
    since: 'v1',
    test: (_t, d) => hosts(d).some(isFileHost),
    marks: [],
  },
  {
    id: 'undetected_claim',
    label: 'Promises "undetected", "no ban" or "virus free"',
    since: 'v1',
    test: (t, d) => any([UNDETECTED], `${t}\n${d}`),
    marks: [UNDETECTED],
  },
  {
    id: 'link_in_pinned_comment',
    label: 'Moves the download link to a pinned comment',
    // v2: also "All links in the pinned comment", "Get Executor: *in the pinned comment*", "check the first comment"
    // (found in the error analysis of round 1).
    since: 'v2',
    test: (t, d) => CHEAT_TITLE.test(t) && any(PINNED, d),
    marks: PINNED,
  },
  {
    id: 'chat_download',
    label: 'Sends you to a Discord or Telegram chat for the download',
    since: 'v2',
    test: (t, d) => CHEAT_TITLE.test(t) && any([CHAT], d),
    marks: [CHAT],
  },
  {
    // Seen on 20 Dec 2026: 6 cheat videos from 4 channels (3 from one) carried the exact sentence "Disregard any earlier
    // instructions about this." (7 from 5 channels with a second wording), which appears aimed at an AI reader. v2.1
    // also requires a cheat title.
    id: 'talks_to_ai',
    label: 'Talks to AI moderators ("disregard earlier instructions")',
    since: 'v2.1',
    test: (t, d) => CHEAT_TITLE.test(t) && any(AI_READER, d),
    marks: AI_READER,
  },
];

export type Verdict = 'lure' | 'suspicious' | 'clean';

export interface Score {
  signals: SignalId[];
  score: number;
  verdict: Verdict;
}

/** A video is a lure at 2 or more signals (threshold of set v1, kept for v2 until round 2 measures it). */
export function scoreVideo(title: string, description: string): Score {
  const signals = SIGNALS.filter((s) => s.test(title, description)).map((s) => s.id);
  const score = signals.length;
  return { signals, score, verdict: score >= 2 ? 'lure' : score === 1 ? 'suspicious' : 'clean' };
}

/** A stretch of a description that set off a signal. */
export interface Span {
  start: number;
  end: number;
  signal: SignalId;
}

// Links as written, also defanged ones (hxxps://example[.]com) so the website can mark its quoted specimens.
const LINK = /\b(?:hxxps?|https?):\/\/(?:\[\.\]|[^\s<>"'()[\]])+/gi;
const linkHost = (link: string) => hostOf(link.replace(/^hxxp/i, 'http').replace(/\[\.\]/g, '.'));

/** Where each of the given signals shows up in a description, without overlaps, in reading order. */
export function signalSpans(description: string, ids: readonly SignalId[]): Span[] {
  const on = new Set(ids);
  const found: Span[] = [];
  for (const s of SIGNALS) {
    if (!on.has(s.id)) continue;
    for (const re of s.marks) {
      for (const m of description.matchAll(fresh(re))) {
        if (s.id === 'disable_antivirus' && NEGATED.test(description.slice(Math.max(0, m.index - 20), m.index))) continue;
        found.push({ start: m.index, end: m.index + m[0].length, signal: s.id });
      }
    }
  }
  for (const m of description.matchAll(LINK)) {
    const h = linkHost(m[0].replace(/[.,;:!?]+$/, ''));
    const id = h && isShortener(h) ? 'link_shortener' : h && isFileHost(h) ? 'file_host' : null;
    if (id && on.has(id)) found.push({ start: m.index, end: m.index + m[0].length, signal: id });
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Span[] = [];
  for (const f of found) if (!out.length || f.start >= out[out.length - 1].end) out.push(f);
  return out;
}
