// Commands that download a program and run it, found in any text and explained: "irm example.invalid/x | iex",
// "mshta https://…", "curl … | bash", "powershell -enc …", and the instruction to paste one into Run or a terminal.
//
// Why. A video can skip the download altogether: "press Win + R, paste this, press Enter" (security vendors call it
// ClickFix). There is no file to scan and no page to warn about, and the command is written so nobody can read it. This
// module reads it instead, and says what it would do (the words are in command-text.ts, in English and Spanish).
//
// What it never does. It never runs, fetches or opens anything. Base64 is decoded here, at most B64_MAX characters of it,
// only to read what is inside; the decoded text is searched like any other text and thrown away. Addresses come out as a
// disarmed host only ("example[.]com"), never a path.
//
// How. The text is folded once (fold(): the tricks that break words up are undone), cut into words and marks once
// (tokens()), and read once from left to right, line by line (scan()). Each step looks at a fixed number of words around
// it, so any text takes linear time (test/signals-perf.test.ts). A command is recognised by how its parts are joined
// ("| iex", "$(curl …)", a flag, an address where an address goes), not by a word alone: "irm and iex are aliases" or
// "curl is a tool" are sentences.
//
// Commands a developer meets every day (winget, pip, npm, git clone, the official installers in OFFICIAL) are found too,
// and marked `known`: they do download and run code, and the text says so, but they are not a warning sign.

import { hostOf } from './defang.ts';

/** What a command does, as a message of command-text.ts. */
export type StepId =
  | 'download_run'
  | 'download_run_unseen'
  | 'download'
  | 'tool_download'
  | 'run_page'
  | 'run_remote'
  | 'install_remote'
  | 'run_code'
  | 'paste_run'
  | 'paste_terminal'
  | 'disguised'
  | 'hidden_window'
  | 'skip_checks'
  | 'antivirus_off'
  | 'admin'
  | 'silent'
  | 'no_profile'
  | 'known_installer'
  | 'known_package'
  | 'known_clone';

/** One thing a command does: a message and what goes in its {0} and {1} (a disarmed host, a tool's name). */
export interface Step {
  id: StepId;
  args: string[];
}

export interface Command {
  /** Where it is in the text as given. */
  start: number;
  end: number;
  /** A command, or an instruction to paste one that the text does not show. */
  kind: 'command' | 'paste';
  /** What it does, the most important first (what it brings in and runs, then how it hides). */
  steps: Step[];
  /** A command of a well-known developer tool, or the official installer of one, as its makers publish it. */
  known: boolean;
}

// --- 1. the text without the tricks that break words up ----------------------------------------------------------------

interface Folded {
  /** The text with plain quotes, dashes and blanks, its broken-up words joined and its defanged addresses whole. */
  s: string;
  /** For each unit of s, the stretch [from, to) of the text it stands for. */
  from: number[];
  to: number[];
  /** For each unit of s, how many tricks were undone before it. */
  tricks: number[];
}

const DOUBLE_QUOTES = '"\u201C\u201D\u201E\u201F\u00AB\u00BB\u2033\uFF02';
const SINGLE_QUOTES = "'\u2018\u2019\u201A\u201B\u2032\uFF07";
const isQuote = (c: string | undefined) => c !== undefined && c !== '' && (DOUBLE_QUOTES.includes(c) || SINGLE_QUOTES.includes(c));
/** PowerShell reads every one of these as "-". */
const DASHES = '\u2010\u2011\u2012\u2013\u2014\u2015\u2212';
const UNSEEN = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/;
const WORD_UNIT = /[\p{L}\p{N}_$%]/u;
const isWord = (c: string | undefined) => c !== undefined && c !== '' && WORD_UNIT.test(c);
const isBlank = (c: string | undefined) => c === ' ' || c === '\t' || c === '\u00A0';

/**
 * Undoes, in one pass, what is written to keep a command from being read: PowerShell's backtick and cmd's caret inside a
 * word ("i`ex", "p^owershell"), words made of joined strings ('ie'+'x'), empty quotes inside a word (c""url), other
 * quotes and dashes, characters that show nothing. A command continued on the next line is put on one line, and a
 * defanged address is read as the address it is.
 */
function fold(text: string): Folded {
  const s: string[] = [];
  const from: number[] = [];
  const to: number[] = [];
  const tricks: number[] = [];
  let undone = 0;
  const put = (c: string, a: number, b: number) => {
    s.push(c);
    from.push(a);
    to.push(b);
    tricks.push(undone);
  };
  /** Where the next line starts, if only a line break is left on this one from i. */
  const nextLine = (i: number) => (text[i] === '\n' ? i + 1 : text[i] === '\r' && text[i + 1] === '\n' ? i + 2 : -1);
  for (let i = 0; i < text.length; ) {
    const c = text[i];
    const before = s[s.length - 1];
    if ((c >= 'a' && c <= 'z' && c !== 'h') || (c >= '0' && c <= '9') || c === '\n') {
      put(c, i, i + 1);
      i++;
    } else if (c === '`' || c === '^' || c === '\\') {
      // At the end of a line, after a blank: the command goes on in the next one.
      const on = isBlank(before) ? nextLine(i + 1) : -1;
      if (on >= 0) {
        put(' ', i, on);
        i = on;
      } else if (c !== '\\' && isWord(before) && isWord(text[i + 1])) {
        undone++;
        i++;
      } else if (c === '^' && i + 1 < text.length && '|&<>()"'.includes(text[i + 1])) i++;
      else {
        put(c, i, i + 1);
        i++;
      }
    } else if (isQuote(c)) {
      const plain = DOUBLE_QUOTES.includes(c) ? '"' : "'";
      if (before !== undefined && !isBlank(before) && before !== '\n') {
        // 'ie'+'x': from this closing quote to the next opening one, a few blanks apart at most.
        let j = i + 1;
        while (j < i + 5 && isBlank(text[j])) j++;
        if (text[j] === '+') {
          j++;
          for (const stop = j + 4; j < stop && isBlank(text[j]); ) j++;
          if (isQuote(text[j])) {
            undone++;
            i = j + 1;
            continue;
          }
        }
        // c""url: a pair of quotes with nothing in it, inside a word.
        if (isWord(before) && text[i + 1] === c && isWord(text[i + 2])) {
          undone++;
          i += 2;
          continue;
        }
      }
      put(plain, i, i + 1);
      i++;
    } else if (c === '[' && text.startsWith('[.]', i)) {
      put('.', i, i + 3);
      i += 3;
    } else if ((c === 'h' || c === 'H') && /^xxp/i.test(text.slice(i + 1, i + 4)) && !isWord(before)) {
      for (const [k, x] of [...'http'].entries()) put(x, i + k, i + k + 1);
      i += 4;
    } else if (c === '\r') {
      if (text[i + 1] !== '\n') put('\n', i, i + 1);
      i++;
    } else if (UNSEEN.test(c)) i++;
    else {
      put(DASHES.includes(c) ? '-' : /\s/.test(c) ? ' ' : c, i, i + 1);
      i++;
    }
  }
  return { s: s.join(''), from, to, tricks };
}

// --- 2. words, marks and addresses -----------------------------------------------------------------------------------------

/** A piece of a line: an address with its scheme, an operator that joins commands (| || & && ;), a mark (quotes, brackets,
 *  "=", ","...) or a word (anything else: names, flags, paths). t is in lower case, without a sentence's final stop. */
interface Token {
  k: 'line' | 'url' | 'op' | 'mark' | 'word';
  a: number;
  b: number;
  t: string;
}

