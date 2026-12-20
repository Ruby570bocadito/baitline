// The language of every page of the site (the home page through i18n.jsx, /demo and /week through their own small
// scripts): ?lang=es or ?lang=en, else the one chosen before with the EN | ES switch, else the browser's first language
// (Spanish for es-*, English otherwise). No imports, so the pages that are not React can bundle it on its own.
const KEY = 'baitline-lang';

export function pickLang() {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'es' || q === 'en') return q;
    const saved = localStorage.getItem(KEY);
    if (saved === 'es' || saved === 'en') return saved;
    return /^es\b/i.test(navigator.languages?.[0] ?? navigator.language ?? '') ? 'es' : 'en';
  } catch {
    return 'en';
  }
}

/** Remembers the choice for the next visit to any page of the site. */
export function rememberLang(lang) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* no storage */
  }
}
