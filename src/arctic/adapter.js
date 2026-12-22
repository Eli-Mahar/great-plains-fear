// Arctic sim adapter (docs/ARCTIC-PLAN.md §9-10): executes the intents of the entity-tracking loop (src/arctic/behavior.js, through
// src/arctic/hooks.js, both used unchanged) inside sim.js. The loop perceives and chooses; this adapter moves, attacks and kills.
//  - Each step runs the loop (melt clock, a.sub / a.away flags, per-hunter track memory) and keeps the latest intent per hunter.
//  - An arctic fox or ermine whose intent points at a lemming under the snow is driven here: it moves to the goal (the predicted
//    position, not the prey's live one); the fox plunges or digs from JUMP_M (snow.js foxAttack; the directional pounce is a toggle), the
//    ermine strikes inside the snow (snow.js ermineAttack, no depth effect). A located lemming is held still for the attack (snow.js success
//    already prices in prey moving off during a slow dig). Kills go through ctx.take, which is sim.js's own kill path.
//  - Everything else (surface hunting by owls, hawks, jaegers and the fox after the melt, fleeing, feeding) stays with sim.js, which skips
//    a.sub and a.away prey. Away migrants are held off-stage until they arrive.
import { ID, SUBNIVEAN, Habitat } from './ids.js';
import { Cover } from '../contracts.js';
import { RUN_S } from './tables.js';
import { snowpack as terrainSnowpack, sample as terrainSample } from './terrain.js';
import { createArcticHooks } from './hooks.js';
import { meltAt, foxAttack, ermineAttack, bearingOf, ATTACK, isSubnivean, SOUND } from './snow.js';
import { mulberry32 } from '../contracts.js';
import { createDepth } from './depth.js';

export const ADAPT = Object.freeze({
  JUMP_M: 1.5, // illustrative: the fox plunges or digs from this close to the goal
  STALK_FRAC: 0.6, // illustrative: a fox creeps toward a lemming it hears at this share of its travel speed
  ERMINE_STRIKE_M: 1, // illustrative
  INTENT_MAX_AGE_S: 3, // illustrative: an intent older than this (no update from the loop) is dropped
  // Mousing walk (direction: foxes walk lemming ground and stop to listen before jumping, Bilodeau 2013, RESEARCH §17.9): with no target, a fox
  // walks to a random point of snow-covered lemming habitat and stops to listen now and then. All illustrative.
  WALK_R_M: 200, // how far away the next waypoint may be
  WALK_EVERY_S: [8, 20], // walking spell between listening stops
  LISTEN_S: [6, 14], // listening stop (illustrative; ARC-1 was [3, 8]: Bilodeau 2013 foxes listened intently before jumping, no duration read)
  PATCH_R_M: 12, // illustrative: waypoints fall within this of a lemming patch
  NOISE_PER_MS: 4, // illustrative: surface noise rises this many dB per m/s of wind from SOUND.CALM_NOISE_DB, capped at SOUND.WINDY_NOISE_DB
  MISS_COOLDOWN_S: 20, // illustrative: after a missed strike the hunter leaves that lemming (it bolts along its tunnel) and must find it again
  WATER_STEP_M: 4, // illustrative: spacing of the open-water check along a mousing leg
});

const SUBSET = new Set(SUBNIVEAN);
const TAU = 2 * Math.PI;
const arcDist = (h, c) => { const d = (((h - c) % TAU) + TAU) % TAU; return Math.min(d, TAU - d); };
/** True when a plunge bearing lies in one of the two Červený arcs (snow.js ATTACK), for the toggle check (ARCTIC-PLAN §6 check 4). */
export const inGoodArc = (h) => arcDist(h, ATTACK.DIR_CENTER_RAD) <= ATTACK.DIR_HALF_ARC_RAD || arcDist(h, ATTACK.DIR2_CENTER_RAD) <= ATTACK.DIR2_HALF_ARC_RAD;

/**
 * ctx: { animals, seed, speedOf(speciesId) -> [forage, travel, flee], directional() -> bool, take(predator, prey, how),
 *        escape(predator, prey, how), runS?, snowpack?, params? (behavior.js TRACKING overrides) }.
 * Returns { reset, step(now), controls(a, m, dt, now), scenario(name), stats(), melt(), snowAt(x, y), events() }.
 */
