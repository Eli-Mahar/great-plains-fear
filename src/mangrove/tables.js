// Mangrove delta biome: per-species tables merged into the plains tables (the ids never overlap), plus the biome-only rule tables. Pure data, no imports
// beyond contracts.js and ids.js, so biome.js, sim.js, behave.js, ecology.js and look.js can import it without a cycle. Same export shape as
// src/desert/tables.js and src/river/tables.js. Every value is illustrative unless a citation is named (the evidence gate, RESEARCH §20, is pending).
//
// GUILD NAMES: ecology.js merges every biome's ATTACK_SUCCESS and REFUGE_SAFETY rows unconditionally, so every guild name here is NEW and prefixed
// 'tidal-' (the river and reef already own 'wader', 'lurker', 'chaser', 'ambusher', 'diver', 'plunger'): tidal-hawker (tern, kite), tidal-wader (whimbrel,
// egret, heron), tidal-pouncer (kingfisher), tidal-edge (rakali), tidal-crabber (mud crab: digs out burrows), tidal-nipper (toadfish), tidal-lurker (jack),
// tidal-chaser (barramundi), tidal-ambusher (crocodile), tidal-scooper (pelican), tidal-snatcher (sea eagle).
// Refuge kinds reuse the shared names: 'burrow' = the crab's burrow, 'tree' = a trunk or branch, 'shrub' = a root tangle, 'flight' = a dash, a skip or a
// take-off, 'herd' = a herd or shoal.
// Tables omitted on purpose: THIRSTY is empty (tidal water is everywhere; no pool visits); the tide, vision, habituation and contagion rules are the core
// modules (tide.js, vision.js, habituation.js, contagion.js), not tables here.

import { Cover } from '../contracts.js';
import { ID } from './ids.js';

/** Mirrors sim.js SPEEDS: id -> [forage, travel, flee] m/s. Illustrative unless noted. */
export const SPEEDS = Object.freeze({
  [ID.FIDDLER]: [0.05, 0.2, 0.45], // illustrative: a sprint of about 0.3-0.5 m/s [from memory, check]
  [ID.SAND_FIDDLER]: [0.05, 0.2, 0.4], // illustrative
  [ID.SOLDIER_CRAB]: [0.1, 0.25, 0.5], // illustrative: herds march forward
  [ID.MUDSKIPPER]: [0.1, 0.3, 1.2], // illustrative: skips fast over the mud
  [ID.TREE_CRAB]: [0.05, 0.2, 0.6], // illustrative: runs up a root
  [ID.MULLET]: [0.2, 0.6, 1.5], // illustrative: ~10 cm juveniles
  [ID.PELICAN]: [2, 10, 12], // illustrative: cruising flight
  [ID.TERN]: [1.5, 6, 3.5], // illustrative: the chase value is the approach speed, about 3 m/s (Smolka 2011 [agent-read]; [RESEARCH §20 pending])
  [ID.WHIMBREL]: [0.4, 1.2, 10], // illustrative: walks slowly, flies off at about 10 m/s
  [ID.EGRET]: [0.3, 1.0, 9], // illustrative
  [ID.HERON]: [0.2, 0.8, 8], // illustrative
  [ID.KINGFISHER]: [0.5, 8, 12], // illustrative: a short pounce flight
  [ID.KITE]: [1, 10, 14], // illustrative
  [ID.SEA_EAGLE]: [1, 12, 16], // illustrative
  [ID.WATER_RAT]: [0.4, 1.5, 3.5], // illustrative
  [ID.MUD_CRAB]: [0.2, 0.5, 1.2], // illustrative
  [ID.TOADFISH]: [0.2, 0.6, 2], // illustrative
  [ID.JACK]: [0.3, 1.0, 5], // illustrative: an ambush burst
  [ID.BARRAMUNDI]: [0.4, 1.2, 6], // illustrative
  [ID.CROCODILE]: [0.2, 0.8, 5], // illustrative: a lunge, not a chase
});

