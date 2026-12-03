// Upper Mississippi biome: the feature wiring (docs/RIVER-PLAN.md §5b). hooks.js owns the cue plume and the medium logic; this file wires the pure
// feature modules (boats, learning, drift, school, vision, diel, piracy, basking) into the sim through small, separate hooks, each documented where it
// is used. hooks.js builds one of these per sim (createFeatures(env)) and forwards its hooks. No Math.random: every draw comes from a seeded stream,
// and the order of draws is the order of the animals, so a run replays exactly. Every constant here is illustrative unless noted.
import { mulberry32 } from '../contracts.js';
import { ID, MEDIUM_OF, Medium, FLY_ALT, LAYOUT, mainCenterX, mainHalf, SWIM_FRAC, FISH_PREDATORS, CUE_RECEIVERS, CUE_SENDERS, Habitat } from './ids.js';
import { createBoats, FID } from './boats.js';
import { createLearning } from './learning.js';
import { createDrift } from './drift.js';
import { createSchools } from './school.js';
import { detectProb } from './vision.js';
import { DIEL, hourAt, light, activity, phase } from './diel.js';
import { createPiracy } from './piracy.js';
import { createBasking } from './basking.js';
import { snags as terrainSnags, perchTrees } from './terrain.js';
import { CUE_RELEASE_CM2, MAX_FORAGE_REDUCTION } from './tables.js';
import { THRESHOLD_CM2_PER_M3 } from './plume.js';

export const WIRE = Object.freeze({
  START_H: 7, // illustrative: a run starts shortly after sunrise (the eagle's foraging peak, Mersmann 1989); the diel.js default is mid-morning
  NTU_DEFAULT: 25, NTU_MIN: 2, NTU_MAX: 100, // illustrative: a turbid Upper Mississippi pool; the slider range
  FLUSH_REFRACTORY_S: 120, // illustrative: a flushed animal is not flushed again for this long
  FLY_CLIMB_MS: 4, // illustrative: climb and descent rate of a flushed bird
  FLY_SPEED_FRAC: 0.8, // illustrative: cruising speed as a fraction of the species' flee speed
  LAND_M: [100, 260], // illustrative: how far a fleeing bird flies before it lands
  LAND_FEAR: 0.15, // illustrative: a bird that has landed far from the threat has calmed (fear reset to this)
  BEAVER_DIVE_S: 40, // illustrative: a beaver stays under this long after a tow flush or a slap
  SLAP_THREAT: ID.EAGLE, // the alarm a flushed beaver slaps is named for a tow; the eagle row of D stands in for it (a tow is no species)
  SOCIAL_FEAR: 0.5, // illustrative: fear given to a school member alarmed by its neighbours (social facilitation, Mathis 1996 via Wisenden 2008)
  ALARMED_F: 0.2, // fear at or above this counts a fish as alarmed (sim.js SIM.ALERT_F)
  SOCIAL_REFRACTORY_S: 180, // illustrative: a fish alarmed by its neighbours cannot be re-alarmed socially for this long, so an alarm runs through a school once and dies out (without it neighbours kept re-alarming each other and shiners spent two thirds of a run alert; 1.15.0 lead review)
  PAIR_RADIUS_M: 20, PAIR_WINDOW_S: 10, // brief: a predator attack within ~20 m in the last ~10 s teaches the cue
  DRIFT_CELL_M: 20, // illustrative: drift grid cell (the module default is 10 m; coarser keeps the flow cache cheap)
  DRIFT_EAT_PER_S: 0.004, // illustrative: items a foraging fish takes per second from its cell, at full activity and no fear
  DRIFT_SOURCE: 0.002, // illustrative: items per second entering productive cells (sand borders, side channel, weedbeds)
  CARRY_RANGE_M: [150, 420], // illustrative: how far from its kill an osprey carries a fish to a perch
  CARRY_SPEED_FRAC: 0.8,
  PIRATE_SPEED_FRAC: 1,
  // 1.15.1: the x4 eagle fishing multiplier is gone; live-fish captures use the raptor guild's cited 0.1 (Cresswell 1996, RESEARCH §11) like every raptor.
  // Eagles get most of their fish by scavenging and stealing (Mersmann 1989 [abs]: at least 25% of eagle fish prey was scavenged; RESEARCH §18.4):
  SCAV_R_M: 450, // illustrative: an eagle scanning from its perch notices a carcass within this (a bald eagle sees a fish at the surface from far; no distance cited)
  SCAV_NOTICE_PER_S: 0.08, // illustrative: chance per second that a free eagle in range commits to a carcass it can see
  SCAV_CARCASS_S: 120, // illustrative: a left or part-eaten fish floats and stays takeable this long after the kill
  SCAV_SPEED_FRAC: 1, // cruise (travel) speed of the species
  SCAV_SHALLOW_M: 1, // illustrative: a fish killed in water this shallow or less is visible and takeable from above whoever killed it
  HUNT_WINDOW_S: 20, // illustrative: the diel gate re-rolls every this many seconds
  MASK_SPAN_DB: 20, // illustrative: how far above the tow noise a call must be to be fully heard
  INLET_STAGE_POW: 1, // illustrative: the backwater inlet's exchange flow scales with stage to this power (flow.js keeps it constant)
  PULSE_UP_S: 600, PULSE_DOWN_S: 600, PULSE_PEAK: 2, // flood-pulse scenario: stage 1 -> 2 over ~10 min of sim time and back (illustrative ramp)
});

const FLYERS = new Set([ID.WOOD_DUCK, ID.CORMORANT, ID.HERON]);
const SCHOOLERS = new Set([ID.EMERALD_SHINER, ID.SPOTFIN_SHINER, ID.BLUNTNOSE_MINNOW, ID.GIZZARD_SHAD]);
const HUNTERS = new Set([...FISH_PREDATORS, ID.EAGLE, ID.OSPREY, ID.HERON, ID.CORMORANT]);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapPi = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const turn = (cur, want, maxStep) => cur + clamp(wrapPi(want - cur), -maxStep, maxStep);
const hashFrac = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10007) / 10007; };
const FRAME = 990;

/**
 * env: { animals, seed, sample, flow(x, y, stage), stage(), setStage(s), fearMap(), metaOf(a), ecoOn(), release(x, y, cm2, speciesId, now, kind),
 *        ctx: { nearestThreat(a), endHunt(a, m, now, why), logEco(ev), takePrey(pred, prey, now), emitAlarm(id, threatId), speedOf(sid), alarmLevel(sid), blocked(a, x, y) } }.
 */
