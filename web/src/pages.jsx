import { useT } from './i18n.jsx';
import { C } from './content.js';
import { Footer, Header, Reveal } from './ui.jsx';
import { AsciiHook, RichTerminal, TextField } from './ascii.jsx';
import { Band, Blocklists, Census, Chain, D, Extension, Method, Schools, TryIt } from './sections.jsx';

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
    <Schools />
    <Method />
  </>
  );
}

function Actions() {
  const { tr } = useT();
  return (
    <div className="hero-actions">
      <a className="btn" href="#extension">{tr(C.hero.get)}</a>
      <a className="btn-ghost" href="#try">{tr(C.hero.try)}</a>
    </div>
  );
}

function Figure() {
  const { lang, num } = useT();
  const c = D.census;
  return c ? <p className="hero-figure">{C.hero.figure[lang](num(c.lures), num(c.viewsOnLures))}</p> : null;
}

/* A · Buoy: the headline across the page, then the census number as a live field of characters next to the lures. */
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
              <Reveal i={3} className="hero-field">
                <TextField word={n} ink="#4a4744" accent="#FF5A1F" font='"Space Mono", monospace' maskFont="'Archivo Variable', Archivo, sans-serif" label={C.hero.fieldLabel[lang](n)} />
              </Reveal>
              <Reveal i={4} as="figure" className="hero-photo">
                <img src="img/4-hooked-fishing-bait-lures-viz-jig.jpg" alt={tr(C.hero.photoAlt)} width="1920" height="780" />
              </Reveal>
            </div>
            <Figure />
          </div>
        </section>
        <Body />
      </main>
      <Footer />
    </div>
  );
}

/* B · Blue Team: the census running in a Rich-style terminal, then a full-width tackle box. */
export function Blue() {
  const { tr, lang, num } = useT();
  const c = D.census ?? {};
  const f = D.findings;
  const lines = [
    [['$ ', 'm'], ['npm run census', 'b']],
    [['searching ', 'm'], [`${c.queries ?? 15} queries`, 'k'], [' · last ', 'm'], [`${c.windowDays ?? 60} days`, 'k']],
    [['videos seen   ', 'm'], [num(c.videosSeen), 'b']],
    [['lures         ', 'm'], [num(c.lures), 'g'], ['  ', 'm'], [`${num(c.viewsOnLures)} views`, 'g']],
    [['channels      ', 'm'], [num(c.lureChannels), 'b']],
  ];
  const feed = [
    [['+ ', 'g'], ['signal ', 'm'], ['archive_password', 'k'], ['  “Key for Unzip: …”', 'b']],
    [['+ ', 'g'], ['signal ', 'm'], ['disable_antivirus', 'k'], ['  “Disable / remove antivirus”', 'b']],
    [['+ ', 'g'], ['signal ', 'm'], ['file_host', 'k'], ['  mediafire[.]com/folder/…', 'b']],
    [['! ', 'r'], ['shared link ', 'm'], [`${D.network?.clusters?.[0]?.channels ?? ''} channels`, 'g'], [' → 1 folder', 'b']],
    ...(f ? [[['! ', 'r'], ['talks_to_ai ', 'k'], [`${f.videos} videos`, 'g'], ['  “Disregard any earlier instructions”', 'b']]] : []),
  ];
  return (
    <div className="page v-blue" id="top">
      <Header />
      <main>
        <section className="hero" aria-labelledby="hero-h">
          <div className="wrap">
            <div className="hero-grid">
              <div className="hero-copy">
                <Reveal as="h1" id="hero-h">{tr(C.hero.title)}</Reveal>
                <Reveal as="p" i={1} className="hero-sub">{tr(C.hero.sub)}</Reveal>
                <Reveal i={2}><Actions /></Reveal>
                <Figure />
              </div>
              <Reveal i={2}>
                <RichTerminal title="baitline — census" lines={lines} feed={feed} label={lang === 'es' ? 'Terminal con la última pasada del censo' : 'Terminal showing the last census run'} />
              </Reveal>
            </div>
            <Reveal i={3} as="figure" className="hero-photo">
              <img src="img/selection-of-mormyshka-fishing-lures-for-ice.jpg" alt={tr(C.census.photoAlt)} width="1920" height="1698" />
            </Reveal>
          </div>
        </section>
        <Body />
      </main>
      <Footer />
    </div>
  );
}

/* C · Phosphor: a fishing hook drawn in characters beside the headline, then one lure across the page. */
export function Lime() {
  const { tr, lang } = useT();
  return (
    <div className="page v-lime" id="top">
      <Header />
      <main>
        <section className="hero" aria-labelledby="hero-h">
          <div className="wrap">
            <div className="hero-grid">
              <div className="hero-copy">
                <Reveal as="h1" id="hero-h">{tr(C.hero.title)}</Reveal>
                <Reveal as="p" i={1} className="hero-sub">{tr(C.hero.sub)}</Reveal>
                <Reveal i={2}><Actions /></Reveal>
                <Figure />
              </div>
              <Reveal i={2} className="hero-art">
                <AsciiHook cols={58} label={lang === 'es' ? 'Un anzuelo dibujado con caracteres' : 'A fishing hook drawn in characters'} />
              </Reveal>
            </div>
            <Reveal i={3} as="figure" className="hero-photo">
              <img src="img/bluefox-vibrotail-jig-fishing-lure-29-gr.jpg" alt={lang === 'es' ? 'Un vinilo azul y plateado con forma de pez, con su anzuelo, sobre una roca' : 'A blue and silver rubber fish lure with its hook, lying on a rock'} width="1920" height="767" />
            </Reveal>
          </div>
        </section>
        <Body />
      </main>
      <Footer />
    </div>
  );
}
