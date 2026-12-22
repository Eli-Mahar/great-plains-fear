// Desert biome: per-species tables merged into the plains tables (the ids never overlap), plus the desert-only rule tables. Pure data, no imports beyond
// contracts.js and ids.js, so biome.js, sim.js, behave.js, ecology.js and look.js can import it without a cycle. Same export shape as src/river/tables.js and
// src/arctic/tables.js. Every value is illustrative unless a citation is named (the desert evidence gate, RESEARCH §19, is pending; the lead calibrates later).
//
// GUILD NAMES: ecology.js merges every biome's ATTACK_SUCCESS and REFUGE_SAFETY rows unconditionally, so a guild name shared with another biome would change
// that biome's numbers. The river's 'ambusher'/'chaser' and the reef's 'stalker'/'lurker' already carry rows, so the desert uses NEW names for the snakes and
// the cat: 'pitviper', 'colubrid', 'felid'. The owls use their own 'owl' guild since v1.18 (success 0.25, ATTACK_SUCCESS below; before: the plains 'raptor' 0.1); the coyote and kit
// fox the plains 'canid'; the roadrunner the plains 'shrike' (a surface pounce-and-chase hunter that cannot enter burrows).
//
// Mapping onto the model: refuge kinds reuse the shared names (terrain.js features): 'burrow' = kangaroo-rat mound, burrow or rock crevice (MOUND cover),
// 'shrub' = creosote or mesquite canopy (SHRUB), 'tree' = snag or saguaro (SNAG), 'flight' = a dash or a flush, 'herd' = a quail covey.
//
// Tables deliberately omitted (no desert counterpart): reef water/smell/electric, Amazon FLOCK/RELAY/R_HABITAT/SALLY/HAWK_PERCH/MIDDAY, Arctic RUN_S/LISTEN,
// river CUE_*. The signal, clock and giving-up-density rules are the core modules (signal.js, clock.js, gud.js), not tables here.

import { Cover } from '../contracts.js';
import { ID } from './ids.js';

/** Mirrors sim.js SPEEDS: id -> [forage, travel, flee] m/s. All illustrative unless noted. */
export const SPEEDS = Object.freeze({
  [ID.BANNER_KRAT]: [0.3, 1.2, 3.5], // illustrative: bipedal hops; a vertical jump away from a strike is a pose, the speed is a dash
  [ID.MERRIAM_KRAT]: [0.4, 1.5, 4], // illustrative
  [ID.DESERT_POCKET]: [0.2, 0.6, 2.5], // illustrative: quadrupedal dash
  [ID.BAILEY_POCKET]: [0.2, 0.6, 2.5], // illustrative
  [ID.CACTUS_MOUSE]: [0.2, 0.7, 3], // illustrative
  [ID.ROCK_SQUIRREL]: [0.4, 1.2, 5], // illustrative
  [ID.ANTELOPE_SQUIRREL]: [0.5, 1.5, 5.5], // illustrative
  [ID.JACKRABBIT]: [0.6, 2.5, 15], // illustrative: about 15 m/s flee [from memory, check]
  [ID.COTTONTAIL]: [0.4, 1.5, 8], // illustrative
  [ID.QUAIL]: [0.4, 1.2, 7], // illustrative: runs or flushes (the flush is the 'flight' refuge)
  [ID.ROADRUNNER]: [0.8, 2.5, 8], // illustrative: about 8 m/s run [from memory, check]
  [ID.DIAMONDBACK]: [0.05, 0.2, 1.2], // illustrative: an ambusher barely moves; a strike is not a speed
  [ID.MOJAVE]: [0.05, 0.2, 1.2], // illustrative
  [ID.SIDEWINDER]: [0.1, 0.3, 1.8], // illustrative: sidewinding
  [ID.GOPHER_SNAKE]: [0.2, 0.6, 2.2], // illustrative: an active forager
  [ID.GH_OWL]: [1, 9, 14], // illustrative
  [ID.BARN_OWL]: [1, 7, 11], // illustrative: quarters slowly
  [ID.COYOTE]: [1, 3, 12], // illustrative
  [ID.KIT_FOX]: [0.6, 2, 11], // illustrative
  [ID.BOBCAT]: [0.6, 2, 10], // illustrative: a short sprint
});

