// "What does it ask you to do?": the asks behind fake downloads, for any platform. Many of them leave no text a program
// can read (a TikTok video shows a command on screen, a stolen account sends a Discord message), so the person says what
// it asks and gets a level, why it is a trap and what to do instead. A fixed list and a few lines of logic: no AI, no
// network, no imports, nothing stored, so the website, a page or a bot can use it as it is.
//
// The rules of these texts (test/asks.test.ts checks them): English and Spanish, one short sentence each, for readers
// of 12 to 17, and none ever says that something is safe. The strongest level leads; the advice comes in the same order,
// each sentence once.
//
// Sources: where each "why" comes from, read on 21 Dec 2026. (search) marks a page that refuses automatic readers, read
// through a search engine's copy.
//   link         Check Point Research, YouTube Ghost Network (links in the description, a pinned comment or a post, to
//                MediaFire, Dropbox or Google Drive): https://research.checkpoint.com/2025/youtube-ghost-network/
//   locked-file  The same report ("password-protected archives are used to evade inspection").
//   antivirus    The same report ("Turn off Windows Defender temporarily"), and Microsoft on what stops being scanned:
//                https://support.microsoft.com/en-us/windows/virus-and-threat-protection-in-the-windows-security-app-1362f4cd-d71a-b52a-0b66-c2820032b65e
//   command      Microsoft Threat Intelligence on ClickFix (Run, Terminal, PowerShell; Lumma Stealer):
//                https://www.microsoft.com/en-us/security/blog/2025/08/21/think-before-you-clickfix-analyzing-the-clickfix-social-engineering-technique/
//                Trend Micro on TikTok videos that dictate the command (Vidar, StealC):
//                https://www.trendmicro.com/en_us/research/25/e/tiktok-videos-infostealers.html
//   apk          Google, Android Developers Blog ("over 50 times more malware from internet-sideloaded sources than on
//                apps available through Google Play"):
//                https://android-developers.googleblog.com/2025/08/elevating-android-security.html
//   extension    Check Point Research, 4 Dec 2026 (1,075 YouTube videos lead to extensions installed by hand, which
//                "bypasses the Chrome Web Store" and steals session cookies):
//                https://research.checkpoint.com/2026/hidden-infostealers-in-browser-extensions-a-youtube-campaign-targeting-roblox-players/
//   friend-game  Malwarebytes, "Can you try a game I made?" (sent from friends' stolen accounts; check through another
//                channel): https://www.malwarebytes.com/blog/news/2025/01/can-you-try-a-game-i-made-fake-game-sites-lead-to-information-stealers
//   password     Malwarebytes on fake Epic login pages:
//                https://www.malwarebytes.com/blog/scams/2026/07/fake-fortnite-rewards-are-stealing-players-accounts
//                FTC, "Never give your verification code to someone else":
//                https://consumer.ftc.gov/consumer-alerts/2024/03/whats-verification-code-and-why-would-someone-ask-me-it
//   qr           Discord ("Scanning the given QR code will allow that attacker to directly log into your account"):
//                https://discord.com/safety/securing-your-discord-account
//                and its help on the Cancel button (search): https://support.discord.com/hc/articles/360039213771
//   connect      Kaspersky (pages that ask to sign in with Discord or "to authorize an app"):
//                https://www.kaspersky.com/resource-center/threats/discord-scams
//                Epic Games, "Do not trust offers for free V-Bucks" (search):
//                https://www.epicgames.com/help/en-US/account-c-45487929/a24989601
//                Roblox, "There is no such thing as free Robux", quoted by ESET (see survey).
//   send         Roblox, never share your password or cookies (search): https://en.help.roblox.com/hc/articles/203313380
//                Discord, "Never share or screenshare your authorization token":
//                https://discord.com/blog/common-scams-what-to-look-out-for
//                Malwarebytes on the "I accidentally reported you" scam, which asks for screenshots:
//                https://www.malwarebytes.com/blog/news/2021/03/steam-users-dont-fall-for-the-i-accidentally-reported-you-scam
//   survey       ESET (the surveys gather personal data, the software "may be booby trapped", "human verification"
//                outside Roblox's own site is a scam):
//                https://www.eset.com/blog/en/home-topics/family-safety-online/looking-for-free-robux-heres-whats-real-whats-scam
//   money        FTC ("Only scammers will tell you to buy a gift card"; keep the card and the receipt, tell the company
//                right away): https://consumer.ftc.gov/articles/avoiding-and-reporting-gift-card-scams
// What to do once it is done (MOVES): Discord for the password (a new one cancels the stolen session), the FTC for the
// gift card, and Baitline's own steps at /check (web/src/check/steps.js) for the rest.

