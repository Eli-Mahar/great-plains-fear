// Great Plains Fear Model: ecological interactions (Upgrade 2). Pure JS, no DOM, node-testable.
// Constants and pure helpers for hunting, the predator hierarchy (intraguild predation and suppression),
// group vigilance (many eyes, dilution), refuge effectiveness by predator guild, the badger-coyote hunting
// association and the fear-hunger trade-off. sim.js owns the state machine that uses them.
// Every constant is cited to a RESEARCH.md section or tagged `illustrative`. RESEARCH §11 sources the
// *direction* of each effect; no value here is measured. A toy model, not a prediction: caught prey
// reappears at its spawn point after a while, so nothing here is a population or cascade claim (RESEARCH §7).
import * as SAV from './savanna/tables.js';
import * as REEF from './reef/tables.js';
import * as AMZ from './amazon/tables.js';
import * as ARC from './arctic/tables.js';
import * as RIV from './river/tables.js';
import * as DES from './desert/tables.js';
import * as MG from './mangrove/tables.js';
import * as TE from './topend/tables.js';
import { BIOME } from './biome.js';

export const ECO = Object.freeze({
  // Hunting cycle
  HUNT_FIRST_S: [40, 160], // illustrative: window for each predator's first hunt after a reset
  HUNT_GAP_S: [90, 240], // illustrative: gap between hunts (after a meal or a give-up)
  HUNT_MAX_F: 0.3, // illustrative value; direction RESEARCH §11 (fear suppresses hunting by mesopredators)
  SEARCH_R_M: { ground: 150, air: 260, perch: 70 }, // illustrative: how far a hunter looks for prey
  ATTACK_R_M: { ground: 15, air: 45, perch: 70 }, // illustrative: stalk turns into a chase inside this
  CHASE_MAX_S: 14, // illustrative: a chase longer than this is abandoned
  SEARCH_MAX_S: 60, // illustrative: a hunt with no chase after this long is abandoned
  CAPTURE_R_M: 1.2, // illustrative: contact distance for a capture attempt
  CAPTURE_MAX_P: 0.9, // illustrative: no attempt is certain
  // Per-attack success by hunter guild, separate from the danger value D (1.9.0; before, D was the capture chance, so an eagle in the
  // open caught 85% of the prey it reached). D still sets who is hunted and how scary a predator is; a prey whose D is below D_PREF
  // is caught proportionally less often. Raptors and falcons: about 10% of attacks succeed (Cresswell 1996, Ibis; RESEARCH §11);
  // every other value is illustrative.
  ATTACK_SUCCESS: { raptor: 0.1, falcon: 0.1, shrike: 0.3, canid: 0.3, digger: 0.3, burrower: 0.4, small: 0.3,
    shark: 0.2, nurse: 0.4, ray: 0.4, lurker: 0.3, pelagic: 0.2, eel: 0.4, stalker: 0.3, cetacean: 0.3,
    ...RIV.ATTACK_SUCCESS, ...DES.ATTACK_SUCCESS, ...MG.ATTACK_SUCCESS, ...TE.ATTACK_SUCCESS }, // river and desert guilds (src/river/tables.js, src/desert/tables.js; new names only)
  ATTACK_SUCCESS_DEFAULT: 0.3, // illustrative
  D_PREF: 0.5, // illustrative: prey with D at or above this are caught at the guild's full success rate
  FEED_S: 45, // illustrative: time a predator stays on a kill
  RESPAWN_S: 120, // illustrative: a caught animal reappears at its spawn point (no population claim)
  // Prey detection of hunters (many eyes)
  DETECT_R_M: { ground: 60, air: 150 }, // illustrative; same scale as the scripted-predator detection in sim.js
  DETECT_RATE: { stalk: 0.35, chase: 3 }, // illustrative: per-second detection hazard inside range
  MANY_EYES_K: 0.35, // illustrative value; direction RESEARCH §11 (Pulliam 1973; Hoogland 1979): range x (1 + k ln n)
  // Group vigilance
  GROUP_R_M: 25, // illustrative: conspecifics within this count as one group
  GROUP_REFRESH_S: 0.5, // illustrative: group sizes are recomputed this often
  VIGILANCE_BASE: 0.3, // illustrative value; direction RESEARCH §11 (Hoogland 1979): solitary animals spend this share scanning
  VIGILANCE_FLOOR: 0.15, // illustrative (1.9.0): scanning levels off in groups instead of falling to zero (the group-size effect is weak
  // and often absent: pronghorn feed less only when solitary, Lipetz & Bekoff 1982; Beauchamp 2021 meta-analysis; RESEARCH §11)
  // Kleptoparasitism at kills
  KLEPTO_R_M: 120, // illustrative: a scavenger notices a kill within this
  // Badger-coyote association (RESEARCH §11, Minta et al. 1992: the association is sourced; every value is illustrative)
  ASSOC_JOIN_R_M: 150, // illustrative: a coyote notices a hunting badger within this
  ASSOC_KEEP_R_M: 12, // illustrative: the coyote shadows the badger at about this distance
  ASSOC_BONUS: 1.3, // illustrative: capture probability multiplier for either partner while associated
  // Fear versus hunger (asset protection; RESEARCH §11, Lima & Dill 1990, Clark 1994: direction only)
  HUNGER_UP_S: 180, // illustrative: seconds of hiding or fleeing to go from sated (0) to starving (1)
  HUNGER_DOWN_S: 60, // illustrative: seconds of full-rate foraging to go from 1 back to 0
  HUNGER_RISK: 0.4, // illustrative: a starving animal leaves cover at F < HIDE_RELEASE_F + 0.4
  HUNGER_BOLD: 0.5, // illustrative: a starving animal's fear slows its foraging only half as much
  // Reef: short underwater sight lines and short hunting ranges (src/reef/tables.js ECO); the plains and savanna keep the values above.
  ...(BIOME === 'reef' ? { DETECT_R_M: REEF.ECO.DETECT_R_M, SEARCH_R_M: REEF.ECO.SEARCH_R_M, ATTACK_R_M: REEF.ECO.ATTACK_R_M, ASSOC_JOIN_R_M: REEF.ECO.ASSOC_JOIN_R_M } : {}),
  // Amazon: short forest sight lines and hunting ranges (src/amazon/tables.js ECO).
  ...(BIOME === 'amazon' ? { DETECT_R_M: AMZ.ECO.DETECT_R_M, SEARCH_R_M: AMZ.ECO.SEARCH_R_M, ATTACK_R_M: AMZ.ECO.ATTACK_R_M, ASSOC_JOIN_R_M: AMZ.ECO.ASSOC_JOIN_R_M } : {}),
  // Arctic: the plains ranges stand (src/arctic/tables.js ECO lists them so they can change without touching this file).
  ...(BIOME === 'arctic' ? { DETECT_R_M: ARC.ECO.DETECT_R_M, SEARCH_R_M: ARC.ECO.SEARCH_R_M, ATTACK_R_M: ARC.ECO.ATTACK_R_M, ASSOC_JOIN_R_M: ARC.ECO.ASSOC_JOIN_R_M } : {}),
  // River: short sight lines in turbid water for fish and waders, long ones from above for raptors (src/river/tables.js ECO).
  ...(BIOME === 'river' ? { DETECT_R_M: RIV.ECO.DETECT_R_M, SEARCH_R_M: RIV.ECO.SEARCH_R_M, ATTACK_R_M: RIV.ECO.ATTACK_R_M, ASSOC_JOIN_R_M: RIV.ECO.ASSOC_JOIN_R_M } : {}),
  // Desert: shrubs break ground sight lines; owls scan from perches (src/desert/tables.js ECO).
  ...(BIOME === 'desert' ? { DETECT_R_M: DES.ECO.DETECT_R_M, SEARCH_R_M: DES.ECO.SEARCH_R_M, ATTACK_R_M: DES.ECO.ATTACK_R_M, ASSOC_JOIN_R_M: DES.ECO.ASSOC_JOIN_R_M } : {}),
  // Mangrove: open flats give long bird sight lines, roots and murky water shorten the fishes' (src/mangrove/tables.js ECO).
  ...(BIOME === 'mangrove' ? { DETECT_R_M: MG.ECO.DETECT_R_M, SEARCH_R_M: MG.ECO.SEARCH_R_M, ATTACK_R_M: MG.ECO.ATTACK_R_M, ASSOC_JOIN_R_M: MG.ECO.ASSOC_JOIN_R_M } : {}),
  // Top End: the plains ranges, in the biome's own table when it lists them (src/topend/tables.js ECO).
  ...(BIOME === 'topend' && TE.ECO ? { DETECT_R_M: TE.ECO.DETECT_R_M, SEARCH_R_M: TE.ECO.SEARCH_R_M, ATTACK_R_M: TE.ECO.ATTACK_R_M, ASSOC_JOIN_R_M: TE.ECO.ASSOC_JOIN_R_M } : {}),
  // Savanna: a jackal following a honey badger is described mainly as kleptoparasitism, not a partnership that raises either's success
  // (Panaino 2022; RESEARCH §13), so the association gives no capture bonus there (1.9.0).
  ...(BIOME === 'savanna' ? { ASSOC_BONUS: 1 } : {}),
});

