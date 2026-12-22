// "Lure of the week", the logic behind analysis/week.ts.
//
// Which lure: the census lure with the most views among those that the census first saw in the 7 days before the last
// census (in any run, whatever their verdict then) and that were published in the 14 days before it. A video that has
// been up for six weeks is not "new this week" because the census only started, or a rule change only flagged it, this
// week. If there is none: the most viewed lure of the last census published in those 14 days; if there is none either,
// the most viewed lure of the last census, whatever its age. `basis` and `fallbackReason` say which rule picked it.
//
// The sheet is about the cheats family (census/families.ts): only its runs, its lures and its last census count, so the
// runs of the downloads family between them neither pick the lure nor move the week.
//
// What is published about it: a category line in place of the title, built only from fixed word lists (the game and
// the promise found in the title, "free" when the title says it, the year: "Roblox executor · free · 2026"), its
// signals, its views as an order of magnitude ("tens of thousands"), when it was published no finer than the week,
// generic download hosts (any other site as "other site"), and whether other channels hand out the same link. Never a
// word of the title in its order, the id or a hash of it, a day of publication, exact or rounded views, a vendor's
// domain, a description or a link.
//
// Traceability: the card must not narrow a search to a handful of videos. Among every census video on disk, at least
// TRACE_MIN must share the card's game, promise, "free", views band and publication period; the period is the week if
// that is so, else the month, else the year (and then without the views band if still too few). The redacted title of
// the first version (8 of 12 words in order, the day, about 52,000 views) left one video on the first screen of a
// date-filtered search; this card leaves at least TRACE_MIN that the census itself saw. Hard to trace, still not
// impossible: say "hard to trace", never "it cannot lead to the video".

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SIGNALS } from '../src/signals.ts';
import { familyOf } from '../census/families.ts';
import { writeFileAtomic } from '../census/files.ts';
import { RETENTION_DAYS, channelOf, publicHost } from '../census/lib.ts';
import { familyTracker, readRun, readTracker, runNames, trackingSince } from '../census/runs.ts';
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

// --- the card: a category line, a views band, a publication period ---------------------------------------------------

/** "Free" in a title, in English, Spanish or Portuguese. */
const FREE = /(?<![\p{L}\p{N}])(?:free|gratis|gr[aá]tis|gratuit[oa]s?)(?![\p{L}\p{N}])/iu;
export const SEPARATOR = ' · ';

/** The head of a category line: "<game> <promise>", "<game> cheat", the promise alone, or "Cheat video". */
function categoryHead(game: string | null, promise: string | null): string {
  if (game && promise) return `${game} ${promise}`;
  if (game) return `${game} cheat`;
  if (promise) return promise.charAt(0).toUpperCase() + promise.slice(1);
  return 'Cheat video';
}

/** Every head a category line can have (the fixed lists of GAMES and PROMISES): what the tests compare against. */
export const CATEGORY_HEADS: ReadonlySet<string> = new Set(
  [null, ...GAMES.map((g) => g.name)].flatMap((g) => [null, ...PROMISES.map((p) => p.name)].map((p) => categoryHead(g, p))),
);

/** What week.json gives in place of a title: the first game and the first promise found in the title, "free" when the
 *  title says it, and the year of publication, from fixed lists only: "Roblox executor · free · 2026". It names a kind of
 *  video, never one video. */
export function categoryLine(title: string, published: string | null): string {
  const head = categoryHead(gamesIn(title)[0] ?? null, promisesIn(title)[0] ?? null);
  const year = published && Number.isFinite(Date.parse(published)) ? String(new Date(published).getUTCFullYear()) : null;
  return [head, FREE.test(title) && !/\bfree\b/i.test(head) ? 'free' : null, year].filter(Boolean).join(SEPARATOR);
}

