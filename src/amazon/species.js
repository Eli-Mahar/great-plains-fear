// Amazon biome: species roster and matrices (Manu-type lowland forest, RESEARCH §16, docs/AMAZON-PLAN.md §4). Mirrors src/reef/species.js
// (same helpers, same formats); species.js builds D, R and DOM from these inputs when BIOME is 'amazon'. Wildlife only. Calls are air sound
// (the default channel), so no channel field. Every magnitude is illustrative: the papers that would fix them are still unread (§16.6);
// the DIRECTIONS are cited. Ids come from ids.js (owned by the lead).
import { Stratum, CallType } from '../contracts.js';
import { ID } from './ids.js';

const { SHRUB_RIPARIAN, AIR, GROUND } = Stratum;
const { ALARM, CONTACT } = CallType;

const call = (type, sl, freqKHz) => ({ type, sl, freqKHz, channel: 'forest' }); // every Amazon call travels on the forest channel (src/amazon/cues.js: air sound plus foliage loss along the 3-D path)

function sp(id, name, massKg, stratum, calls, halfLifeS, refuge) {
  return {
    id, name, massKg, stratum, calls, halfLifeS, refuge,
    illustrative: { massKg: true, stratum: true, calls: true, halfLifeS: true, refuge: true },
  };
}

