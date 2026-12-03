// Upper Mississippi River biome: species roster and matrices (docs/RIVER-PLAN.md §4, RESEARCH §18). Mirrors src/arctic/species.js (same helpers,
// same formats); species.js builds D, R and DOM from these inputs when the biome is 'river'. Wildlife only (no boats, no people, no mink).
// FISH CALL NOTHING IN AIR: a fish's alarm is the injury-released chemical cue, which is its own channel (ids.js CUE_CHANNEL, plume.js, tables.js
// CUE_R); so the fish below have no `calls`. Calls here are the riparian ones: they travel on the plains sound model ('air') and the beaver's tail
// slap also has an underwater component ('water', heard by fish within ids.js SLAP_WATER_M). Source levels are dB SPL at 1 m (air) and dB re 1 uPa
// at 1 m (water, as src/reef). Every magnitude is illustrative unless RESEARCH §18 is cited; no full text gives a call level, mass or danger value
// for these species (§18.4: riparian alarm magnitudes are illustrative). Ids come from ids.js (owned by the lead).
import { Stratum, CallType } from '../contracts.js';
import { ID, FAMILY, SLAP_WATER_M, IDS } from './ids.js';

const { GROUND, SHRUB_RIPARIAN, AIR } = Stratum;
const { ALARM, CONTACT } = CallType;

const call = (type, sl, freqKHz, channel = 'air') => ({ type, sl, freqKHz, channel }); // channels: 'air' (plains sound model) and 'water' (reef-style)

function sp(id, name, massKg, stratum, calls, halfLifeS, refuge) {
  return {
    id, name, massKg, stratum, calls, halfLifeS, refuge,
    illustrative: { massKg: true, stratum: true, calls: true, halfLifeS: true, refuge: true },
  };
}