/** True for a line categoryLine can write (and nothing else): the tests check week.json with it. */
export function isCategoryLine(line: string): boolean {
  const [head, ...rest] = line.split(SEPARATOR);
  if (!CATEGORY_HEADS.has(head)) return false;
  if (rest.length > 2) return false;
  const year = rest.at(-1);
  const hasYear = year !== undefined && /^(?:19|20)\d{2}$/.test(year);
  const middle = hasYear ? rest.slice(0, -1) : rest;
  return middle.length <= 1 && middle.every((w) => w === 'free');
}

/** Views as an order of magnitude: the only form week.json gives them. */
export const VIEW_BANDS = [
  { band: 'under a thousand', below: 1e3 },
  { band: 'thousands', below: 1e4 },
  { band: 'tens of thousands', below: 1e5 },
  { band: 'hundreds of thousands', below: 1e6 },
  { band: 'millions', below: Infinity },
] as const;
export type ViewsBand = (typeof VIEW_BANDS)[number]['band'];
export const viewsBand = (views: number): ViewsBand => VIEW_BANDS.find((b) => views < b.below)!.band;

export type PeriodUnit = 'week' | 'month' | 'year';
export interface Period {
  unit: PeriodUnit;
  /** First and last day of the period (UTC), YYYY-MM-DD; a week runs Monday to Sunday. */
  from: string;
  to: string;
}
const DAY_ISO = (t: number) => new Date(t).toISOString().slice(0, 10);

/** The week (Monday to Sunday), month or year of a date, in UTC; null for no date. */
export function periodOf(date: string | null | undefined, unit: PeriodUnit): Period | null {
  const t = Date.parse(date ?? '');
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  if (unit === 'year') return { unit, from: DAY_ISO(Date.UTC(y, 0, 1)), to: DAY_ISO(Date.UTC(y, 11, 31)) };
  if (unit === 'month') return { unit, from: DAY_ISO(Date.UTC(y, m, 1)), to: DAY_ISO(Date.UTC(y, m + 1, 0)) };
  const monday = Date.UTC(y, m, d.getUTCDate()) - ((d.getUTCDay() + 6) % 7) * DAY;
  return { unit, from: DAY_ISO(monday), to: DAY_ISO(monday + 6 * DAY) };
}

/** At least this many census videos must share everything the card says about when and how big. */
export const TRACE_MIN = 10;
/** The cards tried in turn, finest first: the first one shared by TRACE_MIN census videos is published. */
const TRACE_STEPS: { unit: PeriodUnit; band: boolean }[] = [
  { unit: 'week', band: true },
  { unit: 'month', band: true },
  { unit: 'year', band: true },
  { unit: 'year', band: false },
];

/** What a card says about one video, for the traceability count. */
interface CardKey {
  head: string;
  free: boolean;
  band: ViewsBand;
  published: string | null;
}
const cardKey = (title: string, views: number, published: string | null): CardKey => ({
  head: categoryHead(gamesIn(title)[0] ?? null, promisesIn(title)[0] ?? null),
  free: FREE.test(title),
  band: viewsBand(views),
  published,
});

/** The finest card (period and views band) that at least `min` of `others` share with `me` (`me` among them), and how
 *  many share it; the coarsest when none does. */
