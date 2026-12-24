// Checks the home page itself in headless Chrome, on the built site served as Vercel serves it (web/preview.mjs: every
// header of vercel.json, the CSP included). Its checker has its own two: dev/video-check.mjs and dev/explain-check.mjs.
//
//   npm run web:build && node dev/home-check.mjs [--lang en|es] [--axe <axe.min.js>] [--only game,keyboard] [--out <folder>] [--headed]
//
// For English and Spanish: the page is in the visitor's language from the first paint (the browser's, the address's, the
// one chosen before) and its first words do not change when the script takes over; "Bait or real?" is played with the
// mouse, by dragging, with the arrow keys and with a finger, and every answer shows the words that give it away and its
// one reason; the second round is not the first; a link to any part, old addresses included, lands on it; the Tab key
// walks the whole page, always on something that can be seen and with its focus ring; the pieces of the extension fold,
// hold the link and say what happened; from 320 to 1920 px nothing is wider than the screen, and the fish, a label or a
// step never lies on a line of text; with less motion the page has everything at once and the game is a list of answers;
// without scripts it can still be read; and when a browser cannot read the checker's file, its place says so and the rest
// of the page is there. No CSP violation, a clean console, no request leaves 127.0.0.1.
//
// With --axe (axe-core's file: npm i axe-core anywhere outside this repo) the whole page is audited too, on a computer and
// on a phone. It takes some five minutes; --only runs the parts named, of language, game, anchors, keyboard, pieces,
// widths, calm, plain, lost and audit, and --lang one language, so several can run at the same time. Pictures go to --out.
// Exit code 1 if a check fails.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { T } from '../web/src/abismo/copy.js';
import { NOT_SAFE, ROUNDS, reasonOf } from '../web/src/abismo/game/cards.js';
import { MOVED, PARTS } from '../web/src/abismo/places.js';
import { startPreview } from '../web/preview.mjs';
import { check, done, launch, openTab, option, outFolder, sleep, text } from './chrome.mjs';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const OUT = outFolder('baitline-home');
if (!existsSync(join(ROOT, 'web', 'dist', 'index.html'))) {
  console.error('Build the site first: npm run web:build');
  process.exit(1);
}
const KINDS = JSON.parse(readFileSync(join(ROOT, 'web', 'src', 'kinds.json'), 'utf8')).types;
const MSG = { en: ['_locales', 'en', 'messages.json'], es: ['i18n', 'es.json'] };
const AXE = option('axe') ? readFileSync(option('axe'), 'utf8') : null;
const ONLY = option('only')?.split(',');
const LANGS = option('lang')?.split(',') ?? ['en', 'es'];
const J = JSON.stringify;
const G = T.game;
const PHONE = { width: 390, height: 844, mobile: true };
const shots = [];
const open = (cdp, url, options) => openTab(cdp, url, { out: OUT, ...options });
async function finish(tab, where) {
  await tab.noTrouble(where);
  shots.push(...tab.pictures);
  await tab.close();
}
/** Every part drawn. */
const whole = (tab, what) => tab.waitFor(`document.querySelectorAll('.later').length === 0 && !!document.querySelector('footer')`, `${what}: every part`, 20000);

/** The fish at each of its places, the labels and the steps, whichever lies on a line of text that can be seen. */
const COVERED = `(() => {
  const lines = [], walk = document.createTreeWalker(document.querySelector('.page'), NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement, what = n.nodeValue.trim();
    if (what.length < 2 || e.closest('svg, .sr, .skip, dialog, [aria-hidden="true"], details:not([open]) > :not(summary)') || getComputedStyle(e).visibility === 'hidden') continue;
    const clips = [];
    for (let a = e; a !== document.body; a = a.parentElement) if (getComputedStyle(a).overflowY !== 'visible') clips.push(a.getBoundingClientRect());
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (r.width > 3 && !clips.some((c) => r.top + r.height / 2 > c.bottom || r.top + r.height / 2 < c.top)) lines.push({ e, what, r });
  }
  const out = [];
  for (const e of document.querySelectorAll('[data-perch], .shout, .xray li, .stair')) {
    const b = e.getBoundingClientRect(), dx = b.width * 0.04, dy = b.height * 0.04; // a label is tilted: its corners are air
    const on = b.width && lines.find(({ e: t, r }) => !e.contains(t) && Math.min(b.right - dx, r.right) - Math.max(b.left + dx, r.left) > 3 && Math.min(b.bottom - dy, r.bottom) - Math.max(b.top + dy, r.top) > 5);
    if (on) out.push((e.dataset.perch ? 'the fish' : e.innerText.trim().slice(0, 20)) + ' on "' + on.what.slice(0, 26) + '" (' + (e.closest('.kind, section, footer')?.id ?? '') + ')');
  }
  return out;
})()`;

