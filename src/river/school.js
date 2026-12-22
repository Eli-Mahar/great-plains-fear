// Fish schooling for shiners, shad and minnows (RIVER-PLAN §5 item 4): boids-style cohesion, alignment and separation, an alarm state that tightens the
// school and drops it toward the bed, social facilitation that passes the alarm member to member faster than the cue plume (Mathis 1996 via Wisenden
// 2008 [FT]: the alarm spreads through a shoal faster than the chemical cue), and rheotaxis (a station-holding fish faces and swims into the current).
// Pure, deterministic for a seed, no sim imports. Only the directions are cited; every magnitude is illustrative.
import { mulberry32 } from '../contracts.js';

export { mulberry32 };

export const SCHOOL = Object.freeze({
  NEIGHBOUR_M: 12, // illustrative: neighbours that count for cohesion and alignment
  SEP_CALM_M: 1.5, // illustrative: preferred minimum spacing, calm
  SEP_ALARM_M: 0.6, // illustrative: tighter when alarmed
  COHESION_CALM: 0.25, // illustrative gains (1/s)
  COHESION_ALARM: 1.0,
  ALIGN: 0.5,
  SEPARATE: 2.0,
  CRUISE_MS: 0.5, // illustrative: ordinary school swimming speed
  FLEE_MS: 1.2, // illustrative: alarmed speed (capped)
  HOLD_FRAC_CALM: 0.6, // illustrative: calm target height above the bed as a fraction of depth, when the member gives none
  HOLD_FRAC_ALARM: 0.08, // illustrative: alarmed fish drop to the bed
  SPREAD_R_M: 5, // illustrative: an alarmed fish alarms neighbours within this distance
  SPREAD_LATENCY_S: 0.3, // illustrative: a startle takes this long to pass to a neighbour (fish startle latencies are tens to hundreds of ms)
  SPREAD_PER_S: 3, // illustrative: probability rate per second of passing it once the latency has elapsed
  MIN_FLOW_MS: 0.02, // below this the current gives no heading
});

/**
 * createSchools({seed, params}) -> { step(dt, t, members, alarmedSet, flowFn, stage), alarmSpread(dt), stats() }.
 * members: [{id, x, y, vx?, vy?, alt?, depth?, swimFrac?, schoolId?}]; one school per schoolId (or speciesId when absent). alarmedSet: Set of ids the caller keeps.
 * step returns Map id -> { vx, vy (desired velocity, m/s, relative to the ground), altFrac (target height above the bed as a fraction of depth),
 *   swimVx, swimVy (velocity through the water = ground velocity minus flow; into the current when holding station),
 *   heading (rad, facing into the current when holding station), spacingM (target separation) }.
 * alarmSpread(dt) uses the members and alarmedSet of the last step and returns the ids newly alarmed by their neighbours (the caller adds them).
 */
export function createSchools({ seed = 1, params = {} } = {}) {
  const P = { ...SCHOOL, ...params };
  const rng = mulberry32(seed >>> 0);
  let last = { members: [], alarmed: new Set() };
  const exposure = new Map(); // id -> seconds spent near an alarmed neighbour
  const fired = new Set();
  let spreadEvents = 0, lastSpacing = 0;

  const groupOf = (m) => m.schoolId ?? m.speciesId ?? '_';

  function step(dt, t, members, alarmedSet = new Set(), flowFn = null, stage = 1) {
    last = { members, alarmed: alarmedSet };
    for (const id of [...fired]) if (!alarmedSet.has(id)) fired.delete(id);
    const groups = new Map();
    for (const m of members || []) { if (m.dead || m.away) continue; const g = groupOf(m); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(m); }
    const out = new Map();
    let nnSum = 0, nnN = 0;
    for (const grp of groups.values()) {
      for (const a of grp) {
        const alarmed = alarmedSet.has(a.id);
        const sep = alarmed ? P.SEP_ALARM_M : P.SEP_CALM_M, kc = alarmed ? P.COHESION_ALARM : P.COHESION_CALM;
        let cx = 0, cy = 0, ax = 0, ay = 0, n = 0, sx = 0, sy = 0, nn = Infinity;
        for (const b of grp) {
          if (b === a) continue;
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
          if (d < nn) nn = d;
          if (d > P.NEIGHBOUR_M) continue;
          cx += dx; cy += dy; ax += b.vx || 0; ay += b.vy || 0; n++;
          if (d < sep) { const w = (sep - d) / sep / Math.max(d, 0.05); sx -= dx * w; sy -= dy * w; }
        }
        let vx = 0, vy = 0;
        if (n > 0) {
          vx += kc * (cx / n) + P.ALIGN * (ax / n - (a.vx || 0)) * 0.2;
          vy += kc * (cy / n) + P.ALIGN * (ay / n - (a.vy || 0)) * 0.2;
          if (Number.isFinite(nn)) { nnSum += nn; nnN++; }
        }
        vx += P.SEPARATE * sx; vy += P.SEPARATE * sy;
        // rheotaxis: swim into the current at the current's speed, holding station; alarmed fish flee instead of holding
        let heading = a.heading ?? 0;
        const f = flowFn ? flowFn(a.x, a.y, stage) || {} : {};
        const fx = Number.isFinite(f.vx) ? f.vx : 0, fy = Number.isFinite(f.vy) ? f.vy : 0, fs = Math.hypot(fx, fy);
        const cap = alarmed ? P.FLEE_MS : P.CRUISE_MS, sp = Math.hypot(vx, vy);
        if (sp > cap) { vx *= cap / sp; vy *= cap / sp; }
        // vx, vy are GROUND velocities (holding station = 0 plus the school terms); the swim through the water is that minus the flow
        // (so a station-holder swims at the current's speed, upstream). A calm fish faces into the current; a fleeing one faces its escape direction.
        if (fs > P.MIN_FLOW_MS) heading = alarmed && sp > 0.05 ? Math.atan2(vy, vx) : Math.atan2(-fy, -fx);
        out.set(a.id, { vx, vy, swimVx: vx - fx, swimVy: vy - fy, altFrac: alarmed ? P.HOLD_FRAC_ALARM : a.swimFrac ?? P.HOLD_FRAC_CALM, heading, spacingM: sep });
      }
    }
    lastSpacing = nnN ? nnSum / nnN : 0;
    return out;
  }

  function alarmSpread(dt) {
    const newly = [];
    const { members, alarmed } = last;
    const src = (members || []).filter((m) => alarmed.has(m.id) && !m.dead && !m.away);
    for (const b of members || []) {
      if (b.dead || b.away || alarmed.has(b.id) || fired.has(b.id)) continue;
      const g = groupOf(b);
      let near = false;
      for (const a of src) if (groupOf(a) === g && Math.hypot(a.x - b.x, a.y - b.y) <= P.SPREAD_R_M) { near = true; break; }
      if (!near) { exposure.delete(b.id); continue; }
      const e = (exposure.get(b.id) || 0) + dt;
      exposure.set(b.id, e);
      if (e >= P.SPREAD_LATENCY_S && rng() < 1 - Math.exp(-P.SPREAD_PER_S * dt)) { newly.push(b.id); fired.add(b.id); exposure.delete(b.id); spreadEvents++; }
    }
    return newly;
  }
  const stats = () => ({ meanNearestM: lastSpacing, alarmed: last.alarmed.size, spreadEvents });
  return { step, alarmSpread, stats };
}
