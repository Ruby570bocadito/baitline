# V1 · Abismo

**On this page, the anglerfish's glowing lamp becomes the "Free download" button, and Baitline is the diver's torch that
shows what is holding it.**

The same monster is seen three times, closer each time: **drawn** (the torch shows its skin), **X-rayed** (a real one,
where the page talks about looking inside a file without opening it) and **made only of words** (the lure's own link,
password and "undetected"). The last screen repeats the first one, and what the torch finds there is a real, curious fish.

## Three colours that mean something

| Colour | Hex | Its one job |
|---|---|---|
| Lamp yellow | `#FFCF3F` | **Bait.** Whatever shines: the button, the floats, what a lure shouts, the words that give it away, the flagged videos |
| Coral | `#FF7A6B` | **The trap.** Mouths, hooks, "why it is a trap", the border of the warning |
| White | `#F2F6F7` | **Baitline.** Its text and its buttons |

The page says it once: "On this page, anything yellow is bait." So the primary button is white, not yellow as the brief
suggested: a yellow "Check something" beside a yellow "Free download" would have looked like bait. To go back to a yellow
button, change `.btn` in `src/styles/base.css`.

The water is one hue in flat steps, no gradients: sky `#E6F7F9`, `#BDE8EE`, `#8DD3DD`, `#58B2C1`, `#1B5A6B`, `#154B5A`,
`#0F3A47`, `#0A2A35`, `#071C25`, ground `#06141B`. Surfaces `#0E2733` and `#16384A`; the torch's light `#0E3340` (edge)
and `#17505F` (centre). Measured on the built page at 1440 (293 texts): the lowest contrast is **7.09:1**.

## Type

**Google Sans Flex** (SIL OFL, from `@fontsource-variable`), with its roundness axis at 100. One family does everything,
cut into two files (117 KB): text (400–690) and display (700–900, width 100–125). Headlines are set narrow and heavy; the
lures shout in the widest cut. Chosen by eye at 1440 and 390 against Parkinsans, Gabarito, National Park and Funnel
Display. **Google Sans Code** (6 KB) appears only in the commands and the character art.

## The live thing

The torch. The visitor moves a flat beam (mouse, finger, arrow keys on the small fish, or by tabbing to a label) over one
drawing laid in three light levels. In the light: the fish, what it has swallowed (a key, a cookie, a password), a mouse
pointer stuck in its teeth, and three short truths. The arrow in the button turns into a hook. Pressing the button:
"Snap. That was the bait. Nothing was downloaded." Without motion the light stands still over the whole fish with every
label in it; without scripts there is a still picture, the headline and the two actions.

The checker is the same torch: the answer appears inside its light, and the bait words turn yellow where they were pasted.

## ASCII signature

"Up close, it is only words": `src/lib/words.js` paints the anglerfish's own paths on a hidden canvas and gives each cell
the next letter of the made-up lure, so the lines can be read. It decodes on entry (1.9 s), then the torch passes over it.
30 fps at most, paused off screen, one still picture without motion.

## Motion

- Star: the torch and the companion that carries it on a loose lead (springs); the anglerfish breathes, blinks, squints
  in the light and follows the small fish with its eyes; the lamp breathes; the rod sways.
- The companion swims from perch to perch beside the reader, with five faces.
- Parts of each section float up once, 80 ms apart. Nothing is hidden until it is less than a screen away.
- Eight creatures with small loops, only on screen. Come near and each reacts: the chest snaps shut, the octopus lifts
  its robot mask, the eel closes its jaw.
- The floats dip as if something pulled; the light in the checker dips and opens with each answer; the X-ray is scanned;
  the steps rise; the shoal swims and parts round the pointer.

## What is real and what is an example

- Real, read at build time: the eight kinds, their facts and sources (`../tipos.json`, first fact of each); the census
  (798 videos, 229 flagged, 1,763,099 views, 22 Dec 2026); the evaluation; the extension's words and its warning (its own
  code run on a made-up video); this week's sheet; the audience figures.
- Real, running in the page: the text check (`src/signals.ts`) and "What does it ask you to do?" (`src/asks.ts`, texts as
  they are).
- Mine, small, to replace or test before launch: the command reader (`src/lib/command.js`), which explains the pieces of
  a pasted command.
- Example, and labelled so: the answer to a link. The YouTube fragments use made-up videos.
- The extension's fragments keep the structure and words of `extension/content.css` with this page's colours. For the
  extension to match, its tokens would become: accent `#FFCF3F`, edge `#FF7A6B`, background `#12303D`, ink `#F2F6F7`,
  muted `#BDD2D8`.

## Pictures

Every creature, the companion, the thumbnails and the icons are original SVG drawings (`src/art`). Found pictures,
credited in the footer:

- "Dermatias platynogaster X-ray", Sandra Raredon/Smithsonian Institution, public domain,
  https://commons.wikimedia.org/wiki/File:Dermatias_platynogaster_X-ray.jpg (black made transparent, tinted).
- "Ex1402-dive11 fish", NOAA Okeanos Explorer, CC0,
  https://commons.wikimedia.org/wiki/File:Ex1402-dive11_fish.webm (trimmed to an 11 s square loop, cooled, no sound).

## Checks (built site, served with the site's Content-Security-Policy)

| Inspector | 1440 | 768 | 390 |
|---|---|---|---|
| `?lang=en` | 0 FAIL, 0 WARN | 0 FAIL, 0 WARN | 0 FAIL, 0 WARN |
| `?lang=es` | 0 FAIL, 0 WARN | 0 FAIL, 0 WARN | 0 FAIL, 0 WARN |

- Linter: 0 FAIL, 2 WARN, both the word "unlock" inside a made-up bait address.
- Console clean. Keyboard walk: every stop has a name and a visible ring. Works from a sub-path.
- First paint of the headline 0.45 s; settled at 1.2 s with the processor 4 times slower and a 10 Mbit/s line. At that
  speed the first screen and the creatures run at about 40 frames a second on desktop and 55 at phone size; at normal
  speed nothing drops. Layout shift 0.01.
- Tested in headless Chrome only, with emulated phones: not yet on a real phone, nor in Safari or Firefox.

## Last critique

Design 8.3 · usability 8.2 · creativity 9 · content 8.5 → **8.4** (my own score, on the screenshots).

What I would still improve:

1. Length: 19.7 screens on desktop and 27 on a phone. The eight kinds are eight of them. On a phone, the fact of each
   kind could fold away.
2. A Spanish visitor sees the English headline for an instant, until the script runs: the static HTML is in English.
3. The clip is only 480 pixels tall at its source.
4. `/check`, `/week`, `/demo` and privacy link to the live site (`SITE` in `src/copy.js`); make them relative on merging.

## Run

`npm install`, then `npm run build` (writes `dist/`, relative paths) or `npm run dev` (port 4351). The build reads
`../../baitline` and `../tipos.json`; it never writes to them.