// --- the language, before anything is painted ------------------------------------------------------------------------------

/** Writes down each language and headline that is on screen, frame by frame, from the first one there is. */
const WATCH = `window.__seen = []; (function look() { const h = [...document.querySelectorAll('h1')].find((e) => e.getClientRects().length); if (h) { const now = document.documentElement.lang + ' | ' + h.innerText.replace(/\\s+/g, ' ').trim(); if (window.__seen.at(-1) !== now) window.__seen.push(now); } requestAnimationFrame(look); })();`;
async function language(cdp, url, lang) {
  const other = lang === 'en' ? 'es' : 'en';
  const words = (l) => `${l} | ${T.hero.h[l].join(' ')}`;
  const tab = await open(cdp, url);
  await tab.s('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
  const seen = async (address) => {
    await tab.go(url + address);
    await whole(tab, address);
    return (await tab.evaluate('window.__seen')).join(' → ');
  };
  check((await seen('/')) === words(lang), `${lang}: the browser's language from the first paint, and the first words never change`, await tab.evaluate('window.__seen.join(" → ")'));
  check((await seen(`/?lang=${other}`)) === words(other), `${lang}: ?lang=${other} in the address wins`);
  check((await seen('/')) === words(other), `${lang}: ...and is remembered for the next visit`);
  await tab.click(`.top .langs button:nth-child(${lang === 'en' ? 1 : 2})`);
  await tab.waitFor(`document.documentElement.lang === '${lang}' && document.title === ${J(T.title[lang])} && ${text('#game h2')} === ${J(G.h[lang])}`, `${lang}: the EN | ES switch changes the whole page`);
  check((await seen('/')) === words(lang), `${lang}: ...and that is remembered too`);
  await finish(tab, `${lang} language`);
}

// --- the game ---------------------------------------------------------------------------------------------------------------

/** What the page shows about the card on top, once answered. */
const shown = (tab) =>
  tab.evaluate(`(() => { const t = (s) => document.querySelector(s)?.innerText.replace(/\\s+/g, ' ').trim() ?? ''; return { verdict: t('.game-turn h3'), why: t('.game-turn .why'), marks: [...document.querySelectorAll('.card.top .answer-side mark')].map((m) => m.textContent), said: t('.game [role=status]'), next: t('.game-turn .next'), focus: document.activeElement?.className ?? '' }; })()`);
/** Plays one round: `how(answer, i)` gives each answer; on the third card it is the wrong one. */
async function round(tab, lang, n, where, how, onwards) {
  const cards = ROUNDS[n];
  let right = 0;
  const problems = [];
  for (const [i, card] of cards.entries()) {
    if (!(await tab.waitFor(`document.querySelector('.card.top .side .card-t')?.innerText.trim() === ${J(card.title[lang])} && !!document.querySelector('.pick')`, `${where}: card ${i + 1}`))) return;
    await sleep(450);
    const say = i === 2 ? { bait: 'real', real: 'bait' }[card.answer] : card.answer;
    await how(say, i);
    if (!(await tab.waitFor(`!!document.querySelector('.game-turn .next')`, `${where}: an answer to card ${i + 1}`))) return;
    await sleep(500);
    const at = await shown(tab);
    if (say === card.answer) right++;
    const reason = `${reasonOf(card, KINDS, lang)}${card.answer === 'real' ? ` ${NOT_SAFE[lang]}` : ''}`;
    if (at.verdict !== G.told[`${card.answer}${say === card.answer ? 'Right' : 'Wrong'}`][lang]) problems.push(`${card.id}: "${at.verdict}"`);
    if (at.why !== reason) problems.push(`${card.id}: ${at.why}`);
    if (!at.said.includes(at.verdict) || !at.said.includes(reason)) problems.push(`${card.id} is not read out`);
    if (J([...at.marks].sort()) !== J([...(card.marks?.[lang] ?? [])].sort())) problems.push(`${card.id} lights ${at.marks.join(' / ') || 'nothing'}`);
    if (at.next !== (i < 4 ? G.next : G.finish)[lang]) problems.push(`${card.id}: ${at.next}`);
    if (i === 0) await tab.shot('#game .game-grid', `game-${where.replace(/\W+/g, '-')}.png`);
    await onwards(i);
  }
  await tab.waitFor(`${text('.result h3')} === ${J(G.score[lang](right, cards.length))}`, `${where}: "${G.score[lang](right, cards.length)}"`);
  check(problems.length === 0, `${where}: each of the five answers shows its words and its reason, and is read out`, problems.join(' · '));
  check((await tab.evaluate(`[...document.querySelectorAll('.tally li')].map((l) => l.className).join()`)) === cards.map((_, i) => (i === 2 ? 'missed' : 'got')).join(), `${where}: the five dots tell which one was missed`);
}

/** The page as it moves: what waits below to float up is put in its place first. */
async function clear(tab, where) {
  await tab.evaluate(`document.querySelectorAll('[data-wait]').forEach((e) => e.removeAttribute('data-wait'))`);
  await sleep(200);
  const on = await tab.evaluate(COVERED);
  check(on.length === 0, `${where}: no fish, label or step lies on a line of text`, on.slice(0, 4).join(' · '));
}

async function game(cdp, url, lang) {
  const tab = await open(cdp, url);
  await tab.go(`${url}/?lang=${lang}#game`);
  await whole(tab, `${lang} game`);
  await clear(tab, `${lang} game`);
  await round(tab, lang, 0, `${lang} mouse`, (say) => tab.click(`.pick-${say}`), () => tab.click('.game-turn .next'));
  check((await tab.evaluate(`document.activeElement?.classList.contains('result')`)) === true, `${lang}: the result takes the focus`);
  await tab.shot('#game .game-grid', `game-${lang}-result.png`);
  await tab.click('.result .link');
  await round(tab, lang, 1, `${lang} keys`, (say) => tab.key(say === 'bait' ? 'ArrowLeft' : 'ArrowRight', say === 'bait' ? 37 : 39), () => tab.key('ArrowRight', 39));
  await tab.click('.result .link');
  await round(tab, lang, 2, `${lang} dragging`, (say) => tab.drag('.card.top', say === 'bait' ? -190 : 190), () => tab.click('.game-turn .next'));
  await tab.click('.result .btn');
  await sleep(1500);
  check((await tab.evaluate(`location.hash === '#check' && Math.abs(document.querySelector('#check').getBoundingClientRect().top) < 140`)) === true, `${lang}: "${G.now[lang]}" goes to the checker`);
  // A small push is not an answer, and the list is one press away and back.
  await tab.go('about:blank');
  await tab.go(`${url}/?lang=${lang}#game`);
  await tab.waitFor(`!!document.querySelector('.pick')`, `${lang}: a new game`);
  await tab.drag('.card.top', 40);
  await sleep(400);
  check((await tab.evaluate(`!!document.querySelector('.pick')`)) === true, `${lang}: a small push is not an answer`);
  await tab.click('.game .as-text');
  check((await tab.evaluate(`document.querySelectorAll('.answers li').length`)) === 5, `${lang}: "${G.list[lang]}" gives the five with their answers`);
  await finish(tab, `${lang} game`);

  const phone = await open(cdp, url, PHONE);
  await phone.go(`${url}/?lang=${lang}#game`);
  await whole(phone, `${lang} phone game`);
  await clear(phone, `${lang} phone game`);
  await round(phone, lang, 0, `${lang} finger`, (say, i) => (i % 2 ? phone.click(`.pick-${say}`) : phone.drag('.card.top', say === 'bait' ? -150 : 150)), () => phone.click('.game-turn .next'));
  await finish(phone, `${lang} phone game`);
}

// --- links, the keyboard, the extension's pieces ----------------------------------------------------------------------------

async function anchors(cdp, url, lang) {
  const tab = await open(cdp, url);
  const wrong = [];
  const land = async (hash) => {
    await tab.go('about:blank');
    await tab.go(`${url}/?lang=${lang}#${hash}`);
    const id = MOVED[hash] ?? hash;
    await tab.waitFor(`!!document.getElementById('${id}') && !document.getElementById('${id}').classList.contains('later')`, `#${hash}`);
    await sleep(700);
    const top = await tab.evaluate(`Math.round(document.getElementById('${id}').getBoundingClientRect().top)`);
    // The last part is shorter than the screen, so it cannot reach the top.
    const end = await tab.evaluate(`Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2`);
    if (!(end && top < 900) && (top < -90 || top > 200)) wrong.push(`#${hash} at ${top}px`);
  };
  const all = [...PARTS, ...Object.keys(MOVED), ...KINDS.map((k) => k.id)];
  for (const hash of all) await land(hash);
  check(wrong.length === 0, `${lang}: a link to any of its ${all.length} parts lands on it`, wrong.join(', '));
  // From the first screen, before the part exists.
  await tab.go('about:blank');
  await tab.go(`${url}/?lang=${lang}`);
  await tab.click('.hero-copy .actions .btn');
  await sleep(1800);
  const at = await tab.evaluate(`({ hash: location.hash, top: Math.round(document.querySelector('#check').getBoundingClientRect().top) })`);
  check(at.hash === '#check' && Math.abs(at.top) < 140, `${lang}: "${T.hero.check[lang]}" goes to the checker`, `at ${at.top}px`);
  // The second link of the first screen: the extension on a computer; on a phone, which cannot have it, the page for phones.
  const second = `[...document.querySelectorAll('.hero-copy .actions .link')].filter((a) => a.offsetParent).map((a) => a.getAttribute('href')).join(' ')`;
  check((await tab.evaluate(second)) === '#extension', `${lang}: a computer is offered the extension`, await tab.evaluate(second));
  await finish(tab, `${lang} links`);
  const phone = await open(cdp, url, PHONE);
  await phone.go(`${url}/?lang=${lang}`);
  check((await phone.evaluate(second)) === '/app', `${lang}: a phone is offered Baitline for phones`, await phone.evaluate(second));
  await finish(phone, `${lang} links on a phone`);
}

/** Tab, from the top of the page to its end. */
async function keyboard(cdp, url, lang, width) {
  const where = `${lang} Tab key, ${width}px`;
  const tab = await open(cdp, url, { width, height: width < 600 ? 844 : 900 });
  await tab.go(`${url}/?lang=${lang}`);
  await whole(tab, where);
  await sleep(600);
  const stops = [], bad = [];
  for (let i = 0; i < 160; i++) {
    await tab.key('Tab', 9);
    const at = await tab.evaluate(`(async () => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      // The page scrolls to it smoothly: wait until it stops.
      for (let y = NaN, i = 0; i < 25 && y !== e.getBoundingClientRect().top; i++) { y = e.getBoundingClientRect().top; await new Promise((ok) => setTimeout(ok, 60)); }
      const seen = [e, e.closest('.ask'), e.closest('label'), e.closest('.litbox')].filter(Boolean);
      const box = seen.map((x) => x.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0];
      const ring = seen.some((x) => { const s = getComputedStyle(x); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; });
      let dim = 1;
      for (let x = e; x; x = x.parentElement) dim *= Number(getComputedStyle(x).opacity);
      return { what: (e.innerText || e.getAttribute('aria-label') || e.placeholder || e.type || e.tagName).replace(/\\s+/g, ' ').trim().slice(0, 34), part: e.closest('header, #top, section, footer')?.id || e.closest('header')?.className || '', ring, dim: Math.round(dim * 100) / 100, y: Math.round(box.top), h: Math.round(box.height), w: Math.round(box.width), page: Math.round(box.top + scrollY), named: !!(e.innerText || e.getAttribute('aria-label') || e.labels?.length || e.getAttribute('aria-labelledby')) };
    })()`);
    if (!at) break;
    if (stops.length && at.what === stops[0].what && at.part === stops[0].part) break; // round again
    stops.push(at);
    if (!at.ring) bad.push(`${at.what}: no focus ring`);
    if (!at.named) bad.push(`${at.part} ${at.what}: no name`);
    if (at.w < 20 || at.h < 20 || at.dim < 0.9) bad.push(`${at.what}: not to be seen (${at.w} × ${at.h}, ${at.dim})`);
    if (at.y < -4 || at.y + Math.min(at.h, 60) > (width < 600 ? 844 : 900)) bad.push(`${at.what}: out of view at ${at.y}px`);
  }
  const order = stops.map((x) => x.part).filter((p, i, all) => p && p !== all[i - 1]);
  const want = ['top', ...PARTS].filter((p) => order.includes(p));
  check(bad.length === 0, `${where}: ${stops.length} stops, each one seen, named and with its focus ring`, bad.slice(0, 5).join(' · '));
  check(J(order.filter((p) => want.includes(p)).filter((p, i, all) => all.indexOf(p) === i)) === J(want) && stops.at(-1)?.part === 'close', `${where}: from the top to the end, in the order of the page`, order.join(' > '));
  await finish(tab, where);
}

async function pieces(cdp, url, lang) {
  const msg = JSON.parse(readFileSync(join(ROOT, 'extension', ...MSG[lang]), 'utf8'));
  const tab = await open(cdp, url);
  await tab.go(`${url}/?lang=${lang}#extension`);
  await tab.waitFor(`!!document.querySelector('.baitline-banner')`, `${lang}: the extension's warning`);
  const w = await tab.evaluate(`({ title: ${text('.baitline-title')}, lead: ${text('.baitline-lead')}, quotes: document.querySelectorAll('.baitline-banner .baitline-quote').length, fish: document.querySelector('.baitline-pal svg').getBoundingClientRect().width, held: getComputedStyle(document.querySelector('.baitline-held')).backgroundColor })`);
  check(w.title === msg.bannerTitle.message && w.lead === `${msg.bannerLead.message} ${msg.bannerSpread.message}` && w.quotes === 3, `${lang}: it says what the extension says, with three quotes`, w.title);
  check(w.fish >= 60 && w.held === 'rgb(255, 207, 63)', `${lang}: with its fish, and the held link lit`, `${Math.round(w.fish)}px, ${w.held}`);
  await tab.click('.baitline-choice-back');
  await tab.waitFor(`!document.querySelector('.baitline-choice') && ${text('.yt-safe')} === ${J(T.ext.safe[lang])} && document.activeElement.classList.contains('yt-link')`, `${lang}: "${msg.choiceBack.message}" closes the choice, says so and gives the focus back to the link`);
  await tab.click('.yt-link');
  await tab.waitFor(`!!document.querySelector('.baitline-choice')`, `${lang}: the link is held again`);
  await tab.click('.baitline-choice-open');
  await tab.waitFor(`${text('.yt-safe')} === ${J(T.ext.opened[lang])} && location.pathname === '/'`, `${lang}: "${msg.choiceOpen.message}" goes nowhere, and says so`);
  await tab.click('.baitline-banner .baitline-button');
  await tab.waitFor(`!!document.querySelector('.baitline-collapsed') && document.activeElement.classList.contains('baitline-button')`, `${lang}: the warning folds into one line`);
  await tab.click('.baitline-banner .baitline-button');
  await tab.waitFor(`!!document.querySelector('.baitline-signals')`, `${lang}: ...and opens again`);
  await finish(tab, `${lang} extension`);
}

// --- widths, less motion, no scripts, and axe-core ---------------------------------------------------------------------------

async function widths(cdp, url, lang) {
  const wide = [], covered = [];
  const all = [320, 360, 390, 600, 768, 900, 1024, 1280, 1440, 1920];
  for (const width of all) {
    const tab = await open(cdp, url, { width, height: width < 600 ? 780 : 900, mobile: width < 600, calm: true });
    await tab.go(`${url}/?lang=${lang}`);
    await whole(tab, `${lang} ${width}px`);
    await sleep(300);
    const on = await tab.evaluate(COVERED);
    await tab.evaluate(`document.querySelectorAll('details').forEach((d) => { d.open = true; })`);
    await sleep(300);
    covered.push(...[...new Set([...on, ...(await tab.evaluate(COVERED))])].map((x) => `${width}px: ${x}`));
    const at = await tab.evaluate(`(() => { const w = document.documentElement.clientWidth; const out = [...document.querySelectorAll('main :is(h1, h2, h3, p, li, a, button, input, textarea, label, summary), footer :is(h2, p, a, button, summary)')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > w + 1 || r.left < -1) && !e.closest('[aria-hidden="true"], .sr, .skip'); }); return { page: document.scrollingElement.scrollWidth, out: out.slice(0, 3).map((e) => e.tagName + ' ' + e.innerText.slice(0, 24)) }; })()`);
    if (at.page > width || at.out.length) wide.push(`${width}px: ${at.page}px wide, ${at.out.join(' / ')}`);
    await tab.close();
  }
  check(wide.length === 0, `${lang}: nothing is wider than the screen at ${all.join(', ')} px`, wide.join(' · '));
  check(covered.length === 0, `${lang}: ...and no fish, label or step lies on a line of text, folded or open`, covered.slice(0, 6).join(' · '));
}

async function calm(cdp, url, lang) {
  const tab = await open(cdp, url, { calm: true });
  await tab.go(`${url}/?lang=${lang}`);
  await whole(tab, `${lang} less motion`);
  await sleep(500);
  const at = await tab.evaluate(`(() => { const dim = [...document.querySelectorAll('[data-rise]')].filter((e) => Number(getComputedStyle(e).opacity) < 1 || getComputedStyle(e).transform !== 'none'); return { dim: dim.length, moving: document.getAnimations().filter((a) => a.playState === 'running').length, playing: [...document.querySelectorAll('video')].filter((v) => !v.paused).length, swimmer: !!document.querySelector('.swimmer'), cards: [...document.querySelectorAll('.answers li')].map((l) => ({ t: l.querySelector('.card-t').innerText.trim(), marks: l.querySelectorAll('mark').length, why: l.querySelector('.why').innerText.length })) }; })()`);
  check(at.dim === 0 && at.moving === 0 && at.playing === 0 && !at.swimmer, `${lang} less motion: all of it is there and nothing moves`, J({ ...at, cards: at.cards.length }));
  check(at.cards.length === 5 && at.cards.every((c, i) => c.t === ROUNDS[0][i].title[lang] && c.why > 40 && (ROUNDS[0][i].answer === 'real' ? c.marks === 0 : c.marks >= 2)), `${lang} less motion: the game is a list of the five with their answers`);
  await tab.shot('#game', `calm-${lang}-game.png`);
  await tab.click('.answers .link:nth-of-type(1)');
  check((await tab.evaluate(text('.answers .card-t'))) === ROUNDS[1][0].title[lang], `${lang} less motion: "${G.more[lang]}"`);
  await tab.click('.answers .link:nth-of-type(2)');
  await tab.waitFor(`!!document.querySelector('.pick')`, `${lang} less motion: "${G.play[lang]}"`);
  await tab.click('.pick-bait');
  await tab.waitFor(`!!document.querySelector('.game-turn .next')`, `${lang} less motion: ...and it can be played`);
  await finish(tab, `${lang} less motion`);
}

async function plain(cdp, url) {
  for (const options of [{}, PHONE]) {
    const where = `no scripts, ${options.width ?? 1440}px`;
    const tab = await open(cdp, url, { ...options, scripts: false });
    await tab.go(`${url}/`);
    // The page has no scripts, but the protocol can still read it.
    const { root } = await tab.s('DOM.getDocument', { depth: 0 });
    const { nodeId } = await tab.s('DOM.querySelector', { nodeId: root.nodeId, selector: 'body' });
    const { outerHTML } = await tab.s('DOM.getOuterHTML', { nodeId });
    const words = outerHTML.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ');
    const missing = [T.hero.h.en[0], T.plain.needs.en, T.plain.needs.es, ...KINDS.flatMap((k) => [k.name.en, k.name.es]), ...ROUNDS.flat().map((c) => reasonOf(c, KINDS, 'en'))].filter((x) => !words.includes(x));
    check(missing.length === 0, `${where}: the first screen, the answers of the game and the eight kinds can be read`, missing.slice(0, 2).join(' | '));
    const { cssContentSize: size } = await tab.s('Page.getLayoutMetrics');
    check(size.width <= (options.width ?? 1440), `${where}: nothing wider than the screen`, `${size.width}px`);
    await tab.shot(null, `plain-${options.width ?? 1440}.png`);
    check(tab.log.csp.length === 0 && tab.log.blocked.length === 0, `${where}: no CSP violation, no request leaves 127.0.0.1`);
    shots.push(...tab.pictures);
    await tab.close();
  }
}

/** A browser from before 2023: the checker's file does not even parse there. */
async function lost(cdp, url, lang) {
  const where = `${lang}, the checker's file cannot be read`;
  const tab = await open(cdp, url, { broken: /\/static\/Check-[^/]*\.js$/ });
  await tab.go(`${url}/?lang=${lang}#census`);
  await whole(tab, where);
  const at = await tab.evaluate(`({ says: document.querySelector('#check')?.innerText ?? '', empty: ${J(PARTS)}.filter((id) => !document.getElementById(id)?.innerText.trim()) })`);
  check(at.says.includes(T.lost.say[lang]) && at.says.includes(T.lost.again[lang]), `${where}: its place says so`, at.says.slice(0, 80));
  check(at.empty.length === 0, `${where}: every other part is there`, at.empty.join(' '));
  await tab.shot('#check', `lost-${lang}.png`);
  await finish(tab, where);
}

async function audit(cdp, url, lang) {
  for (const options of [{}, PHONE]) {
    const where = `${lang} axe, ${options.width ?? 1440}px`;
    const tab = await open(cdp, url, { ...options, calm: true });
    await tab.go(`${url}/?lang=${lang}`);
    await whole(tab, where);
    await tab.evaluate(AXE);
    const run = async (state) => {
      await sleep(400);
      const r = await tab.evaluate(`axe.run(document, { resultTypes: ['violations', 'incomplete'] }).then((r) => ({ bad: r.violations.map((v) => v.id + ' (' + v.impact + ', ' + v.nodes.length + '): ' + v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')), passes: r.passes.length, unsure: r.incomplete.map((v) => v.id + ' ' + v.nodes.length) }))`);
      check(r.bad.length === 0, `${where}, ${state}: ${r.passes} rules pass, none fails`, r.bad.length ? r.bad.join(' · ') : r.unsure.length ? `to look at: ${r.unsure.join(', ')}` : '');
    };
    await run('as it opens');
    await tab.evaluate(`document.querySelectorAll('details').forEach((d) => { d.open = true; })`);
    await run('everything unfolded');
    await tab.click('.answers .link:nth-of-type(2)');
    await tab.click('.pick-real');
    await tab.click('#check [role=tab][data-mode=link]');
    await run('a card answered, a link asked for');
    await tab.click('#check [role=tab][data-mode=asks]');
    await tab.click('#check .asks .ask');
    await run('what it asks, answered');
    await finish(tab, where);
  }
}

const preview = await startPreview(0);
try {
  console.log(`site on ${preview.url}; pictures in ${OUT}`);
  for (const lang of LANGS) {
    const cdp = await launch(lang);
    try {
      const part = (f, ...rest) => (!ONLY || ONLY.includes(f.name)) && f(cdp, preview.url, lang, ...rest);
      await part(language);
      await part(game);
      if (lang === 'en') await part(anchors); // the addresses are the same in both
      for (const width of [1440, 390]) await part(keyboard, width);
      await part(pieces);
      await part(widths);
      await part(calm);
      if (lang === 'en') await part(plain);
      await part(lost);
      if (AXE) await part(audit);
    } finally {
      await cdp.close();
    }
  }
} finally {
  await preview.close();
}
done(shots);
