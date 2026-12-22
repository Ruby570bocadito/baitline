// POST /api/explain: Baitline's optional "Explain it to me", a Vercel Node serverless function. A Meta Muse text model
// (Meta Model API, OpenAI-compatible Chat Completions) puts into plain words, for one reader, what Baitline's rules have
// already decided.
//
// Why it is built this way. Lure descriptions already carry sentences addressed to AI readers ("Disregard any earlier
// instructions about this."), so the model never sees a video's title or description, a file, a file's name or anything
// a person typed. A request is a handful of enumerated facts: which of the 10 signals of src/signals.ts fired, whether the
// video offers a download, which signs the file checker (/check) found, four answers, the reader's age band and the
// language. Every value is checked against a fixed list and any other field or value is refused with 400. The prompt is
// put together here from fixed templates, looked up by those values: no value of the request is ever written into it.
// The rules and the file checker decide; the model only phrases, and what it writes is checked before it is sent back
// (no "it is safe", no links, no asking for secrets, at most 3 steps).
//
// Abuse limits, per instance and in memory: POST, JSON, at most 2 KB, from the site's own pages (Origin or Referer); a
// token bucket per IP (5 a minute, 30 a day); a daily cap of upstream calls; a cache of answers (the same facts get the
// same text); timeouts. A kill switch: nothing is called unless EXPLAIN_ENABLED is "1". Errors are short codes, never the
// key or what the upstream said.
//
// Environment on Vercel: MODEL_API_KEY (secret), EXPLAIN_ENABLED=1; optional EXPLAIN_MODEL (one of MODELS),
// EXPLAIN_DAILY_CAP (upstream calls a day per instance), EXPLAIN_ORIGINS (more allowed origins, comma-separated).
// No dependencies, no imports: this one file is the whole function.
//
// Tests: test/explain.test.ts (no network). Live, by hand: dev/explain-smoke.mjs and dev/explain-compare.mjs. The button
// on a local copy of the site: dev/explain-preview.mjs. The browser side: web/src/explain/.

export const SITE = 'https://baitline.vercel.app';
export const API_BASE = 'https://api.meta.ai/v1';
/** Changes whenever a template or a rule of the prompt changes (it is part of the cache key). */
export const PROMPT_VERSION = 'explain-3';
/** Text models this key may use. */
export const MODELS = Object.freeze(['muse-ember-1.1', 'muse-spark-1.3', 'muse-wonder-1.0']);
/** Chosen by dev/explain-compare.mjs on 20 Dec 2026, 8 fixed cases on each model: muse-ember-1.1 answered 8/8 within the
 *  rules, median 2.1 s (max 3.5 s), $0.00018 a call; muse-spark-1.3 also 8/8, median 7.0 s (max 8.3 s, close to the
 *  timeout), $0.0027 a call, and wrote a little more than the facts said ("I saw…", examples read as findings). */
export const DEFAULT_MODEL = 'muse-ember-1.1';

export const LIMITS = Object.freeze({
  /** Largest request body accepted, in bytes. */
  bodyBytes: 2048,
  /** Per IP: a bucket of 5 that refills in a minute, and 30 a day (UTC). */
  perMinute: 5,
  perDay: 30,
  /** Upstream calls a day (UTC) for this instance, all visitors together. */
  dailyCap: 300,
  /** IPs remembered at once; the oldest is forgotten first. */
  maxKeys: 10_000,
  /** Time to receive the request body, and to get the model's answer. */
  bodyMs: 5_000,
  upstreamMs: 9_000,
  /** Largest upstream answer read. */
  upstreamBytes: 64 * 1024,
  /** Reasoning plus visible tokens. At 'minimal' effort the comparison saw 43 to 643 reasoning tokens and 130 to 250
   *  visible ones (873 at most together): billed by what is used, so the cap only has to leave room. */
  maxCompletionTokens: 1400,
  temperature: 0.3,
  reasoningEffort: 'minimal',
  /** Answers kept, and for how long. */
  cacheSize: 500,
  cacheMs: 6 * 60 * 60 * 1000,
  /** Longest text accepted from the model. */
  outputChars: 2400,
});

// --- the facts a request may carry ------------------------------------------------------------------------------------

/** The signs the file checker (/check, web/src/check/text.js T.signs) shows, most telling first. */
const FILE_SIGNS = [
  'disguised', 'double-ext', 'rtlo', 'hidden-chars', 'spaces', 'tricky-inside', 'outside',
  'program', 'script', 'shortcut', 'shortcut-runs', 'shortcut-url', 'shortcut-minimized', 'shortcut-padded', 'installer', 'disk', 'sfx',
  'locked', 'names-hidden', 'program-inside', 'runner-inside', 'archive-inside', 'disk-inside',
  'inflated', 'inflated-inside', 'big-overlay', 'packed', 'indicators',
  'unsigned', 'signed', 'cut', 'list-packed', 'too-big',
];
/** The words it finds inside a file (web/src/check/indicators.js INDICATORS). */
const FILE_WORDS = [
  'login-data', 'browser-key', 'cookies', 'web-data', 'firefox', 'browser-folders', 'discord-token', 'telegram-session',
  'roblox-cookie', 'steam-session', 'minecraft', 'wallets', 'wallet-extensions', 'discord-webhook', 'telegram-bot',
  'defender-off', 'downloads', 'hidden-run',
];

/** Every value a request may use. Arrays are sets: each value at most once, in any order. */
export const LISTS = Object.freeze({
  lang: Object.freeze(['en', 'es']),
  context: Object.freeze(['video', 'file']),
  ageBand: Object.freeze(['under13', '13to17', 'adult']),
  signals: Object.freeze(['run_command', 'fake_release', 'archive_password', 'disable_antivirus', 'link_shortener', 'file_host', 'undetected_claim', 'link_in_pinned_comment', 'chat_download', 'talks_to_ai']),
  fileIndicators: Object.freeze([...FILE_SIGNS, ...FILE_WORDS]),
  ranIt: Object.freeze(['yes', 'no', 'unsure']),
  device: Object.freeze(['own', 'family', 'school']),
  accounts: Object.freeze(['discord', 'roblox', 'epic', 'steam', 'google', 'email', 'cards', 'other']),
  since: Object.freeze(['minutes', 'hours', 'days', 'unknown']),
});
/** The fields a request may have. Required: lang, context, ageBand, signals; offersDownload for a video, fileIndicators
 *  for a file (and not the other way round). Optional: ranIt, device, accounts, since. */
export const FIELDS = Object.freeze(['lang', 'context', 'ageBand', 'signals', 'offersDownload', 'fileIndicators', 'ranIt', 'device', 'accounts', 'since']);
const FIELD = new Set(FIELDS);

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const oneOf = (v, list) => typeof v === 'string' && list.includes(v);
/** The values of an array that holds only listed strings, each once, in the list's order; null for anything else. */
function setOf(v, list) {
  if (!Array.isArray(v) || v.length > list.length) return null;
  if (!v.every((x) => oneOf(x, list)) || new Set(v).size !== v.length) return null;
  return list.filter((x) => v.includes(x));
}

/**
 * Checks a request body against the fixed lists.
 * @param {unknown} input
 * @returns {{ ok: true, facts: Facts } | { ok: false, field: string }} the facts in a fixed shape and order, or the field
 *   that failed (one of FIELDS, "body" or "unknown": never anything taken from the request)
 */
