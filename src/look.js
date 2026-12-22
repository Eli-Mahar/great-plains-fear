// Great Plains Fear Model: "natural" look for the 3-D view (Upgrade 1). Pure data and helpers, node-testable;
// buildBodyGeometry() takes three.js as an argument so nothing here touches the DOM or a global.
// Everything in this file is rendering, not model: colours, body proportions and sizes are `illustrative`
// (typical adult proportions from general natural history, not measured), and none of it feeds the simulation.
import { Cover, hash2 } from './contracts.js';
import * as SAV from './savanna/tables.js';
import * as SCENE from './savanna/scene.js';
import * as REEF_SCENE from './reef/scene.js';
import { APPEARANCE as REEF_APPEARANCE, REEF_PLANS } from './reef/appearance.js';
import { APPEARANCE as ARC_APPEARANCE, MODELS as ARC_MODELS, POSE_SP as ARC_POSE, arcticPose } from './arctic/appearance.js';
import { AMZ_DEPTH_APPEARANCE, AMZ_DEPTH_MODELS, AMZ_DEPTH_POSE, amazonPose } from './amazon/appearance.js';
import * as REEF_TABLES from './reef/tables.js';
import * as AMZ_TABLES from './amazon/tables.js';
import * as AMZ_SCENE from './amazon/scene.js';
import * as ARC_TABLES from './arctic/tables.js';
import * as ARC_SCENE from './arctic/scene.js';
import * as RIV_SCENE from './river/scene.js';
import * as DES_SCENE from './desert/scene.js';
import { APPEARANCE as RIV_APPEARANCE, RIVER_MODELS as RIV_MODELS } from './river/appearance.js';
import { APPEARANCE as DES_APPEARANCE, DESERT_MODELS as DES_MODELS } from './desert/appearance.js';
import * as MG_SCENE from './mangrove/scene.js';
import * as TE_SCENE from './topend/scene.js';
import { APPEARANCE as TE_APPEARANCE } from './topend/appearance.js';
// Top End figures (22 species; src/models/, tools/blender/gpf_figures.py): birds have flight and perch or ground figures
import { PALE_FIELD_RAT } from './models/pale-field-rat.js';
import { DELICATE_MOUSE } from './models/delicate-mouse.js';
import { GRASSLAND_MELOMYS } from './models/grassland-melomys.js';
import { NORTHERN_BROWN_BANDICOOT } from './models/northern-brown-bandicoot.js';
import { NORTHERN_QUOLL } from './models/northern-quoll.js';
import { FRILL_NECKED_LIZARD } from './models/frill-necked-lizard.js';
import { FRILL_NECKED_LIZARD_DISPLAY } from './models/frill-necked-lizard-display.js'; // open frill, drawn in the 'frill' pose
import { AGILE_WALLABY } from './models/agile-wallaby.js';
import { ANTILOPINE_WALLAROO } from './models/antilopine-wallaroo.js';
import { DINGO } from './models/dingo.js';
import { FERAL_CAT } from './models/feral-cat.js';
import { MULGA_SNAKE } from './models/mulga-snake.js';
import { YELLOW_SPOTTED_MONITOR } from './models/yellow-spotted-monitor.js';
import { BLACK_KITE_FLIGHT } from './models/black-kite-flight.js';
import { BLACK_KITE_PERCH } from './models/black-kite-perch.js';
import { WHISTLING_KITE_FLIGHT } from './models/whistling-kite-flight.js';
import { WHISTLING_KITE_PERCH } from './models/whistling-kite-perch.js';
import { BROWN_FALCON_FLIGHT } from './models/brown-falcon-flight.js';
import { BROWN_FALCON_PERCH } from './models/brown-falcon-perch.js';
import { WEDGE_TAILED_EAGLE_FLIGHT } from './models/wedge-tailed-eagle-flight.js';
import { WEDGE_TAILED_EAGLE_PERCH } from './models/wedge-tailed-eagle-perch.js';
import { BLUE_WINGED_KOOKABURRA_FLIGHT } from './models/blue-winged-kookaburra-flight.js';
import { BLUE_WINGED_KOOKABURRA_PERCH } from './models/blue-winged-kookaburra-perch.js';
import { SILVER_CROWNED_FRIARBIRD_FLIGHT } from './models/silver-crowned-friarbird-flight.js';
import { SILVER_CROWNED_FRIARBIRD_PERCH } from './models/silver-crowned-friarbird-perch.js';
import { MAGPIE_LARK_FLIGHT } from './models/magpie-lark-flight.js';
import { MAGPIE_LARK_PERCH } from './models/magpie-lark-perch.js';
import { PARTRIDGE_PIGEON_FLIGHT } from './models/partridge-pigeon-flight.js';
import { PARTRIDGE_PIGEON_GROUND } from './models/partridge-pigeon-ground.js';
import { BROWN_QUAIL_FLIGHT } from './models/brown-quail-flight.js';
import { BROWN_QUAIL_GROUND } from './models/brown-quail-ground.js';
import { BUSH_STONE_CURLEW_FLIGHT } from './models/bush-stone-curlew-flight.js';
import { BUSH_STONE_CURLEW_GROUND } from './models/bush-stone-curlew-ground.js';
import { APPEARANCE as MG_APPEARANCE, MANGROVE_MODELS as MG_MODELS } from './mangrove/appearance.js';
import { ID as RID } from './river/ids.js';
import { DUSKY_THROATED_ANTSHRIKE_GROUND } from './models/dusky-throated-antshrike-ground.js';
import { DUSKY_THROATED_ANTSHRIKE_FLIGHT } from './models/dusky-throated-antshrike-flight.js';
import { BLUISH_SLATE_ANTSHRIKE_GROUND } from './models/bluish-slate-antshrike-ground.js';
import { BLUISH_SLATE_ANTSHRIKE_FLIGHT } from './models/bluish-slate-antshrike-flight.js';
import { LONG_WINGED_ANTWREN_GROUND } from './models/long-winged-antwren-ground.js';
import { LONG_WINGED_ANTWREN_FLIGHT } from './models/long-winged-antwren-flight.js';
import { WHITE_FLANKED_ANTWREN_GROUND } from './models/white-flanked-antwren-ground.js';
import { WHITE_FLANKED_ANTWREN_FLIGHT } from './models/white-flanked-antwren-flight.js';
import { NUNBIRD_GROUND } from './models/nunbird-ground.js';
import { NUNBIRD_FLIGHT } from './models/nunbird-flight.js';
import { SADDLEBACK_TAMARIN } from './models/saddleback-tamarin.js';
import { SADDLEBACK_TAMARIN_LEAP } from './models/saddleback-tamarin-leap.js';
import { BICOLORED_HAWK_FLIGHT } from './models/bicolored-hawk-flight.js';
import { BICOLORED_HAWK_PERCH } from './models/bicolored-hawk-perch.js';
import { reefParts } from './reef/figures.js';
import { BIOME } from './biome.js';
import { BISON } from './models/bison.js';
import { PRONGHORN } from './models/pronghorn.js';
import { COYOTE } from './models/coyote.js';
import { PRAIRIE_DOG } from './models/prairie-dog.js';
import { EAGLE_FLIGHT } from './models/golden-eagle-flight.js';
import { EAGLE_PERCH } from './models/golden-eagle-perch.js';
import { SWIFT_FOX } from './models/swift-fox.js';
import { FERRUGINOUS_FLIGHT } from './models/ferruginous-hawk-flight.js';
import { FERRUGINOUS_PERCH } from './models/ferruginous-hawk-perch.js';
import { REDTAIL_FLIGHT } from './models/red-tailed-hawk-flight.js';
import { REDTAIL_PERCH } from './models/red-tailed-hawk-perch.js';
import { MEADOWLARK_GROUND } from './models/western-meadowlark-ground.js';
import { MEADOWLARK_FLIGHT } from './models/western-meadowlark-flight.js';
import { HORNED_LARK_GROUND } from './models/horned-lark-ground.js';
import { HORNED_LARK_FLIGHT } from './models/horned-lark-flight.js';
import { HARRIER_FLIGHT } from './models/northern-harrier-flight.js';
import { HARRIER_PERCH } from './models/northern-harrier-perch.js';
import { FALCON_FLIGHT } from './models/prairie-falcon-flight.js';
import { FALCON_PERCH } from './models/prairie-falcon-perch.js';
import { SPARROW_GROUND } from './models/grasshopper-sparrow-ground.js';
import { SPARROW_FLIGHT } from './models/grasshopper-sparrow-flight.js';
import { PLOVER_GROUND } from './models/mountain-plover-ground.js';
import { PLOVER_FLIGHT } from './models/mountain-plover-flight.js';
import { SHRIKE_GROUND } from './models/loggerhead-shrike-ground.js';
import { SHRIKE_FLIGHT } from './models/loggerhead-shrike-flight.js';
import { BURROWING_OWL_GROUND } from './models/burrowing-owl-ground.js';
import { BURROWING_OWL_FLIGHT } from './models/burrowing-owl-flight.js';
import { BADGER } from './models/american-badger.js';
import { FERRET } from './models/black-footed-ferret.js';
import { GROUND_SQUIRREL } from './models/thirteen-lined-ground-squirrel.js';
import { RATTLESNAKE } from './models/prairie-rattlesnake.js';
import { RATTLESNAKE_COIL } from './models/prairie-rattlesnake-coil.js';
import { AFRICAN_BUFFALO } from './models/african-buffalo.js';
import { IMPALA } from './models/impala.js';
import { BLACK_BACKED_JACKAL } from './models/black-backed-jackal.js';
import { BAT_EARED_FOX } from './models/bat-eared-fox.js';
import { HONEY_BADGER } from './models/honey-badger.js';
import { STRIPED_POLECAT } from './models/striped-polecat.js';
import { MEERKAT } from './models/meerkat.js';
import { CAPE_GROUND_SQUIRREL } from './models/cape-ground-squirrel.js';
import { PUFF_ADDER } from './models/puff-adder.js';
import { MARTIAL_EAGLE_FLIGHT } from './models/martial-eagle-flight.js';
import { MARTIAL_EAGLE_PERCH } from './models/martial-eagle-perch.js';
import { TAWNY_EAGLE_FLIGHT } from './models/tawny-eagle-flight.js';
import { TAWNY_EAGLE_PERCH } from './models/tawny-eagle-perch.js';
import { AUGUR_BUZZARD_FLIGHT } from './models/augur-buzzard-flight.js';
import { AUGUR_BUZZARD_PERCH } from './models/augur-buzzard-perch.js';
import { PALLID_HARRIER_FLIGHT } from './models/pallid-harrier-flight.js';
import { PALLID_HARRIER_PERCH } from './models/pallid-harrier-perch.js';
import { LANNER_FALCON_FLIGHT } from './models/lanner-falcon-flight.js';
import { LANNER_FALCON_PERCH } from './models/lanner-falcon-perch.js';
import { RUFOUS_NAPED_LARK_GROUND } from './models/rufous-naped-lark-ground.js';
import { RUFOUS_NAPED_LARK_FLIGHT } from './models/rufous-naped-lark-flight.js';
import { ZITTING_CISTICOLA_GROUND } from './models/zitting-cisticola-ground.js';
import { ZITTING_CISTICOLA_FLIGHT } from './models/zitting-cisticola-flight.js';
import { RED_CAPPED_LARK_GROUND } from './models/red-capped-lark-ground.js';
import { RED_CAPPED_LARK_FLIGHT } from './models/red-capped-lark-flight.js';
import { CROWNED_LAPWING_GROUND } from './models/crowned-lapwing-ground.js';
import { CROWNED_LAPWING_FLIGHT } from './models/crowned-lapwing-flight.js';
import { SOUTHERN_FISCAL_GROUND } from './models/southern-fiscal-ground.js';
import { SOUTHERN_FISCAL_FLIGHT } from './models/southern-fiscal-flight.js';
import { ANT_EATING_CHAT_GROUND } from './models/ant-eating-chat-ground.js';
import { ANT_EATING_CHAT_FLIGHT } from './models/ant-eating-chat-flight.js';

import { BICOLOR_DAMSELFISH } from './models/bicolor-damselfish.js';
import { BLUE_CHROMIS } from './models/blue-chromis.js';
import { BLUEHEAD_WRASSE } from './models/bluehead-wrasse.js';
import { FRENCH_GRUNT } from './models/french-grunt.js';
import { STOPLIGHT_PARROTFISH } from './models/stoplight-parrotfish.js';
import { BLUE_TANG } from './models/blue-tang.js';
import { LONGSPINE_SQUIRRELFISH } from './models/longspine-squirrelfish.js';
import { YELLOWHEAD_JAWFISH } from './models/yellowhead-jawfish.js';
import { CARIBBEAN_SPINY_LOBSTER } from './models/caribbean-spiny-lobster.js';
import { SHARKNOSE_GOBY } from './models/sharknose-goby.js';
import { YELLOWTAIL_SNAPPER } from './models/yellowtail-snapper.js';
import { BAR_JACK } from './models/bar-jack.js';
import { GRAYSBY } from './models/graysby.js';
import { TRUMPETFISH } from './models/trumpetfish.js';
import { RED_LIONFISH } from './models/red-lionfish.js';
import { GREEN_MORAY } from './models/green-moray.js';
import { NASSAU_GROUPER } from './models/nassau-grouper.js';
import { GREAT_BARRACUDA } from './models/great-barracuda.js';
import { CARIBBEAN_REEF_SHARK } from './models/caribbean-reef-shark.js';
import { NURSE_SHARK } from './models/nurse-shark.js';
import { SOUTHERN_STINGRAY } from './models/southern-stingray.js';
import { BOTTLENOSE_DOLPHIN } from './models/bottlenose-dolphin.js';

