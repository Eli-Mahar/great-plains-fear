// Underwater vision with turbidity (RIVER-PLAN §5 item 7). Pure. Visual range of a fish for a predator falls with turbidity (NTU) and with
// light; fish see aerial predators (eagle, osprey, heron, cormorant) only when they are near the surface, looking up through the surface
// window. Turbid water shortens vision. chemicalReliance / chemicalGain below carry the direction that chemical cues then matter relatively more
// (Hartman & Abrahams 2000 as reported in Ferrari, Wisenden & Chivers 2010, doi:10.1139/Z10-029, review read in full, RESEARCH §18.2). They are wired (1.18)
// only behind the hypothesis toggle in hooks.js (default OFF): with it off the model does not shift fish to the chemical channel in turbid water.
// Sight rules: hunts use detectProb here (80 m air range, 1 m surface band); the scripted-predator scare uses hooks.js canSee (30 m, 1.6 m band).
// All constants illustrative: the exponents follow Duntley-style visibility (range about 4.6 / beam attenuation c, c rising with NTU).
import { AERIAL_FISHERS } from './ids.js';

export const VISION = Object.freeze({
  C0: 0.25, // illustrative: clear-water beam attenuation (1/m)
  C_PER_NTU: 0.12, // illustrative: attenuation per NTU (1/m)
  RANGE_MAX_M: 10, // illustrative: clear-water visual range cap
  RANGE_MIN_M: 0.1, // illustrative
  LIGHT_FLOOR: 0.05, // illustrative: range scale at full darkness
  SURFACE_BAND_M: 1, // illustrative: a fish sees up through the surface only within this depth below it
  AIR_RANGE_M: 80, // illustrative: distance at which an aerial predator is visible from just under the surface, clear water, full light
  MIN_ELEV_DEG: 10, // illustrative: below this elevation angle the predator sits at the window edge and is not resolved (Snell's window is 97 degrees across)
  CUTOFF: 2.5, // detection probability is 0 beyond this many ranges
});

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const att = (ntu) => VISION.C0 + VISION.C_PER_NTU * Math.max(0, ntu);
const lightScale = (light) => VISION.LIGHT_FLOOR + (1 - VISION.LIGHT_FLOOR) * Math.sqrt(clamp01(light));
/** Secchi-style depth (m) from turbidity: the usual rule that transparency is about 1.7 / extinction, with the extinction coefficient taken as half the beam attenuation `att` (illustrative). */
export const secchiM = (ntu) => 1.7 / (0.5 * att(ntu));
/** Visual range (m) at turbidity `ntu` and light 0..1: falls with both. */
export function rangeM(ntu, light = 1) {
  const clear = Math.min(VISION.RANGE_MAX_M, 4.6 / att(ntu));
  return Math.max(VISION.RANGE_MIN_M, clear * lightScale(light));
}
/** How much a fish relies on chemical over visual information, 0..1, rising with turbidity. The direction is cited (Hartman & Abrahams 2000 via Ferrari et al. 2010,
 *  RESEARCH §18.2: with no visual information, as in turbid water, minnows respond to conspecific alarm cue); the shape and the 0.3 / 30 NTU constants are illustrative. */
export const chemicalReliance = (ntu) => 0.3 + 0.7 * (1 - Math.exp(-Math.max(0, ntu) / 30));
/** Hypothesis toggle (hooks.js, default off): multiplier on a fish's response to an alarm cue at `ntu`, chemicalReliance(ntu) / chemicalReliance(refNtu). The reference is
 *  the most turbid water on the slider (100 NTU, user's choice 2026-12-07; was the 25 NTU default): turbid water gives the full cue response and clearer water mutes it,
 *  never more than the normal response (Wisenden & Chivers 2006: overt response to cue alone is the default in turbid water; clear water mutes it without visual
 *  confirmation). So the toggle changes river fear even at the default slider (x0.71 at 25 NTU). Magnitude illustrative. */
export const chemicalGain = (ntu, refNtu = 100) => chemicalReliance(ntu) / chemicalReliance(refNtu);

/**
 * Probability that a fish `prey` {alt, depth, speciesId} detects `predator` {speciesId, alt} at distance d (3-D slant for the water case, horizontal
 * for the aerial case) in one look. opts {ntu, light, depth}. In water: exp(-(d/range)^2). Aerial: the fish must be within SURFACE_BAND_M of the
 * surface (depth - alt) and the predator above the surface and above MIN_ELEV_DEG; the air range is cut by the water path to the surface.
 * predator.alt is metres above the bed (contract), so a flier over water has alt > depth.
 */
export function detectProb(prey, predator, d, { ntu = 0, light = 1, depth } = {}) {
  if (!(d >= 0) || !prey || !predator) return 0;
  const ph = depth ?? prey.depth;
  if (AERIAL_FISHERS.includes(predator.speciesId)) {
    if (!(ph >= 0)) return 0; // unknown water depth: cannot place the fish against the surface
    const below = ph - (prey.alt ?? 0); // metres under the surface
    if (below > VISION.SURFACE_BAND_M || below < 0) return 0;
    const height = (predator.alt ?? 0) - ph; // predator height above the water surface
    if (height < 0) return 0;
    const elev = (Math.atan2(height + below, Math.max(d, 1e-6)) * 180) / Math.PI;
    if (elev < VISION.MIN_ELEV_DEG) return 0;
    const R = VISION.AIR_RANGE_M * Math.exp(-att(ntu) * below) * lightScale(light);
    return d > VISION.CUTOFF * R ? 0 : Math.exp(-((d / R) ** 2));
  }
  const R = rangeM(ntu, light);
  return d > VISION.CUTOFF * R ? 0 : Math.exp(-((d / R) ** 2));
}
