// From the report of analyze.js to what a 14-year-old reads first (/check): one plain paragraph about what the file
// really is and what to do, the warning signs with one line each, and notes. Each text in English and Spanish. Signs
// describe the file; none of them is a verdict, and the page always adds that no sign does not mean safe.
import { buildsInArchive } from './build.js';
import { groupsOf } from './indicators.js';
import { flatten } from './nested.js';
import { baseName, visibleName } from './names.js';
import { MAX_WORDS, T, size } from './text.js';

/** @typedef {'en' | 'es'} Lang */
/** @typedef {{ en: string, es: string }} Both */

const LANGS = /** @type {Lang[]} */ (['en', 'es']);
/** A text of text.js in both languages: a string, or a function given the arguments for each language. */
function say(/** @type {any} */ entry, /** @type {(lang: Lang) => any[]} */ args = () => []) {
  /** @type {Both} */
  const out = { en: '', es: '' };
  for (const l of LANGS) out[l] = typeof entry[l] === 'function' ? entry[l](...args(l)) : entry[l];
  return out;
}

/** Thresholds of the signs. */
export const RULES = {
  /** Filler: at least 16 MB repeated, and at least half of the file. */
  fillerBytes: 16 * 1024 * 1024,
  fillerShare: 0.5,
  /** A part of a program above this entropy is probably packed or encrypted. */
  highEntropy: 7.2,
};

/** What the file is, in words: the type of its first bytes, refined where the bytes alone can't tell. */
export function typeLabel(/** @type {any} */ report, /** @type {Lang} */ lang) {
  const id = report.type.id;
  if (id === 'pe' && report.pe?.ok) {
    if (report.pe.dll) return T.types.dll[lang];
    if (report.pe.subsystem === 'native') return T.types.driver[lang];
  }
  if (id === 'ole') return T.types[report.ole && report.ole.kind !== 'other' ? report.ole.kind : 'ole'][lang];
  if (id === 'zip' && report.kind === 'document') return T.types.office[lang];
  if (id === 'zip' && report.kind === 'installer') return T.types.appPackage[lang];
  if (id === 'zip' && report.kind === 'program-other') return T.types.jarApk[lang];
  if (report.kind === 'script') return T.types.script[lang](report.file.ext);
  if (report.kind === 'shortcut' && id !== 'lnk') return T.types.urlShortcut[lang];
  return (T.types[id] ?? T.types.unknown)[lang];
}

/** Up to three names of entries, then "…". */
function names(/** @type {any[]} */ entries) {
  const list = entries.slice(0, 3).map((e) => visibleName(baseName(e.name)));
  return list.join(', ') + (entries.length > 3 ? ', …' : '');
}

export function isLocked(/** @type {any} */ a) {
  return !!a && (a.namesHidden || a.counts?.encrypted > 0 || a.encrypted === true);
}

export function isInflated(/** @type {any} */ report) {
  const p = report.padding;
  return !!p && p.repeatedBytes >= RULES.fillerBytes && p.share >= RULES.fillerShare;
}

/**
 * @param {any} report what analyze() returned
 * @returns {{ level: 'danger' | 'warn' | 'ok' | 'unknown', headline: Both, signs: { id: string, level: string, title: Both, text: Both }[], notes: { id: string, level: string, title: Both, text: Both }[] }}
 */
