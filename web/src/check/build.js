// What built a Windows program (/check), said only when the evidence is solid: a mark the builder always leaves, found
// in the bytes as they are. Nothing is unpacked or run. Each mark is one of:
//   - a structure at a known place (the .NET header in the PE data directories, PyInstaller's cookie at the end);
//   - a word the builder's own files carry (the Matcher of scan.js finds these in the same pass as the indicators);
//   - what pe.js already saw (an NSIS or Inno Setup installer after the program, NSIS's .ndata section).
// A build says how a program was made, never that it is harmful: normal tools are built every one of these ways.
import { u32 } from './bytes.js';

/** Words that mark a builder. They ride in the same automaton as the indicator words, under ids that start with "b:". */
export const BUILD_WORDS = [
  // Electron always carries its own switch for running as plain Node.
  { id: 'b:electron', word: 'ELECTRON_RUN_AS_NODE' },
  // Inno Setup's header text, and NSIS's first-header marker.
  { id: 'b:inno', word: 'Inno Setup Setup Data' },
  { id: 'b:nsis', word: 'NullsoftInst' },
  // AutoIt: the marker in front of a compiled script, and the name of the script resource.
  { id: 'b:autoit', word: 'AU3!EA06' },
  { id: 'b:autoit', word: '>>>AUTOIT SCRIPT<<<' },
  // pkg: its bootstrap's name and the variable it uses to find itself.
  { id: 'b:pkg', word: 'pkg/prelude/bootstrap' },
  { id: 'b:pkg', word: 'PKG_EXECPATH' },
  // A Node.js single executable application: the fuse, flipped to 1 when a script was injected.
  { id: 'b:sea', word: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2:1' },
  // Go: the marker in front of the build information of every program built since Go 1.13.
  { id: 'b:go', word: 'Go buildinf:' },
];

/** PyInstaller's cookie: this magic, then (big endian) the length of the package, where its table of contents starts,
 *  how long that is, and the Python version (38 for 3.8, 311 for 3.11). It sits at the very end of the packed data. */
const PY_MAGIC = [0x4d, 0x45, 0x49, 0x0c, 0x0b, 0x0a, 0x0b, 0x0e];
const be32 = (/** @type {Uint8Array} */ b, /** @type {number} */ o) => (u32(b, o) === undefined ? undefined : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);

/**
 * The Python version of a PyInstaller program, or null. The cookie is looked for in the last 256 KB (a signature block
 * may follow it) and every number in it must make sense for this file.
 * @param {{ size: number, read: (offset: number, length: number) => Promise<Uint8Array> }} reader
 * @param {number} from where the data after the program's sections starts: the cookie lies after it
 */
export async function findPyInstaller(reader, from) {
  const size = reader.size;
  const at = Math.max(from, size - 256 * 1024);
  if (size - at < 24) return null;
  const tail = await reader.read(at, size - at);
  for (let i = tail.length - 24; i >= 0; i--) {
    if (tail[i] !== PY_MAGIC[0] || PY_MAGIC.some((m, k) => tail[i + k] !== m)) continue;
    const pkg = be32(tail, i + 8) ?? 0;
    const toc = be32(tail, i + 12) ?? 0;
    const tocLen = be32(tail, i + 16) ?? 0;
    const py = be32(tail, i + 20) ?? 0;
    const pyOk = (py >= 20 && py <= 99) || (py >= 300 && py <= 399);
    if (pkg > 0 && pkg <= size && tocLen > 0 && tocLen < pkg && toc < pkg && pyOk) return py >= 100 ? `${Math.floor(py / 100)}.${py % 100}` : `${Math.floor(py / 10)}.${py % 10}`;
  }
  return null;
}

/**
 * Which builders left their mark on this program, most telling first.
 * @param {{ pe: any, hits?: { id: string }[], python?: string | null }} evidence
 * @returns {{ id: string, detail?: string }[]}
 */
export function buildsOf({ pe, hits = [], python = null }) {
  const has = (/** @type {string} */ id) => hits.some((h) => h.id === id);
  /** @type {{ id: string, detail?: string }[]} */
  const out = [];
  if (python) out.push({ id: 'pyinstaller', detail: python });
  if (has('b:pkg')) out.push({ id: 'pkg' });
  if (has('b:sea')) out.push({ id: 'sea' });
  if (has('b:electron')) out.push({ id: 'electron' });
  if (has('b:autoit')) out.push({ id: 'autoit' });
  if (has('b:go')) out.push({ id: 'go' });
  if (pe.overlay?.kind === 'nsis' || pe.packer === 'NSIS' || has('b:nsis')) out.push({ id: 'nsis' });
  if (pe.overlay?.kind === 'inno' || has('b:inno')) out.push({ id: 'inno' });
  if (pe.dotnet) out.push({ id: 'dotnet' });
  return out;
}

/** Builds an archive's own file names give away: Electron's app.asar. */
export function buildsInArchive(/** @type {any} */ archive) {
  return archive?.entries?.some((/** @type {{ name: string }} */ e) => /(^|[\\/])app\.asar$/i.test(e.name)) ? [{ id: 'electron' }] : [];
}
