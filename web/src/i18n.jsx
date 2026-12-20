import { createContext, useContext, useEffect, useMemo, useState } from 'react';

// The browser's first language decides on the first visit (Spanish for es-*, English otherwise); ?lang= or the EN | ES
// switch changes it, and the choice is remembered.
const Ctx = createContext(null);

function firstLang() {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'es' || q === 'en') return q;
    const saved = localStorage.getItem('baitline-lang');
    if (saved === 'es' || saved === 'en') return saved;
    return /^es\b/i.test(navigator.languages?.[0] ?? navigator.language ?? '') ? 'es' : 'en';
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
  const value = useMemo(() => {
    const numbers = new Intl.NumberFormat(lang === 'es' ? 'es-ES' : 'en-US'); // one formatter per language, not per number
    return {
      lang,
      setLang,
      // tr({ en, es }) → the string, or the function for this language
      tr: (v) => (v == null ? '' : typeof v === 'string' ? v : (v[lang] ?? v.en)),
      num: (n) => (n == null ? '–' : numbers.format(n)),
    };
  }, [lang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useT = () => useContext(Ctx);