export type Lang = 'en' | 'es';
export type Text = Readonly<Record<Lang, string>>;

/** "stop": do not do it. "careful": honest people ask for it too, so check first. "none": nothing on the list. */
export type Level = 'stop' | 'careful' | 'none';

export type AskId =
  | 'link'
  | 'locked-file'
  | 'antivirus'
  | 'command'
  | 'apk'
  | 'extension'
  | 'friend-game'
  | 'password'
  | 'qr'
  | 'connect'
  | 'send'
  | 'survey'
  | 'money'
  | 'none';

/** What is at stake once it is done: something may have run on the device, someone may be in the account, or money left. */
export type Risk = 'device' | 'account' | 'money';

export interface Ask {
  readonly id: AskId;
  /** The name of its picture; the page draws it (web/src/abismo/sections/AskIcon.jsx). */
  readonly icon: string;
  readonly level: Level;
  /** What it asks, as an answer to "What does it ask you to do?". */
  readonly label: Text;
  /** One sentence: why it is a trap. */
  readonly why: Text;
  /** One sentence: what to do instead. It names what it talks about, because the page lists the advice apart from the
   *  asks. Asks with the same answer share it, so it is said once. */
  readonly instead: Text;
  readonly risks: readonly Risk[];
}

const OFFICIAL: Text = {
  en: 'Look for the program in the official store, or type its maker’s address yourself.',
  es: 'Busca el programa en la tienda oficial o escribe tú la dirección de la web de quien lo hace.',
};

