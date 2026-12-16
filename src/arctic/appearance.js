// Arctic biome: species appearance, Blender figure registration and state poses for the 3-D view (src/look.js merges them into its tables; the ids
// never overlap the other biomes' ids). Pure data plus one pure pose function, importable in Node. Rendering, not model: nothing here feeds the
// simulation. Same pattern as src/reef/appearance.js: look.js imports this module, so it must not import look.js. Every proportion, colour and
// pose number is illustrative (hand-set so a state reads at a glance), not measured.
//
// Figures (tools/blender/gpf_figures.py, winter and spring plumage and pelage) are in src/models/. Units are body lengths; `len` (m) maps them to metres.
// Quadrupeds and rodents fit 0.8-1.3 body lengths including the tail (test/models.test.mjs). `len` is typical adult head-and-body length for the
// mammals (the figure also carries the tail) and bill-to-tail-tip for birds; `span` (m) is the typical wingspan the flight figure is built to.
import { ID } from './ids.js';
import { BROWN_LEMMING } from '../models/brown-lemming.js';
import { COLLARED_LEMMING } from '../models/collared-lemming.js';
import { ARCTIC_FOX } from '../models/arctic-fox.js';
import { ERMINE } from '../models/ermine.js';
import { ROCK_PTARMIGAN_GROUND } from '../models/rock-ptarmigan-ground.js';
import { ROCK_PTARMIGAN_FLIGHT } from '../models/rock-ptarmigan-flight.js';
import { SNOW_BUNTING_GROUND } from '../models/snow-bunting-ground.js';
import { SNOW_BUNTING_FLIGHT } from '../models/snow-bunting-flight.js';
import { SNOW_GOOSE_GROUND } from '../models/greater-snow-goose-ground.js';
import { SNOW_GOOSE_FLIGHT } from '../models/greater-snow-goose-flight.js';
import { SNOWY_OWL_PERCH } from '../models/snowy-owl-perch.js';
import { SNOWY_OWL_FLIGHT } from '../models/snowy-owl-flight.js';
import { ROUGH_LEGGED_HAWK_PERCH } from '../models/rough-legged-hawk-perch.js';
import { ROUGH_LEGGED_HAWK_FLIGHT } from '../models/rough-legged-hawk-flight.js';
import { LONG_TAILED_JAEGER_GROUND } from '../models/long-tailed-jaeger-ground.js';
import { LONG_TAILED_JAEGER_FLIGHT } from '../models/long-tailed-jaeger-flight.js';
import { LAPLAND_LONGSPUR_GROUND } from '../models/lapland-longspur-ground.js';
import { LAPLAND_LONGSPUR_FLIGHT } from '../models/lapland-longspur-flight.js';
import { AMERICAN_GOLDEN_PLOVER_GROUND } from '../models/american-golden-plover-ground.js';
import { AMERICAN_GOLDEN_PLOVER_FLIGHT } from '../models/american-golden-plover-flight.js';
import { BAIRDS_SANDPIPER_GROUND } from '../models/bairds-sandpiper-ground.js';
import { BAIRDS_SANDPIPER_FLIGHT } from '../models/bairds-sandpiper-flight.js';
import { GLAUCOUS_GULL_GROUND } from '../models/glaucous-gull-ground.js';
import { GLAUCOUS_GULL_FLIGHT } from '../models/glaucous-gull-flight.js';
import { PARASITIC_JAEGER_GROUND } from '../models/parasitic-jaeger-ground.js';
import { PARASITIC_JAEGER_FLIGHT } from '../models/parasitic-jaeger-flight.js';
import { COMMON_RAVEN_GROUND } from '../models/common-raven-ground.js';
import { COMMON_RAVEN_FLIGHT } from '../models/common-raven-flight.js';
import { GYRFALCON_PERCH } from '../models/gyrfalcon-perch.js';
import { GYRFALCON_FLIGHT } from '../models/gyrfalcon-flight.js';
import { ARCTIC_HARE } from '../models/arctic-hare.js';
import { MUSKOX } from '../models/muskox.js';
import { ARCTIC_WOLF } from '../models/arctic-wolf.js';

