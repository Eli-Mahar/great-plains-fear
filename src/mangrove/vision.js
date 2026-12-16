// Distance-blind visual escape (MANGROVE-PLAN §5.2). Pure: no DOM, no sim imports, only ids.js. A fiddler crab's eyes split the world at its visual
// horizon: anything above the horizon line is a potential bird. Threat is computed from the retinal image only (elevation above the horizon,
// angular size, angular speed) and never from range, so a large harmless pelican far overhead can look as dangerous as a near tern (Smolka, Zeil &
// Hemmi 2011 Proc R Soc B 278:3584 [agent-read, RESEARCH §20 pending]). `distanceAware` is the counterfactual hypothesis toggle.
import { Stage, ID } from './ids.js';

export const CONST = Object.freeze({
  EYE_HEIGHT_M: 0.015, // illustrative: eye stalk height above the mud (about 1-2 cm), default for callers that have no eyeH
  SIZE_SCALE_DEG: 2.0, // illustrative: saturation scale of the size term; crabs respond at apparent sizes of about 0.5-2 deg [Smolka 2011, agent-read, RESEARCH §20 pending]
  SPEED_SCALE_DEGS: 10, // illustrative: saturation scale of angular speed (~1 s of fast high-flicker stimulus predicts >80% response; Smolka 2011 [agent-read])
  W_SIZE: 0.35, // illustrative: weight of the size term in threat
  W_SPEED: 0.25, // illustrative: weight of the speed term (vertical retinal speed predicts home runs; Smolka 2011 GLMM, RESEARCH §20.1)
  W_LOW: 0.2, // illustrative weight; low elevation (at or just above the horizon) predicts home runs (Smolka 2011 GLMM coefficient 1.40, §20.1)
  LOW_SCALE_DEG: 10, // illustrative: e-folding elevation of the low term (kites seen at 10-30 deg still draw runs; Smolka 2011)
  SEEN_MIN_DEG: 0.5, // crabs respond as the image grows through 0.5-2 deg (1-2 ommatidia; Smolka 2011, §20.1): the speed, elevation and flicker
  SEEN_FULL_DEG: 2, //   terms ramp from 0 at SEEN_MIN_DEG to full weight at SEEN_FULL_DEG (the ramp shape is illustrative)
  W_FLICKER: 0.2, // illustrative weight; flicker was the strongest predictor (chi2 29.3; Smolka 2011) and moved home runs 46.5 cm earlier (Smolka 2013)
  THREAT_50: 0.35, // illustrative: threat at which an unhabituated crab responds half the time
  THREAT_WIDTH: 0.08, // illustrative: logistic width of the response curve
  P_MAX: 1, // unhabituated response ~100% (Hemmi & Merkle 2009) [agent-read, RESEARCH §20 pending]
  FREEZE_MIN: 0.08, // illustrative: below this threat the crab ignores the object
  RESPOND_MIN: 0.3, // illustrative: threat at which a freeze becomes a run home
  ARRIVE_M: 0.03, // illustrative: within this distance of the burrow the crab has arrived
  DESCENT_NUM: 14, // 14 of 152 home runs ended in burrow descent (Smolka et al. 2011) [agent-read, RESEARCH §20 pending]
  DESCENT_DEN: 152, //   ... so the baseline descent fraction is 14 / 152 = 0.092 at the typical tern threat
  TERN_APPROACH_MS: 3, // terns approach at about 3 m/s (Smolka et al. 2011) [agent-read, RESEARCH §20 pending]
  TERN_SIZE_M: 0.8, // illustrative: gull-billed tern wingspan scale used for the reference stimulus
  TERN_REF_ALT_M: 2, // illustrative: reference tern height
  TERN_REF_DIST_M: 35, // illustrative: reference tern horizontal range when the crab reaches its burrow; calibrated so pooled descent in tern-run and free runs is ~8% (typical tern threat ~0.45, the mean threat at which the sim's home runs arrive; Smolka 2011: 14/152)
  DESCENT_GAIN: 3, // illustrative: log-odds slope of descent probability per unit of threat above the typical tern threat
  DESCENT_MAX: 0.95, // illustrative: descent probability ceiling
  ESCALATE_THREAT: 0.97, // illustrative: a crab waiting at the mouth drops down if threat exceeds this
  DOWN_BASE_S: 20, // illustrative: shortest time spent down a burrow after a fright
  DOWN_PER_THREAT_S: 60, // illustrative: extra time down per unit of threat
  DOWN_SPREAD: 0.4, // illustrative: +- fraction random spread on the time down
  AWARE_RANGE_M: 40, // illustrative: distance-aware rule, e-folding range of the proximity term
  AWARE_SIZE_M: 0.25, // illustrative: distance-aware rule, saturation scale of true size (m)
});

const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** Flicker of each flyer's retinal image, 0..1 (illustrative ranks from Smolka 2011's visual signatures, RESEARCH §20.1: terns swoop with strong
 *  flicker; kites and commuters (pelicans, eagles, herons) glide with little). `pred.flicker` overrides; unknown species 0. */
export const FLICKER = Object.freeze({
  [ID.TERN]: 1, [ID.KINGFISHER]: 0.8, [ID.WHIMBREL]: 0.5, [ID.EGRET]: 0.3, [ID.HERON]: 0.4,
  [ID.PELICAN]: 0.15, [ID.KITE]: 0.2, [ID.SEA_EAGLE]: 0.2,
});
const DEG = 180 / Math.PI;

/** Retinal image of predator `pred` {x,y,alt,vx,vy,vz,sizeM} as seen by a crab `prey` {x,y,eyeH}: elevation above the horizon, angular size,
 *  angular speed (deg/s, the velocity component across the line of sight) and the true distance and size (returned for logging and for the
 *  distance-aware counterfactual only; the distance-blind `threat` never reads them). */
