// Mangrove delta biome: the visual-escape machine of the crabs and mudskippers (docs/MANGROVE-PLAN.md §5.2-5.5, §8b). hooks.js creates it; sim.js never imports it.
// For each visual escaper (ids.js VISUAL_ESCAPERS: fiddlers, soldier crab, mudskipper) it owns:
//  - the detection check (every CHECK_S): for each overhead flier or wader in view the retinal image (vision.js; distance-blind unless the toggle says
//    otherwise), the habituation factor of its (species x approach sector) key, the neighbour cue (contagion.js) and the response roll. Each pass of a
//    predator is ONE roll per crab: a uniform draw u is fixed when the crab first sees the pass and the crab responds the first time its response
//    probability exceeds u, so a stronger stimulus is answered farther out and a habituated crab less often. The response starts after a latency
//    (contagion.responseDelayS: shorter with a neighbour cue);
//  - the stage machine (freeze, home, mouth, down; vision.escapeStage; the crab runs to its burrow at its flee speed, mostly stops at the mouth, goes
//    down for downTimeS), the tide (ground flooded past WET_DEPTH_M: a burrow owner goes to its burrow and down, a soldier crab digs in where it stands
//    after a delay in which it is still exposed; they surface after the ground is exposed again) and the fear grid (seconds lost to escapes per cell);
//  - habituation bookkeeping (a harmless flier habituates its key once per pass, with the toggle on; a real capture sensitizes the keys of crabs that saw it)
//    and the per-pass records and counts for sim.mangrove().
// Every constant is illustrative unless noted; the vision, habituation and contagion constants live in their own modules.
import { ID, Stage, VISUAL_ESCAPERS, BURROW_OWNERS, HARMLESS_TO_CRABS, MEDIUM_OF, Medium, WET_DEPTH_M } from './ids.js';
import * as V from './vision.js';
import * as H from './habituation.js';
import * as C from './contagion.js';
import { burrows } from './terrain.js';
import { FRAME_MIN, FRAME_MAX } from '../contracts.js';

export const WIRE = Object.freeze({
  CHECK_S: 0.1, // illustrative: detection checks this often
  VIS_RANGE_M: 150, // illustrative: a flier farther than this horizontally is not looked at (the rule itself is distance-blind; this is the practical horizon)
  PASS_R_M: 100, // illustrative: a flier within this of an exposed crab, and in its view, is on a pass over the colony
  PASS_GAP_S: 5, // illustrative: a pass ends when no crab has seen the flier for this long
  PASS_KEEP_S: 20, // plan §8b: ended passes stay in the list this long for the map
  REC_GAP_S: 3, // illustrative: a flier out of sight this long is a new stimulus (a new pass) when it comes back
  MOVE_MIN_MS: 0.3, // illustrative: an object that does not move is not a stimulus (crabs respond to moving dummies); a perched bird does not run the colony
  FREEZE_S: 1.5, // illustrative: a freeze ends this long after the last perceptible stimulus
  MOUTH_QUIET_S: 3, // illustrative: a crab at its burrow mouth resumes feeding this long after the last perceptible stimulus
  COPY_THREAT: 0.8, // illustrative: effective threat of a full neighbour cue (a copying crab runs home at a cue of about 0.4)
  CUE_DIST_SCALE: 60, // illustrative: the model's crabs are tens of metres apart (terrain.js: 40 fiddlers in a 160 m colony) where real ones are about 0.3 m, so neighbour distances are divided by this for the cue (a neighbour 12 m away counts as 0.2 m)
  ESC_F: 0.45, // illustrative: fear-engine value held while a crab is frightened (below the 0.6 flee threshold: the escape machine, not the generic flight, runs it; above ALERT_F: feeding is cut)
  DIG_S: [40, 100], // illustrative: a soldier crab with no burrow needs this long to dig in once the water reaches it (a window in which fish can take it)
  EMERGE_S: [4, 24], // illustrative: a crab surfaces this long after its ground is exposed again
  FEAR_CELL_M: 20, // illustrative: fear grid cell
  FEAR_TAU_S: 300, // illustrative: the fear grid decays with this time constant
  JUMP_M: 60, // illustrative: a flier that moves farther than this between two checks has been set down elsewhere (a scripted pass restarting): its old pass and stimuli end
  LOG_MAX: 4000, // bound on the arrival log
});

