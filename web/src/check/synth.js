// SYNTHETIC files for the tests of /check (test/check-*.test.ts) and its browser check (web/verify-check.mjs): ZIP, RAR,
// 7z, Windows program, shortcut and installer headers written byte by byte, with filler or made-up text inside. None
// of them is a real program or real malware: a "program" here has headers and no code, a "locked" ZIP entry has the
// locked flag and random bytes, and nothing is ever written to disk by the tests. The page itself never loads this file.
import { crc32 } from './bytes.js';

const enc = new TextEncoder();

/** A byte writer that grows as needed. */
class Writer {
  constructor() {
    this.buf = new Uint8Array(4096);
    this.n = 0;
  }
  room(/** @type {number} */ k) {
    if (this.n + k <= this.buf.length) return;
    const b = new Uint8Array(Math.max(this.buf.length * 2, this.n + k));
    b.set(this.buf.subarray(0, this.n));
    this.buf = b;
  }
  u8(/** @type {number} */ v) {
    this.room(1);
    this.buf[this.n++] = v & 0xff;
    return this;
  }
  u16(/** @type {number} */ v) {
    return this.u8(v).u8(v >>> 8);
  }
  u32(/** @type {number} */ v) {
    return this.u16(v & 0xffff).u16((v >>> 16) & 0xffff);
  }
  u64(/** @type {number} */ v) {
    return this.u32(v % 0x100000000).u32(Math.floor(v / 0x100000000));
  }
  bytes(/** @type {ArrayLike<number>} */ b) {
    this.room(b.length);
    this.buf.set(b, this.n);
    this.n += b.length;
    return this;
  }
  /** k zero bytes (the buffer only grows, so what lies past n was never written). */
  zeros(/** @type {number} */ k) {
    this.room(k);
    this.buf.fill(0, this.n, this.n + k);
    this.n += k;
    return this;
  }
  padTo(/** @type {number} */ at) {
    return at > this.n ? this.zeros(at - this.n) : this;
  }
  set32(/** @type {number} */ at, /** @type {number} */ v) {
    this.buf[at] = v & 0xff;
    this.buf[at + 1] = (v >>> 8) & 0xff;
    this.buf[at + 2] = (v >>> 16) & 0xff;
    this.buf[at + 3] = (v >>> 24) & 0xff;
  }
  get pos() {
    return this.n;
  }
  done() {
    return this.buf.slice(0, this.n);
  }
}

