// Amazon biome depth pass wiring (docs/AMAZON-PLAN.md section 12, mechanics 1-7). The sim-facing layer over the pure modules alarmclass.js, troop.js,
// swarm.js and falsealarm.js: alarm classes and the responses they release, mobbing of a found boa or resting ocelot, the mixed troop's cohesion and
// split heights, the army-ant swarm as a moving food patch with followers, false alarms and trust, the free hunters' helpers and the five scenarios.
// No DOM. sim.js calls it only when ARBOREAL. All randomness comes from the module's own seeded rng, so the sim's stream is untouched.
// Every magnitude here is illustrative (the pure modules cite what is cited).
import { ID, PERCH_ALT, THREAT_CLASS, MIXED_TROOP, ANT_FOLLOWERS, MOBBERS } from './ids.js';
import { callFor, responseTo, isCorrectResponse, mobBouts, GROUND_SPECIES } from './alarmclass.js';
import { createTroop, partnerTrust, TROOP } from './troop.js';
import { createSwarm, peccaryBeaterBonus, herdAttraction, FOLLOW_WEIGHT, SWARM } from './swarm.js';
import { createTrustLedger, scaleResponse, FALSE_ALARM } from './falsealarm.js';
import { swarmStart, SCRIPT, tamarinRange, sample as terrainSample } from './terrain.js';
import { mulberry32, Cover } from '../contracts.js';
import { FEAR_DEFAULTS } from '../fear.js';

/** Species that hunt from a perch like the bicolored hawk (sim.js hawkLoaf, hawkPerchStep). */
export const PERCH_HUNTERS = Object.freeze([ID.HAWK, ID.FOREST_FALCON, ID.HARPY]);
/** Ground stalker (free-runs on the floor), and the sit-and-wait snake (never leaves its site). */
export const GROUND_STALKERS = Object.freeze([ID.OCELOT]);
export const SIT_AND_WAIT = Object.freeze([ID.BOA]);

export const DEPTH = Object.freeze({
  ALT_HOLD_S: 45, // illustrative: a height change after an alarm is held this long, then the animal drifts back to its usual height
  RESP_COOLDOWN_S: 4, // illustrative: one response per receiver per this long
  FIND_M: 10, // illustrative: a mobber this close (horizontal) to a stationary boa or resting ocelot finds it
  FIND_DZ_M: 8, // illustrative: ... and within this height difference
  FIND_AGAIN_S: 20, // illustrative: a found threat is announced again this often while it stays
  MOB_GAP_S: 30, // illustrative: pause between the bouts of one threat (alarmclass.js mobBouts)
  FALSE_OPP_S: 45, // illustrative: one false-alarm opportunity per caller per this long (a flush of prey worth stealing)
  COMPETE_M: 12, // illustrative: a caller competes for prey when a feeding insectivore flock-mate or follower is within this
  FALSE_FORCE_S: 7, // illustrative: the false-alarm scenario's caller cheats this often
  FALSE_THREAT: ID.HAWK, // the predator a false alarm names
  FOLLOW_EVERY_S: 2, // illustrative: followers re-centre on the swarm this often
  FOLLOW_SCATTER_M: 4, // illustrative
  FOLLOW_HOME_R_M: 8, // illustrative: swarm followers shrink their range to this (Willson 2004, direction)
  FOLLOW_TRAVEL_M: 8, // illustrative: a follower farther than this from its spot at the front returns at travel speed (was 20 m; with the cover dive it left followers idling 12-20 m off the front, outside the flushed food)
  FOLLOW_COVER_M: 12, // illustrative: a fleeing follower drops into the understory this far from where it took flight, so it stays with the swarm (the mapped logs and root mats lie 30-100 m apart)
  FOLLOW_MIN_ATTR: 0.02, // illustrative: below this attraction a species ignores the swarm
  TROOP_EVERY_S: 2, // illustrative: cohesion check
  STALK_RETRY_S: 5, // illustrative: with no reachable prey found, look again this soon
  STALK_REPICK_S: 90, // illustrative: the ocelot re-picks its goal this often
  STALK_ARRIVE_M: 20, // illustrative: the ocelot slows to a stalk this near its goal
  REACH_ALT_M: 4, // illustrative: a ground hunter reaches prey up to this high
  BOA_REACH_M: 2, // illustrative: the boa strikes only prey this close; mobbers keep 2-3 m away (Dolotovskaya 2019)
  BOA_REACH_DZ_M: 4, // illustrative
  PERCH_NEAR_M: 18, // illustrative: a harpy or falcon perch lies within this of its target group or the swarm front
  TRAIL_EVERY_S: 15, TRAIL_N: 60, // the swarm front's recent positions, for the map
  FEED_SAMPLE_S: 5, // illustrative: follower food sampling cadence
  SWARM_NEAR_M: 25, // a follower within this of the front counts as at the swarm
});

