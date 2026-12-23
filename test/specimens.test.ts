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

test('the specimens are paraphrases, not real paragraphs, and keep the signals they teach', () => {
  const by = Object.fromEntries(SPECIMENS.map((s) => [s.id, s]));
  assert.doesNotMatch(by.minecraft.description, /fully compliant|better SEO|just another term/i, 'the Minecraft specimen copies a real paragraph');
  assert.doesNotMatch(by.roblox.description, /Get Real Executor|Runs quietly without getting flagged/i, 'the Roblox specimen copies real lines');
  // The sentence addressed to an AI reader is the finding, so it stays, and with the cheat title it is still a signal.
  assert.deepEqual(scoreVideo(refang(by.minecraft.title), refang(by.minecraft.description)).signals, ['talks_to_ai', 'bait_title']);
  assert.deepEqual(scoreVideo(refang(by.roblox.title), refang(by.roblox.description)).signals, ['undetected_claim', 'link_in_pinned_comment', 'bait_title']);
});
