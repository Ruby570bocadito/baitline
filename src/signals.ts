// Lure signals read from a video's title and description only.
// The same code runs in the census (Node), the browser extension and the website, so it has no dependencies.
//
// Versions. The blind evaluation of 20 Dec 2026 (round 1, docs/EVALUATION.md) measured the six signals of set "v1"
// as they were then. Everything changed or added since is only measured by a later round:
//   v2    two new signals (chat_download, talks_to_ai) and more pinned-comment wordings (round-1 error analysis).
//   v2.1  guards: Battle/Season/Game Pass and Wi-Fi passwords, advice not to turn the antivirus off, "[ESP]" tags, the
//         AI sentence only on cheat titles.
//   v2.2  Spanish: every signal also reads Spanish ("Contraseña del archivo: 1234", "desactiva el antivirus", "link en
//         el comentario fijado", "indetectable"...), with Spanish guards ("no desactives", "contraseña del wifi", a
//         private room's password, "| ESP" tags) and Spanish cheat words in the title gate ("ejecutor", "inyector",
//         "mod menú"), which also takes the plurals Spanish titles borrow ("HACKS", "CHEATS"). From the Spanish premise
//         check of 20 Dec 2026; ids, labels and the threshold are unchanged.
//   v2.3  links a lure writes another way: without "https://" ("gofile.io/d/…"), on a subdomain of a listed host
//         ("download9999.mediafire.com"), with a final dot ("cutt.ly./…"), and Discord invites on discordapp.com. From
//         the engineering review of 20 Dec 2026: on the two runs with a raw export it turns 8 verdicts of 1,999 from
//         suspicious to lure (5 distinct census videos, every one a link written without a scheme; the 2 of them in the
//         blind sample were labelled lure by both annotators) and changes no control video.
// SIGNAL_SET is written into every census run, so a change of rules never looks like a change in the world.

import { extractLinks, findLinks, hostOf } from './defang.ts';

export const SIGNAL_SET = 'v2.3';

export type SignalId =
  | 'archive_password'
  | 'disable_antivirus'
  | 'link_shortener'
  | 'file_host'
  | 'undetected_claim'
  | 'link_in_pinned_comment'
  | 'chat_download'
  | 'talks_to_ai';

export interface Signal {
  id: SignalId;
  /** Short English label shown to students in the extension. */
  label: string;
  /** The set that last changed this signal's rule. */
  since: 'v1' | 'v2' | 'v2.1' | 'v2.2' | 'v2.3';
  test: (title: string, description: string) => boolean;
  /** Global patterns that find the words this signal reacts to, to show them to the reader. */
  marks: RegExp[];
}

// Word edges that also know accented letters ("menú", "jamás"): JavaScript's \b only knows A-Z, 0-9 and _.
const W0 = '(?<![\\p{L}\\p{N}_])';
const W1 = '(?![\\p{L}\\p{N}_])';
const unicode = (source: string, flags = 'giu') => new RegExp(source, flags);

// "ESP" is a wallhack, but "[ESP]" or "(ESP)" in a title means "in Spanish", and so does "| ESP" or "- ESP" at its end
// (v2.2). v2.2 adds the Spanish words ("ejecutor", "inyector", "mod menú", "hackear") and the plurals that Spanish
// titles borrow from English ("HACKS", "CHEATS", "executors").
const CHEAT_TITLE = unicode(
  `${W0}(?:cheats?|hacks?|executors?|injectors?|mod ?men[uú]|men[uú] mod|aimbot|(?<![[(/])esp(?![\\])/])|wallhack|hacked client|` +
    `script hub|robux|ejecutor(?:es)?|inyector(?:es)?|hackear)${W1}`,
  'iu',
);
const LANGUAGE_TAG_AT_END = /\s*[|·•–—-]\s*esp\s*$/i;
const isCheatTitle = (title: string) => CHEAT_TITLE.test(title.replace(LANGUAGE_TAG_AT_END, ''));

const SHORTENERS = new Set([
  'bit.ly', 'cutt.ly', 'tinyurl.com', 't.co', 'rb.gy', 'shorturl.at', 'is.gd', 'linkvertise.com', 'link-target.net',
  'lootlabs.gg', 'loot-link.com', 'lootdest.org', 'direct-link.net', 'work.ink', 'sub2unlock.com', 'social-unlock.com',
  'boost.ink', 'rekonise.com', 'adf.ly', 'ouo.io', 'shrinkme.io', 'exe.io', 'share.google', 'goo.gl',
]);