// Masses: typical published adult masses, rounded; no source in RESEARCH §16, so illustrative (as in src/species.js).
// Strata: the existing Stratum values (no new ones): understory birds, nunbird and tamarin are SHRUB_RIPARIAN, the hawk is AIR. Height above
// the ground comes from PERCH_ALT in ids.js, not from the stratum.
// Calls (sl dB SPL at 1 m, freqKHz): illustrative. Antshrike alarms are high (~5-7 kHz); the antwrens give contact calls only (they follow
// the sentinel rather than raise alarms, RESEARCH §16.2); nunbirds and tamarins give alarms (relay, RESEARCH §16.4; Martínez 2022, §16.3);
// the hawk is an ambush hunter and has no call.
// Refuges: 'shrub' = dense understory, 'tree' = the tamarin's tree crowns, 'flight' = the hawk's dash.
export const SPECIES = [
  // Sentinels: Thamnomanes antshrikes, alarm callers of the understory flock (RESEARCH §16.2)
  sp(ID.DUSKY, 'Dusky-throated antshrike', 0.02, SHRUB_RIPARIAN, [call(ALARM, 90, 6.0), call(CONTACT, 75, 5.0)], 25, 'shrub'), // ~20 g, illustrative
  sp(ID.SLATE, 'Bluish-slate antshrike', 0.02, SHRUB_RIPARIAN, [call(ALARM, 90, 6.5), call(CONTACT, 75, 5.0)], 25, 'shrub'), // ~20 g, illustrative
  // Followers: Myrmotherula antwrens, contact calls only
  sp(ID.LONGWING, 'Long-winged antwren', 0.009, SHRUB_RIPARIAN, [call(CONTACT, 70, 5.0)], 20, 'shrub'), // ~9 g, illustrative
  sp(ID.WHITEFLANK, 'White-flanked antwren', 0.009, SHRUB_RIPARIAN, [call(CONTACT, 70, 5.5)], 20, 'shrub'), // ~9 g, illustrative
  // Canopy relay: nunbirds (Monasa), 56% of propagation events (Camerlenghi et al. 2026, RESEARCH §16.4)
  sp(ID.NUNBIRD, 'Nunbird', 0.08, SHRUB_RIPARIAN, [call(ALARM, 92, 3.0), call(CONTACT, 85, 2.5)], 30, 'shrub'), // ~80 g, illustrative; high perches via PERCH_ALT
  // Primate: saddle-back tamarin (name to confirm, RESEARCH §16.3)
  sp(ID.TAMARIN, 'Saddle-back tamarin', 0.38, SHRUB_RIPARIAN, [call(ALARM, 85, 4.0), call(CONTACT, 78, 6.0)], 45, 'tree'), // ~380 g, illustrative
  // Scripted ambush raptor: bicolored hawk (RESEARCH §16.3, diet 95% birds)
  sp(ID.HAWK, 'Bicolored hawk', 0.3, AIR, [], 60, 'flight'), // ~300 g, illustrative

  // ---- Depth pass (AMAZON-PLAN §12; docs/research-drafts/amazon-depth.md, RESEARCH §16.8). Masses from memory (illustrative); call levels
  // illustrative, kHz cited only where noted. Strata: ground animals GROUND, raptors AIR, the rest SHRUB_RIPARIAN with heights from PERCH_ALT.
  sp(ID.EMPEROR, 'Emperor tamarin', 0.45, SHRUB_RIPARIAN, [call(ALARM, 85, 4.0), call(CONTACT, 78, 6.0)], 45, 'tree'), // ~450 g, illustrative; calls mirror the saddleback's (no emperor-specific data; S. mystax is the proxy, Peres 1993)
  sp(ID.TITI, 'Dusky titi', 1.0, SHRUB_RIPARIAN, [call(ALARM, 85, 5.4), call(CONTACT, 72, 2.5)], 45, 'tree'), // ~1 kg (Dolotovskaya 2019); alarm A at 5.4 kHz (Cäsar 2012, C. nigrifrons, another site); level and contact illustrative
  sp(ID.CAPUCHIN, 'Brown capuchin', 3.0, SHRUB_RIPARIAN, [call(ALARM, 88, 3.0), call(CONTACT, 75, 2.0)], 50, 'tree'), // ~3 kg (Wheeler 2010); the bark is the alarm (aerial threats); levels and kHz illustrative
  sp(ID.SHRIKE_TANAGER, 'White-winged shrike-tanager', 0.02, SHRUB_RIPARIAN, [call(ALARM, 92, 5.5)], 30, 'shrub'), // ~20 g, illustrative; loud canopy sentinel (Munn 1986), no contact call modelled
  sp(ID.GREY_ANTWREN, 'Grey antwren', 0.009, SHRUB_RIPARIAN, [call(ALARM, 80, 6.0), call(CONTACT, 68, 5.5)], 25, 'shrub'), // ~9 g, illustrative; its alarm is answered by antshrikes (Parra 2020)
  sp(ID.ANTBIRD, 'White-throated antbird', 0.03, SHRUB_RIPARIAN, [call(CONTACT, 72, 4.0)], 25, 'shrub'), // ~30 g, illustrative; antbird chatter at the swarm
  sp(ID.WOODCREEPER, 'White-chinned woodcreeper', 0.04, SHRUB_RIPARIAN, [call(CONTACT, 72, 3.5)], 25, 'shrub'), // ~40 g, illustrative
  sp(ID.TRUMPETER, 'Pale-winged trumpeter', 1.2, GROUND, [call(ALARM, 95, 1.5)], 40, 'shrub'), // ~1.2 kg, illustrative; aerial, terrestrial and snake calls (Seddon 2002, abstract); level and kHz illustrative
  sp(ID.PECCARY, 'White-lipped peccary', 30, GROUND, [call(ALARM, 85, 0.8), call(CONTACT, 80, 0.5)], 60, 'herd'), // ~30 kg, illustrative; teeth clack and bark, no measured level
  sp(ID.FOREST_FALCON, 'Collared forest-falcon', 0.7, AIR, [call(CONTACT, 90, 1.0)], 60, 'flight'), // ~700 g, illustrative; its far-carrying call (level and kHz illustrative)
  sp(ID.HARPY, 'Harpy eagle', 7, AIR, [], 60, 'flight'), // ~7 kg (female 6-9 kg), illustrative; silent hunter
  sp(ID.OCELOT, 'Ocelot', 10, GROUND, [], 60, 'flight'), // ~10 kg, illustrative; silent hunter
  sp(ID.BOA, 'Amazon tree boa', 1.0, SHRUB_RIPARIAN, [], 60, 'shrub'), // ~1 kg, illustrative; silent sit-and-wait snake
];

/**
 * Mirrors species.js D_SPARSE: danger of threat to listener. All magnitudes illustrative ordinals; directions from RESEARCH §16.
 *  - hawk -> each small bird high (~95% of its prey are birds, Thorstrom & Quixchan 2000, §16.3; flock alarms are about Accipiter and
 *    Micrastur ambush raptors, Martinez et al. 2018, §16.2);
 *  - hawk -> nunbird lower: a bird too, but ~80 g, larger than the flock birds the hawk takes (illustrative);
 *  - hawk -> tamarin 0.4 is PERCEIVED danger only. D is also the fear input, so the tamarin still fears the hawk and answers its alarms
 *    (Martinez et al. 2022, §16.3), but no record of the hawk taking tamarins was found: capture is disabled (tables.js NO_CAPTURE; the
 *    lead zeroes that capture in the sim). D's capture reading would otherwise make the tamarin prey.
 * Everything else is 0: no other threat exists in release one (the ocelot is dropped, AMAZON-PLAN §2).
 */