// Strata (existing Stratum values only; the reef precedent): GROUND = on or just over the bed (suckers, catfish, darter, walleye) and land-or-
// shore animals (heron, duck, beaver, turtle); SHRUB_RIPARIAN = hovering in weed and wood (bluntnose, bluegill, perch, pike, bass); AIR = open
// water and sky (shiners, shad, gar at the surface; eagle, osprey, cormorant in flight).
// Refuges map onto the shared kinds the sim knows: 'shrub' = backwater weedbed, 'burrow' = the bottom, wing-dam rock crevices and the beaver lodge,
// 'tree' = submerged wood (snags and laydowns), 'flight' = a dash, a dive or a take-off (deep water for the land animals), 'herd' = a school.
// Masses: typical adult (juvenile for the catfish) masses from memory, rounded: illustrative, no source in RESEARCH §18.
export const SPECIES = [
  // Cue senders and receivers (ostariophysans)
  sp(ID.EMERALD_SHINER, 'Emerald shiner', 0.005, AIR, [], 25, 'herd'), // ~5 g; schooling cyprinid (RESEARCH §18.5); no call in air
  sp(ID.SPOTFIN_SHINER, 'Spotfin shiner', 0.006, AIR, [], 25, 'herd'), // ~6 g; loose school at the border and side channel
  sp(ID.BLUNTNOSE_MINNOW, 'Bluntnose minnow', 0.005, SHRUB_RIPARIAN, [], 25, 'shrub'), // ~5 g; backwater and marsh edge; weed is its cover
  sp(ID.GIZZARD_SHAD, 'Gizzard shad', 0.35, AIR, [], 40, 'herd'), // ~350 g; clupeid school; probably sends and answers no cue (RESEARCH §18.5, mem, check)
  sp(ID.WHITE_SUCKER, 'White sucker', 0.8, GROUND, [], 40, 'burrow'), // ~800 g; benthic; the bottom is its cover
  sp(ID.CHANNEL_CATFISH, 'Channel catfish (juvenile)', 0.3, GROUND, [], 40, 'burrow'), // ~300 g juvenile; hides in cover on the bed
  // Receivers that are not ostariophysans
  sp(ID.BLUEGILL, 'Bluegill', 0.2, SHRUB_RIPARIAN, [], 30, 'shrub'), // ~200 g; backwater weedbeds
  sp(ID.YELLOW_PERCH, 'Yellow perch', 0.2, SHRUB_RIPARIAN, [], 30, 'shrub'), // ~200 g
  sp(ID.JOHNNY_DARTER, 'Johnny darter', 0.002, GROUND, [], 20, 'burrow'), // ~2 g; sits on sand and gravel, darts under stones
  // Fish predators
  sp(ID.PIKE, 'Northern pike', 3.0, SHRUB_RIPARIAN, [], 60, 'shrub'), // ~3 kg; ambush predator lying in the weed edge; drawn to minnow cue (Mathis 1995; Wisenden & Thiel 2002)
  sp(ID.BASS, 'Largemouth bass', 1.5, SHRUB_RIPARIAN, [], 60, 'tree'), // ~1.5 kg; backwater structure
  sp(ID.WALLEYE, 'Walleye', 1.5, GROUND, [], 60, 'burrow'), // ~1.5 kg; rock of the wing dams and channel border
  sp(ID.GAR, 'Longnose gar', 2.5, AIR, [], 60, 'shrub'), // ~2.5 kg; surface ambusher
  // Bird predators: silent hunters (no call in release one, as the Arctic raptors)
  sp(ID.EAGLE, 'Bald eagle', 4.3, AIR, [], 90, 'flight'), // ~4.3 kg; flush distance to boats mean 131 m (Smith 1988, abstract, RESEARCH §18.4)
  sp(ID.OSPREY, 'Osprey', 1.6, AIR, [], 60, 'flight'), // ~1.6 kg; plunge-diver
  sp(ID.HERON, 'Great blue heron', 2.3, GROUND, [call(ALARM, 100, 0.8), call(CONTACT, 85, 0.6)], 60, 'flight'), // ~2.3 kg; the squawk on flushing is a loud alarm; field-guide behaviour (survey §3.3, mem, check)
  sp(ID.CORMORANT, 'Double-crested cormorant', 1.8, AIR, [call(CONTACT, 80, 0.5)], 45, 'flight'), // ~1.8 kg; grunts at roosts; contact only (no alarm call found)
  // Riparian alarm sources
  sp(ID.WOOD_DUCK, 'Wood duck', 0.68, GROUND, [call(ALARM, 90, 2.5), call(CONTACT, 78, 3.0)], 30, 'flight'), // ~680 g; the "oo-eek" flush call (survey §3.3, mem, check); level illustrative
  sp(ID.BEAVER, 'American beaver', 20, GROUND, [
    call(ALARM, 105, 1.0), // the tail slap heard in AIR (Rosell 2022 describes slaps as alarms, abstract; no response radius, RESEARCH §18.4); level illustrative
    { ...call(ALARM, 150, 0.3, 'water'), rangeM: SLAP_WATER_M }, // the same slap underwater, heard by fish within SLAP_WATER_M (ids.js; illustrative)
  ], 60, 'burrow'), // ~20 kg; the lodge (a MOUND feature) and deep water are its refuge
  sp(ID.MAP_TURTLE, 'Northern map turtle', 0.8, GROUND, [], 45, 'flight'), // ~800 g; basks on snags and drops into deep water (boat-disturbance rates, Jain-Schlaepfer 2016, abstract)
];

const FISH_IDS = Object.keys(FAMILY);

/**
 * Mirrors species.js D_SPARSE: danger of threat to listener (D is also the fear input). All magnitudes illustrative ordinals; directions from
 * natural history and RESEARCH §18 (§18.2: pike and other fish predators are drawn to minnow cue; §18.4/§18.5: eagles take fish near the surface
 * and waterfowl, gizzard shad are a common eagle prey, Mersmann 1989, abstract). The mink is absent from the roster. Bird -> fish pairs only
 * bite where the fish is near the surface (hooks and the capture test check depth, not this table).
 *  - pike, bass, walleye, gar -> smaller fish (illustrative ordinals by size and habit): pike and bass take small fish at the weed edge, walleye the
 *    shiner and shad schools at the wing dams, gar the surface schools;
 *  - eagle -> gizzard shad (cold-stressed shad, Mersmann 1989) and wood duck; osprey -> fish near the surface; heron -> johnny darter, bluntnose,
 *    bluegill in the shallows; cormorant -> shiners, shad, perch (pursuit diver).
 * Everything else is 0 (no fish eats a bird; the beaver, turtle and duck threaten no one).
 */