/** Mirrors sim.js THIRSTY: EMPTY on purpose (tidal water is everywhere; nobody walks to a pool). terrain.js pools() returns one dummy dry pool as the river does. */
export const THIRSTY = Object.freeze({});

/** Movement classes added to behave.js MOVE (turn: [cruising, sprinting] rad/s; acc, dec m/s^2). All illustrative. New names only. */
export const MOVE = Object.freeze({
  mangroveCrab: { turn: [4, 9], acc: 3, dec: 8 }, // illustrative: a crab sidesteps and stops dead
  mangroveSkipper: { turn: [5, 10], acc: 5, dec: 8 }, // illustrative: a mudskipper
  mangroveShoal: { turn: [5, 12], acc: 4, dec: 6 }, // illustrative: juvenile mullet (the plains small-fish profile)
  mangroveWader: { turn: [2, 4], acc: 2, dec: 4 }, // illustrative: whimbrel, egret and heron stepping
  mangroveHawker: { turn: [1.5, 3], acc: 3, dec: 4 }, // illustrative: a tern turning low over the flat
  mangroveSoarer: { turn: [0.8, 1.6], acc: 2.5, dec: 3 }, // illustrative: the plains 'raptor' profile (kite, sea eagle, pelican)
  mangrovePouncer: { turn: [3, 6], acc: 4, dec: 6 }, // illustrative: kingfisher
  mangroveRodent: { turn: [3, 6], acc: 3, dec: 5 }, // illustrative: rakali
  mangroveCrabber: { turn: [2, 4], acc: 1.5, dec: 4 }, // illustrative: mud crab
  mangroveFish: { turn: [2.5, 6], acc: 4, dec: 5 }, // illustrative: toadfish, jack, barramundi
  mangroveCroc: { turn: [1.5, 3], acc: 2, dec: 3 }, // illustrative: a crocodile turns slowly
});

/** Mirrors behave.js CLASS_OF. */
export const MOVE_CLASS = Object.freeze({
  [ID.FIDDLER]: 'mangroveCrab', [ID.SAND_FIDDLER]: 'mangroveCrab', [ID.SOLDIER_CRAB]: 'mangroveCrab', [ID.TREE_CRAB]: 'mangroveCrab',
  [ID.MUDSKIPPER]: 'mangroveSkipper', [ID.MULLET]: 'mangroveShoal',
  [ID.WHIMBREL]: 'mangroveWader', [ID.EGRET]: 'mangroveWader', [ID.HERON]: 'mangroveWader',
  [ID.TERN]: 'mangroveHawker', [ID.PELICAN]: 'mangroveSoarer', [ID.KITE]: 'mangroveSoarer', [ID.SEA_EAGLE]: 'mangroveSoarer',
  [ID.KINGFISHER]: 'mangrovePouncer', [ID.WATER_RAT]: 'mangroveRodent', [ID.MUD_CRAB]: 'mangroveCrabber',
  [ID.TOADFISH]: 'mangroveFish', [ID.JACK]: 'mangroveFish', [ID.BARRAMUNDI]: 'mangroveFish', [ID.CROCODILE]: 'mangroveCroc',
});

/** Mirrors behave.js HERD: soldier crab herds and mullet shoals (the only groups); numbers illustrative. */
export const HERD = Object.freeze({
  [ID.SOLDIER_CRAB]: { comfort: 3, sep: 0.3, coh: 0.8, align: 0.7, sepW: 1.2, catchUp: 0.5 }, // illustrative: a marching herd
  [ID.MULLET]: { comfort: 4, sep: 0.4, coh: 1.0, align: 0.8, sepW: 1.4, catchUp: 0.6 }, // illustrative: a tight juvenile shoal
});

