// What a file really is, from its first bytes (its "magic number"), whatever its name says (/check). Only the first
// 64 KB are looked at; the parsers of each format (pe.js, zip.js, rar.js, sevenzip.js, lnk.js, ole.js) read the rest.
import { startsWith, u16, u32 } from './bytes.js';

/** Each type: its id, its family (as in names.js) and the extensions that are honest for it. */
export const TYPES = {
  pe: { family: 'program', exts: ['exe', 'dll', 'scr', 'sys', 'com', 'cpl', 'ocx', 'drv', 'efi', 'pif', 'mui', 'ax', 'node'] },
  mz: { family: 'program', exts: ['exe', 'com', 'dll'] },
  elf: { family: 'program-other', exts: ['', 'so', 'elf', 'bin', 'run', 'out'] },
  macho: { family: 'program-other', exts: ['', 'dylib', 'bundle', 'app'] },
  zip: { family: 'archive', exts: ['zip', 'jar', 'apk', 'xpi', 'crx', 'epub', 'docx', 'docm', 'xlsx', 'xlsm', 'pptx', 'pptm', 'odt', 'ods', 'odp', 'vsix', 'nupkg', 'msix', 'appx', 'msixbundle', 'appxbundle', 'ipa', 'kmz', '3mf', 'whl', 'aab', 'mcpack', 'mcworld', 'mrpack', 'cbz'] },
  rar: { family: 'archive', exts: ['rar', 'cbr'] },
  '7z': { family: 'archive', exts: ['7z'] },
  cab: { family: 'archive', exts: ['cab', 'msu'] },
  gzip: { family: 'archive', exts: ['gz', 'tgz'] },
  bzip2: { family: 'archive', exts: ['bz2', 'tbz2'] },
  xz: { family: 'archive', exts: ['xz', 'txz'] },
  zstd: { family: 'archive', exts: ['zst'] },
  tar: { family: 'archive', exts: ['tar'] },
  ole: { family: 'installer', exts: ['msi', 'msp', 'mst', 'doc', 'xls', 'ppt', 'msg', 'pub', 'vsd'] },
  lnk: { family: 'shortcut', exts: ['lnk'] },
  iso: { family: 'disk', exts: ['iso', 'img', 'udf'] },
  vhd: { family: 'disk', exts: ['vhd'] },
  vhdx: { family: 'disk', exts: ['vhdx'] },
  pdf: { family: 'document', exts: ['pdf'] },
  rtf: { family: 'document', exts: ['rtf', 'doc'] },
  png: { family: 'media', exts: ['png'] },
  jpeg: { family: 'media', exts: ['jpg', 'jpeg', 'jfif'] },
  gif: { family: 'media', exts: ['gif'] },
  webp: { family: 'media', exts: ['webp'] },
  bmp: { family: 'media', exts: ['bmp', 'dib'] },
  ico: { family: 'media', exts: ['ico', 'cur'] },
  mp4: { family: 'media', exts: ['mp4', 'm4v', 'm4a', 'mov', '3gp', 'heic', 'avif'] },
  ebml: { family: 'media', exts: ['mkv', 'webm', 'mka'] },
  riff: { family: 'media', exts: ['avi', 'wav', 'webp', 'ani'] },
  mp3: { family: 'media', exts: ['mp3'] },
  ogg: { family: 'media', exts: ['ogg', 'oga', 'ogv', 'opus'] },
  flac: { family: 'media', exts: ['flac'] },
  java: { family: 'program-other', exts: ['class'] },
  dex: { family: 'program-other', exts: ['dex'] },
  html: { family: 'document', exts: ['html', 'htm', 'xhtml', 'hta', 'svg', 'xml'] },
  text: { family: 'text', exts: [] },
  empty: { family: 'empty', exts: [] },
  unknown: { family: 'unknown', exts: [] },
};

/** A file whose first bytes are text: no NUL in the first 8 KB, and almost every byte printable or whitespace. */
function looksText(/** @type {Uint8Array} */ head) {
  const n = Math.min(head.length, 8192);
  if (n === 0) return false;
  // UTF-16 text with a byte order mark.
  if ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff)) return true;
  let odd = 0;
  for (let i = 0; i < n; i++) {
    const c = head[i];
    if (c === 0) return false;
    if (c < 0x20 && c !== 9 && c !== 10 && c !== 13 && c !== 12 && c !== 27) odd++;
  }
  return odd / n < 0.02;
}

/**
 * The type of a file from its first bytes.
 * @param {Uint8Array} head the first bytes (64 KB, or the whole file if smaller)
 * @param {number} size the size of the whole file
 * @returns {{ id: keyof typeof TYPES, family: string }}
 */
