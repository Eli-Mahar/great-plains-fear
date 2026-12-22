// Upper Mississippi biome 3-D look (mirrors src/arctic/scene.js and src/amazon/scene.js): sky and haze, bed and ground colours, the ground layer, floodplain
// trees, the apron's limestone bluffs, and the water: a surface mesh with an animated flow shader, cue streaks, wing-dam rock and riffles, snags, the beaver
// lodge, barge tows and the underwater cut-away. The pure parts (constants, colours, lists, mesh data) run in Node and are tested; createRiverScene(THREE, ctx)
// builds the three.js objects and is called by view3d.js only when biome.js RIVERINE is true. Rendering only, never read by the model. Every value is
// illustrative (hand-set for legibility), not measured.
import { Cover, hash2, FRAME_MIN, FRAME_MAX } from '../contracts.js';
import { Habitat, LAYOUT, MEDIUM_OF, Medium } from './ids.js';
import { velocity } from './flow.js';
import { cueBlobs } from './map.js';
import { secchiM } from './vision.js';
import { tileNoise } from '../texture.js';

const SURF = LAYOUT.WATER_SURFACE_M;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mixv = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export const SKY = Object.freeze({ top: '#6a94c2', mid: '#b3c5ce', horizon: '#e3e0d2' }); // illustrative: a hazy, humid Midwestern summer sky
export const FOG_COLOR = 0xdddacb; // illustrative: warm haze, matches the horizon
export const SUN_COLOR = 0xfff0d4;
export const SUN_INTENSITY = 1.0;
export const HEMI_SKY = 0xcddbea;
export const HEMI_GROUND = 0x5d5b3f;
export const HEMI_INTENSITY = 0.62;
/** Shader soil for steep faces: pale limestone tan (bluffs, wing-dam flanks). */
export const SOIL_RGB = Object.freeze([0.66, 0.6, 0.48]);
/** Water: turbid blue-brown Mississippi. deep over the channel, shallow in the shallows, sheen the sky colour at grazing angles. */
export const WATER_RGB = Object.freeze({ deep: [0.09, 0.17, 0.2], shallow: [0.26, 0.31, 0.24], silt: [0.35, 0.3, 0.19], sheen: [0.62, 0.7, 0.76], flow: [0.78, 0.86, 0.88], underFog: 0x28403c });
export const WATER = Object.freeze({ ALPHA_SHALLOW: 0.3, ALPHA_DEEP: 0.86, ALPHA_DEPTH_M: 1.4, CUT_ALPHA: 0.2, CUT_BED_FOG: 0.2, EXT: 0.42, EXT_CUT: 0.26, FLOW_CYCLE_S: 5, TILE_M: 7 });
/**
 * Water colour and clarity follow the Turbidity slider (1.15.6): suspended sediment turns the water from dark green-teal toward olive-tan
 * (share TURB_MIX x (1 - exp(-NTU / TURB_NTU))) and the depth over which it turns opaque scales with the Secchi depth of vision.js
 * (secchiM: 1.05 m at the default 25 NTU, where ALPHA_DEPTH_M was set). Illustrative colours.
 */
export const TURB = Object.freeze({ MIX: 0.6, NTU: 40, REF_NTU: 25 });
/** {turb 0..1, alphaDepth m} of the water at `ntu`. */
export function waterTurbidity(ntu) {
  const n = Number.isFinite(ntu) ? Math.max(0, ntu) : TURB.REF_NTU;
  return { turb: TURB.MIX * (1 - Math.exp(-n / TURB.NTU)), alphaDepth: WATER.ALPHA_DEPTH_M * secchiM(n) / secchiM(TURB.REF_NTU) };
}

/**
 * Far-view fish legibility (1.15.1): the water surface is drawn over a fish at 30 to 86% opacity, so from orbit fish (about 10 cm long, silver or olive) vanish into the dark water.
 * Beyond NEAR_M from the camera a fish is drawn larger (at least MIN_ANGLE x distance long, capped at MAX_M) and rises toward the surface until, by FAR_M, it rides just at the
 * waterline, where the water does not cover it: a marker, not a position. Illustrative, rendering only.
 */
export const FISH_FAR = Object.freeze({ NEAR_M: 90, FAR_M: 380, MIN_ANGLE: 0.03, MAX_M: 24, SURFACE_DROP: 0.04, BRIGHT: 1.3 });
/** {len, lift, bright} for a water-medium fish at camera distance d: len is the minimum drawn length (m, 0 when near), lift 0..1 the share of the way from its own height up to the waterline, bright the colour multiplier (1 near, 1 + BRIGHT far: fish are dark against dark water). */
export function fishFar(speciesId, d) {
  if (MEDIUM_OF[speciesId] !== Medium.WATER) return { len: 0, lift: 0, bright: 1 };
  const t = sstep(FISH_FAR.NEAR_M, FISH_FAR.FAR_M, d);
  return { len: t * Math.min(FISH_FAR.MAX_M, FISH_FAR.MIN_ANGLE * d), lift: t, bright: 1 + FISH_FAR.BRIGHT * t };
}
/**
 * Northern map turtle shell lines in the shader (1.15.1). The yellow contour lines are about 3 mm wide, finer than the figure's vertex spacing (about 15 mm inside the
 * 8,000-triangle budget), so as vertex colour they read as flecks. view3d.js gives this one figure a material that draws them by object-space position (the same distorted
 * concentric contours the figure script used to bake): turtleMapFlags marks the carapace vertices (body part, upward-facing, above the plastron) and the fragment code
 * mixes the line colour into them. Rendering only; widths and colours are illustrative.
 */
