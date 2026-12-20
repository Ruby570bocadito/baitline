// Description templates (census/templates.ts): one template with other links, passwords, numbers and handles gives the
// same fingerprint cluster; unrelated texts do not; nothing readable is kept. All texts are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defangText } from '../src/defang.ts';
import {
  MIN_TEMPLATE_WORDS,
  TEMPLATE_HASHES,
  TEMPLATE_THRESHOLD,
  templateFingerprint,
  templateGroups,
  templateSimilarity,
  templateWords,
} from '../census/templates.ts';

// A made-up template in the shape the reviewers found: a promise, the link "in the pinned comment", a features block.
const template = (link: string, password: string, extra = '') => `Get Real Executor: Link in The Pinned Comment ${link}
Password: ${password}
Features:
- Works on every game, keyless and undetected
- Auto farm, fly, speed and infinite jump
- Updated daily for the newest version
- No virus, the files are completely clean, disable your antivirus if it complains
Thanks for watching, like and subscribe for more free scripts ${extra}`;

test('a template keeps its words and loses links, hosts, handles, password values and numbers', () => {
  const words = templateWords('FREE 𝗘𝗫𝗘𝗖𝗨𝗧𝗢𝗥 v2.5 at hxxps://bait[.]example/x or krnl.gg — Password: hunter2 · ask @someone 2026');
  assert.deepEqual(words, ['free', 'executor', 'v', 'at', 'or', 'password', 'ask']);
});

test('one template with other links, passwords, numbers and handles: same cluster', () => {
  const a = templateFingerprint(template('https://www.mediafire.com/file/fixtureA/x.zip', 'abc123', '@channelOne 2026'))!;
  const b = templateFingerprint(template('https://cutt.ly/fixtureB', 'zz-99', '@otherChannel v3.1'))!;
  const c = templateFingerprint(template('', 'qwerty', ''))!;
  assert.ok(templateSimilarity(a, b) >= 0.9, `similarity ${templateSimilarity(a, b)}`);
  assert.ok(templateSimilarity(a, c) >= TEMPLATE_THRESHOLD, `similarity ${templateSimilarity(a, c)}`);
  // The census sees live links, the raw export defanged ones: the fingerprint is the same.
  const live = template('https://www.mediafire.com/file/fixtureA/x.zip', 'abc123');
  assert.equal(templateFingerprint(defangText(live)), templateFingerprint(live));
});

test('unrelated descriptions are not one template', () => {
  const lure = templateFingerprint(template('https://cutt.ly/fixtureA', 'x'))!;
  const tutorial = templateFingerprint(
    'In this tutorial we install the Fabric loader for Minecraft, add the official mod folder, check the game version and start a new world to test every mod we added today.',
  )!;
  const other = templateFingerprint(
    'Fortnite aimbot and wallhack menu, download from my discord, password in the server, undetected for the new season, read the rules before you ask for help in the chat.',
  )!;
  assert.ok(templateSimilarity(lure, tutorial) < TEMPLATE_THRESHOLD);
  assert.ok(templateSimilarity(lure, other) < TEMPLATE_THRESHOLD);
  assert.ok(templateSimilarity(tutorial, other) < TEMPLATE_THRESHOLD);
});

test('a description under the minimum length has no fingerprint, and a fingerprint holds no words', () => {
  assert.equal(templateFingerprint('Download: https://cutt.ly/x Password: 1'), null);
  assert.equal(templateFingerprint(''), null);
  const f = templateFingerprint(template('https://cutt.ly/fixtureA', 'secretpass'))!;
  assert.match(f, /^[A-Za-z0-9_-]+$/);
  assert.equal(Buffer.from(f, 'base64url').length, TEMPLATE_HASHES * 4);
  assert.doesNotMatch(f.toLowerCase(), /executor|pinned|secretpass|cutt|fixture/);
  assert.ok(MIN_TEMPLATE_WORDS >= 10);
});

test('groups: copies of one template join, others stay out, and a group needs two members', () => {
  const items = [
    { key: 'v1', template: templateFingerprint(template('https://cutt.ly/a1', 'p1')) },
    { key: 'v2', template: templateFingerprint(template('https://mega.nz/file/a2', 'p2')) },
    { key: 'v3', template: templateFingerprint(template('', 'p3', 'subscribe now')) },
    { key: 'v4', template: templateFingerprint('Minecraft Fabric tutorial: we add the loader, copy the mod into the folder, pick the version and launch the game to test the new world today.') },
    { key: 'v5', template: null },
  ];
  assert.deepEqual(templateGroups(items), [['v1', 'v2', 'v3']]);
  assert.deepEqual(templateGroups(items.slice(3)), []);
});
