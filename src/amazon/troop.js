// Amazon biome: the mixed emperor + saddleback tamarin troop (docs/AMAZON-PLAN.md section 12, mechanic 2). Pure ES module, no DOM, no sim imports.
// Evidence is for the sister pair S. mystax + S. fuscicollis (Rio Blanco, Urucu), abstract-level; emperor-specific values are illustrative.
import { ID, PERCH_ALT, MIXED_TROOP, ThreatClass } from './ids.js';
import { mulberry32 } from '../contracts.js';

export const TROOP = Object.freeze({
  MIXED_SIGHTINGS: [0.72, 0.82], // Heymann 1990 (Am J Primatol; abstract): 72% of S. mystax and 82% of S. fuscicollis sightings were in mixed troops
  TIME_TOGETHER: 0.82, // Heymann 1990 (abstract): the study group spent 82% of its time in association
  RAPTOR_ATTACK_PER_DAY: 1 / 8.8, // Peres 1993 (Folia Primatol 61:61-76; abstract): one raptor attack per 8.8 days of activity. For the "perceived only" reading, never a rate in a 15-min run
  RAPTOR_SUCCESS: 0, // Peres 1993 (abstract): none of the attacks succeeded
  COHESION_M: 20, // illustrative: members may drift this far from the troop centre before pulling back
  PULL_MAX_AT: 2, // illustrative: pull reaches full strength at this multiple of COHESION_M
  SPECIALISATION_EXP: 1.5, // illustrative: effective watch = share^1.5, so a specialist's attention counts for more than divided attention
  K: 1, // illustrative: detection rate per unit of effective watch
  RANGE_M: 60, // illustrative: distance scale over which detection falls off
  PEER_TRUST: 0.9, // illustrative: cap on trust in a partner's alarm for the partner's own class
});

/**
 * Share of watching per threat class. The emperor watches the air, the saddleback the ground and scansorial threats (Peres 1993, via the moustached
 * tamarin = aerial and arboreal, saddleback = ground-level; abstract). Magnitudes illustrative.
 */
export const WATCH = Object.freeze({
  [ID.EMPEROR]: { aerial: 0.8, ground: 0.2 },
  [ID.TAMARIN]: { aerial: 0.2, ground: 0.8 },
});
const SOLO = { aerial: 0.5, ground: 0.5 }; // a lone species has to watch both: no split (illustrative)
const kind = (cls) => (cls === ThreatClass.AERIAL ? 'aerial' : 'ground'); // terrestrial and snake threats are ground/scansorial

/** Watch share (0-1) of a species for a threat class. partnered=false gives a lone animal's undivided 0.5. */
export function watchShare(speciesId, threatCls, { partnered = true } = {}) {
  const k = kind(threatCls);
  return !partnered || !WATCH[speciesId] ? SOLO[k] : WATCH[speciesId][k];
}

const isMixed = (composition) => MIXED_TROOP.every((s) => composition.includes(s));

/**
 * Probability that a troop (array of species ids, repeats allowed) detects a threat of a class at dist metres.
 * Each member's effective watch is share^SPECIALISATION_EXP (specialists count for more); P = 1 - exp(-K * sum(effective) * exp(-dist/RANGE)).
 */
export function detectionProb(composition, threatCls, dist) {
  const mixed = isMixed(composition);
  let eff = 0;
  for (const s of composition) eff += Math.pow(watchShare(s, threatCls, { partnered: mixed }), TROOP.SPECIALISATION_EXP);
  return 1 - Math.exp(-TROOP.K * eff * Math.exp(-Math.max(0, dist) / TROOP.RANGE_M));
}

/** Trust (0-1) a receiver puts in a partner's alarm of a class: high when the partner is the watcher for it (illustrative). */
export function partnerTrust(receiverId, callerId, threatCls) {
  if (receiverId === callerId || !WATCH[callerId]) return watchShare(callerId, threatCls, { partnered: false });
  return Math.min(TROOP.PEER_TRUST, 0.5 + watchShare(callerId, threatCls));
}

/**
 * A troop. members: [{id, speciesId}]. Height split: the emperor takes the upper half of its PERCH_ALT range and the saddleback the lower half
 * (Peres 1993 vertical split, via moustached tamarin; PERCH_ALT illustrative). Deterministic for a seed.
 */
export function createTroop({ members, seed = 1 } = {}) {
  const rng = mulberry32(seed);
  const list = (members || []).map((m) => ({ ...m }));
  const heights = new Map();
  for (const m of list) {
    const [lo, hi] = PERCH_ALT[m.speciesId] || [4, 15];
    const u = rng();
    const f = m.speciesId === ID.EMPEROR ? 0.5 + 0.5 * u : m.speciesId === ID.TAMARIN ? 0.5 * u : u;
    heights.set(m.id, lo + (hi - lo) * f);
  }
  const composition = () => list.map((m) => m.speciesId);
  return {
    members: list,
    composition,
    mixed: () => isMixed(composition()),
    heightFor: (id) => heights.get(id),
    /** Pull toward the troop centre: unit direction and 0-1 strength, zero inside COHESION_M. positions: Map id -> {x,y}, or array of {id,x,y}. */
    cohesionPull(id, positions) {
      const pts = positions instanceof Map ? [...positions].map(([k, p]) => ({ id: k, x: p.x, y: p.y })) : positions;
      const me = pts.find((p) => p.id === id);
      if (!me) return { dx: 0, dy: 0, strength: 0 };
      const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length, cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      const d = Math.hypot(cx - me.x, cy - me.y);
      if (d <= TROOP.COHESION_M) return { dx: 0, dy: 0, strength: 0 };
      const strength = Math.min(1, (d - TROOP.COHESION_M) / (TROOP.COHESION_M * (TROOP.PULL_MAX_AT - 1)));
      return { dx: (cx - me.x) / d, dy: (cy - me.y) / d, strength };
    },
    watchShare: (speciesId, cls) => watchShare(speciesId, cls, { partnered: isMixed(composition()) }),
    detectionProb: (cls, dist) => detectionProb(composition(), cls, dist),
  };
}
