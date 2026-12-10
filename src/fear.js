// Great Plains Fear Model: fear engine (P1-C). Pure JS, no DOM.
// Sound: spherical spreading + air absorption (+ optional vegetation term) vs. wind-only noise.
// Fear: dF = salience * D[threat][listener] * R[caller][listener], combined as 1-(1-F)(1-dF).
import { SOUND, CallType, mulberry32, DEFAULT_SEED } from './contracts.js';
import { createRing, LINK } from './overlay.js';

/** Illustrative engine constants (also listed in the module report). */
export const FEAR_DEFAULTS = Object.freeze({
  windMs: 3.6, // sourced (PHASE5 B3): 10-yr median 10 m wind, Philip Airport SD (ISD 726516-24024, 2014-2023 METAR); RESEARCH §9
  vegAttenDbPerM: 0,
  alarmThreshold: 0.5,
  refractoryS: 10,
  latencyMinS: 0.3,
  latencyMaxS: 1.5,
  fleeThreshold: 0.6,
  maxForageReduction: 0.66, // Suraci 2016 anchor (raccoon); illustrative for other species
});
/** Sourced (PHASE5 B3): 10-yr 90th-percentile 10 m wind at the same station; used by the windy-day scenario. */
export const WIND_P90_MS = 8.2;
export const MAX_EVENTS_PER_STEP = 500; // safety bound on call events processed per step (not a model value)

// ---------- Sound ----------

const ABS_CACHE = new Map(); // freqKHz -> dB/m; the formula is pure, so caching returns the identical number (the risk field asked per cell)

/**
 * Pure-tone air absorption, dB/m, ISO 9613-1 at 20 C, 50 % RH, 101.325 kPa.
 * Roughly 0.005 dB/m at 1 kHz, 0.01 at 2 kHz, 0.03 at 4 kHz.
 */
export function airAbsorptionDbPerM(freqKHz) {
  let a = ABS_CACHE.get(freqKHz);
  if (a === undefined) {
    a = airAbsorptionCalc(freqKHz);
    if (ABS_CACHE.size < 256) ABS_CACHE.set(freqKHz, a);
  }
  return a;
}
function airAbsorptionCalc(freqKHz) {
  const f = Math.max(0, freqKHz) * 1000;
  if (f === 0) return 0;
  const T = 293.15, T0 = 293.15, T01 = 273.16, pr = 1, p = 1, RH = 50;
  const C = -6.8346 * Math.pow(T01 / T, 1.261) + 4.6151;
  const hum = RH * Math.pow(10, C) / p * pr; // molar concentration of water vapour, %
  const frO = pr * (24 + 4.04e4 * hum * (0.02 + hum) / (0.391 + hum));
  const frN = pr * Math.pow(T / T0, -0.5) * (9 + 280 * hum * Math.exp(-4.170 * (Math.pow(T / T0, -1 / 3) - 1)));
  const a =
    8.686 * f * f * (1.84e-11 * (1 / pr) * Math.sqrt(T / T0) +
      Math.pow(T / T0, -2.5) * (
        0.01275 * Math.exp(-2239.1 / T) / (frO + f * f / frO) +
        0.1068 * Math.exp(-3352 / T) / (frN + f * f / frN)));
  return a; // dB/m
}

/** RL = sl - 20log10(max(d,1)) - a_air*d - vegAtten*d_veg. `sample` is not called when vegAttenDbPerM is 0. */
export function receivedLevel({ sl, freqKHz }, from, to, { sample, vegAttenDbPerM = 0, vegStepM = 2 } = {}) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const d = Math.hypot(dx, dy);
  let rl = sl - 20 * Math.log10(Math.max(d, 1)) - airAbsorptionDbPerM(freqKHz) * d;
  if (vegAttenDbPerM !== 0 && d > 0 && typeof sample === 'function') {
    const n = Math.max(1, Math.ceil(d / vegStepM));
    const seg = d / n;
    let dVeg = 0;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const s = sample(from.x + dx * u, from.y + dy * u);
      if (s && s.veg > SOUND.VEG_TALL_M) dVeg += seg;
    }
    rl -= vegAttenDbPerM * dVeg;
  }
  return rl;
}

