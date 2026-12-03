// Mangrove tide (MANGROVE-PLAN §5.1). Pure: no DOM, no sim imports, only ids.js. Height is an M2 cosine whose amplitude moves between a neap and a
// spring range (the spring-neap setting is a UI value, not advanced in a run). Heights are metres above the lowest astronomical tide (LAT), like
// ids.js LAYOUT elevations, so depthAt(elev) is simply height minus ground elevation. Phase conventions (cycle fraction p = tH / PERIOD_H + START_PHASE):
//   p = 0 low water, p = 0.5 high water; the tide rises for p in (0, 0.5) and falls for p in (0.5, 1).
//   Phase windows (quarters of the cycle centred on the extremes): low p in [0.875, 1) U [0, 0.125); flood [0.125, 0.375); high [0.375, 0.625); ebb [0.625, 0.875).
// With TIDE.START_PHASE = 0.9 a run starts in the low-water window (the mudflat exposed); the flood follows.
// Every constant lives in ids.js TIDE (physical period, illustrative ranges until RESEARCH §20) or CONST here (all illustrative).
import { TIDE, SWIM_DEPTH_M, WADE_DEPTH_M, WET_DEPTH_M, LOW_TIDE_HUNTERS, HIGH_TIDE_HUNTERS, EDGE_HUNTERS, AERIAL } from './ids.js';

export const CONST = Object.freeze({
  LOW_WINDOW: 0.125, // illustrative: half-width (cycle fraction) of the 'low' and 'high' windows around the extremes
  EDGE_DRY_M: 0.15, // illustrative: edge hunters work up to this far onto exposed ground (depth down to -EDGE_DRY_M)
  EDGE_WET_M: 0.5, // illustrative: ... and out to this depth of water (the moving water line band)
});

const TAU = Math.PI * 2;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const frac = (x) => x - Math.floor(x);

/** Tidal range (m) for a spring setting 0 (neap) .. 1 (spring). */
export const rangeM = (spring) => TIDE.NEAP_RANGE_M + (TIDE.SPRING_RANGE_M - TIDE.NEAP_RANGE_M) * clamp01(spring);
/** Cycle fraction p in [0, 1): 0 = low water, 0.5 = high water. */
export const cycleFrac = (tH) => frac(tH / TIDE.PERIOD_H + TIDE.START_PHASE);

/** Water surface height (m above LAT) at model hour `tH`, spring setting 0..1. */
export function tideHeight(tH, spring) {
  return TIDE.MEAN_M - (rangeM(spring) / 2) * Math.cos(TAU * cycleFrac(tH));
}

/** 'flood' | 'high' | 'ebb' | 'low' (windows in the header comment). */
export function tidePhase(tH) {
  const p = cycleFrac(tH), w = CONST.LOW_WINDOW;
  if (p < w || p >= 1 - w) return 'low';
  if (p < 0.5 - w) return 'flood';
  if (p < 0.5 + w) return 'high';
  return 'ebb';
}

/** Water depth (m) over ground at `elevM`: negative = exposed. */
export const depthAt = (elevM, tH, spring) => tideHeight(tH, spring) - elevM;

/** Rate of change of the tide height, m per model hour (positive on the flood). */
export function rate(tH, spring) {
  return (rangeM(spring) / 2) * (TAU / TIDE.PERIOD_H) * Math.sin(TAU * cycleFrac(tH));
}

/** Share (0..1) of the given ground elevations that is not flooded (depth <= WET_DEPTH_M, ids.js). */
export function exposedFraction(elevs, tH, spring) {
  if (!elevs || !elevs.length) return 0;
  const h = tideHeight(tH, spring);
  let n = 0;
  for (let i = 0; i < elevs.length; i++) if (h - elevs[i] <= WET_DEPTH_M) n++;
  return n / elevs.length;
}

/** May a hunter of `speciesId` act where the water depth is `depthM`? Aerial hunters always; low-tide hunters only where the ground is exposed or
 *  waded (depth <= WADE_DEPTH_M); high-tide hunters only in water at least SWIM_DEPTH_M; edge hunters also within the band at the water line.
 *  Anything not in those guilds (prey, other species) returns false. */
export function guildActive(speciesId, depthM) {
  if (AERIAL.includes(speciesId)) return true;
  if (LOW_TIDE_HUNTERS.includes(speciesId) && depthM <= WADE_DEPTH_M) return true;
  if (HIGH_TIDE_HUNTERS.includes(speciesId) && depthM >= SWIM_DEPTH_M) return true;
  if (EDGE_HUNTERS.includes(speciesId) && depthM >= -CONST.EDGE_DRY_M && depthM <= CONST.EDGE_WET_M) return true;
  return false;
}
