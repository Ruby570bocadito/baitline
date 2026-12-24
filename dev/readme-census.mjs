// The census numbers of the README, rewritten from data/public/claims.json, so the README always says what the last
// census said. The census job on GitHub runs it after every census (with Node alone: no dependencies), and
// test/readme-census.test.ts fails whenever the README or the picture disagrees with claims.json.
//
//   node dev/readme-census.mjs            rewrite the marked parts of README.md and docs/img/template.svg
//   node dev/readme-census.mjs --check    only say whether they are up to date (exit code 1 if not)
//
// It rewrites only what sits between its markers, `<!-- census:NAME -->` and `<!-- /census:NAME -->`:
//   headline  the three numbers at the top, and one line of the downloads family once it has run
//   run       the sentence that says which run (or runs) the numbers come from
//   section   "What the census found": the picture and, folded, the table and the finding about sentences written for AI readers,
//             then a short table of the other fake downloads by kind, once that family has run
// Every number quoted keeps the scope claims.json gives it ("views, not people", "Baitline's own verdict"). The numbers
// of the two families of searches (census/families.ts) are never added up: each line and table names its searches.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadFonts, templateSvg } from './template-svg.mjs';

const README = fileURLToPath(new URL('../README.md', import.meta.url));
const SVG = fileURLToPath(new URL('../docs/img/template.svg', import.meta.url));
const CLAIMS = fileURLToPath(new URL('../data/public/claims.json', import.meta.url));

const val = (x) => (x && typeof x === 'object' && 'value' in x ? x.value : x);
const n = (v) => Number(v).toLocaleString('en-US');
const pct1 = (v) => `${(v * 100).toFixed(1)}%`;
const pct0 = (v) => `${Math.round(v * 100)}%`;
const lf = (s) => s.replace(/\r\n/g, '\n');

/** "21 Dec 2026, 09:28 UTC" for an ISO date. */
function when(iso) {
  const d = new Date(iso);
  const day = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return `${day}, ${d.toISOString().slice(11, 16)} UTC`;
}

/** "2026-12-20T1147" or "2026-12-20T1147.json" → an ISO date. */
function runDate(run) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})/.exec(String(run ?? ''));
  return m ? `${m[1]}T${m[2]}:${m[3]}:00Z` : null;
}

/** A Markdown list item wrapped at `width`, its next lines indented under the text. */
function item(text, width = 118) {
  const lines = ['-'];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last.length + 1 + word.length > width && last.trim() !== '-') lines.push(` ${word}`);
    else lines[lines.length - 1] = `${last} ${word}`;
  }
  return lines.map((l, i) => (i === 0 ? l : ` ${l}`)).join('\n');
}

/** A paragraph wrapped at `width`. */
function para(text, width = 118) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last && last.length + 1 + word.length > width) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines.join('\n');
}

/** How few videos hold the views, in words: the total alone would read as if every lure had many. */
const concentrated = (half) => (half === 1 ? 'at least half of them on a single video' : `half of them on just ${n(half)} videos`);

/** What a correction says of the flagged videos (analysis/corrections.ts), in the README's words. */
const byMistake = (fix) =>
  typeof fix.readAgain === 'number'
    ? `Of the ${n(fix.readAgain)} that could be read again, ${n(fix.wrong)} were honest videos, flagged by mistake`
    : `At least ${n(fix.wrong)} of them ${fix.wrong === 1 ? 'is an honest video' : 'are honest videos'}, flagged by mistake`;

/** The part of docs/DATA.md that tells a correction, by the day it was found. */
const TOLD_IN = { '2026-12-23': 'changes-of-23-dec-2026-signal-set-v31-and-a-correction', '2026-12-24': 'changes-of-24-dec-2026-signal-set-v32' };
const correctionPara = (fix) =>
  para(
    `**A correction.** ${byMistake(fix)}${fix.takesBack.includes('viewsOnLures') ? ', and they held most of the views: that is why the views of this run are not given' : ''}. The rules that made the mistake are fixed ([how](docs/DATA.md${TOLD_IN[fix.foundOn] ? `#${TOLD_IN[fix.foundOn]}` : ''})).`,
  );

/** The template finding in words: "copied by 6 channels (2 of them hold 87% of its views)". */
function copiedBy(t) {
  const two = t.topTwoChannels?.share;
  return `copied by ${t.channels} channels${typeof two === 'number' && t.channels > 2 ? ` (2 of them hold ${pct0(two)} of its views)` : ''}`;
}

