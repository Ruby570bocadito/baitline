// Checks the home page's checker, "Is it bait?" (web/src/abismo/sections/Check.jsx), its three ways to ask, in headless
// Chrome, on the built site served as Vercel serves it with its functions (dev/video-preview.mjs: every header of
// vercel.json, the CSP included; YouTube, X and Bluesky are the preview's stand-ins, so nothing leaves this machine and no
// quota is spent).
//
//   node dev/video-check.mjs [--lang en|es] [--build | --dist <folder>] [--out <folder>] [--headed]
//
// --lang checks one language only: the two can run at the same time and take half as long. --build builds the site aside
// first (dev/explain-preview.mjs buildAside: web/dist is not touched); --dist serves an existing build; with neither it
// serves web/dist (npm run web:build).
//
// The text, for English and Spanish: it is the first way, with a made-up lure already read; a pasted text lights up its
// words and is never sent; a command is said in words; an honest text never comes out as safe; a link pasted there is
// offered as a link check and sends nothing until pressed.
//
// A YouTube link, at 1440 px: "A link" opens the form with the focus in it; a channel or a text that is no link is refused
// in the page, with nothing sent; a link pasted into the box is checked at once and only {"id": "<id>"} leaves the browser
// (not the "si" code, not the time); the answer shows the verdict, the signs and the extension's quoted lines with no live
// link in them, and "Explain it to me", in a build that has it (web/explain-on.mjs, --build), sends only listed facts; an
// honest video, a video not found, the quota spent,
// YouTube failing and being offline each say so; "Paste the description instead" goes back to the text; switching the
// language translates the answer. At 390 px on a touch screen: the form is thumb-sized, nothing is wider than the screen
// and the answer is brought into view. With the kill switch off, the page says link checks are off.
//
// A post: a link from X or Bluesky sends only the parts that name the post (never the name in an X link), and the answer
// shows the verdict and an excerpt with no live link, password or name; a post with no words, not found or failing, a link
// from TikTok or Discord (nothing sent) and any other page say so and open "What does it ask you to do?" right there.
// What it asks: fourteen real checkboxes, by mouse, by keyboard and by thumb; the strongest level leads and no advice comes
// twice; "None of these" excludes the others; "I already did it" leads to /check; nothing is ever sent. At 390 px the
// answer stays at hand in a bar at the bottom of the screen, which leads to it.
//
// No CSP violation, no script error, no request leaves 127.0.0.1. The place every part of the page takes is measured at
// 390, 768, 1024 and 1440 px against what is reserved for it (.later in web/src/abismo/styles/base.css). Pictures go to
// --out. Exit code 1 if a check fails.
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, done, flag, launch, openTab, option, outFolder, sleep, text } from './chrome.mjs';
import { buildAside } from './explain-preview.mjs';
import { FAILING, POSTS, VIDEOS, startVideoPreview } from './video-preview.mjs';
import { validateFacts } from '../api/explain.js';
import { ASKS, combine } from '../src/asks.ts';
import { T } from '../web/src/abismo/copy.js';
import { PARTS } from '../web/src/abismo/places.js';
import { TRYIT } from '../web/src/content.js';
import { EXPLAIN_ON } from '../web/explain-on.mjs';
import { COPY } from '../web/src/explain/copy.js';
import { findBareHosts } from '../census/lib.ts';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const OUT = outFolder('baitline-video');
const DIST = flag('build') ? buildAside() : resolve(option('dist') ?? join(ROOT, 'web', 'dist'));
if (!existsSync(join(DIST, 'index.html'))) {
  console.error(`No built site in ${DIST}: npm run web:build, or --build`);
  process.exit(1);
}

const LANGS = ['en', 'es'].filter((l) => !option('lang') || option('lang') === l);
if (!LANGS.length) {
  console.error(`--lang takes en or es, not ${option('lang')}`);
  process.exit(1);
}

/** Whether the build under test has "Explain it to me": one made aside always does. */
const WITH_EXPLAIN = flag('build') || EXPLAIN_ON;
const K = T.check;
const { link: L, post: P, asks: W } = TRYIT;
const J = JSON.stringify;
const shots = [];
const open = (cdp, url, options) => openTab(cdp, url, { out: OUT, quiet: /favicon|\/api\/(?:video|post)|status of (?:404|503)/, ...options });
const BOX = '#check .litbox textarea', LINK = '#check .field';
const mode = (m) => `#check [role=tab][data-mode=${m}]`;
const TITLE = text('#check .answer h3');
const switchTo = (l) => `.top .langs button:nth-child(${l === 'en' ? 1 : 2})`;
/** Fails if a text holds anything a browser or a chat app would turn into a link. */
const liveLinks = (t) => [...(t.match(/[a-z][a-z0-9+.-]*:\/\/\S*/gi) ?? []), ...findBareHosts(t).map((h) => h.host)];
/** The checker, open at `url`, drawn and answering. */
async function start(cdp, url, lang, options, more = '') {
  const tab = await open(cdp, url, options);
  await tab.go(`${url}/?lang=${lang}${more}#check`);
  return (await tab.waitFor(`!!document.querySelector('#check .answer h3')`, `${lang}: the checker`)) ? tab : null;
}
async function finish(tab, where) {
  await tab.noTrouble(where);
  shots.push(...tab.pictures);
  await tab.close();
}
/** The answer of a text or a link, as the page shows it. */
const card = (tab) =>
  tab.evaluate(`(() => { const c = document.querySelector('#check .answer'); return { all: c.innerText, about: c.querySelector('.about')?.innerText ?? '', count: c.querySelector('.count')?.innerText ?? '', signals: [...c.querySelectorAll('.signs li')].map((l) => l.dataset.signal), quotes: [...c.querySelectorAll('.signs li')].filter((l) => l.querySelector('q')).map((l) => ({ q: l.querySelector('q').innerText, why: l.querySelector('span').innerText })), none: [...c.querySelectorAll('.none')].map((p) => p.innerText), explain: !!c.querySelector('.explain-more') }; })()`);

