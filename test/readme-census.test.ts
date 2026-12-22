// The README's census numbers and its template picture are written from data/public/claims.json by
// dev/readme-census.mjs (the census job runs it after every census). This fails as soon as they disagree, so the
// README can never quote one run while the data says another.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { TOPICS } from '../census/query-set.ts';
import { madeUpCensus } from './helpers/made-up-census.ts';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const mod: any = await import('../dev/readme-census.mjs');

test('the README says what the last census says', () => {
  const claims = JSON.parse(read('data/public/claims.json'));
  const readme = read('README.md');
  assert.equal(mod.applyCensus(readme, mod.censusText(claims)), readme, 'README.md is stale: run node dev/readme-census.mjs');
});

test('the template picture says what the last census says, with its fonts inside', () => {
  const claims = JSON.parse(read('data/public/claims.json'));
  const svg = read('docs/img/template.svg');
  assert.equal(svg, mod.svgFor(claims), 'docs/img/template.svg is stale: run node dev/readme-census.mjs');
  assert.match(svg, /@font-face \{ font-family: 'Google Sans Flex'; src: url\(data:font\/woff2;base64,/);
  assert.doesNotMatch(svg, /https?:\/\/(?!www\.w3\.org)/, 'the picture loads nothing from outside');
});

test('every part is rewritten between its own markers, and a missing marker is an error', () => {
  const parts = { headline: 'A', run: 'B', section: 'C' };
  const doc = 'x\n<!-- census:headline -->\nold\n<!-- /census:headline -->\ny <!-- census:run -->old<!-- /census:run --> z\n<!-- census:section -->\n<!-- /census:section -->\n';
  assert.equal(
    mod.applyCensus(doc, parts),
    'x\n<!-- census:headline -->\n\nA\n\n<!-- /census:headline -->\ny <!-- census:run -->B<!-- /census:run --> z\n<!-- census:section -->\n\nC\n\n<!-- /census:section -->\n',
  );
  assert.throws(() => mod.applyCensus('no markers', parts), /markers of "headline"/);
});

test('the numbers keep their scope and read well without a template finding', () => {
  const claims = JSON.parse(read('data/public/claims.json'));
  const { headline: wrapped, section } = mod.censusText(claims);
  const headline = wrapped.replace(/\s+/g, ' '); // the lines are wrapped for the README's source
  assert.match(headline, /views, not people/);
  assert.match(headline, /Baitline's own verdict, signal set v\d/);
  assert.doesNotMatch(headline + section, /NaN|undefined|null/);
  const none = structuredClone(claims);
  none.census.mostViewedTemplateShareOfViews = null;
  none.census.topChannelShareOfViews = null; // as many lures as channels
  const bare = mod.censusText(none);
  assert.doesNotMatch(bare.headline + bare.section, /NaN|undefined|template\.svg/);
});

// Once the downloads family has run, claims.json has its section. The numbers below are of a made-up census of both
// families (test/helpers/made-up-census.ts), built by analysis/claims.ts itself.
const made = await madeUpCensus();
after(() => rmSync(made.root, { recursive: true, force: true }));
const claims = JSON.parse(readFileSync(join(made.root, 'data', 'public', 'claims.json'), 'utf8'));

test('with a downloads run: one line in the headline, both dates, and a short table by kind, each with its own scope', () => {
  const { headline: wrapped, run, section } = mod.censusText(claims);
  const headline = wrapped.replace(/\s+/g, ' ');
  const d = claims.downloads;
  // The free-cheat lines stay the cheats run's own numbers, called what they are.
  assert.ok(headline.startsWith(`- **${claims.census.lures.value} of ${claims.census.videosSeen.value}** free-cheat videos were flagged`));
  assert.match(headline, /The census runs twice a day, for free cheats and for other fake downloads in turns, and rewrites these lines\./);
  assert.equal(wrapped.split('\n- ').length, mod.censusText({ ...claims, downloads: undefined }).headline.split('\n- ').length + 1, 'one line more');
  assert.ok(headline.includes(`**${d.lures.value} of ${d.videosSeen.value}** videos from the searches for other fake downloads (cracked programs, GTA 6 for PC or phone,`));
  assert.match(headline, /in the census of 23 Dec 2026, 21:28 UTC \(Baitline's own verdict, signal set v\d\.\d\)\.$/, 'its views are in the table, with how few videos hold them');
  assert.equal(run, 'The free-cheat numbers on this page come from its run of 23 Dec 2026, 09:28 UTC, and those of the other fake downloads from its run of 23 Dec 2026, 21:28 UTC.');
  // The table: one row for all the searches, one per kind; what is withheld says why.
  const table = section.slice(section.indexOf('### Other fake downloads'));
  assert.ok(table.includes(`| **207,507**, half of them on just ${d.luresHoldingHalfOfViews.value} videos |`));
  const one = structuredClone(claims);
  one.downloads.luresHoldingHalfOfViews.value = 1;
  assert.ok(mod.censusText(one).section.includes('| **207,507**, at least half of them on a single video |'));
  for (const name of Object.values(TOPICS)) assert.ok(table.includes(`| ${name} |`), name);
  assert.ok(table.includes('| GTA 6 for PC, phone or beta | 10 | 2 | not given: fewer than 5 lures |'));
  assert.ok(table.includes('| Free AI video and image apps | fewer than 5 | | |'));
  assert.ok(table.includes('| Cracked programs and activators | 15 | 9 | about 170,000 |'));
  assert.match(table, /did not measure them/);
  assert.match(table, /the kinds do not add up/);
  const rows = table.split('\n').filter((l: string) => l.startsWith('|'));
  assert.ok(rows.every((r: string) => r.split('|').length === rows[0].split('|').length), 'a table GitHub can draw');
  assert.doesNotMatch(headline + run + table, /NaN|undefined|null/);
});

test('without a downloads run the README says nothing about one, exactly as before', () => {
  const { downloads: _d, ...cheats } = claims;
  const text = mod.censusText(cheats);
  assert.deepEqual(text, mod.censusText({ ...cheats, downloads: null }));
  assert.doesNotMatch(text.headline + text.run + text.section, /fake download|in turns/);
  assert.equal(text.run, 'The numbers on this page come from its latest run, of 23 Dec 2026, 09:28 UTC.');
  // The section without it is the section with it, minus its end.
  assert.ok(mod.censusText(claims).section.startsWith(`${text.section}\n\n### Other fake downloads`));
});
