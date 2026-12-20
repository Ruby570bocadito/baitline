// The report experiment (plan item C1): the author reports lures to YouTube by hand, in two batches drawn at random a week
// apart (A on 23 Dec 2026, B on 30 Dec 2026). While A is reported and B is not yet, B is the comparison: how many reported
// lures stop being public in a week, against lures nobody reported yet. Everyone ends up reported; only the date changes.
//
// The unit is the channel (design 2, drawn on 20 Dec 2026 before anything was reported). The 30 most-viewed lures of the
// first draw came from only 6 channels, and YouTube often acts on a scam by closing the whole channel: reporting one
// batch could have removed the other batch's videos too. So the plan takes one lure per channel (the most viewed of each)
// for up to 30 channels, and the coin flips assign channels; the analysis counts channels. Channels are known only by
// the plan run's salted key (an HMAC under a salt that was never stored), never by id, and that key stays in the private
// plan, with the coordination group of each channel (channels that share a download link or a description template), so
// that a removal spreading across a network can be checked.
//
// Pre-registration: before the first report, reports.json publishes the SHA-256 of a document that fixes the draw (the
// run, the seed, a random nonce, and the census key and batch of each lure in rank order). After the last check the
// document itself can be published: it names no video (census keys only), and anyone can recompute the hash and redo
// the coin flips from the seed (verifyReveal). reports.json also lists the census keys, sorted and without their batch,
// so the removal cohort can leave the reported videos out of its comparison (analysis/removals-lib.ts).
//
// The list names videos by id, so it never enters the repository: the plan (ids, batches, checks) lives in the
// git-ignored data/raw/reports/plan.json on the author's machine, and the printable checklist with the links he needs
// lives outside the repository. analysis/reports.ts writes data/public/reports.json from it: counts per batch, never an
// id, a title, a channel or a link. Nothing here opens a link: the checks ask videos.list (part=status) for the ids.

import { createHash } from 'node:crypto';
import { lureHash, trustedChunk } from '../census/lib.ts';
import { templateGroups } from '../census/templates.ts';
import { fisherExact, rng } from './stats.ts';

export type Batch = 'A' | 'B';
export const BATCHES: Batch[] = ['A', 'B'];
/** Channels in the experiment at most, one lure each: the channels whose lure had the most views. */
export const PLANNED = 30;
/** When each batch is to be reported (UTC days). */
export const SCHEDULE: Record<Batch, string> = { A: '2026-12-23', B: '2026-12-30' };
/** Days after a batch's report date at which its removals are counted. */
export const HORIZONS = [7, 14];
/** Design 2: one lure per channel, randomised by channel, with a published commitment. Design 1 (by lure) was withdrawn
 *  on 20 Dec 2026 before any report. */
export const DESIGN = 2;
/** Significance level of the pre-registered test. */
export const ALPHA = 0.05;
/** What the committed document says it is (part of the hashed text). */
export const COMMITMENT_ABOUT = 'Baitline report experiment, design 2: [census key, batch] of each channel\'s lure, in rank order';

const DAY = 864e5;
const dayOf = (iso: string): string => iso.slice(0, 10);
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const round3 = (x: number) => Math.round(x * 1000) / 1000;
export const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

export interface Observation {
  /** When it was seen (ISO time). */
  at: string;
  /** Public then, or not (deleted, private, unlisted, or channel removed). */
  up: boolean;
  /** The census that last saw it public before the plan, or a check of this experiment. */
  via: 'census' | 'check';
}

export interface PlanItem {
  /** Its number on the checklist: A1…A15, B1…B15 (by views within the batch). */
  n: string;
  id: string;
  /** Its census key (lureHash: the first 16 hex characters of the SHA-256 of the id), as public files name lures. */
  key: string;
  /** Its channel, as the plan run's salted key (HMAC under a salt that was never stored): never a channel id. */
  channelKey: string;
  /** The coordination group of its channel in the plan run (g1, g2…: channels that share a download link or a
   *  description template among the run's lures); null when its channel shares neither with another channel. */
  network: string | null;
  /** Rank of its channel by the views of this lure (1 = the most), and the pair it was drawn in (ranks 1–2 are pair 1). */
  rank: number;
  pair: number;
  batch: Batch;
  /** Views when the plan was made (rounded to two significant figures): only to recognise it on the checklist. */
  views: number;
  /** null until its batch is recorded; then whether the author reported it. */
  reported: boolean | null;
  observations: Observation[];
}

