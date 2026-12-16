// Upper Mississippi biome: the flow field. velocity(x, y, stage) gives the current (m/s) and the turbulent diffusivities (m^2/s) at a point of the
// synthetic reach, by habitat. Pure JS, no DOM, no terrain import, deterministic. docs/RIVER-PLAN.md §5 item 1; evidence RESEARCH §18.3.
// Habitat comes from the ids.js LAYOUT geometry unless the caller passes habitatAt(x, y). Downstream is -y (LAYOUT.FLOW_DIR).
// Every constant is cited (RESEARCH §18) or tagged `illustrative`. Marked [from memory, check]: Fischer et al. 1979 mixing coefficients.
import { Habitat, LAYOUT, mainCenterX, mainHalf, sideCenterX } from './ids.js';

export const FLOW = Object.freeze({
  // --- speeds at stage 1 (m/s)
  MAIN_THALWEG: 0.7, // illustrative, bracketed: Pool 8 main-channel cross-section MEANS 0.56 m/s at 53,000 cfs and 0.72 m/s in the 2002 drawdown (USACE 2014, RESEARCH §18.3); the thalweg itself is unmeasured
  MAIN_EDGE: 0.3, // illustrative: speed where the thalweg profile meets the channel border band; inside the cited border range 0.1-0.35 (Gent et al. 1996, Pool 13)
  BORDER_BANK: 0.15, // illustrative: speed at the bank edge of the border band; the cited unstructured-border range is 0.1-0.35 m/s typical, peak 0.74
  SIDE: 0.2, // illustrative: RIVER-PLAN §4 uses the channel-border range 0.1-0.35 as a stand-in for the side channel (assumption)
  BACKWATER: 0.01, // RESEARCH §18.3: backwaters 0-0.04 m/s (Pool 13, Gent et al. 1996); 0.01 is a mid-low value
  MARSH: 0.005, // illustrative: below the backwater, in the emergent fringe
  INLET: 0.05, // illustrative: the cut from the east bank into the backwater (flows toward the lake); slightly above the backwater range
  TIP_MULT: 1.3, // illustrative: fast water off a wing-dam tip; RESEARCH §18.3 has channel border at wing dams 0.2-0.9 typical, peak 1.30 m/s, against 0.1-0.35 without structure
  TIP_RADIUS_M: 30, // illustrative: reach of the tip acceleration beyond the rock
  EDDY_V: -0.05, // illustrative: weak upstream return flow in the slack behind a dam (negative along the flow); the plan asks for slack or weak reverse flow
  EDDY_LEN_FRAC: 0.8, // illustrative: the eddy extends this fraction of the dam length downstream of the dam
  EDDY_ALONG_FRAC: 1.0, // illustrative: the eddy extends this fraction of the dam length along the dam, from the bank
  EDDY_K: 0.02, // illustrative: turbulent exchange floor inside an eddy (a shear layer with the main stream)
  // --- depths used for mixing when no depthAt is given (m, mid-range of the ids.js LAYOUT depths)
  DEPTH: Object.freeze({ [Habitat.MAIN]: 4.5, [Habitat.BORDER]: 2, [Habitat.SIDE]: 1.5, [Habitat.BACKWATER]: 1, [Habitat.MARSH]: 0.4 }),
  // --- turbulent mixing (Fischer et al. 1979, Mixing in Inland and Coastal Waters [from memory, check])
  USTAR_FRAC: 0.1, // illustrative rule of thumb: shear velocity u* about 0.1 of the mean speed (open channels run 0.05-0.1)
  KX_COEF: 6, // Fischer et al. 1979 [from memory, check]: longitudinal dispersion about 6 d u* (Elder's 5.93 d u* from the vertical velocity profile alone)
  KY_COEF: 0.15, // Fischer et al. 1979 [from memory, check]: transverse mixing about 0.15 d u* in straight channels (0.6 d u* in bends)
  TMIX_COEF: 15, // Fischer et al. 1979 [from memory, check]: shear dispersion takes about 15 d / u* to develop (vertical mixing time d^2 / eps_v, eps_v = 0.067 d u*)
  K_STILL: 1e-4, // illustrative, tuned: still-water floor so the lake calibration (RESEARCH §18.2: 2-8 m active space at 2 h, Wisenden 2008) holds; see test/river-plume.test.mjs
  K_AMBIENT: 0.05, // illustrative: speed-independent turbulence added in the flowing habitats (wind, barge and boat wakes, wing-dam wakes). Every other mixing term here is proportional to the current, so without a time-based term a streak's length would not depend on stage at all (dilution then tracks distance travelled, not time)
  STAGE_MIN: 0.5, // RIVER-PLAN §5 item 9: stage slider 0.5x to 2x discharge
  STAGE_MAX: 2,
});