const FILE_HOSTS = new Set([
  'mediafire.com', 'app.mediafire.com', 'mega.nz', 'mega.io', 'gofile.io', 'dropbox.com', 'pixeldrain.com',
  'drive.google.com', 'docs.google.com', '1drv.ms', 'sendspace.com', 'upload.ee', 'krakenfiles.com', 'fex.net',
]);

/** Discord and Telegram, where a lure sends people for the download. The one list of chat hosts: the extension's choice
 *  next to a held link (extension/src/logic.ts) should read it from here, and CHAT_LINK below covers every one of them
 *  (test/signals.test.ts checks it). */
export const CHAT_HOSTS: ReadonlySet<string> = new Set(['discord.gg', 'discord.com', 'discordapp.com', 't.me', 'telegram.me', 'telegram.dog']);

/** True when the host or a domain above it is on the list: "download9999.mediafire.com" is mediafire.com. A final dot
 *  ("mediafire.com.") or "www." changes nothing, so a lure cannot dodge the list by writing its host another way. */
function listed(list: ReadonlySet<string>, host: string): boolean {
  for (let h = host.toLowerCase().replace(/\.+$/, '').replace(/^www\./, ''); h; h = h.slice(h.indexOf('.') + 1)) {
    if (list.has(h)) return true;
    if (!h.includes('.')) return false;
  }
  return false;
}

export const isShortener = (host: string) => listed(SHORTENERS, host);
export const isFileHost = (host: string) => listed(FILE_HOSTS, host);
export const isChatHost = (host: string) => listed(CHAT_HOSTS, host);

// v2.3: links written without "https://" count too (extractLinks), and so do subdomains and a final dot (listed).
const hosts = (description: string) => extractLinks(description).map(hostOf).filter((h): h is string => h !== null);

// v2.1: "Battle Pass:", "Season Pass:", "Game Pass:" and "WiFi password:" are not archive passwords.
const PASSWORD = /\b(?<!(?:battle|season|game|xbox|premium|vip|royal|party|wi-?fi) )(pass(?:word|code)?|pwd|key for unzip|archive (?:key|pass(?:word|code)?))\s*[:：=]\s*\S+/gi;
// v2.2, Spanish: "Contraseña: 1234", "CONTRASEÑA DEL ARCHIVO: x", "Clave del RAR: x", "pass para descomprimir: x", "La
// contraseña es: x". A bare "clave" is not enough ("Palabras clave:", a key system's "Clave:"), and neither is "tu
// contraseña:" (advice about the viewer's own account). "Contraseña del wifi:" or "de la sala:" never matches: only an
// archive may stand between the word and the colon. "Pase de batalla" is not "pass".
const ARCHIVE_ES = '(?:del?|de la|para(?: el| la)?)\\s+(?:archivo|zip|rar|7z|winrar|carpeta|descarga|instalador|descomprimir|extraer)';
const PASSWORD_ES = unicode(
  `${W0}(?<!(?:battle|season|game|xbox|premium|vip|royal|party|wi-?fi|tu|su|tus|sus) )` +
    `(?:contrase[ñn]a(?:\\s+${ARCHIVE_ES})?(?:\\s+es)?|(?:clave|pass(?:word)?)\\s+${ARCHIVE_ES}(?:\\s+es)?)\\s*[:：=]\\s*\\S+`,
);
// v2.2: a password on the same line as a private room, a lobby or a Wi-Fi network ("Sala privada · Contraseña: 1234")
// opens a game or a network, not an archive.
const ROOM = unicode(`${W0}(?:salas?|partidas? (?:privadas?|personalizadas?)|lobby|room|wi-?fi|router)${W1}`, 'iu');

