// The made-up videos of "Bait or real?". Invented for this page: no real title, channel or link. The game shows them in
// rounds of five (ROUNDS), so a second and a third time are not the same.
//
//   answer   'bait' or 'real'. Baitline's own rules (src/signals.ts) must say the same of its title and text, in both
//            languages: test/game.test.ts runs them.
//   kind     for a bait, its kind in web/src/kinds.json: its creature is what the light finds behind the picture, and its
//            "how to tell" says why. `say` picks the sentences of it that explain this one.
//   why      for an honest video, why nothing gives it away.
//   marks    the exact words that give a bait away: at least the ones the rules react to, and what a person sees too.
//   pic      its picture (thumbs.jsx): drawn in the same calm blues for all of them, so it never tells the answer.
//
// No imports: the build also reads it, to write the answers into the page for visitors without scripts.

export const CARDS = [
  // --- the first round
  {
    id: 'gta', pic: 'city', time: '8:24', answer: 'bait', kind: 'gta-6-fake-versions', say: [0, 1],
    title: { en: 'GTA 6 PC DOWNLOAD FREE (REAL)', es: 'GTA 6 PC DESCARGA GRATIS (REAL)' },
    text: { en: 'Full game, virus free. ZIP password: 2026', es: 'Juego completo, sin virus. Contraseña del ZIP: 2026' },
    marks: { en: ['GTA 6 PC DOWNLOAD', 'virus free', 'ZIP password: 2026'], es: ['GTA 6 PC DESCARGA', 'sin virus', 'Contraseña del ZIP: 2026'] },
  },
  {
    id: 'edit', pic: 'edit', time: '12:07', answer: 'real',
    title: { en: 'I learned to edit in 30 days', es: 'Aprendí a editar en 30 días' },
    text: { en: 'What I practised each day, and everything I got wrong.', es: 'Lo que practiqué cada día y todo lo que me salió mal.' },
    why: { en: 'Nothing gives it away: no download, no password, no code to scan.', es: 'Nada lo delata: no hay descarga, ni contraseña, ni código que escanear.' },
  },
  {
    id: 'nitro', pic: 'coins', time: '1:12', answer: 'bait', kind: 'free-robux-nitro', say: [1],
    title: { en: 'Free Robux + Nitro, scan this QR', es: 'Robux + Nitro gratis, escanea este QR' },
    text: { en: '100% safe. Get your code on Telegram after you log in.', es: '100 % seguro. Consigue tu código por Telegram al iniciar sesión.' },
    marks: { en: ['Free Robux + Nitro', 'scan this QR', '100% safe', 'Get your code on Telegram'], es: ['Robux + Nitro gratis', 'escanea este QR', '100 % seguro', 'Consigue tu código por Telegram'] },
  },
  {
    id: 'photoshop', pic: 'brush', time: '3:51', answer: 'bait', kind: 'cracked-programs', say: [0, 1],
    title: { en: 'Photoshop full version, already activated', es: 'Photoshop completo, ya activado' },
    text: { en: 'Turn off your antivirus or it won’t open. Key for unzip: ps26', es: 'Desactiva el antivirus o no se abrirá. Contraseña del ZIP: ps26' },
    marks: { en: ['Turn off your antivirus', 'Key for unzip: ps26'], es: ['Desactiva el antivirus', 'Contraseña del ZIP: ps26'] },
  },
  {
    id: 'game2d', pic: 'platform', time: '41:30', answer: 'real',
    title: { en: 'Make your first 2D game (full tutorial)', es: 'Haz tu primer juego en 2D (tutorial completo)' },
    text: { en: 'Get the free editor from its official website. We write the code together.', es: 'Baja el editor gratuito de su web oficial. Escribimos el código juntos.' },
    why: { en: 'It sends you to the official website, and hands you no file and no password.', es: 'Te manda a la web oficial y no te da ni archivos ni contraseñas.' },
  },
  // --- the second
  {
    id: 'executor', pic: 'menu', time: '5:02', answer: 'bait', kind: 'free-cheats', say: [0, 1],
    title: { en: 'Roblox executor 2026, no key, works today', es: 'Executor de Roblox 2026, sin key, funciona hoy' },
    text: { en: 'Undetected, no ban. Turn off Windows Defender before you open it.', es: 'Indetectable, sin baneo. Desactiva Windows Defender antes de abrirlo.' },
    marks: { en: ['Undetected, no ban', 'Turn off Windows Defender'], es: ['Indetectable, sin baneo', 'Desactiva Windows Defender'] },
  },
  {
    id: 'freetools', pic: 'tools', time: '9:48', answer: 'real',
    title: { en: '5 free programs I use for school', es: '5 programas gratis que uso para clase' },
    text: { en: 'Krita, LMMS, Blender and two more. I show each official website on screen.', es: 'Krita, LMMS, Blender y dos más. Enseño en pantalla la web oficial de cada uno.' },
    why: { en: 'Free can be real: these programs are free on their own websites, and nobody asks you to turn anything off.', es: 'Lo gratis también existe: estos programas son gratis en su propia web y nadie te pide apagar nada.' },
  },
  {
    id: 'command', pic: 'note', time: '0:34', answer: 'bait', kind: 'paste-this-command', say: [0, 1],
    title: { en: 'Spotify Premium free in 10 seconds, no download', es: 'Spotify Premium gratis en 10 segundos, sin descargar' },
    text: { en: 'Press Win + R, paste the command from my bio and press Enter.', es: 'Pulsa Win + R, pega el comando de mi bio y pulsa Enter.' },
    marks: { en: ['Press Win + R, paste the command'], es: ['Pulsa Win + R, pega el comando'] },
  },
  {
    id: 'drills', pic: 'build', time: '7:15', answer: 'real',
    title: { en: 'Fortnite: three building drills that worked for me', es: 'Fortnite: tres ejercicios de construcción que me funcionaron' },
    text: { en: 'Ten minutes a day in Creative mode. No cheats, just practice.', es: 'Diez minutos al día en modo Creativo. Sin cheats, solo práctica.' },
    why: { en: 'It teaches something you can do inside the game, and gives you nothing to download.', es: 'Enseña algo que puedes hacer dentro del juego y no te da nada que descargar.' },
  },
  {
    id: 'aivideo', pic: 'photo', time: '2:20', answer: 'bait', kind: 'fake-ai-apps', say: [0, 1],
    title: { en: 'This free AI turns your photos into videos', es: 'Esta IA gratis convierte tus fotos en vídeos' },
    text: { en: 'Your video comes in a ZIP. Turn off your antivirus to open it. Password: ai26', es: 'Tu vídeo llega en un ZIP. Desactiva el antivirus para abrirlo. Contraseña: ia26' },
    marks: { en: ['Your video comes in a ZIP', 'Turn off your antivirus', 'Password: ai26'], es: ['Tu vídeo llega en un ZIP', 'Desactiva el antivirus', 'Contraseña: ia26'] },
  },
  // --- the third
  {
    id: 'ps5', pic: 'console', time: '18:40', answer: 'real',
    title: { en: 'GTA 6 on PS5, my honest review (18+)', es: 'GTA 6 en PS5, mi opinión sincera (+18)' },
    text: { en: 'A week with my own copy: what I like and what I don’t. There is no PC version yet.', es: 'Una semana con mi copia: lo que me gusta y lo que no. Todavía no hay versión para PC.' },
    why: { en: 'It talks about the game on a console it is really out on, and offers no file.', es: 'Habla del juego en una consola en la que sí ha salido y no ofrece ningún archivo.' },
  },
  {
    id: 'capcut', pic: 'phone', time: '1:05', answer: 'bait', kind: 'premium-apps', say: [0, 1],
    title: { en: 'CapCut Pro unlocked APK, no watermark', es: 'APK de CapCut Pro desbloqueado, sin marca de agua' },
    text: { en: 'Allow apps from unknown sources and install it. No virus.', es: 'Permite apps de orígenes desconocidos e instálalo. Sin virus.' },
    marks: { en: ['unlocked APK', 'Allow apps from unknown sources', 'No virus'], es: ['APK de CapCut Pro desbloqueado', 'Permite apps de orígenes desconocidos', 'Sin virus'] },
  },
  {
    id: 'twostep', pic: 'shield', time: '4:44', answer: 'real',
    title: { en: 'How to turn on two-step verification', es: 'Cómo activar la verificación en dos pasos' },
    text: { en: 'It is in the settings of the app itself. It takes a minute.', es: 'Está en los ajustes de la propia app. Se tarda un minuto.' },
    why: { en: 'Everything happens inside the app you already have, and it makes your account harder to steal.', es: 'Todo pasa dentro de la app que ya tienes, y hace que tu cuenta sea más difícil de robar.' },
  },
  {
    id: 'extension', pic: 'blocks', time: '2:58', answer: 'bait', kind: 'fake-mods-extensions', say: [0],
    title: { en: 'Roblox extension that finds rare items for free', es: 'Extensión de Roblox que encuentra objetos raros gratis' },
    text: { en: 'Turn on Developer mode, click Load unpacked and choose the folder. ZIP password: rbx', es: 'Activa el modo desarrollador, pulsa Cargar descomprimida y elige la carpeta. Contraseña del ZIP: rbx' },
    marks: { en: ['Turn on Developer mode, click Load unpacked', 'ZIP password: rbx'], es: ['Activa el modo desarrollador, pulsa Cargar descomprimida', 'Contraseña del ZIP: rbx'] },
  },
  {
    id: 'mods', pic: 'cubes', time: '15:21', answer: 'real',
    title: { en: 'Our school server: 4 Minecraft mods we like', es: 'El servidor del insti: 4 mods de Minecraft que nos gustan' },
    text: { en: 'All four are on CurseForge, and I show their pages. Ask before you install.', es: 'Los cuatro están en CurseForge y enseño sus páginas. Pregunta antes de instalar.' },
    why: { en: 'It names a well-known mod site and shows the pages, with no loose file, no password and no hurry.', es: 'Nombra una web de mods conocida y enseña las páginas, sin archivos sueltos, sin contraseñas y sin prisas.' },
  },
].map((c) => ({ marks: { en: [], es: [] }, ...c }));

