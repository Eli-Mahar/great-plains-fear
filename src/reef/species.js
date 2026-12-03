// Caribbean reef biome: species roster and matrices (P1-B equivalent). Mirrors src/species.js (same helpers, same formats); species.js
// builds D, R and DOM from these inputs when BIOME is 'reef'. Wildlife only: no divers, boats or boat noise as sources (the model's rule).
// Calls travel through the water channel (src/reef/cues.js): source levels are dB re 1 uPa at 1 m, not the air model's dB SPL re 20 uPa.
import { Stratum, CallType } from '../contracts.js';
import { Channel } from '../fear.js';

const { BURROW, GROUND, SHRUB_RIPARIAN, AIR } = Stratum;
const { PREDATOR_VOCAL, ALARM, CONTACT } = CallType;

const call = (type, sl, freqKHz) => ({ type, sl, freqKHz, channel: Channel.WATER });

function sp(id, name, massKg, stratum, calls, halfLifeS, refuge, sourced = {}) {
  return {
    id, name, massKg, stratum, calls, halfLifeS, refuge,
    illustrative: { massKg: !sourced.massKg, stratum: true, calls: !sourced.calls, halfLifeS: true, refuge: !sourced.refuge },
  };
}

// Masses: FishBase length-weight W = a L^b at the common (or max, marked) total length (RESEARCH §14 roster table), rounded. Sharks, ray and
// dolphin: a, b give impossible masses, so those are illustrative values below the published maxima.
// Strata: BURROW = crevice and burrow dwellers; GROUND = on or just over the bottom; SHRUB_RIPARIAN = hovering among coral and gorgonians;
// AIR = mid-water. Refuges: see src/reef/tables.js.
export const SPECIES = [
  // Small reef fish and crevice dwellers
  sp('bicolor-damselfish', 'Bicolor damselfish', 0.014, GROUND, [call(CONTACT, 115, 0.3)], 30, 'burrow', { massKg: true }), // 14 g at 10 cm max TL (a,b Bayes); chirps 90-380 Hz peak (RESEARCH §14), level illustrative
  sp('blue-chromis', 'Blue chromis', 0.045, SHRUB_RIPARIAN, [call(CONTACT, 110, 0.4)], 25, 'shrub', { massKg: true, refuge: true }), // 45 g at 15 cm max; retreats into coral crevices when frightened (RESEARCH §14)
  sp('bluehead-wrasse', 'Bluehead wrasse', 0.04, SHRUB_RIPARIAN, [], 25, 'shrub'), // mass illustrative (152 g is the 25 cm maximum; most are far smaller)
  sp('french-grunt', 'French grunt', 0.066, GROUND, [call(CONTACT, 115, 0.7)], 40, 'herd', { massKg: true, refuge: true }), // 66 g at 17 cm common; schools (RESEARCH §14); grunt calls ~700 Hz, level illustrative
  sp('stoplight-parrotfish', 'Stoplight parrotfish', 0.87, GROUND, [call(CONTACT, 120, 4)], 40, 'burrow', { massKg: true }), // 873 g at 38 cm common; bite sounds 2-6 kHz (RESEARCH §14), level illustrative
  sp('blue-tang', 'Blue tang', 0.35, GROUND, [], 40, 'herd', { massKg: true }), // 353 g at 25 cm common
  sp('longspine-squirrelfish', 'Longspine squirrelfish', 0.13, BURROW, [call(ALARM, 125, 0.4), call(CONTACT, 115, 0.4)], 40, 'burrow', { massKg: true, refuge: true }), // 128 g at 25 cm; near cave and hole mouths (RESEARCH §14); call levels illustrative
  sp('yellowhead-jawfish', 'Yellowhead jawfish', 0.005, BURROW, [], 30, 'burrow', { massKg: true, refuge: true }), // 5 g at 10 cm; lives in a burrow (RESEARCH §14, Colin 1973)
  sp('caribbean-spiny-lobster', 'Caribbean spiny lobster', 1.0, BURROW, [], 60, 'burrow', { refuge: true }), // mass illustrative; dens among rocks and reef (RESEARCH §14)
  sp('sharknose-goby', 'Sharknose cleaner goby', 0.001, GROUND, [], 20, 'burrow', { massKg: true }), // ~1 g at 4 cm; pairs near coral heads, cleans ectoparasites (RESEARCH §14)
  // Mid-sized predators
  sp('yellowtail-snapper', 'Yellowtail snapper', 0.81, AIR, [], 60, 'herd', { massKg: true }), // 806 g at 40 cm common; usually well above the bottom, in aggregations (RESEARCH §14)
  sp('bar-jack', 'Bar jack', 1.6, AIR, [], 60, 'flight', { massKg: true }), // 1618 g at 50 cm common
  sp('graysby', 'Graysby', 0.5, SHRUB_RIPARIAN, [], 60, 'burrow'), // illustrative mass (the coney surrogate is 1.16 kg at its 44 cm maximum; graysby is smaller); hides in caves and under ledges (RESEARCH §14, coney)
  sp('trumpetfish', 'Trumpetfish', 0.69, SHRUB_RIPARIAN, [], 60, 'tree', { massKg: true, refuge: true }), // 694 g at 60 cm common; swims snout-down among gorgonians (RESEARCH §14)
  sp('green-moray', 'Green moray', 8.1, BURROW, [], 90, 'burrow', { massKg: true }), // 8.1 kg at 150 cm common
  // Large predators
  sp('nassau-grouper', 'Nassau grouper', 10, GROUND, [], 90, 'burrow'), // mass illustrative (25 kg max); stays close to caves. No call (1.9.0): its 155 dB boom is a spawning-aggregation call, not a cue prey are known to fear (Schärer et al. 2012; RESEARCH §14)
  sp('great-barracuda', 'Great barracuda', 16.5, AIR, [], 90, 'flight', { massKg: true }), // 16.5 kg at 140 cm common
  sp('caribbean-reef-shark', 'Caribbean reef shark', 40, AIR, [], 120, 'flight'), // illustrative mass (69.9 kg published maximum)
  sp('nurse-shark', 'Nurse shark', 80, GROUND, [], 120, 'flight'), // illustrative mass (109.6 kg maximum)
  sp('southern-stingray', 'Southern stingray', 20, GROUND, [], 90, 'flight'), // illustrative mass (135.6 kg maximum)
  sp('bottlenose-dolphin', 'Bottlenose dolphin', 200, AIR, [{ ...call(PREDATOR_VOCAL, 137, 0.5), alertOnly: true }, call(PREDATOR_VOCAL, 146.7, 8)], 120, 'herd', { calls: true }),
  // ^ dolphin: first call = low-frequency feeding pops (fish cut their calling by half to them, RESEARCH §14 Remage-Healey et al. 2006; their
  //   Table 1: pops 137 dB peak at 900 Hz, band 410-4500 Hz; a call here has one frequency, so the pop sits at 0.5 kHz, the low end of
  //   its band where fish hear, and 137 dB is an upper bound there); second = whistle, 146.7 dB rms (RESEARCH §14), frequency from another population; whistles had no effect on toadfish.
];

