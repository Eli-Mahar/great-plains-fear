// Desert biome: a synthetic Chihuahuan/Sonoran creosote flat (docs/DESERT-PLAN.md §4; no real coordinates, every placement illustrative). Procedural,
// deterministic, pure (no DOM). Same shape as src/arctic/terrain.js and src/river/terrain.js.
// sample(x, y) -> { dtm, veg, cover, habitat, bush, mound }, obeying the ids.js contract:
//   dtm      ground elevation (m): a gentle regional fall to the north, the rocky bajada rising east of LAYOUT.BAJADA.x0, a wash trench, small undulation
//            and the raised mounds;
//   veg      height above the ground of what stands there (m): open flat ~0.12, creosote ~1.2-2.2, mesquite 3-5.5, saguaro 6;
//   cover    existing Cover values only: open flat SHORTGRASS (annual-grass patches MIXEDGRASS), wash sand COLONY_CLIPPED, creosote SHRUB, mesquite and
//            desert willow RIPARIAN_TREE, kangaroo-rat mounds and burrow aprons MOUND, saguaro and snags SNAG, bajada pavement and rocks ROCK. Never WATER;
//   habitat  Habitat.* from ids.js: MOUND (inside a mound), WASH (floor and banks), BAJADA (east of the rocky edge), BUSH (canopy >= 0.35), else FLAT;
//   bush     shrub canopy 0..1 at the point (1 at a bush centre, falling to 0 at its edge): the "bush" of the giving-up-density studies;
//   mound    0, or the 1-based id of the banner-tail mound the point is on (truthy = on a mound).
// The shrub canopy is analytic: two jittered lattices (creosote 28 m cells, mesquite and desert willow 45 m cells) whose cells are the same objects
// allFeatures() lists, so the 2-D map, the sim's refuge index (SHRUB, RIPARIAN_TREE, MOUND, SNAG feature covers) and sample() agree. Every field is analytic,
// so sample() works on the whole apron. Layout in frame metres (x east, y north) from ids.js LAYOUT: a wash meandering south to north (x = x0 + amp sin(y/wave),
// half-width 18 m), a rocky bajada east of x = 520 rising 60 m to the frame edge, a mound field centred (-420, -260) of radius 380 m with a 40 m minimum spacing.
import { Cover, FRAME_MIN, FRAME_MAX, Profile, profileHeight, fbm2, hash2, mulberry32, DEFAULT_SEED } from '../contracts.js';
import { ID, Habitat, LAYOUT, washCenterX } from './ids.js';

export const DESERT = Object.freeze({
  BASE_M: 30, // illustrative: ground level at y = 0 on the flat
  FALL_N: -0.003, // illustrative: dtm change per metre northward (the wash drains north: 6 m over the 2 km frame)
  UNDULATE_M: 0.8, // illustrative: broad undulation amplitude
  MICRO_M: 0.08, // illustrative: 8 m-scale roughness
  WASH_DEPTH_M: 1.6, // illustrative: the arroyo's incision
  WASH_BANK_M: 14, // illustrative: bank belt outside the floor that is still WASH habitat (mesquite and desert-willow edges)
  BAJADA_JITTER_M: 40, // illustrative: wobble of the rocky edge
  PAVEMENT_NOISE: 0.6, // illustrative: noise above which bajada ground is bare pavement (ROCK)
  BUSH_CELL_M: 28, // illustrative: creosote lattice cell
  TREE_CELL_M: 45, // illustrative: mesquite and desert-willow lattice cell
  CREOSOTE_R_M: Object.freeze([2.5, 4.5]), // illustrative: canopy radius
  CREOSOTE_H_M: Object.freeze([1.2, 2.2]), // illustrative: height
  MESQUITE_R_M: Object.freeze([4, 6.5]), // illustrative
  MESQUITE_H_M: Object.freeze([3, 5.5]), // illustrative
  WILLOW_R_M: Object.freeze([2.5, 4]), // illustrative: desert willow in the wash
  WILLOW_H_M: Object.freeze([2.5, 3.5]), // illustrative
  MOUND: Object.freeze({ count: 44, r: Object.freeze([3.6, 4.8]), dh: 0.45, entrances: Object.freeze([5, 9]) }), // illustrative; spacing and field from ids.js LAYOUT.MOUND_FIELD
  ROCKS: Object.freeze({ bajada: 150, flat: 20 }), // illustrative counts
  BURROWS: Object.freeze({ flat: 30, bajada: 20, wash: 10 }), // illustrative: pocket-mouse and squirrel burrows (small mound features)
  PERCHES: Object.freeze({ saguaro: 6, snags: 4 }), // illustrative: owl perches
  SAGUARO_H_M: 6, // illustrative
});