export function ambientNoiseDb(windMs) {
  return SOUND.N0_DB + SOUND.WIND_DB_PER_MS * windMs;
}

export function salience(rl, noiseDb) {
  const s = (rl - noiseDb - SOUND.SNR_MIN_DB) / SOUND.SALIENCE_SPAN_DB;
  return s < 0 ? 0 : s > 1 ? 1 : s;
}

// ---------- Cue channels ----------

/**
 * Cue channels. Each listener reads a cue through one channel; a channel turns (cue, source, listener, env) into a salience in [0, 1].
 * 'air' is the plains and savanna sound model above. The reef registers 'water' (underwater sound), 'smell' (a chemical field read in
 * place) and 'electric' (a predator's short-range detection sense) through registerChannel(); see src/reef/cues.js.
 */
export const Channel = Object.freeze({ AIR: 'air', WATER: 'water', SMELL: 'smell', ELECTRIC: 'electric' });
const CHANNELS = new Map();

/** Add or replace a channel: fn(cue, from, to, env) -> salience 0-1. */
export function registerChannel(name, fn) { CHANNELS.set(name, fn); }

/**
 * Salience (0-1) of a cue at `to` emitted at `from`. cue = { channel?, sl, freqKHz, ... }; env carries channel inputs
 * (air: { noiseDb, sample, vegAttenDbPerM }). With no channel the cue is sound in air, which is the plains and savanna model exactly.
 */
export function cueStrength(cue, from, to, env = {}) {
  const ch = cue.channel || Channel.AIR;
  if (ch === Channel.AIR) return salience(receivedLevel(cue, from, to, env), env.noiseDb);
  const fn = CHANNELS.get(ch);
  return fn ? fn(cue, from, to, env) : 0;
}

/** Largest distance (m) with salience > 0 and no vegetation term. Cap 1e5 m. */
export function maxAudibleRange(call, windMs) {
  const budget = call.sl - ambientNoiseDb(windMs) - SOUND.SNR_MIN_DB;
  const excess = (d) => budget - 20 * Math.log10(Math.max(d, 1)) - airAbsorptionDbPerM(call.freqKHz) * d;
  if (excess(1) <= 0) return 0;
  let lo = 1, hi = 1e5;
  if (excess(hi) > 0) return hi;
  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (lo + hi);
    if (excess(mid) > 0) lo = mid; else hi = mid;
  }
  return lo;
}

// ---------- Engine ----------

