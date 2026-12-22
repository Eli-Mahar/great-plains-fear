// Arctic nests and eggs (ARCTIC-PLAN §12 mechanics 1-3): pure, unwired, no DOM, no sim imports. Deterministic for a seed (mulberry32).
// Sources are in docs/research-drafts/arctic-depth.md and docs/research-drafts/texts/ (Bêty 2002, Giroux 2016); the text file has no page numbers,
// so each constant names the passage. Anything not cited is tagged illustrative.
import { mulberry32 } from '../contracts.js';
import { ID, LemmingPhase, NESTERS, EGG_PREDATORS, BEACONS } from './ids.js';

export { mulberry32, LemmingPhase };

/** Goose-nest attack success by the parent's distance from the nest. */
export const ATTACK = Object.freeze({
  FOX_SITTING: 0.08, // Bêty 2002, J Anim Ecol 71: fox attacks on goose nests, 8% success while the female incubated (n = 118)
  FOX_AWAY: 0.91, // Bêty 2002: 91% success when the parents were more than 1 m from the nest (n = 23)
  SITTING_M: 1, // Bêty 2002: the 1 m split between "incubating" and "away" for the fox
  AVIAN_SITTING: 0, // Bêty 2002: avian predators never attacked when females were sitting on the nest
  AVIAN_NEAR: 0.02, // Bêty 2002: avian predators, 2% success with the goose at 1-10 m (n = 83, pooled over species)
  AVIAN_FAR: 0.21, // Bêty 2002: avian predators, 21% success with the goose beyond 10 m (n = 63)
  AVIAN_NEAR_M: 10, // Bêty 2002: the 10 m split for avian predators
});

/** Beacon effect (Giroux 2016, PeerJ 4:e2193, Igloolik artificial nests, a year with essentially no lemmings). */
export const BEACON = Object.freeze({
  RADIUS_M: 250, // Giroux 2016: active plover nests counted within a 250 m radius of the artificial nest
  HR_ONE: 2.4, // Giroux 2016 Results: hazard ratio 2.4 (P = 0.0003) with one active plover nest within 250 m (the prose says "1.4-fold", the HR column 2.4)
  HR_TWO: 3.4, // Giroux 2016: hazard ratio 3.4 (P = 0.001) with two active plover nests within 250 m
  HR_PER_100M: 0.81, // Giroux 2016: hazard ratio 0.81 per extra 100 m from an active plover nest (about 20% lower per 100 m, P = 0.0003)
  // The paper reports no value for three or more active nests: the model holds the two-nest ratio (illustrative).
});

/**
 * Lemming phase (user control). Bêty 2002 gives the direction: predators turn onto goose eggs when lemmings are scarce (80% of fox visits aimed at
 * goose nests, jaeger activity in the colony varied 4.8-fold and fox 3.5-fold, both peaking after the lemming peak); gulls and ravens took under 13% of
 * eggs with a low, roughly constant effect across the cycle. The weights are the share of a hunter's visits that go to nests: illustrative magnitudes.
 */
export const PHASE = Object.freeze({
  [LemmingPhase.PEAK]: Object.freeze({
    eggVisit: Object.freeze({ [ID.FOX]: 0.25, [ID.PJAEGER]: 0.2, [ID.JAEGER]: 0.15, [ID.GULL]: 0.1, [ID.RAVEN]: 0.1 }), // illustrative; gull and raven near-constant (Bêty 2002)
    attendance: 0.76, // Bêty 2002: 76% (n = 42) of fox attacks came while the female sat on the nest, at HIGH lemming abundance (the paper's proxy for attendance)
  }),
  [LemmingPhase.CRASH]: Object.freeze({
    eggVisit: Object.freeze({ [ID.FOX]: 0.8, [ID.PJAEGER]: 0.7, [ID.JAEGER]: 0.5, [ID.GULL]: 0.1, [ID.RAVEN]: 0.1 }), // fox 0.8 = Bêty 2002 "80% of fox visits aimed at goose nests"; the rest illustrative
    attendance: 0.91, // Bêty 2002: 91% (n = 47) of fox attacks came while the female sat, at LOW lemming abundance (same proxy)
  }),
});

export const NEST = Object.freeze({
  CLUTCH: Object.freeze({ [ID.GOOSE]: 4, [ID.PLOVER]: 4, [ID.SANDPIPER]: 4, [ID.LONGSPUR]: 5, [ID.PTARMIGAN]: 7 }), // illustrative clutch sizes (Bylot longspur mean 5.4 is a field-station page summary)
  EGGS_PER_SUCCESS: 1, // illustrative: one egg is lost per successful attack
  DISPLAY_LEAD_M: 40, // illustrative: how far the distraction display leads a predator from the nest
  DISPLAY_TRIGGER_M: 60, // illustrative: a predator this close to the nest sets off the display (Giroux 2016 cites 200-300 m as where plovers begin to respond; kept small here)
});

