// Muskox group defence against wolves (ARCTIC-PLAN §12 mechanic 5): pure, unwired, deterministic for a seed. Source: Mech LD 2007, Arctic 60:145-149
// (19 hunts observed on Ellesmere; docs/research-drafts/texts/mech-2007-arctic.txt). The paper is qualitative: it reports that one herd detected a
// charging pack at about 100 m, grouped, protected all seven calves, and the wolves quickly gave up. NO capture rate is measured; every magnitude here
// is illustrative and only the directions (spread loses calves, a ring does not, wolves quit a ring) come from the paper.
import { mulberry32 } from '../contracts.js';

export { mulberry32 };

export const HERD = Object.freeze({
  DETECT_M: 100, // Mech 2007: the herd reached within 100 m of hidden wolves and still detected them in time (one observation; the distance is illustrative beyond that)
  HOLD_M: 250, // illustrative: a formed group stays grouped while wolves are inside this distance (hysteresis)
  RING_RADIUS_M: 15, // illustrative: the herd counts as compact when every member is within this distance of the centroid
  RING_FORM_S: 20, // illustrative: time from detection to a formed ring (Mech: the herd grouped "momentarily", 30 s in the 2006 log)
  GIVE_UP_S: 60, // illustrative: wolves quit a held ring after testing it this long (Mech: "The wolves quickly gave up")
  SPACING_M: 2.5, // illustrative: room per adult on the ring
  MIN_RING_R_M: 4, // illustrative
  CALF_INNER_FRAC: 0.4, // illustrative: calves stand inside, within this fraction of the ring radius
  CAPTURE_CALF: Object.freeze({ spread: 0.35, bunching: 0.12, ring: 0.01 }), // illustrative: directions only (Mech 2007: wolves focus on calves; a grouped herd lost none)
  ADULT_FRAC: 0.1, // illustrative: an adult is far harder to take than a calf
});

const alive = (a) => a && !a.dead && !a.away;

function centroid(members) {
  let x = 0, y = 0;
  for (const m of members) { x += m.x; y += m.y; }
  return { x: x / members.length, y: y / members.length };
}

/** Distance from the nearest wolf to the nearest member (Infinity when either side is empty). */
export function nearestWolfM(members, wolves) {
  let best = Infinity;
  for (const w of wolves || []) {
    if (!alive(w)) continue;
    for (const m of members || []) { if (!alive(m)) continue; const d = Math.hypot(w.x - m.x, w.y - m.y); if (d < best) best = d; }
  }
  return best;
}

/**
 * 'spread' (grazing, wolves not detected), 'bunching' (wolves detected, herd closing up) or 'ring' (compact: every member within RING_RADIUS_M of the centroid).
 * prev lets a formed group persist while wolves stay inside HOLD_M. Geometry only; the timed version is createHerd().
 */
export function herdState(members, wolves, prev = 'spread') {
  const ms = (members || []).filter(alive);
  if (!ms.length) return 'spread';
  const d = nearestWolfM(ms, wolves);
  const active = d <= HERD.DETECT_M || (prev !== 'spread' && d <= HERD.HOLD_M);
  if (!active) return 'spread';
  const c = centroid(ms);
  const spread = Math.max(...ms.map((m) => Math.hypot(m.x - c.x, m.y - c.y)));
  return spread <= HERD.RING_RADIUS_M ? 'ring' : 'bunching';
}

/** True for a held ring once the wolves have tested it for GIVE_UP_S. A herd that is not in a ring is never given up on. */
export function wolfGiveUp(state, timeTesting) {
  return state === 'ring' && timeTesting >= HERD.GIVE_UP_S;
}

/** Probability a wolf attack takes the target, by herd state (illustrative; calf flag a.calf). Non-increasing from spread to ring. */
export function captureChance(state, target) {
  const base = HERD.CAPTURE_CALF[state] ?? HERD.CAPTURE_CALF.spread;
  return target && target.calf ? base : base * HERD.ADULT_FRAC;
}

/**
 * Where the members stand in a ring around center: adults on a circle facing out, calves inside near the centre. Returns
 * [{ id, x, y, heading }] (heading in radians, outward) in a stable order (adults then calves, each sorted by id). Pure.
 */
export function ringPositions(center, members) {
  const ms = (members || []).filter(alive).slice().sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
  const adults = ms.filter((m) => !m.calf), calves = ms.filter((m) => m.calf);
  const R = Math.max(HERD.MIN_RING_R_M, (Math.max(adults.length, 1) * HERD.SPACING_M) / (2 * Math.PI));
  const out = [];
  adults.forEach((m, i) => {
    const th = (2 * Math.PI * i) / Math.max(adults.length, 1);
    out.push({ id: m.id, x: center.x + R * Math.cos(th), y: center.y + R * Math.sin(th), heading: th });
  });
  calves.forEach((m, i) => {
    const th = (2 * Math.PI * i) / Math.max(calves.length, 1);
    const r = calves.length > 1 ? R * HERD.CALF_INNER_FRAC : 0;
    out.push({ id: m.id, x: center.x + r * Math.cos(th), y: center.y + r * Math.sin(th), heading: th });
  });
  return out;
}

/** Stateful herd: timers for ring formation and wolf testing, a capture roll and counters. One per herd. */
export function createHerd({ seed = 1 } = {}) {
  const rngInternal = mulberry32(seed);
  let state = 'spread', detectedFor = 0, testingFor = 0, gaveUp = false;
  const stats = { calvesLost: 0, adultsLost: 0, giveUps: 0, ringsFormed: 0 };

  /** members, wolves: arrays with { id, x, y, calf? }. dt seconds. Returns { state, testingFor, gaveUp }. */
  function step({ members = [], wolves = [], dt = 1 } = {}) {
    const geo = herdState(members, wolves, state);
    if (geo === 'spread') { state = 'spread'; detectedFor = 0; testingFor = 0; gaveUp = false; return { state, testingFor, gaveUp }; }
    detectedFor += dt;
    // bunching until the ring has had RING_FORM_S to form, even when the members already stand close
    const next = geo === 'ring' && detectedFor >= HERD.RING_FORM_S ? 'ring' : 'bunching';
    if (next === 'ring' && state !== 'ring') stats.ringsFormed++;
    state = next;
    testingFor = state === 'ring' ? testingFor + dt : 0;
    if (!gaveUp && wolfGiveUp(state, testingFor)) { gaveUp = true; stats.giveUps++; }
    return { state, testingFor, gaveUp };
  }

  /** A wolf attack on target (a member). Returns { success, p }; counts calves and adults lost. */
  function attack(target, rng = rngInternal) {
    const p = captureChance(state, target);
    const success = rng() < p;
    if (success) { if (target && target.calf) stats.calvesLost++; else stats.adultsLost++; }
    return { success, p, state };
  }

  function reset() { state = 'spread'; detectedFor = 0; testingFor = 0; gaveUp = false; for (const k of Object.keys(stats)) stats[k] = 0; }

  return { step, attack, reset, state: () => state, gaveUp: () => gaveUp, counters: () => ({ ...stats }) };
}
