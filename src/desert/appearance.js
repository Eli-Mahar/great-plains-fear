// Chihuahuan/Sonoran desert biome: species appearance and Blender figure registration for the 3-D view (src/look.js merges them into its tables; the ids
// never overlap the other biomes' ids). Pure data, importable in Node. Rendering, not model: nothing here feeds the simulation. Same pattern as
// src/river/appearance.js: look.js imports this module, so it must not import look.js. Every proportion, colour and length is illustrative (typical adult
// appearance from general natural history), not measured.
//
// Figures (tools/blender/gpf_figures.py, section 'Desert figures') are in src/models/. Units are body lengths; `len` (m) maps them to metres.
// Kangaroo rats and the mice: `len` is the WHOLE figure from nose to tail tip (the long tail is part of the figure, like the river beaver); the kangaroo
// rats' 'flight' figure is a hop (bipedal leap, like the tamarin's leap: no wings; the plan is 'rodent', so the wings test skips it). The rock and
// antelope squirrels are the same: `len` includes the tail. Birds: `len` is bill to tail tip, `span` the wingspan the flight figure is built to.
// Snakes: `len` is nose to tail tip (the rattle included).
import { ID } from './ids.js';
import { BANNER_TAILED_KANGAROO_RAT } from '../models/banner-tailed-kangaroo-rat.js';
import { BANNER_TAILED_KANGAROO_RAT_LEAP } from '../models/banner-tailed-kangaroo-rat-leap.js';
import { MERRIAMS_KANGAROO_RAT } from '../models/merriams-kangaroo-rat.js';
import { MERRIAMS_KANGAROO_RAT_LEAP } from '../models/merriams-kangaroo-rat-leap.js';
import { DESERT_POCKET_MOUSE } from '../models/desert-pocket-mouse.js';
import { BAILEYS_POCKET_MOUSE } from '../models/baileys-pocket-mouse.js';
import { CACTUS_MOUSE } from '../models/cactus-mouse.js';
import { ROCK_SQUIRREL } from '../models/rock-squirrel.js';
import { WHITE_TAILED_ANTELOPE_SQUIRREL } from '../models/white-tailed-antelope-squirrel.js';
import { BLACK_TAILED_JACKRABBIT } from '../models/black-tailed-jackrabbit.js';
import { DESERT_COTTONTAIL } from '../models/desert-cottontail.js';
import { GAMBELS_QUAIL_GROUND } from '../models/gambels-quail-ground.js';
import { GAMBELS_QUAIL_FLIGHT } from '../models/gambels-quail-flight.js';
import { GREATER_ROADRUNNER_GROUND } from '../models/greater-roadrunner-ground.js';
import { GREATER_ROADRUNNER_FLIGHT } from '../models/greater-roadrunner-flight.js';
import { WESTERN_DIAMONDBACK } from '../models/western-diamondback.js';
import { MOJAVE_RATTLESNAKE } from '../models/mojave-rattlesnake.js';
import { SIDEWINDER } from '../models/sidewinder.js';
import { WESTERN_DIAMONDBACK_COIL } from '../models/western-diamondback-coil.js'; // 1.19.6: coiled waiting figures (look.js coilPose)
import { MOJAVE_RATTLESNAKE_COIL } from '../models/mojave-rattlesnake-coil.js';
import { SIDEWINDER_COIL } from '../models/sidewinder-coil.js';
import { GOPHER_SNAKE } from '../models/gopher-snake.js';
import { GREAT_HORNED_OWL_PERCH } from '../models/great-horned-owl-perch.js';
import { GREAT_HORNED_OWL_FLIGHT } from '../models/great-horned-owl-flight.js';
import { BARN_OWL_PERCH } from '../models/barn-owl-perch.js';
import { BARN_OWL_FLIGHT } from '../models/barn-owl-flight.js';
import { KIT_FOX } from '../models/kit-fox.js';
import { BOBCAT } from '../models/bobcat.js';
import { COYOTE } from '../models/coyote.js';

/**
 * APPEARANCE entries, in look.js shapes: 'rodent' { len, c: { body, dark, belly } }, 'snake' { len, c: { body, dark, belly } },
 * 'bird' { len, span, legH, upright, c: { body, dark, belly, bill } }, 'raptor' { len, span, c: { body, dark, belly, tail, bill } },
 * 'quadruped' { len, legH, bodyH, bodyW, head, hump, tail, ears, snout, c: { body, dark, legs, belly } }. These are also the primitive fallbacks if a figure is missing.
 */