const isAvianEggPredator = (sid) => sid === ID.PJAEGER || sid === ID.JAEGER || sid === ID.GULL || sid === ID.RAVEN;

/**
 * Probability that one attack on a nest takes an egg (Bêty 2002). parentDistM is the owner's distance from the nest (Infinity when the parent is
 * gone). Fox (canid): 0.08 at 1 m or closer, 0.91 beyond. Avian egg predators (gull, jaegers, raven): 0 when sitting (<= 1 m), 0.02 at 1-10 m, 0.21 beyond.
 * Species that do not take eggs return 0. Non-decreasing in distance.
 */
export function attackSuccess(predatorSpeciesId, parentDistM) {
  const d = parentDistM == null || Number.isNaN(parentDistM) ? Infinity : parentDistM;
  if (predatorSpeciesId === ID.FOX) return d <= ATTACK.SITTING_M ? ATTACK.FOX_SITTING : ATTACK.FOX_AWAY;
  if (isAvianEggPredator(predatorSpeciesId)) {
    if (d <= ATTACK.SITTING_M) return ATTACK.AVIAN_SITTING;
    return d <= ATTACK.AVIAN_NEAR_M ? ATTACK.AVIAN_NEAR : ATTACK.AVIAN_FAR;
  }
  return 0;
}

/**
 * Beacon hazard ratio for a nest: how much more often predators hit it because of nearby ACTIVE conspicuous nests (plover).
 * Step 1: count active beacon nests within RADIUS_M (excluding the nest itself): 0 -> 1, 1 -> HR_ONE, 2 or more -> HR_TWO (Giroux 2016).
 * Step 2: the nearest of them sets a distance decay, HR_PER_100M^(d/100) on that ratio (Giroux 2016, 0.81 per 100 m), never below 1.
 * Combining the two factors multiplicatively is this model's design: the paper fitted both terms in one Cox model, so they multiply on the hazard.
 */
export function beaconHazard(nest, activeBeaconNests) {
  if (!nest || !activeBeaconNests) return 1;
  let count = 0, nearest = Infinity;
  for (const b of activeBeaconNests) {
    if (b === nest || b.id === nest.id) continue;
    const d = Math.hypot(b.x - nest.x, b.y - nest.y);
    if (d > BEACON.RADIUS_M) continue;
    count++;
    if (d < nearest) nearest = d;
  }
  if (!count) return 1;
  const base = count >= 2 ? BEACON.HR_TWO : BEACON.HR_ONE;
  return Math.max(1, base * Math.pow(BEACON.HR_PER_100M, nearest / 100));
}

/**
 * How a hazard ratio acts on a chance: proportional hazards, p' = 1 - (1 - p)^HR. A hazard ratio is a ratio of rates, so it scales the
 * cumulative hazard -ln(1 - p). It leaves 0 and 1 fixed, is monotone in HR, and never exceeds 1.
 */
export function applyHazard(p, hr) {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  return 1 - Math.pow(1 - p, hr);
}

/** Share of a hunter's visits that go to nests in a lemming phase (PHASE). Unknown phase or species -> 0. */
export function eggVisitWeight(predatorSpeciesId, phase) {
  const row = PHASE[phase];
  return row && row.eggVisit[predatorSpeciesId] != null ? row.eggVisit[predatorSpeciesId] : 0;
}

/** Share of time a goose parent sits on the nest in a lemming phase (Bêty 2002 proxy, see PHASE). */
export function nestAttendance(phase) {
  const row = PHASE[phase];
  return row ? row.attendance : PHASE[LemmingPhase.PEAK].attendance;
}

/**
 * A plover's distraction display: it leaves the nest and leads the predator away, a point DISPLAY_LEAD_M from the nest on the side away from the predator.
 * plover { x, y, nestX?, nestY? }, predator { x, y }. Direction only, distances illustrative. Returns { active, x, y, dx, dy, leadM }.
 */
export function distractionDisplay(plover, predator) {
  const nx = plover.nestX ?? plover.x, ny = plover.nestY ?? plover.y;
  const vx = nx - predator.x, vy = ny - predator.y;
  const d = Math.hypot(vx, vy);
  const active = d <= NEST.DISPLAY_TRIGGER_M;
  const ux = d > 1e-9 ? vx / d : 1, uy = d > 1e-9 ? vy / d : 0; // away from the predator, through the nest
  return { active, x: nx + ux * NEST.DISPLAY_LEAD_M, y: ny + uy * NEST.DISPLAY_LEAD_M, dx: ux, dy: uy, leadM: NEST.DISPLAY_LEAD_M };
}

