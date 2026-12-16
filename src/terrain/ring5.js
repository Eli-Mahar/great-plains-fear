// Ring 5-9 (2 km frame): the outer range, max(|x|,|y|) in [500, 1000) m, 10 m LOD. Open native prairie around the original 1 km frame:
// rolling mixed-grass and shortgrass upland (from base.js), tallgrass swales in low ground, two small satellite prairie dog colonies,
// scattered bison wallows, a few sandstone outcrops and breaks, cottonwood and shrub patches along the two outer creek reaches, two natural
// pools on the creek. NO human or machine structures, no livestock, no roads, dams, fences or stock tanks (user decision).
// Sources: RESEARCH.md §5 (colonies clip vegetation and build mounds), §10 (mound architecture, wallow sizes, cottonwood crowns, burrow density).
// Every number is cited to a RESEARCH.md section or marked illustrative. Nothing here is surveyed.
import { Cover, Profile, DEFAULT_SEED, mulberry32, FRAME_MIN, FRAME_MAX } from '../contracts.js';
import { sampleBase, creekPathFull, creekPath, distanceToCreek, drawAt, trailAt, OUTER_POOLS } from './base.js';

// ---------- Geometry of the outer range ----------
const INNER_EDGE = 500; // m: half-width of the original 1 km frame (rings 0-4); the outer range starts here
const GAP = 5; // m: footprints keep this clear of the inner frame (and of the frame edge), illustrative
const SEED = DEFAULT_SEED + 5005; // illustrative: feature RNG seed stream for ring 5
const cheb = (x, y) => Math.max(Math.abs(x), Math.abs(y));
/** Whole square footprint (x±r, y±r) lies in rings 5-9: clear of the inner frame and inside the 2 km frame. */
function footprintOk(x, y, r) {
  const x0 = x - r, x1 = x + r, y0 = y - r, y1 = y + r;
  if (x0 < FRAME_MIN + GAP || y0 < FRAME_MIN + GAP || x1 > FRAME_MAX - GAP || y1 > FRAME_MAX - GAP) return false;
  return x1 <= -INNER_EDGE - GAP || x0 >= INNER_EDGE + GAP || y1 <= -INNER_EDGE - GAP || y0 >= INNER_EDGE + GAP;
}

// ---------- Satellite prairie dog colonies ----------
const N_COLONIES = 2; // illustrative: "a couple" of small satellites; the central colony is the only large one
const COLONY_R = [38, 55]; // m, illustrative: clipped-zone radius, smaller than the central colony's 95 m (ring0 CLIP.r)
const COLONY_CLIP_VEG = 0.05; // m, illustrative (PLAN §4 range 0.03-0.08), as ring 0
const COLONY_CLIP_SOFT = 12; // m, illustrative edge fade of the clip
const COLONY_MIN_SEP = 600; // m, illustrative: colonies are well apart from each other and from the central colony (they start >= 650 m away)
const COLONY_CREEK_CLEAR = 150; // m, illustrative: outside the floodplain (max 40 m) and pool reach
const COLONY_SLOPE_MAX = 0.04; // illustrative: max base rise/run across a colony site (colonies favour gentle ground)
const COLONY_EDGE_CLEAR = 120; // m, illustrative: a colony placed nearer the frame edge than this is slid inward after the build, so it is not cut off against the edge
const COLONY_SLIDE_STEP = 10; // m, illustrative: slide search step
const DENSITY_PER_HA = 70; // mounds/ha; RESEARCH §10 (Conata 119/ha, general range 50-123 entrances/ha), same illustrative value as ring 0
const MIN_SPACING = 1.5; // m between mound centers, illustrative (as ring 0)
const MOUND_MARGIN = 2; // m, illustrative: mounds sit this far inside the clip edge
const N_PARENTS = 4; // illustrative: mound clump centers per colony
const CLUMP_SIGMA = 6; // m, illustrative
const BACKGROUND_FRAC = 0.15; // illustrative: share of mounds placed uniformly
const DOME_FRAC = 0.55; // illustrative: share of dome (vs crater) mounds, as ring 0
// RESEARCH §10 (Cincotta 1989): dome = primary entrance, wide and low; crater = secondary entrance, narrow and taller. Sizes as ring 0.
const CRATER = { rMin: 0.5, rMax: 0.9, dhMin: 0.3, dhMax: 0.6 };
const DOME = { rMin: 0.9, rMax: 1.25, dhMin: 0.15, dhMax: 0.35 };