// ---------- ground colours (late-summer mixed-grass prairie; illustrative) ----------
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const PLAINS_COVER_COLOR = Object.freeze({
  [Cover.SHORTGRASS]: hex(0x9d9763), // blue grama / buffalograss sward, grey-olive
  [Cover.MIXEDGRASS]: hex(0x8f8a52), // western wheatgrass and needlegrasses, olive-tan
  [Cover.TALLGRASS_SWALE]: hex(0x7c864a), // moister swale, a little greener
  [Cover.COLONY_CLIPPED]: hex(0xa79a6c), // clipped sward with bare soil showing
  [Cover.MOUND]: hex(0xb9a07a), // bare subsoil
  [Cover.WALLOW]: hex(0x86735a), // bare compacted soil
  [Cover.SHRUB]: hex(0x7d8660), // under sagebrush / snowberry
  [Cover.RIPARIAN_TREE]: hex(0x5d6b3a), // shaded floodplain grass
  [Cover.WATER]: hex(0x4c6870),
  [Cover.SNAG]: hex(0x857a58),
  [Cover.ROCK]: hex(0xc8b89c), // pale badlands clay
});
/** Ground colours for this biome: the savanna reading of each cover where src/savanna/tables.js gives one. */
export const COVER_COLOR = BIOME === 'savanna' ? Object.freeze({ ...PLAINS_COVER_COLOR, ...SAV.COVER_COLOR, ...SCENE.COVER_COLOR })
  : BIOME === 'reef' ? Object.freeze({ ...PLAINS_COVER_COLOR, ...REEF_TABLES.COVER_COLOR, ...REEF_SCENE.COVER_COLOR }) : BIOME === 'amazon' ? Object.freeze({ ...PLAINS_COVER_COLOR, ...AMZ_TABLES.COVER_COLOR }) : BIOME === 'arctic' ? Object.freeze({ ...PLAINS_COVER_COLOR, ...ARC_TABLES.COVER_COLOR }) : BIOME === 'river' ? Object.freeze({ ...PLAINS_COVER_COLOR, ...RIV_SCENE.COVER_COLOR }) : BIOME === 'desert' ? Object.freeze({ ...PLAINS_COVER_COLOR, ...DES_SCENE.COVER_COLOR }) : BIOME === 'topend' ? Object.freeze({ ...PLAINS_COVER_COLOR, ...TE_SCENE.COVER_COLOR }) : BIOME === 'mangrove' ? Object.freeze({ ...PLAINS_COVER_COLOR, ...MG_SCENE.COVER_COLOR }) : PLAINS_COVER_COLOR; // amazon: litter, understory and crown greens (src/amazon/tables.js); reef: carbonate sand, seagrass, coral rock