export const TURTLE_LINES = Object.freeze({
  COLOR: Object.freeze([0xe6 / 255, 0xd8 / 255, 0x84 / 255]), // the figure's LINE colour
  CENTER: Object.freeze([-0.05, 0]), RADII: Object.freeze([0.4, 0.27]), // the shell's contour centre and radii (model units)
  FREQ: 24, WARP: 4, // line frequency across the shell and the distortion, radians (as the figure script had them)
  // 1.15.2: real map turtles carry contour loops inside each scute (vertebral row along the midline, costal rows either side), not rings
  // around the whole shell. Scute grid in model units (illustrative): SCUTE_X0 first boundary, SCUTE_DX column width, SCUTE_ROW_Y the
  // vertebral half-width; SCUTE_FREQ lines per scute radius; SEAM darkens the seams between scutes.
  SCUTE_X0: -0.45, SCUTE_DX: 0.16, SCUTE_ROW_Y: 0.09, SCUTE_FREQ: 15, SEAM: 0.35,
  EDGE: Object.freeze([0.3, 0.46]), // |sin| below this draws the line (soft edge): a line about 0.01 model units wide
  MIX: 0.88,
  ZMIN: 0.055, NZMIN: 0.1, // carapace: above this height in model units and facing up at least this much
});
/** Per-vertex flag (0 or 1) for the turtle carapace, from the model's decoded arrays (positions, normals xyz triples; part = aPart xyzw quads). */
export function turtleMapFlags(positions, normals, part) {
  const n = positions.length / 3, out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (part[i * 4] !== 0) continue; // legs, head and tail turn about joints: no lines
    const z = positions[i * 3 + 2], nz = normals[i * 3 + 2];
    out[i] = z > TURTLE_LINES.ZMIN && nz > TURTLE_LINES.NZMIN ? 1 : 0;
  }
  return out;
}
const f1g = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
export const TURTLE_GLSL = Object.freeze({
  VS_HEAD: 'attribute float aMap;\nvarying vec3 vMapP;\nvarying float vMapF;',
  VS_MAIN: 'vMapP = position; vMapF = aMap * smoothstep( ' + f1g(TURTLE_LINES.NZMIN) + ', ' + f1g(TURTLE_LINES.NZMIN + 0.15) + ', normal.z );',
  FS_HEAD: `varying vec3 vMapP;
varying float vMapF;
float gpfTH( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float gpfTN( vec3 x ) {
  vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( gpfTH( i ), gpfTH( i + vec3( 1.0, 0.0, 0.0 ) ), f.x ), mix( gpfTH( i + vec3( 0.0, 1.0, 0.0 ) ), gpfTH( i + vec3( 1.0, 1.0, 0.0 ) ), f.x ), f.y ),
              mix( mix( gpfTH( i + vec3( 0.0, 0.0, 1.0 ) ), gpfTH( i + vec3( 1.0, 0.0, 1.0 ) ), f.x ), mix( gpfTH( i + vec3( 0.0, 1.0, 1.0 ) ), gpfTH( i + vec3( 1.0, 1.0, 1.0 ) ), f.x ), f.y ), f.z );
}`,
  FS_MAIN: `if ( vMapF > 0.01 ) {
  // scute cell: three rows (left costal, vertebral, right costal) by columns along the shell; costal columns are offset half a column
  float ry = vMapP.y < -${f1g(TURTLE_LINES.SCUTE_ROW_Y)} ? -1.0 : ( vMapP.y > ${f1g(TURTLE_LINES.SCUTE_ROW_Y)} ? 1.0 : 0.0 );
  float off = abs( ry ) * 0.5;
  float cu = ( vMapP.x - ${f1g(TURTLE_LINES.SCUTE_X0)} ) / ${f1g(TURTLE_LINES.SCUTE_DX)} - off;
  float ci = floor( cu );
  vec2 c = vec2( ${f1g(TURTLE_LINES.SCUTE_X0)} + ( ci + 0.5 + off ) * ${f1g(TURTLE_LINES.SCUTE_DX)}, ry * ( ${f1g(TURTLE_LINES.SCUTE_ROW_Y)} + 0.07 ) );
  vec2 q = ( vMapP.xy - c ) / vec2( ${f1g(TURTLE_LINES.SCUTE_DX)} * 0.5, ry == 0.0 ? ${f1g(TURTLE_LINES.SCUTE_ROW_Y)} : 0.1 );
  float rr = length( q );
  float v = rr * ${f1g(TURTLE_LINES.SCUTE_FREQ)} + ${f1g(TURTLE_LINES.WARP)} * 0.5 * ( 2.0 * gpfTN( vec3( vMapP.x * 18.0 + ci * 3.1, vMapP.y * 18.0 + ry * 5.0, vMapP.z * 9.0 ) ) - 1.0 );
  float ln = ( 1.0 - smoothstep( ${f1g(TURTLE_LINES.EDGE[0])}, ${f1g(TURTLE_LINES.EDGE[1])}, abs( sin( v ) ) ) ) * smoothstep( 1.05, 0.85, rr );
  float fx = abs( fract( cu ) - 0.5 ), fy = ry == 0.0 ? ${f1g(TURTLE_LINES.SCUTE_ROW_Y)} - abs( vMapP.y ) : abs( vMapP.y ) - ${f1g(TURTLE_LINES.SCUTE_ROW_Y)};
  float seam = max( smoothstep( 0.44, 0.5, fx ), 1.0 - smoothstep( 0.0, 0.012, fy ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${TURTLE_LINES.COLOR.map((q) => q.toFixed(3)).join(', ')} ), ${f1g(TURTLE_LINES.MIX)} * ln * vMapF );
  diffuseColor.rgb *= 1.0 - ${f1g(TURTLE_LINES.SEAM)} * seam * vMapF;
}`,
});
export const CELL = Object.freeze({ FRAME_M: 8, APRON_M: 24, APRON_HALF_X: [-560, 380], APRON_R_M: 2600 });
/** Ground-cover colours merged into look.js COVER_COLOR (the shader-side colour is bedColor). */
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
export const COVER_COLOR = Object.freeze({
  [Cover.RIPARIAN_TREE]: hex(0x39461f), [Cover.SHRUB]: hex(0x55663a), [Cover.MIXEDGRASS]: hex(0x8d9150), [Cover.TALLGRASS_SWALE]: hex(0x6f7d45),
  [Cover.COLONY_CLIPPED]: hex(0xd6c79c), [Cover.WATER]: hex(0x4a5a48), [Cover.MOUND]: hex(0x6d4e30), [Cover.SNAG]: hex(0x6b5c44), [Cover.ROCK]: hex(0xb3ab94),
});

const vnoise = (x, y, cell, seed) => {
  const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy);
  let tx = fx - i, ty = fy - j;
  tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const a = hash2(i, j, seed), b = hash2(i + 1, j, seed), c = hash2(i, j + 1, seed), d = hash2(i + 1, j + 1, seed);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
};

