// Upper Mississippi River biome: the shared ids, media, habitats, layout and contract every src/river module agrees on (docs/RIVER-PLAN.md).
// Owned by the lead; workers import, never edit. Pure data and tiny pure helpers, no imports, so any module can use it without a cycle.
// Values are illustrative unless RESEARCH §18 is cited.

/** Species ids (kebab-case, never overlapping the other biomes' ids). Roster from RIVER-PLAN §4 (release one). */
export const ID = Object.freeze({
  EMERALD_SHINER: 'emerald-shiner', // Notropis atherinoides: schooling cyprinid, main channel and border; cue sender and receiver (§18.2)
  SPOTFIN_SHINER: 'spotfin-shiner', // Cyprinella spiloptera: cyprinid, border and side channel
  BLUNTNOSE_MINNOW: 'bluntnose-minnow', // Pimephales notatus: backwater and marsh edge; congener of the fathead minnow used in most cue work
  GIZZARD_SHAD: 'gizzard-shad', // Dorosoma cepedianum: clupeid school; probably no alarm cue (§18.5, check); eagle prey
  WHITE_SUCKER: 'white-sucker', // Catostomus commersonii: benthic catostomid, side channel; cue sender (Pfeiffer 1963)
  CHANNEL_CATFISH: 'channel-catfish', // Ictalurus punctatus (juvenile): benthic, responds to conspecific cue (Brown 2003)
  BLUEGILL: 'bluegill', // Lepomis macrochirus: backwater weedbeds; responds to its own cue, others only if learned (Wisenden 2023)
  YELLOW_PERCH: 'yellow-perch', // Perca flavescens: backwater and side channel
  JOHNNY_DARTER: 'johnny-darter', // Etheostoma nigrum: benthic on sand borders; responds to darter cues (Haney 2001)
  PIKE: 'northern-pike', // Esox lucius: ambush predator at the backwater weed edge; attracted to minnow cue (Mathis 1995)
  BASS: 'largemouth-bass', // Micropterus salmoides: backwater structure
  WALLEYE: 'walleye', // Sander vitreus: wing dams and channel border
  GAR: 'longnose-gar', // Lepisosteus osseus: surface ambusher, backwater and side channel
  EAGLE: 'bald-eagle', // Haliaeetus leucocephalus: takes fish near the surface and waterfowl; perches in floodplain trees
  OSPREY: 'osprey', // Pandion haliaetus: plunge-dives for fish
  HERON: 'great-blue-heron', // Ardea herodias: wades the shallows and stabs fish
  CORMORANT: 'double-crested-cormorant', // Nannopterum auritum: pursuit diver on the channel border
  WOOD_DUCK: 'wood-duck', // Aix sponsa: backwater and forest edge; alarm caller
  BEAVER: 'american-beaver', // Castor canadensis: tail-slap alarm heard in air and water
  MAP_TURTLE: 'northern-map-turtle', // Graptemys geographica: basks on snags, dives on alarm
});

/** All ids in roster order. */
export const IDS = Object.freeze(Object.values(ID));

/** Where an animal may be (sim.js blocked() and spawns use this; see MEDIUM_OF and canBeAt below). */
export const Medium = Object.freeze({
  WATER: 'water', // fish: only where the water is at least FISH_MIN_DEPTH_M deep
  AIR: 'air', // fliers: anywhere in flight; perch on land (trees, snags, banks)
  WADER: 'wader', // the heron: land, or water no deeper than WADE_DEPTH_M
  AMPHIBIOUS: 'amphibious', // beaver, turtle, duck, cormorant: water or land (the duck and cormorant also fly)
});

export const MEDIUM_OF = Object.freeze({
  [ID.EMERALD_SHINER]: Medium.WATER, [ID.SPOTFIN_SHINER]: Medium.WATER, [ID.BLUNTNOSE_MINNOW]: Medium.WATER, [ID.GIZZARD_SHAD]: Medium.WATER,
  [ID.WHITE_SUCKER]: Medium.WATER, [ID.CHANNEL_CATFISH]: Medium.WATER, [ID.BLUEGILL]: Medium.WATER, [ID.YELLOW_PERCH]: Medium.WATER,
  [ID.JOHNNY_DARTER]: Medium.WATER, [ID.PIKE]: Medium.WATER, [ID.BASS]: Medium.WATER, [ID.WALLEYE]: Medium.WATER, [ID.GAR]: Medium.WATER,
  [ID.EAGLE]: Medium.AIR, [ID.OSPREY]: Medium.AIR, [ID.HERON]: Medium.WADER,
  [ID.CORMORANT]: Medium.AMPHIBIOUS, [ID.WOOD_DUCK]: Medium.AMPHIBIOUS, [ID.BEAVER]: Medium.AMPHIBIOUS, [ID.MAP_TURTLE]: Medium.AMPHIBIOUS,
});

