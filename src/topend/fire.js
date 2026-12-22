// Top End fire automaton (TOPEND-PLAN §5.1, §8). Pure: no DOM, no sim imports, only ids.js. A 200 x 200 grid of 10 m cells over the frame;
// each cell gets an ignition TIME from its already-burning neighbours (a Dijkstra / minimal-travel-time front on a 16-neighbour stencil), so
// fronts are elliptical, not square, and step() only touches the cells whose event time has arrived (two binary heaps: pending ignitions and
// burn-outs), never all 40,000 cells. snapshot() and preburn() are the only O(N^2) calls. Deterministic for a seed: every random choice is a
// hash of (seed, cell, salt), so it does not depend on event order (an extra ignition can only make cells burn earlier, never prevent one).
// Rates, residence and regrowth are illustrative (marked) unless ids.js SPREAD (Kapalga intensities, Williams & Cook 2001; RESEARCH §22.5) is cited.
import { Burn, FIRE_GRID, Season, SPREAD } from './ids.js';

const N = FIRE_GRID.N, CELL = FIRE_GRID.CELL_M, X0 = FIRE_GRID.X0, Y0 = FIRE_GRID.Y0, NN = N * N;
const BLK = 5, NB = N / BLK; // 50 m blocks: the coarse spatial index for frontDistance
const DAY = 86400;

export const CONST = Object.freeze({
  REF_WIND_MS: 4, // illustrative: wind at which SPREAD.headMs applies (the ids.js rates are for moderate wind)
  WIND_MIN_FACTOR: 0.35, WIND_MAX_FACTOR: 2.5, // illustrative: head rate = headMs * clamp(0.35 + 0.65 * speed / 4)
  FLANK: 0.3, BACK: 0.1, // flank rate 0.3x head, back rate 0.1x head (task brief; backing fires in grass are slow; illustrative)
  ANISO_WIND_MS: 2, // illustrative: wind speed at which the ellipse is fully formed (calm air gives a near-circular, slow front)
  FUEL_BASE: 0.4, FUEL_GAIN: 0.6, // rate scales 0.4 + 0.6 * fuel (illustrative)
  JITTER: 0.15, // illustrative: +-15% per-cell rate noise so fronts are not perfectly smooth
  EARLY_SKIP_BASE: 0.15, EARLY_SKIP_FUEL: 0.5, // early dry: a cell never ignites when its seeded value < 0.15 + 0.5 (1 - fuel): patchy, refuges (illustrative; TOPEND-PLAN §1, §5)
  MIN_FUEL: 0.05, // illustrative: below this a cell cannot carry fire in any season
  FLAME_DEPTH_BASE_M: 4, FLAME_DEPTH_PER_FLAME_M: 5, // illustrative flame-zone depth (m) = 4 + 5 * flameM; residence = depth / head rate
  BREAK_SUB_M: 3.3, // sub-sample offset for firebreak detection (a third of a cell)
  RESIDENCE_MIN_S: 20, RESIDENCE_MAX_S: 60, // illustrative (task brief 20-60 s)
  SPOT_P: 0.0015, // illustrative: chance a newly burning cell throws an ember (late dry, wind >= SPOT_MIN_WIND_MS only)
  SPOT_MIN_WIND_MS: 2, SPOT_MIN_M: 60, SPOT_MAX_M: 200, SPOT_ANGLE_DEG: 15, SPOT_DELAY_S: Object.freeze([8, 25]), // illustrative; spotting distance illustrative (no savanna number in the evidence texts)
  // Ground cover after fire as a share of pre-burn cover, piecewise linear in days (Leahy et al. 2015 Wildl Res 42:705, full text: 1.9% at 1
  // month and 7.4% at 3 months after a high-intensity fire, 12.7% and 20.3% after a patchy low-intensity one; RESEARCH §22.3). The value at
  // day 0 and the full return by ~1 year (after the wet season's growth) are illustrative; one site, April-July, unreplicated.
  COVER_KNOTS_LATE: Object.freeze([[0, 0.01], [30, 0.019], [90, 0.074], [365, 1]]),
  COVER_KNOTS_EARLY: Object.freeze([[0, 0.10], [30, 0.127], [90, 0.203], [365, 1]]),
  PLUME_BASE_M: 100, PLUME_RISE_M: 500, // illustrative: plume height = (100 + 500 sqrt(I/8000)) scaled 0.5-1 by cluster size
  SMOKE_BLOCK_CELLS: 10, SMOKE_MAX_COLUMNS: 40,
  SMOKE_RANGE_M: 3000, // illustrative: detectability falls to 0 at ~3 km (TOPEND-PLAN §8); higher foragers see farther
  FRONT_SAMPLE: 400,
});

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const clamp01 = (x) => clamp(x, 0, 1);
/** Integer hash -> [0,1): seeded, order independent. */
function hash01(a, seed, salt) {
  let h = (Math.imul(a ^ seed, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

// 16-neighbour stencil: 8 king moves + 8 knight moves; travel time = distance / rate(direction), so the front is rounded.
const DX = [], DY = [], DIST = [], MID = []; // MID: intermediate cells that must not both be unburnable (stops leaks through thin barriers)
for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]]) {
  DX.push(dx); DY.push(dy); DIST.push(CELL * Math.hypot(dx, dy));
  if (Math.abs(dx) === 1 && Math.abs(dy) === 1) MID.push([[dx, 0], [0, dy]]);
  else if (Math.abs(dx) === 2) MID.push([[dx / 2, 0], [dx / 2, dy]]);
  else if (Math.abs(dy) === 2) MID.push([[0, dy / 2], [dx, dy / 2]]);
  else MID.push(null);
}

