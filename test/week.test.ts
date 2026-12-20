// Lure of the week (analysis/week-lib.ts): keyword maps on title shapes seen on 20 Dec 2026, and the pick rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildWeek, gamesIn, promisesIn, writeWeek, type RunInput } from '../analysis/week-lib.ts';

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

const T0 = Date.parse('2026-12-27T06:17:00Z');
const day = (d: number) => new Date(T0 - d * 864e5).toISOString();
const lure = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: `Fortnite Hack Aimbot ${id}`,
  group: 'census',
  verdict: 'lure',
  views: 10,
  channelId: `ch-${id}`,
  published: day(20),
  signals: ['archive_password', 'file_host'],
  destinations: [{ host: 'mediafire[.]com', key: `k-${id}` }],
  ...over,
});
const tracked = (firstSeenDaysAgo: number, views: number, removed = false) => ({
  firstSeen: day(firstSeenDaysAgo),
  lastAlive: day(0),
  removedAt: removed ? day(0) : null,
  views,
  channelId: 'x',
  signals: ['archive_password', 'file_host'],
});

test('the pick is the most viewed census lure first seen in the last 7 days, with its shared link', () => {
  const runs: RunInput[] = [
    { run: '2026-12-15T0617', generatedAt: day(12), videos: [lure('old'), lure('mate', { channelId: 'ch-mate', destinations: [{ host: 'mediafire[.]com', key: 'k-new' }] })] },
    { run: '2026-12-27T0617', generatedAt: day(0), videos: [lure('new', { title: 'Roblox Executor free | krnl[.]gg' }), lure('small'), lure('ctl', { group: 'control' })] },
  ];
  const week = buildWeek({
    tracker: { updatedAt: day(0), videos: { old: tracked(12, 9_999), new: tracked(2, 500, true), small: tracked(1, 50), mate: tracked(12, 1) } },
    runs,
  });
  assert.equal(week.fallback, false);
  assert.equal(week.candidates, 2);
  const l = week.lure!;
  assert.equal(l.id, 'new');
  assert.equal(l.title, 'Roblox Executor free | krnl[.]gg');
  assert.equal(l.views, 500);
  assert.equal(l.stillUp, false);
  assert.equal(l.game, 'Roblox');
  assert.equal(l.promise, 'executor');
  assert.deepEqual(l.signalLabels, ['Gives a password for a locked archive', 'Download is a file on a sharing site']);
  assert.deepEqual(l.downloadLink, { present: true, hosts: ['mediafire[.]com'], sharedWithOtherChannels: true, otherChannels: 1 });
  assert.doesNotMatch(JSON.stringify(week), /https?:\/\/|"description"/);
});

test('with no lure first seen this week, the most viewed lure of the last census is shown', () => {
  const runs: RunInput[] = [
    { run: '2026-12-27T0617', generatedAt: day(0), videos: [lure('a', { views: 5 }), lure('b', { views: 80 }), lure('c', { views: 900, group: 'control' })] },
  ];
  const week = buildWeek({ tracker: { updatedAt: day(0), videos: { a: tracked(30, 5), b: tracked(30, 80) } }, runs });
  assert.equal(week.fallback, true);
  assert.equal(week.candidates, 0);
  assert.equal(week.lure!.id, 'b');
  assert.equal(week.lure!.downloadLink.sharedWithOtherChannels, false);
});

test('no lures at all gives an empty week, and the file is written from a data folder', () => {
  assert.equal(buildWeek({ tracker: { videos: {} }, runs: [] }).lure, null);
  const dir = mkdtempSync(join(tmpdir(), 'baitline-week-'));
  try {
    mkdirSync(join(dir, 'runs'));
    writeFileSync(join(dir, 'runs', '2026-12-27T0617.json'), JSON.stringify({ generatedAt: day(0), videos: [lure('a')] }));
    writeFileSync(join(dir, 'tracker.json'), JSON.stringify({ updatedAt: day(0), videos: { a: tracked(1, 10) } }));
    const week = writeWeek({ dir });
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'week.json'), 'utf8')), JSON.parse(JSON.stringify(week)));
    assert.equal(week.generatedAt, day(0), 'the week is anchored to the last census, not to the clock');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
