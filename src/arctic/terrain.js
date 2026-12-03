// Arctic biome: a synthetic tundra valley modelled on the south plain of Bylot Island, Nunavut (docs/ARCTIC-PLAN.md §4; RESEARCH §17.1; no
// real coordinates, every placement illustrative). Procedural, deterministic, pure (no DOM). Same shape as src/amazon/terrain.js.
// sample(x, y) -> { dtm, veg, cover, habitat, wet, snow0Cm, hardness0 }:
//   dtm        ground elevation (m); veg = vegetation height (m, low tundra); cover = existing Cover values (no new ones):
//              open water (lake, river channels) WATER; river gravel bars COLONY_CLIPPED (bare ground, as the reef halo); wet sedge meadows
//              and polygon lows TALLGRASS_SWALE; hummocky mesic tundra MIXEDGRASS with dwarf-willow SHRUB patches; wind-scoured ridge crests
//              SHORTGRASS; lee drifts MIXEDGRASS; boulders ROCK; owl-nest mounds MOUND. wet = smooth wetness 0-1.
//   habitat    Habitat.* from ids.js (water > gravel > ridge > wet > drift > mesic); drift = late-winter snow >= DRIFT_CM on dry ground.
//   snow0Cm, hardness0   the late-winter snowpack (melt 0) from ONE shared createSnowpack({ seed, ground }) whose ground is this file's dtm,
//              so drifts form in the lee of these ridges and banks. snow0 is memoised on a 5 m grid (bilinear), see SNOW_GRID_M.
// Layout in metres (x east, y north; the snow.js wind blows toward +x, +y at 0.5 rad, so the lee of a ridge is its north-east side): three
// low ridges 3.5-4.5 m high run north-west to south-east across the valley, a braided river (three channels, gravel bars) crosses
// west to east near y = -400, a lake lies north-east at about (330, 320), wet sedge meadows ring the lake and river, and a snowy-owl
// nest knoll with the goose colony sits on the lake's south-west shore.
import { Cover, FRAME_MIN, FRAME_MAX, Profile, profileHeight, fbm2, mulberry32, DEFAULT_SEED } from '../contracts.js';
import { ID, Habitat, FLY_ALT, NESTERS } from './ids.js';
import { createSnowpack, SNOW } from './snow.js';

export const ARCTIC = Object.freeze({
  BASE_M: 22, // illustrative: valley-floor ground level
  HUMMOCK_M: 0.35, // illustrative: tussock-scale relief amplitude (hummocky mesic tundra)
  UNDULATE_M: 1.2, // illustrative: broad undulation amplitude
  RIDGE_W_M: 32, // illustrative: ridge half-width scale (gaussian)
  RIVER_Y: -400, // illustrative: mean river line
  BRAID_HALF_M: 44, // illustrative: half-width of the braided gravel zone
  CHANNEL_HW_M: [4.5, 3.5, 3], // illustrative: three channel half-widths
  TRENCH_M: 3.5, // illustrative: river valley is lower, giving banks that drift snow
  TRENCH_W_M: 110, // illustrative
  LAKE: Object.freeze({ x: 330, y: 320, a: 170, b: 105 }), // illustrative: lake centre and semi-axes
  LAKE_DEPTH_M: 2.2, // illustrative
  WET_M: 150, // illustrative: wet meadow margin beyond the river gravel and the lake shore
  DRIFT_CM: 80, // illustrative: late-winter snow depth that makes a cell DRIFT habitat
  SNOW_GRID_M: 5, // grid spacing of the snow0 memo
  SNOW_SEED: DEFAULT_SEED + 1700,
  COLONY_R_M: 55, // illustrative: goose colony radius
  OWL_NEST_R_M: 3, // illustrative
  FEATURES: Object.freeze({ polygons: 70, boulders: 90 }), // illustrative counts
});

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const S = DEFAULT_SEED + 1700; // illustrative: seed offset for the arctic fields
const LK = ARCTIC.LAKE;
const WIND = SNOW.WIND_TO_RAD;

// ---------- Analytic base fields ----------

