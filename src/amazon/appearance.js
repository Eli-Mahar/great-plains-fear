// Amazon depth pass (AMAZON-PLAN §12): appearance, figure registration and state poses for the 13 species added in 1.13.0 (src/look.js merges them
// into its tables, as it does the Arctic's). The original seven Amazon species stay in look.js. Pure data plus one pure pose function, importable in
// Node. Rendering, not model: nothing here feeds the simulation. This module must not import look.js. Every proportion, colour and pose number is
// illustrative (hand-set so a state reads at a glance), not measured.
//
// Figures (tools/blender/gpf_figures.py, "Amazon depth pass") are in src/models/. Units are body lengths; `len` (m) maps them to metres. Quadrupeds fit
// 0.8-1.3 body lengths including the tail (test/models.test.mjs). `len` is head-and-body length for the mammals and bill-to-tail-tip for birds; the
// boa is a coil, so its `len` is the coil's footprint (the snake itself is about three times that long).
import { ID } from './ids.js';
import { EMPEROR_TAMARIN } from '../models/emperor-tamarin.js';
import { EMPEROR_TAMARIN_LEAP } from '../models/emperor-tamarin-leap.js';
import { DUSKY_TITI } from '../models/dusky-titi.js';
import { BROWN_CAPUCHIN } from '../models/brown-capuchin.js';
import { WHITE_WINGED_SHRIKE_TANAGER_GROUND } from '../models/white-winged-shrike-tanager-ground.js';
import { WHITE_WINGED_SHRIKE_TANAGER_FLIGHT } from '../models/white-winged-shrike-tanager-flight.js';
import { GREY_ANTWREN_GROUND } from '../models/grey-antwren-ground.js';
import { GREY_ANTWREN_FLIGHT } from '../models/grey-antwren-flight.js';
import { WHITE_THROATED_ANTBIRD_GROUND } from '../models/white-throated-antbird-ground.js';
import { WHITE_THROATED_ANTBIRD_FLIGHT } from '../models/white-throated-antbird-flight.js';
import { WHITE_CHINNED_WOODCREEPER_GROUND } from '../models/white-chinned-woodcreeper-ground.js';
import { WHITE_CHINNED_WOODCREEPER_FLIGHT } from '../models/white-chinned-woodcreeper-flight.js';
import { PALE_WINGED_TRUMPETER_GROUND } from '../models/pale-winged-trumpeter-ground.js';
import { PALE_WINGED_TRUMPETER_FLIGHT } from '../models/pale-winged-trumpeter-flight.js';
import { WHITE_LIPPED_PECCARY } from '../models/white-lipped-peccary.js';
import { COLLARED_FOREST_FALCON_PERCH } from '../models/collared-forest-falcon-perch.js';
import { COLLARED_FOREST_FALCON_FLIGHT } from '../models/collared-forest-falcon-flight.js';
import { HARPY_EAGLE_PERCH } from '../models/harpy-eagle-perch.js';
import { HARPY_EAGLE_FLIGHT } from '../models/harpy-eagle-flight.js';
import { OCELOT } from '../models/ocelot.js';
import { AMAZON_TREE_BOA } from '../models/amazon-tree-boa.js';

