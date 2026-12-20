// A Windows shortcut (.lnk), read without opening it (/check): what it starts and with which arguments. A shortcut
// in a "free cheat" download that starts PowerShell or cmd with a long command is a known way in, and its icon can be
// made to look like a folder or a PDF. Every length is checked against the bytes read (up to 1 MB of the file).
import { cstr, latin1, u16, u32, utf16le } from './bytes.js';

export const LNK_LIMITS = { bytes: 1024 * 1024, shown: 600 };

const SHOW = { 1: 'normal', 3: 'maximized', 7: 'minimized' };
/** Programs that run commands or fetch files: what a shortcut should not start. */
const RUNNERS = ['powershell', 'pwsh', 'cmd', 'mshta', 'wscript', 'cscript', 'rundll32', 'regsvr32', 'msiexec', 'bitsadmin', 'certutil', 'curl', 'wmic', 'schtasks', 'forfiles', 'conhost', 'bash', 'wsl'];

/** @param {Uint8Array} b the first bytes of the file (up to LNK_LIMITS.bytes) */
export function readLnk(b) {
  const out = { ok: false, target: '', args: '', workingDir: '', icon: '', show: 'normal', runs: /** @type {string[]} */ ([]), url: false, padded: false };
  const flags = u32(b, 0x14);
  if (u32(b, 0) !== 0x4c || flags === undefined) return out;
  out.show = SHOW[u32(b, 0x3c) ?? 1] ?? 'normal';
  const unicode = (flags & 0x80) !== 0;
  let p = 0x4c;
  if (flags & 0x01) {
    const size = u16(b, p);
    if (size === undefined) return out;
    p += 2 + size;
  }
  if (flags & 0x02) {
    const size = u32(b, p) ?? 0;
    const headerSize = u32(b, p + 4) ?? 0;
    const infoFlags = u32(b, p + 8) ?? 0;
    if (size < 0x1c || p + size > b.length) return out;
    if (infoFlags & 0x01) {
      const uniAt = headerSize >= 0x24 ? (u32(b, p + 28) ?? 0) : 0;
      if (uniAt > 0 && uniAt < size) {
        const start = p + uniAt;
        let end = start;
        while (end + 1 < p + size && (b[end] | b[end + 1]) !== 0) end += 2;
        out.target = utf16le(b.subarray(start, end));
      } else {
        const at = u32(b, p + 16) ?? 0;
        if (at > 0 && at < size) out.target = cstr(b, p + at, size - at);
      }
    }
    p += size;
  }
  // The strings, in this order when their flag is set: name, relative path, working folder, arguments, icon.
  const strings = {};
  for (const [bit, key] of [[0x04, 'name'], [0x08, 'relative'], [0x10, 'workingDir'], [0x20, 'args'], [0x40, 'icon']]) {
    if (!(flags & /** @type {number} */ (bit))) continue;
    const count = u16(b, p);
    if (count === undefined) break;
    const len = count * (unicode ? 2 : 1);
    if (p + 2 + len > b.length) break;
    const raw = b.subarray(p + 2, p + 2 + len);
    strings[key] = unicode ? utf16le(raw) : latin1(raw);
    p += 2 + len;
  }
  if (!out.target && strings.relative) out.target = strings.relative;
  out.workingDir = strings.workingDir ?? '';
  out.icon = strings.icon ?? '';
  const args = strings.args ?? '';
  // Arguments padded with spaces hide the real command past what the Properties window shows.
  out.padded = /\s{40,}/.test(args);
  out.args = args.replace(/\s+/g, ' ').trim();
  const all = `${out.target} ${out.args}`.toLowerCase();
  out.runs = RUNNERS.filter((r) => new RegExp(`(^|[\\\\/\\s"'(])${r}(\\.exe)?($|[\\s"')])`).test(all));
  out.url = /\bhttps?:\/\/|\bftp:\/\/|\b[a-z0-9-]+\.(?:[a-z0-9-]+\.)*[a-z]{2,}\/\S/i.test(out.args);
  out.ok = true;
  return out;
}

/** A command line to show as text: cut to a readable length, links made unclickable (hxxp, [.]). */
export function shownCommand(/** @type {string} */ text) {
  const cut = text.length > LNK_LIMITS.shown ? `${text.slice(0, LNK_LIMITS.shown)}…` : text;
  return cut.replace(/\bhttp/gi, 'hxxp').replace(/([a-z0-9-])\.(?=[a-z]{2,}\b)/gi, '$1[.]');
}
