// Caribbean reef biome: the three underwater cue channels (REEF-PLAN §5). Pure JS, no DOM, node-testable; imports fear.js only to
// register the channels with cueStrength(). Nothing here runs on the plains or the savanna.
//  - water: underwater sound. Shallow-water spreading, seawater absorption, reef ambient noise and per-family hearing thresholds.
//  - smell: damage-released alarm cue (each kill puff names the killer, which is the diet labelling of Mathis et al. 1993), carried as Gaussian puffs that drift with a steady current, spread and
//    lose potency with age. Listeners read the concentration where they are, so it is slow, persistent and one-directional.
//  - electric: no events and no fear. A predator's last-half-metre detection sense, used by the hunting code (sim.js) to find prey
//    hidden in a crevice or under sand.
// Every constant cites RESEARCH.md §14 or is tagged `illustrative`. Values marked PENDING are replaced when Brief A is checked.
import { registerChannel, Channel } from '../fear.js';

// ---------- underwater sound ----------
export const WATER = Object.freeze({
  SPREAD_DB_PER_DECADE: 15, // RESEARCH §14: "practical" spreading 15 log10 R, between spherical (20) and cylindrical (10), in shallow water
  SPREAD_NEAR_M: 1, // reference distance of the source level (dB re 1 uPa at 1 m)
  ABS_K: 0.044, ABS_EXP: 1.19, // RESEARCH §14: seawater absorption dB/km = 0.044 f^1.19 (f kHz), a fit through Ainslie & McColm 1998 at 27 C, S 35 (0.044 at 1 kHz, 0.30 at 5 kHz); derived, negligible over the frame
  SOUND_SPEED: 1500, // RESEARCH §14: m/s, the value in the waveguide cutoff worked example (Jensen et al. 2011, eq. 1.38)
  BOTTOM_SPEED: Infinity, // RESEARCH §14: rigid-bottom limit (no Caribbean reef bottom sound speed found); a softer bottom raises the cutoff
  NOISE_DB: 96.5, // RESEARCH §14: 100-1000 Hz band, mean of the median rms levels at three St. John reefs (103.3, 93.8, 92.4 dB re 1 uPa; Kaplan & Mooney 2015 Table 2)
  NOISE_HF_DB: 111.3, // RESEARCH §14: 2-20 kHz snapping-shrimp band, mean of the medians (109.6, 113.2, 111.1 dB re 1 uPa; same table)
  NOISE_HF_KHZ: 1.5, // illustrative: calls at or above this frequency compete with the shrimp band, below it with the fish band (bands are 0.1-1 and 2-20 kHz)
  NOISE_WIND_DB_PER_MS: 0, // RESEARCH §14: wind effect on reef noise is directional only (shrimp band falls with wind, Lillis & Mooney 2018); no slope, so none is applied
  SNR_MIN_DB: 3, // illustrative: same detection margin as the air model
  SPAN_DB: 20, // illustrative: same salience span as the air model
  CUTOFF_ROLLOFF_DB: 40, // illustrative: below the waveguide cutoff a mode is evanescent; a steep 40 dB per decade of frequency
});

/** Lowest frequency (kHz) that propagates in water `depthM` deep over a faster bottom (waveguide cutoff, RESEARCH §14). */
export function cutoffKHz(depthM, c = WATER.SOUND_SPEED, cb = WATER.BOTTOM_SPEED) {
  if (!(depthM > 0)) return Infinity;
  return c / (4 * depthM * Math.sqrt(1 - (c * c) / (cb * cb))) / 1000; // rigid bottom (cb = Infinity): c / 4H, 75 Hz at 5 m
}
const absDbPerM = (fKHz) => (WATER.ABS_K * Math.pow(Math.max(0, fKHz), WATER.ABS_EXP)) / 1000;

/** Received level, dB re 1 uPa, of an underwater call {sl, freqKHz} from `from` to `to`. env.depthM (optional) applies the cutoff. */
export function waterReceivedLevel(call, from, to, env = {}) {
  const d = Math.hypot(to.x - from.x, to.y - from.y, (to.alt || 0) - (from.alt || 0));
  let rl = call.sl - WATER.SPREAD_DB_PER_DECADE * Math.log10(Math.max(d, WATER.SPREAD_NEAR_M)) - absDbPerM(call.freqKHz) * d;
  if (env.depthM > 0) {
    const fc = cutoffKHz(env.depthM);
    if (call.freqKHz < fc) rl -= WATER.CUTOFF_ROLLOFF_DB * Math.log10(fc / Math.max(1e-3, call.freqKHz));
  }
  return rl;
}

/** Ambient noise, dB re 1 uPa, in the band of a call at `freqKHz` (fish band below NOISE_HF_KHZ, shrimp band above), at wind `windMs`. */
export const waterNoiseDb = (windMs = 0, freqKHz = 0.3) => (freqKHz >= WATER.NOISE_HF_KHZ ? WATER.NOISE_HF_DB : WATER.NOISE_DB) + WATER.NOISE_WIND_DB_PER_MS * Math.max(0, windMs);

