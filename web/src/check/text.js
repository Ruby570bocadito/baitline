// Every word of /check, in English and Spanish (Spain). The static page (web/check-page.mjs) writes both and its
// stylesheet shows one; the page script (page.js) builds the results in the language on screen. The advice of part 2
// says what the site's own help section says (C.help in web/src/content.js), made personal by the four answers.

/** @typedef {{ en: string, es: string }} Both */

const nf = { en: new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }), es: new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }) };
const nf2 = { en: new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2, minimumFractionDigits: 1 }), es: new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2, minimumFractionDigits: 1 }) };
const nfInt = { en: new Intl.NumberFormat('en-GB'), es: new Intl.NumberFormat('es-ES') };

/** A size as Windows shows it (1 KB = 1,024 bytes). */
export function size(/** @type {number} */ n, /** @type {'en' | 'es'} */ lang) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '?';
  if (n < 1024) return lang === 'es' ? `${nfInt.es.format(n)} bytes` : `${nfInt.en.format(n)} bytes`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return `${nf[lang].format(v)} ${units[u]}`;
}
/** A share as a percentage: 98% in English, 98 % in Spanish. */
export const percent = (/** @type {number} */ share, /** @type {'en' | 'es'} */ lang) => (lang === 'es' ? `${Math.round(share * 100)} %` : `${Math.round(share * 100)}%`);
export const decimal = (/** @type {number} */ v, /** @type {'en' | 'es'} */ lang) => nf2[lang].format(v);
export const count = (/** @type {number} */ v, /** @type {'en' | 'es'} */ lang) => nfInt[lang].format(v);
/** The largest file the page fingerprints, in words. */
export const MAX_WORDS = { en: '1 GB', es: '1 GB' };

const PART2 = { en: ' If you did, go to part 2.', es: ' Si ya lo hiciste, ve a la parte 2.' };
const DONT_OPEN = { en: " Don’t open it; if you did, go to part 2.", es: ' No lo abras; si ya lo abriste, ve a la parte 2.' };
const DONT_RUN = { en: " Don’t run it; if you did, go to part 2.", es: ' No lo ejecutes; si ya lo hiciste, ve a la parte 2.' };

/** What built a program (build.js): the name for the "Made with" line, a title and one plain line on what it means for a
 *  "free cheat". Always how it was made, never that it is harmful: normal tools are built every one of these ways. */
const BUILDS = {
  pyinstaller: {
    level: 'warn',
    label: { en: (/** @type {string} */ v) => `Python${v ? ` ${v}` : ''}, packed into an .exe with PyInstaller`, es: (/** @type {string} */ v) => `Python${v ? ` ${v}` : ''}, empaquetado en un .exe con PyInstaller` },
    title: { en: 'A Python program packed into an .exe', es: 'Un programa de Python empaquetado en un .exe' },
    line: {
      en: 'A Python program packed into an .exe is a common way free-cheat stealers are shipped. Many normal tools are built like this too, so it only says how it was made.',
      es: 'Un programa de Python empaquetado en un .exe es una forma habitual de repartir ladrones de cuentas como cheats gratis. Muchas herramientas normales se hacen así también, así que solo dice cómo se hizo.',
    },
  },
  pkg: {
    level: 'warn',
    label: { en: () => 'Node.js (JavaScript), packed into an .exe with pkg', es: () => 'Node.js (JavaScript), empaquetado en un .exe con pkg' },
    title: { en: 'A Node.js program packed with pkg', es: 'Un programa de Node.js empaquetado con pkg' },
    line: {
      en: 'JavaScript packed into an .exe is easy to build and to change, and some free-cheat stealers are shipped this way. Normal tools use it too.',
      es: 'El JavaScript empaquetado en un .exe es fácil de hacer y de cambiar, y algunos ladrones de cuentas como cheats gratis se reparten así. Las herramientas normales también lo usan.',
    },
  },
  sea: {
    level: 'warn',
    label: { en: () => 'Node.js (JavaScript), as a single executable application', es: () => 'Node.js (JavaScript), como aplicación ejecutable única' },
    title: { en: 'A Node.js single executable application', es: 'Una aplicación ejecutable única de Node.js' },
    line: {
      en: 'A JavaScript program stuck inside a copy of Node.js. Some free-cheat stealers use this trick; normal tools do too.',
      es: 'Un programa de JavaScript metido dentro de una copia de Node.js. Algunos ladrones de cuentas como cheats gratis usan este truco; las herramientas normales también.',
    },
  },
  electron: {
    level: 'info',
    label: { en: () => 'Electron (a web page in its own window, with a browser inside)', es: () => 'Electron (una página web en su propia ventana, con un navegador dentro)' },
    title: { en: 'An app built on Electron', es: 'Una app hecha con Electron' },
    line: {
      en: 'It has a whole browser inside. Many normal apps are built like this, and so are some fake cheat launchers. It also explains why browser words can show up inside it.',
      es: 'Lleva un navegador entero dentro. Muchas apps normales se hacen así, y también algunos lanzadores de cheats falsos. Además explica por qué pueden aparecer palabras de navegadores dentro.',
    },
  },
  autoit: {
    level: 'warn',
    label: { en: () => 'AutoIt (a script packed into an .exe)', es: () => 'AutoIt (un script empaquetado en un .exe)' },
    title: { en: 'An AutoIt script packed into an .exe', es: 'Un script de AutoIt empaquetado en un .exe' },
    line: {
      en: 'AutoIt is made to click and type for you. Cheat and macro tools use it a lot, and some loaders hide their steps in it.',
      es: 'AutoIt sirve para hacer clics y teclear por ti. Los cheats y las macros lo usan mucho, y algunos cargadores esconden ahí sus pasos.',
    },
  },
  go: {
    level: 'info',
    label: { en: () => 'Go', es: () => 'Go' },
    title: { en: 'A program written in Go', es: 'Un programa escrito en Go' },
    line: {
      en: 'Go makes one big file with nothing to install. It suits small tools, and some stealers too, so it only says how it was made.',
      es: 'Go hace un solo archivo grande que no se instala. Va bien para herramientas pequeñas, y también para algunos ladrones, así que solo dice cómo se hizo.',
    },
  },
  nsis: {
    level: 'info',
    label: { en: () => 'An NSIS installer', es: () => 'Un instalador NSIS' },
    title: { en: 'Made with the NSIS installer', es: 'Hecho con el instalador NSIS' },
    line: {
      en: 'An NSIS installer unpacks files and runs steps when you open it. Many normal programs use it, and some fake cheats use it to hide what they put on your PC.',
      es: 'Un instalador NSIS saca archivos y ejecuta pasos al abrirlo. Muchos programas normales lo usan, y algunos cheats falsos lo usan para esconder lo que ponen en tu PC.',
    },
  },
  inno: {
    level: 'info',
    label: { en: () => 'An Inno Setup installer', es: () => 'Un instalador Inno Setup' },
    title: { en: 'Made with the Inno Setup installer', es: 'Hecho con el instalador Inno Setup' },
    line: {
      en: 'An Inno Setup installer unpacks files and runs steps when you open it. Many normal programs use it, and some fake cheats use it to hide what they put on your PC.',
      es: 'Un instalador Inno Setup saca archivos y ejecuta pasos al abrirlo. Muchos programas normales lo usan, y algunos cheats falsos lo usan para esconder lo que ponen en tu PC.',
    },
  },
  dotnet: {
    level: 'info',
    label: { en: () => '.NET (C#, VB.NET)', es: () => '.NET (C#, VB.NET)' },
    title: { en: 'A .NET program', es: 'Un programa de .NET' },
    line: {
      en: '.NET is easy to build with, and many free cheats, and the stealers hiding behind them, are written in it. Most .NET programs are normal.',
      es: '.NET es fácil para programar, y muchos cheats gratis, y los ladrones que se esconden tras ellos, se escriben con él. La mayoría de los programas .NET son normales.',
    },
  },
};
/** The signs of the builds that are worth a line of their own in the list (the others show in the program's table). */
const BUILD_SIGNS = Object.fromEntries(Object.entries(BUILDS).map(([id, b]) => [`build-${id}`, { title: b.title, text: b.line }]));

