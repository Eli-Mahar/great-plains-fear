// Arctic entity tracking and behavior coordination (docs/ARCTIC-PLAN.md §10).
// The loop is pure apart from the explicit sub/away flags it maintains on animals. It does not move or kill them: it returns intents for
// sim.js to consume, so movement and the shared capture/kill path remain owned by the simulation. All unmeasured sensor and memory values
// are marked illustrative; the directional evidence is in RESEARCH.md §17.
import {
  ARRIVE_AT, ID, SUBNIVEAN, SURFACE_HUNTERS, SNOW_HUNTERS,
} from './ids.js';
import {
  SOUND, canLocate, isSubnivean, mulberry32,
} from './snow.js';

export const TRACKING = Object.freeze({
  SCAN_S: 1, // illustrative: perception update interval
  MAX_TARGET_SPEED_MPS: 5, // illustrative: cap lemming track velocity when species-specific speed is unavailable
  TRACK_HALF_LIFE_S: 8, // illustrative: confidence halves this long after last observation
  TRACK_TTL_S: 24, // illustrative: forget a target after this long without a new observation
  PREDICT_MAX_S: 5, // illustrative: cap constant-velocity extrapolation
  MIN_CONFIDENCE: 0.12, // illustrative: a track below this cannot drive pursuit
  RETARGET_RATIO: 1.35, // illustrative: a new target must beat the current target by this factor
  FOX_VISUAL_R_M: 90, // illustrative: fox surface detection of exposed lemmings
  ERMINE_TUNNEL_R_M: 12, // illustrative: no field detection radius found; tunnel contact is local
  SURFACE_VISUAL_R_M: 140, // illustrative: aerial hunter sight range after exposure
  FOX_LOCATE_P: 0.8, // illustrative: conditional chance of resolving an audible call on a scan
  ERMINE_DETECT_P: 0.8, // illustrative: conditional chance of detecting a nearby tunnel prey
  SURFACE_DETECT_P: 0.65, // illustrative: conditional chance of detecting exposed prey
  MAX_EVENTS: 200,
});

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const finite = (v, fallback = 0) => Number.isFinite(v) ? v : fallback;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const isLemming = (sid) => SUBNIVEAN.includes(sid);
const ACTIVE_HUNTERS = new Set([...SNOW_HUNTERS, ...SURFACE_HUNTERS]);
const PREY = Object.freeze({
  [ID.FOX]: new Set([ID.BROWN_LEMMING, ID.COLLARED_LEMMING]),
  [ID.ERMINE]: new Set([ID.BROWN_LEMMING, ID.COLLARED_LEMMING]),
  [ID.OWL]: new Set([ID.BROWN_LEMMING, ID.COLLARED_LEMMING]),
  [ID.HAWK]: new Set([ID.BROWN_LEMMING, ID.COLLARED_LEMMING]),
  [ID.JAEGER]: new Set([ID.BROWN_LEMMING, ID.COLLARED_LEMMING]),
});

/**
 * Per-observer memory of entities it has detected. Observations are snapshots, not references to live animal objects. Estimates carry
 * last-known position, a bounded velocity extrapolation, confidence, source and age; stale tracks decay and expire deterministically.
 */
