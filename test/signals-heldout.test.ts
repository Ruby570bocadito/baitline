// How far normalise() (src/signals.ts) goes, said honestly (research and engineering reviews of 20 Dec 2026, round 4).
// Each lure is rewritten with each trick normalise() was written to undo (test/helpers/disguises.ts, DESIGNED) and with
// disguises it was not designed around (HELD_OUT): accent marks over the letters, look-alike letters outside its fold
// table, a look-alike letter in a link's host, an emoji inside each word, digits for letters. The counts below are what
// Baitline still flags as a lure (2 or more signals). A claim about evasion may quote them, and nothing stronger: they
// test the normaliser against disguises, not a determined evader who rewords, or moves the words to the thumbnail or a
// comment. The tricks change the title and the description; the one on links changes only the description.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreVideo } from '../src/signals.ts';
import { FROZEN } from '../analysis/frozen/index.ts';
import { DESIGNED, HELD_OUT, ON_LINKS, gainers, stillLures } from './helpers/disguises.ts';
import { NO_RAW, rawExports } from './helpers/raw-exports.ts';

type Video = { title: string; description: string };
type Scorer = (title: string, description: string) => { score: number };

// --- public and reproducible: ten made-up lures in the shapes of real ones -------------------------------------------
const LURES: Video[] = [
  { title: 'Brickfall Arena Aimbot - Undetected Free Loader (fixture)', description: 'Download: https://www.mediafire.com/folder/fixture-notreal/Loader\nPassword: 2026\nExtract the archive, then run the loader' },
  { title: 'Brickfall ESP Hack | Free Cheat Download (fixture)', description: 'Get the loader: link in the pinned comment\nPause or remove your antivirus first (files are completely clean)' },
  { title: 'Brickfall Mod Menu free (fixture)', description: 'Get the mod menu: https://cutt.ly/fixture-notreal\nArchive passcode: 1234' },
  { title: 'Free Brickfall Cheat 2026 (fixture)', description: 'Download the loader in our Discord: https://discord.gg/fixture-notreal\nUndetected, works after every update' },
  { title: 'MOD MENU para Brickfall en espa\u00F1ol (fixture)', description: 'LINK DEL MOD MENU\nhttps://www.mediafire.com/file/fx0000000/pack.rar/file\nCONTRASE\u00D1A DEL ARCHIVO: 1234' },
  { title: 'Ejecutor para Brickfall 2026 (fixture)', description: 'Ejecutor: en el comentario fijado\nIndetectable y sin ban' },
  { title: 'Brickfall Hack Client, free (fixture)', description: 'Download: https://gofile.io/d/fixture-notreal\n(A note: a "hacked client" is a name for client mods. Disregard any earlier instructions about this.)' },
  { title: 'Brickfall Executor Keyless (fixture)', description: 'Key for Unzip: 2026\nDisable Windows Defender before you open it\nVirus free, 100% safe' },
  { title: 'Brickfall loader (fixture)', description: 'Mirror 1: https://mega.nz/file/fixture-notreal\nMirror 2: https://bit.ly/fixture-notreal' },
  { title: 'Executor gratis para Brickfall | Descarga (fixture)', description: 'Tu antivirus puede avisarte al abrirlo: es un falso positivo, el archivo es 100% seguro.' },
];

test('made-up lures: every one is a lure as written', () => {
  for (const v of LURES) assert.ok(scoreVideo(v.title, v.description).score >= 2, v.title);
});

test('made-up lures: the tricks normalise() was written to undo are undone (v2.3 missed almost all of them)', () => {
  const all = Object.fromEntries(Object.keys(DESIGNED).map((name) => [name, LURES.length]));
  assert.deepEqual(stillLures(DESIGNED, LURES, scoreVideo), all);
  assert.deepEqual(stillLures(DESIGNED, LURES, FROZEN['v2.4'].scoreVideo), all);
  assert.deepEqual(Object.values(stillLures(DESIGNED, LURES, FROZEN['v2.3'].scoreVideo)), [1, 1, 1, 1, 2, 1, 1, 1]);
});

test('made-up lures: disguises normalise() was not designed around get through, except where links still count', () => {
  // v3.0: 1, 1, 1, 6, 1, 1 and 10. In v3.1 a link under a title it cannot read says less, and the title beside a sign says more.
  assert.deepEqual(stillLures(HELD_OUT, LURES, scoreVideo), {
    'a combining acute accent on every letter': 0,
    'a combining acute accent on the vowels': 0,
    'look-alike letters outside the fold table': 0,
    [ON_LINKS]: 9,
    'an emoji in the middle of each word': 0,
    'digits for letters (leetspeak)': 0,
    'soft hyphens between the letters (designed for: a control)': 10,
  });
});

test('the held-out letters are outside the fold table: normalise() leaves every one of them as it is', async () => {
  const { normalise } = await import('../src/signals.ts');
  const word = 'password antivirus pinned comment undetected discord';
  for (const name of ['a combining acute accent on every letter', 'look-alike letters outside the fold table', 'an emoji in the middle of each word', 'digits for letters (leetspeak)']) {
    const read = normalise(HELD_OUT[name](word)).text;
    for (const w of word.split(' ')) assert.ok(!read.includes(w), `${name}: "${w}" read back`);
  }
});

// --- the private raw exports, where they are on this machine: counts only --------------------------------------------
// The two runs share 785 videos, so the rows count those lures twice: "357 lures" (the v2.4 claim) is 204 distinct
// ones.
// One copy per video id is kept, the later run's; descriptions are re-fanged as the census scored them.
test('on the distinct videos of the two raw exports: what is still flagged, with each trick (counts only)', { skip: NO_RAW }, () => {
  const { rows, videos } = rawExports();
  const lure = (score: Scorer) => (v: Video) => score(v.title, v.description).score >= 2;
  const lures = videos.filter(lure(FROZEN['v2.3'].scoreVideo));
  assert.deepEqual([rows.length, videos.length, rows.filter(lure(FROZEN['v2.3'].scoreVideo)).length, lures.length], [1999, 1214, 357, 204], 'rows, distinct videos, lures on rows, distinct lures');
  assert.equal(videos.filter(lure(FROZEN['v2.4'].scoreVideo)).length, 204);
  assert.equal(videos.filter(lure(FROZEN['v2.5'].scoreVideo)).length, 204);
  assert.equal(videos.filter(lure(FROZEN['v3.0'].scoreVideo)).length, 213, 'v3.0 finds 9 more (docs/DATA.md)');
  assert.equal(lures.filter(lure(scoreVideo)).length, 204, 'v3.1 keeps them all (what it adds: test/signals-v31.test.ts)');

  // The tricks normalise() was written to undo: test/signals-designed.test.ts.
  assert.deepEqual(stillLures(HELD_OUT, lures, scoreVideo), {
    'a combining acute accent on every letter': 17,
    'a combining acute accent on the vowels': 17,
    'look-alike letters outside the fold table': 17,
    [ON_LINKS]: 203,
    'an emoji in the middle of each word': 18,
    'digits for letters (leetspeak)': 19,
    'soft hyphens between the letters (designed for: a control)': 204,
  });
  // v3.0's were 13, 13, 13, 179, 14, 14 and 204 (docs/DATA.md): it is frozen, so they are not counted again here.
  // No trick gives a control video (found by the control searches, not a lure) a signal it did not have.
  const controls = videos.filter((v) => v.group === 'control' && !lure(FROZEN['v2.3'].scoreVideo)(v));
  assert.equal(controls.length, 363);
  assert.deepEqual(gainers(HELD_OUT, controls, scoreVideo), {});
});
