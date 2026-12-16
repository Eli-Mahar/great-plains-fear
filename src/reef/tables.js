// Caribbean reef biome: per-species tables merged into the plains tables (the ids never overlap), plus the reef-only tables the sim's reef
// hooks read (hearing, electric sense, cue families, swim heights). Pure data, no imports beyond contracts.js, so biome.js, sim.js, behave.js,
// ecology.js and look.js can all import it without a cycle. Every value is illustrative unless a RESEARCH.md section (§14) is cited.
//
// How the reef maps onto the model's machinery (REEF-PLAN §6):
//  - alt is height above the seabed; the water surface is the ceiling. Nothing is "airborne": every fish is in reach of a mid-water hunter.
//  - Refuges: 'burrow' = a crevice in a coral head or a jawfish burrow (Cover.MOUND features), 'shrub' = branching coral (Cover.SHRUB),
//    'tree' = sea fans and gorgonians (Cover.RIPARIAN_TREE), 'herd' = a school, 'flight' = a dash for the reef.
//  - Cover.WATER marks the emergent reef crest, too shallow to swim: it stays a wall, as the creek is on the plains.
//  - The plains "pools" are cleaning stations: clients visit them periodically (THIRSTY) and contest the spot by DOM, as at a waterhole.

import { Cover } from '../contracts.js';

/** Mirrors sim.js SPEEDS: id -> [forage, travel, flee] m/s. Illustrative unless cited (RESEARCH §14: reef fish swim >0.5 m/s in the lab, Fulton 2007). */
export const SPEEDS = Object.freeze({
  'bicolor-damselfish': [0.08, 0.3, 1.0], // illustrative
  'blue-chromis': [0.15, 0.4, 1.2], // illustrative
  'bluehead-wrasse': [0.2, 0.4, 1.2], // illustrative
  'french-grunt': [0.1, 0.4, 1.4], // illustrative
  'stoplight-parrotfish': [0.15, 0.5, 2.2], // illustrative
  'blue-tang': [0.15, 0.5, 2.0], // illustrative
  'longspine-squirrelfish': [0.05, 0.3, 1.4], // illustrative
  'yellowhead-jawfish': [0.02, 0.1, 0.8], // illustrative: hovers over its burrow
  'caribbean-spiny-lobster': [0.05, 0.15, 1.0], // illustrative: walks; tail-flips back into its den
  'sharknose-goby': [0, 0, 0.5], // illustrative: stays on its cleaning station
  'yellowtail-snapper': [0.3, 0.8, 3.0], // illustrative
  'bar-jack': [0.5, 1.0, 4.0], // illustrative
  graysby: [0.05, 0.3, 2.0], // illustrative: lie-in-wait
  'nassau-grouper': [0.1, 0.5, 2.5], // illustrative
  'great-barracuda': [0.3, 1.0, 6.2], // flee/strike 6.2 m/s: RESEARCH §14 (Svendsen et al. 2016, barracuda maximum from muscle contraction time); others illustrative
  trumpetfish: [0.1, 0.3, 1.5], // illustrative
  'green-moray': [0.05, 0.2, 1.0], // illustrative
  'caribbean-reef-shark': [0.8, 1.2, 4.0], // illustrative
  'nurse-shark': [0.3, 0.6, 2.0], // illustrative
  'southern-stingray': [0.2, 0.5, 2.0], // illustrative
  'bottlenose-dolphin': [1.5, 3.0, 6.0], // illustrative
  'red-lionfish': [0.05, 0.25, 1.2], // illustrative (REEF-1, toggle only; src/reef/lionfish.js): a slow, hovering ambusher with a short rush
});

/** Mirrors sim.js THIRSTY: id -> seconds between visits to a cleaning station (the plains' walk to water). All illustrative (time-compressed). */
export const THIRSTY = Object.freeze({
  'nassau-grouper': 420,
  'stoplight-parrotfish': 300,
  'french-grunt': 360,
  'great-barracuda': 600,
  'blue-tang': 400,
});

