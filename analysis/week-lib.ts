// "Lure of the week", the logic behind analysis/week.ts.
//
// Which lure: the census lure with the most views among those that the census first saw in the 7 days before the last
// census (in any run, whatever their verdict then) and that were published in the 14 days before it. A video that has
// been up for six weeks is not "new this week" because the census only started, or a rule change only flagged it, this
// week. If there is none: the most viewed lure of the last census published in those 14 days; if there is none either,
// the most viewed lure of the last census, whatever its age. `basis` and `fallbackReason` say which rule picked it.
//
// What is published about it: the game, the promise words, the signals, views rounded to two significant figures, the
// publication day, generic download hosts (any other site as "other site"), and a redacted title that keeps the shape of
// the bait but none of its searchable words. Never the exact title (typed into YouTube it leads a student straight to
// the video), the id or a hash of it, the time to the second, exact views, a vendor's domain, a description or a link.
// Together these still narrow a search ("GTA mod menu", one day, about 16,000 views): the card is hard to trace, not
// impossible to trace.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SIGNALS } from '../src/signals.ts';
import { writeFileAtomic } from '../census/files.ts';
import { RETENTION_DAYS, VIEWS_ROUNDING, channelOf, publicHost, roundViews } from '../census/lib.ts';
import { readRun, readTracker, runNames } from '../census/runs.ts';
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
  // Spanish: the same kinds of words, as the Spanish census searches and lure titles use them
  'pavos', 'celular', 'móvil', 'movil', 'ejecutor', 'ejecutores', 'inyector', 'inyectores', 'menú', 'truco', 'trucos',
  'hackear', 'hackeo', 'generador', 'dinero', 'ilimitado', 'ilimitados', 'ilimitada', 'gratis', 'descargar', 'descarga',
  'mejor', 'mejores', 'nuevo', 'nueva', 'nuevos', 'actualizado', 'actualizada', 'funciona', 'funcionando', 'sin', 'baneo',
  'baneos', 'seguro', 'segura', 'fácil', 'facil', 'rápido', 'rapido', 'cómo', 'como', 'tener', 'conseguir', 'el', 'la',
  'los', 'las', 'un', 'una', 'de', 'del', 'para', 'con', 'en', 'y', 'o', 'mi', 'tu', 'hoy', 'todo', 'todos', 'aquí', 'aqui',
  'guía', 'guia', 'español', 'indetectable', 'clave', 'enlace', 'link',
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
 *  host becomes "…", and a run of them one "…". The made-up "Roblox Executor — The FREE BEST Script Executor That
 *  Works in 2026!" becomes "Roblox Executor — The FREE BEST … 2026!". Redacting a redacted title changes nothing. */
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
  /** The title with its searchable words replaced by "…" (redactTitle). Never the exact title. */
  redactedTitle: string | null;
  /** Views, rounded to two significant figures (an exact count is a fingerprint of the video). */
  views: number;
  /** Publication day (UTC), YYYY-MM-DD: the time to the second is unique to one video. */
  published: string | null;
  /** Day (UTC) any census run first saw the video, whatever its verdict then. */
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
    /** Generic hosts by name (defanged); any other site as "other site". */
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
  /** What is rounded or cut, so nobody reads the lure's numbers as exact. */
  rounding: { 'lure.views': string; 'lure.published': string; 'lure.firstSeen': string };
}

const LABEL = new Map<string, string>(SIGNALS.map((s) => [s.id, s.label]));

export interface WeekInput {
  tracker: { updatedAt?: string; videos: Record<string, TrackedLike> };
  runs: RunInput[];
  now?: number;
  days?: number;
  recentDays?: number;
}

/** The pick and everything needed to describe it. `now` defaults to the last census (tracker.updatedAt). */
function prepare(input: WeekInput) {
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

  return { days, recentDays, ref, from, latest, titles, tracked, firstSeen, publishedOf, viewsOf, pick, basis, fallbackReason, candidates, thisWeek };
}

/** Which video is the lure of the week (its id is never published: tests and local tools use this). */
export function pickLure(input: WeekInput): { id: string | null; basis: Basis | null; fallbackReason: string | null } {
  const c = prepare(input);
  return { id: c.pick ?? null, basis: c.basis, fallbackReason: c.fallbackReason };
}

/** The UTC day of a date, YYYY-MM-DD, or null. */
const dayOf = (date: string | number | null | undefined): string | null => {
  const t = typeof date === 'number' ? date : Date.parse(date ?? '');
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
};

/** Picks and describes the lure of the week, as week.json publishes it. */
export function buildWeek(input: WeekInput): Week {
  const { days, recentDays, ref, from, latest, titles, tracked, firstSeen, publishedOf, viewsOf, pick, basis, fallbackReason, candidates, thisWeek } =
    prepare(input);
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
    return {
      redactedTitle: title ? redactTitle(title) : null,
      views: roundViews(viewsOf(id)),
      published: dayOf(publishedOf(id)),
      firstSeen: dayOf(firstSeen(id)),
      stillUp: t ? !t.removedAt && !t.cleanedAt : true,
      signals,
      signalLabels: signals.map((s) => LABEL.get(s) ?? s),
      game: games[0] ?? null,
      games,
      promise: promises[0] ?? null,
      promises,
      downloadLink: {
        present: links.length > 0,
        hosts: [...new Set(links.map((d) => publicHost(d.host)))],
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
    rounding: { 'lure.views': VIEWS_ROUNDING, 'lure.published': 'day (UTC)', 'lure.firstSeen': 'day (UTC)' },
  };
}

/** A week.json in the current form: rounded, and its lure, if any, carries no exact title, no video id and no hash of one. */
const currentForm = (w: any) =>
  w && typeof w === 'object' && w.rounding && (!w.lure || (!('title' in w.lure) && !('id' in w.lure) && !('idHash' in w.lure)));

/** Reads the tracker and the run files in <runsDir> (data/runs-private), writes <dir>/week.json. With no run file on
 *  disk (a fresh checkout, an evicted cache), a week.json less than 30 days old is kept as it is rather than emptied. */
export function writeWeek(opts: { dir: string; runsDir: string; now?: number }): Week {
  const weekPath = join(opts.dir, 'week.json');
  const tracker = readTracker(opts.runsDir) ?? { videos: {} };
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