export const FISH_MIN_DEPTH_M = 0.3; // illustrative: fish stay where the water is at least this deep
export const WADE_DEPTH_M = 0.5; // illustrative: a great blue heron wades to about this depth
/** True when an animal of `medium` may stand or swim at a point with water depth `depthM` (0 on land). Fliers in the air are never blocked. */
export function canBeAt(medium, depthM) {
  if (medium === Medium.WATER) return depthM >= FISH_MIN_DEPTH_M;
  if (medium === Medium.WADER) return depthM <= WADE_DEPTH_M;
  return true; // AIR (perching or flying) and AMPHIBIOUS
}

/** Ostariophysan fishes: they carry the alarm cue in their skin and release it when injured (RESEARCH §18.2). */
export const CUE_SENDERS = Object.freeze([ID.EMERALD_SHINER, ID.SPOTFIN_SHINER, ID.BLUNTNOSE_MINNOW, ID.WHITE_SUCKER, ID.CHANNEL_CATFISH]);
/** Fish that respond to some alarm cue (their own and related or learned ones; tables.js CUE_R says whose). */
export const CUE_RECEIVERS = Object.freeze([...CUE_SENDERS, ID.BLUEGILL, ID.YELLOW_PERCH, ID.JOHNNY_DARTER]);
/** Fish predators drawn to the alarm cue, which swim up the streak toward its source (Mathis 1995; Wisenden & Thiel 2002). */
export const CUE_ATTRACTED = Object.freeze([ID.PIKE, ID.BASS, ID.WALLEYE]);
/** Fish predators (all hunt in the water). */
export const FISH_PREDATORS = Object.freeze([ID.PIKE, ID.BASS, ID.WALLEYE, ID.GAR]);
/** Predators that hunt fish from above the water: the cue cannot warn of them; fish detect them by sight near the surface. */
export const AERIAL_FISHERS = Object.freeze([ID.EAGLE, ID.OSPREY, ID.HERON, ID.CORMORANT]);
/** Fish taxonomic family, for the recognition table (tables.js CUE_R; Pfeiffer 1963: responses weaker across families). */
export const FAMILY = Object.freeze({
  [ID.EMERALD_SHINER]: 'Cyprinidae', [ID.SPOTFIN_SHINER]: 'Cyprinidae', [ID.BLUNTNOSE_MINNOW]: 'Cyprinidae', [ID.GIZZARD_SHAD]: 'Clupeidae',
  [ID.WHITE_SUCKER]: 'Catostomidae', [ID.CHANNEL_CATFISH]: 'Ictaluridae', [ID.BLUEGILL]: 'Centrarchidae', [ID.YELLOW_PERCH]: 'Percidae',
  [ID.JOHNNY_DARTER]: 'Percidae', [ID.PIKE]: 'Esocidae', [ID.BASS]: 'Centrarchidae', [ID.WALLEYE]: 'Percidae', [ID.GAR]: 'Lepisosteidae',
});

/** Habitats (the long-term-monitoring strata, RESEARCH §18.1, plus land). */
export const Habitat = Object.freeze({
  MAIN: 'main-channel', // navigation channel: deep, fastest
  BORDER: 'channel-border', // the channel's shallower edges
  WING_DAM: 'wing-dam', // rock dikes off the east bank (the rock itself; the eddy behind is BORDER water with slack flow)
  SIDE: 'side-channel', // the western secondary channel
  BACKWATER: 'backwater', // the eastern lake: slack
  MARSH: 'marsh', // emergent fringe of the backwater: very shallow
  SAND: 'sand', // sandbars and island margins (dry land at normal stage)
  FOREST: 'forest', // floodplain forest on islands and banks
});

/**
 * Layout of the synthetic reach (RIVER-PLAN §4), in frame metres (x east, y north; the frame is [-1000, 1000]^2). North up; the river flows
 * SOUTH (toward -y). The modelled reach is the central mile of the main channel (|y| <= 805 m). All illustrative.
 */
