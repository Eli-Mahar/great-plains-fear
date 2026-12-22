// Desert biome: the sim hooks (docs/DESERT-PLAN.md §5, §8b). sim.js calls these only when biome.js ARID is true, like src/river/hooks.js. This file owns:
//  - the clock: model hour (clock.js) from START_HOUR at SIM_HOURS_PER_REAL_S (1 model hour per minute of run, so a 15 min run goes 20:00 -> 11:00: dusk, the
//    whole night, dawn and the first hours of day, which is what the activity gate shows), the moon phase and the two toggles (moon effect, infrared);
//  - the activity gate: every GATE_S each animal re-rolls whether it is active (clock.activity); an inactive animal walks to its nearest refuge and rests there;
//    hunters start no hunt while inactive; owls and the like are perched anyway. (Since 1.19.2 a drum no longer delays neighbours' emergence.)
//  - predator efficiency: owl capture probability x clock.predatorEfficiency (light), the moon effect on the owl (check 6);
//  - the giving-up-density grid (gud.js): seed foragers harvest with gud.forage on the model clock (harvest rates are per model second, so x the clock
//    rate), the risk cost is gud.riskCostFor(habitat, light, moonEffect) plus the animal's own fear, and a forager that hits the quitting rule moves on;
//  - the channels 'seismic', 'flag' and 'ir' for fear.js and the rAdjust mask (seismic: no fear-engine receiver since 1.19.2, C1 option 3; IR only for pit vipers);
//  - the scenarios, the scripted owl's scouting, and the accessor sim.desert() (plan §8b).
// The snake and signal logic is wire.js. Deterministic (own seeded streams). Every value is illustrative unless noted.
import { mulberry32, CallType, FRAME_MIN, FRAME_MAX } from '../contracts.js';
import { registerChannel } from '../fear.js';
import { ID, SNAKES, PIT_VIPERS, OWLS, FLAGGERS, DRUMMERS, Channel, Habitat, AIRBORNE_ALT_M, START_HOUR, SIM_HOURS_PER_REAL_S, MOON_DEFAULT } from './ids.js';
import * as CLK from './clock.js';
import * as GUD from './gud.js';
import * as SIG from './signal.js';
import { createWire } from './wire.js';
import { mounds, burrows, allFeatures, SCRIPT } from './terrain.js';

export const HOOK = Object.freeze({
  GATE_S: [15, 30], // illustrative: an animal re-rolls its activity this often
  DEN_REACH_M: 80, // illustrative: an inactive animal walks to a refuge only if one is this close
  DEN_ARRIVE_M: 1.2, // illustrative
  GUD_HARVEST_X: 2, // illustrative: seed foragers' maximum harvest rate is this multiple of gud.js HARVEST_RATE (cheek pouches; with the default the open patches are not worth harvesting at all)
  GUD_FEAR_K: 0.004, // illustrative: g/s equivalent of predation cost added per unit of the animal's own fear (same scale as gud.js RISK)
  PATCH_LEAVE_S: [6, 14], // illustrative: a forager that hit the quitting rule moves on this long
  PATCH_LEAVE_X: 0.7, // illustrative: ... at this share of its travel speed
  PATCH_LOOK_M: 12, // illustrative: it picks the neighbouring patch that still holds most above its quitting density
  GUD_CELL_M: 10, // illustrative
  SCOUT_LIGHT_FLOOR: 0.35, // illustrative: share of sight range kept in the dark (a perched owl is seen by silhouette)
  HOLD_FACE: true,
});

/** Seed-harvesting foragers (they deplete the giving-up grid): the rodents and the two squirrels. */
const SEED_FORAGERS = new Set([ID.BANNER_KRAT, ID.MERRIAM_KRAT, ID.DESERT_POCKET, ID.BAILEY_POCKET, ID.CACTUS_MOUSE, ID.ROCK_SQUIRREL, ID.ANTELOPE_SQUIRREL]);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (r, u) => r[0] + (r[1] - r[0]) * u;
const wrap24 = (h) => ((h % 24) + 24) % 24;
const hasAlt = (a) => a.alt !== undefined && a.alt > AIRBORNE_ALT_M;