/**
 * Hunting guild of each predator. It sets which refuges protect prey from it (REFUGE_SAFETY).
 * raptor: soaring or perched hawks and eagles; falcon: fast aerial pursuit; canid: coursing on the ground;
 * digger: excavates burrows; burrower: enters burrows; shrike: perch-and-pounce on small prey. Illustrative grouping.
 */
export const GUILD = Object.freeze({
  'golden-eagle': 'raptor', 'ferruginous-hawk': 'raptor', 'red-tailed-hawk': 'raptor', 'northern-harrier': 'raptor',
  'prairie-falcon': 'falcon',
  coyote: 'canid', 'swift-fox': 'canid',
  'american-badger': 'digger',
  'black-footed-ferret': 'burrower', 'prairie-rattlesnake': 'burrower',
  'loggerhead-shrike': 'shrike',
  ...SAV.GUILD, // savanna entries (src/savanna/tables.js); ids never overlap
  ...REEF.GUILD, // reef entries (src/reef/tables.js)
  ...AMZ.GUILD, // amazon entries (src/amazon/tables.js)
  ...ARC.GUILD, // arctic entries (src/arctic/tables.js; existing guild names only)
  ...DES.GUILD, // desert entries (src/desert/tables.js; new guild names pitviper, colubrid, felid)
  ...MG.GUILD, // mangrove entries (src/mangrove/tables.js; new guild names tidal-*)
  ...TE.GUILD, // top end entries (src/topend/tables.js)
  ...RIV.GUILD, // river entries (src/river/tables.js; new guild names ambusher, chaser, wader, diver and the plains raptor)
});

