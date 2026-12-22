import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { T } from './copy.js';
import { LangProvider, useLang } from './i18n.jsx';
import { useRises } from './lib/motion.js';
import { Census } from './sections/Census.jsx';
import { Close } from './sections/Close.jsx';
import { Downloaded } from './sections/Downloaded.jsx';
import { Extension } from './sections/Extension.jsx';
import { ForClass } from './sections/ForClass.jsx';
import { Header } from './sections/Header.jsx';
import { Hero } from './sections/Hero.jsx';
import { HookSection } from './sections/Hook.jsx';
import { Swimmer } from './sections/Swimmer.jsx';
import { Words } from './sections/Words.jsx';

// The checker carries Baitline's signals: it is fetched after the first screen, at the first idle moment or when the
// reader is on the way to it.
const Check = lazy(() => import('./sections/Check.jsx'));

function CheckSection() {
  const { tr } = useLang();
  const ref = useRef(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: '1800px 0px' });
    io.observe(ref.current);
    const idle = setTimeout(() => setNear(true), 3000);
    return () => { io.disconnect(); clearTimeout(idle); };
  }, []);
  const wait = <div className="bench-wait" />;
  return (
    <section className="section check" id="check" ref={ref} aria-labelledby="check-h">
      <div className="wrap">
        <div className="check-top">
          <h2 id="check-h" data-rise>{tr(T.check.h)}</h2>
          <p className="lead" data-rise style={{ '--i': 1 }}>{tr(T.check.lead)}</p>
        </div>
        {near ? <Suspense fallback={wait}><Check /></Suspense> : wait}
      </div>
    </section>
  );
}

function Page() {
  const { lang } = useLang();
  useRises(lang);
  return (
    <div className="page">
      <Header />
      <main>
        <Hero />
        <HookSection />
        <CheckSection />
        <Extension />
        <Downloaded />
        <Census />
        <ForClass />
        <Words />
      </main>
      <Close />
      <Swimmer />
    </div>
  );
}

export function App() {
  return <LangProvider><Page /></LangProvider>;
}
