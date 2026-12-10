// Great Plains Fear Model: level-of-detail helpers for the natural 3-D look. Pure and Node-testable (no DOM, no three.js).
// Everything here is rendering, not model, and every constant is `illustrative` (hand-tuned for looks, nothing measured).
// The rule behind all of it: detail depends on distance from the CAMERA and on a fixed budget, never on which way the
// camera faces, so following an animal across the map cannot make far trees or grass cost more or look sharper than near ones.

export const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- grass tufts ----------
export const GRASS_BASE_STEP_M = 0.35; // illustrative: finest tuft lattice (about 8 tufts per m2 before thinning)
export const GRASS_D0 = [12, 120]; // illustrative: half-density distance (m) follows the orbit distance (0.7 x) within this range
export const GRASS_KEEP_POW = 3; // illustrative: keep = 1/(1 + (d/d0)^3): about 90 percent kept inside d0/2, 11 percent at 2 d0, a smooth S rather than a ramp
export const GRASS_R_PER_D0 = 5; // illustrative: tufts reach R = 5 x d0 from the camera; there the keep fraction is 1/126 and the tufts have shrunk to nothing
export const GRASS_FADE_FRAC = 0.5; // illustrative: tuft height and width fade from 0.5 R to R
export const GRASS_MAX_SCALE = 2.5; // illustrative: thinned tufts widen by up to this factor so the sward still reads as continuous
export const GRASS_MAX_LEVEL = 6; // illustrative: lattice coarsens by 2^level at most

/** Fraction of lattice tufts kept at camera distance d: 1 at the camera, 1/2 at d0, falling smoothly (no edge). */
export function grassKeep(d, d0) { return 1 / (1 + (d / d0) ** GRASS_KEEP_POW); }

/** Height/width fade 1 -> 0 over the outer part of the patch, so the last tufts shrink into the ground instead of ending in a line. */
export function grassEdgeFade(d, R) { return 1 - smoothstep(GRASS_FADE_FRAC * R, R, d); }

export const GRASS_BUDGET = 24000; // illustrative: expected tufts per rebuild (the hard instance cap in view3d.js is higher, so chance never truncates the patch)

/** Expected number of kept tufts for a patch: the density keep(d)/cell^2 (at most one per coarse cell) integrated over the disc. */
export function grassExpectedCount(d0, R, level) {
  const stride = 1 << level, cell = GRASS_BASE_STEP_M * stride, bins = 200;
  let sum = 0;
  for (let b = 0; b < bins; b++) {
    const d = (b + 0.5) * R / bins;
    sum += 2 * Math.PI * d * (R / bins) * Math.min(grassKeep(d, d0) * stride * stride, 1) / (cell * cell);
  }
  return sum;
}

/**
 * Patch parameters for an orbit distance: half-density distance d0, outer radius R, and the coarsest-needed lattice level (stride 2^level),
 * the finest one whose expected tuft count fits GRASS_BUDGET. So the count is bounded at every distance, whichever way the camera looks.
 */
export function grassParams(dist) {
  const d0 = Math.min(GRASS_D0[1], Math.max(GRASS_D0[0], 0.7 * dist));
  const R = GRASS_R_PER_D0 * d0;
  let level = 0;
  while (level < GRASS_MAX_LEVEL && grassExpectedCount(d0, R, level) > GRASS_BUDGET) level++;
  return { d0, R, level, step: GRASS_BASE_STEP_M * (1 << level) };
}

/**
 * Decide one lattice tuft. u in [0,1) is the tuft's own hash. Returns null (skip) or { fade, scale }: fade multiplies the tuft's
 * height and width, scale widens it to cover the gaps left by thinning (area per kept tuft over the finest-lattice cell area).
 */
export function grassTuft(d, p, u) {
  if (d >= p.R) return null;
  const keep = grassKeep(d, p.d0), stride = 1 << p.level;
  if (u >= Math.min(1, keep * stride * stride)) return null; // coarse lattice: each kept cell stands for stride^2 fine cells
  const fade = grassEdgeFade(d, p.R);
  if (fade < 0.03) return null;
  return { fade, scale: Math.min(GRASS_MAX_SCALE, Math.max(1 / Math.sqrt(keep), stride)) };
}

// ---------- shrubs ----------
export const SHRUB_KEEP_D0_M = 150; // illustrative: half the shrubs are kept at this camera distance
export const SHRUB_FADE_M = [450, 900]; // illustrative: shrub size fades to nothing between these distances (they are a few px by then; the ground colour carries them)
export const SHRUB_MAX_SCALE = 2; // illustrative: thinned shrubs widen by up to this factor

