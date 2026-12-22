// Top End savanna biome: per-species tables merged into the plains tables (the ids never overlap), plus the biome-only rule tables. Pure data, no imports
// beyond contracts.js and ids.js, so biome.js, sim.js, behave.js, ecology.js and look.js can import it without a cycle. Same export shape as
// src/mangrove/tables.js. Every value is illustrative unless a citation is named (the evidence gate, RESEARCH §22, is pending); the one sourced rule here is
// the feral cat's capture success (CAT_SUCCESS, McGregor 2015: 70% in the open, 17% in dense grass or complex rock).
//
// GUILD NAMES: ecology.js merges every biome's ATTACK_SUCCESS and REFUGE_SAFETY rows unconditionally, so every guild name here is NEW and prefixed 'pyric-':
// pyric-stalker (cat), pyric-courser (dingo), pyric-hawker (black and whistling kites), pyric-dropper (brown falcon, kookaburra: perch and drop),
// pyric-snatcher (wedge-tailed eagle), pyric-slither (mulga snake), pyric-digger (monitor), pyric-nipper (quoll).
// Refuge kinds reuse the shared names: 'burrow' (burrows and rock cracks), 'tree' (trunks, hollows), 'shrub', 'flight', 'herd'.

import { Cover } from '../contracts.js';
import { ID, CAT_SUCCESS } from './ids.js';

/** Mirrors sim.js SPEEDS: id -> [forage, travel, flee] m/s. Illustrative (no speeds located in the texts read). */
export const SPEEDS = Object.freeze({
  [ID.PALE_RAT]: [0.2, 0.8, 3.0], // illustrative
  [ID.DELICATE_MOUSE]: [0.15, 0.6, 2.5], // illustrative
  [ID.MELOMYS]: [0.15, 0.6, 2.5], // illustrative
  [ID.BANDICOOT]: [0.3, 1.0, 5.0], // illustrative
  [ID.QUOLL]: [0.4, 1.5, 5.0], // illustrative
  [ID.FRILLNECK]: [0.1, 0.6, 5.0], // illustrative: a bipedal dash to a trunk
  [ID.WALLABY]: [0.5, 2.0, 12], // illustrative
  [ID.WALLAROO]: [0.5, 2.0, 11], // illustrative
  [ID.PIGEON]: [0.3, 1.0, 14], // illustrative: freezes, then flushes
  [ID.CURLEW]: [0.3, 0.9, 12], // illustrative
  [ID.QUAIL]: [0.3, 1.0, 13], // illustrative: covey flush
  [ID.MAGPIE_LARK]: [0.5, 1.2, 12], // illustrative
  [ID.FRIARBIRD]: [1, 8, 11], // illustrative
  [ID.KOOKABURRA]: [0.5, 8, 12], // illustrative: a short pounce flight
  [ID.BLACK_KITE]: [2, 10, 14], // illustrative
  [ID.WHISTLING_KITE]: [2, 9, 13], // illustrative
  [ID.BROWN_FALCON]: [1, 10, 16], // illustrative: a drop is faster than a cruise
  [ID.WEDGE_TAIL]: [2, 12, 20], // illustrative
  [ID.DINGO]: [0.8, 2.0, 12], // illustrative
  [ID.CAT]: [0.5, 1.5, 11], // illustrative: expeditions are faster and more directed than within-territory movement (McGregor 2016); no km/h value in the text
  [ID.KING_BROWN]: [0.3, 1.0, 4.0], // illustrative
  [ID.GOANNA]: [0.4, 1.2, 5.0], // illustrative
});

/** Mirrors sim.js THIRSTY: seconds between drinks in the dry season (the creek pools). Only the larger animals and the pigeon and quail walk to water; illustrative. */
export const THIRSTY = Object.freeze({
  [ID.WALLABY]: 500, [ID.WALLAROO]: 500, [ID.DINGO]: 600, [ID.PIGEON]: 700, [ID.QUAIL]: 900, [ID.CAT]: 3600, // cat: most water comes from prey (illustrative)
});

