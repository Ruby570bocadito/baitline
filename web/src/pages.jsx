import { useT } from './i18n.jsx';
import { C } from './content.js';
import { Footer, Header, Photo, Reveal } from './ui.jsx';
import { TextField } from './ascii.jsx';
import { Band, Blocklists, Census, CensusTile, Chain, D, Extension, Faq, Help, Method, Schools, TryIt, YouTubeMock } from './sections.jsx';

function Body() {
  const { lang } = useT();
  return (
  <>
    <Chain />
    <Band
      src="img/horisontally-balanced-ice-fishing-lure-made-in.jpg"
      alt={lang === 'es' ? 'Un señuelo de pesca en el hielo, colgado en horizontal de su sedal, con un anzuelo en cada punta' : 'An ice-fishing lure hanging level from its line, with a hook at each end'}
      w="1920"
      h="891"
    />
    <TryIt />
    <Blocklists />
    <Census />
    <Extension />
    <Help />
    <Schools />
    <Method />
    <Faq />
  </>
  );
}

function Actions() {
  const { tr } = useT();
  return (
    <div className="hero-actions">
      <a className="btn" href="#extension">{tr(C.hero.get)}</a>
      <a className="btn-ghost" href="#help">{tr(C.hero.downloaded)}</a>
    </div>
  );
}

function Figure() {
  const { lang, num } = useT();
  const c = D.census;
  return c ? <p className="hero-figure">{C.hero.figure[lang](num(c.lures), num(c.viewsOnLures))}</p> : null;
}

/* A · Buoy (the published site): the headline, then the product at work on a YouTube page next to the live census. */
export function Buoy() {
  const { tr, lang } = useT();
  const n = String(D.census?.lures ?? '');
  return (
    <div className="page v-buoy" id="top">
      <Header />
      <main>
        <section className="hero" aria-labelledby="hero-h">
          <div className="wrap">
            <Reveal as="h1" id="hero-h">{tr(C.hero.title)}</Reveal>
            <div className="hero-row">
              <Reveal as="p" i={1} className="hero-sub">{tr(C.hero.sub)}</Reveal>
              <Reveal i={2}><Actions /></Reveal>
            </div>
            <div className="hero-stage">
              <Reveal i={3} className="hero-product">
                <YouTubeMock />
              </Reveal>
              <Reveal i={4} className="hero-census">
                <CensusTile>
                  <TextField word={n} ink="#4a4744" accent="#FF5A1F" font='"Space Mono", monospace' maskFont="'Archivo Variable', Archivo, sans-serif" label={C.hero.fieldLabel[lang](n)} />
                </CensusTile>
              </Reveal>
            </div>
          </div>
        </section>
        <Body />
      </main>
      <Footer />
    </div>
  );
}
