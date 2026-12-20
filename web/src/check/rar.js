// The headers of a RAR archive (versions 4 and 5), read without extracting (/check). RAR keeps a header in front of
// each file, so the list is read by hopping from header to header over the packed data. Whether the archive is locked
// shows in the headers: RAR 5 puts an encryption header first when even the names are encrypted, and marks each
// encrypted file with an encryption record; RAR 4 has a flag for each. Every hop must move forward, within the file
// and a fixed number of headers.
import { latin1, startsWith, u16, u32, utf8 } from './bytes.js';
import { inspectName } from './names.js';

export const RAR_LIMITS = { headers: 5000, kept: 500, headerBytes: 64 * 1024 };

const SIG4 = [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00];
const SIG5 = [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00];

/** A RAR 5 variable-length number: 7 bits per byte, low first; [value, bytes used] or null if cut or too long. */
function vint(/** @type {Uint8Array} */ b, /** @type {number} */ o) {
  let value = 0;
  let mul = 1;
  for (let i = 0; i < 10 && o + i < b.length; i++) {
    const c = b[o + i];
    value += (c & 0x7f) * mul;
    mul *= 128;
    if (!(c & 0x80)) return [value, i + 1];
  }
  return null;
}

function emptyResult(/** @type {number} */ version) {
  return {
    format: 'rar',
    version,
    ok: false,
    problem: /** @type {string | null} */ (null),
    namesHidden: false,
    solid: false,
    read: 0,
    entries: /** @type {any[]} */ ([]),
    counts: { files: 0, dirs: 0, encrypted: 0, program: 0, script: 0, shortcut: 0, installer: 0, archive: 0, disk: 0, other: 0 },
  };
}

function add(out, { name, size, packed, encrypted, dir }) {
  out.read++;
  if (dir) {
    out.counts.dirs++;
    return;
  }
  out.counts.files++;
  const info = inspectName(name);
  if (encrypted) out.counts.encrypted++;
  out.counts[['program', 'script', 'shortcut', 'installer', 'archive', 'disk'].includes(info.family) ? info.family : 'other']++;
  const signs = info.signs.map((s) => s.id);
  if (/(^|[\\/])\.\.([\\/]|$)/.test(name) || /^([a-z]:|[\\/])/i.test(name)) signs.push('outside');
  if (['program', 'script', 'installer'].includes(info.family) && size >= 100 * 1024 * 1024 && size >= 20 * Math.max(packed, 1)) signs.push('inflated');
  if (out.entries.length < RAR_LIMITS.kept) out.entries.push({ name, size, packed, encrypted, family: info.family, ext: info.ext, signs });
}

/**
 * @param {{ size: number, read: (offset: number, length: number) => Promise<Uint8Array> }} reader
 * @param {number} base where the archive starts (0, or after a self-extracting program)
 */
export async function readRar(reader, base = 0) {
  const sig = await reader.read(base, 8);
  if (startsWith(sig, SIG5)) return readRar5(reader, base + 8);
  if (startsWith(sig, SIG4)) return readRar4(reader, base + 7);
  const out = emptyResult(0);
  out.problem = 'not-rar';
  return out;
}

