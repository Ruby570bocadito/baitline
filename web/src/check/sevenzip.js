// The header of a 7z archive, read without extracting (/check). The list of files sits at the end, after the packed
// data, and 7-Zip usually compresses that list too ("encoded header"): then it cannot be read without unpacking, which
// this page never does. What can be read: whether the list itself is encrypted (an AES coder on the encoded header,
// 7-Zip's "encrypt file names"), and, in an archive whose list is plain, the names and whether the files are encrypted.
// Every count is bounded and every read stays inside the header's bytes.
import { u64, utf16le } from './bytes.js';
import { inspectName } from './names.js';

export const SEVENZIP_LIMITS = { header: 16 * 1024 * 1024, folders: 4096, coders: 64, files: 100000, kept: 500 };

const SIG = [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c];
const AES = '06f10701';
const ID = { end: 0x00, header: 0x01, archiveProps: 0x02, additional: 0x03, main: 0x04, files: 0x05, packInfo: 0x06, unpackInfo: 0x07, subStreams: 0x08, size: 0x09, crc: 0x0a, folder: 0x0b, unpackSize: 0x0c, numUnpack: 0x0d, emptyStream: 0x0e, name: 0x11, encodedHeader: 0x17, dummy: 0x19 };

class Bad extends Error {}

/** A cursor over the header's bytes; reading past the end throws Bad, which ends the parse. */
class Cursor {
  constructor(/** @type {Uint8Array} */ b) {
    this.b = b;
    this.p = 0;
  }
  byte() {
    if (this.p >= this.b.length) throw new Bad('cut');
    return this.b[this.p++];
  }
  /** 7z's variable-length number: the first byte's high bits say how many bytes follow. */
  num() {
    const first = this.byte();
    let mask = 0x80;
    let value = 0;
    for (let i = 0; i < 8; i++) {
      if ((first & mask) === 0) return value + (first & (mask - 1)) * 2 ** (8 * i);
      value += this.byte() * 2 ** (8 * i);
      mask >>= 1;
    }
    return value;
  }
  skip(/** @type {number} */ n) {
    if (!(n >= 0) || this.p + n > this.b.length) throw new Bad('cut');
    this.p += n;
  }
  bytes(/** @type {number} */ n) {
    const start = this.p;
    this.skip(n);
    return this.b.subarray(start, start + n);
  }
}

/** A bit vector of n bits, high bit first, as 7z writes them; with "all defined" first when `allFlag`. */
function bits(/** @type {Cursor} */ c, /** @type {number} */ n, allFlag = false) {
  if (allFlag && c.byte() !== 0) return new Array(n).fill(true);
  const out = [];
  let byte = 0;
  for (let i = 0; i < n; i++) {
    if (i % 8 === 0) byte = c.byte();
    out.push((byte & (0x80 >> i % 8)) !== 0);
  }
  return out;
}

/** PackInfo, CodersInfo (the folders and their coders) and SubStreamsInfo; returns the coder ids and stream counts. */
function streamsInfo(/** @type {Cursor} */ c) {
  const info = { coders: /** @type {string[]} */ ([]), folders: 0, streamsPerFolder: /** @type {number[]} */ ([]), outCounts: /** @type {number[]} */ ([]), folderCrc: /** @type {boolean[]} */ ([]) };
  for (let guard = 0; guard < 16; guard++) {
    const id = c.byte();
    if (id === ID.end) return info;
    if (id === ID.packInfo) {
      c.num(); // pack position
      const packs = c.num();
      if (packs > SEVENZIP_LIMITS.folders * 4) throw new Bad('too many streams');
      for (let g = 0; g < 8; g++) {
        const sub = c.byte();
        if (sub === ID.end) break;
        if (sub === ID.size) for (let i = 0; i < packs; i++) c.num();
        else if (sub === ID.crc) {
          const defined = bits(c, packs, true).filter(Boolean).length;
          c.skip(defined * 4);
        } else throw new Bad('pack info');
      }
    } else if (id === ID.unpackInfo) {
      if (c.byte() !== ID.folder) throw new Bad('folder');
      const folders = c.num();
      if (folders > SEVENZIP_LIMITS.folders) throw new Bad('too many folders');
      if (c.byte() !== 0) throw new Bad('external folders');
      info.folders = folders;
      for (let f = 0; f < folders; f++) {
        const coders = c.num();
        if (coders < 1 || coders > SEVENZIP_LIMITS.coders) throw new Bad('coders');
        let inTotal = 0;
        let outTotal = 0;
        for (let k = 0; k < coders; k++) {
          const flag = c.byte();
          const idBytes = c.bytes(flag & 0x0f);
          info.coders.push([...idBytes].map((x) => x.toString(16).padStart(2, '0')).join(''));
          let ins = 1;
          let outs = 1;
          if (flag & 0x10) {
            ins = c.num();
            outs = c.num();
            if (ins > 32 || outs > 32) throw new Bad('streams');
          }
          inTotal += ins;
          outTotal += outs;
          if (flag & 0x20) c.skip(c.num());
        }
        const pairs = outTotal - 1;
        for (let i = 0; i < pairs; i++) c.num(), c.num();
        const packed = inTotal - pairs;
        if (packed > 1) for (let i = 0; i < packed; i++) c.num();
        info.outCounts.push(outTotal);
      }
      if (c.byte() !== ID.unpackSize) throw new Bad('unpack sizes');
      for (const outs of info.outCounts) for (let i = 0; i < outs; i++) c.num();
      for (let g = 0; g < 8; g++) {
        const sub = c.byte();
        if (sub === ID.end) break;
        if (sub === ID.crc) {
          info.folderCrc = bits(c, folders, true);
          c.skip(info.folderCrc.filter(Boolean).length * 4);
        } else throw new Bad('unpack info');
      }
    } else if (id === ID.subStreams) {
      info.streamsPerFolder = new Array(info.folders).fill(1);
      for (let g = 0; g < 8; g++) {
        const sub = c.byte();
        if (sub === ID.end) break;
        if (sub === ID.numUnpack) for (let f = 0; f < info.folders; f++) info.streamsPerFolder[f] = c.num();
        else if (sub === ID.size) for (const n of info.streamsPerFolder) for (let i = 1; i < n; i++) c.num();
        else if (sub === ID.crc) {
          // CRCs of the streams whose CRC is not known yet: all but the single stream of a folder that has its own CRC.
          const total = info.streamsPerFolder.reduce((a, n, f) => a + (n === 1 && info.folderCrc[f] ? 0 : n), 0);
          if (total > SEVENZIP_LIMITS.files * 4) throw new Bad('too many streams');
          c.skip(bits(c, total, true).filter(Boolean).length * 4);
        } else throw new Bad('substreams');
      }
    } else throw new Bad('streams info');
  }
  throw new Bad('streams info');
}