/**
 * APPEARANCE entries, in look.js shapes: 'rodent' { len, c: { body, dark, belly } }, 'quadruped' { len, legH, bodyH, bodyW, head, hump, tail, ears, snout,
 * c: { body, dark, legs, belly } }, 'bird' { len, legH, upright, c: { body, dark, belly, bill } }, 'raptor' { len, span, c: { body, dark, belly, tail, bill } }.
 * These are also the primitive fallbacks if a figure is missing. Winter and spring colours: most of the roster is white.
 */
export const APPEARANCE = Object.freeze({
  [ID.BROWN_LEMMING]: { plan: 'rodent', len: 0.15, c: { body: 0x8a7a66, dark: 0x5a4a3a, belly: 0xc9bda6 } }, // brown-grey, rounder
  [ID.COLLARED_LEMMING]: { plan: 'rodent', len: 0.145, c: { body: 0xe2e3e0, dark: 0x4a4642, belly: 0xf2f2ee } }, // winter white-grey, dark dorsal stripe and collar
  [ID.FOX]: { plan: 'quadruped', len: 0.58, legH: 0.3, bodyH: 0.34, bodyW: 0.3, head: 0.22, hump: 0, tail: 0.5, ears: 0.06, snout: 0.07, c: { body: 0xeceeed, dark: 0x26262a, legs: 0xf0f0ee, belly: 0xfbfbfa } }, // white winter coat, short muzzle, bushy tail
  [ID.ERMINE]: { plan: 'quadruped', len: 0.32, legH: 0.1, bodyH: 0.2, bodyW: 0.17, head: 0.16, hump: 0, tail: 0.3, ears: 0.04, snout: 0.05, c: { body: 0xf5f5f2, dark: 0x151517, legs: 0xf0f0ec, belly: 0xfafaf8 } }, // white winter coat, black tail tip
  [ID.PTARMIGAN]: { plan: 'bird', len: 0.35, span: 0.55, legH: 0.2, upright: 0.25, c: { body: 0xf3f3f1, dark: 0x18181a, belly: 0xf8f8f6, bill: 0x1c1c1e } }, // white, black lores and tail
  [ID.BUNTING]: { plan: 'bird', len: 0.17, span: 0.32, legH: 0.25, upright: 0.2, c: { body: 0x1e1e20, dark: 0x1e1e20, belly: 0xf8f8f6, bill: 0x2a2a2c } }, // white, black back and wing tips (breeding male)
  [ID.GOOSE]: { plan: 'bird', len: 0.75, span: 1.5, legH: 0.2, upright: 0.7, c: { body: 0xf6f6f4, dark: 0x1e1e20, belly: 0xe8e6e0, bill: 0xe69aa2 } }, // white, black primaries, pink bill and legs
  [ID.OWL]: { plan: 'raptor', len: 0.66, span: 1.5, c: { body: 0xf6f4ee, dark: 0x4e443a, belly: 0xf6f4ee, tail: 0xf0eee6, bill: 0x1e1c1a } }, // white with dark barring
  [ID.HAWK]: { plan: 'raptor', len: 0.55, span: 1.3, c: { body: 0x5c4838, dark: 0x2a221c, belly: 0xe8e0d0, tail: 0xefebe3, bill: 0x2a2624 } }, // dark belly band, pale tail with a dark terminal band, wrist patches
  [ID.JAEGER]: { plan: 'raptor', len: 0.45, span: 1.0, c: { body: 0x6c655a, dark: 0x242220, belly: 0xe9e5da, tail: 0x4a453d, bill: 0x2a2a2c } }, // grey-brown, dark cap, long central tail streamers
  // Depth pass (1.13.0, ARCTIC-PLAN section 12)
  [ID.LONGSPUR]: { plan: 'bird', len: 0.16, span: 0.28, legH: 0.3, upright: 0.2, c: { body: 0x9a7a50, dark: 0x141416, belly: 0xf4f2ea, bill: 0xd8b43a } }, // breeding male: black face and bib, chestnut nape, streaked back
  [ID.PLOVER]: { plan: 'bird', len: 0.26, span: 0.68, legH: 0.46, upright: 0.3, c: { body: 0xa08a3c, dark: 0x151517, belly: 0x1a1a1c, bill: 0x1c1c1e } }, // gold-spangled back, black underparts, white stripe
  [ID.SANDPIPER]: { plan: 'bird', len: 0.15, span: 0.36, legH: 0.4, upright: 0.2, c: { body: 0x9a8264, dark: 0x4e4030, belly: 0xf0ece2, bill: 0x1a1a1c } }, // buff-brown scaly back, white belly, thin black bill
  [ID.GULL]: { plan: 'bird', len: 0.66, span: 1.5, legH: 0.34, upright: 0.5, c: { body: 0xc4cace, dark: 0xf4f4f2, belly: 0xf8f8f6, bill: 0xe8c030 } }, // very pale grey back, white wingtips, pink legs, yellow bill
  [ID.PJAEGER]: { plan: 'raptor', len: 0.5, span: 1.1, c: { body: 0x4c443a, dark: 0x242018, belly: 0x625a4e, tail: 0x3a342c, bill: 0x2a2a2c } }, // dark morph, short pointed central tail feathers
  [ID.RAVEN]: { plan: 'bird', len: 0.62, span: 1.15, legH: 0.36, upright: 0.35, c: { body: 0x1c1c22, dark: 0x141416, belly: 0x1c1c20, bill: 0x141416 } }, // black, heavy bill, wedge tail
  [ID.GYRFALCON]: { plan: 'raptor', len: 0.58, span: 1.3, c: { body: 0xe6e4de, dark: 0x8a8680, belly: 0xf6f4ee, tail: 0xe0ded8, bill: 0x4a4a50 } }, // white morph with dark flecks, big
  [ID.HARE]: { plan: 'quadruped', len: 0.62, legH: 0.28, bodyH: 0.24, bodyW: 0.18, head: 0.14, hump: 0, tail: 0.06, ears: 0.17, snout: 0.06, c: { body: 0xf4f4f2, dark: 0x14141a, legs: 0xf4f4f2, belly: 0xfafaf8 } }, // white, black ear tips, long hind feet
  [ID.MUSKOX]: { plan: 'quadruped', len: 2.1, legH: 0.65, bodyH: 0.7, bodyW: 0.6, head: 0.5, hump: 0.15, tail: 0.1, ears: 0.1, snout: 0.2, c: { body: 0x17110d, dark: 0x0f0b08, legs: 0xb8ad90, belly: 0x2a2018 } }, // dark brown skirted coat, pale saddle and legs, low broad horns
  [ID.WOLF]: { plan: 'quadruped', len: 1.1, legH: 0.55, bodyH: 0.4, bodyW: 0.3, head: 0.28, hump: 0, tail: 0.45, ears: 0.1, snout: 0.12, c: { body: 0xe8e6e0, dark: 0x26262a, legs: 0xf0eee8, belly: 0xfbfaf6 } }, // larger, longer-legged and white
});