async function texts(cdp, url, lang) {
  const tr = (v) => v[lang];
  const tab = await start(cdp, url, lang);
  if (!tab) return;
  const tabs = await tab.evaluate(`[...document.querySelectorAll('#check [role=tab]')].map((b) => b.innerText + ':' + b.getAttribute('aria-selected')).join()`);
  check(tabs === `${tr(K.tabs.text)}:true,${tr(K.tabs.link)}:false,${tr(K.tabs.asks)}:false`, `${lang}: "${tr(K.tabs.text)}" | "${tr(K.tabs.link)}" | "${tr(K.tabs.asks)}", the text first`, tabs);
  check((await tab.evaluate(`document.querySelector('${BOX}').maxLength`)) === 10000, `${lang}: a text of 10,000 characters at most`);
  await tab.waitFor(`${TITLE} === ${J(tr(K.lure))}`, `${lang}: a made-up lure, read when the page opens`);
  const first = await card(tab);
  check(first.quotes.length === first.signals.length && first.quotes.every((x) => x.q && x.why), `${lang}: ...each of its ${first.signals.length} signs quoted, with why`);
  check((await tab.evaluate(`[...document.querySelectorAll('#check .twin mark')].length`)) >= 3, `${lang}: ...and lit in the box`);
  await tab.shot('#check .bench-check', `text-${lang}-desktop-lure.png`);

  // The other two samples: a command said in words, and an honest text that is never called safe.
  await tab.click('#check .samples button:nth-of-type(2)');
  await tab.waitFor(`${TITLE} === ${J(tr(K.command))}`, `${lang}: "${tr(K.command)}" for a command`);
  check((await tab.evaluate(`document.querySelectorAll('#check .steps li').length`)) >= 2, `${lang}: ...with what it would do, in words`);
  await tab.shot('#check .bench-check', `text-${lang}-desktop-command.png`);
  await tab.click('#check .samples button:nth-of-type(3)');
  await tab.waitFor(`${TITLE} === ${J(tr(K.clean))} && ${text('#check .answer')}.includes(${J(tr(K.cleanText))})`, `${lang}: an honest text has no warning signs, and that is never called safe`);
  check(!(await card(tab)).explain, `${lang}: ...and offers no explanation`);
  await tab.shot('#check .bench-check', `text-${lang}-desktop-honest.png`);

  // One's own text, typed; and the box emptied.
  await tab.type(BOX, 'FREE Nitro generator 2026, no virus. Password: 1234');
  await tab.waitFor(`${TITLE} === ${J(tr(K.lure))}`, `${lang}: a typed text is read when the person stops`);
  await tab.click('#check .clear');
  await tab.waitFor(`${TITLE} === ${J(tr(K.idle))} && document.activeElement === document.querySelector('${BOX}') && document.querySelector('${BOX}').value === ''`, `${lang}: "${tr(K.text.clear)}" empties it and keeps the focus there`);

  // A link pasted into the text box: offered as a link check, nothing sent until pressed.
  await tab.paste(BOX, 'https://youtu.be/bltLureVid1?si=MadeUpShareCode');
  await tab.waitFor(`${TITLE} === ${J(tr(L.found.title))}`, `${lang}: "${tr(L.found.title)}" for a link in the text box`);
  check(Object.values(tab.log.api).flat().length === 0, `${lang}: nothing at all has been sent so far`);
  await tab.shot('#check .bench-check', `video-${lang}-desktop-found.png`);
  await tab.click('#check .found-go');
  await tab.waitFor(`${TITLE} === ${J(tr(K.lure))} && !!document.querySelector('${LINK}')`, `${lang}: the link checked from the text box`);
  check(tab.log.api.video.length === 1 && tab.log.api.video[0].body === '{"id":"bltLureVid1"}', `${lang}: ...with the video's id only`, tab.log.api.video[0]?.body);
  await finish(tab, `${lang} text`);
}

