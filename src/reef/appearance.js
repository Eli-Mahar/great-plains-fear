// Caribbean reef biome: species APPEARANCE entries for the 3-D view (look.js merges them into its table; the ids never overlap with the plains
// and savanna ids). Pure data, importable in Node. Rendering, not model: nothing here feeds the simulation. Lengths `len` (m) are typical adult
// sizes (FishBase common lengths, rounded; stingray `len` is the disc width, dolphin and sharks total length); proportions and colours are
// illustrative, hand-set for recognisability.
//
// Body plans (look.js bodyParts builds each from primitives until a sculpted figure exists in src/models/):
//  'fish'    fusiform or compressed teleost. depth: body height / len; width: body width / len; tail: 'fork'|'lunate'|'round'|'truncate';
//            tailH: caudal fin height / len; snout: pointed snout length / len; tube: long tubular snout (trumpetfish); eye: eye radius / len;
//            pat: markings (see look.js addPattern): bars, stripe, back (dorsal band), rear (pale rear), spots; c: colours { body, dark, belly, fin, accent }.
//  'eel'     moray: long, thin, tapering, rear segments sway.   'ray'  stingray: flat disc, margins flap, whip tail.
//  'shark'   reef and nurse shark.   'dolphin'  bottlenose dolphin, flukes beat up and down.   'lobster'  spiny lobster with long antennae.
export const REEF_PLANS = Object.freeze(['fish', 'eel', 'ray', 'shark', 'dolphin', 'lobster']);

