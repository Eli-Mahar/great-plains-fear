// Mangrove delta biome: a synthetic north-Queensland mudflat-and-mangrove delta (docs/MANGROVE-PLAN.md §4 and §8b; no real coordinates, every placement
// illustrative). Procedural, deterministic, pure (no DOM). Same shape as src/river/terrain.js and src/desert/terrain.js.
// sample(x, y) -> { dtm, veg, cover, habitat, elev, depth, rootH }, obeying the ids.js contract:
//   dtm      the ground (bed) elevation (m above LAT) at the point, the same as `elev`; the water surface is the tide height (depthFrom below);
//   elev     ground elevation (m above the lowest astronomical tide): LAYOUT.BANDS elevations blended smoothly between band centres, plus small deterministic
//            noise, with the tidal creeks and the western fork cut down to LAYOUT.CREEK.bedElev (banks sloped over a few metres);
//   depth    max(0, tide height - elev): 0 on exposed ground. The tide height comes from the module-level tide clock (setTideClock); the default is a local
//            M2 cosine at hour 0 and TIDE.START_SPRING, replaced when the wiring hands over tide.js (see `depthFrom`);
//   habitat  Habitat.* from ids.js (static: it does not change with the tide; the creek channels win over the band they cross);
//   veg      canopy height above the ground (m): Avicennia fringe ~4, Rhizophora ~9, Ceriops ~2.5, flats ~0;
//   rootH    height of the root tangle (m): the cover mangrove roots give (pneumatophores ~0.35, stilt roots ~1.4), 0 on the flats and the pan;
//   cover    existing Cover values only: flats COLONY_CLIPPED, salt pan SHORTGRASS (crust) and MIXEDGRASS (succulents), mangrove canopy RIPARIAN_TREE,
//            Ceriops and thicket gaps SHRUB, burrow aprons MOUND (features only), perch snags SNAG. Cover.WATER where the bay, a creek or a FLOODED FLAT or
//            pan (depth > WET_DEPTH_M) is: this is tide-dependent for the flats; the mangrove stands keep their vegetation cover when flooded (trunks and
//            roots still stand in the water).
// Layout in frame metres (x east, y north; +y is the bay), all from ids.js LAYOUT: bands by y (`yFrom` is the landward edge of each band, so the sand flat
// spans y 520..760, the mud flat 120..520, the fringe 20..120, the forest -380..20, the back mangroves -700..-380, the salt pan below), band edges wobbled
// by up to 30 m; the main creek x = 160 + 120 sin(y/260) from the sand flat to its head at y = -760, half-width 45 m at the mouth narrowing to 8 m at the
// head; a western fork (x = -320 + 90 sin(y/200), half 10 m, from y = -120 to -650) joined to the main creek by a straight 10 m-half connector along
// y = -120 (the layout gives no joining geometry, so the fork is reached from the main creek by this cross-channel; illustrative).
// Every field is analytic, so sample() works on the whole apron.
import { Cover, FRAME_MIN, FRAME_MAX, Profile, fbm2, hash2, mulberry32, DEFAULT_SEED } from '../contracts.js';
import { tideHeight } from './tide.js';
import { ID, Habitat, LAYOUT, TIDE, Medium, MEDIUM_OF, canBeAt, creekCenterX, forkCenterX, WET_DEPTH_M, WADE_DEPTH_M } from './ids.js';