/**
 * @param {{ size: number, read: (offset: number, length: number) => Promise<Uint8Array> }} reader
 * @param {number} base where the archive starts (0, or after a self-extracting program)
 */
export async function read7z(reader, base = 0) {
  const out = {
    format: '7z',
    ok: false,
    problem: /** @type {string | null} */ (null),
    namesHidden: false,
    /** true: the files are encrypted; false: they are not; null: cannot tell without unpacking the list. */
    encrypted: /** @type {boolean | null} */ (null),
    listReadable: false,
    read: 0,
    entries: /** @type {any[]} */ ([]),
    counts: { files: 0, dirs: 0, encrypted: 0, program: 0, script: 0, shortcut: 0, installer: 0, archive: 0, disk: 0, other: 0 },
  };
  const size = reader.size;
  const start = await reader.read(base, 32);
  if (start.length < 32 || !SIG.every((v, i) => start[i] === v)) {
    out.problem = 'not-7z';
    return out;
  }
  const nextAt = u64(start, 12) ?? Infinity;
  const nextSize = u64(start, 20) ?? Infinity;
  const at = base + 32 + nextAt;
  if (!(nextSize > 0) || nextSize > SEVENZIP_LIMITS.header || !(at + nextSize <= size)) {
    out.problem = nextSize > SEVENZIP_LIMITS.header && at + nextSize <= size ? 'header-too-big' : 'cut';
    return out;
  }
  const c = new Cursor(await reader.read(at, nextSize));
  try {
    const kind = c.byte();
    if (kind === ID.encodedHeader) {
      // The list is packed (and maybe encrypted) like a file: only its coders can be read.
      const info = streamsInfo(c);
      if (info.coders.includes(AES)) {
        out.namesHidden = true;
        out.encrypted = true;
      } else out.problem = 'list-packed';
      out.ok = true;
      return out;
    }
    if (kind !== ID.header) throw new Bad('header');
    let coders = /** @type {string[]} */ ([]);
    for (let guard = 0; guard < 8; guard++) {
      const id = c.byte();
      if (id === ID.end) break;
      if (id === ID.archiveProps) {
        for (let g = 0; g < 64; g++) {
          const t = c.byte();
          if (t === 0) break;
          c.skip(c.num());
        }
      } else if (id === ID.additional || id === ID.main) {
        const info = streamsInfo(c);
        if (id === ID.main) coders = info.coders;
      } else if (id === ID.files) {
        const files = c.num();
        if (files > SEVENZIP_LIMITS.files) throw new Bad('too many files');
        let names = /** @type {string[]} */ ([]);
        let empty = /** @type {boolean[]} */ ([]);
        for (let g = 0; g < 64; g++) {
          const type = c.byte();
          if (type === ID.end) break;
          const length = c.num();
          const body = new Cursor(c.bytes(length));
          if (type === ID.name) {
            if (body.byte() !== 0) continue; // names stored elsewhere: not read
            names = utf16le(body.b.subarray(1)).split('\0').slice(0, files);
          } else if (type === ID.emptyStream) {
            empty = bits(body, files);
          }
        }
        out.listReadable = names.length > 0;
        const locked = coders.includes(AES);
        for (let i = 0; i < names.length; i++) {
          const name = names[i];
          const dir = empty[i] === true && !/\.[^\\/.]+$/.test(name);
          out.read++;
          if (dir) {
            out.counts.dirs++;
            continue;
          }
          out.counts.files++;
          const info = inspectName(name);
          const encrypted = locked && empty[i] !== true;
          if (encrypted) out.counts.encrypted++;
          out.counts[['program', 'script', 'shortcut', 'installer', 'archive', 'disk'].includes(info.family) ? info.family : 'other']++;
          const signs = info.signs.map((s) => s.id);
          if (/(^|[\\/])\.\.([\\/]|$)/.test(name) || /^([a-z]:|[\\/])/i.test(name)) signs.push('outside');
          if (out.entries.length < SEVENZIP_LIMITS.kept) out.entries.push({ name, size: null, packed: null, encrypted, family: info.family, ext: info.ext, signs });
        }
      } else throw new Bad('header part');
    }
    out.encrypted = coders.includes(AES);
    out.ok = true;
  } catch (e) {
    if (!(e instanceof Bad)) throw e;
    out.problem = 'unreadable';
  }
  return out;
}