export const T = {
  builds: BUILDS,
  // --- the static page ------------------------------------------------------------------------------------------------
  page: {
    docTitle: { en: 'Downloaded it already? Check the file · Baitline', es: '¿Ya lo has descargado? Revisa el archivo · Baitline' },
    description: {
      en: 'Check a download without opening it (the file never leaves your device) and, if you opened it, get your steps in order.',
      es: 'Revisa una descarga sin abrirla (el archivo no sale de tu dispositivo) y, si la abriste, consigue tus pasos en orden.',
    },
    lang: { en: 'Language', es: 'Idioma' },
    h1: { en: 'Downloaded it already?', es: '¿Ya lo has descargado?' },
    lead: {
      en: 'Leave it closed. First check the file here, without opening it. Then, if you did open it, answer four questions and get your steps in order.',
      es: 'Déjalo cerrado. Primero revisa el archivo aquí, sin abrirlo. Después, si lo abriste, responde a cuatro preguntas y te damos los pasos en orden.',
    },
    jump: { en: 'The two parts', es: 'Las dos partes' },
    jump1: { en: 'Check the file', es: 'Revisa el archivo' },
    jump2: { en: 'Did you open it?', es: '¿Lo abriste?' },
    noscript: {
      en: 'This page needs JavaScript to check a file. The steps for a PC that ran one are on the home page: baitline.vercel.app/#help',
      es: 'Esta página necesita JavaScript para revisar un archivo. Los pasos si el PC lo ejecutó están en la página principal: baitline.vercel.app/#help',
    },
    home: { en: 'All the help, on the home page', es: 'Toda la ayuda, en la página principal' },
    back: { en: 'Back to Baitline', es: 'Volver a Baitline' },
  },

  // --- part 1: the file -----------------------------------------------------------------------------------------------
  part1: {
    title: { en: 'Check the file without opening it', es: 'Revisa el archivo sin abrirlo' },
    intro: {
      en: 'Your browser reads it right here: nothing is uploaded, opened, unzipped or run. Files up to 1 GB.',
      es: 'Tu navegador lo lee aquí mismo: no se sube, no se abre, no se descomprime y no se ejecuta. Archivos de hasta 1 GB.',
    },
    choose: { en: 'Choose the file', es: 'Elige el archivo' },
    drop: { en: 'or drop it here', es: 'o arrástralo aquí' },
    dropNow: { en: 'Drop it to check it', es: 'Suéltalo para revisarlo' },
    where: {
      en: 'It is usually in your Downloads folder. If the antivirus already deleted it, go straight to part 2.',
      es: 'Suele estar en la carpeta Descargas. Si el antivirus ya lo borró, pasa directamente a la parte 2.',
    },
    reading: { en: (/** @type {string} */ name) => `Checking “${name}”…`, es: (/** @type {string} */ name) => `Revisando «${name}»…` },
    progress: { en: 'Progress of the check', es: 'Progreso de la revisión' },
    stop: { en: 'Stop', es: 'Parar' },
    stopped: { en: 'Stopped. Choose a file to check another one.', es: 'Parado. Elige un archivo para revisar otro.' },
    oneAtATime: { en: 'One file at a time: checking the first one.', es: 'Un archivo cada vez: reviso el primero.' },
    unreadable: {
      en: 'This file could not be read. If it is a folder, choose a file inside it.',
      es: 'No se ha podido leer este archivo. Si es una carpeta, elige un archivo de dentro.',
    },
    noWorker: {
      en: 'The check could not start in this browser. Try an up-to-date Chrome, Edge, Firefox or Safari.',
      es: 'La revisión no ha podido empezar en este navegador. Prueba con Chrome, Edge, Firefox o Safari actualizados.',
    },
    done: { en: (/** @type {string} */ name) => `Done: the results for “${name}” are below.`, es: (/** @type {string} */ name) => `Listo: debajo tienes los resultados de «${name}».` },
    limitsTitle: { en: 'What this check can and can’t tell', es: 'Qué puede y qué no puede decir esta revisión' },
    limits: [
      {
        en: 'It reads the bytes of the file: what type it really is, what an archive lists inside, how a program is built, and words that account-stealing programs carry.',
        es: 'Lee los bytes del archivo: qué tipo es de verdad, qué lista un archivo comprimido, cómo está hecho un programa y palabras que llevan los programas que roban cuentas.',
      },
      {
        en: 'It never runs, unzips or unlocks anything, so it can’t see inside a locked archive or a packed program.',
        es: 'Nunca ejecuta, descomprime ni desbloquea nada, así que no puede ver dentro de un archivo con contraseña ni de un programa empaquetado.',
      },
      {
        en: 'It is not an antivirus: no warning sign does not mean the file is safe.',
        es: 'No es un antivirus: que no haya señales de alarma no significa que el archivo sea seguro.',
      },
      {
        en: 'The fingerprint (SHA-256) is worked out here too. Only if you click VirusTotal or MalwareBazaar does that fingerprint, and nothing else, go to that site.',
        es: 'La huella (SHA-256) también se calcula aquí. Solo si pulsas VirusTotal o MalwareBazaar, esa huella, y nada más, va a esa web.',
      },
    ],
  },

  // --- the report -----------------------------------------------------------------------------------------------------
  report: {
    title: { en: 'Result', es: 'Resultado' },
    file: { en: (/** @type {string} */ s) => `File checked · ${s}`, es: (/** @type {string} */ s) => `Archivo revisado · ${s}` },
    noSafe: { en: 'No warning sign does not mean the file is safe.', es: 'Que no haya señales de alarma no significa que el archivo sea seguro.' },
    goPart2: { en: 'If you opened it: go to part 2', es: 'Si lo abriste: ve a la parte 2' },
    signs: { en: (/** @type {number} */ n) => (n === 1 ? '1 warning sign' : `${n} warning signs`), es: (/** @type {number} */ n) => (n === 1 ? '1 señal de alarma' : `${n} señales de alarma`) },
    notes: { en: 'Good to know', es: 'Para saber' },
    noSigns: { en: 'No warning sign in what this page can read.', es: 'No hay señales de alarma en lo que esta página puede leer.' },
    hashTitle: { en: 'Fingerprint (SHA-256)', es: 'Huella (SHA-256)' },
    hashWhat: {
      en: 'A code worked out from every byte of the file: the same file always gives the same code, and any other file a different one.',
      es: 'Un código que sale de todos los bytes del archivo: el mismo archivo siempre da el mismo código, y cualquier otro, uno distinto.',
    },
    copy: { en: 'Copy', es: 'Copiar' },
    copied: { en: 'Copied', es: 'Copiado' },
    lookup: { en: 'Look it up in a public database (opens a new tab):', es: 'Búscala en una base de datos pública (se abre en otra pestaña):' },
    lookupVt: { en: 'Look it up on VirusTotal', es: 'Buscarla en VirusTotal' },
    lookupMb: { en: 'Look it up on MalwareBazaar', es: 'Buscarla en MalwareBazaar' },
    lookupNote: {
      en: 'Only the fingerprint goes there, never the file. “Not found” does not mean safe: account-stealing programs are rebuilt every day, so a new copy is in no list yet.',
      es: 'Allí solo va la huella, nunca el archivo. «No encontrado» no significa que sea seguro: los programas que roban cuentas se reconstruyen cada día, así que una copia nueva aún no está en ninguna lista.',
    },
    tooBig: {
      en: (/** @type {string} */ max) => `This file is bigger than ${max}, so its fingerprint was not worked out and its bytes were not scanned. Its headers were still checked.`,
      es: (/** @type {string} */ max) => `Este archivo pasa de ${max}, así que no se ha calculado su huella ni se han revisado sus bytes. Sus cabeceras sí se han revisado.`,
    },
    typeTitle: { en: 'What the file really is', es: 'Qué es el archivo de verdad' },
    typeLabel: { en: 'Type, from its first bytes', es: 'Tipo, por sus primeros bytes' },
    nameLabel: { en: 'Its name', es: 'Su nombre' },
    nameShownLabel: { en: 'How the name looks on screen', es: 'Cómo se ve el nombre en pantalla' },
    extLabel: { en: 'Extension (what Windows goes by)', es: 'Extensión (la que usa Windows)' },
    noExt: { en: 'none', es: 'ninguna' },
    sizeLabel: { en: 'Size', es: 'Tamaño' },
    archiveTitle: { en: 'Inside the archive', es: 'Dentro del archivo comprimido' },
    archiveCounts: {
      en: (/** @type {number} */ files, /** @type {number} */ locked) => `${files === 1 ? '1 file' : `${files} files`}${locked ? `, ${locked === files ? (files === 1 ? 'locked' : 'all locked') : `${locked} locked`} with a password` : ''}.`,
      es: (/** @type {number} */ files, /** @type {number} */ locked) => `${files === 1 ? '1 archivo' : `${files} archivos`}${locked ? `, ${locked === files ? (files === 1 ? 'con contraseña' : 'todos con contraseña') : `${locked} con contraseña`}` : ''}.`,
    },
    archiveHidden: {
      en: 'Even the names inside are encrypted: nobody can see what is in it without the password.',
      es: 'Hasta los nombres de dentro están cifrados: nadie puede ver qué hay sin la contraseña.',
    },
    archivePacked: {
      en: '7-Zip packed the list of files too: it can’t be read without unpacking, which this page never does. So whether the files are locked can’t be told either.',
      es: '7-Zip también comprimió la lista de archivos: no se puede leer sin descomprimir, y esta página nunca lo hace. Así que tampoco se puede saber si los archivos tienen contraseña.',
    },
    archiveCut: {
      en: 'Part of the archive could not be read: the download may be incomplete, or the archive was built to confuse scanners.',
      es: 'Parte del archivo no se ha podido leer: puede que la descarga esté incompleta o que el archivo esté hecho para confundir a los escáneres.',
    },
    archiveNone: { en: 'The archive is empty.', es: 'El archivo comprimido está vacío.' },
    sfxNote: {
      en: (/** @type {string} */ what) => `This program carries ${what} after its own code: running it unpacks more files.`,
      es: (/** @type {string} */ what) => `Este programa lleva ${what} detrás de su propio código: al ejecutarlo, saca más archivos.`,
    },
    colName: { en: 'Name', es: 'Nombre' },
    colSize: { en: 'Size', es: 'Tamaño' },
    colLocked: { en: 'Password', es: 'Contraseña' },
    colWhat: { en: 'What it is', es: 'Qué es' },
    locked: { en: 'Locked', es: 'Sí' },
    open: { en: 'No', es: 'No' },
    unknownSize: { en: '?', es: '?' },
    more: { en: (/** @type {number} */ n) => `…and ${n} more`, es: (/** @type {number} */ n) => `…y ${n} más` },
    showAll: { en: (/** @type {number} */ n) => `Show all ${n}`, es: (/** @type {number} */ n) => `Mostrar los ${n}` },
    programTitle: { en: 'The program', es: 'El programa' },
    builtFor: { en: 'Built for', es: 'Hecho para' },
    madeWith: { en: 'Made with', es: 'Hecho con' },
    buildNote: { en: 'Only said when the marks are clear. How a program was made is not whether it is harmful.', es: 'Solo se dice cuando las marcas están claras. Cómo se hizo un programa no dice si es dañino.' },
    nestedTitle: { en: 'Archives inside the archive', es: 'Archivos comprimidos dentro del archivo' },
    nestedIntro: {
      en: 'Each one is listed from its own list of files, without unpacking anything.',
      es: 'Cada uno se lista a partir de su propia lista de archivos, sin descomprimir nada.',
    },
    nestedLocked: { en: 'Locked: it needs a password', es: 'Con contraseña' },
    nestedOpen: { en: 'Not locked', es: 'Sin contraseña' },
    nestedFiles: { en: (/** @type {string} */ fmt, /** @type {number} */ n) => `${fmt} · ${n === 1 ? '1 file' : `${n} files`}`, es: (/** @type {string} */ fmt, /** @type {number} */ n) => `${fmt} · ${n === 1 ? '1 archivo' : `${n} archivos`}` },
    nestedVia: {
      locked: { en: 'Locked by the archive around it, so its contents cannot be seen.', es: 'Tiene la contraseña del archivo que lo rodea, así que no se ve qué lleva.' },
      packed: { en: 'Compressed inside the archive around it. Listing it would mean unpacking, which this page never does.', es: 'Está comprimido dentro del archivo que lo rodea. Listarlo obligaría a descomprimir, y esta página nunca lo hace.' },
      cut: { en: 'Its data is cut or damaged, so it could not be listed.', es: 'Sus datos están cortados o dañados, así que no se ha podido listar.' },
      other: { en: 'Not one of the archives this page lists (ZIP, RAR, 7z).', es: 'No es de los archivos que esta página lista (ZIP, RAR, 7z).' },
    },
    indicatorGroupsNote: { en: 'The words behind each line:', es: 'Las palabras de cada línea:' },
    dotnet: { en: '.NET (C#, VB.NET)', es: '.NET (C#, VB.NET)' },
    native: { en: 'Native code (C, C++, Rust, Go…)', es: 'Código nativo (C, C++, Rust, Go…)' },
    kindLabel: { en: 'Kind', es: 'Tipo' },
    gui: { en: 'App with windows', es: 'App con ventanas' },
    console: { en: 'Console (command window)', es: 'Consola (ventana de comandos)' },
    dll: { en: 'Library (DLL), loaded by other programs', es: 'Biblioteca (DLL), la cargan otros programas' },
    driver: { en: 'Driver or system part', es: 'Controlador o parte del sistema' },
    otherSub: { en: 'Other', es: 'Otro' },
    bits: { en: (/** @type {number} */ b, /** @type {string} */ m) => `${b}-bit Windows (${m})`, es: (/** @type {number} */ b, /** @type {string} */ m) => `Windows de ${b} bits (${m})` },
    signatureLabel: { en: 'Digital signature', es: 'Firma digital' },
    unsigned: { en: 'None: nothing says who made it', es: 'Ninguna: nada dice quién lo hizo' },
    signedBlock: {
      en: 'It carries a signature block. This page can’t check whether it is valid or whose it is.',
      es: 'Lleva un bloque de firma. Esta página no puede comprobar si es válida ni de quién es.',
    },
    signedBroken: { en: 'A damaged signature block', es: 'Un bloque de firma dañado' },
    overlayLabel: { en: 'Data after the program', es: 'Datos detrás del programa' },
    overlayNone: { en: 'None', es: 'Ninguno' },
    overlay: {
      en: (/** @type {string} */ s, /** @type {string} */ p) => `${s} (${p} of the file)`,
      es: (/** @type {string} */ s, /** @type {string} */ p) => `${s} (${p} del archivo)`,
    },
    overlaySig: { en: ', most of it the signature', es: ', casi todo, la firma' },
    sections: { en: 'Its parts (sections)', es: 'Sus partes (secciones)' },
    sectionsMore: { en: (/** @type {number} */ n) => `It says it has ${n} parts; the first 96 are listed.`, es: (/** @type {number} */ n) => `Dice tener ${n} partes; se listan las 96 primeras.` },
    colSection: { en: 'Part', es: 'Parte' },
    colEntropy: { en: 'Entropy (0–8)', es: 'Entropía (0–8)' },
    colNote: { en: 'Note', es: 'Nota' },
    high: { en: 'Packed or encrypted', es: 'Empaquetada o cifrada' },
    code: { en: 'Code', es: 'Código' },
    empty: { en: 'Empty', es: 'Vacía' },
    entropyNote: {
      en: 'Entropy goes from 0 (the same byte all along) to 8 (looks random). Above 7.2, that part is probably packed or encrypted, so scanners can’t read it.',
      es: 'La entropía va de 0 (siempre el mismo byte) a 8 (parece aleatorio). Por encima de 7,2, esa parte seguramente está empaquetada o cifrada, y los escáneres no pueden leerla.',
    },
    notMeasured: { en: '—', es: '—' },
    badPe: { en: 'Its program headers are damaged or unusual, so they could not be read in full.', es: 'Sus cabeceras de programa están dañadas o son raras, así que no se han podido leer enteras.' },
    paddingTitle: { en: 'Filler', es: 'Relleno' },
    padding: {
      en: (/** @type {string} */ rep, /** @type {string} */ all, /** @type {string} */ p) => `${rep} of its ${all} (${p}) repeat the same bytes over and over.`,
      es: (/** @type {string} */ rep, /** @type {string} */ all, /** @type {string} */ p) => `${rep} de sus ${all} (${p}) repiten los mismos bytes una y otra vez.`,
    },
    paddingZeros: { en: 'Almost all of it is zeros.', es: 'Casi todo son ceros.' },
    paddingAfter: { en: 'Most of it comes after the program itself.', es: 'Casi todo va detrás del propio programa.' },
    indicatorsTitle: { en: 'Text inside that points at account theft', es: 'Texto de dentro que apunta a robo de cuentas' },
    indicatorsNote: {
      en: 'Indicators, not proof: some normal programs (apps with a browser inside, for one) mention a few of these too.',
      es: 'Son indicios, no pruebas: algunos programas normales (por ejemplo, apps con un navegador dentro) también mencionan algunos.',
    },
    found: { en: (/** @type {number} */ n) => (n === 1 ? 'found once' : n >= 999 ? 'found 999+ times' : `found ${n} times`), es: (/** @type {number} */ n) => (n === 1 ? 'aparece una vez' : n >= 999 ? 'aparece más de 999 veces' : `aparece ${n} veces`) },
    shortcutTitle: { en: 'What the shortcut starts', es: 'Qué abre el acceso directo' },
    starts: { en: 'Starts', es: 'Abre' },
    with: { en: 'With', es: 'Con' },
    icon: { en: 'Icon from', es: 'Icono de' },
    window: { en: 'Window', es: 'Ventana' },
    minimized: { en: 'Minimized, out of sight', es: 'Minimizada, fuera de la vista' },
    normalWindow: { en: 'Normal', es: 'Normal' },
    maximized: { en: 'Maximized', es: 'Maximizada' },
    nothing: { en: '(nothing)', es: '(nada)' },
    previewTitle: { en: 'Its first lines', es: 'Sus primeras líneas' },
    previewNote: { en: 'Shown as text, with links made unclickable.', es: 'Se muestran como texto, con los enlaces desactivados.' },
    another: { en: 'Check another file', es: 'Revisar otro archivo' },
    problems: {
      en: 'Part of this file could not be read as its format says, so this report may be incomplete.',
      es: 'Parte de este archivo no se ha podido leer como dice su formato, así que este informe puede estar incompleto.',
    },
  },

  /** What a file is, by the type of its first bytes (magic.js) and, for scripts, its extension. */
  types: {
    pe: { en: 'Windows program', es: 'Programa de Windows' },
    dll: { en: 'Windows library (DLL)', es: 'Biblioteca de Windows (DLL)' },
    driver: { en: 'Windows driver or system part', es: 'Controlador o parte del sistema de Windows' },
    mz: { en: 'Old DOS program, or a damaged Windows program', es: 'Programa antiguo de DOS o programa de Windows dañado' },
    elf: { en: 'Linux program', es: 'Programa de Linux' },
    macho: { en: 'Mac program', es: 'Programa de Mac' },
    java: { en: 'Java program (class file)', es: 'Programa Java (archivo class)' },
    dex: { en: 'Android app code (DEX)', es: 'Código de app de Android (DEX)' },
    zip: { en: 'ZIP archive', es: 'Archivo ZIP' },
    office: { en: 'Office or OpenDocument file (a ZIP inside)', es: 'Archivo de Office u OpenDocument (un ZIP por dentro)' },
    appPackage: { en: 'Windows app package (MSIX or APPX)', es: 'Paquete de app de Windows (MSIX o APPX)' },
    jarApk: { en: 'Java or Android app (a ZIP inside)', es: 'App de Java o de Android (un ZIP por dentro)' },
    rar: { en: 'RAR archive', es: 'Archivo RAR' },
    '7z': { en: '7z archive', es: 'Archivo 7z' },
    cab: { en: 'Cabinet archive (CAB)', es: 'Archivo CAB' },
    gzip: { en: 'Compressed file (gzip)', es: 'Archivo comprimido (gzip)' },
    bzip2: { en: 'Compressed file (bzip2)', es: 'Archivo comprimido (bzip2)' },
    xz: { en: 'Compressed file (xz)', es: 'Archivo comprimido (xz)' },
    zstd: { en: 'Compressed file (Zstandard)', es: 'Archivo comprimido (Zstandard)' },
    tar: { en: 'TAR archive', es: 'Archivo TAR' },
    msi: { en: 'Windows Installer package (MSI)', es: 'Paquete de Windows Installer (MSI)' },
    msp: { en: 'Windows Installer patch (MSP)', es: 'Parche de Windows Installer (MSP)' },
    mst: { en: 'Windows Installer transform (MST)', es: 'Transformación de Windows Installer (MST)' },
    word: { en: 'Word document (old format)', es: 'Documento de Word (formato antiguo)' },
    excel: { en: 'Excel workbook (old format)', es: 'Libro de Excel (formato antiguo)' },
    powerpoint: { en: 'PowerPoint presentation (old format)', es: 'Presentación de PowerPoint (formato antiguo)' },
    outlook: { en: 'Outlook message', es: 'Mensaje de Outlook' },
    ole: { en: 'Office document or installer (old format)', es: 'Documento de Office o instalador (formato antiguo)' },
    lnk: { en: 'Windows shortcut (.lnk)', es: 'Acceso directo de Windows (.lnk)' },
    iso: { en: 'Disk image (ISO)', es: 'Imagen de disco (ISO)' },
    vhd: { en: 'Virtual hard disk (VHD)', es: 'Disco duro virtual (VHD)' },
    vhdx: { en: 'Virtual hard disk (VHDX)', es: 'Disco duro virtual (VHDX)' },
    pdf: { en: 'PDF document', es: 'Documento PDF' },
    rtf: { en: 'RTF document', es: 'Documento RTF' },
    png: { en: 'Image (PNG)', es: 'Imagen (PNG)' },
    jpeg: { en: 'Image (JPEG)', es: 'Imagen (JPEG)' },
    gif: { en: 'Image (GIF)', es: 'Imagen (GIF)' },
    webp: { en: 'Image (WebP)', es: 'Imagen (WebP)' },
    bmp: { en: 'Image (BMP)', es: 'Imagen (BMP)' },
    ico: { en: 'Icon (ICO)', es: 'Icono (ICO)' },
    mp4: { en: 'Video or audio (MP4)', es: 'Vídeo o audio (MP4)' },
    ebml: { en: 'Video (MKV or WebM)', es: 'Vídeo (MKV o WebM)' },
    riff: { en: 'Audio or video (WAV, AVI)', es: 'Audio o vídeo (WAV, AVI)' },
    mp3: { en: 'Audio (MP3)', es: 'Audio (MP3)' },
    ogg: { en: 'Audio or video (Ogg)', es: 'Audio o vídeo (Ogg)' },
    flac: { en: 'Audio (FLAC)', es: 'Audio (FLAC)' },
    html: { en: 'Web page or HTML file', es: 'Página web o archivo HTML' },
    text: { en: 'Text', es: 'Texto' },
    script: { en: (/** @type {string} */ ext) => `Script (.${ext}): text with commands`, es: (/** @type {string} */ ext) => `Script (.${ext}): texto con órdenes` },
    urlShortcut: { en: 'Internet shortcut (.url)', es: 'Acceso directo a internet (.url)' },
    empty: { en: 'Empty file (0 bytes)', es: 'Archivo vacío (0 bytes)' },
    unknown: { en: 'Unknown: not a type this page knows', es: 'Desconocido: no es un tipo que esta página conozca' },
  },

  /** What a file inside an archive is, by its extension. */
  families: {
    program: { en: 'Windows program', es: 'Programa de Windows' },
    script: { en: 'Script', es: 'Script' },
    shortcut: { en: 'Shortcut', es: 'Acceso directo' },
    installer: { en: 'Installer', es: 'Instalador' },
    archive: { en: 'Archive', es: 'Archivo comprimido' },
    disk: { en: 'Disk image', es: 'Imagen de disco' },
    document: { en: 'Document or text', es: 'Documento o texto' },
    media: { en: 'Image, video or audio', es: 'Imagen, vídeo o audio' },
    other: { en: 'Other', es: 'Otro' },
    folder: { en: 'Folder', es: 'Carpeta' },
  },

  /** The one-paragraph summary at the top (summary.js picks one). Every danger line ends by pointing at part 2. */
  headlines: {
    disguisedProgram: {
      en: (/** @type {string} */ claimed) => `This is a Windows program pretending to be a .${claimed} file.${DONT_OPEN.en}`,
      es: (/** @type {string} */ claimed) => `Es un programa de Windows que se hace pasar por un archivo .${claimed}.${DONT_OPEN.es}`,
    },
    disguised: {
      en: (/** @type {string} */ claimed, /** @type {string} */ what) => `Its name says .${claimed}, but it really is: ${what}. Giving a file a false name is a trick to get it opened.${DONT_OPEN.en}`,
      es: (/** @type {string} */ claimed, /** @type {string} */ what) => `Su nombre dice .${claimed}, pero en realidad es: ${what}. Ponerle un nombre falso a un archivo es un truco para que lo abras.${DONT_OPEN.es}`,
    },
    renamed: {
      en: (/** @type {string} */ claimed, /** @type {string} */ what) => `Its name says .${claimed}, but it really is: ${what}. That happens with harmless files too.`,
      es: (/** @type {string} */ claimed, /** @type {string} */ what) => `Su nombre dice .${claimed}, pero en realidad es: ${what}. Eso también pasa con archivos inofensivos.`,
    },
    lockedProgram: {
      en: (/** @type {string} */ fmt) => `This is a Windows program inside a locked ${fmt}. That is how account-stealing programs travel.${DONT_OPEN.en}`,
      es: (/** @type {string} */ fmt) => `Es un programa de Windows dentro de un ${fmt} con contraseña. Así viajan los programas que roban cuentas.${DONT_OPEN.es}`,
    },
    lockedRunner: {
      en: (/** @type {string} */ fmt) => `This is a locked ${fmt} with a script or shortcut inside: commands that run when you double-click them. That is how account-stealing programs travel.${DONT_OPEN.en}`,
      es: (/** @type {string} */ fmt) => `Es un ${fmt} con contraseña y con un script o un acceso directo dentro: órdenes que se ejecutan al hacer doble clic. Así viajan los programas que roban cuentas.${DONT_OPEN.es}`,
    },
    lockedHidden: {
      en: (/** @type {string} */ fmt) => `This is a locked ${fmt} that even hides the names of its files. That is how account-stealing programs travel.${DONT_OPEN.en}`,
      es: (/** @type {string} */ fmt) => `Es un ${fmt} con contraseña que oculta hasta los nombres de sus archivos. Así viajan los programas que roban cuentas.${DONT_OPEN.es}`,
    },
    locked: {
      en: (/** @type {string} */ fmt) => `This is a locked ${fmt}. A password is a trick to keep antivirus programs from looking inside.${DONT_OPEN.en}`,
      es: (/** @type {string} */ fmt) => `Es un ${fmt} con contraseña. La contraseña es un truco para que el antivirus no pueda mirar dentro.${DONT_OPEN.es}`,
    },
    archiveProgram: {
      en: (/** @type {string} */ fmt) => `This is a ${fmt} with a Windows program inside. A program from a “free download” video can copy your passwords the moment it runs.${DONT_RUN.en}`,
      es: (/** @type {string} */ fmt) => `Es un ${fmt} con un programa de Windows dentro. Un programa de un vídeo de «descarga gratis» puede copiar tus contraseñas en cuanto se ejecuta.${DONT_RUN.es}`,
    },
    archiveRunner: {
      en: (/** @type {string} */ fmt) => `This is a ${fmt} with a script, shortcut or installer inside: they run commands when you double-click them.${DONT_OPEN.en}`,
      es: (/** @type {string} */ fmt) => `Es un ${fmt} con un script, un acceso directo o un instalador dentro: ejecutan órdenes al hacer doble clic.${DONT_OPEN.es}`,
    },
    programStealer: {
      en: `This is a Windows program that mentions where your passwords and sign-ins are kept.${DONT_RUN.en}`,
      es: `Es un programa de Windows que menciona dónde se guardan tus contraseñas y sesiones.${DONT_RUN.es}`,
    },
    programInflated: {
      en: (/** @type {string} */ s) => `This is a Windows program blown up with filler to ${s}. Account-stealing programs are padded like this so online scanners refuse them as too big.${DONT_RUN.en}`,
      es: (/** @type {string} */ s) => `Es un programa de Windows inflado con relleno hasta ${s}. Los programas que roban cuentas se rellenan así para que los escáneres en línea los rechacen por demasiado grandes.${DONT_RUN.es}`,
    },
    program: {
      en: `This is a Windows program. If it came from a “free download” video, don’t run it: that is the usual way account-stealing programs get in.${PART2.en}`,
      es: `Es un programa de Windows. Si viene de un vídeo de «descarga gratis», no lo ejecutes: es la forma habitual de entrar de los programas que roban cuentas.${PART2.es}`,
    },
    script: {
      en: `This is a script: text with commands that Windows runs when you double-click it.${DONT_RUN.en}`,
      es: `Es un script: un texto con órdenes que Windows ejecuta al hacer doble clic.${DONT_RUN.es}`,
    },
    shortcutRuns: {
      en: (/** @type {string} */ r) => `This is a shortcut that starts ${r} with a command. Shortcuts like this are a known way to infect a PC.${DONT_OPEN.en}`,
      es: (/** @type {string} */ r) => `Es un acceso directo que abre ${r} con una orden. Los accesos directos así son una forma conocida de infectar un PC.${DONT_OPEN.es}`,
    },
    shortcut: {
      en: `This is a shortcut: it opens something else, which can be a program or a command.${DONT_OPEN.en}`,
      es: `Es un acceso directo: abre otra cosa, que puede ser un programa o una orden.${DONT_OPEN.es}`,
    },
    installer: {
      en: `This is a Windows installer: opening it installs a program.${DONT_OPEN.en}`,
      es: `Es un instalador de Windows: al abrirlo instala un programa.${DONT_OPEN.es}`,
    },
    disk: {
      en: `This is a disk image: Windows opens it like a USB stick, and lure downloads use it to skip some of Windows' warnings.${DONT_OPEN.en}`,
      es: `Es una imagen de disco: Windows la abre como si fuera un USB, y las descargas trampa la usan para saltarse algunos avisos de Windows. No la abras; si ya la abriste, ve a la parte 2.`,
    },
    otherProgram: {
      en: (/** @type {string} */ what) => `This is a program, but not for Windows: ${what}. A double click on a Windows PC won’t run it.`,
      es: (/** @type {string} */ what) => `Es un programa, pero no para Windows: ${what}. Un doble clic en un PC con Windows no lo ejecuta.`,
    },
    archiveUnreadable: {
      en: (/** @type {string} */ fmt) => `This is a ${fmt}. Its list of files can’t be read without unpacking it, which this page never does. Treat what’s inside as unknown.`,
      es: (/** @type {string} */ fmt) => `Es un ${fmt}. Su lista de archivos no se puede leer sin descomprimirlo, y esta página nunca lo hace. Trata lo que hay dentro como desconocido.`,
    },
    archiveClean: {
      en: (/** @type {string} */ fmt, /** @type {number} */ n) => `This is a ${fmt} with ${n === 1 ? '1 file' : `${n} files`}; none is a program, a script or a shortcut.`,
      es: (/** @type {string} */ fmt, /** @type {number} */ n) => `Es un ${fmt} con ${n === 1 ? '1 archivo' : `${n} archivos`}; ninguno es un programa, un script ni un acceso directo.`,
    },
    archiveNestedRuns: {
      en: (/** @type {string} */ fmt) => `This is a ${fmt} with another archive inside, and in that one there is a program, a script or a shortcut. Archives inside archives hide what is really in there.${DONT_OPEN.en}`,
      es: (/** @type {string} */ fmt) => `Es un ${fmt} con otro archivo comprimido dentro, y en ese hay un programa, un script o un acceso directo. Los archivos dentro de archivos esconden lo que hay de verdad.${DONT_OPEN.es}`,
    },
    archiveNestedLocked: {
      en: (/** @type {string} */ fmt) => `This is a ${fmt} that is open, but it holds another archive that is locked with a password. That hides what is inside from scanners.${DONT_OPEN.en}`,
      es: (/** @type {string} */ fmt) => `Es un ${fmt} abierto, pero lleva dentro otro archivo comprimido con contraseña. Eso esconde lo que hay dentro a los escáneres.${DONT_OPEN.es}`,
    },
    asNamed: {
      en: (/** @type {string} */ what) => `This is what its name says: ${what}. No warning sign found.`,
      es: (/** @type {string} */ what) => `Es lo que dice su nombre: ${what}. No hay señales de alarma.`,
    },
    text: { en: 'This is a text file. No warning sign found.', es: 'Es un archivo de texto. No hay señales de alarma.' },
    unknown: {
      en: "This page can’t tell what this file is from its first bytes. Treat it as unknown: don’t open it if it came from a “free download” video.",
      es: 'Esta página no sabe qué es este archivo por sus primeros bytes. Trátalo como desconocido: no lo abras si viene de un vídeo de «descarga gratis».',
    },
    empty: { en: 'This file is empty: 0 bytes. There is nothing in it to run.', es: 'Este archivo está vacío: 0 bytes. No hay nada dentro que ejecutar.' },
  },

  /** Signs added later: what built a program, and archives inside archives. Kept apart from `signs`, whose ids are the
   *  list the optional AI explanation (web/src/explain) knows; it ignores any id it has not been taught. */
  moreSigns: {
    ...BUILD_SIGNS,
    'nested-locked': {
      title: { en: (/** @type {string} */ names) => `A locked archive inside an open one: ${names}`, es: (/** @type {string} */ names) => `Un archivo con contraseña dentro de uno abierto: ${names}` },
      text: { en: 'The outside is open, so it looks harmless, and the part that needs a password hides what is inside.', es: 'El de fuera está abierto, así que parece inofensivo, y el que lleva contraseña esconde lo que hay dentro.' },
    },
    'nested-runs': {
      title: { en: (/** @type {string} */ names) => `Programs or scripts two levels down: ${names}`, es: (/** @type {string} */ names) => `Programas o scripts dos niveles más abajo: ${names}` },
      text: { en: 'They sit inside an archive that is inside this one: a way to get past a quick look.', es: 'Están dentro de un archivo comprimido que va dentro de este: una forma de pasar una mirada rápida.' },
    },
    'nested-unlisted': {
      title: { en: (/** @type {string} */ names) => `An archive inside that can’t be listed: ${names}`, es: (/** @type {string} */ names) => `Un archivo dentro que no se puede listar: ${names}` },
      text: { en: 'It is compressed inside this one, and listing it would mean unpacking it, which this page never does.', es: 'Está comprimido dentro de este, y listarlo obligaría a descomprimirlo, y esta página nunca lo hace.' },
    },
  },

  /** The warning signs and notes (summary.js), each a title and one plain line. */
  signs: {
    disguised: {
      title: { en: (/** @type {string} */ c) => `Pretends to be a .${c} file`, es: (/** @type {string} */ c) => `Se hace pasar por un archivo .${c}` },
      text: {
        en: (/** @type {string} */ what) => `Its first bytes say it is really: ${what}.`,
        es: (/** @type {string} */ what) => `Sus primeros bytes dicen que en realidad es: ${what}.`,
      },
    },
    'double-ext': {
      title: { en: (/** @type {string} */ name) => `Two extensions: ${name}`, es: (/** @type {string} */ name) => `Dos extensiones: ${name}` },
      text: {
        en: (/** @type {string} */ looks, /** @type {string} */ real) => `Windows usually hides the last one (.${real}), so the name looks like a .${looks} file.`,
        es: (/** @type {string} */ looks, /** @type {string} */ real) => `Windows suele ocultar la última (.${real}), así que el nombre parece de un archivo .${looks}.`,
      },
    },
    rtlo: {
      title: { en: 'A hidden character turns the end of its name around', es: 'Un carácter oculto le da la vuelta al final del nombre' },
      text: {
        en: (/** @type {string} */ shown, /** @type {string} */ real) => `On screen it reads “${shown}”, but it really ends in .${real}.`,
        es: (/** @type {string} */ shown, /** @type {string} */ real) => `En pantalla se lee «${shown}», pero en realidad termina en .${real}.`,
      },
    },
    'hidden-chars': {
      title: { en: 'Invisible characters in its name', es: 'Caracteres invisibles en el nombre' },
      text: { en: 'They can make a name look like something it is not.', es: 'Pueden hacer que un nombre parezca lo que no es.' },
    },
    spaces: {
      title: { en: 'Spaces push its real extension out of sight', es: 'Espacios que esconden su extensión real' },
      text: { en: 'In a narrow window, only the start of the name shows.', es: 'En una ventana estrecha solo se ve el principio del nombre.' },
    },
    locked: {
      title: { en: 'Locked with a password', es: 'Con contraseña' },
      text: {
        en: 'A password stops antivirus programs from looking inside. Lure videos give it in the description.',
        es: 'La contraseña impide que el antivirus mire dentro. Los vídeos trampa la dan en la descripción.',
      },
    },
    'names-hidden': {
      title: { en: 'Even the list of files is locked', es: 'Hasta la lista de archivos está bloqueada' },
      text: { en: 'Nobody can see what is inside without the password.', es: 'Nadie puede ver qué hay dentro sin la contraseña.' },
    },
    'program-inside': {
      title: { en: (/** @type {string} */ names) => `A Windows program inside: ${names}`, es: (/** @type {string} */ names) => `Un programa de Windows dentro: ${names}` },
      text: {
        en: 'A program can do anything on your PC as soon as it runs, including copying your passwords.',
        es: 'Un programa puede hacer de todo en tu PC en cuanto se ejecuta, también copiar tus contraseñas.',
      },
    },
    'runner-inside': {
      title: { en: (/** @type {string} */ names) => `A script, shortcut or installer inside: ${names}`, es: (/** @type {string} */ names) => `Un script, un acceso directo o un instalador dentro: ${names}` },
      text: { en: 'They run commands or install programs when you double-click them.', es: 'Ejecutan órdenes o instalan programas al hacer doble clic.' },
    },
    'archive-inside': {
      title: { en: (/** @type {string} */ names) => `An archive inside the archive: ${names}`, es: (/** @type {string} */ names) => `Un archivo comprimido dentro de otro: ${names}` },
      text: { en: 'Archives inside archives hide the real file from scanners.', es: 'Meter archivos comprimidos dentro de otros esconde el archivo real a los escáneres.' },
    },
    'disk-inside': {
      title: { en: (/** @type {string} */ names) => `A disk image inside: ${names}`, es: (/** @type {string} */ names) => `Una imagen de disco dentro: ${names}` },
      text: { en: 'Windows opens it like a USB stick, which skips some of its warnings.', es: 'Windows la abre como un USB, y así se salta algunos de sus avisos.' },
    },
    'tricky-inside': {
      title: { en: (/** @type {string} */ names) => `A disguised name inside: ${names}`, es: (/** @type {string} */ names) => `Un nombre disfrazado dentro: ${names}` },
      text: { en: 'Two extensions or hidden characters make a program look like a document.', es: 'Dos extensiones o caracteres ocultos hacen que un programa parezca un documento.' },
    },
    outside: {
      title: { en: (/** @type {string} */ names) => `A file inside would land outside its folder: ${names}`, es: (/** @type {string} */ names) => `Un archivo de dentro acabaría fuera de su carpeta: ${names}` },
      text: { en: 'Its name climbs out of the folder you unzip it to (../), for example into the Startup folder.', es: 'Su nombre sale de la carpeta donde lo descomprimes (../), por ejemplo hacia la carpeta de Inicio.' },
    },
    'inflated-inside': {
      title: { en: (/** @type {string} */ name) => `A program inside is mostly filler: ${name}`, es: (/** @type {string} */ name) => `Un programa de dentro es casi todo relleno: ${name}` },
      text: {
        en: (/** @type {string} */ big, /** @type {string} */ small) => `${big} unzipped, but only ${small} in the archive. The filler makes it too big for online scanners.`,
        es: (/** @type {string} */ big, /** @type {string} */ small) => `${big} descomprimido, pero solo ${small} dentro del archivo. El relleno lo hace demasiado grande para los escáneres en línea.`,
      },
    },
    inflated: {
      title: { en: 'Blown up with filler', es: 'Inflado con relleno' },
      text: {
        en: (/** @type {string} */ rep, /** @type {string} */ all) => `${rep} of its ${all} repeat the same bytes. Account-stealing programs are padded like this so online scanners refuse them as too big.`,
        es: (/** @type {string} */ rep, /** @type {string} */ all) => `${rep} de sus ${all} repiten los mismos bytes. Los programas que roban cuentas se rellenan así para que los escáneres en línea los rechacen por grandes.`,
      },
    },
    'big-overlay': {
      title: { en: 'Huge data after the program', es: 'Muchísimos datos detrás del programa' },
      text: {
        en: (/** @type {string} */ s) => `${s} that the program itself doesn’t need: filler, or another file hidden behind it.`,
        es: (/** @type {string} */ s) => `${s} que el propio programa no necesita: relleno u otro archivo escondido detrás.`,
      },
    },
    indicators: {
      title: { en: (/** @type {number} */ n) => `Mentions where your accounts are kept (${n === 1 ? '1 indicator' : `${n} indicators`})`, es: (/** @type {number} */ n) => `Menciona dónde se guardan tus cuentas (${n === 1 ? '1 indicio' : `${n} indicios`})` },
      text: { en: 'Browser passwords, cookies, Discord, Telegram, game or wallet files: see the list below.', es: 'Contraseñas y cookies del navegador, Discord, Telegram, archivos de juegos o monederos: mira la lista de abajo.' },
    },
    program: {
      title: { en: 'It is a Windows program', es: 'Es un programa de Windows' },
      text: { en: 'Running it gives it the same access to your PC, files and accounts as you.', es: 'Al ejecutarlo tiene el mismo acceso que tú a tu PC, tus archivos y tus cuentas.' },
    },
    script: {
      title: { en: 'It is a script', es: 'Es un script' },
      text: { en: 'Windows runs its commands when you double-click it.', es: 'Windows ejecuta sus órdenes al hacer doble clic.' },
    },
    shortcut: {
      title: { en: 'It is a shortcut', es: 'Es un acceso directo' },
      text: { en: 'It opens something else, which can be a program or a command.', es: 'Abre otra cosa, que puede ser un programa o una orden.' },
    },
    'shortcut-runs': {
      title: { en: (/** @type {string} */ r) => `It starts ${r}`, es: (/** @type {string} */ r) => `Abre ${r}` },
      text: { en: 'A shortcut that starts a command program is a known way to infect a PC.', es: 'Un acceso directo que abre un programa de órdenes es una forma conocida de infectar un PC.' },
    },
    'shortcut-minimized': {
      title: { en: 'Its window starts minimized', es: 'Su ventana se abre minimizada' },
      text: { en: 'So you don’t see what it does.', es: 'Así no ves lo que hace.' },
    },
    'shortcut-url': {
      title: { en: 'Its command has a web address', es: 'Su orden lleva una dirección web' },
      text: { en: 'It downloads something when it is opened.', es: 'Descarga algo al abrirlo.' },
    },
    'shortcut-padded': {
      title: { en: 'Its command hides behind spaces', es: 'Su orden se esconde tras espacios' },
      text: { en: 'The window that shows a shortcut’s properties then shows only blanks.', es: 'Así la ventana de propiedades del acceso directo solo muestra espacios.' },
    },
    installer: {
      title: { en: 'It is an installer', es: 'Es un instalador' },
      text: { en: 'Opening it installs a program, often with administrator rights.', es: 'Al abrirlo instala un programa, a menudo con permisos de administrador.' },
    },
    disk: {
      title: { en: 'It is a disk image', es: 'Es una imagen de disco' },
      text: { en: 'Windows opens it like a USB stick, which skips some of its warnings.', es: 'Windows la abre como un USB, y así se salta algunos de sus avisos.' },
    },
    packed: {
      title: { en: (/** @type {string} */ p) => (p ? `Packed or protected (${p})` : 'Packed or encrypted parts'), es: (/** @type {string} */ p) => (p ? `Empaquetado o protegido (${p})` : 'Partes empaquetadas o cifradas') },
      text: {
        en: 'Part of the program is squeezed or scrambled, so scanners can’t read it. Common in cheats and in account-stealing programs.',
        es: 'Parte del programa está comprimida o revuelta para que los escáneres no puedan leerla. Es habitual en cheats y en programas que roban cuentas.',
      },
    },
    sfx: {
      title: { en: (/** @type {string} */ what) => `Carries ${what}`, es: (/** @type {string} */ what) => `Lleva ${what}` },
      text: { en: 'Running it unpacks more files onto the PC.', es: 'Al ejecutarlo saca más archivos en el PC.' },
    },
    unsigned: {
      title: { en: 'No digital signature', es: 'Sin firma digital' },
      text: { en: 'Nothing says who made it. Real games and launchers are usually signed.', es: 'Nada dice quién lo hizo. Los juegos y lanzadores de verdad suelen estar firmados.' },
    },
    signed: {
      title: { en: 'It carries a signature block', es: 'Lleva un bloque de firma' },
      text: { en: 'This page can’t check whether it is valid or whose it is; stolen and fake signatures exist.', es: 'Esta página no puede comprobar si es válida ni de quién es; hay firmas robadas y falsas.' },
    },
    cut: {
      title: { en: 'Damaged or cut short', es: 'Dañado o incompleto' },
      text: { en: 'Part of it could not be read: an incomplete download, or a file built to confuse scanners.', es: 'Parte no se ha podido leer: una descarga incompleta o un archivo hecho para confundir a los escáneres.' },
    },
    'list-packed': {
      title: { en: 'Its list of files can’t be read here', es: 'Su lista de archivos no se puede leer aquí' },
      text: { en: '7-Zip packed it too; reading it means unpacking, which this page never does.', es: '7-Zip también la comprimió; leerla obliga a descomprimir, y esta página nunca lo hace.' },
    },
    'too-big': {
      title: { en: (/** @type {string} */ max) => `Bigger than ${max}`, es: (/** @type {string} */ max) => `Más de ${max}` },
      text: { en: 'Only its headers were checked: no fingerprint, no scan of its bytes.', es: 'Solo se han revisado sus cabeceras: sin huella ni revisión de sus bytes.' },
    },
  },

  /** The indicators grouped by what they are about (indicators.js GROUPS): one plain line each, in the order of the page. */
  indicatorGroups: {
    browser: { en: 'It mentions where browsers keep saved passwords, cookies and the key that unlocks them.', es: 'Menciona dónde guardan los navegadores las contraseñas, las cookies y la clave que las abre.' },
    discord: { en: 'It mentions the folder where Discord keeps the token that signs you in.', es: 'Menciona la carpeta donde Discord guarda el token que inicia tu sesión.' },
    telegram: { en: 'It mentions where Telegram keeps your session on the PC.', es: 'Menciona dónde guarda Telegram tu sesión en el PC.' },
    games: { en: 'It mentions the sign-in files of games: Roblox, Steam or Minecraft.', es: 'Menciona los archivos de sesión de juegos: Roblox, Steam o Minecraft.' },
    wallets: { en: 'It mentions crypto wallets: their files, or wallets that live in the browser.', es: 'Menciona monederos de criptomonedas: sus archivos, o monederos que viven en el navegador.' },
    'send-out': { en: 'It mentions an address a program can post to. That is how stolen data is sent out.', es: 'Menciona una dirección a la que un programa puede enviar datos. Así se manda lo robado.' },
    defender: { en: 'It mentions switching Microsoft Defender off.', es: 'Menciona apagar Microsoft Defender.' },
    downloads: { en: 'It mentions commands that download files from the internet.', es: 'Menciona órdenes que descargan archivos de internet.' },
    'hidden-run': { en: 'It mentions commands that run hidden, or run scrambled code.', es: 'Menciona órdenes que se ejecutan ocultas o que ejecutan código revuelto.' },
  },

  /** What each indicator word means (indicators.js), in one plain line. */
  indicators: {
    'login-data': { en: 'The file where Chrome, Edge and similar browsers keep your saved passwords.', es: 'El archivo donde Chrome, Edge y navegadores parecidos guardan tus contraseñas.' },
    'browser-key': { en: 'The browser file, and the name of the key in it, that unlock your saved passwords and cookies.', es: 'El archivo del navegador, y el nombre de la clave que lleva, que abren tus contraseñas y cookies guardadas.' },
    cookies: { en: 'Where the browser keeps you signed in: with these, someone can enter your accounts without the password.', es: 'Donde el navegador mantiene tus sesiones: con ellas, alguien puede entrar en tus cuentas sin la contraseña.' },
    'web-data': { en: 'Where the browser keeps autofill data and saved cards.', es: 'Donde el navegador guarda el autorrelleno y las tarjetas.' },
    firefox: { en: 'Firefox’s saved passwords and the key that unlocks them.', es: 'Las contraseñas guardadas de Firefox y la clave que las abre.' },
    'browser-folders': { en: 'The folders where browsers keep your profile: passwords, cookies, history.', es: 'Las carpetas donde los navegadores guardan tu perfil: contraseñas, cookies, historial.' },
    'discord-token': { en: 'Where Discord keeps the token that signs you in: whoever copies it is you on Discord.', es: 'Donde Discord guarda el token que inicia tu sesión: quien lo copia es tú en Discord.' },
    'telegram-session': { en: 'The folder that keeps you signed in to Telegram on the PC.', es: 'La carpeta que mantiene tu sesión de Telegram en el PC.' },
    'roblox-cookie': { en: 'Roblox’s sign-in cookie: whoever has it is signed in as you, without the password.', es: 'La cookie de sesión de Roblox: quien la tiene entra como tú, sin la contraseña.' },
    'steam-session': { en: 'Steam’s list of the accounts signed in on the PC.', es: 'La lista de Steam de las cuentas con sesión iniciada en el PC.' },
    minecraft: { en: 'The Minecraft launcher’s file with your signed-in accounts.', es: 'El archivo del lanzador de Minecraft con tus cuentas iniciadas.' },
    wallets: { en: 'The files of crypto wallets on the PC (Exodus, Electrum, Bitcoin…).', es: 'Los archivos de monederos de criptomonedas del PC (Exodus, Electrum, Bitcoin…).' },
    'wallet-extensions': { en: 'A crypto wallet that lives in the browser (MetaMask, Phantom…), by its name or its id.', es: 'Un monedero de criptomonedas del navegador (MetaMask, Phantom…), por su nombre o su identificador.' },
    'discord-webhook': { en: 'An address that posts to a Discord channel: account-stealing programs send what they take this way.', es: 'Una dirección que publica en un canal de Discord: los programas que roban cuentas mandan así lo que se llevan.' },
    'telegram-bot': { en: 'An address that sends messages through a Telegram bot: another way to send off what was taken.', es: 'Una dirección que manda mensajes por un bot de Telegram: otra forma de enviar lo robado.' },
    'defender-off': { en: 'Commands that switch Microsoft Defender off or tell it to ignore a folder.', es: 'Órdenes que apagan Microsoft Defender o le dicen que ignore una carpeta.' },
    downloads: { en: 'Commands that download files from the internet.', es: 'Órdenes que descargan archivos de internet.' },
    'hidden-run': { en: 'Commands that run hidden, or run code that was scrambled (encoded).', es: 'Órdenes que se ejecutan ocultas o que ejecutan código revuelto (codificado).' },
  },

  /** How a nested file kind is named in a headline ("a locked ZIP"). */
  formats: { zip: 'ZIP', rar: 'RAR', '7z': '7z' },
  sfxKinds: {
    zip: { en: 'a ZIP archive', es: 'un archivo ZIP' },
    rar: { en: 'a RAR archive', es: 'un archivo RAR' },
    '7z': { en: 'a 7z archive', es: 'un archivo 7z' },
    cab: { en: 'a CAB archive', es: 'un archivo CAB' },
    nsis: { en: 'an NSIS installer’s files', es: 'los archivos de un instalador NSIS' },
    inno: { en: 'an Inno Setup installer’s files', es: 'los archivos de un instalador Inno Setup' },
  },

  // --- part 2: the four questions -------------------------------------------------------------------------------------
  part2: {
    title: { en: 'Did you open it? Answer 4 questions', es: '¿Lo abriste? Contesta 4 preguntas' },
    intro: {
      en: 'Nothing you answer is stored or sent: your steps are made on this page.',
      es: 'Nada de lo que respondas se guarda ni se envía: tus pasos se hacen en esta página.',
    },
    /** The same when the page offers the optional AI explanation (web/explain-on.mjs). */
    introExplain: {
      en: 'Nothing you answer is stored, and your steps are made on this page. Only if you press “Explain it to me” are your choices (never the file or its name) sent to Meta’s AI.',
      es: 'Nada de lo que respondas se guarda y tus pasos se hacen en esta página. Solo si pulsas «Explícamelo» se envían tus respuestas (nunca el archivo ni su nombre) a la IA de Meta.',
    },
    q: {
      ran: {
        legend: { en: '1. Did you run it?', es: '1. ¿Lo ejecutaste?' },
        options: {
          yes: { en: 'Yes, I opened the program or pasted its command', es: 'Sí, abrí el programa o pegué su comando' },
          zip: { en: 'I only unzipped it; I didn’t open anything inside', es: 'Solo lo descomprimí; no abrí nada de dentro' },
          no: { en: 'No, I only downloaded it', es: 'No, solo lo descargué' },
          unsure: { en: 'I’m not sure', es: 'No lo sé' },
        },
      },
      where: {
        legend: { en: '2. On whose computer?', es: '2. ¿En qué ordenador?' },
        options: {
          own: { en: 'My own', es: 'El mío' },
          family: { en: 'A family computer, shared at home', es: 'Uno de la familia, compartido en casa' },
          school: { en: 'A school or library computer', es: 'Uno del instituto, del colegio o de la biblioteca' },
        },
      },
      accounts: {
        legend: { en: '3. Which accounts were signed in on that computer?', es: '3. ¿Qué cuentas tenían la sesión iniciada en ese ordenador?' },
        hint: { en: 'Tick all that apply. Not sure? Tick the ones you use there.', es: 'Marca todas las que correspondan. ¿No lo sabes? Marca las que usas ahí.' },
        options: {
          discord: { en: 'Discord', es: 'Discord' },
          roblox: { en: 'Roblox', es: 'Roblox' },
          epic: { en: 'Epic Games (Fortnite)', es: 'Epic Games (Fortnite)' },
          steam: { en: 'Steam', es: 'Steam' },
          google: { en: 'Google (Gmail, YouTube)', es: 'Google (Gmail, YouTube)' },
          email: { en: 'Another email (Outlook, Hotmail, iCloud…)', es: 'Otro correo (Outlook, Hotmail, iCloud…)' },
          cards: { en: 'Bank cards saved in the browser', es: 'Tarjetas guardadas en el navegador' },
        },
      },
      when: {
        legend: { en: '4. How long ago?', es: '4. ¿Cuándo fue?' },
        options: {
          hour: { en: 'Less than an hour ago', es: 'Hace menos de una hora' },
          today: { en: 'Earlier today', es: 'Hoy, hace más rato' },
          days: { en: 'In the last few days', es: 'En los últimos días' },
          week: { en: 'More than a week ago', es: 'Hace más de una semana' },
        },
      },
    },
    next: { en: 'Next', es: 'Siguiente' },
    back: { en: 'Back', es: 'Atrás' },
    submit: { en: 'Show my steps', es: 'Ver mis pasos' },
    planTitle: { en: 'Your steps, in order', es: 'Tus pasos, en orden' },
    planSheet: { en: 'Steps after a fake download', es: 'Pasos tras una descarga falsa' },
    missing: { en: (/** @type {number} */ n) => `Answer question ${n} first.`, es: (/** @type {number} */ n) => `Responde primero a la pregunta ${n}.` },
    print: { en: 'Print the steps (one page)', es: 'Imprimir los pasos (una página)' },
    edit: { en: 'Change my answers', es: 'Cambiar mis respuestas' },
  },
};