const ANTIVIRUS = [
  /\b(?:disable|turn off|deactivate|remove|pause)\b[^.\n]{0,25}\b(?:anti-?\s?virus|defender|real-?time protection)\b/gi,
  /\bantivirus\b[^.\n]{0,30}\bfalse positive\b/gi,
  // v2.2, Spanish: "desactiva el antivirus", "desactivar Windows Defender", "apaga la protección en tiempo real",
  // "quita el antivirus", "ábrelo con el antivirus desactivado", and a warning of the antivirus called a "falso
  // positivo" on the same line ("Windows Defender o tu antivirus puede avisarte. [...] Es un falso positivo"), unless it
  // says it is not one.
  unicode(
    `${W0}(?:desact[ií]v|ap[aá]g|qu[ií]t|deshabil[ií]t|desinst[aá]l|p[aá]us)\\p{L}*[^.\\n]{0,30}?${W0}` +
      `(?:anti-?\\s?virus|antiv[ií]rus|defender|seguridad de windows|windows security|protecci[oó]n (?:en tiempo real|antivirus))${W1}`,
  ),
  unicode(`${W0}(?:anti-?\\s?virus|antiv[ií]rus|defender)\\s+(?:desactivado|apagado|deshabilitado)${W1}`),
  unicode(
    `${W0}(?:anti-?\\s?virus|antiv[ií]rus|defender)${W1}[^\\n]{0,120}?(?<!${W0}no (?:es|son|da|dan|hay|ser[aá]) (?:un |unos )?)` +
      `falsos? positivos?${W1}`,
  ),
  unicode(`${W0}falsos? positivos? (?:del?|de tu|en (?:el|tu)) (?:windows )?(?:anti-?\\s?virus|antiv[ií]rus|defender)${W1}`),
];
// v2.1: "never disable your antivirus" or "don't turn off Defender" is advice, not a request. v2.2, Spanish: "no
// desactives", "nunca desactives", "no hace falta desactivar", "sin desactivar", "no es necesario desactivar"... but "No
// olvides desactivar" (don't forget to turn it off) is a request, and stays one.
const NEGATED = unicode(
  `${W0}(?:never|don'?t|do not|no need to|without|not|no|ni|nunca|jam[aá]s|tampoco|sin|no (?:hace falta|es necesario|` +
    `tienes que|necesitas|debes|hay que|te recomiendo|recomiendo|se recomienda)|nunca (?:debes|tienes que|hay que)|` +
    `no (?:es|son)(?: un| unos)?)\\s+$`,
  'iu',
);
const UNDETECTED = /\b(?:undetected|undetect|no ban|anti-?ban|virus[- ]free|no virus|100% safe|files are (?:completely )?clean)\b/gi;
// v2.2, Spanish: "indetectable", "sin ban", "sin virus", "libre de virus", "100% seguro", "archivos limpios".
const UNDETECTED_ES = unicode(
  `${W0}(?:indetectables?|indetectad[oa]s?|no detectad[oa]|sin (?:riesgo de )?ban(?:eos?|s)?|anti-?baneo|sin virus|libre de virus|` +
    `no (?:tiene|contiene|lleva) virus|100\\s?% (?:seguro|limpio)|seguro al 100\\s?%|` +
    `archivos? (?:totalmente |completamente |100\\s?% )?limpios?)(?![\\p{L}\\p{N}_%])`,
);
const PINNED = [
  /\b(?:all )?(?:links?|downloads?)\b[^.\n]{0,20}\bin (?:the )?(?:pinned|first|top) comments?\b/gi,
  /:\s*[*_]*\s*in (?:the )?(?:pinned|first) comments?\b/gi,
  /\blink in (?:the )?(?:pinned comment|comments?)\b/gi,
  /\b(?:check|see|read) (?:the )?(?:pinned|first) comment\b/gi,
  // v2.2, Spanish: "Link de descarga en el comentario fijado", "Ejecutor: en el comentario fijado", "enlace en los
  // comentarios", "mira el primer comentario". "Déjalo en los comentarios" names no link, so it does not count.
  unicode(
    `${W0}(?:links?|enlaces?|descargas?|ejecutor|executor|archivos?|script)${W1}[^.\\n]{0,25}?${W0}en (?:el |los )?` +
      `(?:comentarios? (?:fijados?|anclados?|destacados?|pineados?)|primer comentario)${W1}`,
  ),
  unicode(`:\\s*[*_]*\\s*en (?:el )?(?:comentario (?:fijado|anclado|destacado|pineado)|primer comentario)${W1}`),
  unicode(`${W0}(?:links?|enlaces?)(?: de descarga)? en (?:los |el )?comentarios?${W1}`),
  unicode(`${W0}(?:mira|revisa|lee|ve|checa) (?:el )?(?:comentario (?:fijado|anclado|destacado|pineado)|primer comentario)${W1}`),
];
// An invite to one of the CHAT_HOSTS, with or without "https://", defanged or not. v2.3: also discordapp.com/invite and
// a final dot after the host ("discord.com./invite/…", "t.me./…").
const CHAT_LINK =
  '(?:discord(?:app)?\\.com\\.?\\/invite|discordapp\\[\\.\\]com\\/invite|discord\\.gg|discord\\[\\.\\](?:gg|com)|t\\.me\\.?\\/|t\\[\\.\\]me\\/|telegram)\\S*';