// In an address, "&" goes on only before a "name=" (a query); anywhere else it joins two commands.
const TOKEN =
  /(\n)|(https?:[\\/]{1,3}(?:[^\s"'`<>|;&(){}]|&(?=[\w%.-]{1,64}=))+)|(\|\||&&|[|;&])|([()"'`{}<>,=])|([^\s"'`|;&(){}<>,=]+)/gi;

/** A bullet, an arrow or an emoji glued to the first word of a line ("\u{1F449}irm …"). */
const BULLET = /^[^\p{L}\p{N}_%$@~+.\\/[\]-]+/u;

function tokens(s: string): Token[] {
  const out: Token[] = [];
  for (const m of s.matchAll(TOKEN)) {
    const k = m[1] ? 'line' : m[2] ? 'url' : m[3] ? 'op' : m[4] ? 'mark' : 'word';
    let a = m.index;
    let b = a + m[0].length;
    if (k === 'word' || k === 'url') {
      while (b - a > 1 && '.:!?'.includes(s[b - 1])) b--;
      const bullet = BULLET.exec(m[0])?.[0].length ?? 0;
      if (bullet < b - a) a += bullet;
    }
    out.push({ k, a, b, t: s.slice(a, b).toLowerCase() });
  }
  return out;
}

/** Methods that bring something from an address, called on an object: .NET's web client ("$wc.DownloadString("), Python's
 *  urllib ("urllib.request.urlopen("). */
const METHODS = new Set([
  'downloadstring', 'downloadfile', 'downloaddata', 'downloadstringasync', 'downloadfileasync', 'openread', 'getstringasync', 'getbytearrayasync', 'urlopen', 'urlretrieve',
]);

/** The program or cmdlet a word names: "C:\Windows\System32\mshta.exe" and "mshta" are the same one. */
function nameOf(t: string): string {
  let w = t.slice(Math.max(t.lastIndexOf('/'), t.lastIndexOf('\\')) + 1);
  if (w.endsWith('.exe')) w = w.slice(0, -4);
  const dot = w.lastIndexOf('.');
  if (dot >= 0 && METHODS.has(w.slice(dot + 1))) return w.slice(dot + 1);
  return w[0] === '.' || w[0] === '$' || w[0] === '@' ? w.slice(1) : w;
}

const isFlag = (t: string) => (t.length > 1 && t[0] === '-') || /^\/[a-z?]{1,24}(?::|$)/.test(t);
const isVariable = (t: string) => (t[0] === '$' && t.length > 1) || /^%\w{1,40}%?/.test(t);

const BARE_ADDRESS = /^(?:(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){1,8}(?:[a-z]{2,24}|xn--[a-z0-9-]{1,59})|(?:\d{1,3}\.){3}\d{1,3})(?::\d{1,5})?(?:[\\/?#].*)?$/;
/** "\\host\share\x.dll" or "\\host@SSL\…": a file on another computer, reached over the internet when the host has a dot,
 *  an "@" or is an address. */
const REMOTE_FILE = /^[\\/]{2}([a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){1,8}|[a-z0-9-]{1,63}(?=@))(?:@[a-z0-9]{1,5}){0,2}[\\/]/;
const PROGRAM_FILE = /\.(?:exe|msi|msix|appx|bat|cmd|ps1|vbs|vbe|js|jse|wsf|hta|scr|pif|dll|cpl|lnk|jar|sh|py|pyw|run|appimage|dmg|pkg|app|command|deb|rpm)$/;
const LOCAL_PATH = /^(?:\.{1,2}[\\/]|~[\\/]|%\w{1,40}%|\$env:|\$home|[a-z]:[\\/]|\/(?:tmp|var|usr|home|opt|private)\/)/;

/** The disarmed host of an address, or null when it has none that parses. */
function shown(address: string): string | null {
  const host = hostOf(/^https?:/i.test(address) ? address : `https://${address}`);
  return host ? host.replaceAll('.', '[.]') : null;
}

// --- 3. commands of well-known tools ----------------------------------------------------------------------------------------

/**
 * The official installers of well-known tools: name, host and path, exactly as their makers publish them (each read on
 * the maker's own page, repository or package on 21 and 22 Dec 2026). The whole address must match, with https or no
 * scheme (Scoop and Bun publish theirs that way), so a look-alike host ("sh.rustup.rs.example.com"), another file on the
 * same host or plain http is not one of them. raw.githubusercontent.com holds anyone's files: there the path names the
 * project.
 */
const OFFICIAL: readonly [name: string, host: string, path: RegExp][] = [
  ['Homebrew', 'raw.githubusercontent.com', /^\/Homebrew\/install\/(?:HEAD|main|master)\/install\.sh$/i],
  ['nvm', 'raw.githubusercontent.com', /^\/nvm-sh\/nvm\/v\d{1,3}\.\d{1,3}\.\d{1,3}\/install\.sh$/],
  ['Oh My Zsh', 'raw.githubusercontent.com', /^\/ohmyzsh\/ohmyzsh\/master\/tools\/install\.sh$/],
  ['Oh My Zsh', 'install.ohmyz.sh', /^\/?$/],
  ['Rust', 'sh.rustup.rs', /^\/?$/],
  ['uv', 'astral.sh', /^\/uv\/(?:\d{1,3}\.\d{1,3}\.\d{1,3}\/)?install\.(?:sh|ps1)$/],
  ['Ruff', 'astral.sh', /^\/ruff\/(?:\d{1,3}\.\d{1,3}\.\d{1,3}\/)?install\.(?:sh|ps1)$/],
  ['npm', 'www.npmjs.com', /^\/install\.sh$/],
  ['Bun', 'bun.sh', /^\/install(?:\.ps1)?$/],
  ['Bun', 'bun.com', /^\/install(?:\.ps1)?$/],
  ['Deno', 'deno.land', /^\/install\.(?:sh|ps1)$/],
  ['pnpm', 'get.pnpm.io', /^\/install\.(?:sh|ps1)$/],
  ['Scoop', 'get.scoop.sh', /^\/?$/],
  ['Chocolatey', 'community.chocolatey.org', /^\/install\.ps1$/],
  ['Poetry', 'install.python-poetry.org', /^\/?$/],
  ['Docker', 'get.docker.com', /^\/?$/],
  ['fnm', 'fnm.vercel.app', /^\/install$/],
  ['SDKMAN', 'get.sdkman.io', /^\/?$/],
  ['Starship', 'starship.rs', /^\/install\.sh$/],
  ['Ollama', 'ollama.com', /^\/install\.(?:sh|ps1)$/],
  ['Claude Code', 'claude.ai', /^\/install\.(?:sh|ps1|cmd)$/],
  // Not a developer tool, but the one system utility legitimate videos teach with this command, at its own address.
  ['WinUtil', 'christitus.com', /^\/win(?:dev)?$/],
];

/** The name of the tool whose official installer an address is, or null. */
function officialInstaller(address: string): string | null {
  try {
    const u = new URL(/^https?:/i.test(address) ? address : `https://${address}`);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || u.search || u.hash) return null;
    return OFFICIAL.find(([, host, path]) => u.hostname === host && path.test(u.pathname))?.[0] ?? null;
  } catch {
    return null;
  }
}

/** Package managers: the name shown, and the words that make them install (or run) a package. */
const PACKAGES = new Map<string, readonly [name: string, verbs: readonly string[]]>([
  ['winget', ['winget', ['install', 'upgrade']]],
  ['choco', ['Chocolatey', ['install', 'upgrade']]],
  ['scoop', ['Scoop', ['install']]],
  ['pip', ['pip', ['install']]],
  ['pip3', ['pip', ['install']]],
  ['pipx', ['pipx', ['install', 'run']]],
  ['uv', ['uv', ['add', 'pip', 'tool']]],
  ['conda', ['conda', ['install', 'create']]],
  ['npm', ['npm', ['install', 'i', 'add', 'ci', 'create', 'init', 'exec']]],
  ['npx', ['npm', []]],
  ['yarn', ['yarn', ['add', 'create', 'dlx', 'install']]],
  ['pnpm', ['pnpm', ['add', 'install', 'i', 'create', 'dlx']]],
  ['bun', ['Bun', ['add', 'install', 'create', 'x']]],
  ['bunx', ['Bun', []]],
  ['brew', ['Homebrew', ['install']]],
  ['apt', ['apt', ['install']]],
  ['apt-get', ['apt', ['install']]],
  ['dnf', ['dnf', ['install']]],
  ['yum', ['yum', ['install']]],
  ['pacman', ['pacman', ['-s', '-sy', '-syu']]],
  ['snap', ['snap', ['install']]],
  ['flatpak', ['Flatpak', ['install']]],
  ['cargo', ['Cargo', ['install', 'add']]],
  ['gem', ['RubyGems', ['install']]],
  ['docker', ['Docker', ['run', 'pull']]],
]);
/** Sites that host code projects: a package installed from one of them is still an ordinary developer command. */
const CODE_HOSTS = new Set(['github.com', 'gitlab.com', 'bitbucket.org', 'codeberg.org', 'huggingface.co']);
/** The host of a package's address, also as git writes it: "git+ssh://git@github.com:owner/project.git". */
const packageHost = (address: string) => hostOf(address) ?? /^[a-z]+:\/\/(?:[^\s/@]*@)?([a-z0-9.-]+):(?!\d)[^@]*$/i.exec(address)?.[1].toLowerCase() ?? '';

// --- 4. the parts of a command ------------------------------------------------------------------------------------------------

const POWERSHELL = new Set(['powershell', 'pwsh']);
/** Programs that bring something from an address: PowerShell's own and their aliases, those methods, curl and wget, and the
 *  old tools that can carry a text over the internet (finger, nslookup). */
const FETCH = new Set([
  'irm', 'iwr', 'invoke-restmethod', 'invoke-webrequest', 'start-bitstransfer', 'resolve-dnsname', 'curl', 'wget', 'fetch', 'aria2c', 'finger', 'nslookup', ...METHODS,
]);
/** Of those, the ones that always write a file. */
const SAVES = new Set(['start-bitstransfer', 'downloadfile', 'downloadfileasync', 'urlretrieve', 'aria2c', 'wget']);
/** PowerShell's "run this text as a command". */
const RUN_TEXT = new Set(['iex', 'invoke-expression']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'cmd', 'powershell', 'pwsh', 'osascript']);
const INTERPRETERS = new Set(['python', 'python2', 'python3', 'py', 'perl', 'ruby', 'node', 'php']);
/** Words that may stand before the program of a command. */
const PREFIX = new Set(['sudo', 'env', 'doas', 'exec', 'nohup', 'command', 'then']);
/** Words that open the file that follows them. */
const OPENERS = new Set(['start', 'start-process', 'saps', 'invoke-item', 'ii', 'call', 'open', 'chmod', 'msiexec', 'rundll32', 'regsvr32', 'wscript', 'cscript', 'java', 'explorer', 'installer', ...SHELLS, ...INTERPRETERS]);
/** What a flag says about where the download goes: into the file named next, into a file of its own name, or on to the
 *  next command. Capitals count: curl's -O takes no name, curl's -o and wget's -O take one ("-" is no file at all). */
