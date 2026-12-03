// P2-R2: rings 2-3 (200 <= max(|x|,|y|) < 400 m): riparian corridor and the creek pool.
// Sources: RESEARCH.md §5 (dominance contest at a water resource, Martin & Ghalambor); PLAN.md §2-§4.
// All densities, counts and radii below are illustrative except where PLAN §4 gives ranges (still illustrative).
import { Cover, Profile, LANDMARKS, DEFAULT_SEED, mulberry32, ringAt } from '../contracts.js';
import { sampleBaseInner as sampleBase, creekPath, distanceToInnerCreek as distanceToCreek, drawAt, trailAt } from './base.js'; // 2 km frame: rings 0-4 keep generating against the original 1 km ground and creek

// ---------- Illustrative constants ----------
const SEED_OFFSET = 23; // illustrative: features() RNG seed = DEFAULT_SEED + 23
const TREE_R = [5, 12]; // RESEARCH §10: open-grown plains cottonwood crowns 18-30 m across; 10-24 m across for a mixed-age stand (range illustrative)
const TREE_VEG = [12, 25]; // illustrative (PLAN §4 range): cottonwood height (m)
const TREE_D = [8, 40]; // illustrative (PLAN §4 range): crown distance from creek centerline (m)
const TREE_CLUSTER_STEP = [5, 12]; // illustrative: creek vertices (6 m each) between cluster centers, so 30-72 m
const TREE_CLUSTER_SIZE = [3, 7]; // illustrative: crowns per cluster
const TREE_CLUSTER_SIGMA = 9; // illustrative: cluster spread (m)
const TREE_MIN_SEP = 3; // illustrative: min distance between crown centers (m)
const SHRUB_R = [2, 5]; // illustrative (PLAN §4 range): thicket radius (m)
const SHRUB_VEG = [1, 2.5]; // illustrative (PLAN §4 range): thicket height (m)
const SHRUB_D = [12, 45]; // illustrative: floodplain margin distance from creek (m)
const SHRUB_CLUSTER_STEP = [3, 8]; // illustrative: creek vertices between thicket clusters
const SHRUB_CLUSTER_SIZE = [2, 4]; // illustrative
const SHRUB_CLUSTER_SIGMA = 6; // illustrative
const POOL_WATER_R = 6; // illustrative (PLAN §4 range)
const POOL_DH = -0.8; // illustrative (PLAN §4 range)
const POOL_MARGIN_R = 15; // illustrative (PLAN §4 range)
const POOL_MARGIN_VEG = 0.02; // illustrative (PLAN §4 range)
const POOL_KEEPOUT = 22; // illustrative: no cottonwood/thicket centers within this of the pool (keeps the contest site open)
const WALLOW_N = 5; // illustrative: rings 2-3 share of the 3-8 extra wallows (RESEARCH §10; ring 1 is blocked by test/ring1.test.mjs:23)
const WALLOW_R = [2, 5]; // RESEARCH §10: Horne et al. 2024 wallow areas 13.4-83.4 m2, r ~2.1-5.2 m
const WALLOW_DH = [-0.4, -0.2]; // illustrative: wallow depth is not sourced (ring 0's wallow is -0.3 m)
const WALLOW_SLOPE_MAX = 0.03; // illustrative: max base rise/run across the footprint (flat ground)
const WALLOW_CREEK_CLEAR = 10; // illustrative: m beyond the widest floodplain (FP_MIN+FP_VAR = 40 m, base.js) so no floodplain, cottonwood or water
const WALLOW_SEP = 40; // illustrative: min distance between wallow centers (m)
const WALLOW_POOL_CLEAR = 40; // illustrative: keeps the pool contest site open
// Harvester ant nests (Pogonomyrmex occidentalis), REALISM #5. RESEARCH §10 (Wikipedia/AntWiki): nests >89 cm across, up to 80+/ha,
// a conical pebble cone on a cleared disc. Cone and disc sizes are unverified. An honest confuser for burrow mounds in a DSM.
// Density is capped for performance: 5 upland patches x up to 30 nests x 2 features (cone + disc) = at most 300 features here.
const ANT_PATCHES = 5; // illustrative
const ANT_PER_PATCH = 30; // illustrative: ~78/ha inside a 35 m patch, inside the reported up-to-80+/ha
const ANT_PATCH_R = 35; // m, illustrative
const ANT_CONE_R = [0.4, 0.5]; // m, unverified (nest > 89 cm across)
const ANT_CONE_DH = [0.1, 0.3]; // m, unverified
const ANT_DISC_R = [1, 2]; // m, unverified cleared disc
const ANT_DISC_VEG = 0.02; // m, illustrative bare cleared ground
const ANT_SEP = 6; // m between nest centers, illustrative
const ANT_CREEK_CLEAR = 60; // m from the creek: outside the floodplain (max 40 m) with margin, illustrative
const BOUND_SLACK = 0.1; // m of clearance from ring 1 / ring 4 boundaries

