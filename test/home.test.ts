// The home page (web/src/abismo): what it says about the rest of Baitline is read from the repository, never typed; the
// HTML carries the first screen in both languages and nothing the site's policy forbids; every address that ever pointed
// at a part of it still lands on one; and the checker's reader of pasted text says what the census and the extension say.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import vm from 'node:vm';
import { hasLiveLink } from '../src/defang.ts';
import { scoreVideo } from '../src/signals.ts';
import { creatureOf, hasCreature } from '../web/src/abismo/art/creatures.js';
import { PICTURES, REPO, T } from '../web/src/abismo/copy.js';
import { kindsFacts, repoFacts } from '../web/src/abismo/facts.mjs';
import { CARDS, NOT_SAFE } from '../web/src/abismo/game/cards.js';
import { MAX_TEXT, readText } from '../web/src/abismo/lib/read-text.js';
import { MOVED, PARTS, placeOf } from '../web/src/abismo/places.js';
import { madeUpCensus } from './helpers/made-up-census.ts';

const ROOT = join(import.meta.dirname, '..');
const HOME = join(ROOT, 'web', 'src', 'abismo');
const LANGS = ['en', 'es'] as const;
const text = (...path: string[]) => readFileSync(join(ROOT, ...path), 'utf8');
const json = (...path: string[]) => JSON.parse(text(...path));
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));

const made = await madeUpCensus();
after(() => rmSync(made.root, { recursive: true, force: true }));

// --- facts --------------------------------------------------------------------------------------------------------------

test('the numbers are the published ones, each family of searches with its own', () => {
  const claims = json('data', 'public', 'claims.json');
  const now: any = repoFacts();
  const same = (f: any, c: any) => assert.deepEqual(f, { date: c.date, days: c.windowDays, region: c.region, seen: c.videosSeen.value, lures: c.lures.value, views: c.viewsOnLures.value, half: c.luresHoldingHalfOfViews.value, wrong: c.correction ? { n: c.correction.wrong, of: c.correction.readAgain } : null });
  same(now.census, claims.census);
  if (claims.downloads) same(now.downloads, claims.downloads);
  else assert.equal(now.downloads, null, 'no block of the second family yet: the page says nothing of it');
  const { evaluation: ev } = claims;
  assert.deepEqual(now.evaluation, { sample: ev.labels.sample, right: ev.precision.lures, flagged: ev.precision.of, control: ev.controlFalseAlarms.of, controlFlagged: ev.controlFalseAlarms.flagged });

  // With both families published, as from the first run of the second one: two sets of numbers, never added up.
  const data = join(made.root, 'data', 'public');
  const both: any = repoFacts({ data: withEvaluation(data) });
  const madeClaims = JSON.parse(readFileSync(join(data, 'claims.json'), 'utf8'));
  same(both.census, madeClaims.census);
  same(both.downloads, madeClaims.downloads);
  assert.notDeepEqual(both.census, both.downloads);
});

/** The made-up census has no evaluation; the page always has one to show. */
function withEvaluation(dir: string): string {
  const file = join(dir, 'claims.json');
  const claims = JSON.parse(readFileSync(file, 'utf8'));
  if (!claims.evaluation) writeFileSync(file, JSON.stringify({ ...claims, evaluation: json('data', 'public', 'claims.json').evaluation }));
  return dir;
}

test('the extension’s pieces are its own words and its own reading of a made-up video', () => {
  const facts: any = repoFacts();
  const en = json('extension', '_locales', 'en', 'messages.json');
  for (const l of LANGS) {
    const w = facts.warning[l];
    assert.equal(w.lines.length, 3, `${l}: three lines, as the warning shows`);
    for (const line of w.lines) assert.ok(line.quote && line.reason, `${l}: ${line.signal} is quoted, with why`);
    assert.ok(!hasLiveLink(JSON.stringify(w)), `${l}: no live link in it`);
    assert.ok(!JSON.stringify(facts.ext[l]).includes('$'), `${l}: no placeholder left empty`);
    assert.match(facts.ext[l].choiceFileHost, /mediafire\.com/);
    assert.ok(Object.values(facts.reasons[l]).every((r) => typeof r === 'string' && r.length > 5));
    assert.ok(facts.card[l], `${l}: the sheet of the week`);
  }
  assert.equal(facts.ext.en.choiceBack, en.choiceBack.message);
});

