// REEF-1: the invasive red lionfish (Pterois volitans) on the reef, a hypothesis toggle that is OFF by default.
//
// Off = the lionfish does not exist: this module is imported but nothing in a normal run calls it, no animal is added, no rng stream is
// opened (the baseline hash is untouched). On = a caller builds the roster with withLionfish() BEFORE createSim (the page's `?lionfish=1`
// link, the tests, tools): it returns copies of the animals, species, D, R and DOM with the lionfish added, so no shared table is mutated.
//
// What the toggle models (evidence gate: docs/research-drafts/REEF-R1R2.md "go / no-go"; this build: docs/research-drafts/REEF-1.md):
//  1. Partial prey naivety. Small fish let a lionfish come closer than a native piscivore: closest approach about 0.5-0.75 of the distance
//     kept from native groupers and snappers, and about the distance kept from a harmless wrasse or squirrelfish (Anton et al. 2016, MEPS
//     544:257-269, full text; the prey there is the WHITE grunt Haemulon plumierii, a congener of the roster's French grunt, so applying it
//     to the roster is a transfer). Applied here as one illustrative factor inside that band to (a) the distance at which prey notice a
//     hunting lionfish and (b) how strongly the sighting raises their fear. NOT near-zero R: the paper shows partial recognition only.
//     The authors' caveat travels with it: approach distance is not kill risk, and the short distance "might arise not from a lack of
//     recognition ... but from a shorter striking distance" (jet reach 9.6 cm, Albins & Lyons 2012, read only via Anton).
//  2. Diet: fish 1-12 cm TL (Albins & Hixon 2008, MEPS 367:233, stomach contents, full text). The D row below is the roster's small fish.
//  3. A validation counter (readout): small fish removed by the lionfish, to compare with Albins & Hixon's -79% mean net recruitment on
//     patch reefs with one lionfish over 5 weeks (per reef, NOT a rate; a direction and an order of magnitude only).
//
// Everything else (count, swim height, strike speed and success, home range, mass, activity at all hours) is illustrative. Not modelled, by
// the gate: a forgetting time (the optional REEF-2 witness learning, src/reef/witness.js, is a separate second toggle, off by default), a lateral-line range, a lionfish diel timing (unlisted in
// diel.js ACTIVITY, so it is active at every hour), or any change of naivety with time since invasion.
import { Stratum, Cover, FRAME_MIN, FRAME_MAX, mulberry32 } from '../contracts.js';
import { CLASS } from './species.js';
import { SWIM_ALT } from './tables.js';
import { createWitness } from './witness.js';

export const LIONFISH_ID = 'red-lionfish';

/**
 * Naivety constants. `range` and `alarm` are one illustrative factor each, taken inside Anton et al.'s 0.5-0.75 distance ratio (Exp 1: 42%
 * shorter than for the Nassau grouper = 0.58; Exp 2: 35-49% shorter than three native piscivores = 0.51-0.65; 27% shorter than for the
 * yellowtail snapper, not significant = 0.73; field: 25-30% closer than for two groupers = 0.70-0.75). 0.625 is the middle of the band.
 */
export const NAIVETY = Object.freeze({
  BAND: Object.freeze([0.5, 0.75]), // the licensed band (REEF-R1R2.md); tests check every constant against it
  RANGE_X: 0.625, // illustrative, inside the cited band: prey notice a hunting lionfish at this fraction of the distance they notice a native hunter
  ALARM_X: 0.625, // illustrative, inside the cited band: a sighting raises fear by this fraction of the native-piscivore value
});

/** Number of lionfish spawned when the toggle is on (illustrative; Albins & Hixon used one per 1-3 m2 patch reef, far denser than this open reef). */
export const COUNT = 6;
/** Seed offset of the spawn's own rng stream (the sim, terrain and hooks use +7, +31, +977 and others; this one is only opened when on). */
export const SEED_OFFSET = 4409;

/** The roster entry (mirrors reef/species.js sp()). Mass, stratum, half-life and refuge are illustrative. */
export function lionfishSpecies() {
  return {
    id: LIONFISH_ID, name: 'Red lionfish (invasive, toggle)', massKg: 0.2, stratum: Stratum.SHRUB_RIPARIAN, calls: [], halfLifeS: 60, refuge: 'burrow',
    illustrative: { massKg: true, stratum: true, calls: true, halfLifeS: true, refuge: true },
  };
}