/** Sculpted figures by species and pose, as look.js MODELS: `ground` is the standing (birds: perched) figure, `flight` the flying one. */
export const MODELS = Object.freeze({
  [ID.BROWN_LEMMING]: { ground: BROWN_LEMMING },
  [ID.COLLARED_LEMMING]: { ground: COLLARED_LEMMING },
  [ID.FOX]: { ground: ARCTIC_FOX },
  [ID.ERMINE]: { ground: ERMINE },
  [ID.PTARMIGAN]: { ground: ROCK_PTARMIGAN_GROUND, flight: ROCK_PTARMIGAN_FLIGHT },
  [ID.BUNTING]: { ground: SNOW_BUNTING_GROUND, flight: SNOW_BUNTING_FLIGHT },
  [ID.GOOSE]: { ground: SNOW_GOOSE_GROUND, flight: SNOW_GOOSE_FLIGHT },
  [ID.OWL]: { ground: SNOWY_OWL_PERCH, flight: SNOWY_OWL_FLIGHT },
  [ID.HAWK]: { ground: ROUGH_LEGGED_HAWK_PERCH, flight: ROUGH_LEGGED_HAWK_FLIGHT },
  [ID.JAEGER]: { ground: LONG_TAILED_JAEGER_GROUND, flight: LONG_TAILED_JAEGER_FLIGHT },
  [ID.LONGSPUR]: { ground: LAPLAND_LONGSPUR_GROUND, flight: LAPLAND_LONGSPUR_FLIGHT },
  [ID.PLOVER]: { ground: AMERICAN_GOLDEN_PLOVER_GROUND, flight: AMERICAN_GOLDEN_PLOVER_FLIGHT },
  [ID.SANDPIPER]: { ground: BAIRDS_SANDPIPER_GROUND, flight: BAIRDS_SANDPIPER_FLIGHT },
  [ID.GULL]: { ground: GLAUCOUS_GULL_GROUND, flight: GLAUCOUS_GULL_FLIGHT },
  [ID.PJAEGER]: { ground: PARASITIC_JAEGER_GROUND, flight: PARASITIC_JAEGER_FLIGHT },
  [ID.RAVEN]: { ground: COMMON_RAVEN_GROUND, flight: COMMON_RAVEN_FLIGHT },
  [ID.GYRFALCON]: { ground: GYRFALCON_PERCH, flight: GYRFALCON_FLIGHT },
  [ID.HARE]: { ground: ARCTIC_HARE },
  [ID.MUSKOX]: { ground: MUSKOX },
  [ID.WOLF]: { ground: ARCTIC_WOLF },
});

