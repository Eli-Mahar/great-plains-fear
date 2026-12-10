// Mangrove delta biome: the sim hooks (docs/MANGROVE-PLAN.md §5, §8b). sim.js calls these only when biome.js TIDAL is true, like src/desert/hooks.js and
// src/river/hooks.js. This file owns:
//  - the tide clock: model hour = START (setTideHour) + sim time x SIM_HOURS_PER_REAL_S, the spring setting, and the hand-over to terrain.js
//    (setDepthFn(tide.depthAt), setTideClock) so sample().depth follows the tide;
//  - the media (ids.js MEDIUM_OF + canBeAt, the way src/river/hooks.js does): blocked(), the cheap look-ahead test, flying/airborne, the height rules, who
//    may reach whom (birds take prey on exposed ground or in the shallows; fish and the mud crab only in water), and "nobody ends in an illegal medium":
//    an animal the tide has left in the wrong medium is carried to the nearest legal spot (fish and waders keep up with the water line);
//  - the tide-driven world for the non-visual species: fish, the mud crab and mullet follow the flood in and the ebb out; the edge hunters work the
//    moving water line; hunts are gated by tide.guildActive;
//  - the scenarios, the capture log (guild class bird/fish/edge, phase low/high) and sim.mangrove() (plan §8b).
// The crabs' visual escape machine is wire.js. Deterministic (own seeded stream). Every value is illustrative unless noted.
import { mulberry32, FRAME_MIN, FRAME_MAX } from '../contracts.js';
import {
  ID, Medium, MEDIUM_OF, canBeAt, SWIM_DEPTH_M, WADE_DEPTH_M, WET_DEPTH_M, SIM_HOURS_PER_REAL_S, TIDE, EDGE_HUNTERS, AERIAL, Stage,
} from './ids.js';
import * as TD from './tide.js';
import * as T from './terrain.js';
import { createWire } from './wire.js';
import { ECO } from '../ecology.js';

export const HOOK = Object.freeze({
  FLY_MARGIN_M: 3, // illustrative: above this over the local water or ground an animal counts as in the air (sim.js airborne)
  RELOC_MS: 25, // illustrative: speed at which an animal the tide has left in the wrong medium reaches the nearest legal spot (fish and waders keep up with the water line)
  LEGAL_MARGIN_M: 0.05, // illustrative: a relocated animal goes this far inside the legal band
  REACH_BIRD_M: 0.5, // illustrative: a bird takes prey on exposed ground or in water no deeper than this (tide.js CONST.EDGE_WET_M)
  FOLLOW_MS: { [ID.TOADFISH]: 5, [ID.MUD_CRAB]: 3, [ID.MULLET]: 2 }, // illustrative: how fast a fish rides the flood front
  FLOOD_BAND: { [ID.TOADFISH]: [0.15, 0.3], [ID.MUD_CRAB]: [0.2, 0.35], [ID.MULLET]: [0.3, 0.8] }, // illustrative: depth band these follow on the flood (the front, the fringe)
  EBB_DEEP_M: 0.45, // illustrative: on the ebb a water animal leaves water shallower than this
  EDGE_BAND: [-0.1, 0.3], // illustrative: the depth band the edge hunters work (the moving water line)
  FIRST_IN: [ID.TOADFISH, ID.MUD_CRAB], // illustrative: arrive first on the flood
  FIRST_IN_S: [5, 40], // illustrative: their next hunt starts this long after the water turns
  EDGE_FOLLOWERS: [ID.CROCODILE, ID.WATER_RAT, ID.EGRET, ID.HERON],
  PREY_PULL_M: 300, // illustrative: how far a first-in fish senses the crabs the flood is reaching
  PROBE_M: 25, // illustrative: how far the follow rules look for the way to shallower or deeper water
  HUNGER_UP_S: ECO.HUNGER_UP_S,
  CAPTURE_LOG_MAX: 600,
  PASS_HALF_M: 130, // illustrative: scripted passes are trimmed to this far either side of the colony
  PASS_GAP_S: 2, // illustrative: seconds between scripted passes (after the previous one ended)
  HABIT_PASSES: 26, // Hemmi & Merkle 2009: the first 26 dummy passes [agent-read, RESEARCH §20]
  AMBUSH_MAX_V_MS: 0.2, // illustrative: a crocodile moving faster than this is travelling, not lying in wait
  REST_S: 100, // illustrative: quiet time before the new-sector and tern passes, so crabs that fled the last habituating pass are back up
});

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const inFrame = (x, y) => x > FRAME_MIN + 3 && x < FRAME_MAX - 3 && y > FRAME_MIN + 3 && y < FRAME_MAX - 3;