export const MANGROVE = Object.freeze({
  ELEV_NOISE_M: 0.12, // illustrative: broad relief amplitude (+-)
  ELEV_MICRO_M: 0.04, // illustrative: 12 m-scale roughness (+-)
  BAND_WOBBLE_M: 30, // illustrative: how far a band edge wanders in y
  CREEK_BANK_M: 7, // illustrative: bank slope width outside the channel half-width
  CREEK_MOUTH_Y: 520, // illustrative: y where the channel reaches its mouth half-width (the sand flat's landward edge)
  CREEK_END_Y: 770, // illustrative: the channel ends in the bay (ground there is already below the bed)
  FRINGE: Object.freeze({ canopy: 4, rootH: 0.35, gap: 0.64 }), // Avicennia; gap = noise above which the canopy opens
  FOREST: Object.freeze({ canopy: 9, rootH: 1.4, gap: 0.76 }), // Rhizophora with stilt roots
  BACK: Object.freeze({ canopy: 2.5, rootH: 0.6, gap: 0.7 }), // Ceriops
  // Burrow sampling (illustrative; see burrows()): real fiddler colonies are tens of burrows per m2 (spacing 0.2-0.5 m); here a manageable stand-in.
  BURROWS: Object.freeze({ 'east-bank': 90, 'west-flat': 90, 'sand-herd': 70, minSpacingM: 4 }),
  TANGLES: 70, // illustrative: root tangles (the 'shrub' refuge: flooded-forest refuge of mullet and skippers)
  TRUNKS: 40, // illustrative: trunks the tree crabs climb (the 'tree' refuge)
  PERCHES: Object.freeze({ fringe: 8, forest: 10, minSpacingM: 40 }), // illustrative: branch perches
});

/** Perch and flight heights above the local ground (m). Illustrative; the lead may move these to ids.js. */
export const PERCH_ALT = Object.freeze({ [ID.KINGFISHER]: [2, 5], [ID.KITE]: [8, 14], [ID.HERON]: [0.5, 2.5], [ID.SEA_EAGLE]: [10, 18] });
export const FLY_ALT = Object.freeze({
  [ID.TERN]: [1.5, 4], [ID.PELICAN]: [15, 40], [ID.KITE]: [30, 80], [ID.SEA_EAGLE]: [30, 70], [ID.KINGFISHER]: [3, 8],
  [ID.HERON]: [3, 10], [ID.EGRET]: [3, 10], [ID.WHIMBREL]: [2, 8],
});
/** Swim heights as fractions of the water depth above the bed (a fish, the mud crab on the bottom). Illustrative. */
export const SWIM_FRAC = Object.freeze({ [ID.MULLET]: [0.3, 0.8], [ID.TOADFISH]: [0, 0.2], [ID.MUD_CRAB]: [0, 0.1], [ID.JACK]: [0.1, 0.5], [ID.BARRAMUNDI]: [0.2, 0.7] });

const H = Habitat;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const S = DEFAULT_SEED + 2000; // illustrative: seed offset for the mangrove fields
const { CREEK: CK, FORK: FK, BANDS, COLONIES } = LAYOUT;

// ---------- The tide clock (the wiring swaps this for tide.js) ----------

const DEFAULT_CLOCK = Object.freeze({ tH: 0, spring: TIDE.START_SPRING });
let clock = () => DEFAULT_CLOCK;
let depthFn = null; // optional (elevM, tH, spring) -> depth m; tide.js depthAt when wired

/** Tide clock: fn() -> { tH (hours since the run's start, as tide.js reads them), spring (0 neap .. 1 spring) }. Anything else restores the default. */
export function setTideClock(fn) { clock = typeof fn === 'function' ? fn : () => DEFAULT_CLOCK; }
/** Swap the depth rule: fn(elevM, tH, spring) -> depth (m, >= 0). Pass null to restore the local M2 cosine below. The wiring passes tide.js `depthAt`. */
export function setDepthFn(fn) { depthFn = typeof fn === 'function' ? fn : null; }
/** The water level in m above LAT: tide.js tideHeight (one tide convention for the whole biome; START_PHASE in ids.js sets where a run starts). */
export function localTideHeight(tH, spring) { return tideHeight(tH, clamp(spring, 0, 1)); }
/** The ONE call site that turns an elevation into a water depth at the current tide (the wiring may swap it with setDepthFn or edit this body). */
export function depthFrom(elev) {
  const c = clock();
  if (depthFn) return Math.max(0, depthFn(elev, c.tH, c.spring));
  return Math.max(0, localTideHeight(c.tH, c.spring) - elev);
}

// ---------- Creeks ----------

