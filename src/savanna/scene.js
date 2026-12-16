// African savanna biome: how the scene LOOKS in the 3-D view (view3d.js), the ground colours (look.js) and the 2-D glyphs (render.js).
// Pure data and small pure helpers, no DOM, importable in Node; imports contracts.js only. Rendering, not model: nothing here feeds
// the simulation, and every number is illustrative (hand-set to read as a dry-season savanna: pale-blue sky into dusty tan haze,
// straw-gold grass, flat-topped umbrella-thorn acacia, grey thorn scrub, red termite spires, granite kopjes, red lateritic soil,
// pale sand river banks). Nothing here is used when BIOME is 'plains'.
import { Cover } from '../contracts.js';

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------- sky, light and haze ----------
export const SKY = Object.freeze({ top: '#79a3cf', mid: '#c2cdd0', horizon: '#ead6ae' }); // illustrative: pale blue zenith into a warm dusty-tan horizon
export const FOG_COLOR = 0xe6d2ac; // illustrative: dust haze, close to the sky horizon colour so the far ground melts into it
export const SUN_COLOR = 0xffe2b8; // illustrative: slightly warmer than the plains sun (0xfff2df)
export const HEMI_SKY = 0xdde3e8; // illustrative: hemisphere light from above, a touch of blue in the dust
export const HEMI_GROUND = 0x92703f; // illustrative: warm bounce off sun-baked ground (plains 0x6e5f44)
export const SKY_SHEEN = Object.freeze([0.74, 0.72, 0.62]); // illustrative: sky colour the water reflects at grazing angles, dusty to match the horizon

// ---------- ground and soil ----------
/** Ground colour overrides on top of the savanna tables (src/savanna/tables.js COVER_COLOR), merged in look.js. */
export const COVER_COLOR = Object.freeze({
  [Cover.SHORTGRASS]: hex(0xb8aa68), // illustrative: grazed lawn, golden-straw
  [Cover.MIXEDGRASS]: hex(0xc2a65a), // illustrative: tall dry red-oat grass, gold
  [Cover.SHRUB]: hex(0x8d8b68), // illustrative: thorn scrub on grey-green ground
  [Cover.RIPARIAN_TREE]: hex(0x7a8248), // illustrative: shade under riverine trees, only a little green
  [Cover.WATER]: hex(0x59664c), // illustrative: muddy green
  [Cover.ROCK]: hex(0xab917c), // illustrative: warm granite kopje, pinkish grey
});
export const SOIL_LATERITE = Object.freeze([0.56, 0.3, 0.2]); // illustrative: bare and slope soil in the terrain shader, red lateritic earth (plains [0.58, 0.5, 0.4])
export const SOIL_SAND = Object.freeze([0.85, 0.77, 0.58]); // illustrative: creek banks, pale river sand
export const SAND_WET = Object.freeze([0.02, 0.3]); // illustrative: shader damp-shore field range over which the soil turns from laterite to pale sand
export const WATER_DEEP = Object.freeze([0.2, 0.27, 0.2]); // illustrative: open water, muddier and greener than the plains water
export const WATER_SHALLOW = Object.freeze([0.4, 0.38, 0.27]); // illustrative: shore shallows, silty tan-green

// ---------- grass ----------
/** Dry-season grass tufts by cover: real tuft height range (m) and colour. Greener only in the swale and under riverine trees. */
export const GRASS = Object.freeze({
  [Cover.SHORTGRASS]: { hMin: 0.1, hMax: 0.3, color: hex(0xc4b06c) }, // illustrative
  [Cover.MIXEDGRASS]: { hMin: 0.4, hMax: 1.0, color: hex(0xd0b25a) }, // illustrative: tall gold red-oat grass
  [Cover.TALLGRASS_SWALE]: { hMin: 0.8, hMax: 1.5, color: hex(0xa2a652) }, // illustrative: the greener vlei
  [Cover.COLONY_CLIPPED]: { hMin: 0.06, hMax: 0.06, color: hex(0xc6b480) }, // illustrative: grazed bare-sand warren
  [Cover.SHRUB]: { hMin: 0.35, hMax: 0.35, color: hex(0xb8aa6c) }, // illustrative: straw under scrub
  [Cover.RIPARIAN_TREE]: { hMin: 0.5, hMax: 0.5, color: hex(0x8c9a4c) }, // illustrative: green under riverine trees
});

/** Grass tuft { h (m), color [r, g, b] 0-1 } for a sample's cover and vegetation height, or null where no grass grows. */
export function grassSpec(cover, veg) {
  const g = GRASS[cover];
  if (!g) return null;
  return { h: clamp(Number.isFinite(veg) ? veg : 0, g.hMin, g.hMax), color: g.color };
}

