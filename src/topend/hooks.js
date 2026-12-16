// Top End savanna biome: the sim hooks (docs/TOPEND-PLAN.md §5, §8b). sim.js calls these only when biome.js PYRIC is true, like src/mangrove/hooks.js.
// This file owns:
//  - the fire: createFire from the terrain's fuelAt / burnableAt, handed to the terrain sampler (setFireSource) so cover follows the burn, stepped every sub-step;
//    the season (early-dry cool and patchy, late-dry hot and complete), the wind, the firehawk (stick-carrying) and dingo toggles, and the four scenarios;
//  - the prey at the front (forage.js frontFlush): burrowers go 'down' (hidden under ground, as the front passes), climbers climb, the rest run (usually back
//    through the front onto black ground), cryptic ground birds freeze until the last moment, wallabies thump; an animal never stands in a BURNING cell
//    (steering treats flame as a wall and anything caught in it is carried to the nearest cell that is not burning);
//  - the fire foragers (kites, brown falcon, kookaburra): they read smoke (smokeCue), come in to station at the front (forageTarget), hawk the flushed prey
//    (hawkSuccess), walk the burnt ground behind it ('walk-burnt'), and with the firehawk toggle on carry a stick ahead of the front (stickCarry);
//  - the scar hunters: cats are pulled to fresh scars (scarPull), avoid dingoes, and take prey in the open better (openSuccessMult of the prey cell's cover);
//    grazers leave the front and go to green pick on scars older than GREEN_PICK_S;
//  - the capture log (kills tagged burnt / unburnt) and sim.topend() (plan §8b).
// Deterministic (own seeded stream). Every value is illustrative unless noted. forage.js and fire.js are pure (builder A); terrain.js is builder B's.
import { mulberry32 } from '../contracts.js';
import {
  ID, Burn, Season, SCAR_FRESH_S, GREEN_PICK_S, FIRE_FORAGERS, STICK_CARRIERS, SCAR_HUNTERS, COVER_PREY, GRAZERS, BURROWERS, CLIMBERS, CAT_FEARS, LAYOUT, FRAME_HALF_M,
} from './ids.js';
import * as T from './terrain.js';
import { createFire } from './fire.js';
import * as F from './forage.js';
import { ECO } from '../ecology.js';
import { FRILL_FIRE, REFUGE_COVER, REFUGE_SAFETY as TE_REFUGE_SAFETY } from './tables.js';

export const HOOK = Object.freeze({
  SCAN_S: 0.5, // illustrative: each animal re-reads its distance to the front this often (staggered)
  SENSE_M: 160, // illustrative: prey farther from the front than this ignore it
  FREEZE_M: 90, // illustrative: cryptic ground birds (curlew, pigeon, quail) freeze inside this, and flush at forage.js frontFlush's band
  THUMP_M: 120, // illustrative: a wallaby thumps once when the front comes inside this
  THUMP_S: 1.5, // illustrative
  AVOID_M: 150, // illustrative: grazers walk away from the front inside this
  RUN_SAFE_M: 80, // illustrative: a runner stops when this far from the front (or on black ground just behind it)
  RUN_MAX_S: 90, // illustrative
  BURNT_STOP_M: 12, // illustrative: a runner on burnt ground this far behind the front stops there
  BURROW_RUN_M: 40, // illustrative: a burrower runs to a burrow, rock crack or hollow within this; otherwise it digs in where it stands
  CLIMB_RUN_M: 30, // illustrative: a climber runs to a trunk or hollow within this; otherwise it runs
  DOWN_MIN_S: 15, // illustrative: shortest stay below ground or up a tree
  DOWN_MAX_S: 900, // illustrative
  DOWN_OPEN_M: 80, // illustrative: where the ground under a hidden animal has not burnt (rock, an island), it comes out when the front is this far
  DOWN_BURNT_M: 20, // illustrative: on burnt ground it comes out when the front is this far behind
  CLIMB_ALT_M: 3.5, // illustrative: height up a trunk (above a ground hunter's reach)
  FLUSHED_S: 40, // illustrative: a flushed animal counts as flushed (in the open, running) for hawkSuccess this long
  EJECT_MS: 7, // illustrative: speed at which an animal caught in a burning cell is carried out of it
  EJECT_MAX_M: 90,
  CUE_MIN: 0.02, // illustrative: smokeCue above which a fire forager notices the fire
  CUE_END: 0.004, // illustrative: below this for LEAVE_S, it leaves
  JOIN_PER_S: 0.5, // illustrative: join hazard per second at a full cue
  LEAVE_S: 90, // illustrative
  NEAR_FRONT_M: 250, // illustrative: "at the front" for the stats and the hawking-rate split
  TARGET_S: 4, // illustrative: a station is re-drawn this often (forageTarget draws along the front)
  HAWK_ALT_RATE: 6, // illustrative: m/s
  FRONT_HUNT_GAP_S: [4, 14], // illustrative: a forager at the front hunts again this soon (the plains gap, ECO.HUNT_GAP_S, is minutes)
    WALK_S: [20, 45], // illustrative
  WALK_MS: 0.8, // illustrative
  STICK_EVERY_S: 60, // forage.js: stickCarry is meant to be called about once per bird-minute at the front (it holds the 2% chance)
  STICK_KEEP_S: 30, // plan §8b: carries stay in the list this long for the map
  STICK_FRONT_M: 60, // illustrative: only birds this close to the front try (stickCarry itself needs the bird within 40 m)
  FRONT_R_M: 12, // illustrative (TOP-1): a frillneck 'meets' the front when a burning cell is this near (about one fire cell); one encounter per front pass
  MOVE_RUN_M: 80, // illustrative (TOP-1): a lizard changing trees dashes to another trunk within this (the model's trees are sparse; CLIMB_RUN_M would almost never find a second one)
  FRONT_RESET_M: 100, // illustrative: the encounter re-arms once the front is this far away again
  DOOM_MAX_S: 30, // illustrative: a lizard marked to die dies when flame reaches it, or after this at the latest
  FRILL_M: 8, FRILL_S: 4, // illustrative: a frillneck displays at a ground hunter this near, for this long
  PULL_S: 10, // illustrative: a cat re-reads the scars this often
  SCAR_ARRIVE_M: 30, // illustrative
  SCAR_STAY_S: 1500, // illustrative: a cat that has come to a scar keeps its range there this long
  DINGO_R_M: 500, // illustrative: a dingo this near a scar discourages a cat from going there (linear in distance)
  DINGO_SUPPRESS: 0.85, // illustrative: pull weight lost with a dingo on the scar
  DINGO_FLEE_M: 100, // illustrative: a cat within this of a dingo moves away
  DINGO_AVOID_S: 12, // illustrative
  PICK_S: 20, // illustrative: a grazer re-reads the green pick this often
  PICK_R_M: [80, 200, 350, 550, 750], // illustrative: how far a grazer looks for a scar
  PICK_MAX_AGE_S: 120 * 86400, // illustrative: green pick is gone by this age
  MAX_P: 0.95,
  KILL_LOG_MAX: 400,
});

