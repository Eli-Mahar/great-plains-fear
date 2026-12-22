// Upper Mississippi biome: the alarm-cue plume. Each injury releases a Lagrangian Gaussian puff of cue (in cm^2 of skin equivalents) that is
// carried by the flow field, spreads with the local turbulent diffusivities, loses potency with age and is dropped when it can no longer matter.
// Concentration at a point is the sum of the puffs (cm^2 per m^3, depth-averaged). Pure JS, no DOM, deterministic for a seed.
// docs/RIVER-PLAN.md §5 item 2; evidence RESEARCH §18.2 (threshold, active space, active time), §18.3 (flow).
// Style follows src/reef/cues.js (Gaussian smell puffs on a current). Every constant is cited or tagged `illustrative`.
import { mulberry32 } from '../contracts.js';
import { isLand, mixing } from './flow.js';

export const PLUME = Object.freeze({
  THRESHOLD_CM2_PER_M3: 1 / 58, // RESEARCH §18.2: 1 cm^2 of fathead-minnow skin elicits an overt alarm when diluted to 58,000 L = 58 m^3 (Lawrence & Smith 1989, via Wisenden 2008)
  SIGMA0_M: 0.5, // illustrative: initial horizontal puff radius (a struggling fish)
  SIGMA_Z0_M: 0.1, // illustrative: initial vertical spread
  KZ_COEF: 0.067, // Fischer et al. 1979 [from memory, check]: vertical mixing eps_v = 0.067 d u* in open channels
  KZ_FLOOR: 1e-5, // illustrative: vertical mixing in still water
  DEFAULT_DEPTH_M: 2, // illustrative: depth when no depthAt callback is given
  MAX_SUBSTEP_S: 5, // numerical: advection sub-step cap
  // --- potency with age: factor f(a) = exp(-(a / TAU_S)^SHAPE). SHAPE 3 is a lag-then-fall curve, not a one-rate exponential; see the note below.
  TAU_S: 9360, // illustrative, tuned (2.6 h): with SHAPE 3 the lab dose below crosses its threshold at 5.06 h (active at 3 h, not at 6 h, Wisenden et al. 2009 at 18 C)
  SHAPE: 3, // illustrative: shape of the loss. A single exponential cannot satisfy both field records: the lab dose is 1570x the response threshold (1 cm^2 in a
  // 37 L tank = 27 cm^2/m^3 against 0.0172), so an exponential that falls below threshold between 3 h and 6 h loses 99.9% by 3 h, and a 2 cm^2 release would then
  // have no active space left at 2 h in the lake (Wisenden 2008 measured 2-8 m). A shape above 1 keeps most potency for the first 2 h, then drops fast.
  LAB_DOSE_CM2: 1, // RESEARCH §18.2: Wisenden et al. 2009, skin extract at about 1 cm^2 per 10 ml dose
  LAB_TANK_L: 37, // RESEARCH §18.2: Wisenden et al. 2009 test aquaria were 37 L (the 10 ml dose is injected into the tank)
  MASS_FLOOR_CM2: 1e-3, // illustrative: a puff below this potency cannot exceed the threshold at any depth the reach has; dropped
  FRAME_HALF_M: 1500, // illustrative: puffs whose centre is beyond this many metres from the origin are dropped (the frame is 1000 m, plus margin)
  MAX_PUFFS: 400, // illustrative: cap on live puffs; the oldest are dropped
  RESP_DECADES: 2, // illustrative: the response saturates this many decades (powers of ten) above the threshold; graded, threat-sensitive (Marcus & Brown 2003)
});

export const THRESHOLD_CM2_PER_M3 = PLUME.THRESHOLD_CM2_PER_M3;

/** Potency remaining after `ageS` seconds (1 fresh, falling to 0); Weibull decay with the PLUME.TAU_S and PLUME.SHAPE above. */
export const potency = (ageS) => (ageS <= 0 ? 1 : Math.exp(-Math.pow(ageS / PLUME.TAU_S, PLUME.SHAPE)));

