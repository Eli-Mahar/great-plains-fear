// Desert biome: the snake and signal logic wired into the sim (docs/DESERT-PLAN.md §5.1-5.2, §6 checks 1-4 and 7). hooks.js builds this with the sim's
// helpers; sim.js never sees it. Pure of DOM. Every constant below is illustrative unless a citation is named; the signal rules themselves are signal.js.
//
// What this owns:
//  - the pit vipers' sit-and-wait: choose an ambush site at a mound entrance, burrow mouth or creosote, coil (state 'ambush'), wait (signal.ambushGiveUpS,
//    converted from model seconds to sim seconds by the clock rate), strike prey that pass within STRIKE_RANGE_M (an encounter is struck at
//    ENCOUNTER_STRIKE_P, Maag 2023 via signal.js; the hit is signal.strikeOutcome: bipedal escape, flagging squirrels dodge best), and rise in hunger
//    (signal.hungerAfter) from a seeded hours-since-meal;
//  - the gopher snake: an active forager (the sim's own hunting, guild 'colubrid' enters burrows); here it only gets found, abandons and leaves;
//  - detection: nearby prey roll signal.detectSnake once per second; a drummer or flagger answers with a bout, anyone else is scared (fear raised);
//  - roadrunner harassment (v1.18): a snake in place with a roadrunner close by is found and leaves its site sooner (HARASS_*, tick());
//  - the snake's response (signal.snakeResponse): abandon (leave, pick a site far away), approach the signaller (a hungry pit viper at a drum) or stay.
import { ID, SNAKES, PIT_VIPERS, DRUMMERS, FLAGGERS, SNAKE_HARASSERS, Channel, AIRBORNE_ALT_M } from './ids.js';
import * as SIG from './signal.js';
import { BURROW_STRIKE, REFUGE_SAFETY } from './tables.js';

export const WIRE = Object.freeze({
  TICK_S: 0.5, // illustrative: detection, timers and neighbour lists run this often
  DET_MAX_M: 8, // illustrative: beyond this a prey does not roll for the snake (detectSnake falls to 0.04 at 8 m for a pit viper in the dark)
  NEAR_M: 6, // illustrative: prey inside this are checked for a strike encounter every sim step
  STRIKE_S: 0.45, // illustrative: the strike lasts this long (same as the plains strike, sim.js SIM.STRIKE_S)
  KEEP_M: 12, // illustrative: a signaller holds its ground, facing the snake, while it is within this
  HOLD_S: 40, // illustrative: ... and for this long after its last bout
  BOUT_GAP_S: 8, // illustrative: a signaller starts a new bout this long after the last, while the snake is still there
  FLAG_BOUT_S: [3, 6], // illustrative: duration of a tail-flag bout
  FEAR_NOTICED: 0.3, // illustrative: a signaller that finds a snake goes to this fear (alert, below the 0.6 flee threshold)
  SCARE_NOTICED: 1, // illustrative: a non-signaller that finds a snake bolts (fear raised by D x this)
  DRUM_HEARD_MIN: 0.15, // illustrative: a receiver counts as having heard a drum above this reach
  DRUM_RECEIVE_MIN: 0.2, // illustrative: the snake feels a drum above this reach
  LEAVE_SPEED_X: 0.5, // illustrative: a relocating snake crawls at this share of its flee speed (a pit viper's table speeds are too slow to cross 40 m in a 15 min run)
  LEAVE_CLEAR_M: 12, // illustrative: 'leave' turns to 'forage' once this far from the old site
  SITE_NEAR_M: [8, 60], // illustrative: a snake that finished its wait picks a site this far away
  SITE_FAR_M: [30, 100], // illustrative: a snake that was found picks a site this far away ("far from where it was found")
  SITE_OFFSET_M: 0.6, // illustrative: an ambush coil lies this far off the entrance
  RESIDENCE_JITTER: [0.7, 1.3], // illustrative: spread of the waiting time
  APPROACH_MAX_S: 90, // illustrative: an approach that has not arrived by now is dropped
  AFTER_MEAL_STAY_S: 90, // illustrative: a fed snake leaves its site after this
  AFTER_MISS_S: [20, 60], // illustrative: a snake that missed leaves after this
  HUNGER_H: [8, 120], // illustrative: seeded hours since the last meal (hunger 0.1 to 0.8 at the 72 h time constant)
  // v1.18 roadrunner harassment. Evidence read: Maag & Clark 2022 (Amphibia-Reptilia, full text): across 8300 h of video of coiled rattlesnakes the Greater
  // Roadrunner was the only potential predator that regularly engaged them, orienting to and circling the snake while wing-flashing (encounter rate 4 per 555 h at
  // one site); it never attacked a coiled snake, one engagement drew two defensive strikes, and that snake resumed hunting 28 min after the bird left. So the
  // existence of the behaviour is cited; that a harassed snake LEAVES its site sooner is the card's model assumption (the leave itself is not in that paper), and the
  // magnitudes are illustrative. Sherbrooke & Westphal 2006 (Southwest. Nat. 51:41-47, roadrunner responses in attacks on snakes) was not read.
  HARASS_R_M: 8, // illustrative: a roadrunner within this of a coiled or foraging snake can find it (a diurnal visual hunter; sight lines are short in shrub)
  HARASS_NOTICE_P: 0.5, // illustrative: chance per second that a roadrunner inside HARASS_R_M engages the snake
  HARASS_LEAVE_S: [20, 60], // illustrative: a harassed snake leaves its site within this many sim seconds (the unharassed wait is signal.ambushGiveUpS)
  SITE_W: Object.freeze({ // illustrative: preference by site kind (mound entrance, burrow mouth, creosote)
    [ID.DIAMONDBACK]: { mound: 3, burrow: 2, bush: 1 },
    [ID.MOJAVE]: { mound: 1, burrow: 3, bush: 2 },
    [ID.SIDEWINDER]: { mound: 0.5, burrow: 2, bush: 3 },
  }),
});

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (r, u) => r[0] + (r[1] - r[0]) * u;
const isSnake = (sid) => SNAKES.includes(sid);
const isPit = (sid) => PIT_VIPERS.includes(sid);