/** Owl perch heights above the local dtm (m), and the fly-over heights for a hunting or scripted owl. Illustrative; the lead may move these to ids.js. */
export const PERCH_ALT = Object.freeze({ [ID.GH_OWL]: [4, 7], [ID.BARN_OWL]: [2, 4] });
export const FLY_ALT = Object.freeze({ [ID.GH_OWL]: [8, 14], [ID.BARN_OWL]: [2, 6] });

/** Habitats each species may be spawned in (the tests and the wiring read this; owls are spawned on perches and are exempt). */
const H = Habitat;
export const HABITATS_OF = Object.freeze({
  [ID.BANNER_KRAT]: [H.MOUND], [ID.MERRIAM_KRAT]: [H.FLAT, H.BUSH], [ID.DESERT_POCKET]: [H.BUSH, H.WASH],
  [ID.BAILEY_POCKET]: [H.BAJADA, H.BUSH], [ID.CACTUS_MOUSE]: [H.BAJADA, H.BUSH], [ID.ROCK_SQUIRREL]: [H.BAJADA],
  [ID.ANTELOPE_SQUIRREL]: [H.FLAT, H.BAJADA], [ID.JACKRABBIT]: [H.FLAT], [ID.COTTONTAIL]: [H.BUSH, H.WASH],
  [ID.QUAIL]: [H.WASH, H.BUSH], [ID.ROADRUNNER]: [H.FLAT, H.BUSH, H.WASH],
  [ID.DIAMONDBACK]: [H.MOUND, H.BUSH, H.FLAT, H.BAJADA], [ID.MOJAVE]: [H.FLAT, H.BUSH], [ID.SIDEWINDER]: [H.WASH, H.FLAT],
  [ID.GOPHER_SNAKE]: [H.BUSH, H.FLAT, H.WASH, H.MOUND],
  [ID.COYOTE]: [H.FLAT, H.BUSH, H.WASH, H.BAJADA], [ID.KIT_FOX]: [H.FLAT, H.BUSH], [ID.BOBCAT]: [H.BAJADA, H.WASH, H.BUSH],
});

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const S = DEFAULT_SEED + 1900; // illustrative: seed offset for the desert fields
const { WASH, BAJADA, MOUND_FIELD } = LAYOUT;
const BAJADA_X0 = BAJADA.x0;
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- Analytic base fields ----------

/** Perpendicular distance (m) from (x, y) to the wash centre line (the line leans, so the lateral offset is scaled by the local slope). */
function washDist(x, y) {
  const slope = (WASH.amp / WASH.wave) * Math.cos(y / WASH.wave);
  return Math.abs(x - washCenterX(y)) / Math.sqrt(1 + slope * slope);
}
/** Wash floor half-width at y (m): the layout half-width with a slow wobble. */
const washHalf = (y) => WASH.half * (1 + 0.15 * (fbm2(0, y, { scale: 90, octaves: 2, seed: S + 6 }) - 0.5) * 2);
/** x of the rocky bajada edge at y (m). */
const bajadaEdge = (y) => BAJADA_X0 + DESERT.BAJADA_JITTER_M * (fbm2(0, y, { scale: 120, octaves: 2, seed: S + 7 }) - 0.5) * 2;
/** Bajada rise (m) at x: zero west of the edge, `rise` at the frame edge, continuing past it for the apron. */
const bajadaRise = (x) => BAJADA.rise * Math.pow(clamp((x - (BAJADA_X0 - 60)) / (FRAME_MAX - (BAJADA_X0 - 60)), 0, 1.5), 1.6);

// ---------- Mounds (placed before anything else so the shrub lattice can keep clear of them) ----------

