// Dev only, never shipped. A stand-in for the few chrome.* APIs the extension uses, so dev/watch.html and
// dev/popup.html can run the built scripts outside an extension:
//   chrome.storage  the language chosen in the popup (the key "lang"), with onChanged, kept in this browser's
//                   localStorage so the fixture page and its popup preview share it: choosing "Español" in the popup
//                   preview turns the page's warning to Spanish at once, as in Chrome. ?lang=es in the address starts
//                   with that choice; with ?mock= (dev/popups.html) it is that page's own and is never shared.
//   chrome.i18n     as Chrome answers Baitline: getMessage from extension/_locales/en (its only locale), and
//                   getUILanguage the browser's language (?ui=es-ES to pretend another one)
//   chrome.runtime  carries messages between the content script, the fake toolbar badge and the popup preview
//   chrome.tabs     (popup only) asks the content script of the page that holds the popup preview, or a mock state
// window.__baitlineDev.message(lang, key, subs) fills a message of either language the way the extension does, so the
// fixture's fake toolbar button can show the tooltip the background worker would set.
(() => {
  const params = new URLSearchParams(location.search);
  const isLang = (v) => v === 'en' || v === 'es';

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
  const FILES = { en: getJson('/extension/_locales/en/messages.json'), es: getJson('/extension/i18n/es.json') };
  const manifest = getJson('/extension/manifest.json');

  // Chrome's rules (extension/src/messages.ts): $name$ is the content of placeholder "name", any case; then $1…$9 are
  // the substitutions, $$ is a dollar sign and any other "$x" is dropped.
  function fill(m, subs = []) {
    if (!m) return '';
    const list = Array.isArray(subs) ? subs.map(String) : [String(subs)];
    const values = Object.fromEntries(Object.entries(m.placeholders ?? {}).map(([k, p]) => [k.toLowerCase(), p.content]));
    let text = m.message;
    for (let at = 0; ; ) {
      at = text.indexOf('$', at);
      if (at < 0 || ++at >= text.length) break;
      const end = text.indexOf('$', at);
      if (end < 0) break;
      const name = text.slice(at, end);
      if (!/^[\w@]+$/.test(name)) continue;
      const value = values[name.toLowerCase()] ?? '';
      text = text.slice(0, at - 1) + value + text.slice(end + 1);
      at += value.length - 1;
    }
    let out = '';
    for (let i = 0; i < text.length; i++) {
      if (text[i] !== '$') out += text[i];
      else if (i + 1 < text.length) {
        i++;
        if (text[i] === '$') {
          while (i < text.length && text[i] === '$') (out += '$'), i++;
          i--;
        } else if (text[i] >= '1' && text[i] <= '9') out += list[Number(text[i]) - 1] ?? '';
      }
    }
    return out;
  }
  const message = (lang, key, subs) => fill(FILES[isLang(lang) ? lang : 'en'][key] ?? FILES.en[key], subs);

  // --- chrome.storage: the language ------------------------------------------------------------------------------------
  const SHARED = 'baitline-dev:storage';
  const own = !!params.get('mock');
  const readShared = () => {
    try {
      return JSON.parse(localStorage.getItem(SHARED) || '{}') || {};
    } catch {
      return {};
    }
  };
  let store = own ? {} : readShared();
  const asked = params.get('lang');
  if (isLang(asked)) {
    store = { ...store, lang: asked };
    if (!own) localStorage.setItem(SHARED, JSON.stringify(store));
  }
  const onChanged = [];
  const tell = (changes) => {
    if (Object.keys(changes).length) for (const fn of onChanged) fn(changes, 'local');
  };
  const pick = (keys) => {
    if (keys == null) return { ...store };
    const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
    return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, store[k]]));
  };
  // Another page of the fixture (the popup preview, or the page around it) saved a choice.
  window.addEventListener('storage', (ev) => {
    if (own || ev.key !== SHARED) return;
    const next = readShared();
    const changes = {};
    for (const k of new Set([...Object.keys(store), ...Object.keys(next)])) {
      if (store[k] !== next[k]) changes[k] = { oldValue: store[k], newValue: next[k] };
    }
    store = next;
    tell(changes);
  });

  const listeners = [];
  const chrome = (window.chrome = window.chrome || {});
  chrome.storage = {
    local: {
      get: async (keys) => pick(keys),
      async set(items) {
        const changes = {};
        for (const [k, v] of Object.entries(items)) {
          if (store[k] !== v) changes[k] = { oldValue: store[k], newValue: v };
          store[k] = v;
        }
        if (!own) localStorage.setItem(SHARED, JSON.stringify(store));
        tell(changes);
      },
    },
    onChanged: { addListener: (fn) => onChanged.push(fn), removeListener: (fn) => onChanged.splice(onChanged.indexOf(fn) >>> 0, 1) },
  };
  chrome.i18n = { getMessage: (key, subs) => message('en', key, subs), getUILanguage: () => params.get('ui') || navigator.language || 'en' };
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
    message,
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
