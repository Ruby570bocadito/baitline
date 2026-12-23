// Ways to disguise the words of a lure, for test/signals-heldout.test.ts and test/signals-designed.test.ts.
// DESIGNED are the tricks normalise() (src/signals.ts) was written to undo; HELD_OUT are disguises it was not designed
// around, to measure honestly how far it goes. A trick changes every run of 4 or more letters outside links (a link is
// left as it is, except by the trick that disguises links). Every character is written as an escape.
import { findLinks } from '../../src/defang.ts';

export type Trick = (text: string) => string;

const isLink = (token: string) => token.includes('/') || /[\p{L}\p{N}]\.\p{L}/u.test(token);
/** Applies f to every run of 4 or more letters of the tokens that are not links. */
export const words =
  (f: (word: string) => string): Trick =>
  (text) =>
    text.replace(/\S+/g, (token) => (isLink(token) ? token : token.replace(/\p{L}{4,}/gu, f)));
const eachLetter = (f: (c: string) => string) => (word: string) => [...word].map(f).join('');
const mapLetters = (map: Record<string, string>) => eachLetter((c) => map[c] ?? c);
const pairs = (from: string, to: string): Record<string, string> => Object.fromEntries([...from].map((c, i) => [c, [...to][i]]));

// --- the tricks normalise() undoes -----------------------------------------------------------------------------------
const styled = (upper: number, lower: number) =>
  eachLetter((c) => (/[A-Z]/.test(c) ? String.fromCodePoint(upper + c.charCodeAt(0) - 65) : /[a-z]/.test(c) ? String.fromCodePoint(lower + c.charCodeAt(0) - 97) : c));
// Cyrillic а е о с р х у і and А Е О С Р Х Н К М Т В, all in the fold table.
const CYRILLIC = pairs('aeocpxyiAEOCPXHKMTB', '\u0430\u0435\u043E\u0441\u0440\u0445\u0443\u0456\u0410\u0415\u041E\u0421\u0420\u0425\u041D\u041A\u041C\u0422\u0412');
// Small capitals ᴀ ʙ ᴄ ᴅ ᴇ ꜰ ɢ ʜ ɪ ᴊ ᴋ ʟ ᴍ ɴ ᴏ ᴘ ʀ ꜱ ᴛ ᴜ ᴠ ᴡ ʏ ᴢ (no q or x).
const SMALL_CAPS = pairs(
  'abcdefghijklmnoprstuvwyz',
  '\u1D00\u0299\u1D04\u1D05\u1D07\uA730\u0262\u029C\u026A\u1D0A\u1D0B\u029F\u1D0D\u0274\u1D0F\u1D18\u0280\uA731\u1D1B\u1D1C\u1D20\u1D21\u028F\u1D22',
);

export const DESIGNED: Record<string, Trick> = {
  'zero-width space inside each word': words((w) => {
    const c = [...w];
    return c[0] + '\u200B' + c.slice(1).join('');
  }),
  'Cyrillic look-alike letters': words(mapLetters(CYRILLIC)),
  'mathematical bold': words(styled(0x1d400, 0x1d41a)),
  fullwidth: words(styled(0xff21, 0xff41)),
  'small capitals': words(mapLetters(SMALL_CAPS)),
  'letters spaced out, words 3 spaces apart': (text) => words((w) => [...w].join(' '))(text.replace(/ /g, '   ')),
  'letters spaced out with dots': words((w) => [...w].join('.')),
  'struck through (U+0336)': words(eachLetter((c) => c + '\u0336')),
};