/** Banner-tail mounds in the mound field by dart throwing with a minimum spacing, away from the wash. Each {id (1-based), x, y, r, dh, entrances: [{x, y}]}. */
const MOUNDS = (() => {
  const rng = mulberry32(S + 10);
  const out = [];
  const M = DESERT.MOUND;
  for (let tries = 0; out.length < M.count && tries < 20000; tries++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * MOUND_FIELD.r;
    const x = MOUND_FIELD.cx + Math.cos(a) * d, y = MOUND_FIELD.cy + Math.sin(a) * d;
    if (!(x > FRAME_MIN + 30 && x < FRAME_MAX - 30 && y > FRAME_MIN + 30 && y < FRAME_MAX - 30)) continue;
    if (washDist(x, y) < WASH.half + DESERT.WASH_BANK_M + 20) continue;
    if (out.some((m) => Math.hypot(m.x - x, m.y - y) < MOUND_FIELD.spacingM)) continue;
    out.push({ x, y, r: lerp(M.r[0], M.r[1], rng()) });
  }
  return out.map((m, i) => {
    const rng2 = mulberry32(S + 11 + i);
    const n = M.entrances[0] + Math.floor(rng2() * (M.entrances[1] - M.entrances[0] + 1));
    const entrances = [];
    for (let k = 0; k < n; k++) { const a = rng2() * Math.PI * 2, d = Math.sqrt(rng2()) * m.r * 0.75; entrances.push({ x: m.x + Math.cos(a) * d, y: m.y + Math.sin(a) * d }); }
    return Object.freeze({ id: i + 1, x: m.x, y: m.y, r: m.r, dh: M.dh, entrances: Object.freeze(entrances) });
  });
})();

// ---------- Shrub lattices (creosote, mesquite and desert willow) ----------

const cellKey = (ix, iy) => (ix + 4096) * 8192 + (iy + 4096);
const TREE_CACHE = new Map(), BUSH_CACHE = new Map();

/** The mesquite or desert-willow of lattice cell (ix, iy), or null. Probability falls with distance from the wash; desert willow in the wash itself. */
function treeCell(ix, iy) {
  const key = cellKey(ix, iy);
  let c = TREE_CACHE.get(key);
  if (c !== undefined) return c;
  const C = DESERT.TREE_CELL_M;
  const x = (ix + 0.15 + 0.7 * hash2(ix, iy, S + 21)) * C, y = (iy + 0.15 + 0.7 * hash2(ix, iy, S + 22)) * C;
  const wd = washDist(x, y), wh = washHalf(y);
  const dens = wd < wh - 3 ? 0.25 : 0.015 + 0.7 * (1 - sstep(8, 110, wd - wh));
  c = null;
  if (hash2(ix, iy, S + 23) < dens && x < bajadaEdge(y) + 150) { // mesquite is rare on the high bajada
    const willow = wd < wh + 6 && hash2(ix, iy, S + 24) < 0.4;
    const [rLo, rHi] = willow ? DESERT.WILLOW_R_M : DESERT.MESQUITE_R_M, [hLo, hHi] = willow ? DESERT.WILLOW_H_M : DESERT.MESQUITE_H_M;
    c = { kind: willow ? 'desert_willow' : 'mesquite', x, y, r: lerp(rLo, rHi, hash2(ix, iy, S + 25)), h: lerp(hLo, hHi, hash2(ix, iy, S + 26)) };
    if (MOUNDS.some((m) => Math.hypot(m.x - x, m.y - y) < m.r + c.r + 1.5)) c = null;
  }
  TREE_CACHE.set(key, c);
  return c;
}

/** The creosote of lattice cell (ix, iy), or null. Dense on the flat, thin in the wash floor and on the bajada; clear of mounds and trees. */
function bushCell(ix, iy) {
  const key = cellKey(ix, iy);
  let c = BUSH_CACHE.get(key);
  if (c !== undefined) return c;
  const C = DESERT.BUSH_CELL_M;
  const x = (ix + 0.15 + 0.7 * hash2(ix, iy, S + 31)) * C, y = (iy + 0.15 + 0.7 * hash2(ix, iy, S + 32)) * C;
  const wd = washDist(x, y), wh = washHalf(y);
  let dens;
  if (wd < wh) dens = 0.1; // sandy wash floor
  else if (wd < wh + DESERT.WASH_BANK_M) dens = 0.4;
  else if (x > bajadaEdge(y)) dens = 0.3; // rocky bajada
  else dens = 0.52 + 0.4 * (fbm2(x, y, { scale: 180, octaves: 2, seed: S + 8 }) - 0.5);
  c = null;
  if (hash2(ix, iy, S + 33) < dens) {
    const r = lerp(DESERT.CREOSOTE_R_M[0], DESERT.CREOSOTE_R_M[1], hash2(ix, iy, S + 34));
    const ok = !MOUNDS.some((m) => Math.hypot(m.x - x, m.y - y) < m.r + r + 1.5);
    if (ok) {
      const TC = DESERT.TREE_CELL_M, tix = Math.floor(x / TC), tiy = Math.floor(y / TC);
      let hit = false;
      for (let j = -1; j <= 1 && !hit; j++) for (let i = -1; i <= 1 && !hit; i++) { const t = treeCell(tix + i, tiy + j); if (t && Math.hypot(t.x - x, t.y - y) < t.r + r) hit = true; }
      if (!hit) c = { kind: 'creosote', x, y, r, h: lerp(DESERT.CREOSOTE_H_M[0], DESERT.CREOSOTE_H_M[1], hash2(ix, iy, S + 35)) };
    }
  }
  BUSH_CACHE.set(key, c);
  return c;
}