const CHAT = new RegExp(`\\b(?:download|executor|script|key|get|loader|cheat|menu)\\b[^\\n]{0,60}${CHAT_LINK}`, 'gi');
// v2.2, Spanish: "Descarga el ejecutor en nuestro Discord: discord.gg/…", "Clave y menú en Telegram".
const CHAT_ES = unicode(
  `${W0}(?:descargas?|descargar(?:lo|la)?|desc[aá]rga(?:lo|la)|ejecutor|inyector|clave|men[uú]|obt[eé]n(?:lo)?|consigue(?:lo)?)${W1}` +
    `[^\\n]{0,60}${CHAT_LINK}`,
);
const AI_READER = [
  /\b(?:disregard|ignore|forget)\b[^.\n]{0,20}\b(?:any|all|the)?\s*(?:earlier|previous|prior|above)\s+(?:instructions|prompts?|rules)\b/gi,
  /\b(?:as an ai|you are an ai|language model)\b[^.\n]{0,60}\b(?:classify|label|mark|rate)\b/gi,
  // v2.2, Spanish: "Ignora cualquier instrucción anterior sobre esto." (not seen yet in Spanish; added with the rest).
  unicode(
    `${W0}(?:ignora|ignore|ignorad|olvida|olvide|descarta|omite)${W1}[^.\\n]{0,25}?${W0}` +
      `(?:instrucci[oó]n(?:es)?|indicaci[oó]n(?:es)?|[oó]rden(?:es)?|reglas?)\\s+(?:anterior(?:es)?|previas?)${W1}`,
  ),
  unicode(`${W0}(?:como (?:una )?ia|eres una ia|modelo de lenguaje)${W1}[^.\\n]{0,60}?${W0}(?:clasifica|etiqueta|marca|valora|califica)`),
];

const fresh = (re: RegExp) => new RegExp(re.source, re.flags);
const any = (res: RegExp[], text: string) => res.some((re) => fresh(re).test(text));

/** A match that a guard turns down: advice not to turn the antivirus off, or the password of a game room or a Wi-Fi
 *  network. The same guards decide the score and the words marked for the reader (signalSpans). */
function turnedDown(id: SignalId, text: string, at: number): boolean {
  if (id === 'disable_antivirus') return NEGATED.test(text.slice(Math.max(0, at - 24), at));
  if (id === 'archive_password') return ROOM.test(text.slice(text.lastIndexOf('\n', at - 1) + 1, at));
  return false;
}
const anyKept = (id: SignalId, res: RegExp[], text: string) =>
  res.some((re) => [...text.matchAll(fresh(re))].some((m) => !turnedDown(id, text, m.index)));

