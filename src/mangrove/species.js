// Mangrove delta biome: species roster and matrices (docs/MANGROVE-PLAN.md §4; evidence RESEARCH §20 pending). Mirrors src/desert/species.js and
// src/river/species.js (same helpers, same export names: SPECIES, D_SPARSE, R_OVERRIDES, CLASS, DOM_OVERRIDES, CITATIONS); src/species.js builds D, R and
// DOM from these inputs when the biome is the mangrove. Wildlife only. Ids come from ids.js (owned by the lead).
// NO CRAB, MUDSKIPPER OR FISH CALLS: the visual escapers (fiddler, sand fiddler, soldier crab, mudskipper) do not call; their 'alarm' is visual flight.
// So `calls` is [] for every non-bird (and the silent hunters). The fear engine still needs a way for one crab's flight to raise the next crab's response:
// that is R. R_OVERRIDES carries crab <-> crab entries read as the VISUAL COPYING GAIN (R[runner][watcher] = how strongly a watcher responds to a neighbour
// it SEES run), and contagion.js / the wiring hook multiply that by the range-in-body-lengths cue; the toggle `copying` zeroes it. Every bird's call is
// deaf to crabs (R bird -> crab = 0: crabs do not hear). CLASS gives the crabs 'Crustacea' (the DOM size shrink across classes) so mass logistics between a
// crab and a vertebrate are shrunk toward 0.5.
// Strata (existing Stratum values only): BURROW = burrow owners (fiddlers, mudskipper); GROUND = walkers and bottom animals; SHRUB_RIPARIAN = climbers,
// root ambushers and the perch-and-pounce kingfisher; AIR = fliers and the open-water shoal. Refuge kinds reuse the shared names: 'burrow' = the crab's
// burrow (mouth or descent is vision.js, not here); 'tree' = a trunk or branch; 'shrub' = a root tangle; 'flight' = a dash, a skip or a take-off; 'herd' =
// a herd or shoal. Masses are typical adult masses rounded, [from memory, check]; no source in RESEARCH §20 yet.
import { Stratum, CallType } from '../contracts.js';
import { ID, IDS } from './ids.js';

const { BURROW, GROUND, SHRUB_RIPARIAN, AIR } = Stratum;
const { ALARM, CONTACT } = CallType;

const call = (type, sl, freqKHz, channel = 'air') => ({ type, sl, freqKHz, channel }); // 'air' only in this biome

/** `role` is a descriptive tag for the side panel and tests; `groupSize` is the typical spawn group [min, max]. */
function sp(id, name, latin, massKg, stratum, calls, halfLifeS, refuge, role, groupSize = [1, 1]) {
  return {
    id, name, latin, massKg, stratum, calls, halfLifeS, refuge, role, groupSize,
    illustrative: { massKg: true, stratum: true, calls: true, halfLifeS: true, refuge: true, groupSize: true },
  };
}

