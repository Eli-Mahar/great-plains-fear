// Caribbean reef biome: procedural bathymetry, reef structure and spawns (REEF-PLAN §6-7; user decision 2026-11-12: a generic fore-reef with
// patch reefs on a sand and seagrass apron, procedural only, one steady current). Pure JS, deterministic, node-testable.
// sample(x, y) -> { dtm, veg, cover } as on the plains, but dtm is the SEABED elevation (m, negative; the water surface is z = 0), veg is the
// height of reef structure above the seabed and cover is read in its reef sense (src/reef/tables.js header). Layout, north (+y) to south:
//   y > CREST_Y          reef crest, too shallow to swim: Cover.WATER (a wall, like the plains creek)
//   APRON_Y .. CREST_Y   fore reef, spur-and-groove: coral spurs (ROCK) and sand grooves running down the slope
//   y < APRON_Y          sand and seagrass apron with patch reefs, each ringed by a bare grazing halo (Cover.COLONY_CLIPPED)
// Every number is illustrative unless cited (RESEARCH §14).
import { Cover, FRAME_MIN, FRAME_MAX, Profile, profileHeight, fbm2, mulberry32, DEFAULT_SEED } from '../contracts.js';
import { SWIM_ALT } from './tables.js';

export const REEF = Object.freeze({
  CREST_Y: 820, // illustrative: the reef crest runs east-west across the north of the frame
  APRON_Y: 430, // illustrative: foot of the fore-reef slope
  CREST_DEPTH_M: 1, // illustrative: depth just seaward of the crest
  FOOT_DEPTH_M: 14, // illustrative: depth at the foot of the fore reef
  APRON_SOUTH_DEPTH_M: 21, // illustrative: depth at the south edge of the frame
  SPUR_SPACING_M: 28, // illustrative: spur-and-groove spacing along the crest
  SPUR_H_M: 1.8, // illustrative: spur relief above the grooves
  SEAGRASS_AT: 0.52, SEAGRASS_DENSE_AT: 0.66, // illustrative: fbm thresholds for seagrass and dense seagrass on the apron
  PATCH_N: 46, // illustrative: patch reefs on the apron
  PATCH_R_M: [6, 22], // illustrative radius range; patch reefs are "generally tens of metres in diameter" (RESEARCH §14, Madin et al. 2022)
  PATCH_H_M: [1.5, 3.5], // illustrative relief
  HALO_K: 0.35, HALO_MIN_M: 5, HALO_MAX_M: 30, // halo width = clamp(MIN + K r); widths <1 to 69.7 m, mean 9.58 m over 757 reefs, wider round bigger reefs (RESEARCH §14, DiFiore et al. 2019); coefficients illustrative
  COLONY: Object.freeze({ x: 0, y: 0, r: 30 }), // illustrative: the big patch reef at the frame centre (landmark 'colony')
  STATIONS: 3, // illustrative: cleaning stations (the plains' pools)
  STATION_R_M: 0.6, // illustrative: the coral head a station's gobies sit on
});

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const S = DEFAULT_SEED + 1400;

