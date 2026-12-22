// Upper Mississippi River biome: species appearance and Blender figure registration for the 3-D view (src/look.js merges them into its tables; the ids
// never overlap the other biomes' ids). Pure data, importable in Node. Rendering, not model: nothing here feeds the simulation. Same pattern as
// src/arctic/appearance.js: look.js imports this module, so it must not import look.js. Every proportion, colour and length is illustrative (typical adult
// appearance from general natural history), not measured.
//
// Figures (tools/blender/gpf_figures.py, section 'Upper Mississippi river figures') are in src/models/. Units are body lengths; `len` (m) maps them to metres.
// Fish: `len` is nose to caudal-fin tip, and the figures are the reef-fish swimmers (rear 30% and caudal fin = TAIL, pectoral fins = WING_L / WING_R).
// Birds: `len` is bill to tail tip, `span` the wingspan the flight figure is built to. Beaver and map turtle: `len` is the whole figure including the
// tail (the beaver's flat paddle tail is its TAIL part, so it can slap; the turtle's head is HEAD, so it can retract or bob).
import { ID } from './ids.js';
import { EMERALD_SHINER } from '../models/emerald-shiner.js';
import { SPOTFIN_SHINER } from '../models/spotfin-shiner.js';
import { BLUNTNOSE_MINNOW } from '../models/bluntnose-minnow.js';
import { GIZZARD_SHAD } from '../models/gizzard-shad.js';
import { WHITE_SUCKER } from '../models/white-sucker.js';
import { CHANNEL_CATFISH } from '../models/channel-catfish.js';
import { BLUEGILL } from '../models/bluegill.js';
import { YELLOW_PERCH } from '../models/yellow-perch.js';
import { JOHNNY_DARTER } from '../models/johnny-darter.js';
import { NORTHERN_PIKE } from '../models/northern-pike.js';
import { LARGEMOUTH_BASS } from '../models/largemouth-bass.js';
import { WALLEYE } from '../models/walleye.js';
import { LONGNOSE_GAR } from '../models/longnose-gar.js';
import { BALD_EAGLE_FLIGHT } from '../models/bald-eagle-flight.js';
import { BALD_EAGLE_PERCH } from '../models/bald-eagle-perch.js';
import { OSPREY_FLIGHT } from '../models/osprey-flight.js';
import { OSPREY_PERCH } from '../models/osprey-perch.js';
import { GREAT_BLUE_HERON_GROUND } from '../models/great-blue-heron-ground.js';
import { GREAT_BLUE_HERON_FLIGHT } from '../models/great-blue-heron-flight.js';
import { DOUBLE_CRESTED_CORMORANT_GROUND } from '../models/double-crested-cormorant-ground.js';
import { DOUBLE_CRESTED_CORMORANT_FLIGHT } from '../models/double-crested-cormorant-flight.js';
import { WOOD_DUCK_GROUND } from '../models/wood-duck-ground.js';
import { WOOD_DUCK_FLIGHT } from '../models/wood-duck-flight.js';
import { AMERICAN_BEAVER } from '../models/american-beaver.js';
import { NORTHERN_MAP_TURTLE } from '../models/northern-map-turtle.js';

/**
 * APPEARANCE entries, in look.js shapes: 'fish' { len, depth, width, tail, tailH, eye, snout, pat, c: { body, dark, belly, fin, accent } } (see src/reef/appearance.js),
 * 'bird' { len, span, legH, upright, c: { body, dark, belly, bill } }, 'raptor' { len, span, c: { body, dark, belly, tail, bill } },
 * 'quadruped' { len, legH, bodyH, bodyW, head, hump, tail, ears, snout, c: { body, dark, legs, belly } }. These are also the primitive fallbacks if a figure is missing.
 */
