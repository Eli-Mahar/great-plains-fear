// Arctic biome: species roster and matrices (synthetic Bylot-type tundra valley, RESEARCH §17, docs/ARCTIC-PLAN.md §4). Mirrors
// src/amazon/species.js (same helpers, same formats); species.js builds D, R and DOM from these inputs when the biome is the Arctic.
// Wildlife only. Every call travels on the 'tundra' channel (src/arctic/cues.js: air sound plus snow.js snowLossAtDb once when exactly
// one end is under the snow). Every magnitude is illustrative: no full text gives masses, call levels or danger values (§17.9 only
// supplies the snow, hearing and success DIRECTIONS). Ids come from ids.js (owned by the lead).
import { Stratum, CallType } from '../contracts.js';
import { ID } from './ids.js';
import { SOUND } from './snow.js';

const { BURROW, GROUND, GRASS, AIR } = Stratum;
const { ALARM, CONTACT } = CallType;

const call = (type, sl, freqKHz) => ({ type, sl, freqKHz, channel: 'tundra' }); // every Arctic call travels on the tundra channel (ids.js CHANNEL)

function sp(id, name, massKg, stratum, calls, halfLifeS, refuge) {
  return {
    id, name, massKg, stratum, calls, halfLifeS, refuge,
    illustrative: { massKg: true, stratum: true, calls: true, halfLifeS: true, refuge: true },
  };
}

// Lemming call: the source level and frequency are the snow.js constants (SOUND.LEMMING_DB 28 dB at 1 m; SOUND.LEMMING_CALL_KHZ bracket 1.5-4 kHz,
// the mid value used). No brown or collared lemming call data exist (RESEARCH §17.9: only a non-Arctic steppe lemming at 1.5-4 kHz), so both are
// illustrative and must stay equal to snow.js, which the fox's listening is calibrated against.
const LEMMING_KHZ = (SOUND.LEMMING_CALL_KHZ[0] + SOUND.LEMMING_CALL_KHZ[1]) / 2;

