// What is behind each kind of fake download, by its id in web/src/kinds.json: the drawing, the light level it is drawn
// for, whether what it shouts goes on a dark tag, and the face of the companion beside it. "What's on the hook" gives each
// one its step of water, and the game shows it when the light opens on a bait. A kind without its own drawing gets the
// anglerfish, so a longer list never breaks the page.
import { ANGLER, ANGLER_BOX } from './angler.js';
import { CHEST, CHEST_BOX } from './chest.js';
import { CLAM, CLAM_BOX } from './clam.js';
import { CRAB, CRAB_BOX } from './crab.js';
import { EEL_HEAD, EEL_HEAD_BOX } from './eel.js';
import { JELLY, JELLY_BOX } from './jelly.js';
import { OCTOPUS } from './octopus.js';
import { PUZZLE, PUZZLE_BOX } from './puzzle.js';
import { SIX, SIX_BOX } from './six.js';
import { nest } from './util.js';

const CREATURES = {
  'free-cheats': { box: CHEST_BOX, svg: nest(CHEST, ['c-lid', 'c-tongue', 'c-lock']), tone: 'on-bright', mood: 'alarmed' },
  'cracked-programs': { box: CLAM_BOX, svg: nest(CLAM, ['m-top', 'm-eyes', 'm-pearl']), tone: 'on-bright', mood: 'doubt' },
  'gta-6-fake-versions': { box: SIX_BOX, svg: SIX, tone: 'on-mid', dark: true, mood: 'doubt' },
  'premium-apps': { box: CRAB_BOX, svg: nest(CRAB, ['r-eyes', 'r-claw', 'r-shell', 'r-claw-small']), tone: 'on-deep', dark: true, mood: 'alarmed' },
  'fake-ai-apps': { box: [0, -60, 900, 780], svg: nest(OCTOPUS, ['o-mask', 'o-back', 'o-front', 'o-head', 'o-grip']), tone: 'on-deep', mood: 'curious' },
  // The eel of "What's on the hook" is a line of code between a tail and this head; in the game the head is enough.
  'paste-this-command': { box: EEL_HEAD_BOX, svg: nest(EEL_HEAD, ['e-jaw']), tone: 'on-deep', mood: 'focus' },
  'free-robux-nitro': { box: JELLY_BOX, svg: nest(JELLY, ['j-arms-b', 'j-arms', 'j-bell', 'j-loot-1', 'j-loot-2', 'j-loot-3']), tone: 'on-deep', mood: 'curious' },
  'fake-mods-extensions': { box: PUZZLE_BOX, svg: nest(PUZZLE, ['z-tail', 'z-fin', 'z-fin-t', 'z-eye']), tone: 'on-deep', mood: 'alarmed' },
};
const OTHER = { box: ANGLER_BOX, svg: ANGLER, tone: 'lit' };

export const hasCreature = (id) => Object.hasOwn(CREATURES, id);
export const creatureOf = (id) => (hasCreature(id) ? CREATURES[id] : OTHER);