/**
 * Danger of a lionfish to each prey (the same D matrix as everywhere): who it hunts and how well it handles them (ecology.js D_PREF caps
 * capture at D >= 0.5). The set is the roster's small fish, the "1-12 cm TL" of Albins & Hixon's stomach contents; the ordinals are the
 * native hunters' own values for the same prey (graysby, grouper and trumpetfish rows in reef/species.js D_SPARSE) and illustrative. The
 * French grunt is a juvenile white-grunt stand-in (a white grunt was among the identified prey; congener). The naivety does NOT lower these
 * numbers: it is applied to the prey's side only (NAIVETY), so the lionfish handles its prey as well as a native hunter would.
 */
export const DIET = Object.freeze({
  'bicolor-damselfish': 0.5, 'blue-chromis': 0.5, 'bluehead-wrasse': 0.5, 'yellowhead-jawfish': 0.4, 'sharknose-goby': 0.3, 'french-grunt': 0.2,
});

/**
 * The prey-side factors for a pair, or null. sim.js reads `speciesMap[predator].naive` directly (see the lead patch in REEF-1.md); this is the
 * same rule as a function, for tests and tools. A prey that is not on the lionfish's menu, or any other predator, has none.
 */
export function naivety(predatorId, preyId, species) {
  const nv = species && species[predatorId] && species[predatorId].naive;
  return nv && DIET[preyId] ? nv : null;
}

const classOf = (id) => CLASS[id] || (id === LIONFISH_ID ? 'Actinopterygii' : 'Aves');
const LOGIT_SLOPE = 1.0, CROSS_CLASS_SHRINK = 0.5; // species.js DOM constants (illustrative there)

/**
 * Where the lionfish are: near coral heads on the reefs closest to the colony (where the small recruits live), from the toggle's own rng
 * stream. features = allFeatures(); sample = terrain sample (cover). Returns animals {id, speciesId, x, y, state, alt}.
 */
export function spawnLionfish({ seed, features, sample, n = COUNT }) {
  const rng = mulberry32(seed + SEED_OFFSET);
  const heads = features.filter((f) => f.kind === 'coral_head' && f.patch !== undefined).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y)).slice(0, 40);
  const out = [];
  const ok = (x, y) => x > FRAME_MIN + 3 && x < FRAME_MAX - 3 && y > FRAME_MIN + 3 && y < FRAME_MAX - 3 && sample(x, y).cover !== Cover.WATER;
  for (let i = 0; i < n && heads.length; i++) {
    const h = heads.splice(Math.floor(rng() * heads.length), 1)[0];
    for (let k = 0; k < 20; k++) {
      const x = h.x + (rng() * 2 - 1) * (h.r + 0.6), y = h.y + (rng() * 2 - 1) * (h.r + 0.6);
      if (ok(x, y)) { out.push({ id: `rf-${LIONFISH_ID}-${i}`, speciesId: LIONFISH_ID, x, y, state: 'forage', alt: SWIM_ALT[LIONFISH_ID] ?? 0.4 }); break; }
    }
  }
  return out;
}

/**
 * The roster with the lionfish added. In: { animals, species (array or id map), D, R, DOM, features, sample, seed, n?, naive? }. Out: new
 * { animals, species (same shape as given), D, R, DOM }; nothing passed in is mutated. `naive`: false = the prey treat it like a native
 * hunter (the control), or { range, alarm } to override NAIVETY (both must stay in NAIVETY.BAND for the labelled claim to hold).
 */
