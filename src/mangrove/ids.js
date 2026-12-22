// Tropical mangrove delta biome: the shared ids, media, habitats, tide, layout and contract every src/mangrove module agrees on
// (docs/MANGROVE-PLAN.md). Owned by the lead; workers import, never edit. Pure data and tiny pure helpers, no imports, so any module can
// use it without a cycle. Values are illustrative unless RESEARCH §20 is cited. The site is synthetic (a north Queensland mudflat-and-
// mangrove delta of the type where the fiddler-crab vision work was done; no real coordinates).

/** Species ids (kebab-case, never overlapping the other biomes' ids). Roster: MANGROVE-PLAN §4. */
export const ID = Object.freeze({
  // Prey of the open flat: distance-blind visual escapers with burrows
  FIDDLER: 'orange-fiddler-crab', // Gelasimus vomeris: the Hemmi/Zeil/Smolka study animal; burrow-centred, flees home on visual cues
  SAND_FIDDLER: 'sand-fiddler-crab', // Austruca sp. (sand-flat fiddler; species to confirm in RESEARCH §20): smaller, denser colonies
  SOLDIER_CRAB: 'soldier-crab', // Mictyris longicarpus: wandering herds, no fixed burrow; corkscrews into the sand in place
  MUDSKIPPER: 'mudskipper', // Periophthalmus sp.: amphibious goby; skips to a water-filled burrow or pool
  // Prey of the forest and the water
  TREE_CRAB: 'mangrove-tree-crab', // sesarmid (Parasesarma / Episesarma): climbs roots and trunks; flees up or into root tangles
  MULLET: 'juvenile-mullet', // Mugilidae juveniles: enter the flooded forest on the flood as a refuge from large fish
  // Harmless to crabs, but large and overhead: the false alarms the crabs must learn to ignore
  PELICAN: 'australian-pelican', // Pelecanus conspicillatus: large, slow, often high; eats fish, not crabs
  // Low-tide hunters (on the exposed flat or from the fringe)
  TERN: 'gull-billed-tern', // Gelochelidon nilotica: low, fast aerial hawker of crabs: the hardest stimulus for a distance-blind crab
  WHIMBREL: 'whimbrel', // Numenius phaeopus: walks the flat and probes or snatches crabs at the burrow mouth
  EGRET: 'eastern-great-egret', // Ardea alba modesta: stalks the creek edge and the shallows
  HERON: 'striated-heron', // Butorides striata: crouches at the mangrove edge, ambushes mudskippers and crabs
  KINGFISHER: 'collared-kingfisher', // Todiramphus chloris: perch-and-pounce from mangrove branches onto the flat
  KITE: 'brahminy-kite', // Haliastur indus: soars over the flat and creek; takes fish at the surface and scavenges; ignores fiddler crabs (Smolka 2011)
  SEA_EAGLE: 'white-bellied-sea-eagle', // Haliaeetus leucogaster: high patrols; fish and birds at the surface
  WATER_RAT: 'rakali', // Hydromys chrysogaster: amphibious rodent, hunts crabs along creek banks at the water edge
  // High-tide hunters (in the water over the flooded flat, creeks and forest floor)
  MUD_CRAB: 'giant-mud-crab', // Scylla serrata: forages over the flooded flat and digs out burrowed crabs
  TOADFISH: 'toadfish', // Tetraodontidae (estuarine toadfish): arrive within minutes of the flood and eat burrowless crabs (Warren 1990 analogue)
  JACK: 'mangrove-jack', // Lutjanus argentimaculatus: ambushes from root tangles and snags at high tide
  BARRAMUNDI: 'barramundi', // Lates calcarifer: creek and flooded-edge predator of mullet and crabs
  CROCODILE: 'saltwater-crocodile', // Crocodylus porosus: ambush at the creek edge; takes wading birds, water rats and large fish
});

/** All ids in roster order. */
export const IDS = Object.freeze(Object.values(ID));

/** Where an animal may be at a given water depth (the tide moves the line every minute; hooks.js blocked() uses canBeAt). */
export const Medium = Object.freeze({
  FLAT: 'flat', // crabs and mudskippers: exposed mud (or water no deeper than WET_DEPTH_M); when flooded they are in the burrow
  WATER: 'water', // fish and the mud crab: only where water is at least SWIM_DEPTH_M deep
  AIR: 'air', // fliers: anywhere in flight; perch in mangroves or on the flat
  WADER: 'wader', // egret, heron, whimbrel: land or water no deeper than WADE_DEPTH_M
  CLIMBER: 'climber', // tree crab: forest floor and roots; climbs above the water
  AMPHIBIOUS: 'amphibious', // rakali, crocodile: water or land
});

