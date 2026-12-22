// Top End fire-front foraging and scar hunting (TOPEND-PLAN §5.2-5.3, §8b). Pure: no DOM, no sim imports, only ids.js. Takes a fire (fire.js) and
// returns directions, targets and probabilities; the sim decides what to do with them. Every constant is cited (RESEARCH §22 / the Top End evidence
// draft docs/research-drafts/topend-evidence.md) or marked illustrative. The firehawk claim is contested (Bonta 2017 has no video proof).
import { ID, Burn, Season,STICK_CARRIERS, SCAR_HUNTERS, COVER_PREY, GRAZERS, BURROWERS, CLIMBERS, FIRE_FORAGERS, SCAR_FRESH_S, CAT_SUCCESS } from './ids.js';

/** Bonta et al. 2017: kites carried burning sticks "over 50 meters" (evidence draft B; local knowledge says up to 1 km, unmeasured). */
export const STICK_MAX_M = 50;

export const CONST = Object.freeze({
  FLUSH_BAND_M: 40, // illustrative (task brief 30-50 m): default flight-initiation-like distance ahead of the front; no Top End values found (evidence draft gaps)
  FLUSH_P_MAX: 0.9, // illustrative: chance per check that a prey animal at the front edge flushes
  WALK_BURNT_P: 0.35, // illustrative: share of forager stations on the ground behind the front
  JACOBS_BURNT_GROUND: 0.91, // Jacobs 2026 preprint: 91% of ground time on burnt terrain (evidence draft B)
  WALK_BEHIND_M: [15, 70], // illustrative: distance behind the front where birds walk the black ground
  HAWK_AHEAD_M: [0, 40], // illustrative: raptors hawk from a little downwind of the front line
  HAWK_ALT_M: [10, 30], // illustrative (task brief)
  STICK_P: 0.02, // illustrative per call: Bonta: ~2 of ~25 kites adept (8%), and only occasionally carrying; the caller should call at most about once per bird-minute at the front
  STICK_NEAR_FRONT_M: 40, // illustrative: a carrier must be at the front to pick up an ember
  STICK_MIN_M: 15, // Bonta 2017: kite ~20 m in front of the observer with a smoking stick; shortest useful carry (illustrative)
  STICK_ANGLE_DEG: 25, // illustrative spread of the carry about the heading
  FLUSH_MULT: 3, // illustrative: capture per attempt is ~3x higher on flushed prey (Jacobs 2026 reports 19 vs 1.82 captures/h, ~10x, mostly insects, partly from presence not per-attempt skill; per-attempt share kept modest)
  SCAR_RANGE_M: Object.freeze({ [ID.CAT]: 12500, [ID.DINGO]: 5000, [ID.GOANNA]: 1500, [ID.WEDGE_TAIL]: 6000 }), // cats McGregor 2016 (12.5 km expeditions); others illustrative
  CAT_LAG_S: 5 * 86400, // McGregor 2016: expeditions follow fire with a lag of "five days or more"
  EARLY_SCAR_W: 0.02, // mild (early dry) scars barely draw scar hunters: none of 22 cats with only a mild scar in range went to it (McGregor et al. 2016; RESEARCH §22.2); small, not 0, for the other scar hunters (illustrative)
  SCAR_AIM_R_M: 200, // illustrative: neighbourhood whose scar centroid a scar hunter heads for
  SCAR_STRIDE: 4, // scan every 4th cell (40 m) when searching scars
});

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, t) => a + (b - a) * t;
const norm = (x, y) => { const m = Math.hypot(x, y); return m < 1e-9 ? { x: 1, y: 0 } : { x: x / m, y: y / m }; };

// Flush band by prey (m). Illustrative: bigger or faster-flying animals flush earlier. Species not listed are not flushed by fire.
const BAND = { [ID.PALE_RAT]: 25, [ID.DELICATE_MOUSE]: 25, [ID.MELOMYS]: 30, [ID.BANDICOOT]: 30, [ID.QUOLL]: 35, [ID.PIGEON]: 45, [ID.QUAIL]: 50, [ID.CURLEW]: 40, [ID.FRILLNECK]: 35, [ID.WALLABY]: 50, [ID.WALLAROO]: 50 };