/** Seabed elevation (m, negative) and base cover with no features. */
function base(x, y) {
  if (y > REEF.CREST_Y) {
    const n = fbm2(x, y, { scale: 40, octaves: 2, seed: S + 1 });
    return { dtm: -0.2 - 0.3 * n, veg: 0.3, cover: Cover.WATER };
  }
  if (y > REEF.APRON_Y) { // fore reef: slope with spurs and grooves (spurs run down the slope, i.e. along y)
    const u = (REEF.CREST_Y - y) / (REEF.CREST_Y - REEF.APRON_Y);
    const depth = REEF.CREST_DEPTH_M + (REEF.FOOT_DEPTH_M - REEF.CREST_DEPTH_M) * u;
    const wob = 6 * (fbm2(x, y, { scale: 90, octaves: 2, seed: S + 2 }) - 0.5);
    const s = Math.sin((2 * Math.PI * (x + wob)) / REEF.SPUR_SPACING_M);
    const spur = s > 0.1;
    const relief = spur ? REEF.SPUR_H_M * Math.min(1, (s - 0.1) / 0.5) * (1 - 0.6 * u) : 0;
    return { dtm: -depth + relief, veg: spur ? 0.6 + relief * 0.5 : 0, cover: spur ? Cover.ROCK : Cover.SHORTGRASS };
  }
  const u = (REEF.APRON_Y - y) / (REEF.APRON_Y - FRAME_MIN);
  const depth = REEF.FOOT_DEPTH_M + (REEF.APRON_SOUTH_DEPTH_M - REEF.FOOT_DEPTH_M) * u + 1.2 * (fbm2(x, y, { scale: 160, octaves: 3, seed: S + 3 }) - 0.5);
  const g = fbm2(x, y, { scale: 70, octaves: 3, seed: S + 4 });
  const cover = g > REEF.SEAGRASS_DENSE_AT ? Cover.TALLGRASS_SWALE : g > REEF.SEAGRASS_AT ? Cover.MIXEDGRASS : Cover.SHORTGRASS;
  const veg = cover === Cover.TALLGRASS_SWALE ? 0.5 : cover === Cover.MIXEDGRASS ? 0.3 : 0;
  return { dtm: -depth, veg, cover };
}

/** Grazing-halo width (m) round a patch reef of radius r: wider round bigger reefs (RESEARCH §14, DiFiore et al. 2019); coefficients illustrative. */
export function haloWidth(r) { return clamp(REEF.HALO_MIN_M + REEF.HALO_K * r, REEF.HALO_MIN_M, REEF.HALO_MAX_M); }

