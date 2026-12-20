// /check reads a ZIP's central directory without extracting anything (web/src/check/zip.js). SYNTHETIC archives only
// (web/src/check/synth.js): stored entries of made-up bytes, "locked" entries that only carry the flag, and broken or
// hostile directories, which must end in a report (never a crash, a hang or a quadratic scan).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bytesReader } from '../web/src/check/analyze.js';
import { lockedZipWithExe, pe, zip } from '../web/src/check/synth.js';
import { ZIP_LIMITS, readZip } from '../web/src/check/zip.js';

const read = (bytes: Uint8Array) => readZip(bytesReader(bytes));

test('a locked ZIP with a program inside: names, sizes, locks, kinds', async () => {
  const z = await read(lockedZipWithExe());
  assert.equal(z.ok, true);
  assert.equal(z.problem, null);
  assert.equal(z.declared, 2);
  assert.deepEqual(
    z.entries.map((e) => [e.name, e.size, e.encrypted, e.family, e.method]),
    [
      ['FortniteCheat/Loader.exe', 4096, true, 'program', 'stored'],
      ['FortniteCheat/readme.txt', 80, true, 'document', 'stored'],
    ],
  );
  assert.equal(z.counts.encrypted, 2);
  assert.equal(z.counts.program, 1);
});

test('an unlocked ZIP, folders, nested archives, disk images, scripts and shortcuts', async () => {
  const z = await read(
    zip([
      { name: 'Cheat/' },
      { name: 'Cheat/Injector.exe' },
      { name: 'Cheat/run.bat' },
      { name: 'Cheat/Start.lnk' },
      { name: 'Cheat/part2.rar' },
      { name: 'Cheat/game.iso' },
      { name: 'Cheat/readme.txt' },
    ]),
  );
  assert.equal(z.counts.dirs, 1);
  assert.equal(z.counts.files, 6);
  assert.equal(z.counts.encrypted, 0);
  assert.deepEqual([z.counts.program, z.counts.script, z.counts.shortcut, z.counts.archive, z.counts.disk, z.counts.other], [1, 1, 1, 1, 1, 1]);
});

test('WinZip AES entries are locked, and their real method is read from the AES record', async () => {
  const z = await read(zip([{ name: 'Loader.exe', aes: true }]));
  assert.equal(z.entries[0].encrypted, true);
  assert.equal(z.entries[0].method, 'stored');
});

test('names: UTF-8 with its flag, CP437 without it', async () => {
  const z = await read(zip([{ name: 'año/trucos.exe' }, { name: '\u0080x.exe', cp437: true }]));
  assert.equal(z.entries[0].name, 'año/trucos.exe');
  assert.equal(z.entries[1].name, 'Çx.exe');
});

test('tricks inside: a second extension, a reversed name, a path out of the folder, an inflated program', async () => {
  const z = await read(
    zip([
      { name: 'invoice.pdf.exe' },
      { name: 'song\u202Epm3.scr' },
      { name: '../../AppData/Roaming/Microsoft/Windows/Start Menu/Programs/Startup/updater.exe' },
      { name: 'Game.exe', size: 800 * 1024 * 1024 },
      { name: 'Small.exe', size: 1024 },
    ]),
  );
  const signs = Object.fromEntries(z.entries.map((e) => [e.name, e.signs]));
  assert.deepEqual(signs['invoice.pdf.exe'], ['double-ext']);
  assert.deepEqual(signs['song\u202Epm3.scr'], ['rtlo']);
  assert.ok(signs['../../AppData/Roaming/Microsoft/Windows/Start Menu/Programs/Startup/updater.exe'].includes('outside'));
  assert.deepEqual(signs['Game.exe'], ['inflated']);
  assert.deepEqual(signs['Small.exe'], []);
});

test('ZIP64 records', async () => {
  const z = await read(zip([{ name: 'a.exe' }, { name: 'b.txt' }], { zip64: true }));
  assert.equal(z.ok, true);
  assert.equal(z.declared, 2);
  assert.deepEqual(z.entries.map((e) => e.name), ['a.exe', 'b.txt']);
});

test('a ZIP after other bytes (self-extracting), with offsets from the file or from the ZIP', async () => {
  const absolute = await read(zip([{ name: 'inner.exe' }], { prefix: pe() }));
  assert.equal(absolute.entries[0].name, 'inner.exe');
  assert.equal(absolute.prefix, 0);
  const relative = await read(zip([{ name: 'inner.exe' }], { prefix: pe(), relative: true }));
  assert.equal(relative.entries[0].name, 'inner.exe');
  assert.equal(relative.prefix, pe().length);
});

test('a fake end record inside the comment does not fool the reader', async () => {
  const fake = 'PK\u0005\u0006' + '\u0000'.repeat(18);
  const z = await read(zip([{ name: 'real.exe' }], { comment: `x${fake}y` }));
  assert.equal(z.ok, true);
  assert.deepEqual(z.entries.map((e) => e.name), ['real.exe']);
});

test('hostile or broken directories end in a report', async () => {
  // A total far above the entries really there.
  const lying = await read(zip([{ name: 'a.exe' }, { name: 'b.exe' }], { total: 65000 }));
  assert.equal(lying.read, 2);
  assert.equal(lying.problem, 'cut');
  // Cut in the middle of the directory: no end record any more.
  const full = zip([{ name: 'a.exe' }, { name: 'b.exe' }]);
  const cut = await read(full.subarray(0, full.length - 30));
  assert.equal(cut.ok, false);
  assert.equal(cut.problem, 'no-directory');
  // An end record that claims a directory bigger than the file.
  const big = zip([{ name: 'a.exe' }]);
  const view = new DataView(big.buffer, big.byteOffset);
  view.setUint32(big.length - 22 + 12, 0x7fffffff, true);
  assert.equal((await read(big)).problem, 'bad-directory');
  // A directory offset that points at nothing, with a size that does not fit either.
  const off = zip([{ name: 'a.exe' }]);
  new DataView(off.buffer, off.byteOffset).setUint32(off.length - 22 + 16, 3, true);
  new DataView(off.buffer, off.byteOffset).setUint32(off.length - 22 + 12, 7, true);
  assert.equal((await read(off)).problem, 'bad-directory');
  // An empty ZIP.
  const empty = await read(zip([]));
  assert.equal(empty.ok, true);
  assert.equal(empty.counts.files, 0);
  // Random bytes behind a ZIP signature.
  const junk = Uint8Array.from({ length: 5000 }, (_, i) => (i * 2654435761) >>> 24);
  junk.set([0x50, 0x4b, 0x03, 0x04]);
  assert.equal((await read(junk)).problem, 'no-directory');
});

test('a tail full of end-record signatures is scanned once (linear, fast)', async () => {
  const tail = new Uint8Array(70000);
  for (let i = 0; i + 4 <= tail.length; i += 4) tail.set([0x50, 0x4b, 0x05, 0x06], i);
  const started = performance.now();
  const z = await read(tail);
  const ms = performance.now() - started;
  assert.ok(ms < 500, `${ms} ms`);
  assert.equal(typeof z.ok, 'boolean');
});

test('the limits: 20,000 entries read, 500 kept, the rest counted', async () => {
  const many = zip(Array.from({ length: 25000 }, (_, i) => ({ name: `f${i}.txt`, data: new Uint8Array(1) })));
  const z = await read(many);
  assert.equal(z.declared, 25000);
  assert.equal(z.read, ZIP_LIMITS.entries);
  assert.equal(z.entries.length, ZIP_LIMITS.kept);
  assert.equal(z.problem, 'too-many');
});
