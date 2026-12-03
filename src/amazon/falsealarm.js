// Amazon biome: false alarms and trust (docs/AMAZON-PLAN.md section 12, mechanic 4). Pure ES module, no DOM, no sim imports.
// Munn 1986 (Nature 319:143-145; abstract only, NOT read): the shrike-tanager and Thamnomanes schistogynus appear to use the predator alarm deceptively to
// raise their own capture of insects flushed by flock-mates. Direction is from the abstract; every rate below is illustrative until the paper is read.
import { ID } from './ids.js';
import { mulberry32 } from '../contracts.js';

export const FALSE_ALARM = Object.freeze({
  RATE: Object.freeze({ [ID.SHRIKE_TANAGER]: 0.15, [ID.SLATE]: 0.10, [ID.DUSKY]: 0.06 }), // illustrative: chance per alarm opportunity when competing for prey (Munn 1986 direction; antshrikes are the other sentinel genus)
  IDLE_FACTOR: 0.15, // illustrative: not competing for prey, a caller rarely cheats
  TRUST_START: 1, // illustrative
  TRUST_FLOOR: 0.15, // illustrative: never fully ignore an alarm (a real predator would be missed)
  FALSE_PENALTY: 0.3, // illustrative: fraction of current trust lost per detected false alarm
  REAL_BOOST: 0.1, // illustrative: fraction of the gap to 1 regained per confirmed real alarm
  RECOVER_PER_S: 1 / 900, // illustrative: slow recovery of trust toward 1 (about 15 min for the gap to close by 63%)
  COVER_TRUST: 0.35, // illustrative: below this trust a receiver does not drop into cover or mob, it only looks
});

/** Chance that a caller gives a false alarm on an opportunity. 0 for species that are not deceptive callers. */
export function falseAlarmChance(callerSpeciesId, competingForPrey) {
  const r = FALSE_ALARM.RATE[callerSpeciesId] || 0;
  return competingForPrey ? r : r * FALSE_ALARM.IDLE_FACTOR;
}

/** Scale a response by trust (0-1): height change and approach shrink with trust, and cover seeking or mobbing drops out below COVER_TRUST. */
export function scaleResponse(response, trust) {
  const t = Math.max(0, Math.min(1, trust));
  const act = t >= FALSE_ALARM.COVER_TRUST;
  return { ...response, dz: response.dz * t, seekCover: !!response.seekCover && act, flee: !!response.flee && act, mob: !!response.mob && act, trust: t };
}

/** Per-caller trust ledger. Deterministic for a seed (the rng is only used by rollFalseAlarm). */
export function createTrustLedger({ seed = 1 } = {}) {
  const rng = mulberry32(seed);
  const book = new Map(); // callerId -> {t, at, falseN, realN}
  const rec = (id, now) => {
    let e = book.get(id);
    if (!e) { e = { t: FALSE_ALARM.TRUST_START, at: now, falseN: 0, realN: 0 }; book.set(id, e); }
    return e;
  };
  const settle = (e, now) => { // slow recovery toward 1 since the last update
    const dt = Math.max(0, now - e.at);
    e.t = 1 - (1 - e.t) * Math.exp(-FALSE_ALARM.RECOVER_PER_S * dt);
    e.at = now;
  };
  return {
    /** Receivers learn whether an alarm was real. Returns the caller's trust after the update. */
    recordAlarm(callerId, real, now) {
      const e = rec(callerId, now); settle(e, now);
      if (real) { e.realN++; e.t += (1 - e.t) * FALSE_ALARM.REAL_BOOST; }
      else { e.falseN++; e.t = Math.max(FALSE_ALARM.TRUST_FLOOR, e.t * (1 - FALSE_ALARM.FALSE_PENALTY)); }
      return e.t;
    },
    /** Trust in a caller at time now (0.15-1), recovering slowly since its last alarm. */
    trust(callerId, now) {
      const e = book.get(callerId);
      if (!e) return FALSE_ALARM.TRUST_START;
      return 1 - (1 - e.t) * Math.exp(-FALSE_ALARM.RECOVER_PER_S * Math.max(0, now - e.at));
    },
    counts(callerId) { const e = book.get(callerId); return e ? { false: e.falseN, real: e.realN } : { false: 0, real: 0 }; },
    /** Seeded draw: does this caller cheat on this opportunity? */
    rollFalseAlarm: (callerSpeciesId, competingForPrey) => rng() < falseAlarmChance(callerSpeciesId, competingForPrey),
    /** A receiver's response scaled by its trust in the caller. */
    responseScaled(response, callerId, now) { return scaleResponse(response, this.trust(callerId, now)); },
  };
}