export function summarize(report) {
  /** @type {{ id: string, level: string, title: Both, text: Both }[]} */
  const all = [];
  const add = (/** @type {string} */ id, /** @type {string} */ level, /** @type {(l: Lang) => any[]} */ titleArgs = () => [], /** @type {(l: Lang) => any[]} */ textArgs = () => []) =>
    all.push({ id, level, title: say(T.signs[id]?.title ?? T.moreSigns[id].title, titleArgs), text: say(T.signs[id]?.text ?? T.moreSigns[id].text, textArgs) });
  const f = report.file;
  const kind = report.kind;
  const m = report.mismatch;
  const a = report.archive;
  const pe = report.pe?.ok ? report.pe : null;

  // The name.
  for (const s of f.signs) {
    if (s.id === 'double-ext') add('double-ext', 'danger', () => [visibleName(f.base)], () => [s.looks, s.real]);
    else if (s.id === 'rtlo') add('rtlo', 'danger', undefined, () => [s.shown, s.real]);
    else if (s.id === 'hidden-chars') add('hidden-chars', 'warn');
    else if (s.id === 'spaces') add('spaces', 'warn');
  }
  if (m && m.level !== 'info') add('disguised', m.level, () => [m.claimed], (l) => [typeLabel(report, l)]);

  // What it is.
  if (kind === 'program') add('program', 'danger');
  else if (kind === 'script') add('script', 'danger');
  else if (kind === 'shortcut') add('shortcut', 'danger');
  else if (kind === 'installer') add('installer', 'danger');
  else if (kind === 'disk') add('disk', 'warn');

  const lnk = report.lnk?.ok ? report.lnk : null;
  if (lnk) {
    if (lnk.runs.length) add('shortcut-runs', 'danger', () => [lnk.runs.join(', ')]);
    if (lnk.url) add('shortcut-url', 'danger');
    if (lnk.show === 'minimized') add('shortcut-minimized', 'warn');
    if (lnk.padded) add('shortcut-padded', 'warn');
  }

  // An archive's list (also the one carried by a self-extracting program).
  if (a) {
    const by = (/** @type {string[]} */ fams) => a.entries.filter((/** @type {any} */ e) => fams.includes(e.family));
    if (a.namesHidden) add('names-hidden', 'danger');
    else if (isLocked(a)) add('locked', 'danger');
    if (a.counts.program) add('program-inside', 'danger', () => [names(by(['program']))]);
    if (a.counts.script + a.counts.shortcut + a.counts.installer) add('runner-inside', 'danger', () => [names(by(['script', 'shortcut', 'installer']))]);
    if (a.counts.archive) add('archive-inside', 'warn', () => [names(by(['archive']))]);
    if (a.counts.disk) add('disk-inside', 'warn', () => [names(by(['disk']))]);
    const has = (/** @type {string[]} */ ids) => a.entries.filter((/** @type {any} */ e) => e.signs.some((/** @type {string} */ s) => ids.includes(s)));
    const tricky = has(['double-ext', 'rtlo', 'hidden-chars', 'spaces']);
    if (tricky.length) add('tricky-inside', 'danger', () => [names(tricky)]);
    const outside = has(['outside']);
    if (outside.length) add('outside', 'danger', () => [names(outside)]);
    for (const e of has(['inflated']).slice(0, 3)) add('inflated-inside', 'danger', () => [visibleName(baseName(e.name))], (l) => [size(e.size, l), size(e.packed, l)]);
    // Archives inside, listed from their own lists: a locked one in an open archive, programs two levels down.
    const inner = flatten(report.nested ?? []);
    const innerLocked = inner.filter((n) => n.locked && n.via === 'listed');
    if (!isLocked(a) && innerLocked.length) add('nested-locked', 'danger', () => [innerLocked.map((n) => visibleName(n.path)).slice(0, 3).join(', ')]);
    const innerRuns = inner.filter((n) => n.via === 'listed' && n.counts && n.counts.program + n.counts.script + n.counts.shortcut + n.counts.installer > 0);
    if (innerRuns.length) {
      const first = innerRuns.slice(0, 3).map((n) => `${visibleName(n.path)}: ${names(n.entries.filter((/** @type {any} */ e) => ['program', 'script', 'shortcut', 'installer'].includes(e.family)))}`);
      add('nested-runs', 'danger', () => [first.join(' · ')]);
    }
    const innerUnlisted = inner.filter((n) => n.via === 'packed' || n.via === 'cut');
    if (innerUnlisted.length) add('nested-unlisted', 'warn', () => [innerUnlisted.map((n) => visibleName(baseName(n.name))).slice(0, 3).join(', ')]);
    for (const b of buildsInArchive(a)) add(`build-${b.id}`, 'info');
    if (a.problem === 'list-packed') add('list-packed', 'info');
    else if (a.problem && a.problem !== 'too-many') add('cut', 'warn');
  }

  // A program's build.
  if (pe) {
    const high = pe.sections.filter((/** @type {any} */ s) => s.entropy !== null && s.entropy >= RULES.highEntropy && s.rawSize >= 1024);
    const packedCode = high.some((/** @type {any} */ s) => s.exec) || high.length >= 2;
    if (pe.packer && pe.packer !== 'NSIS') add('packed', 'warn', () => [pe.packer]);
    else if (packedCode) add('packed', 'warn', () => ['']);
    if (report.sfx && pe.overlay?.kind) add('sfx', 'warn', (l) => [T.sfxKinds[pe.overlay.kind][l]]);
    for (const b of report.builds ?? []) if (b.id !== 'dotnet' && T.builds[b.id]) add(`build-${b.id}`, T.builds[b.id].level);
    if (pe.signature) add('signed', 'info');
    else add('unsigned', 'info');
  }

  // Filler, and the indicator words.
  if (isInflated(report)) add('inflated', 'danger', undefined, (l) => [size(report.padding.repeatedBytes, l), size(report.size, l)]);
  else if (report.tooBig && pe?.overlay && pe.overlay.size >= report.size / 2) add('big-overlay', 'danger', undefined, (l) => [size(pe.overlay.size, l)]);
  if (report.indicators.length) add('indicators', 'danger', () => [report.indicators.length]);
  if (report.tooBig) add('too-big', 'info', (l) => [MAX_WORDS[l]]);

  const signs = all.filter((s) => s.level !== 'info');
  const notes = all.filter((s) => s.level === 'info');
  const level = signs.some((s) => s.level === 'danger') ? 'danger' : signs.length ? 'warn' : ['unknown'].includes(report.type.id) ? 'unknown' : 'ok';
  return { level, headline: headline(report), signs, notes };
}

