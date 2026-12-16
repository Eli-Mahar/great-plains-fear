// Great Plains Fear Model: procedural ground-detail texture and the pure helpers behind the natural look's terrain shader
// (slope -> exposed soil, water and shoreline fields). Node-testable: no DOM, no three.js. Everything here is rendering, not
// model: every constant is `illustrative` (hand-tuned for looks, nothing measured) and none of it feeds the simulation.
import { hash2 } from './contracts.js';

// ---------- detail map ----------
export const DETAIL_SIZE = 512; // illustrative: texels per side; one tile spans DETAIL_TILE_M, so ~0.8 cm per texel up close (was 256; the orbit now reaches 1.5 m)
export const DETAIL_TILE_M = 4; // illustrative: fine tile size in metres (grass speckle, small clumps)
export const DETAIL_TILE_BIG_M = 29; // illustrative: second, larger tile, sampled rotated; not a multiple of the fine tile, so the repeat never lines up
export const DETAIL_FINE_FADE_M = [40, 160]; // illustrative: camera distance over which the fine tile fades to neutral (no far shimmer)
export const DETAIL_BIG_FADE_M = [150, 600]; // illustrative: same for the large tile

/** Tileable value noise in [0, 1): a hash lattice of `period` cells that wraps, so texel 0 continues from texel size-1. */
export function tileNoise(u, v, period, seed) {
  const fx = u * period, fy = v * period; // u, v in [0, 1)
  const ix = Math.floor(fx), iy = Math.floor(fy);
  let tx = fx - ix, ty = fy - iy;
  tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const x0 = ix % period, x1 = (ix + 1) % period, y0 = iy % period, y1 = (iy + 1) % period;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * RGBA8 tiling detail map, size x size, deterministic for a seed. Channels are multipliers/masks for the terrain shader:
 *   R  fine speckle (grass blades, soil grains): neutral grey 0.5 on average, shader uses (R - 0.5)
 *   G  small clumps / tussocks (about 6 to 50 cm features), also 0.5 on average
 *   B  bare-soil specks: mostly 0, sparse patches toward 1 (mask)
 *   A  255
 */
export function detailPixels(size = DETAIL_SIZE, seed = 401) {
  const px = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size, v = j / size;
      const white = hash2(i, j, seed + 1); // per-texel grain
      const r = 0.42 * white + 0.33 * tileNoise(u, v, 64, seed + 2) + 0.25 * tileNoise(u, v, 24, seed + 3);
      const clump = 0.55 * tileNoise(u, v, 8, seed + 4) + 0.3 * tileNoise(u, v, 16, seed + 5) + 0.15 * tileNoise(u, v, 32, seed + 6);
      const g = 0.5 + (clump - 0.5) * 1.6; // stretch the mid-range contrast, noise sums cluster near 0.5
      const s = 0.6 * tileNoise(u, v, 40, seed + 7) + 0.4 * white;
      const b = smooth(0.66, 0.86, s); // sparse specks
      const o = (j * size + i) * 4;
      px[o] = Math.round(Math.min(1, Math.max(0, r)) * 255);
      px[o + 1] = Math.round(Math.min(1, Math.max(0, g)) * 255);
      px[o + 2] = Math.round(b * 255);
      px[o + 3] = 255;
    }
  }
  return px;
}

// ---------- slope-aware ground (mirrored in the shader) ----------
export const SOIL_NZ = [0.72, 0.93]; // illustrative: surface-normal z (cos of slope) below which a face is fully soil / above which it is fully sward (about 44 and 21 degrees)
export const SOIL_COLOR = [0.58, 0.5, 0.4]; // illustrative: exposed, eroded bank / badland-gully soil, tan-brown

/** Weight 0..1 of exposed soil for a face whose unit normal has vertical component nz (1 = flat). Steeper means more soil. */
export function slopeSoilWeight(nz) {
  return 1 - smooth(SOIL_NZ[0], SOIL_NZ[1], nz);
}