/** Smooth value noise in [0, 1): hash lattice at `cell` metres, bilinear with a smoothstep, so no blocky squares. */
export function valueNoise(x, y, cell, seed) {
  const fx = x / cell, fy = y / cell;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  let tx = fx - ix, ty = fy - iy;
  tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

/** Natural ground colour for a sample at (x, y): cover colour, smooth mottling at 3 m and 25 m, clay banding on bare rock. */
export function naturalColor(s, x = 0, y = 0) {
  const base = COVER_COLOR[s.cover] || COVER_COLOR[Cover.MIXEDGRASS];
  const n = valueNoise(x, y, 3, 77) - 0.5; // fine mottling
  const m = valueNoise(x, y, 25, 78) - 0.5; // broad patches
  let f = 1 + 0.08 * n + 0.1 * m;
  if (s.cover === Cover.ROCK) f *= 0.92 + 0.1 * Math.sin((s.dtm || 0) * 2.3); // sediment bands follow elevation
  return [Math.min(1, base[0] * f), Math.min(1, base[1] * f), Math.min(1, base[2] * f)];
}

/** Grass tuft height (m, real, not exaggerated) and colour for a sample, or null where no grass grows. */
export function grassFor(s) {
  if (BIOME === 'reef') return REEF_SCENE.grassSpec(s.cover, s.veg); // seagrass blades in the mixed and dense seagrass beds, none on sand, halo or coral
  if (BIOME === 'topend') return TE_SCENE.grassSpec(s.cover, s.veg, s); // tall cured sorghum, spinifex on the sandstone, green flush on old scars, nothing on burning and fresh black ground
  if (BIOME === 'mangrove') return MG_SCENE.grassSpec(s.cover, s.veg, s); // samphire and seedlings on the back-mangrove floor and pan edge, bare mud elsewhere
  if (BIOME === 'desert') return DES_SCENE.grassSpec(s.cover, s.veg, s); // sparse bunchgrass tufts and bare ground, never a prairie sward
  if (BIOME === 'river') return RIV_SCENE.grassSpec(s.cover, s.veg, s); // marsh emergents, backwater weed, sparse floodplain ferns and sedge
  if (BIOME === 'arctic') return ARC_SCENE.grassSpec(s.cover, s.veg, s); // sedge tufts in the wet meadows, low tussock and dwarf willow on mesic ground, none on ridges and gravel
  if (BIOME === 'amazon') return AMZ_SCENE.grassSpec(s.cover, s.veg, s); // sparse ferns, seedlings and broad-leaved herbs on the forest floor, no grass
  if (BIOME === 'savanna') return SCENE.grassSpec(s.cover, s.veg); // dry-season straw-gold grass, taller in the mixed-grass and swale covers
  switch (s.cover) {
    case Cover.SHORTGRASS: return { h: Math.min(0.2, Math.max(0.08, s.veg)), color: hex(0xa7a26c) };
    case Cover.MIXEDGRASS: return { h: Math.min(0.7, Math.max(0.25, s.veg)), color: hex(0xb3a765) };
    case Cover.TALLGRASS_SWALE: return { h: Math.min(1.4, Math.max(0.6, s.veg)), color: hex(0x8a9a4c) };
    case Cover.COLONY_CLIPPED: return { h: 0.06, color: hex(0xa89f70) };
    case Cover.SHRUB: return { h: 0.3, color: hex(0x9a9a62) };
    case Cover.RIPARIAN_TREE: return { h: 0.5, color: hex(0x6f8045) };
    default: return null; // mound, wallow, water, snag, rock: bare
  }
}

// ---------- species appearance (illustrative proportions and colours) ----------
// len: body length in metres (nose to rump; birds bill to tail tip; snake total length). plan: body plan builder.
// c: part colours. Values are typical adult appearance, hand-set for recognisability.
export const APPEARANCE = Object.freeze({
  'american-bison': { plan: 'quadruped', len: 3.0, legH: 0.55, bodyH: 0.5, bodyW: 0.36, head: 0.26, hump: 0.3, tail: 0.25, ears: 0, c: { body: 0x5a4230, dark: 0x33261b, legs: 0x2e2218, belly: 0x4a3626 } },
  pronghorn: { plan: 'quadruped', len: 1.4, legH: 0.62, bodyH: 0.36, bodyW: 0.26, head: 0.2, hump: 0, tail: 0.06, ears: 0.08, c: { body: 0xc48d52, dark: 0x2b2420, legs: 0xc9a476, belly: 0xf0e8da } },
  coyote: { plan: 'quadruped', len: 1.0, legH: 0.45, bodyH: 0.3, bodyW: 0.22, head: 0.2, hump: 0, tail: 0.38, ears: 0.1, snout: 0.12, c: { body: 0x9a8468, dark: 0x5f5242, legs: 0xb09274, belly: 0xdccdb2 } },
  'swift-fox': { plan: 'quadruped', len: 0.55, legH: 0.38, bodyH: 0.3, bodyW: 0.22, head: 0.22, hump: 0, tail: 0.5, ears: 0.14, snout: 0.12, c: { body: 0xc9a16c, dark: 0x2a2420, legs: 0xc59a66, belly: 0xefe4cf } },
  'american-badger': { plan: 'quadruped', len: 0.7, legH: 0.14, bodyH: 0.26, bodyW: 0.42, head: 0.2, hump: 0, tail: 0.15, ears: 0.04, snout: 0.08, c: { body: 0x8a8174, dark: 0x2c2926, legs: 0x2c2926, belly: 0xf0ece4 } },
  'black-footed-ferret': { plan: 'quadruped', len: 0.5, legH: 0.1, bodyH: 0.18, bodyW: 0.16, head: 0.16, hump: 0, tail: 0.3, ears: 0.05, snout: 0.05, c: { body: 0xdcc79c, dark: 0x2a2420, legs: 0x2a2420, belly: 0xe8dcc0 } },
  'black-tailed-prairie-dog': { plan: 'rodent', len: 0.36, c: { body: 0xb88c5a, dark: 0x4a3a2a, belly: 0xd9bf94 } },
  'thirteen-lined-ground-squirrel': { plan: 'rodent', len: 0.22, c: { body: 0x9a7a52, dark: 0x3e3226, belly: 0xd6c3a0 } },
  'prairie-rattlesnake': { plan: 'snake', len: 1.0, c: { body: 0xa39468, dark: 0x5e5238, belly: 0xd8cca8 } },
  'western-meadowlark': { plan: 'bird', len: 0.24, legH: 0.18, upright: 0.2, c: { body: 0x8a6c47, dark: 0x2a2420, belly: 0xe8c42c, bill: 0x6f6a60 } },
  'grasshopper-sparrow': { plan: 'bird', len: 0.12, legH: 0.12, upright: 0.15, c: { body: 0x9a805c, dark: 0x5a4a36, belly: 0xe2d4b0, bill: 0x8a8070 } },
  'horned-lark': { plan: 'bird', len: 0.18, legH: 0.12, upright: 0.15, c: { body: 0xa98e6c, dark: 0x1e1a18, belly: 0xefe6cc, bill: 0x3a3632 } },
  'mountain-plover': { plan: 'bird', len: 0.21, legH: 0.3, upright: 0.1, c: { body: 0xb49a78, dark: 0x3a3028, belly: 0xf2ece0, bill: 0x2a2624 } },
  'loggerhead-shrike': { plan: 'bird', len: 0.22, legH: 0.12, upright: 0.35, c: { body: 0x9a9b98, dark: 0x1c1c1c, belly: 0xefefea, bill: 0x1c1c1c } },
  'burrowing-owl': { plan: 'bird', len: 0.24, legH: 0.45, upright: 0.8, owl: true, c: { body: 0x9a7a55, dark: 0x5e4a34, belly: 0xe2d2b2, bill: 0xc9c09a } },
  'red-tailed-hawk': { plan: 'raptor', len: 0.55, span: 1.25, c: { body: 0x7a5236, dark: 0x4a3222, belly: 0xe6dccb, tail: 0xb0552a, bill: 0x2a2624 } },
  'ferruginous-hawk': { plan: 'raptor', len: 0.6, span: 1.4, c: { body: 0xa05a32, dark: 0x6a4028, belly: 0xf2ece2, tail: 0xe8dfcf, bill: 0x2a2624 } },
  'golden-eagle': { plan: 'raptor', len: 0.85, span: 2.05, c: { body: 0x4a3322, dark: 0x2e2016, belly: 0x5a3e28, tail: 0x3e2c1e, bill: 0x2a2624, nape: 0xb8893e } },
  'northern-harrier': { plan: 'raptor', len: 0.48, span: 1.1, c: { body: 0x9ea2a4, dark: 0x2a2a2a, belly: 0xefefea, tail: 0x9a9a98, bill: 0x2a2624 } },
  'prairie-falcon': { plan: 'raptor', len: 0.42, span: 1.0, c: { body: 0x9a8062, dark: 0x5a4a3a, belly: 0xefe6d6, tail: 0x9a8062, bill: 0x2a2624 } },
  ...SAV.APPEARANCE, // savanna entries (src/savanna/tables.js); ids never overlap
  // amazon (src/amazon/): Blender figures in src/models/; these are the body-plan fallbacks and sizes. Typical adult appearance, illustrative.
  'dusky-throated-antshrike': { plan: 'bird', len: 0.14, legH: 0.1, upright: 0.3, c: { body: 0x55595c, dark: 0x2c2e30, belly: 0x6a6e70, bill: 0x1e1e1e } },
  'bluish-slate-antshrike': { plan: 'bird', len: 0.15, legH: 0.1, upright: 0.3, c: { body: 0x5c6a7a, dark: 0x1c1e22, belly: 0x76828e, bill: 0x1e1e1e } },
  'long-winged-antwren': { plan: 'bird', len: 0.1, legH: 0.08, upright: 0.2, c: { body: 0x7c8288, dark: 0x1e1e1e, belly: 0x9aa0a4, bill: 0x1e1e1e } },
  'white-flanked-antwren': { plan: 'bird', len: 0.1, legH: 0.08, upright: 0.2, c: { body: 0x2a2a2c, dark: 0x141414, belly: 0xf0f0ec, bill: 0x1e1e1e } },
  nunbird: { plan: 'bird', len: 0.28, legH: 0.1, upright: 0.45, c: { body: 0x3a3d42, dark: 0x22242a, belly: 0x4a4e54, bill: 0xe2502a } },
  'saddleback-tamarin': { plan: 'quadruped', len: 0.22, legH: 0.07, bodyH: 0.3, bodyW: 0.3, head: 0.26, hump: 0, tail: 1.4, ears: 0.03, snout: 0.03, c: { body: 0x6a4a30, dark: 0x1e1814, legs: 0x3a2a20, belly: 0x9a6a40 } },
  'bicolored-hawk': { plan: 'raptor', len: 0.38, span: 0.7, c: { body: 0x5c6670, dark: 0x30363c, belly: 0xa8aeb4, tail: 0x3a4048, bill: 0x2a2624 } },
  ...AMZ_DEPTH_APPEARANCE, // amazon depth-pass entries (src/amazon/appearance.js); ids never overlap
  ...ARC_APPEARANCE, // arctic entries (src/arctic/appearance.js); ids never overlap
  ...RIV_APPEARANCE, // upper Mississippi entries (src/river/appearance.js): fish use the reef swimmer plan; ids never overlap
  ...MG_APPEARANCE, // mangrove delta entries (src/mangrove/appearance.js); ids never overlap
  ...TE_APPEARANCE, // Top End savanna entries (src/topend/appearance.js); ids never overlap
  ...DES_APPEARANCE, // Sonoran desert entries (src/desert/appearance.js); desert-coyote reuses the plains coyote figure
  ...REEF_APPEARANCE, // reef entries (src/reef/appearance.js): fish, eel, ray, shark, dolphin and lobster body plans; ids never overlap
});

/**
 * Body-part tags for the vertex-shader animation (view3d.js): which pivot and motion each part gets.
 * Legs are front/hind and left/right (y is left); a two-legged bird uses FL and FR.
 */
export const PART = Object.freeze({ BODY: 0, LEG_FL: 1, LEG_FR: 2, LEG_HL: 3, LEG_HR: 4, WING_L: 5, WING_R: 6, TAIL: 7, HEAD: 8 });
/** Reef body plans (src/reef/appearance.js). A swimmer's tail (TAIL) beats side to side, the dolphin's flukes up and down, pectoral fins and ray margins are WING_L / WING_R. */
export const SWIM_PLANS = new Set(REEF_PLANS);

/**
 * Part list for a body plan, in body-length units: x forward (nose at +x), y left, z up, feet at z = 0.
 * Each part: { shape: 'ellipsoid'|'cone'|'cyl'|'box', p:[x,y,z] centre, s:[sx,sy,sz] half-extents (cone/cyl: radius x, radius y, half-height z),
 * r:[rx,ry,rz] Euler rotation (radians, XYZ), c: hex colour, part: PART tag, pivot:[x,y,z] joint the part turns about
 * (hip at the top of a leg, wing root, tail base, neck) }. `pose` is 'ground' or 'flight' (birds only).
 */
export function bodyParts(speciesId, pose = 'ground') {
  const A = APPEARANCE[speciesId];
  if (!A) return [{ shape: 'ellipsoid', p: [0, 0, 0.25], s: [0.5, 0.25, 0.25], r: [0, 0, 0], c: 0xcfc6b0, part: PART.BODY, pivot: [0, 0, 0.25] }];
  const c = A.c;
  const parts = [];
  const add = (shape, p, s, c2, r = [0, 0, 0], part = PART.BODY, pivot = p) => parts.push({ shape, p, s, r, c: c2, part, pivot });
  if (SWIM_PLANS.has(A.plan)) return reefParts(A, PART); // reef: fish, eel, ray, shark, dolphin, lobster (src/reef/figures.js)
  if (A.plan === 'quadruped') {
    const L = A.legH, H = A.bodyH, W = A.bodyW, hd = A.head;
    const zb = L + H / 2;
    add('ellipsoid', [0, 0, zb], [0.42, W / 2, H / 2], c.body); // torso
    add('ellipsoid', [0, 0, zb - H * 0.18], [0.36, W * 0.42, H * 0.35], c.belly); // belly shading
    if (A.hump) add('ellipsoid', [0.2, 0, zb + H * 0.2], [0.24, W * 0.5, A.hump], c.body); // bison shoulder hump
    if (A.hump) add('ellipsoid', [0.32, 0, zb], [0.18, W * 0.56, H * 0.62], c.dark); // shaggy forequarters
    const legTag = [PART.LEG_FL, PART.LEG_FR, PART.LEG_HL, PART.LEG_HR];
    [[0.3, 1], [0.3, -1], [-0.3, 1], [-0.3, -1]].forEach(([lx, ly], i) => add('cyl', [lx, ly * W * 0.3, L / 2], [0.035 + W * 0.05, 0.035 + W * 0.05, L / 2], c.legs,
      undefined, legTag[i], [lx, ly * W * 0.3, L])); // pivot: hip / shoulder at the top of the leg
    const hx = 0.46 + hd * 0.4, hz = A.hump ? zb - H * 0.25 : zb + H * 0.45; // bison carry the head low
    const neck = [0.4, 0, (zb + hz) / 2 + H * 0.1];
    add('ellipsoid', neck, [0.12, W * 0.3, H * 0.35], c.body, [0, -0.6, 0]); // neck
    const head = (shape, p, s, c2, r) => add(shape, p, s, c2, r, PART.HEAD, neck); // head parts nod about the neck
    head('ellipsoid', [hx, 0, hz], [hd * 0.55, hd * 0.38, hd * 0.4], A.hump ? c.dark : c.body); // head
    if (A.snout) head('cone', [hx + hd * 0.55 + A.snout * 0.4, 0, hz - hd * 0.1], [hd * 0.2, hd * 0.2, A.snout * 0.5], c.dark, [0, Math.PI / 2, 0]);
    if (A.ears) for (const s of [1, -1]) head('cone', [hx - hd * 0.1, s * hd * 0.22, hz + hd * 0.35 + A.ears / 2], [A.ears * 0.35, A.ears * 0.25, A.ears / 2], c.dark);
    if (speciesId === 'pronghorn') for (const s of [1, -1]) head('cone', [hx, s * hd * 0.12, hz + hd * 0.55], [0.02, 0.02, 0.07], c.dark); // horns
    if (speciesId === 'american-bison') for (const s of [1, -1]) head('cone', [hx, s * hd * 0.45, hz + hd * 0.3], [0.025, 0.025, 0.05], c.dark, [s * 0.9, 0, 0]);
    if (A.tail) add('cone', [-0.42 - A.tail * 0.4, 0, zb + H * 0.1 - A.tail * 0.25], [W * 0.14, W * 0.14, A.tail / 2], speciesId === 'swift-fox' ? c.dark : c.body, [0, -Math.PI / 2 - 0.5, 0],
      PART.TAIL, [-0.42, 0, zb + H * 0.1]); // pivot: tail root on the rump
    if (speciesId === 'american-badger') head('box', [hx + 0.02, 0, hz + hd * 0.34], [hd * 0.45, 0.02, 0.012], c.belly); // white head stripe
    return parts;
  }
  if (A.plan === 'rodent') {
    add('ellipsoid', [0, 0, 0.3], [0.42, 0.26, 0.3], c.body);
    add('ellipsoid', [0.05, 0, 0.22], [0.3, 0.2, 0.2], c.belly);
    const neck = [0.26, 0, 0.44];
    add('ellipsoid', [0.36, 0, 0.5], [0.18, 0.16, 0.16], c.body, undefined, PART.HEAD, neck); // head, raised
    add('ellipsoid', [0.5, 0, 0.47], [0.06, 0.06, 0.05], c.dark, undefined, PART.HEAD, neck); // nose
    for (const s of [1, -1]) add('ellipsoid', [0.32, s * 0.1, 0.62], [0.03, 0.02, 0.03], c.dark, undefined, PART.HEAD, neck); // ears
    add('cone', [-0.46, 0, 0.3], [0.05, 0.05, 0.12], c.dark, [0, -Math.PI / 2 - 0.4, 0], PART.TAIL, [-0.38, 0, 0.3]); // short tail
    return parts;
  }
  if (A.plan === 'snake') {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const x = 0.5 - u * 0.8;
      const y = 0.12 * Math.sin(u * Math.PI * 2.2);
      const r = 0.03 * (1 - 0.6 * Math.abs(u - 0.35));
      add('ellipsoid', [x, y, r], [0.07, r, r], i % 2 ? c.dark : c.body);
    }
    add('ellipsoid', [0.55, 0.02, 0.03], [0.05, 0.035, 0.025], c.body); // head
    return parts;
  }
  if (A.plan === 'bird') {
    const L = A.legH, up = A.upright || 0.2;
    if (pose === 'flight') {
      add('ellipsoid', [0, 0, 0], [0.38, 0.14, 0.14], c.body);
      add('ellipsoid', [0.02, 0, -0.05], [0.3, 0.1, 0.08], c.belly);
      add('ellipsoid', [0.36, 0, 0.04], [0.12, 0.1, 0.1], c.body, undefined, PART.HEAD, [0.26, 0, 0.03]);
      add('cone', [0.5, 0, 0.03], [0.03, 0.03, 0.05], c.bill, [0, Math.PI / 2, 0], PART.HEAD, [0.26, 0, 0.03]);
      for (const s of [1, -1]) add('ellipsoid', [0.02, s * 0.42, 0.02], [0.16, 0.36, 0.02], c.dark, undefined, s > 0 ? PART.WING_L : PART.WING_R, [0.02, s * 0.1, 0.02]); // pivot: wing root
      add('box', [-0.44, 0, 0], [0.12, 0.09, 0.01], c.dark, undefined, PART.TAIL, [-0.32, 0, 0]);
      return parts;
    }
    const zb = L + 0.18;
    add('ellipsoid', [0, 0, zb], [0.3, 0.16, 0.2], c.body, [0, -up, 0]);
    add('ellipsoid', [0.08, 0, zb - 0.02], [0.2, 0.13, 0.17], c.belly, [0, -up, 0]);
    const hz = zb + 0.18 + up * 0.15, hx = 0.2 - up * 0.1;
    const neck = [hx - 0.08, 0, hz - 0.1];
    add('ellipsoid', [hx, 0, hz], A.owl ? [0.16, 0.16, 0.15] : [0.12, 0.1, 0.1], c.body, undefined, PART.HEAD, neck);
    add('cone', [hx + 0.14, 0, hz - 0.02], [0.025, 0.025, A.owl ? 0.03 : 0.06], c.bill, [0, Math.PI / 2 + 0.2, 0], PART.HEAD, neck);
    if (A.owl) for (const s of [1, -1]) add('ellipsoid', [hx + 0.12, s * 0.06, hz + 0.02], [0.02, 0.035, 0.035], 0xe8d25a, undefined, PART.HEAD, neck); // yellow eyes
    add('box', [-0.34, 0, zb - 0.02 + up * 0.1], [0.14, 0.06, 0.012], c.dark, [0, 0.3 - up * 0.3, 0], PART.TAIL, [-0.2, 0, zb + up * 0.1]); // tail
    for (const s of [1, -1]) add('cyl', [0, s * 0.05, L / 2], [0.012, 0.012, L / 2], c.bill, undefined, s > 0 ? PART.LEG_FL : PART.LEG_FR, [0, s * 0.05, L]);
    return parts;
  }
  if (A.plan === 'raptor') {
    const span = (A.span || 1.2) / A.len;
    if (pose === 'flight') {
      add('ellipsoid', [0, 0, 0], [0.4, 0.12, 0.12], c.body);
      add('ellipsoid', [0.04, 0, -0.05], [0.3, 0.09, 0.07], c.belly);
      add('ellipsoid', [0.38, 0, 0.03], [0.12, 0.1, 0.1], c.nape || c.body, undefined, PART.HEAD, [0.28, 0, 0.03]);
      add('cone', [0.52, 0, 0.0], [0.035, 0.03, 0.05], c.bill, [0, Math.PI / 2 + 0.4, 0], PART.HEAD, [0.28, 0, 0.03]);
      for (const s of [1, -1]) {
        const wing = s > 0 ? PART.WING_L : PART.WING_R, root = [0.04, s * 0.1, 0.03]; // both wing pieces turn about the wing root
        add('ellipsoid', [0.04, s * span * 0.24, 0.03], [0.2, span * 0.25, 0.02], c.body, [s * -0.08, 0, 0], wing, root); // inner wing
        add('ellipsoid', [-0.02, s * span * 0.44, 0.06], [0.15, span * 0.08, 0.015], c.dark, [s * -0.14, 0, 0], wing, root); // primaries
      }
      add('box', [-0.48, 0, 0], [0.14, 0.14, 0.012], c.tail, undefined, PART.TAIL, [-0.34, 0, 0]);
      return parts;
    }
    // perched: upright, wings folded
    add('ellipsoid', [0, 0, 0.5], [0.22, 0.2, 0.36], c.body, [0, -0.25, 0]);
    add('ellipsoid', [0.08, 0, 0.45], [0.14, 0.15, 0.28], c.belly, [0, -0.25, 0]);
    add('ellipsoid', [0.1, 0, 0.9], [0.14, 0.12, 0.13], c.nape || c.body, undefined, PART.HEAD, [0.08, 0, 0.78]);
    add('cone', [0.24, 0, 0.87], [0.035, 0.03, 0.045], c.bill, [0, Math.PI / 2 + 0.5, 0], PART.HEAD, [0.08, 0, 0.78]);
    add('box', [-0.2, 0, 0.14], [0.06, 0.1, 0.2], c.tail, [0, 0.35, 0], PART.TAIL, [-0.14, 0, 0.3]);
    for (const s of [1, -1]) add('cyl', [0.04, s * 0.07, 0.07], [0.025, 0.025, 0.07], 0xd8b84a); // yellow legs
    return parts;
  }
  return parts;
}