/**
 * ctx: { animals, rng, meta(a), D, speciesMap, sites: [{x, y, kind}], timeX (model seconds per sim second), hoursPerS, light(), irOn(), ecoOn(),
 *        api: { steer, hold, takePrey, logEco, emitAlarm, emitEvent, raiseFear, endHunt, speedOf, now } , signals: { drums: [], flags: [] }, stats }
 */
export function createWire(ctx) {
  const { animals, rng, meta, D, speciesMap, sites, timeX, hoursPerS, api, stats } = ctx;
  const S = new Map(); // snake id -> state
  const holders = new Map(); // preyId -> {snakeId, until}: a signaller holding its ground
  let acc = 0, drumSeq = 0, flagSeq = 0;

  // ---------- site choice ----------
  const weights = {}; // species -> cumulative weight list over `sites`
  for (const sid of PIT_VIPERS) {
    const w = WIRE.SITE_W[sid]; let c = 0;
    weights[sid] = sites.map((s) => (c += w[s.kind] ?? 0));
  }
  function pickSite(sid, x, y, far) {
    const cum = weights[sid], total = cum[cum.length - 1], band = far ? WIRE.SITE_FAR_M : WIRE.SITE_NEAR_M;
    let best = null;
    for (let k = 0; k < 60; k++) {
      const u = rng() * total;
      let lo = 0, hi = cum.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < u) lo = mid + 1; else hi = mid; }
      const s = sites[lo], d = Math.hypot(s.x - x, s.y - y);
      if (d >= band[0] && d <= band[1]) { best = s; break; }
      if (!best || Math.abs(d - (band[0] + band[1]) / 2) < Math.abs(Math.hypot(best.x - x, best.y - y) - (band[0] + band[1]) / 2)) best = s;
    }
    const ang = rng() * Math.PI * 2;
    return { x: best.x + Math.cos(ang) * WIRE.SITE_OFFSET_M, y: best.y + Math.sin(ang) * WIRE.SITE_OFFSET_M };
  }

  const hungerOf = (st) => SIG.hungerAfter(st.hours);
  /** Sim seconds an ambusher waits at a site (signal.ambushGiveUpS is in model seconds). */
  const residence = (st, signalled) => (SIG.ambushGiveUpS(st.sp, signalled, hungerOf(st)) / timeX) * lerp(WIRE.RESIDENCE_JITTER, rng());

  // ---------- init ----------
  function init(now) {
    S.clear(); holders.clear(); acc = 0;
    for (const a of animals) {
      if (!isSnake(a.speciesId)) continue;
      const st = { a, sp: a.speciesId, state: isPit(a.speciesId) ? 'ambush' : 'forage', hours: lerp(WIRE.HUNGER_H, rng()), site: null, arrive: now, leaveAt: Infinity, reason: null,
        found: false, harassed: false, known: new Map(), approachAt: null, approachId: null, approachStart: 0, goal: null, oldSite: null, strikeEnd: 0, strike: null, inRange: new Set(), near: [],
        prey: animals.filter((p) => p !== a && (D[a.speciesId][p.speciesId] || 0) > 0) };
      if (isPit(a.speciesId)) { st.site = { x: a.x, y: a.y }; st.leaveAt = now + residence(st, false) * lerp([0.4, 1.2], rng()); }
      S.set(a.id, st);
    }
  }
  function reset(now) { init(now); }

  // ---------- helpers on prey ----------
  const eligible = (p) => { const mp = meta(p); return !p.taken && mp && !mp.script && (mp.mode === 'forage') && !(p.alt > AIRBORNE_ALT_M); }; // a flushed quail is out of reach (was 0.5 m, against 0.05 m everywhere else)

  function beginLeave(st, now) {
    const a = st.a, m = meta(a);
    if (m.hunt || m.mode === 'hunt' || m.mode === 'chase') api.endHunt(a, m, now, 'found by prey');
    if (st.reason === 'signal') stats.abandoned++;
    st.state = 'leave';
    st.oldSite = { x: a.x, y: a.y };
    // site fidelity (1.19.0, fidelity.js): a snake that has wandered farther than its radius from its site picks the next spot around the site
    const o = m.den && Math.hypot(a.x - m.den.x, a.y - m.den.y) > m.denR ? m.den : a;
    st.goal = isPit(st.sp) ? pickSite(st.sp, o.x, o.y, o === a && (st.reason === 'signal' || st.reason === 'harassed')) : { x: o.x + (rng() - 0.5) * 120, y: o.y + (rng() - 0.5) * 120 };
    st.approachAt = null; st.approachId = null;
  }
  function arriveAt(st, now) {
    st.state = isPit(st.sp) ? 'ambush' : 'forage';
    st.site = { x: st.a.x, y: st.a.y }; st.arrive = now; st.found = false; st.reason = null; st.known.clear(); st.inRange.clear(); st.goal = null;
    st.leaveAt = isPit(st.sp) ? now + residence(st, false) : Infinity; st.harassed = false;
  }

  // ---------- control: runs in the sim's per-animal update for snakes (mode 'forage' only; fear, hiding, feeding stay the sim's) ----------
  function control(a, m, dt, now, ecoOn) {
    const st = S.get(a.id);
    if (!st) return false;
    const [, vTravel, vFlee] = api.speedOf(a.speciesId);
    const vMove = Math.max(vTravel, WIRE.LEAVE_SPEED_X * vFlee);
    if (st.state === 'strike') {
      api.hold(a, m, dt);
      a.state = 'strike'; a.strike = 1;
      if (now >= st.strikeEnd) resolveStrike(st, now);
      return true;
    }
    if (st.state === 'leave' || (st.state === 'forage' && isPit(st.sp))) {
      const g = st.goal; if (!g) { arriveAt(st, now); return true; }
      const d = Math.hypot(g.x - a.x, g.y - a.y);
      if (st.state === 'leave' && st.oldSite && Math.hypot(a.x - st.oldSite.x, a.y - st.oldSite.y) >= WIRE.LEAVE_CLEAR_M) st.state = isPit(st.sp) ? 'forage' : 'leave';
      if (d <= 1) { arriveAt(st, now); api.hold(a, m, dt); a.state = st.state; return true; }
      a.state = st.state;
      api.steer(a, m, Math.atan2(g.y - a.y, g.x - a.x), api.arriveV(a, vMove, d), dt, false, 0.2, d);
      if (!isPit(st.sp) && Math.hypot(a.x - st.oldSite.x, a.y - st.oldSite.y) >= WIRE.LEAVE_CLEAR_M * 2) { st.state = 'forage'; st.goal = null; st.reason = null; st.found = false; st.known.clear(); return false; } // the gopher snake goes back to its own foraging
      return true;
    }
    if (!isPit(st.sp)) return false; // gopher snake in 'forage': the sim's own active foraging and hunting
    if (st.state === 'approach') {
      const p = animals.find((q) => q.id === st.approachId), mp = p && meta(p);
      if (!p || p.taken || !mp || mp.mode === 'flee' || mp.mode === 'hidden' || now - st.approachStart > WIRE.APPROACH_MAX_S) { settleHere(st, now, 0.5); return true; }
      const d = Math.hypot(p.x - a.x, p.y - a.y);
      a.state = 'approach';
      if (d <= SIG.CONST.STRIKE_RANGE_M) { encounter(st, p, now, ecoOn, true); return true; }
      api.steer(a, m, Math.atan2(p.y - a.y, p.x - a.x), api.arriveV(a, vMove, d), dt, false, 0.2, d);
      return true;
    }
    // ambush: coiled, still, strikes at what passes
    a.state = 'ambush';
    api.hold(a, m, dt);
    if (ecoOn) {
      const R = SIG.CONST.STRIKE_RANGE_M;
      for (const p of st.near) {
        const d = Math.hypot(p.x - a.x, p.y - a.y);
        if (d > R) { st.inRange.delete(p.id); continue; }
        if (st.inRange.has(p.id)) continue;
        st.inRange.add(p.id);
        if (eligible(p) && encounter(st, p, now, ecoOn, false)) return true;
      }
      if (BURROW_STRIKE.P > 0 && now >= (st.burrowAt || 0) && burrowStrike(st, now)) return true;
    }
    return true;
  }
  /** DIG-3: a burrowed (hidden or sleeping, refuge 'burrow': not a shrub-refuge mouse or a cottontail) prey within REACH_M of the coil: every CHECK_S the snake strikes into the burrow at BURROW_STRIKE.P; it lands at the table's burrow row. */
  function burrowStrike(st, now) {
    let target = null;
    for (const p of st.near) {
      const mp = meta(p);
      if (p.taken || !mp || mp.script || (mp.mode !== 'hidden' && mp.mode !== 'sleep') || speciesMap[p.speciesId]?.refuge !== 'burrow' || Math.hypot(p.x - st.a.x, p.y - st.a.y) > BURROW_STRIKE.REACH_M) continue;
      target = p; break;
    }
    if (!target) return false;
    st.burrowAt = now + BURROW_STRIKE.CHECK_S;
    if (rng() >= BURROW_STRIKE.P || (ctx.huntActive && !ctx.huntActive(st.a))) return false;
    const pHit = 1 - REFUGE_SAFETY.burrow.pitviper;
    st.state = 'strike'; st.strikeEnd = now + WIRE.STRIKE_S;
    st.strike = { id: target.id, pHit, hit: rng() < pHit };
    st.approachAt = null; st.approachId = null;
    stats.strikes++; stats.burrowStrikes = (stats.burrowStrikes || 0) + 1;
    return true;
  }
  const settleHere = (st, now, f) => { st.state = 'ambush'; st.site = { x: st.a.x, y: st.a.y }; st.arrive = now; st.approachAt = null; st.approachId = null; st.leaveAt = now + residence(st, false) * f; };

  /** A prey is within strike range: the snake strikes at ENCOUNTER_STRIKE_P. An approach that does not strike ends with the prey bolting. */
  function encounter(st, p, now, ecoOn, fromApproach) {
    const struck = ecoOn && (!ctx.huntActive || ctx.huntActive(st.a)) && rng() < SIG.CONST.ENCOUNTER_STRIKE_P; // inactive (by its clock): it lets the prey pass
    if (!struck) {
      if (fromApproach) { api.raiseFear(p.id, 1); settleHere(st, now, 0.5); }
      return false;
    }
    const mp = meta(p), flagging = FLAGGERS.includes(p.speciesId) && mp.dsig && mp.dsig.snakeId === st.a.id;
    st.state = 'strike'; st.strikeEnd = now + WIRE.STRIKE_S;
    st.strike = { id: p.id, pHit: SIG.strikeSuccessP(p.speciesId, flagging), hit: SIG.strikeOutcome(p.speciesId, rng, flagging) };
    st.approachAt = null; st.approachId = null;
    stats.strikes++;
    return true;
  }
  function resolveStrike(st, now) {
    const a = st.a, m = meta(a), p = animals.find((q) => q.id === st.strike.id);
    delete a.strike;
    st.state = 'ambush'; st.site = { x: a.x, y: a.y };
    if (p && !p.taken && st.strike.hit) {
      api.takePrey(a, p, now); // onKill() below counts it and resets hunger; the sim puts the snake in 'feed'
      st.site = { x: a.x, y: a.y }; st.leaveAt = now + WIRE.AFTER_MEAL_STAY_S;
    } else {
      stats.escapes++;
      if (p) { api.logEco({ t: now, kind: 'escape', predator: a.speciesId, prey: p.speciesId, predatorId: a.id, preyId: p.id, p: st.strike.pHit, refuge: null }); api.raiseFear(p.id, 1); }
      st.leaveAt = Math.min(st.leaveAt, now + lerp(WIRE.AFTER_MISS_S, rng()));
      st.reason = 'miss';
    }
    st.strike = null;
    void m;
  }
  function onKill(a, t, now) {
    const st = S.get(a.id);
    if (!st) return;
    st.hours = 0; stats.kills++;
    st.state = isPit(st.sp) ? 'ambush' : st.state;
    if (st.state === 'ambush') st.leaveAt = Math.min(st.leaveAt, now + WIRE.AFTER_MEAL_STAY_S);
  }

  // ---------- the tick: hunger, timers, near lists, detection and signals ----------
  function tick(now, dt) {
    acc += dt;
    if (acc < WIRE.TICK_S - 1e-9) return;
    const h = acc; acc = 0;
    const light = ctx.light();
    for (const st of S.values()) {
      const a = st.a, m = meta(a);
      if (a.taken) continue;
      st.hours += h * hoursPerS;
      // timers (a snake mid-strike or mid-meal finishes first)
      if (st.state === 'ambush' || (st.state === 'forage' && !isPit(st.sp))) {
        if (st.approachAt !== null && now >= st.approachAt && isPit(st.sp) && m.mode === 'forage') {
          const p = animals.find((q) => q.id === st.approachId);
          if (p && eligible(p)) { st.state = 'approach'; st.approachStart = now; stats.approached++; } else { st.approachAt = null; st.approachId = null; }
        } else if (now >= st.leaveAt && m.mode === 'forage') beginLeave(st, now);
      }
      // roadrunner harassment: a snake in place that a roadrunner engages leaves sooner (the leave runs through the timers above on the next tick)
      if (SNAKE_HARASSERS.length && !st.harassed && (st.state === 'ambush' || (st.state === 'forage' && !isPit(st.sp))) && m.mode === 'forage') {
        for (const hr of animals) {
          if (!SNAKE_HARASSERS.includes(hr.speciesId) || hr.taken || Math.abs(hr.x - a.x) > WIRE.HARASS_R_M || Math.abs(hr.y - a.y) > WIRE.HARASS_R_M) continue;
          const mh = meta(hr);
          if (!mh || mh.script || hr.alt > AIRBORNE_ALT_M || !ctx.isActive(hr) || Math.hypot(hr.x - a.x, hr.y - a.y) > WIRE.HARASS_R_M) continue;
          if (rng() >= 1 - Math.pow(1 - WIRE.HARASS_NOTICE_P, h)) continue;
          st.harassed = true; stats.harassed++;
          if (!st.found) { st.found = true; stats.found++; }
          st.reason = 'harassed';
          st.leaveAt = Math.min(st.leaveAt, now + lerp(WIRE.HARASS_LEAVE_S, rng()));
          break;
        }
      }
      if (isPit(st.sp) && st.state === 'ambush') st.near = st.prey.filter((p) => !p.taken && Math.abs(p.x - a.x) < WIRE.NEAR_M && Math.abs(p.y - a.y) < WIRE.NEAR_M);
      // detection and signals: only a snake that is in place (coiled, or a gopher snake foraging) can be found
      const findable = st.state === 'ambush' || (st.state === 'forage' && !isPit(st.sp)) || st.state === 'approach';
      if (!findable || (m.mode === 'hidden' || m.mode === 'flee' || m.mode === 'feed')) continue;
      for (const p of st.prey) {
        if (!eligible(p) || !ctx.isActive(p)) continue;
        const d = Math.hypot(p.x - a.x, p.y - a.y);
        if (d > WIRE.DET_MAX_M) continue;
        const mp = meta(p), known = st.known.has(p.id);
        if (!known) {
          const q = SIG.detectSnake(p.speciesId, st.sp, d, light);
          if (rng() >= 1 - Math.pow(1 - q, h)) continue;
          st.known.set(p.id, now);
          if (DRUMMERS.includes(p.speciesId) || FLAGGERS.includes(p.speciesId)) bout(st, p, d, now);
          else api.raiseFear(p.id, clamp((D[st.sp][p.speciesId] || 0) * WIRE.SCARE_NOTICED, 0, 1));
        } else if ((DRUMMERS.includes(p.speciesId) || FLAGGERS.includes(p.speciesId)) && d <= WIRE.KEEP_M && now >= ((mp.dsig && mp.dsig.nextBout) || 0)) bout(st, p, d, now);
      }
    }
    const keep = (e) => now - e.t < e.life;
    ctx.signals.drums = ctx.signals.drums.filter(keep);
    ctx.signals.flags = ctx.signals.flags.filter(keep);
  }

  /** `p` signals at snake `st`: emit the drum or flag, tell the neighbours, and let the snake respond if the signal reaches it. */
  function bout(st, p, d, now) {
    const mp = meta(p), a = st.a, sig = SIG.signalFor(p.speciesId, st.sp);
    if (!sig.channels.length) return;
    const drum = DRUMMERS.includes(p.speciesId);
    const dur = drum ? SIG.drumBout(rng).durationS : lerp(WIRE.FLAG_BOUT_S, rng());
    mp.dsig = { snakeId: a.id, until: now + dur, nextBout: now + dur + WIRE.BOUT_GAP_S, holdUntil: now + dur + WIRE.HOLD_S };
    holders.set(p.id, mp.dsig);
    api.raiseFear(p.id, WIRE.FEAR_NOTICED);
    let channels = sig.channels;
    if (!ctx.irOn()) channels = channels.filter((c) => c !== Channel.IR);
    const irUsed = channels.includes(Channel.IR);
    if (drum) {
      ctx.signals.drums.push({ id: `drum-${++drumSeq}`, x: p.x, y: p.y, t: now, rangeM: sig.rangeM, life: dur + 10 });
      api.emitAlarm(p.id, st.sp); // the drum on the seismic channel: since 1.19.2 hooks.js mask gives it no fear-engine receiver (it is aimed at the snake)
      hearers(st, p, now);
    } else {
      ctx.signals.flags.push({ id: `flag-${++flagSeq}`, x: p.x, y: p.y, t: now, ir: irUsed && isPit(st.sp), life: dur + 2 });
      api.emitAlarm(p.id, st.sp); // the chirp, in air
      api.emitEvent({ callerId: p.id, threatId: st.sp, sl: 0, freqKHz: 0, channel: Channel.FLAG, rangeM: sig.rangeM, x: p.x, y: p.y, alt: 0, light: ctx.light() });
    }
    // does it reach the snake?
    const dSnake = Math.hypot(p.x - a.x, p.y - a.y), got = [];
    if (drum && SIG.seismicReach(dSnake, false) >= WIRE.DRUM_RECEIVE_MIN) got.push(Channel.SEISMIC);
    if (!drum) {
      if (dSnake <= sig.rangeM && (rng() < 0.35 + 0.65 * ctx.light() || irUsed)) got.push(Channel.FLAG); // a plain flag is seen only in light (vision)
      if (irUsed && dSnake <= sig.rangeM) got.push(Channel.IR);
    }
    if (!got.length) return;
    if (!st.found) { st.found = true; stats.found++; }
    if (st.state !== 'ambush' && !(st.state === 'forage' && !isPit(st.sp))) return;
    const resp = SIG.snakeResponse(st.sp, got, SIG.hungerAfter(st.hours));
    if (resp.action === 'abandon') {
      st.leaveAt = Math.min(st.leaveAt, now + resp.delayS, st.arrive + residence(st, true));
      st.reason = 'signal'; st.approachAt = null; st.approachId = null;
    } else if (resp.action === 'approach') {
      if (st.approachAt === null && st.approachId === null) { st.approachAt = now + resp.delayS; st.approachId = p.id; }
    } else if (isPit(st.sp)) st.leaveAt = Math.min(st.leaveAt, st.arrive + residence(st, true));
  }

  /** Every prey the drum physically reaches is counted (in-burrow receivers couple better, signal.seismicReach). Since 1.19.2 (C1 option 3)
   *  the drum does not change what they do: before, a neighbour that felt it stayed near its refuge for EMERGE_DELAY_S x reach. */
  function hearers(st, p, now) {
    for (const b of animals) {
      if (b === p || b.taken || b.alt > AIRBORNE_ALT_M || !((D[st.sp][b.speciesId] || 0) > 0)) continue;
      const mb = meta(b);
      if (!mb || mb.script) continue;
      const inBurrow = b.state === 'rest' || b.state === 'hidden';
      const r = SIG.seismicReach(Math.hypot(b.x - p.x, b.y - p.y), inBurrow);
      if (r < WIRE.DRUM_HEARD_MIN) continue;
      stats.drumsHeard++;
    }
  }

  /** The holding prey (signalling at a snake that is still there): true while `a` should stand its ground facing `st`. */
  function holding(a, now) {
    const sg = holders.get(a.id);
    if (!sg) return null;
    const st = S.get(sg.snakeId);
    const mp = meta(a);
    if (!st || now > sg.holdUntil || mp.dsig !== sg || a.taken || !(st.state === 'ambush' || st.state === 'approach' || st.state === 'strike' || (st.state === 'forage' && !isPit(st.sp))) || Math.hypot(st.a.x - a.x, st.a.y - a.y) > WIRE.KEEP_M) { holders.delete(a.id); if (mp) delete mp.dsig; return null; }
    return st.a;
  }

  return {
    init, reset, control, tick, onKill, holding, state: (id) => S.get(id) || null,
    snakes: () => [...S.values()].map((st) => ({ id: st.a.id, speciesId: st.sp, x: st.a.x, y: st.a.y, state: st.state, hunger: SIG.hungerAfter(st.hours), site: st.site ? { x: st.site.x, y: st.site.y } : null, found: st.found })),
    /** Test and scenario hook: put snake `id` at (x, y) coiled there with this hunger. */
    place(id, x, y, hunger, now) {
      const st = S.get(id); if (!st) return null;
      const m = meta(st.a);
      st.a.x = x; st.a.y = y; m.home = { x, y }; m.mode = 'forage';
      st.hours = hunger <= 0 ? 0 : -72 * Math.log(1 - Math.min(0.999, hunger));
      settleHere(st, now, 1); st.state = isPit(st.sp) ? 'ambush' : 'forage'; st.found = false; st.known.clear(); st.inRange.clear();
      return st;
    },
  };
}
