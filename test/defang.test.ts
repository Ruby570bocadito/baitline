// Finding links in a description (src/defang.ts): written in full or without a scheme, which signal set v2.3 counts
// too. Nothing here is visited or resolved; every link is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractLinks, extractUrls, findLinks, hostOf } from '../src/defang.ts';

test('findLinks: links in full and without a scheme, in reading order, without trailing punctuation', () => {
  const text = 'Mirror (gofile.io/d/fixture-notreal), main: https://www.mediafire.com/file/fixture-notreal/x.zip. Chat: discord.gg/fixture-notreal!';
  const links = findLinks(text);
  assert.deepEqual(
    links.map(({ url, bare }) => ({ url, bare })),
    [
      { url: 'https://gofile.io/d/fixture-notreal', bare: true },
      { url: 'https://www.mediafire.com/file/fixture-notreal/x.zip', bare: false },
      { url: 'https://discord.gg/fixture-notreal', bare: true },
    ],
  );
  // start and end point at the link as written
  for (const l of links) assert.equal(text.slice(l.start, l.end), l.bare ? l.url.slice('https://'.length) : l.url);
});

test('findLinks: a final dot after the host and upper case are still links', () => {
  assert.deepEqual(extractLinks('Get it: MEGA.NZ./folder/fixture-notreal'), ['https://MEGA.NZ./folder/fixture-notreal']);
  assert.equal(hostOf(extractLinks('Get it: MEGA.NZ./folder/fixture-notreal')[0]), 'mega.nz');
});

test('findLinks: versions, file names, a host without a path, addresses and parts of longer links are not links', () => {
  for (const text of ['Node.js and React', 'mod v1.2/3', 'see docs/CODEBOOK.md', 'ft.Broke', 'mediafire.com', 'help@mediafire.com/x', 'https://example.com/mediafire.com/file/x']) {
    assert.deepEqual(
      findLinks(text).filter((l) => l.bare),
      [],
      text,
    );
  }
});

test('extractUrls keeps to links in full (the census destinations); extractLinks adds the ones without a scheme', () => {
  const text = 'A: https://cutt.ly/fixture-notreal B: gofile.io/d/fixture-notreal';
  assert.deepEqual(extractUrls(text), ['https://cutt.ly/fixture-notreal']);
  assert.deepEqual(extractLinks(text), ['https://cutt.ly/fixture-notreal', 'https://gofile.io/d/fixture-notreal']);
});

test('hostOf: lower case, without www. or a final dot; subdomains are kept', () => {
  assert.equal(hostOf('https://WWW.MediaFire.com./x'), 'mediafire.com');
  assert.equal(hostOf('https://download9999.mediafire.com/x'), 'download9999.mediafire.com');
  assert.equal(hostOf('not a url'), null);
});
