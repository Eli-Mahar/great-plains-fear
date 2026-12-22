// P2-R1 Ring 1 (100 <= max(|x|,|y|) < 200 m, 2 m LOD): the colony edge.
// Content: clip gradient (COLONY_CLIPPED discs fading to mixed grass), sparse outlying mounds,
// soapweed yucca and sand sagebrush patches, one swift fox den. RESEARCH.md §5 (colonies set vegetation structure).
// Every number marked "illustrative" is hand-set, not measured.
import { Cover, Profile, DEFAULT_SEED, mulberry32, noise2, fbm2, inRing } from '../contracts.js';
import { sampleBaseInner as sampleBase, distanceToInnerCreek as distanceToCreek } from './base.js'; // 2 km frame: rings 0-4 keep generating against the original 1 km ground and creek
import { TERRAIN_SOURCE } from './source.js';

export const RING_INNER = 100; // ring 1 inner square half-width (m); contract (PLAN §2)
export const RING_OUTER = 200; // ring 1 outer square half-width (m)
const MARGIN = 0.4; // keep footprints this far inside the ring (m)

// ---------- Colony clip lobes ----------
// Ring 0's clip is a circle (center COLONY_C, r 95, soft 15) that owns the fade. Ring 1 only adds organic lobes
// where that circle comes close to ring 1: the four mid-sides. No feature runs parallel to the ring edge.
export const COLONY_C = [3, -2]; // matches ring 0's colony center
export const LOBE_R = [6, 14]; // illustrative
export const LOBE_SOFT_FRAC = 0.6; // illustrative: soft = 0.6 r
export const LOBE_VEG = [0.05, 0.2]; // rising with distance from the colony center
export const LOBE_DIST = [95, 135]; // veg ramp span (m from colony center)
export const LOBE_TRIES_PER_SIDE = 14; // illustrative, gated by noise

// ---------- Outlying mounds ----------
export const MOUND_DENSITY_PER_HA = 5; // illustrative: sparse colony edge, far below ring 0's 70/ha core (RESEARCH §10); mean density over the first 30 m; peak 2x at the edge, linear taper to 0 at 30 m
export const MOUND_BAND_M = 30; // illustrative (PLAN §4 range)
// Per-profile ranges follow ring 0 (RESEARCH §10, Cincotta 1989: dome wide and low, crater narrow and taller); heights illustrative within type.
export const MOUND_DOME = { r: [0.9, 1.25], dh: [0.15, 0.35] };
export const MOUND_CRATER = { r: [0.5, 0.9], dh: [0.3, 0.6] };

// ---------- Shrub patches ----------
export const PATCH_CLUSTERS = 36; // illustrative: number of clumps
export const PATCH_MIN_MEMBERS = 3; // illustrative
export const PATCH_MAX_MEMBERS = 9; // illustrative
export const PATCH_SPREAD = 4.5; // illustrative: clump radius (m)
export const CREEK_CLEARANCE = 5; // m (illustrative)
export const YUCCA_R = [0.5, 0.9]; // m, illustrative
export const YUCCA_VEG = [0.4, 0.6]; // m, illustrative
export const SAGE_R = [0.8, 1.5]; // m, illustrative
export const SAGE_VEG = [0.7, 1.2]; // m, illustrative

// ---------- Den ----------
export const DEN_R = 1.1; // illustrative
export const DEN_DH = 0.4;

// ---------- Wallows ----------
export const WALLOW_N = 2; // illustrative: ring 1's share of the extra wallows (1-3); ring 2-3 has 5 (RESEARCH §10)
export const WALLOW_R = [2, 5]; // RESEARCH §10: Horne et al. 2024 wallow areas 13.4-83.4 m2, r ~2.1-5.2 m
export const WALLOW_DH = [-0.4, -0.2]; // illustrative: depth is not sourced
export const WALLOW_SLOPE_MAX = 0.03; // illustrative: max base rise/run across the footprint (flat ground)
export const WALLOW_CLEAR = 3; // illustrative: m of clearance from mounds, shrubs and the den

const cheb = (x, y) => Math.max(Math.abs(x), Math.abs(y));
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const isWater = (x, y) => sampleBase(x, y).cover === Cover.WATER;

/** Point on the square of half-width c at perimeter parameter s in [0, 8c). */
function squarePoint(c, s) {
  const side = Math.floor(s / (2 * c));
  const t = (s - side * 2 * c) - c;
  return side === 0 ? [t, c] : side === 1 ? [c, -t] : side === 2 ? [-t, -c] : [-c, t];
}