export interface ReportPlan {
  design: number;
  createdAt: string;
  /** The census run and the tracker the channels were picked from. */
  source: { run: string | null; trackerUpdatedAt: string | null };
  /** What the pick drew from: lures open in the tracker that the run saw, their channels, and followed lures left out
   *  because the run did not see them or gave them no channel key (their channel is unknown). */
  pool: { lures: number; channels: number; leftOut: number };
  seed: number;
  /** 16 random bytes (hex) in the committed document, so the commitment cannot be found by trying every seed. */
  nonce: string;
  /** The committed document and its SHA-256 (the hash is published in reports.json before the first report). */
  commitment: { sha256: string; document: string };
  /** Where the printable checklist is written (outside the repository). */
  checklist: string | null;
  batches: Record<Batch, { scheduledFor: string; reportedOn: string | null; recordedAt: string | null }>;
  checks: { at: string; asked: number; settled: number }[];
  items: PlanItem[];
}

const twoFigures = (n: number): number => (Math.abs(n) < 100 ? Math.round(n) : Number(Math.round(n).toPrecision(2)));

// --- the pick --------------------------------------------------------------------------------------------------------

export interface TrackedLike {
  removedAt?: string | null;
  cleanedAt?: string;
  views?: number;
  lastAlive?: string;
}

/** The fields of a run row the plan reads. */
export interface RunRow {
  id: string;
  group?: string;
  verdict?: string;
  views?: number;
  channelKey?: string;
  destinations?: { key: string }[];
  template?: string | null;
}

export interface Candidate {
  id: string;
  views: number;
  lastAlive: string | null;
  channelKey: string;
}

/** The lures the plan can draw from: open in the tracker (not removed, not cleaned) and seen by the plan's run with a
 *  channel key, with their views at the last census (the tracker's, or else the run's). A followed lure the run did not
 *  see, or saw without a channel key (run files from before 20 Dec 2026 have none), is left out: its channel is unknown,
 *  so it could share one with a picked lure. */
export function candidates(tracker: Record<string, TrackedLike>, rows: RunRow[]): { lures: Candidate[]; leftOut: number } {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const lures: Candidate[] = [];
  let leftOut = 0;
  for (const [id, t] of Object.entries(tracker)) {
    if (t.removedAt || t.cleanedAt) continue;
    const row = byId.get(id);
    const views = typeof t.views === 'number' ? t.views : row?.views;
    if (!row || typeof row.channelKey !== 'string' || !row.channelKey) {
      leftOut++;
      continue;
    }
    if (typeof views !== 'number') continue;
    lures.push({ id, views, lastAlive: t.lastAlive ?? null, channelKey: row.channelKey });
  }
  return { lures, leftOut };
}

/** One lure per channel, its most viewed (ties by id), for the `n` channels whose lure has the most views (ties by id),
 *  in rank order. */
export function pickChannels(lures: Candidate[], n = PLANNED): Candidate[] {
  const best = new Map<string, Candidate>();
  for (const l of lures) {
    const b = best.get(l.channelKey);
    if (!b || l.views > b.views || (l.views === b.views && l.id < b.id)) best.set(l.channelKey, l);
  }
  return [...best.values()].sort((a, b) => b.views - a.views || a.id.localeCompare(b.id)).slice(0, n);
}

/** Coordination groups of a run, by the rule of network.json's `coordination`: channels joined by a download link or a
 *  description template that 2 or more of them share among the run's census lures. Channel key → label (g1, g2… in the
 *  order of each group's smallest video id); a channel in no group has no label. */
