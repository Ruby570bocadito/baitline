import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { pickLang, rememberLang } from './lang-pick.js';

// The browser's first language decides on the first visit (Spanish for es-*, English otherwise); ?lang= or the EN | ES
// switch changes it, and the choice is remembered (lang-pick.js, shared with /demo and /week).
const Ctx = createContext(null);

export function LangProvider({ children }) {
  const [lang, setLang] = useState(pickLang);
  useEffect(() => {
    document.documentElement.lang = lang;
    rememberLang(lang);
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
