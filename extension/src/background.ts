// Background service worker: shows a "!" badge on the toolbar button in tabs where the video gets the full warning, and
// says in the button's tooltip when a video has one warning sign. It only listens to Baitline's own content script and
// makes no network requests.

import { t } from './i18n.ts';
import { lureTitleKey } from './logic.ts';

declare const chrome: any;

const ignore = () => {};

chrome.runtime.onMessage.addListener((msg: any, sender: any) => {
  if (msg?.type !== 'baitline:state' || sender?.id !== chrome.runtime.id) return;
  const tabId = sender.tab?.id;
  if (typeof tabId !== 'number') return;
  const kind = msg.state?.kind;
  const lure = kind === 'lure';
  chrome.action.setBadgeText({ tabId, text: lure ? '!' : '' }).catch(ignore);
  chrome.action.setTitle({ tabId, title: t(lure ? lureTitleKey(msg.state.signals ?? [], 'action') : kind === 'caution' ? 'actionTitleCaution' : 'actionTitle') }).catch(ignore);
  if (lure) {
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#FF5A1F' }).catch(ignore);
    chrome.action.setBadgeTextColor?.({ tabId, color: '#0F0F0F' })?.catch?.(ignore);
  }
});