/** Movement classes added to behave.js MOVE (turn: [cruising, sprinting] rad/s; acc, dec m/s^2). All illustrative. New names only. */
export const MOVE = Object.freeze({
  pyricRodent: { turn: [3, 7], acc: 3, dec: 6 }, // illustrative: rats, mice, melomys
  pyricDigger: { turn: [2.5, 5], acc: 2.5, dec: 5 }, // illustrative: bandicoot, quoll
  pyricLizard: { turn: [2, 5], acc: 3, dec: 6 }, // illustrative: frillneck
  pyricHopper: { turn: [2, 4], acc: 2.5, dec: 4 }, // illustrative: wallaby, wallaroo
  pyricGroundBird: { turn: [3, 6], acc: 3, dec: 5 }, // illustrative: pigeon, curlew, quail, magpie-lark
  pyricPercher: { turn: [3, 6], acc: 4, dec: 6 }, // illustrative: friarbird, kookaburra, falcon (short flights)
  pyricSoarer: { turn: [0.8, 1.6], acc: 2.5, dec: 3 }, // illustrative: the plains 'raptor' profile (kites, eagle)
  pyricCanid: { turn: [2.5, 5], acc: 3, dec: 5 }, // illustrative: dingo
  pyricFelid: { turn: [3, 7], acc: 4, dec: 6 }, // illustrative: cat
  pyricReptile: { turn: [1.5, 3], acc: 1.5, dec: 3 }, // illustrative: snake, monitor
});

/** Mirrors behave.js CLASS_OF. */
export const MOVE_CLASS = Object.freeze({
  [ID.PALE_RAT]: 'pyricRodent', [ID.DELICATE_MOUSE]: 'pyricRodent', [ID.MELOMYS]: 'pyricRodent',
  [ID.BANDICOOT]: 'pyricDigger', [ID.QUOLL]: 'pyricDigger', [ID.FRILLNECK]: 'pyricLizard',
  [ID.WALLABY]: 'pyricHopper', [ID.WALLAROO]: 'pyricHopper',
  [ID.PIGEON]: 'pyricGroundBird', [ID.CURLEW]: 'pyricGroundBird', [ID.QUAIL]: 'pyricGroundBird', [ID.MAGPIE_LARK]: 'pyricGroundBird',
  [ID.FRIARBIRD]: 'pyricPercher', [ID.KOOKABURRA]: 'pyricPercher', [ID.BROWN_FALCON]: 'pyricPercher',
  [ID.BLACK_KITE]: 'pyricSoarer', [ID.WHISTLING_KITE]: 'pyricSoarer', [ID.WEDGE_TAIL]: 'pyricSoarer',
  [ID.DINGO]: 'pyricCanid', [ID.CAT]: 'pyricFelid', [ID.KING_BROWN]: 'pyricReptile', [ID.GOANNA]: 'pyricReptile',
});

/** Mirrors behave.js HERD: wallaby and wallaroo groups, quail coveys, pigeon parties; numbers illustrative. */
export const HERD = Object.freeze({
  [ID.WALLABY]: { comfort: 6, sep: 0.5, coh: 0.8, align: 0.6, sepW: 1.2, catchUp: 0.5 }, // illustrative: a loose group
  [ID.WALLAROO]: { comfort: 8, sep: 0.5, coh: 0.8, align: 0.6, sepW: 1.2, catchUp: 0.5 }, // illustrative
  [ID.QUAIL]: { comfort: 1.5, sep: 0.3, coh: 1.0, align: 0.8, sepW: 1.4, catchUp: 0.6 }, // illustrative: a tight covey
  [ID.PIGEON]: { comfort: 3, sep: 0.3, coh: 0.8, align: 0.6, sepW: 1.2, catchUp: 0.5 }, // illustrative
});

/** Mirrors behave.js JINKS: small prey that dart on the way to cover; illustrative. */
export const JINKS = Object.freeze([ID.PALE_RAT, ID.DELICATE_MOUSE, ID.MELOMYS, ID.MAGPIE_LARK, ID.QUAIL]);

