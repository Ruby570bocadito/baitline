// The report experiment (plan C1; the design and the logic are in analysis/reports-lib.ts). Run from the repository root:
//
//   node analysis/reports.ts plan [--run <run>] [--seed <n>] [--checklist <file outside the repository>] [--force]
//       Once: one lure per channel (the most viewed of each) for the 30 channels whose lure has the most views, among
//       the lures the private tracker follows and the newest cheats run file (or --run) saw; the channels are split into
//       batches A and B (pairs of similar views, a seeded coin flip each). Writes the plan to data/raw/reports/plan.json
//       (git-ignored), its SHA-256 commitment and the census keys to data/public/reports.json, and the printable
//       checklist, with the links, OUTSIDE the repository (by default ../entrega/privado/denuncias.md next to the
//       repository folder). --force draws again only while nothing is recorded; a plan whose commitment may already be
//       published also needs --withdraw-commitment.
//   node --env-file-if-exists=.env analysis/reports.ts check
//       Asks YouTube which of the lures are still public: one videos.list call (1 quota unit), part=status. Run it
//       before reporting a batch, and 7 and 14 days after each (daily is better).
//   node analysis/reports.ts record A|B --date YYYY-MM-DD [--skip A3,A7] [--force]
//       Marks a batch as reported on that day (UTC), except the numbers in --skip.
//   node analysis/reports.ts status
//       Prints the counts.
//
// Every command but status rewrites data/public/reports.json (counts, census keys and the commitment; never an id, a
// title, a channel or a link) and the checklist, and then rebuilds claims.json with analysis/claims.ts, the builder the
// census Action runs, because claims.json quotes the experiment (reportExperiment): a commit of reports.json must carry
// the claims.json that follows from it, or `npm run analysis` on a fresh clone would change a published file
// (test/clean-clone.test.ts). Commit both together, and not while a census is running (the Actions tab shows it), so the
// census bot's commit never meets yours halfway. Nothing is printed but counts, the commitment and paths.

import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';
import { RUNS_DIR, newestRun, readRun, readTracker } from '../census/runs.ts';
import { createYouTubeClient } from '../census/youtube.ts';
import { BATCHES, DESIGN, applyCheck, checklistMarkdown, makePlan, recordBatch, reportSummary, type Batch, type ReportPlan } from './reports-lib.ts';

const REPO = join(import.meta.dirname, '..');
const PLAN = join('data', 'raw', 'reports', 'plan.json');
const PUB = join('data', 'public');
const DEFAULT_CHECKLIST = join(REPO, '..', 'entrega', 'privado', 'denuncias.md');

const args = process.argv.slice(2);
const command = args[0];
const opt = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const flag = (name: string) => args.includes(name);

/** True when `path` is inside `dir` (or is it). */
const inside = (path: string, dir: string) => {
  const rel = relative(resolve(dir), resolve(path));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

function checklistPath(plan: ReportPlan | null): string | null {
  const path = opt('--checklist') ?? plan?.checklist ?? DEFAULT_CHECKLIST;
  if (inside(path, REPO) || inside(path, process.cwd())) {
    throw new Error('the checklist holds live links to lures: it must be written outside the repository (--checklist <file outside it>)');
  }
  return resolve(path);
}

function readPlan(): ReportPlan | null {
  return existsSync(PLAN) ? JSON.parse(readFileSync(PLAN, 'utf8')) : null;
}

/** A seed given on the command line: a whole number from 0 to 2^32 − 1, or an error (never a silent 0). */
function seedFrom(text: string | undefined): number {
  if (text === undefined) return randomBytes(4).readUInt32BE(0);
  if (!/^\d+$/.test(text) || Number(text) > 0xffffffff) throw new Error(`--seed must be a whole number from 0 to 4294967295, not ${text}`);
  return Number(text);
}

/** The plan (private), the public counts, the checklist (outside the repository) and claims.json rebuilt from them. Run
 *  from another folder (a test, a rehearsal), nothing of the repository changes: claims.json is only rebuilt in it. */
function save(plan: ReportPlan, now: string) {
  const path = checklistPath(plan);
  plan.checklist = path;
  mkdirSync(dirname(PLAN), { recursive: true });
  writeFileAtomic(PLAN, JSON.stringify(plan, null, 1));
  const summary = reportSummary(plan);
  writeFileAtomic(join(PUB, 'reports.json'), `${JSON.stringify(summary, null, 1)}\n`);
  if (path) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, checklistMarkdown(plan, { generatedAt: now }));
  }
  if (relative(join(REPO, PUB), resolve(PUB)) !== '') return summary;
  const claims = spawnSync(process.execPath, [join(REPO, 'analysis', 'claims.ts')], { cwd: REPO, encoding: 'utf8' });
  if (claims.status !== 0) throw new Error(`reports.json is written, but analysis/claims.ts failed (run it by hand): ${claims.stderr.trim()}`);
  return summary;
}

function print(summary: ReturnType<typeof reportSummary>) {
  for (const b of summary.batches) {
    const h = (x: { removed: number; up: number; unknown: number; of: number } | null, d: number) => (x ? ` · ${d} days: ${x.removed} removed, ${x.up} up, ${x.unknown} unknown of ${x.of}` : '');
    console.log(
      `batch ${b.batch}: ${b.planned} channels planned for ${b.scheduledFor} · ${b.reportedOn ? `reported on ${b.reportedOn}: ${b.reported} (${b.notReported} not, ${b.goneBeforeReport} gone before)` : 'not reported yet'}` +
        h(b.within7Days, 7) +
        h(b.within14Days, 14) +
        ` · at the last look: ${b.stillUp} up, ${b.lastSeenDown} gone`,
    );
  }
  console.log(`checks: ${summary.checks}${summary.lastCheck ? ` (last ${summary.lastCheck})` : ''} · ${summary.status}`);
}

