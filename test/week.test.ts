// Lure of the week (analysis/week-lib.ts): keyword maps on title shapes seen on 20 Dec 2026, the redaction of titles,
// and the pick rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OTHER_SITE } from '../census/lib.ts';
import { GENERIC_WORDS, TITLE_WORDS, buildWeek, gamesIn, pickLure, promisesIn, redactTitle, writeWeek, type RunInput, type WeekInput } from '../analysis/week-lib.ts';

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
  };
  assert.equal(pickLure(input).id, 'fxNewLure01');
  const week = buildWeek(input);
  assert.equal(week.basis, 'new');
  assert.equal(week.fallback, false);
  assert.equal(week.fallbackReason, null);
  assert.equal(week.candidates, 3);
  const l = week.lure!;
  assert.equal(l.redactedTitle, 'Roblox Executor free | …');
  // Rounded views, the publication day only, generic hosts by name and a vendor's site as "other site".
  assert.equal(l.views, 16_000);
  assert.equal(l.published, '2026-12-22');
  assert.equal(l.firstSeen, day(2).slice(0, 10));
  assert.deepEqual(week.rounding, { 'lure.views': 'two significant figures', 'lure.published': 'day (UTC)', 'lure.firstSeen': 'day (UTC)' });
  assert.equal(l.stillUp, false);
  assert.equal(l.game, 'Roblox');
  assert.equal(l.promise, 'executor');
  assert.deepEqual(l.signalLabels, ['Gives a password for a locked archive', 'Download is a file on a sharing site']);
  assert.deepEqual(l.downloadLink, { present: true, hosts: ['mediafire[.]com', OTHER_SITE], sharedWithOtherChannels: true, otherChannels: 1 });
  // Never the exact title, the id or a hash of it, a description, a link or a vendor.
  assert.ok(!('title' in l) && !('id' in l) && !('idHash' in l));
  assert.doesNotMatch(JSON.stringify(week), /https?:\/\/|"description"|krnl|fxNewLure01|cheat-vendor|16008|17:33/);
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
  assert.deepEqual(pickLure(input), { id: 'fresh', basis: 'new', fallbackReason: null });
  const week = buildWeek(input);
  assert.equal(week.firstSeenThisWeek, 2);
  assert.equal(week.candidates, 1);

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
    // ...nor one in an older form (with a hash of the video id).
    writeFileSync(join(dir, 'week.json'), JSON.stringify({ ...week, lure: { ...week.lure, idHash: '0123456789abcdef' } }));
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
