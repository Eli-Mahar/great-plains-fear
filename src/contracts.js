// Great Plains Fear Model: world contract (Phase 0, frozen).
// Every module imports from here. Workers must not edit this file; request changes via the orchestrator.
// See PLAN.md §2 for the rationale behind each constant.

// ---------- Frame and tiles ----------

/**
 * Frame extent in meters: x, y ∈ [FRAME_MIN, FRAME_MAX). 2 km × 2 km (was 1 km × 1 km; the old frame is now the inner
 * 1 km, rings 0–4, and its content is unchanged). Rings 5–9 are the outer range.
 */
export const FRAME_MIN = -1000;
export const FRAME_MAX = 1000;
export const FRAME_SIZE = FRAME_MAX - FRAME_MIN;

/** Tile edge in meters. */
export const TILE = 100;
/** Tile index range, inclusive: a 20 × 20 grid. */
export const TMIN = -10;
export const TMAX = 9;
/** Number of rings (0–9). Ring 0 is the 4 center tiles (200 m core); rings 0–4 are the original 1 km frame. */
export const RINGS = 10;

/** Ring index along one axis: tiles -1 and 0 are both ring 0. */
export function ringIndex(t) {
  return t >= 0 ? t : -t - 1;
}

/** Ring of tile (tx, ty), 0–9. */
export function ringOf(tx, ty) {
  return Math.max(ringIndex(tx), ringIndex(ty));
}

/** Tile containing world point (x, y). Clamped to the grid. */
export function tileOf(x, y) {
  const c = (v) => Math.min(TMAX, Math.max(TMIN, Math.floor(v / TILE)));
  return { tx: c(x), ty: c(y) };
}

/** Ring of the tile containing world point (x, y). */
export function ringAt(x, y) {
  const { tx, ty } = tileOf(x, y);
  return ringOf(tx, ty);
}

/** Tile bounds in world meters, half-open: [x0, x1) × [y0, y1). */
export function tileBounds(tx, ty) {
  return { x0: tx * TILE, y0: ty * TILE, x1: tx * TILE + TILE, y1: ty * TILE + TILE };
}

/** Every tile in the grid, ordered by ring then row. */
export function allTiles() {
  const out = [];
  for (let ty = TMIN; ty <= TMAX; ty++) {
    for (let tx = TMIN; tx <= TMAX; tx++) out.push({ tx, ty, ring: ringOf(tx, ty) });
  }
  return out.sort((a, b) => a.ring - b.ring || a.ty - b.ty || a.tx - b.tx);
}

/**
 * Level of detail by ring: cell size in meters and samples per tile edge.
 * Samples are taken at cell centers: x0 + (i + 0.5) * cell.
 */
const LOD = [
  { cell: 1, samples: 100 }, // ring 0: 200 m core
  { cell: 2, samples: 50 }, // ring 1
  { cell: 5, samples: 20 }, // ring 2
  { cell: 5, samples: 20 }, // ring 3
  { cell: 10, samples: 10 }, // ring 4
  { cell: 10, samples: 10 }, // rings 5–9: the outer range (illustrative: 10 m cells, the same as ring 4)
  { cell: 10, samples: 10 },
  { cell: 10, samples: 10 },
  { cell: 10, samples: 10 },
  { cell: 10, samples: 10 },
];
export function lodForRing(ring) {
  return LOD[Math.min(Math.max(ring, 0), LOD.length - 1)];
}

/** Axis-aligned bounds of a whole ring's outer square (its footprint is this minus the inner rings). */
export function ringOuterBounds(ring) {
  const h = (ring + 1) * TILE;
  return { x0: -h, y0: -h, x1: h, y1: h };
}

/** True when (x, y) lies inside ring `ring`'s footprint. */
export function inRing(x, y, ring) {
  if (x < FRAME_MIN || x >= FRAME_MAX || y < FRAME_MIN || y >= FRAME_MAX) return false;
  return ringAt(x, y) === ring;
}

// ---------- Enums ----------

/** Land cover classes. Values are stable integers so they can live in typed arrays. */
export const Cover = Object.freeze({
  SHORTGRASS: 0,
  MIXEDGRASS: 1,
  TALLGRASS_SWALE: 2,
  COLONY_CLIPPED: 3,
  MOUND: 4,
  WALLOW: 5,
  SHRUB: 6,
  RIPARIAN_TREE: 7,
  WATER: 8,
  SNAG: 9,
  ROCK: 10,
});
export const COVER_NAMES = Object.freeze(Object.keys(Cover));

/** Vertical strata, used for placement, 3-D height and outline style. */
export const Stratum = Object.freeze({
  BURROW: 'BURROW',
  GROUND: 'GROUND',
  GRASS: 'GRASS',
  SHRUB_RIPARIAN: 'SHRUB_RIPARIAN',
  AIR: 'AIR',
});

/** Call types. No anthropogenic sources: the simulation has no humans or machines (user decision). */
export const CallType = Object.freeze({
  PREDATOR_VOCAL: 'PREDATOR_VOCAL', // a predator's own call; threat = caller
  ALARM: 'ALARM', // names a threat via threatId (RESEARCH §4)
  CONTACT: 'CONTACT', // social call; carries no threat
});