export const D_SPARSE = {
  [ID.PIKE]: {
    [ID.BLUNTNOSE_MINNOW]: 0.7, [ID.YELLOW_PERCH]: 0.7, [ID.BLUEGILL]: 0.6, [ID.SPOTFIN_SHINER]: 0.6, [ID.EMERALD_SHINER]: 0.5,
    [ID.WHITE_SUCKER]: 0.5, [ID.GIZZARD_SHAD]: 0.4, [ID.JOHNNY_DARTER]: 0.3, [ID.CHANNEL_CATFISH]: 0.2, // illustrative; direction RESEARCH §18.2
  },
  [ID.BASS]: {
    [ID.BLUEGILL]: 0.7, [ID.BLUNTNOSE_MINNOW]: 0.6, [ID.SPOTFIN_SHINER]: 0.5, [ID.EMERALD_SHINER]: 0.5, [ID.YELLOW_PERCH]: 0.5,
    [ID.GIZZARD_SHAD]: 0.4, [ID.JOHNNY_DARTER]: 0.4, [ID.WHITE_SUCKER]: 0.2, // illustrative
  },
  [ID.WALLEYE]: {
    [ID.EMERALD_SHINER]: 0.8, [ID.SPOTFIN_SHINER]: 0.6, [ID.GIZZARD_SHAD]: 0.6, [ID.YELLOW_PERCH]: 0.6, [ID.JOHNNY_DARTER]: 0.5,
    [ID.BLUNTNOSE_MINNOW]: 0.3, [ID.WHITE_SUCKER]: 0.2, // illustrative; wing dams and channel border
  },
  [ID.GAR]: {
    [ID.EMERALD_SHINER]: 0.6, [ID.GIZZARD_SHAD]: 0.6, [ID.SPOTFIN_SHINER]: 0.5, [ID.BLUNTNOSE_MINNOW]: 0.5, [ID.BLUEGILL]: 0.4, // illustrative; surface ambusher
  },
  [ID.EAGLE]: {
    [ID.GIZZARD_SHAD]: 0.8, // direction RESEARCH §18.4 survey (Mersmann 1989, abstract); value illustrative
    [ID.WOOD_DUCK]: 0.6, // waterfowl (survey §3.3); illustrative
    [ID.WHITE_SUCKER]: 0.4, [ID.CHANNEL_CATFISH]: 0.3, [ID.EMERALD_SHINER]: 0.3, [ID.GAR]: 0.2, // fish near the surface; illustrative
  },
  [ID.OSPREY]: {
    [ID.GIZZARD_SHAD]: 0.7, [ID.EMERALD_SHINER]: 0.5, [ID.SPOTFIN_SHINER]: 0.5, [ID.BLUEGILL]: 0.4, [ID.YELLOW_PERCH]: 0.4, [ID.WHITE_SUCKER]: 0.3, [ID.CHANNEL_CATFISH]: 0.2, // illustrative
  },
  [ID.HERON]: {
    [ID.BLUNTNOSE_MINNOW]: 0.7, [ID.JOHNNY_DARTER]: 0.6, [ID.BLUEGILL]: 0.5, [ID.SPOTFIN_SHINER]: 0.4, [ID.YELLOW_PERCH]: 0.4, [ID.EMERALD_SHINER]: 0.3, [ID.WHITE_SUCKER]: 0.2, [ID.GIZZARD_SHAD]: 0.2, // illustrative; shallows only
  },
  [ID.CORMORANT]: {
    [ID.EMERALD_SHINER]: 0.7, [ID.GIZZARD_SHAD]: 0.6, [ID.YELLOW_PERCH]: 0.6, [ID.SPOTFIN_SHINER]: 0.5, [ID.BLUEGILL]: 0.5, [ID.WHITE_SUCKER]: 0.3, [ID.JOHNNY_DARTER]: 0.3, // illustrative; pursuit diver
  },
};

