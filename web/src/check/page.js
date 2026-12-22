// The script of /check (bundled to /check/page.js by web/check-page.mjs, loaded at the end of <body>). Part 1 hands
// the chosen or dropped file to a worker (/check/worker.js) that reads its bytes, and shows the report; part 2 turns
// the four answers into the ordered steps. Everything happens on this page: no request is made, nothing is stored
// (except the EN | ES choice, as on the rest of the site), and the file is never opened, unpacked or uploaded.
// Results are built with DOM nodes and textContent only: file names and archive entries are untrusted text.
// The torch and the X-ray of the file are decoration beside those words (scene.js, xray.js).
import { rememberLang } from '../lang-pick.js';
import { calm } from '../shell/motion.js';
import { groupsOf } from './indicators.js';
import { shownCommand } from './lnk.js';
import { flatten } from './nested.js';
import { baseName, shownName, visibleName } from './names.js';
import { makeScene } from './scene.js';
import { answersLine, missing, plan } from './steps.js';
import { RULES, summarize, typeLabel } from './summary.js';
import { T, count, decimal, percent, size } from './text.js';
import { picture } from './xray.js';
import { fileFacts, mountExplain } from '../explain/index.js';

const html = document.documentElement;
/** @returns {'en' | 'es'} */
const lang = () => (html.dataset.lang === 'es' ? 'es' : 'en');
const $ = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (document.querySelector(sel));

/** A DOM element; strings among the children become text nodes (never HTML). */
function h(/** @type {string} */ tag, /** @type {Record<string, any>} */ props = {}, /** @type {any[]} */ ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat(4)) if (c !== null && c !== undefined && c !== false && c !== '') el.append(c);
  return el;
}

const state = {
  /** @type {any} */ report: null,
  /** @type {any} */ answers: null,
  /** @type {Worker | null} */ worker: null,
  name: '',
};

// The optional AI explanation (web/src/explain): it gets only the listed facts of the report and the answers, never the
// file, its name or anything typed. Set up before showLang() runs, which updates it. A build that does not offer it leaves
// it out, code included: the bundler writes the switch of web/explain-on.mjs in place of __EXPLAIN__.
let updateExplain = () => {};
// @ts-ignore: only the bundler knows __EXPLAIN__
if (__EXPLAIN__) {
  const box = /** @type {HTMLElement} */ ($('#explain'));
  const explain = mountExplain(box, { lang: lang() });
  updateExplain = () => {
    const r = state.report;
    box.hidden = !r;
    if (!r) return explain.update({ facts: null });
    const sum = summarize(r);
    return explain.update({ lang: lang(), facts: fileFacts({ signs: [...sum.signs, ...sum.notes], indicators: r.indicators, answers: state.answers }) });
  };
}

// --- language --------------------------------------------------------------------------------------------------------

function showLang(/** @type {'en' | 'es'} */ l) {
  html.lang = l;
  html.dataset.lang = l;
  const title = html.dataset[l === 'es' ? 'titleEs' : 'titleEn'];
  if (title) document.title = title;
  for (const b of document.querySelectorAll('[data-set-lang]')) b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.setLang === l));
  if (state.report) renderReport(false);
  if (state.answers) renderPlan(false);
  updateExplain();
}
for (const b of document.querySelectorAll('[data-set-lang]')) {
  b.addEventListener('click', () => {
    const l = /** @type {HTMLElement} */ (b).dataset.setLang === 'es' ? 'es' : 'en';
    rememberLang(l);
    showLang(l);
  });
}
showLang(lang());

// --- part 1: reading the file in a worker ------------------------------------------------------------------------------

const input = /** @type {HTMLInputElement} */ ($('#file'));
const bench = $('#bench');
const scene = makeScene(bench);
const drop = $('#drop');
const busy = $('#busy');
const bar = /** @type {HTMLProgressElement} */ ($('#bar'));
const barText = $('#bar-text');
const busyName = $('#busy-name');
const status = $('#status');
const message = $('#file-message');
const result = $('#result');
const pool = $('.pool');

