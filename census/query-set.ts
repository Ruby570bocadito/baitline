// The searches behind every census count, by name. A change of search list changes what the counts mean, exactly like a
// change of signal set (SIGNAL_SET in src/signals.ts): every run file, latest.json and history line records the query
// set that produced it, and history.json lists where it changed (querySetChanges), so a chart breaks its line there
// instead of drawing the change as a trend.
//
// Two families of searches take turns, one per census run (census/families.ts): "cheats" (free cheats, executors and
// Robux: sets q1, q1.1 and q2, read from census/queries.json and census/control-queries.json) and "downloads" (other fake
// downloads, by topic: set d1, read from census/downloads-queries.json and census/downloads-control-queries.json). The
// lists census/run.ts reads for a family must hold those of its current set (CURRENT_SET), topics included:
// test/query-set.test.ts fails when they change and no new set is added below. A run made with lists that no set names
// (a test, an experiment) records "x-" and a fingerprint of its lists, never a name it does not have.
//
// The letter is the family. The number before the dot changes with the census searches. A change after the dot touches
// only the control searches (honest videos on the same subjects, never counted in the census), so census counts stay
// comparable across it and only the control counts start again. A search that moves to another topic is a new set too.
//
// Cost: every search is one of the 100 the YouTube Data API allows a project in a day; see docs/DATA.md ("Searches and
// quota").

import { createHash } from 'node:crypto';
import type { Family } from './families.ts';

export interface QuerySet {
  id: string;
  family: Family;
  /** First census run searched with this set (its run file's name); null while no run has used it. */
  firstRun: string | null;
  why: string;
  census: readonly string[];
  control: readonly string[];
  /** The census searches in Spanish (claims.json counts the lures only they found). */
  spanish: readonly string[];
  /** The topic of every search, census and control (downloads only: the cheats searches have none). */
  topics?: Readonly<Record<string, string>>;
}

const ENGLISH = [
  'free robux executor',
  'roblox executor 2026',
  'roblox executor free download',
  'blox fruits script executor',
  'fortnite cheat free download',
  'fortnite hack aimbot free',
  'valorant cheat free download',
  'minecraft hacked client free',
  'free robux generator 2026',
  'roblox mod menu free',
  'cs2 cheat free undetected',
  'gta 5 mod menu free download',
  'roblox script hub keyless',
  'free fortnite skins hack',
  'krnl executor download',
];
const ENGLISH_CONTROL = [
  'how to install minecraft mods fabric',
  'roblox studio scripting tutorial',
  'gta 5 single player mods install tutorial',
  'fortnite creative map tutorial',
  'minecraft texture pack how to install',
];
// From the Spanish premise check of 20 Dec 2026 (8 searches tried): the five that found lures the English searches had
// not found. "descargar executor roblox", "script blox fruits gratis" and "robux gratis generador" found none.
const SPANISH = ['executor roblox gratis', 'hack fortnite gratis descargar', 'mod menu gta 5 gratis pc', 'cheat valorant gratis', 'hack minecraft descargar gratis'];
const SPANISH_CONTROL = ['como instalar mods en minecraft', 'tutorial roblox studio español'];

/** The kinds of fake download the downloads family searches, by topic id: the same ids as the documented kinds, with their
 *  sources, that the website explains. Each has its own census searches and at least one control search. */
export const TOPICS: Readonly<Record<string, string>> = {
  'cracked-programs': 'Cracked programs and activators',
  'gta-6-fake-versions': 'GTA 6 for PC, phone or beta',
  'premium-apps': 'Premium apps for free and modded APKs',
  'fake-ai-apps': 'Free AI video and image apps',
  'free-robux-nitro': 'Free Robux, V-Bucks and Nitro',
  'fake-mods-extensions': 'Roblox and Minecraft mods and extensions',
};

