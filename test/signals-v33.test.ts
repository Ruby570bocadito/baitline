// Signal set v3.3 (24 Dec 2026): two small notes that v3.2 gave for nothing, found by reading those of one search for honest
// tutorials. The Marketplace Pass of Minecraft is no password, and "no ban" among the tags of a video that hands out nothing
// is no promise about a download. Every video here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SIGNALS, SIGNAL_SET, scoreVideo } from '../src/signals.ts';
import { FROZEN } from '../analysis/frozen/index.ts';
import { NO_RAW, rawExports } from './helpers/raw-exports.ts';

const signs = (title: string, description: string) => scoreVideo(title, description).signals;
const MAP = 'Mejor mapa de XP de Fortnite, temporada nueva';

test('v3.3 has the signals of v3.2', () => {
  assert.equal(SIGNAL_SET, 'v3.3');
  assert.deepEqual(SIGNALS.map((s) => s.id), FROZEN['v3.2'].SIGNALS.map((s) => s.id));
  assert.deepEqual(SIGNALS.filter((s) => s.since === 'v3.3').map((s) => s.id), ['archive_password', 'undetected_claim']);
});

test('a Marketplace Pass is no password of an archive, and a password still is', () => {
  const title = 'How mods work in Minecraft';
  for (const d of ['Marketplace Pass: https://example.com/fixture', 'Sources:\nMinecraft.net, Marketplace Pass: www.example.com/fixture', 'Market\u200Bplace Pass: https://example.com/fixture'])
    assert.deepEqual(signs(title, d), [], JSON.stringify(d));
  for (const d of ['Pass: 1234', 'Marketplace Pass: https://example.com/fixture\nPassword: 1234', 'Marketplace\nPass: 1234'])
    assert.deepEqual(signs(title, d), ['archive_password'], JSON.stringify(d));
});

test('"no ban" says nothing in a video that offers and hands out no download', () => {
  const tags = 'C\u00F3digo del mapa: 0000-0000-0000\nMi canal: https://www.youtube.com/@fixture\nmapa de xp sin baneo fortnite, glitch xp sin baneo';
  assert.deepEqual(FROZEN['v3.2'].scoreVideo(MAP, tags).signals, ['undetected_claim']);
  assert.deepEqual(signs(MAP, tags), []);
  assert.deepEqual(signs('Fastest XP map of the new season', 'Map code: 0000-0000-0000\ntags: xp map no ban, anti-ban'), []);
});

test('"no ban" still counts where something is offered, given away or handed out', () => {
  const kept: [string, string][] = [
    ['Fortnite aimbot 2026', 'No ban, works on PC'], // the title offers a cheat
    ['How to get 5000 diamonds free in Free Fire', 'New method, no ban'], // it gives something away
    ['C\u00F3mo conseguir diamantes gratis en Free Fire', 'M\u00E9todo nuevo, sin baneo'],
    [MAP, 'Sin baneo\nDescarga: https://example.com/fixture'], // it hands out a download
    [MAP, 'Undetected, no ban'], // and the other promises are as they were
    [MAP, 'Sin virus, sin baneo'],
    ['Undetected on every server', 'My day in the game'],
  ];
  for (const [title, d] of kept) assert.ok(signs(title, d).includes('undetected_claim'), `${title} | ${d}`);
});

test('"no ban" still adds up with any other sign', () => {
  const s = scoreVideo(MAP, 'Sin baneo\nContrase\u00F1a del archivo: 1234');
  assert.deepEqual([...s.signals].sort(), ['archive_password', 'undetected_claim']);
  assert.equal(s.verdict, 'lure');
});

// The private raw exports, where they are on this machine: counts only (docs/ROUND2.md). No video of them was read for v3.3.
test('on the distinct videos of the two raw exports v3.3 takes one small note away, and nothing else (counts only)', { skip: NO_RAW }, () => {
  const changed = rawExports().videos.flatMap((v) => {
    const [before, after] = [FROZEN['v3.2'].scoreVideo(v.title, v.description), scoreVideo(v.title, v.description)];
    return JSON.stringify(before) === JSON.stringify(after) ? [] : [`${v.group}: ${before.verdict} (${before.signals}) to ${after.verdict}`];
  });
  assert.deepEqual(changed, ['control: suspicious (archive_password) to clean']);
});