export function createFearEngine({ species, D, R, sample, seed = DEFAULT_SEED, params = {} }) {
  let P = { ...FEAR_DEFAULTS, ...params };
  let rng = mulberry32(seed);
  let now = 0;
  let animals = new Map();
  let F = new Map();
  let lastAlarmT = new Map();
  let pending = [];
  let stepEvents = 0;
  let totalEvents = 0;
  let capHits = 0;
  // Who warned whom: one record per listener whose fear a call raised by at least LINK.MIN_DF (display only; overlay.js). Cleared on reset.
  const links = createRing(LINK.CAP);

  const dOf = (threat, listener) => (threat && D[threat] && D[threat][listener]) || 0;
  const rOf = (caller, listener) => (R[caller] && R[caller][listener]) || 0;
  const alarmCall = (sp) => (sp && sp.calls ? sp.calls.find((c) => c.type === CallType.ALARM) : undefined);
  const noise = () => ambientNoiseDb(P.windMs);

  function queueAlarm(a, sp, threatId, base) {
    const call = alarmCall(sp);
    if (!call) return;
    const last = lastAlarmT.has(a.id) ? lastAlarmT.get(a.id) : -Infinity;
    if (base - last < P.refractoryS) return;
    const t = base + P.latencyMinS + rng() * (P.latencyMaxS - P.latencyMinS);
    lastAlarmT.set(a.id, t);
    const ev = { callerId: a.id, type: CallType.ALARM, threatId, sl: call.sl, freqKHz: call.freqKHz, t, x: a.x, y: a.y, alt: a.alt || 0, sub: !!a.sub, ...(call.channel ? { channel: call.channel } : {}) }; // the caller's height and snow layer are snapshotted with its position (review 2026-11-13: a relay delivered after latency must not mix old x, y with a new height or layer); a relayed reef call keeps its water channel (fixed 1.8.0: it fell back to air)
    let i = pending.length;
    while (i > 0 && pending[i - 1].t > t) i--; // stable insert, sorted by t
    pending.splice(i, 0, ev);
  }

  function apply(ev, base) {
    const caller = animals.get(ev.callerId);
    const callerSp = caller ? caller.speciesId : undefined;
    let threat = null;
    if (ev.type === CallType.ALARM) threat = ev.threatId || null;
    else if (ev.type === CallType.PREDATOR_VOCAL) threat = callerSp !== undefined ? callerSp : ev.threatId || null;
    if (ev.type === CallType.ALARM && caller) lastAlarmT.set(ev.callerId, Math.max(lastAlarmT.get(ev.callerId) ?? -Infinity, base));
    if (!threat || ev.type === CallType.CONTACT) return;
    const n = noise();
    const src = { x: ev.x ?? (caller ? caller.x : 0), y: ev.y ?? (caller ? caller.y : 0), alt: ev.alt ?? (caller ? caller.alt || 0 : 0), sub: ev.sub ?? !!(caller && caller.sub) }; // 1.11.2: the caller's height (reef and forest channels measure 3-D paths; it was always 0) and whether it is under the snow (arctic)
    const vopts = { ...P.env, sample, vegAttenDbPerM: P.vegAttenDbPerM, noiseDb: n };
    for (const a of animals.values()) {
      if (a.id === ev.callerId || a.taken) continue; // a caught animal (sim.js ecology) hears nothing
      const d = dOf(threat, a.speciesId);
      if (d === 0) continue;
      // R is eavesdropping reliability on *alarms*. A predator's own call is direct evidence of the
      // threat, so recognition is carried entirely by D (orchestrator fix, PLAN §4 P1-C).
      let r = ev.type === CallType.PREDATOR_VOCAL ? 1 : ev.foreignR !== undefined ? ev.foreignR : rOf(callerSp, a.speciesId); // foreignR: an alarm heard from a neighbouring biome (tools/experiments/ecotone.mjs); absent in every normal run
      if (P.rAdjust && caller && ev.type === CallType.ALARM) r = P.rAdjust(caller, a, r, ev); // amazon: a follower trusts its own flock's sentinel more (src/amazon/hooks.js)
      if (r === 0) continue;
      const s = cueStrength(ev, src, a, vopts);
      if (s === 0) continue;
      const dF = Math.min(1, s * d * r);
      const before = F.get(a.id) || 0;
      let after = 1 - (1 - before) * (1 - dF);
      if (ev.alertOnly) after = Math.max(before, Math.min(after, P.fleeThreshold - 0.01)); // a vigilance cue: alert, not flight (1.9.0)
      F.set(a.id, after);
      if (dF >= LINK.MIN_DF) links.push({ t: base, from: ev.callerId, to: a.id, dF, threat, d: Math.hypot(a.x - src.x, a.y - src.y), type: ev.type, channel: ev.channel || Channel.AIR });
      if (before < P.alarmThreshold && after >= P.alarmThreshold && (!P.relayGate || P.relayGate(a, callerSp, caller ? caller.alt : 0))) queueAlarm(a, species[a.speciesId], threat, base); // amazon: relayGate decides who re-alarms (Camerlenghi et al. 2026)
    }
  }

  function emit(ev) {
    const base = now;
    const e = { ...ev, t: ev.t ?? now };
    stepEvents++; totalEvents++;
    apply(e, base);
  }

  function step(dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return; // dt <= 0 or NaN: nothing happens (API hardening; the UI never sends it)
    now += dt;
    stepEvents = 0;
    for (const [id, f] of F) {
      const a = animals.get(id);
      const hl = a && species[a.speciesId] ? species[a.speciesId].halfLifeS : Infinity;
      F.set(id, Number.isFinite(hl) && hl > 0 ? f * Math.pow(2, -dt / hl) : f);
    }
    const fired = [];
    while (pending.length && pending[0].t <= now) {
      if (fired.length >= MAX_EVENTS_PER_STEP) { capHits++; break; }
      const ev = pending.shift();
      if (!animals.has(ev.callerId) || animals.get(ev.callerId).taken) continue;
      fired.push(ev);
      stepEvents++; totalEvents++;
      apply(ev, ev.t);
    }
    return fired;
  }

  function setAnimals(list) {
    animals = new Map();
    for (const a of list) animals.set(a.id, a);
    for (const id of [...F.keys()]) if (!animals.has(id)) F.delete(id);
    for (const a of animals.values()) if (!F.has(a.id)) F.set(a.id, 0);
    for (const id of [...lastAlarmT.keys()]) if (!animals.has(id)) lastAlarmT.delete(id);
    pending = pending.filter((e) => animals.has(e.callerId));
  }

  function riskField(listenerSpeciesId, threatAnimals, { x0, y0, x1, y1, cell }) {
    const w = Math.max(0, Math.ceil((x1 - x0) / cell));
    const h = Math.max(0, Math.ceil((y1 - y0) / cell));
    const data = new Float32Array(w * h);
    const n = noise();
    const threats = [];
    for (const t of threatAnimals) {
      const sp = species[t.speciesId];
      if (!sp || !sp.calls || !sp.calls.length) continue;
      // Only a predator's own vocalization signals it directly; other call types carry no threat here.
      const call = sp.calls.find((c) => c.type === CallType.PREDATOR_VOCAL);
      if (!call) continue;
      const k = dOf(t.speciesId, listenerSpeciesId);
      if (k === 0) continue;
      threats.push({ t, call, k, range: P.vegAttenDbPerM === 0 && !call.channel ? maxAudibleRange(call, P.windMs) : Infinity });
    }
    const vopts = { ...P.env, sample, vegAttenDbPerM: P.vegAttenDbPerM, noiseDb: n };
    const pt = { x: 0, y: 0 };
    for (let j = 0; j < h; j++) {
      pt.y = y0 + (j + 0.5) * cell;
      for (let i = 0; i < w; i++) {
        pt.x = x0 + (i + 0.5) * cell;
        let keep = 1;
        for (const th of threats) {
          if (Math.hypot(pt.x - th.t.x, pt.y - th.t.y) > th.range) continue;
          const s = cueStrength(th.call, th.t, pt, vopts);
          if (s > 0) keep *= 1 - Math.min(1, s * th.k);
        }
        data[j * w + i] = 1 - keep;
      }
    }
    return { w, h, data };
  }

  return {
    setAnimals,
    setParams(p) { P = { ...P, ...p }; },
    emit,
    step,
    /** Ring buffer of recent alarm links { t, from, to, dF, threat, d, type } (overlay.js createRing: size, at(i), oldest first). */
    links: () => links,
    fear: (id) => F.get(id) || 0,
    time: () => now,
    state: () => ({ F, lastAlarmT, pending, eventsThisStep: stepEvents, totalEvents, links, capHits, maxEventsPerStep: MAX_EVENTS_PER_STEP }),
    forageRate: (id) => 1 - P.maxForageReduction * (F.get(id) || 0),
    shouldFlee: (id) => (F.get(id) || 0) > P.fleeThreshold,
    riskField,
    reset() {
      rng = mulberry32(seed); now = 0; F = new Map(); lastAlarmT = new Map(); pending = [];
      stepEvents = 0; totalEvents = 0; capHits = 0; links.clear();
      for (const a of animals.values()) F.set(a.id, 0);
    },
  };
}