/** Seconds per clean by client species (1.21.0). Measured: Tobago sharknose gobies, 8 years, 3154 cleans (Dunkley et al. 2019, Table 1, full
 *  text): blue tang 22.3, French grunt 23.1, stoplight parrotfish 18.6; Nassau grouper from its congener the rock hind (Epinephelus
 *  adscensionis) 31.4 (the Nassau grouper is not in the table). Predators get longer cleans (graysby 35.7 s, mutton snapper 28.6 s). The
 *  barracuda is not in the table: it keeps the plains default (SIM.DRINK_S, illustrative). RESEARCH §14.4. */
export const CLEAN_S = Object.freeze({ 'blue-tang': 22.3, 'french-grunt': 23.1, 'stoplight-parrotfish': 18.6, 'nassau-grouper': 31.4 });

/** Only clients living within this distance of a cleaning station visit it (illustrative: a station serves its own reef and its neighbours). */
export const CLEAN_RANGE_M = 120;

/** Movement classes added to behave.js MOVE (turn: [cruising, sprinting] rad/s; acc, dec m/s^2). All illustrative. */
export const MOVE = Object.freeze({
  fish: { turn: [4, 10], acc: 4, dec: 6 }, // small reef fish turn on the spot
  bigfish: { turn: [1.8, 3.5], acc: 3, dec: 3.5 }, // groupers, snappers, jacks, barracuda
  shark: { turn: [1.0, 2.0], acc: 1.5, dec: 1.5 }, // sharks glide and cannot brake hard
  ray: { turn: [1.5, 3.0], acc: 1.5, dec: 2.5 },
  eel: { turn: [2.5, 4.0], acc: 1.5, dec: 3 },
  crawler: { turn: [2.0, 4.0], acc: 1.5, dec: 4 }, // a lobster walks; its escape is a tail flip
  cetacean: { turn: [0.8, 1.6], acc: 2, dec: 2 },
});

/** Mirrors behave.js CLASS_OF. */
export const MOVE_CLASS = Object.freeze({
  'bicolor-damselfish': 'fish', 'blue-chromis': 'fish', 'bluehead-wrasse': 'fish', 'french-grunt': 'fish', 'blue-tang': 'fish',
  'stoplight-parrotfish': 'fish', 'longspine-squirrelfish': 'fish', 'yellowhead-jawfish': 'fish', 'sharknose-goby': 'fish', trumpetfish: 'fish',
  'caribbean-spiny-lobster': 'crawler',
  'yellowtail-snapper': 'bigfish', 'bar-jack': 'bigfish', graysby: 'bigfish', 'nassau-grouper': 'bigfish', 'great-barracuda': 'bigfish',
  'green-moray': 'eel', 'caribbean-reef-shark': 'shark', 'nurse-shark': 'shark', 'southern-stingray': 'ray', 'bottlenose-dolphin': 'cetacean',
  'red-lionfish': 'fish', // REEF-1 (toggle only)
});

/** Mirrors behave.js HERD: schools (refuge 'herd'). French grunts rest in schools by day (RESEARCH §14, FishBase); all numbers illustrative. */
export const HERD = Object.freeze({
  'blue-tang': { comfort: 6, sep: 0.8, coh: 0.9, align: 0.6, sepW: 1.4, catchUp: 0.5 },
  'french-grunt': { comfort: 4, sep: 0.5, coh: 1.0, align: 0.7, sepW: 1.4, catchUp: 0.5 },
  'blue-chromis': { comfort: 4, sep: 0.4, coh: 0.8, align: 0.6, sepW: 1.2, catchUp: 0.5 },
  'yellowtail-snapper': { comfort: 8, sep: 1.0, coh: 0.8, align: 0.7, sepW: 1.3, catchUp: 0.5 },
  'bottlenose-dolphin': { comfort: 15, sep: 3, coh: 0.8, align: 0.7, sepW: 1.4, catchUp: 0.6 },
});

/** Mirrors behave.js JINKS: small prey that dart on the way to cover. */
export const JINKS = Object.freeze(['bicolor-damselfish', 'blue-chromis', 'bluehead-wrasse', 'longspine-squirrelfish', 'yellowhead-jawfish']);

