// Stimulus-specific habituation (MANGROVE-PLAN §5.3). Pure: no DOM, no sim imports. One habituation state per crab; one factor per stimulus key
// (predator species x approach-direction sector). Each harmless pass multiplies that key's response factor by (1 - STEP): after about 26 passes it is
// ~0.45 of the unhabituated level (Hemmi & Merkle 2009: response to repeated dummy passes fell from ~100% to ~40-50% over the first 26 passes
// [agent-read, RESEARCH §20 pending]). Habituation is highly stimulus-specific, so a new key starts at 1 and a real attack resets only its own key.
// Time is in seconds (`now`); the factor recovers toward 1 exponentially between passes.
export const CONST = Object.freeze({
  STEP: 0.03, // per pass: 0.97^26 = 0.45, Hemmi & Merkle 2009 (~40-50% after 26 passes) [agent-read, RESEARCH §20 pending]
  FLOOR: 0.05, // illustrative: a habituated key never falls below this
  RECOVERY_TAU_S: 3600, // illustrative (recovery not measured, RESEARCH §20.3; Hemmi & Merkle saw no recovery between passes ~2 min apart): e-folding time: the lost part of the response returns as exp(-dt/tau)
  N_SECTORS: 8, // illustrative: approach-direction sectors
});

/** A fresh habituation state for one crab. */
export const createHabit = () => ({ keys: {} });
/** Stimulus key: predator species x approach sector index. */
export const key = (speciesId, sectorIndex) => `${speciesId}|${sectorIndex}`;
/** Sector index of the bearing from (fromX, fromY) to (toX, toY), 0..nSectors-1, counter-clockwise from +x. */
export function sectorOf(fromX, fromY, toX, toY, nSectors = CONST.N_SECTORS) {
  const a = Math.atan2(toY - fromY, toX - fromX);
  const f = (a / (Math.PI * 2) + 1) % 1;
  return Math.min(nSectors - 1, Math.floor(f * nSectors));
}

const recovered = (e, now) => 1 - (1 - e.f) * Math.exp(-Math.max(0, now - e.t) / CONST.RECOVERY_TAU_S);

/** One harmless pass of this key: lowers its factor (after recovering it to `now`). Returns the new factor. */
export function habituate(h, k, now) {
  for (const o of Object.keys(h.keys)) if (o !== k && recovered(h.keys[o], now) > 0.9995) delete h.keys[o]; // keys that have recovered to ~1 are dropped
  const e = h.keys[k];
  const f = e ? recovered(e, now) : 1;
  const nf = Math.max(CONST.FLOOR, f * (1 - CONST.STEP));
  h.keys[k] = { f: nf, t: now };
  return nf;
}
/** Let every key recover to `now` (exponential toward 1); keys back at ~1 are dropped. */
export function recover(h, now) {
  for (const k of Object.keys(h.keys)) {
    const f = recovered(h.keys[k], now);
    if (f > 0.9995) delete h.keys[k]; else h.keys[k] = { f, t: now };
  }
  return h;
}
/** Response multiplier 0..1 for this key at `now`; a never-seen key is 1. Does not change the state. */
export function factor(h, k, now) {
  const e = h.keys[k];
  return e ? recovered(e, now) : 1;
}
/** A real attack: that key goes back to fully sensitive. */
export function sensitize(h, k, now) {
  delete h.keys[k];
  return 1;
}
