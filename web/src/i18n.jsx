import { createContext, useContext, useEffect, useMemo, useState } from 'react';

// English by default (the jury reads English); ?lang=es or the EN | ES switch changes it, and it is remembered.
const Ctx = createContext(null);

function firstLang() {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'es' || q === 'en') return q;
    return localStorage.getItem('baitline-lang') ?? 'en';
  } catch {
    return 'en';
  }
}

export function LangProvider({ children }) {
  const [lang, setLang] = useState(firstLang);
  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem('baitline-lang', lang);
    } catch {
      /* no storage */
    }
  }, [lang]);
  const value = useMemo(
    () => ({
      lang,
      setLang,
      // tr({ en, es }) → the string, or the function for this language
      tr: (v) => (v == null ? '' : typeof v === 'string' ? v : (v[lang] ?? v.en)),
      num: (n) => (n == null ? '–' : new Intl.NumberFormat(lang === 'es' ? 'es-ES' : 'en-US').format(n)),
    }),
    [lang],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useT = () => useContext(Ctx);
