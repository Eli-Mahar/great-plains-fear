// Top End savanna biome: species roster and matrices (docs/TOPEND-PLAN.md §4; evidence docs/research-drafts/topend-evidence.md, RESEARCH §22 pending).
// Mirrors src/mangrove/species.js (same export names: SPECIES, D_SPARSE, R_OVERRIDES, CLASS, DOM_OVERRIDES, CITATIONS); src/species.js builds D, R and DOM
// from these inputs when the biome is the Top End. Wildlife only. Ids come from ids.js (owned by the lead).
// What is sourced and what is not: the feral cat's mass range (3.2-5.1 kg adult males, McGregor 2016) and its prey direction (open-ground hunts succeed 70%,
// cover 17%, McGregor 2015) are read in full text. The raptors' fire attraction and strike rates are Jacobs 2026 (a preprint, not peer reviewed); stick carrying
// is Bonta 2017 (contested; the firehawk toggle is off by default); dingo-cat avoidance is McGregor 2014 and Kennedy 2012 (full text: a negative correlation, not shown to be reactive avoidance). Fire behaviour:
// Williams & Cook 2001. Every other mass is a typical adult value [from memory, check], and every call level, D value, R value and DOM override is a
// hypothesis (no Top End alarm numbers were found, TOPEND-PLAN §8). Magrath 2009 (heterospecific alarm eavesdropping, SE Australia) is a mechanism citation only.
// Strata (existing Stratum values only): BURROW = burrow-sheltering rodents; GRASS = ground birds and the grass climber that flush from the grass (sim.js
// flushes GRASS-stratum 'flight' species); GROUND = walkers; SHRUB_RIPARIAN = climbers and perchers; AIR = raptors.
// Refuge kinds reuse the shared names: 'burrow' (burrows and rock cracks), 'tree' (trunks, hollows, branches), 'shrub' (thicket), 'flight', 'herd'.
import { Stratum, CallType } from '../contracts.js';
import { ID, IDS } from './ids.js';

const { BURROW, GROUND, GRASS, SHRUB_RIPARIAN, AIR } = Stratum;
const { ALARM, CONTACT } = CallType;

const call = (type, sl, freqKHz) => ({ type, sl, freqKHz });

/** `role` is a descriptive tag for the side panel and tests; `groupSize` is the typical spawn group [min, max]. */
function sp(id, name, latin, massKg, stratum, calls, halfLifeS, refuge, role, groupSize = [1, 1]) {
  return {
    id, name, latin, massKg, stratum, calls, halfLifeS, refuge, role, groupSize,
    illustrative: { massKg: true, stratum: true, calls: true, halfLifeS: true, refuge: true, groupSize: true },
  };
}