/**
 * Mirrors species.js R_OVERRIDES: eavesdropping reliability caller -> listener, [caller, listener, value, hypothesis]. Defaults are 1 same species,
 * 0.3 same stratum, 0.1 otherwise. Nothing in RESEARCH §18 measures eavesdropping among these species (§18.4: beavers dive at the take-off wing noise and
 * alarm screams of birds, Merzlikin 2019, abstract: the one cited direction, beaver and turtle responding to bird flushes); every value is a hypothesis.
 *  - AIR callers (wood duck, heron, beaver slap in air) -> FISH are 0: a fish does not hear an air call (the wiring also gates by medium). The
 *    beaver's UNDERWATER slap reaches fish within SLAP_WATER_M: 0.25 (illustrative);
 *  - turtles and beaver respond to wood duck and heron flushes (0.5-0.7); the duck and heron answer each other and the beaver's slap; the
 *    cormorant is a weaker listener (0.3-0.4).
 */
export const R_OVERRIDES = [
  [ID.WOOD_DUCK, ID.MAP_TURTLE, 0.7, true], [ID.WOOD_DUCK, ID.BEAVER, 0.6, true], [ID.WOOD_DUCK, ID.HERON, 0.5, true], [ID.WOOD_DUCK, ID.CORMORANT, 0.3, true],
  [ID.HERON, ID.MAP_TURTLE, 0.6, true], [ID.HERON, ID.BEAVER, 0.5, true], [ID.HERON, ID.WOOD_DUCK, 0.6, true], [ID.HERON, ID.CORMORANT, 0.4, true],
  [ID.BEAVER, ID.WOOD_DUCK, 0.6, true], [ID.BEAVER, ID.HERON, 0.5, true], [ID.BEAVER, ID.MAP_TURTLE, 0.4, true], [ID.BEAVER, ID.CORMORANT, 0.3, true],
  // Air callers never reach fish; the underwater slap does (within SLAP_WATER_M, set by the wiring)
  ...[ID.WOOD_DUCK, ID.HERON, ID.CORMORANT].flatMap((c) => FISH_IDS.map((f) => [c, f, 0, true])),
  ...FISH_IDS.map((f) => [ID.BEAVER, f, 0.25, true]),
];

/** Mirrors species.js CLASS: taxonomic class for the DOM size shrink; every id is listed. */
export const CLASS = Object.fromEntries(SPECIES.map((s) => [s.id,
  FISH_IDS.includes(s.id) ? 'Actinopterygii'
    : s.id === ID.BEAVER ? 'Mammalia'
      : s.id === ID.MAP_TURTLE ? 'Reptilia'
        : 'Aves']));

/**
 * Mirrors species.js DOM_OVERRIDES: [a, b, P(a displaces b)]. The eagle pirates the osprey's catch (survey §3.3 "[mem]", eagle piracy of ospreys is in
 * RESEARCH §18.6 still to read), so it wins a contested perch or fish: illustrative.
 */
export const DOM_OVERRIDES = [[ID.EAGLE, ID.OSPREY, 0.85]];

