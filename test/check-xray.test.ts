// The picture on /check (web/src/check/xray.js): what a file looks like from its name, what it is inside, and the real
// things in it. It must never show more, or something else, than the report says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, bytesReader } from '../web/src/check/analyze.js';
import { ITEMS, OUTLINE, VESSELS } from '../web/src/check/art.js';
import * as S from '../web/src/check/synth.js';
import { size } from '../web/src/check/text.js';
import { inside, outside, picture } from '../web/src/check/xray.js';

const report = (bytes: Uint8Array, name: string) => analyze(bytesReader(bytes), { name });

test('from outside, a file is what its name looks like on a screen', () => {
  for (const [name, vessel] of [
    ['FortniteCheat_v2.zip', 'chest'], ['mods.rar', 'chest'], ['disk.iso', 'chest'],
    ['Setup.exe', 'submarine'], ['installer.msi', 'submarine'], ['spotify-premium.apk', 'submarine'],
    ['notes.txt', 'bottle'], ['photo.jpg', 'bottle'], ['run.bat', 'bottle'], ['no-extension', 'bottle'], ['', 'bottle'],
    // The tricks: Windows hides the last extension, and a hidden character turns the end of the name round.
    ['cheat.pdf.exe', 'bottle'], ['cheat.zip.exe', 'chest'], ['Fortnite_Hack\u202egpj.exe', 'bottle'],
  ]) assert.equal(outside(name), vessel, name);
});

test('a locked ZIP with a program: both files, the program first, each with its lock', async () => {
  const p = picture(await report(S.lockedZipWithExe(), 'FortniteCheat_v2.zip'), 'en');
  assert.deepEqual([p.outside, p.inside, p.disguised, p.locked], ['chest', 'chest', false, true]);
  assert.deepEqual(p.items.map((i) => [i.label, i.kind, i.runs, i.locked]), [['Loader.exe', 'program', true, true], ['readme.txt', 'document', false, true]]);
  assert.equal(p.more, 0);
});

test('a false name is drawn as one: what it says outside, what it is inside', async () => {
  const pdf = picture(await report(S.stealerLike(), 'cheat.pdf.exe'), 'en');
  assert.deepEqual([pdf.outside, pdf.inside, pdf.disguised, pdf.loot], ['bottle', 'submarine', true, true]);
  const jpg = picture(await report(S.lockedZipWithExe(), 'photo.jpg'), 'en');
  assert.deepEqual([jpg.outside, jpg.inside, jpg.disguised], ['bottle', 'chest', true]);
  // An honest name is never called a disguise.
  const honest = picture(await report(S.pe(), 'tool.exe'), 'en');
  assert.deepEqual([honest.outside, honest.inside, honest.disguised], ['submarine', 'submarine', false]);
});

test('a program: its own parts with their names and sizes, and the filler as filler', async () => {
  const r = await report(S.pe(), 'tool.exe');
  const p = picture(r, 'en');
  assert.deepEqual(p.cells.slice(0, r.pe!.sections.length).map((c) => c.label), r.pe!.sections.filter((s) => s.rawSize > 0).map((s) => s.name));
  assert.equal(p.cells[0].note, size(r.pe!.sections[0].rawSize, 'en'));
  assert.ok(p.cells.every((c) => c.tone !== 'filler'));
  const { head, zeros } = S.paddedProgram(40 * 1024 * 1024);
  const bytes = new Uint8Array(head.length + zeros);
  bytes.set(head);
  const padded = picture(await report(bytes, 'FortniteLoader.exe'), 'es');
  const filler = padded.cells.filter((c) => c.tone === 'filler');
  assert.deepEqual(filler.map((c) => [c.label, c.wide]), [['Relleno', true]]);
  assert.ok(filler[0].share > padded.cells.filter((c) => c !== filler[0]).reduce((a, c) => a + c.share, 0) * 5, 'it takes nearly all of it');
});

test('what an archive inside the archive hides is said on it', async () => {
  const inner = S.zip([{ name: 'Loader.exe', data: S.noise(300, 3), encrypted: true }]);
  const p = picture(await report(S.zip([{ name: 'FreeAimbot/readme.txt' }, { name: 'FreeAimbot/Part2.zip', data: inner }]), 'FreeAimbot.zip'), 'en');
  assert.deepEqual(p.items.map((i) => [i.label, i.runs, i.locked]), [['Part2.zip', true, true], ['readme.txt', false, false]]);
});

test('never more things than fit, and the rest is counted', async () => {
  const many = S.zip(Array.from({ length: 30 }, (_, i) => ({ name: `file${i}.${i === 29 ? 'exe' : 'txt'}` })));
  for (const max of [4, 6]) {
    const p = picture(await report(many, 'many.zip'), 'en', max);
    assert.equal(p.items.length, max - 1);
    assert.equal(p.items[0].label, 'file29.exe', 'what runs is never the part left out');
    assert.equal(p.items.length + p.more, 30);
  }
});

test('names are cleaned before they are drawn, and empty or odd files still have a picture', async () => {
  const p = picture(await report(S.zip([{ name: 'Hack\u202egpj.exe' }]), 'x.zip'), 'en');
  assert.doesNotMatch(p.items[0].label, /[\u202a-\u202e]/);
  assert.equal(p.items[0].tricky, true);
  for (const [bytes, name] of [[new Uint8Array(0), 'empty.zip'], [S.noise(500, 9), 'what.xyz'], [S.ascii('@echo off'), 'run.bat'], [S.sevenZip({ header: 'encoded-aes' }), 'cheat.7z']] as [Uint8Array, string][]) {
    const r = await report(bytes, name);
    const q = picture(r, 'es');
    assert.ok(q.inside in VESSELS && q.outside in OUTLINE, name);
    assert.equal(q.inside, inside(r));
    for (const i of q.items) assert.ok(i.kind in ITEMS, `${name}: ${i.kind}`);
  }
});

test('the drawings hold nothing the site’s policy forbids', () => {
  for (const svg of [...Object.values(VESSELS).flatMap((v) => [v.shut, v.xray, v.lock]), ...Object.values(OUTLINE), ...Object.values(ITEMS)]) assert.doesNotMatch(svg, /style=|<style|href|url\(|<script/);
});