// --- disguises normalise() was not designed around -------------------------------------------------------------------
// Look-alike letters from scripts and blocks outside its fold table (Coptic, Lisu, Cherokee, IPA, APL, other Cyrillic
// and Armenian letters), none of which NFKC folds: ⍺ ᖯ ⲥ ꓒ ҽ ք ƍ Ꮒ ꭵ ⲕ ׀ rn ռ ⲟ ⲣ գ ⲅ ꮪ ⲧ ʋ ѵ ѡ ᕽ ỿ ꮓ, and Lisu capitals.
const OUTSIDE_TABLE: Record<string, string> = {
  ...pairs(
    'abcdefghiklnopqrstuvwxyz',
    '\u237A\u15AF\u2CA5\uA4D2\u04BD\u0584\u018D\u13C2\uAB75\u2C95\u05C0\u057C\u2C9F\u2CA3\u0563\u2C85\uABAA\u2CA7\u028B\u0475\u0461\u157D\u1EFF\uAB93',
  ),
  m: 'rn',
  ...pairs('ABCDEFGHIJKLMNOPRSTUVWXYZ', '\uA4EE\uA4D0\uA4DA\uA4D3\uA4F0\uA4DD\uA4D6\uA4E7\uA4F2\uA4D9\uA4D7\uA4E1\uA4DF\uA4E0\uA4F3\uA4D1\uA4E3\uA4E2\uA4D4\uA4F4\uA4E6\uA4EA\uA4EB\uA4EC\uA4DC'),
};
const VOWEL = /[aeiouAEIOU]/;
const LEET = pairs('aeiostAEIOST', '431057431057');
// In each link, the first a, e, o, c, p or i of its host becomes the Cyrillic letter that looks the same.
const HOST_LOOKALIKE = pairs('aeocpi', '\u0430\u0435\u043E\u0441\u0440\u0456');
const disguiseHost = (link: string) => {
  const host = /^(?:[a-z]+:\/\/)?([^/?#]*)/i.exec(link)!;
  const start = host[0].length - host[1].length;
  const at = host[1].search(/[aeocpi]/);
  return at < 0 ? link : link.slice(0, start + at) + HOST_LOOKALIKE[link[start + at]] + link.slice(start + at + 1);
};

export const HELD_OUT: Record<string, Trick> = {
  'a combining acute accent on every letter': words(eachLetter((c) => c + '\u0301')),
  'a combining acute accent on the vowels': words(eachLetter((c) => (VOWEL.test(c) ? c + '\u0301' : c))),
  'look-alike letters outside the fold table': words(mapLetters(OUTSIDE_TABLE)),
  'a look-alike letter in each link\u2019s host (words left alone)': (text) => {
    let out = '';
    let at = 0;
    for (const l of findLinks(text)) {
      if (l.start < at) continue;
      out += text.slice(at, l.start) + disguiseHost(text.slice(l.start, l.end));
      at = l.end;
    }
    return out + text.slice(at);
  },
  'an emoji in the middle of each word': words((w) => {
    const c = [...w];
    const half = c.length >> 1;
    return c.slice(0, half).join('') + '\u{1F525}' + c.slice(half).join('');
  }),
  'digits for letters (leetspeak)': words(mapLetters(LEET)),
  // A control: soft hyphens are invisible characters, which normalise() drops by design.
  'soft hyphens between the letters (designed for: a control)': words((w) => [...w].join('\u00AD')),
};

/** The trick that changes only the links, so the title stays as it is. */
export const ON_LINKS = 'a look-alike letter in each link\u2019s host (words left alone)';
type Video = { title: string; description: string };
type Scorer = (title: string, description: string) => { score: number };
const rewritten = (name: string, trick: Trick, v: Video, score: Scorer): number => score(name === ON_LINKS ? v.title : trick(v.title), trick(v.description)).score;
/** How many of the videos are still lures (2 or more signals), rewritten with each trick. */
export const stillLures = (tricks: Record<string, Trick>, videos: Video[], score: Scorer): Record<string, number> =>
  Object.fromEntries(Object.entries(tricks).map(([name, trick]) => [name, videos.filter((v) => rewritten(name, trick, v, score) >= 2).length]));
/** How many of the videos score more rewritten with a trick than as they are, for each trick that has any. */
export const gainers = (tricks: Record<string, Trick>, videos: Video[], score: Scorer): Record<string, number> => {
  const plain = videos.map((v) => score(v.title, v.description).score);
  return Object.fromEntries(Object.entries(tricks).map(([name, trick]) => [name, videos.filter((v, i) => rewritten(name, trick, v, score) > plain[i]).length] as const).filter(([, n]) => n > 0));
};
