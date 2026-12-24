// The rules set v3.1 brought (23 Dec 2026), as the current set keeps them (v3.2 only takes false alarms away:
// test/signals-v32.test.ts): what the title gives away. Two signs that count only beside another one (bait_title and
// download_link), a gate without the everyday uses of its words, more link lockers, and one count for the pair of links that
// class notes come with. Every lure is made up; the honest videos are in test/helpers/honest-videos.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SIGNALS, isChatHost, isShortener, offerSpan, scoreVideo, signalSpans, type SignalId } from '../src/signals.ts';
import { FROZEN } from '../analysis/frozen/index.ts';
import { HONEST } from './helpers/honest-videos.ts';
import { NO_RAW, rawExports } from './helpers/raw-exports.ts';

const signs = (title: string, description: string) => scoreVideo(title, description).signals;
const words = (title: string) => {
  const s = offerSpan(title);
  return s && title.slice(s.start, s.end);
};
const SITE = 'https://example.invalid/fixture';
const PLACE = 'Link in the pinned comment';

test('v3.1 has the ten signals of v3.0 and two that count only beside another, and the current set keeps them all', () => {
  assert.equal(FROZEN['v3.1'].SIGNAL_SET, 'v3.1');
  assert.deepEqual(FROZEN['v3.1'].SIGNALS.map((s) => s.id), [...FROZEN['v3.0'].SIGNALS.map((s) => s.id), 'bait_title', 'download_link']);
  assert.deepEqual(SIGNALS.slice(0, 12).map((s) => s.id), FROZEN['v3.1'].SIGNALS.map((s) => s.id));
  assert.deepEqual(SIGNALS.filter((s) => s.beside).map((s) => s.id), ['bait_title', 'download_link']);
  assert.ok(FROZEN['v3.1'].SIGNALS.filter((s) => s.beside).every((s) => !s.strong && s.since === 'v3.1'));
});

/** Titles that hand something over: a crack, a key generator, a hacked app, a generator, a script, a cheat for a game. */
const GIVEN: [title: string, quoted: string][] = [
  ['Photoshop Crack 2026 | Free Download (fixture)', 'Photoshop Crack'],
  ['Free Download FL Studio Full Version Cracked (fixture)', 'FL Studio Full Version Cracked'],
  ['Windows 11 Activator 2026 (fixture)', 'Windows 11 Activator'],
  ['KMSPico v10 portable (fixture)', 'KMSPico'],
  ['Music Premium APK, no ads (fixture)', 'Premium APK'],
  ['Netflix MOD APK December (fixture)', 'MOD APK'],
  ['Discord Nitro Generator 2026 (fixture)', 'Nitro Generator'],
  ['Generador de Robux gratis (fixture)', 'Generador de Robux'],
  ['Blox Fruits script no key (fixture)', 'Blox Fruits script'],
  ['Meow Hub keyless (fixture)', 'Hub keyless'],
  ['Steal a Brainrot best script (fixture)', 'Steal a Brainrot best script'],
  ['Free Warzone unlock all tool (fixture)', 'Warzone unlock all'],
  ['Fortnite aimbot free download (fixture)', 'aimbot'],
  ['Roblox executor keyless (fixture)', 'Roblox executor'],
  ['Hack para Brawl Stars gratis (fixture)', 'Hack para Brawl Stars'],
];

test('the title that offers it counts beside any other sign, and never alone', () => {
  for (const [t, quoted] of GIVEN) {
    assert.deepEqual(scoreVideo(t, 'Thanks for watching, subscribe for more!'), { signals: [], score: 0, verdict: 'clean' }, `alone: ${t}`);
    for (const [d, id] of [
      [PLACE, 'link_in_pinned_comment'],
      ['Password: 1234', 'archive_password'],
      ['https://www.mediafire.com/fixture', 'file_host'],
      ['https://cutt.ly/fixture', 'link_shortener'],
      ['100% undetected', 'undetected_claim'],
    ] as [string, SignalId][]) {
      assert.deepEqual(scoreVideo(t, d), { signals: [id, 'bait_title'], score: 2, verdict: 'lure' }, `${t} | ${d}`);
    }
    assert.equal(words(t), quoted, t);
  }
});