export const SPECIES = [
  // Prey of the open flat: distance-blind visual escapers (no calls)
  sp(ID.FIDDLER, 'Orange fiddler crab', 'Gelasimus vomeris', 0.01, BURROW, [], 20, 'burrow', 'visual-prey', [1, 1]), // ~10 g [from memory, check]; the Hemmi/Zeil/Smolka study animal [RESEARCH §20 pending]
  sp(ID.SAND_FIDDLER, 'Sand fiddler crab', 'Austruca sp.', 0.004, BURROW, [], 20, 'burrow', 'visual-prey', [1, 1]), // ~4 g [from memory, check]; species to confirm in §20
  sp(ID.SOLDIER_CRAB, 'Soldier crab', 'Mictyris longicarpus', 0.005, GROUND, [], 20, 'herd', 'visual-prey', [8, 14]), // ~5 g [from memory, check]; herds, no fixed burrow, corkscrews into the sand
  sp(ID.MUDSKIPPER, 'Mudskipper', 'Periophthalmus sp.', 0.02, BURROW, [], 25, 'flight', 'visual-prey', [1, 1]), // ~20 g [from memory, check]; skips to a burrow or pool
  // Prey of the forest and the water
  sp(ID.TREE_CRAB, 'Mangrove tree crab', 'Parasesarma / Episesarma sp.', 0.03, SHRUB_RIPARIAN, [], 25, 'tree', 'climber-prey', [1, 1]), // ~30 g [from memory, check]
  sp(ID.MULLET, 'Juvenile mullet', 'Mugilidae', 0.01, AIR, [], 20, 'herd', 'shoal-prey', [10, 16]), // ~10 g juveniles [from memory, check]
  // Harmless to crabs, large and overhead: the false alarms
  sp(ID.PELICAN, 'Australian pelican', 'Pelecanus conspicillatus', 6, AIR, [], 60, 'flight', 'false-alarm-flier', [1, 1]), // ~6 kg [from memory, check]; eats fish, not crabs
  // Low-tide hunters
  sp(ID.TERN, 'Gull-billed tern', 'Gelochelidon nilotica', 0.3, AIR, [call(CONTACT, 82, 2.5)], 30, 'flight', 'low-fast-hawker', [1, 1]), // ~300 g [from memory, check]; low fast hawker: the hardest stimulus (Smolka 2011, direction [RESEARCH §20 pending])
  sp(ID.WHIMBREL, 'Whimbrel', 'Numenius phaeopus', 0.4, GROUND, [call(ALARM, 85, 2.5), call(CONTACT, 78, 2.5)], 30, 'flight', 'burrow-mouth-prober', [1, 1]), // ~400 g [from memory, check]; the rippling alarm call is a field-guide fact [from memory, check]; levels illustrative
  sp(ID.EGRET, 'Eastern great egret', 'Ardea alba modesta', 0.9, GROUND, [call(ALARM, 88, 0.8), call(CONTACT, 78, 0.8)], 40, 'flight', 'edge-stalker', [1, 1]), // ~900 g [from memory, check]
  sp(ID.HERON, 'Striated heron', 'Butorides striata', 0.2, GROUND, [call(ALARM, 92, 1.5)], 30, 'tree', 'edge-ambusher', [1, 1]), // ~200 g [from memory, check]; the sharp alarm call on flushing [from memory, check]
  sp(ID.KINGFISHER, 'Collared kingfisher', 'Todiramphus chloris', 0.06, SHRUB_RIPARIAN, [call(ALARM, 90, 4.0), call(CONTACT, 85, 3.5)], 25, 'tree', 'perch-and-pounce', [1, 1]), // ~60 g [from memory, check]; loud 'ek-ek' calls
  sp(ID.KITE, 'Brahminy kite', 'Haliastur indus', 0.5, AIR, [call(CONTACT, 85, 2.0)], 45, 'tree', 'high-soarer', [1, 1]), // ~500 g [from memory, check]
  sp(ID.SEA_EAGLE, 'White-bellied sea eagle', 'Haliaeetus leucogaster', 2.8, AIR, [call(CONTACT, 95, 1.2)], 90, 'tree', 'fish-eagle', [1, 1]), // ~2.8 kg [from memory, check]; ignores crabs
  sp(ID.WATER_RAT, 'Rakali', 'Hydromys chrysogaster', 0.8, GROUND, [], 45, 'burrow', 'edge-rodent', [1, 1]), // ~800 g [from memory, check]
  // High-tide hunters (in the water)
  sp(ID.MUD_CRAB, 'Giant mud crab', 'Scylla serrata', 1.0, GROUND, [], 40, 'burrow', 'digger-crab', [1, 1]), // ~1 kg [from memory, check]; digs out burrowed crabs
  sp(ID.TOADFISH, 'Toadfish', 'Tetraodontidae', 0.15, GROUND, [], 30, 'burrow', 'flood-first', [1, 1]), // ~150 g [from memory, check]; arrive within minutes of the flood (Warren 1990 analogue [RESEARCH §20 pending])
  sp(ID.JACK, 'Mangrove jack', 'Lutjanus argentimaculatus', 1.5, SHRUB_RIPARIAN, [], 60, 'shrub', 'root-ambusher', [1, 1]), // ~1.5 kg [from memory, check]
  sp(ID.BARRAMUNDI, 'Barramundi', 'Lates calcarifer', 3, SHRUB_RIPARIAN, [], 60, 'shrub', 'creek-predator', [1, 1]), // ~3 kg [from memory, check]
  // Edge apex
  sp(ID.CROCODILE, 'Saltwater crocodile', 'Crocodylus porosus', 300, GROUND, [], 120, 'flight', 'ambush-apex', [1, 1]), // ~300 kg [from memory, check]
];