export const SPECIES = [
  // Ground prey that live in the grass and lose it to fire
  sp(ID.PALE_RAT, 'Pale field rat', 'Rattus tunneyi', 0.1, BURROW, [], 20, 'burrow', 'cover-rodent'), // ~100 g [from memory, check]
  sp(ID.DELICATE_MOUSE, 'Delicate mouse', 'Pseudomys delicatulus', 0.012, BURROW, [], 20, 'burrow', 'open-tolerant-rodent'), // ~12 g [from memory, check]
  sp(ID.MELOMYS, 'Grassland melomys', 'Melomys burtoni', 0.06, GRASS, [], 20, 'burrow', 'grass-climber'), // ~60 g [from memory, check]; nests in the grass tussock
  sp(ID.BANDICOOT, 'Northern brown bandicoot', 'Isoodon macrourus', 1.0, GROUND, [], 30, 'burrow', 'digger-prey'), // ~1 kg [from memory, check]
  sp(ID.QUOLL, 'Northern quoll', 'Dasyurus hallucatus', 0.6, GROUND, [], 30, 'tree', 'mesopredator-prey'), // ~0.5-0.9 kg, males larger [from memory, check]; hollows and rock
  sp(ID.FRILLNECK, 'Frill-necked lizard', 'Chlamydosaurus kingii', 0.4, SHRUB_RIPARIAN, [], 30, 'tree', 'trunk-sitter'), // ~0.4 kg [from memory, check]
  // Grazers
  sp(ID.WALLABY, 'Agile wallaby', 'Notamacropus agilis', 16, GROUND, [call(ALARM, 70, 0.1)], 45, 'herd', 'thump-alarm-grazer', [2, 6]), // ~15-19 kg [from memory, check]; the foot-thump stands in as a short-range air ALARM (illustrative)
  sp(ID.WALLAROO, 'Antilopine wallaroo', 'Osphranter antilopinus', 25, GROUND, [call(ALARM, 68, 0.1)], 45, 'herd', 'woodland-grazer', [2, 5]), // ~20-30 kg [from memory, check]
  // Ground birds
  sp(ID.PIGEON, 'Partridge pigeon', 'Geophaps smithii', 0.25, GRASS, [call(CONTACT, 72, 0.6)], 30, 'flight', 'freeze-then-flush', [1, 4]), // ~0.2-0.3 kg [from memory, check]
  sp(ID.CURLEW, 'Bush stone-curlew', 'Burhinus grallarius', 0.6, GROUND, [call(ALARM, 95, 1.5), call(CONTACT, 90, 1.2)], 40, 'flight', 'freeze-crouch-sentinel'), // ~0.6 kg [from memory, check]; loud wailing call (role from memory)
  sp(ID.QUAIL, 'Brown quail', 'Synoicus ypsilophorus', 0.1, GRASS, [call(CONTACT, 70, 3.5)], 25, 'flight', 'covey-flusher', [3, 8]), // ~0.1 kg [from memory, check]; killed by cats (McGregor 2015 Table 2)
  // Sentinels and small hunters
  sp(ID.MAGPIE_LARK, 'Magpie-lark', 'Grallina cyanoleuca', 0.09, GROUND, [call(ALARM, 90, 3.0), call(CONTACT, 82, 3.0)], 30, 'flight', 'open-forager-mobber'), // ~90 g [from memory, check]; attracted to fire (Jacobs 2026)
  sp(ID.FRIARBIRD, 'Silver-crowned friarbird', 'Philemon argenticeps', 0.1, SHRUB_RIPARIAN, [call(ALARM, 92, 2.5), call(CONTACT, 85, 2.0)], 30, 'tree', 'loud-canopy-mobber'), // ~0.1 kg [from memory, check]; mobbing role from memory
  sp(ID.KOOKABURRA, 'Blue-winged kookaburra', 'Dacelo leachii', 0.3, SHRUB_RIPARIAN, [call(CONTACT, 95, 1.2)], 30, 'tree', 'perch-and-pounce'), // ~0.3 kg [from memory, check]
  // Fire-foraging raptors
  sp(ID.BLACK_KITE, 'Black kite', 'Milvus migrans', 0.7, AIR, [call(CONTACT, 85, 2.0)], 45, 'tree', 'front-hawker', [1, 3]), // ~0.6-0.9 kg [from memory, check]; 23.4 times more abundant at fire (Jacobs 2026 preprint)
  sp(ID.WHISTLING_KITE, 'Whistling kite', 'Haliastur sphenurus', 0.7, AIR, [call(CONTACT, 88, 2.2)], 45, 'tree', 'front-hawker'), // ~0.6-0.9 kg [from memory, check]
  sp(ID.BROWN_FALCON, 'Brown falcon', 'Falco berigora', 0.5, AIR, [call(CONTACT, 82, 2.8)], 45, 'tree', 'perch-and-drop'), // ~0.5 kg [from memory, check]
  sp(ID.WEDGE_TAIL, 'Wedge-tailed eagle', 'Aquila audax', 3.5, AIR, [call(CONTACT, 90, 1.0)], 90, 'tree', 'large-raptor'), // ~3-4 kg [from memory, check]
  // Ground predators
  sp(ID.DINGO, 'Dingo', 'Canis dingo', 15, GROUND, [], 60, 'burrow', 'apex-cursor'), // ~15 kg [from memory, check]; 0.2 per km2 in the cat study area (McGregor 2014)
  sp(ID.CAT, 'Feral cat', 'Felis catus', 4, GROUND, [], 45, 'tree', 'scar-hunter'), // 3.2-5.1 kg tracked adult males (McGregor 2016); 0.18 cats per km2
  sp(ID.KING_BROWN, 'Mulga snake', 'Pseudechis australis', 3, GROUND, [], 45, 'burrow', 'active-snake'), // ~2-3 kg [from memory, check]
  sp(ID.GOANNA, 'Yellow-spotted monitor', 'Varanus panoptes', 2.5, GROUND, [], 45, 'burrow', 'digging-forager'), // ~2-5 kg [from memory, check]
];