/** Scenario scripts: terrain.js SCRIPT (igniteEarly, igniteLate, oldScar, eaglePass, groundIn). */
export const SCRIPT = T.SCRIPT;

export const SCENARIO_IDS = Object.freeze(['early-dry-burn', 'late-dry-wildfire', 'old-scar', 'no-fire']);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const FLUSHABLE = new Set([...COVER_PREY, ...GRAZERS, ID.FRILLNECK]);
const BURROW_SET = new Set(BURROWERS), CLIMB_SET = new Set(CLIMBERS), FORAGER_SET = new Set(FIRE_FORAGERS), STICK_SET = new Set(STICK_CARRIERS), SCAR_SET = new Set(SCAR_HUNTERS);
const GRAZER_SET = new Set(GRAZERS);
const FREEZERS = new Set([ID.CURLEW, ID.PIGEON, ID.QUAIL]); // cryptic ground birds: freeze, then flush at the last moment
const FLIERS = new Set([ID.CURLEW, ID.PIGEON, ID.QUAIL]); // flush by flying up and over the front
const WALKERS = new Set([ID.BLACK_KITE, ID.WHISTLING_KITE, ID.BROWN_FALCON]); // they walk the burnt ground behind the front
const PULLED = new Set([ID.CAT, ID.GOANNA]); // scarPull targets
const RAPTOR_CLASS = new Set([...FIRE_FORAGERS, ID.WEDGE_TAIL]);
const DOWN_KINDS = new Set(['burrow', 'rock', 'hollow']), CLIMB_KINDS = new Set(['tree', 'hollow']), MOUND_KINDS = new Set(['mound']), TREE_KINDS = new Set(['tree']);
const wrap360 = (d) => ((d % 360) + 360) % 360;

/**
 * ctx: { animals, seed, meta(a), fearMap(), fearOf(id), ecoOn(), speciesMap, time(), settle(a, m),
 *        api: { steer, hold, setAlt, speedOf(sid), startHunt(a, m, now, kind), huntKind(a), endHunt(a, m, now, why), softBlocked(x, y) } }
 */
