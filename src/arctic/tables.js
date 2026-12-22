// Arctic biome: per-species tables merged into the plains tables (the ids never overlap), plus the Arctic-only tables the run clock, fox listening
// and capture hooks read (RUN_S, LISTEN, NO_CAPTURE). Pure data, no imports beyond contracts.js and ids.js, so biome.js, sim.js, behave.js,
// ecology.js and look.js can all import it without a cycle. Every value is illustrative unless a RESEARCH.md section (§17) is cited; RESEARCH §17
// gives directions (and the snow numbers in snow.js), no per-species magnitudes.
//
// Tables deliberately omitted (no Arctic counterpart in release one): reef water, smell and electric tables; the Amazon FLOCK, RELAY, R_HABITAT,
// SALLY, HAWK_PERCH and MIDDAY. THIRSTY and TRAITS are exported empty (no waterhole visits, no sentinel/mob/referential traits). SCAVENGERS lists the raven, gull and wolf
// since the depth pass (ARCTIC-PLAN §12). FOOD_EATERS is not needed (no food grid).
//
// Mapping onto the model (ARCTIC-PLAN §9): alt is height above the ground from FLY_ALT in ids.js. Refuges: 'burrow' = the lemming's tunnels under
// the snow and the ermine's and fox's dens, 'shrub' = willow and hummock cover, 'flight' = a dash or take-off, 'herd' = a goose flock.

import { Cover } from '../contracts.js';
import { ID } from './ids.js';

/** Length of a free run [s]. Illustrative: one run spans the whole melt (ARCTIC-PLAN §9, 15 minutes). The melt clock is snow.js meltAt(t, RUN_S). */
export const RUN_S = 900;

/** Mirrors sim.js SPEEDS: id -> [forage, travel, flee] m/s. All illustrative (the only speed in §17 is the fox's jump at about 4 m/s, Yuk 2024 summary, §17.4). */
export const SPEEDS = Object.freeze({
  [ID.BROWN_LEMMING]: [0.1, 0.4, 2], // illustrative
  [ID.COLLARED_LEMMING]: [0.1, 0.4, 2], // illustrative
  [ID.PTARMIGAN]: [0.3, 1, 5], // illustrative
  [ID.BUNTING]: [0.3, 1.5, 8], // illustrative: hops and runs on the ground, flies to flee
  [ID.GOOSE]: [0.4, 1.2, 6], // illustrative
  [ID.FOX]: [0.8, 2.5, 9], // illustrative: a trot between listening stops
  [ID.ERMINE]: [0.4, 1.5, 7], // illustrative
  [ID.OWL]: [1, 8, 15], // illustrative
  [ID.HAWK]: [1, 9, 16], // illustrative
  [ID.JAEGER]: [1, 10, 18], // illustrative
  // Depth pass (ARCTIC-PLAN §12), all illustrative
  [ID.LONGSPUR]: [0.3, 1.5, 8], // illustrative
  [ID.PLOVER]: [0.5, 1.5, 10], // illustrative: runs, then flies
  [ID.SANDPIPER]: [0.4, 1.5, 9], // illustrative
  [ID.GULL]: [1, 10, 16], // illustrative
  [ID.PJAEGER]: [1, 11, 19], // illustrative
  [ID.RAVEN]: [1, 9, 15], // illustrative
  [ID.GYRFALCON]: [1, 12, 25], // illustrative: fast aerial pursuit
  [ID.HARE]: [0.5, 2, 17], // illustrative: a hare bolts at about 60 km/h
  [ID.MUSKOX]: [0.3, 1.2, 11], // illustrative: grazes slowly, charges fast
  [ID.WOLF]: [1, 2.5, 13], // illustrative: a coursing pack
});

/** Mirrors sim.js THIRSTY: no species visits the lake on a schedule in release one (illustrative omission). */
export const THIRSTY = Object.freeze({});