// ---------- water and shoreline fields ----------
export const WATER_EDGE_M = 1; // illustrative: blur radius that rounds the water's edge between mesh vertices
export const WET_SHORE_M = 4; // illustrative: how far damp soil reaches from open water

/** In-place-safe separable box blur of a cols x rows scalar grid, radius r cells, clamped at the edges. */
export function boxBlur(src, cols, rows, r) {
  if (r < 1) return Float32Array.from(src);
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  const w = 2 * r + 1;
  for (let j = 0; j < rows; j++) {
    const row = j * cols;
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[row + Math.min(cols - 1, Math.max(0, k))];
    for (let i = 0; i < cols; i++) {
      tmp[row + i] = acc / w;
      acc += src[row + Math.min(cols - 1, i + r + 1)] - src[row + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < cols; i++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += tmp[Math.min(rows - 1, Math.max(0, k)) * cols + i];
    for (let j = 0; j < rows; j++) {
      out[j * cols + i] = acc / w;
      acc += tmp[Math.min(rows - 1, j + r + 1) * cols + i] - tmp[Math.max(0, j - r) * cols + i];
    }
  }
  return out;
}

/**
 * Per-vertex water fields from a 0/1 water flag grid. Returns interleaved [water, wet] per vertex:
 * water = flag blurred by WATER_EDGE_M (twice, so the 0.5 contour is a smooth shoreline once interpolated across triangles),
 * wet = flag blurred by WET_SHORE_M (fraction of nearby ground that is open water; the shader maps it to damp-soil darkening).
 */
export function waterFields(flags, cols, rows, cell) {
  const rW = Math.max(1, Math.round(WATER_EDGE_M / cell));
  const rWet = Math.max(1, Math.round(WET_SHORE_M / cell));
  const water = boxBlur(boxBlur(flags, cols, rows, rW), cols, rows, rW);
  const wet = boxBlur(flags, cols, rows, rWet);
  const out = new Float32Array(flags.length * 2);
  for (let n = 0; n < flags.length; n++) { out[2 * n] = water[n]; out[2 * n + 1] = wet[n]; }
  return out;
}

export const WATER_FINE_M = 2.5; // illustrative: spacing of the fine water lattice a coarse (10 m) mesh takes its shore fields from; equals the 2.5 m inner mesh, so both meshes see the shore at the same detail

// ---------- Amazon forest-floor detail map ----------
export const LITTER = Object.freeze({
  LEAVES_PER_TILE: 1900, // illustrative: leaf stamps per tile (about 5-16 cm long at the 4 m tile)
  LEAF_LEN_PX: [6, 17], // illustrative
  LEAF_WIDTH_FRAC: [0.28, 0.45], // illustrative: leaf width / length
  TWIGS: 70, // illustrative: dark twig and root lines per tile
  TWIG_LEN_PX: [18, 70], // illustrative
  SEEDLINGS: 90, // illustrative: seedling spots per tile, marked in the alpha channel
  SEEDLING_PX: [2, 4.5], // illustrative: radius
});

/**
 * Same layout as detailPixels (R fine speckle, G clumps, B bare-clay mask, all neutral at 0.5 / 0) but a forest floor: R carries overlapping
 * leaf-shaped litter in mixed browns and ochres (each leaf its own brightness, with a darker midrib) and darker twig and root lines; G is
 * patchy litter depth; B is sparse bare clay; and A (255 in the plains map) marks scattered seedlings, which the amazon shader tints green.
 */
export function detailPixelsAmazon(size = DETAIL_SIZE, seed = 411) {
  const px = new Uint8Array(size * size * 4);
  const R = new Float32Array(size * size), A = new Float32Array(size * size);
  const wrap = (v) => ((v % size) + size) % size;
  // base: fine grain plus soft mottling
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size;
    R[j * size + i] = 0.5 + (hash2(i, j, seed + 1) - 0.5) * 0.3 + (tileNoise(u, v, 48, seed + 2) - 0.5) * 0.3;
  }
  // leaf litter: oriented ellipses, each a flat value (brown to ochre), painted in order so later leaves overlap earlier ones
  for (let n = 0; n < LITTER.LEAVES_PER_TILE; n++) {
    const cx = hash2(n, 1, seed + 10) * size, cy = hash2(n, 2, seed + 11) * size, ang = hash2(n, 3, seed + 12) * Math.PI;
    const len = LITTER.LEAF_LEN_PX[0] + (LITTER.LEAF_LEN_PX[1] - LITTER.LEAF_LEN_PX[0]) * hash2(n, 4, seed + 13);
    const wid = len * (LITTER.LEAF_WIDTH_FRAC[0] + (LITTER.LEAF_WIDTH_FRAC[1] - LITTER.LEAF_WIDTH_FRAC[0]) * hash2(n, 5, seed + 14));
    const val = 0.5 + (hash2(n, 6, seed + 15) - 0.5) * 0.85; // dark brown to pale ochre, around neutral
    const ca = Math.cos(ang), sa = Math.sin(ang), reach = Math.ceil(len / 2) + 1;
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const a = dx * ca + dy * sa, b = -dx * sa + dy * ca; // along, across
      const e = (a / (len / 2)) ** 2 + (b / (wid / 2)) ** 2;
      if (e > 1) continue;
      const rib = Math.abs(b) < 0.6 ? -0.12 : 0; // darker midrib
      R[wrap(Math.round(cy) + dy) * size + wrap(Math.round(cx) + dx)] = val + rib + (1 - e) * 0.05;
    }
  }
  // twigs and fine roots: dark thin lines, some with a slight bend
  for (let n = 0; n < LITTER.TWIGS; n++) {
    let x = hash2(n, 1, seed + 20) * size, y = hash2(n, 2, seed + 21) * size, ang = hash2(n, 3, seed + 22) * Math.PI * 2;
    const len = LITTER.TWIG_LEN_PX[0] + (LITTER.TWIG_LEN_PX[1] - LITTER.TWIG_LEN_PX[0]) * hash2(n, 4, seed + 23);
    const bend = (hash2(n, 5, seed + 24) - 0.5) * 0.06, dark = 0.12 + 0.12 * hash2(n, 6, seed + 25);
    for (let t = 0; t < len; t++) {
      R[wrap(Math.round(y)) * size + wrap(Math.round(x))] = dark;
      x += Math.cos(ang); y += Math.sin(ang); ang += bend;
    }
  }
  // seedlings: small round spots in the alpha channel
  for (let n = 0; n < LITTER.SEEDLINGS; n++) {
    const cx = hash2(n, 1, seed + 30) * size, cy = hash2(n, 2, seed + 31) * size;
    const r = LITTER.SEEDLING_PX[0] + (LITTER.SEEDLING_PX[1] - LITTER.SEEDLING_PX[0]) * hash2(n, 3, seed + 32), reach = Math.ceil(r);
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= r) A[wrap(Math.round(cy) + dy) * size + wrap(Math.round(cx) + dx)] = 1 - 0.5 * (d / r);
    }
  }
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size, v = j / size, k = j * size + i;
      const clump = 0.5 * tileNoise(u, v, 6, seed + 40) + 0.3 * tileNoise(u, v, 14, seed + 41) + 0.2 * tileNoise(u, v, 30, seed + 42);
      const g = 0.5 + (clump - 0.5) * 1.8; // patchy litter depth
      const s = 0.65 * tileNoise(u, v, 20, seed + 43) + 0.35 * hash2(i, j, seed + 44);
      const b = smooth(0.62, 0.8, s); // bare clay between leaf drifts
      const o = k * 4;
      px[o] = Math.round(Math.min(1, Math.max(0, R[k])) * 255);
      px[o + 1] = Math.round(Math.min(1, Math.max(0, g)) * 255);
      px[o + 2] = Math.round(b * 255);
      px[o + 3] = Math.round(A[k] * 255);
    }
  }
  return px;
}