/** What a crab sees of each flier or wader: apparent size (m) and the height of its body centre above its own `alt` (walkers have alt 0). Illustrative. */
export const PRED_VIS = Object.freeze({
  [ID.PELICAN]: { sizeM: 2.4, bodyH: 0 }, [ID.SEA_EAGLE]: { sizeM: 2.0, bodyH: 0 }, [ID.KITE]: { sizeM: 1.2, bodyH: 0 },
  [ID.TERN]: { sizeM: V.CONST.TERN_SIZE_M, bodyH: 0 }, [ID.KINGFISHER]: { sizeM: 0.3, bodyH: 0 },
  [ID.WHIMBREL]: { sizeM: 0.4, bodyH: 0.25 }, [ID.EGRET]: { sizeM: 0.9, bodyH: 0.5 }, [ID.HERON]: { sizeM: 0.35, bodyH: 0.2 },
});
const EYE_M = Object.freeze({ [ID.MUDSKIPPER]: 0.03, [ID.SOLDIER_CRAB]: 0.012 });
const KIND = Object.freeze({ [ID.FIDDLER]: 'fiddler', [ID.SAND_FIDDLER]: 'sand', [ID.MUDSKIPPER]: 'skipper' });
const STATE = Object.freeze({ [Stage.NONE]: 'forage', [Stage.FREEZE]: 'alert', [Stage.HOME]: 'flee', [Stage.MOUTH]: 'alert', [Stage.DOWN]: 'hidden' });
const FLEEING = new Set([Stage.HOME, Stage.MOUTH, Stage.DOWN]);
const CUT_M = C.CONST.CUT_RANGE_FACTOR * C.rangeM() * WIRE.CUE_DIST_SCALE; // neighbours farther than this (in model metres) give no cue
const lerp = (r, u) => r[0] + (r[1] - r[0]) * u;

/**
 * ctx: { animals, rng, meta(a), toggles() -> { distanceAware, habituation, copying }, depthXY(x, y) -> water depth now, time(),
 *        api: { hold(a, m, dt), speedOf(sid), raiseFear(id, v), ecoOn(), hungerUpS } }
 */