/** Predators that also take over other predators' kills (illustrative list; eagles and coyotes scavenge widely). */
export const SCAVENGERS = Object.freeze(['golden-eagle', 'coyote', 'ferruginous-hawk', 'red-tailed-hawk', 'american-badger', ...SAV.SCAVENGERS, ...REEF.SCAVENGERS, ...AMZ.SCAVENGERS, ...ARC.SCAVENGERS, ...RIV.SCAVENGERS, ...DES.SCAVENGERS, ...MG.SCAVENGERS, ...TE.SCAVENGERS]);

/**
 * Probability that prey in a refuge is safe from a predator of a guild, per refuge kind. All values illustrative,
 * hand-set from natural history: a burrow stops birds and coyotes but not a badger that digs or a ferret or
 * rattlesnake that goes in; flight stops ground hunters but not a falcon.
 */
export const REFUGE_SAFETY = Object.freeze({
  burrow: { raptor: 1, falcon: 1, canid: 0.95, digger: 0.5, burrower: 0.2, shrike: 1, ...REEF.REFUGE_SAFETY.burrow, ...AMZ.REFUGE_SAFETY.burrow, ...ARC.REFUGE_SAFETY.burrow, ...RIV.REFUGE_SAFETY.burrow, ...DES.REFUGE_SAFETY.burrow, ...MG.REFUGE_SAFETY.burrow, ...TE.REFUGE_SAFETY?.burrow },
  tree: { raptor: 0.7, falcon: 0.8, canid: 1, digger: 1, burrower: 0.9, shrike: 0.6, ...REEF.REFUGE_SAFETY.tree, ...AMZ.REFUGE_SAFETY.tree, ...ARC.REFUGE_SAFETY.tree, ...RIV.REFUGE_SAFETY.tree, ...DES.REFUGE_SAFETY.tree, ...MG.REFUGE_SAFETY.tree, ...TE.REFUGE_SAFETY?.tree },
  shrub: { raptor: 0.7, falcon: 0.8, canid: 0.9, digger: 1, burrower: 0.9, shrike: 0.6, ...REEF.REFUGE_SAFETY.shrub, ...AMZ.REFUGE_SAFETY.shrub, ...ARC.REFUGE_SAFETY.shrub, ...RIV.REFUGE_SAFETY.shrub, ...DES.REFUGE_SAFETY.shrub, ...MG.REFUGE_SAFETY.shrub, ...TE.REFUGE_SAFETY?.shrub },
  flight: { raptor: 0.8, falcon: 0.4, canid: 1, digger: 1, burrower: 1, shrike: 0.7, ...REEF.REFUGE_SAFETY.flight, ...AMZ.REFUGE_SAFETY.flight, ...ARC.REFUGE_SAFETY.flight, ...RIV.REFUGE_SAFETY.flight, ...DES.REFUGE_SAFETY.flight, ...MG.REFUGE_SAFETY.flight, ...TE.REFUGE_SAFETY?.flight },
  herd: { raptor: 0.9, falcon: 1, canid: 0.8, digger: 1, burrower: 1, shrike: 1, ...REEF.REFUGE_SAFETY.herd, ...AMZ.REFUGE_SAFETY.herd, ...ARC.REFUGE_SAFETY.herd, ...RIV.REFUGE_SAFETY.herd, ...DES.REFUGE_SAFETY.herd, ...MG.REFUGE_SAFETY.herd, ...TE.REFUGE_SAFETY?.herd }, // reef guilds merged in (src/reef/tables.js); keys never overlap
});

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Safety of `refuge` against a predator guild; 0 for an unknown refuge (open ground). */
export function refugeSafety(refuge, guild) {
  const r = REFUGE_SAFETY[refuge];
  return r && r[guild] !== undefined ? r[guild] : 0;
}