/**
 * Salience of a water call at a listener: SNR above the louder of ambient noise and the listener's hearing threshold at that frequency.
 * env: { windMs, depthM, hearing(speciesId, freqKHz) -> threshold dB re 1 uPa or undefined }.
 */
export function waterSalience(call, from, to, env = {}) {
  const rl = waterReceivedLevel(call, from, to, env);
  const thr = env.hearing && to.speciesId ? env.hearing(to.speciesId, call.freqKHz) : undefined;
  if (thr === Infinity) return 0; // outside the listener's hearing range (fixed 1.8.0: it was treated as no limit)
  const floor = Math.max(waterNoiseDb(env.windMs, call.freqKHz), Number.isFinite(thr) ? thr : -Infinity);
  const s = (rl - floor - WATER.SNR_MIN_DB) / WATER.SPAN_DB;
  return s < 0 ? 0 : s > 1 ? 1 : s;
}

/** Largest distance (m, no cutoff, no hearing limit) at which a water call is above the ambient noise floor. */
export function waterAudibleRange(call, windMs = 0) {
  const budget = call.sl - waterNoiseDb(windMs, call.freqKHz) - WATER.SNR_MIN_DB;
  const ex = (d) => budget - WATER.SPREAD_DB_PER_DECADE * Math.log10(Math.max(d, 1)) - absDbPerM(call.freqKHz) * d;
  if (ex(1) <= 0) return 0;
  let lo = 1, hi = 1e5;
  if (ex(hi) > 0) return hi;
  for (let i = 0; i < 80; i++) { const m = 0.5 * (lo + hi); if (ex(m) > 0) lo = m; else hi = m; }
  return lo;
}

// ---------- smell ----------
export const SMELL = Object.freeze({
  ACTIVE_S: 1800, // RESEARCH §14: damselfish alarm cue in reef water no longer evokes a response after 30 min (Chivers et al. 2013)
  CURRENT_MS: 0.06, // RESEARCH §14: Caribbean reef current about 6 cm/s (Bayraktarov et al. 2014, Tayrona: 6.4 exposed, 5.9 sheltered)
  CURRENT_DIR: 0, // illustrative: along-reef, toward +x (one steady current, user decision 2026-11-12)
  DIFF_M2S: 0.02, // illustrative: horizontal eddy diffusivity (no reef value found, RESEARCH §14 gap); puff variance grows by 2 K t
  SIGMA0_M: 1.5, // illustrative: initial puff radius (a struggling, bleeding fish over a metre or two)
  KILL_Q: 400, // illustrative: cue released by one kill, in threshold units x m^2 (puff mass); see THRESH
  THRESH: 1, // illustrative unit: concentration at which a listener first responds (a dose threshold exists: RESEARCH §14, Chivers 2013)
  SPAN_DECADES: 1.5, // illustrative: log10 concentration range from first response to full salience (threat-sensitive: Lonnstedt & McCormick 2011)
  MAX_PUFFS: 256, // bound, not a model value
  STEP_S: 1, // not a model value: listeners read the plume once a second (it changes over minutes)
});

/** Potency of a cue `age` seconds old: 1 fresh, falling to 0 at SMELL.ACTIVE_S (end point sourced, linear shape illustrative). */
export const cuePotency = (age) => (age < 0 ? 1 : age >= SMELL.ACTIVE_S ? 0 : 1 - age / SMELL.ACTIVE_S);

/**
 * A field of drifting, spreading puffs. deposit() adds a puff; concentration() sums them at a point (depth-averaged: the reef is
 * shallow). Puff centres move with the uniform current exactly, so there is no grid diffusion error. Deterministic.
 */
