// Upper Mississippi River biome: a synthetic floodplain reach (docs/RIVER-PLAN.md §4; RESEARCH §18.1; no real coordinates, every placement
// illustrative). Procedural, deterministic, pure (no DOM). Same shape as src/arctic/terrain.js and src/reef/terrain.js.
// sample(x, y) -> { dtm, veg, cover, habitat, depth, weed }, obeying the ids.js contract:
//   dtm      the BED elevation under water and the ground elevation on land (m); the water surface is LAYOUT.WATER_SURFACE_M;
//   depth    max(0, WATER_SURFACE_M - dtm), 0 on land; cover = Cover.WATER wherever depth > 0 (marsh and weedbed water included);
//   habitat  Habitat.* from ids.js (the wing-dam rock itself is WING_DAM; the eddy behind it is BORDER water);
//   veg      height above the ground of what stands there (m): floodplain forest ~20, willow ~2, marsh emergents ~1, sand ~0.1;
//   weed     submerged vegetation 0..1 in the backwater (the 'shrub' refuge of bluntnose, bluegill, perch, pike); 0 elsewhere.
// Land covers (existing Cover values only): forest RIPARIAN_TREE, willow SHRUB, floodplain meadow MIXEDGRASS, sand COLONY_CLIPPED (bare ground, as the
// Arctic gravel bars), marsh fringe TALLGRASS_SWALE, beaver lodge MOUND, bluff outcrops ROCK.
// Layout in frame metres (x east, y north, the river flows south), all from ids.js LAYOUT: the main channel (centre x = 60 sin(y/700), half-width
// 150 m on average, varying 120-180 m along the reach since 1.15.8 (ids.js mainHalf), deepest at its centre 6 m, border band 40 m wide at 1-3 m), a side channel on the west (half 25 m, 1-2 m), a long sand-and-forest island
// between them (sand margins 15 m), the east bank floodplain, the backwater lake (r 200 m at (560, 150), marsh fringe 25 m, depth 0.5-1.5 m) joined to
// the main channel by an inlet at y = 380, and three rock wing dams off the east bank (crest 0.3 m under the surface). Floodplain relief is 1-3 m above
// the water; bluffs rise beyond |x| = 900. Every field is analytic, so sample() works on the whole apron (the river simply continues).
// Refuges the sim sees (src/sim.js REFUGE_COVERS reads feature covers): weedbeds are SHRUB features, wing-dam rock and the lodge are MOUND, snags SNAG.
import { Cover, FRAME_MIN, FRAME_MAX, Profile, fbm2, mulberry32, DEFAULT_SEED } from '../contracts.js';
import { ID, Habitat, LAYOUT, Medium, MEDIUM_OF, canBeAt, mainCenterX, mainHalf, sideCenterX, SWIM_FRAC, FLY_ALT, PERCH_ALT } from './ids.js';

export const RIVER = Object.freeze({
  RELIEF_M: [1, 3], // illustrative: floodplain ground above the water surface
  BLUFF_START_M: 900, // |x| where the bluffs begin to rise
  BLUFF_RISE_M: 90, // illustrative: height gained by |x| = BLUFF_START_M + BLUFF_SPAN_M
  BLUFF_SPAN_M: 500,
  WILLOW_BAND_M: 20, // illustrative: willow belt landward of the sand margin
  MARSH_LAND_M: 15, // illustrative: wet meadow landward of the backwater edge
  FOREST_H_M: 20, // illustrative: floodplain forest height
  DAM_SLOPE: 0.67, // illustrative: rock side slope, m of height per m of run
  BORDER_BAND_M: 40, // main-channel border band (ids.js LAYOUT.MAIN.border)
  LODGE: Object.freeze({ x: 660, y: 120, r: 6, dh: 1 }), // illustrative: beaver lodge in the backwater
  FEATURES: Object.freeze({ snags: 26, logs: 14, weedMax: 90, perchTrees: 6 }), // illustrative counts
});

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const S = DEFAULT_SEED + 1800; // illustrative: seed offset for the river fields
const SURF = LAYOUT.WATER_SURFACE_M;
const { MAIN: M, SIDE: SC, BACKWATER: BW, WING_DAMS } = LAYOUT;
const [REL_LO, REL_HI] = RIVER.RELIEF_M;
const LODGE = RIVER.LODGE;
const DAM_HALF = WING_DAMS[0].half;