test('a cheat only named, or a paid app "for free", needs something that hands it over', () => {
  // "Best cheats of 2026" may review one that is sold: a short link to a shop is not enough.
  const named = 'Best Valorant cheats 2026 (fixture)';
  assert.deepEqual(signs(named, 'My gear: https://bit.ly/fixture'), ['link_shortener']);
  assert.deepEqual(signs(named, 'Download: https://bit.ly/fixture'), ['link_shortener', 'bait_title']);
  assert.deepEqual(signs(named, 'https://www.mediafire.com/fixture'), ['file_host', 'bait_title']);
  assert.deepEqual(signs(named, `Buy it here: ${SITE}`), []);
  // A paid one calls itself undetected too, and its shop has a Discord: one weak sign is not enough for a cheat only named.
  assert.deepEqual(signs('I tested the safest R6 cheats (fixture)', `Undetected since 2024. Purchase here: ${SITE}\nJoin our Discord: https://discord.gg/fixture`), ['undetected_claim']);
  assert.deepEqual(signs('Warzone unlock all service (fixture)', `Purchase here: ${SITE}\nDiscord: https://discord.gg/fixture`), []);
  // A paid app for free is often a trial or an offer of its maker.
  const paid = 'CapCut Pro Free 2026 (fixture)';
  assert.deepEqual(signs(paid, 'https://bit.ly/fixture'), ['link_shortener']);
  assert.deepEqual(signs(paid, PLACE), ['link_in_pinned_comment', 'bait_title']);
  assert.deepEqual(signs(paid, `Download: ${SITE}`), ['bait_title', 'download_link']);
  for (const t of ['CapCut Pro free trial (fixture)', 'Canva Pro free for students (fixture)', 'Office gratis para estudiantes, versi\u00F3n completa gratis (fixture)']) {
    assert.ok(!signs(t, `${PLACE}\nDownload: ${SITE}`).includes('bait_title'), t);
  }
});

test('a link to the download on a site that is no official store: only under a title that offers it, and never alone', () => {
  const t = 'Photoshop Crack 2026 (fixture)';
  for (const d of [`Download: ${SITE}`, `Download Link \u2728\n${SITE}`, `Descarga \u{1F447}\n${SITE}`, `Get the crack here ${SITE}`, SITE, `Link: ${SITE}`]) {
    assert.deepEqual(scoreVideo(t, d), { signals: ['bait_title', 'download_link'], score: 2, verdict: 'lure' }, d);
    assert.deepEqual(signalSpans(d, ['download_link']).map((s) => d.slice(s.start, s.end)), [SITE], d);
  }
  // The makers\u2019 own sites, also behind a network that pays for sending buyers there, the stores, social networks, chats, tips, and links that say what else they are.
  for (const d of [
    'https://www.adobe.com/products/photoshop.html', 'Download: https://helpx.adobe.com/fixture', 'https://store.steampowered.com/app/1', 'https://play.google.com/store/apps/details?id=x',
    'Download: https://adobe.prf.hn/click/fixture', 'https://www.instagram.com/fixture', 'https://www.tiktok.com/@fixture', 'https://www.patreon.com/fixture', 'https://www.modrinth.com/fixture',
    `My camera: ${SITE}`, `Music by Fixture: ${SITE}`, `Sponsor: ${SITE}`,
  ]) {
    assert.deepEqual(signs(t, d), [], d);
  }
  // With no other link, the chat of a video that hands something over is where it sends for it; other titles just have a chat.
  assert.deepEqual(signs(t, 'Discord: https://discord.gg/fixture'), ['bait_title', 'download_link']);
  assert.deepEqual(signs('Best Valorant cheats 2026 (fixture)', 'Discord: https://discord.gg/fixture'), []);
  assert.deepEqual(signs('CapCut Pro Free 2026 (fixture)', 'Discord: https://discord.gg/fixture'), []);
  // The same link under other titles says nothing.
  for (const other of ['My drawing process (fixture)', 'Photoshop for beginners (fixture)', 'Minecraft modpack download (fixture)', 'Free study planner PDF (fixture)', 'Is Photoshop crack safe? The truth (fixture)']) {
    assert.deepEqual(signs(other, `Download: ${SITE}`), [], other);
  }
  // A page anybody makes on Google Sites is no official site; one more sign does not count the link twice.
  assert.deepEqual(signs(t, 'Download: https://sites.google.com/view/fixture'), ['bait_title', 'download_link']);
  assert.deepEqual(signs(t, `Download: ${SITE}\nMirror: https://www.mediafire.com/fixture`), ['file_host', 'bait_title']);
});

