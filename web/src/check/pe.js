// The headers of a Windows program (PE: .exe, .dll, .scr…), read without running or loading it (/check): 32 or
// 64-bit, .NET or native, its sections (names, sizes; scan.js measures their entropy as it reads the file), whether
// it carries a signature block, and how much data follows the program (the overlay). Every count and offset comes
// from the file, so each one is checked against the file's size and fixed limits before it is used.
import { cstr, latin1, startsWith, u16, u32 } from './bytes.js';

export const PE_LIMITS = {
  /** The PE header must start in the first 16 MB (it is at about 0x80 to 0x400 in real programs). */
  headerAt: 16 * 1024 * 1024,
  /** The Windows loader takes up to 96 sections; more are counted, not listed. */
  sections: 96,
};

const MACHINES = { 0x14c: 'x86', 0x8664: 'x64', 0xaa64: 'ARM64', 0x1c4: 'ARM', 0x200: 'IA-64', 0xebc: 'EFI' };
const SUBSYSTEMS = { 1: 'native', 2: 'gui', 3: 'console', 9: 'ce', 10: 'efi', 11: 'efi', 12: 'efi', 13: 'efi', 14: 'xbox', 16: 'boot' };

/** Section names that packers and protectors leave behind, and installers that carry their files after the program. */
const PACKERS = [
  [/^UPX\d?$|^UPX!$/i, 'UPX'],
  [/^\.aspack$|^\.adata$/i, 'ASPack'],
  [/^\.MPRESS\d$/i, 'MPRESS'],
  [/^\.themida$|^\.winlice$/i, 'Themida'],
  [/^\.vmp\d$/i, 'VMProtect'],
  [/^\.enigma\d$/i, 'Enigma'],
  [/^\.petite$/i, 'Petite'],
  [/^\.nsp\d$/i, 'NsPack'],
  [/^\.ndata$/i, 'NSIS'],
];

