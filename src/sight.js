// Vegetation sight lines (PLN-1): a pure map from what grows at the observer's and the target's feet to a detection-range multiplier.
// Used by src/sim.js only when the sim option sightLines is true (plains and savanna; default off, so a run with it off never calls this file).
//
// Evidence (docs/swarm/BUILDOUT-PLAN.md PLN-1, docs/swarm/plains-savanna.md section 2 item 1):
//   Direction only, full text read: Hopcraft, Sinclair & Packer 2005, J Anim Ecol 74:559, doi:10.1111/j.1365-2656.2005.00955.x. Lions rest in good
//   cover, and at under 100 m kills cluster where prey are catchable (embankments, view-sheds, water, woody vegetation); excess vegetation
//   hampers success. It gives no detection distance by grass height and no per-hunt rate.
//   Abstract/secondary only, not upgraded: Balme, Hunter & Slotow 2007, Anim Behav 74:589 (leopard kills at intermediate cover; hunt success did not
//   differ between habitats); Hoogland 1995/2006 and Baker et al. 2012 (black-tailed prairie-dog colonies clip their vegetation).
// Every number below is therefore `illustrative`: the direction (clipped ground sees far, tall grass and thorn scrub hide a crouched stalker) is
// sourced, the sizes are not.

import { Cover } from './contracts.js';

/** Constants, all illustrative (see the header). Heights in m, distances in m, multipliers dimensionless. */
export const SIGHT = Object.freeze({
  MIN_MULT: 0.2, // illustrative: floor (BUILDOUT-PLAN PLN-1 brief); of a 60 m ground range that is 12 m, "hidden beyond about 10 m"
  MAX_MULT: 1.3, // illustrative: ceiling, a standing sentinel on clipped ground looking at an exposed target
  CLIP_H: 0.1, // illustrative: at or below this the sward is clipped (a colony's COLONY_CLIPPED cover is 0.06 m, look.js)
  HIDE_H: 0.5, // illustrative: at or above this a crouched ground stalker is hidden beyond about 10 m (brief)
  OBS_CLIP_BONUS: 1.3, // illustrative: an observer standing on clipped ground sees farther (colony clipping, Hoogland 1995 SEC)
  OBS_TALL_H: 1.0, // illustrative: observer height at which the tall-grass observer factor is reached
  OBS_TALL_MULT: 0.9, // illustrative: an observer standing in tall grass sees a little less
  SHRUB_MULT: 0.35, // illustrative: thorn scrub (savanna SHRUB) breaks a line of sight
  NEAR_M: 20, // illustrative: detection-distance bins of the readout (brief): under 20 m and over 40 m
  FAR_M: 40,
});

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

/** How much the cover at the TARGET's feet hides a crouched target: 1 on clipped ground, MIN_MULT at HIDE_H and above; thorn scrub caps it. */
export function concealment(veg, cover) {
  const h = Math.max(0, num(veg));
  const t = clamp((h - SIGHT.CLIP_H) / (SIGHT.HIDE_H - SIGHT.CLIP_H), 0, 1);
  const f = 1 - (1 - SIGHT.MIN_MULT) * t;
  return cover === Cover.SHRUB ? Math.min(f, SIGHT.SHRUB_MULT) : f;
}

/** How far the OBSERVER sees from where it stands: the clipped bonus on clipped ground, falling to OBS_TALL_MULT in tall grass. */
export function outlook(veg) {
  const h = Math.max(0, num(veg));
  if (h <= SIGHT.CLIP_H) return SIGHT.OBS_CLIP_BONUS;
  const t = clamp((h - SIGHT.CLIP_H) / (SIGHT.OBS_TALL_H - SIGHT.CLIP_H), 0, 1);
  return SIGHT.OBS_CLIP_BONUS + (SIGHT.OBS_TALL_MULT - SIGHT.OBS_CLIP_BONUS) * t;
}

/**
 * Detection-range multiplier in [MIN_MULT, MAX_MULT] for a ground observer looking at a crouched ground target.
 * target / observer are terrain samples ({ veg, cover }); a missing one counts as open ground.
 */
export function sightMultiplier(target, observer) {
  const t = target || {}, o = observer || {};
  return clamp(concealment(t.veg, t.cover) * outlook(o.veg), SIGHT.MIN_MULT, SIGHT.MAX_MULT);
}

/** The range an observer detects the target at, m: base (the biome's open-ground range) times the multiplier. */
export const visibleRange = (base, target, observer) => num(base) * sightMultiplier(target, observer);

/** Readout bin of a detection at distance d: 'near' (< NEAR_M), 'far' (> FAR_M) or 'mid'. */
export const distanceBin = (d) => (d < SIGHT.NEAR_M ? 'near' : d > SIGHT.FAR_M ? 'far' : 'mid');

/** A counter pair (detections under 20 m vs over 40 m) plus the middle bin, for sim.sightLines(). */
export function createSightCounters() {
  let c = { near: 0, mid: 0, far: 0, total: 0 };
  return {
    record(d) { c[distanceBin(d)]++; c.total++; },
    reset() { c = { near: 0, mid: 0, far: 0, total: 0 }; },
    snapshot() { return { ...c }; },
  };
}