export function coordinationGroups(rows: RunRow[]): Map<string, string> {
  const lures = rows.filter((r) => r.group !== 'control' && r.verdict === 'lure' && typeof r.channelKey === 'string' && r.channelKey);
  const parent = new Map<string, string>();
  const root = (x: string): string => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)!)!);
      x = parent.get(x)!;
    }
    return x;
  };
  const join = (members: Iterable<string>) => {
    let first: string | null = null;
    for (const m of members) {
      if (!parent.has(m)) parent.set(m, m);
      if (first === null) first = m;
      else parent.set(root(m), root(first));
    }
  };
  const byLink = new Map<string, Set<string>>();
  for (const r of lures) for (const d of r.destinations ?? []) byLink.set(d.key, (byLink.get(d.key) ?? new Set()).add(r.channelKey!));
  for (const channels of byLink.values()) if (channels.size >= 2) join(channels);
  const channelOfId = new Map(lures.map((r) => [r.id, r.channelKey!]));
  for (const ids of templateGroups(lures.map((r) => ({ key: r.id, template: r.template })))) {
    const channels = new Set(ids.map((id) => channelOfId.get(id)!));
    if (channels.size >= 2) join(channels);
  }
  const firstId = new Map<string, string>();
  for (const r of lures) {
    if (!parent.has(r.channelKey!)) continue;
    const g = root(r.channelKey!);
    if (!firstId.has(g) || r.id < firstId.get(g)!) firstId.set(g, r.id);
  }
  const label = new Map([...firstId.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([g], i) => [g, `g${i + 1}`]));
  return new Map([...parent.keys()].map((k) => [k, label.get(root(k))!]));
}

/** Pairs by rank (1st with 2nd, 3rd with 4th...) and, for each pair, a seeded coin flip sends one to A and the other to
 *  B: random, and the two batches alike in views. With an odd number, the last one gets its own coin flip. Only the
 *  order and the seed matter, so the draw can be redone from the census keys of a revealed commitment. */
export function assignBatches(ranked: { id: string }[], seed: number): Map<string, Batch> {
  const random = rng(seed);
  const out = new Map<string, Batch>();
  for (let i = 0; i < ranked.length; i += 2) {
    const heads = random() < 0.5;
    if (i + 1 < ranked.length) {
      out.set(ranked[i].id, heads ? 'A' : 'B');
      out.set(ranked[i + 1].id, heads ? 'B' : 'A');
    } else out.set(ranked[i].id, heads ? 'A' : 'B');
  }
  return out;
}

// --- the commitment --------------------------------------------------------------------------------------------------

/** The committed text: the run, the seed, the nonce and [census key, batch] of each lure in rank order. It names no
 *  video, so it can be published once the experiment is over. */
export function commitmentDocument(p: { run: string | null; seed: number; nonce: string; units: { key: string; batch: Batch }[] }): string {
  return JSON.stringify({ about: COMMITMENT_ABOUT, run: p.run, seed: p.seed, nonce: p.nonce, units: p.units.map((u) => [u.key, u.batch]) });
}

/** What anyone can check once the document is published: that it hashes to the commitment published before the first
 *  report, and that its batches are the coin flips its seed gives for its units in their order. */
export function verifyReveal(document: string, commitment: string): { hashMatches: boolean; drawMatches: boolean; units: number } {
  const hashMatches = sha256(document) === commitment;
  let doc: any;
  try {
    doc = JSON.parse(document);
  } catch {
    return { hashMatches, drawMatches: false, units: 0 };
  }
  const units: [string, Batch][] = Array.isArray(doc?.units) ? doc.units : [];
  const redrawn = assignBatches(units.map(([key]) => ({ id: key })), Number(doc?.seed));
  const drawMatches = units.length > 0 && units.every(([key, batch]) => redrawn.get(key) === batch);
  return { hashMatches, drawMatches, units: units.length };
}

// --- the plan --------------------------------------------------------------------------------------------------------

/** A new plan: the pick (one lure per channel), the batches, the commitment, and one observation per lure (the census
 *  that last saw it public). */
