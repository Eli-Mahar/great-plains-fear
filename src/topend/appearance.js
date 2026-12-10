// Top End savanna biome: species appearance and Blender figure registration for the 3-D view (src/look.js merges them into its tables; the ids never
// overlap the other biomes' ids). Pure data, importable in Node. Rendering, not model: nothing here feeds the simulation. Same pattern as
// src/mangrove/appearance.js, with ONE difference: the sculpted figures are made by a parallel builder (tools/blender/gpf_figures.py exporting src/models/*.js),
// so this module does not import them. It names them instead: FIGURES[id] = { ground, flight? } are the figure FILE NAMES (kebab-case, no extension; the
// module under src/models/ exports them as the upper-snake constant, e.g. 'pale-field-rat' -> PALE_FIELD_RAT in src/models/pale-field-rat.js). The look
// wiring (src/topend/scene.js or look.js) imports the real modules and builds look.js MODELS from these names. Birds: `<id>` is not used; they get
// `<id>-flight` plus `<id>-perch` (perchers: friarbird, kookaburra, kites, falcon, eagle, magpie-lark) or `<id>-ground` (walkers: pigeon, curlew, quail).
// Every proportion, colour and length is illustrative (typical adult appearance from general natural history), not measured. `len` is nose to tail
// tip (mammals, reptiles) or bill to tail tip (birds), in metres; `span` the wingspan.
import { ID } from './ids.js';

/** APPEARANCE entries in look.js shapes ('rodent', 'quadruped', 'snake', 'bird', 'raptor'; the lizards and the monitor use 'quadruped' with a long tail). */
export const APPEARANCE = Object.freeze({
  [ID.PALE_RAT]: { plan: 'rodent', len: 0.28, c: { body: 0xa89070, dark: 0x6a5a44, belly: 0xe6dcc4 } }, // pale sandy-brown, pale belly, long tail
  [ID.DELICATE_MOUSE]: { plan: 'rodent', len: 0.16, c: { body: 0xc4aa80, dark: 0x8a7656, belly: 0xf2eadb } }, // tiny, sandy, long tail
  [ID.MELOMYS]: { plan: 'rodent', len: 0.24, c: { body: 0x8a6a48, dark: 0x4a382a, belly: 0xc8b898 } }, // russet-brown, scaly tail
  [ID.BANDICOOT]: { plan: 'quadruped', len: 0.5, legH: 0.12, bodyH: 0.26, bodyW: 0.2, head: 0.2, hump: 0.08, tail: 0.14, ears: 0.06, snout: 0.16, c: { body: 0x7a6248, dark: 0x3e3226, legs: 0x8a7458, belly: 0xd8ccb0 } }, // pointed snout, rounded back
  [ID.QUOLL]: { plan: 'quadruped', len: 0.55, legH: 0.12, bodyH: 0.2, bodyW: 0.14, head: 0.2, hump: 0, tail: 0.5, ears: 0.06, snout: 0.1, c: { body: 0x7a5a42, dark: 0x4a3626, legs: 0x7a5a42, belly: 0xe8dcc4, accent: 0xf4f0e6 } }, // brown with white spots, long tail
  [ID.FRILLNECK]: { plan: 'quadruped', len: 0.85, legH: 0.1, bodyH: 0.1, bodyW: 0.1, head: 0.2, hump: 0, tail: 0.6, ears: 0, snout: 0.1, c: { body: 0x8a7656, dark: 0x4a3c28, legs: 0x8a7656, belly: 0xd8ccb0, accent: 0xd8742a } }, // grey-brown lizard, long tail, orange-and-yellow frill
  [ID.WALLABY]: { plan: 'quadruped', macropod: true, len: 1.05, legH: 0.55, bodyH: 0.36, bodyW: 0.22, head: 0.2, hump: 0.05, tail: 0.7, ears: 0.1, snout: 0.1, c: { body: 0xc8a272, dark: 0x6a4e34, legs: 0xc8a272, belly: 0xf0e4cc } }, // sandy-fawn, white cheek stripe, long thick tail
  [ID.WALLAROO]: { plan: 'quadruped', macropod: true, len: 1.4, legH: 0.7, bodyH: 0.46, bodyW: 0.28, head: 0.26, hump: 0.08, tail: 0.85, ears: 0.12, snout: 0.14, c: { body: 0xb8683c, dark: 0x6a3a22, legs: 0xc0794a, belly: 0xe8d4b0 } }, // large, rufous-red, swollen muzzle
  [ID.PIGEON]: { plan: 'bird', len: 0.28, span: 0.4, legH: 0.08, upright: 0.4, c: { body: 0x8a6a4a, dark: 0x2a2018, belly: 0x8a7e72, bill: 0x2a2420 } }, // brown, white-and-black face stripes, bare red eye patch
  [ID.CURLEW]: { plan: 'bird', len: 0.55, span: 0.95, legH: 0.32, upright: 0.6, c: { body: 0xa89a82, dark: 0x3a2e22, belly: 0xe8e2d4, bill: 0x2c2a22 } }, // streaked grey-brown, huge yellow eye, long legs
  [ID.QUAIL]: { plan: 'bird', len: 0.18, span: 0.3, legH: 0.04, upright: 0.2, c: { body: 0x8a6a48, dark: 0x3a2c1c, belly: 0xc8a878, bill: 0x3a342c } }, // small, rich brown, mottled
  [ID.MAGPIE_LARK]: { plan: 'bird', len: 0.27, span: 0.45, legH: 0.1, upright: 0.3, c: { body: 0x1a1a1e, dark: 0x0e0e10, belly: 0xf6f4ee, bill: 0xe8e4d8 } }, // black and white, white eyebrow, pale bill
  [ID.FRIARBIRD]: { plan: 'bird', len: 0.3, span: 0.45, legH: 0.06, upright: 0.4, c: { body: 0x8a8478, dark: 0x3a362e, belly: 0xe8e4d8, bill: 0x1e1c1a } }, // grey-brown, silvery crown, bare dark facial skin
  [ID.KOOKABURRA]: { plan: 'bird', len: 0.4, span: 0.62, legH: 0.06, upright: 0.5, c: { body: 0x7a5a42, dark: 0x1a4a8a, belly: 0xf0e8d8, bill: 0xd8d0b8 } }, // brown, blue wing patch, big pale bill
  [ID.BLACK_KITE]: { plan: 'raptor', len: 0.55, span: 1.5, c: { body: 0x4a3a2a, dark: 0x1e1812, belly: 0x5a4430, tail: 0x4a3a2a, bill: 0x2a2620, nape: 0x6a5842 } }, // dark brown, forked tail
  [ID.WHISTLING_KITE]: { plan: 'raptor', len: 0.55, span: 1.35, c: { body: 0x9a8062, dark: 0x3a2c1e, belly: 0xc8b898, tail: 0xb09a78, bill: 0x6a625a, nape: 0xd8c8a8 } }, // pale sandy-brown, rounded tail
  [ID.BROWN_FALCON]: { plan: 'raptor', len: 0.45, span: 0.9, c: { body: 0x6a5238, dark: 0x2a2018, belly: 0xe0d0b0, tail: 0x6a5238, bill: 0x6a6a6e, nape: 0x7a6044 } }, // brown above, pale below, dark moustache
  [ID.WEDGE_TAIL]: { plan: 'raptor', len: 0.95, span: 2.2, c: { body: 0x3a2e24, dark: 0x1a1410, belly: 0x4a3a2c, tail: 0x3a2e24, bill: 0xc8bea0, nape: 0x8a5a36 } }, // dark brown, rufous nape, long wedge tail
  [ID.DINGO]: { plan: 'quadruped', len: 1.2, legH: 0.5, bodyH: 0.3, bodyW: 0.2, head: 0.22, hump: 0, tail: 0.4, ears: 0.1, snout: 0.12, c: { body: 0xc89a5a, dark: 0x6a4a2a, legs: 0xd8b078, belly: 0xf0e0c0, accent: 0xf6f0e0 } }, // ginger, white feet and tail tip
  [ID.CAT]: { plan: 'quadruped', len: 0.8, legH: 0.22, bodyH: 0.2, bodyW: 0.16, head: 0.17, hump: 0, tail: 0.3, ears: 0.07, snout: 0.05, c: { body: 0x7a6a56, dark: 0x2e261e, legs: 0x7a6a56, belly: 0xc8baa0 } }, // grey-brown tabby
  [ID.KING_BROWN]: { plan: 'snake', len: 2.2, c: { body: 0x8a5a38, dark: 0x4a3020, belly: 0xe0c498 } }, // coppery brown, broad head
  [ID.GOANNA]: { plan: 'quadruped', len: 1.2, legH: 0.12, bodyH: 0.14, bodyW: 0.14, head: 0.14, hump: 0, tail: 0.6, ears: 0, snout: 0.1, c: { body: 0x3a3228, dark: 0x1c1812, legs: 0x3a3228, belly: 0xc8b890, accent: 0xe8d890 } }, // dark with yellow spots
});