export const APPEARANCE = Object.freeze({
  [ID.EMERALD_SHINER]: { plan: 'fish', len: 0.08, depth: 0.17, width: 0.1, tail: 'fork', tailH: 0.26, eye: 0.03, snout: 0.02,
    pat: [{ k: 'stripe', z: 0.0, c: 'accent', x0: -0.25, x1: 0.3 }], c: { body: 0xcfdad6, dark: 0x6a8a58, belly: 0xf0f4f2, fin: 0xd2dccf, accent: 0x5fcaa0 } }, // slender, silver with an emerald lateral sheen
  [ID.SPOTFIN_SHINER]: { plan: 'fish', len: 0.08, depth: 0.25, width: 0.12, tail: 'fork', tailH: 0.3, eye: 0.028, snout: 0.02,
    pat: [{ k: 'back', c: 'dark' }, { k: 'spot', x: 0.0, z: 0.14, c: 'accent', r: 0.04 }], c: { body: 0xb8c6d0, dark: 0x6e88a2, belly: 0xeef0f0, fin: 0xc4d0d8, accent: 0x252a34 } }, // steel blue, dark spot on the dorsal fin
  [ID.BLUNTNOSE_MINNOW]: { plan: 'fish', len: 0.07, depth: 0.2, width: 0.12, tail: 'truncate', tailH: 0.2, eye: 0.03, snout: 0.0,
    pat: [{ k: 'stripe', z: 0.0, c: 'dark', x0: -0.3, x1: 0.3 }], c: { body: 0xa8a468, dark: 0x24241c, belly: 0xe6e2c4, fin: 0xa8a888, accent: 0x6c6c3a } }, // olive, dark lateral stripe, blunt snout
  [ID.GIZZARD_SHAD]: { plan: 'fish', len: 0.3, depth: 0.3, width: 0.12, tail: 'fork', tailH: 0.28, eye: 0.04, snout: 0.0,
    pat: [{ k: 'spot', x: 0.22, z: 0.04, c: 'dark', r: 0.035 }], c: { body: 0xc4ccd0, dark: 0x2a2e38, belly: 0xeef0ee, fin: 0xb0b8bc, accent: 0x56707e } }, // deep, silver, dark shoulder spot
  [ID.WHITE_SUCKER]: { plan: 'fish', len: 0.4, depth: 0.17, width: 0.12, tail: 'fork', tailH: 0.22, eye: 0.024, snout: 0.01,
    pat: [{ k: 'back', c: 'dark' }], c: { body: 0xb4a47c, dark: 0x6a5c40, belly: 0xeeeadc, fin: 0x8c8466, accent: 0xd09a84 } }, // cylindrical, olive-brown, pale belly
  [ID.CHANNEL_CATFISH]: { plan: 'fish', len: 0.2, depth: 0.2, width: 0.17, tail: 'fork', tailH: 0.38, eye: 0.022, snout: 0.0,
    pat: [{ k: 'spots', n: 16, c: 'dark' }], c: { body: 0x9aa6aa, dark: 0x2e363c, belly: 0xe6e6e0, fin: 0x6a767c, accent: 0x3a4046 } }, // juvenile: grey, dark spots, barbels
  [ID.BLUEGILL]: { plan: 'fish', len: 0.18, depth: 0.46, width: 0.13, tail: 'fork', tailH: 0.26, eye: 0.034, snout: 0.0,
    pat: [{ k: 'bars', xs: [0.1, 0.0, -0.1, -0.2], c: 'dark', w: 0.03 }], c: { body: 0xb8b868, dark: 0x3a4a30, belly: 0xf0b040, fin: 0x9aa468, accent: 0x14181c } }, // deep disc, bars, orange-yellow breast, dark ear flap
  [ID.YELLOW_PERCH]: { plan: 'fish', len: 0.22, depth: 0.28, width: 0.12, tail: 'fork', tailH: 0.3, eye: 0.032, snout: 0.01,
    pat: [{ k: 'bars', xs: [0.22, 0.12, 0.02, -0.08, -0.18, -0.28], c: 'dark', w: 0.03 }], c: { body: 0xe0c444, dark: 0x3a3a1c, belly: 0xf2ecc0, fin: 0xea6a24, accent: 0xea6a24 } }, // yellow, dark vertical bars, orange lower fins
  [ID.JOHNNY_DARTER]: { plan: 'fish', len: 0.055, depth: 0.15, width: 0.11, tail: 'round', tailH: 0.17, eye: 0.03, snout: 0.01,
    pat: [{ k: 'spots', n: 8, c: 'dark' }], c: { body: 0xd4c28c, dark: 0x3a2e1c, belly: 0xf0e8cc, fin: 0xd8ccaa, accent: 0x6a5a38 } }, // small, tan, W / X marks, big pectoral fins
  [ID.PIKE]: { plan: 'fish', len: 0.65, depth: 0.14, width: 0.09, tail: 'fork', tailH: 0.2, eye: 0.017, snout: 0.09,
    pat: [{ k: 'spots', n: 30, c: 'accent' }, { k: 'back', c: 'dark' }], c: { body: 0x6a8a48, dark: 0x3f5a34, belly: 0xeee8d0, fin: 0xb8672c, accent: 0xe8e2a8 } }, // green, pale bean spots, duck-bill snout, dorsal far back
  [ID.BASS]: { plan: 'fish', len: 0.4, depth: 0.27, width: 0.13, tail: 'fork', tailH: 0.26, eye: 0.028, snout: 0.02,
    pat: [{ k: 'stripe', z: 0.02, c: 'dark', x0: -0.3, x1: 0.3 }], c: { body: 0x6c8a40, dark: 0x1a2812, belly: 0xf0eed8, fin: 0x5a6a38, accent: 0x4a6a30 } }, // green, dark lateral band, big mouth
  [ID.WALLEYE]: { plan: 'fish', len: 0.5, depth: 0.2, width: 0.1, tail: 'fork', tailH: 0.28, eye: 0.04, snout: 0.02,
    pat: [{ k: 'rear', x: -0.3, c: 'accent' }], c: { body: 0xd8bc58, dark: 0x7a7438, belly: 0xf2ecd8, fin: 0xa8a458, accent: 0xf4f2e8 } }, // olive-gold, big glassy eye, white tail tip
  [ID.GAR]: { plan: 'fish', len: 0.9, depth: 0.1, width: 0.075, tail: 'round', tailH: 0.11, eye: 0.012, snout: 0.2,
    pat: [{ k: 'spots', n: 22, c: 'dark' }], c: { body: 0xa8a470, dark: 0x2a2818, belly: 0xece6cc, fin: 0x7a7448, accent: 0x5e5c36 } }, // long thin beak, olive, dark spots
  [ID.EAGLE]: { plan: 'raptor', len: 0.85, span: 2.0, c: { body: 0x3e2c1e, dark: 0x261a10, belly: 0x45331f, tail: 0xf4f2ec, bill: 0xe6bc30, nape: 0xf4f2ec } }, // dark brown, white head and tail, yellow bill
  [ID.OSPREY]: { plan: 'raptor', len: 0.58, span: 1.6, c: { body: 0x4a3a2a, dark: 0x2a2018, belly: 0xf6f3ec, tail: 0x5a4a3a, bill: 0x1c1c1c } }, // brown above, white below, dark eye stripe
  [ID.HERON]: { plan: 'bird', len: 1.1, span: 1.8, legH: 0.55, upright: 0.9, c: { body: 0x6a7c92, dark: 0x14141a, belly: 0xdadee2, bill: 0xd8aa2c } }, // blue-grey, black crown stripe, yellow bill
  [ID.CORMORANT]: { plan: 'bird', len: 0.8, span: 1.3, legH: 0.18, upright: 0.8, c: { body: 0x1a1d22, dark: 0x14161a, belly: 0x1a1d22, bill: 0xc8a84a } }, // black, orange throat patch, hooked bill
  [ID.WOOD_DUCK]: { plan: 'bird', len: 0.48, span: 0.7, legH: 0.12, upright: 0.4, c: { body: 0x2a3a30, dark: 0x1c2228, belly: 0xf0ece0, bill: 0xc8321e } }, // drake: green crested head, chestnut breast, red bill and eye
  [ID.BEAVER]: { plan: 'quadruped', len: 1.0, legH: 0.12, bodyH: 0.4, bodyW: 0.42, head: 0.22, hump: 0, tail: 0.3, ears: 0.03, snout: 0.03, c: { body: 0x5a3b24, dark: 0x2a1c12, legs: 0x2a1c12, belly: 0x7c5c3e } }, // stocky, dark brown, flat scaly tail
  [ID.MAP_TURTLE]: { plan: 'quadruped', len: 0.26, legH: 0.08, bodyH: 0.3, bodyW: 0.55, head: 0.14, hump: 0, tail: 0.1, ears: 0, snout: 0.02, c: { body: 0x56583a, dark: 0x2a2c1c, legs: 0x4c5034, belly: 0xe4dcac } }, // olive shell with yellow map lines
});