/**
 * Ridges perpendicular to the wind (so the whole length drifts): centre, direction (rad), half-length, height (m). Illustrative. Since 1.15.11
 * each crest line bends sideways (bend m, waves along the ridge, phase) and its height dips into saddles (sag), so the bare crests and lee
 * drifts wind across the valley instead of lying as straight bars.
 */
const RIDGES = Object.freeze([
  { cx: -380, cy: 120, ang: WIND + Math.PI / 2 + 0.12, half: 380, H: 4.5, bend: 55, waves: 1.1, ph: 0.4, sag: 0.3 },
  { cx: 120, cy: -110, ang: WIND + Math.PI / 2 - 0.1, half: 300, H: 4, bend: 40, waves: 0.9, ph: 2.2, sag: 0.25 },
  { cx: -60, cy: 600, ang: WIND + Math.PI / 2 + 0.05, half: 330, H: 3.6, bend: 48, waves: 1.3, ph: 4.1, sag: 0.3 },
].map((r) => Object.freeze({ ...r, ux: Math.cos(r.ang), uy: Math.sin(r.ang) })));
/** Sideways offset (m) of ridge r's crest line at distance t along it. */
const crestOff = (r, t) => r.bend * Math.sin((Math.PI * r.waves * t) / r.half + r.ph);
/** Height factor 0..1 along ridge r: saddles where the crest dips. */
const crestH = (r, t) => 1 - r.sag * (0.5 + 0.5 * Math.sin((2 * Math.PI * 1.7 * t) / r.half + r.ph * 1.3));

/** Ridge crest weight 0-1 (1 on the crest line) and the summed ridge height (m) at (x, y). */
function ridgeAt(x, y) {
  let w = 0, h = 0;
  for (const r of RIDGES) {
    const dx = x - r.cx, dy = y - r.cy;
    const t = dx * r.ux + dy * r.uy;
    const taper = 1 - sstep(0.6 * r.half, r.half, Math.abs(t));
    if (taper <= 0) continue; // beyond the ridge's ends: skip the crest maths (same result, cheaper)
    const p = -dx * r.uy + dy * r.ux - crestOff(r, t);
    const q = p / ARCTIC.RIDGE_W_M;
    const g = Math.exp(-q * q) * taper;
    h += r.H * crestH(r, t) * g;
    if (g > w) w = g;
  }
  return { w, h };
}

const riverY = (x) => ARCTIC.RIVER_Y + 90 * Math.sin(x / 260) + 30 * Math.sin(x / 90 + 1); // illustrative meander
const riverSlope = (x) => (90 / 260) * Math.cos(x / 260) + (30 / 90) * Math.cos(x / 90 + 1);
/** Signed perpendicular offset (m) from the river line. */
const riverPerp = (x, y) => (y - riverY(x)) / Math.sqrt(1 + riverSlope(x) ** 2);
const CH_OFF = [0, -24, 26]; // illustrative: channel offsets from the river line
const chOff = (x, k) => CH_OFF[k] + 9 * Math.sin(x / (110 + 30 * k) + 2 * k);
/** Distance (m) to the nearest channel bank: negative in open water. */
function channelDist(x, perp) {
  let d = Infinity;
  for (let k = 0; k < 3; k++) d = Math.min(d, Math.abs(perp - chOff(x, k)) - ARCTIC.CHANNEL_HW_M[k] * (0.8 + 0.4 * Math.sin(x / 70 + k)));
  return d;
}
/** Lake shore distance (m, approximate): negative in open water, Infinity far away. */
function lakeDist(x, y) {
  const dx = x - LK.x, dy = y - LK.y;
  if (Math.abs(dx) > LK.a + 260 || Math.abs(dy) > LK.b + 260) return Infinity;
  const th = Math.atan2(dy / LK.b, dx / LK.a);
  const lobes = 0.11 * Math.sin(3 * th + 1.0) + 0.06 * Math.sin(5 * th + 2.3) + 0.035 * Math.sin(8 * th + 0.4); // 1.15.14: bays and points, so the shore is not an ellipse (illustrative)
  const s = Math.hypot(dx / LK.a, dy / LK.b) * (1 - lobes) + 0.2 * (fbm2(x, y, { scale: 110, octaves: 2, seed: S + 9 }) - 0.5);
  return (s - 1) * LK.b;
}

