// Top End savanna biome: a synthetic Kakadu-type eucalypt savanna (docs/TOPEND-PLAN.md §4 and §8b; no real coordinates, every placement illustrative).
// Procedural, deterministic, pure (no DOM, no import of fire.js). Same shape as src/mangrove/terrain.js.
// sample(x, y) -> { dtm, veg, cover, habitat, burn, burntAgeS, coverFrac }, the plains contract plus the fire fields:
//   dtm        ground elevation (m): gentle broad relief, the sandstone rise higher, the creek incised a couple of metres, the track a little raised;
//   veg        vegetation height above the ground (m): cured annual sorghum 1.2-2 m (woodland understorey, open grassland), spinifex ~0.6 m, thicket 2.5 m,
//              paperbark and monsoon forest canopy 12-14 m, bare ground 0. MULTIPLIED by the live fire's coverFactor(x, y) (1 unburnt, ~0.05 just burnt);
//   cover      existing Cover values only: cured grass TALLGRASS_SWALE, thicket SHRUB, spinifex MIXEDGRASS, bare sandstone ROCK, paperbark and monsoon canopy
//              RIPARIAN_TREE, dry creek sand and the track SHORTGRASS, creek pools WATER. Where the live fire has burnt the grass or understorey off
//              (coverFactor < BURN_OPEN) a grass, spinifex or thicket cell reads COLONY_CLIPPED (open ground): the sim's refuge and sight rules see an open cell;
//   coverFrac  ground-cover density 0..1 (habitat base times coverFactor): the number forage.js and the cat's capture success (CAT_SUCCESS open 70%, cover
//              17%) read; `cover` is an enum and cannot be multiplied, so the multiplication lives in veg and coverFrac;
//   habitat    Habitat.* from ids.js (static: it does not change with the fire);
//   burn       Burn.* from the live fire (Burn.UNBURNT with no fire source), burntAgeS seconds since the cell burnt (Infinity if never or no fire).
// Layout (ids.js LAYOUT, +y north): eucalypt woodland over tall grass everywhere except the open grassland (NE disc), the sandstone rise (NW disc),
// the monsoon-forest patch (SE disc), the seasonal creek x = creekCenterX(y) (half-width 6 m, dry sand bed with four permanent pools) and the graded
// track (y = -620, half-width 3 m); disc edges wobbled by up to ~40 m. Every field is analytic, so sample() works on the whole apron.
// The live fire is injected with setFireSource(fire | null); reset it with setFireSource(null) before another sim's spawnAll.
import { Cover, FRAME_MIN, FRAME_MAX, Profile, fbm2, mulberry32, hash2, DEFAULT_SEED } from '../contracts.js';
import { ID, Habitat, Burn, LAYOUT, creekCenterX, FRAME_HALF_M } from './ids.js';
import { HOME_R } from './tables.js';

export { HOME_R };

export const TOPEND = Object.freeze({
  RELIEF_M: 4, // illustrative: broad relief amplitude (+-)
  ROCK_RISE_M: 14, // illustrative: height of the sandstone rise over the plain
  CREEK_CUT_M: 2.5, // illustrative: incision of the creek bed
  CREEK_BANK_M: 14, // illustrative: bank slope width outside the channel half-width
  EDGE_WOBBLE_M: 40, // illustrative: how far a habitat edge wanders
  BURN_OPEN: 0.4, // illustrative: below this coverFactor a grass, spinifex or thicket cell reads as open ground
  PAPERBARK_M: 22, // illustrative: paperbark fringe either side of the creek
  POOLS: [{ y: 380, r: 12 }, { y: 120, r: 14 }, { y: -150, r: 10 }, { y: -430, r: 12 }], // illustrative: permanent creek pools (water in the dry season)
  BURROWS: 150, ROCK_CRACKS: 60, BOULDERS: 40, TREES: 130, HOLLOWS: 16, // illustrative counts
});
const T = TOPEND;
const H = Habitat;
const { ROCK, MONSOON, CREEK, TRACK, GRASSLAND } = LAYOUT;
const S = DEFAULT_SEED + 3000; // illustrative: seed offset for the Top End fields
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- The live fire (injected; terrain never imports fire.js) ----------

