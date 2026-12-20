// Lure of the week (analysis/week-lib.ts): keyword maps on title shapes seen on 20 Dec 2026, the category line that
// replaces the title, views as a band, the publication period and its traceability rule, the redaction of titles (still
// used by the site's specimens), and the pick rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OTHER_SITE } from '../census/lib.ts';
import {
  CATEGORY_HEADS,
  GENERIC_WORDS,
  TITLE_WORDS,
  TRACE_MIN,
  buildWeek,
  categoryLine,
  gamesIn,
  isCategoryLine,
  periodOf,
  pickLure,
  promisesIn,
  redactTitle,
  traceableCard,
  viewsBand,
  writeWeek,
  type RunInput,
  type ViewsBand,
  type WeekInput,
} from '../analysis/week-lib.ts';

test('game and promise from title shapes of real lures', () => {
  const cases: [string, string | null, string | null][] = [
    ['Roblox Executor — The FREE BEST Script Executor That Works in 2026!', 'Roblox', 'executor'],
    ['Working Nova Executor 2026 / ScriptHub + Keyless + Free / PC', 'Roblox', 'executor'],
    ['[Updated] Roblox Zap Script / Script Zap | Zap Hub - Keyless', 'Roblox', 'script hub'],
    ['HOW TO GET FREE ROBUX 2026! (New Generator)', 'Roblox', 'Robux generator'],
    ['Fortnite Hack | Legit Fortnite Cheats [Aimbot] | Fortnite Hack [Free Download]', 'Fortnite', 'aimbot'],
    ['Best Free Fornite Cheat in Unreal Lobbies', 'Fortnite', 'cheat'],
    ['Valorant ESP Hack | Free Valorant Cheat & ESP Download', 'Valorant', 'ESP / wallhack'],
    ['Valorant Hack 2026 (New) - Triggerbot, Colorbot & Menu, Undetected', 'Valorant', 'aimbot'],
    ['CS2 Cheat Download - FREE Counter Strike 2 Cheats, INSANE & Undetected 2026', 'CS2', 'cheat'],
    ['UNDETECTED GTA 5 Mod Menu PC / Free Kiddions Cheat, Money Hack & Online Mods', 'GTA', 'mod menu'],
    ['Minecraft Hacked Client / Minecraft Hack PC / Minecraft Java Hacks', 'Minecraft', 'hack client'],
    ['I Tested The Most Undetected FREE DonutSMP Cheats in 2026', 'Minecraft', 'cheat'],
    ['How to Get 7 FREE SKINS in Fortnite!', 'Fortnite', 'free skins'],
    ['My cat sleeping', null, null],
  ];
  for (const [title, game, promise] of cases) {
    assert.equal(gamesIn(title)[0] ?? null, game, title);
    assert.equal(promisesIn(title)[0] ?? null, promise, title);
  }
  assert.deepEqual(gamesIn('Fortnite & Valorant aimbot'), ['Fortnite', 'Valorant']);
  assert.deepEqual(gamesIn('Delta Force cheat'), ['Delta Force']);
});

// --- redaction ------------------------------------------------------------------------------------------------------

test('a redacted title keeps the shape of the bait and none of its searchable words', () => {
  const cases: [string, string][] = [
    ['Roblox Executor — The FREE BEST Script Executor That Works in 2026!', 'Roblox Executor — The FREE BEST … 2026!'],
    ['Working Nova Executor 2026 / ScriptHub + Keyless + Free / PC', 'Working … Executor 2026 / ScriptHub + Keyless + Free / …'],
    ['Solara Executor V3.1 | krnl[.]gg', '… Executor … | …'],
    ['Get it at hxxps://bait[.]site/x (works 2026)', 'Get it at … (works 2026)'],
    ['🔥 FREE ROBUX GENERATOR 2026 🔥 NO HUMAN VERIFICATION', '🔥 FREE ROBUX GENERATOR 2026 🔥 NO …'],
    ['[Updated] Roblox Zap Script / Script Zap | Zap Hub - Keyless', '[Updated] Roblox … Script / … | … Hub - Keyless'],
    ['Скрипт Roblox 2026 ft.Broke', '… Roblox 2026 …'],
    ['Best Free Fornite Cheat (ft.Broke CHEATS)', 'Best Free Fornite Cheat (… CHEATS)'],
    ['My cat sleeping', 'My …'],
    ['Meine Katze schläft', '…'],
  ];
  for (const [title, redacted] of cases) assert.equal(redactTitle(title), redacted, title);
});