export function createTopEndHooks(ctx) {
  const { animals, seed = 1, meta, speciesMap, api } = ctx;
  let rng = mulberry32(seed + 31);
  let season = Season.EARLY_DRY, wind = { dirDeg: 315, speedMs: 4 }; // wind from the SE (blows toward the NW) by default
  const toggles = { firehawks: false, dingoes: true };
  let fireKills = false; // TOP-1 'Fire kills reptiles': off = the front kills nobody (the baseline); a separate stream so the other rolls never move
  let rngF = mulberry32(seed + 77);
  const preburns = [];
  let fire = null;
  let burningN = 0; // sampled front size this step (0 = no fire burning)
  const sticks = [];
  let flushedN = 0, spotFires = 0, hawkKills = 0;
  const killsBy = { burnt: 0, unburnt: 0 };
  const S = { catScarS: 0, catUnburntS: 0, grazerScarS: 0, grazerUnburntS: 0 };
  const X = { // extensions (not in plan §8b): sim.topendHooks().ext(), read by the tests and the panel
    attempts: {}, hawkNearN: 0, hawkAwayN: 0, forNearS: 0, forAwayS: 0, preyS: { burnt: 0, unburnt: 0 }, escapeS: 0, downs: 0, climbs: 0, runs: 0, ejects: 0, freezeS: 0, thumps: 0, scarArrivals: 0, catFlee: 0, digs: 0, // digs: monitor attempts on burrowed prey (DIG-1)
  };
  const killLog = [];
  const home0 = new Map(animals.filter((a) => a.speciesId === ID.DINGO).map((a) => [a.id, { x: a.x, y: a.y }]));

  // ---------- the fire ----------
  function makeFire() {
    fire = createFire({ seed: seed + 41, season, wind: { ...wind }, fuelAt: T.fuelAt, burnableAt: T.burnableAt });
    for (const p of preburns) fire.preburn(p.fn, p.ageS, Season.LATE_DRY);
    T.setFireSource(fire);
    burningN = 0;
  }
  makeFire();
  const bind = () => T.setFireSource(fire);

  // ---------- refuges (static, from the terrain) ----------
  const RC = 50, RN = Math.ceil((2 * FRAME_HALF_M) / RC);
  const refGrid = new Map();
  for (const r of T.refuges()) {
    const k = clamp(Math.floor((r.y + FRAME_HALF_M) / RC), 0, RN - 1) * RN + clamp(Math.floor((r.x + FRAME_HALF_M) / RC), 0, RN - 1);
    (refGrid.get(k) || refGrid.set(k, []).get(k)).push(r);
  }
  /** Nearest refuge of the given kinds within maxM, or null. */
  function nearestRefuge(kinds, x, y, maxM, skip = null, weight = null) {
    const ci = Math.floor((x + FRAME_HALF_M) / RC), cj = Math.floor((y + FRAME_HALF_M) / RC), R = Math.ceil(maxM / RC);
    let best = null, bd = weight ? Infinity : maxM; // with a weight the choice is by weighted distance; reach stays the raw maxM
    for (let j = cj - R; j <= cj + R; j++) {
      for (let i = ci - R; i <= ci + R; i++) {
        if (i < 0 || j < 0 || i >= RN || j >= RN) continue;
        for (const r of refGrid.get(j * RN + i) || []) {
          if (!kinds.has(r.kind) || (skip && skip === r)) continue;
          const d0 = Math.hypot(r.x - x, r.y - y), d = weight ? d0 * weight(r) : d0;
          if (d < bd && d0 < maxM) { bd = d; best = r; }
        }
      }
    }
    return best;
  }

  // ---------- helpers ----------
  const zOf = (m) => m.te || (m.te = { mode: null, nextScan: 0, fd: Infinity });
  const grounded = (a) => !(a.alt > 0.05) || a.state === 'perch';
  const stateAt = (x, y) => fire.stateAt(x, y);
  const isFlushed = (t, now) => { const mt = meta(t), z = mt && mt.te; return !!z && z.flushedAt !== undefined && now - z.flushedAt <= HOOK.FLUSHED_S && z.mode !== 'down' && z.mode !== 'climb'; };
  const dirAngle = (d, x, y) => {
    if (typeof d === 'number' && Number.isFinite(d)) return d;
    if (d && Number.isFinite(d.x) && Number.isFinite(d.y) && (d.x || d.y)) return Math.atan2(d.y, d.x);
    const h = fire.heading(x, y);
    return Math.atan2(-h.y, -h.x);
  };
  const raiseFear = (id, v) => { const Fm = ctx.fearMap(); Fm.set(id, Math.max(Fm.get(id) || 0, v)); };
  const spd = (sid) => api.speedOf(sid);
  const inFrame = (x, y) => Math.abs(x) < FRAME_HALF_M - 3 && Math.abs(y) < FRAME_HALF_M - 3;

  /** Take over an animal for a fire reaction: leave whatever it was doing. */
  function seize(a, m, now) {
    if (m.hunt || m.mode === 'feed' || m.mode === 'scavenge') api.endHunt(a, m, now, null);
    m.mode = 'forage'; m.target = null; m.fleeAng = null; m.mobUntil = 0; m.guardUntil = 0;
  }
  function release(a, m, z) {
    z.mode = null; z.ref = null;
    if (m.mode === 'hidden') m.mode = 'forage';
    if (a.alt !== undefined && !(m.cruiseAlt > 0)) delete a.alt;
    a.state = 'forage'; m.v = 0;
    ctx.settle(a, m);
  }

  // ---------- an animal in a burning cell is carried to the nearest cell that is not ----------
  function eject(a, m, z, dt) {
    // Keep the chosen way out while it is not burning: re-picking every step let an animal circle inside a wide late-dry front.
    let best = z.ejT && stateAt(z.ejT.x, z.ejT.y) !== Burn.BURNING ? z.ejT : null;
    // Through the flames to black ground first (the front's depth is a few cells; running ahead of a late-dry head loses the race),
    // then any unburnt ground.
    for (let r = 5; r <= HOOK.EJECT_MAX_M && !best; r += 5) {
      for (const want of [Burn.BURNT, Burn.UNBURNT]) {
        for (let k = 0; k < 16; k++) {
          const ang = (k / 16) * Math.PI * 2 + (z.ejA || 0), x = a.x + Math.cos(ang) * r, y = a.y + Math.sin(ang) * r;
          if (!inFrame(x, y)) continue;
          if (stateAt(x, y) === want) { best = { x, y, st: want }; break; }
        }
        if (best) break;
      }
    }
    z.ejA = z.ejA || 0;
    if (!best) { for (let r = 5; r <= HOOK.EJECT_MAX_M && !best; r += 5) for (let k = 0; k < 16; k++) { const ang = (k / 16) * Math.PI * 2, x = a.x + Math.cos(ang) * r, y = a.y + Math.sin(ang) * r; if (inFrame(x, y) && stateAt(x, y) !== Burn.BURNING) { best = { x, y }; break; } } }
    if (!best) return;
    if (best !== z.ejT) { // aim a few metres beyond the found point so the animal ends well inside the safe cell, not on its edge
      const dx = best.x - a.x, dy = best.y - a.y, L = Math.hypot(dx, dy) || 1;
      best = { x: best.x + (dx / L) * 4, y: best.y + (dy / L) * 4 };
      if (!inFrame(best.x, best.y) || stateAt(best.x, best.y) === Burn.BURNING) best = { x: best.x - (dx / L) * 4, y: best.y - (dy / L) * 4 };
      z.ejT = best;
    }
    const d = Math.hypot(best.x - a.x, best.y - a.y) || 1e-6, v = Math.max(HOOK.EJECT_MS, spd(a.speciesId)[2] * 1.2), s = Math.min(d, v * dt);
    if (m.hunt || m.mode === 'feed' || m.mode === 'scavenge') api.endHunt(a, m, ctx.time(), null);
    a.x += ((best.x - a.x) / d) * s; a.y += ((best.y - a.y) / d) * s;
    m.hd = Math.atan2(best.y - a.y, best.x - a.x); m.v = v; a.state = 'flee';
    raiseFear(a.id, 0.7);
    X.ejects++;
  }

  // ---------- TOP-2: refuge safety follows the cover around the refuge ----------
  const refugeCover = (x, y) => F.refugeCover((px, py) => fire.coverFactor(px, py), x, y, REFUGE_COVER.RADIUS_M);
  /** Distance multiplier for a burrow: 1 with full cover all round, 1 / PREF_FLOOR with none (illustrative; tables.js REFUGE_COVER). */
  const burrowWeight = (r) => 1 / (REFUGE_COVER.PREF_FLOOR + (1 - REFUGE_COVER.PREF_FLOOR) * refugeCover(r.x, r.y));
  /** The cover that decides a hunt on prey t: a burrower (rat, mouse, bandicoot, quoll) is judged by the cover round its burrow (refugeCover: its safety is the patch it can reach,
   *  not the one cell it stands on); every other prey by the cover of its own cell. This is the only place cover enters the capture roll, so the cat's rate and the other
   *  hunters' sqrt term below each read this one number and nothing stacks. */
  const huntCover = (t) => clamp(BURROW_SET.has(t.speciesId) ? refugeCover(t.x, t.y) : fire.coverFactor(t.x, t.y), 0, 1);

  // ---------- prey at the front ----------
  function react(a, m, z, r, now) {
    const sid = a.speciesId;
    flushedN++; z.flushedAt = now; z.since = now;
    seize(a, m, now);
    let kinds = null, rad = 0, intent = null;
    if (BURROW_SET.has(sid)) { kinds = DOWN_KINDS; rad = HOOK.BURROW_RUN_M; intent = 'down'; }
    if (CLIMB_SET.has(sid)) {
      const rc = nearestRefuge(CLIMB_KINDS, a.x, a.y, HOOK.CLIMB_RUN_M), rd = intent ? nearestRefuge(DOWN_KINDS, a.x, a.y, HOOK.BURROW_RUN_M) : null;
      if (!intent || (rc && (!rd || Math.hypot(rc.x - a.x, rc.y - a.y) < Math.hypot(rd.x - a.x, rd.y - a.y)))) { kinds = CLIMB_KINDS; rad = HOOK.CLIMB_RUN_M; intent = 'climb'; }
    }
    if (intent) {
      // TOP-2: a flushed burrower weighs each burrow by the cover around it (Leahy 2015: survivors denned in unburnt patches), not by distance alone
      const ref = nearestRefuge(kinds, a.x, a.y, rad, null, intent === 'down' ? burrowWeight : null);
      if (ref) { z.mode = 'refuge'; z.intent = intent; z.ref = ref; return; }
      if (intent === 'down') { z.mode = 'down'; a.state = 'down'; m.mode = 'hidden'; m.v = 0; X.downs++; return; } // no burrow near: dig in where it stands
    }
    z.mode = 'run'; z.ang = dirAngle(r.dir, a.x, a.y); z.runUntil = now + HOOK.RUN_MAX_S; X.runs++;
    if (FLIERS.has(sid)) z.fly = true;
  }

  function preyControl(a, m, z, dt, now) {
    const sid = a.speciesId, sp = speciesMap[sid];
    const scanNow = now >= z.nextScan;
    if (scanNow) { z.nextScan = now + HOOK.SCAN_S * (0.8 + 0.4 * ((a.id.length * 7 + (a.id.charCodeAt(a.id.length - 1) || 0)) % 5) / 5); z.fd = burningN ? fire.frontDistance(a.x, a.y) : Infinity; }
    if (fireKills && sid === ID.FRILLNECK) { const h = frillFire(a, m, z, now, scanNow); if (h) return true; }
    if (z.mode) { X.escapeS += dt; return runMode(a, m, z, dt, now, scanNow); }
    // Frill-necked lizard cornered on the ground by a ground hunter: it stands and opens the frill (the display pose and figure) for a few
    // seconds instead of running (review look S1; the behaviour is the species' well-known threat display; distance and time illustrative).
    if (sid === ID.FRILLNECK && !(a.alt > 0.05)) {
      if (scanNow && !(z.frillUntil > now)) for (const q of groundHunters) if (!q.taken && Math.hypot(q.x - a.x, q.y - a.y) < HOOK.FRILL_M) { z.frillUntil = now + HOOK.FRILL_S; X.frills = (X.frills || 0) + 1; raiseFear(a.id, 0.5); break; }
      if (z.frillUntil > now) { a.state = 'frill'; api.hold(a, m, dt); return true; }
    }
    if (burningN && z.fd < HOOK.SENSE_M && m.mode !== 'taken' && !m.script) {
      if (scanNow) {
        const r = F.frontFlush(a, fire);
        if (r && r.flushP > 0 && rng() < 1 - Math.pow(1 - clamp(r.flushP, 0, 1), HOOK.SCAN_S)) { react(a, m, z, r, now); if (z.mode) { X.escapeS += dt; return runMode(a, m, z, dt, now, true); } }
      }
      const [vF, vT] = spd(sid);
      if (FREEZERS.has(sid) && z.fd < HOOK.FREEZE_M && m.mode !== 'hunt') { a.state = 'freeze'; api.hold(a, m, dt); m.mode = 'forage'; X.freezeS += dt; raiseFear(a.id, 0.35); return true; }
      if (sid === ID.WALLABY && z.fd < HOOK.THUMP_M && !z.thumped) {
        z.thumped = true; z.thumpUntil = now + HOOK.THUMP_S; X.thumps++;
        for (const b of animals) if (!b.taken && b.speciesId === ID.WALLABY && b !== a && Math.hypot(b.x - a.x, b.y - a.y) < 150) raiseFear(b.id, 0.3);
      }
      if (z.thumpUntil > now) { a.state = 'thump'; api.hold(a, m, dt); return true; }
      if (GRAZER_SET.has(sid) && z.fd < HOOK.AVOID_M && (m.mode === 'forage' || m.mode === 'rest' || m.mode === 'rise')) { // walk away from the front, staying ahead of it
        seize(a, m, now);
        const h = fire.heading(a.x, a.y);
        a.state = 'alert'; api.steer(a, m, Math.atan2(h.y, h.x), vT, dt, false, 0.5);
        raiseFear(a.id, 0.25);
        return true;
      }
    } else if (z.thumped && z.fd > HOOK.AVOID_M * 1.5) z.thumped = false;
    if (GRAZER_SET.has(sid) && m.mode === 'forage') return greenPick(a, m, z, dt, now, scanNow);
    void sp;
    return false;
  }

  // ---------- TOP-1: a frillneck's meeting with the front (Griffiths & Christian 1996; tables.js FRILL_FIRE) ----------
  const pick = (mix, u) => { let c = 0; for (const k of ['stay', 'move', 'mound', 'ground']) { c += mix[k]; if (u < c) return k; } return 'ground'; };
  /** One draw per front pass (per encounter, not per lizard in frame): choose stay / move tree / mound / ground; mound users never die, the rest die with the season's deathP. True = handled (dead). */
  function frillFire(a, m, z, now, scanNow) {
    if (z.doom) { // marked to die: dies when flame reaches it (or after DOOM_MAX_S)
      if (a.taken) return true;
      if (stateAt(a.x, a.y) === Burn.BURNING || z.fd < 2 || now >= z.doom) { frillDie(a, m, z, now); return true; }
      return false;
    }
    if (!scanNow) return false;
    if (z.fireDone) { if (!burningN || z.fd > HOOK.FRONT_RESET_M) z.fireDone = false; return false; }
    if (!burningN || !(z.fd <= HOOK.FRONT_R_M) || m.mode === 'taken' || m.script || a.taken) return false;
    const row = FRILL_FIRE[season === Season.LATE_DRY ? 'late' : 'early'], st = (X.frillFire || (X.frillFire = {}))[season === Season.LATE_DRY ? 'late' : 'early'] || (X.frillFire[season === Season.LATE_DRY ? 'late' : 'early'] = { n: 0, stay: 0, move: 0, mound: 0, ground: 0, deaths: 0, moundDeaths: 0 });
    let choice = pick(row.mix, rngF());
    let ref = null;
    if (choice === 'mound') { ref = nearestRefuge(MOUND_KINDS, a.x, a.y, HOOK.CLIMB_RUN_M); if (!ref) choice = 'ground'; } // no mound within reach: caught on the ground
    else if (choice === 'stay' || choice === 'move') {
      const own = nearestRefuge(TREE_KINDS, a.x, a.y, HOOK.CLIMB_RUN_M);
      ref = choice === 'move' ? nearestRefuge(TREE_KINDS, a.x, a.y, HOOK.MOVE_RUN_M, own) || own : own;
      if (choice === 'move' && ref === own) choice = 'stay'; // no other tree in reach
    }
    z.fireDone = true; z.fireChoice = choice; st.n++; st[choice]++;
    seize(a, m, now); flushedN++; z.flushedAt = now; z.since = now;
    if (ref) { z.mode = 'refuge'; z.intent = choice === 'mound' ? 'down' : 'climb'; z.ref = ref; }
    else if (choice === 'stay') { z.mode = 'climb'; a.state = 'climb'; } // no trunk in reach: it clings where it is
    else { z.mode = 'run'; z.ang = dirAngle(null, a.x, a.y); z.runUntil = now + HOOK.RUN_MAX_S; X.runs++; }
    if (choice !== 'mound' && rngF() < row.deathP) z.doom = now + HOOK.DOOM_MAX_S;
    return false;
  }
  function frillDie(a, m, z, now) {
    const row = X.frillFire[season === Season.LATE_DRY ? 'late' : 'early'];
    if (m.hunt || m.mode === 'feed' || m.mode === 'scavenge') api.endHunt(a, m, now, null);
    m.hunt = null; m.target = null; m.v = 0; m.killId = null;
    a.taken = true; a.dead = true; a.state = 'taken'; delete a.strike; m.mode = 'taken'; m.respawnAt = Infinity;
    z.doom = 0; z.mode = null;
    X.frillDeaths = (X.frillDeaths || 0) + 1;
    if (row) { row.deaths++; if (z.fireChoice === 'mound') row.moundDeaths++; }
    snapMemo = null;
  }

  /** The running, hiding and climbing reactions. True = handled. */
  function runMode(a, m, z, dt, now, scanNow) {
    const sid = a.speciesId, [, vT, vFl] = spd(sid);
    if (z.mode === 'refuge') { // running to a burrow, crack, hollow or trunk
      const ref = z.ref, d = Math.hypot(ref.x - a.x, ref.y - a.y);
      a.state = 'flee'; raiseFear(a.id, 0.65);
      if (d <= 1.5 || now - z.since > HOOK.RUN_MAX_S) { z.mode = z.intent; z.since = now; a.x = d <= 1.5 ? ref.x : a.x; a.y = d <= 1.5 ? ref.y : a.y; if (z.mode === 'down') X.downs++; else X.climbs++; return true; }
      api.steer(a, m, Math.atan2(ref.y - a.y, ref.x - a.x), vFl, dt, false, 1, d);
      return true;
    }
    if (z.mode === 'down' || z.mode === 'climb') {
      m.mode = 'hidden'; m.v = 0; m.target = null;
      if (z.mode === 'down') { a.state = 'down'; if (a.alt !== undefined && !(m.cruiseAlt > 0)) delete a.alt; } else { a.state = 'climb'; api.setAlt(a, HOOK.CLIMB_ALT_M, dt, 2); }
      raiseFear(a.id, 0.3);
      if (scanNow && now - z.since >= HOOK.DOWN_MIN_S) {
        const st = stateAt(a.x, a.y), burnt = st === Burn.BURNT;
        if (!burningN || now - z.since > HOOK.DOWN_MAX_S || (burnt && z.fd > HOOK.DOWN_BURNT_M) || (!burnt && st !== Burn.BURNING && z.fd > HOOK.DOWN_OPEN_M)) { release(a, m, z); return true; }
      }
      return true;
    }
    if (z.mode === 'run') {
      a.state = 'flee'; raiseFear(a.id, 0.65);
      if (z.fly) api.setAlt(a, 6, dt, 4);
      const onBlack = stateAt(a.x, a.y) === Burn.BURNT && z.fd > HOOK.BURNT_STOP_M;
      if (scanNow && (!burningN || z.fd > HOOK.RUN_SAFE_M || onBlack || now > z.runUntil)) { z.mode = z.fly && a.alt > 0.05 ? 'land' : null; if (!z.mode) release(a, m, z); return true; }
      if (m.hunt) api.endHunt(a, m, now, null);
      api.steer(a, m, z.ang, vFl, dt, !!z.fly, 1);
      return true;
    }
    if (z.mode === 'land') { // a flushed bird comes down, not into flames
      a.state = 'flee';
      if (stateAt(a.x, a.y) === Burn.BURNING) { api.steer(a, m, z.ang, vFl, dt, true, 1); return true; }
      api.setAlt(a, 0, dt, 4);
      api.steer(a, m, m.hd, Math.max(1, vT * 0.5), dt, true, 0.5);
      if (!(a.alt > 0.05)) { z.mode = null; z.fly = false; release(a, m, z); }
      return true;
    }
    z.mode = null;
    return false;
  }

  /** A grazer goes to a scar older than GREEN_PICK_S (green pick) within reach. */
  function greenPick(a, m, z, dt, now, scanNow) {
    const [, vT] = spd(a.speciesId);
    if (z.pick) {
      const d = Math.hypot(z.pick.x - a.x, z.pick.y - a.y);
      if (d < 20 || now > z.pick.until) { m.home = { x: a.x, y: a.y }; z.pick = null; z.nextPick = now + HOOK.PICK_S; return false; }
      a.state = 'forage'; api.steer(a, m, Math.atan2(z.pick.y - a.y, z.pick.x - a.x), vT, dt, false, 0.3, d);
      return true;
    }
    if (!scanNow || now < (z.nextPick || 0)) return false;
    z.nextPick = now + HOOK.PICK_S * (0.8 + 0.4 * rng());
    const age = fire.burntAgeAt(a.x, a.y);
    if (age > GREEN_PICK_S && age < HOOK.PICK_MAX_AGE_S) return false; // already on green pick
    for (const r of HOOK.PICK_R_M) {
      const off = rng() * 0.26;
      for (let k = 0; k < 24; k++) {
        const ang = off + (k / 24) * Math.PI * 2, x = a.x + Math.cos(ang) * r, y = a.y + Math.sin(ang) * r;
        if (!inFrame(x, y)) continue;
        const ag = fire.burntAgeAt(x, y);
        if (ag > GREEN_PICK_S && ag < HOOK.PICK_MAX_AGE_S && stateAt(x, y) === Burn.BURNT) { z.pick = { x, y, until: now + 600 }; return false; }
      }
    }
    return false;
  }

  // ---------- fire foragers ----------
  function foragerControl(a, m, z, dt, now) {
    const sid = a.speciesId;
    const scanNow = now >= z.nextScan;
    if (scanNow) { z.nextScan = now + HOOK.SCAN_S * 2; z.fd = burningN ? fire.frontDistance(a.x, a.y) : Infinity; }
    if (!z.mode) {
      if (!burningN || !scanNow || (m.mode !== 'forage' && m.mode !== 'perch') || m.script) return false;
      const cue = fire.smokeCue(a.x, a.y, a.alt ?? 20);
      if (!(cue >= HOOK.CUE_MIN) || rng() >= 1 - Math.exp(-HOOK.JOIN_PER_S * cue * HOOK.SCAN_S * 2)) return false;
      z.mode = 'attend'; z.alt0 = a.alt; z.wasPerch = m.mode === 'perch'; z.lowSince = null; z.tgt = null; z.tgtAt = -Infinity; z.nextStick = now + 5 + rng() * HOOK.STICK_EVERY_S;
      if (m.mode === 'perch') m.mode = 'forage';
    }
    // time near and away from the front (the hawking-rate split)
    if (z.fd < HOOK.NEAR_FRONT_M) X.forNearS += dt; else X.forAwayS += dt;
    if (m.mode !== 'forage') return false; // hunting, chasing, feeding: the sim's own machinery
    if (scanNow) {
      const cue = burningN ? fire.smokeCue(a.x, a.y, a.alt ?? 20) : 0;
      if (cue < HOOK.CUE_END) { z.lowSince = z.lowSince ?? now; } else z.lowSince = null;
      if (!burningN) z.lowSince = z.lowSince ?? now;
      if (z.lowSince !== null && now - z.lowSince > HOOK.LEAVE_S) { // back to what it was doing
        z.mode = null; z.walk = null;
        if (z.wasPerch && m.perchHome) m.mode = 'return'; else if (z.alt0 !== undefined) m.cruiseAlt = z.alt0;
        return false;
      }
    }
    const [vF, vT] = spd(sid);
    // a hunt due now (the front is a short-gap place to hunt)
    if (ctx.ecoOn() && ctx.fearOf(a.id) < ECO.HUNT_MAX_F) {
      if (z.fd < HOOK.NEAR_FRONT_M && m.nextHuntAt > now + HOOK.FRONT_HUNT_GAP_S[1]) m.nextHuntAt = now + HOOK.FRONT_HUNT_GAP_S[0] + rng() * (HOOK.FRONT_HUNT_GAP_S[1] - HOOK.FRONT_HUNT_GAP_S[0]);
      if (now >= m.nextHuntAt && api.startHunt(a, m, now, api.huntKind(a))) return false;
    }
    // firehawks: a stick carried ahead of the front (toggle, default off)
    if (toggles.firehawks && STICK_SET.has(sid) && now >= z.nextStick && z.fd < HOOK.STICK_FRONT_M) {
      z.nextStick = now + HOOK.STICK_EVERY_S * (0.7 + 0.6 * rng());
      const pt = F.stickCarry(a, fire, rng);
      if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y) && stateAt(pt.x, pt.y) === Burn.UNBURNT) {
        fire.ignite(pt.x, pt.y); spotFires++;
        sticks.push({ x0: pt.x0 ?? a.x, y0: pt.y0 ?? a.y, x1: pt.x, y1: pt.y, t: now });
      }
    }
    // ground bout behind the front
    if (z.walk) {
      if (now > z.walk.until) { z.walk = null; }
      else {
        if (a.alt > 0.05) { api.setAlt(a, 0, dt, 4); a.state = 'transit'; api.steer(a, m, Math.atan2(z.walk.y - a.y, z.walk.x - a.x), vT, dt, true, 0.5); return true; }
        const d = Math.hypot(z.walk.x - a.x, z.walk.y - a.y);
        a.state = 'walk-burnt';
        if (d > 15 || now > (z.walk.nextLeg || 0)) { if (d <= 15) { z.walk.nextLeg = now + 4 + rng() * 6; z.walk.x += (rng() - 0.5) * 40; z.walk.y += (rng() - 0.5) * 40; } api.steer(a, m, Math.atan2(z.walk.y - a.y, z.walk.x - a.x), HOOK.WALK_MS, dt, false, 0.2, d); } else api.hold(a, m, dt);
        return true;
      }
    }
    if (now - z.tgtAt > HOOK.TARGET_S) {
      z.tgtAt = now;
      const t = F.forageTarget(a, fire, rng);
      if (t && Number.isFinite(t.x)) z.tgt = t;
      if (z.tgt && z.tgt.mode === 'walk-burnt') { // forage.js: a station on the black ground behind the front (kites and the falcon walk it; the kookaburra hawks instead)
        if (WALKERS.has(sid)) z.walk = { x: z.tgt.x, y: z.tgt.y, until: now + HOOK.WALK_S[0] + rng() * (HOOK.WALK_S[1] - HOOK.WALK_S[0]) };
        else z.tgt = { ...z.tgt, alt: 10 };
      }
    }
    if (!z.tgt) return false;
    const d = Math.hypot(z.tgt.x - a.x, z.tgt.y - a.y);
    a.state = d < 80 ? 'hawk' : 'transit';
    api.setAlt(a, z.tgt.alt ?? 10, dt, HOOK.HAWK_ALT_RATE);
    api.steer(a, m, Math.atan2(z.tgt.y - a.y, z.tgt.x - a.x), d > 60 ? vT : Math.max(vF, 3), dt, true, 0.5, d);
    return true;
  }

  // ---------- scar hunters ----------
  function scarControl(a, m, z, dt, now) {
    const sid = a.speciesId;
    if (m.mode !== 'forage' || m.script) { if (z.mode === 'avoid') z.mode = null; return false; }
    const [, vT, vFl] = spd(sid);
    if (sid === ID.CAT && toggles.dingoes) {
      const nd = nearestOf(ID.DINGO, a.x, a.y);
      if (nd && nd.d < HOOK.DINGO_FLEE_M) { // a cat moves away from a dingo (intraguild fear)
        if (z.mode !== 'avoid') X.catFlee++;
        z.mode = 'avoid'; z.until = now + HOOK.DINGO_AVOID_S; z.scar = null; z.nextPull = now + 60;
        z.ang = Math.atan2(a.y - nd.a.y, a.x - nd.a.x);
      }
    }
    if (z.mode === 'avoid') {
      if (now > z.until) { z.mode = null; return false; }
      a.state = 'flee'; api.steer(a, m, z.ang, vFl, dt, false, 1); return true;
    }
    if (z.scar) {
      const d = Math.hypot(z.scar.x - a.x, z.scar.y - a.y);
      if (d < HOOK.SCAR_ARRIVE_M || now > z.scar.until) { if (d < HOOK.SCAR_ARRIVE_M) { m.home = { x: z.scar.x, y: z.scar.y }; if (sid === ID.CAT && m.den) { z.den0 = z.den0 || m.den; m.den = { x: z.scar.x, y: z.scar.y }; } if (z.scar.extentM) { z.homeR0 = z.homeR0 || m.homeR; m.homeR = clamp(z.scar.extentM * 0.8, 60, z.homeR0); } z.stayUntil = now + HOOK.SCAR_STAY_S; X.scarArrivals++; } z.scar = null; return false; }
      a.state = 'transit'; api.steer(a, m, Math.atan2(z.scar.y - a.y, z.scar.x - a.x), vT, dt, false, 0.3, d);
      return true;
    }
    if (z.den0 && now >= (z.stayUntil || 0)) { m.den = z.den0; z.den0 = null; }
    if (z.homeR0 && now >= (z.stayUntil || 0)) { m.homeR = z.homeR0; z.homeR0 = null; } // range back to territory size // the stay is over: the territory tether returns
    if (now >= (z.nextPull || 0) && now >= (z.stayUntil || 0)) {
      z.nextPull = now + HOOK.PULL_S * (0.8 + 0.4 * rng());
      const pull = F.scarPull(sid, fire, a.x, a.y);
      // Cats' scar trips are extraterritorial (McGregor et al. 2016: expeditions up to 12.5 km beyond the home range, RESEARCH §22.2), so the
      // site-fidelity tether does not gate them; on arrival the den moves to the scar for the stay and returns afterwards.
      if (pull && Number.isFinite(pull.x) && (sid === ID.CAT || !m.den || Math.hypot(pull.x - m.den.x, pull.y - m.den.y) <= m.denR)) {
        let w = clamp(pull.w ?? 1, 0, 1);
        if (sid === ID.CAT && toggles.dingoes) { const nd = nearestOf(ID.DINGO, pull.x, pull.y); if (nd) w *= 1 - HOOK.DINGO_SUPPRESS * clamp(1 - nd.d / HOOK.DINGO_R_M, 0, 1); }
        if (rng() < w) z.scar = { x: pull.x, y: pull.y, extentM: pull.extentM, until: now + 1200 };
      }
    }
    return false;
  }
  const dingoes = animals.filter((q) => q.speciesId === ID.DINGO);
  const groundHunters = animals.filter((q) => q.speciesId === ID.CAT || q.speciesId === ID.DINGO || q.speciesId === ID.GOANNA || q.speciesId === ID.KING_BROWN);
  function nearestOf(sid, x, y) {
    if (sid !== ID.DINGO) return null;
    let best = null, bd = Infinity;
    for (const q of dingoes) { if (q.taken) continue; const d = Math.hypot(q.x - x, q.y - y); if (d < bd) { bd = d; best = q; } }
    return best ? { a: best, d: bd } : null;
  }

  // ---------- control: early in the sim's per-animal update ----------
  /** True = handled here (the sim does nothing else for this animal this sub-step). */
  function control(a, m, dt, now) {
    if (a.taken) return false;
    const z = zOf(m), sid = a.speciesId;
    if (burningN && z.mode !== 'down' && z.mode !== 'climb' && grounded(a) && stateAt(a.x, a.y) === Burn.BURNING) { eject(a, m, z, dt); return true; }
    z.ejT = null; // out of the flames: the next escape picks afresh
    if (FLUSHABLE.has(sid)) return preyControl(a, m, z, dt, now);
    if (FORAGER_SET.has(sid)) return foragerControl(a, m, z, dt, now);
    if (PULLED.has(sid)) return scarControl(a, m, z, dt, now);
    return false;
  }

  // ---------- the sim's per-sub-step calls ----------
  function begin() { bind(); }
  function step(now, dt) {
    fire.step(dt);
    burningN = fire.front().length;
    for (let i = sticks.length - 1; i >= 0; i--) if (now - sticks[i].t > HOOK.STICK_KEEP_S) sticks.splice(i, 1);
    // exposure seconds by the cell an animal stands on
    for (const a of animals) {
      if (a.taken || !grounded(a)) continue;
      const sid = a.speciesId;
      const isCat = sid === ID.CAT, isGr = GRAZER_SET.has(sid), isPrey = COVER_PREY.includes(sid);
      if (!isCat && !isGr && !isPrey) continue;
      const st = stateAt(a.x, a.y);
      if (isCat) { if (st === Burn.BURNT && fire.burntAgeAt(a.x, a.y) < SCAR_FRESH_S) S.catScarS += dt; else if (st === Burn.UNBURNT) S.catUnburntS += dt; }
      else if (isGr) { if (st === Burn.BURNT && fire.burntAgeAt(a.x, a.y) >= GREEN_PICK_S) S.grazerScarS += dt; else if (st === Burn.UNBURNT) S.grazerUnburntS += dt; } // 'on green pick' = scars past GREEN_PICK_S (review N3)
      else if (st === Burn.BURNT) X.preyS.burnt += dt; else if (st === Burn.UNBURNT) X.preyS.unburnt += dt;
    }
  }

  // ---------- captures ----------
  /** Capture probability on the prey's cell: a flushed animal in the open falls to hawking (hawkSuccess); a hunter that works the open does better as the cover goes. */
  function captureP(a, t, p, now) {
    const sid = a.speciesId, cf = huntCover(t);
    if (BURROW_SET.has(t.speciesId)) countRefuge(cf);
    // DIG-1: a monitor digging a burrower out of its burrow. sim.js attemptCapture already applied the burrow safety of the monitor's guild (0.4, illustrative, tables.js);
    // here that safety is scaled by the cover round the burrow (refugeCover, the same number as above): full cover keeps 0.4, bare ground 0.4 x PREF_FLOOR (0.16), so a
    // burrow in unburnt cover is safer. This replaces the scar sqrt term for the dig (the cover is counted once).
    if (sid === ID.GOANNA && BURROW_SET.has(t.speciesId) && meta(t).mode === 'hidden') {
      const s0 = TE_REFUGE_SAFETY.burrow['pyric-digger'], s1 = s0 * (REFUGE_COVER.PREF_FLOOR + (1 - REFUGE_COVER.PREF_FLOOR) * cf);
      X.digs++;
      return clamp(p * (1 - s1) / (1 - s0), 0, ECO.CAPTURE_MAX_P);
    }
    if (FORAGER_SET.has(sid) && isFlushed(t, now)) {
      const h = F.hawkSuccess(sid, t.speciesId, true);
      if (Number.isFinite(h)) return clamp(h, 0, ECO.CAPTURE_MAX_P);
    }
    // Cats: the measured per-hunt success itself (McGregor 2015: 17% with prey in dense grass or complex rock, 70% in the open), interpolated
    // by the prey's cover (a burrower: the cover round its burrow, TOP-2); it already includes the prey's escapes, so D and the refuge terms are not applied on top (release review S2).
    if (sid === ID.CAT) return clamp(F.openSuccessMult(cf), 0, ECO.CAPTURE_MAX_P);
    // Fire foragers: burnt ground is where they catch most (black kites took 16 times more prey per hour walking burnt ground than in the
    // air, Jacobs et al. 2026 preprint); the direction is measured, the size of the boost borrows the cat's open/cover ratio (illustrative).
    // Other scar hunters (dingo, monitor, eagle): cover loss helps, by an unmeasured amount; illustrative, half the cat's effect on a log
    // scale (sqrt of the ratio, at most about 2x). Leahy et al. 2015 (20.8 times the unburnt predation risk after the hot fire) gives the direction, not a size.
    if (SCAR_SET.has(sid) || FORAGER_SET.has(sid)) {
      const m1 = F.openSuccessMult(1), mc = F.openSuccessMult(cf);
      if (m1 > 0 && Number.isFinite(mc)) return clamp(p * (FORAGER_SET.has(sid) ? mc / m1 : Math.sqrt(mc / m1)), 0, ECO.CAPTURE_MAX_P);
    }
    return p;
  }
  /** Burrower attempts by the refugeCover at the prey (ext().refuge: n, mean cover, share under 0.5). */
  function countRefuge(rc) { const R = (X.refuge ||= { n: 0, rcSum: 0, lowCover: 0 }); R.n++; R.rcSum += rc; if (rc < 0.5) R.lowCover++; }
  const cls = (sid) => (RAPTOR_CLASS.has(sid) ? 'raptor' : sid === ID.CAT ? 'cat' : 'other');
  function coverOf(t) { const st = stateAt(t.x, t.y); return st === Burn.BURNT || st === Burn.BURNING ? 'burnt' : 'unburnt'; }
  function onAttempt(a, t, p, ok, now) {
    if (!COVER_PREY.includes(t.speciesId)) return;
    const c = cls(a.speciesId), cv = coverOf(t), E = ((X.attempts[c] ||= {})[cv] ||= { n: 0, k: 0, p: 0 });
    E.n++; E.p += p; if (ok) E.k++;
    if (FORAGER_SET.has(a.speciesId)) { const z = meta(a).te; if (z && z.fd < HOOK.NEAR_FRONT_M) X.hawkNearN++; else X.hawkAwayN++; }
  }
  function onKill(a, t, now, ev) {
    const cv = coverOf(t), fl = isFlushed(t, now);
    killsBy[cv]++;
    if (FORAGER_SET.has(a.speciesId) && fl) hawkKills++;
    if (ev) { ev.cover = cv; ev.flushed = fl; }
    killLog.push({ t: now, predator: a.speciesId, prey: t.speciesId, cover: cv, flushed: fl });
    if (killLog.length > HOOK.KILL_LOG_MAX) killLog.shift();
  }

  // ---------- toggles, setters, scenarios ----------
  function parkDingoes() {
    const now = ctx.time();
    for (const a of dingoes) {
      const m = meta(a);
      if (!m || a.taken && a.removed) continue;
      if (m.hunt || m.mode === 'feed' || m.mode === 'scavenge') api.endHunt(a, m, now, null);
      m.hunt = null; m.target = null; m.v = 0; m.killId = null;
      a.taken = true; a.removed = true; a.state = 'taken'; delete a.strike; m.mode = 'taken'; m.respawnAt = Infinity;
    }
  }
  function unparkDingoes() {
    for (const a of dingoes) {
      const m = meta(a), h = home0.get(a.id);
      if (!m || !a.removed) continue;
      delete a.taken; delete a.removed; delete a.strike;
      a.x = h.x; a.y = h.y; a.state = 'forage'; m.mode = 'forage'; m.respawnAt = 0; m.home = { x: h.x, y: h.y };
      if (m.den) { m.den = { x: h.x, y: h.y }; }
    }
  }
  function setDingoes(on) { snapMemo = null; toggles.dingoes = !!on; if (on) unparkDingoes(); else parkDingoes(); }
  function setFirehawks(on) { snapMemo = null; toggles.firehawks = !!on; }
  function setFireKillsReptiles(on) { fireKills = !!on; }
  function setSeason(s) {
    snapMemo = null;
    if (s !== Season.EARLY_DRY && s !== Season.LATE_DRY) return;
    if (s === season) return;
    season = s;
    fire.setSeason(s);
  }
  function setWind(dirDeg, speedMs) {
    snapMemo = null;
    if (Number.isFinite(dirDeg)) wind.dirDeg = wrap360(dirDeg);
    if (Number.isFinite(speedMs)) wind.speedMs = clamp(speedMs, 0, 20);
    fire.setWind(wind.dirDeg, wind.speedMs);
  }
  function ignite(x, y) { snapMemo = null; if (!Number.isFinite(x) || !Number.isFinite(y)) return false; const ok = stateAt(x, y) === Burn.UNBURNT; fire.ignite(x, y); burningN = Math.max(burningN, ok ? 1 : 0); return ok; }

  function scenario(name, now) {
    snapMemo = null;
    preburns.length = 0;
    if (name === 'early-dry-burn') {
      season = Season.EARLY_DRY; makeFire();
      const L = T.SCRIPT.igniteEarly; // lit along the graded track
      fire.igniteLine(L.x0, L.y0, L.x1, L.y1);
    } else if (name === 'late-dry-wildfire') {
      season = Season.LATE_DRY; makeFire();
      const P = T.SCRIPT.igniteLate; // a lightning strike in the south-west woodland
      for (let k = 0; k < 4; k++) fire.ignite(P.x - (k % 2) * 10, P.y + (k >> 1) * 10);
    } else if (name === 'old-scar') {
      season = Season.LATE_DRY;
      const O = T.SCRIPT.oldScar; // a western intense scar, 20 days old, no active fire
      preburns.push({ fn: (x, y) => Math.hypot(x - O.cx, y - O.cy) <= O.r, ageS: O.ageS });
      makeFire();
    } else if (name === 'no-fire') {
      makeFire();
    } else return false;
    burningN = fire.front().length;
    void now;
    return true;
  }

  // ---------- snapshot (plan §8b) ----------
  let snapMemo = null, snapMemoT = NaN; // review N4: render.js asks every frame; rebuild only when sim time moved
  function snapshot() {
    bind();
    const now0 = ctx.time();
    if (snapMemo && now0 === snapMemoT) return snapMemo;
    snapMemoT = now0; snapMemo = snapshotNow();
    return snapMemo;
  }
  function snapshotNow() {
    const now = ctx.time(), snap = fire.snapshot(), st = fire.stats();
    let atFront = 0, hawks = 0;
    for (const a of animals) {
      if (a.taken || !FORAGER_SET.has(a.speciesId)) continue;
      const z = meta(a).te;
      if (z && z.mode === 'attend') { if (z.fd < HOOK.NEAR_FRONT_M) atFront++; if (a.state === 'hawk') hawks++; }
    }
    return {
      t: now, season, wind: { ...wind }, toggles: { ...toggles },
      fire: { nx: snap.nx, ny: snap.ny, cell: snap.cell, x0: snap.x0, y0: snap.y0, state: snap.state, age: snap.age, ign: snap.ign },
      front: fire.front().slice(0, 400), smoke: fire.smoke(),
      sticks: sticks.map((s) => ({ ...s })),
      stats: {
        areaBurntHa: st.areaBurntHa, burningCells: st.burning, foragersAtFront: atFront, hawks, hawkKills, flushed: flushedN, spotFires,
        kills: { ...killsBy }, catScarS: S.catScarS, catUnburntS: S.catUnburntS, grazerScarS: S.grazerScarS, grazerUnburntS: S.grazerUnburntS,
      },
    };
  }

  function reset() {
    rng = mulberry32(seed + 31); rngF = mulberry32(seed + 77);
    X.frillFire = {}; X.frillDeaths = 0; X.refuge = null; X.digs = 0;
    flushedN = 0; spotFires = 0; hawkKills = 0; killsBy.burnt = killsBy.unburnt = 0;
    for (const k of Object.keys(S)) S[k] = 0;
    X.attempts = {}; X.hawkNearN = X.hawkAwayN = X.forNearS = X.forAwayS = X.preyS.burnt = X.preyS.unburnt = X.escapeS = X.downs = X.climbs = X.runs = X.ejects = X.freezeS = X.thumps = X.scarArrivals = X.catFlee = 0;
    killLog.length = 0; sticks.length = 0; preburns.length = 0; snapMemo = null;
    makeFire();
    if (!toggles.dingoes) parkDingoes();
  }

  return {
    control, begin, step, reset, scenario, snapshot, captureP, onAttempt, onKill,
    fireBlocks: (a, x, y) => { if (!burningN || stateAt(x, y) !== Burn.BURNING) return false; const z = meta(a) && meta(a).te; return !(z && (z.mode === 'down' || z.mode === 'climb')); },
    burning: (x, y) => burningN > 0 && stateAt(x, y) === Burn.BURNING,
    setSeason, setWind, setFirehawks, setDingoes, setFireKillsReptiles, fireKillsReptiles: () => fireKills, ignite, toggles: () => ({ ...toggles }),
    fire: () => fire, season: () => season, wind: () => ({ ...wind }), meta: (a) => meta(a),
    ext: () => ({ ...X, refuge: X.refuge ? { ...X.refuge } : null, frillFire: JSON.parse(JSON.stringify(X.frillFire || {})), attempts: JSON.parse(JSON.stringify(X.attempts)), preyS: { ...X.preyS }, killLog: killLog.slice(), burningN }),
    nearestRefuge, isFlushed,
  };
}