export function createFeatures(env) {
  const { animals, seed, sample, ctx } = env;
  const { cueBase } = env;
  const byId = new Map(animals.map((a) => [a.id, a]));
  let rng = mulberry32((seed + 7717) >>> 0); // re-seeded on reset(), with schools, piracy and basking, so a reset replays a fresh run exactly
  const depthAt = (x, y) => sample(x, y).depth;
  let now0 = 0, startH = WIRE.START_H, ntu = WIRE.NTU_DEFAULT;
  const hour = (t = now0) => hourAt(startH, t);

  // ---- boats (boats.js): tows on the schedule, wash, flushes, noise
  let boats = createBoats({ seed: seed + 5 });
  const towSeen = new Set(), towGone = new Set();
  const flushBy = {}; let flushTotal = 0;
  const scared = new Map(); // id -> sim time until which a tow flush is not repeated
  const scareFrom = new Map(); // id -> {x, y}: a bird or beaver told to leave (consumed by control)

  // ---- learning (learning.js): per individual
  const learn = createLearning({ base: cueBase });
  const attacks = []; let attackSeq = 0; const chasing = new Set(); const paired = new Set();
  let pairEvents = 0;

  // ---- schools (school.js)
  let schools = createSchools({ seed: seed + 9 });
  let schoolOut = new Map(); const sVel = new Map(); const gDir = new Map();
  const school = { social: 0, cue: 0, spreadBySpecies: {} };
  const socialAt = new Map(); // fish id -> time it was last alarmed by its school

  // ---- drift (drift.js): the food layer on a 20 m grid; the flow is cached per stage
  const X0 = -800, X1 = 800, Y0 = -1000, Y1 = 1000, C = WIRE.DRIFT_CELL_M;
  const drift = createDrift({
    x0: X0, y0: Y0, x1: X1, y1: Y1, cell: C, startH,
    isWater: (x, y) => depthAt(x, y) > 0,
    source: (x, y) => { const h = sample(x, y).habitat; return h === Habitat.BORDER || h === Habitat.SIDE || h === Habitat.BACKWATER || h === Habitat.MARSH ? WIRE.DRIFT_SOURCE : 0; },
  });
  const dnx = drift.grid.nx, dny = drift.grid.ny;
  const fvx = new Float32Array(dnx * dny), fvy = new Float32Array(dnx * dny);
  let flowKey = null;
  const driftFlow = (x, y) => { const i = clamp(Math.floor((x - X0) / C), 0, dnx - 1), j = clamp(Math.floor((y - Y0) / C), 0, dny - 1); return { vx: fvx[j * dnx + i], vy: fvy[j * dnx + i] }; };
  function refreshFlow(s, scale) {
    const key = `${(Math.round(s * 20) / 20).toFixed(2)}|${scale}`;
    if (key === flowKey) return;
    flowKey = key;
    for (let j = 0; j < dny; j++) for (let i = 0; i < dnx; i++) { const f = env.flow(X0 + (i + 0.5) * C, Y0 + (j + 0.5) * C, s); fvx[j * dnx + i] = f.vx || 0; fvy[j * dnx + i] = f.vy || 0; }
  }
  const dr = { eaten: 0, bySpecies: {} };

  // ---- vision (vision.js)
  const vis = { total: 0, byPredator: {} };

  // ---- piracy (piracy.js) and carrying
  let piracy = createPiracy({ seed: seed + 11 });
  const carry = new Map(); // id -> {goal:{x,y,alt}, h, species, t0}  (an osprey, or an eagle that stole, carrying a fish)
  const pirates = new Map(); // eagleId -> {ospreyId}
  const pir = { carried: 0, log: [] };

  // ---- basking (basking.js)
  let basking = createBasking({ snags: terrainSnags(), seed: seed + 13 });
  let baskers = null; const dives = new Map(); // beaver dives: id -> {until, ang}
  const baskStat = { slaps: 0 };

  // ---- birds on the wing
  const wings = new Map(); const takeoffs = {};

  // ---- flood pulse
  let pulse = null; const pulseLog = { runs: 0 };

  // ---- scheduled scenario events
  let events = [];

  // =========================================================== clock, turbidity
  const light01 = () => light(hour());

  // =========================================================== flow wrapper pieces
  /** Diffusivity multiplier behind tows (boats.js washAt, up to 4x). */
  const wash = (x, y) => (boats.boats().length ? boats.washAt(x, y) : 1);
  /** The backwater inlet's exchange flow scales with the stage (flow.js keeps it constant; illustrative). */
  const inInlet = (x, y) => { const L = LAYOUT.BACKWATER.inlet; return Math.abs(y - L.y) < L.half && x >= mainCenterX(L.y) + mainHalf(L.y) && x <= LAYOUT.BACKWATER.x - LAYOUT.BACKWATER.r; };

  // =========================================================== landing and flight
  function pickLanding(a, from) {
    const sid = a.speciesId;
    const base = Math.atan2(a.y - from.y, a.x - from.x);
    for (let k = 0; k < 40; k++) {
      const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.22;
      const dist = WIRE.LAND_M[0] + (WIRE.LAND_M[1] - WIRE.LAND_M[0]) * rng();
      const x = a.x + Math.cos(base + off) * dist, y = a.y + Math.sin(base + off) * dist;
      if (Math.abs(x) > FRAME || Math.abs(y) > FRAME) continue;
      const d = depthAt(x, y);
      if (sid === ID.HERON ? d <= 0.4 : d >= 1) return { x, y };
    }
    return { x: clamp(a.x + Math.cos(base) * 60, -FRAME, FRAME), y: clamp(a.y + Math.sin(base) * 60, -FRAME, FRAME) };
  }
  function takeoff(a, m, from, now) {
    if (m.hunt || m.mode === 'hunt' || m.mode === 'chase' || m.mode === 'feed' || m.mode === 'scavenge') ctx.endHunt(a, m, now, 'flushed');
    const [lo, hi] = FLY_ALT[a.speciesId];
    const w = { goal: pickLanding(a, from), h: 0, cruise: lo + (hi - lo) * rng() };
    wings.set(a.id, w);
    takeoffs[a.speciesId] = (takeoffs[a.speciesId] || 0) + 1;
    m.mode = 'forage'; m.fleeAng = null; m.target = null;
    return w;
  }
  function flyStep(a, m, w, dt) {
    const v = ctx.speedOf(a.speciesId)[2] * WIRE.FLY_SPEED_FRAC;
    const dx = w.goal.x - a.x, dy = w.goal.y - a.y, d = Math.hypot(dx, dy);
    const step = Math.min(d, v * dt);
    if (d > 1e-6) { a.x = clamp(a.x + (dx / d) * step, -FRAME, FRAME); a.y = clamp(a.y + (dy / d) * step, -FRAME, FRAME); m.hd = Math.atan2(dy, dx); }
    m.v = v; a.state = 'flee';
    const descend = d < w.h * 6 + 8; // glide down over the last stretch
    w.h = clamp(w.h + (descend ? -1 : 1) * WIRE.FLY_CLIMB_MS * dt, descend ? 0.2 : 0, w.cruise);
    const g = depthAt(a.x, a.y);
    a.alt = g + w.h;
    if (d <= 1.5 || (descend && w.h <= 0.25 && d < 12)) { // landed
      wings.delete(a.id);
      a.x = w.goal.x; a.y = w.goal.y;
      const g2 = depthAt(a.x, a.y);
      if (a.speciesId === ID.HERON) delete a.alt; else a.alt = g2;
      m.mode = 'forage'; m.home = { x: a.x, y: a.y }; m.v = 0; a.state = 'forage'; m.fleeAng = null;
      const F = env.fearMap();
      if ((F.get(a.id) || 0) > WIRE.LAND_FEAR) F.set(a.id, WIRE.LAND_FEAR);
    }
  }

  // ---- carrying fish (osprey after a catch; an eagle that robbed it)
  function perchFor(a, minD, maxD) {
    const trees = perchTrees();
    const cand = trees.filter((t) => { const d = Math.hypot(t.x - a.x, t.y - a.y); return d >= minD && d <= maxD; });
    const t = (cand.length ? cand : trees)[Math.floor(rng() * (cand.length || trees.length))];
    return { x: t.x, y: t.y, alt: a.speciesId === ID.EAGLE ? 18.5 : 15 };
  }
  function startCarry(a, m, now, goal, preySpecies) {
    if (m.hunt) ctx.endHunt(a, m, now, null);
    carry.set(a.id, { goal: goal || perchFor(a, WIRE.CARRY_RANGE_M[0], WIRE.CARRY_RANGE_M[1]), h: Math.max(0, (a.alt ?? 0) - depthAt(a.x, a.y)), species: preySpecies, t0: now });
    m.mode = 'return'; a.state = 'carry'; pir.carried++;
  }
  function carryStep(a, m, c, dt, now) {
    const v = ctx.speedOf(a.speciesId)[1] * WIRE.CARRY_SPEED_FRAC;
    const dx = c.goal.x - a.x, dy = c.goal.y - a.y, d = Math.hypot(dx, dy);
    const step = Math.min(d, v * dt);
    if (d > 1e-6) { a.x = clamp(a.x + (dx / d) * step, -FRAME, FRAME); a.y = clamp(a.y + (dy / d) * step, -FRAME, FRAME); m.hd = Math.atan2(dy, dx); }
    m.v = v; a.state = 'carry';
    const g = depthAt(a.x, a.y);
    c.h = clamp(c.h + (c.h < 12 ? 1 : 0) * 3 * dt, 0, 12); // climb to 12 m over the water, then the perch height on arrival
    a.alt = g + c.h;
    if (d <= 2) {
      carry.delete(a.id);
      a.x = c.goal.x; a.y = c.goal.y; a.alt = c.goal.alt;
      m.mode = 'perch'; a.state = 'perch'; m.v = 0; m.perchHome = { x: a.x, y: a.y, alt: a.alt };
      m.nextHuntAt = Math.max(m.nextHuntAt || 0, now + 60);
    }
  }
  function pirateStep(a, m, p, dt) {
    const o = byId.get(p.ospreyId);
    if (!o) { pirates.delete(a.id); m.mode = m.perchHome ? 'return' : 'forage'; return; }
    const v = ctx.speedOf(a.speciesId)[2] * WIRE.PIRATE_SPEED_FRAC;
    const dx = o.x - a.x, dy = o.y - a.y, d = Math.hypot(dx, dy);
    const step = Math.min(d, v * dt);
    if (d > 1e-6) { a.x = clamp(a.x + (dx / d) * step, -FRAME, FRAME); a.y = clamp(a.y + (dy / d) * step, -FRAME, FRAME); m.hd = Math.atan2(dy, dx); }
    m.v = v; a.state = 'chase';
    const cur = Math.max(a.alt ?? 0, depthAt(a.x, a.y) + 1);
    a.alt = cur + clamp((o.alt ?? 0) - cur, -8 * dt, 8 * dt);
  }
  function beginChase(e, o, now) {
    const m = env.metaOf(e);
    if (!m) return;
    if (!m.perchHome) m.perchHome = { x: e.x, y: e.y, alt: e.alt };
    if (m.hunt || m.mode === 'chase' || m.mode === 'hunt') ctx.endHunt(e, m, now, 'piracy');
    m.mode = 'forage'; m.target = null;
    pirates.set(e.id, { ospreyId: o.id });
  }


  // ---- eagle scavenging and kleptoparasitism (1.15.1; Mersmann 1989 [abs], RESEARCH §18.4)
  // A fish killed by another predator (cormorant, heron, pike, bass, walleye, gar) is left floating once the killer is done, or can be taken from the
  // killer while it feeds. A free eagle within SCAV_R_M of a carcass that is on or near the surface flies to it, displaces the owner if it is still
  // on it, and carries the fish to a perch. Logged in ecoLog as kind 'scavenge' (how: 'steal' from a feeding predator, 'carrion' from a left carcass).
  // The osprey's catch is the piracy module's (an osprey carries its fish away, so there is no carcass).
  const carcasses = []; // {id (kill id), x, y, t, ownerId, ownerSp, prey, claimed}
  const scav = new Map(); // eagleId -> {c, t0}
  const sc = { carrion: 0, steal: 0, trips: 0, lost: 0 };
  const eagleBusy = (e, m) => carry.has(e.id) || pirates.has(e.id) || wings.has(e.id) || scav.has(e.id) || e.taken || !m || (m.mode !== 'perch' && m.mode !== 'forage');
  /** A carcass the eagle can use: on the surface (a fish a bird, wader or amphibious feeder has brought up, or one killed in the top reach or in the shallows). */
  const carcassSurface = (pred, prey) => {
    if (pred.speciesId === ID.CORMORANT || pred.speciesId === ID.HERON) return true;
    const d = depthAt(prey.x, prey.y);
    return d <= WIRE.SCAV_SHALLOW_M || d - (prey.alt ?? 0) <= 0.8;
  };
  function noteCarcass(pred, prey, now) {
    if (pred.speciesId === ID.EAGLE || pred.speciesId === ID.OSPREY || MEDIUM_OF[prey.speciesId] !== Medium.WATER || !carcassSurface(pred, prey)) return;
    const ks = ctx.kills ? ctx.kills() : [];
    const k = ks[ks.length - 1];
    if (!k || k.ownerId !== pred.id) return;
    carcasses.push({ id: k.id, x: prey.x, y: prey.y, t: now, ownerId: pred.id, ownerSp: pred.speciesId, prey: prey.speciesId, preyId: prey.id, claimed: false });
    if (carcasses.length > 60) carcasses.splice(0, carcasses.length - 60);
  }
  function scavTick(now, h) {
    for (let i = carcasses.length - 1; i >= 0; i--) if (carcasses[i].claimed || now - carcasses[i].t > WIRE.SCAV_CARCASS_S) carcasses.splice(i, 1);
    if (!carcasses.length) return;
    const F = env.fearMap();
    for (const e of animals) {
      if (e.speciesId !== ID.EAGLE) continue;
      const m = env.metaOf(e);
      if (eagleBusy(e, m) || (F.get(e.id) || 0) >= WIRE.ALARMED_F || !env.ecoOn() || !huntOk(e, now)) continue;
      let best = null, bd = WIRE.SCAV_R_M;
      for (const c of carcasses) {
        if (c.claimed) continue;
        const d = Math.hypot(c.x - e.x, c.y - e.y);
        if (d < bd) { bd = d; best = c; }
      }
      if (!best || hashFrac(`${e.id}|${best.id}|${Math.floor(now)}`) >= 1 - Math.exp(-WIRE.SCAV_NOTICE_PER_S * h)) continue;
      if (m.hunt) ctx.endHunt(e, m, now, 'scavenge');
      if (!m.perchHome) m.perchHome = { x: e.x, y: e.y, alt: e.alt };
      m.mode = 'forage'; m.target = null;
      scav.set(e.id, { c: best, t0: now });
      best.claimed = true; sc.trips++;
    }
  }
  function scavStep(a, m, p, dt, now) {
    const c = p.c, dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy);
    const v = ctx.speedOf(a.speciesId)[1] * WIRE.SCAV_SPEED_FRAC;
    const step = Math.min(d, v * dt);
    if (d > 1e-6) { a.x = clamp(a.x + (dx / d) * step, -FRAME, FRAME); a.y = clamp(a.y + (dy / d) * step, -FRAME, FRAME); m.hd = Math.atan2(dy, dx); }
    m.v = v; a.state = 'scavenge';
    const g = depthAt(a.x, a.y), want = g + 0.5 + Math.min(30, d / 4); // a 1-in-4 glide down to the water
    const cur = Math.max(a.alt ?? 0, g + 0.3);
    a.alt = cur + clamp(want - cur, -6 * dt, 6 * dt);
    if (d > 3) return;
    scav.delete(a.id);
    const ks = ctx.kills ? ctx.kills() : [], k = ks.find((q) => q.id === c.id);
    const owner = byId.get(c.ownerId), mo = owner && env.metaOf(owner);
    const onIt = !!(k && mo && mo.mode === 'feed' && mo.killId === c.id && !owner.taken);
    if (k) k.until = now; // the sim drops the carcass at its next sweep
    if (onIt) {
      mo.killId = null; mo.target = null; mo.nextHuntAt = Math.max(mo.nextHuntAt || 0, now + 30);
      if (FLYERS.has(owner.speciesId)) scareFrom.set(owner.id, { x: a.x, y: a.y }); // the cormorant or heron flies off
      else { mo.mode = 'retreat'; mo.retreatUntil = now + 12; mo.retreatFrom = { x: c.x, y: c.y }; }
    }
    const how = onIt ? 'steal' : 'carrion';
    sc[how]++;
    ctx.logEco({ t: now, kind: 'scavenge', how, predator: a.speciesId, prey: c.prey, predatorId: a.id, preyId: c.preyId, owner: c.ownerSp, p: null });
    startCarry(a, m, now, perchFor(a, 60, 300), c.prey);
  }

  // =========================================================== tows
  const nearestTow = (a) => { let best = null, bd = Infinity; for (const b of boats.boats()) { const d = Math.hypot(b.x - a.x, b.y - a.y); if (d < bd) { bd = d; best = b; } } return best; };
  function towTick(now, h) {
    const live = boats.boats();
    for (const b of live) towSeen.add(b.id);
    for (const id of towSeen) if (!towGone.has(id) && !live.some((b) => b.id === id)) towGone.add(id);
    if (!live.length) return;
    for (const f of boats.flushes(animals, FID)) {
      const a = byId.get(f.animalId);
      if (!a || a.taken || (scared.get(a.id) ?? -Infinity) > now) continue;
      const m = env.metaOf(a); if (!m) continue;
      const sid = a.speciesId, t = nearestTow(a) || { x: a.x, y: a.y - 1 };
      let did = false;
      if (FLYERS.has(sid)) { scareFrom.set(a.id, { x: t.x, y: t.y }); did = true; }
      else if ((sid === ID.EAGLE || sid === ID.OSPREY) && m.mode === 'perch') {
        const trees = perchTrees().filter((q) => Math.hypot(q.x - t.x, q.y - t.y) > (FID[sid] || 130) + 40);
        let best = null, bd = Infinity;
        for (const q of trees) { const d = Math.hypot(q.x - a.x, q.y - a.y); if (d > 30 && d < bd) { bd = d; best = q; } }
        if (best) { if (m.hunt) ctx.endHunt(a, m, now, 'flushed'); m.perchGoal = { x: best.x, y: best.y, alt: a.alt ?? 18 }; m.mode = 'relocate'; a.state = 'transit'; did = true; }
      } else if (sid === ID.BEAVER) {
        dives.set(a.id, { until: now + WIRE.BEAVER_DIVE_S, ang: Math.atan2(a.y - t.y, a.x - t.x) });
        ctx.emitAlarm(a.id, WIRE.SLAP_THREAT); // the tail slap
        did = true;
      } else if (sid === ID.MAP_TURTLE && baskers && baskers.has(a.id)) { flushedTurtles.add(a.id); did = true; }
      if (!did) continue;
      scared.set(a.id, now + WIRE.FLUSH_REFRACTORY_S);
      flushBy[sid] = (flushBy[sid] || 0) + 1; flushTotal++;
    }
  }
  const flushedTurtles = new Set();

  // =========================================================== basking tick
  function baskTick(now, h) {
    if (!baskers) {
      baskers = new Set();
      const sn = terrainSnags();
      for (const a of animals) if (a.speciesId === ID.MAP_TURTLE && sn.some((s) => Math.hypot(s.x - a.x, s.y - a.y) <= 8)) baskers.add(a.id);
    }
    const F = env.fearMap();
    const turtles = animals.filter((a) => baskers.has(a.id) && !a.taken);
    const threat = [];
    for (const a of turtles) {
      let hit = flushedTurtles.has(a.id) || (F.get(a.id) || 0) >= WIRE.ALARMED_F;
      if (!hit) {
        for (const p of animals) {
          if (p.speciesId !== ID.EAGLE && p.speciesId !== ID.OSPREY && p.speciesId !== ID.HERON) continue;
          const mp = env.metaOf(p);
          if (!mp || mp.mode === 'perch' || mp.mode === 'rest' || (p.speciesId === ID.HERON && mp.mode !== 'hunt' && mp.mode !== 'chase')) continue;
          if (Math.hypot(p.x - a.x, p.y - a.y) <= (p.speciesId === ID.HERON ? 40 : 70)) { hit = true; break; }
        }
      }
      if (hit) threat.push(a.id);
    }
    flushedTurtles.clear();
    basking.step(now, h, turtles.map((a) => ({ id: a.id, x: a.x, y: a.y })), threat);
  }

  // =========================================================== learning
  const attackNear = (x, y, now) => attacks.find((q) => now - q.t <= WIRE.PAIR_WINDOW_S && Math.hypot(q.x - x, q.y - y) <= WIRE.PAIR_RADIUS_M);
  function noteAttack(x, y, now) { attacks.push({ t: now, x, y, id: ++attackSeq }); if (attacks.length > 80) attacks.splice(0, attacks.length - 80); }
  function attackScan(now) {
    for (const a of animals) {
      if (!HUNTERS.has(a.speciesId) || a.taken) continue;
      const m = env.metaOf(a);
      if (m && m.mode === 'chase') { if (!chasing.has(a.id)) { chasing.add(a.id); noteAttack(a.x, a.y, now); } } else chasing.delete(a.id);
    }
  }
  /** Called by hooks.js for a receiver that smells sender species `sid` above threshold: if a predator attack is close in space and time it learns the cue. */
  function maybePair(a, sid, raw, now) {
    if (a.speciesId === sid || !(raw > THRESHOLD_CM2_PER_M3)) return;
    const q = attackNear(a.x, a.y, now);
    if (!q) return;
    const k = `${a.id}|${sid}|${q.id}`;
    if (paired.has(k)) return;
    if (paired.size > 40000) paired.clear();
    paired.add(k);
    learn.pair(a.id, a.speciesId, sid, 1); pairEvents++;
  }
  /** The toggle: sympatric pairs are learned before the run starts (two full pairings: weight about 0.55 of the 0.6 cap). */
  function seedLearned(on) {
    learn.clearSeeds(); // switching the toggle off removes only these pre-learned pairs; what fish learned during the run stays (1.15.3)
    if (!on) return;
    for (const a of animals) {
      if (!CUE_RECEIVERS.includes(a.speciesId) || CUE_SENDERS.includes(a.speciesId)) continue;
      for (const s of [ID.EMERALD_SHINER, ID.SPOTFIN_SHINER, ID.BLUNTNOSE_MINNOW]) learn.seed(a.id, a.speciesId, s, 2);
    }
  }

  // =========================================================== schools tick
  const groupKey = (a, m) => `${a.speciesId}|${Math.round((m ? m.home.x : a.x) / 40)},${Math.round((m ? m.home.y : a.y) / 40)}`;
  function schoolTick(now, h) {
    const F = env.fearMap();
    const members = [], alarmed = new Set();
    for (const a of animals) {
      if (a.taken || !SCHOOLERS.has(a.speciesId)) continue;
      const m = env.metaOf(a); if (!m) continue;
      const fr = SWIM_FRAC[a.speciesId] || [0.3, 0.7];
      const v = sVel.get(a.id) || { vx: 0, vy: 0 };
      const d = depthAt(a.x, a.y);
      members.push({ id: a.id, speciesId: a.speciesId, x: a.x, y: a.y, vx: v.vx, vy: v.vy, alt: a.alt, depth: d, swimFrac: fr[0] + (fr[1] - fr[0]) * hashFrac(a.id), heading: m.hd, schoolId: groupKey(a, m) });
      if ((F.get(a.id) || 0) >= WIRE.ALARMED_F) alarmed.add(a.id);
    }
    schoolOut = schools.step(h, now, members, alarmed, (x, y, s) => env.flow(x, y, s), env.stage());
    for (const id of schools.alarmSpread(h)) {
      const a = byId.get(id);
      if (!a || a.taken || now - (socialAt.get(id) ?? -Infinity) < WIRE.SOCIAL_REFRACTORY_S) continue;
      socialAt.set(id, now);
      if ((F.get(id) || 0) < WIRE.SOCIAL_FEAR) F.set(id, WIRE.SOCIAL_FEAR);
      school.social++; school.spreadBySpecies[a.speciesId] = (school.spreadBySpecies[a.speciesId] || 0) + 1;
    }
    // group wander: each school drifts along a slowly turning heading (the member velocities are cohesion and spacing only)
    for (const mm of members) { const k = mm.schoolId; if (!gDir.has(k)) gDir.set(k, hashFrac(k) * Math.PI * 2); gDir.set(k, gDir.get(k) + (rng() - 0.5) * 0.6); }
  }

  // =========================================================== drift tick
  function driftTick(now, h) {
    refreshFlow(env.stage(), env.flowScale());
    drift.step(h, now, (x, y) => driftFlow(x, y), env.stage());
    const F = env.fearMap(), hr = hour(now);
    for (const a of animals) {
      if (a.taken || MEDIUM_OF[a.speciesId] !== Medium.WATER || FISH_PREDATORS.includes(a.speciesId)) continue;
      const m = env.metaOf(a);
      if (!m || (m.mode !== 'forage' && m.mode !== 'rest')) continue;
      const rate = WIRE.DRIFT_EAT_PER_S * activity(a.speciesId, hr) * (1 - MAX_FORAGE_REDUCTION * (F.get(a.id) || 0));
      const got = drift.eat(a.x, a.y, rate, h);
      if (got > 0) { dr.eaten += got; dr.bySpecies[a.speciesId] = (dr.bySpecies[a.speciesId] || 0) + got; }
    }
  }
  const driftMean = () => { const g = drift.grid; let s = 0, n = 0; for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) if (waterMask[j * g.nx + i]) { s += g.data[j * g.nx + i]; n++; } return n ? s / n : 0; };
  const waterMask = new Uint8Array(dnx * dny);
  for (let j = 0; j < dny; j++) for (let i = 0; i < dnx; i++) waterMask[j * dnx + i] = depthAt(X0 + (i + 0.5) * C, Y0 + (j + 0.5) * C) > 0 ? 1 : 0;
  const isWaterCell = (i, j) => waterMask[j * dnx + i] === 1;

  // =========================================================== piracy tick
  function piracyTick(now, h) {
    const eagles = [], ospreys = [];
    for (const a of animals) {
      if (a.taken) continue;
      if (a.speciesId === ID.EAGLE) eagles.push({ id: a.id, x: a.x, y: a.y });
      else if (a.speciesId === ID.OSPREY) ospreys.push({ id: a.id, x: a.x, y: a.y, state: carry.has(a.id) ? 'carry' : a.state });
    }
    for (const ev of piracy.step(now, h, eagles, ospreys)) {
      const e = byId.get(ev.eagleId), o = byId.get(ev.ospreyId);
      if (!e || !o) continue;
      const me = env.metaOf(e), mo = env.metaOf(o);
      ctx.logEco({ t: now, kind: 'piracy', how: ev.type, predator: e.speciesId, prey: ID.OSPREY, predatorId: e.id, preyId: o.id, p: null });
      pir.log.push({ t: now, type: ev.type, eagleId: e.id, ospreyId: o.id });
      if (pir.log.length > 60) pir.log.shift();
      if (ev.type === 'chase') beginChase(e, o, now);
      else {
        pirates.delete(e.id);
        if (ev.type === 'steal') {
          const c = carry.get(o.id);
          carry.delete(o.id);
          if (mo) { mo.mode = mo.perchHome ? 'return' : 'forage'; o.state = 'return'; mo.nextHuntAt = Math.max(mo.nextHuntAt || 0, now + 90); }
          if (me) startCarry(e, me, now, perchFor(e, 60, 300), c ? c.species : null);
        } else if (me) me.mode = me.perchHome ? 'return' : 'forage';
      }
    }
  }

  // =========================================================== the per-tick step (hooks.js calls it every sim sub-step)
  let acc = 0;
  function step(now, dt) {
    now0 = now;
    // pulse (stage ramp)
    if (pulse) {
      const t = now - pulse.t0, up = WIRE.PULSE_UP_S, down = WIRE.PULSE_DOWN_S;
      const tri = t <= 0 ? 0 : t < up ? t / up : t < up + down ? 1 - (t - up) / down : 0;
      env.setStage(1 + (WIRE.PULSE_PEAK - 1) * tri, true);
      if (t >= up + down) pulse = null;
    }
    boats.step(now, dt); // every sub-step: the tows move smoothly
    for (let i = events.length - 1; i >= 0; i--) if (events[i].at <= now) { const e = events.splice(i, 1)[0]; e.fn(now); }
    acc += dt;
    if (acc < 1 - 1e-9) return;
    const h = acc; acc = 0;
    towTick(now, 0); // flushes and tow bookkeeping (the boats already moved)
    baskTick(now, h);
    attackScan(now);
    schoolTick(now, h);
    driftTick(now, h);
    piracyTick(now, h);
    scavTick(now, h);
    learn.step(h);
    for (const [id, until] of scared) if (until < now - 600) scared.delete(id);
  }

  // =========================================================== control: runs at the top of the sim's per-animal update
  /**
   * True when the animal's whole update is handled here. Flyers (duck, cormorant, heron) take off when scared (fear over the flee threshold, or flushed by a
   * tow) and fly to a legal landing; ospreys carry a fish to a perch; eagles chase a carrying osprey; the beaver dives; basking turtles stay on their snag
   * until they drop; schooling fish hold and move with the school.
   */
  function control(a, m, dt, now, f, wantsFlee) {
    const sid = a.speciesId;
    if (a.taken || m.script) return false;
    if (FLYERS.has(sid)) {
      let w = wings.get(a.id);
      const sc = scareFrom.get(a.id);
      if (!w && (wantsFlee || sc) && m.mode !== 'hidden') {
        let from = sc;
        if (!from) { const t = ctx.nearestThreat(a); from = t ? { x: t.x, y: t.y } : { x: a.x - Math.cos(m.hd || 0) * 10, y: a.y - Math.sin(m.hd || 0) * 10 }; }
        w = takeoff(a, m, from, now);
      }
      scareFrom.delete(a.id);
      if (w) { flyStep(a, m, w, dt); return true; }
      return false;
    }
    if (sid === ID.OSPREY || sid === ID.EAGLE) {
      const c = carry.get(a.id);
      if (c) { carryStep(a, m, c, dt, now); return true; }
      const p = pirates.get(a.id);
      if (p) { pirateStep(a, m, p, dt); return true; }
      const sv = scav.get(a.id);
      if (sv) { scavStep(a, m, sv, dt, now); return true; }
      return false;
    }
    if (sid === ID.BEAVER) {
      const d = dives.get(a.id);
      if (!d) return false;
      if (now >= d.until) { dives.delete(a.id); m.mode = 'forage'; m.home = { x: a.x, y: a.y }; return false; }
      a.state = 'dive'; m.mode = 'forage';
      const nx = a.x + Math.cos(d.ang) * 1.5 * dt, ny = a.y + Math.sin(d.ang) * 1.5 * dt;
      if (depthAt(nx, ny) > 0.5) { a.x = nx; a.y = ny; }
      m.hd = d.ang; m.v = 1.5;
      return true;
    }
    if (sid === ID.MAP_TURTLE && baskers && baskers.has(a.id)) {
      m.v = 0; m.mode = 'forage';
      a.state = basking.isBasking(a.id) ? 'bask' : 'dive';
      return true;
    }
    if (SCHOOLERS.has(sid) && (m.mode === 'forage') && f <= 0.6) {
      const o = schoolOut.get(a.id);
      if (!o) return false;
      const home = m.home, hx = home.x - a.x, hy = home.y - a.y, hd = Math.hypot(hx, hy);
      let vx = o.vx, vy = o.vy;
      const sp = ctx.speedOf(sid)[0], g = gDir.get(groupKey(a, m)) ?? 0;
      vx += Math.cos(g) * sp * 0.8; vy += Math.sin(g) * sp * 0.8;
      if (hd > m.homeR) { const w = Math.min(1, (hd - m.homeR) / m.homeR + 0.3); vx += (hx / hd) * w * 0.3; vy += (hy / hd) * w * 0.3; }
      // an alarmed fish downstream of the cue's source stays downstream, where the current keeps bringing it news (Wisenden et al. 2010: use of
      // the area downstream of a release did not fall, the area upstream emptied): no ground motion upstream toward the source
      const c = f >= WIRE.ALARMED_F && env.cueSource ? env.cueSource(a.id, now) : null;
      if (c && (a.x - c.x) * c.ux + (a.y - c.y) * c.uy > 0) { const vu = vx * c.ux + vy * c.uy; if (vu < 0) { vx -= vu * c.ux; vy -= vu * c.uy; } }
      const sv = Math.hypot(vx, vy), cap = f >= WIRE.ALARMED_F ? 1.2 : 0.5;
      if (sv > cap) { vx *= cap / sv; vy *= cap / sv; }
      let nx = a.x + vx * dt, ny = a.y + vy * dt;
      if (ctx.blocked(a, nx, ny)) { if (!ctx.blocked(a, nx, a.y)) { ny = a.y; vy = 0; } else if (!ctx.blocked(a, a.x, ny)) { nx = a.x; vx = 0; } else { nx = a.x; ny = a.y; vx = 0; vy = 0; } }
      a.x = clamp(nx, -FRAME, FRAME); a.y = clamp(ny, -FRAME, FRAME);
      sVel.set(a.id, { vx, vy });
      m.v = Math.hypot(vx, vy);
      m.hd = turn(m.hd, o.heading, 3 * dt);
      a.state = f > WIRE.ALARMED_F ? 'alert' : 'forage';
      return true;
    }
    return false;
  }

  /** Height contract for animals the features steer; true when handled (hooks.js fixAlt skips its own rule). */
  function adjustAlt(a, m, dt) {
    if (wings.has(a.id)) return true;
    const d = depthAt(a.x, a.y);
    if (a.speciesId === ID.MAP_TURTLE && baskers && baskers.has(a.id)) { a.alt = basking.isBasking(a.id) ? d + 0.3 : Math.max(0.03, d * 0.3); return true; }
    if (a.speciesId === ID.BEAVER && dives.has(a.id)) { a.alt = Math.max(0.03, d * 0.3); return true; }
    if ((a.speciesId === ID.OSPREY || a.speciesId === ID.EAGLE) && (carry.has(a.id) || pirates.has(a.id) || scav.has(a.id))) return true;
    return false;
  }
  /** The school's preferred height fraction for a schooling fish (calm: its own; alarmed: sunk to the bed), or null. */
  const altFrac = (a) => { const o = schoolOut.get(a.id); return o ? o.altFrac : null; };

  /** Facing for a fish that is feeding or holding: into the current (display heading only). Null when there is no current to face. */
  function facing(a, m) {
    if (MEDIUM_OF[a.speciesId] !== Medium.WATER || FISH_PREDATORS.includes(a.speciesId) || !m || m.mode !== 'forage' || m.v > 0.4 || SCHOOLERS.has(a.speciesId)) return null;
    const f = env.flow(a.x, a.y, env.stage());
    return Math.hypot(f.vx, f.vy) > 0.05 ? Math.atan2(-f.vy, -f.vx) : null;
  }

  // =========================================================== vision, hunt gate, capture bonus, call masking
  function visibility(pred, prey) {
    if (MEDIUM_OF[prey.speciesId] !== Medium.WATER) return 1;
    const d = Math.hypot(prey.x - pred.x, prey.y - pred.y);
    const depth = depthAt(prey.x, prey.y);
    const diving = pred.speciesId === ID.CORMORANT && (pred.alt ?? 0) <= depthAt(pred.x, pred.y) + 1;
    const p = diving ? { speciesId: 'diver', alt: pred.alt } : pred;
    return detectProb({ alt: prey.alt, depth, speciesId: prey.speciesId }, p, d, { ntu, light: light01(), depth });
  }
  function noteVisual(pred) { vis.total++; vis.byPredator[pred.speciesId] = (vis.byPredator[pred.speciesId] || 0) + 1; }
  /** Diel gate on starting a hunt: the species is active with probability activity(sp, hour), re-rolled every HUNT_WINDOW_S (deterministic). */
  const huntOk = (a, now) => hashFrac(`${a.id}|${Math.floor(now / WIRE.HUNT_WINDOW_S)}`) < activity(a.speciesId, hour(now));
  /** Calls in air near a tow are masked by its noise: the reliability is scaled by how far the call stands above the tow noise at the listener (boats.js noiseDbAt). */
  function mask(caller, listener, r) {
    if (!boats.boats().length) return r;
    const noise = boats.noiseDbAt(listener.x, listener.y);
    if (noise <= 40) return r;
    const sl = ctx.alarmLevel(caller.speciesId) ?? 90;
    const rl = sl - 20 * Math.log10(Math.max(1, Math.hypot(caller.x - listener.x, caller.y - listener.y)));
    return r * clamp((rl - noise + WIRE.MASK_SPAN_DB / 2) / WIRE.MASK_SPAN_DB, 0, 1);
  }

  // =========================================================== kills and scenarios
  /** After a successful take: an osprey carries its fish to a perch (state 'carry') instead of eating on the water. True when it does (the sim then drops the carcass). */
  function carryOnKill(a, m, t, now) {
    if (a.speciesId !== ID.OSPREY || MEDIUM_OF[t.speciesId] !== Medium.WATER) return false;
    startCarry(a, m, now, null, t.speciesId);
    return true;
  }
  function onKill(pred, prey, now) { noteAttack(prey.x, prey.y, now); noteCarcass(pred, prey, now); }
  function onSlap(x, y, now) { basking.onSlap(x, y, now); baskStat.slaps++; }

  function scenario(name, now) {
    const at = (s, fn) => events.push({ at: now + s, fn });
    if (name === 'barge-passes') { boats.scheduleNow(-1); return true; }
    if (name === 'flood-pulse') { pulse = { t0: now, base: pulse ? pulse.base : env.stage() }; pulseLog.runs++; return true; } // base: the stage to restore if Reset cancels the ramp
    if (name === 'osprey-pirate') { // an osprey with a fish passes an eagle's perch
      const e = animals.find((q) => q.speciesId === ID.EAGLE), o = animals.find((q) => q.speciesId === ID.OSPREY);
      if (!e || !o) return false;
      const mo = env.metaOf(o);
      o.x = e.x + 60; o.y = e.y - 40; o.alt = 18;
      mo.perchHome = mo.perchHome || { x: o.x, y: o.y, alt: 15 };
      const far = perchTrees().filter((q) => Math.hypot(q.x - o.x, q.y - o.y) > 250).sort((p, q) => Math.hypot(q.x - o.x, q.y - o.y) - Math.hypot(p.x - o.x, p.y - o.y))[0];
      startCarry(o, mo, now, far ? { x: far.x, y: far.y, alt: 15 } : null, ID.GIZZARD_SHAD);
      return true;
    }
    if (name === 'teach-bluegill') {
      const bg = animals.filter((q) => q.speciesId === ID.BLUEGILL && !q.taken);
      const pike = animals.find((q) => q.speciesId === ID.PIKE), mn = animals.find((q) => q.speciesId === ID.BLUNTNOSE_MINNOW);
      if (!bg.length || !pike || !mn) return false;
      const cx = bg.reduce((u, q) => u + q.x, 0) / bg.length, cy = bg.reduce((u, q) => u + q.y, 0) / bg.length;
      const c = bg.reduce((b, q) => (Math.hypot(q.x - cx, q.y - cy) < Math.hypot(b.x - cx, b.y - cy) ? q : b), bg[0]);
      const put = (q, x, y) => { q.x = x; q.y = y; const mq = env.metaOf(q); if (mq) mq.home = { x, y }; const dd = depthAt(x, y); if (MEDIUM_OF[q.speciesId] === Medium.WATER) q.alt = Math.max(0.03, dd * 0.5); };
      let ok = false;
      for (const r of [1, 1.5, 2, 0.8]) for (let k = 0; k < 48 && !ok; k++) { // the minnow within about a metre of a bluegill (a puff is about a metre wide for its first minutes), the pike three metres beyond
        const ang = (k / 48) * Math.PI * 2, x = c.x + Math.cos(ang) * r, y = c.y + Math.sin(ang) * r, px = c.x + Math.cos(ang) * (r + 3), py = c.y + Math.sin(ang) * (r + 3);
        if (depthAt(x, y) >= 0.4 && depthAt(px, py) >= 0.4) { put(mn, x, y); put(pike, px, py); ok = true; }
      }
      if (!ok) return false;
      const taught = bg.slice().sort((p, q) => Math.hypot(p.x - mn.x, p.y - mn.y) - Math.hypot(q.x - mn.x, q.y - mn.y)).slice(0, 5); // the group around the strike: the five nearest bluegill, within 1.5 m of the minnow
      taught.forEach((q, k) => { const ang = (k / taught.length) * Math.PI * 2 + 0.3; const x = mn.x + Math.cos(ang) * 1.4, y = mn.y + Math.sin(ang) * 1.4; if (depthAt(x, y) >= 0.4) put(q, x, y); });
      const mp = env.metaOf(pike); if (mp) { mp.hunt = null; mp.mode = 'forage'; mp.nextHuntAt = 1e9; }
      at(4, (t) => { if (!mn.taken && !pike.taken) { noteAttack(mn.x, mn.y, t); ctx.takePrey(pike, mn, t); } }); // the strike (a kill: it releases the minnow's cue)
      at(90, (t) => { // later (90 s): a minnow cue again, half a metre from the fish nearest the group's centre among those that paired it. By then the group has spread 2-7 m
        // and a puff is about a metre wide for its first minutes, so a release at the bare centroid often reached none of them (1.15.8; a tank test puts the cue at the fish)
        const live = taught.filter((b) => !b.taken), g = live.length ? live : [c];
        const gx = g.reduce((u, q) => u + q.x, 0) / g.length, gy = g.reduce((u, q) => u + q.y, 0) / g.length;
        const learnt = g.filter((q) => learn.r(q.speciesId, ID.BLUNTNOSE_MINNOW, q.id) > 0), h = learnt.length ? learnt : g; // a fish that paired the cue at the strike
        const f = h.reduce((b, q) => (Math.hypot(q.x - gx, q.y - gy) < Math.hypot(b.x - gx, b.y - gy) ? q : b), h[0]);
        const ang = Math.atan2(gy - f.y, gx - f.x) || 0, rx = f.x + Math.cos(ang) * 0.5, ry = f.y + Math.sin(ang) * 0.5;
        env.release(depthAt(rx, ry) > 0 ? rx : f.x, depthAt(rx, ry) > 0 ? ry : f.y, CUE_RELEASE_CM2[ID.BLUNTNOSE_MINNOW] || 2, ID.BLUNTNOSE_MINNOW, t, 'release');
      });
      return true;
    }
    return false;
  }

  function reset() {
    boats = createBoats({ seed: seed + 5 });
    rng = mulberry32((seed + 7717) >>> 0); schools = createSchools({ seed: seed + 9 }); piracy = createPiracy({ seed: seed + 11 }); basking = createBasking({ snags: terrainSnags(), seed: seed + 13 }); // before 1.15.17 these kept the old run's dives, cooldowns and random stream
    now0 = 0; startH = WIRE.START_H; drift.setStartH(startH); acc = 0; events = [];
    if (pulse) { env.setStage(pulse.base, true); pulse = null; } // a flood pulse cut short by Reset gives back the stage the run had before it (a user-set stage with no pulse running is left alone)
    scared.clear(); scareFrom.clear(); for (const k of Object.keys(flushBy)) delete flushBy[k]; flushTotal = 0;
    towSeen.clear(); towGone.clear();
    attacks.length = 0; chasing.clear(); paired.clear(); pairEvents = 0; learn.reset();
    schoolOut = new Map(); sVel.clear(); gDir.clear(); school.social = 0; school.cue = 0; school.spreadBySpecies = {}; socialAt.clear();
    drift.reset(); dr.eaten = 0; dr.bySpecies = {}; flowKey = null;
    vis.total = 0; vis.byPredator = {};
    carry.clear(); pirates.clear(); pir.carried = 0; pir.log = [];
    carcasses.length = 0; scav.clear(); sc.carrion = 0; sc.steal = 0; sc.trips = 0; sc.lost = 0;
    baskers = null; dives.clear(); flushedTurtles.clear(); baskStat.slaps = 0;
    wings.clear(); for (const k of Object.keys(takeoffs)) delete takeoffs[k];
  }

  function stats() {
    const bs = basking.stats(), ps = piracy.stats(), ls = learn.stats();
    return {
      hour: hour(), phase: phase(hour()), ntu, light: light01(),
      boats: boats.boats().map((b) => ({ id: b.id, x: b.x, y: b.y, heading: b.heading, lengthM: b.lengthM, beamM: b.beamM })),
      tows: { passed: towGone.size, active: boats.boats().length, flushes: { ...flushBy }, flushTotal },
      learning: { pairings: ls.pairings, associations: ls.associations, meanStrength: ls.meanStrength },
      school: { social: school.social, spreadBySpecies: { ...school.spreadBySpecies }, nearestM: schools.stats().meanNearestM },
      drift: { mean: driftMean(), eaten: dr.eaten, bySpecies: { ...dr.bySpecies } },
      visual: { total: vis.total, byPredator: { ...vis.byPredator } },
      piracy: { chases: ps.chases, steals: ps.steals, escapes: ps.escapes, landed: ps.landed, active: ps.active, carrying: carry.size, carried: pir.carried, log: pir.log.slice(-6) },
      scavenge: { carrion: sc.carrion, steal: sc.steal, trips: sc.trips, active: scav.size, carcasses: carcasses.length },
      basking: { basking: baskers ? [...baskers].filter((id) => basking.isBasking(id)).length : 0, total: baskers ? baskers.size : 0, drops: bs.drops, cascadeDrops: bs.cascadeDrops, reemerges: bs.reemerges, diving: bs.diving, slaps: baskStat.slaps },
      flights: { takeoffs: { ...takeoffs }, airborne: wings.size },
      pulse: pulse ? { t: now0 - pulse.t0 } : null,
    };
  }

  return {
    step, control, adjustAlt, altFrac, facing, visibility, noteVisual, huntOk, mask, carryOnKill, onKill, onSlap, scenario, reset, stats, wash, inInlet,
    maybePair, seedLearned, learning: learn, drift: drift.grid, get boats() { return boats; },
    hour, setHour(h) { startH = h - now0 / 3600; drift.setStartH(startH); }, setTurbidity(n) { ntu = clamp(Number.isFinite(n) ? n : WIRE.NTU_DEFAULT, WIRE.NTU_MIN, WIRE.NTU_MAX); }, turbidity: () => ntu,
    inFlight: (a) => wings.has(a.id), cancelPulse() { pulse = null; },
    countSchoolCue() { school.cue++; },
  };
}
