// "What does it ask you to do?" (src/asks.ts): the list is complete in both languages, its sentences are short and never
// call anything safe, every "why" has a source, and several asks together give one sensible answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ASKS, LEVELS, combine, toggle, type Answer, type AskId, type Text } from '../src/asks.ts';
import { C } from '../web/src/content.js';
import { T as CHECK } from '../web/src/check/text.js';

const ROOT = join(import.meta.dirname, '..');
const SOURCE = readFileSync(join(ROOT, 'src', 'asks.ts'), 'utf8');
const LANGS = ['en', 'es'] as const;
const ids = ASKS.map((a) => a.id);
const answer = (chosen: string[], already = false): Answer => {
  const a = combine(chosen, already);
  assert.ok(a, chosen.join());
  return a;
};
const texts = (list: readonly Text[]) => list.map((t) => t.en);

/** Every text the module can show, with where it comes from: the asks, the levels, and what to do once it is done. */
function everyText(): [string, Text][] {
  const out: [string, Text][] = [];
  for (const a of ASKS) for (const f of ['label', 'why', 'instead'] as const) out.push([`${a.id}.${f}`, a[f]]);
  for (const [k, l] of Object.entries(LEVELS)) out.push([`${k}.title`, l.title], [`${k}.lead`, l.lead]);
  for (const chosen of [['link'], ['antivirus'], ['qr'], ['money'], ids]) {
    const { already } = answer(chosen, true);
    assert.ok(already);
    out.push([`${chosen[0]}: already.title`, already.title], [`${chosen[0]}: already.button`, already.button]);
    for (const m of already.moves) out.push([`${chosen[0]}: a move`, m]);
    if (already.hint) out.push([`${chosen[0]}: hint`, already.hint]);
  }
  return out;
}

test('the list has the asks fake downloads use, each with an id, a picture and a level', () => {
  assert.ok(ids.length >= 10 && ids.length <= 14, `${ids.length} asks`);
  assert.equal(new Set(ids).size, ids.length, 'no id twice');
  assert.equal(new Set(ASKS.map((a) => a.icon)).size, ids.length, 'no picture twice');
  for (const id of ['command', 'antivirus', 'locked-file', 'link', 'apk', 'password', 'qr', 'survey', 'send', 'extension', 'money', 'connect', 'none']) {
    assert.ok(ids.includes(id as AskId), id);
  }
  for (const a of ASKS) {
    assert.ok(['stop', 'careful', 'none'].includes(a.level), a.id);
    assert.equal(a.level === 'none', a.id === 'none', `${a.id}: only "none of these" has no level`);
    assert.equal(a.risks.length === 0, a.id === 'none', `${a.id}: what is at stake`);
  }
  assert.equal(ids.at(-1), 'none', '"none of these" comes last');
});

test('every text is in English and in Spanish', () => {
  for (const [where, t] of everyText()) {
    assert.deepEqual(Object.keys(t).sort(), ['en', 'es'], where);
    for (const l of LANGS) assert.ok(t[l].trim().length > 0 && t[l] === t[l].trim(), `${where}.${l}`);
    assert.notEqual(t.en, t.es, `${where} is translated`);
  }
});

test('no text says that something is safe', () => {
  const SAFE = /\b(?:safe|safely|secure|harmless|trustworthy|risk[- ]free|segur[oa]s?|fiables?|inofensiv[oa]s?|sin riesgo)\b/i;
  for (const [where, t] of everyText()) for (const l of LANGS) assert.doesNotMatch(t[l], SAFE, `${where}.${l}`);
  // The "nothing risky" ask says plainly that this proves nothing.
  const none = answer(['none']);
  assert.match(none.title.en, /proves nothing/);
  assert.match(none.title.es, /no demuestra nada/);
});

test('short sentences for readers of 12 to 17: one each, at most 22 words and 110 characters', () => {
  for (const [where, t] of everyText()) {
    const sentence = /\.(?:why|instead|lead)$|a move|hint/.test(where);
    for (const l of LANGS) {
      const s = t[l];
      assert.ok(s.length <= 110, `${where}.${l}: ${s.length} characters`);
      assert.ok(s.split(/\s+/).length <= 22, `${where}.${l}: ${s.split(/\s+/).length} words`);
      if (sentence) assert.match(s, /^[^.!?]+\.$/u, `${where}.${l}: one sentence`);
      else assert.doesNotMatch(s, /\.$/u, `${where}.${l}: a label, not a sentence`);
      assert.doesNotMatch(s, /https?:|\bwww\./i, `${where}.${l}: no link`);
    }
  }
  for (const a of ASKS) for (const l of LANGS) assert.ok(a.label[l].length <= 66, `${a.id}.label.${l} fits a button: ${a.label[l].length}`);
});

