// What built a program, tricks in names, archives inside archives, and the account-theft words grouped (/check),
// all on SYNTHETIC files: headers with made-up words, ZIPs written byte by byte. Nothing real, nothing run or unpacked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, bytesReader } from '../web/src/check/analyze.js';
import { GROUPS, groupsOf, shownWord } from '../web/src/check/indicators.js';
import { inspectName } from '../web/src/check/names.js';
import { summarize } from '../web/src/check/summary.js';
import { T } from '../web/src/check/text.js';
import { ascii, concat, lnk, noise, pe, pyInstallerLike, rar5, sevenZip, stealerLike, withWords, zip } from '../web/src/check/synth.js';

const check = async (bytes: Uint8Array, name: string) => {
  const report = await analyze(bytesReader(bytes), { name });
  return { report, sum: summarize(report) };
};
const ids = (list: { id: string }[]) => list.map((s) => s.id);
const builds = (r: { builds: { id: string }[] }) => ids(r.builds);

// --- what built the program -------------------------------------------------------------------------------------------

test('PyInstaller: its cookie at the end, with sensible numbers, and the Python version', async () => {
  const { report, sum } = await check(pyInstallerLike({ py: 311 }), 'Loader.exe');
  assert.deepEqual(report.builds, [{ id: 'pyinstaller', detail: '3.11' }]);
  assert.equal((await check(pyInstallerLike({ py: 38 }), 'a.exe')).report.builds[0].detail, '3.8');
  const sign = sum.signs.find((s) => s.id === 'build-pyinstaller')!;
  assert.equal(sign.level, 'warn');
  assert.match(sign.text.en, /common way free-cheat stealers are shipped/);
  assert.match(sign.text.es, /ladrones de cuentas como cheats gratis/);
  // Said as how it was made, never as a verdict.
  assert.doesNotMatch(sign.text.en + sign.text.es, /malware|virus|safe|seguro/i);
});

test('PyInstaller: a cookie whose numbers make no sense, or one in the middle of the file, is not believed', async () => {
  assert.deepEqual((await check(pyInstallerLike({ py: 7 }), 'a.exe')).report.builds, []);
  assert.deepEqual((await check(pyInstallerLike({ pkg: 10 }), 'a.exe')).report.builds, []);
  assert.deepEqual((await check(pyInstallerLike({ toc: 99999 }), 'a.exe')).report.builds, []);
  // The cookie's magic in a section of a plain program (not after the program's data).
  const fake = pe({ sections: [{ name: '.rdata', data: concat(Uint8Array.from([0x4d, 0x45, 0x49, 0x0c, 0x0b, 0x0a, 0x0b, 0x0e, 0, 0, 8, 40, 0, 0, 6, 164, 0, 0, 1, 44, 0, 0, 1, 55]), noise(3000, 4)) }] });
  assert.deepEqual((await check(fake, 'a.exe')).report.builds, []);
});

test('a .NET program: the CLI header in the data directories', async () => {
  const { report, sum } = await check(withWords([], { dotnet: true }), 'a.exe');
  assert.deepEqual(builds(report), ['dotnet']);
  // It has its row in the program's table; no sign of its own for what is everyday code.
  assert.ok(!ids([...sum.signs, ...sum.notes]).includes('build-dotnet'));
  assert.deepEqual(builds((await check(pe(), 'a.exe')).report), []);
});

test('each builder is told by the mark it leaves, as ASCII or as UTF-16', async () => {
  const cases: [string, string[]][] = [
    ['electron', ['resources\\app.asar', 'ELECTRON_RUN_AS_NODE']],
    ['inno', ['Inno Setup Setup Data (6.2.2)']],
    ['nsis', ['NullsoftInst']],
    ['autoit', ['>>>AUTOIT SCRIPT<<<']],
    ['autoit', ['AU3!EA06']],
    ['pkg', ['pkg/prelude/bootstrap.js']],
    ['sea', ['NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2:1']],
    ['go', ['\xff Go buildinf:']],
  ];
  for (const wide of [false, true]) {
    for (const [id, words] of cases) {
      const { report } = await check(withWords(words, { wide }), 'a.exe');
      assert.deepEqual(builds(report), [id], `${id} ${wide ? 'wide' : 'ascii'}`);
    }
  }
});

test('half a mark is not a mark: Electron without its switch, Node with the fuse still off, "go" in a sentence', async () => {
  for (const words of [['app.asar'], ['Electron'], ['NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2:0'], ['go build later'], ['AutoIt is a language'], ['pkg']]) {
    assert.deepEqual(builds((await check(withWords(words), 'a.exe')).report), [], words.join());
  }
});