// ---------- acacia (umbrella thorn) ----------
export const ACACIA = Object.freeze({
  heightK: 0.55, // illustrative: drawn tree height as a fraction of the feature height (the plains cottonwood is 12-20 m, an umbrella thorn 6-10 m)
  trunkFrac: 0.68, // illustrative: fraction of the height that is bare trunk, under the crown
  trunkR: 0.3, // illustrative: trunk base radius, m (the plains natural trunk is 0.45)
  trunkOverlap: 0.1, // illustrative: trunk runs this fraction of the height up into the crown
  leanMax: 0.2, // illustrative: largest main-trunk lean from vertical, radians
  forkAt: 0.42, // illustrative: fraction of the trunk height where the second limb leaves it
  forkLean: 0.5, // illustrative: lean of the second limb, radians
  forkLen: 0.62, // illustrative: second limb length as a fraction of the trunk height
  forkR: 0.7, // illustrative: second limb radius as a fraction of the trunk radius
  crownK: 0.6, // illustrative: crown semi-axis as a fraction of the height above the bare trunk (the crown is flattened further by `flat`)
  flat: 0.4, // illustrative: crown height factor (flattened umbrella)
  spread: 1.35, // illustrative: crown width factor
  crownRgb: Object.freeze([0.43, 0.45, 0.31]), // illustrative: olive-grey crown, multiplied by a per-lobe brightness
  barkRgb: hex(0x71675a), // illustrative: grey-brown bark
});

/**
 * Trunk and fork geometry for one acacia, from its drawn height H (m) and four numbers u0..u3 in [0, 1) (hashes of the tree id).
 * Euler (rx, ry) in the three.js XYZ order tilt a +Z trunk toward (sin ry, -sin rx cos ry). Offsets are from the trunk base: (ox, oy)
 * is where the middle of the crown sits, (fx, fy, fz) where the second limb leaves the main trunk.
 * Returns { trunkH, rx, ry, forkH, fz, fx, fy, frx, fry, ox, oy }; forkH is the second limb's length.
 */
export function acaciaForm(H, u0, u1, u2, u3) {
  const A = ACACIA;
  const trunkH = H * (A.trunkFrac + A.trunkOverlap);
  const m = A.leanMax * u0, th = 6.2831853 * u1;
  const tx = m * Math.cos(th), ty = m * Math.sin(th); // main trunk top direction (x, y components)
  const ry = Math.asin(clamp(tx, -0.99, 0.99)), rx = -Math.asin(clamp(ty / Math.cos(ry), -0.99, 0.99));
  const fz = trunkH * A.forkAt;
  const fx = fz * tx, fy = fz * ty;
  const th2 = th + Math.PI + (u2 - 0.5) * 1.2, m2 = A.forkLean * (0.7 + 0.6 * u3);
  const ux = m2 * Math.cos(th2), uy = m2 * Math.sin(th2);
  const fry = Math.asin(clamp(ux, -0.99, 0.99)), frx = -Math.asin(clamp(uy / Math.cos(fry), -0.99, 0.99));
  const forkH = trunkH * A.forkLen;
  const topX = trunkH * tx, topY = trunkH * ty, fTopX = fx + forkH * ux, fTopY = fy + forkH * uy;
  return { trunkH, rx, ry, forkH, fz, fx, fy, frx, fry, ox: (topX + fTopX) / 2, oy: (topY + fTopY) / 2 };
}

// ---------- thorn scrub ----------
export const SCRUB = Object.freeze({
  keep: 0.65, // illustrative: fraction of the plains shrub sites that get a bush (sparser)
  heightK: 0.7, // illustrative: lower than the plains sagebrush
  widthK: 1.3, // illustrative: and wider
  rgb: Object.freeze([0.5, 0.5, 0.38]), // illustrative: olive-grey thorn scrub, times a per-bush brightness
});

// ---------- termite mounds ----------
export const TERMITE = Object.freeze({
  hMin: 0.6, hMax: 1.5, // illustrative: spire height range, m
  hBase: 0.45, hPerR: 0.6, // illustrative: spire height = hBase + hPerR x feature radius (m), before the per-mound spread
  spread: 0.3, // illustrative: per-mound height variation, +- half of this fraction
  baseK: 0.3, // illustrative: spire base radius as a fraction of its height
  baseMin: 0.12, // illustrative: smallest base radius, m
  topK: 0.2, // illustrative: top radius as a fraction of the base radius (a blunt spire)
  cap: 4096, // illustrative: most spires drawn
  rgb: Object.freeze([0.62, 0.33, 0.21]), // illustrative: red earth, times a per-mound brightness
  css: '#b4562f', // illustrative: 2-D dot colour
  cssEdge: '#5a2a16', // illustrative: 2-D dot outline
});
/** True for the feature kinds drawn as burrow and den mounds (2-D glyphs, both biomes). */
export const isMoundKind = (kind) => /mound|den/.test(kind);
/** The mounds the savanna draws as termite spires: the plains' harvester-ant mounds. Burrow mounds and dens stay low burrow mounds (the warren). */
export const isTermiteKind = (kind) => kind === 'ant_mound';

/** Spire { h (m), r (m, base radius) } for a mound feature of footprint radius r, with u in [0, 1) the per-mound spread. */
export function termiteSpire(r, u = 0.5) {
  const T = TERMITE;
  const h = clamp((T.hBase + T.hPerR * Math.max(0, Number(r) || 0)) * (1 - T.spread / 2 + T.spread * u), T.hMin, T.hMax);
  return { h, r: Math.max(T.baseMin, h * T.baseK) };
}

// ---------- 2-D map glyphs ----------
export const GLYPH = Object.freeze({
  rock: '#a8907c', // illustrative: granite kopje stone (plains #8d8f8b)
  snag: '#4a3f33', // illustrative: dead tree, dark grey-brown
});