export const MEDIUM_OF = Object.freeze({
  [ID.FIDDLER]: Medium.FLAT, [ID.SAND_FIDDLER]: Medium.FLAT, [ID.SOLDIER_CRAB]: Medium.FLAT, [ID.MUDSKIPPER]: Medium.FLAT,
  [ID.TREE_CRAB]: Medium.CLIMBER, [ID.MULLET]: Medium.WATER,
  [ID.PELICAN]: Medium.AIR, [ID.TERN]: Medium.AIR, [ID.KINGFISHER]: Medium.AIR, [ID.KITE]: Medium.AIR, [ID.SEA_EAGLE]: Medium.AIR,
  [ID.WHIMBREL]: Medium.WADER, [ID.EGRET]: Medium.WADER, [ID.HERON]: Medium.WADER,
  [ID.WATER_RAT]: Medium.AMPHIBIOUS, [ID.CROCODILE]: Medium.AMPHIBIOUS,
  [ID.MUD_CRAB]: Medium.WATER, [ID.TOADFISH]: Medium.WATER, [ID.JACK]: Medium.WATER, [ID.BARRAMUNDI]: Medium.WATER,
});

export const SWIM_DEPTH_M = 0.15; // illustrative: fish and mud crabs enter water at least this deep (toadfish come in on the first flood)
export const WADE_DEPTH_M = 0.35; // illustrative: egrets wade to about this depth; whimbrel and heron shallower in practice
export const WET_DEPTH_M = 0.02; // illustrative: a crab's patch counts as flooded above this depth (it plugs its burrow and goes down)
/** True when an animal of `medium` may stand or swim at a point with water depth `depthM` (0 or negative on exposed ground). */
export function canBeAt(medium, depthM) {
  if (medium === Medium.WATER) return depthM >= SWIM_DEPTH_M;
  if (medium === Medium.WADER) return depthM <= WADE_DEPTH_M;
  if (medium === Medium.FLAT) return depthM <= WET_DEPTH_M; // above it the crab is down its plugged burrow, not on the surface
  return true; // AIR, CLIMBER (climbs above the water), AMPHIBIOUS
}

/** Guilds by tide phase (the regime swap at the heart of the biome). */
export const LOW_TIDE_HUNTERS = Object.freeze([ID.TERN, ID.WHIMBREL, ID.EGRET, ID.HERON, ID.KINGFISHER, ID.WATER_RAT]);
export const HIGH_TIDE_HUNTERS = Object.freeze([ID.MUD_CRAB, ID.TOADFISH, ID.JACK, ID.BARRAMUNDI]);
export const EDGE_HUNTERS = Object.freeze([ID.CROCODILE, ID.EGRET, ID.HERON, ID.WATER_RAT]); // work the moving water line at any phase
export const AERIAL = Object.freeze([ID.PELICAN, ID.TERN, ID.KINGFISHER, ID.KITE, ID.SEA_EAGLE]);
/** Overhead animals that never take crabs: crabs respond to them at first and habituate (stimulus-specific habituation, RESEARCH §20). */
// Kites are in: Smolka 2011 (RESEARCH §20.1) found kites draw 43% of home runs although fiddler crabs are 'not part of their diet'.
export const HARMLESS_TO_CRABS = Object.freeze([ID.PELICAN, ID.SEA_EAGLE, ID.KITE]);
/** Distance-blind visual escapers: they judge threat by retinal cues (elevation above the horizon, angular size and speed), not range. */
export const VISUAL_ESCAPERS = Object.freeze([ID.FIDDLER, ID.SAND_FIDDLER, ID.SOLDIER_CRAB, ID.MUDSKIPPER]);
/** Burrow owners: run home and stop at the mouth or go down (the multi-stage escape). Soldier crabs dig in where they stand instead. */
export const BURROW_OWNERS = Object.freeze([ID.FIDDLER, ID.SAND_FIDDLER, ID.MUDSKIPPER]);

/** Stages of a crab's escape (vision.js `escapeStage` returns one; poses and the 2-D map draw them). */
export const Stage = Object.freeze({
  NONE: 'none', // foraging
  FREEZE: 'freeze', // stops feeding, eyes up
  HOME: 'home', // runs to the burrow
  MOUTH: 'mouth', // waits at the burrow mouth (most runs end here)
  DOWN: 'down', // descends into the burrow (stays down for a while)
});

/** Habitats, seaward to landward, plus the creeks. */
export const Habitat = Object.freeze({
  BAY: 'bay', // subtidal water off the flat's seaward edge
  SANDFLAT: 'sandflat', // low intertidal sand: soldier crabs, sand fiddlers
  MUDFLAT: 'mudflat', // mid intertidal mud: orange fiddlers, mudskippers; the open stage for the vision mechanism
  FRINGE: 'avicennia-fringe', // seaward grey-mangrove fringe with pneumatophores
  FOREST: 'rhizophora-forest', // stilt-rooted forest along creeks; tree crabs, jacks in the roots at high tide
  BACK: 'ceriops-back', // low landward mangroves, flooded only on big tides
  SALTPAN: 'saltpan', // bare landward pan, flooded by spring tides only
  CREEK: 'creek', // tidal creek channels (always some water at the bottom)
});