const creekHalf = (y) => lerp(CK.halfHead, CK.halfMouth, clamp((y - CK.yHead) / (MANGROVE.CREEK_MOUTH_Y - CK.yHead), 0, 1));
const slopeScale = (amp, wave, y) => { const s = (amp / wave) * Math.cos(y / wave); return 1 / Math.sqrt(1 + s * s); };
function segDist(x, y, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy), 0, 1);
  return Math.hypot(x - (ax + vx * t), y - (ay + vy * t));
}
const CONN = Object.freeze({ ax: creekCenterX(FK.fromY), ay: FK.fromY, bx: forkCenterX(FK.fromY), by: FK.fromY });

/**
 * Distance to the nearest creek centre line (main creek, western fork, and the connector between them) and whether (x, y) is inside the channel.
 * Returns { dist, half, inside, which: 'main' | 'fork' | 'connector' | null }. The main creek ends in the bay (y > CREEK_END_Y has no channel).
 */
export function creekAt(x, y) {
  let best = { dist: Infinity, half: 0, which: null };
  if (y <= MANGROVE.CREEK_END_Y) {
    const yc = Math.max(y, CK.yHead);
    const d = y < CK.yHead ? Math.hypot(x - creekCenterX(CK.yHead), y - CK.yHead) : Math.abs(x - creekCenterX(y)) * slopeScale(CK.amp, CK.wave, y);
    best = { dist: d, half: creekHalf(yc), which: 'main' };
  }
  const yf = clamp(y, FK.yHead, FK.fromY);
  const df = (y >= FK.yHead && y <= FK.fromY) ? Math.abs(x - forkCenterX(y)) * slopeScale(FK.amp, FK.wave, y) : Math.hypot(x - forkCenterX(yf), y - yf);
  if (df < best.dist) best = { dist: df, half: FK.half, which: 'fork' };
  const dc = segDist(x, y, CONN.ax, CONN.ay, CONN.bx, CONN.by);
  if (dc < best.dist) best = { dist: dc, half: FK.half, which: 'connector' };
  return { dist: best.dist, half: best.half, inside: best.dist < best.half, which: best.which };
}

// ---------- Elevation and habitat ----------

const wobbleY = (x, y) => y + MANGROVE.BAND_WOBBLE_M * 2 * (fbm2(x, y, { scale: 130, octaves: 2, seed: S + 1 }) - 0.5);
/** Band centres (y) and elevations, seaward to landward: the band spans yFrom (landward edge) up to the previous band's yFrom (the first one up to the frame edge). */
const BAND_C = BANDS.map((b, i) => ({ habitat: b.habitat, elev: b.elev, yc: (b.yFrom + (i === 0 ? FRAME_MAX : BANDS[i - 1].yFrom)) / 2 }));

function bandHabitat(yw) { for (const b of BANDS) if (yw >= b.yFrom) return b.habitat; return BANDS[BANDS.length - 1].habitat; }
function bandElev(yw) {
  if (yw >= BAND_C[0].yc) return BAND_C[0].elev;
  for (let i = 0; i < BAND_C.length - 1; i++) {
    const a = BAND_C[i], b = BAND_C[i + 1];
    if (yw >= b.yc) return lerp(a.elev, b.elev, sstep(a.yc, b.yc, yw));
  }
  return BAND_C[BAND_C.length - 1].elev;
}
function elevBase(x, y) {
  return bandElev(wobbleY(x, y))
    + MANGROVE.ELEV_NOISE_M * 2 * (fbm2(x, y, { scale: 150, octaves: 3, seed: S + 2 }) - 0.5)
    + MANGROVE.ELEV_MICRO_M * 2 * (fbm2(x, y, { scale: 12, octaves: 2, seed: S + 3 }) - 0.5);
}
function elevWith(x, y, base, c) {
  const w = (1 - sstep(MANGROVE.CREEK_END_Y - 30, MANGROVE.CREEK_END_Y, y)) * (1 - sstep(c.half * 0.65, c.half + MANGROVE.CREEK_BANK_M, c.dist));
  return w > 0 ? lerp(base, Math.min(base, CK.bedElev), w) : base;
}
/** Ground elevation (m above LAT) at (x, y): bands blended, noise, creeks cut. */
export function elevAt(x, y) { return elevWith(x, y, elevBase(x, y), creekAt(x, y)); }
/** Habitat (static, tide-independent): the creek channels win over the band they cross; the main creek stops at the bay. */
export function habitatAt(x, y) {
  const band = bandHabitat(wobbleY(x, y));
  if (band === H.BAY) return band;
  return creekAt(x, y).inside ? H.CREEK : band;
}