// Masses: typical adult masses, rounded; no source in RESEARCH §17, so illustrative (as in src/species.js).
// Strata (existing Stratum values only): lemmings and the ermine BURROW (they live and hunt in tunnels, like the plains ferret and prairie dog),
// ptarmigan, goose and fox GROUND, the bunting GRASS (a small flushing bird), the three raptors AIR (height from FLY_ALT in ids.js).
// Calls (sl dB SPL at 1 m, freqKHz): illustrative. Rock ptarmigan alarm calls were NOT found (§17.6, §17.9: only the alpine white-tailed ptarmigan,
// which gives higher-frequency calls for terrestrial threats, Ausmus et al. 2013); the ptarmigan alarm here is a placeholder, not a transfer.
// The bunting gives contact calls only: eavesdropping and alarm calls of snow buntings were not found (§17.6). The fox, ermine and the three
// raptors have no call in release one (silent hunters).
// Depth pass additions: longspur GRASS; plover, sandpiper, hare, muskox, wolf GROUND; gull, parasitic jaeger, raven, gyrfalcon AIR (FLY_ALT).
// Refuges: 'burrow' = the lemming's tunnels under the snow and the ermine's/fox's den; 'shrub' = tundra willow and hummock cover for the ptarmigan;
// 'flight' = a dash or a take-off; 'herd' = a goose flock.
export const SPECIES = [
  // Subnivean prey: lemmings (RESEARCH §17.1, §17.3). Brown on wet lowland, collared on drier, higher ground.
  sp(ID.BROWN_LEMMING, 'Brown lemming', 0.045, BURROW, [call(ALARM, SOUND.LEMMING_DB, LEMMING_KHZ), call(CONTACT, SOUND.LEMMING_DB, LEMMING_KHZ)], 30, 'burrow'), // ~45 g, illustrative
  sp(ID.COLLARED_LEMMING, 'Collared lemming', 0.06, BURROW, [call(ALARM, SOUND.LEMMING_DB, LEMMING_KHZ), call(CONTACT, SOUND.LEMMING_DB, LEMMING_KHZ)], 30, 'burrow'), // ~60 g, illustrative
  // Surface prey and alarm caller (sentinel role)
  sp(ID.PTARMIGAN, 'Rock ptarmigan', 0.5, GROUND, [call(ALARM, 90, 2.0), call(CONTACT, 80, 1.5)], 45, 'shrub'), // ~500 g, illustrative; alarm placeholder (§17.6)
  // Surface small bird, arrives during the melt (ids.js ARRIVE_AT)
  sp(ID.BUNTING, 'Snow bunting', 0.04, GRASS, [call(CONTACT, 75, 4.0)], 25, 'flight'), // ~40 g, illustrative
  // Large prey and nester (RESEARCH §17.9: nests near snowy owls, foxes the main nest predator)
  sp(ID.GOOSE, 'Greater snow goose', 2.7, GROUND, [call(ALARM, 100, 1.0), call(CONTACT, 95, 0.8)], 60, 'herd'), // ~2.7 kg, illustrative
  // Hunters
  sp(ID.FOX, 'Arctic fox', 3.5, GROUND, [], 90, 'burrow'), // ~3.5 kg, illustrative; listens through the snow (§17.4), plunges or digs (§17.9)
  sp(ID.ERMINE, 'Ermine', 0.2, BURROW, [], 45, 'burrow'), // ~200 g, illustrative; hunts inside the snowpack (§17.3, §17.9)
  sp(ID.OWL, 'Snowy owl', 2.0, AIR, [], 60, 'flight'), // ~2 kg, illustrative; lemming specialist (§17.5)
  sp(ID.HAWK, 'Rough-legged hawk', 1.0, AIR, [], 60, 'flight'), // ~1 kg, illustrative
  sp(ID.JAEGER, 'Long-tailed jaeger', 0.3, AIR, [], 45, 'flight'), // ~300 g, illustrative
  // Depth pass (ARCTIC-PLAN §12; evidence docs/research-drafts/arctic-depth.md, RESEARCH §17.10). Masses from memory, all illustrative.
  // Calls: levels and frequencies illustrative (no dB or kHz figure was found for any of these species).
  sp(ID.LONGSPUR, 'Lapland longspur', 0.027, GRASS, [call(ALARM, 75, 5.0), call(CONTACT, 70, 4.5)], 25, 'shrub'), // ~27 g, illustrative; alarm and contact illustrative
  sp(ID.PLOVER, 'American golden-plover', 0.15, GROUND, [call(ALARM, 85, 3.0), call(CONTACT, 70, 2.5)], 35, 'shrub'), // ~150 g, illustrative; alarm and distraction display, illustrative
  sp(ID.SANDPIPER, "Baird's sandpiper", 0.04, GROUND, [call(ALARM, 78, 4.0), call(CONTACT, 68, 3.5)], 25, 'shrub'), // ~40 g, illustrative
  sp(ID.GULL, 'Glaucous gull', 1.5, AIR, [call(ALARM, 100, 1.5), call(CONTACT, 95, 1.2)], 60, 'flight'), // ~1.5 kg, illustrative; the alarm is the mobbing call (Bylot station page, summary only)
  sp(ID.PJAEGER, 'Parasitic jaeger', 0.45, AIR, [], 45, 'flight'), // ~450 g, illustrative; silent hunter in release one
  sp(ID.RAVEN, 'Common raven', 1.2, AIR, [call(CONTACT, 95, 1.0)], 60, 'flight'), // ~1.2 kg, illustrative; the croak is a contact call
  sp(ID.GYRFALCON, 'Gyrfalcon', 1.7, AIR, [], 60, 'flight'), // ~1.7 kg, illustrative; silent hunter in release one
  sp(ID.HARE, 'Arctic hare', 4.0, GROUND, [], 45, 'shrub'), // ~4 kg, illustrative; silent (no call modelled)
  sp(ID.MUSKOX, 'Muskox', 280, GROUND, [call(ALARM, 85, 0.6), call(CONTACT, 80, 0.4)], 120, 'herd'), // ~280 kg, illustrative; the snort is the alarm, a low grunt contact
  sp(ID.WOLF, 'Arctic wolf', 38, GROUND, [call(CONTACT, 95, 0.4)], 120, 'burrow'), // ~38 kg, illustrative; the howl is a contact call, the den is the refuge
];

