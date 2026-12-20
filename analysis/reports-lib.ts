// The report experiment (plan item C1): the author reports to YouTube, by hand, the 30 most-viewed lures the census is
// following, in two batches drawn at random a week apart (A on 23 Dec 2026, B on 30 Dec 2026). While A is reported and
// B is not yet, B is the comparison: how many reported lures YouTube removes in a week, against lures nobody reported
// yet. Everyone ends up reported; only the date changes.
//
// The list names videos by id, so it never enters the repository: the plan (ids, batches, checks) lives in the
// git-ignored data/raw/reports/plan.json on the author's machine, and the printable checklist with the links he needs
// lives outside the repository. analysis/reports.ts writes data/public/reports.json from it: counts per batch, never an
// id, a title, a channel or a link. Nothing here opens a link: the checks ask videos.list (part=status) for the ids.

import { trustedChunk } from '../census/lib.ts';

export type Batch = 'A' | 'B';
export const BATCHES: Batch[] = ['A', 'B'];
/** Lures in the experiment: the most-viewed ones the census follows. */
export const PLANNED = 30;
/** When each batch is to be reported (UTC days). */
export const SCHEDULE: Record<Batch, string> = { A: '2026-12-23', B: '2026-12-30' };
/** Days after a batch's report date at which its removals are counted. */
export const HORIZONS = [7, 14];

const DAY = 864e5;
const dayOf = (iso: string): string => iso.slice(0, 10);
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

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
  batch: Batch;
  /** Views when the plan was made (rounded to two significant figures): only to recognise it on the checklist. */
  views: number;
  /** null until its batch is recorded; then whether the author reported it. */
  reported: boolean | null;
  observations: Observation[];
}

export interface ReportPlan {
  createdAt: string;
  /** The census run and the tracker the 30 were picked from. */
  source: { run: string | null; trackerUpdatedAt: string | null };
  seed: number;
  /** Where the printable checklist is written (outside the repository). */
  checklist: string | null;
  batches: Record<Batch, { scheduledFor: string; reportedOn: string | null; recordedAt: string | null }>;
  checks: { at: string; asked: number; settled: number }[];
  items: PlanItem[];
}