/** Merged sample at (x, y); see the header for the fields. */
export function sample(x, y) {
  const c = creekAt(x, y);
  const band = bandHabitat(wobbleY(x, y));
  const elev = elevWith(x, y, elevBase(x, y), c);
  const habitat = band === H.BAY ? band : c.inside ? H.CREEK : band;
  const depth = depthFrom(elev);
  let veg = 0, rootH = 0, cover;
  switch (habitat) {
    case H.BAY: case H.CREEK: cover = Cover.WATER; break;
    case H.SANDFLAT: case H.MUDFLAT: cover = depth > WET_DEPTH_M ? Cover.WATER : Cover.COLONY_CLIPPED; veg = 0.02; break;
    case H.FRINGE: case H.FOREST: case H.BACK: {
      const P = habitat === H.FRINGE ? MANGROVE.FRINGE : habitat === H.FOREST ? MANGROVE.FOREST : MANGROVE.BACK;
      const n = fbm2(x, y, { scale: 55, octaves: 2, seed: S + 4 });
      if (n > P.gap) { // a gap in the canopy: bare mud (fringe), thicket (forest), saltmarsh succulents (back)
        cover = habitat === H.FRINGE ? Cover.COLONY_CLIPPED : habitat === H.FOREST ? Cover.SHRUB : Cover.MIXEDGRASS;
        veg = habitat === H.FOREST ? 1.5 : 0.3; rootH = habitat === H.FOREST ? 1.0 : 0.1;
      } else {
        cover = habitat === H.BACK ? Cover.SHRUB : Cover.RIPARIAN_TREE;
        veg = P.canopy * (0.8 + 0.4 * fbm2(x, y, { scale: 25, octaves: 2, seed: S + 5 })); rootH = P.rootH;
      }
      break;
    }
    default: // SALTPAN: crust, with succulents along the landward edge of the back mangroves
      cover = depth > WET_DEPTH_M ? Cover.WATER : (wobbleY(x, y) > -760 && fbm2(x, y, { scale: 40, octaves: 2, seed: S + 6 }) > 0.55 ? Cover.MIXEDGRASS : Cover.SHORTGRASS);
      veg = cover === Cover.MIXEDGRASS ? 0.3 : 0.02;
  }
  return { dtm: elev, veg, cover, habitat, elev, depth, rootH };
}

/** Depth of water (m) at (x, y) at the current tide. */
export const depthAt = (x, y) => sample(x, y).depth;

// ---------- Placed features (hashed): burrows, root tangles, trunks, perches ----------