const hypot = Math.hypot;

export function createAmazonDepth(ctx) {
  const { animals, getMeta, fear, seed, setAlt, fearMap, emitAlarm, logEco, startScript } = ctx;
  let classesOn = true, falseOn = true, followOn = ctx.follow !== false;
  let rng, swarm, ledger, troop, counts, inited, mobs, nextOpp, force, nextRespAt, trail, trailAt, fedAt, troopAt, followAt, findAt, falseNow, falseUntil, byIdCache, scenarioName;
  const meta = (id) => getMeta().get(id);
  const byId = (id) => {
    if (!byIdCache || byIdCache.size !== animals.length) byIdCache = new Map(animals.map((a) => [a.id, a]));
    return byIdCache.get(id);
  };
  const living = (sid) => animals.filter((a) => a.speciesId === sid && !a.taken);
  const centroid = (list) => (list.length ? { x: list.reduce((s, a) => s + a.x, 0) / list.length, y: list.reduce((s, a) => s + a.y, 0) / list.length } : null);

  let titiRestore = null; // titi-boa: { at, list: [{ id, home, homeR }] } to put back when the scenario's pull to the boa ends
  const TITI_BOA_HOLD_S = 180; // illustrative: how long the scenario holds the titi group at the boa before their own ranges return
  let herdC = null; // live peccary herd centroid (cleared on reset, so a reset replays the run exactly)
  function reset() {
    rng = mulberry32(seed);
    herdC = null; titiRestore = null;
    const st = swarmStart();
    swarm = createSwarm({ start: { x: st.x, y: st.y }, heading: st.heading, seed: seed + 3 });
    ledger = createTrustLedger({ seed: seed + 5 });
    const members = animals.filter((a) => a.groupId === 'tamarin-0' && MIXED_TROOP.includes(a.speciesId)).map((a) => ({ id: a.id, speciesId: a.speciesId }));
    troop = createTroop({ members, seed: seed + 7 });
    counts = {
      alarms: { aerial: 0, terrestrial: 0, snake: 0, generic: 0 }, // by the class of the call that was given
      responses: { correct: 0, wrong: 0 }, byClass: { aerial: { correct: 0, wrong: 0 }, terrestrial: { correct: 0, wrong: 0 }, snake: { correct: 0, wrong: 0 } },
      mobsStarted: 0, mobEpisodes: 0, finds: 0,
      falseGiven: 0, falseHeard: 0, falseIgnored: 0, realAlarms: 0, stolen: 0, falseBy: {},
      fedSum: 0, fedN: 0, nearSum: 0, nearN: 0,
    };
    inited = false; mobs = new Map(); nextOpp = new Map(); force = null; nextRespAt = new Map();
    trail = []; trailAt = -Infinity; fedAt = 0; troopAt = 0; followAt = 0; findAt = 0; falseNow = null; falseUntil = -Infinity; byIdCache = null; scenarioName = null;
  }
  reset();

  // ---------- the sim's food layer, with the swarm and peccary herds beating arthropods out ----------
  const bonusAt = (x, y) => swarm.foodBonusAt(x, y) + (herdC ? peccaryBeaterBonus(herdC, x, y) : 0);
  function wrapFood(food) {
    return {
      cell: food.cell, n: food.n, reset: () => food.reset(), mean: (t) => food.mean(t),
      get: (x, y, t) => Math.min(1, food.get(x, y, t) + bonusAt(x, y)),
      eat: (x, y, w, dt, t) => Math.min(1, food.eat(x, y, w, dt, t) + bonusAt(x, y)), // the flushed bonus is not eaten down: the front keeps flushing
    };
  }

  // ---------- first-step setup (meta exists only once the sim has run initMeta) ----------
  function init() {
    inited = true;
    for (const a of animals) { const m = meta(a.id); if (m && m.cruiseAlt !== undefined) m.baseAlt = m.cruiseAlt; }
    for (const mem of troop.members) { // the emperors sit high, the saddlebacks low (Peres 1993 vertical split, via the moustached tamarin)
      const m = meta(mem.id), h = troop.heightFor(mem.id);
      if (m && h !== undefined) { m.baseAlt = h; m.cruiseAlt = h; }
    }
  }

  // ---------- animal-level hook (called every update for ARBOREAL) ----------
  /** Restores a held height after ALT_HOLD_S and, outside foraging (where sim.js already climbs), moves toward the current target height. */
  function animalStep(a, m, dt, now) {
    if (!inited) init();
    if (m.altUntil && now >= m.altUntil) { m.altUntil = 0; m.cruiseAlt = m.baseAlt; }
    if (m.mobUntil && now >= m.mobUntil) { m.mobUntil = 0; m.mobAt = null; if (m.baseAlt !== undefined && !m.altUntil) m.cruiseAlt = m.baseAlt; }
    if (m.cruiseAlt !== undefined && m.mode !== 'forage' && m.mode !== 'perch' && m.mode !== 'hunt' && m.mode !== 'chase' && m.mode !== 'relocate' && m.mode !== 'return' && !m.script && a.alt !== undefined && Math.abs(a.alt - m.cruiseAlt) > 0.02) setAlt(a, m.cruiseAlt, dt, 6);
  }

  // ---------- threats ----------
  const stationaryThreat = (t) => {
    if (SIT_AND_WAIT.includes(t.speciesId)) return true;
    const m = meta(t.id);
    return !!m && !m.script && m.mode === 'rest';
  };
  function nearestOf(speciesId, x, y, within = 200) {
    let best = null, bd = within;
    for (const a of animals) {
      if (a.speciesId !== speciesId || a.taken) continue;
      const d = hypot(a.x - x, a.y - y);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  // ---------- mobbing ----------
  function threatInfo(t, now) {
    let ti = mobs.get(t.id);
    if (!ti) { ti = { bouts: mobBouts(t.speciesId, rng), idx: 0, until: 0, nextAt: 0, foundAt: -Infinity, n: 0 }; mobs.set(t.id, ti); }
    void now;
    return ti;
  }
  function startMob(b, m, t, now, distM) {
    if (!m || m.script || (m.mode !== 'forage' && m.mode !== 'rest' && m.mode !== 'rise')) return false;
    const ti = threatInfo(t, now);
    if (ti.until <= now) { // no bout on: start the next one, if any are left and the pause has passed
      if (ti.idx >= ti.bouts.length || now < ti.nextAt) return false;
      ti.until = now + ti.bouts[ti.idx++]; ti.nextAt = ti.until + DEPTH.MOB_GAP_S; ti.n = 0; ti.key = counts.mobEpisodes++;
    }
    if (m.mobLogKey === `${t.id}:${ti.key}`) { m.mobUntil = ti.until; return true; } // already in this bout
    m.mode = 'forage'; m.mobAt = { x: t.x, y: t.y, alt: t.alt || 0 }; m.mobDist = distM; m.mobUntil = ti.until; m.mobLogKey = `${t.id}:${ti.key}`;
    ti.n++; counts.mobsStarted++;
    logEco({ t: now, kind: 'mob', predator: t.speciesId, prey: b.speciesId, predatorId: t.id, preyId: b.id, n: ti.n, amz: true, bout: ti.idx });
    return true;
  }

  /** A found boa or resting ocelot: the nearest mobber within FIND_M announces it and mobs; the group answers the call. */
  function findStep(now) {
    for (const t of animals) {
      if (t.taken || (t.speciesId !== ID.BOA && t.speciesId !== ID.OCELOT)) continue;
      if (!stationaryThreat(t)) continue;
      const ti = threatInfo(t, now);
      if (now - ti.foundAt < DEPTH.FIND_AGAIN_S) continue;
      let finder = null, fd = DEPTH.FIND_M;
      for (const b of animals) {
        if (b.taken || !MOBBERS.includes(b.speciesId) || b.speciesId === ID.PECCARY) continue; // the primates find it (peccaries answer the call)
        const mb = meta(b.id);
        if (!mb || mb.script || mb.mode !== 'forage' || fear.fear(b.id) > FEAR_DEFAULTS.fleeThreshold * 0.8) continue;
        if (Math.abs((b.alt || 0) - (t.alt || 0)) > DEPTH.FIND_DZ_M) continue;
        const d = hypot(b.x - t.x, b.y - t.y);
        if (d < fd) { fd = d; finder = b; }
      }
      if (!finder) continue;
      ti.foundAt = now; counts.finds++;
      emitAlarm(finder.id, t.speciesId); // onAlarm below releases the group's responses
      startMob(finder, meta(finder.id), t, now, 2.5);
    }
  }

  // ---------- the alarm: class, receivers, responses ----------
  function setAltTarget(b, m, dz, now) {
    if (m.baseAlt === undefined || GROUND_SPECIES.includes(b.speciesId) || m.script || !(PERCH_ALT[b.speciesId] && PERCH_ALT[b.speciesId][1] > 0)) return;
    const base = m.baseAlt;
    m.cruiseAlt = dz < 0 ? Math.max(Math.min(base, 1), base + dz) : Math.min(base + dz, 45);
    m.altUntil = now + DEPTH.ALT_HOLD_S;
  }

  function onAlarm(ev) {
    const caller = byId(ev.callerId);
    const threatCls = THREAT_CLASS[ev.threatId];
    if (!caller || !threatCls) return;
    const now = fear.time(), t0 = ev.t ?? now;
    // A false alarm's relays (a nunbird or shrike that heard it and called on) are no more real than the original: no such predator is near.
    const real = falseNow !== ev.callerId && !(t0 < falseUntil && ev.threatId === DEPTH.FALSE_THREAT && !nearestOf(ev.threatId, caller.x, caller.y, 250));
    const call = callFor(caller.speciesId, ev.threatId, { classesOn });
    counts.alarms[call.cls] = (counts.alarms[call.cls] || 0) + 1;
    if (real) counts.realAlarms++;
    let trust = 1;
    if (falseOn) { trust = ledger.trust(ev.callerId, t0); ledger.recordAlarm(ev.callerId, real, t0); } // receivers learn from this alarm for the next one
    const threat = nearestOf(ev.threatId, caller.x, caller.y, 250);
    const stationary = !!threat && stationaryThreat(threat);
    const L = fear.links();
    let scanned = 0;
    for (let i = L.size - 1; i >= 0 && scanned < 500; i--, scanned++) {
      const l = L.at(i);
      if (!l || l.t < t0 - 1e-6) break;
      if (l.from !== ev.callerId || Math.abs(l.t - t0) > 1e-6) continue;
      const b = byId(l.to), m = b && meta(b.id);
      if (!b || !m || b.taken || m.script) continue;
      if (!real) counts.falseHeard++;
      if (now < (nextRespAt.get(b.id) || 0)) continue;
      nextRespAt.set(b.id, now + DEPTH.RESP_COOLDOWN_S);
      const resp0 = responseTo(b.speciesId, call.cls, { classesOn, stationary });
      const right = isCorrectResponse(resp0, threatCls);
      counts.responses[right ? 'correct' : 'wrong']++; counts.byClass[threatCls][right ? 'correct' : 'wrong']++;
      let tr = falseOn ? trust : 1;
      if (MIXED_TROOP.includes(b.speciesId) && MIXED_TROOP.includes(caller.speciesId) && b.speciesId !== caller.speciesId) tr *= partnerTrust(b.speciesId, caller.speciesId, threatCls) / TROOP.PEER_TRUST; // the partner who watches that class is believed (Peres 1993)
      const resp = tr < 1 ? scaleResponse(resp0, Math.min(1, tr)) : resp0;
      if (!real && !resp.seekCover && resp0.seekCover) counts.falseIgnored++;
      applyResponse(b, m, resp, threat, now);
    }
  }

  function applyResponse(b, m, resp, threat, now) {
    if (resp.dz) setAltTarget(b, m, resp.dz, now);
    if (resp.flee) { const F = fearMap(); F.set(b.id, Math.max(F.get(b.id) || 0, FEAR_DEFAULTS.fleeThreshold + 0.05)); } // a ground animal runs along the floor, it cannot climb out of reach
    if (resp.mob && threat) startMob(b, m, threat, now, resp.mobDistM || 2.5);
    if (resp.avoid && threat && m.mode === 'forage' && m.home) { // other receivers of a snake call keep clear of the place
      const dx = b.x - threat.x, dy = b.y - threat.y, d = hypot(dx, dy) || 1;
      m.home = { x: b.x + (dx / d) * 25, y: b.y + (dy / d) * 25 };
    }
  }

  // ---------- false alarms ----------
  function competing(a) {
    if (swarm.foodBonusAt(a.x, a.y) > 0.25) return true;
    for (const b of animals) {
      if (b === a || b.taken || !(ANT_FOLLOWERS.includes(b.speciesId) || b.flockId)) continue;
      const mb = meta(b.id);
      if (!mb || !mb.feeding) continue; // only a feeding bird has anything to steal
      if (hypot(b.x - a.x, b.y - a.y) <= DEPTH.COMPETE_M) return true;
    }
    return false;
  }
  function giveFalse(a, now) {
    falseNow = a.id; falseUntil = fear.time() + 15; // illustrative: relays within 15 s of a false alarm belong to it
    const ok = emitAlarm(a.id, DEPTH.FALSE_THREAT);
    falseNow = null;
    if (!ok) return;
    counts.falseGiven++; counts.stolen++; counts.falseBy[a.speciesId] = (counts.falseBy[a.speciesId] || 0) + 1;
    const m = meta(a.id); if (m) m.hunger = Math.max(0, (m.hunger || 0) - 0.05); // the caller takes the insect its flock-mates dropped
    void now;
  }
  function falseStep(now) {
    if (!falseOn) return;
    if (force && now >= force.nextAt) {
      const a = byId(force.id);
      force.nextAt = now + DEPTH.FALSE_FORCE_S;
      if (a && !a.taken) giveFalse(a, now);
    }
    for (const a of animals) {
      if (a.taken || !(FALSE_ALARM.RATE[a.speciesId] > 0)) continue;
      if (now < (nextOpp.get(a.id) ?? (nextOpp.set(a.id, now + rng() * DEPTH.FALSE_OPP_S), nextOpp.get(a.id)))) continue;
      nextOpp.set(a.id, now + DEPTH.FALSE_OPP_S);
      if (fear.fear(a.id) > 0.2) continue; // a frightened bird is not scheming
      if (ledger.rollFalseAlarm(a.speciesId, competing(a))) giveFalse(a, now);
    }
  }
  /** fear.js rAdjust chain: a receiver believes a deceptive caller less as its false-alarm history grows. */
  function rAdjust(caller, listener, r) {
    if (!falseOn || !(FALSE_ALARM.RATE[caller.speciesId] > 0)) return r;
    return r * ledger.trust(caller.id, fear.time());
  }

  // ---------- mixed troop and the swarm ----------
  function troopStep() {
    const live = troop.members.map((mem) => byId(mem.id)).filter((a) => a && !a.taken);
    if (live.length < 2) return;
    const pts = live.map((a) => ({ id: a.id, x: a.x, y: a.y }));
    const c = centroid(live), R = tamarinRange();
    const anchor = hypot(c.x - R.x, c.y - R.y) < R.r ? c : { x: R.x, y: R.y };
    for (const a of live) {
      const m = meta(a.id);
      if (!m || m.mode !== 'forage' || m.script) continue;
      const pull = troop.cohesionPull(a.id, pts);
      if (pull.strength > 0) { m.home = { x: anchor.x, y: anchor.y }; m.homeR = TROOP.COHESION_M; }
    }
  }

  function followStep(now) {
    herdC = centroid(living(ID.PECCARY));
    if (!followOn) return;
    for (const a of animals) {
      if (a.taken || !ANT_FOLLOWERS.includes(a.speciesId)) continue;
      const m = meta(a.id);
      if (!m || m.script || m.mode !== 'forage') continue;
      const toSwarm = (FOLLOW_WEIGHT[a.speciesId] || 0) * Math.exp(-hypot(a.x - swarm.x, a.y - swarm.y) / SWARM.ATTRACT_RANGE_M);
      const toHerd = herdC ? herdAttraction(a.speciesId, herdC, a.x, a.y) : 0;
      const attr = swarm.attractionAt(a.speciesId, a.x, a.y, { herds: herdC ? [herdC] : [] });
      if (attr < DEPTH.FOLLOW_MIN_ATTR) continue;
      const tgt = toHerd > toSwarm ? herdC : swarm; // the woodcreeper goes to whichever beater is the better patch
      const s = DEPTH.FOLLOW_SCATTER_M;
      m.home = { x: tgt.x + (rng() * 2 - 1) * s, y: tgt.y + (rng() * 2 - 1) * s };
      m.homeR = DEPTH.FOLLOW_HOME_R_M;
    }
    void now;
  }

  function step(now, dt) {
    if (!inited) init();
    if (titiRestore && now >= titiRestore.at) { // titi-boa: the group's home pull to the boa ends, and their own ranges come back (1.15.13: they stayed at 3 m for the run)
      for (const r of titiRestore.list) { const m = meta(r.id); if (m) { m.home = r.home; m.homeR = r.homeR; } }
      titiRestore = null;
    }
    swarm.step(dt);
    if (now - trailAt >= DEPTH.TRAIL_EVERY_S) { trailAt = now; trail.push({ x: swarm.x, y: swarm.y }); if (trail.length > DEPTH.TRAIL_N) trail.shift(); }
    if (now >= troopAt) { troopAt = now + DEPTH.TROOP_EVERY_S; troopStep(); }
    if (scenarioName === 'ocelot-floor') { // the scripted ocelot keeps heading for the troop (it moves), and lies down where it reaches it
      const o = animals.find((a) => a.speciesId === ID.OCELOT), mo = o && meta(o.id), c = centroid(troop.members.map((mem) => byId(mem.id)).filter((a) => a && !a.taken));
      if (mo && mo.script && c) mo.script.to = [c.x, c.y];
    }
    if (now >= followAt) { followAt = now + DEPTH.FOLLOW_EVERY_S; followStep(now); }
    if (now >= findAt) { findAt = now + 1; findStep(now); falseStep(now); }
    if (now >= fedAt) { // what the ant followers find to eat, and how close they stay to the swarm
      fedAt = now + DEPTH.FEED_SAMPLE_S;
      for (const a of animals) {
        if (a.taken || !ANT_FOLLOWERS.includes(a.speciesId)) continue;
        const d = hypot(a.x - swarm.x, a.y - swarm.y);
        counts.nearSum += d; counts.nearN++;
        counts.fedSum += Math.min(1, ctx.foodAt ? ctx.foodAt(a.x, a.y, now) : 0); counts.fedN++;
      }
    }
  }

  // ---------- free hunters ----------
  /** A perch for the falcon (near the swarm front) or the harpy (near a titi or capuchin group). Null for others (the hawk uses hooks.perchSite). */
  function perchSite(speciesId) {
    const [lo, hi] = PERCH_ALT[speciesId] || [4, 15];
    const near = speciesId === ID.FOREST_FALCON ? swarm : null;
    let last = null;
    for (let k = 0; k < 20; k++) {
      let cx, cy;
      if (near) { cx = near.x; cy = near.y; }
      else {
        const prey = animals.filter((a) => (a.speciesId === ID.CAPUCHIN || a.speciesId === ID.TITI) && !a.taken);
        if (!prey.length) return null;
        const p = prey[Math.floor(rng() * prey.length)];
        cx = p.x; cy = p.y;
      }
      const ang = rng() * Math.PI * 2, d = Math.sqrt(rng()) * DEPTH.PERCH_NEAR_M;
      const x = cx + Math.cos(ang) * d, y = cy + Math.sin(ang) * d;
      last = { x, y, alt: lo + rng() * (hi - lo) };
      if (terrainSample(x, y).cover !== Cover.WATER) return last; // retry on open water (the same check hooks.js perchSite uses)
    }
    return last;
  }
  /** The ocelot's goal: the nearest prey it can reach on the floor, re-picked every STALK_REPICK_S. It walks to where it last saw the prey (the 1.17.4 audit tried
   *  tracking the live position: Amazon mobs fell 13 -> 3 on seed 1 with no evidence for it, so it was not kept). With no prey found it looks again after STALK_RETRY_S
   *  (before 1.17.4 it held a null goal for the full 90 s). */
  function stalkGoal(a, m, now, D) {
    if (!m.stalk || now >= m.stalk.until) {
      let best = null, bd = Infinity;
      for (const b of animals) {
        if (b.taken || !((D[a.speciesId] && D[a.speciesId][b.speciesId]) > 0) || (b.alt || 0) > DEPTH.REACH_ALT_M) continue;
        const d = hypot(b.x - a.x, b.y - a.y);
        if (d < bd) { bd = d; best = b; }
      }
      m.stalk = { x: best ? best.x : null, y: best ? best.y : null, until: now + (best ? DEPTH.STALK_REPICK_S : DEPTH.STALK_RETRY_S) };
    }
    return m.stalk.x === null ? null : m.stalk;
  }
  /** A travel goal for an animal that is calm and foraging: the ocelot's prey, or the swarm (or herd) a follower is too far from. {x, y, arriveM} or null. */
  function travelGoal(a, m, now, D) {
    if (GROUND_STALKERS.includes(a.speciesId)) { const g = stalkGoal(a, m, now, D); return g ? { x: g.x, y: g.y, arriveM: DEPTH.STALK_ARRIVE_M } : null; }
    if (followOn && ANT_FOLLOWERS.includes(a.speciesId) && m.homeR === DEPTH.FOLLOW_HOME_R_M && m.home) return { x: m.home.x, y: m.home.y, arriveM: DEPTH.FOLLOW_TRAVEL_M };
    // A flock member left far behind (after a flight it hid 30-100 m off) flies back to its flock at travel speed, not at forage pace:
    // flocks stayed split for minutes before 1.14.0. It travels until it is back inside its cohesion radius.
    if (a.flockId && m.home && m.homeR > 0 && hypot(a.x - m.home.x, a.y - m.home.y) > 2 * m.homeR) return { x: m.home.x, y: m.home.y, arriveM: m.homeR };
    return null;
  }
  /** A ground hunter's reach: prey in the trees above REACH_ALT_M are out of range; the boa takes only prey within BOA_REACH_M. */
  function inReach(pred, kind, b, dist) {
    if (kind === 'ambush' && SIT_AND_WAIT.includes(pred.speciesId)) return dist <= DEPTH.BOA_REACH_M && Math.abs((b.alt || 0) - (pred.alt || 0)) <= DEPTH.BOA_REACH_DZ_M;
    if (kind === 'ground') return (b.alt || 0) <= DEPTH.REACH_ALT_M;
    return true;
  }
  /** A fleeing ant follower that has put FOLLOW_COVER_M between itself and where it took flight hides in the understory there. */
  function coverNear(a, m) {
    if (!followOn || !ANT_FOLLOWERS.includes(a.speciesId) || !m.fleeFrom) return false;
    return hypot(a.x - m.fleeFrom.x, a.y - m.fleeFrom.y) >= DEPTH.FOLLOW_COVER_M;
  }
  const huntKind = (sid) => (SIT_AND_WAIT.includes(sid) ? 'ambush' : GROUND_STALKERS.includes(sid) ? 'ground' : null);

  // ---------- scenarios ----------
  function scenario(name) {
    scenarioName = name;
    const find = (sid) => animals.find((a) => a.speciesId === sid);
    if (name === 'ocelot-floor') { const o = find(ID.OCELOT); if (!o) return false; startScript(o, { ...SCRIPT.ocelotIn, air: false }); return true; }
    if (name === 'harpy-troop') { const h = find(ID.HARPY); if (!h) return false; startScript(h, { ...SCRIPT.harpyIn, air: true }); return true; }
    if (name === 'army-ants') {
      trail = []; trailAt = -Infinity; // the map polyline starts at the new front, not from the old swarm path
      const f = { x: -215, y: 138 };
      swarm = createSwarm({ path: [f, { x: -150, y: 165 }, { x: -90, y: 175 }], seed: seed + 11 }); // through the tf-1 flock and on
      const s = DEPTH.FOLLOW_SCATTER_M;
      for (const a of animals) { // the followers are at the front already, and the falcon's perch is near it
        if (!ANT_FOLLOWERS.includes(a.speciesId)) continue;
        a.x = f.x + (rng() * 2 - 1) * s; a.y = f.y + (rng() * 2 - 1) * s;
        const m = meta(a.id); if (m) m.home = { x: a.x, y: a.y };
      }
      const fal = find(ID.FOREST_FALCON), mf = fal && meta(fal.id);
      if (mf) { mf.perchUntil = 0; }
      return true;
    }
    if (name === 'false-alarm') {
      const sh = animals.filter((a) => a.speciesId === ID.SHRIKE_TANAGER && !a.taken)[0];
      if (!sh) return false;
      force = { id: sh.id, nextAt: 3 };
      return true;
    }
    if (name === 'titi-boa') {
      const titis = animals.filter((a) => a.speciesId === ID.TITI && !a.taken && a.groupId === 'titi-0');
      const c = centroid(titis), boa = c && nearestOf(ID.BOA, c.x, c.y, 2000);
      if (!boa) return false;
      if (!titiRestore) titiRestore = { at: 0, list: [] }; // capture the original homes once: a re-run must not record the pulled ones
      titiRestore.at = fear.time() + TITI_BOA_HOLD_S;
      for (const t of titis) {
        const m = meta(t.id);
        if (!m) continue;
        if (!titiRestore.list.some((r) => r.id === t.id)) titiRestore.list.push({ id: t.id, home: m.home, homeR: m.homeR });
        // titi-0 already ranges 8-19 m from its nearest boa (boa-1 on seeds 1-8), so no relocation is needed; they come from 8-18 m out.
        const ang = rng() * Math.PI * 2, r = 8 + rng() * 10;
        m.home = { x: boa.x + Math.cos(ang) * r, y: boa.y + Math.sin(ang) * r }; m.homeR = 3;
      }
      return true;
    }
    return false;
  }

  function stats() {
    const live = animals.filter((a) => !a.taken && ANT_FOLLOWERS.includes(a.speciesId));
    const near = live.filter((a) => hypot(a.x - swarm.x, a.y - swarm.y) <= DEPTH.SWARM_NEAR_M).length;
    const trust = {};
    for (const a of animals) if (FALSE_ALARM.RATE[a.speciesId] > 0 && !a.taken) { const tt = ledger.trust(a.id, fear.time()); trust[a.speciesId] = trust[a.speciesId] === undefined ? tt : Math.min(trust[a.speciesId], tt); }
    let mobbing = 0;
    for (const a of animals) { const m = meta(a.id); if (m && m.mobUntil > fear.time() && !a.taken) mobbing++; }
    return {
      classesOn, falseOn, followOn, scenario: scenarioName,
      alarms: { ...counts.alarms },
      responses: { ...counts.responses }, byClass: JSON.parse(JSON.stringify(counts.byClass)),
      mobs: { started: counts.mobsStarted, episodes: counts.mobEpisodes, now: mobbing, finds: counts.finds },
      swarm: { x: swarm.x, y: swarm.y, heading: swarm.heading, front: swarm.front(), trail: trail.slice(), followers: live.length, near, meanDistM: counts.nearN ? counts.nearSum / counts.nearN : null, meanFood: counts.fedN ? counts.fedSum / counts.fedN : null, falcon: swarm.falconHotspot() },
      falseAlarms: { given: counts.falseGiven, heard: counts.falseHeard, ignored: counts.falseIgnored, stolen: counts.stolen, by: { ...counts.falseBy }, trust },
      troop: { mixed: troop.mixed(), n: troop.members.length },
      mobSites: [...mobs].filter(([, ti]) => ti.until > fear.time()).map(([id]) => byId(id)).filter(Boolean).map((t) => ({ x: t.x, y: t.y })),
      boas: animals.filter((a) => a.speciesId === ID.BOA && !a.taken).map((a) => ({ x: a.x, y: a.y, alt: a.alt || 0 })),
    };
  }

  return {
    reset, step, animalStep, onAlarm, rAdjust, wrapFood, perchSite, travelGoal, coverNear, inReach, huntKind, scenario, stats,
    swarm: () => swarm, ledger: () => ledger, troop: () => troop,
    setClasses(on) { classesOn = !!on; }, classes: () => classesOn,
    setFalseAlarms(on) { falseOn = !!on; }, falseAlarms: () => falseOn,
    setFollow(on) { followOn = !!on; },
  };
}