/** Says something to screen readers (and keeps it visible where it matters). */
function announce(/** @type {string} */ text) {
  status.textContent = '';
  // A new text node after a beat, so the same sentence twice is read twice.
  setTimeout(() => (status.textContent = text), 50);
}

function say(/** @type {string} */ text) {
  message.textContent = text;
  message.hidden = !text;
}

function stopWorker() {
  state.worker?.terminate();
  state.worker = null;
  busy.hidden = true;
  drop.removeAttribute('aria-busy');
}

/** No answer: the shut chest again, and the fish says whether something went wrong. */
function backToStart(/** @type {string} */ mood) {
  stopWorker();
  scene.idle();
  scene.mood(mood);
}

function check(/** @type {File} */ file) {
  stopWorker();
  say('');
  state.report = null;
  updateExplain();
  state.name = file.name;
  result.hidden = true;
  result.replaceChildren();
  let worker;
  try {
    worker = new Worker('/check/worker.js');
  } catch {
    backToStart('doubt');
    say(T.part1.noWorker[lang()]);
    return;
  }
  state.worker = worker;
  scene.read(file);
  busy.hidden = false;
  drop.setAttribute('aria-busy', 'true');
  bar.value = 0;
  barText.textContent = percent(0, lang());
  busyName.textContent = T.part1.reading[lang()](visibleName(file.name));
  announce(T.part1.reading[lang()](visibleName(file.name)));
  const progress = (/** @type {number} */ share) => {
    bar.value = Math.round(share * 100);
    barText.textContent = percent(share, lang());
    scene.progress(share);
  };
  worker.addEventListener('message', async (event) => {
    if (worker !== state.worker) return;
    const msg = event.data;
    if (msg.type === 'progress') progress(msg.total ? msg.done / msg.total : 1);
    else if (msg.type === 'result') {
      progress(1);
      // The light finishes crossing the file (under a second, and not at all with reduced motion), then opens.
      await scene.crossed();
      if (worker !== state.worker) return;
      stopWorker();
      state.report = msg.report;
      renderReport(true);
      updateExplain();
      announce(T.part1.done[lang()](visibleName(file.name)));
    } else {
      backToStart('doubt');
      say(T.part1.unreadable[lang()]);
    }
  });
  worker.addEventListener('error', (event) => {
    event.preventDefault();
    if (worker !== state.worker) return;
    backToStart('doubt');
    say(T.part1.noWorker[lang()]);
  });
  worker.postMessage({ file });
}

input.addEventListener('change', () => {
  const files = input.files;
  if (!files || !files.length) return;
  check(files[0]);
  if (files.length > 1) say(T.part1.oneAtATime[lang()]);
  bringIntoView(bench); // the light over the file is under the button on a phone
  input.value = '';
});

$('#stop').addEventListener('click', () => {
  backToStart('curious');
  say(T.part1.stopped[lang()]);
  announce(T.part1.stopped[lang()]);
  input.focus();
});

// A file dropped anywhere on the page is checked, never opened by the browser.
let depth = 0;
const hasFiles = (/** @type {DragEvent} */ e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
window.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  depth++;
  drop.classList.add('drag');
  scene.drag({ x: e.clientX, y: e.clientY });
});
window.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  scene.drag({ x: e.clientX, y: e.clientY });
});
window.addEventListener('dragleave', (e) => {
  if (!hasFiles(e)) return;
  depth = Math.max(0, depth - 1);
  if (depth) return;
  drop.classList.remove('drag');
  scene.drag(null);
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  depth = 0;
  drop.classList.remove('drag');
  scene.drag(null);
  const files = e.dataTransfer?.files;
  if (!files || !files.length) return;
  check(files[0]);
  if (files.length > 1) say(T.part1.oneAtATime[lang()]);
  bringIntoView(bench);
});

