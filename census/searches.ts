// The searches census/run.ts makes for each family (census/families.ts), read from the JSON lists next to this file:
//
//   cheats      queries.json and control-queries.json: two plain lists
//   downloads   downloads-queries.json and downloads-control-queries.json: { topic id: [searches] }
//
// census/query-set.ts names every pair of lists ever used; test/query-set.test.ts fails when these files and the current
// set of their family disagree, so no run can search a list that has no name.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Family } from './families.ts';

export interface Searches {
  queries: string[];
  controlQueries: string[];
  /** Topic id of every search, census and control; null for a family without topics (cheats). */
  topics: Record<string, string> | null;
}

/** Topic-grouped lists as one list each, with the topic of every search. A search in two topics is an error: a video it
 *  finds would count in a topic nobody chose for it. */
function flatten(lists: Record<string, string[]>[]): { flat: string[][]; topics: Record<string, string> } {
  const topics: Record<string, string> = {};
  const flat = lists.map((list) =>
    Object.entries(list).flatMap(([topic, searches]) =>
      searches.map((q) => {
        if (q in topics) throw new Error(`the search "${q}" is listed twice (topics ${topics[q]} and ${topic})`);
        topics[q] = topic;
        return q;
      }),
    ),
  );
  return { flat, topics };
}

/** The lists of `family`, from the census folder of the repository. */
export function readSearches(family: Family, censusDir: string = import.meta.dirname): Searches {
  const read = (file: string) => JSON.parse(readFileSync(join(censusDir, file), 'utf8'));
  if (family === 'cheats') return { queries: read('queries.json'), controlQueries: read('control-queries.json'), topics: null };
  const { flat, topics } = flatten([read('downloads-queries.json'), read('downloads-control-queries.json')]);
  return { queries: flat[0], controlQueries: flat[1], topics };
}