let W = null;
function world() {
  if (W) return W;
  const rng = mulberry32(S + 10);
  const features = [], burrows = [], perches = [];
  const inFrame = (x, y, m = 20) => x > FRAME_MIN + m && x < FRAME_MAX - m && y > FRAME_MIN + m && y < FRAME_MAX - m;
  // Burrows: dart throwing in each colony disc, denser toward the centre, on the sand and mud flats only, clear of the creek bank. Kinds: 'fiddler' (orange
  // fiddler colonies), 'skipper' (mudskipper burrows among them), 'sand' (sand fiddlers; the sand-herd's landward half only, where the start tide exposes it).
  for (const col of COLONIES) {
    const want = MANGROVE.BURROWS[col.id] ?? 0;
    const mine = [];
    for (let tries = 0; mine.length < want && tries < want * 400; tries++) {
      const a = rng() * Math.PI * 2, d = col.r * Math.pow(rng(), 0.8);
      const x = col.cx + Math.cos(a) * d, y = col.cy + Math.sin(a) * d;
      if (!inFrame(x, y)) continue;
      if (col.id === 'sand-herd' && y > col.cy - 60) continue;
      const h = habitatAt(x, y);
      if (h !== H.MUDFLAT && h !== H.SANDFLAT) continue;
      const c = creekAt(x, y);
      if (c.dist < c.half + 12) continue;
      if (mine.some((b) => Math.hypot(b.x - x, b.y - y) < MANGROVE.BURROWS.minSpacingM)) continue;
      const u = rng();
      const kind = col.id === 'sand-herd' ? 'sand' : u < 0.8 ? 'fiddler' : 'skipper';
      mine.push({ x, y, r: 0.4, colony: col.id, kind });
    }
    for (const b of mine) { burrows.push(b); features.push({ kind: 'burrow', x: b.x, y: b.y, r: b.r, profile: Profile.DOME, dh: 0.03, cover: Cover.MOUND, veg: 0.02, soft: 0.2, z: 3, refuge: true, colony: b.colony }); }
  }
  // Root tangles (the 'shrub' refuge) and trunks (the 'tree' refuge for tree crabs): inside the fringe and forest, clear of the creek channel
  const stand = (n, kind, r, cover, habs, extra) => {
    for (let made = 0, tries = 0; made < n && tries < n * 600; tries++) {
      const x = (rng() * 2 - 1) * (FRAME_MAX - 60), y = lerp(120, -380, rng());
      if (!habs.includes(habitatAt(x, y))) continue;
      const c = creekAt(x, y);
      if (c.dist < c.half + 4) continue;
      features.push({ kind, x, y, r, profile: Profile.DISC, dh: 0, cover, veg: extra, soft: 0.5, z: 2, refuge: true }); made++;
    }
  };
  stand(MANGROVE.TANGLES, 'root_tangle', 3, Cover.SHRUB, [H.FRINGE, H.FOREST], 1.4);
  stand(MANGROVE.TRUNKS, 'trunk', 0.8, Cover.SNAG, [H.FRINGE, H.FOREST], 6);
  // Branch perches (kingfisher, kite, heron): fringe branches low, forest branches high
  const perch = (n, kind, habs, hLo, hHi) => {
    for (let made = 0, tries = 0; made < n && tries < n * 800; tries++) {
      const x = (rng() * 2 - 1) * (FRAME_MAX - 80), y = lerp(120, -380, rng());
      if (!habs.includes(habitatAt(x, y))) continue;
      const c = creekAt(x, y);
      if (c.dist < c.half + 3) continue;
      if (perches.some((p) => Math.hypot(p.x - x, p.y - y) < MANGROVE.PERCHES.minSpacingM)) continue;
      const f = { kind, x, y, r: 1.2, profile: Profile.DISC, dh: 0, cover: Cover.SNAG, veg: lerp(hLo, hHi, rng()), soft: 0.3, z: 4, refuge: true };
      features.push(f); perches.push(f); made++;
    }
  };
  perch(MANGROVE.PERCHES.fringe, 'fringe_branch', [H.FRINGE], 3, 5);
  perch(MANGROVE.PERCHES.forest, 'forest_branch', [H.FOREST], 8, 14);
  W = { features, burrows, perches };
  return W;
}

/** All placed features (burrows with cover MOUND, root tangles SHRUB, trunks and perch branches SNAG); each has `refuge: true` for the sim's refuge index. */
export const allFeatures = () => world().features.slice();
/** Burrows {x, y, r, colony, kind: 'fiddler' | 'skipper' | 'sand'}. Chosen: 90 + 90 + 70 = 250 at most (the east bank, the west flat, the sand herd) with a 4 m minimum spacing, denser toward each colony centre; real colonies pack 0.2-0.5 m apart, scaled down to a manageable count. */
export const burrows = () => world().burrows.map((b) => ({ ...b }));
/** The three colonies from LAYOUT.COLONIES, {id, cx, cy, r}. */
export const colonies = () => COLONIES.map((c) => ({ ...c }));
/** Branch perches {kind: 'fringe_branch' | 'forest_branch', x, y, r, h (m above the ground)}: kingfisher and heron on the fringe, kite in the forest. */
export const perches = () => world().perches.map(({ kind, x, y, r, veg }) => ({ kind, x, y, r, h: veg }));

