// African savanna biome: per-species tables merged into the plains tables (the ids never overlap). Pure data, no imports beyond
// contracts.js, so biome.js, sim.js, behave.js, ecology.js and look.js can all import it without a cycle.
// Every value is illustrative unless a RESEARCH.md section (§13 for this biome) is cited, exactly as for the plains tables.
// TEMPLATE: filled by the savanna content pass. Each export mirrors the plains table named in its comment; copy that table's
// value format exactly.

import { Cover } from '../contracts.js';

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

/** Mirrors sim.js SPEEDS: id -> [forage, travel (to water), flee] m/s. */
export const SPEEDS = Object.freeze({
  meerkat: [0.4, 1.0, 4], // illustrative
  'ant-eating-chat': [0.3, 1.0, 5], // illustrative
  'striped-polecat': [0.4, 1.5, 4], // illustrative
  'cape-ground-squirrel': [0.4, 1.0, 4], // illustrative
  'puff-adder': [0.1, 0.3, 1], // illustrative
  'rufous-naped-lark': [0.5, 1.0, 8], // illustrative
  'zitting-cisticola': [0.4, 1.0, 7], // illustrative
  'red-capped-lark': [0.5, 1.0, 8], // illustrative
  'crowned-lapwing': [0.6, 1.2, 7], // illustrative
  'african-buffalo': [0.8, 1.5, 7], // illustrative: shorter travel than bison, water-dependent
  impala: [0.8, 3.0, 15], // illustrative: faster flee than pronghorn (jinking)
  'black-backed-jackal': [1.0, 2.5, 8], // illustrative: similar to coyote, slightly smaller
  'bat-eared-fox': [0.5, 1.5, 8], // illustrative: similar to swift-fox
  'honey-badger': [0.4, 1.0, 3], // illustrative: shorter travel than american-badger
  'southern-fiscal': [0, 0, 8], // illustrative
  'augur-buzzard': [8, 8, 12], // illustrative
  'tawny-eagle': [8, 8, 12], // illustrative
  'martial-eagle': [12, 12, 15], // illustrative
  'pallid-harrier': [6, 6, 10], // illustrative
  'lanner-falcon': [15, 15, 20], // illustrative: similar to prairie-falcon
});

/** Mirrors sim.js THIRSTY: id -> thirst period, s (species that walk to water). */
export const THIRSTY = Object.freeze({
  'african-buffalo': 100, // illustrative: more water-dependent than bison, shorter period
  impala: 180, // illustrative
  'black-backed-jackal': 300, // illustrative
});

/** Mirrors behave.js CLASS_OF: id -> movement class ('heavy' | 'ungulate' | 'canid' | 'small' | 'snake' | 'raptor'; birds default to 'bird'). */
export const MOVE_CLASS = Object.freeze({
  'african-buffalo': 'heavy',
  impala: 'ungulate',
  'black-backed-jackal': 'canid',
  'bat-eared-fox': 'canid',
  'honey-badger': 'small',
  'striped-polecat': 'small',
  meerkat: 'small',
  'cape-ground-squirrel': 'small',
  'puff-adder': 'snake',
  'augur-buzzard': 'raptor', 'tawny-eagle': 'raptor', 'martial-eagle': 'raptor', 'pallid-harrier': 'raptor', 'lanner-falcon': 'raptor',
});

/** Mirrors behave.js HERD. */
export const HERD = Object.freeze({
  'african-buffalo': { comfort: 20, sep: 6, coh: 0.9, align: 0.5, sepW: 1.6, catchUp: 0.6 }, // illustrative: tighter than bison
  impala: { comfort: 35, sep: 8, coh: 0.8, align: 0.6, sepW: 1.4, catchUp: 0.5 }, // illustrative
  'red-capped-lark': { comfort: 12, sep: 2.5, coh: 0.7, align: 0.4, sepW: 1.2, catchUp: 0.5 }, // illustrative
});

/** Mirrors behave.js JINKS (array of ids). */
export const JINKS = Object.freeze([
  'meerkat',
  'cape-ground-squirrel',
  'striped-polecat',
  'bat-eared-fox',
  'honey-badger',
  'ant-eating-chat',
  'rufous-naped-lark',
  'southern-fiscal',
]);