let fire = null;
/** Hand the sampler the live fire (any object with coverFactor, stateAt, burntAgeAt) or null for no fire. Module-level: reset with null before another sim. */
export function setFireSource(f) { fire = f && typeof f.coverFactor === 'function' ? f : null; }

// ---------- Habitat, elevation, fuel ----------

const wob = (x, y, k) => T.EDGE_WOBBLE_M * 2 * (fbm2(x, y, { scale: 160, octaves: 2, seed: S + k }) - 0.5);
/** Perpendicular-ish distance to the creek centre line (slope-scaled) and the track. */
const creekDist = (x, y) => {
  const s = (CREEK.amp / CREEK.wave) * Math.cos(y / CREEK.wave);
  return Math.abs(x - creekCenterX(y)) / Math.sqrt(1 + s * s);
};
const POOLS = Object.freeze(T.POOLS.map((p) => Object.freeze({ x: creekCenterX(p.y), y: p.y, r: p.r })));
const inPool = (x, y) => POOLS.some((p) => Math.hypot(x - p.x, y - p.y) < p.r);

/** Habitat at (x, y): creek and track win, then the monsoon patch, the sandstone rise, the grassland, else eucalypt woodland. */
export function habitatAt(x, y) {
  if (inPool(x, y) || creekDist(x, y) < CREEK.half) return H.CREEK;
  if (Math.abs(y - TRACK.y) < TRACK.half) return H.TRACK;
  if (Math.hypot(x - MONSOON.cx, y - MONSOON.cy) < MONSOON.r + wob(x, y, 1)) return H.MONSOON;
  if (Math.hypot(x - ROCK.cx, y - ROCK.cy) < ROCK.r + wob(x, y, 2)) return H.ROCK;
  if (Math.hypot(x - GRASSLAND.cx, y - GRASSLAND.cy) < GRASSLAND.r + wob(x, y, 3)) return H.GRASSLAND;
  return H.WOODLAND;
}

/** Ground elevation (m): broad relief, the rise, the incised creek, the monsoon spring hollow, the raised track. */
export function elevAt(x, y) {
  const broad = 20 + T.RELIEF_M * 2 * (fbm2(x, y, { scale: 420, octaves: 3, seed: S + 4 }) - 0.5)
    + 0.4 * 2 * (fbm2(x, y, { scale: 30, octaves: 2, seed: S + 5 }) - 0.5);
  const rise = T.ROCK_RISE_M * (1 - sstep(ROCK.r * 0.55, ROCK.r * 1.15, Math.hypot(x - ROCK.cx, y - ROCK.cy)));
  const spring = 1.2 * (1 - sstep(0, MONSOON.r, Math.hypot(x - MONSOON.cx, y - MONSOON.cy)));
  const cut = T.CREEK_CUT_M * (1 - sstep(CREEK.half * 0.6, CREEK.half + T.CREEK_BANK_M, creekDist(x, y)));
  const track = Math.abs(y - TRACK.y) < TRACK.half + 2 ? 0.3 : 0;
  return broad + rise - spring - cut + track;
}

/** Fuel 0..1 by habitat: grassland highest, woodland high (patchy, reduced in the paperbark fringe), sandstone spinifex patchy medium, the rest 0. */
export function fuelAt(x, y) {
  const h = habitatAt(x, y);
  if (h === H.GRASSLAND) return 0.95;
  if (h === H.WOODLAND) {
    const n = fbm2(x, y, { scale: 60, octaves: 2, seed: S + 6 });
    const near = creekDist(x, y) < T.PAPERBARK_M ? 0.6 : 1; // moister under the paperbarks
    return clamp((0.65 + 0.3 * n) * near, 0.05, 0.95);
  }
  if (h === H.ROCK) {
    const n = fbm2(x, y, { scale: 22, octaves: 2, seed: S + 7 });
    return n > 0.45 ? clamp(0.25 + 0.5 * (n - 0.45) * 2, 0, 0.55) : 0; // spinifex hummocks between bare rock
  }
  return 0; // monsoon forest, creek, track
}
export const burnableAt = (x, y) => fuelAt(x, y) > 0;