export function withLionfish({ animals, species, D, R, DOM, features, sample, seed, n = COUNT, naive, learning = false, witness }) {
  const entry = lionfishSpecies();
  const nv = naive === false ? undefined : { range: naive?.range ?? NAIVETY.RANGE_X, alarm: naive?.alarm ?? NAIVETY.ALARM_X };
  if (nv) entry.naive = nv;
  // REEF-2 (src/reef/witness.js, docs/research-drafts/REEF-2.md): a second toggle. Off (the default) the naive object is exactly REEF-1's. On, it carries `of(prey, lionfish, now, animals)`,
  // which sim.js asks for a per-prey factor (lead patch REEF-2-lead-patch.diff); the caller can read the state from `kit.witness`.
  const w = learning && nv ? createWitness({ base: nv, menu: DIET, lionId: LIONFISH_ID, ...(witness || {}) }) : null;
  if (w) entry.naive = Object.assign(nv, { of: w.of });
  const isArr = Array.isArray(species);
  const ids = (isArr ? species : Object.values(species)).map((s) => s.id);
  const spec = isArr ? [...species, entry] : { ...species, [LIONFISH_ID]: entry };
  const massOf = (id) => (isArr ? species.find((s) => s.id === id) : species[id]).massKg;
  const strat = (id) => (isArr ? species.find((s) => s.id === id) : species[id]).stratum;
  const D2 = {}, R2 = {}, DOM2 = {};
  for (const t of ids) {
    D2[t] = { ...D[t], [LIONFISH_ID]: 0 }; // no native hunter takes it (the lionfish has few predators in the Atlantic; none is modelled)
    R2[t] = { ...R[t], [LIONFISH_ID]: strat(t) === entry.stratum ? 0.3 : 0.1 };
    DOM2[t] = { ...DOM[t] };
  }
  D2[LIONFISH_ID] = Object.fromEntries([...ids, LIONFISH_ID].map((l) => [l, DIET[l] || 0]));
  R2[LIONFISH_ID] = Object.fromEntries([...ids, LIONFISH_ID].map((l) => [l, l === LIONFISH_ID ? 1 : strat(l) === entry.stratum ? 0.3 : 0.1]));
  DOM2[LIONFISH_ID] = { [LIONFISH_ID]: 0.5 };
  for (const o of ids) {
    let p = 1 / (1 + Math.exp(-LOGIT_SLOPE * Math.log(entry.massKg / massOf(o))));
    if (classOf(o) !== classOf(LIONFISH_ID)) p = 0.5 + (p - 0.5) * CROSS_CLASS_SHRINK;
    DOM2[LIONFISH_ID][o] = p;
    DOM2[o][LIONFISH_ID] = 1 - p;
  }
  return { animals: [...animals, ...spawnLionfish({ seed, features, sample, n })], species: spec, D: D2, R: R2, DOM: DOM2, witness: w };
}

/** The roster's small fish: the lionfish's menu (Albins & Hixon 2008 stomach contents: fish 1-12 cm TL). */
export const SMALL_FISH = Object.freeze(Object.keys(DIET));

/**
 * The validation counter (panel line and tests) from a run's ecoLog: lionfish kills, kills of small fish by every predator, and the share
 * the lionfish took. `seconds` is the run length. Compare with a control run (same seed, toggle off): `removalChange(on, off)` is the
 * fractional change in small-fish removals, the analogue of Albins & Hixon's per-reef comparison (-79% net recruitment over 5 weeks,
 * 20 patch reefs, ONE lionfish per reef; not a rate and not comparable in size to a sim run of minutes).
 */
export function readout(ecoLog, animals, seconds) {
  const lions = animals.filter((a) => a.speciesId === LIONFISH_ID).length;
  let kills = 0, hunts = 0, escapes = 0, smallAll = 0;
  const byPrey = {};
  for (const e of ecoLog) {
    const small = SMALL_FISH.includes(e.prey);
    if (e.kind === 'kill') {
      if (small) smallAll++;
      if (e.predator === LIONFISH_ID) { kills++; byPrey[e.prey] = (byPrey[e.prey] || 0) + 1; }
    } else if (e.predator === LIONFISH_ID && e.kind === 'escape') escapes++;
    else if (e.predator === LIONFISH_ID && e.kind === 'end') hunts++;
  }
  const hours = Math.max(seconds, 1) / 3600;
  return { lions, kills, escapes, endedHunts: hunts, byPrey, smallKilledAll: smallAll, share: smallAll ? kills / smallAll : 0, killsPerLionfishHour: lions ? kills / lions / hours : 0 };
}
/** Fractional change in small-fish removals, lionfish run versus control run (both from readout()). */
export const removalChange = (on, off) => (off.smallKilledAll ? on.smallKilledAll / off.smallKilledAll - 1 : null);
