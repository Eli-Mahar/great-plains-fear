// Arctic biome snow: a drifted snowpack field, sound through snow, fox plunge/dig and ermine attacks, the melt clock and the
// subnivean/exposed split. Pure JS, no DOM, no three.js, deterministic. docs/ARCTIC-PLAN.md §5 items 1-4 and 6; evidence RESEARCH §17.
// RESEARCH §17 and §17.9 (full-text readings added by the lead). Directions and the numbers §17.9 records are cited; no attempt success rates exist in the sources, so success magnitudes stay `illustrative`.
import { fbm2, mulberry32 } from '../contracts.js';

export { mulberry32 };

export const SNOW = Object.freeze({
  // --- snowpack field (all illustrative; layer split direction is Poirier et al. 2019, §17.3: tunnels in the soft depth-hoar layer above the ground)
  WIND_TO_RAD: 0.5, // illustrative: prevailing wind blows TOWARD this angle (radians from +x, counter-clockwise); lee = downwind of a ridge
  PROBE_M: 15, // illustrative: finite-difference step for slope along the wind
  RING_M: 40, // illustrative: radius of the ring used to tell crests from hollows
  CREST_REF_M: 3, // illustrative: crest height above the ring mean that counts as fully exposed
  LEE_REF: 0.08, // illustrative: along-wind slope that counts as full lee
  BASE_CM: 35, // RESEARCH §17.9: Bylot end-of-winter mean depth 33.8 +/- 2.5 cm (Bilodeau 2013); this is the level-ground depth before drifts and scour
  CREST_SCOUR_CM: 30, // illustrative: depth removed on a full crest, added in a full hollow
  LEE_DRIFT_CM: 150, // illustrative (lead 2026-11-14, was 35, which capped drifts near 80 cm): depth added in a full lee, so the deepest lee drifts reach
  // about 1.5-2 m, as on Bylot (drifts up to 2 m, RESEARCH §17.9)
  LEE_EXP: 2, // illustrative: drift depth grows as lee^2, so only strongly sheltered ground drifts deep and the frame mean stays near BASE_CM
  WINDWARD_CM: 35, // illustrative: depth removed on a full windward slope (the old linear lee term on that side)
  NOISE_CM: 8, // illustrative: small-scale depth variation
  MIN_CM: 5, // illustrative: scoured ground keeps a little snow until melt
  MAX_CM: 200, // RESEARCH §17.9: Bylot drifts reach up to 2 m (Bilodeau 2013)
  HOAR_FRAC: 0.3, // illustrative: share of depth that is soft depth hoar (§17.3 gives direction only)
  HOAR_MAX_CM: 25, // illustrative
  SLAB_FRAC: 0.2, // illustrative: share of depth that is hard wind slab on level ground
  SLAB_EXPOSED_FRAC: 0.2, // illustrative: extra slab share on exposed ground
  SLAB_MAX_CM: 40, // illustrative
  HARD_BASE: 0.25, // illustrative: hardness 0-1 on sheltered shallow snow
  HARD_WIND: 0.35, // illustrative: hardness added by wind packing on exposed ground
  HARD_DEPTH: 0.25, // illustrative: hardness added with depth (a hard basal layer is §17.3, Poirier 2023; magnitude not read)
  DENSITY_MIN: 150, // kg/m3, illustrative (soft)
  DENSITY_SPAN: 250, // kg/m3, illustrative (to 400 when fully hard)
  // --- melt clock (illustrative curve; the plan places the melt in about late May to mid June on Bylot, not in RESEARCH §17)
  MELT_TOUT_BASE: 0.25, // illustrative: melt fraction at which a point with no snow weight is bare
  MELT_TOUT_DEPTH: 0.6, // illustrative: later bare date per unit relative depth (drifts last)
  MELT_TOUT_CREST: 0.1, // illustrative: crests open earlier
  MELT_MIN_TOUT: 0.1, // illustrative
  MELT_SHAPE: 1.4, // illustrative: depth decline exponent
  // --- subnivean (illustrative)
  MIN_TUNNEL_CM: 15, // illustrative: least depth that lets lemmings tunnel (the 32 of 33 depth-hoar tunnels, §17.3, give no depth)
});