/** Text as ASCII bytes, and as UTF-16LE (how .NET programs keep their strings). */
export const ascii = (/** @type {string} */ s) => enc.encode(s);
export function utf16(/** @type {string} */ s) {
  const out = new Uint8Array(s.length * 2);
  for (let i = 0; i < s.length; i++) {
    out[i * 2] = s.charCodeAt(i) & 0xff;
    out[i * 2 + 1] = s.charCodeAt(i) >>> 8;
  }
  return out;
}
/** Bytes that look random (a fixed seed, so every run builds the same file). */
export function noise(/** @type {number} */ n, seed = 1) {
  const out = new Uint8Array(n);
  let x = seed >>> 0 || 1;
  for (let i = 0; i < n; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    out[i] = x & 0xff;
  }
  return out;
}
export function concat(/** @type {ArrayLike<number>[]} */ ...parts) {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// --- ZIP --------------------------------------------------------------------------------------------------------------

/**
 * A ZIP whose entries are stored as they are (no compression). `encrypted` sets the "locked" flag (the bytes are just
 * noise); `size` claims an unpacked size other than the bytes (the inflated-file trick); `aes` writes WinZip's AES
 * record. With `prefix`, the ZIP follows other bytes, offsets counted from the file's start (or from the ZIP's own
 * start with `relative`, as some self-extracting archives do).
 * @param {{ name: string, data?: Uint8Array, size?: number, encrypted?: boolean, aes?: boolean, cp437?: boolean, method?: number }[]} entries
 * @param {{ comment?: string, prefix?: Uint8Array, relative?: boolean, zip64?: boolean, total?: number }} [options]
 */
export function zip(entries, { comment = '', prefix, relative = false, zip64 = false, total } = {}) {
  const w = new Writer();
  if (prefix) w.bytes(prefix);
  const base = relative && prefix ? prefix.length : 0;
  const central = [];
  for (const e of entries) {
    const name = e.cp437 ? Uint8Array.from([...e.name].map((c) => c.charCodeAt(0) & 0xff)) : enc.encode(e.name);
    const data = e.data ?? (e.encrypted ? noise(64, e.name.length) : ascii(`synthetic test file: ${e.name}`));
    const utf = !e.cp437 && /[^\x00-\x7f]/.test(e.name);
    const flags = (e.encrypted || e.aes ? 0x0001 : 0) | (utf ? 0x0800 : 0);
    const method = e.aes ? 99 : (e.method ?? 0);
    const extra = e.aes ? [0x01, 0x99, 7, 0, 2, 0, 0x41, 0x45, 3, 0, 0] : [];
    const offset = w.pos - base;
    const unpacked = e.size ?? data.length;
    w.u32(0x04034b50).u16(20).u16(flags).u16(method).u16(0).u16(0x5b21).u32(crc32(data)).u32(data.length).u32(unpacked).u16(name.length).u16(extra.length).bytes(name).bytes(extra).bytes(data);
    central.push({ name, flags, method, crc: crc32(data), packed: data.length, unpacked, offset, extra, dir: e.name.endsWith('/') });
  }
  const dirAt = w.pos;
  for (const c of central) {
    w.u32(0x02014b50).u16(0x033f).u16(20).u16(c.flags).u16(c.method).u16(0).u16(0x5b21).u32(c.crc).u32(c.packed).u32(c.unpacked);
    w.u16(c.name.length).u16(c.extra.length).u16(0).u16(0).u16(0).u32(c.dir ? 0x10 : 0x20).u32(c.offset).bytes(c.name).bytes(c.extra);
  }
  const dirSize = w.pos - dirAt;
  const count = total ?? central.length;
  if (zip64) {
    const recordAt = w.pos;
    w.u32(0x06064b50).u64(44).u16(45).u16(45).u32(0).u32(0).u64(count).u64(count).u64(dirSize).u64(dirAt - base);
    w.u32(0x07064b50).u32(0).u64(recordAt).u32(1);
    w.u32(0x06054b50).u16(0xffff).u16(0xffff).u16(0xffff).u16(0xffff).u32(0xffffffff).u32(0xffffffff);
  } else {
    w.u32(0x06054b50).u16(0).u16(0).u16(count).u16(count).u32(dirSize).u32(dirAt - base);
  }
  const c = ascii(comment);
  w.u16(c.length).bytes(c);
  return w.done();
}

// --- Windows program (PE) ---------------------------------------------------------------------------------------------

const align = (/** @type {number} */ n, /** @type {number} */ a) => Math.ceil(n / a) * a;

/**
 * The headers of a Windows program, with sections of the given bytes, and no code: the entry point lands on zeros.
 * @param {{ bits?: 32 | 64, dotnet?: boolean, dll?: boolean, console?: boolean, sections?: { name: string, data: Uint8Array, exec?: boolean }[], overlay?: Uint8Array, signature?: number, lfanew?: number, declaredSections?: number }} [options]
 */
export function pe({ bits = 64, dotnet = false, dll = false, console = false, sections, overlay, signature = 0, lfanew = 0x80, declaredSections } = {}) {
  const parts = sections ?? [
    { name: '.text', data: new Uint8Array(0x400), exec: true },
    { name: '.rdata', data: ascii('synthetic test program: headers only, no code') },
  ];
  const fileAlign = 0x200;
  const sectAlign = 0x1000;
  const optSize = bits === 64 ? 240 : 224;
  const headers = align(lfanew + 24 + optSize + parts.length * 40, fileAlign);
  let raw = headers;
  const layout = parts.map((s, i) => {
    const size = align(Math.max(s.data.length, 1), fileAlign);
    const at = raw;
    raw += size;
    return { ...s, rawAt: at, rawSize: size, va: sectAlign * (i + 1) };
  });
  const dataEnd = raw;
  const certAt = align(dataEnd + (overlay?.length ?? 0), 8);
  const w = new Writer();
  w.u16(0x5a4d).padTo(0x3c).u32(lfanew).padTo(0x40);
  w.bytes(ascii('This program cannot be run in DOS mode. (synthetic test file)')).padTo(lfanew);
  w.u32(0x00004550);
  w.u16(bits === 64 ? 0x8664 : 0x14c).u16(declaredSections ?? parts.length).u32(0x5f5e1000).u32(0).u32(0).u16(optSize).u16(0x0022 | (dll ? 0x2000 : 0) | (bits === 32 ? 0x0100 : 0));
  const opt = w.pos;
  w.u16(bits === 64 ? 0x20b : 0x10b).u8(14).u8(36).u32(0x400).u32(0x200).u32(0).u32(0x1000).u32(0x1000);
  if (bits === 32) w.u32(0x2000).u32(0x400000);
  else w.u64(0x140000000);
  w.u32(sectAlign).u32(fileAlign).u16(6).u16(0).u16(0).u16(0).u16(6).u16(0).u32(0);
  w.u32(sectAlign * (parts.length + 1)).u32(headers).u32(0).u16(console ? 3 : 2).u16(0x8160);
  for (let i = 0; i < 4; i++) bits === 64 ? w.u64(0x100000) : w.u32(0x100000);
  w.u32(0).u32(16);
  for (let i = 0; i < 16; i++) {
    if (i === 4 && signature) w.u32(certAt).u32(signature);
    else if (i === 14 && dotnet) w.u32(layout[0]?.va ?? 0x1000).u32(0x48);
    else w.u32(0).u32(0);
  }
  if (w.pos - opt !== optSize) throw new Error('synth pe: optional header size');
  for (const s of layout) {
    const name = ascii(s.name.slice(0, 8));
    w.bytes(name).zeros(8 - name.length);
    w.u32(s.data.length).u32(s.va).u32(s.rawSize).u32(s.rawAt).u32(0).u32(0).u16(0).u16(0);
    w.u32(s.exec ? 0x60000020 : 0x40000040);
  }
  w.padTo(headers);
  for (const s of layout) w.bytes(s.data).padTo(s.rawAt + s.rawSize);
  if (overlay) w.bytes(overlay);
  if (signature) {
    // WIN_CERTIFICATE: length, revision 2.0, PKCS#7 type, then filler where the signature would be.
    w.padTo(certAt).u32(signature).u16(0x0200).u16(0x0002).zeros(signature - 8);
  }
  return w.done();
}

// --- RAR --------------------------------------------------------------------------------------------------------------

function vint(/** @type {number} */ v) {
  const out = [];
  do {
    let b = v % 128;
    v = Math.floor(v / 128);
    if (v > 0) b |= 0x80;
    out.push(b);
  } while (v > 0);
  return out;
}

/**
 * A RAR 5 archive: each file's header and its (made-up) packed bytes; `encrypted` adds the encryption record to a file,
 * `headersEncrypted` puts the archive encryption header first and noise after it (names hidden).
 * @param {{ entries?: { name: string, size?: number, packed?: number, encrypted?: boolean, dir?: boolean }[], headersEncrypted?: boolean }} [options]
 */
export function rar5({ entries = [], headersEncrypted = false } = {}) {
  const w = new Writer();
  w.bytes([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00]);
  const block = (/** @type {number} */ type, /** @type {number} */ flags, /** @type {number[]} */ fields, /** @type {number[] | null} */ extra, /** @type {number | null} */ dataSize) => {
    const h = [...vint(type), ...vint(flags), ...(extra ? vint(extra.length) : []), ...(dataSize != null ? vint(dataSize) : []), ...fields, ...(extra ?? [])];
    const size = vint(h.length);
    w.u32(crc32(Uint8Array.from([...size, ...h]))).bytes(size).bytes(h);
  };
  if (headersEncrypted) {
    // The encryption header comes first; every header after it (the main one included) is encrypted.
    block(4, 0, [...vint(0), ...vint(0), 15, ...noise(16, 7)], null, null);
    w.bytes(noise(200, 9));
    return w.done();
  }
  block(1, 0, vint(0), null, null);
  for (const e of entries) {
    const name = [...enc.encode(e.name)];
    const packed = e.packed ?? 32;
    const fields = [...vint(e.dir ? 1 : 0), ...vint(e.size ?? packed), ...vint(0x20), ...vint(0), ...vint(0), ...vint(name.length), ...name];
    const record = e.encrypted ? [...vint(0), ...vint(0), 15, ...noise(32, 3)] : null;
    const extra = record ? [...vint(record.length + 1), ...vint(1), ...record] : null;
    block(2, 0x0002 | (extra ? 0x0001 : 0), fields, extra, e.dir ? 0 : packed);
    if (!e.dir) w.bytes(noise(packed, name.length));
  }
  block(5, 0, vint(0), null, null);
  return w.done();
}

/**
 * A RAR 4 archive (the format WinRAR wrote before version 5).
 * @param {{ entries?: { name: string, size?: number, packed?: number, encrypted?: boolean, dir?: boolean }[], headersEncrypted?: boolean }} [options]
 */
export function rar4({ entries = [], headersEncrypted = false } = {}) {
  const w = new Writer();
  w.bytes([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00]);
  const block = (/** @type {number[]} */ fromType) => {
    const crc = crc32(Uint8Array.from(fromType)) & 0xffff;
    w.u16(crc).bytes(fromType);
  };
  const le16 = (/** @type {number} */ v) => [v & 0xff, (v >>> 8) & 0xff];
  const le32 = (/** @type {number} */ v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
  block([0x73, ...le16(headersEncrypted ? 0x0080 : 0), ...le16(13), 0, 0, 0, 0, 0, 0]);
  if (headersEncrypted) {
    w.bytes(noise(200, 5));
    return w.done();
  }
  for (const e of entries) {
    const name = [...enc.encode(e.name)];
    const packed = e.dir ? 0 : (e.packed ?? 32);
    const flags = 0x8000 | (e.encrypted ? 0x0004 : 0) | (e.dir ? 0x00e0 : 0);
    block([0x74, ...le16(flags), ...le16(32 + name.length), ...le32(packed), ...le32(e.size ?? packed), 2, ...le32(0), ...le32(0), 29, 0x30, ...le16(name.length), ...le32(e.dir ? 0x10 : 0x20), ...name]);
    if (packed) w.bytes(noise(packed, name.length));
  }
  block([0x7b, ...le16(0x4000), ...le16(7)]);
  return w.done();
}

// --- 7z ---------------------------------------------------------------------------------------------------------------

/**
 * A 7z archive with made-up packed bytes. `header`: 'plain' writes the list of files as it is (7-Zip's -mhc=off);
 * 'encoded' packs it with LZMA (7-Zip's default: the names cannot be read without unpacking); 'encoded-aes' encrypts it
 * too (7-Zip's "encrypt file names"). `encrypted` puts an AES coder in front of the files' data.
 * @param {{ names?: string[], encrypted?: boolean, header?: 'plain' | 'encoded' | 'encoded-aes' }} [options]
 */
export function sevenZip({ names = ['readme.txt'], encrypted = false, header = 'plain' } = {}) {
  const LZMA = [0x23, 0x03, 0x01, 0x01, 0x05, 0x5d, 0x00, 0x00, 0x10, 0x00];
  const AES = [0x24, 0x06, 0xf1, 0x07, 0x01, 0x0a, 0x53, 0x07, ...noise(8, 11)];
  /** One folder: the coders, their bind pair, the unpacked sizes. */
  const folder = (/** @type {boolean} */ aes, /** @type {number} */ size) =>
    aes ? [0x0b, 1, 0, 2, ...AES, ...LZMA, 1, 0, 0x0c, size + 16, size, 0x00] : [0x0b, 1, 0, 1, ...LZMA, 0x0c, size, 0x00];
  const packed = noise(96, 13);
  let next;
  if (header === 'plain') {
    const nameBytes = [0, ...names.flatMap((n) => [...utf16(`${n}\0`)])];
    next = [
      0x01,
      0x04,
      0x06, 0, 1, 0x09, packed.length, 0x00,
      0x07, ...folder(encrypted, 100),
      0x08, 0x0d, names.length, 0x09, ...names.slice(1).map(() => 10), 0x0a, 1, ...names.flatMap(() => [0, 0, 0, 0]), 0x00,
      0x00,
      0x05, names.length, 0x11, ...vint7z(nameBytes.length), ...nameBytes, 0x00,
      0x00,
    ];
  } else {
    next = [0x17, 0x06, 0, 1, 0x09, 40, 0x00, 0x07, ...folder(header === 'encoded-aes', 60), 0x00];
  }
  const w = new Writer();
  const nextBytes = Uint8Array.from(next);
  const start = new Writer().u64(packed.length).u64(nextBytes.length).u32(crc32(nextBytes)).done();
  w.bytes([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, 0, 4]).u32(crc32(start)).bytes(start).bytes(packed).bytes(nextBytes);
  return w.done();
}

/** 7z's number encoding, for values below 2^14. */
function vint7z(/** @type {number} */ v) {
  if (v < 0x80) return [v];
  if (v < 0x4000) return [0x80 | (v >>> 8), v & 0xff];
  throw new Error('synth 7z: number too large');
}

// --- shortcut, installer ------------------------------------------------------------------------------------------------

/**
 * A Windows shortcut: what it starts, its arguments, its icon. Built in memory only.
 * @param {{ target?: string, args?: string, icon?: string, show?: number }} [options]
 */
export function lnk({ target = 'C:\\Windows\\System32\\cmd.exe', args = '', icon = '', show = 1 } = {}) {
  const w = new Writer();
  const flags = 0x08 | (args ? 0x20 : 0) | (icon ? 0x40 : 0) | 0x80;
  w.u32(0x4c).bytes([0x01, 0x14, 0x02, 0, 0, 0, 0, 0, 0xc0, 0, 0, 0, 0, 0, 0, 0x46]).u32(flags).u32(0x20).zeros(24).u32(0).u32(0).u32(show).u16(0).zeros(10);
  for (const s of [target, args, icon].filter(Boolean)) w.u16(s.length).bytes(utf16(s));
  return w.done();
}

/** An OLE compound file whose root has the given class id (an MSI installer by default): header, FAT, directory. */
export function ole({ clsid = [0x84, 0x10, 0x0c, 0x00, 0x00, 0x00, 0x00, 0x00, 0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46] } = {}) {
  const w = new Writer();
  w.bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).zeros(16).u16(0x3e).u16(3).u16(0xfffe).u16(9).u16(6).zeros(6);
  w.u32(0).u32(1).u32(1).u32(0).u32(0x1000).u32(0xfffffffe).u32(0).u32(0xfffffffe).u32(0);
  w.u32(0);
  for (let i = 1; i < 109; i++) w.u32(0xffffffff);
  w.padTo(512);
  w.u32(0xfffffffd).u32(0xfffffffe);
  for (let i = 2; i < 128; i++) w.u32(0xffffffff);
  const root = utf16('Root Entry\0');
  w.bytes(root).zeros(64 - root.length).u16(root.length).u8(5).u8(1).u32(0xffffffff).u32(0xffffffff).u32(0xffffffff).bytes(clsid);
  w.padTo(1024 + 512);
  return w.done();
}

// --- the files of the checks --------------------------------------------------------------------------------------------

/** Made-up text of the kind account-stealing programs carry: paths to browser files, Discord's token folder, a
 *  webhook address that leads nowhere. As ASCII and as UTF-16LE. */
export const STEALER_TEXT = [
  '%LOCALAPPDATA%\\Google\\Chrome\\User Data\\Default\\Login Data',
  '%LOCALAPPDATA%\\Google\\Chrome\\User Data\\Local State',
  '\\Network\\Cookies',
  '\\discord\\Local Storage\\leveldb',
  'Telegram Desktop\\tdata',
  '.ROBLOSECURITY',
  'https://discord.com/api/webhooks/0/synthetic-test',
];

/** A "program" (headers, no code) with that text in a data section, as a .NET program would hold it. */
export const stealerLike = () =>
  pe({
    bits: 32,
    dotnet: true,
    sections: [
      { name: '.text', data: concat(new Uint8Array(0x200), ...STEALER_TEXT.map(utf16)), exec: true },
      { name: '.rsrc', data: noise(0x800, 21) },
    ],
  });

/** The classic lure: a locked ZIP (the password is "in the description") with a program and a readme inside. */
export const lockedZipWithExe = () =>
  zip([
    { name: 'FortniteCheat/Loader.exe', data: noise(4096, 2), encrypted: true },
    { name: 'FortniteCheat/readme.txt', data: noise(80, 3), encrypted: true },
  ]);

/** A program padded with zeros to `size` bytes (the inflated-file trick). Built as a Blob-friendly pair: the headers,
 *  and how many zeros follow them, so a browser can make a 100 MB file without sending 100 MB. */
export function paddedProgram(/** @type {number} */ size) {
  const head = pe({ bits: 64 });
  return { head, zeros: Math.max(0, size - head.length) };
}

// --- what built a program -----------------------------------------------------------------------------------------------

/** A "program" (headers, no code) whose data section holds the given text, as ASCII (and so found as UTF-16LE too if
 *  `wide`). The words are the marks a builder leaves; there is no code behind them. */
export const withWords = (/** @type {string[]} */ words, { wide = false, overlay = /** @type {Uint8Array | undefined} */ (undefined), dotnet = false } = {}) =>
  pe({
    dotnet,
    overlay,
    sections: [
      { name: '.text', data: new Uint8Array(0x200), exec: true },
      { name: '.rdata', data: concat(...words.map((w) => concat(wide ? utf16(w) : ascii(w), new Uint8Array(2)))) },
    ],
  });

/** What PyInstaller leaves at the end of the file: made-up packed bytes, then its cookie (magic, lengths, Python version). */
export function pyInstallerLike({ py = 311, pkg = 2088, toc = 1700, tocLen = 300 } = {}) {
  const be = (/** @type {number} */ v) => [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
  const cookie = [0x4d, 0x45, 0x49, 0x0c, 0x0b, 0x0a, 0x0b, 0x0e, ...be(pkg), ...be(toc), ...be(tocLen), ...be(py)];
  return pe({ overlay: concat(noise(2000, 31), cookie, new Uint8Array(64)) });
}
