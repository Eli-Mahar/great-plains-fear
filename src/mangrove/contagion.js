// Neighbour copying (MANGROVE-PLAN §5.4): a second, purely visual alarm channel. Pure: no DOM, no sim imports, only ids.js. A crab that sees
// neighbours run (HOME), wait at the mouth or drop down within the last ~1 s raises its own response, with no predator in view; the cue falls with
// distance over a range measured in body lengths. Distances in metres, ages in seconds.
import { Stage } from './ids.js';

export const CONST = Object.freeze({
  BODY_M: 0.03, // illustrative: carapace-scale body length of a fiddler crab
  RANGE_BODY_LENGTHS: 10, // illustrative: e-folding range of the cue (a few cm to dm for crabs: 10 x 3 cm = 0.3 m)
  CUT_RANGE_FACTOR: 3, // illustrative: neighbours beyond this many ranges contribute nothing
  WINDOW_S: 1, // illustrative: a neighbour's flight counts only for about this long after it starts
  STAGE_WEIGHT: Object.freeze({ [Stage.HOME]: 1, [Stage.DOWN]: 0.8, [Stage.MOUTH]: 0.5 }), // illustrative: running is the most conspicuous
  COPY_GAIN: 0.6, // illustrative: probability that a full cue alone triggers a response
  DELAY_BASE_S: 0.6, // illustrative: latency of a response without any cue
  DELAY_CUT: 0.6, // illustrative: a full cue shortens the latency by this fraction
});

const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const rangeM = () => CONST.RANGE_BODY_LENGTHS * CONST.BODY_M;

/** Cue 0..1 from neighbours [{x,y,stage,since}] around `prey` {x,y}: neighbours in HOME/MOUTH/DOWN that changed within WINDOW_S, weighted by
 *  stage, falling with distance and with age; independent cues combine as 1 - prod(1 - w). */
export function neighbourCue(prey, neighbours) {
  const R = rangeM();
  let miss = 1;
  for (const n of neighbours || []) {
    const sw = CONST.STAGE_WEIGHT[n.stage];
    if (!sw || n.since > CONST.WINDOW_S || n.since < 0) continue;
    const d = Math.hypot(n.x - prey.x, n.y - prey.y);
    if (d > CONST.CUT_RANGE_FACTOR * R) continue;
    miss *= 1 - clamp01(sw * Math.exp(-d / R) * (1 - n.since / CONST.WINDOW_S));
  }
  return clamp01(1 - miss);
}

/** Response probability from the predator-driven `threatP` and the neighbour `cue`; with copying off it is just threatP. */
export function combine(threatP, cue, copyingOn) {
  if (!copyingOn) return clamp01(threatP);
  return clamp01(1 - (1 - clamp01(threatP)) * (1 - CONST.COPY_GAIN * clamp01(cue)));
}

/** Response latency (s): shorter with a stronger neighbour cue when copying is on. */
export const responseDelayS = (cue, copyingOn) => CONST.DELAY_BASE_S * (copyingOn ? 1 - CONST.DELAY_CUT * clamp01(cue) : 1);