/**
 * Mirrors species.js D_SPARSE: danger of threat to listener (also the fear input). Magnitudes illustrative ordinals; DIRECTIONS from the plan (§4):
 *  - low-tide hunters (tern, whimbrel, egret, heron, kingfisher, kite, rakali) take crabs and mudskippers: the tern and whimbrel the crab colony first, the
 *    wading and ambush birds the mudskipper and the edge crabs;
 *  - high-tide hunters: mud crab and toadfish take crabs (toadfish the burrowless ones), jack and barramundi take mullet, mudskippers and crabs in water;
 *  - the pelican takes mullet only and the sea eagle mullet and surface fish only (D to crabs is 0: they are the harmless false alarms; the crab's reaction
 *    to them is vision.js and habituation, not D);
 *  - the crocodile takes egret, heron, whimbrel, rakali, barramundi and mullet.
 * Everything else is 0.
 */
export const D_SPARSE = {
  [ID.TERN]: { [ID.FIDDLER]: 0.8, [ID.SAND_FIDDLER]: 0.8, [ID.SOLDIER_CRAB]: 0.5, [ID.MUDSKIPPER]: 0.6, [ID.MULLET]: 0.3, [ID.TREE_CRAB]: 0.05 }, // illustrative
  [ID.WHIMBREL]: { [ID.FIDDLER]: 0.7, [ID.SAND_FIDDLER]: 0.7, [ID.SOLDIER_CRAB]: 0.4, [ID.MUDSKIPPER]: 0.3, [ID.TREE_CRAB]: 0.2 }, // illustrative
  [ID.EGRET]: { [ID.MUDSKIPPER]: 0.6, [ID.MULLET]: 0.6, [ID.FIDDLER]: 0.4, [ID.SAND_FIDDLER]: 0.4, [ID.TREE_CRAB]: 0.2, [ID.SOLDIER_CRAB]: 0.2 }, // illustrative
  [ID.HERON]: { [ID.MUDSKIPPER]: 0.7, [ID.FIDDLER]: 0.6, [ID.SAND_FIDDLER]: 0.6, [ID.MULLET]: 0.4, [ID.TREE_CRAB]: 0.3 }, // illustrative
  [ID.KINGFISHER]: { [ID.FIDDLER]: 0.6, [ID.SAND_FIDDLER]: 0.6, [ID.MUDSKIPPER]: 0.4, [ID.TREE_CRAB]: 0.4, [ID.SOLDIER_CRAB]: 0.3 }, // illustrative
  [ID.KITE]: { [ID.MULLET]: 0.5 }, // illustrative; surface fish; fiddler crabs are 'not part of their diet' (Smolka 2011, RESEARCH §20.1)
  [ID.SEA_EAGLE]: { [ID.MULLET]: 0.5, [ID.BARRAMUNDI]: 0.15, [ID.JACK]: 0.1 }, // illustrative; fish at the surface, never crabs
  [ID.PELICAN]: { [ID.MULLET]: 0.6 }, // illustrative; fish only, never crabs
  [ID.WATER_RAT]: { [ID.FIDDLER]: 0.5, [ID.SAND_FIDDLER]: 0.5, [ID.MUDSKIPPER]: 0.5, [ID.SOLDIER_CRAB]: 0.4, [ID.TREE_CRAB]: 0.4 }, // illustrative
  [ID.MUD_CRAB]: { [ID.FIDDLER]: 0.6, [ID.SAND_FIDDLER]: 0.6, [ID.SOLDIER_CRAB]: 0.4, [ID.TREE_CRAB]: 0.4, [ID.MUDSKIPPER]: 0.3 }, // illustrative; digs out burrowed crabs
  [ID.TOADFISH]: { [ID.FIDDLER]: 0.7, [ID.SAND_FIDDLER]: 0.7, [ID.SOLDIER_CRAB]: 0.6, [ID.TREE_CRAB]: 0.2, [ID.MUDSKIPPER]: 0.2, [ID.MULLET]: 0.1 }, // illustrative; burrowless crabs eaten within hours of the flood (Warren 1990 direction, RESEARCH §20 pending)
  [ID.JACK]: { [ID.MULLET]: 0.8, [ID.MUDSKIPPER]: 0.6, [ID.FIDDLER]: 0.4, [ID.SAND_FIDDLER]: 0.4, [ID.TREE_CRAB]: 0.4, [ID.SOLDIER_CRAB]: 0.4 }, // illustrative
  [ID.BARRAMUNDI]: { [ID.MULLET]: 0.8, [ID.MUDSKIPPER]: 0.5, [ID.FIDDLER]: 0.3, [ID.SAND_FIDDLER]: 0.3, [ID.TREE_CRAB]: 0.3, [ID.SOLDIER_CRAB]: 0.3, [ID.TOADFISH]: 0.2 }, // illustrative
  [ID.CROCODILE]: { [ID.EGRET]: 0.7, [ID.HERON]: 0.7, [ID.WHIMBREL]: 0.6, [ID.WATER_RAT]: 0.7, [ID.BARRAMUNDI]: 0.6, [ID.MULLET]: 0.3 }, // illustrative
};