/** Whether a bird-like animal should use its flight pose: airborne and not perched. */
/** 1.19.6: draw the coiled figure (MODELS[id].coil, pit vipers) while the snake waits (POSE.SNAKE_WAIT_STATES) and is still: below the middle
 *  of SNAKE_STILL_V, where snakePose's waiting lift is past half. A crawling snake keeps the straight figure. Pure. */
export function coilPose(speciesId, state, speedMs) {
  if (!MODELS[speciesId]?.coil || !POSE.SNAKE_WAIT_STATES.includes(state)) return false;
  return !(speedMs > (POSE.SNAKE_STILL_V[0] + POSE.SNAKE_STILL_V[1]) / 2);
}

export function flightPose(speciesId, alt, state) {
  const A = APPEARANCE[speciesId];
  if (!A) return false;
  if (A.plan !== 'bird' && A.plan !== 'raptor') return state === 'flee' && !!MODELS[speciesId]?.flight; // a fleeing tamarin leaps between branches (its 'flight' figure is the leap)
  if (state === 'perch') return false;
  return (alt || 0) > 1;
}

// ---------- gait (drives the vertex-shader animation in view3d.js) ----------
// Legs follow dynamic similarity (Alexander 1976; Alexander & Jayes 1983; RESEARCH §12): with hip height h and speed v, the
// Froude number Fr = v^2 / (g h) picks the gait (walk below 0.5, trot or canter to 2.5, gallop above) and the stride length
// lambda = 2.3 h Fr^0.3, so the stride rate is v / lambda and every species takes the stride a real animal of its size takes at
// that pace. The leg sweeps far enough either side of vertical to cover the ground the body moves while that foot is down
// (duty factor beta x lambda). Wing beats follow Pennycuick's (1990) cruising-flight prediction from mass, span and wing area.
// Rates are in sim time and scaled by the sim speed, so at 1x the feet do not slide; GAIT caps what the screen can show.
export const GAIT = Object.freeze({
  G: 9.81, // m/s^2
  STILL_MS: 0.05, // illustrative: below this ground speed (m/s) an animal is standing and its legs rest
  STRIDE_K: 2.3, STRIDE_EXP: 0.3, // sourced: relative stride length lambda / h = 2.3 Fr^0.3 (Alexander 1976, RESEARCH §12)
  FR_TROT: 0.5, FR_GALLOP: 2.5, // sourced: walk-trot and trot-gallop transitions near these Froude numbers (Alexander & Jayes 1983)
  FR_BLEND: 0.35, // illustrative: half-width (in ln Fr) of the blend between footfall patterns, so a gait change is not a pop
  DUTY: [0.68, 0.3], // illustrative, after Alexander & Jayes 1983: duty factor from a slow walk down to a fast gallop
  DUTY_FR: [0.1, 3], // illustrative: Froude range over which the duty factor falls
  SWING_MAX_RAD: 0.8, // illustrative: leg swing either side of vertical at full stretch (the spine flexes past this in a real gallop)
  RATE_SCREEN_MAX_HZ: 7, // illustrative: shown leg-cycle cap, so 4x sim speed is a fast-forward and not a blur (the feet slide past it)
  FLAP_K: 1.08, // sourced: wingbeat f = 1.08 m^(1/3) g^(1/2) b^-1 S^(-1/4) rho^(-1/3) (Pennycuick 1990, RESEARCH §12)
  RHO: 1.12, // sourced: air density at about 900 m elevation (ISA), kg/m^3
  SPAN_K: 1.17, SPAN_EXP: 0.39, // sourced: span b = 1.17 m^0.39 m when a figure gives none (Rayner 1988 allometry)
  AREA_K: 0.16, AREA_EXP: 0.72, // sourced: wing area S = 0.16 m^0.72 m^2 (Rayner 1988 allometry)
  FLAP_SCREEN_MAX_HZ: 9, // illustrative: shown wingbeat cap; small birds really beat 10-20 Hz, which aliases at 60 frames per second
  FLAP_RAD: { bird: 0.8, raptor: 0.55 }, // illustrative: wing beat amplitude either side of the glide position (radians)
  FLAP_BOUND: { 'horned-lark': [4, 0.12], 'grasshopper-sparrow': [3, 0.1], 'loggerhead-shrike': [5, 0.15], 'western-meadowlark': [6, 0.12] },
  // ^ illustrative counts, sourced pattern: small passerines flap-bound, a burst of beats then a short bound with the wings folded
  //   (Rayner 1985; Tobalske et al. 1999). [beats per burst, bound seconds]. Plovers and owls flap steadily.
  GLIDE_RAD: 0.05, // illustrative: wing wobble while a raptor glides or soars
  BURST_CELL_S: 10, // illustrative: time scale of the raptor flap-or-glide switch (value-noise cell, seconds)
  BURST_AT: [0.6, 0.8], // illustrative: noise level above which a raptor flaps, from slow to fast flight (fast birds glide more)
  BURST_FAST_MS: 15, // illustrative: flight speed (m/s) that uses the upper threshold
  BOB_RAD: 0.25, // illustrative: head dip (and tail flick) while foraging in place
  BOB_MOVE_RAD: 0.06, // illustrative: head nod while walking
  // Swimmers (reef). Tail-beat frequency follows speed: a fish advances about 0.7 body lengths per tail beat (illustrative, after Bainbridge 1958), so
  // f = v / (STRIDE_L x length), clamped to a plan's range [min, max] Hz: small reef fish beat roughly 2-6 Hz cruising, sharks and dolphins about 1 Hz.
  SWIM: {
    STRIDE_L: 0.7, // illustrative: body lengths advanced per tail beat
    HZ: { fish: [1.5, 6], eel: [0.4, 1.6], shark: [0.4, 1.4], dolphin: [0.8, 2.5], ray: [0.5, 1.4], lobster: [1, 3] }, // illustrative: tail-beat range by plan (Hz)
    IDLE_HZ: 0.35, IDLE_AMP: 0.07, // illustrative: a hovering fish still sways its tail a little and fans its fins
    AMP: [0.22, 0.6], AMP_BODYLEN_S: [1, 7], // illustrative: tail swing (rad) from cruising to a sprint, over this range of speed in body lengths per second
    AMP_BY_PLAN: { shark: 0.6, dolphin: 0.7, eel: 0.8, ray: 0.5, lobster: 0.4, fish: 1 }, // illustrative: multiplier of the tail swing
    FLAP_RAD: { fish: 0.3, shark: 0.1, dolphin: 0.12, ray: 0.45, eel: 0, lobster: 0 }, // illustrative: pectoral fin or disc margin beat amplitude (rad)
    FLAP_IDLE_RAD: { fish: 0.25, shark: 0.04, dolphin: 0.05, ray: 0.2, eel: 0, lobster: 0 }, // illustrative: the same at rest (fish hover on fanning pectorals)
    SCREEN_MAX_HZ: 8, // illustrative: shown tail-beat cap
    GAIT_FISH: 10, GAIT_DOLPHIN: 20, // flags written to the `gait` output; the shader reads > 5 as "swim: tail yaws" and > 15 as "flukes pitch" (legs never read them)
    LOBSTER_SWING: 0.5, // illustrative: walking-leg swing (rad)
  },
});

/** Hip height of a species' ground figure in metres (0 without legs). */
export function hipMetres(speciesId) {
  const A = APPEARANCE[speciesId];
  return A ? hipHeight(speciesId, 'ground') * A.len : 0;
}

/**
 * Gait at true speed v (m/s) for a legged figure with hip height h (m). Returns { fr, stride (m), hz (strides per second),
 * duty, gait: 0 walk .. 1 trot .. 2 gallop (blended; the shader picks footfall offsets from it) }.
 */
export function strideOf(v, h) {
  const G = GAIT;
  if (!(v > 0) || !(h > 0)) return { fr: 0, stride: 0, hz: 0, duty: G.DUTY[0], gait: 0 };
  const fr = (v * v) / (G.G * h);
  const stride = G.STRIDE_K * h * Math.pow(fr, G.STRIDE_EXP);
  const lf = Math.log(fr), b = G.FR_BLEND;
  const gait = smooth01(Math.log(G.FR_TROT) - b, Math.log(G.FR_TROT) + b, lf) + smooth01(Math.log(G.FR_GALLOP) - b, Math.log(G.FR_GALLOP) + b, lf);
  const duty = G.DUTY[0] + (G.DUTY[1] - G.DUTY[0]) * smooth01(Math.log(G.DUTY_FR[0]), Math.log(G.DUTY_FR[1]), lf);
  return { fr, stride, hz: v / stride, duty, gait };
}

/** Cruising wingbeat frequency (Hz) predicted for a species from its mass and span (Pennycuick 1990); 0 for non-fliers. */
export function wingbeatHz(speciesId, massKg) {
  const A = APPEARANCE[speciesId];
  if (!A || (A.plan !== 'bird' && A.plan !== 'raptor') || !(massKg > 0)) return 0;
  const G = GAIT, m = massKg;
  const b = A.span || G.SPAN_K * Math.pow(m, G.SPAN_EXP);
  const S = G.AREA_K * Math.pow(m, G.AREA_EXP);
  return G.FLAP_K * Math.cbrt(m) * Math.sqrt(G.G) / b / Math.pow(S, 0.25) / Math.cbrt(G.RHO);
}

/**
 * Animation targets for one animal this frame. speedMs: smoothed TRUE ground speed (sim metres per sim second); pose:
 * 'ground'|'flight'; tSec: gait clock in sim seconds; seed: a per-animal number in [0, 1) so birds do not beat in unison.
 * o: { timeScale: sim seconds per real second (default 1; 0 when paused), massKg (wingbeats), drop: fraction of hip height the
 * body is lowered (a crouch shortens the legs, so they sweep wider for the same stride), sizeK: drawn size relative to an adult
 * (young animals; shorter legs step faster at the same speed) }.
 * Returns { rate: cycle rate on screen in Hz (legs on the ground, wings in flight), swing: leg amplitude (rad), flap: wing amplitude
 * (rad), bob: head and tail amplitude (rad), tuck: wing fold 0-1 (flap-bounding), gait: footfall blend 0 walk .. 2 gallop }.
 * Pure; the caller zeroes it for hidden animals and under reduced motion.
 */
export function gaitParams(speciesId, speedMs, pose = 'ground', tSec = 0, seed = 0, o = {}) {
  const A = APPEARANCE[speciesId];
  const v = Number.isFinite(speedMs) && speedMs > 0 ? speedMs : 0;
  const ts = Number.isFinite(o.timeScale) && o.timeScale >= 0 ? o.timeScale : 1;
  const G = GAIT;
  const out = { rate: 0, swing: 0, flap: 0, bob: 0, tuck: 0, gait: 1 };
  if (!A) return out;
  if (SWIM_PLANS.has(A.plan)) return swimGait(A, v, ts, out);
  if (pose === 'flight' && (A.plan === 'bird' || A.plan === 'raptor')) {
    const f = wingbeatHz(speciesId, o.massKg) || (A.plan === 'bird' ? 8 : 3); // fallback when no mass is given (illustrative)
    out.rate = Math.min(G.FLAP_SCREEN_MAX_HZ, f * ts);
    if (A.plan === 'bird') {
      out.flap = G.FLAP_RAD.bird;
      const fb = G.FLAP_BOUND[speciesId];
      if (fb) { // a burst of fb[0] beats, then a bound of fb[1] s with the wings folded
        const flapS = fb[0] / f, period = flapS + fb[1];
        const u = (((tSec / period + seed) % 1) + 1) % 1;
        if (u >= flapS / period) { out.flap = 0; out.tuck = 1; }
      }
      return out;
    }
    const at = G.BURST_AT[0] + (G.BURST_AT[1] - G.BURST_AT[0]) * Math.min(1, v / G.BURST_FAST_MS);
    const burst = valueNoise(tSec, seed * 97, G.BURST_CELL_S, 92) > at;
    out.flap = burst ? G.FLAP_RAD.raptor : G.GLIDE_RAD;
    return out;
  }
  if (v < G.STILL_MS) { out.bob = A.plan === 'snake' ? 0 : G.BOB_RAD; return out; }
  if (A.plan === 'rodent' && pose === 'flight') { out.bob = 0; return out; } // the kangaroo rat's leap figure is a fixed airborne shape: no leg cycle
  const legs = A.plan === 'quadruped' || A.plan === 'bird' || A.plan === 'rodent'; // v1.18 A06: rodent models carry LEG_FL..LEG_HR tags with hip pivots
  if (!legs) { out.bob = A.plan === 'snake' ? 0 : G.BOB_MOVE_RAD; return out; }
  const h = (hipMetres(speciesId) || 0.2 * A.len) * (o.sizeK > 0 ? o.sizeK : 1);
  const s = strideOf(v, h);
  const leg = h * (1 - Math.min(0.8, Math.max(0, Number(o.drop) || 0)));
  out.rate = Math.min(G.RATE_SCREEN_MAX_HZ, s.hz * ts);
  out.swing = Math.min(G.SWING_MAX_RAD, Math.asin(Math.min(0.99, (s.duty * s.stride) / (2 * leg))));
  out.bob = G.BOB_MOVE_RAD;
  out.gait = A.plan === 'bird' ? 1 : POSE.RODENT_HOPPERS.includes(speciesId) ? 2 : s.gait; // two legs simply alternate; a hopper's pairs swing together
  return out;
}

