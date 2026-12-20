// Baitline census: one pass over YouTube search results for free-cheat videos.
//
//   YOUTUBE_API_KEY=… node census/run.ts            (BAITLINE_RAW=1 also writes the git-ignored data/raw/<run>.jsonl)
//
// Safety: reads public metadata through the YouTube Data API only. It never visits, resolves or downloads any link
// found in a description. Links are reduced to a defanged host and a short hash before anything is written.
//
// Writes (all at once, only if every API call succeeded):
//   data/runs-private/<stamp>.json   every video seen in this pass (git-ignored, never published, kept 30 days)
//   data/runs-private/tracker.json   every lure followed, by video id: first seen, removed, re-opened or cleaned
//                                    (git-ignored, never published: its ids say where the live lures are)
//   data/runs-private/removal-cohort.json
//                                    a fixed sample of one run's census videos, flagged or not, followed 28 days to
//                                    count how many YouTube removes (git-ignored, never published; census/cohort.ts)
//   data/public/latest.json          a small summary for the web page and the browser extension (counts and hashes)
//
// Exit codes: 0 done · 1 failed, nothing written · 2 YouTube API quota exhausted, nothing written.
// The logic lives in census/lib.ts (pure), census/youtube.ts (API client) and census/pipeline.ts (one pass).

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createYouTubeClient, QuotaExceededError } from './youtube.ts';
import { CensusWriteError, exitCodeFor, runCensus } from './pipeline.ts';
import { QUERY_SET, querySetOf } from './query-set.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const KEY = process.env.YOUTUBE_API_KEY;

async function main(): Promise<number> {
  if (!KEY) {
    console.error('YOUTUBE_API_KEY is not set: nothing to do. Put it in the environment (see .env.example).');
    return 1;
  }
  const queries: string[] = JSON.parse(readFileSync(join(ROOT, 'census', 'queries.json'), 'utf8'));
  // Control group: legitimate modding and creation tutorials that share words and file hosts with lures. They are
  // scored like everything else but never counted as part of the census; they exist to measure false alarms.
  const controlQueries: string[] = JSON.parse(readFileSync(join(ROOT, 'census', 'control-queries.json'), 'utf8'));
  // The lists are named in census/query-set.ts; a run with lists it does not name records them as "x-<fingerprint>".
  const querySet = querySetOf(queries, controlQueries);
  if (querySet !== QUERY_SET) {
    console.warn(`warning: the search lists are not query set ${QUERY_SET} of census/query-set.ts; this run records them as ${querySet}`);
  }
  const client = createYouTubeClient({ key: KEY, log: (m) => console.warn(`retrying ${m}`) });

  try {
    const { run, summary: s, cohort } = await runCensus({
      client,
      queries,
      controlQueries,
      outDir: join(ROOT, 'data', 'public'),
      runsDir: join(ROOT, 'data', 'runs-private'),
      rawDir: process.env.BAITLINE_RAW === '1' ? join(ROOT, 'data', 'raw') : null,
    });
    const c = s.trackerCheck;
    console.log(
      `run ${run} (signals ${s.signalSet}, searches ${s.querySet}) · seen ${s.videosSeen} (+${s.control.videos} control, ${s.control.flaggedAsLure} flagged)` +
        ` · lures ${s.lures} (${s.viewsOnLures} views) · suspicious ${s.suspicious}` +
        ` · tracked ${s.tracked}: removed ${s.trackedRemoved}, cleaned ${s.trackedCleaned}, re-opened ${s.trackedReopened}` +
        (c ? ` · check: ${c.asked} asked, ${c.alive} up, ${c.removed} removed, ${c.cleaned} cleaned, ${c.reopened} back, ${c.unchecked} unchecked` : '') +
        ` · shared destinations ${s.sharedDestinations.length} · ${client.stats.requests} requests, ~${client.stats.units} quota units`,
    );
    if (c && c.unchecked > 0) {
      console.warn(`warning: ${c.unchecked} tracked lure(s) were left unchecked (a broken answer, or found by this run's own search); they are asked again next run`);
    }
    // The removal cohort (census/cohort.ts): counts only, never an id.
    if (!cohort) console.log('removal cohort: none yet (this run had too few lures or unflagged videos to draw one)');
    else if (cohort.drawn) console.log(`removal cohort: drawn from this run, ${cohort.size} videos, followed for 28 days`);
    else if (cohort.check) {
      const k = cohort.check;
      console.log(`removal cohort: ${cohort.size} videos · ${k.asked} asked, ${k.settledFree} settled by the search or the tracker · ${k.up} up, ${k.removed} newly removed, ${k.reopened} back, ${k.unchecked} unchecked`);
    } else console.log(`removal cohort: ${cohort.size} videos, follow-up over (no longer refreshed)`);
    return 0;
  } catch (err: any) {
    const spent = `${client.stats.requests} requests, ~${client.stats.units} quota units spent`;
    if (err instanceof QuotaExceededError) {
      console.error(
        `census stopped: ${err.message}. Nothing was written: latest.json, the tracker and the run files are unchanged (${spent}).` +
          ' The daily quota resets at midnight Pacific time.',
      );
    } else {
      const written = err instanceof CensusWriteError ? 'Check data/public and data/runs-private before the next run' : 'Nothing was written';
      console.error(`census failed: ${err?.message ?? err}. ${written} (${spent}).`);
    }
    return exitCodeFor(err);
  }
}

process.exitCode = await main();