/**
 * Species-keyed entries to spread into look.js POSE tables (same names and meanings as there). Angles in radians, + = nose down; `drop` is a fraction
 * of hip height. States the existing poseParams handles (rest, forage, alert, flee, perch) use these; look.js POSE.REST_DROP etc. gain the Arctic keys.
 */
export const POSE_SP = Object.freeze({
  HEAD_DOWN_SP: { [ID.FOX]: 1.05, [ID.ERMINE]: 0.7, [ID.HARE]: 1.0, [ID.MUSKOX]: 1.2, [ID.WOLF]: 1.1 }, // head pitch that puts the muzzle on the snow (forage, drink)
  REST_DROP: { [ID.FOX]: 0.85, [ID.ERMINE]: 0.8, [ID.BROWN_LEMMING]: 0.55, [ID.COLLARED_LEMMING]: 0.55, [ID.OWL]: 0.25, [ID.HAWK]: 0.2, [ID.JAEGER]: 0.5,
    [ID.HARE]: 0.75, [ID.MUSKOX]: 0.5, [ID.WOLF]: 0.85, [ID.GYRFALCON]: 0.2, [ID.PJAEGER]: 0.5 }, // body lowered at rest
  REST_KIND: { [ID.FOX]: 'curl', [ID.ERMINE]: 'curl', [ID.BROWN_LEMMING]: 'sun', [ID.COLLARED_LEMMING]: 'sun', [ID.PTARMIGAN]: 'loaf', [ID.BUNTING]: 'loaf',
    [ID.GOOSE]: 'loaf', [ID.OWL]: 'loaf', [ID.HAWK]: 'loaf', [ID.JAEGER]: 'loaf', [ID.WOLF]: 'curl', [ID.HARE]: 'loaf', [ID.MUSKOX]: 'bed',
    [ID.LONGSPUR]: 'loaf', [ID.PLOVER]: 'loaf', [ID.SANDPIPER]: 'loaf', [ID.GULL]: 'loaf', [ID.PJAEGER]: 'loaf', [ID.RAVEN]: 'loaf', [ID.GYRFALCON]: 'loaf' }, // fox, ermine and wolf curl up (head tucked), the muskox lies chewing, birds and the hare loaf
  TAIL_UP: { [ID.FOX]: 0.4, [ID.WOLF]: 0.2, [ID.HARE]: 0.3 }, // tail raised a little when running
  WALK_HEAD: { [ID.FOX]: 0.4, [ID.ERMINE]: 0.2, [ID.WOLF]: 0.25, [ID.HARE]: 0.15, [ID.MUSKOX]: 0.3 }, // head carried low while walking: the fox's mousing walk
  DIP_K: { [ID.FOX]: 1.2 }, // slightly bigger nose dips while foraging
  PERCH_UPRIGHT: { [ID.OWL]: { pitch: -0.12, drop: -0.03, head: -0.05 }, [ID.HAWK]: { pitch: -0.15, drop: -0.04, head: -0.08 },
    [ID.GYRFALCON]: { pitch: -0.12, drop: -0.03, head: -0.05 } }, // alert and perched raptors sit tall (the perch state uses 0.7 of it)
  SENTINEL: { [ID.HARE]: { pitch: -0.6, head: 0.15, lift: -0.15 } }, // alert: the hare sits up on its long hind legs to look around
  BOUND: { [ID.HARE]: { lift: 0.6, pitch: 0.15, rate: 0.5 } }, // fleeing: a bounding leap at half the stride rate
});