export const APPEARANCE = Object.freeze({
  [ID.BANNER_KRAT]: { plan: 'rodent', len: 0.32, c: { body: 0xc8955a, dark: 0x241e1a, belly: 0xf4eedd } }, // tawny, white belly and hip stripe, white-tipped dark-banded tail
  [ID.MERRIAM_KRAT]: { plan: 'rodent', len: 0.25, c: { body: 0xc9a478, dark: 0x5a4a3a, belly: 0xf6f0e2 } }, // smaller, buff, striped tail
  [ID.DESERT_POCKET]: { plan: 'rodent', len: 0.2, c: { body: 0xcdb384, dark: 0x8a7452, belly: 0xf4efe0 } }, // sandy, long tail
  [ID.BAILEY_POCKET]: { plan: 'rodent', len: 0.28, c: { body: 0x9a917e, dark: 0x6a6252, belly: 0xe8e2d2 } }, // large, grey, tufted tail
  [ID.CACTUS_MOUSE]: { plan: 'rodent', len: 0.2, c: { body: 0xa89a86, dark: 0x6a5a4c, belly: 0xf0ece2 } }, // grey-buff, very large ears
  [ID.ROCK_SQUIRREL]: { plan: 'rodent', len: 0.5, c: { body: 0x8c7c68, dark: 0x4a3e32, belly: 0xdcd0b8 } }, // big, mottled grey-brown, bushy tail
  [ID.ANTELOPE_SQUIRREL]: { plan: 'rodent', len: 0.2, c: { body: 0xa88a68, dark: 0x7a6248, belly: 0xf4efe4 } }, // cinnamon-grey, white flank stripe, tail over the back
  [ID.JACKRABBIT]: { plan: 'quadruped', len: 0.6, legH: 0.3, bodyH: 0.24, bodyW: 0.18, head: 0.14, hump: 0, tail: 0.08, ears: 0.26, snout: 0.06, c: { body: 0xb09c7c, dark: 0x161412, legs: 0xb09c7c, belly: 0xefe8d8 } }, // huge black-tipped ears, long legs
  [ID.COTTONTAIL]: { plan: 'quadruped', len: 0.4, legH: 0.18, bodyH: 0.22, bodyW: 0.18, head: 0.14, hump: 0, tail: 0.06, ears: 0.14, snout: 0.05, c: { body: 0x9c8c76, dark: 0x4a4036, legs: 0x9c8c76, belly: 0xf4f0e6 } }, // grey-brown, white cotton tail
  [ID.QUAIL]: { plan: 'bird', len: 0.25, span: 0.36, legH: 0.22, upright: 0.4, c: { body: 0x80868e, dark: 0x1c1a18, belly: 0xe8d6ac, bill: 0x2a2824 } }, // grey, chestnut crown, black face, topknot
  [ID.ROADRUNNER]: { plan: 'bird', len: 0.56, span: 0.6, legH: 0.3, upright: 0.1, c: { body: 0x4e4234, dark: 0x2a241c, belly: 0xe6dcc0, bill: 0x4a4640 } }, // streaked brown, long tail, crest
  [ID.DIAMONDBACK]: { plan: 'snake', len: 1.2, c: { body: 0xb09c74, dark: 0x46371f, belly: 0xe8e0c4 } }, // diamonds, black-and-white banded tail
  [ID.MOJAVE]: { plan: 'snake', len: 0.9, c: { body: 0x93a060, dark: 0x484e2a, belly: 0xe4dfc0 } }, // greenish, narrow white tail bands
  [ID.SIDEWINDER]: { plan: 'snake', len: 0.55, c: { body: 0xd8c294, dark: 0x8a6c44, belly: 0xf0e8d0 } }, // small, pale sand, horned
  [ID.GOPHER_SNAKE]: { plan: 'snake', len: 1.3, c: { body: 0xcdb468, dark: 0x5a3c22, belly: 0xf0e6bc } }, // yellow-tan, brown saddles, no rattle
  [ID.GH_OWL]: { plan: 'raptor', len: 0.58, span: 1.4, c: { body: 0x7a6246, dark: 0x3e3024, belly: 0xd8c8a8, tail: 0x7a6246, bill: 0x1e1c1a } }, // brown, barred, ear tufts, white throat
  [ID.BARN_OWL]: { plan: 'raptor', len: 0.4, span: 1.0, c: { body: 0xcaa468, dark: 0x8a8478, belly: 0xf6f2e8, tail: 0xe8dcc0, bill: 0xc8c0a8 } }, // golden-buff above, white below, heart-shaped face
  [ID.COYOTE]: { plan: 'quadruped', len: 1.0, legH: 0.45, bodyH: 0.3, bodyW: 0.22, head: 0.2, hump: 0, tail: 0.38, ears: 0.1, snout: 0.12, c: { body: 0x9a8468, dark: 0x5f5242, legs: 0xb09274, belly: 0xdccdb2 } }, // the plains coyote, reused
  [ID.KIT_FOX]: { plan: 'quadruped', len: 0.5, legH: 0.38, bodyH: 0.26, bodyW: 0.16, head: 0.2, hump: 0, tail: 0.5, ears: 0.17, snout: 0.1, c: { body: 0xb8ae9c, dark: 0x1e1a18, legs: 0xcaa87e, belly: 0xf0e8d8 } }, // slim, enormous ears, black tail tip
  [ID.BOBCAT]: { plan: 'quadruped', len: 0.8, legH: 0.36, bodyH: 0.3, bodyW: 0.22, head: 0.2, hump: 0, tail: 0.12, ears: 0.07, snout: 0.07, c: { body: 0xb89a6c, dark: 0x3c2a1c, legs: 0xb89a6c, belly: 0xf0e8d8 } }, // spotted buff, bobbed tail
});

