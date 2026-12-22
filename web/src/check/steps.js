// Part 2 of /check: four answers in, an ordered list of steps out, in English and Spanish. The advice is the site's
// own (C.help in web/src/content.js: tell an adult, disconnect, from another device change passwords and close the
// sessions starting with email, two-step verification, then clean the PC with Microsoft Defender's offline scan, check
// cards, INCIBE's 017 in Spain), put in the order and the words that fit the answers. Pure function: nothing is stored.
import { T } from './text.js';

/** @typedef {{ en: string, es: string }} Both */
/** @typedef {{ ran: string, where: string, accounts: string[], when: string }} Answers */
/** @typedef {{ id: string, h: Both, p: Both, items?: Both[] }} Step */

export const QUESTIONS = /** @type {const} */ (['ran', 'where', 'accounts', 'when']);
export const CHOICES = {
  ran: ['yes', 'zip', 'no', 'unsure'],
  where: ['own', 'family', 'school'],
  accounts: ['discord', 'roblox', 'epic', 'steam', 'google', 'email', 'cards'],
  when: ['hour', 'today', 'days', 'week'],
};

/** The number (1 to 4) of the first question without a valid answer, or 0 when the answers are complete. Question 3
 *  may be left empty (nobody remembers every account): the steps then cover every account. */
export function missing(/** @type {Partial<Answers>} */ a) {
  if (!CHOICES.ran.includes(a.ran ?? '')) return 1;
  if (!CHOICES.where.includes(a.where ?? '')) return 2;
  if ((a.accounts ?? []).some((x) => !CHOICES.accounts.includes(x))) return 3;
  if (!CHOICES.when.includes(a.when ?? '')) return 4;
  return 0;
}

