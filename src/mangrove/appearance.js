// Tropical mangrove delta biome: species appearance and Blender figure registration for the 3-D view (src/look.js merges them into its tables; the ids never
// overlap the other biomes' ids). Pure data, importable in Node. Rendering, not model: nothing here feeds the simulation. Same pattern as src/desert/appearance.js:
// look.js imports this module, so it must not import look.js. Every proportion, colour and length is illustrative (typical adult appearance from general natural
// history), not measured.
//
// Figures (tools/blender/gpf_figures.py, section 'Mangrove figures') are in src/models/. Units are body lengths; `len` (m) maps them to metres.
// Plans: the five crabs use the closest existing plan, 'lobster' (a walking figure with LEG_* tags); their `len` is the CARAPACE WIDTH (the figure's unit), and
// their claws are tagged WING_L / WING_R (pivoted at the shoulder) so the look builder can raise and wave them; the look builder still needs a sideways crab
// gait and the poses freeze / home / mouth / down / wave. The crocodile is 'quadruped' (len is nose to tail tip; its 'ambush' pose must sink it so only the
// eyes and nostrils, the highest points of the head, show). The rakali is 'rodent' (len is nose to tail tip). Fish (including the mudskipper, whose pectoral
// fins are LEG_FL / LEG_FR) are 'fish'. Birds that fly have a ground (perched) and a 'flight' figure; `len` is bill to tail tip, `span` the wingspan.
import { ID } from './ids.js';
import { ORANGE_FIDDLER_CRAB } from '../models/orange-fiddler-crab.js';
import { SAND_FIDDLER_CRAB } from '../models/sand-fiddler-crab.js';
import { SOLDIER_CRAB } from '../models/soldier-crab.js';
import { MANGROVE_TREE_CRAB } from '../models/mangrove-tree-crab.js';
import { GIANT_MUD_CRAB } from '../models/giant-mud-crab.js';
import { MUDSKIPPER } from '../models/mudskipper.js';
import { JUVENILE_MULLET } from '../models/juvenile-mullet.js';
import { TOADFISH } from '../models/toadfish.js';
import { MANGROVE_JACK } from '../models/mangrove-jack.js';
import { BARRAMUNDI } from '../models/barramundi.js';
import { SALTWATER_CROCODILE } from '../models/saltwater-crocodile.js';
import { RAKALI } from '../models/rakali.js';
import { AUSTRALIAN_PELICAN_GROUND } from '../models/australian-pelican-ground.js';
import { AUSTRALIAN_PELICAN_FLIGHT } from '../models/australian-pelican-flight.js';
import { GULL_BILLED_TERN_GROUND } from '../models/gull-billed-tern-ground.js';
import { GULL_BILLED_TERN_FLIGHT } from '../models/gull-billed-tern-flight.js';
import { WHIMBREL_GROUND } from '../models/whimbrel-ground.js';
import { WHIMBREL_FLIGHT } from '../models/whimbrel-flight.js';
import { EASTERN_GREAT_EGRET_GROUND } from '../models/eastern-great-egret-ground.js';
import { EASTERN_GREAT_EGRET_FLIGHT } from '../models/eastern-great-egret-flight.js';
import { STRIATED_HERON_GROUND } from '../models/striated-heron-ground.js';
import { STRIATED_HERON_FLIGHT } from '../models/striated-heron-flight.js';
import { COLLARED_KINGFISHER_PERCH } from '../models/collared-kingfisher-perch.js';
import { COLLARED_KINGFISHER_FLIGHT } from '../models/collared-kingfisher-flight.js';
import { BRAHMINY_KITE_PERCH } from '../models/brahminy-kite-perch.js';
import { BRAHMINY_KITE_FLIGHT } from '../models/brahminy-kite-flight.js';
import { WHITE_BELLIED_SEA_EAGLE_PERCH } from '../models/white-bellied-sea-eagle-perch.js';
import { WHITE_BELLIED_SEA_EAGLE_FLIGHT } from '../models/white-bellied-sea-eagle-flight.js';

