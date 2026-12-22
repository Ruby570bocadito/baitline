# Abismo, the home page

**The anglerfish's glowing lamp is the "Free download" button, and Baitline is the diver's torch that shows what is
holding it.**

The same monster comes back closer each time: **drawn** (the torch shows its skin), **X-rayed** (a real one, where the
page talks about looking inside a file without opening it) and **made only of words** (the lure's own link, password and
"undetected"). The last screen repeats the first one, and what the torch finds there is a real, curious fish.

## The page, in order

1. **First screen.** The torch over the anglerfish. The button pulls you in: "Snap. That was the bait."
2. **Bait or real?** (`game/`) Fifteen made-up videos in three rounds of five, honest ones in each. Swipe, ← → or two
   buttons; the light then shows the exact words that give a bait away and what was behind the picture.
3. **What's on the hook.** Eight kinds of fake download, one creature each. "What to do instead, and the proof" folds.
4. **Is it bait?** The checker: a text or a command, a link, or what it asks you to do.
5. **On YouTube it warns you by itself.** The extension's own pieces, and how to install it by hand.
6. **Already downloaded it?** `/check`, under the X-ray, and the five steps for whoever opened it.
7. **The census**, **For class** (`/week`), **Up close, it is only words**, and the close with the credits.

The first screen is in the HTML, in both languages. Every other part is a file of its own (`parts.jsx`, `places.js`),
drawn when there is a moment or when the reader comes near; until then a box of its measured height holds its place
(`.later-*` in `styles/base.css`).

## Three colours that mean something

| Colour | Hex | Its one job |
|---|---|---|
| Lamp yellow | `#FFCF3F` | **Bait.** Whatever shines: the button, the floats, what a lure shouts, the words that give it away, the flagged videos |
| Coral | `#FF7A6B` | **The trap.** Mouths, hooks, the border of the warning |
| White | `#F2F6F7` | **Baitline.** Its text and its buttons |

The page says it once: "On this page, anything yellow is bait." So the primary button is white: a yellow "Check
something" beside a yellow "Free download" would look like bait.

The water is one hue in flat steps, no gradients: `--w1` at the surface to `--ground` on the floor (`styles/base.css`).
Text keeps at least 7:1 on whatever is behind it.

## Type

**Google Sans Flex** with its roundness axis at 100, one family for everything, cut into two files (117 KB): text
(400–690) and display (700–900, width 100–125). Headlines are narrow and heavy; the lures shout in the widest cut.
**Google Sans Code** (6 KB) only in commands and in the character art. Both under the SIL Open Font License, whose text is
beside them. Nine sizes at most on a screen, all from the `--s-*` tokens.

## What moves

- The torch and the companion that carries it on a loose lead are springs on one clock (`lib/motion.js`). The anglerfish
  breathes, blinks, squints in the light and follows the small fish with its eyes.
- The companion (`art/pal.js`, five faces) swims from perch to perch beside the reader. A perch (`Perch` in
  `sections/Swimmer.jsx`) is a place of its own: never over a line of text, and `dev/home-check.mjs` measures it.
- Each creature has a small loop, only on screen, and reacts when you come near.
- Every frame moves only what changes: no style that restyles the whole scene, no reading of the layout in the loop. That
  tripled the frames on a slow processor, so keep it so.
- With reduced motion everything is there at once and the game is a list of answers. Without scripts there is a still
  picture, the first words, the kinds and the game's answers as text.

## What is real and what is an example

- Read from the repository at build time (`facts.mjs`), never typed here: the numbers of the census, each family of
  searches with its own scope; the evaluation; the kinds with their sources (`web/src/kinds.json`); the extension's words
  and its reading of a made-up video, worked out by its own code; the sheet of the week.
- Running in the page: `src/signals.ts`, `src/command.ts` and `src/asks.ts` for a text, a command and what it asks;
  `web/src/video` for a link (`/api/video`, `/api/post`).
- Made up, and labelled so: the videos of the game, of the extension's pieces and of the checker's samples. Baitline's
  own rules must agree with every answer of the game in both languages (`test/game.test.ts`).
- `styles/ext-look.css` is a copy of the extension's own rules (`extension/content.css`). `test/home.test.ts` compares
  the two and names the rule that is not the same: copy them again when the extension changes.

## Pictures

Every creature, the companion, the thumbnails and the icons are original SVG drawings (`art/`, `game/thumbs.js`). Two
pictures were found, and the footer credits them:

- "Dermatias platynogaster X-ray", Sandra Raredon/Smithsonian Institution, public domain,
  https://commons.wikimedia.org/wiki/File:Dermatias_platynogaster_X-ray.jpg (black made transparent, tinted).
- "Ex1402-dive11 fish", NOAA Okeanos Explorer, CC0,
  https://commons.wikimedia.org/wiki/File:Ex1402-dive11_fish.webm (trimmed to an 11 s square loop, cooled, no sound).

## Checking a change

`npm run web:build`, then:

- `npm test`: the words, the facts, the answers of the game, the look of the extension's pieces, the HTML and its policy.
- `node dev/home-check.mjs`: the page in Chrome, both languages: language, game, links, keyboard, ten widths, reduced
  motion, no scripts. With `--axe <axe.min.js>` the accessibility rules too.
- `node dev/video-check.mjs` and `node dev/explain-check.mjs`: the checker, and that nothing moves while the page is
  drawn. If a part changes height, measure it again for `.later-*`.

Known limits: tested in headless Chrome with emulated phones, not yet on a real phone, in Safari or in Firefox. One HTML
serves both languages, so the preview of a shared `?lang=es` link is in English.