/** Mirrors species.js CITATIONS entries for this roster. */
export const CITATIONS = {
  [ID.EMERALD_SHINER]: 'RESEARCH §18.2, §18.5 (cyprinid, alarm cue family-level, Pfeiffer 1977 abs; blacknose shiner cue avoided by conspecifics, Wisenden 2023); mass illustrative',
  [ID.SPOTFIN_SHINER]: 'RESEARCH §18.2, §18.5 (cyprinid; as emerald shiner); mass illustrative',
  [ID.BLUNTNOSE_MINNOW]: 'RESEARCH §18.2 (congener of the fathead minnow: threshold 1 cm2 per 58,000 L, Lawrence & Smith 1989 via Wisenden 2008; active space 2-8 m, Wisenden 2008; active 3 h not 6 h, Wisenden 2009; assumption: bluntnose = fathead); mass illustrative',
  [ID.GIZZARD_SHAD]: 'RESEARCH §18.5 (clupeid; probably no alarm cue, mem, check; common eagle prey, Mersmann 1989 abs); mass illustrative',
  [ID.WHITE_SUCKER]: 'RESEARCH §18.2 (catostomid cue; cyprinids respond less to it, Pfeiffer 1963 abs); mass illustrative',
  [ID.CHANNEL_CATFISH]: 'RESEARCH §18.2 (responds to conspecific skin extract, Brown 2003 abs); mass illustrative',
  [ID.BLUEGILL]: 'RESEARCH §18.2 (centrarchid: own cue; unfamiliar minnow cue ignored, Wisenden 2023; learned recognition Pollock 2003, Chivers 2002); mass illustrative',
  [ID.YELLOW_PERCH]: 'RESEARCH §18.2 (percid; Chivers 2002 learned recognition delayed perch attacks); mass illustrative',
  [ID.JOHNNY_DARTER]: 'RESEARCH §18.2 (johnny darter responds to darter cue, logperch does not, Haney 2001 abs); mass illustrative',
  [ID.PIKE]: 'RESEARCH §18.2 (drawn to minnow cue: 7 strikes against 1, Wisenden & Thiel 2002; pike attraction Mathis 1995 abs); mass illustrative',
  [ID.BASS]: 'RESEARCH §18.2 (present at the Wisenden & Thiel 2002 lures; attraction plausible, survey mem check); mass illustrative',
  [ID.WALLEYE]: 'survey §3.2 (wing dams and channel border; alarm reaction to conspecific cue, Wisenden 2015 FT); mass illustrative',
  [ID.GAR]: 'survey §3.2 (surface ambusher; no alarm data, gap); mass illustrative',
  [ID.EAGLE]: 'RESEARCH §18.4 (boat flush distance mean 131.2 m, Smith 1988 abs; eats fish and waterfowl, Mersmann 1989 abs); mass, role illustrative',
  [ID.OSPREY]: 'survey §3.3 (fish hunter; eagle piracy mem, no UMR success rate found); mass illustrative',
  [ID.HERON]: 'RESEARCH §18.4 (wading-bird colony set-backs about 100 m, Rodgers & Smith 1995 abs); call level illustrative',
  [ID.CORMORANT]: 'survey §3.3 (no alarm call or flush distance read, gap); call level, mass illustrative',
  [ID.WOOD_DUCK]: 'RESEARCH §18.4 (waterbird flush distance 145 +/- 92 m, Mayer 2019 abs, not wood duck); flush call mem, check; levels illustrative',
  [ID.BEAVER]: 'RESEARCH §18.4 (tail slap described as alarm, no response-radius study; Rosell 2022 abs; Kile 1996 abs; dives at birds\' take-off and alarm calls, Merzlikin 2019 abs); slap levels and the SLAP_WATER_M radius illustrative',
  [ID.MAP_TURTLE]: 'RESEARCH §18.4 (boat disturbance 0.15-1.23 per hour, Jain-Schlaepfer 2016 abs); basking cascade is field natural history, illustrative',
  'D:river': 'RESEARCH §18.2, §18.4, §18.5 directions (fish predators drawn to the cue and take small fish; eagle takes shad and waterfowl); every magnitude illustrative; the mink is absent',
  'R:river': 'RESEARCH §18.4 (Merzlikin 2019 abs: beavers dive at the take-off wing noise and alarm screams of birds); no eavesdropping data otherwise; every override is a hypothesis',
  'DOM': 'eagle over osprey: piracy mem, illustrative (RESEARCH §18.6 to read)',
  masses: 'typical adult masses, rounded; no source in RESEARCH §18 (illustrative)',
};

// Sanity: every id is rostered exactly once (checked again by the tests).
if (SPECIES.length !== IDS.length) throw new Error('river species: roster does not match ids.js');
