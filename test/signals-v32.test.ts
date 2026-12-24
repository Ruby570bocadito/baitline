// The rules set v3.2 brought (24 Dec 2026), as the current set keeps them (test/signals-v33.test.ts): five honest videos that
// v3.1 warned on, found by reading its warnings one by one, and the videos like them. A crack in a picture is no cracked
// program; a free program that does what a paid one does is not the paid one "for free"; and "100% safe" beside an everyday
// short link is advertising. Every video here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offerSpan, scoreVideo } from '../src/signals.ts';
import { FROZEN } from '../analysis/frozen/index.ts';
import { HONEST } from './helpers/honest-videos.ts';
import { NO_RAW, rawExports } from './helpers/raw-exports.ts';

const signs = (title: string, description: string) => scoreVideo(title, description).signals;
const verdict = (title: string, description: string) => scoreVideo(title, description).verdict;
const SITE = 'https://example.invalid/fixture';
const PLACE = 'Link in the pinned comment';
/** Everything a video could carry that would turn a title that offers a download into a warning. */
const HAND_OUTS = [`Download: ${SITE}`, SITE, PLACE, 'https://bit.ly/fixture', 'Password: 1234', '100% undetected'];

test('v3.2 has the signals of v3.1, none added and none taken away', () => {
  const { SIGNALS, SIGNAL_SET } = FROZEN['v3.2'];
  assert.equal(SIGNAL_SET, 'v3.2');
  const shape = (s: { id: string; label: string; strong?: boolean; beside?: boolean }) => [s.id, s.label, s.strong ?? false, s.beside ?? false];
  assert.deepEqual(SIGNALS.map(shape), FROZEN['v3.1'].SIGNALS.map(shape));
  // The rules that read a title changed; the others are as they were.
  assert.deepEqual(SIGNALS.filter((s) => s.since === 'v3.2').map((s) => s.id), ['disable_antivirus', 'link_in_pinned_comment', 'chat_download', 'talks_to_ai', 'bait_title', 'download_link']);
});

test('a crack in a picture or in a thing is no cracked program', () => {
  for (const t of [
    'Photoshop lesson: remove crack from old photo (fixture)', 'Photoshop: remove cracks fast (fixture)', 'How to hide a crack with Photoshop (fixture)', 'Fix the cracks in an old picture, Photoshop tutorial (fixture)',
    'Repair a crack on a plate in Photoshop (fixture)', 'Photoshop cracked paint texture (fixture)', 'Cracked earth effect, After Effects (fixture)', 'Photoshop crack effect tutorial (fixture)', 'Free crack texture pack for Photoshop (fixture)',
    'Free crack brushes for Photoshop (fixture)', 'Wall crack in Photoshop, step by step (fixture)', 'Glass crack in After Effects (fixture)', 'Free driveway crack filler test (fixture)', 'Cracked photo restoration with free software (fixture)',
  ]) {
    assert.equal(offerSpan(t), null, t);
    for (const d of HAND_OUTS) assert.ok(!signs(t, d).some((s) => s === 'bait_title' || s === 'download_link' || s === 'link_in_pinned_comment'), `${t} | ${d}`);
  }
});

test('a cracked program is still one, also when the title speaks of pictures', () => {
  for (const t of [
    'Photoshop Crack 2026 (fixture)', 'Photoshop Crack: remove the background in one click (fixture)', 'Photoshop Crack Free Download | How to remove a crack from a photo (fixture)', 'Free Photo Editor Crack (fixture)',
    'Cracked Photoshop 2026, all brushes (fixture)', 'After Effects Crack + effects pack (fixture)', 'Topaz Photo AI crack free download (fixture)', 'Fix crack Photoshop 2026 not working (fixture)', 'Crack for After Effects (fixture)',
    'Cracked Photo Editor 2026 free (fixture)', 'Free crack for Photo Editor, install it now (fixture)', 'How to install the crack on Photo Editor free (fixture)', 'Cracked Paint Tool, free download (fixture)', 'Cracked Skin Changer free (fixture)',
    'Cracked Image Upscaler, free download (fixture)', 'How to hide crack files, free Photoshop (fixture)', 'How to install Photoshop crack on PC (fixture)', 'Lightroom cracked + free presets (fixture)', 'Descargar Photoshop crackeado (fixture)', 'Google Earth Pro crack free (fixture)', 'Screen mirror app crack (fixture)',
  ]) {
    assert.ok(offerSpan(t), t);
    for (const d of [`Download: ${SITE}`, PLACE, 'https://bit.ly/fixture', 'Password: 1234']) assert.equal(verdict(t, d), 'lure', `${t} | ${d}`);
  }
});

