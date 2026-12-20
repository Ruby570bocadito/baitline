// The report experiment (plan C1; the logic is in analysis/reports-lib.ts). Run from the repository root:
//
//   node analysis/reports.ts plan [--run <run>] [--seed <n>] [--checklist <file outside the repository>] [--force]
//       Once: picks the 30 most-viewed lures the census follows (the private tracker and the newest run file, or
//       --run), splits them into batches A and B (pairs of similar views, a seeded coin flip each), and writes the plan
//       to data/raw/reports/plan.json (git-ignored) and the printable checklist, with the links, OUTSIDE the
//       repository (by default ../entrega/privado/denuncias.md next to the repository folder).
//   node --env-file-if-exists=.env analysis/reports.ts check
//       Asks YouTube which of the 30 are still public: one videos.list call (1 quota unit), part=status. Run it before
//       reporting a batch, and 7 and 14 days after each (daily is better).
//   node analysis/reports.ts record A|B --date YYYY-MM-DD [--skip A3,A7] [--force]
//       Marks a batch as reported on that day (UTC), except the numbers in --skip.
//   node analysis/reports.ts status
//       Prints the counts.
//
// Every command but status rewrites data/public/reports.json (counts per batch, never an id, a title, a channel or a
// link), rebuilds data/public/claims.json, and rewrites the checklist. Nothing is printed but counts and paths.

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';
import { RUNS_DIR, readRun, readTracker, runNames } from '../census/runs.ts';
import { createYouTubeClient } from '../census/youtube.ts';
import { writeClaims } from './claims.ts';
import { BATCHES, applyCheck, checklistMarkdown, makePlan, recordBatch, reportSummary, type Batch, type ReportPlan } from './reports-lib.ts';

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

/** The plan (private), the public counts, claims.json and the checklist (outside the repository). */
function save(plan: ReportPlan, now: string) {
  const path = checklistPath(plan);
  plan.checklist = path;
  mkdirSync(dirname(PLAN), { recursive: true });
  writeFileAtomic(PLAN, JSON.stringify(plan, null, 1));
  const summary = reportSummary(plan);
  writeFileAtomic(join(PUB, 'reports.json'), JSON.stringify(summary, null, 1));
  writeClaims(PUB);
  if (path) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, checklistMarkdown(plan, { generatedAt: now }));
  }
  return summary;
}

function print(summary: ReturnType<typeof reportSummary>) {
  for (const b of summary.batches) {
    const h = (x: { removed: number; up: number; unknown: number; of: number } | null, d: number) => (x ? ` · ${d} days: ${x.removed} removed, ${x.up} up, ${x.unknown} unknown of ${x.of}` : '');
    console.log(
      `batch ${b.batch}: ${b.planned} planned for ${b.scheduledFor} · ${b.reportedOn ? `reported on ${b.reportedOn}: ${b.reported} (${b.notReported} not, ${b.goneBeforeReport} gone before)` : 'not reported yet'}` +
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
    if (existing && (!flag('--force') || BATCHES.some((b) => existing.batches[b].reportedOn))) {
      console.error(`${PLAN} exists: the batches are drawn once.${existing && BATCHES.some((b) => existing.batches[b].reportedOn) ? ' A batch is already recorded, so it cannot be drawn again.' : ' Use --force to draw again before anything is recorded.'}`);
      return 1;
    }
    const tracker = readTracker(RUNS_DIR);
    if (!tracker) {
      console.error(`no tracker in ${RUNS_DIR}: the plan needs the private census data of this machine`);
      return 1;
    }
    const run = opt('--run') ?? runNames(RUNS_DIR).at(-1) ?? null;
    const runViews = new Map<string, number>();
    if (run) for (const v of readRun(RUNS_DIR, run).videos ?? []) if (typeof v?.id === 'string' && typeof v.views === 'number') runViews.set(v.id, v.views);
    const seed = opt('--seed') !== undefined ? Number(opt('--seed')) >>> 0 : randomBytes(4).readUInt32BE(0);
    const plan = makePlan({ tracker, run, runViews, seed, now, checklist: checklistPath(null) });
    if (plan.items.length < 2) {
      console.error(`only ${plan.items.length} open lure(s) with views in the tracker: nothing to plan`);
      return 1;
    }
    const summary = save(plan, now);
    console.log(`plan: ${plan.items.length} lures from run ${run ?? 'unknown'} · batch A ${plan.items.filter((i) => i.batch === 'A').length}, batch B ${plan.items.filter((i) => i.batch === 'B').length}`);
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
  console.log('usage: node analysis/reports.ts plan [--run <run>] [--seed <n>] [--checklist <file>] [--force] | check | record A|B --date YYYY-MM-DD [--skip A3,A7] [--force] | status');
  return command ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (err: any) {
  console.error(`reports: ${err?.message ?? err}`);
  process.exitCode = 1;
}