export function createWire(ctx) {
  const { animals, rng, meta, api } = ctx;
  const crabs = [];
  const byId = new Map();
  const grid = { nx: Math.round((FRAME_MAX - FRAME_MIN) / WIRE.FEAR_CELL_M), ny: Math.round((FRAME_MAX - FRAME_MIN) / WIRE.FEAR_CELL_M), cell: WIRE.FEAR_CELL_M, x0: FRAME_MIN, y0: FRAME_MIN, data: null };
  grid.data = new Float32Array(grid.nx * grid.ny);
  const stats = {};
  const prevPos = new Map(); // predator id -> { x, y, alt, t }
  const activePass = new Map(); // predator id -> pass
  let recent = []; // ended passes
  let passSeq = 0, lastCheck = -Infinity;
  let arrivals = []; // [threat, 1 if down] per home run that reached the burrow

  function zeroStats() {
    for (const k of Object.keys(stats)) delete stats[k];
    Object.assign(stats, {
      passes: 0, passesHarmless: 0, responses: 0, responsesHarmless: 0, stageCounts: { freeze: 0, home: 0, mouth: 0, down: 0 }, copied: 0,
      latencySum: 0, latencyN: 0, bySpecies: {}, tideDowns: 0, emerges: 0, digIns: 0, fringeMoves: 0,
    });
    arrivals = [];
  }
  zeroStats();
  const sp = (sid) => stats.bySpecies[sid] || (stats.bySpecies[sid] = { passes: 0, responders: 0, responses: 0 });

  function freshE(E, a) {
    E.stage = Stage.NONE; E.stageSince = 0; E.fright = false; E.fleeStage = Stage.NONE; E.fleeSince = -Infinity; E.downUntil = 0;
    E.tide = false; E.fringed = false; E.digUntil = undefined; E.emergeAt = undefined; E.pending = null; E.enc = new Map(); E.thrNow = 0; E.lastStim = -Infinity; E.needReset = false;
    return E;
  }
  let bs = null, seenN = 0;
  /** Register one visual escaper (nearest suitable burrow within 2.5 m for the burrow owners, else none). */
  function adopt(a) {
    if (byId.has(a.id) || !VISUAL_ESCAPERS.includes(a.speciesId)) return null;
    let burrow = null;
    if (BURROW_OWNERS.includes(a.speciesId)) {
      if (!bs) bs = burrows();
      let bd = 2.5;
      for (const b of bs) { if (b.kind !== KIND[a.speciesId]) continue; const d = Math.hypot(b.x - a.x, b.y - a.y); if (d < bd) { bd = d; burrow = { x: b.x, y: b.y }; } }
    }
    const E = freshE({ a, id: a.id, burrow, eyeH: EYE_M[a.speciesId] ?? V.CONST.EYE_HEIGHT_M, habit: H.createHabit() }, a);
    crabs.push(E); byId.set(a.id, E);
    return E;
  }
  /** Adopt every visual escaper not yet registered (newborns with dynamics on are pushed into the animals array after init). */
  function adoptNew() {
    for (let i = seenN; i < animals.length; i++) adopt(animals[i]);
    seenN = animals.length;
  }
  function init() {
    crabs.length = 0; byId.clear();
    seenN = 0; adoptNew();
  }
  function reset() {
    for (let i = crabs.length - 1; i >= 0; i--) if (crabs[i].a.born) { byId.delete(crabs[i].id); crabs.splice(i, 1); } // newborns are dropped by the sim's reset
    seenN = Math.min(seenN, animals.length);
    zeroStats();
    grid.data.fill(0); prevPos.clear(); activePass.clear(); recent = []; passSeq = 0; lastCheck = -Infinity;
    for (const E of crabs) { freshE(E, E.a); E.habit = H.createHabit(); }
  }
  init();

  const dHome = (E) => (E.burrow ? Math.hypot(E.burrow.x - E.a.x, E.burrow.y - E.a.y) : 0);
  function setStage(E, st, now, thr, fright) {
    const a = E.a, m = meta(a);
    E.stage = st; E.stageSince = now; E.fright = fright;
    if (FLEEING.has(st) && fright) { E.fleeStage = st; E.fleeSince = now; }
    a.state = STATE[st];
    m.mode = st === Stage.DOWN ? 'hidden' : 'forage';
    if (st === Stage.DOWN) {
      if (E.burrow) { a.x = E.burrow.x; a.y = E.burrow.y; }
      E.downUntil = now + V.downTimeS(thr, rng); m.v = 0; m.feeding = false;
    }
    if (fright && stats.stageCounts[st] !== undefined) stats.stageCounts[st]++;
  }
  function clearStage(E, now) {
    const a = E.a, m = meta(a);
    E.stage = Stage.NONE; E.fright = false; E.fleeStage = Stage.NONE; E.pending = null;
    a.state = 'forage'; m.mode = 'forage'; m.v = 0; m.feeding = false;
    m.home = E.burrow ? { x: E.burrow.x, y: E.burrow.y } : { x: a.x, y: a.y };
  }
  /** The nearest spot (within 14 m, 16 directions) where the water is no deeper than WET_DEPTH_M: the water line a skipper can follow, or null. */
  function dryEdge(a) {
    for (let r = 1; r <= 14; r += 1) for (let k = 0; k < 16; k++) {
      const ang = (k / 16) * Math.PI * 2, x = a.x + Math.cos(ang) * r, y = a.y + Math.sin(ang) * r;
      if (ctx.depthXY(x, y) <= WET_DEPTH_M) return { x, y };
    }
    return null;
  }
  function goTide(E, now) { // underground (or dug in) because the water has come
    const a = E.a, m = meta(a);
    E.tide = true; E.stage = Stage.DOWN; E.fright = false; E.pending = null; E.digUntil = undefined; E.emergeAt = undefined; E.stageSince = now;
    if (E.burrow) { a.x = E.burrow.x; a.y = E.burrow.y; }
    a.state = 'hidden'; m.mode = 'hidden'; m.v = 0; m.feeding = false;
    stats.tideDowns++;
  }

  /** Per-animal step, first in the sim's update. True = handled here; false = the sim's ordinary foraging, resting and so on. */
  function control(a, m, dt, now) {
    const E = byId.get(a.id) || adopt(a);
    if (!E) return false;
    if (E.needReset) freshE(E, a);
    const wet = ctx.depthXY(a.x, a.y) > WET_DEPTH_M + 1e-6;
    let busy = true;
    if (E.tide) {
      const gx = E.burrow ? E.burrow.x : a.x, gy = E.burrow ? E.burrow.y : a.y;
      if (ctx.depthXY(gx, gy) <= WET_DEPTH_M) {
        if (E.emergeAt === undefined) E.emergeAt = now + lerp(WIRE.EMERGE_S, rng());
        if (now >= E.emergeAt) { E.tide = false; E.emergeAt = undefined; E.digUntil = undefined; clearStage(E, now); stats.emerges++; busy = false; }
      } else E.emergeAt = undefined;
      if (busy) { a.state = 'hidden'; m.mode = 'hidden'; m.v = 0; underHunger(m, dt); return true; }
    }
    if (wet && !E.tide) {
      if (a.speciesId === ID.MUDSKIPPER && (+String(a.id).match(/\d+$/)?.[0] || 0) % 2 === 0) { // plan §6: some mudskippers retreat landward with the water line (onto the fringe edge) instead of going down; the rest go down below
        const to = dryEdge(a);
        if (to) {
          if (!E.fringed) { E.fringed = true; stats.fringeMoves++; }
          const dx = to.x - a.x, dy = to.y - a.y, d = Math.hypot(dx, dy), v = api.speedOf(a.speciesId)[1], step = Math.min(d, v * dt); // skips to the water line at its run speed (0.3 m/s; the line itself moves centimetres a minute)
          m.hd = Math.atan2(dy, dx); a.x += (dx / d) * step; a.y += (dy / d) * step; m.v = step / dt; a.state = 'transit'; m.mode = 'forage';
          underHunger(m, dt);
          return true;
        }
      }
      if (E.burrow) {
        const d = dHome(E), vF = api.speedOf(a.speciesId)[2], step = vF * dt;
        if (d > step && d > V.CONST.ARRIVE_M) { // runs to its burrow at its flee speed before going down (no teleport)
          const ang = Math.atan2(E.burrow.y - a.y, E.burrow.x - a.x);
          a.x += Math.cos(ang) * step; a.y += Math.sin(ang) * step; m.hd = ang; m.v = vF; a.state = 'flee'; m.mode = 'forage'; E.pending = null;
          underHunger(m, dt);
          return true;
        }
        goTide(E, now); underHunger(m, dt); return true;
      }
      if (E.digUntil === undefined) { E.digUntil = now + lerp(WIRE.DIG_S, rng()); E.pending = null; stats.digIns++; }
      if (now >= E.digUntil) { goTide(E, now); underHunger(m, dt); return true; }
      E.stage = Stage.FREEZE; E.fright = false; a.state = 'alert'; m.mode = 'forage'; api.hold(a, m, dt); underHunger(m, dt);
      return true;
    }
    if (!wet) { E.digUntil = undefined; E.fringed = false; }
    const st = E.stage;
    if (st === Stage.NONE) return false;
    underHunger(m, dt);
    if (E.fright && st !== Stage.DOWN) api.raiseFear(a.id, WIRE.ESC_F);
    if (st === Stage.FREEZE) {
      a.state = 'alert'; m.mode = 'forage'; api.hold(a, m, dt);
      if (E.thrNow >= V.CONST.RESPOND_MIN) {
        const nx = V.escapeStage(E.thrNow, dHome(E), Stage.FREEZE, rng);
        if (nx !== Stage.FREEZE) setStage(E, nx, now, E.thrNow, true);
      } else if (now - E.lastStim > WIRE.FREEZE_S) clearStage(E, now);
      return true;
    }
    if (st === Stage.HOME) {
      const d = dHome(E), vF = api.speedOf(a.speciesId)[2], step = vF * dt;
      a.state = 'flee'; m.mode = 'forage';
      if (d > step && d > V.CONST.ARRIVE_M) {
        const ang = Math.atan2(E.burrow.y - a.y, E.burrow.x - a.x);
        a.x += Math.cos(ang) * step; a.y += Math.sin(ang) * step; m.hd = ang; m.v = vF;
        return true;
      }
      if (E.burrow) { a.x = E.burrow.x; a.y = E.burrow.y; }
      m.v = 0;
      const nx = V.escapeStage(E.thrNow, 0, Stage.HOME, rng);
      if (arrivals.length < WIRE.LOG_MAX) arrivals.push([E.thrNow, nx === Stage.DOWN ? 1 : 0]);
      setStage(E, nx, now, E.thrNow, true);
      return true;
    }
    if (st === Stage.MOUTH) {
      a.state = 'alert'; m.mode = 'forage'; api.hold(a, m, dt);
      if (V.escapeStage(E.thrNow, 0, Stage.MOUTH, rng) === Stage.DOWN) setStage(E, Stage.DOWN, now, E.thrNow, true);
      else if (now - E.lastStim > WIRE.MOUTH_QUIET_S) clearStage(E, now);
      return true;
    }
    // DOWN after a fright
    a.state = 'hidden'; m.mode = 'hidden'; m.v = 0;
    if (now >= E.downUntil) clearStage(E, now);
    return true;
  }
  function underHunger(m, dt) { if (api.ecoOn()) m.hunger = Math.min(1, m.hunger + dt / api.hungerUpS); }

  // ---------- detection ----------
  function predators(now) {
    const out = []; out.jumped = new Set();
    for (const p of animals) {
      if (p.taken) continue;
      const med = MEDIUM_OF[p.speciesId];
      if (med !== Medium.AIR && med !== Medium.WADER) continue;
      const V0 = PRED_VIS[p.speciesId];
      if (!V0) continue;
      const alt = (p.alt || 0) + V0.bodyH;
      const pv = prevPos.get(p.id);
      let vx = 0, vy = 0, vz = 0;
      const jumped = pv && Math.hypot(p.x - pv.x, p.y - pv.y) > WIRE.JUMP_M; // a scripted pass restarting elsewhere: not motion, and a new pass
      if (jumped) { out.jumped.add(p.id); }
      else if (pv && now - pv.t > 1e-6 && now - pv.t < 1) { const k = 1 / (now - pv.t); vx = (p.x - pv.x) * k; vy = (p.y - pv.y) * k; vz = (alt - pv.alt) * k; }
      prevPos.set(p.id, { x: p.x, y: p.y, alt, t: now });
      if (Math.hypot(vx, vy, vz) < WIRE.MOVE_MIN_MS) continue;
      out.push({ p, V0, alt, vx, vy, vz, harmless: HARMLESS_TO_CRABS.includes(p.speciesId), obj: { x: p.x, y: p.y, alt, vx, vy, vz, sizeM: V0.sizeM, speciesId: p.speciesId } });
    }
    return out;
  }
  function endRec(E, rec) {
    if (rec.key && rec.harmless && ctx.toggles().habituation) H.habituate(E.habit, rec.key, rec.last);
  }

  function tick(now, dt) {
    if (animals.length !== seenN) adoptNew();
    for (const E of crabs) { // time lost to escapes
      if (E.fright && !E.a.taken) {
        const i = Math.floor((E.a.x - grid.x0) / grid.cell), j = Math.floor((E.a.y - grid.y0) / grid.cell);
        if (i >= 0 && j >= 0 && i < grid.nx && j < grid.ny) grid.data[j * grid.nx + i] += dt;
      }
    }
    if (now - lastCheck < WIRE.CHECK_S - 1e-9) return;
    const dtc = Number.isFinite(lastCheck) ? now - lastCheck : WIRE.CHECK_S;
    lastCheck = now;
    const kd = Math.exp(-dtc / WIRE.FEAR_TAU_S);
    const gd = grid.data;
    for (let i = 0; i < gd.length; i++) gd[i] *= kd;
    const tg = ctx.toggles();
    const preds = predators(now);
    for (const pid of preds.jumped) { const P = activePass.get(pid); if (P) { activePass.delete(pid); P.end = P.last; recent.push(P); } }
    const fleeing = crabs.filter((E) => !E.a.taken && !E.tide && E.fleeStage !== Stage.NONE && E.fleeStage !== undefined && FLEEING.has(E.fleeStage) && now - E.fleeSince <= C.CONST.WINDOW_S);
    const seen = new Set();
    for (const E of crabs) {
      const a = E.a;
      if (a.taken) continue;
      const up = !E.tide && E.stage !== Stage.DOWN; // above ground
      let cue = 0;
      if (up && tg.copying && fleeing.length) {
        const nb = [];
        for (const F of fleeing) {
          if (F === E) continue;
          const dx = F.a.x - a.x, dy = F.a.y - a.y;
          if (Math.abs(dx) > CUT_M || Math.abs(dy) > CUT_M) continue;
          nb.push({ x: dx / WIRE.CUE_DIST_SCALE, y: dy / WIRE.CUE_DIST_SCALE, stage: F.fleeStage, since: now - F.fleeSince });
        }
        if (nb.length) cue = C.neighbourCue({ x: 0, y: 0 }, nb);
      }
      let best = 0;
      if (up) {
        for (const q of preds) {
          const hd = Math.hypot(q.p.x - a.x, q.p.y - a.y);
          if (hd > WIRE.VIS_RANGE_M) continue;
          const thr = V.threat(V.retinal({ x: a.x, y: a.y, eyeH: E.eyeH }, q.obj), { distanceAware: tg.distanceAware });
          if (!(thr > 0)) continue;
          let rec = E.enc.get(q.p.id);
          if (rec && (now - rec.last > WIRE.REC_GAP_S || preds.jumped.has(q.p.id))) { endRec(E, rec); E.enc.delete(q.p.id); rec = null; }
          if (!rec) rec = { key: H.key(q.p.speciesId, H.sectorOf(a.x, a.y, q.p.x, q.p.y)), u: rng(), resp: false, last: now, harmless: q.harmless, sid: q.p.speciesId, pid: q.p.id };
          E.enc.set(q.p.id, rec);
          rec.last = now;
          if (hd <= WIRE.PASS_R_M) { seen.add(q.p.id); notePass(q, a, now); }
          if (thr >= V.CONST.FREEZE_MIN) { best = Math.max(best, thr); E.lastStim = now; }
          if (!rec.resp && !E.pending && (E.stage === Stage.NONE || E.stage === Stage.FREEZE)) {
            const hf = tg.habituation ? H.factor(E.habit, rec.key, now) : 1;
            const pTh = V.respondP(thr, hf);
            if (rec.u < C.combine(pTh, cue, tg.copying)) {
              rec.resp = true;
              const dly = C.responseDelayS(cue, tg.copying);
              E.pending = { at: now + dly, thr: Math.max(thr, WIRE.COPY_THREAT * cue), sid: q.p.speciesId, pid: q.p.id, harmless: q.harmless, copied: rec.u >= pTh, delay: dly };
            }
          }
        }
        if (cue > 0.02) { // neighbours' flight with no predator needed
          let rec = E.enc.get('copy');
          if (rec && now - rec.last > C.CONST.WINDOW_S + 0.5) { E.enc.delete('copy'); rec = null; }
          if (!rec) rec = { key: null, u: rng(), resp: false, last: now };
          E.enc.set('copy', rec);
          rec.last = now;
          best = Math.max(best, WIRE.COPY_THREAT * cue);
          if (best >= V.CONST.FREEZE_MIN) E.lastStim = now;
          if (!rec.resp && !E.pending && (E.stage === Stage.NONE || E.stage === Stage.FREEZE) && rec.u < C.combine(0, cue, true)) {
            rec.resp = true;
            const dly = C.responseDelayS(cue, true);
            E.pending = { at: now + dly, thr: WIRE.COPY_THREAT * cue, sid: null, pid: null, harmless: false, copied: true, delay: dly };
          }
        }
      }
      E.thrNow = best;
      for (const [k, rec] of E.enc) if (k !== 'copy' && now - rec.last > WIRE.REC_GAP_S) { endRec(E, rec); E.enc.delete(k); } else if (k === 'copy' && now - rec.last > 2) E.enc.delete(k);
      if (E.pending && up && now >= E.pending.at) startResponse(E, now);
      else if (E.pending && !up) E.pending = null;
    }
    for (const [pid, P] of activePass) {
      if (!seen.has(pid) && now - P.last > WIRE.PASS_GAP_S) { activePass.delete(pid); P.end = P.last; recent.push(P); }
    }
    if (recent.length) recent = recent.filter((P) => now - P.end <= WIRE.PASS_KEEP_S);
  }
  function notePass(q, a, now) {
    let P = activePass.get(q.p.id);
    if (!P) {
      P = { id: `pass-${++passSeq}`, speciesId: q.p.speciesId, t: now, sector: H.sectorOf(a.x, a.y, q.p.x, q.p.y), harmless: q.harmless, resp: new Set(), last: now, end: now, x: q.p.x, y: q.p.y, dmin: Infinity };
      activePass.set(q.p.id, P);
      stats.passes++; sp(q.p.speciesId).passes++;
      if (q.harmless) stats.passesHarmless++;
    }
    P.last = now;
    const dc = Math.hypot(q.p.x - a.x, q.p.y - a.y);
    if (dc < P.dmin) { P.dmin = dc; P.x = q.p.x; P.y = q.p.y; } // the predator's position at its closest approach to a crab
  }
  function startResponse(E, now) {
    const P = E.pending; E.pending = null;
    const nx = V.escapeStage(P.thr, dHome(E), E.stage, rng);
    if (nx === Stage.NONE || nx === E.stage) return;
    setStage(E, nx, now, P.thr, true);
    stats.responses++; stats.latencySum += P.delay; stats.latencyN++;
    if (P.harmless) stats.responsesHarmless++;
    if (P.copied) stats.copied++;
    if (P.sid) {
      sp(P.sid).responses++;
      const A = activePass.get(P.pid);
      if (A && !A.resp.has(E.id)) { A.resp.add(E.id); sp(P.sid).responders++; }
    }
  }

  /** A real capture: crabs within 25 m that saw the predator are sensitized to its key (and the victim's state resets when it respawns). */
  function onKill(pred, prey, now) {
    const V0 = byId.get(prey.id);
    if (V0) V0.needReset = true;
    for (const E of crabs) {
      if (E.a.taken || Math.hypot(E.a.x - prey.x, E.a.y - prey.y) > 25) continue;
      H.sensitize(E.habit, H.key(pred.speciesId, H.sectorOf(E.a.x, E.a.y, pred.x, pred.y)), now);
    }
  }

  function habitOf(E, now) {
    const ks = Object.keys(E.habit.keys);
    if (!ks.length) return 0;
    let s = 0;
    for (const k of ks) s += H.factor(E.habit, k, now);
    return 1 - s / ks.length;
  }
  function snapshotCrabs(now) {
    return crabs.map((E) => ({ id: E.id, speciesId: E.a.speciesId, x: E.a.x, y: E.a.y, stage: E.a.taken ? Stage.NONE : E.stage, burrow: E.burrow ? { x: E.burrow.x, y: E.burrow.y } : null, habit: habitOf(E, now) }));
  }
  function passList(now) {
    const out = [];
    for (const P of [...recent, ...activePass.values()]) out.push({ id: P.id, speciesId: P.speciesId, t: P.t, sector: P.sector, harmless: P.harmless, responders: P.resp.size, x: P.x, y: P.y });
    return out;
  }
  const isVisual = (a) => byId.has(a.id) || (VISUAL_ESCAPERS.includes(a.speciesId) && adopt(a) !== null);
  const infoOf = (id) => byId.get(id) || null;

  return { control, tick, reset, onKill, snapshotCrabs, passList, isVisual, infoOf, grid, stats, crabs, arrivals: () => arrivals };
}
