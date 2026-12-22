// What the light of /check shows: from the name of a file, the thing it looks like from outside; from its report, what
// it is inside and the real things in it. Pure functions over plain data (scene.js draws the answer), so the picture
// can be tested and never says more than the report: every item, name and size in it is one of the file's own.
//   chest: an archive · submarine: a program or an installer · bottle: anything else (web/src/check/art.js)
import { baseName, extFamily, inspectName, visibleName } from './names.js';
import { RULES, isInflated, isLocked } from './summary.js';
import { T, size } from './text.js';

/** @typedef {'chest' | 'submarine' | 'bottle'} Vessel */
/** @typedef {{ kind: string, label: string, runs: boolean, locked: boolean, tricky: boolean }} Item */
/** @typedef {{ label: string, note: string, share: number, tone: 'plain' | 'code' | 'packed' | 'filler', wide?: boolean }} Cell */

/** @returns {Vessel} */
const ofFamily = (/** @type {string} */ family) =>
  family === 'archive' || family === 'disk' ? 'chest' : family === 'program' || family === 'installer' || family === 'program-other' ? 'submarine' : 'bottle';

/** Programs of other systems, which names.js (about Windows) does not count as programs. */
const ALSO_PROGRAMS = ['apk', 'jar', 'app', 'dmg', 'ipa', 'xapk', 'deb', 'appimage'];
const ofExt = (/** @type {string} */ ext) => (ALSO_PROGRAMS.includes(ext) ? 'submarine' : ofFamily(extFamily(ext)));

/**
 * What the file looks like to someone who reads its name on a screen: "cheat.pdf.exe" shows as cheat.pdf (Windows hides
 * the last extension), and a name turned round by a hidden character ends in what it seems to end in.
 * @returns {Vessel}
 */
export function outside(/** @type {string} */ name) {
  const f = inspectName(name);
  const double = f.signs.find((s) => s.id === 'double-ext');
  return ofExt((double && 'looks' in double ? double.looks : f.shownExt) ?? '');
}

/** What it is inside, by its bytes. @returns {Vessel} */
export const inside = (/** @type {any} */ report) => ofFamily(report.kind);

const RUNNERS = ['program', 'script', 'shortcut', 'installer'];
const TRICKS = ['double-ext', 'rtlo', 'hidden-chars', 'spaces'];

/** The files of an archive, what runs first, each with its own name. An archive inside it is drawn with what is known
 *  of it (nested.js): its password, and whether something in it runs. */
function items(/** @type {any} */ archive, /** @type {any[]} */ nested, /** @type {number} */ max) {
  const files = archive.entries.filter((/** @type {any} */ e) => e.family !== 'folder' && !e.folder);
  const rank = (/** @type {any} */ e) => (RUNNERS.includes(e.family) ? 0 : ['archive', 'disk'].includes(e.family) ? 1 : 2);
  const inner = (/** @type {any} */ e) => nested.find((n) => n.name === e.name);
  const sorted = files.map((/** @type {any} */ e, /** @type {number} */ i) => ({ e, i })).sort((/** @type {any} */ a, /** @type {any} */ b) => rank(a.e) - rank(b.e) || a.i - b.i).map((/** @type {any} */ x) => x.e);
  const total = Math.max(archive.counts?.files ?? 0, files.length);
  const shown = sorted.slice(0, total > max ? max - 1 : max);
  return {
    /** @type {Item[]} */
    items: shown.map((/** @type {any} */ e) => ({
      kind: T.families[e.family] ? e.family : 'other',
      label: visibleName(baseName(e.name)),
      runs: RUNNERS.includes(e.family) || RUNNERS.some((f) => inner(e)?.counts?.[f] > 0),
      locked: !!e.encrypted || !!inner(e)?.locked,
      tricky: (e.signs ?? []).some((/** @type {string} */ s) => TRICKS.includes(s)),
    })),
    more: total - shown.length,
  };
}

/** The parts of a program, wide or narrow by their size, and what comes after it. */
function cells(/** @type {any} */ report, /** @type {'en' | 'es'} */ lang, /** @type {number} */ max) {
  const pe = report.pe;
  const inflated = isInflated(report);
  const parts = pe.sections.filter((/** @type {any} */ s) => s.rawSize > 0);
  const big = Math.max(0, ...parts.map((/** @type {any} */ s) => s.rawSize));
  const overlay = pe.overlay && pe.overlay.size > 0 ? pe.overlay : null;
  const inOverlay = inflated && overlay && overlay.size >= report.size / 2;
  const room = max - (overlay ? 1 : 0);
  const kept = parts.slice(0, parts.length > room ? room - 1 : room);
  /** @type {Cell[]} */
  const out = kept.map((/** @type {any} */ s) => {
    const filler = inflated && !inOverlay && s.rawSize === big && s.rawSize >= report.size / 2;
    const packed = s.entropy !== null && s.entropy >= RULES.highEntropy && s.rawSize >= 1024;
    return { label: filler ? T.report.paddingTitle[lang] : s.name || '?', note: size(s.rawSize, lang), share: Math.sqrt(s.rawSize), tone: filler ? 'filler' : packed ? 'packed' : s.exec ? 'code' : 'plain' };
  });
  if (parts.length > kept.length) out.push({ label: `+${parts.length - kept.length}`, note: '', share: 1, tone: 'plain' });
  if (overlay) {
    const label = inOverlay ? T.report.paddingTitle[lang] : overlay.kind ? T.sfxKinds[overlay.kind][lang] : T.report.overlayLabel[lang];
    out.push({ label, note: size(overlay.size, lang), share: Math.sqrt(overlay.size), tone: inOverlay ? 'filler' : 'plain' });
  }
  // A part that takes a third of the hull has room for its words lying down.
  const all = out.reduce((sum, c) => sum + c.share, 0);
  for (const c of out) c.wide = c.share / all > 0.32;
  return out;
}

/**
 * The picture of a report.
 * @param {any} report what analyze() returned
 * @param {'en' | 'es'} lang
 * @param {number} [max] how many things fit in the drawing
 */
export function picture(report, lang, max = 6) {
  const looks = outside(report.name || report.file?.base || '');
  const is = inside(report);
  const locked = isLocked(report.archive);
  /** @type {{ outside: Vessel, inside: Vessel, disguised: boolean, locked: boolean, items: Item[], more: number, cells: Cell[], loot: boolean }} */
  const out = { outside: looks, inside: is, disguised: looks !== is && !!(report.mismatch || report.file?.signs?.some((/** @type {any} */ s) => s.id === 'double-ext' || s.id === 'rtlo')), locked, items: [], more: 0, cells: [], loot: report.indicators.length > 0 };
  const one = (/** @type {string} */ kind) => {
    out.items = [{ kind, label: '', runs: RUNNERS.includes(kind) || kind === 'program', locked: false, tricky: false }];
  };
  if (is === 'chest') {
    if (report.archive?.entries?.length) Object.assign(out, items(report.archive, report.nested ?? [], max));
    else if (report.kind === 'disk') one('disk');
  } else if (is === 'submarine') {
    if (report.pe?.ok && report.pe.sections.length) out.cells = cells(report, lang, max + 1);
    else one(report.kind === 'installer' ? 'installer' : 'program');
  } else {
    one(['script', 'shortcut', 'document', 'media'].includes(report.kind) ? report.kind : report.kind === 'text' ? 'document' : 'other');
  }
  return out;
}
