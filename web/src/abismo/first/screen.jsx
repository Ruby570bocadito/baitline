// The first screen as it is written in the HTML, in both languages: the header and the hero's words by the same components
// the page draws a moment later, over the dark water. Rendered at build time by html.mjs; never sent to a browser.
import { renderToStaticMarkup } from 'react-dom/server';
import { LangCtx, langValue } from '../i18n.jsx';
import { Header } from '../sections/Header.jsx';
import { HeroCopy } from '../sections/HeroCopy.jsx';
import { Water } from '../sections/Water.jsx';

const LANGS = ['en', 'es'];
const each = (draw) => LANGS.map((l) => <LangCtx.Provider key={l} value={langValue(l, () => {})}>{draw(l)}</LangCtx.Provider>);

export const firstScreen = () =>
  renderToStaticMarkup(
    <div className="page">
      {each((l) => <Header still data-l={l} lang={l} />)}
      <main>
        <section className="hero">
          <div className="scene"><Water tone="dark" /></div>
          {each((l) => <HeroCopy data-l={l} lang={l} />)}
        </section>
      </main>
    </div>,
  );
