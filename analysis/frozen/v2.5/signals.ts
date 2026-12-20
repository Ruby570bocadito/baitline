// Lure signals read from a video's title and description only.
// The same code runs in the census (Node), the browser extension and the website, so it has no dependencies.
//
// Versions. The blind evaluation of 20 Dec 2026 (round 1, docs/EVALUATION.md) measured the six signals of set "v1"
// as they were then. Everything changed or added since is only measured by a later round:
//   v2    two new signals (chat_download, talks_to_ai) and more pinned-comment wordings (round-1 error analysis).
//   v2.1  guards: Battle/Season/Game Pass and Wi-Fi passwords, advice not to turn the antivirus off, "[ESP]" tags, the
//         AI sentence only on cheat titles.
//   v2.2  Spanish: every signal also reads Spanish ("Contraseña del archivo: 1234", "desactiva el antivirus", "link en
//         el comentario fijado", "indetectable"...), with Spanish guards ("no desactives", "contraseña del wifi", a
//         private room's password, "| ESP" tags) and Spanish cheat words in the title gate ("ejecutor", "inyector",
//         "mod menú"), which also takes the plurals Spanish titles borrow ("HACKS", "CHEATS"). From the Spanish premise
//         check of 20 Dec 2026; ids, labels and the threshold are unchanged.
//   v2.3  links a lure writes another way: without "https://" ("gofile.io/d/…"), on a subdomain of a listed host
//         ("download9999.mediafire.com"), with a final dot ("cutt.ly./…"), and Discord invites on discordapp.com. From
//         the engineering review of 20 Dec 2026: on the two runs with a raw export it turns 8 verdicts of 1,999 from
//         suspicious to lure (5 distinct census videos, every one a link written without a scheme; the 2 of them in the
//         blind sample were labelled lure by both annotators) and changes no control video.
//   v2.4  no rule changes: every signal also reads the text the way a person sees it (normalise(), below): invisible
//         characters dropped, compatibility forms (NFKC: fullwidth, bold and other styled letters), look-alike letters
//         (Cyrillic or Greek in a Latin word or line, small capitals) and decorations (struck or underlined letters)
//         folded, and letters spaced out to dodge filters joined ("p a s s w o r d"); the link signals also see links
//         written with invisible characters or another script's full stop ("gofile。io/…"). A signal counts if it fires
//         on the text as written or as read, so nothing v2.3 caught is lost, except where a guard now reads other
//         apostrophes, dashes and spaces ("Don’t disable your antivirus" is advice, as "Don't" was). From the evasion
//         review of 20 Dec 2026: on the two runs with a raw export (1,214 distinct videos, 785 of them in both runs,
//         so 1,999 rows) it changes no verdict and no signal (test/signals-evasion.test.ts checks it where the exports
//         are). Rewritten with any one of these tricks (links left alone), all 204 distinct lures of those runs are
//         still flagged, where v2.3 flags 1 to 28 (first said as "357 of 357": the rows, counting 153 lures twice).
//         That checks the normaliser against the tricks it undoes, not a determined evader: with disguises it was not
//         written for, 12 or 13 of the 204 are still flagged (test/signals-heldout.test.ts).
//   v2.5  no rule changes: the guards read both versions of the text too, and no text takes more than linear time.
//         A signal counted when a reading set it off and that reading's guard let it through, so a guard disguised in
//         the text as written went unread: "Bat\u200Btle Pass: 950", "Don\u200B't disable your antivirus",
//         "N E V E R disable antivirus", a title "Valorant [\u200BESP\u200B]" set signals off. Now a guard that holds
//         in either reading, at the place that stands for the match there, turns the match down. And hostile text froze
//         the reader: scoring 100,000 characters of a letter and its combining marks took 326 s, a title of blanks and
//         line breaks 80 s, a link with a run of dots 40 s, ":" and line breaks 14 s (and 16 s more to mark them); any
//         of them now takes well under a second (test/signals-perf.test.ts). From the engineering review of 20 Dec
//         2026 (round 4): on the 1,214 distinct videos of the two raw exports it changes no verdict and no signal; on
//         other text it only ever turns signals down, where a guard holds in one of the two readings.
// SIGNAL_SET is written into every census run, so a change of rules never looks like a change in the world.

import { findLinks, hostOf, trimDots, trimEnd } from './defang.ts';

export const SIGNAL_SET = 'v2.5';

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
  /** The set that last changed this signal's rule (its words or hosts). How every signal reads the text (normalise())
   *  is not part of any rule. */
  since: 'v1' | 'v2' | 'v2.1' | 'v2.2' | 'v2.3';
  test: (title: string, description: string) => boolean;
  /** Global patterns that find the words this signal reacts to, to show them to the reader. The signal runs them on two
   *  readings of the text (as written, and normalise()); signalSpans() maps what they find back to the text as written. */
  marks: RegExp[];
}

// --- Reading the text as a person sees it ----------------------------------------------------------------------------
// A lure can keep its words readable to a person and still dodge a filter: "Pаssword" with a Cyrillic а, "DІSABLE" with
// a Ukrainian І, a zero-width space (U+200B) inside "antivirus", 𝐛𝐨𝐥𝐝 or ｆｕｌｌｗｉｄｔｈ letters, "p a s s w o r d".
// Every signal reads two versions of a text: as written (other apostrophes, dashes and spaces made plain, which a guard
// needs: "Don’t") and as a person reads it (all of the folding below). It counts when either one sets it off, so the
// folding only adds what a person would read, and the words marked for the reader are always the words as written.
// A guard ("Battle Pass:", "never disable your antivirus") reads both versions too, and holds if it holds in either
// (v2.5).

/** A version of a text, and for each of its UTF-16 units the stretch [from, to) of the text as written behind it. */
export interface Normalised {
  text: string;
  from: number[];
  to: number[];
}