/**
 * Mirrors species.js D_SPARSE: danger of threat to listener (also the fear input). Magnitudes illustrative ordinals; DIRECTIONS from natural history and
 * TOPEND-PLAN §4-5:
 *  - the feral cat takes the small rodents, quail, pigeon and frillnecks (rodents and quail are recorded kills: McGregor 2015 Table 2) and is a danger to
 *    quolls; the dingo takes wallabies, wallaroos, bandicoots and quolls and is itself dangerous to the cat (intraguild, McGregor 2014, Kennedy 2012);
 *  - snakes, goannas and falcons take rodents, lizards and ground birds; the kites mostly insects and carrion, so low D; the wedge-tailed eagle the
 *    macropods (young), bandicoots and ground birds;
 *  - friarbirds, magpie-larks, curlews, quail, pigeons, frillnecks and the grazers are harmless to the roster (D = 0): their value is in the alarm.
 * Everything else is 0.
 */
export const D_SPARSE = {
  [ID.DINGO]: { [ID.WALLABY]: 0.6, [ID.WALLAROO]: 0.4, [ID.BANDICOOT]: 0.5, [ID.QUOLL]: 0.4, [ID.CAT]: 0.3, [ID.PALE_RAT]: 0.2, [ID.GOANNA]: 0.2, [ID.QUAIL]: 0.2, [ID.PIGEON]: 0.2, [ID.CURLEW]: 0.2, [ID.FRILLNECK]: 0.1, [ID.KING_BROWN]: 0.1 }, // illustrative
  [ID.CAT]: { [ID.PALE_RAT]: 0.8, [ID.DELICATE_MOUSE]: 0.8, [ID.MELOMYS]: 0.7, [ID.QUAIL]: 0.6, [ID.FRILLNECK]: 0.5, [ID.PIGEON]: 0.4, [ID.QUOLL]: 0.3, [ID.BANDICOOT]: 0.3, [ID.CURLEW]: 0.2, [ID.MAGPIE_LARK]: 0.15, [ID.KOOKABURRA]: 0.1, [ID.WALLABY]: 0.05 }, // illustrative; rodents, quail, small reptiles recorded (McGregor 2015)
  [ID.KING_BROWN]: { [ID.PALE_RAT]: 0.6, [ID.DELICATE_MOUSE]: 0.6, [ID.MELOMYS]: 0.5, [ID.FRILLNECK]: 0.4, [ID.QUOLL]: 0.2, [ID.QUAIL]: 0.2, [ID.PIGEON]: 0.1 }, // illustrative
  [ID.GOANNA]: { [ID.PALE_RAT]: 0.5, [ID.DELICATE_MOUSE]: 0.5, [ID.FRILLNECK]: 0.4, [ID.MELOMYS]: 0.3, [ID.QUAIL]: 0.3, [ID.PIGEON]: 0.2, [ID.QUOLL]: 0.1, [ID.CURLEW]: 0.1, [ID.KING_BROWN]: 0.05 }, // illustrative; digs out burrows, takes eggs
  [ID.QUOLL]: { [ID.DELICATE_MOUSE]: 0.4, [ID.MELOMYS]: 0.3, [ID.PALE_RAT]: 0.2, [ID.FRILLNECK]: 0.2 }, // illustrative; small carnivorous marsupial
  [ID.BLACK_KITE]: { [ID.DELICATE_MOUSE]: 0.3, [ID.PALE_RAT]: 0.3, [ID.FRILLNECK]: 0.3, [ID.MELOMYS]: 0.2, [ID.QUAIL]: 0.2, [ID.PIGEON]: 0.1 }, // illustrative; mostly insects at fires, a few vertebrates (Jacobs 2026)
  [ID.WHISTLING_KITE]: { [ID.DELICATE_MOUSE]: 0.2, [ID.PALE_RAT]: 0.2, [ID.FRILLNECK]: 0.2, [ID.QUAIL]: 0.2 }, // illustrative
  [ID.BROWN_FALCON]: { [ID.DELICATE_MOUSE]: 0.6, [ID.PALE_RAT]: 0.5, [ID.MELOMYS]: 0.4, [ID.FRILLNECK]: 0.4, [ID.QUAIL]: 0.3, [ID.MAGPIE_LARK]: 0.1, [ID.KING_BROWN]: 0.1 }, // illustrative; perch-and-drop on rodents and lizards
  [ID.WEDGE_TAIL]: { [ID.BANDICOOT]: 0.5, [ID.WALLABY]: 0.4, [ID.FRILLNECK]: 0.4, [ID.PIGEON]: 0.4, [ID.QUAIL]: 0.4, [ID.CURLEW]: 0.4, [ID.WALLAROO]: 0.3, [ID.PALE_RAT]: 0.3, [ID.QUOLL]: 0.3, [ID.CAT]: 0.2, [ID.GOANNA]: 0.2, [ID.KING_BROWN]: 0.2, [ID.KOOKABURRA]: 0.1, [ID.MAGPIE_LARK]: 0.1, [ID.BLACK_KITE]: 0.1, [ID.BROWN_FALCON]: 0.1 }, // illustrative
  [ID.KOOKABURRA]: { [ID.DELICATE_MOUSE]: 0.2, [ID.FRILLNECK]: 0.3, [ID.MELOMYS]: 0.1, [ID.KING_BROWN]: 0.1 }, // illustrative; small lizards, rodents, small snakes
};