/** Mirrors behave.js BOUT: [[stepping s], [feeding s]]. All illustrative. */
export const BOUT = Object.freeze({
  [ID.PALE_RAT]: [[1, 4], [3, 9]], [ID.DELICATE_MOUSE]: [[1, 3], [2, 7]], [ID.MELOMYS]: [[1, 4], [3, 9]],
  [ID.BANDICOOT]: [[2, 6], [4, 12]], [ID.QUOLL]: [[2, 8], [2, 6]], [ID.FRILLNECK]: [[3, 10], [6, 20]],
  [ID.WALLABY]: [[3, 10], [8, 25]], [ID.WALLAROO]: [[3, 10], [8, 25]],
  [ID.PIGEON]: [[2, 6], [4, 12]], [ID.CURLEW]: [[3, 10], [4, 14]], [ID.QUAIL]: [[2, 6], [3, 9]], [ID.MAGPIE_LARK]: [[2, 6], [2, 6]],
  [ID.DINGO]: [[4, 14], [2, 6]], [ID.CAT]: [[4, 12], [2, 6]], [ID.KING_BROWN]: [[3, 10], [3, 9]], [ID.GOANNA]: [[3, 10], [3, 9]],
});

/** Mirrors behave.js REST (wakeF must stay below sim.js SIM.ALERT_F 0.2). All illustrative. Rodents and burrowers rest down the burrow. */
const loaf = (every, dur, rise = 0.3, wakeF = 0.15, kind = 'loaf') => ({ every, dur, rise, wakeF, kind });
export const REST = Object.freeze({
  [ID.PALE_RAT]: loaf([120, 320], [30, 90], 0.6, 0.1, 'curl'),
  [ID.DELICATE_MOUSE]: loaf([120, 320], [30, 90], 0.6, 0.1, 'curl'),
  [ID.BANDICOOT]: loaf([150, 400], [60, 160], 0.6, 0.1, 'curl'),
  [ID.QUOLL]: loaf([150, 400], [60, 160], 0.6, 0.1, 'curl'),
  [ID.FRILLNECK]: loaf([150, 400], [60, 200], 0.4, 0.12),
  [ID.WALLABY]: loaf([200, 500], [60, 200], 0.4, 0.12),
  [ID.WALLAROO]: loaf([200, 500], [60, 200], 0.4, 0.12),
  [ID.PIGEON]: loaf([150, 400], [30, 90], 0.4, 0.12),
  [ID.CURLEW]: loaf([200, 500], [120, 360], 0.3, 0.1), // a stone-curlew crouches motionless
  [ID.QUAIL]: loaf([150, 400], [30, 90], 0.4, 0.12),
  [ID.MAGPIE_LARK]: loaf([200, 500], [30, 90]),
  [ID.FRIARBIRD]: loaf([200, 500], [30, 90]),
  [ID.KOOKABURRA]: loaf([200, 500], [60, 160]), // perched between pounces
  [ID.BLACK_KITE]: loaf([240, 600], [60, 160]),
  [ID.WHISTLING_KITE]: loaf([240, 600], [60, 160]),
  [ID.BROWN_FALCON]: loaf([240, 600], [60, 160]),
  [ID.WEDGE_TAIL]: loaf([240, 600], [60, 160]),
  [ID.DINGO]: loaf([200, 500], [60, 200], 0.4, 0.1, 'curl'),
  [ID.CAT]: loaf([200, 500], [60, 200], 0.4, 0.1, 'curl'),
  [ID.KING_BROWN]: loaf([200, 500], [60, 200], 0.4, 0.1, 'bed'),
  [ID.GOANNA]: loaf([200, 500], [60, 200], 0.4, 0.1, 'bed'),
});

/**
 * Mirrors ecology.js GUILD (which hunting guild sets which refuges protect prey). New names only; see the header. Who hunts whom is species.js D_SPARSE.
 * Harmless species (friarbird, magpie-lark, curlew, pigeon, quail, grazers, frillneck, rodents, bandicoot) have no guild.
 */