/** Terrain before features: dtm plus everything habitat needs. No snow (that needs the ground). */
function baseSample(x, y) {
  const rg = ridgeAt(x, y);
  const perp = riverPerp(x, y);
  const ap = Math.abs(perp);
  const dch = ap < 100 ? channelDist(x, perp) : Infinity;
  const dlake = lakeDist(x, y);
  const dtm = ARCTIC.BASE_M
    + ARCTIC.UNDULATE_M * 2 * (fbm2(x, y, { scale: 110, octaves: 3, seed: S + 2 }) - 0.5)
    + ARCTIC.HUMMOCK_M * 2 * (fbm2(x, y, { scale: 12, octaves: 2, seed: S + 3 }) - 0.5)
    + rg.h
    - ARCTIC.TRENCH_M * Math.exp(-((ap / ARCTIC.TRENCH_W_M) ** 2))
    - (dlake < 0 ? ARCTIC.LAKE_DEPTH_M : ARCTIC.LAKE_DEPTH_M * Math.exp(-((dlake / 70) ** 2)));
  const gravelEdge = ARCTIC.BRAID_HALF_M + 8 * Math.sin(x / 80);
  const water = dch < 0 || dlake < 0;
  if (water) return { dtm: dtm - 0.8, veg: 0, cover: Cover.WATER, habitat: Habitat.WATER, wet: 1 };
  if (ap < gravelEdge) return { dtm, veg: 0.02, cover: Cover.COLONY_CLIPPED, habitat: Habitat.GRAVEL, wet: 0.2 };
  // Wetness: margins of the river gravel and the lake, polygon lows, never on a crest.
  const dRiver = ap - gravelEdge;
  const nWet = fbm2(x, y, { scale: 90, octaves: 3, seed: S + 4 }) - 0.5;
  let wet = Math.max(1 - sstep(8, ARCTIC.WET_M, dRiver), 1 - sstep(0, ARCTIC.WET_M, dlake));
  wet = clamp(wet + 0.9 * nWet - 0.25 * sstep(0, 3, rg.h), 0, 1);
  wet *= 1 - sstep(0.25, 0.6, rg.w);
  const habitat = rg.w >= 0.45 ? Habitat.RIDGE : wet >= 0.5 ? Habitat.WET : Habitat.MESIC; // drift is decided once snow is known
  const shrub = fbm2(x, y, { scale: 35, octaves: 2, seed: S + 5 });
  let cover, veg;
  if (habitat === Habitat.RIDGE) { cover = Cover.SHORTGRASS; veg = 0.05; }
  else if (habitat === Habitat.WET) { cover = Cover.TALLGRASS_SWALE; veg = 0.28; }
  else if (shrub > 0.62) { cover = Cover.SHRUB; veg = 0.3; } // dwarf willow patches on mesic ground
  else { cover = Cover.MIXEDGRASS; veg = 0.12 + 0.06 * (shrub - 0.5); }
  return { dtm, veg, cover, habitat, wet };
}

// ---------- Features (2-D map, boulders and mounds) ----------

/** Snowy-owl nests: raised mesic knolls. Illustrative placement; the goose colony sits within about 200 m. */
const NESTS = Object.freeze([{ x: -255, y: -22 }, { x: 395, y: 140 }]);
const COLONY = Object.freeze({ x: 330, y: 95, r: ARCTIC.COLONY_R_M });