export const POOL = { x: LANDMARKS.pool.x, y: LANDMARKS.pool.y, r: POOL_WATER_R };

// ---------- Helpers ----------
/** Whole square footprint (x±r, y±r) lies in rings 2-3, clear of ring 1 and ring 4. */
function footprintOk(x, y, r) {
  const x0 = x - r, x1 = x + r, y0 = y - r, y1 = y + r;
  if (x0 <= -400 + BOUND_SLACK || y0 <= -400 + BOUND_SLACK || x1 >= 400 - BOUND_SLACK || y1 >= 400 - BOUND_SLACK) return false;
  // ring <= 1 occupies [-200, 200)^2
  if (x1 >= -200 - BOUND_SLACK && x0 < 200 + BOUND_SLACK && y1 >= -200 - BOUND_SLACK && y0 < 200 + BOUND_SLACK) return false;
  for (const [cx, cy] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
    const k = ringAt(cx, cy);
    if (k !== 2 && k !== 3) return false;
  }
  return true;
}

const poolDist = (x, y) => Math.hypot(x - POOL.x, y - POOL.y);
const rr = (rng, [a, b]) => a + (b - a) * rng();
const ri = (rng, [a, b]) => a + Math.floor(rng() * (b - a + 1));
function gauss(rng) {
  return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
}

/** Effective water test: base WATER always wins; the pool feature (cover WATER) also makes water. */
function isWater(x, y) {
  return poolDist(x, y) < POOL_WATER_R || sampleBase(x, y).cover === Cover.WATER;
}

// ---------- Features ----------
let cache = null;