test('a free program that does what a paid one does is not the paid one for free', () => {
  for (const t of [
    'Fixture Studio, a free Pro Tools clone (fixture)', 'Free Pro Tools session template (fixture)', 'Free CapCut Pro clone (fixture)', 'Nueva alternativa gratis a Canva Pro (fixture)', 'Tres alternativas gratis a Premiere Pro (fixture)',
    'Un clon de CapCut Pro gratis (fixture)', 'Free and better than CapCut Pro (fixture)', 'Gratis y mejor que CapCut Pro (fixture)', 'This free editor instead of CapCut Pro (fixture)', 'CapCut free vs Pro (fixture)', 'Spotify free or Premium? (fixture)',
    'Canva gratis o Pro, diferencias (fixture)', 'Free like CapCut Pro (fixture)', 'From Spotify Free to Premium (fixture)',
  ]) {
    assert.equal(offerSpan(t), null, t);
    for (const d of HAND_OUTS) assert.ok(!signs(t, d).some((s) => s === 'bait_title' || s === 'download_link' || s === 'link_in_pinned_comment'), `${t} | ${d}`);
  }
  // "A free CapCut Pro" is said of another program too: the text has to say what it is.
  const another = 'Por fin un CapCut Pro gratis: Fixture (fixture)';
  assert.deepEqual(signs(another, `Fixture es un editor de c\u00F3digo abierto.\nDescarga: ${SITE}`), []);
  assert.deepEqual(signs('I found a free Premiere Pro: Fixture (fixture)', `It is an open-source editor.\nDownload: ${SITE}`), []);
  assert.equal(verdict(another, `Descarga: ${SITE}`), 'lure');
  // Not said of the paid one itself: the name of the other has to come next.
  for (const t of ['Get a free Music Premium account today (fixture)', 'How to get a CapCut Pro for free (fixture)']) assert.equal(verdict(t, `An open-source app patches it.\nDownload: ${SITE}`), 'lure', t);
});

test('the paid program for free is still one, whatever its text says of itself', () => {
  for (const [t, d] of [
    ['CapCut Pro Free 2026 (fixture)', `Download: ${SITE}`],
    ['Free CapCut Pro for PC (fixture)', `Download: ${SITE}`],
    ['CapCut Pro gratis para PC (fixture)', `Descarga: ${SITE}`],
    ['CapCut Pro gratis, mejor que nunca (fixture)', `Descarga: ${SITE}`],
    ['CapCut Pro free, better than ever (fixture)', `Download: ${SITE}`],
    ['Pro Tools full version free (fixture)', `Download: ${SITE}`],
    ['Pro Tools crack 2026 (fixture)', `Download: ${SITE}`],
    ['Music Premium free alternative APK, no ads (fixture)', `Download: ${SITE}`],
    // The app itself, patched: "open source" does not make it another program.
    ['Music Premium for free on any phone (fixture)', `A free open-source app that patches it.\nDownload: ${SITE}`],
    ['CapCut Pro gratis 2026 (fixture)', `Es de c\u00F3digo abierto.\nDescarga: ${SITE}`],
  ]) {
    assert.equal(verdict(t, d), 'lure', `${t} | ${d}`);
  }
});