/**
 * Mirrors species.js D_SPARSE: danger of threat to listener (D is also the fear input). All magnitudes illustrative ordinals; directions below.
 *  - snowy owl -> lemmings high: lemmings were 99.0% of 43,689 pellet prey items (Holt et al. 2025, §17.5; Ims et al. 2026, §17.5). The owl hunts the
 *    surface only (ids.js SURFACE_HUNTERS), so the capture reading only bites on exposed lemmings. No owl -> goose entry: geese nest NEAR owls and
 *    do better there (Tremblay 1997, Bêty 2001, §17.9);
 *  - arctic fox -> lemmings: listens, plunges or digs (Bilodeau 2013; Duchesne 2009, §17.3, §17.9); -> ptarmigan: illustrative (a ground bird a
 *    fox can take; no ptarmigan predation record in §17); -> goose 0.4 is PERCEIVED danger only: foxes were the main predator of goose nests and
 *    of artificial nests (Tremblay 1997; Bêty 2001; Beaudoin 2026, §17.6, §17.9), i.e. eggs, not adults; capture is disabled (tables.js NO_CAPTURE);
 *  - ermine -> lemmings: 33 of 886 Bylot winter nests were ermine-predated, more of them collared lemmings (Bilodeau 2013, §17.9), and ermine success
 *    did not depend on snow depth (§17.3), so collared is the higher entry; both stay high because the ermine follows the lemming into its tunnel;
 *  - rough-legged hawk -> lemmings: plan §4 role (surface hunter after the melt); no hawk diet source in §17, so the magnitude is illustrative;
 *  - long-tailed jaeger -> lemmings and snow bunting: plan §4 role (surface hunter and nest predator after the melt); no jaeger diet source in §17.
 * Depth pass (ARCTIC-PLAN §12, RESEARCH §17.10; every magnitude illustrative, directions as noted):
 *  - gyrfalcon -> ptarmigan high (ptarmigan-centred diet, search-result summaries only), -> longspur, bunting, sandpiper, plover lower (illustrative);
 *  - arctic wolf -> muskox 0.4 and -> goose 0.1 are PERCEIVED danger only (tables.js NO_CAPTURE): wolves "tried to focus on calves" (Mech 2007) and
 *    those calf attacks belong to herd.js, not to an adult capture; wolf -> hare 0.6 is a capturable pair (Mech 2005, hares and muskoxen the prey base);
 *  - glaucous gull -> longspur and sandpiper 0.15: young only (summary level); the gull has no hunting guild (tables.js), so these are perceived danger;
 *  - parasitic jaeger -> lemmings, longspur, sandpiper: a surface hunter and nest predator (Bêty 2002, §17.10: eggs); no adult-prey rates, illustrative;
 *  - common raven -> longspur and sandpiper 0.05: a tiny perceived danger only (a raven takes eggs and cache food, not adults; Bêty 2002, Careau 2007);
 *  - arctic fox -> hare 0.3 (leverets), -> longspur, sandpiper, plover 0.3 (perceived: the real channel is the nest, nests.js; NO_CAPTURE);
 *  - snowy owl and hawk -> hare, owl -> longspur (nestlings on film at Barrow, Custer 1973, abstract only): illustrative, low;
 *  - ermine -> longspur 0.2 (nestlings only: perceived, NO_CAPTURE).
 * Everything else is 0 (the hare, muskox and plover are never a threat to anyone).
 */