/** All reef features: patch reefs with halos, coral heads, branching coral, gorgonians, rubble, jawfish burrows and spur coral. Deterministic. */
function buildFeatures() {
  const rng = mulberry32(S + 10);
  const out = [];
  const patches = [{ x: REEF.COLONY.x, y: REEF.COLONY.y, r: REEF.COLONY.r, h: 3.5 }];
  const ok = (x, y, r) => y + r < REEF.APRON_Y - 10 && x - r > FRAME_MIN + 20 && x + r < FRAME_MAX - 20 && y - r > FRAME_MIN + 20;
  for (let tries = 0; patches.length < REEF.PATCH_N && tries < 4000; tries++) {
    const r = REEF.PATCH_R_M[0] + (REEF.PATCH_R_M[1] - REEF.PATCH_R_M[0]) * Math.pow(rng(), 1.6);
    const x = FRAME_MIN + rng() * (FRAME_MAX - FRAME_MIN), y = FRAME_MIN + rng() * (REEF.APRON_Y - FRAME_MIN);
    if (!ok(x, y, r)) continue;
    if (patches.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + r + Math.max(haloWidth(p.r), haloWidth(r)) + 8)) continue;
    patches.push({ x, y, r, h: REEF.PATCH_H_M[0] + (REEF.PATCH_H_M[1] - REEF.PATCH_H_M[0]) * rng() });
  }
  patches.forEach((p, i) => {
    out.push({ kind: 'halo', x: p.x, y: p.y, r: p.r + haloWidth(p.r), profile: Profile.DISC, dh: 0, cover: Cover.COLONY_CLIPPED, veg: 0, soft: 3, z: 0, patch: i });
    out.push({ kind: 'patch_reef', x: p.x, y: p.y, r: p.r, profile: Profile.DOME, dh: p.h, cover: Cover.ROCK, veg: 0.4, soft: 1.5, z: 1, patch: i });
    const nHead = Math.max(2, Math.round(p.r / 2.2)); // coral heads: the crevice refuges
    for (let k = 0; k < nHead; k++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * p.r * 0.85;
      out.push({ kind: 'coral_head', x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, r: 0.7 + rng() * 1.4, profile: Profile.DOME, dh: 0.8 + rng() * 1.2, cover: Cover.MOUND, veg: 0.6, z: 2, patch: i });
    }
    const nBr = Math.max(1, Math.round(p.r / 4));
    for (let k = 0; k < nBr; k++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * p.r * 0.9;
      out.push({ kind: 'branching_coral', x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, r: 0.8 + rng() * 1.2, profile: Profile.DOME, dh: 0.3, cover: Cover.SHRUB, veg: 0.8 + rng() * 0.7, z: 2, patch: i });
    }
    const nGo = Math.max(1, Math.round(p.r / 5));
    for (let k = 0; k < nGo; k++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * p.r * 0.9;
      out.push({ kind: 'gorgonian', x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, r: 0.5, profile: Profile.DISC, dh: 0, cover: Cover.RIPARIAN_TREE, veg: 1 + rng() * 0.8, z: 2, patch: i });
    }
    if (i % 3 === 0) { // jawfish burrows in rubble and sand just off the reef edge (burrows of crushed coral or sand, RESEARCH §14; placement illustrative)
      for (let k = 0; k < 4; k++) {
        const a = rng() * Math.PI * 2, d = p.r + 1.5 + rng() * 3;
        out.push({ kind: 'jawfish_burrow', x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, r: 0.3, profile: Profile.CRATER, dh: 0.05, cover: Cover.MOUND, veg: 0, z: 3, patch: i });
      }
      const a = rng() * Math.PI * 2;
      out.push({ kind: 'rubble', x: p.x + Math.cos(a) * (p.r + 3), y: p.y + Math.sin(a) * (p.r + 3), r: 2.5, profile: Profile.DISC, dh: 0.1, cover: Cover.WALLOW, veg: 0.1, z: 1, patch: i });
    }
  });
  for (let k = 0; k < 260; k++) { // coral on the fore-reef spurs
    const x = FRAME_MIN + 20 + rng() * (FRAME_MAX - FRAME_MIN - 40), y = REEF.APRON_Y + 15 + rng() * (REEF.CREST_Y - REEF.APRON_Y - 40);
    if (base(x, y).cover !== Cover.ROCK) continue;
    const t = rng();
    if (t < 0.45) out.push({ kind: 'coral_head', x, y, r: 0.8 + rng() * 1.2, profile: Profile.DOME, dh: 0.8 + rng(), cover: Cover.MOUND, veg: 0.6, z: 2 });
    else if (t < 0.75) out.push({ kind: 'branching_coral', x, y, r: 1 + rng() * 1.5, profile: Profile.DOME, dh: 0.3, cover: Cover.SHRUB, veg: 1 + rng() * 0.8, z: 2 });
    else out.push({ kind: 'gorgonian', x, y, r: 0.5, profile: Profile.DISC, dh: 0, cover: Cover.RIPARIAN_TREE, veg: 1.2 + rng(), z: 2 });
  }
  return { features: out, patches };
}

let W = null;
function world() {
  if (W) return W;
  const { features, patches } = buildFeatures();
  const HASH = 10, GN = Math.ceil((FRAME_MAX - FRAME_MIN) / HASH);
  const cells = new Array(GN * GN).fill(null);
  const ci = (v) => clamp(Math.floor((v - FRAME_MIN) / HASH), 0, GN - 1);
  for (const f of features) {
    const e = { f, r2: f.r * f.r };
    for (let cy = ci(f.y - f.r); cy <= ci(f.y + f.r); cy++) for (let cx = ci(f.x - f.r); cx <= ci(f.x + f.r); cx++) (cells[cy * GN + cx] ||= []).push(e);
  }
  for (const c of cells) if (c) c.sort((a, b) => (a.f.z || 0) - (b.f.z || 0)); // stable: ties keep list order
  // cleaning stations: on the colony reef and the two largest other patch reefs (illustrative placement)
  const big = patches.slice(1).sort((a, b) => b.r - a.r).slice(0, REEF.STATIONS - 1);
  const stations = [patches[0], ...big].map((p, i) => {
    const a = 0.7 + i * 2.1;
    return { x: p.x + Math.cos(a) * p.r * 0.6, y: p.y + Math.sin(a) * p.r * 0.6, r: REEF.STATION_R_M };
  });
  W = { features, patches, cells, GN, HASH, stations };
  return W;
}