/**
 * Mirrors species.js R_OVERRIDES: [caller, listener, value, hypothesis]. Defaults are 1 same species, 0.3 same stratum, 0.1 otherwise. Directions:
 *  - VISUAL COPYING among the crabs (R[runner][watcher], the gain on seeing a neighbour run; see the header): fiddler and sand fiddler answer each other 0.7
 *    (same flat, open sight lines), the soldier crab herd and the skipper somewhat less; same species keeps 1;
 *  - birds' alarm calls are not heard by crabs, skippers, mullet or fish: R = 0 from every calling bird to those listeners;
 *  - birds hear each other's alarms (whimbrel, egret, heron, kingfisher, tern): 0.4-0.5 within the waders and perchers; a crab's flight alerts no bird.
 * Nothing here is measured (RESEARCH §20 pending): every value is a hypothesis.
 */
const CRABBY = [ID.FIDDLER, ID.SAND_FIDDLER, ID.SOLDIER_CRAB, ID.MUDSKIPPER, ID.TREE_CRAB];
const DEAF = [...CRABBY, ID.MULLET, ID.MUD_CRAB, ID.TOADFISH, ID.JACK, ID.BARRAMUNDI];
const CALLERS = [ID.TERN, ID.WHIMBREL, ID.EGRET, ID.HERON, ID.KINGFISHER, ID.KITE, ID.SEA_EAGLE, ID.PELICAN];
export const R_OVERRIDES = [
  [ID.FIDDLER, ID.SAND_FIDDLER, 0.7, true], [ID.SAND_FIDDLER, ID.FIDDLER, 0.7, true],
  [ID.FIDDLER, ID.SOLDIER_CRAB, 0.4, true], [ID.SAND_FIDDLER, ID.SOLDIER_CRAB, 0.4, true],
  [ID.SOLDIER_CRAB, ID.FIDDLER, 0.4, true], [ID.SOLDIER_CRAB, ID.SAND_FIDDLER, 0.4, true],
  [ID.MUDSKIPPER, ID.FIDDLER, 0.4, true], [ID.MUDSKIPPER, ID.SAND_FIDDLER, 0.4, true], [ID.FIDDLER, ID.MUDSKIPPER, 0.4, true], [ID.SAND_FIDDLER, ID.MUDSKIPPER, 0.4, true],
  [ID.TREE_CRAB, ID.MUDSKIPPER, 0.3, true], [ID.MUDSKIPPER, ID.TREE_CRAB, 0.3, true],
  [ID.WHIMBREL, ID.EGRET, 0.5, true], [ID.EGRET, ID.WHIMBREL, 0.5, true], [ID.HERON, ID.EGRET, 0.5, true], [ID.EGRET, ID.HERON, 0.5, true],
  [ID.HERON, ID.WHIMBREL, 0.4, true], [ID.WHIMBREL, ID.HERON, 0.4, true], [ID.KINGFISHER, ID.HERON, 0.5, true], [ID.HERON, ID.KINGFISHER, 0.5, true],
  [ID.KINGFISHER, ID.WHIMBREL, 0.4, true], [ID.KINGFISHER, ID.EGRET, 0.4, true], [ID.TERN, ID.WHIMBREL, 0.4, true], [ID.WHIMBREL, ID.TERN, 0.4, true],
  [ID.KINGFISHER, ID.WATER_RAT, 0.2, true], [ID.HERON, ID.WATER_RAT, 0.2, true],
  ...CALLERS.flatMap((c) => DEAF.map((l) => [c, l, 0, true])), // crabs, skippers and fish do not hear bird calls
];

