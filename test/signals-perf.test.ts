// Hostile text must not freeze the extension or the live checker: every signal reads any text in linear time (set v2.5,
// and since v3.0 the commands of src/command.ts and the hidden passwords of a quote too). Set v2.4 took minutes on some
// of the texts below, 100,000 characters each (what the extension's bridge accepted before round 4; a text pasted into
// the checker can be longer), timed on 20 Dec 2026: to score a letter with 99,999 combining marks 326 s (each mark
// looked back for its letter), a title of blanks and line breaks 80 s (/\s*[|·•–—-]\s*esp\s*$/), a link with a long run
// of dots 40 s (/[.,;:!?]+$/), ":" and 100,000 line breaks 14 s to score and 16 s more to mark (/:\s*[*_]*\s*in …/),
// thousands of links 2.5 s (each checked against every other). Each text here is scored and its words marked, from a cold
// cache, in well under a second: about 0.1-0.3 s on the machine that timed the numbers above.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCommands, quoteCommand } from '../src/command.ts';
import { scoreVideo, signalSpans, SIGNALS } from '../src/signals.ts';
import { defangText, extractLinks, extractUrls, findLinks, hostOf } from '../src/defang.ts';
import { evidence } from '../extension/src/logic.ts';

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
  // v3.0: commands. Whole ones, halves of them, and every trick src/command.ts undoes, thousands of times on one line.
  '"irm " 25,000 times': 'irm '.repeat(25_000),
  '"irm a.bc | iex " 6,666 times': 'irm a.bc | iex '.repeat(6_666),
  '"iex (" 20,000 times': 'iex ('.repeat(20_000),
  '"powershell -w hidden " 4,761 times': 'powershell -w hidden '.repeat(4_761),
  'an encoded command of 99,984 base64 letters': 'powershell -enc ' + 'A'.repeat(99_984),
  'an encoded command that is itself 2,499 commands': `powershell -enc ${Buffer.from('irm a.bc | iex '.repeat(2_499), 'utf16le').toString('base64')}`,
  '3,225 encoded commands': 'powershell -e AAAAAAAAAAAAAAAA '.repeat(3_225),
  '"-e " 16,666 times, then 50,000 base64 letters': '-e '.repeat(16_666) + 'QUJD'.repeat(12_500),
  '"echo … | base64 -d | sh" 2,564 times': 'echo QUJDQUJDQUJDQUJD | base64 -d | sh '.repeat(2_564),
  'strings joined 25,000 times': "'a'+".repeat(25_000),
  'a backtick after every letter': 'i`'.repeat(50_000),
  'a caret after every letter': 'a^'.repeat(50_000),
  '"[char]105+" 10,000 times': '[char]105+'.repeat(10_000),
  '"curl" and 33,331 flags': 'curl ' + '-a '.repeat(33_331),
  '"mshta -a " 11,111 times': 'mshta -a '.repeat(11_111),
  '"mshta" before 483 long words': `mshta ${'a'.repeat(200)} `.repeat(483),
  '"| sh " 20,000 times': '| sh '.repeat(20_000),
  '"& a.exe " 12,500 times': '& a.exe '.repeat(12_500),
  'an address with 49,990 query marks': 'curl https://a.bc/?' + 'a&'.repeat(49_990),
  '99,990 open brackets after iex': 'iex ' + '('.repeat(99_990),
  '"Win + R " 12,500 times': 'Win + R '.repeat(12_500),
  '"Win + R, paste this command " 3,571 times': 'Win + R, paste this command '.repeat(3_571),
  '"paste into powershell " 4,545 times': 'paste into powershell '.repeat(4_545),
  '"never paste this command into powershell " 2,439 times': 'never paste this command into powershell '.repeat(2_439),
  // v3.0: the GTA 6 rule and the widened wordings.
  '"GTA 6 PC " 11,111 times': 'GTA 6 PC '.repeat(11_111),
  'a link, then "GTA 6 PC download " 5,555 times': 'a.bc/x ' + 'GTA 6 PC download '.repeat(5_555),
  '"GTA 6 PC download mod a.bc/x " 3,448 times': 'GTA 6 PC download mod a.bc/x '.repeat(3_448),
  '"add exclusion " 7,142 times': 'add exclusion '.repeat(7_142),
  '"allow " 16,666 times': 'allow '.repeat(16_666),
  // v3.0: a post of the channel, listed hosts broken up, and videos that warn (read only next to one weak sign).
  '"D0WNL0AD: youtube.com/post/x " 3,448 times': 'D0WNL0AD: youtube.com/post/x '.repeat(3_448),
  '5,000 links to a post, one a line': 'youtube.com/post/x \n'.repeat(5_000),
  '"links now in the my " 5,000 times': 'links now in the my '.repeat(5_000),
  '"mediafire . com o " 5,555 times': 'mediafire . com o '.repeat(5_555),
  '"www .mediafire .com/f " 4,545 times': 'www .mediafire .com/f '.repeat(4_545),
  '"www . " 16,666 times': 'www . '.repeat(16_666),
  'an "undetected" claim, then "links " 16,664 times and a warning': `undetected ${'links '.repeat(16_664)}scam works`,
  'an "undetected" claim, then "others are fake " 6,248 times': `undetected  ${'others are fake '.repeat(6_248)}is a scam.`,
  'an "undetected" claim, then 6,665 links with no words and a warning': `undetected\n${'https://a.bc/x\n'.repeat(6_665)}it is a scam.`,
  'an "undetected" claim, then "avoid fake a a a " 5,881 times': `undetected ${'avoid fake a a a '.repeat(5_881)}it's a rat`,
};