test('every "why" has a source in the module’s own comment, over https', () => {
  const comment = SOURCE.slice(0, SOURCE.indexOf('export '));
  const listed = new Map<string, string>();
  let id = '';
  for (const line of comment.split('\n')) {
    const m = /^\/\/ {3}([a-z-]+) {2,}(\S.*)$/.exec(line);
    if (m) id = m[1];
    if (id) listed.set(id, `${listed.get(id) ?? ''} ${m ? m[2] : line.slice(2)}`);
  }
  for (const a of ASKS) {
    if (a.id === 'none') continue;
    const text = listed.get(a.id);
    assert.ok(text, `${a.id}: a line in the sources`);
    assert.match(text, /https:\/\/|The same report/, `${a.id}: a link`);
  }
  assert.doesNotMatch(comment, /http:\/\//);
});

test('a pure module: no imports, no network, nothing stored', () => {
  assert.doesNotMatch(SOURCE, /^\s*import\b/m);
  assert.doesNotMatch(SOURCE, /\bfetch\(|XMLHttpRequest|localStorage|sessionStorage|document\.|window\.|import\(|require\(/);
});

test('one ask: its level, its why and what to do instead', () => {
  for (const a of ASKS) {
    const r = answer([a.id]);
    assert.equal(r.level, a.level, a.id);
    assert.equal(r.title, LEVELS[a.level].title, a.id);
    assert.deepEqual(r.asks, [a], a.id);
    assert.deepEqual(r.advice, [a.instead], a.id);
    assert.equal(r.already, null, a.id);
  }
});

test('each piece of advice makes sense away from its ask: it never starts from an "it" nobody has named', () => {
  for (const a of ASKS) {
    assert.doesNotMatch(a.instead.en, /^(?:\w+ ){1,3}(?:it|them|that|this)\b/i, `${a.id}: ${a.instead.en}`);
    // "Déjalo", "Búscalas": an order with its pronoun carries a written accent, "Instala" does not.
    assert.doesNotMatch(a.instead.es, /^\p{L}*[áéíóú]\p{L}*(?:lo|la|los|las)\b/iu, `${a.id}: ${a.instead.es}`);
  }
});

test('several asks: the strongest leads, the advice follows in order, nothing is said twice', () => {
  // The usual video: a link, a locked ZIP, "turn off your antivirus".
  const video = answer(['link', 'antivirus', 'locked-file']);
  assert.equal(video.level, 'stop');
  assert.deepEqual(video.asks.map((a) => a.id), ['locked-file', 'antivirus', 'link'], 'strongest first, then the list’s order');
  assert.equal(video.advice.length, 2, 'the link and the locked file share their advice: said once');
  assert.deepEqual(texts(video.advice), [video.asks[0].instead.en, video.asks[1].instead.en]);

  // Two that honest people ask for too: check first.
  assert.equal(answer(['friend-game', 'link']).level, 'careful');
  assert.equal(answer(['friend-game', 'link', 'qr']).level, 'stop', 'one "stop" is enough');
  assert.equal(answer(['friend-game', 'link', 'qr']).asks[0].id, 'qr');

  // The order of choosing changes nothing, and neither does choosing one twice.
  assert.deepEqual(answer(['qr', 'link', 'money']), answer(['money', 'link', 'qr', 'link']));

  // Every pair: the strongest of the two leads, and no sentence comes twice.
  const strength = { stop: 2, careful: 1, none: 0 };
  for (const a of ASKS) {
    for (const b of ASKS) {
      const r = answer([a.id, b.id]);
      assert.equal(strength[r.level], Math.max(strength[a.level], strength[b.level]), `${a.id} + ${b.id}`);
      assert.equal(new Set(texts(r.advice)).size, r.advice.length, `${a.id} + ${b.id}`);
      assert.ok(r.asks.every((x) => x.level !== 'none') || r.asks.length === 1, `${a.id} + ${b.id}: "none" only counts alone`);
    }
  }
  const all = answer(ids);
  assert.equal(all.level, 'stop');
  assert.equal(all.asks.length, ids.length - 1);
  assert.ok(all.advice.length < all.asks.length);
});

test('nothing chosen, or nothing known, gives no answer; unknown ids are ignored', () => {
  assert.equal(combine([]), null);
  assert.equal(combine([], true), null);
  assert.equal(combine(['robux', '__proto__', '']), null);
  assert.deepEqual(answer(['robux', 'qr']), answer(['qr']));
});

test('"I already did it": what to do now, in order, and the way to /check', () => {
  const file = answer(['link', 'antivirus', 'locked-file'], true).already;
  assert.ok(file);
  assert.equal(file.href, '/check');
  assert.equal(file.hint, null);
  assert.match(file.moves[0].en, /^Tell an adult/, 'telling someone comes first');
  assert.equal(file.moves.length, 2);
  assert.match(file.moves[1].en, /^Open your steps, then disconnect/, 'the steps are opened before the internet goes');

  // No file involved: /check's first question only knows files, so the hint says which answer shows every step, in
  // that page's own words.
  for (const chosen of [['password'], ['qr'], ['connect', 'send'], ['money']]) {
    const a = answer(chosen, true).already;
    assert.ok(a?.hint, chosen.join());
    assert.equal(a.href, '/check#part2');
    for (const l of LANGS) assert.ok(a.hint[l].includes(CHECK.part2.q.ran.options.unsure[l]), `${chosen}: quotes “${CHECK.part2.q.ran.options.unsure[l]}”`);
  }
  assert.match(answer(['money'], true).already?.moves[1].en ?? '', /receipt/);

  // Everything at once: each move once.
  const all = answer(ids, true).already;
  assert.equal(all?.moves.length, 4);
  assert.equal(new Set(texts(all?.moves ?? [])).size, 4);

  // Only things honest people ask for too: the file is checked first, nobody is told to unplug a computer.
  const careful = answer(['link', 'friend-game'], true).already;
  assert.equal(careful?.href, '/check');
  assert.equal(careful?.moves.length, 1);
  assert.doesNotMatch(careful?.moves[0].en ?? '', /disconnect/i);

  // "None of these" has nothing to undo.
  assert.equal(answer(['none'], true).already, null);
});

test('choosing and dropping: "none of these" and the others exclude each other', () => {
  assert.deepEqual(toggle([], 'link'), ['link']);
  assert.deepEqual(toggle(['link'], 'qr'), ['link', 'qr']);
  assert.deepEqual(toggle(['link', 'qr'], 'link'), ['qr']);
  assert.deepEqual(toggle(['link', 'qr'], 'none'), ['none']);
  assert.deepEqual(toggle(['none'], 'qr'), ['qr']);
  assert.deepEqual(toggle(['none'], 'none'), []);
  const before: AskId[] = ['link'];
  toggle(before, 'qr');
  assert.deepEqual(before, ['link'], 'the list given is not changed');
});

test('the page has a picture for every ask, and its own words in both languages', () => {
  const icons = readFileSync(join(ROOT, 'web', 'src', 'abismo', 'sections', 'AskIcon.jsx'), 'utf8');
  const drawings = icons.slice(icons.indexOf('const P = {'), icons.indexOf('};'));
  for (const a of ASKS) assert.match(drawings, new RegExp(`^  '?${a.icon}'?: 'M`, 'm'), `${a.id}: a picture named ${a.icon}`);
  // The checker says how bad it is with its light and the companion's face, one for each level.
  const checker = readFileSync(join(ROOT, 'web', 'src', 'abismo', 'sections', 'Check.jsx'), 'utf8');
  const faces = checker.match(/const mood = \{([^}]+)\}/)?.[1] ?? '';
  for (const l of Object.keys(LEVELS)) assert.match(faces, new RegExp(`\\b${l}: '`), `a face for the level ${l}`);
  const walk = (v: any, path: string) => {
    if (v && typeof v === 'object' && 'en' in v) {
      for (const l of LANGS) assert.ok(typeof v[l] === 'string' && v[l].trim().length > 0, `${path}.${l}`);
      assert.notEqual(v.en, v.es, `${path} is translated`);
    } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  walk(C.tryit.asks, 'tryit.asks');
  assert.equal(C.tryit.asks.legend.en, 'What does it ask you to do?');
  assert.equal(C.tryit.asks.legend.es, '¿Qué te pide hacer?');
});
