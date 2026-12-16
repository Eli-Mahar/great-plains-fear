// Barge tows on the navigation channel (RIVER-PLAN §5): pure, deterministic for a seed, no sim imports.
// A tow runs along the main-channel centreline (ids.js mainCenterX), up or down bound. It (1) stirs the water: prop wash multiplies plume
// diffusivity behind and under it, (2) flushes birds, turtles and beaver that are inside their flight-initiation distance (FID), (3) adds noise.
// Cited: bald eagle FID 131.2 m (Smith 1988 thesis [abs]); waterfowl 145 +/- 92 m (Mayer et al. 2019, PLoS ONE [abs]); wading-bird set-back about
// 100 m (Rodgers & Smith 1995 [abs]; used as a flush distance here, illustrative); navigation-induced velocity changes up to 300% of ambient
// (Illinois / UMR study, survey §2.2 [abs]). Everything else is illustrative.
import { mulberry32 } from '../contracts.js';
import { LAYOUT, ID, mainCenterX } from './ids.js';

export { mulberry32 };

export const BOATS = Object.freeze({
  EVERY_S: Object.freeze([600, 1800]), // illustrative: gap between tows entering the reach
  SPEED_MS: 3, // illustrative: a typical tow moves about 5-6 mph (2.5 m/s); 3 m/s with +/-20% per tow
  SPEED_JITTER: 0.2, // illustrative
  LENGTH_M: 300, // illustrative: a 15-barge tow
  BEAM_M: 32, // illustrative: 3 barges abreast
  PEAK_MIX: 4, // survey §2.2 [abs]: velocity changes up to 300% of ambient -> diffusivity multiplier 1 + 3 at the stern (mapping to K is illustrative)
  WASH_TAU_S: 180, // illustrative: wash decays over "a few minutes" behind the tow
  WASH_HALF_M: 80, // illustrative: lateral half-width of the wash (tapers linearly to 1 at this distance from the channel centreline)
  NOISE_DB_10M: 100, // illustrative: tow noise level 10 m from the hull
  AMBIENT_DB: 35, // illustrative
  MARGIN_M: 60, // illustrative: a tow is created this far beyond the reach edge
});

/** Flight-initiation distance (m) by species id: how close a tow may get before the animal leaves. */
export const FID = Object.freeze({
  [ID.EAGLE]: 131.2, // Smith 1988 [abs]
  [ID.WOOD_DUCK]: 145, // Mayer et al. 2019 [abs] (waterfowl)
  [ID.HERON]: 100, // Rodgers & Smith 1995 colony set-back [abs]; used as an FID: illustrative
  [ID.MAP_TURTLE]: 40, // illustrative (Jain-Schlaepfer 2016 gives disturbance rates, not a distance)
  [ID.BEAVER]: 30, // illustrative
  [ID.CORMORANT]: 100, // illustrative
  [ID.OSPREY]: 150, // illustrative (a Florida boat study via search paraphrase [abs])
});

const dist2seg = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const u = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + u * dx), py - (ay + u * dy));
};

/**
 * createBoats({seed, everyS, speedMs, lengthM, beamM}) -> { step(t, dt), boats(), washAt(x, y), flushes(animals, fidBySpecies), noiseDbAt(x, y), scheduleNow(dir) }.
 * A boat: { id, x, y, heading (rad, direction of travel), dir (-1 downbound = toward -y, +1 upbound), lengthM, beamM, speedMs }; (x, y) is the tow's centre.
 */