const LAND = new Set([Habitat.SAND, Habitat.FOREST, Habitat.WING_DAM]); // no water (the dam is rock)
/** True for habitats with no water (sand, forest, the wing-dam rock). */
export const isLand = (h) => LAND.has(h);

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v) => { const c = clamp01(v); return c * c * (3 - 2 * c); };
const FX = LAYOUT.FLOW_DIR[0], FY = LAYOUT.FLOW_DIR[1];

/** Unit vector of the downstream direction along a channel whose centre is x = c(y): the centreline tangent, heading toward -y. */
function tangent(cPrimeY) { const n = Math.hypot(cPrimeY, 1); return [-cPrimeY / n, -1 / n]; }
const mainTangent = (y) => tangent((LAYOUT.MAIN.amp / LAYOUT.MAIN.wave) * Math.cos(y / LAYOUT.MAIN.wave));
const sideTangent = (y) => tangent((LAYOUT.SIDE.amp / LAYOUT.SIDE.wave) * Math.cos(y / LAYOUT.SIDE.wave));

/** Wing-dam geometry, one record per LAYOUT.WING_DAMS entry: root S on the east bank, unit direction `dir` into the channel (angled upstream), tip T, downstream normal `n`. */
const DAMS = LAYOUT.WING_DAMS.map((d) => {
  const S = [mainCenterX(d.y) + mainHalf(d.y), d.y];
  const dir = [-Math.cos(d.angleRad), Math.sin(d.angleRad)]; // west into the channel, tilted toward +y (upstream)
  const fd = FX * dir[0] + FY * dir[1];
  let n = [FX - fd * dir[0], FY - fd * dir[1]]; // the downstream side of the dam: the flow direction with its along-dam part removed
  const nl = Math.hypot(n[0], n[1]); n = [n[0] / nl, n[1] / nl];
  return { S, dir, n, len: d.len, half: d.half, T: [S[0] + dir[0] * d.len, S[1] + dir[1] * d.len] };
});

/** Where (x, y) sits relative to the wing dams: { rock, tip (0..1 acceleration weight), eddy (0..1 slack weight) }. */
function damInfluence(x, y) {
  let rock = false, tip = 0, eddy = 0;
  for (const dam of DAMS) {
    const rx = x - dam.S[0], ry = y - dam.S[1];
    const u = rx * dam.dir[0] + ry * dam.dir[1]; // along the dam from the root
    const w = rx * dam.n[0] + ry * dam.n[1]; // toward the downstream side (negative upstream)
    const uc = Math.max(0, Math.min(dam.len, u));
    if (Math.hypot(rx - dam.dir[0] * uc, ry - dam.dir[1] * uc) <= dam.half) rock = true; // within half-width of the dam axis
    const dTip = Math.hypot(x - dam.T[0], y - dam.T[1]);
    tip = Math.max(tip, 1 - smooth((dTip - dam.half) / FLOW.TIP_RADIUS_M));
    const W = FLOW.EDDY_LEN_FRAC * dam.len, U = FLOW.EDDY_ALONG_FRAC * dam.len;
    if (u >= 0 && u <= U && w > dam.half && w < W) { // the slack block behind the dam
      const ew = 1 - smooth((w - 0.6 * W) / (0.4 * W)); // fades toward the downstream edge
      const eu = Math.min(smooth(u / (0.2 * U)), 1 - smooth((u - 0.8 * U) / (0.2 * U))); // fades toward the bank and toward the tip
      eddy = Math.max(eddy, ew * eu);
    }
  }
  return { rock, tip, eddy };
}

/** True at a point inside the inlet cut from the east bank to the backwater. */
function inInlet(x, y) {
  const inlet = LAYOUT.BACKWATER.inlet;
  const xBank = mainCenterX(inlet.y) + mainHalf(inlet.y), xLake = LAYOUT.BACKWATER.x - LAYOUT.BACKWATER.r;
  return Math.abs(y - inlet.y) < inlet.half && x >= xBank && x <= xLake;
}

/** Habitat at a point from the LAYOUT geometry (the wing-dam rock is Habitat.WING_DAM; the eddy behind it is ordinary border or channel water). */
export function habitatFromLayout(x, y) {
  const L = LAYOUT;
  const bw = Math.hypot(x - L.BACKWATER.x, y - L.BACKWATER.y);
  if (bw < L.BACKWATER.r) return bw > L.BACKWATER.r - L.BACKWATER.marsh ? Habitat.MARSH : Habitat.BACKWATER;
  if (damInfluence(x, y).rock) return Habitat.WING_DAM;
  const dxMain = Math.abs(x - mainCenterX(y));
  const hM = mainHalf(y);
  if (dxMain < hM) return dxMain < hM - L.MAIN.border ? Habitat.MAIN : Habitat.BORDER;
  if (inInlet(x, y)) return Habitat.BACKWATER;
  const dxSide = Math.abs(x - sideCenterX(y));
  if (dxSide < L.SIDE.half) return Habitat.SIDE;
  if (dxMain < hM + L.ISLAND_SAND_M || dxSide < L.SIDE.half + L.ISLAND_SAND_M) return Habitat.SAND;
  return Habitat.FOREST;
}