export const D_SPARSE = {
  [ID.HAWK]: {
    [ID.DUSKY]: 0.8, [ID.SLATE]: 0.8, [ID.LONGWING]: 0.75, [ID.WHITEFLANK]: 0.75, // illustrative ordinals; direction RESEARCH §16.3
    [ID.NUNBIRD]: 0.6, // illustrative (lead 2026-11-13, was 0.3): an ~80 g nunbird is within a bird-eating accipiter's prey size (95% birds, RESEARCH §16.3), and its fear must be able to reach the alarm threshold for it to relay as often as Camerlenghi et al. 2026 found
    [ID.TAMARIN]: 0.7, // illustrative (lead 2026-11-13, was 0.4: a close alarm must be able to make tamarins flee, as Martínez 2022 found); perceived danger only, capture disabled (tables.js NO_CAPTURE)
    // Depth pass: the new small birds are the same prey class (95% birds, RESEARCH §16.3); magnitudes illustrative
    [ID.GREY_ANTWREN]: 0.75, [ID.ANTBIRD]: 0.6, [ID.WOODCREEPER]: 0.5, [ID.SHRIKE_TANAGER]: 0.6,
  },
  // Collared forest-falcon: an ambush raptor that kills small birds, including ant-followers at the swarm front (Driver 2018, abstract) and
  // follows primate troops for flushed insects (Ubaid 2022, abstract) with NO record of taking tamarins (draft §3.2), so the primate pairs are
  // perceived danger only (tables.js NO_CAPTURE). Magnitudes illustrative.
  [ID.FOREST_FALCON]: {
    [ID.DUSKY]: 0.55, [ID.SLATE]: 0.55, [ID.LONGWING]: 0.5, [ID.WHITEFLANK]: 0.5, [ID.GREY_ANTWREN]: 0.5,
    [ID.ANTBIRD]: 0.6, [ID.WOODCREEPER]: 0.55, [ID.SHRIKE_TANAGER]: 0.45, [ID.NUNBIRD]: 0.4,
    [ID.TAMARIN]: 0.35, [ID.EMPEROR]: 0.35, [ID.TITI]: 0.3,
  },
  // Harpy eagle: primates ~20% of prey biomass, seldom animals above 5 kg (Miranda 2015, abstract). Danger is actual for capuchin and titi,
  // perceived for the tamarins (small; no record) and for small birds (tables.js NO_CAPTURE). Magnitudes illustrative.
  [ID.HARPY]: {
    [ID.CAPUCHIN]: 0.7, [ID.TITI]: 0.7,
    [ID.TAMARIN]: 0.65, [ID.EMPEROR]: 0.7,
    [ID.DUSKY]: 0.15, [ID.SLATE]: 0.15, [ID.LONGWING]: 0.1, [ID.WHITEFLANK]: 0.1, [ID.GREY_ANTWREN]: 0.1, [ID.NUNBIRD]: 0.2, [ID.SHRIKE_TANAGER]: 0.15,
  },
  // Ocelot: the terrestrial threat; the broadest prey spectrum at western Amazon mineral licks (Pottie 2025, abstract). Emmons 1987 diet shares
  // not read; magnitudes illustrative. Peccary low: adults are large and herd-defended (Rampim 2020, jaguar mobbing, Pantanal).
  [ID.OCELOT]: {
    [ID.TRUMPETER]: 0.65, [ID.PECCARY]: 0.15,
    [ID.TITI]: 0.3, [ID.TAMARIN]: 0.3, [ID.EMPEROR]: 0.3, [ID.CAPUCHIN]: 0.3, // moderate: a resting ocelot was mobbed by titis (Dolotovskaya 2019)
    [ID.ANTBIRD]: 0.15, [ID.WOODCREEPER]: 0.15, [ID.GREY_ANTWREN]: 0.1, // low: ground-feeding birds at the swarm
  },
  // Amazon tree boa: a sit-and-wait snake, a place-based hazard that is mobbed, not fled (Bartecki & Heymann 1987; Dolotovskaya 2019). Low D.
  [ID.BOA]: {
    [ID.TAMARIN]: 0.15, [ID.EMPEROR]: 0.15, [ID.TITI]: 0.15,
    [ID.DUSKY]: 0.1, [ID.SLATE]: 0.1, [ID.LONGWING]: 0.1, [ID.WHITEFLANK]: 0.1, [ID.GREY_ANTWREN]: 0.1, [ID.ANTBIRD]: 0.1,
    [ID.PECCARY]: 0.05, // perceived only (tables.js NO_CAPTURE)
  },
};