/** A deterministic stream of numbers in [0, 1) from a 32-bit seed (mulberry32). */
function rng(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const twoFigures = (n: number): number => (Math.abs(n) < 100 ? Math.round(n) : Number(Math.round(n).toPrecision(2)));

/** The `n` most-viewed lures the census is still following: open in the tracker (not removed, not cleaned), by their
 *  views at the last census (the tracker's, or else the run's), ties by id so the pick depends on nothing else. */
export function pickLures(
  tracker: Record<string, { removedAt?: string | null; cleanedAt?: string; views?: number; lastAlive?: string }>,
  runViews: Map<string, number>,
  n = PLANNED,
): { id: string; views: number; lastAlive: string | null }[] {
  return Object.entries(tracker)
    .filter(([, t]) => !t.removedAt && !t.cleanedAt)
    .map(([id, t]) => ({ id, views: typeof t.views === 'number' ? t.views : runViews.get(id), lastAlive: t.lastAlive ?? null }))
    .filter((x): x is { id: string; views: number; lastAlive: string | null } => typeof x.views === 'number')
    .sort((a, b) => b.views - a.views || a.id.localeCompare(b.id))
    .slice(0, n);
}

/** Pairs by views (1st with 2nd, 3rd with 4th...) and, for each pair, a seeded coin flip sends one to A and the other to
 *  B: random, and the two batches alike in views. With an odd number, the last one gets its own coin flip. */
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

/** A new plan: the pick, the batches, and one observation per lure (the census that last saw it public). */
export function makePlan(input: {
  tracker: { updatedAt?: string; videos: Record<string, any> };
  run: string | null;
  runViews: Map<string, number>;
  seed: number;
  now: string;
  checklist: string | null;
  n?: number;
}): ReportPlan {
  const picked = pickLures(input.tracker.videos, input.runViews, input.n ?? PLANNED);
  const batch = assignBatches(picked, input.seed);
  const count: Record<Batch, number> = { A: 0, B: 0 };
  const items: PlanItem[] = picked.map((p) => {
    const b = batch.get(p.id)!;
    return {
      n: `${b}${++count[b]}`,
      id: p.id,
      batch: b,
      views: twoFigures(p.views),
      reported: null,
      observations: p.lastAlive ? [{ at: p.lastAlive, up: true, via: 'census' as const }] : [],
    };
  });
  return {
    createdAt: input.now,
    source: { run: input.run, trackerUpdatedAt: input.tracker.updatedAt ?? null },
    seed: input.seed,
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

const sorted = (item: PlanItem) => [...item.observations].sort((a, b) => a.at.localeCompare(b.at));
const latest = (item: PlanItem): Observation | null => sorted(item).at(-1) ?? null;

/** What became of one item between two UTC days: removed (a check found it gone, `from` < day ≤ `to`, or from `from`
 *  itself when `fromInclusive`), up (not removed, and seen public on or after `to`), or unknown. */
function outcome(item: PlanItem, from: string, to: string, fromInclusive: boolean): 'removed' | 'up' | 'unknown' {
  const obs = sorted(item);
  const inWindow = (o: Observation) => (fromInclusive ? dayOf(o.at) >= from : dayOf(o.at) > from) && dayOf(o.at) <= to;
  if (obs.some((o) => !o.up && o.via === 'check' && inWindow(o))) return 'removed';
  return obs.some((o) => o.up && dayOf(o.at) >= to) ? 'up' : 'unknown';
}

function tally(items: PlanItem[], from: string, to: string, fromInclusive: boolean) {
  const out = { of: items.length, removed: 0, up: 0, unknown: 0 };
  for (const i of items) out[outcome(i, from, to, fromInclusive)]++;
  return out;
}

/** A gone observation on or before `day` (a check before the report, or the census before the plan). */
const goneBy = (item: PlanItem, day: string) => item.observations.some((o) => !o.up && dayOf(o.at) <= day);

/** data/public/reports.json: counts per batch, the comparison window, and how it was done. Deterministic: horizons are
 *  filled once a check on or after them exists, never by the clock. */
export function reportSummary(plan: ReportPlan) {
  const checkDays = plan.checks.map((c) => dayOf(c.at)).sort();
  const lastCheck = checkDays.at(-1) ?? null;
  const reached = (day: string) => lastCheck !== null && lastCheck >= day;
  const batches = BATCHES.map((b) => {
    const items = plan.items.filter((i) => i.batch === b);
    const d = plan.batches[b].reportedOn;
    const reported = items.filter((i) => i.reported === true);
    const horizon = (h: number) => (d && reached(addDays(d, h)) ? tally(reported, d, addDays(d, h), true) : null);
    return {
      batch: b,
      planned: items.length,
      scheduledFor: plan.batches[b].scheduledFor,
      reportedOn: d,
      reported: reported.length,
      notReported: items.filter((i) => i.reported === false).length,
      goneBeforeReport: d ? items.filter((i) => i.reported === false && goneBy(i, d)).length : 0,
      within7Days: horizon(7),
      within14Days: horizon(14),
      stillUp: items.filter((i) => latest(i)?.up === true).length,
      lastSeenDown: items.filter((i) => latest(i)?.up === false).length,
    };
  });
  // The week after the first batch was reported, while the other one was not yet: the comparison.
  const order = BATCHES.filter((b) => plan.batches[b].reportedOn).sort((x, y) => plan.batches[x].reportedOn!.localeCompare(plan.batches[y].reportedOn!));
  let concurrentWindow = null;
  if (order.length) {
    const first = order[0];
    const second: Batch = first === 'A' ? 'B' : 'A';
    const from = plan.batches[first].reportedOn!;
    const secondOn = plan.batches[second].reportedOn;
    const to = secondOn && secondOn < addDays(from, 7) ? secondOn : addDays(from, 7);
    if (to > from && reached(to)) {
      const treated = plan.items.filter((i) => i.batch === first && i.reported === true);
      const waiting = plan.items.filter((i) => i.batch === second && !goneBy(i, from));
      concurrentWindow = {
        from,
        to,
        days: Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY),
        reported: { batch: first, ...tally(treated, from, to, true) },
        notYetReported: { batch: second, ...tally(waiting, from, to, false) },
      };
    }
  }
  const reportedTotal = batches.reduce((a, b) => a + b.reported, 0);
  const status = concurrentWindow
    ? `in the ${concurrentWindow.days} days after batch ${concurrentWindow.reported.batch} was reported, ${concurrentWindow.reported.removed} of its ${concurrentWindow.reported.of} reported lures were removed, against ${concurrentWindow.notYetReported.removed} of the ${concurrentWindow.notYetReported.of} lures of batch ${concurrentWindow.notYetReported.batch}, not reported yet${concurrentWindow.reported.unknown + concurrentWindow.notYetReported.unknown ? ` (${concurrentWindow.reported.unknown + concurrentWindow.notYetReported.unknown} not settled by a check)` : ''}`
    : reportedTotal
      ? `${reportedTotal} lures reported so far (${batches.filter((b) => b.reportedOn).map((b) => `batch ${b.batch} on ${b.reportedOn}`).join(', ')}); the first comparison needs a check 7 days after the first batch`
      : `planned on ${dayOf(plan.createdAt)}: batch A to be reported on ${plan.batches.A.scheduledFor} and batch B on ${plan.batches.B.scheduledFor}; nothing reported yet`;
  return {
    about:
      "The report experiment: the author reports lures to YouTube by hand in two batches drawn at random, a week apart, and counts how many YouTube removes. Written by analysis/reports.ts from a plan that stays on the author's machine; counts only, never a video, a title, a channel or a link.",
    plannedOn: dayOf(plan.createdAt),
    fromRun: plan.source.run,
    selection: `the ${plan.items.length} most-viewed lures the census was still following (flagged, public and still a lure) at run ${plan.source.run ?? 'unknown'}`,
    assignment:
      "ranked by views and paired (1st with 2nd, 3rd with 4th...); a seeded coin flip sent one of each pair to batch A and the other to batch B, so the batches are alike in views. The seed and the list stay on the author's machine",
    how: 'each lure reported once by hand on YouTube (Report → Spam or misleading → Scams or fraud); batch A first, batch B a week later, so that until then batch B is the comparison',
    outcome:
      'a video counts as removed at the first check that found it no longer public (a lookup of its status in the YouTube Data API: deleted by YouTube or by its uploader, made private or unlisted, or its channel removed), whoever removed it; days are UTC. within7Days and within14Days count the reported lures of a batch from its report day, null until a check on or after that day; unknown = no check settled it',
    batches,
    concurrentWindow,
    checks: plan.checks.length,
    lastCheck,
    status,
    scope:
      'counts only. 15 lures per batch is a small experiment: a difference between the batches is a signal, not proof that the reports caused the removals, and a removal may be YouTube acting on anyone\'s report, on its own review, or the uploader deleting the video',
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
  return `# Denuncias a YouTube · lista PRIVADA (Baitline, experimento C1)

> **Privado.** Esta lista tiene los enlaces de señuelos reales. No la copies dentro del repositorio, no la subas a
> ningún sitio y no la pegues en ningún chat. El repositorio solo publica recuentos (\`data/public/reports.json\`).

Generada: ${ctx.generatedAt.slice(0, 16).replace('T', ' ')} UTC · plan del ${dayOf(plan.createdAt)} · censo ${plan.source.run ?? '¿?'}
· ${plan.items.length} señuelos: los más vistos que el censo seguía activos · sorteados en parejas de visitas parecidas
· comprobaciones hechas: ${plan.checks.length}${plan.checks.length ? ` (última: ${plan.checks.at(-1)!.at.slice(0, 16).replace('T', ' ')} UTC)` : ''}

## Cómo se hace (cada tanda)

1. **Antes de denunciar**, en la carpeta \`baitline\`: \`node --env-file-if-exists=.env analysis/reports.ts check\`
   (mira cuáles siguen activos; gasta 1 unidad de cuota de YouTube). Esta lista se actualiza sola.
2. Abre cada enlace de la tanda. En el vídeo: **⋮ (Más) → Denunciar → "Spam o contenido engañoso" → "Estafas o
   fraude" → Siguiente → Denunciar**. Si pide detalles: "Ofrece trampas gratis que piden desactivar el antivirus;
   es un señuelo de malware".
3. **No abras nada de la descripción ni de los comentarios. No descargues nada.** Si la extensión de Baitline avisa,
   es lo esperado: nunca pulses "Abrir de todos modos".
4. Si un vídeo ya no está o no lo denuncias, no pasa nada: apunta su número.
5. **Al acabar la tanda**, registra la fecha (y los que no denunciaste, si hay):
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

Cada \`check\` y cada \`record\` reescriben \`data/public/reports.json\` (solo recuentos) y \`claims.json\`; revisa el
cambio y haz commit. Cuando termine (tras la última comprobación), borra \`data/raw/reports/\` y esta lista en un
plazo de 30 días (condiciones de la API de YouTube).
`;
}

function fechaLarga(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