/**
 * Mixing for a current of `speed` m/s in water `depth` m deep: shear velocity u* = USTAR_FRAC |v|, longitudinal and transverse diffusivities
 * (asymptotic, plus the still-water floor), and the time shear dispersion takes to develop.
 */
export function mixing(speed, depth, floor = FLOW.K_STILL) {
  const us = FLOW.USTAR_FRAC * Math.abs(speed);
  return { kx: floor + FLOW.KX_COEF * depth * us, ky: floor + FLOW.KY_COEF * depth * us, ustar: us, tmix: us > 0 ? FLOW.TMIX_COEF * depth / us : Infinity, kFloor: floor };
}

/**
 * Flow at (x, y) at river stage `stage` (1 = normal). Returns { vx, vy, kx, ky, habitat, depth, tmix, kFloor }: velocity in m/s; kx the
 * diffusivity ALONG the flow and ky ACROSS it (m^2/s, asymptotic values); kFloor the part of both present from the start (still-water mixing);
 * tmix the time (s) shear dispersion takes to develop, so a puff of age a has kx_eff = kFloor + (kx - kFloor) (1 - exp(-a / tmix)) (the plume
 * applies this; the lake case, d = 1 m and u = 0.8 cm/s, has tmix of 5 h, so shear dispersion has barely started at 2 h).
 * Eddy water has a negative along-flow speed. Land returns zero velocity and diffusivity.
 * opts: { habitatAt(x, y) -> Habitat, depthAt(x, y) -> metres }.
 */
export function velocity(x, y, stage = 1, opts = {}) {
  const s = Math.max(FLOW.STAGE_MIN, Math.min(FLOW.STAGE_MAX, Number.isFinite(stage) ? stage : 1));
  const habitat = opts.habitatAt ? opts.habitatAt(x, y) : habitatFromLayout(x, y);
  if (habitat === undefined || isLand(habitat)) return { vx: 0, vy: 0, kx: 0, ky: 0, habitat, depth: 0, tmix: Infinity, kFloor: 0 };
  const L = LAYOUT;
  let speed = 0, tx = FX, ty = FY, stageScaled = true, inEddy = false;
  if (habitat === Habitat.MAIN || habitat === Habitat.BORDER) {
    [tx, ty] = mainTangent(y);
    const dx = Math.abs(x - mainCenterX(y)), core = mainHalf(y) - L.MAIN.border;
    if (dx < core) { const c = Math.cos((Math.PI / 2) * (dx / core)); speed = FLOW.MAIN_EDGE + (FLOW.MAIN_THALWEG - FLOW.MAIN_EDGE) * c * c; }
    else speed = FLOW.MAIN_EDGE + (FLOW.BORDER_BANK - FLOW.MAIN_EDGE) * clamp01((dx - core) / L.MAIN.border);
    const { tip, eddy } = damInfluence(x, y);
    speed *= 1 + (FLOW.TIP_MULT - 1) * tip;
    if (eddy > 0) { speed = speed * (1 - eddy) + FLOW.EDDY_V * eddy; inEddy = true; } // speed may go negative: upstream return flow
  } else if (habitat === Habitat.SIDE) {
    [tx, ty] = sideTangent(y); speed = FLOW.SIDE;
  } else if (habitat === Habitat.BACKWATER) {
    stageScaled = false; // backwaters stay slack at any stage (illustrative)
    if (inInlet(x, y)) { tx = 1; ty = 0; speed = FLOW.INLET; } else speed = FLOW.BACKWATER; // the lake keeps the plan's downstream sense
  } else if (habitat === Habitat.MARSH) {
    stageScaled = false; speed = FLOW.MARSH;
  }
  if (stageScaled) speed *= s;
  const depth = opts.depthAt ? opts.depthAt(x, y) : (FLOW.DEPTH[habitat] ?? 1);
  const flowing = habitat === Habitat.MAIN || habitat === Habitat.BORDER || habitat === Habitat.SIDE;
  const m = mixing(speed, Math.max(depth, 0.05), FLOW.K_STILL + (flowing ? FLOW.K_AMBIENT : 0));
  const floor = inEddy ? Math.max(m.kFloor, FLOW.EDDY_K) : m.kFloor;
  return { vx: tx * speed, vy: ty * speed, kx: Math.max(m.kx, floor), ky: Math.max(m.ky, floor), habitat, depth, tmix: m.tmix, kFloor: floor };
}
