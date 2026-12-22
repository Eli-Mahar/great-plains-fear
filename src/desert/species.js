// Desert biome: species roster and matrices (synthetic Chihuahuan/Sonoran rodent community, docs/DESERT-PLAN.md §4). Mirrors src/river/species.js and
// src/arctic/species.js (same helpers, same export names: SPECIES, D_SPARSE, R_OVERRIDES, CLASS, DOM_OVERRIDES, CITATIONS); species.js builds D, R and DOM
// from these inputs when the biome is the desert. Wildlife only. Ids, period, snake and drummer sets come from ids.js (owned by the lead).
// CALL CHANNELS: most calls travel on the plains sound model ('air'); two are new (ids.js Channel): kangaroo rats' foot-drumming is 'seismic'
// (received through the ground, also by neighbours in burrows) and a squirrel's tail-flag is 'flag' (visual; the heated-tail 'ir' part is added by
// signal.js emit() for pit-viper receivers, never listed here). A flag is not a sound: its `sl` is 0 and its reach is `rangeM` (sight line).
// Every magnitude is illustrative unless a citation is named; masses are typical adult masses "[from memory, check]" (the evidence gate, RESEARCH §19, is
// running in parallel and the lead calibrates later). Source levels are dB SPL at 1 m (air) as in the other biomes.
import { Stratum, CallType } from '../contracts.js';
import { ID, IDS, Channel, Period, PERIOD_OF } from './ids.js';

const { BURROW, GROUND, GRASS, AIR } = Stratum;
const { ALARM, CONTACT } = CallType;

const call = (type, sl, freqKHz, channel = 'air', extra = {}) => ({ type, sl, freqKHz, channel, ...extra }); // channels: 'air' | Channel.SEISMIC | Channel.FLAG

/** `role` is a descriptive tag for the side panel and tests; `groupSize` is the typical spawn group [min, max]; `period` is ids.js PERIOD_OF. */
function sp(id, name, massKg, stratum, calls, halfLifeS, refuge, role, groupSize = [1, 1]) {
  return {
    id, name, massKg, stratum, calls, halfLifeS, refuge, role, groupSize, period: PERIOD_OF[id],
    illustrative: { massKg: true, stratum: true, calls: true, halfLifeS: true, refuge: true, groupSize: true },
  };
}

