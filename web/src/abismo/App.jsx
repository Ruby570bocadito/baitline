// The home page. The first screen travels with the first script; every other part is its own file, fetched and drawn from
// top to bottom once the first screen is there (parts.jsx).
import { LangProvider, useLang } from './i18n.jsx';
import { useRises } from './lib/motion.js';
import { useParts } from './parts.jsx';
import { Header } from './sections/Header.jsx';
import { Hero } from './sections/Hero.jsx';
import { Swimmer } from './sections/Swimmer.jsx';

function Page() {
  const { lang } = useLang();
  const { main, foot, drawn } = useParts();
  useRises(`${lang}${drawn}`);
  return (
    <div className="page">
      <Header />
      <main>
        <Hero />
        {main}
      </main>
      {foot}
      <Swimmer />
    </div>
  );
}

export function App() {
  return <LangProvider><Page /></LangProvider>;
}