/** Every ask, in the order the page lists them: files and programs, accounts, prizes and money, and "none of these". */
export const ASKS: readonly Ask[] = [
  {
    id: 'link',
    icon: 'download',
    level: 'careful',
    label: { en: 'Download from the bio, the comments or a site like MediaFire', es: 'Descargar desde la bio, los comentarios o una web como MediaFire' },
    why: {
      en: 'Anyone can put a file there under any name, so you can’t tell who really made it.',
      es: 'Ahí cualquiera puede subir un archivo con cualquier nombre, así que no sabes quién lo hizo.',
    },
    instead: OFFICIAL,
    risks: ['device'],
  },
  {
    id: 'locked-file',
    icon: 'lock',
    level: 'stop',
    label: { en: 'Open a ZIP or RAR with a password', es: 'Abrir un ZIP o RAR con contraseña' },
    why: { en: 'The password is there so your antivirus can’t look inside.', es: 'La contraseña está para que tu antivirus no pueda mirar dentro.' },
    instead: OFFICIAL,
    risks: ['device'],
  },
  {
    id: 'antivirus',
    icon: 'shield-off',
    level: 'stop',
    label: { en: 'Turn off the antivirus or Windows Defender', es: 'Apagar el antivirus o Windows Defender' },
    why: { en: 'With it off, nothing checks the file you are about to open.', es: 'Apagado, nada revisa el archivo que vas a abrir.' },
    instead: { en: 'Leave the antivirus on, and delete the file if it warns you.', es: 'Deja el antivirus encendido y borra el archivo si te avisa.' },
    risks: ['device'],
  },
  {
    id: 'command',
    icon: 'terminal',
    level: 'stop',
    label: { en: 'Paste a command into Run, PowerShell or Terminal', es: 'Pegar un comando en Ejecutar, PowerShell o Terminal' },
    why: {
      en: 'One pasted line can install a program that copies your passwords and your open accounts.',
      es: 'Una sola línea pegada puede instalar un programa que copia tus contraseñas y tus cuentas abiertas.',
    },
    instead: {
      en: 'Don’t paste a line you can’t explain: show it first to someone who knows code.',
      es: 'No pegues una línea que no sepas explicar: enséñasela antes a alguien que sepa de código.',
    },
    risks: ['device'],
  },
  {
    id: 'apk',
    icon: 'phone-app',
    level: 'stop',
    label: { en: 'Install an app (APK) from outside the official store', es: 'Instalar una app (APK) de fuera de la tienda oficial' },
    why: {
      en: 'Google found over 50 times more malware in apps from the internet than in its own store.',
      es: 'Google encontró más de 50 veces más malware en apps de internet que en su propia tienda.',
    },
    instead: {
      en: 'Get apps from Google Play or the App Store; if one isn’t there, ask an adult first.',
      es: 'Instala apps desde Google Play o la App Store; si alguna no está, pregunta antes a un adulto.',
    },
    risks: ['device'],
  },
  {
    // Baitline's own extension is installed by hand until it is in the Chrome Web Store: the advice says so.
    id: 'extension',
    icon: 'puzzle',
    level: 'stop',
    label: { en: 'Install a browser extension from outside the store', es: 'Instalar una extensión del navegador de fuera de la tienda' },
    why: {
      en: 'It can read the pages you open and copy your open accounts, and no store has checked it.',
      es: 'Puede leer las páginas que abres y copiar tus cuentas abiertas, y ninguna tienda la ha revisado.',
    },
    instead: {
      en: 'Get extensions from your browser’s store; if one isn’t there yet, like Baitline’s, ask an adult first.',
      es: 'Usa extensiones de la tienda del navegador; si alguna aún no está, como la de Baitline, pregunta a un adulto.',
    },
    risks: ['device', 'account'],
  },
  {
    id: 'friend-game',
    icon: 'gamepad',
    level: 'careful',
    label: { en: 'Try a game or program that a friend sends you', es: 'Probar un juego o programa que te manda un amigo' },
    why: {
      en: 'Stolen accounts send this to all their friends, so it may not be your friend writing.',
      es: 'Las cuentas robadas mandan esto a todos sus amigos, así que quizá no te escribe tu amigo.',
    },
    instead: {
      en: 'Ask your friend by voice or in person before you open anything.',
      es: 'Pregúntale a tu amigo de viva voz o en persona antes de abrir nada.',
    },
    risks: ['device'],
  },
  {
    id: 'password',
    icon: 'key',
    level: 'stop',
    label: { en: 'Type your password or a code on another page', es: 'Escribir tu contraseña o un código en otra página' },
    why: {
      en: 'A copied login page sends what you type to the thief, even the code from your phone.',
      es: 'Una página de inicio de sesión copiada le manda al ladrón lo que escribes, hasta el código del móvil.',
    },
    instead: {
      en: 'Log in only from the official app or an address you typed yourself.',
      es: 'Inicia sesión solo desde la app oficial o una dirección que hayas escrito tú.',
    },
    risks: ['account'],
  },
  {
    id: 'qr',
    icon: 'qr-code',
    level: 'stop',
    label: { en: 'Scan a QR code to log in (Discord)', es: 'Escanear un código QR para iniciar sesión (Discord)' },
    why: {
      en: 'The code lets a stranger into your account, without your password or your phone’s code.',
      es: 'El código deja entrar a un desconocido en tu cuenta, sin tu contraseña ni el código del móvil.',
    },
    instead: {
      en: 'Scan only a QR code you opened yourself on your own computer, and tap Cancel on any other.',
      es: 'Escanea solo un código QR que hayas abierto tú en tu ordenador, y pulsa Cancelar en cualquier otro.',
    },
    risks: ['account'],
  },
  {
    id: 'connect',
    icon: 'link',
    level: 'stop',
    label: { en: 'Connect your account to get free Robux, Nitro or V-Bucks', es: 'Conectar tu cuenta para conseguir Robux, Nitro o paVos gratis' },
    why: {
      en: 'Nobody gives those away like that: the button lets a stranger into your account.',
      es: 'Nadie los regala así: ese botón deja entrar a un desconocido en tu cuenta.',
    },
    instead: { en: 'Get Robux, Nitro or V-Bucks only in the official app or on its own website.', es: 'Consigue Robux, Nitro o paVos solo en la app oficial o en su propia web.' },
    risks: ['account'],
  },
  {
    id: 'send',
    icon: 'send',
    level: 'stop',
    label: { en: 'Send a file, a cookie or a screenshot of your account', es: 'Enviar un archivo, una cookie o una captura de tu cuenta' },
    why: {
      en: 'A cookie opens your account without the password, and a screenshot can show your codes.',
      es: 'Una cookie abre tu cuenta sin la contraseña, y una captura puede enseñar tus códigos.',
    },
    instead: {
      en: 'Send nothing; if something worries you, write to official support from the app itself.',
      es: 'No envíes nada; si algo te preocupa, escribe al soporte oficial desde la propia app.',
    },
    risks: ['account'],
  },
  {
    id: 'survey',
    icon: 'clipboard',
    level: 'stop',
    label: { en: 'Prove you’re human with a survey or by installing an app', es: 'Demostrar que eres humano con una encuesta o instalando una app' },
    why: {
      en: 'The prize never comes: they want your data, or an app of theirs on your phone.',
      es: 'El premio no llega nunca: quieren tus datos, o su app en tu móvil.',
    },
    instead: {
      en: 'Close the page: a real “I’m not a robot” check never asks for a survey or an app.',
      es: 'Cierra la página: una prueba real de «no soy un robot» nunca pide una encuesta ni una app.',
    },
    risks: ['device'],
  },
  {
    id: 'money',
    icon: 'gift',
    level: 'stop',
    label: { en: 'Pay or send a gift card to “unlock” it', es: 'Pagar o enviar una tarjeta regalo para «desbloquearlo»' },
    why: {
      en: 'Once they have the card’s code the money is gone, and nothing gets unlocked.',
      es: 'Cuando tienen el código de la tarjeta, el dinero ya no vuelve y no se desbloquea nada.',
    },
    instead: {
      en: 'Don’t pay, and tell an adult: only scammers ask for gift cards.',
      es: 'No pagues y cuéntaselo a un adulto: solo los estafadores piden tarjetas regalo.',
    },
    risks: ['money'],
  },
  {
    id: 'none',
    icon: 'minus',
    level: 'none',
    label: { en: 'None of these, nothing risky', es: 'Nada de esto, nada raro' },
    why: {
      en: 'A trap can look normal until the next message, the next page or the file itself.',
      es: 'Una trampa puede parecer normal hasta el siguiente mensaje, la siguiente página o el propio archivo.',
    },
    instead: { en: 'Keep your antivirus on, and come back if it asks for anything else.', es: 'Deja el antivirus encendido y vuelve si te pide otra cosa.' },
    risks: [],
  },
];

