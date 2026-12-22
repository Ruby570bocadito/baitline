// Every visible word of the page, in English and Spanish. Numbers come from data/data.json, never from here.
// Signal names as shown on the page, the same wording as the extension's own (extension/_locales/en, extension/i18n/es.json).
export const SIGNAL_LABELS = {
  run_command: { en: 'Asks you to paste or run a command: this sign alone is enough', es: 'Te pide pegar o ejecutar un comando: con esta señal basta' },
  fake_release: { en: 'Offers a game with no official version for that device', es: 'Ofrece un juego sin versión oficial para ese aparato' },
  archive_password: { en: 'Gives a password for a locked archive', es: 'Da la contraseña de un archivo bloqueado' },
  disable_antivirus: { en: 'Asks you to turn off your antivirus or another protection', es: 'Te pide desactivar el antivirus o similar' },
  link_shortener: { en: 'Hides the download behind a link shortener', es: 'Esconde la descarga tras un acortador' },
  file_host: { en: 'Download is a file on a sharing site', es: 'La descarga es un archivo en una web de alojamiento' },
  undetected_claim: { en: 'Promises "undetected", "no ban" or "virus free"', es: 'Promete «indetectable», «sin baneo» o «sin virus»' },
  link_in_pinned_comment: { en: 'Moves the download link to a comment or a post', es: 'Pasa el enlace de descarga a un comentario o una publicación' },
  chat_download: { en: 'Sends you to a Discord or Telegram chat for the download', es: 'Te manda a un chat de Discord o Telegram para descargar' },
  talks_to_ai: { en: 'Carries a sentence that seems written for AI readers', es: 'Lleva una frase que parece escrita para lectores de IA' },
};

// Names of the evaluated methods, as written by analysis/evaluate.ts, in both languages.
const BAITLINE = { en: 'Baitline (2 or more signals)', es: 'Baitline (2 o más señales)' };
const BLOCKLISTS = { en: 'Blocklists (URLhaus, VirusTotal)', es: 'Listas negras (URLhaus, VirusTotal)' };
const EITHER = { en: 'Either of the two', es: 'Cualquiera de los dos' };
export const METHOD_NAMES = {
  'Baitline signals (2 or more)': BAITLINE,
  'Blocklists only (URLhaus or 2+ VirusTotal engines)': BLOCKLISTS,
  Either: EITHER,
  baitline: BAITLINE,
  blocklists: BLOCKLISTS,
  either: EITHER,
  baseline: { en: 'Flag every video', es: 'Marcar todos los vídeos' },
};

