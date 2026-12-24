// What was found wrong in a published run (analysis/corrections.ts): it stays beside the run's line for good, its numbers can
// no longer be quoted by the README or the website, and it points at no video. And a video that a newer signal set no longer
// flags leaves the numbers about the lures the census follows.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CORRECTIONS, corrected, correctionOf } from '../analysis/corrections.ts';
import { updateHistory } from '../analysis/history-lib.ts';
import { buildSurvival } from '../analysis/survival.ts';
import { compactTracker, normalizeTracker, unflaggedByRules } from '../census/lib.ts';
import { madeUpCensus } from './helpers/made-up-census.ts';

const ROOT = join(import.meta.dirname, '..');
const json = (...path: string[]) => JSON.parse(readFileSync(join(...path), 'utf8'));
const readme: any = await import('../dev/readme-census.mjs');
const made = await madeUpCensus();
after(() => rmSync(made.root, { recursive: true, force: true }));
const claims = json(made.root, 'data', 'public', 'claims.json');
const FIX = CORRECTIONS[0];

test('a correction says how many of how many, and nothing that leads to a video', () => {
  for (const c of CORRECTIONS) {
    assert.match(c.run, /^\d{4}-\d{2}-\d{2}T\d{4}$/);
    assert.ok(c.wrong > 0 && (c.readAgain === null || c.wrong <= c.readAgain), c.run);
    // "At least" when how many were read again is not known, and then no share can be made of it.
    assert.equal(/^At least /.test(c.text), c.readAgain === null, c.run);
    assert.equal(correctionOf(c.run), c);
    // No view count, no quoted title, no link: a number of five figures or more would be somebody's views.
    assert.doesNotMatch(c.text, /\d{5,}|\d[.,]\d{3}|https?:|youtu|"[^"]*\?"/i, c.run);
  }
  assert.equal(correctionOf('2026-12-20T1147'), null);
  assert.equal(correctionOf(undefined), null);
});

test('claims.json: the numbers a correction takes back are null, with why, and the counts stay', () => {
  const before = { ...claims.downloads, run: FIX.run };
  const section: any = corrected(before);
  for (const k of FIX.takesBack) if (before[k] != null) assert.deepEqual(section[k], { value: null, scope: `taken back on ${FIX.foundOn}: see correction` }, k);
  assert.equal(section.viewsOnLures.value, null);
  assert.deepEqual([section.lures, section.videosSeen, section.topics], [before.lures, before.videosSeen, before.topics]);
  assert.deepEqual([section.correction.wrong, section.correction.readAgain], [FIX.wrong, FIX.readAgain]);
  // Any other run passes as it is.
  assert.equal(corrected(claims.downloads), claims.downloads);
  assert.ok(!('correction' in claims.downloads) && !('correction' in claims.census));
  // The published file, while that run is its family's last one.
  const now = json(ROOT, 'data', 'public', 'claims.json').downloads;
  const own = correctionOf(now?.run);
  if (own) {
    assert.deepEqual([now.correction.wrong, now.correction.readAgain], [own.wrong, own.readAgain], 'run node analysis/claims.ts');
    for (const k of ['viewsOnLures', 'top7ShareOfViews', 'luresHoldingHalfOfViews', 'mostViewedTemplateShareOfViews'] as const) {
      if (now[k]) assert.equal(now[k].value === null, own.takesBack.includes(k), k);
    }
  } else if (now) assert.ok(!('correction' in now));
});

test('the videos flagged by mistake are out of the list the extension warns from', () => {
  for (const file of ['latest.json', 'latest-downloads.json']) {
    const latest = json(ROOT, 'data', 'public', file);
    const fix = correctionOf(latest.run);
    if (fix) assert.ok(latest.liveLureHashes.length <= latest.tracked - latest.trackedRemoved - latest.trackedCleaned - fix.wrong, `${file}: ${latest.liveLureHashes.length} listed`);
  }
});

