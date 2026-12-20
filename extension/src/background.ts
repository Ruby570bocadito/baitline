// Background service worker: shows a "!" badge on the toolbar button in tabs where the video looks like bait.
// It only listens to Baitline's own content script and makes no network requests.

import { t } from './i18n.ts';

declare const chrome: any;

const ignore = () => {};

chrome.runtime.onMessage.addListener((msg: any, sender: any) => {
  if (msg?.type !== 'baitline:state' || sender?.id !== chrome.runtime.id) return;
  const tabId = sender.tab?.id;
  if (typeof tabId !== 'number') return;
  const lure = msg.state?.kind === 'lure';
  chrome.action.setBadgeText({ tabId, text: lure ? '!' : '' }).catch(ignore);
  chrome.action.setTitle({ tabId, title: lure ? t('actionTitleLure') : t('actionTitle') }).catch(ignore);
  if (lure) {
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#FF5A1F' }).catch(ignore);
    chrome.action.setBadgeTextColor?.({ tabId, color: '#0F0F0F' })?.catch?.(ignore);
  }
});