/** Scrolls so that the box starts at the top of the screen, unless all of it can be seen already. */
function bringIntoView(/** @type {HTMLElement} */ box, gap = 14) {
  const r = box.getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight) scrollTo({ top: scrollY + r.top - gap, behavior: calm() ? 'auto' : 'smooth' });
}

// --- part 1: the report ------------------------------------------------------------------------------------------------

const VT = (/** @type {string} */ sha) => `https://www.virustotal.com/gui/file/${sha}`;
// MalwareBazaar's page for one file, by its SHA-256 (the address its own listings link to).
const MB = (/** @type {string} */ sha) => `https://bazaar.abuse.ch/sample/${sha}/`;

function dl(/** @type {[string, any][]} */ rows) {
  return h('dl', { class: 'facts' }, rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))));
}

function section(/** @type {string} */ id, /** @type {string} */ title, /** @type {any[]} */ ...body) {
  return h('section', { class: 'block', 'aria-labelledby': `${id}-h` }, h('h3', { id: `${id}-h` }, title), ...body);
}

/** The entries of an archive as a table; the first 50, and a button for the rest of those kept. */
function entriesTable(/** @type {any} */ a, /** @type {'en' | 'es'} */ l) {
  const R = T.report;
  const rows = (/** @type {any[]} */ list) =>
    list.map((e) => {
      const marks = e.signs.length ? ` · ${e.signs.map((/** @type {string} */ s) => ({ 'double-ext': l === 'es' ? 'dos extensiones' : 'two extensions', rtlo: l === 'es' ? 'nombre girado' : 'reversed name', 'hidden-chars': l === 'es' ? 'caracteres ocultos' : 'hidden characters', spaces: l === 'es' ? 'espacios' : 'spaces', outside: l === 'es' ? 'sale de su carpeta' : 'leaves its folder', inflated: l === 'es' ? 'inflado' : 'inflated' })[s] ?? s).join(', ')}` : '';
      return h(
        'tr',
        { class: ['program', 'script', 'shortcut', 'installer'].includes(e.family) ? 'runs' : '' },
        h('td', { class: 'name' }, h('bdi', {}, visibleName(e.name))),
        h('td', { class: 'num' }, e.size === null || e.size === undefined ? R.unknownSize[l] : size(e.size, l)),
        h('td', {}, e.encrypted ? R.locked[l] : R.open[l]),
        h('td', {}, `${T.families[e.family]?.[l] ?? T.families.other[l]}${marks}`),
      );
    });
  const first = a.entries.slice(0, 50);
  const body = h('tbody', {}, rows(first));
  const table = h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, R.colName[l]), h('th', { scope: 'col', class: 'num' }, R.colSize[l]), h('th', { scope: 'col' }, R.colLocked[l]), h('th', { scope: 'col' }, R.colWhat[l]))), body));
  const out = [table];
  const unlisted = a.counts.files - a.entries.length;
  if (a.entries.length > 50) {
    const more = h('button', { type: 'button', class: 'quiet' }, R.showAll[l](a.entries.length));
    more.addEventListener('click', () => {
      body.append(...rows(a.entries.slice(50)));
      more.remove();
    });
    out.push(h('p', {}, more));
  }
  if (unlisted > 0) out.push(h('p', { class: 'small' }, R.more[l](unlisted)));
  return out;
}

/** The headline in two sizes: what the file is, then the rest. The words, joined, are the headline's own. */
function headline(/** @type {string} */ text) {
  const m = /^(.+?[.!?])(\s)(.+)$/s.exec(text);
  return m ? [h('span', { class: 'first' }, m[1]), m[2], h('span', {}, m[3])] : [h('span', { class: 'first' }, text)];
}

/** A text with a file name in it: a name too long for a line breaks after its dots, dashes and underscores. */
function breakable(/** @type {string} */ text) {
  return text.split(/(\S{21,})/).map((word, i) => (i % 2 ? word.split(/([^_.-]*[_.-]+)/).filter(Boolean).flatMap((part) => [part, h('wbr')]) : word));
}