/** Mirrors behave.js BOUT: [[stepping s], [feeding s]]: grazers and pickers alternate swimming and biting. All illustrative. */
export const BOUT = Object.freeze({
  'stoplight-parrotfish': [[2, 6], [3, 8]],
  'blue-tang': [[2, 5], [2, 6]],
  'bicolor-damselfish': [[1, 3], [1, 3]],
  'blue-chromis': [[1, 3], [1, 4]],
  'bluehead-wrasse': [[1, 3], [1, 3]],
});

/** Mirrors behave.js REST (wakeF must stay below sim.js SIM.ALERT_F 0.2). Day-resting grunt schools, a resting nurse shark, a buried ray. Illustrative. */
export const REST = Object.freeze({
  'french-grunt': { every: [150, 400], dur: [60, 160], rise: 0.5, wakeF: 0.12, kind: 'loaf' },
  // nurse shark: no rest bouts; it shelters by day and roams at night (diel.js ACTIVITY, 1.8.0)
  'southern-stingray': { every: [180, 450], dur: [60, 160], rise: 1.0, wakeF: 0.1, kind: 'bed' }, // buries in sand by day (RESEARCH §14, FishBase); times illustrative
});

/**
 * Mirrors ecology.js GUILD. Reef guilds: 'shark' (coursing reef shark), 'nurse' (crevice-probing suction feeder), 'ray' (digs prey from
 * sand), 'lurker' (groupers and graysby: lie-in-wait), 'pelagic' (jacks, snapper, barracuda: open-water strike), 'eel' (moray: enters
 * crevices), 'stalker' (trumpetfish), 'cetacean' (dolphin).
 */
export const GUILD = Object.freeze({
  'caribbean-reef-shark': 'shark', 'nurse-shark': 'nurse', 'southern-stingray': 'ray',
  graysby: 'lurker', 'nassau-grouper': 'lurker',
  'red-lionfish': 'lurker', // REEF-1 (toggle only): a lie-in-wait fish-eater like the grouper (illustrative grouping)
  'bar-jack': 'pelagic', 'yellowtail-snapper': 'pelagic', 'great-barracuda': 'pelagic',
  'green-moray': 'eel', trumpetfish: 'stalker', 'bottlenose-dolphin': 'cetacean',
});

/** Refuge safety for the reef guilds (merged into ecology.js REFUGE_SAFETY by refuge kind). All illustrative. */
export const REFUGE_SAFETY = Object.freeze({
  burrow: { shark: 1, nurse: 0.5, ray: 0.6, lurker: 0.95, pelagic: 1, eel: 0.3, stalker: 1, cetacean: 0.95 }, // a crevice stops open-water hunters; a moray goes in; a nurse shark sucks prey out
  shrub: { shark: 0.95, nurse: 0.8, ray: 0.9, lurker: 0.8, pelagic: 0.9, eel: 0.6, stalker: 0.6, cetacean: 0.95 }, // branching coral; a trumpetfish hunts head-down in it
  tree: { shark: 0.9, nurse: 0.9, ray: 0.9, lurker: 0.8, pelagic: 0.9, eel: 0.8, stalker: 0.6, cetacean: 0.9 }, // gorgonians: the trumpetfish's ambush cover (RESEARCH §14, FishBase)
  flight: { shark: 0.5, nurse: 0.9, ray: 0.95, lurker: 0.8, pelagic: 0.4, eel: 0.95, stalker: 0.8, cetacean: 0.5 }, // a dash beats slow hunters, not jacks or a barracuda
  herd: { shark: 0.7, nurse: 0.9, ray: 1, lurker: 0.8, pelagic: 0.6, eel: 0.9, stalker: 0.9, cetacean: 0.5 },
});

/** Electroreceptive guilds and the kind of electric reach they use (src/reef/cues.js electricRange, RESEARCH §14). */
export const ELECTRO = Object.freeze({ shark: 'shark', nurse: 'shark', ray: 'ray' });
/** Prey taxon for the electric field strength (RESEARCH §14, Bedore & Kajiura 2013). Unlisted ids are teleosts. */
export const TAXON = Object.freeze({ 'caribbean-spiny-lobster': 'invertebrate', 'southern-stingray': 'elasmobranch', 'nurse-shark': 'elasmobranch', 'caribbean-reef-shark': 'elasmobranch' });
/** An electroreceptive hunter may pick a hidden prey within this distance (it probes crevices and sand); it still has to come within electric reach to take it. */
export const PROBE_R_M = 6; // illustrative

