// Virtual giving-up-density trays for any biome (MAP-6; docs/swarm/mechanisms.md MX 4). Pure and read-only: it never touches the sim, it only
// reads animal positions and fear values handed to it and keeps its own seed grid. Generalises the desert trays (src/desert/gud.js): same Holling
// type II harvest, same Brown 1988 quitting rule H(q) = C + P + MOC, same seed grid and `forage` call, imported, not copied.
// What is new: the habitat comes from the terrain's cover class (any biome), and the predation cost P is the cover's base risk PLUS an own-fear term
// (the forager's fear x FEAR_K), so a tray near a threatened forager is left with more seed. A control grid with FEAR_K = 0 (same visits, same seeds)
// separates the cover contrast that is BUILT IN (gud.js RISK by habitat) from what the sim's fear adds. Magnitudes are illustrative (gud.js);
// only directions are comparable with field trays. Brown 1988 (Behav Ecol Sociobiol 22:37) is the rule's source; see RESEARCH 19.4 for the tray studies.
import { Habitat } from './desert/ids.js';
import * as GUD from './desert/gud.js';
import { Cover } from './contracts.js';

export const TRAY = Object.freeze({
  SPACING_M: 40, // illustrative: lattice spacing (the desert grid uses 10 m cells; 40 m keeps a 2 km frame to 2,500 trays)
  RADIUS_X: 0.7, // illustrative: a forager feeds at a tray when within RADIUS_X x spacing of its centre
  FEAR_K: 0.004, // illustrative: g/s equivalent of predation cost per unit of the forager's fear; same as desert/hooks.js GUD_FEAR_K
  HARVEST_X: 2, // illustrative: seed foragers' harvest rate multiple of gud.js HARVEST_RATE; same as desert/hooks.js GUD_HARVEST_X
  TIME_X: 60, // model seconds per sim second; same as desert/hooks.js timeX
  MIN_VISIT_S: 5, // forager-seconds a tray needs before it counts as visited in a summary
});

const NAMES = Object.fromEntries(Object.entries(Cover).map(([k, v]) => [v, k.toLowerCase()]));

/** The cover class name of a terrain sample: a desert habitat name when the sample has one, else the Cover enum name (`c<n>` for an unknown id). */
export function coverClassOf(s) {
  if (!s) return 'none';
  if (s.habitat !== undefined) return s.habitat;
  return NAMES[s.cover] ?? `c${s.cover}`;
}

/** gud.js Habitat that carries a cover class's risk and seed richness: open short ground and clipped colonies are FLAT, mid-height grass is BAJADA
 *  (the intermediate-risk habitat), tall grass, shrub, trees, snags and rock are BUSH (cover), mounds stay MOUND. Desert habitat names pass through. Illustrative. */
export function habitatFor(cls) {
  switch (cls) {
    case 'shortgrass': case 'grassland': case 'track': case 'creek': case 'colony_clipped': case 'wallow': return Habitat.FLAT;
    case 'mixedgrass': return Habitat.BAJADA;
    case 'tallgrass_swale': case 'eucalypt-woodland': case 'monsoon-forest': case 'sandstone': case 'shrub': case 'riparian_tree': case 'snag': case 'rock': return Habitat.BUSH;
    case 'mound': return Habitat.MOUND;
    default: return Object.values(Habitat).includes(cls) ? cls : Habitat.FLAT;
  }
}
/** True for the classes counted as open in the open-vs-cover contrast. */
export const isOpenClass = (cls) => habitatFor(cls) === Habitat.FLAT;

/** Place a lattice of trays over [-half, half]^2. `sample(x, y)` is the terrain query; cells whose class is `water` or `none` are marked unusable.
 *  Returns two seed grids with identical seeds (`grid` with fear, `ctrl` without) and per-tray bookkeeping. Deterministic in (seed, spacing, sample). */
export function placeTrays({ sample, half = 1000, spacingM = TRAY.SPACING_M, seed = 1, skip = ['water', 'none'] } = {}) {
  const cls = [];
  const habitatAt = (x, y) => { const c = coverClassOf(sample(x, y)); cls.push(c); return habitatFor(c); };
  // createSeedGrid walks j then i, so `cls` is filled in grid order
  const grid = GUD.createSeedGrid({ cellM: spacingM, half, seed, habitatAt });
  const n = grid.n, N = n * n;
  const ctrl = { ...grid, d: Float32Array.from(grid.d) };
  return {
    grid, ctrl, n, cellM: spacingM, half, cls,
    usable: Uint8Array.from(cls, (c) => (skip.includes(c) ? 0 : 1)),
    exposureS: new Float64Array(N), // forager-seconds spent within reach
    fearSum: new Float64Array(N), // sum of forager fear x seconds, for the mean fear met at the tray
    N,
  };
}