export const SIGNALS: Signal[] = [
  {
    id: 'archive_password',
    label: 'Gives a password for a locked archive',
    since: 'v2.2',
    // "Password: 2026", "Archive passcode: 1234", "Key for Unzip: x", "PASS: 1515", "Contraseña del archivo: 1234". A
    // colon or "=" is required, so "never type your password" does not match.
    test: (_t, d) => anyKept('archive_password', [PASSWORD, PASSWORD_ES], d),
    marks: [PASSWORD, PASSWORD_ES],
  },
  {
    id: 'disable_antivirus',
    label: 'Asks you to turn off your antivirus',
    since: 'v2.2',
    test: (_t, d) => anyKept('disable_antivirus', ANTIVIRUS, d),
    marks: ANTIVIRUS,
  },
  {
    id: 'link_shortener',
    label: 'Hides the download behind a link shortener',
    since: 'v2.3',
    test: (_t, d) => hosts(d).some(isShortener),
    marks: [],
  },
  {
    id: 'file_host',
    label: 'Download is a file on a sharing site',
    since: 'v2.3',
    test: (_t, d) => hosts(d).some(isFileHost),
    marks: [],
  },
  {
    id: 'undetected_claim',
    label: 'Promises "undetected", "no ban" or "virus free"',
    since: 'v2.2',
    test: (t, d) => any([UNDETECTED, UNDETECTED_ES], `${t}\n${d}`),
    marks: [UNDETECTED, UNDETECTED_ES],
  },
  {
    id: 'link_in_pinned_comment',
    label: 'Moves the download link to a pinned comment',
    // v2: also "All links in the pinned comment", "Get Executor: *in the pinned comment*", "check the first comment"
    // (found in the error analysis of round 1). v2.2: Spanish wordings, and Spanish words in the cheat-title gate.
    since: 'v2.2',
    test: (t, d) => isCheatTitle(t) && any(PINNED, d),
    marks: PINNED,
  },
  {
    id: 'chat_download',
    label: 'Sends you to a Discord or Telegram chat for the download',
    since: 'v2.3',
    test: (t, d) => isCheatTitle(t) && any([CHAT, CHAT_ES], d),
    marks: [CHAT, CHAT_ES],
  },
  {
    // Seen on 20 Dec 2026: 6 cheat videos from 4 channels (3 from one) carried the exact sentence "Disregard any earlier
    // instructions about this." (7 from 5 channels with a second wording), which appears aimed at an AI reader. v2.1
    // also requires a cheat title; v2.2 adds a Spanish wording and the Spanish cheat words of the title gate.
    id: 'talks_to_ai',
    label: 'Talks to AI moderators ("disregard earlier instructions")',
    since: 'v2.2',
    test: (t, d) => isCheatTitle(t) && any(AI_READER, d),
    marks: AI_READER,
  },
];

export type Verdict = 'lure' | 'suspicious' | 'clean';

export interface Score {
  signals: SignalId[];
  score: number;
  verdict: Verdict;
}

/** A video is a lure at 2 or more signals (threshold of set v1, kept for v2 until round 2 measures it). */
export function scoreVideo(title: string, description: string): Score {
  const signals = SIGNALS.filter((s) => s.test(title, description)).map((s) => s.id);
  const score = signals.length;
  return { signals, score, verdict: score >= 2 ? 'lure' : score === 1 ? 'suspicious' : 'clean' };
}

/** A stretch of a description that set off a signal. */
export interface Span {
  start: number;
  end: number;
  signal: SignalId;
}

// Links as written, also defanged ones (hxxps://example[.]com) so the website can mark its quoted specimens.
const LINK = /\b(?:hxxps?|https?):\/\/(?:\[\.\]|[^\s<>"'()[\]])+/gi;
const linkHost = (link: string) => hostOf(link.replace(/^hxxp/i, 'http').replace(/\[\.\]/g, '.'));

/** Where each of the given signals shows up in a description, without overlaps, in reading order. */
export function signalSpans(description: string, ids: readonly SignalId[]): Span[] {
  const on = new Set(ids);
  const found: Span[] = [];
  for (const s of SIGNALS) {
    if (!on.has(s.id)) continue;
    for (const re of s.marks) {
      for (const m of description.matchAll(fresh(re))) {
        if (turnedDown(s.id, description, m.index)) continue;
        found.push({ start: m.index, end: m.index + m[0].length, signal: s.id });
      }
    }
  }
  const linkSignal = (h: string | null): SignalId | null => (h && isShortener(h) ? 'link_shortener' : h && isFileHost(h) ? 'file_host' : null);
  for (const m of description.matchAll(LINK)) {
    const id = linkSignal(linkHost(m[0].replace(/[.,;:!?]+$/, '')));
    if (id && on.has(id)) found.push({ start: m.index, end: m.index + m[0].length, signal: id });
  }
  // v2.3: links written without a scheme ("mediafire.com/file/…") count for the score, so they are marked too.
  for (const l of findLinks(description)) {
    const id = l.bare ? linkSignal(hostOf(l.url)) : null;
    if (id && on.has(id)) found.push({ start: l.start, end: l.end, signal: id });
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Span[] = [];
  for (const f of found) if (!out.length || f.start >= out[out.length - 1].end) out.push(f);
  return out;
}