/**
 * createNests({ nests: [{ id, speciesId, x, y, ownerId }], seed }).
 * Nest state: eggs (count), taken (eggs gone), parentDistM, attended (parent within ATTACK.SITTING_M). Eggs reset at run start (reset()).
 */
export function createNests({ nests = [], seed = 1 } = {}) {
  const rngInternal = mulberry32(seed);
  const byId = new Map();
  const lost = {}; // eggs lost by predator species id
  const attacks = {}; // attacks by predator species id
  const successes = {};
  const bump = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };

  const add = (n) => {
    const clutch = NEST.CLUTCH[n.speciesId] ?? 4;
    byId.set(n.id, { id: n.id, speciesId: n.speciesId, x: n.x, y: n.y, ownerId: n.ownerId ?? null, clutch, eggs: clutch, taken: false, parentDistM: 0, attended: true });
  };
  nests.forEach(add);

  const get = (id) => byId.get(id);
  const isActive = (n) => !n.taken && n.eggs > 0;

  function update(nestId, parentX, parentY) {
    const n = byId.get(nestId);
    if (!n) return null;
    n.parentDistM = parentX == null || parentY == null ? Infinity : Math.hypot(parentX - n.x, parentY - n.y);
    n.attended = n.parentDistM <= ATTACK.SITTING_M;
    n.ownerAbsent = parentX == null || parentY == null; // a plover not yet back from migration (or gone) is no beacon (1.14.0 review)
    return n;
  }

  /** animals: array with { id, x, y, dead?, away? }; each nest's owner sets the parent distance (a dead, absent or missing owner is Infinity). */
  function step({ animals = [], now = 0 } = {}) {
    const idx = new Map();
    for (const a of animals) idx.set(a.id, a);
    for (const n of byId.values()) {
      const o = idx.get(n.ownerId);
      if (!o || o.dead || o.away) update(n.id, null, null);
      else update(n.id, o.x, o.y);
      n.lastStep = now;
    }
  }

  const activeBeacons = () => [...byId.values()].filter((n) => BEACONS.includes(n.speciesId) && isActive(n) && !n.ownerAbsent);

  /** Hazard ratio of this nest from the active beacons near it (beaconHazard). */
  const hazardOf = (nestId) => { const n = byId.get(nestId); return n ? beaconHazard(n, activeBeacons()) : 1; };

  /**
   * How attractive a nest is to one predator right now: the phase's egg-visit weight times the beacon hazard ratio. The hazard acts on the
   * predator's ATTRACTION (which nest it walks to), not on per-attack success, because Giroux 2016 measured predation hazard per nest while the
   * 8/91/2/21% numbers are per attack. Keeping them apart avoids counting the beacon twice. Design choice, not a cited result.
   */
  function targetWeight(nestId, predatorSpeciesId, phase) {
    const n = byId.get(nestId);
    if (!n || !isActive(n)) return 0;
    return eggVisitWeight(predatorSpeciesId, phase) * hazardOf(nestId);
  }

  /** One attack on a nest. Returns { success, p, parentDistM, eggsLeft, taken }. Success removes EGGS_PER_SUCCESS; the loss is counted by predator. */
  function attempt(nestId, predatorSpeciesId, rng = rngInternal) {
    const n = byId.get(nestId);
    if (!n || !isActive(n)) return { success: false, p: 0, parentDistM: n ? n.parentDistM : Infinity, eggsLeft: 0, taken: true, reason: 'empty' };
    const p = attackSuccess(predatorSpeciesId, n.parentDistM);
    bump(attacks, predatorSpeciesId);
    const success = p > 0 && rng() < p;
    if (success) {
      const k = Math.min(NEST.EGGS_PER_SUCCESS, n.eggs);
      n.eggs -= k;
      if (n.eggs <= 0) n.taken = true;
      bump(lost, predatorSpeciesId, k);
      bump(successes, predatorSpeciesId);
    }
    return { success, p, parentDistM: n.parentDistM, eggsLeft: n.eggs, taken: n.taken };
  }

  const eggsLostTotal = () => Object.values(lost).reduce((s, v) => s + v, 0);

  function reset() {
    for (const n of byId.values()) { n.eggs = n.clutch; n.taken = false; n.parentDistM = 0; n.attended = true; }
    for (const o of [lost, attacks, successes]) for (const k of Object.keys(o)) delete o[k];
  }

  return {
    nests: () => [...byId.values()], get, add, update, step, attempt, reset,
    isActive: (id) => { const n = byId.get(id); return !!n && isActive(n); },
    activeBeacons, hazardOf, targetWeight,
    eggsLost: () => ({ ...lost }), eggsLostTotal, attacks: () => ({ ...attacks }), successes: () => ({ ...successes }),
    isEggPredator: (sid) => EGG_PREDATORS.includes(sid), isNester: (sid) => NESTERS.includes(sid),
  };
}