/** Concentration (cm^2 per m^3) of the lab dose in its test tank after the extract aged `ageS` s at 18 C with no dilution during ageing (Wisenden et al. 2009). */
export const labDoseConcentration = (ageS) => (PLUME.LAB_DOSE_CM2 / (PLUME.LAB_TANK_L / 1000)) * potency(ageS);

/** Graded response 0..1 to a concentration (cm^2 per m^3): 0 below the threshold, rising with log10(conc / threshold), saturating RESP_DECADES above. */
export function response(conc) {
  if (!(conc > PLUME.THRESHOLD_CM2_PER_M3)) return 0;
  const r = Math.log10(conc / PLUME.THRESHOLD_CM2_PER_M3) / PLUME.RESP_DECADES;
  return r > 1 ? 1 : r;
}

/**
 * createPlume({ seed, flow, stage, depthAt })
 *  flow(x, y, stage) -> { vx, vy, kx, ky, [tmix, kFloor, habitat] }  (src/river/flow.js velocity; kx along the flow, ky across)
 *  stage: () => number, the river-stage factor (default 1);  depthAt(x, y) -> water depth in m (default 2 m)
 * Returns { release, step, concentration, bySource, puffs, reset }.
 */
export function createPlume({ seed = 1, flow, stage = () => 1, depthAt = () => PLUME.DEFAULT_DEPTH_M } = {}) {
  if (typeof flow !== 'function') throw new Error('createPlume needs a flow(x, y, stage) function');
  let rng = mulberry32(seed);
  let list = [];
  const at = (x, y) => flow(x, y, stage());

  function effK(f, age) { // diffusivities along and across the flow at puff age (shear dispersion develops over f.tmix; the floor is there from the start)
    const floor = f.kFloor || 0;
    const ramp = f.tmix > 0 && Number.isFinite(f.tmix) ? 1 - Math.exp(-age / f.tmix) : f.tmix === 0 ? 1 : 0;
    const shear = (v) => Math.max(0, v - floor);
    return { kx: floor + shear(f.kx) * ramp, ky: floor + shear(f.ky) * ramp };
  }

  function advance(p, dt) {
    const x0 = p.x, y0 = p.y;
    const f1 = at(x0, y0);
    if (f1.habitat !== undefined && isLand(f1.habitat)) { p.dead = true; return; } // the cue does not travel over land
    const f2 = at(x0 + 0.5 * dt * f1.vx, y0 + 0.5 * dt * f1.vy); // midpoint (RK2)
    const vx = Number.isFinite(f2.vx) ? f2.vx : f1.vx, vy = Number.isFinite(f2.vy) ? f2.vy : f1.vy;
    p.x = x0 + dt * vx; p.y = y0 + dt * vy;
    // covariance: d(Sigma) = 2 dt (kx e e^T + ky n n^T) with e the flow direction (the downstream axis when the water is still)
    const sp = Math.hypot(f1.vx, f1.vy);
    const ex = sp > 1e-9 ? f1.vx / sp : 0, ey = sp > 1e-9 ? f1.vy / sp : -1;
    const k = effK(f1, p.age + 0.5 * dt);
    p.cxx += 2 * dt * (k.kx * ex * ex + k.ky * ey * ey);
    p.cyy += 2 * dt * (k.kx * ey * ey + k.ky * ex * ex);
    p.cxy += 2 * dt * (k.kx - k.ky) * ex * ey;
    const d = Math.max(depthAt(x0, y0), 0.05);
    p.sz2 += 2 * dt * (PLUME.KZ_COEF * d * 0.1 * sp + PLUME.KZ_FLOOR);
    p.age += dt;
  }

  /** Release `cm2` of cue (skin-area equivalent) from `sourceSpeciesId` at (x, y) at time t. Returns the puff, or null on land or for no cue. */
  function release(x, y, cm2, sourceSpeciesId, t = 0) {
    if (!(cm2 > 0)) return null;
    const f = at(x, y);
    if (f.habitat !== undefined && isLand(f.habitat)) return null;
    const j = 0.2 * PLUME.SIGMA0_M; // seeded jitter of the release point
    const s2 = PLUME.SIGMA0_M * PLUME.SIGMA0_M;
    const p = { x: x + (rng() - 0.5) * j, y: y + (rng() - 0.5) * j, mass: cm2, speciesId: sourceSpeciesId, t0: t, age: 0, cxx: s2, cyy: s2, cxy: 0, sz2: PLUME.SIGMA_Z0_M * PLUME.SIGMA_Z0_M, dead: false };
    list.push(p);
    if (list.length > PLUME.MAX_PUFFS) list.splice(0, list.length - PLUME.MAX_PUFFS); // oldest dropped
    return p;
  }

  /** Advance every puff by dt seconds (sub-stepped to at most MAX_SUBSTEP_S) and drop the spent ones. */
  function step(_t, dt) {
    if (!(dt > 0)) return;
    const n = Math.max(1, Math.ceil(dt / PLUME.MAX_SUBSTEP_S)), h = dt / n;
    for (const p of list) {
      for (let i = 0; i < n && !p.dead; i++) advance(p, h);
      if (p.mass * potency(p.age) < PLUME.MASS_FLOOR_CM2 || Math.abs(p.x) > PLUME.FRAME_HALF_M || Math.abs(p.y) > PLUME.FRAME_HALF_M || !Number.isFinite(p.x + p.y)) p.dead = true;
    }
    list = list.filter((p) => !p.dead);
  }

  /** Depth-averaged concentration contributed by one puff at (x, y) at time t. */
  function puffAt(p, x, y, t) {
    const age = t - p.t0;
    if (age < 0) return 0;
    const m = p.mass * potency(age);
    const det = p.cxx * p.cyy - p.cxy * p.cxy;
    if (!(det > 0)) return 0;
    const dx = x - p.x, dy = y - p.y;
    const q = (p.cyy * dx * dx - 2 * p.cxy * dx * dy + p.cxx * dy * dy) / det; // squared Mahalanobis distance
    if (q > 60) return 0;
    const H = Math.min(Math.max(depthAt(p.x, p.y), 0.05), Math.sqrt(2 * Math.PI * p.sz2)); // vertical extent: Gaussian until it fills the water column, then well mixed
    return (m / (2 * Math.PI * Math.sqrt(det) * H)) * Math.exp(-0.5 * q);
  }

  /** Concentration (cm^2 per m^3) at (x, y) at time t; filterFn(puff) -> boolean selects which puffs count. */
  function concentration(x, y, t, filterFn) {
    let c = 0;
    for (const p of list) if (!filterFn || filterFn(p)) c += puffAt(p, x, y, t);
    return c;
  }

  /** Concentration at (x, y) split by the species that sent the cue: Map speciesId -> concentration. */
  function bySource(x, y, t) {
    const m = new Map();
    for (const p of list) { const c = puffAt(p, x, y, t); if (c > 0) m.set(p.speciesId, (m.get(p.speciesId) || 0) + c); }
    return m;
  }

  return { release, step, concentration, bySource, puffs: () => list, reset: () => { list = []; rng = mulberry32(seed); } };
}