export const C = {
  nav: {
    how: { en: 'How it works', es: 'Cómo funciona' },
    try: { en: 'Try it', es: 'Pruébalo' },
    census: { en: 'Census', es: 'Censo' },
    extension: { en: 'Extension', es: 'Extensión' },
    help: { en: 'Downloaded one?', es: '¿Lo has descargado?' },
    method: { en: 'Method', es: 'Método' },
    github: { en: 'Code', es: 'Código' },
    label: { en: 'Sections', es: 'Secciones' },
    lang: { en: 'Language', es: 'Idioma' },
  },
  hero: {
    title: { en: 'See the bait before you bite', es: 'Mira el cebo antes de picar' },
    sub: {
      en: 'Baitline spots YouTube videos that offer free cheats and Robux as downloads, the usual bait for programs that steal accounts, and warns you before the click.',
      es: 'Baitline detecta los vídeos de YouTube que ofrecen cheats y Robux gratis para descargar, el cebo típico de los programas que roban cuentas, y te avisa antes del clic.',
    },
    get: { en: 'Get the extension', es: 'Instala la extensión' },
    try: { en: 'Try it on a description', es: 'Pruébalo con una descripción' },
    downloaded: { en: 'Downloaded something? Start here', es: '¿Lo has descargado? Empieza aquí' },
    // The link to /demo, the extension's own code on a page that imitates a YouTube video.
    demo: { en: 'Try it without installing', es: 'Pruébala sin instalar' },
    figure: {
      en: (n, views) => `${n} videos flagged as lures in the last census, with ${views} views`,
      es: (n, views) => `${n} vídeos marcados como cebo en el último censo, con ${views} visitas`,
    },
    fieldLabel: {
      en: (n) => `Field of moving characters with the number ${n}, the videos flagged as lures in the last census`,
      es: (n) => `Campo de caracteres en movimiento con el número ${n}, los vídeos marcados como cebo en el último censo`,
    },
    tileTitle: { en: 'Last census', es: 'Último censo' },
    tileLures: {
      en: (of) => `of ${of} videos in the census flagged as lures`,
      es: (of) => `de ${of} vídeos del censo marcados como cebo`,
    },
    tileViews: {
      en: (k) => `views on them; half are on just ${k} videos`,
      es: (k) => `visitas en ellos; la mitad, en solo ${k} vídeos`,
    },
    tileTemplate: {
      en: (ch, top2) => `of those views are on one description template, copied by ${ch} channels${top2 ? `; 2 of them hold ${top2} of its views` : ''}`,
      es: (ch, top2) => `de esas visitas están en una sola plantilla de descripción, copiada por ${ch} canales${top2 ? `; 2 de ellos reúnen el ${top2} de sus visitas` : ''}`,
    },
    chromeNote: { en: 'The extension is for Chrome on a computer.', es: 'La extensión es para Chrome en el ordenador.' },
    tileBlock: {
      en: (n) => `of ${n} sampled links to file hosts and shorteners flagged by blocklists`,
      es: (n) => `de ${n} enlaces de la muestra a alojadores y acortadores marcados por listas negras`,
    },
    mockChannel: { en: 'Channel name hidden', es: 'Nombre del canal oculto' },
    // A rounded band, not the video's real count: a real count would help someone find the video.
    mockViews: { en: 'Thousands of views', es: 'Miles de visualizaciones' },
    mockLabel: {
      en: 'Baitline on a YouTube video page: the warning appears above the description of a free-cheat video',
      es: 'Baitline en una página de vídeo de YouTube: el aviso aparece encima de la descripción de un vídeo de cheats gratis',
    },
    photoAlt: {
      en: 'Four fishing lures on a rock by a lake: a rubber jig, a red and silver spoon, a plug and an orange spinner, each with its hook',
      es: 'Cuatro señuelos de pesca sobre una roca junto a un lago: un vinilo, una cucharilla roja y plateada, un pez artificial y una cucharilla naranja, cada uno con su anzuelo',
    },
  },
  // Who it is for (pages.jsx): four kinds of reader, each with the part of Baitline that fits them. Each line is
  // before + link + after; DATA stands for the description of the census data on GitHub (docs/DATA.md).
  who: {
    title: { en: 'Who it is for', es: 'Para quién es' },
    items: [
      {
        who: { en: 'Families with a shared PC', es: 'Familias con un PC compartido' },
        link: { en: 'The extension', es: 'La extensión' },
        after: { en: ' warns on the video page, before the click.', es: ' avisa en la página del vídeo, antes del clic.' },
        href: '#extension',
      },
      {
        who: { en: 'Schools', es: 'Centros educativos' },
        before: { en: 'A sheet to print with the lure of the week, at ', es: 'Una hoja para imprimir con el cebo de la semana, en ' },
        link: { en: 'baitline.vercel.app/week', es: 'baitline.vercel.app/week' },
        after: { en: '.', es: '.' },
        href: '/week',
      },
      {
        who: { en: 'Anyone on a phone', es: 'Cualquiera con el móvil' },
        before: { en: 'Paste a video’s link or its description into ', es: 'Pega el enlace de un vídeo o su descripción en ' },
        link: { en: 'the checker on this page', es: 'el comprobador de esta página' },
        after: { en: '. A description is never sent.', es: '. Una descripción no se envía nunca.' },
        href: '#try',
      },
      {
        who: { en: 'Platforms', es: 'Plataformas' },
        link: { en: 'The census data', es: 'Los datos del censo' },
        after: { en: ', open and without names, to measure these lures and catch them sooner.', es: ', abiertos y sin nombres, para medir estos cebos y pillarlos antes.' },
        href: 'DATA',
      },
    ],
  },
  chain: {
    title: { en: 'How a lure takes an account', es: 'Así te roba la cuenta un vídeo cebo' },
    lead: {
      en: 'Leo is 14. He wants an aimbot for Fortnite. Five steps later his Discord, his Roblox and the cards his parents saved in the browser belong to someone else.',
      es: 'Leo tiene 14 años y quiere un aimbot para Fortnite. Cinco pasos después, su Discord, su Roblox y las tarjetas que sus padres guardaron en el navegador son de otro.',
    },
    steps: [
      {
        h: { en: 'A video with thousands of views', es: 'Un vídeo con miles de visitas' },
        p: {
          en: 'It shows a cheat menu working, and the comments say it works. Sometimes the channel is an account stolen from another creator.',
          es: 'Enseña un menú de hacks funcionando y los comentarios dicen que funciona. A veces el canal es una cuenta robada a otro creador.',
        },
      },
      {
        h: { en: 'A link and a password', es: 'Un enlace y una contraseña' },
        p: {
          en: 'The file sits on MediaFire or MEGA inside a ZIP with a password. The password is there so antivirus scanners cannot look inside.',
          es: 'El archivo está en MediaFire o MEGA, dentro de un ZIP con contraseña. La contraseña está para que el antivirus no pueda mirar dentro.',
        },
      },
      {
        h: { en: '“Turn off your antivirus”', es: '«Desactiva el antivirus»' },
        p: {
          en: 'The description says the warning is a false positive. It is the one honest warning in the whole chain.',
          es: 'La descripción dice que el aviso es un falso positivo. Es el único aviso sincero de toda la cadena.',
        },
      },
      {
        h: { en: 'An infostealer runs', es: 'Se ejecuta un infostealer' },
        p: {
          en: 'Programs like Lumma or RedLine copy the browser’s saved logins and session cookies in seconds, then delete themselves.',
          es: 'Programas como Lumma o RedLine copian en segundos los inicios de sesión y las cookies del navegador, y luego se borran.',
        },
      },
      {
        h: { en: 'No password needed', es: 'Sin contraseña' },
        p: {
          en: 'A session cookie works like a festival wristband: whoever wears it gets in, without the password or the code. Then the account posts the same link to all its friends.',
          es: 'Una cookie de sesión es como la pulsera de un festival: quien la lleva entra, sin contraseña y sin código. Después la cuenta manda el mismo enlace a todos sus amigos.',
        },
      },
    ],
    specimenCaption: {
      en: 'Adapted from a real description in the census: title cut, password and links removed.',
      es: 'Adaptada de una descripción real del censo: título recortado, sin contraseña ni enlaces.',
    },
  },
  tryit: {
    title: { en: 'Check before you click', es: 'Comprueba antes de hacer clic' },
    lead: {
      en: 'Paste a description or a link, or just say what it asks you to do. The description and your choices never leave this page; a link sends only the id of the video or post. The optional AI explanation gets only the signs found, never the text.',
      es: 'Pega una descripción o un enlace, o di simplemente qué te pide hacer. Ni la descripción ni lo que elijas salen de esta página; un enlace solo envía el identificador del vídeo o de la publicación. La explicación opcional con IA solo recibe las señales encontradas, nunca el texto.',
    },
    // The three ways in: a description, checked in the page (as before); a link, checked by /api/video or /api/post; or
    // what it asks you to do, for whatever no program can read (src/asks.ts).
    modes: {
      label: { en: 'What do you have?', es: '¿Qué tienes?' },
      text: { en: 'Description', es: 'Descripción' },
      link: { en: 'Link', es: 'Enlace' },
      asks: { en: 'What does it ask you to do?', es: '¿Qué te pide hacer?' },
    },
    pick: { en: 'Lures adapted from the census', es: 'Cebos adaptados del censo' },
    yours: { en: 'Or paste your own', es: 'O pega la tuya' },
    titleField: { en: 'Video title', es: 'Título del vídeo' },
    descField: { en: 'Video description', es: 'Descripción del vídeo' },
    verdict: {
      lure: { en: 'Looks like a lure', es: 'Tiene pinta de cebo' },
      suspicious: { en: 'One warning sign', es: 'Una señal de alarma' },
      clean: { en: 'No warning signs', es: 'Sin señales de alarma' },
    },
    // How many signs were found. One sign with the full verdict is a strong one (a command to paste): it says so.
    found: {
      en: (n, verdict) => (n !== 1 ? `${n} warning signs` : verdict === 'lure' ? 'One warning sign, and this one is enough' : 'One warning sign'),
      es: (n, verdict) => (n !== 1 ? `${n} señales de alarma` : verdict === 'lure' ? 'Una señal de alarma, y con esta basta' : 'Una señal de alarma'),
    },
    signsShort: { en: (n) => (n === 1 ? '1 sign' : `${n} signs`), es: (n) => (n === 1 ? '1 señal' : `${n} señales`) },
    none: { en: 'Nothing here matches the lure signals.', es: 'Aquí nada coincide con las señales de un cebo.' },
    clear: { en: 'Clear', es: 'Borrar' },
    // "Link": web/src/video/ (the link read in the page, the id sent to /api/video or /api/post, the answer shown here).
    // What is only about posts on X and Bluesky, and about sites no program can read, is in `post` below.
    link: {
      field: { en: 'Link of the video or post', es: 'Enlace del vídeo o de la publicación' },
      // The same in both languages: what a shared link looks like.
      placeholder: 'https://youtu.be/…',
      check: { en: 'Check', es: 'Comprobar' },
      checking: { en: 'Checking…', es: 'Comprobando…' },
      note: {
        en: 'Only the id of the video or post is sent, to Baitline’s server, which reads its public text through YouTube API Services, X or Bluesky. The rest of the link stays here.',
        es: 'Solo se envía el identificador del vídeo o de la publicación, al servidor de Baitline, que lee su texto público con los servicios de la API de YouTube, X o Bluesky. El resto del enlace se queda aquí.',
      },
      privacy: { en: 'What is sent for YouTube', es: 'Qué se envía con YouTube' },
      privacyPost: { en: 'for X and Bluesky', es: 'con X y Bluesky' },
      idle: { en: 'Paste a link', es: 'Pega un enlace' },
      steps: [
        { en: 'On YouTube, X or Bluesky, tap Share, then Copy link.', es: 'En YouTube, X o Bluesky, pulsa Compartir y luego Copiar enlace.' },
        { en: 'Paste it in the box: Baitline checks it straight away.', es: 'Pégalo en la casilla: Baitline lo comprueba al momento.' },
        { en: 'Baitline reads only its public text, and opens none of its links.', es: 'Baitline solo lee su texto público, y no abre ninguno de sus enlaces.' },
      ],
      asking: { en: 'Asking YouTube for its title and description.', es: 'Pidiendo a YouTube su título y su descripción.' },
      video: { en: 'Video:', es: 'Vídeo:' },
      none: {
        en: 'Nothing in its title or description matches the lure signals. That does not make a download safe: Baitline cannot see inside files, so keep your antivirus on.',
        es: 'Nada en su título ni en su descripción coincide con las señales de un cebo. Eso no hace segura una descarga: Baitline no puede ver dentro de los archivos, así que deja el antivirus encendido.',
      },
      errors: {
        empty: {
          title: { en: 'Paste a link first', es: 'Primero pega un enlace' },
          body: { en: 'Copy the link of the video or post and paste it in the box.', es: 'Copia el enlace del vídeo o de la publicación y pégalo en la casilla.' },
        },
        notLink: {
          title: { en: 'That is not a link', es: 'Eso no es un enlace' },
          body: {
            en: 'Paste the link of a video or a post. If what you have is its text, paste that as a description.',
            es: 'Pega el enlace de un vídeo o de una publicación. Si lo que tienes es su texto, pégalo como descripción.',
          },
        },
        notVideo: {
          title: { en: 'That link is not a video', es: 'Ese enlace no es un vídeo' },
          body: {
            en: 'It leads to a channel, a playlist or a search. Open the video itself and copy its link.',
            es: 'Lleva a un canal, a una lista o a una búsqueda. Abre el vídeo y copia su enlace.',
          },
        },
        notFound: {
          title: { en: 'Video not found', es: 'Vídeo no encontrado' },
          body: {
            en: 'It is private or deleted, or the link is incomplete. Baitline can only read public videos.',
            es: 'Es privado o se ha borrado, o el enlace está incompleto. Baitline solo puede leer vídeos públicos.',
          },
        },
        daily: {
          title: { en: 'No more checks today', es: 'Por hoy no quedan más' },
          body: {
            en: 'Link checks share a daily allowance from YouTube, and today’s is used up. Try again tomorrow, or paste the video’s description instead: that check runs in this page.',
            es: 'Las comprobaciones de enlaces comparten un cupo diario de YouTube y el de hoy se ha acabado. Prueba mañana, o pega la descripción del vídeo: esa comprobación se hace en esta página.',
          },
        },
        rate: {
          title: { en: 'Too many at once', es: 'Demasiadas seguidas' },
          body: { en: 'A few checks a minute is the limit. Wait a moment and try again.', es: 'El límite son unas pocas por minuto. Espera un momento y vuelve a probar.' },
        },
        disabled: {
          title: { en: 'Link checks are off', es: 'Enlaces desactivados' },
          body: {
            en: 'They are off for now. Paste the video’s description instead: that check runs in this page.',
            es: 'Ahora mismo no funciona. Pega la descripción del vídeo: esa comprobación se hace en esta página.',
          },
        },
        offline: {
          title: { en: 'No connection', es: 'Sin conexión' },
          body: { en: 'Checking a link needs the internet. Pasting a description works without it.', es: 'Comprobar un enlace necesita internet. Pegar una descripción funciona sin conexión.' },
        },
        generic: {
          title: { en: 'That did not work', es: 'No ha funcionado' },
          body: {
            en: 'YouTube did not answer this time. Try again in a moment, or paste the description instead.',
            es: 'Esta vez YouTube no ha respondido. Vuelve a probar dentro de un momento, o pega la descripción.',
          },
        },
      },
      useText: { en: 'Paste the description instead', es: 'Pegar la descripción' },
      // A link pasted into the description box: nothing is sent until the button is pressed.
      found: {
        title: { en: 'That is a link', es: 'Eso es un enlace' },
        body: { en: 'Not a description. Baitline can look it up, and only its id is sent.', es: 'No una descripción. Baitline puede buscarlo, y solo se envía su identificador.' },
        button: { en: 'Check this link', es: 'Comprobar este enlace' },
      },
    },
    // A post on X or Bluesky, and links nobody can read from outside. Texts with a name in them are functions of it.
    post: {
      label: { en: 'Post:', es: 'Publicación:' },
      asking: { en: (site) => `Asking ${site} for the text of the post.`, es: (site) => `Pidiendo a ${site} el texto de la publicación.` },
      evidence: { en: 'What gives it away in this post:', es: 'Lo que lo delata en esta publicación:' },
      none: {
        en: 'Nothing in its words matches the lure signals. That proves nothing: the trap can be in the picture, the video or the link.',
        es: 'Nada en sus palabras coincide con las señales de un cebo. Eso no demuestra nada: la trampa puede estar en la imagen, en el vídeo o en el enlace.',
      },
      xLinks: { en: 'X hides where a post’s links go, so Baitline can’t check them.', es: 'X esconde adónde llevan los enlaces de una publicación, así que Baitline no puede comprobarlos.' },
      errors: {
        closed: {
          title: { en: (site) => `Can’t read ${site}`, es: (site) => `${site} no se puede leer` },
          body: {
            en: (site) => `Baitline can’t read posts from ${site}. Tell it what the post asks you to do.`,
            es: (site) => `Baitline no puede leer publicaciones de ${site}. Dile qué te pide hacer la publicación.`,
          },
        },
        chat: {
          title: { en: (site) => `Can’t read ${site}`, es: (site) => `${site} no se puede leer` },
          body: {
            en: (site) => `Baitline can’t read messages on ${site}. Tell it what the message asks you to do.`,
            es: (site) => `Baitline no puede leer mensajes de ${site}. Dile qué te pide hacer el mensaje.`,
          },
        },
        unknownLink: {
          title: { en: 'Can’t read that page', es: 'Esa página no se puede leer' },
          body: {
            en: 'Baitline never opens links: it only reads posts on YouTube, X and Bluesky. Tell it what the page asks you to do.',
            es: 'Baitline nunca abre enlaces: solo lee publicaciones de YouTube, X y Bluesky. Dile qué te pide hacer la página.',
          },
        },
        notPost: {
          title: { en: 'That link is not a post', es: 'Ese enlace no es una publicación' },
          body: { en: (site) => `Open the post itself on ${site}, tap Share and copy its link.`, es: (site) => `Abre la publicación en ${site}, pulsa Compartir y copia su enlace.` },
        },
        notFound: {
          title: { en: 'Post not found', es: 'Publicación no encontrada' },
          body: {
            en: 'It is private or deleted, or the link is incomplete. If you can see it, tell Baitline what it asks you to do.',
            es: 'Es privada o se ha borrado, o el enlace está incompleto. Si tú la ves, dile a Baitline qué te pide hacer.',
          },
        },
        noText: {
          title: { en: 'No words to read', es: 'No hay texto que leer' },
          body: {
            en: 'That post is only a picture, a video or a link. Tell Baitline what it asks you to do.',
            es: 'Esa publicación es solo una imagen, un vídeo o un enlace. Dile a Baitline qué te pide hacer.',
          },
        },
        daily: {
          title: { en: 'No more checks today', es: 'Por hoy no quedan más' },
          body: { en: 'Baitline can’t read more posts today. You can still tell it what this one asks you to do.', es: 'Hoy Baitline no puede leer más publicaciones. Pero puedes decirle qué te pide hacer esta.' },
        },
        rate: {
          title: { en: 'Too many at once', es: 'Demasiadas seguidas' },
          body: { en: 'A few checks a minute is the limit. Wait a moment and try again.', es: 'El límite son unas pocas por minuto. Espera un momento y vuelve a probar.' },
        },
        disabled: {
          title: { en: 'Post checks are off', es: 'Publicaciones desactivadas' },
          body: { en: 'They are off for now. Tell Baitline what the post asks you to do instead.', es: 'Ahora mismo no funciona. Dile a Baitline qué te pide hacer la publicación.' },
        },
        offline: {
          title: { en: 'No connection', es: 'Sin conexión' },
          body: { en: 'Reading a post needs the internet. Saying what it asks you to do works without it.', es: 'Leer una publicación necesita internet. Decir qué te pide hacer funciona sin conexión.' },
        },
        generic: {
          title: { en: 'That did not work', es: 'No ha funcionado' },
          body: {
            en: (site) => `${site} did not give the text this time. Try again in a moment, or tell Baitline what the post asks you to do.`,
            es: (site) => `Esta vez ${site} no ha dado el texto. Vuelve a probar dentro de un momento, o dile a Baitline qué te pide hacer.`,
          },
        },
      },
      // Under an answer with no warning signs, for a video too.
      useAsks: { en: 'Say what it asks you to do', es: 'Di qué te pide hacer' },
    },
    // "What does it ask you to do?" (web/src/AskPicker.jsx). The asks themselves, their advice and their levels are in
    // src/asks.ts; these are only the words around them.
    asks: {
      legend: { en: 'What does it ask you to do?', es: '¿Qué te pide hacer?' },
      hint: { en: 'Tap everything it asks for', es: 'Toca todo lo que te pida' },
      stays: { en: 'What you choose stays on this page.', es: 'Lo que elijas se queda en esta página.' },
      idle: {
        title: { en: 'Tap what it asks', es: 'Toca lo que te pide' },
        body: {
          en: 'A TikTok video, a message from a friend, a post with no words: if you can see what it asks for, you can check it here.',
          es: 'Un vídeo de TikTok, un mensaje de un amigo, una publicación sin texto: si ves lo que te pide, puedes comprobarlo aquí.',
        },
      },
      why: { en: 'Why', es: 'Por qué' },
      instead: { en: 'Do this instead', es: 'Mejor haz esto' },
      // The same place when nothing on the list was asked: there is nothing to do "instead".
      next: { en: 'What now', es: 'Y ahora' },
      already: { en: 'I already did it', es: 'Ya lo he hecho' },
      see: { en: 'See why', es: 'Ver por qué' },
      clear: { en: 'Start again', es: 'Empezar de nuevo' },
    },
  },
  blocklists: {
    title: { en: 'Blocklists judge the link', es: 'Las listas negras juzgan el enlace' },
    lead: {
      en: 'Blocklists judge links. About half of the lures have no download link in the description that was looked up, so Baitline reads the video itself. Together they catch more than either alone.',
      es: 'Las listas negras juzgan enlaces. Cerca de la mitad de los cebos no tienen en la descripción ningún enlace de descarga que se haya consultado, así que Baitline lee el vídeo. Juntos pillan más que cada uno por separado.',
    },
    clusterTitle: {
      en: (n) => `One hidden link, ${n} channels`,
      es: (n) => `Un enlace escondido, ${n} canales`,
    },
    clusterText: {
      en: 'Each dot is a channel that posted a lure in the last census; each orange centre is one download link. Channels around the same centre handed out exactly the same link.',
      es: 'Cada punto es un canal que publicó un cebo en el último censo; cada centro naranja es un enlace de descarga. Los canales alrededor del mismo centro repartían exactamente el mismo enlace.',
    },
    graphLabel: {
      en: (c, d) => `Network graph: ${c} channels grouped around ${d} shared download links`,
      es: (c, d) => `Grafo de red: ${c} canales agrupados alrededor de ${d} enlaces de descarga compartidos`,
    },
    templateTitle: {
      en: (ch, share, top2) => `One template, ${share} of the views, copied by ${ch} channels${top2 ? `; 2 of them hold ${top2} of it` : ''}`,
      es: (ch, share, top2) => `Una plantilla, el ${share} de las visitas, copiada por ${ch} canales${top2 ? `; 2 de ellos reúnen el ${top2}` : ''}`,
    },
    templateText: {
      en: (t, ch, g) => `Shared links are only part of it. The same description, with only its links, numbers and passwords changed, runs through ${t} templates copied by ${ch} channels. Joined by a link or a template, ${g.channels} channels form ${g.groups} groups; the largest has ${g.largest.channels}.`,
      es: (t, ch, g) => `Los enlaces compartidos son solo una parte. La misma descripción, cambiando solo enlaces, números y contraseñas, se repite en ${t} plantillas copiadas por ${ch} canales. Unidos por un enlace o una plantilla, ${g.channels} canales forman ${g.groups} grupos; el mayor tiene ${g.largest.channels}.`,
    },
    compareTitle: { en: 'Share of lure videos each method catches', es: 'Parte de los vídeos cebo que pilla cada método' },
    compareHow: {
      en: 'Estimated from 280 videos labelled by two AI models told not to look at Baitline’s verdicts; the thin line is the 95 % interval.',
      es: 'Estimado con 280 vídeos etiquetados por dos modelos de IA a los que se pidió no mirar los veredictos de Baitline; la línea fina es el intervalo del 95 %.',
    },
    groupAll: { en: 'All lure videos', es: 'Todos los vídeos cebo' },
    groupLinked: {
      en: (share) => `Only the lures with a download link in the description that was looked up (${share} of them)`,
      es: (share) => `Solo los cebos con un enlace de descarga en la descripción que se consultó (el ${share})`,
    },
    unlinkedNote: {
      en: (share, comment, chat) => `The other ${share} had none: ${comment} of those send you to a comment for it and ${chat} carry a Discord or Telegram invite, and neither was looked up.`,
      es: (share, comment, chat) => `El otro ${share} no llevaba ninguno: un ${comment} de ellos te manda a un comentario y un ${chat} lleva una invitación de Discord o Telegram, y eso no se consultó.`,
    },
    compareNote: {
      en: (n, z, u) => `Every blocklist hit came from a whole domain the lists already knew. Of ${n} sampled links to file hosts, shorteners and similar sites, checked by exact address, they flagged ${z}; VirusTotal had never seen ${u}.`,
      es: (n, z, u) => `Todos los aciertos de las listas vinieron de un dominio entero que ya conocían. De ${n} enlaces de la muestra a alojadores, acortadores y similares, comprobados por su dirección exacta, marcaron ${z}; VirusTotal no había visto nunca ${u}.`,
    },
  },
  census: {
    title: { en: 'The census, twice a day', es: 'El censo, dos veces al día' },
    lead: {
      en: 'A scheduled job searches YouTube for free-cheat videos, scores every result and checks which lures are still up. It reads public metadata only.',
      es: 'Una tarea programada busca en YouTube vídeos de cheats gratis, puntúa cada resultado y comprueba qué cebos siguen publicados. Solo lee metadatos públicos.',
    },
    seen: { en: 'videos checked in the last run', es: 'vídeos revisados en la última pasada' },
    lures: { en: 'flagged as lures', es: 'marcados como cebo' },
    views: { en: 'views on those lures', es: 'visitas de esos cebos' },
    channels: { en: 'channels posting them', es: 'canales que los publican' },
    tracked: { en: 'lures followed over time', es: 'cebos seguidos en el tiempo' },
    removed: { en: 'no longer public', es: 'ya no son públicos' },
    survivalTitle: { en: 'How long a lure stays up', es: 'Cuánto dura un cebo' },
    historyTitle: { en: 'Lures found in each census run', es: 'Cebos encontrados en cada pasada' },
    historyChange: {
      en: 'A label over a bar marks a new set of signals or of searches: counts before and after it are not comparable.',
      es: 'Una etiqueta sobre una barra marca un juego de señales o de búsquedas nuevo: las cifras de antes y de después no se pueden comparar.',
    },
    survivalEmpty: {
      en: (n, d) => `Following ${n} lures for ${d < 1 ? 'less than a day' : d === 1 ? 'one day' : `${d} days`} so far, and none has stopped being public yet. The curve fills in as they stop being public.`,
      es: (n, d) => `Seguimos ${n} cebos desde hace ${d < 1 ? 'menos de un día' : d === 1 ? 'un día' : `${d} días`} y todavía ninguno ha dejado de ser público. La curva se llena a medida que dejan de serlo.`,
    },
    survivalMedian: {
      en: (d) => `Half of the lures were still up after ${d} days.`,
      es: (d) => `La mitad de los cebos seguía publicada a los ${d} días.`,
    },
    updated: { en: 'Last census', es: 'Último censo' },
    trackingSince: {
      en: (d) => `Lures followed since ${d}; if the private tracker is ever lost, the count starts again from that day.`,
      es: (d) => `Cebos seguidos desde el ${d}; si alguna vez se pierde el registro privado, la cuenta vuelve a empezar ese día.`,
    },
    photoAlt: {
      en: 'A tackle box of small ice-fishing lures pinned in rows on foam, each next to its hook',
      es: 'Una caja de pesca con pequeños señuelos clavados en filas sobre espuma, cada uno junto a su anzuelo',
    },
  },
  extension: {
    title: { en: 'The warning sits where they click', es: 'El aviso está donde hacen clic' },
    lead: {
      en: 'The Chrome extension reads the video page with the same signals as the census, quotes the lines that give the lure away, and holds every click on its links until the student chooses.',
      es: 'La extensión de Chrome lee la página del vídeo con las mismas señales que el censo, cita las frases que delatan el cebo y frena cada clic en sus enlaces hasta que el estudiante elige.',
    },
    promises: [
      { en: 'The link stays held even after the warning is folded: a big “Take me back” and a small “Open anyway” are the only ways out.', es: 'El enlace sigue frenado aunque se pliegue el aviso: un «Volver al vídeo» grande y un «Abrir de todos modos» pequeño son las únicas salidas.' },
      { en: 'Also holds the links in the pinned comment, where many lures move the download.', es: 'También frena los enlaces del comentario fijado, donde muchos cebos esconden la descarga.' },
      { en: 'Knows the census list, stored as fingerprints of each video rather than links, so a listed lure is caught even when its text gives nothing away.', es: 'Conoce la lista del censo, guardada como huellas de cada vídeo y no como enlaces, así que pilla un cebo de la lista aunque su texto no lo delate.' },
      { en: 'It only runs on youtube.com (Chrome asks you to allow that when you install it) and sends nothing anywhere. English and Spanish, light and dark.', es: 'Solo funciona en youtube.com (Chrome te pide permiso para eso al instalarla) y no envía nada a ningún sitio. Inglés y español, claro y oscuro.' },
    ],
    install: { en: 'Install it in three steps (Chrome on a computer)', es: 'Instálala en tres pasos (Chrome en el ordenador)' },
    demo: { en: 'Try it first on a test page', es: 'Pruébala antes en una página de prueba' },
    noDev: {
      en: 'If your school does not allow developer mode, use the test page (/demo) or the weekly sheet (/week).',
      es: 'Si tu centro no permite el modo desarrollador, usa la página de prueba (/demo) o la hoja semanal (/week).',
    },
    steps: [
      { en: 'Download the zip from the latest release on GitHub and unzip it into a folder.', es: 'Descarga el zip de la última versión en GitHub y descomprímelo en una carpeta.' },
      { en: 'Open chrome://extensions and turn on Developer mode.', es: 'Abre chrome://extensions y activa el modo desarrollador.' },
      { en: 'Click “Load unpacked” and choose that folder.', es: 'Pulsa «Cargar descomprimida» y elige esa carpeta.' },
    ],
    mockLabel: {
      en: 'The Baitline warning as it appears on a YouTube video page',
      es: 'El aviso de Baitline tal como aparece en la página de un vídeo de YouTube',
    },
  },
  schools: {
    title: { en: 'A lure a week for class', es: 'Un cebo por semana' },
    lead: {
      en: 'Tutors and IT coordinators get the most-watched lure of the week on one page: what it promised, how it hooks, and what to tell a class in one minute.',
      es: 'Tutores y coordinadores TIC reciben el cebo más visto de la semana en una página: qué prometía, cómo engancha y qué contar en clase en un minuto.',
    },
    cardTitle: { en: 'Lure of the week', es: 'Cebo de la semana' },
    promiseText: {
      en: (promise, game, views, when) => `A free ${promise} for ${game}${when ? `, published ${when}` : ''}.${views ? ` ${views} when the census found it.` : ''}`,
      es: (promise, game, views, when) => `Un ${promise} gratis para ${game}${when ? `, publicado ${when}` : ''}.${views ? ` ${views} cuando lo encontró el censo.` : ''}`,
    },
    publishedWeek: { en: (r) => `in the week of ${r}`, es: (r) => `la semana del ${r}` },
    publishedMonth: { en: (x) => `in ${x}`, es: (x) => `en ${x}` },
    publishedYear: { en: (x) => `in ${x}`, es: (x) => `en ${x}` },
    viewsBands: {
      'under a thousand': { en: 'Under a thousand views', es: 'Menos de mil visitas' },
      thousands: { en: 'Thousands of views', es: 'Miles de visitas' },
      'tens of thousands': { en: 'Tens of thousands of views', es: 'Decenas de miles de visitas' },
      'hundreds of thousands': { en: 'Hundreds of thousands of views', es: 'Cientos de miles de visitas' },
      millions: { en: 'Millions of views', es: 'Millones de visitas' },
    },
    titleNote: {
      en: 'Title replaced by a description, date and views approximate: the sheet makes the video hard to find, not impossible.',
      es: 'Título sustituido por una descripción, fecha y visitas aproximadas: la ficha hace difícil encontrar el vídeo, no imposible.',
    },
    titleLabel: { en: 'What kind of video:', es: 'Qué tipo de vídeo:' },
    // What the lure does, as a sentence for a class: "If a free mod menu <comes in a locked ZIP> and <...>".
    tells: {
      run_command: { en: 'asks you to paste a command', es: 'te pide pegar un comando' },
      fake_release: { en: 'has no official version for that device', es: 'no tiene versión oficial para ese aparato' },
      archive_password: { en: 'comes in a ZIP with a password', es: 'viene en un ZIP con contraseña' },
      disable_antivirus: { en: 'asks you to turn off your antivirus or another protection', es: 'te pide apagar el antivirus u otra protección' },
      link_shortener: { en: 'hides its link behind a shortener', es: 'esconde el enlace tras un acortador' },
      file_host: { en: 'sits on a file-sharing site', es: 'está en una web para compartir archivos' },
      undetected_claim: { en: 'promises it is undetected', es: 'promete que es indetectable' },
      link_in_pinned_comment: { en: 'hides its link in a comment or a post', es: 'esconde el enlace en un comentario o una publicación' },
      chat_download: { en: 'is handed out on Discord or Telegram', es: 'se reparte por Discord o Telegram' },
      talks_to_ai: { en: 'carries a sentence that seems written for AI readers', es: 'lleva una frase que parece escrita para lectores de IA' },
    },
    sayFor: {
      en: (promise, tells) => `If a free ${promise} ${tells}, it is not a ${promise}: it is a hook. Nobody gives away one that works.`,
      es: (promise, tells) => `Si un ${promise} gratis ${tells}, no es un ${promise}: es un anzuelo. Nadie regala uno que funcione.`,
    },
    and: { en: 'and', es: 'y' },
    questionsTitle: { en: 'Two questions for the class', es: 'Dos preguntas para la clase' },
    questions: [
      { en: 'Why would anyone give away a working cheat for free?', es: '¿Por qué alguien regalaría un cheat que funciona?' },
      { en: 'What could the person who posted this do with your Discord or your game account?', es: '¿Qué podría hacer quien subió esto con tu Discord o tu cuenta del juego?' },
    ],
    glossaryTitle: { en: 'Words to explain', es: 'Palabras que explicar' },
    glossary: {
      infostealer: { en: 'Infostealer: a program that copies the passwords, open sessions and cards saved on a computer and sends them to the scammer.', es: 'Infostealer: un programa que copia las contraseñas, las sesiones abiertas y las tarjetas guardadas en el ordenador y se las manda al estafador.' },
      executor: { en: 'Executor: a tool that runs cheat scripts inside a game such as Roblox.', es: 'Executor: una herramienta que ejecuta scripts de trampas dentro de un juego como Roblox.' },
      'script hub': { en: 'Script hub: a menu that bundles many cheat scripts for one game.', es: 'Hub de scripts: un menú que junta muchos scripts de trampas para un juego.' },
      'mod menu': { en: 'Mod menu: an in-game menu of cheats, such as unlimited money.', es: 'Menú de mods: un menú de trampas dentro del juego, como dinero infinito.' },
      aimbot: { en: 'Aimbot: a cheat that aims for you in a shooter.', es: 'Aimbot: una trampa que apunta por ti en un juego de disparos.' },
      'robux generator': { en: 'Robux generator: a fake promise of free Robux; none exists.', es: 'Generador de Robux: una promesa falsa de Robux gratis; no existe ninguno.' },
    },
    promiseWords: {
      executor: { en: 'script executor', es: 'executor de scripts' },
      'script hub': { en: 'script hub', es: 'hub de scripts' },
      aimbot: { en: 'aimbot', es: 'aimbot' },
      'mod menu': { en: 'mod menu', es: 'menú de mods' },
      'robux generator': { en: 'Robux generator', es: 'generador de Robux' },
      'hack client': { en: 'hacked client', es: 'cliente hackeado' },
      cheat: { en: 'cheat', es: 'cheat' },
    },
    hookLead: { en: 'Warning signs in the video:', es: 'Señales de alarma en el vídeo:' },
    promised: { en: 'What it promised', es: 'Qué prometía' },
    hook: { en: 'How it hooks', es: 'Cómo engancha' },
    say: { en: 'Say this in class', es: 'Dilo en clase' },
    sayText: {
      en: 'If a free cheat needs a password to unzip and asks you to turn off your antivirus, it is not a cheat: it is a hook. Nobody gives away a working aimbot.',
      es: 'Si un cheat gratis necesita una contraseña para descomprimirlo y te pide desactivar el antivirus, no es un cheat: es un anzuelo. Nadie regala un aimbot que funcione.',
    },
    print: { en: 'Print one A4 page', es: 'Imprimir una hoja A4' },
    // The sheet's own page, /week (web/pages.mjs writes it from the same card as this section: web/src/week/card.js).
    weekLink: { en: 'The sheet’s own page: baitline.vercel.app/week', es: 'La hoja en su propia página: baitline.vercel.app/week' },
    // When the census has no lure of the week, the card shows the first specimen with these words.
    anyGame: { en: 'games', es: 'juegos' },
    examplePromised: { en: 'A free Fortnite aimbot and wallhack.', es: 'Un aimbot y un wallhack gratis para Fortnite.' },
    exampleHook: {
      en: 'A locked ZIP on MediaFire, the password in the description, and “disable / remove antivirus (files are completely clean)”.',
      es: 'Un ZIP con contraseña en MediaFire, la contraseña en la descripción y «desactiva o quita el antivirus (los archivos están limpios)».',
    },
  },
  help: {
    title: { en: 'Downloaded one?', es: '¿Lo has descargado?' },
    checkLink: { en: 'Check the file without opening it, and get your steps in order', es: 'Revisa el archivo sin abrirlo y consigue tus pasos en orden' },
    lead: {
      en: 'Do this now, in this order. An infostealer copies saved logins and open sessions in seconds, so first close those sessions from a clean device, then clean the PC.',
      es: 'Haz esto ya, en este orden. Un infostealer copia en segundos las contraseñas guardadas y las sesiones abiertas: primero cierra esas sesiones desde un dispositivo limpio y después limpia el PC.',
    },
    steps: [
      {
        h: { en: 'Tell an adult and disconnect the PC', es: 'Avisa a un adulto y desconecta el PC' },
        p: {
          en: 'Turn off its Wi-Fi or unplug the cable, and do not log in to anything on it. Parents: thank them for telling you. Telling an adult fast is what saves the accounts.',
          es: 'Apaga su wifi o quita el cable, y no inicies sesión en nada desde él. Si eres madre o padre, dale las gracias por contarlo. Avisar rápido es lo que salva las cuentas.',
        },
      },
      {
        h: { en: 'From your phone, change passwords and sign out everywhere', es: 'Desde el móvil, cambia contraseñas y cierra todas las sesiones' },
        p: {
          en: 'Email first, then Discord, Roblox, Epic Games, Steam, Google and every password that was saved in that browser (on a family PC, the adults’ too: passwords.google.com lists them if Chrome sync was on). Use “sign out of all devices” where it exists, and check the recovery email, phone number and connected apps.',
          es: 'Primero el correo; luego Discord, Roblox, Epic Games, Steam, Google y todas las contraseñas que estaban guardadas en ese navegador (en un PC familiar, también las de los adultos: passwords.google.com las muestra si Chrome sincronizaba). Usa «cerrar sesión en todos los dispositivos» donde exista y revisa el correo y el teléfono de recuperación y las apps conectadas.',
        },
      },
      {
        h: { en: 'Turn on two-step verification', es: 'Activa la verificación en dos pasos' },
        p: {
          en: 'With an authenticator app, on every account above. Closing the sessions threw the thief out; this keeps them out.',
          es: 'Con una app de autenticación, en todas esas cuentas. Cerrar las sesiones ha echado al ladrón; esto hace que no vuelva a entrar.',
        },
      },
      {
        h: { en: 'Then clean the PC', es: 'Después, limpia el PC' },
        p: {
          en: 'Windows Security → Virus & threat protection → Scan options → Full scan. Then run “Microsoft Defender Antivirus (offline scan)” from the same screen: the PC restarts. Delete the ZIP and the folder you extracted. If anything still looks wrong, reinstalling Windows is the safe option.',
          es: 'Seguridad de Windows → Protección antivirus y contra amenazas → Opciones de examen → Examen completo. Después, desde la misma pantalla, el «Examen de Microsoft Defender Antivirus (sin conexión)»: el PC se reinicia. Borra el ZIP y la carpeta que descomprimiste. Si algo sigue raro, reinstalar Windows es lo seguro.',
        },
      },
      {
        h: { en: 'Check saved cards and warn your friends', es: 'Revisa las tarjetas y avisa a tus amigos' },
        p: {
          en: 'If cards were saved in the browser, an adult checks the bank app and calls the bank if anything looks odd. Tell your friends that links sent from your account recently were not from you.',
          es: 'Si había tarjetas guardadas en el navegador, un adulto revisa la app del banco y llama si ve algo raro. Diles a tus amigos que los enlaces que mandó tu cuenta estos días no eran tuyos.',
        },
      },
    ],
    note: {
      en: 'General advice, not a full incident response. Ignore anyone offering to “recover” the account or a “cleaner” for money: that is the next scam. In Spain, INCIBE’s free helpline is 017.',
      es: 'Son consejos generales, no una respuesta completa a un incidente. Ignora a quien te ofrezca «recuperar» la cuenta o un «limpiador» a cambio de dinero: es la siguiente estafa. En España, la línea gratuita de INCIBE es el 017.',
    },
  },
  faq: {
    title: { en: 'Questions we get', es: 'Preguntas frecuentes' },
    items: [
      {
        q: { en: 'Is Baitline an antivirus?', es: '¿Baitline es un antivirus?' },
        a: {
          en: 'No. It never sees the file. It reads the video page and warns before the download. Keep your antivirus on: the lure asks you to turn it off because it works.',
          es: 'No. Nunca ve el archivo. Lee la página del vídeo y avisa antes de la descarga. Deja el antivirus encendido: el cebo te pide apagarlo porque funciona.',
        },
      },
      {
        q: { en: 'Does the extension see what I watch?', es: '¿La extensión ve lo que veo?' },
        a: {
          en: 'It reads the page you are on, inside your browser, and sends nothing anywhere. It has no server to send it to.',
          es: 'Lee la página en la que estás, dentro de tu navegador, y no envía nada a ningún sitio. No tiene un servidor al que enviarlo.',
        },
      },
      {
        q: { en: 'Are all executors and mods malware?', es: '¿Todos los executors y mods son malware?' },
        a: {
          en: 'No, and Baitline does not judge the mod. It flags the delivery: a free download behind a password, a shortener or a chat, with “turn off your antivirus”. Honest mod sites do not need any of that.',
          es: 'No, y Baitline no juzga el mod. Marca la forma de entregarlo: una descarga gratis con contraseña, acortador o chat, y «desactiva el antivirus». Las webs de mods honradas no necesitan nada de eso.',
        },
      },
      {
        q: { en: 'Why not just report the videos?', es: '¿Por qué no denunciar los vídeos y ya?' },
        a: {
          en: 'Please do. But a lure collects views before anyone reports it, and the census measures how long they stay up. The warning works on the day it is posted.',
          es: 'Hazlo. Pero un cebo junta visitas antes de que nadie lo denuncie, y el censo mide cuánto tiempo siguen publicados. El aviso funciona el mismo día que se publica.',
        },
      },
      {
        q: { en: 'Why Developer mode? Isn’t that what scammers ask for?', es: '¿Por qué el modo desarrollador? ¿No es lo que piden los estafadores?' },
        a: {
          en: 'Fair question. The code is open and the extension only runs on youtube.com, but a store listing is the safe way to install anything, so Baitline is on its way to the Chrome Web Store. It works on Chrome on a computer: the dangerous downloads are Windows programs.',
          es: 'Buena pregunta. El código es abierto y la extensión solo funciona en youtube.com, pero lo seguro es instalar desde una tienda, así que Baitline va camino de la Chrome Web Store. Funciona en Chrome en el ordenador: las descargas peligrosas son programas de Windows.',
        },
      },
      {
        q: { en: 'Who made this?', es: '¿Quién lo ha hecho?' },
        a: {
          en: 'Rafa, a 17-year-old vocational student in Málaga, Spain, who studies systems and networks and wants to work in a security operations centre.',
          es: 'Rafa, estudiante de FP de 17 años en Málaga, de Sistemas Microinformáticos y Redes, que quiere trabajar en un centro de operaciones de seguridad.',
        },
      },
    ],
  },
  method: {
    title: { en: 'How we measured it', es: 'Cómo lo medimos' },
    lead: {
      en: 'Every number on this page comes from a script in the repository and can be run again.',
      es: 'Cada cifra de esta página sale de un script del repositorio y se puede volver a calcular.',
    },
    evalTitle: { en: 'Checked against blind labels', es: 'Comprobado con etiquetas a ciegas' },
    evalText: {
      en: (n, humans) => `${n} videos from one census run were labelled by two AI models, Claude Opus and Claude Sonnet, following a written codebook and told not to look at Baitline’s scores. ${humans ? `A person has checked ${humans} of them.` : 'No person has checked the labels yet.'} A control group of honest modding tutorials measures false alarms.`,
      es: (n, humans) => `${n} vídeos de una pasada del censo los etiquetaron dos modelos de IA, Claude Opus y Claude Sonnet, con un manual escrito y la orden de no mirar la puntuación de Baitline. ${humans ? `Una persona ha revisado ${humans}.` : 'Ninguna persona ha revisado aún las etiquetas.'} Un grupo de control de tutoriales de mods honrados mide las falsas alarmas.`,
    },
    baselineNote: {
      en: (p) => `Most videos these searches return are lures (about ${p}), so the first row flags every video: a method has to beat it on precision.`,
      es: (p) => `La mayoría de los vídeos que devuelven estas búsquedas son cebos (cerca del ${p}), así que la primera fila los marca todos: un método tiene que ganarle en precisión.`,
    },
    pending: {
      en: 'The blind labelling of this census is still running; the scores appear here when it finishes.',
      es: 'El etiquetado a ciegas de este censo sigue en marcha; las cifras aparecen aquí cuando termine.',
    },
    precision: { en: 'Precision', es: 'Precisión' },
    bounds: { en: (r) => `bounds ${r}`, es: (r) => `cotas ${r}` },
    recall: { en: 'Recall', es: 'Exhaustividad' },
    method: { en: 'Method', es: 'Método' },
    agreement: {
      en: (a, k) => `The two models agreed on ${a} of the videos (Cohen’s kappa ${k}). Two models of one family agreeing shows consistency, not that they are right.`,
      es: (a, k) => `Los dos modelos coincidieron en el ${a} de los vídeos (kappa de Cohen ${k}). Que coincidan dos modelos de la misma familia muestra coherencia, no que acierten.`,
    },
    control: {
      en: (f, n, hi) => `Control group: ${f} of ${n} honest tutorials flagged by mistake (at most ${hi} with 95 % confidence).`,
      es: (f, n, hi) => `Grupo de control: ${f} de ${n} tutoriales honrados marcados por error (como mucho un ${hi}, con un 95 % de confianza).`,
    },
    finding: {
      en: (f) => `A finding from the labelling: ${f.videos} videos from ${f.channels} channels (${f.topChannelVideos} of them from one) carried the same sentence: “${f.sentence}” It appears aimed at AI readers, such as an automated moderator, or left over from a description written with an AI tool; the text alone cannot tell which. Baitline now counts it as one signal.`,
      es: (f) => `Un hallazgo del etiquetado: ${f.videos} vídeos de ${f.channels} canales (${f.topChannelVideos} de uno solo) llevaban la misma frase: «${f.sentence}» Parece dirigida a lectores de IA, como un moderador automático, o sobrante de una descripción escrita con una IA; el texto solo no permite saberlo. Baitline la cuenta ahora como una señal.`,
    },
    rulesTitle: { en: 'What Baitline never does', es: 'Lo que Baitline nunca hace' },
    rules: [
      { en: 'Visit, resolve or download any link found in a video.', es: 'Visitar, resolver o descargar un enlace de un vídeo.' },
      { en: 'Publish a link that still works: every one is defanged.', es: 'Publicar un enlace que funcione: todos van desactivados.' },
      { en: 'Name a channel: many lure channels were stolen from real creators.', es: 'Nombrar un canal: muchos canales cebo se los robaron a creadores reales.' },
      { en: 'Say “infected”: a view is not an infection.', es: 'Decir «infectado»: una visita no es una infección.' },
    ],
    limitsTitle: { en: 'Limits', es: 'Límites' },
    limits: [
      { en: 'Labels come from two AI models of the same family; no panel of experts has checked them.', es: 'Las etiquetas son de dos modelos de IA de la misma familia; ningún panel de expertos las ha revisado.' },
      { en: 'The full warning needs two signals that agree (one signal gets a small note), except a command to paste, which is enough on its own. Measured on the first signal set, that missed about three lures in four: a warning you can trust, not a net that catches everything.', es: 'El aviso completo necesita dos señales que coincidan (con una sale una nota pequeña), salvo un comando que pegar, que basta por sí solo. Medido con el primer juego de señales, se escapaban unos tres de cada cuatro cebos: un aviso del que te puedes fiar, no una red que lo pilla todo.' },
      { en: 'What runs today (v3.0, with Spanish and more kinds of downloads) is not what was measured (v1), and it was tuned partly on that evaluation’s mistakes: only a new sample can measure it.', es: 'Lo que funciona hoy (v3.0, con español y más tipos de descargas) no es lo que se midió (v1), y se ajustó en parte con los fallos de esa evaluación: solo una muestra nueva puede medirlo.' },
      { en: 'The two AI annotators read descriptions that include sentences written for AI readers.', es: 'Los dos anotadores de IA leyeron descripciones con frases escritas para lectores de IA.' },
      { en: 'A lure is judged from its text; no file was ever downloaded to confirm it.', es: 'Un cebo se juzga por su texto; nunca se descargó un archivo para confirmarlo.' },
      { en: 'The Spanish searches mostly found lures written in English. The language of the descriptions was not measured.', es: 'Las búsquedas en español encontraron sobre todo cebos escritos en inglés. El idioma de las descripciones no se midió.' },
      { en: 'The extension holds clicks, not the right-click menu or “copy link address”.', es: 'La extensión frena los clics, no el menú del botón derecho ni «copiar dirección del enlace».' },
    ],
    docs: { en: 'Read the full evaluation', es: 'Leer la evaluación completa' },
  },
  footer: {
    privacy: { en: 'Privacy', es: 'Privacidad' },
    made: {
      en: 'Built by Rafa (Ruby570bocadito), a 17-year-old vocational student in Málaga, for Cosmo Hacks 2026, Middle/High School division.',
      es: 'Hecho por Rafa (Ruby570bocadito), estudiante de FP de 17 años en Málaga, para Cosmo Hacks 2026, división Middle/High School.',
    },
    ai: {
      en: 'Built with help from Claude (Anthropic) for research, code and writing; every number was checked by running the scripts.',
      es: 'Hecho con ayuda de Claude (Anthropic) para la investigación, el código y los textos; cada cifra se comprobó ejecutando los scripts.',
    },
    photos: { en: 'Photographs', es: 'Fotografías' },
    license: { en: 'MIT licence', es: 'Licencia MIT' },
  },
};