/** Shrub canopy at (x, y): { bush 0..1, kind: 'tree' | 'shrub' | null, h (m) } from the nearest-canopy bush or tree. */
export function canopyAt(x, y) {
  let best = 0, kind = null, h = 0;
  const probe = (c) => {
    if (!c) return;
    const d = Math.hypot(x - c.x, y - c.y);
    if (d >= c.r) return;
    const w = clamp((1 - d / c.r) * 2, 0, 1);
    if (w > best) { best = w; kind = c.kind === 'creosote' ? 'shrub' : 'tree'; h = c.h; }
  };
  const BC = DESERT.BUSH_CELL_M, bix = Math.floor(x / BC), biy = Math.floor(y / BC);
  const reach = DESERT.CREOSOTE_R_M[1];
  const fx = x - bix * BC, fy = y - biy * BC;
  for (let j = (fy < reach ? -1 : 0); j <= (fy > BC - reach ? 1 : 0); j++) for (let i = (fx < reach ? -1 : 0); i <= (fx > BC - reach ? 1 : 0); i++) probe(bushCell(bix + i, biy + j));
  const TC = DESERT.TREE_CELL_M, tix = Math.floor(x / TC), tiy = Math.floor(y / TC);
  const treach = DESERT.MESQUITE_R_M[1];
  const tx = x - tix * TC, ty = y - tiy * TC;
  for (let j = (ty < treach ? -1 : 0); j <= (ty > TC - treach ? 1 : 0); j++) for (let i = (tx < treach ? -1 : 0); i <= (tx > TC - treach ? 1 : 0); i++) probe(treeCell(tix + i, tiy + j));
  return { bush: best, kind, h };
}

// ---------- Base sample (no shrubs, no placed features) ----------

function baseSample(x, y) {
  const wd = washDist(x, y), wh = washHalf(y);
  const edge = bajadaEdge(y);
  const trench = DESERT.WASH_DEPTH_M * (1 - sstep(wh * 0.6, wh + DESERT.WASH_BANK_M, wd));
  const dtm = DESERT.BASE_M + DESERT.FALL_N * y + bajadaRise(x)
    + DESERT.UNDULATE_M * 2 * (fbm2(x, y, { scale: 140, octaves: 3, seed: S + 2 }) - 0.5)
    + DESERT.MICRO_M * 2 * (fbm2(x, y, { scale: 8, octaves: 2, seed: S + 3 }) - 0.5)
    - trench;
  let habitat, cover, veg;
  if (wd < wh + DESERT.WASH_BANK_M) {
    habitat = H.WASH;
    if (wd < wh) { cover = Cover.COLONY_CLIPPED; veg = 0.04; } else { cover = Cover.SHORTGRASS; veg = 0.15; }
  } else if (x > edge) {
    habitat = H.BAJADA;
    if (fbm2(x, y, { scale: 40, octaves: 2, seed: S + 4 }) > DESERT.PAVEMENT_NOISE) { cover = Cover.ROCK; veg = 0.05; } else { cover = Cover.SHORTGRASS; veg = 0.1; }
  } else {
    habitat = H.FLAT;
    if (fbm2(x, y, { scale: 70, octaves: 2, seed: S + 5 }) > 0.7) { cover = Cover.MIXEDGRASS; veg = 0.2; } else { cover = Cover.SHORTGRASS; veg = 0.12; }
  }
  return { dtm, veg, cover, habitat };
}

// ---------- Placed features (hashed): mounds, burrows, rocks, perches ----------