/** APPEARANCE entries in look.js shapes ('lobster'/'fish' as the reef and river entries, 'quadruped', 'rodent', 'bird', 'raptor' as src/desert/appearance.js). */
export const APPEARANCE = Object.freeze({
  [ID.FIDDLER]: { plan: 'lobster', len: 0.028, c: { body: 0x5b7188, dark: 0x1f2a38, belly: 0x9fb4c8, accent: 0xff6a10 } }, // blue-grey carapace, one huge orange major claw (male)
  [ID.SAND_FIDDLER]: { plan: 'lobster', len: 0.02, c: { body: 0xcbb998, dark: 0x8a7a62, belly: 0xe6dcc4, accent: 0xf2e6a8 } }, // small, pale sandy, white-yellow claw
  [ID.SOLDIER_CRAB]: { plan: 'lobster', len: 0.025, c: { body: 0x6cb6e8, dark: 0x7a3fa8, belly: 0xcbe9fa, accent: 0xe8ecf4 } }, // sky-blue globe, purple-jointed legs
  [ID.TREE_CRAB]: { plan: 'lobster', len: 0.035, c: { body: 0x4a2c3c, dark: 0x2a1a22, belly: 0x5a3a44, accent: 0xd0281c } }, // square dark purple-brown, red claws
  [ID.MUD_CRAB]: { plan: 'lobster', len: 0.18, c: { body: 0x4a5a30, dark: 0x2a3418, belly: 0x7a7a48, accent: 0xc8a070 } }, // dark olive-green, two heavy claws
  [ID.MUDSKIPPER]: { plan: 'fish', len: 0.12, depth: 0.2, width: 0.17, tail: 'round', tailH: 0.2, eye: 0.036, snout: 0.0,
    pat: [{ k: 'back', c: 'dark' }], c: { body: 0x9a9484, dark: 0x5a5648, belly: 0xcfc8b0, fin: 0x5a5648, accent: 0x3a9cf0 } }, // blotched grey-brown, blue spots, bulging eyes
  [ID.MULLET]: { plan: 'fish', len: 0.1, depth: 0.2, width: 0.13, tail: 'fork', tailH: 0.28, eye: 0.03, snout: 0.01,
    pat: [{ k: 'back', c: 'dark' }], c: { body: 0xc4ced4, dark: 0x5a7488, belly: 0xf0f2f0, fin: 0xb6c0c4, accent: 0x7a8e9a } }, // steel-blue back, silver flanks
  [ID.TOADFISH]: { plan: 'fish', len: 0.15, depth: 0.5, width: 0.44, tail: 'round', tailH: 0.3, eye: 0.045, snout: 0.0,
    pat: [{ k: 'back', c: 'dark' }], c: { body: 0xb4ab76, dark: 0x4a4628, belly: 0xf4f2e8, fin: 0xa8a070, accent: 0x2e2a18 } }, // rotund puffer, mottled olive, white belly
  [ID.JACK]: { plan: 'fish', len: 0.5, depth: 0.3, width: 0.13, tail: 'fork', tailH: 0.28, eye: 0.036, snout: 0.02,
    pat: [{ k: 'back', c: 'dark' }], c: { body: 0xc4603a, dark: 0x8c3c24, belly: 0xe8b49a, fin: 0xa8402a, accent: 0xd8a030 } }, // red-bronze snapper
  [ID.BARRAMUNDI]: { plan: 'fish', len: 0.8, depth: 0.27, width: 0.13, tail: 'round', tailH: 0.28, eye: 0.032, snout: 0.03,
    pat: [{ k: 'back', c: 'dark' }], c: { body: 0xc2c8c0, dark: 0x6a7460, belly: 0xf0f0ea, fin: 0x68705c, accent: 0xd8503c } }, // silver, concave forehead, rounded tail
  [ID.CROCODILE]: { plan: 'quadruped', len: 4.0, legH: 0.06, bodyH: 0.12, bodyW: 0.18, head: 0.27, hump: 0, tail: 0.4, ears: 0, snout: 0.2, c: { body: 0x4e5238, dark: 0x2a2c1c, legs: 0x4e5238, belly: 0xd8cf9c } }, // long snout, splayed legs, dark olive-grey
  [ID.WATER_RAT]: { plan: 'rodent', len: 0.6, c: { body: 0x4a3624, dark: 0x30241a, belly: 0xd88420 } }, // dark brown, orange belly, white tail tip (the tail is half the length)
  [ID.PELICAN]: { plan: 'bird', len: 1.6, span: 2.5, legH: 0.22, upright: 0.6, c: { body: 0xf4f2ec, dark: 0x1c1c20, belly: 0xf4f2ec, bill: 0xe8c0a4 } }, // white, black wings, huge pink bill
  [ID.TERN]: { plan: 'bird', len: 0.38, span: 1.0, legH: 0.12, upright: 0.3, c: { body: 0xb8bcc0, dark: 0x16161a, belly: 0xf4f4f0, bill: 0x16161a } }, // slim white, black cap, thick black bill
  [ID.WHIMBREL]: { plan: 'bird', len: 0.43, span: 0.8, legH: 0.3, upright: 0.3, c: { body: 0x8c7458, dark: 0x3a2c20, belly: 0xe8dcc8, bill: 0x3a2c28 } }, // streaked brown, long decurved bill
  [ID.EGRET]: { plan: 'bird', len: 0.95, span: 1.4, legH: 0.55, upright: 0.9, c: { body: 0xf6f6f2, dark: 0x24241c, belly: 0xf6f6f2, bill: 0xe8c428 } }, // all white, long neck, yellow bill
  [ID.HERON]: { plan: 'bird', len: 0.45, span: 0.65, legH: 0.15, upright: 0.4, c: { body: 0x4e6458, dark: 0x14161a, belly: 0xb4b8aa, bill: 0x2a2a24 } }, // dark grey-green, crouched, short legs
  [ID.KINGFISHER]: { plan: 'bird', len: 0.25, span: 0.5, legH: 0.06, upright: 0.5, c: { body: 0x1f8a8c, dark: 0x14161a, belly: 0xf6f4ee, bill: 0x20201e } }, // blue-green, white collar and underparts, big bill
  [ID.KITE]: { plan: 'raptor', len: 0.5, span: 1.2, c: { body: 0x8a3a1e, dark: 0x1c1816, belly: 0x7a3218, tail: 0x7a3218, bill: 0x8a8478, nape: 0xf4f2ec } }, // chestnut, white head and breast
  [ID.SEA_EAGLE]: { plan: 'raptor', len: 0.8, span: 2.0, c: { body: 0x7c848c, dark: 0x1c2024, belly: 0xf6f4f0, tail: 0xe8eaec, bill: 0x3c4044, nape: 0xf4f2ec } }, // white head and underparts, grey back, wedge tail
});