/** Mirrors behave.js JINKS: small prey that dart on the way to cover. The crabs run straight home (vision.js), so only the skipper, the mullet and the tree crab; illustrative. */
export const JINKS = Object.freeze([ID.MUDSKIPPER, ID.MULLET, ID.TREE_CRAB]);

/** Mirrors behave.js BOUT: [[stepping s], [feeding s]]. All illustrative. */
export const BOUT = Object.freeze({
  [ID.FIDDLER]: [[0.5, 2], [3, 8]], // illustrative: a step, then a long feeding stint at the burrow
  [ID.SAND_FIDDLER]: [[0.5, 2], [3, 8]], // illustrative
  [ID.SOLDIER_CRAB]: [[2, 6], [2, 6]], // illustrative
  [ID.MUDSKIPPER]: [[1, 4], [2, 6]], // illustrative
  [ID.TREE_CRAB]: [[1, 4], [3, 9]], // illustrative
  [ID.MULLET]: [[1, 3], [1, 4]], // illustrative
  [ID.WHIMBREL]: [[4, 12], [1, 3]], // illustrative: steps and probes
  [ID.EGRET]: [[6, 20], [2, 6]], // illustrative: slow steps, then a still wait
  [ID.HERON]: [[6, 20], [2, 6]], // illustrative
  [ID.WATER_RAT]: [[3, 10], [2, 6]], // illustrative
  [ID.MUD_CRAB]: [[3, 10], [2, 6]], // illustrative
  [ID.TOADFISH]: [[1, 4], [1, 4]], // illustrative
});