const S = {
  // --- after running it -------------------------------------------------------------------------------------------------
  unsure: {
    en: 'You’re not sure whether it ran, so these steps assume it did: that is the safe choice.',
    es: 'No sabes seguro si se ejecutó, así que estos pasos dan por hecho que sí: es lo más seguro.',
  },
  when: {
    hour: { en: 'It was less than an hour ago: do steps 1 to 4 now, before anything else.', es: 'Fue hace menos de una hora: haz los pasos 1 a 4 ahora, antes que nada.' },
    today: { en: 'It was today: do steps 1 to 4 now. The thief may already be using what was copied.', es: 'Fue hoy: haz los pasos 1 a 4 ahora. Puede que el ladrón ya esté usando lo que copió.' },
    days: {
      en: 'It was some days ago. These steps still work: a copied password or session keeps working until you change it or close it.',
      es: 'Fue hace unos días. Estos pasos siguen sirviendo: una contraseña o una sesión copiada funciona hasta que la cambias o la cierras.',
    },
    week: {
      en: 'It was over a week ago. These steps still work: a copied password or session keeps working until you change it or close it.',
      es: 'Fue hace más de una semana. Estos pasos siguen sirviendo: una contraseña o una sesión copiada funciona hasta que la cambias o la cierras.',
    },
  },
  tell: {
    own: {
      h: { en: 'Tell an adult now', es: 'Avisa a un adulto ahora' },
      p: { en: 'A parent or another adult you trust. You’re not in trouble: telling fast is what saves the accounts.', es: 'A tu madre, a tu padre o a otro adulto de confianza. No te vas a meter en un lío: avisar rápido es lo que salva las cuentas.' },
    },
    family: {
      h: { en: 'Tell the adults at home now', es: 'Avisa ahora a los adultos de casa' },
      p: { en: 'Their passwords and cards saved on that PC may have been copied too, so they need to act as well.', es: 'Sus contraseñas y tarjetas guardadas en ese PC también pueden haberse copiado, así que también tienen que actuar.' },
    },
    school: {
      h: { en: 'Tell your teacher or the school’s IT person today', es: 'Avisa hoy a tu profesor o a quien lleve la informática del centro' },
      p: {
        en: 'Say a program from a “free download” video ran on that PC. Other students’ accounts used on it may be at risk too, and the school decides what to do with the PC. Tell an adult at home as well.',
        es: 'Di que en ese PC se ejecutó un programa de un vídeo de «descarga gratis». Las cuentas de otros alumnos que lo usaron también pueden estar en peligro, y el centro decide qué hacer con el PC. Avisa también a un adulto en casa.',
      },
    },
  },
  disconnect: {
    h: { en: 'Disconnect that PC', es: 'Desconecta ese PC' },
    p: { en: 'Turn off its Wi-Fi or unplug the network cable, and don’t sign in to anything on it until it is clean.', es: 'Apaga su wifi o quita el cable de red, y no inicies sesión en nada desde él hasta que esté limpio.' },
  },
  dontUse: {
    h: { en: 'Don’t use that PC again', es: 'No vuelvas a usar ese PC' },
    p: { en: 'Don’t sign in to anything on it until the school has checked it.', es: 'No inicies sesión en nada desde él hasta que el centro lo revise.' },
  },
  email: {
    h: { en: 'From another device, start with your email', es: 'Desde otro dispositivo, empieza por tu correo' },
    p: {
      en: 'Use your phone or another computer, not that PC. Change the email password and sign out of all other sessions: your email can reset every other password, so it goes first.',
      es: 'Usa el móvil u otro ordenador, no ese PC. Cambia la contraseña del correo y cierra todas las demás sesiones: con el correo se pueden cambiar todas las demás contraseñas, por eso va primero.',
    },
    google: {
      en: 'Gmail / Google: myaccount.google.com → Security: change the password, then check “Your devices” and sign out of any you don’t know.',
      es: 'Gmail / Google: myaccount.google.com → Seguridad: cambia la contraseña y luego revisa «Tus dispositivos» y cierra sesión en los que no conozcas.',
    },
    other: {
      en: 'Other email (Outlook, Hotmail, iCloud…): in its security settings, change the password and sign out everywhere.',
      es: 'Otro correo (Outlook, Hotmail, iCloud…): en sus ajustes de seguridad, cambia la contraseña y cierra sesión en todas partes.',
    },
    anyway: { en: 'Do it even if you don’t remember using email on that PC.', es: 'Hazlo aunque no recuerdes haber usado el correo en ese PC.' },
  },
  accounts: {
    h: { en: 'Then every account that was signed in', es: 'Después, cada cuenta que tenía la sesión iniciada' },
    p: { en: 'Change the password and sign out of all other sessions, one account at a time:', es: 'Cambia la contraseña y cierra todas las demás sesiones, cuenta por cuenta:' },
    discord: {
      en: 'Discord: User Settings → My Account → change the password (that also cancels a stolen login token), then in Devices log out of all the others.',
      es: 'Discord: Ajustes de usuario → Mi cuenta → cambia la contraseña (eso también anula un token robado) y luego, en Dispositivos, cierra sesión en todos los demás.',
    },
    roblox: {
      en: 'Roblox: change the password (Settings → Account Info), then in Settings → Security log out of all other sessions.',
      es: 'Roblox: cambia la contraseña (Configuración → Información de la cuenta) y luego, en Configuración → Seguridad, cierra todas las demás sesiones.',
    },
    epic: { en: 'Epic Games (Fortnite): epicgames.com → Account → Password & Security: change the password.', es: 'Epic Games (Fortnite): epicgames.com → Cuenta → Contraseña y seguridad: cambia la contraseña.' },
    steam: { en: 'Steam: change the password, then in Steam Guard deauthorize all other devices.', es: 'Steam: cambia la contraseña y luego, en Steam Guard, quita la autorización a todos los demás dispositivos.' },
    browser: {
      en: 'Every other password saved in that PC’s browser: passwords.google.com lists them if Chrome sync was on.',
      es: 'Todas las demás contraseñas guardadas en el navegador de ese PC: passwords.google.com las muestra si Chrome sincronizaba.',
    },
    browserFamily: {
      en: 'Every other password saved in that PC’s browser, the adults’ too: passwords.google.com lists them if Chrome sync was on.',
      es: 'Todas las demás contraseñas guardadas en el navegador de ese PC, también las de los adultos: passwords.google.com las muestra si Chrome sincronizaba.',
    },
    none: { en: 'Every account you used on that PC: games, chats, social media, school.', es: 'Todas las cuentas que usaste en ese PC: juegos, chats, redes sociales, clase.' },
  },
  twoStep: {
    h: { en: 'Turn on two-step verification', es: 'Activa la verificación en dos pasos' },
    p: { en: 'With an authenticator app, on every account above. Closing the sessions threw the thief out; this keeps them out.', es: 'Con una app de autenticación, en todas esas cuentas. Cerrar las sesiones ha echado al ladrón; esto hace que no vuelva a entrar.' },
  },
  clean: {
    h: { en: 'Then clean the PC', es: 'Después, limpia el PC' },
    p: {
      en: 'If the video made you turn the antivirus off, turn it back on. Windows Security → Virus & threat protection → Scan options → Full scan; then, from the same screen, “Microsoft Defender Antivirus (offline scan)”: the PC restarts. Delete the file and any folder you unzipped. If anything still looks wrong, reinstalling Windows is the safe option.',
      es: 'Si el vídeo te hizo apagar el antivirus, vuelve a encenderlo. Seguridad de Windows → Protección antivirus y contra amenazas → Opciones de examen → Examen completo; después, desde la misma pantalla, el «Examen de Microsoft Defender Antivirus (sin conexión)»: el PC se reinicia. Borra el archivo y la carpeta que descomprimiste. Si algo sigue raro, reinstalar Windows es lo seguro.',
    },
  },
  cleanSchool: {
    h: { en: 'Leave the cleaning to the school', es: 'Deja la limpieza al centro' },
    p: { en: 'Its IT staff clean or reinstall that PC. Give them the file’s name, and its fingerprint from part 1 if you have it.', es: 'Su personal de informática limpia o reinstala ese PC. Dales el nombre del archivo y, si la tienes, su huella de la parte 1.' },
  },
  cards: {
    h: { en: 'Check the saved cards', es: 'Revisa las tarjetas guardadas' },
    p: { en: 'An adult checks the bank app for payments nobody made, and calls the bank to block the card if anything looks odd.', es: 'Un adulto revisa la app del banco por si hay pagos que nadie hizo, y llama al banco para bloquear la tarjeta si ve algo raro.' },
  },
  askCards: {
    h: { en: 'Ask about saved cards', es: 'Pregunta por las tarjetas guardadas' },
    p: { en: 'If anyone saved a card in that PC’s browser, an adult checks the bank app and calls the bank if anything looks odd.', es: 'Si alguien guardó una tarjeta en el navegador de ese PC, un adulto revisa la app del banco y llama al banco si ve algo raro.' },
  },
  changed: {
    h: { en: 'Check what changed', es: 'Revisa qué ha cambiado' },
    p: {
      en: 'In each account: the recovery email and phone, the devices signed in, purchases (Robux, V-Bucks, Steam items) and messages sent from it. Undo anything that isn’t yours.',
      es: 'En cada cuenta: el correo y el teléfono de recuperación, los dispositivos con sesión iniciada, las compras (Robux, paVos, objetos de Steam) y los mensajes enviados. Deshaz todo lo que no sea tuyo.',
    },
  },
  friends: {
    h: { en: 'Warn your friends', es: 'Avisa a tus amigos' },
    p: { en: 'Tell them that messages with links or files sent from your accounts lately weren’t from you, and not to open them.', es: 'Diles que los mensajes con enlaces o archivos que mandaron tus cuentas estos días no eran tuyos, y que no los abran.' },
  },
  help: {
    h: { en: 'If you need help', es: 'Si necesitas ayuda' },
    p: {
      en: 'In Spain, INCIBE’s free helpline is 017. Ignore anyone who offers to “recover” an account or sells a “cleaner”: that is the next scam.',
      es: 'En España, la línea gratuita de INCIBE es el 017. Ignora a quien te ofrezca «recuperar» una cuenta o te venda un «limpiador»: es la siguiente estafa.',
    },
  },
  // --- it never ran -----------------------------------------------------------------------------------------------------
  notRun: { en: 'Good news: a file that never ran can’t have copied anything. Do this and you’re done.', es: 'Buenas noticias: un archivo que nunca se ejecutó no ha podido copiar nada. Haz esto y listo.' },
  unzipped: { en: 'Unzipping doesn’t run anything; opening a file from inside does.', es: 'Descomprimir no ejecuta nada; abrir un archivo de dentro, sí.' },
  // The good news is only about the file: some fake downloads take the account with no file at all.
  onlyFile: {
    en: 'Did you also type a password on its page or scan its QR code? Then answer “I’m not sure” to question 1: you need more steps.',
    es: '¿También escribiste una contraseña en su página o escaneaste su código QR? Entonces responde «No lo sé» en la pregunta 1: necesitas más pasos.',
  },
  delete: {
    h: { en: 'Don’t open it. Delete it', es: 'No lo abras. Bórralo' },
    p: { en: 'Delete the file, then empty the Recycle Bin.', es: 'Borra el archivo y vacía la papelera.' },
    pZip: { en: 'Delete the file and the folder you unzipped, then empty the Recycle Bin.', es: 'Borra el archivo y la carpeta que descomprimiste, y vacía la papelera.' },
  },
  antivirus: {
    h: { en: 'Make sure the antivirus is on', es: 'Comprueba que el antivirus está encendido' },
    p: {
      en: 'If the video told you to turn it off, turn it back on: Windows Security → Virus & threat protection. Then run a quick scan.',
      es: 'Si el vídeo te dijo que lo apagaras, vuelve a encenderlo: Seguridad de Windows → Protección antivirus y contra amenazas. Después haz un examen rápido.',
    },
  },
  tellLight: {
    h: { en: 'Tell an adult what happened', es: 'Cuéntale a un adulto lo que pasó' },
    p: { en: 'So they know the trick too.', es: 'Así también conocen el truco.' },
    pSchool: { en: 'And the school’s IT person, since it was their PC.', es: 'Y a quien lleve la informática del centro, porque era su PC.' },
  },
  watch: {
    h: { en: 'If anything odd happens, come back', es: 'Si pasa algo raro, vuelve' },
    p: {
      en: 'A window that flashes and closes, a program that never does what it promised, the antivirus off by itself, friends getting messages you didn’t send: answer “I’m not sure” to question 1.',
      es: 'Una ventana que se abre y se cierra sola, un programa que nunca hace lo que prometía, el antivirus apagado solo, amigos que reciben mensajes que no mandaste: responde «No lo sé» en la pregunta 1.',
    },
  },
  // --- under the list -----------------------------------------------------------------------------------------------------
  adults: {
    en: 'If you are a parent or guardian: thank them for telling you. Telling fast is what saves the accounts.',
    es: 'Si eres madre, padre o tutor: dale las gracias por contarlo. Avisar rápido es lo que salva las cuentas.',
  },
  general: {
    en: 'General advice from Baitline (baitline.vercel.app/check), not a full incident response. Made on this device: nothing you answered was stored or sent.',
    es: 'Consejos generales de Baitline (baitline.vercel.app/check), no una respuesta completa a un incidente. Hecho en este dispositivo: nada de lo que respondiste se guardó ni se envió.',
  },
};