export const SOUND = Object.freeze({
  // Recalibrated against the field record (RESEARCH §17.9): Bylot foxes plunged at ~29 cm and dug to nests 55-73 cm deep (Bilodeau 2013; Ovsyanikov 1993 to 70-80 cm),
  // so a lemming must stay locatable through snow that deep. Datt 2016 (1.45-3.77 dB/cm, abstract only, dense lab samples) is kept only as an upper bound.
  DENSE_MAX_DB_PER_CM: 3.77, // RESEARCH §17.2: Datt et al. 2016 upper bound for dense snow; no layer may exceed it
  REF_DB_PER_CM: 0.3, // RESEARCH §17.9: Capelli et al. 2016, 0.3-1.6 dB/cm at 8-35 kHz, rising with frequency. Used here as the loss at 8 kHz in 250 kg/m3 snow (its LOW end), and extrapolated to 1-4 kHz: illustrative
  REF_KHZ: 8, // RESEARCH §17.9: lowest Capelli frequency
  FREQ_EXP: 0.4, // illustrative: loss per cm rises as (f / 8 kHz)^0.4 (direction cited, §17.9; exponent not); gives about 0.2 dB/cm at 3 kHz in average snow
  DENSITY_REF: 250, // kg/m3, illustrative: density at which REF_DB_PER_CM applies
  DENSITY_EXP: 1.5, // illustrative: loss rises with density (direction only; Capelli found no clear density effect, §17.9, so wind slab is lossier only by assumption)
  SLAB_DENSITY: 375, // kg/m3, illustrative: hard wind slab
  MID_DENSITY: 250, // kg/m3, illustrative: middle layer
  HOAR_DENSITY: 170, // kg/m3, illustrative: soft depth hoar
  LEMMING_DB: 50, // dB at 1 m, illustrative source level of a lemming call (no lemming data, §17.9). ARC-1 (was 28): raised so a fox hears a lemming from tens of metres (about 45 m at 29 cm, about 19 m at 77 cm in a light breeze) and jumps and digs occur in a run in the Bilodeau 2013 pattern (RESEARCH §17.9); capped near 50 so a 2 m drift still blocks a 1 m call in uniform 250 kg/m3 snow (arctic-behavior test)
  LEMMING_CALL_KHZ: [1.5, 4], // illustrative bracket: no brown or collared lemming data; a non-Arctic steppe lemming squeaks at a 1.5-4 kHz fundamental (§17.9)
  NOISE_DB: 20, // illustrative: typical surface noise at the call frequency (default)
  WINDY_NOISE_DB: 30, // illustrative: windy surface noise
  CALM_NOISE_DB: 10, // illustrative: calm-wind surface noise
});

/** Red fox audiogram, dB SPL (Malkemper et al. 2015, thesis version; RESEARCH §17.9): [kHz, threshold]. Applied to the arctic fox (data there are poorer; the transfer is an assumption). */
export const FOX_AUDIOGRAM = Object.freeze([[0.5, 13], [1, 5], [2, -5], [4, -15], [8, 2], [16, 6]].map((p) => Object.freeze(p)));

/** Fox hearing threshold (dB SPL) at freqKHz, linear in log-frequency between audiogram points, flat outside. */
export function foxThresholdDb(freqKHz) {
  const a = FOX_AUDIOGRAM;
  if (!(freqKHz > a[0][0])) return a[0][1];
  for (let i = 1; i < a.length; i++) {
    if (freqKHz <= a[i][0]) {
      const u = Math.log(freqKHz / a[i - 1][0]) / Math.log(a[i][0] / a[i - 1][0]);
      return a[i - 1][1] + (a[i][1] - a[i - 1][1]) * u;
    }
  }
  return a[a.length - 1][1];
}

