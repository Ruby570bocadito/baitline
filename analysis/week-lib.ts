// "Lure of the week", the logic behind analysis/week.ts.
//
// Which lure: the census lure with the most views among those that the census first saw in the 7 days before the last
// census (in any run, whatever their verdict then) and that were published in the 14 days before it. A video that has
// been up for six weeks is not "new this week" because the census only started, or a rule change only flagged it, this
// week. If there is none: the most viewed lure of the last census published in those 14 days; if there is none either,
// the most viewed lure of the last census, whatever its age. `basis` and `fallbackReason` say which rule picked it.
//
// What is published about it: the game, the promise words, the signals, views and dates, a hash of its id, and a
// redacted title that keeps the shape of the bait but none of its searchable words. Never the exact title (typed into
// YouTube it leads a student straight to the video), the id, a description or a link.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SIGNALS } from '../src/signals.ts';
import { writeFileAtomic } from '../census/files.ts';
import { RETENTION_DAYS, channelOf, lureHash } from '../census/lib.ts';
import { readRun, runNames } from '../census/runs.ts';
import { runTime } from './history-lib.ts';

export const WEEK_DAYS = 7;
/** A lure of the week must have been published this recently (unless the fallback says otherwise). */
export const RECENT_DAYS = 14;
/** Most words a redacted title keeps (years are kept on top). */
export const TITLE_WORDS = 5;
const DAY = 864e5;

interface Rule {
  name: string;
  re: RegExp;
}

/** Game named in a title. First match in the title wins for `game`; `games` lists every game named. */
export const GAMES: Rule[] = [
  { name: 'Roblox', re: /\b(roblox|robux|rbx|blox ?fruits?|da hood|brookhaven|adopt me|murder mystery ?2|mm2|grow a garden|pet simulator|blade ball|dead rails|99 nights in the forest|steal a brainrot|king legacy|fisch)\b/i },
  { name: 'Fortnite', re: /\b(fortnite|fornite|v-?bucks)\b/i },
  { name: 'Minecraft', re: /\b(minecraft|mcpe|meteor client|wurst|liquidbounce|aristois|hypixel|\w*smp)\b/i },
  { name: 'Valorant', re: /\b(valorant|valo)\b/i },
  { name: 'CS2', re: /\b(cs ?2|cs:?go|counter[- ]?strike|faceit)\b/i },
  { name: 'GTA', re: /\b(gta|grand theft auto|fivem|kiddions)\b/i },
  { name: 'Apex Legends', re: /\bapex legends\b|\bapex (hack|cheat|aimbot|esp)/i },
  { name: 'Call of Duty', re: /\b(call of duty|warzone|black ops|bo6|bo7|mw3|cod)\b/i },
  { name: 'Rust', re: /\brust (hack|cheat|esp|aimbot|script)/i },
  { name: 'PUBG', re: /\bpubg\b/i },
  { name: 'Rainbow Six Siege', re: /\b(rainbow six|r6s?)\b/i },
  { name: 'Overwatch', re: /\boverwatch\b/i },
  { name: 'Escape from Tarkov', re: /\btarkov\b/i },
  { name: 'Free Fire', re: /\bfree ?fire\b/i },
  { name: 'Marvel Rivals', re: /\bmarvel rivals\b/i },
  { name: 'Rocket League', re: /\brocket league\b/i },
  { name: 'Dead by Daylight', re: /\b(dead by daylight|dbd)\b/i },
  { name: 'Delta Force', re: /\bdelta force\b/i },
  { name: 'Arc Raiders', re: /\barc raiders\b/i },
  { name: 'Battlefield', re: /\bbattlefield\b/i },
  { name: 'Among Us', re: /\bamong us\b/i },
  { name: 'Brawl Stars', re: /\bbrawl stars\b/i },
  { name: 'Genshin Impact', re: /\bgenshin\b/i },
];

/** Words that only make sense for Roblox: an "executor" runs Roblox scripts. Used when no game is named. */
const ROBLOX_HINT = /\b(executors?|exploits?|script ?hub|keyless|krnl|xeno|solara|fluxus|arceus|delta x|jjsploit|synapse)\b/i;