/** APPEARANCE entries in look.js shapes (also the primitive fallbacks if a figure is missing). */
export const AMZ_DEPTH_APPEARANCE = Object.freeze({
  [ID.EMPEROR]: { plan: 'quadruped', len: 0.26, legH: 0.07, bodyH: 0.3, bodyW: 0.3, head: 0.26, hump: 0, tail: 1.4, ears: 0.03, snout: 0.03, c: { body: 0x6e665c, dark: 0x2a2622, legs: 0x3a3430, belly: 0x8a8070 } }, // grey-brown, white moustache, red-brown tail
  [ID.TITI]: { plan: 'quadruped', len: 0.35, legH: 0.09, bodyH: 0.32, bodyW: 0.32, head: 0.28, hump: 0, tail: 1.3, ears: 0.02, snout: 0.02, c: { body: 0x6a6258, dark: 0x2a2420, legs: 0x5a5248, belly: 0xc0782e } }, // fluffy grey-brown, orange belly
  [ID.CAPUCHIN]: { plan: 'quadruped', len: 0.42, legH: 0.1, bodyH: 0.34, bodyW: 0.34, head: 0.3, hump: 0, tail: 1.1, ears: 0.03, snout: 0.03, c: { body: 0x7a5a38, dark: 0x24180f, legs: 0x3a2a1e, belly: 0xb89a68 } }, // stocky, dark cap
  [ID.SHRIKE_TANAGER]: { plan: 'bird', len: 0.18, legH: 0.1, upright: 0.3, c: { body: 0xdcb62a, dark: 0x1c1c1e, belly: 0xe8c838, bill: 0x6c747a } }, // male: black head, wings and tail, yellow body, white wing patch
  [ID.GREY_ANTWREN]: { plan: 'bird', len: 0.09, legH: 0.08, upright: 0.2, c: { body: 0x6c7278, dark: 0x2a2c2e, belly: 0x9aa0a4, bill: 0x2a2c2e } },
  [ID.ANTBIRD]: { plan: 'bird', len: 0.15, legH: 0.1, upright: 0.3, c: { body: 0x7c4c2a, dark: 0x4a2e1c, belly: 0x8c5a3c, bill: 0x2a2624 } }, // rufous, white throat, blue eye skin
  [ID.WOODCREEPER]: { plan: 'bird', len: 0.22, legH: 0.08, upright: 0.7, c: { body: 0x6a4a30, dark: 0x4a3624, belly: 0x8a6a4a, bill: 0x5a4a3c } }, // clings upright, tail braced
  [ID.TRUMPETER]: { plan: 'bird', len: 0.5, legH: 0.45, upright: 0.45, c: { body: 0x18181c, dark: 0x18181c, belly: 0x26262a, bill: 0xb4b47c } }, // round, black, pale-grey secondaries
  [ID.PECCARY]: { plan: 'quadruped', len: 0.95, legH: 0.26, bodyH: 0.42, bodyW: 0.38, head: 0.3, hump: 0.05, tail: 0.08, ears: 0.05, snout: 0.12, c: { body: 0x3a3028, dark: 0x1c1814, legs: 0x2c241e, belly: 0x4a3e34 } }, // dark, bristly, white lips
  [ID.FOREST_FALCON]: { plan: 'raptor', len: 0.55, span: 0.9, c: { body: 0x2e2c2c, dark: 0x1c1a1a, belly: 0xe8dcc0, tail: 0x2a2828, bill: 0x2a2624 } }, // buff collar and underparts, long tail, short rounded wings
  [ID.HARPY]: { plan: 'raptor', len: 0.95, span: 2.0, c: { body: 0x3a3a3e, dark: 0x1c1c1e, belly: 0xf0eee8, tail: 0x2e2e32, bill: 0x2a2a2c, nape: 0x9aa0a4 } }, // grey head, black chest band, white belly
  [ID.OCELOT]: { plan: 'quadruped', len: 0.8, legH: 0.22, bodyH: 0.3, bodyW: 0.26, head: 0.2, hump: 0, tail: 0.7, ears: 0.05, snout: 0.05, c: { body: 0xcba66a, dark: 0x2a1c12, legs: 0xc2a068, belly: 0xf0e8d6 } }, // rosettes and stripes
  [ID.BOA]: { plan: 'snake', len: 0.5, c: { body: 0xb8884e, dark: 0x5a3a22, belly: 0xe4d2a4 } }, // coiled on the ground
});