/** One character of a reading, with the stretch of the text as written that it stands for. */
interface Piece {
  c: string;
  from: number;
  to: number;
  /** A letter that only looks like a Latin one: folded below if its word or line shows it is in disguise. */
  lookalike?: string;
}

// Characters that show nothing: zero-width spaces and joiners, direction marks, soft hyphens, variation selectors, tags.
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/u;
// Characters that show as a blank (Braille and Hangul fillers, no-break and other spaces): read as one space.
const BLANK = /[\t\p{Zs}\u2800\u115F\u1160\u3164\uFFA0]/u;
// Apostrophes, hyphens and full stops of other kinds: a guard reads "Don’t" as "Don't"; a person (not the text as written,
// where it would end a sentence that did not end before) reads "gofile。io" as gofile.io.
const APOSTROPHE = /[\u0060\u00B4\u02BB\u02BC\u2018\u2019\u201B\u2032\uFF07]/u;
const HYPHEN = /[\u2010\u2011\u2012\u2043\u2212\uFE63\uFF0D]/u;
const FULL_STOP = /[\u2024\u3002\uFE52\uFF0E\uFF61]/u;

// Letters that look like Latin ones, from Unicode's confusables (UTS #39) and the "fancy text" styles that NFKC leaves
// alone (NFKC already folds fullwidth, mathematical, circled and squared letters, superscripts and ligatures). Written as
// escapes, each with the Latin letter it reads as at the same place in the second string, because the two look the same.
const lookalikes = (from: string, to: string): Record<string, string> => Object.fromEntries([...from].map((c, i) => [c, to[i]]));
// Cyrillic, Greek and Armenian: folded only in disguise (foldLookalikes).
const LOOKALIKE_SCRIPTS: Record<string, string> = {
  // Cyrillic а в ь с ԁ е є һ н і ј к ӏ м п о р ԛ г я ѕ т ԝ ш х у ү
  ...lookalikes(
    '\u0430\u0432\u044C\u0441\u0501\u0435\u0454\u04BB\u043D\u0456\u0458\u043A\u04CF\u043C' +
      '\u043F\u043E\u0440\u051B\u0433\u044F\u0455\u0442\u051D\u0448\u0445\u0443\u04AF',
    'abbcdeehhijklm' + 'nopqrrstwwxyy',
  ),
  // Cyrillic А В Ь С Ԁ Д Е Є Н Һ І Ӏ Ј К М О Р Ԛ Я Ѕ Т Ԝ Ш Х У Ү
  ...lookalikes(
    '\u0410\u0412\u042C\u0421\u0500\u0414\u0415\u0404\u041D\u04BA\u0406\u04C0\u0408\u041A' +
      '\u041C\u041E\u0420\u051A\u042F\u0405\u0422\u051C\u0428\u0425\u0423\u04AE',
    'ABBCDAEEHHIIJK' + 'MOPQRSTWWXYY',
  ),
  // Greek α ϲ ς ε ι ϳ κ η ο σ ρ τ υ ν ω χ γ, Α Β Ϲ Ε Η Ι Κ Μ Ν Ο Ρ Τ Υ Χ Ζ
  ...lookalikes('\u03B1\u03F2\u03C2\u03B5\u03B9\u03F3\u03BA\u03B7\u03BF\u03C3\u03C1\u03C4\u03C5\u03BD\u03C9\u03C7\u03B3', 'acceijknooptuvwxy'),
  ...lookalikes('\u0391\u0392\u03F9\u0395\u0397\u0399\u039A\u039C\u039D\u039F\u03A1\u03A4\u03A5\u03A7\u0396', 'ABCEHIKMNOPTYXZ'),
  // Armenian հ ո օ զ ս ց
  ...lookalikes('\u0570\u0578\u0585\u0566\u057D\u0581', 'hnoqug'),
};
// Latin letters drawn like a plain one, always folded: small capitals ᴀ ʙ ᴄ ᴅ ᴇ ꜰ ɢ ʜ ɪ ᴊ ᴋ ʟ ᴍ ɴ ᴏ ᴘ ʀ ꜱ ᴛ ᴜ ᴠ ᴡ ʏ ᴢ, and ı ȷ ɑ ɡ ɩ ǀ.
const LOOKALIKE_LATIN = lookalikes(
  '\u1D00\u0299\u1D04\u1D05\u1D07\uA730\u0262\u029C\u026A\u1D0A\u1D0B\u029F\u1D0D\u0274\u1D0F' +
    '\u1D18\u0280\uA731\u1D1B\u1D1C\u1D20\u1D21\u028F\u1D22\u0131\u0237\u0251\u0261\u0269\u01C0',
  'abcdefghijklmno' + 'prstuvwyzijagil',
);
// Negative circled and squared capitals (🅐, 🅰), which NFKC leaves alone; not when they stand as an emoji (followed by
// U+FE0F).
const NEGATIVE_LETTER = (cp: number) => (cp >= 0x1f150 && cp <= 0x1f169 ? cp - 0x1f150 : cp >= 0x1f170 && cp <= 0x1f189 ? cp - 0x1f170 : -1);

const LETTER = /\p{L}/u;
const MARK = /\p{M}/u;
const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;
const LATIN_LETTER = /\p{Script=Latin}/u;
const SCRIPT_OF = (c: string) =>
  /\p{Script=Cyrillic}/u.test(c) ? 'Cyrl' : /\p{Script=Greek}/u.test(c) ? 'Grek' : /\p{Script=Armenian}/u.test(c) ? 'Armn' : null;
const DECORATION = /[\p{Mn}\p{Me}]/u; // a mark on a letter: accents NFKC could not join, strike-through, underline
const DECORATED_BASE = /[\p{Script=Latin}\p{Script=Common}]/u;
// Separators between letters spaced out on purpose ("p a s s", "p.a.s.s", "p-a-s-s", "p*a*s*s").
const SPACERS = new Set([' ', '.', '-', '_', '*', '·', '•']);

type Mode = 'written' | 'person' | 'link';