/** Merged reef sample at (x, y). */
export function sample(x, y) {
  const b = base(x, y);
  if (x < FRAME_MIN || x >= FRAME_MAX || y < FRAME_MIN || y >= FRAME_MAX || b.cover === Cover.WATER) return b;
  const w = world();
  const list = w.cells[Math.floor((y - FRAME_MIN) / w.HASH) * w.GN + Math.floor((x - FRAME_MIN) / w.HASH)];
  if (!list) return b;
  let { dtm, veg, cover } = b;
  for (const e of list) {
    const dx = x - e.f.x, dy = y - e.f.y, d2 = dx * dx + dy * dy;
    if (d2 >= e.r2) continue;
    const d = Math.sqrt(d2), f = e.f;
    dtm += profileHeight(f.profile, d / f.r, f.dh);
    const wgt = f.soft ? clamp((f.r - d) / f.soft, 0, 1) : 1;
    if (f.veg !== undefined) veg = veg + (f.veg - veg) * wgt;
    if (f.cover !== undefined && wgt >= 0.5) cover = f.cover;
  }
  return { dtm, veg, cover };
}

/** Depth of water (m, positive) at (x, y): the room above the seabed. */
export const depthAt = (x, y) => Math.max(0, -sample(x, y).dtm);
/** Features in the plains Feature format (kind, x, y, r, profile, dh, cover, veg, soft, z). */
export const allFeatures = () => world().features.slice();
/** Cleaning stations, shaped like the plains pools ({x, y, r}); the first is on the colony reef. */
export const stations = () => world().stations.map((s) => ({ ...s }));
export const patchReefs = () => world().patches.map((p) => ({ ...p }));

/** Start and end points for the scripted predators (sim.js scenarios). Illustrative. */
export const SCRIPT = Object.freeze({
  dolphinPass: { from: [-480, 120], to: [480, 60], alt: [3, 3], speed: 4 }, // a pod cruising along the apron past the colony reef
  sharkIn: { from: [230, 380], to: [0, 0], speed: 1.5 }, // a reef shark coming down off the fore reef to the colony reef
  diggerAt: [-55, 12], followerAt: [-90, 30], // stingray and bar jack start near the colony reef
});

/**
 * Spawn the reef roster. Counts and placements are illustrative (no Caribbean census was used): reef-attached fish on patch reefs, schools
 * over them, jawfish at their burrows, mid-water predators over the apron and fore reef. Returns animals {id, speciesId, x, y, state, alt}.
 */
