// Amazon biome cues: sound through foliage in 3-D, line-of-sight visibility, sentinel detection and alarm urgency. Pure JS, no DOM, no
// terrain import: callers pass env.profile(x, y) -> 7 foliage densities in [0, 1], one per BANDS band (docs/AMAZON-PLAN.md §9).
import { airAbsorptionDbPerM, salience, registerChannel } from '../fear.js';
import { BANDS, ID } from './ids.js';
import { HAWK_FLOCK } from './tables.js';

export const FOREST = Object.freeze({
  FOLIAGE_DB_PER_M_1KHZ: 0.05, // illustrative (lead, 2026-11-13; was 0.15): about 0.2 dB/m at 6 kHz through fully dense foliage, the order of the 10-20 dB per 100 m excess attenuation reported for forest at 4-8 kHz (Marten & Marler 1977; not read, magnitude illustrative)
  FOLIAGE_FREQ_EXP: 0.8, // illustrative: loss rises with frequency (direction is textbook forest acoustics: higher frequencies lose more in vegetation)
  NOISE_DB: 35, // illustrative (lead, 2026-11-13; was 45): band-level daytime biophony at a call's frequency, above the plains calm-air N0 of 25 dB
  SIGHT_K: 0.12, // illustrative: Beer-Lambert extinction per (density x metre) of path
  STEP_M: 2, // path integration step
  MAX_STEPS: 200, // cap on steps for long paths (not a model value)
});

/** dB per metre of path through fully dense foliage at freqKHz (illustrative magnitude, textbook direction). */
export const foliageDbPerM = (freqKHz) => FOREST.FOLIAGE_DB_PER_M_1KHZ * Math.pow(Math.max(freqKHz, 0.01), FOREST.FOLIAGE_FREQ_EXP);

function bandOf(h) {
  for (let i = 0; i < BANDS.length; i++) if (h < BANDS[i][1]) return i;
  return BANDS.length - 1;
}

/** Sum of density x metres along the straight 3-D path, density read from profile at the band of each point's height. */
export function pathDensityM(from, to, profile) {
  if (typeof profile !== 'function') return 0;
  const dx = to.x - from.x, dy = to.y - from.y, dz = (to.alt || 0) - (from.alt || 0);
  const d = Math.hypot(dx, dy, dz);
  if (!(d > 0)) return 0;
  const n = Math.min(FOREST.MAX_STEPS, Math.max(1, Math.ceil(d / FOREST.STEP_M)));
  const seg = d / n;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const h = Math.max(0, (from.alt || 0) + dz * u);
    const p = profile(from.x + dx * u, from.y + dy * u);
    const v = p ? p[bandOf(h)] : 0;
    if (v > 0) sum += v * seg;
  }
  return sum;
}

/** Received level (dB) of an air call in forest: fear.js spherical spreading + air absorption, in 3-D, less foliage excess attenuation. */
export function forestReceivedLevel(cue, from, to, env = {}) {
  const d = Math.hypot(to.x - from.x, to.y - from.y, (to.alt || 0) - (from.alt || 0));
  const rl = cue.sl - 20 * Math.log10(Math.max(d, 1)) - airAbsorptionDbPerM(cue.freqKHz) * d;
  return rl - foliageDbPerM(cue.freqKHz) * pathDensityM(from, to, env.profile);
}

export function forestSalience(cue, from, to, env = {}) {
  // The forest's biophony is the floor: fear.js always passes the plains wind noise (25 + 2.5 dB per m/s), which made a calm forest
  // 10 dB too quiet and a windy one silent (1.14.0 review). Wind louder than the biophony still masks.
  return salience(forestReceivedLevel(cue, from, to, env), Math.max(FOREST.NOISE_DB, env.noiseDb ?? 0));
}

/** Register the 'forest' channel with fear.js cueStrength(). Not called at import time. */
export function registerForest() { registerChannel('forest', forestSalience); }

/** Line-of-sight transmission 0-1: exp(-k * sum(density x metres)); 1 with no foliage. */
export function visibility(from, to, profile) {
  return Math.exp(-FOREST.SIGHT_K * pathDensityM(from, to, profile));
}

/** Per-scan base detection probability of an approaching raptor at close range in clear view, by species. */
export const DETECT = Object.freeze({
  [ID.SLATE]: 0.9, // RESEARCH §16.2 (Martinez et al. 2017): T. schistogynus detected more predators than T. ardesiacus; direction only, values illustrative
  [ID.DUSKY]: 0.7, // RESEARCH §16.2: lower than slate; illustrative
  [ID.LONGWING]: 0.25, // illustrative: followers, not sentinels
  [ID.WHITEFLANK]: 0.25, // illustrative
  [ID.NUNBIRD]: 0.4, // illustrative: conspicuous canopy sentinel of its own kind
  [ID.TAMARIN]: 0.3, // illustrative
  [ID.HAWK]: 0,
  // Depth pass (AMAZON-PLAN §12), all illustrative. The emperor is the troop's aerial watcher and the saddleback the ground watcher (Peres 1993,
  // via the moustached tamarin; so the emperor's 0.4 is above the saddleback's 0.3); the shrike-tanager is a canopy sentinel (Munn 1986).
  [ID.EMPEROR]: 0.4,
  [ID.TITI]: 0.35,
  [ID.CAPUCHIN]: 0.4,
  [ID.SHRIKE_TANAGER]: 0.6,
  [ID.GREY_ANTWREN]: 0.25, // a follower
  [ID.ANTBIRD]: 0.2, // attention is on the swarm
  [ID.WOODCREEPER]: 0.2,
  [ID.TRUMPETER]: 0.5, // a ground-level lookout with its own aerial and terrestrial calls (Seddon 2002)
  [ID.PECCARY]: 0.2,
  [ID.FOREST_FALCON]: 0, // hunters, silent
  [ID.HARPY]: 0,
  [ID.OCELOT]: 0,
  [ID.BOA]: 0,
});
export const DETECT_RANGE_M = 60; // illustrative: e-folding distance of detection in clear view

/** Probability per scan that `speciesId` spots `threat` ({x,y,alt} unused beyond the caller's d) at distance d (m) with visibility vis (0-1). */
export function detectProb(speciesId, threat, d, vis = 1) {
  const base = DETECT[speciesId] ?? 0.15;
  const v = Math.min(1, Math.max(0, vis));
  return base * Math.exp(-Math.max(0, d) / DETECT_RANGE_M) * v;
}

export const URGENCY = Object.freeze({ MASS_REF_KG: 0.5, SLOPE: 0.35, MIN: 0.1 }); // illustrative

/** Alarm urgency 0-1, higher for smaller raptors (Martinez et al. 2017: more urgent notes to smaller raptors, which pose higher threat; RESEARCH §16.2). */
export function urgency(threatMassKg) {
  const m = Math.max(threatMassKg, 0.01);
  const u = 0.5 - URGENCY.SLOPE * Math.log10(m / URGENCY.MASS_REF_KG) * 1.5;
  return Math.min(1, Math.max(URGENCY.MIN, u));
}

/** Does this flock species join the alarm to a hawk in this pass? A species-level draw (Tigreros-Andrade et al. 2026 FT: about one third of a flock's species alarm; HAWK_FLOCK in tables.js).
 *  u is a uniform 0-1 draw. Species outside HAWK_FLOCK.species always pass (the rate was not measured for them). */
export const joinsAlarm = (speciesId, u) => !HAWK_FLOCK.species.includes(speciesId) || u < HAWK_FLOCK.participation;