function buildFeatures() {
  const rng = mulberry32(S + 10);
  const out = [];
  const lim = FRAME_MAX - 30;
  // Ridge crests and the drift banks below them: low discs on the map (the real relief is analytic, so dh 0).
  for (const r of RIDGES) {
    for (let t = -0.85 * r.half; t <= 0.85 * r.half; t += 38) {
      const o = crestOff(r, t), x = r.cx + r.ux * t - r.uy * o, y = r.cy + r.uy * t + r.ux * o;
      out.push({ kind: 'ridge', x, y, r: 24, profile: Profile.DISC, dh: 0, cover: Cover.SHORTGRASS, veg: 0.05, soft: 6, z: 0 });
      out.push({ kind: 'drift_bank', x: x + Math.cos(WIND) * 45, y: y + Math.sin(WIND) * 45, r: 20, profile: Profile.DISC, dh: 0, cover: Cover.MIXEDGRASS, veg: 0.14, soft: 6, z: 0 });
    }
  }
  // Polygon patches: low-centred ice-wedge polygons near the river and the lake.
  for (let tries = 0, made = 0; made < ARCTIC.FEATURES.polygons && tries < 4000; tries++) {
    const x = (rng() * 2 - 1) * lim, y = (rng() * 2 - 1) * lim;
    const b = baseSample(x, y);
    if (b.habitat !== Habitat.WET || b.wet < 0.6) continue;
    out.push({ kind: 'polygon', x, y, r: 7 + rng() * 6, profile: Profile.CRATER, dh: 0.25, cover: Cover.TALLGRASS_SWALE, veg: 0.3, soft: 2, z: 1 });
    made++;
  }
  // Boulders on dry ground (erratics; small refuges for lemmings).
  for (let tries = 0, made = 0; made < ARCTIC.FEATURES.boulders && tries < 4000; tries++) {
    const x = (rng() * 2 - 1) * lim, y = (rng() * 2 - 1) * lim;
    const b = baseSample(x, y);
    if (b.habitat !== Habitat.MESIC && b.habitat !== Habitat.RIDGE) continue;
    out.push({ kind: 'boulder', x, y, r: 0.8 + rng() * 1.4, profile: Profile.DOME, dh: 0.5 + rng() * 0.7, cover: Cover.ROCK, veg: 0.2, soft: 0.4, z: 2, refuge: true });
    made++;
  }
  for (const n of NESTS) out.push({ kind: 'owl_nest', x: n.x, y: n.y, r: ARCTIC.OWL_NEST_R_M, profile: Profile.DOME, dh: 0.6, cover: Cover.MOUND, veg: 0.05, soft: 1, z: 3 });
  out.push({ kind: 'goose_colony', x: COLONY.x, y: COLONY.y, r: COLONY.r, profile: Profile.DISC, dh: 0, cover: Cover.COLONY_CLIPPED, veg: 0.05, soft: 10, z: 0 });
  return out;
}

let W = null;
function world() {
  if (W) return W;
  const features = buildFeatures();
  const HASH = 10, GN = Math.ceil((FRAME_MAX - FRAME_MIN) / HASH);
  const cells = new Array(GN * GN).fill(null);
  const ci = (v) => clamp(Math.floor((v - FRAME_MIN) / HASH), 0, GN - 1);
  for (const f of features) {
    const e = { f, r2: f.r * f.r };
    for (let cy = ci(f.y - f.r); cy <= ci(f.y + f.r); cy++) for (let cx = ci(f.x - f.r); cx <= ci(f.x + f.r); cx++) (cells[cy * GN + cx] ||= []).push(e);
  }
  for (const c of cells) if (c) c.sort((a, b) => (a.f.z || 0) - (b.f.z || 0));
  W = { features, cells, GN, HASH };
  return W;
}

/** Base + feature heights and cover: everything but snow. */
function terrainSample(x, y) {
  const b = baseSample(x, y);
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
    if (f.cover !== undefined && wgt >= 0.5 && (f.kind === 'boulder' || f.kind === 'owl_nest' || f.kind === 'polygon' || cover !== Cover.TALLGRASS_SWALE)) cover = f.cover;
  }
  return { ...b, dtm, veg, cover };
}

// ---------- Snowpack (one shared instance, memoised on a coarse grid) ----------

/**
 * The snowpack's ground: dtm on a lazily filled lattice (bilinear), so the seven ground probes of every snowpack.at() call (slope along the
 * wind at +/-15 m and a 40 m crest ring, snow.js) reuse shared nodes instead of re-running terrainSample. Before (2026-11-14), the first switch
 * to 3-D made about 7.5M terrain samples (2.3M unique points) and blocked the page for 1.9 s. Lattice error is a few cm (hummocks are 0.35 m at
 * a 12 m scale; the probes are 15-40 m apart). Outside the frame plus a probe margin the ground is sampled directly.
 */