export const LAYOUT = Object.freeze({
  FLOW_DIR: Object.freeze([0, -1]), // unit vector of the downstream direction
  REACH_HALF_M: 805, // the central mile: y in [-805, 805]
  MAIN: Object.freeze({ amp: 60, wave: 700, half: 150, border: 40, depth: [3, 6], borderDepth: [1, 3] }), // centre x = amp * sin(y / wave); bank at |x - xc| = half
  SIDE: Object.freeze({ x0: -430, amp: 30, wave: 400, half: 25, depth: [1, 2] }), // centre x = x0 + amp * sin(y / wave)
  ISLAND_SAND_M: 15, // sand margin on island and bank edges
  BACKWATER: Object.freeze({ x: 560, y: 150, r: 200, marsh: 25, depth: [0.5, 1.5], inlet: Object.freeze({ y: 380, half: 10, depth: 1 }) }), // inlet cut from the east bank to the lake
  WING_DAMS: Object.freeze([ // from the east bank into the channel, angled slightly upstream; rock crest just under the surface at normal stage
    Object.freeze({ y: 450, len: 90, half: 3, angleRad: 0.25 }),
    Object.freeze({ y: 0, len: 90, half: 3, angleRad: 0.25 }),
    Object.freeze({ y: -450, len: 90, half: 3, angleRad: 0.25 }),
  ]),
  WATER_SURFACE_M: 180, // water-surface elevation at normal stage (a navigation pool is near-flat over a mile)
});
/** Main-channel centre x at northing y. */
export const mainCenterX = (y) => LAYOUT.MAIN.amp * Math.sin(y / LAYOUT.MAIN.wave);
/**
 * Main-channel half-width (m) at y (1.15.8): it narrows and widens along the reach (about 120-180 m, mean LAYOUT.MAIN.half) as an Upper
 * Mississippi channel does between bars and bends, so the reach does not read as a canal. Illustrative; the depth profile follows it.
 */
export const mainHalf = (y) => LAYOUT.MAIN.half * (1 + 0.15 * Math.sin(y / 260 + 0.7) + 0.06 * Math.sin(y / 97 + 2.1));
/** Side-channel centre x at northing y. */
export const sideCenterX = (y) => LAYOUT.SIDE.x0 + LAYOUT.SIDE.amp * Math.sin(y / LAYOUT.SIDE.wave);

/**
 * Contract between the river modules (lead, 2026-11-18):
 * - terrain.js sample(x, y) returns the plains contract fields { dtm, veg, cover, ... } with dtm = the BED elevation under water and the ground
 *   elevation on land, plus { habitat, depth } where depth = max(0, LAYOUT.WATER_SURFACE_M - dtm) (0 on land) and cover = Cover.WATER where
 *   depth > 0. It also exports allFeatures(), spawnAll(seed), pools() (none: every animal is next to water), SCRIPT.
 * - Heights: a.alt is metres above the local dtm (the bed under water), as on the reef. A fish has 0 < alt < depth; a surface swimmer
 *   (duck, beaver, turtle) has alt = depth; a flier over water has alt > depth. FLY_ALT and PERCH_ALT below are above the WATER SURFACE
 *   or the ground, and hooks add depth where needed.
 * - flow.js velocity(x, y, stage) -> { vx, vy, kx, ky } (m/s and m^2/s); plume.js is the cue model (RIVER-PLAN §5); hooks.js wires both.
 * - Fish alarm cue is its own channel (no fear.js sound path): hooks.js raises fear from plume concentration x CUE_R. Calls in air use the
 *   plains sound model; the beaver slap is heard in air and, within SLAP_WATER_M, by fish.
 */
export const CUE_CHANNEL = 'river-cue';
export const SLAP_WATER_M = 20; // illustrative: a tail slap reaches fish within this distance underwater

/** Swim height above the bed as a fraction of the local depth [low, high]; benthic fish keep near 0. Illustrative. */
export const SWIM_FRAC = Object.freeze({
  [ID.EMERALD_SHINER]: [0.6, 0.95], [ID.SPOTFIN_SHINER]: [0.4, 0.8], [ID.BLUNTNOSE_MINNOW]: [0.2, 0.6], [ID.GIZZARD_SHAD]: [0.5, 0.9],
  [ID.WHITE_SUCKER]: [0.02, 0.15], [ID.CHANNEL_CATFISH]: [0.02, 0.15], [ID.BLUEGILL]: [0.3, 0.7], [ID.YELLOW_PERCH]: [0.15, 0.5],
  [ID.JOHNNY_DARTER]: [0, 0.05], [ID.PIKE]: [0.3, 0.7], [ID.BASS]: [0.3, 0.7], [ID.WALLEYE]: [0.1, 0.4], [ID.GAR]: [0.8, 0.98],
});
/** Flight height while hunting or travelling [low, high], metres above the water surface or ground. Illustrative. */
export const FLY_ALT = Object.freeze({ [ID.EAGLE]: [15, 60], [ID.OSPREY]: [10, 30], [ID.HERON]: [5, 20], [ID.CORMORANT]: [3, 15], [ID.WOOD_DUCK]: [3, 20] });
/** Perch height above ground (trees and snags). Illustrative. */
export const PERCH_ALT = Object.freeze({ [ID.EAGLE]: [12, 25], [ID.OSPREY]: [10, 20], [ID.HERON]: [0, 0], [ID.CORMORANT]: [1, 6], [ID.WOOD_DUCK]: [0, 8] });