test('a title that warns, asks, tells a story or makes a game of its own offers nothing', () => {
  for (const t of [
    'Photoshop crack: is it safe? (fixture)', "Don't download the Photoshop crack (fixture)", 'The truth about free Robux generators (fixture)', 'FL Studio crack explained (fixture)', 'I tried 5 Fortnite aimbots so you don\'t have to (fixture)',
    'Nitro generator scam (fixture)', 'Generadores de Robux: por qu\u00E9 son estafas (fixture)', 'How Fortnite aimbots work (fixture)', 'Roblox Studio: auto farm script no key needed (fixture)', 'How to make a Roblox script hub, free (fixture)',
    'Mod menu for GTA 5 story mode, free (fixture)', 'How to crack NEET in the first attempt, free notes (fixture)', 'Photoshop alternatives, no crack (fixture)',
  ]) {
    for (const d of [PLACE, 'https://bit.ly/fixture', `Download: ${SITE}`, 'Password: 1234']) assert.ok(!signs(t, d).some((s) => s === 'bait_title' || s === 'download_link'), `${t} | ${d}`);
    assert.equal(offerSpan(t), null, t);
  }
  // Saying that it is no scam is not a warning.
  assert.deepEqual(signs('Photoshop crack free download, not a scam (fixture)', PLACE), ['link_in_pinned_comment', 'bait_title']);
  // GTA 6 for a phone has its own sign, and is not counted twice.
  assert.deepEqual(signs('GTA 6 Mobile APK free download (fixture)', SITE), ['fake_release']);
});

test('the gate leaves out the everyday uses of its words', () => {
  for (const t of [
    'Python cheat sheet (fixture)', 'GTA 5 cheat codes (fixture)', 'My cheat day (fixture)', 'The Sims 4 cheats (fixture)', '10 study hacks (fixture)', 'Hacks for exams (fixture)', 'Trucos y hacks para estudiar (fixture)',
    'Minecraft building hacks (fixture)', 'Java executor service (fixture)', 'Fuel injector cleaning (fixture)', 'ESP32 project (fixture)', 'ESP-8266 weather station (fixture)',
    'How to crack NEET (fixture)', 'Crack the coding interview (fixture)', 'How to crack passwords with hashcat (fixture)', 'Cracked screen repair (fixture)', 'Mbapp\u00E9, un crack del f\u00FAtbol (fixture)', 'Premiere Pro free transitions (fixture)', 'CapCut Pro free templates (fixture)',
  ]) {
    assert.deepEqual(signs(t, `${PLACE}\nDownload the PDF: https://discord.gg/fixture`), [], t);
  }
  // Their other uses still open it, and so do scripts for a game executor.
  for (const t of ['Fortnite cheats 2026 (fixture)', 'Hacks for Roblox (fixture)', 'Valorant ESP (fixture)', 'Photo Editor Crack (fixture)', 'Meow Hub keyless (fixture)', 'Steal a Brainrot script auto steal (fixture)']) {
    assert.ok(signs(t, PLACE).includes('link_in_pinned_comment'), t);
  }
});

test('a short link and a shared file count as one sign under an ordinary title, and as two where the title or the text offers a download', () => {
  const both = 'Notes: https://www.mediafire.com/fixture\nMy course: https://cutt.ly/fixture';
  assert.deepEqual(scoreVideo('History notes, unit 3 (fixture)', both), { signals: ['link_shortener'], score: 1, verdict: 'suspicious' });
  assert.deepEqual(signs('Roblox Studio lesson 4: an executor-proof game (fixture)', both), ['link_shortener']);
  // The ones everybody uses say nothing there, one or both; under a title about a cheat they still do.
  const everyday = 'Notes: https://drive.google.com/fixture\nMy course: https://bit.ly/fixture';
  assert.deepEqual(signs('History notes, unit 3 (fixture)', everyday), []);
  assert.deepEqual(signs('Fortnite cheats explained (fixture)', everyday), ['link_shortener', 'file_host']);
  assert.equal(scoreVideo('Fortnite cheats (fixture)', both).verdict, 'lure');
  assert.equal(scoreVideo('Loader 2026 (fixture)', 'Mirror 1: https://mega.nz/fixture\nMirror 2: https://bit.ly/fixture').verdict, 'lure');
  // With any third sign, all of them count.
  for (const d of [both, everyday]) assert.deepEqual(signs('History notes, unit 3 (fixture)', `${d}\nPassword: 1234`), ['archive_password', 'link_shortener', 'file_host']);
  // "Password: none" locks nothing.
  assert.deepEqual(signs('Minecraft modpack (fixture)', 'https://www.mediafire.com/fixture\nPassword: none'), ['file_host']);
  assert.deepEqual(signs('Paquete de mods (fixture)', 'Contrase\u00F1a: no tiene'), []);
});