/**
 * Mirrors species.js R_OVERRIDES: eavesdropping reliability caller -> listener, [caller, listener, value, hypothesis]. Defaults are 1 same
 * species, 0.3 same stratum (nearly everyone here is SHRUB_RIPARIAN), 0.1 otherwise, so "above the default" means above 0.3. Magnitudes
 * illustrative. Sentinel -> antwren uses the OWN-habitat value (R_HABITAT.own); the other-habitat value R_HABITAT.other is applied by the
 * flock rules at run time, because each flock follows the sentinel of its own habitat (Camerlenghi et al. 2019, RESEARCH §16.2).
 * Same-species and mixed-species alarm pairs are equal (Camerlenghi et al. 2026: beta = 0.22, p = 0.699, §16.4), so there is no
 * conspecific bonus beyond the defaults.
 */
export const R_OVERRIDES = [
  // Sentinel -> followers, own habitat (§16.2: Camerlenghi 2019 direction; Williams & Lindell 2021 follow effect). Own value 0.8.
  [ID.DUSKY, ID.LONGWING, 0.8], [ID.DUSKY, ID.WHITEFLANK, 0.8],
  [ID.SLATE, ID.LONGWING, 0.8], [ID.SLATE, ID.WHITEFLANK, 0.8],
  // The two sentinels hear each other at the other-habitat level (illustrative; both give Thamnomanes alarms)
  [ID.DUSKY, ID.SLATE, 0.5], [ID.SLATE, ID.DUSKY, 0.5],
  // Sentinel <-> tamarin, both ways above the default (Martinez et al. 2022, §16.3: they flee to each other's alarms more than to the piha control)
  [ID.DUSKY, ID.TAMARIN, 0.9], [ID.SLATE, ID.TAMARIN, 0.9], // illustrative (lead 2026-11-13, was 0.6): both taxa fled to either taxon's alarms (Martínez 2022)
  [ID.TAMARIN, ID.DUSKY, 0.9], [ID.TAMARIN, ID.SLATE, 0.9],
  // Nunbird -> small birds and tamarin: the relay (Camerlenghi et al. 2026, §16.4: relayed alarms from birds and primates)
  [ID.NUNBIRD, ID.DUSKY, 0.6, true], [ID.NUNBIRD, ID.SLATE, 0.6, true], [ID.NUNBIRD, ID.LONGWING, 0.6, true], [ID.NUNBIRD, ID.WHITEFLANK, 0.6, true],
  [ID.NUNBIRD, ID.TAMARIN, 0.6, true],
  // Any alarm -> nunbird: it picks up alarms from birds and primates and passes them on (§16.4)
  [ID.DUSKY, ID.NUNBIRD, 0.9, true], [ID.SLATE, ID.NUNBIRD, 0.9, true], [ID.TAMARIN, ID.NUNBIRD, 0.9, true], // lead 2026-11-13 (was 0.6): nunbirds relay bird and primate alarms (Camerlenghi et al. 2026); value hypothesis
  // Antwrens give contact calls only, but if one carried a flock alarm the nunbird would hear it like any small canopy neighbour (hypothesis)
  [ID.LONGWING, ID.NUNBIRD, 0.5, true], [ID.WHITEFLANK, ID.NUNBIRD, 0.5, true],
  // ---- Depth pass (AMAZON-PLAN §12). All magnitudes illustrative; directions as noted.
  // Mixed troop: each partner trusts the other's alarm, high both ways (Heymann 1990: 72-82% of sightings mixed; Peres 1993 split watch; abstracts)
  [ID.TAMARIN, ID.EMPEROR, 0.9], [ID.EMPEROR, ID.TAMARIN, 0.9],
  // Antwren alarms heard by antshrikes as strongly as their own (Parra 2020, abstract: indistinguishable from conspecific alarms)
  [ID.GREY_ANTWREN, ID.DUSKY, 1.0], [ID.GREY_ANTWREN, ID.SLATE, 1.0],
  // Sentinels -> the grey antwren, a flock follower like the others (own-habitat value, Camerlenghi 2019)
  [ID.DUSKY, ID.GREY_ANTWREN, 0.8], [ID.SLATE, ID.GREY_ANTWREN, 0.8],
  // Sentinels <-> emperor as for the saddleback (Martínez 2022 tested the saddleback; emperor is a proxy)
  [ID.DUSKY, ID.EMPEROR, 0.9, true], [ID.SLATE, ID.EMPEROR, 0.9, true], [ID.EMPEROR, ID.DUSKY, 0.9, true], [ID.EMPEROR, ID.SLATE, 0.9, true],
  // The nunbird relay reaches and hears the new birds and the emperor (same relay as the existing roster, Camerlenghi 2026; hypothesis)
  [ID.NUNBIRD, ID.GREY_ANTWREN, 0.6, true], [ID.GREY_ANTWREN, ID.NUNBIRD, 0.5, true], [ID.NUNBIRD, ID.EMPEROR, 0.6, true], [ID.EMPEROR, ID.NUNBIRD, 0.9, true],
  // Capuchin and titi alarms -> tamarins, moderate (no playback tested it, draft §3.6; hypothesis)
  [ID.CAPUCHIN, ID.TAMARIN, 0.5, true], [ID.CAPUCHIN, ID.EMPEROR, 0.5, true], [ID.TITI, ID.TAMARIN, 0.5, true], [ID.TITI, ID.EMPEROR, 0.5, true],
  // Trumpeter alarm -> peccary, moderate (no ground-mammal eavesdropping was found, draft §4: illustrative, hypothesis)
  [ID.TRUMPETER, ID.PECCARY, 0.5, true],
  // The shrike-tanager's alarm -> flock members, moderate; trust is modulated at run time by its false-alarm history (Munn 1986, abstract)
  [ID.SHRIKE_TANAGER, ID.DUSKY, 0.5], [ID.SHRIKE_TANAGER, ID.SLATE, 0.5], [ID.SHRIKE_TANAGER, ID.LONGWING, 0.5], [ID.SHRIKE_TANAGER, ID.WHITEFLANK, 0.5],
  [ID.SHRIKE_TANAGER, ID.GREY_ANTWREN, 0.5], [ID.SHRIKE_TANAGER, ID.NUNBIRD, 0.5, true],
];

