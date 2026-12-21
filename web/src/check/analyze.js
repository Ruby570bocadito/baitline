// The whole check of one file (/check), the same in the page's worker and in the tests: what the name says, what the
// first bytes say, the structure of the format (program headers, an archive's list of files, a shortcut's command),
// then one pass over every byte (fingerprint, filler, entropy, indicator words). Nothing is executed, unpacked,
// decrypted or sent anywhere: the reader only hands over bytes. The report is plain data (numbers, strings, arrays),
// so the worker can post it to the page; summary.js and text.js turn it into words.
import { buildsInArchive, buildsOf, findPyInstaller } from './build.js';
import { indicatorsFor } from './indicators.js';
import { LNK_LIMITS, readLnk, shownCommand } from './lnk.js';
import { TYPES, sniff } from './magic.js';
import { EXT, inspectName } from './names.js';
import { readNested } from './nested.js';
import { readOle } from './ole.js';
import { peRegions, readPe } from './pe.js';
import { readRar } from './rar.js';
import { scanFile } from './scan.js';
import { sha256Hex } from './sha256.js';
import { read7z } from './sevenzip.js';
import { utf16le, utf8 } from './bytes.js';
import { readZip } from './zip.js';

export const LIMITS = {
  /** The largest file fingerprinted and scanned: 1 GB. Bigger files get the checks that read only their headers. */
  maxBytes: 1024 * 1024 * 1024,
  head: 64 * 1024,
};

/**
 * @typedef {{ size: number, read: (offset: number, length: number) => Promise<Uint8Array> }} Reader
 */

/** A reader over bytes already in memory (the tests, and small files). */
export function bytesReader(/** @type {Uint8Array} */ bytes) {
  return { size: bytes.length, read: async (/** @type {number} */ at, /** @type {number} */ n) => bytes.subarray(Math.max(0, at), Math.max(0, Math.min(bytes.length, at + n))) };
}

/** Extensions that promise no particular format (a raw .img disk has no mark at its start either). */
const GENERIC_EXTS = ['bin', 'dat', 'data', 'out', 'run', 'img', 'raw', 'tmp'];
const OFFICE = ['docx', 'docm', 'xlsx', 'xlsm', 'pptx', 'pptm', 'odt', 'ods', 'odp', 'epub'];
const APP_PACKAGES = ['msix', 'appx', 'msixbundle', 'appxbundle'];

/** What the file is, all things considered: the type its bytes show, refined by its name where the bytes cannot tell
 *  (a script is text with a script's extension; a ZIP named .docx is a Word document). */
function kindOf(/** @type {{ id: string, family: string }} */ type, /** @type {ReturnType<typeof inspectName>} */ file, /** @type {any} */ ole) {
  const ext = file.ext;
  if (type.id === 'zip') {
    if (OFFICE.includes(ext)) return 'document';
    if (APP_PACKAGES.includes(ext)) return 'installer';
    if (ext === 'jar' || ext === 'apk') return 'program-other';
    return 'archive';
  }
  if (type.id === 'ole') return ole && ['msi', 'msp', 'mst'].includes(ole.kind) ? 'installer' : ole && ole.kind !== 'other' ? 'document' : file.family === 'installer' ? 'installer' : 'document';
  if (type.id === 'text' || type.id === 'html' || type.id === 'unknown') {
    if (EXT.script.includes(ext)) return 'script';
    if (ext === 'url' || ext === 'scf') return 'shortcut';
    return type.id === 'unknown' ? 'unknown' : 'text';
  }
  return type.family;
}

/** Whether the name's extension contradicts the bytes, and how much that matters. */
function mismatchOf(/** @type {{ id: string, family: string }} */ type, /** @type {ReturnType<typeof inspectName>} */ file, /** @type {string} */ kind) {
  const ext = file.ext;
  if (!ext || type.id === 'empty') return null;
  if (type.id === 'text' || type.id === 'html' || type.id === 'unknown') {
    // Text where the name promises a format that always has its own first bytes; not the catch-all extensions.
    if (GENERIC_EXTS.includes(ext)) return null;
    const binary = Object.entries(TYPES).find(([id, t]) => !['text', 'html', 'unknown', 'empty', 'mz', 'riff', 'rtf'].includes(id) && t.exts.includes(ext));
    return binary && !(type.id === 'html' && ['svg', 'xml'].includes(ext)) ? { claimed: ext, actual: type.id, level: 'warn' } : null;
  }
  if (TYPES[type.id]?.exts.includes(ext)) return null;
  if (type.id === 'ole' && file.family === 'installer') return null;
  const runs = ['program', 'installer', 'shortcut', 'script'].includes(kind);
  const harmless = ['media', 'document'].includes(kind) && ['media', 'document'].includes(file.family);
  return { claimed: ext, actual: type.id, level: runs ? 'danger' : harmless ? 'info' : 'warn' };
}

/**
 * Checks one file.
 * @param {Reader} reader
 * @param {{ name?: string, onProgress?: (done: number, total: number) => void, maxBytes?: number }} [options]
 */
