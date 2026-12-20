// The extension's pure logic (extension/src/logic.ts, youtube.ts), its two languages, its manifest and its store zip.
// No browser here: the DOM side is checked with dev/watch.html and dev/e2e-extension.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { SIGNALS, type SignalId } from '../src/signals.ts';
import {
  heldKey,
  heldMessage,
  hostKind,
  orderSignals,
  parseVideo,
  popupModel,
  tabState,
  videoFromPage,
  warningModel,
  type TabState,
} from '../extension/src/logic.ts';
import { commentIdFromHref, isOutboundLink, linkTarget, watchVideoId } from '../extension/src/youtube.ts';
// @ts-ignore: plain JavaScript module
import { zip } from '../extension/zip.mjs';

const EXT = join(import.meta.dirname, '..', 'extension');
const readJson = (...p: string[]) => JSON.parse(readFileSync(join(EXT, ...p), 'utf8'));
const ctx = (tracked: string[] = [], dismissed: string[] = []) => ({ tracked: new Set(tracked), dismissed: new Set(dismissed) });
const watch = (id: string) => `https://www.youtube.com/watch?v=${id}`;
// A redirect link the way YouTube writes outside links in descriptions and comments (made-up folder id).
const redirect = (target: string, token = 'abc') =>
  `https://www.youtube.com/redirect?event=video_description&redir_token=${token}&q=${encodeURIComponent(target)}&v=x`;

const LURE = { id: 'lure0000001', title: '[PC] Fortnite Hack Undetected 2026', description: 'Download: https://www.mediafire.com/folder/abc/Loader\nPassword: 1234' };
const CLEAN = { id: 'clean000001', title: 'How to Get 7 FREE SKINS in Fortnite!', description: 'Join my Discord https://discord.gg/abc · use code FM1' };
const ONE = { id: 'one00000001', title: 'Roblox Executor 2026', description: 'Get it here: https://www.mediafire.com/file/abc' };

// --- YouTube URLs ---------------------------------------------------------------------------------------------------

