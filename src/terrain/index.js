// P2-R0 Merged terrain: base + every ring's features through a 10 m spatial hash.
// sample(x, y) -> {dtm, veg, cover}. Lazy: the first sample() builds the index.
import { DEFAULT_SEED, FRAME_MIN, FRAME_MAX, TILE, Cover, profileHeight, mulberry32 } from '../contracts.js';
import { sampleBase, creekPath, creekPathFull, distanceToCreek } from './base.js';
import * as ring0 from './ring0.js';
import * as ring1 from './ring1.js';
import * as ring23 from './ring23.js';
import * as ring4 from './ring4.js';
import * as ring5 from './ring5.js';
import { BIOME } from '../biome.js';
import * as SAV from '../savanna/tables.js';
import * as REEFT from '../reef/terrain.js';
import * as AMZT from '../amazon/terrain.js';
import * as ARCT from '../arctic/terrain.js';
import * as RIVT from '../river/terrain.js';
import * as DEST from '../desert/terrain.js';
import * as MGT from '../mangrove/terrain.js';
import * as TET from '../topend/terrain.js';

const REEF_ON = BIOME === 'reef'; // the reef has its own bathymetry, features and spawns (src/reef/terrain.js); the plains rings are not used
const AMZ_ON = BIOME === 'amazon'; // the Amazon forest likewise (src/amazon/terrain.js)
/** The biome with its own terrain module, or null on the plains and savanna (which share the plains rings). */
const ARC_ON = BIOME === 'arctic'; // the Arctic tundra valley likewise (src/arctic/terrain.js)
const RIV_ON = BIOME === 'river'; // the Upper Mississippi reach likewise (src/river/terrain.js)
const DES_ON = BIOME === 'desert'; // the desert flat likewise (src/desert/terrain.js)
const MG_ON = BIOME === 'mangrove'; // the mangrove delta likewise (src/mangrove/terrain.js)
const TE_ON = BIOME === 'topend'; // the Top End savanna likewise (src/topend/terrain.js)
const OWN = TE_ON ? TET : MG_ON ? MGT : REEF_ON ? REEFT : AMZ_ON ? AMZT : ARC_ON ? ARCT : RIV_ON ? RIVT : DES_ON ? DEST : null;

export { creekPath, creekPathFull, distanceToCreek };
/** Every drinking pool (the original one first, then the two natural outer pools); in the reef, the cleaning stations. */
export const POOLS = REEF_ON ? REEFT.stations() : AMZ_ON ? AMZT.pools() : ARC_ON ? ARCT.pools() : RIV_ON ? RIVT.pools() : DES_ON ? DEST.pools() : MG_ON ? MGT.pools() : TE_ON ? TET.pools() : [ring23.POOL, ...ring5.POOLS]; // amazon: open water on the oxbow and stream

const HASH = 10; // m, spatial hash cell
const GN = (FRAME_MAX - FRAME_MIN) / HASH;

/** Ring sources in order. `index` seeds spawn as seed + index. minRing/maxRing bound where footprints may lie. */
export const SOURCES = [
  { name: 'ring0.js', index: 0, minRing: 0, maxRing: 0, features: ring0.features, spawn: ring0.spawn },
  { name: 'ring1.js', index: 1, minRing: 1, maxRing: 1, features: ring1.features, spawn: ring1.spawn },
  { name: 'ring23.js', index: 2, minRing: 2, maxRing: 3, features: ring23.features, spawn: ring23.spawn },
  { name: 'ring4.js', index: 3, minRing: 4, maxRing: 4, features: ring4.features, spawn: ring4.spawn },
  { name: 'ring5.js', index: 4, minRing: 5, maxRing: 9, features: ring5.features, spawn: ring5.spawn }, // 2 km frame: the outer range
];

/** True when the square bbox of the footprint lies within rings minRing..maxRing (annulus test). */
export function footprintInRings(f, minRing, maxRing) {
  const x0 = f.x - f.r, x1 = f.x + f.r, y0 = f.y - f.r, y1 = f.y + f.r;
  if (![x0, x1, y0, y1].every(Number.isFinite)) return false;
  const h = (maxRing + 1) * TILE;
  if (x0 < -h || y0 < -h || x1 > h || y1 > h) return false;
  if (minRing > 0) {
    const g = minRing * TILE; // inner hole, must not be entered
    if (!(x1 <= -g || x0 >= g || y1 <= -g || y0 >= g)) return false;
  }
  return true;
}

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

