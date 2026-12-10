// Amazon biome: the sim hooks that make a mixed-species flock, a tamarin group and a canopy relay out of the shared machinery in sim.js.
// sim.js calls these only when biome.js ARBOREAL is true. The rules come from src/amazon/flock.js and src/amazon/cues.js (RESEARCH §16);
// the timings below are illustrative. Randomness comes only from the rng sim.js passes in.
import { ID, PERCH_ALT, LAYER, SENTINEL_OF, THREAT_CLASS, MIXED_TROOP } from './ids.js';
import { watchShare, TROOP } from './troop.js';
import * as T from './terrain.js';
import { R_HABITAT, HAWK_PERCH, FLOCK } from './tables.js';
import { ARTH } from '../dynamics.js';
import { visibility, detectProb } from './cues.js';
import { followDelayS, coverTarget, attendance, relayP, silenceS, classOf } from './flock.js';
import { CallType, Cover, mulberry32 } from '../contracts.js';

export const HOOK = Object.freeze({
  WAYPOINT_S: [35, 80], // illustrative: how long a flock forages round one spot before the sentinel moves it on
  WAYPOINT_FRAC: 0.75, // illustrative: waypoints stay inside this fraction of the territory radius
  RECENTRE_S: 12, // illustrative: followers re-centre on the sentinel this often between moves ('perch' call timing)
  CENSUS_S: 30, // illustrative: attendance is re-drawn this often (Martínez 2018 censused every 30 min; the sim is time-compressed)
  FOLLOW_SCATTER_M: 6, // illustrative: a follower settles within this of the sentinel
  COVER_EVERY_S: 4, // illustrative: how often a frightened member looks for denser cover
  COVER_PROBE_M: 25, // illustrative: how far it looks
  COVER_PROBES: 8, // illustrative
  NO_SENTINEL_RISK: 0.5, // illustrative: the perceived risk a flock without its sentinel acts on (Martínez 2018: denser cover with no predator present)
  SCAN_S: 1, // illustrative: one detection roll per second for each scanning animal
  DETECT_MAX_M: 120, // illustrative: no roll beyond this
  SILENCE_EARSHOT_M: 80, // illustrative: small canopy birds within this of an alarm fall silent
  PLAYBACK_GAP_M: 20, // illustrative: speaker distance from the tamarin group centre (Martínez 2022 distance not read)
  PLAYBACK_ALT_M: 5, // illustrative: speaker height
  MEASURE_S: 60, // illustrative: tamarin displacement is measured this long after a playback (Martínez 2022 measured distance moved; protocol not read)
});

const SENTINELS = new Set([ID.DUSKY, ID.SLATE]);
const FOLLOWERS = new Set([ID.LONGWING, ID.WHITEFLANK, ID.GREY_ANTWREN]); // the grey antwren joins the flocks as a follower (Parra 2020; AMAZON-PLAN §12)

/** Forest layer of a height above ground (src/amazon/ids.js LAYER). */
export const layerOf = (alt = 0) => (alt < LAYER.UNDERSTORY[1] ? 'understory' : alt < LAYER.SUBCANOPY[1] ? 'subcanopy' : 'canopy');
const dryAt = (x, y) => T.sample(x, y).cover !== Cover.WATER;

/**
 * ctx: { animals, getMeta() -> the sim's live id -> meta map (.home, .mode), fear (engine), seed (the hooks' own rng stream, restarted on
 * reset), massOf(speciesId) kg, alarmCallOf(speciesId) }.
 * Returns the hook object sim.js calls.
 */