test('watchVideoId: watch pages only', () => {
  assert.equal(watchVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s'), 'dQw4w9WgXcQ');
  assert.equal(watchVideoId('/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(watchVideoId('https://www.youtube.com/'), null);
  assert.equal(watchVideoId('https://www.youtube.com/results?search_query=free+robux'), null);
  assert.equal(watchVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ?v=dQw4w9WgXcQ'), null);
  assert.equal(watchVideoId('https://www.youtube.com/watch?v=<script>'), null);
  assert.equal(watchVideoId('not a url at all ::'), null);
});

test('isOutboundLink: links that leave YouTube, directly or through /redirect', () => {
  assert.equal(isOutboundLink(redirect('https://www.mediafire.com/folder/x')), true);
  assert.equal(isOutboundLink('https://cutt.ly/abc'), true);
  assert.equal(isOutboundLink('/watch?v=dQw4w9WgXcQ&t=30s'), false, 'timestamp');
  assert.equal(isOutboundLink('/hashtag/fortnite'), false, 'hashtag');
  assert.equal(isOutboundLink('/@SomeChannel'), false, 'channel');
  assert.equal(isOutboundLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), false, 'another video');
  assert.equal(isOutboundLink('https://youtu.be/dQw4w9WgXcQ'), false, 'short video link');
  assert.equal(isOutboundLink('javascript:alert(1)'), false);
  assert.equal(isOutboundLink('mailto:someone@example.com'), false);
  assert.equal(isOutboundLink(''), false);
});

test('linkTarget: the real destination of a /redirect link', () => {
  assert.equal(linkTarget(redirect('https://www.mediafire.com/folder/x'))?.hostname, 'www.mediafire.com');
  assert.equal(linkTarget('https://cutt.ly/abc')?.hostname, 'cutt.ly');
  assert.equal(linkTarget('https://www.youtube.com/redirect?event=comments'), null, 'no target');
  assert.equal(linkTarget(redirect('javascript:alert(1)')), null, 'not http');
  assert.equal(linkTarget(redirect('/relative/path')), null, 'not a full address');
  assert.equal(linkTarget('/watch?v=dQw4w9WgXcQ'), null, 'stays on YouTube');
});

test('commentIdFromHref reads the comment id of a permalink', () => {
  assert.equal(commentIdFromHref('/watch?v=abc123def45&lc=UgxAbC123'), 'UgxAbC123');
  assert.equal(commentIdFromHref('/watch?v=abc123def45'), null);
  assert.equal(commentIdFromHref(null), null);
});

// --- what a held click says ----------------------------------------------------------------------------------------

test('hostKind uses the same host lists as the signals', () => {
  assert.equal(hostKind('mediafire.com'), 'file_host');
  assert.equal(hostKind('mega.nz'), 'file_host');
  assert.equal(hostKind('cutt.ly'), 'link_shortener');
  assert.equal(hostKind('linkvertise.com'), 'link_shortener');
  assert.equal(hostKind('discord.gg'), 'chat');
  assert.equal(hostKind('t.me'), 'chat');
  assert.equal(hostKind('example.com'), 'other');
});

test('heldMessage names where the link really goes, without "www."', () => {
  assert.deepEqual(heldMessage(redirect('https://www.mediafire.com/folder/x')), { key: 'heldFileHost', subs: ['mediafire.com'] });
  assert.deepEqual(heldMessage(redirect('https://cutt.ly/abc')), { key: 'heldShortener', subs: ['cutt.ly'] });
  assert.deepEqual(heldMessage(redirect('https://discord.gg/abc')), { key: 'heldChat', subs: ['discord.gg'] });
  assert.deepEqual(heldMessage('https://example.org/x'), { key: 'heldOther', subs: ['example.org'] });
  assert.deepEqual(heldMessage('https://www.youtube.com/redirect?event=comments'), { key: 'heldUnknown', subs: [] });
});

test('heldKey: the same destination counts as the same link, whatever the redirect token', () => {
  assert.equal(heldKey(redirect('https://mega.nz/folder/x', 'one')), heldKey(redirect('https://mega.nz/folder/x', 'two')));
  assert.notEqual(heldKey(redirect('https://mega.nz/folder/x')), heldKey(redirect('https://mega.nz/folder/y')));
});

// --- the state of a tab ------------------------------------------------------------------------------------------

test('parseVideo accepts only the bridge format', () => {
  assert.deepEqual(parseVideo(JSON.stringify(LURE)), LURE);
  assert.deepEqual(parseVideo(JSON.stringify({ ...LURE, extra: 1 })), LURE);
  assert.equal(parseVideo(LURE), null, 'objects do not cross worlds; only strings are expected');
  assert.equal(parseVideo('{"id":1,"title":"x","description":"y"}'), null);
  assert.equal(parseVideo('{not json'), null);
  assert.equal(parseVideo(null), null);
  assert.equal(parseVideo('x'.repeat(200_000)), null);
});

test('videoFromPage needs a title', () => {
  assert.deepEqual(videoFromPage('abc123def45', '  Title ', ' text '), { id: 'abc123def45', title: 'Title', description: 'text' });
  assert.equal(videoFromPage('abc123def45', '   ', 'text'), null);
  assert.deepEqual(videoFromPage('abc123def45', 'Title', undefined), { id: 'abc123def45', title: 'Title', description: '' });
});

test('tabState: not a video, still loading, or data for another video', () => {
  assert.deepEqual(tabState('https://www.youtube.com/', LURE, ctx()), { kind: 'not-video' });
  assert.deepEqual(tabState(watch(LURE.id), null, ctx()), { kind: 'checking', videoId: LURE.id });
  assert.deepEqual(tabState(watch(CLEAN.id), LURE, ctx()), { kind: 'checking', videoId: CLEAN.id }, 'never reuse the previous video');
});

test('tabState: 2+ signals is a lure, 0 or 1 is clean, a tracked video is always a lure', () => {
  const lure = tabState(watch(LURE.id), LURE, ctx());
  assert.equal(lure.kind, 'lure');
  assert.ok(lure.kind === 'lure' && lure.signals.length >= 2 && !lure.tracked && !lure.dismissed);
  assert.deepEqual(tabState(watch(CLEAN.id), CLEAN, ctx()), { kind: 'clean', videoId: CLEAN.id, signals: [] });
  assert.deepEqual(tabState(watch(ONE.id), ONE, ctx()), { kind: 'clean', videoId: ONE.id, signals: ['file_host'] });
  assert.deepEqual(tabState(watch(CLEAN.id), CLEAN, ctx([CLEAN.id])), { kind: 'lure', videoId: CLEAN.id, signals: [], tracked: true, dismissed: false });
  const hidden = tabState(watch(LURE.id), LURE, ctx([], [LURE.id]));
  assert.ok(hidden.kind === 'lure' && hidden.dismissed);
});

// --- what the warning and the popup say --------------------------------------------------------------------------

test('warningModel lists signals in census order, then the census entry', () => {
  const w = warningModel({ signals: ['file_host', 'archive_password'], tracked: true });
  assert.deepEqual(w.items, ['signal_archive_password', 'signal_file_host', 'trackedItem']);
  assert.deepEqual(w.count, { key: 'bannerCount', subs: ['2', String(SIGNALS.length)] });
  assert.deepEqual(warningModel({ signals: [], tracked: true }), { count: { key: 'bannerTrackedOnly', subs: [] }, items: [] });
  assert.deepEqual(orderSignals(['talks_to_ai', 'archive_password']), ['archive_password', 'talks_to_ai']);
});

test('popupModel: one clear message per state', () => {
  const lure = tabState(watch(LURE.id), LURE, ctx()) as TabState;
  assert.equal(popupModel(lure).tone, 'lure');
  assert.equal(popupModel(lure).title.key, 'popupLure');
  assert.equal(popupModel(lure).showAgain, false);
  assert.equal(popupModel(tabState(watch(LURE.id), LURE, ctx([], [LURE.id]))).showAgain, true);
  assert.equal(popupModel(tabState(watch(CLEAN.id), CLEAN, ctx())).tone, 'clean');
  assert.deepEqual(popupModel(tabState(watch(ONE.id), ONE, ctx())).items, ['signal_file_host']);
  assert.equal(popupModel({ kind: 'checking', videoId: 'x' }).title.key, 'popupChecking');
  assert.equal(popupModel({ kind: 'not-video' }).title.key, 'popupNotVideo');
  assert.equal(popupModel(null).title.key, 'popupNoPage');
});

// --- two languages ---------------------------------------------------------------------------------------------------

const LOCALES = readdirSync(join(EXT, '_locales'));
const messages = Object.fromEntries(LOCALES.map((l) => [l, readJson('_locales', l, 'messages.json')])) as Record<string, Record<string, any>>;
const placeholders = (m: any) => (m.message.match(/\$[A-Z_]+\$/gi) ?? []).map((p: string) => p.toLowerCase()).sort();

test('English and Spanish have the same messages and placeholders', () => {
  assert.deepEqual(LOCALES.sort(), ['en', 'es']);
  assert.deepEqual(Object.keys(messages.es).sort(), Object.keys(messages.en).sort());
  for (const key of Object.keys(messages.en)) {
    for (const l of LOCALES) {
      const m = messages[l][key];
      assert.ok(m.message.trim(), `${l}/${key} is empty`);
      assert.deepEqual(placeholders(m), placeholders(messages.en[key]), `${l}/${key} placeholders`);
      for (const p of placeholders(m)) assert.ok(m.placeholders?.[p.slice(1, -1)], `${l}/${key} defines ${p}`);
    }
  }
  assert.equal(messages.en.lang.message, 'en');
  assert.equal(messages.es.lang.message, 'es');
});

test('every signal has a label in both languages; the English one is the label in src/signals.ts', () => {
  for (const s of SIGNALS) {
    assert.equal(messages.en[`signal_${s.id}`]?.message, s.label);
    assert.ok(messages.es[`signal_${s.id}`]?.message, `es label for ${s.id}`);
  }
});

test('every message key the extension uses exists', () => {
  const used = new Set<string>();
  const ids = SIGNALS.map((s) => s.id) as SignalId[];
  const states: (TabState | null)[] = [null, { kind: 'not-video' }, { kind: 'checking', videoId: 'x' }];
  for (const signals of [[], ids.slice(0, 1), ids]) {
    states.push({ kind: 'clean', videoId: 'x', signals });
    for (const tracked of [true, false]) for (const dismissed of [true, false]) states.push({ kind: 'lure', videoId: 'x', signals, tracked, dismissed });
  }
  for (const s of states) {
    const m = popupModel(s);
    for (const k of [m.title.key, m.body?.key, ...m.items]) if (k) used.add(k);
  }
  for (const href of [redirect('https://mega.nz/x'), redirect('https://bit.ly/x'), redirect('https://t.me/x'), 'https://example.com/', '/redirect']) {
    used.add(heldMessage(href).key);
  }
  // Keys passed to t('…') in the scripts.
  for (const f of readdirSync(join(EXT, 'src'))) {
    for (const [, key] of readFileSync(join(EXT, 'src', f), 'utf8').matchAll(/\bt\(\s*'(\w+)'/g)) used.add(key);
  }
  for (const [, key] of readFileSync(join(EXT, 'manifest.json'), 'utf8').matchAll(/__MSG_(\w+)__/g)) used.add(key);
  for (const key of used) for (const l of LOCALES) assert.ok(messages[l][key], `${l} is missing "${key}"`);
  assert.ok(used.size > 30);
});

test('store limits: the description fits in 132 characters', () => {
  for (const l of LOCALES) assert.ok(messages[l].extDescription.message.length <= 132, `${l} description is too long`);
});

// --- the privacy promise -----------------------------------------------------------------------------------------

test('the manifest asks for no permissions and names only files that exist', () => {
  const manifest = readJson('manifest.json');
  for (const key of ['permissions', 'optional_permissions', 'host_permissions', 'optional_host_permissions', 'externally_connectable', 'content_security_policy']) {
    assert.equal(manifest[key], undefined, `manifest has ${key}`);
  }
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.default_locale, 'en');
  for (const icon of [...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)] as string[]) {
    assert.ok(statSync(join(EXT, icon)).size > 0, icon);
    const png = readFileSync(join(EXT, icon));
    assert.equal(png.toString('ascii', 1, 4), 'PNG', `${icon} is a PNG`);
    assert.equal(png.readUInt32BE(16), Number(icon.match(/(\d+)\.png$/)?.[1]), `${icon} has its stated size`);
  }
  for (const c of manifest.content_scripts) assert.deepEqual(c.matches, ['https://www.youtube.com/*']);
});

test('the extension code makes no network requests and runs no remote code', () => {
  const allowedUrls = new Set([
    'https://www.youtube.com/', // base for resolving relative links, never requested
    'http://www.w3.org/2000/svg', // SVG namespace
    'https://github.com/Ruby570bocadito/baitline', // the popup's "Source code" link, opened only by the student
    'https://${host}/', // text handed to the signal tests in hostKind(), never requested
  ]);
  for (const f of readdirSync(join(EXT, 'src'))) {
    const code = readFileSync(join(EXT, 'src', f), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|importScripts|\beval\s*\(|new Function\b/, f);
    for (const [url] of code.matchAll(/https?:\/\/[^\s'"`)]+/g)) assert.ok(allowedUrls.has(url), `${f} mentions ${url}`);
  }
});

// --- the store zip -----------------------------------------------------------------------------------------------

test('zip() writes an archive that reads back byte for byte', () => {
  const files = [
    { name: 'manifest.json', data: Buffer.from('{"a":1}') },
    { name: '_locales/es/messages.json', data: Buffer.from('«señal» '.repeat(50)) },
    { name: 'icons/icon16.png', data: readFileSync(join(EXT, 'icons', 'icon16.png')) },
  ];
  const archive: Buffer = zip(files);
  assert.deepEqual(zip(files), archive, 'reproducible');
  const end = archive.length - 22;
  assert.equal(archive.readUInt32LE(end), 0x06054b50);
  assert.equal(archive.readUInt16LE(end + 10), files.length);
  let p = archive.readUInt32LE(end + 16);
  for (const f of files) {
    assert.equal(archive.readUInt32LE(p), 0x02014b50);
    const method = archive.readUInt16LE(p + 10);
    const size = archive.readUInt32LE(p + 20);
    const nameLength = archive.readUInt16LE(p + 28);
    const local = archive.readUInt32LE(p + 42);
    assert.equal(archive.toString('utf8', p + 46, p + 46 + nameLength), f.name);
    const start = local + 30 + archive.readUInt16LE(local + 26);
    const body = archive.subarray(start, start + size);
    assert.deepEqual(method === 8 ? inflateRawSync(body) : body, f.data, f.name);
    p += 46 + nameLength;
  }
});