/** The 2 km frame, centred on 0, like every biome. +y is seaward (north: the bay); -y is landward. Terrain builder owns shapes. */
export const FRAME_HALF_M = 1000;
export const LAYOUT = Object.freeze({
  // Bands by y (seaward edge of each band); elevation in m above the lowest astronomical tide (LAT) rises landward.
  BANDS: Object.freeze([
    // Placed against the Townsville tidal planes (RESEARCH §20.4: MLWS 0.83, MLWN 1.68, MSL 2.00, MHWN 2.32, MHWS 3.17 m above LAT; mangroves
    // from about +1 to +3.8 m): the sand flat exposes only on spring lows, the mudflat on every low, the forest floods on most highs, the back
    // mangroves on bigger tides and the salt pan only near springs. The band values themselves are illustrative.
    { habitat: Habitat.BAY, yFrom: 760, elev: -0.5 },
    { habitat: Habitat.SANDFLAT, yFrom: 520, elev: 1.0 },
    { habitat: Habitat.MUDFLAT, yFrom: 120, elev: 1.8 },
    { habitat: Habitat.FRINGE, yFrom: 20, elev: 2.1 },
    { habitat: Habitat.FOREST, yFrom: -380, elev: 2.4 },
    { habitat: Habitat.BACK, yFrom: -700, elev: 2.75 },
    { habitat: Habitat.SALTPAN, yFrom: -1000, elev: 3.05 },
  ]),
  // Main creek: enters from the bay, meanders landward and forks; x = x0 + amp sin(y / wave). Banks slope into a channel bed at bedElev.
  CREEK: Object.freeze({ x0: 160, amp: 120, wave: 260, halfMouth: 45, halfHead: 8, bedElev: -0.3, yHead: -760 }),
  FORK: Object.freeze({ fromY: -120, x0: -320, amp: 90, wave: 200, half: 10, yHead: -650 }), // western branch (illustrative)
  // Fiddler colonies on the mudflat next to the fringe and creek banks (burrow spacing illustrative until RESEARCH §20).
  COLONIES: Object.freeze([
    { id: 'east-bank', cx: 340, cy: 260, r: 160 },
    { id: 'west-flat', cx: -380, cy: 300, r: 200 },
    { id: 'sand-herd', cx: -60, cy: 620, r: 220 }, // soldier crab herds and sand fiddlers
  ]),
});
export const creekCenterX = (y) => LAYOUT.CREEK.x0 + LAYOUT.CREEK.amp * Math.sin(y / LAYOUT.CREEK.wave);
export const forkCenterX = (y) => LAYOUT.FORK.x0 + LAYOUT.FORK.amp * Math.sin(y / LAYOUT.FORK.wave);

/** The tide (tide.js owns the curve). Semidiurnal with a spring-neap cycle; heights in m above LAT. Ranges from RESEARCH §20.4. */
export const TIDE = Object.freeze({
  PERIOD_H: 12.42, // principal lunar semidiurnal period (M2), a physical constant
  SPRING_NEAP_D: 14.77, // spring-neap cycle (days), a physical constant
  MEAN_M: 2.0, // Townsville MSL 2.00 m above LAT (MSQ 2024 tidal planes; RESEARCH §20.4)
  SPRING_RANGE_M: 2.34, // MHWS 3.17 - MLWS 0.83 (MSQ 2024; RESEARCH §20.4). Real tides are mixed with a diurnal inequality: not modelled
  NEAP_RANGE_M: 0.64, // MHWN 2.32 - MLWN 1.68 (MSQ 2024; RESEARCH §20.4)
  START_PHASE: 0.9, // illustrative: a run starts just after the ebb, in the low-water window (tide.js: p = 0 low, 0.5 high): the mudflat exposed (the bird phase); the flood follows
  START_SPRING: 0.5, // 0 = neap, 1 = spring; a setting in the UI, not advanced in a run
});
export const SIM_HOURS_PER_REAL_S = 1 / 60; // illustrative: one model hour per minute of run at speed 1 (as the desert); a tide cycle is ~12 min

/** Contract every module agrees on (who calls whom). Each line names the owner file; MANGROVE-PLAN §5 and §8b give the details.
 *  - tide.js (core, pure): `tideHeight(tH, spring)`, `tidePhase(tH)` -> 'flood'|'high'|'ebb'|'low', `depthAt(elevM, tH, spring)`,
 *    `exposedFraction(...)`, `guildActive(sp, depthM, phase)`.
 *  - vision.js (core, pure): distance-blind detection. `retinal(prey, predator)` -> {elevDeg, sizeDeg, speedDegS}; `threat(ret, sp)` ->
 *    0..1; `respondP(threat, habit)`; `escapeStage(threat, dHomeM, stage)`; a counterfactual `distanceAware` rule behind a toggle.
 *  - habituation.js (core, pure): per crab, per stimulus key (species x approach-direction sector): `habituate(h, key, now)`,
 *    `recover(h, now)`, `factor(h, key)`; specificity: a new key starts fresh.
 *  - contagion.js (core, pure): neighbour flight as a visual cue: `neighbourCue(prey, fleeingNeighbours)` -> 0..1 (range in body lengths).
 *  - species.js / tables.js / terrain.js: roster, guild tables, sampler (elev, habitat, depth via tide), burrows and spawns.
 *  - hooks.js / wire.js: wire the above into sim.js through guarded TIDAL branches.
 */