/** Sculpted figures by species and pose, as look.js MODELS: `ground` is the standing (birds: perched) figure, `flight` the flying one (the emperor's is a leap). */
export const AMZ_DEPTH_MODELS = Object.freeze({
  [ID.EMPEROR]: { ground: EMPEROR_TAMARIN, flight: EMPEROR_TAMARIN_LEAP },
  [ID.TITI]: { ground: DUSKY_TITI },
  [ID.CAPUCHIN]: { ground: BROWN_CAPUCHIN },
  [ID.SHRIKE_TANAGER]: { ground: WHITE_WINGED_SHRIKE_TANAGER_GROUND, flight: WHITE_WINGED_SHRIKE_TANAGER_FLIGHT },
  [ID.GREY_ANTWREN]: { ground: GREY_ANTWREN_GROUND, flight: GREY_ANTWREN_FLIGHT },
  [ID.ANTBIRD]: { ground: WHITE_THROATED_ANTBIRD_GROUND, flight: WHITE_THROATED_ANTBIRD_FLIGHT },
  [ID.WOODCREEPER]: { ground: WHITE_CHINNED_WOODCREEPER_GROUND, flight: WHITE_CHINNED_WOODCREEPER_FLIGHT },
  [ID.TRUMPETER]: { ground: PALE_WINGED_TRUMPETER_GROUND, flight: PALE_WINGED_TRUMPETER_FLIGHT },
  [ID.PECCARY]: { ground: WHITE_LIPPED_PECCARY },
  [ID.FOREST_FALCON]: { ground: COLLARED_FOREST_FALCON_PERCH, flight: COLLARED_FOREST_FALCON_FLIGHT },
  [ID.HARPY]: { ground: HARPY_EAGLE_PERCH, flight: HARPY_EAGLE_FLIGHT },
  [ID.OCELOT]: { ground: OCELOT },
  [ID.BOA]: { ground: AMAZON_TREE_BOA },
});

const MONKEYS = [ID.EMPEROR, ID.TITI, ID.CAPUCHIN];
const fill = (ids, v) => Object.fromEntries(ids.map((id) => [id, v]));

/** Species-keyed entries to assign into look.js POSE tables (same names and meanings as there). Angles in radians, + = nose down. */
export const AMZ_DEPTH_POSE = Object.freeze({
  HEAD_DOWN_SP: { ...fill(MONKEYS, 0.55), [ID.PECCARY]: 1.0, [ID.OCELOT]: 1.1 }, // head pitch that puts the muzzle on the ground
  REST_DROP: { ...fill(MONKEYS, 0.78), [ID.PECCARY]: 0.5, [ID.OCELOT]: 0.8, [ID.HARPY]: 0.2, [ID.FOREST_FALCON]: 0.2 }, // body lowered at rest
  REST_KIND: { ...fill(MONKEYS, 'curl'), [ID.PECCARY]: 'bed', [ID.OCELOT]: 'curl' },
  WALK_HEAD: { ...fill(MONKEYS, 0.2), [ID.PECCARY]: 0.5, [ID.OCELOT]: 0.3 }, // head carried low while walking
  FORAGE_DROP: fill(MONKEYS, 0.2), // a monkey works along a branch
  CLAMBER: fill(MONKEYS, { drop: 0.35, pitch: -0.15, wob: 0.06, hz: 0.7 }),
  SENTINEL: { [ID.EMPEROR]: { pitch: -0.45, head: 0, lift: -0.15 }, [ID.TITI]: { pitch: -0.4, head: 0, lift: -0.15 }, [ID.CAPUCHIN]: { pitch: -0.35, head: 0, lift: -0.12 } }, // sits up to scan
  PERCH_UPRIGHT: { [ID.SHRIKE_TANAGER]: { pitch: -0.3, drop: -0.08, head: -0.1 }, [ID.FOREST_FALCON]: { pitch: -0.12, drop: -0.03, head: -0.06 }, [ID.HARPY]: { pitch: -0.1, drop: -0.03, head: -0.05 } },
  DIP_K: { [ID.PECCARY]: 1.3 }, // rooting: bigger nose dips
});

/** Sim states the Amazon depth adapter sets that poseParams has no case for; amazonPose() handles these. */
export const AMZ_DEPTH_STATES = Object.freeze(['mob', 'climb', 'drop', 'follow', 'coil', 'stalk']);