export const GUILD = Object.freeze({
  [ID.CAT]: 'pyric-stalker', [ID.DINGO]: 'pyric-courser',
  [ID.BLACK_KITE]: 'pyric-hawker', [ID.WHISTLING_KITE]: 'pyric-hawker',
  [ID.BROWN_FALCON]: 'pyric-dropper', [ID.KOOKABURRA]: 'pyric-dropper',
  [ID.WEDGE_TAIL]: 'pyric-snatcher', [ID.KING_BROWN]: 'pyric-slither', [ID.GOANNA]: 'pyric-digger', [ID.QUOLL]: 'pyric-nipper',
});

/**
 * Top End additions to ecology.js ECO.ATTACK_SUCCESS (one capture attempt, before D and refuge terms). The cat's entry is the cover baseline, but hooks.js
 * captureP replaces it for cats with the measured per-hunt rate by cover (McGregor 2015), without D or refuge terms; the others are illustrative
 * (CAT_SUCCESS.COVER, 17% in dense grass or complex rock, McGregor 2015); forage.js openSuccessMult scales it up toward CAT_SUCCESS.OPEN (70%) as cover
 * is burnt off. The other guilds are illustrative.
 */
export const ATTACK_SUCCESS = Object.freeze({
  'pyric-stalker': CAT_SUCCESS.COVER, 'pyric-courser': 0.2, 'pyric-hawker': 0.2, 'pyric-dropper': 0.35, 'pyric-snatcher': 0.3,
  'pyric-slither': 0.45, 'pyric-digger': 0.3, 'pyric-nipper': 0.3,
});

/**
 * Top End additions to ecology.js REFUGE_SAFETY, by refuge kind (probability prey in that refuge is safe from the guild). All illustrative.
 *  - burrow (burrows, rock cracks): stops birds and the cat (cover 17%); the snake follows into it and the monitor digs it out;
 *  - tree (trunk, hollow): safe from the ground hunters except the cat and monitor climb a little; raptors and the quoll can still take from the trunk;
 *  - shrub: a thicket, partial;
 *  - flight: a flush or dash: fast raptors still catch it;
 *  - herd: a group dilutes, weak against the dingo and eagle.
 */
export const REFUGE_SAFETY = Object.freeze({
  burrow: { 'pyric-stalker': 0.85, 'pyric-courser': 0.7, 'pyric-hawker': 1, 'pyric-dropper': 1, 'pyric-snatcher': 1, 'pyric-slither': 0.2, 'pyric-digger': 0.4, 'pyric-nipper': 0.8 },
  tree: { 'pyric-stalker': 0.5, 'pyric-courser': 1, 'pyric-hawker': 0.6, 'pyric-dropper': 0.5, 'pyric-snatcher': 0.5, 'pyric-slither': 0.7, 'pyric-digger': 0.5, 'pyric-nipper': 0.6 },
  shrub: { 'pyric-stalker': 0.5, 'pyric-courser': 0.7, 'pyric-hawker': 0.8, 'pyric-dropper': 0.7, 'pyric-snatcher': 0.8, 'pyric-slither': 0.4, 'pyric-digger': 0.5, 'pyric-nipper': 0.5 },
  flight: { 'pyric-stalker': 0.7, 'pyric-courser': 0.8, 'pyric-hawker': 0.5, 'pyric-dropper': 0.5, 'pyric-snatcher': 0.5, 'pyric-slither': 0.9, 'pyric-digger': 0.9, 'pyric-nipper': 0.8 },
  herd: { 'pyric-stalker': 0.9, 'pyric-courser': 0.6, 'pyric-hawker': 0.9, 'pyric-dropper': 0.9, 'pyric-snatcher': 0.6, 'pyric-slither': 0.9, 'pyric-digger': 0.9, 'pyric-nipper': 0.9 },
});

/** Interaction rules (same shape as src/savanna/tables.js TRAITS). None here: the fire, scar and forage rules are the core modules (fire.js, forage.js). */
export const TRAITS = Object.freeze({});