// ---------- the sim's tide clock ----------
const GN = 1000, GC = 2; // look-ahead elevation grid (static ground; the water level is applied at read time)

/**
 * ctx: { animals, seed, sample, meta(a), fearMap(), ecoOn(), D, speciesMap, time(), api: { steer, hold, speedOf(sid), startScript(a, script), endHunt, logEco } }
 */
export function createMangroveHooks(ctx) {
  const { animals, seed = 1, meta, speciesMap, api } = ctx;
  let rngS = mulberry32(seed + 21), rngW = mulberry32(seed + 22); // own seeded streams, restarted by reset() so a reset replays the run exactly
  const rng = () => rngS();
  let hourOffset = 0, spring = TIDE.START_SPRING, pin = null; // pin: the tide held at one hour (the bird scenarios, which need the flat exposed)
  const toggles = { distanceAware: false, habituation: true, copying: true };
  const hourAt = (t) => (pin !== null ? pin : hourOffset + t * SIM_HOURS_PER_REAL_S);
  let hNow = TD.tideHeight(0, spring);

  // ---------- terrain hand-over ----------
  const clk = { tH: 0, spring };
  const clockFn = () => { clk.tH = hourAt(ctx.time()); clk.spring = spring; return clk; };
  function bindClock() { T.setDepthFn(TD.depthAt); T.setTideClock(clockFn); }
  bindClock();
  /** Called by the sim at the start of every sub-step: the water level used by every medium test this step. */
  function begin(now) { bindClock(); hNow = TD.tideHeight(hourAt(now), spring); floodNow = floodStart(now); }

  const depthXY = (x, y) => hNow - T.elevAt(x, y);
  const elevGrid = new Float32Array(GN * GN).fill(NaN);
  const elevCell = (x, y) => {
    const i = clamp(Math.floor((x - FRAME_MIN) / GC), 0, GN - 1), j = clamp(Math.floor((y - FRAME_MIN) / GC), 0, GN - 1), k = j * GN + i;
    let e = elevGrid[k];
    if (e !== e) { e = T.elevAt(FRAME_MIN + (i + 0.5) * GC, FRAME_MIN + (j + 0.5) * GC); elevGrid[k] = e; }
    return e;
  };
  const depthCell = (x, y) => hNow - elevCell(x, y);

  // ---------- the visual escapers ----------
  const wire = createWire({
    animals, rng: () => rngW(), meta, toggles: () => toggles, depthXY, time: ctx.time,
    api: { hold: api.hold, speedOf: api.speedOf, raiseFear: (id, v) => { const F = ctx.fearMap(); F.set(id, Math.max(F.get(id) || 0, v)); }, ecoOn: ctx.ecoOn, hungerUpS: HOOK.HUNGER_UP_S },
  });

  // ---------- media ----------
  /** True when `a` may not be at (x, y). Hidden (down) crabs are in their burrow, which is legal at any water level. */
  function blocked(a, x, y) {
    const med = MEDIUM_OF[a.speciesId];
    if (med === undefined || med === Medium.AIR || med === Medium.AMPHIBIOUS || med === Medium.CLIMBER) return false;
    if (med === Medium.FLAT && a.state === 'hidden') return false;
    if (med === Medium.WADER && a.state === 'perch') return false; // on a branch above the water
    return !canBeAt(med, depthXY(x, y) + 1e-6);
  }
  const flying = (a) => MEDIUM_OF[a.speciesId] === Medium.AIR && a.state !== 'perch';
  /** In the air or on a high perch: out of a ground hunter's reach. */
  const airborne = (a) => flying(a) || (a.alt !== undefined && a.alt > Math.max(0, depthXY(a.x, a.y)) + HOOK.FLY_MARGIN_M);
  const softCache = new Map();
  /** Look-ahead test per medium for sim.js steering (cached 2 m ground grid; the exact test stays in blocked()). edge(x, y) is the sim's frame-edge test. */
  function softTest(a, edge) {
    const med = MEDIUM_OF[a.speciesId];
    let t = softCache.get(med);
    if (!t) {
      t = med === Medium.WATER ? (x, y) => edge(x, y) || depthCell(x, y) < SWIM_DEPTH_M - 1e-6
        : med === Medium.WADER ? (x, y) => edge(x, y) || depthCell(x, y) > WADE_DEPTH_M
          : med === Medium.FLAT ? (x, y) => edge(x, y) || depthCell(x, y) > WET_DEPTH_M
            : (x, y) => edge(x, y);
      softCache.set(med, t);
    }
    return t;
  }
  /** Keep the height contract: a water animal sits in its water column, an amphibian rides the surface, a wader stands, a flier stays above the water. */
  function fixAlt(a, m, dt) {
    const med = MEDIUM_OF[a.speciesId];
    if (med === undefined) return;
    const d = Math.max(0, depthXY(a.x, a.y));
    if (med === Medium.WATER) {
      const fr = T.SWIM_FRAC[a.speciesId] || [0.3, 0.7];
      const pref = d * (fr[0] + (fr[1] - fr[0]) * hashFrac(a.id));
      let alt = a.alt === undefined ? pref : a.alt;
      alt += clamp(pref - alt, -0.5 * dt, 0.5 * dt);
      a.alt = clamp(alt, 0.03, Math.max(0.05, d - 0.03));
    } else if (med === Medium.WADER) {
      if (!m.perchHome && a.state !== 'perch' && a.alt !== undefined) delete a.alt;
    } else if (med === Medium.AMPHIBIOUS) {
      if (d <= 0.02) { if (a.alt !== undefined) delete a.alt; } else a.alt = d;
      if (a.speciesId === ID.CROCODILE && m.mode === 'forage' && d > 0.02) {
        const waiting = !(m.v >= HOOK.AMBUSH_MAX_V_MS); // lying in wait (not travelling along the edge): the look shows only eyes and snout
        if (waiting && (a.state === 'forage' || a.state === 'alert')) a.state = 'ambush';
        else if (!waiting && a.state === 'ambush') a.state = 'forage';
      }
    } else if (med === Medium.AIR) {
      if (a.state === 'perch') return;
      a.alt = Math.max(a.alt ?? 0, d + 0.3);
    }
  }
  const hashFrac = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10007) / 10007; };

  /** Reach rules: birds take prey on exposed ground or in the shallows; fish and the mud crab only where there is water to swim in; amphibians anywhere near. */
  function canReach(pred, prey) {
    const pm = MEDIUM_OF[pred.speciesId];
    const qd = depthXY(prey.x, prey.y);
    if (pm === Medium.AIR || pm === Medium.WADER) return qd <= HOOK.REACH_BIRD_M;
    if (pm === Medium.WATER) return qd >= SWIM_DEPTH_M - 1e-6;
    return true;
  }
  /** May this predator start a hunt now (tide.guildActive at its own position). */
  const huntOk = (a) => TD.guildActive(a.speciesId, depthXY(a.x, a.y));
  /** May this animal bed down: not one on the wing. */
  const mayRest = (a) => MEDIUM_OF[a.speciesId] !== Medium.AIR;

  // ---------- moving to legal ground, following the water ----------
  const legalBand = (med) => (med === Medium.WATER ? (d) => d >= SWIM_DEPTH_M + HOOK.LEGAL_MARGIN_M : (d) => d <= (med === Medium.WADER ? WADE_DEPTH_M : WET_DEPTH_M) - HOOK.LEGAL_MARGIN_M * 0.5);
  function nearestLegal(a, legal) {
    const base = MEDIUM_OF[a.speciesId] === Medium.WATER ? Math.PI / 2 : -Math.PI / 2; // the sea is north: water animals look seaward first, waders landward
    for (const r of [3, 6, 12, 24, 48, 96, 192, 384]) {
      for (let k = 0; k < 16; k++) {
        const ang = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
        const x = a.x + Math.cos(ang) * r, y = a.y + Math.sin(ang) * r;
        if (inFrame(x, y) && legal(depthXY(x, y))) return { x, y };
      }
    }
    return null;
  }
  function carryToLegal(a, m, dt) {
    const med = MEDIUM_OF[a.speciesId];
    if (med !== Medium.WATER && med !== Medium.WADER) return;
    if (a.state === 'perch') return;
    if (!blocked(a, a.x, a.y)) return;
    const g = nearestLegal(a, legalBand(med));
    if (!g) return;
    const d = Math.hypot(g.x - a.x, g.y - a.y), s = Math.min(d, HOOK.RELOC_MS * dt);
    a.x += ((g.x - a.x) / d) * s; a.y += ((g.y - a.y) / d) * s; m.v = 0; m.home = { x: a.x, y: a.y };
    if (d <= HOOK.RELOC_MS * dt) m.home = { x: a.x, y: a.y };
  }
  /** Heading of the neighbour (8 directions, PROBE_M away) with the shallowest (or deepest) water that the animal may stand in; null when none beats here. */
  function probeDir(a, wantShallow) {
    const cur = depthXY(a.x, a.y);
    let best = null, bd = cur;
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2, x = a.x + Math.cos(ang) * HOOK.PROBE_M, y = a.y + Math.sin(ang) * HOOK.PROBE_M;
      if (!inFrame(x, y) || blocked(a, x, y)) continue;
      const d = depthXY(x, y);
      if (wantShallow ? d < bd - 0.02 : d > bd + 0.02) { bd = d; best = ang; }
    }
    return best;
  }
  function follow(a, m, dt, speed, wantShallow) {
    const ang = probeDir(a, wantShallow);
    if (ang === null) return false;
    const nx = a.x + Math.cos(ang) * speed * dt, ny = a.y + Math.sin(ang) * speed * dt;
    if (blocked(a, nx, ny)) return false;
    a.x = nx; a.y = ny; m.hd = ang; m.v = speed; m.home = { x: nx, y: ny };
    return true;
  }
  /** On the flood, a toadfish or mud crab heads for the nearest crab the water has reached or is about to reach (within PREY_PULL_M), staying in water it may swim in. */
  function towardPrey(a, m, dt, speed) {
    let best = null, bd = HOOK.PREY_PULL_M;
    for (const E of wire.crabs) {
      if (E.tide || E.a.taken) continue;
      const d = Math.hypot(E.a.x - a.x, E.a.y - a.y);
      if (d < bd) { bd = d; best = E.a; }
    }
    if (!best || bd < 4) return false;
    const ang = Math.atan2(best.y - a.y, best.x - a.x);
    const nx = a.x + Math.cos(ang) * speed * dt, ny = a.y + Math.sin(ang) * speed * dt;
    if (blocked(a, nx, ny)) return false;
    a.x = nx; a.y = ny; m.hd = ang; m.v = speed; m.home = { x: nx, y: ny };
    return true;
  }
  const rising = (now) => TD.rate(hourAt(now), spring) > 0;
  let wasRising = false, floodAt = -Infinity, floodNow = false; // floodNow: floodStart(now) read once per sub-step in begin(), so the rising edge is never missed
  /** True for the few seconds after the water turns to the flood (the first fish are in within minutes of it: Warren 1990 direction). */
  function floodStart(now) {
    const r = rising(now);
    if (r && !wasRising) floodAt = now;
    wasRising = r;
    return r && now - floodAt < 1;
  }

  // ---------- control: first in the sim's per-animal update ----------
  /** True = handled here. The visual escapers' escape machine (wire.js), then tide following for the water animals and the edge hunters. */
  function control(a, m, dt, now) {
    if (wire.isVisual(a)) return wire.control(a, m, dt, now);
    carryToLegal(a, m, dt);
    if (m.mode !== 'forage') return false;
    const sid = a.speciesId, med = MEDIUM_OF[sid];
    if (ctx.ecoOn() && now >= m.nextHuntAt && a.state !== 'perch') return false; // a hunt that is due starts first (the sim's own hunt start); following resumes when it ends
    if (HOOK.FIRST_IN.includes(sid) && floodNow && m.nextHuntAt > now + HOOK.FIRST_IN_S[1]) m.nextHuntAt = now + HOOK.FIRST_IN_S[0] + rng() * (HOOK.FIRST_IN_S[1] - HOOK.FIRST_IN_S[0]); // first in on the flood
    if (med === Medium.WATER) {
      const d = depthXY(a.x, a.y);
      const sp = HOOK.FOLLOW_MS[sid];
      if (sp && rising(now)) {
        const band = HOOK.FLOOD_BAND[sid];
        if (HOOK.FIRST_IN.includes(sid) && towardPrey(a, m, dt, sp)) { a.state = 'forage'; return true; } // in on the flood toward the crabs the water is reaching
        if (d > band[1] && follow(a, m, dt, sp, true)) { a.state = 'forage'; return true; }
      }
      else if (!rising(now) && d < HOOK.EBB_DEEP_M && follow(a, m, dt, sp || api.speedOf(sid)[1], false)) { a.state = 'forage'; return true; }
    } else if (HOOK.EDGE_FOLLOWERS.includes(sid) && !a.script) {
      const d = depthXY(a.x, a.y), [lo, hi] = HOOK.EDGE_BAND;
      if ((d > hi && follow(a, m, dt, api.speedOf(sid)[1], true)) || (d < lo && follow(a, m, dt, api.speedOf(sid)[1], false))) { a.state = 'forage'; return true; }
    }
    return false;
  }

  // ---------- captures ----------
  const captures = { bird: 0, fish: 0, edge: 0 };
  let capLow = 0, capHigh = 0;
  const capLog = [];
  const floodCaps = { burrowed: 0, burrowless: 0 };
  function onKill(a, t, now) {
    const med = MEDIUM_OF[a.speciesId];
    const dp = depthXY(t.x, t.y), dh = depthXY(a.x, a.y);
    const inEdge = (d) => d >= -TD.CONST.EDGE_DRY_M && d <= TD.CONST.EDGE_WET_M;
    const cls = med === Medium.WATER ? 'fish' : med === Medium.AMPHIBIOUS || (EDGE_HUNTERS.includes(a.speciesId) && (inEdge(dp) || inEdge(dh))) ? 'edge' : 'bird';
    captures[cls]++;
    const low = TD.tidePhase(hourAt(now)) === 'low';
    if (low) capLow++; else capHigh++;
    const E = wire.infoOf(t.id);
    if (E && med === Medium.WATER) floodCaps[E.burrow ? 'burrowed' : 'burrowless']++;
    capLog.push({ t: now, predator: a.speciesId, prey: t.speciesId, cls, phase: low ? 'low' : 'high', preyDepth: dp, predDepth: dh, preyBurrow: E ? !!E.burrow : null });
    if (capLog.length > HOOK.CAPTURE_LOG_MAX) capLog.shift();
    wire.onKill(a, t, now);
  }

  // ---------- scenarios ----------
  const EAST = T.colonies().find((c) => c.id === 'east-bank');
  let queue = []; // scripted passes: { at, sid, n (which animal), script }
  const animalOf = (sid, n = 0) => animals.filter((q) => q.speciesId === sid)[n] || null;
  /** A straight pass trimmed to PASS_HALF_M either side of the colony's closest approach. */
  function trimmed(from, to, alt, speed) {
    const dx = to[0] - from[0], dy = to[1] - from[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
    const s = clamp((EAST.cx - from[0]) * ux + (EAST.cy - from[1]) * uy, 0, L);
    const s0 = Math.max(0, s - HOOK.PASS_HALF_M), s1 = Math.min(L, s + HOOK.PASS_HALF_M);
    return { from: [from[0] + ux * s0, from[1] + uy * s0], to: [from[0] + ux * s1, from[1] + uy * s1], alt, speed };
  }
  /** Hour of the run at which the tide cycle is at fraction p (0 low water, 0.5 high water; tide.js). */
  const hourOfCycle = (p) => ((((p - TIDE.START_PHASE) % 1) + 1) % 1) * TIDE.PERIOD_H;
  function setHour(h) { pin = null; hourOffset = h - ctx.time() * SIM_HOURS_PER_REAL_S; hNow = TD.tideHeight(h, spring); }
  function pinHour(h) { setHour(h); pin = h; }
  function runQueue(now) {
    if (!queue.length) return;
    const Q = queue[0];
    if (now < Q.at) return;
    const a = animalOf(Q.sid, Q.n || 0);
    if (!a) { queue.shift(); return; }
    const m = meta(a);
    if (m.script) return;
    queue.shift();
    api.startScript(a, { ...Q.script, air: true });
    if (queue.length && queue[0].at !== undefined) queue[0].at = Math.max(queue[0].at, now + 0.5);
  }
  function scenario(name, now) {
    queue = [];
    const S = T.SCRIPT;
    if (name === 'tern-run') {
      pinHour(hourOfCycle(0)); // held at low water: the passes need an exposed flat for as long as they last
      for (let i = 0; i < 6; i++) queue.push({ at: now + i * 45, sid: ID.TERN, n: 0, script: S.ternPass });
      runQueue(now);
      return true;
    }
    if (name === 'pelican-passes') {
      pinHour(hourOfCycle(0));
      const sec = (k) => S.pelicanSectors.find((p) => p.sector === k);
      let t = now;
      const add = (sid, p, speed, alt) => { queue.push({ at: t, sid, n: 0, script: trimmed(p.from, p.to, alt, speed) }); t += (2 * HOOK.PASS_HALF_M) / speed + HOOK.PASS_GAP_S; };
      for (let i = 0; i < HOOK.HABIT_PASSES; i++) add(ID.PELICAN, sec('W'), 12, sec('W').alt); // Hemmi & Merkle 2009: 26 dummy passes ~2 min apart, compressed to ~25 s (habituation recovery is an hour, so none between)
      t += HOOK.REST_S;
      add(ID.PELICAN, sec('S'), 12, sec('S').alt); // a new sector
      t += HOOK.REST_S;
      add(ID.TERN, sec('W'), S.ternPass.speed, S.ternPass.alt); // a tern from the same sector
      add(ID.TERN, sec('S'), S.ternPass.speed, S.ternPass.alt); // and from a new one
      runQueue(now);
      return true;
    }
    if (name === 'flood-tide') {
      setHour(hourOfCycle(0));
      return true;
    }
    if (name === 'edge-hunters') {
      setHour(hourOfCycle(0.7));
      const E = S.edgeHunters;
      const place = (spec, x, y) => {
        const a = animalOf(spec.speciesId);
        if (!a) return;
        const m = meta(a);
        a.x = x; a.y = y; a.state = 'forage'; delete a.alt; m.home = { x, y }; m.mode = 'forage'; m.v = 0; m.nextHuntAt = 0; m.hunt = null;
      };
      place(E.egret, E.egret.x, E.egret.y);
      place(E.heron, E.heron.x, E.heron.y);
      const cx = E.crocodile.x, cy = E.crocodile.y;
      let px = cx; // the crocodile lies where the water is a few cm deep: walk out from the channel centre to the edge band
      for (let k = 0; k < 120; k++) { px = cx + k * 0.5; if (depthXY(px, cy) <= 0.2) break; }
      place(E.crocodile, px, cy);
      return true;
    }
    return false;
  }

  // ---------- accessors ----------
  let exposedElevs = null;
  function exposed(tH) {
    if (!exposedElevs) { exposedElevs = []; for (let y = FRAME_MIN + 20; y < FRAME_MAX; y += 40) for (let x = FRAME_MIN + 20; x < FRAME_MAX; x += 40) exposedElevs.push(T.elevAt(x, y)); }
    return TD.exposedFraction(exposedElevs, tH, spring);
  }
  function snapshot() {
    bindClock();
    const now = ctx.time(), tH = hourAt(now), W = wire.stats;
    return {
      hour: tH, tideM: TD.tideHeight(tH, spring), phase: TD.tidePhase(tH), spring, exposed: exposed(tH),
      toggles: { ...toggles },
      crabs: wire.snapshotCrabs(now),
      passes: wire.passList(now),
      fear: { nx: wire.grid.nx, ny: wire.grid.ny, cell: wire.grid.cell, x0: wire.grid.x0, y0: wire.grid.y0, data: wire.grid.data },
      stats: {
        passes: W.passes, passesHarmless: W.passesHarmless, responses: W.responses, responsesHarmless: W.responsesHarmless, stageCounts: { ...W.stageCounts }, copied: W.copied,
        captures: { ...captures }, capturesLow: capLow, capturesHigh: capHigh,
        // extensions (not in plan §8b): used by the tests and the panel
        bySpecies: JSON.parse(JSON.stringify(W.bySpecies)), meanLatencyS: W.latencyN ? W.latencySum / W.latencyN : null, tideDowns: W.tideDowns, fringeMoves: W.fringeMoves, emerges: W.emerges, digIns: W.digIns,
        floodCaptures: { ...floodCaps }, burrowed: wire.crabs.filter((E) => E.burrow && !E.a.taken).length, burrowless: wire.crabs.filter((E) => !E.burrow && !E.a.taken).length,
      },
    };
  }
  function reset() {
    rngS = mulberry32(seed + 21); rngW = mulberry32(seed + 22); wasRising = false; floodAt = -Infinity; floodNow = false;
    hourOffset = 0; pin = null; queue = [];
    bindClock(); hNow = TD.tideHeight(0, spring);
    captures.bird = captures.fish = captures.edge = 0; capLow = capHigh = 0; capLog.length = 0; floodCaps.burrowed = floodCaps.burrowless = 0;
    wire.reset();
  }

  return {
    control, begin, step: (now, dt) => { runQueue(now); wire.tick(now, dt); }, reset, scenario, onKill, snapshot,
    blocked, softTest, flying, airborne, fixAlt, canReach, huntOk, mayRest, isVisual: wire.isVisual,
    setSpring(s) { spring = clamp(Number.isFinite(s) ? s : spring, 0, 1); hNow = TD.tideHeight(hourAt(ctx.time()), spring); },
    setTideHour(h) { if (Number.isFinite(h)) setHour(h); },
    setDistanceAware(on) { toggles.distanceAware = !!on; }, setHabituation(on) { toggles.habituation = !!on; }, setCopying(on) { toggles.copying = !!on; },
    toggles: () => ({ ...toggles }), hour: () => hourAt(ctx.time()), spring: () => spring,
    depthXY, hourOfCycle, floodNow: () => floodNow, captureLog: () => capLog, wire, arrivals: () => wire.arrivals(),
  };
}

export { Stage };