/**
 * Mirrors sim.js THIRSTY: EMPTY on purpose. There is no free water in this biome: desert rodents (kangaroo rats above all) live on metabolic water from
 * dry seeds and never drink, rabbits and squirrels get water from forage, and the coyote and the birds are not tied to a pool in a 2 km frame. terrain.js
 * pools() returns one dummy dry pool only so the shared pool code has an object, as the river does.
 */
export const THIRSTY = Object.freeze({});

/** Movement classes added to behave.js MOVE (turn: [cruising, sprinting] rad/s; acc, dec m/s^2). All illustrative. New names only. */
export const MOVE = Object.freeze({
  desertHopper: { turn: [4, 10], acc: 8, dec: 12 }, // illustrative: a kangaroo rat's bipedal ricochet: very quick to start, stop and turn
  desertRodent: { turn: [4, 9], acc: 5, dec: 9 }, // illustrative: the plains 'small' profile (pocket mice, cactus mouse, squirrels)
  desertLagomorph: { turn: [3, 7], acc: 6, dec: 9 }, // illustrative: dodging rabbits
  desertQuail: { turn: [5, 9], acc: 7, dec: 12 }, // illustrative: the plains 'bird' profile
  desertRunner: { turn: [4, 8], acc: 5, dec: 8 }, // illustrative: roadrunner
  desertViper: { turn: [1.5, 2.5], acc: 0.6, dec: 1.5 }, // illustrative: the plains 'snake' profile
  desertColubrid: { turn: [2, 3], acc: 0.8, dec: 1.8 }, // illustrative: a gopher snake moves a little faster
  desertRaptor: { turn: [0.8, 1.6], acc: 2.5, dec: 3 }, // illustrative: the plains 'raptor' profile (owls)
  desertCanid: { turn: [2.5, 4.5], acc: 3.5, dec: 6 }, // illustrative: the plains 'canid' profile
  desertFelid: { turn: [3, 6], acc: 4, dec: 6 }, // illustrative: a cat turns and accelerates quickly
});

/** Mirrors behave.js CLASS_OF. */
export const MOVE_CLASS = Object.freeze({
  [ID.BANNER_KRAT]: 'desertHopper', [ID.MERRIAM_KRAT]: 'desertHopper',
  [ID.DESERT_POCKET]: 'desertRodent', [ID.BAILEY_POCKET]: 'desertRodent', [ID.CACTUS_MOUSE]: 'desertRodent',
  [ID.ROCK_SQUIRREL]: 'desertRodent', [ID.ANTELOPE_SQUIRREL]: 'desertRodent',
  [ID.JACKRABBIT]: 'desertLagomorph', [ID.COTTONTAIL]: 'desertLagomorph',
  [ID.QUAIL]: 'desertQuail', [ID.ROADRUNNER]: 'desertRunner',
  [ID.DIAMONDBACK]: 'desertViper', [ID.MOJAVE]: 'desertViper', [ID.SIDEWINDER]: 'desertViper', [ID.GOPHER_SNAKE]: 'desertColubrid',
  [ID.GH_OWL]: 'desertRaptor', [ID.BARN_OWL]: 'desertRaptor',
  [ID.COYOTE]: 'desertCanid', [ID.KIT_FOX]: 'desertCanid', [ID.BOBCAT]: 'desertFelid',
});

/** Mirrors behave.js HERD: loose group following. Only the quail covey flocks (Gambel's quail winter coveys); numbers illustrative. */
export const HERD = Object.freeze({
  [ID.QUAIL]: { comfort: 6, sep: 1, coh: 0.9, align: 0.6, sepW: 1.3, catchUp: 0.6 }, // illustrative: a tight covey
});

/** Mirrors behave.js JINKS: prey that dart on the way to cover. The kangaroo rats ricochet (a bipedal zigzag, Freymiller 2024 direction); illustrative. */
export const JINKS = Object.freeze([ID.BANNER_KRAT, ID.MERRIAM_KRAT, ID.DESERT_POCKET, ID.BAILEY_POCKET, ID.CACTUS_MOUSE, ID.COTTONTAIL, ID.JACKRABBIT]);