/** What each level says first, and the line under it. */
export const LEVELS: Readonly<Record<Level, { readonly title: Text; readonly lead: Text }>> = {
  stop: {
    title: { en: 'Don’t do it', es: 'No lo hagas' },
    lead: { en: 'This is how people lose their accounts and their money.', es: 'Así es como la gente pierde sus cuentas y su dinero.' },
  },
  careful: {
    title: { en: 'Check it first', es: 'Compruébalo antes' },
    lead: { en: 'Honest people ask for this too, and so do thieves.', es: 'Esto lo pide gente honrada, y también los ladrones.' },
  },
  none: {
    title: { en: 'That alone proves nothing', es: 'Eso solo no demuestra nada' },
    lead: { en: 'Baitline only knows what you tell it.', es: 'Baitline solo sabe lo que tú le cuentas.' },
  },
};

/** The first moves for someone who already did it, by what is at stake. Telling an adult always comes first. */
const TELL: Text = {
  en: 'Tell an adult now: you’re not in trouble, and being quick helps.',
  es: 'Avisa ya a un adulto: no te vas a meter en un lío, y ser rápido ayuda.',
};
const MOVES: Readonly<Record<Risk, Text>> = {
  // The steps first: /check cannot load once the only device at hand is offline, and it goes on working once loaded.
  device: {
    en: 'Open your steps, then disconnect the device where you did it from the internet.',
    es: 'Abre tus pasos y luego desconecta de internet el dispositivo donde lo hiciste.',
  },
  account: {
    en: 'Change your password in the official app, on another device if you can, and log out everywhere.',
    es: 'Cambia tu contraseña en la app oficial, mejor desde otro dispositivo, y cierra todas las sesiones.',
  },
  money: {
    en: 'Keep the card and the receipt, and call the card’s company with that adult.',
    es: 'Guarda la tarjeta y el recibo, y llama con ese adulto a la empresa de la tarjeta.',
  },
};
const RISKS: readonly Risk[] = ['device', 'account', 'money'];
/** When everything it asks can also be honest: nobody is robbed yet for sure, so the file is checked first. */
const HOLD: Text = { en: 'Don’t open it again until you know what it is.', es: 'No vuelvas a abrirlo hasta saber qué es.' };