test('link lockers and Discord invite links are read, on their own site only', () => {
  for (const host of ['linkvertise.net', 'loot-links.com', 'sub4unlock.io', 'link-unlocker.com', 'rkns.link', 'cuty.io', 'bstlar.com', 'ouo.press', 'sfl.gl']) {
    assert.ok(isShortener(host) && isShortener(`www.${host}`), host);
    assert.ok(!isShortener(`not${host}`) && !isShortener(`${host}.example`), host);
  }
  assert.ok(isChatHost('dsc.gg'));
  assert.deepEqual(signs('Roblox executor (fixture)', 'Get the script: https://dsc.gg/fixture'), ['chat_download', 'bait_title']);
  // Short names that are also words are never put back together from pieces.
  assert.deepEqual(signs('Music theory (fixture)', 'We play in v. gd and bc. vc today'), []);
});

test('advice against such links points to none, and a Discord for help hands out nothing', () => {
  const t = 'GTA 6 on PC: setup guide (fixture)';
  for (const d of [
    'Avoid repacks, mirrors, links in comments and \u201Call-in-one\u201D downloads.', 'Beware of any link in the pinned comment.', "Don't trust links in the comments.", 'Never open a link in the first comment.',
    'Evita los enlaces en los comentarios.', 'Cuidado con el link del comentario fijado.', 'No abras enlaces en los comentarios.',
  ]) {
    assert.ok(!signs(t, d).includes('link_in_pinned_comment'), d);
  }
  // The same words after another subject still point to it.
  for (const d of ["Don't use other links, mine is in the pinned comment", 'Avoid the fakes! Link in the pinned comment', 'No uses otros: link en el comentario fijado']) {
    assert.ok(signs(t, d).includes('link_in_pinned_comment'), d);
  }
  for (const d of ['Discord to get help with glitches: https://discord.gg/fixture', 'Get support on Discord: https://discord.gg/fixture', 'Get notified: https://discord.gg/fixture']) {
    assert.ok(!signs(t, d).includes('chat_download'), d);
  }
  assert.ok(signs(t, 'Get the key on Discord: https://discord.gg/fixture').includes('chat_download'));
});

test('honest videos that share words with the lures: none gets the full warning', () => {
  assert.ok(HONEST.length >= 80);
  const warned = (score: (t: string, d: string) => { verdict: string }) => HONEST.filter(([t, d]) => score(t, d).verdict === 'lure').map(([t]) => t);
  assert.deepEqual(warned(scoreVideo), []);
  assert.equal(warned(FROZEN['v3.0'].scoreVideo).length, 23, 'v3.0 warned on these');
});

test('what the title offers is found through the disguises a person reads, and quoted as written', () => {
  assert.equal(words('Ph\u043Et\u043Eshop Cr\u0430ck 2026 (fixture)'), 'Ph\u043Et\u043Eshop Cr\u0430ck');
  assert.equal(words('\u{1D40F}\u{1D421}\u{1D428}\u{1D42D}\u{1D428}\u{1D42C}\u{1D421}\u{1D428}\u{1D429} \u{1D402}\u{1D42B}\u{1D41A}\u{1D41C}\u{1D424} (fixture)'), '\u{1D40F}\u{1D421}\u{1D428}\u{1D42D}\u{1D428}\u{1D42C}\u{1D421}\u{1D428}\u{1D429} \u{1D402}\u{1D42B}\u{1D41A}\u{1D41C}\u{1D424}');
  assert.equal(offerSpan(''), null);
  assert.equal(offerSpan('My first vlog (fixture)'), null);
});

// The private raw exports, where they are on this machine: counts only. No video, title or label of run 2026-12-20T1529, kept
// for the blind round, was read for v3.1; these two sums over both runs are all that was seen of it (docs/ROUND2.md).
test('on the distinct videos of the two raw exports: what frozen v3.1 changes against frozen v3.0 (counts only, docs/DATA.md)', { skip: NO_RAW }, () => {
  const count = { lures: { videos: 0, before: 0, after: 0, dropped: 0 }, control: { videos: 0, before: 0, after: 0, dropped: 0 } };
  for (const v of rawExports().videos) {
    const c = count[v.group === 'control' ? 'control' : 'lures'];
    const before = FROZEN['v3.0'].scoreVideo(v.title, v.description).verdict === 'lure';
    const after = FROZEN['v3.1'].scoreVideo(v.title, v.description).verdict === 'lure';
    c.videos++;
    if (before) c.before++;
    if (after) c.after++;
    if (before && !after) c.dropped++;
  }
  assert.deepEqual(count, { lures: { videos: 849, before: 211, after: 443, dropped: 0 }, control: { videos: 365, before: 2, after: 4, dropped: 0 } });
});