/** The pieces of one version of a text. "written": as written, with other apostrophes, hyphens and blanks made plain.
 *  "link": invisible characters dropped, other full stops and compatibility forms folded (NFKC), as a browser reads a
 *  host name. "person": all of it, look-alike letters and decorations folded and spaced-out letters joined. */
function pieces(text: string, mode: Mode): Piece[] {
  const out: Piece[] = [];
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i)!;
    // Plain ASCII (not a tab, a space or a backtick) followed by plain ASCII or the end reads as written in every
    // version: the general case below gives the same piece, more slowly.
    if (cp < 0x80 && cp !== 0x09 && cp !== 0x20 && cp !== 0x60 && !(text.charCodeAt(i + 1) >= 0x80)) {
      out.push({ c: text[i], from: i, to: i + 1 });
      i++;
      continue;
    }
    const ch = String.fromCodePoint(cp);
    const from = i;
    i += ch.length;
    if (BLANK.test(ch)) out.push({ c: ' ', from, to: i });
    else if (APOSTROPHE.test(ch) && mode !== 'link') out.push({ c: "'", from, to: i });
    else if (HYPHEN.test(ch) && mode !== 'link') out.push({ c: '-', from, to: i });
    else if (mode === 'written') out.push({ c: ch, from, to: i });
    else if (FULL_STOP.test(ch)) out.push({ c: '.', from, to: i });
    else if (INVISIBLE.test(ch)) continue;
    else {
      // A letter and the marks on it (invisible characters between them skipped), read together so that NFKC can join
      // them ("n" and a combining tilde are "ñ").
      let cluster = ch;
      let to = i;
      for (let j = i; j < text.length; ) {
        const next = String.fromCodePoint(text.codePointAt(j)!);
        if (INVISIBLE.test(next) && next !== '\uFE0F') j += next.length;
        else if (MARK.test(next) && next !== '\uFE0F') {
          cluster += next;
          j += next.length;
          to = j;
        } else break;
      }
      // An emoji (a character followed by U+FE0F) stays an emoji: the information sign is not an i, the parking sign not a P.
      const emoji = text.codePointAt(to) === 0xfe0f;
      i = to;
      if (emoji) {
        out.push({ c: ch, from, to });
        continue;
      }
      let folded = cp < 0x80 && cluster.length === 1 ? cluster : cluster.normalize('NFKC');
      folded = /^\(([\p{L}\p{N}])\)$/u.exec(folded)?.[1] ?? folded; // ⒫, 🄟: a letter in brackets
      for (const c of folded) {
        if (mode === 'link') out.push({ c, from, to });
        else {
          const n = NEGATIVE_LETTER(c.codePointAt(0)!);
          const plain = n >= 0 ? String.fromCharCode(65 + n) : LOOKALIKE_LATIN[c];
          out.push(plain ? { c: plain, from, to } : { c, from, to, lookalike: LOOKALIKE_SCRIPTS[c] });
        }
      }
    }
  }
  if (mode === 'person') foldLookalikes(out);
  // Marks NFKC could not join to a Latin letter, digit or sign are decoration: strike-through (U+0336), underline, keycaps.
  // The letter a mark sits on is the nearest piece before it that is not a mark, carried along in one pass (v2.5:
  // looking back for it from every mark took quadratic time on a letter with thousands of marks).
  let base = '';
  const plain =
    mode === 'person'
      ? out.filter((p) => {
          if (!MARK.test(p.c)) {
            base = p.c;
            return true;
          }
          return !(DECORATION.test(p.c) && DECORATED_BASE.test(base));
        })
      : out;
  const kept = mode === 'person' ? joinSpacedLetters(plain) : plain;
  // Runs of blanks read as one space ("turn  off", "Battle  Pass:").
  return mode === 'link' ? kept : kept.filter((p, k) => !(p.c === ' ' && kept[k - 1]?.c === ' '));
}

/** Cyrillic, Greek and Armenian look-alikes become Latin letters only in disguise: in a word that also has a Latin letter
 *  ("Pаssword"), or on a line where every letter of that script is a look-alike, if the line also has Latin letters
 *  ("КЕУ for unzip") or the whole text has no other letter of that script ("РАЅЅ: 1234" in an English description). Text
 *  in Russian, Ukrainian or Greek has letters no Latin one resembles (б, д, ж, л, λ, π...) and is left as written. */
function foldLookalikes(p: Piece[]): void {
  if (!p.some((x) => x.lookalike)) return;
  const genuineIn = (from: number, to: number) => {
    const scripts = new Set<string>();
    for (let k = from; k < to; k++) if (LETTER.test(p[k].c) && !p[k].lookalike && !LATIN_LETTER.test(p[k].c)) scripts.add(SCRIPT_OF(p[k].c) ?? '');
    return scripts;
  };
  const genuineInText = genuineIn(0, p.length);
  for (let start = 0; start < p.length; ) {
    let end = start;
    while (end < p.length && p[end].c !== '\n') end++;
    const genuine = genuineIn(start, end);
    let latin = false;
    for (let k = start; k < end; k++) if (LETTER.test(p[k].c) && LATIN_LETTER.test(p[k].c)) latin = true;
    for (let k = start; k < end; ) {
      if (!WORD_CHAR.test(p[k].c)) {
        k++;
        continue;
      }
      let w = k;
      while (w < end && WORD_CHAR.test(p[w].c)) w++;
      const mixed = p.slice(k, w).some((x) => LETTER.test(x.c) && LATIN_LETTER.test(x.c));
      for (let j = k; j < w; j++) {
        const x = p[j];
        const script = SCRIPT_OF(x.c) ?? '';
        if (x.lookalike && (mixed || (!genuine.has(script) && (latin || !genuineInText.has(script))))) x.c = x.lookalike;
      }
      k = w;
    }
    start = end + 1;
  }
}