export const ATTACK = Object.freeze({
  PLUNGE_MAX_CM: 30, // RESEARCH §17.9: Bylot fox jump sites ~29 cm deep (n=9, read from a figure; Bilodeau 2013); Wrangel Island limit ~15 cm for jumping, 70-80 cm for digging (Ovsyanikov 1993, cited there). Deeper than this the fox digs
  PLUNGE_MAX_HARD: 0.6, // illustrative: harder than this the fox digs (a hardness effect on jumps was NOT found in the soft Bylot year, §17.9, so this is illustrative)
  PLUNGE_P0: 0.6, // illustrative: plunge success in thin soft snow
  PLUNGE_DEPTH_REF_CM: 100, // illustrative: depth at which plunge success reaches 0
  PLUNGE_HARD_EFFECT: 0.7, // illustrative (hardness effect not supported by §17.9): share of plunge success lost at hardness 1
  DIG_P0: 0.55, // illustrative: dig success
  DIG_DEPTH_SLOPE: 0.1, // illustrative: dig success lost between depth 0 and DIG_DEPTH_REF_CM (weak: dig depth was not limited, predated vs non-predated nests P=0.988, §17.9)
  DIG_DEPTH_REF_CM: 150, // illustrative
  PLUNGE_S: 2, // illustrative: seconds for a plunge (foxes jump at about 4 m/s, Yuk et al. 2024, §17.4 summary)
  DIG_BASE_S: 15, // illustrative: seconds to start a dig
  DIG_PER_CM_S: 0.2, // illustrative: extra seconds per cm of snow (digging takes longer, so prey can move, §17.3 direction)
  JITTER: 0.2, // illustrative: +/- fraction on durations
  // Directional pounce (Červený et al. 2011, §17.9; a hypothesis, off by default). Two good arcs: north (340-40 deg, 72.5% success) and south (160-220 deg, 60%); under 18% elsewhere.
  DIR_CENTER_RAD: 0, // RESEARCH §17.9: north arc 340-40 deg, centre 0 (magnetic vs true north ignored; the 74% cluster centre ~20 deg is not used)
  DIR_HALF_ARC_RAD: (40 * Math.PI) / 180, // RESEARCH §17.9: north arc half-width 40 deg
  DIR2_CENTER_RAD: (190 * Math.PI) / 180, // RESEARCH §17.9: south arc 160-220 deg, centre 190
  DIR2_HALF_ARC_RAD: (30 * Math.PI) / 180, // RESEARCH §17.9: south arc half-width 30 deg
  DIR_IN_MULT: 1.5, // illustrative multiplier in the north arc (ordering from §17.9: 72.5% north, 60% south, <18% elsewhere)
  DIR2_IN_MULT: 1.25, // illustrative multiplier in the south arc (ratio 60/72.5 of the north arc's)
  DIR_OUT_MULT: 0.4, // illustrative multiplier elsewhere (§17.9: under 18%, mostly unsuccessful)
  ERMINE_P: 0.5, // illustrative level; independence from depth is cited: 33 of 886 Bylot winter nests ermine-predated, no depth effect P=0.33 (Bilodeau 2013, §17.9); Duchesne 2009: 77 +/- 34 vs 78 +/- 41 cm
  ERMINE_S: 6, // illustrative: seconds
});

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = (t) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };
const elevOf = (g) => (typeof g === 'number' ? g : (g && Number.isFinite(g.elev) ? g.elev : 0));

/** Compass bearing (radians clockwise from north) of a displacement; +y is north, +x is east. */
export const bearingOf = (dx, dy) => Math.atan2(dx, dy);

/** Default synthetic tundra relief in metres (illustrative): low rolling ridges, a few metres high. */
export function tundraRelief(seed = 1) {
  return (x, y) => 14 * fbm2(x, y, { scale: 250, octaves: 4, seed: (seed | 0) + 4421 });
}

/**
 * Snowpack. `ground(x, y)` returns elevation in metres (a number, or {elev}); default is a synthetic tundra relief.
 * at(x, y, meltFrac) -> { depthCm, slabCm, hoarCm, hardness 0-1, density kg/m3 }; meltFrac 0 = late winter, 1 = snow gone.
 */
export function createSnowpack({ seed = 1, ground } = {}) {
  const g = ground || tundraRelief(seed);
  const h = (x, y) => elevOf(g(x, y));
  const wx = Math.cos(SNOW.WIND_TO_RAD), wy = Math.sin(SNOW.WIND_TO_RAD);
  const nseed = (seed | 0) + 977;

  function base(x, y) {
    const d = SNOW.PROBE_M, r = SNOW.RING_M;
    const up = h(x - wx * d, y - wy * d), dn = h(x + wx * d, y + wy * d);
    const lee = clamp(((up - dn) / (2 * d)) / SNOW.LEE_REF, -1, 1); // + when the ground upwind is higher: sheltered, drifting
    const ring = (h(x + r, y) + h(x - r, y) + h(x, y + r) + h(x, y - r)) / 4;
    const crest = clamp((h(x, y) - ring) / SNOW.CREST_REF_M, -1, 1); // + on crests, - in hollows
    const noise = (fbm2(x, y, { scale: 30, octaves: 2, seed: nseed }) - 0.5) * 2 * SNOW.NOISE_CM;
    const d0 = clamp(SNOW.BASE_CM - SNOW.CREST_SCOUR_CM * crest + (lee > 0 ? SNOW.LEE_DRIFT_CM * Math.pow(lee, SNOW.LEE_EXP) : SNOW.WINDWARD_CM * lee) + noise, SNOW.MIN_CM, SNOW.MAX_CM);
    return { d0, crest, lee };
  }

  function at(x, y, meltFrac = 0) {
    const { d0, crest } = base(x, y);
    const m = clamp(meltFrac, 0, 1);
    const expo = clamp(crest * 0.5 + 0.5, 0, 1);
    const tOut = clamp(SNOW.MELT_TOUT_BASE + SNOW.MELT_TOUT_DEPTH * (d0 / SNOW.MAX_CM) - SNOW.MELT_TOUT_CREST * crest, SNOW.MELT_MIN_TOUT, 1);
    const depthCm = m >= tOut ? 0 : d0 * (1 - Math.pow(m / tOut, SNOW.MELT_SHAPE));
    const frac = d0 > 0 ? depthCm / d0 : 0;
    // Layers are properties of the winter pack; they thin in proportion as it melts. slab + hoar never exceed depth.
    const slab0 = Math.min(SNOW.SLAB_MAX_CM, d0 * (SNOW.SLAB_FRAC + SNOW.SLAB_EXPOSED_FRAC * expo));
    const hoar0 = Math.min(SNOW.HOAR_MAX_CM, d0 * SNOW.HOAR_FRAC);
    const slabCm = slab0 * frac, hoarCm = hoar0 * frac;
    const hardness = clamp(SNOW.HARD_BASE + SNOW.HARD_WIND * expo + SNOW.HARD_DEPTH * Math.min(1, d0 / 100), 0, 1);
    const density = SNOW.DENSITY_MIN + SNOW.DENSITY_SPAN * hardness;
    return { depthCm, slabCm, hoarCm, hardness, density };
  }
  return { at, seed };
}