async function main(): Promise<number> {
  const now = new Date().toISOString();
  if (command === 'plan') {
    const existing = readPlan();
    if (existing) {
      const recorded = BATCHES.some((b) => existing.batches?.[b]?.reportedOn);
      if (recorded || !flag('--force')) {
        console.error(`${PLAN} exists: the batches are drawn once.${recorded ? ' A batch is already recorded, so it cannot be drawn again.' : ' Use --force to draw again before anything is recorded.'}`);
        return 1;
      }
      if (existing.commitment && !flag('--withdraw-commitment')) {
        console.error(`${PLAN} has a commitment (${existing.commitment.sha256.slice(0, 12)}…) that may already be published: drawing again breaks the pre-registration. If it was never published, add --withdraw-commitment.`);
        return 1;
      }
    }
    const tracker = readTracker(RUNS_DIR);
    if (!tracker) {
      console.error(`no tracker in ${RUNS_DIR}: the plan needs the private census data of this machine`);
      return 1;
    }
    // The experiment is about the lures of the free-cheat searches, so it draws from a run of that family.
    const run = opt('--run') ?? newestRun(RUNS_DIR, 'cheats')?.name ?? null;
    if (!run) {
      console.error(`no cheats run file in ${RUNS_DIR}: the plan needs the channel keys of a run`);
      return 1;
    }
    const rows = (readRun(RUNS_DIR, run).videos ?? []).filter((v: any) => typeof v?.id === 'string');
    if (!rows.some((v: any) => typeof v.channelKey === 'string')) {
      console.error(`run ${run} has no channel keys (run files from before 20 Dec 2026): plan from a newer run (--run)`);
      return 1;
    }
    const plan = makePlan({ tracker, run, rows, seed: seedFrom(opt('--seed')), nonce: randomBytes(16).toString('hex'), now, checklist: checklistPath(null) });
    if (plan.items.length < 2) {
      console.error(`only ${plan.items.length} channel(s) with an open lure in run ${run}: nothing to plan`);
      return 1;
    }
    const summary = save(plan, now);
    const per = (b: Batch) => plan.items.filter((i) => i.batch === b).length;
    console.log(
      `plan (design ${DESIGN}): ${plan.items.length} channels, one lure each, from run ${run} (${plan.pool.lures} open lures of ${plan.pool.channels} channels; ${plan.pool.leftOut} followed lures left out) · batch A ${per('A')}, batch B ${per('B')}`,
    );
    console.log(`commitment (SHA-256, published in ${join(PUB, 'reports.json')}): ${plan.commitment.sha256}`);
    console.log(`private plan: ${resolve(PLAN)}`);
    console.log(`checklist (outside the repository): ${plan.checklist}`);
    print(summary);
    return 0;
  }

  const plan = readPlan();
  if (!plan) {
    console.error(`no plan in ${PLAN}: run "node analysis/reports.ts plan" first (on the machine that has the private census data)`);
    return 1;
  }
  if (command === 'status') {
    print(reportSummary(plan));
    return 0;
  }
  if (command === 'record') {
    const batch = args[1] as Batch;
    const date = opt('--date');
    if (!date) {
      console.error('record needs --date YYYY-MM-DD (the UTC day the batch was reported)');
      return 1;
    }
    const skip = (opt('--skip') ?? '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
    const next = recordBatch(plan, batch, date, skip, { now, force: flag('--force') });
    if (!next.checks.some((c) => c.at.slice(0, 10) <= date)) console.warn('note: no check before this report: run "check" before reporting the next batch, so the comparison knows what was still up');
    print(save(next, now));
    return 0;
  }
  if (command === 'check') {
    const key = process.env.YOUTUBE_API_KEY;
    if (!key) {
      console.error('YOUTUBE_API_KEY is not set: run it as  node --env-file-if-exists=.env analysis/reports.ts check');
      return 1;
    }
    const client = createYouTubeClient({ key, log: (m) => console.warn(`retrying ${m}`) });
    const ids = plan.items.map((i) => i.id);
    const chunks: { ids: string[]; items: any[] | null }[] = [];
    for (let i = 0; i < ids.length; i += 50) {
      const part = ids.slice(i, i + 50);
      const r = await client.call('videos', { part: 'status', id: part.join(',') });
      chunks.push({ ids: part, items: Array.isArray(r?.items) ? r.items.filter((v: any) => typeof v?.id === 'string') : null });
    }
    const { plan: next, settled, unchecked } = applyCheck(plan, chunks, now);
    console.log(`check: ${settled} settled, ${unchecked} unchecked · ${client.stats.units} quota unit(s)`);
    if (unchecked) console.warn('warning: part of the answer looked broken (nothing was marked from it); run the check again later');
    print(save(next, now));
    return 0;
  }
  console.log('usage: node analysis/reports.ts plan [--run <run>] [--seed <n>] [--checklist <file>] [--force [--withdraw-commitment]] | check | record A|B --date YYYY-MM-DD [--skip A3,A7] [--force] | status');
  return command ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (err: any) {
  console.error(`reports: ${err?.message ?? err}`);
  process.exitCode = 1;
}