// ---------- ground and bed colours ----------
const BED = Object.freeze({
  SAND: [0.66, 0.58, 0.42], SILT: [0.27, 0.24, 0.17], ORGANIC: [0.2, 0.19, 0.12], ROCK: [0.5, 0.49, 0.45], WEED: [0.17, 0.3, 0.12], MARSH_MUD: [0.26, 0.25, 0.15],
  BANK_SAND: [0.82, 0.76, 0.6], BANK_MUD: [0.45, 0.4, 0.3], FOREST: [0.26, 0.29, 0.14], WILLOW: [0.3, 0.35, 0.2], MEADOW: [0.52, 0.55, 0.3], SWALE: [0.4, 0.46, 0.24], LIMESTONE: [0.74, 0.7, 0.58], LODGE: [0.38, 0.28, 0.18],
});
/** Vertex colour (0-1 rgb) of a terrain sample at (x, y): the river bed (sand on the borders, silt in the channel, organic muck and weed in the backwater, rock on the wing dams) and the banks. */
export function bedColor(s, x = 0, y = 0) {
  const n = vnoise(x, y, 3, 177) - 0.5, m = vnoise(x, y, 25, 178) - 0.5;
  let base;
  if (s.depth > 0) {
    switch (s.habitat) {
      case Habitat.WING_DAM: base = BED.ROCK; break;
      case Habitat.MAIN: base = mixv(BED.SILT, BED.SAND, 0.3 + 0.5 * (vnoise(x, y, 60, 179) - 0.4)); break;
      case Habitat.BORDER: base = mixv(BED.SAND, BED.SILT, sstep(1.2, 3.2, s.depth) * 0.8); break;
      case Habitat.SIDE: base = mixv(BED.SAND, BED.SILT, 0.4 + 0.4 * vnoise(x, y, 30, 180)); break;
      case Habitat.BACKWATER: base = mixv(BED.ORGANIC, BED.SILT, 0.3); break;
      case Habitat.MARSH: base = BED.MARSH_MUD; break;
      default: base = BED.SILT;
    }
    if (s.weed > 0.25) base = mixv(base, BED.WEED, clamp(s.weed, 0, 1) * 0.85);
    if (s.habitat === Habitat.WING_DAM) base = mixv(base, [0.36, 0.35, 0.33], 0.5 + 0.8 * n);
  } else {
    switch (s.cover) {
      case Cover.COLONY_CLIPPED: { // the bank sand margin (ids.js ISLAND_SAND_M, 15 m along every bank): render-only, beaches come and go along the bank
        // (patches 40-120 m long) and the rest is damp mud grown over with grass and willow, so the banks do not read as two ruled stripes
        const k = vnoise(x, y, 55, 181), g = sstep(0.42, 0.62, 1 - k);
        base = mixv(mixv(BED.BANK_SAND, BED.BANK_MUD, 0.35 * sstep(0.3, 0.8, vnoise(x, y, 9, 182))), mixv(BED.MEADOW, BED.WILLOW, 0.5), 0.85 * g);
        break;
      }
      case Cover.SHRUB: base = BED.WILLOW; break;
      case Cover.MIXEDGRASS: base = BED.MEADOW; break;
      case Cover.TALLGRASS_SWALE: base = BED.SWALE; break;
      case Cover.ROCK: base = BED.LIMESTONE; break;
      case Cover.MOUND: base = BED.LODGE; break;
      default: base = BED.FOREST; // RIPARIAN_TREE: leaf-litter floor
    }
  }
  const f = 1 + 0.12 * n + 0.18 * m;
  return [clamp(base[0] * f, 0, 1), clamp(base[1] * f, 0, 1), clamp(base[2] * f, 0, 1)];
}

/**
 * Ground-layer plant { h, color, keep } for a sample, or null (same call shape as the other biomes' grassSpec). Marsh emergents (cattail, bulrush) stand
 * in the marsh water and the wet meadow, weedbeds show as low green growth under the backwater, sparse ferns and sedge on the forest floor.
 */
export function grassSpec(cover, veg, s) {
  if (s && s.depth > 0) {
    if (s.habitat === Habitat.MARSH) return { h: 1.5 + 0.3 * clamp(veg, 0, 1), color: [0.32, 0.4, 0.15], keep: 0.5 }; // cattail and bulrush
    if (s.habitat === Habitat.BACKWATER && s.weed > 0.3) return { h: Math.min(0.9, 0.3 + 0.5 * s.weed), color: [0.16, 0.34, 0.14], keep: 0.55 }; // submerged weed
    return null;
  }
  switch (cover) {
    case Cover.TALLGRASS_SWALE: return { h: 1.4, color: [0.34, 0.42, 0.16], keep: 0.7 }; // wet meadow: cattail, reed canary grass
    case Cover.MIXEDGRASS: return { h: 0.55, color: [0.5, 0.52, 0.22], keep: 0.5 };
    case Cover.RIPARIAN_TREE: return { h: 0.35, color: [0.18, 0.28, 0.1], keep: 0.1 };
    case Cover.SHRUB: return { h: 0.45, color: [0.26, 0.38, 0.16], keep: 0.25 };
    default: return null;
  }
}

// ---------- apron: the river carried on, limestone bluffs beyond the frame ----------
export const BLUFF = Object.freeze({ FROM_M: 1040, TO_M: 1190, RISE_M: 75, CLIFF_COVER_AT_M: 14 });
/** Terrain sampler for the apron (and the camera clearance): the frame's own terrain, plus a steep limestone escarpment at |x| beyond the frame. Identical inside the frame. */
export function apronSampler(sample) {
  return (x, y) => {
    const s = sample(x, y);
    const ax = Math.abs(x);
    if (ax <= BLUFF.FROM_M || s.depth > 0) return s;
    const rise = BLUFF.RISE_M * sstep(BLUFF.FROM_M, BLUFF.TO_M, ax) * (0.75 + 0.5 * vnoise(x, y, 160, 183));
    const out = { ...s, dtm: s.dtm + rise };
    if (rise > BLUFF.CLIFF_COVER_AT_M && rise < BLUFF.RISE_M * 0.8) { out.cover = Cover.ROCK; out.veg = 0.2; }
    return out;
  };
}

// ---------- trees ----------
export const TREE = Object.freeze({
  maple: { trunkFrac: 0.42, crownHalf: 0.27, rMul: 1, lobes: 6, h: [17, 25], r: [8, 12], bark: [0.38, 0.33, 0.28], rgb: [0.3, 0.43, 0.2] }, // silver maple
  cottonwood: { trunkFrac: 0.5, crownHalf: 0.22, rMul: 0.9, lobes: 6, h: [25, 33], r: [8, 11], bark: [0.45, 0.4, 0.33], rgb: [0.37, 0.47, 0.18] },
  willow: { trunkFrac: 0.25, crownHalf: 0.4, rMul: 1, lobes: 5, h: [6, 10], r: [4, 6], bark: [0.3, 0.26, 0.2], rgb: [0.43, 0.53, 0.24] }, // black willow, a weeping mound
  oak: { trunkFrac: 0.38, crownHalf: 0.3, rMul: 1.1, lobes: 7, h: [14, 21], r: [7, 11], bark: [0.28, 0.24, 0.2], rgb: [0.2, 0.32, 0.13] }, // oak-hickory on the bluffs
});
const R2 = (v, lim) => lim[0] + (lim[1] - lim[0]) * v;
export const TREE_STEP = Object.freeze({ FRAME_M: 13, APRON_M: 32 }); // lattice of candidate trees
const KEEP = Object.freeze({ forest: 0.25, willow: 0.5, apronForest: 0.2, bluff: 0.3 });

/**
 * Floodplain trees: [{ x, y, r, h, kind, u }]. A jittered lattice over the frame (13 m) and the apron (32 m, scaled up crowns), kept where the terrain is forest
 * (silver maple and cottonwood), willow belt (willow) or bluff plateau (oak). `frameSample` is the model terrain; `apronSample` the apronSampler.
 */