// ---------- melt clock ----------

/** Sim time -> melt fraction 0-1 over a run of runS seconds (illustrative smoothstep). */
export function meltAt(tS, runS) {
  return runS > 0 ? smoothstep(tS / runS) : 1;
}

/** True when the snow is deep enough to tunnel in (illustrative minimum). */
export const isSubnivean = (depthCm) => depthCm >= SNOW.MIN_TUNNEL_CM;

/** 'subnivean' | 'exposed' for a lemming at (x, y) given the melt fraction. */
export function lemmingState(snowpack, x, y, meltFrac) {
  return isSubnivean(snowpack.at(x, y, meltFrac).depthCm) ? 'subnivean' : 'exposed';
}

// ---------- sound through snow ----------

const perCmDb = (freqKHz) => Math.min(SOUND.DENSE_MAX_DB_PER_CM, SOUND.REF_DB_PER_CM * Math.pow(Math.max(freqKHz, 0.01) / SOUND.REF_KHZ, SOUND.FREQ_EXP));
const densF = (rho) => Math.pow(Math.max(rho, 1) / SOUND.DENSITY_REF, SOUND.DENSITY_EXP);

/** Typical layering for a depth: wind slab on top, depth hoar at the base, the rest in the middle (illustrative fractions from SNOW). */
export function typicalLayers(depthCm) {
  const d = Math.max(depthCm, 0);
  const slabCm = Math.min(SNOW.SLAB_MAX_CM, SNOW.SLAB_FRAC * d), hoarCm = Math.min(SNOW.HOAR_MAX_CM, SNOW.HOAR_FRAC * d);
  return { slabCm, midCm: d - slabCm - hoarCm, hoarCm };
}

/** Loss (dB) through explicit layers, each with its own density: sum of cm x dB/cm x density factor. Lossier slab, quieter hoar (direction assumed). */
export function layerLossDb({ slabCm = 0, midCm = 0, hoarCm = 0 }, freqKHz) {
  return perCmDb(freqKHz) * (slabCm * densF(SOUND.SLAB_DENSITY) + midCm * densF(SOUND.MID_DENSITY) + hoarCm * densF(SOUND.HOAR_DENSITY));
}

/** Loss through a snowpack.at() sample (uses its slab and hoar thicknesses; the rest is middle layer). */
export function snowLossAtDb(sample, freqKHz) {
  const slabCm = sample.slabCm, hoarCm = sample.hoarCm;
  return layerLossDb({ slabCm, hoarCm, midCm: Math.max(0, sample.depthCm - slabCm - hoarCm) }, freqKHz);
}

/**
 * Transmission loss (dB) through depthCm of snow at freqKHz. Per cm: 0.3 dB/cm at 8 kHz (Capelli et al. 2016, §17.9) falling as
 * (f/8)^0.4 toward low frequencies (the extrapolation to 1-4 kHz is illustrative), times (density/250)^1.5, summed over layers.
 * With `density` given the snow is one uniform layer; otherwise the typical layering. 0 at depth 0; monotone in depth, frequency and density.
 */
