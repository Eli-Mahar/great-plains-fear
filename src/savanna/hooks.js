// Savanna sim hooks (v1.18 card A02): the waterhole landscape of fear. sim.js creates this only for BIOME === 'savanna' and o.waterholeRisk === true
// (snippets in docs/v118/a02-savanna-depth.md); with it absent nothing here runs and the savanna run is unchanged. Deterministic, no rng.
//   step(now)                       once per sub-step: ground predators within VICINITY_M of a pool feed that pool's risk ledger
//   thirstDefer(a, m, now)          seconds a thirsty animal waits before setting out (0 = go): a predator is at its pool
//   drinkSeconds(a, m, now, base)   the drinking time scaled by the pool's short- and long-term risk
//   onKill(ev, now)                 a kill logged near a pool raises its long-term risk
import { WATERHOLE as W } from './tables.js';
import { createRiskLedger, poolNear } from './waterhole.js';

/** ctx: { animals, pools, D, isGroundPredator(speciesId) -> bool (not airborne), thirsty(speciesId) -> bool, tun? } */
export function createSavannaHooks(ctx) {
  const { animals, pools, D } = ctx;
  const weight = (pred, prey) => (ctx.isGroundPredator(pred) ? Math.min(1, ((D[pred] && D[pred][prey]) || 0) / W.D_FULL) : 0);
  const ledger = createRiskLedger({ pools, weight, tun: ctx.tun });
  const waited = new Map(); // animal id -> seconds already deferred this thirst episode
  let lastT = -Infinity, nDeferred = 0, nSlowed = 0;
  return {
    ledger,
    step(now) {
      if (now - lastT < W.STEP_S) return;
      const dtS = Number.isFinite(lastT) ? now - lastT : W.STEP_S;
      lastT = now;
      ledger.begin();
      for (const a of animals) {
        if (a.taken || a.dead || a.removed || !D[a.speciesId] || !ctx.isGroundPredator(a.speciesId)) continue;
        const pi = poolNear(pools, a.x, a.y);
        if (pi >= 0) ledger.observe(pi, a.speciesId, now, dtS);
      }
    },
    thirstDefer(a, m, now) {
      if (!ctx.thirsty(a.speciesId)) return 0;
      const pi = poolNear(pools, a.x, a.y, Infinity); // the pool it would walk to (sim.js nearestPool)
      const w = waited.get(a.id) || 0;
      const d = ledger.deferS(pi, a.speciesId, w);
      if (d > 0) { waited.set(a.id, w + d); nDeferred++; }
      return d;
    },
    drinkSeconds(a, m, now, base) {
      waited.delete(a.id); // the thirst episode ends when it drinks
      const pi = Number.isInteger(m && m.pool) ? m.pool : poolNear(pools, a.x, a.y, Infinity);
      const f = ledger.drinkFactor(pi, a.speciesId, now);
      if (f > 1.0001) nSlowed++;
      return base * f;
    },
    onKill(ev, now) {
      const t = animals.find((x) => x.id === ev.preyId);
      if (!t || !ctx.isGroundPredator(ev.predator)) return;
      const pi = poolNear(pools, t.x, t.y, W.KILL_RADIUS_M);
      if (pi >= 0) ledger.kill(pi, ev.predator, now);
    },
    stats: () => ({ deferred: nDeferred, slowedDrinks: nSlowed, waiting: waited.size }),
    reset() { ledger.reset(); waited.clear(); lastT = -Infinity; nDeferred = 0; nSlowed = 0; },
  };
}