test('NSIS and Inno Setup installers are told from what follows the program', async () => {
  const nsis = await check(pe({ overlay: concat(Uint8Array.from([0xef, 0xbe, 0xad, 0xde]), ascii('NullsoftInst'), noise(500, 2)) }), 'Setup.exe');
  assert.deepEqual(builds(nsis.report), ['nsis']);
  const ndata = await check(pe({ sections: [{ name: '.text', data: new Uint8Array(0x200), exec: true }, { name: '.ndata', data: new Uint8Array(0) }] }), 'Setup.exe');
  assert.deepEqual(builds(ndata.report), ['nsis']);
  const inno = await check(pe({ overlay: concat(ascii('rDlPtS'), noise(500, 2)) }), 'Setup.exe');
  assert.deepEqual(builds(inno.report), ['inno']);
  assert.ok(ids(nsis.sum.notes).includes('build-nsis') || ids(nsis.sum.signs).includes('build-nsis'));
});

test('every build has its title, its line and its label in English and Spanish', () => {
  for (const [id, b] of Object.entries(T.builds)) {
    for (const l of ['en', 'es'] as const) {
      assert.ok(b.title[l] && b.line[l] && b.label[l]('3.11'), `${id} ${l}`);
      assert.ok(b.line[l].length < 260, `${id} ${l}: one plain line`);
      assert.doesNotMatch(b.line[l], /\b(is|es) (a )?(malware|virus)\b/i);
    }
    assert.ok(['info', 'warn'].includes(b.level), id);
  }
});

test('an archive holding resources/app.asar is noted as an Electron app', async () => {
  const { sum } = await check(zip([{ name: 'App/resources/app.asar', data: ascii('x') }, { name: 'App/App.exe', data: noise(100, 2) }]), 'App.zip');
  assert.ok(ids(sum.notes).includes('build-electron'));
});

// --- tricks in names --------------------------------------------------------------------------------------------------

test('names: .mp4.scr, a reversed name, a long run of spaces, blank-looking characters', () => {
  assert.deepEqual(inspectName('clip.mp4.scr').signs.map((s) => s.id), ['double-ext']);
  assert.deepEqual(inspectName(`photo.jpg${' '.repeat(40)}.exe`).signs.map((s) => s.id), ['double-ext', 'spaces']);
  assert.deepEqual(inspectName('photo.jpg\u3164\u3164\u3164\u3164\u3164.exe').signs.map((s) => s.id), ['double-ext', 'spaces']);
  assert.deepEqual(inspectName('photo.jpg\u00a0\u00a0\u00a0\u00a0.scr').signs.map((s) => s.id), ['double-ext', 'spaces']);
  assert.deepEqual(inspectName('cheat\u202egpj.exe').signs.map((s) => s.id), ['rtlo']);
  assert.deepEqual(inspectName('my cheat 2026.exe').signs, []);
  assert.deepEqual(inspectName('notes v1.2 final.txt').signs, []);
});

test('scripts and shortcuts inside an archive are each named for what they are', async () => {
  const names = ['a.bat', 'b.cmd', 'c.ps1', 'd.vbs', 'e.js', 'f.hta', 'g.lnk'];
  const { report, sum } = await check(zip(names.map((name) => ({ name: `Cheat/${name}` }))), 'Cheat.zip');
  assert.equal(report.archive.counts.script, 6);
  assert.equal(report.archive.counts.shortcut, 1);
  assert.deepEqual(report.archive.entries.map((e: any) => e.family), ['script', 'script', 'script', 'script', 'script', 'script', 'shortcut']);
  assert.ok(ids(sum.signs).includes('runner-inside'));
  assert.equal(sum.headline.en, T.headlines.archiveRunner.en('ZIP'));
  const tricks = await check(zip([{ name: 'readme.pdf.js' }, { name: `x.mp4${' '.repeat(20)}.hta` }]), 'a.zip');
  assert.ok(ids(tricks.sum.signs).includes('tricky-inside'));
});

// --- archives inside archives ---------------------------------------------------------------------------------------------

test('a ZIP inside a ZIP is listed from its own central directory', async () => {
  const inner = zip([{ name: 'Loader.exe', data: noise(300, 3) }, { name: 'readme.txt' }]);
  const { report, sum } = await check(zip([{ name: 'Cheat/Cheat_Part2.zip', data: inner }, { name: 'Cheat/readme.txt' }]), 'Cheat.zip');
  assert.equal(report.nested.length, 1);
  const n = report.nested[0];
  assert.deepEqual([n.name, n.via, n.format, n.locked, n.counts.files, n.counts.program], ['Cheat/Cheat_Part2.zip', 'listed', 'zip', false, 2, 1]);
  assert.deepEqual(n.entries.map((e: any) => e.name), ['Loader.exe', 'readme.txt']);
  assert.ok(ids(sum.signs).includes('nested-runs'));
  assert.equal(sum.headline.en, T.headlines.archiveNestedRuns.en('ZIP'));
  assert.equal(sum.headline.es, T.headlines.archiveNestedRuns.es('ZIP'));
  assert.equal(sum.level, 'danger');
});

