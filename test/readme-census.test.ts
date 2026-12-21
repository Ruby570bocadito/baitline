// The README's census numbers and its template picture are written from data/public/claims.json by
// dev/readme-census.mjs (the census job runs it after every census). This fails as soon as they disagree, so the
// README can never quote one run while the data says another.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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
  assert.match(svg, /@font-face \{ font-family: Archivo; src: url\(data:font\/woff2;base64,/);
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
  const bare = mod.censusText(none);
  assert.doesNotMatch(bare.headline + bare.section, /NaN|undefined|template\.svg/);
});