/** Sculpted figures by species and pose, as look.js MODELS: `ground` is the standing (birds: perched; wood duck: floating; fish and others: the one figure) figure, `flight` the flying one. */
export const RIVER_MODELS = Object.freeze({
  [ID.EMERALD_SHINER]: { ground: EMERALD_SHINER },
  [ID.SPOTFIN_SHINER]: { ground: SPOTFIN_SHINER },
  [ID.BLUNTNOSE_MINNOW]: { ground: BLUNTNOSE_MINNOW },
  [ID.GIZZARD_SHAD]: { ground: GIZZARD_SHAD },
  [ID.WHITE_SUCKER]: { ground: WHITE_SUCKER },
  [ID.CHANNEL_CATFISH]: { ground: CHANNEL_CATFISH },
  [ID.BLUEGILL]: { ground: BLUEGILL },
  [ID.YELLOW_PERCH]: { ground: YELLOW_PERCH },
  [ID.JOHNNY_DARTER]: { ground: JOHNNY_DARTER },
  [ID.PIKE]: { ground: NORTHERN_PIKE },
  [ID.BASS]: { ground: LARGEMOUTH_BASS },
  [ID.WALLEYE]: { ground: WALLEYE },
  [ID.GAR]: { ground: LONGNOSE_GAR },
  [ID.EAGLE]: { ground: BALD_EAGLE_PERCH, flight: BALD_EAGLE_FLIGHT },
  [ID.OSPREY]: { ground: OSPREY_PERCH, flight: OSPREY_FLIGHT },
  [ID.HERON]: { ground: GREAT_BLUE_HERON_GROUND, flight: GREAT_BLUE_HERON_FLIGHT },
  [ID.CORMORANT]: { ground: DOUBLE_CRESTED_CORMORANT_GROUND, flight: DOUBLE_CRESTED_CORMORANT_FLIGHT },
  [ID.WOOD_DUCK]: { ground: WOOD_DUCK_GROUND, flight: WOOD_DUCK_FLIGHT },
  [ID.BEAVER]: { ground: AMERICAN_BEAVER },
  [ID.MAP_TURTLE]: { ground: NORTHERN_MAP_TURTLE },
});

/** Alias with the name the other biomes' appearance modules use. */
export const MODELS = RIVER_MODELS;
