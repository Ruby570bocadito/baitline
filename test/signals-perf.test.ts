// Hostile text must not freeze the extension or the live checker: every signal reads any text in linear time (set
// v2.5). Set v2.4 took minutes on some of the texts below, 100,000 characters each (what the extension's bridge
// accepted before round 4; a text pasted into the checker can be longer), timed on 20 Dec 2026: to score a letter with
// 99,999 combining marks 326 s (each mark looked back for its letter), a title of blanks and line breaks 80 s
// (/\s*[|·•–—-]\s*esp\s*$/), a link with a long run of dots 40 s (/[.,;:!?]+$/), ":" and 100,000 line breaks 14 s to
// score and 16 s more to mark (/:\s*[*_]*\s*in …/), thousands of links 2.5 s (each checked against every other). Each
// text here is scored and its words marked, from a cold cache, in well under a second: about 0.1-0.3 s on the machine
// that timed the numbers above.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreVideo, signalSpans, SIGNALS } from '../src/signals.ts';
import { defangText, extractLinks, extractUrls, findLinks, hostOf } from '../src/defang.ts';

const ALL = SIGNALS.map((s) => s.id);
const BUDGET_MS = 1000;
const CHEAT = 'Free Roblox Executor 2026';

const DESCRIPTIONS: Record<string, string> = {
  'a letter and 99,999 combining strikes': 'a' + '\u0336'.repeat(99_999),
  '100,000 combining strikes alone': '\u0336'.repeat(100_000),
  'a letter, then zero-width spaces and strikes': 'a' + '\u200B\u0336'.repeat(49_999),
  '":" and 100,000 line breaks': ':' + '\n'.repeat(100_000) + 'x',
  '":" and 50,000 blank-and-line-breaks': ':' + ' \n'.repeat(50_000) + 'x',
  '":" and 100,000 carriage returns': ':' + '\r'.repeat(100_000) + 'x',
  '"pass:x " 14,285 times on one line': 'pass:x '.repeat(14_285),
  'a private room, then 7,142 passwords on its line': 'Sala privada: ' + 'contrase\u00F1a: 1 '.repeat(7_142),
  'a Battle Pass with a zero-width space, 5,555 times': 'Bat\u200Btle Pass: 950 '.repeat(5_555),
  '"N E V E R disable antivirus" 3,571 times': 'N E V E R disable antivirus '.repeat(3_571),
  'a link and 99,990 dots': 'https://a' + '.'.repeat(99_990) + 'x',
  'a link whose host has 99,980 dots inside': 'https://a' + '.'.repeat(99_980) + 'b/x',
  'a link without a scheme, 49,997 labels': 'a.'.repeat(49_997) + 'com/x',
  'a host of 49,997 labels written with ideographic full stops': 'a\u3002'.repeat(49_997) + 'com/x',
  '16,666 links without a scheme': 'a.bc/ '.repeat(16_666),
  '5,000 links in full and 5,000 without a scheme': 'https://a.bc/ a.bc/ '.repeat(5_000),
  '6,250 file-host links': 'mediafire.com/f '.repeat(6_250),
  'a spaced-out password 5,000 times': 'p a s s w o r d : 1 '.repeat(5_000),
  'a line of Cyrillic look-alikes': '\u041A\u0415\u0423 '.repeat(25_000),
  '100,000 lone surrogates': '\uD835'.repeat(100_000),
  '"antivirus " 10,000 times': 'antivirus '.repeat(10_000),
  '"desactiv" and 99,992 letters': 'desactiv' + 'a'.repeat(99_992),
};

const TITLES: Record<string, string> = {
  'blank and line break, 50,000 times': ' \n'.repeat(50_000) + 'x',
  '"|", 99,994 line breaks and "esp x"': '|' + '\n'.repeat(99_994) + 'esp x',
  'a letter and 99,999 combining strikes': 'a' + '\u0336'.repeat(99_999),
  '"[\\u200Besp] " 14,285 times': '[\u200Besp] '.repeat(14_285),
  '"| esp " 16,666 times': '| esp '.repeat(16_666),
};

const once = (f: () => void) => {
  const t = performance.now();
  f();
  return performance.now() - t;
};
/**
 * The time of one run, or, if it is over budget, the best of three: a machine busy with other work (the other tests
 * running at once, the census job, a browser) can slow one run past a second by chance, while a reading that is not
 * linear takes seconds to minutes on every run.
 */
const timed = (f: () => void) => {
  const first = once(f);
  return first < BUDGET_MS ? first : Math.min(first, once(f), once(f));
};

test('every 100,000-character hostile description is scored and marked in well under a second', (t) => {
  let worst = 0;
  for (const [name, d] of Object.entries(DESCRIPTIONS)) {
    assert.ok(Math.abs(d.length - 100_000) <= 100, `${name}: ${d.length} characters`);
    const ms = timed(() => {
      scoreVideo(CHEAT, d);
      signalSpans(d, ALL);
    });
    worst = Math.max(worst, ms);
    assert.ok(ms < BUDGET_MS, `${name}: ${Math.round(ms)} ms`);
  }
  t.diagnostic(`slowest description: ${Math.round(worst)} ms`);
});

test('every 100,000-character hostile title is read in well under a second', (t) => {
  let worst = 0;
  for (const [name, title] of Object.entries(TITLES)) {
    const ms = timed(() => {
      scoreVideo(title, 'Link in the pinned comment: x');
      signalSpans(title, ALL);
    });
    worst = Math.max(worst, ms);
    assert.ok(ms < BUDGET_MS, `${name}: ${Math.round(ms)} ms`);
  }
  t.diagnostic(`slowest title: ${Math.round(worst)} ms`);
});

test('the link helpers the census uses read the same texts in linear time', () => {
  for (const [name, d] of Object.entries(DESCRIPTIONS)) {
    const ms = timed(() => {
      findLinks(d);
      extractLinks(d);
      extractUrls(d);
      defangText(d);
    });
    assert.ok(ms < BUDGET_MS, `${name}: ${Math.round(ms)} ms`);
  }
  assert.ok(timed(() => hostOf('https://a' + '.'.repeat(99_980) + 'b/x')) < BUDGET_MS);
});

test('the faster reading gives the same answers on the hostile texts', () => {
  // The links of a host with a run of dots, as v2.4 read them: the dots that end a sentence are not part of a link.
  assert.deepEqual(findLinks('see https://mediafire.com/f/x... and gofile.io/d/y!?').map((l) => l.url), ['https://mediafire.com/f/x', 'https://gofile.io/d/y']);
  assert.equal(hostOf('https://WWW.MediaFire.com..../x'), 'mediafire.com');
  // A guard in a disguise turns the match down: nothing is flagged or marked in these.
  for (const name of ['a Battle Pass with a zero-width space, 5,555 times', '"N E V E R disable antivirus" 3,571 times']) {
    assert.equal(scoreVideo(CHEAT, DESCRIPTIONS[name]).score, 0, name);
    assert.deepEqual(signalSpans(DESCRIPTIONS[name], ALL), [], name);
  }
  // The real wording on one long line still counts.
  assert.deepEqual(scoreVideo(CHEAT, DESCRIPTIONS['"pass:x " 14,285 times on one line']).signals, ['archive_password']);
  assert.equal(signalSpans(DESCRIPTIONS['"pass:x " 14,285 times on one line'], ['archive_password']).length, 14_285);
  assert.deepEqual(scoreVideo(CHEAT, DESCRIPTIONS['6,250 file-host links']).signals, ['file_host']);
});