// The test page at /demo (web/pages.mjs writes it; web/src/demo/demo.js runs it). A separate export, so the page's
// script carries these words and not the whole site's. The extension's own words come from extension/_locales/en and extension/i18n/es.json.
export const DEMO = {
  docTitle: { en: 'Try the Baitline extension on a test page · Baitline', es: 'Prueba la extensión Baitline en una página de prueba · Baitline' },
  description: {
    en: 'A page that imitates a YouTube video and runs the real code of the Baitline extension: click the fake download link and see the warning and the held link. Every link is fake.',
    es: 'Una página que imita un vídeo de YouTube y ejecuta el código real de la extensión Baitline: pulsa el enlace de descarga falso y mira el aviso y el enlace frenado. Todos los enlaces son falsos.',
  },
  h1: { en: 'Test page that imitates a YouTube video.', es: 'Página de prueba que imita un vídeo de YouTube.' },
  h1Fake: { en: 'Every link is fake.', es: 'Todos los enlaces son falsos.' },
  lead: {
    en: 'It runs the real code of the Baitline extension on a made-up video. Click the download link in the description and see what happens.',
    es: 'Ejecuta el código real de la extensión Baitline sobre un vídeo inventado. Pulsa el enlace de descarga de la descripción y mira qué pasa.',
  },
  phone: {
    en: 'On a phone? The real extension is for Chrome on a computer. This page works here too, so you can see what it does.',
    es: '¿Estás en el móvil? La extensión de verdad es para Chrome en el ordenador. Esta página funciona también aquí, así que puedes ver lo que hace.',
  },
  stage: { en: 'Imitation of a YouTube video page, with a made-up video', es: 'Imitación de una página de vídeo de YouTube, con un vídeo inventado' },
  stepsTitle: { en: 'Try it in a minute', es: 'Pruébalo en un minuto' },
  steps: [
    { en: 'The warning appears above the description, quoting the lines that give the lure away.', es: 'El aviso aparece encima de la descripción y cita las frases que delatan el cebo.' },
    { en: 'Click the download link in the description, or a link in the pinned comment.', es: 'Pulsa el enlace de descarga de la descripción, o un enlace del comentario fijado.' },
    { en: 'Choose “Take me back”. “Open anyway” is harmless here: no link leads anywhere.', es: 'Elige «Volver al vídeo». «Abrir de todos modos» aquí no hace daño: ningún enlace lleva a ningún sitio.' },
  ],
  done: { en: 'done', es: 'hecho' },
  videosTitle: { en: 'Videos on this test page', es: 'Vídeos de esta página de prueba' },
  videos: {
    lure: { name: { en: 'A lure', es: 'Un cebo' }, hint: { en: 'The full warning; its links are held', es: 'El aviso completo; sus enlaces se frenan' } },
    one: { name: { en: 'One warning sign', es: 'Una señal de alarma' }, hint: { en: 'A small note; nothing is held', es: 'Una nota pequeña; no se frena nada' } },
    fair: { name: { en: 'A normal video', es: 'Un vídeo normal' }, hint: { en: 'No warning; its links go through', es: 'Sin aviso; sus enlaces pasan' } },
  },
  realTitle: { en: 'The real extension', es: 'La extensión de verdad' },
  real: {
    en: 'It is for Chrome on a computer, runs only on youtube.com and sends nothing anywhere.',
    es: 'Es para Chrome en el ordenador, solo funciona en youtube.com y no envía nada a ningún sitio.',
  },
  install: { en: 'How to install it', es: 'Cómo instalarla' },
  back: { en: 'Back to Baitline', es: 'Volver a Baitline' },
  toast: {
    open: {
      en: 'You chose “Open anyway”. On YouTube the link would open now; on this test page it leads nowhere.',
      es: 'Has elegido «Abrir de todos modos». En YouTube el enlace se abriría ahora; en esta página de prueba no lleva a ningún sitio.',
    },
    pass: {
      en: 'Baitline let this click through: this video is not flagged as a lure. On this test page the link leads nowhere.',
      es: 'Baitline ha dejado pasar este clic: este vídeo no está marcado como cebo. En esta página de prueba el enlace no lleva a ningún sitio.',
    },
    other: { en: 'On this test page no link leads anywhere.', es: 'En esta página de prueba ningún enlace lleva a ningún sitio.' },
  },
  close: { en: 'Close this message', es: 'Cerrar este mensaje' },
  noscript: {
    en: 'This test page needs JavaScript: it runs the code of the Baitline extension.',
    es: 'Esta página de prueba necesita JavaScript: ejecuta el código de la extensión Baitline.',
  },
  photo: { en: 'Photograph in the player', es: 'Fotografía del reproductor' },
  // YouTube's own words around the video, as YouTube writes them in each language.
  yt: {
    subscribe: { en: 'Subscribe', es: 'Suscribirse' },
    more: { en: '…more', es: '...más' },
    less: { en: 'Show less', es: 'Mostrar menos' },
    comments: { en: (n) => `${n} Comments`, es: (n) => `${n} comentarios` },
    pinned: { en: (who) => `Pinned by ${who}`, es: (who) => `Fijado por ${who}` },
  },
};