const BASE_FRAC = { [H.GRASSLAND]: 0.95, [H.WOODLAND]: 0.8, [H.ROCK]: 0.35, [H.MONSOON]: 1, [H.CREEK]: 0.05, [H.TRACK]: 0 };
const OPENABLE = new Set([Cover.TALLGRASS_SWALE, Cover.MIXEDGRASS, Cover.SHRUB]);

/** Merged sample at (x, y); see the header for the fields. */
export function sample(x, y) {
  const habitat = habitatAt(x, y);
  const dtm = elevAt(x, y);
  let veg = 0, cover = Cover.SHORTGRASS;
  switch (habitat) {
    case H.GRASSLAND: cover = Cover.TALLGRASS_SWALE; veg = 2.0 * (0.85 + 0.3 * fbm2(x, y, { scale: 40, octaves: 2, seed: S + 8 })); break;
    case H.WOODLAND: {
      const n = fbm2(x, y, { scale: 55, octaves: 2, seed: S + 9 });
      if (creekDist(x, y) < T.PAPERBARK_M) { cover = Cover.RIPARIAN_TREE; veg = 12 * (0.8 + 0.4 * n); } // paperbark fringe
      else if (n > 0.7) { cover = Cover.SHRUB; veg = 2.5; } // thicket patch
      else { cover = Cover.TALLGRASS_SWALE; veg = 1.5 * (0.8 + 0.4 * fbm2(x, y, { scale: 30, octaves: 2, seed: S + 10 })); }
      break;
    }
    case H.ROCK:
      if (fbm2(x, y, { scale: 22, octaves: 2, seed: S + 7 }) > 0.45) { cover = Cover.MIXEDGRASS; veg = 0.6; } else { cover = Cover.ROCK; veg = 0; }
      break;
    case H.MONSOON: cover = Cover.RIPARIAN_TREE; veg = 14 * (0.85 + 0.3 * fbm2(x, y, { scale: 25, octaves: 2, seed: S + 11 })); break;
    case H.CREEK: cover = inPool(x, y) ? Cover.WATER : Cover.SHORTGRASS; break;
    default: cover = Cover.SHORTGRASS; // track
  }
  let coverFrac = BASE_FRAC[habitat] ?? 0;
  if (cover === Cover.ROCK) coverFrac = 0;
  let burn = Burn.UNBURNT, burntAgeS = Infinity;
  if (fire) {
    const f = fire.coverFactor(x, y);
    veg *= f; coverFrac *= f;
    if (f < T.BURN_OPEN && OPENABLE.has(cover)) cover = Cover.COLONY_CLIPPED;
    burn = fire.stateAt(x, y); burntAgeS = fire.burntAgeAt(x, y);
  }
  return { dtm, veg, cover, habitat, burn, burntAgeS, coverFrac };
}

// ---------- Placed features (hashed): burrows, rock cracks, boulders, trees, hollows, pools ----------

/** Perch and flight heights above the local ground (m). Illustrative. */
export const PERCH_ALT = Object.freeze({ [ID.BROWN_FALCON]: [6, 12], [ID.KOOKABURRA]: [4, 9], [ID.FRIARBIRD]: [5, 10], [ID.BLACK_KITE]: [8, 14], [ID.WHISTLING_KITE]: [8, 14] });
export const FLY_ALT = Object.freeze({ [ID.BLACK_KITE]: [30, 80], [ID.WHISTLING_KITE]: [30, 80], [ID.BROWN_FALCON]: [15, 50], [ID.WEDGE_TAIL]: [60, 150] });