// ---------- Arctic detail map ----------
/**
 * Same layout as detailPixels (R fine speckle, G clumps, B specks mask, all neutral at 0.5 / 0) for snow and tundra:
 *   R  fine grain around 0.5 with sparse bright crystal glints (snow sparkle; on bare ground a few pale lichen and quartz grains)
 *   G  tussocks and hummocks (6-50 cm), also the soft drift texture of the snow
 *   B  sparse lichen / gravel specks (mask)
 *   A  wind ripples: fine parallel ridges (about 20 per tile) that wander a little; the shader samples this rotated to the wind
 * Deterministic for a seed. Illustrative.
 */
export function detailPixelsArctic(size = DETAIL_SIZE, seed = 421) {
  const px = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size, v = j / size;
      const white = hash2(i, j, seed + 1);
      const glint = hash2(i, j, seed + 8) > 0.988 ? 0.45 : 0; // sparse bright crystals
      const r = 0.5 + (white - 0.5) * 0.3 + (tileNoise(u, v, 48, seed + 2) - 0.5) * 0.25 + glint;
      const clump = 0.5 * tileNoise(u, v, 8, seed + 4) + 0.3 * tileNoise(u, v, 16, seed + 5) + 0.2 * tileNoise(u, v, 32, seed + 6);
      const g = 0.5 + (clump - 0.5) * 1.8;
      const s = 0.6 * tileNoise(u, v, 36, seed + 7) + 0.4 * white;
      const b = smooth(0.68, 0.86, s);
      const wob = tileNoise(u, v, 6, seed + 9) * 2.4;
      const rip = 0.5 + 0.5 * Math.sin(2 * Math.PI * (v * 20 + wob)); // 20 cycles per tile; wob is periodic, so the tile wraps
      const a = rip * (0.55 + 0.45 * tileNoise(u, v, 10, seed + 10));
      const o = (j * size + i) * 4;
      px[o] = Math.round(Math.min(1, Math.max(0, r)) * 255);
      px[o + 1] = Math.round(Math.min(1, Math.max(0, g)) * 255);
      px[o + 2] = Math.round(b * 255);
      px[o + 3] = Math.round(Math.min(1, Math.max(0, a)) * 255);
    }
  }
  return px;
}

