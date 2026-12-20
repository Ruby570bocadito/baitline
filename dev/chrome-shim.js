// Dev only, never shipped. A stand-in for the few chrome.* APIs the extension uses, so dev/watch.html and
// dev/popup.html can run the built scripts outside an extension:
//   chrome.i18n     reads extension/_locales/<lang>/messages.json (add ?lang=es to the page address)
//   chrome.runtime  carries messages between the content script, the fake toolbar badge and the popup preview
//   chrome.tabs     (popup only) asks the content script of the page that holds the popup preview, or a mock state
(() => {
  const params = new URLSearchParams(location.search);
  const lang = params.get('lang') || 'en';

  function getJson(path) {
    try {
      const x = new XMLHttpRequest();
      x.open('GET', path, false); // synchronous on purpose: chrome.i18n.getMessage is synchronous too
      x.send();
      return x.status === 200 ? JSON.parse(x.responseText) : {};
    } catch {
      return {};
    }
  }
  const messages = { ...getJson('/extension/_locales/en/messages.json'), ...(lang === 'en' ? {} : getJson(`/extension/_locales/${lang}/messages.json`)) };
  const manifest = getJson('/extension/manifest.json');

  // Same rules as Chrome: $NAME$ is a placeholder whose content is $1…$9, the n-th substitution; $$ is a dollar sign.
  function getMessage(name, subs = []) {
    const m = messages[name];
    if (!m) return '';
    const list = Array.isArray(subs) ? subs.map(String) : [String(subs)];
    return m.message
      .replace(/\$([\w@]+)\$/g, (_, p) => m.placeholders?.[p.toLowerCase()]?.content ?? '')
      .replace(/\$(\d)/g, (_, n) => list[Number(n) - 1] ?? '')
      .replace(/\$\$/g, '$');
  }

  const listeners = [];
  const chrome = (window.chrome = window.chrome || {});
  chrome.i18n = { getMessage, getUILanguage: () => lang };
  chrome.runtime = {
    id: 'baitline-dev',
    getManifest: () => manifest,
    onMessage: { addListener: (fn) => listeners.push(fn) },
    // The content script reports its state for the toolbar badge; the fixture page draws a fake badge from it.
    sendMessage(msg) {
      window.dispatchEvent(new CustomEvent('baitline-dev:background', { detail: JSON.stringify(msg) }));
      return Promise.resolve();
    },
  };

  // The popup preview (an iframe) reaches the content script of this page through here.
  window.__baitlineDev = {
    deliver: (msg) =>
      new Promise((resolve, reject) => {
        if (listeners.length === 0) return reject(new Error('Could not establish connection. Receiving end does not exist.'));
        let answered = false;
        for (const fn of listeners) fn(msg, { id: chrome.runtime.id }, (r) => { answered = true; resolve(r); });
        if (!answered) resolve(undefined);
      }),
  };

  // Canned states for dev/popup.html?mock=<name>, to review every popup screen without a page.
  const MOCKS = {
    lure: { kind: 'lure', videoId: 'mock', signals: ['archive_password', 'file_host', 'undetected_claim'], tracked: true, dismissed: false },
    'lure-hidden': { kind: 'lure', videoId: 'mock', signals: ['disable_antivirus', 'link_in_pinned_comment'], tracked: false, dismissed: true },
    tracked: { kind: 'lure', videoId: 'mock', signals: [], tracked: true, dismissed: false },
    one: { kind: 'clean', videoId: 'mock', signals: ['file_host'] },
    clean: { kind: 'clean', videoId: 'mock', signals: [] },
    checking: { kind: 'checking', videoId: 'mock' },
    'not-video': { kind: 'not-video' },
  };
  const mock = params.get('mock');
  chrome.tabs = {
    query: async () => [{ id: 1 }],
    async sendMessage(_tabId, msg) {
      if (mock) {
        if (MOCKS[mock]) return MOCKS[mock];
        throw new Error('Could not establish connection. Receiving end does not exist.');
      }
      const host = window.parent !== window ? window.parent.__baitlineDev : null;
      if (!host) throw new Error('Could not establish connection. Receiving end does not exist.');
      return host.deliver(msg);
    },
  };
})();