let W = null;
function world() {
  if (W) return W;
  const rng = mulberry32(S + 20);
  const features = [], burrows = [], rockCracks = [], trees = [], hollows = [];
  const inFrame = (x, y, m = 20) => x > FRAME_MIN + m && x < FRAME_MAX - m && y > FRAME_MIN + m && y < FRAME_MAX - m;
  const spot = (habs, minSpacing, mine, extra = () => true, tries = 4000) => {
    for (let t = 0; t < tries; t++) {
      const x = FRAME_MIN + 40 + rng() * (FRAME_MAX - FRAME_MIN - 80), y = FRAME_MIN + 40 + rng() * (FRAME_MAX - FRAME_MIN - 80);
      if (!inFrame(x, y) || !habs.includes(habitatAt(x, y)) || !extra(x, y)) continue;
      if (creekDist(x, y) < CREEK.half + 6 || Math.abs(y - TRACK.y) < TRACK.half + 6) continue;
      if (minSpacing && mine.some((b) => Math.hypot(b.x - x, b.y - y) < minSpacing)) continue;
      return [x, y];
    }
    return null;
  };
  for (let i = 0; i < T.BURROWS; i++) {
    const p = spot([H.WOODLAND, H.GRASSLAND], 6, burrows); if (!p) break;
    const b = { x: p[0], y: p[1], r: 0.6, kind: 'burrow' };
    burrows.push(b);
    features.push({ kind: 'burrow', x: b.x, y: b.y, r: b.r, profile: Profile.DOME, dh: 0.05, cover: Cover.MOUND, veg: 0.05, soft: 0.2, z: 3, refuge: true });
  }
  for (let i = 0; i < T.ROCK_CRACKS; i++) {
    const p = spot([H.ROCK], 5, rockCracks); if (!p) break;
    const b = { x: p[0], y: p[1], r: 0.7, kind: 'rock' };
    rockCracks.push(b);
    features.push({ kind: 'rock_crack', x: b.x, y: b.y, r: b.r, profile: Profile.DISC, dh: 0, cover: Cover.MOUND, veg: 0, soft: 0.2, z: 3, refuge: true });
  }
  const boulders = [];
  for (let i = 0; i < T.BOULDERS; i++) {
    const p = spot([H.ROCK], 8, boulders); if (!p) break;
    const b = { x: p[0], y: p[1] }; boulders.push(b);
    features.push({ kind: 'boulder', x: b.x, y: b.y, r: 2 + rng() * 2.5, profile: Profile.DOME, dh: 1 + rng() * 1.5, cover: Cover.ROCK, veg: 0, soft: 0.3, z: 2, refuge: false });
  }
  for (let i = 0; i < T.TREES; i++) {
    const p = spot([H.WOODLAND, H.ROCK], 15, trees, (x, y) => habitatAt(x, y) !== H.ROCK || rng() < 0.25); if (!p) break;
    const b = { x: p[0], y: p[1], r: 1.2, kind: 'tree' }; trees.push(b);
    features.push({ kind: 'tree', x: b.x, y: b.y, r: b.r, profile: Profile.DISC, dh: 0, cover: Cover.RIPARIAN_TREE, veg: 9 + rng() * 5, soft: 0.5, z: 2, refuge: true });
  }
  for (let i = 0; i < T.HOLLOWS; i++) {
    const p = spot([H.WOODLAND], 25, hollows); if (!p) break;
    const b = { x: p[0], y: p[1], r: 0.8, kind: 'hollow' }; hollows.push(b);
    features.push({ kind: 'hollow', x: b.x, y: b.y, r: b.r, profile: Profile.DISC, dh: 0, cover: Cover.SNAG, veg: 5 + rng() * 3, soft: 0.3, z: 4, refuge: true });
  }
  for (const p of POOLS) features.push({ kind: 'pool', x: p.x, y: p.y, r: p.r, profile: Profile.DISC, dh: 0, cover: Cover.WATER, soft: 0, z: 1, refuge: false });
  W = { features, burrows, rockCracks, trees, hollows };
  return W;
}

// ---------- Termite mounds: one deterministic list shared by the look (scene.js) and the sim (refuges, TOP-1) ----------