/**
 * Mirrors species.js R_OVERRIDES: [caller, listener, value, hypothesis]. Defaults are 1 same species, 0.3 same stratum, 0.1 otherwise. Directions:
 *  - the loud mobbers (friarbird, magpie-lark) and the stone-curlew are heard by the other birds and the grazers (0.3-0.6); Magrath 2009 (heterospecific
 *    eavesdropping) is the mechanism citation, every pair value is a hypothesis; no Top End alarm numbers exist (TOPEND-PLAN §8);
 *  - the agile wallaby's foot-thump is heard by the wallaroo (0.6) and by the ground birds (0.3);
 *  - rodents, snakes, goannas, cats and dingoes do not eavesdrop the bird callers (R = 0), and the raptors' calls say little to the birds they hunt (0.05).
 */
const NON_LISTENERS = [ID.PALE_RAT, ID.DELICATE_MOUSE, ID.MELOMYS, ID.KING_BROWN, ID.GOANNA, ID.CAT, ID.DINGO];
const BIRD_LISTENERS = [ID.PIGEON, ID.CURLEW, ID.QUAIL, ID.MAGPIE_LARK, ID.FRIARBIRD, ID.KOOKABURRA];
export const R_OVERRIDES = [
  [ID.FRIARBIRD, ID.MAGPIE_LARK, 0.6, true], [ID.MAGPIE_LARK, ID.FRIARBIRD, 0.6, true],
  [ID.FRIARBIRD, ID.PIGEON, 0.5, true], [ID.FRIARBIRD, ID.QUAIL, 0.5, true], [ID.FRIARBIRD, ID.CURLEW, 0.5, true], [ID.FRIARBIRD, ID.KOOKABURRA, 0.3, true],
  [ID.MAGPIE_LARK, ID.PIGEON, 0.5, true], [ID.MAGPIE_LARK, ID.QUAIL, 0.5, true], [ID.MAGPIE_LARK, ID.CURLEW, 0.5, true], [ID.MAGPIE_LARK, ID.KOOKABURRA, 0.3, true],
  [ID.CURLEW, ID.PIGEON, 0.4, true], [ID.CURLEW, ID.QUAIL, 0.4, true], [ID.CURLEW, ID.MAGPIE_LARK, 0.4, true], [ID.CURLEW, ID.FRIARBIRD, 0.4, true],
  [ID.FRIARBIRD, ID.WALLABY, 0.4, true], [ID.MAGPIE_LARK, ID.WALLABY, 0.4, true], [ID.FRIARBIRD, ID.WALLAROO, 0.4, true], [ID.MAGPIE_LARK, ID.WALLAROO, 0.4, true],
  [ID.CURLEW, ID.WALLABY, 0.3, true], [ID.CURLEW, ID.WALLAROO, 0.3, true],
  [ID.WALLABY, ID.WALLAROO, 0.6, true], [ID.WALLAROO, ID.WALLABY, 0.6, true],
  [ID.WALLABY, ID.PIGEON, 0.3, true], [ID.WALLABY, ID.QUAIL, 0.3, true], [ID.WALLABY, ID.CURLEW, 0.3, true],
  [ID.KOOKABURRA, ID.FRIARBIRD, 0.3, true], [ID.KOOKABURRA, ID.MAGPIE_LARK, 0.3, true],
  [ID.BLACK_KITE, ID.WHISTLING_KITE, 0.4, true], [ID.WHISTLING_KITE, ID.BLACK_KITE, 0.4, true], [ID.BLACK_KITE, ID.BROWN_FALCON, 0.3, true], [ID.BROWN_FALCON, ID.BLACK_KITE, 0.3, true],
  [ID.WHISTLING_KITE, ID.BROWN_FALCON, 0.3, true], [ID.BROWN_FALCON, ID.WHISTLING_KITE, 0.3, true],
  ...[ID.FRIARBIRD, ID.MAGPIE_LARK, ID.CURLEW, ID.KOOKABURRA, ID.BLACK_KITE, ID.WHISTLING_KITE, ID.BROWN_FALCON, ID.WEDGE_TAIL, ID.PIGEON, ID.QUAIL]
    .flatMap((c) => NON_LISTENERS.map((l) => [c, l, 0, true])),
  ...[ID.BLACK_KITE, ID.WHISTLING_KITE, ID.BROWN_FALCON, ID.WEDGE_TAIL].flatMap((c) => BIRD_LISTENERS.map((l) => [c, l, 0.05, true])),
];