const GG = 2.5; // m, ground lattice spacing (not a model value)
const GG_MIN = FRAME_MIN - 60, GG_N = Math.round((FRAME_MAX - FRAME_MIN + 120) / GG) + 1; // margin covers RING_M + PROBE_M
const GG_H = new Float64Array(GG_N * GG_N).fill(NaN);
const ggNode = (i, j) => { const k = j * GG_N + i; let v = GG_H[k]; if (v !== v) { v = GG_H[k] = terrainSample(GG_MIN + i * GG, GG_MIN + j * GG).dtm; } return v; };
function groundLattice(x, y) {
  const fx = (x - GG_MIN) / GG, fy = (y - GG_MIN) / GG;
  const i = Math.floor(fx), j = Math.floor(fy);
  if (i < 0 || j < 0 || i >= GG_N - 1 || j >= GG_N - 1) return terrainSample(x, y).dtm;
  const u = fx - i, v = fy - j;
  return (ggNode(i, j) * (1 - u) + ggNode(i + 1, j) * u) * (1 - v) + (ggNode(i, j + 1) * (1 - u) + ggNode(i + 1, j + 1) * u) * v;
}
const SNOWPACK = createSnowpack({ seed: ARCTIC.SNOW_SEED, ground: groundLattice });
/** The shared snowpack instance (hooks call .at(x, y, melt)); its ground is this file's dtm. */
export const snowpack = () => SNOWPACK;

const GS = ARCTIC.SNOW_GRID_M;
const NG = Math.round((FRAME_MAX - FRAME_MIN) / GS) + 1; // nodes per axis
const SN_D = new Float32Array(NG * NG).fill(NaN);
const SN_H = new Float32Array(NG * NG).fill(NaN);
function node(i, j) {
  const k = j * NG + i;
  if (SN_D[k] !== SN_D[k]) {
    const s = SNOWPACK.at(FRAME_MIN + i * GS, FRAME_MIN + j * GS, 0);
    SN_D[k] = s.depthCm; SN_H[k] = s.hardness;
  }
  return k;
}
let warmK = 0;
/**
 * Fills the late-winter snow memo (and the ground lattice under it) for up to budgetMs; returns true once the whole frame is filled. The
 * values are the ones lazy filling gives, so nothing depends on whether or when this runs. ui.js calls it in idle time after load, so the
 * first switch to 3-D no longer does this work (about 0.4 s of the 1.2 s it blocked the page for, measured 2026-11-19).
 */
export function warmSnow(budgetMs = 8) {
  const end = performance.now() + budgetMs;
  while (warmK < NG * NG) {
    node(warmK % NG, Math.floor(warmK / NG));
    warmK++;
    if ((warmK & 255) === 0 && performance.now() > end) return false;
  }
  return true;
}