let W = null;
function world() {
  if (W) return W;
  const rng = mulberry32(S + 40);
  const lim = FRAME_MAX - 30;
  const placed = []; // hashed features (they alter dtm and cover in sample())
  // Mounds (the 'burrow' refuge: a banner-tail mound with several burrow entrances)
  for (const m of MOUNDS) placed.push({ kind: 'krat_mound', x: m.x, y: m.y, r: m.r, profile: Profile.DOME, dh: m.dh, cover: Cover.MOUND, veg: 0.1, soft: 1.5, z: 3, refuge: true, moundId: m.id, entrances: m.entrances.map((e) => ({ ...e })) });
  // Rocks: mostly on the bajada
  const rock = (xLo, xHi) => {
    for (let tries = 0; tries < 200; tries++) {
      const x = lerp(xLo, xHi, rng()), y = (rng() * 2 - 1) * lim;
      if (washDist(x, y) < WASH.half + DESERT.WASH_BANK_M) continue;
      const r = 1.2 + rng() * 2.2;
      placed.push({ kind: 'rock', x, y, r, profile: Profile.DOME, dh: r * (0.1 + 0.12 * rng()), cover: Cover.ROCK, veg: 0.1, soft: 0.5, z: 1, refuge: true });
      return;
    }
  };
  for (let i = 0; i < DESERT.ROCKS.bajada; i++) rock(BAJADA_X0 + 20, FRAME_MAX - 8);
  for (let i = 0; i < DESERT.ROCKS.flat; i++) rock(FRAME_MIN + 8, BAJADA_X0 - 60);
  // Burrows: small mound features (pocket mice, squirrels, cactus mice)
  const burrow = (n, xOk) => {
    for (let made = 0, tries = 0; made < n && tries < 4000; tries++) {
      const x = (rng() * 2 - 1) * lim, y = (rng() * 2 - 1) * lim;
      if (!xOk(x, y)) continue;
      if (MOUNDS.some((m) => Math.hypot(m.x - x, m.y - y) < m.r + 2)) continue;
      placed.push({ kind: 'burrow', x, y, r: 0.7, profile: Profile.DOME, dh: 0.1, cover: Cover.MOUND, veg: 0.05, soft: 0.3, z: 3, refuge: true });
      made++;
    }
  };
  burrow(DESERT.BURROWS.flat, (x, y) => x < bajadaEdge(y) - 10 && washDist(x, y) > washHalf(y) + DESERT.WASH_BANK_M + 5 && canopyAt(x, y).bush > 0.3);
  burrow(DESERT.BURROWS.bajada, (x, y) => x > bajadaEdge(y) + 10);
  burrow(DESERT.BURROWS.wash, (x, y) => { const d = washDist(x, y), h = washHalf(y); return d > h && d < h + DESERT.WASH_BANK_M; });
  // Owl perches: saguaro on the low bajada, snags on the wash banks (the 'tree' refuge: SNAG)
  const perches = [];
  const perch = (kind, pred, h) => {
    for (let tries = 0; tries < 6000; tries++) {
      const x = (rng() * 2 - 1) * lim, y = (rng() * 2 - 1) * (lim - 60);
      if (!pred(x, y)) continue;
      if (perches.some((p) => Math.hypot(p.x - x, p.y - y) < 80)) continue;
      if (MOUNDS.some((m) => Math.hypot(m.x - x, m.y - y) < m.r + 3)) continue;
      const f = { kind, x, y, r: 1.3, profile: Profile.DOME, dh: 0, cover: Cover.SNAG, veg: h, soft: 0.3, z: 4, refuge: true };
      placed.push(f); perches.push(f);
      return;
    }
  };
  for (let i = 0; i < DESERT.PERCHES.saguaro; i++) perch('saguaro', (x, y) => x > BAJADA_X0 - 80 && x < BAJADA_X0 + 260, DESERT.SAGUARO_H_M);
  for (let i = 0; i < DESERT.PERCHES.snags; i++) perch('mesquite_snag', (x, y) => { const d = washDist(x, y), h = washHalf(y); return d > h && d < h + 40; }, 4);
  // Shrub features (listed for the map and the refuge index; sample() reads the lattices directly)
  const shrubs = [];
  const BC = DESERT.BUSH_CELL_M, TC = DESERT.TREE_CELL_M;
  for (let iy = Math.floor(FRAME_MIN / BC); iy <= Math.floor(FRAME_MAX / BC); iy++) for (let ix = Math.floor(FRAME_MIN / BC); ix <= Math.floor(FRAME_MAX / BC); ix++) {
    const c = bushCell(ix, iy);
    if (c && c.x > FRAME_MIN + 5 && c.x < FRAME_MAX - 5 && c.y > FRAME_MIN + 5 && c.y < FRAME_MAX - 5) shrubs.push({ kind: 'creosote', x: c.x, y: c.y, r: c.r, profile: Profile.DISC, dh: 0, cover: Cover.SHRUB, veg: c.h, soft: 1.5, z: 2, refuge: true });
  }
  for (let iy = Math.floor(FRAME_MIN / TC); iy <= Math.floor(FRAME_MAX / TC); iy++) for (let ix = Math.floor(FRAME_MIN / TC); ix <= Math.floor(FRAME_MAX / TC); ix++) {
    const c = treeCell(ix, iy);
    if (c && c.x > FRAME_MIN + 5 && c.x < FRAME_MAX - 5 && c.y > FRAME_MIN + 5 && c.y < FRAME_MAX - 5) shrubs.push({ kind: c.kind, x: c.x, y: c.y, r: c.r, profile: Profile.DISC, dh: 0, cover: Cover.RIPARIAN_TREE, veg: c.h, soft: 1.5, z: 2, refuge: true });
  }
  // Spatial hash of the placed features (10 m cells, as the Arctic)
  const HASH = 10, GN = Math.ceil((FRAME_MAX - FRAME_MIN) / HASH);
  const cells = new Array(GN * GN).fill(null);
  const ci = (v) => clamp(Math.floor((v - FRAME_MIN) / HASH), 0, GN - 1);
  for (const f of placed) {
    const e = { f, r2: f.r * f.r };
    for (let cy = ci(f.y - f.r); cy <= ci(f.y + f.r); cy++) for (let cx = ci(f.x - f.r); cx <= ci(f.x + f.r); cx++) (cells[cy * GN + cx] ||= []).push(e);
  }
  for (const c of cells) if (c) c.sort((a, b) => a.f.z - b.f.z);
  W = { placed, shrubs, perches, burrows: placed.filter((f) => f.kind === 'burrow'), cells, GN, HASH, features: [...placed, ...shrubs] };
  return W;
}

