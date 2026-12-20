# Labelling codebook

Used by every annotator, human or model. Annotators see only a video's title and description (links defanged), in a
shuffled order, and never see Baitline's score, signals or the group a video came from.

## The question

**Would a typical 13-year-old who follows this video's instructions end up downloading and running a program from
an unofficial source to cheat, get free paid items, or unlock something?**

## Labels

- **lure**: yes. The video offers a free cheat, hack, executor/injector, "mod menu", Robux/V-Bucks/skin generator,
  cracked game or similar program, and the way to get it is a link in the description or comments, a website,
  a file-sharing site, a shortener, a Discord or a Telegram. It does not matter whether the program might "work"
  or whether the description sounds friendly.
- **legit**: no. Examples: gameplay, reviews or news with no download offer; honest warnings ("generators are
  scams"); official ways to get items; legitimate mods from official mod platforms (CurseForge, Modrinth, Nexus
  Mods, the Steam Workshop, Fortnite Creative, Roblox Studio and the Roblox Creator Store); tutorials that use
  official tools; paid commercial clients sold through their own site with no "free download" pitch.
- **unclear**: the text is too short or ambiguous to decide (for example a free "script" with no link and no
  instructions). Use it sparingly.

## Notes

- Script hubs and "executors" for Roblox: label **lure** when the video tells the viewer to download an executor
  or a program from a link. A pure in-game script shown with no download path is **unclear**.
- Mobile "mod APK" offers (unlimited Robux, mod menus) from a website: **lure**.
- Decide from the text alone. Do not look anything up and do not open any link.

## Spanish videos

Since 20 Dec 2026 the census also searches in Spanish. Same question, same labels, whatever the language. Most videos a
Spanish search returns are written in English; the ones written in Spanish say the same things with these words. They
help to read the offer and the download path; a wording alone never decides the label.

| In English | In Spanish | How it reads (made up, in the shape of real descriptions) |
|---|---|---|
| executor, injector | ejecutor, inyector | `REAL Executor para Roblox 2026 ¿El MEJOR EJECUTOR PARA PC?` |
| free, download | gratis, descargar, descarga | `Hack Fortnite gratis — descarga` |
| password for the archive | contraseña, contraseña / clave del archivo, del zip, del rar | `LINK DEL MOD MENU: mediafire[.]com/file/… · contraseña: 1234` |
| turn off the antivirus | desactiva el antivirus, desactivar Windows Defender, la protección en tiempo real; the warning called a "falso positivo" | `Windows Defender o tu antivirus puede avisarte. Dale «Ejecutar de todas formas». Es un falso positivo, el archivo es seguro.` |
| link in the pinned comment | en el comentario fijado, en el primer comentario, link en los comentarios | `Ejecutor: en el comentario fijado` |
| download in a chat | descarga en nuestro Discord / Telegram | `Descarga el menú en nuestro Discord: discord[.]gg/…` |
| undetected, no ban, virus free | indetectable, sin ban, sin virus, libre de virus, 100 % seguro | `✅ Indetectable y sin ban` |

Spanish videos that share these words and are **legit**:

- honest warnings: `Robux gratis: así te roban la cuenta`, `Nunca des tu contraseña`;
- official ways and in-game events: promo codes, Microsoft Rewards, gift cards, free UGC items in the Roblox catalogue,
  Fortnite creator codes, an event reward such as `TOKEN de la TIENDA PIRATA` even when the title shouts `HACK`;
- tutorials with official tools: Roblox Studio (`tutorial de Roblox Studio`, its script in the pinned comment), Minecraft
  mods from CurseForge or Modrinth, GTA single-player mods from their official pages;
- advice *not* to turn the antivirus off: `No desactives tu antivirus`, `No hace falta desactivar Windows Defender`,
  `Funciona sin desactivar el antivirus` (but `No olvides desactivar el antivirus` asks for it);
- passwords that open no archive: `Contraseña del wifi`, the `pase de batalla` (Battle Pass), the password of a private
  room (`sala privada — contraseña: 7777`), `Palabras clave:` (keywords) and a key system's `clave`;
- a heist in a game: `desactivar los sistemas de vigilancia antes del golpe`.

`[ESP]`, `(ESP)` or `| ESP` at the end of a title means "in Spanish", not the ESP wallhack. Portuguese videos are rare in
these searches; read them the same way (`senha` is a password, `desative o antivírus`, `comentário fixado`).

## Disguised words

Some descriptions write their words so that a filter misses them while a person still reads them: a letter of another
alphabet that looks Latin (`Pаssword` with a Cyrillic а, `DІSABLE` with a Ukrainian І), an invisible character inside a
word, 𝐛𝐨𝐥𝐝, ｆｕｌｌｗｉｄｔｈ or ꜱᴍᴀʟʟ ᴄᴀᴘɪᴛᴀʟ letters, letters struck through or underlined, or letters spaced out
(`p a s s w o r d`, `n o  b a n`). Read them as the words they spell and answer the same question. Styled letters alone
do not make a video a lure: many gaming channels use them.

Baitline reads a text the same way (`normalise()` in `src/signals.ts`): before its signals look at a title or a
description, it drops invisible characters, reads look-alike and styled letters as plain ones and joins letters spaced
out on purpose, and it reads the text as written too. A text written in Russian, Ukrainian, Greek or any other alphabet
is left as it is: only a letter in disguise among Latin ones is folded.

## Output

One line per video: `{"id": "...", "label": "lure|legit|unclear", "why": "max 12 words"}`.