export function createArcticAdapter(ctx) {
  const { animals } = ctx;
  const sp = ctx.snowpack || terrainSnowpack();
  const runS = ctx.runS ?? RUN_S;
  let rng = mulberry32(ctx.seed);
  let intents = new Map(), attacks = new Map(), held = new Set(), missed = new Map(), counts, meltNow = 0, index = new Map(), lastNow = 0;
  const windNow = () => { try { return ctx.windMs ? Number(ctx.windMs()) || 0 : 0; } catch { return 0; } }; // sim.js declares its wind after building the adapter
  // The loop reads params.noiseDb at each hearing check, so a getter passes the live wind noise without changing behavior.js.
  const params = { ...(ctx.params || {}), get noiseDb() { return Math.min(SOUND.WINDY_NOISE_DB, SOUND.CALM_NOISE_DB + ADAPT.NOISE_PER_MS * Math.max(0, windNow())); } };
  const loop = createArcticHooks({ animals, snowpack: sp, seed: ctx.seed + 1, runS, params, onIntent: (it) => intents.set(it.hunterId, { ...it, at: lastNow }) });

  // Depth pass (src/arctic/depth.js): nests and eggs, lemming phase, caches, muskox and wolves, gull mobbing, free-running perches.
  const depth = createDepth({ animals, seed: ctx.seed, ecoOn: ctx.ecoOn, speedOf: ctx.speedOf, sample: ctx.sample || terrainSample, bounds: ctx.bounds || [-1000, 1000], fearOf: ctx.fearOf || (() => 0), raiseFear: ctx.raiseFear || (() => {}),
    detect: ctx.detect || (() => {}), logEco: ctx.logEco || (() => {}), take: ctx.take, escape: ctx.escape || (() => {}), meta: ctx.meta || (() => null) });
  const snowAt = (x, y) => sp.at(x, y, meltNow);
  const sample = ctx.sample || terrainSample;
  const lerp = ([lo, hi], u) => lo + (hi - lo) * u;
  let walks = new Map(); // fox id -> { x, y, stopUntil, nextStop }
  const LEMMING_GROUND = new Set([Habitat.WET, Habitat.DRIFT, Habitat.MESIC]);
  let patches = []; // where lemmings started the run (their winter nests): the patches a fox or ermine revisits (direction only; no source read)
  function waypoint(a) {
    for (let k = 0; k < 20; k++) {
      const near = patches.filter((p) => Math.hypot(p.x - a.x, p.y - a.y) <= ADAPT.WALK_R_M);
      const p = near.length ? near[Math.floor(rng() * near.length)] : patches.length ? patches[Math.floor(rng() * patches.length)] : { x: a.x, y: a.y };
      const ang = rng() * Math.PI * 2, d = rng() * ADAPT.PATCH_R_M, x = p.x + Math.cos(ang) * d, y = p.y + Math.sin(ang) * d;
      const s = sample(x, y);
      if (s && LEMMING_GROUND.has(s.habitat) && isSubnivean(snowAt(x, y).depthCm) && !wetLeg(a.x, a.y, x, y)) return { x, y };
    }
    return null;
  }
  const wet = (x, y) => { const s = sample(x, y); return !!s && s.cover === Cover.WATER; };
  /** True when the straight leg from (x0, y0) to (x1, y1) crosses open water (foxes and ermines walk round lakes, not across them). */
  function wetLeg(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / ADAPT.WATER_STEP_M);
    for (let k = 1; k <= n; k++) if (wet(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n)) return true;
    return false;
  }
  /** The fox's mousing walk while it has no target and there is snow to hunt under. True while it walks or listens. */
  function mouse(a, m, dt, now, isFox = true) {
    if (!animals.some((b) => SUBSET.has(b.speciesId) && b.sub && !b.taken)) { walks.delete(a.id); return false; }
    let w = walks.get(a.id);
    if (!w || Math.hypot(w.x - a.x, w.y - a.y) < 3) { const p = waypoint(a); if (!p) return false; w = { ...p, stopUntil: 0, nextStop: now + lerp(ADAPT.WALK_EVERY_S, rng()) }; walks.set(a.id, w); }
    if (isFox && now < w.stopUntil) { a.state = 'listen'; if (m) m.v = 0; return true; }
    if (isFox && now >= w.nextStop) { w.stopUntil = now + lerp(ADAPT.LISTEN_S, rng()); w.nextStop = w.stopUntil + lerp(ADAPT.WALK_EVERY_S, rng()); a.state = 'listen'; if (m) m.v = 0; return true; }
    if (moveToward(a, m, w.x, w.y, ctx.speedOf(a.speciesId)[isFox ? 0 : 1] || 0.5, dt) < 0) walks.delete(a.id); // an ermine runs its tunnels at travel speed; water ahead: pick another leg
    a.state = isFox ? 'forage' : 'hunt';
    return true;
  }

  function reset() {
    rng = mulberry32(ctx.seed);
    loop.reset();
    depth.reset();
    intents = new Map(); attacks = new Map(); held = new Set(); walks = new Map(); missed = new Map();
    patches = animals.filter((b) => SUBSET.has(b.speciesId)).map((b) => ({ x: b.x, y: b.y }));
    index = new Map(animals.map((a) => [a.id, a]));
    counts = { plunges: 0, plungeKills: 0, digs: 0, digKills: 0, ermineAttacks: 0, ermineKills: 0, aligned: [0, 0], other: [0, 0], plungeCm: [], digCm: [] };
    lastNow = 0; meltNow = meltAt(0, runS);
    loop.step(0);
  }

  function step(now) {
    const dt = Math.max(0, now - lastNow);
    lastNow = now; meltNow = meltAt(now, runS);
    loop.step(now);
    depth.step(now, dt);
    for (const id of held) { const t = index.get(id); if (t) t.sub = true; } // a held lemming stays under the snow while the attack runs
  }

  function moveToward(a, m, x, y, v, dt) {
    const dx = x - a.x, dy = y - a.y, d = Math.hypot(dx, dy);
    if (d < 1e-6) { if (m) m.v = 0; return 0; }
    const s = Math.min(d, v * dt);
    const nx = a.x + (dx / d) * s, ny = a.y + (dy / d) * s;
    if (m) m.hd = Math.atan2(dy, dx);
    if (wet(nx, ny) && !wet(a.x, a.y)) { if (m) m.v = 0; return -1; } // never step from land onto open water (1.14.0 review: foxes crossed the lake)
    a.x = nx; a.y = ny; if (m) m.v = v;
    return d - s;
  }

  function strike(a, t, isFox, now) {
    const snow = snowAt(t.x, t.y);
    const headingRad = bearingOf(t.x - a.x, t.y - a.y);
    const res = isFox ? foxAttack({ depthCm: snow.depthCm, hardness: snow.hardness, rng, directional: !!(ctx.directional && ctx.directional()), headingRad }) : { ...ermineAttack({ rng }), mode: 'ermine' };
    attacks.set(a.id, { targetId: t.id, until: now + res.durationS, res });
    held.add(t.id);
    if (res.mode === 'plunge') {
      counts.plunges++; counts.plungeCm.push(Math.round(snow.depthCm));
      const k = inGoodArc(headingRad) ? 'aligned' : 'other';
      counts[k][0]++; if (res.success) counts[k][1]++;
    } else if (res.mode === 'dig') { counts.digs++; counts.digCm.push(Math.round(snow.depthCm)); } else counts.ermineAttacks++;
  }

  function resolve(a, at) {
    const t = index.get(at.targetId);
    held.delete(at.targetId);
    attacks.delete(a.id);
    intents.delete(a.id);
    const how = at.res.mode;
    if (t && !t.taken && at.res.success) {
      if (how === 'plunge') counts.plungeKills++; else if (how === 'dig') counts.digKills++; else counts.ermineKills++;
      ctx.take(a, t, how);
    } else {
      if (t) missed.set(a.id, { targetId: t.id, until: at.until + ADAPT.MISS_COOLDOWN_S }); // no instant re-strike at the same lemming
      if (t && ctx.escape) ctx.escape(a, t, how);
    }
  }

  function release(a) {
    const at = attacks.get(a.id);
    if (at) { held.delete(at.targetId); attacks.delete(a.id); }
    intents.delete(a.id);
  }

  /** Called at the top of sim.js's per-animal update. True when the adapter moved or held the animal this tick (sim.js then skips it). */
  function controls(a, m, dt, now) {
    if (a.taken) { release(a); return false; }
    if (a.away) { a.state = 'away'; return true; }
    if (held.has(a.id)) { a.state = 'hidden'; return true; }
    if (depth.controls(a, m, dt, now, attacks.has(a.id))) { if (attacks.has(a.id)) release(a); return true; } // nests, caches, herd and wolves, gull mobbing, egg raids; a strike they pre-empt is dropped, not left holding its lemming
    const isFox = a.speciesId === ID.FOX, isErm = a.speciesId === ID.ERMINE;
    if (!isFox && !isErm) return false;
    if (m && (m.mode === 'flee' || m.mode === 'feed' || m.mode === 'scavenge' || m.hunt || m.script)) { release(a); return false; }
    // Ecology off: no snow hunts (the pre-Upgrade-2 model has no hunting); frightened enough to flee: sim.js's flight takes over (gull mobbing).
    if ((ctx.ecoOn && !ctx.ecoOn()) || (ctx.shouldFlee && ctx.shouldFlee(a.id))) { release(a); walks.delete(a.id); return false; }
    // While a snow hunt drives the animal, sim.js's rest timers do not run: a 'rest' or 'rise' left from before would show in its panel and in
    // pickTarget's resting test for 40 s or more (1.15.17), so the mode reads 'forage' while the adapter has it.
    const took = (r) => { if (r && m && (m.mode === 'rest' || m.mode === 'rise')) m.mode = 'forage'; return r; };
    const at = attacks.get(a.id);
    if (at) {
      a.state = at.res.mode === 'ermine' ? 'hunt' : at.res.mode;
      if (now >= at.until) resolve(a, at);
      return took(true);
    }
    const it = intents.get(a.id);
    const miss = missed.get(a.id);
    if (miss && now >= miss.until) missed.delete(a.id);
    const t = it && now - it.at <= ADAPT.INTENT_MAX_AGE_S && !(miss && now < miss.until && miss.targetId === it.targetId) ? index.get(it.targetId) : null;
    if (!t || t.taken || !SUBSET.has(t.speciesId) || !t.sub || held.has(t.id)) return !(t && !t.sub) ? took(mouse(a, m, dt, now, isFox)) : false; // exposed prey: sim.js's ordinary hunting
    const vT = ctx.speedOf(a.speciesId)[1];
    const reach = isFox ? ADAPT.JUMP_M : ADAPT.ERMINE_STRIKE_M;
    const left = moveToward(a, m, it.goal.x, it.goal.y, isFox ? vT * ADAPT.STALK_FRAC : vT, dt);
    a.state = isFox ? (it.mode === 'pursue' ? 'stalk' : 'listen') : 'hunt';
    // Strike only at the goal AND with the prey really there: the goal is a prediction, and a stale one leads to an empty spot.
    if (left < 0) { intents.delete(a.id); return took(mouse(a, m, dt, now, isFox)); } // the goal lies across open water: give it up
    if (left <= reach && Math.hypot(t.x - a.x, t.y - a.y) <= 2 * reach) strike(a, t, isFox, now);
    return took(true);
  }

  /** 'fox-mousing' and 'ermine-hunt': put the hunter near a random lemming under the snow; the loop then finds it by ear or by tunnel. */
  function scenario(name) {
    if (name !== 'fox-mousing' && name !== 'ermine-hunt') return depth.scenario(name);
    const isFox = name === 'fox-mousing';
    const hunter = animals.find((a) => a.speciesId === (isFox ? ID.FOX : ID.ERMINE) && !a.taken);
    const prey = animals.filter((b) => SUBSET.has(b.speciesId) && b.sub && !b.taken);
    if (!hunter || !prey.length) return false;
    const t = prey[Math.floor(rng() * prey.length)];
    const gap = isFox ? 1.5 : 6;
    let hx = t.x - gap, hy = t.y; // west of the lemming; if that is open water try east, north, south (deterministic, no extra draws)
    for (const [ox, oy] of [[-gap, 0], [gap, 0], [0, -gap], [0, gap]]) { hx = t.x + ox; hy = t.y + oy; if (!wet(hx, hy)) break; }
    hunter.x = hx; hunter.y = hy; // within earshot: the fox locates a lemming squeak through ordinary snow (snow.js SOUND, ARC-1: now audible to tens of metres)
    return true;
  }

  const stats = () => {
    const lem = animals.filter((a) => SUBSET.has(a.speciesId) && !a.taken);
    return {
      melt: meltNow, under: lem.filter((a) => a.sub).length, exposed: lem.filter((a) => !a.sub).length, away: animals.filter((a) => a.away).length,
      phase: depth.phase(), depth: depth.stats(), tracking: intents.size, ...counts, aligned: counts.aligned.slice(), other: counts.other.slice(), plungeCm: counts.plungeCm.slice(), digCm: counts.digCm.slice(),
    };
  };

  reset(); // ready at construction, like the Amazon hooks; sim.js resets it again on every sim reset
  return { reset, step, controls, release, scenario, stats, depth, perchSite: depth.perchSite, onKill: depth.onKill, setLemmingPhase: depth.setPhase, melt: () => meltNow, snowAt, events: () => loop.events(), isHeld: (id) => held.has(id) };
}