const smooth01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const TAU = 6.2831853;
const FOLLOWERS = [ID.ANTBIRD, ID.WOODCREEPER];
const BIRDS = [ID.SHRIKE_TANAGER, ID.GREY_ANTWREN, ID.ANTBIRD, ID.WOODCREEPER, ID.TRUMPETER];

/**
 * Pose targets for the Amazon depth states poseParams (look.js) does not know. Same signature and return shape as poseParams(speciesId, state, speedMs,
 * tSec, seed, o): { head, drop, pitch, tuck, tail, bobK, swingK, rateK, flapK, bounce }. Returns null for any other state or species, so look.js calls
 * it first and falls through. Pure and deterministic; o.calm removes the oscillation.
 *  - mob (monkeys, peccary): facing the threat, body forward and low, head down, a small head sway, tail up on the primates;
 *  - climb (monkeys): escape upward, body pitched nose-up, clinging crouch, quick limbs;
 *  - drop (monkeys; birds in flight): escape downward into cover, nose down, body lifted off the branch; a bird folds its wings (flapK low);
 *  - follow (antbird, woodcreeper): perched low over the swarm, head down, small dips, almost still;
 *  - stalk (ocelot): crouched, head forward and low, slow creep;
 *  - coil (boa): the coil is the figure; a neutral still pose (look.js returns neutral for snakes before this runs).
 */
export function amazonPose(speciesId, state, speedMs, tSec = 0, seed = 0, o = {}) {
  if (!AMZ_DEPTH_STATES.includes(state)) return null;
  const out = { head: 0, drop: 0, pitch: 0, tuck: 0, tail: 0, bobK: 1, swingK: 1, rateK: 1, flapK: 1, bounce: 0 };
  const t = o.calm ? 0 : (Number.isFinite(tSec) ? tSec : 0), amp = o.calm ? 0 : 1;
  const sd = Number.isFinite(seed) ? seed : 0;
  const v = Number.isFinite(speedMs) && speedMs > 0 ? speedMs : 0;
  const still = 1 - smooth01(0.05, 0.4, v);
  const monkey = MONKEYS.includes(speciesId), bird = BIRDS.includes(speciesId);
  switch (state) {
    case 'mob':
      if (!monkey && speciesId !== ID.PECCARY) return null;
      out.head = 0.45 + amp * 0.08 * Math.sin(TAU * (t * 0.8 + sd)); out.drop = monkey ? 0.2 : 0.1; out.pitch = monkey ? 0.1 : 0.05;
      out.tail = monkey ? 0.3 : 0; out.bobK = 0.3; out.swingK = 0.8 + 0.2 * (1 - still);
      return out;
    case 'climb':
      if (!monkey) return null;
      out.pitch = -0.7; out.head = -0.15; out.drop = 0.1; out.tail = 0.2; out.bobK = 0.4; out.rateK = 1.3;
      return out;
    case 'drop':
      if (monkey) { out.pitch = 0.7; out.head = 0.3; out.drop = -0.2; out.tail = 0.3; out.bobK = 0; out.swingK = 0.5; return out; }
      if (bird && o.flight) { out.pitch = 0.5; out.tuck = 0.4; out.flapK = 0.3; out.head = 0.1; return out; }
      return null;
    case 'follow':
      if (!FOLLOWERS.includes(speciesId)) return null;
      out.head = 0.6 + amp * 0.08 * Math.sin(TAU * (t * 0.9 + sd)); out.pitch = -0.1; out.drop = 0.05; out.bobK = 0.2; out.swingK = 0.3; out.rateK = 0.5;
      return out;
    case 'stalk':
      if (speciesId !== ID.OCELOT) return null;
      out.drop = 0.55; out.head = 0.15; out.pitch = 0.05; out.bobK = 0.2; out.swingK = 0.7 + 0.2 * (1 - still); out.rateK = 0.6;
      return out;
    case 'coil':
      if (speciesId !== ID.BOA) return null;
      out.bobK = 0; out.swingK = 0; out.rateK = 0; out.flapK = 0;
      return out;
    default:
      return null;
  }
}
