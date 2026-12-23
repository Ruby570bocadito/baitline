// The distinct videos of the two private raw exports of 20 Dec 2026, for the tests that count what a set of rules does with
// them. They are git-ignored: where they are not on this machine, those tests are skipped. Counts only ever leave this file's
// readers: no title, id or text of a video goes into a test, a message or a document.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { refang } from '../../analysis/round2-lib.ts';

const FILES = ['2026-12-20T1147', '2026-12-20T1529'].map((run) => join(import.meta.dirname, '..', '..', 'data', 'raw', `${run}.jsonl`));
/** For a test's `skip`: why, or false where the exports are. */
export const NO_RAW: string | false = !FILES.every(existsSync) && 'raw exports are git-ignored';

export interface RawVideo {
  title: string;
  description: string;
  group: string;
}

/** Every row of both exports, as the census scored it (links re-fanged in memory), and one per video id: the later run's. */
export function rawExports(): { rows: RawVideo[]; videos: RawVideo[] } {
  const rows: RawVideo[] = [];
  const byId = new Map<string, RawVideo>();
  for (const file of FILES) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const x = JSON.parse(line);
      const v = { title: x.title as string, description: refang(x.description), group: x.group as string };
      rows.push(v);
      byId.set(x.id, v);
    }
  }
  return { rows, videos: [...byId.values()] };
}