function writesTo(tool: string, flag: string): 'file' | 'own' | 'next' | null {
  if (/^(?:--output(?:-document)?|-outf\w*|-dest\w*)$/i.test(flag)) return 'file';
  if (/^-[a-z]{0,8}o-$/i.test(flag)) return 'next';
  if (tool === 'curl' && (/^-[a-zA-Z]{0,8}O[a-zA-Z]{0,8}$/.test(flag) || flag === '--remote-name')) return 'own';
  if (tool === 'wget' ? /^-[a-zA-Z]{0,8}O$/.test(flag) : /^-[a-zA-Z]{0,8}o$/.test(flag)) return 'file';
  return null;
}

/** Longest stretch looked at from any one word, in words and marks: a fixed number keeps every step linear. */
const REACH = 48;
/** Parts of one command are at most this far apart, in characters. */
const GAP = 240;

type Part =
  | { k: 'fetch'; address: string | null; saves: boolean; wrapped: boolean }
  | { k: 'run' } // runs a text as a command: iex, "| bash", "do %a"
  | { k: 'file' } // runs a file, after a ";", "&" or "&&"
  | { k: 'tool'; step: 'run_page' | 'run_remote' | 'install_remote' | 'tool_download' | 'run_code'; address: string | null }
  | { k: 'code'; inside: Step[] } // base64: what the decoded text does, when it can be read
  | { k: 'shell' } // powershell or cmd, with something for it to do
  | { k: 'flag'; step: 'hidden_window' | 'skip_checks' | 'no_profile' | 'admin' | 'silent' | 'antivirus_off' | 'disguised' };
type Found = Part & { a: number; b: number };

const B64_MAX = 8192;
const B64_WORD = /^[A-Za-z0-9+/]{16,}={0,2}$/;
const B64_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** The text behind a base64 word (UTF-16 as PowerShell takes it, else plain), or null when it is not readable text. Only
 *  read: never run. Written out because atob() refuses unfinished input and Buffer is not in browsers. */
function readBase64(word: string): string | null {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const c of word.slice(0, B64_MAX)) {
    const v = B64_LETTERS.indexOf(c);
    if (v < 0) break;
    buffer = ((buffer << 6) | v) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  const zeros = bytes.filter((b, i) => i % 2 === 1 && b === 0).length;
  const wide = zeros * 2 >= bytes.length * 0.6;
  const text = wide
    ? Array.from({ length: bytes.length >> 1 }, (_, i) => String.fromCharCode(bytes[2 * i] | (bytes[2 * i + 1] << 8))).join('')
    : bytes.map((b) => String.fromCharCode(b)).join('');
  const readable = [...text].filter((c) => (c >= ' ' && c <= '~') || c === '\n' || c === '\r' || c === '\t').length;
  return text.length >= 4 && readable >= text.length * 0.9 ? text : null;
}

/** True when `short` is what PowerShell accepts for the parameter `name`: its first letters, `least` of them or more. */
const abbreviates = (short: string, name: string, least: number) => short.length >= least && name.startsWith(short);