export function floodplainTrees(frameSample, apronSample, apronR = CELL.APRON_R_M) {
  const out = [];
  const pick = (s, i, j, big, seedOff) => {
    const u = hash2(i, j, 211 + seedOff);
    if (s.depth > 0) return null;
    let kind, keep;
    if (s.cover === Cover.RIPARIAN_TREE) { kind = s.dtm - SURF > 40 ? 'oak' : hash2(i, j, 212 + seedOff) < 0.7 ? 'maple' : 'cottonwood'; keep = big ? KEEP.apronForest : s.dtm - SURF > 40 ? KEEP.bluff : KEEP.forest; }
    else if (s.cover === Cover.SHRUB && s.habitat === Habitat.FOREST) { kind = 'willow'; keep = big ? KEEP.apronForest : KEEP.willow; }
    else return null;
    if (hash2(i, j, 213 + seedOff) > keep) return null;
    const T = TREE[kind], v = hash2(i, j, 214 + seedOff), w = hash2(i, j, 215 + seedOff);
    return { kind, u, h: R2(v, T.h), r: R2(w, T.r) * (big ? 2.1 : 1) };
  };
  const F = TREE_STEP.FRAME_M, nF = Math.round((FRAME_MAX - FRAME_MIN) / F);
  for (let j = 0; j < nF; j++) {
    for (let i = 0; i < nF; i++) {
      const x = FRAME_MIN + (i + hash2(i, j, 201)) * F, y = FRAME_MIN + (j + hash2(i, j, 202)) * F;
      const t = pick(frameSample(x, y), i, j, false, 0);
      if (t) out.push({ x, y, ...t });
    }
  }
  const A = TREE_STEP.APRON_M, nA = Math.ceil((2 * apronR) / A);
  for (let j = 0; j < nA; j++) {
    for (let i = 0; i < nA; i++) {
      const x = -apronR + (i + hash2(i, j, 203)) * A, y = -apronR + (j + hash2(i, j, 204)) * A;
      if ((x >= FRAME_MIN && x < FRAME_MAX && y >= FRAME_MIN && y < FRAME_MAX) || Math.hypot(x, y) > apronR - 30) continue;
      const s = apronSample(x, y);
      if (s.depth <= 0 && s.cover === Cover.ROCK) continue; // cliff face: bare
      const t = pick(s, i, j, true, 100);
      if (t) out.push({ x, y, ...t });
    }
  }
  return out;
}
/** Drawn form of a tree: { kind, H, trunkH, trunkR, crownR, crownHalf, cz, bark }. `rand(k)` in [0, 1). */
export function treeForm(t, rand) {
  const K = TREE[t.kind] || TREE.maple, H = t.h, crownHalf = H * K.crownHalf, trunkH = H * K.trunkFrac;
  return { kind: t.kind, H, trunkH, trunkR: (0.3 + 0.01 * H) * (0.85 + 0.3 * rand(2)) * (t.kind === 'willow' ? 0.8 : 1), crownR: t.r * K.rMul, crownHalf, cz: trunkH + crownHalf, bark: K.bark };
}
/** Crown colour (rgb 0-1) of a tree of `kind` from u in [0, 1): a per-tree shift between yellow-green and blue-green. */
export function crownRgb(kind, u) {
  const b = (TREE[kind] || TREE.maple).rgb, d = u - 0.5;
  return [b[0] * (1 + 0.35 * d), b[1] * (1 + 0.15 * d), b[2] * (1 - 0.5 * d)];
}
/** Lobes of one broad crown (fractions of the crown radius and semi-axis), as amazon/scene.js crownLobes. */
export function crownLobes(kind, rand) {
  const n = (TREE[kind] || TREE.maple).lobes, out = [];
  for (let l = 0; l < n; l++) {
    const a = l * 2.39996 + rand(10 + l) * 1.2;
    out.push({ a, rr: l === 0 ? 0.05 : 0.25 + 0.5 * rand(30 + l), dz: l === 0 ? 0.35 : (rand(40 + l) - 0.45) * 0.9, sr: 0.42 + 0.26 * rand(50 + l), sz: 0.5 + 0.35 * rand(60 + l), g: 0.8 + 0.35 * rand(70 + l) });
  }
  return out;
}

// ---------- water mesh data ----------
/**
 * Water surface mesh over the box [x0, x1] x [y0, y1] at `cell` metres, only where there is water (a cell is kept when any corner or its centre is wet), minus
 * `hole` (the frame, for the apron). Returns { positions (x, y, 0), aFlow (vx, vy at stage 1, stage-scaled flag, depth), index, kept }.
 * Land vertices carry depth 0, so the surface fades out at the shore.
 */
export function buildWaterMesh(sample, { x0, y0, x1, y1, cell, hole = null, flowOpts = null }) {
  const cols = Math.round((x1 - x0) / cell) + 1, rows = Math.round((y1 - y0) / cell) + 1;
  const depth = new Float32Array(cols * rows).fill(-1);
  const dAt = (i, j) => { const n = j * cols + i; if (depth[n] < 0) depth[n] = sample(x0 + i * cell, y0 + j * cell).depth; return depth[n]; };
  const opts = flowOpts || { habitatAt: (x, y) => sample(x, y).habitat, depthAt: (x, y) => sample(x, y).depth };
  const vid = new Int32Array(cols * rows).fill(-1);
  const pos = [], fl = [], idx = [];
  let kept = 0;
  const vert = (i, j) => {
    const n = j * cols + i;
    if (vid[n] >= 0) return vid[n];
    const x = x0 + i * cell, y = y0 + j * cell, d = dAt(i, j);
    let vx = 0, vy = 0, sk = 0;
    if (d > 0) {
      const f = velocity(x, y, 1, opts);
      vx = f.vx; vy = f.vy;
      sk = f.habitat === Habitat.MAIN || f.habitat === Habitat.BORDER || f.habitat === Habitat.SIDE ? 1 : 0;
    }
    vid[n] = pos.length / 3;
    pos.push(x, y, 0); fl.push(vx, vy, sk, d);
    return vid[n];
  };
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const cx = x0 + (i + 0.5) * cell, cy = y0 + (j + 0.5) * cell;
      if (hole && cx > hole.x0 && cx < hole.x1 && cy > hole.y0 && cy < hole.y1) continue;
      if (!(dAt(i, j) > 0 || dAt(i + 1, j) > 0 || dAt(i, j + 1) > 0 || dAt(i + 1, j + 1) > 0 || sample(cx, cy).depth > 0)) continue;
      const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
      idx.push(a, b, d, a, d, c);
      kept++;
    }
  }
  return { positions: Float32Array.from(pos), aFlow: Float32Array.from(fl), index: Uint32Array.from(idx), kept };
}

// ---------- barge tow geometry (boxes, along +x = the direction of travel, stern at -x) ----------
/**
 * A towboat pushing a raft of rusty barges, as boxes { p: [x, y, z centre above the waterline], s: [sx, sy, sz full sizes], c: [r, g, b] }. Stern at -lengthM/2.
 * Barges are about 59 x 10.7 m in a grid of 3 abreast (the beam); the towboat is white with a pilothouse and two stacks.
 */