test('the README and the home page give the correction in place of the views', async () => {
  const fixed = { ...claims, downloads: corrected({ ...claims.downloads, run: FIX.run }) };
  const { headline, section } = readme.censusText(fixed);
  assert.match(headline.replace(/\s+/g, ' '), /signal set v\d\.\d\)\. Of the 33 that could be read again, 2 were honest videos, flagged by mistake\.$/);
  const table = section.slice(section.indexOf('### Other fake downloads'));
  assert.match(table, /\| not given: see below \|/);
  assert.match(table.replace(/\s+/g, ' '), /own flags\..*\*\*A correction\.\*\* Of the 33 that could be read again, 2 were honest videos, flagged by mistake, and they held most of the views/);
  assert.ok(!table.includes('207,507'), 'the sum it takes back');
  assert.doesNotMatch(headline + section, /NaN|undefined|null/);
  const rows = table.split('\n').filter((l: string) => l.startsWith('|'));
  assert.ok(rows.every((r: string) => r.split('|').length === rows[0].split('|').length), 'a table GitHub can draw');
  // The same in the cheats family: no line of views at the top, rather than "0 views".
  assert.doesNotMatch(readme.censusText({ ...claims, census: { ...claims.census, viewsOnLures: { value: null, scope: 'x' } } }).headline, /\*\*0 views/);
  // The place it sends the reader to is there.
  const anchor = /docs\/DATA\.md#([\w-]+)/.exec(table)![1];
  const slugs = readFileSync(join(ROOT, 'docs', 'DATA.md'), 'utf8').split('\n').filter((l) => /^#+ /.test(l)).map((l) => l.replace(/^#+ /, '').trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-'));
  assert.ok(slugs.includes(anchor), anchor);

  const { T } = await import('../web/src/abismo/copy.js');
  const { repoFacts }: any = await import('../web/src/abismo/facts.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'baitline-corrected-'));
  try {
    writeFileSync(join(dir, 'claims.json'), JSON.stringify({ ...fixed, evaluation: json(ROOT, 'data', 'public', 'claims.json').evaluation }));
    writeFileSync(join(dir, 'week.json'), readFileSync(join(ROOT, 'data', 'public', 'week.json')));
    const facts = repoFacts({ data: dir });
    assert.deepEqual([facts.downloads.views, facts.downloads.half, facts.downloads.wrong], [null, null, { n: 2, of: 33 }]);
    assert.equal(facts.census.wrong, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  for (const l of ['en', 'es'] as const) assert.match((T.census.wrong as any)[l]('2', '33'), /\b33\b.*\b2\b/);
});

test('a mistake that moves no sum: the README and the home page say "at least one", and the views stay', async () => {
  const fix = CORRECTIONS.find((c) => c.readAgain === null)!;
  assert.deepEqual(fix.takesBack, []);
  const fixed = { ...claims, downloads: corrected({ ...claims.downloads, run: fix.run }) };
  assert.equal(fixed.downloads.viewsOnLures.value, claims.downloads.viewsOnLures.value);
  const { headline, section } = readme.censusText(fixed);
  assert.match(headline.replace(/\s+/g, ' '), /signal set v\d\.\d\)\. At least 1 of them is an honest video, flagged by mistake\.$/);
  const table = section.slice(section.indexOf('### Other fake downloads'));
  assert.match(table.replace(/\s+/g, ' '), /own flags, and nobody has checked yet how many are right\..*\*\*A correction\.\*\* At least 1 of them is an honest video, flagged by mistake\. The rules that made the mistake are fixed/);
  assert.match(table, /207,507/, 'the sum stays');
  assert.doesNotMatch(table, /not given: see below|held most of the views/);
  assert.doesNotMatch(headline + section, /NaN|undefined|null/);
  // The place each correction sends the reader to is there.
  const slugs = readFileSync(join(ROOT, 'docs', 'DATA.md'), 'utf8').split('\n').filter((l) => /^#+ /.test(l)).map((l) => l.replace(/^#+ /, '').trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-'));
  for (const c of CORRECTIONS) {
    const text = readme.censusText({ ...claims, downloads: corrected({ ...claims.downloads, run: c.run }) }).section;
    const anchor = /\*\*A correction\.\*\*[\s\S]*?docs\/DATA\.md#([\w-]+)/.exec(text)?.[1];
    assert.ok(anchor && slugs.includes(anchor), `${c.run}: ${anchor}`);
  }

  const { T } = await import('../web/src/abismo/copy.js');
  const { repoFacts }: any = await import('../web/src/abismo/facts.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'baitline-at-least-'));
  try {
    writeFileSync(join(dir, 'claims.json'), JSON.stringify({ ...fixed, evaluation: json(ROOT, 'data', 'public', 'claims.json').evaluation }));
    writeFileSync(join(dir, 'week.json'), readFileSync(join(ROOT, 'data', 'public', 'week.json')));
    const facts = repoFacts({ data: dir });
    assert.deepEqual([facts.downloads.views, facts.downloads.wrong], [claims.downloads.viewsOnLures.value, { n: 1, of: null }]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.match((T.census.atLeast as any).en(1), /^At least one of the flagged videos is honest/);
  assert.match((T.census.atLeast as any).es(1), /^Al menos uno de los marcados es un vídeo honrado/);
  assert.match((T.census.atLeast as any).es(2), /^Al menos 2 de los marcados son vídeos honrados/);
});

test('history.json keeps the line as it was and lists the correction beside it, for good', () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-corrections-'));
  try {
    mkdirSync(join(dir, 'public'));
    mkdirSync(join(dir, 'runs'));
    const line = { run: FIX.run, date: '2026-12-22T21:33:02.702Z', family: 'downloads', signalSet: 'v3.0', querySet: 'd1', videosSeen: 952, lures: 49, viewsOnLures: 1234567 };
    const other = { run: '2026-12-21T0928', date: '2026-12-21T09:28:27.147Z', signalSet: 'v2.5', querySet: 'q2', videosSeen: 9, lures: 1 };
    const file = join(dir, 'public', 'history.json');
    const run = (runs: object[]) => {
      writeFileSync(file, JSON.stringify({ runs }));
      updateHistory({ dir: join(dir, 'public'), runsDir: join(dir, 'runs'), now: Date.parse('2026-12-23T12:00:00Z') });
      return JSON.parse(readFileSync(file, 'utf8'));
    };
    const h = run([other, line]);
    assert.deepEqual([h.runs[1].lures, h.runs[1].viewsOnLures], [49, 1234567]);
    assert.deepEqual(h.corrections, [{ run: FIX.run, foundOn: FIX.foundOn, readAgain: FIX.readAgain, wrong: FIX.wrong, text: FIX.text }]);
    assert.match(h.note, /corrections says what was found wrong/);
    assert.ok(Object.keys(h).indexOf('corrections') < Object.keys(h).indexOf('runs'));
    const none = run([other]);
    assert.ok(!('corrections' in none));
    assert.doesNotMatch(none.note, /corrections/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const published = join(ROOT, 'data', 'public', 'history.json');
  if (existsSync(published)) {
    const h = json(published);
    for (const c of CORRECTIONS) if (h.runs.some((r: any) => r.run === c.run)) assert.equal(h.corrections?.find((x: any) => x.run === c.run)?.text, c.text, 'run node analysis/history.ts');
  }
});

test('a video that a newer signal set no longer flags leaves the numbers about the followed lures, and its views with it', () => {
  const at = (d: number) => new Date(Date.parse('2026-12-21T06:17:00.000Z') + d * 864e5).toISOString();
  const entry = (o: object) => ({ firstSeen: at(0), lastAlive: at(8), removedAt: null, published: at(-5), views: 1100, firstViews: 1000, signals: ['file_host'], signalSet: 'v3.0', ...o });
  const lures = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`fxLure${String(i).padStart(5, '0')}`, entry({})]));
  // Flagged by mistake by v3.0 and closed by v3.1, after a million views.
  const mistake = entry({ views: 1_500_000, firstViews: 500_000, cleanedAt: at(1), cleanedSet: 'v3.1' });
  // A channel that cleaned its description: closed by the set that flagged it, it was a lure and still counts.
  const cleaned = entry({ cleanedAt: at(2), cleanedSet: 'v3.0' });
  assert.deepEqual([mistake, cleaned, lures.fxLure00000].map((t: any) => unflaggedByRules(t)), [true, false, false]);
  const build = (videos: object) => buildSurvival({ startedAt: at(0), updatedAt: at(8), videos: videos as any }, new Map());
  const s = build({ ...lures, fxMistake01: mistake, fxCleaned01: cleaned });
  assert.deepEqual([s.tracked, s.cleaned, s.unflagged, s.afterFlagged.lures], [13, 1, 1, 13]);
  assert.deepEqual([s.viewsGainedAfterFlagged.value, s.viewsGainedAfterFlagged.lures], [1300, 13]);
  assert.deepEqual({ ...s, unflagged: 0 }, build({ ...lures, fxCleaned01: cleaned }));
  // 30 days after the flag its snapshot goes like any other, and its gain into no sum.
  const later = compactTracker(normalizeTracker({ fxMistake01: { ...mistake, lastAlive: at(30) }, fxLure00000: { ...lures.fxLure00000, lastAlive: at(30) } }), Date.parse(at(31)));
  assert.deepEqual(later.archived.cheats, { lures: 1, views: 100 });
  assert.ok(!('firstViews' in later.tracker.fxMistake01));
});