async function desktop(cdp, url, lang) {
  const other = lang === 'en' ? 'es' : 'en';
  const tr = (v) => v[lang];
  const tab = await start(cdp, url, lang);
  if (!tab) return;
  const { video, explain } = tab.log.api;
  await tab.click(mode('link'));
  await tab.waitFor(`document.activeElement === document.querySelector('${LINK}')`, `${lang}: "${tr(K.tabs.link)}" puts the focus in the link box`);
  const idle = await tab.evaluate(`({ title: ${TITLE}, steps: document.querySelectorAll('#check .howto li').length, described: document.getElementById(document.querySelector('${LINK}').getAttribute('aria-describedby'))?.innerText, privacy: [...document.querySelectorAll('#check .sent a')].map((a) => a.getAttribute('href')).join() })`);
  check(idle.title === tr(L.idle) && idle.steps === 3, `${lang}: "${tr(L.idle)}" and the three steps`, `${idle.title} · ${idle.steps}`);
  check(idle.described === tr(K.link.hint), `${lang}: the box is described by where a link can come from`, idle.described);
  check(idle.privacy === `/privacy.html#${lang}-video,/privacy.html#${lang}-post`, `${lang}: "${tr(L.sent)}" leads to what is sent, for YouTube and for X and Bluesky`);
  await tab.shot('#check .bench-check', `video-${lang}-desktop-idle.png`);

  // Refused in the page: a text that is no link, a channel, nothing. Nothing is sent.
  for (const [link, msg] of [['Password 1234', L.errors.notLink], ['https://www.youtube.com/@madeupchannel', L.errors.notVideo], ['', L.errors.empty]]) {
    await tab.type(LINK, link);
    await tab.key('Enter', 13);
    await tab.waitFor(`${TITLE} === ${J(tr(msg.title))}`, `${lang}: "${tr(msg.title)}" for ${link || 'an empty box'}`);
  }
  check(video.length === 0, `${lang}: a link that is not a video sends nothing`);

  // A lure, pasted: checked at once, only the id sent.
  await tab.paste(LINK, 'https://youtu.be/bltLureVid1?si=MadeUpShareCode&t=42');
  await tab.waitFor(`${TITLE} === ${J(tr(K.lure))}`, `${lang}: a pasted lure checked at once`);
  const req = video[0];
  check(video.length === 1 && req?.method === 'POST' && req.body === '{"id":"bltLureVid1"}', `${lang}: only {"id": "bltLureVid1"} is sent (no "si", no time)`, req?.body);
  check(/application\/json/.test(req?.headers['Content-Type'] ?? req?.headers['content-type'] ?? ''), `${lang}: as JSON`, J(req?.headers));
  const lure = await card(tab);
  check(lure.about.includes(VIDEOS.bltLureVid1.title), `${lang}: the answer names the video by its title`);
  check(lure.signals.length === 6 && lure.count === TRYIT.found[lang](6, 'lure'), `${lang}: its six signs`, lure.signals.join(', '));
  check(lure.quotes.length === 3 && lure.quotes.every((x) => x.q && x.why), `${lang}: three quoted lines, each with why`, lure.quotes.map((x) => x.q).join(' | '));
  check(lure.quotes.some((x) => x.q.includes('mediafire[.]com/…')), `${lang}: the download link quoted as its disarmed site`);
  check(liveLinks(lure.all).length === 0, `${lang}: no live link anywhere in the answer`, liveLinks(lure.all).join(', '));
  check(!lure.all.includes('madeupfolder') && !lure.quotes.some((x) => /\d{4}/.test(x.q)), `${lang}: no path of a link, no password`);
  await tab.shot('#check .bench-check', `video-${lang}-desktop-lure.png`);

  // "Explain it to me": the same widget as on /check, the same facts, never the text.
  check(!!lure.explain === WITH_EXPLAIN, `${lang}: ${WITH_EXPLAIN ? 'an explanation is offered' : 'no explanation is offered while its switch is off'}`);
  if (WITH_EXPLAIN) {
    await tab.click('#check .explain-more summary');
    await tab.click('#check .explain-go');
    await tab.waitFor(`!document.querySelector('#check .explain-out').hidden`, `${lang}: the explanation`);
    let facts = null;
    try {
      facts = JSON.parse(explain[0]?.body ?? '');
    } catch {
      /* checked below */
    }
    check(explain.length === 1 && !!facts && validateFacts(facts).ok && facts.context === 'video' && facts.lang === lang, `${lang}: "${COPY[lang].button}" sends only listed facts`, explain[0]?.body);
    check(J(facts?.signals) === J(lure.signals), `${lang}: ...the signs of the video`);
  }

  // The language switch translates the answer.
  await tab.click(switchTo(other));
  await tab.waitFor(`${TITLE} === ${J(K.lure[other])}`, `${lang} → ${other}: the answer in ${other}`);
  await tab.click(switchTo(lang));
  await tab.waitFor(`${TITLE} === ${J(tr(K.lure))}`, `${other} → ${lang}: and back`);

  // An honest video, typed, and Enter.
  await tab.type(LINK, 'www.youtube.com/watch?v=bltFairVid1&list=PLmadeup');
  await tab.key('Enter', 13);
  await tab.waitFor(`${TITLE} === ${J(tr(K.clean))}`, `${lang}: an honest video has no warning signs`);
  const fair = await card(tab);
  check(fair.none[0] === tr(L.none) && !fair.explain, `${lang}: ...says that is not proof, and offers no explanation`);
  check(video.at(-1)?.body === '{"id":"bltFairVid1"}', `${lang}: ...with its id only (no playlist)`);

  // A Short, a lure written with look-alike letters: checked like any video.
  await tab.type(LINK, 'youtube.com/shorts/bltShortVd1?si=x');
  await tab.key('Enter', 13);
  await tab.waitFor(`${TITLE} === ${J(tr(K.lure))} && ${text('#check .about')}.includes('#shorts')`, `${lang}: a Short`);
  await tab.type(LINK, 'https://m.youtube.com/watch?v=bltTricks01&pp=x');
  await tab.key('Enter', 13);
  await tab.waitFor(`${text('#check .about')}.includes('no key')`, `${lang}: a lure written with look-alike letters`);
  const tricks = await card(tab);
  check((await tab.evaluate(TITLE)) === tr(K.lure) && liveLinks(tricks.all).length === 0, `${lang}: ...is a lure, and its hidden links come back disarmed`, liveLinks(tricks.all).join(', '));

  // Not found, YouTube failing, the quota spent.
  for (const [id, msg] of [['bltGone0001', L.errors.notFound], [FAILING.broken, L.errors.generic], [FAILING.quota, L.errors.daily]]) {
    await tab.type(LINK, `https://youtu.be/${id}`);
    await tab.key('Enter', 13);
    await tab.waitFor(`${TITLE} === ${J(tr(msg.title))}`, `${lang}: "${tr(msg.title)}" for ${id}`);
  }
  check((await tab.evaluate(text('#check .message'))) === tr(L.errors.daily.body), `${lang}: ...says why and what to do instead`);
  await tab.shot('#check .bench-check', `video-${lang}-desktop-quota.png`);
  await tab.click('#check .way-out');
  await tab.waitFor(`document.activeElement === document.querySelector('${BOX}') && document.querySelector('${BOX}').value === ''`, `${lang}: "${tr(L.useText)}" goes back to an empty text box`);

  // Offline: nothing is tried, and the page says so.
  await tab.click(mode('link'));
  await tab.s('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const before = video.length;
  await tab.type(LINK, 'https://youtu.be/bltOneSign1');
  await tab.key('Enter', 13);
  await tab.waitFor(`${TITLE} === ${J(tr(L.errors.offline.title))}`, `${lang}: "${tr(L.errors.offline.title)}" offline`);
  check(video.length === before, `${lang}: ...and nothing is tried`);
  await tab.s('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await tab.key('Enter', 13);
  await tab.waitFor(`${TITLE} === ${J(tr(K.one))}`, `${lang}: back online, the same link is checked (one warning sign)`);
  await finish(tab, `${lang} desktop`);
}

// --- a post on X or Bluesky, and the links nobody can read ----------------------------------------------------------------

/** Chooses (or drops) asks with the mouse, or with a thumb. */
async function choose(tab, ids) {
  for (const id of ids) await tab.click(`#check .asks [data-ask="${id}"]`);
}
/** The answer to "What does it ask you to do?" as the page shows it. */
const asked = (tab) =>
  tab.evaluate(`(() => {
    const a = document.querySelector('#check .answer');
    const all = (s) => [...a.querySelectorAll(s)].map((e) => e.innerText.replace(/\\s+/g, ' ').trim());
    return { level: a.dataset.level, title: all('h3')[0] ?? '', asks: [...a.querySelectorAll('.whys li')].map((l) => l.dataset.ask), whys: all('.whys li span'), advice: all('.advice li'), now: all('.did-what ol li'), href: a.querySelector('.did-what a')?.getAttribute('href') ?? '', note: all('.did-what .small')[0] ?? '' };
  })()`);
/** Whether that is what src/asks.ts says about these asks. */
function saysWhat(a, ids, did, lang) {
  const want = combine(ids, did);
  const now = want.already;
  const said = (list) => list.map((x) => x[lang].replace(/\s+/g, ' ').trim()).join();
  return (
    a.level === want.level && a.title === want.title[lang] && a.asks.join() === want.asks.map((x) => x.id).join() && a.whys.join() === said(want.asks.map((x) => x.why)) &&
    a.advice.join() === said(want.advice) && a.now.join() === said(now?.moves ?? []) && a.href === (now?.href ?? '') && a.note === (now?.hint?.[lang] ?? '')
  );
}

async function posts(cdp, url, lang) {
  const tr = (v, site) => (typeof v[lang] === 'function' ? v[lang](site) : v[lang]);
  const other = lang === 'en' ? 'es' : 'en';
  const tab = await start(cdp, url, lang);
  if (!tab) return;
  const { video, post } = tab.log.api;
  await tab.click(mode('link'));

  // X: a lure, pasted with a name and a sharing code.
  await tab.paste(LINK, `https://x.com/madeup_author/status/${POSTS.x.lure.id}?s=20&t=MadeUpShareCode`);
  await tab.waitFor(`${TITLE} === ${J(tr(K.lure))}`, `${lang}: a pasted post on X checked at once`);
  check(post.length === 1 && post[0].method === 'POST' && post[0].body === `{"platform":"x","id":"${POSTS.x.lure.id}"}`, `${lang}: only the post's number is sent (no name, no sharing code)`, post[0]?.body);
  const lure = await card(tab);
  check(lure.about.startsWith(tr(P.label)) && lure.about.includes('FREE Fortnite aimbot 2026'), `${lang}: the answer shows the start of the post`, lure.about);
  check(lure.signals.length === 4 && lure.quotes.length === 3, `${lang}: its four warning signs, three of them quoted from the post`, lure.signals.join(', '));
  check(liveLinks(lure.all).length === 0 && !/2026\n|Password: 2026|@[a-z]/i.test(lure.all) && !lure.all.includes('madeup'), `${lang}: no live link, no password and no name in the answer`, liveLinks(lure.all).join(', '));
  check(!lure.explain && !(await tab.evaluate(`!!document.querySelector('#check .asks')`)), `${lang}: no AI explanation for a post (it only knows videos)`);
  await tab.shot('#check .bench-check', `post-${lang}-desktop-x-lure.png`);
  await tab.click(switchTo(other));
  await tab.waitFor(`document.querySelector('#check .about')?.innerText.startsWith(${J(P.label[other])})`, `${lang} → ${other}: the post's answer in ${other}`);
  await tab.click(switchTo(lang));

  // An honest post: that proves nothing, and the person can say what it asks.
  await tab.type(LINK, `twitter.com/madeup_author/status/${POSTS.x.fair.id}`);
  await tab.key('Enter', 13);
  await tab.waitFor(`${TITLE} === ${J(tr(K.clean))}`, `${lang}: an honest post has no warning signs`);
  const fair = await card(tab);
  check(fair.none[0] === tr(P.none) && fair.none[1] === tr(P.xLinks), `${lang}: ...says that proves nothing, and that X hides where links go`);
  await tab.click('#check .way-out');
  await tab.waitFor(`!!document.querySelector('#check .asks') && document.activeElement === document.querySelector('${mode('asks')}')`, `${lang}: "${tr(P.useAsks)}" opens the third way in, with the focus on its tab`);
  await tab.click(mode('link'));

  // Bluesky: by the account's handle; the download is only in the address behind a word.
  const { handle, did, lure: blueskyLure, fair: blueskyFair } = POSTS.bluesky;
  await tab.type(LINK, `https://bsky.app/profile/${handle}/post/${blueskyLure.rkey}`);
  await tab.key('Enter', 13);
  await tab.waitFor(`${TITLE} === ${J(tr(K.lure))}`, `${lang}: a lure on Bluesky`);
  check(post.at(-1)?.body === J({ platform: 'bluesky', handle, rkey: blueskyLure.rkey }), `${lang}: ...sent as its account and its key`, post.at(-1)?.body);
  const blue = await card(tab);
  check(blue.signals.includes('file_host') && blue.quotes.some((x) => x.q.includes('mediafire[.]com/…')) && liveLinks(blue.all).length === 0, `${lang}: ...and the address behind "here" is read, and shown disarmed`, blue.quotes.map((x) => x.q).join(' | '));
  await tab.type(LINK, `bsky.app/profile/${did}/post/${blueskyFair.rkey}`);
  await tab.key('Enter', 13);
  await tab.waitFor(`${TITLE} === ${J(tr(K.clean))}`, `${lang}: an honest post on Bluesky, by the account's id`);

  // What cannot be read opens the choices right there, under a message that names the site.
  const sent = () => post.length + video.length;
  for (const [link, msg, site, asks] of [
    [`https://x.com/a/status/${POSTS.x.picture.id}`, P.errors.noText, 'X', 1],
    ['https://x.com/a/status/99', P.errors.notFound, 'X', 1],
    [`https://x.com/a/status/${POSTS.x.broken.id}`, P.errors.generic, 'X', 1],
    ['https://discord.gg/madeupcode', P.errors.chat, 'Discord', 0],
    ['https://example.org/watch?v=bltLureVid1', P.errors.unknownLink, '', 0],
    ['https://www.tiktok.com/@madeup/video/7000000000000000000', P.errors.closed, 'TikTok', 0],
  ]) {
    const before = sent();
    await tab.type(LINK, link);
    await tab.key('Enter', 13);
    await tab.waitFor(`${text('#check .cannot .message')} === ${J(tr(msg.body, site))} && !!document.querySelector('#check .asks')`, `${lang}: "${tr(msg.title, site)}", with the choices right there, for ${link.replace(/^https:\/\//, '')}`);
    check((await tab.evaluate(text('#check .cannot h3'))) === tr(msg.title, site) && sent() === before + asks, `${lang}: ...${asks ? 'after one request' : 'and nothing is sent'}`);
  }
  check(await tab.evaluate(`document.querySelector('#check .cannot').getAttribute('role') === 'status' && !document.querySelector('#check [aria-live] .asks')`), `${lang}: the message is announced, and the choices are not read out one by one`);
  await choose(tab, ['link', 'command']);
  const there = await asked(tab);
  check(saysWhat(there, ['link', 'command'], false, lang), `${lang}: ...and answered beside them`, `${there.title}: ${there.asks.join(', ')}`);
  await tab.shot('#check .bench-check', `asks-${lang}-desktop-tiktok.png`);

  // Another link starts from no choices. A page of X that is not a post says how to copy one, without the choices.
  await tab.type(LINK, 'https://vm.tiktok.com/ZMadeUp1/');
  await tab.key('Enter', 13);
  await tab.waitFor(`document.querySelectorAll('#check .asks input:checked').length === 0`, `${lang}: another link starts from no choices`);
  await tab.type(LINK, 'https://x.com/madeup_author');
  await tab.key('Enter', 13);
  await tab.waitFor(`${TITLE} === ${J(tr(P.errors.notPost.title))} && !document.querySelector('#check .asks')`, `${lang}: "${tr(P.errors.notPost.title)}" for a profile`);

  // Offline: a post says so, and the choices still work.
  await tab.s('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await tab.type(LINK, `https://x.com/a/status/${POSTS.x.fair.id}`);
  await tab.key('Enter', 13);
  await tab.waitFor(`${text('#check .cannot h3')} === ${J(tr(P.errors.offline.title))}`, `${lang}: "${tr(P.errors.offline.title)}" for a post offline`);
  await choose(tab, ['qr']);
  check(saysWhat(await asked(tab), ['qr'], false, lang), `${lang}: ...and the choices still answer`);
  await tab.s('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await finish(tab, `${lang} posts`);
}

// --- "What does it ask you to do?" ------------------------------------------------------------------------------------------

async function asksDesktop(cdp, url, lang) {
  const tr = (v) => v[lang];
  const other = lang === 'en' ? 'es' : 'en';
  const tab = await start(cdp, url, lang);
  if (!tab) return;
  await tab.click(mode('asks'));
  await tab.waitFor(`${TITLE} === ${J(tr(W.idle.title))}`, `${lang}: "${tr(K.tabs.asks)}" opens the choices`);
  const form = await tab.evaluate(`(() => { const f = document.querySelector('#check fieldset'); return { legend: f.querySelector('legend').innerText.trim(), described: f.getAttribute('aria-describedby').split(' ').every((id) => document.getElementById(id)), boxes: [...f.querySelectorAll('input')].map((i) => i.type + ':' + i.labels[0]?.innerText.trim() + ':' + !!i.closest('label').querySelector('svg path[d]')) }; })()`);
  check(form.legend === tr(W.legend) && form.described, `${lang}: a group named "${tr(W.legend)}", with its hint`, form.legend);
  check(form.boxes.join('|') === ASKS.map((a) => `checkbox:${tr(a.label)}:true`).join('|'), `${lang}: ${ASKS.length} checkboxes, each with its words and its picture`);
  await tab.shot('#check .bench-check', `asks-${lang}-desktop-idle.png`);

  // One, then more: the strongest level leads, in the module's own words, and no advice twice.
  await choose(tab, ['link']);
  check(saysWhat(await asked(tab), ['link'], false, lang), `${lang}: one that honest people ask for too: "${tr(combine(['link']).title)}"`);
  await choose(tab, ['locked-file', 'antivirus']);
  const lure = await asked(tab);
  check(saysWhat(lure, ['link', 'locked-file', 'antivirus'], false, lang), `${lang}: three of a usual lure: "${lure.title}", strongest first`, lure.asks.join(', '));
  check(new Set(lure.advice).size === lure.advice.length && lure.advice.length === 2, `${lang}: ...with no advice twice`, lure.advice.join(' | '));
  await tab.shot('#check .bench-check', `asks-${lang}-desktop-stop.png`);

  // "I already did it": what to do now, and the way to /check.
  await tab.click('#check .did-btn');
  const did = await asked(tab);
  check(saysWhat(did, ['link', 'locked-file', 'antivirus'], true, lang) && did.href === '/check', `${lang}: "${tr(W.already)}" says what to do now and leads to /check`, did.now.join(' | '));
  check((await tab.evaluate(`document.querySelector('#check .did-btn').getAttribute('aria-expanded')`)) === 'true', `${lang}: ...and the button says it is open`);
  await tab.shot('#check .bench-check', `asks-${lang}-desktop-done.png`);
  check((await tab.evaluate(`getComputedStyle(document.querySelector('#check .see')).display`)) === 'none', `${lang}: no bar on a wide screen, where the answer is beside the list`);

  // The language switch translates the answer; "None of these" and the others exclude each other; "Start again".
  await tab.click(switchTo(other));
  await tab.waitFor(`${TITLE} === ${J(combine(['antivirus']).title[other])}`, `${lang} → ${other}: the answer in ${other}`);
  check(saysWhat(await asked(tab), ['link', 'locked-file', 'antivirus'], true, other), `${lang} → ${other}: ...every line of it`);
  await tab.click(switchTo(lang));
  await choose(tab, ['none']);
  const none = await tab.evaluate(`({ checked: [...document.querySelectorAll('#check .asks input:checked')].map((i) => i.closest('label').dataset.ask).join(), title: ${TITLE}, already: !!document.querySelector('#check .did-btn') })`);
  check(none.checked === 'none' && none.title === tr(combine(['none']).title) && !none.already, `${lang}: "None of these" alone: "${none.title}"`, none.checked);
  await tab.shot('#check .bench-check', `asks-${lang}-desktop-none.png`);
  await tab.click('#check .again');
  await tab.waitFor(`${TITLE} === ${J(tr(W.idle.title))} && !document.querySelector('#check .asks input:checked') && document.activeElement === document.querySelector('#check .asks input')`, `${lang}: "${tr(W.clear)}", with the focus on the first choice`);

  // The keyboard alone: the arrows go from one way to the next, Tab from one choice to the next, Space chooses, and the
  // focus is seen around the whole tile.
  await tab.evaluate(`document.querySelector('${mode('text')}').click(), document.querySelector('${mode('text')}').focus()`);
  await tab.key('ArrowLeft', 37);
  await tab.waitFor(`document.activeElement === document.querySelector('${mode('asks')}') && !!document.querySelector('#check .asks')`, `${lang}: the arrow keys go round the three ways`);
  await tab.key('Tab', 9);
  const first = await tab.evaluate(`(() => { const e = document.activeElement, tile = e.closest('.ask'); if (!tile) return { at: e.outerHTML.slice(0, 90) }; const seen = [e, tile].map((x) => getComputedStyle(x)); const r = e.getBoundingClientRect(), t = tile.getBoundingClientRect(); return { ask: tile.dataset.ask, ring: seen.some((s) => s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2), whole: Math.abs(r.width - t.width) <= 2 && Math.abs(r.height - t.height) <= 2 }; })()`);
  check(first.ask === ASKS[0].id && first.ring && first.whole, `${lang}: Tab reaches the first choice, with the focus ring around the whole tile`, J(first));
  for (let i = 0; i < 8; i++) await tab.key('Tab', 9);
  await tab.key(' ', 32);
  const byKey = await tab.evaluate(`document.activeElement.closest('.ask')?.dataset.ask + ':' + document.activeElement.checked`);
  check(byKey === 'qr:true', `${lang}: Space chooses the one with the focus`, byKey);
  await tab.click('#check .did-btn');
  const account = await asked(tab);
  check(saysWhat(account, ['qr'], true, lang) && account.href === '/check#part2' && account.note !== '', `${lang}: with no file in it, the link goes to /check's questions, with how to answer the first`, account.note);

  check(Object.values(tab.log.api).flat().length === 0, `${lang}: nothing chosen is ever sent`);
  check((await tab.evaluate(`Object.keys(localStorage).join() + sessionStorage.length + document.cookie`)) === 'baitline-lang0', `${lang}: nothing chosen is stored`);
  await finish(tab, `${lang} asks`);
}

const PHONE = { width: 390, height: 844, mobile: true };
const pageWidth = 'document.scrollingElement.scrollWidth';

async function asksPhone(cdp, url, lang) {
  const tr = (v, site) => (typeof v[lang] === 'function' ? v[lang](site) : v[lang]);
  const tab = await start(cdp, url, lang, PHONE);
  if (!tab) return;
  await tab.click(mode('asks'));
  await tab.waitFor(`!!document.querySelector('#check .asks')`, `${lang} phone: the choices after a tap`);
  const size = await tab.evaluate(`(() => { const t = [...document.querySelectorAll('#check .asks .ask')].map((e) => e.getBoundingClientRect()); return { low: Math.min(...t.map((r) => r.height)), narrow: Math.min(...t.map((r) => r.width)), gap: t[1].top - t[0].bottom, page: ${pageWidth}, cut: [...document.querySelectorAll('#check .ask span')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').length }; })()`);
  check(size.low >= 50 && size.narrow >= 300 && size.gap >= 6, `${lang} phone: choices as wide as the screen and at least ${Math.round(size.low)}px tall, ${Math.round(size.gap)}px apart`);
  check(size.page <= 390 && size.cut === 0, `${lang} phone: nothing wider than the screen, no words cut`, `${size.page}px`);
  await tab.shot('#check .ask-side', `asks-${lang}-phone-idle.png`);

  // Two taps on two things far from the answer: the bar says it at the bottom of the screen, and leads to it.
  await choose(tab, ['link', 'antivirus']);
  await sleep(500);
  const bar = await tab.evaluate(`(() => { const b = document.querySelector('#check .see'), r = b.getBoundingClientRect(), on = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { text: b.innerText.replace(/\\s+/g, ' ').trim(), bottom: Math.round(innerHeight - r.bottom), height: Math.round(r.height), top: !!on && b.contains(on) }; })()`);
  check(bar.text.startsWith(tr(combine(['link', 'antivirus']).title)) && bar.bottom >= 0 && bar.bottom <= 40 && bar.height >= 48 && bar.top, `${lang} phone: the answer in a bar at the bottom of the screen`, `"${bar.text}", ${bar.bottom}px from the bottom, ${bar.height}px tall`);
  await tab.shot(null, `asks-${lang}-phone-bar.png`);
  await tab.click('#check .see');
  await sleep(1300);
  const seen = await tab.evaluate(`(() => { const a = document.querySelector('#check .answer'); return { top: Math.round(a.getBoundingClientRect().top), focus: document.activeElement === a }; })()`);
  check(seen.focus && seen.top >= 0 && seen.top < 400, `${lang} phone: "${tr(W.see)}" brings the answer into view and gives it the focus`, `at ${seen.top}px`);
  await tab.click('#check .did-btn');
  const go = await tab.evaluate(`(() => { const r = document.querySelector('#check .did-what a').getBoundingClientRect(); return { h: Math.round(r.height), w: Math.round(r.width) }; })()`);
  check(go.h >= 48 && go.w >= 180, `${lang} phone: the button to /check is thumb-sized`, `${go.w} × ${go.h}px`);
  check(saysWhat(await asked(tab), ['link', 'antivirus'], true, lang), `${lang} phone: ...and says what to do now`);
  await tab.shot('#check .light-side', `asks-${lang}-phone-answer.png`);

  // A TikTok link on the phone: the message, the choices and the answer, one under the other.
  await tab.click(mode('link'));
  await tab.paste(LINK, 'https://vm.tiktok.com/ZMadeUp1/');
  await tab.waitFor(`${text('#check .cannot .message')} === ${J(tr(P.errors.closed.body, 'TikTok'))} && !!document.querySelector('#check .asks')`, `${lang} phone: a pasted TikTok link opens the choices`);
  await choose(tab, ['survey']);
  check(saysWhat(await asked(tab), ['survey'], false, lang), `${lang} phone: ...and answers under them`);
  check((await tab.evaluate(pageWidth)) <= 390, `${lang} phone: still nothing wider than the screen`);
  await tab.shot('#check .bench-check', `asks-${lang}-phone-tiktok.png`);
  check(Object.values(tab.log.api).flat().length === 0, `${lang} phone: nothing was sent`);
  await finish(tab, `${lang} phone asks`);
}

async function phone(cdp, url, lang) {
  const tr = (v) => v[lang];
  const tab = await start(cdp, url, lang, PHONE);
  if (!tab) return;
  await tab.click(mode('link'));
  await tab.waitFor(`!!document.querySelector('${LINK}')`, `${lang} phone: the link box after a tap`);
  const sizes = await tab.evaluate(`(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    return { modes: Math.min(...[...document.querySelectorAll('#check [role=tab]')].map((b) => b.getBoundingClientRect().height)), input: r('${LINK}').height, go: r('#check .check-go').height, goWidth: Math.round(r('#check .check-go').width), inputWidth: Math.round(r('${LINK}').width), page: ${pageWidth} };
  })()`);
  check(sizes.modes >= 44 && sizes.input >= 48 && sizes.go >= 48, `${lang} phone: thumb-sized targets (ways ${sizes.modes}px, box ${sizes.input}px, button ${sizes.go}px tall)`);
  check(sizes.goWidth === sizes.inputWidth, `${lang} phone: the button as wide as the box`, `${sizes.goWidth} / ${sizes.inputWidth}px`);
  check(sizes.page <= 390, `${lang} phone: nothing wider than the screen`, `${sizes.page}px`);
  await tab.shot('#check .bench-check', `video-${lang}-phone-idle.png`);
  await tab.paste(LINK, 'https://youtube.com/shorts/bltLureVid1?si=MadeUpShareCode');
  await tab.waitFor(`${TITLE} === ${J(tr(K.lure))}`, `${lang} phone: a pasted link checked at once`);
  await sleep(1000);
  const seen = await tab.evaluate(`({ top: Math.round(document.querySelector('#check .answer h3').getBoundingClientRect().top), focus: document.activeElement?.tagName })`);
  check(seen.top >= 0 && seen.top < 844 - 120, `${lang} phone: the answer is brought into view`, `at ${seen.top}px`);
  check(seen.focus !== 'INPUT', `${lang} phone: the keyboard closes (the box lets go of the focus)`, seen.focus);
  check((await tab.evaluate(pageWidth)) <= 390, `${lang} phone: still nothing wider than the screen`);
  await tab.shot('#check .light-side', `video-${lang}-phone-lure.png`);
  await finish(tab, `${lang} phone`);
}

/** The place each part of the page takes, once drawn, against what is reserved for it before (.later in base.css). */
async function measure(cdp, url, lang, width) {
  const tab = await open(cdp, url, { width, height: 900, mobile: width < 600 });
  await tab.go(`${url}/?lang=${lang}`);
  await tab.waitFor(`document.querySelectorAll('.later').length === 0 && !!document.querySelector('footer')`, `${lang} ${width}px: every part`);
  await sleep(500);
  const parts = await tab.evaluate(`${J(PARTS)}.map((id) => {
    const p = document.getElementById(id), ph = document.createElement('div');
    ph.className = 'later later-' + id;
    p.after(ph);
    const reserved = ph.offsetHeight;
    ph.remove();
    return { id, taken: p.offsetHeight, reserved };
  })`);
  await tab.close();
  const off = parts.filter((p) => Math.abs(p.reserved - p.taken) > Math.max(130, p.taken * 0.06));
  const sum = parts.reduce((n, p) => n + p.reserved - p.taken, 0);
  check(off.length === 0, `${lang} ${width}px: each part takes the place reserved for it`, off.length ? off.map((p) => `${p.id}: ${p.taken}px taken, ${p.reserved}px reserved`).join(' · ') : `${sum > 0 ? '+' : ''}${sum}px in all`);
}

const preview = await startVideoPreview({ port: 0, dist: DIST });
const off = await startVideoPreview({ port: 0, dist: DIST, enabled: false });
try {
  console.log(`site with /api/video, /api/post (stand-in YouTube, X and Bluesky) and /api/explain on ${preview.url}; pictures in ${OUT}`);
  for (const lang of LANGS) {
    const cdp = await launch(lang);
    try {
      await texts(cdp, preview.url, lang);
      await desktop(cdp, preview.url, lang);
      await phone(cdp, preview.url, lang);
      await posts(cdp, preview.url, lang);
      await asksDesktop(cdp, preview.url, lang);
      await asksPhone(cdp, preview.url, lang);
      // The kill switch off: the page says so.
      const tab = await start(cdp, off.url, lang);
      if (tab) {
        await tab.click(mode('link'));
        await tab.paste(LINK, 'https://youtu.be/bltLureVid1');
        await tab.waitFor(`${TITLE} === ${J(L.errors.disabled.title[lang])}`, `${lang}: "${L.errors.disabled.title[lang]}" with the kill switch off`);
        check(tab.log.api.video.length === 1, `${lang}: ...after one request, answered "disabled"`);
        await tab.type(LINK, `https://x.com/a/status/${POSTS.x.fair.id}`);
        await tab.key('Enter', 13);
        await tab.waitFor(`${text('#check .cannot h3')} === ${J(P.errors.disabled.title[lang])} && !!document.querySelector('#check .asks')`, `${lang}: "${P.errors.disabled.title[lang]}" for a post, with the choices right there`);
        await finish(tab, `${lang} switched off`);
      }
      for (const width of [390, 768, 1024, 1440]) await measure(cdp, preview.url, lang, width);
    } finally {
      await cdp.close();
    }
  }
} finally {
  await preview.close();
  await off.close();
}
done(shots);