const MG_CRAB_PLANS = new Set(Object.values(MG_APPEARANCE).filter((a) => a.plan === 'lobster')); // the mangrove crab appearance objects (the reef lobster is never one of them)
const MG_CRAB_HZ = [1, 5.5], MG_CRAB_STRIDE_M = 0.05; // illustrative (rendering): leg-cycle range (Hz) and the ground speed (m/s) per Hz for a mangrove crab
/** gaitParams for a swimmer: tail-beat rate from speed (GAIT.SWIM), tail amplitude in `bob`, pectoral beat in `flap`; a lobster walks on its legs. */
function swimGait(A, v, ts, out) {
  const W = GAIT.SWIM, plan = A.plan;
  out.gait = plan === 'dolphin' ? W.GAIT_DOLPHIN : plan === 'lobster' ? 1 : W.GAIT_FISH;
  if (plan === 'lobster') {
    if (v < GAIT.STILL_MS) { out.bob = 0.05; return out; }
    if (MG_CRAB_PLANS.has(A)) { out.rate = Math.min(W.SCREEN_MAX_HZ, Math.min(MG_CRAB_HZ[1], Math.max(MG_CRAB_HZ[0], v / MG_CRAB_STRIDE_M)) * ts); out.swing = W.LOBSTER_SWING; out.bob = 0.12; return out; } // mangrove crabs: leg cycle follows the scuttle speed (a slow forage is a slow shuffle, a run home is a blur), not one fixed rate
    out.rate = Math.min(W.SCREEN_MAX_HZ, Math.min(W.HZ.lobster[1], Math.max(W.HZ.lobster[0], v / (0.1 * A.len))) * ts);
    out.swing = W.LOBSTER_SWING; out.bob = 0.12;
    return out;
  }
  const mult = W.AMP_BY_PLAN[plan] ?? 1;
  if (v < GAIT.STILL_MS) {
    out.rate = Math.min(W.SCREEN_MAX_HZ, W.IDLE_HZ * ts);
    out.bob = W.IDLE_AMP * mult; out.flap = W.FLAP_IDLE_RAD[plan] ?? 0;
    return out;
  }
  const [lo, hi] = W.HZ[plan] || W.HZ.fish;
  const f = Math.min(hi, Math.max(lo, v / (W.STRIDE_L * A.len)));
  out.rate = Math.min(W.SCREEN_MAX_HZ, f * ts);
  const u = smooth01(W.AMP_BODYLEN_S[0], W.AMP_BODYLEN_S[1], v / A.len);
  out.bob = (W.AMP[0] + (W.AMP[1] - W.AMP[0]) * u) * mult;
  out.flap = W.FLAP_RAD[plan] ?? 0;
  return out;
}

// ---------- state-driven pose (extends the gait; view3d.js eases these and the vertex shader applies them) ----------
// Rendering only, like the gait: nothing here feeds the simulation. Every number is illustrative (hand-set so a pose reads at a glance:
// head to the ground, belly to the ground, crouch, stoop), not measured body mechanics. Angles are radians, + = nose down in the
// body frame (x forward, z up). `drop` is a fraction of hip height; the shader folds the legs by that amount and lowers the body.
export const POSE = Object.freeze({
  HEAD_DOWN: { quadruped: 1.4, rodent: 0.6, bird: 0.95, raptor: 0.7 }, // illustrative: neck pitch that brings the muzzle or bill to the ground
  HEAD_DOWN_SP: { 'american-badger': 0.9, 'black-footed-ferret': 0.7, coyote: 1.1, 'swift-fox': 1.0,
    'american-bison': 0.12, 'african-buffalo': 0.86, pronghorn: 1.65, impala: 1.55,
    'black-backed-jackal': 1.1, 'bat-eared-fox': 1.3, 'honey-badger': 0.95, 'striped-polecat': 0.7, 'saddleback-tamarin': 0.55 }, // illustrative: shorter necks, lower targets; the bison's head already hangs with the muzzle near the ground, so grazing is a small nod; the buffalo carries its head forward and level, so about 50 degrees puts the muzzle on the ground; the pronghorn and impala neck reaches down about 80-85 degrees
  HEAD_UP: -0.28, // illustrative: alert, head raised
  GRAZE_DIP: 0.12, // illustrative: small dips while grazing or drinking (amplitude)
  GRAZE_HZ: 0.45, // illustrative: dip rate
  PECK_HZ: 1.4, // illustrative: small birds pecking
  TEAR_HZ: 1.6, // illustrative: head tearing at a kill
  GRAZE_V: [0.12, 0.45], // illustrative: ground speed (m/s) below which an animal is standing to feed (smoothstep edges)
  REST_DROP: { 'american-bison': 0.5, pronghorn: 0.62, coyote: 0.85, 'swift-fox': 0.85, 'american-badger': 0.7,
    'black-tailed-prairie-dog': 0.55, 'thirteen-lined-ground-squirrel': 0.55,
    'african-buffalo': 0.5, impala: 0.62, 'black-backed-jackal': 0.85, 'bat-eared-fox': 0.85, 'honey-badger': 0.7, 'striped-polecat': 0.8,
    meerkat: 0.55, 'cape-ground-squirrel': 0.55, 'saddleback-tamarin': 0.78 }, // illustrative: body lowered to the ground when resting (fraction of hip height); birds below
  REST_DROP_BIRD: 0.8, // illustrative: a loafing bird sits on folded legs
  REST_KIND: { 'american-bison': 'bed', pronghorn: 'bed', coyote: 'curl', 'swift-fox': 'curl', 'american-badger': 'curl',
    'african-buffalo': 'bed', impala: 'bed', 'black-backed-jackal': 'curl', 'bat-eared-fox': 'curl', 'honey-badger': 'curl', 'striped-polecat': 'curl',
    meerkat: 'sun', 'cape-ground-squirrel': 'sun', 'saddleback-tamarin': 'curl',
    'rufous-naped-lark': 'loaf', 'zitting-cisticola': 'loaf', 'red-capped-lark': 'loaf', 'crowned-lapwing': 'loaf', 'ant-eating-chat': 'loaf',
    'dusky-throated-antshrike': 'loaf', 'bluish-slate-antshrike': 'loaf', 'long-winged-antwren': 'loaf', 'white-flanked-antwren': 'loaf', nunbird: 'loaf' }, // illustrative: posture by species (rodents sun, birds loaf); matches behave.js REST (savanna and Amazon entries included)
  REST_HEAD: { bed: 0.12, curl: 0.95, sun: 0.1, loaf: 0.4 }, // illustrative: head posture by rest kind (see behave.js REST)
  BREATH_HZ: 0.3, // illustrative: slow breathing while resting
  BREATH_DROP: 0.012, // illustrative: breathing rise and fall (fraction of hip height)
  LIFT_CELL_S: 9, // illustrative: a resting animal lifts its head about this often (value-noise cell, s)
  CROUCH_DROP: 0.45, // illustrative: stalking crouch (fraction of hip height)
  TAIL_UP: { pronghorn: 0.9, 'american-bison': 0.8 }, // illustrative: tail raised when running (pronghorn flare the rump patch)
  POUNCE_PITCH: 0.5, POUNCE_LIFT: -0.4, POUNCE_HEAD: 0.5, // illustrative: canid pounce (nose-down arc, body lifted)
  STOOP_PITCH: 0.9, STOOP_TUCK: 0.85, // illustrative: raptor stoop, nose down with wings folded back
  FLARE_PITCH: -0.5, // illustrative: raptor flares, talons forward, at the strike
  UPRIGHT: -0.5, // illustrative: a prairie dog stands up on alert (body pitched nose-up about the feet)
  SENTINEL: { meerkat: { pitch: -1.3, head: 0.25, lift: -0.5 }, 'cape-ground-squirrel': { pitch: -0.95, head: 0.2, lift: -0.3 }, 'saddleback-tamarin': { pitch: -0.4, head: 0, lift: -0.15 } }, // illustrative: a ground squirrel stands up on its hind legs (less upright than a meerkat), a tamarin sits up on the branch; a meerkat sentinel stands bolt upright on its hind legs and tail (body pitch nose-up about the feet, head levelled forward, body lifted onto its toes as a fraction of hip height)
  DIP_K: { 'bat-eared-fox': 2.2 }, // illustrative: multiplier of the grazing dip; a bat-eared fox keeps its nose to the ground, sweeping and listening for termites
  WALK_HEAD: { 'bat-eared-fox': 0.7, 'honey-badger': 0.5, 'saddleback-tamarin': 0.2 }, // illustrative: head carried this low while walking and foraging (default 0.12)
  FORAGE_DROP: { 'saddleback-tamarin': 0.2, pronghorn: 0.24, impala: 0.15 }, // illustrative: crouch while standing to forage (fraction of hip height): a tamarin works along a branch
  CLAMBER: { 'saddleback-tamarin': { drop: 0.35, pitch: -0.15, wob: 0.06, hz: 0.7 } }, // illustrative: slow movement along a branch: crouched, body pitched along it, a slight rocking (drop = fraction of hip height, pitch rad, wob rad, hz rocking rate)
  CLAMBER_V: [0.05, 0.4, 2.5, 4], // illustrative: ground speed (m/s): clambering builds up over the first two edges and gives way to a leap over the last two (smoothstep edges)
  PERCH_UPRIGHT: { 'dusky-throated-antshrike': { pitch: -0.32, drop: -0.1, head: -0.12 }, 'bluish-slate-antshrike': { pitch: -0.32, drop: -0.1, head: -0.12 },
    nunbird: { pitch: -0.3, drop: -0.06, head: -0.04 } }, // illustrative: a sentinel antshrike perches bolt upright and alert; a nunbird sits upright and still on an exposed perch (body pitch nose-up about the feet, lift as a fraction of hip height, head); the perch state uses 0.7 of it
  // Swimmers (reef). The shader honours head, pitch, tail, tuck (pectoral fold), and the CPU-side bobK (tail amplitude), rateK (beat rate), flapK (pectoral beat), swingK (lobster legs); `drop` only moves a figure with a leg pivot (the lobster), and `bounce` nothing.
  SWIM_REST: { fish: { k: 0.35, bob: 0.5, flap: 1, pitch: 0.1, head: 0.1, tail: 0 }, shark: { k: 0.25, bob: 0.6, flap: 0, pitch: 0.07, head: 0.12, tail: -0.06 },
    ray: { k: 0.3, bob: 0.4, flap: 0.3, pitch: 0, head: 0, tail: 0 }, eel: { k: 0.3, bob: 0.4, flap: 0, pitch: 0, head: 0.1, tail: 0 },
    dolphin: { k: 0.3, bob: 0.5, flap: 0.5, pitch: 0.03, head: 0, tail: 0 } }, // illustrative: resting or sleeping: slow tail beat (rate factor), small amplitude, fins still fanning, a slight nose-down settle (pitch, head in rad), a sleeping shark's tail drooping
  SWIM_REST_BREATH: 0.012, // illustrative: pitch sway (rad) at BREATH_HZ while resting
  SWIM_LOBSTER_REST: { drop: 0.45, head: 0.1, bob: 0.3 }, // illustrative: a sheltering lobster sits low on its legs (drop as a fraction of hip height; the legs stay still)
  SWIM_FLEE: { k: 1.3, bob: 1.3, flap: 0.4, tuck: 0.5 }, // illustrative: fleeing: faster, wider tail beat, pectorals clamped (tuck folds them); the rate is capped on screen by gaitParams, so the factor stays modest
  SWIM_CHASE: { k: 1.25, bob: 1.25, flap: 0.5, tuck: 0.4, strikeTuck: 0.7, strikeK: 1.4 }, // illustrative: chasing; at the strike the fins fold and the beat quickens
  SWIM_LOBSTER_FLEE: { k: 1.5, swing: 1.4, tail: -0.5, pitch: -0.08 }, // illustrative: a lobster flees by tail flips, the abdomen curling under
  SWIM_HOLD_BL: [0.1, 0.5], // illustrative: speed (body lengths per s) below which a swimmer is holding station to feed or hover (smoothstep edges)
  SWIM_FEED: { 'stoplight-parrotfish': { pitch: 0.5, head: 0.25, bite: 0.2 }, 'blue-tang': { pitch: 0.4, head: 0.2, bite: 0.12 },
    'bluehead-wrasse': { pitch: 0.3, head: 0.2, bite: 0.1 }, 'bicolor-damselfish': { pitch: 0.2, head: 0.15, bite: 0.08 },
    'sharknose-goby': { pitch: 0.2, head: 0.15, bite: 0.08 }, 'french-grunt': { pitch: 0.15, head: 0.1, bite: 0.06 },
    'nurse-shark': { pitch: 0.3, head: 0.2, bite: 0.1 }, 'southern-stingray': { pitch: 0.12, head: 0.1, bite: 0.05 } }, // illustrative: head-down tilt of feeding grazers and pickers (body pitch, head pitch, bite pulse; rad); others do not tilt
  SWIM_FEED_K: 0.5, SWIM_FEED_FLAP: 0.6, // illustrative: tail-beat rate and pectoral factors while feeding in place
  SWIM_BITE_HZ: 1.3, // illustrative: bite rate
  SWIM_STALK: { trumpetfish: 0.55 }, // illustrative: a trumpetfish stalks nearly head-down, hanging above its prey (body pitch, rad); other hunters lurk level
  SWIM_HUNT: { k: 0.5, bob: 0.4 }, // illustrative: stalking or lurking: slow, small beat
  SWIM_ALERT: { k: 0.6, bob: 0.6, pitch: -0.05, head: -0.1 }, // illustrative: alert or rising: slower beat, nose slightly up, looking about
  SWIM_HOVER: { k: 0.4, bob: 0.5, pitch: 0.04 }, // illustrative: sheltering or hidden: hovering in the crevice, fins still fanning
  SWIM_FEED_KILL: { k: 0.6, pitch: 0.12, head: 0.15, bob: 1.4 }, // illustrative: a predator eating a kill: thrashing head, slower beat
  BOUND_V: [1, 4], // illustrative: ground speed (m/s) over which a bounding gait builds up (smoothstep edges)
  BOUND: { impala: { lift: 0.9, pitch: 0.18, rate: 0.5 } }, // illustrative: impala stotting when fleeing: all four feet leave the ground together, a leap of about 0.9 hip heights, nose rising on the way up, at half the stride rate (rate factor on the gait frequency)
  // v1.18 A06 snakes: the figures have no segment tags (tags 0 body, 7 tail, 8 head only), so a waiting snake is posed with what the shader applies:
  // head pitch about the neck lifts the head and the front of the body together (the raised-neck "S" of a strike-ready viper), the tail tag lifts the rattle.
  // WAIT_STATES: sim states that mean waiting in place (desert wire 'ambush', Amazon boa 'coil', the plains/savanna/reef ambush hunter's held 'hunt'); 'alert' raises less; 'rest' lies low.
  SNAKE_STILL_V: [0.05, 0.25], // illustrative: ground speed (m/s) over which a snake goes from coiled and waiting to crawling (smoothstep edges)
  SNAKE_WAIT_STATES: ['ambush', 'coil', 'hunt'],
  SNAKE_HEAD: { 'prairie-rattlesnake': -0.55, 'western-diamondback': -0.6, 'mojave-rattlesnake': -0.55, sidewinder: -0.4, 'puff-adder': -0.3, 'gopher-snake': -0.4, 'amazon-tree-boa': -0.3 }, // illustrative: head lift (rad, negative = up) of a waiting snake; pit vipers carry the neck higher than a constrictor or a sand-dweller
  SNAKE_HEAD_DEFAULT: -0.35,
  SNAKE_RATTLE: { 'prairie-rattlesnake': 0.4, 'western-diamondback': 0.45, 'mojave-rattlesnake': 0.4, sidewinder: 0.3 }, // illustrative: tail raise (rad) of a waiting rattlesnake (rattle held up); other snakes keep the tail down
  SNAKE_ALERT_K: 0.7, SNAKE_REST_HEAD: -0.1, SNAKE_STRIKE_HEAD: -0.15, SNAKE_SWAY: 0.04, SNAKE_SWAY_HZ: 0.35, // illustrative: alert lift as a fraction of the waiting lift; resting head; extended head in the strike; slow sway (rad, Hz)
  // v1.18 A06 rodents: legs use the PART.LEG_* tags the models already carry (gaitParams swing and the shader's knee flex); the crouch flex is the existing drop (hunt, rest), which folds the same legs toward the hip; the plains poses snapshot keeps the other drops
  TOPEND: TE_SCENE.TOPEND_POSE, // Top End state poses (src/topend/scene.js): flee, freeze, thump, frill, climb, hawk, walk-burnt, stalk, down
  RODENT_HOPPERS: ['banner-tailed-kangaroo-rat', 'merriams-kangaroo-rat'], // bipedal hoppers: the legs swing together (gait 2, bounding offsets) rather than alternate
});
for (const [k, v] of Object.entries(AMZ_DEPTH_POSE)) if (POSE[k] && typeof POSE[k] === 'object') Object.assign(POSE[k], v); // amazon depth-pass species-keyed pose entries
for (const [k, v] of Object.entries(ARC_POSE)) if (POSE[k] && typeof POSE[k] === 'object') Object.assign(POSE[k], v); // arctic species-keyed pose entries (POSE is frozen shallowly; its tables are not)
const smooth01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Hip height of the figure in body lengths (where the legs fold from); 0 for flight figures. Reads the Blender model's leg pivot when there is one. */
export function hipHeight(speciesId, pose = 'ground') {
  const A = APPEARANCE[speciesId];
  if (!A || pose === 'flight') return 0;
  const m = MODELS[speciesId] && MODELS[speciesId][pose];
  const pv = m && m.pivots && (m.pivots[1] || m.pivots[3]);
  if (pv) return pv[2];
  if (A.plan === 'quadruped' || A.plan === 'bird') return A.legH || 0.2;
  if (A.plan === 'raptor') return 0.45; // perched primitive: legs are short stubs under the body
  return A.plan === 'rodent' ? 0.12 : 0;
}