function gradientDiscs(rng, out) {
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < LOBE_TRIES_PER_SIDE; i++) {
      const r = lerp(LOBE_R[0], LOBE_R[1], rng());
      const t = (rng() * 2 - 1) * 42; // offset along the side from its midpoint
      const extra = rng() ** 3 * 16 * (0.4 + noise2(t / 15 + side * 9, 0.5, DEFAULT_SEED + 402)); // noise sets reach
      const present = noise2(t / 18 + side * 7, 3.5, DEFAULT_SEED + 401) > 0.38; // noise sets presence
      if (!present) continue;
      const c = RING_INNER + MARGIN + r + extra;
      const [x, y] = squarePoint(c, side * 2 * c + c + t);
      if (cheb(x, y) - r < RING_INNER + MARGIN || cheb(x, y) + r >= RING_OUTER - MARGIN) continue;
      const dist = Math.hypot(x - COLONY_C[0], y - COLONY_C[1]);
      if (dist < LOBE_DIST[0] || dist > LOBE_DIST[1] + 5) continue;
      const veg = lerp(LOBE_VEG[0], LOBE_VEG[1], clamp01((dist - LOBE_DIST[0]) / (LOBE_DIST[1] - LOBE_DIST[0])));
      out.push({ kind: 'clip_disc', x, y, r, profile: Profile.DISC, dh: 0, cover: Cover.COLONY_CLIPPED,
        veg, soft: r * LOBE_SOFT_FRAC, z: 0 });
    }
  }
}

function moundFeatures(rng, out) {
  const outer = RING_INNER + MOUND_BAND_M;
  const areaHa = ((2 * outer) ** 2 - (2 * RING_INNER) ** 2) / 1e4;
  const n = Math.round(MOUND_DENSITY_PER_HA * areaHa);
  let placed = 0, guard = 0;
  while (placed < n && guard++ < 20000) {
    // depth in band, accepted with linear taper 1 -> 0 (area weighting ignored: density is per area, so weight by 1/perimeter)
    const depth = rng() * MOUND_BAND_M;
    if (rng() > 1 - depth / MOUND_BAND_M) continue;
    const c = RING_INNER + depth;
    const [x, y] = squarePoint(c, rng() * 8 * c);
    const dome = rng() < 0.5;
    const t = dome ? MOUND_DOME : MOUND_CRATER;
    const r = lerp(t.r[0], t.r[1], rng());
    if (cheb(x, y) - r < RING_INNER + MARGIN) continue;
    if (isWater(x, y)) continue;
    out.push({ kind: 'outlying_mound', x, y, r, profile: dome ? Profile.DOME : Profile.CRATER,
      dh: lerp(t.dh[0], t.dh[1], rng()), cover: Cover.MOUND, veg: 0, z: 2 });
    placed++;
  }
  // '3dep' mode (SITE.md §9): the measured DTM already resolves real mounds, so outlying mounds keep their position,
  // radius, profile and Cover.MOUND (sim.js reads that cover as the burrow refuge) but add no height of their own.
  // dh is zeroed only after the loop, so the RNG draws, and with them every position and size, match procedural mode.
  // The swift fox den (denFeature) keeps its dh.
  if (TERRAIN_SOURCE === '3dep') for (const f of out) if (f.kind === 'outlying_mound') f.dh = 0;
}

function patchFeatures(rng, out) {
  let clusters = 0, guard = 0;
  while (clusters < PATCH_CLUSTERS && guard++ < 20000) {
    const cx = (rng() * 2 - 1) * (RING_OUTER - 2), cy = (rng() * 2 - 1) * (RING_OUTER - 2);
    const c = cheb(cx, cy);
    if (c < 150 || c > RING_OUTER - 8) continue; // outer half of the ring
    if (fbm2(cx, cy, { scale: 40, octaves: 3, seed: DEFAULT_SEED + 411 }) < 0.5) continue; // clump with noise
    const sage = noise2(cx / 60, cy / 60, DEFAULT_SEED + 412) > 0.5;
    const members = PATCH_MIN_MEMBERS + Math.floor(rng() * (PATCH_MAX_MEMBERS - PATCH_MIN_MEMBERS + 1));
    let got = 0;
    for (let i = 0; i < members * 4 && got < members; i++) {
      const a = rng() * Math.PI * 2, d = PATCH_SPREAD * Math.sqrt(rng());
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      const isSage = sage ? rng() < 0.85 : rng() < 0.15;
      const r = isSage ? lerp(SAGE_R[0], SAGE_R[1], rng()) : lerp(YUCCA_R[0], YUCCA_R[1], rng());
      const veg = isSage ? lerp(SAGE_VEG[0], SAGE_VEG[1], rng()) : lerp(YUCCA_VEG[0], YUCCA_VEG[1], rng());
      if (cheb(x, y) + r >= RING_OUTER - MARGIN || cheb(x, y) - r < 150) continue;
      if (distanceToCreek(x, y) - r < CREEK_CLEARANCE) continue;
      if (isWater(x, y)) continue;
      out.push({ kind: isSage ? 'sand_sagebrush' : 'soapweed_yucca', x, y, r,
        profile: isSage ? Profile.DOME : Profile.CONE, dh: 0, cover: Cover.SHRUB, veg, soft: 0.3, z: 1 });
      got++;
    }
    if (got > 0) clusters++;
  }
}