export function sniff(head, size) {
  const is = (id) => ({ id, family: TYPES[id].family });
  if (size === 0) return is('empty');
  const b = head;
  if (startsWith(b, [0x4d, 0x5a])) {
    // A Windows program: MZ, then at e_lfanew "PE\0\0". Without it, an old DOS program or a broken one.
    const at = u32(b, 0x3c);
    if (at !== undefined && at >= 0x40 && at + 4 <= b.length && startsWith(b, [0x50, 0x45, 0, 0], at)) return is('pe');
    // e_lfanew past the first 64 KB is unusual but legal: pe.js reads it from the file; call it a program here.
    if (at !== undefined && at >= b.length && at < size) return is('pe');
    return is('mz');
  }
  if (startsWith(b, [0x50, 0x4b, 0x03, 0x04]) || startsWith(b, [0x50, 0x4b, 0x05, 0x06]) || startsWith(b, [0x50, 0x4b, 0x07, 0x08])) return is('zip');
  if (startsWith(b, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07])) return is('rar');
  if (startsWith(b, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return is('7z');
  if (startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return is('ole');
  if (u32(b, 0) === 0x4c && startsWith(b, [0x01, 0x14, 0x02, 0, 0, 0, 0, 0, 0xc0, 0, 0, 0, 0, 0, 0, 0x46], 4)) return is('lnk');
  if (startsWith(b, [0x4d, 0x53, 0x43, 0x46])) return is('cab');
  if (startsWith(b, [0x1f, 0x8b])) return is('gzip');
  if (startsWith(b, [0x42, 0x5a, 0x68])) return is('bzip2');
  if (startsWith(b, [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00])) return is('xz');
  if (startsWith(b, [0x28, 0xb5, 0x2f, 0xfd])) return is('zstd');
  if (startsWith(b, [0x7f, 0x45, 0x4c, 0x46])) return is('elf');
  if ([0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe].includes(u32(b, 0) ?? -1)) return is('macho');
  if (startsWith(b, [0xca, 0xfe, 0xba, 0xbe])) {
    // Java class files and fat Mach-O programs share this mark: a class file's major version (big-endian, bytes 6
    // and 7) is 45 or more, a fat program's count of architectures (bytes 4 to 7) is small.
    return b[6] === 0 && (b[7] ?? 0) >= 45 ? is('java') : is('macho');
  }
  if (startsWith(b, [0x64, 0x65, 0x78, 0x0a])) return is('dex');
  if (startsWith(b, [0x63, 0x6f, 0x6e, 0x65, 0x63, 0x74, 0x69, 0x78])) return is('vhd');
  if (startsWith(b, [0x76, 0x68, 0x64, 0x78, 0x66, 0x69, 0x6c, 0x65])) return is('vhdx');
  for (const at of [0x8001, 0x8801, 0x9001]) if (startsWith(b, [0x43, 0x44, 0x30, 0x30, 0x31], at)) return is('iso');
  if (startsWith(b, [0x75, 0x73, 0x74, 0x61, 0x72], 257)) return is('tar');
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return is('png');
  if (startsWith(b, [0xff, 0xd8, 0xff])) return is('jpeg');
  if (startsWith(b, [0x47, 0x49, 0x46, 0x38])) return is('gif');
  if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8)) return is('webp');
  if (startsWith(b, [0x52, 0x49, 0x46, 0x46])) return is('riff');
  if (startsWith(b, [0x66, 0x74, 0x79, 0x70], 4)) return is('mp4');
  if (startsWith(b, [0x1a, 0x45, 0xdf, 0xa3])) return is('ebml');
  if (startsWith(b, [0x49, 0x44, 0x33]) || startsWith(b, [0xff, 0xfb]) || startsWith(b, [0xff, 0xf3])) return is('mp3');
  if (startsWith(b, [0x4f, 0x67, 0x67, 0x53])) return is('ogg');
  if (startsWith(b, [0x66, 0x4c, 0x61, 0x43])) return is('flac');
  if (startsWith(b, [0x42, 0x4d]) && u32(b, 2) === size) return is('bmp');
  if (startsWith(b, [0, 0, 1, 0]) && (u16(b, 4) ?? 0) > 0 && (u16(b, 4) ?? 0) < 256 && size > 22) return is('ico');
  // A PDF may start with a little junk; readers look for the mark in the first 1 KB.
  const first = String.fromCharCode(...b.subarray(0, Math.min(b.length, 1024)));
  if (first.includes('%PDF-')) return is('pdf');
  if (first.startsWith('{\\rtf')) return is('rtf');
  if (looksText(b)) {
    const start = first.replace(/^\ufeff|^\xef\xbb\xbf/, '').trimStart().slice(0, 200).toLowerCase();
    if (/^(<!doctype html|<html|<head|<script|<hta:application|<\?xml|<svg)/.test(start)) return is('html');
    return is('text');
  }
  return is('unknown');
}