/** The fish's face for an answer. Never happy: no warning sign does not mean the file is safe. */
const MOOD = { danger: 'alarmed', warn: 'doubt', unknown: 'doubt', ok: 'curious' };

function renderReport(/** @type {boolean} */ focus) {
  const r = state.report;
  const l = lang();
  const R = T.report;
  const sum = summarize(r);

  // In the light: what it is, what to do, and the warning signs.
  const answer = h(
    'div',
    { class: 'say' },
    h('div', { class: 'say-top' }, h('span', { class: 'perch', 'aria-hidden': 'true' }), h('div', {}, h('h2', { id: 'result-h', tabindex: '-1' }, R.title[l]), h('p', { class: 'result-file' }, breakable(R.file[l](`${visibleName(r.file.base || r.name || '?')} · ${size(r.size, l)}`))))),
    h(
      'div',
      { class: `verdict verdict-${sum.level}` },
      h('p', { class: 'verdict-text' }, headline(sum.headline[l])),
      sum.level === 'danger' || sum.level === 'warn' ? h('a', { class: 'btn verdict-link', href: '#part2' }, R.goPart2[l]) : null,
    ),
    sum.signs.length ? null : h('p', { class: 'nosafe' }, R.noSafe[l]),
  );
  const why = section(
    'signs',
    sum.signs.length ? R.signs[l](sum.signs.length) : R.noSigns[l],
    sum.signs.length ? h('ul', { class: 'signs' }, sum.signs.map((s) => h('li', { class: `sign sign-${s.level}` }, h('b', {}, breakable(s.title[l])), h('span', {}, s.text[l])))) : null,
  );
  why.className = 'why';

  // Below it, the details, what matters most first.
  const parts = [];
  const hash = [];

  // Fingerprint.
  if (r.sha256) {
    const copy = h('button', { type: 'button', class: 'quiet' }, R.copy[l]);
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(r.sha256);
        copy.textContent = R.copied[l];
        setTimeout(() => (copy.textContent = R.copy[lang()]), 1800);
      } catch {
        const sel = getSelection();
        const range = document.createRange();
        range.selectNodeContents(/** @type {Node} */ (document.querySelector('#hash')));
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    });
    const link = (/** @type {string} */ href, /** @type {string} */ text, /** @type {string} */ label) =>
      h('a', { class: 'btn', href, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer', 'aria-label': label }, text);
    hash.push(
      section(
        'hash',
        R.hashTitle[l],
        h('p', { class: 'small' }, R.hashWhat[l]),
        h('p', { class: 'hash-row' }, h('code', { id: 'hash', class: 'hash' }, r.sha256), copy),
        h('p', {}, R.lookup[l]),
        h('p', { class: 'lookups' }, link(VT(r.sha256), 'VirusTotal', R.lookupVt[l]), link(MB(r.sha256), 'MalwareBazaar', R.lookupMb[l])),
        h('p', { class: 'small' }, R.lookupNote[l]),
      ),
    );
  } else if (r.tooBig) {
    hash.push(section('hash', R.hashTitle[l], h('p', {}, R.tooBig[l](size(r.maxBytes, l)))));
  }

  // Indicator words, by what they are about: one plain line per group, the words found under it.
  if (r.indicators.length) {
    parts.push(
      section(
        'indicators',
        R.indicatorsTitle[l],
        h(
          'ul',
          { class: 'indicators' },
          groupsOf(r.indicators).map((g) =>
            h(
              'li',
              {},
              h('b', {}, T.indicatorGroups[g.id][l]),
              h('span', {}, R.indicatorGroupsNote[l], ' ', g.items.flatMap((i, k) => [k ? ', ' : '', h('code', {}, i.word), ` (${R.found[l](i.count)})`])),
            ),
          ),
        ),
        h('p', { class: 'small' }, R.indicatorsNote[l]),
      ),
    );
  }

  // What it is.
  const rtlo = r.file.signs.find((/** @type {any} */ s) => s.id === 'rtlo');
  const type = [];
  type.push(
    section(
      'type',
      R.typeTitle[l],
      dl([
        [R.typeLabel[l], typeLabel(r, l)],
        [R.nameLabel[l], h('bdi', {}, visibleName(r.file.base || r.name || '?'))],
        [R.nameShownLabel[l], rtlo ? h('bdi', {}, shownName(r.file.base)) : null],
        [R.extLabel[l], r.file.ext ? `.${r.file.ext}` : R.noExt[l]],
        [R.sizeLabel[l], `${size(r.size, l)}${r.size >= 1024 ? ` (${count(r.size, l)} bytes)` : ''}`],
      ]),
    ),
  );

  // An archive's list. For an archive it comes before the rest: what is inside is the question.
  const a = r.archive;
  if (r.kind !== 'archive') parts.push(...type);
  if (a) {
    const body = [];
    if (r.sfx && r.pe?.overlay?.kind) body.push(h('p', {}, R.sfxNote[l](T.sfxKinds[r.pe.overlay.kind][l])));
    if (a.namesHidden) body.push(h('p', {}, R.archiveHidden[l]));
    else if (a.problem === 'list-packed') body.push(h('p', {}, R.archivePacked[l]));
    else {
      if (a.counts.files === 0 && a.ok) body.push(h('p', {}, R.archiveNone[l]));
      else body.push(h('p', {}, R.archiveCounts[l](a.counts.files, a.counts.encrypted)));
      if (a.entries.length) body.push(...entriesTable(a, l));
      if (a.problem && a.problem !== 'too-many') body.push(h('p', { class: 'small' }, R.archiveCut[l]));
    }
    parts.push(section('archive', R.archiveTitle[l], ...body));
  }

  // Archives inside the archive, each from its own list of files.
  const inside = flatten(r.nested ?? []);
  if (inside.length) {
    const body = [h('p', {}, R.nestedIntro[l])];
    for (const n of inside) {
      const fmt = T.formats[n.format] ?? '';
      const head = n.via === 'listed' && n.counts ? `${R.nestedFiles[l](fmt, n.counts.files)} · ${n.locked ? R.nestedLocked[l] : R.nestedOpen[l]}` : R.nestedVia[n.via]?.[l] ?? '';
      body.push(h('h4', { class: 'nested-name' }, h('bdi', {}, visibleName(n.path))), h('p', { class: n.locked ? 'nested-locked' : '' }, head));
      if (n.via === 'listed' && n.entries.length) body.push(...entriesTable({ entries: n.entries, counts: { files: n.counts?.files ?? n.entries.length } }, l));
    }
    parts.push(section('nested', R.nestedTitle[l], ...body));
  }

  if (r.kind === 'archive') parts.push(...type);

  // A program's build.
  const pe = r.pe;
  if (pe && pe.ok) {
    const kind = pe.dll ? R.dll[l] : pe.subsystem === 'gui' ? R.gui[l] : pe.subsystem === 'console' ? R.console[l] : pe.subsystem === 'native' ? R.driver[l] : R.otherSub[l];
    const sig = pe.signature ? (pe.signature.looksValid ? R.signedBlock[l] : R.signedBroken[l]) : R.unsigned[l];
    const overlay = pe.overlay
      ? R.overlay[l](size(pe.overlay.size, l), percent(pe.overlay.size / Math.max(1, r.size), l)) + (pe.signature?.inOverlay && pe.signature.size >= pe.overlay.size * 0.9 ? R.overlaySig[l] : '')
      : R.overlayNone[l];
    const rows = pe.sections.map((/** @type {any} */ s) => {
      const note = s.rawSize === 0 ? R.empty[l] : s.entropy !== null && s.entropy >= RULES.highEntropy ? R.high[l] : s.exec ? R.code[l] : '';
      return h(
        'tr',
        { class: s.entropy !== null && s.entropy >= RULES.highEntropy ? 'runs' : '' },
        h('td', { class: 'name' }, h('code', {}, s.name || '?')),
        h('td', { class: 'num' }, size(s.rawSize, l)),
        h('td', { class: 'num' }, s.entropy === null ? R.notMeasured[l] : decimal(s.entropy, l)),
        h('td', {}, note),
      );
    });
    const builds = r.builds ?? [];
    parts.push(
      section(
        'program',
        R.programTitle[l],
        dl([
          [R.builtFor[l], R.bits[l](pe.bits, pe.machine)],
          [R.madeWith[l], builds.length ? builds.map((b) => T.builds[b.id].label[l](b.detail ?? '')).join(' · ') : pe.dotnet ? R.dotnet[l] : R.native[l]],
          [R.kindLabel[l], kind],
          [R.signatureLabel[l], sig],
          [R.overlayLabel[l], overlay],
        ]),
        rows.length
          ? h(
              'div',
              { class: 'table-wrap' },
              h('table', {}, h('caption', {}, R.sections[l]), h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, R.colSection[l]), h('th', { scope: 'col', class: 'num' }, R.colSize[l]), h('th', { scope: 'col', class: 'num' }, R.colEntropy[l]), h('th', { scope: 'col' }, R.colNote[l]))), h('tbody', {}, rows)),
            )
          : null,
        builds.length ? h('ul', { class: 'builds' }, builds.map((b) => h('li', {}, T.builds[b.id].line[l]))) : null,
        builds.length ? h('p', { class: 'small' }, R.buildNote[l]) : null,
        pe.declaredSections > pe.sections.length && pe.declaredSections > 96 ? h('p', { class: 'small' }, R.sectionsMore[l](pe.declaredSections)) : null,
        h('p', { class: 'small' }, R.entropyNote[l]),
      ),
    );
  } else if (pe && !pe.ok) {
    parts.push(section('program', R.programTitle[l], h('p', {}, R.badPe[l])));
  }

  // A shortcut's command.
  const lnk = r.lnk;
  if (lnk && lnk.ok) {
    const show = lnk.show === 'minimized' ? R.minimized[l] : lnk.show === 'maximized' ? R.maximized[l] : R.normalWindow[l];
    parts.push(
      section(
        'shortcut',
        R.shortcutTitle[l],
        dl([
          [R.starts[l], h('code', {}, shownCommand(lnk.target || R.nothing[l]))],
          [R.with[l], lnk.args ? h('code', {}, shownCommand(lnk.args)) : R.nothing[l]],
          [R.icon[l], lnk.icon ? h('code', {}, shownCommand(lnk.icon)) : null],
          [R.window[l], show],
        ]),
      ),
    );
  }

  // A script's first lines.
  if (r.preview) parts.push(section('preview', R.previewTitle[l], h('pre', { class: 'preview' }, h('code', {}, r.preview)), h('p', { class: 'small' }, R.previewNote[l])));

  // Filler.
  const pad = r.padding;
  if (pad && pad.share >= 0.1 && pad.repeatedBytes >= 1024 * 1024) {
    parts.push(
      section(
        'filler',
        R.paddingTitle[l],
        h('p', {}, R.padding[l](size(pad.repeatedBytes, l), size(r.size, l), percent(pad.share, l))),
        pad.zeroBytes >= pad.repeatedBytes * 0.9 ? h('p', { class: 'small' }, R.paddingZeros[l]) : null,
        pad.inOverlay >= pad.repeatedBytes * 0.5 ? h('p', { class: 'small' }, R.paddingAfter[l]) : null,
      ),
    );
  }

  parts.push(...hash);

  // Notes.
  if (sum.notes.length) parts.push(section('notes', R.notes[l], h('ul', { class: 'signs' }, sum.notes.map((s) => h('li', { class: 'sign sign-info' }, h('b', {}, s.title[l]), h('span', {}, s.text[l]))))));
  if (r.problems.length) parts.push(h('p', { class: 'small' }, R.problems[l]));

  const again = h('button', { type: 'button', class: 'btn again' }, R.another[l]);
  again.addEventListener('click', () => {
    input.click();
  });
  parts.push(again);

  result.replaceChildren(answer, why, h('div', { class: 'more' }, parts));
  result.hidden = false;
  // The parts of a new answer come up in the light, once; a change of language only changes the words.
  bench.classList.toggle('fresh', focus);
  scene.open(picture(r, l, pool.clientWidth < 380 ? 4 : 6));
  scene.mood(MOOD[sum.level]);
  if (focus) {
    /** @type {HTMLElement} */ (result.querySelector('#result-h')).focus({ preventScroll: true });
    bringIntoView(bench);
  }
}

