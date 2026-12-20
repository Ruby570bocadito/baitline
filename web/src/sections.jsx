import { useMemo, useState } from 'react';
import { useT } from './i18n.jsx';
import { C, METHOD_NAMES, SIGNAL_LABELS } from './content.js';
import { extMsg } from './ext-copy.js';
import { choiceMessage, evidence } from '../../extension/src/logic.ts';
import { Photo, Reveal, REPO } from './ui.jsx';
import { SPECIMENS as RAW_SPECIMENS, refang, noEmoji } from './specimens.js';

const SPECIMENS = RAW_SPECIMENS.map((s) => ({ ...s, title: noEmoji(s.title), description: noEmoji(s.description) }));
import { marks } from './marks.js';
import { SIGNALS, scoreVideo } from '../../src/signals.ts';
import data from './data/data.json';

export const D = data;
const LABEL = new Map(SIGNALS.map((s) => [s.id, s.label]));
const useLabel = () => {
  const { tr } = useT();
  return (id) => (SIGNAL_LABELS[id] ? tr(SIGNAL_LABELS[id]) : LABEL.get(id) ?? id);
};
const pct = (x) => (x == null || Number.isNaN(x) ? '–' : `${Math.round(x * 100)}%`);

/* ------------------------------------------------------------------ a lure description with its signals marked */

export function Specimen({ s, className = '' }) {
  const { lang } = useT();
  const label = useLabel();
  const { signals } = scoreVideo(refang(s.title), refang(s.description));
  const pieces = marks(s.description, signals);
  return (
    <figure className={`specimen ${className}`} data-ui>
      <figcaption className="spec-bar">
        <span>{s.game}</span>
        <span>{C.tryit.signsShort[lang](signals.length)}</span>
      </figcaption>
      <p className="spec-title">{s.title}</p>
      <pre className="spec-body">
        {pieces.map((p, i) =>
          p.signal ? (
            <mark key={i} data-signal={p.signal} title={label(p.signal)}>
              {p.text}
            </mark>
          ) : (
            <span key={i}>{p.text}</span>
          ),
        )}
      </pre>
    </figure>
  );
}

/* ------------------------------------------------------------------ the product, on a YouTube page */

/* The extension's warning, drawn with its own words (extension/_locales) and its own choice of quotes
   (extension/src/logic.ts), so the picture on this site is what a student sees on YouTube. */
function Warning({ s, lead = false }) {
  const { lang } = useT();
  const title = refang(s.title);
  const description = refang(s.description);
  const { signals } = scoreVideo(title, description);
  const lines = evidence({ id: s.id, title, description }, signals).slice(0, 3);
  return (
    <section className="baitline-banner">
      <div className="baitline-head">
        <img className="baitline-mark" src="favicon.svg" alt="" width="26" height="26" />
        <strong className="baitline-title">{extMsg(lang, 'bannerTitle')}</strong>
      </div>
      {lead && (
        <p className="baitline-lead">
          {extMsg(lang, 'bannerLead')} <strong>{extMsg(lang, 'bannerSpread')}</strong>
        </p>
      )}
      <p className="baitline-count">{extMsg(lang, 'bannerEvidence')}</p>
      <ul className="baitline-evidence">
        {lines.map((e) => (
          <li key={e.signal}>
            {e.quote ? (
              <>
                <span className="baitline-quote">{extMsg(lang, 'quote', e.quote)}</span>
                <span className="baitline-reason"><span className="baitline-arrow" aria-hidden="true">→</span>{extMsg(lang, e.text)}</span>
              </>
            ) : (
              <span className="baitline-reason">{extMsg(lang, e.text)}</span>
            )}
          </li>
        ))}
      </ul>
      <div className="baitline-actions">
        <span className="baitline-dismiss">{extMsg(lang, 'bannerDismiss')}</span>
        <span className="baitline-privacy">{extMsg(lang, 'bannerPrivacy')}</span>
      </div>
    </section>
  );
}

/* The box the extension opens next to a held link: the real host, what kind of place it is, and the two choices. */
function Choice({ href }) {
  const { lang } = useT();
  const m = choiceMessage(href);
  return (
    <div className="baitline-choice">
      <img className="baitline-mark" src="favicon.svg" alt="" width="20" height="20" />
      <div className="baitline-choice-body">
        <p><strong>{extMsg(lang, 'choiceTitle')}</strong> {extMsg(lang, m.key, ...m.subs)}</p>
        <div className="baitline-choice-actions">
          <span className="baitline-choice-back">{extMsg(lang, 'choiceBack')}</span>
          <span className="baitline-choice-open">{extMsg(lang, 'choiceOpen')}</span>
        </div>
      </div>
    </div>
  );
}

