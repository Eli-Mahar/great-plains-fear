// Caribbean reef biome: how the scene LOOKS in the 3-D view (view3d.js), the seabed colours (look.js) and the 2-D glyphs (render.js).
// Pure data and small pure helpers, no DOM, importable in Node; imports contracts.js only. Rendering, not model: nothing here feeds the
// simulation, and every number is illustrative (hand-set to read as clear tropical water over pale carbonate sand: turquoise shallows into
// deep blue, soft caustic light on the seabed, tan branching coral, rounded brain and boulder coral, purple gorgonian fans and whips,
// green seagrass). Nothing here is used when BIOME is not 'reef'.
import { Cover } from '../contracts.js';

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------- water, light and visibility ----------
export const SKY = Object.freeze({ top: '#2f8fa6', mid: '#1f7894', horizon: '#47a9b4' }); // illustrative: the water column seen from inside, bright turquoise overhead into a deeper blue-green
export const FOG_COLOR = 0x2b8ea4; // illustrative: blue-green water, close to the sky horizon colour so distant reef melts into it
export const SUN_COLOR = 0xfff8e8; // illustrative: sunlight filtered a little blue-white by the surface
export const HEMI_SKY = 0xa8dde8; // illustrative: light scattered from the water above
export const HEMI_GROUND = 0x2a6e7c; // illustrative: blue-green bounce off the seabed
export const VISIBILITY_M = 28; // illustrative: how far a diver sees in clear Caribbean water (20-30 m reads well)
export const SOIL = Object.freeze([0.5, 0.46, 0.38]); // illustrative: steep reef flanks in the terrain shader, a grey-brown carbonate rock (plains soil is tan)
export const ABSORB = Object.freeze({ rgb: [0.06, 0.02, 0.008], deep: [0.03, 0.2, 0.3] }); // illustrative: per-metre-of-depth light loss by colour (red goes first), and the colour deep water tends toward
export const CAUSTIC = Object.freeze({ scale: 0.55, speed: 0.55, strength: 0.28, fadeDepthM: 18, fadeDistM: [120, 350] }); // illustrative: ripple-light pattern: wave number (rad/m), drift speed, brightness swing, depth by which it has faded out
export const SURFACE = Object.freeze({ color: 0x69c6d6, opacity: 0.2 }); // illustrative: the translucent water surface plane at z = 0

/** Fog { near, far } (m) for a camera orbit distance: it scales with the orbit like the plains haze so the whole frame stays viewable from far, and closes to about VISIBILITY_M near the reef. */
export function fogRange(dist) {
  const d = Math.max(0, Number(dist) || 0);
  return { near: d * 1.05 + 4, far: d * 1.05 + 4 + VISIBILITY_M * 1.4 + d * 1.2 };
}

// ---------- seabed ----------
export const SAND = Object.freeze(hex(0xd8cfae)); // illustrative: carbonate sand albedo (matches src/reef/tables.js COVER_COLOR for SHORTGRASS)
/** Ground colour overrides on top of src/reef/tables.js COVER_COLOR, merged in look.js. */
export const COVER_COLOR = Object.freeze({
  [Cover.RIPARIAN_TREE]: hex(0xb9a98a), // illustrative: sand under a sea fan (the fan itself is drawn as an object)
  [Cover.ROCK]: hex(0x8a8265), // illustrative: reef rock and spurs, olive-brown with algae
  [Cover.WATER]: hex(0xb4b08c), // illustrative: emergent crest, pale bleached rubble
});

// ---------- seagrass ----------
/** Seagrass blades by cover: real blade height range (m) and colour. Sand (SHORTGRASS) and the halo have none. Turtle grass is 10-30 cm; the dense bed is a little taller. */
export const GRASS = Object.freeze({
  [Cover.MIXEDGRASS]: { hMin: 0.2, hMax: 0.4, color: hex(0x6f9a4c) }, // illustrative
  [Cover.TALLGRASS_SWALE]: { hMin: 0.3, hMax: 0.55, color: hex(0x4f8a3c) }, // illustrative
});
/** Grass tuft { h (m), color [r, g, b] 0-1 } for a sample's cover and vegetation height, or null where nothing grows. */
export function grassSpec(cover, veg) {
  const g = GRASS[cover];
  if (!g) return null;
  return { h: clamp(Number.isFinite(veg) ? veg : 0, g.hMin, g.hMax), color: g.color };
}

