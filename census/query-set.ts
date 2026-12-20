// The searches behind every census count, by name. A change of search list changes what the counts mean, exactly like a
// change of signal set (SIGNAL_SET in src/signals.ts): every run file, latest.json and history line records the query
// set that produced it, and history.json lists where it changed (querySetChanges), so a chart breaks its line there
// instead of drawing the change as a trend.
//
// census/queries.json and census/control-queries.json, which census/run.ts reads, must hold the lists of QUERY_SET:
// test/query-set.test.ts fails when they change and no new set is added below. A run made with lists that no set names
// (a test, an experiment) records "x-" and a fingerprint of its lists, never a name it does not have.
//
// The number before the dot changes with the census searches. A change after the dot touches only the control searches
// (legitimate tutorials, never counted in the census), so census counts stay comparable across it and only the control
// counts start again.
//
// Cost: every search is 100 units of the YouTube Data API's 10,000 a day; see docs/DATA.md ("Searches and quota").

import { createHash } from 'node:crypto';

export interface QuerySet {
  id: string;
  /** First census run searched with this set (its run file's name). */
  firstRun: string;
  why: string;
  census: readonly string[];
  control: readonly string[];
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

export const QUERY_SETS: readonly QuerySet[] = [
  {
    id: 'q1',
    firstRun: '2026-12-20T1135',
    why: '15 English searches for free cheats, executors and Robux; no control group yet',
    census: ENGLISH,
    control: [],
  },
  {
    id: 'q1.1',
    firstRun: '2026-12-20T1147',
    why: 'control group: 5 English searches for legitimate modding and creation tutorials',
    census: ENGLISH,
    control: ENGLISH_CONTROL,
  },
  {
    id: 'q2',
    firstRun: '2026-12-20T1529',
    why: 'Spanish: 5 Spanish census searches and 2 Spanish tutorial searches, from the Spanish premise check of 20 Dec 2026',
    census: [...ENGLISH, ...SPANISH],
    control: [...ENGLISH_CONTROL, ...SPANISH_CONTROL],
  },
];

/** The query set of census/queries.json and census/control-queries.json. */
export const QUERY_SET = 'q2';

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
 *  2026-12-20T1529 recorded none: they are q1 and q1.1); "unknown" for a file without its list of searches. */
export function querySetOfRun(file: { querySet?: unknown; queries?: unknown; controlQueries?: unknown }): string {
  if (typeof file.querySet === 'string') return file.querySet;
  if (!Array.isArray(file.queries)) return 'unknown';
  return querySetOf(file.queries, Array.isArray(file.controlQueries) ? file.controlQueries : []);
}