/** Pose for a swimmer (reef): state-dependent beat and tilt, using only what the shader and view3d.js apply to swim plans (see POSE.SWIM_*). */
function swimPose(speciesId, A, state, v, t, amp, seed, o, out) {
  const P = POSE, plan = A.plan;
  const hold = 1 - smooth01(P.SWIM_HOLD_BL[0], P.SWIM_HOLD_BL[1], v / A.len); // 1 when holding station, 0 once swimming
  const strike = !!o.strike;
  if (plan === 'lobster') {
    const L = P.SWIM_LOBSTER_REST;
    if (state === 'rest' || state === 'hidden') { out.drop = L.drop; out.head = L.head; out.bobK = L.bob; out.swingK = 0; out.rateK = 0.5; }
    else if (state === 'flee') { const F = P.SWIM_LOBSTER_FLEE; out.rateK = F.k; out.swingK = F.swing; out.tail = F.tail; out.pitch = F.pitch; }
    else if (state === 'chase') { out.rateK = P.SWIM_CHASE.k; out.swingK = 1.2; }
    else if (state === 'alert') { out.head = -0.15; out.bobK = 0.5; out.swingK = 0.6; }
    else if (state === 'forage') { out.head = 0.2 * hold; out.drop = 0.1 * hold; }
    return out;
  }
  const R = P.SWIM_REST[plan] || P.SWIM_REST.fish;
  switch (state) {
    case 'rest': case 'hidden': {
      const sway = amp * P.SWIM_REST_BREATH * Math.sin(6.2831853 * (t * P.BREATH_HZ + seed));
      const hov = state === 'hidden' ? P.SWIM_HOVER : null;
      out.rateK = hov ? hov.k : R.k; out.bobK = hov ? hov.bob : R.bob; out.flapK = R.flap || (hov ? 1 : 0);
      out.pitch = (hov ? hov.pitch : R.pitch) + sway; out.head = R.head; out.tail = R.tail;
      break;
    }
    case 'flee': {
      const F = P.SWIM_FLEE;
      out.rateK = F.k; out.bobK = F.bob; out.flapK = F.flap; out.tuck = plan === 'fish' ? F.tuck : 0;
      break;
    }
    case 'chase': {
      const C = P.SWIM_CHASE;
      out.rateK = strike ? C.strikeK : C.k; out.bobK = C.bob; out.flapK = C.flap; out.tuck = plan === 'fish' ? (strike ? C.strikeTuck : C.tuck) : 0;
      if (strike) out.head = -0.1;
      break;
    }
    case 'hunt': {
      const H = P.SWIM_HUNT;
      out.rateK = H.k; out.bobK = H.bob; out.pitch = P.SWIM_STALK[speciesId] ?? 0;
      break;
    }
    case 'alert': {
      const Al = P.SWIM_ALERT;
      out.rateK = Al.k; out.bobK = Al.bob; out.pitch = Al.pitch; out.head = Al.head;
      break;
    }
    case 'forage': case 'drink': { // grazers and pickers tilt head-down and bite while holding station; swimming between bites is level
      const F = P.SWIM_FEED[speciesId];
      if (F) {
        const bite = amp * Math.max(0, Math.sin(6.2831853 * (t * P.SWIM_BITE_HZ + seed * 5)));
        out.pitch = hold * F.pitch; out.head = hold * (F.head + F.bite * bite);
        out.rateK = 1 - hold * (1 - P.SWIM_FEED_K); out.flapK = 1 - hold * (1 - P.SWIM_FEED_FLAP);
      }
      break;
    }
    case 'feed': {
      const K = P.SWIM_FEED_KILL, bite = amp * Math.max(0, Math.sin(6.2831853 * (t * P.TEAR_HZ + seed * 5)));
      out.rateK = K.k; out.pitch = K.pitch; out.head = K.head + 0.2 * bite; out.bobK = K.bob;
      break;
    }
    default: break; // transit, retreat, return, perch, idle: cruising, the gait alone
  }
  return out;
}

/** River pose tables (rad unless noted). Illustrative. */
const RIVER_POSE = Object.freeze({
  FISH_FREEZE: { k: 0.2, bob: 0.2, flap: 0.5, pitch: 0.2, head: 0.08, tuck: 0.3 }, // an alarmed fish freezes and drops: tail beat nearly stopped, nose slightly down, pectorals clamped
  HERON_WADE: { head: 0.35, pitch: -0.05 }, // wading: neck S-curved, head forward and a little low
  HERON_STAB: { head: 1.15, pitch: 0.3 }, // the stab: head down fast
  DUCK_DABBLE: { head: 0.9, pitch: 0.25 }, // floating duck tipping to feed
  BEAVER_SWIM: { bob: 0.3, pitch: 0.05 }, // low in the water, head and back only
  BEAVER_SLAP_TAIL: 0.7, // tail raised for the slap
  TURTLE_BASK: { drop: 0.3, head: -0.3, bob: 0 }, // basking: legs splayed low, neck stretched, still
});
/** Poses for the river's states look.js swimPose and the bird and quadruped branches do not know. Returns the filled `out`, or null to fall through. */
function riverPose(speciesId, A, state, v, t, amp, seed, o, out) {
  const P = RIVER_POSE, still = 1 - smooth01(0.05, 0.4, v);
  if (A.plan === 'fish') { // freeze and drop when the cue (or a sight of a predator) alarms it
    if (state === 'alert') { const F = P.FISH_FREEZE; out.rateK = F.k; out.bobK = F.bob; out.flapK = F.flap; out.pitch = F.pitch; out.head = F.head; out.tuck = F.tuck; return out; }
    return null;
  }
  if (speciesId === RID.HERON) {
    if (state === 'chase' || o.strike) { out.head = P.HERON_STAB.head; out.pitch = P.HERON_STAB.pitch; out.bobK = 0; return out; } // the stab
    if (state === 'hunt') { out.head = 0.55 + amp * 0.06 * Math.sin(6.2831853 * (t * 0.3 + seed)); out.pitch = 0.1; out.drop = 0.08; out.bobK = 0.2; return out; } // freeze-and-stalk, head cocked low
    if (state === 'forage' || state === 'rest') { out.head = P.HERON_WADE.head * still + 0.1 * (1 - still); out.pitch = P.HERON_WADE.pitch; out.bobK = 0.4; return out; } // wading
    return null;
  }
  if (speciesId === RID.WOOD_DUCK && state === 'forage') { const d = amp * Math.max(0, Math.sin(6.2831853 * (t * 0.5 + seed * 3))); out.head = P.DUCK_DABBLE.head * d * still; out.pitch = P.DUCK_DABBLE.pitch * d * still; out.bobK = 0.4; return out; }
  if (speciesId === RID.BEAVER) {
    out.bobK = P.BEAVER_SWIM.bob; out.pitch = P.BEAVER_SWIM.pitch;
    if (state === 'alert') { out.tail = P.BEAVER_SLAP_TAIL; out.head = -0.15; }
    else if (state === 'flee') { out.tail = P.BEAVER_SLAP_TAIL * smooth01(0.5, 2, v); out.head = -0.05; out.bobK = 0.5; }
    else if (state === 'forage' && still > 0.5) out.head = 0.35;
    return out;
  }
  if (speciesId === RID.MAP_TURTLE && (state === 'bask' || state === 'rest' || state === 'perch')) { const B = P.TURTLE_BASK; out.drop = B.drop; out.head = B.head; out.bobK = B.bob; out.swingK = 0; out.rateK = 0; return out; }
  return null;
}

/**
 * Pose for a snake (v1.18 A06). Waiting states (POSE.SNAKE_WAIT_STATES) lift the head and, for rattlesnakes, the tail while the snake is still; a
 * crawling snake (speed above SNAKE_STILL_V) keeps the neutral pose, so a snake is never posed as coiled and moving at once. Pure.
 */