/** Cap on the mound list (the look's instance budget). */
export const MOUND_CAP = 700;
/**
 * Termite mounds [{ x, y, h, r, u }]: the tall cathedral mounds of the woodland and grassland, one per about 60 m cell with probability 0.35, 1.5-4.5 m high. Deterministic (hash2 only).
 * `habOf(x, y)` is the habitat reader (the sim passes habitatAt; the look passes its sampler's habitat, which is the same function), so the same seeds give the same mounds everywhere.
 */
export function termiteMounds(habOf = habitatAt, cap = MOUND_CAP) {
  const out = [], C = 60, N = Math.floor(FRAME_HALF_M / C);
  for (let iy = -N; iy < N; iy++) for (let ix = -N; ix < N; ix++) {
    if (hash2(ix, iy, 621) > 0.35) continue;
    const x = (ix + 0.1 + 0.8 * hash2(ix, iy, 622)) * C, y = (iy + 0.1 + 0.8 * hash2(ix, iy, 623)) * C;
    const hab = habOf(x, y);
    if (hab !== H.WOODLAND && hab !== H.GRASSLAND) continue;
    if (Math.abs(x - creekCenterX(y)) < 14 || Math.abs(y - TRACK.y) < 8) continue;
    const u = hash2(ix, iy, 624), h = 1.5 + 3 * u * u + (hab === H.GRASSLAND ? 0 : 0.4);
    out.push({ x, y, h, r: 0.5 + 0.22 * h, u });
    if (out.length >= cap) return out;
  }
  return out;
}
let MOUNDS = null;
/** The sim's mound list (termiteMounds with the terrain's own habitat), cached. */
export const moundList = () => MOUNDS || (MOUNDS = termiteMounds(habitatAt));

/** All placed features (burrows and rock cracks cover MOUND, trees RIPARIAN_TREE, hollows SNAG, boulders ROCK, pools WATER); `refuge: true` marks the refuge index entries. */
export const allFeatures = () => world().features.slice();
/** Refuges {x, y, kind: 'burrow' | 'rock' | 'tree' | 'hollow' | 'mound'}: burrows in woodland and grass, rock cracks on the sandstone, trunks for the frillnecks, hollows for quolls. */
export function refuges() {
  const w = world();
  return [
    ...w.burrows.map(({ x, y }) => ({ x, y, kind: 'burrow' })), ...w.rockCracks.map(({ x, y }) => ({ x, y, kind: 'rock' })),
    ...w.trees.map(({ x, y }) => ({ x, y, kind: 'tree' })), ...w.hollows.map(({ x, y }) => ({ x, y, kind: 'hollow' })),
    ...moundList().map(({ x, y }) => ({ x, y, kind: 'mound' })), // TOP-1: the termite mounds (the lizards' fire refuge); the other kinds' lookups skip it
  ];
}
/** Creek pools {x, y, r}: the dry-season water. The sim and ui take pools()[0] as the main pool. */
export const pools = () => POOLS.map((p) => ({ ...p }));
export { POOLS };

// ---------- Landmarks, scripted anchors, territories ----------

/** Landmark centres for the 2-D map and the #lm links (keys as the shared LABELS.landmarks: colony, pool, breaks). `mpp` is metres per pixel. */
export const LANDMARK_SPOTS = Object.freeze({
  colony: { x: GRASSLAND.cx, y: GRASSLAND.cy, mpp: 1.0, label: 'Open grassland' },
  pool: { x: POOLS[1].x, y: POOLS[1].y, mpp: 0.8, label: 'Creek pool' },
  breaks: { x: ROCK.cx, y: ROCK.cy, mpp: 1.2, label: 'Sandstone rise' },
});
/** Scenario anchors (illustrative): the early-dry ignition line along the track, the late-dry ignition in the south-west woodland, the old scar, the overflight and the dusk walk. */
export const SCRIPT = Object.freeze({
  igniteEarly: { x0: -700, y0: TRACK.y + 14, x1: 700, y1: TRACK.y + 14 }, // lit just north of the track (the track cells themselves are a break)
  igniteLate: { x: -250, y: -880 }, // south-west of centre, west of the creek: the head runs across open woodland (release review R1); spotting carries it over the track
  oldScar: { cx: -650, cy: -150, r: 230, ageS: 20 * 86400 },
  eaglePass: { from: [-900, GRASSLAND.cy], to: [GRASSLAND.cx, GRASSLAND.cy], alt: FLY_ALT[ID.WEDGE_TAIL], speed: 14 },
  groundIn: { from: [GRASSLAND.cx - 260, GRASSLAND.cy - 200], to: [GRASSLAND.cx, GRASSLAND.cy], speed: 1.5 },
});

