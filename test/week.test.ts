// Lure of the week (analysis/week-lib.ts): keyword maps on title shapes seen on 20 Dec 2026, the redaction of titles,
// and the pick rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lureHash } from '../census/lib.ts';
import { GENERIC_WORDS, TITLE_WORDS, buildWeek, gamesIn, promisesIn, redactTitle, writeWeek, type RunInput } from '../analysis/week-lib.ts';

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
    ['Roblox Executor — The FREE BEST Script Executor That Works in 2026!', 'Roblox Executor — The BEST FREE … 2026!'],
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
        lure('fxNewLure01', { title: 'Roblox Executor free | krnl[.]gg', channelKey: 'A' }),
        lure('mate', { channelKey: 'B', destinations: [{ host: 'mediafire[.]com', key: 'k-new' }] }),
        lure('small'),
        lure('ctl', { group: 'control' }),
      ],
    },
  ];
  const week = buildWeek({
    tracker: {
      updatedAt: day(0),
      videos: { old: tracked(12, 9_999), fxNewLure01: tracked(2, 500, { removedAt: day(0) }), small: tracked(1, 50), mate: tracked(2, 1) },
    },
    runs: runs.map((r) => ({ ...r, videos: r.videos.map((v) => (v.id === 'fxNewLure01' ? { ...v, destinations: [{ host: 'mediafire[.]com', key: 'k-new' }] } : v)) })),
  });
  assert.equal(week.basis, 'new');
  assert.equal(week.fallback, false);
  assert.equal(week.fallbackReason, null);
  assert.equal(week.candidates, 3);
  const l = week.lure!;
  assert.equal(l.idHash, lureHash('fxNewLure01'));
  assert.equal(l.redactedTitle, 'Roblox Executor free | …');
  assert.equal(l.views, 500);
  assert.equal(l.stillUp, false);
  assert.equal(l.game, 'Roblox');
  assert.equal(l.promise, 'executor');
  assert.deepEqual(l.signalLabels, ['Gives a password for a locked archive', 'Download is a file on a sharing site']);
  assert.deepEqual(l.downloadLink, { present: true, hosts: ['mediafire[.]com'], sharedWithOtherChannels: true, otherChannels: 1 });
  // Never the exact title, the id, a description or a link.
  assert.ok(!('title' in l) && !('id' in l));
  assert.doesNotMatch(JSON.stringify(week), /https?:\/\/|"description"|krnl|fxNewLure01/);
});

test('a video counts as new from its first appearance in any run, not from the run that first flagged it', () => {
  const runs: RunInput[] = [
    // Seen 12 days ago as merely suspicious (or under an older rule), flagged only now.
    { run: '2026-12-15T0617', generatedAt: day(12), videos: [lure('late', { verdict: 'suspicious' })] },
    { run: '2026-12-27T0617', generatedAt: day(0), videos: [lure('late', { views: 9_000 }), lure('fresh', { views: 40 })] },
  ];
  const week = buildWeek({ tracker: { updatedAt: day(0), videos: { late: tracked(0, 9_000), fresh: tracked(1, 40) } }, runs });
  assert.equal(week.lure!.idHash, lureHash('fresh'));
  assert.equal(week.firstSeenThisWeek, 1);
});

test('on the first week a six-week-old video is not "new this week": a recently published lure is preferred, and the fallback says so', () => {
  // The census started this week, so everything is first seen this week; only "fresh" was published recently.
  const runs: RunInput[] = [
    { run: '2026-12-27T0617', generatedAt: day(0), videos: [lure('ancient', { views: 100_000, published: day(42) }), lure('fresh', { views: 30, published: day(3) })] },
  ];
  const tracker = { updatedAt: day(0), videos: { ancient: tracked(0, 100_000), fresh: tracked(0, 30) } };
  const week = buildWeek({ tracker, runs });
  assert.equal(week.basis, 'new');
  assert.equal(week.lure!.idHash, lureHash('fresh'));
  assert.equal(week.firstSeenThisWeek, 2);
  assert.equal(week.candidates, 1);

  // Nothing recent at all: the most viewed lure of the last census, and the reason is written down.
  const old = buildWeek({ tracker: { updatedAt: day(0), videos: { ancient: tracked(0, 100_000) } }, runs: [{ ...runs[0], videos: [runs[0].videos[0]] }] });
  assert.equal(old.basis, 'top');
  assert.equal(old.fallback, true);
  assert.match(old.fallbackReason!, /No lure of the last census was published in the last 14 days.*published 2026-11-15/);
  assert.equal(old.lure!.idHash, lureHash('ancient'));
});

test('a recent lure seen before this week is the first fallback', () => {
  const runs: RunInput[] = [
    { run: '2026-12-17T0617', generatedAt: day(10), videos: [lure('a', { published: day(12) })] },
    { run: '2026-12-27T0617', generatedAt: day(0), videos: [lure('a', { published: day(12), views: 80 }), lure('b', { views: 900, published: day(30) }), lure('c', { group: 'control', views: 9_999 })] },
  ];
  const week = buildWeek({ tracker: { updatedAt: day(0), videos: { a: tracked(10, 80), b: tracked(10, 900) } }, runs });
  assert.equal(week.basis, 'recent');
  assert.equal(week.fallback, true);
  assert.match(week.fallbackReason!, /first seen in the 7 days/);
  assert.equal(week.lure!.idHash, lureHash('a'));
  assert.equal(week.lure!.downloadLink.sharedWithOtherChannels, false);
});

test('a lure closed as cleaned is not the lure of the week', () => {
  const runs: RunInput[] = [{ run: '2026-12-27T0617', generatedAt: day(0), videos: [lure('a', { views: 900 }), lure('b', { views: 5 })] }];
  const week = buildWeek({ tracker: { updatedAt: day(0), videos: { a: tracked(1, 900, { cleanedAt: day(0) }), b: tracked(1, 5) } }, runs });
  assert.equal(week.lure!.idHash, lureHash('b'));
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

    // With no run file on disk, a recent week.json is kept rather than emptied...
    const kept = writeWeek({ dir, runsDir: join(dir, 'missing'), now: T0 + 864e5 });
    assert.equal(kept.lure!.idHash, lureHash('a'));
    // ...but not one older than 30 days.
    assert.equal(writeWeek({ dir, runsDir: join(dir, 'missing'), now: T0 + 31 * 864e5 }).lure, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