/** Feature height profiles, as a function of normalized distance u = d / r ∈ [0, 1]. */
export const Profile = Object.freeze({
  DOME: 'DOME', // dh · (1 − u²)
  CRATER: 'CRATER', // raised rim with central hole: dh · (4u(1 − u)) − 0.5·dh·max(0, 1 − 4u)
  DISC: 'DISC', // flat dh inside r
  CONE: 'CONE', // dh · (1 − u)
});

/** Evaluate a profile. Returns added height in meters at normalized distance u (0 when u ≥ 1). */
export function profileHeight(profile, u, dh) {
  if (u >= 1 || u < 0) return 0;
  switch (profile) {
    case Profile.DOME:
      return dh * (1 - u * u);
    case Profile.CRATER:
      return dh * 4 * u * (1 - u) - 0.5 * dh * Math.max(0, 1 - 4 * u);
    case Profile.DISC:
      return dh;
    case Profile.CONE:
      return dh * (1 - u);
    default:
      return 0;
  }
}

// ---------- Sound model constants (PLAN §4 P1-C) ----------

export const SOUND = Object.freeze({
  N0_DB: 25, // illustrative: calm-air ambient noise floor
  WIND_DB_PER_MS: 2.5, // illustrative: added noise per m/s of wind
  SNR_MIN_DB: 3, // illustrative: detection threshold above noise
  SALIENCE_SPAN_DB: 20, // illustrative: SNR range mapped onto salience 0–1
  VEG_TALL_M: 0.5, // vegetation taller than this counts toward d_veg
});

// ---------- Seeded randomness and noise ----------

export const DEFAULT_SEED = 20260930;

/** mulberry32: small, fast, deterministic PRNG. Returns a function yielding floats in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer lattice hash to [0, 1). Pure function of (ix, iy, seed). */
export function hash2(ix, iy, seed) {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10); // quintic, C2-continuous

/** 2-D value noise in [0, 1). Continuous everywhere, deterministic. Lattice spacing is 1 unit. */
export function noise2(x, y, seed = DEFAULT_SEED) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  const top = a + (b - a) * fx;
  const bot = c + (d - c) * fx;
  return top + (bot - top) * fy;
}

/**
 * Fractal Brownian motion over noise2, normalized to [0, 1).
 * `scale` is the feature size in meters of the first octave.
 */
export function fbm2(x, y, { scale = 200, octaves = 4, lacunarity = 2, gain = 0.5, seed = DEFAULT_SEED } = {}) {
  let amp = 1;
  let freq = 1 / scale;
  let sum = 0;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise2(x * freq, y * freq, seed + o * 1013);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm;
}

// ---------- Stub terrain (lets the renderer run before P1-A lands) ----------

/** Placeholder terrain: gentle rolling ground and grass. Replaced by terrain/index.js `sample`. */
export function stubSample(x, y) {
  const dtm = 20 * fbm2(x, y, { scale: 400, octaves: 3 });
  const g = fbm2(x, y, { scale: 60, octaves: 2, seed: DEFAULT_SEED + 7 });
  const cover = g > 0.6 ? Cover.MIXEDGRASS : Cover.SHORTGRASS;
  const veg = cover === Cover.MIXEDGRASS ? 0.3 + 0.3 * g : 0.05 + 0.1 * g;
  return { dtm, veg, cover };
}

// ---------- Types (JSDoc only) ----------

/**
 * @typedef {Object} Sample
 * @property {number} dtm   ground elevation, meters
 * @property {number} veg   vegetation or object height above ground, meters (DSM = dtm + veg; CHM = veg)
 * @property {number} cover a Cover value
 */

/**
 * @typedef {Object} Feature
 * @property {string} kind      e.g. 'burrow_mound', 'wallow', 'cottonwood', 'snag', 'outcrop', 'pool'
 * @property {number} x         center, world meters
 * @property {number} y
 * @property {number} r         footprint radius, meters (whole footprint must lie inside the owning ring)
 * @property {string} profile   a Profile value, applied to dtm
 * @property {number} dh        peak added ground height, meters (negative for depressions)
 * @property {number} [cover]   Cover override inside the footprint
 * @property {number} [veg]     vegetation height override inside the footprint, meters
 * @property {number} [soft]    edge fade width in meters for the veg override: full override inside r − soft,
 *                              linear blend to the base veg at r. Cover override applies where the blend weight ≥ 0.5.
 * @property {number} [z]       stacking order (default 0). Covering features are applied in ascending z
 *                              (ties by list order), each blended onto the result below:
 *                              veg = lerp(veg, f.veg, w); cover = f.cover when w ≥ 0.5. dh always sums.
 *                              Base WATER is never overridden except by a WATER feature.
 */

/**
 * @typedef {Object} CallSpec
 * @property {string} type      a CallType value
 * @property {number} sl        source level, dB SPL re 20 µPa at 1 m
 * @property {number} freqKHz   dominant frequency
 */