export function createBoats({ seed = 1, everyS = BOATS.EVERY_S, speedMs = BOATS.SPEED_MS, lengthM = BOATS.LENGTH_M, beamM = BOATS.BEAM_M } = {}) {
  const rng = mulberry32(seed >>> 0);
  const list = [];
  let nextAt = null, nextId = 1, clock = 0;
  const gap = () => everyS[0] + rng() * (everyS[1] - everyS[0]);
  const edge = LAYOUT.REACH_HALF_M + lengthM / 2 + BOATS.MARGIN_M;

  const tangent = (b) => Math.atan2(b.dir, mainCenterX(b.y + b.dir) - mainCenterX(b.y)); // direction of travel along the bending centreline
  function spawn(dir) {
    const d = dir === 1 || dir === -1 ? dir : rng() < 0.5 ? -1 : 1;
    const sp = speedMs * (1 + (rng() * 2 - 1) * BOATS.SPEED_JITTER);
    const y = -d * edge; // downbound (dir -1) starts at +y and moves to -y
    const b = { id: `tow${nextId++}`, x: mainCenterX(y), y, heading: 0, dir: d, lengthM, beamM, speedMs: sp };
    b.heading = tangent(b);
    list.push(b);
    return b;
  }

  function step(t, dt) {
    clock = t;
    if (nextAt === null) nextAt = t + gap();
    while (t >= nextAt) { spawn(); nextAt += gap(); }
    for (const b of list) { b.y += b.dir * b.speedMs * dt; b.x = mainCenterX(b.y); b.heading = tangent(b); }
    for (let i = list.length - 1; i >= 0; i--) if (Math.abs(list[i].y) > edge + 1) list.splice(i, 1);
  }
  const boats = () => list.map((b) => ({ id: b.id, x: b.x, y: b.y, heading: b.heading, dir: b.dir, lengthM: b.lengthM, beamM: b.beamM, speedMs: b.speedMs }));

  /** Plume diffusivity multiplier >= 1: peak PEAK_MIX within the tow's footprint, decaying exponentially behind it (age = distance behind the stern / speed). */
  function washAt(x, y) {
    let m = 1;
    for (const b of list) {
      const along = (y - b.y) * b.dir; // + ahead of the centre
      if (along > b.lengthM / 2) continue; // ahead of the bow: undisturbed
      const lat = Math.abs(x - mainCenterX(y));
      const taper = Math.max(0, 1 - lat / BOATS.WASH_HALF_M);
      if (taper === 0) continue;
      const age = along >= -b.lengthM / 2 ? 0 : (-along - b.lengthM / 2) / b.speedMs;
      const v = 1 + (BOATS.PEAK_MIX - 1) * Math.exp(-age / BOATS.WASH_TAU_S) * taper;
      if (v > m) m = v;
    }
    return m < 1.001 ? 1 : m;
  }

  function nearestTowM(b, x, y) { // metres from the hull edge, along the tow's bending centreline (11 points)
    let best = Infinity, px = null, py = null;
    for (let k = 0; k <= 10; k++) {
      const yy = b.y + b.dir * (b.lengthM * (k / 10 - 0.5));
      const xx = mainCenterX(yy);
      if (px !== null) best = Math.min(best, dist2seg(x, y, px, py, xx, yy));
      px = xx; py = yy;
    }
    return Math.max(0, best - b.beamM / 2);
  }

  /** Animals inside their FID of the nearest tow: [{animalId, boatId, distance}]. Animals with no FID entry are never flushed. */
  function flushes(animals, fidBySpecies = FID) {
    const out = [];
    for (const a of animals || []) {
      if (!a || a.dead || a.away) continue;
      const fid = fidBySpecies[a.speciesId];
      if (!(fid > 0)) continue;
      let best = Infinity, bid = null;
      for (const b of list) { const d = nearestTowM(b, a.x, a.y); if (d < best) { best = d; bid = b.id; } }
      if (best <= fid) out.push({ animalId: a.id, boatId: bid, distance: best });
    }
    return out;
  }

  /** Illustrative tow noise (dB) for masking calls: spherical spreading from the hull, loudest tow wins, floored at the ambient level. */
  function noiseDbAt(x, y) {
    let db = BOATS.AMBIENT_DB;
    for (const b of list) {
      const d = Math.max(nearestTowM(b, x, y), 1);
      db = Math.max(db, BOATS.NOISE_DB_10M - 20 * Math.log10(d / 10));
    }
    return db;
  }

  /** Put a tow in the reach now (for a scenario); dir -1 downbound (default random), +1 upbound. Returns the boat's id. */
  const scheduleNow = (dir) => spawn(dir).id;

  return { step, boats, washAt, flushes, noiseDbAt, scheduleNow, time: () => clock };
}