/** Families for the smell channel: alarm cues are recognised within a family (direction: Mitchell et al. 2012, RESEARCH §14). */
export const FAMILY = Object.freeze({
  'bicolor-damselfish': 'Pomacentridae', 'blue-chromis': 'Pomacentridae', 'bluehead-wrasse': 'Labridae', 'stoplight-parrotfish': 'Labridae',
  'french-grunt': 'Haemulidae', 'blue-tang': 'Acanthuridae', 'longspine-squirrelfish': 'Holocentridae', 'yellowhead-jawfish': 'Opistognathidae',
  'caribbean-spiny-lobster': 'Palinuridae', 'sharknose-goby': 'Gobiidae', 'yellowtail-snapper': 'Lutjanidae', 'bar-jack': 'Carangidae',
  graysby: 'Serranidae', 'nassau-grouper': 'Serranidae', 'great-barracuda': 'Sphyraenidae', trumpetfish: 'Aulostomidae', 'green-moray': 'Muraenidae',
  'caribbean-reef-shark': 'Carcharhinidae', 'nurse-shark': 'Ginglymostomatidae', 'southern-stingray': 'Dasyatidae', 'bottlenose-dolphin': 'Delphinidae',
  'red-lionfish': 'Scorpaenidae', // REEF-1 (toggle only)
});
export const SMELL_R = Object.freeze({ same: 1, family: 0.8, other: 0.1 });
/** Families where a related species' alarm cue is recognised (the 'family' weight); elsewhere it counts as 'other'. Only Pomacentridae is
 * shown (Mitchell et al. 2012; RESEARCH §14); 1.9.0 stopped extending it to every family. */
export const SMELL_SHARED_FAMILIES = Object.freeze(['Pomacentridae']); // illustrative values; direction RESEARCH §14 (cues conserved within Pomacentridae, not across to gobies)
/** Smell-capable hunters drawn upstream to a kill's alarm cue (secondary predators, RESEARCH §14: Lonnstedt & McCormick 2015; sharks track odour first, Gardiner et al. 2014). */
export const SMELL_HUNTERS = Object.freeze(['caribbean-reef-shark', 'nurse-shark', 'nassau-grouper', 'graysby', 'green-moray']);
/** Prey escape chance x this when a second predator is at the kill: RESEARCH §14 (secondary predators raised escape chances 35-40%, Lonnstedt & McCormick 2015). */
export const SECOND_PREDATOR_ESCAPE_X = 1.375;
export const SECOND_PREDATOR_R_M = 3; // illustrative: how close the second predator must be

/**
 * Hearing by species (dB re 1 uPa): { best kHz, thr dB at best, lo, hi kHz }. Outside [lo, hi] the animal does not hear. Off the best
 * frequency the threshold rises by HEARING_SLOPE_DB_PER_OCT (illustrative). Most audiograms are AEP thresholds, above behavioural ones; the
 * squirrelfish and stingray values are behavioural (RESEARCH §14).
 */