/** Wing dams as segments from the east bank into the channel, angled upstream (+y): {x0, y0, x1, y1, half}. */
const DAMS = Object.freeze(WING_DAMS.map((d) => {
  const x0 = mainCenterX(d.y) + mainHalf(d.y), y0 = d.y;
  return Object.freeze({ x0, y0, x1: x0 - Math.cos(d.angleRad) * d.len, y1: y0 + Math.sin(d.angleRad) * d.len, half: d.half });
}));

/** Distance (m) from (x, y) to segment (ax, ay)-(bx, by). */
function segDist(x, y, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy), 0, 1);
  return Math.hypot(x - (ax + vx * t), y - (ay + vy * t));
}

// Backwater inlet: a cut from the main channel's east bank along y = inlet.y to the lake's south end, then north to the lake edge.
const IN = BW.inlet;
const INLET_X0 = mainCenterX(IN.y) + mainHalf(IN.y) - 10;
const inletDist = (x, y) => Math.min(segDist(x, y, INLET_X0, IN.y, BW.x, IN.y), segDist(x, y, BW.x, IN.y, BW.x, BW.y + BW.r - 25));

/** Lake signed distance inward (m, positive in the lake): the shoreline is a little irregular. */
function lakeSd(x, y) {
  const dx = x - BW.x, dy = y - BW.y;
  const d2 = dx * dx + dy * dy;
  const lim = BW.r + 40;
  if (d2 > lim * lim) return BW.r - Math.sqrt(d2) - 8; // far from the shore: no noise needed (and always negative)
  const d = Math.sqrt(d2);
  return BW.r * (1 + 0.1 * (fbm2(x, y, { scale: 120, octaves: 2, seed: S + 1 }) - 0.5) * 2) - d;
}

/** Everything about the water at (x, y): signed distances (positive inside each body), depth (m) and the nearest-body distance. */
function water(x, y) {
  const hM = mainHalf(y), sM = hM - Math.abs(x - mainCenterX(y));
  const sS = SC.half - Math.abs(x - sideCenterX(y));
  const sL = lakeSd(x, y);
  const sI = IN.half - inletDist(x, y);
  // depth by body: all grow smoothly from the shoreline; the main channel is deepest at its centre line.
  let dM = 0;
  if (sM > 0) dM = sM < 5 ? sstep(0, 5, sM) : sM < RIVER.BORDER_BAND_M ? 1 + 2 * sstep(5, RIVER.BORDER_BAND_M, sM) : 3 + 3 * sstep(RIVER.BORDER_BAND_M, hM, sM);
  const dS = sS > 0 ? SC.depth[1] * sstep(0, SC.half, sS) : 0;
  const dL = sL > 0 ? (sL < BW.marsh ? 0.5 * sstep(0, BW.marsh, sL) : 0.5 + 1.0 * sstep(BW.marsh, 120, sL)) : 0;
  const dI = sI > 0 ? IN.depth * sstep(0, 5, sI) : 0;
  return { sM, sS, sL, sI, depth: Math.max(dM, dS, dL, dI) };
}

/** Rock wing dams: the crest height above the bed at (x, y), as a bed elevation raising rule. Returns {d, top} (distance to the nearest dam, rock top elevation). */
function damAt(x, y) {
  let d = Infinity;
  for (const w of DAMS) { const e = segDist(x, y, w.x0, w.y0, w.x1, w.y1); if (e < d) d = e; }
  if (d > DAM_HALF + 9) return null;
  return { d, top: SURF - 0.3 - RIVER.DAM_SLOPE * Math.max(0, d - DAM_HALF) };
}

