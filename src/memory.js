// MEM-3: shared habituation and sensitisation core (docs/research-drafts/MEM-3.md). Pure and deterministic: no rng, no DOM, no sim imports.
// State is keyed animal id x cue class. gain() is a response multiplier: 1 is the full, naive response; a harmless repeat lowers it; a real attack
// nearby restores it (and sensitises it a little above 1); time pulls every key back toward 1. A cue of another class has its own key and stays at 1.
//
// Sourced: the per-exposure size (a response that falls from about 100% to 40-50% over the first 26 exposures, every ~2 min, stimulus-specific,
// still responding to real predators; Hemmi & Merkle 2009 Proc R Soc B, PMC2817115, full text read) and the directions (nonlinear asymptotic decline,
// spontaneous recovery when the stimulus is withheld, a strong stimulus dishabituates; Blumstein 2016 Anim Behav 120:255, full text read).
// NOT sourced: how fast recovery is (neither paper gives a time), the floor, the size of the sensitisation overshoot. Those are `illustrative`.
export const MEMORY = Object.freeze({
  STEP: 0.03, // per harmless exposure: 0.97^26 = 0.45, Hemmi & Merkle 2009 (about 40-50% after 26 dummy passes)
  FLOOR: 0.05, // illustrative: a habituated key never falls below this (Blumstein 2016: the decline is asymptotic; the asymptote is not given)
  RECOVERY_TAU_S: 3600, // illustrative, unsourced: e-folding time of the return toward 1 (Blumstein 2016 gives the direction, not a time)
  SENS_GAIN: 1.25, // illustrative: a real attack sets the key just above 1 (sensitisation), then it decays back like any other key
  SENS_MAX: 1.25, // upper bound of gain, same as SENS_GAIN
});

/** The cue class of an alarm: who called x what it is about. A different caller species or a different threat is a different class. */
export const cueKey = (callerSpeciesId, threatId) => `${callerSpeciesId}>${threatId}`;
/** The threat part of a cue key (after the last '>'). */
export const threatOf = (key) => key.slice(key.lastIndexOf('>') + 1);

const EPS = 5e-4; // a key this close to 1 is dropped

/** A memory. `opts` overrides MEMORY constants (tests, experiments). */
export function createMemory(opts = {}) {
  const C = { ...MEMORY, ...opts };
  const m = new Map(); // animalId -> Map(cueKey -> gain)

  const ensure = (id) => { let k = m.get(id); if (!k) { k = new Map(); m.set(id, k); } return k; };

  return {
    constants: C,
    /** Response multiplier for this animal and cue class: 1 when never seen or fully recovered. */
    gain(animalId, key) {
      const k = m.get(animalId);
      const g = k && k.get(key);
      return g === undefined ? 1 : g;
    },
    /** A cue was heard. harmless (not followed by an attack): the key's gain falls by STEP (to FLOOR). Otherwise a real attack: the key is
     *  restored and sensitised to SENS_GAIN. Returns the new gain. */
    onCue(animalId, key, harmless) {
      const k = ensure(animalId);
      const g = k.get(key);
      if (harmless) {
        const ng = Math.max(C.FLOOR, (g === undefined ? 1 : g) * (1 - C.STEP));
        k.set(key, ng);
        return ng;
      }
      k.set(key, C.SENS_GAIN);
      return C.SENS_GAIN;
    },
    /** Cue classes this animal currently holds a non-neutral gain for. */
    keysOf(animalId) { const k = m.get(animalId); return k ? [...k.keys()] : []; },
    /** Time passes: every key relaxes toward 1 with e-folding time RECOVERY_TAU_S; keys back at ~1 are dropped. */
    step(dt) {
      if (!(dt > 0) || !Number.isFinite(dt) || m.size === 0) return;
      const f = Math.exp(-dt / C.RECOVERY_TAU_S);
      for (const [id, k] of m) {
        for (const [key, g] of k) {
          const ng = 1 + (g - 1) * f;
          if (Math.abs(ng - 1) < EPS) k.delete(key); else k.set(key, ng);
        }
        if (k.size === 0) m.delete(id);
      }
    },
    forget(animalId) { m.delete(animalId); },
    reset() { m.clear(); },
    /** Number of animals holding any non-neutral key (a readout). */
    size() { return m.size; },
    /** Mean gain over every held key (1 if none); a readout. */
    meanGain() { let s = 0, n = 0; for (const k of m.values()) for (const g of k.values()) { s += g; n++; } return n ? s / n : 1; },
  };
}
