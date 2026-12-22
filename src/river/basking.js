// Map turtle basking and the dive cascade (RIVER-PLAN §5 mechanic 8). Turtles bask on snags and logs; when one drops (a detected eagle or heron,
// a boat flush, a beaver slap) its neighbours on the same or nearby snags follow within a short lag, then stay under water for a while before climbing
// back out. Direction from field natural history (basking turtles dive in sequence; boat disturbance 0.15-1.23 per hour, Jain-Schlaepfer et al. 2016
// [abs]); every number here is illustrative. Pure, deterministic for a seed, no sim imports.
import { mulberry32 } from '../contracts.js';

export { mulberry32 };

export const BASKING = Object.freeze({
  SNAP_M: 8, // illustrative: a turtle within this of a snag basks on it
  NEARBY_M: 25, // illustrative: snags (or loose turtles) within this of the dropper's anchor join the cascade
  LAG_BASE_S: 0.5, // illustrative: shortest lag between one drop and its neighbour's
  LAG_PER_M_S: 0.15, // illustrative: extra lag per metre between anchors
  LAG_JITTER_S: 0.5, // illustrative
  HOLD_S: Object.freeze([120, 600]), // illustrative: 2-10 min under water before re-emerging
  SLAP_M: 50, // illustrative: a beaver tail slap within this range drops basking turtles (no response-radius study found; Rosell et al. 2022 [abs])
});

/**
 * createBasking({snags, seed, params}) -> { step(t, dt, turtles, threatsDetected) -> {drops, reemerge}, onSlap(x, y, t), stats() }.
 * snags: [{x, y, id?}]. turtles: [{id, x, y}]; threatsDetected: ids of turtles that detected a threat or were flushed by a boat this step.
 * drops: [{id, cause: 'detect'|'cascade'|'slap', fromId}]; reemerge: [{id}]. The module tracks each turtle's state ('bask' or 'dive'); isBasking(id) reads it.
 */
export function createBasking({ snags = [], seed = 1, params = {} } = {}) {
  const P = { ...BASKING, ...params };
  const rng = mulberry32(seed >>> 0);
  const state = new Map(); // id -> { mode: 'bask'|'dive', holdUntil }
  let seen = []; // turtles of the last step (onSlap's default)
  const pending = []; // { at, id, cause, fromId }
  const st = { drops: 0, cascadeDrops: 0, reemerges: 0 };

  const anchor = (a) => {
    let best = null, bd = P.SNAP_M;
    for (const s of snags) { const d = Math.hypot(s.x - a.x, s.y - a.y); if (d <= bd) { bd = d; best = s; } }
    return best ? { x: best.x, y: best.y } : { x: a.x, y: a.y };
  };
  const hold = () => P.HOLD_S[0] + rng() * (P.HOLD_S[1] - P.HOLD_S[0]);
  const get = (id) => { let s = state.get(id); if (!s) { s = { mode: 'bask', holdUntil: 0 }; state.set(id, s); } return s; };

  function drop(id, t, cause, fromId, out) {
    const s = get(id);
    if (s.mode === 'dive') { s.holdUntil = Math.max(s.holdUntil, t + hold()); return; } // a fresh scare while under water extends the stay
    s.mode = 'dive'; s.holdUntil = t + hold();
    out.push({ id, cause, fromId: fromId ?? null });
    st.drops++; if (cause === 'cascade') st.cascadeDrops++;
  }

  function step(t, dt, turtles, threatsDetected = []) {
    const drops = [], reemerge = [];
    const list = (turtles || []).filter((a) => a && !a.dead && !a.away);
    const byId = new Map(list.map((a) => [a.id, a]));
    seen = list;
    for (const id of threatsDetected) {
      const a = byId.get(id);
      if (!a) continue;
      const wasBasking = get(id).mode === 'bask';
      drop(id, t, 'detect', null, drops);
      if (!wasBasking) continue;
      const an = anchor(a);
      for (const b of list) {
        if (b.id === id || get(b.id).mode !== 'bask') continue;
        const d = Math.hypot(anchor(b).x - an.x, anchor(b).y - an.y);
        if (d > P.NEARBY_M) continue;
        pending.push({ at: t + P.LAG_BASE_S + P.LAG_PER_M_S * d + rng() * P.LAG_JITTER_S, id: b.id, cause: 'cascade', fromId: id });
      }
    }
    for (let i = pending.length - 1; i >= 0; i--) { // dispatch scheduled drops (lagged cascades and slaps)
      const p = pending[i];
      if (p.at > t) continue;
      pending.splice(i, 1);
      if (byId.has(p.id)) drop(p.id, t, p.cause, p.fromId, drops);
    }
    for (const a of list) {
      const s = get(a.id);
      if (s.mode === 'dive' && t >= s.holdUntil) { s.mode = 'bask'; reemerge.push({ id: a.id }); st.reemerges++; }
    }
    return { drops, reemerge };
  }

  /** A beaver tail slap at (x, y): turtles basking within SLAP_M drop at the next step (those further away do not). Uses the turtles of the last step (or pass a list as the 4th argument). */
  function onSlap(x, y, t, turtles = seen) {
    for (const a of turtles) {
      if (!a || a.dead || a.away || get(a.id).mode !== 'bask') continue;
      const d = Math.hypot(a.x - x, a.y - y);
      if (d <= P.SLAP_M) pending.push({ at: t + P.LAG_BASE_S + P.LAG_PER_M_S * d * 0.3 + rng() * P.LAG_JITTER_S, id: a.id, cause: 'slap', fromId: null });
    }
  }
  const isBasking = (id) => !state.has(id) || state.get(id).mode === 'bask';
  const stats = () => ({ ...st, diving: [...state.values()].filter((s) => s.mode === 'dive').length, pending: pending.length });
  return { step, onSlap, isBasking, stats };
}