/** Merged sample at (x, y); see the header for the fields. */
export function sample(x, y) {
  const w = water(x, y);
  let depth = w.depth;
  let dtm = SURF - depth;
  let dam = null;
  if (depth > 0) { // rock on the bed (only where there is water: the dams start at the shoreline)
    dam = damAt(x, y);
    if (dam && dam.top > dtm) { dtm = dam.top; depth = SURF - dtm; } else dam = null;
  }
  // The beaver lodge: a mound standing out of the backwater.
  const lx = x - LODGE.x, ly = y - LODGE.y, ld2 = lx * lx + ly * ly;
  let lodge = false;
  if (ld2 < LODGE.r * LODGE.r && depth > 0) {
    const u2 = ld2 / (LODGE.r * LODGE.r);
    dtm += (SURF + LODGE.dh - dtm) * (1 - u2);
    depth = Math.max(0, SURF - dtm);
    lodge = depth === 0 || u2 < 0.6;
  }
  if (depth > 0) {
    let habitat;
    if (dam && dam.d <= DAM_HALF + 0.5 && SURF - dtm < 1.2) habitat = Habitat.WING_DAM;
    else if (w.sM > 0) habitat = w.sM > RIVER.BORDER_BAND_M ? Habitat.MAIN : Habitat.BORDER;
    else if (w.sL > 0 || w.sI > 0) habitat = w.sL > 0 && w.sL < BW.marsh && w.sI <= 0 ? Habitat.MARSH : Habitat.BACKWATER; // the inlet cut is open backwater, not marsh
    else habitat = Habitat.SIDE;
    let veg = 0, weed = 0;
    if (habitat === Habitat.MARSH) veg = 1.0; // emergent sedge and cattail stand out of the shallows
    if (habitat === Habitat.BACKWATER && w.sL > 0 && depth < 1.2) {
      const n = fbm2(x, y, { scale: 30, octaves: 2, seed: S + 2 });
      weed = sstep(0.46, 0.66, n) * (1 - sstep(0.85, 1.2, depth));
    } else if (habitat === Habitat.MARSH) weed = 0.25;
    return { dtm, veg, cover: Cover.WATER, habitat, depth, weed };
  }
  // ---- land ----
  const dw = -Math.max(w.sM, w.sS, w.sL, w.sI); // distance to the nearest water (m, >= 0)
  const lakeSide = Math.max(w.sL, w.sI) > Math.max(w.sM, w.sS);
  const rel = REL_LO + (REL_HI - REL_LO) * fbm2(x, y, { scale: 150, octaves: 2, seed: S + 3 });
  const ax = Math.abs(x);
  const bluff = ax > RIVER.BLUFF_START_M ? RIVER.BLUFF_RISE_M * sstep(RIVER.BLUFF_START_M, RIVER.BLUFF_START_M + RIVER.BLUFF_SPAN_M, ax) * (0.7 + 0.6 * fbm2(x, y, { scale: 200, octaves: 2, seed: S + 4 })) : 0;
  dtm = SURF + 0.05 + rel * sstep(0, 12, dw) + bluff;
  if (lodge) return { dtm: Math.max(dtm, SURF + 0.05 + LODGE.dh * (1 - ld2 / (LODGE.r * LODGE.r))), veg: 0.3, cover: Cover.MOUND, habitat: Habitat.MARSH, depth: 0, weed: 0 };
  let habitat, cover, veg;
  if (lakeSide && dw < RIVER.MARSH_LAND_M) { habitat = Habitat.MARSH; cover = Cover.TALLGRASS_SWALE; veg = 1.0; }
  else {
    const sandW = LAYOUT.ISLAND_SAND_M * (1 + 0.25 * (fbm2(x, y, { scale: 40, octaves: 2, seed: S + 5 }) - 0.5) * 2);
    const edge = lakeSide ? RIVER.MARSH_LAND_M : 0; // lake shores have wet meadow, then willow, no sand
    if (!lakeSide && dw < sandW) { habitat = Habitat.SAND; cover = Cover.COLONY_CLIPPED; veg = 0.1; }
    else if (dw < Math.max(sandW, edge) + RIVER.WILLOW_BAND_M) { habitat = Habitat.FOREST; cover = Cover.SHRUB; veg = 2.0; } // willow
    else {
      habitat = Habitat.FOREST;
      const gap = fbm2(x, y, { scale: 90, octaves: 2, seed: S + 6 });
      if (gap > 0.7) { cover = Cover.MIXEDGRASS; veg = 0.5; } // a floodplain meadow opening
      else if (bluff > 8 && gap < 0.3) { cover = Cover.ROCK; veg = 0.2; } // bluff outcrop
      else { cover = Cover.RIPARIAN_TREE; veg = RIVER.FOREST_H_M * (0.8 + 0.4 * fbm2(x, y, { scale: 25, octaves: 2, seed: S + 7 })); }
    }
  }
  return { dtm, veg, cover, habitat, depth: 0, weed: 0 };
}