/** Movement classes added to behave.js MOVE (turn: [cruising, sprinting] rad/s; acc, dec m/s^2). All illustrative. Names are new, so they never override a plains class. */
export const MOVE = Object.freeze({
  lemming: { turn: [4, 9], acc: 5, dec: 9 }, // illustrative: the plains 'small' profile
  tundraGroundBird: { turn: [4, 8], acc: 5, dec: 9 }, // illustrative: ptarmigan runs and hides
  tundraSmallBird: { turn: [5, 9], acc: 7, dec: 12 }, // illustrative: the plains 'bird' profile
  goose: { turn: [2, 4], acc: 2.5, dec: 4 }, // illustrative: heavy walker
  arcticCanid: { turn: [2.5, 4.5], acc: 3.5, dec: 6 }, // illustrative: the plains 'canid' profile
  mustelid: { turn: [4, 9], acc: 5, dec: 9 }, // illustrative: quick, flexible
  tundraRaptor: { turn: [0.8, 1.6], acc: 2.5, dec: 3 }, // illustrative: the plains 'raptor' profile (owl, hawk, jaeger)
  // Depth pass: new names only
  tundraFalcon: { turn: [1.2, 2.5], acc: 4, dec: 4 }, // illustrative: gyrfalcon, quicker than the raptor profile
  tundraCorvid: { turn: [2, 4.5], acc: 4, dec: 5 }, // illustrative: raven and gull, agile fliers
  hare: { turn: [3, 7], acc: 6, dec: 9 }, // illustrative: quick, dodging
  muskox: { turn: [1, 2], acc: 1.5, dec: 3 }, // illustrative: a heavy walker, slow to turn
});

/** Mirrors behave.js CLASS_OF. */
export const MOVE_CLASS = Object.freeze({
  [ID.BROWN_LEMMING]: 'lemming', [ID.COLLARED_LEMMING]: 'lemming',
  [ID.PTARMIGAN]: 'tundraGroundBird', [ID.BUNTING]: 'tundraSmallBird', [ID.GOOSE]: 'goose',
  [ID.FOX]: 'arcticCanid', [ID.ERMINE]: 'mustelid',
  [ID.OWL]: 'tundraRaptor', [ID.HAWK]: 'tundraRaptor', [ID.JAEGER]: 'tundraRaptor',
  [ID.LONGSPUR]: 'tundraSmallBird', [ID.PLOVER]: 'tundraGroundBird', [ID.SANDPIPER]: 'tundraGroundBird',
  [ID.GULL]: 'tundraCorvid', [ID.RAVEN]: 'tundraCorvid', [ID.PJAEGER]: 'tundraRaptor', [ID.GYRFALCON]: 'tundraFalcon',
  [ID.HARE]: 'hare', [ID.MUSKOX]: 'muskox', [ID.WOLF]: 'arcticCanid',
});

/** Mirrors behave.js HERD: loose group following. Buntings and geese flock (goose colony, ARCTIC-PLAN §4; RESEARCH §17.9); numbers illustrative. */
export const HERD = Object.freeze({
  [ID.BUNTING]: { comfort: 12, sep: 2, coh: 0.7, align: 0.4, sepW: 1.2, catchUp: 0.5 }, // illustrative
  [ID.GOOSE]: { comfort: 15, sep: 3, coh: 0.8, align: 0.5, sepW: 1.3, catchUp: 0.5 }, // illustrative
  [ID.PTARMIGAN]: { comfort: 10, sep: 2, coh: 0.5, align: 0.3, sepW: 1.2, catchUp: 0.4 }, // illustrative: loose coveys
  // Depth pass (illustrative; the muskox ring itself is herd.js, this is only the grazing cohesion)
  [ID.MUSKOX]: { comfort: 8, sep: 2.5, coh: 1.0, align: 0.7, sepW: 1.2, catchUp: 0.8 }, // illustrative: a tight herd, calves inside
  [ID.HARE]: { comfort: 14, sep: 3, coh: 0.5, align: 0.3, sepW: 1.2, catchUp: 0.4 }, // illustrative: a loose group of hares
  [ID.WOLF]: { comfort: 25, sep: 4, coh: 0.6, align: 0.5, sepW: 1.2, catchUp: 0.7 }, // illustrative: a pack travels together (Mech 2007: the pack split to approach, qualitative)
});

/** Mirrors behave.js JINKS: small prey that dart on the way to cover. Lemmings dart for a tunnel entrance or a hummock. Illustrative. */
export const JINKS = Object.freeze([ID.BROWN_LEMMING, ID.COLLARED_LEMMING, ID.HARE]); // the hare darts and zigzags (illustrative)