export function createAmazonHooks(ctx) {
  const { animals, getMeta, fear, seed, massOf, alarmCallOf } = ctx;
  const foodAt = ctx.foodAt || null; // (x, y, now) -> arthropod availability 0-1, or null when the food layer is off
  let rng = mulberry32(seed);
  const meta = { get: (id) => getMeta().get(id) };
  const territories = new Map(T.territories().map((t) => [t.id, t]));
  let flocks, flockOf, silentUntil, scanAt, playback, counts;

  const classOfAnimal = (a) => classOf(a.speciesId, massOf(a.speciesId), layerOf(a.alt));
  const inside = (t, x, y) => Math.hypot(x - t.x, y - t.y) <= t.r;

  /** Next foraging spot in the territory. A flock with no sentinel takes the densest of several candidates (Martínez 2018: removal flocks
   *  shifted their range into denser low cover); with a sentinel any dry spot will do. */
  function waypoint(t, preferCover = false) {
    let best = null, bu = -1;
    const nCand = preferCover ? HOOK.COVER_PROBES : foodAt ? ARTH.WP_CANDIDATES : 1;
    for (let i = 0, tries = 0; i < nCand && tries < 24; tries++) {
      const ang = rng() * Math.PI * 2, d = Math.sqrt(rng()) * t.r * HOOK.WAYPOINT_FRAC;
      const x = t.x + Math.cos(ang) * d, y = t.y + Math.sin(ang) * d;
      if (!dryAt(x, y)) continue;
      i++;
      const u = preferCover ? T.sample(x, y).under ?? 0 : foodAt ? foodAt(x, y, fear.time()) : 0; // food layer: the sentinel leads the flock to the richest of a few spots
      if (u > bu) { bu = u; best = { x, y }; }
    }
    return best || { x: t.x, y: t.y };
  }

  function reset() {
    rng = mulberry32(seed);
    for (const a of animals) if (a.removed) { a.removed = false; a.taken = false; } // sentinel-removal is undone by a reset
    flocks = new Map();
    flockOf = new Map();
    silentUntil = new Map();
    scanAt = new Map();
    playback = null;
    counts = { giveUps: 0, detections: 0, detectedBy: {}, relays: { 'small-canopy': 0, 'small-understory': 0, 'large-canopy': 0, 'large-understory': 0 }, relaysBy: {}, playbacks: [] };
    for (const a of animals) {
      if (!a.flockId) continue;
      let f = flocks.get(a.flockId);
      if (!f) {
        const t = territories.get(a.flockId) || { x: a.x, y: a.y, r: 94 };
        const wp = t.roost ? { ...t.roost } : { x: t.x, y: t.y };
        f = { id: a.flockId, t, members: [], wp, nextMoveAt: 0, movedAt: 0, recentreAt: 0, censusAt: 0, follow: new Map(), away: new Set() };
        flocks.set(a.flockId, f);
      }
      f.members.push(a);
      flockOf.set(a.id, f);
    }
  }
  reset();

  const sentinelsOf = (f) => f.members.filter((a) => SENTINELS.has(a.speciesId) && !a.taken);
  const leaderOf = (f) => sentinelsOf(f)[0] || null;

  /** Per step: move each flock round its territory behind its sentinel; followers respond to its calls after their own delays. */
  function step(now) {
    for (const f of flocks.values()) {
      const lead = leaderOf(f);
      const hasSentinel = !!lead;
      // A flock gives up a patch whose arthropods are used up (ARTH.GIVE_UP) and moves on early, as grazers leave a grazed cell.
      if (foodAt && now < f.nextMoveAt && now - f.movedAt >= ARTH.GIVE_UP_MIN_S && foodAt((lead || f.wp).x, (lead || f.wp).y, now) < ARTH.GIVE_UP) { f.nextMoveAt = now; counts.giveUps++; }
      if (now >= f.nextMoveAt) {
        f.movedAt = now;
        f.wp = waypoint(f.t, !hasSentinel);
        f.nextMoveAt = now + HOOK.WAYPOINT_S[0] + rng() * (HOOK.WAYPOINT_S[1] - HOOK.WAYPOINT_S[0]);
        for (const s of sentinelsOf(f)) { const m = meta.get(s.id); if (m && m.mode === 'forage') m.home = { ...f.wp }; }
        // The sentinel's repositioning call (Williams & Lindell 2021): each follower moves after its own delay.
        for (const a of f.members) if (FOLLOWERS.has(a.speciesId)) f.follow.set(a.id, now + followDelayS(a.speciesId, hasSentinel ? 'reposition' : 'none', rng));
      }
      if (now >= f.recentreAt) {
        f.recentreAt = now + HOOK.RECENTRE_S;
        for (const a of f.members) if (FOLLOWERS.has(a.speciesId) && !f.follow.has(a.id)) f.follow.set(a.id, now + followDelayS(a.speciesId, hasSentinel ? 'perch' : 'none', rng));
      }
      if (now >= f.censusAt) { // attendance (Martínez 2018: core members attend the flock less with no sentinel)
        f.censusAt = now + HOOK.CENSUS_S;
        f.away.clear();
        for (const a of f.members) if (FOLLOWERS.has(a.speciesId) && rng() > attendance(a.speciesId, hasSentinel)) f.away.add(a.id);
      }
      const anchor = lead ? { x: lead.x, y: lead.y } : f.wp;
      for (const a of f.members) {
        if (a.taken || !FOLLOWERS.has(a.speciesId)) continue;
        const m = meta.get(a.id);
        if (!m || m.mode !== 'forage') continue;
        const due = f.follow.get(a.id);
        if (due === undefined || now < due) continue;
        f.follow.delete(a.id);
        if (f.away.has(a.id)) continue;
        const s = HOOK.FOLLOW_SCATTER_M;
        m.home = { x: anchor.x + (rng() * 2 - 1) * s, y: anchor.y + (rng() * 2 - 1) * s };
      }
      // Cover: fear, or a missing sentinel, sends members toward denser understory (Martínez 2018).
      for (const a of f.members) {
        if (a.taken) continue;
        const m = meta.get(a.id);
        if (m) m.homeR = FLOCK.cohesionM; // a member wanders within the flock's cohesion radius of its anchor, not the 94 m territory (tables.js FLOCK; 2026-11-13 so that cover seeking shows in where it is)
        if (!m || m.mode !== 'forage' || now < (m.coverAt || 0)) continue;
        m.coverAt = now + HOOK.COVER_EVERY_S;
        const risk = Math.max(fear.fear(a.id) || 0, hasSentinel ? 0 : HOOK.NO_SENTINEL_RISK);
        if (risk <= 0.05) continue;
        const here = T.sample(m.home.x, m.home.y).under ?? 0;
        const want = coverTarget(risk, 0.5);
        if (here >= want) continue;
        let best = null, bu = here;
        for (let i = 0; i < HOOK.COVER_PROBES; i++) {
          const ang = (i / HOOK.COVER_PROBES) * Math.PI * 2 + rng() * 0.5;
          const x = m.home.x + Math.cos(ang) * HOOK.COVER_PROBE_M, y = m.home.y + Math.sin(ang) * HOOK.COVER_PROBE_M;
          if (!inside(f.t, x, y) || !dryAt(x, y)) continue;
          const u = T.sample(x, y).under ?? 0;
          if (u > bu) { bu = u; best = { x, y }; }
        }
        if (best) m.home = best;
      }
    }
    if (playback && !playback.done && now - playback.t >= HOOK.MEASURE_S) {
      const moved = playback.start.map(([id, x, y]) => { const a = animals.find((q) => q.id === id); return a ? Math.hypot(a.x - x, a.y - y) : 0; });
      playback.movedM = moved.reduce((s, v) => s + v, 0) / Math.max(1, moved.length);
      playback.done = true;
      counts.playbacks.push({ kind: playback.kind, movedM: playback.movedM, t: playback.t });
    }
  }

  /** Mixed-troop members detect by threat class: the emperor watches the air, the saddleback the ground (troop.js, Peres 1993 via the moustached tamarin). Null for everyone else. */
  function troopDetect(b, pred, d, vis) {
    const cls = THREAT_CLASS[pred.speciesId];
    if (!cls || !MIXED_TROOP.includes(b.speciesId) || !b.groupId) return null;
    const share = watchShare(b.speciesId, cls, { partnered: MIXED_TROOP.every((s) => animals.some((q) => q.groupId === b.groupId && q.speciesId === s && !q.taken)) });
    return (1 - Math.exp(-TROOP.K * Math.pow(share, TROOP.SPECIALISATION_EXP) * Math.exp(-Math.max(0, d) / TROOP.RANGE_M))) * Math.min(1, Math.max(0, vis));
  }

  /**
   * Who spots an approaching predator: every animal with an alarm call and a non-zero D rolls once a second against
   * detectProb x visibility through the foliage (Martínez 2017: the bluish-slate antshrike detects more raptors). First detector or null.
   */
  function scout(pred, now, D) {
    let first = null;
    for (const b of animals) {
      if (b === pred || b.taken || !alarmCallOf(b.speciesId)) continue;
      if (!((D[pred.speciesId] && D[pred.speciesId][b.speciesId]) > 0)) continue;
      if (now < (scanAt.get(b.id) || 0)) continue;
      const d = Math.hypot(b.x - pred.x, b.y - pred.y, (b.alt || 0) - (pred.alt || 0));
      if (d > HOOK.DETECT_MAX_M) continue;
      scanAt.set(b.id, now + HOOK.SCAN_S);
      const vis = visibility({ x: b.x, y: b.y, alt: b.alt || 0 }, { x: pred.x, y: pred.y, alt: pred.alt || 0 }, T.coverProfile);
      if (!first && rng() < (troopDetect(b, pred, d, vis) ?? detectProb(b.speciesId, pred.speciesId, d, vis))) first = b;
    }
    if (first) { counts.detections++; counts.detectedBy[first.speciesId] = (counts.detectedBy[first.speciesId] || 0) + 1; }
    return first;
  }

  /** fear.js rAdjust: a follower trusts the sentinel species of its own flock's habitat more (Camerlenghi et al. 2019, RESEARCH §16.2). */
  function rAdjust(caller, listener, r) {
    if (!SENTINELS.has(caller.speciesId) || !FOLLOWERS.has(listener.speciesId)) return r;
    const f = flockOf.get(listener.id);
    if (!f || !f.t.habitat) return r;
    return SENTINEL_OF[f.t.habitat] === caller.speciesId ? R_HABITAT.own : R_HABITAT.other;
  }

  /** fear.js relayGate: a listener whose fear crossed the alarm threshold re-alarms with relayP (Camerlenghi et al. 2026, RESEARCH §16.4). */
  function relayGate(listener, callerSpeciesId, callerAlt) {
    const now = fear.time();
    const callerClass = classOf(callerSpeciesId, massOf(callerSpeciesId), layerOf(callerAlt));
    const lc = classOfAnimal(listener);
    const go = rng() < relayP(listener.speciesId, callerClass, lc);
    if (go) {
      counts.relays[callerClass] = (counts.relays[callerClass] || 0) + 1;
      counts.relaysBy[listener.speciesId] = (counts.relaysBy[listener.speciesId] || 0) + 1;
    } else {
      const s = silenceS(lc);
      if (s > 0) silentUntil.set(listener.id, Math.max(silentUntil.get(listener.id) || 0, now + s));
    }
    return go;
  }

  /** Every fired alarm silences small canopy birds within earshot for a while (Camerlenghi et al. 2026: only that class fell silent). */
  function onAlarm(ev) {
    const now = fear.time();
    for (const a of animals) {
      if (a.taken || a.id === ev.callerId) continue;
      if (classOfAnimal(a) !== 'small-canopy') continue;
      if (Math.hypot(a.x - ev.x, a.y - ev.y) > HOOK.SILENCE_EARSHOT_M) continue;
      silentUntil.set(a.id, Math.max(silentUntil.get(a.id) || 0, now + silenceS('small-canopy')));
    }
  }
  // Silence is an OUTPUT (the soundscape readout, sim.isSilent): Camerlenghi 2026 found small canopy species stopped singing after alarms, not that they stop
  // relaying alarms. Gating relayGate on it was tried in 1.17.4 and removed: each alarm silences the small canopy birds (nunbirds included) before they can relay it.
  const isSilent = (id) => (silentUntil.get(id) || 0) > fear.time();

  /** Animals free to sing or call now (not silenced), by body-size x layer class: the soundscape output. */
  function soundscape() {
    const by = { 'small-canopy': 0, 'small-understory': 0, 'large-canopy': 0, 'large-understory': 0 };
    for (const a of animals) {
      if (a.taken || a.speciesId === ID.HAWK || isSilent(a.id)) continue;
      by[classOfAnimal(a)]++;
    }
    return by;
  }

  /** Amazon scenarios: a recorded antshrike alarm or the piha control played near the tamarins, or the sentinels removed. */
  function scenario(name, emit) {
    if (name === 'sentinel-removal') {
      for (const f of flocks.values()) for (const s of sentinelsOf(f)) { // held in an aviary for the run (Martínez 2018): never respawned
        s.taken = true; s.removed = true;
        const m = meta.get(s.id); if (m) m.respawnAt = Infinity;
      }
      return true;
    }
    if (name !== 'amazon-playback' && name !== 'amazon-control') return false;
    const tam = animals.filter((a) => a.speciesId === ID.TAMARIN && !a.taken);
    if (!tam.length) return false;
    const cx = tam.reduce((s, a) => s + a.x, 0) / tam.length, cy = tam.reduce((s, a) => s + a.y, 0) / tam.length;
    playback = { kind: name === 'amazon-playback' ? 'bird-alarm' : 'piha-control', t: fear.time(), start: tam.map((a) => [a.id, a.x, a.y]), done: false };
    if (name === 'amazon-playback') {
      const src = animals.find((a) => a.speciesId === ID.SLATE && !a.taken) || animals.find((a) => a.speciesId === ID.DUSKY && !a.taken);
      const call = src && alarmCallOf(src.speciesId);
      if (!src || !call) return false;
      // The playback carries the antshrike's identity (R) and its alarm's level and channel, but sounds from the speaker (Martínez 2022).
      emit({ callerId: src.id, type: CallType.ALARM, threatId: ID.HAWK, sl: call.sl, freqKHz: call.freqKHz, x: cx + HOOK.PLAYBACK_GAP_M, y: cy, alt: HOOK.PLAYBACK_ALT_M, ...(call.channel ? { channel: call.channel } : {}) });
    } // the control is a screaming piha song: it names no threat, so no listener's fear moves; it is logged for the comparison
    return true;
  }

  /** A perch for the free-running hawk: inside a random flock territory, in the subcanopy band (HAWK_PERCH, illustrative). */
  function perchSite() {
    const list = [...territories.values()];
    for (let k = 0; k < 24; k++) {
      const t = list[Math.floor(rng() * list.length)] || list[0];
      const ang = rng() * Math.PI * 2, d = Math.sqrt(rng()) * t.r * HAWK_PERCH.siteFrac;
      const x = t.x + Math.cos(ang) * d, y = t.y + Math.sin(ang) * d;
      if (!dryAt(x, y)) continue;
      const [lo, hi] = PERCH_ALT[ID.HAWK];
      return { x, y, alt: lo + rng() * (hi - lo) };
    }
    return null;
  }

  const stats = () => ({
    giveUps: counts.giveUps,
    detections: counts.detections, detectedBy: { ...counts.detectedBy }, relays: { ...counts.relays }, relaysBy: { ...counts.relaysBy },
    playbacks: counts.playbacks.slice(), soundscape: soundscape(),
    flocks: [...flocks.values()].map((f) => ({ id: f.id, habitat: f.t.habitat, sentinel: !!leaderOf(f), away: f.away.size })),
  });

  return { reset, step, scout, perchSite, rAdjust, relayGate, onAlarm, isSilent, scenario, stats, layerOf, perchAlt: (sid) => PERCH_ALT[sid] };
}