/** Mirrors ecology.js SCAVENGERS: the kites, the eagle, the dingo and the monitor come to kills (and to burnt ground); illustrative. */
export const SCAVENGERS = Object.freeze([ID.BLACK_KITE, ID.WHISTLING_KITE, ID.WEDGE_TAIL, ID.DINGO, ID.GOANNA]);

/** Top End overrides of ecology.js ECO. Open savanna gives long sight lines; the grass shortens them for ground hunters. Illustrative. */
export const ECO = Object.freeze({
  DETECT_R_M: { ground: 45, air: 160 }, // illustrative
  SEARCH_R_M: { ground: 90, air: 240, perch: 80 }, // illustrative
  ATTACK_R_M: { ground: 8, air: 40, perch: 40 }, // illustrative
  ASSOC_JOIN_R_M: 15, // illustrative: no hunting association in release one
  STOOP_MS: 20, // illustrative: the plains raptor stoop
  CAT_SUCCESS, // sourced: McGregor 2015 (70% open, 17% cover); forage.js interpolates by cover
});
/** Reuses the plains anchor (Suraci et al. 2016, raccoon, 0.66, src/fear.js); the biome's own measure of fear is time lost to escapes and kills by exposure. */
export const MAX_FORAGE_REDUCTION = 0.66;

/** Predator -> prey pairs whose capture is disabled while D stays positive. None in release one. */
export const NO_CAPTURE = Object.freeze({});

/**
 * Mirrors biome.js PLAINS_ROLES. raptor = the overflight scenario's flier (the wedge-tailed eagle); groundPredator = the dusk approach (the dingo);
 * digger and follower = the association (none here); sentinel = the alarm caller the scripted predator triggers (the silver-crowned friarbird, a loud mobber).
 */
export const ROLES = Object.freeze({
  raptor: ID.WEDGE_TAIL,
  groundPredator: ID.DINGO,
  digger: null,
  follower: null,
  sentinel: ID.FRIARBIRD,
});

/**
 * Mirrors biome.js PLAINS_LABELS: the plains scenario ids stay, remapped; plus the Top End's own scenario ids (plan §5 item 6). Landmark keys are the shared
 * ones: colony = the open grassland, pool = a creek pool, breaks = the sandstone rise. Centres are terrain.js LANDMARK_SPOTS.
 */
export const LABELS = Object.freeze({
  scenarios: {
    'eagle-overflight': 'Eagle overflight',
    'coyote-dusk': 'Dingo approach',
    waterhole: 'Creek pool contest',
    'badger-coyote': 'Hunting association (none in this biome)',
    'early-dry-burn': 'Early-dry burn',
    'late-dry-wildfire': 'Late-dry wildfire',
    'old-scar': 'Old scar',
    'no-fire': 'No fire',
  },
  landmarks: { colony: 'Open grassland', pool: 'Creek pool', breaks: 'Sandstone rise' },
});

/** Home radius by species (m), overriding the stratum default. All illustrative. Small prey stay near their burrow, the grazers and cats range, raptors cover the frame. */
export const HOME_R = Object.freeze({
  [ID.PALE_RAT]: 25, [ID.DELICATE_MOUSE]: 20, [ID.MELOMYS]: 20, [ID.BANDICOOT]: 60, [ID.QUOLL]: 150, [ID.FRILLNECK]: 40,
  [ID.WALLABY]: 300, [ID.WALLAROO]: 400, [ID.PIGEON]: 150, [ID.CURLEW]: 200, [ID.QUAIL]: 100,
  [ID.MAGPIE_LARK]: 250, [ID.FRIARBIRD]: 300, [ID.KOOKABURRA]: 250,
  [ID.BLACK_KITE]: 800, [ID.WHISTLING_KITE]: 800, [ID.BROWN_FALCON]: 600, [ID.WEDGE_TAIL]: 900,
  [ID.DINGO]: 700, [ID.CAT]: 500, [ID.KING_BROWN]: 150, [ID.GOANNA]: 250,
});

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
/** Ground colours by Cover for the Top End reading (look.js COVER_COLOR; [r, g, b] 0-1). All illustrative; burnt ground is drawn by the look from the fire state. */
export const COVER_COLOR = Object.freeze({
  [Cover.SHORTGRASS]: hex(0xd2bd8a), // dry creek sand and the graded track
  [Cover.MIXEDGRASS]: hex(0xb69a58), // spinifex hummocks on the sandstone
  [Cover.TALLGRASS_SWALE]: hex(0xc9a85a), // cured tall annual sorghum grass (dry season gold)
  [Cover.COLONY_CLIPPED]: hex(0xa88e5c), // trampled and open ground
  [Cover.MOUND]: hex(0x8a6a42), // burrow aprons: red-brown earth
  [Cover.WALLOW]: hex(0x7a6444), // wet earth
  [Cover.SHRUB]: hex(0x7d7a3c), // thicket and woodland understorey
  [Cover.RIPARIAN_TREE]: hex(0x4d6a34), // monsoon forest and paperbarks
  [Cover.WATER]: hex(0x4f7a82), // creek pools
  [Cover.SNAG]: hex(0x6a5a48), // trunks and stags
  [Cover.ROCK]: hex(0xb07e54), // sandstone
});