/** Mirrors behave.js BOUT: [[stepping s], [feeding s]]. All illustrative. */
export const BOUT = Object.freeze({
  [ID.BANNER_KRAT]: [[0.5, 2], [2, 6]], // illustrative: hop, then harvest seed
  [ID.MERRIAM_KRAT]: [[0.5, 2], [2, 6]], // illustrative
  [ID.DESERT_POCKET]: [[0.5, 2], [2, 7]], // illustrative
  [ID.BAILEY_POCKET]: [[0.5, 2], [2, 7]], // illustrative
  [ID.CACTUS_MOUSE]: [[0.5, 2], [2, 6]], // illustrative
  [ID.ROCK_SQUIRREL]: [[1, 4], [3, 10]], // illustrative
  [ID.ANTELOPE_SQUIRREL]: [[1, 3], [2, 6]], // illustrative
  [ID.JACKRABBIT]: [[2, 6], [4, 12]], // illustrative
  [ID.COTTONTAIL]: [[2, 6], [4, 12]], // illustrative
  [ID.QUAIL]: [[2, 6], [3, 9]], // illustrative: a covey scratches and walks
  [ID.ROADRUNNER]: [[3, 8], [1, 3]], // illustrative: runs, stops, scans
  [ID.GOPHER_SNAKE]: [[6, 18], [1, 3]], // illustrative: an active forager moves between burrow checks
  [ID.COYOTE]: [[10, 25], [1, 3]], // illustrative: a trot between stops
  [ID.KIT_FOX]: [[6, 18], [1, 3]], // illustrative
  [ID.BOBCAT]: [[8, 20], [1, 3]], // illustrative: slow stalking steps
});