/** The sites a pit viper may coil at: mound entrances, burrow mouths and creosote bushes (terrain.js helpers). */
function buildSites() {
  const out = [];
  for (const m of mounds()) for (const e of m.entrances) out.push({ x: e.x, y: e.y, kind: 'mound' });
  for (const b of burrows()) out.push({ x: b.x, y: b.y, kind: 'burrow' });
  for (const f of allFeatures()) if (f.kind === 'creosote') out.push({ x: f.x, y: f.y, kind: 'bush' });
  return out;
}

/**
 * ctx: { animals, seed, sample, meta(a), fearMap(), ecoOn(), D, R, speciesMap, time(), api: { steer, hold, arriveV, takePrey(p, t, now), logEco, emitAlarm(id, threatId),
 *        emitEvent(ev), endHunt(a, m, now, why), speedOf(sid), nearestRefuge(group, x, y) } }
 */
export function createDesertHooks(ctx) {
  const { animals, seed = 1, sample, meta, speciesMap, api, D } = ctx;
  const timeX = SIM_HOURS_PER_REAL_S * 3600; // model seconds per sim second (60)
  // Own seeded streams, reseeded on reset() so a reset replays the run exactly (1.17.4: they ran on, so a reset run diverged). The wire reads its
  // stream through a wrapper, so reseeding here reaches it too.
  let rngG, rngWs, rngF;
  const seedStreams = () => { rngG = mulberry32(seed + 11); rngWs = mulberry32(seed + 12); rngF = mulberry32(seed + 13); };
  seedStreams();
  const rngW = () => rngWs();
  let hourOffset = 0, moon = MOON_DEFAULT, moonEffect = true, irSignal = true;
  const gate = new Map(); // id -> {at, active, emergeAfter}
  const signals = { drums: [], flags: [] };
  const stats = { found: 0, abandoned: 0, approached: 0, strikes: 0, escapes: 0, kills: 0, drumsHeard: 0, foraged: 0, quits: 0, harassed: 0 };
  const grid = GUD.createSeedGrid({ cellM: HOOK.GUD_CELL_M, half: FRAME_MAX, seed: seed + 14, habitatAt: (x, y) => sample(x, y).habitat });
  const visited = new Uint8Array(grid.n * grid.n); // 1 open, 2 bush (bush wins), 0 never foraged

  // ---------- clock ----------
  const hourNow = () => wrap24(START_HOUR + hourOffset + ctx.time() * SIM_HOURS_PER_REAL_S);
  const lightNow = () => CLK.light(hourNow(), moon);

  // ---------- channels (fear.js) ----------
  const inBurrow = (to) => to.state === 'rest' || to.state === 'hidden';
  registerChannel(Channel.SEISMIC, (cue, from, to) => {
    const d = Math.hypot(to.x - from.x, to.y - from.y);
    return d > (cue.rangeM || SIG.CONST.DRUM_RANGE_M) ? 0 : SIG.seismicReach(d, inBurrow(to));
  });
  registerChannel(Channel.FLAG, (cue, from, to) => {
    const d = Math.hypot(to.x - from.x, to.y - from.y), R = cue.rangeM || SIG.CONST.FLAG_RANGE_M;
    return d > R ? 0 : clamp(1 - d / R, 0, 1) * (0.35 + 0.65 * (cue.light ?? 1));
  });
  registerChannel(Channel.IR, () => 0); // only a pit viper receives infrared, and that is wire.js (snakes are not fear-engine listeners)
  /** fear.js rAdjust: who can receive which channel. Seismic: no fear-engine listener (C1 option 3, 1.19.2: a drum is aimed at the snake, which
   *  wire.js handles; a neighbour playback gave no response, Randall & Matocq 1997). Infrared only by pit vipers. */
  function mask(caller, listener, r, ev) {
    const ch = ev && ev.channel;
    if (ch === Channel.SEISMIC) return 0;
    if (ch === Channel.IR) return PIT_VIPERS.includes(listener.speciesId) ? r : 0;
    return r;
  }

  // ---------- activity gate ----------
  function gateOf(a) { let G = gate.get(a.id); if (!G) gate.set(a.id, (G = { at: -Infinity, active: true, emergeAfter: 0 })); return G; }
  function gateActive(a, now) {
    const G = gateOf(a);
    if (now >= G.at) { G.active = rngG() < CLK.activity(a.speciesId, hourNow(), moon, moonEffect); G.at = now + lerp(HOOK.GATE_S, rngG()); }
    return G.active && now >= G.emergeAfter;
  }
  const delayEmergence = (b, until) => { const G = gateOf(b); G.emergeAfter = Math.max(G.emergeAfter, until); };
  /** A prey that can see a snake: out and about (not in its refuge by the gate). Reads the gate without re-rolling. */
  const isActive = (p) => { const G = gate.get(p.id); return !G || (G.active && ctx.time() >= G.emergeAfter); };

  function restStep(a, m, dt, now) {
    const sp = speciesMap[a.speciesId];
    if (m.dRef === undefined) {
      let R = null;
      if (sp.refuge === 'burrow' || sp.refuge === 'shrub' || sp.refuge === 'tree') R = api.nearestRefuge(sp.refuge, a.x, a.y);
      if (R && Math.hypot(R.x - a.x, R.y - a.y) > HOOK.DEN_REACH_M) R = null;
      m.dRef = R || null;
    }
    const R = m.dRef;
    if (R) {
      const d = Math.hypot(R.x - a.x, R.y - a.y);
      if (d > HOOK.DEN_ARRIVE_M) { a.state = 'transit'; api.steer(a, m, Math.atan2(R.y - a.y, R.x - a.x), api.arriveV(a, Math.max(api.speedOf(a.speciesId)[1], 0.3), d), dt, false, 0.2, d); return; }
    }
    a.state = 'rest'; m.feeding = false;
    api.hold(a, m, dt);
  }

  // ---------- giving-up densities ----------
  function patchHeading(a) {
    const k0 = GUD.cellIndex(grid, a.x, a.y);
    let best = null, bs = -Infinity;
    const off = rngF() * Math.PI * 2;
    for (let q = 0; q < 8; q++) {
      const ang = off + (q / 8) * Math.PI * 2, x = a.x + Math.cos(ang) * HOOK.PATCH_LOOK_M, y = a.y + Math.sin(ang) * HOOK.PATCH_LOOK_M, k = GUD.cellIndex(grid, x, y);
      if (k < 0 || k === k0) continue;
      const qd = GUD.quitDensity({ harvestRate: GUD.CONST.HARVEST_RATE * HOOK.GUD_HARVEST_X, riskCost: GUD.riskCostFor(grid.hab[k], lightNow(), moonEffect) });
      const sc = grid.d[k] - qd + rngF() * 0.1; // density above its quitting density; a patch not worth harvesting scores below zero
      if (sc > bs) { bs = sc; best = ang; }
    }
    return best === null ? off : best;
  }
  function gudStep(a, m, dt, now, f) {
    const [, vTravel] = api.speedOf(a.speciesId);
    if (m.dsLeave && now < m.dsLeave.until) { a.state = 'forage'; m.feeding = false; api.steer(a, m, m.dsLeave.ang, vTravel * HOOK.PATCH_LEAVE_X, dt, false, 0); return true; }
    if (!m.feeding) return false;
    const k = GUD.cellIndex(grid, a.x, a.y);
    if (k < 0) return false;
    const hab = sample(a.x, a.y).habitat;
    const risk = GUD.riskCostFor(hab, lightNow(), moonEffect) + HOOK.GUD_FEAR_K * f;
    const res = GUD.forage(grid, a.x, a.y, dt * timeX, { harvestRate: GUD.CONST.HARVEST_RATE * HOOK.GUD_HARVEST_X, riskCost: risk });
    stats.foraged++;
    if (hab === Habitat.FLAT && visited[k] === 0) visited[k] = 1;
    else if (hab === Habitat.BUSH) visited[k] = 2;
    if (res.quit) {
      stats.quits++;
      m.dsLeave = { until: now + lerp(HOOK.PATCH_LEAVE_S, rngF()), ang: patchHeading(a) };
      m.feeding = false;
    }
    return false;
  }
  function gudSummary() {
    let so = 0, no = 0, sb = 0, nb = 0;
    for (let k = 0; k < visited.length; k++) { const v = visited[k]; if (v === 1) { so += grid.d[k]; no++; } else if (v === 2) { sb += grid.d[k]; nb++; } }
    return { gudOpen: no ? so / no : null, gudBush: nb ? sb / nb : null, openCells: no, bushCells: nb };
  }

  // ---------- snakes and signals ----------
  const wire = createWire({
    animals, rng: rngW, meta, D, speciesMap, sites: buildSites(), timeX, hoursPerS: SIM_HOURS_PER_REAL_S, signals, stats,
    light: lightNow, irOn: () => irSignal, ecoOn: ctx.ecoOn, isActive, delayEmergence,
    huntActive: (a) => gateActive(a, ctx.time()), // a pit viper strikes only while its clock has it active (nocturnal: mostly at night); it stays coiled at its site either way
    api: { ...api, raiseFear: (id, v) => { const F = ctx.fearMap(); F.set(id, 1 - (1 - (F.get(id) || 0)) * (1 - clamp(v, 0, 1))); } },
  });
  wire.init(0);

  // ---------- control: first in the sim's per-animal update ----------
  /** True = handled here. Only 'forage'-mode animals; flight, hiding, feeding, perching and the rest stay the sim's. */
  function control(a, m, dt, now, f, wantsFlee) {
    if (wantsFlee || m.mode !== 'forage') return false;
    const isSnake = SNAKES.includes(a.speciesId);
    if (isSnake && wire.control(a, m, dt, now, ctx.ecoOn())) return true;
    if (hasAlt(a)) return false; // a flushed quail or a flying owl keeps the sim's flight logic (the alt > 0 trap)
    const hold = !isSnake && wire.holding(a, now);
    if (hold) { a.state = 'alert'; m.feeding = false; api.hold(a, m, dt, Math.atan2(hold.y - a.y, hold.x - a.x)); return true; }
    const pit = isSnake && PIT_VIPERS.includes(a.speciesId);
    if (!pit && !gateActive(a, now)) { restStep(a, m, dt, now); return true; }
    m.dRef = undefined;
    if (SEED_FORAGERS.has(a.speciesId) && gudStep(a, m, dt, now, f)) return true;
    return false;
  }

  /** May this predator start a hunt now: only while active (owls and the mammals follow the clock; the gopher snake too). */
  const huntOk = (a, now) => gateActive(a, now);
  /** Multiplier on a capture probability: the owl's moonlight effect (clock.predatorEfficiency); 1 for everyone else. */
  const captureMult = (a) => CLK.predatorEfficiency(a.speciesId, lightNow(), moonEffect);

  // ---------- scripted owl: who sees it ----------
  /** The scripted owl is seen by prey within range (shorter in the dark): their fear rises; the nearest air-alarm caller (quail, squirrels) is returned. */
  function scout(pred, air, now, range) {
    const lf = HOOK.SCOUT_LIGHT_FLOOR + (1 - HOOK.SCOUT_LIGHT_FLOOR) * clamp(lightNow(), 0, 1), R = range * lf;
    const F = ctx.fearMap();
    let who = null, bd = Infinity;
    for (const b of animals) {
      if (b === pred || b.taken || !((D[pred.speciesId][b.speciesId] || 0) > 0)) continue;
      const d = Math.hypot(b.x - pred.x, b.y - pred.y);
      if (d > R || !isActive(b)) continue;
      const mb = meta(b);
      if (!mb || mb.mode === 'hidden' || mb.script) continue;
      F.set(b.id, 1 - (1 - (F.get(b.id) || 0)) * (1 - clamp(D[pred.speciesId][b.speciesId], 0, 1)));
      const call = speciesMap[b.speciesId].calls.find((c) => c.type === CallType.ALARM);
      if (call && (call.channel || 'air') === 'air' && d < bd) { bd = d; who = b; }
    }
    return who;
  }

  // ---------- scenarios ----------
  const first = (sid, n = 0) => animals.filter((q) => q.speciesId === sid)[n] || null;
  function place(a, x, y) { const m = meta(a); a.x = x; a.y = y; m.home = { x, y }; m.mode = 'forage'; m.v = 0; const G = gateOf(a); G.active = true; G.at = ctx.time() + 3600; G.emergeAfter = 0; return m; }
  function scenario(name, now) {
    if (name === 'full-moon' || name === 'new-moon') {
      moon = name === 'full-moon' ? 0.5 : 0; hourOffset = 0; setHour(23.5);
      for (const o of animals.filter((q) => OWLS.includes(q.speciesId))) meta(o).nextHuntAt = 0;
      return true;
    }
    if (name === 'owl-pass') { setHour(22); return true; }
    if (name === 'snake-at-the-mound') {
      setHour(22);
      const sc = SCRIPT.snakeAtMound, sn = [first(ID.DIAMONDBACK, 0), first(ID.DIAMONDBACK, 1)];
      if (!sn[0] || !sn[1]) return false;
      wire.place(sn[0].id, sc.hungry.x, sc.hungry.y, sc.hungry.hunger, now);
      wire.place(sn[1].id, sc.sated.x, sc.sated.y, sc.sated.hunger, now);
      const ms = mounds().find((q) => q.id === sc.mound.id);
      const krats = animals.filter((q) => q.speciesId === ID.BANNER_KRAT);
      for (let i = 0; i < Math.min(2, krats.length); i++) {
        const k = krats.slice().sort((p, q) => Math.hypot(p.x - sc.mound.x, p.y - sc.mound.y) - Math.hypot(q.x - sc.mound.x, q.y - sc.mound.y))[i];
        const e = ms ? ms.entrances[i % ms.entrances.length] : { x: sc.mound.x, y: sc.mound.y };
        place(k, e.x, e.y);
      }
      return true;
    }
    if (name === 'squirrel-flags') {
      setHour(10);
      const sc = SCRIPT.squirrelFlags, sq = first(sc.squirrel.speciesId), pv = first(sc.pitViper.speciesId), gs = first(sc.gopher.speciesId);
      if (!sq || !pv || !gs) return false;
      place(sq, sc.squirrel.x, sc.squirrel.y);
      wire.place(pv.id, sc.pitViper.x, sc.pitViper.y, 0.5, now);
      wire.place(gs.id, sc.gopher.x, sc.gopher.y, 0.2, now);
      return true;
    }
    return false;
  }

  function setHour(h) { hourOffset = wrap24(h) - wrap24(START_HOUR + ctx.time() * SIM_HOURS_PER_REAL_S); }
  function reset() {
    hourOffset = 0; gate.clear(); signals.drums = []; signals.flags = [];
    seedStreams();
    for (const k of Object.keys(stats)) stats[k] = 0;
    grid.d.set(grid.d0); visited.fill(0);
    for (const a of animals) { const m = meta(a); if (m) { m.dRef = undefined; delete m.dsLeave; delete m.dsig; } }
    wire.reset(0);
  }

  function snapshot() {
    const now = ctx.time();
    return {
      hour: hourNow(), moon, light: lightNow(), moonEffect, irSignal,
      snakes: wire.snakes(),
      drums: signals.drums.map((d) => ({ id: d.id, x: d.x, y: d.y, t: d.t, rangeM: d.rangeM })),
      flags: signals.flags.map((f) => ({ id: f.id, x: f.x, y: f.y, t: f.t, ir: f.ir })),
      gud: { nx: grid.n, ny: grid.n, cell: grid.cellM, x0: -grid.half, y0: -grid.half, data: grid.d },
      stats: { found: stats.found, abandoned: stats.abandoned, approached: stats.approached, strikes: stats.strikes, escapes: stats.escapes, kills: stats.kills, drumsHeard: stats.drumsHeard, harassed: stats.harassed, ...(() => { const g = gudSummary(); return { gudOpen: g.gudOpen, gudBush: g.gudBush }; })() },
      t: now,
    };
  }

  return {
    control, step: (now, dt) => wire.tick(now, dt), reset, scenario, mask, huntOk, captureMult, scout, onKill: (a, t, now) => wire.onKill(a, t, now),
    snapshot, gud: () => grid, gudSummary, wire,
    hour: hourNow, setHour, light: lightNow,
    moon: () => moon, setMoon(p) { moon = clamp(Number.isFinite(p) ? p : moon, 0, 1); },
    moonEffect: () => moonEffect, setMoonEffect(on) { moonEffect = !!on; },
    irSignal: () => irSignal, setIr(on) { irSignal = !!on; },
    gateInfo: (id) => { const G = gate.get(id); return G ? { active: G.active, emergeAfter: G.emergeAfter } : null; },
    isActive, stats: () => ({ ...stats }),
  };
}

// FLAGGERS and DRUMMERS are used by wire.js; re-exported for the tests.
export { FLAGGERS, DRUMMERS, SNAKES };