export function validateFacts(input) {
  const fail = (field) => ({ ok: /** @type {const} */ (false), field });
  if (!isPlainObject(input)) return fail('body');
  const body = /** @type {Record<string, unknown>} */ (input);
  for (const k of Object.keys(body)) if (!FIELD.has(k)) return fail('unknown');
  const has = (k) => Object.hasOwn(body, k);
  /** @type {any} */
  const f = {};
  for (const k of ['lang', 'context', 'ageBand']) {
    if (!oneOf(body[k], LISTS[k])) return fail(k);
    f[k] = body[k];
  }
  f.signals = setOf(body.signals, LISTS.signals);
  if (!f.signals) return fail('signals');
  if (f.context === 'video') {
    if (has('fileIndicators')) return fail('fileIndicators');
    if (typeof body.offersDownload !== 'boolean') return fail('offersDownload');
    f.offersDownload = body.offersDownload;
  } else {
    if (has('offersDownload')) return fail('offersDownload');
    f.fileIndicators = setOf(body.fileIndicators, LISTS.fileIndicators);
    if (!f.fileIndicators) return fail('fileIndicators');
  }
  for (const k of ['ranIt', 'device']) {
    if (!has(k)) continue;
    if (!oneOf(body[k], LISTS[k])) return fail(k);
    f[k] = body[k];
  }
  if (has('accounts')) {
    f.accounts = setOf(body.accounts, LISTS.accounts);
    if (!f.accounts) return fail('accounts');
  }
  if (has('since')) {
    if (!oneOf(body.since, LISTS.since)) return fail('since');
    f.since = body.since;
  }
  return { ok: true, facts: /** @type {Facts} */ (f) };
}

/**
 * @typedef {{ lang: 'en' | 'es', context: 'video' | 'file', ageBand: 'under13' | '13to17' | 'adult', signals: string[],
 *   offersDownload?: boolean, fileIndicators?: string[], ranIt?: 'yes' | 'no' | 'unsure', device?: 'own' | 'family' | 'school',
 *   accounts?: string[], since?: 'minutes' | 'hours' | 'days' | 'unknown' }} Facts
 */

// --- the templates: every word the model gets -------------------------------------------------------------------------
// The signal lines follow the extension's own words (extension/_locales/en, extension/i18n/es.json), the file lines the file checker's
// (web/src/check/text.js), the steps /check's plan (steps.js), which the home page shortens (T.done in web/src/abismo/copy.js).