// ---------- Bison wallows ----------
const WALLOW_N = 14; // illustrative: the inner 1 km has 6 (ring 0, ring 1, rings 2-3); about 2 per km^2 over the 3 km^2 outer range, rounded up
const WALLOW_R = [2, 5]; // m; RESEARCH §10: Horne et al. 2024 wallow areas 13.4-83.4 m2, r ~2.1-5.2 m
const WALLOW_DH = [-0.4, -0.2]; // m, illustrative: depth is not sourced
const WALLOW_SLOPE_MAX = 0.03; // illustrative: max base rise/run across the footprint (flat ground)
const WALLOW_CREEK_CLEAR = 50; // m, illustrative: beyond the widest floodplain (40 m)
const WALLOW_SEP = 40; // m, illustrative: min distance between wallow centers
const WALLOW_POOL_CLEAR = 40; // m, illustrative: keeps the pool margins open

// ---------- Outcrops and breaks ----------
const N_BREAKS = 2; // illustrative: "a few" natural breaks (outcrop clusters on the steeper ground)
const N_SCATTER = 3; // illustrative: isolated outcrop clusters
const N_LEDGES = 2; // illustrative: chains of 3-6 outcrops
const OUTCROP_R = [3, 10]; // m, illustrative, as ring 4
const OUTCROP_DH = [1, 3]; // m, illustrative, as ring 4
const OUTCROP_CREEK_CLEAR = 30; // m, illustrative, as ring 4
const CLUSTER_SPREAD = 22; // m, illustrative, as ring 4
const N_SNAGS = 4; // illustrative: dead cottonwoods, natural raptor perches, along the creek reaches
const SNAG_D = [15, 50]; // m from the creek, illustrative (as ring 4)

// ---------- Tallgrass swales ----------
const N_SWALES = 12; // illustrative: tallgrass patches in closed low ground
const SWALE_R = [12, 30]; // m, illustrative
const SWALE_DEPTH = 0.3; // m, illustrative: a swale point must sit this far below the mean of a 40 m ring around it
const SWALE_RING = 40; // m, illustrative
const SWALE_VEG = [0.8, 1.5]; // m; PLAN §4 range for tallgrass (illustrative)

// ---------- Riparian patches along the outer reaches ----------
const TREE_R = [5, 12]; // m; RESEARCH §10: open-grown plains cottonwood crowns 18-30 m across, 10-24 m across for a mixed-age stand (range illustrative)
const TREE_VEG = [12, 25]; // m, illustrative (PLAN §4 range): cottonwood height
const TREE_D = [8, 40]; // m, illustrative (PLAN §4 range): crown distance from the creek
const TREE_CLUSTER_STEP = [6, 14]; // illustrative: creek vertices (6 m each) between cluster centers; sparser than the inner gallery
const TREE_CLUSTER_SIZE = [3, 6]; // illustrative: crowns per cluster
const TREE_CLUSTER_SIGMA = 9; // m, illustrative
const TREE_MIN_SEP = 3; // m, illustrative
const SHRUB_R = [2, 5]; // m, illustrative (PLAN §4 range)
const SHRUB_VEG = [1, 2.5]; // m, illustrative (PLAN §4 range)
const SHRUB_D = [12, 45]; // m from the creek, illustrative
const SHRUB_CLUSTER_STEP = [4, 9]; // illustrative
const SHRUB_CLUSTER_SIZE = [2, 4]; // illustrative
const SHRUB_CLUSTER_SIGMA = 6; // m, illustrative

// ---------- Natural pools ----------
export const POOL_WATER_R = 6; // m, illustrative (PLAN §4 range), as the inner pool
const POOL_DH = -0.8; // m, illustrative (PLAN §4 range)
const POOL_MARGIN_R = 15; // m, illustrative (PLAN §4 range): trampled bare margin
const POOL_MARGIN_VEG = 0.02; // m, illustrative (PLAN §4 range)
const POOL_KEEPOUT = 22; // m, illustrative: no crowns or thickets this close, keeps the drinking site open
/** The two natural outer pools (on the creek's outer reaches), with their water radius. Same shape as ring23's POOL. */
export const POOLS = OUTER_POOLS.map((p) => ({ x: p.x, y: p.y, r: POOL_WATER_R }));