export const HEARING = Object.freeze({
  'french-grunt': { best: 0.3, thr: 105, lo: 0.1, hi: 0.6 }, // RESEARCH §14: French grunt, best 300 Hz, 105.0 dB, range 100-600 Hz
  'bicolor-damselfish': { best: 0.125, thr: 125, lo: 0.095, hi: 1.2 }, // RESEARCH §14: sergeant damselfish (Abudefduf), best 125 Hz, 123-127 dB; hi illustrative
  'blue-chromis': { best: 0.125, thr: 125, lo: 0.095, hi: 1.2 }, // same family (Pomacentridae); illustrative transfer
  'nassau-grouper': { best: 0.2, thr: 90, lo: 0.1, hi: 0.3 }, // RESEARCH §14: yellow grouper (Epinephelus awoara) best 200 Hz, 90 dB, 100-300 Hz; congener transfer
  graysby: { best: 0.2, thr: 90, lo: 0.1, hi: 0.3 }, // same family (Serranidae); illustrative transfer
  'longspine-squirrelfish': { best: 0.5, thr: 72, lo: 0.1, hi: 0.8 }, // RESEARCH §14: Adioryx (same subfamily), best 0.5 kHz at -28 dB re 1 dyne/cm2 = 72 dB re 1 uPa, to 0.8 kHz (Coombs & Popper 1979; behavioural)
  'caribbean-reef-shark': { best: 0.15, thr: 125, lo: 0.04, hi: 0.8 }, // RESEARCH §14: sharks hear poorly, upper limit 0.3-0.8 kHz; level illustrative
  'nurse-shark': { best: 0.15, thr: 130, lo: 0.04, hi: 0.6 }, // RESEARCH §14: nurse shark "poor hearing"; level illustrative
  'southern-stingray': { best: 0.15, thr: 140, lo: 0.05, hi: 0.5 }, // RESEARCH §14: southern stingrays responded to 50-500 Hz tones at 140 dB (females; males 160), Mickle et al. 2020
  'bottlenose-dolphin': { best: 40, thr: 60, lo: 0.1, hi: 120 }, // best and level illustrative (Johnson 1967 not read); upper limit about 120 kHz (RESEARCH §14)
});
export const HEARING_DEFAULT = Object.freeze({ best: 0.3, thr: 110, lo: 0.08, hi: 1.5 }); // illustrative: a generic reef teleost (fish band 100-1000 Hz, RESEARCH §14)
export const HEARING_SLOPE_DB_PER_OCT = 10; // illustrative

/** Hearing threshold (dB re 1 uPa) of a species at freqKHz; Infinity outside its range. */
export function hearingThreshold(speciesId, freqKHz) {
  const H = HEARING[speciesId] || HEARING_DEFAULT;
  if (!(freqKHz >= H.lo && freqKHz <= H.hi)) return Infinity;
  return H.thr + HEARING_SLOPE_DB_PER_OCT * Math.abs(Math.log2(freqKHz / H.best));
}

/**
 * Interaction rules (same shape as src/savanna/tables.js TRAITS; sim.js reads them by id).
 *  - mobs: squirrelfish and damselfish gather round and harass a moray they find. Squirrelfish mob morays with calls (Banse et al.
 *    2024, Mar Biol); damselfish mob predators (Ishihara 1987, J Ethol). Wrasse removed in 1.9.0 (no source). Numbers illustrative
 *    (no mobbing distance found, RESEARCH §14 gap).
 */
export const TRAITS = Object.freeze({
  'longspine-squirrelfish': { mobs: ['green-moray'], mobMinGroup: 2, mobS: 8, mobKeepM: 1.2, mobFindM: 4, mobAgainS: 240 },
  'bicolor-damselfish': { mobs: ['green-moray'], mobMinGroup: 3, mobS: 8, mobKeepM: 1.2, mobFindM: 4, mobAgainS: 240 },
});

/** Mirrors ecology.js SCAVENGERS: hunters that come to a kill (and are drawn by its smell: secondary predators, RESEARCH §14). */
export const SCAVENGERS = Object.freeze(['caribbean-reef-shark', 'nassau-grouper', 'graysby', 'green-moray', 'bar-jack']);

/** Reef overrides of ecology.js ECO and fear.js FEAR_DEFAULTS. */
export const ECO = Object.freeze({
  DETECT_R_M: { ground: 12, air: 20 }, // illustrative: sight lines underwater are short; parrotfish flee at 2-10 body lengths (RESEARCH §14, Gotanda et al. 2009)
  SEARCH_R_M: { ground: 40, air: 80, perch: 20 }, // illustrative
  ATTACK_R_M: { ground: 4, air: 10, perch: 10 }, // illustrative
  ASSOC_JOIN_R_M: 15, // illustrative (1.9.0, was the plains 150 m): a bar jack joins a foraging ray it can see; sight lines are 12-20 m
  STOOP_MS: 3, // illustrative: a mid-water hunter dives on prey at this rate (the raptor stoop is 20 m/s)
});
export const MAX_FORAGE_REDUCTION = 0.46; // RESEARCH §14: a grouper decoy cut seagrass consumption by 46% (Catano et al. 2016)