/** Prey within a flush band ahead of the front: { flushP 0..1, dir unit vector }. Ahead = on unburnt ground, on the side the front is moving toward
 *  (dot of the offset with the front heading > 0). dir is where a flushed animal heads: rodents, bandicoot, quoll, melomys run back THROUGH the front
 *  onto black ground (-heading; the caller sends BURROWERS down and CLIMBERS up instead); grazers, ground birds and the lizard run AWAY (+heading). */
export function frontFlush(prey, fire) {
  const none = { flushP: 0, dir: { x: 0, y: 0 } };
  const band = BAND[prey.speciesId];
  if (!band || fire.stateAt(prey.x, prey.y) !== Burn.UNBURNT) return none;
  const nf = fire.nearestFront ? fire.nearestFront(prey.x, prey.y) : null;
  const d = nf ? nf.d : fire.frontDistance(prey.x, prey.y);
  if (!(d < band)) return none;
  const h = fire.heading(prey.x, prey.y);
  if (nf && (prey.x - nf.x) * h.x + (prey.y - nf.y) * h.y <= 0) return none; // behind the front line (an unburnt island): not flushed
  const through = COVER_PREY.includes(prey.speciesId) && prey.speciesId !== ID.PIGEON && prey.speciesId !== ID.QUAIL && prey.speciesId !== ID.CURLEW;
  const dir = through ? { x: -h.x, y: -h.y } : { x: h.x, y: h.y };
  return { flushP: CONST.FLUSH_P_MAX * (1 - d / band), dir };
}

const rangeIn = (r, u) => r[0] + (r[1] - r[0]) * u;

/** Where a fire forager station itself: { x, y, alt, mode }. mode 'hawk' = low (10-30 m) over the front, a bit downwind of a front cell near the bird;
 *  mode 'walk-burnt' = alt 0 on black ground just behind the front (Jacobs 91% result: most ground time on burnt terrain, a few % stay on unburnt
 *  edge). null when nothing is burning. */
export function forageTarget(raptor, fire, rng) {
  const f = fire.front();
  if (!f.length) return null;
  // attend the nearest of a few sampled front points (a bird comes to the closest part of the line)
  let best = f[0], bd = Infinity;
  for (let k = 0; k < 6; k++) {
    const p = f[Math.min(f.length - 1, Math.floor(rng() * f.length))], d = Math.hypot(p.x - raptor.x, p.y - raptor.y);
    if (d < bd) { bd = d; best = p; }
  }
  const h = fire.heading(best.x, best.y);
  if (rng() < CONST.WALK_BURNT_P) {
    const onBlack = rng() < CONST.JACOBS_BURNT_GROUND;
    for (let tries = 0; tries < 6; tries++) {
      const back = rangeIn(CONST.WALK_BEHIND_M, rng()), side = (rng() - 0.5) * 30;
      const x = best.x - h.x * back - h.y * side, y = best.y - h.y * back + h.x * side;
      const s = fire.stateAt(x, y);
      if (onBlack ? s === Burn.BURNT : s === Burn.UNBURNT) return { x, y, alt: 0, mode: 'walk-burnt' };
    }
    return { x: best.x - h.x * CONST.WALK_BEHIND_M[0], y: best.y - h.y * CONST.WALK_BEHIND_M[0], alt: 0, mode: 'walk-burnt' };
  }
  const ahead = rangeIn(CONST.HAWK_AHEAD_M, rng()), side = (rng() - 0.5) * 20;
  return { x: best.x + h.x * ahead - h.y * side, y: best.y + h.y * ahead + h.x * side, alt: rangeIn(CONST.HAWK_ALT_M, rng()), mode: 'hawk' };
}