// --- part 2: the four questions ------------------------------------------------------------------------------------------
// On a computer the four are side by side, steps that go up to lighter water; on a phone one at a time, with Back and
// Next (check.css shows the one in data-step). The fish waits on the question to answer next.

const form = /** @type {HTMLFormElement} */ ($('#quiz'));
const planBox = $('#plan');
const quizError = $('#quiz-error');
const guide = $('.guide');
const questions = /** @type {HTMLElement[]} */ ([...form.querySelectorAll('fieldset')]);
const dots = [...$('.track').children];
const phone = matchMedia('(max-width: 699px)');
let step = 1;

function answers() {
  const value = (/** @type {string} */ name) => /** @type {HTMLInputElement | null} */ (form.querySelector(`input[name="${name}"]:checked`))?.value ?? '';
  return {
    ran: value('ran'),
    where: value('where'),
    accounts: [...form.querySelectorAll('input[name="accounts"]:checked')].map((i) => /** @type {HTMLInputElement} */ (i).value),
    when: value('when'),
  };
}

/** The question to answer next. The third may stay empty, so it is behind once the fourth is answered. */
function open() {
  const a = answers();
  return !a.ran ? 1 : !a.where ? 2 : !a.accounts.length && !a.when ? 3 : 4;
}

function placeGuide() {
  const w = guide.offsetWidth;
  if (!w) return;
  let x, y;
  if (phone.matches) {
    const f = form.getBoundingClientRect(), d = dots[step - 1].getBoundingClientRect();
    x = d.left - f.left + d.width / 2 - w / 2;
    y = d.top - f.top - guide.offsetHeight - 4;
  } else {
    const q = questions[open() - 1];
    x = q.offsetLeft + q.offsetWidth - w - 24;
    y = q.offsetTop - guide.offsetHeight + 7;
  }
  // The first time it is simply there; after that it swims.
  const first = !guide.classList.contains('set');
  if (first) guide.style.transition = 'none';
  guide.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  if (first) {
    guide.classList.add('set');
    guide.getBoundingClientRect();
    guide.style.transition = '';
  }
}
new ResizeObserver(placeGuide).observe(form);
const guideMood = (/** @type {string} */ m) => guide.querySelector('.fish')?.setAttribute('data-mood', m);

