// GENERATED FILE: do not edit. Made by dev/build-api-signals.mjs (npm run build:api) with esbuild 0.28.2 from
// src/signals.ts, src/command.ts, src/defang.ts and extension/src/logic.ts, so /api/video runs the census's and the
// extension's own signal code as plain JavaScript. test/video.test.ts fails when this file no longer matches those sources: run
// npm run build:api again and commit the result.
// src/defang.ts
var URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/gi;
function defang(url) {
  return url.replace(/^http/i, "hxxp").replace(/\./g, "[.]");
}
function trimEnd(link) {
  let end = link.length;
  while (end > 0 && ".,;:!?".includes(link[end - 1])) end--;
  return end === link.length ? link : link.slice(0, end);
}
function trimDots(host) {
  let end = host.length;
  while (end > 0 && host[end - 1] === ".") end--;
  return end === host.length ? host : host.slice(0, end);
}
var BARE_LINK = /(?<![\p{L}\p{N}_@./:-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\.?\/[^\s<>"')\]]*/giu;
function findLinks(text) {
  const found = [];
  for (const m of text.matchAll(URL_RE)) {
    const link = trimEnd(m[0]);
    found.push({ start: m.index, end: m.index + link.length, url: link, bare: false });
  }
  const full = found.length;
  let k = 0;
  for (const m of text.matchAll(BARE_LINK)) {
    const link = trimEnd(m[0]);
    const end = m.index + link.length;
    while (k < full && found[k].end <= m.index) k++;
    if (k < full && found[k].start < end) continue;
    found.push({ start: m.index, end, url: `https://${link}`, bare: true });
  }
  return found.sort((a, b) => a.start - b.start);
}
function hostOf(url) {
  try {
    return trimDots(new URL(url).hostname.toLowerCase()).replace(/^www\./, "");
  } catch {
    return null;
  }
}

// src/command.ts
var DOUBLE_QUOTES = '"\u201C\u201D\u201E\u201F\xAB\xBB\u2033\uFF02';
var SINGLE_QUOTES = "'\u2018\u2019\u201A\u201B\u2032\uFF07";
var isQuote = (c) => c !== void 0 && c !== "" && (DOUBLE_QUOTES.includes(c) || SINGLE_QUOTES.includes(c));
var DASHES = "\u2010\u2011\u2012\u2013\u2014\u2015\u2212";
var UNSEEN = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/;
var WORD_UNIT = /[\p{L}\p{N}_$%]/u;
var isWord = (c) => c !== void 0 && c !== "" && WORD_UNIT.test(c);
var isBlank = (c) => c === " " || c === "	" || c === "\xA0";
function fold(text) {
  const s = [];
  const from = [];
  const to = [];
  const tricks = [];
  let undone = 0;
  const put = (c, a, b) => {
    s.push(c);
    from.push(a);
    to.push(b);
    tricks.push(undone);
  };
  const nextLine = (i) => text[i] === "\n" ? i + 1 : text[i] === "\r" && text[i + 1] === "\n" ? i + 2 : -1;
  for (let i = 0; i < text.length; ) {
    const c = text[i];
    const before = s[s.length - 1];
    if (c >= "a" && c <= "z" && c !== "h" || c >= "0" && c <= "9" || c === "\n") {
      put(c, i, i + 1);
      i++;
    } else if (c === "`" || c === "^" || c === "\\") {
      const on = isBlank(before) ? nextLine(i + 1) : -1;
      if (on >= 0) {
        put(" ", i, on);
        i = on;
      } else if (c !== "\\" && isWord(before) && isWord(text[i + 1])) {
        undone++;
        i++;
      } else if (c === "^" && i + 1 < text.length && '|&<>()"'.includes(text[i + 1])) i++;
      else {
        put(c, i, i + 1);
        i++;
      }
    } else if (isQuote(c)) {
      const plain = DOUBLE_QUOTES.includes(c) ? '"' : "'";
      if (before !== void 0 && !isBlank(before) && before !== "\n") {
        let j = i + 1;
        while (j < i + 5 && isBlank(text[j])) j++;
        if (text[j] === "+") {
          j++;
          for (const stop = j + 4; j < stop && isBlank(text[j]); ) j++;
          if (isQuote(text[j])) {
            undone++;
            i = j + 1;
            continue;
          }
        }
        if (isWord(before) && text[i + 1] === c && isWord(text[i + 2])) {
          undone++;
          i += 2;
          continue;
        }
      }
      put(plain, i, i + 1);
      i++;
    } else if (c === "[" && text.startsWith("[.]", i)) {
      put(".", i, i + 3);
      i += 3;
    } else if ((c === "h" || c === "H") && /^xxp/i.test(text.slice(i + 1, i + 4)) && !isWord(before)) {
      for (const [k, x] of [..."http"].entries()) put(x, i + k, i + k + 1);
      i += 4;
    } else if (c === "\r") {
      if (text[i + 1] !== "\n") put("\n", i, i + 1);
      i++;
    } else if (UNSEEN.test(c)) i++;
    else {
      put(DASHES.includes(c) ? "-" : /\s/.test(c) ? " " : c, i, i + 1);
      i++;
    }
  }
  return { s: s.join(""), from, to, tricks };
}
var TOKEN = /(\n)|(https?:[\\/]{1,3}(?:[^\s"'`<>|;&(){}]|&(?=[\w%.-]{1,64}=))+)|(\|\||&&|[|;&])|([()"'`{}<>,=])|([^\s"'`|;&(){}<>,=]+)/gi;
var BULLET = /^[^\p{L}\p{N}_%$@~+.\\/[\]-]+/u;
function tokens(s) {
  const out = [];
  for (const m of s.matchAll(TOKEN)) {
    const k = m[1] ? "line" : m[2] ? "url" : m[3] ? "op" : m[4] ? "mark" : "word";
    let a = m.index;
    let b = a + m[0].length;
    if (k === "word" || k === "url") {
      while (b - a > 1 && ".:!?".includes(s[b - 1])) b--;
      const bullet = BULLET.exec(m[0])?.[0].length ?? 0;
      if (bullet < b - a) a += bullet;
    }
    out.push({ k, a, b, t: s.slice(a, b).toLowerCase() });
  }
  return out;
}
var METHODS = /* @__PURE__ */ new Set([
  "downloadstring",
  "downloadfile",
  "downloaddata",
  "downloadstringasync",
  "downloadfileasync",
  "openread",
  "getstringasync",
  "getbytearrayasync",
  "urlopen",
  "urlretrieve"
]);
function nameOf(t) {
  let w = t.slice(Math.max(t.lastIndexOf("/"), t.lastIndexOf("\\")) + 1);
  if (w.endsWith(".exe")) w = w.slice(0, -4);
  const dot = w.lastIndexOf(".");
  if (dot >= 0 && METHODS.has(w.slice(dot + 1))) return w.slice(dot + 1);
  return w[0] === "." || w[0] === "$" || w[0] === "@" ? w.slice(1) : w;
}
var isFlag = (t) => t.length > 1 && t[0] === "-" || /^\/[a-z?]{1,24}(?::|$)/.test(t);
var isVariable = (t) => t[0] === "$" && t.length > 1 || /^%\w{1,40}%?/.test(t);
var BARE_ADDRESS = /^(?:(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){1,8}(?:[a-z]{2,24}|xn--[a-z0-9-]{1,59})|(?:\d{1,3}\.){3}\d{1,3})(?::\d{1,5})?(?:[\\/?#].*)?$/;
var REMOTE_FILE = /^[\\/]{2}([a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){1,8}|[a-z0-9-]{1,63}(?=@))(?:@[a-z0-9]{1,5}){0,2}[\\/]/;
var PROGRAM_FILE = /\.(?:exe|msi|msix|appx|bat|cmd|ps1|vbs|vbe|js|jse|wsf|hta|scr|pif|dll|cpl|lnk|jar|sh|py|pyw|run|appimage|dmg|pkg|app|command|deb|rpm)$/;
var LOCAL_PATH = /^(?:\.{1,2}[\\/]|~[\\/]|%\w{1,40}%|\$env:|\$home|[a-z]:[\\/]|\/(?:tmp|var|usr|home|opt|private)\/)/;
function shown(address) {
  const host = hostOf(/^https?:/i.test(address) ? address : `https://${address}`);
  return host ? host.replaceAll(".", "[.]") : null;
}
var OFFICIAL = [
  ["Homebrew", "raw.githubusercontent.com", /^\/Homebrew\/install\/(?:HEAD|main|master)\/install\.sh$/i],
  ["nvm", "raw.githubusercontent.com", /^\/nvm-sh\/nvm\/v\d{1,3}\.\d{1,3}\.\d{1,3}\/install\.sh$/],
  ["Oh My Zsh", "raw.githubusercontent.com", /^\/ohmyzsh\/ohmyzsh\/master\/tools\/install\.sh$/],
  ["Oh My Zsh", "install.ohmyz.sh", /^\/?$/],
  ["Rust", "sh.rustup.rs", /^\/?$/],
  ["uv", "astral.sh", /^\/uv\/(?:\d{1,3}\.\d{1,3}\.\d{1,3}\/)?install\.(?:sh|ps1)$/],
  ["Ruff", "astral.sh", /^\/ruff\/(?:\d{1,3}\.\d{1,3}\.\d{1,3}\/)?install\.(?:sh|ps1)$/],
  ["npm", "www.npmjs.com", /^\/install\.sh$/],
  ["Bun", "bun.sh", /^\/install(?:\.ps1)?$/],
  ["Bun", "bun.com", /^\/install(?:\.ps1)?$/],
  ["Deno", "deno.land", /^\/install\.(?:sh|ps1)$/],
  ["pnpm", "get.pnpm.io", /^\/install\.(?:sh|ps1)$/],
  ["Scoop", "get.scoop.sh", /^\/?$/],
  ["Chocolatey", "community.chocolatey.org", /^\/install\.ps1$/],
  ["Poetry", "install.python-poetry.org", /^\/?$/],
  ["Docker", "get.docker.com", /^\/?$/],
  ["fnm", "fnm.vercel.app", /^\/install$/],
  ["SDKMAN", "get.sdkman.io", /^\/?$/],
  ["Starship", "starship.rs", /^\/install\.sh$/],
  ["Ollama", "ollama.com", /^\/install\.(?:sh|ps1)$/],
  ["Claude Code", "claude.ai", /^\/install\.(?:sh|ps1|cmd)$/],
  // Not a developer tool, but the one system utility legitimate videos teach with this command, at its own address.
  ["WinUtil", "christitus.com", /^\/win(?:dev)?$/]
];
function officialInstaller(address) {
  try {
    const u = new URL(/^https?:/i.test(address) ? address : `https://${address}`);
    if (u.protocol !== "https:" || u.username || u.password || u.port || u.search || u.hash) return null;
    return OFFICIAL.find(([, host, path]) => u.hostname === host && path.test(u.pathname))?.[0] ?? null;
  } catch {
    return null;
  }
}
var PACKAGES = /* @__PURE__ */ new Map([
  ["winget", ["winget", ["install", "upgrade"]]],
  ["choco", ["Chocolatey", ["install", "upgrade"]]],
  ["scoop", ["Scoop", ["install"]]],
  ["pip", ["pip", ["install"]]],
  ["pip3", ["pip", ["install"]]],
  ["pipx", ["pipx", ["install", "run"]]],
  ["uv", ["uv", ["add", "pip", "tool"]]],
  ["conda", ["conda", ["install", "create"]]],
  ["npm", ["npm", ["install", "i", "add", "ci", "create", "init", "exec"]]],
  ["npx", ["npm", []]],
  ["yarn", ["yarn", ["add", "create", "dlx", "install"]]],
  ["pnpm", ["pnpm", ["add", "install", "i", "create", "dlx"]]],
  ["bun", ["Bun", ["add", "install", "create", "x"]]],
  ["bunx", ["Bun", []]],
  ["brew", ["Homebrew", ["install"]]],
  ["apt", ["apt", ["install"]]],
  ["apt-get", ["apt", ["install"]]],
  ["dnf", ["dnf", ["install"]]],
  ["yum", ["yum", ["install"]]],
  ["pacman", ["pacman", ["-s", "-sy", "-syu"]]],
  ["snap", ["snap", ["install"]]],
  ["flatpak", ["Flatpak", ["install"]]],
  ["cargo", ["Cargo", ["install", "add"]]],
  ["gem", ["RubyGems", ["install"]]],
  ["docker", ["Docker", ["run", "pull"]]]
]);
var CODE_HOSTS = /* @__PURE__ */ new Set(["github.com", "gitlab.com", "bitbucket.org", "codeberg.org", "huggingface.co"]);
var packageHost = (address) => hostOf(address) ?? /^[a-z]+:\/\/(?:[^\s/@]*@)?([a-z0-9.-]+):(?!\d)[^@]*$/i.exec(address)?.[1].toLowerCase() ?? "";
var POWERSHELL = /* @__PURE__ */ new Set(["powershell", "pwsh"]);
var FETCH = /* @__PURE__ */ new Set([
  "irm",
  "iwr",
  "invoke-restmethod",
  "invoke-webrequest",
  "start-bitstransfer",
  "resolve-dnsname",
  "curl",
  "wget",
  "fetch",
  "aria2c",
  "finger",
  "nslookup",
  ...METHODS
]);
var SAVES = /* @__PURE__ */ new Set(["start-bitstransfer", "downloadfile", "downloadfileasync", "urlretrieve", "aria2c", "wget"]);
var RUN_TEXT = /* @__PURE__ */ new Set(["iex", "invoke-expression"]);
var SHELLS = /* @__PURE__ */ new Set(["sh", "bash", "zsh", "dash", "ksh", "fish", "cmd", "powershell", "pwsh", "osascript"]);
var INTERPRETERS = /* @__PURE__ */ new Set(["python", "python2", "python3", "py", "perl", "ruby", "node", "php"]);
var PREFIX = /* @__PURE__ */ new Set(["sudo", "env", "doas", "exec", "nohup", "command", "then"]);
var OPENERS = /* @__PURE__ */ new Set(["start", "start-process", "saps", "invoke-item", "ii", "call", "open", "chmod", "msiexec", "rundll32", "regsvr32", "wscript", "cscript", "java", "explorer", "installer", ...SHELLS, ...INTERPRETERS]);
function writesTo(tool, flag) {
  if (/^(?:--output(?:-document)?|-outf\w*|-dest\w*)$/i.test(flag)) return "file";
  if (/^-[a-z]{0,8}o-$/i.test(flag)) return "next";
  if (tool === "curl" && (/^-[a-zA-Z]{0,8}O[a-zA-Z]{0,8}$/.test(flag) || flag === "--remote-name")) return "own";
  if (tool === "wget" ? /^-[a-zA-Z]{0,8}O$/.test(flag) : /^-[a-zA-Z]{0,8}o$/.test(flag)) return "file";
  return null;
}
var REACH = 48;
var GAP = 240;
var B64_MAX = 8192;
var B64_WORD = /^[A-Za-z0-9+/]{16,}={0,2}$/;
var B64_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function readBase64(word) {
  const bytes = [];
  let buffer = 0;
  let bits = 0;
  for (const c of word.slice(0, B64_MAX)) {
    const v = B64_LETTERS.indexOf(c);
    if (v < 0) break;
    buffer = (buffer << 6 | v) & 65535;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push(buffer >> bits & 255);
    }
  }
  const zeros = bytes.filter((b, i) => i % 2 === 1 && b === 0).length;
  const wide = zeros * 2 >= bytes.length * 0.6;
  const text = wide ? Array.from({ length: bytes.length >> 1 }, (_, i) => String.fromCharCode(bytes[2 * i] | bytes[2 * i + 1] << 8)).join("") : bytes.map((b) => String.fromCharCode(b)).join("");
  const readable = [...text].filter((c) => c >= " " && c <= "~" || c === "\n" || c === "\r" || c === "	").length;
  return text.length >= 4 && readable >= text.length * 0.9 ? text : null;
}
var abbreviates = (short, name, least) => short.length >= least && name.startsWith(short);
function scan(f, w, depth) {
  const parts = [];
  const known = [];
  const add = (p, first, last) => parts.push({ ...p, a: w[first].a, b: w[last].b });
  const mark = (i, t) => w[i]?.k === "mark" && t.includes(w[i].t);
  const past = (i) => {
    let j = i;
    while (j < i + 6 && mark(j, "\"'`({=,")) j++;
    return j;
  };
  const startsCommand = (i) => {
    const p = w[i - 1];
    return !p || p.k !== "word" || isFlag(p.t) || PREFIX.has(p.t) || SHELLS.has(nameOf(p.t)) || /[:>$]$/.test(f.s.slice(p.a, w[i].a).trimEnd());
  };
  const piped = (i) => {
    let j = i - 1;
    while (j > i - 7 && w[j]?.k === "word" && (PREFIX.has(w[j].t) || isFlag(w[j].t))) j--;
    return w[j]?.k === "op" && w[j].t === "|";
  };
  const handedTo = (i) => {
    let j = i - 1;
    while (j > i - 4 && w[j]?.k === "word" && PREFIX.has(w[j].t)) j--;
    if (mark(j, "`")) j--;
    else if (mark(j, "(") && (mark(j - 1, "<") || /\$$/.test(w[j - 1]?.k === "word" ? w[j - 1].t : ""))) j -= 2;
    else return -1;
    for (let n = 0; n < 6 && (mark(j, `"'`) || w[j]?.k === "word" && isFlag(w[j].t)); n++) j--;
    const name = w[j]?.k === "word" ? nameOf(w[j].t) : "";
    return SHELLS.has(name) || INTERPRETERS.has(name) || name === "eval" || name === "source" || w[j]?.t === "." ? j : -1;
  };
  const bring = (i) => {
    const tool = nameOf(w[i].t);
    let address = null;
    let variable = false;
    let saves = SAVES.has(tool);
    let last = i;
    let open = 0;
    let afterFlag = false;
    let output = false;
    let first = i + 1;
    if (mark(i - 1, `"'(`)) while (first < i + 3 && mark(first, `"')`)) first++;
    for (let j = first; j < w.length && j < i + REACH; j++) {
      const x = w[j];
      if (x.k === "line" || x.k === "op") break;
      if (x.k === "mark") {
        if (x.t === "(") open++;
        else if (x.t === ")" && open-- === 0) break;
        else if (x.t === ">") saves = output = true;
        continue;
      }
      if (x.k === "word" && isFlag(x.t)) {
        const goes = writesTo(tool, f.s.slice(x.a, x.b));
        output = goes === "file";
        if (goes) saves = goes !== "next" && !(output && w[j + 1]?.t === "-");
        afterFlag = true;
        last = j;
        continue;
      }
      if (output) {
        output = false;
        last = j;
        continue;
      }
      const mail = tool === "finger" ? x.t.lastIndexOf("@") + 1 : 0;
      if (x.k === "url" || BARE_ADDRESS.test(x.t.slice(mail))) {
        address ??= f.s.slice(x.a + mail, x.b);
      } else if (isVariable(x.t)) variable = true;
      else if (!afterFlag) break;
      afterFlag = false;
      last = j;
    }
    return address || variable ? { address, saves, last } : null;
  };
  const given = (i) => {
    let address = null;
    let code = false;
    let last = i;
    let afterFlag = false;
    const flags = [];
    for (let j = i + 1; j < w.length && j < i + REACH; j++) {
      const x = w[j];
      if (x.k === "line" || x.k === "op") break;
      if (x.k === "mark") {
        if (x.t === ")") break;
        afterFlag = x.t === "," || afterFlag;
        continue;
      }
      const at = x.t.search(/https?:[\\/]/);
      const remote = REMOTE_FILE.exec(x.t);
      if (x.k === "url" || at >= 0) address ??= f.s.slice(x.a + Math.max(at, 0), x.b);
      else if (remote) address ??= remote[1];
      else if (/^(?:javascript|vbscript|about)(?::|$)/.test(x.t) && f.s.slice(x.a, x.b + 1).includes(":")) code = true;
      else if (BARE_ADDRESS.test(x.t) && /[\\/]/.test(x.t)) address ??= f.s.slice(x.a, x.b);
      else if (isFlag(x.t)) flags.push(x.t);
      else if (!afterFlag && !PROGRAM_FILE.test(x.t) && !LOCAL_PATH.test(x.t) && !isVariable(x.t)) break;
      afterFlag = isFlag(x.t);
      last = j;
    }
    return { address, code, flags, last };
  };
  const runsFile = (i) => {
    let j = past(i + 1);
    if (w[j]?.k === "word" && PREFIX.has(w[j].t)) j = past(j + 1);
    const x = w[j];
    if (x?.k !== "word") return -1;
    const isFile = (t) => PROGRAM_FILE.test(t) || LOCAL_PATH.test(t) || isVariable(t);
    if (PROGRAM_FILE.test(x.t) || LOCAL_PATH.test(x.t) || w[i].t === "&" && isVariable(x.t)) return j;
    if (!OPENERS.has(nameOf(x.t))) return -1;
    for (let k = j + 1; k < j + 10 && w[k] && w[k].k !== "line" && w[k].k !== "op"; k++) if (w[k].k === "word" && isFile(w[k].t)) return k;
    return -1;
  };
  const base64Near = (i, reach) => {
    for (let n = 1; n <= Math.abs(reach); n++) {
      const x = w[reach > 0 ? i - n : i + n];
      if (!x || x.k === "line") return -1;
      if (x.k === "word" && x.b - x.a >= 16 && B64_WORD.test(f.s.slice(x.a, x.b))) return reach > 0 ? i - n : i + n;
    }
    return -1;
  };
  const inside = (i) => {
    const text = depth < 2 ? readBase64(f.s.slice(w[i].a, w[i].b)) : null;
    return text === null ? [] : read(text, depth + 1).filter((c) => c.kind === "command" && !c.known).flatMap((c) => c.steps);
  };
  let powershell = -1;
  for (let i = 0; i < w.length; i++) {
    const x = w[i];
    if (x.k === "line") {
      powershell = -1;
      continue;
    }
    if (x.k === "op") {
      const last = x.t === "|" ? -1 : runsFile(i);
      if (last >= 0) add({ k: "file" }, i, last);
      continue;
    }
    if (x.k !== "word") continue;
    const name = nameOf(x.t);
    const next = w[i + 1];
    const near2 = next && next.k !== "line" && next.k !== "op" ? next : null;
    if (POWERSHELL.has(name) && !piped(i)) {
      let y = w[past(i + 1)];
      if (y?.k === "op" && y.t === "&") y = w[past(past(i + 1) + 1)];
      const busy = !!near2 && (near2.k === "word" && isFlag(near2.t) || !!y && y.k === "word" && (FETCH.has(nameOf(y.t)) || RUN_TEXT.has(nameOf(y.t))));
      if (busy) {
        powershell = i;
        add({ k: "shell" }, i, i);
      }
    } else if ((name === "cmd" || x.t === "%comspec%") && near2 && /^\/[a-z]{1,2}$/.test(near2.t) || name === "osascript" && near2?.t === "-e") add({ k: "shell" }, i, i + 1);
    if (isFlag(x.t)) {
      const colon = x.t.indexOf(":");
      const flag = (colon > 0 ? x.t.slice(1, colon) : x.t.slice(1)).replace(/^-/, "");
      const at = colon > 0 ? i : past(i + 1);
      const value = colon > 0 ? x.t.slice(colon + 1) : w[at]?.k === "word" ? w[at].t : "";
      const upTo = colon > 0 || !value ? i : at;
      if (powershell >= 0) {
        if (abbreviates(flag, "windowstyle", 1) && value && (abbreviates(value, "hidden", 1) || value === "1" || value === "minimized")) add({ k: "flag", step: "hidden_window" }, i, upTo);
        else if ((flag === "ep" || abbreviates(flag, "executionpolicy", 2)) && (abbreviates(value, "bypass", 1) || abbreviates(value, "unrestricted", 2))) add({ k: "flag", step: "skip_checks" }, i, upTo);
        else if (abbreviates(flag, "noprofile", 3)) add({ k: "flag", step: "no_profile" }, i, i);
      }
      if (flag === "ec" || abbreviates(flag, "encodedcommand", 1)) {
        const code = base64Near(i, -4);
        if (code >= 0 && (powershell >= 0 || readBase64(f.s.slice(w[code].a, w[code].b)))) add({ k: "code", inside: inside(code) }, i, code);
      }
      if (flag === "verb" && value === "runas") add({ k: "flag", step: "admin" }, i, upTo);
      if (flag === "headless" && nameOf(w[i - 1]?.t ?? "") === "conhost") add({ k: "flag", step: "hidden_window" }, i - 1, i);
      if (x.t === "/min" && w.slice(Math.max(0, i - 4), i).some((y) => y.t === "start")) add({ k: "flag", step: "hidden_window" }, i, i);
      continue;
    }
    if (FETCH.has(name)) {
      const got = bring(i);
      if (got) {
        const shell = handedTo(i);
        let first = shell >= 0 ? shell : i;
        if (x.t[0] === ".") {
          for (let j = i - 1; j > i - 7; j--) if (w[j]?.t === "new-object") first = j;
        }
        add({ k: "fetch", address: got.address, saves: got.saves, wrapped: shell >= 0 }, first, got.last);
        i = Math.max(i, got.last);
      }
    } else if (RUN_TEXT.has(name)) {
      const after = near2 && (near2.k === "mark" || near2.k === "word" && near2.t[0] === "$");
      if (piped(i) || startsCommand(i) || after) add({ k: "run" }, i, i);
    } else if (/scriptblock\]::create$|reflection\.assembly\]::load|\.invokescript$/.test(x.t)) add({ k: "run" }, i, i);
    else if ((name === "exec" || name === "eval") && near2?.t === "(" && near2.a === x.b) add({ k: "run" }, i, i);
    else if (/^(?:gcm|get-command|gal|get-alias)$/.test(name) && near2?.k === "word" && /[*?]/.test(near2.t)) {
      add({ k: "run" }, i, i + 1);
      add({ k: "flag", step: "disguised" }, i, i + 1);
    } else if ((SHELLS.has(name) || INTERPRETERS.has(name)) && piped(i)) {
      const end = !near2 || near2.k === "mark" || near2.k === "word" && isFlag(near2.t) || near2.t === "-";
      if (SHELLS.has(name) || end) add({ k: "run" }, i, i);
    } else if (name === "do" && near2 && (near2.t[0] === "%" || near2.t === "call" || near2.t === "cmd")) add({ k: "run" }, i, i + 1);
    else if (name === "mshta" || name === "wscript" || name === "cscript") {
      const g = given(i);
      if (g.address || g.code) add({ k: "tool", step: g.address ? name === "mshta" ? "run_page" : "run_remote" : "run_code", address: g.address }, i, g.last);
    } else if (name === "rundll32" || name === "regsvr32") {
      const g = given(i);
      if (g.address || g.code) add({ k: "tool", step: g.address ? "run_remote" : "run_code", address: g.address }, i, g.last);
    } else if (name === "msiexec") {
      const g = given(i);
      if (g.address) {
        add({ k: "tool", step: "install_remote", address: g.address }, i, g.last);
        if (g.flags.some((t) => /^[-/](?:q[nbrf]?|quiet|passive)$/.test(t))) add({ k: "flag", step: "silent" }, i, g.last);
      }
    } else if (name === "certutil" || name === "bitsadmin") {
      const g = given(i);
      const asked = name === "bitsadmin" || g.flags.some((t) => /^[-/](?:urlcache|verifyctl|url)$/.test(t));
      if (g.address && asked) add({ k: "tool", step: "tool_download", address: g.address }, i, g.last);
    } else if (REMOTE_FILE.test(x.t) && PROGRAM_FILE.test(x.t)) add({ k: "tool", step: "run_remote", address: REMOTE_FILE.exec(x.t)[1] }, i, i);
    else if (name === "base64" && near2 && /^(?:-d|-di|-id|--decode)$/.test(near2.t)) {
      const code = base64Near(i, 10);
      let from = code >= 0 ? code : i;
      while (mark(from - 1, `"'`)) from--;
      if (w[from - 1]?.t === "echo" || w[from - 1]?.t === "printf") from--;
      add({ k: "code", inside: code >= 0 ? inside(code) : [] }, from, i + 1);
      const shell = handedTo(from);
      if (shell >= 0) add({ k: "run" }, shell, shell);
    } else if (/frombase64string$/.test(x.t)) {
      const code = base64Near(i, -4);
      add({ k: "code", inside: code >= 0 ? inside(code) : [] }, i, code >= 0 ? code : i);
    } else if (name === "set-executionpolicy") {
      for (let j = i + 1; j < i + 8 && w[j]?.k === "word"; j++) if (w[j].t === "bypass" || w[j].t === "unrestricted") add({ k: "flag", step: "skip_checks" }, i, j);
    } else if (/^(?:set|add)-mppreference$/.test(name) && near2?.k === "word" && /^-(?:disable|exclusion)/.test(near2.t)) add({ k: "flag", step: "antivirus_off" }, i, i + 1);
    else if (name === "git" && near2?.t === "clone") {
      const g = w.slice(i + 2, i + 8).find((y) => y.k === "url" || y.k === "word" && BARE_ADDRESS.test(y.t));
      const host = g ? shown(f.s.slice(g.a, g.b)) : null;
      if (g && host) known.push(command([{ id: "known_clone", args: [host] }], f, x.a, g.b, true));
    } else if (PACKAGES.has(name) && near2?.k === "word") {
      const [tool, verbs] = PACKAGES.get(name);
      if (!verbs.length || verbs.includes(near2.t)) {
        let last = verbs.length ? i + 1 : i;
        for (let j = last + 1; j < last + 6 && (w[j]?.k === "word" || w[j]?.k === "url"); j++) {
          last = j;
          if (!isFlag(w[j].t)) break;
        }
        const own = w.slice(i + 1, last + 1).find((y) => y.t.includes("://"));
        const from = own ? f.s.slice(own.a + own.t.search(/[a-z]+:\/\//), own.b) : null;
        if (from && !CODE_HOSTS.has(packageHost(from))) add({ k: "tool", step: "install_remote", address: from }, i, last);
        else if (verbs.length || !/^(?:is|and|or|the|a)$/.test(near2.t)) known.push(command([{ id: "known_package", args: [tool] }], f, x.a, w[last].b, true));
      }
    }
  }
  return { parts, known };
}
var BUILT = [
  /["'](?:\{\d{1,2}\}){2,20}["']\s{0,3}-f\s{0,3}["'(]/gi,
  /(?:\[char\]\s{0,2}(?:0x)?[\da-f]{1,4}\s{0,2}\+?\s{0,2}){3,}/gi,
  /\[char\[\]\]\s{0,2}\(/gi,
  /\$(?:env:comspec|pshome|shellid|verbosepreference)\s{0,2}(?:\.tostring\(\)\s{0,2})?\[/gi
];
var command = (steps, f, a, b, known, kind = "command") => ({
  start: f.from[a],
  end: f.to[b - 1],
  kind,
  steps,
  known
});
var ORDER = [
  "known_installer",
  "known_package",
  "known_clone",
  "download_run",
  "run_page",
  "run_remote",
  "install_remote",
  "tool_download",
  "download_run_unseen",
  "run_code",
  "download",
  "paste_run",
  "paste_terminal",
  "disguised",
  "hidden_window",
  "antivirus_off",
  "skip_checks",
  "admin",
  "silent",
  "no_profile"
];
var inOrder = (steps) => [...steps].sort((p, q) => ORDER.indexOf(p.id) - ORDER.indexOf(q.id));
var MAX_STEPS = 8;
var AN_ADDRESS = /https?:[\\/]{1,3}[^\s"'<>|;()]+/i;
var opened = (s, a) => a - /(?:[&.] ?(?=[({"']))?[({"']{0,4}$/.exec(s.slice(Math.max(0, a - 8), a))[0].length;
function closed(s, a, b) {
  const open = [];
  for (let i = a; i < b; i++) {
    const c = s[i];
    if (c === open[open.length - 1]) open.pop();
    else if (c === "(") open.push(")");
    else if (c === "{") open.push("}");
    else if (c === '"' || c === "'") open.push(c);
  }
  let end = b;
  while (open.length && s[end] === open.pop()) end++;
  return end;
}
function judge(group, f) {
  const a = group[0].a;
  let b = 0;
  const has = /* @__PURE__ */ new Set();
  let saved = false;
  let runsSaved = false;
  for (const p of group) {
    b = Math.max(b, p.b);
    has.add(p.k === "flag" ? p.step : p.k);
    if (p.k === "fetch" && p.saves || p.k === "tool" && p.step === "tool_download") saved = true;
    if (p.k === "file" && saved) runsSaved = true;
  }
  const steps = /* @__PURE__ */ new Map();
  const say = (id, ...args) => {
    if (steps.size < MAX_STEPS) steps.set([id, ...args].join(" "), { id, args });
  };
  const sayFrom = (id, address) => {
    const host = address && shown(address);
    if (host) say(id, host);
    else say("download_run_unseen");
  };
  const disguised = f.tricks[b - 1] > (a > 0 ? f.tricks[a - 1] : 0);
  const before = () => AN_ADDRESS.exec(f.s.slice(Math.max(0, a - GAP), a).split("\n").pop())?.[0] ?? null;
  let brought = 0;
  const official = [];
  const addresses = [];
  for (const p of group) {
    if (p.k !== "fetch" || !(has.has("run") || p.wrapped || p.saves && runsSaved)) continue;
    brought++;
    const address = p.address ?? (addresses.length < MAX_STEPS ? before() : null);
    const name = address && officialInstaller(address);
    if (address && name) official.push({ name, address });
    if (addresses.length < MAX_STEPS) addresses.push(address);
  }
  const known = brought > 0 && official.length === brought && !disguised && !["tool", "code", "hidden_window", "antivirus_off", "disguised"].some((k) => has.has(k));
  if (known) for (const { name, address } of official) say("known_installer", name, shown(address));
  else for (const address of addresses) sayFrom("download_run", address);
  for (const p of group) {
    if (p.k === "fetch" && !brought && has.has("hidden_window")) {
      const host = p.address && shown(p.address);
      if (host) say("download", host);
    } else if (p.k === "tool") {
      if (p.step === "run_code") say("run_code");
      else sayFrom(p.step === "tool_download" && runsSaved ? "download_run" : p.step, p.address);
    } else if (p.k === "code" && (has.has("run") || has.has("shell") || p.inside.length)) {
      for (const x of p.inside) say(x.id, ...x.args);
      say("disguised");
    }
  }
  if (!steps.size) return null;
  if (disguised) say("disguised");
  for (const p of group) if (p.k === "flag") say(p.step);
  const start = opened(f.s, a);
  return command(inOrder([...steps.values()]), f, start, closed(f.s, start, b), known);
}
function join(parts, f) {
  const out = [];
  let open = [];
  let runs = false;
  let brings = false;
  const close = () => {
    const c = open.length ? judge(open, f) : null;
    if (c) out.push(c);
    open = [];
    runs = brings = false;
  };
  let line = f.s.indexOf("\n");
  for (const p of parts.sort((x, y) => x.a - y.a || y.b - x.b)) {
    if (line >= 0 && line < p.a) {
      close();
      line = f.s.indexOf("\n", p.a);
    }
    const last = open[open.length - 1];
    const another = runs && brings && (p.k === "fetch" || p.k === "shell") && !/[|;&({"'=]\s{0,3}$/.test(f.s.slice(Math.max(0, p.a - 12), p.a));
    if (last && (another || p.a - last.b > GAP)) close();
    open.push(p);
    runs ||= p.k === "run" || p.k === "file";
    brings ||= p.k === "fetch";
  }
  close();
  return out;
}
var W0 = "(?<![\\p{L}\\p{N}_])";
var W1 = "(?![\\p{L}\\p{N}_])";
var RUN_BOX = new RegExp(
  `(?:\u229E|${W0}win(?:dows)?(?: ?(?:key|button|logo|icon)){0,2}|${W0}tecla (?:de )?(?:win(?:dows)?|\u229E))\\s{0,3}(?:\\+|-|&|and|y|m[a\xE1]s)\\s{0,3}(?:press |hit |tap |pulsa |presiona )?(?:the |la )?(?:letter |letra |tecla )?["']?r["']?${W1}|${W0}run ?(?:box|dialog(?:ue)?(?: box)?|window|command box|prompt)${W1}|${W0}(?:ventana|cuadro|cuadro de di[a\xE1]logo|aplicaci[o\xF3]n|app|programa) (?:de )?["']?ejecutar["']?${W1}|${W0}(?:abre|abrir|abra|abrimos|open) (?:el |la |the )?["']?(?:ejecutar|run)["']?(?=\\s{0,2}(?:$|[\\n.,;:()+]|and${W1}|then${W1}|y${W1}|e${W1}))`,
  "giu"
);
var TERMINAL = new RegExp(
  `${W0}(?:(power ?shell)|(command (?:prompt|window)|ventana de comandos|cmd(?!\\s?\\+?\\s?v${W1})|s[i\xED]mbolo del sistema|consola de (?:windows|comandos)|l[i\xED]nea de comandos)|(terminal))${W1}`,
  "giu"
);
var PASTE = new RegExp(
  `${W0}(?:paste|pasting|pega(?:r|lo|la|d|mos)?|p[e\xE9]ga(?:lo|la)|pegue)${W1}|(?:${W0}(?:ctrl|control|cmd|command)|\u2318)\\s?\\+?\\s?v${W1}`,
  "giu"
);
var A_COMMAND = new RegExp(
  `^\\s{0,3}(?:(?:in|this|the|that|following|below|my|your|este|el|ese|esta|la|siguiente|mi|nuestro|power ?shell|cmd)\\s{1,3}){0,4}(?:commands?|codes?|scripts?|lines?|comandos?|c[o\xF3]digos?|l[i\xED]neas?)${W1}`,
  "iu"
);
var IT = new RegExp(`^\\s{0,2}(?:$|[^\\p{L}\\p{N}\\s]|(?:it|this|that|here|below|and|then|the following|what|esto|eso|lo|aqu[i\xED]|abajo|y|e|luego|con)${W1})`, "iu");
var INTO = new RegExp(`${W0}(?:in(?:to)?|inside|to|on|en|dentro de|a)\\s+(?:(?:the|your|a|an|el|la|tu|una?|windows|admin(?:istrator)?|elevated)\\s+){0,3}["'(]{0,2}$`, "iu");
var OPENS = new RegExp(
  `${W0}(?:open|launch|start|run|search|type|click|select|choose|pick|go to|abr(?:e|ir|a|imos)|ejecut(?:a|ar)|inici(?:a|ar)|busca|escribe|ve a|entra en|selecciona|elige)${W1}[^.!?\\n]{0,30}$|(?:^|[.!?\\n]\\s{0,3}|[>:\u2192\u203A]\\s{0,2})(?:\\d{1,2}[.)]\\s{0,2}|[^\\p{L}\\p{N}\\s]{1,3}\\s{0,2})?(?:(?:in|en)\\s+)?["'(]{0,2}(?:windows )?$`,
  "iu"
);
var SHORTCUT = new RegExp(`${W0}(?:win(?:dows)?(?: key)?|ctrl|control|alt|shift|cmd) ?\\+ ?(?!(?:r|v|c|x|a|shift|enter|intro)${W1})[\\p{L}\\p{N}]{1,9}${W1}`, "iu");
var NOT_A_COMMAND = new RegExp(
  `%\\w{1,40}%|\\.minecraft|shell:|(?<![a-z])[a-z]:[\\\\/]|${W0}(?:folders?|director(?:y|ies)|carpetas?|directorios?|mods?|files?|archivos?|ficheros?|jars?|paths?|rutas?|links?|enlaces?|url|address|direcci[o\xF3]n|\\p{L}+\\.(?:py|js|ts|lua|java|txt|json|cfg|ini|ya?ml|html|css|php|cs|cpp)|command blocks?|bloques? de comandos?|chat|discord|browser|navegador|f12|(?<!enter |windows |win |ctrl |control )keys?|clave)${W1}`,
  "iu"
);
var BEFORE = 160;
var AFTER = 80;
var SYSTEM = /* @__PURE__ */ new Set([
  "sfc",
  "dism",
  "chkdsk",
  "ipconfig",
  "netsh",
  "ping",
  "tracert",
  "pathping",
  "powercfg",
  "systeminfo",
  "gpupdate",
  "winver",
  "dxdiag",
  "msconfig",
  "msinfo32",
  "wsreset",
  "cleanmgr",
  "defrag",
  "shutdown",
  "tasklist",
  "taskkill",
  "hostname",
  "whoami",
  "dir",
  "cd",
  "cls",
  "mkdir",
  "tree",
  "rmdir",
  "bcdedit",
  "fsutil",
  "diskpart",
  "regedit",
  "services.msc",
  "devmgmt.msc",
  "ls",
  "pwd",
  "killall",
  "softwareupdate",
  "color",
  "title",
  "echo",
  "calc",
  "notepad",
  "control",
  "taskmgr",
  "mrt",
  "perfmon",
  "resmon",
  "ncpa.cpl",
  "appwiz.cpl",
  "firewall.cpl",
  "prefetch",
  "temp",
  "recent"
]);
var WRITTEN = new RegExp(
  `^(?:(?:get|set|remove|add|new|enable|disable|start|stop|restart|clear|update|repair|optimize|test)-[a-z]{3,40}(?![\\p{L}\\p{N}-])|[a-z][\\w.-]{0,30}(?=\\s)[^\\n]{0,80}?\\s(?:--?[a-z]|/[a-z]{1,12}(?![\\p{L}\\p{N}/.])|\\$\\w|~/))`,
  "iu"
);
var PROGRAM = /^[a-z][a-z0-9_-]{1,24}(?:\.exe)?(?: [^\s,;]{1,60}){0,8}\s*$/;
var SENTENCE = new RegExp(
  `^(?:press|hit|click|tap|wait|then|now|enter|done|open|copy|paste|type|go|run|links?|downloads?|password|pass|here|step|restart|reboot|enjoy|watch|check|get|use|join|subscribe|follow|activate|pulsa|presiona|dale|haz|espera|luego|despu[e\xE9]s|ahora|abre|copia|pega|escribe|ejecuta|enlace|descarga|contrase[\xF1n]a|clave|paso|listo|reinicia|mira|[u\xFA]nete|suscr[i\xED]bete|sigue|activa)${W1}|${W0}(?:the|your|you|and|it|is|this|that|from|el|la|los|las|tu|y|de|del|que|para|con|este|esta)${W1}`,
  "iu"
);
var OPAQUE = /power ?shell|pwsh|\bcmd\b|mshta|rundll|regsvr|[wc]script|\biex\b|\birm\b|\biwr\b|invoke-|start-process|base64|mppreference|bypass|unrestricted/i;
var HAS_ADDRESS = /https?:|\b[a-z0-9-]{1,63}\.[a-z]{2,24}\//i;
var A_PROGRAM = /\.(?:exe|msi|msix|bat|cmd|ps1|vbs|js|hta|scr|dll|jar|sh|py|dmg|pkg|app|zip|rar|7z)(?![\p{L}\p{N}])/iu;
function showsHarmless(after) {
  const apart = /^[^:\n]{0,40}[:\n]/.exec(after);
  const line = after.slice(apart?.[0].length ?? 0).replace(/^[^\p{L}\p{N}]{1,12}(?:\d{1,2}[.)]\s{0,3})?/u, "").split("\n")[0];
  const address = AN_ADDRESS.exec(line)?.[0];
  if (address && officialInstaller(address)) return true;
  if (OPAQUE.test(line) || HAS_ADDRESS.test(line) && A_PROGRAM.test(line)) return false;
  const first = /^[a-z][\w.-]{0,30}/i.exec(line)?.[0].toLowerCase() ?? "";
  return WRITTEN.test(line) || !!apart && (SYSTEM.has(first.replace(/\.exe$/, "")) || PROGRAM.test(line) && !SENTENCE.test(line));
}
function pastes(f, commands) {
  const places = [];
  for (const m of f.s.matchAll(RUN_BOX)) places.push({ a: m.index, b: m.index + m[0].length, step: { id: "paste_run", args: [] } });
  for (const m of f.s.matchAll(TERMINAL)) {
    places.push({ a: m.index, b: m.index + m[0].length, step: { id: "paste_terminal", args: [m[1] ? "PowerShell" : m[2] ? "CMD" : "Terminal"] } });
  }
  const toOpen = (p) => p.step.id === "paste_run" || OPENS.test(f.s.slice(Math.max(0, p.a - 60), p.a));
  places.sort((p, q) => p.a - q.a);
  const out = [];
  let k = 0;
  let c = 0;
  for (const m of places.length ? f.s.matchAll(PASTE) : []) {
    const a = m.index;
    const b = a + m[0].length;
    while (k < places.length && places[k].b <= a) k++;
    const object = A_COMMAND.exec(f.s.slice(b, b + 90))?.[0].length ?? 0;
    const next = places[k];
    const into = next && next.a >= b && next.a - b <= AFTER && !/[.!?\n]\s/.test(f.s.slice(b, next.a)) && INTO.test(f.s.slice(b, next.a)) ? next : null;
    const place = into ?? (k > 0 && a - places[k - 1].b <= BEFORE && toOpen(places[k - 1]) ? places[k - 1] : null);
    if (!place || !into && !object && !/v$/i.test(m[0]) && !IT.test(f.s.slice(b, b + 20))) continue;
    if (SHORTCUT.test(f.s.slice(Math.max(0, Math.min(place.a, a) - 80), b + 80))) continue;
    const end = Math.max(b + object, into?.b ?? 0);
    const around = object ? f.s.slice(b + object, b + object + 24) : `${into ? "" : f.s.slice(place.b, a)} 
 ${f.s.slice(b, b + 40).split("\n")[0]}`;
    if (NOT_A_COMMAND.test(around)) continue;
    while (c < commands.length && commands[c].end <= f.from[end - 1]) c++;
    const start = Math.min(place.a, a);
    if (out.length && f.from[start] < out[out.length - 1].end) continue;
    const about = commands[c] && commands[c].start - f.to[end - 1] <= 400 ? commands[c] : c > 0 && f.from[start] - commands[c - 1].end <= GAP ? commands[c - 1] : null;
    if (!about && showsHarmless(f.s.slice(end, end + 200))) continue;
    out.push(command([place.step], f, start, end, about?.known ?? false, "paste"));
  }
  return out;
}
var ANY = /power ?shell|pwsh|irm|iwr|iex|invoke-|bitstransfer|curl|wget|fetch|finger|nslookup|dnsname|aria2c|download(?:string|file|data)|openread|urlopen|urlretrieve|mshta|rundll32|regsvr32|script|certutil|bitsadmin|msiexec|base64|\\\\|-enc|past(?:e|ing)|p[eé]g[au]|\+\s?v|\u2318|winget|choco|scoop|pip|npm|npx|yarn|conda|bun|uv|brew|apt|dnf|yum|pacman|snap|flatpak|cargo|gem|docker|git clone/i;
function read(text, depth) {
  const f = fold(text);
  if (!ANY.test(f.s)) return [];
  const { parts, known } = scan(f, tokens(f.s), depth);
  for (const re of BUILT) {
    for (const m of f.s.matchAll(re)) {
      const at = { a: m.index, b: m.index + m[0].length };
      parts.push({ k: "flag", step: "disguised", ...at }, { k: "run", ...at });
    }
  }
  const found = join(parts, f);
  let k = 0;
  const apart = known.filter((c2) => {
    while (k < found.length && found[k].end <= c2.start) k++;
    return !(k < found.length && found[k].start < c2.end);
  });
  const commands = [...found, ...apart].sort((p, q) => p.start - q.start);
  let c = 0;
  const asked = (depth > 0 ? [] : pastes(f, commands)).filter((p) => {
    while (c < commands.length && commands[c].end <= p.start) c++;
    return !(c < commands.length && commands[c].start < p.end);
  });
  return [...commands, ...asked].sort((p, q) => p.start - q.start);
}
var findCommands = (text) => read(text, 0);
var GLUED = /h(?:tt|xx)ps?:|[a-z0-9-]\.[a-z0-9-]{2,63}[\\/]/i;
var disarmed = (word) => GLUED.test(word) ? word.replace(/(?<=[\p{L}\p{N}])\.(?=[\p{L}\p{N}])/gu, "[.]").replace(/http/gi, "hxxp") : word;
function quoteCommand(text, max) {
  const f = fold(text);
  let out = "";
  let at = 0;
  let tool = "";
  let file = false;
  let clipped = false;
  for (const x of tokens(f.s)) {
    const raw = f.s.slice(x.a, x.b);
    if (clipped && x.t === "=") {
      at = x.b;
      continue;
    }
    const url = x.t.search(/https?:[\\/]/);
    const from = url >= 0 ? url : x.t.lastIndexOf("@") + 1;
    const bare = x.k === "word" && BARE_ADDRESS.test(x.t.slice(from)) && !file && (from > 0 || FETCH.has(tool) || /[\\/]/.test(x.t));
    const remote = REMOTE_FILE.exec(x.t)?.[1];
    const host = remote ? remote.replaceAll(".", "[.]") : url >= 0 || bare ? shown(raw.slice(from)) : null;
    if (x.a > at || x.k === "line") out += " ";
    if (host) {
      out += `${remote ? "" : disarmed(raw.slice(0, from))}${host}${/[^:\\/][\\/?#]./.test(raw.slice(from)) ? "/\u2026" : ""}`;
      tool = "";
    } else if (x.k !== "line") out += url >= 0 ? "\u2026" : raw.length > 32 ? `${disarmed(raw).slice(0, 8)}\u2026` : disarmed(raw);
    clipped = !host && raw.length > 32;
    at = x.b;
    if (x.k === "word") file = isFlag(x.t) && writesTo(tool, raw) === "file";
    if (x.k === "word" && !isFlag(x.t)) tool = nameOf(x.t);
    else if (x.k === "op" || x.k === "line") tool = "";
  }
  out = out.replace(/\s+/g, " ").trim().replace(/^(["'])([^"']*)\1$/, "$2");
  if (out.length <= max) return out;
  const cut = out.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.\u2026]+$/, "")}\u2026`;
}

// src/signals.ts
var SIGNAL_SET = "v3.3";
var INVISIBLE = /\p{Default_Ignorable_Code_Point}/u;
var BLANK = /[\t\p{Zs}\u2800\u115F\u1160\u3164\uFFA0]/u;
var APOSTROPHE = /[\u0060\u00B4\u02BB\u02BC\u2018\u2019\u201B\u2032\uFF07]/u;
var HYPHEN = /[\u2010\u2011\u2012\u2043\u2212\uFE63\uFF0D]/u;
var FULL_STOP = /[\u2024\u3002\uFE52\uFF0E\uFF61]/u;
var lookalikes = (from, to) => Object.fromEntries([...from].map((c, i) => [c, to[i]]));
var LOOKALIKE_SCRIPTS = {
  // Cyrillic а в ь с ԁ е є һ н і ј к ӏ м п о р ԛ г я ѕ т ԝ ш х у ү
  ...lookalikes(
    "\u0430\u0432\u044C\u0441\u0501\u0435\u0454\u04BB\u043D\u0456\u0458\u043A\u04CF\u043C\u043F\u043E\u0440\u051B\u0433\u044F\u0455\u0442\u051D\u0448\u0445\u0443\u04AF",
    "abbcdeehhijklmnopqrrstwwxyy"
  ),
  // Cyrillic А В Ь С Ԁ Д Е Є Н Һ І Ӏ Ј К М О Р Ԛ Я Ѕ Т Ԝ Ш Х У Ү
  ...lookalikes(
    "\u0410\u0412\u042C\u0421\u0500\u0414\u0415\u0404\u041D\u04BA\u0406\u04C0\u0408\u041A\u041C\u041E\u0420\u051A\u042F\u0405\u0422\u051C\u0428\u0425\u0423\u04AE",
    "ABBCDAEEHHIIJKMOPQRSTWWXYY"
  ),
  // Greek α ϲ ς ε ι ϳ κ η ο σ ρ τ υ ν ω χ γ, Α Β Ϲ Ε Η Ι Κ Μ Ν Ο Ρ Τ Υ Χ Ζ
  ...lookalikes("\u03B1\u03F2\u03C2\u03B5\u03B9\u03F3\u03BA\u03B7\u03BF\u03C3\u03C1\u03C4\u03C5\u03BD\u03C9\u03C7\u03B3", "acceijknooptuvwxy"),
  ...lookalikes("\u0391\u0392\u03F9\u0395\u0397\u0399\u039A\u039C\u039D\u039F\u03A1\u03A4\u03A5\u03A7\u0396", "ABCEHIKMNOPTYXZ"),
  // Armenian հ ո օ զ ս ց
  ...lookalikes("\u0570\u0578\u0585\u0566\u057D\u0581", "hnoqug")
};
var LOOKALIKE_LATIN = lookalikes(
  "\u1D00\u0299\u1D04\u1D05\u1D07\uA730\u0262\u029C\u026A\u1D0A\u1D0B\u029F\u1D0D\u0274\u1D0F\u1D18\u0280\uA731\u1D1B\u1D1C\u1D20\u1D21\u028F\u1D22\u0131\u0237\u0251\u0261\u0269\u01C0",
  "abcdefghijklmnoprstuvwyzijagil"
);
var NEGATIVE_LETTER = (cp) => cp >= 127312 && cp <= 127337 ? cp - 127312 : cp >= 127344 && cp <= 127369 ? cp - 127344 : -1;
var LETTER = /\p{L}/u;
var MARK = /\p{M}/u;
var WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;
var LATIN_LETTER = /\p{Script=Latin}/u;
var SCRIPT_OF = (c) => /\p{Script=Cyrillic}/u.test(c) ? "Cyrl" : /\p{Script=Greek}/u.test(c) ? "Grek" : /\p{Script=Armenian}/u.test(c) ? "Armn" : null;
var DECORATION = /[\p{Mn}\p{Me}]/u;
var DECORATED_BASE = /[\p{Script=Latin}\p{Script=Common}]/u;
var SPACERS = /* @__PURE__ */ new Set([" ", ".", "-", "_", "*", "\xB7", "\u2022"]);
function pieces(text, mode) {
  const out = [];
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i);
    if (cp < 128 && cp !== 9 && cp !== 32 && cp !== 96 && !(text.charCodeAt(i + 1) >= 128)) {
      out.push({ c: text[i], from: i, to: i + 1 });
      i++;
      continue;
    }
    const ch = String.fromCodePoint(cp);
    const from = i;
    i += ch.length;
    if (BLANK.test(ch)) out.push({ c: " ", from, to: i });
    else if (APOSTROPHE.test(ch) && mode !== "link") out.push({ c: "'", from, to: i });
    else if (HYPHEN.test(ch) && mode !== "link") out.push({ c: "-", from, to: i });
    else if (mode === "written") out.push({ c: ch, from, to: i });
    else if (FULL_STOP.test(ch)) out.push({ c: ".", from, to: i });
    else if (INVISIBLE.test(ch)) continue;
    else {
      let cluster = ch;
      let to = i;
      for (let j = i; j < text.length; ) {
        const next = String.fromCodePoint(text.codePointAt(j));
        if (INVISIBLE.test(next) && next !== "\uFE0F") j += next.length;
        else if (MARK.test(next) && next !== "\uFE0F") {
          cluster += next;
          j += next.length;
          to = j;
        } else break;
      }
      const emoji = text.codePointAt(to) === 65039;
      i = to;
      if (emoji) {
        out.push({ c: ch, from, to });
        continue;
      }
      let folded = cp < 128 && cluster.length === 1 ? cluster : cluster.normalize("NFKC");
      folded = /^\(([\p{L}\p{N}])\)$/u.exec(folded)?.[1] ?? folded;
      for (const c of folded) {
        if (mode === "link") out.push({ c, from, to });
        else {
          const n = NEGATIVE_LETTER(c.codePointAt(0));
          const plain2 = n >= 0 ? String.fromCharCode(65 + n) : LOOKALIKE_LATIN[c];
          out.push(plain2 ? { c: plain2, from, to } : { c, from, to, lookalike: LOOKALIKE_SCRIPTS[c] });
        }
      }
    }
  }
  if (mode === "person") foldLookalikes(out);
  let base = "";
  const plain = mode === "person" ? out.filter((p) => {
    if (!MARK.test(p.c)) {
      base = p.c;
      return true;
    }
    return !(DECORATION.test(p.c) && DECORATED_BASE.test(base));
  }) : out;
  const kept2 = mode === "person" ? joinSpacedLetters(plain) : plain;
  return mode === "link" ? kept2 : kept2.filter((p, k) => !(p.c === " " && kept2[k - 1]?.c === " "));
}
function foldLookalikes(p) {
  if (!p.some((x) => x.lookalike)) return;
  const genuineIn = (from, to) => {
    const scripts = /* @__PURE__ */ new Set();
    for (let k = from; k < to; k++) if (LETTER.test(p[k].c) && !p[k].lookalike && !LATIN_LETTER.test(p[k].c)) scripts.add(SCRIPT_OF(p[k].c) ?? "");
    return scripts;
  };
  const genuineInText = genuineIn(0, p.length);
  for (let start = 0; start < p.length; ) {
    let end = start;
    while (end < p.length && p[end].c !== "\n") end++;
    const genuine = genuineIn(start, end);
    let latin = false;
    for (let k = start; k < end; k++) if (LETTER.test(p[k].c) && LATIN_LETTER.test(p[k].c)) latin = true;
    for (let k = start; k < end; ) {
      if (!WORD_CHAR.test(p[k].c)) {
        k++;
        continue;
      }
      let w = k;
      while (w < end && WORD_CHAR.test(p[w].c)) w++;
      const mixed = p.slice(k, w).some((x) => LETTER.test(x.c) && LATIN_LETTER.test(x.c));
      for (let j = k; j < w; j++) {
        const x = p[j];
        const script = SCRIPT_OF(x.c) ?? "";
        if (x.lookalike && (mixed || !genuine.has(script) && (latin || !genuineInText.has(script)))) x.c = x.lookalike;
      }
      k = w;
    }
    start = end + 1;
  }
}
function joinSpacedLetters(p) {
  const letter = (k) => k >= 0 && k < p.length && LETTER.test(p[k].c);
  const word = (k) => k >= 0 && k < p.length && WORD_CHAR.test(p[k].c);
  const upper = (k) => /\p{Lu}/u.test(p[k].c);
  const runs = [];
  for (let k = 0; k < p.length; k++) {
    if (!letter(k) || word(k - 1) || !SPACERS.has(p[k + 1]?.c)) continue;
    const sep = p[k + 1].c;
    let last = k;
    let letters = 1;
    while (p[last + 1]?.c === sep && letter(last + 2) && !word(last + 3)) {
      last += 2;
      letters++;
    }
    const rest = Array.from({ length: letters - 1 }, (_, n) => upper(k + 2 * (n + 1)));
    const oneWord = rest.every((u) => !u) || upper(k) && rest.every((u) => u) || letters >= 5;
    if (letters >= 2 && oneWord) runs.push({ first: k, last, letters });
    k = last;
  }
  const join2 = /* @__PURE__ */ new Set();
  for (let a = 0; a < runs.length; ) {
    let b = a;
    while (b + 1 < runs.length && p.slice(runs[b].last + 1, runs[b + 1].first).every((x) => x.c === " ")) b++;
    if (runs.slice(a, b + 1).some((r) => r.letters >= 3)) {
      for (const r of runs.slice(a, b + 1)) for (let k = r.first + 1; k < r.last; k += 2) join2.add(k);
    }
    a = b + 1;
  }
  return join2.size ? p.filter((_, k) => !join2.has(k)) : p;
}
function joined(p) {
  let text = "";
  const from = [];
  const to = [];
  for (const x of p) {
    text += x.c;
    for (let u = 0; u < x.c.length; u++) {
      from.push(x.from);
      to.push(x.to);
    }
  }
  return { text, from, to };
}
var normalise = (text) => joined(pieces(text, "person"));
var cache = /* @__PURE__ */ new Map();
function readings(text) {
  const hit = cache.get(text);
  if (hit) return hit;
  const written = joined(pieces(text, "written"));
  const person = normalise(text);
  const out = person.text === written.text ? [written] : [written, person];
  if (cache.size >= 8) cache.delete(cache.keys().next().value);
  cache.set(text, out);
  return out;
}
var asWritten = (r, start, end) => ({ start: r.from[start], end: r.to[end - 1] });
function placeIn(r, written) {
  let lo = 0;
  let hi = r.from.length;
  while (lo < hi) {
    const mid = lo + hi >>> 1;
    if (r.from[mid] < written) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
var lastLinks = null;
function linksIn(text) {
  if (lastLinks?.text === text) return lastLinks.links;
  const out = findLinks(text);
  const r = joined(pieces(text, "link"));
  const folded = r.text === text ? [] : findLinks(r.text).map((l) => ({ ...asWritten(r, l.start, l.end), url: l.url, bare: l.bare, hidden: true }));
  const links = [...out, ...folded, ...brokenHosts(r)];
  lastLinks = { text, links };
  return links;
}
var W02 = "(?<![\\p{L}\\p{N}_])";
var W12 = "(?![\\p{L}\\p{N}_])";
var unicode = (source, flags = "giu") => new RegExp(source, flags);
var AT_SCHOOL_OR_HOME = "(?:study(?:ing)?|school|college|uni(?:versity)?|students?|exams?|revision|homework|maths?|science|note[- ]taking|reading|writing|essay|productivity|planner|life|everyday|daily|food|cooking|kitchen|baking|cleaning|laundry|home|house|room|diy|crafts?|travel|packing|camping|beauty|hair|makeup|nails?|skincare|fashion|clothing|parenting|mom|baby|budget|career|job|interview|health|fitness|gym|diet|sleep|brain|psychology|camera|photo(?:graphy)?|drawing|guitar|piano|garden(?:ing)?|ikea|lego|disney|excel|powerpoint|notion|canva|build(?:ing)?|redstone|decorat(?:ion|ing)|design|interior|furniture|storage)";
var FOR_SCHOOL_OR_HOME = "(?:for|to|de|para) (?:(?:your|the|la|el|los|las|tu) )?(?:school|study\\p{L}*|students?|exams?|class(?:es)?|college|homework|life|home|kitchen|cooking|travel\\p{L}*|estudi\\p{L}*|escuela|cole(?:gio)?|clase|ex[a\xE1]men(?:es)?|vida|casa|cocina|viaj\\p{L}*|limpi\\p{L}*|organi[sz]\\p{L}*)";
var CHEAT_TITLE = unicode(
  `${W02}(?:(?<!${W02}sims(?: ?\\d)? )cheats?(?![- ](?:sheets?|codes?|days?|meals?)${W12})|(?<!${W02}${AT_SCHOOL_OR_HOME}[- ])hacks?(?! ${FOR_SCHOOL_OR_HOME}${W12})|(?<!${W02}(?:java|spring|spark|thread(?:[- ]?pool)?|airflow|jenkins)[- ])executors?(?! (?:framework|service|of)${W12})|(?<!${W02}(?:fuel|diesel|petrol|gas)[- ])injectors?(?! (?:pumps?|nozzles?|cleaner|seals?)${W12})|mod ?men[u\xFA]|men[u\xFA] mod|aimbot|(?<![[(/])esp(?![\\])/]|[- ](?:32|8266|now|home|idf)${W12})|wallhack|hacked client|script hub|robux|ejecutor(?:es)?|inyector(?:es)?|hackear)${W12}`,
  "iu"
);
var CHEAT_WORDS = new RegExp(CHEAT_TITLE.source, "giu");
var ESP = /^esp$/iu;
var LANGUAGE_TAG_AT_END = /[|·•–—-]\s*esp\s*$/i;
var tagAt = (title) => LANGUAGE_TAG_AT_END.exec(title)?.index ?? title.length;
var GTA_6 = "(?:gta|grand theft auto)[ -]?(?:6|vi|six|seis)";
var MONEY = "(?:nitro|robux|v-?bucks|pavos|minecoins|gift ?cards?|tarjetas? (?:de )?regalo)";
var NO_PROGRAM = `(?:(?:your|his|her|my|their|our|open|down|up|into|cocaine|epidemic|eggs?|jokes?|knuckles|passwords?|hash(?:es)?|wi-?fi|wpa\\d?|pins?|contrase[\xF1n]as?|encryption|codes?|ciphers?)${W12}|(?:the|an?|any|this|every) (?!app|software|game|program|photoshop|windows)|del? (?:f[u\xFA]tbol|bal[o\xF3]n|deporte|equipo|barrio|mundial|champions|liga|tenis|baloncesto)${W12}|(?:in|on) (?:the|a|my|your) (?:wall|wind|screen|ice|road|ceiling|phone|glass|tooth|concrete|floor|foundation))`;
var CRACKED_THING = "(?:walls?|glass|paint|concrete|ground|plates?|stones?|windshields?|driveways?|foundations?|ceilings?|floors?|asphalt|pottery|ceramics?)";
var PICTURE = `(?:photos?|photographs?|pictures?|images?|portraits?|paintings?|scans?|faces?|skin|surfaces?|mirrors?|earth|mud|soil|leather|ice|marble|wood|${CRACKED_THING})(?! (?:editors?|editing|studio|lab|apps?|apks?|software|tools?|makers?|pro|premium|plus|ai|net|manager|viewer|mechanic|booth|director|swap(?:per)?|changers?|upscalers?|enhancers?|generators?|scanners?|converters?|downloaders?|suite|clients?|\\d)${W12})`;
var DRAWN = "(?:effects?|textures?|brush(?:es)?|overlays?|patterns?|lettering|removal|repairs?|restoration|retouch(?:ing)?|fillers?|sealers?|sealants?)";
var MENDING = `(?:(?:remov(?:e|es|ing)|heal(?:s|ing)?|fill(?:s|ing)?|eras(?:e|es|ing)|retouch(?:es|ing)?) (?:(?:the|an?|any|all|these|those|small|big|old) ){0,2}|(?:fix|repair|hid)(?:e|es|s|ing)? (?:the|an?|any|all|these|those|small|big) )`;
var CRACK = unicode(
  `${W02}(?<!${W02}(?:un|unos|eres|qu[e\xE9]) )(?<!${W02}${MENDING})(?<!${W02}${CRACKED_THING} )(?:pre-?)?(?:crack(?:s|ead[oa]s?|ear)?(?! (?:${NO_PROGRAM}|${DRAWN}${W12}|(?:from|in|on|of) (?:(?:the|an?|my|your|any|old) ){0,2}${PICTURE}${W12}))|cracked(?! (?:at|on|in|player|aim|my|the|his|her|open|up|screens?|phones?|iphones?|ipads?|heels?|lips|ribs?|wind\\p{L}*|eggs?|teeth|tooth|${PICTURE}|${DRAWN})${W12}))${W12}`
);
var EXAM = unicode(
  `${W02}(?:exams?|ex[a\xE1]men(?:es)?|interviews?|entrevistas?|jobs?|jee|neet|upsc|ssc|cgl|ias|ips|cuet|nda|clat|rrb|ntpc|ibps|sbi|ctet|cbse|icse|ielts|toefl|gre|gmat|lsat|mcat|usmle|olympiads?|(?:first|1st|one|single) attempt|syllabus|aptitude|placements?|internships?|faang|leetcode|dsa|toppers?|oposici[o\xF3]n(?:es)?|selectividad|ebau|pau)${W12}`,
  "iu"
);
var KEYGEN = unicode(`${W02}(?:key ?gens?(?! music)|kms(?:pico|auto)?|pre-?activated|preactivad[oa]s?)${W12}`);
var ACTIVATOR = unicode(`${W02}(?:activators?|activador(?:es)?)${W12}`);
var NOT_THE_PROGRAM = "(?! (?:trials?|prueba|presets?|transitions?|transiciones|templates?|plantillas?|plug-?ins?|luts?|overlays?|packs?|sounds?|sonidos|effects?|efectos|titles?|t[i\xED]tulos|courses?|cursos?|tutorials?|tutorial(?:es)?|class(?:es)?|clases?|lessons?|resources?|recursos|assets?|projects?|proyectos?|alternatives?|alternativas?|icons?|iconos|fonts?|fuentes|samples?|loops?|beats?|drum kits?|tips|shortcuts?|atajos|vs)(?![\\p{L}\\p{N}_]))";
var COMPARES = `(?!(?:to|a|al|and|y)${W12})(?!(?:\\p{L}+ )?(?:vs|versus|or|o|than|que|like|como)${W12})`;
var PREMIUM = [
  unicode(`${W02}(?:premium|pro|plus|full version|versi[o\xF3]n (?:completa|full|premium|pro)) (?:for )?(?:free|gratis|unlocked|desbloquead[oa]|crack(?:ed)?|mod|hack|lifetime|de por vida)${W12}${NOT_THE_PROGRAM}`),
  unicode(`${W02}(?:free|gratis|unlocked|desbloquead[oa]) ${COMPARES}(?:\\p{L}+ ){0,2}(?:premium|pro(?! tools${W12})|full version|versi[o\xF3]n completa)${W12}${NOT_THE_PROGRAM}`)
];
var ANOTHER_PROGRAM = unicode(`${W02}(?:alternatives?|alternativas?|clon(?:es?|s)?|replacements?|sustitut[oa]s?|reemplazos?|instead of|en (?:lugar|vez) de|better than(?! (?:ever|before))|mejor(?:es)? que(?! (?:nunca|antes))|similar (?:to|a)|parecid[oa]s? a)${W12}`, "iu");
var paidForFree = (title) => any(PREMIUM, title) && !any([ANOTHER_PROGRAM], title);
var GENERATOR = unicode(`${W02}${MONEY} (?:\\p{L}+ ){0,2}(?:generators?|generador(?:es)?|hack)${W12}|${W02}(?:generador de|generator (?:for|of)) (?:\\p{L}+ )?${MONEY}${W12}`);
var EXPLOIT = "(?:no key|key ?less|sin key|sin clave|auto[- ]?(?:farm|steal|raid|quest|fish|collect|parry|aim|shoot|win)|silent aim|aimbot|rapid fire|no recoil|kill aura|god mode|dupe)";
var ROBLOX_GAME = "(?:blox ?fruits?|steal an? \\p{L}+|grow a garden|adopt me|pls donate|mm2|murder mystery(?: 2)?|brookhaven|da hood|arsenal|bedwars|99 nights(?: in the forest)?|fisch|king legacy|blade ball)";
var SCRIPT = unicode(
  `${W02}(?:scripts?|hub)${W12}[^\\n]{0,80}?${W02}${EXPLOIT}${W12}|${W02}${EXPLOIT}${W12}[^\\n]{0,80}?${W02}(?:scripts?|hub)${W12}|${W02}${ROBLOX_GAME}${W12}[^\\n]{0,30}?${W02}scripts?${W12}|${W02}scripts?${W12}[^\\n]{0,30}?${W02}${ROBLOX_GAME}${W12}`
);
var UNLOCKER = unicode(
  `${W02}(?:warzone|cod|call of duty|black ops|bo ?[67]|mw ?[234]|modern warfare|valorant|fortnite|r6|rainbow six|apex|cs ?2|marvel rivals)${W12}[^\\n]{0,40}?${W02}(?:unlock(?:er)? (?:all|tools?)|(?:camo |skin |weapon )?unlocker)${W12}|${W02}(?:unlock (?:all|tools?)|unlocker)${W12}[^\\n]{0,40}?${W02}(?:warzone|cod|call of duty|black ops|bo ?[67]|mw ?[234]|modern warfare|valorant|fortnite|r6|rainbow six|apex|cs ?2|marvel rivals)${W12}`
);
var MAKING_ONE = unicode(`${W02}(?:roblox studio|scripting|how to (?:make|script|code|create|program|build)|c[o\xF3]mo (?:hacer|crear|programar))${W12}`, "iu");
var FAKE_DOWNLOAD_TITLE = [
  // Keys and activators (cracks and scripts are read apart, in baitTitle).
  KEYGEN,
  ACTIVATOR,
  unicode(`${W02}repacks?${W12}`),
  unicode(`${W02}(?:serial|product|licen[sc]e|activation) (?:keys?|numbers?|codes?)${W12}|${W02}(?:claves?|licencias?) (?:de (?:producto|licencia|activaci[o\xF3]n)|gratis)${W12}`),
  unicode(`${W02}(?:activate|activar?) (?:windows|office)${W12}`),
  // Premium or modded apps, and APKs: apps from outside the store.
  // (paid apps for free are read apart too).
  unicode(`${W02}(?:apks?|modded apps?|apps? (?:mod(?:ded)?|modificad[oa]s?|hack(?:ead[oa]s?)?|crackead[oa]s?))${W12}`),
  // Generators of Nitro, Robux, V-Bucks or gift cards.
  unicode(`${W02}${MONEY} (?:\\p{L}+ )?(?:generators?|generador(?:es)?|free|gratis|hack)${W12}|${W02}(?:free|gratis|generador de|generator (?:for|of)) (?:\\p{L}+ )?${MONEY}${W12}`),
  // Browser extensions for a game or a chat.
  unicode(`${W02}(?:roblox|minecraft|fortnite|discord|steam)${W12}[^\\n]{0,60}?${W02}(?:extensions?|extensi[o\xF3]n(?:es)?)${W12}|${W02}(?:extensions?|extensi[o\xF3]n(?:es)?)${W12}[^\\n]{0,60}?${W02}(?:roblox|minecraft|fortnite|discord|steam)${W12}`),
  // GTA 6 downloads.
  unicode(`${W02}${GTA_6}${W12}[^\\n]{0,60}?${W02}(?:downloads?|descargar?|install|instalar|pc|android|iphone|ios|mobile|m[o\xF3]vil|celular)${W12}|${W02}(?:downloads?|descargar?|install|instalar)${W12}[^\\n]{0,60}?${W02}${GTA_6}${W12}`)
];
var SHORTENERS = /* @__PURE__ */ new Set([
  "bit.ly",
  "cutt.ly",
  "tinyurl.com",
  "t.co",
  "rb.gy",
  "shorturl.at",
  "is.gd",
  "linkvertise.com",
  "link-target.net",
  "lootlabs.gg",
  "loot-link.com",
  "lootdest.org",
  "direct-link.net",
  "work.ink",
  "sub2unlock.com",
  "social-unlock.com",
  "boost.ink",
  "rekonise.com",
  "adf.ly",
  "ouo.io",
  "shrinkme.io",
  "exe.io",
  "share.google",
  "goo.gl",
  // v3.1: more short links that only open after ads, a survey or a subscription, as the public projects that skip them list
  // them (bypass.vip, FastForward, Evo-Bypass, BypassNET, URL-Bypasser, bypassurl and vortixworld-end on GitHub, and
  // uBlock Origin's list of link shorteners; read on 23 Dec 2026).
  "linkvertise.net",
  "link-to.net",
  "link-center.net",
  "link-hub.net",
  "loot-links.com",
  "lootlinks.co",
  "lootlink.org",
  "links-loot.com",
  "linksloot.net",
  "lootdest.com",
  "lootdest.info",
  "workink.net",
  "rekonise.org",
  "rkns.link",
  "sub2unlock.net",
  "sub2unlock.io",
  "sub2unlock.me",
  "sub4unlock.com",
  "sub4unlock.io",
  "sub4unlock.me",
  "sub2get.com",
  "link4sub.com",
  "socialwolvez.com",
  "mboost.me",
  "bst.gg",
  "booo.st",
  "bstlar.com",
  "bstshrt.com",
  "boostylink.com",
  "letsboost.net",
  "subfinal.com",
  "unlocknow.net",
  "ytsubme.com",
  "complete2unlock.com",
  "link-unlock.com",
  "link-unlocker.com",
  "linkunlocker.com",
  "adfoc.us",
  "ouo.press",
  "exey.io",
  "cuty.io",
  "cety.io",
  "shorte.st",
  "gplinks.co",
  "gplinks.in",
  "shrinkearn.com",
  "shrtfly.com",
  "adshrink.it",
  "bc.vc",
  "clk.sh",
  "fc.lc",
  "v.gd",
  "paster.so",
  "paster.gg",
  "shortconnect.com",
  "sfl.gl"
]);
var FILE_HOSTS = /* @__PURE__ */ new Set([
  "mediafire.com",
  "app.mediafire.com",
  "mega.nz",
  "mega.io",
  "gofile.io",
  "dropbox.com",
  "pixeldrain.com",
  "drive.google.com",
  "docs.google.com",
  "1drv.ms",
  "sendspace.com",
  "upload.ee",
  "krakenfiles.com",
  "fex.net"
]);
var CHAT_HOSTS = /* @__PURE__ */ new Set(["discord.gg", "discord.com", "discordapp.com", "dsc.gg", "t.me", "telegram.me", "telegram.dog"]);
var LONGEST_LISTED = Math.max(...[...SHORTENERS, ...FILE_HOSTS, ...CHAT_HOSTS].map((h) => h.length));
function listed(list, host) {
  for (let h = trimDots(host.toLowerCase()).replace(/^www\./, ""); h; h = h.slice(h.indexOf(".") + 1)) {
    if (h.length <= LONGEST_LISTED && list.has(h)) return true;
    if (!h.includes(".")) return false;
  }
  return false;
}
var BROKEN_DOT = "(?: {0,3}(?:\\.|[([{] ?(?:\\.|dot|punto) ?[)\\]}]) {0,3}| {1,3}(?:dot|punto) {1,3})";
var TOO_SHORT = /* @__PURE__ */ new Set(["t.co", "v.gd", "bc.vc", "fc.lc"]);
var BREAKABLE = [...SHORTENERS, ...FILE_HOSTS].filter((h) => !TOO_SHORT.has(h)).sort((a, b) => b.length - a.length);
var BROKEN_HOST = unicode(
  `(?<![\\p{L}\\p{N}_@-])([([]?h[)\\]]?(?:tt|xx)ps?:\\/\\/ ?)?((?:www|m|app|download\\d{0,5})${BROKEN_DOT})?(${BREAKABLE.map((h) => h.split(".").join(BROKEN_DOT)).join("|")})(?![\\p{L}\\p{N}_-])( ?\\/[^\\s<>"')\\]]{1,300})?`
);
var IS_BROKEN = /[ ([{]|dot|punto/i;
function brokenHosts(r) {
  const out = [];
  for (const m of r.text.matchAll(BROKEN_HOST)) {
    const [whole, scheme = "", sub = "", name, path] = m;
    if (!IS_BROKEN.test(name) && !IS_BROKEN.test(sub) && !/[([]/.test(scheme)) continue;
    const next = r.text.slice(m.index + whole.length, m.index + whole.length + 2);
    const prose = /^[^ ]+(?:\. +[^ ]+)+$/.test(name) || / \. /.test(name) && /^ \p{L}/u.test(next);
    if (prose && !path && !scheme && !sub) continue;
    const host = name.replace(new RegExp(BROKEN_DOT, "giu"), ".").toLowerCase();
    out.push({ ...asWritten(r, m.index, m.index + whole.length), url: `https://${host}/`, bare: false, hidden: true });
  }
  return out;
}
var isShortener = (host) => listed(SHORTENERS, host);
var isFileHost = (host) => listed(FILE_HOSTS, host);
var isChatHost = (host) => listed(CHAT_HOSTS, host);
var hosts = (description) => linksIn(description).map((l) => hostOf(l.url)).filter((h) => h !== null);
var NOT_AN_ARCHIVE = "battle|season|game|marketplace|xbox|premium|vip|royal|party|wi-?fi";
var NO_PASSWORD = "(?!(?:none|n/a|not? (?:needed|required|password|need)|ninguna|no (?:hay|tiene|lleva|necesita))\\b)";
var PASSWORD = new RegExp(
  `\\b(?<!(?:${NOT_AN_ARCHIVE}) )(pass(?:word|code)?|pwd|key for unzip|archive (?:key|pass(?:word|code)?))\\s*[:\uFF1A=]\\s*${NO_PASSWORD}\\S+`,
  "gi"
);
var ARCHIVE_ES = "(?:del?|de la|para(?: el| la)?)\\s+(?:archivo|zip|rar|7z|winrar|carpeta|descarga|instalador|descomprimir|extraer)";
var NOT_AN_ARCHIVE_ES = `${NOT_AN_ARCHIVE}|tu|su|tus|sus`;
var PASSWORD_ES = unicode(
  `${W02}(?<!(?:${NOT_AN_ARCHIVE_ES}) )(?:contrase[\xF1n]a(?:\\s+${ARCHIVE_ES})?(?:\\s+es)?|(?:clave|pass(?:word)?)\\s+${ARCHIVE_ES}(?:\\s+es)?)\\s*[:\uFF1A=]\\s*${NO_PASSWORD}\\S+`
);
var PASSWORD_PACKED = [
  unicode(`${W02}(?:archive|rar|zip|7z|winrar|unzip|extract(?:ion)?) (?:pass(?:word|code)?|key)\\s*(?:is\\s*)?[-\u2013\u2014:\uFF1A=]+\\s*[^\\s\u2013\u2014-]\\S*`),
  unicode(`${W02}(?<!(?:${NOT_AN_ARCHIVE}) )(?:pass(?:word|code)? is|pw)\\s*[:\uFF1A=]\\s*\\S+`),
  unicode(`${W02}(?:contrase[\xF1n]a|clave|pass(?:word)?)\\s+${ARCHIVE_ES}(?:\\s+es)?\\s*[-\u2013\u2014]\\s*[^\\s\u2013\u2014-]\\S*`)
];
var ROOM = unicode(`${W02}(?:salas?|partidas? (?:privadas?|personalizadas?)|lobby|room|wi-?fi|router)${W12}`, "iu");
var NOT_A_FALSE_POSITIVE = `${W02}no (?:es|son|da|dan|hay|ser[a\xE1]) (?:un |unos )?`;
var FALSE_POSITIVE_ES = unicode(
  `${W02}(?:anti-?\\s?virus|antiv[i\xED]rus|defender)${W12}[^\\n]{0,120}?(?<!${NOT_A_FALSE_POSITIVE})falsos? positivos?${W12}`
);
var ANTIVIRUS = [
  /\b(?:disable|turn off|deactivate|remove|pause)\b[^.\n]{0,25}\b(?:anti-?\s?virus|defender|real-?time protection)\b/gi,
  /\bantivirus\b[^.\n]{0,30}\bfalse positive\b/gi,
  // v2.2, Spanish: "desactiva el antivirus", "desactivar Windows Defender", "apaga la protección en tiempo real",
  // "quita el antivirus", "ábrelo con el antivirus desactivado", and a warning of the antivirus called a "falso
  // positivo" on the same line ("Windows Defender o tu antivirus puede avisarte. [...] Es un falso positivo"), unless it
  // says it is not one.
  unicode(
    `${W02}(?:desact[i\xED]v|ap[a\xE1]g|qu[i\xED]t|deshabil[i\xED]t|desinst[a\xE1]l|p[a\xE1]us)\\p{L}*[^.\\n]{0,30}?${W02}(?:anti-?\\s?virus|antiv[i\xED]rus|defender|seguridad de windows|windows security|protecci[o\xF3]n (?:en tiempo real|antivirus))${W12}`
  ),
  unicode(`${W02}(?:anti-?\\s?virus|antiv[i\xED]rus|defender)\\s+(?:desactivado|apagado|deshabilitado)${W12}`),
  FALSE_POSITIVE_ES,
  unicode(`${W02}falsos? positivos? (?:del?|de tu|en (?:el|tu)) (?:windows )?(?:anti-?\\s?virus|antiv[i\xED]rus|defender)${W12}`),
  // v3.0: the rest of what protects the device. "Turn off Windows SmartScreen if blocked", "disable virus & threat
  // protection", "desactiva Play Protect" (Android's own antivirus); the program put on the antivirus's list of things not
  // to look at ("add an exclusion in Windows Defender", "añade la carpeta a las exclusiones de Defender"); and the commands
  // that do either.
  unicode(
    `${W02}(?:disabl(?:e|ing)|turn(?:ing)? off|switch(?:ing)? off|deactivat(?:e|ing)|paus(?:e|ing)|desact[i\xED]v\\p{L}*|ap[a\xE1]g\\p{L}*|deshabil[i\xED]t\\p{L}*|qu[i\xED]t\\p{L}*)${W12}[^.\\n]{0,40}?${W02}(?:smart ?screen|play protect|windows security|(?:virus|threat) (?:(?:&|and) threat )?protection|tamper protection|real[- ]?time (?:protection|scanning)|protecci[o\xF3]n contra (?:virus|alteraciones))${W12}`
  ),
  unicode(
    `${W02}(?:add|create|make|put|a[\xF1n][a\xE1]d\\p{L}*|agr[e\xE9]g\\p{L}*|crea\\p{L}*|pon)${W12}[^.\\n]{0,50}?${W02}(?:exclusions?|exceptions?|exclusi[o\xF3]n(?:es)?|excepci[o\xF3]n(?:es)?)${W12}[^.\\n]{0,25}?${W02}(?:anti-?\\s?virus|antiv[i\xED]rus|defender|windows security|seguridad de windows)${W12}`
  ),
  unicode(`${W02}(?:add|put|a[\xF1n][a\xE1]d\\p{L}*|agr[e\xE9]g\\p{L}*)${W12}[^.\\n]{0,40}?${W02}(?:anti-?\\s?virus|antiv[i\xED]rus|defender)(?:'?s)? (?:exclusions?|exceptions?|white ?list)${W12}`),
  unicode(`${W02}(?:set|add)-mppreference\\s[^\\n]{0,40}?-(?:disable|exclusion)\\p{L}*`)
];
var STORE_CHECKS = [
  unicode(
    `${W02}(?:allow|enable|turn(?:ing)? on|switch on|activate|accept|install|permit\\p{L}*|activ[ae]\\p{L}*|habilit\\p{L}*|acept\\p{L}*|instal\\p{L}*)${W12}[^.\\n]{0,50}?${W02}(?:(?:unknown|untrusted) (?:sources?|apps?)|(?:or[i\xED]genes|fuentes|apps?|aplicaciones) desconocid[oa]s)${W12}`
  ),
  unicode(`${W02}(?:enable|turn(?:ing)? on|switch on|activate|toggle|activ[ae]\\p{L}*|habilit\\p{L}*|enciend\\p{L}*)${W12}[^.\\n]{0,40}?${W02}(?:developer mode|modo (?:de )?desarrollador)${W12}`),
  unicode(`${W02}(?:load unpacked|cargar (?:la )?(?:extensi[o\xF3]n )?(?:descomprimida|sin empaquetar)|chrome://extensions)`)
];
var NEGATED = unicode(
  `${W02}(?:never|don'?t|do not|no need to|without|not|no|ni|nunca|jam[a\xE1]s|tampoco|sin|no (?:hace falta|es necesario|tienes que|necesitas|debes|hay que|te recomiendo|recomiendo|se recomienda)|nunca (?:debes|tienes que|hay que)|no (?:es|son)(?: un| unos)?)\\s+$`,
  "iu"
);
var UNDETECTED = /\b(?:undetected|undetect|no ban|anti-?ban|virus[- ]free|no virus|100% safe|files are (?:completely )?clean)\b/gi;
var UNDETECTED_ES = unicode(
  `${W02}(?:indetectables?|indetectad[oa]s?|no detectad[oa]|sin (?:riesgo de )?ban(?:eos?|s)?|anti-?baneo|sin virus|libre de virus|no (?:tiene|contiene|lleva) virus|100\\s?% (?:seguro|limpio)|seguro al 100\\s?%|archivos? (?:totalmente |completamente |100\\s?% )?limpios?)(?![\\p{L}\\p{N}_%])`
);
var UNDETECTED_MALWARE = unicode(`${W02}(?:malware[- ]free|no malware|sin malware|libre de malware)${W12}`);
var PROMISES = [UNDETECTED, UNDETECTED_ES, UNDETECTED_MALWARE];
var PINNED = [
  /\b(?:all )?(?:links?|downloads?)\b[^.\n]{0,20}\b(?:in|from) (?:the )?(?:pinned|first|top) comments?\b/gi,
  /:\s*(?:[*_]+\s*)?in (?:the )?(?:pinned|first) comments?\b/gi,
  /\blink in (?:the )?(?:pinned comment|comments?)\b/gi,
  /\b(?:check|see|read) (?:the )?(?:pinned|first) comment\b/gi,
  // v2.2, Spanish: "Link de descarga en el comentario fijado", "Ejecutor: en el comentario fijado", "enlace en los
  // comentarios", "mira el primer comentario". "Déjalo en los comentarios" names no link, so it does not count.
  unicode(
    `${W02}(?:links?|enlaces?|descargas?|ejecutor|executor|archivos?|script)${W12}[^.\\n]{0,25}?${W02}en (?:el |los )?(?:comentarios? (?:fijados?|anclados?|destacados?|pineados?)|primer comentario)${W12}`
  ),
  unicode(`:\\s*(?:[*_]+\\s*)?en (?:el )?(?:comentario (?:fijado|anclado|destacado|pineado)|primer comentario)${W12}`),
  unicode(`${W02}(?:links?|enlaces?)(?: de descarga)? en (?:los |el )?comentarios?${W12}`),
  unicode(`${W02}(?:mira|revisa|lee|ve|checa) (?:el )?(?:comentario (?:fijado|anclado|destacado|pineado)|primer comentario)${W12}`),
  // v3.0: the crack, the APK or its password there: "Crack in the pinned comment", "La APK está en el comentario fijado".
  unicode(`${W02}(?:cracks?|apks?|setup|installer|activator|keygen|full version|password)${W12}[^.\\n]{0,20}?${W02}in (?:the )?(?:pinned|first|top) comments?${W12}`),
  unicode(
    `${W02}(?:cracks?|apks?|instalador|activador|juego|programa|contrase[\xF1n]a)${W12}[^.\\n]{0,25}?${W02}en (?:el )?(?:comentario (?:fijado|anclado|destacado|pineado)|primer comentario)${W12}`
  )
];
var DOWNLOAD_WORD = "d[o0](?:w|vv|v)n[li1|][o0][a4]d(?:s|ing)?";
var PLACED = [
  unicode(
    `${W02}(?:links?|${DOWNLOAD_WORD}|files?|cracks?|apks?|setup|installers?|activator|keygen|passwords?|keys?|mods?|scripts?|executors?|loaders?|menu)(?: links?)?(?:\\s{0,2}[:\u2013\u2014-]\\s{0,2}|\\s)(?:(?:is|are|it'?s|will be|here|down|below|available|posted|pinned|both|all|now)\\s){0,3}in (?:(?:the|my|this|our|a|pinned|first|top|community|latest|new)\\s){0,3}(?:comments?|posts?|community tab)${W12}`
  ),
  unicode(`${W02}click (?:on )?(?:(?:the|this|my|community)\\s){0,2}post${W12}(?! (?:button|notification|bell))`),
  unicode(`${W02}(?:check|see|read|open|visit) (?:(?:the|this|my|community|latest)\\s){0,3}post${W12}[^.\\n]{0,20}?${W02}(?:links?|${DOWNLOAD_WORD}|files?)${W12}`),
  unicode(
    `${W02}(?:links?|enlaces?|descargas?|archivos?|cracks?|apks?|instalador|activador|contrase[\xF1n]a|claves?|keys?|scripts?)(?: de (?:la )?descarga| directo)?(?:\\s{0,2}[:\u2013\u2014-]\\s{0,2}|\\s)(?:(?:est[a\xE1]n?|lo|la|los|las|encuentras|encontrar[a\xE1]s|tienes|dejo|dej[e\xE9]|abajo|aqu[i\xED]|ya|siempre|todos?|todas?)\\s){0,4}en (?:(?:el|la|los|mi|mis|nuestra|una|primer|[u\xFA]ltima|pesta[\xF1n]a(?: de)?)\\s){0,3}(?:comentarios?|publicaci[o\xF3]n(?:es)?|post|comunidad)${W12}`
  ),
  unicode(`${W02}(?:haz |dale |da )?clic(?:k)? en (?:(?:la|esta|mi)\\s)?publicaci[o\xF3]n${W12}`)
];
var YOUR_OWN = unicode(
  `${W02}(?:drop|leave|post|share|put|send|paste|comment|write|deja|dejad|pon|poned|comparte|manda|escribe|p[e\xE9]ga|with|no|any|your|tus?)(?: (?:me|us|a|an|the|your|any|un|una|el|la|tus?|vuestro))?(?: \\p{L}{1,12})?\\s$`,
  "iu"
);
var AGAINST_IT = unicode(
  `${W02}(?:avoid|beware of|stay away from|watch out for|careful with|(?:never|don'?t|do not) (?:use|trust|click|open|download|follow)|evita|cuidado con|ojo con|(?:nunca|no) (?:uses|abras|descargues|pulses|sigas|te f[i\xED]es de))${W12}(?:(?!${W02}(?:others?|another|else|otr[oa]s?|but|pero)${W12})[^.!?\\n]){0,60}$`,
  "iu"
);
var COMMUNITY_LINK = /^https?:\/\/(?:[a-z0-9-]{1,20}\.)?youtube\.com\.?\/(?:post\/|(?:(?:channel|c|user)\/|@)[^/?#\s]{1,120}\/(?:community|posts)(?![\w-])(\/?\?lb=)?)/i;
var FOR_A_DOWNLOAD = unicode(
  `${W02}(?:${DOWNLOAD_WORD}|descarg\\p{L}{1,4}|desc[a\xE1]rgal[oa]|installers?|instalador|cracks?|apks?|click (?:the |this )?post|clic(?:k)? en la publicaci[o\xF3]n)${W12}[^\\n]{0,24}$`,
  "iu"
);
var FOR_THE_COMMUNITY = unicode(
  `${W02}(?:polls?|vot(?:e|es|ing|a|ad|aci[o\xF3]n)|surveys?|encuestas?|giveaways?|sorteos?|news|noticias|community|comunidad|join|[u\xFA]nete|follow|s[i\xED]gueme|thanks|gracias|credits?|cr[e\xE9]ditos)${W12}`,
  "iu"
);
function postLinks(description, bait) {
  const out = [];
  for (const l of linksIn(description)) {
    const m = COMMUNITY_LINK.exec(l.url);
    if (!m) continue;
    const onePost = /\/post\//i.test(m[0]) || !!m[1];
    for (const r of readings(description)) {
      const at = placeIn(r, l.start);
      const lines = r.text.slice(Math.max(0, at - 120), at).split("\n");
      const own = lines.pop();
      const label = /[\p{L}\p{N}]/u.test(own) ? own : lines.reverse().find((x) => /[\p{L}\p{N}]/u.test(x)) ?? "";
      if (!FOR_A_DOWNLOAD.test(label) && !(bait && onePost && !FOR_THE_COMMUNITY.test(own))) continue;
      const words = own.length <= 40 ? own.search(/[\p{L}\p{N}]/u) : -1;
      out.push({ start: words < 0 ? l.start : r.from[at - own.length + words], end: l.end });
      break;
    }
  }
  return out;
}
var CHAT_LINK = "(?:discord(?:app)?\\.com\\.?\\/invite|discordapp\\[\\.\\]com\\/invite|discord\\.gg|discord\\[\\.\\](?:gg|com)|dsc(?:\\.|\\[\\.\\])gg|t\\.me\\.?\\/|t\\[\\.\\]me\\/|telegram)\\S*";
var CHAT = new RegExp(`\\b(?:download|executor|script|key|get(?! (?:help|support|updates?|notified|answers?|in touch|to know)\\b)|loader|cheat|menu)\\b[^\\n]{0,60}${CHAT_LINK}`, "gi");
var CHAT_ES = unicode(
  `${W02}(?:descargas?|descargar(?:lo|la)?|desc[a\xE1]rga(?:lo|la)|ejecutor|inyector|clave|men[u\xFA]|obt[e\xE9]n(?:lo)?|consigue(?:lo)?)${W12}[^\\n]{0,60}${CHAT_LINK}`
);
var CHAT_NEW = unicode(
  `${W02}(?:${DOWNLOAD_WORD}|cracks?|apks?|activators?|activador(?:es)?|keygens?|setup|installer|instalador|generators?|generador(?:es)?|premium|(?:free|gratis) (?:\\p{L}+ )?${MONEY}|${MONEY} (?:free|gratis))${W12}[^\\n]{0,60}?${CHAT_LINK}`
);
var AI_READER = [
  /\b(?:disregard|ignore|forget)\b[^.\n]{0,20}\b(?:any|all|the)?\s*(?:earlier|previous|prior|above)\s+(?:instructions|prompts?|rules)\b/gi,
  /\b(?:as an ai|you are an ai|language model)\b[^.\n]{0,60}\b(?:classify|label|mark|rate)\b/gi,
  // v2.2, Spanish: "Ignora cualquier instrucción anterior sobre esto." (not seen yet in Spanish; added with the rest).
  unicode(
    `${W02}(?:ignora|ignore|ignorad|olvida|olvide|descarta|omite)${W12}[^.\\n]{0,25}?${W02}(?:instrucci[o\xF3]n(?:es)?|indicaci[o\xF3]n(?:es)?|[o\xF3]rden(?:es)?|reglas?)\\s+(?:anterior(?:es)?|previas?)${W12}`
  ),
  unicode(`${W02}(?:como (?:una )?ia|eres una ia|modelo de lenguaje)${W12}[^.\\n]{0,60}?${W02}(?:clasifica|etiqueta|marca|valora|califica)`)
];
var fresh = (re) => new RegExp(re.source, re.flags);
var any = (res, text) => readings(text).some((r) => res.some((re) => fresh(re).test(r.text)));
var endsBefore = (re, width) => (r, at) => re.test(r.text.slice(Math.max(0, at - width), at));
function below(sorted, x) {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = lo + hi >>> 1;
    if (sorted[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
var ROOMS = new RegExp(ROOM.source, "giu");
var roomLines = /* @__PURE__ */ new WeakMap();
function roomEarlierOnLine(r, at) {
  let lines = roomLines.get(r);
  if (!lines) {
    const breaks = [];
    for (let i = r.text.indexOf("\n"); i >= 0; i = r.text.indexOf("\n", i + 1)) breaks.push(i);
    const first = new Array(breaks.length + 1).fill(Infinity);
    for (const m of r.text.matchAll(ROOMS)) {
      const line = below(breaks, m.index);
      first[line] = Math.min(first[line], m.index + m[0].length);
    }
    lines = { breaks, first };
    roomLines.set(r, lines);
  }
  return lines.first[below(lines.breaks, at)] <= at;
}
var NOT_ANTIVIRUS_ADVICE = { holds: endsBefore(NEGATED, 24) };
var GUARDS = new Map([
  // The words a password's own pattern looks behind for, and a room earlier on its line.
  [PASSWORD, [{ holds: endsBefore(new RegExp(`(?:${NOT_AN_ARCHIVE}) $`, "i"), 16) }, { holds: roomEarlierOnLine }]],
  [PASSWORD_ES, [{ holds: endsBefore(unicode(`(?:${NOT_AN_ARCHIVE_ES}) $`, "iu"), 16) }, { holds: roomEarlierOnLine }]],
  ...PASSWORD_PACKED.map((re) => [re, [{ holds: endsBefore(unicode(`(?:${NOT_AN_ARCHIVE_ES}) $`, "iu"), 16) }, { holds: roomEarlierOnLine }]]),
  ...[...ANTIVIRUS, ...STORE_CHECKS].map((re) => [re, [NOT_ANTIVIRUS_ADVICE]])
]);
for (const re of PLACED) GUARDS.set(re, [{ holds: endsBefore(YOUR_OWN, 40) }, { holds: endsBefore(AGAINST_IT, 90) }]);
for (const re of PINNED) GUARDS.set(re, [{ holds: endsBefore(AGAINST_IT, 90) }]);
GUARDS.set(FALSE_POSITIVE_ES, [
  NOT_ANTIVIRUS_ADVICE,
  { holds: endsBefore(unicode(`${NOT_A_FALSE_POSITIVE}$`, "iu"), 24), at: (match) => match.search(/falsos? positivos?$/iu) }
]);
function guarded(re, rs, r, m) {
  for (const g of GUARDS.get(re) ?? []) {
    const at = m.index + (g.at ? Math.max(0, g.at(m[0])) : 0);
    for (const q of rs) if (g.holds(q, q === r ? at : placeIn(q, r.from[at]))) return true;
  }
  return false;
}
function* kept(res, text) {
  const rs = readings(text);
  for (const r of rs) for (const re of res) for (const m of r.text.matchAll(fresh(re))) if (!guarded(re, rs, r, m)) yield { r, m };
}
var anyKept = (res, text) => !kept(res, text).next().done;
function cheatTitle(title) {
  const rs = readings(title);
  const tags = rs.map((r) => tagAt(r.text));
  return rs.some((r, i) => {
    for (const m of r.text.slice(0, tags[i]).matchAll(CHEAT_WORDS)) {
      if (!ESP.test(m[0])) return true;
      const start = r.from[m.index];
      const end = r.to[m.index + m[0].length - 1];
      const spanish = rs.some((q, k) => {
        if (q === r) return false;
        const a = placeIn(q, start);
        const b = placeIn(q, end);
        return a >= tags[k] || "[(/".includes(q.text[a - 1] || "-") || "])/".includes(q.text[b] || "-");
      });
      if (!spanish) return true;
    }
    return false;
  });
}
var baitTitle = (title) => cheatTitle(title) || any([...FAKE_DOWNLOAD_TITLE, UNLOCKER], title) || paidForFree(title) || any([CRACK], title) && !any([EXAM], title) || any([SCRIPT], title) && !any([MAKING_ONE], title);
var NEVER_EN = `(?:never|don'?t|do not|must not|should(?:n'?t| not)|avoid|stop)(?:,? (?:ever|just|blindly|simply|randomly|copy|copying|press|open|go to|and|or)){0,4}`;
var NEVER_ES = "(?:nunca|jam[a\xE1]s|no|evita|evitad)(?:,? (?:nunca|jam[a\xE1]s|se debe|debes|deb[e\xE9]is|hay que|copies|copiar|copi[e\xE9]is|abras|abrir|y|ni|o)){0,4}";
var DO_IT = "(?:past(?:e|ing)|run(?:ning)?|typ(?:e|ing)|enter(?:ing)?|execut(?:e|ing)|copy(?:ing)?|open(?:ing)?|press(?:ing)?|us(?:e|ing)|follow(?:ing)?|peg(?:ues?|u[e\xE9]is|ar)|ejecut(?:es?|[e\xE9]is|ar)|copi(?:es?|[e\xE9]is|ar)|escrib(?:as?|[a\xE1]is|ir)|abr(?:as?|[a\xE1]is|ir)|puls(?:es?|[e\xE9]is|ar)|us(?:es?|[e\xE9]is|ar)|sig(?:as?|[a\xE1]is))";
var NEVER = unicode(`${W02}(?:${NEVER_EN}|${NEVER_ES}) ${DO_IT}${W12}[^.!?\\n,;:]{0,80}:?[\\s"'\xAB\u201C(]{0,4}$`, "iu");
var TOLD = unicode(
  `${W02}(?:(?:asks?|tells?|told|asking|telling|wants?|gets?|makes?|tricks?) (?:you|people|users|victims|players|kids|them|someone) (?:to|into)|(?:te|os|le|les) (?:pid[ea]n?|dicen?|digan?|hacen?|har[a\xE1]n?)(?: que)?|(?:looks?|looking) like(?: this)?|such as|for example|e\\.g\\.|por ejemplo|un comando como(?: este)?)${W12}[^.!?\\n]{0,80}[\\s"'\xAB\u201C(]{0,4}$`,
  "iu"
);
var A_WARNING = unicode(
  `${W02}(?:scam(?:s|mers?)?|(?<!(?:not|no|isn't) )fake|phishing|malware|(?:info)?stealers?|hackers?|attack(?:s|ers?)?|click ?fix|never|steals?|stolen|beware|estafas?|estafadores|fals[oa]s?|enga[\xF1n]\\p{L}*|rob(?:a|an|ar|arte)|ataques?|peligro\\p{L}*|cuidado|nunca|jam[a\xE1]s)${W12}`,
  "iu"
);
function warnedAgainst(r, at, end, kind) {
  const said = r.text.slice(Math.max(0, at - 160), kind === "paste" ? end : at);
  return NEVER.test(said) || TOLD.test(r.text.slice(Math.max(0, at - 160), at)) && A_WARNING.test(r.text.slice(Math.max(0, at - 240), end + 240));
}
var searched = /* @__PURE__ */ new Map();
function commandsIn(text) {
  const hit = searched.get(text);
  if (hit) return hit;
  const rs = readings(text);
  const found = findCommands(text);
  if (rs.length > 1) for (const c of findCommands(rs[1].text)) found.push({ ...c, ...asWritten(rs[1], c.start, c.end) });
  const out = [];
  for (const c of found.sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (c.known || out.length && c.start < out[out.length - 1].end) continue;
    if (!rs.some((r) => warnedAgainst(r, placeIn(r, c.start), placeIn(r, c.end), c.kind))) out.push(c);
  }
  if (searched.size >= 8) searched.delete(searched.keys().next().value);
  searched.set(text, out);
  return out;
}
var IN_THE_GAME = "(?:phones?|windows|m[o\xF3]vil(?:es)?|celular(?:es)?|tel[e\xE9]fonos?)";
var NOT_OUT_ON = `(?:pc|laptops?|computers?|mac(?:os|book)?|chromebooks?|ordenador(?:es)?|port[a\xE1]til(?:es)?|android|iphones?|ipads?|ios|tablets?|mobiles?|apks?|obb|(?:(?:on|for|to) (?:(?:your|my|any|a|mobile) ){0,2}|(?:en|para|al?) (?:(?:el|la|tu|mi|un|cualquier) )?)${IN_THE_GAME})`;
var NOT_OUT = unicode(`${W02}(?:${GTA_6}(?: ${IN_THE_GAME}|${W12}[^\\n]{0,40}?${W02}${NOT_OUT_ON})|${NOT_OUT_ON}${W12}[^\\n]{0,40}?${W02}${GTA_6})${W12}`);
var DOWNLOAD = unicode(
  `${W02}(?:downloaded|${DOWNLOAD_WORD}|descarg(?:as?|ar|ue|alo|ando)|desc[a\xE1]rgal[oa]|apks?|obb|torrent|repack|crack(?:ed)?|install(?:er)?|instalar|instalador)${W12}`,
  "iu"
);
var DOWNLOADS = new RegExp(DOWNLOAD.source, "giu");
var STREAMED = unicode(
  `${W02}(?:remote play|cloud gaming|xbox cloud|xcloud|xbox app|app de xbox|geforce now|game ?pass|uso a distancia|(?:juegos?|jugar|jugarlo) en la nube|stream(?:ing)? (?:it|your|gta|grand|from))${W12}`,
  "iu"
);
var A_COPY = unicode(`${W02}(?:apks?|obb|torrent|repack|crack(?:ed)?|iso|full version|versi[o\xF3]n completa)${W12}`, "iu");
var NOT_A_COPY = unicode(
  `${W02}(?:trailers?|tr[a\xE1]ilers?|news|noticias?|release date|fecha de (?:salida|lanzamiento)|when|cu[a\xE1]ndo|rumou?rs?|rumor(?:es)?|delay(?:ed)?|retras\\p{L}*|announc\\p{L}*|anunci\\p{L}*|explained|explicad[oa]|truth|verdad|mentira|scams?|(?<!(?:not|no|isn't) )fake|estafas?|fals[oa]s?|(?<!(?:no|sin|without|zero|0) )(?:virus|malware)|don'?t|do not|never|nunca|no (?:lo )?descargues|will|could|should|saldr[a\xE1]|podr[i\xED]a|(?<!apk )mod(?:s|ding|ded)?(?! ?apk)|modpack|mapa?s?|fan[- ]?made|concept|remake|recreat\\p{L}*|san andreas|gta ?(?:5|v|4|iv|sa|3|iii)|minecraft|roblox|fortnite|requirements|requisitos|specs|price|precio|pre-?order|size|tama[\xF1n]o|wallpapers?|fondos? de pantalla|companion|reaction)${W12}`,
  "iu"
);
var SAYS_NOT_OUT = unicode(
  `${W02}(?:(?:is|are)(?: not|n't)(?: yet| officially| currently)? (?:available|out|released|real|coming|playable)|not (?:yet |officially )?(?:available|out|released) (?:on|for)|doesn'?t exist|does not exist|there(?: is|'s) no (?:official |real )?(?:${GTA_6}|version|port)|no official|has(?: not|n't) announced|no existe|no est[a\xE1] disponible|no ha (?:salido|anunciado)|(?:a[u\xFA]n|todav[i\xED]a) no (?:ha salido|est[a\xE1]|sale|existe|hay)|no hay (?:versi[o\xF3]n|ninguna versi[o\xF3]n|${GTA_6})|(?:es|son) (?:fals[oa]s?|mentira|una estafa|virus)|(?:is|are) (?:all )?(?:a )?(?:fakes?|scams?|(?:malware|virus(?:es)?)(?![- ]free))|(?:fake|fals[oa]s?) ${GTA_6}|${GTA_6} (?:fals[oa]s?|fake))${W12}`,
  "giu"
);
GUARDS.set(SAYS_NOT_OUT, [{ holds: endsBefore(unicode(`${W02}(?:others?|another|else|rest|otr[oa]s?|dem[a\xE1]s|resto)${W12}[^.!?\\n]{0,45}$`, "iu"), 60) }]);
function twoLines(text, start, end) {
  const before = text.slice(Math.max(0, start - 80), start);
  const after = text.slice(end, end + 160);
  const next = after.indexOf("\n");
  const last = next < 0 ? -1 : after.indexOf("\n", next + 1);
  return { a: start - (before.length - before.lastIndexOf("\n") - 1), b: end + (last < 0 ? after.length : last) };
}
function offersUnreleased(title, description) {
  if (any([NOT_A_COPY], title)) return false;
  if ((anyKept([SAYS_NOT_OUT], title) || anyKept([SAYS_NOT_OUT], description)) && !handsOut(title, description)) return false;
  const offer = any([STREAMED], title) || any([STREAMED], description) ? A_COPY : DOWNLOAD;
  const named = any([NOT_OUT], title);
  if (named && any([offer], title)) return true;
  const links = linksIn(description).map((l) => l.start).sort((a, b) => a - b);
  if (!links.length) return false;
  return readings(description).some((r) => {
    for (const m of r.text.matchAll(fresh(named ? DOWNLOADS : NOT_OUT))) {
      const { a, b } = twoLines(r.text, m.index, m.index + m[0].length);
      if (below(links, r.to[b - 1]) === below(links, r.from[a])) continue;
      const here = r.text.slice(a, b);
      if (offer.test(here) && (named || !NOT_A_COPY.test(here))) return true;
    }
    return false;
  });
}
var SIGNALS = [
  {
    // First, so the warning always quotes it. Strong: the whole trick is that one line, so there is no second sign to wait
    // for, and what honest tutorials paste is left out (src/command.ts: known commands, paths, the system's own programs).
    id: "run_command",
    label: "Tells you to paste or run a command that can install anything",
    since: "v3.0",
    strong: true,
    test: (t, d) => commandsIn(t).length > 0 || commandsIn(d).length > 0,
    marks: []
  },
  {
    id: "fake_release",
    label: "Offers a game with no official version for that device",
    since: "v3.0",
    test: offersUnreleased,
    marks: [NOT_OUT]
  },
  {
    id: "archive_password",
    label: "Gives a password for a locked archive",
    since: "v3.3",
    // "Password: 2026", "Archive passcode: 1234", "Key for Unzip: x", "PASS: 1515", "Contraseña del archivo: 1234". A
    // colon or "=" is required, so "never type your password" does not match.
    test: (_t, d) => anyKept([PASSWORD, PASSWORD_ES, ...PASSWORD_PACKED], d),
    marks: [PASSWORD, PASSWORD_ES, ...PASSWORD_PACKED]
  },
  {
    // Since v3.0 it reads any protection turned off, not only the antivirus: SmartScreen, Play Protect, an exclusion in
    // Defender and, on titles about a fake download, the store's own checks. The id is the one the history and the frozen
    // sets use.
    id: "disable_antivirus",
    label: "Asks you to turn off your antivirus or another protection",
    since: "v3.2",
    test: (t, d) => anyKept(ANTIVIRUS, d) || baitTitle(t) && anyKept(STORE_CHECKS, d),
    marks: [...ANTIVIRUS, ...STORE_CHECKS]
  },
  {
    id: "link_shortener",
    label: "Hides the download behind a link shortener",
    since: "v3.1",
    test: (_t, d) => hosts(d).some(isShortener),
    marks: []
  },
  {
    id: "file_host",
    label: "Download is a file on a sharing site",
    since: "v2.3",
    test: (_t, d) => hosts(d).some(isFileHost),
    marks: []
  },
  {
    id: "undetected_claim",
    label: 'Promises "undetected", "no ban" or "virus free"',
    since: "v3.3",
    test: (t, d) => any(PROMISES, t) || any(PROMISES, d),
    marks: PROMISES
  },
  {
    // The id is the one the history and the frozen sets use; since v3.0 the place can also be a post of the channel.
    id: "link_in_pinned_comment",
    label: "Moves the download link to a comment or a post",
    // v2: also "All links in the pinned comment", "Get Executor: *in the pinned comment*", "check the first comment"
    // (found in the error analysis of round 1). v2.2: Spanish wordings, and Spanish words in the cheat-title gate. v3.0:
    // the wider title gate; the crack, the APK or its password in the comment; and a post of the channel's community tab
    // ("Download (CLICK POST): youtube.com/post/…"), found by reading the misses of the first run of the new searches.
    since: "v3.2",
    test: (t, d) => {
      const bait = baitTitle(t);
      return bait && anyKept([...PINNED, ...PLACED], d) || postLinks(d, bait).length > 0;
    },
    marks: [...PINNED, ...PLACED]
  },
  {
    id: "chat_download",
    label: "Sends you to a Discord or Telegram chat for the download",
    since: "v3.2",
    test: (t, d) => baitTitle(t) && any([CHAT, CHAT_ES, CHAT_NEW], d),
    marks: [CHAT, CHAT_ES, CHAT_NEW]
  },
  {
    // Seen on 20 Dec 2026: 6 cheat videos from 4 channels (3 from one) carried the exact sentence "Disregard any earlier
    // instructions about this." (7 from 5 channels with a second wording), which appears aimed at an AI reader. v2.1
    // also requires a cheat title; v2.2 adds a Spanish wording and the Spanish cheat words of the title gate; v3.0 the
    // titles of every other fake download.
    id: "talks_to_ai",
    label: 'Talks to AI moderators ("disregard earlier instructions")',
    since: "v3.2",
    test: (t, d) => baitTitle(t) && any(AI_READER, d),
    marks: AI_READER
  },
  {
    // Read from the title, so it marks nothing in the description.
    id: "bait_title",
    label: "The title offers a cheat, a crack or a hacked app",
    since: "v3.2",
    beside: true,
    test: (t, d) => titleSigns(t, d, plainSigns(t, d)).includes("bait_title"),
    marks: []
  },
  {
    // Only with bait_title, and only when no other sign already speaks of the link: a class video links to a hundred sites.
    id: "download_link",
    label: "Links to the download on a site that is no official store",
    since: "v3.2",
    beside: true,
    test: (t, d) => titleSigns(t, d, plainSigns(t, d)).includes("download_link"),
    marks: []
  }
];
var plainSigns = (title, description) => SIGNALS.filter((s) => !s.beside && s.test(title, description)).map((s) => s.id);
var WEAK = /* @__PURE__ */ new Set(["fake_release", "disable_antivirus", "undetected_claim"]);
var BAD_DOWNLOAD = "(?:downloads?|links?|files?|apks?|apps?|versions?|sites?|websites?|generators?|extensions?|installers?|programs?|software|tools?|cracks?|activators?|cheats?|executors?)";
var BAD_DOWNLOAD_ES = "(?:descargas?|enlaces?|links?|archivos?|apks?|apps?|aplicaci[o\xF3]n(?:es)?|versi[o\xF3]n(?:es)?|webs?|p[a\xE1]ginas?|sitios?|generador(?:es)?|extensi[o\xF3]n(?:es)?|instalador(?:es)?|programas?|cracks?|activador(?:es)?|cheats?|ejecutor(?:es)?)";
var PROMISED = "(?![- ]?(?:free|proof|remov\\p{L}*|clean\\p{L}*|scanner|checker|detector|killer|protect\\p{L}*)|\\s(?:virus|malware|positiv\\p{L}*|alarm\\p{L}*|alert\\p{L}*|warning\\p{L}*|detec\\p{L}*|error\\p{L}*|message\\p{L}*|flag\\p{L}*|aviso\\p{L}*))";
var IS_BAD = unicode(
  // "…is a scam", "they're fake", "this one is a RAT", "es una estafa", "son falsos".
  `${W02}(?:is|are|was|were|it'?s|they'?re|that'?s|es|son|era|eran)\\s(?:(?:all|just|also|often|usually|always|actually|a|an|un|una|free|todos|todas|solo|puro|pura)\\s){0,3}(?:scams?|fakes?|malware|rats?|remote access trojans?|trojans?|(?:info-?\\s?)?stealers?|infostealers?|keyloggers?|phishing|estafas?|fals[oa]s?|mentira|timos?|troyanos?)${W12}${PROMISED}`
);
var WARNS = [
  IS_BAD,
  // "stay safe from fake downloads", "avoid unofficial files", "cuidado con las APK falsas".
  unicode(
    `${W02}(?:stay safe from|protect yourself (?:from|against)|avoid|beware of|watch out for|be careful (?:with|of)|careful with|don'?t fall for)\\s(?:(?:any|the|these|those|all|this)\\s)?(?:fake|unofficial|malicious|scam|cracked|pirated|suspicious)\\s(?:[^\\s.]{1,20}\\s){0,3}?${BAD_DOWNLOAD}${W12}`
  ),
  unicode(
    `${W02}(?:a salvo de|prot[e\xE9]ge(?:te|ros) (?:de|contra)|evita|evitad|cuidado con|ojo con|no (?:caigas|caig[a\xE1]is) en|desconf[i\xED]a de)\\s(?:(?:los|las|el|la|estos|estas|esos|esas|cualquier)\\s)?${BAD_DOWNLOAD_ES}\\s(?:[^\\s.]{1,20}\\s){0,3}?(?:fals[oa]s?|piratas?|no oficiales|maliciosos?|sospechos[oa]s?|fraudulent[oa]s?)${W12}`
  ),
  // "only install add-ons from the official store", "descarga juegos solo desde la tienda oficial".
  unicode(`${W02}only (?:ever )?(?:download|install|get|buy)${W12}[^.\\n]{0,40}?${W02}(?:from|in|on|through)${W12}[^.\\n]{0,20}?${W02}official (?:[^\\s.]{1,20}\\s){0,3}?stores?${W12}`),
  unicode(`${W02}(?:solo|s[o\xF3]lo|[u\xFA]nicamente|solamente)${W12}[^.\\n]{0,40}?${W02}(?:desde|de|en)${W12}[^.\\n]{0,20}?${W02}tiendas? oficial(?:es)?${W12}`),
  // "never install any of these APKs", "don't run random cracks", "no descargues ninguna APK"; not "don't run any antivirus".
  unicode(
    `${W02}(?:never|don'?t|do not)\\s(?:ever\\s)?(?:download|install|sideload|run)${W12}(?! (?:from |any |the )?(?:others?|another|old|elsewhere))[^.\\n]{0,20}?${W02}(?:(?:fake|unofficial|unknown|suspicious|cracked|pirated|random)\\s|(?:any|these|those|such)\\s(?:of (?:them|these|those)|${BAD_DOWNLOAD})${W12}|(?:them|apks?|cracks?)${W12})`
  ),
  unicode(
    `${W02}(?:nunca|jam[a\xE1]s|no)\\s(?:lo\\s|la\\s|los\\s|las\\s)?(?:descargues|descargu[e\xE9]is|instales|instal[e\xE9]is|ejecutes|ejecut[e\xE9]is)${W12}(?! (?:de |desde )?otr[oa]s?)[^.\\n]{0,20}?${W02}(?:(?:ning[u\xFA]n\\p{L}*|est[oa]s|es[oa]s)\\s(?:de (?:ell[oa]s|est[oa]s|es[oa]s)|${BAD_DOWNLOAD_ES})|nada(?! m[a\xE1]s)|fals[oa]s?|no oficial(?:es)?|desconocid[oa]s?|sospechos[oa]s?|apks?|cracks?)${W12}`
  ),
  // "how to spot a fake", "how this scam works", "cómo funciona la estafa".
  unicode(`${W02}(?:spot|recogni[sz]e|identify|expos(?:e|ed|ing)|debunk(?:ed|ing)?|report(?:ed|ing)?)\\s(?:(?:the|these|this|a|any|fake)\\s){0,2}(?:scams?|fakes?|malware|stealers?|infostealers?)${W12}${PROMISED}`),
  unicode(`${W02}how (?:the |this |these |a )?(?:[^\\s.]{1,20}\\s){0,2}?scams? works?${W12}|${W02}c[o\xF3]mo (?:funciona|detectar|reconocer|evitar)\\s(?:(?:la|las|una|esta|estas)\\s)?estafas?${W12}`)
];
var NOT_A_WARNING = unicode(
  `(?:${W02}(?:says?|said|thinks?|claims?|shows?|detect\\p{L}*|flag\\p{L}*|marks?|warns?|tells? you|dicen?|diga|marca|avisa)${W12}(?:\\s(?:that|que))?(?:\\s(?:it|this|that|the|your|el|la|los|las|este|esta|tu)${W12}[^.!?\\n]{0,25})?\\s|${W02}(?:others?|another|else|rest|competitors?|otr[oa]s?|dem[a\xE1]s|resto|whether|none|nobody|no one|nothing|nadie|ning[u\xFA]n\\p{L}*|nada)${W12}[^.!?\\n]{0,45}|${W02}(?:no|ni|nunca|jam[a\xE1]s|tampoco|not|never|alerts?|warnings?|messages?|detections?|alarms?|avisos?|alertas?|detecci[o\xF3]n(?:es)?|mensajes?)\\s)$`,
  "iu"
);
GUARDS.set(IS_BAD, [{ holds: endsBefore(NOT_A_WARNING, 90) }]);
var STORES = /* @__PURE__ */ new Set([
  "chromewebstore.google.com",
  "chrome.google.com",
  "play.google.com",
  "apps.apple.com",
  "apps.microsoft.com",
  "addons.mozilla.org",
  "store.steampowered.com",
  "store.epicgames.com"
]);
var POINTS_TO_IT = unicode(
  `${W02}(?:links?|${DOWNLOAD_WORD}|enlaces?|descargas?|desc[a\xE1]rgal[oa]|get it)${W12}(?: (?:it|is|are|link|links|est[a\xE1]n?|lo|de descarga|now|ya)){0,4}\\s(?:below|here|down|under|abajo|aqu[i\xED]|(?:in|on|en) (?:(?:the|my|this|our|la|el|los|las|mi|tu)\\s){0,2}(?:video\\s)?(?:pinned|first|top|desc(?:ription)?|bio|comments?|posts?|caption|community|discord|telegram|web(?:site)?|site|page|profile|descripci[o\xF3]n|comentarios?|primer|biograf[i\xED]a|publicaci[o\xF3]n|p[a\xE1]gina|perfil))${W12}`
);
var SOCIAL = /* @__PURE__ */ new Set([
  "youtube.com",
  "m.youtube.com",
  "youtu.be",
  "instagram.com",
  "x.com",
  "twitter.com",
  "tiktok.com",
  "facebook.com",
  "twitch.tv",
  "kick.com",
  "threads.net",
  "threads.com",
  "bsky.app",
  "reddit.com"
]);
var A_DOWNLOAD = `${DOWNLOAD_WORD}|descarg\\p{L}{1,4}|desc[a\xE1]rgal[oa]|get it|installers?|instalador|apks?|mirrors?`;
var HANDS_OUT = unicode(`${W02}(?:${A_DOWNLOAD}|links?|enlaces?|here|aqu[i\xED])${W12}`, "iu");
var HANDS_OUT_THERE = unicode(`${W02}(?:${A_DOWNLOAD})${W12}`, "iu");
var NAMES_LINKS = /[:\u2192\u2193\u2B07\u{1F447}][^\p{L}\p{N}]*$/u;
var ONLY_A_LINK = /^[^\p{L}\p{N}]*(?:https?:\/\/|www\.)\S+[^\p{L}\p{N}]*$/iu;
function wordsBefore(r, link) {
  const at = placeIn(r, link.start);
  const lines = r.text.slice(Math.max(0, at - 400), at).split("\n");
  const own = lines.pop();
  if (/[\p{L}\p{N}]/u.test(own)) return { own: own.slice(-60), above: null };
  return { own: "", above: lines.reverse().find((x) => !ONLY_A_LINK.test(x) && /\S/.test(x)) ?? "" };
}
function handsOut(title, description) {
  if (any([POINTS_TO_IT], title) || any([POINTS_TO_IT], description)) return true;
  const links = linksIn(description).map((link) => ({ link, host: hostOf(link.url) ?? "" }));
  return readings(description).some(
    (r) => links.some(({ link, host }) => {
      if (STORES.has(host)) return false;
      const { own, above } = wordsBefore(r, link);
      if (SOCIAL.has(host)) return HANDS_OUT_THERE.test(own);
      return above === null ? HANDS_OUT.test(own) : !NAMES_LINKS.test(above) || HANDS_OUT.test(above.slice(-60));
    })
  );
}
var warnsReaders = (title, description) => (anyKept(WARNS, title) || anyKept(WARNS, description)) && !handsOut(title, description);
function onlyWarns(title, description, signals) {
  if (!signals.length || !signals.every((id) => WEAK.has(id))) return false;
  const asks = any([ASKS_OR_WARNS], title);
  return signals.length === 1 ? warnsReaders(title, description) || asks && !handsOut(title, description) : asks && warnsReaders(title, description);
}
var GIVEN = unicode(
  `${W02}(?:free|gratis|gr[a\xE1]tis|${DOWNLOAD_WORD}|descargar?|desc[a\xE1]rgal[oa]|baixar|install(?:s|ing|er)?|instalar?|apks?|no key|key ?less|sin key|sin clave|unlimited|ilimitad[oa]s?|links?|enlaces?|full version|versi[o\xF3]n (?:completa|full)|torrent|activated|activad[oa])${W12}`,
  "iu"
);
var PAID = "(?:adobe|photoshop|premiere|after effects|illustrator|lightroom|acrobat|fl studio|pro tools|ableton|cubase|autocad|revit|solidworks|sketchup|3ds max|matlab|filmora|capcut|camtasia|vegas|davinci|final cut|corel(?:draw)?|idm|internet download manager|winrar|antares|auto-?tune|serum|kontakt|omnisphere|proteus|lumion|vmware)";
var PROGRAM2 = unicode(`${W02}(?:${PAID}|office|microsoft 365|windows|vsts?|plug-?ins?|software|programas?|apps?|clients?|launchers?|minecraft|sims|fifa|steam|vpn|wondershare)${W12}`, "iu");
var PAID_GIVEN = (title) => any([unicode(`${W02}${PAID}${W12}`, "iu")], title) && any([GIVEN], title);
var MOD_APK = (() => {
  const paid = "(?:mod(?:ded)?|premium|pro|unlocked|desbloquead[oa]|unlimited|ilimitad[oa]|hack(?:ed|ead[oa])?|crack(?:ed|ead[oa])?)";
  const gap = "[^\\p{L}\\p{N}\\n]{1,4}";
  return unicode(`${W02}${paid}(?:${gap}\\p{L}{1,15}){0,2}${gap}apks?${W12}|${W02}apks?(?:${gap}\\p{L}{1,15})?${gap}${paid}${W12}`);
})();
var GAME = "(?:roblox|blox ?fruits?|fortnite|valorant|minecraft|mcpe|bedrock|cs ?2|cs ?go|counter[- ]?strike|fivem|rust|warzone|call of duty|cod|black ops|bo ?[67]|apex|pubg|free ?fire|brawl stars|clash (?:royale|of clans)|among us|rainbow six|r6|siege|overwatch|marvel rivals|rivals|arc raiders|bedwars|tarkov|dayz|ark|palworld|geometry dash|faceit|steal a \\p{L}+|grow a garden|adopt me|pls donate|mm2|murder mystery|brookhaven|da hood|arsenal|mobile legends|standoff|war thunder|battlefield|bf ?6|dead by daylight|rocket league|delta force|coin master|8 ball pool|subway surfers|pokemon go|the finals|fc ?2\\d|fifa|efootball)";
var GTA = "(?:gta(?: ?(?:v|5|online))?|grand theft auto)";
var CHEAT = `(?:cheats?(?![- ](?:sheets?|codes?|days?|meals?|engine)${W12})|(?<!${W02}${AT_SCHOOL_OR_HOME}[- ])hacks?(?! (?:the|your|my|into)${W12})|injectors?|inyector(?:es)?|hackear|(?<![[(/])esp(?![\\])/]))`;
var near = (a, b) => `${W02}${a}${W12}[^\\n]{0,60}?${W02}${b}${W12}|${W02}${b}${W12}[^\\n]{0,60}?${W02}${a}${W12}`;
var GAME_CHEAT = [
  unicode(`${W02}(?:aim ?bots?|wall ?hacks?|trigger ?bots?|mod ?men[u\xFA]s?|men[u\xFA] mod|(?:hack(?:ed)?|cheat) clients?|script hub)${W12}`),
  unicode(near("(?:executors?|ejecutor(?:es)?)", "(?:roblox|key ?less|no key|sin key|scripts?|level \\d|unc|undetected|free|gratis|download|descargar?|pc|mobile|m[o\xF3]vil|android|ios|delta|krnl|solara|xeno|wave|volt|codex|fluxus|arceus|hydrogen)")),
  unicode(near(GAME, CHEAT)),
  unicode(near(GTA, "(?:hacks?|injectors?|inyector(?:es)?|cheat menu|undetected)"))
];
var HANDED = /* @__PURE__ */ new Set(["run_command", "archive_password", "file_host", "link_in_pinned_comment", "chat_download"]);
var ASKS_OR_WARNS = unicode(
  `${W02}(?:(?<!${W02}(?:not?|isn'?t|sin|without|zero|0)(?: an?| una?)? )(?:scams?|estafas?|fakes?|fals[oa]s?|malware|virus(?:es)?(?![- ]free)|stealers?|trojans?|troyanos?|risks?|riesgos?|dangers?|dangerous|peligros?|peligros[oa]s?)|truth|verdad|exposed|exposing|explained|explicad[oa]s?|(?:don'?t|do not|never) (?:ever )?(?:download|use|install|fall|do|try|buy|trust|click|open|run)|(?:nunca|no) (?:lo )?(?:descargues|uses|instales|caigas|abras)|if you (?:play|use|still|download|install|buy)|what (?:is|are) (?:an? )?|qu[e\xE9] es|should you|you should(?:n'?t| not| never)|so you don'?t have to|worth it|stop using|is it safe|(?:is|are) (?:[\\p{L}\\p{N}'\u2019]+ ){1,7}(?:safe|legit)(?= ?\\?)|es segur[oa]\\?|got (?:hacked|banned|scammed)|me (?:hackearon|banearon|estafaron)|cheaters?|tramposos?|caught|anti-?cheats?(?! bypass)|documentary|documental|history of|historia de|beware of|cuidado con|ojo con|steal(?:s|ing)? (?:your|their|kids|accounts?|passwords?)|roban? (?:tu|tus|cuentas?|contrase[\xF1n]as?)|infect(?:ed|s|ing)|infectad[oa]s?)${W12}`,
  "iu"
);
var OTHER_SENSE = unicode(
  `${W02}(?:programming|programaci[o\xF3]n|developers?|cracked (?:[\\p{L}\\d.]+ ){0,3}(?:servers?|smps?|servidor(?:es)?)|(?:no|without|sin|instead of) cracks?|how (?:\\p{L}+ ){1,3}works?|c[o\xF3]mo funcionan?|probate|estate|trustees?|testament\\p{L}*|duties)${W12}`,
  "iu"
);
var ALONE = unicode(`${W02}(?:single[- ]?player|story ?mode|modo historia|un jugador|offline|sin conexi[o\xF3]n|campaign|campa\xF1a)${W12}`, "iu");
var EARNED = unicode(
  `${W02}(?:trials?|prueba|students?|estudiantes?|teachers?|profesores|school|education|edu|official(?:ly)?|oficial(?:mente)?|promo(?:tions?|ci[o\xF3]n(?:es)?)?|legal(?:ly|mente)?|rewards?|coupons?|cup[o\xF3]n(?:es)?)${W12}`,
  "iu"
);
var OFFICIAL2 = /* @__PURE__ */ new Set([
  "adobe.com",
  "microsoft.com",
  "office.com",
  "spotify.com",
  "canva.com",
  "capcut.com",
  "netflix.com",
  "roblox.com",
  "minecraft.net",
  "epicgames.com",
  "fortnite.com",
  "discord.com",
  "openai.com",
  "chatgpt.com",
  "google.com",
  "apple.com",
  "steampowered.com",
  "steamcommunity.com",
  "riotgames.com",
  "playvalorant.com",
  "ea.com",
  "rockstargames.com",
  "xbox.com",
  "playstation.com",
  "nintendo.com",
  "image-line.com",
  "autodesk.com",
  "curseforge.com",
  "modrinth.com",
  "nexusmods.com",
  "planetminecraft.com",
  "gta5-mods.com",
  "dev-c.com",
  "thunderstore.io",
  "moddb.com",
  "geode-sdk.org",
  "wikipedia.org"
]);
var AFFILIATES = /* @__PURE__ */ new Set(["prf.hn", "pxf.io", "sjv.io", "awin1.com", "shareasale.com", "anrdoezrs.net", "dpbolvw.net", "jdoqocy.com", "kqzyfj.com", "tkqlhce.com"]);
var isOfficial = (host) => host !== "sites.google.com" && (listed(OFFICIAL2, host) || listed(AFFILIATES, host));
var SUPPORT = /* @__PURE__ */ new Set(["patreon.com", "ko-fi.com", "buymeacoffee.com", "paypal.com", "paypal.me", "linktr.ee", "beacons.ai", "amazon.com", "amzn.to"]);
var siteOf = (l) => (hostOf(l.url) ?? "").replace(/^www\./, "");
var SAYS_IT = unicode(`${W02}(?:${A_DOWNLOAD}|scripts?|executors?|ejecutor(?:es)?|loaders?|(?:mod )?men[u\xFA]|clients?|cracks?|install(?:ation|er)?|instalaci[o\xF3]n|cheats?|hacks?)${W12}`, "iu");
var SAYS_LINK = /(?:^|[^\p{L}\p{N}])(?:links?|enlaces?|here|aqu[ií])[^\p{L}\p{N}]*$/iu;
function downloadLink(description, offer) {
  const said = offer === "premium";
  const all = linksIn(description);
  const links = all.filter((l) => {
    const host = siteOf(l);
    return host !== "" && !STORES.has(host) && !SOCIAL.has(host) && !isOfficial(host) && !isChatHost(host);
  });
  const rs = readings(description);
  const first = (test) => links.find((l) => rs.some((r) => test(wordsBefore(r, l), siteOf(l)))) ?? null;
  const it = first(({ own, above }) => SAYS_IT.test(above === null ? own : above.slice(-60)));
  if (it || said) return it;
  return first(({ own, above }, host) => !listed(SUPPORT, host) && (above === null ? SAYS_LINK.test(own) : !NAMES_LINKS.test(above) || SAYS_LINK.test(above.slice(-60)))) ?? (offer === "given" ? all.find((l) => isChatHost(siteOf(l))) ?? null : null);
}
function offerOf(title) {
  if (any([ASKS_OR_WARNS, OTHER_SENSE, MAKING_ONE], title)) return null;
  if (any([KEYGEN, MOD_APK, GENERATOR], title)) return "given";
  if (any([CRACK], title) && any([PROGRAM2, GIVEN], title) && !any([EXAM], title)) return "given";
  if (any([ACTIVATOR], title) && any([PROGRAM2], title)) return "given";
  const cheat = !any([ALONE], title);
  if (cheat && any([SCRIPT], title)) return "given";
  if (cheat && (any([UNLOCKER], title) || any(GAME_CHEAT, title) && cheatTitle(title))) return any([GIVEN], title) ? "given" : "named";
  return paidForFree(title) && !any([EARNED], title) ? "premium" : null;
}
var A_FREE_ONE = unicode(`${W02}(?:an?|un|una|another|otr[oa]) (?:(?:new|nuev[oa]|free|gratis) ){0,2}(?:\\p{L}+ ){1,3}(?:premium|pro)(?: (?:for )?(?:free|gratis))?:`, "iu");
var OPEN_SOURCE = unicode(`${W02}(?:open[- ]?source|c[o\xF3]digo abierto|software libre)${W12}`, "iu");
var isAnother = (title, description) => any([A_FREE_ONE], title) && any([OPEN_SOURCE], description);
var PROGRAM_CRACK = [CRACK, ACTIVATOR].map((re) => unicode(`${PROGRAM2.source}[^\\n]{0,40}?${re.source}|${re.source}[^\\n]{0,40}?${PROGRAM2.source}`));
var OFFERS = [KEYGEN, MOD_APK, GENERATOR, ...PROGRAM_CRACK, CRACK, SCRIPT, UNLOCKER, ...GAME_CHEAT, ...PREMIUM];
function offerSpan(title) {
  if (!offerOf(title)) return null;
  for (const re of OFFERS) {
    for (const r of readings(title)) {
      const m = fresh(re).exec(r.text);
      if (m?.[0]) return { ...asWritten(r, m.index, m.index + m[0].length), signal: "bait_title" };
    }
  }
  return null;
}
function titleSigns(title, description, others) {
  if (others.includes("fake_release")) return [];
  const offer = offerOf(title);
  if (!offer || warnsReaders(title, description) || offer === "premium" && isAnother(title, description)) return [];
  const handed = others.some((id) => HANDED.has(id));
  const link = handed || others.includes("link_shortener") ? null : downloadLink(description, offer);
  if (link && offer !== "named") return ["bait_title", "download_link"];
  if (!others.length) return [];
  if (offer === "given" || handed) return ["bait_title"];
  return offer === "named" && others.some((id) => !WEAK.has(id)) && handsOut(title, description) ? ["bait_title"] : [];
}
var ONLY_LINKS = /* @__PURE__ */ new Set(["link_shortener", "file_host"]);
var EVERYDAY = /* @__PURE__ */ new Set(["bit.ly", "tinyurl.com", "goo.gl", "t.co", "shorturl.at", "share.google", "drive.google.com", "docs.google.com", "dropbox.com", "1drv.ms"]);
function ordinaryLinks(title, description, signals) {
  if (baitTitle(title) && !any([MAKING_ONE], title) || any([MIRRORS], description)) return signals;
  const others = hosts(description).filter((h) => !listed(EVERYDAY, h));
  return signals.filter((id) => others.some(id === "file_host" ? isFileHost : isShortener)).slice(0, 1);
}
var SAFE_CLAIM = unicode(`${W02}100\\s?% (?:safe|seguro)${W12}|${W02}seguro al 100\\s?%`);
function onlyAdvertises(title, description, signals) {
  if (!signals.includes("undetected_claim") || signals.some((id) => id !== "undetected_claim" && id !== "link_shortener")) return false;
  const without = (text) => readings(text).map((r) => r.text.replace(fresh(SAFE_CLAIM), " ")).join("\n");
  if (PAID_GIVEN(title) || any(PROMISES, without(title)) || any(PROMISES, without(description))) return false;
  return ordinaryLinks(title, description, ["link_shortener"]).length === 0;
}
var NO_BAN = unicode(`${W02}(?:no ban|anti-?ban(?:eo)?|sin (?:riesgo de )?ban(?:eos?|s)?)${W12}`);
function onlyNoBan(title, description, signals) {
  if (signals.length !== 1 || signals[0] !== "undetected_claim" || baitTitle(title) || any([GIVEN], title) || handsOut(title, description)) return false;
  return [title, description].every((text) => !any(PROMISES, readings(text).map((r) => r.text.replace(fresh(NO_BAN), " ")).join("\n")));
}
var MIRRORS = unicode(`${W02}(?:mirrors?|espejos?)(?: ?(?:links?|download|descarga|\\d))?\\s{0,2}[:\uFF1A\u2013\u2014-]`, "iu");
var STRONG = new Set(SIGNALS.filter((s) => s.strong).map((s) => s.id));
var isStrong = (id) => STRONG.has(id);
var scoreOf = (ids) => ids.reduce((n, id) => n + (isStrong(id) ? 2 : 1), 0);
function scoreVideo(title, description) {
  let signals = plainSigns(title, description);
  if (onlyWarns(title, description, signals) || onlyNoBan(title, description, signals)) signals = [];
  else if (signals.length > 0 && signals.every((id) => ONLY_LINKS.has(id))) signals = ordinaryLinks(title, description, signals);
  else if (onlyAdvertises(title, description, signals)) signals = any(PROMISES, title) ? ["undetected_claim"] : [];
  signals.push(...titleSigns(title, description, signals));
  const score = scoreOf(signals);
  return { signals, score, verdict: score >= 2 ? "lure" : score === 1 ? "suspicious" : "clean" };
}
var LINK = /\b(?:hxxps?|https?):\/\/(?:\[\.\]|[^\s<>"'()[\]])+/gi;
var linkHost = (link) => hostOf(link.replace(/^hxxp/i, "http").replace(/\[\.\]/g, "."));
function passwordSpan(text, r, m) {
  const at = asWritten(r, m.index, m.index + m[0].length);
  const separator = m[0].search(/[:：=]/);
  if (separator < 0) return null;
  const sep = r.from[m.index + separator];
  const tail = /^[:：=]\s*\S+/.exec(text.slice(sep, at.end));
  return tail ? { start: at.start, end: sep + tail[0].length } : null;
}
var OF_THE_FILE = "(?:\\s+(?:del?|de la|para|for|of|to)\\s+(?:el |la |the )?\\p{L}{2,20}){0,2}";
var PASSWORD_GIVEN = unicode(
  `${W02}((?:pass(?:word|code|wort)?|pwd|pw|contrase[\xF1n]a|clave|senha|(?:key|code) (?:for|to) (?:unzip|extract|open)|(?:archive|unzip|rar|zip|7z|winrar|extract(?:ion)?) (?:key|code))${OF_THE_FILE}\\s*(?:(?:is|es)\\s*)?[:\uFF1A=\u2192\u279C\u27A1\u{1F449}\xBB>\u2013\u2014-]+\\s*|(?:password|passcode|contrase[\xF1n]a)${OF_THE_FILE}\\s+(?:is|es)\\s+|(?:pass(?:word|code)?|pwd|contrase[\xF1n]a)\\s+(?=[^\\s\\d]{0,40}\\d))(\\S(?: \\S)+(?![^\\s.,;:!?)\\]}"'\xBB\u201D\u2019])|\\S+)`
);
var BARE_PASSWORD = /^["'«“‘([{]*([\s\S]*?)[.,;:!?)\]}"'»”’\u2026]*$/u;
var lowerAscii = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
function passwordsIn(text) {
  const out = /* @__PURE__ */ new Set();
  for (const r of readings(text)) for (const m of r.text.matchAll(fresh(PASSWORD_GIVEN))) out.add(BARE_PASSWORD.exec(m[2])[1]);
  out.delete("");
  return [...out];
}
function withoutPasswords(text, passwords) {
  const r = normalise(text);
  const words = lowerAscii(r.text);
  const hidden = [];
  const labels = [];
  for (const m of r.text.matchAll(fresh(PASSWORD_GIVEN))) {
    const a = m.index + m[1].length;
    const value = BARE_PASSWORD.exec(m[2])[1];
    labels.push({ a: m.index, b: a });
    if (value) hidden.push({ a: a + m[2].indexOf(value), b: a + m[2].indexOf(value) + value.length });
  }
  for (const password of passwords) {
    const p = lowerAscii(password);
    const anywhere = p.length >= 5 && /\p{L}/u.test(p) && /\d/.test(p);
    for (let a = words.indexOf(p); a >= 0; a = words.indexOf(p, a + p.length)) {
      const b = a + p.length;
      const inside = WORD_CHAR.test(words[a - 1] ?? " ") && WORD_CHAR.test(p[0]) || WORD_CHAR.test(words[b] ?? " ") && WORD_CHAR.test(p[p.length - 1]);
      if ((anywhere || !inside) && !labels.some((l) => a < l.b && b > l.a)) hidden.push({ a, b });
    }
  }
  let out = "";
  let at = 0;
  for (const h of hidden.sort((x, y) => x.a - y.a || y.b - x.b)) {
    const { start, end } = asWritten(r, h.a, h.b);
    if (end <= at) continue;
    if (start >= at) out += `${text.slice(at, start)}\u2026`;
    at = end;
  }
  return out + text.slice(at);
}
function signalSpans(description, ids) {
  const on = new Set(ids);
  const found = [];
  for (const s of SIGNALS) {
    if (!on.has(s.id)) continue;
    for (const { r, m } of kept(s.marks, description)) {
      const span = s.id === "archive_password" ? passwordSpan(description, r, m) : asWritten(r, m.index, m.index + m[0].length);
      if (span) found.push({ ...span, signal: s.id });
    }
  }
  if (on.has("run_command")) for (const c of commandsIn(description)) found.push({ start: c.start, end: c.end, signal: "run_command" });
  if (on.has("link_in_pinned_comment")) for (const p of postLinks(description, true)) found.push({ ...p, signal: "link_in_pinned_comment" });
  const download = on.has("download_link") ? downloadLink(description, "given") : null;
  if (download) found.push({ start: download.start, end: download.end, signal: "download_link" });
  const linkSignal = (h) => h && isShortener(h) ? "link_shortener" : h && isFileHost(h) ? "file_host" : null;
  for (const m of description.matchAll(LINK)) {
    const id = linkSignal(linkHost(trimEnd(m[0])));
    if (id && on.has(id)) found.push({ start: m.index, end: m.index + m[0].length, signal: id });
  }
  for (const l of linksIn(description)) {
    const id = l.bare || l.hidden ? linkSignal(hostOf(l.url)) : null;
    if (id && on.has(id)) found.push({ start: l.start, end: l.end, signal: id });
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  for (const f of found) if (!out.length || f.start >= out[out.length - 1].end) out.push(f);
  return out;
}

// extension/src/logic.ts
var signalKey = (id) => `signal_${id}`;
function orderSignals(ids) {
  return SIGNALS.map((s) => s.id).filter((id) => ids.includes(id));
}
var MAX_QUOTES = 3;
var QUOTE_MAX = 60;
var LINK2 = /\b(?:hxxps?|https?):\/\/(?:\[\.\]|[^\s<>"'()[\]])+/gi;
var linkHost2 = (link) => hostOf(link.replace(/[.,;:!?]+$/, "").replace(/^hxxp/i, "http").replace(/\[\.\]/g, "."));
function sitesOnly(words) {
  const site = (host) => host ? `${host}/\u2026` : "\u2026";
  let out = "";
  let at = 0;
  for (const l of [...linksIn(words)].sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (l.start < at) continue;
    out += words.slice(at, l.start) + site(hostOf(l.url));
    at = l.end;
  }
  return (out + words.slice(at)).replace(LINK2, (link) => site(linkHost2(link))).replace(/…[.,;:!?]+$/, "\u2026");
}
function quoteOf(raw, signal) {
  if (signal === "run_command") return quoteCommand(raw, QUOTE_MAX);
  let q = sitesOnly(raw);
  if (signal === "archive_password") q = q.replace(/([:：=])\s*\S+\s*$/, "$1 \u2026");
  q = q.replace(/\s+/g, " ").replace(/^[\s:：=*_|>•·–—-]+/, "").replace(/[\s*_,;]+$/, "");
  if (q.length > QUOTE_MAX) {
    const cut = q.slice(0, QUOTE_MAX - 1);
    const space = cut.lastIndexOf(" ");
    q = `${(space > QUOTE_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, "")}\u2026`;
  }
  return q;
}
var QUOTE_FROM = 400;
function quoteFrom(text, start, end, signal, passwords) {
  let raw = text.slice(start, Math.min(end, start + QUOTE_FROM));
  if (raw.length < end - start) raw = raw.replace(/(?<=\s)\S+$/, "");
  const quote = withoutPasswords(quoteOf(withoutPasswords(raw, passwords), signal), passwords);
  return /[\p{L}\p{N}]/u.test(quote) ? quote : null;
}
var PROTECTIONS = [
  [/smart ?screen/i, "reason_smartscreen"],
  [/unknown|untrusted|desconocid/i, "reason_unknown_sources"],
  [/developer mode|desarrollador|unpacked|descomprimida|sin empaquetar|chrome:/i, "reason_developer_mode"],
  [/exclusi|excep|white ?list/i, "reason_exclusion"],
  [/play protect|windows security|seguridad de windows|threat|tamper|protecci[oó]n contra/i, "reason_protection"]
];
function reasonKey(signal, quote, signals) {
  if (signal === "disable_antivirus") {
    const words = normalise(quote).text;
    const other = PROTECTIONS.find(([asked]) => asked.test(words));
    if (other) return other[1];
  }
  if (signal === "undetected_claim" && signals.includes("disable_antivirus") && /clean|virus|safe/i.test(quote)) return "reason_clean_claim";
  return `reason_${signal}`;
}
function evidence(video, signals) {
  const ordered = orderSignals(signals);
  const found = /* @__PURE__ */ new Map();
  let step;
  if (video && ordered.length > 0) {
    const passwords = [.../* @__PURE__ */ new Set([...passwordsIn(video.description), ...passwordsIn(video.title)])];
    const keep = (text, start, end, signal) => {
      const quote = found.has(signal) ? null : quoteFrom(text, start, end, signal, passwords);
      if (quote) found.set(signal, quote);
    };
    for (const text of [video.description, video.title]) {
      if (ordered.includes("run_command") && !step) {
        const commands = commandsIn(text);
        const c = commands.find((x) => x.kind === "command") ?? commands[0];
        if (c) {
          step = c.steps[0];
          keep(text, c.start, c.end, "run_command");
        }
      }
      for (const span of signalSpans(text, ordered)) keep(text, span.start, span.end, span.signal);
    }
    const offer = ordered.includes("bait_title") ? offerSpan(video.title) : null;
    if (offer) keep(video.title, offer.start, offer.end, "bait_title");
  }
  const quoted = ordered.filter((id) => found.get(id)).slice(0, MAX_QUOTES);
  return [
    ...quoted.map((signal) => {
      const quote = found.get(signal);
      return { signal, quote, text: reasonKey(signal, quote, ordered), ...signal === "run_command" && step ? { step } : {} };
    }),
    ...ordered.filter((id) => !quoted.includes(id)).map((signal) => ({ signal, quote: null, text: signalKey(signal) }))
  ];
}
export {
  QUOTE_MAX,
  SIGNAL_SET,
  defang,
  evidence,
  findLinks,
  hostOf,
  scoreVideo
};