/** Mirrors behave.js BOUT. */
export const BOUT = Object.freeze({
  'african-buffalo': [[3, 8], [5, 14]], // illustrative
  impala: [[3, 7], [4, 11]], // illustrative
  meerkat: [[1.5, 4], [3, 9]], // illustrative
  'cape-ground-squirrel': [[1, 3], [2, 6]], // illustrative
  'rufous-naped-lark': [[0.8, 2], [1, 3]], // illustrative
  'zitting-cisticola': [[0.6, 1.5], [1, 3]], // illustrative
  'red-capped-lark': [[0.6, 1.5], [1, 3]], // illustrative
  'crowned-lapwing': [[0.6, 1.5], [1, 3]], // illustrative
  'black-backed-jackal': [[10, 25], [0.5, 2]], // illustrative: searching trot like coyote
  'bat-eared-fox': [[4, 10], [1, 3]], // illustrative
  'honey-badger': [[3, 8], [3, 9]], // illustrative
});

/** Mirrors behave.js REST (wakeF must stay below sim.js SIM.ALERT_F 0.2). */
export const REST = Object.freeze({
  'african-buffalo': { every: [120, 350], dur: [40, 100], rise: 2.0, wakeF: 0.12, kind: 'bed' }, // illustrative
  impala: { every: [140, 380], dur: [30, 90], rise: 1.0, wakeF: 0.1, kind: 'bed' }, // illustrative
  'black-backed-jackal': { every: [160, 420], dur: [35, 100], rise: 1.0, wakeF: 0.1, kind: 'curl' }, // illustrative
  'bat-eared-fox': { every: [150, 400], dur: [35, 90], rise: 0.8, wakeF: 0.1, kind: 'curl' }, // illustrative
  'honey-badger': { every: [150, 400], dur: [35, 90], rise: 0.8, wakeF: 0.1, kind: 'curl' }, // illustrative
  meerkat: { every: [70, 220], dur: [15, 50], rise: 0.3, wakeF: 0.15, kind: 'sun' }, // illustrative
  'cape-ground-squirrel': { every: [70, 220], dur: [12, 40], rise: 0.3, wakeF: 0.15, kind: 'sun' }, // illustrative
  'rufous-naped-lark': { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  'zitting-cisticola': { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  'red-capped-lark': { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  'crowned-lapwing': { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  'ant-eating-chat': { every: [60, 200], dur: [15, 50], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // illustrative
});

/** Mirrors ecology.js GUILD. */
export const GUILD = Object.freeze({
  'martial-eagle': 'raptor',
  'tawny-eagle': 'raptor',
  'augur-buzzard': 'raptor',
  'pallid-harrier': 'raptor',
  'lanner-falcon': 'falcon',
  'black-backed-jackal': 'canid',
  // bat-eared fox: no guild. It eats harvester termites and beetles, so it hunts nothing in this roster (TRAITS note below).
  'honey-badger': 'digger',
  'striped-polecat': 'burrower',
  'puff-adder': 'burrower',
  'southern-fiscal': 'shrike',
});

/**
 * Interaction rules where the savanna animal does NOT behave like its plains equivalent (RESEARCH §13, "Where the savanna differs").
 * sim.js reads these by species id; a species with no entry behaves exactly as on the plains, so the plains run is unchanged.
 * The direction of each rule is from the literature named in RESEARCH §13 (checked 2026-10-04). Numbers are illustrative unless the comment beside
 * them says RESEARCH §13; the one sourced value is the jackal pair bonus (pairs more than twice as successful as singles, Lamprecht).
 *  - sentinel: one calm, well-fed group member stands guard on a raised post while the others feed. rangeX: detection range multiplier
 *    for a guarded group; dutyS: length of one guard bout; vigil: share of time a guarded forager has left for feeding (it barely
 *    scans); maxHunger: only animals this well fed go on guard; minGroup: no guard in a smaller group.
 *  - mobs: predators this species mobs instead of fleeing when it finds them in a group of at least mobMinGroup (the predator
 *    gives up and withdraws); mobS: how long the mob stays round the spot; mobKeepM: how near they close in; mobFindM: how near
 *    the group must come to find it (also found when it is seen hunting); mobAgainS: the same predator is not mobbed again sooner.
 *  - referential: the alarm says what kind of predator it is. From an airborne threat the animal bolts below ground; from a ground
 *    threat further than urgentM it runs to the burrow mouth and stands watching, going under only when the predator closes in.
 *  - scatter: flight is a burst of sharp zig-zag leaps in different directions instead of the pronghorn's long arc. off: zig-zag
 *    offset range, rad; every: seconds between flips.
 *  - pairHunt: a hunter with a same-species partner within rM takes the listed prey more often (capture probability x bonus).
 */
export const TRAITS = Object.freeze({
  meerkat: {
    sentinel: { rangeX: 1.6, dutyS: [40, 90], vigil: 0.95, maxHunger: 0.3, minGroup: 3 }, // direction RESEARCH §13 (guards are well fed; sentinel calls cut foragers' alert time); all numbers illustrative (wild bout lengths not found)
    mobs: ['puff-adder'], mobMinGroup: 3, mobS: 10, mobKeepM: 2.5, mobFindM: 8, mobAgainS: 300, // direction RESEARCH §13 (meerkats mob snakes); numbers illustrative. mobAgainS raised 150 -> 300 to thin repeat mobbing
    referential: { urgentM: 60 }, // illustrative: 35 -> 60 m, so a far ground predator is watched less often (watching 17-22% of meerkat time -> 6-11%, four seeds); RESEARCH §13 gives only that aerial and terrestrial calls get different responses
  },
  'cape-ground-squirrel': { mobs: ['puff-adder'], mobMinGroup: 3, mobS: 8, mobKeepM: 2.5, mobFindM: 8, mobAgainS: 150 }, // direction RESEARCH §13 (Phillips & Waterman 2014: snake harassment); numbers illustrative
  impala: { scatter: { off: [0.3, 0.6], every: [0.8, 1.6] } }, // illustrative
  'black-backed-jackal': { pairHunt: { prey: ['impala'], rM: 60, bonus: 2.0, preferX: 4 } }, // preferX illustrative: with its mate within rM a jackal weights this prey x4 and joins its mate's hunt; bonus 2.0: RESEARCH §13 (Lamprecht: pairs more than twice as successful as singles, on gazelle fawns; impala is a stand-in); rM 60 illustrative
});

/** Mirrors ecology.js SCAVENGERS (array of ids). */
export const SCAVENGERS = Object.freeze([
  'martial-eagle',
  'black-backed-jackal',
  'tawny-eagle',
  'augur-buzzard',
  'honey-badger',
]);

/** Activity period by species id for the shared diel clock (src/diel.js; PLN-2, used only when the sim option clock is on). 'diurnal' | 'crepuscular' | 'nocturnal';
 *  a species with no row is unaffected. Every row is `illustrative` natural history: no savanna diel record was read. Valeix et al. 2009 (Behav Ecol Sociobiol 63:1483,
 *  abstract only) gives the direction that prey avoid waterholes at the dangerous hours, no hour-by-hour number. The jackal takes the coyote's crepuscular shape
 *  (the 0.6 night floor is Ellington 2020, Nova Scotia, and is a transfer to a different canid and continent). */
export const PERIOD = Object.freeze({
  meerkat: 'diurnal', // illustrative
  'ant-eating-chat': 'diurnal', // illustrative
  'cape-ground-squirrel': 'diurnal', // illustrative
  'rufous-naped-lark': 'diurnal', 'zitting-cisticola': 'diurnal', 'red-capped-lark': 'diurnal', 'crowned-lapwing': 'diurnal', // illustrative
  'southern-fiscal': 'diurnal', // illustrative
  'martial-eagle': 'diurnal', 'tawny-eagle': 'diurnal', 'augur-buzzard': 'diurnal', 'pallid-harrier': 'diurnal', 'lanner-falcon': 'diurnal', // illustrative
  'black-backed-jackal': 'crepuscular', // illustrative (floor 0.12; the coyote's 0.6 is not carried over)
  'striped-polecat': 'nocturnal', // illustrative
  'bat-eared-fox': 'nocturnal', // illustrative
  'honey-badger': 'nocturnal', // illustrative
  'puff-adder': 'nocturnal', // illustrative
  // african-buffalo and impala: no row (active through the day and night in this model)
});

/** Mirrors look.js APPEARANCE (primitive body plans: 'quadruped' | 'rodent' | 'bird' | 'raptor' | 'snake'). */
export const APPEARANCE = Object.freeze({
  'african-buffalo': { plan: 'quadruped', len: 2.4, legH: 0.55, bodyH: 0.5, bodyW: 0.36, head: 0.22, hump: 0.15, tail: 0.3, ears: 0, c: { body: 0x3a2a20, dark: 0x1a1410, legs: 0x2a1a10, belly: 0x2a2420 } }, // illustrative: smaller, heavier horns not modelled, lower hump than bison
  impala: { plan: 'quadruped', len: 1.6, legH: 0.68, bodyH: 0.32, bodyW: 0.22, head: 0.18, hump: 0, tail: 0.35, ears: 0.1, c: { body: 0xb87850, dark: 0x2a2420, legs: 0xc0956c, belly: 0xe8dcc4 } }, // illustrative: slender, longer legs
  'black-backed-jackal': { plan: 'quadruped', len: 0.75, legH: 0.45, bodyH: 0.28, bodyW: 0.2, head: 0.18, hump: 0, tail: 0.35, ears: 0.09, snout: 0.11, c: { body: 0x7a6456, dark: 0x4a3a2a, legs: 0x8a7466, belly: 0xdcccc0 } }, // illustrative: smaller than coyote, dark back
  'bat-eared-fox': { plan: 'quadruped', len: 0.5, legH: 0.4, bodyH: 0.28, bodyW: 0.2, head: 0.2, hump: 0, tail: 0.45, ears: 0.2, snout: 0.1, c: { body: 0xb89464, dark: 0x1a1410, legs: 0xb8946c, belly: 0xf0e8d8 } }, // illustrative: big ears
  'honey-badger': { plan: 'quadruped', len: 0.65, legH: 0.12, bodyH: 0.24, bodyW: 0.4, head: 0.18, hump: 0, tail: 0.12, ears: 0.03, snout: 0.07, c: { body: 0x2a2420, dark: 0x1a1410, legs: 0x1a1410, belly: 0xf0ece4 } }, // illustrative: short legs, dark
  'striped-polecat': { plan: 'quadruped', len: 0.48, legH: 0.1, bodyH: 0.16, bodyW: 0.15, head: 0.15, hump: 0, tail: 0.28, ears: 0.04, snout: 0.05, c: { body: 0x3a3a30, dark: 0x1a1a10, legs: 0x1a1a10, belly: 0xe8e0c8 } }, // illustrative: striped
  meerkat: { plan: 'rodent', len: 0.3, c: { body: 0xa88050, dark: 0x4a3a2a, belly: 0xd4b89c } }, // illustrative: rodent plan
  'cape-ground-squirrel': { plan: 'rodent', len: 0.25, c: { body: 0x9a7a52, dark: 0x3a3228, belly: 0xd4c0a0 } }, // illustrative
  'puff-adder': { plan: 'snake', len: 0.8, c: { body: 0x9a8a60, dark: 0x5a5038, belly: 0xd0c49a } }, // illustrative: shorter than prairie rattlesnake
  'rufous-naped-lark': { plan: 'bird', len: 0.22, legH: 0.16, upright: 0.18, c: { body: 0x8a7247, dark: 0x2a2420, belly: 0xe4c830, bill: 0x6a6660 } }, // illustrative
  'zitting-cisticola': { plan: 'bird', len: 0.1, legH: 0.1, upright: 0.12, c: { body: 0x9a8454, dark: 0x5a4a38, belly: 0xe0d0a8, bill: 0x8a7a68 } }, // illustrative
  'red-capped-lark': { plan: 'bird', len: 0.17, legH: 0.11, upright: 0.14, c: { body: 0xa8896a, dark: 0x1e1a16, belly: 0xede4cc, bill: 0x3a3630 } }, // illustrative
  'crowned-lapwing': { plan: 'bird', len: 0.28, legH: 0.35, upright: 0.12, c: { body: 0xb8a080, dark: 0x3a3028, belly: 0xf2ece2, bill: 0x2a2624 } }, // illustrative: longer-legged
  'southern-fiscal': { plan: 'bird', len: 0.2, legH: 0.11, upright: 0.32, c: { body: 0x8a8a88, dark: 0x1c1c1c, belly: 0xefefeb, bill: 0x1c1c1c } }, // illustrative
  'ant-eating-chat': { plan: 'bird', len: 0.2, legH: 0.4, upright: 0.7, c: { body: 0x8a6a48, dark: 0x5a4a30, belly: 0xd8c89c, bill: 0xb0a88a } }, // illustrative: longer-legged, ground-foraging
  'augur-buzzard': { plan: 'raptor', len: 0.55, span: 1.3, c: { body: 0x6a4a36, dark: 0x4a3220, belly: 0xdcccc0, tail: 0x2a2420, bill: 0x2a2624 } }, // illustrative
  'tawny-eagle': { plan: 'raptor', len: 0.6, span: 1.5, c: { body: 0x7a6a50, dark: 0x4a3a28, belly: 0xd8ceb8, tail: 0x6a5a48, bill: 0x2a2624 } }, // illustrative: tawny scavenger
  'martial-eagle': { plan: 'raptor', len: 1.0, span: 2.3, c: { body: 0x3a2a1a, dark: 0x2a2010, belly: 0x4a3a28, tail: 0x2a2410, bill: 0x2a2624, nape: 0xa87a3a } }, // illustrative
  'pallid-harrier': { plan: 'raptor', len: 0.45, span: 1.05, c: { body: 0x9a9aa0, dark: 0x2a2a2a, belly: 0xefefeb, tail: 0x9a9a98, bill: 0x2a2624 } }, // illustrative: pale
  'lanner-falcon': { plan: 'raptor', len: 0.42, span: 1.0, c: { body: 0x9a8062, dark: 0x5a4a3a, belly: 0xefe6d6, tail: 0x9a8062, bill: 0x2a2624 } }, // illustrative: similar to prairie-falcon
});

/** Mirrors biome.js PLAINS_ROLES: which savanna species fills each role. */
export const ROLES = Object.freeze({
  raptor: 'martial-eagle',
  groundPredator: 'black-backed-jackal',
  digger: 'honey-badger',
  follower: 'black-backed-jackal',
  sentinel: 'meerkat',
});

/** Mirrors biome.js PLAINS_LABELS. */
export const LABELS = Object.freeze({
  scenarios: {
    'eagle-overflight': 'Martial eagle overflight',
    'coyote-dusk': 'Jackal approach',
    waterhole: 'Waterhole contest',
    'badger-coyote': 'Jackal follows a honey badger',
  },
  landmarks: {
    colony: 'Meerkat warren',
    pool: 'Sand-river pool',
    breaks: 'Kopjes and dead trees',
  },
});

/**
 * Plains spawn id -> savanna species id. The savanna keeps the plains landform and spawn layout (same terrain, same places), so each
 * plains animal is replaced by its savanna counterpart (terrain/index.js spawnAll). A plains id mapped to null is not spawned.
 */
export const SPAWN_SUB = Object.freeze({
  'black-tailed-prairie-dog': 'meerkat',
  'burrowing-owl': 'ant-eating-chat',
  'black-footed-ferret': 'striped-polecat',
  'thirteen-lined-ground-squirrel': 'cape-ground-squirrel',
  'prairie-rattlesnake': 'puff-adder',
  'western-meadowlark': 'rufous-naped-lark',
  'grasshopper-sparrow': 'zitting-cisticola',
  'horned-lark': 'red-capped-lark',
  'mountain-plover': 'crowned-lapwing',
  'american-bison': 'african-buffalo',
  pronghorn: 'impala',
  coyote: 'black-backed-jackal',
  'swift-fox': 'bat-eared-fox',
  'american-badger': 'honey-badger',
  'loggerhead-shrike': 'southern-fiscal',
  'red-tailed-hawk': 'augur-buzzard',
  'ferruginous-hawk': 'tawny-eagle',
  'golden-eagle': 'martial-eagle',
  'northern-harrier': 'pallid-harrier',
  'prairie-falcon': 'lanner-falcon',
});

/**
 * Extra spawns for savanna species with no plains counterpart. ctx = { rng, add(speciesId, x, y, opts), openGround(x, y),
 * near(x, y, r, ok), anywhere(ok), pools, colony: {x, y, r} }; see terrain/index.js savannaCtx. Returns nothing (calls ctx.add).
 */
export function extraSpawns(ctx) {
  // Two puff adders lying in ambush inside the warren (illustrative count and placement): the plains rattlesnake spawns sit far from
  // the colony, and the savanna's snake-mobbing rule (TRAITS.mobs) needs a snake the meerkats can come across.
  for (let i = 0; i < 2; i++) {
    const p = ctx.near(ctx.colony.x, ctx.colony.y, 60, ctx.openGround); // illustrative: within 60 m of the warren centre
    if (p) ctx.add('puff-adder', p[0], p[1]);
  }
}

/** Ground and vegetation colours by Cover (mirrors look.js COVER_COLOR; [r, g, b] 0-1), for the savanna reading of each cover. */
export const COVER_COLOR = Object.freeze({
  [Cover.SHORTGRASS]: hex(0xa8a878), // short grazing lawn, golden-green // illustrative
  [Cover.MIXEDGRASS]: hex(0xb8a050), // tall dry red-oat grass, golden-tan // illustrative
  [Cover.TALLGRASS_SWALE]: hex(0x909040), // vlei/drainage line, greener // illustrative
  [Cover.COLONY_CLIPPED]: hex(0xc4b090), // meerkat warren bare sandy soil // illustrative
  [Cover.MOUND]: hex(0xd6c29c), // burrow spoil: pale dug sand (the termite spires have their own red earth, scene.js) // illustrative
  [Cover.WALLOW]: hex(0x6a5a48), // buffalo wallow dark mud // illustrative
  [Cover.SHRUB]: hex(0x8a8a60), // acacia thornveld // illustrative
  [Cover.RIPARIAN_TREE]: hex(0x6a8042), // riverine woodland // illustrative
  [Cover.WATER]: hex(0x4c6870), // (unchanged)
  [Cover.SNAG]: hex(0x9a8a70), // dead tree grey // illustrative
  [Cover.ROCK]: hex(0xc4a878), // granite kopje // illustrative
});

/**
 * Waterhole landscape of fear (v1.18 A02; src/savanna/waterhole.js, hooks.js; docs/v118/a02-savanna-depth.md).
 * Direction only, from the abstracts of Valeix et al. 2009 (Behav Ecol Sociobiol 63:1483-1494; DOI [from memory, check]), Makin et al. 2017
 * (Anim Behav) and Periquet et al. 2010 (Anim Behav): herbivores that are lions' preferred prey avoided waterholes where the long-term risk of
 * meeting lions was high; with lions in the vicinity every species avoided the waterhole at night; many species spent more time accessing
 * water to drink when long- or short-term risk was high. No abstract gives a distance, a time constant or a time-of-day value, so every
 * number below is illustrative. The model has no lion: the stand-in is any ground predator with D[predator][prey] > 0 (jackal on impala).
 * Off by default (sim option waterholeRisk); with it off no code in these files runs and the savanna run is unchanged.
 */
export const WATERHOLE = Object.freeze({
  VICINITY_M: 150, // illustrative: a ground predator this close to a pool counts as "in the vicinity" (short-term risk)
  D_FULL: 0.1, // illustrative: D[predator][prey] at or above this gives full weight (jackal on impala is 0.1); below it the weight scales down
  LONG_PRESENCE_S: 600, // illustrative: seconds of predator presence at a pool that load the long-term risk by one unit
  LONG_TAU_S: 1800, // illustrative: long-term load decays with this time constant (a seasonal map in the field; minutes in a 30-min run)
  KILL_LONG: 0.5, // illustrative: a kill within KILL_RADIUS_M of a pool adds this much long-term load
  KILL_RADIUS_M: 100, // illustrative
  DEFER_S: 30, // illustrative: a thirsty prey animal with a predator in the vicinity of its pool waits this long, then looks again
  MAX_DEFER_S: 300, // illustrative: thirst wins eventually: total waiting per thirst episode is capped
  DRINK_K_SHORT: 0.5, // illustrative: drinking time grows by this per unit of short-term risk (Valeix 2009 abstract: more time accessing water)
  DRINK_K_LONG: 0.5, // illustrative: and by this per unit of long-term risk
  DRINK_FACTOR_MAX: 2, // illustrative: cap on the drinking-time factor
  STEP_S: 1, // illustrative: the ledger looks at predator positions this often (sim seconds)
});