/**
 * Pools: the sim and ui take POOLS[0] as the main pool, so an empty list crashes them (as the river and the desert). The tide is the water here; this
 * returns ONE dummy 1 m pool in the far south-west corner on dry salt pan (never visited: THIRSTY is empty).
 */
const POOLS = Object.freeze([{ x: FRAME_MIN + 15, y: FRAME_MIN + 15, r: 1 }]);
export const pools = () => POOLS.map((p) => ({ ...p }));
export { POOLS };

// ---------- Landmarks and scripted predators ----------

const EAST = COLONIES.find((c) => c.id === 'east-bank');
/** Landmark centres for the 2-D map and the #lm links (keys as the shared LABELS.landmarks: colony, pool, breaks). Illustrative; `mpp` is metres per pixel. */
export const LANDMARK_SPOTS = Object.freeze({
  colony: { x: EAST.cx, y: EAST.cy, mpp: 0.5, label: 'East-bank colony' },
  pool: { x: creekCenterX(480), y: 480, mpp: 0.8, label: 'Creek mouth' },
  breaks: { x: 0, y: 70, mpp: 0.8, label: 'Fringe' },
});

const ECREEK = creekAt(creekCenterX(200), 200);
/** Start and end points for scripted events (sim.js scenarios). Illustrative. `ternPass` and `groundIn` are the shapes of the desert's owlPass and coyoteIn. */
export const SCRIPT = Object.freeze({
  // tern-run (and the eagle-overflight remap): a gull-billed tern skimming low from the bay over the east-bank colony at about 3 m/s (Smolka 2011 [agent-read])
  ternPass: { from: [EAST.cx + 120, 620], to: [EAST.cx, EAST.cy], alt: [FLY_ALT[ID.TERN][0], FLY_ALT[ID.TERN][1]], speed: 3 },
  // pelican-passes: harmless large birds crossing high over the colony from four directions (the habituation test: the same sector repeats, a new one is fresh)
  pelicanPass: { from: [-800, 300], to: [900, 240], alt: [FLY_ALT[ID.PELICAN][0], FLY_ALT[ID.PELICAN][1]], speed: 12 },
  pelicanSectors: Object.freeze([
    { sector: 'W', from: [-800, 300], to: [900, 240] },
    { sector: 'E', from: [900, 240], to: [-800, 300] },
    { sector: 'S', from: [EAST.cx, -200], to: [EAST.cx, 800] },
    { sector: 'N', from: [EAST.cx, 800], to: [EAST.cx, -200] },
  ].map((p) => Object.freeze({ ...p, alt: [FLY_ALT[ID.PELICAN][0], FLY_ALT[ID.PELICAN][1]], speed: 12 }))),
  // coyote-dusk remap: a whimbrel walking in over the flat toward the east-bank colony
  groundIn: { from: [EAST.cx - 20, EAST.cy + 160], to: [EAST.cx, EAST.cy], speed: 1.0 },
  // edge-hunters: an egret and a heron on the banks of the main creek at y = 200 and a crocodile in the channel
  edgeHunters: {
    creekY: 200, half: ECREEK.half,
    egret: { speciesId: ID.EGRET, x: creekCenterX(200) + ECREEK.half + 4, y: 200 },
    heron: { speciesId: ID.HERON, x: creekCenterX(200) - ECREEK.half - 4, y: 215 },
    crocodile: { speciesId: ID.CROCODILE, x: creekCenterX(200), y: 190 },
  },
});

// ---------- Spawns ----------