/** Mirrors biome.js PLAINS_ROLES. */
export const ROLES = Object.freeze({
  raptor: 'bottlenose-dolphin', // the overflight scenario becomes a dolphin pod passing along the reef
  groundPredator: 'caribbean-reef-shark', // the dusk approach becomes a reef shark coming in to the patch reef
  digger: 'southern-stingray', // digs prey from the sand
  follower: 'bar-jack', // follows the ray and takes what it flushes
  sentinel: 'longspine-squirrelfish', // the alarm caller the scripted predator triggers
});

/** Mirrors biome.js PLAINS_LABELS. */
export const LABELS = Object.freeze({
  scenarios: {
    'eagle-overflight': 'Dolphin pod passes',
    'coyote-dusk': 'Reef shark comes in',
    waterhole: 'Cleaning station contest',
    'badger-coyote': 'Stingray and bar jack hunt together',
  },
  landmarks: { colony: 'Big patch reef', pool: 'Cleaning station', breaks: 'Spur-and-groove fore reef' },
});

/** Height above the seabed each species swims at (m). Illustrative; snapper "usually seen well above the bottom" (RESEARCH §14, FishBase). */
export const SWIM_ALT = Object.freeze({
  'blue-chromis': 1.5, 'bluehead-wrasse': 0.5, 'french-grunt': 0.8, 'blue-tang': 0.6, 'stoplight-parrotfish': 0.5, 'bicolor-damselfish': 0.3,
  'yellowtail-snapper': 3, 'bar-jack': 2.5, 'great-barracuda': 3, trumpetfish: 1.0, 'caribbean-reef-shark': 4, 'bottlenose-dolphin': 5,
  'nassau-grouper': 0.4, graysby: 0.3, 'longspine-squirrelfish': 0.2, 'nurse-shark': 0.2, 'southern-stingray': 0.05, 'green-moray': 0.05,
  'yellowhead-jawfish': 0.1, 'caribbean-spiny-lobster': 0.05, 'sharknose-goby': 0.1,
  'red-lionfish': 0.4, // illustrative (REEF-1): hovers over and among coral heads; no source for swim height
});
/** Home radius by species (m), overriding the stratum default. Jawfish range "seldom over 1 m" from the burrow (RESEARCH §14, Colin 1973); the rest illustrative. */
export const HOME_R = Object.freeze({
  'yellowhead-jawfish': 1, 'bicolor-damselfish': 3, 'sharknose-goby': 0.5, 'green-moray': 6, 'caribbean-spiny-lobster': 8, 'longspine-squirrelfish': 6,
  graysby: 8, 'blue-chromis': 6,
  'red-lionfish': 10, // illustrative (REEF-1)
  'caribbean-reef-shark': 300, // illustrative: a reef shark patrols the fore-reef edge and the apron below it, not one spur
  'nurse-shark': 250, // illustrative: a nurse shark roams patch reefs at night (it shelters by day, diel.js)
});

/** Ground colours by Cover for the reef reading (look.js COVER_COLOR; [r, g, b] 0-1). Overridden by src/reef/scene.js where it gives one. */
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
export const COVER_COLOR = Object.freeze({
  [Cover.SHORTGRASS]: hex(0xd8cfae), // carbonate sand, illustrative
  [Cover.MIXEDGRASS]: hex(0x6f8a52), // turtle-grass seagrass bed, illustrative
  [Cover.TALLGRASS_SWALE]: hex(0x55703e), // dense seagrass, illustrative
  [Cover.COLONY_CLIPPED]: hex(0xe6dec2), // grazing halo: bare pale sand round a patch reef, illustrative
  [Cover.MOUND]: hex(0x9a8a5c), // coral head with crevices, illustrative
  [Cover.WALLOW]: hex(0xbdb49a), // rubble, illustrative
  [Cover.SHRUB]: hex(0xa08454), // branching coral thicket, illustrative
  [Cover.RIPARIAN_TREE]: hex(0x7e5a6a), // sea fans and gorgonians, illustrative
  [Cover.WATER]: hex(0x8a8670), // emergent reef crest (too shallow to swim; a wall), illustrative
  [Cover.SNAG]: hex(0x8e8a80), // dead coral rubble, illustrative
  [Cover.ROCK]: hex(0x8c8460), // reef rock and spurs, illustrative
});
