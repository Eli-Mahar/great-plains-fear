// Arctic adapter between the shared simulation loop and the pure entity tracker (docs/ARCTIC-PLAN.md §9–10).
// sim.js calls step(now) before animal movement, applies returned intents through its ordinary steering/hunt code, and owns captures.
import { createArcticInteractionLoop } from './behavior.js';
import { meltAt } from './snow.js';

export const ARCTIC_HOOK = Object.freeze({
  RUN_S: 900, // illustrative: compressed run spans the melt
});

/**
 * ctx: { animals, snowpack, seed?, runS?, params?, onIntent?(intent), onEvent?(event) }.
 * The adapter supplies the same melt fraction to the snow field and the behavior loop. It deliberately leaves movement, fear and kills to
 * sim.js so Arctic attacks can reuse the existing capture path.
 */
export function createArcticHooks(ctx) {
  const { animals, snowpack } = ctx;
  if (!snowpack || typeof snowpack.at !== 'function') throw new TypeError('snowpack.at(x, y, meltFrac) is required');
  const runS = Number.isFinite(ctx.runS) && ctx.runS > 0 ? ctx.runS : ARCTIC_HOOK.RUN_S;
  const loop = createArcticInteractionLoop({
    animals, seed: ctx.seed ?? 1, params: ctx.params,
    snowAt: (x, y, now) => snowpack.at(x, y, meltAt(now, runS)),
  });

  function step(now) {
    const meltFrac = meltAt(now, runS);
    const result = loop.step(now, meltFrac);
    if (typeof ctx.onIntent === 'function') for (const intent of result.intents) ctx.onIntent(intent);
    if (typeof ctx.onEvent === 'function') for (const event of result.events) ctx.onEvent(event);
    return result;
  }

  return {
    step,
    reset: loop.reset,
    targetOf: loop.targetOf,
    track: loop.track,
    tracksFor: loop.tracksFor,
    events: loop.events,
  };
}