/** The other fake downloads by kind, in a short table: the numbers of claims.json's `downloads`, from its own run. */
function downloadsSection(d) {
  const at = when(d.date);
  const control = d.controlFlagged;
  const counts = d.topics?.counts ?? [];
  const row = (t) => {
    if (t.videos === null) return `| ${t.name ?? t.topic} | fewer than 5 | | |`;
    const views = t.viewsOnLures === null ? 'not given: fewer than 5 lures' : t.lures === 0 ? '0' : `about ${n(t.viewsOnLures)}`;
    return `| ${t.name ?? t.topic} | ${n(t.videos)} | ${n(t.lures)} | ${views} |`;
  };
  return [
    '### Other fake downloads',
    para(
      `In turns with the free cheats, the census searches for the other fake downloads that target young people, by the kinds security firms have documented. Same rules, other searches: the blind evaluation below did not measure them, so these are Baitline's own flags${typeof d.correction?.readAgain === 'number' ? '' : ', and nobody has checked yet how many are right'}.`,
    ),
    [
      `| Census run of ${at}, scored with signal set ${d.signalSet} | Videos checked | Flagged as lures | Views on those lures (views, not people) |`,
      '|---|---|---|---|',
      `| All ${d.searches} searches, in English and Spanish, published in the last ${d.windowDays} days | ${n(val(d.videosSeen))} | **${n(val(d.lures))}**, from ${n(val(d.lureChannels))} channels | ${typeof val(d.viewsOnLures) === 'number' ? `**${n(val(d.viewsOnLures))}**${typeof val(d.luresHoldingHalfOfViews) === 'number' ? `, ${concentrated(val(d.luresHoldingHalfOfViews))}` : ''}` : 'not given: see below'} |`,
      ...counts.map(row),
    ].join('\n'),
    ...(d.correction ? [correctionPara(d.correction)] : []),
    para(
      `${counts.length ? 'A video that searches of two kinds found counts in both rows, so the kinds do not add up. ' : ''}${
        control && typeof control.of === 'number' ? `Of the ${n(control.of)} videos only the control searches found (honest tutorials, reviews and official features on the same subjects), Baitline flagged ${n(control.value)}; none was labelled.` : ''
      }`.trim(),
    ),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** The text of each marked part of the README, from claims.json. */
export function censusText(claims) {
  const c = claims.census;
  const d = claims.downloads ?? null;
  const at = when(c.date);
  const lures = val(c.lures);
  const views = val(c.viewsOnLures);
  const t = c.mostViewedTemplateShareOfViews;
  const hasTemplate = t && typeof t.value === 'number' && t.channels >= 2;

  const headline = [
    item(
      `**${n(lures)} of ${n(val(c.videosSeen))}** free-cheat videos were flagged as lures in the census of ${at} (Baitline's own verdict, signal set ${c.signalSet}). The census runs twice a day${d ? ', for free cheats and for other fake downloads in turns,' : ''} and rewrites these lines.`,
    ),
    ...(typeof views === 'number' ? [item(`**${n(views)} views** on those ${n(lures)} lures: views, not people.`)] : []),
    ...(hasTemplate ? [item(`**${pct1(t.value)}** of those views are on videos that share one description, ${copiedBy(t)}.`)] : []),
    ...(d
      ? [
          item(
            `**${n(val(d.lures))} of ${n(val(d.videosSeen))}** videos from the searches for other fake downloads (cracked programs, GTA 6 for PC or phone, premium apps, AI apps, free Robux and Nitro, mods) were flagged as lures in the census of ${when(d.date)} (Baitline's own verdict, signal set ${d.signalSet}).${d.correction ? ` ${byMistake(d.correction)}.` : ''}`,
          ),
        ]
      : []),
  ].join('\n');

  const run = d
    ? `The free-cheat numbers on this page come from its run of ${at}, and those of the other fake downloads from its run of ${when(d.date)}.`
    : `The numbers on this page come from its latest run, of ${at}.`;

  const coord = c.coordination;
  const link = c.largestSharedLink;
  const sp = c.spanishSearches;
  const control = c.controlFlagged;
  const rows = [
    [`Videos checked (${c.searches} searches in English and Spanish, published in the last ${c.windowDays} days)`, n(val(c.videosSeen))],
    ['Flagged as lures by Baitline (2 or more signals)', `**${n(lures)}**, from ${n(val(c.lureChannels))} channels`],
    [
      'Views on those flagged lures (views, not people)',
      `**${n(views)}**, ${concentrated(val(c.luresHoldingHalfOfViews))}${typeof val(c.topChannelShareOfViews) === 'number' ? `; about ${pct0(val(c.topChannelShareOfViews))} on one channel` : ''}`,
    ],
    ...(hasTemplate ? [[`One description template, ${copiedBy(t)}`, `**${pct1(t.value)} of all the views on lures** (${n(t.videos)} videos)`]] : []),
    ...(coord?.channels
      ? [['Channels tied by a shared download link or description template', `**${n(val(coord.channels))} channels in ${n(val(coord.groups))} groups**; the largest has ${n(val(coord.largest?.channels))} channels`]]
      : []),
    ...(link?.channels ? [['Largest group of channels sharing one download link', `${n(val(link.channels))} channels, ${val(link.destinations) === 1 ? '1 download link' : `${n(val(link.destinations))} download links`}`]] : []),
    ...(sp?.searches ? [[`Lures found by the ${sp.searches} Spanish searches`, `${n(val(sp.flaggedFoundBySpanish))} of ${n(lures)}; ${n(val(sp.flaggedOnlyBySpanish))} of them by no English search`]] : []),
    ...(control && typeof control.of === 'number'
      ? [['Videos only the control searches found (legitimate tutorials) that Baitline flagged', `**${n(control.value)} of ${n(control.of)}** (most were never labelled, so this is not a false-alarm rate)`]]
      : []),
  ];

  const alt = hasTemplate
    ? `A shoal swims to one yellow description, which ${t.channels} anglerfish hold out as their bait: ${t.channels} channels, 1 description template, ${pct1(t.value)} of all the views on lures. Scope: census of ${at}; ${n(lures)} videos flagged as lures by Baitline (signal set ${c.signalSet}) out of ${n(val(c.videosSeen))} from ${c.searches} searches; views, not people.`
    : null;

  const ai = claims.talksToAi;
  const aiAt = ai ? runDate(ai.run) : null;
  const games = ai?.games ? Object.keys(ai.games) : [];
  const aiPara =
    ai && aiAt
      ? para(
          `In the run of ${when(aiAt)}, the exact sentence “${ai.sentence}” appeared in **${n(ai.videos)} videos from ${n(ai.channels)} channels** (${n(ai.topChannelVideos)} from one), ${n(ai.views)} views${games.length === 1 ? `, all for ${games[0]}` : ''}. ${ai.reading}`,
        )
      : null;

  const section = [
    '## What the census found',
    ...(alt ? [`![${alt}](docs/img/template.svg)`] : []),
    '<details>\n<summary><b>Every number of this run</b></summary>',
    para(
      'Coordination shows up in the words more than in the links: a template is the same description with only the links, numbers and passwords changed (a fingerprint of 5-word shingles, kept privately; only the clusters are published). The picture and this table are rewritten from `claims.json` by `dev/readme-census.mjs` after every census.',
    ),
    [`| Census run of ${at}, scored with signal set ${c.signalSet} | |`, '|---|---|', ...rows.map(([k, v]) => `| ${k} | ${v} |`)].join('\n'),
    ...(aiPara ? [aiPara] : []),
    '</details>',
    ...(d ? [downloadsSection(d)] : []),
  ].join('\n\n');

  return { headline, run, section };
}

/** README with each marked part replaced. Throws if a marker is missing or doubled. */
export function applyCensus(readme, parts) {
  let out = lf(readme);
  for (const [name, text] of Object.entries(parts)) {
    const open = `<!-- census:${name} -->`;
    const close = `<!-- /census:${name} -->`;
    const a = out.indexOf(open);
    const b = out.indexOf(close);
    if (a < 0 || b < a || out.indexOf(open, a + 1) >= 0) throw new Error(`README.md: the markers of "${name}" are missing or doubled`);
    // Inline parts (inside a sentence) stay inline; block parts get a blank line on each side.
    const inline = !out.slice(a + open.length, b).includes('\n');
    out = out.slice(0, a + open.length) + (inline ? text : `\n\n${text}\n\n`) + out.slice(b);
  }
  return out;
}

/** docs/img/template.svg for these claims, with the fonts inside. */
export function svgFor(claims) {
  return templateSvg(claims, { fonts: loadFonts() });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const claims = JSON.parse(readFileSync(CLAIMS, 'utf8'));
  const readme = readFileSync(README, 'utf8');
  const nextReadme = applyCensus(readme, censusText(claims));
  const nextSvg = svgFor(claims);
  const stale = [lf(readme) !== nextReadme && 'README.md', lf(readFileSync(SVG, 'utf8')) !== nextSvg && 'docs/img/template.svg'].filter(Boolean);
  if (process.argv.includes('--check')) {
    console.log(stale.length ? `stale: ${stale.join(', ')} (run node dev/readme-census.mjs)` : 'README.md and docs/img/template.svg follow claims.json');
    process.exitCode = stale.length ? 1 : 0;
  } else {
    writeFileSync(README, nextReadme);
    writeFileSync(SVG, nextSvg);
    console.log(stale.length ? `rewrote ${stale.join(' and ')} from the census of ${claims.census.date}` : 'already up to date');
  }
}
