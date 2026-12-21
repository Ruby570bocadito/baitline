// What a file's name says, and the tricks a name can play (/check): a second extension (cheat.pdf.exe, which Windows
// shows as cheat.pdf), a right-to-left override that shows the end of the name backwards (cheat‮gpj.exe looks like
// cheatexe.jpg), invisible characters, and spaces that push the real extension out of sight.

/** Extensions by what Windows does with them on a double click. */
export const EXT = {
  program: ['exe', 'scr', 'com', 'pif', 'cpl', 'dll', 'sys', 'ocx', 'drv', 'efi', 'msc', 'gadget'],
  script: ['bat', 'cmd', 'ps1', 'psm1', 'psd1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh', 'hta', 'reg', 'sct'],
  shortcut: ['lnk', 'url', 'scf', 'pif'],
  installer: ['msi', 'msp', 'mst', 'msix', 'msixbundle', 'appx', 'appxbundle', 'appinstaller'],
  archive: ['zip', 'rar', '7z', 'cab', 'gz', 'tgz', 'tar', 'bz2', 'xz', 'zst', 'arj', 'lzh', 'ace', 'z', 'jar'],
  disk: ['iso', 'img', 'vhd', 'vhdx'],
  document: ['pdf', 'doc', 'docx', 'docm', 'xls', 'xlsx', 'xlsm', 'ppt', 'pptx', 'pptm', 'odt', 'ods', 'odp', 'rtf', 'txt', 'csv', 'md', 'log', 'ini', 'cfg', 'json', 'xml', 'html', 'htm'],
  media: ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'ico', 'svg', 'mp4', 'mov', 'avi', 'mkv', 'webm', 'mp3', 'wav', 'ogg', 'flac', 'm4a'],
};

/** The family of an extension: program, script, shortcut, installer, archive, disk, document, media, or other. */
export function extFamily(/** @type {string} */ ext) {
  const e = ext.toLowerCase();
  if (EXT.program.includes(e)) return 'program';
  if (EXT.script.includes(e)) return 'script';
  if (EXT.shortcut.includes(e)) return 'shortcut';
  if (EXT.installer.includes(e)) return 'installer';
  if (EXT.archive.includes(e)) return 'archive';
  if (EXT.disk.includes(e)) return 'disk';
  if (EXT.document.includes(e)) return 'document';
  if (EXT.media.includes(e)) return 'media';
  return 'other';
}

/** Families that run something when opened. */
export const RUNS = ['program', 'script', 'shortcut', 'installer'];

// Characters that change how a name is shown without being seen: bidirectional controls and marks, and zero-width ones.
const BIDI = { '\u202a': 'LRE', '\u202b': 'RLE', '\u202c': 'PDF', '\u202d': 'LRO', '\u202e': 'RLO', '\u2066': 'LRI', '\u2067': 'RLI', '\u2068': 'FSI', '\u2069': 'PDI', '\u200e': 'LRM', '\u200f': 'RLM', '\u061c': 'ALM' };
const INVISIBLE = { '\u200b': 'ZWSP', '\u200c': 'ZWNJ', '\u200d': 'ZWJ', '\u2060': 'WJ', '\ufeff': 'BOM', '\u00ad': 'SHY', '\u180e': 'MVS' };
/** Characters that draw as blank but are not spaces: Hangul fillers, the braille blank. */
const BLANKS = '\\u115f\\u1160\\u3164\\uffa0\\u2800';
const HIDDEN_RE = /[\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c\u200b-\u200d\u2060\ufeff\u00ad\u180e\u0000-\u001f\u007f]/;

/** The name with every hidden or control character written out ([RLO], [ZWSP], [U+0007]), safe to show as text. */
export function visibleName(/** @type {string} */ name) {
  let out = '';
  for (const ch of name) {
    if (BIDI[ch]) out += `[${BIDI[ch]}]`;
    else if (INVISIBLE[ch]) out += `[${INVISIBLE[ch]}]`;
    else if (/[\u0000-\u001f\u007f]/.test(ch)) out += `[U+${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}]`;
    else out += ch;
  }
  return out;
}

/** Roughly how a name with a right-to-left override is shown: what follows the override (up to a PDF mark), backwards.
 *  Enough for the trick of these files, cheat‮gpj.exe shown as cheatexe.jpg. */
export function shownName(/** @type {string} */ name) {
  const at = name.indexOf('\u202e');
  if (at < 0) return name.replace(/[\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c\u200b-\u200d\u2060\ufeff]/g, '');
  const end = name.indexOf('\u202c', at);
  const flipped = [...name.slice(at + 1, end < 0 ? undefined : end)].reverse().join('').replace(/[\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c\u200b-\u200d\u2060\ufeff]/g, '');
  return shownName(name.slice(0, at)) + flipped + (end < 0 ? '' : shownName(name.slice(end + 1)));
}

/** The last path segment of a name (ZIP entries carry folders). */
export const baseName = (/** @type {string} */ name) => name.split(/[\\/]/).filter(Boolean).pop() ?? '';

/** The extensions of a name, last one last, lowercase, without the hidden characters: "a.PDF.exe" → ['pdf', 'exe'];
 *  and the extension the name seems to end with when shown (different with a right-to-left override). */
export function extensionsOf(/** @type {string} */ name) {
  // What Windows uses is the last extension of the real name, in the real order of its characters.
  const real = baseName(name).replace(/[\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c\u200b-\u200d\u2060\ufeff]/g, '');
  const exts = real
    .split('.')
    .slice(1)
    .map((p) => p.replace(new RegExp(`[${BLANKS}]`, 'g'), '').trim().toLowerCase())
    .filter((p) => /^[\p{L}\p{N}_-]{1,12}$/u.test(p));
  const shown = /\.([\p{L}\p{N}]{1,12})\s*$/u.exec(shownName(baseName(name)));
  return { exts, shownExt: shown ? shown[1].toLowerCase() : '' };
}

/**
 * Everything the name says.
 * @param {string} name
 */
export function inspectName(name) {
  const base = baseName(name);
  const { exts, shownExt } = extensionsOf(base);
  const ext = exts[exts.length - 1] ?? '';
  const family = ext ? extFamily(ext) : 'other';
  const signs = [];
  const prev = exts[exts.length - 2];
  // cheat.pdf.exe: Windows hides the last extension of known types, so only "cheat.pdf" shows.
  if (prev && RUNS.includes(family) && ['document', 'media', 'archive', 'disk'].includes(extFamily(prev))) {
    signs.push({ id: 'double-ext', looks: prev, real: ext });
  }
  if (base.includes('\u202e')) {
    signs.push({ id: 'rtlo', shown: shownName(base), real: ext });
  } else if (HIDDEN_RE.test(base)) {
    signs.push({ id: 'hidden-chars' });
  }
  // "cheat.pdf                .exe": the real extension is pushed out of a narrow column.
  // Spaces of any kind count, and so do the blank-looking characters (Hangul filler, braille blank) used instead of spaces.
  if (new RegExp(`[\\s${BLANKS}]{3,}\\.[^.\\s${BLANKS}]+$`).test(base) || new RegExp(`\\.\\w+[\\s${BLANKS}]{3,}\\S`).test(base)) signs.push({ id: 'spaces' });
  return { base, ext, exts, family, shownExt: shownExt || ext, signs };
}