const TITLES: Record<string, string> = {
  'blank and line break, 50,000 times': ' \n'.repeat(50_000) + 'x',
  '"|", 99,994 line breaks and "esp x"': '|' + '\n'.repeat(99_994) + 'esp x',
  'a letter and 99,999 combining strikes': 'a' + '\u0336'.repeat(99_999),
  '"[\\u200Besp] " 14,285 times': '[\u200Besp] '.repeat(14_285),
  '"| esp " 16,666 times': '| esp '.repeat(16_666),
  '"free a a " 11,111 times': 'free a a '.repeat(11_111),
  '"roblox " 14,285 times': 'roblox '.repeat(14_285),
  '"GTA 6 " 16,666 times': 'GTA 6 '.repeat(16_666),
  '"irm a.bc | iex " 6,666 times': 'irm a.bc | iex '.repeat(6_666),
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

test('commands are found and quoted in the same texts in well under a second', (t) => {
  let worst = 0;
  for (const [name, d] of Object.entries(DESCRIPTIONS)) {
    const ms = timed(() => {
      findCommands(d);
      quoteCommand(d, 60);
    });
    worst = Math.max(worst, ms);
    assert.ok(ms < BUDGET_MS, `${name}: ${Math.round(ms)} ms`);
  }
  t.diagnostic(`slowest: ${Math.round(worst)} ms`);
});

test('the warning quotes the same texts, with their passwords hidden, in well under a second', (t) => {
  let worst = 0;
  const more = {
    '9,090 different passwords': Array.from({ length: 9_090 }, (_, i) => `pass: ${i}z`).join(' '),
    '"password is " 8,333 times': 'password is '.repeat(8_333),
    '"pass" and 99,995 line breaks': `pass${'\n'.repeat(99_995)}x`,
  };
  for (const [name, description] of Object.entries({ ...DESCRIPTIONS, ...more })) {
    const ms = timed(() => evidence({ id: 'fixture', title: CHEAT, description }, ALL));
    worst = Math.max(worst, ms);
    assert.ok(ms < BUDGET_MS, `${name}: ${Math.round(ms)} ms`);
  }
  t.diagnostic(`slowest: ${Math.round(worst)} ms`);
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
  assert.deepEqual(scoreVideo(CHEAT, DESCRIPTIONS['"pass:x " 14,285 times on one line']).signals, ['archive_password', 'bait_title']);
  assert.equal(signalSpans(DESCRIPTIONS['"pass:x " 14,285 times on one line'], ['archive_password']).length, 14_285);
  assert.deepEqual(scoreVideo(CHEAT, DESCRIPTIONS['6,250 file-host links']).signals, ['file_host', 'bait_title']);
});