/** Mirrors species.js CLASS: taxonomic class for the DOM size shrink; every id is listed. */
const MAMMALS = [ID.TAMARIN, ID.EMPEROR, ID.TITI, ID.CAPUCHIN, ID.PECCARY, ID.OCELOT];
export const CLASS = Object.fromEntries(SPECIES.map((s) => [s.id, MAMMALS.includes(s.id) ? 'Mammalia' : s.id === ID.BOA ? 'Reptilia' : 'Aves']));

/** Mirrors species.js DOM_OVERRIDES: none. No contested resource is modelled in release one (AMAZON-PLAN §3), so the size-based default stands. */
export const DOM_OVERRIDES = [];

/** Mirrors species.js CITATIONS entries for this roster. */
export const CITATIONS = {
  [ID.DUSKY]: 'RESEARCH §16.2 (sentinel of the flock; Martínez 2018 removal, Williams & Lindell 2021 leader); mass, call levels illustrative',
  [ID.SLATE]: 'RESEARCH §16.2 (detects more raptors, Martínez 2017; habitat assignment illustrative); mass, call levels illustrative',
  [ID.LONGWING]: 'RESEARCH §16.2 (follows the sentinel\'s repositioning call, Williams & Lindell 2021); mass, call levels illustrative',
  [ID.WHITEFLANK]: 'RESEARCH §16.2 (core flock member, no follow effect, Williams & Lindell 2021); mass, call levels illustrative',
  [ID.NUNBIRD]: 'RESEARCH §16.4 (56% of propagation events, Camerlenghi et al. 2026); mass, call levels illustrative',
  [ID.TAMARIN]: 'RESEARCH §16.3 (flees to bird alarms, Martínez et al. 2022; name to confirm); mass, call levels illustrative',
  [ID.HAWK]: 'RESEARCH §16.3 (diet 95% birds, no tamarin predation record; Thorstrom & Quixchán 2000); mass illustrative',
  'hawk:D': 'RESEARCH §16.2-§16.3: actual danger to birds, perceived danger only to the tamarin (capture disabled); magnitudes illustrative',
  'sentinel:R': 'RESEARCH §16.2: own-habitat sentinel trusted more (Camerlenghi et al. 2019); magnitudes illustrative',
  'sentinel-tamarin:R': 'RESEARCH §16.3: bird and tamarin alarms answered across taxa (Martínez et al. 2022); magnitudes illustrative',
  'nunbird:R': 'RESEARCH §16.4: nunbird relay (Camerlenghi et al. 2026); same- and mixed-species pairs equal, so no conspecific bonus',
  [ID.EMPEROR]: 'RESEARCH §16.8 (Heymann 1990, Peres 1993, Windfelder 2001, abstract level; S. mystax stands in for emperor-specific detection data); mass, call levels illustrative',
  [ID.TITI]: 'RESEARCH §16.8 (Cäsar et al. 2012, full text: alarm A ~5.4 kHz 54 ms, B ~3.9 kHz 33 ms, C. nigrifrons at another site; Dolotovskaya 2019, full text: mobbing ocelot and boa); mass, levels illustrative',
  [ID.CAPUCHIN]: 'RESEARCH §16.8 (Wheeler 2010, full text, S. nigritus at Iguazú: barks to aerial threats only, peeps to terrestrial threats and snakes only); mass, levels illustrative',
  [ID.SHRIKE_TANAGER]: 'RESEARCH §16.8 (Munn 1986, abstract only: false alarms to steal flushed prey; rate not read); mass, levels illustrative',
  [ID.GREY_ANTWREN]: 'RESEARCH §16.8 (Parra 2020, abstract: antshrikes answer its alarms like their own); mass, levels illustrative',
  [ID.ANTBIRD]: 'RESEARCH §16.8 (Willson 2004, abstract: obligate army-ant follower, segregates by body mass); mass, levels illustrative',
  [ID.WOODCREEPER]: 'RESEARCH §16.8 (Willson 2004, abstract: follows ant swarms and peccary herds); mass, levels illustrative',
  [ID.TRUMPETER]: 'RESEARCH §16.8 (Seddon 2002, abstract: separate aerial and terrestrial alarm calls and a snake-finding call; site not confirmed); mass, levels illustrative',
  [ID.PECCARY]: 'RESEARCH §16.8 (Willson 2004, abstract: herds beat arthropods; Rampim 2020, abstract, Pantanal: mobs jaguars); mass, levels illustrative',
  [ID.FOREST_FALCON]: 'RESEARCH §16.8 (Driver 2018, abstract: attends army-ant raids and takes ant-following birds; no record of taking tamarins); mass, call level illustrative',
  [ID.HARPY]: 'RESEARCH §16.8 (Miranda 2015, abstract: primates ~20% of prey biomass, seldom above 5 kg); mass illustrative',
  [ID.OCELOT]: 'RESEARCH §16.8 (Dolotovskaya 2019, full text: a resting ocelot mobbed by titis; Pottie 2025, abstract); mass illustrative',
  [ID.BOA]: 'RESEARCH §16.8 (Bartecki & Heymann 1987, abstract: tamarins mob boas; Dolotovskaya 2019, full text); mass illustrative',
  'depth:D': 'RESEARCH §16.8: forest-falcon, harpy, ocelot and boa danger rows: directions cited (Driver 2018, Miranda 2015, Pottie 2025), magnitudes illustrative; perceived-only pairs are in tables.js NO_CAPTURE',
  'depth:R': 'RESEARCH §16.8: mixed-troop R both ways (Heymann 1990, Peres 1993); grey antwren -> antshrikes as high as their own (Parra 2020); capuchin, titi, trumpeter and shrike-tanager edges illustrative (no playback tested them); no ground-mammal eavesdropping is cited',
  masses: 'typical published adult masses; no source in RESEARCH (illustrative)',
};