/** Mirrors behave.js BOUT: [[stepping s], [feeding s]]. All illustrative. */
export const BOUT = Object.freeze({
  [ID.BROWN_LEMMING]: [[1, 3], [2, 6]], // illustrative
  [ID.COLLARED_LEMMING]: [[1, 3], [2, 6]], // illustrative
  [ID.PTARMIGAN]: [[2, 6], [3, 9]], // illustrative
  [ID.BUNTING]: [[0.6, 1.5], [1, 3]], // illustrative
  [ID.GOOSE]: [[3, 8], [5, 14]], // illustrative: a grazing walk
  [ID.FOX]: [[10, 25], [1, 3]], // illustrative: a trot between short listening stops (foxes "listened intensely" before jumping, RESEARCH §17.9)
  [ID.ERMINE]: [[2, 6], [1, 3]], // illustrative
  [ID.LONGSPUR]: [[0.6, 1.5], [1, 3]], // illustrative
  [ID.PLOVER]: [[1, 3], [1, 4]], // illustrative: run and stop
  [ID.SANDPIPER]: [[0.6, 1.8], [1, 3]], // illustrative
  [ID.HARE]: [[2, 6], [4, 12]], // illustrative
  [ID.MUSKOX]: [[4, 12], [8, 25]], // illustrative: a slow grazing walk
  [ID.WOLF]: [[10, 25], [1, 3]], // illustrative: a trot between stops
});