/** Sculpted figures by species and pose, as look.js MODELS: `ground` is the standing (birds: perched; crabs, fish and the rest: the one figure) figure, `flight` the flying one. */
export const MANGROVE_MODELS = Object.freeze({
  [ID.FIDDLER]: { ground: ORANGE_FIDDLER_CRAB },
  [ID.SAND_FIDDLER]: { ground: SAND_FIDDLER_CRAB },
  [ID.SOLDIER_CRAB]: { ground: SOLDIER_CRAB },
  [ID.TREE_CRAB]: { ground: MANGROVE_TREE_CRAB },
  [ID.MUD_CRAB]: { ground: GIANT_MUD_CRAB },
  [ID.MUDSKIPPER]: { ground: MUDSKIPPER },
  [ID.MULLET]: { ground: JUVENILE_MULLET },
  [ID.TOADFISH]: { ground: TOADFISH },
  [ID.JACK]: { ground: MANGROVE_JACK },
  [ID.BARRAMUNDI]: { ground: BARRAMUNDI },
  [ID.CROCODILE]: { ground: SALTWATER_CROCODILE },
  [ID.WATER_RAT]: { ground: RAKALI },
  [ID.PELICAN]: { ground: AUSTRALIAN_PELICAN_GROUND, flight: AUSTRALIAN_PELICAN_FLIGHT },
  [ID.TERN]: { ground: GULL_BILLED_TERN_GROUND, flight: GULL_BILLED_TERN_FLIGHT },
  [ID.WHIMBREL]: { ground: WHIMBREL_GROUND, flight: WHIMBREL_FLIGHT },
  [ID.EGRET]: { ground: EASTERN_GREAT_EGRET_GROUND, flight: EASTERN_GREAT_EGRET_FLIGHT },
  [ID.HERON]: { ground: STRIATED_HERON_GROUND, flight: STRIATED_HERON_FLIGHT },
  [ID.KINGFISHER]: { ground: COLLARED_KINGFISHER_PERCH, flight: COLLARED_KINGFISHER_FLIGHT },
  [ID.KITE]: { ground: BRAHMINY_KITE_PERCH, flight: BRAHMINY_KITE_FLIGHT },
  [ID.SEA_EAGLE]: { ground: WHITE_BELLIED_SEA_EAGLE_PERCH, flight: WHITE_BELLIED_SEA_EAGLE_FLIGHT },
});
