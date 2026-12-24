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
//   v3.1  what the title gives away, and fewer false alarms. "Photoshop crack", "aimbot free download", "Nitro generator":
//         the title often says what is on offer, and v3.0 only read it to open the gate. Two new signals that count only
//         beside another one, never alone: bait_title (the title offers a cheat, a crack, a hacked app, a generator or a
//         script) and download_link (a link to it on a site that is no official store). Neither counts under a title that
//         asks, warns, teaches or tells a story, for a maker's own trial, nor for a cheat only named beside a weak sign,
//         which may be a paid one. 56 more link lockers and short links, and Discord invites on dsc.gg.
//         And honest videos are left alone more often: the gate no longer opens on a cheat sheet, study hacks, an exam to
//         crack or an ESP32; "avoid links in comments" points to none; a Discord "to get help" hands out nothing; the
//         short links and shared files class notes come with say nothing under an ordinary title; and several weak signs
//         are dropped, as one was, when both the title and the text ask or warn. It comes from reading, on 22 and 23 Dec
//         2026, what v3.0 missed in the labels of round 1 and in searches made for this, and what it flagged wrongly: two
//         of the 33 videos of the first downloads census that could be read again, which held most of its views. On the
//         1,214 distinct videos of the two raw exports 232 more of the 849 from the lure searches are lures (211 to 443),
//         and 2 more of the 365 control videos (2 to 4); none stops being one. docs/DATA.md gives what was read, blind
//         and not, and what still gets through. No blind round has measured it yet.
//   v3.2  fewer false alarms, and no new signal. Reading v3.1's warnings one by one on 24 Dec 2026, in searches made for this,
//         found five honest videos of three kinds. A photo lesson that removes a crack read as a cracked Photoshop: a crack in
//         a picture or in a thing ("cracked paint texture", "wall crack effect") is no cracked program. A free program that
//         does what a paid one does read as the paid one for free: "a free Pro Tools clone", "free vs Pro" and "alternativa
//         gratis a Premiere Pro" offer another one, and so does "a free CapCut Pro: …" when the text says that it is open
//         source. And a tool that advertises itself as "100% safe" got the full warning for the bit.ly beside it: in the
//         text of an ordinary video neither says anything now, and a title that says it keeps the small note ("no virus" and
//         "undetected" still count, and so do links that open after ads). Pro Tools is also a program that can be cracked.
//         On the 1,214 distinct videos of the two raw exports it changes no verdict and no signal. docs/DATA.md says what
//         was read. No blind round has measured it yet.
//   v3.3  two small notes fewer, and no new signal. Reading the small notes of one search for honest tutorials on 24 Dec 2026
//         found two with nothing behind them: "Marketplace Pass: minecraft.net/…" read as the password of an archive, and "sin
//         baneo" among the tags of an XP map for Fortnite. "No ban" alone now says nothing when the title offers no fake
//         download and gives nothing away and the video hands out none; "undetected" and "no virus" count as before.
//         On the 1,214 distinct videos of the two raw exports one control video loses the small note of the password, and
//         nothing else changes. No blind round has measured it yet.
// SIGNAL_SET is written into every census run, so a change of rules never looks like a change in the world.

import { findCommands, type Command } from './command.ts';
import { findLinks, hostOf, trimDots, trimEnd } from './defang.ts';

export const SIGNAL_SET = 'v3.3';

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
  | 'talks_to_ai'
  | 'bait_title'
  | 'download_link';

