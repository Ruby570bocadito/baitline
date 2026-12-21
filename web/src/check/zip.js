// The list of files of a ZIP, read from its central directory at the end of the file, without extracting anything
// (/check): names, sizes, which entries are locked with a password, and what kind of file each one is. Nothing is
// decompressed or decrypted. A cut or hostile archive is read as far as it holds together, within fixed limits.
import { cp437, u16, u32, u64, utf8 } from './bytes.js';
import { inspectName } from './names.js';

export const ZIP_LIMITS = {
  /** The most bytes of central directory read (about 300,000 entries of short names). */
  directory: 32 * 1024 * 1024,
  /** The most entries read; the rest are counted from the directory's own total. */
  entries: 20000,
  /** The most entries kept in the report (the page lists these). */
  kept: 500,
};

const SIG_EOCD = 0x06054b50;
const SIG_EOCD64 = 0x06064b50;
const SIG_LOCATOR64 = 0x07064b50;
const SIG_CENTRAL = 0x02014b50;

/** Compression methods by number, for the report. */
const METHODS = { 0: 'stored', 1: 'shrunk', 6: 'imploded', 8: 'deflate', 9: 'deflate64', 12: 'bzip2', 14: 'lzma', 93: 'zstd', 95: 'xz', 96: 'jpeg', 97: 'wavpack', 98: 'ppmd', 99: 'aes' };

/** The end-of-central-directory record in the last 64 KB: the one closest to the end whose comment ends the file
 *  (or, in a file with junk after it, the last one that fits). -1 if none. Linear in the bytes looked at. */
function findEnd(/** @type {Uint8Array} */ tail) {
  let loose = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail[i] !== 0x50 || tail[i + 1] !== 0x4b || tail[i + 2] !== 5 || tail[i + 3] !== 6) continue;
    const end = i + 22 + (u16(tail, i + 20) ?? 0);
    if (end === tail.length) return i;
    if (end <= tail.length && loose < 0) loose = i;
  }
  return loose;
}

/**
 * Reads the central directory of the ZIP in `reader` (an object with `size` and `read(offset, length)`), whose
 * end-of-central-directory record is in the last 64 KB of the file.
 * @param {{ size: number, read: (offset: number, length: number) => Promise<Uint8Array> }} reader
 */