export function YouTubeMock({ s = SPECIMENS[0] }) {
  const { tr } = useT();
  return (
    <figure className="yt" data-ui aria-label={tr(C.hero.mockLabel)} role="img">
      <div className="yt-video">
        <Photo src="img/bluefox-vibrotail-jig-fishing-lure-29-gr.jpg" alt="" w="1920" h="767" sizes="(max-width: 1000px) 100vw, 55vw" eager />
        <span className="yt-progress" aria-hidden="true" />
      </div>
      <p className="yt-title">{s.title}</p>
      <div className="yt-channel">
        <span className="yt-avatar" aria-hidden="true" />
        <span>{tr(C.hero.mockChannel)}</span>
        <span className="yt-views">{tr(C.hero.mockViews)}</span>
      </div>
      <Warning s={s} />
      <p className="yt-desc">{s.description.split('\n').slice(0, 2).join(' ')}</p>
    </figure>
  );
}

export function CensusTile({ children }) {
  const { tr, num, lang } = useT();
  const k = D.claims?.census;
  const g = D.reputation?.genericHostLinks;
  if (!k) return null;
  const when = new Date(k.date).toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return (
    <div className="tile">
      <div className="tile-field">{children}</div>
      <ul className="tile-stats">
        <li><b>{num(k.lures.value)}</b> {C.hero.tileLures[lang](num(k.lures.of))}</li>
        <li><b>{num(k.viewsOnLures.value)}</b> {C.hero.tileViews[lang](num(k.luresHoldingHalfOfViews?.value))}</li>
        {g && <li><b>{num(g.flagged)}</b> {C.hero.tileBlock[lang](num(g.checked))}</li>}
      </ul>
      <p className="tile-when">{tr(C.hero.tileTitle)}: {when}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ how a lure takes an account */

export function Chain() {
  const { tr } = useT();
  return (
    <section className="sec chain" id="how" aria-labelledby="how-h">
      <div className="wrap">
        <div className="sec-head">
          <Reveal as="h2" id="how-h">{tr(C.chain.title)}</Reveal>
          <Reveal as="p" i={1} className="lead">{tr(C.chain.lead)}</Reveal>
        </div>
        <div className="chain-grid">
          <ol className="chain-steps">
            {C.chain.steps.map((st, i) => (
              <Reveal as="li" i={i} key={i}>
                <h3>{tr(st.h)}</h3>
                <p>{tr(st.p)}</p>
              </Reveal>
            ))}
          </ol>
          <Reveal i={2} className="chain-side">
            <Specimen s={SPECIMENS[0]} />
            <p className="caption">{tr(C.chain.specimenCaption)}</p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ a picture across the page */

export function Band({ src, alt, w, h, caption }) {
  return (
    <Reveal as="figure" className="band wrap">
      <Photo src={src} alt={alt} w={w} h={h} sizes="100vw" />
      {caption && <figcaption>{caption}</figcaption>}
    </Reveal>
  );
}

/* ------------------------------------------------------------------ the live thing: score any description */

export function TryIt() {
  const { tr, lang } = useT();
  const label = useLabel();
  const [pick, setPick] = useState(SPECIMENS[0].id);
  const [title, setTitle] = useState(SPECIMENS[0].title);
  const [desc, setDesc] = useState(SPECIMENS[0].description);
  const result = useMemo(() => scoreVideo(refang(title), refang(desc)), [title, desc]);
  const pieces = useMemo(() => marks(desc, result.signals), [desc, result.signals]);
  const choose = (s) => {
    setPick(s.id);
    setTitle(s.title);
    setDesc(s.description);
  };
  return (
    <section className="sec tryit" id="try" aria-labelledby="try-h">
      <div className="wrap">
        <div className="sec-head">
          <Reveal as="h2" id="try-h">{tr(C.tryit.title)}</Reveal>
          <Reveal as="p" i={1} className="lead">{tr(C.tryit.lead)}</Reveal>
        </div>
        <div className="try-grid">
          <Reveal className="try-input">
            <p className="try-label" id="try-pick">{tr(C.tryit.pick)}</p>
            <div className="try-picks" role="group" aria-labelledby="try-pick">
              {SPECIMENS.map((s) => (
                <button key={s.id} type="button" aria-pressed={pick === s.id} onClick={() => choose(s)}>
                  {s.game}
                </button>
              ))}
            </div>
            <p className="try-label">{tr(C.tryit.yours)}</p>
            <label className="field">
              <span>{tr(C.tryit.titleField)}</span>
              <input value={title} onChange={(e) => { setTitle(e.target.value); setPick(''); }} />
            </label>
            <label className="field">
              <span>{tr(C.tryit.descField)}</span>
              <textarea rows={9} value={desc} onChange={(e) => { setDesc(e.target.value); setPick(''); }} />
            </label>
            <button type="button" className="btn-ghost" onClick={() => { setTitle(''); setDesc(''); setPick(''); }}>
              {tr(C.tryit.clear)}
            </button>
          </Reveal>
          <Reveal i={1} className={`try-result is-${result.verdict}`} aria-live="polite">
            <p className="try-verdict">{tr(C.tryit.verdict[result.verdict])}</p>
            <p className="try-count">{C.tryit.found[lang](result.score)}</p>
            {result.signals.length ? (
              <ul className="try-signals">
                {result.signals.map((id) => (
                  <li key={id} data-signal={id}>{label(id)}</li>
                ))}
              </ul>
            ) : (
              <p className="try-none">{tr(C.tryit.none)}</p>
            )}
            {desc && (
              <pre className="try-preview" data-ui>
                {pieces.map((p, i) => (p.signal ? <mark key={i} data-signal={p.signal}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
              </pre>
            )}
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ the network of channels sharing one link */

function layoutNetwork(net) {
  if (!net) return null;
  const dests = net.nodes.filter((n) => n.kind === 'destination').sort((a, b) => b.channels - a.channels);
  const placed = new Map();
  const W = 640;
  const pos = [];
  const cols = 3;
  let x = 0;
  let y = 0;
  let rowH = 0;
  const cellW = W / cols;
  dests.forEach((d, i) => {
    const chans = net.links.filter((l) => l.target === d.id).map((l) => l.source).filter((c) => !placed.has(c));
    const r = Math.max(46, 22 + chans.length * 9);
    const big = i === 0;
    const cx = big ? W / 2 : x * cellW + cellW / 2;
    const cy = big ? r + 18 : y + r + 18;
    if (big) {
      y = cy + r + 26;
    } else {
      rowH = Math.max(rowH, 2 * r + 36);
      x++;
      if (x === cols) {
        x = 0;
        y += rowH;
        rowH = 0;
      }
    }
    pos.push({ id: d.id, x: cx, y: cy, r: 7, kind: 'destination', channels: d.channels });
    chans.forEach((c, j) => {
      const a = (j / chans.length) * Math.PI * 2 - Math.PI / 2;
      const p = { id: c, x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, r: 5, kind: 'channel' };
      placed.set(c, p);
      pos.push(p);
    });
  });
  const H = Math.max(y + rowH, 200) + 10;
  const byId = new Map(pos.map((p) => [p.id, p]));
  const info = new Map(net.nodes.map((n) => [n.id, n]));
  // A channel sits in the cluster of its first shared link; a link to another cluster is drawn as a dashed curve.
  const home = new Map();
  for (const p of pos.filter((p) => p.kind === 'channel')) {
    const first = net.links.find((l) => l.source === p.id);
    if (first) home.set(p.id, first.target);
  }
  const edges = net.links
    .map((l) => ({ a: byId.get(l.source), b: byId.get(l.target), cross: home.get(l.source) !== l.target }))
    .filter((e) => e.a && e.b);
  return { W, H, pos, edges, info };
}

export function NetworkGraph() {
  const { tr, lang } = useT();
  const net = D.network;
  const g = useMemo(() => layoutNetwork(net), [net]);
  if (!g) return null;
  return (
    <figure className="network" data-ui>
      <svg viewBox={`0 0 ${g.W} ${g.H}`} role="img" aria-label={C.blocklists.graphLabel[lang](net.channelsInSharedClusters, net.sharedDestinations)}>
        {g.edges.map(({ a, b, cross }, i) =>
          cross ? (
            <path key={i} d={`M ${a.x} ${a.y} Q ${(a.x + b.x) / 2} ${Math.min(a.y, b.y) - 40} ${b.x} ${b.y}`} className="net-edge net-cross" />
          ) : (
            <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="net-edge" />
          ),
        )}
        {g.pos.map((p) =>
          p.kind === 'destination' ? (
            <circle key={p.id} cx={p.x} cy={p.y} r={p.r} className="net-dest" />
          ) : (
            <g key={p.id}>
              <circle cx={p.x} cy={p.y} r={p.r} className="net-chan" />
            </g>
          ),
        )}
      </svg>
    </figure>
  );
}

function Bars({ title, rows }) {
  return (
    <div className="bars">
      <p className="bars-title">{title}</p>
      <dl>
        {rows.map(([name, m]) => (
          <div key={name} className="bar-row">
            <dt>{name}</dt>
            <dd>
              <span className="bar-track">
                <span className="bar" style={{ '--w': `${Math.round((m?.value || 0) * 100)}%` }} />
                {m?.ci95 && <span className="bar-ci" style={{ '--lo': `${m.ci95[0] * 100}%`, '--hi': `${m.ci95[1] * 100}%` }} aria-hidden="true" />}
              </span>
              <b>{pct(m?.value)}</b>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function Blocklists() {
  const { tr, lang, num } = useT();
  const biggest = D.network?.clusters?.[0];
  const bl = D.claims?.evaluation?.blocklists;
  const rep = D.reputation;
  return (
    <section className="sec blocklists" id="blocklists" aria-labelledby="bl-h">
      <div className="wrap">
        <div className="sec-head">
          <Reveal as="h2" id="bl-h">{tr(C.blocklists.title)}</Reveal>
          <Reveal as="p" i={1} className="lead">{tr(C.blocklists.lead)}</Reveal>
        </div>
        <div className="bl-grid">
          <Reveal className="bl-copy">
            {biggest && <h3>{C.blocklists.clusterTitle[lang](biggest.channels)}</h3>}
            <p>{tr(C.blocklists.clusterText)}</p>
            {bl && (
              <div className="bl-compare">
                <h3>{tr(C.blocklists.compareTitle)}</h3>
                <p className="bl-how">{tr(C.blocklists.compareHow)}</p>
                <Bars title={tr(C.blocklists.groupAll)} rows={[
                  [tr(METHOD_NAMES.baitline), bl.allLures.baitline],
                  [tr(METHOD_NAMES.blocklists), bl.allLures.blocklists],
                  [tr(METHOD_NAMES.either), bl.allLures.either],
                ]} />
                <Bars title={C.blocklists.groupLinked[lang](pct(bl.luresWithLookedUpLink.share.value))} rows={[
                  [tr(METHOD_NAMES.baitline), bl.luresWithLookedUpLink.baitline],
                  [tr(METHOD_NAMES.blocklists), bl.luresWithLookedUpLink.blocklists],
                  [tr(METHOD_NAMES.either), bl.luresWithLookedUpLink.either],
                ]} />
                <p className="bl-note">{C.blocklists.unlinkedNote[lang](pct(bl.luresWithoutLookedUpLink.share), pct(bl.luresWithoutLookedUpLink.pinnedComment), pct(bl.luresWithoutLookedUpLink.chatLink))}</p>
                {rep?.genericHostLinks && (
                  <p className="bl-note">{C.blocklists.compareNote[lang](num(rep.genericHostLinks.checked), num(rep.genericHostLinks.flagged), num(rep.genericHostLinks.neverSeenByVirusTotal))}</p>
                )}
              </div>
            )}
          </Reveal>
          <Reveal i={1} className="bl-graph">
            <NetworkGraph />
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ the census */

function SurvivalChart({ steps }) {
  const W = 560;
  const H = 220;
  const maxDay = Math.max(1, ...steps.map((s) => s.day));
  const pts = [[0, 1], ...steps.map((s) => [s.day, s.survival])];
  let d = `M 0 ${H * (1 - pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) d += ` H ${(pts[i][0] / maxDay) * W} V ${H * (1 - pts[i][1])}`;
  return (
    <svg viewBox={`0 -8 ${W} ${H + 16}`} className="survival" role="img" aria-label="Kaplan–Meier curve of lure videos still up by days since publication">
      <path d={d} className="surv-line" />
    </svg>
  );
}

function HistoryChart({ runs }) {
  const { tr, lang, num } = useT();
  const shown = runs.slice(-28);
  const max = Math.max(...shown.map((r) => r.lures));
  const changes = shown.some((r, i) => i > 0 && r.signalSet && shown[i - 1].signalSet && r.signalSet !== shown[i - 1].signalSet);
  return (
    <div className="history">
      <h3>{tr(C.census.historyTitle)}</h3>
      <ol className="history-bars">
        {shown.map((r, i) => {
          const changed = i > 0 && r.signalSet && shown[i - 1].signalSet && r.signalSet !== shown[i - 1].signalSet;
          return (
            <li key={r.run} className={changed ? 'set-change' : undefined} style={{ '--h': `${Math.max(4, (r.lures / max) * 100)}%` }} title={`${new Date(r.date).toLocaleString(lang === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' })} UTC · ${num(r.lures)}${r.signalSet ? ` · ${r.signalSet}` : ''}`}>
              {changed && <span className="history-set">{r.signalSet}</span>}
              <span className="history-n">{num(r.lures)}</span>
            </li>
          );
        })}
      </ol>
      {changes && <p className="history-note">{tr(C.census.historyChange)}</p>}
    </div>
  );
}

export function Census({ photo = 'img/selection-of-mormyshka-fishing-lures-for-ice.jpg' }) {
  const { tr, lang, num } = useT();
  const c = D.census;
  const s = D.survival;
  if (!c) return null;
  const stats = [
    [num(c.videosSeen), C.census.seen],
    [num(c.lures), C.census.lures],
    [num(c.viewsOnLures), C.census.views],
    [num(c.lureChannels), C.census.channels],
    [num(s?.tracked ?? c.tracked), C.census.tracked],
    [num(s?.removed ?? c.trackedRemoved), C.census.removed],
  ];
  const when = new Date(c.generatedAt).toLocaleString(lang === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  return (
    <section className="sec census" id="census" aria-labelledby="census-h">
      <div className="wrap">
        <div className="sec-head">
          <Reveal as="h2" id="census-h">{tr(C.census.title)}</Reveal>
          <Reveal as="p" i={1} className="lead">{tr(C.census.lead)}</Reveal>
        </div>
        <div className="census-grid">
          <Reveal className="census-panel" data-ui>
            <dl className="census-stats">
              {stats.map(([v, label], i) => (
                <div key={i}>
                  <dt>{v}</dt>
                  <dd>{tr(label)}</dd>
                </div>
              ))}
            </dl>
            <div className="census-surv">
              <h3>{tr(C.census.survivalTitle)}</h3>
              {s?.steps?.length ? (
                <>
                  <SurvivalChart steps={s.steps} />
                  {s.medianDaysUp != null && <p>{C.census.survivalMedian[lang](s.medianDaysUp)}</p>}
                </>
              ) : (
                <p>{C.census.survivalEmpty[lang](num(s?.tracked ?? c.tracked), Math.round(s?.observedDays ?? 0))}</p>
              )}
            </div>
            {D.history?.length > 1 && new Set(D.history.map((r) => r.date.slice(0, 10))).size > 1 && <HistoryChart runs={D.history} />}
            <p className="census-when">{tr(C.census.updated)}: {when} UTC</p>
            {s?.trackingSince && (
              <p className="census-when">
                {C.census.trackingSince[lang](new Date(s.trackingSince).toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }))}
              </p>
            )}
          </Reveal>
          <Reveal i={1} as="figure" className="census-photo">
            <Photo src={photo} alt={tr(C.census.photoAlt)} w="1920" h="1698" sizes="(max-width: 1000px) 100vw, 40vw" />
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ the extension */

export function BannerMock({ signals = SPECIMENS[0] }) {
  const { tr } = useT();
  const first = refang(signals.description).match(/https?:\/\/\S+/)?.[0];
  return (
    <div className="mock" data-ui role="img" aria-label={tr(C.extension.mockLabel)}>
      <p className="mock-title">{signals.title}</p>
      <Warning s={signals} lead />
      <div className="mock-desc">
        <p>{signals.description.split('\n').slice(0, 2).join(' ')}</p>
        {first && <Choice href={first} />}
      </div>
    </div>
  );
}

export function Extension() {
  const { tr } = useT();
  return (
    <section className="sec extension" id="extension" aria-labelledby="ext-h">
      <div className="wrap">
        <div className="sec-head">
          <Reveal as="h2" id="ext-h">{tr(C.extension.title)}</Reveal>
          <Reveal as="p" i={1} className="lead">{tr(C.extension.lead)}</Reveal>
        </div>
        <div className="ext-grid">
          <Reveal className="ext-mock">
            <BannerMock />
          </Reveal>
          <div className="ext-copy">
            <Reveal as="ul" i={1} className="ext-promises">
              {C.extension.promises.map((p, i) => <li key={i}>{tr(p)}</li>)}
            </Reveal>
            <Reveal as="h3" i={2}>{tr(C.extension.install)}</Reveal>
            <Reveal as="ol" i={3} className="ext-steps">
              {C.extension.steps.map((p, i) => <li key={i}>{tr(p)}</li>)}
            </Reveal>
            <Reveal i={4}>
              <a className="btn" href={REPO} target="_blank" rel="noreferrer">{tr(C.hero.get)}</a>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ schools */

export function Schools() {
  const { tr, lang, num } = useT();
  const label = useLabel();
  const w = D.week;
  const fallback = SPECIMENS[0];
  const promise = w && (C.schools.promiseWords[w.promise] ? tr(C.schools.promiseWords[w.promise]) : w.promise);
  const when = (iso) => new Date(iso).toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const tells = (w?.signals ?? []).map((id) => C.schools.tells[id]).filter(Boolean).slice(0, 2).map(tr);
  const say = w && tells.length ? C.schools.sayFor[lang](promise, tells.join(` ${tr(C.schools.and)} `)) : tr(C.schools.sayText);
  const glossary = [C.schools.glossary.infostealer, w && C.schools.glossary[w.promise]].filter(Boolean);
  return (
    <section className="sec schools" id="schools" aria-labelledby="sch-h">
      <div className="wrap">
        <Reveal as="h2" id="sch-h" className="schools-h">{tr(C.schools.title)}</Reveal>
        <div className="schools-grid">
          <div>
            <Reveal as="p" i={1} className="lead">{tr(C.schools.lead)}</Reveal>
            <Reveal i={2}>
              <button type="button" className="btn" onClick={() => window.print()}>{tr(C.schools.print)}</button>
            </Reveal>
            <Reveal i={3} as="figure" className="schools-photo">
              <Photo src="img/4-hooked-fishing-bait-lures-viz-jig.jpg" alt={tr(C.hero.photoAlt)} w="1920" h="780" />
            </Reveal>
          </div>
          <Reveal i={1} as="article" className="lure-card" data-ui>
            <h3>{tr(C.schools.cardTitle)}</h3>
            <p className="lc-title">{w ? w.redactedTitle : fallback.title}</p>
            {w && <p className="lc-note">{tr(C.schools.titleNote)}</p>}
            <dl>
              <dt>{tr(C.schools.promised)}</dt>
              <dd>
                {w
                  ? C.schools.promiseText[lang](promise, w.game ?? 'games', num(w.views), when(w.published))
                  : tr({ en: 'A free Fortnite aimbot and wallhack.', es: 'Un aimbot y un wallhack gratis para Fortnite.' })}
              </dd>
              <dt>{tr(C.schools.hook)}</dt>
              <dd>
                {w ? (
                  <>
                    {tr(C.schools.hookLead)}
                    <ul className="lc-signals">{w.signals.map((id) => <li key={id}>{label(id)}</li>)}</ul>
                  </>
                ) : (
                  tr({ en: 'A locked ZIP on MediaFire, the password in the description, and “disable / remove antivirus (files are completely clean)”.', es: 'Un ZIP con contraseña en MediaFire, la contraseña en la descripción y «desactiva o quita el antivirus (los archivos están limpios)».' })
                )}
              </dd>
              <dt>{tr(C.schools.say)}</dt>
              <dd>{say}</dd>
              <dt>{tr(C.schools.questionsTitle)}</dt>
              <dd><ul className="lc-questions">{C.schools.questions.map((q, i) => <li key={i}>{tr(q)}</li>)}</ul></dd>
              <dt>{tr(C.schools.glossaryTitle)}</dt>
              <dd><ul className="lc-glossary">{glossary.map((g, i) => <li key={i}>{tr(g)}</li>)}</ul></dd>
            </dl>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ already clicked? */

export function Help() {
  const { tr } = useT();
  return (
    <section className="sec help" id="help" aria-labelledby="help-h">
      <div className="wrap help-grid">
        <div className="help-copy">
          <Reveal as="h2" id="help-h">{tr(C.help.title)}</Reveal>
          <Reveal as="p" i={1} className="lead">{tr(C.help.lead)}</Reveal>
          <Reveal as="p" i={2} className="help-note">{tr(C.help.note)}</Reveal>
        </div>
        <ol className="help-steps">
          {C.help.steps.map((st, i) => (
            <Reveal as="li" i={i} key={i}>
              <h3>{tr(st.h)}</h3>
              <p>{tr(st.p)}</p>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Faq() {
  const { tr } = useT();
  return (
    <section className="sec faq" id="faq" aria-labelledby="faq-h">
      <div className="wrap faq-grid">
        <Reveal as="h2" id="faq-h">{tr(C.faq.title)}</Reveal>
        <div className="faq-list">
          {C.faq.items.map((it, i) => (
            <Reveal as="details" i={i} key={i}>
              <summary>{tr(it.q)}</summary>
              <p>{tr(it.a)}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ method */

export function Method() {
  const { tr, lang } = useT();
  const ev = D.evaluation;
  const k = D.claims?.evaluation;
  const f = D.findings;
  const range = (ci) => (ci && !Number.isNaN(ci[0]) ? `${pct(ci[0])}–${pct(ci[1])}` : '');
  const rows = ev
    ? [
        ...(k?.baseline ? [{ name: 'baseline', precision: k.baseline.precision.value, recall: 1, ci: { precision: k.baseline.precision.ci95 } }] : []),
        ...ev.methods,
      ]
    : [];
  return (
    <section className="sec method" id="method" aria-labelledby="method-h">
      <div className="wrap">
        <div className="sec-head">
          <Reveal as="h2" id="method-h">{tr(C.method.title)}</Reveal>
          <Reveal as="p" i={1} className="lead">{tr(C.method.lead)}</Reveal>
        </div>
        <div className="method-grid">
          <Reveal className="method-eval">
            <h3>{tr(C.method.evalTitle)}</h3>
            {ev ? (
              <>
                <p>{C.method.evalText[lang](ev.sample, k?.labels?.humanLabelled ?? 0)}</p>
                <table>
                  <thead>
                    <tr><th scope="col">{tr(C.method.method)}</th><th scope="col">{tr(C.method.precision)}</th><th scope="col">{tr(C.method.recall)}</th></tr>
                  </thead>
                  <tbody>
                    {rows.map((m) => (
                      <tr key={m.name}>
                        <th scope="row">{METHOD_NAMES[m.name] ? tr(METHOD_NAMES[m.name]) : m.name}</th>
                        <td>{pct(m.precision)} <span className="ci">{range(m.ci?.precision)}</span></td>
                        <td>{pct(m.recall)} <span className="ci">{range(m.ci?.recall)}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {k?.baseline && <p>{C.method.baselineNote[lang](pct(k.prevalence?.value ?? k.baseline.precision.value))}</p>}
                <p>{C.method.agreement[lang](pct(ev.agreement.percent), ev.agreement.kappa3.toFixed(2))}</p>
                <p>{C.method.control[lang](ev.control.flaggedByBaitline, ev.control.legitLabelled, pct(ev.control.falseAlarms?.ci?.[1]))}</p>
              </>
            ) : (
              <p>{tr(C.method.pending)}</p>
            )}
            {f && <p className="method-finding">{C.method.finding[lang](f)}</p>}
            <a className="arrow" href={`${REPO}/blob/main/docs/EVALUATION.md`} target="_blank" rel="noreferrer">{tr(C.method.docs)}</a>
          </Reveal>
          <Reveal i={1} className="method-rules">
            <h3>{tr(C.method.rulesTitle)}</h3>
            <ul>{C.method.rules.map((r, i) => <li key={i}>{tr(r)}</li>)}</ul>
            <h3>{tr(C.method.limitsTitle)}</h3>
            <ul>{C.method.limits.map((r, i) => <li key={i}>{tr(r)}</li>)}</ul>
            <figure className="method-photo">
              <Photo src="img/two-vertically-hung-ice-fishing-lures-elit.jpg" alt={lang === 'es' ? 'Dos pequeños señuelos metálicos colgados de su sedal' : 'Two small metal lures hanging from their lines'} w="1272" h="2494" />
            </figure>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