function build() {
  const rng = mulberry32(DEFAULT_SEED + SEED_OFFSET);
  const out = [];
  const trees = [];

  // Cottonwood gallery: clusters walked along the creek path.
  let i = ri(rng, [0, 6]);
  while (i < creekPath.length) {
    const v = creekPath[i];
    i += ri(rng, TREE_CLUSTER_STEP);
    if (Math.abs(v.x) < 180 && Math.abs(v.y) < 180) continue;
    const ang = rng() * Math.PI * 2, off = rr(rng, [10, 25]);
    const cx = v.x + Math.cos(ang) * off, cy = v.y + Math.sin(ang) * off;
    const n = ri(rng, TREE_CLUSTER_SIZE);
    for (let k = 0; k < n; k++) {
      for (let t = 0; t < 30; t++) {
        const x = cx + gauss(rng) * TREE_CLUSTER_SIGMA, y = cy + gauss(rng) * TREE_CLUSTER_SIGMA;
        const r = rr(rng, TREE_R), veg = rr(rng, TREE_VEG);
        const d = distanceToCreek(x, y);
        if (d < TREE_D[0] || d > TREE_D[1]) continue;
        if (!footprintOk(x, y, r) || poolDist(x, y) < POOL_KEEPOUT) continue;
        if (isWater(x, y)) continue;
        if (trees.some((q) => Math.hypot(q.x - x, q.y - y) < TREE_MIN_SEP)) continue;
        const f = { kind: 'cottonwood', x, y, r, profile: Profile.DOME, dh: 0, cover: Cover.RIPARIAN_TREE, veg, soft: 1.5, z: 2 };
        trees.push(f);
        out.push(f);
        break;
      }
    }
  }

  // Plum / chokecherry thickets on floodplain margins.
  const shrubs = [];
  i = ri(rng, [0, 4]);
  while (i < creekPath.length) {
    const v = creekPath[i];
    i += ri(rng, SHRUB_CLUSTER_STEP);
    if (Math.abs(v.x) < 180 && Math.abs(v.y) < 180) continue;
    const ang = rng() * Math.PI * 2, off = rr(rng, [15, 35]);
    const cx = v.x + Math.cos(ang) * off, cy = v.y + Math.sin(ang) * off;
    const n = ri(rng, SHRUB_CLUSTER_SIZE);
    for (let k = 0; k < n; k++) {
      for (let t = 0; t < 30; t++) {
        const x = cx + gauss(rng) * SHRUB_CLUSTER_SIGMA, y = cy + gauss(rng) * SHRUB_CLUSTER_SIGMA;
        const r = rr(rng, SHRUB_R), veg = rr(rng, SHRUB_VEG);
        const profile = rng() < 0.5 ? Profile.DOME : Profile.DISC;
        const d = distanceToCreek(x, y);
        if (d < SHRUB_D[0] || d > SHRUB_D[1]) continue;
        if (!footprintOk(x, y, r) || poolDist(x, y) < POOL_KEEPOUT) continue;
        if (isWater(x, y)) continue;
        const f = { kind: 'thicket', x, y, r, profile, dh: 0, cover: Cover.SHRUB, veg, soft: 1, z: 1 };
        shrubs.push(f);
        out.push(f);
        break;
      }
    }
  }

  // Bison wallows: shallow bowls on flat upland, well clear of the creek floodplain (reuses ring 0's DOME bowl pattern).
  const wallowRng = mulberry32(DEFAULT_SEED + SEED_OFFSET + 100);
  const wallows = [];
  for (let t = 0; t < 20000 && wallows.length < WALLOW_N; t++) {
    const x = -395 + wallowRng() * 790, y = -395 + wallowRng() * 790;
    const r = rr(wallowRng, WALLOW_R), dh = rr(wallowRng, WALLOW_DH);
    if (!footprintOk(x, y, r + 0.5) || distanceToCreek(x, y) < 40 + WALLOW_CREEK_CLEAR + r) continue;
    if (poolDist(x, y) < WALLOW_POOL_CLEAR || wallows.some((q) => Math.hypot(q.x - x, q.y - y) < WALLOW_SEP)) continue;
    const zc = sampleBase(x, y).dtm;
    let flat = true;
    for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const b = sampleBase(x + ux * r, y + uy * r);
      if (b.cover === Cover.WATER || Math.abs(b.dtm - zc) / r > WALLOW_SLOPE_MAX) flat = false;
    }
    if (!flat || isWater(x, y)) continue;
    const f = { kind: 'wallow', x, y, r, profile: Profile.DOME, dh, cover: Cover.WALLOW, veg: 0, z: 3 };
    wallows.push(f);
    out.push(f);
  }

  // Harvester ant nests: patches on flat-ish upland, clear of the creek floodplain, trees, thickets, wallows, pool, draws and trails.
  const antRng = mulberry32(DEFAULT_SEED + SEED_OFFSET + 200);
  const nests = [];
  const clearGround = (x, y, r) => {
    for (const [ux, uy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const qx = x + ux * r, qy = y + uy * r;
      if (drawAt(qx, qy).depth > 0 || trailAt(qx, qy) > 0 || isWater(qx, qy)) return false;
    }
    return true;
  };
  for (let pt = 0, made = 0; made < ANT_PATCHES && pt < 4000; pt++) {
    const px = -380 + antRng() * 760, py = -380 + antRng() * 760;
    if (!footprintOk(px, py, 3) || distanceToCreek(px, py) < ANT_CREEK_CLEAR + ANT_PATCH_R || poolDist(px, py) < WALLOW_POOL_CLEAR + ANT_PATCH_R) continue;
    if (nests.some((n) => Math.hypot(n.x - px, n.y - py) < 2 * ANT_PATCH_R)) continue;
    let got = 0;
    for (let t = 0; t < 600 && got < ANT_PER_PATCH; t++) {
      const a = antRng() * Math.PI * 2, d = ANT_PATCH_R * Math.sqrt(antRng());
      const x = px + Math.cos(a) * d, y = py + Math.sin(a) * d;
      const dr = rr(antRng, ANT_DISC_R), cr = rr(antRng, ANT_CONE_R), dh = rr(antRng, ANT_CONE_DH);
      if (!footprintOk(x, y, dr) || distanceToCreek(x, y) < ANT_CREEK_CLEAR || !clearGround(x, y, dr)) continue;
      if (nests.some((n) => Math.hypot(n.x - x, n.y - y) < ANT_SEP)) continue;
      if ([...trees, ...shrubs, ...wallows].some((q) => Math.hypot(q.x - x, q.y - y) < q.r + dr + 1)) continue;
      nests.push({ x, y });
      out.push({ kind: 'ant_disc', x, y, r: dr, profile: Profile.DISC, dh: 0, veg: ANT_DISC_VEG, soft: 0.3, z: 1 });
      out.push({ kind: 'ant_mound', x, y, r: cr, profile: Profile.CONE, dh, veg: 0, z: 2 });
      got++;
    }
    if (got) made++;
  }

  // Creek pool: trampled bare margin (z 4) under the water disc (z 5).
  out.push({ kind: 'pool_margin', x: POOL.x, y: POOL.y, r: POOL_MARGIN_R, profile: Profile.DISC, dh: 0, cover: Cover.SHORTGRASS, veg: POOL_MARGIN_VEG, soft: 3, z: 4 });
  out.push({ kind: 'pool', x: POOL.x, y: POOL.y, r: POOL_WATER_R, profile: Profile.DISC, dh: POOL_DH, cover: Cover.WATER, veg: 0, z: 5 });

  return { all: out, trees, shrubs };
}

