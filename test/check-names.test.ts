// /check: what a file's name says (web/src/check/names.js), with the tricks of lure downloads (a second extension, a
// right-to-left override, invisible characters, spaces), and what its first bytes say (web/src/check/magic.js), on
// synthetic headers only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extFamily, inspectName, shownName, visibleName } from '../web/src/check/names.js';
import { sniff } from '../web/src/check/magic.js';
import { lnk, ole, pe, rar4, rar5, sevenZip, zip } from '../web/src/check/synth.js';
import { cp437 } from '../web/src/check/bytes.js';

const ids = (name: string) => inspectName(name).signs.map((s) => s.id);

test('a second extension that Windows hides makes a program look like a document', () => {
  for (const [name, looks, real] of [
    ['cheat.pdf.exe', 'pdf', 'exe'],
    ['Photo.JPG.scr', 'jpg', 'scr'],
    ['invoice.docx.lnk', 'docx', 'lnk'],
    ['notes.txt.bat', 'txt', 'bat'],
    ['setup.zip.msi', 'zip', 'msi'],
    ['cheat.pdf .exe', 'pdf', 'exe'],
  ]) {
    const info = inspectName(name);
    assert.deepEqual(info.signs[0], { id: 'double-ext', looks, real }, name);
    assert.equal(info.ext, real, name);
  }
  for (const name of ['game.tar.gz', 'v1.2.3.exe', 'setup.exe', 'notes.txt', 'my.photo.jpg', 'Roblox Executor 2026.exe', 'README']) assert.deepEqual(ids(name), [], name);
});

test('spaces that push the real extension out of sight', () => {
  assert.deepEqual(ids('cheat.pdf                          .exe'), ['double-ext', 'spaces']);
  assert.deepEqual(ids('photo.jpg       .scr'), ['double-ext', 'spaces']);
});

test('a right-to-left override shows the end of the name backwards', () => {
  const info = inspectName('cheat\u202Egpj.exe');
  assert.equal(info.ext, 'exe');
  assert.equal(info.shownExt, 'jpg');
  assert.deepEqual(info.signs, [{ id: 'rtlo', shown: 'cheatexe.jpg', real: 'exe' }]);
  assert.equal(shownName('Fortnite_Hack\u202Efdp.scr'), 'Fortnite_Hackrcs.pdf');
  // An override closed by a pop mark: only the part between them is turned.
  assert.equal(shownName('a\u202Ecba\u202Cd.exe'), 'aabcd.exe');
  assert.equal(visibleName('cheat\u202Egpj.exe'), 'cheat[RLO]gpj.exe');
  // Whatever is nested inside, what is shown carries no direction character of its own.
  for (const name of ['a\u202Eb\u202Dc.exe', '\u202E\u202E\u2067x.scr', 'x\u202Ey\u200Fz\u2066.com']) assert.doesNotMatch(shownName(name), /[\u202a-\u202e\u2066-\u2069\u200e\u200f]/, name);
});

test('invisible and control characters are named, never passed on', () => {
  assert.deepEqual(ids('free\u200Bcheat.exe'), ['hidden-chars']);
  assert.deepEqual(ids('a\u0007b.exe'), ['hidden-chars']);
  assert.equal(visibleName('a\u0007b\u200B\u2066.exe'), 'a[U+0007]b[ZWSP][LRI].exe');
  assert.doesNotMatch(visibleName('x\u202Ey\u202Dz\u2067w\u200Fv'), /[\u202a-\u202e\u2066-\u2069\u200e\u200f]/);
});

test('names with folders, no extension, or odd extensions', () => {
  assert.equal(inspectName('FortniteCheat/bin/Loader.exe').base, 'Loader.exe');
  assert.equal(inspectName('C:\\Users\\x\\Downloads\\cheat.zip').ext, 'zip');
  assert.equal(inspectName('README').ext, '');
  assert.equal(inspectName('archive.').ext, '');
  assert.equal(inspectName('weird.ex e').ext, '');
});

test('the family of an extension', () => {
  const cases: [string, string][] = [['exe', 'program'], ['SCR', 'program'], ['ps1', 'script'], ['hta', 'script'], ['vbs', 'script'], ['lnk', 'shortcut'], ['msi', 'installer'], ['zip', 'archive'], ['7z', 'archive'], ['iso', 'disk'], ['pdf', 'document'], ['mp4', 'media'], ['xyz', 'other']];
  for (const [ext, family] of cases) assert.equal(extFamily(ext), family, ext);
});

test('CP437 decodes all 128 high characters (ZIP names without the UTF-8 flag)', () => {
  const all = cp437(Uint8Array.from({ length: 128 }, (_, i) => 0x80 + i));
  assert.equal([...all].length, 128);
  assert.equal(all[0], 'Ç');
  assert.equal(all[0x7f], '\u00a0');
});

test('what a file is, from its first bytes', () => {
  const head = (b: Uint8Array) => sniff(b.subarray(0, 65536), b.length).id;
  assert.equal(head(pe()), 'pe');
  assert.equal(head(zip([{ name: 'a.txt' }])), 'zip');
  assert.equal(head(rar5({ entries: [{ name: 'a.txt' }] })), 'rar');
  assert.equal(head(rar4({ entries: [{ name: 'a.txt' }] })), 'rar');
  assert.equal(head(sevenZip()), '7z');
  assert.equal(head(ole()), 'ole');
  assert.equal(head(lnk({ args: '/c echo synthetic' })), 'lnk');
  const bytes = (...v: number[]) => Uint8Array.from(v);
  assert.equal(head(bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37)), 'pdf');
  assert.equal(head(new TextEncoder().encode('junk before %PDF-1.4 is allowed')), 'pdf');
  assert.equal(head(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0)), 'png');
  assert.equal(head(bytes(0xff, 0xd8, 0xff, 0xe0)), 'jpeg');
  assert.equal(head(bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61)), 'gif');
  assert.equal(head(bytes(0x7f, 0x45, 0x4c, 0x46, 2, 1)), 'elf');
  assert.equal(head(bytes(0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 52)), 'java');
  assert.equal(head(bytes(0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 2)), 'macho');
  assert.equal(head(new TextEncoder().encode('@echo off\r\necho synthetic test\r\n')), 'text');
  assert.equal(head(new TextEncoder().encode('<!DOCTYPE html><html></html>')), 'html');
  assert.equal(sniff(new Uint8Array(0), 0).id, 'empty');
  const noise = Uint8Array.from({ length: 4096 }, (_, i) => (i * 2654435761) >>> 24);
  assert.equal(head(noise), 'unknown');
  const iso = new Uint8Array(0x9000);
  iso.set([0x43, 0x44, 0x30, 0x30, 0x31], 0x8001);
  assert.equal(head(iso), 'iso');
});

test('MZ without a PE header is an old or damaged program; a far PE header is checked later', () => {
  const mz = new Uint8Array(512);
  mz.set([0x4d, 0x5a]);
  assert.equal(sniff(mz, mz.length).id, 'mz');
  // e_lfanew past the first 64 KB but inside the file: pe.js reads it from the file.
  const far = new Uint8Array(70000);
  far.set([0x4d, 0x5a]);
  far.set([0x00, 0x11, 0x01, 0x00], 0x3c); // e_lfanew = 0x11100 = 69,888
  assert.equal(sniff(far.subarray(0, 65536), far.length).id, 'pe');
  // Pointing at or past the end of the file: not a program header.
  far.set([0x70, 0x11, 0x01, 0x00], 0x3c); // 0x11170 = 70,000, the file's size
  assert.equal(sniff(far.subarray(0, 65536), far.length).id, 'mz');
});