/**
 * Frill-necked lizard behaviour at a fire front and its death risk (TOP-1; Griffiths & Christian 1996 Aust J Ecol 21:386, full text, RESEARCH §22.3). Read from the
 * Results, "Mortality, behaviour and habitat selection" (the paper's Table 2 is the post-fire habitat choice, not this): 17 lizards in three early-dry fires, 24 in
 * three late-dry fires. Early-dry: 59% stayed in the tree they occupied (10 of 17), 35% changed trees (6), 6% sheltered in a disused hollow termite mound (1); no direct
 * mortality. Late-dry (high intensity): 16% stayed, 25% changed trees, 30% (seven lizards) sheltered in mounds, and the paper's 29% (reported as six lizards) were killed
 * directly; 16 + 25 + 30 + 29 = 100, so the killed are the part of the late mix the paper does not itemise by response. All mound users survived. One more lizard died two
 * weeks after the 1992 fire, probably scorched in the canopy (not modelled: a later death, not a front encounter).
 * `mix` = the response shares at an encounter (stay, move, mound, ground); in the late mix `ground` is the 29% remainder (the exposed lizards). The paper gives no death
 * rate per response, so the non-mound deaths are spread evenly: deathP = 6 deaths over the 17 non-mound lizards (24 - 7) = 0.353 (illustrative split, sourced total). With the
 * 30% mound share available the pooled rate over the mix is 0.70 x 0.353 = 0.247, i.e. the paper's 6 of 24. Mound users: 0. Early: 0 of 17 (deathP 0).
 */
export const FRILL_FIRE = Object.freeze({
  early: Object.freeze({ n: 17, mix: Object.freeze({ stay: 0.59, move: 0.35, mound: 0.06, ground: 0 }), deathP: 0 }),
  late: Object.freeze({ n: 24, mix: Object.freeze({ stay: 0.16, move: 0.25, mound: 0.30, ground: 0.29 }), deathP: 6 / 17 }),
});

/**
 * TOP-2: burrow and refuge safety tied to the cover around the refuge (Leahy et al. 2015 Wildl Res 42:705, full text: no collared rat died in the fire,
 * every death was predation, 20.8 times the unburnt risk after the high-intensity fire; the rats alive a month on had denned under unburnt grass or dense
 * canopy, "refuges that persist after fire ... provide some protection"). The paper gives a direction and one hazard ratio, not a function of distance to cover,
 * so both numbers below are illustrative.
 *  - RADIUS_M 15: the disc over which fire.coverFactor is averaged for a refuge (BUILDOUT-PLAN TOP-2 brief; illustrative)
 *  - PREF_FLOOR 0.4: a flushed burrower weighs a burrow in a fully burnt-out patch as if it were 1 / 0.4 = 2.5 times as far (illustrative)
 */
export const REFUGE_COVER = Object.freeze({ RADIUS_M: 15, PREF_FLOOR: 0.4 });