test('the redaction keeps only generic words and years, at most five words, each once, and is stable', () => {
  const titles = [
    'Roblox Executor — The FREE BEST Script Executor That Works in 2026!',
    'Xeno Executor | Best Free Roblox Executor PC (No Key) 2026 | xeno-exec.click',
    'Fortnite Hack | Legit Fortnite Cheats [Aimbot] | Fortnite Hack [Free Download]',
    'UNDETECTED GTA 5 Mod Menu PC / Free Kiddions Cheat, Money Hack & Online Mods v3.1.2',
    'free robux 2025 2026 working working working',
    'evil\u202Etxt.exe Roblox',
  ];
  for (const t of titles) {
    const r = redactTitle(t);
    const words = r.match(/[\p{L}\p{N}]+(?:[-'’_.][\p{L}\p{N}]+)*/gu) ?? [];
    const kept = words.filter((w) => !/^(?:19|20)\d{2}$/.test(w));
    for (const w of kept) assert.ok(GENERIC_WORDS.has(w.toLowerCase()), `${t} → ${r} keeps "${w}"`);
    assert.ok(kept.length <= TITLE_WORDS, `${t} → ${r} keeps ${kept.length} words`);
    assert.equal(new Set(words.map((w) => w.toLowerCase())).size, words.length, `${t} → ${r} repeats a word`);
    assert.equal(redactTitle(r), r, `redacting ${r} again changes it`);
    assert.doesNotMatch(r, /[\p{Cc}\p{Cf}]/u);
  }
});

// --- the pick -------------------------------------------------------------------------------------------------------

const T0 = Date.parse('2026-12-27T06:17:00Z');
const day = (d: number) => new Date(T0 - d * 864e5).toISOString();
const lure = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: `Fortnite Hack Aimbot ${id}`,
  group: 'census',
  verdict: 'lure',
  views: 10,
  channelKey: `ch-${id}`,
  published: day(5),
  signals: ['archive_password', 'file_host'],
  destinations: [{ host: 'mediafire[.]com', key: `k-${id}` }],
  ...over,
});
const tracked = (firstSeenDaysAgo: number, views: number, over: Record<string, unknown> = {}) => ({
  firstSeen: day(firstSeenDaysAgo),
  lastAlive: day(0),
  removedAt: null as string | null,
  views,
  signals: ['archive_password', 'file_host'],
  signalSet: 'v2.1',
  ...over,
});

test('the pick is the most viewed lure first seen this week and published in the last 14 days, with its shared link', () => {
  const runs: RunInput[] = [
    { run: '2026-12-15T0617', generatedAt: day(12), videos: [lure('old')] },
    {
      run: '2026-12-27T0617',
      generatedAt: day(0),
      videos: [
        lure('fxNewLure01', {
          title: 'Roblox Executor free | krnl[.]gg',
          channelKey: 'A',
          views: 16_008,
          published: '2026-12-22T17:33:06Z',
          destinations: [{ host: 'mediafire[.]com', key: 'k-new' }, { host: 'cheat-vendor[.]example', key: 'k-shop' }],
        }),
        lure('mate', { channelKey: 'B', destinations: [{ host: 'mediafire[.]com', key: 'k-new' }] }),
        lure('small'),
        lure('ctl', { group: 'control' }),
      ],
    },
  ];
  const input: WeekInput = {
    tracker: {
      updatedAt: day(0),
      videos: { old: tracked(12, 9_999), fxNewLure01: tracked(2, 16_008, { removedAt: day(0) }), small: tracked(1, 50), mate: tracked(2, 1) },
    },
    runs,
    traceMin: 1,
  };
  assert.equal(pickLure(input).id, 'fxNewLure01');
  const week = buildWeek(input);
  assert.equal(week.basis, 'new');
  assert.equal(week.fallback, false);
  assert.equal(week.fallbackReason, null);
  assert.equal(week.candidates, 3);
  const l = week.lure!;
  // A category line from fixed lists, views as a band, the week of publication (Monday to Sunday), generic hosts by
  // name and a vendor's site as "other site".
  assert.equal(l.redactedTitle, 'Roblox executor · free · 2026');
  assert.equal(l.viewsBand, 'tens of thousands');
  assert.deepEqual(l.publishedIn, { unit: 'week', from: '2026-12-21', to: '2026-12-27' });
  assert.equal(l.firstSeen, day(2).slice(0, 10));
  assert.deepEqual(week.traceability, { rule: week.traceability!.rule, minimum: 1, matchingCensusVideos: 1, met: true });
  assert.deepEqual(Object.keys(week.rounding), ['lure.redactedTitle', 'lure.viewsBand', 'lure.publishedIn', 'lure.firstSeen']);
  assert.equal(week.firstWeek, false);
  assert.equal(l.stillUp, false);
  assert.equal(l.game, 'Roblox');
  assert.equal(l.promise, 'executor');
  assert.deepEqual(l.signalLabels, ['Gives a password for a locked archive', 'Download is a file on a sharing site']);
  assert.deepEqual(l.downloadLink, { present: true, hosts: ['mediafire[.]com', OTHER_SITE], sharedWithOtherChannels: true, otherChannels: 1 });
  // Never the title or a word of it in its order, the id or a hash of it, views, the day, a description, a link or a vendor.
  for (const k of ['title', 'id', 'idHash', 'views', 'published', 'games', 'promises']) assert.ok(!(k in l), k);
  assert.doesNotMatch(JSON.stringify(week), /https?:\/\/|"description"|krnl|Executor free|fxNewLure01|cheat-vendor|16008|16000|2026-12-22|17:33/);
});

test('a video counts as new from its first appearance in any run, not from the run that first flagged it', () => {
  const runs: RunInput[] = [
    // Seen 12 days ago as merely suspicious (or under an older rule), flagged only now.
    { run: '2026-12-15T0617', generatedAt: day(12), videos: [lure('late', { verdict: 'suspicious' })] },
    { run: '2026-12-27T0617', generatedAt: day(0), videos: [lure('late', { views: 9_000 }), lure('fresh', { views: 40 })] },
  ];
  const input: WeekInput = { tracker: { updatedAt: day(0), videos: { late: tracked(0, 9_000), fresh: tracked(1, 40) } }, runs };
  assert.equal(pickLure(input).id, 'fresh');
  assert.equal(buildWeek(input).firstSeenThisWeek, 1);
});

test('on the first week a six-week-old video is not "new this week": a recently published lure is preferred, and the fallback says so', () => {
  // The census started this week, so everything is first seen this week; only "fresh" was published recently.
  const runs: RunInput[] = [
    { run: '2026-12-27T0617', generatedAt: day(0), videos: [lure('ancient', { views: 100_000, published: day(42) }), lure('fresh', { views: 30, published: day(3) })] },
  ];
  const input: WeekInput = { tracker: { updatedAt: day(0), videos: { ancient: tracked(0, 100_000), fresh: tracked(0, 30) } }, runs };
  // The tracker began this week: the first rule only means "published recently", and basis says so.
  assert.deepEqual(pickLure(input), { id: 'fresh', basis: 'firstWeek', fallbackReason: null });
  const week = buildWeek(input);
  assert.equal(week.firstWeek, true);
  assert.equal(week.trackingSince, day(0));
  assert.equal(week.fallback, false);
  assert.equal(week.firstSeenThisWeek, 2);
  assert.equal(week.candidates, 1);
  // A tracker that began weeks ago gives the plain "new".
  assert.equal(pickLure({ ...input, tracker: { ...input.tracker, startedAt: day(40) } }).basis, 'new');

  // Nothing recent at all: the most viewed lure of the last census, and the reason is written down.
  const oldInput: WeekInput = { tracker: { updatedAt: day(0), videos: { ancient: tracked(0, 100_000) } }, runs: [{ ...runs[0], videos: [runs[0].videos[0]] }] };
  const old = buildWeek(oldInput);
  assert.equal(old.basis, 'top');
  assert.equal(old.fallback, true);
  assert.match(old.fallbackReason!, /No lure of the last census was published in the last 14 days.*published 2026-11-15/);
  assert.equal(pickLure(oldInput).id, 'ancient');
});

test('a recent lure seen before this week is the first fallback', () => {
  const runs: RunInput[] = [
    { run: '2026-12-17T0617', generatedAt: day(10), videos: [lure('a', { published: day(12) })] },
    { run: '2026-12-27T0617', generatedAt: day(0), videos: [lure('a', { published: day(12), views: 80 }), lure('b', { views: 900, published: day(30) }), lure('c', { group: 'control', views: 9_999 })] },
  ];
  const input: WeekInput = { tracker: { updatedAt: day(0), videos: { a: tracked(10, 80), b: tracked(10, 900) } }, runs };
  const week = buildWeek(input);
  assert.equal(week.basis, 'recent');
  assert.equal(week.fallback, true);
  assert.match(week.fallbackReason!, /first seen in the 7 days/);
  assert.equal(pickLure(input).id, 'a');
  assert.equal(week.lure!.downloadLink.sharedWithOtherChannels, false);
});

test('a lure closed as cleaned is not the lure of the week', () => {
  const runs: RunInput[] = [{ run: '2026-12-27T0617', generatedAt: day(0), videos: [lure('a', { views: 900 }), lure('b', { views: 5 })] }];
  assert.equal(pickLure({ tracker: { updatedAt: day(0), videos: { a: tracked(1, 900, { cleanedAt: day(0) }), b: tracked(1, 5) } }, runs }).id, 'b');
});

test('no lures at all gives an empty week, and the file is written from the data and private run folders', () => {
  assert.equal(buildWeek({ tracker: { videos: {} }, runs: [] }).lure, null);
  const dir = mkdtempSync(join(tmpdir(), 'baitline-week-'));
  try {
    const runsDir = join(dir, 'runs-private');
    mkdirSync(runsDir);
    writeFileSync(join(runsDir, '2026-12-27T0617.json'), JSON.stringify({ generatedAt: day(0), videos: [lure('a')] }));
    writeFileSync(join(runsDir, 'tracker.json'), JSON.stringify({ updatedAt: day(0), videos: { a: tracked(1, 10) } }));
    const week = writeWeek({ dir, runsDir });
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'week.json'), 'utf8')), JSON.parse(JSON.stringify(week)));
    assert.equal(week.generatedAt, day(0), 'the week is anchored to the last census, not to the clock');

    // With no run file on disk, a recent week.json in the current form is kept rather than emptied...
    assert.deepEqual(writeWeek({ dir, runsDir: join(dir, 'missing'), now: T0 + 864e5 }), JSON.parse(JSON.stringify(week)));
    // ...but not one older than 30 days...
    assert.equal(writeWeek({ dir, runsDir: join(dir, 'missing'), now: T0 + 31 * 864e5 }).lure, null);
    // ...nor one in an older form (with a hash of the video id, or with views and a day of publication).
    writeFileSync(join(dir, 'week.json'), JSON.stringify({ ...week, lure: { ...week.lure, idHash: '0123456789abcdef' } }));
    assert.equal(writeWeek({ dir, runsDir: join(dir, 'missing'), now: T0 + 864e5 }).lure, null);
    writeFileSync(join(dir, 'week.json'), JSON.stringify({ ...week, lure: { ...week.lure, views: 52000, published: '2026-12-09' } }));
    assert.equal(writeWeek({ dir, runsDir: join(dir, 'missing'), now: T0 + 864e5 }).lure, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Spanish lure titles keep their generic words', () => {
  assert.equal(redactTitle('EXECUTOR ROBLOX GRATIS 2026 | Sin Key y Sin Baneo (Nuevo Método) | Xeno'), 'EXECUTOR ROBLOX GRATIS 2026 | Sin Key … (…) | …');
  assert.equal(redactTitle('Cómo tener ROBUX GRATIS en 2026 🔥 Generador Real de Pablito'), 'Cómo tener ROBUX GRATIS en 2026 🔥 …');
  assert.equal(redactTitle('Mod Menú GTA 5 gratis para PC - Dinero ilimitado'), 'Mod Menú GTA … gratis para … - …');
  for (const w of ['gratis', 'descargar', 'ejecutor', 'menú', 'pavos', 'sin', 'para']) assert.ok(GENERIC_WORDS.has(w), w);
});