export function createTrackMemory({ halfLifeS = TRACKING.TRACK_HALF_LIFE_S, ttlS = TRACKING.TRACK_TTL_S, predictMaxS = TRACKING.PREDICT_MAX_S } = {}) {
  let byObserver = new Map();

  function observe(observerId, target, now, confidence, source) {
    if (observerId == null || !target || target.id == null || !Number.isFinite(now) || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return null;
    const q = clamp(finite(confidence), 0, 1);
    if (q <= 0) return null;
    let tracks = byObserver.get(observerId);
    if (!tracks) byObserver.set(observerId, (tracks = new Map()));
    const prev = tracks.get(target.id);
    const dt = prev ? now - prev.lastSeen : 0;
    const vx = prev && dt > 1e-6 ? (target.x - prev.x) / dt : prev ? prev.vx : 0;
    const vy = prev && dt > 1e-6 ? (target.y - prev.y) / dt : prev ? prev.vy : 0;
    const speed = Math.hypot(vx, vy);
    // Prevent a single noisy position change from projecting a target arbitrarily far.
    const maxSpeed = target.maxSpeedMps ?? TRACKING.MAX_TARGET_SPEED_MPS;
    const k = speed > maxSpeed && speed > 0 ? maxSpeed / speed : 1;
    const track = {
      observerId, targetId: target.id, speciesId: target.speciesId,
      x: target.x, y: target.y, vx: vx * k, vy: vy * k,
      lastSeen: now, confidence: q, baseConfidence: q, source: source || 'unspecified',
    };
    tracks.set(target.id, track);
    return track;
  }

  function advance(now) {
    for (const [observerId, tracks] of byObserver) {
      for (const [targetId, track] of tracks) {
        const age = Math.max(0, now - track.lastSeen);
        if (age > ttlS || !(halfLifeS > 0)) { tracks.delete(targetId); continue; }
        track.confidence = track.baseConfidence * Math.pow(2, -age / halfLifeS);
      }
      if (!tracks.size) byObserver.delete(observerId);
    }
  }

  function get(observerId, targetId, now) {
    const t = byObserver.get(observerId)?.get(targetId);
    if (!t) return null;
    const ageS = Math.max(0, now - t.lastSeen);
    if (ageS > ttlS) return null;
    const dt = Math.min(ageS, predictMaxS);
    return {
      ...t,
      x: t.x + t.vx * dt, y: t.y + t.vy * dt,
      lastKnown: { x: t.x, y: t.y },
      ageS,
      confidence: t.baseConfidence * Math.pow(2, -ageS / halfLifeS),
      predicted: ageS > 0,
    };
  }

  function list(observerId, now) {
    const tracks = byObserver.get(observerId);
    if (!tracks) return [];
    return [...tracks.keys()].map((id) => get(observerId, id, now)).filter(Boolean);
  }

  function forgetTarget(targetId) {
    for (const [observerId, tracks] of byObserver) {
      tracks.delete(targetId);
      if (!tracks.size) byObserver.delete(observerId);
    }
  }

  function forgetObserver(observerId) { byObserver.delete(observerId); }
  function reset() { byObserver = new Map(); }
  return { observe, advance, get, list, forgetTarget, forgetObserver, reset };
}

/**
 * Create a deterministic, staged perception/decision loop for the Arctic roster.
 *
 * Required `snowAt(x, y, now) -> { depthCm, density, hardness }`; optional `seed` and tuning `params`. Call step once per
 * simulation substep before movement. It first updates melt-dependent entity layers, then observes a frozen position snapshot, updates
 * memories, and finally selects targets. No animal's movement can affect another animal's decision until the next call.
 *
 * Returned intents are `{ hunterId, targetId, mode: 'pursue'|'search', goal, confidence, ageS, source }`. The caller applies movement and
 * invokes the ordinary capture path. Events are state changes (`arrival`, `target-acquired`, `target-changed`, `target-lost`), not per-frame
 * telemetry.
 */
export function createArcticInteractionLoop({ animals, snowAt, seed = 1, params = {} }) {
  if (!Array.isArray(animals)) throw new TypeError('animals must be an array');
  if (typeof snowAt !== 'function') throw new TypeError('snowAt(x, y, now) is required');
  const cfg = { ...TRACKING, ...params };
  let rng = mulberry32(seed);
  const memory = createTrackMemory(cfg);
  const targetByHunter = new Map();
  const scanAt = new Map();
  let events = [];
  let lastNow = -Infinity;

  function log(event) {
    events.push(event);
    if (events.length > cfg.MAX_EVENTS) events.splice(0, events.length - cfg.MAX_EVENTS);
  }

  function setLayers(now, meltFrac) {
    const snowById = new Map();
    const layerEvents = [];
    for (const a of animals) {
      if (a.taken) { a.sub = false; a.away = false; continue; }
      if (isLemming(a.speciesId) || a.speciesId === ID.ERMINE) {
        const s = snowAt(a.x, a.y, now);
        snowById.set(a.id, s);
        if (isLemming(a.speciesId)) a.sub = !!s && isSubnivean(s.depthCm);
        else a.sub = targetByHunter.has(a.id) && !!s && isSubnivean(s.depthCm);
      } else {
        a.sub = false;
      }
      const arrival = ARRIVE_AT[a.speciesId];
      if (arrival !== undefined) {
        const wasAway = !!a.away;
        a.away = meltFrac < arrival;
        if (wasAway && !a.away) {
          const event = { t: now, kind: 'arrival', id: a.id, speciesId: a.speciesId, meltFrac };
          log(event);
          layerEvents.push(event);
        }
      }
    }
    return { snowById, events: layerEvents };
  }

  function canHunt(hunter, target) {
    return !!PREY[hunter.speciesId]?.has(target.speciesId) && !hunter.taken && !hunter.away && !target.taken && !target.away;
  }

  function canAccess(hunter, target, snowById) {
    if (!canHunt(hunter, target)) return false;
    if (hunter.speciesId === ID.FOX) return true; // foxes locate lemmings by sound through the snow or by sight after exposure
    if (hunter.speciesId === ID.ERMINE) {
      const ownSnow = snowById.get(hunter.id);
      return !!ownSnow && isSubnivean(ownSnow.depthCm) && !!target.sub;
    }
    return SURFACE_HUNTERS.includes(hunter.speciesId) && !hunter.sub && !target.sub;
  }

  function sense(hunter, target, now, distM, snowById) {
    if (!canHunt(hunter, target)) return null;
    if (hunter.speciesId === ID.FOX) {
      if (target.sub) {
        const s = snowById.get(target.id) || {};
        const audible = SOUND.LEMMING_CALL_KHZ.some((freqKHz) => canLocate({
          sourceDb: SOUND.LEMMING_DB, freqKHz, depthCm: s.depthCm || 0, density: s.density,
          distM, noiseDb: params.noiseDb ?? SOUND.NOISE_DB,
        }));
        return audible ? { p: cfg.FOX_LOCATE_P, confidence: 0.9, source: 'subnivean-sound' } : null;
      }
      return distM <= cfg.FOX_VISUAL_R_M ? { p: cfg.SURFACE_DETECT_P, confidence: 0.8, source: 'surface-sight' } : null;
    }
    if (hunter.speciesId === ID.ERMINE) {
      if (!canAccess(hunter, target, snowById) || distM > cfg.ERMINE_TUNNEL_R_M) return null;
      const p = cfg.ERMINE_DETECT_P * (1 - 0.5 * distM / cfg.ERMINE_TUNNEL_R_M);
      return { p, confidence: clamp(1 - distM / (2 * cfg.ERMINE_TUNNEL_R_M), 0.2, 0.9), source: 'tunnel-proximity' };
    }
    if (SURFACE_HUNTERS.includes(hunter.speciesId)) {
      if (!canAccess(hunter, target, snowById) || distM > cfg.SURFACE_VISUAL_R_M) return null;
      const p = cfg.SURFACE_DETECT_P * (1 - 0.4 * distM / cfg.SURFACE_VISUAL_R_M);
      return { p, confidence: clamp(1 - distM / (1.5 * cfg.SURFACE_VISUAL_R_M), 0.2, 0.9), source: 'surface-sight' };
    }
    return null;
  }

  function score(hunter, track, currentId, frameById, snowById) {
    const target = frameById.get(track.targetId);
    if (!target || !canAccess(hunter, target, snowById)) return -Infinity;
    const d = Math.hypot(track.x - hunter.x, track.y - hunter.y);
    const incumbent = track.targetId === currentId ? cfg.RETARGET_RATIO : 1;
    return track.confidence * incumbent / (1 + d / 80); // distance weight is illustrative
  }

  function step(now, meltFrac = 0) {
    if (!Number.isFinite(now) || now < lastNow) throw new RangeError('simulation time must be finite and nondecreasing');
    lastNow = now;
    const m = clamp(finite(meltFrac), 0, 1);
    const { snowById, events: layerEvents } = setLayers(now, m);

    // Snapshot first: perception is simultaneous, and neither species iteration order nor earlier decisions change what others observe.
    const frame = animals.map((a) => ({
      ref: a, id: a.id, speciesId: a.speciesId, x: a.x, y: a.y, alt: finite(a.alt),
      sub: !!a.sub, away: !!a.away, taken: !!a.taken,
      maxSpeedMps: a.maxSpeedMps,
    })).sort((a, b) => String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0);
    const byId = new Map(frame.map((a) => [a.id, a]));
    const observations = [];

    for (const hunter of frame) {
      if (!ACTIVE_HUNTERS.has(hunter.speciesId) || hunter.taken || hunter.away) continue;
      if (now + 1e-9 < (scanAt.get(hunter.id) ?? -Infinity)) continue;
      scanAt.set(hunter.id, now + cfg.SCAN_S);
      for (const target of frame) {
        if (target.id === hunter.id || target.taken || target.away || !canHunt(hunter, target)) continue;
        const d = distance(hunter, target);
        const detection = sense(hunter, target, now, d, snowById);
        if (!detection || !(detection.p > 0) || rng() >= clamp(detection.p, 0, 1)) continue;
        const track = memory.observe(hunter.id, {
          id: target.id, speciesId: target.speciesId, x: target.x, y: target.y, maxSpeedMps: target.maxSpeedMps,
        }, now, detection.confidence, detection.source);
        if (track) observations.push({ observerId: hunter.id, targetId: target.id, source: detection.source });
      }
    }
    memory.advance(now);

    const intents = [];
    const transitions = [];
    for (const hunter of frame) {
      if (!ACTIVE_HUNTERS.has(hunter.speciesId) || hunter.taken || hunter.away) {
        const old = targetByHunter.get(hunter.id);
        if (old) {
          targetByHunter.delete(hunter.id);
          memory.forgetObserver(hunter.id);
          transitions.push({ t: now, kind: 'target-lost', hunterId: hunter.id, targetId: old, reason: hunter.taken ? 'hunter-taken' : 'hunter-away' });
        }
        continue;
      }
      const currentId = targetByHunter.get(hunter.id) || null;
      const candidates = memory.list(hunter.id, now).map((track) => ({ track, score: score(hunter, track, currentId, byId, snowById) }))
        .filter((c) => c.score > 0 && c.track.confidence >= cfg.MIN_CONFIDENCE)
        .sort((a, b) => {
          const byScore = b.score - a.score;
          if (byScore) return byScore;
          const aid = String(a.track.targetId), bid = String(b.track.targetId);
          return aid < bid ? -1 : aid > bid ? 1 : 0;
        });
      const current = candidates.find((c) => c.track.targetId === currentId);
      const best = candidates[0];
      const chosen = current && (!best || best.track.targetId === currentId || best.score <= current.score) ? current : best;
      if (!chosen) {
        if (currentId) {
          targetByHunter.delete(hunter.id);
          transitions.push({ t: now, kind: 'target-lost', hunterId: hunter.id, targetId: currentId, reason: 'track-expired-or-inaccessible' });
        }
        continue;
      }

      const targetId = chosen.track.targetId;
      if (targetId !== currentId) {
        targetByHunter.set(hunter.id, targetId);
        transitions.push({ t: now, kind: currentId ? 'target-changed' : 'target-acquired', hunterId: hunter.id, fromId: currentId, targetId, source: chosen.track.source });
      }
      const ageS = chosen.track.ageS;
      intents.push({
        hunterId: hunter.id, targetId,
        mode: ageS <= cfg.SCAN_S * 1.5 ? 'pursue' : 'search',
        goal: { x: chosen.track.x, y: chosen.track.y },
        lastKnown: { ...chosen.track.lastKnown },
        confidence: chosen.track.confidence, ageS, source: chosen.track.source,
      });
    }

    for (const target of frame) if (target.taken || target.away) memory.forgetTarget(target.id);
    for (const hunter of frame) {
      if (hunter.speciesId === ID.ERMINE && !targetByHunter.has(hunter.id)) hunter.ref.sub = false;
    }
    events.push(...transitions);
    if (events.length > cfg.MAX_EVENTS) events.splice(0, events.length - cfg.MAX_EVENTS);
    return { t: now, meltFrac: m, intents, observations, events: [...layerEvents, ...transitions] };
  }

  function reset() {
    for (const a of animals) { a.sub = false; a.away = false; }
    memory.reset(); targetByHunter.clear(); scanAt.clear(); events = []; lastNow = -Infinity; rng = mulberry32(seed);
  }

  return {
    step, reset,
    targetOf: (hunterId) => targetByHunter.get(hunterId) || null,
    track: (hunterId, targetId, now = lastNow) => memory.get(hunterId, targetId, now),
    tracksFor: (hunterId, now = lastNow) => memory.list(hunterId, now),
    events: () => events.slice(),
  };
}