/** The way to /check, Baitline's page with the steps in order. */
export interface Already {
  readonly title: Text;
  readonly moves: readonly Text[];
  readonly href: string;
  readonly button: Text;
  /** How to answer /check's first question when no file is involved (it only asks about a file); null otherwise. */
  readonly hint: Text | null;
}

export interface Answer {
  /** The strongest level among the asks. */
  readonly level: Level;
  readonly title: Text;
  readonly lead: Text;
  /** The asks, strongest first, then in the list's order, each once. */
  readonly asks: readonly Ask[];
  /** What to do instead, in the same order, no sentence twice. */
  readonly advice: readonly Text[];
  /** What to do now, for someone who already did it. */
  readonly already: Already | null;
}

const STRENGTH: Readonly<Record<Level, number>> = { stop: 2, careful: 1, none: 0 };
const once = <T>(list: readonly T[]): T[] => [...new Set(list)];

/** The chosen asks after choosing or dropping one. "None of these" and the others exclude each other. */
export function toggle(chosen: readonly AskId[], id: AskId): AskId[] {
  if (chosen.includes(id)) return chosen.filter((x) => x !== id);
  return id === 'none' ? ['none'] : [...chosen.filter((x) => x !== 'none'), id];
}

/**
 * What to say about everything it asks. The strongest level leads; "none of these" only counts alone. `already`: the
 * person has already done it, so the answer also says what to do now and points to /check. Ids that are not on the list
 * are ignored; null when nothing is chosen.
 */
export function combine(chosen: readonly string[], already = false): Answer | null {
  const picked = ASKS.filter((a) => chosen.includes(a.id));
  const real = picked.filter((a) => a.level !== 'none');
  // sort() is stable: within a level the list's order stays.
  const asks = (real.length ? real : picked).sort((a, b) => STRENGTH[b.level] - STRENGTH[a.level]);
  if (!asks.length) return null;
  const { level } = asks[0];
  const risks = RISKS.filter((r) => asks.some((a) => a.risks.includes(r)));
  return {
    level,
    ...LEVELS[level],
    asks,
    advice: once(asks.map((a) => a.instead)),
    already: already && level !== 'none' ? whatNow(level, risks) : null,
  };
}

function whatNow(level: Level, risks: readonly Risk[]): Already {
  if (level === 'careful') {
    return {
      title: { en: 'Then check it now', es: 'Pues compruébalo ahora' },
      moves: [HOLD],
      href: '/check',
      button: { en: 'Check the file', es: 'Comprobar el archivo' },
      hint: null,
    };
  }
  // /check starts by asking about a file: without one (a password, a QR code, a gift card), "I’m not sure" is the answer
  // that shows every step.
  const file = risks.includes('device');
  return {
    title: { en: 'Act now: it still helps', es: 'Actúa ya: aún sirve' },
    moves: [TELL, ...risks.map((r) => MOVES[r])],
    href: file ? '/check' : '/check#part2',
    button: { en: 'Get your steps in order', es: 'Ver tus pasos en orden' },
    hint: file ? null : { en: 'On question 1, choose “I’m not sure” to see every step.', es: 'En la pregunta 1, elige «No lo sé» para ver todos los pasos.' },
  };
}