/**
 * Safety against a hunting party (one guild, or two when a coyote and badger hunt together): the prey is only as safe
 * as its refuge is against the *least* stopped partner. That is the mechanism Minta et al. 1992 describe: prey that
 * goes to ground is dug out by the badger, prey that stays up is run down by the coyote.
 */
export function partySafety(refuge, guilds) {
  let s = 1;
  for (const g of guilds) s = Math.min(s, refugeSafety(refuge, g));
  return guilds.length ? s : 0;
}

/**
 * Probability that one capture attempt succeeds. `d` = D[predator][prey] (ordinal danger, used as a proxy for how
 * well the predator handles this prey), `safety` = refuge safety (0 in the open), `bonus` = association multiplier.
 */
export function captureProbability(d, safety = 0, bonus = 1, guild = null) {
  if (!(d > 0)) return 0;
  const base = (guild && ECO.ATTACK_SUCCESS[guild]) ?? ECO.ATTACK_SUCCESS_DEFAULT;
  return Math.min(ECO.CAPTURE_MAX_P, base * Math.min(1, clamp01(d) / ECO.D_PREF) * (1 - clamp01(safety)) * Math.max(0, bonus));
}

/** Detection range multiplier for a group of n: 1 + k ln n (many eyes). n < 1 counts as 1. */
export function manyEyes(n) {
  return 1 + ECO.MANY_EYES_K * Math.log(Math.max(1, n));
}

