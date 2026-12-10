// Savanna waterhole landscape of fear (v1.18 card A02). Pure ES module: no DOM, no sim imports, deterministic (no rng at all).
// Direction (abstract-level reading, see tables.js WATERHOLE and docs/v118/a02-savanna-depth.md): herbivores that are a predator's preferred prey
// avoid waterholes with a high long-term risk of meeting it; with the predator in the vicinity they stay away; and many spend more time accessing
// water to drink when the long- or short-term risk is high (Valeix et al. 2009; Makin et al. 2017; Periquet et al. 2010). Every number is illustrative.
// A ledger per pool holds, for each predator species, a short-term flag (in the vicinity now) and a long-term load (decayed history of presence and
// kills at the pool). A prey species meets them through weight(predator, prey): a predator that cannot hurt it adds nothing.
import { WATERHOLE as W } from './tables.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * pools: [{x, y, r}]. weight(predSpeciesId, preySpeciesId) -> 0..1 (1 = a full threat; 0 = harmless or not a ground predator).
 * tun: optional overrides of WATERHOLE (tests).
 */
export function createRiskLedger({ pools, weight, tun = {} }) {
  const T = { ...W, ...tun };
  const led = pools.map(() => new Map()); // per pool: predator species -> { load, at (last decay time), near (count in the vicinity now) }
  const cell = (pi, sid) => { let e = led[pi].get(sid); if (!e) { e = { load: 0, at: 0, near: 0 }; led[pi].set(sid, e); } return e; };
  const decay = (e, now) => { if (now > e.at) { e.load *= Math.exp(-(now - e.at) / T.LONG_TAU_S); e.at = now; } };
  return {
    tun: T,
    /** Start of a look: the vicinity counts are rebuilt by observe(). */
    begin() { for (const m of led) for (const e of m.values()) e.near = 0; },
    /** A predator of species sid was in the vicinity of pool pi for the last dtS seconds. */
    observe(pi, sid, now, dtS) { const e = cell(pi, sid); decay(e, now); e.near++; e.load += dtS / T.LONG_PRESENCE_S; },
    /** A kill by predator species sid at pool pi (the caller tests KILL_RADIUS_M). */
    kill(pi, sid, now) { const e = cell(pi, sid); decay(e, now); e.load += T.KILL_LONG; },
    /** Short-term risk 0-1 for prey species preyId at pool pi: the heaviest predator in the vicinity now. */
    shortRisk(pi, preyId) { let r = 0; for (const [sid, e] of led[pi]) if (e.near > 0) r = Math.max(r, weight(sid, preyId)); return clamp01(r); },
    /** Long-term risk 0-1: 1 - exp(-(sum over predators of weight x decayed load)). */
    longRisk(pi, preyId, now) { let s = 0; for (const [sid, e] of led[pi]) { decay(e, now); s += weight(sid, preyId) * e.load; } return clamp01(1 - Math.exp(-s)); },
    /** Seconds a thirsty animal waits before setting out, given what it has already waited this thirst episode (0 = go now). */
    deferS(pi, preyId, waitedS) { return this.shortRisk(pi, preyId) > 0.05 && waitedS < T.MAX_DEFER_S ? T.DEFER_S : 0; },
    /** Factor on the drinking time (1 = unchanged): longer with both risks (Valeix 2009 abstract: more time accessing water). */
    drinkFactor(pi, preyId, now) { return Math.min(T.DRINK_FACTOR_MAX, 1 + T.DRINK_K_SHORT * this.shortRisk(pi, preyId) + T.DRINK_K_LONG * this.longRisk(pi, preyId, now)); },
    reset() { for (const m of led) m.clear(); },
  };
}

/** Index of the nearest pool within rM of (x, y); -1 if none. */
export function poolNear(pools, x, y, rM = W.VICINITY_M) {
  let bi = -1, bd = rM;
  for (let i = 0; i < pools.length; i++) { const d = Math.hypot(pools[i].x - x, pools[i].y - y); if (d <= bd) { bd = d; bi = i; } }
  return bi;
}