export function makePlan(input: {
  tracker: { updatedAt?: string; videos: Record<string, TrackedLike> };
  run: string | null;
  /** Every row of the plan's run: channel keys, views and the coordination groups come from it. */
  rows: RunRow[];
  seed: number;
  nonce: string;
  now: string;
  checklist: string | null;
  n?: number;
}): ReportPlan {
  const pool = candidates(input.tracker.videos, input.rows);
  const picked = pickChannels(pool.lures, input.n ?? PLANNED);
  const batch = assignBatches(picked, input.seed);
  const network = coordinationGroups(input.rows);
  const count: Record<Batch, number> = { A: 0, B: 0 };
  const items: PlanItem[] = picked.map((p, i) => {
    const b = batch.get(p.id)!;
    return {
      n: `${b}${++count[b]}`,
      id: p.id,
      key: lureHash(p.id),
      channelKey: p.channelKey,
      network: network.get(p.channelKey) ?? null,
      rank: i + 1,
      pair: Math.floor(i / 2) + 1,
      batch: b,
      views: twoFigures(p.views),
      reported: null,
      observations: p.lastAlive ? [{ at: p.lastAlive, up: true, via: 'census' as const }] : [],
    };
  });
  const document = commitmentDocument({ run: input.run, seed: input.seed, nonce: input.nonce, units: items });
  return {
    design: DESIGN,
    createdAt: input.now,
    source: { run: input.run, trackerUpdatedAt: input.tracker.updatedAt ?? null },
    pool: { lures: pool.lures.length, channels: new Set(pool.lures.map((l) => l.channelKey)).size, leftOut: pool.leftOut },
    seed: input.seed,
    nonce: input.nonce,
    commitment: { sha256: sha256(document), document },
    checklist: input.checklist,
    batches: {
      A: { scheduledFor: SCHEDULE.A, reportedOn: null, recordedAt: null },
      B: { scheduledFor: SCHEDULE.B, reportedOn: null, recordedAt: null },
    },
    checks: [],
    items,
  };
}

/** Marks a batch as reported on `date` (a UTC day): every item of the batch is reported, except the numbers in `skip`
 *  (gone before the report, or not reported for another reason). A batch already recorded needs `force`. */
export function recordBatch(plan: ReportPlan, batch: Batch, date: string, skip: string[], opts: { now: string; force?: boolean }): ReportPlan {
  if (!BATCHES.includes(batch)) throw new Error(`no batch ${batch}: use A or B`);
  if (!DAY_RE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) throw new Error(`--date must be a day like 2026-12-23, not ${date}`);
  if (date < dayOf(plan.createdAt)) throw new Error(`${date} is before the plan was made (${dayOf(plan.createdAt)})`);
  if (date > addDays(dayOf(opts.now), 1)) throw new Error(`${date} is in the future`);
  if (plan.batches[batch].reportedOn && !opts.force) throw new Error(`batch ${batch} was already recorded as reported on ${plan.batches[batch].reportedOn} (use --force to record it again)`);
  const mine = new Set(plan.items.filter((i) => i.batch === batch).map((i) => i.n));
  const unknown = skip.filter((n) => !mine.has(n));
  if (unknown.length) throw new Error(`not in batch ${batch}: ${unknown.join(', ')}`);
  const next: ReportPlan = structuredClone(plan);
  next.batches[batch] = { ...next.batches[batch], reportedOn: date, recordedAt: opts.now };
  for (const item of next.items) if (item.batch === batch) item.reported = !skip.includes(item.n);
  return next;
}

/** Applies one check (videos.list, part=status) to the plan: public → up; missing or not public → gone. A chunk that
 *  looks broken (not a list, or empty for 10 or more ids) and an item without a status settle nothing. */
export function applyCheck(
  plan: ReportPlan,
  chunks: { ids: string[]; items: { id: string; status?: { privacyStatus?: string } }[] | null }[],
  at: string,
): { plan: ReportPlan; settled: number; unchecked: number } {
  const next: ReportPlan = structuredClone(plan);
  const byItem = new Map(next.items.map((i) => [i.id, i]));
  let settled = 0;
  let unchecked = 0;
  let asked = 0;
  for (const chunk of chunks) {
    asked += chunk.ids.length;
    const trusted = trustedChunk(chunk);
    const found = new Map((chunk.items ?? []).map((v) => [v.id, v]));
    for (const id of chunk.ids) {
      const item = byItem.get(id);
      if (!item) continue;
      const v = found.get(id);
      const privacy = v?.status?.privacyStatus;
      if (!trusted || (v && privacy === undefined)) {
        unchecked++;
        continue;
      }
      item.observations.push({ at, up: privacy === 'public', via: 'check' });
      settled++;
    }
  }
  next.checks.push({ at, asked, settled });
  return { plan: next, settled, unchecked };
}

// --- the counts ------------------------------------------------------------------------------------------------------

const sorted = (item: PlanItem) => [...item.observations].sort((a, b) => a.at.localeCompare(b.at));
const latest = (item: PlanItem): Observation | null => sorted(item).at(-1) ?? null;