class MinHeap {
  constructor() { this.t = new Float64Array(1024); this.c = new Int32Array(1024); this.n = 0; this.lastT = 0; }
  get top() { return this.n ? this.t[0] : Infinity; }
  push(t, c) {
    if (this.n === this.t.length) { const nt = new Float64Array(this.n * 2), nc = new Int32Array(this.n * 2); nt.set(this.t); nc.set(this.c); this.t = nt; this.c = nc; }
    let i = this.n++;
    while (i > 0) { const p = (i - 1) >> 1; if (this.t[p] <= t) break; this.t[i] = this.t[p]; this.c[i] = this.c[p]; i = p; }
    this.t[i] = t; this.c[i] = c;
  }
  pop() { // returns the cell; its time is in this.lastT
    const c0 = this.c[0]; this.lastT = this.t[0];
    const n = --this.n;
    if (n > 0) {
      const t = this.t[n], c = this.c[n]; let i = 0;
      for (;;) {
        let k = 2 * i + 1; if (k >= n) break;
        if (k + 1 < n && this.t[k + 1] < this.t[k]) k++;
        if (this.t[k] >= t) break;
        this.t[i] = this.t[k]; this.c[i] = this.c[k]; i = k;
      }
      this.t[i] = t; this.c[i] = c;
    }
    return c0;
  }
}

const cellX = (i) => X0 + (i + 0.5) * CELL, cellY = (j) => Y0 + (j + 0.5) * CELL;
const windVec = (dirDeg) => { const a = (dirDeg * Math.PI) / 180; return [Math.sin(a), Math.cos(a)]; }; // compass: 0 = north (+y), 90 = east; direction the wind blows TOWARD