export async function analyze(reader, { name = '', onProgress, maxBytes = LIMITS.maxBytes } = {}) {
  const started = Date.now();
  const size = reader.size;
  const file = inspectName(name);
  const head = await reader.read(0, Math.min(size, LIMITS.head));
  let type = sniff(head, size);
  const report = {
    version: 1,
    name,
    size,
    file,
    type: { id: /** @type {string} */ (type.id), family: type.family },
    kind: 'unknown',
    mismatch: /** @type {{ claimed: string, actual: string, level: string } | null} */ (null),
    pe: /** @type {Awaited<ReturnType<typeof readPe>> | null} */ (null),
    archive: /** @type {any} */ (null),
    /** The archives found inside the archive (stored ones are listed; compressed or locked ones are only named). */
    nested: /** @type {any[]} */ ([]),
    /** What built the program, where the evidence is solid: [{ id, detail? }]. */
    builds: /** @type {{ id: string, detail?: string }[]} */ ([]),
    sfx: false,
    lnk: /** @type {ReturnType<typeof readLnk> | null} */ (null),
    ole: /** @type {{ kind: string, clsid: string } | null} */ (null),
    preview: '',
    sha256: /** @type {string | null} */ (null),
    tooBig: size > maxBytes,
    maxBytes,
    padding: /** @type {{ repeatedBytes: number, zeroBytes: number, share: number, inOverlay: number } | null} */ (null),
    indicators: /** @type {{ id: string, word: string, count: number }[]} */ ([]),
    problems: /** @type {string[]} */ ([]),
    ms: 0,
  };
  // A parser that fails on a file nobody foresaw must not take the rest of the report with it.
  const safely = async (/** @type {string} */ label, /** @type {() => any} */ fn) => {
    try {
      return await fn();
    } catch {
      report.problems.push(label);
      return null;
    }
  };

  if (type.id === 'pe') {
    report.pe = await safely('pe', () => readPe(reader, head));
    if (report.pe && !report.pe.ok && report.pe.problem === 'no-pe') {
      type = { id: 'mz', family: 'program' };
      report.type = { id: 'mz', family: 'program' };
    }
    // An archive after the program: a self-extracting archive or an installer, whose list may be readable.
    const overlay = report.pe?.overlay;
    if (overlay?.kind === 'zip') report.archive = await safely('zip', () => readZip(reader));
    else if (overlay?.kind === 'rar') report.archive = await safely('rar', () => readRar(reader, overlay.at));
    else if (overlay?.kind === '7z') report.archive = await safely('7z', () => read7z(reader, overlay.at));
    report.sfx = !!overlay?.kind;
  } else if (type.id === 'zip') report.archive = await safely('zip', () => readZip(reader));
  else if (type.id === 'rar') report.archive = await safely('rar', () => readRar(reader, 0));
  else if (type.id === '7z') report.archive = await safely('7z', () => read7z(reader, 0));
  else if (type.id === 'lnk') report.lnk = await safely('lnk', async () => readLnk(size <= head.length ? head : await reader.read(0, Math.min(size, LNK_LIMITS.bytes))));
  else if (type.id === 'ole') report.ole = await safely('ole', () => readOle(reader, head));

  if (report.archive?.format === 'zip' && report.archive.ok) report.nested = (await safely('nested', () => readNested(reader, report.archive))) ?? [];
  report.kind = kindOf(type, file, report.ole);
  report.mismatch = mismatchOf(type, file, report.kind);
  // The first lines of a script or an internet shortcut, as text (links made unclickable).
  if (report.kind === 'script' || (report.kind === 'shortcut' && type.id !== 'lnk')) {
    const text = head[0] === 0xff && head[1] === 0xfe ? utf16le(head.subarray(2, 2402)) : utf8(head.subarray(0, 1200));
    report.preview = shownCommand(text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069\ufffd]/g, '·'));
  }

  /** @type {{ id: string, word: string, count: number }[]} */
  let hits = [];
  if (!report.tooBig && size > 0) {
    const pe = report.pe?.ok ? report.pe : null;
    const scan = await scanFile(reader, { regions: pe ? peRegions(pe) : [], onProgress, overlayAt: pe?.overlay?.at ?? Infinity });
    report.sha256 = scan.sha256;
    report.padding = { repeatedBytes: scan.repeatedBytes, zeroBytes: scan.zeroBlocks * 4096, share: size ? scan.repeatedBytes / size : 0, inOverlay: scan.repeatedInOverlay };
    if (pe) {
      pe.sections.forEach((s, i) => (s.entropy = scan.entropy[`s${i}`] ?? null));
      if (pe.overlay) pe.overlay.entropy = scan.entropy.overlay ?? null;
    }
    report.indicators = indicatorsFor(scan.hits, report.kind);
    hits = scan.hits;
  }
  if (report.pe?.ok) {
    const python = await safely('build', () => findPyInstaller(reader, report.pe.dataEnd));
    report.builds = buildsOf({ pe: report.pe, hits, python });
  } else if (report.archive) report.builds = buildsInArchive(report.archive);
  // An empty file has a fingerprint too (the same for every empty file).
  if (size === 0) report.sha256 = sha256Hex(new Uint8Array(0));
  report.ms = Date.now() - started;
  return report;
}