/** Mirrors species.js D_SPARSE: danger of threat to listener. All illustrative ordinals, hand-set from the diets in RESEARCH §14. */
export const D_SPARSE = {
  'caribbean-reef-shark': { 'french-grunt': 0.4, 'yellowtail-snapper': 0.5, 'bar-jack': 0.4, 'stoplight-parrotfish': 0.4, 'blue-tang': 0.3, 'nassau-grouper': 0.1, 'great-barracuda': 0.05, 'southern-stingray': 0.25, 'longspine-squirrelfish': 0.3, 'green-moray': 0.1, graysby: 0.1 }, // groupers, barracuda, graysby cut (1.9.0): reef sharks share their guild more than they eat them (Bond et al. 2018; Frisch et al. 2016),
  'nurse-shark': { 'caribbean-spiny-lobster': 0.7, 'longspine-squirrelfish': 0.4, 'french-grunt': 0.3, 'stoplight-parrotfish': 0.4, 'yellowhead-jawfish': 0.2, 'bicolor-damselfish': 0.2, 'southern-stingray': 0.15 }, // spiny lobsters, crabs, small fish, stingrays (RESEARCH §14)
  'southern-stingray': { 'caribbean-spiny-lobster': 0.2 }, // crustaceans, worms and molluscs; diet studies find no fish (O'Shea et al. 2020; RESEARCH §14). The roster has only one crustacean (1.9.0: jawfish and damselfish removed)
  'bar-jack': { 'bluehead-wrasse': 0.5, 'blue-chromis': 0.5, 'bicolor-damselfish': 0.4, 'yellowhead-jawfish': 0.4, 'french-grunt': 0.2, 'sharknose-goby': 0.05 },
  graysby: { 'blue-chromis': 0.5, 'bluehead-wrasse': 0.5, 'bicolor-damselfish': 0.5, 'yellowhead-jawfish': 0.3, 'caribbean-spiny-lobster': 0.1, 'french-grunt': 0.2 },
  'nassau-grouper': { 'french-grunt': 0.5, 'bicolor-damselfish': 0.5, 'blue-chromis': 0.5, 'bluehead-wrasse': 0.5, 'longspine-squirrelfish': 0.4, 'stoplight-parrotfish': 0.3, 'caribbean-spiny-lobster': 0.5, 'yellowhead-jawfish': 0.3, 'blue-tang': 0.3, graysby: 0.15 }, // fishes 54%, crabs 23% (RESEARCH §14)
  'great-barracuda': { 'yellowtail-snapper': 0.5, 'french-grunt': 0.5, 'bar-jack': 0.4, 'blue-chromis': 0.3, 'blue-tang': 0.3, 'stoplight-parrotfish': 0.4, 'bluehead-wrasse': 0.2 },
  trumpetfish: { 'blue-chromis': 0.6, 'bluehead-wrasse': 0.5, 'bicolor-damselfish': 0.4, 'yellowhead-jawfish': 0.3, 'sharknose-goby': 0.05 },
  'green-moray': { 'longspine-squirrelfish': 0.5, 'caribbean-spiny-lobster': 0.5, 'french-grunt': 0.3, 'bicolor-damselfish': 0.4, 'bluehead-wrasse': 0.3, 'stoplight-parrotfish': 0.3, 'yellowhead-jawfish': 0.2 },
  'yellowtail-snapper': { 'blue-chromis': 0.4, 'bluehead-wrasse': 0.3, 'yellowhead-jawfish': 0.2, 'bicolor-damselfish': 0.2 },
  'bottlenose-dolphin': { 'french-grunt': 0.6, 'yellowtail-snapper': 0.5, 'bar-jack': 0.4, 'longspine-squirrelfish': 0.4, 'stoplight-parrotfish': 0.3, 'great-barracuda': 0.2, 'blue-tang': 0.2, 'nurse-shark': 0.05 },
  // sharknose goby: hardly any danger row points at it (cleaners are rarely eaten by their clients); it is still a listener.
};