/** What became of one item after day `from` up to day `to` (UTC days, the same rule for both batches): removed when a
 *  check on a day after `from` and on or before `to` found it gone (and before `until`, when given: the moment the other
 *  batch was recorded as reported); up when not removed and a check on or after `to` found it public; else unknown. A
 *  removal found on the report day itself is not counted, in either batch: that day's check is the one made before the
 *  report. */
function outcome(item: PlanItem, from: string, to: string, until: string | null): 'removed' | 'up' | 'unknown' {
  const inWindow = (o: Observation) => o.via === 'check' && dayOf(o.at) > from && dayOf(o.at) <= to && (until === null || o.at < until);
  if (item.observations.some((o) => !o.up && inWindow(o))) return 'removed';
  return item.observations.some((o) => o.up && dayOf(o.at) >= to) ? 'up' : 'unknown';
}

function tally(items: PlanItem[], from: string, to: string, until: string | null = null) {
  const out = { of: items.length, removed: 0, up: 0, unknown: 0 };
  for (const i of items) out[outcome(i, from, to, until)]++;
  return out;
}

type Tally = ReturnType<typeof tally>;

/** A gone observation on or before `day` (a check before the report, or the census before the plan). */
const goneBy = (item: PlanItem, day: string) => item.observations.some((o) => !o.up && dayOf(o.at) <= day);

/** Fisher's exact test on the settled channels of two batches (unknowns left out): p, and whether it is below ALPHA. */
export function windowTest(a: Tally, b: Tally): { p: number | null; shown: boolean; settled: [number, number] } {
  const na = a.removed + a.up;
  const nb = b.removed + b.up;
  if (!na || !nb) return { p: null, shown: false, settled: [na, nb] };
  const p = fisherExact(a.removed, na, b.removed, nb);
  return { p: round3(p), shown: p < ALPHA, settled: [na, nb] };
}

/** For batches of n1 and n2 channels: the fewest removals in the reported batch that the test calls a difference, when
 *  0, 1, 2 or 3 of the other batch are removed (null when no count is enough). */
export function smallestShown(n1: number, n2: number, alpha = ALPHA): { notYetReported: number; reported: number | null }[] {
  return [0, 1, 2, 3]
    .filter((x2) => x2 <= n2)
    .map((x2) => {
      let found: number | null = null;
      for (let x1 = x2; x1 <= n1 && found === null; x1++) if (fisherExact(x1, n1, x2, n2) < alpha) found = x1;
      return { notYetReported: x2, reported: found };
    });
}

/** data/public/reports.json: counts per batch, the comparison window with its test, the census keys of the lures and the
 *  commitment. Deterministic: horizons are filled once a check on or after them exists, never by the clock. */