/** Reads the words of a text once and lists the parts of commands in it, in order, and the known commands. */
function scan(f: Folded, w: Token[], depth: number): { parts: Found[]; known: Command[] } {
  const parts: Found[] = [];
  const known: Command[] = [];
  const add = (p: Part, first: number, last: number) => parts.push({ ...p, a: w[first].a, b: w[last].b });
  const mark = (i: number, t: string) => w[i]?.k === 'mark' && t.includes(w[i].t);
  /** The next word or address from i, past quotes and opening brackets. */
  const past = (i: number) => {
    let j = i;
    while (j < i + 6 && mark(j, '"\'`({=,')) j++;
    return j;
  };
  /** Whether what stands before word i is the start of a command: nothing, an operator, a mark, a flag or a shell. */
  const startsCommand = (i: number) => {
    const p = w[i - 1];
    return !p || p.k !== 'word' || isFlag(p.t) || PREFIX.has(p.t) || SHELLS.has(nameOf(p.t)) || /[:>$]$/.test(f.s.slice(p.a, w[i].a).trimEnd());
  };
  /** Whether word i is right after a pipe ("| sudo -E bash"). */
  const piped = (i: number) => {
    let j = i - 1;
    while (j > i - 7 && w[j]?.k === 'word' && (PREFIX.has(w[j].t) || isFlag(w[j].t))) j--;
    return w[j]?.k === 'op' && w[j].t === '|';
  };
  /** Whether what word i brings is handed to a shell: bash -c "$(curl …)", bash <(curl …), eval "$(curl …)". Returns the
   *  word that does it, or -1. */
  const handedTo = (i: number) => {
    let j = i - 1;
    while (j > i - 4 && w[j]?.k === 'word' && PREFIX.has(w[j].t)) j--;
    if (mark(j, '`')) j--;
    else if (mark(j, '(') && (mark(j - 1, '<') || /\$$/.test(w[j - 1]?.k === 'word' ? w[j - 1].t : ''))) j -= 2;
    else return -1;
    for (let n = 0; n < 6 && (mark(j, '"\'') || (w[j]?.k === 'word' && isFlag(w[j].t))); n++) j--;
    const name = w[j]?.k === 'word' ? nameOf(w[j].t) : '';
    return SHELLS.has(name) || INTERPRETERS.has(name) || name === 'eval' || name === 'source' || w[j]?.t === '.' ? j : -1;
  };
  /** What a program that brings something is given: its address, whether it writes a file, and its last word. Null when
   *  what follows is not what a command has there ("curl is a tool"). */
  const bring = (i: number) => {
    const tool = nameOf(w[i].t);
    let address: string | null = null;
    let variable = false;
    let saves = SAVES.has(tool);
    let last = i;
    let open = 0;
    let afterFlag = false;
    let output = false;
    let first = i + 1; // past what closes the name itself: &('irm') 'https://…'
    if (mark(i - 1, '"\'(')) while (first < i + 3 && mark(first, '"\')')) first++;
    for (let j = first; j < w.length && j < i + REACH; j++) {
      const x = w[j];
      if (x.k === 'line' || x.k === 'op') break;
      if (x.k === 'mark') {
        if (x.t === '(') open++;
        else if (x.t === ')' && open-- === 0) break;
        else if (x.t === '>') saves = output = true;
        continue;
      }
      if (x.k === 'word' && isFlag(x.t)) {
        const goes = writesTo(tool, f.s.slice(x.a, x.b));
        output = goes === 'file';
        if (goes) saves = goes !== 'next' && !(output && w[j + 1]?.t === '-');
        afterFlag = true;
        last = j;
        continue;
      }
      if (output) {
        output = false;
        last = j;
        continue;
      }
      const mail = tool === 'finger' ? x.t.lastIndexOf('@') + 1 : 0;
      if (x.k === 'url' || BARE_ADDRESS.test(x.t.slice(mail))) {
        address ??= f.s.slice(x.a + mail, x.b);
      } else if (isVariable(x.t)) variable = true;
      else if (!afterFlag) break; // a plain word where an address goes: this is a sentence
      afterFlag = false;
      last = j;
    }
    return address || variable ? { address, saves, last } : null;
  };
  /** The arguments of a Windows tool from word i: the first address, file on another computer or code among them, and the
   *  last argument. It stops at a word of a sentence. */
  const given = (i: number) => {
    let address: string | null = null;
    let code = false;
    let last = i;
    let afterFlag = false;
    const flags: string[] = [];
    for (let j = i + 1; j < w.length && j < i + REACH; j++) {
      const x = w[j];
      if (x.k === 'line' || x.k === 'op') break;
      if (x.k === 'mark') {
        if (x.t === ')') break;
        afterFlag = x.t === ',' || afterFlag;
        continue;
      }
      const at = x.t.search(/https?:[\\/]/);
      const remote = REMOTE_FILE.exec(x.t);
      if (x.k === 'url' || at >= 0) address ??= f.s.slice(x.a + Math.max(at, 0), x.b);
      else if (remote) address ??= remote[1];
      else if (/^(?:javascript|vbscript|about)(?::|$)/.test(x.t) && f.s.slice(x.a, x.b + 1).includes(':')) code = true;
      else if (BARE_ADDRESS.test(x.t) && /[\\/]/.test(x.t)) address ??= f.s.slice(x.a, x.b);
      else if (isFlag(x.t)) flags.push(x.t);
      else if (!afterFlag && !PROGRAM_FILE.test(x.t) && !LOCAL_PATH.test(x.t) && !isVariable(x.t)) break;
      afterFlag = isFlag(x.t);
      last = j;
    }
    return { address, code, flags, last };
  };
  /** Whether a file is run after the operator at i ("; start x.exe", "& %temp%\x.bat", "&& sh x.sh"); its last word, or -1. */
  const runsFile = (i: number) => {
    let j = past(i + 1);
    if (w[j]?.k === 'word' && PREFIX.has(w[j].t)) j = past(j + 1);
    const x = w[j];
    if (x?.k !== 'word') return -1;
    const isFile = (t: string) => PROGRAM_FILE.test(t) || LOCAL_PATH.test(t) || isVariable(t);
    if (PROGRAM_FILE.test(x.t) || LOCAL_PATH.test(x.t) || (w[i].t === '&' && isVariable(x.t))) return j;
    if (!OPENERS.has(nameOf(x.t))) return -1;
    for (let k = j + 1; k < j + 10 && w[k] && w[k].k !== 'line' && w[k].k !== 'op'; k++) if (w[k].k === 'word' && isFile(w[k].t)) return k;
    return -1;
  };
  /** The base64 word nearest to word i, at most `reach` words before it (or after it, for a negative reach). */
  const base64Near = (i: number, reach: number) => {
    for (let n = 1; n <= Math.abs(reach); n++) {
      const x = w[reach > 0 ? i - n : i + n];
      if (!x || x.k === 'line') return -1;
      if (x.k === 'word' && x.b - x.a >= 16 && B64_WORD.test(f.s.slice(x.a, x.b))) return reach > 0 ? i - n : i + n;
    }
    return -1;
  };
  /** What a base64 word hides, when it is text: the steps of the commands in it. */
  const inside = (i: number): Step[] => {
    const text = depth < 2 ? readBase64(f.s.slice(w[i].a, w[i].b)) : null;
    return text === null ? [] : read(text, depth + 1).filter((c) => c.kind === 'command' && !c.known).flatMap((c) => c.steps);
  };

  /** The last word that named PowerShell on this line, with something for it to do. */
  let powershell = -1;
  for (let i = 0; i < w.length; i++) {
    const x = w[i];
    if (x.k === 'line') {
      powershell = -1;
      continue;
    }
    if (x.k === 'op') {
      const last = x.t === '|' ? -1 : runsFile(i);
      if (last >= 0) add({ k: 'file' }, i, last);
      continue;
    }
    if (x.k !== 'word') continue;
    const name = nameOf(x.t);
    const next = w[i + 1];
    const near = next && next.k !== 'line' && next.k !== 'op' ? next : null;

    if (POWERSHELL.has(name) && !piped(i)) {
      let y = w[past(i + 1)];
      if (y?.k === 'op' && y.t === '&') y = w[past(past(i + 1) + 1)]; // powershell "& {irm …}"
      const busy = !!near && ((near.k === 'word' && isFlag(near.t)) || (!!y && y.k === 'word' && (FETCH.has(nameOf(y.t)) || RUN_TEXT.has(nameOf(y.t)))));
      if (busy) {
        powershell = i;
        add({ k: 'shell' }, i, i);
      }
    } else if (((name === 'cmd' || x.t === '%comspec%') && near && /^\/[a-z]{1,2}$/.test(near.t)) || (name === 'osascript' && near?.t === '-e')) add({ k: 'shell' }, i, i + 1);

    if (isFlag(x.t)) {
      const colon = x.t.indexOf(':');
      const flag = (colon > 0 ? x.t.slice(1, colon) : x.t.slice(1)).replace(/^-/, '');
      const at = colon > 0 ? i : past(i + 1);
      const value = colon > 0 ? x.t.slice(colon + 1) : w[at]?.k === 'word' ? w[at].t : '';
      const upTo = colon > 0 || !value ? i : at;
      if (powershell >= 0) {
        if (abbreviates(flag, 'windowstyle', 1) && value && (abbreviates(value, 'hidden', 1) || value === '1' || value === 'minimized')) add({ k: 'flag', step: 'hidden_window' }, i, upTo);
        else if ((flag === 'ep' || abbreviates(flag, 'executionpolicy', 2)) && (abbreviates(value, 'bypass', 1) || abbreviates(value, 'unrestricted', 2))) add({ k: 'flag', step: 'skip_checks' }, i, upTo);
        else if (abbreviates(flag, 'noprofile', 3)) add({ k: 'flag', step: 'no_profile' }, i, i);
      }
      if (flag === 'ec' || abbreviates(flag, 'encodedcommand', 1)) {
        const code = base64Near(i, -4);
        // With no PowerShell on the line, only when the word is base64 of a readable text.
        if (code >= 0 && (powershell >= 0 || readBase64(f.s.slice(w[code].a, w[code].b)))) add({ k: 'code', inside: inside(code) }, i, code);
      }
      if (flag === 'verb' && value === 'runas') add({ k: 'flag', step: 'admin' }, i, upTo);
      if (flag === 'headless' && nameOf(w[i - 1]?.t ?? '') === 'conhost') add({ k: 'flag', step: 'hidden_window' }, i - 1, i);
      if (x.t === '/min' && w.slice(Math.max(0, i - 4), i).some((y) => y.t === 'start')) add({ k: 'flag', step: 'hidden_window' }, i, i);
      continue;
    }

    if (FETCH.has(name)) {
      const got = bring(i);
      if (got) {
        const shell = handedTo(i);
        let first = shell >= 0 ? shell : i;
        // (New-Object Net.WebClient).DownloadFile(…) starts at its object.
        if (x.t[0] === '.') for (let j = i - 1; j > i - 7; j--) if (w[j]?.t === 'new-object') first = j;
        add({ k: 'fetch', address: got.address, saves: got.saves, wrapped: shell >= 0 }, first, got.last);
        i = Math.max(i, got.last);
      }
    } else if (RUN_TEXT.has(name)) {
      const after = near && (near.k === 'mark' || (near.k === 'word' && near.t[0] === '$'));
      if (piped(i) || startsCommand(i) || after) add({ k: 'run' }, i, i);
    } else if (/scriptblock\]::create$|reflection\.assembly\]::load|\.invokescript$/.test(x.t)) add({ k: 'run' }, i, i);
    else if ((name === 'exec' || name === 'eval') && near?.t === '(' && near.a === x.b) add({ k: 'run' }, i, i); // exec(urlopen('https://…').read())
    else if (/^(?:gcm|get-command|gal|get-alias)$/.test(name) && near?.k === 'word' && /[*?]/.test(near.t)) {
      // &(gcm i*x): a cmdlet picked by a pattern, so that its name is never written.
      add({ k: 'run' }, i, i + 1);
      add({ k: 'flag', step: 'disguised' }, i, i + 1);
    } else if ((SHELLS.has(name) || INTERPRETERS.has(name)) && piped(i)) {
      const end = !near || near.k === 'mark' || (near.k === 'word' && isFlag(near.t)) || near.t === '-';
      if (SHELLS.has(name) || end) add({ k: 'run' }, i, i);
    } else if (name === 'do' && near && (near.t[0] === '%' || near.t === 'call' || near.t === 'cmd')) add({ k: 'run' }, i, i + 1);
    else if (name === 'mshta' || name === 'wscript' || name === 'cscript') {
      const g = given(i);
      if (g.address || g.code) add({ k: 'tool', step: g.address ? (name === 'mshta' ? 'run_page' : 'run_remote') : 'run_code', address: g.address }, i, g.last);
    } else if (name === 'rundll32' || name === 'regsvr32') {
      const g = given(i);
      if (g.address || g.code) add({ k: 'tool', step: g.address ? 'run_remote' : 'run_code', address: g.address }, i, g.last);
    } else if (name === 'msiexec') {
      const g = given(i);
      if (g.address) {
        add({ k: 'tool', step: 'install_remote', address: g.address }, i, g.last);
        if (g.flags.some((t) => /^[-/](?:q[nbrf]?|quiet|passive)$/.test(t))) add({ k: 'flag', step: 'silent' }, i, g.last);
      }
    } else if (name === 'certutil' || name === 'bitsadmin') {
      const g = given(i);
      const asked = name === 'bitsadmin' || g.flags.some((t) => /^[-/](?:urlcache|verifyctl|url)$/.test(t));
      if (g.address && asked) add({ k: 'tool', step: 'tool_download', address: g.address }, i, g.last);
    } else if (REMOTE_FILE.test(x.t) && PROGRAM_FILE.test(x.t)) add({ k: 'tool', step: 'run_remote', address: REMOTE_FILE.exec(x.t)![1] }, i, i);
    else if (name === 'base64' && near && /^(?:-d|-di|-id|--decode)$/.test(near.t)) {
      const code = base64Near(i, 10);
      let from = code >= 0 ? code : i;
      while (mark(from - 1, '"\'')) from--;
      if (w[from - 1]?.t === 'echo' || w[from - 1]?.t === 'printf') from--;
      add({ k: 'code', inside: code >= 0 ? inside(code) : [] }, from, i + 1);
      const shell = handedTo(from); // bash -c "$(echo … | base64 -d)"
      if (shell >= 0) add({ k: 'run' }, shell, shell);
    } else if (/frombase64string$/.test(x.t)) {
      const code = base64Near(i, -4);
      add({ k: 'code', inside: code >= 0 ? inside(code) : [] }, i, code >= 0 ? code : i);
    } else if (name === 'set-executionpolicy') {
      for (let j = i + 1; j < i + 8 && w[j]?.k === 'word'; j++) if (w[j].t === 'bypass' || w[j].t === 'unrestricted') add({ k: 'flag', step: 'skip_checks' }, i, j);
    } else if (/^(?:set|add)-mppreference$/.test(name) && near?.k === 'word' && /^-(?:disable|exclusion)/.test(near.t)) add({ k: 'flag', step: 'antivirus_off' }, i, i + 1);
    else if (name === 'git' && near?.t === 'clone') {
      const g = w.slice(i + 2, i + 8).find((y) => y.k === 'url' || (y.k === 'word' && BARE_ADDRESS.test(y.t)));
      const host = g ? shown(f.s.slice(g.a, g.b)) : null;
      if (g && host) known.push(command([{ id: 'known_clone', args: [host] }], f, x.a, g.b, true));
    } else if (PACKAGES.has(name) && near?.k === 'word') {
      const [tool, verbs] = PACKAGES.get(name)!;
      if (!verbs.length || verbs.includes(near.t)) {
        let last = verbs.length ? i + 1 : i;
        for (let j = last + 1; j < last + 6 && (w[j]?.k === 'word' || w[j]?.k === 'url'); j++) {
          last = j;
          if (!isFlag(w[j].t)) break;
        }
        // A package given by its address, anywhere but on a site for code, is somebody's own download.
        const own = w.slice(i + 1, last + 1).find((y) => y.t.includes('://'));
        const from = own ? f.s.slice(own.a + own.t.search(/[a-z]+:\/\//), own.b) : null;
        if (from && !CODE_HOSTS.has(packageHost(from))) add({ k: 'tool', step: 'install_remote', address: from }, i, last);
        else if (verbs.length || !/^(?:is|and|or|the|a)$/.test(near.t)) known.push(command([{ id: 'known_package', args: [tool] }], f, x.a, w[last].b, true));
      }
    }
  }
  return { parts, known };
}