/** Tray centre of cell k. */
export const centre = (T, k) => [-T.half + ((k % T.n) + 0.5) * T.cellM, -T.half + (Math.floor(k / T.n) + 0.5) * T.cellM];

/** Feed `dt` sim seconds of foragers into the trays. `animals` = [{id, x, y, state, taken?}], `fearOf(id)` in 0..1. A forager is any animal for which
 *  `isForager(a)` holds (default: state 'forage', not taken). Read-only on its inputs; mutates only the trays. */
export function stepTrays(T, animals, fearOf, dt, { isForager = (a) => a.state === 'forage' && !a.taken, riskFor = (hab) => GUD.riskCostFor(hab, 0, false),
  fearK = TRAY.FEAR_K, harvestX = TRAY.HARVEST_X, timeX = TRAY.TIME_X, radiusX = TRAY.RADIUS_X } = {}) {
  const R = radiusX * T.cellM, span = Math.ceil(R / T.cellM), harvestRate = GUD.CONST.HARVEST_RATE * harvestX;
  for (const a of animals) {
    if (!isForager(a)) continue;
    const f = Math.max(0, Math.min(1, fearOf(a.id) || 0));
    const ci = Math.floor((a.x + T.half) / T.cellM), cj = Math.floor((a.y + T.half) / T.cellM);
    for (let j = cj - span; j <= cj + span; j++) for (let i = ci - span; i <= ci + span; i++) {
      if (i < 0 || j < 0 || i >= T.n || j >= T.n) continue;
      const k = j * T.n + i;
      if (!T.usable[k]) continue;
      const cx = -T.half + (i + 0.5) * T.cellM, cy = -T.half + (j + 0.5) * T.cellM;
      if (Math.hypot(a.x - cx, a.y - cy) > R) continue;
      const base = riskFor(T.grid.hab[k]);
      GUD.forage(T.grid, cx, cy, dt * timeX, { harvestRate, riskCost: base + fearK * f });
      GUD.forage(T.ctrl, cx, cy, dt * timeX, { harvestRate, riskCost: base });
      T.exposureS[k] += dt; T.fearSum[k] += f * dt;
    }
  }
}

/** Distance (m) from each tray to the nearest tray of a different cover class, capped at `maxCells` lattice steps (returns maxCells x spacing when none). */
export function edgeDistance(T, maxCells = 6) {
  const out = new Float32Array(T.N);
  for (let j = 0; j < T.n; j++) for (let i = 0; i < T.n; i++) {
    const k = j * T.n + i, c = T.cls[k];
    let best = maxCells * T.cellM;
    for (let dj = -maxCells; dj <= maxCells; dj++) for (let di = -maxCells; di <= maxCells; di++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= T.n || jj >= T.n || T.cls[jj * T.n + ii] === c) continue;
      const d = Math.hypot(di, dj) * T.cellM; if (d < best) best = d;
    }
    out[k] = best;
  }
  return out;
}
/** Distance (m) from each tray to the nearest of `points` [{x, y}]; Infinity with no points. */
export function distanceTo(T, points) {
  const out = new Float32Array(T.N).fill(Infinity);
  for (let k = 0; k < T.N; k++) { const [x, y] = centre(T, k); for (const p of points) { const d = Math.hypot(p.x - x, p.y - y); if (d < out[k]) out[k] = d; } }
  return out;
}

/** Per-tray result: visited trays (exposure >= minVisitS) with their GUD (with fear), control GUD (no fear), initial seed, exposure and mean fear met. */
export function trayTable(T, { minVisitS = TRAY.MIN_VISIT_S } = {}) {
  const rows = [];
  for (let k = 0; k < T.N; k++) {
    if (!T.usable[k]) continue;
    const [x, y] = centre(T, k), vis = T.exposureS[k] >= minVisitS;
    rows.push({ k, x, y, cls: T.cls[k], hab: T.grid.hab[k], d0: T.grid.d0[k], gud: T.grid.d[k], gudCtrl: T.ctrl.d[k], exposureS: T.exposureS[k], meanFear: T.exposureS[k] > 0 ? T.fearSum[k] / T.exposureS[k] : 0, visited: vis });
  }
  return rows;
}

/** Mean of `pick(row)` over `rows` grouped by `key(row)`: [{key, n, mean}] sorted by key. */
export function groupMean(rows, key, pick) {
  const m = new Map();
  for (const r of rows) { const g = key(r), v = pick(r); if (!Number.isFinite(v)) continue; const e = m.get(g) || { key: g, n: 0, sum: 0 }; e.n++; e.sum += v; m.set(g, e); }
  return [...m.values()].map((e) => ({ key: e.key, n: e.n, mean: e.sum / e.n })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