/** Depth of water (m) at (x, y). */
export const depthAt = (x, y) => sample(x, y).depth;

// ---------- Features (2-D map, refuges) ----------

/** The beaver lodge {x, y, r}. */
export const lodge = () => ({ x: LODGE.x, y: LODGE.y, r: LODGE.r });
/** Wing dams as segments {x0, y0, x1, y1, half}. */
export const wingDams = () => DAMS.map((d) => ({ ...d }));

let W = null;
function world() {
  if (W) return W;
  const rng = mulberry32(S + 10);
  const feats = [];
  const snags = [], trees = [];
  const lim = FRAME_MAX - 30;
  // Wing-dam rock: a string of rock mounds along each dike (the 'burrow' refuge: crevices between the rocks)
  for (const d of DAMS) {
    const len = Math.hypot(d.x1 - d.x0, d.y1 - d.y0), n = Math.floor(len / 6);
    for (let i = 1; i <= n; i++) {
      const t = i / (n + 1);
      feats.push({ kind: 'dam_rock', x: d.x0 + (d.x1 - d.x0) * t, y: d.y0 + (d.y1 - d.y0) * t, r: 3.5, profile: Profile.DISC, dh: 0, cover: Cover.MOUND, veg: 0, soft: 1, z: 1, refuge: true });
    }
  }
  feats.push({ kind: 'beaver_lodge', x: LODGE.x, y: LODGE.y, r: LODGE.r, profile: Profile.DOME, dh: LODGE.dh, cover: Cover.MOUND, veg: 0.3, soft: 1, z: 3, refuge: true });
  // Weedbeds in the backwater (the 'shrub' refuge): patches where the weed field is dense
  let weeds = 0;
  for (let gy = BW.y - BW.r; gy <= BW.y + BW.r && weeds < RIVER.FEATURES.weedMax; gy += 18) {
    for (let gx = BW.x - BW.r; gx <= BW.x + BW.r && weeds < RIVER.FEATURES.weedMax; gx += 18) {
      const s = sample(gx, gy);
      if (s.habitat === Habitat.BACKWATER && s.weed > 0.6) { feats.push({ kind: 'weedbed', x: gx, y: gy, r: 7, profile: Profile.DISC, dh: 0, cover: Cover.SHRUB, veg: 0, soft: 3, z: 2, refuge: true }); weeds++; }
    }
  }
  // Snags along the channel borders and the side channel, in shallow water (basking turtles; the 'tree' refuge)
  for (let k = 0, made = 0; made < RIVER.FEATURES.snags && k < 4000; k++) {
    const y = (rng() * 2 - 1) * (LAYOUT.REACH_HALF_M - 20);
    const which = rng();
    const cx = which < 0.4 ? mainCenterX(y) + mainHalf(y) : which < 0.8 ? mainCenterX(y) - mainHalf(y) : sideCenterX(y) + (rng() < 0.5 ? SC.half : -SC.half);
    const inward = which < 0.4 ? -1 : which < 0.8 ? 1 : (cx > sideCenterX(y) ? -1 : 1);
    const x = cx + inward * (3 + rng() * 6);
    const s = sample(x, y);
    if (s.depth < 0.4 || s.depth > 1.8 || s.habitat === Habitat.WING_DAM) continue;
    const f = { kind: 'snag', x, y, r: 1.6, profile: Profile.DISC, dh: 0, cover: Cover.SNAG, veg: 0, soft: 0.5, z: 2, refuge: true };
    feats.push(f); snags.push(f); made++;
  }
  // Logs on the sand (land): driftwood
  for (let k = 0, made = 0; made < RIVER.FEATURES.logs && k < 4000; k++) {
    const x = (rng() * 2 - 1) * lim, y = (rng() * 2 - 1) * (LAYOUT.REACH_HALF_M - 20);
    if (sample(x, y).habitat !== Habitat.SAND) continue;
    feats.push({ kind: 'log', x, y, r: 2.5, profile: Profile.DISC, dh: 0, cover: Cover.SNAG, veg: 0, soft: 0.5, z: 2, refuge: true });
    made++;
  }
  // Perch trees: tall trees in the forest near the channel (eagle and osprey perches)
  for (let k = 0, made = 0; made < RIVER.FEATURES.perchTrees && k < 8000; k++) {
    const y = (rng() * 2 - 1) * (LAYOUT.REACH_HALF_M - 60);
    const side = made % 3 === 0 ? -1 : 1; // two on the east bank, one on the island, alternating
    const x = mainCenterX(y) + side * (mainHalf(y) + 25 + rng() * 30);
    const s = sample(x, y);
    if (s.cover !== Cover.RIPARIAN_TREE || Math.hypot(x - LODGE.x, y - LODGE.y) < 60) continue;
    const f = { kind: 'perch_tree', x, y, r: 4, profile: Profile.DOME, dh: 0, cover: Cover.RIPARIAN_TREE, veg: 28, soft: 1, z: 3, refuge: true };
    if (trees.some((t) => Math.hypot(t.x - x, t.y - y) < 120)) continue;
    feats.push(f); trees.push(f); made++;
  }
  W = { features: feats, snags, trees };
  return W;
}

