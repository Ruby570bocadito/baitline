// Baitline census: one pass over YouTube search results, for one of its two families of searches (census/families.ts):
// free cheats, or the other fake downloads that target young people.
//
//   YOUTUBE_API_KEY=… node census/run.ts            (BAITLINE_RAW=1 also writes the git-ignored data/raw/<run>.jsonl)
//
//   --family cheats|downloads   the family to search; without it, the two take turns: the one whose last run is older,
//                               read from data/public/latest.json and latest-downloads.json
//   --out <folder>              write everything under <folder>/data instead of the repository, which stays exactly as it
//                               is: a first look at new searches. The folder starts with no tracker (none of the real
//                               one's lures are asked about).
//
// Safety: reads public metadata through the YouTube Data API only. It never visits, resolves or downloads any link
// found in a description. Links are reduced to a defanged host and a short hash before anything is written. It prints
// counts only (this log is public on GitHub): never an id, a title, a channel or a link, and a topic's counts only where
// they are published too.
//
// Writes (all at once, only if every API call succeeded):
//   data/runs-private/<stamp>.json   every video seen in this pass (git-ignored, never published, kept 30 days)
//   data/runs-private/tracker.json   every lure followed, of both families, by video id: first seen, removed, re-opened or
//                                    cleaned (git-ignored, never published: its ids say where the live lures are)
//   data/runs-private/removal-cohort.json
//                                    a fixed sample of one cheats run's census videos, flagged or not, followed 28 days
//                                    to count how many YouTube removes (git-ignored, never published; census/cohort.ts)
//   data/public/latest.json          a small summary of the cheats family's last run, for the web page and the browser
//                                    extension (counts and hashes)
//   data/public/latest-downloads.json
//                                    the same for the downloads family, with counts by topic; a pass writes only the
//                                    summary of its own family
//
// Exit codes: 0 done · 1 failed, nothing written · 2 YouTube API quota exhausted, nothing written.
// The logic lives in census/lib.ts (pure), census/youtube.ts (API client) and census/pipeline.ts (one pass).

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createYouTubeClient, DAILY, QuotaExceededError } from './youtube.ts';
import { LATEST_FILE, isFamily, lastRuns, nextFamily, type Family } from './families.ts';
import { CensusWriteError, exitCodeFor, runCensus, type CensusResult } from './pipeline.ts';
import { CURRENT_SET, TOPICS, querySetOf } from './query-set.ts';
import { readSearches } from './searches.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const KEY = process.env.YOUTUBE_API_KEY;

/** What the command line asks for, or an error message. */
export function options(args: string[]): { family: Family | null; out: string | null } | string {
  let family: Family | null = null;
  let out: string | null = null;
  for (let i = 0; i < args.length; i++) {
    const [name, inline] = args[i].split(/=(.*)/s);
    if (name !== '--family' && name !== '--out') return `unknown option ${args[i]} (--family cheats|downloads, --out <folder>)`;
    const value = inline ?? args[++i];
    if (name === '--family') {
      if (!isFamily(value)) return `--family takes cheats or downloads, not ${value ?? 'nothing'}`;
      family = value;
    } else {
      if (!value) return '--out takes a folder';
      out = resolve(value);
    }
  }
  return { family, out };
}

type Cost = { requests: number; searches: number; units: number };
/** What a pass took from the day's two allowances (census/youtube.ts): "84 requests: 27 of the day's 100 searches and 57 units". */
const spentOf = (c: Cost) => `${c.requests} requests: ${c.searches} of the day's ${DAILY.searches} searches and ${c.units} units`;

