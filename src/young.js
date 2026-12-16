// Young animals for the plains pronghorn and the savanna impala (FAWN-1). Pure: no sim state, no rng of its own except a seeded hash.
// Used by src/sim.js only when createSim({ young: true }) or sim.setYoung(true); off = none of this runs and every seeded run is hash-identical.
//
// Evidence and depth (draft docs/research-drafts/FAWN-1.md):
//   Hahn 2024 (Oklahoma State MS thesis, pronghorn fawns, Oklahoma panhandle), FULL TEXT (open PDF, text extracted with pdf2txt): neonate mass 3.4-3.5 kg (p.24); coyote
//   the leading predator, 41 of 61 fawn deaths (p.25); predation over 90% of deaths (p.31); Kaplan-Meier survival 11.5% / 13.3% to 60 days (p.26).
//   Hiding two weeks then following, and survival rising beyond 60 days of age as speed lets fawns evade: cited there from Autenrieth & Fichter 1975
//   and Byers 1997 / Gregg 2001 (SEC: the primary papers were not read). Idaho 2021 (Panting), Yellowstone 2009 and Seidler 2014 were blocked by
//   bot checks and are NOT used for any number here.
//   Impala: no age-class number read (the jackal thesis opened has only its introduction in the extract). Impala values copy the pronghorn ones
//   and are `illustrative`.
export const YOUNG = Object.freeze({
  SPECIES: Object.freeze(['pronghorn', 'impala']), // plains and savanna; every other species stays adult
  SHARE: 0.3, // illustrative: young are this share of the herd in the fawning window (twins common: Hahn 2024 p.24, 1.3 fawns per collared doe in 2023, derived)
  AGE_MAX_DAYS: 28, // illustrative: births are synchronised over about 2.5 weeks (Hahn 2024 p.31, FT), so young in the window are 0-28 days old
  HIDE_DAYS: 14, // Hahn 2024 p.13 citing Autenrieth & Fichter 1975 (SEC): two weeks hiding, then followers
  FOLLOW_UNTIL_DAYS: 60, // Hahn 2024 p.13 citing Byers 1997, Gregg 2001 (SEC): survival rises past 60 days as speed and mobility let fawns evade
  BIRTH_KG: 3.5, // Hahn 2024 p.24 (FT): mean capture mass 3.4-3.5 kg (a few days old, so a little above birth)
  SPEED_BIRTH: 0.5, // illustrative: a follower's speed scale at the end of hiding, rising linearly to 1 at FOLLOW_UNTIL_DAYS
  FOLLOW_R_M: 20, // illustrative: a follower within this distance of an adult of its species forages on; farther, it closes up
});

/** Seeded hash in [0, 1) (mulberry-style); the sim rng is never touched. */
export function hash01(seed, id, salt = 0) {
  let h = (seed ^ Math.imul(id | 0, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d); h = Math.imul(h ^ (h >>> 15), 0x846ca68b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Age in days for a young animal, or null when this animal stays adult. `idx` is a stable integer per animal. */
export function youngAge(seed, idx, speciesId) {
  if (!YOUNG.SPECIES.includes(speciesId)) return null;
  if (hash01(seed, idx, 1) >= YOUNG.SHARE) return null;
  return hash01(seed, idx, 2) * YOUNG.AGE_MAX_DAYS;
}

/** 'hider' (lies still), 'follower' (follows an adult), or 'adult'. */
export function stage(ageDays) {
  if (ageDays == null) return 'adult';
  return ageDays < YOUNG.HIDE_DAYS ? 'hider' : ageDays < YOUNG.FOLLOW_UNTIL_DAYS ? 'follower' : 'adult';
}
export const hides = (ageDays) => stage(ageDays) === 'hider';

/** Growth fraction 0..1 (0 at birth, 1 at FOLLOW_UNTIL_DAYS); illustrative linear. */
const growth = (ageDays) => Math.min(1, Math.max(0, ageDays / YOUNG.FOLLOW_UNTIL_DAYS));

/** Body mass of the animal in kg; the adult mass for an adult. Feeds CAN-1's heavyPreyWeight. */
export function massKg(adultKg, ageDays) {
  if (ageDays == null) return adultKg;
  const b = Math.min(YOUNG.BIRTH_KG, adultKg);
  return b + (adultKg - b) * growth(ageDays);
}

/** Speed multiplier: 0 for a hider (it does not move off its bed), SPEED_BIRTH..1 for a follower, 1 for an adult. */
export function speedScale(ageDays) {
  if (ageDays == null) return 1;
  if (ageDays < YOUNG.HIDE_DAYS) return 0;
  const g = Math.min(1, (ageDays - YOUNG.HIDE_DAYS) / (YOUNG.FOLLOW_UNTIL_DAYS - YOUNG.HIDE_DAYS));
  return YOUNG.SPEED_BIRTH + (1 - YOUNG.SPEED_BIRTH) * g;
}
