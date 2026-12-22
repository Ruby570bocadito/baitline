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
//         written for, 12 or 13 of the 204 were still flagged (13 or 14 with v3.0; test/signals-heldout.test.ts).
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
//   v3.0  from free game cheats to every fake download aimed at young people. Two new signals: run_command (a command that
//         downloads and runs a program, or the instruction to paste one into Run or a terminal: src/command.ts), the
//         first strong signal, which counts as two and so gives the full warning alone; and fake_release (a download of
//         GTA 6 for PC, Android or iPhone, which have no official version). The title gate of the pinned-comment, chat
//         and AI signals also opens on cracks, activators, keygens, premium or modded apps and APKs, free Nitro, Robux
//         or V-Bucks, game extensions and GTA 6 downloads. And older signals read the same trick in the words of the
//         new topics: disable_antivirus reads any protection turned off (SmartScreen, Play Protect, an exclusion in
//         Defender and, on those titles only, "allow unknown sources" and "Developer mode, Load unpacked"), and the
//         others "RAR password - 1234", "Crack in the pinned comment", "Nitro generator: discord.gg/…", "malware free".
//         Three more changes come from reading what it missed, and what it flagged wrongly, in the first run of the
//         searches for those topics (22 Dec 2026): link_in_pinned_comment also reads a post of the channel ("Download
//         (CLICK POST): youtube.com/post/…"); the link signals put a listed host broken up back together ("www
//         .mediafire .com/…"); and one weak sign alone (fake_release, disable_antivirus, undetected_claim) is dropped
//         when the video warns about such downloads and hands out none. Every other rule, and the threshold, are as they
//         were. On the 1,214 distinct videos of the two raw exports (cheat searches, none with a command) 9 videos go
//         from suspicious to lure and 3 from clean to suspicious, one of these a control video; none loses a signal
//         (docs/DATA.md). No blind round has measured it yet.
// SIGNAL_SET is written into every census run, so a change of rules never looks like a change in the world.

import { findCommands, type Command } from './command.ts';
import { findLinks, hostOf, trimDots, trimEnd } from './defang.ts';

export const SIGNAL_SET = 'v3.0';

export type SignalId =
  | 'run_command'
  | 'fake_release'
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
  since: 'v1' | 'v2' | 'v2.1' | 'v2.2' | 'v2.3' | 'v3.0';
  /** Enough for the full warning on its own: it counts as two (v3.0; see scoreVideo). */
  strong?: true;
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

// The last few texts read: scoreVideo runs every signal on the same title and description.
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

export type Link = { start: number; end: number; url: string; bare: boolean; hidden?: true };
let lastLinks: { text: string; links: Link[] } | null = null;
/** Every link in a text, where it is as written and its address: links in full and without a scheme as written
 *  (findLinks), and links a person can follow that are only links once invisible characters are dropped and
 *  compatibility forms folded ("gofile。io/d/…", "ｍｅｇａ.ｎｚ/…", as a browser reads a host name) or a listed host is put
 *  back together (brokenHosts). Look-alike letters are not folded here: a host with a Cyrillic letter is another host.
 *  Kept for the last text: two signals and signalSpans ask for the same one. */