export const allFeatures = () => world().features.slice();
/** Snags in the water (basking turtles), as {x, y, r}. */
export const snags = () => world().snags.map(({ x, y, r }) => ({ x, y, r }));
/** Eagle and osprey perch trees, as {x, y, r}. */
export const perchTrees = () => world().trees.map(({ x, y, r }) => ({ x, y, r }));

/**
 * Pools: the river has no drinking pool (every animal is next to the water), but sim.js and ui.js take POOLS[0] as the main pool and the sim
 * builds access points and flow fields around it, so an empty list crashes them. This returns ONE dummy pool, 1 m across, in the far north-west
 * corner on dry floodplain (no animal visits it: THIRSTY is empty), as the plains pool role needs a real object. The wiring may instead
 * special-case the biome; documented in the builder report.
 */
const POOLS = Object.freeze([{ x: FRAME_MIN + 15, y: FRAME_MAX - 15, r: 1 }]);
export const pools = () => POOLS.map((p) => ({ ...p }));

/** Start and end points for scripted events (sim.js scenarios). Illustrative. */
export const SCRIPT = Object.freeze({
  // eagle-overflight: a bald eagle crossing the island, the channel and (since the feature wiring) the backwater lake at (560, 150), so the wood-duck sentinel there can call
  eaglePass: { from: [-700, 420], to: [820, 40], alt: [FLY_ALT[ID.EAGLE][0], FLY_ALT[ID.EAGLE][1]], speed: 12 },
  // coyote-dusk: a northern pike working out of the weed edge toward the backwater centre (water points; speed is the ambush approach, SPEEDS has the burst)
  pikeIn: { from: [430, 200], to: [520, 130], speed: 1.5 },
});