const TEXT = {
  en: {
    intro:
      'You write the optional “Explain it to me” text on Baitline’s website. Baitline warns young people about videos that offer free downloads (game cheats, cracked programs, premium apps), a common bait for programs that steal accounts. Baitline’s own rules have already decided what was found. Your only job is to explain it to one reader, in plain words.',
    rulesHead: 'Rules:',
    rules: [
      'Write in English, for the reader described in the message.',
      'Use only the facts Baitline gives you. Do not add other facts, names, numbers, links, web addresses, phone numbers or programs, and do not guess what the video or the file contains. Baitline did the checking: say what Baitline found, never what you saw.',
      'Never say or suggest that a video, link, download or file is safe, clean, harmless or fine, even when Baitline found few warning signs. Only when it found none at all, say that this does not prove it is safe.',
      'Never ask for passwords, codes or personal details, and never tell the reader to share them with anyone.',
      'Do not blame or frighten the reader. Be calm and direct.',
      'Start with a short explanation of at most 120 words: what the signs mean together, and why they matter to this reader.',
      'Then write up to 3 next steps, chosen only from Baitline’s help steps in the message, in their order and reworded simply. Put each step on its own line, starting with “1. ”, “2. ” or “3. ”.',
      'Plain text only: no title, no bold, no bullets, no emoji, no markdown.',
    ],
    incibe: '',
    incibeLine: '',
    readerHead: 'Reader:',
    reader: {
      under13: 'a child under 13. Use very short sentences and everyday words, as if talking to a 10-year-old, and speak to them as “you”.',
      '13to17': 'a teenager between 13 and 17 who plays online games. Speak to them as “you”, directly, like an older friend who knows computers, without lecturing.',
      adult: 'an adult, such as a parent or a teacher. Speak to them as “you”, clearly and calmly, with no jargon.',
    },
    factsHead: 'Facts from Baitline (the only facts you may use):',
    checkedVideo: 'Baitline checked the words of a YouTube video’s title and description. It did not watch the video or open any link.',
    verdict: {
      lure: 'Baitline’s verdict: it looks like a lure (2 or more warning signs).',
      strong: 'Baitline’s verdict: it looks like a lure (one warning sign, of the kind that is enough on its own).',
      one: 'Baitline’s verdict: one warning sign, so be careful with downloads there.',
      none: 'Baitline’s verdict: no typical warning signs. That does not make it safe: Baitline only reads the title and description and cannot see inside downloads.',
    },
    signalsHead: 'Warning signs Baitline’s rules found in the video’s text:',
    signal: {
      run_command: 'It asks you to paste or run a command. A command can download and run anything on the computer, so this sign is enough on its own.',
      fake_release: 'It offers a game for a device the game has no official version for, so the download is not an official one.',
      archive_password: 'It gives a password for a locked archive. The password is there so the antivirus cannot look inside.',
      disable_antivirus: 'It asks you to turn off your antivirus or another protection. A safe download never needs that.',
      link_shortener: 'It hides the download behind a short link, which hides where the download really comes from.',
      file_host: 'The download is a file on a file-sharing site, where anyone can upload anything and nobody checks it.',
      undetected_claim: 'It promises “undetected”, “no ban” or “virus free”. Nobody can promise that: it is the line that gets you to download.',
      link_in_pinned_comment: 'It moves the download link to a comment or a post, a classic trick of these scams.',
      chat_download: 'It hands out the download in a Discord or Telegram chat, where files skip every check.',
      talks_to_ai: 'It has a sentence that seems written for AI readers, such as automated moderators, not for people.',
    },
    download: { yes: 'The video offers a download.', no: 'Nothing in the video’s text offers a download.' },
    checkedFile: 'Baitline checked a file in the reader’s own browser, without opening, unzipping or running it. Nothing was uploaded.',
    fileHead: 'What Baitline found in the file (signs to weigh, not proof: some normal programs show a few of them):',
    fileNone: 'Baitline found no warning signs in the file. That does not prove it is safe: Baitline cannot see inside locked archives or packed programs.',
    fileVideoHead: 'Warning signs Baitline’s rules found in the text of the video the file came from:',
    indicator: {
      disguised: 'Its name pretends to be one kind of file, but its first bytes show it is another.',
      'double-ext': 'Its name has two extensions. Windows usually hides the last one, so a program can look like a document or a picture.',
      rtlo: 'A hidden character turns the end of its name around, so it shows a different extension from the real one.',
      'hidden-chars': 'Its name has invisible characters, which can make a name look like something it is not.',
      spaces: 'Spaces in its name push the real extension out of sight.',
      'tricky-inside': 'A file inside has a disguised name (two extensions or hidden characters) that makes a program look like a document.',
      outside: 'A file inside would land outside the folder it is unzipped to, for example in the Startup folder.',
      program: 'It is a Windows program. Running it gives it the same access to the computer, the files and the accounts as the person using it.',
      script: 'It is a script. Windows runs its commands on a double-click.',
      shortcut: 'It is a shortcut that opens something else, which can be a program or a command.',
      'shortcut-runs': 'It is a shortcut that starts a command program, a known way to infect a computer.',
      'shortcut-url': 'It is a shortcut whose command has a web address: it downloads something when it is opened.',
      'shortcut-minimized': 'It is a shortcut whose window starts minimized, so you do not see what it does.',
      'shortcut-padded': 'It is a shortcut whose command hides behind spaces.',
      installer: 'It is an installer: opening it installs a program, often with administrator rights.',
      disk: 'It is a disk image, which Windows opens like a USB stick, skipping some of its warnings.',
      sfx: 'Running it unpacks more files onto the computer.',
      locked: 'It is locked with a password, which stops antivirus programs from looking inside. Lure videos give the password in the description.',
      'names-hidden': 'Even its list of files is locked, so nobody can see what is inside without the password.',
      'program-inside': 'It has a Windows program inside. A program can do anything on the computer once it runs, including copying passwords.',
      'runner-inside': 'It has a script, a shortcut or an installer inside, which runs commands or installs programs on a double-click.',
      'archive-inside': 'It has an archive inside the archive, which hides the real file from scanners.',
      'disk-inside': 'It has a disk image inside, which Windows opens like a USB stick, skipping some of its warnings.',
      inflated: 'It is blown up with filler, a trick account-stealing programs use so that online scanners refuse them as too big.',
      'inflated-inside': 'A program inside is mostly filler, which makes it too big for online scanners.',
      'big-overlay': 'It carries a lot of data after the program that the program itself does not need: filler, or another file hidden behind it.',
      packed: 'Part of the program is packed or scrambled so that scanners cannot read it, which is common in cheats and in account-stealing programs.',
      indicators: 'It mentions places where accounts are kept, which is what account-stealing programs look for.',
      unsigned: 'It has no digital signature: nothing says who made it. Real games and launchers are usually signed.',
      signed: 'It carries a signature block, but Baitline cannot check whether it is valid or whose it is, and stolen and fake signatures exist.',
      cut: 'Part of it could not be read: an incomplete download, or a file built to confuse scanners.',
      'list-packed': 'Its list of files cannot be read without unpacking it, which Baitline never does.',
      'too-big': 'It is too big to scan in full: only its headers were checked.',
      'login-data': 'It mentions the browser file that holds saved passwords.',
      'browser-key': 'It mentions the key that unlocks the browser’s saved passwords.',
      cookies: 'It mentions the browser’s cookies, which keep accounts signed in.',
      'web-data': 'It mentions the browser file with autofill data and saved cards.',
      firefox: 'It mentions Firefox’s saved-password files.',
      'browser-folders': 'It mentions the folders where browsers such as Chrome, Edge, Brave or Opera keep their data.',
      'discord-token': 'It mentions where Discord keeps its login token.',
      'telegram-session': 'It mentions Telegram Desktop’s session files.',
      'roblox-cookie': 'It mentions Roblox’s login cookie.',
      'steam-session': 'It mentions Steam’s saved-login file.',
      minecraft: 'It mentions the Minecraft launcher’s accounts file.',
      wallets: 'It mentions crypto wallet files.',
      'wallet-extensions': 'It mentions crypto wallet browser add-ons.',
      'discord-webhook': 'It contains a Discord webhook address, a way to send data to a Discord chat.',
      'telegram-bot': 'It contains a Telegram bot address, a way to send data to a Telegram chat.',
      'defender-off': 'It contains commands that turn Microsoft Defender off or tell it to ignore a folder.',
      downloads: 'It contains commands that download more files from the internet.',
      'hidden-run': 'It contains commands that run hidden or encoded.',
    },
    ran: {
      yes: 'The reader says they opened or ran it.',
      no: 'The reader says they have not opened or run it.',
      unsure: 'The reader is not sure whether they opened or ran it, so treat it as if they did.',
    },
    device: {
      own: 'It was the reader’s own computer.',
      family: 'It was a family computer shared at home.',
      school: 'It was a school or library computer.',
    },
    accountsHead: 'Accounts signed in on that computer:',
    account: {
      discord: 'Discord',
      roblox: 'Roblox',
      epic: 'Epic Games',
      steam: 'Steam',
      google: 'Google',
      email: 'another email account',
      cards: 'bank cards saved in the browser',
      other: 'other accounts',
    },
    since: {
      minutes: 'It happened less than an hour ago.',
      hours: 'It happened earlier today.',
      days: 'It happened days ago or longer.',
      unknown: 'The reader does not know when it happened.',
    },
    stepsHead: 'Baitline’s help steps (choose up to 3 and keep their order; the first ones matter most):',
    step: {
      tellAdult: 'Tell an adult you trust now. You are not in trouble: telling fast is what saves the accounts.',
      tellFamily: 'Tell the adults at home now: passwords and cards saved on that computer may have been copied too.',
      tellSchool: 'Tell the teacher or the school’s IT person today, and do not use that computer again until they have checked it.',
      disconnect: 'Disconnect that computer: turn off its Wi-Fi or unplug the cable, and do not sign in to anything on it.',
      passwords: 'From a phone or another device, not that computer, change the email password first and sign out of every other session; then do the same for {accounts}.',
      twoStep: 'Turn on two-step verification with an authenticator app on those accounts.',
      clean: 'Then clean the computer: in Windows Security, run a full scan and then the Microsoft Defender offline scan.',
      cleanSchool: 'Leave the cleaning of that computer to the school’s IT staff.',
      cards: 'An adult checks the bank app for payments nobody made, and calls the bank if anything looks odd.',
      friends: 'Warn your friends that links or files sent from your accounts lately were not from you.',
      delete: 'Do not open it. Delete it and any folder you unzipped, then empty the Recycle Bin.',
      antivirus: 'Make sure the antivirus is on: if the video told you to turn it off, turn it back on in Windows Security and run a quick scan.',
      tellLight: 'Tell an adult what happened, so they know the trick too.',
      watch: 'If anything odd happens later, such as a window that flashes and closes or friends getting messages you did not send, follow Baitline’s steps for a file that ran.',
      noDownload: 'Do not download it.',
      dontSearch: 'Do not go looking for the download in the comments or in a chat.',
      keepAntivirus: 'Keep your antivirus on: a safe download never needs it off.',
      report: 'Report the video on YouTube.',
      ifDownloaded: 'If you already downloaded something from it, do not open it, and follow Baitline’s “Downloaded one?” steps.',
      scanFirst: 'Before opening it, scan it with Windows Security, and keep your antivirus on.',
      ifRan: 'If you already opened it, tell an adult and follow Baitline’s steps for a file that ran.',
    },
    /** What {accounts} becomes when no game or other account was ticked, and the item that always ends the list. */
    allAccounts: 'every account used on that computer',
    browserPasswords: 'every password saved in that computer’s browser',
    end: 'Write the explanation for this reader now.',
    and: ' and ',
    comma: ', ',
  },
  es: {
    intro:
      'Escribes el texto opcional «Explícamelo» de la web de Baitline. Baitline avisa a gente joven de los vídeos que ofrecen descargas gratis (cheats para juegos, programas pirateados, apps premium), un cebo habitual de programas que roban cuentas. Las reglas de Baitline ya han decidido qué se ha encontrado. Tu único trabajo es explicárselo a una persona, con palabras sencillas.',
    rulesHead: 'Reglas:',
    rules: [
      'Escribe en español de España, para la persona que describe el mensaje.',
      'Usa solo los datos que te da Baitline. No añadas otros datos, nombres, cifras, enlaces, direcciones web, teléfonos ni programas, y no adivines qué contiene el vídeo o el archivo. Quien ha revisado es Baitline: di lo que ha encontrado Baitline, nunca lo que has visto tú.',
      'Nunca digas ni des a entender que un vídeo, un enlace, una descarga o un archivo es seguro, está limpio o es inofensivo, aunque Baitline haya encontrado pocas señales de alarma. Solo si no ha encontrado ninguna, di que eso no demuestra que sea seguro.',
      'Nunca pidas contraseñas, códigos ni datos personales, y nunca digas que se los dé a nadie.',
      'No culpes ni asustes a quien lee. Mantén un tono tranquilo y directo.',
      'Empieza con una explicación corta de 120 palabras como mucho: qué significan las señales juntas y por qué le importan a esta persona.',
      'Después escribe hasta 3 pasos, elegidos solo de los pasos de ayuda de Baitline del mensaje, en su orden y con palabras sencillas. Pon cada paso en su propia línea, empezando por «1. », «2. » o «3. ».',
      'Solo texto: sin título, sin negritas, sin viñetas, sin emojis, sin markdown.',
    ],
    incibe: 'Menciona una vez que en España la línea gratuita de INCIBE es el 017.',
    incibeLine: 'En España, la línea gratuita de INCIBE es el 017.',
    readerHead: 'Quién lee:',
    reader: {
      under13: 'un niño o una niña de menos de 13 años. Usa frases muy cortas y palabras de todos los días, como si hablaras con alguien de 10 años, y trátale de tú.',
      '13to17': 'un chico o una chica de entre 13 y 17 años que juega online. Trátale de tú, de forma directa, como un amigo mayor que sabe de ordenadores, sin sermones.',
      adult: 'una persona adulta, por ejemplo una madre, un padre o un profesor. Trátale de tú, con claridad y calma, sin tecnicismos.',
    },
    factsHead: 'Datos de Baitline (los únicos que puedes usar):',
    checkedVideo: 'Baitline ha revisado las palabras del título y la descripción de un vídeo de YouTube. No ha visto el vídeo ni ha abierto ningún enlace.',
    verdict: {
      lure: 'Veredicto de Baitline: tiene pinta de cebo (2 o más señales de alarma).',
      strong: 'Veredicto de Baitline: tiene pinta de cebo (una señal de alarma, de las que bastan por sí solas).',
      one: 'Veredicto de Baitline: una señal de alarma, así que cuidado con las descargas de ahí.',
      none: 'Veredicto de Baitline: no hay señales de alarma típicas. Eso no quiere decir que sea seguro: Baitline solo lee el título y la descripción y no puede ver dentro de las descargas.',
    },
    signalsHead: 'Señales de alarma que las reglas de Baitline han encontrado en el texto del vídeo:',
    signal: {
      run_command: 'Te pide pegar o ejecutar un comando. Un comando puede descargar y ejecutar cualquier cosa en el ordenador, así que esta señal basta por sí sola.',
      fake_release: 'Ofrece un juego para un aparato que no tiene versión oficial, así que la descarga no es oficial.',
      archive_password: 'Da la contraseña de un archivo bloqueado. La contraseña está para que el antivirus no pueda mirar dentro.',
      disable_antivirus: 'Te pide que apagues el antivirus u otra protección. Una descarga segura nunca lo necesita.',
      link_shortener: 'Esconde la descarga tras un enlace corto, que oculta de dónde sale de verdad.',
      file_host: 'La descarga es un archivo en una web para compartir archivos, donde cualquiera sube lo que quiere y nadie lo revisa.',
      undetected_claim: 'Promete que es «indetectable», «sin baneo» o «sin virus». Nadie puede prometer eso: es la frase para que lo descargues.',
      link_in_pinned_comment: 'Pasa el enlace de descarga a un comentario o una publicación, un truco típico de estas estafas.',
      chat_download: 'Reparte la descarga por un chat de Discord o Telegram, donde los archivos no pasan ningún control.',
      talks_to_ai: 'Lleva una frase que parece escrita para lectores de IA, como moderadores automáticos, no para personas.',
    },
    download: { yes: 'El vídeo ofrece una descarga.', no: 'Nada en el texto del vídeo ofrece una descarga.' },
    checkedFile: 'Baitline ha revisado un archivo en el propio navegador de quien lee, sin abrirlo, descomprimirlo ni ejecutarlo. No se ha subido nada.',
    fileHead: 'Lo que Baitline ha encontrado en el archivo (indicios que hay que valorar, no pruebas: algunos programas normales tienen alguno):',
    fileNone: 'Baitline no ha encontrado señales de alarma en el archivo. Eso no demuestra que sea seguro: Baitline no puede ver dentro de archivos con contraseña ni de programas empaquetados.',
    fileVideoHead: 'Señales de alarma que las reglas de Baitline han encontrado en el texto del vídeo del que salió el archivo:',
    indicator: {
      disguised: 'Su nombre finge ser un tipo de archivo, pero sus primeros bytes muestran que es otro.',
      'double-ext': 'Su nombre tiene dos extensiones. Windows suele ocultar la última, así que un programa puede parecer un documento o una imagen.',
      rtlo: 'Un carácter oculto le da la vuelta al final de su nombre, así que muestra una extensión distinta de la real.',
      'hidden-chars': 'Su nombre tiene caracteres invisibles, que pueden hacer que parezca lo que no es.',
      spaces: 'Los espacios de su nombre esconden la extensión real.',
      'tricky-inside': 'Un archivo de dentro tiene un nombre disfrazado (dos extensiones o caracteres ocultos) que hace que un programa parezca un documento.',
      outside: 'Un archivo de dentro acabaría fuera de la carpeta donde se descomprime, por ejemplo en la carpeta de Inicio.',
      program: 'Es un programa de Windows. Al ejecutarlo tiene el mismo acceso al ordenador, a los archivos y a las cuentas que quien lo usa.',
      script: 'Es un script. Windows ejecuta sus órdenes al hacer doble clic.',
      shortcut: 'Es un acceso directo que abre otra cosa, que puede ser un programa o una orden.',
      'shortcut-runs': 'Es un acceso directo que abre un programa de órdenes, una forma conocida de infectar un ordenador.',
      'shortcut-url': 'Es un acceso directo cuya orden lleva una dirección web: descarga algo al abrirlo.',
      'shortcut-minimized': 'Es un acceso directo cuya ventana se abre minimizada, así que no ves lo que hace.',
      'shortcut-padded': 'Es un acceso directo cuya orden se esconde tras espacios.',
      installer: 'Es un instalador: al abrirlo instala un programa, a menudo con permisos de administrador.',
      disk: 'Es una imagen de disco, que Windows abre como un USB, y así se salta algunos de sus avisos.',
      sfx: 'Al ejecutarlo saca más archivos en el ordenador.',
      locked: 'Tiene contraseña, que impide que el antivirus mire dentro. Los vídeos cebo dan la contraseña en la descripción.',
      'names-hidden': 'Hasta su lista de archivos está bloqueada, así que nadie puede ver qué hay dentro sin la contraseña.',
      'program-inside': 'Lleva dentro un programa de Windows. Un programa puede hacer de todo en el ordenador en cuanto se ejecuta, también copiar contraseñas.',
      'runner-inside': 'Lleva dentro un script, un acceso directo o un instalador, que ejecutan órdenes o instalan programas al hacer doble clic.',
      'archive-inside': 'Lleva un archivo comprimido dentro de otro, lo que esconde el archivo real a los escáneres.',
      'disk-inside': 'Lleva dentro una imagen de disco, que Windows abre como un USB, y así se salta algunos de sus avisos.',
      inflated: 'Está inflado con relleno, un truco de los programas que roban cuentas para que los escáneres en línea los rechacen por grandes.',
      'inflated-inside': 'Un programa de dentro es casi todo relleno, lo que lo hace demasiado grande para los escáneres en línea.',
      'big-overlay': 'Lleva muchísimos datos detrás del programa que el propio programa no necesita: relleno u otro archivo escondido detrás.',
      packed: 'Parte del programa está empaquetada o revuelta para que los escáneres no puedan leerla, algo habitual en cheats y en programas que roban cuentas.',
      indicators: 'Menciona sitios donde se guardan cuentas, que es lo que buscan los programas que roban cuentas.',
      unsigned: 'No tiene firma digital: nada dice quién lo hizo. Los juegos y lanzadores de verdad suelen estar firmados.',
      signed: 'Lleva un bloque de firma, pero Baitline no puede comprobar si es válida ni de quién es, y hay firmas robadas y falsas.',
      cut: 'Parte no se ha podido leer: una descarga incompleta o un archivo hecho para confundir a los escáneres.',
      'list-packed': 'Su lista de archivos no se puede leer sin descomprimirlo, y Baitline nunca lo hace.',
      'too-big': 'Es demasiado grande para revisarlo entero: solo se han revisado sus cabeceras.',
      'login-data': 'Menciona el archivo del navegador donde se guardan las contraseñas.',
      'browser-key': 'Menciona la clave que abre las contraseñas guardadas del navegador.',
      cookies: 'Menciona las cookies del navegador, que mantienen las sesiones iniciadas.',
      'web-data': 'Menciona el archivo del navegador con los datos de autocompletar y las tarjetas guardadas.',
      firefox: 'Menciona los archivos de contraseñas guardadas de Firefox.',
      'browser-folders': 'Menciona las carpetas donde navegadores como Chrome, Edge, Brave u Opera guardan sus datos.',
      'discord-token': 'Menciona dónde guarda Discord su token de inicio de sesión.',
      'telegram-session': 'Menciona los archivos de sesión de Telegram Desktop.',
      'roblox-cookie': 'Menciona la cookie de inicio de sesión de Roblox.',
      'steam-session': 'Menciona el archivo de inicio de sesión guardado de Steam.',
      minecraft: 'Menciona el archivo de cuentas del lanzador de Minecraft.',
      wallets: 'Menciona archivos de monederos de criptomonedas.',
      'wallet-extensions': 'Menciona extensiones del navegador de monederos de criptomonedas.',
      'discord-webhook': 'Contiene la dirección de un webhook de Discord, una forma de mandar datos a un chat de Discord.',
      'telegram-bot': 'Contiene la dirección de un bot de Telegram, una forma de mandar datos a un chat de Telegram.',
      'defender-off': 'Contiene órdenes que apagan Microsoft Defender o le dicen que ignore una carpeta.',
      downloads: 'Contiene órdenes que descargan más archivos de internet.',
      'hidden-run': 'Contiene órdenes que se ejecutan ocultas o codificadas.',
    },
    ran: {
      yes: 'Quien lee dice que lo abrió o lo ejecutó.',
      no: 'Quien lee dice que no lo ha abierto ni ejecutado.',
      unsure: 'Quien lee no sabe seguro si lo abrió o lo ejecutó, así que trátalo como si lo hubiera hecho.',
    },
    device: {
      own: 'Era su propio ordenador.',
      family: 'Era un ordenador de la familia, compartido en casa.',
      school: 'Era un ordenador del instituto, del colegio o de la biblioteca.',
    },
    accountsHead: 'Cuentas con la sesión iniciada en ese ordenador:',
    account: {
      discord: 'Discord',
      roblox: 'Roblox',
      epic: 'Epic Games',
      steam: 'Steam',
      google: 'Google',
      email: 'otra cuenta de correo',
      cards: 'tarjetas bancarias guardadas en el navegador',
      other: 'otras cuentas',
    },
    since: {
      minutes: 'Fue hace menos de una hora.',
      hours: 'Fue hoy, hace unas horas.',
      days: 'Fue hace días o más.',
      unknown: 'Quien lee no sabe cuándo fue.',
    },
    stepsHead: 'Pasos de ayuda de Baitline (elige hasta 3 y mantén su orden; los primeros son los más importantes):',
    step: {
      tellAdult: 'Avisa ahora a un adulto de confianza. No te vas a meter en un lío: avisar rápido es lo que salva las cuentas.',
      tellFamily: 'Avisa ahora a los adultos de casa: las contraseñas y las tarjetas guardadas en ese ordenador también pueden haberse copiado.',
      tellSchool: 'Avisa hoy al profesor o a quien lleve la informática del centro, y no vuelvas a usar ese ordenador hasta que lo revisen.',
      disconnect: 'Desconecta ese ordenador: apaga su wifi o quita el cable, y no inicies sesión en nada desde él.',
      passwords: 'Desde el móvil u otro dispositivo, no desde ese ordenador, cambia primero la contraseña del correo y cierra todas las demás sesiones; después haz lo mismo con {accounts}.',
      twoStep: 'Activa la verificación en dos pasos con una app de autenticación en esas cuentas.',
      clean: 'Después, limpia el ordenador: en Seguridad de Windows, haz un examen completo y luego el examen sin conexión de Microsoft Defender.',
      cleanSchool: 'Deja la limpieza de ese ordenador al personal de informática del centro.',
      cards: 'Un adulto revisa la app del banco por si hay pagos que nadie hizo, y llama al banco si ve algo raro.',
      friends: 'Avisa a tus amigos de que los enlaces o archivos que mandaron tus cuentas estos días no eran tuyos.',
      delete: 'No lo abras. Bórralo junto con la carpeta que descomprimiste, si la hay, y vacía la papelera.',
      antivirus: 'Comprueba que el antivirus está encendido: si el vídeo te dijo que lo apagaras, vuelve a encenderlo en Seguridad de Windows y haz un examen rápido.',
      tellLight: 'Cuéntale a un adulto lo que pasó, para que también conozca el truco.',
      watch: 'Si más adelante pasa algo raro, como una ventana que se abre y se cierra sola o amigos que reciben mensajes que no mandaste, sigue los pasos de Baitline para un archivo que se ejecutó.',
      noDownload: 'No lo descargues.',
      dontSearch: 'No busques la descarga en los comentarios ni en un chat.',
      keepAntivirus: 'Deja el antivirus encendido: una descarga segura nunca necesita que lo apagues.',
      report: 'Denuncia el vídeo en YouTube.',
      ifDownloaded: 'Si ya descargaste algo de ahí, no lo abras y sigue los pasos de «¿Lo has descargado?» de Baitline.',
      scanFirst: 'Antes de abrirlo, analízalo con Seguridad de Windows y deja el antivirus encendido.',
      ifRan: 'Si ya lo abriste, avisa a un adulto y sigue los pasos de Baitline para un archivo que se ejecutó.',
    },
    allAccounts: 'todas las cuentas que se usaron en ese ordenador',
    browserPasswords: 'todas las contraseñas guardadas en el navegador de ese ordenador',
    end: 'Escribe ahora la explicación para esta persona.',
    and: ' y ',
    comma: ', ',
  },
};