/** Mirrors behave.js REST (wakeF must stay below sim.js SIM.ALERT_F 0.2). All illustrative. The ambushers lie coiled for long spells (the real ambush is hooks.js). */
export const REST = Object.freeze({
  [ID.BANNER_KRAT]: { every: [60, 180], dur: [10, 40], rise: 0.4, wakeF: 0.1, kind: 'curl' },
  [ID.MERRIAM_KRAT]: { every: [60, 180], dur: [10, 40], rise: 0.4, wakeF: 0.1, kind: 'curl' },
  [ID.DESERT_POCKET]: { every: [60, 180], dur: [10, 40], rise: 0.4, wakeF: 0.1, kind: 'curl' },
  [ID.BAILEY_POCKET]: { every: [60, 180], dur: [10, 40], rise: 0.4, wakeF: 0.1, kind: 'curl' },
  [ID.CACTUS_MOUSE]: { every: [60, 180], dur: [10, 40], rise: 0.4, wakeF: 0.1, kind: 'curl' },
  [ID.ROCK_SQUIRREL]: { every: [100, 260], dur: [20, 70], rise: 0.3, wakeF: 0.12, kind: 'loaf' },
  [ID.ANTELOPE_SQUIRREL]: { every: [80, 220], dur: [15, 50], rise: 0.3, wakeF: 0.12, kind: 'loaf' },
  [ID.JACKRABBIT]: { every: [100, 300], dur: [20, 70], rise: 0.3, wakeF: 0.12, kind: 'loaf' },
  [ID.COTTONTAIL]: { every: [100, 300], dur: [20, 70], rise: 0.3, wakeF: 0.12, kind: 'loaf' },
  [ID.QUAIL]: { every: [80, 240], dur: [15, 50], rise: 0.2, wakeF: 0.15, kind: 'loaf' },
  [ID.ROADRUNNER]: { every: [120, 320], dur: [20, 70], rise: 0.3, wakeF: 0.15, kind: 'loaf' },
  [ID.DIAMONDBACK]: { every: [60, 200], dur: [120, 400], rise: 0.4, wakeF: 0.1, kind: 'curl' },
  [ID.MOJAVE]: { every: [60, 200], dur: [120, 400], rise: 0.4, wakeF: 0.1, kind: 'curl' },
  [ID.SIDEWINDER]: { every: [60, 200], dur: [120, 400], rise: 0.4, wakeF: 0.1, kind: 'curl' },
  [ID.GOPHER_SNAKE]: { every: [120, 320], dur: [30, 90], rise: 0.4, wakeF: 0.1, kind: 'curl' },
  [ID.GH_OWL]: { every: [240, 600], dur: [60, 160], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // a perched owl sits between hunts
  [ID.BARN_OWL]: { every: [200, 500], dur: [40, 120], rise: 0.3, wakeF: 0.15, kind: 'loaf' },
  [ID.COYOTE]: { every: [160, 420], dur: [35, 100], rise: 0.8, wakeF: 0.1, kind: 'curl' },
  [ID.KIT_FOX]: { every: [160, 420], dur: [35, 100], rise: 0.8, wakeF: 0.1, kind: 'curl' },
  [ID.BOBCAT]: { every: [200, 500], dur: [50, 150], rise: 0.6, wakeF: 0.1, kind: 'curl' },
});

/**
 * Mirrors ecology.js GUILD (which hunting guild sets which refuges protect prey). See the header for why most names are new.
 *  - diamondback, Mojave, sidewinder -> 'pitviper': ambushers that lie at a runway or burrow mouth. The ambush itself (site choice, waiting, strike) is
 *    hooks.js and wire.js, and the strike resolves in signal.strikeOutcome, so the 'pitviper' rows below are never read by the sim's capture roll
 *    (wire.control handles every pit viper in forage mode). They stay because every guild needs a row (contracts test); values illustrative;
 *  - gopher snake -> 'colubrid': an active forager that enters burrows (a mound does not protect against it);
 *  - great horned and barn owl -> 'owl' (v1.18; was the plains 'raptor' guild, success 0.1, Cresswell 1996, which suits hawks and eagles, not owls:
 *    0 owl kills in 15 min over seeds 1-6). The rate is ATTACK_SUCCESS.owl below; the moon changes it through clock.js, not here;
 *  - coyote, kit fox -> 'canid' (plains); bobcat -> 'felid' (stalks from cover: shrub protects little);
 *  - roadrunner -> 'shrike' (plains): a surface pounce-and-chase hunter that cannot dig or enter a burrow.
 */
export const GUILD = Object.freeze({
  [ID.DIAMONDBACK]: 'pitviper', [ID.MOJAVE]: 'pitviper', [ID.SIDEWINDER]: 'pitviper',
  [ID.GOPHER_SNAKE]: 'colubrid',
  [ID.GH_OWL]: 'owl', [ID.BARN_OWL]: 'owl',
  [ID.COYOTE]: 'canid', [ID.KIT_FOX]: 'canid',
  [ID.BOBCAT]: 'felid',
  [ID.ROADRUNNER]: 'shrike',
});

/**
 * Desert additions to ecology.js ECO.ATTACK_SUCCESS (one capture attempt, before D and refuge terms). All illustrative; raptor, canid and shrike keep their
 * plains values. A rattlesnake strike at a kangaroo rat that has not seen it often lands, but the bipedal jump escape (Freymiller 2024) is a separate hook roll.
 */
export const ATTACK_SUCCESS = Object.freeze({
  pitviper: 0.5, colubrid: 0.4, felid: 0.3,
  // owl 0.25 (v1.18): wild barn owls (Tyto alba, Swiss farmland, GPS + accelerometer tags) made 24,464 on-the-wing strikes of which 5,830 caught prey (23.8%) and
  // 3,517 strikes from a perch of which 1,042 did (29.6%) (Schalcher et al. 2024 eLife 12:RP87775, full text via Europe PMC; success = a strike followed by a
  // feeding or provisioning event). An Australian barn owl study reports 60% of 55 attacks (McLaughlin & Debus 2025, Aust Field Ornithol 42, abstract only,
  // success undefined), so 0.25 is the conservative end. No per-strike rate for the great horned owl, or for owls on desert rodents, was found (Kotler, Brown &
  // Hasson 1991 Ecology 72:2249 gives predation by aviary owl, not a per-strike rate; abstract only), so the great horned owl shares the barn owl rate: illustrative. The one measured great horned owl figure is fledglings: 13 of 73 attacks on small rodents (17.8%; Smith & Smith 1972 Bird-Banding 43:142, central Utah, 2 newly fledged owls, full text); adults should do at least as well, so 0.25 stands.
  // The 0.1 of the plains 'raptor' guild is Cresswell 1996, raptors hunting birds [from memory, check], not owls on rodents.
  owl: 0.25,
});

/**
 * Desert additions to ecology.js REFUGE_SAFETY, by refuge kind (probability prey in that refuge is safe from the guild). All illustrative; the plains guild
 * rows (raptor, canid, shrike) are not repeated.
 *  - 'pitviper': it waits OUTSIDE the burrow (a mound protects 0.5: it strikes at the entrance), under shrubs (0.5: ambush sites), cannot climb (tree 1),
 *    herd 0.8 (a covey flushes);
 *  - 'colubrid': enters burrows (0.2 as the plains burrower), poor in the open at shrubs (0.9), climbs a little (tree 0.8), cannot catch a dash or a flush;
 *  - 'owl' (v1.18): the plains 'raptor' row values copied (burrow 1, shrub 0.7, tree 0.7, flight 0.8, herd 0.9; illustrative);
 *  - 'felid': a bobcat stalks from cover (shrub 0.6), climbs (tree 0.5), a short sprint (flight 0.9), cannot dig (burrow 0.95).
 */
export const REFUGE_SAFETY = Object.freeze({
  burrow: { pitviper: 0.5, colubrid: 0.2, felid: 0.95, owl: 1 },
  shrub: { pitviper: 0.5, colubrid: 0.9, felid: 0.6, owl: 0.7 },
  tree: { pitviper: 1, colubrid: 0.8, felid: 0.5, owl: 0.7 },
  flight: { pitviper: 1, colubrid: 1, felid: 0.9, owl: 0.8 },
  herd: { pitviper: 0.8, colubrid: 1, felid: 0.8, owl: 0.9 },
});

/** DIG-3: a pit viper coiled at a burrow or mound mouth may strike INTO the burrow at a hidden or sleeping burrower. All illustrative: the direction (rattlesnakes
 *  hunt at rodent burrows and use them) is MEM, no entry rate was read in full (Bouskila 1995 Ecology 76:165 ABS only; Reinert et al. 1984 Copeia not read). P = 0
 *  turns the rule off. The strike lands at 1 - REFUGE_SAFETY.burrow.pitviper (0.5), the table's own pit viper burrow row. The snake does not move (den/site rules untouched). */
export const BURROW_STRIKE = { // not frozen: the direction test sets P = 0
  P: 0.05, // illustrative: chance per check that a coiled pit viper with a burrowed rodent at its mouth strikes into the burrow
  CHECK_S: 10, // illustrative: seconds between checks while a burrower is in reach
  REACH_M: 1, // illustrative: the coil lies SITE_OFFSET_M (0.6 m) off the entrance; the strike reaches the mouth from there
};

/** Interaction rules (same shape as src/savanna/tables.js TRAITS). None here: the snake-signal rules are signal.js and hooks.js, not a species trait. */
export const TRAITS = Object.freeze({});

/** Mirrors ecology.js SCAVENGERS: the coyote and the kit fox come to kills; illustrative. */
export const SCAVENGERS = Object.freeze([ID.COYOTE, ID.KIT_FOX]);

/** Desert overrides of ecology.js ECO. Open ground with sparse shrubs: sight lines a little shorter than the plains' for a ground hunter, owls hunt by ear and sight from a perch. Illustrative. */
export const ECO = Object.freeze({
  DETECT_R_M: { ground: 50, air: 150 }, // illustrative: shrubs break sight lines on the ground
  SEARCH_R_M: { ground: 100, air: 220, perch: 90 }, // illustrative: an owl scans from a perch; a ground hunter works the runways
  ATTACK_R_M: { ground: 12, air: 40, perch: 60 }, // illustrative
  ASSOC_JOIN_R_M: 150, // illustrative: no hunting association in release one
  STOOP_MS: 20, // illustrative: the plains raptor stoop
});
/** Reuses the plains anchor (Suraci et al. 2016, raccoon, 0.66, src/fear.js); the giving-up-density grid (gud.js) is the desert's own measure of fear. */
export const MAX_FORAGE_REDUCTION = 0.66;

/** Predator -> prey pairs whose capture is disabled while D stays positive. None in release one (the roadrunner takes small snakes as an aside, so it stays capturable). */
export const NO_CAPTURE = Object.freeze({});

/**
 * Mirrors biome.js PLAINS_ROLES. What each role drives in sim.js: raptor = the overflight scenario's flier (and perch site picks); groundPredator = the dusk
 * approach; digger and follower = the badger-coyote association (null here: no digging hunter paired with a follower, as the river and Arctic); sentinel =
 * the alarm caller the scripted predator triggers (the nearest one calls).
 */
export const ROLES = Object.freeze({
  raptor: ID.GH_OWL, // the overflight becomes a great horned owl pass at night
  groundPredator: ID.COYOTE, // the dusk approach becomes a desert coyote
  digger: null,
  follower: null,
  sentinel: ID.QUAIL, // Gambel's quail give loud covey alarms
});

/** Mirrors biome.js PLAINS_LABELS: the plains scenario ids stay, remapped; plus the desert's own scenario ids (plan §5). */
export const LABELS = Object.freeze({
  scenarios: {
    'eagle-overflight': 'Great horned owl pass',
    'coyote-dusk': 'Coyote at dusk',
    waterhole: 'Waterhole (none in this biome)',
    'badger-coyote': 'Hunting association (none in this biome)',
    'snake-at-the-mound': 'Snake at the mound',
    'squirrel-flags': 'Squirrel flags at a snake',
    'full-moon': 'Full-moon night',
    'new-moon': 'New-moon night',
    'owl-pass': 'Owl pass',
  },
  landmarks: { colony: 'Mounds', pool: 'Wash', breaks: 'Bajada' },
});

/**
 * Home radius by species (m), overriding the stratum default. All illustrative. Kangaroo rats stay at their mound or burrow (a banner-tail's mound is its
 * territory), pocket mice and the cactus mouse close to their shrub or crevice; the hunters range over the frame.
 */
export const HOME_R = Object.freeze({
  [ID.BANNER_KRAT]: 25, [ID.MERRIAM_KRAT]: 40, [ID.DESERT_POCKET]: 30, [ID.BAILEY_POCKET]: 30, [ID.CACTUS_MOUSE]: 25,
  [ID.ROCK_SQUIRREL]: 80, [ID.ANTELOPE_SQUIRREL]: 100, [ID.JACKRABBIT]: 250, [ID.COTTONTAIL]: 80, [ID.QUAIL]: 150, [ID.ROADRUNNER]: 300,
  [ID.DIAMONDBACK]: 40, [ID.MOJAVE]: 50, [ID.SIDEWINDER]: 60, [ID.GOPHER_SNAKE]: 150,
  [ID.GH_OWL]: 500, [ID.BARN_OWL]: 600, [ID.COYOTE]: 800, [ID.KIT_FOX]: 500, [ID.BOBCAT]: 600,
});

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
/** Ground colours by Cover for the desert reading (look.js COVER_COLOR; [r, g, b] 0-1). All illustrative. */
export const COVER_COLOR = Object.freeze({
  [Cover.SHORTGRASS]: hex(0xc2a878), // sandy creosote flat
  [Cover.MIXEDGRASS]: hex(0xb3a06c), // flat with annual grass after rain
  [Cover.TALLGRASS_SWALE]: hex(0x8f8a58), // unused here: the wash has no swale
  [Cover.COLONY_CLIPPED]: hex(0xdac79a), // wash sand: bare
  [Cover.MOUND]: hex(0xa88d62), // kangaroo-rat mounds and burrow aprons: bare, packed, darker
  [Cover.WALLOW]: hex(0xb09060), // unused here
  [Cover.SHRUB]: hex(0x7b8548), // creosote olive
  [Cover.RIPARIAN_TREE]: hex(0x587040), // mesquite and desert willow
  [Cover.WATER]: hex(0x4d6262), // never used: no surface water
  [Cover.SNAG]: hex(0x7a6a50), // saguaro and snags
  [Cover.ROCK]: hex(0x8f7f6c), // desert pavement and bajada rock
});
