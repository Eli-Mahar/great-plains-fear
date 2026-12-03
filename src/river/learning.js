// Acquired recognition of heterospecific alarm cues (RIVER-PLAN §1 point 4). Fish respond to their own species' cue innately; a heterospecific
// cue is ignored until it has been paired with a predator attack (Pollock et al. 2003 [FT], Chivers et al. 2002 [FT]; unfamiliar cue ignored:
// Wisenden et al. 2023 [FT]). Per-INDIVIDUAL learning: each receiver animal carries its own associations (the sim has persistent ids), so one
// bluegill that has learned shiner cue does not make its neighbours learn it. Pure, no sim imports; time is advanced with step(dt).
// Constants illustrative: the lab result that one pairing can suffice [mem, check]; the forgetting half-life is not sourced.

export const LEARN = Object.freeze({
  CAP: 0.6, // illustrative: a learned response never exceeds this weight (below the conspecific 1)
  INCREMENT: 0.7, // illustrative: fraction of the remaining association gained per full-strength pairing (one pairing mostly suffices [mem, check])
  HALF_LIFE_S: 30 * 86400, // illustrative: memory half-life of a learned cue, about a month (slow against a run of hours)
});

/**
 * createLearning({base, learnedCap, increment, halfLifeS}) -> { r, pair, step, stats, reset }.
 * base(receiverSpeciesId, senderSpeciesId) -> the innate weight (tables.js CUE_R at wiring; any function).
 */
export function createLearning({ base = () => 0, learnedCap = LEARN.CAP, increment = LEARN.INCREMENT, halfLifeS = LEARN.HALF_LIFE_S } = {}) {
  const assoc = new Map(); // `${animalId}|${sender}` -> { s (association 0..1 at time t0), t0 }
  let now = 0, pairings = 0, seeded = 0;
  const prior = new Map(); // `${animalId}|${sender}` -> strength 0..1 set by the toggle (kept apart, so switching it off leaves in-run learning; 1.15.3)
  const key = (id, sender) => `${id}|${sender}`;
  const strengthNow = (e) => (e ? e.s * Math.pow(0.5, (now - e.t0) / halfLifeS) : 0);

  /** Current response weight of a receiver to a sender species' cue. Without an animal id: the innate (species) weight. Conspecific cue is never learned. */
  function r(receiverSpeciesId, senderSpeciesId, receiverAnimalId) {
    const b = base(receiverSpeciesId, senderSpeciesId) || 0;
    if (receiverAnimalId === undefined || receiverAnimalId === null || receiverSpeciesId === senderSpeciesId) return b;
    const k = key(receiverAnimalId, senderSpeciesId);
    const s = Math.max(strengthNow(assoc.get(k)), prior.get(k) || 0);
    return b >= learnedCap ? b : b + (learnedCap - b) * s;
  }
  /** Classical conditioning: the receiver smelled the sender's cue while a predator attack happened within the pairing window (the hook checks the window). */
  function pair(receiverAnimalId, receiverSpeciesId, senderSpeciesId, strength = 1) {
    if (receiverSpeciesId === senderSpeciesId) return;
    const k = key(receiverAnimalId, senderSpeciesId);
    const s0 = strengthNow(assoc.get(k));
    const gain = Math.max(0, Math.min(1, strength)) * increment;
    assoc.set(k, { s: s0 + (1 - s0) * gain, t0: now });
    pairings++;
  }
  /** A pre-learned association (the toggle): `n` full pairings' worth, kept apart from in-run learning and never forgotten during the run. */
  function seed(receiverAnimalId, receiverSpeciesId, senderSpeciesId, n = 2) {
    if (receiverSpeciesId === senderSpeciesId) return;
    let s = 0;
    for (let i = 0; i < n; i++) s += (1 - s) * increment;
    prior.set(key(receiverAnimalId, senderSpeciesId), s);
    seeded += n;
  }
  /** Remove every pre-learned association; what fish learned during the run stays. */
  const clearSeeds = () => { prior.clear(); seeded = 0; };
  const step = (dt) => { now += Math.max(0, dt); };
  const stats = () => {
    let sum = 0;
    for (const e of assoc.values()) sum += strengthNow(e);
    return { pairings: pairings + seeded, learnedInRun: pairings, seeded, associations: assoc.size, meanStrength: assoc.size ? sum / assoc.size : 0 };
  };
  const reset = () => { assoc.clear(); prior.clear(); now = 0; pairings = 0; seeded = 0; };
  return { r, pair, seed, clearSeeds, step, stats, reset, time: () => now };
}