export const D_SPARSE = {
  [ID.OWL]: {
    [ID.BROWN_LEMMING]: 0.9, [ID.COLLARED_LEMMING]: 0.9, // illustrative ordinal; direction RESEARCH §17.5
    [ID.HARE]: 0.4, [ID.LONGSPUR]: 0.3, // illustrative; owl on longspur nestlings (Custer 1973, abstract only)
  },
  [ID.FOX]: {
    [ID.BROWN_LEMMING]: 0.8, [ID.COLLARED_LEMMING]: 0.8, // illustrative ordinal; direction RESEARCH §17.3, §17.9
    [ID.PTARMIGAN]: 0.5, // illustrative ordinal and direction (no ptarmigan source)
    [ID.GOOSE]: 0.4, // illustrative ordinal; perceived danger (eggs), direction RESEARCH §17.9; capture disabled
    [ID.HARE]: 0.3, // illustrative: leverets and young hares
    [ID.LONGSPUR]: 0.3, [ID.SANDPIPER]: 0.3, [ID.PLOVER]: 0.3, // illustrative; perceived (nest and egg predator), capture disabled; direction §17.10 (fox main cause of nest failure, summary)
  },
  [ID.ERMINE]: {
    [ID.BROWN_LEMMING]: 0.8, [ID.COLLARED_LEMMING]: 0.9, // illustrative ordinals; direction (more collared) RESEARCH §17.9
    [ID.LONGSPUR]: 0.2, // illustrative: nestlings only; capture disabled
  },
  [ID.HAWK]: {
    [ID.BROWN_LEMMING]: 0.7, [ID.COLLARED_LEMMING]: 0.7, // illustrative ordinal; role from plan §4, no §17 source
    [ID.HARE]: 0.3, // illustrative
  },
  [ID.JAEGER]: {
    [ID.BROWN_LEMMING]: 0.5, [ID.COLLARED_LEMMING]: 0.5, [ID.BUNTING]: 0.5, // illustrative ordinals; role from plan §4, no §17 source
    [ID.LONGSPUR]: 0.4, [ID.SANDPIPER]: 0.4, // illustrative
  },
  [ID.PJAEGER]: {
    [ID.BROWN_LEMMING]: 0.5, [ID.COLLARED_LEMMING]: 0.5, [ID.LONGSPUR]: 0.5, [ID.SANDPIPER]: 0.5, // illustrative ordinals; eggs are the cited channel (Bêty 2002)
  },
  [ID.GYRFALCON]: {
    [ID.PTARMIGAN]: 0.9, // illustrative ordinal; direction: ptarmigan-centred diet (search-result summaries, §17.10)
    [ID.LONGSPUR]: 0.4, [ID.BUNTING]: 0.5, [ID.SANDPIPER]: 0.5, [ID.PLOVER]: 0.4, // illustrative
  },
  [ID.GULL]: {
    [ID.LONGSPUR]: 0.15, [ID.SANDPIPER]: 0.15, // illustrative: young only; perceived (no hunting guild)
  },
  [ID.RAVEN]: {
    [ID.LONGSPUR]: 0.05, [ID.SANDPIPER]: 0.05, // illustrative: tiny perceived danger (eggs only; no adult capture)
  },
  [ID.WOLF]: {
    [ID.MUSKOX]: 0.4, // illustrative; perceived, calves are the real target (Mech 2007); capture disabled, herd.js handles calf loss
    [ID.HARE]: 0.6, // illustrative; capturable
    [ID.GOOSE]: 0.1, // illustrative; perceived, capture disabled
  },
};

/**
 * Mirrors species.js R_OVERRIDES: eavesdropping reliability caller -> listener, [caller, listener, value, hypothesis]. Defaults are 1 same
 * species, 0.3 same stratum, 0.1 otherwise. Magnitudes illustrative. Nothing in RESEARCH §17 measures eavesdropping among these species
 * (§17.6: rock ptarmigan, snow bunting and longspur alarm eavesdropping not found; Quinn & Ueta 2008 give only the general direction that protective
 * associations give early warning), so every entry is a hypothesis.
 */