export interface Signal {
  id: SignalId;
  /** Short English label shown to students in the extension. */
  label: string;
  /** The set that last changed this signal's rule (its words or hosts). How every signal reads the text (normalise())
   *  is not part of any rule. */
  since: 'v1' | 'v2' | 'v2.1' | 'v2.2' | 'v2.3' | 'v3.0' | 'v3.1' | 'v3.2' | 'v3.3';
  /** Enough for the full warning on its own: it counts as two (v3.0; see scoreVideo). */
  strong?: true;
  /** Counts only beside another sign, never alone (v3.1; see scoreVideo). */
  beside?: true;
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
// titles borrow from English ("HACKS", "CHEATS", "executors"). v3.1 leaves out their everyday uses, which opened the gate on
// honest videos, most of them for students: "Python cheat sheet", "GTA cheat codes", "10 study hacks", "hacks for exams",
// "Minecraft building hacks", a Java executor, a fuel injector, an ESP-32 board.
const AT_SCHOOL_OR_HOME =
  '(?:study(?:ing)?|school|college|uni(?:versity)?|students?|exams?|revision|homework|maths?|science|note[- ]taking|reading|writing|essay|productivity|planner|life|everyday|daily|' +
  'food|cooking|kitchen|baking|cleaning|laundry|home|house|room|diy|crafts?|travel|packing|camping|beauty|hair|makeup|nails?|skincare|fashion|clothing|parenting|mom|baby|budget|career|job|interview|' +
  'health|fitness|gym|diet|sleep|brain|psychology|camera|photo(?:graphy)?|drawing|guitar|piano|garden(?:ing)?|ikea|lego|disney|excel|powerpoint|notion|canva|' +
  'build(?:ing)?|redstone|decorat(?:ion|ing)|design|interior|furniture|storage)';
const FOR_SCHOOL_OR_HOME =
  '(?:for|to|de|para) (?:(?:your|the|la|el|los|las|tu) )?(?:school|study\\p{L}*|students?|exams?|class(?:es)?|college|homework|life|home|kitchen|cooking|travel\\p{L}*|' +
  'estudi\\p{L}*|escuela|cole(?:gio)?|clase|ex[aá]men(?:es)?|vida|casa|cocina|viaj\\p{L}*|limpi\\p{L}*|organi[sz]\\p{L}*)';
const CHEAT_TITLE = unicode(
  `${W0}(?:(?<!${W0}sims(?: ?\\d)? )cheats?(?![- ](?:sheets?|codes?|days?|meals?)${W1})|(?<!${W0}${AT_SCHOOL_OR_HOME}[- ])hacks?(?! ${FOR_SCHOOL_OR_HOME}${W1})|` +
    `(?<!${W0}(?:java|spring|spark|thread(?:[- ]?pool)?|airflow|jenkins)[- ])executors?(?! (?:framework|service|of)${W1})|` +
    `(?<!${W0}(?:fuel|diesel|petrol|gas)[- ])injectors?(?! (?:pumps?|nozzles?|cleaner|seals?)${W1})|` +
    `mod ?men[uú]|men[uú] mod|aimbot|(?<![[(/])esp(?![\\])/]|[- ](?:32|8266|now|home|idf)${W1})|wallhack|hacked client|` +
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
// good player, not a cracked program. v3.1: nor is an exam to crack ("How to crack NEET in the first attempt"), a cracked
// screen or "un crack del fútbol"; a pack of "Premiere Pro free transitions" is not the program; and scripts for a game
// executor open the gate too ("Blox Fruits script no key").
const GTA_6 = '(?:gta|grand theft auto)[ -]?(?:6|vi|six|seis)';
const MONEY = '(?:nitro|robux|v-?bucks|pavos|minecoins|gift ?cards?|tarjetas? (?:de )?regalo)';
/** What people crack that is no program. */
const NO_PROGRAM =
  `(?:(?:your|his|her|my|their|our|open|down|up|into|cocaine|epidemic|eggs?|jokes?|knuckles|passwords?|hash(?:es)?|wi-?fi|wpa\\d?|pins?|contrase[ñn]as?|encryption|codes?|ciphers?)${W1}|(?:the|an?|any|this|every) (?!app|software|game|program|photoshop|windows)|` +
  `del? (?:f[uú]tbol|bal[oó]n|deporte|equipo|barrio|mundial|champions|liga|tenis|baloncesto)${W1}|(?:in|on) (?:the|a|my|your) (?:wall|wind|screen|ice|road|ceiling|phone|glass|tooth|concrete|floor|foundation))`;
/** Things that crack, and the pictures of them that photo lessons mend or draw (v3.2): "how to remove a crack from a photo",
 *  "cracked paint texture", "wall crack effect". */
const CRACKED_THING = '(?:walls?|glass|paint|concrete|ground|plates?|stones?|windshields?|driveways?|foundations?|ceilings?|floors?|asphalt|pottery|ceramics?)';
const PICTURE = `(?:photos?|photographs?|pictures?|images?|portraits?|paintings?|scans?|faces?|skin|surfaces?|mirrors?|earth|mud|soil|leather|ice|marble|wood|${CRACKED_THING})` +
  // "Cracked Photo Editor", "Paint Tool", "Skin Changer": names of programs.
  `(?! (?:editors?|editing|studio|lab|apps?|apks?|software|tools?|makers?|pro|premium|plus|ai|net|manager|viewer|mechanic|booth|director|swap(?:per)?|changers?|upscalers?|enhancers?|generators?|scanners?|converters?|downloaders?|suite|clients?|\\d)${W1})`;
const DRAWN = '(?:effects?|textures?|brush(?:es)?|overlays?|patterns?|lettering|removal|repairs?|restoration|retouch(?:ing)?|fillers?|sealers?|sealants?)';
const MENDING =
  `(?:(?:remov(?:e|es|ing)|heal(?:s|ing)?|fill(?:s|ing)?|eras(?:e|es|ing)|retouch(?:es|ing)?) (?:(?:the|an?|any|all|these|those|small|big|old) ){0,2}|` +
  `(?:fix|repair|hid)(?:e|es|s|ing)? (?:the|an?|any|all|these|those|small|big) )`;
const CRACK = unicode(
  `${W0}(?<!${W0}(?:un|unos|eres|qu[eé]) )(?<!${W0}${MENDING})(?<!${W0}${CRACKED_THING} )(?:pre-?)?(?:crack(?:s|ead[oa]s?|ear)?(?! (?:${NO_PROGRAM}|${DRAWN}${W1}|(?:from|in|on|of) (?:(?:the|an?|my|your|any|old) ){0,2}${PICTURE}${W1}))|` +
    `cracked(?! (?:at|on|in|player|aim|my|the|his|her|open|up|screens?|phones?|iphones?|ipads?|heels?|lips|ribs?|wind\\p{L}*|eggs?|teeth|tooth|${PICTURE}|${DRAWN})${W1}))${W1}`,
);
/** An exam, an interview or a job to crack. */
const EXAM = unicode(
  `${W0}(?:exams?|ex[aá]men(?:es)?|interviews?|entrevistas?|jobs?|jee|neet|upsc|ssc|cgl|ias|ips|cuet|nda|clat|rrb|ntpc|ibps|sbi|ctet|cbse|icse|ielts|toefl|gre|gmat|lsat|mcat|usmle|olympiads?|` +
    `(?:first|1st|one|single) attempt|syllabus|aptitude|placements?|internships?|faang|leetcode|dsa|toppers?|oposici[oó]n(?:es)?|selectividad|ebau|pau)${W1}`,
  'iu',
);
const KEYGEN = unicode(`${W0}(?:key ?gens?(?! music)|kms(?:pico|auto)?|pre-?activated|preactivad[oa]s?)${W1}`);
const ACTIVATOR = unicode(`${W0}(?:activators?|activador(?:es)?)${W1}`);
/** Things made with or for a paid program: presets, templates, a trial, a course. */
const NOT_THE_PROGRAM =
  '(?! (?:trials?|prueba|presets?|transitions?|transiciones|templates?|plantillas?|plug-?ins?|luts?|overlays?|packs?|sounds?|sonidos|effects?|efectos|titles?|t[ií]tulos|courses?|cursos?|tutorials?|tutorial(?:es)?|' +
  'class(?:es)?|clases?|lessons?|resources?|recursos|assets?|projects?|proyectos?|alternatives?|alternativas?|icons?|iconos|fonts?|fuentes|samples?|loops?|beats?|drum kits?|tips|shortcuts?|atajos|vs)(?![\\p{L}\\p{N}_]))';
/** Words that set a free thing beside the paid one (v3.2): "free vs Pro", "gratis a CapCut Pro", "from Free to Premium". */
const COMPARES = `(?!(?:to|a|al|and|y)${W1})(?!(?:\\p{L}+ )?(?:vs|versus|or|o|than|que|like|como)${W1})`;
/** Paid apps "free" or "unlocked". Pro Tools is the name of a program (v3.2). */
const PREMIUM = [
  unicode(`${W0}(?:premium|pro|plus|full version|versi[oó]n (?:completa|full|premium|pro)) (?:for )?(?:free|gratis|unlocked|desbloquead[oa]|crack(?:ed)?|mod|hack|lifetime|de por vida)${W1}${NOT_THE_PROGRAM}`),
  unicode(`${W0}(?:free|gratis|unlocked|desbloquead[oa]) ${COMPARES}(?:\\p{L}+ ){0,2}(?:premium|pro(?! tools${W1})|full version|versi[oó]n completa)${W1}${NOT_THE_PROGRAM}`),
];
/** A title about another program, which does what the paid one does (v3.2): "free Pro Tools clone", "alternativa gratis a Premiere Pro". */
const ANOTHER_PROGRAM = unicode(`${W0}(?:alternatives?|alternativas?|clon(?:es?|s)?|replacements?|sustitut[oa]s?|reemplazos?|instead of|en (?:lugar|vez) de|better than(?! (?:ever|before))|mejor(?:es)? que(?! (?:nunca|antes))|similar (?:to|a)|parecid[oa]s? a)${W1}`, 'iu');
/** A paid app the title offers for free or unlocked. */
const paidForFree = (title: string) => any(PREMIUM, title) && !any([ANOTHER_PROGRAM], title);
/** Generators of Nitro, Robux, V-Bucks or gift cards. */
const GENERATOR = unicode(`${W0}${MONEY} (?:\\p{L}+ ){0,2}(?:generators?|generador(?:es)?|hack)${W1}|${W0}(?:generador de|generator (?:for|of)) (?:\\p{L}+ )?${MONEY}${W1}`);
/** Scripts for a game executor: "Blox Fruits script no key", "Meow Hub V1.2 keyless", "script auto steal". */
const EXPLOIT = '(?:no key|key ?less|sin key|sin clave|auto[- ]?(?:farm|steal|raid|quest|fish|collect|parry|aim|shoot|win)|silent aim|aimbot|rapid fire|no recoil|kill aura|god mode|dupe)';
/** Games inside Roblox that people look up scripts for: a script for one of them is always for an executor. */
const ROBLOX_GAME =
  '(?:blox ?fruits?|steal an? \\p{L}+|grow a garden|adopt me|pls donate|mm2|murder mystery(?: 2)?|brookhaven|da hood|arsenal|bedwars|99 nights(?: in the forest)?|fisch|king legacy|blade ball)';
const SCRIPT = unicode(
  `${W0}(?:scripts?|hub)${W1}[^\\n]{0,80}?${W0}${EXPLOIT}${W1}|${W0}${EXPLOIT}${W1}[^\\n]{0,80}?${W0}(?:scripts?|hub)${W1}|` +
    `${W0}${ROBLOX_GAME}${W1}[^\\n]{0,30}?${W0}scripts?${W1}|${W0}scripts?${W1}[^\\n]{0,30}?${W0}${ROBLOX_GAME}${W1}`,
);
/** "Warzone Unlock All", "Unlocker", "Unlock tool": every paid skin of a shooter at once. Many are sold (offerOf). */
const UNLOCKER = unicode(
  `${W0}(?:warzone|cod|call of duty|black ops|bo ?[67]|mw ?[234]|modern warfare|valorant|fortnite|r6|rainbow six|apex|cs ?2|marvel rivals)${W1}[^\\n]{0,40}?${W0}(?:unlock(?:er)? (?:all|tools?)|(?:camo |skin |weapon )?unlocker)${W1}|` +
    `${W0}(?:unlock (?:all|tools?)|unlocker)${W1}[^\\n]{0,40}?${W0}(?:warzone|cod|call of duty|black ops|bo ?[67]|mw ?[234]|modern warfare|valorant|fortnite|r6|rainbow six|apex|cs ?2|marvel rivals)${W1}`,
);
/** A game somebody makes: Roblox Studio, "how to make an auto farm script". */
const MAKING_ONE = unicode(`${W0}(?:roblox studio|scripting|how to (?:make|script|code|create|program|build)|c[oó]mo (?:hacer|crear|programar))${W1}`, 'iu');
const FAKE_DOWNLOAD_TITLE = [
  // Keys and activators (cracks and scripts are read apart, in baitTitle).
  KEYGEN,
  ACTIVATOR,
  unicode(`${W0}repacks?${W1}`),
  unicode(`${W0}(?:serial|product|licen[sc]e|activation) (?:keys?|numbers?|codes?)${W1}|${W0}(?:claves?|licencias?) (?:de (?:producto|licencia|activaci[oó]n)|gratis)${W1}`),
  unicode(`${W0}(?:activate|activar?) (?:windows|office)${W1}`),
  // Premium or modded apps, and APKs: apps from outside the store.
  // (paid apps for free are read apart too).
  unicode(`${W0}(?:apks?|modded apps?|apps? (?:mod(?:ded)?|modificad[oa]s?|hack(?:ead[oa]s?)?|crackead[oa]s?))${W1}`),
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
  // v3.1: more short links that only open after ads, a survey or a subscription, as the public projects that skip them list
  // them (bypass.vip, FastForward, Evo-Bypass, BypassNET, URL-Bypasser, bypassurl and vortixworld-end on GitHub, and
  // uBlock Origin's list of link shorteners; read on 23 Dec 2026).
  'linkvertise.net', 'link-to.net', 'link-center.net', 'link-hub.net', 'loot-links.com', 'lootlinks.co', 'lootlink.org', 'links-loot.com', 'linksloot.net', 'lootdest.com', 'lootdest.info',
  'workink.net', 'rekonise.org', 'rkns.link', 'sub2unlock.net', 'sub2unlock.io', 'sub2unlock.me', 'sub4unlock.com', 'sub4unlock.io', 'sub4unlock.me', 'sub2get.com', 'link4sub.com',
  'socialwolvez.com', 'mboost.me', 'bst.gg', 'booo.st', 'bstlar.com', 'bstshrt.com', 'boostylink.com', 'letsboost.net', 'subfinal.com', 'unlocknow.net', 'ytsubme.com', 'complete2unlock.com',
  'link-unlock.com', 'link-unlocker.com', 'linkunlocker.com', 'adfoc.us', 'ouo.press', 'exey.io', 'cuty.io', 'cety.io', 'shorte.st', 'gplinks.co', 'gplinks.in', 'shrinkearn.com', 'shrtfly.com',
  'adshrink.it', 'bc.vc', 'clk.sh', 'fc.lc', 'v.gd', 'paster.so', 'paster.gg', 'shortconnect.com', 'sfl.gl',
]);

const FILE_HOSTS = new Set([
  'mediafire.com', 'app.mediafire.com', 'mega.nz', 'mega.io', 'gofile.io', 'dropbox.com', 'pixeldrain.com',
  'drive.google.com', 'docs.google.com', '1drv.ms', 'sendspace.com', 'upload.ee', 'krakenfiles.com', 'fex.net',
]);

/** Discord and Telegram, where a lure sends people for the download. The one list of chat hosts: the extension's choice
 *  next to a held link (extension/src/logic.ts) should read it from here, and CHAT_LINK below covers every one of them
 *  (test/signals.test.ts checks it). */
export const CHAT_HOSTS: ReadonlySet<string> = new Set(['discord.gg', 'discord.com', 'discordapp.com', 'dsc.gg', 't.me', 'telegram.me', 'telegram.dog']);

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
/** Names so short that prose holds them by accident ("we play in v. gd"): only read whole. */
const TOO_SHORT = new Set(['t.co', 'v.gd', 'bc.vc', 'fc.lc']);
const BREAKABLE = [...SHORTENERS, ...FILE_HOSTS].filter((h) => !TOO_SHORT.has(h)).sort((a, b) => b.length - a.length);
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
// v3.3: nor is "Marketplace Pass: minecraft.net/…".
const NOT_AN_ARCHIVE = 'battle|season|game|marketplace|xbox|premium|vip|royal|party|wi-?fi';
// v3.1: "Password: none" locks nothing.
const NO_PASSWORD = '(?!(?:none|n/a|not? (?:needed|required|password|need)|ninguna|no (?:hay|tiene|lleva|necesita))\\b)';
const PASSWORD = new RegExp(
  `\\b(?<!(?:${NOT_AN_ARCHIVE}) )(pass(?:word|code)?|pwd|key for unzip|archive (?:key|pass(?:word|code)?))\\s*[:：=]\\s*${NO_PASSWORD}\\S+`,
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
    `(?:contrase[ñn]a(?:\\s+${ARCHIVE_ES})?(?:\\s+es)?|(?:clave|pass(?:word)?)\\s+${ARCHIVE_ES}(?:\\s+es)?)\\s*[:：=]\\s*${NO_PASSWORD}\\S+`,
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
const PROMISES = [UNDETECTED, UNDETECTED_ES, UNDETECTED_MALWARE];
// v2.5: ":" then blanks, stars or underscores and blanks is written so that only one split of the blanks can match
// (`\s*[*_]*\s*` read the same words, but tried every split of a run of line breaks, quadratic time).
const PINNED = [
  /\b(?:all )?(?:links?|downloads?)\b[^.\n]{0,20}\b(?:in|from) (?:the )?(?:pinned|first|top) comments?\b/gi,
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
    `${W0}(?:links?|${DOWNLOAD_WORD}|files?|cracks?|apks?|setup|installers?|activator|keygen|passwords?|keys?|mods?|scripts?|executors?|loaders?|menu)(?: links?)?(?:\\s{0,2}[:–—-]\\s{0,2}|\\s)(?:(?:is|are|it'?s|will be|here|down|below|available|posted|pinned|both|all|now)\\s){0,3}` +
      `in (?:(?:the|my|this|our|a|pinned|first|top|community|latest|new)\\s){0,3}(?:comments?|posts?|community tab)${W1}`,
  ),
  unicode(`${W0}click (?:on )?(?:(?:the|this|my|community)\\s){0,2}post${W1}(?! (?:button|notification|bell))`),
  unicode(`${W0}(?:check|see|read|open|visit) (?:(?:the|this|my|community|latest)\\s){0,3}post${W1}[^.\\n]{0,20}?${W0}(?:links?|${DOWNLOAD_WORD}|files?)${W1}`),
  unicode(
    `${W0}(?:links?|enlaces?|descargas?|archivos?|cracks?|apks?|instalador|activador|contrase[ñn]a|claves?|keys?|scripts?)(?: de (?:la )?descarga| directo)?(?:\\s{0,2}[:–—-]\\s{0,2}|\\s)` +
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

/** "Avoid repacks, mirrors and links in comments": advice against such links (v3.1). "Don't use other links, mine is in the
 *  comments" is none. */
const AGAINST_IT = unicode(
  `${W0}(?:avoid|beware of|stay away from|watch out for|careful with|(?:never|don'?t|do not) (?:use|trust|click|open|download|follow)|evita|cuidado con|ojo con|(?:nunca|no) (?:uses|abras|descargues|pulses|sigas|te f[ií]es de))${W1}` +
    `(?:(?!${W0}(?:others?|another|else|otr[oa]s?|but|pero)${W1})[^.!?\\n]){0,60}$`,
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
  '(?:discord(?:app)?\\.com\\.?\\/invite|discordapp\\[\\.\\]com\\/invite|discord\\.gg|discord\\[\\.\\](?:gg|com)|dsc(?:\\.|\\[\\.\\])gg|t\\.me\\.?\\/|t\\[\\.\\]me\\/|telegram)\\S*';
// v3.1: "get help", "get notified" on Discord is no download.
const CHAT = new RegExp(`\\b(?:download|executor|script|key|get(?! (?:help|support|updates?|notified|answers?|in touch|to know)\\b)|loader|cheat|menu)\\b[^\\n]{0,60}${CHAT_LINK}`, 'gi');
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
for (const re of PLACED) GUARDS.set(re, [{ holds: endsBefore(YOUR_OWN, 40) }, { holds: endsBefore(AGAINST_IT, 90) }]);
for (const re of PINNED) GUARDS.set(re, [{ holds: endsBefore(AGAINST_IT, 90) }]);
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
const baitTitle = (title: string) =>
  cheatTitle(title) || any([...FAKE_DOWNLOAD_TITLE, UNLOCKER], title) || paidForFree(title) || (any([CRACK], title) && !any([EXAM], title)) || (any([SCRIPT], title) && !any([MAKING_ONE], title));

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
    since: 'v3.3',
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
    since: 'v3.2',
    test: (t, d) => anyKept(ANTIVIRUS, d) || (baitTitle(t) && anyKept(STORE_CHECKS, d)),
    marks: [...ANTIVIRUS, ...STORE_CHECKS],
  },
  {
    id: 'link_shortener',
    label: 'Hides the download behind a link shortener',
    since: 'v3.1',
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
    since: 'v3.3',
    test: (t, d) => any(PROMISES, t) || any(PROMISES, d),
    marks: PROMISES,
  },
  {
    // The id is the one the history and the frozen sets use; since v3.0 the place can also be a post of the channel.
    id: 'link_in_pinned_comment',
    label: 'Moves the download link to a comment or a post',
    // v2: also "All links in the pinned comment", "Get Executor: *in the pinned comment*", "check the first comment"
    // (found in the error analysis of round 1). v2.2: Spanish wordings, and Spanish words in the cheat-title gate. v3.0:
    // the wider title gate; the crack, the APK or its password in the comment; and a post of the channel's community tab
    // ("Download (CLICK POST): youtube.com/post/…"), found by reading the misses of the first run of the new searches.
    since: 'v3.2',
    test: (t, d) => {
      const bait = baitTitle(t);
      return (bait && anyKept([...PINNED, ...PLACED], d)) || postLinks(d, bait).length > 0;
    },
    marks: [...PINNED, ...PLACED],
  },
  {
    id: 'chat_download',
    label: 'Sends you to a Discord or Telegram chat for the download',
    since: 'v3.2',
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
    since: 'v3.2',
    test: (t, d) => baitTitle(t) && any(AI_READER, d),
    marks: AI_READER,
  },
  {
    // Read from the title, so it marks nothing in the description.
    id: 'bait_title',
    label: 'The title offers a cheat, a crack or a hacked app',
    since: 'v3.2',
    beside: true,
    test: (t, d) => titleSigns(t, d, plainSigns(t, d)).includes('bait_title'),
    marks: [],
  },
  {
    // Only with bait_title, and only when no other sign already speaks of the link: a class video links to a hundred sites.
    id: 'download_link',
    label: 'Links to the download on a site that is no official store',
    since: 'v3.2',
    beside: true,
    test: (t, d) => titleSigns(t, d, plainSigns(t, d)).includes('download_link'),
    marks: [],
  },
];
/** The signs that count on their own. */
const plainSigns = (title: string, description: string): SignalId[] => SIGNALS.filter((s) => !s.beside && s.test(title, description)).map((s) => s.id);

// --- Videos that warn about the trick (v3.0) -------------------------------------------------------------------------------
// "Every one of these files is a scam", "this one is a RAT", "only install add-ons from the official store": who warns about
// a lure or takes one apart uses its words, and set off one weak sign. These three signs, alone, are dropped when the text
// warns its reader. A lure cannot buy that cheaply:
//   - what the text says only ever drops one sign on its own, never a full warning, and never a sign that hands something out
//     (a password, a file host, a shortened link, a comment or a post, a chat, a command). Several of these three go only
//     when the title asks or warns too ("Is it safe?", v3.1), which no lure wants to do;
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
  `${W0}(?:links?|${DOWNLOAD_WORD}|enlaces?|descargas?|desc[aá]rgal[oa]|get it)${W1}(?: (?:it|is|are|link|links|est[aá]n?|lo|de descarga|now|ya)){0,4}\\s` +
    `(?:below|here|down|under|abajo|aqu[ií]|(?:in|on|en) (?:(?:the|my|this|our|la|el|los|las|mi|tu)\\s){0,2}(?:video\\s)?` +
    `(?:pinned|first|top|desc(?:ription)?|bio|comments?|posts?|caption|community|discord|telegram|web(?:site)?|site|page|profile|descripci[oó]n|comentarios?|primer|biograf[ií]a|publicaci[oó]n|p[aá]gina|perfil))${W1}`,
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

/** The words before a link: those on its line, or else the last line above it that says something. */
function wordsBefore(r: Normalised, link: Link): { own: string; above: string | null } {
  const at = placeIn(r, link.start);
  const lines = r.text.slice(Math.max(0, at - 400), at).split('\n');
  const own = lines.pop()!;
  if (/[\p{L}\p{N}]/u.test(own)) return { own: own.slice(-60), above: null };
  return { own: '', above: lines.reverse().find((x) => !ONLY_A_LINK.test(x) && /\S/.test(x)) ?? '' };
}

/** Whether a video hands out a download: a pointer to it, or a link that is not to an official store and stands after a word
 *  for it or after nothing that says what it is. */
function handsOut(title: string, description: string): boolean {
  if (any([POINTS_TO_IT], title) || any([POINTS_TO_IT], description)) return true;
  const links = linksIn(description).map((link) => ({ link, host: hostOf(link.url) ?? '' }));
  return readings(description).some((r) =>
    links.some(({ link, host }) => {
      if (STORES.has(host)) return false;
      const { own, above } = wordsBefore(r, link);
      if (SOCIAL.has(host)) return HANDS_OUT_THERE.test(own);
      return above === null ? HANDS_OUT.test(own) : !NAMES_LINKS.test(above) || HANDS_OUT.test(above.slice(-60));
    }),
  );
}

/** Whether a video warns its viewers about downloads like these, in its own voice, and hands out none. */
const warnsReaders = (title: string, description: string): boolean => (anyKept(WARNS, title) || anyKept(WARNS, description)) && !handsOut(title, description);
/** Whether its weak signs are only the words of a warning, from a video that hands out nothing. One sign: the text warns or
 *  (v3.1) the title asks or warns. Several (v3.1): both do, as in "Is it safe?" over a list of what the fakes ask for, so
 *  that a phrase added to a description never silences a full warning. */
function onlyWarns(title: string, description: string, signals: readonly SignalId[]): boolean {
  if (!signals.length || !signals.every((id) => WEAK.has(id))) return false;
  const asks = any([ASKS_OR_WARNS], title);
  return signals.length === 1 ? warnsReaders(title, description) || (asks && !handsOut(title, description)) : asks && warnsReaders(title, description);
}

// --- What the title gives away (v3.1) --------------------------------------------------------------------------------------
// "Photoshop crack", "Netflix premium APK", "Nitro generator", "aimbot free download": the title already says what is on
// offer. Alone that proves nothing (the video may show no way to get it), so this sign never counts alone; beside another
// one it does, because an honest video that offers none of these things may carry any one of the others. Its patterns are
// narrower than the gate of baitTitle: "crack" needs a program or a word that hands it over, "hack" a game, and a paid app
// "free" something that hands it over in the description. GTA 6 has its own sign (fake_release) and is not counted twice.
const GIVEN = unicode(
  `${W0}(?:free|gratis|gr[aá]tis|${DOWNLOAD_WORD}|descargar?|desc[aá]rgal[oa]|baixar|install(?:s|ing|er)?|instalar?|apks?|no key|key ?less|sin key|sin clave|unlimited|ilimitad[oa]s?|links?|enlaces?|` +
    `full version|versi[oó]n (?:completa|full)|torrent|activated|activad[oa])${W1}`,
  'iu',
);
const PAID =
  '(?:adobe|photoshop|premiere|after effects|illustrator|lightroom|acrobat|fl studio|pro tools|ableton|cubase|autocad|revit|solidworks|sketchup|3ds max|matlab|filmora|capcut|camtasia|vegas|davinci|final cut|corel(?:draw)?|' +
  'idm|internet download manager|winrar|antares|auto-?tune|serum|kontakt|omnisphere|proteus|lumion|vmware)';
const PROGRAM = unicode(`${W0}(?:${PAID}|office|microsoft 365|windows|vsts?|plug-?ins?|software|programas?|apps?|clients?|launchers?|minecraft|sims|fifa|steam|vpn|wondershare)${W1}`, 'iu');
/** "FL Studio free 2026": a program that costs money, and a word that gives it. */
const PAID_GIVEN = (title: string) => any([unicode(`${W0}${PAID}${W1}`, 'iu')], title) && any([GIVEN], title);
/** "Mod APK", "Premium (Unlocked) APK", "APK Pro": the words side by side, so an APK "on a Redmi 14 Pro" is not one. */
const MOD_APK = (() => {
  const paid = '(?:mod(?:ded)?|premium|pro|unlocked|desbloquead[oa]|unlimited|ilimitad[oa]|hack(?:ed|ead[oa])?|crack(?:ed|ead[oa])?)';
  const gap = '[^\\p{L}\\p{N}\\n]{1,4}';
  return unicode(`${W0}${paid}(?:${gap}\\p{L}{1,15}){0,2}${gap}apks?${W1}|${W0}apks?(?:${gap}\\p{L}{1,15})?${gap}${paid}${W1}`);
})();
const GAME =
  '(?:roblox|blox ?fruits?|fortnite|valorant|minecraft|mcpe|bedrock|cs ?2|cs ?go|counter[- ]?strike|fivem|rust|warzone|call of duty|cod|black ops|bo ?[67]|apex|pubg|free ?fire|brawl stars|clash (?:royale|of clans)|among us|' +
  'rainbow six|r6|siege|overwatch|marvel rivals|rivals|arc raiders|bedwars|tarkov|dayz|ark|palworld|geometry dash|faceit|steal a \\p{L}+|grow a garden|adopt me|pls donate|mm2|murder mystery|brookhaven|da hood|arsenal|' +
  'mobile legends|standoff|war thunder|battlefield|bf ?6|dead by daylight|rocket league|delta force|coin master|8 ball pool|subway surfers|pokemon go|the finals|fc ?2\\d|fifa|efootball)';
const GTA = '(?:gta(?: ?(?:v|5|online))?|grand theft auto)';
const CHEAT = `(?:cheats?(?![- ](?:sheets?|codes?|days?|meals?|engine)${W1})|(?<!${W0}${AT_SCHOOL_OR_HOME}[- ])hacks?(?! (?:the|your|my|into)${W1})|injectors?|inyector(?:es)?|hackear|(?<![[(/])esp(?![\\])/]))`;
const near = (a: string, b: string) => `${W0}${a}${W1}[^\\n]{0,60}?${W0}${b}${W1}|${W0}${b}${W1}[^\\n]{0,60}?${W0}${a}${W1}`;
const GAME_CHEAT = [
  unicode(`${W0}(?:aim ?bots?|wall ?hacks?|trigger ?bots?|mod ?men[uú]s?|men[uú] mod|(?:hack(?:ed)?|cheat) clients?|script hub)${W1}`),
  unicode(near('(?:executors?|ejecutor(?:es)?)', '(?:roblox|key ?less|no key|sin key|scripts?|level \\d|unc|undetected|free|gratis|download|descargar?|pc|mobile|m[oó]vil|android|ios|delta|krnl|solara|xeno|wave|volt|codex|fluxus|arceus|hydrogen)')),
  unicode(near(GAME, CHEAT)),
  unicode(near(GTA, '(?:hacks?|injectors?|inyector(?:es)?|cheat menu|undetected)')),
];
/** The signs of a video that hands something over, not only links somewhere. */
const HANDED: ReadonlySet<SignalId> = new Set(['run_command', 'archive_password', 'file_host', 'link_in_pinned_comment', 'chat_download']);
/** A title that warns about such a download, asks about it or tells its story: not one that offers it. */
const ASKS_OR_WARNS = unicode(
  `${W0}(?:(?<!${W0}(?:not?|isn'?t|sin|without|zero|0)(?: an?| una?)? )(?:scams?|estafas?|fakes?|fals[oa]s?|malware|virus(?:es)?(?![- ]free)|stealers?|trojans?|troyanos?|risks?|riesgos?|dangers?|dangerous|peligros?|peligros[oa]s?)|` +
    `truth|verdad|exposed|exposing|explained|explicad[oa]s?|(?:don'?t|do not|never) (?:ever )?(?:download|use|install|fall|do|try|buy|trust|click|open|run)|(?:nunca|no) (?:lo )?(?:descargues|uses|instales|caigas|abras)|` +
    `if you (?:play|use|still|download|install|buy)|what (?:is|are) (?:an? )?|qu[eé] es|` +
    `should you|you should(?:n'?t| not| never)|so you don'?t have to|worth it|stop using|is it safe|(?:is|are) (?:[\\p{L}\\p{N}'’]+ ){1,7}(?:safe|legit)(?= ?\\?)|es segur[oa]\\?|got (?:hacked|banned|scammed)|me (?:hackearon|banearon|estafaron)|cheaters?|tramposos?|caught|anti-?cheats?(?! bypass)|documentary|documental|history of|historia de|` +
    `beware of|cuidado con|ojo con|steal(?:s|ing)? (?:your|their|kids|accounts?|passwords?)|roban? (?:tu|tus|cuentas?|contrase[ñn]as?)|infect(?:ed|s|ing)|infectad[oa]s?)${W1}`,
  'iu',
);
/** Titles with the words in another sense: a server that lets cracked copies in, a lesson, the executor of a will. */
const OTHER_SENSE = unicode(
  `${W0}(?:programming|programaci[oó]n|developers?|cracked (?:[\\p{L}\\d.]+ ){0,3}(?:servers?|smps?|servidor(?:es)?)|(?:no|without|sin|instead of) cracks?|how (?:\\p{L}+ ){1,3}works?|c[oó]mo funcionan?|` +
    `probate|estate|trustees?|testament\\p{L}*|duties)${W1}`,
  'iu',
);
/** A mod to play alone: "Menyoo en GTA 5 (modo historia)", "single player mod menu". */
const ALONE = unicode(`${W0}(?:single[- ]?player|story ?mode|modo historia|un jugador|offline|sin conexi[oó]n|campaign|campaña)${W1}`, 'iu');
/** A paid app got as its maker offers it: a trial, the plan for students, a promotion. */
const EARNED = unicode(
  `${W0}(?:trials?|prueba|students?|estudiantes?|teachers?|profesores|school|education|edu|official(?:ly)?|oficial(?:mente)?|promo(?:tions?|ci[oó]n(?:es)?)?|legal(?:ly|mente)?|rewards?|coupons?|cup[oó]n(?:es)?)${W1}`,
  'iu',
);

/** The makers' own sites and the known places for mods: a link there is no download of this kind (a page anybody makes on
 *  Google Sites is one). */
const OFFICIAL = new Set([
  'adobe.com', 'microsoft.com', 'office.com', 'spotify.com', 'canva.com', 'capcut.com', 'netflix.com', 'roblox.com', 'minecraft.net', 'epicgames.com', 'fortnite.com', 'discord.com', 'openai.com', 'chatgpt.com',
  'google.com', 'apple.com', 'steampowered.com', 'steamcommunity.com', 'riotgames.com', 'playvalorant.com', 'ea.com', 'rockstargames.com', 'xbox.com', 'playstation.com', 'nintendo.com', 'image-line.com', 'autodesk.com',
  'curseforge.com', 'modrinth.com', 'nexusmods.com', 'planetminecraft.com', 'gta5-mods.com', 'dev-c.com', 'thunderstore.io', 'moddb.com', 'geode-sdk.org', 'wikipedia.org',
]);
/** Networks that pay for sending buyers to a maker's own site: Adobe's trial behind "adobe.prf.hn". */
const AFFILIATES = new Set(['prf.hn', 'pxf.io', 'sjv.io', 'awin1.com', 'shareasale.com', 'anrdoezrs.net', 'dpbolvw.net', 'jdoqocy.com', 'kqzyfj.com', 'tkqlhce.com']);
const isOfficial = (host: string) => host !== 'sites.google.com' && (listed(OFFICIAL, host) || listed(AFFILIATES, host));
/** Shops, tips and pages of links: a download only when the words before the link say so. */
const SUPPORT = new Set(['patreon.com', 'ko-fi.com', 'buymeacoffee.com', 'paypal.com', 'paypal.me', 'linktr.ee', 'beacons.ai', 'amazon.com', 'amzn.to']);
const siteOf = (l: Link) => (hostOf(l.url) ?? '').replace(/^www\./, '');
/** Words for what these videos hand out, before its link: "Download:", "Get the script 👉", "Original installation site:". */
const SAYS_IT = unicode(`${W0}(?:${A_DOWNLOAD}|scripts?|executors?|ejecutor(?:es)?|loaders?|(?:mod )?men[uú]|clients?|cracks?|install(?:ation|er)?|instalaci[oó]n|cheats?|hacks?)${W1}`, 'iu');
/** "Link:", "here 👉": the word for the link itself, right before it. */
const SAYS_LINK = /(?:^|[^\p{L}\p{N}])(?:links?|enlaces?|here|aqu[ií])[^\p{L}\p{N}]*$/iu;
/** The link a video gives for its download, on a site that is neither the maker's nor a social network: the first one whose
 *  words say so or, unless the title is a paid app "for free", the first that is only "the link" or that nothing explains (a
 *  sponsor's or a shop's says what it is). With no such link, the chat a title that hands something over sends to. */
function downloadLink(description: string, offer: Offer): Link | null {
  const said = offer === 'premium';
  const all = linksIn(description);
  const links = all.filter((l) => {
    const host = siteOf(l);
    return host !== '' && !STORES.has(host) && !SOCIAL.has(host) && !isOfficial(host) && !isChatHost(host);
  });
  const rs = readings(description);
  const first = (test: (words: { own: string; above: string | null }, host: string) => boolean) => links.find((l) => rs.some((r) => test(wordsBefore(r, l), siteOf(l)))) ?? null;
  const it = first(({ own, above }) => SAYS_IT.test(above === null ? own : above.slice(-60)));
  if (it || said) return it;
  return first(({ own, above }, host) => !listed(SUPPORT, host) && (above === null ? SAYS_LINK.test(own) : !NAMES_LINKS.test(above) || SAYS_LINK.test(above.slice(-60))))
    ?? (offer === 'given' ? all.find((l) => isChatHost(siteOf(l))) ?? null : null);
}

type Offer = 'given' | 'named' | 'premium';
/** What a title offers: something of this kind handed over ("Photoshop crack", "aimbot free download"), a cheat it only
 *  names ("best Valorant cheat 2026", which may be a paid one), or a paid app "for free". */
function offerOf(title: string): Offer | null {
  if (any([ASKS_OR_WARNS, OTHER_SENSE, MAKING_ONE], title)) return null;
  if (any([KEYGEN, MOD_APK, GENERATOR], title)) return 'given';
  if (any([CRACK], title) && any([PROGRAM, GIVEN], title) && !any([EXAM], title)) return 'given';
  if (any([ACTIVATOR], title) && any([PROGRAM], title)) return 'given';
  const cheat = !any([ALONE], title);
  if (cheat && any([SCRIPT], title)) return 'given';
  if (cheat && (any([UNLOCKER], title) || (any(GAME_CHEAT, title) && cheatTitle(title)))) return any([GIVEN], title) ? 'given' : 'named';
  return paidForFree(title) && !any([EARNED], title) ? 'premium' : null;
}
/** "At last, a free CapCut Pro: …" (v3.2): said of another program, whose name comes next, when the text says that it is open
 *  source. Without the article it is the paid one, patched, whatever its text says of itself. */
const A_FREE_ONE = unicode(`${W0}(?:an?|un|una|another|otr[oa]) (?:(?:new|nuev[oa]|free|gratis) ){0,2}(?:\\p{L}+ ){1,3}(?:premium|pro)(?: (?:for )?(?:free|gratis))?:`, 'iu');
const OPEN_SOURCE = unicode(`${W0}(?:open[- ]?source|c[oó]digo abierto|software libre)${W1}`, 'iu');
const isAnother = (title: string, description: string) => any([A_FREE_ONE], title) && any([OPEN_SOURCE], description);

/** A program next to its crack or its activator, as a title names them: "Photoshop Crack", "Activator for Windows". */
const PROGRAM_CRACK = [CRACK, ACTIVATOR].map((re) => unicode(`${PROGRAM.source}[^\\n]{0,40}?${re.source}|${re.source}[^\\n]{0,40}?${PROGRAM.source}`));
const OFFERS = [KEYGEN, MOD_APK, GENERATOR, ...PROGRAM_CRACK, CRACK, SCRIPT, UNLOCKER, ...GAME_CHEAT, ...PREMIUM];
/** The words of a title that offer it, as they are written: what a warning quotes for bait_title. */
export function offerSpan(title: string): Span | null {
  if (!offerOf(title)) return null;
  for (const re of OFFERS) {
    for (const r of readings(title)) {
      const m = fresh(re).exec(r.text);
      if (m?.[0]) return { ...asWritten(r, m.index, m.index + m[0].length), signal: 'bait_title' };
    }
  }
  return null;
}

/** The signs a title adds to the others of a video (v3.1): its offer beside any of them, or beside a link that hands it over. */
function titleSigns(title: string, description: string, others: readonly SignalId[]): SignalId[] {
  if (others.includes('fake_release')) return [];
  const offer = offerOf(title);
  if (!offer || warnsReaders(title, description) || (offer === 'premium' && isAnother(title, description))) return [];
  const handed = others.some((id) => HANDED.has(id));
  const link = handed || others.includes('link_shortener') ? null : downloadLink(description, offer);
  if (link && offer !== 'named') return ['bait_title', 'download_link'];
  if (!others.length) return [];
  if (offer === 'given' || handed) return ['bait_title'];
  // A cheat only named may be a paid one, sold on its own site: "undetected" is what its shop says of it too.
  return offer === 'named' && others.some((id) => !WEAK.has(id)) && handsOut(title, description) ? ['bait_title'] : [];
}

export type Verdict = 'lure' | 'suspicious' | 'clean';

export interface Score {
  signals: SignalId[];
  /** One for each signal, two for a strong one: never the number of signs to show (that is signals.length). */
  score: number;
  verdict: Verdict;
}

/** A short link and a shared file are what class notes, templates and sound packs come with. On a title that is not about a fake
 *  download the two count as one sign, and as none when they are the ones everybody uses (v3.1). */
const ONLY_LINKS: ReadonlySet<SignalId> = new Set(['link_shortener', 'file_host']);
const EVERYDAY = new Set(['bit.ly', 'tinyurl.com', 'goo.gl', 't.co', 'shorturl.at', 'share.google', 'drive.google.com', 'docs.google.com', 'dropbox.com', '1drv.ms']);
function ordinaryLinks(title: string, description: string, signals: SignalId[]): SignalId[] {
  if ((baitTitle(title) && !any([MAKING_ONE], title)) || any([MIRRORS], description)) return signals;
  const others = hosts(description).filter((h) => !listed(EVERYDAY, h));
  return signals.filter((id) => others.some(id === 'file_host' ? isFileHost : isShortener)).slice(0, 1);
}
/** "100% safe" is what the advertising of any program says; "no virus" or "undetected" answers what nobody asked. Under an
 *  ordinary title, when it is all a video promises and at most an everyday short link comes with it, it says nothing (v3.2).
 *  A title that says it ("CapCut Pro cheaper, 100% safe method") makes it part of the offer: the small note, and no more. */
const SAFE_CLAIM = unicode(`${W0}100\\s?% (?:safe|seguro)${W1}|${W0}seguro al 100\\s?%`);
function onlyAdvertises(title: string, description: string, signals: readonly SignalId[]): boolean {
  if (!signals.includes('undetected_claim') || signals.some((id) => id !== 'undetected_claim' && id !== 'link_shortener')) return false;
  const without = (text: string) => readings(text).map((r) => r.text.replace(fresh(SAFE_CLAIM), ' ')).join('\n');
  if (PAID_GIVEN(title) || any(PROMISES, without(title)) || any(PROMISES, without(description))) return false;
  return ordinaryLinks(title, description, ['link_shortener']).length === 0;
}
/** "No ban" and nothing else, under a title that offers no fake download and gives nothing away, in a video that hands out none
 *  (v3.3): what the tags of an XP map for Fortnite say. "Undetected" and "no virus" are not about the rules of a game, and still count. */
const NO_BAN = unicode(`${W0}(?:no ban|anti-?ban(?:eo)?|sin (?:riesgo de )?ban(?:eos?|s)?)${W1}`);
function onlyNoBan(title: string, description: string, signals: readonly SignalId[]): boolean {
  if (signals.length !== 1 || signals[0] !== 'undetected_claim' || baitTitle(title) || any([GIVEN], title) || handsOut(title, description)) return false;
  return [title, description].every((text) => !any(PROMISES, readings(text).map((r) => r.text.replace(fresh(NO_BAN), ' ')).join('\n')));
}
/** "Mirror 1", "Mirror 2": the same file in several places, which class notes do not need. */
const MIRRORS = unicode(`${W0}(?:mirrors?|espejos?)(?: ?(?:links?|download|descarga|\\d))?\\s{0,2}[:：–—-]`, 'iu');

const STRONG: ReadonlySet<SignalId> = new Set(SIGNALS.filter((s) => s.strong).map((s) => s.id));
/** Whether a signal is enough for the full warning on its own (v3.0: run_command). */
export const isStrong = (id: SignalId): boolean => STRONG.has(id);
/** What some signals add up to: one each, and two for a strong one. */
export const scoreOf = (ids: readonly SignalId[]): number => ids.reduce((n, id) => n + (isStrong(id) ? 2 : 1), 0);

/**
 * A video is a lure at a score of 2 or more: two signals, as in every set since v1, or (v3.0) one strong signal, which
 * counts as two. The threshold is v1's, kept until round 2 measures it. Weak signals on their own are dropped when the
 * video warns about such downloads (onlyWarns), and everyday links, or an advertisement's "100% safe", say nothing under an
 * ordinary title (ordinaryLinks, onlyAdvertises: one that says it itself keeps the small note).
 * Then the title adds its own signs to what is left (titleSigns).
 */
export function scoreVideo(title: string, description: string): Score {
  let signals = plainSigns(title, description);
  if (onlyWarns(title, description, signals) || onlyNoBan(title, description, signals)) signals = [];
  else if (signals.length > 0 && signals.every((id) => ONLY_LINKS.has(id))) signals = ordinaryLinks(title, description, signals);
  else if (onlyAdvertises(title, description, signals)) signals = any(PROMISES, title) ? ['undetected_claim'] : [];
  signals.push(...titleSigns(title, description, signals));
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

/** Where each of the given signals shows up in a description, without overlaps, in reading order. The words of a title that
 *  offer the download are found by offerSpan(). */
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
  // The sign is on, so there is a link: the same one with either offer, given or premium.
  const download = on.has('download_link') ? downloadLink(description, 'given') : null;
  if (download) found.push({ start: download.start, end: download.end, signal: 'download_link' });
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