function denFeature() {
  const rng = mulberry32(DEFAULT_SEED + 421);
  for (let i = 0; i < 5000; i++) {
    const c = 165 + rng() * 25;
    const [x, y] = squarePoint(c, rng() * 8 * c);
    if (cheb(x, y) + DEN_R >= RING_OUTER - MARGIN) continue;
    if (distanceToCreek(x, y) < 20 || isWater(x, y)) continue;
    return { kind: 'swift_fox_den', x, y, r: DEN_R, profile: Profile.DOME, dh: DEN_DH, cover: Cover.MOUND, veg: 0, z: 2 };
  }
  throw new Error('ring1: no den site');
}

function wallowFeatures(rng, out) {
  const den = denFeature();
  const others = [...out.filter((f) => f.cover === Cover.MOUND || f.cover === Cover.SHRUB), den];
  let placed = 0;
  for (let t = 0; t < 20000 && placed < WALLOW_N; t++) {
    const x = (rng() * 2 - 1) * (RING_OUTER - 2), y = (rng() * 2 - 1) * (RING_OUTER - 2);
    const r = lerp(WALLOW_R[0], WALLOW_R[1], rng()), dh = lerp(WALLOW_DH[0], WALLOW_DH[1], rng());
    if (cheb(x, y) - r - 0.5 < RING_INNER + MARGIN || cheb(x, y) + r + 0.5 >= RING_OUTER - MARGIN) continue;
    if (distanceToCreek(x, y) < 50 + r || isWater(x, y)) continue;
    if (others.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + WALLOW_CLEAR)) continue;
    if (out.some((o) => o.kind === 'wallow' && Math.hypot(o.x - x, o.y - y) < 40)) continue;
    const zc = sampleBase(x, y).dtm;
    let flat = true;
    for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const b = sampleBase(x + ux * r, y + uy * r);
      if (b.cover === Cover.WATER || Math.abs(b.dtm - zc) / r > WALLOW_SLOPE_MAX) flat = false;
    }
    if (!flat) continue;
    out.push({ kind: 'wallow', x, y, r, profile: Profile.DOME, dh, cover: Cover.WALLOW, veg: 0, z: 3 });
    placed++;
  }
}

let cache = null;
/** @returns {import('../contracts.js').Feature[]} */
export function features() {
  if (!cache) {
    const out = [];
    gradientDiscs(mulberry32(DEFAULT_SEED + 431), out);
    moundFeatures(mulberry32(DEFAULT_SEED + 432), out);
    patchFeatures(mulberry32(DEFAULT_SEED + 433), out);
    out.push(denFeature());
    wallowFeatures(mulberry32(DEFAULT_SEED + 434), out);
    cache = out;
  }
  return cache.map((f) => ({ ...f }));
}

// ---------- Spawns ----------
function place(rng, accept, tries = 400) {
  let best = null;
  for (let i = 0; i < tries; i++) {
    const x = (rng() * 2 - 1) * (RING_OUTER - 1), y = (rng() * 2 - 1) * (RING_OUTER - 1);
    if (!inRing(x, y, 1) || isWater(x, y)) continue;
    const s = accept(x, y);
    if (s === true) return [x, y];
    if (s !== false && (!best || s > best.s)) best = { x, y, s };
  }
  if (best) return [best.x, best.y];
  return [150, 150]; // fallback: mid ring, checked non-water by tests
}
const ringBand = (lo, hi) => (x, y) => { const c = cheb(x, y); return c >= lo && c < hi; };

/** @returns {import('../contracts.js').Animal[]} */
export function spawn(rng) {
  const out = [];
  const count = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
  const add = (id, speciesId, [x, y], state) => out.push({ id, speciesId, x, y, state });
  const grp = (prefix, speciesId, n, accept, state) => {
    for (let i = 1; i <= n; i++) add(`r1-${prefix}-${i}`, speciesId, place(rng, accept), state);
  };
  grp('meadowlark', 'western-meadowlark', count(6, 10), () => true, 'forage');
  // taller grass: veg >= 0.3 m, else the tallest cell found
  grp('grasshopper-sparrow', 'grasshopper-sparrow', count(6, 10), (x, y) => (sampleBase(x, y).veg >= 0.3 ? true : sampleBase(x, y).veg), 'idle');
  grp('horned-lark', 'horned-lark', count(2, 4), ringBand(100, 140), 'forage');
  grp('badger', 'american-badger', 1, ringBand(103, 125), 'idle');
  const den = denFeature();
  add('r1-swift-fox-1', 'swift-fox', [den.x + 1.5, den.y], 'idle');
  add('r1-swift-fox-2', 'swift-fox', [den.x - 1.5, den.y + 0.5], 'idle');
  grp('ground-squirrel', 'thirteen-lined-ground-squirrel', count(1, 2), ringBand(100, 140), 'forage');
  return out;
}