/** { fade, scale } for a shrub at camera distance d with per-shrub hash u, or null when thinned away. */
export function shrubLod(d, u) {
  const q = d / SHRUB_KEEP_D0_M, keep = 1 / (1 + q * q);
  if (u >= keep) return null;
  const fade = 1 - smoothstep(SHRUB_FADE_M[0], SHRUB_FADE_M[1], d);
  if (fade < 0.03) return null;
  return { fade, scale: Math.min(SHRUB_MAX_SCALE, 1 / Math.sqrt(keep)) };
}

// ---------- trees ----------
// Tier 0: lobes at high subdivision (leaf-scale lumps). 1: four lobes. 2: two lobes. 3: one blob. A tree is never cheaper than
// its distance says, and each tier above the last has a hard instance cap, so the full-detail count is fixed whatever the view.
export const TREE_TIER_M = [30, 110, 380]; // illustrative: a tree is in tier t while closer than TREE_TIER_M[t] (tier 3 beyond the last)
export const TREE_TIER_CAP = [20, 110, 320]; // illustrative: most trees per tier; the farthest ones in a full tier drop to the next
export const TREE_TIER_HYST = 0.12; // illustrative: a tree changes tier only after crossing the boundary by this fraction, so none flickers

/** Tier of a tree at distance d, with hysteresis toward its previous tier (null for none). */
export function treeTier(d, prev = null, bounds = TREE_TIER_M, hyst = TREE_TIER_HYST) {
  let t = 0;
  while (t < bounds.length && d >= bounds[t]) t++;
  if (prev == null || prev === t) return t;
  if (t > prev) return d < bounds[prev] * (1 + hyst) ? prev : t; // moving away: hold the finer tier a little longer
  return d > bounds[t] * (1 - hyst) ? prev : t; // coming closer: wait until clearly inside the finer tier
}

/**
 * Tiers for every tree: distance with hysteresis, then each capped tier keeps its nearest trees and demotes the rest one tier.
 * @param {number[]} dists camera distance per tree @param {(number|null)[]} prev previous tiers (mutated in place with the result)
 * @returns {number[]} the tiers (same array as prev when given)
 */
export function assignTreeTiers(dists, prev = [], caps = TREE_TIER_CAP, bounds = TREE_TIER_M, hyst = TREE_TIER_HYST) {
  const n = dists.length;
  const tier = prev.length === n ? prev : new Array(n).fill(null);
  for (let i = 0; i < n; i++) tier[i] = treeTier(dists[i], tier[i], bounds, hyst);
  for (let t = 0; t < caps.length; t++) {
    const mine = [];
    for (let i = 0; i < n; i++) if (tier[i] === t) mine.push(i);
    if (mine.length <= caps[t]) continue;
    mine.sort((a, b) => dists[a] - dists[b]);
    for (let q = caps[t]; q < mine.length; q++) tier[mine[q]] = t + 1;
  }
  return tier;
}

// ---------- ground detail (mirrored in the terrain shader) ----------
export const MICRO_TILE_M = 0.43; // illustrative: close-up detail tile, a non-multiple of the 4 m fine tile so the repeats never line up (about 0.8 mm per texel at 512 px)
export const MICRO_FADE_M = [2.5, 14]; // illustrative: fragment distance over which the close-up octave fades out (past about 14 m it is below a pixel anyway)

/** Weight of the close-up detail octave at fragment distance d (1 near, 0 far, smooth). */
export function microFade(d) { return 1 - smoothstep(MICRO_FADE_M[0], MICRO_FADE_M[1], d); }

/** Hold-off so colour blending between meshes of different resolution (see buildGrid colourEdge): blur radius at an edge distance. */
export function blurAtEdge(dEdge, band, ownBlurM, targetBlurM) {
  if (!(band > 0) || dEdge >= band) return ownBlurM;
  const u = smoothstep(0, band, Math.max(0, dEdge));
  return targetBlurM + (ownBlurM - targetBlurM) * u;
}

export const OCCLUDE_MAX_DIST_M = 150; // illustrative: only close orbits hide crowns in the line of sight (far away a crown over the target is small)
export const OCCLUDE_MARGIN = 0.9; // illustrative: a crown hides when the camera-to-target segment passes within this x its radius of its centre

/**
 * True when a crown (centre p, radius r) sits on the segment from the camera c to the orbit target t, so it would hide the
 * animal being looked at. Pure; used by view3d.js updateTrees to drop those crowns (the trunk stays).
 */
export function blocksView(c, t, p, r) {
  const dx = t.x - c.x, dy = t.y - c.y, dz = t.z - c.z;
  const L2 = dx * dx + dy * dy + dz * dz;
  if (!(L2 > 0) || L2 > OCCLUDE_MAX_DIST_M * OCCLUDE_MAX_DIST_M) return false;
  const u = Math.min(1, Math.max(0, ((p.x - c.x) * dx + (p.y - c.y) * dy + (p.z - c.z) * dz) / L2));
  return Math.hypot(c.x + dx * u - p.x, c.y + dy * u - p.y, c.z + dz * u - p.z) < OCCLUDE_MARGIN * r;
}