function clearMissing() {
  quizError.hidden = true;
  quizError.textContent = '';
  for (const q of questions) {
    q.classList.remove('missing');
    const ids = (q.getAttribute('aria-describedby') ?? '').split(' ').filter((x) => x && x !== 'quiz-error');
    if (ids.length) q.setAttribute('aria-describedby', ids.join(' '));
    else q.removeAttribute('aria-describedby');
  }
  guideMood('curious');
}

/** The unanswered question is marked, and points at the message, so it is read when the focus lands in it. */
function showMissing(/** @type {number} */ n) {
  quizError.textContent = T.part2.missing[lang()](n);
  quizError.hidden = false;
  const q = questions[n - 1];
  q.classList.add('missing');
  q.setAttribute('aria-describedby', [q.getAttribute('aria-describedby'), 'quiz-error'].filter(Boolean).join(' '));
  /** @type {HTMLInputElement} */ (q.querySelector('input')).focus();
  guideMood('doubt');
}

/** On a phone: shows question n and moves the focus to it, so a screen reader reads it. */
function goTo(/** @type {number} */ n) {
  step = n;
  form.dataset.step = String(n);
  clearMissing();
  placeGuide();
  questions[n - 1].focus({ preventScroll: true });
  bringIntoView(form);
}

$('#quiz-next').addEventListener('click', () => {
  clearMissing();
  if (missing(answers()) === step) showMissing(step);
  else goTo(Math.min(4, step + 1));
});
$('#quiz-back').addEventListener('click', () => goTo(Math.max(1, step - 1)));
form.addEventListener('change', () => {
  clearMissing();
  placeGuide();
});
form.addEventListener('reset', () => {
  setTimeout(() => {
    step = 1;
    form.dataset.step = '1';
    clearMissing();
    placeGuide();
  });
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  clearMissing();
  const a = answers();
  const n = missing(a);
  // Enter in the middle of the questions, on a phone: the next one, not the steps.
  if (phone.matches && step < 4 && n !== step) return goTo(step + 1);
  if (n) {
    if (phone.matches && n !== step) goTo(n);
    showMissing(n);
    return;
  }
  state.answers = a;
  renderPlan(true);
  updateExplain();
});