/** Sculpted figures by species and pose, as look.js MODELS: `ground` is the standing (birds: perched; snakes and the rest: the one figure) figure, `flight` the flying one
 * (the kangaroo rats' hop is their 'flight'). 'desert-coyote' reuses the plains coyote figure. */
export const DESERT_MODELS = Object.freeze({
  [ID.BANNER_KRAT]: { ground: BANNER_TAILED_KANGAROO_RAT, flight: BANNER_TAILED_KANGAROO_RAT_LEAP },
  [ID.MERRIAM_KRAT]: { ground: MERRIAMS_KANGAROO_RAT, flight: MERRIAMS_KANGAROO_RAT_LEAP },
  [ID.DESERT_POCKET]: { ground: DESERT_POCKET_MOUSE },
  [ID.BAILEY_POCKET]: { ground: BAILEYS_POCKET_MOUSE },
  [ID.CACTUS_MOUSE]: { ground: CACTUS_MOUSE },
  [ID.ROCK_SQUIRREL]: { ground: ROCK_SQUIRREL },
  [ID.ANTELOPE_SQUIRREL]: { ground: WHITE_TAILED_ANTELOPE_SQUIRREL },
  [ID.JACKRABBIT]: { ground: BLACK_TAILED_JACKRABBIT },
  [ID.COTTONTAIL]: { ground: DESERT_COTTONTAIL },
  [ID.QUAIL]: { ground: GAMBELS_QUAIL_GROUND, flight: GAMBELS_QUAIL_FLIGHT },
  [ID.ROADRUNNER]: { ground: GREATER_ROADRUNNER_GROUND, flight: GREATER_ROADRUNNER_FLIGHT },
  [ID.DIAMONDBACK]: { ground: WESTERN_DIAMONDBACK, coil: WESTERN_DIAMONDBACK_COIL },
  [ID.MOJAVE]: { ground: MOJAVE_RATTLESNAKE, coil: MOJAVE_RATTLESNAKE_COIL },
  [ID.SIDEWINDER]: { ground: SIDEWINDER, coil: SIDEWINDER_COIL },
  [ID.GOPHER_SNAKE]: { ground: GOPHER_SNAKE },
  [ID.GH_OWL]: { ground: GREAT_HORNED_OWL_PERCH, flight: GREAT_HORNED_OWL_FLIGHT },
  [ID.BARN_OWL]: { ground: BARN_OWL_PERCH, flight: BARN_OWL_FLIGHT },
  [ID.COYOTE]: { ground: COYOTE },
  [ID.KIT_FOX]: { ground: KIT_FOX },
  [ID.BOBCAT]: { ground: BOBCAT },
});

/** Alias with the name the other biomes' appearance modules use. */
export const MODELS = DESERT_MODELS;