// Hawking success per attempt on UNflushed prey (illustrative; ordering only: falcon > kites, small/slow prey easier, large prey nearly impossible).
const HAWK_BASE = { [ID.BROWN_FALCON]: 0.18, [ID.BLACK_KITE]: 0.1, [ID.WHISTLING_KITE]: 0.08, [ID.KOOKABURRA]: 0.15, [ID.WEDGE_TAIL]: 0.2 };
const PREY_EASE = { insect: 2.5, [ID.PALE_RAT]: 1, [ID.DELICATE_MOUSE]: 1.1, [ID.MELOMYS]: 0.9, [ID.BANDICOOT]: 0.5, [ID.QUOLL]: 0.4, [ID.FRILLNECK]: 0.8, [ID.QUAIL]: 0.5, [ID.PIGEON]: 0.45, [ID.CURLEW]: 0.35, [ID.WALLABY]: 0.08, [ID.WALLAROO]: 0.03 };

/** Probability one hawking attempt takes the prey. Flushed prey (running in the open, out of cover) are caught CONST.FLUSH_MULT times more often,
 *  capped at 0.9. Jacobs 2026 (preprint) reports 19 vs 1.82 prey captures per hour with vs without fire, mostly insects; here that shows up as
 *  higher per-attempt success on flushed prey plus more attempts (attendance), not as a magnitude to reproduce. */
export function hawkSuccess(raptorSp, preySp, flushed) {
  const base = (HAWK_BASE[raptorSp] ?? 0.05) * (PREY_EASE[preySp] ?? 0.5);
  return Math.min(0.9, base * (flushed ? CONST.FLUSH_MULT : 1));
}

/** A firehawk carry (hypothesis, reported not proven; caller applies the toggle): { x, y, x0, y0 } or null. Only STICK_CARRIERS at the front,
 *  rarely (STICK_P per call); the stick is dropped 15..STICK_MAX_M (50 m) ahead along the heading (+-25 deg) and only if it lands on unburnt fuel.
 *  (x0, y0) is the pick-up point on the front. */
