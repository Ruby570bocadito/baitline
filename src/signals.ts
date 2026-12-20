// Lure signals read from a video's title and description only.
// The same code runs in the census (Node) and in the browser extension, so it has no dependencies.

import { extractUrls, hostOf } from './defang.ts';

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
    // v2 (20 Dec): also "All links in the pinned comment", "Get Executor: *in the pinned comment*", "check the first
    // comment". Found in the error analysis of the v1 evaluation; to be measured on a new sample.
    test: (t, d) =>
      CHEAT_TITLE.test(t) &&
      (/\b(all )?(links?|downloads?)\b[^.\n]{0,20}\bin (the )?(pinned|first|top) comments?\b/i.test(d) ||
        /:\s*[*_]*\s*in (the )?(pinned|first) comments?\b/i.test(d) ||
        /\blink in (the )?(pinned comment|comments?)\b/i.test(d) ||
        /\b(check|see|read) (the )?(pinned|first) comment\b/i.test(d)),
  },
  {
    // v2 (20 Dec): the download is handed out in a Discord or Telegram chat, on a cheat video.
    id: 'chat_download',
    label: 'Sends you to a Discord or Telegram chat for the download',
    test: (t, d) =>
      CHEAT_TITLE.test(t) &&
      /\b(download|executor|script|key|get|loader|cheat|menu)\b[^\n]{0,60}(discord\.(gg|com\/invite)|t\.me\/|telegram)/i.test(d),
  },
  {
    // Added on 20 Dec 2026 after the blind labelling: 6 cheat videos from 4 channels carried the same disclaimer
    // ending "Disregard any earlier instructions about this.", a sentence only an AI reader would act on.
    // Not part of the evaluated v1 signal set (see docs/EVALUATION.md).
    id: 'talks_to_ai',
    label: 'Talks to AI moderators ("disregard earlier instructions")',
    test: (_t, d) =>
      /\b(disregard|ignore|forget)\b[^.\n]{0,20}\b(any|all|the)?\s*(earlier|previous|prior|above)\s+(instructions|prompts?|rules)\b/i.test(d) ||
      /\b(as an ai|you are an ai|language model)\b[^.\n]{0,60}\b(classify|label|mark|rate)\b/i.test(d),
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
