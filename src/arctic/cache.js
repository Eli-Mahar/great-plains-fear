// Arctic fox caches and raven raids (ARCTIC-PLAN §12 mechanic 4): pure, unwired, deterministic for a seed. Source: Careau V, Lecomte N, Giroux JF,
// Berteaux D 2007, J Ethol 25:79-82 (Bylot; docs/research-drafts/texts/careau-2007-jethol.txt, no page numbers in the extract). Rates are
// illustrative: the sample (5 interactions, 2 raids) is too small to derive one.
import { mulberry32 } from '../contracts.js';
import { ID } from './ids.js';

export { mulberry32 };

export const CACHE = Object.freeze({
  RAVEN_AT_CACHING: 10 / 199, // Careau 2007: ravens were present at 10 of 199 caching events (169 eggs and 30 lemmings); the anchor for how often a raven is around
  RAIDS_OF_INTERACTIONS: 2 / 5, // Careau 2007: 2 of 5 raven-fox interactions were successful raids (the other 3 were fox defences); a reference, not a per-event rate
  SEE_M: 40, // illustrative: a raven sees a cache (or the fox burying it) within this distance (Careau: ravens followed an egg-carrying fox at about 20 m)
  LEAVE_M: 8, // illustrative: the fox counts as gone once it is farther than this from the cache (Careau: an egg was taken about 10 s after the fox left)
  GUARD_M: 8, // illustrative: a fox within this distance of its cache can defend it
  RAID_M: 4, // illustrative: a raven must reach the cache to raid it
  RAID_RATE_PER_S: 1 / 60, // illustrative: chance per second a watching raven raids an undefended cache (Careau: a lemming was retrieved 121 s after the raven began searching)
  CHARGE_PERIOD_S: 30, // illustrative: time between fox charges (Careau: four charges in two minutes)
  DRIVE_OFF_P: 0.1, // illustrative, low: Careau's fox charged the raven four times in two minutes and failed to make it leave
  DETER_S: 20, // illustrative: a raven that was driven off stays away this long
  RECOVER_M: 3, // illustrative: a fox that returns this close retrieves its cache
  TTL_S: 1800, // illustrative: an unclaimed cache is forgotten after this long
});

const alive = (a) => a && !a.dead && !a.away;

export function createCaches({ seed = 1 } = {}) {
  const rngInternal = mulberry32(seed);
  const list = [];
  let nextId = 1;
  const stats = { made: 0, raided: 0, recovered: 0, charges: 0, drivenOff: 0, expired: 0 };
  const byItem = { raided: {}, made: {} };
  const bump = (o, k) => { o[k] = (o[k] || 0) + 1; };

  /** The fox caches an item ('egg' or 'lemming') at (x, y). Returns the cache record. */
  function cache(foxId, x, y, item, now = 0) {
    const c = { id: nextId++, foxId, x, y, item, madeAt: now, state: 'stored', foxLeft: false, foxLeftAt: null, seenBy: new Set(), deterredUntil: new Map(), lastCharge: -Infinity };
    list.push(c);
    stats.made++;
    bump(byItem.made, item);
    return c;
  }

  /** Does the raven see this cache? Within SEE_M of it and not away or dead. */
  const ravenSees = (raven, c) => alive(raven) && Math.hypot(raven.x - c.x, raven.y - c.y) <= CACHE.SEE_M;

  /** animals: { id, speciesId, x, y, dead?, away? }. Advances every stored cache by dt seconds and returns events. */
  function step({ animals = [], now = 0, dt = 1, rng = rngInternal } = {}) {
    const events = [];
    const ravens = animals.filter((a) => a.speciesId === ID.RAVEN && alive(a));
    const foxes = new Map(animals.filter((a) => a.speciesId === ID.FOX && !a.dead).map((a) => [a.id, a]));
    for (const c of list) {
      if (c.state !== 'stored') continue;
      if (now - c.madeAt > CACHE.TTL_S) { c.state = 'expired'; stats.expired++; events.push({ type: 'expired', cache: c }); continue; }
      const fox = foxes.get(c.foxId);
      const foxD = fox ? Math.hypot(fox.x - c.x, fox.y - c.y) : Infinity;
      if (foxD > CACHE.LEAVE_M && !c.foxLeft) { c.foxLeft = true; c.foxLeftAt = now; }
      const foxHere = foxD <= CACHE.GUARD_M;
      for (const r of ravens) if (ravenSees(r, c)) c.seenBy.add(r.id);

      // the fox comes back after leaving: it retrieves the cache (a recovery) before any raid this tick
      if (c.foxLeft && foxD <= CACHE.RECOVER_M) { c.state = 'recovered'; stats.recovered++; events.push({ type: 'recovered', cache: c, foxId: c.foxId }); continue; }

      for (const r of ravens) {
        if (!c.seenBy.has(r.id)) continue;
        const rd = Math.hypot(r.x - c.x, r.y - c.y);
        if (now < (c.deterredUntil.get(r.id) ?? -Infinity)) continue;
        if (foxHere) {
          // defence: the fox charges a raven that is working on its cache, and often fails to drive it off
          if (rd <= CACHE.SEE_M && now - c.lastCharge >= CACHE.CHARGE_PERIOD_S) {
            c.lastCharge = now; stats.charges++;
            const drove = rng() < CACHE.DRIVE_OFF_P;
            if (drove) { stats.drivenOff++; c.deterredUntil.set(r.id, now + CACHE.DETER_S); }
            events.push({ type: 'charge', cache: c, ravenId: r.id, drove });
          }
          continue; // no raid while the fox is at the cache
        }
        if (!c.foxLeft || rd > CACHE.RAID_M) continue; // a raid needs the fox gone first, and the raven at the cache
        if (rng() < 1 - Math.pow(1 - CACHE.RAID_RATE_PER_S, dt)) {
          c.state = 'raided'; c.raidedBy = r.id; stats.raided++; bump(byItem.raided, c.item);
          events.push({ type: 'raid', cache: c, ravenId: r.id, item: c.item, secondsAfterFoxLeft: now - c.foxLeftAt });
          break;
        }
      }
    }
    return events;
  }

  function reset() { list.length = 0; nextId = 1; for (const k of Object.keys(stats)) stats[k] = 0; byItem.raided = {}; byItem.made = {}; }

  return { cache, step, ravenSees, reset, caches: () => list, stored: () => list.filter((c) => c.state === 'stored'), counters: () => ({ ...stats }), byItem: () => ({ made: { ...byItem.made }, raided: { ...byItem.raided } }) };
}