/** Mirrors species.js CLASS: taxonomic class for the DOM size shrink; every id is listed. */
export const CLASS = Object.fromEntries(SPECIES.map((s) => [s.id,
  [ID.FIDDLER, ID.SAND_FIDDLER, ID.SOLDIER_CRAB, ID.TREE_CRAB, ID.MUD_CRAB].includes(s.id) ? 'Crustacea'
    : [ID.MUDSKIPPER, ID.MULLET, ID.TOADFISH, ID.JACK, ID.BARRAMUNDI].includes(s.id) ? 'Actinopterygii'
      : s.id === ID.CROCODILE ? 'Reptilia'
        : s.id === ID.WATER_RAT ? 'Mammalia'
          : 'Aves']));

/** Mirrors species.js DOM_OVERRIDES: [a, b, P(a displaces b)] at a contested resource. The mud crab displaces the smaller crabs at a burrow; the egret the heron; illustrative. */
export const DOM_OVERRIDES = [
  [ID.MUD_CRAB, ID.FIDDLER, 0.95], [ID.MUD_CRAB, ID.SAND_FIDDLER, 0.95], [ID.MUD_CRAB, ID.TREE_CRAB, 0.85],
  [ID.EGRET, ID.HERON, 0.8], [ID.SEA_EAGLE, ID.KITE, 0.85], [ID.CROCODILE, ID.MUD_CRAB, 0.9], [ID.BARRAMUNDI, ID.JACK, 0.65],
];