/**
 * @typedef {Object} Species
 * @property {string} id            kebab-case, e.g. 'black-tailed-prairie-dog'
 * @property {string} name
 * @property {number} massKg
 * @property {string} stratum       a Stratum value
 * @property {CallSpec[]} calls
 * @property {number} halfLifeS     fear decay half-life, seconds
 * @property {string|null} refuge   'burrow' | 'shrub' | 'tree' | 'herd' | 'flight' | null
 * @property {Object<string, boolean>} illustrative  per-field flag: true = hand-set, not measured
 */

/**
 * @typedef {Object} Animal
 * @property {string} id
 * @property {string} speciesId
 * @property {number} x
 * @property {number} y
 * @property {number} [alt]   meters above ground, for AIR and perched animals
 * @property {string} state   'idle' | 'forage' | 'alert' | 'flee' | 'perch' | 'hidden' | 'drink' | 'transit' | 'retreat'
 */

/**
 * @typedef {Object} CallEvent
 * @property {string} callerId      Animal id
 * @property {string} type          a CallType value
 * @property {string|null} threatId Species id of the threat (ALARM); caller's species for PREDATOR_VOCAL; null for CONTACT
 * @property {number} sl
 * @property {number} freqKHz
 * @property {number} t             sim time, seconds
 * @property {number} x             caller position at emission
 * @property {number} y
 */

/**
 * @typedef {Object} FearState
 * @property {Map<string, number>} F            animal id → fear in [0, 1]
 * @property {Map<string, number>} lastAlarmT   animal id → sim time of its last alarm (refractory)
 * @property {CallEvent[]} pending              queued contagion alarms, sorted by t
 * @property {number} eventsThisStep             diagnostic counters (fear.state())
 * @property {number} totalEvents
 * @property {number} capHits                    steps that hit MAX_EVENTS_PER_STEP
 * @property {number} maxEventsPerStep
 */

/**
 * Data sources the renderer and 3-D view read each frame.
 * @typedef {Object} Sources
 * @property {(x:number, y:number) => Sample} sample
 * @property {() => Animal[]} getAnimals
 * @property {(id:string) => number} getFear
 * @property {() => CallEvent[]} getCalls         calls still visibly propagating
 * @property {(id:string) => Species} [getSpecies]
 * @property {() => Feature[]} [getFeatures]       merged features (terrain/index.js allFeatures) for glyphs / 3-D trees
 * @property {() => (RiskField|null)} [getRiskField] perceived-risk overlay for the selected species, or null.
 *                                                  Drawn in the warm fear hue, never the terrain ramp.
 */

/**
 * Perceived-risk grid returned by fear.riskField() plus its bounds (row-major, row 0 at y0).
 * @typedef {Object} RiskField
 * @property {number} x0
 * @property {number} y0
 * @property {number} x1
 * @property {number} y1
 * @property {number} cell   meters
 * @property {number} w
 * @property {number} h
 * @property {Float32Array} data  expected fear increment in [0, 1]
 */

/**
 * createRenderer(canvas, minimap, sources, opts). opts.getTime?: () => sim seconds (drives call rings/pulses).
 * @typedef {Object} RendererOpts
 * @property {() => number} [getTime]
 * @property {(call:CallEvent) => number} [maxRange]  meters; call rings stop where the call stops being audible (fear.maxAudibleRange)
 */

/**
 * @typedef {Object} RendererAPI
 * @property {(mode:'DSM'|'CHM') => void} setMode
 * @property {(x:number, y:number, metersPerPixel?:number) => void} flyTo
 * @property {() => void} fit
 * @property {(animalId:string|null) => void} follow
 * @property {(sx:number, sy:number) => string|null} pick
 * @property {(cb:(view:{cx:number, cy:number, mpp:number}) => void) => void} onViewChange
 * @property {() => void} invalidate           re-render terrain tiles (after terrain source changes)
 * @property {() => {cx:number, cy:number, mpp:number}} getView
 * @property {() => (string|null)} selected
 * @property {(animalId:string|null) => void} select   set/clear selection; does not change follow
 * @property {{tilesBuilt:number, buildMs:number, allBuiltAt:number|null}} stats
 * @property {() => void} destroy
 */

/**
 * @typedef {Object} View3DAPI
 * @property {() => void} show
 * @property {() => void} hide
 * @property {(k:number) => void} setExaggeration
 * @property {(x:number, y:number) => void} focus
 * @property {{coreVertices:number, frameVertices:number}} stats  (getter; workers may add fields)
 * @property {() => void} destroy
 */

/** Named landmarks for fly-to and #anchor links. Ring agents may refine positions via terrain/index.js. */
export const LANDMARKS = Object.freeze({
  colony: { x: 0, y: 0, mpp: 0.25, label: 'Colony center' },
  pool: { x: 180, y: -220, mpp: 0.6, label: 'Creek pool' },
  breaks: { x: -420, y: 400, mpp: 0.5, label: 'Breaks and snags' }, // x,y also centre ring-4 outcrop clusters; mpp 0.5 so ~900 px shows the breaks, not the frame
  frame: { x: 0, y: 0, mpp: null, label: 'Whole frame' },
});