export function reportSummary(plan: ReportPlan) {
  if (plan.design !== DESIGN || !plan.commitment) throw new Error(`the plan is of design ${plan.design ?? 1}, not ${DESIGN}: draw it again (plan --force) before anything is reported`);
  const checkDays = plan.checks.map((c) => dayOf(c.at)).sort();
  const lastCheck = checkDays.at(-1) ?? null;
  const reached = (day: string) => lastCheck !== null && lastCheck >= day;
  const batches = BATCHES.map((b) => {
    const items = plan.items.filter((i) => i.batch === b);
    const d = plan.batches[b].reportedOn;
    const reported = items.filter((i) => i.reported === true);
    const horizon = (h: number) => (d && reached(addDays(d, h)) ? tally(reported.filter((i) => !goneBy(i, d)), d, addDays(d, h)) : null);
    return {
      batch: b,
      planned: items.length,
      scheduledFor: plan.batches[b].scheduledFor,
      reportedOn: d,
      reported: reported.length,
      notReported: items.filter((i) => i.reported === false).length,
      goneBeforeReport: d ? items.filter((i) => goneBy(i, d)).length : 0,
      within7Days: horizon(7),
      within14Days: horizon(14),
      stillUp: items.filter((i) => latest(i)?.up === true).length,
      lastSeenDown: items.filter((i) => latest(i)?.up === false).length,
    };
  });

  // The days after the first batch was reported while the other was not yet: the comparison. Both batches start with
  // the channels whose lure no check had found gone by that day.
  const order = BATCHES.filter((b) => plan.batches[b].reportedOn).sort((x, y) => plan.batches[x].reportedOn!.localeCompare(plan.batches[y].reportedOn!));
  let concurrentWindow = null;
  if (order.length) {
    const first = order[0];
    const second: Batch = first === 'A' ? 'B' : 'A';
    const from = plan.batches[first].reportedOn!;
    const secondOn = plan.batches[second].reportedOn;
    const to = secondOn && secondOn < addDays(from, 7) ? secondOn : addDays(from, 7);
    // On the other batch's report day, only the checks made before it was recorded count as removals.
    const until = secondOn === to ? plan.batches[second].recordedAt : null;
    if (to > from && reached(to)) {
      const atStart = (i: PlanItem) => !goneBy(i, from);
      const firstItems = plan.items.filter((i) => i.batch === first && atStart(i));
      const secondItems = plan.items.filter((i) => i.batch === second && atStart(i));
      const reportedNetworks = new Set(firstItems.map((i) => i.network).filter((g): g is string => g !== null));
      const unlinked = secondItems.filter((i) => i.network === null || !reportedNetworks.has(i.network));
      const reported = { batch: first, ...tally(firstItems, from, to, until) };
      const notYetReported = { batch: second, ...tally(secondItems, from, to, until) };
      const perProtocol = { batch: first, ...tally(firstItems.filter((i) => i.reported === true), from, to, until) };
      const notLinked = { batch: second, ...tally(unlinked, from, to, until) };
      concurrentWindow = {
        from,
        to,
        days: Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY),
        reported,
        notYetReported,
        test: windowTest(reported, notYetReported),
        perProtocol: { reported: perProtocol, test: windowTest(perProtocol, notYetReported) },
        withoutLinked: { excluded: secondItems.length - unlinked.length, notYetReported: notLinked, test: windowTest(reported, notLinked) },
      };
    }
  }

  const reportedTotal = batches.reduce((a, b) => a + b.reported, 0);
  const w = concurrentWindow;
  const status = w
    ? `in the ${w.days} days after batch ${w.reported.batch} was reported, ${w.reported.removed} of its ${w.reported.of} channels' lures were no longer public, against ${w.notYetReported.removed} of the ${w.notYetReported.of} of batch ${w.notYetReported.batch}, not reported yet${w.reported.unknown + w.notYetReported.unknown ? ` (${w.reported.unknown + w.notYetReported.unknown} not settled by a check)` : ''}; Fisher's exact test, channels as the unit: ${w.test.p === null ? 'not computable' : `p = ${w.test.p}, ${w.test.shown ? 'a difference shown' : 'no difference shown'} at ${ALPHA}`}`
    : reportedTotal
      ? `${reportedTotal} lures reported so far (${batches.filter((b) => b.reportedOn).map((b) => `batch ${b.batch} on ${b.reportedOn}`).join(', ')}); the first comparison needs a check 7 days after the first batch`
      : `planned on ${dayOf(plan.createdAt)}: batch A to be reported on ${plan.batches.A.scheduledFor} and batch B on ${plan.batches.B.scheduledFor}; nothing reported yet`;
  const sizes = BATCHES.map((b) => plan.items.filter((i) => i.batch === b).length);
  const shown = smallestShown(sizes[0], sizes[1]);
  const shownText = shown
    .filter((s) => s.reported !== null)
    .map((s) => `${s.reported} of ${sizes[0]} against ${s.notYetReported} of ${sizes[1]}`)
    .join(', ');
  const run = plan.source.run ?? 'unknown';
  return {
    about:
      "The report experiment: the author reports lures to YouTube by hand in two batches drawn at random, a week apart, and counts how many stop being public. One lure per channel: the channel is the unit. Written by analysis/reports.ts from a plan that stays on the author's machine: counts, the census keys of the lures and the SHA-256 of the plan, never a video, a title, a channel or a link.",
    design: plan.design,
    plannedOn: dayOf(plan.createdAt),
    fromRun: plan.source.run,
    unit: 'channel: one lure per channel, each channel in one batch only, so closing a reported channel cannot remove a lure of the other batch (closing a network of channels still could: withoutLinked)',
    pool: plan.pool,
    selection: `one lure per channel, the most viewed of each, for the ${plan.items.length} channels whose lure had the most views, among the ${plan.pool.lures} lures of ${plan.pool.channels} channels that the census was still following (flagged, public and still a lure) and that run ${run} saw; ${plan.pool.leftOut} followed lures that run did not see were left out, as their channel is unknown`,
    assignment:
      "the channels ranked by the views of their lure and paired (1st with 2nd, 3rd with 4th...); a seeded coin flip sent one channel of each pair to batch A and the other to batch B, so the batches are alike in views. The seed, a random nonce and the list stay on the author's machine; the SHA-256 of the document that fixes them is published here (preregistration.commitment) before the first report. A first draw of 20 Dec 2026 by lure (30 lures of 6 channels) was withdrawn before any report or commitment",
    preregistration: {
      commitment: plan.commitment.sha256,
      committedOn: dayOf(plan.createdAt),
      hashOf:
        'the UTF-8 text of the compact JSON object {about, run, seed, nonce, units} (keys in that order, no spaces), where units lists [census key, batch] for each channel\'s lure in rank order and nonce is 16 random bytes in hex. After the last check the document can be published (census keys and batches, never a video id): anyone can then recompute the hash, and redo the coin flips from the seed (verifyReveal in analysis/reports-lib.ts)',
      primary:
        'the concurrent window: from the day the first batch is reported to 7 days later (or to the other batch\'s report day, if earlier), how many lures of each batch a check found no longer public; a removal found on the report day itself counts in neither batch',
      analysis:
        "intention to treat, by channel: each channel counts in the batch it was drawn into, reported or not, unless a check found its lure gone on or before the first report day (the same rule for both batches). perProtocol: the reported batch without the channels that were not actually reported. withoutLinked: the not-yet-reported batch without the channels that share a download link or a description template (in the plan's run) with a channel of the reported batch, in case YouTube acts on a whole network",
      test: `Fisher's exact test, two-sided, on channels (one lure each): no longer public or still public at the end of the window, reported batch against not-yet-reported batch; alpha ${ALPHA}; lures no check settled are left out of the test and counted as unknown`,
      smallestShown: shown,
      power: `with ${sizes[0]} and ${sizes[1]} channels the test calls a difference only from about ${shownText || 'no count'} removed; a smaller effect will read as not shown, which is not evidence that reports do nothing`,
    },
    censusKeys: {
      keys: plan.items.map((i) => i.key).sort(),
      scope:
        "the census key of every lure in the experiment (the first 16 hex characters of the SHA-256 of the video id, as latest.json's liveLureHashes), sorted, without its batch: the removal cohort leaves these videos out of its comparison (removals.json), so the author's reports cannot inflate it",
    },
    how: 'each lure reported once by hand on YouTube (Report → Spam or misleading → Scams or fraud): the video, never the channel, and no other video of its channel; batch A first, batch B a week later, so that until then batch B is the comparison',
    outcome:
      'a video counts as removed at the first check that found it no longer public (a lookup of its status in the YouTube Data API: deleted by YouTube or by its uploader, made private or unlisted, or its channel removed), whoever removed it; days are UTC. within7Days and within14Days count the reported lures of a batch from the day after its report day, null until a check on or after the horizon; unknown = no check settled it',
    batches,
    concurrentWindow,
    checks: plan.checks.length,
    lastCheck,
    status,
    scope: `counts only. With ${sizes[0]} and ${sizes[1]} channels the experiment is small: a difference between the batches is a signal, not proof that the reports caused the removals; a removal may be YouTube acting on anyone's report, on its own review, or the uploader deleting the video; and YouTube may act on a network of channels across the batches (withoutLinked)`,
  };
}