export function towParts(lengthM = 300, beamM = 32) {
  const parts = [], L = lengthM, bw = beamM / 3, boatL = 26, bl = 59;
  const nRows = Math.max(1, Math.floor((L - boatL - 4) / bl));
  const rust = [[0.46, 0.18, 0.12], [0.4, 0.2, 0.15], [0.3, 0.32, 0.3], [0.5, 0.22, 0.14], [0.2, 0.2, 0.22]];
  const x0 = -L / 2 + boatL + 4;
  for (let r = 0; r < nRows; r++) for (let q = 0; q < 3; q++) {
    const c = rust[(r * 3 + q * 2 + r) % rust.length];
    parts.push({ p: [x0 + (r + 0.5) * bl, (q - 1) * bw, 1.1], s: [bl - 1, bw - 0.8, 3.6], c });
  }
  const xb = -L / 2 + boatL / 2;
  parts.push({ p: [xb, 0, 1.5], s: [boatL, Math.min(beamM, 16), 3.4], c: [0.22, 0.24, 0.3] }); // hull
  parts.push({ p: [xb - 2, 0, 4.4], s: [boatL * 0.7, 13, 2.6], c: [0.93, 0.93, 0.9] }); // main deck house
  parts.push({ p: [xb - 1, 0, 6.6], s: [boatL * 0.45, 10.5, 2.2], c: [0.95, 0.95, 0.93] });
  parts.push({ p: [xb + 3, 0, 8.6], s: [7, 8, 2.2], c: [0.96, 0.96, 0.94] }); // pilothouse
  parts.push({ p: [xb - 9, 3, 8.4], s: [1.8, 1.8, 5], c: [0.12, 0.12, 0.13] }); // stacks
  parts.push({ p: [xb - 9, -3, 8.4], s: [1.8, 1.8, 5], c: [0.12, 0.12, 0.13] });
  return parts;
}

// ---------- shaders ----------
const WATER_VS = `
attribute vec4 aFlow;
varying vec3 vW;
varying vec4 vFlow;
#include <fog_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  vW = wp.xyz;
  vFlow = aFlow;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const WATER_FS = `
uniform sampler2D uTex;
uniform float uTime, uStage, uCut, uFlowOn, uTile, uCycle, uAlphaS, uAlphaD, uAlphaDepth, uCutAlpha;
uniform vec3 uSun, uDeep, uShallow, uSky, uFlowCol, uSilt;
uniform float uTurb;
varying vec3 vW;
varying vec4 vFlow;
#include <common>
#include <fog_pars_fragment>
void main() {
  float depth = vFlow.w;
  vec2 v = vFlow.xy * mix( 1.0, uStage, vFlow.z );
  float sp = length( v );
  vec2 drift = vec2( 0.03, 0.02 ) * uTime;
  float t = uTime / uCycle;
  float p0 = fract( t ), p1 = fract( t + 0.5 );
  float w0 = 1.0 - abs( 2.0 * p0 - 1.0 ), w1 = 1.0 - w0;
  vec2 pa = vW.xy - v * p0 * uCycle + drift;
  vec2 pb = vW.xy - v * p1 * uCycle + drift + vec2( 3.1, 1.7 );
  vec2 ua = pa / uTile, ub = pb / uTile + 0.37;
  vec4 ta = texture2D( uTex, ua ), tb = texture2D( uTex, ub );
  float h = ( ta.r * 0.5 + ta.g * 0.5 ) * w0 + ( tb.r * 0.5 + tb.g * 0.5 ) * w1;
  float gxa = texture2D( uTex, ua + vec2( 0.01, 0.0 ) ).g - ta.g, gya = texture2D( uTex, ua + vec2( 0.0, 0.01 ) ).g - ta.g;
  vec3 n = normalize( vec3( -gxa * 1.6, -gya * 1.6, 1.0 ) );
  vec2 dir = sp > 0.01 ? v / sp : vec2( 0.0, -1.0 );
  vec2 perp = vec2( -dir.y, dir.x );
  // Flow lines (1.15.1): two streak layers with different spacings (5 m and 8.3 m across, 46 m and 31 m along), the across coordinate warped by slow noise so no line
  // runs at a fixed spacing, and the lines faded in and out by a second slow noise so streaks come and go instead of ruling the surface into rows.
  vec2 aa = vec2( dot( pa, dir ), dot( pa, perp ) ), ab = vec2( dot( pb, dir ), dot( pb, perp ) );
  float wa = texture2D( uTex, vec2( aa.x / 160.0, aa.y / 90.0 ) + 0.13 ).g - 0.5, wb = texture2D( uTex, vec2( ab.x / 160.0, ab.y / 90.0 ) + 0.63 ).g - 0.5;
  float ga = texture2D( uTex, vec2( aa.x / 210.0, aa.y / 60.0 ) + 0.41 ).g, gb = texture2D( uTex, vec2( ab.x / 210.0, ab.y / 60.0 ) + 0.91 ).g;
  float s1a = texture2D( uTex, vec2( aa.x / 46.0, ( aa.y + wa * 7.0 ) / 5.0 ) ).b, s1b = texture2D( uTex, vec2( ab.x / 46.0, ( ab.y + wb * 7.0 ) / 5.0 ) + 0.5 ).b;
  float s2a = texture2D( uTex, vec2( aa.x / 31.0 + 0.27, ( aa.y + wa * 11.0 ) / 8.3 + 0.19 ) ).b, s2b = texture2D( uTex, vec2( ab.x / 31.0 + 0.77, ( ab.y + wb * 11.0 ) / 8.3 + 0.69 ) ).b;
  float fadeA = 0.3 + 0.7 * smoothstep( 0.35, 0.6, ga ), fadeB = 0.3 + 0.7 * smoothstep( 0.35, 0.6, gb );
  float st1 = s1a * w0 + s1b * w1, st2 = s2a * w0 + s2b * w1, fd = fadeA * w0 + fadeB * w1;
  float line = max( smoothstep( 0.6, 0.78, st1 ), 0.8 * smoothstep( 0.62, 0.8, st2 ) ) * fd * smoothstep( 0.1, 0.55, sp ) * uFlowOn;
  vec3 base = mix( uShallow, uDeep, smoothstep( 0.1, 4.5, depth ) );
  base = mix( base, uSilt, uTurb * ( 0.55 + 0.45 * smoothstep( 0.1, 3.0, depth ) ) ); // suspended sediment (Turbidity slider)
  base *= 0.82 + 0.4 * h;
  vec3 V = normalize( cameraPosition - vW );
  vec3 H = normalize( normalize( uSun ) + V );
  float spec = pow( max( dot( n, H ), 0.0 ), 70.0 ) * 0.5;
  float fres = 0.03 + 0.97 * pow( 1.0 - max( dot( n, V ), 0.0 ), 5.0 );
  vec3 col = base + uFlowCol * line * 0.28 + uSky * fres * 0.5 + vec3( 1.0, 0.95, 0.85 ) * spec * 1.2;
  float a = mix( uAlphaS, uAlphaD, 1.0 - exp( -depth / uAlphaDepth ) ) + fres * 0.2 + line * 0.15;
  a *= smoothstep( 0.0, 0.14, depth );
  a = mix( a, a * uCutAlpha, uCut );
  gl_FragColor = vec4( col, clamp( a, 0.0, 1.0 ) );
  #include <fog_fragment>
}`;
const FOAM_VS = `
varying vec2 vUv;
varying vec3 vW;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * instanceMatrix * vec4( position, 1.0 );
  vW = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FOAM_FS = `
uniform sampler2D uTex;
uniform float uTime, uCut;
varying vec2 vUv;
varying vec3 vW;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float r = length( c );
  float f = texture2D( uTex, vec2( vUv.x * 0.9, vUv.y * 1.6 - uTime * 0.55 ) ).g * 0.6 + texture2D( uTex, vec2( vUv.x * 2.3 + 0.3, vUv.y * 3.1 - uTime * 0.9 ) ).r * 0.5;
  float a = smoothstep( 1.0, 0.25, r ) * smoothstep( 0.45, 0.8, f );
  a *= 0.85 * ( 1.0 - 0.6 * uCut );
  gl_FragColor = vec4( vec3( 0.95, 0.97, 0.97 ), a );
  #include <fog_fragment>
}`;
const BLOB_VS = `
attribute vec4 aTint;
varying vec2 vUv;
varying vec4 vTint;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vTint = aTint;
  vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const BLOB_FS = `