// --- the card --------------------------------------------------------------------------------------------------------

test('the category line keeps no word of the title in its order: the game, the promise, "free" and the year', () => {
  const cases: [string, string | null, string][] = [
    ['Roblox Executor — The FREE BEST Script Executor That Works in 2026!', '2026-12-09T17:33:06Z', 'Roblox executor · free · 2026'],
    ['Xeno Executor | Best Roblox Executor PC (No Key) | xeno-exec[.]click', '2026-11-30T01:00:00Z', 'Roblox executor · 2026'],
    ['EXECUTOR ROBLOX GRATIS 2026 | Sin Key y Sin Baneo (Nuevo Método) | Xeno', '2026-12-01T00:00:00Z', 'Roblox executor · free · 2026'],
    ['How to Get 7 FREE SKINS in Fortnite!', '2025-12-31T23:59:59Z', 'Fortnite free skins · 2025'],
    ['UNDETECTED GTA 5 Mod Menu PC / Free Kiddions Cheat, Money Hack & Online Mods', null, 'GTA mod menu · free'],
    ['Best Free Fornite Cheat in Unreal Lobbies', '2026-12-10T00:00:00Z', 'Fortnite cheat · free · 2026'],
    ['Valorant gameplay montage', '2026-12-10T00:00:00Z', 'Valorant cheat · 2026'],
    ['My cat sleeping', '2026-12-10T00:00:00Z', 'Cheat video · 2026'],
  ];
  for (const [title, published, line] of cases) {
    assert.equal(categoryLine(title, published), line, title);
    assert.ok(isCategoryLine(line), line);
  }
  // Only lines it can write pass the check: a redacted title, a vendor or an extra word does not.
  for (const bad of ['Roblox Executor — The FREE BEST … 2026!', 'Roblox executor · xeno · 2026', 'Roblox executor · free · free · 2026', 'Xeno executor · 2026', '']) {
    assert.equal(isCategoryLine(bad), false, bad);
  }
  assert.ok(CATEGORY_HEADS.has('Roblox Robux generator') && CATEGORY_HEADS.has('Cheat video') && CATEGORY_HEADS.has('ESP / wallhack'));
});

