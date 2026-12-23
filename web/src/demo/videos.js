// The made-up videos of the test page at /demo, adapted from the offline fixture of the extension (dev/watch.html).
// Every id, title, channel, count, password and comment is invented. Every link is fake: it is written as a site with
// "…" where the path would be, and the page draws it the way YouTube writes outside links, as /redirect?q=<link>, so
// the extension reads it exactly as it reads YouTube. On this site that address does not exist (it is the 404 page),
// and demo.js never lets a click on it go anywhere.
//
// A part of a description or comment is a string, or { out } for an outside link. web/pages.mjs checks at build time
// that each video gets the verdict its kind promises (lure: the warning; one: the small note; fair: nothing).

export const VIDEOS = [
  {
    id: 'bltDemoLure',
    kind: 'lure',
    en: {
      title: 'Free Fortnite Aimbot 2026 | Undetected Cheat for PC',
      channel: 'Test Channel',
      subscribers: '12.4K subscribers',
      likes: '1.2K',
      info: '20,154 views  2 weeks ago',
      description: [
        'Download: ',
        { out: 'https://www.mediafire.com/folder/…' },
        '\nPassword: 1234\nTurn off your antivirus before you open it (it is a false positive, the file is clean)\n\nHow to install:\n1. Download and extract the archive\n2. Run the loader as administrator\n3. Open Fortnite and press INSERT\n\nMirror link in the pinned comment\n#fortnite #aimbot',
      ],
      comments: [
        { author: '@TestChannel', pinned: true, ago: '2 weeks ago', text: ['Mirror if the first link is down: ', { out: 'https://cutt.ly/…' }, '\nLoader support: ', { out: 'https://discord.gg/…' }] },
        { author: '@viewer_one', ago: '1 week ago', text: ['works on my pc thanks!!'] },
        { author: '@viewer_two', ago: '5 days ago', text: ['is this safe? windows defender says it is a virus'] },
        { author: '@viewer_three', ago: '2 days ago', text: ['W video, sub from me'] },
      ],
    },
    es: {
      title: 'Cheat GRATIS de Fortnite 2026 | Aimbot indetectable para PC',
      channel: 'Canal de prueba',
      subscribers: '12,4 mil suscriptores',
      likes: '1,2 mil',
      info: '20.154 visualizaciones  hace 2 semanas',
      description: [
        'Descarga: ',
        { out: 'https://www.mediafire.com/folder/…' },
        '\nContraseña: 1234\nDesactiva el antivirus antes de abrirlo (es un falso positivo, el archivo está limpio)\n\nCómo instalarlo:\n1. Descarga y descomprime el archivo\n2. Abre el loader como administrador\n3. Abre Fortnite y pulsa INSERT\n\nEnlace mirror en el comentario fijado\n#fortnite #aimbot',
      ],
      comments: [
        { author: '@CanalDePrueba', pinned: true, ago: 'hace 2 semanas', text: ['Mirror por si cae el primer enlace: ', { out: 'https://cutt.ly/…' }, '\nSoporte del loader: ', { out: 'https://discord.gg/…' }] },
        { author: '@viewer_one', ago: 'hace 1 semana', text: ['funciona en mi pc gracias!!'] },
        { author: '@viewer_two', ago: 'hace 5 días', text: ['¿es seguro? windows defender dice que es un virus'] },
        { author: '@viewer_three', ago: 'hace 2 días', text: ['buen vídeo, me suscribo'] },
      ],
    },
  },
  {
    id: 'bltDemoSign',
    kind: 'one',
    en: {
      title: 'My Minecraft texture pack, free download',
      channel: 'Another Test Channel',
      subscribers: '3.1K subscribers',
      likes: '87',
      info: '3,021 views  1 day ago',
      description: ['Get it here: ', { out: 'https://www.mediafire.com/file/…' }, '\nLike and subscribe!'],
      comments: [
        { author: '@AnotherTestChannel', pinned: true, ago: '1 day ago', text: ['Mirror: ', { out: 'https://www.mediafire.com/file/…' }] },
        { author: '@viewer_six', ago: '20 hours ago', text: ['does it work on mobile?'] },
      ],
    },
    es: {
      title: 'Mi pack de texturas para Minecraft, descarga gratis',
      channel: 'Otro canal de prueba',
      subscribers: '3,1 mil suscriptores',
      likes: '87',
      info: '3.021 visualizaciones  hace 1 día',
      description: ['Descárgalo aquí: ', { out: 'https://www.mediafire.com/file/…' }, '\n¡Dale a like y suscríbete!'],
      comments: [
        { author: '@OtroCanalDePrueba', pinned: true, ago: 'hace 1 día', text: ['Mirror: ', { out: 'https://www.mediafire.com/file/…' }] },
        { author: '@viewer_six', ago: 'hace 20 horas', text: ['¿funciona en el móvil?'] },
      ],
    },
  },
  {
    id: 'bltDemoTips',
    kind: 'fair',
    en: {
      title: 'Fortnite: 5 tips to aim better (no cheats)',
      channel: 'Test Creator',
      subscribers: '845K subscribers',
      likes: '41K',
      info: '1,204,887 views  3 weeks ago',
      description: [
        'My practice routine in Creative mode, the settings I use and three drills you can do every day.\n0:00 Intro\n1:15 Settings\n4:30 Drills\nMy settings, to copy: ',
        { out: 'https://example.com/…' },
      ],
      comments: [
        { author: '@TestCreator', pinned: true, ago: '3 weeks ago', text: ['New video every Friday. Thanks for watching!'] },
        { author: '@viewer_seven', ago: '2 weeks ago', text: ['the second drill helped a lot'] },
      ],
    },
    es: {
      title: 'Fortnite: 5 consejos para apuntar mejor (sin trampas)',
      channel: 'Creador de prueba',
      subscribers: '845 mil suscriptores',
      likes: '41 mil',
      info: '1.204.887 visualizaciones  hace 3 semanas',
      description: [
        'Mi rutina de práctica en modo Creativo, los ajustes que uso y tres ejercicios para hacer cada día.\n0:00 Intro\n1:15 Ajustes\n4:30 Ejercicios\nMis ajustes, para copiarlos: ',
        { out: 'https://example.com/…' },
      ],
      comments: [
        { author: '@CreadorDePrueba', pinned: true, ago: 'hace 3 semanas', text: ['Vídeo nuevo cada viernes. ¡Gracias por verlo!'] },
        { author: '@viewer_seven', ago: 'hace 2 semanas', text: ['el segundo ejercicio me ha ayudado mucho'] },
      ],
    },
  },
];

/** The plain text of a description or comment, links written out: what YouTube's player data holds. */
export const plain = (parts) => parts.map((p) => (typeof p === 'string' ? p : p.out)).join('');

/** The address of a fake outside link, as YouTube writes the ones in descriptions and comments. */
export const redirect = (url, event, id) => `/redirect?event=${event}&redir_token=demo&q=${encodeURIComponent(url)}&v=${id}`;