function renderPlan(/** @type {boolean} */ focus) {
  const l = lang();
  const a = state.answers;
  const p = plan(a);
  const date = new Intl.DateTimeFormat(l === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'long' }).format(new Date());
  const printBtn = h('button', { type: 'button', class: 'btn dark' }, T.part2.print[l]);
  printBtn.addEventListener('click', () => print());
  const edit = h('button', { type: 'button', class: 'link' }, T.part2.edit[l]);
  edit.addEventListener('click', () => {
    if (phone.matches) goTo(1);
    else /** @type {HTMLElement} */ (form.querySelector('input')).focus();
  });
  // The fish of the questions comes along: glad if nothing ran, calm and friendly if there is work to do.
  const mate = h('div', { class: 'mate left', 'aria-hidden': 'true' }, guide.querySelector('.fish')?.cloneNode(true));
  mate.firstElementChild?.setAttribute('data-mood', p.ran ? 'curious' : 'happy');
  const brand = h('p', { class: 'plan-brand' }, document.querySelector('.brand .hook')?.cloneNode(true), 'Baitline');
  planBox.replaceChildren(
    h(
      'div',
      { class: 'wrap plan-in' },
      h(
        'div',
        { class: 'paper' },
        h('div', { class: 'plan-head' }, brand, h('p', {}, `${T.part2.planSheet[l]} · ${date}`)),
        h('h2', { id: 'plan-h', tabindex: '-1' }, T.part2.planTitle[l]),
        h('p', { class: 'plan-answers' }, answersLine(a, l)),
        ...p.intro.map((t) => h('p', { class: 'plan-intro' }, t[l])),
        h(
          'ol',
          { class: 'plan-steps' },
          p.steps.map((s) => h('li', { 'data-step': s.id }, h('h3', {}, s.h[l]), h('p', {}, s.p[l]), s.items ? h('ul', {}, s.items.map((i) => h('li', {}, i[l]))) : null)),
        ),
        ...p.footer.map((t) => h('p', { class: 'plan-foot' }, t[l])),
      ),
      h('div', { class: 'plan-side' }, mate, h('div', { class: 'plan-actions' }, printBtn, edit)),
    ),
  );
  planBox.hidden = false;
  planBox.classList.toggle('fresh', focus);
  document.body.classList.add('has-plan');
  if (focus) {
    /** @type {HTMLElement} */ (planBox.querySelector('#plan-h')).focus({ preventScroll: true });
    bringIntoView(planBox, 0);
  }
}