/** Mirrors species.js CLASS: taxonomic class for the DOM size shrink; every id is listed. */
export const CLASS = Object.fromEntries(SPECIES.map((s) => [s.id,
  [ID.PALE_RAT, ID.DELICATE_MOUSE, ID.MELOMYS, ID.BANDICOOT, ID.QUOLL, ID.WALLABY, ID.WALLAROO, ID.DINGO, ID.CAT].includes(s.id) ? 'Mammalia'
    : [ID.FRILLNECK, ID.KING_BROWN, ID.GOANNA].includes(s.id) ? 'Reptilia' : 'Aves']));

/** Mirrors species.js DOM_OVERRIDES: [a, b, P(a displaces b)] at a contested resource (carcass, water, perch). Illustrative. */
export const DOM_OVERRIDES = [
  [ID.DINGO, ID.CAT, 0.9], [ID.DINGO, ID.GOANNA, 0.85], [ID.DINGO, ID.QUOLL, 0.9],
  [ID.WEDGE_TAIL, ID.BLACK_KITE, 0.9], [ID.WEDGE_TAIL, ID.WHISTLING_KITE, 0.9], [ID.WEDGE_TAIL, ID.BROWN_FALCON, 0.85],
  [ID.BLACK_KITE, ID.WHISTLING_KITE, 0.55], [ID.GOANNA, ID.CAT, 0.45], [ID.KING_BROWN, ID.GOANNA, 0.4],
  [ID.FRIARBIRD, ID.MAGPIE_LARK, 0.6],
];