varying vec2 vUv;
varying vec4 vTint;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float g = exp( -2.6 * dot( c, c ) ) * smoothstep( 1.0, 0.8, length( c ) );
  gl_FragColor = vec4( vTint.rgb, vTint.a * g );
  #include <fog_fragment>
}`;
const WAKE_FS = `
uniform sampler2D uTex;
uniform float uTime;
varying vec2 vUv;
#include <common>
#include <fog_pars_fragment>
void main() {
  float t = vUv.x, s = abs( vUv.y * 2.0 - 1.0 );
  float f = texture2D( uTex, vec2( vUv.x * 5.0 + uTime * 0.2, vUv.y * 2.0 ) ).g;
  float edge = smoothstep( 0.55, 0.95, s ) * ( 1.0 - smoothstep( 0.9, 1.0, s ) ); // the V-shaped wave fronts
  float a = ( 0.55 * edge + 0.28 * ( 1.0 - s ) ) * ( 1.0 - t ) * smoothstep( 0.35, 0.7, f + 0.2 );
  gl_FragColor = vec4( 0.96, 0.98, 0.98, a * 0.8 );
  #include <fog_fragment>
}`;

/** RGBA tiling noise texture for the water: R fine ripple height, G mid-scale height, B streak noise (sampled stretched along the flow), A 1. */
export function waterNoisePixels(size = 256, seed = 431) {
  const px = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size, v = j / size, o = (j * size + i) * 4;
      const r = 0.45 * tileNoise(u, v, 32, seed + 1) + 0.35 * tileNoise(u, v, 16, seed + 2) + 0.2 * tileNoise(u, v, 64, seed + 3);
      const g = 0.5 * tileNoise(u, v, 8, seed + 4) + 0.3 * tileNoise(u, v, 16, seed + 5) + 0.2 * tileNoise(u, v, 4, seed + 6);
      const b = 0.5 * tileNoise(u, v, 6, seed + 7) + 0.3 * tileNoise(u, v, 12, seed + 8) + 0.2 * tileNoise(u, v, 24, seed + 9);
      px[o] = Math.round(clamp((r - 0.5) * 1.8 + 0.5, 0, 1) * 255);
      px[o + 1] = Math.round(clamp((g - 0.5) * 1.8 + 0.5, 0, 1) * 255);
      px[o + 2] = Math.round(clamp((b - 0.5) * 1.8 + 0.5, 0, 1) * 255);
      px[o + 3] = 255;
    }
  }
  return px;
}

/** Terrain-shader chunk: the river bed below the surface (z < uRivSurf) takes the water's colour with depth (turbid), a caustic shimmer in the shallows, clearer when cut away. */
export const BED_GLSL = `
  {
    float gpfDep = max( uRivSurf - vGpfW.z, 0.0 );
    if ( gpfDep > 0.0 ) {
      vec2 cp = vGpfW.xy * 1.1;
      float s1 = sin( cp.x * 1.3 + uTime * 0.7 + sin( cp.y * 0.9 + uTime * 0.4 ) * 1.4 );
      float s2 = sin( cp.y * 1.7 - uTime * 0.6 + sin( cp.x * 1.1 - uTime * 0.3 ) * 1.2 );
      float s3 = sin( ( cp.x + cp.y ) * 0.8 + uTime * 0.3 );
      float caus = pow( max( ( s1 + s2 + s3 ) / 3.0 + 0.25, 0.0 ), 2.0 );
      col *= 1.0 + ( 0.5 + 0.9 * uRivCut ) * caus * ( 1.0 - smoothstep( 0.4, 3.5, gpfDep ) );
      float ext = mix( ${WATER.EXT.toFixed(2)}, ${WATER.EXT_CUT.toFixed(2)}, uRivCut );
      vec3 wc = vec3( ${WATER_RGB.shallow[0] * 0.55}, ${WATER_RGB.shallow[1] * 0.7}, ${WATER_RGB.shallow[2] * 0.7} );
      col = mix( wc, col, exp( -ext * gpfDep ) );
    }
  }`;

// ---------- three.js builder ----------
function mergeBoxes(THREE, parts) {
  const geos = parts.map((q) => { const g = new THREE.BoxGeometry(q.s[0], q.s[1], q.s[2]); g.translate(q.p[0], q.p[1], q.p[2]); const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = q.c[0]; c[i * 3 + 1] = q.c[1]; c[i * 3 + 2] = q.c[2]; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g.toNonIndexed(); });
  return mergeGeoms(THREE, geos);
}
function mergeGeoms(THREE, geos) {
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0;
  for (const g of geos) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.color) col.set(g.attributes.color.array, o * 3); else col.fill(1, o * 3, (o + n) * 3);
    o += n; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}
const tinted = (THREE, geo, rgb) => { const g = geo.index ? geo.toNonIndexed() : geo; const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = rgb[0]; c[i * 3 + 1] = rgb[1]; c[i * 3 + 2] = rgb[2]; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };

/**
 * Build the river's three.js objects. ctx: { scene, sample (frame terrain), apronSample, k (vertical exaggeration), timeU ({ value }: the shared animation clock),
 * sunDir (Vector3), dams (terrain.wingDams()), lodge ({x, y, r}), features (terrain allFeatures()) }.
 * Returns { update(o), setK(k), dispose(), surfaceZ(), uniforms }. update(o): { dt, camera, stage, flow, streaks, cut, blobs, boats, sampleFlow }.
 */
export function createRiverScene(THREE, ctx) {
  const { scene, sample, apronSample, sunDir, dams = [], lodge = null, features = [], timeU } = ctx;
  let k = ctx.k || 1;
  const disposables = [], group = new THREE.Group();
  scene.add(group);
  const tex = new THREE.DataTexture(waterNoisePixels(256), 256, 256, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  disposables.push(tex);
  const fogU = THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
  const U = {
    uTex: { value: tex }, uTime: timeU, uStage: { value: 1 }, uCut: { value: 0 }, uFlowOn: { value: 1 }, uTile: { value: WATER.TILE_M }, uCycle: { value: WATER.FLOW_CYCLE_S },
    uAlphaS: { value: WATER.ALPHA_SHALLOW }, uAlphaD: { value: WATER.ALPHA_DEEP }, uAlphaDepth: { value: WATER.ALPHA_DEPTH_M }, uCutAlpha: { value: WATER.CUT_ALPHA },
    uSun: { value: sunDir }, uDeep: { value: new THREE.Vector3(...WATER_RGB.deep) }, uShallow: { value: new THREE.Vector3(...WATER_RGB.shallow) },
    uSky: { value: new THREE.Vector3(...WATER_RGB.sheen) }, uFlowCol: { value: new THREE.Vector3(...WATER_RGB.flow) },
    uSilt: { value: new THREE.Vector3(...WATER_RGB.silt) }, uTurb: { value: waterTurbidity(TURB.REF_NTU).turb },
  };
  const waterMat = new THREE.ShaderMaterial({ vertexShader: WATER_VS, fragmentShader: WATER_FS, uniforms: { ...fogU, ...U }, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true });
  waterMat.polygonOffset = true; waterMat.polygonOffsetFactor = 1; waterMat.polygonOffsetUnits = 2;
  disposables.push(waterMat);
  // ---- water mesh: frame at 8 m, apron strips at 24 m
  const water = new THREE.Group();
  const addWater = (m) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3)); g.setAttribute('aFlow', new THREE.BufferAttribute(m.aFlow, 4)); g.setIndex(new THREE.BufferAttribute(m.index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4000);
    const mesh = new THREE.Mesh(g, waterMat); mesh.frustumCulled = false; mesh.renderOrder = 4; water.add(mesh); disposables.push(g);
  };
  addWater(buildWaterMesh(sample, { x0: FRAME_MIN, y0: FRAME_MIN, x1: FRAME_MAX, y1: FRAME_MAX, cell: CELL.FRAME_M }));
  const AR = CELL.APRON_R_M, [ax0, ax1] = CELL.APRON_HALF_X;
  addWater(buildWaterMesh(apronSample, { x0: ax0, y0: -AR, x1: ax1, y1: AR, cell: CELL.APRON_M, hole: { x0: FRAME_MIN, y0: FRAME_MIN, x1: FRAME_MAX, y1: FRAME_MAX } }));
  group.add(water);
  // ---- wing-dam rock and riffles
  const rockGeo = (() => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = 1 + 0.4 * (hash2(Math.round(p.getX(i) * 40), Math.round(p.getY(i) * 40) + Math.round(p.getZ(i) * 40) * 5, 77) - 0.5); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f * 0.7); } g.computeVertexNormals(); return tinted(THREE, g, [1, 1, 1]); })();
  const rockMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  disposables.push(rockGeo, rockMat);
  const rocks = [], foam = [];
  dams.forEach((d, di) => {
    const len = Math.hypot(d.x1 - d.x0, d.y1 - d.y0), n = Math.floor(len / 2.6);
    for (let i = 1; i < n; i++) {
      const t = i / n, h = hash2(i, di, 91), h2 = hash2(i, di, 92);
      rocks.push({ x: d.x0 + (d.x1 - d.x0) * t + (h - 0.5) * 2.4, y: d.y0 + (d.y1 - d.y0) * t + (h2 - 0.5) * 2.4, s: 1.1 + 1.3 * hash2(i, di, 93), g: 0.7 + 0.5 * hash2(i, di, 94), h });
    }
    const nf = Math.floor(len / 6);
    for (let i = 0; i <= nf; i++) { const t = i / nf; foam.push({ x: d.x0 + (d.x1 - d.x0) * t, y: d.y0 + (d.y1 - d.y0) * t, sx: 4.5, sy: 6, rot: 0 }); }
    for (let i = 0; i < 5; i++) foam.push({ x: d.x1 + (hash2(i, di, 95) - 0.5) * 4 - 1 * i, y: d.y1 - 8 - i * 11, sx: 5 + i * 1.2, sy: 12 + i * 3, rot: 0 }); // trailing riffle off the tip, downstream (-y)
  });
  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, Math.max(1, rocks.length));
  rockMesh.frustumCulled = false; rockMesh.castShadow = rockMesh.receiveShadow = true;
  const foamMat = new THREE.ShaderMaterial({ vertexShader: FOAM_VS, fragmentShader: FOAM_FS, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTex: U.uTex, uTime: timeU, uCut: U.uCut }, transparent: true, depthWrite: false, fog: true });
  disposables.push(foamMat);
  const foamMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), foamMat, Math.max(1, foam.length));
  foamMesh.frustumCulled = false; foamMesh.renderOrder = 5;
  disposables.push(foamMesh.geometry);
  group.add(rockMesh, foamMesh);
  // ---- snags and logs (turtle basking spots), the beaver lodge
  const snagGeo = (() => {
    const parts = [], m = new THREE.Matrix4(), q = new THREE.Matrix4();
    const log = new THREE.CylinderGeometry(0.16, 0.22, 5.5, 6); log.rotateZ(Math.PI / 2); parts.push(tinted(THREE, log, [0.42, 0.36, 0.28]));
    for (const [x, a, l] of [[1.4, 0.9, 1.8], [-0.4, -0.8, 1.4], [-1.9, 0.7, 1.1]]) { const b = new THREE.CylinderGeometry(0.05, 0.1, l, 5); b.rotateZ(Math.PI / 2 - a); b.translate(x, 0.2 * Math.sign(a), 0.5); parts.push(tinted(THREE, b, [0.38, 0.32, 0.25])); }
    const root = new THREE.IcosahedronGeometry(0.55, 0); root.translate(2.7, 0, 0.1); parts.push(tinted(THREE, root, [0.34, 0.28, 0.2]));
    void m; void q;
    return mergeGeoms(THREE, parts);
  })();
  const snagMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  disposables.push(snagGeo, snagMat);
  const logs = features.filter((f) => f.kind === 'snag' || f.kind === 'log');
  const snagMesh = new THREE.InstancedMesh(snagGeo, snagMat, Math.max(1, logs.length));
  snagMesh.frustumCulled = false; snagMesh.castShadow = snagMesh.receiveShadow = true;
  group.add(snagMesh);
  let lodgeMesh = null;
  if (lodge) {
    const parts = [], dome = new THREE.IcosahedronGeometry(1, 2), p = dome.attributes.position;
    for (let i = 0; i < p.count; i++) { const f = 1 + 0.22 * (hash2(Math.round(p.getX(i) * 30), Math.round(p.getY(i) * 30) + Math.round(p.getZ(i) * 30) * 7, 78) - 0.5); p.setXYZ(i, p.getX(i) * f * lodge.r, p.getY(i) * f * lodge.r, Math.max(-0.2, p.getZ(i) * f) * 2.6); }
    dome.computeVertexNormals(); parts.push(tinted(THREE, dome, [0.36, 0.27, 0.17]));
    for (let i = 0; i < 46; i++) { // sticks radiating over the dome
      const a = hash2(i, 1, 79) * 6.283, el = 0.25 + 0.9 * hash2(i, 2, 79), len = 2.5 + 3 * hash2(i, 3, 79);
      const st = new THREE.CylinderGeometry(0.05, 0.07, len, 4); st.rotateZ(Math.PI / 2); st.rotateY(-el * 0.6); st.rotateZ(a);
      const rr = lodge.r * (0.35 + 0.5 * hash2(i, 4, 79)); st.translate(Math.cos(a) * rr, Math.sin(a) * rr, 2.2 * (1 - (rr / lodge.r) ** 2) + 0.2);
      parts.push(tinted(THREE, st, [0.45 + 0.1 * hash2(i, 5, 79), 0.34, 0.22]));
    }
    lodgeMesh = new THREE.Mesh(mergeGeoms(THREE, parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
    lodgeMesh.castShadow = lodgeMesh.receiveShadow = true; lodgeMesh.frustumCulled = false;
    disposables.push(lodgeMesh.geometry, lodgeMesh.material);
    group.add(lodgeMesh);
  }
  // ---- cue streaks
  const BLOB_CAP = 400;
  const blobGeo = new THREE.PlaneGeometry(2, 2);
  const aTint = new THREE.InstancedBufferAttribute(new Float32Array(BLOB_CAP * 4), 4); aTint.setUsage(THREE.DynamicDrawUsage);
  blobGeo.setAttribute('aTint', aTint);
  const blobMat = new THREE.ShaderMaterial({ vertexShader: BLOB_VS, fragmentShader: BLOB_FS, uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog), transparent: true, depthWrite: false, fog: true });
  const blobMesh = new THREE.InstancedMesh(blobGeo, blobMat, BLOB_CAP);
  blobMesh.frustumCulled = false; blobMesh.renderOrder = 6; blobMesh.count = 0;
  disposables.push(blobGeo, blobMat);
  group.add(blobMesh);
  // ---- barge tows
  const towGeo = mergeBoxes(THREE, towParts());
  const towMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const wakeGeo = (() => { // a trapezoid trailing the stern: uv.x 0 at the stern to 1 at the tail, uv.y across
    const L = 220, w0 = 16, w1 = 80, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -w0, 0, 0, w0, 0, -L, -w1, 0, -L, w1, 0]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 0, 1, 1]), 2));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    return g;
  })();
  const wakeMat = new THREE.ShaderMaterial({ vertexShader: `varying vec2 vUv;\n#include <fog_pars_vertex>\nvoid main() { vUv = uv; vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`, fragmentShader: WAKE_FS,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTex: U.uTex, uTime: timeU }, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true });
  disposables.push(towGeo, towMat, wakeGeo, wakeMat);
  const tows = [];
  const makeTow = () => { const g = new THREE.Group(), hull = new THREE.Mesh(towGeo, towMat), wake = new THREE.Mesh(wakeGeo, wakeMat); hull.castShadow = hull.receiveShadow = true; wake.renderOrder = 5; wake.position.set(-150, 0, 1.52); g.add(hull, wake); g.frustumCulled = false; hull.frustumCulled = false; wake.frustumCulled = false; group.add(g); return g; };

  const dummy = new THREE.Object3D();
  const surfaceZ = () => SURF * k;
  function place() {
    const z = surfaceZ();
    water.position.z = z;
    rocks.forEach((r, i) => { dummy.position.set(r.x, r.y, z - 0.35 + 0.35 * r.h); dummy.rotation.set(0, 0, r.h * 6.28); dummy.scale.set(r.s, r.s * 0.9, r.s * 0.8); dummy.updateMatrix(); rockMesh.setMatrixAt(i, dummy.matrix); rockMesh.setColorAt(i, new THREE.Color(0.55 * r.g, 0.54 * r.g, 0.5 * r.g)); });
    rockMesh.count = rocks.length; rockMesh.instanceMatrix.needsUpdate = true; if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;
    foam.forEach((f, i) => { dummy.position.set(f.x, f.y, z + 0.06); dummy.rotation.set(0, 0, f.rot); dummy.scale.set(f.sx, f.sy, 1); dummy.updateMatrix(); foamMesh.setMatrixAt(i, dummy.matrix); });
    foamMesh.count = foam.length; foamMesh.instanceMatrix.needsUpdate = true;
    logs.forEach((f, i) => {
      const onLand = f.kind === 'log', s = sample(f.x, f.y);
      dummy.position.set(f.x, f.y, onLand ? s.dtm * k + 0.16 : z + 0.1);
      dummy.rotation.set(0, 0, hash2(Math.round(f.x), Math.round(f.y), 96) * 6.28); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); snagMesh.setMatrixAt(i, dummy.matrix);
    });
    snagMesh.count = logs.length; snagMesh.instanceMatrix.needsUpdate = true;
    if (lodgeMesh) lodgeMesh.position.set(lodge.x, lodge.y, z - 0.5);
  }
  place();

  const col = new THREE.Color();
  function update(o) {
    U.uStage.value = o.stage ?? 1;
    U.uCut.value = o.cut ? 1 : 0;
    U.uFlowOn.value = o.flow === false ? 0 : 1;
    if (Number.isFinite(o.ntu)) { const wt = waterTurbidity(o.ntu); U.uTurb.value = wt.turb; U.uAlphaDepth.value = wt.alphaDepth; }
    group.visible = true;
    // cue streaks
    const z = surfaceZ() + 0.12;
    let n = 0;
    if (o.streaks !== false) {
      const camH = o.camera ? Math.max(0, o.camera.position.z - surfaceZ()) : 0;
      for (const b of o.blobs || []) {
        if (n >= BLOB_CAP) break;
        const mr = Math.max(0.018 * camH, 1.2); // never smaller than about 1.8 percent of the camera height, so a fresh puff reads from orbit
        dummy.position.set(b.x, b.y, z); dummy.rotation.set(0, 0, b.theta); dummy.scale.set(Math.max(b.rx * 1.25, mr), Math.max(b.ry * 1.25, mr), 1); dummy.updateMatrix();
        blobMesh.setMatrixAt(n, dummy.matrix);
        aTint.setXYZW(n, b.rgb[0] / 255, b.rgb[1] / 255, b.rgb[2] / 255, Math.min(0.9, b.alpha * 1.1));
        n++;
      }
    }
    blobMesh.count = n; blobMesh.instanceMatrix.needsUpdate = true; aTint.needsUpdate = true;
    // tows
    const boats = o.boats || [];
    while (tows.length < boats.length && tows.length < 6) tows.push(makeTow());
    tows.forEach((g, i) => {
      const b = boats[i];
      g.visible = !!b;
      if (!b) return;
      g.position.set(b.x, b.y, surfaceZ() - 1.4);
      g.rotation.z = b.heading || 0;
      g.scale.set((b.lengthM || 300) / 300, 1, 1);
    });
    void col;
  }
  function setK(v) { k = v; place(); }
  function dispose() { scene.remove(group); for (const m of [rockMesh, foamMesh, snagMesh, blobMesh]) m.dispose(); for (const d of disposables) d.dispose?.(); } // InstancedMesh.dispose frees its instance buffers (5 GPU buffers leaked per rebuild before 1.15.17)
  return { update, setK, dispose, surfaceZ, uniforms: U, group, stats: () => ({ waterVerts: water.children.reduce((a, m) => a + m.geometry.attributes.position.count, 0), rocks: rocks.length, foam: foam.length, snags: logs.length }) };
}
export { cueBlobs };
