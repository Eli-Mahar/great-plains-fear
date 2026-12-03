// Invertebrate drift: a food layer carried by the current (RIVER-PLAN §5 extension). Pure, deterministic (no randomness at all), no sim imports.
// A grid of drift density (items per cell, relative units) is advected by a flow function (semi-Lagrangian, so any step size is stable), produced in
// productive habitat (sand borders, weedbeds: the caller passes source(x, y) -> items per second), relaxes toward a background level, and is eaten by
// fish facing upstream, which leaves a food shadow downstream of a feeding school. Behavioural drift is higher at night (natural history [mem, check]:
// many stream invertebrates enter the drift after dark); the magnitude is illustrative. Every constant is illustrative.
import { light, hourAt, DIEL } from './diel.js';

export const DRIFT = Object.freeze({
  CELL_M: 10, // illustrative grid size
  BACKGROUND: 0.2, // illustrative: ambient drift density by day (items per cell)
  NIGHT_MULT: 3, // illustrative: behavioural drift at night relative to day [mem, check]
  RELAX_S: 1800, // illustrative: time constant for density to relax toward the (diel) background (settling, leaving the drift)
  MAX: 50, // illustrative cap on one cell
});

/**
 * createDrift({x0, y0, x1, y1, cell, source, isWater, background, nightMult, startH}) ->
 * { step(dt, t, flowFn, stage), eat(x, y, ratePerS, dt), get(x, y), grid, reset, nightFactor(t), setStartH(h) }.
 * flowFn(x, y, stage) -> {vx, vy} (m/s); at wiring, flow.js velocity. source(x, y) -> items/s into the cell at (x, y) (default none).
 * isWater(x, y) -> boolean (default all water); land cells hold no drift. grid: { nx, ny, cell, x0, y0, data: Float32Array } (row-major, row = y).
 */
export function createDrift({ x0 = -1000, y0 = -1000, x1 = 1000, y1 = 1000, cell = DRIFT.CELL_M, source = null, isWater = null,
  background = DRIFT.BACKGROUND, nightMult = DRIFT.NIGHT_MULT, startH = DIEL.START_H } = {}) {
  const nx = Math.max(1, Math.round((x1 - x0) / cell)), ny = Math.max(1, Math.round((y1 - y0) / cell));
  let data = new Float32Array(nx * ny), tmp = new Float32Array(nx * ny);
  const cx = (i) => x0 + (i + 0.5) * cell, cy = (j) => y0 + (j + 0.5) * cell;
  const water = new Uint8Array(nx * ny), src = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    water[j * nx + i] = !isWater || isWater(cx(i), cy(j)) ? 1 : 0;
    src[j * nx + i] = source && water[j * nx + i] ? Math.max(0, source(cx(i), cy(j)) || 0) : 0;
  }
  const reset = () => { for (let k = 0; k < data.length; k++) data[k] = water[k] ? background : 0; };
  reset();
  const idx = (x, y) => {
    const i = Math.floor((x - x0) / cell), j = Math.floor((y - y0) / cell);
    return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i;
  };
  let clockH = startH; // the hour the run clock started at; setStartH moves it when the user sets the hour or Reset restores the default
  const nightFactor = (t) => 1 + (nightMult - 1) * (1 - light(hourAt(clockH, t)));
  // bilinear sample of the old field at a world point, with `outside` for points beyond the domain (inflow)
  function sample(f, x, y, outside) {
    const fx = (x - x0) / cell - 0.5, fy = (y - y0) / cell - 0.5;
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const at = (a, b) => (a < 0 || b < 0 || a >= nx || b >= ny ? outside : f[b * nx + a]);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  }

  function step(dt, t, flowFn, stage = 1) {
    const target = background * nightFactor(t);
    const relax = 1 - Math.exp(-dt / DRIFT.RELAX_S);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!water[k]) { tmp[k] = 0; continue; }
      let v = data[k];
      if (flowFn) {
        const f = flowFn(cx(i), cy(j), stage) || {};
        const vx = Number.isFinite(f.vx) ? f.vx : 0, vy = Number.isFinite(f.vy) ? f.vy : 0;
        if (vx !== 0 || vy !== 0) v = sample(data, cx(i) - vx * dt, cy(j) - vy * dt, target);
      }
      v += (target - v) * relax + src[k] * nightFactor(t) * dt;
      tmp[k] = v < 0 ? 0 : v > DRIFT.MAX ? DRIFT.MAX : v;
    }
    const s = data; data = tmp; tmp = s;
    grid.data = data;
  }
  /** A fish eats up to ratePerS * dt items from the cell at (x, y); returns the amount taken (never more than the cell holds). */
  function eat(x, y, ratePerS, dt) {
    const k = idx(x, y);
    if (k < 0 || !water[k]) return 0;
    const a = Math.max(0, Math.min(data[k], ratePerS * dt));
    data[k] -= a;
    return a;
  }
  const get = (x, y) => { const k = idx(x, y); return k < 0 ? 0 : data[k]; };
  const grid = { nx, ny, cell, x0, y0, data };
  return { step, eat, get, grid, reset, nightFactor, setStartH(h) { if (Number.isFinite(h)) clockH = h; } };
}