/** The first paragraph: what the file really is, and what to do. */
function headline(/** @type {any} */ report) {
  const H = T.headlines;
  const kind = report.kind;
  const m = report.mismatch;
  const a = report.archive;
  const f = report.file;
  // A program (or other runnable file) dressed up as a document.
  const trick = f.signs.find((/** @type {any} */ s) => s.id === 'double-ext' || s.id === 'rtlo');
  if (m && m.level === 'danger') return kind === 'program' ? say(H.disguisedProgram, () => [m.claimed]) : say(H.disguised, (l) => [m.claimed, typeLabel(report, l)]);
  if (trick && kind === 'program') {
    const looks = trick.id === 'double-ext' ? trick.looks : (/\.([\p{L}\p{N}]{1,12})$/u.exec(trick.shown)?.[1] ?? trick.real);
    return say(H.disguisedProgram, () => [looks]);
  }
  if (a && kind === 'archive') {
    const fmt = T.formats[a.format] ?? a.format;
    const runners = a.counts.script + a.counts.shortcut + a.counts.installer;
    if (isLocked(a) && a.counts.program) return say(H.lockedProgram, () => [fmt]);
    if (isLocked(a) && runners) return say(H.lockedRunner, () => [fmt]);
    if (a.namesHidden) return say(H.lockedHidden, () => [fmt]);
    if (isLocked(a)) return say(H.locked, () => [fmt]);
    if (a.counts.program) return say(H.archiveProgram, () => [fmt]);
    if (runners) return say(H.archiveRunner, () => [fmt]);
    // Nothing runs in the outer list, but an archive inside it is locked, or holds something that runs.
    const inner = flatten(report.nested ?? []).filter((n) => n.via === 'listed');
    if (inner.some((n) => n.locked)) return say(H.archiveNestedLocked, () => [fmt]);
    if (inner.some((n) => n.counts && n.counts.program + n.counts.script + n.counts.shortcut + n.counts.installer > 0)) return say(H.archiveNestedRuns, () => [fmt]);
    // An archive with nothing that runs, under a false name (a ZIP called photo.jpg): the false name first.
    if (m) return say(H.disguised, (l) => [m.claimed, typeLabel(report, l)]);
    if (a.problem === 'list-packed' || !a.ok) return say(H.archiveUnreadable, () => [fmt]);
    return say(H.archiveClean, () => [fmt, a.counts.files]);
  }
  if (kind === 'program') {
    if (report.indicators.length) return say(H.programStealer);
    const overlay = report.pe?.overlay;
    if (isInflated(report) || (report.tooBig && overlay && overlay.size >= report.size / 2)) return say(H.programInflated, (l) => [size(report.size, l)]);
    return say(H.program);
  }
  if (kind === 'script') return say(H.script);
  if (kind === 'shortcut') return report.lnk?.runs?.length ? say(H.shortcutRuns, () => [report.lnk.runs[0]]) : say(H.shortcut);
  if (kind === 'installer') return say(H.installer);
  if (kind === 'disk') return say(H.disk);
  if (kind === 'program-other') return say(H.otherProgram, (l) => [typeLabel(report, l)]);
  if (m) return say(m.level === 'info' ? H.renamed : H.disguised, (l) => [m.claimed, typeLabel(report, l)]);
  if (report.type.id === 'empty') return say(H.empty);
  if (report.type.id === 'unknown') return say(H.unknown);
  if (kind === 'text') return say(H.text);
  if (a) {
    // A document that is a ZIP inside (DOCX, XLSX…) but carries programs or scripts.
    const fmt = T.formats[a.format] ?? a.format;
    if (a.counts.program) return say(H.archiveProgram, () => [fmt]);
    if (a.counts.script + a.counts.shortcut + a.counts.installer) return say(H.archiveRunner, () => [fmt]);
  }
  return say(H.asNamed, (l) => [typeLabel(report, l)]);
}
