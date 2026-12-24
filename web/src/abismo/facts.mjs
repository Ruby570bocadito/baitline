// What the home page says that is not its own words (copy.js): every number, fact, source and sentence that belongs to
// another part of Baitline, read from the repository when the site is built, so none is typed twice and none can drift.
//
//   repoFacts()   the census and the evaluation (data/public/claims.json, each family of searches with its own numbers),
//                 the sheet of the week (data/public/week.json, the same card as /week), and the extension's warning,
//                 worked out with the extension's own code and words on a made-up video
//   kindsFacts()  the kinds of fake download (web/src/kinds.json), each with its first two sourced facts
//
// Node only: web/vite.site.config.mjs serves the two as virtual:repo and virtual:kinds, and test/home.test.ts reads them.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evidence, lureTitleKey } from '../../../extension/src/logic.ts';
import { scoreVideo } from '../../../src/signals.ts';
import { fillMessage } from '../ext-fill.js';
import { SPECIMENS, refang } from '../specimens.js';
import { warningModel } from '../warning.js';
import { lureCard } from '../week/card.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const json = (...path) => JSON.parse(readFileSync(join(...path), 'utf8'));
const both = (f) => ({ en: f('en'), es: f('es') });

/** The made-up video of the extension's pieces. The file host is a real kind of place written defanged, as the site's
 *  specimens are; nothing here leads anywhere. */
const EXAMPLE = {
  en: { id: 'example', title: 'FREE Fortnite aimbot 2026 (undetected)', description: 'Download: hxxps://www[.]mediafire[.]com/folder/…\nPassword: 1234\nTurn off your antivirus before you open it' },
  es: { id: 'example', title: 'Aimbot GRATIS para Fortnite 2026 (indetectable)', description: 'Descarga: hxxps://www[.]mediafire[.]com/folder/…\nContraseña: 1234\nDesactiva el antivirus antes de abrirlo' },
};

/** The numbers of one family of searches that the page shows; their scopes are in the words around them (copy.js). `half` is
 *  how few of the lures hold half of the views, so the total is never read as if every lure had many; `region`, the country
 *  the searches were asked as, null for a run that named none. When some of the flagged videos turned out to be honest
 *  (analysis/corrections.ts), `wrong` says how many (of how many read again, or `of` null: at least so many), and the views
 *  are null when they no longer hold: not to be shown. */
const numbers = (c) => ({
  date: c.date, days: c.windowDays, region: c.region ?? null,
  seen: c.videosSeen.value, lures: c.lures.value, views: c.viewsOnLures.value, half: c.luresHoldingHalfOfViews?.value ?? null,
  wrong: c.correction ? { n: c.correction.wrong, of: c.correction.readAgain } : null,
});

export function repoFacts({ root = ROOT, data = join(root, 'data', 'public') } = {}) {
  const claims = json(data, 'claims.json');
  const week = json(data, 'week.json');
  const locales = { en: json(root, 'extension', '_locales', 'en', 'messages.json'), es: json(root, 'extension', 'i18n', 'es.json') };
  const msg = (lang) => (key, ...subs) => fillMessage(locales, lang, key, ...subs);
  const ev = claims.evaluation;
  return {
    census: numbers(claims.census),
    // The second family of searches, other fake downloads: there is a block once it has had its first run.
    downloads: claims.downloads ? numbers(claims.downloads) : null,
    evaluation: { sample: ev.labels.sample, right: ev.precision.lures, flagged: ev.precision.of, control: ev.controlFalseAlarms.of, controlFlagged: ev.controlFalseAlarms.flagged },
    // What the pieces of the extension say, and the reason behind each sign, for the checker's answers.
    ext: both((l) => ({
      ...Object.fromEntries(['tagText', 'tagTextShort', 'bannerCollapsed', 'bannerShow', 'choiceTitle', 'choiceBack', 'choiceOpen'].map((k) => [k, msg(l)(k)])),
      choiceFileHost: msg(l)('choiceFileHost', 'mediafire.com'),
    })),
    reasons: both((l) => Object.fromEntries(Object.keys(locales.en).filter((k) => /^(?:reason|signal)_/.test(k)).map((k) => [k, msg(l)(k)]))),
    warning: both((l) => warningModel({ scoreVideo, evidence, lureTitleKey, refang, msg: msg(l) }, EXAMPLE[l])),
    card: both((l) => lureCard(l, week.lure ? { ...week.lure, weekFrom: week.weekFrom, weekTo: week.weekTo } : null, SPECIMENS[0])),
  };
}

export function kindsFacts({ root = ROOT } = {}) {
  const { checkedOn, types, audience } = json(root, 'web', 'src', 'kinds.json');
  return { checkedOn, audience, kinds: types.map((k) => ({ ...k, evidence: k.evidence.slice(0, 2) })) };
}