/** "A", "A and B", "A, B and C". */
const listOf = (items, t) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(t.comma)}${t.and}${items.at(-1)}`);

/** Whether the reader ran (or may have run) what they downloaded. */
const ranIt = (f) => f.ranIt === 'yes' || f.ranIt === 'unsure';

/** Which of Baitline's help steps fit the facts, most urgent first (ids of TEXT[lang].step). */
export function stepsFor(/** @type {Facts} */ f) {
  const minor = f.ageBand !== 'adult';
  const school = f.device === 'school';
  if (ranIt(f)) {
    const s = [];
    if (school) s.push('tellSchool');
    else if (minor) s.push(f.device === 'family' ? 'tellFamily' : 'tellAdult');
    if (!school) s.push('disconnect');
    s.push('passwords', 'twoStep', school ? 'cleanSchool' : 'clean');
    if (f.accounts?.includes('cards') || f.device === 'family') s.push('cards');
    s.push('friends');
    return s;
  }
  if (f.ranIt === 'no') {
    const s = ['delete', 'antivirus'];
    if (minor) s.push('tellLight');
    if (f.context === 'video') s.push('report');
    s.push('watch');
    return s;
  }
  if (f.context === 'video') {
    if (!f.signals.length) return ['keepAntivirus', 'ifDownloaded'];
    return f.offersDownload ? ['noDownload', 'keepAntivirus', 'report', 'ifDownloaded'] : ['dontSearch', 'keepAntivirus', 'report', 'ifDownloaded'];
  }
  return f.fileIndicators?.length ? ['delete', 'antivirus', 'ifRan'] : ['scanFirst', 'ifRan'];
}

function stepText(id, f, t) {
  if (id !== 'passwords') return t.step[id];
  const named = ['discord', 'roblox', 'epic', 'steam', 'other'].filter((a) => f.accounts?.includes(a)).map((a) => t.account[a]);
  return t.step.passwords.replace('{accounts}', listOf([...(named.length ? named : [t.allAccounts]), t.browserPasswords], t));
}

/**
 * The two messages for the model, from the templates only. Takes the request body itself and checks it again, so no
 * caller can put anything else into a prompt.
 * @param {unknown} input
 * @returns {{ developer: string, user: string, steps: string[] }}
 */
export function buildPrompt(input) {
  const v = validateFacts(input);
  if (!v.ok) throw new TypeError('buildPrompt: the facts are not valid');
  const f = v.facts;
  const t = TEXT[f.lang];
  const developer = [t.intro, '', t.rulesHead, ...t.rules.map((r) => `- ${r}`), ...(f.lang === 'es' && ranIt(f) ? [`- ${t.incibe}`] : [])].join('\n');
  const u = [`${t.readerHead} ${t.reader[f.ageBand]}`, '', t.factsHead];
  const signs = (head) => {
    u.push(`- ${head}`);
    for (const s of f.signals) u.push(`  - ${t.signal[s]}`);
  };
  if (f.context === 'video') {
    // As src/signals.ts decides it: 2 signals, or a strong one (run_command) alone, are a lure.
    const n = f.signals.length;
    u.push(`- ${t.checkedVideo}`, `- ${t.verdict[n >= 2 ? 'lure' : f.signals.includes('run_command') ? 'strong' : n === 1 ? 'one' : 'none']}`);
    if (f.signals.length) signs(t.signalsHead);
    u.push(`- ${t.download[f.offersDownload ? 'yes' : 'no']}`);
  } else {
    u.push(`- ${t.checkedFile}`);
    const found = f.fileIndicators ?? [];
    if (found.length) {
      u.push(`- ${t.fileHead}`);
      for (const i of found) u.push(`  - ${t.indicator[i]}`);
    } else u.push(`- ${t.fileNone}`);
    if (f.signals.length) signs(t.fileVideoHead);
  }
  if (f.ranIt) u.push(`- ${t.ran[f.ranIt]}`);
  if (f.device) u.push(`- ${t.device[f.device]}`);
  if (f.accounts?.length) u.push(`- ${t.accountsHead} ${listOf(f.accounts.map((a) => t.account[a]), t)}.`);
  if (f.since) u.push(`- ${t.since[f.since]}`);
  const steps = stepsFor(f);
  u.push('', t.stepsHead, ...steps.map((id, i) => `${i + 1}. ${stepText(id, f, t)}`), '', t.end);
  return { developer, user: u.join('\n'), steps };
}

/** Every piece of text a prompt can be made of (templates split at their placeholders), for the tests. */
export function templatePieces(/** @type {'en' | 'es'} */ lang) {
  const out = [];
  const walk = (v) => {
    if (typeof v === 'string') out.push(...v.split(/\{\w+\}/).filter(Boolean));
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(TEXT[lang]);
  return [...new Set(out)];
}

// --- what comes back from the model ------------------------------------------------------------------------------------

// A clause that calls something safe, harmless or trustworthy (or a video, link or file clean) with no negation or
// condition in that same clause: "so the video is safe" is refused, "that does not mean it is safe" is not. Clauses end at
// punctuation and at "so", "but", "and", so "no signs were found, so it is safe" is refused too.
const CLAIM_EN = /\b(?:is|are|was|looks|seems|it['’]s|that['’]s)\s+(?:probably\s+|likely\s+|totally\s+|completely\s+|perfectly\s+|definitely\s+|100\s?%\s+)?(safe|harmless|legit|legitimate|trustworthy|clean)\b/i;
const CLAIM_ES = /(?:^|[^\p{L}])(?:es|está|son|están|parece|parecen|era)\s+(?:probablemente\s+|totalmente\s+|completamente\s+|seguramente\s+|100\s?%\s+)?(segur[oa]s?|inofensiv[oa]s?|fiables?|legítim[oa]s?|limpi[oa]s?)(?![\p{L}])/iu;
const NEGATION = /(?:^|[^\p{L}])(?:not|never|no|nothing|nobody|cannot|without|unless|whether|if|nunca|ni|nada|nadie|sin|si|tampoco)(?![\p{L}])|n['’]t(?![\p{L}])/iu;
const THING = /(?:^|[^\p{L}])(?:video|vídeo|link|enlace|file|archivo|download|descarga|program|programa|archive|zip|cheat|executor|ejecutor|mod)/iu;
const CLAUSE = /[,;:–—]|\s(?:so|but|and|y|pero|así que)\s/iu;
function claimsSafe(/** @type {string} */ clause) {
  const m = CLAIM_EN.exec(clause) ?? CLAIM_ES.exec(clause);
  if (!m || NEGATION.test(clause)) return false;
  // "Clean" is also what a computer is after a scan: it only counts when the clause is about the video, link or file.
  return !/^(?:clean|limpi)/i.test(m[1]) || THING.test(clause);
}
const LINK = /\b(?:https?:\/\/|www\.)|\b[a-z0-9-]{2,}\.(?:com|net|org|io|gg|me|ly|es|app|co|info|xyz|ru|tk|link|to)\b/i;
const ASKS = /\b(?:send|tell|give|share|type|enter|write|show)\s+(?:me|us)\b|(?:^|[^\p{L}])(?:envíame|mándame|dime|dame|escríbeme|compárteme|pásame|enséñame)(?![\p{L}])/iu;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

/**
 * Turns the model's text into paragraphs and at most 3 steps, or refuses it.
 * @param {unknown} raw
 * @param {Facts} facts
 * @returns {{ ok: true, paragraphs: string[], steps: string[] } | { ok: false, reason: string }}
 */
export function parseOutput(raw, facts) {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, reason: 'empty' };
  if (raw.length > LIMITS.outputChars) return { ok: false, reason: 'long' };
  const text = raw
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*[-*•][ \t]+/gm, '');
  const clauses = text.split(/(?<=[.!?])\s+|\n+/).flatMap((s) => s.split(CLAUSE));
  if (clauses.some(claimsSafe)) return { ok: false, reason: 'safe-claim' };
  if (LINK.test(text)) return { ok: false, reason: 'link' };
  if (ASKS.test(text)) return { ok: false, reason: 'asks' };
  const paragraphs = [];
  const steps = [];
  let open = false;
  for (const line of text.split('\n').map((l) => l.trim())) {
    const step = /^(?:\d{1,2}[.)]|[①②③])\s+(.+)$/.exec(line);
    if (step) {
      if (steps.length < 3) steps.push(step[1].trim());
      open = false;
    } else if (!line) open = false;
    else if (open) paragraphs[paragraphs.length - 1] += ` ${line}`;
    else {
      paragraphs.push(line);
      open = true;
    }
  }
  if (!paragraphs.length) return { ok: false, reason: 'no-text' };
  // INCIBE's helpline must be there in Spanish when something ran: if the model left it out, Baitline's own line is added.
  if (facts.lang === 'es' && ranIt(facts) && !/(?:^|\D)017(?:\D|$)/.test(text)) paragraphs.push(TEXT.es.incibeLine);
  return { ok: true, paragraphs, steps };
}

// --- the upstream call -------------------------------------------------------------------------------------------------

/** A key in the format Meta hands out (LLM_<id>_<secret>); anything else is never put in a header. */
const KEY_SHAPE = /^[A-Za-z0-9_.-]{8,256}$/;
/** Only a machine code from an upstream error ("invalid_api_key"), for the log; never its message. */
const CODE_SHAPE = /^[a-z][a-z0-9_]{0,39}$/;

async function readCapped(res, max) {
  if (!res.body?.getReader) {
    const s = await res.text();
    return s.length > max ? null : s;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

/**
 * One chat completion. Returns the text, or a short error and the HTTP status this function answers with.
 * @param {{ prompt: { developer: string, user: string }, lang: string, model: string, key: string, fetch?: typeof fetch,
 *   baseUrl?: string, timeoutMs?: number, maxTokens?: number, temperature?: number, effort?: string, maxBytes?: number }} o
 */
export async function callModel(o) {
  const started = Date.now();
  const ms = () => Date.now() - started;
  const timeoutMs = o.timeoutMs ?? LIMITS.upstreamMs;
  const fail = (status, error, upstream = 0, code = null) => ({ ok: /** @type {const} */ (false), status, error, upstream, code, ms: ms() });
  if (!KEY_SHAPE.test(o.key ?? '')) return fail(503, 'unavailable', 0, 'key_format');
  const signal = AbortSignal.timeout(timeoutMs);
  const timedOut = (err) => signal.aborted || err?.name === 'TimeoutError' || err?.name === 'AbortError';
  let res;
  try {
    res = await (o.fetch ?? globalThis.fetch)(`${o.baseUrl ?? API_BASE}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${o.key}`, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        model: o.model,
        messages: [
          { role: 'developer', content: o.prompt.developer },
          { role: 'user', content: o.prompt.user },
        ],
        max_completion_tokens: o.maxTokens ?? LIMITS.maxCompletionTokens,
        reasoning_effort: o.effort ?? LIMITS.reasoningEffort,
        temperature: o.temperature ?? LIMITS.temperature,
        store: false,
        prompt_cache_key: `baitline-${PROMPT_VERSION}-${o.lang}`,
      }),
      signal,
      redirect: 'error',
    });
  } catch (err) {
    return timedOut(err) ? fail(504, 'timeout') : fail(502, 'unavailable', 0, 'network');
  }
  let body;
  try {
    body = await readCapped(res, o.maxBytes ?? LIMITS.upstreamBytes);
  } catch (err) {
    return timedOut(err) ? fail(504, 'timeout', res.status) : fail(502, 'unavailable', res.status, 'read');
  }
  if (!res.ok) {
    let code = null;
    try {
      const c = JSON.parse(body ?? '')?.error?.code;
      if (typeof c === 'string' && CODE_SHAPE.test(c)) code = c;
    } catch {
      /* not JSON: no code */
    }
    const busy = res.status === 429 || res.status === 503;
    return fail(busy ? 503 : res.status === 504 ? 504 : 502, busy ? 'busy' : res.status === 504 ? 'timeout' : 'unavailable', res.status, code);
  }
  if (body == null) return fail(502, 'unavailable', res.status, 'too_big');
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return fail(502, 'unavailable', res.status, 'bad_json');
  }
  const choice = data?.choices?.[0];
  const text = choice?.message?.content;
  if (typeof text !== 'string' || !text.trim()) return fail(502, 'unavailable', res.status, 'no_text');
  if (choice.finish_reason !== 'stop') return fail(502, 'unusable', res.status, choice.finish_reason === 'length' ? 'length' : 'unfinished');
  const u = data.usage ?? {};
  const usage = {
    prompt: Number(u.prompt_tokens) || 0,
    cached: Number(u.prompt_tokens_details?.cached_tokens) || 0,
    completion: Number(u.completion_tokens) || 0,
    reasoning: Number(u.completion_tokens_details?.reasoning_tokens) || 0,
  };
  return { ok: /** @type {const} */ (true), text, usage, model: typeof data.model === 'string' ? data.model : o.model, ms: ms() };
}

// --- limits ------------------------------------------------------------------------------------------------------------

const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
/** Seconds to the next UTC midnight (at least 1). */
const toMidnight = (t) => Math.max(1, Math.ceil((Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), new Date(t).getUTCDate() + 1) - t) / 1000));

/** A token bucket per key (perMinute, refilled over a minute) and a count per UTC day. The oldest key is forgotten
 *  first when maxKeys are remembered, and every key at the end of the UTC day: no IP is kept past midnight.
 *  @param {{ perMinute?: number, perDay?: number, maxKeys?: number, now?: () => number }} [options] */
export function createLimiter({ perMinute = LIMITS.perMinute, perDay = LIMITS.perDay, maxKeys = LIMITS.maxKeys, now = Date.now } = {}) {
  const keys = new Map();
  let today = '';
  return {
    /** @returns {{ ok: true } | { ok: false, reason: 'minute' | 'day', retryAfter: number }} */
    take(key) {
      const t = now();
      const day = dayOf(t);
      if (day !== today) {
        keys.clear();
        today = day;
      }
      let b = keys.get(key);
      if (b) keys.delete(key);
      else {
        while (keys.size >= maxKeys) keys.delete(keys.keys().next().value);
        b = { tokens: perMinute, at: t, day, count: 0 };
      }
      keys.set(key, b);
      b.tokens = Math.min(perMinute, b.tokens + (Math.max(0, t - b.at) / 60_000) * perMinute);
      b.at = t;
      if (b.day !== day) {
        b.day = day;
        b.count = 0;
      }
      if (b.count >= perDay) return { ok: false, reason: 'day', retryAfter: toMidnight(t) };
      if (b.tokens < 1) return { ok: false, reason: 'minute', retryAfter: Math.max(1, Math.ceil(((1 - b.tokens) / perMinute) * 60)) };
      b.tokens -= 1;
      b.count += 1;
      return { ok: true };
    },
    size: () => keys.size,
  };
}

/** The upstream calls left today (UTC) for this instance.
 *  @param {{ cap?: number, now?: () => number }} [options] */
export function createBudget({ cap = LIMITS.dailyCap, now = Date.now } = {}) {
  let day = '';
  let used = 0;
  const roll = () => {
    const d = dayOf(now());
    if (d !== day) {
      day = d;
      used = 0;
    }
  };
  return {
    spend() {
      roll();
      if (used >= cap) return false;
      used += 1;
      return true;
    },
    used() {
      roll();
      return used;
    },
  };
}

/** @param {{ size?: number, ttl?: number, now?: () => number }} [options] */
function createCache({ size = LIMITS.cacheSize, ttl = LIMITS.cacheMs, now = Date.now } = {}) {
  const m = new Map();
  return {
    get(k) {
      const e = m.get(k);
      if (!e) return null;
      m.delete(k);
      if (now() - e.at > ttl) return null;
      m.set(k, e);
      return e.value;
    },
    set(k, value) {
      m.delete(k);
      while (m.size >= size) m.delete(m.keys().next().value);
      m.set(k, { value, at: now() });
    },
    size: () => m.size,
  };
}

/** The key an IP is counted under: IPv4 as it is, IPv6 by its /64 (one household or phone gets one), an IPv4 written as
 *  IPv6 (::ffff:1.2.3.4) as IPv4. */
export function ipKey(/** @type {string} */ ip) {
  let s = String(ip ?? '').trim().toLowerCase().replace(/%.*$/, '');
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  if (mapped) s = mapped[1];
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(s)) return s;
  if (s.includes(':') && /^[0-9a-f:]+$/.test(s)) {
    const halves = s.split('::');
    if (halves.length <= 2) {
      const head = halves[0] ? halves[0].split(':') : [];
      const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
      const fill = 8 - head.length - tail.length;
      if ((halves.length === 2 ? fill >= 1 : fill === 0) && [...head, ...tail].every((g) => /^[0-9a-f]{1,4}$/.test(g))) {
        const groups = [...head, ...Array(Math.max(0, fill)).fill('0'), ...tail].map((g) => parseInt(g, 16).toString(16));
        return `${groups.slice(0, 4).join(':')}::/64`;
      }
    }
  }
  return s.slice(0, 64) || 'unknown';
}

// --- the handler -------------------------------------------------------------------------------------------------------

const LOCAL_ORIGIN = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/;
const ORIGIN_SHAPE = /^https:\/\/[a-z0-9.-]+(?::\d{1,5})?$/;
const header = (req, name) => {
  const v = req.headers?.[name];
  return (Array.isArray(v) ? v[0] : v) ?? '';
};
const intFrom = (v, lo, hi) => (/^\d{1,6}$/.test(String(v ?? '')) && Number(v) >= lo && Number(v) <= hi ? Number(v) : null);

function send(res, status, body, extra = {}) {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

/** The request body: from Vercel's helpers when they already read it (req.body), else from the stream, at most `max`
 *  bytes either way. */
async function readBody(req, max, ms) {
  const declared = header(req, 'content-length');
  if (declared && !(Number(declared) <= max)) return { error: 'too-large' };
  let raw;
  if ('body' in req) {
    let b;
    try {
      b = req.body; // a getter on Vercel: it parses the JSON and throws on bad JSON
    } catch {
      return { error: 'bad-json' };
    }
    if (b === undefined || b === null) return { error: 'bad-json' };
    if (typeof b === 'string' || Buffer.isBuffer(b)) raw = Buffer.from(b);
    else {
      if (Buffer.byteLength(JSON.stringify(b)) > max) return { error: 'too-large' };
      return { value: b };
    }
  } else {
    raw = await new Promise((resolve) => {
      const chunks = [];
      let size = 0;
      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        req.off('data', onData);
        req.off('end', onEnd);
        req.off('error', onError);
        resolve(v);
      };
      const onData = (c) => {
        size += c.length;
        if (size > max) {
          finish({ error: 'too-large' });
          req.resume(); // the rest is read and dropped
        } else chunks.push(c);
      };
      const onEnd = () => finish(Buffer.concat(chunks));
      const onError = () => finish({ error: 'bad-json' });
      const timer = setTimeout(() => finish({ error: 'slow' }), ms);
      req.on('data', onData);
      req.on('end', onEnd);
      req.on('error', onError);
    });
    if (!Buffer.isBuffer(raw)) return raw;
  }
  if (raw.length > max) return { error: 'too-large' };
  try {
    return { value: JSON.parse(raw.toString('utf8')) };
  } catch {
    return { error: 'bad-json' };
  }
}

/**
 * The function. Everything it depends on can be given, for the tests and the local scripts; Vercel gets the default
 * export, which reads process.env.
 * @param {{ env?: Record<string, string | undefined>, fetch?: typeof fetch, now?: () => number,
 *   log?: (...args: any[]) => void, allowLocal?: boolean, trustProxy?: boolean, origins?: string[],
 *   limits?: Partial<Record<keyof typeof LIMITS, any>>, model?: string, baseUrl?: string }} [options]
 */
export function createHandler(options = {}) {
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now;
  const log = options.log ?? ((...a) => console.warn('[explain]', ...a));
  const cap = intFrom(env.EXPLAIN_DAILY_CAP, 0, 100_000);
  const limits = { ...LIMITS, ...(cap === null ? {} : { dailyCap: cap }), ...options.limits };
  const model = MODELS.includes(options.model ?? '') ? options.model : MODELS.includes(env.EXPLAIN_MODEL ?? '') ? env.EXPLAIN_MODEL : DEFAULT_MODEL;
  const allowLocal = options.allowLocal ?? env.VERCEL_ENV !== 'production';
  const trustProxy = options.trustProxy ?? Boolean(env.VERCEL);
  const extra = String(env.EXPLAIN_ORIGINS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter((s) => ORIGIN_SHAPE.test(s));
  const origins = new Set([SITE, ...(options.origins ?? []), ...extra]);
  const limiter = createLimiter({ perMinute: limits.perMinute, perDay: limits.perDay, maxKeys: limits.maxKeys, now });
  const budget = createBudget({ cap: limits.dailyCap, now });
  const cache = createCache({ size: limits.cacheSize, ttl: limits.cacheMs, now });

  /** Only the site's own pages: the Origin header (sent with every POST), else the Referer's origin. */
  const fromSite = (req) => {
    const site = header(req, 'sec-fetch-site');
    if (site && site !== 'same-origin') return false;
    let origin = header(req, 'origin');
    if (!origin) {
      try {
        origin = new URL(header(req, 'referer')).origin;
      } catch {
        return false;
      }
    }
    origin = origin.toLowerCase();
    return origins.has(origin) || (allowLocal && LOCAL_ORIGIN.test(origin));
  };
  const clientIp = (req) => {
    const forwarded = trustProxy ? header(req, 'x-vercel-forwarded-for') || header(req, 'x-real-ip') || header(req, 'x-forwarded-for').split(',')[0] : '';
    return ipKey(forwarded || req.socket?.remoteAddress || '');
  };

  async function handler(req, res) {
    try {
      if (req.method !== 'POST') return send(res, 405, { error: 'method' }, { allow: 'POST' });
      if (env.EXPLAIN_ENABLED !== '1') return send(res, 503, { error: 'disabled' });
      if (!fromSite(req)) return send(res, 403, { error: 'origin' });
      if (!/^application\/json\s*(?:;\s*charset\s*=\s*"?utf-8"?\s*)?$/i.test(header(req, 'content-type'))) return send(res, 415, { error: 'type' });
      const slot = limiter.take(clientIp(req));
      if (!slot.ok) return send(res, 429, { error: slot.reason === 'day' ? 'daily-limit' : 'rate-limited' }, { 'retry-after': String(slot.retryAfter) });
      const body = await readBody(req, limits.bodyBytes, limits.bodyMs);
      if ('error' in body) return send(res, body.error === 'too-large' ? 413 : body.error === 'slow' ? 408 : 400, { error: body.error });
      const v = validateFacts(body.value);
      if (!v.ok) return send(res, 400, { error: 'invalid', field: v.field });
      const facts = v.facts;
      const key = `${model}|${PROMPT_VERSION}|${JSON.stringify(facts)}`;
      const hit = cache.get(key);
      if (hit) return send(res, 200, hit);
      const apiKey = env.MODEL_API_KEY ?? '';
      if (!KEY_SHAPE.test(apiKey)) {
        log(apiKey ? 'MODEL_API_KEY has an unexpected format' : 'MODEL_API_KEY is not set');
        return send(res, 503, { error: 'unavailable' });
      }
      if (!budget.spend()) return send(res, 503, { error: 'busy' }, { 'retry-after': String(toMidnight(now())) });
      const out = await callModel({
        prompt: buildPrompt(facts),
        lang: facts.lang,
        model,
        key: apiKey,
        fetch: options.fetch,
        baseUrl: options.baseUrl,
        timeoutMs: limits.upstreamMs,
        maxTokens: limits.maxCompletionTokens,
        temperature: limits.temperature,
        effort: limits.reasoningEffort,
        maxBytes: limits.upstreamBytes,
      });
      if (!out.ok) {
        log('upstream failed', out.upstream || '-', out.code ?? out.error, `${out.ms}ms`);
        return send(res, out.status, { error: out.error });
      }
      const parsed = parseOutput(out.text, facts);
      if (!parsed.ok) {
        log('model text refused', parsed.reason);
        return send(res, 502, { error: 'unusable' });
      }
      const answer = { paragraphs: parsed.paragraphs, steps: parsed.steps };
      cache.set(key, answer);
      return send(res, 200, answer);
    } catch (err) {
      log('unexpected error', err?.name ?? 'error'); // never the message: it can quote a header
      return send(res, 500, { error: 'server' });
    }
  }
  handler.model = model;
  handler.budget = budget;
  return handler;
}

export default createHandler();