const PRE = 'MANGROVE-PLAN §4 and ids.js header (Hemmi, Zeil, Smolka, Merkle, Warren: the plan\'s citations, not read here; [RESEARCH §20 pending])';
/** Mirrors species.js CITATIONS entries for this roster. */
export const CITATIONS = {
  [ID.FIDDLER]: `${PRE}; retinal-cue escape, flees to the burrow mouth (Smolka 2011 [agent-read]; Hemmi 2005 paywalled [RESEARCH §20 pending]); mass [from memory, check] illustrative`,
  [ID.SAND_FIDDLER]: `${PRE}; species and colony density illustrative; mass [from memory, check] illustrative`,
  [ID.SOLDIER_CRAB]: `${PRE}; wandering herds that dig in where they stand (ids.js); mass [from memory, check] illustrative`,
  [ID.MUDSKIPPER]: `${PRE}; amphibious goby, skips to a burrow or pool (ids.js); mass [from memory, check] illustrative`,
  [ID.TREE_CRAB]: `${PRE}; climbs roots and trunks (ids.js); mass [from memory, check] illustrative`,
  [ID.MULLET]: `${PRE}; juveniles use the flooded forest as a refuge (ids.js); mass [from memory, check] illustrative`,
  [ID.PELICAN]: `${PRE}; large harmless overhead stimulus: a false alarm the crabs habituate to (HARMLESS_TO_CRABS); mass [from memory, check] illustrative`,
  [ID.TERN]: `${PRE}; low fast aerial hawker, approach about 3 m/s (Smolka 2011 [agent-read]); call levels and mass [from memory, check] illustrative`,
  [ID.WHIMBREL]: `${PRE}; walks the flat and snatches at burrow mouths (ids.js); call levels and mass [from memory, check] illustrative`,
  [ID.EGRET]: `${PRE}; stalks the creek edge (ids.js); call levels and mass [from memory, check] illustrative`,
  [ID.HERON]: `${PRE}; crouches at the mangrove edge (ids.js); call levels and mass [from memory, check] illustrative`,
  [ID.KINGFISHER]: `${PRE}; perch-and-pounce from branches (ids.js); call levels and mass [from memory, check] illustrative`,
  [ID.KITE]: `${PRE}; high soarer taking surface fish, a harmless false alarm to fiddler crabs (Smolka 2011, RESEARCH §20.1); mass [from memory, check] illustrative`,
  [ID.SEA_EAGLE]: `${PRE}; ignores crabs, takes fish at the surface (ids.js); mass [from memory, check] illustrative`,
  [ID.WATER_RAT]: `${PRE}; amphibious, hunts crabs along creek banks (ids.js); mass [from memory, check] illustrative`,
  [ID.MUD_CRAB]: `${PRE}; digs out burrowed crabs on the flooded flat (ids.js); mass [from memory, check] illustrative`,
  [ID.TOADFISH]: `${PRE}; first in on the flood, eats burrowless crabs (Warren 1990 analogue [RESEARCH §20 pending]); mass [from memory, check] illustrative`,
  [ID.JACK]: `${PRE}; root ambusher at high tide (ids.js); mass [from memory, check] illustrative`,
  [ID.BARRAMUNDI]: `${PRE}; creek and flooded-edge predator of mullet and crabs (ids.js); mass [from memory, check] illustrative`,
  [ID.CROCODILE]: `${PRE}; ambush at the creek edge, takes wading birds, rakali and large fish (ids.js); mass [from memory, check] illustrative`,
  'D:mangrove': 'MANGROVE-PLAN §4 directions only (low-tide birds and rakali take crabs and mudskippers; mud crab and toadfish crabs; jack and barramundi mullet, skippers and crabs; pelican and sea eagle fish only; crocodile wading birds, rakali, barramundi, mullet); every magnitude illustrative',
  'R:mangrove': 'crabs do not call: R among crabs is the visual copying gain (hypothesis); birds\' calls are deaf to crabs and fish (R = 0); no eavesdropping data',
  DOM: 'illustrative: the mud crab over the smaller crabs; the egret over the heron; the sea eagle over the kite',
  masses: 'typical adult masses, rounded, [from memory, check]; no source in RESEARCH (the mangrove evidence gate §20 is pending)',
};

// Sanity: every id is rostered exactly once in ids.js order (checked again by the tests).
if (SPECIES.length !== IDS.length || SPECIES.some((s, i) => s.id !== IDS[i])) throw new Error('mangrove species: roster does not match ids.js');