export function retinal(prey, pred) {
  const eyeH = prey.eyeH ?? CONST.EYE_HEIGHT_M;
  const rx = pred.x - prey.x, ry = pred.y - prey.y, rz = (pred.alt ?? 0) - eyeH;
  const vx = pred.vx ?? 0, vy = pred.vy ?? 0, vz = pred.vz ?? 0;
  const hd = Math.hypot(rx, ry), dist = Math.max(1e-6, Math.hypot(hd, rz));
  const elevDeg = Math.atan2(rz, hd) * DEG;
  const sizeDeg = 2 * Math.atan((pred.sizeM ?? 0) / 2 / dist) * DEG;
  // angular speed = |r x v| / |r|^2
  const cx = ry * vz - rz * vy, cy = rz * vx - rx * vz, cz = rx * vy - ry * vx;
  const speedDegS = (Math.hypot(cx, cy, cz) / (dist * dist)) * DEG;
  return { elevDeg, sizeDeg, speedDegS, distM: dist, sizeM: pred.sizeM ?? 0, flicker: pred.flicker ?? FLICKER[pred.speciesId] ?? 0 };
}

/** Threat 0..1. Distance-blind: zero at or below the horizon, otherwise from angular size and angular speed only. With opts.distanceAware
 *  (the counterfactual) threat uses true distance and true size: it falls with distance, larger = more dangerous. */
export function threat(ret, opts = {}) {
  if (!(ret.elevDeg > 0)) return 0;
  if (opts.distanceAware) {
    const prox = Math.exp(-Math.max(0, ret.distM) / CONST.AWARE_RANGE_M);
    return clamp01(prox * (1 - Math.exp(-Math.max(0, ret.sizeM ?? 0) / CONST.AWARE_SIZE_M)));
  }
  const s = 1 - Math.exp(-Math.max(0, ret.sizeDeg) / CONST.SIZE_SCALE_DEG);
  const v = 1 - Math.exp(-Math.max(0, ret.speedDegS) / CONST.SPEED_SCALE_DEGS);
  const low = Math.exp(-ret.elevDeg / CONST.LOW_SCALE_DEG);
  const fl = clamp01(ret.flicker ?? 0);
  const seen = clamp01((ret.sizeDeg - CONST.SEEN_MIN_DEG) / (CONST.SEEN_FULL_DEG - CONST.SEEN_MIN_DEG));
  return clamp01(CONST.W_SIZE * s + seen * (CONST.W_SPEED * v + CONST.W_LOW * low + CONST.W_FLICKER * fl));
}

/** Probability that the crab responds: a logistic of threat, times the habituation multiplier (habituation.js, 0..1; 1 when off). */
export function respondP(thr, habitFactor = 1) {
  if (!(thr > 0)) return 0;
  const p = CONST.P_MAX / (1 + Math.exp(-(thr - CONST.THREAT_50) / CONST.THREAT_WIDTH));
  return clamp01(p * clamp01(habitFactor));
}

/** Threat of the reference tern (size, height, range, speed from CONST): the 'typical tern threat' at which the descent fraction is 14/152. */
export function typicalTernThreat() {
  const ret = retinal({ x: 0, y: 0, eyeH: CONST.EYE_HEIGHT_M },
    { x: CONST.TERN_REF_DIST_M, y: 0, alt: CONST.TERN_REF_ALT_M, vx: 0, vy: CONST.TERN_APPROACH_MS, vz: 0, sizeM: CONST.TERN_SIZE_M, speciesId: ID.TERN });
  return threat(ret);
}

/** Probability that a home run ends in descent rather than waiting at the mouth: 14/152 at the typical tern threat, rising with threat. */
export function descentP(thr) {
  const base = CONST.DESCENT_NUM / CONST.DESCENT_DEN;
  const lo = Math.log(base / (1 - base)) + CONST.DESCENT_GAIN * (thr - typicalTernThreat());
  return Math.min(CONST.DESCENT_MAX, 1 / (1 + Math.exp(-lo)));
}

/** Next escape stage (ids.js Stage). Weak threat: freeze; at or above RESPOND_MIN: run home. On arrival (dHomeM <= ARRIVE_M) the crab waits at the
 *  MOUTH most of the time and goes DOWN with probability descentP(threat). MOUTH and DOWN are sticky (the caller times them out), except that a
 *  crab at the mouth drops down if threat climbs above ESCALATE_THREAT. `rng` is consumed once, on arrival only. */
export function escapeStage(thr, dHomeM, current, rng) {
  if (current === Stage.DOWN) return Stage.DOWN;
  if (current === Stage.MOUTH) return thr >= CONST.ESCALATE_THREAT ? Stage.DOWN : Stage.MOUTH;
  const arrived = dHomeM <= CONST.ARRIVE_M;
  if (current === Stage.HOME) {
    if (!arrived) return Stage.HOME;
    return rng() < descentP(thr) ? Stage.DOWN : Stage.MOUTH;
  }
  // NONE or FREEZE
  if (thr < CONST.FREEZE_MIN) return Stage.NONE;
  if (thr < CONST.RESPOND_MIN) return Stage.FREEZE;
  return arrived ? (rng() < descentP(thr) ? Stage.DOWN : Stage.MOUTH) : Stage.HOME;
}

/** Seconds a crab stays down the burrow after descending: longer for a stronger fright, with a random spread. */
export function downTimeS(thr, rng) {
  const mean = CONST.DOWN_BASE_S + CONST.DOWN_PER_THREAT_S * clamp01(thr);
  return Math.max(1, mean * (1 + (rng() * 2 - 1) * CONST.DOWN_SPREAD));
}
