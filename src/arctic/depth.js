// Arctic depth wiring (docs/ARCTIC-PLAN.md §12): runs the pure modules nests.js, cache.js and herd.js inside the sim. Called by adapter.js
// (controls(a, m, dt, now) once per animal, step(now) once per tick); sim.js only passes callbacks in. Mechanics wired here:
//  1 nests and eggs (parents incubate, flee and leave eggs exposed; egg predators visit nests; the plover's distraction display),
//  2 the lemming phase (peak/crash: crash parks about 70% of lemmings and switches visits onto nests),
//  3 fox caches and raven raids (the fox charges), 4 muskox ring and wolves (calves only), 5 gull mobbing,
//  6 free-running raptors (perch sites for sim.js's perch-relocation step).
// Every magnitude not cited in nests.js, cache.js or herd.js is illustrative (DEPTH below). Deterministic for a seed.
import { Cover, mulberry32 } from '../contracts.js';
import { ID, NESTERS, EGG_PREDATORS, LemmingPhase, SUBNIVEAN, FLY_ALT } from './ids.js';
import { createNests, distractionDisplay, nestAttendance, eggVisitWeight, NEST } from './nests.js';
import { createCaches, CACHE } from './cache.js';
import { createHerd, ringPositions, HERD as HERD_P } from './herd.js';
import { SCRIPT, gooseColony } from './terrain.js';

export const DEPTH = Object.freeze({
  FREE_RAPTORS: Object.freeze([ID.OWL, ID.HAWK, ID.JAEGER, ID.PJAEGER, ID.GYRFALCON, ID.GULL, ID.RAVEN]), // roam by perch relocation (illustrative: gull and raven too)
  PERCH: Object.freeze({ dwellS: [25, 70], moveSpeedFrac: 1, siteR_M: 320 }), // illustrative
  PERCH_ALT: Object.freeze({ [ID.OWL]: 0, [ID.GYRFALCON]: 0, [ID.HAWK]: 10, [ID.JAEGER]: 5, [ID.PJAEGER]: 5, [ID.GULL]: 0, [ID.RAVEN]: 3 }), // illustrative
  VISIT_EVERY_S: [15, 40], DIST_SCALE_M: 250, HIT_M: 3, HIT_HOLD_S: 1.5, // illustrative: how often a predator considers a nest visit
  DETECT_R_M: Object.freeze({ ground: 60, air: 150 }), DETECT_RATE: 0.35, // the plains stalk detection range and rate
  SIT_S: [60, 120], ALERT_F: 0.2, HUNT_MAX_F: 0.3, // incubation bout; fear above ALERT_F leaves the nest
  DISTRACT_S: 25, NEST_COOLDOWN_S: 90, DISPLAY_MAX_S: 30, DISPLAY_V: 3, // illustrative
  CACHE_EGG_P: 0.6, CACHE_LEMMING_P: 0.5, SATED_S: 240, CACHE_OFFSET_M: 6, RETURN_S: [90, 240], CHARGE_S: 3, // illustrative
  CRASH_AWAY_FRAC: 0.7, // crash parks about 70% of lemmings (illustrative)
  MOB_R_M: 60, MOB_S: 8, MOB_FEAR: 0.7, MOB_GAP_S: 30, MOB_TARGETS: Object.freeze([ID.FOX, ID.JAEGER, ID.PJAEGER, ID.RAVEN]), // illustrative; Bylot station page, direction only
  WOLF: Object.freeze({ ATTACK_EVERY_S: 8, STATION_M: 14, CHARGE_FROM_M: 100, TURN_AWAY_S: 180, HARE_SEEK_M: 140 }), // illustrative
  BUNCH_V: 3, RING_V: 4, // m/s, illustrative
});

const EGG = new Set(EGG_PREDATORS), NEST_SP = new Set(NESTERS), LEM = new Set(SUBNIVEAN), AIRSP = new Set(Object.keys(FLY_ALT));
const FREE = new Set(DEPTH.FREE_RAPTORS), SURFACE_RAPTORS = new Set([ID.OWL, ID.HAWK, ID.JAEGER, ID.PJAEGER, ID.GYRFALCON]);
const lerp = ([lo, hi], u) => lo + (hi - lo) * u;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const ok = (a) => a && !a.taken && !a.away && !a.dead;

/**
 * ctx: { animals, seed, speedOf(sid), sample(x, y), bounds: [lo, hi], fearOf(id), raiseFear(id, v), detect(prey, pred, now), logEco(ev),
 *        take(pred, prey, how), escape(pred, prey, how), meta(a) -> sim meta record }.
 */