// ---------- coral and gorgonians ----------
export const CORAL_HEAD = Object.freeze({
  hK: 0.55, hMin: 0.35, // illustrative: dome semi-height as a fraction of the footprint radius (never lower than hMin, m)
  rK: 1.12, // illustrative: dome semi-width as a fraction of the feature radius
  sink: 0.25, // illustrative: fraction of the dome below the seabed
  palette: Object.freeze([hex(0xc09a62), hex(0xb8a074), hex(0xc27c64), hex(0xa8a070)]), // illustrative: brain and boulder coral, tan, buff and a pinkish brown (the blue water light pulls them toward green)
});
export const BRANCHING = Object.freeze({
  arms: 9, // illustrative: branches per clump
  hK: 1.0, // illustrative: clump height as a fraction of the feature veg height
  widthK: 1.2, // illustrative: clump spread as a fraction of the feature radius
  palette: Object.freeze([hex(0xc2a15e), hex(0xb08d4e), hex(0xcdb27a)]), // illustrative: staghorn and elkhorn, honey-tan to pale tips
});
export const GORGONIAN = Object.freeze({
  hK: 0.9, // illustrative: height as a fraction of the feature veg height
  fanShare: 0.6, // illustrative: share that are broad sea fans, the rest are whips and plumes
  fanW: 0.45, // illustrative: fan half-width as a fraction of its height
  palette: Object.freeze([hex(0x9a5a8c), hex(0x7e5aa0), hex(0xb2748e), hex(0x8a4a70)]), // illustrative: purple and mauve sea fans
  whipPalette: Object.freeze([hex(0x8a6c9a), hex(0xb89a6c), hex(0x6c5a8a)]), // illustrative: sea rods and whips
});

const pick = (arr, u) => arr[Math.min(arr.length - 1, Math.floor(u * arr.length))];

/** Dome for one coral head of footprint radius r: { rx, ry, rz (semi-axes, m), lift (m above the seabed of the centre), rgb [r, g, b], rot }. u0..u2 are hashes of the head id in [0, 1). */
export function coralHeadForm(r, u0 = 0.5, u1 = 0.5, u2 = 0.5) {
  const C = CORAL_HEAD, rr = Math.max(0.2, Number(r) || 0.5) * C.rK;
  const rz = Math.max(C.hMin, rr * C.hK) * (0.8 + 0.4 * u0);
  const v = 0.85 + 0.3 * u1;
  const c = pick(C.palette, u2);
  return { rx: rr, ry: rr * (0.8 + 0.3 * u1), rz, lift: rz * (1 - 2 * C.sink), rgb: [c[0] * v, c[1] * v, c[2] * v], rot: u0 * 6.283 };
}

/** Clump for one branching coral of feature radius r and veg height h (m): { w (spread radius), h, rgb, rot }. */
export function branchingForm(r, h, u0 = 0.5, u1 = 0.5) {
  const B = BRANCHING;
  const v = 0.85 + 0.3 * u0;
  const c = pick(B.palette, u1);
  return { w: Math.max(0.4, Number(r) || 1) * B.widthK, h: Math.max(0.4, Number(h) || 1) * B.hK, rgb: [c[0] * v, c[1] * v, c[2] * v], rot: u0 * 6.283 };
}

/** Gorgonian for a feature of veg height h (m): { kind: 'fan'|'whip', w (fan half-width), h, rgb, rot }. u0..u2 are hashes of the id. */
export function gorgonianForm(h, u0 = 0.5, u1 = 0.5, u2 = 0.5) {
  const G = GORGONIAN, H = Math.max(0.4, Number(h) || 1) * G.hK * (0.85 + 0.3 * u0);
  const fan = u1 < G.fanShare;
  const c = fan ? pick(G.palette, u2) : pick(G.whipPalette, u2);
  const v = 0.85 + 0.3 * u0;
  return { kind: fan ? 'fan' : 'whip', w: H * G.fanW, h: H, rgb: [c[0] * v, c[1] * v, c[2] * v], rot: u1 * 6.283 };
}