/** The sim states the Arctic adapter sets that poseParams has no case for; arcticPose() handles these. rest, forage, alert, flee and perch use POSE_SP. */
export const ARCTIC_STATES = Object.freeze(['listen', 'stalk', 'plunge', 'dig', 'hunt', 'ring', 'display', 'incubate', 'mob', 'cache', 'hidden', 'away']);
/** Ground nesters that sit on the nest (state 'incubate') and the ones that run a distraction display (state 'display'). */
const SITTERS = new Set([ID.LONGSPUR, ID.PLOVER, ID.SANDPIPER, ID.GOOSE, ID.PTARMIGAN]);
const DISPLAYERS = new Set([ID.LONGSPUR, ID.PLOVER, ID.SANDPIPER]);

const smooth01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const TAU = 6.2831853;

/**
 * Pose targets for the Arctic states poseParams (look.js) does not know. Same signature and return shape as poseParams(speciesId, state, speedMs,
 * tSec, seed, o): { head, drop, pitch, tuck, tail, bobK, swingK, rateK, flapK, bounce }. Returns null for any other state or species, so look.js
 * should call it first and fall through: `const ap = arcticPose(...); if (ap) return ap;`. Pure and deterministic; o.calm removes the oscillation.
 *  - listen (fox): standing still, head lowered toward the snow and slightly pitched forward, a slow small head sway (no head roll or ears here);
 *  - stalk (fox): low creep, head forward;
 *  - plunge (fox): the arched leap, body lifted, nose down so the front feet land first;
 *  - dig (fox): head down, front low, a fast head and body rock;
 *  - hunt (ermine): low and stretched, head level and forward;
 *  - ring (muskox): standing braced in the defensive group, head lowered and facing out, no gait;
 *  - display (plover, sandpiper, longspur): the broken-wing distraction display: body low, tail fanned and raised, head level, a quick rocking
 *    (look.js has no per-wing pose, so the drooped wing is not drawn; the low rocking run carries the display);
 *  - incubate (any ground nester): sitting low and still on the nest, a slow breathing;
 *  - mob (gull): a diving attack: nose down, wings part-tucked, slow flapping;
 *  - cache (fox): nose to the snow, nosing along it to bury or find a cache;
 *  - hidden and away: not drawn, a neutral still pose.
 */
