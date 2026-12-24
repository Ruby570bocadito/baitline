// Words in English and Spanish that more than one part of the site uses: the names of the signs, the checker's answers about
// a link, the sheet for class, and the pages /demo and /week. The home page's own words are in web/src/abismo/copy.js.
// Signal names as shown on the page, the same wording as the extension's own (extension/_locales/en, extension/i18n/es.json).
export const SIGNAL_LABELS = {
  run_command: { en: 'Asks you to paste or run a command: this sign alone is enough', es: 'Te pide pegar o ejecutar un comando: con esta señal basta' },
  fake_release: { en: 'Offers a game with no official version for that device', es: 'Ofrece un juego sin versión oficial para ese aparato' },
  archive_password: { en: 'Gives a password for a locked archive', es: 'Da la contraseña de un archivo bloqueado' },
  disable_antivirus: { en: 'Asks you to turn off your antivirus or another protection', es: 'Te pide desactivar el antivirus o similar' },
  link_shortener: { en: 'Hides the download behind a link shortener', es: 'Esconde la descarga tras un acortador' },
  file_host: { en: 'Download is a file on a sharing site', es: 'La descarga es un archivo en una web de alojamiento' },
  undetected_claim: { en: 'Promises “undetected”, “no ban” or “virus free”', es: 'Promete «indetectable», «sin baneo» o «sin virus»' },
  link_in_pinned_comment: { en: 'Moves the download link to a comment or a post', es: 'Pasa el enlace de descarga a un comentario o una publicación' },
  chat_download: { en: 'Sends you to a Discord or Telegram chat for the download', es: 'Te manda a un chat de Discord o Telegram para descargar' },
  talks_to_ai: { en: 'Carries a sentence that seems written for AI readers', es: 'Lleva una frase que parece escrita para lectores de IA' },
  bait_title: { en: 'Title offers a cheat, a crack or a hacked app', es: 'El título ofrece un truco, un crack o una app pirateada' },
  download_link: { en: 'Download link doesn’t go to an official store', es: 'El enlace de la descarga no lleva a una tienda oficial' },
};

// The checker (web/src/abismo/sections/Check.jsx): the answers about a link, about a post, and the words around "What does
// it ask you to do?". The rest of the home page's words are its own (web/src/abismo/copy.js).
export const TRYIT = {
  // How many signs were found. One sign with the full verdict is a strong one (a command to paste): it says so.
  found: {
    en: (n, verdict) => (n !== 1 ? `${n} warning signs` : verdict === 'lure' ? 'One warning sign, and this one is enough' : 'One warning sign'),
    es: (n, verdict) => (n !== 1 ? `${n} señales de alarma` : verdict === 'lure' ? 'Una señal de alarma, y con esta basta' : 'Una señal de alarma'),
  },
  // A link: web/src/video/ (the link read in the page, the id sent to /api/video or /api/post, the answer shown here).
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
    sent: { en: 'What is sent', es: 'Qué se envía' },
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
          en: 'Paste the link of a video or a post. If what you have is its text, check the text instead.',
          es: 'Pega el enlace de un vídeo o de una publicación. Si lo que tienes es su texto, comprueba el texto.',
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
    useText: { en: 'Paste the text instead', es: 'Mejor pegar el texto' },
    // A link pasted into the text box: nothing is sent until the button is pressed.
    found: {
      title: { en: 'That is a link', es: 'Eso es un enlace' },
      body: { en: 'Baitline can look it up. Only its id is sent, and only when you press the button.', es: 'Baitline puede buscarlo. Solo se envía su identificador, y solo cuando pulses el botón.' },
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
  // "What does it ask you to do?" (web/src/abismo/sections/Check.jsx). The asks themselves, their advice and their levels are in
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
};

// What the pages beside the home page share with it: the sheet for class (web/src/week/card.js) and a few labels.
export const C = {
  nav: { lang: { en: 'Language', es: 'Idioma' } },
  hero: { downloaded: { en: 'Downloaded something? Start here', es: '¿Lo has descargado? Empieza aquí' } },
  tryit: TRYIT,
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
      // bait_title has no words here: the sentence already starts with what the title offers.
      download_link: { en: 'is handed out away from any official store', es: 'se reparte fuera de cualquier tienda oficial' },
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
  // The way to have Baitline on that phone: /app.
  phoneLink: { en: 'Get Baitline on your phone', es: 'Lleva Baitline en tu móvil' },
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