export function spawnAll(seed = DEFAULT_SEED) {
  const w = world();
  const rng = mulberry32(seed + 31);
  const out = [];
  let n = 0;
  const swimmable = (x, y) => x > FRAME_MIN + 3 && x < FRAME_MAX - 3 && y > FRAME_MIN + 3 && y < FRAME_MAX - 3 && sample(x, y).cover !== Cover.WATER
    && !w.stations.some((s) => Math.hypot(s.x - x, s.y - y) < s.r + 1.2);
  const put = (sid, x, y) => {
    if (!swimmable(x, y)) return false;
    out.push({ id: `rf-${sid}-${n++}`, speciesId: sid, x, y, state: 'forage', alt: SWIM_ALT[sid] ?? 0.3 });
    return true;
  };
  const onPatch = (p, frac = 0.9) => { const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * p.r * frac; return [p.x + Math.cos(a) * d, p.y + Math.sin(a) * d]; };
  const near = (x, y, r) => [x + (rng() * 2 - 1) * r, y + (rng() * 2 - 1) * r];
  const tryPut = (sid, gen) => { for (let i = 0; i < 20; i++) { const [x, y] = gen(); if (put(sid, x, y)) return true; } return false; };
  const reefs = w.patches.slice().sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y)).slice(0, 18); // the reefs nearest the colony
  for (const p of reefs) { const k = 3 + Math.floor(rng() * 3); for (let i = 0; i < k; i++) tryPut('bicolor-damselfish', () => onPatch(p)); }
  for (const p of reefs.slice(0, 10)) {
    const [cx, cy] = onPatch(p, 0.5);
    for (let i = 0; i < 4; i++) tryPut('blue-chromis', () => near(cx, cy, 3));
    for (let i = 0; i < 3; i++) tryPut('bluehead-wrasse', () => onPatch(p));
  }
  for (const p of reefs.slice(0, 6)) { const [cx, cy] = onPatch(p, 0.4); for (let i = 0; i < 6; i++) tryPut('french-grunt', () => near(cx, cy, 2.5)); }
  for (let i = 0; i < 12; i++) tryPut('stoplight-parrotfish', () => onPatch(reefs[i % reefs.length], 1.2));
  for (let s = 0; s < 3; s++) { const p = reefs[2 + s * 3]; for (let i = 0; i < 5; i++) tryPut('blue-tang', () => near(p.x, p.y, p.r)); }
  const heads = w.features.filter((f) => f.kind === 'coral_head' && f.patch !== undefined && reefs.includes(w.patches[f.patch]));
  const pickHead = () => heads[Math.floor(rng() * heads.length)];
  for (let i = 0; i < 10; i++) { const h = pickHead(); tryPut('longspine-squirrelfish', () => near(h.x, h.y, h.r + 0.5)); }
  for (let i = 0; i < 8; i++) { const h = pickHead(); tryPut('caribbean-spiny-lobster', () => near(h.x, h.y, h.r + 0.3)); }
  for (let i = 0; i < 5; i++) { const h = pickHead(); tryPut('green-moray', () => near(h.x, h.y, h.r + 0.3)); }
  w.features.filter((f) => f.kind === 'jawfish_burrow').slice(0, 16).forEach((b) => put('yellowhead-jawfish', b.x + 0.4, b.y));
  for (const s of w.stations) for (let i = 0; i < 2; i++) tryPut('sharknose-goby', () => near(s.x, s.y, 1.6));
  for (let i = 0; i < 6; i++) tryPut('graysby', () => onPatch(reefs[(i * 2) % reefs.length]));
  for (let i = 0; i < 5; i++) tryPut('trumpetfish', () => onPatch(reefs[(i * 3 + 1) % reefs.length]));
  for (let i = 0; i < 4; i++) tryPut('nassau-grouper', () => onPatch(reefs[(i * 4) % reefs.length]));
  for (let i = 0; i < 10; i++) tryPut('yellowtail-snapper', () => near(60, -40, 6));
  for (let i = 0; i < 4; i++) tryPut('bar-jack', () => near(-100 + 60 * i, 80, 20));
  for (let i = 0; i < 3; i++) tryPut('great-barracuda', () => near(-200 + 200 * i, 150, 30));
  tryPut('caribbean-reef-shark', () => near(-150, 520, 40)); tryPut('caribbean-reef-shark', () => near(300, 600, 40));
  tryPut('nurse-shark', () => near(-60, -80, 20)); tryPut('nurse-shark', () => near(140, 60, 20));
  for (let i = 0; i < 3; i++) tryPut('southern-stingray', () => near(-70 + 50 * i, -60 + 40 * i, 15));
  for (let i = 0; i < 4; i++) tryPut('bottlenose-dolphin', () => near(-300, 200, 8));
  // Fore-reef fish (added in 1.8.0, after every earlier spawn so their ids and places are unchanged): the spurs the reef sharks patrol
  // carry schools of grunts and snapper, parrotfish, tang and squirrelfish. Spots and counts illustrative.
  for (const [fx, fy] of [[-150, 480], [60, 470], [300, 520]]) {
    for (let i = 0; i < 6; i++) tryPut('french-grunt', () => near(fx, fy, 4));
    for (let i = 0; i < 5; i++) tryPut('yellowtail-snapper', () => near(fx + 15, fy + 10, 8));
    for (let i = 0; i < 3; i++) tryPut('stoplight-parrotfish', () => near(fx, fy + 20, 15));
    for (let i = 0; i < 3; i++) tryPut('blue-tang', () => near(fx - 10, fy + 15, 12));
    for (let i = 0; i < 3; i++) tryPut('longspine-squirrelfish', () => near(fx, fy + 5, 10));
  }
  return out;
}