/** Share of time left for feeding after scanning, for a group of n: scanning falls from V0 alone toward VIGILANCE_FLOOR as 1/sqrt(n). */
export function vigilanceRate(n) {
  const f = ECO.VIGILANCE_FLOOR;
  return 1 - (f + (ECO.VIGILANCE_BASE - f) / Math.sqrt(Math.max(1, n)));
}

/**
 * Target weight for a hunter choosing among prey: D / n_group (dilution: a group draws about one attack's worth of
 * interest, shared among its members) / (1 + distance / 50 m) (illustrative distance discount).
 */
export function targetWeight(d, groupN, dist) {
  if (!(d > 0)) return 0;
  return d / Math.max(1, groupN) / (1 + Math.max(0, dist) / 50);
}

/**
 * Trophic roles from the danger matrix. An edge t -> l counts when D[t][l] >= minD. level = 1 for species that
 * endanger nobody, else 1 + the highest level among their prey (cycles ignored); it is a chain length through D, not a
 * diet-based trophic level. role: 'prey' (endangers nobody at any D), 'mesopredator' (a predator that some other
 * species endangers at >= minD) or 'apex predator'.
 * @returns {Record<string, {level:number, role:string, preyOf:string[]}>}
 */
export function trophicRoles(D, ids = Object.keys(D), minD = 0.2) {
  const prey = (t) => ids.filter((l) => l !== t && ((D[t] && D[t][l]) || 0) >= minD);
  const level = (s, seen) => {
    let best = 0;
    seen.add(s);
    for (const p of prey(s)) if (!seen.has(p)) best = Math.max(best, level(p, seen));
    seen.delete(s);
    return 1 + best;
  };
  const out = {};
  for (const s of ids) {
    const lv = prey(s).length ? level(s, new Set()) : 1;
    const preyOf = ids.filter((t) => t !== s && ((D[t] && D[t][s]) || 0) >= minD);
    const isPred = ids.some((l) => l !== s && ((D[s] && D[s][l]) || 0) > 0); // any danger row counts (the shrike's is weak)
    const hunted = preyOf.length > 0;
    out[s] = { level: lv, role: !isPred ? 'prey' : hunted ? 'mesopredator' : 'apex predator', preyOf };
  }
  return out;
}

/**
 * Group sizes: for each animal, 1 + the number of same-species animals within r (grid-bucketed).
 * `skip(a)` excludes animals (taken, airborne and so on) from counting and being counted; they get 1.
 * @returns {Map<string, number>}
 */
export function groupSizes(animals, r = ECO.GROUP_R_M, skip = () => false) {
  const cells = new Map();
  const key = (i, j) => i * 100003 + j;
  for (const a of animals) {
    if (skip(a)) continue;
    const k = key(Math.floor(a.x / r), Math.floor(a.y / r));
    let arr = cells.get(k);
    if (!arr) cells.set(k, (arr = []));
    arr.push(a);
  }
  const out = new Map();
  const r2 = r * r;
  for (const a of animals) {
    if (skip(a)) { out.set(a.id, 1); continue; }
    const ci = Math.floor(a.x / r), cj = Math.floor(a.y / r);
    let n = 1;
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        const arr = cells.get(key(ci + di, cj + dj));
        if (!arr) continue;
        for (const b of arr) {
          if (b === a || b.speciesId !== a.speciesId) continue;
          if ((b.x - a.x) ** 2 + (b.y - a.y) ** 2 <= r2) n++;
        }
      }
    }
    out.set(a.id, n);
  }
  return out;
}