// The first downloads searches: 15 English and 5 Spanish, worded as the documented offers of each kind (kinds and sources
// checked on 22 Dec 2026), without the free cheats of q2. The Spanish "robux gratis generador" is left out: on 20 Dec 2026
// it returned honest warnings and official offers, no lure.
const DOWNLOADS: Readonly<Record<string, readonly string[]>> = {
  'cracked-programs': ['photoshop crack free download', 'fl studio crack free download', 'windows 11 activator free', 'descargar photoshop gratis crack'],
  'gta-6-fake-versions': ['gta 6 pc free download', 'gta 6 apk download android', 'gta 6 beta download', 'descargar gta 6 para movil gratis'],
  'premium-apps': ['spotify premium apk free', 'capcut pro free download', 'netflix premium apk free', 'capcut pro gratis descargar'],
  'fake-ai-apps': ['free ai video generator download', 'ai photo to video app free'],
  'free-robux-nitro': ['free robux giveaway', 'free discord nitro generator', 'free v bucks generator', 'pavos gratis generador'],
  'fake-mods-extensions': ['roblox chrome extension free', 'mods minecraft descargar gratis'],
};
const DOWNLOADS_SPANISH = ['descargar photoshop gratis crack', 'descargar gta 6 para movil gratis', 'capcut pro gratis descargar', 'pavos gratis generador', 'mods minecraft descargar gratis'];
// Honest videos on the same subjects: tutorials, a review and an official feature (redeeming a gift card).
const DOWNLOADS_CONTROL: Readonly<Record<string, readonly string[]>> = {
  'cracked-programs': ['photoshop tutorial for beginners', 'tutorial fl studio español'],
  'gta-6-fake-versions': ['gta 6 review ps5'],
  'premium-apps': ['capcut tutorial for beginners'],
  'fake-ai-apps': ['how to use chatgpt for school'],
  'free-robux-nitro': ['como canjear tarjeta regalo roblox'],
  'fake-mods-extensions': ['how to install minecraft mods curseforge'],
};
/** Every search of these lists with its topic. */
const topicsOf = (...lists: Readonly<Record<string, readonly string[]>>[]): Record<string, string> =>
  Object.fromEntries(lists.flatMap((list) => Object.entries(list).flatMap(([topic, searches]) => searches.map((q) => [q, topic]))));

/** Every set of both families, each family's in the order it used them. */
export const QUERY_SETS: readonly QuerySet[] = [
  {
    id: 'q1',
    family: 'cheats',
    firstRun: '2026-12-20T1135',
    why: '15 English searches for free cheats, executors and Robux; no control group yet',
    census: ENGLISH,
    control: [],
    spanish: [],
  },
  {
    id: 'q1.1',
    family: 'cheats',
    firstRun: '2026-12-20T1147',
    why: 'control group: 5 English searches for legitimate modding and creation tutorials',
    census: ENGLISH,
    control: ENGLISH_CONTROL,
    spanish: [],
  },
  {
    id: 'q2',
    family: 'cheats',
    firstRun: '2026-12-20T1529',
    why: 'Spanish: 5 Spanish census searches and 2 Spanish tutorial searches, from the Spanish premise check of 20 Dec 2026',
    census: [...ENGLISH, ...SPANISH],
    control: [...ENGLISH_CONTROL, ...SPANISH_CONTROL],
    spanish: SPANISH,
  },
  {
    id: 'd1',
    family: 'downloads',
    firstRun: '2026-12-22T2133',
    why: 'the downloads family begins (22 Dec 2026): 15 English and 5 Spanish searches for six documented kinds of fake download, and 7 control searches for honest videos on the same subjects',
    census: Object.values(DOWNLOADS).flat(),
    control: Object.values(DOWNLOADS_CONTROL).flat(),
    spanish: DOWNLOADS_SPANISH,
    topics: topicsOf(DOWNLOADS, DOWNLOADS_CONTROL),
  },
];

/** The query set each family searches now: the lists census/run.ts reads. */
export const CURRENT_SET: Readonly<Record<Family, string>> = { cheats: 'q2', downloads: 'd1' };
/** The query set of census/queries.json and census/control-queries.json (the cheats family). */
export const QUERY_SET = CURRENT_SET.cheats;

/** A query set by its name; undefined for "x-…", "unknown" or null. */
export const querySetNamed = (id: string | null | undefined): QuerySet | undefined => QUERY_SETS.find((s) => s.id === id);

const normalize = (list: readonly string[]) => [...new Set(list.map((q) => q.trim().replace(/\s+/g, ' ').toLowerCase()))].sort();

/** First 16 hex characters of the SHA-256 of both lists, each trimmed, in lower case, without repeats and sorted: the
 *  order of the searches and their capitals change nothing in what YouTube returns, so they do not change it either. */
export function fingerprint(census: readonly string[], control: readonly string[]): string {
  return createHash('sha256').update(JSON.stringify({ census: normalize(census), control: normalize(control) }), 'utf8').digest('hex').slice(0, 16);
}

const NAMED = new Map(QUERY_SETS.map((s) => [fingerprint(s.census, s.control), s.id]));

/** The name of the query set made of these lists, or "x-<fingerprint>" for lists that no set names. */
export function querySetOf(census: readonly string[], control: readonly string[]): string {
  const f = fingerprint(census, control);
  return NAMED.get(f) ?? `x-${f.slice(0, 8)}`;
}

/** The query set of a run file: the one it recorded, or else the one its lists make (the two runs before
 *  2026-12-20T1529 recorded none: they are q1 and q1.1); "unknown" for a file without its list of searches. Its family is
 *  the one it records (census/families.ts familyOf). */
export function querySetOfRun(file: { querySet?: unknown; queries?: unknown; controlQueries?: unknown }): string {
  if (typeof file.querySet === 'string') return file.querySet;
  if (!Array.isArray(file.queries)) return 'unknown';
  return querySetOf(file.queries, Array.isArray(file.controlQueries) ? file.controlQueries : []);
}