export function traceableCard(me: CardKey, others: CardKey[], min = TRACE_MIN): { unit: PeriodUnit; band: boolean; matching: number; met: boolean } {
  let last = { ...TRACE_STEPS.at(-1)!, matching: 0, met: false };
  for (const step of TRACE_STEPS) {
    const mine = periodOf(me.published, step.unit)?.from ?? null;
    const matching = others.filter(
      (o) => o.head === me.head && o.free === me.free && (!step.band || o.band === me.band) && (periodOf(o.published, step.unit)?.from ?? null) === mine,
    ).length;
    last = { ...step, matching, met: matching >= min };
    if (last.met) return last;
  }
  return last;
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
  /** Not a title: the category line (categoryLine), "Roblox executor · free · 2026", from fixed word lists only. The
   *  field keeps its old name because the site reads it; null when no run gave the video a title. */
  redactedTitle: string | null;
  /** Views at the last census as an order of magnitude ("tens of thousands"); null when even a year and no views band
   *  are needed to keep the card traceable to TRACE_MIN census videos. */
  viewsBand: ViewsBand | null;
  /** When it was published: the week (Monday to Sunday), the month or the year, the finest that TRACE_MIN census
   *  videos share with the rest of the card (traceability); never the day. */
  publishedIn: Period | null;
  /** Day (UTC) any census run first saw the video, whatever its verdict then. */
  firstSeen: string | null;
  /** Still online and still a lure at the last census. */
  stillUp: boolean;
  signals: string[];
  /** Plain-English label of each signal, as the extension shows them. */
  signalLabels: string[];
  /** The first game and the first promise found in the title (the head of the category line). */
  game: string | null;
  promise: string | null;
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

export type Basis = 'new' | 'firstWeek' | 'recent' | 'top';

export interface Week {
  generatedAt: string;
  windowDays: number;
  recentDays: number;
  weekFrom: string;
  weekTo: string;
  /** When the tracker began; firstWeek is true when that is inside the week, so every lure is "first seen this week". */
  trackingSince: string | null;
  firstWeek: boolean;
  rule: string;
  titleRule: string;
  /** new: first seen this week and published recently; firstWeek: the same rule in the census's first week, when every
   *  lure is first seen this week (so it means "published recently"); recent: published recently, seen before this week
   *  (fallback); top: the most viewed lure of the last census, whatever its age (fallback). null when there is no lure. */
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
  /** How many census videos share the card's head, "free", views band and publication period (the lure among them),
   *  against the TRACE_MIN required; null without a lure. */
  traceability: { rule: string; minimum: number; matchingCensusVideos: number; met: boolean } | null;
  /** What is rounded or cut, so nobody reads the lure's numbers as exact. */
  rounding: { 'lure.redactedTitle': string; 'lure.viewsBand': string; 'lure.publishedIn': string; 'lure.firstSeen': string };
}

const LABEL = new Map<string, string>(SIGNALS.map((s) => [s.id, s.label]));

export interface WeekInput {
  tracker: { startedAt?: string; updatedAt?: string; videos: Record<string, TrackedLike> };
  runs: RunInput[];
  now?: number;
  days?: number;
  recentDays?: number;
  /** Census videos that must share the card (TRACE_MIN; tests lower it). */
  traceMin?: number;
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
  // In the census's first week every lure is "first seen this week": the first rule then only means "published recently".
  const since = trackingSince(input.tracker);
  const firstWeek = since !== null && Date.parse(since) > from;

  let pick: string | undefined = candidates[0];
  let basis: Basis | null = pick ? (firstWeek ? 'firstWeek' : 'new') : null;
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

  return { days, recentDays, ref, from, since, firstWeek, latest, titles, tracked, firstSeen, publishedOf, viewsOf, pick, basis, fallbackReason, candidates, thisWeek };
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
  const { days, recentDays, ref, from, since, firstWeek, latest, titles, tracked, firstSeen, publishedOf, viewsOf, pick, basis, fallbackReason, candidates, thisWeek } =
    prepare(input);
  // What the card would say about every census video on disk: the traceability count compares the lure's card with them.
  const keyOf = (id: string) => cardKey(titles.get(id) ?? '', viewsOf(id), publishedOf(id));
  const censusCards = [...latest.entries()].filter(([, { row }]) => row.group !== 'control').map(([id]) => keyOf(id));
  const traceMin = input.traceMin ?? TRACE_MIN;
  const trace = pick ? traceableCard(keyOf(pick), censusCards, traceMin) : null;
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
      redactedTitle: title ? categoryLine(title, publishedOf(id)) : null,
      viewsBand: trace!.band ? viewsBand(viewsOf(id)) : null,
      publishedIn: periodOf(publishedOf(id), trace!.unit),
      firstSeen: dayOf(firstSeen(id)),
      stillUp: t ? !t.removedAt && !t.cleanedAt : true,
      signals,
      signalLabels: signals.map((s) => LABEL.get(s) ?? s),
      game: games[0] ?? null,
      promise: promises[0] ?? null,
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
    trackingSince: since,
    firstWeek,
    rule:
      `The census lure with the most views among those first seen by the census (in any run) in the ${days} days before ` +
      `the last census and published in the ${recentDays} days before it. If there is none: the most viewed lure of the ` +
      `last census published in those ${recentDays} days; if there is none either: the most viewed lure of the last census. ` +
      `In the census's first week (firstWeek) every lure is first seen this week, so the first rule means "published in the ` +
      `last ${recentDays} days" (basis firstWeek).`,
    titleRule:
      'The title is never published, nor any of its words in its order: redactedTitle is a category line built only from ' +
      'fixed lists, the first game and the first promise found in the title, "free" when the title says free or gratis, ' +
      'and the year of publication ("Roblox executor · free · 2026").',
    basis,
    fallback: basis === 'recent' || basis === 'top',
    fallbackReason,
    candidates: candidates.length,
    firstSeenThisWeek: thisWeek.length,
    lure: pick ? describe(pick) : null,
    traceability: trace
      ? {
          rule:
            `at least ${traceMin} of the census videos on disk (the lure among them) share the card's head, "free", views ` +
            'band and publication period: the period is the week if they do, else the month, else the year, and then the ' +
            'views band is dropped. The census sees only the top search results, so this is a lower bound of what a search ' +
            'would have to sift through: hard to trace, not impossible',
          minimum: traceMin,
          matchingCensusVideos: trace.matching,
          met: trace.met,
        }
      : null,
    rounding: {
      'lure.redactedTitle': 'a category line from fixed word lists, never words of the title',
      'lure.viewsBand': 'order of magnitude, from the last census',
      'lure.publishedIn': 'week, month or year (traceability), never the day',
      'lure.firstSeen': 'day (UTC)',
    },
  };
}