// Strata (existing Stratum values only, the river/arctic precedent): kangaroo rats, pocket mice and the two squirrels BURROW (they live in burrows and
// mounds, like the plains ground squirrel); cactus mouse GROUND (rock crevice and shrub); jackrabbit, cottontail, roadrunner, snakes and the mammal
// hunters GROUND; the quail GRASS (a small flushing bird, as the plains lark: sim.js flushes GRASS-stratum 'flight' species); owls AIR (they perch,
// state 'perch', and fly low; heights in terrain.js PERCH_ALT and FLY_ALT).
// Refuges map onto the shared kinds: 'burrow' = a kangaroo-rat mound, a burrow or a rock crevice (MOUND features); 'shrub' = a creosote or mesquite
// canopy (SHRUB features); 'tree' = a snag or saguaro; 'flight' = a dash or a flush; 'herd' = a quail covey. A gopher snake enters burrows (guild
// 'colubrid', tables.js), a pit viper waits outside them ('pitviper').
export const SPECIES = [
  // Nocturnal rodents (the signallers and the prey of the pit vipers and owls)
  sp(ID.BANNER_KRAT, 'Banner-tailed kangaroo rat', 0.12, BURROW, [
    call(ALARM, 30, 0.1, Channel.SEISMIC, { rangeM: 15 }), // foot-drum at a snake (Randall, via ids.js); level (an arbitrary seismic amplitude) and the 15 m reach are illustrative; signal.js seismicReach does the attenuation
    call(CONTACT, 30, 0.1, Channel.SEISMIC, { rangeM: 8 }), // drumming between neighbours at the mound (Randall: also a territorial signal); illustrative
  ], 30, 'burrow', 'drummer', [1, 1]), // ~120 g [from memory, check]; one animal per mound
  sp(ID.MERRIAM_KRAT, "Merriam's kangaroo rat", 0.042, BURROW, [
    call(ALARM, 28, 0.1, Channel.SEISMIC, { rangeM: 10 }), // foot-drums at snakes (ids.js DRUMMERS); illustrative level and reach
  ], 30, 'burrow', 'drummer', [1, 1]), // ~42 g [from memory, check]
  sp(ID.DESERT_POCKET, 'Desert pocket mouse', 0.015, BURROW, [], 25, 'shrub', 'forager', [1, 1]), // ~15 g [from memory, check]; silent in release one; hides under the shrub
  sp(ID.BAILEY_POCKET, "Bailey's pocket mouse", 0.028, BURROW, [], 25, 'burrow', 'forager', [1, 1]), // ~28 g [from memory, check]; rocky and shrub cover
  sp(ID.CACTUS_MOUSE, 'Cactus mouse', 0.02, GROUND, [], 25, 'shrub', 'forager', [1, 1]), // ~20 g [from memory, check]; rock and shrub cover, climbs
  // Diurnal and crepuscular prey (alarm callers and tail-flaggers)
  sp(ID.ROCK_SQUIRREL, 'Rock squirrel', 0.7, BURROW, [
    call(ALARM, 85, 3.0), // chirp heard by neighbours (air); level illustrative (ids.js notes the congener's flagging: Rundus 2007)
    call(ALARM, 0, 0, Channel.FLAG, { rangeM: 25 }), // tail-flag at a snake (visual); the infrared part is signal.js's; reach illustrative
  ], 40, 'burrow', 'flagger', [1, 1]), // ~600-800 g [from memory, check]
  sp(ID.ANTELOPE_SQUIRREL, 'White-tailed antelope squirrel', 0.1, BURROW, [
    call(ALARM, 78, 5.0), // trill (air); illustrative
    call(ALARM, 0, 0, Channel.FLAG, { rangeM: 15 }), // flags its white tail; reach illustrative
  ], 30, 'burrow', 'flagger', [1, 1]), // ~100 g [from memory, check]
  sp(ID.JACKRABBIT, 'Black-tailed jackrabbit', 2.3, Stratum.GROUND, [], 45, 'flight', 'prey', [1, 1]), // ~2.3 kg [from memory, check]; flees by speed; silent in the model
  sp(ID.COTTONTAIL, 'Desert cottontail', 0.8, GROUND, [], 45, 'shrub', 'prey', [1, 1]), // ~0.8 kg [from memory, check]; flees to cover
  sp(ID.QUAIL, "Gambel's quail", 0.17, GRASS, [call(ALARM, 92, 2.5), call(CONTACT, 80, 2.0)], 40, 'flight', 'sentinel', [8, 14]), // ~170 g [from memory, check]; loud covey alarm (the sentinel role); levels illustrative
  // Snake harasser and omnivore predator
  sp(ID.ROADRUNNER, 'Greater roadrunner', 0.3, GROUND, [call(CONTACT, 80, 0.6)], 45, 'shrub', 'harasser', [1, 1]), // ~300 g [from memory, check]; a minor threat to small rodents; harasses snakes (ids.js SNAKE_HARASSERS)
  // Snakes: silent
  sp(ID.DIAMONDBACK, 'Western diamondback', 1.5, GROUND, [], 60, 'burrow', 'ambusher', [1, 1]), // ~1-2 kg [from memory, check]; pit viper, ambusher at runways and mounds
  sp(ID.MOJAVE, 'Mojave rattlesnake', 0.9, GROUND, [], 60, 'burrow', 'ambusher', [1, 1]), // ~0.9 kg [from memory, check]; pit viper on open flats
  sp(ID.SIDEWINDER, 'Sidewinder', 0.2, GROUND, [], 60, 'burrow', 'ambusher', [1, 1]), // ~200 g [from memory, check]; small pit viper of sandy flats, nocturnal ambusher
  sp(ID.GOPHER_SNAKE, 'Gopher snake', 0.8, GROUND, [], 60, 'burrow', 'forager-snake', [1, 1]), // ~0.8 kg [from memory, check]; heat-blind (ids.js HEAT_BLIND_SNAKES), enters burrows
  // Owls: silent hunters in release one
  sp(ID.GH_OWL, 'Great horned owl', 1.4, AIR, [], 60, 'flight', 'owl', [1, 1]), // ~1.4 kg [from memory, check]; perch-and-pounce; moonlight helps it (ids.js)
  sp(ID.BARN_OWL, 'Barn owl', 0.45, AIR, [], 45, 'flight', 'owl', [1, 1]), // ~450 g [from memory, check]; quarters low by ear
  // Mammal hunters
  sp(ID.COYOTE, 'Desert coyote', 12, GROUND, [call(CONTACT, 95, 0.9)], 90, 'flight', 'mammal-hunter', [1, 1]), // ~12 kg [from memory, check]; the howl is a contact call, as the plains coyote (silent when hunting)
  sp(ID.KIT_FOX, 'Kit fox', 2.0, GROUND, [], 60, 'burrow', 'mammal-hunter', [1, 1]), // ~2 kg [from memory, check]; nocturnal, kangaroo rats a main prey
  sp(ID.BOBCAT, 'Bobcat', 8, GROUND, [], 60, 'tree', 'mammal-hunter', [1, 1]), // ~8 kg [from memory, check]; stalks from cover
];