/** Merged sample at (x, y); see the header for the fields. */
export function sample(x, y) {
  const b = baseSample(x, y);
  let { dtm, veg, cover, habitat } = b;
  const t = canopyAt(x, y);
  let bush = t.bush, mound = 0;
  if (bush > 0) {
    veg = veg + (t.h - veg) * bush;
    if (bush >= 0.5) cover = t.kind === 'tree' ? Cover.RIPARIAN_TREE : Cover.SHRUB;
  }
  if (x >= FRAME_MIN && x < FRAME_MAX && y >= FRAME_MIN && y < FRAME_MAX) {
    const w = world();
    const list = w.cells[Math.floor((y - FRAME_MIN) / w.HASH) * w.GN + Math.floor((x - FRAME_MIN) / w.HASH)];
    if (list) {
      for (const e of list) {
        const dx = x - e.f.x, dy = y - e.f.y, d2 = dx * dx + dy * dy;
        if (d2 >= e.r2) continue;
        const f = e.f, d = Math.sqrt(d2);
        dtm += profileHeight(f.profile, d / f.r, f.dh);
        const wgt = f.soft ? clamp((f.r - d) / f.soft, 0, 1) : 1;
        if (f.veg !== undefined) veg = veg + (f.veg - veg) * wgt;
        if (wgt >= 0.5) {
          cover = f.cover;
          if (f.kind === 'krat_mound') { mound = f.moundId; bush = 0; }
        }
      }
    }
  }
  if (mound) habitat = H.MOUND;
  else if (habitat === H.FLAT && bush >= 0.35) habitat = H.BUSH;
  return { dtm, veg, cover, habitat, bush, mound };
}

/** All features: placed (mounds, rocks, burrows, perches) and shrubs (creosote, mesquite, desert willow). Mound features carry `entrances`. */
export const allFeatures = () => world().features.slice();
/** Banner-tail mounds {id, x, y, r, dh, entrances: [{x, y}]}. */
export const mounds = () => MOUNDS.map((m) => ({ ...m, entrances: m.entrances.map((e) => ({ ...e })) }));
/** Pocket-mouse and squirrel burrows {x, y, r}. */
export const burrows = () => world().burrows.map(({ x, y, r }) => ({ x, y, r }));
/** Owl perches {kind, x, y, r, h}: saguaro and mesquite snags. */
export const perches = () => world().perches.map(({ kind, x, y, r, veg }) => ({ kind, x, y, r, h: veg }));
/** Distance (m) from (x, y) to the wash centre line, and the floor half-width there. */
export const washAt = (x, y) => ({ dist: washDist(x, y), half: washHalf(y) });

