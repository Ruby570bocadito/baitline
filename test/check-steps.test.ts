// Part 2 of /check (web/src/check/steps.js): four answers in, an ordered list of steps out. The order is the site's
// advice: tell an adult, disconnect, from another device email first, then every account, two-step verification,
// then clean the PC; INCIBE's 017 last. Checked for every possible set of answers, in both languages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHOICES, answersLine, missing, plan } from '../web/src/check/steps.js';
import { T } from '../web/src/check/text.js';

type Answers = { ran: string; where: string; accounts: string[]; when: string };
const order = (a: Answers) => plan(a).steps.map((s) => s.id);

test('the first unanswered question is named; accounts may stay empty', () => {
  assert.equal(missing({}), 1);
  assert.equal(missing({ ran: 'yes' }), 2);
  assert.equal(missing({ ran: 'yes', where: 'own' }), 4);
  assert.equal(missing({ ran: 'yes', where: 'own', accounts: ['myspace'], when: 'hour' }), 3);
  assert.equal(missing({ ran: 'maybe', where: 'own', accounts: [], when: 'hour' }), 1);
  assert.equal(missing({ ran: 'yes', where: 'own', accounts: [], when: 'hour' }), 0);
});

test('ran it on my own PC, less than an hour ago, nothing ticked', () => {
  const p = plan({ ran: 'yes', where: 'own', accounts: [], when: 'hour' });
  assert.equal(p.ran, true);
  assert.deepEqual(order({ ran: 'yes', where: 'own', accounts: [], when: 'hour' }), ['tell', 'disconnect', 'email', 'accounts', 'two-step', 'clean', 'friends', 'help']);
  assert.match(p.intro[0].en, /less than an hour/);
  // Without ticked accounts: email anyway, and every account used there.
  assert.match(p.steps[2].items?.[0].en ?? '', /even if you don’t remember/);
  assert.match(p.steps[3].items?.[0].en ?? '', /Every account you used/);
});

test('a family PC with saved cards, days ago: the adults, the cards, and what changed', () => {
  const a = { ran: 'yes', where: 'family', accounts: ['discord', 'roblox', 'google', 'cards'], when: 'days' };
  const p = plan(a);
  assert.deepEqual(order(a), ['tell', 'disconnect', 'email', 'accounts', 'two-step', 'clean', 'cards', 'changed', 'friends', 'help']);
  assert.match(p.steps[0].h.en, /adults at home/);
  assert.match(p.steps[2].items?.[0].en ?? '', /^Gmail \/ Google/);
  const accounts = p.steps[3].items?.map((i) => i.en) ?? [];
  assert.deepEqual(accounts.map((x) => x.split(':')[0]), ['Discord', 'Roblox', 'Every other password saved in that PC’s browser, the adults’ too']);
  assert.match(p.steps[6].p.es, /banco/);
  // A family PC without ticked cards still asks about them.
  assert.equal(plan({ ...a, accounts: ['discord'] }).steps.find((s) => s.id === 'cards')?.h.en, 'Ask about saved cards');
});

test('a school PC: tell the school, don’t use it, leave the cleaning to them', () => {
  const a = { ran: 'yes', where: 'school', accounts: ['steam'], when: 'today' };
  const p = plan(a);
  assert.deepEqual(order(a), ['tell', 'dont-use', 'email', 'accounts', 'two-step', 'clean', 'changed', 'friends', 'help']);
  assert.match(p.steps[0].h.en, /teacher|IT/);
  assert.match(p.steps[5].h.en, /Leave the cleaning to the school/);
  assert.match(p.steps[3].items?.[0].en ?? '', /^Steam:/);
});

test('not sure: the full steps, said so first', () => {
  const p = plan({ ran: 'unsure', where: 'own', accounts: ['epic'], when: 'week' });
  assert.equal(p.ran, true);
  assert.match(p.intro[0].en, /not sure/);
  assert.match(p.intro[1].en, /over a week/);
});

test('only downloaded, or only unzipped: the short list', () => {
  assert.deepEqual(order({ ran: 'no', where: 'own', accounts: ['discord'], when: 'hour' }), ['delete', 'antivirus', 'tell', 'watch', 'help']);
  const zip = plan({ ran: 'zip', where: 'school', accounts: [], when: 'days' });
  assert.equal(zip.ran, false);
  assert.match(zip.steps[0].p.en, /folder you unzipped/);
  assert.match(zip.intro[1].en, /Unzipping doesn’t run anything/);
  assert.match(zip.steps[2].p.en, /school’s IT person/);
  // The good news is about the file only: a typed password or a scanned code needs the other list, by its answer's name.
  for (const ran of ['no', 'zip']) {
    const last = plan({ ran, where: 'own', accounts: [], when: 'hour' }).intro.at(-1);
    assert.match(last?.en ?? '', /password.*QR/);
    for (const l of ['en', 'es'] as const) assert.ok(last?.[l].includes(T.part2.q.ran.options.unsure[l]), `${ran}: ${last?.[l]}`);
  }
});

test('every possible set of answers: right order, both languages, at most ten steps', () => {
  let count = 0;
  const subsets = (list: string[]): string[][] => list.reduce<string[][]>((all, x) => all.concat(all.map((s) => [...s, x])), [[]]);
  for (const ran of CHOICES.ran)
    for (const where of CHOICES.where)
      for (const accounts of subsets(CHOICES.accounts))
        for (const when of CHOICES.when) {
          const a = { ran, where, accounts, when };
          const p = plan(a);
          const o = p.steps.map((s) => s.id);
          count++;
          assert.ok(o.length <= 10, `${JSON.stringify(a)}: ${o.length} steps`);
          assert.equal(o[o.length - 1], 'help');
          if (p.ran) {
            assert.equal(o[0], 'tell');
            assert.ok(o.indexOf('email') < o.indexOf('accounts') && o.indexOf('accounts') < o.indexOf('two-step') && o.indexOf('two-step') < o.indexOf('clean'), o.join(','));
          }
          for (const s of p.steps) {
            for (const t of [s.h, s.p, ...(s.items ?? [])]) assert.ok(t.en.trim() && t.es.trim() && t.en !== t.es, `${s.id} in ${JSON.stringify(a)}`);
          }
          assert.match(p.steps[p.steps.length - 1].p.es, /017/);
          assert.match(answersLine(a, 'es'), /^Lo ejecutaste: /);
        }
  assert.equal(count, 4 * 3 * 128 * 4);
});