/** Collect features from `sources`, validate, and build the hash. Returns {sample, features}. */
export function buildTerrain(sources = SOURCES) {
  const all = [];
  for (const s of sources) {
    let list;
    try { list = s.features(); } catch (e) { console.warn(`terrain: ${s.name} features() threw: ${e.message}`); continue; }
    for (const f of list) {
      if (!footprintInRings(f, s.minRing, s.maxRing)) {
        console.warn(`terrain: dropped ${f.kind} at (${f.x}, ${f.y}) r=${f.r} from ${s.name}: footprint outside its ring`);
        continue;
      }
      all.push({ f, z: f.z || 0, r2: f.r * f.r, soft: f.soft || 0 });
    }
  }
  const cells = new Array(GN * GN).fill(null);
  const cellIdx = (v) => Math.min(GN - 1, Math.max(0, Math.floor((v - FRAME_MIN) / HASH)));
  for (const e of all) {
    const { x, y, r } = e.f;
    for (let cy = cellIdx(y - r); cy <= cellIdx(y + r); cy++) {
      for (let cx = cellIdx(x - r); cx <= cellIdx(x + r); cx++) (cells[cy * GN + cx] ||= []).push(e);
    }
  }
  const cov = []; // reused scratch: covering entries, sorted by z ascending (stable)
  const covD = []; // matching distances
  function sample(x, y) {
    const b = sampleBase(x, y);
    if (x < FRAME_MIN || x >= FRAME_MAX || y < FRAME_MIN || y >= FRAME_MAX) return b;
    const list = cells[Math.floor((y - FRAME_MIN) / HASH) * GN + Math.floor((x - FRAME_MIN) / HASH)];
    if (!list) return b;
    let dtm = b.dtm, n = 0;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const dx = x - e.f.x, dy = y - e.f.y, d2 = dx * dx + dy * dy;
      if (d2 >= e.r2) continue;
      const d = Math.sqrt(d2);
      dtm += profileHeight(e.f.profile, d / e.f.r, e.f.dh);
      // stable insertion sort by z ascending: ties keep list order
      let j = n;
      while (j > 0 && cov[j - 1].z > e.z) { cov[j] = cov[j - 1]; covD[j] = covD[j - 1]; j--; }
      cov[j] = e; covD[j] = d;
      n++;
    }
    if (n === 0) return b;
    const water = b.cover === Cover.WATER;
    let veg = b.veg, cover = b.cover;
    for (let i = 0; i < n; i++) {
      const e = cov[i], f = e.f;
      const w = e.soft ? clamp01((f.r - covD[i]) / e.soft) : 1;
      const isWater = f.cover === Cover.WATER;
      if (water && !isWater) continue; // base WATER is never overridden by non-water features
      if (f.veg !== undefined) veg = veg + (f.veg - veg) * w;
      if (f.cover !== undefined && w >= 0.5) cover = f.cover;
    }
    return { dtm, veg, cover };
  }
  return { sample, features: all.map((e) => e.f) };
}

let T = null;
const get = () => T || (T = buildTerrain());

/** Merged terrain sample. Builds on first call. */
export function sample(x, y) {
  if (OWN) return OWN.sample(x, y);
  return get().sample(x, y);
}

/** All valid features (after ring validation). */
export function allFeatures() {
  if (OWN) return OWN.allFeatures();
  return get().features.slice();
}

/** Spawn every ring's animals. Drops WATER, out-of-frame and duplicate-id spawns with a warning. */
export function spawnAll(seed = DEFAULT_SEED, sources = SOURCES) {
  if (OWN && sources === SOURCES) return OWN.spawnAll(seed);
  const out = [];
  const ids = new Set();
  const terrain = get();
  for (const s of sources) {
    let list;
    try { list = s.spawn(mulberry32(seed + s.index)); } catch (e) { console.warn(`terrain: ${s.name} spawn() threw: ${e.message}`); continue; }
    for (const a of list) {
      if (!(a.x >= FRAME_MIN && a.x < FRAME_MAX && a.y >= FRAME_MIN && a.y < FRAME_MAX)) {
        console.warn(`terrain: dropped spawn ${a.id} from ${s.name}: outside frame`); continue;
      }
      if (terrain.sample(a.x, a.y).cover === Cover.WATER) {
        console.warn(`terrain: dropped spawn ${a.id} from ${s.name}: on WATER`); continue;
      }
      if (ids.has(a.id)) { console.warn(`terrain: dropped duplicate spawn id ${a.id} from ${s.name}`); continue; }
      ids.add(a.id);
      out.push(a);
    }
  }
  return BIOME === 'savanna' ? toSavanna(out, seed, terrain) : out;
}

/**
 * Savanna biome (biome.js): the same landform and the same spawn layout, each plains animal replaced by its savanna equivalent
 * (src/savanna/tables.js SPAWN_SUB; null drops it), plus the biome's extra spawns. Ids keep their place and ring prefix.
 */
function toSavanna(list, seed, terrain) {
  const out = [], ids = new Set();
  for (const a of list) {
    const to = SAV.SPAWN_SUB[a.speciesId];
    if (!to) continue;
    const id = a.id.includes(a.speciesId) ? a.id.replace(a.speciesId, to) : `${a.id}-${to}`;
    if (ids.has(id)) continue;
    ids.add(id);
    out.push({ ...a, id, speciesId: to });
  }
  const rng = mulberry32(seed + 9001);
  const dry = (x, y) => x >= FRAME_MIN && x < FRAME_MAX && y >= FRAME_MIN && y < FRAME_MAX && terrain.sample(x, y).cover !== Cover.WATER;
  let n = 0;
  const ctx = {
    rng,
    pools: POOLS,
    colony: { x: 0, y: 0, r: 120 },
    openGround: (x, y) => dry(x, y) && terrain.sample(x, y).veg < 2,
    near(x, y, r, ok = dry) { for (let i = 0; i < 40; i++) { const px = x + (rng() * 2 - 1) * r, py = y + (rng() * 2 - 1) * r; if (dry(px, py) && ok(px, py)) return [px, py]; } return null; },
    anywhere(ok = dry) { for (let i = 0; i < 200; i++) { const px = FRAME_MIN + rng() * (FRAME_MAX - FRAME_MIN), py = FRAME_MIN + rng() * (FRAME_MAX - FRAME_MIN); if (dry(px, py) && ok(px, py)) return [px, py]; } return null; },
    add(speciesId, x, y, opts = {}) {
      if (!dry(x, y)) return;
      const id = `sv-${speciesId}-${n++}`;
      ids.add(id);
      out.push({ id, speciesId, x, y, state: opts.state || 'forage', ...(opts.alt != null ? { alt: opts.alt } : {}) });
    },
  };
  SAV.extraSpawns(ctx);
  return out;
}