async function readRar5(reader, start) {
  const out = emptyResult(5);
  const size = reader.size;
  let pos = start;
  for (let n = 0; n < RAR_LIMITS.headers && pos + 7 <= size; n++) {
    // A small read first: most headers are a few dozen bytes; a longer one is read again in full.
    let b = await reader.read(pos, Math.min(1024, size - pos));
    const hs = vint(b, 4);
    if (!hs) break;
    const [headerSize, hsLen] = hs;
    const body = 4 + hsLen; // the header type starts here
    const end = body + headerSize;
    if (headerSize < 2 || end > RAR_LIMITS.headerBytes || pos + end > size) break;
    if (end > b.length) b = await reader.read(pos, end);
    const t = vint(b, body);
    if (!t) break;
    const [type, tLen] = t;
    let p = body + tLen;
    const f = vint(b, p);
    if (!f) break;
    const [flags, fLen] = f;
    p += fLen;
    let extraSize = 0;
    let dataSize = 0;
    if (flags & 0x0001) {
      const v = vint(b, p);
      if (!v) break;
      [extraSize] = v;
      p += v[1];
    }
    if (flags & 0x0002) {
      const v = vint(b, p);
      if (!v) break;
      [dataSize] = v;
      p += v[1];
    }
    if (type === 4) {
      // The archive encryption header: everything after it, names included, is encrypted.
      out.namesHidden = true;
      out.ok = true;
      return out;
    }
    if (type === 1) {
      const a = vint(b, p);
      if (a) out.solid = (a[0] & 0x0004) !== 0;
    } else if (type === 2) {
      // File header: file flags, unpacked size, attributes, [mtime], [CRC], compression, host OS, name length, name.
      const fields = [];
      let q = p;
      let bad = false;
      for (let i = 0; i < 3; i++) {
        const v = vint(b, q);
        if (!v) {
          bad = true;
          break;
        }
        fields.push(v[0]);
        q += v[1];
      }
      if (bad) break;
      const [fileFlags, unpacked] = fields;
      if (fileFlags & 0x0002) q += 4;
      if (fileFlags & 0x0004) q += 4;
      const rest = [];
      for (let i = 0; i < 3; i++) {
        const v = vint(b, q);
        if (!v) {
          bad = true;
          break;
        }
        rest.push(v[0]);
        q += v[1];
      }
      if (bad) break;
      const nameLen = rest[2];
      if (q + nameLen > end) break;
      const name = utf8(b.subarray(q, q + nameLen));
      // The extra area, at the end of the header: an encryption record (type 1) marks a locked file.
      let encrypted = false;
      for (let e = end - extraSize, m = 0; e < end && m < 64; m++) {
        const rs = vint(b, e);
        if (!rs || rs[0] === 0) break;
        const rt = vint(b, e + rs[1]);
        if (!rt) break;
        if (rt[0] === 1) encrypted = true;
        e += rs[1] + rs[0];
      }
      add(out, { name, size: unpacked, packed: dataSize, encrypted, dir: (fileFlags & 0x0001) !== 0 });
    } else if (type === 5) {
      out.ok = true;
      return out;
    }
    const next = pos + end + dataSize;
    if (!(next > pos)) break;
    pos = next;
  }
  out.ok = out.read > 0;
  if (!out.ok) out.problem = 'cut';
  return out;
}

async function readRar4(reader, start) {
  const out = emptyResult(4);
  const size = reader.size;
  let pos = start;
  for (let n = 0; n < RAR_LIMITS.headers && pos + 7 <= size; n++) {
    let b = await reader.read(pos, Math.min(1024, size - pos));
    const type = b[2];
    const flags = u16(b, 3) ?? 0;
    const headSize = u16(b, 5) ?? 0;
    if (headSize < 7 || pos + headSize > size) break;
    if (headSize > b.length) b = await reader.read(pos, headSize);
    let addSize = flags & 0x8000 ? (u32(b, 7) ?? 0) : 0;
    if (type === 0x73) {
      out.solid = (flags & 0x0008) !== 0;
      // MHD_PASSWORD: the headers that follow are encrypted, names included.
      if (flags & 0x0080) {
        out.namesHidden = true;
        out.ok = true;
        return out;
      }
    } else if (type === 0x74) {
      if (headSize < 32) break;
      const packedLow = u32(b, 7) ?? 0;
      const unpackedLow = u32(b, 11) ?? 0;
      const nameLen = u16(b, 26) ?? 0;
      let nameAt = 32;
      let packedHigh = 0;
      let unpackedHigh = 0;
      if (flags & 0x0100) {
        packedHigh = u32(b, 32) ?? 0;
        unpackedHigh = u32(b, 36) ?? 0;
        nameAt = 40;
      }
      if (nameAt + nameLen > headSize) break;
      const raw = b.subarray(nameAt, nameAt + nameLen);
      // With the Unicode flag the name is "ASCII name\0encoded Unicode": the first part keeps the extension.
      const zero = raw.indexOf(0);
      const name = flags & 0x0200 ? (zero >= 0 ? latin1(raw, 0, zero) : utf8(raw)) : latin1(raw);
      const packed = packedHigh * 0x100000000 + packedLow;
      addSize = packed;
      add(out, { name, size: unpackedHigh * 0x100000000 + unpackedLow, packed, encrypted: (flags & 0x0004) !== 0, dir: (flags & 0x00e0) === 0x00e0 });
    } else if (type === 0x7b) {
      out.ok = true;
      return out;
    } else if (type < 0x72 || type > 0x7b) {
      break;
    }
    const next = pos + headSize + addSize;
    if (!(next > pos)) break;
    pos = next;
  }
  out.ok = out.read > 0;
  if (!out.ok) out.problem = 'cut';
  return out;
}