// ---------- Spawns ----------

/** Allowed habitats per species (spawn and tests). Burrowers and ground animals in woodland and grass; rock dwellers on the rise; nobody on the creek or track. */
export const SPAWN_HABITATS = Object.freeze({
  [ID.PALE_RAT]: [H.GRASSLAND, H.WOODLAND], [ID.DELICATE_MOUSE]: [H.WOODLAND, H.GRASSLAND, H.ROCK], [ID.MELOMYS]: [H.GRASSLAND, H.WOODLAND],
  [ID.BANDICOOT]: [H.WOODLAND, H.GRASSLAND], [ID.QUOLL]: [H.ROCK, H.WOODLAND], [ID.FRILLNECK]: [H.WOODLAND],
  [ID.WALLABY]: [H.GRASSLAND, H.WOODLAND], [ID.WALLAROO]: [H.WOODLAND, H.ROCK], [ID.PIGEON]: [H.WOODLAND, H.GRASSLAND, H.ROCK],
  [ID.CURLEW]: [H.WOODLAND], [ID.QUAIL]: [H.GRASSLAND], [ID.MAGPIE_LARK]: [H.WOODLAND, H.GRASSLAND], [ID.FRIARBIRD]: [H.WOODLAND],
  [ID.KOOKABURRA]: [H.WOODLAND], [ID.BLACK_KITE]: null, [ID.WHISTLING_KITE]: null, [ID.BROWN_FALCON]: [H.WOODLAND], [ID.WEDGE_TAIL]: null,
  [ID.DINGO]: [H.WOODLAND, H.GRASSLAND], [ID.CAT]: [H.WOODLAND], [ID.KING_BROWN]: [H.WOODLAND, H.GRASSLAND], [ID.GOANNA]: [H.WOODLAND, H.GRASSLAND],
}); // null = airborne, anywhere in the frame

/**
 * Spawn the roster (22 species, about 120 animals; illustrative counts: many rodents, a few raptors, 2 dingoes, 3 cats). Every spawn is inside the frame,
 * in its SPAWN_HABITATS and not in a creek pool. Birds that perch start 'perch' on a tree with alt from PERCH_ALT; kites, the eagle and the falcon's
 * circling mates start 'idle' on the wing with alt from FLY_ALT. Returns {id, speciesId, x, y, state, alt}. Spawns ignore the live fire (spawn with
 * setFireSource(null)): they depend only on the seed.
 */