export function snowLossDb(depthCm, freqKHz, density) {
  if (!(depthCm > 0)) return 0;
  if (density !== undefined) return perCmDb(freqKHz) * densF(density) * depthCm;
  return layerLossDb(typicalLayers(depthCm), freqKHz);
}

/** Alarm split: the same loss applies surface to subnivean and subnivean to surface. */
export const crossSnowDb = (depthCm, freqKHz, density) => snowLossDb(depthCm, freqKHz, density);

/** Level (dB) just above the snow surface of a source depthCm below it (before spreading in air). */
export const surfaceLevelDb = (sourceDb, depthCm, freqKHz, density) => sourceDb - snowLossDb(depthCm, freqKHz, density);
// Not modelled: foxes may also locate nests by smell before digging (no source read).

/**
 * Can a listener on the surface locate a source under depthCm of snow, distM away (horizontal)? Spherical spreading in air after the
 * snow (sourceDb referenced to 1 m); audible when above hearing threshold and wind noise, summed as powers (threshold: red fox audiogram by default, §17.9; wind noise illustrative).
 */
export function canLocate({ sourceDb = SOUND.LEMMING_DB, freqKHz, depthCm, distM, noiseDb = SOUND.NOISE_DB, thresholdDb = foxThresholdDb(freqKHz), density }) {
  const level = surfaceLevelDb(sourceDb, depthCm, freqKHz, density) - 20 * Math.log10(Math.max(distM, 1));
  const floor = 10 * Math.log10(Math.pow(10, thresholdDb / 10) + Math.pow(10, noiseDb / 10));
  return level > floor;
}

// ---------- attacks ----------

/** 'plunge' when snow is shallow and soft, else 'dig' (illustrative thresholds; direction §17.3). */
export const attackMode = (depthCm, hardness) => (depthCm <= ATTACK.PLUNGE_MAX_CM && hardness <= ATTACK.PLUNGE_MAX_HARD ? 'plunge' : 'dig');

/** Plunge success probability before any direction effect; falls with depth and hardness. */
export function plungeP(depthCm, hardness) {
  const d = clamp(1 - depthCm / ATTACK.PLUNGE_DEPTH_REF_CM, 0, 1);
  return ATTACK.PLUNGE_P0 * d * (1 - ATTACK.PLUNGE_HARD_EFFECT * clamp(hardness, 0, 1));
}

/** Dig success probability; only weakly dependent on depth. */
export function digP(depthCm) {
  return ATTACK.DIG_P0 - ATTACK.DIG_DEPTH_SLOPE * clamp(depthCm / ATTACK.DIG_DEPTH_REF_CM, 0, 1);
}

/** Direction multiplier for a plunge at compass bearing headingRad (radians clockwise from north), a hypothesis (Červený 2011, §17.9): two good arcs, north and south. */
export function directionMult(headingRad) {
  let d = Math.abs(headingRad - ATTACK.DIR_CENTER_RAD) % (2 * Math.PI);
  if (d > Math.PI) d = 2 * Math.PI - d;
  if (d <= ATTACK.DIR_HALF_ARC_RAD) return ATTACK.DIR_IN_MULT;
  let e = Math.abs(headingRad - ATTACK.DIR2_CENTER_RAD) % (2 * Math.PI);
  if (e > Math.PI) e = 2 * Math.PI - e;
  return e <= ATTACK.DIR2_HALF_ARC_RAD ? ATTACK.DIR2_IN_MULT : ATTACK.DIR_OUT_MULT;
}

/**
 * An arctic fox attack on prey it has located. rng() in [0, 1). The directional toggle (default off) applies to plunges only.
 * Draw order: success, then duration jitter.
 */
export function foxAttack({ depthCm, hardness, rng, directional = false, headingRad }) {
  const mode = attackMode(depthCm, hardness);
  let p, base;
  if (mode === 'plunge') {
    p = plungeP(depthCm, hardness);
    if (directional && Number.isFinite(headingRad)) p *= directionMult(headingRad);
    base = ATTACK.PLUNGE_S;
  } else {
    p = digP(depthCm);
    base = ATTACK.DIG_BASE_S + ATTACK.DIG_PER_CM_S * depthCm;
  }
  const success = rng() < clamp(p, 0, 0.95);
  const durationS = base * (1 + ATTACK.JITTER * (2 * rng() - 1));
  return { mode, success, durationS };
}

/** An ermine attack inside the snow: success does not depend on depth (§17.3). */
export function ermineAttack({ rng }) {
  const success = rng() < ATTACK.ERMINE_P;
  const durationS = ATTACK.ERMINE_S * (1 + ATTACK.JITTER * (2 * rng() - 1));
  return { success, durationS };
}