function snakePose(speciesId, state, speedMs, tSec, seed, o, out) {
  const P = POSE;
  const v = Number.isFinite(speedMs) && speedMs > 0 ? speedMs : 0;
  const amp = o.calm ? 0 : 1, t = o.calm ? 0 : tSec;
  const still = 1 - smooth01(P.SNAKE_STILL_V[0], P.SNAKE_STILL_V[1], v);
  const lift = P.SNAKE_HEAD[speciesId] ?? P.SNAKE_HEAD_DEFAULT; // negative: head up
  const rattle = P.SNAKE_RATTLE[speciesId] || 0;
  const sway = amp * P.SNAKE_SWAY * Math.sin(6.2831853 * (t * P.SNAKE_SWAY_HZ + seed));
  let h = 0, tail = 0;
  if (state === 'strike' || o.strike) { h = P.SNAKE_STRIKE_HEAD; tail = rattle; } // extended; the strike is brief, so it is not gated on speed
  else if (still > 0) {
    if (P.SNAKE_WAIT_STATES.includes(state)) { h = still * (lift + sway); tail = still * rattle; }
    else if (state === 'alert') { h = still * (P.SNAKE_ALERT_K * lift + sway); tail = still * 0.5 * rattle; }
    else if (state === 'rest') h = still * P.SNAKE_REST_HEAD;
  }
  out.head = h; out.tail = tail; out.bobK = 0; out.swingK = 0;
  if (h !== 0) out.rateK = 0;
  return out;
}

/**
 * Pose targets for one animal this frame. state: the sim's a.state; speedMs: smoothed on-screen ground speed; tSec: animation clock;
 * seed in [0, 1) per animal; o: { flight: in the flight pose, strike: pouncing or striking now, calm: reduced motion (no oscillation), sizeK: as in gaitParams }.
 * Returns { head, drop, pitch, tuck, tail, bobK, swingK, rateK, flapK, bounce }: head pitch about the neck (rad, + down), body drop (fraction of hip
 * height, negative = lifted), body pitch (rad, + nose down), wing tuck 0-1, tail raise (rad), and multipliers for the gait's head/tail bob,
 * leg swing, cycle rate and wing flap, plus `bounce`, an instantaneous lift (fraction of hip height) for bounding gaits (impala stotting; 0 otherwise
 * and under reduced motion; too fast for the eased `drop`, so a renderer adds it after easing). Pure and deterministic.
 */
export function poseParams(speciesId, state, speedMs, tSec = 0, seed = 0, o = {}) {
  const out = { head: 0, drop: 0, pitch: 0, tuck: 0, tail: 0, bobK: 1, swingK: 1, rateK: 1, flapK: 1, bounce: 0 };
  const tp = BIOME === 'topend' ? TE_SCENE.topendPose(speciesId, state, speedMs, tSec, seed, o) : null; // Top End: flee, freeze, thump, frill, climb, hawk, walk-burnt, stalk, down
  if (tp) return tp;
  const mp = MG_SCENE.mangrovePose(speciesId, state, speedMs, tSec, seed, o); // mangrove crab stages and wave, wader stalk and strike, kingfisher perch, crocodile ambush, fish cruise (species-keyed, so the other biomes never reach it)
  if (mp) return mp;
  const A = APPEARANCE[speciesId];
  if (!A) return out;
  if (A.plan === 'snake') return snakePose(speciesId, state, speedMs, tSec, seed, o, out);
  const P = POSE, plan = A.plan;
  const v = Number.isFinite(speedMs) && speedMs > 0 ? speedMs : 0;
  const t = o.calm ? 0 : tSec, amp = o.calm ? 0 : 1;
  if (RIV_APPEARANCE[speciesId]) { const rp = riverPose(speciesId, A, state, v, t, amp, seed, o, out); if (rp) return rp; } // river states: frozen fish, wading heron, floating duck, swimming beaver, basking turtle
  if (SWIM_PLANS.has(plan)) return swimPose(speciesId, A, state, v, t, amp, seed, o, out);
  if (AMZ_DEPTH_APPEARANCE[speciesId]) { const ap = amazonPose(speciesId, state, speedMs, tSec, seed, o); if (ap) return ap; } // amazon depth states: mob, climb, drop, follow, stalk, coil
  if (ARC_APPEARANCE[speciesId]) { const ap = arcticPose(speciesId, state, speedMs, tSec, seed, o); if (ap) return ap; } // arctic states: listen, stalk, plunge, dig, hunt, hidden, away
  const stand = 1 - smooth01(P.GRAZE_V[0], P.GRAZE_V[1], v); // 1 when standing still, 0 once walking
  const down = P.HEAD_DOWN_SP[speciesId] ?? P.HEAD_DOWN[plan] ?? 0.8;
  const ph = 6.2831853 * (t * P.GRAZE_HZ + seed);
  const dip = amp * P.GRAZE_DIP * (P.DIP_K[speciesId] ?? 1) * (0.5 + 0.5 * Math.sin(ph));
  const peck = amp * Math.pow(Math.max(0, Math.sin(6.2831853 * (t * P.PECK_HZ + seed * 7))), 6); // brief pecks, 0-1
  const small = plan === 'bird' || plan === 'rodent';
  const tailUp = P.TAIL_UP[speciesId] || 0;
  const flight = !!o.flight;

  if (flight) { // wings do the work; only the stoop and the strike change the shape
    if (plan === 'raptor' && state === 'chase') {
      if (o.strike) { out.tuck = 0.1; out.pitch = P.FLARE_PITCH; out.head = 0.3; } // flare, talons forward
      else { out.tuck = P.STOOP_TUCK; out.pitch = P.STOOP_PITCH; out.flapK = 0; out.head = -0.15; }
    }
    return out;
  }
  switch (state) {
    case 'forage':
    case 'retreat':
    case 'return':
    case 'scavenge':
      if (state === 'forage' || state === 'scavenge') {
        // standing to feed: head to the ground, small dips; walking: head carried a little low
        const g = state === 'forage' ? stand : 0;
        if (small && plan === 'bird') { out.head = g * (0.15 + 0.8 * peck); out.pitch = g * 0.1 * peck; }
        else if (plan === 'rodent') { out.head = g * (down * 0.8 + dip); out.pitch = g * 0.08; }
        else { out.head = g * (down * 0.9 + dip) + (1 - g) * (P.WALK_HEAD[speciesId] ?? 0.12); out.pitch = g * 0.05; out.drop = g * (P.FORAGE_DROP[speciesId] || 0); }
        out.bobK = 1 - g * 0.7;
      }
      break;
    case 'alert':
      out.head = P.HEAD_UP + amp * 0.05 * Math.sin(ph * 2.3); out.bobK = 0.15;
      if (plan === 'rodent') { out.pitch = P.UPRIGHT * stand; out.head = P.HEAD_UP * 0.4; } // stands up on its hind legs
      if (P.SENTINEL[speciesId]) { // sentinel stance: straighter and taller than a prairie dog's, head levelled to scan
        const sen = P.SENTINEL[speciesId];
        out.pitch = sen.pitch * stand; out.head = sen.head * stand + P.HEAD_UP * (1 - stand); out.drop = sen.lift * stand; out.bobK = 0;
      }
      if (plan === 'bird') { out.pitch = -0.12 * stand; out.drop = -0.06 * stand; }
      if (P.PERCH_UPRIGHT[speciesId]) { const u = P.PERCH_UPRIGHT[speciesId]; out.pitch = u.pitch * stand; out.drop = u.drop * stand; out.head = u.head * stand + P.HEAD_UP * (1 - stand); } // sentinel antshrike, nunbird: bolt upright
      break;
    case 'drink': {
      const g = stand; // standing at the water: head down, dipping; walking in: normal
      if (plan === 'bird') { out.head = g * (0.3 + 0.7 * peck); out.pitch = g * 0.1; }
      else { out.head = g * (down + dip * 1.2); out.pitch = g * 0.08; out.drop = g * (P.FORAGE_DROP[speciesId] || 0); }
      out.bobK = 1 - g * 0.8;
      break;
    }
    case 'rest': {
      const kind = P.REST_KIND[speciesId] || (plan === 'bird' ? 'loaf' : plan === 'rodent' ? 'sun' : 'bed');
      const dropF = plan === 'bird' ? P.REST_DROP_BIRD : (P.REST_DROP[speciesId] ?? 0.7);
      const lift = valueNoise(t, seed * 91, P.LIFT_CELL_S, 61); // slow noise: now and then the head comes up
      const up = smooth01(0.72, 0.85, lift);
      out.drop = dropF + amp * (P.BREATH_DROP * Math.sin(6.2831853 * (t * P.BREATH_HZ + seed)));
      out.head = (P.REST_HEAD[kind] ?? 0.35) * (1 - up) + P.HEAD_UP * 0.7 * up;
      out.pitch = 0;
      if (kind === 'bed' && !up) out.head += amp * 0.05 * Math.sin(6.2831853 * (t * 1.1 + seed * 3)); // ruminating: a slow chew
      out.bobK = 0; out.swingK = 0;
      break;
    }
    case 'hunt': // stalk: low, slow, head forward and down
      out.drop = P.CROUCH_DROP; out.head = 0.3; out.pitch = 0.05; out.bobK = 0.3; // the slow stalk speed sets the stride; the crouch makes the legs sweep wider (gaitParams drop)
      if (plan === 'rodent' || plan === 'bird') out.drop = 0.25;
      break;
    case 'chase':
      out.head = -0.08; out.bobK = 0.5; // the chase speed alone picks the gallop (gaitParams)
      if (o.strike) { out.pitch = P.POUNCE_PITCH; out.drop = P.POUNCE_LIFT; out.head = P.POUNCE_HEAD; out.swingK = 0.4; }
      break;
    case 'flee':
      out.head = plan === 'rodent' ? 0.15 : -0.05; // the flight speed alone picks the gallop (gaitParams)
      out.tail = tailUp * smooth01(0.5, 3, v); out.bobK = 0.4;
      if (plan === 'rodent') out.pitch = 0.1; // low dash
      if (plan === 'bird') { out.pitch = 0.08; out.head = 0.1; }
      if (P.BOUND[speciesId]) { // bounding leap: a vertical bounce at the (reduced) gait frequency; `bounce` is an instantaneous offset
        const bd = P.BOUND[speciesId];
        const run = smooth01(P.BOUND_V[0], P.BOUND_V[1], v);
        const ts = Number.isFinite(o.timeScale) && o.timeScale >= 0 ? o.timeScale : 1;
        const hz = Math.min(GAIT.RATE_SCREEN_MAX_HZ, strideOf(v, hipMetres(speciesId) * (o.sizeK > 0 ? o.sizeK : 1)).hz * ts) * bd.rate; // sizeK as in gaitParams, so a young impala leaps in step with its legs
        const u = 6.2831853 * (t * hz + seed);
        out.bounce = amp * run * bd.lift * (0.5 - 0.5 * Math.cos(u)); // fraction of hip height, + up; the caller adds it after easing (see report)
        out.pitch -= amp * run * bd.pitch * Math.sin(u);
      }
      break;
    case 'feed': {
      const bite = amp * Math.max(0, Math.sin(6.2831853 * (t * P.TEAR_HZ + seed * 5)));
      out.head = down * 0.75 + 0.3 * bite; out.pitch = 0.1 + 0.05 * bite; out.bobK = 0;
      if (plan === 'raptor') out.tuck = 0; // mantled over the kill
      break;
    }
    case 'perch':
      out.head = amp * 0.04 * Math.sin(ph * 1.7); out.bobK = 0.2;
      if (P.PERCH_UPRIGHT[speciesId]) { const u = P.PERCH_UPRIGHT[speciesId]; out.pitch = 0.7 * u.pitch; out.drop = 0.7 * u.drop; out.head += 0.7 * u.head; }
      break;
    default:
      break;
  }
  const cl = P.CLAMBER[speciesId];
  if (cl && state !== 'rest' && state !== 'flee' && state !== 'chase' && state !== 'feed' && state !== 'drink') { // slow movement along a branch: crouched, pitched along it, rocking a little
    const c = smooth01(P.CLAMBER_V[0], P.CLAMBER_V[1], v) * (1 - smooth01(P.CLAMBER_V[2], P.CLAMBER_V[3], v));
    out.drop += cl.drop * c; out.pitch += c * (cl.pitch + amp * cl.wob * Math.sin(6.2831853 * (t * cl.hz + seed)));
    out.bobK *= 1 - 0.5 * c;
  }
  return out;
}

/**
 * Merge a part list into one non-indexed BufferGeometry with per-vertex colours and an `aPart` vec4 (PART tag, pivot xyz).
 * THREE is passed in (r128 API).
 * Low-poly on purpose: spheres 10x8, cones and cylinders 8 sides.
 */