// The printable sheet at /week (web/pages.mjs writes it from the lure-of-the-week card, web/src/week/card.js).
export const WEEK = {
  docTitle: { en: 'Lure of the week, an A4 sheet for class · Baitline', es: 'Cebo de la semana, una hoja A4 para clase · Baitline' },
  description: {
    en: 'The most-watched lure of the week on one A4 sheet for class: what it promised, how it hooks, what to say in one minute and two questions.',
    es: 'El cebo más visto de la semana en una hoja A4 para clase: qué prometía, cómo engancha, qué decir en un minuto y dos preguntas.',
  },
  week: { en: (range) => `Week: ${range}`, es: (range) => `Semana: ${range}` },
  census: { en: (day) => `From the Baitline census of ${day}.`, es: (day) => `Del censo de Baitline del ${day}.` },
  example: {
    en: 'The last census has no lure of the week, so this sheet shows an example adapted from an earlier one.',
    es: 'El último censo no tiene cebo de la semana, así que esta hoja muestra un ejemplo adaptado de uno anterior.',
  },
  tutorTitle: { en: 'For tutors', es: 'Para tutores' },
  tutor: {
    en: 'If a student has downloaded one, tell their family within the hour. In Spain, INCIBE’s free helpline is 017. Step-by-step help: baitline.vercel.app/#help',
    es: 'Si un alumno se ha descargado uno, avisa a su familia en menos de una hora. En España, INCIBE atiende gratis en el 017. Ayuda paso a paso: baitline.vercel.app/#help',
  },
  notAntivirus: { en: 'Baitline is not an antivirus: keep yours on.', es: 'Baitline no es un antivirus: deja el tuyo encendido.' },
  helpLink: 'baitline.vercel.app/#help',
  share: { en: 'baitline.vercel.app/week · Free to print and share', es: 'baitline.vercel.app/week · Puedes imprimirla y compartirla' },
  back: { en: 'Back to Baitline', es: 'Volver a Baitline' },
};