// ---------- 2-D map ----------
export const GLYPH = Object.freeze({
  patch: '#7a6f46', // illustrative: patch reef outline (dark olive)
  head: '#a38d52', // illustrative: coral head dot
  branching: '#c9a85c', // illustrative: branching coral dot
  gorgonian: '#a8609a', // illustrative: sea fan dot
  rubble: '#b9b098', // illustrative: rubble patch
  halo: '#efe8cc', // illustrative: grazing halo edge
  burrow: '#5e5238', // illustrative: jawfish burrow ring
  rock: '#8a8265', // illustrative: reef rock stone (plains #8d8f8b)
  snag: '#6c6a60', // illustrative: dead coral
});
/** Depth ramp for the 2-D map: shallow turquoise to deep blue. Returns [r, g, b] 0-255 for a seabed depth in metres. */
export const DEPTH_RAMP = Object.freeze({ shallow: [150, 226, 214], deep: [10, 52, 112], maxM: 25 }); // illustrative: maxM is the frame's deepest water (about 21 m, src/reef/terrain.js)
export function depthRgb(depthM) {
  const R = DEPTH_RAMP, t = clamp((Number(depthM) || 0) / R.maxM, 0, 1);
  const u = Math.pow(t, 0.8);
  return mix3(R.shallow, R.deep, u).map((v) => Math.round(v));
}
/** Smell puff colour for the 2-D map (faint green-yellow, drawn translucent). */
export const PLUME_RGB = Object.freeze([196, 216, 70]); // illustrative
/** Cover tints on the depth ramp in the 2-D map: [r, g, b, weight 0-1], so seagrass, reef rock and the bare halo read through the blue. */
export const MAP_TINT = Object.freeze({
  [Cover.SHORTGRASS]: [222, 214, 180, 0.35], // illustrative: sand
  [Cover.MIXEDGRASS]: [72, 140, 104, 0.4], // illustrative: seagrass
  [Cover.TALLGRASS_SWALE]: [52, 118, 88, 0.5], // illustrative: dense seagrass
  [Cover.COLONY_CLIPPED]: [236, 232, 200, 0.55], // illustrative: bare grazing halo, pale sand
  [Cover.MOUND]: [163, 141, 82, 0.6], // illustrative: coral head
  [Cover.WALLOW]: [190, 182, 154, 0.5], // illustrative: rubble
  [Cover.SHRUB]: [190, 160, 92, 0.6], // illustrative: branching coral
  [Cover.RIPARIAN_TREE]: [168, 96, 154, 0.6], // illustrative: gorgonians
  [Cover.WATER]: [196, 190, 150, 0.85], // illustrative: emergent crest
  [Cover.SNAG]: [140, 136, 126, 0.5], // illustrative: dead coral
  [Cover.ROCK]: [124, 112, 78, 0.65], // illustrative: reef rock
});
export const WATER_SOUND_SPEED = 1500; // m/s, RESEARCH §14 (the same value as src/reef/cues.js WATER.SOUND_SPEED), so the 2-D call rings expand at the underwater speed
/** Map colour [r, g, b] 0-255 for a seabed sample: the depth ramp tinted by its cover. */
export function mapRgb(s) {
  const d = depthRgb(-(Number(s.dtm) || 0)), t = MAP_TINT[s.cover];
  if (!t) return d;
  return [0, 1, 2].map((i) => Math.round(d[i] + (t[i] - d[i]) * t[3]));
}

// ---------- 3-D legibility and texture (view3d.js) ----------
export const MIN_LEN_ANGLE = 0.022; // illustrative: a reef figure is drawn at least 0.022 x camera distance long (about 18 px at 800 px tall); the plains use 0.008
export const MAX_BOOST_M = 8; // illustrative: the largest a far figure is scaled up to (m), so a whole-frame view shows specks, not 30 m fish
/** Drawn body length (m) for a reef figure of real length len (m) at camera distance dist (m): never under MIN_LEN_ANGLE x dist, and the boost is capped at MAX_BOOST_M. */
export function figureLen(len, dist) {
  const l = Math.max(0, Number(len) || 0), d = Math.max(0, Number(dist) || 0);
  return Math.max(l, Math.min(MAX_BOOST_M, MIN_LEN_ANGLE * d));
}
export const ROCK_TEX = Object.freeze({ // illustrative: the procedural rock and coral texture (GLSL value noise in world space, deterministic, no image files)
  scales: [1.1, 3.7, 11], amps: [0.4, 0.32, 0.24], // noise wave numbers (rad/m) and brightness swings
  patchScale: 0.7, patchLo: 0.5, patchHi: 0.68, patchMix: 0.55, // coral colour patches: noise scale, threshold band, how far the rock colour moves toward the patch colour
  patch: Object.freeze([hex(0xc09a62), hex(0xc27c64), hex(0x8a9a58)]), // illustrative: buff, pinkish and green-brown coral patches
});
export const PUFF_LIFT_M = 1.2; // illustrative: height of a drawn smell puff's centre above the seabed (m)
export const PUFF_FLAT = 0.5; // illustrative: a puff is drawn flattened to this fraction of its radius in height
