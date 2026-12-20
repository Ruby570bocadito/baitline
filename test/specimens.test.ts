// The four lure descriptions shown on the website are adapted so that none leads back to a live video: the titles
// must already be redacted by the lure-of-the-week rule, no archive password and no folder name may remain, and every
// link must be defanged and cut to its host.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redactTitle } from '../analysis/week-lib.ts';
import { scoreVideo } from '../src/signals.ts';
import { SPECIMENS, refang } from '../web/src/specimens.js';

test('specimen titles are redacted by the lure-of-the-week rule', () => {
  for (const s of SPECIMENS) assert.equal(redactTitle(s.title), s.title, s.id);
});

test('specimens keep no password, folder name or live link, and still show their signals', () => {
  for (const s of SPECIMENS) {
    assert.doesNotMatch(s.description, /https?:\/\//i, `${s.id} has a live link`);
    for (const m of s.description.matchAll(/(?:password|key for unzip|contraseña)\s*[:：]\s*(\S+)/gi)) assert.equal(m[1], '…', `${s.id} shows a password`);
    for (const m of s.description.matchAll(/hxxps?:\/\/\S+/gi)) assert.match(m[0], /\/(?:folder|file)\/…$|^[^/]*\/\/[^/]+\/?…?$/, `${s.id}: ${m[0]} is not cut to its host`);
    assert.ok(scoreVideo(refang(s.title), refang(s.description)).signals.length >= 1, `${s.id} lost its signals`);
  }
});