/**
 * Mirrors species.js D_SPARSE: danger of threat to listener (D is also the fear input). All magnitudes illustrative ordinals; DIRECTIONS from the plan (§4)
 * and the natural history it names (no number here is from a full text; RESEARCH §19 is pending):
 *  - pit vipers (diamondback, Mojave, sidewinder) -> kangaroo rats highest (ambush at mounds and runways; Randall's drumming is aimed at them), then pocket
 *    mice and cactus mouse, then squirrels and quail chicks; hardly a jackrabbit. Sidewinder is small: rodents only;
 *  - gopher snake -> rodents (it enters burrows), cottontail young and quail eggs and chicks lower;
 *  - owls -> nocturnal rodents and cottontail; the great horned owl is the bigger threat (rabbits, quail at roost, snakes lightly);
 *  - coyote, kit fox, bobcat -> rodents, rabbits and quail (kit fox: kangaroo rats first; bobcat: rabbits first; coyote: rabbits and the kit fox);
 *  - roadrunner -> pocket mice and cactus mouse, and the small snakes as an aside: a MINOR threat (every value 0.3 or lower).
 * Everything else is 0 (the rodents, rabbits and quail threaten no one; no snake is threatened by another).
 */
export const D_SPARSE = {
  [ID.DIAMONDBACK]: {
    [ID.BANNER_KRAT]: 0.85, [ID.MERRIAM_KRAT]: 0.8, [ID.DESERT_POCKET]: 0.6, [ID.BAILEY_POCKET]: 0.6, [ID.CACTUS_MOUSE]: 0.5,
    [ID.ROCK_SQUIRREL]: 0.5, [ID.ANTELOPE_SQUIRREL]: 0.5, [ID.COTTONTAIL]: 0.3, [ID.QUAIL]: 0.3, [ID.JACKRABBIT]: 0.05, // illustrative; adults and young
  },
  [ID.MOJAVE]: {
    [ID.BANNER_KRAT]: 0.75, [ID.MERRIAM_KRAT]: 0.8, [ID.DESERT_POCKET]: 0.55, [ID.BAILEY_POCKET]: 0.5, [ID.CACTUS_MOUSE]: 0.45,
    [ID.ANTELOPE_SQUIRREL]: 0.4, [ID.ROCK_SQUIRREL]: 0.3, [ID.QUAIL]: 0.2, [ID.COTTONTAIL]: 0.2, // illustrative; open-flat hunter
  },
  [ID.SIDEWINDER]: {
    [ID.MERRIAM_KRAT]: 0.6, [ID.DESERT_POCKET]: 0.7, [ID.BANNER_KRAT]: 0.4, [ID.BAILEY_POCKET]: 0.4, [ID.CACTUS_MOUSE]: 0.4, // illustrative; small snake, small rodents
  },
  [ID.GOPHER_SNAKE]: {
    [ID.BANNER_KRAT]: 0.5, [ID.MERRIAM_KRAT]: 0.5, [ID.DESERT_POCKET]: 0.5, [ID.BAILEY_POCKET]: 0.45, [ID.CACTUS_MOUSE]: 0.4,
    [ID.ANTELOPE_SQUIRREL]: 0.3, [ID.ROCK_SQUIRREL]: 0.2, [ID.QUAIL]: 0.2, [ID.COTTONTAIL]: 0.2, // illustrative; active forager that enters burrows
  },
  [ID.GH_OWL]: {
    [ID.BANNER_KRAT]: 0.8, [ID.MERRIAM_KRAT]: 0.8, [ID.DESERT_POCKET]: 0.7, [ID.BAILEY_POCKET]: 0.65, [ID.CACTUS_MOUSE]: 0.6,
    [ID.COTTONTAIL]: 0.6, [ID.JACKRABBIT]: 0.3, [ID.QUAIL]: 0.4, [ID.ROADRUNNER]: 0.1, [ID.GOPHER_SNAKE]: 0.2, [ID.DIAMONDBACK]: 0.05, [ID.MOJAVE]: 0.05, [ID.SIDEWINDER]: 0.2, [ID.KIT_FOX]: 0.05, // illustrative; moonlight helps it (clock.js)
  },
  [ID.BARN_OWL]: {
    [ID.BANNER_KRAT]: 0.65, [ID.MERRIAM_KRAT]: 0.75, [ID.DESERT_POCKET]: 0.75, [ID.BAILEY_POCKET]: 0.6, [ID.CACTUS_MOUSE]: 0.6, [ID.COTTONTAIL]: 0.1, // illustrative; hunts by ear
  },
  [ID.COYOTE]: {
    [ID.COTTONTAIL]: 0.7, [ID.JACKRABBIT]: 0.6, [ID.BANNER_KRAT]: 0.5, [ID.MERRIAM_KRAT]: 0.5, [ID.DESERT_POCKET]: 0.4, [ID.BAILEY_POCKET]: 0.35,
    [ID.CACTUS_MOUSE]: 0.3, [ID.ANTELOPE_SQUIRREL]: 0.4, [ID.ROCK_SQUIRREL]: 0.3, [ID.QUAIL]: 0.4, [ID.KIT_FOX]: 0.6, [ID.ROADRUNNER]: 0.1, [ID.BOBCAT]: 0.05, // illustrative (the kit fox 0.6 mirrors the plains coyote over swift fox)
    [ID.DIAMONDBACK]: 0.1, [ID.MOJAVE]: 0.1, [ID.SIDEWINDER]: 0.1, [ID.GOPHER_SNAKE]: 0.1,
  },
  [ID.KIT_FOX]: {
    [ID.BANNER_KRAT]: 0.8, [ID.MERRIAM_KRAT]: 0.8, [ID.DESERT_POCKET]: 0.6, [ID.BAILEY_POCKET]: 0.5, [ID.CACTUS_MOUSE]: 0.4,
    [ID.COTTONTAIL]: 0.3, [ID.JACKRABBIT]: 0.15, [ID.QUAIL]: 0.3, [ID.ANTELOPE_SQUIRREL]: 0.3, [ID.ROCK_SQUIRREL]: 0.2, // illustrative; kangaroo rats a main prey (ids.js)
  },
  [ID.BOBCAT]: {
    [ID.COTTONTAIL]: 0.8, [ID.JACKRABBIT]: 0.6, [ID.QUAIL]: 0.5, [ID.ROCK_SQUIRREL]: 0.5, [ID.ANTELOPE_SQUIRREL]: 0.4, [ID.BANNER_KRAT]: 0.4,
    [ID.MERRIAM_KRAT]: 0.4, [ID.DESERT_POCKET]: 0.3, [ID.BAILEY_POCKET]: 0.3, [ID.CACTUS_MOUSE]: 0.3, [ID.ROADRUNNER]: 0.1, [ID.KIT_FOX]: 0.1, // illustrative; stalks from cover
    [ID.DIAMONDBACK]: 0.1, [ID.MOJAVE]: 0.1, [ID.SIDEWINDER]: 0.1, [ID.GOPHER_SNAKE]: 0.1,
  },
  [ID.ROADRUNNER]: {
    [ID.DESERT_POCKET]: 0.3, [ID.CACTUS_MOUSE]: 0.3, [ID.BAILEY_POCKET]: 0.25, [ID.MERRIAM_KRAT]: 0.2, [ID.BANNER_KRAT]: 0.15,
    [ID.SIDEWINDER]: 0.1, [ID.GOPHER_SNAKE]: 0.1, [ID.QUAIL]: 0.05, // illustrative; a MINOR threat (small snakes as an aside)
  },
};