const PRE = 'TOPEND-PLAN §4 and docs/research-drafts/topend-evidence.md (McGregor 2014, 2015, 2016; Jacobs 2026 preprint, not peer reviewed; Bonta 2017; Williams & Cook 2001; Kennedy 2012; Leahy 2015; Griffiths & Christian 1996; Brook 2012 (full texts); [RESEARCH §22 pending])';
/** Mirrors species.js CITATIONS entries for this roster. */
export const CITATIONS = {
  [ID.PALE_RAT]: `${PRE}; grass-cover rodent, after a hot fire, radio-collared rats had a 20.8 times higher mortality risk than unburnt controls, every death a predation (none from the fire), survivors denned under unburnt cover (Leahy 2015, full text); mass [from memory, check] illustrative`,
  [ID.DELICATE_MOUSE]: `${PRE}; small rodent killed by cats on open ground (a relative, the western chestnut mouse, McGregor 2015 Table 2); mass [from memory, check] illustrative`,
  [ID.MELOMYS]: `${PRE}; climbs grass stems; cover-dependent (ids.js); mass [from memory, check] illustrative`,
  [ID.BANDICOOT]: `${PRE}; digger needing ground cover by day (ids.js); mass [from memory, check] illustrative`,
  [ID.QUOLL]: `${PRE}; fire-sensitive, predation the main mortality (Oakwood 2000, snippet only); mass [from memory, check] illustrative`,
  [ID.FRILLNECK]: `${PRE}; perches in trees: none of 17 tracked lizards died in early-dry fires; of 24 in late-dry fires 6 were killed directly (the paper reports 29%) and 1 died two weeks later; in late fires many moved to taller trees or hollow termite mounds, and all mound users lived (Griffiths & Christian 1996, full text); mass [from memory, check] illustrative`,
  [ID.WALLABY]: `${PRE}; grazer drawn to green pick on scars (snippets only); foot thump from memory; mass [from memory, check] illustrative`,
  [ID.WALLAROO]: `${PRE}; open-woodland grazer (snippets only); mass [from memory, check] illustrative`,
  [ID.PIGEON]: `${PRE}; ground granivore, fire-sensitive (role from memory); mass [from memory, check] illustrative`,
  [ID.CURLEW]: `${PRE}; cryptic freeze-crouch, loud call (role from memory); mass [from memory, check] illustrative`,
  [ID.QUAIL]: `${PRE}; cat prey (McGregor 2015 Table 2); mass [from memory, check] illustrative`,
  [ID.MAGPIE_LARK]: `${PRE}; attracted to fire (Jacobs 2026 preprint); alarm and mobbing role from memory; mass [from memory, check] illustrative`,
  [ID.FRIARBIRD]: `${PRE}; loud mobbing honeyeater (role from memory; heterospecific eavesdropping mechanism: Magrath 2009, SE Australia); mass [from memory, check] illustrative`,
  [ID.KOOKABURRA]: `${PRE}; perch-and-pounce, attends fire edges (role from memory); mass [from memory, check] illustrative`,
  [ID.BLACK_KITE]: `${PRE}; 23.4 times more abundant at fire, 91% of ground time on burnt terrain, raptor captures 19 vs 1.82 per hour (Jacobs 2026 preprint); stick carrying reported, contested (Bonta 2017); mass [from memory, check] illustrative`,
  [ID.WHISTLING_KITE]: `${PRE}; fire forager, reported stick carrier (Bonta 2017; Jacobs 2026); mass [from memory, check] illustrative`,
  [ID.BROWN_FALCON]: `${PRE}; fire forager, reported stick carrier (Bonta 2017; Jacobs 2026); mass [from memory, check] illustrative`,
  [ID.WEDGE_TAIL]: `${PRE}; large raptor, not a front specialist (ids.js); mass [from memory, check] illustrative`,
  [ID.DINGO]: `${PRE}; 0.2 per km2 in the cat study area, cats avoid dingo locations (McGregor 2014); cat-dingo activity negatively correlated across 10 transects (Kennedy 2012, full text: coefficient -0.076, 95% CI -0.16 to -0.001), but baiting that cut dingo activity 55% did not raise cats within 2-4 weeks; contested by Gentle 2019, snippet); mass [from memory, check] illustrative`,
  [ID.CAT]: `${PRE}; adult males 3.2-5.1 kg, 0.18 per km2, expeditions up to 12.5 km to intense fire scars (McGregor 2016); open-ground hunt success 70% vs 17% in cover (McGregor 2015)`,
  [ID.KING_BROWN]: `${PRE}; active forager in grass and burrows (ids.js); mass [from memory, check] illustrative`,
  [ID.GOANNA]: `${PRE}; digs out burrows, attends burnt ground (ids.js); mass [from memory, check] illustrative`,
  'D:topend': 'directions only (cat and snake take rodents and small reptiles; dingo wallabies and cats; raptors a few small vertebrates; eagle macropod young and ground birds); magnitudes illustrative ordinals',
  'R:topend': 'heterospecific alarm eavesdropping is a mechanism (Magrath 2009, SE Australia); every pair value is a hypothesis; no Top End alarm numbers found (TOPEND-PLAN §8)',
  DOM: 'illustrative: the dingo over cat, goanna and quoll; the eagle over kites and falcon',
  masses: 'typical adult masses, rounded, [from memory, check] except the feral cat (McGregor 2016); no source in RESEARCH (the Top End evidence gate §22 is pending)',
};

// Sanity: every id is rostered exactly once in ids.js order (checked again by the tests).
if (SPECIES.length !== IDS.length || SPECIES.some((s, i) => s.id !== IDS[i])) throw new Error('topend species: roster does not match ids.js');