/** Figure file names by species and pose (see the header): `ground` is the standing figure (birds: perched, or the walking bird), `flight` the flying one. */
export const FIGURES = Object.freeze({
  [ID.PALE_RAT]: { ground: 'pale-field-rat' }, [ID.DELICATE_MOUSE]: { ground: 'delicate-mouse' }, [ID.MELOMYS]: { ground: 'grassland-melomys' },
  [ID.BANDICOOT]: { ground: 'northern-brown-bandicoot' }, [ID.QUOLL]: { ground: 'northern-quoll' }, [ID.FRILLNECK]: { ground: 'frill-necked-lizard' },
  [ID.WALLABY]: { ground: 'agile-wallaby' }, [ID.WALLAROO]: { ground: 'antilopine-wallaroo' },
  [ID.PIGEON]: { ground: 'partridge-pigeon-ground', flight: 'partridge-pigeon-flight' },
  [ID.CURLEW]: { ground: 'bush-stone-curlew-ground', flight: 'bush-stone-curlew-flight' },
  [ID.QUAIL]: { ground: 'brown-quail-ground', flight: 'brown-quail-flight' },
  [ID.MAGPIE_LARK]: { ground: 'magpie-lark-perch', flight: 'magpie-lark-flight' },
  [ID.FRIARBIRD]: { ground: 'silver-crowned-friarbird-perch', flight: 'silver-crowned-friarbird-flight' },
  [ID.KOOKABURRA]: { ground: 'blue-winged-kookaburra-perch', flight: 'blue-winged-kookaburra-flight' },
  [ID.BLACK_KITE]: { ground: 'black-kite-perch', flight: 'black-kite-flight' },
  [ID.WHISTLING_KITE]: { ground: 'whistling-kite-perch', flight: 'whistling-kite-flight' },
  [ID.BROWN_FALCON]: { ground: 'brown-falcon-perch', flight: 'brown-falcon-flight' },
  [ID.WEDGE_TAIL]: { ground: 'wedge-tailed-eagle-perch', flight: 'wedge-tailed-eagle-flight' },
  [ID.DINGO]: { ground: 'dingo' }, [ID.CAT]: { ground: 'feral-cat' }, [ID.KING_BROWN]: { ground: 'mulga-snake' }, [ID.GOANNA]: { ground: 'yellow-spotted-monitor' },
});