export function arcticPose(speciesId, state, speedMs, tSec = 0, seed = 0, o = {}) {
  const out = { head: 0, drop: 0, pitch: 0, tuck: 0, tail: 0, bobK: 1, swingK: 1, rateK: 1, flapK: 1, bounce: 0 };
  const t = o.calm ? 0 : (Number.isFinite(tSec) ? tSec : 0), amp = o.calm ? 0 : 1;
  const sd = Number.isFinite(seed) ? seed : 0;
  const v = Number.isFinite(speedMs) && speedMs > 0 ? speedMs : 0;
  if (state === 'hidden' || state === 'away') {
    out.bobK = 0; out.swingK = 0; out.rateK = 0; out.flapK = 0;
    return out;
  }
  if (state === 'ring' && speciesId === ID.MUSKOX) {
    out.head = 0.95 + amp * 0.04 * Math.sin(TAU * (t * 0.4 + sd)); out.drop = 0.05; out.pitch = 0.05; out.bobK = 0; out.swingK = 0; out.rateK = 0;
    return out;
  }
  if (state === 'display' && DISPLAYERS.has(speciesId)) {
    out.drop = 0.45; out.head = 0.15; out.tail = 0.35; out.bobK = 0.4;
    out.pitch = 0.18 + amp * 0.06 * Math.sin(TAU * (t * 2.5 + sd)); // a quick rocking, body low
    return out;
  }
  if (state === 'incubate' && SITTERS.has(speciesId)) {
    out.drop = 0.85 + amp * 0.02 * Math.sin(TAU * (t * 0.25 + sd)); out.head = 0.3; out.bobK = 0; out.swingK = 0; out.rateK = 0;
    return out;
  }
  if (state === 'mob' && speciesId === ID.GULL) {
    out.pitch = 0.6 + amp * 0.08 * Math.sin(TAU * (t * 1.2 + sd)); out.tuck = 0.3; out.flapK = 0.4; out.head = 0.25; out.bobK = 0;
    return out;
  }
  if (speciesId === ID.FOX) {
    const still = 1 - smooth01(0.05, 0.4, v);
    switch (state) {
      case 'listen':
        out.head = 0.55 + amp * 0.06 * Math.sin(TAU * (t * 0.35 + sd)); out.drop = 0.05; out.pitch = 0.08; out.bobK = 0; out.swingK = 0; out.rateK = 0;
        return out;
      case 'stalk':
        out.drop = 0.5; out.head = 0.2; out.pitch = 0.04; out.bobK = 0.3; out.swingK = 0.8 + 0.2 * (1 - still);
        return out;
      case 'plunge':
        out.pitch = 0.9; out.drop = -0.55; out.head = 0.5; out.tail = 0.4; out.bobK = 0; out.swingK = 0.3; out.rateK = 0;
        return out;
      case 'cache':
        out.head = 1.05 + amp * 0.25 * Math.sin(TAU * (t * 1.5 + sd)); out.drop = 0.12; out.pitch = 0.1; out.tail = 0.1; out.bobK = 0;
        out.swingK = 0.3 + 0.7 * (1 - still); out.rateK = 0.6;
        return out;
      case 'dig':
        out.head = 1.3 + amp * 0.2 * Math.sin(TAU * (t * 3 + sd)); out.drop = 0.3; out.pitch = 0.35 + amp * 0.06 * Math.sin(TAU * (t * 3 + sd + 0.25));
        out.bobK = 0; out.swingK = 0; out.rateK = 0;
        return out;
      default:
        return null;
    }
  }
  if (speciesId === ID.ERMINE && state === 'hunt') {
    out.drop = 0.25; out.head = -0.12; out.pitch = -0.03; out.bobK = 0.6; // low, body stretched, head forward and level
    return out;
  }
  return null;
}