/** Five cards a round, the honest ones mixed in. */
export const ROUNDS = [CARDS.slice(0, 5), CARDS.slice(5, 10), CARDS.slice(10, 15)];

export const NOT_SAFE = {
  en: 'That doesn’t make it safe: no warning signs never means safe.',
  es: 'Eso no lo hace seguro: que no haya señales nunca significa que sea seguro.',
};

const SENTENCE = /(?<=[.!?])\s+/;
/** Why a card is what it is: the chosen sentences of its kind's "how to tell", or why nothing gives an honest one away. */
export function reasonOf(card, kinds, lang) {
  if (card.answer === 'real') return card.why[lang];
  const tell = kinds.find((k) => k.id === card.kind)?.tell[lang] ?? '';
  const all = tell.split(SENTENCE);
  const said = card.say.map((i) => all[i]).filter(Boolean).join(' ') || tell;
  return said.replace(/^(?:Y|And) (\p{L})/u, (_, c) => c.toUpperCase()); // a sentence taken from the middle
}

/** Splits a text at the given words: [{ text, mark }]. Each is marked once, where it first comes. */
export function split(text, marks) {
  const spans = [];
  for (const m of marks) {
    const at = text.indexOf(m);
    if (at >= 0 && !spans.some((s) => at < s[1] && at + m.length > s[0])) spans.push([at, at + m.length]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const out = [];
  let i = 0;
  for (const [a, b] of spans) {
    if (a > i) out.push({ text: text.slice(i, a), mark: false });
    out.push({ text: text.slice(a, b), mark: true });
    i = b;
  }
  if (i < text.length) out.push({ text: text.slice(i), mark: false });
  return out;
}