/** What the title promises, most specific first: `promise` is the first rule that matches, `promises` all of them. */
export const PROMISES: Rule[] = [
  { name: 'Robux generator', re: /\b(free robux|robux (generator|gen|hack|glitch)|unlimited robux|get robux)\b|\brobux ?generator/i },
  { name: 'V-Bucks generator', re: /\b(free v-?bucks|v-?bucks (generator|hack|glitch)|unlimited v-?bucks)\b/i },
  { name: 'free skins', re: /\b(free skins?|skins? (generator|hack|unlocker)|unlock all|skin ?changer)\b/i },
  { name: 'executor', re: /\b(executors?|exploits?|injectors?)\b/i },
  { name: 'script hub', re: /\b(script ?hubs?|scripts?|keyless)\b/i },
  { name: 'aimbot', re: /\b(aim ?bots?|aim ?lock|silent ?aim|soft ?aim|smooth ?aim|aim ?assist|trigger ?bot|color ?bot)\b/i },
  { name: 'ESP / wallhack', re: /\b(esp|wall ?hacks?|wall ?peek|wall ?trace|radar hack|chams|enemy (outline|box))\b/i },
  { name: 'mod menu', re: /\b(mod ?menus?|modest menu|cheat menu|hack menu)\b/i },
  { name: 'hack client', re: /\b(hack(ed)?|cheat) client\b/i },
  { name: 'money hack', re: /\b(money (hack|glitch|drop|recovery)|unlimited money)\b/i },
  { name: 'mod APK', re: /\b(mod ?apk|apk)\b/i },
  { name: 'HWID spoofer', re: /\bspoofer\b/i },
  { name: 'auto farm', re: /\bauto ?farm\b/i },
  { name: 'cheat', re: /\b(cheats?|hacks?|hacking|hacked)\b/i },
];

export function gamesIn(title: string): string[] {
  const hits = GAMES.map((g) => ({ name: g.name, at: title.search(g.re) })).filter((h) => h.at >= 0);
  if (hits.length === 0) return ROBLOX_HINT.test(title) ? ['Roblox'] : [];
  return hits.sort((a, b) => a.at - b.at).map((h) => h.name);
}

export const promisesIn = (title: string): string[] => PROMISES.filter((p) => p.re.test(title)).map((p) => p.name);

// --- redacted titles ------------------------------------------------------------------------------------------------

/** Words that nearly every lure title uses: games and platforms, what is promised, and hype. Searching for them finds
 *  hundreds of videos (they are the census queries), never one in particular. No executor or tool brand, no channel
 *  tag, no number but a year: those are what make a title point at one video. */
export const GENERIC_WORDS = new Set([
  // games, currencies and platforms
  'roblox', 'robux', 'rbx', 'blox', 'fruits', 'fortnite', 'fornite', 'v-bucks', 'vbucks', 'minecraft', 'mcpe', 'valorant',
  'valo', 'cs2', 'csgo', 'counter', 'strike', 'gta', 'fivem', 'apex', 'legends', 'warzone', 'cod', 'pubg', 'overwatch',
  'tarkov', 'rust', 'fire', 'pc', 'mobile', 'android', 'ios', 'iphone', 'windows', 'mac', 'xbox', 'ps4', 'ps5', 'console',
  // what is promised
  'executor', 'executors', 'exploit', 'exploits', 'injector', 'script', 'scripts', 'hub', 'scripthub', 'keyless', 'key',
  'aimbot', 'aim', 'assist', 'triggerbot', 'esp', 'wallhack', 'wallhacks', 'hack', 'hacks', 'hacked', 'hacking', 'cheat',
  'cheats', 'cheating', 'mod', 'mods', 'menu', 'modmenu', 'client', 'generator', 'gen', 'skins', 'skin', 'changer', 'unlock',
  'unlocker', 'unlocked', 'all', 'spoofer', 'apk', 'money', 'glitch', 'unlimited', 'auto', 'farm', 'autofarm', 'silent',
  'god', 'mode', 'fly', 'speed', 'infinite',
  // hype and filler
  'free', 'best', 'new', 'newest', 'latest', 'working', 'works', 'work', 'updated', 'update', 'undetected', 'safe', 'legit',
  'op', 'easy', 'fast', 'insane', 'top', 'ultimate', 'premium', 'pro', 'download', 'no', 'ban', 'virus', 'how', 'to', 'get',
  'got', 'the', 'a', 'an', 'in', 'on', 'for', 'with', 'and', 'or', 'of', 'at', 'you', 'your', 'my', 'this', 'is', 'it',
  'now', 'still', 'today', 'tutorial', 'guide', 'showcase', 'review', 'tested', 'every', 'i', 'we', 'me', 'out', 'here', 'real',
]);