/**
 * Spawn the roster. Counts illustrative (about 215 animals, fewer than the desert's 275 because the tide hides half of them at any moment). Every spawn
 * satisfies ids.js canBeAt for its medium at the CURRENT tide clock (the start tide by default: late ebb at spring 0.5): crabs and mudskippers on exposed
 * ground, fish and the mud crab in water at least SWIM_DEPTH_M deep, waders where the water is no deeper than WADE_DEPTH_M. Crabs sit on their colonies:
 * orange fiddlers on 'fiddler' burrows (east bank and west flat), sand fiddlers on 'sand' burrows, mudskippers on 'skipper' burrows, soldier crabs in three
 * herds of ten on the exposed sand-herd ground, tree crabs on trunks. Birds: whimbrel on the exposed flat, egrets at the creek edge, herons and kingfishers
 * on fringe branches (state 'perch', alt from PERCH_ALT), kites on forest branches, terns, pelicans and the sea eagle in the air (state 'idle', alt from
 * FLY_ALT), rakali on the exposed bank. The crocodile is a surface swimmer in the creek (alt = depth). Returns {id, speciesId, x, y, state, alt}.
 */
export function spawnAll(seed = DEFAULT_SEED) {
  // The tide clock is module-level state shared by every sim in the process: spawn under the unbound default (the start tide), whatever sim ran before.
  const savedClock = clock, savedDepthFn = depthFn;
  clock = () => DEFAULT_CLOCK; depthFn = null;
  try { return spawnRoster(seed); } finally { clock = savedClock; depthFn = savedDepthFn; }
}
function spawnRoster(seed) {
  const w = world();
  const rng = mulberry32(seed + 71);
  const out = [];
  const count = {};
  const mid = (r) => (r[0] + r[1]) / 2;
  const put = (sid, x, y, state = 'forage', alt = 0) => {
    if (!(x > FRAME_MIN + 5 && x < FRAME_MAX - 5 && y > FRAME_MIN + 5 && y < FRAME_MAX - 5)) return false;
    const s = sample(x, y);
    if (!canBeAt(MEDIUM_OF[sid], s.depth)) return false;
    const n = (count[sid] = (count[sid] ?? -1) + 1);
    out.push({ id: `mg-${sid}-${n}`, speciesId: sid, x, y, state, alt });
    return true;
  };
  const anyPoint = (ok, yLo = FRAME_MIN + 40, yHi = FRAME_MAX - 40) => {
    for (let t = 0; t < 8000; t++) {
      const x = (rng() * 2 - 1) * (FRAME_MAX - 40), y = lerp(yLo, yHi, rng());
      const s = sample(x, y);
      if (ok(s, x, y)) return [x, y];
    }
    return null;
  };
  const scatter = (sid, n, ok, state, altFn) => { for (let made = 0, k = 0; made < n && k < n * 30; k++) { const p = anyPoint(ok); if (!p) break; if (put(sid, p[0], p[1], state, altFn ? altFn(sample(p[0], p[1])) : 0)) made++; } };
  const swimAlt = (sid) => (s) => { const [lo, hi] = SWIM_FRAC[sid]; return clamp(s.depth * (lo + (hi - lo) * rng()), 0.03, s.depth - 0.03); };
  const group = (sid, n, centreOk, r, state = 'forage', altFn = null) => {
    const c = anyPoint(centreOk);
    if (!c) return;
    for (let made = 0, tries = 0; made < n && tries < n * 80; tries++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * r, x = c[0] + Math.cos(a) * d, y = c[1] + Math.sin(a) * d;
      if (put(sid, x, y, state, altFn ? altFn(sample(x, y)) : 0)) made++;
    }
  };
  const exposed = (s) => s.depth <= WET_DEPTH_M;
  const shuffled = (arr) => arr.map((b) => [rng(), b]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
  const onBurrows = (sid, kind, n) => {
    let made = 0;
    for (const b of shuffled(w.burrows.filter((q) => q.kind === kind))) {
      if (made >= n) break;
      if (put(sid, b.x + (rng() - 0.5) * 0.4, b.y + (rng() - 0.5) * 0.4)) made++;
    }
  };

  // Burrow owners and walkers of the flat, on the exposed ground of their colonies
  onBurrows(ID.FIDDLER, 'fiddler', 40);
  onBurrows(ID.SAND_FIDDLER, 'sand', 30);
  onBurrows(ID.MUDSKIPPER, 'skipper', 14);
  const sandHerd = COLONIES.find((c) => c.id === 'sand-herd');
  for (let g = 0; g < 3; g++) group(ID.SOLDIER_CRAB, 10, (s, x, y) => exposed(s) && Math.hypot(x - sandHerd.cx, y - sandHerd.cy) < sandHerd.r && (s.habitat === H.MUDFLAT || s.habitat === H.SANDFLAT), 15);
  // Tree crabs on trunks (they climb: any depth is fine)
  const trunks = w.features.filter((f) => f.kind === 'trunk');
  for (let i = 0; i < 18 && trunks.length; i++) { const t = trunks[(i * 7) % trunks.length]; put(ID.TREE_CRAB, t.x + (rng() - 0.5), t.y + (rng() - 0.5)); }
  // Mullet shoals in the water over the flat edge, the creek mouth and the bay
  for (let i = 0; i < 2; i++) group(ID.MULLET, 14, (s) => s.depth >= 0.3 && (s.habitat === H.SANDFLAT || s.habitat === H.CREEK || s.habitat === H.BAY), 6, 'forage', swimAlt(ID.MULLET));
  // Hunters of the exposed flat and the edge
  scatter(ID.WHIMBREL, 4, (s, x, y) => exposed(s) && s.habitat === H.MUDFLAT && Math.hypot(x - EAST.cx, y - EAST.cy) < 300);
  scatter(ID.EGRET, 3, (s, x, y) => s.depth <= WADE_DEPTH_M && s.habitat !== H.CREEK && s.habitat !== H.BAY && creekAt(x, y).dist < creekAt(x, y).half + 25 && y > -300);
  const fr = w.perches.filter((p) => p.kind === 'fringe_branch'), fo = w.perches.filter((p) => p.kind === 'forest_branch');
  for (let i = 0; i < 3 && fr.length; i++) { const p = fr[i % fr.length]; put(ID.HERON, p.x, p.y, 'perch', mid(PERCH_ALT[ID.HERON])); }
  for (let i = 0; i < 3 && fr.length; i++) { const p = fr[(i + 3) % fr.length]; put(ID.KINGFISHER, p.x + 1, p.y + 1, 'perch', mid(PERCH_ALT[ID.KINGFISHER])); }
  for (let i = 0; i < 2 && fo.length; i++) { const p = fo[i % fo.length]; put(ID.KITE, p.x, p.y, 'perch', mid(PERCH_ALT[ID.KITE])); }
  const flier = (sid, n, yLo, yHi) => { for (let made = 0, k = 0; made < n && k < 400; k++) { const p = anyPoint(() => true, yLo, yHi); if (p && put(sid, p[0], p[1], 'idle', mid(FLY_ALT[sid]))) made++; } };
  flier(ID.TERN, 3, 300, 800);
  flier(ID.PELICAN, 2, 600, 950);
  flier(ID.SEA_EAGLE, 1, 500, 950);
  scatter(ID.WATER_RAT, 2, (s, x, y) => exposed(s) && creekAt(x, y).dist < creekAt(x, y).half + 18 && creekAt(x, y).dist > creekAt(x, y).half + 2 && y > -300);
  // High-tide hunters in the water at the start (the creek and the sand-flat shallows)
  scatter(ID.MUD_CRAB, 6, (s) => s.depth >= 0.15 && (s.habitat === H.CREEK || s.habitat === H.SANDFLAT), 'forage', swimAlt(ID.MUD_CRAB));
  scatter(ID.TOADFISH, 10, (s) => s.depth >= 0.15 && s.depth <= 0.6 && (s.habitat === H.SANDFLAT || s.habitat === H.CREEK), 'forage', swimAlt(ID.TOADFISH));
  scatter(ID.JACK, 4, (s) => s.habitat === H.CREEK && s.depth >= 0.5 && s.depth <= 2.5, 'forage', swimAlt(ID.JACK));
  scatter(ID.BARRAMUNDI, 4, (s) => s.habitat === H.CREEK && s.depth >= 0.8, 'forage', swimAlt(ID.BARRAMUNDI));
  scatter(ID.CROCODILE, 2, (s, x, y) => s.habitat === H.CREEK && s.depth >= 0.8 && y > -200, 'forage', (s) => s.depth);
  return out;
}
