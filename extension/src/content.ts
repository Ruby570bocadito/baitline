// Baitline content script for youtube.com.
// Reads the title and description already on the page, scores them with the same signals as the census, and warns
// before the student clicks a download link. It sends nothing anywhere: no network requests at all.

import { SIGNALS, scoreVideo, type Score } from '../../src/signals.ts';
import trackedLures from '../dist/lures.json';

const TRACKED = new Set<string>(trackedLures as string[]);
const LABEL = new Map(SIGNALS.map((s) => [s.id, s.label]));
const BANNER_ID = 'baitline-banner';

let lastKey = '';
const dismissed = new Set<string>();

function videoId(): string | null {
  return new URL(location.href).searchParams.get('v');
}

function readPage(): { title: string; description: string; anchor: Element } | null {
  const meta = document.querySelector('ytd-watch-metadata');
  const title = meta?.querySelector('h1')?.textContent?.trim();
  const desc = meta?.querySelector('#description-inline-expander, #description');
  if (!meta || !title || !desc) return null;
  return { title, description: desc.textContent ?? '', anchor: desc };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function banner(id: string, s: Score, tracked: boolean): HTMLElement {
  const box = el('section', 'baitline-banner');
  box.id = BANNER_ID;
  box.setAttribute('role', 'alert');

  const head = el('div', 'baitline-head');
  head.append(el('span', 'baitline-mark', '⚠'), el('strong', 'baitline-title', 'Stop. This video looks like bait.'));
  box.append(head);

  box.append(
    el(
      'p',
      'baitline-lead',
      'Free cheats and executors like this one are a common way to spread programs that steal your Discord, Roblox and Steam logins, plus passwords and cards saved in your browser. No password needed: they copy your login cookies.',
    ),
  );

  const list = el('ul', 'baitline-signals');
  for (const sig of s.signals) list.append(el('li', '', LABEL.get(sig) ?? sig));
  if (tracked) list.append(el('li', '', 'Already in the Baitline census of lure videos'));
  box.append(el('p', 'baitline-count', `Baitline found ${s.score} of ${SIGNALS.length} warning signs:`), list);

  const actions = el('div', 'baitline-actions');
  const hide = el('button', 'baitline-dismiss', 'I understand, hide this');
  hide.type = 'button';
  hide.addEventListener('click', () => {
    dismissed.add(id);
    box.remove();
  });
  actions.append(hide, el('span', 'baitline-privacy', 'Checked on your device. Nothing was sent.'));
  box.append(actions);
  return box;
}

/** First click on a download link in a lure description is held back once, with the reason on screen. */
function guardLinks(container: Element, id: string) {
  if ((container as HTMLElement).dataset.baitlineGuard === id) return;
  (container as HTMLElement).dataset.baitlineGuard = id;
  const warned = new WeakSet<Element>();
  container.addEventListener(
    'click',
    (ev) => {
      const a = (ev.target as Element).closest('a');
      if (!a || dismissed.has(id) || warned.has(a)) return;
      const href = a.getAttribute('href') ?? '';
      if (!/^https?:|redirect/.test(href)) return; // timestamps and hashtags are fine
      ev.preventDefault();
      ev.stopPropagation();
      warned.add(a);
      a.classList.add('baitline-held');
      const b = document.getElementById(BANNER_ID);
      b?.classList.remove('baitline-pulse');
      void b?.offsetWidth;
      b?.classList.add('baitline-pulse');
      b?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    },
    true,
  );
}

function check() {
  const id = videoId();
  const page = id ? readPage() : null;
  if (!id || !page) return;
  const key = `${id}|${page.title}|${page.description.length}`;
  if (key === lastKey) return;
  lastKey = key;

  document.getElementById(BANNER_ID)?.remove();
  if (dismissed.has(id)) return;
  const s = scoreVideo(page.title, page.description);
  const tracked = TRACKED.has(id);
  if (s.verdict !== 'lure' && !tracked) return;
  page.anchor.parentElement?.insertBefore(banner(id, s, tracked), page.anchor);
  guardLinks(page.anchor, id);
}

// YouTube is a single-page app: re-check after navigation and when the description finishes loading.
let timer: number | undefined;
const schedule = () => {
  clearTimeout(timer);
  timer = window.setTimeout(check, 400);
};
document.addEventListener('yt-navigate-finish', schedule);
new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
schedule();