export const ELLIPSIS = '…';
// A link or a defanged host (hxxps://x[.]y/z, krnl[.]gg) is dropped whole, whatever it contains.
const LINKISH = /\S*(?:\[\.\]|:\/\/)\S*/gu;
// A word: letters or digits, with inner dots (also look-alike dots), hyphens, underscores or apostrophes, so a host
// written without a link ("ft.Broke", "krnl.gg") is one word and never a kept word.
const WORD = /[\p{L}\p{N}]+(?:(?:['’_.\u3002\uFF0E\uFF61-]|\[\.\])[\p{L}\p{N}]+)*/gu;
const YEAR = /^(?:19|20)\d{2}$/;
// Control and format characters (bidirectional overrides, zero-width joiners...) are removed.
const HIDDEN = /[\p{Cc}\p{Cf}]/gu;

/** The shape of a title without its searchable words. Kept: a year, and the first TITLE_WORDS words that are in
 *  GENERIC_WORDS, each once; punctuation, brackets and emoji stay where they were. Every other word, number, link or
 *  host becomes "…", and a run of them one "…". "Roblox Executor — The BEST FREE Working Roblox Script Executor in
 *  2026!" becomes "Roblox Executor — The BEST FREE … 2026!". Redacting a redacted title changes nothing. */
export function redactTitle(title: string): string {
  const seen = new Set<string>();
  let kept = 0;
  return title
    .replace(HIDDEN, '')
    .replace(LINKISH, ELLIPSIS)
    .replace(WORD, (w) => {
      const k = w.toLowerCase();
      if (seen.has(k)) return ELLIPSIS;
      if (YEAR.test(k)) {
        seen.add(k);
        return w;
      }
      if (kept < TITLE_WORDS && GENERIC_WORDS.has(k)) {
        seen.add(k);
        kept++;
        return w;
      }
      return ELLIPSIS;
    })
    .replace(/…(?:\s*…)+/g, ELLIPSIS)
    .replace(/\s+/g, ' ')
    .trim();
}

// --- the pick -------------------------------------------------------------------------------------------------------

interface TrackedLike {
  firstSeen: string;
  removedAt: string | null;
  cleanedAt?: string;
  views?: number;
  signals?: string[];
  published?: string;
}

interface Row {
  id: string;
  title?: string;
  group?: string;
  verdict: string;
  views: number;
  channelKey?: string;
  channelId?: string;
  published?: string;
  signals: string[];
  destinations?: { host: string; key: string }[];
}

export interface RunInput {
  run: string;
  generatedAt: string;
  videos: Row[];
}

export interface WeekLure {
  /** First 16 hex characters of the SHA-256 of the video id, as in latest.json liveLureHashes. Not the id. */
  idHash: string;
  /** The title with its searchable words replaced by "…" (redactTitle). Never the exact title. */
  redactedTitle: string | null;
  views: number;
  published: string | null;
  /** First time any census run saw the video, whatever its verdict then. */
  firstSeen: string | null;
  /** Still online and still a lure at the last census. */
  stillUp: boolean;
  signals: string[];
  /** Plain-English label of each signal, as the extension shows them. */
  signalLabels: string[];
  game: string | null;
  games: string[];
  promise: string | null;
  promises: string[];
  downloadLink: {
    /** The description had a download link (a file host, a shortener or a site; social profiles do not count). */
    present: boolean;
    hosts: string[];
    /** Lure videos of other channels handed out the same link, in the run that last saw this one. */
    sharedWithOtherChannels: boolean;
    otherChannels: number;
  };
}

export type Basis = 'new' | 'recent' | 'top';

export interface Week {
  generatedAt: string;
  windowDays: number;
  recentDays: number;
  weekFrom: string;
  weekTo: string;
  rule: string;
  titleRule: string;
  /** new: first seen this week and published recently; recent: published recently, seen before this week (fallback);
   *  top: the most viewed lure of the last census, whatever its age (fallback). null when there is no lure at all. */
  basis: Basis | null;
  /** True when the pick did not come from the first rule. */
  fallback: boolean;
  /** Why the first rule found nothing, in plain words; null when it did. */
  fallbackReason: string | null;
  /** Lures first seen this week and published in the last recentDays days. */
  candidates: number;
  /** Lures first seen this week, whatever their publication date. */
  firstSeenThisWeek: number;
  lure: WeekLure | null;
}

const LABEL = new Map<string, string>(SIGNALS.map((s) => [s.id, s.label]));

/** Picks and describes the lure of the week. `now` defaults to the last census (tracker.updatedAt). */
export function buildWeek(input: {
  tracker: { updatedAt?: string; videos: Record<string, TrackedLike> };
  runs: RunInput[];
  now?: number;
  days?: number;
  recentDays?: number;
}): Week {
  const days = input.days ?? WEEK_DAYS;
  const recentDays = input.recentDays ?? RECENT_DAYS;
  const runs = [...input.runs].sort((a, b) => a.run.localeCompare(b.run));
  const lastRun = runs.at(-1);
  const tracked = input.tracker.videos ?? {};
  const ref = input.now ?? (Date.parse(input.tracker.updatedAt ?? '') || (lastRun ? runTime(lastRun.run, lastRun.generatedAt) : NaN) || Date.now());
  const from = ref - days * DAY;
  const recentFrom = ref - recentDays * DAY;

  // The newest row of every video in the runs on disk (with the run it came from), its newest title, and the first
  // time any run saw it.
  const latest = new Map<string, { row: Row; run: RunInput }>();
  const titles = new Map<string, string>();
  const first = new Map<string, number>();
  for (const r of runs) {
    const at = runTime(r.run, r.generatedAt);
    for (const v of r.videos ?? []) {
      latest.set(v.id, { row: v, run: r });
      if (typeof v.title === 'string') titles.set(v.id, v.title);
      if (Number.isFinite(at) && !((first.get(v.id) ?? Infinity) <= at)) first.set(v.id, at);
    }
  }
  const firstSeen = (id: string) => Math.min(first.get(id) ?? Infinity, Date.parse(tracked[id]?.firstSeen ?? '') || Infinity);
  const publishedOf = (id: string) => latest.get(id)?.row.published ?? tracked[id]?.published ?? null;
  const viewsOf = (id: string) => tracked[id]?.views ?? latest.get(id)?.row.views ?? 0;
  const recent = (id: string) => {
    const p = Date.parse(publishedOf(id) ?? '');
    return p > recentFrom && p <= ref;
  };
  const byViews = (a: string, b: string) => viewsOf(b) - viewsOf(a) || firstSeen(a) - firstSeen(b) || a.localeCompare(b);

  // Tracked census lures, not closed as cleaned, that a run on disk describes.
  const pool = Object.keys(tracked).filter((id) => latest.has(id) && !tracked[id].cleanedAt);
  const thisWeek = pool.filter((id) => {
    const f = firstSeen(id);
    return f > from && f <= ref;
  });
  const candidates = thisWeek.filter(recent).sort(byViews);
  const lastLures = (lastRun?.videos ?? []).filter((v) => v.group !== 'control' && v.verdict === 'lure').map((v) => v.id);

  let pick: string | undefined = candidates[0];
  let basis: Basis | null = pick ? 'new' : null;
  let fallbackReason: string | null = null;
  if (!pick) {
    const recentLast = lastLures.filter(recent).sort(byViews);
    if (recentLast.length) {
      pick = recentLast[0];
      basis = 'recent';
      fallbackReason =
        `No lure published in the last ${recentDays} days was first seen in the ${days} days before the last census: ` +
        `this is the most viewed lure of the last census published in the last ${recentDays} days.`;
    } else {
      pick = [...lastLures].sort(byViews)[0];
      if (pick) {
        basis = 'top';
        fallbackReason =
          `No lure of the last census was published in the last ${recentDays} days: this is its most viewed lure, ` +
          `whatever its age (published ${publishedOf(pick)?.slice(0, 10) ?? 'on an unknown date'}).`;
      }
    }
  }

  const describe = (id: string): WeekLure => {
    const { row, run } = latest.get(id)!;
    const t = tracked[id];
    const title = titles.get(id) ?? null;
    const signals = row.signals ?? t?.signals ?? [];
    const games = title ? gamesIn(title) : [];
    const promises = title ? promisesIn(title) : [];
    const links = row.destinations ?? [];
    // Channel keys are salted per run, so "the same link from other channels" is judged inside the run that last saw it.
    const me = channelOf(row);
    const keys = new Set(links.map((d) => d.key));
    const others = new Set<string>();
    for (const v of run.videos ?? []) {
      if (v.group === 'control' || v.verdict !== 'lure' || channelOf(v) === me) continue;
      if ((v.destinations ?? []).some((d) => keys.has(d.key))) others.add(channelOf(v));
    }
    const seen = firstSeen(id);
    return {
      idHash: lureHash(id),
      redactedTitle: title ? redactTitle(title) : null,
      views: viewsOf(id),
      published: publishedOf(id),
      firstSeen: Number.isFinite(seen) ? new Date(seen).toISOString() : null,
      stillUp: t ? !t.removedAt && !t.cleanedAt : true,
      signals,
      signalLabels: signals.map((s) => LABEL.get(s) ?? s),
      game: games[0] ?? null,
      games,
      promise: promises[0] ?? null,
      promises,
      downloadLink: {
        present: links.length > 0,
        hosts: [...new Set(links.map((d) => d.host))],
        sharedWithOtherChannels: others.size > 0,
        otherChannels: others.size,
      },
    };
  };

  return {
    generatedAt: new Date(ref).toISOString(),
    windowDays: days,
    recentDays,
    weekFrom: new Date(from).toISOString(),
    weekTo: new Date(ref).toISOString(),
    rule:
      `The census lure with the most views among those first seen by the census (in any run) in the ${days} days before ` +
      `the last census and published in the ${recentDays} days before it. If there is none: the most viewed lure of the ` +
      `last census published in those ${recentDays} days; if there is none either: the most viewed lure of the last census.`,
    titleRule:
      `Only a year and the first ${TITLE_WORDS} generic lure words (game, promise, hype) are kept, each once; every other ` +
      `word, number, link or host is replaced by "${ELLIPSIS}". The exact title is never published.`,
    basis,
    fallback: basis === 'recent' || basis === 'top',
    fallbackReason,
    candidates: candidates.length,
    firstSeenThisWeek: thisWeek.length,
    lure: pick ? describe(pick) : null,
  };
}

/** A week.json in the current form: its lure, if any, carries no exact title and no video id. */
const currentForm = (w: any) => w && typeof w === 'object' && (!w.lure || (!('title' in w.lure) && !('id' in w.lure)));

/** Reads <dir>/tracker.json and the run files in <runsDir>, writes <dir>/week.json. With no run file on disk (a fresh
 *  checkout, an evicted cache), a week.json less than 30 days old is kept as it is rather than emptied. */
export function writeWeek(opts: { dir: string; runsDir: string; now?: number }): Week {
  const trackerPath = join(opts.dir, 'tracker.json');
  const weekPath = join(opts.dir, 'week.json');
  const tracker = existsSync(trackerPath) ? JSON.parse(readFileSync(trackerPath, 'utf8')) : { videos: {} };
  const names = runNames(opts.runsDir);
  if (names.length === 0 && existsSync(weekPath)) {
    const existing = JSON.parse(readFileSync(weekPath, 'utf8'));
    const age = (opts.now ?? Date.now()) - Date.parse(existing?.generatedAt ?? '');
    if (currentForm(existing) && age <= RETENTION_DAYS * DAY) return existing;
  }
  const runs: RunInput[] = names.map((run) => {
    const content = readRun(opts.runsDir, run);
    return { run, generatedAt: content.generatedAt, videos: content.videos ?? [] };
  });
  const week = buildWeek({ tracker, runs, now: opts.now });
  writeFileAtomic(weekPath, `${JSON.stringify(week, null, 1)}\n`);
  return week;
}