// ---------- grass tuft geometry (plains, savanna) ----------
/**
 * One grass tuft, unit height round +Z, footprint radius about 0.5, as non-indexed triangles { pos, col }: `blades` curved blades of differing
 * height and lean (each a kinked 3-triangle strip, so it arches outward instead of standing as a straight spike), a dark base (the sward's own
 * shade, a cheap stand-in for ambient occlusion) running up to pale straw tips, and a seed head (a thin pale spike) on the tallest `heads` blades.
 * col is a brightness multiplier on the instance colour. Pure; illustrative (looks only).
 */
export function tuftData({ blades = 7, heads = 2 } = {}) {
  const pos = [], col = [];
  const T = (a, b, c, ta, tb, tc) => { pos.push(...a, ...b, ...c); col.push(ta, ta, ta, tb, tb, tb, tc, tc, tc); };
  const r = (l, k) => { const v = Math.sin(l * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  const order = Array.from({ length: blades }, (_, l) => l).sort((a, b) => r(b, 3) - r(a, 3)); // which blades are the tallest
  for (let l = 0; l < blades; l++) {
    const a = l * 2.39996 + 0.3 + (r(l, 1) - 0.5) * 0.6, ca = Math.cos(a), sa = Math.sin(a), cp = -sa, sp = ca;
    const h = 0.55 + 0.45 * r(l, 3), lean = 0.16 + 0.3 * r(l, 4), rb = 0.03 + 0.1 * r(l, 5);
    const wb = 0.075, wm = 0.05;
    const at = (rad, z, w) => [ca * rad + cp * w, sa * rad + sp * w, z];
    const b0 = at(rb, 0, -wb), b1 = at(rb, 0, wb);
    const m0 = at(rb + lean * 0.3, h * 0.55, -wm), m1 = at(rb + lean * 0.3, h * 0.55, wm);
    const tip = at(rb + lean, h * (0.93 + 0.07 * r(l, 6)), 0);
    T(b0, b1, m0, 0.62, 0.62, 1.05); T(b1, m1, m0, 0.62, 1.05, 1.05); T(m0, m1, tip, 1.05, 1.05, 1.45);
    if (order.indexOf(l) < heads) { // seed head: a slim pale spike carried on from the tip
      const c0 = at(rb + lean * 0.88, h * 0.78, -0.035), c1 = at(rb + lean * 0.88, h * 0.78, 0.035), end = at(rb + lean * 1.15, h * 1.1, 0);
      T(c0, c1, end, 1.6, 1.6, 1.9);
    }
  }
  return { pos: Float32Array.from(pos), col: Float32Array.from(col) };
}

// ---------- River detail map ----------
/**
 * Same layout as detailPixels (R fine speckle, G clumps, B specks mask) for a floodplain: R is fine grain plus sparse leaf-litter stamps (the forest
 * floor; maple and cottonwood leaves) and dark silt flecks; G is broad silt and litter mottling; B is sparse bare-sand and pebble specks; A holds sand
 * ripples: wavy parallel ridges (about 26 per tile) that the river terrain shader shows only on pale sand, bank and bed alike. Deterministic. Illustrative.
 */
export function detailPixelsRiver(size = DETAIL_SIZE, seed = 441) {
  const px = new Uint8Array(size * size * 4);
  const R = new Float32Array(size * size);
  const wrap = (v) => ((v % size) + size) % size;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size;
    R[j * size + i] = 0.5 + (hash2(i, j, seed + 1) - 0.5) * 0.32 + (tileNoise(u, v, 48, seed + 2) - 0.5) * 0.3;
  }
  for (let n = 0; n < 650; n++) { // leaf litter: sparse oriented ellipses
    const cx = hash2(n, 1, seed + 10) * size, cy = hash2(n, 2, seed + 11) * size, ang = hash2(n, 3, seed + 12) * Math.PI;
    const len = 7 + 12 * hash2(n, 4, seed + 13), wid = len * (0.3 + 0.15 * hash2(n, 5, seed + 14));
    const val = 0.5 + (hash2(n, 6, seed + 15) - 0.5) * 0.7, ca = Math.cos(ang), sa = Math.sin(ang), reach = Math.ceil(len / 2) + 1;
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const a = dx * ca + dy * sa, b = -dx * sa + dy * ca;
      if ((a / (len / 2)) ** 2 + (b / (wid / 2)) ** 2 > 1) continue;
      R[wrap(Math.round(cy) + dy) * size + wrap(Math.round(cx) + dx)] = val + (Math.abs(b) < 0.6 ? -0.1 : 0);
    }
  }
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size, v = j / size, k = j * size + i;
      const clump = 0.5 * tileNoise(u, v, 6, seed + 40) + 0.3 * tileNoise(u, v, 14, seed + 41) + 0.2 * tileNoise(u, v, 30, seed + 42);
      const s = 0.6 * tileNoise(u, v, 36, seed + 43) + 0.4 * hash2(i, j, seed + 44);
      const wob = tileNoise(u, v, 5, seed + 45) * 2.2;
      const rip = 0.5 + 0.5 * Math.sin(2 * Math.PI * (v * 26 + wob + 0.35 * Math.sin(2 * Math.PI * u * 3))); // wavy ridges (periodic in u and v, so the tile wraps)
      const o = k * 4;
      px[o] = Math.round(Math.min(1, Math.max(0, R[k])) * 255);
      px[o + 1] = Math.round(Math.min(1, Math.max(0, 0.5 + (clump - 0.5) * 1.8)) * 255);
      px[o + 2] = Math.round(smooth(0.66, 0.86, s) * 255);
      px[o + 3] = Math.round(rip * (0.6 + 0.4 * tileNoise(u, v, 9, seed + 46)) * 255);
    }
  }
  return px;
}