test('views as a band and the publication period: a week from Monday to Sunday, a month, a year, all in UTC', () => {
  assert.deepEqual([0, 999, 1_000, 9_999, 10_000, 52_000, 99_999, 100_000, 2_500_000].map(viewsBand), [
    'under a thousand',
    'under a thousand',
    'thousands',
    'thousands',
    'tens of thousands',
    'tens of thousands',
    'tens of thousands',
    'hundreds of thousands',
    'millions',
  ]);
  assert.deepEqual(periodOf('2026-12-09T17:33:06Z', 'week'), { unit: 'week', from: '2026-12-07', to: '2026-12-13' });
  assert.deepEqual(periodOf('2026-12-13T23:59:59Z', 'week'), { unit: 'week', from: '2026-12-07', to: '2026-12-13' }, 'Sunday ends the week');
  assert.deepEqual(periodOf('2026-12-14T00:00:00Z', 'week'), { unit: 'week', from: '2026-12-14', to: '2026-12-20' });
  assert.deepEqual(periodOf('2026-12-31T12:00:00Z', 'week'), { unit: 'week', from: '2026-12-28', to: '2027-01-03' });
  assert.deepEqual(periodOf('2026-02-10T00:00:00Z', 'month'), { unit: 'month', from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(periodOf('2026-12-09T00:00:00Z', 'year'), { unit: 'year', from: '2026-01-01', to: '2026-12-31' });
  assert.equal(periodOf(null, 'week'), null);
});

test('traceability: the finest period, then without the views band, that at least TRACE_MIN census videos share', () => {
  const card = (head: string, published: string, band: ViewsBand = 'tens of thousands', free = true) => ({ head, free, band, published });
  const me = card('Roblox executor', '2026-12-09T00:00:00Z');
  // Two that share the week; twelve that share the month; the same head with other views or no "free" never count.
  const others = [
    me,
    card('Roblox executor', '2026-12-08T00:00:00Z'),
    ...Array.from({ length: 10 }, (_, i) => card('Roblox executor', `2026-12-${String(15 + i).padStart(2, '0')}T00:00:00Z`)),
    card('Roblox executor', '2026-12-09T00:00:00Z', 'thousands'),
    card('Roblox executor', '2026-12-09T00:00:00Z', 'tens of thousands', false),
    card('Fortnite cheat', '2026-12-09T00:00:00Z'),
  ];
  assert.equal(TRACE_MIN, 10);
  assert.deepEqual(traceableCard(me, others), { unit: 'month', band: true, matching: 12, met: true });
  assert.deepEqual(traceableCard(me, others, 2), { unit: 'week', band: true, matching: 2, met: true });
  // Too few even for the year with a band (12): the band goes (13), and the count says whether the rule was met.
  assert.deepEqual(traceableCard(me, others, 13), { unit: 'year', band: false, matching: 13, met: true });
  assert.deepEqual(traceableCard(me, others, 50), { unit: 'year', band: false, matching: 13, met: false });
});

test('the week card is coarsened until enough census videos share it, and says how many do', () => {
  // Fifteen Roblox executor lures with tens of thousands of views: one per day from 1 to 15 Dec.
  const videos = Array.from({ length: 15 }, (_, i) =>
    lure(`fxTrace${String(i).padStart(4, '0')}`, { title: 'FREE Roblox Executor 2026', views: 20_000 + i, published: `2026-12-${String(i + 1).padStart(2, '0')}T12:00:00Z` }),
  );
  const tracker = { startedAt: day(30), updatedAt: day(0), videos: Object.fromEntries(videos.map((v) => [v.id, tracked(1, v.views)])) };
  // The pick is the most viewed of those published in the 14 days before the census (13 to 15 Dec): the one of 15 Dec.
  const week = buildWeek({ tracker, runs: [{ run: '2026-12-27T0617', generatedAt: day(0), videos }] });
  const l = week.lure!;
  assert.equal(l.redactedTitle, 'Roblox executor · free · 2026');
  assert.equal(l.viewsBand, 'tens of thousands');
  assert.deepEqual(l.publishedIn, { unit: 'month', from: '2026-12-01', to: '2026-12-31' }, 'its week (14 to 20 Dec) holds only 2 of them: the month');
  assert.deepEqual([week.traceability!.matchingCensusVideos, week.traceability!.met], [15, true]);
});
