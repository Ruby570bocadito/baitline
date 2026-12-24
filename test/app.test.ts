// Baitline on a phone, as web/app-page.mjs writes it: the page (CSP-safe, both languages), what the phone reads to install
// it (the manifest, its icons and its pictures) and the service worker, run here with a stand-in network. The rule that
// matters most: what a student shares arrives in the page's address, and no request may carry it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { ANGLER_BOX, EYES, ROD_ROOT } from '../web/src/abismo/art/angler.js';
import { PAL_BOX, PAL_LAMP } from '../web/src/abismo/art/pal.js';
import { readText } from '../web/src/abismo/lib/read-text.js';
import { MANIFEST, sharedIn } from '../web/src/app/address.js';
import { QR } from '../web/src/app/qr.js';
import { RIG } from '../web/src/app/rig.js';
import { readShared, short, wordsSayMore } from '../web/src/app/shared.js';
import { ADDRESS, APP } from '../web/src/app/text.js';

const ROOT = join(import.meta.dirname, '..');
const read = (...p: string[]) => readFileSync(join(ROOT, ...p), 'utf8');
const LANGS = ['en', 'es'] as const;

// The builder bundles with esbuild, a dev dependency: the census job installs nothing, so there these tests are skipped.
const hasEsbuild = (() => {
  try {
    createRequire(import.meta.url).resolve('esbuild');
    return true;
  } catch {
    return false;
  }
})();
const skip = !hasEsbuild && 'esbuild is not installed (the census job installs nothing)';
const mod: any = hasEsbuild ? await import('../web/app-page.mjs') : null;
/** The built site's /app, once for every test that reads it. */
const built = hasEsbuild
  ? await (async () => {
      const out = mkdtempSync(join(tmpdir(), 'baitline-app-page-'));
      try {
        const dir = await mod.buildApp(out);
        const files = Object.fromEntries(['index.html', 'app.css', 'lang.js', 'page.js'].map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
        return { ...files, manifests: LANGS.map((l) => JSON.parse(readFileSync(join(out, MANIFEST[l]), 'utf8'))), worker: readFileSync(join(out, 'app-sw.js'), 'utf8') } as any;
      } finally {
        rmSync(out, { recursive: true, force: true });
      }
    })()
  : null;

// --- what is shared ---------------------------------------------------------------------------------------------------

const LURE = 'Free Robux here, password: 1234, turn off your antivirus';

test('what an app shares is found in the page’s address, and nothing else is taken for it', () => {
  assert.deepEqual(sharedIn('?title=A&text=B&url=https%3A%2F%2Fyoutu.be%2Fx'), { title: 'A', text: 'B', url: 'https://youtu.be/x' });
  assert.deepEqual(sharedIn('?text=%20hello%20'), { title: '', text: 'hello', url: '' });
  for (const nothing of ['', '?', '?lang=es', '?title=&text=&url=', '?text=%20']) assert.equal(sharedIn(nothing), null, nothing);
});

test('each app’s way of sharing leads to the same thing: the id of the video', () => {
  const id = 'bltLureVid1';
  for (const parts of [
    { text: `https://youtube.com/watch?v=${id}&si=MadeUpShareCode0` }, // the YouTube app on Android
    { title: 'Watch "Some video" on YouTube', text: `https://youtu.be/${id}?si=abcdef` },
    { title: 'Some video - YouTube', url: `https://www.youtube.com/watch?v=${id}&t=12s` }, // a browser
    { text: `mira esto https://m.youtube.com/shorts/${id} jaja` }, // a chat
    { text: `${'bla '.repeat(1100)} https://youtu.be/${id}` }, // a long message with the link at the end
  ]) assert.deepEqual(readShared(parts).target, { kind: 'video', id }, JSON.stringify(parts).slice(0, 90));
  assert.equal(readShared({ url: 'https://x.com/someone/status/1234567890123456789' }).target.kind, 'post');
  assert.deepEqual(readShared({ text: 'https://vm.tiktok.com/ZN/' }).target, { kind: 'closed', name: 'TikTok', chat: false });
  assert.deepEqual(readShared({ text: 'https://discord.gg/madeupcode' }).target, { kind: 'closed', name: 'Discord', chat: true });
});

test('the card says the name of the video and never shows a link', () => {
  const says = (parts: { title?: string; text?: string; url?: string }) => readShared(parts).says;
  assert.equal(says({ title: 'Watch "A free aimbot" on YouTube', text: 'https://youtu.be/bltLureVid1' }), 'A free aimbot');
  assert.equal(says({ title: 'Mira "Un aimbot gratis" en YouTube', text: 'https://youtu.be/bltLureVid1' }), 'Un aimbot gratis');
  assert.equal(says({ title: 'A free aimbot - YouTube', url: 'https://www.youtube.com/watch?v=bltLureVid1' }), 'A free aimbot');
  assert.equal(says({ text: 'https://youtu.be/bltLureVid1' }), '');
  assert.equal(says({ text: 'get it at mega.nz/file/abc now\nsecond line' }), 'get it at now');
  assert.equal(short('one two three four', 10), 'one two…');
  assert.equal(short('  short   text '), 'short text');
  assert.ok([...short('🙂'.repeat(200), 84)].length <= 84, 'cut by letters, not in the middle of one');
});

test('a message is read here; its words win when they say more than the link', () => {
  assert.equal(readShared({ text: LURE }).words!.verdict, 'lure');
  assert.equal(readShared({ text: LURE }).target.kind, 'not-link');
  const both = readShared({ text: `${LURE} https://youtu.be/bltFairVid1` });
  assert.equal(both.target.kind, 'video');
  assert.ok(wordsSayMore(both.words, 'clean') && wordsSayMore(both.words, undefined) && !wordsSayMore(both.words, 'lure'));
  assert.equal(readShared({ text: 'https://youtu.be/bltFairVid1' }).words, null);
  assert.ok(!wordsSayMore(null, 'clean'));
  assert.equal(readShared({ text: 'see you at seven' }).words!.verdict, 'clean');
  // A link to a file host is a sign by itself; any other page is only a page Baitline does not open.
  const host = readShared({ title: 'setup.zip', url: 'https://www.mediafire.com/file/madeup/setup.zip/file' });
  assert.deepEqual([host.words!.ids, host.host], [['file_host'], 'mediafire[.]com']);
  assert.deepEqual([readShared({ url: 'https://example.com/a' }).words!.verdict, readShared({ url: 'https://example.com/a' }).host], ['clean', 'example[.]com']);
});

// --- the words --------------------------------------------------------------------------------------------------------

test('every text is in both languages, and none of them promises that something is safe', () => {
  let n = 0;
  const walk = (v: any, path: string) => {
    if (!v || typeof v !== 'object') return;
    if ('en' in v || 'es' in v) {
      n++;
      for (const l of LANGS) {
        const said = [v[l]].flat().map((t: any) => (typeof t === 'function' ? `${t('A title', 1)} ${t('', 3)}` : t));
        assert.ok(said.length && said.every((t: any) => typeof t === 'string' && t.trim()), `${path}.${l}`);
        assert.doesNotMatch(said.join(' '), /\b(?:safe|clean|segur[oa]s?|limpi[oa]s?|infect\w*|v[ií]ctimas?|victims?)\b/i, `${path}.${l}`);
        assert.doesNotMatch(said.join(' '), /\bhttps?:\/\//i, `${path}.${l}: no live link`);
      }
    } else for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  walk(APP, 'APP');
  assert.ok(n > 40);
});

test('the made-up example of the first screen is bait by the census’s own rules, in both languages', () => {
  for (const l of LANGS) {
    const r = readText(APP.bait[l])!;
    assert.equal(r.verdict, 'lure', l);
    assert.ok(r.ids.length >= 3, l);
  }
});

test('the warning for a group names the video and never its link', () => {
  for (const l of LANGS) {
    const said = APP.warn.text[l]('GTA 6 for PC', 4);
    assert.ok(said.includes('GTA 6 for PC') && said.includes('4') && said.trimEnd().endsWith(':'), said);
    assert.doesNotMatch(said, /undefined|null|NaN/);
  }
  // page.js adds the address of Baitline, and of nothing else.
  assert.match(read('web', 'src', 'app', 'page.js'), /const url = `https:\/\/\$\{ADDRESS\}`;/);
  assert.equal(ADDRESS, 'baitline.vercel.app/app');
});

test('the QR code is the one of that address', () => {
  assert.equal(QR.size, 29);
  assert.match(QR.path, /^M[\dhvzM -]+$/);
  assert.ok(read('web', 'src', 'app', 'qr.js').includes(`https://${ADDRESS}`), 'if the address changes, make the code again and read it back');
});

test('the picture moves by the measures of the drawings', () => {
  assert.deepEqual(RIG.angler, ANGLER_BOX.slice(2));
  assert.deepEqual(RIG.root, ROD_ROOT);
  assert.deepEqual(RIG.eye, [EYES.near.x, EYES.near.y]);
  assert.deepEqual(RIG.fish, PAL_BOX.slice(2));
  assert.deepEqual(RIG.lamp, PAL_LAMP);
});

// --- the page ---------------------------------------------------------------------------------------------------------

test('the page keeps the site’s policy and is in both languages', { skip }, () => {
  const html: string = built['index.html'];
  assert.doesNotThrow(() => mod.assertCspSafe(html));
  assert.deepEqual([...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]), ['/app/lang.js', '/app/page.js']);
  assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]), ['/shell/shell.css', '/app/app.css']);
  assert.match(html, /<link rel="canonical" href="https:\/\/baitline\.vercel\.app\/app">/);
  assert.doesNotMatch(html, /rel="manifest"/, 'its first script names the manifest, in the page’s language');
  assert.equal((html.match(/data-l="en"/g) ?? []).length, (html.match(/data-l="es"/g) ?? []).length);
  assert.doesNotMatch(html, /undefined|\[object|NaN/);
  assert.doesNotMatch(built['app.css'], /url\(|@import/, 'its stylesheet loads nothing');
  // Every element the script looks for by its id is in the page, once.
  const wanted = [...new Set([...read('web', 'src', 'app', 'page.js').matchAll(/\$\('#([\w-]+)'\)/g)].map((m) => m[1]))];
  assert.ok(wanted.length >= 12);
  for (const id of wanted) assert.equal(html.split(` id="${id}"`).length, 2, `#${id}`);
  // And so is every part of the picture.
  for (const cls of ['layer dark', 'layer half', 'layer lit', 'monster', 'catch', 'mate', 'rod-line', 'glow g1', 'a-pupil', 'a-pupil-far', 'say']) assert.ok(html.includes(`class="${cls}`), cls);
});

test('a page of the site does not offer to install it: only /app names the manifest', async () => {
  const { head } = await import('../web/src/shell/shell.mjs');
  const shell = { css: '/shell/shell.css', fonts: { text: '/a.woff2', display: '/b.woff2' } };
  assert.doesNotMatch(head({ path: '/week', title: { en: 'A', es: 'B' }, description: { en: 'A', es: 'B' }, script: '/week/lang.js', shell }), /manifest/);
});

test('the first script is small and the second one sends only through the two link checks', { skip }, () => {
  assert.ok(built['lang.js'].length < 2500, `${built['lang.js'].length} bytes: it holds the page until it has run`);
  const js: string = built['page.js'];
  assert.ok(js.length < 160_000, `${js.length} bytes`);
  assert.doesNotMatch(js, /XMLHttpRequest|sendBeacon|WebSocket|EventSource|\beval\(|new Function|innerHTML|insertAdjacentHTML|document\.write/);
  assert.deepEqual([...new Set([...js.matchAll(/["'`](\/api\/[\w-]+)/g)].map((m) => m[1]))].sort(), ['/api/post', '/api/video']);
  assert.doesNotMatch(js, /["'`]\/api\/explain/);
  // Nothing is stored but the language, which lang-pick.js keeps for every page.
  assert.doesNotMatch(js, /indexedDB|sessionStorage|document\.cookie/);
  assert.deepEqual([...new Set([...js.matchAll(/localStorage\.(?:setItem|getItem)\(([^,)]+)/g)].map((m) => m[1]))].length <= 1, true);
});

test('the site serves /app like its other pages, and the policy has a part about it', () => {
  const { rewrites } = JSON.parse(read('vercel.json'));
  for (const source of ['/app', '/app/']) assert.ok(rewrites.some((r: any) => r.source === source && r.destination === '/app/index.html'), source);
  assert.ok(read('web', 'public', 'sitemap.xml').includes(`<loc>https://${ADDRESS}</loc>`));
  const policy = read('web', 'public', 'privacy.html');
  for (const l of LANGS) assert.ok(policy.includes(`<section id="${l}-app"`), l);
});

// --- what the phone reads to install it -------------------------------------------------------------------------------

/** Width and height, from the first bytes of a PNG. */
const sizeOf = (file: string) => {
  const png = readFileSync(file);
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a', file);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

test('the two manifests are one app, each in its language', { skip }, () => {
  const [en, es] = built.manifests;
  const words = new Set(['lang', 'description', 'screenshots', 'shortcuts']);
  for (const key of Object.keys(en)) if (!words.has(key)) assert.deepEqual(es[key], en[key], key);
  assert.deepEqual([en.lang, es.lang], ['en', 'es']);
  assert.deepEqual([en.description, es.description], [APP.description.en, APP.description.es]);
  assert.ok(es.screenshots.every((s: any) => s.src.endsWith('-es.png')) && en.screenshots.every((s: any) => !s.src.endsWith('-es.png')));
  for (const l of LANGS) assert.ok(built['lang.js'].includes(MANIFEST[l]), l);
});

test('each manifest has what Android needs to install Baitline and put it in the Share menu', { skip }, () => {
  for (const [i, l] of LANGS.entries()) {
    const m = built.manifests[i];
    assert.deepEqual(m, mod.manifest(l));
    assert.deepEqual([m.id, m.start_url, m.scope, m.display], ['/app', '/app', '/', 'standalone']);
    assert.deepEqual(m.share_target, { action: '/app', method: 'GET', enctype: 'application/x-www-form-urlencoded', params: { title: 'title', text: 'text', url: 'url' } });
    const inScope = (u: string) => u.startsWith(m.scope);
    for (const u of [m.start_url, m.share_target.action, ...m.shortcuts.map((s: any) => s.url)]) assert.ok(inScope(u), u);
    assert.ok(m.short_name.length <= 12, 'the name under the icon is not cut');
    // The colours are the page's own ground.
    const ground = /--ground: (#\w+)/.exec(read('web', 'src', 'abismo', 'styles', 'base.css'))?.[1];
    assert.deepEqual([m.background_color.toLowerCase(), m.theme_color.toLowerCase()], [ground!.toLowerCase(), ground!.toLowerCase()]);

    // Every picture exists in web/public at the size it says. Chrome wants an icon of 192 and one of 512 for any use.
    for (const i of [...m.icons, ...m.screenshots, ...m.shortcuts.flatMap((s: any) => s.icons)]) {
      const file = join(ROOT, 'web', 'public', ...i.src.slice(1).split('/'));
      assert.ok(existsSync(file), i.src);
      assert.deepEqual(sizeOf(file).join('x'), i.sizes, i.src);
      assert.ok(statSync(file).size < 130_000, `${i.src}: ${statSync(file).size} bytes`);
    }
    const any = m.icons.filter((i: any) => i.purpose === 'any').map((i: any) => i.sizes);
    assert.deepEqual(any, ['192x192', '512x512']);
    assert.deepEqual(m.icons.map((i: any) => i.purpose).sort(), ['any', 'any', 'maskable', 'monochrome']);
    // Chrome’s rules for the pictures: 320 to 3840 pixels, one shape for all, no side longer than 2.3 times the other.
    assert.ok(m.screenshots.length >= 2 && new Set(m.screenshots.map((s: any) => s.sizes)).size === 1);
    for (const s of m.screenshots) {
      const [w, h] = s.sizes.split('x').map(Number);
      assert.ok(w >= 320 && h <= 3840 && h / w <= 2.3 && s.form_factor === 'narrow' && s.label, s.src);
    }
  }
});

// --- the service worker -----------------------------------------------------------------------------------------------

const ORIGIN = 'https://baitline.vercel.app';
/**
 * The built worker with a stand-in browser. `net` answers its requests (a string is a page, a number an error, null no
 * connection, 'never' a connection that says nothing); `kept` are the copies of an earlier visit.
 */
function start(net: (path: string) => string | number | null | 'never', { kept = {} as Record<string, string[]> } = {}) {
  const asked: string[] = [];
  const on: Record<string, (e: any) => void> = {};
  const store = new Map(Object.entries(kept).map(([name, files]) => [name, new Map(files.map((f) => [f, new Response(`kept ${f}`)]))]));
  const waits: (() => void)[] = [];
  const path = (r: any) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).href.slice(ORIGIN.length);
  const fetch = async (r: any): Promise<Response> => {
    asked.push(path(r));
    const a = net(path(r));
    if (a === 'never') return new Promise<Response>(() => {});
    if (a === null) throw new TypeError('Failed to fetch');
    return typeof a === 'number' ? new Response('', { status: a }) : new Response(a);
  };
  const caches = {
    open: async (name: string) => {
      if (!store.has(name)) store.set(name, new Map());
      const c = store.get(name)!;
      return { addAll: async (rs: any[]) => { for (const r of rs) c.set(path(r), await fetch(r)); }, match: async (r: any) => c.get(path(r))?.clone() };
    },
    keys: async () => [...store.keys()],
    delete: async (name: string) => store.delete(name),
  };
  class Request { url: string; constructor(u: string) { this.url = new URL(u, ORIGIN).href; } }
  const self = { addEventListener: (type: string, fn: any) => (on[type] = fn), skipWaiting: () => {}, clients: { claim: async () => {} }, location: { origin: ORIGIN } };
  vm.runInNewContext(built.worker, { self, caches, fetch, Request, URL, Promise, Error, Response, setTimeout: (fn: () => void) => waits.push(fn) });
  /** What the page gets for a request; undefined when the worker leaves it alone. */
  const ask = async (url: string, { mode = 'navigate', method = 'GET' } = {}) => {
    let answer: Promise<Response> | undefined;
    on.fetch({ request: { url: new URL(url, ORIGIN).href, mode, method }, respondWith: (p: any) => (answer = Promise.resolve(p)) });
    if (!answer) return undefined;
    setImmediate(() => waits.splice(0).forEach((f) => f())); // the patience runs out
    return (await answer).text();
  };
  const run = async (type: string) => { let p; on[type]({ waitUntil: (x: any) => (p = x) }); await p; };
  return { ask, run, asked, store };
}

test('what is shared never leaves the phone: the worker asks for the plain page', { skip }, async () => {
  const w = start((p) => `the page at ${p}`);
  const secret = 'my%20friend%20sent%20me%20this%20https%3A%2F%2Fyoutu.be%2FbltLureVid1';
  for (const url of [`/app?text=${secret}`, `/app?title=a&text=${secret}&url=b`, `/app/?text=${secret}`, '/app']) assert.equal(await w.ask(url), 'the page at /app', url);
  assert.deepEqual(w.asked, ['/app', '/app', '/app', '/app'], 'and nothing else was asked for');
});

test('it leaves alone everything that is not its page', { skip }, async () => {
  const w = start(() => 'x');
  for (const url of ['/', '/check', '/demo?lang=es', '/application', '/privacy.html#en-app', 'https://example.com/app?text=a']) assert.equal(await w.ask(url), undefined, url);
  assert.equal(await w.ask('/api/video', { mode: 'cors', method: 'POST' }), undefined);
  assert.equal(await w.ask('/og.png', { mode: 'no-cors' }), undefined);
  assert.deepEqual(w.asked, []);
});

test('without a connection it opens the kept copy, which has every file of the page', { skip }, async () => {
  const w = start((p) => `new ${p}`, { kept: { 'baitline-app-old': ['/app'], 'something-else': ['/x'] } });
  await w.run('install');
  await w.run('activate');
  const names = [...w.store.keys()];
  assert.equal(names.length, 2);
  assert.ok(names.includes('something-else') && !names.includes('baitline-app-old'), 'only its own old copies go');
  const name = names.find((n) => n.startsWith('baitline-app-'))!;
  const files = [...w.store.get(name)!.keys()];
  const html: string = built['index.html'];
  const needs = [...html.matchAll(/<(?:script|link rel="(?:stylesheet|preload)")[^>]* ?(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(needs.length >= 6);
  for (const f of ['/app', ...needs]) assert.ok(files.includes(f), f);

  for (const net of [() => null, () => 503, () => 'never' as const]) {
    const off = start(net, { kept: { [name]: files } });
    assert.equal(await off.ask('/app?text=a'), 'kept /app');
  }
  const off = start(() => null, { kept: { [name]: files } });
  assert.equal(await off.ask('/app/page.js', { mode: 'no-cors' }), 'kept /app/page.js');
  // With a connection it is always the site's own.
  const on = start((p) => `new ${p}`, { kept: { [name]: files } });
  assert.equal(await on.ask('/app'), 'new /app');
  assert.equal(await on.ask('/app/page.js', { mode: 'no-cors' }), 'new /app/page.js');
});
