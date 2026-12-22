// Amazon biome flock rules: pure functions, no sim state. The lead wires them into sim.js. Directions follow RESEARCH §16.2 / §16.4.
import { ID } from './ids.js';

export const FOLLOW = Object.freeze({
  BASE_S: { [ID.LONGWING]: 6, [ID.WHITEFLANK]: 6, [ID.GREY_ANTWREN]: 6 }, // illustrative: seconds before moving toward the sentinel
  DEFAULT_S: 8, // illustrative
  REPOSITION_FACTOR: { [ID.LONGWING]: 0.5, [ID.WHITEFLANK]: 1, [ID.GREY_ANTWREN]: 1 }, // RESEARCH §16.2 (Williams & Lindell 2021): long-winged follows sooner after reposition (coef -0.470 vs perched, P=0.001); white-flanked no difference (P=0.449). Magnitude illustrative
  JITTER: 0.4, // illustrative: relative spread of the delay
});

/** Seconds a follower waits before moving toward the sentinel after `call` ('reposition' | 'perch' | other/none). rng() in [0,1). */
export function followDelayS(speciesId, call, rng = Math.random) {
  const base = FOLLOW.BASE_S[speciesId] ?? FOLLOW.DEFAULT_S;
  const f = call === 'reposition' ? (FOLLOW.REPOSITION_FACTOR[speciesId] ?? 1) : 1;
  return base * f * (1 + FOLLOW.JITTER * (2 * rng() - 1));
}

export const COVER = Object.freeze({ BASE_GAIN: 0.6, FEAR_GAIN: 0.4 }); // illustrative; direction RESEARCH §16.2 (Martinez 2018: flocks without a sentinel used denser low cover)

/** Understory cover density (0-1) a flock member seeks; rises with fear (0-1) from baseCover. Monotone in fear. */
export function coverTarget(fear, baseCover = 0.5) {
  const f = Math.min(1, Math.max(0, fear));
  const b = Math.min(1, Math.max(0, baseCover));
  return b + (1 - b) * COVER.FEAR_GAIN * f;
}

export const ATTEND = Object.freeze({ WITH: 0.9, WITHOUT: 0.4 }); // illustrative magnitudes
// Direction only (RESEARCH §16.2, Martinez 2018): home-range overlap before/after removal was 0.08 vs 0.69 in controls, so flocks lose cohesion without the sentinel.
const ATTEND_BY_SPECIES = { [ID.LONGWING]: [0.9, 0.35], [ID.WHITEFLANK]: [0.9, 0.5], [ID.GREY_ANTWREN]: [0.9, 0.45] }; // illustrative

/** Probability per census that a core member is with the flock. */
export function attendance(speciesId, sentinelPresent) {
  const [w, wo] = ATTEND_BY_SPECIES[speciesId] ?? [ATTEND.WITH, ATTEND.WITHOUT];
  return sentinelPresent ? w : wo;
}

export const MASS_THRESHOLD_KG = 0.1; // RESEARCH §16.4 (Camerlenghi 2026): small vs large at 100 g

/** 'small-canopy' | 'small-understory' | 'large-canopy' | 'large-understory'. layer: 'understory' | 'subcanopy' | 'canopy' (subcanopy counts as canopy). */
export function classOf(speciesId, massKg, layer) {
  const size = massKg < MASS_THRESHOLD_KG ? 'small' : 'large';
  const strat = layer === 'understory' ? 'understory' : 'canopy';
  return `${size}-${strat}`;
}

export const RELAY = Object.freeze({
  BY_SPECIES: { [ID.NUNBIRD]: 0.8 }, // RESEARCH §16.4 (Camerlenghi 2026): nunbirds made 56% of propagation events, relaying bird and primate alarms; magnitude illustrative
  SMALL_CANOPY: 0.12, // illustrative: other small canopy birds relay rarely
  OTHER: 0.02, // illustrative: understory birds and tamarins near 0 beyond their own alarm behaviour
});

/**
 * Probability a listener re-alarms after hearing an alarm from a caller of `callerClass` (nunbird relays every caller class, primate
 * included). listenerClass (optional, classOf) lets other small canopy birds relay at the low rate; otherwise unknown ids relay ~0.
 */
export function relayP(listenerId, callerClass, listenerClass) {
  void callerClass;
  if (RELAY.BY_SPECIES[listenerId] !== undefined) return RELAY.BY_SPECIES[listenerId];
  return listenerClass === 'small-canopy' ? RELAY.SMALL_CANOPY : RELAY.OTHER;
}

export const SILENCE_S = Object.freeze({ 'small-canopy': 20, 'small-understory': 0, 'large-canopy': 0, 'large-understory': 0 }); // RESEARCH §16.4 (Camerlenghi 2026): only small canopy species fell silent; duration illustrative

/** Seconds a listener of this class stops contact/song calls after hearing an alarm. */
export function silenceS(listenerClass) { return SILENCE_S[listenerClass] ?? 0; }