export const APPEARANCE = Object.freeze({
  'bicolor-damselfish': { plan: 'fish', len: 0.08, depth: 0.42, width: 0.2, tail: 'round', tailH: 0.3, eye: 0.035, snout: 0.02,
    pat: [{ k: 'rear', x: -0.02, c: 'accent' }], c: { body: 0x3a2a22, dark: 0x2a1e1a, belly: 0x3a2a22, fin: 0x3a2a22, accent: 0xe9dcae } }, // dark front, pale rear
  'blue-chromis': { plan: 'fish', len: 0.12, depth: 0.3, width: 0.16, tail: 'fork', tailH: 0.34, eye: 0.03, snout: 0.02,
    pat: [{ k: 'back', c: 'dark' }], c: { body: 0x2f7fe8, dark: 0x1a4fc0, belly: 0x6aa8f0, fin: 0x2a6ad8, accent: 0x9fd0ff } },
  'bluehead-wrasse': { plan: 'fish', len: 0.12, depth: 0.22, width: 0.14, tail: 'round', tailH: 0.2, eye: 0.025, snout: 0.03,
    pat: [{ k: 'bars', xs: [0.24, 0.17], c: 'dark', w: 0.03 }, { k: 'bars', xs: [0.2], c: 'belly', w: 0.03 }, { k: 'head', x: 0.28, c: 'accent' }],
    c: { body: 0x4e9a52, dark: 0x16160f, belly: 0xf2f2ea, fin: 0x4e9a52, accent: 0x2a62d8 } }, // blue head, black and white bars, green body
  'french-grunt': { plan: 'fish', len: 0.17, depth: 0.28, width: 0.15, tail: 'fork', tailH: 0.3, eye: 0.028, snout: 0.03,
    pat: [{ k: 'stripe', z: 0.1, c: 'accent', x0: -0.25, x1: 0.3 }, { k: 'stripe', z: -0.04, c: 'accent', x0: -0.25, x1: 0.3 }, { k: 'stripe', z: 0.22, c: 'accent', x0: -0.2, x1: 0.28 }],
    c: { body: 0xd8e6f0, dark: 0x6a8aa8, belly: 0xf4f4ee, fin: 0xf2d24a, accent: 0xf4c82c } }, // yellow stripes on blue-white
  'stoplight-parrotfish': { plan: 'fish', len: 0.38, depth: 0.3, width: 0.2, tail: 'lunate', tailH: 0.3, eye: 0.018, snout: 0.03,
    pat: [{ k: 'spot', x: -0.38, z: 0, c: 'accent', r: 0.05 }], c: { body: 0x3e8a5a, dark: 0x2a6a46, belly: 0xe05a2a, fin: 0x2e7a8a, accent: 0xf2d02c } }, // green, red-orange belly, yellow tail spot
  'blue-tang': { plan: 'fish', len: 0.25, depth: 0.5, width: 0.14, tail: 'lunate', tailH: 0.45, eye: 0.025, snout: 0.03,
    pat: [{ k: 'spot', x: -0.38, z: 0, c: 'accent', r: 0.035 }], c: { body: 0x2a4fc0, dark: 0x16208a, belly: 0x3a62d0, fin: 0x1c2ea0, accent: 0xf2e04a } },
  'longspine-squirrelfish': { plan: 'fish', len: 0.25, depth: 0.3, width: 0.15, tail: 'fork', tailH: 0.32, eye: 0.05, snout: 0.02,
    pat: [{ k: 'stripe', z: 0.05, c: 'accent', x0: -0.2, x1: 0.25 }, { k: 'stripe', z: -0.08, c: 'accent', x0: -0.2, x1: 0.25 }], c: { body: 0xd0382c, dark: 0xa8241c, belly: 0xe89a8a, fin: 0xd0382c, accent: 0xf2d6d0 } }, // red, big eye
  'yellowhead-jawfish': { plan: 'fish', len: 0.08, depth: 0.2, width: 0.14, tail: 'round', tailH: 0.2, eye: 0.05, snout: 0.01,
    pat: [{ k: 'head', x: 0.22, c: 'accent' }], c: { body: 0xb8d6e8, dark: 0x8ab6d0, belly: 0xdcecf4, fin: 0xb8d6e8, accent: 0xf2d02c } },
  'caribbean-spiny-lobster': { plan: 'lobster', len: 0.2, c: { body: 0x9a7a52, dark: 0x5a4430, belly: 0xc9b28a, accent: 0xe8dcc0 } }, // mottled tan-brown, long antennae
  'sharknose-goby': { plan: 'fish', len: 0.04, depth: 0.16, width: 0.12, tail: 'round', tailH: 0.16, eye: 0.05, snout: 0.03,
    pat: [{ k: 'stripe', z: 0.0, c: 'accent', x0: -0.4, x1: 0.35 }], c: { body: 0x16160f, dark: 0x0a0a08, belly: 0x2a2a26, fin: 0x16160f, accent: 0x2a8ae8 } }, // black with an electric-blue stripe
  'yellowtail-snapper': { plan: 'fish', len: 0.4, depth: 0.27, width: 0.16, tail: 'fork', tailH: 0.35, eye: 0.02, snout: 0.05,
    pat: [{ k: 'stripe', z: 0.04, c: 'accent', x0: -0.3, x1: 0.35 }], c: { body: 0x8aa8c0, dark: 0x4a6a8a, belly: 0xf0eee4, fin: 0xf2d02c, accent: 0xf2d02c } }, // yellow lateral stripe and tail
  'bar-jack': { plan: 'fish', len: 0.5, depth: 0.28, width: 0.15, tail: 'fork', tailH: 0.34, eye: 0.018, snout: 0.05, lowerDark: true,
    pat: [{ k: 'back', c: 'dark' }, { k: 'stripe', z: 0.1, c: 'dark', x0: -0.3, x1: 0.35 }], c: { body: 0xc0ccd0, dark: 0x1c2a3a, belly: 0xf2f4f2, fin: 0x8a9aa4, accent: 0xf0d870 } }, // silver, dark back stripe into the lower tail lobe
  graysby: { plan: 'fish', len: 0.3, depth: 0.28, width: 0.2, tail: 'round', tailH: 0.3, eye: 0.022, snout: 0.05,
    pat: [{ k: 'spots', n: 26, c: 'dark' }], c: { body: 0x9a8a78, dark: 0x6a3a28, belly: 0xc0b098, fin: 0x8a7a68, accent: 0x6a3a28 } }, // grey-brown with red-brown spots
  trumpetfish: { plan: 'fish', len: 0.6, depth: 0.1, width: 0.07, tail: 'truncate', tailH: 0.1, eye: 0.012, snout: 0.0, tube: 0.16,
    pat: [{ k: 'stripe', z: 0.0, c: 'accent', x0: -0.3, x1: 0.2 }], c: { body: 0x9a7a3a, dark: 0x6a4e22, belly: 0xc8aa5a, fin: 0x9a7a3a, accent: 0xd8c050 } }, // long tube snout, brown and yellow
  'green-moray': { plan: 'eel', len: 1.5, c: { body: 0x5a7a34, dark: 0x3e5a24, belly: 0x8a9a4a, accent: 0xe8d870 } }, // uniform green (a yellow mucus coat over blue-grey skin)
  'nassau-grouper': { plan: 'fish', len: 0.8, depth: 0.3, width: 0.2, tail: 'round', tailH: 0.3, eye: 0.018, snout: 0.06,
    pat: [{ k: 'bars', xs: [0.2, 0.08, -0.06, -0.18], c: 'dark', w: 0.035 }], c: { body: 0xb89a6a, dark: 0x4a3426, belly: 0xe0d0b0, fin: 0xa88a5a, accent: 0x4a3426 } }, // tan with dark bars
  'great-barracuda': { plan: 'fish', len: 1.4, depth: 0.12, width: 0.09, tail: 'fork', tailH: 0.2, eye: 0.012, snout: 0.1,
    pat: [{ k: 'spots', n: 12, c: 'dark' }], c: { body: 0x9aaab0, dark: 0x2a3036, belly: 0xe8ecec, fin: 0x6a767a, accent: 0x2a3036 } }, // silver, dark blotches
  'caribbean-reef-shark': { plan: 'shark', len: 2.2, shape: 'reef', c: { body: 0x6c7880, dark: 0x4a5258, belly: 0xe8eae6, fin: 0x5a666e, accent: 0x2a2e32 } }, // grey, white belly
  'nurse-shark': { plan: 'shark', len: 2.5, shape: 'nurse', c: { body: 0x9a8260, dark: 0x6e5a40, belly: 0xc8b890, fin: 0x8a7252, accent: 0x6e5a40 } }, // tan-brown, barbels
  'southern-stingray': { plan: 'ray', len: 1.2, c: { body: 0x8a806c, dark: 0x5e5646, belly: 0xece8dc, accent: 0x4a4438 } }, // grey-brown disc, whip tail
  // REEF-1 (toggle only, src/reef/lionfish.js): the invasive red lionfish. len = typical adult total length (illustrative; Albins & Hixon's transplanted fish were 11.8-28.5 cm).
  // `fan` asks the primitive body for broad pectoral fans and tall dorsal spines (reef/figures.js); the sculpted figure is src/models/red-lionfish.js.
  'red-lionfish': { plan: 'fish', len: 0.25, depth: 0.32, width: 0.2, tail: 'round', tailH: 0.22, eye: 0.03, snout: 0.02, fan: true,
    pat: [{ k: 'bars', xs: [0.3, 0.2, 0.1, 0.0, -0.1, -0.2], c: 'dark', w: 0.03 }], c: { body: 0xf0e2d0, dark: 0x7a1a12, belly: 0xf6ece0, fin: 0xb0281a, accent: 0x7a1a12 } }, // maroon and cream bands
  'bottlenose-dolphin': { plan: 'dolphin', len: 2.6, c: { body: 0x7a8690, dark: 0x4e5a64, belly: 0xdfe4e6, accent: 0x3a444c } }, // grey, countershaded
});