export function stickCarry(raptor, fire, rng) {
  if (!STICK_CARRIERS.includes(raptor.speciesId)) return null;
  const nf = fire.nearestFront(raptor.x, raptor.y);
  if (!nf || nf.d > CONST.STICK_NEAR_FRONT_M) return null;
  if (rng() >= CONST.STICK_P) return null;
  const h = fire.heading(nf.x, nf.y), a = ((rng() - 0.5) * 2 * CONST.STICK_ANGLE_DEG * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const d = CONST.STICK_MIN_M + (STICK_MAX_M - CONST.STICK_MIN_M) * rng() * rng(); // short carries are commoner (illustrative)
  const x = nf.x + d * (h.x * ca - h.y * sa), y = nf.y + d * (h.x * sa + h.y * ca);
  if (fire.stateAt(x, y) !== Burn.UNBURNT) return null;
  return { x, y, x0: nf.x, y0: nf.y };
}

/** Best fresh scar for a scar hunter at (x, y): { x, y, w } or null. Fresh = burnt less than SCAR_FRESH_S (90 d, McGregor 2014). Score w (0..1) =
 *  intensity (late-dry scar 1, early-dry 0.35 illustrative) * freshness (1 -> 0.3 over 90 d, illustrative) * lag ramp (cats only: 0 at ignition to 1 at
 *  5 days, McGregor 2016) * distance falloff (1 - d/range; cats 12.5 km, McGregor 2016, which covers the whole 2 km frame; others illustrative). Scans
 *  every 4th cell. Dingo avoidance (CAT_FEARS) is the caller's. */
export function scarPull(predSp, fire, x, y) {
  if (!SCAR_HUNTERS.includes(predSp)) return null;
  const range = CONST.SCAR_RANGE_M[predSp] ?? 3000, s = fire.snapshot(), n = s.nx, st = CONST.SCAR_STRIDE;
  let best = null;
  for (let j = 0; j < s.ny; j += st) for (let i = 0; i < n; i += st) {
    const c = j * n + i;
    if (s.state[c] !== Burn.BURNT || !(s.age[c] < SCAR_FRESH_S)) continue;
    const cx = s.x0 + (i + 0.5) * s.cell, cy = s.y0 + (j + 0.5) * s.cell, d = Math.hypot(cx - x, cy - y);
    if (d >= range) continue;
    const age = s.age[c];
    const intensity = fire.burnSeasonAt(cx, cy) === Season.LATE_DRY ? 1 : CONST.EARLY_SCAR_W; // hot late-dry burns leave no cover, cool patchy ones keep pockets
    const lag = predSp === ID.CAT ? clamp01(age / CONST.CAT_LAG_S) : 1;
    const w = intensity * lerp(1, 0.3, age / SCAR_FRESH_S) * lag * (1 - d / range);
    if (w > 0 && (!best || w > best.w)) best = { x: cx, y: cy, w, i, j };
  }
  if (!best) return null;
  // Aim at the interior, not the nearest edge cell: the centroid of fresh scar cells within SCAR_AIM_R_M of the best cell (cats' destination
  // ranges were 43-96% scar, McGregor 2016), so a cat that arrives is on black ground and stays there.
  const R = Math.ceil(CONST.SCAR_AIM_R_M / s.cell);
  let sx = 0, sy = 0, k = 0;
  for (let j = Math.max(0, best.j - R); j <= Math.min(s.ny - 1, best.j + R); j += 2) for (let i = Math.max(0, best.i - R); i <= Math.min(n - 1, best.i + R); i += 2) {
    const c = j * n + i;
    if (s.state[c] === Burn.BURNT && s.age[c] < SCAR_FRESH_S) { sx += s.x0 + (i + 0.5) * s.cell; sy += s.y0 + (j + 0.5) * s.cell; k++; }
  }
  return k ? { x: sx / k, y: sy / k, w: best.w, extentM: Math.sqrt((k * 4 * s.cell * s.cell) / Math.PI) } : { x: best.x, y: best.y, w: best.w, extentM: s.cell };
}

/** Capture probability for a hunt given the local cover multiplier (fire.coverFactor): interpolates CAT_SUCCESS.COVER (0.17, cover 1: dense grass)
 *  to CAT_SUCCESS.OPEN (0.70, cover 0: open ground), McGregor 2015 (101 hunts; evidence draft C). Returns a probability, not a multiplier. */
export function openSuccessMult(coverFactor) {
  const c = clamp01(coverFactor);
  return CAT_SUCCESS.OPEN * (1 - c) + CAT_SUCCESS.COVER * c;
}

/** TOP-2: mean cover multiplier over a disc around (x, y) (Leahy et al. 2015: refuges that persist after fire are the unburnt patches and dense canopy; the paper
 *  gives a direction, so the 15 m radius is illustrative, REFUGE_COVER.RADIUS_M). coverAt(x, y) is fire.coverFactor. Deterministic: 2, 6 and 10 points on
 *  three equal-area rings (18 samples, equal weight each), so the mean is area-weighted. Returns 0..1 (1 = unburnt cover all round, 0 = burning or bare). */
export function refugeCover(coverAt, x, y, radiusM = 15) {
  const RINGS = [[Math.sqrt(1 / 6), 2], [Math.sqrt(3 / 6), 6], [Math.sqrt(5 / 6), 10]];
  let s = 0, n = 0;
  for (const [f, k] of RINGS) {
    for (let i = 0; i < k; i++) {
      const ang = (i / k) * Math.PI * 2 + f; // an offset per ring so the points do not line up on spokes
      s += clamp01(coverAt(x + Math.cos(ang) * f * radiusM, y + Math.sin(ang) * f * radiusM)); n++;
    }
  }
  return n ? s / n : 1;
}

// re-exported groups callers commonly need next to these functions
export { FIRE_FORAGERS, BURROWERS, CLIMBERS, GRAZERS };
