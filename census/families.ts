// The two families of searches. Each census run does one of them, in turns: the one whose last run is older
// (nextFamily), so each family is searched about once a day and a run that was missed or late is simply made next.
//
//   cheats      free cheats, executors and Robux: query sets q1, q1.1 and q2 (census/query-set.ts), latest.json and
//               network.json. Everything from before 22 Dec 2026 is this family.
//   downloads   the other fake downloads that target young people, by topic: cracked programs, GTA 6 for PC or phone,
//               premium apps, AI apps, free Robux, Nitro and V-Bucks, Roblox and Minecraft mods and extensions: query
//               set d1, latest-downloads.json and network-downloads.json.
//
// A run file, a history line, a tracker entry or a summary that names no family is a cheats one: nothing written before
// 22 Dec 2026 is rewritten to say so. The two are never added up and never drawn as one trend: they count what
// different searches return (one video can be in both).

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Family = 'cheats' | 'downloads';

/** In the order they take turns when neither has run yet. */
export const FAMILIES: readonly Family[] = ['cheats', 'downloads'];
/** The family of whatever names none: every run before 22 Dec 2026. */
export const DEFAULT_FAMILY: Family = 'cheats';

export const isFamily = (x: unknown): x is Family => FAMILIES.includes(x as Family);

/** The family a run file, history line, tracker entry or summary records; cheats when it records none. */
export const familyOf = (x: { family?: unknown } | null | undefined): Family => (isFamily(x?.family) ? x.family : DEFAULT_FAMILY);

/** Each family's summary of its last run, in data/public. The website, the week sheet, claims.json's census section and
 *  the workflow's look for a due census read the first; the extension reads both. */
export const LATEST_FILE: Readonly<Record<Family, string>> = { cheats: 'latest.json', downloads: 'latest-downloads.json' };
/** Each family's lure network (analysis/network.ts), in data/public. */
export const NETWORK_FILE: Readonly<Record<Family, string>> = { cheats: 'network.json', downloads: 'network-downloads.json' };

/** When each family last ran, from the summaries in `publicDir`; null for a family that never ran (no file, or one that
 *  cannot be read: its next run writes it again). */
export function lastRuns(publicDir: string): Record<Family, string | null> {
  const at = (family: Family): string | null => {
    const path = join(publicDir, LATEST_FILE[family]);
    if (!existsSync(path)) return null;
    try {
      const generatedAt = JSON.parse(readFileSync(path, 'utf8'))?.generatedAt;
      return typeof generatedAt === 'string' ? generatedAt : null;
    } catch {
      return null;
    }
  };
  return { cheats: at('cheats'), downloads: at('downloads') };
}

/** The family the next census run does: the one whose last run is older, a family that never ran being the oldest of
 *  all (cheats when neither ran). A failed run writes nothing, so its family is still the older one and goes next. */
export function nextFamily(last: Partial<Record<Family, string | null>>): Family {
  const at = (family: Family) => {
    const t = Date.parse(last[family] ?? '');
    return Number.isFinite(t) ? t : -Infinity;
  };
  return FAMILIES.reduce((older, family) => (at(family) < at(older) ? family : older));
}