/** Mirrors behave.js REST (wakeF must stay below sim.js SIM.ALERT_F 0.2). All illustrative. Crabs are not listed (they rest in the burrow, vision.js). */
export const REST = Object.freeze({
  [ID.MUDSKIPPER]: { every: [100, 300], dur: [20, 60], rise: 0.5, wakeF: 0.12, kind: 'loaf' },
  [ID.MULLET]: { every: [150, 400], dur: [20, 60], rise: 0.5, wakeF: 0.15, kind: 'loaf' },
  [ID.PELICAN]: { every: [200, 500], dur: [60, 160], rise: 0.3, wakeF: 0.15, kind: 'loaf' },
  [ID.TERN]: { every: [200, 500], dur: [30, 90], rise: 0.3, wakeF: 0.15, kind: 'loaf' },
  [ID.WHIMBREL]: { every: [150, 400], dur: [30, 90], rise: 0.4, wakeF: 0.12, kind: 'loaf' },
  [ID.EGRET]: { every: [150, 400], dur: [30, 100], rise: 0.4, wakeF: 0.12, kind: 'loaf' },
  [ID.HERON]: { every: [150, 400], dur: [30, 100], rise: 0.4, wakeF: 0.12, kind: 'loaf' },
  [ID.KINGFISHER]: { every: [200, 500], dur: [60, 160], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // a perched kingfisher sits between pounces
  [ID.KITE]: { every: [240, 600], dur: [60, 160], rise: 0.3, wakeF: 0.15, kind: 'loaf' },
  [ID.SEA_EAGLE]: { every: [240, 600], dur: [60, 160], rise: 0.3, wakeF: 0.15, kind: 'loaf' },
  [ID.WATER_RAT]: { every: [200, 500], dur: [40, 120], rise: 0.6, wakeF: 0.1, kind: 'curl' },
  [ID.MUD_CRAB]: { every: [150, 400], dur: [40, 120], rise: 0.5, wakeF: 0.12, kind: 'bed' },
  [ID.TOADFISH]: { every: [120, 320], dur: [30, 90], rise: 0.6, wakeF: 0.12, kind: 'bed' },
  [ID.JACK]: { every: [150, 400], dur: [90, 240], rise: 0.4, wakeF: 0.15, kind: 'loaf' }, // an ambusher lies in the roots
  [ID.BARRAMUNDI]: { every: [150, 400], dur: [60, 180], rise: 0.4, wakeF: 0.15, kind: 'loaf' },
  [ID.CROCODILE]: { every: [120, 320], dur: [120, 400], rise: 0.4, wakeF: 0.1, kind: 'loaf' }, // long basking and ambush spells
});

/**
 * Mirrors ecology.js GUILD (which hunting guild sets which refuges protect prey). New names only; see the header for the list. Who hunts whom is
 * species.js D_SPARSE (tern, whimbrel, kingfisher, kite, rakali, heron and egret take crabs and mudskippers; mud crab and toadfish take crabs, the toadfish
 * the burrowless; jack and barramundi take mullet, skippers and crabs in water; the crocodile takes egret, heron, whimbrel, rakali, barramundi, mullet).
 * The pelican (mullet only) and the sea eagle (fish at the surface) have no D to any crab, so they never hunt crabs.
 */
export const GUILD = Object.freeze({
  [ID.TERN]: 'tidal-hawker', [ID.KITE]: 'tidal-hawker',
  [ID.WHIMBREL]: 'tidal-wader', [ID.EGRET]: 'tidal-wader', [ID.HERON]: 'tidal-wader',
  [ID.KINGFISHER]: 'tidal-pouncer',
  [ID.WATER_RAT]: 'tidal-edge',
  [ID.MUD_CRAB]: 'tidal-crabber',
  [ID.TOADFISH]: 'tidal-nipper',
  [ID.JACK]: 'tidal-lurker',
  [ID.BARRAMUNDI]: 'tidal-chaser',
  [ID.CROCODILE]: 'tidal-ambusher',
  [ID.PELICAN]: 'tidal-scooper',
  [ID.SEA_EAGLE]: 'tidal-snatcher',
});

/** Mangrove additions to ecology.js ECO.ATTACK_SUCCESS (one capture attempt, before D and refuge terms). All illustrative. */
export const ATTACK_SUCCESS = Object.freeze({
  'tidal-hawker': 0.25, 'tidal-wader': 0.4, 'tidal-pouncer': 0.35, 'tidal-edge': 0.35, 'tidal-crabber': 0.4, 'tidal-nipper': 0.4,
  'tidal-lurker': 0.5, 'tidal-chaser': 0.4, 'tidal-ambusher': 0.5, 'tidal-scooper': 0.35, 'tidal-snatcher': 0.3,
});

/**
 * Per-species override of the guild value above (MAN-2). The gull-billed tern's capture success is 0.30 per capture attempt (Ribeiro et al. 2018
 * Waterbirds 41(1) p.70, full text read: mean 29.8%, SD 15.2, 95% CL 22.7-36.9, n = 20 terns, per attempt on fiddler crabs). The brahminy kite shares the
 * 'tidal-hawker' guild and keeps 0.25 (illustrative, no data). Read by ecology.js captureProbability when the caller passes the species id.
 */
export const ATTACK_SUCCESS_SPECIES = Object.freeze({ [ID.TERN]: 0.3 });

/**
 * Mangrove additions to ecology.js REFUGE_SAFETY, by refuge kind (probability prey in that refuge is safe from the guild). All illustrative.
 *  - burrow: a plugged or occupied burrow stops birds and fish (1); a whimbrel snatches at the mouth (0.85); the rakali digs a little (0.5); the mud crab digs
 *    burrowed crabs out (0.3); the toadfish takes burrowless crabs and is stopped by a burrow (0.9);
 *  - tree: a trunk or branch, safe from fish (1), a mud crab climbs a little (0.7), a kite can take from the branch (0.6);
 *  - shrub: a root tangle, the flooded-forest refuge of mullet and skippers: weak against the root-ambushing jack (0.4), against birds fairly good;
 *  - flight: a dash or skip: fast hawkers (0.5) and the barramundi (0.4) still catch it;
 *  - herd: a herd or shoal dilutes: lower against fish and scoopers (0.5-0.6).
 */
export const REFUGE_SAFETY = Object.freeze({
  burrow: { 'tidal-hawker': 1, 'tidal-wader': 0.85, 'tidal-pouncer': 1, 'tidal-edge': 0.5, 'tidal-crabber': 0.3, 'tidal-nipper': 0.9, 'tidal-lurker': 1, 'tidal-chaser': 1, 'tidal-ambusher': 1, 'tidal-scooper': 1, 'tidal-snatcher': 1 },
  tree: { 'tidal-hawker': 0.6, 'tidal-wader': 0.8, 'tidal-pouncer': 0.5, 'tidal-edge': 0.6, 'tidal-crabber': 0.7, 'tidal-nipper': 1, 'tidal-lurker': 1, 'tidal-chaser': 1, 'tidal-ambusher': 0.9, 'tidal-scooper': 1, 'tidal-snatcher': 1 },
  shrub: { 'tidal-hawker': 0.8, 'tidal-wader': 0.6, 'tidal-pouncer': 0.6, 'tidal-edge': 0.7, 'tidal-crabber': 0.5, 'tidal-nipper': 0.6, 'tidal-lurker': 0.4, 'tidal-chaser': 0.7, 'tidal-ambusher': 0.8, 'tidal-scooper': 1, 'tidal-snatcher': 0.9 },
  flight: { 'tidal-hawker': 0.5, 'tidal-wader': 0.7, 'tidal-pouncer': 0.8, 'tidal-edge': 0.8, 'tidal-crabber': 0.9, 'tidal-nipper': 0.8, 'tidal-lurker': 0.6, 'tidal-chaser': 0.4, 'tidal-ambusher': 0.8, 'tidal-scooper': 0.7, 'tidal-snatcher': 0.8 },
  herd: { 'tidal-hawker': 0.8, 'tidal-wader': 0.8, 'tidal-pouncer': 0.9, 'tidal-edge': 0.8, 'tidal-crabber': 0.7, 'tidal-nipper': 0.7, 'tidal-lurker': 0.6, 'tidal-chaser': 0.5, 'tidal-ambusher': 0.8, 'tidal-scooper': 0.5, 'tidal-snatcher': 0.8 },
});

/** Interaction rules (same shape as src/savanna/tables.js TRAITS). None here: the tide, vision and copying rules are the core modules. */
export const TRAITS = Object.freeze({});

/** Mirrors ecology.js SCAVENGERS: the kite, the sea eagle and the mud crab come to kills; illustrative. */
export const SCAVENGERS = Object.freeze([ID.KITE, ID.SEA_EAGLE, ID.MUD_CRAB]);

/** Mangrove overrides of ecology.js ECO. Open flats give long sight lines for birds; roots and murky water shorten them for the fish and the mud crab. Illustrative. */
export const ECO = Object.freeze({
  DETECT_R_M: { ground: 40, air: 150 }, // illustrative: a hunter in or at the water, or a bird on the wing
  SEARCH_R_M: { ground: 80, air: 220, perch: 90 }, // illustrative: a kingfisher or kite scans from a perch
  ATTACK_R_M: { ground: 8, air: 40, perch: 50 }, // illustrative
  ASSOC_JOIN_R_M: 15, // illustrative: no hunting association in release one
  STOOP_MS: 20, // illustrative: the plains raptor stoop
});
/** Reuses the plains anchor (Suraci et al. 2016, raccoon, 0.66, src/fear.js); the biome's own measure of fear is time lost to escapes (the fear map). */
export const MAX_FORAGE_REDUCTION = 0.66;

/** Predator -> prey pairs whose capture is disabled while D stays positive. None in release one. */
export const NO_CAPTURE = Object.freeze({});

/**
 * Mirrors biome.js PLAINS_ROLES. What each role drives in sim.js: raptor = the overflight scenario's flier (here the gull-billed tern, the low fast hawker);
 * groundPredator = the dusk approach (here the whimbrel walking in over the flat); digger and follower = the badger-coyote association (null here, as the
 * river and the desert); sentinel = the alarm caller the scripted predator triggers (the nearest one calls; crabs do not call, so the orange fiddler stands
 * for the visual alarm: the nearest fiddler is the one that runs and the wiring's contagion hook spreads it).
 */
export const ROLES = Object.freeze({
  raptor: ID.TERN,
  groundPredator: ID.WHIMBREL,
  digger: null,
  follower: null,
  sentinel: ID.FIDDLER,
});

/**
 * Mirrors biome.js PLAINS_LABELS: the plains scenario ids stay, remapped; plus the mangrove's own scenario ids (plan §5 item 6). The landmark keys are the
 * shared ones (ui.js LABELS.landmarks[k] for the #lm links: colony, pool, breaks): colony = the east-bank colony, pool = the creek mouth, breaks = the fringe.
 * The matching centres are terrain.js LANDMARK_SPOTS (contracts.js LANDMARKS is the plains').
 */
export const LABELS = Object.freeze({
  scenarios: {
    'eagle-overflight': 'Tern run over the colony',
    'coyote-dusk': 'Whimbrel on the flat',
    waterhole: 'Creek (none in this biome)',
    'badger-coyote': 'Hunting association (none in this biome)',
    'tern-run': 'Tern run',
    'pelican-passes': 'Pelican passes',
    'flood-tide': 'Flood tide',
    'edge-hunters': 'Edge hunters',
  },
  landmarks: { colony: 'East-bank colony', pool: 'Creek mouth', breaks: 'Fringe' },
});

/**
 * Home radius by species (m), overriding the stratum default. All illustrative. Crabs stay at their burrow (a fiddler feeds within about 1 m of it,
 * scaled up here for the sim's grid), soldier crabs wander as herds, fish range with the tide, the birds over the frame.
 */
export const HOME_R = Object.freeze({
  [ID.FIDDLER]: 8, [ID.SAND_FIDDLER]: 8, [ID.SOLDIER_CRAB]: 60, [ID.MUDSKIPPER]: 15, [ID.TREE_CRAB]: 20, [ID.MULLET]: 80,
  [ID.PELICAN]: 600, [ID.TERN]: 500, [ID.WHIMBREL]: 250, [ID.EGRET]: 200, [ID.HERON]: 120, [ID.KINGFISHER]: 150, [ID.KITE]: 700, [ID.SEA_EAGLE]: 900,
  [ID.WATER_RAT]: 120, [ID.MUD_CRAB]: 80, [ID.TOADFISH]: 100, [ID.JACK]: 80, [ID.BARRAMUNDI]: 200, [ID.CROCODILE]: 300,
});

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
/** Ground colours by Cover for the mangrove reading (look.js COVER_COLOR; [r, g, b] 0-1). All illustrative. */
export const COVER_COLOR = Object.freeze({
  [Cover.SHORTGRASS]: hex(0xc9c2a8), // salt pan crust
  [Cover.MIXEDGRASS]: hex(0x9a9a62), // saltmarsh succulents on the back edge
  [Cover.TALLGRASS_SWALE]: hex(0x6f8a58), // unused here
  [Cover.COLONY_CLIPPED]: hex(0x8a7d62), // exposed mud and sand flat
  [Cover.MOUND]: hex(0x6e6049), // burrow aprons: darker, packed mud
  [Cover.WALLOW]: hex(0x6a5d48), // wet mud
  [Cover.SHRUB]: hex(0x5d7a46), // Ceriops and thicket
  [Cover.RIPARIAN_TREE]: hex(0x3f6a3a), // Avicennia and Rhizophora canopy
  [Cover.WATER]: hex(0x4f6b63), // tidal water (turbid green)
  [Cover.SNAG]: hex(0x6a5a48), // snags and stranded wood
  [Cover.ROCK]: hex(0x8a8a84), // unused here
});