/** A week.json in the current form: a category line, a views band and a period; no exact or redacted title, no video id
 *  or hash of one, no views or day of publication. */
const currentForm = (w: any) =>
  w &&
  typeof w === 'object' &&
  w.rounding?.['lure.viewsBand'] &&
  (!w.lure || ['title', 'id', 'idHash', 'views', 'published', 'games', 'promises'].every((k) => !(k in w.lure)));

/** Reads the cheats lures of the tracker and the cheats run files in <runsDir> (data/runs-private), writes
 *  <dir>/week.json. With no such run file on disk (a fresh checkout, an evicted cache), a week.json less than 30 days old
 *  is kept as it is rather than emptied. */
export function writeWeek(opts: { dir: string; runsDir: string; now?: number }): Week {
  const weekPath = join(opts.dir, 'week.json');
  const runs: RunInput[] = runNames(opts.runsDir).flatMap((run) => {
    const content = readRun(opts.runsDir, run);
    return familyOf(content) === 'cheats' ? [{ run, generatedAt: content.generatedAt, videos: content.videos ?? [] }] : [];
  });
  if (runs.length === 0 && existsSync(weekPath)) {
    const existing = JSON.parse(readFileSync(weekPath, 'utf8'));
    const age = (opts.now ?? Date.now()) - Date.parse(existing?.generatedAt ?? '');
    if (currentForm(existing) && age <= RETENTION_DAYS * DAY) return existing;
  }
  const tracker = familyTracker(readTracker(opts.runsDir) ?? { videos: {} }, 'cheats');
  // The week ends at the last cheats census: a downloads census after it refreshed these lures too, but is no new week.
  const last = runs.at(-1)?.generatedAt;
  const week = buildWeek({ tracker: last ? { ...tracker, updatedAt: last } : tracker, runs, now: opts.now });
  writeFileAtomic(weekPath, `${JSON.stringify(week, null, 1)}\n`);
  return week;
}