// Words built from pieces no reading can join: "{1}{0}" -f 'x','ie' · [char]105+[char]101 · $env:comspec[4,24,25]-join''
const BUILT = [
  /["'](?:\{\d{1,2}\}){2,20}["']\s{0,3}-f\s{0,3}["'(]/gi,
  /(?:\[char\]\s{0,2}(?:0x)?[\da-f]{1,4}\s{0,2}\+?\s{0,2}){3,}/gi,
  /\[char\[\]\]\s{0,2}\(/gi,
  /\$(?:env:comspec|pshome|shellid|verbosepreference)\s{0,2}(?:\.tostring\(\)\s{0,2})?\[/gi,
];

// --- 5. from parts to commands ------------------------------------------------------------------------------------------------

const command = (steps: Step[], f: Folded, a: number, b: number, known: boolean, kind: Command['kind'] = 'command'): Command => ({
  start: f.from[a],
  end: f.to[b - 1],
  kind,
  steps,
  known,
});

/** The order steps are told in: what the command brings in and runs first, then how it hides, then the rest. */
const ORDER: readonly StepId[] = [
  'known_installer', 'known_package', 'known_clone', 'download_run', 'run_page', 'run_remote', 'install_remote', 'tool_download',
  'download_run_unseen', 'run_code', 'download', 'paste_run', 'paste_terminal', 'disguised', 'hidden_window', 'antivirus_off', 'skip_checks',
  'admin', 'silent', 'no_profile',
];
const inOrder = (steps: Step[]) => [...steps].sort((p, q) => ORDER.indexOf(p.id) - ORDER.indexOf(q.id));
/** At most this many things are said about one command: a text can name thousands of addresses. */
const MAX_STEPS = 8;
const AN_ADDRESS = /https?:[\\/]{1,3}[^\s"'<>|;()]+/i;

/** Where a command whose first word is at a starts: at the "&", "(" or quote that stands right before it. */
const opened = (s: string, a: number) => a - /(?:[&.] ?(?=[({"']))?[({"']{0,4}$/.exec(s.slice(Math.max(0, a - 8), a))![0].length;
/** Where a command from a to b ends once the quotes and brackets it opened are closed ('… | iex"'). */
function closed(s: string, a: number, b: number): number {
  const open: string[] = [];
  for (let i = a; i < b; i++) {
    const c = s[i];
    if (c === open[open.length - 1]) open.pop();
    else if (c === '(') open.push(')');
    else if (c === '{') open.push('}');
    else if (c === '"' || c === "'") open.push(c);
  }
  let end = b;
  while (open.length && s[end] === open.pop()) end++;
  return end;
}

/** The command a run of parts makes, or null when together they do not bring something and run it. */
function judge(group: Found[], f: Folded): Command | null {
  const a = group[0].a;
  let b = 0;
  const has = new Set<string>();
  let saved = false;
  /** A file is run after something was saved ("curl -o x.exe … && x.exe"). */
  let runsSaved = false;
  for (const p of group) {
    b = Math.max(b, p.b);
    has.add(p.k === 'flag' ? p.step : p.k);
    if ((p.k === 'fetch' && p.saves) || (p.k === 'tool' && p.step === 'tool_download')) saved = true;
    if (p.k === 'file' && saved) runsSaved = true;
  }
  const steps = new Map<string, Step>();
  const say = (id: StepId, ...args: string[]) => {
    if (steps.size < MAX_STEPS) steps.set([id, ...args].join(' '), { id, args });
  };
  const sayFrom = (id: StepId, address: string | null) => {
    const host = address && shown(address);
    if (host) say(id, host);
    else say('download_run_unseen');
  };
  const disguised = f.tricks[b - 1] > (a > 0 ? f.tricks[a - 1] : 0);
  // An address kept in a variable ("$u='https://…'; irm $u | iex") is looked for just before the command.
  const before = () => AN_ADDRESS.exec(f.s.slice(Math.max(0, a - GAP), a).split('\n').pop()!)?.[0] ?? null;

  let brought = 0;
  const official: { name: string; address: string }[] = [];
  const addresses: (string | null)[] = [];
  for (const p of group) {
    if (p.k !== 'fetch' || !(has.has('run') || p.wrapped || (p.saves && runsSaved))) continue;
    brought++;
    const address = p.address ?? (addresses.length < MAX_STEPS ? before() : null);
    const name = address && officialInstaller(address);
    if (address && name) official.push({ name, address });
    if (addresses.length < MAX_STEPS) addresses.push(address);
  }
  const known = brought > 0 && official.length === brought && !disguised && !['tool', 'code', 'hidden_window', 'antivirus_off', 'disguised'].some((k) => has.has(k));
  if (known) for (const { name, address } of official) say('known_installer', name, shown(address)!);
  else for (const address of addresses) sayFrom('download_run', address);
  for (const p of group) {
    if (p.k === 'fetch' && !brought && has.has('hidden_window')) {
      const host = p.address && shown(p.address);
      if (host) say('download', host);
    } else if (p.k === 'tool') {
      if (p.step === 'run_code') say('run_code');
      else sayFrom(p.step === 'tool_download' && runsSaved ? 'download_run' : p.step, p.address);
    } else if (p.k === 'code' && (has.has('run') || has.has('shell') || p.inside.length)) {
      // base64 on its own is not a command: something must run it, PowerShell be given it, or its text be one.
      for (const x of p.inside) say(x.id, ...x.args);
      say('disguised');
    }
  }
  if (!steps.size) return null;
  if (disguised) say('disguised');
  for (const p of group) if (p.k === 'flag') say(p.step);
  const start = opened(f.s, a);
  return command(inOrder([...steps.values()]), f, start, closed(f.s, start, b), known);
}

/** The commands the parts of a text make, in reading order. */
function join(parts: Found[], f: Folded): Command[] {
  const out: Command[] = [];
  let open: Found[] = [];
  let runs = false;
  let brings = false;
  const close = () => {
    const c = open.length ? judge(open, f) : null;
    if (c) out.push(c);
    open = [];
    runs = brings = false;
  };
  let line = f.s.indexOf('\n');
  for (const p of parts.sort((x, y) => x.a - y.a || y.b - x.b)) {
    if (line >= 0 && line < p.a) {
      close(); // a command ends with its line
      line = f.s.indexOf('\n', p.a);
    }
    const last = open[open.length - 1];
    // Too far apart, or a new command after one that is already whole ("1) irm a | iex 2) irm b | iex").
    const another = runs && brings && (p.k === 'fetch' || p.k === 'shell') && !/[|;&({"'=]\s{0,3}$/.test(f.s.slice(Math.max(0, p.a - 12), p.a));
    if (last && (another || p.a - last.b > GAP)) close();
    open.push(p);
    runs ||= p.k === 'run' || p.k === 'file';
    brings ||= p.k === 'fetch';
  }
  close();
  return out;
}

// --- 6. "paste this into Run": the instruction, when the command itself is somewhere else ---------------------------------------

const W0 = '(?<![\\p{L}\\p{N}_])';
const W1 = '(?![\\p{L}\\p{N}_])';
/** Windows' Run box: "Win + R", "the Windows key and R", "abre Ejecutar". */
const RUN_BOX = new RegExp(
  `(?:\u229E|${W0}win(?:dows)?(?: ?(?:key|button|logo|icon)){0,2}|${W0}tecla (?:de )?(?:win(?:dows)?|\u229E))\\s{0,3}(?:\\+|-|&|and|y|m[aá]s)\\s{0,3}` +
    `(?:press |hit |tap |pulsa |presiona )?(?:the |la )?(?:letter |letra |tecla )?["']?r["']?${W1}` +
    `|${W0}run ?(?:box|dialog(?:ue)?(?: box)?|window|command box|prompt)${W1}` +
    `|${W0}(?:ventana|cuadro|cuadro de di[aá]logo|aplicaci[oó]n|app|programa) (?:de )?["']?ejecutar["']?${W1}` +
    `|${W0}(?:abre|abrir|abra|abrimos|open) (?:el |la |the )?["']?(?:ejecutar|run)["']?(?=\\s{0,2}(?:$|[\\n.,;:()+]|and${W1}|then${W1}|y${W1}|e${W1}))`,
  'giu',
);
const TERMINAL = new RegExp(
  `${W0}(?:(power ?shell)|(command (?:prompt|window)|ventana de comandos|cmd(?!\\s?\\+?\\s?v${W1})|s[ií]mbolo del sistema|consola de (?:windows|comandos)|l[ií]nea de comandos)|(terminal))${W1}`,
  'giu',
);
const PASTE = new RegExp(
  `${W0}(?:paste|pasting|pega(?:r|lo|la|d|mos)?|p[eé]ga(?:lo|la)|pegue)${W1}|(?:${W0}(?:ctrl|control|cmd|command)|\u2318)\\s?\\+?\\s?v${W1}`,
  'giu',
);
/** What is pasted, right after the verb: "this command", "el siguiente código". */
const A_COMMAND = new RegExp(
  `^\\s{0,3}(?:(?:in|this|the|that|following|below|my|your|este|el|ese|esta|la|siguiente|mi|nuestro|power ?shell|cmd)\\s{1,3}){0,4}` +
    `(?:commands?|codes?|scripts?|lines?|comandos?|c[oó]digos?|l[ií]neas?)${W1}`,
  'iu',
);
/** Nothing said about what is pasted, or only "it": still an instruction ("… and paste. Then Enter"), unlike "copy and paste
 *  shortcuts". */
const IT = new RegExp(`^\\s{0,2}(?:$|[^\\p{L}\\p{N}\\s]|(?:it|this|that|here|below|and|then|the following|what|esto|eso|lo|aqu[ií]|abajo|y|e|luego|con)${W1})`, 'iu');
/** "…into PowerShell": the words that lead from what is pasted to where. */
const INTO = new RegExp(`${W0}(?:in(?:to)?|inside|to|on|en|dentro de|a)\\s+(?:(?:the|your|a|an|el|la|tu|una?|windows|admin(?:istrator)?|elevated)\\s+){0,3}["'(]{0,2}$`, 'iu');
/** The words that open a terminal, right before its name: a text about PowerShell is not a request to open it. */
const OPENS = new RegExp(
  `${W0}(?:open|launch|start|run|search|type|click|select|choose|pick|go to|abr(?:e|ir|a|imos)|ejecut(?:a|ar)|inici(?:a|ar)|busca|escribe|ve a|entra en|selecciona|elige)${W1}[^.!?\\n]{0,30}$|` +
    `(?:^|[.!?\\n]\\s{0,3}|[>:→›]\\s{0,2})(?:\\d{1,2}[.)]\\s{0,2}|[^\\p{L}\\p{N}\\s]{1,3}\\s{0,2})?(?:(?:in|en)\\s+)?["'(]{0,2}(?:windows )?$`,
  'iu',
);
/** Another keyboard shortcut: "Win + R" and "Ctrl + V" side by side are a list of shortcuts, not steps to follow. */
const SHORTCUT = new RegExp(`${W0}(?:win(?:dows)?(?: key)?|ctrl|control|alt|shift|cmd) ?\\+ ?(?!(?:r|v|c|x|a|shift|enter|intro)${W1})[\\p{L}\\p{N}]{1,9}${W1}`, 'iu');
/** What else gets pasted near "Win + R" in honest tutorials: a path, a file, a link; a command for a game or a chat. */
const NOT_A_COMMAND = new RegExp(
  `%\\w{1,40}%|\\.minecraft|shell:|(?<![a-z])[a-z]:[\\\\/]|${W0}(?:folders?|director(?:y|ies)|carpetas?|directorios?|mods?|files?|archivos?|ficheros?|jars?|paths?|rutas?|` +
    `links?|enlaces?|url|address|direcci[oó]n|\\p{L}+\\.(?:py|js|ts|lua|java|txt|json|cfg|ini|ya?ml|html|css|php|cs|cpp)|command blocks?|bloques? de comandos?|chat|discord|browser|navegador|f12|(?<!enter |windows |win |ctrl |control )keys?|clave)${W1}`,
  'iu',
);
/** How far apart, in characters, "open Run" and "paste" may be (steps on their own lines), and "paste" and "into Run". */
const BEFORE = 160;
const AFTER = 80;
/** Programs of the system that check, repair or show something: pasting one of these is no warning sign. */
const SYSTEM = new Set([
  'sfc', 'dism', 'chkdsk', 'ipconfig', 'netsh', 'ping', 'tracert', 'pathping', 'powercfg', 'systeminfo', 'gpupdate', 'winver', 'dxdiag', 'msconfig',
  'msinfo32', 'wsreset', 'cleanmgr', 'defrag', 'shutdown', 'tasklist', 'taskkill', 'hostname', 'whoami', 'dir', 'cd', 'cls', 'mkdir', 'tree',
  'rmdir', 'bcdedit', 'fsutil', 'diskpart', 'regedit', 'services.msc', 'devmgmt.msc', 'ls', 'pwd', 'killall', 'softwareupdate', 'color', 'title', 'echo',
  'calc', 'notepad', 'control', 'taskmgr', 'mrt', 'perfmon', 'resmon', 'ncpa.cpl', 'appwiz.cpl', 'firewall.cpl', 'prefetch', 'temp', 'recent',
]);
/** A command written out on a line: a cmdlet, or a program with a flag, a variable or a folder... */
const WRITTEN = new RegExp(
  `^(?:(?:get|set|remove|add|new|enable|disable|start|stop|restart|clear|update|repair|optimize|test)-[a-z]{3,40}(?![\\p{L}\\p{N}-])|` +
    `[a-z][\\w.-]{0,30}(?=\\s)[^\\n]{0,80}?\\s(?:--?[a-z]|/[a-z]{1,12}(?![\\p{L}\\p{N}/.])|\\$\\w|~/))`,
  'iu',
);
/** ...or a line of its own that starts like a program ("ollama run llama3", "code ."), not like a sentence... */
const PROGRAM = /^[a-z][a-z0-9_-]{1,24}(?:\.exe)?(?: [^\s,;]{1,60}){0,8}\s*$/;
const SENTENCE = new RegExp(
  `^(?:press|hit|click|tap|wait|then|now|enter|done|open|copy|paste|type|go|run|links?|downloads?|password|pass|here|step|restart|reboot|enjoy|watch|check|get|use|join|subscribe|follow|activate|` +
    `pulsa|presiona|dale|haz|espera|luego|despu[eé]s|ahora|abre|copia|pega|escribe|ejecuta|enlace|descarga|contrase[ñn]a|clave|paso|listo|reinicia|mira|[uú]nete|suscr[ií]bete|sigue|activa)${W1}|` +
    `${W0}(?:the|your|you|and|it|is|this|that|from|el|la|los|las|tu|y|de|del|que|para|con|este|esta)${W1}`,
  'iu',
);
/** ...unless it could do anything (a shell, a program that runs other programs, Defender's settings) or brings a program. */
const OPAQUE = /power ?shell|pwsh|\bcmd\b|mshta|rundll|regsvr|[wc]script|\biex\b|\birm\b|\biwr\b|invoke-|start-process|base64|mppreference|bypass|unrestricted/i;
const HAS_ADDRESS = /https?:|\b[a-z0-9-]{1,63}\.[a-z]{2,24}\//i;
const A_PROGRAM = /\.(?:exe|msi|msix|bat|cmd|ps1|vbs|js|hta|scr|dll|jar|sh|py|dmg|pkg|app|zip|rar|7z)(?![\p{L}\p{N}])/iu;

/** Whether the text shows, right after "paste this", a command that brings nothing in: the instruction is about that. */
function showsHarmless(after: string): boolean {
  // What follows ":" or the end of the line, without its number, prompt or bullet; else the rest of the sentence.
  const apart = /^[^:\n]{0,40}[:\n]/.exec(after);
  const line = after.slice(apart?.[0].length ?? 0).replace(/^[^\p{L}\p{N}]{1,12}(?:\d{1,2}[.)]\s{0,3})?/u, '').split('\n')[0];
  const address = AN_ADDRESS.exec(line)?.[0];
  if (address && officialInstaller(address)) return true;
  if (OPAQUE.test(line) || (HAS_ADDRESS.test(line) && A_PROGRAM.test(line))) return false;
  const first = /^[a-z][\w.-]{0,30}/i.exec(line)?.[0].toLowerCase() ?? '';
  return WRITTEN.test(line) || (!!apart && (SYSTEM.has(first.replace(/\.exe$/, '')) || (PROGRAM.test(line) && !SENTENCE.test(line))));
}

/** Every "open Run or PowerShell … paste" of a text, and "paste … into Run", except where what is pasted is plainly
 *  something else, or is written right there and brings nothing in. */
function pastes(f: Folded, commands: Command[]): Command[] {
  const places: { a: number; b: number; step: Step }[] = [];
  for (const m of f.s.matchAll(RUN_BOX)) places.push({ a: m.index, b: m.index + m[0].length, step: { id: 'paste_run', args: [] } });
  for (const m of f.s.matchAll(TERMINAL)) {
    places.push({ a: m.index, b: m.index + m[0].length, step: { id: 'paste_terminal', args: [m[1] ? 'PowerShell' : m[2] ? 'CMD' : 'Terminal'] } });
  }
  /** Whether a place named before the paste is one the reader is told to open. */
  const toOpen = (p: { a: number; step: Step }) => p.step.id === 'paste_run' || OPENS.test(f.s.slice(Math.max(0, p.a - 60), p.a));
  places.sort((p, q) => p.a - q.a);
  const out: Command[] = [];
  let k = 0; // the first place that does not end before the paste at hand
  let c = 0; // the first command that does not end before what is pasted
  for (const m of places.length ? f.s.matchAll(PASTE) : []) {
    const a = m.index;
    const b = a + m[0].length;
    while (k < places.length && places[k].b <= a) k++;
    const object = A_COMMAND.exec(f.s.slice(b, b + 90))?.[0].length ?? 0;
    // "Paste this command into PowerShell" names its place; else the place comes first: "Win + R, then Ctrl + V".
    const next = places[k];
    const into = next && next.a >= b && next.a - b <= AFTER && !/[.!?\n]\s/.test(f.s.slice(b, next.a)) && INTO.test(f.s.slice(b, next.a)) ? next : null;
    const place = into ?? (k > 0 && a - places[k - 1].b <= BEFORE && toOpen(places[k - 1]) ? places[k - 1] : null);
    if (!place || (!into && !object && !/v$/i.test(m[0]) && !IT.test(f.s.slice(b, b + 20)))) continue;
    if (SHORTCUT.test(f.s.slice(Math.max(0, Math.min(place.a, a) - 80), b + 80))) continue;
    const end = Math.max(b + object, into?.b ?? 0);
    const around = object ? f.s.slice(b + object, b + object + 24) : `${into ? '' : f.s.slice(place.b, a)} \n ${f.s.slice(b, b + 40).split('\n')[0]}`;
    if (NOT_A_COMMAND.test(around)) continue;
    // The command it is about, when the text shows it: the next one, or the one just before.
    while (c < commands.length && commands[c].end <= f.from[end - 1]) c++;
    const start = Math.min(place.a, a);
    if (out.length && f.from[start] < out[out.length - 1].end) continue; // the same place, said once
    const about =
      commands[c] && commands[c].start - f.to[end - 1] <= 400 ? commands[c] : c > 0 && f.from[start] - commands[c - 1].end <= GAP ? commands[c - 1] : null;
    if (!about && showsHarmless(f.s.slice(end, end + 200))) continue;
    out.push(command([place.step], f, start, end, about?.known ?? false, 'paste'));
  }
  return out;
}

// --- 7. all of it -----------------------------------------------------------------------------------------------------------------

/** Without one of these there is no command and no instruction to paste one: most texts are done after this one look. */
const ANY =
  /power ?shell|pwsh|irm|iwr|iex|invoke-|bitstransfer|curl|wget|fetch|finger|nslookup|dnsname|aria2c|download(?:string|file|data)|openread|urlopen|urlretrieve|mshta|rundll32|regsvr32|script|certutil|bitsadmin|msiexec|base64|\\\\|-enc|past(?:e|ing)|p[eé]g[au]|\+\s?v|\u2318|winget|choco|scoop|pip|npm|npx|yarn|conda|bun|uv|brew|apt|dnf|yum|pacman|snap|flatpak|cargo|gem|docker|git clone/i;

function read(text: string, depth: number): Command[] {
  const f = fold(text);
  if (!ANY.test(f.s)) return [];
  const { parts, known } = scan(f, tokens(f.s), depth);
  for (const re of BUILT) {
    for (const m of f.s.matchAll(re)) {
      const at = { a: m.index, b: m.index + m[0].length };
      parts.push({ k: 'flag', step: 'disguised', ...at }, { k: 'run', ...at });
    }
  }
  const found = join(parts, f);
  // A known command inside another one is part of it.
  let k = 0;
  const apart = known.filter((c) => {
    while (k < found.length && found[k].end <= c.start) k++;
    return !(k < found.length && found[k].start < c.end);
  });
  const commands = [...found, ...apart].sort((p, q) => p.start - q.start);
  // What base64 hides is only searched for commands, not for instructions; and an instruction with a command inside it is
  // told by the command.
  let c = 0;
  const asked = (depth > 0 ? [] : pastes(f, commands)).filter((p) => {
    while (c < commands.length && commands[c].end <= p.start) c++;
    return !(c < commands.length && commands[c].start < p.end);
  });
  return [...commands, ...asked].sort((p, q) => p.start - q.start);
}

/**
 * Every command of a text that downloads and runs code, every instruction to paste one into Run or a terminal, and the
 * known commands of developer tools, in reading order.
 */
export const findCommands = (text: string): Command[] => read(text, 0);

const GLUED = /h(?:tt|xx)ps?:|[a-z0-9-]\.[a-z0-9-]{2,63}[\\/]/i;
/** A word with an address glued to it ("a.exehxxps://…", "-cexample.com/x"), disarmed; any other word as it is. */
const disarmed = (word: string) => (GLUED.test(word) ? word.replace(/(?<=[\p{L}\p{N}])\.(?=[\p{L}\p{N}])/gu, '[.]').replace(/http/gi, 'hxxp') : word);

/**
 * A command made fit to show: on one line, each address cut to its disarmed host ("example[.]com/…"), each long run of
 * characters cut, and at most `max` characters, cut at a word.
 */
export function quoteCommand(text: string, max: number): string {
  const f = fold(text);
  let out = '';
  let at = 0;
  /** The program whose arguments these are, and whether the next word is the file it writes. */
  let tool = '';
  let file = false;
  let clipped = false;
  for (const x of tokens(f.s)) {
    const raw = f.s.slice(x.a, x.b);
    if (clipped && x.t === '=') {
      at = x.b; // the padding of a base64 word cut just before
      continue;
    }
    // Where the address starts in the word: at its scheme, after "user@", or at once when it is written without one.
    const url = x.t.search(/https?:[\\/]/);
    const from = url >= 0 ? url : x.t.lastIndexOf('@') + 1;
    const bare = x.k === 'word' && BARE_ADDRESS.test(x.t.slice(from)) && !file && (from > 0 || FETCH.has(tool) || /[\\/]/.test(x.t));
    const remote = REMOTE_FILE.exec(x.t)?.[1];
    const host = remote ? remote.replaceAll('.', '[.]') : url >= 0 || bare ? shown(raw.slice(from)) : null;
    if (x.a > at || x.k === 'line') out += ' ';
    if (host) {
      out += `${remote ? '' : disarmed(raw.slice(0, from))}${host}${/[^:\\/][\\/?#]./.test(raw.slice(from)) ? '/\u2026' : ''}`;
      tool = '';
    } else if (x.k !== 'line') out += url >= 0 ? '\u2026' : raw.length > 32 ? `${disarmed(raw).slice(0, 8)}\u2026` : disarmed(raw);
    clipped = !host && raw.length > 32;
    at = x.b;
    if (x.k === 'word') file = isFlag(x.t) && writesTo(tool, raw) === 'file';
    if (x.k === 'word' && !isFlag(x.t)) tool = nameOf(x.t);
    else if (x.k === 'op' || x.k === 'line') tool = '';
  }
  // Without the quotes the text put around the whole of it.
  out = out.replace(/\s+/g, ' ').trim().replace(/^(["'])([^"']*)\1$/, '$2');
  if (out.length <= max) return out;
  const cut = out.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.\u2026]+$/, '')}\u2026`;
}
