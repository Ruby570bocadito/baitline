import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { T } from './copy.js';

const Ctx = createContext(null);

/** English unless the address or an earlier visit says Spanish. */
function firstLang() {
  const asked = new URLSearchParams(location.search).get('lang');
  if (asked === 'es' || asked === 'en') return asked;
  try {
    return localStorage.getItem('baitline-lang') === 'es' ? 'es' : 'en';
  } catch {
    return 'en';
  }
}

export function LangProvider({ children }) {
  const [lang, set] = useState(firstLang);
  const setLang = useCallback((l) => {
    set(l);
    try {
      localStorage.setItem('baitline-lang', l);
    } catch {
      /* private window: the choice lasts for this visit */
    }
    const url = new URL(location.href);
    if (l === 'en') url.searchParams.delete('lang');
    else url.searchParams.set('lang', l);
    history.replaceState(null, '', url);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = T.title[lang];
  }, [lang]);
  const value = useMemo(() => {
    const tr = (v) => (v == null ? '' : typeof v === 'object' && ('en' in v || 'es' in v) ? (v[lang] ?? v.en) : v);
    const locale = lang === 'es' ? 'es-ES' : 'en-US';
    const num = (n, o) => new Intl.NumberFormat(locale, o).format(n);
    const day = (iso, o = { day: 'numeric', month: 'long', year: 'numeric' }) => new Date(iso).toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-GB', { ...o, timeZone: 'UTC' });
    return { lang, setLang, tr, num, day };
  }, [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);