/**
 * Equivalent radius (m) of the area above threshold for a `cm2` release after `t` seconds in a uniform current of `flowSpeed` m/s over water
 * `depth` m deep, using the standard mixing of flow.js (a lake-like helper for calibration and for UI hints). 0 when nowhere above threshold.
 */
export function activeRadius(cm2, flowSpeed, t, depth = 1, flowFn) {
  const m = mixing(flowSpeed, depth);
  const flow = flowFn || (() => ({ vx: 0, vy: -flowSpeed, kx: m.kx, ky: m.ky, tmix: m.tmix, kFloor: m.kFloor }));
  const pl = createPlume({ seed: 1, flow, depthAt: () => depth });
  pl.release(0, 0, cm2, 'x', 0);
  const dt = 10;
  for (let s = 0; s < t; s += dt) pl.step(s, Math.min(dt, t - s));
  const p = pl.puffs()[0];
  if (!p) return 0;
  const h = 0.25, R = 60;
  let n = 0;
  for (let gx = -R; gx <= R; gx += h) for (let gy = -R; gy <= R; gy += h) if (pl.concentration(p.x + gx, p.y + gy, t) >= PLUME.THRESHOLD_CM2_PER_M3) n++;
  return Math.sqrt((n * h * h) / Math.PI);
}
