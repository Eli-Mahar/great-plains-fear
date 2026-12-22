// REEF-2: socially acquired lionfish recognition (the "witness" channel), a second toggle inside the lionfish option. Pure and deterministic:
// no rng, no DOM, no sim imports. Off by default; REEF-1 behaviour is unchanged unless withLionfish({ learning: true }) is asked for.
//
// Rule (docs/research-drafts/REEF-R1R2.md R2a, Manassa, McCormick, Chivers & Ferrari 2013, Proc R Soc B 280:20130720, full text read; a two-fish
// laboratory study on the clownfish Amphiprion percula, odour of a novel predator): ONE exposure, together with a predator-experienced companion,
// is enough for a naive fish to respond to the predator afterwards; it works in darkness as well as light; a naive companion teaches nothing;
// and cues of disturbance alone (water from a frightened fish) raise caution but do NOT teach recognition. Direction only, one species, one lab pairing.
//
// Built here: a naive prey fish (its personal factor starts at the REEF-1 default, 0.625) that is within WITNESS_R_M of a demonstrator, a prey fish
// that is fleeing while a hunting lionfish is within DEMO_R_M of it, learns the lionfish: its personal naivety factor moves toward 1 (the full native
// response). A fish that only sees a fish fleeing with no lionfish near it (disturbance) learns nothing. No light or time-of-day term: it works in the dark.
//
// Everything numeric below is ILLUSTRATIVE (none is in any source): the witness radius (Manassa's tanks were under about 30 cm and measured no
// range), the demonstrator reach, the size of one exposure, the length of an episode, and the absence of any group-size effect (the paper had
// one demonstrator per observer). FORGETTING is not licensed by any source (the paper tested no retention): default none; `forgetTauS` opts into
// MEM-3's illustrative recovery time constant (src/memory.js MEMORY.RECOVERY_TAU_S) as an explicitly illustrative option.
import { MEMORY } from '../memory.js';

export const WITNESS = Object.freeze({
  WITNESS_R_M: 4, // illustrative: an observer this close to a demonstrator counts as having witnessed it (no source gives a range)
  DEMO_R_M: 8, // illustrative: a fleeing prey counts as reacting to the lionfish when it is this close to it (about the naive detection range, 12 m x 0.625)
  GAIN: 1, // illustrative: size of one exposure, as a share of the way to full recognition (1 = one exposure suffices, the direction cited; the size is not)
  EPISODE_S: 5, // illustrative: exposures of one observer closer together than this are one episode
  FORGET_TAU_S: MEMORY.RECOVERY_TAU_S, // the illustrative MEM-3 time constant, used only when forgetting is switched on (Infinity = no forgetting is the default)
});

/**
 * A witness-learning state for one sim. `menu` = the lionfish's prey ids (an object or array of ids). `base` = the species-level naivety {range, alarm}.
 * opts override WITNESS; `forgetTauS` (default Infinity: no forgetting). `lionId` = predator species id.
 */
export function createWitness({ base, menu, lionId = 'red-lionfish', ...opts }) {
  const C = { ...WITNESS, forgetTauS: Infinity, ...opts };
  const eats = new Set(Array.isArray(menu) ? menu : Object.keys(menu));
  const level = new Map(); // animal id -> learned share in (0, 1]
  const lastExp = new Map(); // animal id -> time of the last counted exposure
  const seen = new Map(); // lionfish id -> last time observe() ran for it (once per sim time)
  const cache = new Map(); // animal id -> { L, nv }
  let byId = null, nAnimals = -1, lastT = null;

  const mix = (x0, L) => x0 + (1 - x0) * L;
  const factorFor = (id) => {
    const L = level.get(id);
    if (!L) return base;
    let c = cache.get(id);
    if (!c || c.L !== L) { c = { L, nv: { range: mix(base.range, L), alarm: mix(base.alarm, L) } }; cache.set(id, c); }
    return c.nv;
  };

  /** One lionfish `p`, one sim time `now`: who has just witnessed a demonstrator reacting to it. Runs once per (lionfish, now). */
  function observe(now, p, animals) {
    if (seen.get(p.id) === now) return;
    seen.set(p.id, now);
    if (!byId || nAnimals !== animals.length) { byId = new Map(animals.map((a) => [a.id, a])); nAnimals = animals.length; }
    if (lastT !== null && now > lastT) {
      if (Number.isFinite(C.forgetTauS)) {
        const f = Math.exp(-(now - lastT) / C.forgetTauS);
        for (const [id, L] of level) { const nl = L * f; if (nl < 5e-4) { level.delete(id); lastExp.delete(id); } else level.set(id, nl); }
      }
    }
    if (lastT === null || now > lastT) lastT = now;
    for (const id of level.keys()) { const a = byId.get(id); if (!a || a.taken) { level.delete(id); lastExp.delete(id); } } // a respawned recruit is a new, naive fish
    const demos = [];
    for (const a of animals) if (a.state === 'flee' && !a.taken && eats.has(a.speciesId) && Math.hypot(a.x - p.x, a.y - p.y) <= C.DEMO_R_M) demos.push(a);
    if (!demos.length) return; // no demonstrator: nothing is learned (a flight with no lionfish near is disturbance only)
    for (const o of animals) {
      if (o.taken || !eats.has(o.speciesId) || (level.get(o.id) || 0) >= 1) continue;
      let near = false;
      for (const d of demos) if (d !== o && Math.hypot(o.x - d.x, o.y - d.y) <= C.WITNESS_R_M) { near = true; break; }
      if (!near) continue;
      const t0 = lastExp.get(o.id);
      if (t0 !== undefined && now - t0 < C.EPISODE_S) continue;
      lastExp.set(o.id, now);
      level.set(o.id, Math.min(1, (level.get(o.id) || 0) + C.GAIN));
    }
  }

  return {
    constants: C,
    base,
    observe,
    /** The sim hook: the naivety factors prey `b` uses toward hunting lionfish `p` at time `now` (observes first). */
    of(b, p, now, animals) { observe(now, p, animals); return factorFor(b.id); },
    /** Learned share of an animal in [0, 1]. */
    level: (id) => level.get(id) || 0,
    factor: factorFor,
    /** Ids that have learned something. */
    learned: () => [...level.keys()],
    /** Share of the given prey (menu species, alive) still at their naive default (level 0). */
    shareNaive(animals) { let n = 0, k = 0; for (const a of animals) if (eats.has(a.speciesId) && !a.taken) { n++; if (!level.get(a.id)) k++; } return n ? k / n : 0; },
    reset() { level.clear(); lastExp.clear(); seen.clear(); cache.clear(); byId = null; nAnimals = -1; lastT = null; },
  };
}
