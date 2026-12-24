// The signal sets that evaluation rounds measure, frozen byte for byte from git (see README.md in this folder).
// src/signals.ts moves on; a round always scores and labels with the set it names here, so its numbers never change
// because the live rules did.
import * as v1 from './v1/signals.ts';
import * as v22 from './v2.2/signals.ts';
import * as v23 from './v2.3/signals.ts';
import * as v24 from './v2.4/signals.ts';
import * as v25 from './v2.5/signals.ts';
import * as v30 from './v3.0/signals.ts';
import * as v31 from './v3.1/signals.ts';
import * as v32 from './v3.2/signals.ts';
import * as v33 from './v3.3/signals.ts';

export const FROZEN = { v1, 'v2.2': v22, 'v2.3': v23, 'v2.4': v24, 'v2.5': v25, 'v3.0': v30, 'v3.1': v31, 'v3.2': v32, 'v3.3': v33 } as const;
export type FrozenSet = keyof typeof FROZEN;

export const isFrozen = (set: string): set is FrozenSet => set in FROZEN;

/** Labels of every frozen signal, in the words of v2.5 (round 1's published text uses them), and those of v3.0 and v3.1 for
 *  the signals each of them added (v3.2 and v3.3 added none). A round's own table names each signal as the set it measured does. */
export const FROZEN_LABELS: Record<string, string> = Object.fromEntries(
  [...v33.SIGNALS, ...v32.SIGNALS, ...v31.SIGNALS, ...v30.SIGNALS, ...v1.SIGNALS, ...v22.SIGNALS, ...v23.SIGNALS, ...v24.SIGNALS, ...v25.SIGNALS].map((s) => [s.id, s.label]),
);