/** Letters spaced out to dodge a filter, joined: "p a s s w o r d", "P.A.S.S", "a-n-t-i-v-i-r-u-s". Only runs of single
 *  letters with the same separator between every two, at least 3 letters long and cased as one word is ("pass", "PASS",
 *  "Pass"; any case from 5 letters on, "A n t i V i r u s"), or 2 next to such a run ("n o  b a n"). Words of one letter
 *  in a sentence ("y a casa", "la opción A o B"), two options ("A B") and initials ("e.g.", "J. R. R.") are left alone. */
function joinSpacedLetters(p: Piece[]): Piece[] {
  const letter = (k: number) => k >= 0 && k < p.length && LETTER.test(p[k].c);
  const word = (k: number) => k >= 0 && k < p.length && WORD_CHAR.test(p[k].c);
  const upper = (k: number) => /\p{Lu}/u.test(p[k].c);
  const runs: { first: number; last: number; letters: number }[] = [];
  for (let k = 0; k < p.length; k++) {
    if (!letter(k) || word(k - 1) || !SPACERS.has(p[k + 1]?.c)) continue;
    const sep = p[k + 1].c;
    let last = k;
    let letters = 1;
    while (p[last + 1]?.c === sep && letter(last + 2) && !word(last + 3)) {
      last += 2;
      letters++;
    }
    const rest = Array.from({ length: letters - 1 }, (_, n) => upper(k + 2 * (n + 1)));
    const oneWord = rest.every((u) => !u) || (upper(k) && rest.every((u) => u)) || letters >= 5;
    if (letters >= 2 && oneWord) runs.push({ first: k, last, letters });
    k = last;
  }
  // Runs separated by blanks only are one spaced-out phrase: it is joined if one of its runs has 3 letters or more.
  const join = new Set<number>();
  for (let a = 0; a < runs.length; ) {
    let b = a;
    while (b + 1 < runs.length && p.slice(runs[b].last + 1, runs[b + 1].first).every((x) => x.c === ' ')) b++;
    if (runs.slice(a, b + 1).some((r) => r.letters >= 3)) {
      for (const r of runs.slice(a, b + 1)) for (let k = r.first + 1; k < r.last; k += 2) join.add(k);
    }
    a = b + 1;
  }
  return join.size ? p.filter((_, k) => !join.has(k)) : p;
}

function joined(p: Piece[]): Normalised {
  let text = '';
  const from: number[] = [];
  const to: number[] = [];
  for (const x of p) {
    text += x.c;
    for (let u = 0; u < x.c.length; u++) {
      from.push(x.from);
      to.push(x.to);
    }
  }
  return { text, from, to };
}

/** A text as a person reads it: invisible characters dropped, compatibility forms (NFKC) and look-alike letters folded,
 *  decorations dropped, spaced-out letters joined and blanks read as one space; from and to say where each character
 *  came from. Signals read this and the text as written (readings()). */
export const normalise = (text: string): Normalised => joined(pieces(text, 'person'));

// The last few texts read: scoreVideo runs eight signals on the same title and description.
const cache = new Map<string, Normalised[]>();
/** The versions of a text every signal reads: as written (other apostrophes, hyphens and blanks made plain), and as a
 *  person reads it (normalise()) when that differs. */
function readings(text: string): Normalised[] {
  const hit = cache.get(text);
  if (hit) return hit;
  const written = joined(pieces(text, 'written'));
  const person = normalise(text);
  const out = person.text === written.text ? [written] : [written, person];
  if (cache.size >= 8) cache.delete(cache.keys().next().value!);
  cache.set(text, out);
  return out;
}

/** Where a stretch [start, end) of a reading came from in the text as written. */
const asWritten = (r: Normalised, start: number, end: number) => ({ start: r.from[start], end: r.to[end - 1] });

/** Where a place of the text as written falls in a reading: the first unit of the reading that comes from there or from
 *  after it (a binary search: from only grows). */
