// The facts the optional "Explain it to me" may send to /api/explain, and the builders that make them from what a page
// already knows. Every value comes from a fixed list (the same lists as api/explain.js, which test/explain.test.ts keeps
// equal): a title, a description, a file, a file name or anything typed can never get in, because nothing here copies a
// string that is not on a list.

const FILE_SIGNS = [
  'disguised', 'double-ext', 'rtlo', 'hidden-chars', 'spaces', 'tricky-inside', 'outside',
  'program', 'script', 'shortcut', 'shortcut-runs', 'shortcut-url', 'shortcut-minimized', 'shortcut-padded', 'installer', 'disk', 'sfx',
  'locked', 'names-hidden', 'program-inside', 'runner-inside', 'archive-inside', 'disk-inside',
  'inflated', 'inflated-inside', 'big-overlay', 'packed', 'indicators',
  'unsigned', 'signed', 'cut', 'list-packed', 'too-big',
];
const FILE_WORDS = [
  'login-data', 'browser-key', 'cookies', 'web-data', 'firefox', 'browser-folders', 'discord-token', 'telegram-session',
  'roblox-cookie', 'steam-session', 'minecraft', 'wallets', 'wallet-extensions', 'discord-webhook', 'telegram-bot',
  'defender-off', 'downloads', 'hidden-run',
];

export const LISTS = Object.freeze({
  lang: Object.freeze(['en', 'es']),
  context: Object.freeze(['video', 'file']),
  ageBand: Object.freeze(['under13', '13to17', 'adult']),
  signals: Object.freeze(['run_command', 'fake_release', 'archive_password', 'disable_antivirus', 'link_shortener', 'file_host', 'undetected_claim', 'link_in_pinned_comment', 'chat_download', 'talks_to_ai', 'bait_title', 'download_link']),
  fileIndicators: Object.freeze([...FILE_SIGNS, ...FILE_WORDS]),
  ranIt: Object.freeze(['yes', 'no', 'unsure']),
  device: Object.freeze(['own', 'family', 'school']),
  accounts: Object.freeze(['discord', 'roblox', 'epic', 'steam', 'google', 'email', 'cards', 'other']),
  since: Object.freeze(['minutes', 'hours', 'days', 'unknown']),
});

/** The ids /check may pass as fileIndicators: its signs (web/src/check/text.js T.signs) and its indicator words
 *  (web/src/check/indicators.js INDICATORS). */
export const FILE_INDICATORS = LISTS.fileIndicators;

const pick = (v, list) => (typeof v === 'string' && list.includes(v) ? v : undefined);
/** The listed strings of an array (ids, or objects with an id), each once, in the list's order. */
const pickAll = (v, list) => {
  const ids = Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? x.id : x)) : [];
  return list.filter((x) => ids.includes(x));
};

/**
 * A new object with only the facts the server accepts, or null when a required one is missing. Values that are not on
 * a list are dropped, never passed on.
 * @param {any} input
 * @returns {null | Record<string, any>}
 */
export function cleanFacts(input) {
  if (!input || typeof input !== 'object') return null;
  const lang = pick(input.lang, LISTS.lang);
  const context = pick(input.context, LISTS.context);
  const ageBand = pick(input.ageBand, LISTS.ageBand);
  if (!lang || !context || !ageBand) return null;
  /** @type {Record<string, any>} */
  const out = { lang, context, ageBand, signals: pickAll(input.signals, LISTS.signals) };
  if (context === 'video') out.offersDownload = input.offersDownload === true;
  else out.fileIndicators = pickAll(input.fileIndicators, LISTS.fileIndicators);
  for (const k of /** @type {const} */ (['ranIt', 'device', 'since'])) {
    const v = pick(input[k], LISTS[k]);
    if (v) out[k] = v;
  }
  if (Array.isArray(input.accounts)) out.accounts = pickAll(input.accounts, LISTS.accounts);
  return out;
}

/** The facts of a video checked by Baitline's rules (src/signals.ts); offersDownload as the extension decides it
 *  (offersDownload() in extension/src/logic.ts). */
export const videoFacts = (/** @type {{ signals: readonly string[], offersDownload: boolean }} */ v) => ({
  context: 'video',
  signals: pickAll(v.signals, LISTS.signals),
  offersDownload: v.offersDownload === true,
});

/**
 * /check's four answers (web/src/check/steps.js CHOICES) in the server's words. "I only unzipped it" is "no": nothing from
 * inside was opened. "More than a week ago" is "days" (the server's longest span, "days ago or longer").
 * @param {{ ran?: string, where?: string, accounts?: string[], when?: string } | null | undefined} a
 */
export function fromCheckAnswers(a) {
  if (!a) return {};
  const RAN = { yes: 'yes', zip: 'no', no: 'no', unsure: 'unsure' };
  const WHEN = { hour: 'minutes', today: 'hours', days: 'days', week: 'days' };
  /** @type {Record<string, any>} */
  const out = {};
  if (typeof a.ran === 'string' && Object.hasOwn(RAN, a.ran)) out.ranIt = RAN[/** @type {keyof typeof RAN} */ (a.ran)];
  const device = pick(a.where, LISTS.device);
  if (device) out.device = device;
  if (Array.isArray(a.accounts)) out.accounts = pickAll(a.accounts, LISTS.accounts);
  if (typeof a.when === 'string' && Object.hasOwn(WHEN, a.when)) out.since = WHEN[/** @type {keyof typeof WHEN} */ (a.when)];
  return out;
}

/**
 * The facts of a file checked by /check: its signs and indicator words (ids, or the objects summary.js and analyze.js
 * return, which carry an id), the video's signals if the page has them, and the four answers if they were given.
 * @param {{ signs?: any[], indicators?: any[], signals?: string[], answers?: any }} f
 */
export const fileFacts = (f) => ({
  context: 'file',
  fileIndicators: pickAll([...(f.signs ?? []), ...(f.indicators ?? [])], LISTS.fileIndicators),
  signals: pickAll(f.signals, LISTS.signals),
  ...fromCheckAnswers(f.answers),
});
