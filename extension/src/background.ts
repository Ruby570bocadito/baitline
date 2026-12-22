// Background service worker: shows a "!" badge on the toolbar button in tabs where the video gets the full warning, and
// says in the button's tooltip what Baitline sees in that tab, in the language chosen in the popup (English by
// default). It only listens to Baitline's own content script and to that choice, and makes no network requests.

import { isLanguage, language, loadLanguage, onLanguageChange, t, translate, type Lang } from './i18n.ts';
import { lureTitleKey } from './logic.ts';

declare const chrome: any;

const ignore = () => {};

/** The tooltip of every tab Baitline has said nothing about. The manifest's is always English; this one follows the
 *  choice. */
function setDefaultTitle() {
  chrome.action.setTitle({ title: t('actionTitle') }).catch(ignore);
}

/** The tooltip of a tab in that state (a TabState from the content script), in `lang`. */
function titleFor(state: any, lang: Lang): string {
  if (state?.kind === 'lure') return translate(lang, lureTitleKey(state.signals ?? [], 'action'));
  if (state?.kind === 'caution') return translate(lang, 'actionTitleCaution');
  return translate(lang, 'actionTitle');
}

// Each tab's content script tells its state, and tells it again in the new language when the choice changes, so the
// tooltip of a tab is always in the language its page shows.
chrome.runtime.onMessage.addListener((msg: any, sender: any) => {
  if (msg?.type !== 'baitline:state' || sender?.id !== chrome.runtime.id) return;
  const tabId = sender.tab?.id;
  if (typeof tabId !== 'number') return;
  const state = msg.state;
  const lure = state?.kind === 'lure';
  chrome.action.setBadgeText({ tabId, text: lure ? '!' : '' }).catch(ignore);
  chrome.action.setTitle({ tabId, title: titleFor(state, isLanguage(msg.lang) ? msg.lang : language()) }).catch(ignore);
  if (lure) {
    // Coral, the colour of the trap, like the edge of the warning (7.4:1 with its dark "!").
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#FF7A6B' }).catch(ignore);
    chrome.action.setBadgeTextColor?.({ tabId, color: '#06141B' })?.catch?.(ignore);
  }
});

// The default tooltip: in the saved language once it is read, and again at each change.
loadLanguage().then(setDefaultTitle);
onLanguageChange(setDefaultTitle);
// The worker does not run until something happens: when Chrome starts, set the default tooltip in the chosen language.
chrome.runtime.onStartup.addListener(() => {
  loadLanguage().then(setDefaultTitle);
});
