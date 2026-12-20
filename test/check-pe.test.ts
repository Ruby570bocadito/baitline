// /check reads a Windows program's headers without loading or running it (web/src/check/pe.js): 32 or 64-bit, .NET or
// native, sections, signature block, overlay. SYNTHETIC headers only (web/src/check/synth.js: headers and filler, no
// code), and hostile ones: offsets and counts from the file must never be trusted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bytesReader } from '../web/src/check/analyze.js';
import { PE_LIMITS, peRegions, readPe } from '../web/src/check/pe.js';
import { ascii, concat, noise, pe, rar5, sevenZip, zip } from '../web/src/check/synth.js';

const read = (bytes: Uint8Array) => readPe(bytesReader(bytes), bytes.subarray(0, 65536));
const set32 = (b: Uint8Array, at: number, v: number) => new DataView(b.buffer, b.byteOffset).setUint32(at, v, true);
const set16 = (b: Uint8Array, at: number, v: number) => new DataView(b.buffer, b.byteOffset).setUint16(at, v, true);

test('a 64-bit native program with windows', async () => {
  const p = await read(pe({ bits: 64 }));
  assert.equal(p.ok, true);
  assert.equal(p.bits, 64);
  assert.equal(p.machine, 'x64');
  assert.equal(p.subsystem, 'gui');
  assert.equal(p.dotnet, false);
  assert.equal(p.dll, false);
  assert.deepEqual(p.sections.map((s) => [s.name, s.exec]), [['.text', true], ['.rdata', false]]);
  assert.equal(p.signature, null);
  assert.equal(p.overlay, null);
  assert.equal(p.packer, null);
});

test('a 32-bit .NET console program, and a DLL', async () => {
  const p = await read(pe({ bits: 32, dotnet: true, console: true }));
  assert.equal(p.bits, 32);
  assert.equal(p.machine, 'x86');
  assert.equal(p.dotnet, true);
  assert.equal(p.subsystem, 'console');
  assert.equal((await read(pe({ dll: true }))).dll, true);
});

test('a signature block at the end, inside the overlay', async () => {
  const file = pe({ signature: 512, overlay: new Uint8Array(1000) });
  const p = await read(file);
  assert.ok(p.signature);
  assert.equal(p.signature.size, 512);
  assert.equal(p.signature.looksValid, true);
  assert.equal(p.signature.inOverlay, true);
  assert.ok(p.overlay);
  assert.equal(p.overlay.at + p.overlay.size, file.length);
  // A block whose header is not a PKCS#7 WIN_CERTIFICATE.
  set16(file, p.signature.at + 6, 0x0001);
  assert.equal((await read(file)).signature?.looksValid, false);
});

test('packers and installers by their section names', async () => {
  const upx = await read(pe({ sections: [{ name: 'UPX0', data: new Uint8Array(16) }, { name: 'UPX1', data: noise(4096), exec: true }] }));
  assert.equal(upx.packer, 'UPX');
  const vmp = await read(pe({ sections: [{ name: '.vmp0', data: noise(1024), exec: true }] }));
  assert.equal(vmp.packer, 'VMProtect');
  const nsis = await read(pe({ sections: [{ name: '.text', data: new Uint8Array(16), exec: true }, { name: '.ndata', data: new Uint8Array(16) }] }));
  assert.equal(nsis.packer, 'NSIS');
});

test('what the overlay carries: an archive or an installer', async () => {
  assert.equal((await read(pe({ overlay: zip([{ name: 'a.exe' }]) }))).overlay?.kind, 'zip');
  assert.equal((await read(pe({ overlay: rar5({ entries: [{ name: 'a.exe' }] }) }))).overlay?.kind, 'rar');
  assert.equal((await read(pe({ overlay: sevenZip() }))).overlay?.kind, '7z');
  assert.equal((await read(pe({ overlay: concat(new Uint8Array(8), ascii('NullsoftInst')) }))).overlay?.kind, 'nsis');
  assert.equal((await read(pe({ overlay: new Uint8Array(100) }))).overlay?.kind, null);
});

test('the regions measured by the scan: sections with data, and the overlay', async () => {
  const p = await read(pe({ overlay: new Uint8Array(100) }));
  const regions = peRegions(p);
  assert.deepEqual(regions.map((r) => r.key), ['s0', 's1', 'overlay']);
  for (const r of regions) assert.ok(r.end > r.start);
});

test('hostile headers: offsets past the file, absurd counts, sizes that overflow', async () => {
  // e_lfanew past the end, or absurdly far.
  const far = pe();
  set32(far, 0x3c, far.length + 10);
  assert.equal((await read(far)).problem, 'no-pe');
  set32(far, 0x3c, 0xfffffff0);
  assert.equal((await read(far)).problem, 'no-pe');
  // A wrong optional header magic.
  const magic = pe();
  set16(magic, 0x80 + 24, 0x1234);
  assert.equal((await read(magic)).problem, 'bad-optional-header');
  // 65,535 sections claimed: at most 96 read, the claim kept.
  const many = pe({ declaredSections: 0xffff });
  const m = await read(many);
  assert.equal(m.ok, true);
  assert.equal(m.declaredSections, 0xffff);
  assert.ok(m.sections.length <= PE_LIMITS.sections);
  // A section whose raw data points past the end, with a size that overflows 32 bits: clamped to the file.
  const over = pe();
  const table = 0x80 + 24 + 240;
  set32(over, table + 16, 0xffffffff);
  set32(over, table + 20, 0xfffffff0);
  const o = await read(over);
  assert.equal(o.ok, true);
  for (const s of o.sections) assert.ok(s.rawAt + s.rawSize <= over.length);
  // An optional header that claims 64 KB: the section table falls outside what was read, no section, no crash.
  const opt = pe();
  set16(opt, 0x80 + 20, 0xffff);
  const q = await read(opt);
  assert.equal(q.ok, true);
  assert.equal(q.sections.length, 0);
  // A signature block that claims more bytes than the file has: ignored.
  const sig = pe({ signature: 64 });
  set32(sig, 0x80 + 24 + 112 + 4 * 8 + 4, 0x7fffffff);
  assert.equal((await read(sig)).signature, null);
  // Only "MZ" and a pointer: no PE.
  const tiny = new Uint8Array(0x40);
  tiny.set([0x4d, 0x5a]);
  set32(tiny, 0x3c, 0x40);
  assert.equal((await read(tiny)).problem, 'no-pe');
});