export type ReportSummary = ReturnType<typeof reportSummary>;

/** The printable checklist for the author, in Spanish, with the links he needs. Written OUTSIDE the repository only. */
export function checklistMarkdown(plan: ReportPlan, ctx: { generatedAt: string }): string {
  const fmt = (n: number) => n.toLocaleString('es-ES');
  const estado = (i: PlanItem) => {
    const o = latest(i);
    if (!o) return '¿?';
    return `${o.up ? 'activo' : 'YA NO ESTÁ'} (${dayOf(o.at)})`;
  };
  const marca = (i: PlanItem) => (i.reported === true ? '[x] denunciado' : i.reported === false ? '— no denunciado' : '[ ]');
  const table = (b: Batch) =>
    [
      '| # | Vídeo | Visitas aprox. | Estado (última comprobación) | Hecho |',
      '|---|---|---|---|---|',
      ...plan.items.filter((i) => i.batch === b).map((i) => `| ${i.n} | https://www.youtube.com/watch?v=${i.id} | ${fmt(i.views)} | ${estado(i)} | ${marca(i)} |`),
    ].join('\n');
  const recorded = (b: Batch) => (plan.batches[b].reportedOn ? ` · registrada como denunciada el ${plan.batches[b].reportedOn}` : '');
  const linked = plan.items.filter((i) => i.network !== null).length;
  return `# Denuncias a YouTube · lista PRIVADA (Baitline, experimento C1, diseño ${plan.design})

> **Privado.** Esta lista tiene los enlaces de señuelos reales. No la copies dentro del repositorio, no la subas a
> ningún sitio y no la pegues en ningún chat. El repositorio solo publica recuentos, las claves del censo y la huella
> SHA-256 del plan (\`data/public/reports.json\`).

Generada: ${ctx.generatedAt.slice(0, 16).replace('T', ' ')} UTC · plan del ${dayOf(plan.createdAt)} · censo ${plan.source.run ?? '¿?'}
· ${plan.items.length} canales, **un vídeo por canal** (el más visto de cada uno): ningún canal está en las dos tandas
· sorteados por parejas de canales con visitas parecidas; huella publicada del plan (SHA-256):
\`${plan.commitment.sha256}\`
· ${linked} de los ${plan.items.length} canales comparten enlace o plantilla de descripción con otro canal del censo (dato
privado del plan, para comprobar si una denuncia arrastra a otros canales)
· comprobaciones hechas: ${plan.checks.length}${plan.checks.length ? ` (última: ${plan.checks.at(-1)!.at.slice(0, 16).replace('T', ' ')} UTC)` : ''}

## Cómo se hace (cada tanda)

1. **Antes de denunciar**, en la carpeta \`baitline\`: \`node --env-file-if-exists=.env analysis/reports.ts check\`
   (mira cuáles siguen activos; gasta 1 unidad de cuota de YouTube). Esta lista se actualiza sola.
2. Abre cada enlace de la tanda. En el vídeo: **⋮ (Más) → Denunciar → "Spam o contenido engañoso" → "Estafas o
   fraude" → Siguiente → Denunciar**. Si pide detalles: "Ofrece trampas gratis que piden desactivar el antivirus;
   es un señuelo de malware".
3. **Denuncia solo ese vídeo: no denuncies el canal ni otros vídeos del mismo canal.** El experimento compara canales.
4. **No abras nada de la descripción ni de los comentarios. No descargues nada.** Si la extensión de Baitline avisa,
   es lo esperado: nunca pulses "Abrir de todos modos".
5. Si un vídeo ya no está o no lo denuncias, no pasa nada: apunta su número.
6. **Al acabar la tanda**, registra la fecha (y los que no denunciaste, si hay):
   \`node analysis/reports.ts record A --date ${plan.batches.A.scheduledFor}\` (o \`--skip A3,A7\` al final).

**La tanda B no se toca hasta su día:** hasta entonces es el grupo de comparación.

## Tanda A · denunciar el ${fechaLarga(plan.batches.A.scheduledFor)}${recorded('A')}

${table('A')}

## Tanda B · denunciar el ${fechaLarga(plan.batches.B.scheduledFor)}${recorded('B')}

${table('B')}

## Comprobaciones (1 unidad de cuota cada una)

\`node --env-file-if-exists=.env analysis/reports.ts check\`, mejor cada día; como mínimo estos días:

- ${fechaLarga(plan.batches.A.scheduledFor)}: antes de denunciar la tanda A.
- ${fechaLarga(addDays(plan.batches.A.scheduledFor, 7))}: antes de denunciar la tanda B (7 días de la A).
- ${fechaLarga(addDays(plan.batches.A.scheduledFor, 14))}: 14 días de la A y 7 de la B.
- ${fechaLarga(addDays(plan.batches.B.scheduledFor, 14))}: 14 días de la B (fin).

Cada \`check\` y cada \`record\` reescriben solo \`data/public/reports.json\` (recuentos); revisa el cambio y haz commit.
\`claims.json\` lo reconstruye el censo automático a partir de \`reports.json\`: no hace falta tocarlo. Cuando termine
(tras la última comprobación), publica el documento comprometido (\`commitment.document\` del plan: claves y tandas, sin
ids) para que cualquiera compruebe la huella, y borra \`data/raw/reports/\` y esta lista en un plazo de 30 días
(condiciones de la API de YouTube).
`;
}

function fechaLarga(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