/**
 * Mirrors species.js R_OVERRIDES: eavesdropping reliability caller -> listener, [caller, listener, value, hypothesis]. Defaults are 1 same species, 0.3
 * same stratum, 0.1 otherwise. Nothing is measured here (RESEARCH §19 pending, and the lead sets drum reach through signal.js seismicReach, not R), so
 * every value is a hypothesis. Directions: a quail's loud alarm is heard by the diurnal and crepuscular community; squirrels' chatter likewise (they also
 * hear each other: rock squirrel <-> antelope squirrel); a kangaroo rat's drum is aimed at the snake and is not passed to other prey (C1, 1.19.1, below); the two rabbits answer each other.
 */
export const R_OVERRIDES = [
  [ID.QUAIL, ID.ROCK_SQUIRREL, 0.5, true], [ID.QUAIL, ID.ANTELOPE_SQUIRREL, 0.5, true], [ID.QUAIL, ID.JACKRABBIT, 0.5, true], [ID.QUAIL, ID.COTTONTAIL, 0.5, true],
  [ID.QUAIL, ID.ROADRUNNER, 0.3, true],
  [ID.ROCK_SQUIRREL, ID.ANTELOPE_SQUIRREL, 0.6, true], [ID.ANTELOPE_SQUIRREL, ID.ROCK_SQUIRREL, 0.6, true],
  [ID.ROCK_SQUIRREL, ID.QUAIL, 0.4, true], [ID.ANTELOPE_SQUIRREL, ID.QUAIL, 0.3, true], [ID.ROCK_SQUIRREL, ID.COTTONTAIL, 0.4, true], [ID.ROCK_SQUIRREL, ID.JACKRABBIT, 0.3, true],
  // C1 (1.19.1): a drum is not a warning to other prey. The one direct test, a neighbour playback, gave no measurable response, and the
  // authors read drumming as defence aimed at the snake (Randall & Matocq 1997 Behav Ecol 8:404, abstract level; cue-graph-summary.md C1).
  // So the drummers' edges to the other kangaroo rat, the pocket mice and the cactus mouse are 0 (were 0.3-0.6, uncited hypotheses).
  // 1.19.2 (C1 option 3): hooks.js mask also gives the seismic channel no listener at all, so same-species and default R no longer carry a drum.
  [ID.BANNER_KRAT, ID.MERRIAM_KRAT, 0, false], [ID.MERRIAM_KRAT, ID.BANNER_KRAT, 0, false],
  [ID.BANNER_KRAT, ID.DESERT_POCKET, 0, false], [ID.BANNER_KRAT, ID.BAILEY_POCKET, 0, false], [ID.BANNER_KRAT, ID.CACTUS_MOUSE, 0, false],
  [ID.MERRIAM_KRAT, ID.DESERT_POCKET, 0, false], [ID.MERRIAM_KRAT, ID.BAILEY_POCKET, 0, false], [ID.MERRIAM_KRAT, ID.CACTUS_MOUSE, 0, false],
  [ID.COTTONTAIL, ID.JACKRABBIT, 0.4, true], [ID.JACKRABBIT, ID.COTTONTAIL, 0.4, true],
  [ID.ROADRUNNER, ID.QUAIL, 0.2, true],
];

