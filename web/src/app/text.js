// The words of the phone page (/app) that no other page has, in English and Spanish. What an answer says (the names of the
// verdicts, the reason of each sign, the errors, "What does it ask you to do?") is the rest of the site's: page.js takes it
// from ../content.js, ../abismo/copy.js and the extension's own messages.

/** The address people type or scan. */
export const ADDRESS = 'baitline.vercel.app/app';

export const APP = {
  docTitle: { en: 'Baitline on your phone', es: 'Baitline en tu móvil' },
  description: {
    en: 'Share a video with Baitline and see, before you download anything, whether it looks like bait.',
    es: 'Comparte un vídeo con Baitline y mira, antes de descargar nada, si tiene pinta de cebo.',
  },
  h: { en: ['Share the video.', 'See who’s fishing.'], es: ['Comparte el vídeo.', 'Mira quién pesca.'] },
  how: { en: 'In YouTube, tap Share and choose Baitline.', es: 'En YouTube, pulsa Compartir y elige Baitline.' },
  // On an iPhone no website can be in the Share menu.
  hIphone: { en: ['Paste the link.', 'See who’s fishing.'], es: ['Pega el enlace.', 'Mira quién pesca.'] },
  howIphone: { en: 'Copy the link of the video and paste it here.', es: 'Copia el enlace del vídeo y pégalo aquí.' },

  put: {
    button: { en: 'Put Baitline on this phone', es: 'Pon Baitline en este móvil' },
    // When the browser has not offered to install it yet, its own menu always can.
    menu: {
      en: 'Open the browser’s menu, tap “Add to Home screen” and then “Install”.',
      es: 'Abre el menú del navegador, pulsa «Añadir a pantalla de inicio» y luego «Instalar».',
    },
    iphone: {
      en: 'In Safari, tap Share and then “Add to Home Screen”. iPhones keep websites out of their Share menu, so there you copy the link and tap Paste.',
      es: 'En Safari, pulsa Compartir y luego «Añadir a pantalla de inicio». El iPhone no deja que una web salga en su menú Compartir: ahí copias el enlace y pulsas Pegar.',
    },
    done: { en: 'It’s on its way. Now open YouTube, tap Share and choose Baitline.', es: 'Ya viene. Ahora abre YouTube, pulsa Compartir y elige Baitline.' },
  },
  scan: { en: 'Open it on your phone', es: 'Ábrelo en tu móvil' },
  scanAlt: { en: `QR code of ${ADDRESS}`, es: `Código QR de ${ADDRESS}` },

  field: { en: 'Or paste a link or a message', es: 'O pega un enlace o un mensaje' },
  fieldIphone: { en: 'Link or message', es: 'Enlace o mensaje' },
  paste: { en: 'Paste', es: 'Pegar' },
  look: { en: 'Check', es: 'Mirar' },
  // The browser did not let the page read the clipboard: the box is ready for the person to do it.
  byHand: { en: 'Hold your finger on the box and tap Paste.', es: 'Deja el dedo sobre la casilla y pulsa Pegar.' },
  example: { en: 'See an example', es: 'Ver un ejemplo' },
  noLink: { en: 'No link? Say what it asks', es: '¿Sin enlace? Di qué pide' },

  // The video on the hook before anyone shares one, and what "See an example" checks: made up, and read by the same rules.
  // Written defanged, as every example of the site.
  bait: {
    en: 'GTA 6 for PC, FREE download\nGet it here: hxxps://mediafire[.]com/file/example\nPassword: 1234\nIf it does not open, turn off your antivirus.',
    es: 'GTA 6 para PC, descarga GRATIS\nBájalo aquí: hxxps://mediafire[.]com/file/example\nContraseña: 1234\nSi no se abre, desactiva el antivirus.',
  },
  madeUp: { en: 'Made-up example', es: 'Ejemplo inventado' },

  // Where what is on the hook comes from.
  from: { video: 'YouTube', words: { en: 'Message', es: 'Mensaje' }, link: { en: 'Link', es: 'Enlace' }, command: { en: 'Command', es: 'Comando' }, seen: { en: 'What you saw', es: 'Lo que has visto' } },
  looking: { en: 'Who’s holding it?', es: '¿Quién lo sujeta?' },
  dont: { en: 'Don’t download anything from it.', es: 'No descargues nada de ahí.' },
  /** An answer from the words that came with a link, when they say more than the link did. */
  cameWith: { en: 'The words you shared with the link give it away.', es: 'Lo delatan las palabras que venían con el enlace.' },
  wordsNone: {
    en: 'Nothing in its words matches the lure signals. That proves nothing: the trap can be in the picture, the file or the link.',
    es: 'Nada en sus palabras coincide con las señales de un cebo. Eso no demuestra nada: la trampa puede estar en la imagen, en el archivo o en el enlace.',
  },

  warn: {
    button: { en: 'Warn your group', es: 'Avisa a tu grupo' },
    copied: { en: 'Copied. Paste it in your group.', es: 'Copiado. Pégalo en tu grupo.' },
    /** What the group gets: the title and how many signs. Never the link of the video, or the chat would hand out the bait. */
    text: {
      en: (/** @type {string} */ title, /** @type {number} */ n) =>
        `${title ? `Don’t download anything from “${title}”.` : 'Careful with that download.'} Baitline found ${n === 1 ? 'a strong sign' : `${n} signs`} of a fake download. Check yours before you click:`,
      es: (/** @type {string} */ title, /** @type {number} */ n) =>
        `${title ? `No descargues nada de «${title}».` : 'Cuidado con esa descarga.'} Baitline ha encontrado ${n === 1 ? 'una señal fuerte' : `${n} señales`} de descarga falsa. Mira la tuya antes de pulsar:`,
    },
    command: {
      en: 'Don’t paste that command in your computer. Baitline tells you what one does before you run it:',
      es: 'No pegues ese comando en tu ordenador. Baitline te dice lo que hace uno antes de que lo ejecutes:',
    },
  },
  sayAsks: { en: 'Say what it asks', es: 'Di qué te pide' },
  another: { en: 'Check another', es: 'Mirar otro' },
  again: { en: 'Try again', es: 'Probar otra vez' },
  already: { en: 'I already downloaded it', es: 'Ya lo he descargado' },

  menu: {
    h: { en: 'It’s in the Share menu', es: 'Está en el menú Compartir' },
    p: { en: 'Two taps from any video. The first time, look for it under More.', es: 'A dos toques de cualquier vídeo. La primera vez, búscalo en «Más».' },
    alt: {
      en: 'The Share menu of a phone with a video called GTA 6 for PC. A small fish lights up one of its icons: Baitline.',
      es: 'El menú Compartir de un móvil con un vídeo llamado GTA 6 para PC. Un pez pequeño ilumina uno de sus iconos: Baitline.',
    },
    share: { en: 'Share', es: 'Compartir' },
    apps: [{ en: 'Messages', es: 'Mensajes' }, { en: 'Copy', es: 'Copiar' }, { en: 'Mail', es: 'Correo' }],
  },
  scene: {
    en: 'In dark water, a video hangs from a fishing rod. A small fish with a headlamp looks for whoever is holding it.',
    es: 'En el agua oscura, un vídeo cuelga de una caña de pescar. Un pez pequeño con una linterna busca a quien la sujeta.',
  },
  privacy: { en: 'What happens with what you share', es: 'Qué pasa con lo que compartes' },
  noscript: {
    en: 'To check a video this page needs JavaScript.',
    es: 'Para mirar un vídeo, esta página necesita JavaScript.',
  },

  // What the phone shows before it installs it: the names of its pictures.
  shots: [
    { en: 'A video that looks like bait, and what gives it away', es: 'Un vídeo con pinta de cebo y lo que lo delata' },
    { en: 'Share a video, or paste its link', es: 'Comparte un vídeo o pega su enlace' },
    { en: 'No link? Say what it asks you to do', es: '¿Sin enlace? Di qué te pide hacer' },
  ],
  shortcuts: { asks: { en: 'What does it ask?', es: '¿Qué te pide?' }, file: { en: 'Check a file', es: 'Comprobar un archivo' } },
};
