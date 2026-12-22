// Toolbar popup: what Baitline sees in the current tab, and the choice of language ("English / Español", English by
// default). It asks the tab's content script (no permission needed for that), so it works without reading the tab's
// address, and it makes no network requests. The choice is saved with chrome.storage.local, and every part of Baitline
// follows it at once: this popup, the page's warning and notes, and the toolbar tooltip.

import { downloadsGeneratedAt, generatedAt } from '../dist/census.json';
import { censusDate } from './census.ts';
import { LANGUAGE_NAMES, LANGUAGES, language, loadLanguage, onLanguageChange, saveLanguage, t } from './i18n.ts';
import { popupModel, type Line, type PopupModel, type TabState } from './logic.ts';
import { hookIcon } from './mark.ts';

declare const chrome: any;

const REPO = 'https://github.com/Ruby570bocadito/baitline';
const SVG = 'http://www.w3.org/2000/svg';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const say = (l: Line) => t(l.key, l.subs);

/** The language for dates: the browser's ("en-GB", "es-ES") when Baitline's texts are in it, else that of the texts. */
function uiLanguage(): string {
  const lang = t('lang');
  try {
    const ui = String(chrome.i18n.getUILanguage() ?? '');
    return ui.toLowerCase().split('-')[0] === lang ? ui : lang;
  } catch {
    return lang;
  }
}

/** A small line icon for each tone: warning triangle, exclamation in a circle, "i" in a circle (never a check mark:
 *  a video without warning signs is not known to be safe), or the hook. */
function toneIcon(tone: PopupModel['tone']): Element {
  const box = el('span', 'state-icon');
  box.setAttribute('aria-hidden', 'true');
  if (tone === 'idle') {
    box.append(hookIcon());
    return box;
  }
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('focusable', 'false');
  const shapes: Record<string, string> = {
    lure: 'M12 3 2.5 20h19L12 3Z M12 10v4.5 M12 17.2v.3',
    clean: 'M12 11v6 M12 7.7v.3 M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
    caution: 'M12 7v6 M12 16.7v.3 M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
  };
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', shapes[tone]);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2.2');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  box.append(svg);
  return box;
}

async function activeTabId(): Promise<number | null> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return typeof tab?.id === 'number' ? tab.id : null;
  } catch {
    return null;
  }
}

async function ask(tabId: number | null, type: string): Promise<TabState | null> {
  if (tabId === null) return null;
  try {
    return (await chrome.tabs.sendMessage(tabId, { type })) ?? null;
  } catch {
    return null; // no Baitline content script in this tab: another site, or a YouTube tab opened before install
  }
}

/** The header: the mark, the name, and the choice of language. Built once, outside the part that is redrawn (and read
 *  out), so the focus stays on the language just chosen. Each name is written in its own language, with its lang. */
function header(): HTMLElement {
  const top = el('header', 'top');
  const brand = el('span', 'brand-mark');
  brand.append(hookIcon());
  const choice = el('div', 'lang');
  choice.setAttribute('role', 'group');
  for (const lang of LANGUAGES) {
    const b = el('button', '', LANGUAGE_NAMES[lang]);
    b.type = 'button';
    b.lang = lang;
    b.dataset.lang = lang;
    b.addEventListener('click', () => {
      if (lang !== language()) void saveLanguage(lang);
    });
    choice.append(b);
  }
  top.append(brand, el('span', 'word', 'Baitline'), choice);
  return top;
}

/** The parts of the header that depend on the language: the group's name and which language is pressed. */
function wordHeader(top: HTMLElement) {
  const choice = top.querySelector('.lang');
  choice?.setAttribute('aria-label', t('popupLanguage'));
  for (const b of top.querySelectorAll<HTMLButtonElement>('.lang button')) b.setAttribute('aria-pressed', String(b.dataset.lang === language()));
}

let shown = '';

function render(root: HTMLElement, tabId: number | null, state: TabState | null) {
  const m = popupModel(state);
  const key = JSON.stringify([tabId, m, language()]);
  if (key === shown) return; // nothing changed: do not redraw (or re-announce) the same thing
  shown = key;

  const section = el('section', `state tone-${m.tone}`);
  section.setAttribute('aria-labelledby', 'state-title');
  const title = el('h1', 'state-title', say(m.title));
  title.id = 'state-title';
  section.append(toneIcon(m.tone), title);
  if (m.body) section.append(el('p', 'state-body', say(m.body)));
  if (m.items.length > 0) {
    const list = el('ul', 'state-items');
    for (const key of m.items) list.append(el('li', '', t(key)));
    section.append(list);
  }
  if (m.showAgain && tabId !== null) {
    const again = el('button', 'button', t('popupShowAgain'));
    again.type = 'button';
    again.addEventListener('click', async () => {
      await ask(tabId, 'baitline:show-warning');
      window.close();
    });
    section.append(again);
  }

  const foot = el('footer', 'foot');
  foot.append(el('p', 'privacy', t('popupPrivacy')));
  // The census list joins the last runs of its two families of searches, each with its own date.
  const date = censusDate(generatedAt, uiLanguage());
  const other = censusDate(downloadsGeneratedAt, uiLanguage());
  if (date && other) foot.append(el('p', 'census', t('popupCensusBoth', [date, other])));
  else if (date) foot.append(el('p', 'census', t('popupCensus', [date])));
  const row = el('p', 'foot-row');
  const source = el('a', 'source', t('popupSource'));
  source.href = REPO;
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  let version = '';
  try {
    version = `v${chrome.runtime.getManifest().version}`;
  } catch {
    /* outside the extension */
  }
  row.append(source, el('span', 'version', version));
  foot.append(row);

  root.replaceChildren(section, foot);
}

async function main() {
  const root = document.getElementById('app');
  if (!root) return;
  // The saved language (a few milliseconds) and the tab's state come first, so the popup never opens in the wrong
  // language or with a state it does not have yet.
  const [, tabId] = await Promise.all([loadLanguage(), activeTabId()]);
  let state = await ask(tabId, 'baitline:get-state');
  const top = header();
  const draw = () => {
    document.documentElement.lang = t('lang');
    wordHeader(top);
    render(root, tabId, state);
  };
  root.before(top);
  draw();
  onLanguageChange(draw);
  // Right after a page loads the content script may still be waiting for the video data: look again briefly.
  for (let i = 0; i < 8 && state?.kind === 'checking'; i++) {
    await new Promise((r) => setTimeout(r, 400));
    state = await ask(tabId, 'baitline:get-state');
    draw();
  }
}

main();