export function buildBodyGeometry(THREE, parts) {
  const geos = [];
  const col = new THREE.Color();
  for (const p of parts) {
    let g;
    if (p.shape === 'ellipsoid') g = new THREE.SphereGeometry(1, 10, 8);
    else if (p.shape === 'cone') { g = new THREE.ConeGeometry(1, 2, 8); g.rotateX(Math.PI / 2); } // axis +Z, apex +Z
    else if (p.shape === 'cyl') { g = new THREE.CylinderGeometry(1, 1, 2, 8); g.rotateX(Math.PI / 2); }
    else g = new THREE.BoxGeometry(2, 2, 2);
    g.scale(p.s[0], p.s[1], p.s[2]);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(p.r[0], p.r[1], p.r[2])));
    g.translate(p.p[0], p.p[1], p.p[2]);
    if (g.index) g = g.toNonIndexed();
    const n = g.attributes.position.count;
    const cs = new Float32Array(n * 3);
    col.setHex(p.c);
    for (let i = 0; i < n; i++) { cs[i * 3] = col.r; cs[i * 3 + 1] = col.g; cs[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cs, 3));
    const tag = new Float32Array(n * 4), pv = p.pivot || p.p;
    for (let i = 0; i < n; i++) { tag[i * 4] = p.part || 0; tag[i * 4 + 1] = pv[0]; tag[i * 4 + 2] = pv[1]; tag[i * 4 + 3] = pv[2]; }
    g.setAttribute('aPart', new THREE.BufferAttribute(tag, 4));
    geos.push(g);
  }
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), cols = new Float32Array(total * 3), tags = new Float32Array(total * 4);
  let o = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    cols.set(g.attributes.color.array, o * 3);
    tags.set(g.attributes.aPart.array, o * 4);
    o += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  out.setAttribute('aPart', new THREE.BufferAttribute(tags, 4)); // part tag and pivot per vertex, read by the view3d.js animation shader
  out.computeBoundingSphere();
  return out;
}

// ---------- Blender-built figures (tools/blender/*.py -> src/models/*.js) ----------

/** Sculpted figures by species and pose; anything missing falls back to the bodyParts() primitives. */
export const MODELS = Object.freeze({
  ...AMZ_DEPTH_MODELS, // amazon depth-pass figures (src/amazon/appearance.js)
  ...ARC_MODELS, // arctic figures (src/arctic/appearance.js)
  ...RIV_MODELS, // upper Mississippi figures (src/river/appearance.js)
  ...MG_MODELS, // mangrove delta figures (src/mangrove/appearance.js)
  // Top End savanna: Blender figures, birds with flight and perch or ground
  'pale-field-rat': { ground: PALE_FIELD_RAT },
  'delicate-mouse': { ground: DELICATE_MOUSE },
  'grassland-melomys': { ground: GRASSLAND_MELOMYS },
  'northern-brown-bandicoot': { ground: NORTHERN_BROWN_BANDICOOT },
  'northern-quoll': { ground: NORTHERN_QUOLL },
  'frill-necked-lizard': { ground: FRILL_NECKED_LIZARD, display: FRILL_NECKED_LIZARD_DISPLAY },
  'agile-wallaby': { ground: AGILE_WALLABY },
  'antilopine-wallaroo': { ground: ANTILOPINE_WALLAROO },
  'dingo': { ground: DINGO },
  'feral-cat': { ground: FERAL_CAT },
  'mulga-snake': { ground: MULGA_SNAKE },
  'yellow-spotted-monitor': { ground: YELLOW_SPOTTED_MONITOR },
  'black-kite': { flight: BLACK_KITE_FLIGHT, ground: BLACK_KITE_PERCH },
  'whistling-kite': { flight: WHISTLING_KITE_FLIGHT, ground: WHISTLING_KITE_PERCH },
  'brown-falcon': { flight: BROWN_FALCON_FLIGHT, ground: BROWN_FALCON_PERCH },
  'wedge-tailed-eagle': { flight: WEDGE_TAILED_EAGLE_FLIGHT, ground: WEDGE_TAILED_EAGLE_PERCH },
  'blue-winged-kookaburra': { flight: BLUE_WINGED_KOOKABURRA_FLIGHT, ground: BLUE_WINGED_KOOKABURRA_PERCH },
  'silver-crowned-friarbird': { flight: SILVER_CROWNED_FRIARBIRD_FLIGHT, ground: SILVER_CROWNED_FRIARBIRD_PERCH },
  'magpie-lark': { flight: MAGPIE_LARK_FLIGHT, ground: MAGPIE_LARK_PERCH },
  'partridge-pigeon': { flight: PARTRIDGE_PIGEON_FLIGHT, ground: PARTRIDGE_PIGEON_GROUND },
  'brown-quail': { flight: BROWN_QUAIL_FLIGHT, ground: BROWN_QUAIL_GROUND },
  'bush-stone-curlew': { flight: BUSH_STONE_CURLEW_FLIGHT, ground: BUSH_STONE_CURLEW_GROUND },
  ...DES_MODELS, // Sonoran desert figures (src/desert/appearance.js; kangaroo rats' 'flight' slot is the hop used when fleeing)
  'american-bison': { ground: BISON },
  pronghorn: { ground: PRONGHORN },
  coyote: { ground: COYOTE },
  'black-tailed-prairie-dog': { ground: PRAIRIE_DOG },
  'golden-eagle': { flight: EAGLE_FLIGHT, ground: EAGLE_PERCH },
  'swift-fox': { ground: SWIFT_FOX },
  'ferruginous-hawk': { flight: FERRUGINOUS_FLIGHT, ground: FERRUGINOUS_PERCH },
  'red-tailed-hawk': { flight: REDTAIL_FLIGHT, ground: REDTAIL_PERCH },
  'western-meadowlark': { flight: MEADOWLARK_FLIGHT, ground: MEADOWLARK_GROUND },
  'horned-lark': { flight: HORNED_LARK_FLIGHT, ground: HORNED_LARK_GROUND },
  'northern-harrier': { flight: HARRIER_FLIGHT, ground: HARRIER_PERCH },
  'prairie-falcon': { flight: FALCON_FLIGHT, ground: FALCON_PERCH },
  'grasshopper-sparrow': { flight: SPARROW_FLIGHT, ground: SPARROW_GROUND },
  'mountain-plover': { flight: PLOVER_FLIGHT, ground: PLOVER_GROUND },
  'loggerhead-shrike': { flight: SHRIKE_FLIGHT, ground: SHRIKE_GROUND },
  'burrowing-owl': { flight: BURROWING_OWL_FLIGHT, ground: BURROWING_OWL_GROUND },
  'american-badger': { ground: BADGER },
  'black-footed-ferret': { ground: FERRET },
  'thirteen-lined-ground-squirrel': { ground: GROUND_SQUIRREL },
  'prairie-rattlesnake': { ground: RATTLESNAKE, coil: RATTLESNAKE_COIL },
  'african-buffalo': { ground: AFRICAN_BUFFALO },
  impala: { ground: IMPALA },
  'black-backed-jackal': { ground: BLACK_BACKED_JACKAL },
  'bat-eared-fox': { ground: BAT_EARED_FOX },
  'honey-badger': { ground: HONEY_BADGER },
  'striped-polecat': { ground: STRIPED_POLECAT },
  meerkat: { ground: MEERKAT },
  'cape-ground-squirrel': { ground: CAPE_GROUND_SQUIRREL },
  'puff-adder': { ground: PUFF_ADDER },
  'martial-eagle': { flight: MARTIAL_EAGLE_FLIGHT, ground: MARTIAL_EAGLE_PERCH },
  'tawny-eagle': { flight: TAWNY_EAGLE_FLIGHT, ground: TAWNY_EAGLE_PERCH },
  'augur-buzzard': { flight: AUGUR_BUZZARD_FLIGHT, ground: AUGUR_BUZZARD_PERCH },
  'pallid-harrier': { flight: PALLID_HARRIER_FLIGHT, ground: PALLID_HARRIER_PERCH },
  'lanner-falcon': { flight: LANNER_FALCON_FLIGHT, ground: LANNER_FALCON_PERCH },
  'rufous-naped-lark': { flight: RUFOUS_NAPED_LARK_FLIGHT, ground: RUFOUS_NAPED_LARK_GROUND },
  'zitting-cisticola': { flight: ZITTING_CISTICOLA_FLIGHT, ground: ZITTING_CISTICOLA_GROUND },
  'red-capped-lark': { flight: RED_CAPPED_LARK_FLIGHT, ground: RED_CAPPED_LARK_GROUND },
  'crowned-lapwing': { flight: CROWNED_LAPWING_FLIGHT, ground: CROWNED_LAPWING_GROUND },
  'southern-fiscal': { flight: SOUTHERN_FISCAL_FLIGHT, ground: SOUTHERN_FISCAL_GROUND },
  'ant-eating-chat': { flight: ANT_EATING_CHAT_FLIGHT, ground: ANT_EATING_CHAT_GROUND },
  // reef: Blender figures, a single swim pose (src/models/); the primitives in src/reef/figures.js are the fallback
  'bicolor-damselfish': { ground: BICOLOR_DAMSELFISH },
  'blue-chromis': { ground: BLUE_CHROMIS },
  'bluehead-wrasse': { ground: BLUEHEAD_WRASSE },
  'french-grunt': { ground: FRENCH_GRUNT },
  'stoplight-parrotfish': { ground: STOPLIGHT_PARROTFISH },
  'blue-tang': { ground: BLUE_TANG },
  'longspine-squirrelfish': { ground: LONGSPINE_SQUIRRELFISH },
  'yellowhead-jawfish': { ground: YELLOWHEAD_JAWFISH },
  'caribbean-spiny-lobster': { ground: CARIBBEAN_SPINY_LOBSTER },
  'sharknose-goby': { ground: SHARKNOSE_GOBY },
  'yellowtail-snapper': { ground: YELLOWTAIL_SNAPPER },
  'bar-jack': { ground: BAR_JACK },
  'graysby': { ground: GRAYSBY },
  'trumpetfish': { ground: TRUMPETFISH },
  'red-lionfish': { ground: RED_LIONFISH }, // REEF-1 (reef lionfish toggle only)
  'green-moray': { ground: GREEN_MORAY },
  'nassau-grouper': { ground: NASSAU_GROUPER },
  'great-barracuda': { ground: GREAT_BARRACUDA },
  'caribbean-reef-shark': { ground: CARIBBEAN_REEF_SHARK },
  'nurse-shark': { ground: NURSE_SHARK },
  'southern-stingray': { ground: SOUTHERN_STINGRAY },
  'bottlenose-dolphin': { ground: BOTTLENOSE_DOLPHIN },
  // amazon: Blender figures (tools/blender/gpf_figures.py), perch ('ground') and flight poses; the tamarin clambers ('ground') and leaps when fleeing ('flight')
  'dusky-throated-antshrike': { flight: DUSKY_THROATED_ANTSHRIKE_FLIGHT, ground: DUSKY_THROATED_ANTSHRIKE_GROUND },
  'bluish-slate-antshrike': { flight: BLUISH_SLATE_ANTSHRIKE_FLIGHT, ground: BLUISH_SLATE_ANTSHRIKE_GROUND },
  'long-winged-antwren': { flight: LONG_WINGED_ANTWREN_FLIGHT, ground: LONG_WINGED_ANTWREN_GROUND },
  'white-flanked-antwren': { flight: WHITE_FLANKED_ANTWREN_FLIGHT, ground: WHITE_FLANKED_ANTWREN_GROUND },
  nunbird: { flight: NUNBIRD_FLIGHT, ground: NUNBIRD_GROUND },
  'saddleback-tamarin': { ground: SADDLEBACK_TAMARIN, flight: SADDLEBACK_TAMARIN_LEAP }, // leap figure while fleeing (flightPose)
  'bicolored-hawk': { flight: BICOLORED_HAWK_FLIGHT, ground: BICOLORED_HAWK_PERCH },
});

const b64bytes = (s) => {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(s, 'base64'));
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

/**
 * Decode a src/models/*.js figure (tools/blender/gpf_figures.py) into typed arrays: positions (body-length units, int16 x scale),
 * normals, colours 0-1,
 * aPart (PART tag + pivot xyz per vertex, as buildBodyGeometry writes) and a Uint16 triangle index.
 */
export function decodeModel(m) {
  const n = m.vertices, scale = m.scale || 1;
  const pb = b64bytes(m.pos), nb = b64bytes(m.nor), cb = b64bytes(m.col), tb = b64bytes(m.part), ib = b64bytes(m.index);
  const pv = new DataView(pb.buffer, pb.byteOffset, pb.byteLength), iv = new DataView(ib.buffer, ib.byteOffset, ib.byteLength);
  const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), colors = new Float32Array(n * 3), part = new Float32Array(n * 4);
  for (let i = 0; i < n * 3; i++) {
    positions[i] = (pv.getInt16(i * 2, true) / 32767) * scale;
    normals[i] = ((nb[i] << 24) >> 24) / 127; // int8
    colors[i] = cb[i] / 255;
  }
  for (let i = 0; i < n; i++) {
    const tag = tb[i], p = m.pivots[tag] || [0, 0, 0];
    part[i * 4] = tag; part[i * 4 + 1] = p[0]; part[i * 4 + 2] = p[1]; part[i * 4 + 3] = p[2];
  }
  const index = new Uint16Array(m.triangles * 3);
  for (let i = 0; i < index.length; i++) index[i] = iv.getUint16(i * 2, true);
  return { positions, normals, colors, part, index };
}

/** Indexed BufferGeometry for a sculpted figure, with the same attributes as buildBodyGeometry(). THREE is passed in. */
export function buildModelGeometry(THREE, m) {
  const d = decodeModel(m);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.normals, 3));
  g.setAttribute('color', new THREE.BufferAttribute(d.colors, 3));
  g.setAttribute('aPart', new THREE.BufferAttribute(d.part, 4));
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  g.computeBoundingSphere();
  return g;
}