export const R_OVERRIDES = [
  // The two lemmings hear each other's calls better than the same-stratum default (hypothesis: no data)
  [ID.BROWN_LEMMING, ID.COLLARED_LEMMING, 0.5, true], [ID.COLLARED_LEMMING, ID.BROWN_LEMMING, 0.5, true],
  // Ptarmigan alarm -> lemmings: a loud surface bird the lemmings can hear through thin snow (hypothesis; snow loss is applied by the channel, not here)
  [ID.PTARMIGAN, ID.BROWN_LEMMING, 0.4, true], [ID.PTARMIGAN, ID.COLLARED_LEMMING, 0.4, true],
  // Surface birds listen to each other (hypothesis, Quinn & Ueta 2008 direction only)
  [ID.PTARMIGAN, ID.BUNTING, 0.3, true], [ID.GOOSE, ID.PTARMIGAN, 0.3, true], [ID.PTARMIGAN, ID.GOOSE, 0.3, true],
  // Depth pass (illustrative hypotheses, directions only; no eavesdropping data for any of these, §17.6, §17.10)
  [ID.PLOVER, ID.SANDPIPER, 0.5, true], [ID.SANDPIPER, ID.PLOVER, 0.5, true], // shorebirds hear each other
  [ID.LONGSPUR, ID.PLOVER, 0.3, true], [ID.LONGSPUR, ID.SANDPIPER, 0.3, true], [ID.PLOVER, ID.LONGSPUR, 0.4, true], [ID.SANDPIPER, ID.LONGSPUR, 0.4, true],
  [ID.LONGSPUR, ID.BUNTING, 0.4, true], [ID.BUNTING, ID.LONGSPUR, 0.4, true], // a mixed small-bird flock
  [ID.PLOVER, ID.GOOSE, 0.3, true], [ID.SANDPIPER, ID.GOOSE, 0.2, true], [ID.LONGSPUR, ID.GOOSE, 0.2, true], // geese hear shorebird and longspur alarms, moderately
  [ID.GOOSE, ID.PLOVER, 0.3, true], [ID.GOOSE, ID.SANDPIPER, 0.2, true],
  [ID.GULL, ID.GOOSE, 0.4, true], [ID.GULL, ID.PLOVER, 0.4, true], [ID.GULL, ID.SANDPIPER, 0.3, true], [ID.GULL, ID.LONGSPUR, 0.3, true], // the gull's mobbing alarm (no protective effect is claimed)
  [ID.MUSKOX, ID.HARE, 0.2, true], // a snort carries, the hare may bolt (hypothesis)
];

/** Mirrors species.js CLASS: taxonomic class for the DOM size shrink; every id is listed. */
export const CLASS = Object.fromEntries(SPECIES.map((s) => [s.id, [ID.BROWN_LEMMING, ID.COLLARED_LEMMING, ID.FOX, ID.ERMINE, ID.HARE, ID.MUSKOX, ID.WOLF].includes(s.id) ? 'Mammalia' : 'Aves']));

/** Mirrors species.js DOM_OVERRIDES: none. No contested resource is modelled in release one, so the size-based default stands. */
export const DOM_OVERRIDES = [];