test('"100% safe", alone or beside an everyday short link, is advertising in an ordinary video, the small note in its title, and a sign anywhere else', () => {
  const t = 'Recover deleted files, free tutorial (fixture)';
  const nothing = { signals: [], score: 0, verdict: 'clean' };
  for (const d of ['Download: https://bit.ly/fixture\n100% Safe & Secure', 'https://tinyurl.com/fixture\n100% safe', 'Descarga: https://bit.ly/fixture\n100 % seguro', 'https://bit.ly/fixture\nSeguro al 100 %']) {
    assert.deepEqual(scoreVideo(t, d), nothing, d);
    assert.equal(FROZEN['v3.1'].scoreVideo(t, d).verdict, 'lure', d);
  }
  assert.deepEqual(scoreVideo(t, '\u2705 100% safe and easy to use'), nothing);
  // In the title it is part of the offer: the small note, with the short link or without it.
  for (const d of ['Thanks for watching', 'More: https://bit.ly/fixture', 'https://bit.ly/fixture\n100% safe']) {
    assert.deepEqual(scoreVideo('A cheaper phone plan, 100% safe method (fixture)', d), { signals: ['undetected_claim'], score: 1, verdict: 'suspicious' }, d);
  }
  // The other promises alone are a small note, as they were.
  for (const d of ['No virus', 'Undetected', 'Sin virus', '100% safe, no virus', '100 % limpio']) assert.deepEqual(scoreVideo(t, d), { signals: ['undetected_claim'], score: 1, verdict: 'suspicious' }, d);
  for (const d of [
    // Denying a virus nobody asked about is what lures do.
    'https://bit.ly/fixture\n100% safe, no virus', 'https://bit.ly/fixture\nSin virus', 'https://bit.ly/fixture\nUndetected', 'https://bit.ly/fixture\nVirus free',
    // A link that opens after ads or a survey, a file somebody hands over, a third sign.
    'https://linkvertise.com/fixture\n100% safe', 'https://cutt.ly/fixture\n100% safe', 'https://www.mediafire.com/fixture\n100% safe', 'https://drive.google.com/fixture\n100% safe',
    'https://bit.ly/fixture\n100% safe\nPassword: 1234', 'https://bit.ly/fixture\n100% safe\nTurn off your antivirus', 'Mirror 1: https://bit.ly/fixture\n100% safe',
  ]) {
    assert.equal(verdict(t, d), 'lure', d);
  }
  // Under a title about such a download, or one that gives a paid program away, nothing changes.
  for (const title of ['FL Studio crack (fixture)', 'Fortnite cheats 2026 (fixture)', 'GTA 6 PC download (fixture)', 'FL Studio, free in 2026 (fixture)', 'Descargar Photoshop gratis 2026 (fixture)']) {
    assert.equal(verdict(title, 'https://bit.ly/fixture\n100% safe'), 'lure', title);
    assert.ok(signs(title, '100% safe').includes('undetected_claim'), title);
  }
});

test('honest videos that share words with the lures: none gets the full warning', () => {
  assert.ok(HONEST.length >= 90);
  const warned = (score: (t: string, d: string) => { verdict: string }) => HONEST.filter(([t, d]) => score(t, d).verdict === 'lure').map(([t]) => t);
  assert.deepEqual(warned(scoreVideo), []);
  assert.equal(warned(FROZEN['v3.1'].scoreVideo).length, 10, 'v3.1 warned on the ten added with v3.2');
});

// The private raw exports, where they are on this machine: counts only. No video, title or label of run 2026-12-20T1529, kept
// for the blind round, was read for v3.2 (docs/ROUND2.md).
test('on the distinct videos of the two raw exports: what frozen v3.2 changes against frozen v3.1 (counts only, docs/DATA.md)', { skip: NO_RAW }, () => {
  const count = { lures: { videos: 0, before: 0, after: 0, changed: 0 }, control: { videos: 0, before: 0, after: 0, changed: 0 } };
  for (const v of rawExports().videos) {
    const c = count[v.group === 'control' ? 'control' : 'lures'];
    const before = FROZEN['v3.1'].scoreVideo(v.title, v.description);
    const after = FROZEN['v3.2'].scoreVideo(v.title, v.description);
    c.videos++;
    if (before.verdict === 'lure') c.before++;
    if (after.verdict === 'lure') c.after++;
    if (JSON.stringify(before) !== JSON.stringify(after)) c.changed++;
  }
  assert.deepEqual(count, { lures: { videos: 849, before: 443, after: 443, changed: 0 }, control: { videos: 365, before: 4, after: 4, changed: 0 } });
});