/** Mirrors species.js CLASS: taxonomic class for the DOM size shrink; every id is listed. */
export const CLASS = Object.fromEntries(SPECIES.map((s) => [s.id,
  [ID.DIAMONDBACK, ID.MOJAVE, ID.SIDEWINDER, ID.GOPHER_SNAKE].includes(s.id) ? 'Reptilia'
    : [ID.QUAIL, ID.ROADRUNNER, ID.GH_OWL, ID.BARN_OWL].includes(s.id) ? 'Aves'
      : 'Mammalia']));

/**
 * Mirrors species.js DOM_OVERRIDES: [a, b, P(a displaces b)] at a contested resource. The coyote displaces the kit fox (interference competition: the
 * plains coyote over swift fox, 0.92, illustrative) and the bobcat; the great horned owl displaces the barn owl; illustrative.
 */
export const DOM_OVERRIDES = [
  [ID.COYOTE, ID.KIT_FOX, 0.92], [ID.COYOTE, ID.BOBCAT, 0.65], [ID.BOBCAT, ID.KIT_FOX, 0.8], [ID.GH_OWL, ID.BARN_OWL, 0.8],
];

const PRE = 'DESERT-PLAN §4; ids.js header (Randall, Rundus 2007, Freymiller 2024, Bleicher 2018, Kotler 1991: the plan\'s citations, not read here)';
/** Mirrors species.js CITATIONS entries for this roster. */
export const CITATIONS = {
  [ID.BANNER_KRAT]: `${PRE}; foot-drumming at snakes (Randall, ids.js); drum level, reach and mass [from memory, check] illustrative`,
  [ID.MERRIAM_KRAT]: `${PRE}; bipedal jump escape from strikes (Freymiller 2024, ids.js); drum level, reach and mass [from memory, check] illustrative`,
  [ID.DESERT_POCKET]: `${PRE}; quadrupedal escape (ids.js); mass [from memory, check] illustrative`,
  [ID.BAILEY_POCKET]: `${PRE}; mass [from memory, check] illustrative`,
  [ID.CACTUS_MOUSE]: `${PRE}; mass [from memory, check] illustrative`,
  [ID.ROCK_SQUIRREL]: `${PRE}; tail-flagging at snakes, infrared for pit vipers (a congener, Rundus 2007, ids.js); chirp level, flag reach and mass [from memory, check] illustrative`,
  [ID.ANTELOPE_SQUIRREL]: `${PRE}; flags its tail (ids.js); chirp level, flag reach and mass [from memory, check] illustrative`,
  [ID.JACKRABBIT]: `${PRE}; flees by speed (ids.js); mass [from memory, check] illustrative`,
  [ID.COTTONTAIL]: `${PRE}; flees to cover (ids.js); mass [from memory, check] illustrative`,
  [ID.QUAIL]: `${PRE}; covey alarm calls (ids.js); call levels, covey size and mass [from memory, check] illustrative`,
  [ID.ROADRUNNER]: `${PRE}; harasses snakes, takes lizards and small rodents (ids.js); mass [from memory, check] illustrative`,
  [ID.DIAMONDBACK]: `${PRE}; pit viper, sit-and-wait ambusher at rodent runways (ids.js); mass [from memory, check] illustrative`,
  [ID.MOJAVE]: `${PRE}; pit viper on open flats (ids.js); mass [from memory, check] illustrative`,
  [ID.SIDEWINDER]: `${PRE}; nocturnal ambusher (the dark-night claim was not in Bleicher 2018/2019 on reading the full texts, RESEARCH §19.4); mass [from memory, check] illustrative`,
  [ID.GOPHER_SNAKE]: `${PRE}; heat-blind, active burrow forager (Rundus 2007 gave the infrared sense to rattlesnakes only, ids.js); mass [from memory, check] illustrative`,
  [ID.GH_OWL]: `${PRE}; perch-and-pounce, helped by moonlight (Kotler 1991, a Negev analogue, ids.js); mass [from memory, check] illustrative`,
  [ID.BARN_OWL]: `${PRE}; quarters low over open ground, hunts by ear (ids.js); mass [from memory, check] illustrative`,
  [ID.COYOTE]: `${PRE}; the plains coyote figure reused (ids.js); mass [from memory, check] illustrative`,
  [ID.KIT_FOX]: `${PRE}; kangaroo rats a main prey (ids.js); mass [from memory, check] illustrative`,
  [ID.BOBCAT]: `${PRE}; stalks from cover, crepuscular (ids.js); mass [from memory, check] illustrative`,
  'D:desert': 'DESERT-PLAN §4 directions only (snakes threaten rodents, owls nocturnal rodents and cottontail, mammal hunters rodents, rabbits and quail; roadrunner minor); every magnitude illustrative',
  'R:desert': 'no eavesdropping data; every override is a hypothesis (quail and squirrel air alarms heard by the diurnal community); drums are aimed at the snake and change the fear or behaviour of no other animal (C1, 1.19.1-1.19.2: a neighbour playback gave no response, Randall & Matocq 1997, abstract)',
  DOM: 'coyote over kit fox mirrors the plains coyote over swift fox (illustrative); the rest illustrative',
  masses: 'typical adult masses, rounded, [from memory, check]; no source in RESEARCH (the desert evidence gate §19 is pending)',
};

// Sanity: every id is rostered exactly once and every period is set (checked again by the tests).
if (SPECIES.length !== IDS.length || SPECIES.some((s) => !Object.values(Period).includes(s.period))) throw new Error('desert species: roster does not match ids.js');