/**
 * Mirrors species.js R_OVERRIDES: eavesdropping on squirrelfish alarm calls. A hypothesis: squirrelfish call at predators (Banse et al.
 * 2024), but no study has shown another species respond to the calls (Ladich 2021 review; RESEARCH §14). Values illustrative, cut in 1.9.0.
 */
export const R_OVERRIDES = [
  ['longspine-squirrelfish', 'french-grunt', 0.3, true],
  ['longspine-squirrelfish', 'bicolor-damselfish', 0.2, true],
  ['longspine-squirrelfish', 'bluehead-wrasse', 0.2, true],
  ['longspine-squirrelfish', 'blue-chromis', 0.2, true],
  ['longspine-squirrelfish', 'stoplight-parrotfish', 0.2, true],
];

/** Mirrors species.js CLASS (non-birds; every reef id is listed so none falls back to Aves). */
export const CLASS = Object.fromEntries(SPECIES.map((s) => [s.id,
  s.id === 'bottlenose-dolphin' ? 'Mammalia' : s.id === 'caribbean-spiny-lobster' ? 'Malacostraca'
    : ['caribbean-reef-shark', 'nurse-shark', 'southern-stingray'].includes(s.id) ? 'Chondrichthyes' : 'Actinopterygii']));

/** Mirrors species.js DOM_OVERRIDES. Illustrative. */
export const DOM_OVERRIDES = [
  ['caribbean-reef-shark', 'nassau-grouper', 0.85],
  ['nassau-grouper', 'graysby', 0.9],
  ['green-moray', 'caribbean-spiny-lobster', 0.8], // crevice contests
  ['bicolor-damselfish', 'stoplight-parrotfish', 0.6], // territorial damselfish chase larger herbivores off their algal patch
  ['bicolor-damselfish', 'blue-tang', 0.55],
];

/** Mirrors species.js CITATIONS entries for this roster. */
export const CITATIONS = {
  'nassau-grouper:boom': '§14 Nassau grouper boom 155.2 dB re 1 uPa at 1 m, 70-170 Hz',
  'bottlenose-dolphin:whistle': '§14 whistle 146.7 dB rms; fish responded to pops, not whistles (Remage-Healey et al. 2006)',
  'french-grunt:hearing': '§14 best 300 Hz, 105.0 dB re 1 uPa',
  masses: '§14 roster table: FishBase length-weight a, b at common length',
};
for (const s of SPECIES) if (!CITATIONS[s.id]) CITATIONS[s.id] = '§14 roster (FishBase / SeaLifeBase); D, R and DOM values illustrative';
