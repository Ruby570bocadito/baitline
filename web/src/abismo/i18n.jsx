import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { pickLang, rememberLang } from '../lang-pick.js';
import { T } from './copy.js';

export const LangCtx = createContext(null);

/** What useLang() gives in one language. Also used at build time, for the words of the first screen in the HTML. */
export function langValue(lang, setLang) {
  const locale = lang === 'es' ? 'es-ES' : 'en-US';
  const days = lang === 'es' ? 'es-ES' : 'en-GB';
  return {
    lang,
    setLang,
    /** The text of this language, from { en, es }; anything else as it is. */
    tr: (v) => (v == null ? '' : typeof v === 'object' && ('en' in v || 'es' in v) ? (v[lang] ?? v.en) : v),
    num: (n, o) => new Intl.NumberFormat(locale, o).format(n),
    day: (iso, o = { day: 'numeric', month: 'long', year: 'numeric' }) => new Date(iso).toLocaleDateString(days, { ...o, timeZone: 'UTC' }),
  };
}

/** The language of every page of the site (../lang-pick.js): the address, the choice made before, or the browser's. */
export function LangProvider({ children }) {
  const [lang, set] = useState(pickLang);
  const setLang = useCallback((l) => {
    set(l);
    try {
      const url = new URL(location.href);
      url.searchParams.set('lang', l);
      history.replaceState(history.state, '', url);
    } catch {
      /* a page opened from a file: the address stays */
    }
  }, []);
  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dataset.lang = lang;
    document.title = T.title[lang];
    document.querySelector('meta[name="description"]')?.setAttribute('content', T.description[lang]);
    rememberLang(lang);
  }, [lang]);
  const value = useMemo(() => langValue(lang, setLang), [lang, setLang]);
  return <LangCtx.Provider value={value}>{children}</LangCtx.Provider>;
}

export const useLang = () => useContext(LangCtx);
