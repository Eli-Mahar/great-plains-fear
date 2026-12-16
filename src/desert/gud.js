// Desert giving-up densities (docs/DESERT-PLAN.md §5.4): the seed left in a patch when a forager stops is the measured landscape of fear.
// Brown 1988: a forager quits a patch when its harvest rate H falls to C + P + MOC (metabolic cost + predation cost + missed opportunity).
// GUDs are higher in the open than under bush; moon effects are inconsistent across studies (hence `moonEffect`). Pure and seeded. Magnitudes illustrative.
import { Habitat } from './ids.js';

export const CONST = Object.freeze({
  SEED_G: Object.freeze({ [Habitat.FLAT]: 1.5, [Habitat.BUSH]: 4, [Habitat.WASH]: 5, [Habitat.BAJADA]: 2, [Habitat.MOUND]: 3 }), // illustrative: g of seed per cell; richer under bush and in the wash
  SEED_NOISE: 0.3, // illustrative: +/- fractional spread per cell
  HALF_SAT_G: 2, // illustrative: density at which the harvest rate is half its maximum (diminishing returns)
  HARVEST_RATE: 0.02, // illustrative: maximum harvest rate, g/s
  METABOLIC_COST: 0.002, // illustrative: C, g/s equivalent
  MISSED_OPP: 0.001, // illustrative: MOC, g/s equivalent
  RISK: Object.freeze({ [Habitat.FLAT]: 0.006, [Habitat.BUSH]: 0.002, [Habitat.WASH]: 0.003, [Habitat.BAJADA]: 0.004, [Habitat.MOUND]: 0.002 }), // illustrative: P, g/s equivalent; open > bush
  MOON_OPEN_GAIN: 0.6, // illustrative: open-ground risk rises by this fraction at full light when moonEffect; bush unchanged
});

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const defaultForager = () => ({ harvestRate: CONST.HARVEST_RATE, metabolicCost: CONST.METABOLIC_COST, riskCost: CONST.RISK[Habitat.FLAT], missedOpp: CONST.MISSED_OPP });

/** Predation cost P of a patch: higher in the open than under bush, and higher still in the open in bright light when `moonEffect`. */
export function riskCostFor(habitat, light, moonEffect = true) {
  const base = CONST.RISK[habitat] ?? CONST.RISK[Habitat.FLAT];
  const open = habitat === Habitat.FLAT;
  return open && moonEffect ? base * (1 + CONST.MOON_OPEN_GAIN * Math.max(0, Math.min(1, light))) : base;
}

/** Harvest rate at density d: a Holling type II curve, diminishing as the patch is depleted. */
export const harvestAt = (d, harvestRate = CONST.HARVEST_RATE) => harvestRate * d / (d + CONST.HALF_SAT_G);

/** Closed-form quitting density: H(q) = C + P + MOC gives q = K cost / (a - cost). Infinity when the cost exceeds the best harvest rate. */
export function quitDensity({ harvestRate = CONST.HARVEST_RATE, metabolicCost = CONST.METABOLIC_COST, riskCost = 0, missedOpp = CONST.MISSED_OPP } = {}) {
  const cost = metabolicCost + riskCost + missedOpp;
  return cost >= harvestRate ? Infinity : CONST.HALF_SAT_G * cost / (harvestRate - cost);
}

/** A square grid of seed patches over [-half, half]^2. `habitatAt(x, y)` returns a Habitat (default: open flat). */
export function createSeedGrid({ cellM = 10, half = 1000, seed = 1, habitatAt = () => Habitat.FLAT } = {}) {
  const n = Math.max(1, Math.ceil((2 * half) / cellM));
  const rng = mulberry(seed);
  const d0 = new Float32Array(n * n), d = new Float32Array(n * n), hab = new Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, h = habitatAt(-half + (i + 0.5) * cellM, -half + (j + 0.5) * cellM);
    hab[k] = h;
    d0[k] = d[k] = (CONST.SEED_G[h] ?? CONST.SEED_G[Habitat.FLAT]) * (1 + CONST.SEED_NOISE * (rng() * 2 - 1));
  }
  return { cellM, half, n, d, d0, hab };
}

export function cellIndex(grid, x, y) {
  const i = Math.floor((x + grid.half) / grid.cellM), j = Math.floor((y + grid.half) / grid.cellM);
  return i < 0 || j < 0 || i >= grid.n || j >= grid.n ? -1 : j * grid.n + i;
}
/** Seed density currently left at a point (the GUD once foraging there has stopped); 0 outside the grid. */
export function gudAt(grid, x, y) { const k = cellIndex(grid, x, y); return k < 0 ? 0 : grid.d[k]; }

/** Forage a point for `dt` seconds. Harvests with diminishing returns and never below the quitting density; `quit` is true once H <= C + P + MOC. */
export function forage(grid, x, y, dt, opts = {}) {
  const k = cellIndex(grid, x, y);
  if (k < 0) return { eaten: 0, quit: true, density: 0 };
  const o = { ...defaultForager(), ...opts }, cost = o.metabolicCost + o.riskCost + o.missedOpp;
  const dens = grid.d[k], H = harvestAt(dens, o.harvestRate);
  if (H <= cost) return { eaten: 0, quit: true, density: dens };
  const q = quitDensity(o);
  const eaten = Math.min(dens - q, H * dt);
  grid.d[k] = dens - eaten;
  return { eaten, quit: grid.d[k] - q < 1e-9, density: grid.d[k] };
}