// ---------- Desert detail map ----------
/**
 * Same layout as detailPixels (R fine speckle, G clumps, B specks mask) for sand and desert pavement: R is fine sand grain plus scattered pebbles (round
 * stamps, each its own brightness, lit from one side); G is broad soft mottling with faint wind-ripple banding; B marks the darker pebbles and bare caliche
 * specks (the shader mixes them toward soil); A is 255. Deterministic. Illustrative.
 */
export function detailPixelsDesert(size = DETAIL_SIZE, seed = 461) {
  const px = new Uint8Array(size * size * 4);
  const R = new Float32Array(size * size), B = new Float32Array(size * size);
  const wrap = (v) => ((v % size) + size) % size;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size;
    R[j * size + i] = 0.5 + (hash2(i, j, seed + 1) - 0.5) * 0.36 + (tileNoise(u, v, 48, seed + 2) - 0.5) * 0.22;
  }
  for (let n = 0; n < 520; n++) { // pebbles
    const cx = hash2(n, 1, seed + 10) * size, cy = hash2(n, 2, seed + 11) * size, r = 2.5 + 6.5 * Math.pow(hash2(n, 3, seed + 12), 2);
    const val = 0.5 + (hash2(n, 4, seed + 13) - 0.5) * 0.9, dark = val < 0.45, reach = Math.ceil(r);
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > r) continue;
      const k = wrap(Math.round(cy) + dy) * size + wrap(Math.round(cx) + dx);
      R[k] = val + 0.12 * (-(dx + dy) / (2 * r)) - 0.08 * (d / r);
      if (dark) B[k] = 1;
    }
  }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size, k = j * size + i;
    const clump = 0.5 * tileNoise(u, v, 6, seed + 40) + 0.3 * tileNoise(u, v, 14, seed + 41) + 0.2 * tileNoise(u, v, 30, seed + 42);
    const rip = 0.06 * Math.sin(2 * Math.PI * (v * 18 + tileNoise(u, v, 5, seed + 43) * 2));
    const s = 0.6 * tileNoise(u, v, 36, seed + 44) + 0.4 * hash2(i, j, seed + 45), o = k * 4;
    px[o] = Math.round(Math.min(1, Math.max(0, R[k])) * 255);
    px[o + 1] = Math.round(Math.min(1, Math.max(0, 0.5 + (clump - 0.5) * 1.8 + rip)) * 255);
    px[o + 2] = Math.round(Math.max(B[k], smooth(0.8, 0.9, s)) * 255);
    px[o + 3] = 255;
  }
  return px;
}