/** Mirrors species.js CITATIONS entries for this roster. */
export const CITATIONS = {
  [ID.BROWN_LEMMING]: 'RESEARCH §17.1, §17.3 (subnivean, tunnels in depth hoar, Poirier 2019); call level and frequency from snow.js SOUND, illustrative (§17.9); mass illustrative',
  [ID.COLLARED_LEMMING]: 'RESEARCH §17.1 (drier, higher ground), §17.9 (more ermine-predated, Bilodeau 2013); call and mass illustrative',
  [ID.PTARMIGAN]: 'RESEARCH §17.6 (rock ptarmigan alarm calls NOT found; white-tailed ptarmigan only, Ausmus 2013); call levels, mass illustrative',
  [ID.BUNTING]: 'RESEARCH §17.6 (alarm and eavesdropping not found); arrival during the melt from ids.js ARRIVE_AT (illustrative); mass, call levels illustrative',
  [ID.GOOSE]: 'RESEARCH §17.9 (nests near snowy owls, foxes the main nest predator; Tremblay 1997, Bêty 2001); mass, call levels illustrative',
  [ID.FOX]: 'RESEARCH §17.4, §17.9 (listens before jumping, plunge or dig; red fox audiogram applied to the arctic fox, an assumption); mass illustrative',
  [ID.ERMINE]: 'RESEARCH §17.3, §17.9 (33 of 886 winter nests, success independent of snow depth, Bilodeau 2013; Duchesne 2009); mass illustrative',
  [ID.OWL]: 'RESEARCH §17.5 (lemmings 99.0% of 43,689 pellet prey items, Holt 2025; Ims 2026); mass illustrative',
  [ID.HAWK]: 'plan §4 role only (no RESEARCH §17 source); mass illustrative',
  [ID.JAEGER]: 'plan §4 role only (no RESEARCH §17 source); mass illustrative',
  'owl:D': 'RESEARCH §17.5: lemmings are the owl\'s prey; no owl -> goose entry (geese nest near owls, §17.9); magnitudes illustrative',
  'fox:D': 'RESEARCH §17.3, §17.4, §17.9: lemmings by ear, goose eggs (perceived danger, capture disabled); ptarmigan entry illustrative; magnitudes illustrative',
  'ermine:D': 'RESEARCH §17.3, §17.9: lemmings, more collared; magnitudes illustrative',
  'hawk-jaeger:D': 'plan §4 roles; no RESEARCH §17 source; magnitudes illustrative',
  [ID.LONGSPUR]: 'RESEARCH §17.10 (nest success averages 45%, 7-82%, tracking lemming peaks; Bylot station page, summary level); alarm, call levels, mass illustrative',
  [ID.PLOVER]: 'RESEARCH §17.10 (beacon effect: HR 2.4 and 3.4 within 250 m, -20% per 100 m; Giroux 2016, full text); alarm, call levels, mass illustrative',
  [ID.SANDPIPER]: 'plan §12 role (a plover neighbour, beacon target; Giroux 2016 direction only); call levels, mass illustrative',
  [ID.GULL]: 'RESEARCH §17.10 (avian egg predators 2% at 1-10 m, 21% beyond; Bêty 2002, full text; mobbing dives, Bylot station page, summary only); mass, call levels illustrative',
  [ID.PJAEGER]: 'RESEARCH §17.10 (fox plus parasitic jaeger 75-94% of goose-egg predation; Bêty 2002, full text); mass illustrative',
  [ID.RAVEN]: 'RESEARCH §17.10 (ravens at 10 of 199 caching events, 2 raids in 5 interactions; Careau 2007, full text; gull and raven under 13% of goose production loss, Bêty 2002); mass, call illustrative',
  [ID.GYRFALCON]: 'RESEARCH §17.10 (ptarmigan-centred diet; search-result summaries only, not verified on Bylot); mass illustrative',
  [ID.HARE]: 'plan §12 (Ellesmere-type upland; Mech 2005, partial text: hares and muskoxen the wolf prey base); not a Bylot species; mass illustrative',
  [ID.MUSKOX]: 'RESEARCH §17.10 (group defence on detection at about 100 m, 19 observed hunts; Mech 2007, full text; ring details are summary level); Ellesmere-type upland; mass, call levels illustrative',
  [ID.WOLF]: 'RESEARCH §17.10 (wolves focus on calves, give up on a grouped herd; Mech 2007, full text); Ellesmere-type upland; mass, call level illustrative',
  'depth:D': 'RESEARCH §17.10 and plan §12 (wolf, gyrfalcon, gull, raven, parasitic jaeger rows); perceived-only pairs are in tables.js NO_CAPTURE; magnitudes illustrative',
  'all:R': 'RESEARCH §17.6: no eavesdropping evidence found for these species; every override is a hypothesis',
  masses: 'typical adult masses, rounded; no source in RESEARCH (illustrative)',
};