export function spawnAll(seed = DEFAULT_SEED) {
  const w = world();
  const rng = mulberry32(seed + 83);
  const out = [], count = {};
  const mid = (r) => (r[0] + r[1]) / 2;
  const put = (sid, x, y, state = 'forage', alt = 0) => {
    if (!(x > FRAME_MIN + 5 && x < FRAME_MAX - 5 && y > FRAME_MIN + 5 && y < FRAME_MAX - 5)) return false;
    const h = habitatAt(x, y), allowed = SPAWN_HABITATS[sid];
    if (allowed && !allowed.includes(h)) return false;
    if (!allowed && (h === H.CREEK && inPool(x, y))) return false;
    const n = (count[sid] = (count[sid] ?? -1) + 1);
    out.push({ id: `te-${sid}-${n}`, speciesId: sid, x, y, state, alt });
    return true;
  };
  const anyPoint = (habs) => {
    for (let t = 0; t < 4000; t++) {
      const x = FRAME_MIN + 40 + rng() * (FRAME_MAX - FRAME_MIN - 80), y = FRAME_MIN + 40 + rng() * (FRAME_MAX - FRAME_MIN - 80);
      if (!habs || habs.includes(habitatAt(x, y))) return [x, y];
    }
    return null;
  };
  const scatter = (sid, n, state, altFn) => {
    for (let made = 0, k = 0; made < n && k < n * 40; k++) { const p = anyPoint(SPAWN_HABITATS[sid]); if (p && put(sid, p[0], p[1], state, altFn ? altFn() : 0)) made++; }
  };
  const group = (sid, n, r) => {
    const c = anyPoint(SPAWN_HABITATS[sid]); if (!c) return;
    for (let made = 0, k = 0; made < n && k < n * 60; k++) { const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * r; if (put(sid, c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d)) made++; }
  };
  const near = (list, n, sid, state, altRange, offset = 0) => { for (let i = 0; i < n && list.length; i++) { const t = list[(i * 5 + offset) % list.length]; put(sid, t.x + (rng() - 0.5) * 2, t.y + (rng() - 0.5) * 2, state, altRange ? mid(altRange) : 0); } };
  // Burrowers on their burrows (woodland and grass), a few mice on the rise
  near(w.burrows, 14, ID.PALE_RAT); near(w.burrows, 10, ID.DELICATE_MOUSE, 'forage', null, 2); near(w.burrows, 5, ID.BANDICOOT, 'forage', null, 4);
  scatter(ID.DELICATE_MOUSE, 2); scatter(ID.MELOMYS, 8);
  // Quolls at rock cracks and hollows; frillnecks on trunks
  near(w.rockCracks, 3, ID.QUOLL); near(w.hollows, 1, ID.QUOLL);
  near(w.trees, 6, ID.FRILLNECK, 'forage', null, 1);
  // Grazers in groups; ground birds
  group(ID.WALLABY, 5, 25); group(ID.WALLABY, 4, 25); group(ID.WALLABY, 3, 20); group(ID.WALLAROO, 4, 30); group(ID.WALLAROO, 3, 30);
  scatter(ID.PIGEON, 6); scatter(ID.CURLEW, 3); group(ID.QUAIL, 6, 8); group(ID.QUAIL, 4, 8); scatter(ID.MAGPIE_LARK, 4);
  // Perchers: friarbirds, kookaburras and falcons on trees
  near(w.trees, 4, ID.FRIARBIRD, 'perch', PERCH_ALT[ID.FRIARBIRD], 3); near(w.trees, 3, ID.KOOKABURRA, 'perch', PERCH_ALT[ID.KOOKABURRA], 8);
  near(w.trees, 2, ID.BROWN_FALCON, 'perch', PERCH_ALT[ID.BROWN_FALCON], 11);
  // Raptors on the wing
  for (const [sid, n] of [[ID.BLACK_KITE, 4], [ID.WHISTLING_KITE, 2], [ID.WEDGE_TAIL, 1]]) {
    for (let made = 0, k = 0; made < n && k < 200; k++) { const p = anyPoint(null); if (p && put(sid, p[0], p[1], 'idle', mid(FLY_ALT[sid]))) made++; }
  }
  // Ground predators
  scatter(ID.DINGO, 2); scatter(ID.CAT, 3); scatter(ID.KING_BROWN, 2); scatter(ID.GOANNA, 3);
  return out;
}

/** Home territories {speciesId, x, y, r} of the predators in the default spawn (r = HOME_R); the cat's and dingo's centres the scar logic can start from. */
export const territories = () => spawnAll(DEFAULT_SEED).filter((a) => [ID.DINGO, ID.CAT, ID.GOANNA, ID.KING_BROWN].includes(a.speciesId)).map((a) => ({ speciesId: a.speciesId, x: a.x, y: a.y, r: HOME_R[a.speciesId] }));