/**
 * Mangrove detail map (TIDAL only): estuarine mud with fine crab pellets and burrow dots, and rippled sand in the alpha channel. R fine grain, G broad mottling (damp patches),
 * B dark specks: pellet balls and burrow openings (a mask the shader pulls toward soil), A sand ripples (0.5 flat, +- along wavy crests). Deterministic, tileable, illustrative.
 */
export function detailPixelsMangrove(size = DETAIL_SIZE, seed = 521) {
  const px = new Uint8Array(size * size * 4);
  const B = new Float32Array(size * size), R = new Float32Array(size * size);
  const wrap = (v) => ((v % size) + size) % size;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size;
    R[j * size + i] = 0.5 + (hash2(i, j, seed + 1) - 0.5) * 0.3 + (tileNoise(u, v, 40, seed + 2) - 0.5) * 0.24;
  }
  const pellets = Math.max(30, Math.round(700 * (size / 512) ** 2));
  for (let n = 0; n < pellets; n++) { // pellets (small, dark) and burrow openings (a few larger dark dots with a pale rim)
    const cx = hash2(n, 1, seed + 10) * size, cy = hash2(n, 2, seed + 11) * size, burrow = hash2(n, 3, seed + 12) > 0.8, r = burrow ? 2.4 + 1.6 * hash2(n, 4, seed + 13) : 1 + 1.2 * hash2(n, 4, seed + 13);
    const reach = Math.ceil(r + 1.5);
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const d = Math.hypot(dx, dy), k = wrap(Math.round(cy) + dy) * size + wrap(Math.round(cx) + dx);
      if (d <= r) { B[k] = 1; R[k] = burrow ? 0.2 : 0.4; } else if (burrow && d <= r + 1.5) R[k] = 0.72; // the rim of excavated mud
    }
  }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size, k = j * size + i;
    const clump = 0.55 * tileNoise(u, v, 6, seed + 40) + 0.3 * tileNoise(u, v, 14, seed + 41) + 0.15 * tileNoise(u, v, 30, seed + 42);
    const rip = 0.5 + 0.5 * Math.sin(2 * Math.PI * (v * 22 + tileNoise(u, v, 5, seed + 43) * 2.4)); // rippled sand
    px[k * 4] = Math.round(Math.min(1, Math.max(0, R[k])) * 255);
    px[k * 4 + 1] = Math.round(Math.min(1, Math.max(0, 0.5 + (clump - 0.5) * 1.7)) * 255);
    px[k * 4 + 2] = Math.round(B[k] * 255);
    px[k * 4 + 3] = Math.round((0.25 + 0.5 * rip) * 255);
  }
  return px;
}