/** Late-winter snow {d, h} at (x, y): bilinear from the 5 m node grid inside the frame, direct outside. */
function snow0(x, y) {
  if (x < FRAME_MIN || x >= FRAME_MAX - GS || y < FRAME_MIN || y >= FRAME_MAX - GS) { const s = SNOWPACK.at(x, y, 0); return { d: s.depthCm, h: s.hardness }; }
  const fx = (x - FRAME_MIN) / GS, fy = (y - FRAME_MIN) / GS;
  const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  const k00 = node(i, j), k10 = node(i + 1, j), k01 = node(i, j + 1), k11 = node(i + 1, j + 1);
  const l = (a, b, c, d) => (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  return { d: l(SN_D[k00], SN_D[k10], SN_D[k01], SN_D[k11]), h: l(SN_H[k00], SN_H[k10], SN_H[k01], SN_H[k11]) };
}

/** Merged sample at (x, y); see the header for the fields. */
export function sample(x, y) {
  const t = terrainSample(x, y);
  const s = snow0(x, y);
  let habitat = t.habitat, veg = t.veg;
  if (habitat === Habitat.MESIC && s.d >= ARCTIC.DRIFT_CM) {
    habitat = Habitat.DRIFT;
    if (t.cover === Cover.MIXEDGRASS) veg = 0.14;
  }
  return { dtm: t.dtm, veg, cover: t.cover, habitat, wet: t.wet, snow0Cm: s.d, hardness0: s.h };
}

export const allFeatures = () => world().features.slice();

const POOLS = Object.freeze([ // illustrative open-water spots on the lake and the river channels
  { x: LK.x, y: LK.y, r: 14 },
  { x: LK.x - 70, y: LK.y + 20, r: 10 },
  { x: LK.x + 80, y: LK.y - 10, r: 10 },
  { x: -300, y: riverY(-300) + chOff(-300, 0), r: 3 },
  { x: 200, y: riverY(200) + chOff(200, 0), r: 3 },
]);
/** Open-water spots; they play the plains "pool" role. */
export const pools = () => POOLS.map((p) => ({ ...p }));
/** Snowy-owl nests on raised mesic ground: [{x, y}]. */
export const owlNests = () => NESTS.map((n) => ({ ...n }));
/** The goose colony {x, y, r}: centre within about 200 m of an owl nest (RESEARCH §17.9). */
export const gooseColony = () => ({ ...COLONY });

// Ellesmere-type upland (ARCTIC-PLAN §12): the muskox herd and the wolf pack start on mesic ground west of the middle ridge. Illustrative.
const MUSKOX_HERD = Object.freeze({ x: -300, y: 650, r: 30 });
const WOLF_START = Object.freeze({ x: -480, y: 420, r: 25 });

/** Start and end points for scripted events (sim.js scenarios). Illustrative. */
export const SCRIPT = Object.freeze({
  owlPass: { from: [-700, 260], to: [420, 110], alt: [FLY_ALT[ID.OWL][0], FLY_ALT[ID.OWL][1]], speed: 9 }, // a snowy owl quartering the valley to the goose colony
  foxIn: { from: [-420, -300], to: [-300, 70], speed: 2.5 }, // an arctic fox working up from the river to the lee of the west ridge
  // Depth pass (ARCTIC-PLAN §12), illustrative: the wolf pack closes on the muskox herd; a raven flies in to the fox's cache site
  wolvesIn: { from: [WOLF_START.x, WOLF_START.y], to: [MUSKOX_HERD.x, MUSKOX_HERD.y], speed: 2.5 },
  ravenIn: { from: [-700, 300], to: [-300, 70], alt: [FLY_ALT[ID.RAVEN][0], FLY_ALT[ID.RAVEN][1]], speed: 9 },
});

/** Spawn the roster. Counts illustrative (docs/ARCTIC-PLAN.md §4). Returns {id, speciesId, x, y, state, alt}. */
export function spawnAll(seed = DEFAULT_SEED) {
  const rng = mulberry32(seed + 41);
  const out = [];
  const count = {};
  const put = (sid, x, y, state = 'forage', alt = 0) => {
    const n = (count[sid] = (count[sid] ?? -1) + 1);
    out.push({ id: `ar-${sid}-${n}`, speciesId: sid, x, y, state, alt });
  };
  const land = (x, y) => x > FRAME_MIN + 5 && x < FRAME_MAX - 5 && y > FRAME_MIN + 5 && y < FRAME_MAX - 5 && sample(x, y).cover !== Cover.WATER;
  const scatter = (sid, n, ok, state = 'forage', alt = 0) => { // rejection-sample n points over the frame where ok(sample, x, y) holds
    for (let made = 0, tries = 0; made < n && tries < n * 400; tries++) {
      const x = (rng() * 2 - 1) * (FRAME_MAX - 40), y = (rng() * 2 - 1) * (FRAME_MAX - 40);
      if (!land(x, y) || !ok(sample(x, y), x, y)) continue;
      put(sid, x, y, state, alt); made++;
    }
  };
  const around = (sid, n, cx, cy, r, ok = () => true, state = 'forage', alt = 0) => {
    for (let made = 0, tries = 0; made < n && tries < n * 200; tries++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * r;
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      if (!land(x, y) || !ok(sample(x, y), x, y)) continue;
      put(sid, x, y, state, alt); made++;
    }
  };
  const deep = (s) => s.snow0Cm >= SNOW.MIN_TUNNEL_CM + 5;
  scatter(ID.BROWN_LEMMING, 40, (s) => deep(s) && (s.habitat === Habitat.WET || s.habitat === Habitat.DRIFT));
  scatter(ID.COLLARED_LEMMING, 25, (s) => deep(s) && s.habitat === Habitat.MESIC);
  scatter(ID.PTARMIGAN, 8, (s) => s.habitat === Habitat.MESIC || s.habitat === Habitat.RIDGE);
  scatter(ID.BUNTING, 12, (s) => s.habitat === Habitat.MESIC || s.habitat === Habitat.RIDGE || s.habitat === Habitat.GRAVEL);
  around(ID.GOOSE, 14, COLONY.x, COLONY.y, COLONY.r * 0.85);
  scatter(ID.FOX, 2, (s) => s.habitat === Habitat.MESIC || s.habitat === Habitat.DRIFT);
  scatter(ID.ERMINE, 2, (s) => s.habitat === Habitat.WET || s.habitat === Habitat.DRIFT);
  for (const n of NESTS) put(ID.OWL, n.x, n.y, 'perch', 0);
  put(ID.HAWK, -880, 760, 'perch', FLY_ALT[ID.HAWK][0]); // off-stage until the melt (hooks set a.away)
  put(ID.JAEGER, 860, -760, 'perch', FLY_ALT[ID.JAEGER][0]);
  put(ID.JAEGER, 760, -860, 'perch', FLY_ALT[ID.JAEGER][0]);

  // ---- Depth pass (ARCTIC-PLAN §12). Appended AFTER every earlier spawn so existing ids and positions never move. All counts and places illustrative.
  const upland = (s) => s.habitat === Habitat.MESIC || s.habitat === Habitat.RIDGE;
  const nearWater = (x, y, r = 40) => { for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (sample(x + Math.cos(a) * r, y + Math.sin(a) * r).cover === Cover.WATER) return true; } return false; };
  const groupCentre = (ok) => { for (let tries = 0; tries < 800; tries++) { const x = (rng() * 2 - 1) * (FRAME_MAX - 120), y = (rng() * 2 - 1) * (FRAME_MAX - 120); if (land(x, y) && ok(sample(x, y))) return { x, y }; } return { x: 0, y: 0 }; };
  scatter(ID.LONGSPUR, 10, (s) => s.habitat === Habitat.MESIC || s.habitat === Habitat.WET); // mesic and wet ground (ARCTIC-PLAN §12)
  scatter(ID.PLOVER, 4, upland); // golden-plovers nest on dry upland tundra (illustrative)
  scatter(ID.SANDPIPER, 6, upland);
  scatter(ID.GULL, 3, (s, x, y) => (s.habitat === Habitat.WET || s.habitat === Habitat.GRAVEL) && nearWater(x, y), 'perch', 0); // islet and shore nesters: on or beside open water
  around(ID.PJAEGER, 2, COLONY.x, COLONY.y, COLONY.r * 1.6, () => true, 'perch', FLY_ALT[ID.PJAEGER][0]); // near the goose colony
  scatter(ID.RAVEN, 3, upland, 'perch', FLY_ALT[ID.RAVEN][0]);
  scatter(ID.GYRFALCON, 1, (s) => s.habitat === Habitat.RIDGE, 'perch', 0); // one gyrfalcon perched on a ridge crest
  for (let g = 0; g < 2; g++) { const c = groupCentre(upland); around(ID.HARE, 4, c.x, c.y, 25, upland); } // two groups of four hares
  for (let k = 0, n = 0; k < 9; k++) { // one muskox herd of nine on the upland, three of them calves
    const before = out.length;
    around(ID.MUSKOX, 1, MUSKOX_HERD.x, MUSKOX_HERD.y, MUSKOX_HERD.r, upland);
    if (out.length > before) { out[out.length - 1].calf = n % 3 === 2; n++; }
  }
  around(ID.WOLF, 3, WOLF_START.x, WOLF_START.y, WOLF_START.r, upland); // a pack of three, upland
  return out;
}

/**
 * Nests (nests.js input): [{id, speciesId, x, y, ownerId}], one per nester spawn (ids.js NESTERS: goose, plover, sandpiper, longspur, ptarmigan),
 * placed at the owner's spawn point. Deterministic for a seed.
 */
export function nests(seed = DEFAULT_SEED) {
  return spawnAll(seed).filter((a) => NESTERS.includes(a.speciesId)).map((a) => ({ id: `nest-${a.id}`, speciesId: a.speciesId, x: a.x, y: a.y, ownerId: a.id }));
}