/** @returns {import('../contracts.js').Feature[]} */
export function features() {
  if (!cache) cache = build();
  return cache.all.map((f) => ({ ...f }));
}

// ---------- Spawn ----------
/** @returns {import('../contracts.js').Animal[]} */
export function spawn(rng) {
  if (!cache) cache = build();
  const animals = [];
  const ok = (x, y) => {
    const k = ringAt(x, y);
    return (k === 2 || k === 3) && x > -399 && x < 399 && y > -399 && y < 399 && !isWater(x, y);
  };
  const add = (sp, x, y, state, alt) => {
    const a = { id: `r23-${sp}-${animals.length}`, speciesId: sp, x, y, state };
    if (alt !== undefined) a.alt = alt;
    animals.push(a);
  };

  // Red-tailed hawk perched in a cottonwood.
  if (cache.trees.length) {
    const t = cache.trees[Math.floor(rng() * cache.trees.length)];
    add('red-tailed-hawk', t.x, t.y, 'perch', t.veg);
  }
  // Loggerhead shrikes on thickets.
  if (cache.shrubs.length) {
    const n = 1 + Math.floor(rng() * 2);
    for (let k = 0; k < n; k++) {
      const s = cache.shrubs[Math.floor(rng() * cache.shrubs.length)];
      add('loggerhead-shrike', s.x, s.y, 'perch', s.veg);
    }
  }
  // Bison herd, 8-15, clumped within 25-60 m of the pool.
  {
    const n = 8 + Math.floor(rng() * 8);
    let cx = POOL.x, cy = POOL.y;
    for (let t = 0; t < 500; t++) {
      const a = rng() * Math.PI * 2, d = 30 + rng() * 20;
      const x = POOL.x + Math.cos(a) * d, y = POOL.y + Math.sin(a) * d;
      if (ok(x, y) && footprintOk(x, y, 6)) { cx = x; cy = y; break; }
    }
    let placed = 0;
    for (let t = 0; t < 5000 && placed < n; t++) {
      const x = cx + gauss(rng) * 8, y = cy + gauss(rng) * 8;
      const d = poolDist(x, y);
      if (d < 25 || d > 60 || !ok(x, y)) continue;
      add('american-bison', x, y, 'forage');
      placed++;
    }
  }
  // Pronghorn, 4-8, on upland 60-150 m from the creek.
  {
    const n = 4 + Math.floor(rng() * 5);
    let cx = 0, cy = 0;
    for (let t = 0; t < 5000; t++) {
      cx = -395 + rng() * 790; cy = -395 + rng() * 790;
      const d = distanceToCreek(cx, cy);
      if (d > 80 && d < 130 && ok(cx, cy) && footprintOk(cx, cy, 15)) break;
    }
    let placed = 0;
    for (let t = 0; t < 5000 && placed < n; t++) {
      const x = cx + gauss(rng) * 10, y = cy + gauss(rng) * 10;
      const d = distanceToCreek(x, y);
      if (d < 60 || d > 150 || !ok(x, y)) continue;
      add('pronghorn', x, y, 'forage');
      placed++;
    }
  }
  // Western meadowlarks, 3-6, on grassland.
  {
    const n = 3 + Math.floor(rng() * 4);
    let placed = 0;
    for (let t = 0; t < 20000 && placed < n; t++) {
      const x = -395 + rng() * 790, y = -395 + rng() * 790;
      if (!ok(x, y) || distanceToCreek(x, y) < 50) continue;
      const c = sampleBase(x, y).cover;
      if (c === Cover.SHRUB || c === Cover.RIPARIAN_TREE) continue;
      add('western-meadowlark', x, y, 'forage');
      placed++;
    }
  }
  return animals;
}