/**
 * Top End detail map (PYRIC only): lateritic red soil with laterite pebbles, grass-stubble flecks and bare-soil specks. R fine grain, G broad mottling (grass density patches),
 * B dark specks and bare flecks (the shader mixes them toward soil), A is 255. Deterministic, tileable, illustrative.
 */
export function detailPixelsTopend(size = DETAIL_SIZE, seed = 571) {
  const px = new Uint8Array(size * size * 4);
  const R = new Float32Array(size * size), B = new Float32Array(size * size);
  const wrap = (v) => ((v % size) + size) % size;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size;
    R[j * size + i] = 0.5 + (hash2(i, j, seed + 1) - 0.5) * 0.4 + (tileNoise(u, v, 44, seed + 2) - 0.5) * 0.2;
  }
  const pebbles = Math.max(30, Math.round(420 * (size / 512) ** 2));
  for (let n = 0; n < pebbles; n++) { // laterite pebbles: small and round, darker or paler
    const cx = hash2(n, 1, seed + 10) * size, cy = hash2(n, 2, seed + 11) * size, r = 1.2 + 2.6 * hash2(n, 3, seed + 12), val = 0.35 + 0.5 * hash2(n, 4, seed + 13), reach = Math.ceil(r);
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      if (Math.hypot(dx, dy) > r) continue;
      const k = wrap(Math.round(cy) + dy) * size + wrap(Math.round(cx) + dx);
      R[k] = val; if (val < 0.5) B[k] = 1;
    }
  }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size, k = j * size + i;
    const clump = 0.5 * tileNoise(u, v, 5, seed + 40) + 0.3 * tileNoise(u, v, 13, seed + 41) + 0.2 * tileNoise(u, v, 29, seed + 42);
    const s = 0.6 * tileNoise(u, v, 34, seed + 43) + 0.4 * hash2(i, j, seed + 44), o = k * 4;
    px[o] = Math.round(Math.min(1, Math.max(0, R[k])) * 255);
    px[o + 1] = Math.round(Math.min(1, Math.max(0, 0.5 + (clump - 0.5) * 1.8)) * 255);
    px[o + 2] = Math.round(Math.max(B[k], smooth(0.78, 0.9, s)) * 255);
    px[o + 3] = 255;
  }
  return px;
}