export function createFire({ seed = 1, season = Season.EARLY_DRY, wind = { dirDeg: 315, speedMs: 4 }, fuelAt, burnableAt } = {}) {
  const sd = (seed | 0) >>> 0;
  let now = 0, seas = season, wDir = wind.dirDeg, wSpd = wind.speedMs;

  const state = new Uint8Array(NN), fuel = new Float32Array(NN), jit = new Float32Array(NN);
  const igniteT = new Float64Array(NN).fill(Infinity); // best pending ignition time
  const endT = new Float64Array(NN); // burn-out time (BURNING) / time it went black (BURNT; negative for preburn)
  const burntSeason = new Uint8Array(NN); // 0 early-dry burn, 1 late-dry burn
  let nBurning = 0, nBurnt = 0, nUnburnt = 0, nSpots = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const c = j * N + i, x = cellX(i), y = cellY(j);
    // A cell is a firebreak if any of 9 sub-samples is unburnable: thin breaks (a 6 m graded track, a 12 m creek) fall between 10 m cell
    // centres, and sampling only the centre let fire cross them (release review B1).
    let ok = true;
    if (burnableAt) for (let sj = -1; sj <= 1 && ok; sj++) for (let si = -1; si <= 1 && ok; si++) if (!burnableAt(x + si * CONST.BREAK_SUB_M, y + sj * CONST.BREAK_SUB_M)) ok = false;
    state[c] = ok ? Burn.UNBURNT : Burn.UNBURNABLE;
    fuel[c] = ok ? clamp01(fuelAt ? fuelAt(x, y) : 1) : 0;
    jit[c] = 1 + CONST.JITTER * (2 * hash01(c, sd, 1) - 1);
    if (ok) nUnburnt++;
  }
  const burnList = new Int32Array(NN), burnPos = new Int32Array(NN).fill(-1);
  const blockCount = new Int32Array(NB * NB);
  const pending = new MinHeap(), burnouts = new MinHeap();
  let version = 0, smokeVer = -1, smokeCache = [];

  // Rate of spread (m/s) per stencil direction for the current season and wind. Head = SPREAD.headMs scaled by wind (ref 4 m/s) -> an ellipse in
  // rate-vs-direction: c = cos(angle to the wind): c = 1 head (1.0), c = 0 flank (0.3), c = -1 back (0.1); linear in c between. Calm air blends to
  // an isotropic 0.3 so a no-wind fire is slow and round.
  const rateTbl = new Float64Array(16);
  let headNow = 0;
  function buildRates() {
    const [wx, wy] = windVec(wDir), sp = SPREAD[seas];
    const wf = clamp(CONST.WIND_MIN_FACTOR + (1 - CONST.WIND_MIN_FACTOR) * (wSpd / CONST.REF_WIND_MS), CONST.WIND_MIN_FACTOR, CONST.WIND_MAX_FACTOR);
    const aniso = clamp01(wSpd / CONST.ANISO_WIND_MS);
    headNow = sp.headMs * wf;
    for (let k = 0; k < 16; k++) {
      const c = (DX[k] * wx + DY[k] * wy) / Math.hypot(DX[k], DY[k]);
      const shape = c >= 0 ? CONST.FLANK + (1 - CONST.FLANK) * c : CONST.FLANK + (CONST.FLANK - CONST.BACK) * c;
      rateTbl[k] = headNow * (CONST.FLANK + aniso * (shape - CONST.FLANK));
    }
  }
  buildRates();

  /** Can cell c ever ignite from its neighbours (seeded, per season)? Early dry skips cells with low fuel (islands); late dry burns all fuelled cells. */
  function ignitable(c) {
    if (fuel[c] < CONST.MIN_FUEL) return false;
    if (seas === Season.LATE_DRY || !SPREAD[seas].patchy) return true;
    return hash01(c, sd, 2) >= CONST.EARLY_SKIP_BASE + CONST.EARLY_SKIP_FUEL * (1 - fuel[c]);
  }
  const blockOf = (c) => ((((c / N) | 0) / BLK) | 0) * NB + (((c % N) / BLK) | 0);

  function relax(c, t) {
    const ci = c % N, cj = (c / N) | 0;
    for (let k = 0; k < 16; k++) {
      const ni = ci + DX[k], nj = cj + DY[k];
      if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
      const n = nj * N + ni;
      if (state[n] !== Burn.UNBURNT || !ignitable(n)) continue;
      const m = MID[k];
      if (m) {
        const a = (cj + m[0][1]) * N + ci + m[0][0], b = (cj + m[1][1]) * N + ci + m[1][0];
        if (state[a] === Burn.UNBURNABLE && state[b] === Burn.UNBURNABLE) continue;
      }
      const rate = rateTbl[k] * (CONST.FUEL_BASE + CONST.FUEL_GAIN * fuel[n]) * jit[n];
      if (rate <= 1e-6) continue;
      const tt = t + DIST[k] / rate;
      if (tt < igniteT[n]) { igniteT[n] = tt; pending.push(tt, n); }
    }
  }

  function light(c, t) {
    state[c] = Burn.BURNING; nUnburnt--; nBurning++;
    burntSeason[c] = seas === Season.LATE_DRY ? 1 : 0;
    burnPos[c] = nBurning - 1; burnList[nBurning - 1] = c; blockCount[blockOf(c)]++;
    const res = clamp((CONST.FLAME_DEPTH_BASE_M + CONST.FLAME_DEPTH_PER_FLAME_M * SPREAD[seas].flameM) / Math.max(headNow, 0.05), CONST.RESIDENCE_MIN_S, CONST.RESIDENCE_MAX_S) * (0.85 + 0.3 * hash01(c, sd, 7));
    endT[c] = t + res; burnouts.push(t + res, c);
    version++;
    relax(c, t);
    if (seas === Season.LATE_DRY && wSpd >= CONST.SPOT_MIN_WIND_MS && hash01(c, sd, 3) < CONST.SPOT_P) spot(c, t);
  }

  /** Ember throw: downwind only, 60-200 m, +-15 deg, landing 8-25 s later. Ignites the target cell if it can burn. */
  function spot(c, t) {
    const [wx, wy] = windVec(wDir);
    const a = ((hash01(c, sd, 5) * 2 - 1) * CONST.SPOT_ANGLE_DEG * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    const d = CONST.SPOT_MIN_M + (CONST.SPOT_MAX_M - CONST.SPOT_MIN_M) * hash01(c, sd, 4);
    const x = cellX(c % N) + d * (wx * ca - wy * sa), y = cellY((c / N) | 0) + d * (wx * sa + wy * ca);
    const i = Math.floor((x - X0) / CELL), j = Math.floor((y - Y0) / CELL);
    if (i < 0 || j < 0 || i >= N || j >= N) return;
    const n = j * N + i;
    if (state[n] !== Burn.UNBURNT || fuel[n] < CONST.MIN_FUEL) return;
    const tt = t + CONST.SPOT_DELAY_S[0] + (CONST.SPOT_DELAY_S[1] - CONST.SPOT_DELAY_S[0]) * hash01(c, sd, 6);
    if (tt < igniteT[n]) { igniteT[n] = tt; pending.push(tt, n); nSpots++; }
  }

  function burnOut(c, t) {
    state[c] = Burn.BURNT; nBurning--; nBurnt++; endT[c] = t;
    const p = burnPos[c], last = burnList[nBurning];
    burnList[p] = last; burnPos[last] = p; burnPos[c] = -1; blockCount[blockOf(c)]--;
    version++;
  }

  const cellAt = (x, y) => { const i = Math.floor((x - X0) / CELL), j = Math.floor((y - Y0) / CELL); return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; };

  function igniteCell(c) {
    if (c < 0 || state[c] !== Burn.UNBURNT || fuel[c] <= 0) return false; // lit by hand even where early-dry skips would leave it
    if (now < igniteT[c]) { igniteT[c] = now; pending.push(now, c); }
    return true;
  }

  function nearest(x, y) {
    if (!nBurning) return null;
    const bw = BLK * CELL, bx = clamp(Math.floor((x - X0) / bw), 0, NB - 1), by = clamp(Math.floor((y - Y0) / bw), 0, NB - 1);
    let best = Infinity, bc = -1;
    for (let r = 0; r <= NB; r++) {
      if (bc >= 0 && best <= (r - 1) * bw) break;
      for (let dy = -r; dy <= r; dy++) {
        const yy = by + dy; if (yy < 0 || yy >= NB) continue;
        const step = dy === -r || dy === r ? 1 : Math.max(1, 2 * r);
        for (let dx = -r; dx <= r; dx += step) {
          const xx = bx + dx; if (xx < 0 || xx >= NB) continue;
          if (!blockCount[yy * NB + xx]) continue;
          for (let cj = yy * BLK; cj < yy * BLK + BLK; cj++) for (let ci = xx * BLK; ci < xx * BLK + BLK; ci++) {
            const c = cj * N + ci;
            if (state[c] !== Burn.BURNING) continue;
            const ddx = cellX(ci) - x, ddy = cellY(cj) - y, d2 = ddx * ddx + ddy * ddy;
            if (d2 < best * best) { best = Math.sqrt(d2); bc = c; }
          }
        }
      }
    }
    return bc < 0 ? null : { cell: bc, x: cellX(bc % N), y: cellY((bc / N) | 0), d: best };
  }

  function buildSmoke() {
    const bs = CONST.SMOKE_BLOCK_CELLS, nb = N / bs, cnt = new Int32Array(nb * nb), sx = new Float64Array(nb * nb), sy = new Float64Array(nb * nb);
    for (let k = 0; k < nBurning; k++) { const c = burnList[k], i = c % N, j = (c / N) | 0, b = ((j / bs) | 0) * nb + ((i / bs) | 0); cnt[b]++; sx[b] += cellX(i); sy[b] += cellY(j); }
    const [wx, wy] = windVec(wDir), I = SPREAD[seas].intensityKWm, base = Math.sqrt(I / 8000);
    const cols = [];
    for (let b = 0; b < cnt.length; b++) {
      const n = cnt[b]; if (!n) continue;
      const h = (CONST.PLUME_BASE_M + CONST.PLUME_RISE_M * base) * (0.5 + 0.5 * Math.min(1, n / 15));
      const lean = h * clamp(wSpd / 6, 0.15, 1.5) * 0.7; // the plume top leans downwind
      cols.push({ x: sx[b] / n, y: sy[b] / n, h, r: 25 + 10 * Math.sqrt(n), strength: clamp01(Math.sqrt(n / 30)) * (0.6 + 0.4 * Math.min(1, I / 8000)), dx: wx * lean, dy: wy * lean, n });
    }
    cols.sort((a, b) => b.n - a.n);
    smokeCache = cols.slice(0, CONST.SMOKE_MAX_COLUMNS).map(({ n, ...c }) => c);
    smokeVer = version;
  }
  const smokeNow = () => { if (smokeVer !== version) buildSmoke(); return smokeCache; };

  return {
    time: () => now,
    setWind(dirDeg, speedMs) { wDir = dirDeg; wSpd = speedMs; buildRates(); version++; },
    setSeason(s) { if (SPREAD[s]) { seas = s; buildRates(); version++; } },
    ignite(x, y) { return igniteCell(cellAt(x, y)); },
    igniteLine(x0, y0, x1, y1) {
      const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(len / (CELL * 0.5))); let k = 0;
      for (let s = 0; s <= n; s++) if (igniteCell(cellAt(x0 + ((x1 - x0) * s) / n, y0 + ((y1 - y0) * s) / n))) k++;
      return k;
    },
    step(dtS) {
      if (!(dtS > 0)) return;
      now += dtS;
      while (pending.n && pending.top <= now) {
        const c = pending.pop(), t = pending.lastT;
        if (state[c] !== Burn.UNBURNT || t > igniteT[c] + 1e-9) continue;
        light(c, t);
      }
      while (burnouts.n && burnouts.top <= now) { const c = burnouts.pop(); burnOut(c, burnouts.lastT); }
    },
    stateAt(x, y) { const c = cellAt(x, y); return c < 0 ? Burn.UNBURNABLE : state[c]; },
    burntAgeAt(x, y) { const c = cellAt(x, y); if (c < 0) return Infinity; return state[c] === Burn.BURNT ? now - endT[c] : state[c] === Burn.BURNING ? 0 : Infinity; },
    /** Cover multiplier 0..1: UNBURNT/UNBURNABLE 1, BURNING 0, BURNT: Leahy 2015's measured regrowth (CONST.COVER_KNOTS_*), back to full by about a year. */
    coverFactor(x, y) {
      const c = cellAt(x, y); if (c < 0) return 1;
      const s = state[c]; if (s === Burn.BURNING) return 0; if (s !== Burn.BURNT) return 1;
      const K = burntSeason[c] ? CONST.COVER_KNOTS_LATE : CONST.COVER_KNOTS_EARLY, a = Math.max(0, now - endT[c]) / DAY;
      for (let k = 1; k < K.length; k++) if (a <= K[k][0]) return K[k - 1][1] + (K[k][1] - K[k - 1][1]) * ((a - K[k - 1][0]) / (K[k][0] - K[k - 1][0]));
      return 1;
    },
    /** Season the cell burnt in (Season.*), or null if not burnt (extra to the contract; scarPull reads scar intensity from it). */
    burnSeasonAt(x, y) { const c = cellAt(x, y); return c < 0 || state[c] !== Burn.BURNT ? null : burntSeason[c] ? Season.LATE_DRY : Season.EARLY_DRY; },
    front() {
      const out = [], n = Math.min(nBurning, CONST.FRONT_SAMPLE), stride = nBurning / Math.max(n, 1);
      for (let k = 0; k < n; k++) { const c = burnList[Math.floor(k * stride)]; out.push({ x: cellX(c % N), y: cellY((c / N) | 0) }); }
      return out;
    },
    frontDistance(x, y) { const r = nearest(x, y); return r ? r.d : Infinity; },
    /** Nearest burning cell: { x, y, d, cell } or null (extra to the contract; forage.js uses it to tell ahead from behind). */
    nearestFront(x, y) { return nearest(x, y); },
    /** Unit vector the fire is moving at the nearest front point: away from burnt neighbours toward unburnt ones (7 x 7 window), plus a little wind. */
    heading(x, y) {
      const [wx, wy] = windVec(wDir), r = nearest(x, y);
      if (!r) return { x: wx, y: wy };
      const ci = r.cell % N, cj = (r.cell / N) | 0; let vx = 0, vy = 0;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        if (!dx && !dy) continue;
        const i = ci + dx, j = cj + dy; if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const s = state[j * N + i], w = s === Burn.UNBURNT ? 1 : s === Burn.BURNT ? -1 : 0, d = Math.hypot(dx, dy);
        vx += (w * dx) / d; vy += (w * dy) / d;
      }
      const m = Math.hypot(vx, vy) || 1; vx = vx / m + 0.3 * wx; vy = vy / m + 0.3 * wy;
      const L = Math.hypot(vx, vy);
      return L < 1e-6 ? { x: wx, y: wy } : { x: vx / L, y: vy / L };
    },
    /** Plume columns [{x, y (base), h (m), r (m), strength 0..1, dx, dy (lean of the top, downwind)}]; height grows with SPREAD.intensityKWm. */
    smoke() { return smokeNow().map((c) => ({ ...c })); },
    /** Detectability 0..1 of the fire for a forager at (x, y, alt): per column strength * (1 - d/range)^2, d from the column core, range 3 km (alt widens it); combined as 1 - prod(1 - c). */
    smokeCue(x, y, alt = 0) {
      const cols = smokeNow(); if (!cols.length) return 0;
      const range = CONST.SMOKE_RANGE_M * (0.6 + 0.4 * clamp01(alt / 100)); let miss = 1;
      for (const c of cols) {
        const d = Math.max(0, Math.hypot(x - (c.x + 0.5 * c.dx), y - (c.y + 0.5 * c.dy)) - c.r), f = Math.max(0, 1 - d / range);
        miss *= 1 - c.strength * f * f;
      }
      return 1 - miss;
    },
    stats() { return { burning: nBurning, burnt: nBurnt, unburnt: nUnburnt, areaBurntHa: ((nBurning + nBurnt) * CELL * CELL) / 1e4, headRateMs: headNow, spotFires: nSpots }; },
    snapshot() {
      const age = new Float32Array(NN);
      for (let c = 0; c < NN; c++) age[c] = state[c] === Burn.BURNT ? now - endT[c] : state[c] === Burn.BURNING ? 0 : Infinity;
      const ign = new Float32Array(NN).fill(Infinity); // seconds since the cell ignited (burning or burnt); Infinity if never lit by the model (unburnt, or an old preburn scar)
      for (let c = 0; c < NN; c++) if ((state[c] === Burn.BURNING || state[c] === Burn.BURNT) && igniteT[c] < Infinity) ign[c] = Math.max(0, now - igniteT[c]);
      return { nx: N, ny: N, cell: CELL, x0: X0, y0: Y0, state: state.slice(), age, ign };
    },
    /** Make an old scar: every burnable unburnt cell inside `shape` (a (x,y)->bool, or [[x,y]..] / [{x,y}..]) becomes BURNT, ageS seconds old. */
    preburn(shape, ageS, asSeason) {
      const inside = typeof shape === 'function' ? shape : (x, y) => {
        let ins = false;
        for (let a = 0, b = shape.length - 1; a < shape.length; b = a++) {
          const ax = shape[a].x ?? shape[a][0], ay = shape[a].y ?? shape[a][1], bx = shape[b].x ?? shape[b][0], by = shape[b].y ?? shape[b][1];
          if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) ins = !ins;
        }
        return ins;
      };
      const flag = (asSeason || seas) === Season.LATE_DRY ? 1 : 0;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const c = j * N + i;
        if (state[c] !== Burn.UNBURNT || !inside(cellX(i), cellY(j))) continue;
        state[c] = Burn.BURNT; nUnburnt--; nBurnt++; endT[c] = now - ageS; burntSeason[c] = flag; igniteT[c] = Infinity;
      }
      version++;
    },
  };
}