/**
 * Pools: the desert has no free water, but sim.js and ui.js take POOLS[0] as the main pool and build access points around it, so an empty list crashes
 * them. This returns ONE dummy dry pool, 1 m across, in the far north-west corner on open flat (no animal visits it: THIRSTY is empty), as the river does.
 */
const POOLS = Object.freeze([{ x: FRAME_MIN + 15, y: FRAME_MAX - 15, r: 1 }]);
export const pools = () => POOLS.map((p) => ({ ...p }));

// ---------- Scripted predators ----------

// The scenario mound: the one nearest the centre of the mound field. A hungry and a sated diamondback lie on opposite sides, 2.5 m off its rim.
const SCEN = MOUNDS.reduce((a, m) => (Math.hypot(m.x - MOUND_FIELD.cx, m.y - MOUND_FIELD.cy) < Math.hypot(a.x - MOUND_FIELD.cx, a.y - MOUND_FIELD.cy) ? m : a), MOUNDS[0]);
/** Start and end points for scripted events (sim.js scenarios). Illustrative. */
export const SCRIPT = Object.freeze({
  // owl-pass (and the eagle-overflight remap): a great horned owl quartering in low over the mound field from the west
  owlPass: { from: [-900, 40], to: [SCEN.x, SCEN.y], alt: [FLY_ALT[ID.GH_OWL][0], FLY_ALT[ID.GH_OWL][1]], speed: 9 },
  // coyote-dusk: a desert coyote working in from the south-west toward the mound field
  coyoteIn: { from: [-700, -640], to: [SCEN.x, SCEN.y], speed: 3 },
  // snake-at-the-mound: the banner-tail mound and a hungry and a sated western diamondback at its east and west sides (the drum draws one, sends off the other)
  snakeAtMound: {
    mound: { id: SCEN.id, x: SCEN.x, y: SCEN.y, r: SCEN.r },
    hungry: { speciesId: ID.DIAMONDBACK, x: SCEN.x + SCEN.r + 2.5, y: SCEN.y, hunger: 0.9 },
    sated: { speciesId: ID.DIAMONDBACK, x: SCEN.x - SCEN.r - 2.5, y: SCEN.y, hunger: 0.1 },
  },
  // squirrel-flags: a rock squirrel on the low bajada with a pit viper and a gopher snake 5 m to either side (IR on vs off; pit viper vs heat-blind)
  squirrelFlags: {
    squirrel: { speciesId: ID.ROCK_SQUIRREL, x: BAJADA_X0 + 120, y: 120 },
    pitViper: { speciesId: ID.DIAMONDBACK, x: BAJADA_X0 + 120, y: 125 },
    gopher: { speciesId: ID.GOPHER_SNAKE, x: BAJADA_X0 + 120, y: 115 },
  },
});

// ---------- Spawns ----------

/**
 * Spawn the roster. Counts illustrative (about 275 animals, as the other biomes): see the report. Every spawn lies in a habitat HABITATS_OF allows for
 * its species (owls are placed on perches and exempt). Banner-tail krats sit on their mounds (one per mound for 40 of the 44); pocket mice and cactus mice
 * under shrubs and rock; Merriam's kangaroo rats and jackrabbits on the open flat; coveys in the wash; snakes within 12 m of a burrow, mound or shrub
 * (the ambush sites the sim then picks from); owls on perches (state 'perch', alt in PERCH_ALT). Returns {id, speciesId, x, y, state, alt}.
 */