/** What the data after the program starts with, when it is a known archive or installer. */
function overlayKind(/** @type {Uint8Array} */ b) {
  if (startsWith(b, [0x50, 0x4b, 0x03, 0x04])) return 'zip';
  if (startsWith(b, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07])) return 'rar';
  if (startsWith(b, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return '7z';
  if (startsWith(b, [0x4d, 0x53, 0x43, 0x46])) return 'cab';
  const text = latin1(b, 0, Math.min(b.length, 64));
  if (text.includes('NullsoftInst')) return 'nsis';
  if (text.startsWith('rDlPtS') || text.startsWith('zlb\x1a') || text.includes('Inno Setup')) return 'inno';
  return null;
}

/**
 * @param {{ size: number, read: (offset: number, length: number) => Promise<Uint8Array> }} reader
 * @param {Uint8Array} head the first bytes of the file (at least the DOS header)
 */
export async function readPe(reader, head) {
  const size = reader.size;
  const out = {
    ok: false,
    problem: /** @type {string | null} */ (null),
    bits: 0,
    machine: '',
    dotnet: false,
    dll: false,
    subsystem: '',
    declaredSections: 0,
    sections: /** @type {{ name: string, rawAt: number, rawSize: number, virtualSize: number, exec: boolean, write: boolean, entropy: number | null }[]} */ ([]),
    headersEnd: 0,
    dataEnd: 0,
    overlay: /** @type {{ at: number, size: number, kind: string | null, entropy: number | null } | null} */ (null),
    signature: /** @type {{ at: number, size: number, looksValid: boolean, inOverlay: boolean } | null} */ (null),
    packer: /** @type {string | null} */ (null),
  };
  const lfanew = u32(head, 0x3c);
  if (lfanew === undefined || lfanew < 0x40 || lfanew > PE_LIMITS.headerAt || lfanew + 24 > size) {
    out.problem = 'no-pe';
    return out;
  }
  // The NT headers and the section table: at most 24 + 64 KB of optional header + 96 × 40 bytes.
  const nt = await reader.read(lfanew, Math.min(size - lfanew, 24 + 0x10000 + PE_LIMITS.sections * 40));
  if (!startsWith(nt, [0x50, 0x45, 0, 0])) {
    out.problem = 'no-pe';
    return out;
  }
  const machine = u16(nt, 4) ?? 0;
  const count = u16(nt, 6) ?? 0;
  const optSize = u16(nt, 20) ?? 0;
  const characteristics = u16(nt, 22) ?? 0;
  out.machine = MACHINES[machine] ?? `0x${machine.toString(16)}`;
  out.dll = (characteristics & 0x2000) !== 0;
  out.declaredSections = count;
  const opt = 24;
  const magic = u16(nt, opt) ?? 0;
  if (magic !== 0x10b && magic !== 0x20b) {
    out.problem = 'bad-optional-header';
    return out;
  }
  out.bits = magic === 0x20b ? 64 : 32;
  out.subsystem = SUBSYSTEMS[u16(nt, opt + 68) ?? 0] ?? 'other';
  out.headersEnd = Math.min(u32(nt, opt + 60) ?? 0, size);
  const dirCount = Math.min(u32(nt, opt + (out.bits === 64 ? 108 : 92)) ?? 0, 16);
  const dirs = opt + (out.bits === 64 ? 112 : 96);
  /** Data directory i, if the header has it. */
  const dir = (i) => (i < dirCount && dirs + i * 8 + 8 <= opt + optSize ? { va: u32(nt, dirs + i * 8) ?? 0, size: u32(nt, dirs + i * 8 + 4) ?? 0 } : { va: 0, size: 0 });
  // Directory 14 is the .NET runtime header: a .NET program (C#, VB.NET) has one.
  const clr = dir(14);
  out.dotnet = clr.va !== 0 && clr.size >= 0x48;
  // Sections.
  const table = opt + optSize;
  let dataEnd = out.headersEnd;
  for (let i = 0; i < Math.min(count, PE_LIMITS.sections); i++) {
    const s = table + i * 40;
    if (s + 40 > nt.length) break;
    const rawSize = u32(nt, s + 16) ?? 0;
    const rawAt = u32(nt, s + 20) ?? 0;
    const flags = u32(nt, s + 36) ?? 0;
    const name = cstr(nt, s, 8).replace(/[^\x20-\x7e]/g, '?');
    // The part of the file the section really covers (a hostile header may point past the end).
    const at = Math.min(rawAt, size);
    const len = rawSize > 0 ? Math.min(rawSize, size - at) : 0;
    out.sections.push({ name, rawAt: at, rawSize: len, virtualSize: u32(nt, s + 8) ?? 0, exec: (flags & 0x20000020) !== 0, write: (flags & 0x80000000) !== 0, entropy: null });
    if (len > 0) dataEnd = Math.max(dataEnd, at + len);
    if (!out.packer) for (const [re, packer] of PACKERS) if (re.test(name)) out.packer = /** @type {string} */ (packer);
  }
  out.dataEnd = dataEnd;
  // Directory 4 is the signature block (Authenticode): its "address" is an offset in the file, usually at the end.
  const sec = dir(4);
  if (sec.va > 0 && sec.size >= 8 && sec.va + sec.size <= size) {
    const cert = await reader.read(sec.va, 8);
    out.signature = {
      at: sec.va,
      size: sec.size,
      // WIN_CERTIFICATE: length, revision 2.0, type PKCS#7 signed data.
      looksValid: (u32(cert, 0) ?? 0) <= sec.size && u16(cert, 4) === 0x0200 && u16(cert, 6) === 0x0002,
      inOverlay: sec.va >= dataEnd,
    };
  }
  if (dataEnd < size) {
    const first = await reader.read(dataEnd, Math.min(64, size - dataEnd));
    out.overlay = { at: dataEnd, size: size - dataEnd, kind: overlayKind(first), entropy: null };
  }
  out.ok = true;
  return out;
}

/** The parts of the file whose entropy scan.js measures: each section with data, and the overlay. */
export function peRegions(/** @type {Awaited<ReturnType<typeof readPe>>} */ pe) {
  const regions = pe.sections.map((s, i) => ({ key: `s${i}`, start: s.rawAt, end: s.rawAt + s.rawSize })).filter((r) => r.end > r.start);
  if (pe.overlay) regions.push({ key: 'overlay', start: pe.overlay.at, end: pe.overlay.at + pe.overlay.size });
  return regions;
}