export function linksIn(text: string): Link[] {
  if (lastLinks?.text === text) return lastLinks.links;
  const out: Link[] = findLinks(text);
  const r = joined(pieces(text, 'link'));
  // The same link may come twice (as written and folded): the hosts are a set, and signalSpans drops overlaps.
  const folded = r.text === text ? [] : findLinks(r.text).map((l) => ({ ...asWritten(r, l.start, l.end), url: l.url, bare: l.bare, hidden: true as const }));
  const links = [...out, ...folded, ...brokenHosts(r)];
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

// v3.0: the other fake downloads, in both languages. Like the cheat words, they only open the gate of the signals that
// need a title about such a download (baitTitle, below); none of them is a sign by itself. "Cracked at Fortnite" is a
// good player, not a cracked program.
const GTA_6 = '(?:gta|grand theft auto)[ -]?(?:6|vi|six|seis)';
const MONEY = '(?:nitro|robux|v-?bucks|pavos|minecoins|gift ?cards?|tarjetas? (?:de )?regalo)';
const FAKE_DOWNLOAD_TITLE = [
  // Cracks, keys and activators.
  unicode(`${W0}(?:pre-?)?(?:crack(?:s|ead[oa]s?|ear)?|cracked(?! (?:at|on|in|player|aim)${W1})|key ?gens?|repacks?|activators?|activador(?:es)?|kms(?:pico|auto)?|pre-?activated|preactivad[oa]s?)${W1}`),
  unicode(`${W0}(?:serial|product|licen[sc]e|activation) (?:keys?|numbers?|codes?)${W1}|${W0}(?:claves?|licencias?) (?:de (?:producto|licencia|activaci[oó]n)|gratis)${W1}`),
  unicode(`${W0}(?:activate|activar?) (?:windows|office)${W1}`),
  // Premium or modded apps, and APKs: apps from outside the store.
  unicode(`${W0}(?:apks?|modded apps?|apps? (?:mod(?:ded)?|modificad[oa]s?|hack(?:ead[oa]s?)?|crackead[oa]s?))${W1}`),
  unicode(`${W0}(?:premium|pro|plus|full version|versi[oó]n (?:completa|full|premium|pro)) (?:for )?(?:free|gratis|unlocked|desbloquead[oa]|crack(?:ed)?|mod|hack|lifetime|de por vida)${W1}`),
  unicode(`${W0}(?:free|gratis|unlocked|desbloquead[oa]) (?:\\p{L}+ ){0,2}(?:premium|pro|full version|versi[oó]n completa)${W1}`),
  // Generators of Nitro, Robux, V-Bucks or gift cards.
  unicode(`${W0}${MONEY} (?:\\p{L}+ )?(?:generators?|generador(?:es)?|free|gratis|hack)${W1}|${W0}(?:free|gratis|generador de|generator (?:for|of)) (?:\\p{L}+ )?${MONEY}${W1}`),
  // Browser extensions for a game or a chat.
  unicode(`${W0}(?:roblox|minecraft|fortnite|discord|steam)${W1}[^\\n]{0,60}?${W0}(?:extensions?|extensi[oó]n(?:es)?)${W1}|${W0}(?:extensions?|extensi[oó]n(?:es)?)${W1}[^\\n]{0,60}?${W0}(?:roblox|minecraft|fortnite|discord|steam)${W1}`),
  // GTA 6 downloads.
  unicode(`${W0}${GTA_6}${W1}[^\\n]{0,60}?${W0}(?:downloads?|descargar?|install|instalar|pc|android|iphone|ios|mobile|m[oó]vil|celular)${W1}|${W0}(?:downloads?|descargar?|install|instalar)${W1}[^\\n]{0,60}?${W0}${GTA_6}${W1}`),
];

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

// v3.0: a listed host broken up so that no filter sees a link, for a person to put back together: "www .mediafire .com/…",
// "tinyurl. com/…", "mega (dot) nz". Only the file hosts and shorteners above are read this way, so prose stays prose; and
// a dot that may only end a sentence ("Baixe pelo mediafire. Com o arquivo…") needs the rest of an address after it.
const BROKEN_DOT = '(?: {0,3}(?:\\.|[([{] ?(?:\\.|dot|punto) ?[)\\]}]) {0,3}| {1,3}(?:dot|punto) {1,3})';
const BREAKABLE = [...SHORTENERS, ...FILE_HOSTS].filter((h) => h !== 't.co').sort((a, b) => b.length - a.length);
const BROKEN_HOST = unicode(
  `(?<![\\p{L}\\p{N}_@-])([([]?h[)\\]]?(?:tt|xx)ps?:\\/\\/ ?)?((?:www|m|app|download\\d{0,5})${BROKEN_DOT})?` +
    `(${BREAKABLE.map((h) => h.split('.').join(BROKEN_DOT)).join('|')})(?![\\p{L}\\p{N}_-])( ?\\/[^\\s<>"')\\]]{1,300})?`,
);
const IS_BROKEN = /[ ([{]|dot|punto/i;

/** The listed hosts a reading holds in pieces, as links. */
function brokenHosts(r: Normalised): Link[] {
  const out: Link[] = [];
  for (const m of r.text.matchAll(BROKEN_HOST)) {
    const [whole, scheme = '', sub = '', name, path] = m;
    if (!IS_BROKEN.test(name) && !IS_BROKEN.test(sub) && !/[([]/.test(scheme)) continue; // whole: findLinks reads those
    const next = r.text.slice(m.index + whole.length, m.index + whole.length + 2);
    const prose = /^[^ ]+(?:\. +[^ ]+)+$/.test(name) || (/ \. /.test(name) && /^ \p{L}/u.test(next));
    if (prose && !path && !scheme && !sub) continue;
    const host = name.replace(new RegExp(BROKEN_DOT, 'giu'), '.').toLowerCase();
    out.push({ ...asWritten(r, m.index, m.index + whole.length), url: `https://${host}/`, bare: false, hidden: true });
  }
  return out;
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
// v3.0: on cracks and packed apps the password also comes after a dash, when its name says it opens an archive ("RAR
// password - 1234", "Contraseña del zip - 1234"), after "is:" ("Password is: 1234") and as "PW:".
const PASSWORD_PACKED = [
  unicode(`${W0}(?:archive|rar|zip|7z|winrar|unzip|extract(?:ion)?) (?:pass(?:word|code)?|key)\\s*(?:is\\s*)?[-–—:：=]+\\s*[^\\s–—-]\\S*`),
  unicode(`${W0}(?<!(?:${NOT_AN_ARCHIVE}) )(?:pass(?:word|code)? is|pw)\\s*[:：=]\\s*\\S+`),
  unicode(`${W0}(?:contrase[ñn]a|clave|pass(?:word)?)\\s+${ARCHIVE_ES}(?:\\s+es)?\\s*[-–—]\\s*[^\\s–—-]\\S*`),
];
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
  // v3.0: the rest of what protects the device. "Turn off Windows SmartScreen if blocked", "disable virus & threat
  // protection", "desactiva Play Protect" (Android's own antivirus); the program put on the antivirus's list of things not
  // to look at ("add an exclusion in Windows Defender", "añade la carpeta a las exclusiones de Defender"); and the commands
  // that do either.
  unicode(
    `${W0}(?:disabl(?:e|ing)|turn(?:ing)? off|switch(?:ing)? off|deactivat(?:e|ing)|paus(?:e|ing)|desact[ií]v\\p{L}*|ap[aá]g\\p{L}*|deshabil[ií]t\\p{L}*|qu[ií]t\\p{L}*)${W1}[^.\\n]{0,40}?${W0}` +
      `(?:smart ?screen|play protect|windows security|(?:virus|threat) (?:(?:&|and) threat )?protection|tamper protection|real[- ]?time (?:protection|scanning)|protecci[oó]n contra (?:virus|alteraciones))${W1}`,
  ),
  unicode(
    `${W0}(?:add|create|make|put|a[ñn][aá]d\\p{L}*|agr[eé]g\\p{L}*|crea\\p{L}*|pon)${W1}[^.\\n]{0,50}?${W0}(?:exclusions?|exceptions?|exclusi[oó]n(?:es)?|excepci[oó]n(?:es)?)${W1}[^.\\n]{0,25}?${W0}` +
      `(?:anti-?\\s?virus|antiv[ií]rus|defender|windows security|seguridad de windows)${W1}`,
  ),
  unicode(`${W0}(?:add|put|a[ñn][aá]d\\p{L}*|agr[eé]g\\p{L}*)${W1}[^.\\n]{0,40}?${W0}(?:anti-?\\s?virus|antiv[ií]rus|defender)(?:'?s)? (?:exclusions?|exceptions?|white ?list)${W1}`),
  unicode(`${W0}(?:set|add)-mppreference\\s[^\\n]{0,40}?-(?:disable|exclusion)\\p{L}*`),
];
// v3.0: the store's own checks skipped, only on titles about a fake download (baitTitle), because honest tutorials for app
// and extension makers say the same words. "Allow unknown sources" lets a phone install an app from outside its store;
// "Developer mode" and "Load unpacked" let a browser load an extension from outside its own. Check Point counted 1,075
// YouTube videos, 3.57 million views, that sent Roblox players to data-stealing extensions installed that way (4 Dec 2026):
// https://research.checkpoint.com/2026/hidden-infostealers-in-browser-extensions-a-youtube-campaign-targeting-roblox-players/
const STORE_CHECKS = [
  unicode(
    `${W0}(?:allow|enable|turn(?:ing)? on|switch on|activate|accept|install|permit\\p{L}*|activ[ae]\\p{L}*|habilit\\p{L}*|acept\\p{L}*|instal\\p{L}*)${W1}[^.\\n]{0,50}?${W0}` +
      `(?:(?:unknown|untrusted) (?:sources?|apps?)|(?:or[ií]genes|fuentes|apps?|aplicaciones) desconocid[oa]s)${W1}`,
  ),
  unicode(`${W0}(?:enable|turn(?:ing)? on|switch on|activate|toggle|activ[ae]\\p{L}*|habilit\\p{L}*|enciend\\p{L}*)${W1}[^.\\n]{0,40}?${W0}(?:developer mode|modo (?:de )?desarrollador)${W1}`),
  unicode(`${W0}(?:load unpacked|cargar (?:la )?(?:extensi[oó]n )?(?:descomprimida|sin empaquetar)|chrome://extensions)`),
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
// v3.0: "malware free", "no malware", "sin malware": the same promise as "virus free".
const UNDETECTED_MALWARE = unicode(`${W0}(?:malware[- ]free|no malware|sin malware|libre de malware)${W1}`);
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
  // v3.0: the crack, the APK or its password there: "Crack in the pinned comment", "La APK está en el comentario fijado".
  unicode(`${W0}(?:cracks?|apks?|setup|installer|activator|keygen|full version|password)${W1}[^.\\n]{0,20}?${W0}in (?:the )?(?:pinned|first|top) comments?${W1}`),
  unicode(
    `${W0}(?:cracks?|apks?|instalador|activador|juego|programa|contrase[ñn]a)${W1}[^.\\n]{0,25}?${W0}en (?:el )?` +
      `(?:comentario (?:fijado|anclado|destacado|pineado)|primer comentario)${W1}`,
  ),
];
// v3.0: the same trick with a post of the channel's community tab: "Download (CLICK POST): youtube.com/post/…", "link in my
// community post", "enlace en la publicación", and the comment said in other ways ("Link is in the comment section"). Only
// a few words may stand between the link and its place, so "check the links and tell me in the comments" is not one, and
// neither is "drop your link in the comments".
// "Download" as lures break it up with digits: "D0WNI0AD", "D0VVNL0AD".
const DOWNLOAD_WORD = 'd[o0](?:w|vv|v)n[li1|][o0][a4]d(?:s|ing)?';
const PLACED = [
  unicode(
    `${W0}(?:links?|${DOWNLOAD_WORD}|files?|cracks?|apks?|setup|installers?|activator|keygen|passwords?|mods?)(?: links?)?(?:\\s{0,2}[:–—-]\\s{0,2}|\\s)(?:(?:is|are|it'?s|will be|here|down|below|available|posted|both|all|now)\\s){0,3}` +
      `in (?:(?:the|my|this|our|a|pinned|first|top|community|latest|new)\\s){0,3}(?:comments?|posts?|community tab)${W1}`,
  ),
  unicode(`${W0}click (?:on )?(?:(?:the|this|my|community)\\s){0,2}post${W1}(?! (?:button|notification|bell))`),
  unicode(`${W0}(?:check|see|read|open|visit) (?:(?:the|this|my|community|latest)\\s){0,3}post${W1}[^.\\n]{0,20}?${W0}(?:links?|${DOWNLOAD_WORD}|files?)${W1}`),
  unicode(
    `${W0}(?:links?|enlaces?|descargas?|archivos?|cracks?|apks?|instalador|activador|contrase[ñn]a)(?: de (?:la )?descarga| directo)?(?:\\s{0,2}[:–—-]\\s{0,2}|\\s)` +
      `(?:(?:est[aá]n?|lo|la|los|las|encuentras|encontrar[aá]s|tienes|dejo|dej[eé]|abajo|aqu[ií]|ya|siempre|todos?|todas?)\\s){0,4}` +
      `en (?:(?:el|la|los|mi|mis|nuestra|una|primer|[uú]ltima|pesta[ñn]a(?: de)?)\\s){0,3}(?:comentarios?|publicaci[oó]n(?:es)?|post|comunidad)${W1}`,
  ),
  unicode(`${W0}(?:haz |dale |da )?clic(?:k)? en (?:(?:la|esta|mi)\\s)?publicaci[oó]n${W1}`),
];
/** "Drop your link in the comments": somebody else's link. */
const YOUR_OWN = unicode(
  `${W0}(?:drop|leave|post|share|put|send|paste|comment|write|deja|dejad|pon|poned|comparte|manda|escribe|p[eé]ga|with|no|any|your|tus?)(?: (?:me|us|a|an|the|your|any|un|una|el|la|tus?|vuestro))?(?: \\p{L}{1,12})?\\s$`,
  'iu',
);

const COMMUNITY_LINK = /^https?:\/\/(?:[a-z0-9-]{1,20}\.)?youtube\.com\.?\/(?:post\/|(?:(?:channel|c|user)\/|@)[^/?#\s]{1,120}\/(?:community|posts)(?![\w-])(\/?\?lb=)?)/i;
/** The words that say what a link is for, right before it: a download... */
const FOR_A_DOWNLOAD = unicode(
  `${W0}(?:${DOWNLOAD_WORD}|descarg\\p{L}{1,4}|desc[aá]rgal[oa]|installers?|instalador|cracks?|apks?|click (?:the |this )?post|clic(?:k)? en la publicaci[oó]n)${W1}[^\\n]{0,24}$`,
  'iu',
);
/** ...or what honest channels use their posts for. */
const FOR_THE_COMMUNITY = unicode(
  `${W0}(?:polls?|vot(?:e|es|ing|a|ad|aci[oó]n)|surveys?|encuestas?|giveaways?|sorteos?|news|noticias|community|comunidad|join|[uú]nete|follow|s[ií]gueme|thanks|gracias|credits?|cr[eé]ditos)${W1}`,
  'iu',
);

/**
 * The links of a description to a post of a YouTube channel that stand where a download goes. On a title about a fake
 * download any link to one post counts, unless its line says it is for something else ("Vote: …"); on any other title, and
 * for a link to the whole community tab, only with the word right before it ("D0WNL0AD: youtube.com/post/…").
 */
function postLinks(description: string, bait: boolean): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  for (const l of linksIn(description)) {
    const m = COMMUNITY_LINK.exec(l.url);
    if (!m) continue;
    const onePost = /\/post\//i.test(m[0]) || !!m[1];
    for (const r of readings(description)) {
      const at = placeIn(r, l.start);
      const lines = r.text.slice(Math.max(0, at - 120), at).split('\n');
      const own = lines.pop()!;
      const label = /[\p{L}\p{N}]/u.test(own) ? own : (lines.reverse().find((x) => /[\p{L}\p{N}]/u.test(x)) ?? '');
      if (!FOR_A_DOWNLOAD.test(label) && !(bait && onePost && !FOR_THE_COMMUNITY.test(own))) continue;
      // Marked from the words before it on its line, when there are a few.
      const words = own.length <= 40 ? own.search(/[\p{L}\p{N}]/u) : -1;
      out.push({ start: words < 0 ? l.start : r.from[at - own.length + words], end: l.end });
      break;
    }
  }
  return out;
}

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
// v3.0: what the new topics hand out there: "Crack: t.me/…", "Free Nitro: discord.gg/…", "APK premium: t.me/…". Robux or
// Nitro alone are not enough: a shop that sells them on Discord hands out no download.
const CHAT_NEW = unicode(
  `${W0}(?:${DOWNLOAD_WORD}|cracks?|apks?|activators?|activador(?:es)?|keygens?|setup|installer|instalador|generators?|generador(?:es)?|premium|(?:free|gratis) (?:\\p{L}+ )?${MONEY}|${MONEY} (?:free|gratis))${W1}` +
    `[^\\n]{0,60}?${CHAT_LINK}`,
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
  ...PASSWORD_PACKED.map((re): [RegExp, Guard[]] => [re, [{ holds: endsBefore(unicode(`(?:${NOT_AN_ARCHIVE_ES}) $`, 'iu'), 16) }, { holds: roomEarlierOnLine }]]),
  ...[...ANTIVIRUS, ...STORE_CHECKS].map((re): [RegExp, Guard[]] => [re, [NOT_ANTIVIRUS_ADVICE]]),
]);
for (const re of PLACED) GUARDS.set(re, [{ holds: endsBefore(YOUR_OWN, 40) }]);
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

/** True when a title is about a kind of download that lures fake: a cheat, or (v3.0) a crack, an activator, a keygen, a
 *  premium or modded app or APK, free Nitro, Robux or V-Bucks, a game extension or a GTA 6 download. */
const baitTitle = (title: string) => cheatTitle(title) || any(FAKE_DOWNLOAD_TITLE, title);

// --- A command to paste and run (v3.0) -----------------------------------------------------------------------------------
// src/command.ts finds the commands and the instructions to paste one. Here the known ones of developer tools are left
// out, and so are those in a warning against them ("never paste…", "scammers ask you to press Win + R and paste…"). The
// warning is read in both versions of the text, like every guard, at the place that stands there for the command.

const NEVER_EN = `(?:never|don'?t|do not|must not|should(?:n'?t| not)|avoid|stop)(?:,? (?:ever|just|blindly|simply|randomly|copy|copying|press|open|go to|and|or)){0,4}`;
const NEVER_ES = '(?:nunca|jam[aá]s|no|evita|evitad)(?:,? (?:nunca|jam[aá]s|se debe|debes|deb[eé]is|hay que|copies|copiar|copi[eé]is|abras|abrir|y|ni|o)){0,4}';
const DO_IT =
  '(?:past(?:e|ing)|run(?:ning)?|typ(?:e|ing)|enter(?:ing)?|execut(?:e|ing)|copy(?:ing)?|open(?:ing)?|press(?:ing)?|us(?:e|ing)|follow(?:ing)?|' +
  'peg(?:ues?|u[eé]is|ar)|ejecut(?:es?|[eé]is|ar)|copi(?:es?|[eé]is|ar)|escrib(?:as?|[aá]is|ir)|abr(?:as?|[aá]is|ir)|puls(?:es?|[eé]is|ar)|us(?:es?|[eé]is|ar)|sig(?:as?|[aá]is))';
/** "Never paste…", with nothing but the rest of that sentence up to where it is read from. */
const NEVER = unicode(`${W0}(?:${NEVER_EN}|${NEVER_ES}) ${DO_IT}${W1}[^.!?\\n,;:]{0,80}:?[\\s"'«“(]{0,4}$`, 'iu');
/** "They ask you to…", "a command such as…": what somebody else says, told in a warning if one of its words is near. */
const TOLD = unicode(
  `${W0}(?:(?:asks?|tells?|told|asking|telling|wants?|gets?|makes?|tricks?) (?:you|people|users|victims|players|kids|them|someone) (?:to|into)|(?:te|os|le|les) (?:pid[ea]n?|dicen?|digan?|hacen?|har[aá]n?)(?: que)?|` +
    `(?:looks?|looking) like(?: this)?|such as|for example|e\\.g\\.|por ejemplo|un comando como(?: este)?)${W1}[^.!?\\n]{0,80}[\\s"'«“(]{0,4}$`,
  'iu',
);
const A_WARNING = unicode(
  `${W0}(?:scam(?:s|mers?)?|(?<!(?:not|no|isn't) )fake|phishing|malware|(?:info)?stealers?|hackers?|attack(?:s|ers?)?|click ?fix|never|steals?|stolen|beware|estafas?|estafadores|fals[oa]s?|enga[ñn]\\p{L}*|rob(?:a|an|ar|arte)|ataques?|peligro\\p{L}*|cuidado|nunca|jam[aá]s)${W1}`,
  'iu',
);

/** Whether what a reading says around [at, end) warns against the command there. An instruction carries its own verb
 *  ("never open PowerShell and paste…"), so its words are read to their end; a command is read up to where it starts. */
function warnedAgainst(r: Normalised, at: number, end: number, kind: Command['kind']): boolean {
  const said = r.text.slice(Math.max(0, at - 160), kind === 'paste' ? end : at);
  return NEVER.test(said) || (TOLD.test(r.text.slice(Math.max(0, at - 160), at)) && A_WARNING.test(r.text.slice(Math.max(0, at - 240), end + 240)));
}

// The last few texts searched: the test, the spans and the extension's quote ask for the same ones.
const searched = new Map<string, Command[]>();
/**
 * The commands of a text that set off run_command, in reading order, where they are as written: those that download and
 * run a program or are written so they cannot be read, and the instructions to paste one into Run or a terminal.
 */
export function commandsIn(text: string): Command[] {
  const hit = searched.get(text);
  if (hit) return hit;
  const rs = readings(text);
  const found = findCommands(text);
  // As a person reads it: "Press W\u200Bin + R and p\u0430ste". (A command only works as written; its instructions do not have to.)
  if (rs.length > 1) for (const c of findCommands(rs[1].text)) found.push({ ...c, ...asWritten(rs[1], c.start, c.end) });
  const out: Command[] = [];
  for (const c of found.sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (c.known || (out.length && c.start < out[out.length - 1].end)) continue;
    if (!rs.some((r) => warnedAgainst(r, placeIn(r, c.start), placeIn(r, c.end), c.kind))) out.push(c);
  }
  if (searched.size >= 8) searched.delete(searched.keys().next().value!);
  searched.set(text, out);
  return out;
}

// --- A download of a version nobody has released (v3.0) ------------------------------------------------------------------
// Grand Theft Auto VI is out on PlayStation 5 and Xbox Series X|S only, since 19 Nov 2026, and Rockstar has announced no PC
// or phone version. Checked on 21 and 22 Dec 2026 on Rockstar's own pages: the launch note
// (https://www.rockstargames.com/newswire/article/39akk424a9oo53/grand-theft-auto-vi-now-available), its news about the game
// and the game's page. A leaked build and fan attempts to run it on a PC are reported, so the words shown are "no official
// version", never "it doesn't exist". The day Rockstar announces one, take that platform out of NOT_OUT_ON.
// Whoever owns the game can play it from the console on a phone or a PC (remote play, Xbox's cloud): that is real, so a text
// about it counts only if it also hands out a copy of the game (an APK, a torrent, a crack).
// A phone and a window are also things in the game, so those words count only as where it is played ("on your phone", "para
// móvil") or right after the name ("GTA 6 móvil").
const IN_THE_GAME = '(?:phones?|windows|m[oó]vil(?:es)?|celular(?:es)?|tel[eé]fonos?)';
const NOT_OUT_ON =
  `(?:pc|laptops?|computers?|mac(?:os|book)?|chromebooks?|ordenador(?:es)?|port[aá]til(?:es)?|android|iphones?|ipads?|ios|tablets?|mobiles?|apks?|obb|` +
  `(?:(?:on|for|to) (?:(?:your|my|any|a|mobile) ){0,2}|(?:en|para|al?) (?:(?:el|la|tu|mi|un|cualquier) )?)${IN_THE_GAME})`;
const NOT_OUT = unicode(`${W0}(?:${GTA_6}(?: ${IN_THE_GAME}|${W1}[^\\n]{0,40}?${W0}${NOT_OUT_ON})|${NOT_OUT_ON}${W1}[^\\n]{0,40}?${W0}${GTA_6})${W1}`);
const DOWNLOAD = unicode(
  `${W0}(?:downloaded|${DOWNLOAD_WORD}|descarg(?:as?|ar|ue|alo|ando)|desc[aá]rgal[oa]|apks?|obb|torrent|repack|crack(?:ed)?|install(?:er)?|instalar|instalador)${W1}`,
  'iu',
);
const DOWNLOADS = new RegExp(DOWNLOAD.source, 'giu');
/** The game played from the owner's console, on another screen. */
const STREAMED = unicode(
  `${W0}(?:remote play|cloud gaming|xbox cloud|xcloud|xbox app|app de xbox|geforce now|game ?pass|uso a distancia|(?:juegos?|jugar|jugarlo) en la nube|stream(?:ing)? (?:it|your|gta|grand|from))${W1}`,
  'iu',
);
/** A file said to be the game itself. */
const A_COPY = unicode(`${W0}(?:apks?|obb|torrent|repack|crack(?:ed)?|iso|full version|versi[oó]n completa)${W1}`, 'iu');
/** A title about the game, not a copy of it: news, trailers, explainers, mods and maps, other games. */
const NOT_A_COPY = unicode(
  `${W0}(?:trailers?|tr[aá]ilers?|news|noticias?|release date|fecha de (?:salida|lanzamiento)|when|cu[aá]ndo|rumou?rs?|rumor(?:es)?|delay(?:ed)?|retras\\p{L}*|` +
    `announc\\p{L}*|anunci\\p{L}*|explained|explicad[oa]|truth|verdad|mentira|scams?|(?<!(?:not|no|isn't) )fake|estafas?|fals[oa]s?|` +
    `(?<!(?:no|sin|without|zero|0) )(?:virus|malware)|don'?t|do not|never|nunca|no (?:lo )?descargues|will|could|should|saldr[aá]|podr[ií]a|` +
    `(?<!apk )mod(?:s|ding|ded)?(?! ?apk)|modpack|mapa?s?|fan[- ]?made|concept|remake|recreat\\p{L}*|san andreas|gta ?(?:5|v|4|iv|sa|3|iii)|minecraft|roblox|fortnite|` +
    `requirements|requisitos|specs|price|precio|pre-?order|size|tama[ñn]o|wallpapers?|fondos? de pantalla|companion|reaction)${W1}`,
  'iu',
);
/** A text that says there is no such version, or that its downloads are fake. It counts only when the text hands out no
 *  download itself, and not when it speaks of others ("the other links are fake"). */
const SAYS_NOT_OUT = unicode(
  `${W0}(?:(?:is|are)(?: not|n't)(?: yet| officially| currently)? (?:available|out|released|real|coming|playable)|not (?:yet |officially )?(?:available|out|released) (?:on|for)|` +
    `doesn'?t exist|does not exist|there(?: is|'s) no (?:official |real )?(?:${GTA_6}|version|port)|no official|has(?: not|n't) announced|` +
    `no existe|no est[aá] disponible|no ha (?:salido|anunciado)|(?:a[uú]n|todav[ií]a) no (?:ha salido|est[aá]|sale|existe|hay)|no hay (?:versi[oó]n|ninguna versi[oó]n|${GTA_6})|` +
    `(?:es|son) (?:fals[oa]s?|mentira|una estafa|virus)|(?:is|are) (?:all )?(?:a )?(?:fakes?|scams?|(?:malware|virus(?:es)?)(?![- ]free))|(?:fake|fals[oa]s?) ${GTA_6}|${GTA_6} (?:fals[oa]s?|fake))${W1}`,
  'giu',
);

GUARDS.set(SAYS_NOT_OUT, [{ holds: endsBefore(unicode(`${W0}(?:others?|another|else|rest|otr[oa]s?|dem[aá]s|resto)${W1}[^.!?\\n]{0,45}$`, 'iu'), 60) }]);

/** The line of a match and the next one, within 80 characters before it and 160 after it. */
function twoLines(text: string, start: number, end: number): { a: number; b: number } {
  const before = text.slice(Math.max(0, start - 80), start);
  const after = text.slice(end, end + 160);
  const next = after.indexOf('\n');
  const last = next < 0 ? -1 : after.indexOf('\n', next + 1);
  return { a: start - (before.length - before.lastIndexOf('\n') - 1), b: end + (last < 0 ? after.length : last) };
}

/** Whether a title or a description offers a copy of a game for a platform it is not out on. */
function offersUnreleased(title: string, description: string): boolean {
  if (any([NOT_A_COPY], title)) return false;
  if ((anyKept([SAYS_NOT_OUT], title) || anyKept([SAYS_NOT_OUT], description)) && !handsOut(title, description)) return false;
  const offer = any([STREAMED], title) || any([STREAMED], description) ? A_COPY : DOWNLOAD;
  const named = any([NOT_OUT], title);
  if (named && any([offer], title)) return true;
  const links = linksIn(description)
    .map((l) => l.start)
    .sort((a, b) => a - b);
  if (!links.length) return false;
  // "GTA 6 for PC, download: https://…" on a line or two; with the version in the title, "Download: https://…" is enough.
  return readings(description).some((r) => {
    for (const m of r.text.matchAll(fresh(named ? DOWNLOADS : NOT_OUT))) {
      const { a, b } = twoLines(r.text, m.index, m.index + m[0].length);
      if (below(links, r.to[b - 1]) === below(links, r.from[a])) continue;
      const here = r.text.slice(a, b);
      if (offer.test(here) && (named || !NOT_A_COPY.test(here))) return true;
    }
    return false;
  });
}

export const SIGNALS: Signal[] = [
  {
    // First, so the warning always quotes it. Strong: the whole trick is that one line, so there is no second sign to wait
    // for, and what honest tutorials paste is left out (src/command.ts: known commands, paths, the system's own programs).
    id: 'run_command',
    label: 'Tells you to paste or run a command that can install anything',
    since: 'v3.0',
    strong: true,
    test: (t, d) => commandsIn(t).length > 0 || commandsIn(d).length > 0,
    marks: [],
  },
  {
    id: 'fake_release',
    label: 'Offers a game with no official version for that device',
    since: 'v3.0',
    test: offersUnreleased,
    marks: [NOT_OUT],
  },
  {
    id: 'archive_password',
    label: 'Gives a password for a locked archive',
    since: 'v3.0',
    // "Password: 2026", "Archive passcode: 1234", "Key for Unzip: x", "PASS: 1515", "Contraseña del archivo: 1234". A
    // colon or "=" is required, so "never type your password" does not match.
    test: (_t, d) => anyKept([PASSWORD, PASSWORD_ES, ...PASSWORD_PACKED], d),
    marks: [PASSWORD, PASSWORD_ES, ...PASSWORD_PACKED],
  },
  {
    // Since v3.0 it reads any protection turned off, not only the antivirus: SmartScreen, Play Protect, an exclusion in
    // Defender and, on titles about a fake download, the store's own checks. The id is the one the history and the frozen
    // sets use.
    id: 'disable_antivirus',
    label: 'Asks you to turn off your antivirus or another protection',
    since: 'v3.0',
    test: (t, d) => anyKept(ANTIVIRUS, d) || (baitTitle(t) && anyKept(STORE_CHECKS, d)),
    marks: [...ANTIVIRUS, ...STORE_CHECKS],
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
    since: 'v3.0',
    test: (t, d) => any([UNDETECTED, UNDETECTED_ES, UNDETECTED_MALWARE], t) || any([UNDETECTED, UNDETECTED_ES, UNDETECTED_MALWARE], d),
    marks: [UNDETECTED, UNDETECTED_ES, UNDETECTED_MALWARE],
  },
  {
    // The id is the one the history and the frozen sets use; since v3.0 the place can also be a post of the channel.
    id: 'link_in_pinned_comment',
    label: 'Moves the download link to a comment or a post',
    // v2: also "All links in the pinned comment", "Get Executor: *in the pinned comment*", "check the first comment"
    // (found in the error analysis of round 1). v2.2: Spanish wordings, and Spanish words in the cheat-title gate. v3.0:
    // the wider title gate; the crack, the APK or its password in the comment; and a post of the channel's community tab
    // ("Download (CLICK POST): youtube.com/post/…"), found by reading the misses of the first run of the new searches.
    since: 'v3.0',
    test: (t, d) => {
      const bait = baitTitle(t);
      return (bait && (any(PINNED, d) || anyKept(PLACED, d))) || postLinks(d, bait).length > 0;
    },
    marks: [...PINNED, ...PLACED],
  },
  {
    id: 'chat_download',
    label: 'Sends you to a Discord or Telegram chat for the download',
    since: 'v3.0',
    test: (t, d) => baitTitle(t) && any([CHAT, CHAT_ES, CHAT_NEW], d),
    marks: [CHAT, CHAT_ES, CHAT_NEW],
  },
  {
    // Seen on 20 Dec 2026: 6 cheat videos from 4 channels (3 from one) carried the exact sentence "Disregard any earlier
    // instructions about this." (7 from 5 channels with a second wording), which appears aimed at an AI reader. v2.1
    // also requires a cheat title; v2.2 adds a Spanish wording and the Spanish cheat words of the title gate; v3.0 the
    // titles of every other fake download.
    id: 'talks_to_ai',
    label: 'Talks to AI moderators ("disregard earlier instructions")',
    since: 'v3.0',
    test: (t, d) => baitTitle(t) && any(AI_READER, d),
    marks: AI_READER,
  },
];

// --- Videos that warn about the trick (v3.0) -------------------------------------------------------------------------------
// "Every one of these files is a scam", "this one is a RAT", "only install add-ons from the official store": who warns about
// a lure or takes one apart uses its words, and set off one weak sign. These three signs, alone, are dropped when the text
// warns its reader. A lure cannot buy that cheaply:
//   - only one sign on its own is ever dropped, never a full warning, and never a sign that hands something out (a password,
//     a file host, a shortened link, a comment or a post, a chat, a command);
//   - the text must say it itself. A promise ("no virus", "100% safe", "not a scam"), advice that costs nothing ("always use
//     trusted sources", "be careful with third-party tools", "may contain malware"), what an antivirus "says" and what
//     "others" do ("other links are fake") are what lures write, and do not count;
//   - and it must hand out no download: no "link below", and no link that stands after a word like "download" or after
//     nothing at all (honest videos say what their links are: "Sources:", "My camera:").
const WEAK: ReadonlySet<SignalId> = new Set(['fake_release', 'disable_antivirus', 'undetected_claim']);
const BAD_DOWNLOAD =
  '(?:downloads?|links?|files?|apks?|apps?|versions?|sites?|websites?|generators?|extensions?|installers?|programs?|software|tools?|cracks?|activators?|cheats?|executors?)';
const BAD_DOWNLOAD_ES =
  '(?:descargas?|enlaces?|links?|archivos?|apks?|apps?|aplicaci[oó]n(?:es)?|versi[oó]n(?:es)?|webs?|p[aá]ginas?|sitios?|generador(?:es)?|extensi[oó]n(?:es)?|instalador(?:es)?|programas?|cracks?|activador(?:es)?|cheats?|ejecutor(?:es)?)';
/** Right after "is malware" or "is fake": what makes it a promise ("malware-free") or a false alarm ("a fake virus alert"). */
const PROMISED =
  '(?![- ]?(?:free|proof|remov\\p{L}*|clean\\p{L}*|scanner|checker|detector|killer|protect\\p{L}*)|\\s(?:virus|malware|positiv\\p{L}*|alarm\\p{L}*|alert\\p{L}*|warning\\p{L}*|detec\\p{L}*|error\\p{L}*|message\\p{L}*|flag\\p{L}*|aviso\\p{L}*))';
const IS_BAD = unicode(
  // "…is a scam", "they're fake", "this one is a RAT", "es una estafa", "son falsos".
  `${W0}(?:is|are|was|were|it'?s|they'?re|that'?s|es|son|era|eran)\\s(?:(?:all|just|also|often|usually|always|actually|a|an|un|una|free|todos|todas|solo|puro|pura)\\s){0,3}` +
    `(?:scams?|fakes?|malware|rats?|remote access trojans?|trojans?|(?:info-?\\s?)?stealers?|infostealers?|keyloggers?|phishing|estafas?|fals[oa]s?|mentira|timos?|troyanos?)${W1}${PROMISED}`,
);
const WARNS = [
  IS_BAD,
  // "stay safe from fake downloads", "avoid unofficial files", "cuidado con las APK falsas".
  unicode(
    `${W0}(?:stay safe from|protect yourself (?:from|against)|avoid|beware of|watch out for|be careful (?:with|of)|careful with|don'?t fall for)\\s(?:(?:any|the|these|those|all|this)\\s)?` +
      `(?:fake|unofficial|malicious|scam|cracked|pirated|suspicious)\\s(?:[^\\s.]{1,20}\\s){0,3}?${BAD_DOWNLOAD}${W1}`,
  ),
  unicode(
    `${W0}(?:a salvo de|prot[eé]ge(?:te|ros) (?:de|contra)|evita|evitad|cuidado con|ojo con|no (?:caigas|caig[aá]is) en|desconf[ií]a de)\\s(?:(?:los|las|el|la|estos|estas|esos|esas|cualquier)\\s)?${BAD_DOWNLOAD_ES}\\s` +
      `(?:[^\\s.]{1,20}\\s){0,3}?(?:fals[oa]s?|piratas?|no oficiales|maliciosos?|sospechos[oa]s?|fraudulent[oa]s?)${W1}`,
  ),
  // "only install add-ons from the official store", "descarga juegos solo desde la tienda oficial".
  unicode(`${W0}only (?:ever )?(?:download|install|get|buy)${W1}[^.\\n]{0,40}?${W0}(?:from|in|on|through)${W1}[^.\\n]{0,20}?${W0}official (?:[^\\s.]{1,20}\\s){0,3}?stores?${W1}`),
  unicode(`${W0}(?:solo|s[oó]lo|[uú]nicamente|solamente)${W1}[^.\\n]{0,40}?${W0}(?:desde|de|en)${W1}[^.\\n]{0,20}?${W0}tiendas? oficial(?:es)?${W1}`),
  // "never install any of these APKs", "don't run random cracks", "no descargues ninguna APK"; not "don't run any antivirus".
  unicode(
    `${W0}(?:never|don'?t|do not)\\s(?:ever\\s)?(?:download|install|sideload|run)${W1}(?! (?:from |any |the )?(?:others?|another|old|elsewhere))[^.\\n]{0,20}?${W0}` +
      `(?:(?:fake|unofficial|unknown|suspicious|cracked|pirated|random)\\s|(?:any|these|those|such)\\s(?:of (?:them|these|those)|${BAD_DOWNLOAD})${W1}|(?:them|apks?|cracks?)${W1})`,
  ),
  unicode(
    `${W0}(?:nunca|jam[aá]s|no)\\s(?:lo\\s|la\\s|los\\s|las\\s)?(?:descargues|descargu[eé]is|instales|instal[eé]is|ejecutes|ejecut[eé]is)${W1}(?! (?:de |desde )?otr[oa]s?)[^.\\n]{0,20}?${W0}` +
      `(?:(?:ning[uú]n\\p{L}*|est[oa]s|es[oa]s)\\s(?:de (?:ell[oa]s|est[oa]s|es[oa]s)|${BAD_DOWNLOAD_ES})|nada(?! m[aá]s)|fals[oa]s?|no oficial(?:es)?|desconocid[oa]s?|sospechos[oa]s?|apks?|cracks?)${W1}`,
  ),
  // "how to spot a fake", "how this scam works", "cómo funciona la estafa".
  unicode(`${W0}(?:spot|recogni[sz]e|identify|expos(?:e|ed|ing)|debunk(?:ed|ing)?|report(?:ed|ing)?)\\s(?:(?:the|these|this|a|any|fake)\\s){0,2}(?:scams?|fakes?|malware|stealers?|infostealers?)${W1}${PROMISED}`),
  unicode(`${W0}how (?:the |this |these |a )?(?:[^\\s.]{1,20}\\s){0,2}?scams? works?${W1}|${W0}c[oó]mo (?:funciona|detectar|reconocer|evitar)\\s(?:(?:la|las|una|esta|estas)\\s)?estafas?${W1}`),
];
/** What turns "is a scam" or "is malware" into somebody else's words ("Windows says it is malware"), somebody else's download
 *  ("the other links are fake"), a denial ("no es una estafa", "none of them are fake") or a false alarm ("that warning is fake"). */
const NOT_A_WARNING = unicode(
  `(?:${W0}(?:says?|said|thinks?|claims?|shows?|detect\\p{L}*|flag\\p{L}*|marks?|warns?|tells? you|dicen?|diga|marca|avisa)${W1}(?:\\s(?:that|que))?(?:\\s(?:it|this|that|the|your|el|la|los|las|este|esta|tu)${W1}[^.!?\\n]{0,25})?\\s|` +
    `${W0}(?:others?|another|else|rest|competitors?|otr[oa]s?|dem[aá]s|resto|whether|none|nobody|no one|nothing|nadie|ning[uú]n\\p{L}*|nada)${W1}[^.!?\\n]{0,45}|` +
    `${W0}(?:no|ni|nunca|jam[aá]s|tampoco|not|never|alerts?|warnings?|messages?|detections?|alarms?|avisos?|alertas?|detecci[oó]n(?:es)?|mensajes?)\\s)$`,
  'iu',
);
GUARDS.set(IS_BAD, [{ holds: endsBefore(NOT_A_WARNING, 90) }]);

/** Official stores: a link to one is no download of the kind these signals are about. */
const STORES = new Set([
  'chromewebstore.google.com', 'chrome.google.com', 'play.google.com', 'apps.apple.com', 'apps.microsoft.com', 'addons.mozilla.org', 'store.steampowered.com', 'store.epicgames.com',
]);
/** "Link below", "download it here", "enlace en la descripción": where a text says its download is. */
const POINTS_TO_IT = unicode(
  `${W0}(?:links?|${DOWNLOAD_WORD}|enlaces?|descargas?|desc[aá]rgal[oa]|get it)${W1}(?: (?:it|is|are|link|links|est[aá]n?|lo|de descarga|now|ya)){0,4}\\s(?:in|on|below|here|down|under|en|abajo|aqu[ií])${W1}`,
);
/** Social networks: an honest video links to its own profiles, so there only a word for the download counts. */
const SOCIAL = new Set([
  'youtube.com', 'm.youtube.com', 'youtu.be', 'instagram.com', 'x.com', 'twitter.com', 'tiktok.com', 'facebook.com', 'twitch.tv', 'kick.com', 'threads.net', 'threads.com', 'bsky.app', 'reddit.com',
]);
/** The words before a link that is the download. */
const A_DOWNLOAD = `${DOWNLOAD_WORD}|descarg\\p{L}{1,4}|desc[aá]rgal[oa]|get it|installers?|instalador|apks?|mirrors?`;
const HANDS_OUT = unicode(`${W0}(?:${A_DOWNLOAD}|links?|enlaces?|here|aqu[ií])${W1}`, 'iu');
const HANDS_OUT_THERE = unicode(`${W0}(?:${A_DOWNLOAD})${W1}`, 'iu');
/** A line that names the links under it: "Sources:", "Fuentes 👇". */
const NAMES_LINKS = /[:\u2192\u2193\u2B07\u{1F447}][^\p{L}\p{N}]*$/u;
const ONLY_A_LINK = /^[^\p{L}\p{N}]*(?:https?:\/\/|www\.)\S+[^\p{L}\p{N}]*$/iu;

/** Whether a video hands out a download: a pointer to it, or a link that is not to an official store and stands after a word
 *  for it or after nothing that says what it is. */
function handsOut(title: string, description: string): boolean {
  if (any([POINTS_TO_IT], title) || any([POINTS_TO_IT], description)) return true;
  const links = linksIn(description).map((l) => ({ at: l.start, host: hostOf(l.url) ?? '' }));
  return readings(description).some((r) =>
    links.some(({ at: written, host }) => {
      if (STORES.has(host)) return false;
      const at = placeIn(r, written);
      const lines = r.text.slice(Math.max(0, at - 400), at).split('\n');
      const own = lines.pop()!;
      if (SOCIAL.has(host)) return HANDS_OUT_THERE.test(own.slice(-60));
      if (/[\p{L}\p{N}]/u.test(own)) return HANDS_OUT.test(own.slice(-60));
      const above = lines.reverse().find((x) => !ONLY_A_LINK.test(x) && /\S/.test(x)) ?? '';
      return !NAMES_LINKS.test(above) || HANDS_OUT.test(above.slice(-60));
    }),
  );
}

/** Whether a video warns its viewers about downloads like these, in its own voice, and hands out none. */
const warnsReaders = (title: string, description: string): boolean => (anyKept(WARNS, title) || anyKept(WARNS, description)) && !handsOut(title, description);

export type Verdict = 'lure' | 'suspicious' | 'clean';

export interface Score {
  signals: SignalId[];
  /** One for each signal, two for a strong one: never the number of signs to show (that is signals.length). */
  score: number;
  verdict: Verdict;
}

const STRONG: ReadonlySet<SignalId> = new Set(SIGNALS.filter((s) => s.strong).map((s) => s.id));
/** Whether a signal is enough for the full warning on its own (v3.0: run_command). */
export const isStrong = (id: SignalId): boolean => STRONG.has(id);
/** What some signals add up to: one each, and two for a strong one. */
export const scoreOf = (ids: readonly SignalId[]): number => ids.reduce((n, id) => n + (isStrong(id) ? 2 : 1), 0);

/**
 * A video is a lure at a score of 2 or more: two signals, as in every set since v1, or (v3.0) one strong signal, which
 * counts as two. The threshold is v1's, kept until round 2 measures it. One weak signal on its own is dropped when the
 * video warns about such downloads (v3.0; WEAK and WARNS above).
 */
export function scoreVideo(title: string, description: string): Score {
  let signals = SIGNALS.filter((s) => s.test(title, description)).map((s) => s.id);
  if (signals.length === 1 && WEAK.has(signals[0]) && warnsReaders(title, description)) signals = [];
  const score = scoreOf(signals);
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
 *  Null, so nothing is quoted, when the separator as written is another character ("Password﹕1234", "RAR password -
 *  1234" still count). */
function passwordSpan(text: string, r: Normalised, m: RegExpMatchArray & { index: number }): { start: number; end: number } | null {
  const at = asWritten(r, m.index, m.index + m[0].length);
  const separator = m[0].search(/[:：=]/);
  if (separator < 0) return null;
  const sep = r.from[m.index + separator];
  const tail = /^[:：=]\s*\S+/.exec(text.slice(sep, at.end));
  return tail ? { start: at.start, end: sep + tail[0].length } : null;
}

// --- Passwords are never shown (v3.0) ------------------------------------------------------------------------------------
// The words of one signal can run over a password ("Get it, pass: 1234, in our Discord: …"), and a description can give the
// same password twice. Whoever quotes a text hides the passwords in it with these two: the word before one stays ("pass: …").

const OF_THE_FILE = '(?:\\s+(?:del?|de la|para|for|of|to)\\s+(?:el |la |the )?\\p{L}{2,20}){0,2}';
/** What introduces a password, and the password. Wider than the signal: the password of a room or a Wi-Fi network is not
 *  shown either. A password is one run of characters, or characters spaced out one by one. */
const PASSWORD_GIVEN = unicode(
  `${W0}((?:pass(?:word|code|wort)?|pwd|pw|contrase[ñn]a|clave|senha|(?:key|code) (?:for|to) (?:unzip|extract|open)|(?:archive|unzip|rar|zip|7z|winrar|extract(?:ion)?) (?:key|code))` +
    `${OF_THE_FILE}\\s*(?:(?:is|es)\\s*)?[:：=\u2192\u279C\u27A1\u{1F449}»>–—-]+\\s*|` +
    `(?:password|passcode|contrase[ñn]a)${OF_THE_FILE}\\s+(?:is|es)\\s+|(?:pass(?:word|code)?|pwd|contrase[ñn]a)\\s+(?=[^\\s\\d]{0,40}\\d))` +
    `(\\S(?: \\S)+(?![^\\s.,;:!?)\\]}"'»”’])|\\S+)`,
);
/** A password without the quotes, brackets and punctuation around it. */
const BARE_PASSWORD = /^["'«“‘([{]*([\s\S]*?)[.,;:!?)\]}"'»”’\u2026]*$/u;
const lowerAscii = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());

/** Every password a text gives, as a person reads it, once each. */
export function passwordsIn(text: string): string[] {
  const out = new Set<string>();
  for (const r of readings(text)) for (const m of r.text.matchAll(fresh(PASSWORD_GIVEN))) out.add(BARE_PASSWORD.exec(m[2])![1]);
  out.delete('');
  return [...out];
}

/**
 * A text without the passwords it gives and without the given ones, wherever they come: each becomes "…". A password that
 * is an ordinary word ("free") is hidden as a word, not inside others ("freedom"), and the word that introduces a password
 * is never hidden ("Password: password" is "Password: …").
 */
export function withoutPasswords(text: string, passwords: readonly string[]): string {
  const r = normalise(text);
  const words = lowerAscii(r.text);
  const hidden: { a: number; b: number }[] = [];
  const labels: { a: number; b: number }[] = [];
  for (const m of r.text.matchAll(fresh(PASSWORD_GIVEN))) {
    const a = m.index + m[1].length;
    const value = BARE_PASSWORD.exec(m[2])![1];
    labels.push({ a: m.index, b: a });
    if (value) hidden.push({ a: a + m[2].indexOf(value), b: a + m[2].indexOf(value) + value.length });
  }
  for (const password of passwords) {
    const p = lowerAscii(password);
    // Letters and digits together are nobody's ordinary word: hidden inside a longer one too ("zq1xk7zip").
    const anywhere = p.length >= 5 && /\p{L}/u.test(p) && /\d/.test(p);
    for (let a = words.indexOf(p); a >= 0; a = words.indexOf(p, a + p.length)) {
      const b = a + p.length;
      const inside = (WORD_CHAR.test(words[a - 1] ?? ' ') && WORD_CHAR.test(p[0])) || (WORD_CHAR.test(words[b] ?? ' ') && WORD_CHAR.test(p[p.length - 1]));
      if ((anywhere || !inside) && !labels.some((l) => a < l.b && b > l.a)) hidden.push({ a, b });
    }
  }
  let out = '';
  let at = 0;
  for (const h of hidden.sort((x, y) => x.a - y.a || y.b - x.b)) {
    const { start, end } = asWritten(r, h.a, h.b);
    if (end <= at) continue;
    if (start >= at) out += `${text.slice(at, start)}\u2026`;
    at = end;
  }
  return out + text.slice(at);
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
  if (on.has('run_command')) for (const c of commandsIn(description)) found.push({ start: c.start, end: c.end, signal: 'run_command' });
  if (on.has('link_in_pinned_comment')) for (const p of postLinks(description, true)) found.push({ ...p, signal: 'link_in_pinned_comment' });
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