// ---------- Helpers ----------
const rr = (rng, [a, b]) => a + (b - a) * rng();
const ri = (rng, [a, b]) => a + Math.floor(rng() * (b - a + 1));
const gauss = (rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
const poolDist = (x, y) => Math.min(...POOLS.map((p) => Math.hypot(x - p.x, y - p.y)));
const isWater = (x, y) => poolDist(x, y) < POOL_WATER_R || sampleBase(x, y).cover === Cover.WATER;
/** Outer-range creek vertices, one array per reach (creekPathFull minus the inner creek). */
const reaches = (() => {
  const k = creekPathFull.indexOf(creekPath[0]);
  return [creekPathFull.slice(0, k), creekPathFull.slice(k + creekPath.length)];
})();
/** Max |rise/run| of the base surface over the footprint, sampled on a cross at radius r. */
function slopeAround(x, y, r) {
  const zc = sampleBase(x, y).dtm;
  let s = 0;
  for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const b = sampleBase(x + ux * r, y + uy * r);
    if (b.cover === Cover.WATER) return Infinity;
    s = Math.max(s, Math.abs(b.dtm - zc) / r);
  }
  return s;
}
/** Nothing in the footprint is a draw, trail or water. */
function clearGround(x, y, r) {
  for (const [ux, uy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const qx = x + ux * r, qy = y + uy * r;
    if (drawAt(qx, qy).depth > 0 || trailAt(qx, qy) > 0 || isWater(qx, qy)) return false;
  }
  return true;
}

// ---------- Features ----------
let cache = null;

function build() {
  const rng = mulberry32(SEED);
  const out = [];

  // Satellite colonies: flat ground, well clear of the creek, of each other and of the inner frame.
  const colonies = [];
  for (let t = 0; t < 20000 && colonies.length < N_COLONIES; t++) {
    const x = FRAME_MIN + 60 + rng() * (FRAME_MAX - FRAME_MIN - 120), y = FRAME_MIN + 60 + rng() * (FRAME_MAX - FRAME_MIN - 120);
    const r = rr(rng, COLONY_R);
    if (cheb(x, y) < 650 || !footprintOk(x, y, r + COLONY_CLIP_SOFT)) continue; // >= 650 m from the central colony (Chebyshev, so well outside the inner 1 km)
    if (Math.hypot(x, y) < COLONY_MIN_SEP || colonies.some((c) => Math.hypot(c.x - x, c.y - y) < COLONY_MIN_SEP)) continue;
    if (distanceToCreek(x, y) < COLONY_CREEK_CLEAR + r || slopeAround(x, y, r) > COLONY_SLOPE_MAX || !clearGround(x, y, r)) continue;
    colonies.push({ x, y, r });
  }
  for (const c of colonies) {
    out.push({ kind: 'colony_clip', x: c.x, y: c.y, r: c.r, profile: Profile.DISC, dh: 0, cover: Cover.COLONY_CLIPPED, veg: COLONY_CLIP_VEG, soft: COLONY_CLIP_SOFT, z: 0 });
    const target = Math.round((DENSITY_PER_HA * Math.PI * c.r * c.r) / 1e4);
    const limit = c.r - MOUND_MARGIN;
    const disc = (rad) => { const a = rng() * 2 * Math.PI, d = Math.sqrt(rng()) * rad; return [c.x + d * Math.cos(a), c.y + d * Math.sin(a)]; };
    const parents = Array.from({ length: N_PARENTS }, () => disc(limit - 8));
    const mounds = [];
    for (let guard = 0; mounds.length < target && guard < target * 400; guard++) {
      let x, y;
      if (rng() < BACKGROUND_FRAC) [x, y] = disc(limit);
      else { const p = parents[Math.floor(rng() * parents.length)]; x = p[0] + CLUMP_SIGMA * gauss(rng); y = p[1] + CLUMP_SIGMA * gauss(rng); }
      if (Math.hypot(x - c.x, y - c.y) > limit) continue;
      if (mounds.some((m) => Math.hypot(x - m.x, y - m.y) < MIN_SPACING)) continue;
      if (isWater(x, y)) continue;
      const dome = rng() < DOME_FRAC, t = dome ? DOME : CRATER;
      mounds.push({
        kind: dome ? 'burrow_mound_dome' : 'burrow_mound_crater', x, y, r: t.rMin + rng() * (t.rMax - t.rMin),
        profile: dome ? Profile.DOME : Profile.CRATER, dh: t.dhMin + rng() * (t.dhMax - t.dhMin), cover: Cover.MOUND, veg: 0, z: 2,
      });
    }
    out.push(...mounds);
    c.parts = [out[out.length - mounds.length - 1], ...mounds]; // the clip disc and its mounds move together if the colony is slid inward
  }

  // Bison wallows on flat, open upland.
  const wallows = [];
  for (let t = 0; t < 30000 && wallows.length < WALLOW_N; t++) {
    const x = FRAME_MIN + 20 + rng() * (FRAME_MAX - FRAME_MIN - 40), y = FRAME_MIN + 20 + rng() * (FRAME_MAX - FRAME_MIN - 40);
    const r = rr(rng, WALLOW_R), dh = rr(rng, WALLOW_DH);
    if (!footprintOk(x, y, r + 0.5) || distanceToCreek(x, y) < WALLOW_CREEK_CLEAR + r || poolDist(x, y) < WALLOW_POOL_CLEAR) continue;
    if (wallows.some((q) => Math.hypot(q.x - x, q.y - y) < WALLOW_SEP)) continue;
    if (colonies.some((c) => Math.hypot(c.x - x, c.y - y) < c.r + r + 5)) continue;
    if (slopeAround(x, y, r) > WALLOW_SLOPE_MAX || !clearGround(x, y, r)) continue;
    const f = { kind: 'wallow', x, y, r, profile: Profile.DOME, dh, cover: Cover.WALLOW, veg: 0, z: 3 };
    wallows.push(f);
    out.push(f);
  }

  // Outcrops: breaks (clusters on the steepest ground found), scattered clusters and ledges.
  const outcropOk = (x, y, r) => footprintOk(x, y, r) && distanceToCreek(x, y) >= OUTCROP_CREEK_CLEAR + r && !colonies.some((c) => Math.hypot(c.x - x, c.y - y) < c.r + r + 5) && !isWater(x, y);
  const outcrop = (x, y, r, dh) => {
    if (!outcropOk(x, y, r)) return false;
    out.push({ kind: 'outcrop', x, y, r, profile: rng() < 0.5 ? Profile.CONE : Profile.DOME, dh, cover: Cover.ROCK, veg: 0, z: 2 });
    return true;
  };
  const cluster = (cx, cy, nMin, nMax) => {
    const n = ri(rng, [nMin, nMax]);
    for (let i = 0, tries = 0; i < n && tries < 60; tries++) {
      const a = rng() * 2 * Math.PI, d = rng() * CLUSTER_SPREAD;
      if (outcrop(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rr(rng, OUTCROP_R), rr(rng, OUTCROP_DH))) i++;
    }
  };
  const steep = (x, y) => slopeAround(x, y, 20);
  for (let i = 0; i < N_BREAKS; i++) { // pick the steepest of 40 candidates, so breaks sit on real breaks in the modelled relief
    let best = null, bs = -1;
    for (let t = 0; t < 40; t++) {
      const x = FRAME_MIN + 60 + rng() * (FRAME_MAX - FRAME_MIN - 120), y = FRAME_MIN + 60 + rng() * (FRAME_MAX - FRAME_MIN - 120);
      if (!outcropOk(x, y, 12)) continue;
      const s = steep(x, y);
      if (Number.isFinite(s) && s > bs) { bs = s; best = [x, y]; }
    }
    if (best) for (let k = 0; k < 4; k++) cluster(best[0] + (rng() - 0.5) * 60, best[1] + (rng() - 0.5) * 60, 3, 6); // several adjoining clusters make one break
  }
  for (let i = 0, t = 0; i < N_SCATTER && t < 800; t++) {
    const x = FRAME_MIN + 40 + rng() * (FRAME_MAX - FRAME_MIN - 80), y = FRAME_MIN + 40 + rng() * (FRAME_MAX - FRAME_MIN - 80);
    if (outcropOk(x, y, 12)) { cluster(x, y, 3, 6); i++; }
  }
  for (let i = 0, t = 0; i < N_LEDGES && t < 800; t++) {
    const x = FRAME_MIN + 40 + rng() * (FRAME_MAX - FRAME_MIN - 80), y = FRAME_MIN + 40 + rng() * (FRAME_MAX - FRAME_MIN - 80);
    const n = ri(rng, [3, 6]), a = rng() * 2 * Math.PI, r0 = rr(rng, [3, 5]);
    const pts = [];
    let ok = true;
    for (let k = 0; k < n; k++) {
      const px = x + Math.cos(a) * k * r0 * 1.4, py = y + Math.sin(a) * k * r0 * 1.4;
      if (!outcropOk(px, py, r0)) { ok = false; break; }
      pts.push([px, py]);
    }
    if (!ok) continue;
    for (const [px, py] of pts) outcrop(px, py, r0 * (0.9 + 0.2 * rng()), rr(rng, [1.5, 3]));
    i++;
  }

  // Tallgrass swales: patches on closed low ground (a point well below the mean of a ring around it).
  for (let i = 0, t = 0; i < N_SWALES && t < 6000; t++) {
    const x = FRAME_MIN + 40 + rng() * (FRAME_MAX - FRAME_MIN - 80), y = FRAME_MIN + 40 + rng() * (FRAME_MAX - FRAME_MIN - 80);
    const r = rr(rng, SWALE_R);
    if (!footprintOk(x, y, r + 2) || distanceToCreek(x, y) < 60 + r || colonies.some((c) => Math.hypot(c.x - x, c.y - y) < c.r + r + 5)) continue;
    const z = sampleBase(x, y).dtm;
    let m = 0;
    for (let k = 0; k < 8; k++) m += sampleBase(x + Math.cos(k * Math.PI / 4) * SWALE_RING, y + Math.sin(k * Math.PI / 4) * SWALE_RING).dtm / 8;
    if (m - z < SWALE_DEPTH || !clearGround(x, y, r)) continue;
    out.push({ kind: 'swale_patch', x, y, r, profile: Profile.DISC, dh: 0, cover: Cover.TALLGRASS_SWALE, veg: rr(rng, SWALE_VEG), soft: r * 0.4, z: 1 });
    i++;
  }

  // Riparian cottonwood gallery, thickets and snags along the outer creek reaches.
  const trees = [], shrubs = [];
  for (const reach of reaches) {
    let i = ri(rng, [0, 6]);
    while (i < reach.length) {
      const v = reach[i];
      i += ri(rng, TREE_CLUSTER_STEP);
      const ang = rng() * 2 * Math.PI, off = rr(rng, [10, 25]);
      const cx = v.x + Math.cos(ang) * off, cy = v.y + Math.sin(ang) * off;
      const n = ri(rng, TREE_CLUSTER_SIZE);
      for (let k = 0; k < n; k++) {
        for (let t = 0; t < 30; t++) {
          const x = cx + gauss(rng) * TREE_CLUSTER_SIGMA, y = cy + gauss(rng) * TREE_CLUSTER_SIGMA;
          const r = rr(rng, TREE_R), veg = rr(rng, TREE_VEG);
          const d = distanceToCreek(x, y);
          if (d < TREE_D[0] || d > TREE_D[1] || !footprintOk(x, y, r) || poolDist(x, y) < POOL_KEEPOUT || isWater(x, y)) continue;
          if (trees.some((q) => Math.hypot(q.x - x, q.y - y) < TREE_MIN_SEP)) continue;
          const f = { kind: 'cottonwood', x, y, r, profile: Profile.DOME, dh: 0, cover: Cover.RIPARIAN_TREE, veg, soft: 1.5, z: 2 };
          trees.push(f); out.push(f);
          break;
        }
      }
    }
    i = ri(rng, [0, 4]);
    while (i < reach.length) {
      const v = reach[i];
      i += ri(rng, SHRUB_CLUSTER_STEP);
      const ang = rng() * 2 * Math.PI, off = rr(rng, [15, 35]);
      const cx = v.x + Math.cos(ang) * off, cy = v.y + Math.sin(ang) * off;
      const n = ri(rng, SHRUB_CLUSTER_SIZE);
      for (let k = 0; k < n; k++) {
        for (let t = 0; t < 30; t++) {
          const x = cx + gauss(rng) * SHRUB_CLUSTER_SIGMA, y = cy + gauss(rng) * SHRUB_CLUSTER_SIGMA;
          const r = rr(rng, SHRUB_R), veg = rr(rng, SHRUB_VEG);
          const profile = rng() < 0.5 ? Profile.DOME : Profile.DISC;
          const d = distanceToCreek(x, y);
          if (d < SHRUB_D[0] || d > SHRUB_D[1] || !footprintOk(x, y, r) || poolDist(x, y) < POOL_KEEPOUT || isWater(x, y)) continue;
          const f = { kind: 'thicket', x, y, r, profile, dh: 0, cover: Cover.SHRUB, veg, soft: 1, z: 1 };
          shrubs.push(f); out.push(f);
          break;
        }
      }
    }
  }
  const snags = [];
  for (let i = 0, t = 0; i < N_SNAGS && t < 2000; t++) {
    const reach = reaches[t % reaches.length];
    const v = reach[Math.floor(rng() * reach.length)];
    const a = rng() * 2 * Math.PI, off = rr(rng, SNAG_D);
    const x = v.x + Math.cos(a) * off, y = v.y + Math.sin(a) * off, r = rr(rng, [1, 1.5]);
    if (!footprintOk(x, y, r) || isWater(x, y) || poolDist(x, y) < POOL_KEEPOUT) continue;
    const f = { kind: 'snag', x, y, r, profile: Profile.CONE, dh: 0, cover: Cover.SNAG, veg: rr(rng, [6, 12]), z: 3 };
    snags.push(f); out.push(f);
    i++;
  }

  // Natural creek pools: trampled bare margin (z 4) under the water disc (z 5). The creek itself supplies the channel; nothing is dammed.
  for (const p of POOLS) {
    out.push({ kind: 'pool_margin', x: p.x, y: p.y, r: POOL_MARGIN_R, profile: Profile.DISC, dh: 0, cover: Cover.SHORTGRASS, veg: POOL_MARGIN_VEG, soft: 3, z: 4 });
    out.push({ kind: 'pool', x: p.x, y: p.y, r: p.r, profile: Profile.DISC, dh: POOL_DH, cover: Cover.WATER, veg: 0, z: 5 });
  }

  // A colony hard against the frame edge has no ground beyond it on that side. Slide it straight inward, the shortest way that clears the edge
  // and still meets the site rules, moving its clip disc and mounds as one piece. Everything else stays exactly where it was placed.
  for (const c of colonies) {
    const mine = new Set(c.parts);
    const gap = (x, y) => FRAME_MAX - cheb(x, y) - c.r;
    const fits = (x, y) => cheb(x, y) >= 650 && footprintOk(x, y, c.r + COLONY_CLIP_SOFT) && distanceToCreek(x, y) >= COLONY_CREEK_CLEAR + c.r
      && slopeAround(x, y, c.r) <= COLONY_SLOPE_MAX && clearGround(x, y, c.r)
      && colonies.every((q) => q === c || Math.hypot(q.x - x, q.y - y) >= COLONY_MIN_SEP)
      && out.every((f) => mine.has(f) || f.cover === Cover.TALLGRASS_SWALE || Math.hypot(f.x - x, f.y - y) >= c.r + f.r + 5);
    if (gap(c.x, c.y) >= COLONY_EDGE_CLEAR) { delete c.parts; continue; }
    let best = null;
    for (let dx = 0; dx <= 300 && !best; dx += COLONY_SLIDE_STEP) {
      for (let dy = 0; dy <= dx && !best; dy += COLONY_SLIDE_STEP) {
        for (const [ax, ay] of [[dx, dy], [dy, dx]]) {
          const x = c.x - Math.sign(c.x) * ax, y = c.y - Math.sign(c.y) * ay;
          if (gap(x, y) >= COLONY_EDGE_CLEAR && fits(x, y)) { best = [x - c.x, y - c.y]; break; }
        }
      }
    }
    if (best) for (const f of [c, ...c.parts]) { f.x += best[0]; f.y += best[1]; }
    delete c.parts;
  }

  return { all: out, colonies, trees, shrubs, snags, wallows };
}

/** @returns {import('../contracts.js').Feature[]} */
export function features() {
  if (!cache) cache = build();
  return cache.all.map((f) => ({ ...f }));
}

/** The satellite colonies, [{x, y, r}]. */
export function colonies() {
  if (!cache) cache = build();
  return cache.colonies.map((c) => ({ ...c }));
}

// ---------- Spawn ----------
// Population for the added 3 km^2: a second bison group at a pool, pronghorn, a coyote pair, swift fox, badger, ground squirrels, prairie dogs and owls at
// the satellite colonies, raptors, and grassland songbirds. Counts are illustrative (the central 1 km holds 109 animals; satellites are smaller
// than the central colony, and the big herds are not tripled).
/** @returns {import('../contracts.js').Animal[]} */
export function spawn(rng) {
  if (!cache) cache = build();
  const animals = [];
  const R = (a, b) => a + (b - a) * rng();
  const RI = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const ok = (x, y) => footprintOk(x, y, 1) && !isWater(x, y);
  const add = (sp, x, y, state, alt) => {
    const a = { id: `r5-${sp}-${animals.length}`, speciesId: sp, x, y, state };
    if (alt !== undefined) a.alt = alt;
    animals.push(a);
  };
  const near = (cx, cy, sigma, accept, tries = 400) => {
    for (let t = 0; t < tries; t++) {
      const x = cx + gauss(rng) * sigma, y = cy + gauss(rng) * sigma;
      if (ok(x, y) && accept(x, y)) return [x, y];
    }
    return null;
  };
  const anywhere = (accept, tries = 20000) => {
    for (let t = 0; t < tries; t++) {
      const x = FRAME_MIN + 20 + rng() * (FRAME_MAX - FRAME_MIN - 40), y = FRAME_MIN + 20 + rng() * (FRAME_MAX - FRAME_MIN - 40);
      if (ok(x, y) && accept(x, y)) return [x, y];
    }
    return null;
  };
  const openGround = (x, y) => { const c = sampleBase(x, y).cover; return c !== Cover.SHRUB && c !== Cover.RIPARIAN_TREE; };
  const mounds = cache.all.filter((f) => f.kind.startsWith('burrow_mound'));

  // Prairie dogs and burrowing owls at each satellite colony (mounds are their homes).
  cache.colonies.forEach((c) => {
    const own = mounds.filter((m) => Math.hypot(m.x - c.x, m.y - c.y) < c.r);
    if (!own.length) return;
    const coteries = RI(2, 3); // illustrative: fewer than the central colony's 5-7
    for (let k = 0; k < coteries; k++) {
      const home = own[Math.floor(rng() * own.length)];
      const n = RI(3, 6); // illustrative: 3-8 at the centre
      for (let i = 0; i < n; i++) {
        const p = near(home.x, home.y, 5, (x, y) => Math.hypot(x - c.x, y - c.y) < c.r);
        if (p) add('black-tailed-prairie-dog', p[0], p[1], rng() < 0.6 ? 'forage' : 'idle');
      }
    }
    const owl = own[Math.floor(rng() * own.length)];
    add('burrowing-owl', owl.x, owl.y, 'idle', 0);
    for (let i = 0, nl = RI(2, 3); i < nl; i++) { const p = near(c.x, c.y, c.r * 0.5, (x, y) => Math.hypot(x - c.x, y - c.y) < c.r); if (p) add('horned-lark', p[0], p[1], 'forage'); }
  });
  if (cache.colonies[0]) { const c = cache.colonies[0]; const p = near(c.x, c.y, c.r * 0.5, (x, y) => Math.hypot(x - c.x, y - c.y) < c.r); if (p) add('mountain-plover', p[0], p[1], 'forage'); }
  for (let i = 0; i < 3; i++) { // ground squirrels on short grass (illustrative count)
    const p = anywhere((x, y) => openGround(x, y) && distanceToCreek(x, y) > 60);
    if (p) add('thirteen-lined-ground-squirrel', p[0], p[1], 'forage');
  }

  // Second bison group (8-14) at the NW pool, a few bulls (3-5) at the SE pool.
  [[0, RI(8, 14)], [1, RI(3, 5)]].forEach(([pi, n]) => {
    const pool = POOLS[pi];
    let cx = pool.x, cy = pool.y;
    for (let t = 0; t < 500; t++) {
      const a = rng() * 2 * Math.PI, d = R(30, 50);
      const x = pool.x + Math.cos(a) * d, y = pool.y + Math.sin(a) * d;
      if (ok(x, y) && footprintOk(x, y, 6)) { cx = x; cy = y; break; }
    }
    for (let placed = 0, t = 0; t < 5000 && placed < n; t++) {
      const x = cx + gauss(rng) * 8, y = cy + gauss(rng) * 8, d = Math.hypot(x - pool.x, y - pool.y);
      if (d < 25 || d > 60 || !ok(x, y)) continue;
      add('american-bison', x, y, 'forage');
      placed++;
    }
  });

  // Pronghorn: two groups (3-5) on open upland 60-200 m from the creek, well away from each other.
  const groups = [];
  for (let g = 0; g < 2; g++) {
    const c = anywhere((x, y) => { const d = distanceToCreek(x, y); return d > 80 && d < 250 && footprintOk(x, y, 15) && groups.every((q) => Math.hypot(q[0] - x, q[1] - y) > 500); });
    if (!c) continue;
    groups.push(c);
    const n = RI(3, 5);
    for (let placed = 0, t = 0; t < 5000 && placed < n; t++) {
      const p = near(c[0], c[1], 10, (x, y) => distanceToCreek(x, y) > 50, 1);
      if (p) { add('pronghorn', p[0], p[1], 'forage'); placed++; }
    }
  }

  // Coyotes (a pair and a single), swift foxes, badgers: on open ground, swift fox and badger near the colonies where prey burrows.
  { const c = anywhere(openGround); if (c) { add('coyote', c[0], c[1], 'idle'); const p = near(c[0] + 6, c[1] + 4, 2, () => true); if (p) add('coyote', p[0], p[1], 'idle'); } }
  { const c = anywhere(openGround); if (c) add('coyote', c[0], c[1], 'idle'); }
  cache.colonies.forEach((c, i) => {
    const p = near(c.x, c.y, c.r, (x, y) => Math.hypot(x - c.x, y - c.y) > c.r && Math.hypot(x - c.x, y - c.y) < c.r + 60 && openGround(x, y));
    if (p) add('swift-fox', p[0], p[1], 'idle');
    if (i === 0) { const b = near(c.x, c.y, c.r * 0.8, (x, y) => Math.hypot(x - c.x, y - c.y) < c.r + 20 && openGround(x, y)); if (b) add('american-badger', b[0], b[1], 'forage'); }
  });
  { const b = anywhere((x, y) => openGround(x, y) && distanceToCreek(x, y) > 100); if (b) add('american-badger', b[0], b[1], 'forage'); }

  // Raptors: eagle overhead, harrier low over grass, hawk in a cottonwood, ferruginous hawk on a snag, falcon on an outcrop.
  { const c = anywhere(() => true); if (c) add('golden-eagle', c[0], c[1], 'idle', R(80, 150)); }
  { const c = anywhere(openGround); if (c) add('northern-harrier', c[0], c[1], 'forage', R(3, 8)); }
  if (cache.trees.length) { const t = cache.trees[Math.floor(rng() * cache.trees.length)]; add('red-tailed-hawk', t.x, t.y, 'perch', t.veg); }
  if (cache.snags.length) { const s = cache.snags[Math.floor(rng() * cache.snags.length)]; add('ferruginous-hawk', s.x, s.y, 'perch', s.veg); }
  const outs = cache.all.filter((f) => f.kind === 'outcrop');
  if (outs.length) { const o = outs[Math.floor(rng() * outs.length)]; add('prairie-falcon', o.x, o.y, 'perch', o.dh); }
  if (outs.length) { const o = outs[Math.floor(rng() * outs.length)]; const p = near(o.x, o.y, o.r + 4, (x, y) => Math.hypot(x - o.x, y - o.y) > o.r + 1); if (p) add('prairie-rattlesnake', p[0], p[1], 'idle'); }

  // Shrikes on thickets, grassland songbirds on open grass.
  for (let k = 0, n = cache.shrubs.length ? RI(2, 3) : 0; k < n; k++) { const s = cache.shrubs[Math.floor(rng() * cache.shrubs.length)]; add('loggerhead-shrike', s.x, s.y, 'perch', s.veg); }
  for (let i = 0, n = RI(5, 7); i < n; i++) { const p = anywhere((x, y) => openGround(x, y) && distanceToCreek(x, y) > 50); if (p) add(i % 2 ? 'western-meadowlark' : 'horned-lark', p[0], p[1], 'forage'); }
  for (let i = 0, n = RI(3, 5); i < n; i++) { const p = anywhere((x, y) => openGround(x, y) && distanceToCreek(x, y) > 50); if (p) add('grasshopper-sparrow', p[0], p[1], 'forage'); }
  return animals;
}