/** The lines of a finished pass: counts only. */
export function report(result: CensusResult, cost: Cost): string[] {
  const { run, family, summary: s, check, cohort } = result;
  const lines = [
    `run ${run} (${family}, signals ${s.signalSet}, searches ${s.querySet}) · seen ${s.videosSeen} (+${s.control.videos} control, ${s.control.flaggedAsLure} flagged)` +
      ` · lures ${s.lures} (${s.viewsOnLures} views, ${s.lureChannels} channels) · suspicious ${s.suspicious}` +
      ` · tracked ${s.tracked} of this family: removed ${s.trackedRemoved}, cleaned ${s.trackedCleaned}, re-opened ${s.trackedReopened}` +
      ` · check of both families: ${check.asked} asked, ${check.alive} up, ${check.removed} removed, ${check.cleaned} cleaned, ${check.reopened} back, ${check.unchecked} unchecked` +
      ` · shared destinations ${s.sharedDestinations.length} · ${spentOf(cost)}`,
  ];
  for (const t of s.topics ?? []) {
    const name = TOPICS[t.topic] ?? t.topic;
    const views = t.viewsOnLures === null ? 'views not given (fewer than 5 lures)' : `~${t.viewsOnLures} views`;
    lines.push(`  ${name} (${t.searches} searches): ${t.videos === null ? 'fewer than 5 videos, no counts' : `${t.videos} videos, ${t.lures} lures, ${views}`}`);
  }
  // The removal cohort (census/cohort.ts): counts only, never an id.
  if (!cohort) {
    lines.push(
      family === 'cheats'
        ? 'removal cohort: none yet (this run had too few lures or unflagged videos to draw one)'
        : 'removal cohort: none here (only a cheats run draws one)',
    );
  } else if (cohort.drawn) lines.push(`removal cohort: drawn from this run, ${cohort.size} videos, followed for 28 days`);
  else if (cohort.check) {
    const k = cohort.check;
    lines.push(
      `removal cohort: ${cohort.size} videos · ${k.asked} asked, ${k.settledFree} settled by the search or the tracker · ${k.up} up, ${k.removed} newly removed, ${k.reopened} back, ${k.unchecked} unchecked`,
    );
  } else lines.push(`removal cohort: ${cohort.size} videos, follow-up over (no longer refreshed)`);
  return lines;
}

async function main(args: string[]): Promise<number> {
  const asked = options(args);
  if (typeof asked === 'string') {
    console.error(asked);
    return 1;
  }
  if (!KEY) {
    console.error('YOUTUBE_API_KEY is not set: nothing to do. Put it in the environment (see .env.example).');
    return 1;
  }
  const data = join(asked.out ?? ROOT, 'data');
  const outDir = join(data, 'public');
  const last = lastRuns(outDir);
  const family = asked.family ?? nextFamily(last);
  const when = (f: Family) => last[f] ?? 'never';
  console.log(`family: ${family} (${asked.family ? 'asked for' : `its turn: last runs cheats ${when('cheats')}, downloads ${when('downloads')}`})${asked.out ? ` · writing under ${asked.out}` : ''}`);

  // The control group: honest videos that share words and subjects with the lures. They are scored like everything else
  // but never counted as part of the census; they exist to measure false alarms.
  const { queries, controlQueries, topics } = readSearches(family);
  // The lists are named in census/query-set.ts; a run with lists it does not name records them as "x-<fingerprint>".
  const querySet = querySetOf(queries, controlQueries);
  if (querySet !== CURRENT_SET[family]) {
    console.warn(`warning: the ${family} search lists are not query set ${CURRENT_SET[family]} of census/query-set.ts; this run records them as ${querySet}`);
  }
  const client = createYouTubeClient({ key: KEY, log: (m) => console.warn(`retrying ${m}`) });

  try {
    const result = await runCensus({
      client,
      family,
      queries,
      controlQueries,
      topics,
      outDir,
      runsDir: join(data, 'runs-private'),
      rawDir: process.env.BAITLINE_RAW === '1' ? join(data, 'raw') : null,
    });
    for (const line of report(result, client.stats)) console.log(line);
    if (result.check.unchecked > 0) {
      console.warn(`warning: ${result.check.unchecked} tracked lure(s) were left unchecked (a broken answer, or found by this run's own search); they are asked again next run`);
    }
    return 0;
  } catch (err: any) {
    const spent = spentOf(client.stats);
    if (err instanceof QuotaExceededError) {
      console.error(
        `census stopped: ${err.message}. Nothing was written: ${LATEST_FILE[family]}, the tracker and the run files are unchanged (${spent}).` +
          ` The ${family} family goes again next time. The daily quota resets at midnight Pacific time.`,
      );
    } else {
      const written = err instanceof CensusWriteError ? 'Check data/public and data/runs-private before the next run' : 'Nothing was written';
      console.error(`census failed: ${err?.message ?? err}. ${written} (${spent}).`);
    }
    return exitCodeFor(err);
  }
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
