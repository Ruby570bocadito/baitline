// "Bait or real?", the home page's game (web/src/abismo/game/cards.js): the answers are not decoration. Baitline's own
// rules (src/signals.ts, the ones of the census and the extension) must agree with every card in both languages, the words
// a card lights up must be in it and include every one the rules react to, and the sentence that says why must be one of
// web/src/kinds.json. A change to the rules or to the facts that breaks an answer stops here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hasLiveLink } from '../src/defang.ts';
import { scoreVideo, signalSpans } from '../src/signals.ts';
import { CARDS as ALL, NOT_SAFE, ROUNDS, reasonOf, split } from '../web/src/abismo/game/cards.js';
import { THUMBS } from '../web/src/abismo/game/thumbs.js';

const { types: KINDS } = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'web', 'src', 'kinds.json'), 'utf8'));
const CARDS = ALL as any[];
const LANGS = ['en', 'es'] as const;

test('Baitline’s own rules give every card its answer, in English and in Spanish', () => {
  for (const c of CARDS) {
    for (const l of LANGS) {
      const { verdict, signals } = scoreVideo(c.title[l], c.text[l]);
      assert.equal(verdict, c.answer === 'bait' ? 'lure' : 'clean', `${c.id} (${l}): ${signals.join(', ') || 'no signs'}`);
    }
  }
});

test('the words that light up are in the card, and none the rules react to is left dark', () => {
  for (const c of CARDS) {
    for (const l of LANGS) {
      const { signals } = scoreVideo(c.title[l], c.text[l]);
      for (const m of c.marks[l]) assert.ok(c.title[l].includes(m) || c.text[l].includes(m), `${c.id} (${l}): “${m}” is not in it`);
      for (const text of [c.title[l], c.text[l]]) {
        for (const s of signalSpans(text, signals)) {
          const words = text.slice(s.start, s.end);
          assert.ok(c.marks[l].some((m: string) => m.includes(words)), `${c.id} (${l}): the rules react to “${words}”`);
        }
        assert.equal(split(text, c.marks[l]).map((p: { text: string }) => p.text).join(''), text, `${c.id} (${l}): no word lost`);
      }
      if (c.answer === 'bait') assert.ok(c.marks[l].length > 0, c.id);
      else assert.deepEqual(c.marks[l], [], `${c.id}: nothing gives an honest video away`);
    }
  }
});

test('why a bait is one is said with sentences of kinds.json; an honest video never comes out as safe', () => {
  for (const c of CARDS) {
    for (const l of LANGS) {
      const why = reasonOf(c, KINDS, l);
      assert.ok(why.length > 20 && why.length <= 200, `${c.id} (${l}): ${why.length} characters`);
      if (c.answer === 'bait') {
        const kind = KINDS.find((k: { id: string }) => k.id === c.kind);
        assert.ok(kind, `${c.id}: the kind ${c.kind} is in kinds.json`);
        const sentences = kind.tell[l].split(/(?<=[.!?])\s+/);
        for (const i of c.say) assert.ok(sentences[i], `${c.id} (${l}): sentence ${i} of ${c.kind}`);
        // Said as it is there, or from its middle, without the "And" it began with.
        assert.ok(kind.tell[l].toLowerCase().includes(why.toLowerCase()), `${c.id} (${l}): ${why}`);
      } else {
        assert.doesNotMatch(why, /\bsafe\b|\bsegur[oa]\b/i, `${c.id} (${l})`);
        assert.equal(c.kind, undefined, c.id);
      }
    }
  }
  assert.match(NOT_SAFE.en, /never means safe/);
  assert.match(NOT_SAFE.es, /nunca significa que sea seguro/);
});

test('three rounds of five, all different, with honest videos in each and every kind of fake download once', () => {
  assert.equal(new Set(CARDS.map((c) => c.id)).size, CARDS.length);
  assert.deepEqual(ROUNDS.flat(), CARDS);
  for (const [i, round] of (ROUNDS as any[][]).entries()) {
    assert.equal(round.length, 5, `round ${i + 1}`);
    const real = round.filter((c) => c.answer === 'real').length;
    assert.ok(real >= 2 && real <= 3, `round ${i + 1}: ${real} honest videos`);
  }
  const baits = CARDS.filter((c) => c.answer === 'bait').map((c) => c.kind);
  assert.deepEqual([...baits].sort(), KINDS.map((k: { id: string }) => k.id).sort());
});

test('made-up and harmless: both languages, short enough for the card, no link, and a picture that does not tell', () => {
  for (const c of CARDS) {
    for (const l of LANGS) {
      assert.ok(c.title[l].length <= 64, `${c.id}.title.${l}: ${c.title[l].length}`);
      assert.ok(c.text[l].length <= 105, `${c.id}.text.${l}: ${c.text[l].length}`);
      assert.ok(!hasLiveLink(`${c.title[l]} ${c.text[l]}`) && !/\w\.(?:com|gg|me|net|io)\b/i.test(c.text[l]), `${c.id} (${l}): no address`);
    }
    assert.notEqual(c.title.en, c.title.es, c.id);
    assert.notEqual(c.text.en, c.text.es, c.id);
    assert.match(c.time, /^\d{1,2}:\d{2}$/);
    // Yellow is bait on the page, and coral the trap: a picture with either would give the answer away.
    const picture = (THUMBS as Record<string, string>)[c.pic];
    assert.ok(picture, `${c.id}: its picture, ${c.pic}`);
    assert.doesNotMatch(picture, /class="(?:lamp|lamp-s|tongue|tongue-s|mouth)[ "]|#ff/i, c.pic);
  }
  assert.equal(new Set(CARDS.map((c) => c.pic)).size, CARDS.length, 'no picture twice');
});
