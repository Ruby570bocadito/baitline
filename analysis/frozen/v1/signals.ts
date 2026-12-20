// Lure signals read from a video's title and description only.
// The same code runs in the census (Node) and in the browser extension, so it has no dependencies.

import { extractUrls, hostOf } from './defang.ts';

export type SignalId =
  | 'archive_password'
  | 'disable_antivirus'
  | 'link_shortener'
  | 'file_host'
  | 'undetected_claim'
  | 'link_in_pinned_comment';

export interface Signal {
  id: SignalId;
  /** Short English label shown to students in the extension. */
  label: string;
  test: (title: string, description: string) => boolean;
}

const CHEAT_TITLE = /\b(cheat|hack|executor|injector|mod ?menu|aimbot|esp|wallhack|hacked client|script hub|robux)\b/i;

const SHORTENERS = new Set([
  'bit.ly', 'cutt.ly', 'tinyurl.com', 't.co', 'rb.gy', 'shorturl.at', 'is.gd', 'linkvertise.com', 'link-target.net',
  'lootlabs.gg', 'loot-link.com', 'lootdest.org', 'direct-link.net', 'work.ink', 'sub2unlock.com', 'social-unlock.com',
  'boost.ink', 'rekonise.com', 'adf.ly', 'ouo.io', 'shrinkme.io', 'exe.io', 'share.google', 'goo.gl',
]);

const FILE_HOSTS = new Set([
  'mediafire.com', 'app.mediafire.com', 'mega.nz', 'mega.io', 'gofile.io', 'dropbox.com', 'pixeldrain.com',
  'drive.google.com', 'docs.google.com', '1drv.ms', 'sendspace.com', 'upload.ee', 'krakenfiles.com', 'fex.net',
]);

const hosts = (description: string) => extractUrls(description).map(hostOf).filter((h): h is string => h !== null);

export const SIGNALS: Signal[] = [
  {
    id: 'archive_password',
    label: 'Gives a password for a locked archive',
    // "Password: 2026", "Archive passcode: 1234", "Key for Unzip: x", "PASS: 1515".
    // A colon or "=" is required, so "never type your password" does not match.
    test: (_t, d) => /\b(pass(word|code)?|pwd|key for unzip|archive (key|pass(word|code)?)|contraseña)\s*[:：=]\s*\S+/i.test(d),
  },
  {
    id: 'disable_antivirus',
    label: 'Asks you to turn off your antivirus',
    test: (_t, d) =>
      /\b(disable|turn off|deactivate|remove|pause)\b[^.\n]{0,25}\b(anti-?\s?virus|defender|real-?time protection)\b/i.test(d) ||
      /\bantivirus\b[^.\n]{0,30}\bfalse positive\b/i.test(d),
  },
  {
    id: 'link_shortener',
    label: 'Hides the download behind a link shortener',
    test: (_t, d) => hosts(d).some((h) => SHORTENERS.has(h)),
  },
  {
    id: 'file_host',
    label: 'Download is a file on a sharing site',
    test: (_t, d) => hosts(d).some((h) => FILE_HOSTS.has(h)),
  },
  {
    id: 'undetected_claim',
    label: 'Promises "undetected", "no ban" or "virus free"',
    test: (t, d) => /\b(undetected|undetect|no ban|anti-?ban|virus[- ]free|no virus|100% safe|files are (completely )?clean)\b/i.test(`${t}\n${d}`),
  },
  {
    id: 'link_in_pinned_comment',
    label: 'Moves the download link to a pinned comment',
    test: (t, d) => /\blink in (the )?(pinned comment|comments?)\b/i.test(d) && CHEAT_TITLE.test(t),
  },
];

export type Verdict = 'lure' | 'suspicious' | 'clean';

export interface Score {
  signals: SignalId[];
  score: number;
  verdict: Verdict;
}

/** A video is a lure at 2 or more signals. Threshold set on the hand-labelled sample of 20 Dec 2026 (30/30). */
export function scoreVideo(title: string, description: string): Score {
  const signals = SIGNALS.filter((s) => s.test(title, description)).map((s) => s.id);
  const score = signals.length;
  return { signals, score, verdict: score >= 2 ? 'lure' : score === 1 ? 'suspicious' : 'clean' };
}