test('a locked archive inside an open one: said, and the outer one is not called clean', async () => {
  const inner = zip([{ name: 'Loader.exe', data: noise(300, 3), encrypted: true }]);
  const { report, sum } = await check(zip([{ name: 'Part2.zip', data: inner }, { name: 'readme.txt' }]), 'Cheat.zip');
  assert.equal(report.archive.counts.encrypted, 0);
  assert.equal(report.nested[0].locked, true);
  assert.ok(ids(sum.signs).includes('nested-locked'));
  assert.equal(sum.headline.en, T.headlines.archiveNestedLocked.en('ZIP'));
  // A locked RAR and a 7z with hidden names, inside, are told the same way.
  const rar = await check(zip([{ name: 'p.rar', data: rar5({ entries: [{ name: 'a.exe', encrypted: true }] }) }]), 'a.zip');
  assert.deepEqual([rar.report.nested[0].format, rar.report.nested[0].locked], ['rar', true]);
  const sz = await check(zip([{ name: 'p.7z', data: sevenZip({ header: 'encoded-aes' }) }]), 'a.zip');
  assert.deepEqual([sz.report.nested[0].format, sz.report.nested[0].locked], ['7z', true]);
});

test('an archive compressed or locked by the outer ZIP is named, never opened', async () => {
  const inner = zip([{ name: 'a.exe' }]);
  const packed = await check(zip([{ name: 'p.zip', data: inner, method: 8 }]), 'a.zip');
  assert.deepEqual([packed.report.nested[0].via, packed.report.nested[0].entries], ['packed', []]);
  assert.ok(ids(packed.sum.signs).includes('nested-unlisted'));
  const locked = await check(zip([{ name: 'p.zip', data: inner, encrypted: true }]), 'a.zip');
  assert.equal(locked.report.nested[0].via, 'locked');
  // A file called .zip that is not one.
  const fake = await check(zip([{ name: 'p.zip', data: ascii('not an archive at all, just text') }]), 'a.zip');
  assert.equal(fake.report.nested[0].via, 'other');
});

test('nesting is bounded in depth and in number', async () => {
  let deep = zip([{ name: 'payload.exe' }]);
  for (let i = 0; i < 6; i++) deep = zip([{ name: `level${i}.zip`, data: deep }]);
  const { report } = await check(deep, 'deep.zip');
  let levels = 0;
  for (let n = report.nested[0]; n; n = n.nested[0]) levels++;
  assert.equal(levels, 3);
  const wide = zip(Array.from({ length: 30 }, (_, i) => ({ name: `p${i}.zip`, data: zip([{ name: 'x.txt' }]) })));
  assert.equal((await check(wide, 'wide.zip')).report.nested.length, 12);
});

test('a ZIP after a program (self-extracting) and a ZIP with a prefix keep their nested list', async () => {
  const inner = zip([{ name: 'Loader.exe' }]);
  const sfx = pe({ overlay: zip([{ name: 'p.zip', data: inner }]) });
  const { report } = await check(sfx, 'Setup.exe');
  assert.equal(report.nested[0]?.counts?.program, 1);
});

// --- the account-theft words, grouped ----------------------------------------------------------------------------------------

test('the indicators are put into groups with one plain line each, in both languages', async () => {
  const { report } = await check(stealerLike(), 'Loader.exe');
  const groups = groupsOf(report.indicators);
  assert.deepEqual(groups.map((g) => g.id), ['browser', 'discord', 'telegram', 'games', 'send-out']);
  assert.equal(T.indicatorGroups.browser.en, 'It mentions where browsers keep saved passwords, cookies and the key that unlocks them.');
  for (const g of GROUPS) assert.ok(T.indicatorGroups[g.id as keyof typeof T.indicatorGroups].en && T.indicatorGroups[g.id as keyof typeof T.indicatorGroups].es, g.id);
  // Every indicator is in one group, once.
  const all = GROUPS.flatMap((g) => g.ids);
  assert.equal(new Set(all).size, all.length);
});

test('an address where data is sent shows only its host, defanged', async () => {
  const { report } = await check(withWords(['https://discord.com/api/webhooks/0/synthetic-test', 'https://api.telegram.org/bot0:synthetic/sendMessage']), 'a.exe');
  const out = groupsOf(report.indicators).find((g) => g.id === 'send-out')!;
  assert.deepEqual(out.items.map((i) => i.word), ['discord[.]com', 'api[.]telegram[.]org']);
  assert.equal(shownWord({ id: 'login-data', word: 'Login Data' }), 'Login Data');
  for (const i of out.items) assert.doesNotMatch(i.word, /[/:]|\.[a-z]/);
});

test('Steam: the settings and sentry files are indicators too', async () => {
  const { report } = await check(withWords(['\\Steam\\config\\config.vdf', 'ssfn*']), 'a.exe');
  assert.deepEqual(ids(report.indicators), ['steam-session']);
  assert.ok(report.indicators[0].count >= 1);
});

test('a plain shortcut and a program with none of this have no builds, no nested list', async () => {
  const { report } = await check(lnk(), 'a.lnk');
  assert.deepEqual([report.builds, report.nested], [[], []]);
});
