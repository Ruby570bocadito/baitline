// /check reads RAR (4 and 5) and 7z headers without extracting (web/src/check/rar.js, sevenzip.js): the list of files
// and whether they are locked, where the format shows it. SYNTHETIC archives only (web/src/check/synth.js), and broken
// ones: every walk must move forward, stay inside the file and stop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bytesReader } from '../web/src/check/analyze.js';
import { readRar } from '../web/src/check/rar.js';
import { read7z } from '../web/src/check/sevenzip.js';
import { concat, rar4, rar5, sevenZip } from '../web/src/check/synth.js';

const entries = [
  { name: 'Cheat', dir: true },
  { name: 'Cheat/Loader.exe', encrypted: true, packed: 300, size: 900 },
  { name: 'Cheat/password.txt', packed: 20 },
];

test('RAR 5: names, sizes, folders, and the files locked with a password', async () => {
  const r = await readRar(bytesReader(rar5({ entries })));
  assert.equal(r.ok, true);
  assert.equal(r.version, 5);
  assert.equal(r.namesHidden, false);
  assert.deepEqual(r.entries.map((e) => [e.name, e.size, e.packed, e.encrypted, e.family]), [
    ['Cheat/Loader.exe', 900, 300, true, 'program'],
    ['Cheat/password.txt', 20, 20, false, 'document'],
  ]);
  assert.equal(r.counts.dirs, 1);
  assert.equal(r.counts.encrypted, 1);
});

test('RAR 5 with encrypted headers: locked, names hidden', async () => {
  const r = await readRar(bytesReader(rar5({ headersEncrypted: true })));
  assert.equal(r.ok, true);
  assert.equal(r.namesHidden, true);
  assert.equal(r.entries.length, 0);
});

test('RAR 4: names, folders, locked files; encrypted headers', async () => {
  const r = await readRar(bytesReader(rar4({ entries })));
  assert.equal(r.version, 4);
  assert.deepEqual(r.entries.map((e) => [e.name, e.encrypted]), [
    ['Cheat/Loader.exe', true],
    ['Cheat/password.txt', false],
  ]);
  assert.equal(r.counts.dirs, 1);
  const hidden = await readRar(bytesReader(rar4({ headersEncrypted: true })));
  assert.equal(hidden.namesHidden, true);
});

test('a RAR after a program (self-extracting) is read from where it starts', async () => {
  const prefix = new Uint8Array(1000).fill(0x90);
  const r = await readRar(bytesReader(concat(prefix, rar5({ entries }))), 1000);
  assert.equal(r.entries.length, 2);
});

test('broken RARs stop where they break', async () => {
  // Cut in the middle of the packed data of the second file: what came before is kept.
  const full = rar5({ entries });
  const cut = await readRar(bytesReader(full.subarray(0, full.length - 40)));
  assert.ok(cut.entries.length >= 1);
  // A header whose size is zero, or that claims 2 MB: the walk stops at once.
  const bad = rar5({ entries });
  bad[8 + 4] = 0x00; // the first header's size
  const stopped = await readRar(bytesReader(bad));
  assert.equal(stopped.entries.length, 0);
  // A RAR 4 header with a size below its own fields.
  const r4 = rar4({ entries });
  r4[7 + 5] = 3;
  r4[7 + 6] = 0;
  assert.equal((await readRar(bytesReader(r4))).entries.length, 0);
  // A packed size that points far past the end: one entry, then the end of the file.
  const far = rar4({ entries: [{ name: 'a.exe', packed: 10 }] });
  const at = 7 + 13 + 7; // marker, archive header, then the file header's PACK_SIZE
  new DataView(far.buffer, far.byteOffset).setUint32(at, 0xfffffff0, true);
  const f = await readRar(bytesReader(far));
  assert.equal(f.entries.length, 1);
  // Not a RAR at all.
  assert.equal((await readRar(bytesReader(new Uint8Array(64)))).problem, 'not-rar');
});

test('a RAR walk is bounded: thousands of tiny headers end in time', async () => {
  const many = rar5({ entries: Array.from({ length: 6000 }, (_, i) => ({ name: `f${i}.txt`, packed: 1 })) });
  const started = performance.now();
  const r = await readRar(bytesReader(many));
  assert.ok(performance.now() - started < 3000);
  assert.ok(r.read <= 5000);
});

test('7z with a plain list: names, and whether the files are encrypted (AES coder)', async () => {
  const locked = await read7z(bytesReader(sevenZip({ names: ['Loader.exe', 'readme.txt'], encrypted: true })));
  assert.equal(locked.ok, true);
  assert.equal(locked.encrypted, true);
  assert.equal(locked.listReadable, true);
  assert.deepEqual(locked.entries.map((e) => [e.name, e.encrypted, e.family]), [
    ['Loader.exe', true, 'program'],
    ['readme.txt', true, 'document'],
  ]);
  const open = await read7z(bytesReader(sevenZip({ names: ['Loader.exe'] })));
  assert.equal(open.encrypted, false);
  assert.equal(open.entries[0].encrypted, false);
});

test('7z with a packed list: can’t be read without unpacking; with encrypted names: locked', async () => {
  const packed = await read7z(bytesReader(sevenZip({ header: 'encoded' })));
  assert.equal(packed.ok, true);
  assert.equal(packed.problem, 'list-packed');
  assert.equal(packed.encrypted, null);
  assert.equal(packed.entries.length, 0);
  const hidden = await read7z(bytesReader(sevenZip({ header: 'encoded-aes' })));
  assert.equal(hidden.namesHidden, true);
  assert.equal(hidden.encrypted, true);
});

test('broken 7z headers end in a report', async () => {
  // The next header points past the end of the file.
  const past = sevenZip();
  new DataView(past.buffer, past.byteOffset).setUint32(12, 0x7fffffff, true);
  assert.equal((await read7z(bytesReader(past))).problem, 'cut');
  // The next header is garbage.
  const junk = sevenZip({ names: ['a.exe'] });
  junk.fill(0xff, junk.length - 20);
  const j = await read7z(bytesReader(junk));
  assert.equal(j.ok, false);
  assert.equal(j.problem, 'unreadable');
  // A folder count in the millions stops at once.
  const huge = sevenZip({ header: 'encoded' });
  const at = huge.length - 17; // the number of folders, after 0x07 0x0b (the encoded header is the last 26 bytes)
  assert.equal(huge[at - 2], 0x07);
  huge[at] = 0xe0; // a 4-byte number follows
  const h = await read7z(bytesReader(huge));
  assert.equal(h.problem, 'unreadable');
  assert.equal((await read7z(bytesReader(new Uint8Array(40)))).problem, 'not-7z');
});