export function createPlumeField({ current = SMELL.CURRENT_MS, dir = SMELL.CURRENT_DIR, K = SMELL.DIFF_M2S, max = SMELL.MAX_PUFFS } = {}) {
  let puffs = [];
  let ux = current * Math.cos(dir), uy = current * Math.sin(dir);
  return {
    /**
     * q: mass (threshold units x m^2); threat: species id the cue names (the killer, by diet labelling); kind: 'alarm' | 'diet';
     * victim: species id of the injured animal (who recognises the cue depends on it); extra: fields kept on the puff (e.g. killId).
     */
    deposit(x, y, t, q, threat, kind = 'alarm', victim = null, extra = null) {
      puffs.push({ x, y, t, q, threat, kind, victim, ...(extra || {}) });
      if (puffs.length > max) puffs.splice(0, puffs.length - max);
    },
    /** Drop puffs older than the active time. */
    prune(now) { if (puffs.length && now - puffs[0].t >= SMELL.ACTIVE_S) puffs = puffs.filter((p) => now - p.t < SMELL.ACTIVE_S); },
    /**
     * Concentration at (x, y) at time `now`, threshold units. With `perThreat`, a Map threat -> concentration. `weight(puff)` (optional)
     * scales each puff, e.g. by how much this listener cares about the threat and the victim (0 skips the puff). `best` (optional
     * object) receives { x, y, v, threat } of the puff that contributed most, for drawing where a smell came from.
     */
    concentration(x, y, now, perThreat = false, weight = null, best = null) {
      const out = perThreat ? new Map() : null;
      let c = 0;
      if (best) best.v = 0;
      for (const p of puffs) {
        const age = now - p.t;
        if (age < 0) continue;
        const wq = weight ? weight(p) : 1;
        if (!(wq > 0)) continue;
        const pot = cuePotency(age);
        if (pot <= 0) continue;
        const cx = p.x + ux * age, cy = p.y + uy * age;
        const s2 = SMELL.SIGMA0_M * SMELL.SIGMA0_M + 2 * K * age;
        const d2 = (x - cx) ** 2 + (y - cy) ** 2;
        if (d2 > 25 * s2) continue; // beyond 5 sigma: nothing
        const v = ((p.q * pot * wq) / (2 * Math.PI * s2)) * Math.exp(-d2 / (2 * s2));
        c += v;
        if (out) out.set(p.threat, (out.get(p.threat) || 0) + v);
        if (best && v > best.v) { best.v = v; best.x = cx; best.y = cy; best.threat = p.threat; }
      }
      return out || c;
    },
    /** Drifted puff centres now, for drawing: { x, y, r (1 sigma, m), pot, threat, kind }. */
    centres(now) {
      return puffs.map((p) => { const age = now - p.t; return { x: p.x + ux * age, y: p.y + uy * age, r: Math.sqrt(SMELL.SIGMA0_M ** 2 + 2 * K * age), pot: cuePotency(age), threat: p.threat, kind: p.kind }; });
    },
    setCurrent(ms, d = dir) { ux = ms * Math.cos(d); uy = ms * Math.sin(d); },
    current: () => ({ x: ux, y: uy }),
    clear() { puffs = []; },
    size: () => puffs.length,
  };
}

/** Salience 0-1 of a concentration (threshold units): 0 at or below threshold, log-scaled above it (threat-sensitive). */
export function smellSalience(c) {
  if (!(c > SMELL.THRESH)) return 0;
  const s = Math.log10(c / SMELL.THRESH) / SMELL.SPAN_DECADES;
  return s > 1 ? 1 : s;
}

// ---------- electric ----------
export const ELECTRIC = Object.freeze({
  SHARK_M: 0.3, // RESEARCH §14: juvenile hammerhead and sandbar sharks orient to a prey-like dipole from about 30 cm (Kajiura & Holland 2002)
  RAY_M: 0.44, // RESEARCH §14: Atlantic stingray in seawater, maximum orientation distance 44 cm (McGowan & Kajiura 2009)
  MAX_M: 0.5, // RESEARCH §14: bioelectric fields are detectable at under half a metre (Gardiner et al. 2014)
  PREY_UV: Object.freeze({ teleost: 112, invertebrate: 21, elasmobranch: 23 }), // RESEARCH §14: Bedore & Kajiura 2013 (teleost 39-319, invertebrate 14-28, elasmobranch 18-30 uV); geometric mid of each range
  REF_UV: 112, // illustrative: the reference prey for SHARK_M and RAY_M is a teleost (the dipoles mimicked small prey)
});

/**
 * Electric detection distance (m) of a predator kind ('shark' | 'ray') for a prey taxon. A dipole field falls as 1/r^3, so at a fixed
 * threshold the reach scales with the cube root of source strength (RESEARCH §14; the scaling is physics, the reference is illustrative).
 */
export function electricRange(kind, preyTaxon = 'teleost') {
  const base = kind === 'ray' ? ELECTRIC.RAY_M : kind === 'shark' ? ELECTRIC.SHARK_M : 0;
  const uv = ELECTRIC.PREY_UV[preyTaxon] ?? ELECTRIC.REF_UV;
  return Math.min(ELECTRIC.MAX_M, base * Math.cbrt(uv / ELECTRIC.REF_UV));
}

/** True when a predator of `kind` at `from` senses prey of `taxon` at `to` (3-D distance, alt = height above the seabed). */
export function electricDetects(kind, taxon, from, to) {
  const r = electricRange(kind, taxon);
  return r > 0 && Math.hypot(to.x - from.x, to.y - from.y, (to.alt || 0) - (from.alt || 0)) <= r;
}

// ---------- registration with fear.js cueStrength() ----------
registerChannel(Channel.WATER, (cue, from, to, env) => waterSalience(cue, from, to, env));
registerChannel(Channel.SMELL, (cue, from, to, env) => (env.plume ? smellSalience(env.plume.concentration(to.x, to.y, env.now ?? 0)) : 0));
registerChannel(Channel.ELECTRIC, (cue, from, to) => (electricDetects(cue.kind, cue.taxon, from, to) ? 1 : 0));
