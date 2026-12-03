// Kleptoparasitism: bald eagles robbing ospreys that carry a fish (RIVER-PLAN §5, survey: eagle piracy of ospreys [mem]; no success rate was found in
// the literature read, so every magnitude here is illustrative and only the direction is stated: an eagle near a fish-carrying osprey gives chase,
// and sometimes the osprey drops the fish and the eagle takes it). Pure, deterministic for a seed, no sim imports.
import { mulberry32 } from '../contracts.js';

export { mulberry32 };

export const PIRACY = Object.freeze({
  DETECT_M: 150, // illustrative: an eagle notices a carrying osprey within this distance
  CHASE_RATE_PER_S: 0.2, // illustrative: chance rate per second that an eagle in range starts a chase
  CHASE_S: 20, // illustrative: duration of a chase
  SUCCESS_P: 0.4, // illustrative: chance the osprey drops the fish (success rate not found in the survey)
  EAGLE_COOLDOWN_S: 180, // illustrative: an eagle does not chase again for this long after a chase
  OSPREY_COOLDOWN_S: 90, // illustrative: an osprey that escaped is not chased again for this long
});

const alive = (a) => a && !a.dead && !a.away;

/**
 * createPiracy({seed, params}) -> { step(t, dt, eagles, ospreys) -> events, stats() }.
 * Animals are plain {id, x, y, state?}; an osprey with state 'carry' holds a fish. Events: {type: 'chase'|'steal'|'escape'|'landed', eagleId, ospreyId}; 'landed' = the osprey left the carry state mid-chase (no osprey cooldown, not counted as an escape).
 * On 'steal' the hook makes the osprey drop the fish (state leaves 'carry') and the eagle take it; on 'escape' nothing changes.
 */
export function createPiracy({ seed = 1, params = {} } = {}) {
  const P = { ...PIRACY, ...params };
  const rng = mulberry32(seed >>> 0);
  const chases = new Map(); // eagleId -> { ospreyId, endsAt }
  const eagleCool = new Map(), ospreyCool = new Map();
  const st = { chases: 0, steals: 0, escapes: 0, landed: 0 };

  function step(t, dt, eagles, ospreys) {
    const events = [];
    const byId = new Map((ospreys || []).map((o) => [o.id, o]));
    const eById = new Map((eagles || []).map((e) => [e.id, e]));
    // resolve running chases
    for (const [eid, c] of [...chases]) {
      const o = byId.get(c.ospreyId), e = eById.get(eid);
      const landed = alive(e) && alive(o) && o.state !== 'carry'; // the osprey set down (or ate) mid-chase: neither a steal nor an escape
      const aborted = !alive(e) || !alive(o) || o.state !== 'carry';
      if (!aborted && t < c.endsAt) continue;
      chases.delete(eid);
      eagleCool.set(eid, t + P.EAGLE_COOLDOWN_S);
      const win = !aborted && rng() < P.SUCCESS_P;
      if (landed) { events.push({ type: 'landed', eagleId: eid, ospreyId: c.ospreyId }); st.landed++; }
      else if (win) { events.push({ type: 'steal', eagleId: eid, ospreyId: c.ospreyId }); st.steals++; }
      else { events.push({ type: 'escape', eagleId: eid, ospreyId: c.ospreyId }); st.escapes++; ospreyCool.set(c.ospreyId, t + P.OSPREY_COOLDOWN_S); }
    }
    const chased = new Set([...chases.values()].map((c) => c.ospreyId));
    for (const e of eagles || []) {
      if (!alive(e) || chases.has(e.id) || (eagleCool.get(e.id) ?? -Infinity) > t) continue;
      let best = null, bd = P.DETECT_M;
      for (const o of ospreys || []) {
        if (!alive(o) || o.state !== 'carry' || chased.has(o.id) || (ospreyCool.get(o.id) ?? -Infinity) > t) continue;
        const d = Math.hypot(o.x - e.x, o.y - e.y);
        if (d <= bd) { bd = d; best = o; }
      }
      if (best && rng() < 1 - Math.exp(-P.CHASE_RATE_PER_S * dt)) {
        chases.set(e.id, { ospreyId: best.id, endsAt: t + P.CHASE_S });
        chased.add(best.id);
        events.push({ type: 'chase', eagleId: e.id, ospreyId: best.id });
        st.chases++;
      }
    }
    return events;
  }
  return { step, stats: () => ({ ...st, active: chases.size }) };
}