/**
 * Spawn the roster. Counts illustrative (docs/RIVER-PLAN.md §4): about 290 animals, fish in schools or loose groups in the habitat each uses,
 * birds on perches and shallows, riparian animals at the lodge and the snags. Every spawn satisfies ids.js canBeAt for its medium (fish depth >=
 * FISH_MIN_DEPTH_M, heron depth <= WADE_DEPTH_M). Heights (a.alt, m above the local dtm): a fish between SWIM_FRAC of the depth; a surface swimmer
 * (cormorant, duck, beaver, turtle) alt = depth; the heron stands on the bed (alt 0); a perched raptor sits at PERCH_ALT. Returns {id, speciesId, x, y, state, alt}.
 */
export function spawnAll(seed = DEFAULT_SEED) {
  const w = world();
  const rng = mulberry32(seed + 51);
  const out = [];
  const count = {};
  const Y_MAX = LAYOUT.REACH_HALF_M - 25;
  const put = (sid, x, y, state = 'forage', altFn = null) => {
    if (!(x > FRAME_MIN + 5 && x < FRAME_MAX - 5 && y > FRAME_MIN + 5 && y < FRAME_MAX - 5)) return false;
    const s = sample(x, y);
    if (!canBeAt(MEDIUM_OF[sid], s.depth)) return false;
    let alt = 0;
    if (MEDIUM_OF[sid] === Medium.WATER) {
      const [lo, hi] = SWIM_FRAC[sid];
      alt = clamp(s.depth * (lo + (hi - lo) * rng()), 0.03, s.depth - 0.03);
    } else if (altFn) alt = altFn(s);
    const n = (count[sid] = (count[sid] ?? -1) + 1);
    out.push({ id: `rv-${sid}-${n}`, speciesId: sid, x, y, state, alt });
    return true;
  };
  const anyPoint = (ok) => { // rejection-sample a point of the reach where ok(sample, x, y) holds
    for (let t = 0; t < 6000; t++) {
      const x = (rng() * 2 - 1) * (FRAME_MAX - 40), y = (rng() * 2 - 1) * Y_MAX;
      const s = sample(x, y);
      if (ok(s, x, y)) return [x, y];
    }
    return null;
  };
  const group = (sid, n, centreOk, r, memberOk = centreOk) => { // a school or loose group: n members within r of one centre
    const c = anyPoint(centreOk);
    if (!c) return;
    for (let made = 0, tries = 0; made < n && tries < n * 60; tries++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * r;
      const x = c[0] + Math.cos(a) * d, y = c[1] + Math.sin(a) * d;
      if (memberOk(sample(x, y), x, y) && put(sid, x, y)) made++;
    }
  };
  const scatter = (sid, n, ok) => { for (let made = 0; made < n; ) { const c = anyPoint(ok); if (!c) break; if (put(sid, c[0], c[1])) made++; } };
  const H = Habitat;
  const main = (s) => s.habitat === H.MAIN || s.habitat === H.BORDER;
  const nearDam = (x, y) => w.features.some((f) => f.kind === 'dam_rock' && Math.hypot(f.x - x, f.y - y) < 28 && Math.hypot(f.x - x, f.y - y) > 6);

  for (let i = 0; i < 3; i++) group(ID.EMERALD_SHINER, 16, (s) => main(s) && s.depth >= 2, 4); // schools of 16 over the channel
  for (let i = 0; i < 2; i++) group(ID.SPOTFIN_SHINER, 12, (s) => (s.habitat === H.BORDER || s.habitat === H.SIDE) && s.depth >= 0.8, 5);
  for (let i = 0; i < 3; i++) group(ID.BLUNTNOSE_MINNOW, 10, (s) => (s.habitat === H.BACKWATER || s.habitat === H.MARSH) && s.depth >= 0.4, 7);
  for (let i = 0; i < 2; i++) group(ID.GIZZARD_SHAD, 18, (s) => s.habitat === H.BORDER && s.depth >= 1.5, 5);
  scatter(ID.WHITE_SUCKER, 20, (s) => (s.habitat === H.SIDE || s.habitat === H.BORDER) && s.depth >= 0.8);
  scatter(ID.CHANNEL_CATFISH, 12, (s) => (s.habitat === H.SIDE || s.habitat === H.BORDER) && s.depth >= 1);
  for (let i = 0; i < 3; i++) group(ID.BLUEGILL, 8, (s) => s.habitat === H.BACKWATER && s.weed >= 0.3 && s.depth >= 0.5, 12, (s) => s.habitat === H.BACKWATER && s.depth >= 0.4);
  scatter(ID.YELLOW_PERCH, 12, (s) => s.habitat === H.BACKWATER && s.depth >= 0.6);
  scatter(ID.YELLOW_PERCH, 6, (s) => s.habitat === H.SIDE && s.depth >= 0.8);
  scatter(ID.JOHNNY_DARTER, 20, (s) => (s.habitat === H.BORDER || s.habitat === H.SIDE) && s.depth >= 0.4 && s.depth <= 1.6);
  scatter(ID.PIKE, 4, (s) => s.habitat === H.BACKWATER && s.weed >= 0.25 && s.weed <= 0.8 && s.depth >= 0.7); // at the weed edge
  scatter(ID.BASS, 6, (s) => s.habitat === H.BACKWATER && s.weed >= 0.15 && s.depth >= 0.8);
  scatter(ID.WALLEYE, 6, (s, x, y) => main(s) && s.depth >= 1.5 && nearDam(x, y)); // in the eddies at the wing dams
  scatter(ID.GAR, 2, (s) => s.habitat === H.BACKWATER && s.depth >= 0.6);
  scatter(ID.GAR, 2, (s) => s.habitat === H.SIDE && s.depth >= 0.8);
  // Birds: eagles and ospreys perched in the tall trees (state 'perch', alt = PERCH_ALT), as the Arctic owls
  const trees = w.trees;
  for (let i = 0; i < 3; i++) { const t = trees[i % trees.length]; put(ID.EAGLE, t.x, t.y, 'perch', () => (PERCH_ALT[ID.EAGLE][0] + PERCH_ALT[ID.EAGLE][1]) / 2); }
  for (let i = 0; i < 2; i++) { const t = trees[(i + 3) % trees.length]; put(ID.OSPREY, t.x + 2, t.y + 2, 'perch', () => (PERCH_ALT[ID.OSPREY][0] + PERCH_ALT[ID.OSPREY][1]) / 2); }
  scatter(ID.HERON, 4, (s) => (s.habitat === H.MARSH && s.depth <= 0.45) || ((s.habitat === H.BORDER || s.habitat === H.SIDE) && s.depth > 0 && s.depth <= 0.4));
  for (let i = 0; i < 2; i++) group(ID.CORMORANT, 3, (s) => s.habitat === H.BORDER && s.depth >= 1.5, 6, (s) => s.habitat === H.BORDER && s.depth >= 1.5);
  for (const g of out) if (g.speciesId === ID.CORMORANT) g.alt = sample(g.x, g.y).depth; // a surface swimmer: alt = depth
  for (let i = 0; i < 2; i++) group(ID.WOOD_DUCK, 6, (s) => (s.habitat === H.BACKWATER || s.habitat === H.MARSH) && s.depth >= 0.3, 8);
  for (const g of out) if (g.speciesId === ID.WOOD_DUCK) g.alt = sample(g.x, g.y).depth;
  for (let made = 0, tries = 0; made < 3 && tries < 400; tries++) { // beavers at the lodge, in the water
    const a = rng() * Math.PI * 2, d = LODGE.r + 4 + rng() * 14;
    if (put(ID.BEAVER, LODGE.x + Math.cos(a) * d, LODGE.y + Math.sin(a) * d, 'forage', (s) => s.depth)) made++;
  }
  for (let i = 0; i < 10; i++) { const sn = w.snags[(i * 7) % w.snags.length]; put(ID.MAP_TURTLE, sn.x + (rng() - 0.5) * 2, sn.y + (rng() - 0.5) * 2, 'forage', (s) => s.depth); } // basking on the snags
  return out;
}