export function createDepth(ctx) {
  const { animals } = ctx;
  const byId = new Map(animals.map((a) => [a.id, a]));
  let rng = mulberry32(ctx.seed + 3);
  let nests, caches, herd, phase = LemmingPhase.PEAK, lastNow = 0;
  let raiders, sits, displays, mobs, foxes, ravens, chargers, forced, wolfSt, pack, ringCenter, ringPos, ringR, fed, scn, counts, raptorKills, homes;
  const nestOf = new Map(); // owner id -> nest id

  function build() {
    nests = createNests({ nests: animals.filter((a) => NEST_SP.has(a.speciesId)).map((a) => ({ id: `nest-${a.id}`, speciesId: a.speciesId, x: a.x, y: a.y, ownerId: a.id })), seed: ctx.seed + 5 });
    nestOf.clear();
    for (const n of nests.nests()) nestOf.set(n.ownerId, n.id);
    caches = createCaches({ seed: ctx.seed + 7 });
    herd = createHerd({ seed: ctx.seed + 9 });
    raiders = new Map(); sits = new Map(); displays = new Map(); mobs = new Map(); foxes = new Map(); ravens = new Map(); chargers = new Map();
    forced = new Set(); wolfSt = new Map(); fed = new Map(); scn = null; ringCenter = null; ringPos = new Map(); ringR = HERD_P.MIN_RING_R_M;
    pack = { turnUntil: 0, engaged: true };
    counts = { visits: 0, distracted: 0, mobs: 0, attackSucc: 0, wolfAttacks: 0 };
    raptorKills = {};
    homes = new Map(animals.filter((a) => a.speciesId === ID.GULL).map((a) => [a.id, { x: a.x, y: a.y }]));
  }

  const ecoOn = () => !ctx.ecoOn || !!ctx.ecoOn();
  // ---- movement helpers ----
  const isWater = (x, y) => { const s = ctx.sample(x, y); return !!s && s.cover === Cover.WATER; };
  function moveTo(a, m, x, y, v, dt) {
    const dx = x - a.x, dy = y - a.y, d = Math.hypot(dx, dy);
    if (d < 1e-6) { m.v = 0; return 0; }
    const s = Math.min(d, v * dt);
    const nx = a.x + (dx / d) * s, ny = a.y + (dy / d) * s;
    m.hd = Math.atan2(dy, dx);
    // Walkers stay on land: a ground animal does not step from the shore onto open water (fliers carry an altitude).
    if (!(a.alt > 0) && isWater(nx, ny) && !isWater(a.x, a.y)) { m.v = 0; return d; }
    a.x = nx; a.y = ny; m.v = v;
    return d - s;
  }
  function climb(a, target, dt, rate = 6) {
    if (a.alt === undefined && target <= 0) return;
    const cur = a.alt || 0, nxt = cur + clamp(target - cur, -rate * dt, rate * dt);
    if (nxt < 0.05 && target === 0) delete a.alt; else a.alt = nxt;
  }
  const modeOk = (m) => m.mode === 'forage' || m.mode === 'perch' || m.mode === 'relocate';
  const leavePerch = (m) => { m.mode = 'forage'; m.perchHome = null; m.hunt = null; m.target = null; };
  const toRelocate = (a, m) => { const s = perchSite(a); if (s) { m.mode = 'relocate'; m.perchGoal = s; a.state = 'transit'; } else { m.mode = 'forage'; m.home = { x: a.x, y: a.y }; } };

  /** A perch for sim.js's perch-relocation step: near the animal (gulls: their islet; ravens often near a fox), on land. */
  function perchSite(a) {
    const sid = a.speciesId;
    let anchor = sid === ID.GULL && homes.get(a.id) ? homes.get(a.id) : a, R = DEPTH.PERCH.siteR_M;
    if (sid === ID.RAVEN && rng() < 0.6) { // ravens shadow foxes (Careau 2007: they follow an egg-carrying fox)
      const fx = animals.filter((q) => q.speciesId === ID.FOX && ok(q));
      if (fx.length) { anchor = fx[Math.floor(rng() * fx.length)]; R = 45; }
    }
    if (Math.hypot(anchor.x, anchor.y) > 700) anchor = { x: anchor.x * 0.7, y: anchor.y * 0.7 }; // a corner arrival drifts toward the valley
    const [lo, hi] = ctx.bounds;
    for (let k = 0; k < 14; k++) {
      const ang = rng() * Math.PI * 2, d = Math.sqrt(rng()) * R, x = anchor.x + Math.cos(ang) * d, y = anchor.y + Math.sin(ang) * d;
      if (x < lo + 20 || x > hi - 20 || y < lo + 20 || y > hi - 20) continue;
      const s = ctx.sample(x, y);
      if (!s || s.cover === Cover.WATER) continue;
      return { x, y, alt: DEPTH.PERCH_ALT[sid] ?? 0 };
    }
    return null;
  }

  // ---- lemming phase ----
  function park() {
    const lem = animals.filter((a) => LEM.has(a.speciesId)).sort((p, q) => (p.id < q.id ? -1 : 1));
    const keepEvery = 10, away = Math.round(DEPTH.CRASH_AWAY_FRAC * keepEvery);
    lem.forEach((a, i) => {
      if (phase === LemmingPhase.CRASH && i % keepEvery < away) { a.away = true; a.crashAway = true; }
      else if (a.crashAway) { a.away = false; delete a.crashAway; }
    });
  }
  function setPhase(p) { if (p !== LemmingPhase.PEAK && p !== LemmingPhase.CRASH) return; phase = p; park(); }

  // ---- nests, eggs, display ----
  const alive = (id) => { const o = byId.get(id); return ok(o) ? o : null; };
  const nestFor = (id) => nests.get(nestOf.get(id));
  function nesterControl(a, m, dt, now) {
    const nest = nestFor(a.id);
    if (!nest || m.mode !== 'forage') return false;
    if (a.speciesId === ID.PLOVER) { // distraction display: leave the nest and lead a close predator off (nests.js distractionDisplay)
      let st = displays.get(a.id);
      if (!st || now >= st.until) {
        st = null; displays.delete(a.id);
        for (const p of animals) {
          if (!EGG.has(p.speciesId) || !ok(p) || Math.hypot(p.x - nest.x, p.y - nest.y) > NEST.DISPLAY_TRIGGER_M) continue;
          if (distractionDisplay({ x: a.x, y: a.y, nestX: nest.x, nestY: nest.y }, p).active) { st = { until: now + DEPTH.DISPLAY_MAX_S, predId: p.id }; displays.set(a.id, st); break; }
        }
      }
      if (st) {
        const p = byId.get(st.predId);
        if (p && ok(p) && Math.hypot(p.x - nest.x, p.y - nest.y) <= NEST.DISPLAY_TRIGGER_M * 2) {
          const d = distractionDisplay({ x: a.x, y: a.y, nestX: nest.x, nestY: nest.y }, p);
          a.state = 'display';
          moveTo(a, m, d.x, d.y, DEPTH.DISPLAY_V, dt);
          return true;
        }
        displays.delete(a.id);
      }
    }
    if (ctx.fearOf(a.id) >= DEPTH.ALERT_F) return false; // a frightened parent leaves the nest: the exposed eggs are the cost of fear
    let st = sits.get(a.id);
    if (!st) { st = { on: true, until: now + lerp(DEPTH.SIT_S, rng()) }; sits.set(a.id, st); }
    if (now >= st.until) {
      st.on = !st.on;
      const att = nestAttendance(phase);
      st.until = now + (st.on ? lerp(DEPTH.SIT_S, rng()) : (lerp(DEPTH.SIT_S, rng()) * (1 - att)) / att);
      if (!st.on) m.home = { x: nest.x, y: nest.y };
    }
    if (!st.on) return false; // an off-nest bout: ordinary foraging, tethered to the nest
    const left = moveTo(a, m, nest.x, nest.y, ctx.speedOf(a.speciesId)[1] || 1, dt);
    if (left > 0.3) { a.state = 'forage'; return true; }
    a.x = nest.x; a.y = nest.y; m.v = 0; a.state = 'incubate';
    return true;
  }

  function chooseNest(a, now, st) {
    const sid = a.speciesId, c = []; let tot = 0;
    for (const n of nests.nests()) {
      const o = byId.get(n.ownerId);
      if (!o || o.away || !nests.isActive(n.id) || (st.cool.get(n.id) ?? 0) > now) continue;
      const w = nests.targetWeight(n.id, sid, phase) / (1 + Math.hypot(n.x - a.x, n.y - a.y) / DEPTH.DIST_SCALE_M);
      if (w > 0) { c.push([n, w]); tot += w; }
    }
    if (!c.length) return null;
    let u = rng() * tot;
    for (const [n, w] of c) { u -= w; if (u <= 0) return n; }
    return c[c.length - 1][0];
  }

  const logEgg = (a, n, now) => ctx.logEco({ t: now, kind: 'egg', predator: a.speciesId, prey: n.speciesId, predatorId: a.id, preyId: n.ownerId, eggsLeft: n.eggs });
  function afterRaid(a, m, st, now) {
    st.nestId = null; st.phase = 'idle'; st.force = false;
    st.next = now + lerp(DEPTH.VISIT_EVERY_S, rng());
    if (AIRSP.has(a.speciesId)) toRelocate(a, m); else { m.mode = 'forage'; m.home = { x: a.x, y: a.y }; }
  }

  function raidControl(a, m, dt, now, busy) {
    const sid = a.speciesId;
    let st = raiders.get(a.id);
    if (!st) { st = { nestId: null, phase: 'idle', next: now + lerp(DEPTH.VISIT_EVERY_S, rng()), cool: new Map(), until: 0, force: false }; raiders.set(a.id, st); }
    const f = ctx.fearOf(a.id), air = AIRSP.has(sid);
    if (!st.nestId) {
      if (busy || !modeOk(m) || (!st.force && (f >= DEPTH.HUNT_MAX_F || now < st.next))) return false;
      if (!st.force && rng() >= eggVisitWeight(sid, phase)) { st.next = now + lerp(DEPTH.VISIT_EVERY_S, rng()); return false; }
      const n = chooseNest(a, now, st);
      if (!n) { st.next = now + lerp(DEPTH.VISIT_EVERY_S, rng()); st.force = false; return false; }
      st.nestId = n.id; st.phase = 'go'; counts.visits++;
      if (air) leavePerch(m);
    }
    const nest = nests.get(st.nestId), owner = nest && byId.get(nest.ownerId);
    if (!nest || !nests.isActive(nest.id) || (!st.force && f >= DEPTH.HUNT_MAX_F) || m.mode === 'flee' || m.mode === 'hidden') { st.nestId = null; st.phase = 'idle'; st.next = now + lerp(DEPTH.VISIT_EVERY_S, rng()); return false; }
    const v = ctx.speedOf(sid)[1] || 2;
    if (st.phase === 'hit') {
      a.state = air ? 'transit' : 'hunt'; m.v = 0;
      if (now >= st.until) afterRaid(a, m, st, now);
      return true;
    }
    // the parent notices a predator closing on its nest (a detection roll, as detectHunters does for a stalking hunter)
    if (ok(owner) && !st.force) {
      const range = air ? DEPTH.DETECT_R_M.air : DEPTH.DETECT_R_M.ground;
      if (Math.hypot(owner.x - a.x, owner.y - a.y) <= range && rng() < 1 - Math.exp(-DEPTH.DETECT_RATE * dt)) ctx.detect(owner, a, now);
    }
    let gx = nest.x, gy = nest.y;
    if (st.phase === 'go' && owner && displays.has(owner.id) && ok(owner)) { // the plover's display draws the predator after the parent, and off the nest
      st.phase = 'follow'; st.until = now + DEPTH.DISTRACT_S; st.cool.set(nest.id, now + DEPTH.NEST_COOLDOWN_S); counts.distracted++;
    }
    if (st.phase === 'follow') {
      if (now >= st.until || !ok(owner)) { st.nestId = null; st.phase = 'idle'; st.force = false; st.next = now + lerp(DEPTH.VISIT_EVERY_S, rng()); if (air) toRelocate(a, m); return false; }
      gx = owner.x; gy = owner.y;
    }
    const d = Math.hypot(gx - a.x, gy - a.y);
    a.state = air ? 'transit' : d < 30 ? 'stalk' : 'forage';
    if (air) climb(a, d < 25 ? 1 : (FLY_ALT[sid]?.[0] ?? 8), dt, 8);
    if (st.phase === 'follow' || d > DEPTH.HIT_M) { moveTo(a, m, gx, gy, v, dt); return true; }
    // at the nest: one attack, success by the parent's distance (nests.js attackSuccess, Bêty 2002)
    const res = nests.attempt(nest.id, sid, rng);
    st.phase = 'hit'; st.until = now + DEPTH.HIT_HOLD_S; st.force = false;
    if (res.success) {
      counts.attackSucc++;
      logEgg(a, nest, now);
      if (sid === ID.FOX) { fed.set(a.id, now); if (rng() < DEPTH.CACHE_EGG_P) makeCache(a, 'egg', now); }
    }
    return true;
  }

  // ---- caches ----
  function makeCache(fox, item, now) {
    const ang0 = rng() * Math.PI * 2; // the one draw: a cache already on land at this angle keeps the identical rng stream
    let cx = fox.x, cy = fox.y; // no land point within reach: cache at the fox
    for (let k = 0; k < 8; k++) { // rotate in fixed 45-degree steps to the first land point (a cache in the lake could not be reached)
      const ang = ang0 + (k * Math.PI) / 4, x = fox.x + Math.cos(ang) * DEPTH.CACHE_OFFSET_M, y = fox.y + Math.sin(ang) * DEPTH.CACHE_OFFSET_M;
      if (!isWater(x, y)) { cx = x; cy = y; break; }
    }
    const c = caches.cache(fox.id, cx, cy, item, now);
    c.retrieveAt = now + lerp(DEPTH.RETURN_S, rng());
    fox.state = 'cache';
    ctx.logEco({ t: now, kind: 'cache', action: 'stored', item, predator: fox.speciesId, prey: item, predatorId: fox.id, x: c.x, y: c.y });
  }
  /** sim.js calls this from its kill path: a fox lemming kill while sated is cached; raptor surface kills are counted. */
  function onKill(pred, prey, now) {
    if (SURFACE_RAPTORS.has(pred.speciesId)) raptorKills[pred.speciesId] = (raptorKills[pred.speciesId] || 0) + 1;
    if (pred.speciesId !== ID.FOX) return;
    const sated = now - (fed.get(pred.id) ?? -Infinity) <= DEPTH.SATED_S;
    fed.set(pred.id, now);
    if (LEM.has(prey.speciesId) && sated && rng() < DEPTH.CACHE_LEMMING_P) makeCache(pred, 'lemming', now);
  }
  function handleCacheEvents(evs, now) {
    for (const e of evs) {
      if (e.type === 'raid') {
        const r = byId.get(e.ravenId);
        ctx.logEco({ t: now, kind: 'raid', predator: ID.RAVEN, prey: e.item, item: e.item, predatorId: e.ravenId, preyId: e.cache.foxId, secondsAfterFoxLeft: e.secondsAfterFoxLeft });
        ravens.delete(e.ravenId);
        if (r) r.state = 'cache';
      } else if (e.type === 'charge') {
        chargers.set(e.cache.foxId, { until: now + DEPTH.CHARGE_S, ravenId: e.ravenId });
      } else if (e.type === 'recovered') {
        ctx.logEco({ t: now, kind: 'cache', action: 'recovered', item: e.cache.item, predator: ID.FOX, prey: e.cache.item, predatorId: e.foxId });
      }
    }
  }
  function foxCacheControl(a, m, dt, now) {
    const ch = chargers.get(a.id);
    if (ch && now < ch.until) {
      const r = byId.get(ch.ravenId);
      if (ok(r)) { a.state = 'charge'; moveTo(a, m, r.x, r.y, ctx.speedOf(ID.FOX)[2] || 8, dt); return true; }
    }
    if (m.mode !== 'forage' || ctx.fearOf(a.id) >= DEPTH.HUNT_MAX_F) return false;
    const c = caches.stored().find((q) => q.foxId === a.id && now >= (q.retrieveAt ?? Infinity));
    if (!c) return false;
    c.foxLeft = true; // a fox that never walked LEAVE_M off still recovers its cache (it froze on the spot before 1.14.0)
    const left = moveTo(a, m, c.x, c.y, ctx.speedOf(ID.FOX)[1] || 2, dt); // the fox returns for its cache (caches.step counts the recovery)
    if (left > 0 && m.v === 0) return false; // water blocks the leg (moveTo did not move): the sim's normal behaviour runs this tick, not a fox held at the shore
    a.state = 'forage';
    return true;
  }
  function ravenCacheControl(a, m, dt, now) {
    if (scn && scn.raven === a.id && scn.ravenTo) { // scenario flight in
      a.state = 'transit'; climb(a, FLY_ALT[ID.RAVEN][0], dt, 8);
      if (moveTo(a, m, scn.ravenTo[0], scn.ravenTo[1], SCRIPT.ravenIn.speed, dt) <= 5) scn.ravenTo = null;
      return true;
    }
    const st = ravens.get(a.id);
    if (!modeOk(m) && !st) return false;
    let tgt = null, bd = Infinity;
    for (const c of caches.stored()) {
      if (!c.seenBy.has(a.id) || (c.deterredUntil.get(a.id) ?? -Infinity) > now) continue;
      const d = Math.hypot(c.x - a.x, c.y - a.y);
      if (d < bd) { bd = d; tgt = c; }
    }
    if (!tgt) { if (st) { ravens.delete(a.id); toRelocate(a, m); } return false; }
    if (!st) { ravens.set(a.id, { cacheId: tgt.id }); leavePerch(m); }
    const fox = byId.get(tgt.foxId), guarded = fox && ok(fox) && Math.hypot(fox.x - tgt.x, fox.y - tgt.y) <= CACHE.GUARD_M;
    a.state = 'transit';
    climb(a, bd < 25 ? 1.5 : FLY_ALT[ID.RAVEN][0], dt, 8);
    if (guarded && bd <= 14) { m.v = 0; return true; } // stands off while the fox is at the cache
    moveTo(a, m, tgt.x, tgt.y, ctx.speedOf(ID.RAVEN)[1] || 9, dt);
    return true;
  }

  // ---- gull mobbing ----
  function gullControl(a, m, dt, now, busy) {
    const home = homes.get(a.id);
    if (!home || busy) return false;
    let st = mobs.get(a.id);
    if (st && st.target) {
      const t = byId.get(st.target);
      if (!ok(t) || now >= st.until) { mobs.set(a.id, { target: null, next: now + DEPTH.MOB_GAP_S }); toRelocate(a, m); if (m.mode === 'relocate') m.perchGoal = { x: home.x, y: home.y, alt: 0 }; return false; }
      a.state = 'mob'; climb(a, 2, dt, 10);
      const left = moveTo(a, m, t.x, t.y, ctx.speedOf(ID.GULL)[1] || 10, dt);
      if (left < 5 && now - st.hitAt >= 2) { st.hitAt = now; ctx.raiseFear(t.id, DEPTH.MOB_FEAR); }
      return true;
    }
    if (!st) { st = { target: null, next: 0 }; mobs.set(a.id, st); }
    if (now < st.next || !modeOk(m) || ctx.fearOf(a.id) >= DEPTH.ALERT_F || raiders.get(a.id)?.nestId) return false;
    let best = null, bd = DEPTH.MOB_R_M;
    for (const p of animals) {
      if (!DEPTH.MOB_TARGETS.includes(p.speciesId) || !ok(p)) continue;
      const d = Math.hypot(p.x - home.x, p.y - home.y);
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) { st.next = now + 2; return false; }
    leavePerch(m);
    mobs.set(a.id, { target: best.id, until: now + DEPTH.MOB_S, hitAt: -Infinity, next: 0 });
    counts.mobs++;
    ctx.logEco({ t: now, kind: 'mob', predator: best.speciesId, prey: ID.GULL, predatorId: best.id, preyId: a.id, n: 1 });
    return true;
  }

  // ---- muskox and wolves ----
  const centroid = (ms) => ({ x: ms.reduce((s, q) => s + q.x, 0) / ms.length, y: ms.reduce((s, q) => s + q.y, 0) / ms.length });
  const muskox = () => animals.filter((q) => q.speciesId === ID.MUSKOX && ok(q));
  const wolves = () => animals.filter((q) => q.speciesId === ID.WOLF && ok(q));
  function herdTick(now, dt) {
    const ms = muskox(), ws = wolves();
    const r = herd.step({ members: ms, wolves: ws, dt });
    if (r.state === 'spread' || !ms.length) { ringCenter = null; ringPos = new Map(); }
    else {
      if (!ringCenter) ringCenter = centroid(ms);
      ringPos = new Map(ringPositions(ringCenter, ms).map((p) => [p.id, p]));
      ringR = Math.max(HERD_P.MIN_RING_R_M, (Math.max(ms.filter((q) => !q.calf).length, 1) * HERD_P.SPACING_M) / (2 * Math.PI));
    }
    if (r.gaveUp && pack.turnUntil <= now && now >= (pack.lastTurn ?? -Infinity) + DEPTH.WOLF.TURN_AWAY_S) { pack.turnUntil = now + DEPTH.WOLF.TURN_AWAY_S; pack.lastTurn = now; }
  }
  function muskoxControl(a, m, dt) {
    const state = herd.state(), p = ringPos.get(a.id);
    if (state === 'spread' || !p) return false;
    if (m.mode === 'flee' || m.mode === 'hidden' || m.mode === 'coast' || m.mode === 'rest' || m.mode === 'rise') m.mode = 'forage';
    const left = moveTo(a, m, p.x, p.y, state === 'ring' ? DEPTH.RING_V : DEPTH.BUNCH_V, dt);
    if (left < 0.4) { m.hd = p.heading; m.v = 0; }
    a.state = 'ring';
    return true;
  }
  function wolfControl(a, m, dt, now) {
    if (m.mode !== 'forage' || ctx.fearOf(a.id) >= DEPTH.HUNT_MAX_F) return false;
    const ms = muskox(), W = DEPTH.WOLF, v = ctx.speedOf(ID.WOLF);
    let st = wolfSt.get(a.id);
    if (!st) { st = { nextAtk: now + 5 + rng() * W.ATTACK_EVERY_S, idx: wolfSt.size }; wolfSt.set(a.id, st); }
    if (now < pack.turnUntil || !ms.length) { // gave up on a held ring (wolfGiveUp): turn to the hares; sim.js hunts them once one is in range
      if (now >= pack.turnUntil) return false;
      let h = null, hd = Infinity;
      for (const q of animals) if (q.speciesId === ID.HARE && !q.taken && !q.away) { const d = dist(a, q); if (d < hd) { hd = d; h = q; } }
      if (!h && ms.length) { // no hare to turn to: the pack moves off the herd instead of loitering beside the ring (the ring then held to the end of the run)
        const c = centroid(ms), dx = a.x - c.x, dy = a.y - c.y, d = Math.hypot(dx, dy) || 1;
        a.state = 'forage'; const [lo, hi] = ctx.bounds; moveTo(a, m, clamp(a.x + (dx / d) * 50, lo + 20, hi - 20), clamp(a.y + (dy / d) * 50, lo + 20, hi - 20), v[1], dt);
        return true;
      }
      if (!h || hd <= W.HARE_SEEK_M) { m.nextHuntAt = Math.min(m.nextHuntAt, now); return false; }
      a.state = 'forage'; moveTo(a, m, h.x, h.y, v[1], dt);
      return true;
    }
    const state = herd.state(), c = ringCenter || centroid(ms);
    let near = Infinity; for (const q of ms) near = Math.min(near, dist(a, q));
    if (state === 'spread') { // closing on the herd: a trot, then a charge inside detection range
      a.state = near > W.CHARGE_FROM_M ? 'forage' : 'hunt';
      moveTo(a, m, c.x, c.y, near > W.CHARGE_FROM_M ? v[1] : v[2], dt);
      return true;
    }
    const ws = wolves(), k = Math.max(0, ws.findIndex((q) => q.id === a.id)), th = (2 * Math.PI * k) / Math.max(ws.length, 1);
    const R = ringR + W.STATION_M, sx = c.x + Math.cos(th) * R, sy = c.y + Math.sin(th) * R;
    a.state = 'hunt';
    const left = moveTo(a, m, sx, sy, v[2] * 0.6, dt);
    if (left < 6 && now >= st.nextAtk) {
      st.nextAtk = now + W.ATTACK_EVERY_S * (0.7 + 0.6 * rng());
      const calves = ms.filter((q) => q.calf);
      if (calves.length) { // wolves focus on calves (Mech 2007); adults are not taken
        const t = calves[Math.floor(rng() * calves.length)];
        counts.wolfAttacks++;
        const res = herd.attack(t, rng);
        if (res.success) ctx.take(a, t, null); else ctx.escape(a, t, 'herd');
      }
    }
    return true;
  }

  // ---- entry points ----
  function controls(a, m, dt, now, busy) {
    const sid = a.speciesId;
    if (!m) return false;
    const eco = ecoOn(); // ecology off (the pre-Upgrade-2 model): no egg raids, cache raids or wolf attacks; fear responses (mobbing, the ring) stay
    if (sid === ID.GULL && gullControl(a, m, dt, now, busy)) return true;
    if (eco && EGG.has(sid) && raidControl(a, m, dt, now, busy)) return true;
    if (eco && sid === ID.RAVEN && ravenCacheControl(a, m, dt, now)) return true;
    if (eco && sid === ID.FOX && foxCacheControl(a, m, dt, now)) return true;
    if (sid === ID.WOLF) return eco ? wolfControl(a, m, dt, now) : false;
    if (sid === ID.MUSKOX) return muskoxControl(a, m, dt);
    if (NEST_SP.has(sid)) return nesterControl(a, m, dt, now);
    return false;
  }

  function step(now, dt) {
    lastNow = now;
    for (const id of forced) { const q = byId.get(id); if (q) q.away = false; }
    if (phase === LemmingPhase.CRASH) for (const q of animals) if (q.crashAway && !q.taken) q.away = true;
    for (const n of nests.nests()) { const o = byId.get(n.ownerId); if (!ok(o)) nests.update(n.id, null, null); else nests.update(n.id, o.x, o.y); }
    if (ecoOn()) handleCacheEvents(caches.step({ animals, now, dt }), now);
    herdTick(now, dt);
  }

  function reset() {
    rng = mulberry32(ctx.seed + 3);
    build();
    park();
  }

  // ---- scenarios (arcticOnly; positions from terrain SCRIPT, all illustrative) ----
  function find(sid, pred = () => true) { return animals.find((q) => q.speciesId === sid && !q.taken && pred(q)); }
  function scenario(name, h) {
    const meta = ctx.meta;
    if (name === 'wolf-muskox') {
      const ws = animals.filter((q) => q.speciesId === ID.WOLF);
      if (!ws.length || !muskox().length) return false;
      ws.forEach((q, i) => { q.x = SCRIPT.wolvesIn.from[0] + i * 6; q.y = SCRIPT.wolvesIn.from[1] + (i % 2) * 5; });
      pack.turnUntil = 0;
      return true;
    }
    if (name === 'lemming-crash') {
      setPhase(LemmingPhase.CRASH);
      const col = gooseColony(), fox = find(ID.FOX), pj = animals.filter((q) => q.speciesId === ID.PJAEGER);
      if (!fox) return false;
      fox.x = col.x + 90; fox.y = col.y; forced.add(fox.id);
      pj.forEach((q, i) => { q.x = col.x - 60 + i * 40; q.y = col.y + 80; q.alt = DEPTH.PERCH_ALT[ID.PJAEGER] + 5; q.away = false; forced.add(q.id); const mq = meta(q); if (mq) leavePerch(mq); });
      for (const q of [fox, ...pj]) raiders.set(q.id, { nestId: null, phase: 'idle', next: 0, cool: new Map(), until: 0, force: true });
      return true;
    }
    if (name === 'raven-cache') {
      const fox = find(ID.FOX), rv = find(ID.RAVEN);
      if (!fox || !rv) return false;
      const [tx, ty] = SCRIPT.ravenIn.to;
      fox.x = tx; fox.y = ty; fox.state = 'forage';
      const c = caches.cache(fox.id, tx + 3, ty, 'egg', lastNow);
      c.retrieveAt = lastNow + 600;
      ctx.logEco({ t: lastNow, kind: 'cache', action: 'stored', item: 'egg', predator: ID.FOX, prey: 'egg', predatorId: fox.id, x: c.x, y: c.y });
      const fm = meta(fox); if (fm) { fm.mode = 'forage'; fm.home = { x: tx, y: ty }; }
      scn = { raven: rv.id, ravenTo: SCRIPT.ravenIn.to };
      rv.x = SCRIPT.ravenIn.from[0]; rv.y = SCRIPT.ravenIn.from[1]; rv.alt = SCRIPT.ravenIn.alt[0];
      const rm = meta(rv); if (rm) leavePerch(rm);
      fox.x = tx + 30; fox.y = ty + 30; // the fox has walked off, so the cache is unguarded when the raven arrives
      return true;
    }
    if (name === 'plover-display') {
      const pl = animals.find((q) => q.speciesId === ID.PLOVER), fox = find(ID.FOX);
      const nest = pl && nestFor(pl.id);
      if (!nest || !fox) return false;
      pl.away = false; forced.add(pl.id);
      const ang = Math.atan2(nest.y, nest.x) + Math.PI; // approach from the side of the origin
      fox.x = nest.x + Math.cos(ang) * 150; fox.y = nest.y + Math.sin(ang) * 150; forced.add(fox.id);
      raiders.set(fox.id, { nestId: nest.id, phase: 'go', next: 0, cool: new Map(), until: 0, force: true });
      const fm = meta(fox); if (fm) { fm.mode = 'forage'; fm.hunt = null; }
      return true;
    }
    return false;
  }

  const sum = (o) => Object.values(o).reduce((s, v) => s + v, 0);
  function stats() {
    const ns = nests.nests();
    return {
      phase, eggsLost: nests.eggsLost(), eggsLostTotal: nests.eggsLostTotal(), eggAttacks: nests.attacks(), nestsActive: ns.filter((n) => nests.isActive(n.id) && !byId.get(n.ownerId)?.away).length, nestsTotal: ns.length,
      nestsEmptied: ns.filter((n) => !nests.isActive(n.id)).length, visits: counts.visits, distracted: counts.distracted, mobs: counts.mobs,
      caches: { ...caches.counters(), stored: caches.stored().length, byItem: caches.byItem() },
      herd: { state: herd.state(), ...herd.counters(), gaveUp: herd.gaveUp(), wolfAttacks: counts.wolfAttacks },
      raptorKills: { ...raptorKills }, raptorKillsTotal: sum(raptorKills),
    };
  }

  /** Live picture for the 2-D map: nests (active or emptied), stored caches and the muskox ring (null when the herd is spread). */
  function mapState() {
    return {
      nests: nests.nests().map((n) => ({ x: n.x, y: n.y, active: nests.isActive(n.id), speciesId: n.speciesId, away: !!byId.get(n.ownerId)?.away })),
      caches: caches.stored().map((c) => ({ x: c.x, y: c.y, item: c.item })),
      ring: ringCenter ? { x: ringCenter.x, y: ringCenter.y, r: ringR, state: herd.state() } : null,
    };
  }

  reset();
  return {
    reset, step, mapState, controls, scenario, stats, setPhase, phase: () => phase, perchSite, onKill,
    nests: () => nests, caches: () => caches, herd: () => herd, ringCenter: () => ringCenter, ringRadius: () => ringR, displays: () => displays,
  };
}
