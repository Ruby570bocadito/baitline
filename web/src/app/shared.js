// What reached the phone page (/app): the title, text and address an app hands over when the student taps Share and picks
// Baitline, or whatever was pasted. Apps fill the three in their own way (YouTube puts the link in `text`, a browser in
// `url`, a chat the whole message), so all three are read together, here in the page. Only the id of a video or a post ever
// leaves the phone, and page.js is what sends it (../video/client.js).
import { defang, findLinks, hostOf } from '../../../src/defang.ts';
import { readText, MAX_TEXT } from '../abismo/lib/read-text.js';
import { MAX_INPUT, readTarget } from '../video/link.js';

const RANK = { clean: 0, suspicious: 1, lure: 2 };
/** A web address, as it appears in a sentence. */
const LINK = /\b(?:https?|hxxps?):\/\/\S+/gi;
/** A text without its links, with or without "https://". */
function unlinked(/** @type {string} */ text) {
  let out = '';
  let at = 0;
  for (const l of findLinks(text)) {
    out += `${text.slice(at, l.start)} `;
    at = l.end;
  }
  return (out + text.slice(at)).replace(LINK, ' ');
}

/** The name of a video, out of what is written around it: Watch "Name" on YouTube, or Name - YouTube. */
const titleOf = (/** @type {string} */ line) => /^[^"“«]{0,24}["“«](.+)["”»] \p{L}{1,4} YouTube\.?$/u.exec(line)?.[1] ?? line.replace(/ [-–|] YouTube$/, '');

/**
 * What it is, and what its own words say:
 *   target   what the first link in it that Baitline can check points at, or why there is none (../video/link.js)
 *   words    the reading of its words by the census's rules (../abismo/lib/read-text.js), done here; null when there is
 *            nothing but the link of a video, a post or a site whose posts nobody can read
 *   says     the first line of those words, for the card
 *   host     where a link that is none of those leads, defanged: a file host is a sign by itself
 * @param {{ title?: string, text?: string, url?: string }} parts
 */
export function readShared({ title = '', text = '', url = '' }) {
  // The link first: a long message must not push it out of what readTarget() reads.
  const links = `${url} ${text} ${title}`.match(LINK) ?? [];
  const target = readTarget([url, ...links, text, title].filter(Boolean).join('\n').slice(0, MAX_INPUT));
  const page = target.kind === 'unknown-link';
  // The title of a shared page is often the start of its text: said once.
  const body = [text.includes(title) ? '' : title, text, page && !text.includes(url) ? url : ''].filter(Boolean).join('\n').slice(0, MAX_TEXT);
  const says = titleOf(unlinked(body).split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).find((l) => /\p{L}{2}/u.test(l)) ?? '');
  const host = page ? defang(hostOf(findLinks(body)[0]?.url ?? '') ?? '') : '';
  return { target, words: says || page ? readText(body) : null, says, host };
}

/** Whether the words that came with a link say more than the check of the link did: the answer with more signs is shown. */
export const wordsSayMore = (/** @type {{ verdict: string } | null} */ words, /** @type {string | undefined} */ verdict) =>
  !!words && RANK[/** @type {keyof typeof RANK} */ (words.verdict)] > (RANK[/** @type {keyof typeof RANK} */ (verdict)] ?? 0);

/** A title or a first line cut to fit the card, at a space when there is one. */
export function short(/** @type {string} */ s, max = 84) {
  const t = s.replace(/\s+/g, ' ').trim();
  if ([...t].length <= max) return t;
  const cut = [...t].slice(0, max - 1).join('');
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–-]+$/, '')}…`;
}