/** Mirrors behave.js REST (wakeF must stay below sim.js SIM.ALERT_F 0.2). No hourly activity source under continuous daylight (§17.5); all illustrative. */
export const REST = Object.freeze({
  [ID.BROWN_LEMMING]: { every: [40, 120], dur: [10, 30], rise: 0.2, wakeF: 0.12, kind: 'curl' }, // illustrative
  [ID.COLLARED_LEMMING]: { every: [40, 120], dur: [10, 30], rise: 0.2, wakeF: 0.12, kind: 'curl' }, // illustrative
  [ID.PTARMIGAN]: { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.BUNTING]: { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.GOOSE]: { every: [90, 260], dur: [20, 60], rise: 0.4, wakeF: 0.12, kind: 'loaf' }, // illustrative
  [ID.FOX]: { every: [160, 420], dur: [35, 100], rise: 0.8, wakeF: 0.1, kind: 'curl' }, // illustrative: as the plains coyote and swift fox
  [ID.ERMINE]: { every: [100, 300], dur: [20, 60], rise: 0.5, wakeF: 0.1, kind: 'curl' }, // illustrative
  [ID.OWL]: { every: [240, 600], dur: [30, 90], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // illustrative: a perched owl sits still between hunts
  [ID.HAWK]: { every: [240, 600], dur: [30, 90], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.JAEGER]: { every: [200, 500], dur: [25, 80], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.LONGSPUR]: { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.PLOVER]: { every: [80, 220], dur: [15, 45], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.SANDPIPER]: { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.GULL]: { every: [200, 500], dur: [25, 80], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.PJAEGER]: { every: [200, 500], dur: [25, 80], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.RAVEN]: { every: [200, 500], dur: [25, 80], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.GYRFALCON]: { every: [240, 600], dur: [30, 90], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // illustrative: a perched falcon sits between hunts
  [ID.HARE]: { every: [100, 300], dur: [20, 60], rise: 0.3, wakeF: 0.12, kind: 'loaf' }, // illustrative
  [ID.MUSKOX]: { every: [200, 500], dur: [40, 120], rise: 0.3, wakeF: 0.12, kind: 'loaf' }, // illustrative: ruminating
  [ID.WOLF]: { every: [160, 420], dur: [35, 100], rise: 0.8, wakeF: 0.1, kind: 'curl' }, // illustrative
});

/**
 * Mirrors ecology.js GUILD. No new guild names: ecology.js may not be edited and the cited success rate exists only for raptors.
 *  - snowy owl, rough-legged hawk, long-tailed jaeger -> 'raptor': the cited raptor attack success applies (0.1, Cresswell 1996; RESEARCH §11).
 *    'falcon' (same 0.1, different refuge safety) was not chosen for the jaeger: the model's 'falcon' means fast aerial pursuit of flushed birds,
 *    and the jaeger mostly takes lemmings and nests on the surface (plan §4).
 *  - arctic fox -> 'canid' (success 0.3, illustrative): the same guild as the plains coyote and swift fox. The fox's snow attacks (plunge, dig) use
 *    their own rules in snow.js foxAttack; this guild only governs its surface chases (ptarmigan) and how refuges protect prey from it.
 *  - ermine -> 'burrower' (success 0.4, illustrative): the plains black-footed ferret's guild, the closest existing guild to a weasel that enters
 *    tunnels (the lemming's 'burrow' refuge protects only 0.2 against it, so a lemming cannot hide from an ermine in its own tunnel; direction
 *    RESEARCH §17.3, §17.9: ermine success was unaffected by snow depth). Under the snow its attack runs through snow.js ermineAttack.
 *  Depth pass (ARCTIC-PLAN §12): parasitic jaeger -> 'raptor' (it hunts lemmings and small birds on the surface), gyrfalcon -> 'falcon' (the
 *  plains 'falcon' guild exists: ptarmigan flushing pursuit), arctic wolf -> 'canid'. The GLAUCOUS GULL and COMMON RAVEN are deliberately NOT in
 *  GUILD: they are pure egg predators and scavengers (Bêty 2002: avian predators never attacked a sitting female; Careau 2007: raven raids caches),
 *  so they never start an adult-prey hunt (sim.js hunts only for GUILD members). Their egg predation is nests.js, their fear value is D_SPARSE only.
 */
export const GUILD = Object.freeze({
  [ID.OWL]: 'raptor', [ID.HAWK]: 'raptor', [ID.JAEGER]: 'raptor',
  [ID.FOX]: 'canid',
  [ID.ERMINE]: 'burrower',
  [ID.PJAEGER]: 'raptor', // depth pass: takes lemmings and small birds like the long-tailed jaeger
  [ID.GYRFALCON]: 'falcon', // depth pass: fast aerial pursuit (flight refuge protects only 0.4 against it, REFUGE_SAFETY plains table)
  [ID.WOLF]: 'canid', // depth pass: coursing on the ground
});

/**
 * Arctic additions to ecology.js REFUGE_SAFETY, by refuge kind. None: every guild used here (raptor, canid, burrower) already exists in the
 * plains table, so the plains values apply (burrow: raptor 1, canid 0.95, burrower 0.2; shrub: raptor 0.7, canid 0.9, burrower 0.9; flight:
 * raptor 0.8; herd: raptor 0.9, canid 0.8, burrower 1). Kept so the merge shape matches the other biomes.
 */
export const REFUGE_SAFETY = Object.freeze({ burrow: {}, shrub: {}, tree: {}, flight: {}, herd: {} });

/** Interaction rules (same shape as src/savanna/tables.js TRAITS). None in release one. */
export const TRAITS = Object.freeze({});

/**
 * Mirrors ecology.js SCAVENGERS: raven, gull and wolf come to kills (Careau 2007: ravens raid fox caches; following wolves to kills is common in the
 * literature, memory, not verified here). Which kills exist is the sim's; illustrative.
 */
export const SCAVENGERS = Object.freeze([ID.RAVEN, ID.GULL, ID.WOLF]);

/** Arctic overrides of ecology.js ECO. The tundra is open (no foliage, no water), so the plains ranges apply; listed here so the lead can change them without touching ecology.js. Illustrative. */
export const ECO = Object.freeze({
  DETECT_R_M: { ground: 60, air: 150 }, // illustrative: same as the plains defaults
  SEARCH_R_M: { ground: 150, air: 260, perch: 70 }, // illustrative: same as the plains defaults
  ATTACK_R_M: { ground: 15, air: 45, perch: 70 }, // illustrative: same as the plains defaults
  ASSOC_JOIN_R_M: 150, // illustrative: no hunting association in release one
  STOOP_MS: 20, // illustrative: the plains raptor stoop
});
/** Reuses the plains anchor (Suraci et al. 2016, raccoon, 0.66, src/fear.js); no better anchor for tundra animals was found. */
export const MAX_FORAGE_REDUCTION = 0.66; // plains anchor reused (Suraci 2016, RESEARCH §11); no Arctic anchor in RESEARCH §17

/**
 * Fox listening (src/arctic/hooks.js): while hunting, the fox stops and listens for listenS seconds every everyS seconds, locating a lemming
 * within radiusM through the snow with snow.js canLocate. Direction: foxes "listened intensely" before jumping (Bilodeau 2013, RESEARCH §17.9; red fox
 * hunting by ear under snow, Červený 2011, §17.4). The intervals and the radius are illustrative; the radius is a search bound, not a hearing
 * range (hearing is snow.js canLocate against the audiogram).
 */
export const LISTEN = Object.freeze({
  everyS: [20, 60], // illustrative
  listenS: [4, 10], // illustrative
  radiusM: 40, // illustrative
});

/**
 * Predator -> prey pairs whose capture is disabled while D stays positive (fear still applies). The arctic fox is perceived danger to the goose
 * only: foxes were the main predator of goose NESTS (eggs, Tremblay 1997; Bêty 2001, RESEARCH §17.9), and no adult-goose predation was found.
 */
export const NO_CAPTURE = Object.freeze({
  // Fox: perceived danger to geese and the small ground nesters, whose real exposure is the nest (nests.js, Bêty 2002, Giroux 2016), not the adult.
  [ID.FOX]: Object.freeze([ID.GOOSE, ID.PLOVER, ID.SANDPIPER, ID.LONGSPUR]),
  // Wolf: muskox calves are lost through herd.js (Mech 2007), not through an adult capture; no adult-goose predation found.
  [ID.WOLF]: Object.freeze([ID.MUSKOX, ID.GOOSE]),
  // Ermine on longspur: nestlings only (no adult capture).
  [ID.ERMINE]: Object.freeze([ID.LONGSPUR]),
});

/** Mirrors biome.js PLAINS_ROLES. digger and follower are null (no hunting association in release one, so those scenarios place nothing). */
export const ROLES = Object.freeze({
  raptor: ID.OWL, // the overflight scenario becomes the snowy owl over open tundra (§17.5)
  groundPredator: ID.FOX, // the dusk approach becomes the arctic fox crossing the valley
  digger: null, // no digging hunter paired with a follower
  follower: null, // no hunting association (the owl-goose nesting association is a spatial effect, not a hunting partnership)
  sentinel: ID.PTARMIGAN, // the alarm caller the scripted owl triggers (rock ptarmigan alarm calls not found, §17.6; placeholder)
});

/** Mirrors biome.js PLAINS_LABELS: same scenario ids as every biome. */
export const LABELS = Object.freeze({
  scenarios: {
    'eagle-overflight': 'Snowy owl over the tundra',
    'coyote-dusk': 'Arctic fox mousing',
    waterhole: 'Lake edge (none in this biome)',
    'badger-coyote': 'Hunting association (none in this biome)',
    'wolf-muskox': 'Wolves meet the muskox herd',
    'lemming-crash': 'Lemming crash: predators turn to the nests',
    'raven-cache': "Raven at the fox's cache",
    'plover-display': 'Plover distraction display',
  },
  landmarks: { colony: 'Lemming meadow', pool: 'Lake', breaks: 'Ridge drifts' },
});

/**
 * Home radius by species (m), overriding the stratum default. All illustrative: RESEARCH §17 gives no ranges. Lemmings stay close to their
 * nests and tunnels; the goose figure is the nesting colony, the raptors range widely.
 */
export const HOME_R = Object.freeze({
  [ID.BROWN_LEMMING]: 20, // illustrative
  [ID.COLLARED_LEMMING]: 20, // illustrative
  [ID.PTARMIGAN]: 120, // illustrative
  [ID.BUNTING]: 100, // illustrative
  [ID.GOOSE]: 200, // illustrative: a nesting colony
  [ID.FOX]: 600, // illustrative
  [ID.ERMINE]: 100, // illustrative
  [ID.OWL]: 400, // illustrative
  [ID.HAWK]: 400, // illustrative
  [ID.JAEGER]: 400, // illustrative
  [ID.LONGSPUR]: 80, // illustrative: a nesting territory
  [ID.PLOVER]: 120, // illustrative
  [ID.SANDPIPER]: 100, // illustrative
  [ID.GULL]: 400, // illustrative: ranges from its islet
  [ID.PJAEGER]: 400, // illustrative
  [ID.RAVEN]: 500, // illustrative
  [ID.GYRFALCON]: 600, // illustrative
  [ID.HARE]: 200, // illustrative
  [ID.MUSKOX]: 300, // illustrative: a herd grazing the upland
  [ID.WOLF]: 800, // illustrative
});

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
/** Ground colours by Cover for the snow-free tundra reading (look.js COVER_COLOR; [r, g, b] 0-1). The snow layer is drawn over these. All illustrative. */
export const COVER_COLOR = Object.freeze({
  [Cover.SHORTGRASS]: hex(0x8a8466), // lichen and dry moss on ridges
  [Cover.MIXEDGRASS]: hex(0x7c8454), // mesic tundra: sedge, moss, dwarf shrubs
  [Cover.TALLGRASS_SWALE]: hex(0x5f7a48), // wet sedge meadow
  [Cover.COLONY_CLIPPED]: hex(0x6e8a4e), // grazed lemming and goose meadow
  [Cover.MOUND]: hex(0x7a6e55), // hummocks and polygon rims
  [Cover.WALLOW]: hex(0x5a5a46), // wet polygon troughs
  [Cover.SHRUB]: hex(0x5b6a3c), // dwarf willow thickets
  [Cover.RIPARIAN_TREE]: hex(0x4f5f35), // tall willow along the river (no trees in release one)
  [Cover.WATER]: hex(0x3d5560), // lake and river
  [Cover.SNAG]: hex(0x6a5f50), // driftwood and old bones
  [Cover.ROCK]: hex(0x8a8a86), // gravel bars and outcrops
});
