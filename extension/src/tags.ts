// Small Baitline tags on YouTube's lists, before anything is opened: on the search results, the home feed and "up next",
// a video that is on the census list gets "Baitline: lure in the census" on its thumbnail. The list is Baitline's own
// verdict on each video's full description, made by the census (the same hashed keys content.ts looks the open video
// up in), so nothing new is guessed from a title.
//
// Light on purpose: it runs on the content script's one MutationObserver (content.ts calls schedule()), hashes each
// video id once, touches nothing at all on a page without a listed video, and draws each tag absolutely positioned on
// the thumbnail's own box, so nothing moves. It holds no click: the tag lets every click through to YouTube's link.
// Every lookup is optional: if YouTube changes its lists, Baitline simply shows no tags.

import { censusKey } from './census.ts';
import { hookIcon } from './mark.ts';
import { listVideoId } from './youtube.ts';

/** The lists that get tags: search results, the home feed, and "up next" next to a video (Dec 2026). */
export const LIST_ZONES = ['ytd-search', 'ytd-browse[page-subtype="home"]', 'ytd-watch-next-secondary-results-renderer'];
/** A thumbnail: a link to a watch page that holds the video's picture. */
const LINKS = LIST_ZONES.map((zone) => `${zone} a[href*="/watch?v="]`).join(', ');
const PICTURE = 'img, yt-image, yt-thumbnail-view-model, .yt-core-image';
/** How often the lists are looked at again, at most, while YouTube changes the page. */
const EVERY_MS = 400;
/** More ids than this in memory (hours of scrolling): forget them and start again. */
const MAX_KNOWN = 5000;

export interface Tagger {
  /** Looks at the lists again soon (throttled); content.ts calls it on every change of the page. */
  schedule(): void;
  /** Puts every tag in the language chosen now. */
  relabel(): void;
  /** Takes every tag away and stops. */
  stop(): void;
}

export interface TaggerOptions {
  /** Census keys of the listed videos (census.ts). */
  listed: ReadonlySet<string>;
  /** A message in the language chosen now. */
  t: (key: string) => string;
  /** Whether tags may be drawn yet: not before the language chosen in the popup is known. */
  ready: () => boolean;
}

export function createTagger({ listed, t, ready }: TaggerOptions): Tagger {
  /** Video id → whether it is on the census list. Each id is hashed once. */
  const known = new Map<string, boolean>();
  const hashing = new Set<string>();
  /** The tag drawn for a thumbnail link, and the link and video of each tag. */
  const tagOf = new WeakMap<Element, HTMLElement>();
  const linkOf = new WeakMap<HTMLElement, { link: HTMLAnchorElement; id: string }>();
  const tags = new Set<HTMLElement>();
  let timer = 0;
  let stopped = false;
  /** The window was resized: thumbnails may have another width, so the tags are fitted again. */
  let refit = false;

  function lookUp(id: string) {
    if (hashing.has(id)) return;
    if (known.size >= MAX_KNOWN) known.clear();
    hashing.add(id);
    censusKey(id).then(
      (key) => {
        hashing.delete(id);
        const on = listed.has(key);
        known.set(id, on);
        if (on) schedule();
      },
      () => {
        hashing.delete(id); // no SubtleCrypto here: no tags
        known.set(id, false);
      },
    );
  }

  /** The box the tag goes in: the thumbnail's own positioned box, whose top left corner is the picture's. */
  function boxFor(link: HTMLAnchorElement): HTMLElement | null {
    const picture = link.getBoundingClientRect();
    if (picture.width < 60 || picture.height < 34) return null; // not drawn yet, or too small to carry a tag
    let e = link.parentElement;
    for (let i = 0; e && i < 4; e = e.parentElement, i++) {
      if (getComputedStyle(e).position === 'static') continue;
      const box = e.getBoundingClientRect();
      return Math.abs(box.left - picture.left) <= 2 && Math.abs(box.top - picture.top) <= 2 ? e : null;
    }
    return null;
  }

  /** Never wider than the picture: the full words when they fit, else the short ones (the hook still says Baitline). */
  function fit(tag: HTMLElement, link: HTMLAnchorElement) {
    const width = Math.floor(link.getBoundingClientRect().width);
    const key = `${width} ${t('lang')}`;
    if (tag.dataset.fit === key) return;
    tag.dataset.fit = key;
    tag.style.maxWidth = `${Math.max(width - 12, 0)}px`;
    const text = tag.querySelector<HTMLElement>('.baitline-tag-text');
    if (!text) return;
    text.textContent = t('tagText');
    if (text.scrollWidth > text.clientWidth) text.textContent = t('tagTextShort');
  }

  function word(tag: HTMLElement) {
    tag.lang = t('lang');
    tag.setAttribute('aria-label', t('tagLabel'));
    const of = linkOf.get(tag);
    if (of) fit(tag, of.link);
  }

  function draw(link: HTMLAnchorElement, id: string) {
    const box = boxFor(link);
    if (!box) return;
    const tag = document.createElement('span');
    tag.className = 'baitline-tag';
    tag.setAttribute('role', 'img'); // one picture-like label: its name is the sentence of aria-label
    tag.dataset.video = id;
    const mark = document.createElement('span');
    mark.className = 'baitline-tag-mark';
    mark.append(hookIcon());
    const text = document.createElement('span');
    text.className = 'baitline-tag-text';
    tag.append(mark, text);
    tagOf.set(link, tag);
    linkOf.set(tag, { link, id });
    tags.add(tag);
    if (link.parentElement === box) link.after(tag); // read right after the picture, before the title
    else box.append(tag);
    word(tag); // once in the page, so it can be measured against the picture
  }

  function remove(tag: HTMLElement) {
    tags.delete(tag);
    tag.remove();
  }

  function look() {
    timer = 0;
    if (stopped || !ready()) return;
    // Tags whose thumbnail is gone, left the lists, or shows another video now (YouTube re-uses its list items).
    for (const tag of tags) {
      const of = linkOf.get(tag);
      if (!tag.isConnected || !of || !of.link.isConnected || listVideoId(of.link.getAttribute('href')) !== of.id || !of.link.matches(LINKS)) remove(tag);
      else if (refit) fit(tag, of.link);
    }
    refit = false;
    let links: NodeListOf<HTMLAnchorElement>;
    try {
      links = document.querySelectorAll<HTMLAnchorElement>(LINKS);
    } catch {
      return;
    }
    for (const link of links) {
      const id = listVideoId(link.getAttribute('href'));
      if (!id) continue;
      const on = known.get(id);
      if (on === undefined) {
        lookUp(id);
        continue;
      }
      if (!on) continue;
      const tag = tagOf.get(link);
      if (tag && tags.has(tag)) continue;
      if (link.querySelector(PICTURE)) draw(link, id); // the title link of the same video gets none
    }
  }

  function schedule() {
    if (stopped || timer) return;
    timer = window.setTimeout(look, EVERY_MS);
  }

  function onResize() {
    if (tags.size === 0) return;
    refit = true;
    schedule();
  }
  window.addEventListener('resize', onResize, { passive: true });

  return {
    schedule,
    relabel() {
      for (const tag of tags) word(tag);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener('resize', onResize);
      for (const tag of [...tags]) remove(tag);
    },
  };
}