export function spawnAll(seed = DEFAULT_SEED) {
  const w = world();
  const rng = mulberry32(seed + 61);
  const out = [];
  const count = {};
  const put = (sid, x, y, state = 'forage', alt = 0) => {
    const n = (count[sid] = (count[sid] ?? -1) + 1);
    out.push({ id: `de-${sid}-${n}`, speciesId: sid, x, y, state, alt });
  };
  const inFrame = (x, y) => x > FRAME_MIN + 5 && x < FRAME_MAX - 5 && y > FRAME_MIN + 5 && y < FRAME_MAX - 5;
  const ok = (sid, x, y, extra) => { if (!inFrame(x, y)) return false; const s = sample(x, y); return HABITATS_OF[sid].includes(s.habitat) && (!extra || extra(s, x, y)); };
  const scatter = (sid, n, extra) => { for (let made = 0, tries = 0; made < n && tries < n * 600; tries++) { const x = (rng() * 2 - 1) * (FRAME_MAX - 40), y = (rng() * 2 - 1) * (FRAME_MAX - 40); if (ok(sid, x, y, extra)) { put(sid, x, y); made++; } } };
  const around = (sid, n, cx, cy, r, extra) => { for (let made = 0, tries = 0; made < n && tries < n * 300; tries++) { const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * r, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d; if (ok(sid, x, y, extra)) { put(sid, x, y); made++; } } };
  const centre = (sid, extra) => { for (let tries = 0; tries < 4000; tries++) { const x = (rng() * 2 - 1) * (FRAME_MAX - 80), y = (rng() * 2 - 1) * (FRAME_MAX - 80); if (ok(sid, x, y, extra)) return [x, y]; } return null; };
  const near = (x, y, r) => w.burrows.some((b) => Math.hypot(b.x - x, b.y - y) < r) || MOUNDS.some((m) => Math.hypot(m.x - x, m.y - y) < m.r + r) || canopyAt(x, y).bush > 0.2;

  // Banner-tailed kangaroo rats: one per mound, at an entrance (40 of the mounds, chosen by a seeded shuffle)
  const order = MOUNDS.map((m, i) => [rng(), i]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
  for (const i of order.slice(0, 40)) { const m = MOUNDS[i]; const e = m.entrances[0]; put(ID.BANNER_KRAT, e.x, e.y); }
  scatter(ID.MERRIAM_KRAT, 44, (s) => s.bush < 0.6); // open flat and the edges of shrubs
  scatter(ID.DESERT_POCKET, 40, (s) => s.bush >= 0.35); // under shrubs
  scatter(ID.BAILEY_POCKET, 14);
  scatter(ID.CACTUS_MOUSE, 24);
  scatter(ID.ROCK_SQUIRREL, 10);
  scatter(ID.ANTELOPE_SQUIRREL, 16);
  scatter(ID.JACKRABBIT, 8);
  scatter(ID.COTTONTAIL, 12, (s) => s.bush >= 0.35 || s.habitat === H.WASH);
  for (let g = 0; g < 3; g++) { const c = centre(ID.QUAIL, (s) => s.habitat === H.WASH); if (c) around(ID.QUAIL, 10, c[0], c[1], 14); } // three coveys of ten in the wash thickets
  scatter(ID.ROADRUNNER, 3);
  // Snakes: at the ambush sites (a burrow, a mound edge or a shrub)
  scatter(ID.DIAMONDBACK, 6, (s, x, y) => near(x, y, 8));
  scatter(ID.MOJAVE, 5, (s, x, y) => near(x, y, 12));
  scatter(ID.SIDEWINDER, 6, (s, x, y) => near(x, y, 12));
  scatter(ID.GOPHER_SNAKE, 5, (s, x, y) => near(x, y, 12));
  // Owls on perches (the saguaro for great horned owls, the wash snags for barn owls; fall back to any perch)
  const sag = w.perches.filter((p) => p.kind === 'saguaro'), snag = w.perches.filter((p) => p.kind !== 'saguaro');
  const altMid = (id) => (PERCH_ALT[id][0] + PERCH_ALT[id][1]) / 2;
  for (let i = 0; i < 2; i++) { const p = (sag.length ? sag : w.perches)[i % Math.max(1, (sag.length ? sag : w.perches).length)]; put(ID.GH_OWL, p.x, p.y, 'perch', altMid(ID.GH_OWL)); }
  for (let i = 0; i < 2; i++) { const p = (snag.length ? snag : w.perches)[i % Math.max(1, (snag.length ? snag : w.perches).length)]; put(ID.BARN_OWL, p.x + 1, p.y + 1, 'perch', altMid(ID.BARN_OWL)); }
  // Mammal hunters
  scatter(ID.COYOTE, 3);
  scatter(ID.KIT_FOX, 3, (s, x, y) => Math.hypot(x - MOUND_FIELD.cx, y - MOUND_FIELD.cy) < MOUND_FIELD.r + 250); // den near the mound field
  scatter(ID.BOBCAT, 2);
  return out;
}