// Its look too, because a visitor installs it right after seeing it here. (Skipped only where the extension still has the
// look before this one, which has no fish.)
test('the extension’s pieces look like the extension: the same rules, the same hook and the same fish', { skip: !existsSync(join(ROOT, 'extension', 'src', 'fish.ts')) }, async () => {
  /** A stylesheet as { "context | selector": declarations }, without comments, its typefaces under one name. */
  const rules = (css: string) => {
    const out = new Map<string, string[]>();
    const plain = css.replace(/\/\*[\s\S]*?\*\//g, '').replaceAll('"Roboto", "Arial", sans-serif', 'var(--font)').replace(/ !important/g, '');
    const read = (body: string, context: string): void => {
      for (let i = 0; i < body.length; ) {
        const open = body.indexOf('{', i);
        if (open < 0) return;
        let end = open + 1;
        for (let depth = 1; depth > 0; end++) depth += body[end] === '{' ? 1 : body[end] === '}' ? -1 : 0;
        const name = body.slice(i, open).replace(/\s+/g, ' ').trim();
        const inside = body.slice(open + 1, end - 1);
        if (inside.includes('{')) read(inside, `${context}${name} > `);
        else out.set(context + name, inside.split(';').map((d) => d.replace(/\s+/g, ' ').trim()).filter(Boolean));
        i = end;
      }
    };
    read(plain, '');
    return out;
  };
  const real = rules(text('extension', 'content.css'));
  const here = rules(text('web', 'src', 'abismo', 'styles', 'ext-look.css'));
  assert.ok(here.size > 40);
  for (const [name, declarations] of here) assert.deepEqual(declarations, real.get(name.replace('.yt .baitline-held', 'a.baitline-held')), `ext-look.css, ${name}: copy it again from extension/content.css`);

  const { hookPath }: any = await import('../extension/src/mark.ts');
  assert.ok(text('web', 'src', 'abismo', 'sections', 'Extension.jsx').includes(`d="${hookPath()}"`), 'the hook');
  const { pal, MOODS } = await import('../web/src/abismo/art/pal.js');
  const fish = MOODS.map((m: string) => pal(m)).join('');
  const shapes = [...text('extension', 'src', 'fish.ts').matchAll(/'(M[\d][^']+)'/g)].map((m) => m[1]);
  assert.ok(shapes.length >= 20);
  for (const d of shapes) assert.ok(fish.includes(`"${d}"`), `the fish: ${d}`);
});

test('every kind of fake download has its creature, its cry and its words, with two sourced facts at most', () => {
  const { kinds, checkedOn, audience }: any = kindsFacts();
  const all = json('web', 'src', 'kinds.json').types;
  assert.match(checkedOn, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(audience);
  assert.deepEqual(kinds.map((k: any) => k.id), all.map((k: any) => k.id));
  assert.deepEqual(Object.keys(T.hook.shout), kinds.map((k: any) => k.id), 'the cries, in the same order: the hooks of the first water');
  for (const [i, k] of kinds.entries()) {
    assert.ok(k.evidence.length >= 1 && k.evidence.length <= 2 && k.evidence.every((e: any) => e.source.url.startsWith('https://') && e.fact.en && e.fact.es), k.id);
    assert.deepEqual(k.evidence, all[i].evidence.slice(0, 2));
    assert.ok(hasCreature(k.id) && creatureOf(k.id), `${k.id}: a creature`);
    assert.ok((T.hook.art as any)[k.id]?.en && (T.hook.art as any)[k.id]?.es, `${k.id}: what it looks like, for who cannot see it`);
  }
});

// --- words --------------------------------------------------------------------------------------------------------------

test('every text is in both languages, with no address to press, no age and no city', () => {
  const same = new Set(['T.title', 'T.game.real', 'T.check.samples.1.text']); // the name of the product, "Real", and a line of code
  const walk = (v: any, path: string): void => {
    if (v && typeof v === 'object' && !Array.isArray(v) && 'en' in v) {
      assert.ok('es' in v, `${path}: in Spanish`);
      const [en, es] = LANGS.map((l) => (typeof v[l] === 'function' ? String(v[l](7, 9)) : JSON.stringify(v[l])));
      if (!same.has(path)) assert.notEqual(en, es, `${path} is translated`);
      for (const s of [en, es]) {
        assert.doesNotMatch(s, /M[áa]laga|\b17 (?:years|años)\b|\baged?\b/i, path);
        assert.ok(!hasLiveLink(s), `${path}: ${s.slice(0, 80)}`);
      }
    } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  walk(T, 'T');
  assert.match(T.foot.made.en, /Made by Rafa for Cosmo Hacks 2026 \(Middle\/High School division\)/);
  assert.match(T.foot.made.es, /Hecho por Rafa para Cosmo Hacks 2026/);
  for (const f of files(HOME)) if (/\.(?:jsx?|mjs|css|md)$/.test(f)) assert.doesNotMatch(readFileSync(f, 'utf8'), /M[áa]laga/i, f);
});

test('wherever nothing is found, the page says that it never means safe', () => {
  for (const t of [T.check.cleanText, T.done.limit, NOT_SAFE]) {
    assert.match(t.en, /never means safe/);
    assert.match(t.es, /no significa seguro|nunca significa que sea seguro/);
  }
});

test('installing by hand is told as it is: not in the store, developer mode, how fakes spread, and the checker for everyone', () => {
  const say = (l: 'en' | 'es') => (T.ext.honest[l] as any[]).map((p) => (typeof p === 'string' ? p : Object.values(p)[0])).join('');
  assert.match(say('en'), /not in the Chrome Web Store yet.*Developer mode.*fake extensions are spread the same way.*read its code.*checker is for everyone/);
  assert.match(say('es'), /no está en la Chrome Web Store.*modo desarrollador.*extensiones falsas se reparten igual.*leer su código.*comprobador es para todos/);
  // The claim about fake extensions has its source among the facts of the page.
  const { kinds }: any = kindsFacts();
  assert.ok(kinds.find((k: any) => k.id === 'fake-mods-extensions').evidence.some((e: any) => /extension/i.test(e.fact.en)));
});

test('the pictures and the fonts are credited, with the licences beside the fonts', () => {
  for (const p of Object.values(PICTURES)) assert.ok(p.by && p.title && p.url.startsWith('https://commons.wikimedia.org/wiki/File:'), p.title);
  const fonts = readdirSync(join(HOME, 'fonts'));
  for (const family of ['google-sans-flex', 'google-sans-code']) {
    assert.ok(fonts.some((f) => f.startsWith(`${family}-`) && f.endsWith('.woff2')), family);
    assert.match(text('web', 'src', 'abismo', 'fonts', `OFL-${family}.txt`), /SIL OPEN FONT LICENSE Version 1\.1/, family);
  }
  assert.ok(fonts.every((f) => /^(?:OFL-)?google-sans-(?:flex|code)/.test(f)), fonts.join(', '));
});

// --- addresses ------------------------------------------------------------------------------------------------------------

test('every address that points at a part of the page lands on one, the old ones too', () => {
  const { kinds }: any = kindsFacts();
  const ids = kinds.map((k: any) => k.id);
  assert.equal(new Set(PARTS).size, PARTS.length);
  for (const id of PARTS) assert.deepEqual(placeOf(`#${id}`, ids), { id, at: PARTS.indexOf(id) });
  for (const [old, id] of Object.entries(MOVED)) assert.deepEqual(placeOf(`#${old}`, ids), { id, at: PARTS.indexOf(id) }, old);
  for (const id of ids) assert.deepEqual(placeOf(`#${id}`, ids), { id, at: PARTS.indexOf('hook') });
  for (const none of ['', '#', '#top', '#nothing', '#%E0%A4%A', '#constructor', undefined]) assert.equal(placeOf(none as any, ids).at, -1, String(none));

  // Every link to a part of the home page, from the other pages, the sheet of the week and the README.
  const from = [...['check', 'week', 'demo'].flatMap((d) => files(join(ROOT, 'web', 'src', d))), ...files(join(ROOT, 'web', 'public')).filter((f) => f.endsWith('.html')), ...['web/src/content.js', 'web/pages.mjs', 'web/check-page.mjs', 'web/site/not-found.html', 'README.md'].map((f) => join(ROOT, f))];
  let seen = 0;
  for (const f of from) {
    for (const [, hash] of readFileSync(f, 'utf8').matchAll(/(?:(?:href=|from )["'`]\/(?:\?[^#"'`]*)?|baitline\.vercel\.app\/?)(#[\w-]+)/g)) {
      seen++;
      assert.ok(placeOf(hash, ids).at >= 0, `${f}: ${hash}`);
    }
  }
  assert.ok(seen >= 4, `found only ${seen} links`);
  // And the page's own: relative, and to something that is there.
  for (const f of files(HOME).filter((x) => x.endsWith('.jsx'))) {
    for (const [, hash] of readFileSync(f, 'utf8').matchAll(/href="#([\w-]+)"/g)) assert.ok(hash === 'main' || hash === 'top' || placeOf(hash, ids).at >= 0, `${f}: #${hash}`);
    assert.doesNotMatch(readFileSync(f, 'utf8'), /href="https:\/\/baitline\.vercel\.app/, `${f}: links to the site are relative`);
  }
});

// --- the HTML -------------------------------------------------------------------------------------------------------------

// The HTML is made with esbuild, a dev dependency: the census job on GitHub installs nothing, so there these are skipped.
const hasEsbuild = (() => {
  try {
    createRequire(import.meta.url).resolve('esbuild');
    return true;
  } catch {
    return false;
  }
})();
const needsEsbuild = { skip: !hasEsbuild && 'esbuild is not installed (the census job installs nothing)' };
const escaped = (s: string) => s.replace(/[&<>"']/g, (c) => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]);

test('the HTML has the first screen in both languages and all of it for a visitor without scripts, within the site’s policy', needsEsbuild, async () => {
  const { firstHtml } = await import('../web/src/abismo/first/html.mjs');
  const html = await firstHtml(text('web', 'site', 'index.html'), { lang: './static/lang-x.js' });
  const body = html.slice(html.indexOf('<body>'), html.indexOf('<noscript>'));
  const plain = html.slice(html.indexOf('<noscript>'), html.indexOf('</noscript>'));

  // Content-Security-Policy: default-src 'self' (vercel.json). No script or style written in the page, no data: address.
  for (const [tag] of html.matchAll(/<script[^>]*>/g)) assert.match(tag, / src="\.{1,2}\//, tag);
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=|data:|javascript:/i);
  assert.ok(html.indexOf('lang-x.js') < html.indexOf('</head>'), 'the script that picks the language runs before the body');
  assert.ok(!/<script[^>]*lang-x\.js[^>]*(?:async|defer|module)/.test(html), 'and holds the page until it has');

  for (const l of LANGS) {
    const part = [...body.matchAll(new RegExp(`data-l="${l}"`, 'g'))];
    assert.ok(part.length >= 2, `${l}: the header and the words of the first screen`);
    for (const line of T.hero.h[l]) assert.ok(body.includes(escaped(line)), `${l}: ${line}`);
    for (const t of [T.hero.sub, T.hero.check, T.hero.get, T.hero.phone, T.nav.check]) assert.ok(body.includes(escaped(t[l])), `${l}: ${t[l]}`);
    // Both ways to have Baitline at hand are written; the stylesheet shows the one this device can use.
    assert.ok(body.includes(`<a class="link for-computer" href="#extension">${escaped(T.hero.get[l])}</a><a class="link for-phone" href="/app">${escaped(T.hero.phone[l])}</a>`), l);
    // Without scripts: the answers of the game and the eight kinds.
    for (const c of CARDS as any[]) assert.ok(plain.includes(escaped(c.kind ? T.game.bait[l] : T.game.real[l])), c.id);
    for (const k of json('web', 'src', 'kinds.json').types) assert.ok(plain.includes(escaped(k.tell[l])), `${l}: ${k.id}`);
    assert.equal(plain.split(escaped(NOT_SAFE[l])).length - 1, (CARDS as any[]).filter((c) => c.answer === 'real').length, `${l}: no honest video called safe`);
  }

  // The head: both titles and descriptions, the address, the picture.
  assert.ok(html.includes(`<title>${escaped(T.title.en)}</title>`) && html.includes(`data-title-es="${escaped(T.title.es)}"`));
  assert.ok(html.includes(`<meta name="description" content="${escaped(T.description.en)}">`) && html.includes(`data-description-es="${escaped(T.description.es)}"`));
  for (const p of ['og:title', 'og:description', 'og:image', 'og:url', 'og:locale', 'twitter:card']) assert.ok(html.includes(`"${p}"`), p);
  assert.ok(html.includes('<link rel="canonical" href="https://baitline.vercel.app/">'));
  // Addresses outside the site: the canonical and social ones, and the repository.
  for (const [, url] of html.matchAll(/(?:href|src)="(https?:[^"]+)"/g)) assert.ok(url.startsWith(REPO) || url === 'https://baitline.vercel.app/', url);
  assert.doesNotMatch(html, /M[áa]laga|\bfonts\.g(?:oogle|static)/i);
});

test('the language comes from the address, then the last choice, then the browser, before anything is painted', needsEsbuild, async () => {
  const { headScript } = await import('../web/src/abismo/first/html.mjs');
  const code = await headScript();
  assert.ok(code.length < 2500, `${code.length} characters in the head's script`);
  const visit = ({ search = '', saved = null as string | null, browser = ['en-GB'] }) => {
    const store = new Map(saved ? [['baitline-lang', saved]] : []);
    const tags = new Map<string, string>();
    const html = { lang: 'en', dataset: { titleEs: 'título', descriptionEs: 'descripción' } as Record<string, string>, classList: { remove: () => {} } };
    const document = { documentElement: html, title: 'title', querySelector: (s: string) => ({ setAttribute: (_: string, v: string) => tags.set(s, v) }) };
    vm.runInNewContext(code, { document, location: { search }, localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) }, navigator: { language: browser[0], languages: browser }, URLSearchParams });
    return { lang: html.lang, shown: html.dataset.lang, title: document.title, saved: store.get('baitline-lang'), description: tags.get('meta[name="description"]') };
  };
  assert.deepEqual(visit({}), { lang: 'en', shown: 'en', title: 'title', saved: 'en', description: undefined });
  assert.deepEqual(visit({ search: '?lang=es' }), { lang: 'es', shown: 'es', title: 'título', saved: 'es', description: 'descripción' });
  assert.equal(visit({ search: '?lang=en', saved: 'es', browser: ['es-ES'] }).lang, 'en');
  assert.equal(visit({ saved: 'es' }).lang, 'es');
  assert.equal(visit({ browser: ['es-ES', 'en'] }).lang, 'es');
  assert.equal(visit({ search: '?lang=fr', browser: ['fr'] }).lang, 'en');
});

// --- the checker's reader ---------------------------------------------------------------------------------------------------

test('the three samples of the checker show its three answers, in both languages', () => {
  const [cheat, command, tutorial] = T.check.samples;
  for (const l of LANGS) {
    const a: any = readText(cheat.text[l]);
    assert.equal(a.verdict, 'lure');
    assert.ok(a.signs.length >= 3 && a.signs.every((s: any) => s.quote && s.reason), `${l}: each sign quoted, with why`);
    for (const m of a.marks) assert.ok(cheat.text[l].slice(m.start, m.end).trim(), `${l}: something is lit`);
    assert.deepEqual(a.facts, { context: 'video', signals: a.ids, offersDownload: true });
    const b: any = readText(command.text[l]);
    assert.ok(b.ids.includes('run_command') && b.command && !b.command.known && b.command.steps.length >= 2, `${l}: the command, said in words`);
    const c: any = readText(tutorial.text[l]);
    assert.deepEqual([c.verdict, c.ids, c.marks, c.command, c.facts], ['clean', [], [], null, null]);
  }
});

test('a pasted text is read as the census reads it, and what is lit is what it said', () => {
  assert.equal(readText(''), null);
  assert.equal(readText('  \n '), null);
  const pasted = 'Fortnite aimbot\nGet it: https://www.mediafire.com/file/abc\nPass: 1234';
  const r: any = readText(pasted);
  assert.deepEqual([...r.ids].sort(), [...scoreVideo('Fortnite aimbot', pasted).signals].sort());
  assert.ok(r.marks.some((m: any) => pasted.slice(m.start, m.end).includes('mediafire.com')));
  // A command developers know is explained, and is no sign by itself.
  const known: any = readText('To install Rust: curl https://sh.rustup.rs -sSf | sh');
  assert.ok(known.command?.known && known.command.steps.length > 0, 'explained');
  assert.equal(known.ids.includes('run_command'), false);
  assert.equal(MAX_TEXT, 10_000);
});

test('the page needs nothing from outside: no address of another site but the ones it links to', () => {
  const allowed = [REPO, 'https://commons.wikimedia.org/', 'https://baitline.vercel.app', 'https://openfontlicense.org', 'http://www.w3.org/'];
  for (const f of files(HOME).filter((x) => /\.(?:jsx?|mjs|css)$/.test(x))) {
    for (const [url] of readFileSync(f, 'utf8').matchAll(/https?:\/\/[^\s"'`)<>]+/g)) assert.ok(allowed.some((a) => url.startsWith(a)) || /youtu\.be\/…|youtu\.be\/\.\.\./.test(url), `${f}: ${url}`);
  }
  assert.ok(existsSync(join(HOME, 'fonts', 'google-sans-flex-display.woff2')));
});