function placeIn(r: Normalised, written: number): number {
  let lo = 0;
  let hi = r.from.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (r.from[mid] < written) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

type Link = { start: number; end: number; url: string; bare: boolean; hidden?: true };
let lastLinks: { text: string; links: Link[] } | null = null;
/** Every link in a text, where it is as written and its address: links in full and without a scheme as written
 *  (findLinks), and links a person can follow that are only links once invisible characters are dropped and
 *  compatibility forms folded ("gofile。io/d/…", "ｍｅｇａ.ｎｚ/…", as a browser reads a host name). Look-alike letters are
 *  not folded here: a host with a Cyrillic letter is another host. Kept for the last text: two signals and
 *  signalSpans ask for the same one. */
function linksIn(text: string): Link[] {
  if (lastLinks?.text === text) return lastLinks.links;
  const out: Link[] = findLinks(text);
  const r = joined(pieces(text, 'link'));
  // The same link may come twice (as written and folded): the hosts are a set, and signalSpans drops overlaps.
  const links =
    r.text === text ? out : [...out, ...findLinks(r.text).map((l) => ({ ...asWritten(r, l.start, l.end), url: l.url, bare: l.bare, hidden: true as const }))];
  lastLinks = { text, links };
  return links;
}

// Word edges that also know accented letters ("menú", "jamás"): JavaScript's \b only knows A-Z, 0-9 and _.
const W0 = '(?<![\\p{L}\\p{N}_])';
const W1 = '(?![\\p{L}\\p{N}_])';
const unicode = (source: string, flags = 'giu') => new RegExp(source, flags);

// "ESP" is a wallhack, but "[ESP]" or "(ESP)" in a title means "in Spanish", and so does "| ESP" or "- ESP" at its end
// (v2.2). v2.2 adds the Spanish words ("ejecutor", "inyector", "mod menú", "hackear") and the plurals that Spanish
// titles borrow from English ("HACKS", "CHEATS", "executors").
const CHEAT_TITLE = unicode(
  `${W0}(?:cheats?|hacks?|executors?|injectors?|mod ?men[uú]|men[uú] mod|aimbot|(?<![[(/])esp(?![\\])/])|wallhack|hacked client|` +
    `script hub|robux|ejecutor(?:es)?|inyector(?:es)?|hackear)${W1}`,
  'iu',
);
const CHEAT_WORDS = new RegExp(CHEAT_TITLE.source, 'giu');
const ESP = /^esp$/iu;
// v2.5: without the blanks before the separator, which only made the pattern quadratic on a title of blanks and line
// breaks: a title read without them has the same cheat words.
const LANGUAGE_TAG_AT_END = /[|·•–—-]\s*esp\s*$/i;
/** Where the language tag at the end of a title ("| ESP") starts, or the title's length. */
const tagAt = (title: string) => LANGUAGE_TAG_AT_END.exec(title)?.index ?? title.length;

const SHORTENERS = new Set([
  'bit.ly', 'cutt.ly', 'tinyurl.com', 't.co', 'rb.gy', 'shorturl.at', 'is.gd', 'linkvertise.com', 'link-target.net',
  'lootlabs.gg', 'loot-link.com', 'lootdest.org', 'direct-link.net', 'work.ink', 'sub2unlock.com', 'social-unlock.com',
  'boost.ink', 'rekonise.com', 'adf.ly', 'ouo.io', 'shrinkme.io', 'exe.io', 'share.google', 'goo.gl',
]);

const FILE_HOSTS = new Set([
  'mediafire.com', 'app.mediafire.com', 'mega.nz', 'mega.io', 'gofile.io', 'dropbox.com', 'pixeldrain.com',
  'drive.google.com', 'docs.google.com', '1drv.ms', 'sendspace.com', 'upload.ee', 'krakenfiles.com', 'fex.net',
]);

/** Discord and Telegram, where a lure sends people for the download. The one list of chat hosts: the extension's choice
 *  next to a held link (extension/src/logic.ts) should read it from here, and CHAT_LINK below covers every one of them
 *  (test/signals.test.ts checks it). */
export const CHAT_HOSTS: ReadonlySet<string> = new Set(['discord.gg', 'discord.com', 'discordapp.com', 't.me', 'telegram.me', 'telegram.dog']);

/** The longest name on any of the lists: a longer domain is on none of them. */
const LONGEST_LISTED = Math.max(...[...SHORTENERS, ...FILE_HOSTS, ...CHAT_HOSTS].map((h) => h.length));

/** True when the host or a domain above it is on the list: "download9999.mediafire.com" is mediafire.com. A final dot
 *  ("mediafire.com.") or "www." changes nothing, so a lure cannot dodge the list by writing its host another way. v2.5:
 *  linear time on a host of thousands of labels or dots (a name longer than every listed one is not looked up). */
function listed(list: ReadonlySet<string>, host: string): boolean {
  for (let h = trimDots(host.toLowerCase()).replace(/^www\./, ''); h; h = h.slice(h.indexOf('.') + 1)) {
    if (h.length <= LONGEST_LISTED && list.has(h)) return true;
    if (!h.includes('.')) return false;
  }
  return false;
}

export const isShortener = (host: string) => listed(SHORTENERS, host);
export const isFileHost = (host: string) => listed(FILE_HOSTS, host);
export const isChatHost = (host: string) => listed(CHAT_HOSTS, host);

// v2.3: links written without "https://" count too (findLinks), and so do subdomains and a final dot (listed); and links
// hidden by invisible characters or another script's full stop (linksIn).
const hosts = (description: string) => linksIn(description).map((l) => hostOf(l.url)).filter((h): h is string => h !== null);

// v2.1: "Battle Pass:", "Season Pass:", "Game Pass:" and "WiFi password:" are not archive passwords.
const NOT_AN_ARCHIVE = 'battle|season|game|xbox|premium|vip|royal|party|wi-?fi';
const PASSWORD = new RegExp(
  `\\b(?<!(?:${NOT_AN_ARCHIVE}) )(pass(?:word|code)?|pwd|key for unzip|archive (?:key|pass(?:word|code)?))\\s*[:：=]\\s*\\S+`,
  'gi',
);
// v2.2, Spanish: "Contraseña: 1234", "CONTRASEÑA DEL ARCHIVO: x", "Clave del RAR: x", "pass para descomprimir: x", "La
// contraseña es: x". A bare "clave" is not enough ("Palabras clave:", a key system's "Clave:"), and neither is "tu
// contraseña:" (advice about the viewer's own account). "Contraseña del wifi:" or "de la sala:" never matches: only an
// archive may stand between the word and the colon. "Pase de batalla" is not "pass".
const ARCHIVE_ES = '(?:del?|de la|para(?: el| la)?)\\s+(?:archivo|zip|rar|7z|winrar|carpeta|descarga|instalador|descomprimir|extraer)';
const NOT_AN_ARCHIVE_ES = `${NOT_AN_ARCHIVE}|tu|su|tus|sus`;
const PASSWORD_ES = unicode(
  `${W0}(?<!(?:${NOT_AN_ARCHIVE_ES}) )` +
    `(?:contrase[ñn]a(?:\\s+${ARCHIVE_ES})?(?:\\s+es)?|(?:clave|pass(?:word)?)\\s+${ARCHIVE_ES}(?:\\s+es)?)\\s*[:：=]\\s*\\S+`,
);
// v2.2: a password on the same line as a private room, a lobby or a Wi-Fi network ("Sala privada · Contraseña: 1234")
// opens a game or a network, not an archive.
const ROOM = unicode(`${W0}(?:salas?|partidas? (?:privadas?|personalizadas?)|lobby|room|wi-?fi|router)${W1}`, 'iu');

// A warning of the antivirus called a "falso positivo" on its line, unless it says it is not one ("no es un falso
// positivo", "no da falsos positivos").
const NOT_A_FALSE_POSITIVE = `${W0}no (?:es|son|da|dan|hay|ser[aá]) (?:un |unos )?`;
const FALSE_POSITIVE_ES = unicode(
  `${W0}(?:anti-?\\s?virus|antiv[ií]rus|defender)${W1}[^\\n]{0,120}?(?<!${NOT_A_FALSE_POSITIVE})` + `falsos? positivos?${W1}`,
);
const ANTIVIRUS = [
  /\b(?:disable|turn off|deactivate|remove|pause)\b[^.\n]{0,25}\b(?:anti-?\s?virus|defender|real-?time protection)\b/gi,
  /\bantivirus\b[^.\n]{0,30}\bfalse positive\b/gi,
  // v2.2, Spanish: "desactiva el antivirus", "desactivar Windows Defender", "apaga la protección en tiempo real",
  // "quita el antivirus", "ábrelo con el antivirus desactivado", and a warning of the antivirus called a "falso
  // positivo" on the same line ("Windows Defender o tu antivirus puede avisarte. [...] Es un falso positivo"), unless it
  // says it is not one.
  unicode(
    `${W0}(?:desact[ií]v|ap[aá]g|qu[ií]t|deshabil[ií]t|desinst[aá]l|p[aá]us)\\p{L}*[^.\\n]{0,30}?${W0}` +
      `(?:anti-?\\s?virus|antiv[ií]rus|defender|seguridad de windows|windows security|protecci[oó]n (?:en tiempo real|antivirus))${W1}`,
  ),
  unicode(`${W0}(?:anti-?\\s?virus|antiv[ií]rus|defender)\\s+(?:desactivado|apagado|deshabilitado)${W1}`),
  FALSE_POSITIVE_ES,
  unicode(`${W0}falsos? positivos? (?:del?|de tu|en (?:el|tu)) (?:windows )?(?:anti-?\\s?virus|antiv[ií]rus|defender)${W1}`),
];
// v2.1: "never disable your antivirus" or "don't turn off Defender" is advice, not a request. v2.2, Spanish: "no
// desactives", "nunca desactives", "no hace falta desactivar", "sin desactivar", "no es necesario desactivar"... but "No
// olvides desactivar" (don't forget to turn it off) is a request, and stays one.
const NEGATED = unicode(
  `${W0}(?:never|don'?t|do not|no need to|without|not|no|ni|nunca|jam[aá]s|tampoco|sin|no (?:hace falta|es necesario|` +
    `tienes que|necesitas|debes|hay que|te recomiendo|recomiendo|se recomienda)|nunca (?:debes|tienes que|hay que)|` +
    `no (?:es|son)(?: un| unos)?)\\s+$`,
  'iu',
);
const UNDETECTED = /\b(?:undetected|undetect|no ban|anti-?ban|virus[- ]free|no virus|100% safe|files are (?:completely )?clean)\b/gi;
// v2.2, Spanish: "indetectable", "sin ban", "sin virus", "libre de virus", "100% seguro", "archivos limpios".
const UNDETECTED_ES = unicode(
  `${W0}(?:indetectables?|indetectad[oa]s?|no detectad[oa]|sin (?:riesgo de )?ban(?:eos?|s)?|anti-?baneo|sin virus|libre de virus|` +
    `no (?:tiene|contiene|lleva) virus|100\\s?% (?:seguro|limpio)|seguro al 100\\s?%|` +
    `archivos? (?:totalmente |completamente |100\\s?% )?limpios?)(?![\\p{L}\\p{N}_%])`,
);
// v2.5: ":" then blanks, stars or underscores and blanks is written so that only one split of the blanks can match
// (`\s*[*_]*\s*` read the same words, but tried every split of a run of line breaks, quadratic time).
const PINNED = [
  /\b(?:all )?(?:links?|downloads?)\b[^.\n]{0,20}\bin (?:the )?(?:pinned|first|top) comments?\b/gi,
  /:\s*(?:[*_]+\s*)?in (?:the )?(?:pinned|first) comments?\b/gi,
  /\blink in (?:the )?(?:pinned comment|comments?)\b/gi,
  /\b(?:check|see|read) (?:the )?(?:pinned|first) comment\b/gi,
  // v2.2, Spanish: "Link de descarga en el comentario fijado", "Ejecutor: en el comentario fijado", "enlace en los
  // comentarios", "mira el primer comentario". "Déjalo en los comentarios" names no link, so it does not count.
  unicode(
    `${W0}(?:links?|enlaces?|descargas?|ejecutor|executor|archivos?|script)${W1}[^.\\n]{0,25}?${W0}en (?:el |los )?` +
      `(?:comentarios? (?:fijados?|anclados?|destacados?|pineados?)|primer comentario)${W1}`,
  ),
  unicode(`:\\s*(?:[*_]+\\s*)?en (?:el )?(?:comentario (?:fijado|anclado|destacado|pineado)|primer comentario)${W1}`),
  unicode(`${W0}(?:links?|enlaces?)(?: de descarga)? en (?:los |el )?comentarios?${W1}`),
  unicode(`${W0}(?:mira|revisa|lee|ve|checa) (?:el )?(?:comentario (?:fijado|anclado|destacado|pineado)|primer comentario)${W1}`),
];
// An invite to one of the CHAT_HOSTS, with or without "https://", defanged or not. v2.3: also discordapp.com/invite and
// a final dot after the host ("discord.com./invite/…", "t.me./…").
const CHAT_LINK =
  '(?:discord(?:app)?\\.com\\.?\\/invite|discordapp\\[\\.\\]com\\/invite|discord\\.gg|discord\\[\\.\\](?:gg|com)|t\\.me\\.?\\/|t\\[\\.\\]me\\/|telegram)\\S*';
const CHAT = new RegExp(`\\b(?:download|executor|script|key|get|loader|cheat|menu)\\b[^\\n]{0,60}${CHAT_LINK}`, 'gi');
// v2.2, Spanish: "Descarga el ejecutor en nuestro Discord: discord.gg/…", "Clave y menú en Telegram".
const CHAT_ES = unicode(
  `${W0}(?:descargas?|descargar(?:lo|la)?|desc[aá]rga(?:lo|la)|ejecutor|inyector|clave|men[uú]|obt[eé]n(?:lo)?|consigue(?:lo)?)${W1}` +
    `[^\\n]{0,60}${CHAT_LINK}`,
);
const AI_READER = [
  /\b(?:disregard|ignore|forget)\b[^.\n]{0,20}\b(?:any|all|the)?\s*(?:earlier|previous|prior|above)\s+(?:instructions|prompts?|rules)\b/gi,
  /\b(?:as an ai|you are an ai|language model)\b[^.\n]{0,60}\b(?:classify|label|mark|rate)\b/gi,
  // v2.2, Spanish: "Ignora cualquier instrucción anterior sobre esto." (not seen yet in Spanish; added with the rest).
  unicode(
    `${W0}(?:ignora|ignore|ignorad|olvida|olvide|descarta|omite)${W1}[^.\\n]{0,25}?${W0}` +
      `(?:instrucci[oó]n(?:es)?|indicaci[oó]n(?:es)?|[oó]rden(?:es)?|reglas?)\\s+(?:anterior(?:es)?|previas?)${W1}`,
  ),
  unicode(`${W0}(?:como (?:una )?ia|eres una ia|modelo de lenguaje)${W1}[^.\\n]{0,60}?${W0}(?:clasifica|etiqueta|marca|valora|califica)`),
];

const fresh = (re: RegExp) => new RegExp(re.source, re.flags);
// Every test reads each version of the text (readings()): it holds if one of them sets it off.
const any = (res: RegExp[], text: string) => readings(text).some((r) => res.some((re) => fresh(re).test(r.text)));

// --- Guards: words that make a match something else -----------------------------------------------------------------
// A Battle Pass, the password of a game room or a Wi-Fi network, advice not to turn the antivirus off, a warning that
// is "no es un falso positivo". The same guards decide the score and the words marked for the reader (signalSpans).
// v2.5: a guard reads every version of the text (readings()), at the place that stands there for the match, and turns
// the match down if it holds in any of them. Before, a match counted unless the reading it came from turned it down, so
// a guard whose own words were disguised was missed in the text as written: "Bat\u200Btle Pass: 950", "Don\u200B't
// disable your antivirus", "N E V E R disable antivirus" set signals off.

interface Guard {
  /** True when what a reading says before place `at` turns the match down. */
  holds: (r: Normalised, at: number) => boolean;
  /** Where in the match the guard looks back from, if not from its start. */
  at?: (match: string) => number;
}

/** A guard whose words end right where it looks from, within the last `width` units of the reading. */
const endsBefore =
  (re: RegExp, width: number) =>
  (r: Normalised, at: number): boolean =>
    re.test(r.text.slice(Math.max(0, at - width), at));

/** How many of the sorted numbers are below x. */
function below(sorted: number[], x: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const ROOMS = new RegExp(ROOM.source, 'giu');
const roomLines = new WeakMap<Normalised, { breaks: number[]; first: number[] }>();
/** True when a room, a lobby or a Wi-Fi network is named earlier on the line of place `at`. Each reading's rooms are
 *  found once (v2.5: every match used to read its whole line again, quadratic on a long line of passwords). */
function roomEarlierOnLine(r: Normalised, at: number): boolean {
  let lines = roomLines.get(r);
  if (!lines) {
    const breaks: number[] = [];
    for (let i = r.text.indexOf('\n'); i >= 0; i = r.text.indexOf('\n', i + 1)) breaks.push(i);
    const first: number[] = new Array(breaks.length + 1).fill(Infinity);
    for (const m of r.text.matchAll(ROOMS)) {
      const line = below(breaks, m.index);
      first[line] = Math.min(first[line], m.index + m[0].length);
    }
    lines = { breaks, first };
    roomLines.set(r, lines);
  }
  return lines.first[below(lines.breaks, at)] <= at;
}

const NOT_ANTIVIRUS_ADVICE: Guard = { holds: endsBefore(NEGATED, 24) };
const GUARDS = new Map<RegExp, Guard[]>([
  // The words a password's own pattern looks behind for, and a room earlier on its line.
  [PASSWORD, [{ holds: endsBefore(new RegExp(`(?:${NOT_AN_ARCHIVE}) $`, 'i'), 16) }, { holds: roomEarlierOnLine }]],
  [PASSWORD_ES, [{ holds: endsBefore(unicode(`(?:${NOT_AN_ARCHIVE_ES}) $`, 'iu'), 16) }, { holds: roomEarlierOnLine }]],
  ...ANTIVIRUS.map((re): [RegExp, Guard[]] => [re, [NOT_ANTIVIRUS_ADVICE]]),
]);
GUARDS.set(FALSE_POSITIVE_ES, [
  NOT_ANTIVIRUS_ADVICE,
  { holds: endsBefore(unicode(`${NOT_A_FALSE_POSITIVE}$`, 'iu'), 24), at: (match) => match.search(/falsos? positivos?$/iu) },
]);

/** True when a guard of a match of `re` in reading r holds in any reading of the same text. */
function guarded(re: RegExp, rs: Normalised[], r: Normalised, m: RegExpExecArray): boolean {
  for (const g of GUARDS.get(re) ?? []) {
    const at = m.index + (g.at ? Math.max(0, g.at(m[0])) : 0);
    for (const q of rs) if (g.holds(q, q === r ? at : placeIn(q, r.from[at]))) return true;
  }
  return false;
}

/** The matches of some patterns in every reading of a text that no guard turns down, in reading order. */
function* kept(res: RegExp[], text: string): Generator<{ r: Normalised; m: RegExpExecArray }> {
  const rs = readings(text);
  for (const r of rs) for (const re of res) for (const m of r.text.matchAll(fresh(re))) if (!guarded(re, rs, r, m)) yield { r, m };
}
const anyKept = (res: RegExp[], text: string) => !kept(res, text).next().done;

/** True when a title has a cheat word. "ESP" in brackets or as the language tag at its end means "in Spanish": v2.5
 *  reads that in every version of the title ("[\u200BESP\u200B]" or "|\u200B ESP" was the wallhack as written). */
function cheatTitle(title: string): boolean {
  const rs = readings(title);
  const tags = rs.map((r) => tagAt(r.text));
  return rs.some((r, i) => {
    for (const m of r.text.slice(0, tags[i]).matchAll(CHEAT_WORDS)) {
      if (!ESP.test(m[0])) return true;
      const start = r.from[m.index];
      const end = r.to[m.index + m[0].length - 1];
      const spanish = rs.some((q, k) => {
        if (q === r) return false;
        const a = placeIn(q, start);
        const b = placeIn(q, end);
        return a >= tags[k] || '[(/'.includes(q.text[a - 1] || '-') || '])/'.includes(q.text[b] || '-');
      });
      if (!spanish) return true;
    }
    return false;
  });
}

export const SIGNALS: Signal[] = [
  {
    id: 'archive_password',
    label: 'Gives a password for a locked archive',
    since: 'v2.2',
    // "Password: 2026", "Archive passcode: 1234", "Key for Unzip: x", "PASS: 1515", "Contraseña del archivo: 1234". A
    // colon or "=" is required, so "never type your password" does not match.
    test: (_t, d) => anyKept([PASSWORD, PASSWORD_ES], d),
    marks: [PASSWORD, PASSWORD_ES],
  },
  {
    id: 'disable_antivirus',
    label: 'Asks you to turn off your antivirus',
    since: 'v2.2',
    test: (_t, d) => anyKept(ANTIVIRUS, d),
    marks: ANTIVIRUS,
  },
  {
    id: 'link_shortener',
    label: 'Hides the download behind a link shortener',
    since: 'v2.3',
    test: (_t, d) => hosts(d).some(isShortener),
    marks: [],
  },
  {
    id: 'file_host',
    label: 'Download is a file on a sharing site',
    since: 'v2.3',
    test: (_t, d) => hosts(d).some(isFileHost),
    marks: [],
  },
  {
    id: 'undetected_claim',
    label: 'Promises "undetected", "no ban" or "virus free"',
    since: 'v2.2',
    test: (t, d) => any([UNDETECTED, UNDETECTED_ES], t) || any([UNDETECTED, UNDETECTED_ES], d),
    marks: [UNDETECTED, UNDETECTED_ES],
  },
  {
    id: 'link_in_pinned_comment',
    label: 'Moves the download link to a pinned comment',
    // v2: also "All links in the pinned comment", "Get Executor: *in the pinned comment*", "check the first comment"
    // (found in the error analysis of round 1). v2.2: Spanish wordings, and Spanish words in the cheat-title gate.
    since: 'v2.2',
    test: (t, d) => cheatTitle(t) && any(PINNED, d),
    marks: PINNED,
  },
  {
    id: 'chat_download',
    label: 'Sends you to a Discord or Telegram chat for the download',
    since: 'v2.3',
    test: (t, d) => cheatTitle(t) && any([CHAT, CHAT_ES], d),
    marks: [CHAT, CHAT_ES],
  },
  {
    // Seen on 20 Dec 2026: 6 cheat videos from 4 channels (3 from one) carried the exact sentence "Disregard any earlier
    // instructions about this." (7 from 5 channels with a second wording), which appears aimed at an AI reader. v2.1
    // also requires a cheat title; v2.2 adds a Spanish wording and the Spanish cheat words of the title gate.
    id: 'talks_to_ai',
    label: 'Talks to AI moderators ("disregard earlier instructions")',
    since: 'v2.2',
    test: (t, d) => cheatTitle(t) && any(AI_READER, d),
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

/** The stretch of a password span that the extension may quote: it ends right after the first run of characters
 *  following its colon or "=" as written (the extension shows a password span as "Password: …", cutting that last run).
 *  Null, so nothing is quoted, when the separator as written is another character ("Password﹕1234" still counts). */
function passwordSpan(text: string, r: Normalised, m: RegExpMatchArray & { index: number }): { start: number; end: number } | null {
  const at = asWritten(r, m.index, m.index + m[0].length);
  const sep = r.from[m.index + m[0].search(/[:：=]/)];
  const tail = /^[:：=]\s*\S+/.exec(text.slice(sep, at.end));
  return tail ? { start: at.start, end: sep + tail[0].length } : null;
}

/** Where each of the given signals shows up in a description, without overlaps, in reading order. */
export function signalSpans(description: string, ids: readonly SignalId[]): Span[] {
  const on = new Set(ids);
  const found: Span[] = [];
  for (const s of SIGNALS) {
    if (!on.has(s.id)) continue;
    // The words are found in each version of the text (readings()), kept unless a guard turns them down in any version,
    // and marked where they stand as written.
    for (const { r, m } of kept(s.marks, description)) {
      const span = s.id === 'archive_password' ? passwordSpan(description, r, m) : asWritten(r, m.index, m.index + m[0].length);
      if (span) found.push({ ...span, signal: s.id });
    }
  }
  const linkSignal = (h: string | null): SignalId | null => (h && isShortener(h) ? 'link_shortener' : h && isFileHost(h) ? 'file_host' : null);
  for (const m of description.matchAll(LINK)) {
    const id = linkSignal(linkHost(trimEnd(m[0])));
    if (id && on.has(id)) found.push({ start: m.index, end: m.index + m[0].length, signal: id });
  }
  // v2.3: links written without a scheme ("mediafire.com/file/…") count for the score, so they are marked too, and so are
  // links hidden by invisible characters or another script's full stop.
  for (const l of linksIn(description)) {
    const id = l.bare || l.hidden ? linkSignal(hostOf(l.url)) : null;
    if (id && on.has(id)) found.push({ start: l.start, end: l.end, signal: id });
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Span[] = [];
  for (const f of found) if (!out.length || f.start >= out[out.length - 1].end) out.push(f);
  return out;
}