export async function readZip(reader) {
  const size = reader.size;
  const out = {
    format: 'zip',
    ok: false,
    problem: /** @type {string | null} */ (null),
    declared: 0,
    read: 0,
    entries: /** @type {any[]} */ ([]),
    counts: { files: 0, dirs: 0, encrypted: 0, program: 0, script: 0, shortcut: 0, installer: 0, archive: 0, disk: 0, other: 0 },
    namesHidden: false,
    comment: '',
    unpacked: 0,
    prefix: 0,
  };
  const tailLen = Math.min(size, 22 + 0xffff);
  const tailAt = size - tailLen;
  const tail = await reader.read(tailAt, tailLen);
  const at = findEnd(tail);
  if (at < 0) {
    out.problem = 'no-directory';
    return out;
  }
  const endAt = tailAt + at;
  let total = u16(tail, at + 10) ?? 0;
  let dirSize = u32(tail, at + 12) ?? 0;
  let dirAt = u32(tail, at + 16) ?? 0;
  const commentLen = u16(tail, at + 20) ?? 0;
  out.comment = cp437(tail.subarray(at + 22, Math.min(tail.length, at + 22 + Math.min(commentLen, 2000))));
  let recordAt = endAt; // where the directory must end (the ZIP64 record sits between them)
  if (total === 0xffff || dirSize === 0xffffffff || dirAt === 0xffffffff) {
    // ZIP64: the locator just before the record points at the 64-bit record with the real numbers.
    const loc = endAt >= 20 ? await reader.read(endAt - 20, 20) : new Uint8Array(0);
    if (u32(loc, 0) === SIG_LOCATOR64) {
      const at64 = u64(loc, 8) ?? Infinity;
      if (at64 + 56 <= endAt) {
        const rec = await reader.read(at64, 56);
        if (u32(rec, 0) === SIG_EOCD64) {
          total = u64(rec, 32) ?? 0;
          dirSize = u64(rec, 40) ?? 0;
          dirAt = u64(rec, 48) ?? 0;
          recordAt = at64;
        }
      }
    }
  }
  out.declared = total;
  if (dirSize > recordAt) {
    out.problem = 'bad-directory';
    return out;
  }
  // A ZIP glued after other data (a self-extracting program, or a junk prefix) has offsets counted from its own start:
  // the directory then really starts right before its end record.
  let start = dirAt;
  const probe = start + 4 <= size ? await reader.read(start, 4) : new Uint8Array(0);
  if (u32(probe, 0) !== SIG_CENTRAL && total > 0) {
    start = recordAt - dirSize;
    const again = start >= 0 ? await reader.read(start, 4) : new Uint8Array(0);
    if (u32(again, 0) !== SIG_CENTRAL) {
      out.problem = 'bad-directory';
      return out;
    }
    out.prefix = start - dirAt;
  }
  const length = Math.min(dirSize, ZIP_LIMITS.directory, Math.max(0, size - start));
  const dir = await reader.read(start, length);
  let p = 0;
  while (out.read < Math.min(total, ZIP_LIMITS.entries) && p + 46 <= dir.length && u32(dir, p) === SIG_CENTRAL) {
    const flags = u16(dir, p + 8) ?? 0;
    let method = u16(dir, p + 10) ?? 0;
    let packed = u32(dir, p + 20) ?? 0;
    let unpacked = u32(dir, p + 24) ?? 0;
    const nameLen = u16(dir, p + 28) ?? 0;
    const extraLen = u16(dir, p + 30) ?? 0;
    const commentLen = u16(dir, p + 32) ?? 0;
    const external = u32(dir, p + 38) ?? 0;
    let localAt = u32(dir, p + 42) ?? 0;
    const next = p + 46 + nameLen + extraLen + commentLen;
    if (next > dir.length) break; // cut short: keep what was read
    const rawName = dir.subarray(p + 46, p + 46 + nameLen);
    let name = flags & 0x0800 ? utf8(rawName) : cp437(rawName);
    let aes = false;
    // Extra fields: ZIP64 sizes, the Unicode name some tools add, and WinZip's AES record.
    for (let e = p + 46 + nameLen, end = e + extraLen; e + 4 <= end; ) {
      const id = u16(dir, e) ?? 0;
      const len = u16(dir, e + 2) ?? 0;
      const data = e + 4;
      if (data + len > end) break;
      if (id === 0x0001) {
        let q = data;
        if (unpacked === 0xffffffff && q + 8 <= data + len) (unpacked = u64(dir, q) ?? unpacked), (q += 8);
        if (packed === 0xffffffff && q + 8 <= data + len) (packed = u64(dir, q) ?? packed), (q += 8);
        if (localAt === 0xffffffff && q + 8 <= data + len) localAt = u64(dir, q) ?? localAt;
      } else if (id === 0x7075 && len > 5 && dir[data] === 1) {
        name = utf8(dir.subarray(data + 5, data + len));
      } else if (id === 0x9901 && len >= 7) {
        aes = true;
        method = u16(dir, data + 5) ?? method;
      }
      e = data + len;
    }
    const encrypted = (flags & 0x0001) !== 0 || aes || (u16(dir, p + 10) ?? 0) === 99;
    // A folder: a name ending in a slash, or the MS-DOS directory attribute with nothing in it.
    const isDir = /[\\/]$/.test(name) || ((external & 0x10) !== 0 && unpacked === 0);
    out.read++;
    out.unpacked += Number.isFinite(unpacked) ? unpacked : 0;
    if (isDir) out.counts.dirs++;
    else {
      out.counts.files++;
      const info = inspectName(name);
      /** @type {any} */
      const entry = {
        name,
        size: unpacked,
        packed,
        encrypted,
        method: METHODS[method] ?? `#${method}`,
        family: info.family,
        ext: info.ext,
        signs: info.signs.map((s) => s.id),
      };
      // ../../Startup/x.exe or C:\…: a name that would be written outside the folder it is extracted to.
      if (/(^|[\\/])\.\.([\\/]|$)/.test(name) || /^([a-z]:|[\\/])/i.test(name)) entry.signs.push('outside');
      // A program much bigger unpacked than packed: filler that compresses to nothing (the inflated-file trick).
      if (['program', 'script', 'installer'].includes(info.family) && unpacked >= 100 * 1024 * 1024 && unpacked >= 20 * Math.max(packed, 1)) entry.signs.push('inflated');
      // Where an archive inside starts, so nested.js can list it (counted from the start of the file).
      if (info.family === 'archive') entry.at = localAt + out.prefix;
      if (encrypted) out.counts.encrypted++;
      out.counts[['program', 'script', 'shortcut', 'installer', 'archive', 'disk'].includes(info.family) ? info.family : 'other']++;
      if (out.entries.length < ZIP_LIMITS.kept) out.entries.push(entry);
    }
    p = next;
  }
  // PKWARE's strong encryption can hide the central directory itself (flag bit 13 of the first local header): then
  // the names above are placeholders. Rare, but worth saying.
  if (out.prefix >= 0 && out.prefix + 30 <= size) {
    const first = await reader.read(out.prefix, 30);
    if (u32(first, 0) === 0x04034b50 && ((u16(first, 6) ?? 0) & 0x2000) !== 0) out.namesHidden = true;
  }
  out.ok = out.read > 0 || total === 0;
  if (out.read < total) out.problem = out.read >= ZIP_LIMITS.entries ? 'too-many' : 'cut';
  return out;
}