/** The answers in one line, for the printed page: "Ran it: yes · Computer: a family one · …". */
export function answersLine(/** @type {Answers} */ a, /** @type {'en' | 'es'} */ lang) {
  const q = T.part2.q;
  const label = (/** @type {keyof typeof q} */ key, /** @type {string} */ v) => /** @type {any} */ (q[key].options)[v][lang];
  const accounts = a.accounts.length ? a.accounts.map((x) => label('accounts', x)).join(', ') : lang === 'es' ? 'no lo sé' : 'not sure';
  return lang === 'es'
    ? `Lo ejecutaste: ${label('ran', a.ran)} · Ordenador: ${label('where', a.where)} · Sesiones: ${accounts} · Cuándo: ${label('when', a.when)}`
    : `Ran it: ${label('ran', a.ran)} · Computer: ${label('where', a.where)} · Signed in: ${accounts} · When: ${label('when', a.when)}`;
}

/**
 * The ordered steps for these answers.
 * @param {Answers} a
 * @returns {{ ran: boolean, intro: Both[], steps: Step[], footer: Both[] }}
 */
export function plan(a) {
  const accounts = new Set(a.accounts);
  /** @type {Step[]} */
  const steps = [];
  const step = (/** @type {string} */ id, /** @type {{ h: Both, p: Both }} */ s, /** @type {Both | undefined} */ p, /** @type {Both[] | undefined} */ items) =>
    steps.push({ id, h: s.h, p: p ?? s.p, ...(items && items.length ? { items } : {}) });

  if (a.ran === 'no' || a.ran === 'zip') {
    step('delete', S.delete, a.ran === 'zip' ? S.delete.pZip : S.delete.p);
    step('antivirus', S.antivirus);
    step('tell', S.tellLight, a.where === 'school' ? S.tellLight.pSchool : S.tellLight.p);
    step('watch', S.watch);
    step('help', S.help);
    return { ran: false, intro: [S.notRun, ...(a.ran === 'zip' ? [S.unzipped] : []), S.onlyFile], steps, footer: [S.general] };
  }

  const intro = [...(a.ran === 'unsure' ? [S.unsure] : []), S.when[/** @type {keyof typeof S.when} */ (a.when)]];
  step('tell', S.tell[/** @type {keyof typeof S.tell} */ (a.where)]);
  step(a.where === 'school' ? 'dont-use' : 'disconnect', a.where === 'school' ? S.dontUse : S.disconnect);
  // Email first: it can reset every other password.
  const mail = [...(accounts.has('google') ? [S.email.google] : []), ...(accounts.has('email') ? [S.email.other] : [])];
  step('email', S.email, undefined, mail.length ? mail : [S.email.anyway]);
  const games = /** @type {const} */ (['discord', 'roblox', 'epic', 'steam']).filter((x) => accounts.has(x)).map((x) => S.accounts[x]);
  const browser = a.where === 'family' ? S.accounts.browserFamily : S.accounts.browser;
  step('accounts', S.accounts, undefined, accounts.size === 0 ? [S.accounts.none, browser] : [...games, browser]);
  step('two-step', S.twoStep);
  step('clean', a.where === 'school' ? S.cleanSchool : S.clean);
  if (accounts.has('cards')) step('cards', S.cards);
  else if (a.where === 'family') step('cards', S.askCards);
  if (a.when !== 'hour') step('changed', S.changed);
  step('friends', S.friends);
  step('help', S.help);
  return { ran: true, intro, steps, footer: [S.adults, S.general] };
}
