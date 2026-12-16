// Amazon biome: per-species tables merged into the plains tables (the ids never overlap), plus the Amazon-only tables the flock, relay and
// capture hooks read (FLOCK, R_HABITAT, NO_CAPTURE). Pure data, no imports beyond contracts.js and ids.js, so biome.js, sim.js,
// behave.js, ecology.js and look.js can all import it without a cycle. Every value is illustrative unless a RESEARCH.md section (§16)
// is cited; the papers that would fix magnitudes are still unread (RESEARCH §16.6), so cited values are DIRECTIONS.
//
// REEF tables deliberately omitted here (water, smell and electric channels do not exist in a forest; the Amazon cues are air sound plus
// foliage loss, src/amazon/cues.js): CLEAN_RANGE_M (cleaning stations), ELECTRO, TAXON, PROBE_R_M (electric sense), FAMILY, SMELL_R,
// SMELL_SHARED_FAMILIES, SMELL_HUNTERS, SECOND_PREDATOR_ESCAPE_X, SECOND_PREDATOR_R_M (smell and kill-site rules), HEARING,
// HEARING_DEFAULT, HEARING_SLOPE_DB_PER_OCT, hearingThreshold (underwater audiograms; sim.js sets them only when UNDERWATER), SWIM_ALT
// (the Amazon takes heights from PERCH_ALT in ids.js). THIRSTY is exported empty and SCAVENGERS empty (no waterhole visits or kill
// scavenging among these species).
//
// Mapping onto the model (AMAZON-PLAN §9): alt is height above the ground from PERCH_ALT. Refuges: 'shrub' = dense understory (Cover.SHRUB),
// 'tree' = tree crowns (Cover.RIPARIAN_TREE), 'flight' = a dash.

import { Cover } from '../contracts.js';
import { ID } from './ids.js';

/** Mirrors sim.js SPEEDS: id -> [forage, travel, flee] m/s. All illustrative (small understory birds hop and flit; not measured). */
export const SPEEDS = Object.freeze({
  [ID.DUSKY]: [0.4, 1.5, 6], // illustrative
  [ID.SLATE]: [0.4, 1.5, 6], // illustrative
  [ID.LONGWING]: [0.4, 1.5, 6], // illustrative
  [ID.WHITEFLANK]: [0.4, 1.5, 6], // illustrative
  [ID.NUNBIRD]: [0.2, 1.2, 8], // illustrative: perch-and-sally
  [ID.TAMARIN]: [0.6, 1.5, 5], // illustrative: leaps through the subcanopy
  [ID.HAWK]: [1.0, 8, 15], // illustrative: an accipiter's dash through forest
  // Depth pass (AMAZON-PLAN §12), all illustrative
  [ID.EMPEROR]: [0.6, 1.5, 5], // as the saddleback
  [ID.TITI]: [0.4, 1.2, 5],
  [ID.CAPUCHIN]: [0.6, 1.8, 6],
  [ID.SHRIKE_TANAGER]: [0.4, 1.5, 7],
  [ID.GREY_ANTWREN]: [0.4, 1.5, 6],
  [ID.ANTBIRD]: [0.3, 1.2, 6],
  [ID.WOODCREEPER]: [0.3, 1.2, 6],
  [ID.TRUMPETER]: [0.6, 1.5, 6],
  [ID.PECCARY]: [0.6, 1.5, 6], // herds walk and root; a flight is a short run
  [ID.FOREST_FALCON]: [0.8, 6, 14], // an ambush falcon, fast through trunks
  [ID.HARPY]: [0.8, 10, 18],
  [ID.OCELOT]: [0.5, 1.5, 8], // a stalker: slow approach, a short sprint
  [ID.BOA]: [0.05, 0.1, 0.5], // coiled on a low branch (a fixed site, see terrain.js boaSites)
});

/** Mirrors sim.js THIRSTY: no species visits the oxbow on a schedule in release one (illustrative omission). */
export const THIRSTY = Object.freeze({});

/** Movement classes added to behave.js MOVE (turn: [cruising, sprinting] rad/s; acc, dec m/s^2). All illustrative. */
export const MOVE = Object.freeze({
  understoryBird: { turn: [5, 10], acc: 7, dec: 12 }, // illustrative: flits and hops between twigs
  canopyBird: { turn: [3, 7], acc: 5, dec: 8 }, // illustrative: nunbird sallies from a perch
  arboreal: { turn: [3, 6], acc: 4, dec: 6 }, // illustrative: tamarin leaps and runs along branches
  accipiter: { turn: [2.0, 4.0], acc: 4, dec: 6 }, // illustrative: short wings, tight turns among trunks
  groundBird: { turn: [3, 6], acc: 4, dec: 7 }, // illustrative: trumpeter on the floor
  groundMammal: { turn: [2, 4], acc: 3, dec: 5 }, // illustrative: peccary herd
  felid: { turn: [2.5, 5], acc: 4, dec: 7 }, // illustrative: ocelot stalk and sprint
  eagle: { turn: [1.0, 2.0], acc: 3, dec: 4 }, // illustrative: harpy among the crowns
  treeSnake: { turn: [1.5, 2.5], acc: 0.6, dec: 1.5 }, // illustrative: boa
});

/** Mirrors behave.js CLASS_OF. */
export const MOVE_CLASS = Object.freeze({
  [ID.DUSKY]: 'understoryBird', [ID.SLATE]: 'understoryBird', [ID.LONGWING]: 'understoryBird', [ID.WHITEFLANK]: 'understoryBird',
  [ID.NUNBIRD]: 'canopyBird', [ID.TAMARIN]: 'arboreal', [ID.HAWK]: 'accipiter',
  [ID.EMPEROR]: 'arboreal', [ID.TITI]: 'arboreal', [ID.CAPUCHIN]: 'arboreal',
  [ID.SHRIKE_TANAGER]: 'canopyBird', [ID.GREY_ANTWREN]: 'understoryBird', [ID.ANTBIRD]: 'understoryBird', [ID.WOODCREEPER]: 'understoryBird',
  [ID.TRUMPETER]: 'groundBird', [ID.PECCARY]: 'groundMammal', [ID.FOREST_FALCON]: 'accipiter', [ID.HARPY]: 'eagle',
  [ID.OCELOT]: 'felid', [ID.BOA]: 'treeSnake',
});

/**
 * Mirrors behave.js HERD: loose group following. Flock birds stay within FLOCK.cohesionM of the flock centre (mixed-species flocks hold
 * together, RESEARCH §16.2); numbers illustrative. Tamarins travel as a group (reported groups 2-9, RESEARCH §16.3).
 */
export const HERD = Object.freeze({
  [ID.DUSKY]: { comfort: 10, sep: 2, coh: 0.7, align: 0.4, sepW: 1.2, catchUp: 0.5 }, // illustrative
  [ID.SLATE]: { comfort: 10, sep: 2, coh: 0.7, align: 0.4, sepW: 1.2, catchUp: 0.5 }, // illustrative
  [ID.LONGWING]: { comfort: 8, sep: 2, coh: 0.9, align: 0.5, sepW: 1.2, catchUp: 0.6 }, // illustrative: follows the sentinel (RESEARCH §16.2)
  [ID.WHITEFLANK]: { comfort: 8, sep: 2, coh: 0.8, align: 0.5, sepW: 1.2, catchUp: 0.5 }, // illustrative
  [ID.TAMARIN]: { comfort: 12, sep: 2, coh: 0.9, align: 0.6, sepW: 1.3, catchUp: 0.6 }, // illustrative
  // Depth pass, all illustrative
  [ID.EMPEROR]: { comfort: 12, sep: 2, coh: 0.9, align: 0.6, sepW: 1.3, catchUp: 0.6 }, // joins the tamarin group (Heymann 1990: 72-82% of sightings in mixed troops); same parameters, so one group
  [ID.TITI]: { comfort: 6, sep: 1.5, coh: 0.9, align: 0.5, sepW: 1.2, catchUp: 0.6 }, // a pair or small family (Dolotovskaya 2019: groups of 3-4)
  [ID.CAPUCHIN]: { comfort: 15, sep: 2, coh: 0.8, align: 0.5, sepW: 1.2, catchUp: 0.5 }, // a troop (7-30, Wheeler 2010)
  [ID.PECCARY]: { comfort: 8, sep: 1.5, coh: 1.0, align: 0.8, sepW: 1.2, catchUp: 0.8 }, // a tight herd (tens to over 100, Kiltie & Terborgh 1983 summary)
  [ID.TRUMPETER]: { comfort: 8, sep: 1.5, coh: 0.8, align: 0.5, sepW: 1.2, catchUp: 0.6 }, // a foraging group of about six (Seddon 2002)
  [ID.GREY_ANTWREN]: { comfort: 8, sep: 2, coh: 0.8, align: 0.5, sepW: 1.2, catchUp: 0.5 }, // a flock follower, as the white-flanked
  [ID.SHRIKE_TANAGER]: { comfort: 10, sep: 2, coh: 0.7, align: 0.4, sepW: 1.2, catchUp: 0.5 }, // a canopy flock pair
});

/** Mirrors behave.js JINKS: small prey that dart on the way to cover (flock birds dart into dense understory). Illustrative. */
export const JINKS = Object.freeze([ID.DUSKY, ID.SLATE, ID.LONGWING, ID.WHITEFLANK, ID.GREY_ANTWREN, ID.ANTBIRD, ID.WOODCREEPER, ID.SHRIKE_TANAGER]); // depth pass adds the four new small birds (illustrative)

/** Mirrors behave.js BOUT: [[stepping s], [feeding s]]. Leaf-gleaning understory birds alternate hops and pecks. All illustrative. */
export const BOUT = Object.freeze({
  [ID.LONGWING]: [[1, 3], [1, 3]], // illustrative
  [ID.WHITEFLANK]: [[1, 3], [1, 3]], // illustrative
  [ID.DUSKY]: [[1, 4], [1, 3]], // illustrative
  [ID.SLATE]: [[1, 4], [1, 3]], // illustrative
  // 2026-11-13 behaviour pass (RESEARCH §16.7). The nunbird is a sit-and-wait sallier: it perches motionless for long spells and flies out
  // briefly to take flying prey, often returning to the same perch (BirdLife-style species account; direction only, abstract-level source).
  // The "feeding" share is the perched wait (no movement), the "stepping" share the sally and the move to a new perch. Seconds illustrative.
  [ID.NUNBIRD]: [[1, 3], [12, 40]], // illustrative
  // The saddle-back tamarin alternates short travel-and-search hops with pauses to take prey and fruit; insect foraging was 45% of its
  // time budget (Soini 1987 as reported in a search summary, RESEARCH §16.7). Seconds illustrative.
  [ID.TAMARIN]: [[2, 6], [3, 10]], // illustrative
  // Depth pass, all illustrative (seconds)
  [ID.EMPEROR]: [[2, 6], [3, 10]], // as the saddleback
  [ID.TITI]: [[2, 6], [3, 10]],
  [ID.CAPUCHIN]: [[2, 6], [2, 8]],
  [ID.SHRIKE_TANAGER]: [[1, 3], [2, 8]], // a flycatching sentinel waits between sallies
  [ID.GREY_ANTWREN]: [[1, 3], [1, 3]],
  [ID.ANTBIRD]: [[1, 3], [4, 12]], // perches low over the swarm and drops on flushed prey
  [ID.WOODCREEPER]: [[1, 3], [2, 6]],
  [ID.TRUMPETER]: [[2, 6], [2, 6]],
  [ID.PECCARY]: [[3, 8], [3, 8]], // walks and roots
  [ID.OCELOT]: [[5, 15], [10, 40]], // a stalk and a long still wait
});

/**
 * Perch-and-sally geometry (sim.js forageStep). A sallying species sits still on its perch for the BOUT 'feeding' share (state 'perch') and in
 * the 'stepping' share makes a dash out and back (state 'forage'): outFrac of the dash goes out along a heading, the rest returns to the
 * perch; with probability relocateP the dash ends at the far point instead, which becomes the new perch (the bird drifts across its range
 * from perch to perch). Direction only: nunbirds wait on perches, make short flights to take flying prey and often return to the same
 * perch (species accounts, RESEARCH §16.7). speedMs, outFrac and relocateP are illustrative.
 */
export const SALLY = Object.freeze({
  [ID.NUNBIRD]: { speedMs: 6, outFrac: 0.4, relocateP: 0.2 }, // illustrative
});

/** Mirrors behave.js REST (wakeF must stay below sim.js SIM.ALERT_F 0.2). Perched rests, roost-bound. All illustrative. */
export const REST = Object.freeze({
  [ID.DUSKY]: { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.SLATE]: { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.LONGWING]: { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.WHITEFLANK]: { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.NUNBIRD]: { every: [90, 260], dur: [20, 60], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // illustrative: long still perches
  [ID.TAMARIN]: { every: [120, 320], dur: [25, 70], rise: 0.5, wakeF: 0.12, kind: 'curl' }, // illustrative
  [ID.HAWK]: { every: [240, 600], dur: [30, 90], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // illustrative: a perched hawk preens and sits still between hunts (no time budget read)
  // Depth pass, all illustrative
  [ID.EMPEROR]: { every: [120, 320], dur: [25, 70], rise: 0.5, wakeF: 0.12, kind: 'curl' },
  [ID.TITI]: { every: [120, 300], dur: [30, 90], rise: 0.5, wakeF: 0.12, kind: 'curl' },
  [ID.CAPUCHIN]: { every: [120, 300], dur: [20, 60], rise: 0.4, wakeF: 0.12, kind: 'loaf' },
  [ID.SHRIKE_TANAGER]: { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' },
  [ID.GREY_ANTWREN]: { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' },
  [ID.ANTBIRD]: { every: [90, 240], dur: [10, 30], rise: 0.2, wakeF: 0.15, kind: 'loaf' },
  [ID.WOODCREEPER]: { every: [90, 240], dur: [10, 30], rise: 0.2, wakeF: 0.15, kind: 'loaf' },
  [ID.TRUMPETER]: { every: [120, 300], dur: [20, 60], rise: 0.3, wakeF: 0.15, kind: 'loaf' },
  [ID.PECCARY]: { every: [180, 420], dur: [30, 90], rise: 0.4, wakeF: 0.12, kind: 'curl' },
  [ID.FOREST_FALCON]: { every: [240, 600], dur: [30, 90], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // an ambusher sits still
  [ID.HARPY]: { every: [300, 700], dur: [60, 180], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // a perched eagle sits for long spells
  [ID.OCELOT]: { every: [180, 400], dur: [60, 180], rise: 0.4, wakeF: 0.15, kind: 'curl' },
});

/**
 * Midday rest (sim.js, hours from the sim clock, which starts at HOUR_START). While the clock is inside [from, to] a calm animal's next rest
 * comes sooner (every) and lasts longer (dur). Illustrative: the activity budgets found (45% insect foraging, 32% rest and grooming, Soini 1987
 * via a search summary) give no time of day, so a midday peak is a hypothesis taken from the general habit of tropical primates (RESEARCH §16.7).
 * 2026-11-13 search: no hourly rest data found for any saddleback tamarin; Kupsch et al. 2014 (S. nigrifrons, Peru, full text read bar the last 17%) found prey searching PEAKED 10-14 h,
 * which does not support a midday rest. Kept as an illustrative, unsupported switch; the lead should decide whether to drop it (AMAZON-PLAN §11).
 */
export const MIDDAY = Object.freeze({}); // lead 2026-11-13 (v1.11.1): the tamarin midday rest (11-14 h) was dropped; the only hourly data found (Kupsch et al. 2014) put the foraging peak at 10-14 h. The mechanism stays for a cited window.
/** Clock hour a free Amazon run starts at (illustrative: mid-morning, so a run reaches the midday window within a few sped-up minutes). */
export const HOUR_START = 10.5;

/**
 * The hawk's perch hunting in a free run (sim.js hawkPerchStep; RESEARCH §16.7). Direction: the bicolored hawk hunts mostly from a hidden
 * perch in forest cover and dashes out to take prey (Peregrine Fund species page); 95% of prey are birds (Thorstrom & Quixchan 2000, §16.3).
 * Seconds and heights illustrative. dwellS: how long it sits at one perch before moving on if nothing came into range (the first perch too:
 * a longer first dwell was a 1.1 workaround and is gone, AMAZON-PLAN §11); siteFrac: perches lie within this fraction of a flock territory's radius.
 */
export const HAWK_PERCH = Object.freeze({
  dwellS: [90, 200], // illustrative
  siteFrac: 0.8, // illustrative
  moveSpeedFrac: 1, // multiple of the hawk's travel speed (SPEEDS[1]) used between perches; illustrative
});

/**
 * How a mixed flock answers a bicolored hawk (RESEARCH §16.9; docs/research-drafts/AMZ-1.md). Tigreros-Andrade, Gulman, Novoa, Parra, Blumstein & Martinez 2026,
 * Current Zoology, doi:10.1093/cz/zoag042, full text read (CC BY): 45 trials over 24 flocks, 25 with a live trained bicolored hawk and 20 with a painted glider.
 * participation: "On average, about one-third of the flocking species responded with alarm calls, and this proportion did not differ between treatments"
 *   (beta regression, model vs hawk: -0.022 +/- 0.339, P = 0.949). The unit is the SPECIES: "the proportion of core species (not individual birds) present in the flock
 *   during the pre-trial period that produced at least one alarm call during the post-trial period" (the first minute after the presentation). So it is applied once per
 *   flock x species x hawk pass, never per bird or per second. 0.33 is the paper's "about one-third", rounded, not a fitted value.
 * windowS: "We focused on the first minute following the predator or model presentation" (FT); a species' draw lasts this long, then a new pass redraws.
 * species: the flock species the rate is applied to. The paper's focal species were the Dusky-throated Antshrike (leader), White-flanked Antwren, Gray Antwren
 *   (Myrmotherula menetriesii) and Red-crowned Ant-Tanager; the Long-winged Antwren is named as an obligate follower. The bluish-slate antshrike (the floodplain
 *   leader, not tested) takes its terra firme counterpart's rate: illustrative. The grey antwren, the nunbird, the shrike-tanager, the ant followers and the primates are
 *   left out on the lead's instruction (AMZ-1 brief); the paper tested M. menetriesii, so adding ID.GREY_ANTWREN here is the one-line change if the lead agrees.
 * approachM: "the distance that the predator (live hawk or model) travelled from its release point to its landing or perch location ... averages of 23.42 and 22.36 m
 *   respectively" (Welch's t = 0.51, df = 21.27, P = 0.613); trials with a flight under 15 m were discarded. Recorded here for the scripted hawk's final glide; the model's
 *   scripted approach (terrain.js SCRIPT.hawkIn) is a ~364 m transit from off-stage and is not changed by this item (file not owned).
 * Latency to the first call is species-specific (White-flanked Antwren called sooner to the live hawk, interaction 1.123 +/- 0.305, P = 0.002); the model's detection timing stays
 * illustrative (cues.js DETECT), no latency is fitted.
 */
export const HAWK_FLOCK = Object.freeze({
  participation: 0.33, // Tigreros-Andrade 2026 FT: "about one-third of the flocking species responded with alarm calls"
  windowS: 60, // Tigreros-Andrade 2026 FT: alarm calls counted in "the first minute following the predator or model presentation"
  approachM: 23.42, // Tigreros-Andrade 2026 FT: mean flight distance of the live hawk, release to landing (22.36 m for the model)
  species: Object.freeze([ID.DUSKY, ID.SLATE, ID.WHITEFLANK, ID.LONGWING, ID.GREY_ANTWREN]), // see above; the Gray Antwren (M. menetriesii) is one of the paper's four analysed core species (lead checked the full text 2026-12-15)
});

/**
 * Who depletes the arthropod grid (src/dynamics.js ARTH) and how hard: weight 1 is a full-time insect forager. The flock birds and the
 * tamarin are insect foragers (§16.7). The nunbird takes flying insects flushed by flocks and primates, so it lightly depletes. Illustrative weights.
 */
export const FOOD_EATERS = Object.freeze({
  [ID.DUSKY]: 1, [ID.SLATE]: 1, [ID.LONGWING]: 1, [ID.WHITEFLANK]: 1, // illustrative
  [ID.NUNBIRD]: 0.3, // illustrative
  [ID.TAMARIN]: 1, // illustrative
  // Depth pass: the insectivores of the new roster (illustrative weights; the swarm itself is a separate patch, src/amazon/swarm.js)
  [ID.EMPEROR]: 1, [ID.GREY_ANTWREN]: 1, [ID.ANTBIRD]: 1, [ID.WOODCREEPER]: 1, // full-time insect foragers
  [ID.SHRIKE_TANAGER]: 0.5, // flycatches insects flushed by flock-mates (Munn 1986)
  [ID.TRUMPETER]: 0.3, [ID.PECCARY]: 0.2, // ground foragers that also eat fruit and roots
});

/**
 * Mirrors ecology.js GUILD. Amazon guild: 'ambusher' = a perch-and-dash accipiter that hunts small birds through the understory (RESEARCH
 * §16.2: the flock alarms concern Accipiter and Micrastur ambush raptors). Only the hawk is a predator.
 */
export const GUILD = Object.freeze({ [ID.HAWK]: 'raptor', [ID.FOREST_FALCON]: 'raptor', [ID.HARPY]: 'raptor', [ID.OCELOT]: 'stalker', [ID.BOA]: 'lurker' }); // depth pass: 'stalker' (ATTACK_SUCCESS 0.3) and 'lurker' (0.3) exist in ecology.js ATTACK_SUCCESS and in the merged reef REFUGE_SAFETY rows; both values illustrative // lead 2026-11-13: the plains 'raptor' guild, so the cited raptor attack success (0.1, Cresswell 1996; RESEARCH §15) applies; REFUGE_SAFETY.ambusher below is kept for reference but not merged

/** Refuge safety for the Amazon guild (merged into ecology.js REFUGE_SAFETY by refuge kind). All illustrative, hand-set from natural history. */
export const REFUGE_SAFETY = Object.freeze({
  burrow: { ambusher: 1 }, // unused here (no burrow refuge); a hole stops a hawk
  shrub: { ambusher: 0.85 }, // dense low vegetation stops an accipiter more than open cover; flocks move into it when fearful (Martínez 2018, RESEARCH §16.2); value illustrative
  tree: { ambusher: 0.6 }, // a tree crown is open to a hawk that dashes through; the tamarin is not hunted anyway (NO_CAPTURE)
  flight: { ambusher: 0.4 }, // a dash does not beat an accipiter in forest
  herd: { ambusher: 0.7 }, // a flock helps a little
});

/**
 * Interaction rules (same shape as src/savanna/tables.js TRAITS; sim.js reads them by id). None in release one: the model's sentinel,
 * mob and referential traits are not part of the Amazon community (the flock sentinel is FLOCK, a different mechanism), so this is empty.
 */
export const TRAITS = Object.freeze({});

/** Mirrors ecology.js SCAVENGERS: none. */
export const SCAVENGERS = Object.freeze([]);

/** Amazon overrides of ecology.js ECO. The reef overrode detect/search/attack ranges; forest sight lines are short (cues.js applies foliage loss); illustrative. */
export const ECO = Object.freeze({
  DETECT_R_M: { ground: 25, air: 40 }, // illustrative: visual cues fail beyond ~5-10 m in dense understory (unverified, RESEARCH §16.6 item 7); the ranges here are for hawk detection of prey
  SEARCH_R_M: { ground: 30, air: 60, perch: 40 }, // illustrative: a perched ambush hawk watches a flock territory
  ATTACK_R_M: { ground: 8, air: 15, perch: 20 }, // illustrative
  ASSOC_JOIN_R_M: 15, // illustrative: no hunting association among these species; kept small
  STOOP_MS: 12, // illustrative: an accipiter's descent through the canopy (the plains' raptor stoop is 20 m/s)
});
/** Reuses the plains anchor (Suraci et al. 2016, raccoon, 0.66, src/fear.js); no better anchor for forest birds or primates was found. */
export const MAX_FORAGE_REDUCTION = 0.66; // plains anchor reused (Suraci 2016, RESEARCH §11); no Amazon anchor in RESEARCH §16

/** Mirrors biome.js PLAINS_ROLES. Only raptor and sentinel have counterparts; groundPredator, digger and follower are null (no animal matches, so those scenarios place nothing). */
export const ROLES = Object.freeze({
  raptor: ID.HAWK, // the overflight scenario becomes the hawk's approach
  groundPredator: ID.OCELOT, // the dusk-approach scenario becomes the ocelot walking in over the floor (depth pass, AMAZON-PLAN §12; nothing else reads this role)
  digger: null, // no digging hunter
  follower: null, // no hunting association
  sentinel: ID.DUSKY, // the alarm caller the scripted hawk triggers (the floodplain flocks' sentinel is ID.SLATE; see FLOCK)
});

/** Mirrors biome.js PLAINS_LABELS: same scenario ids as every biome. */
export const LABELS = Object.freeze({
  scenarios: {
    'eagle-overflight': 'Hawk approach',
    'coyote-dusk': 'Ocelot approach',
    waterhole: 'Oxbow visit',
    'badger-coyote': 'Hunting association (none in this biome)',
    // Depth pass (AMAZON-PLAN §12)
    'ocelot-floor': 'Ocelot on the forest floor',
    'harpy-troop': 'Harpy eagle over the troop',
    'army-ants': 'Army-ant swarm passes',
    'false-alarm': 'Shrike-tanager false alarm',
    'titi-boa': 'Titis find a boa',
  },
  landmarks: { colony: 'Flock roost', pool: 'Oxbow', breaks: 'Floodplain edge' },
});

/**
 * Home radius by species (m), overriding the stratum default. Flock birds: sqrt(2.76 ha / pi) ~ 94 m, RESEARCH §16.2 (Martínez et al.
 * 2018: 90% KDE 2.76 ha, SE 0.29, n = 7). Tamarin and nunbird illustrative (tamarin ranges reported from 2.6 to 100 ha, §16.3; nunbird
 * range unknown); the hawk's is large (illustrative).
 */
export const HOME_R = Object.freeze({
  [ID.DUSKY]: 94, // RESEARCH §16.2 (2.76 ha flock home range)
  [ID.SLATE]: 94, // RESEARCH §16.2
  [ID.LONGWING]: 94, // RESEARCH §16.2
  [ID.WHITEFLANK]: 94, // RESEARCH §16.2
  [ID.NUNBIRD]: 150, // illustrative
  [ID.TAMARIN]: 250, // illustrative: a range holding two flock territories (AMAZON-PLAN §5)
  [ID.HAWK]: 400, // illustrative: an accipiter ranges over several flock territories
  // Depth pass, all illustrative
  [ID.EMPEROR]: 250, // with the saddleback group
  [ID.TITI]: 150, [ID.CAPUCHIN]: 400, [ID.SHRIKE_TANAGER]: 150,
  [ID.GREY_ANTWREN]: 94, // a flock member (RESEARCH §16.2 flock home range)
  [ID.ANTBIRD]: 120, [ID.WOODCREEPER]: 150, // swarm followers shrink their ranges (Willson 2004, direction only)
  [ID.TRUMPETER]: 300, [ID.PECCARY]: 600,
  [ID.FOREST_FALCON]: 500, [ID.HARPY]: 800, [ID.OCELOT]: 500, [ID.BOA]: 30,
});

/**
 * Flock rules (src/amazon/flock.js reads these). size: birds of each kind per flock (RESEARCH §16.2: flocks hold 1-2 Thamnomanes; two
 * of each antwren is illustrative). cohesionM: how far a member strays from the flock centre (illustrative). followLatencyS: seconds
 * between the sentinel's repositioning call and a follower moving after it; the long-winged antwren follows sooner, the white-flanked
 * shows no effect (direction S. M. Williams & Lindell 2021, RESEARCH §16.2; seconds illustrative). attendance*: share of time an associate
 * stays with the flock; lower without the sentinel (direction Martínez 2018, §16.2; values illustrative). coverSeekGain: how much a
 * fear of 1 raises the share of foraging spent in dense low cover (direction §16.2: sentinel-removed flocks moved into denser low
 * vegetation; gain illustrative).
 */
export const FLOCK = Object.freeze({
  size: Object.freeze({ sentinels: 2, longwing: 2, whiteflank: 2, greyAntwren: 2 }), // illustrative; sentinels 1-2 per flock, RESEARCH §16.2; greyAntwren (depth pass) spawns 2-3 per flock (terrain.js), 2 is the nominal count
  members: Object.freeze([ID.LONGWING, ID.WHITEFLANK, ID.GREY_ANTWREN]), // follower members of an understory flock (the grey antwren joins as a member, AMAZON-PLAN §12)
  canopySentinel: ID.SHRIKE_TANAGER, // the canopy flock's sentinel (Munn 1986); spawned in the canopy at two territories
  cohesionM: 15, // illustrative; AMAZON-PLAN §11: the flock's home range (94 m radius, 90% KDE, §16.2) is where the flock goes over hours, not how far a member strays from the flock at one moment, so a member is tethered to a much smaller radius around where the flock is
  // Follow delays, attendance, cover gain, relay and silence live in src/amazon/flock.js (FOLLOW, ATTEND_BY_SPECIES, COVER, RELAY, SILENCE_S); they are not duplicated here.
});


/** Followers' trust in a sentinel, by habitat match (Camerlenghi et al. 2019, RESEARCH §16.2: own-habitat sentinel trusted more; values illustrative, own > other). */
export const R_HABITAT = Object.freeze({
  own: 0.8, // illustrative
  other: 0.5, // illustrative
});

/**
 * Predator -> prey pairs whose capture is disabled while D stays positive (fear still applies). The bicolored hawk is perceived danger to
 * the tamarin only: 95% of its diet is birds and no tamarin predation was found (RESEARCH §16.3, Thorstrom & Quixchán 2000).
 */
export const NO_CAPTURE = Object.freeze({
  [ID.HAWK]: Object.freeze([ID.TAMARIN]),
  // Depth pass. Forest-falcon: no record of taking tamarins or titis (draft §3.2); it kills small birds.
  [ID.FOREST_FALCON]: Object.freeze([ID.TAMARIN, ID.EMPEROR, ID.TITI]),
  // Harpy: takes capuchin and titi (Miranda 2015, abstract: primates ~20% of prey biomass, seldom above 5 kg) but not the ~0.4 kg tamarins (no record) nor small birds.
  [ID.HARPY]: Object.freeze([ID.TAMARIN, ID.EMPEROR, ID.DUSKY, ID.SLATE, ID.LONGWING, ID.WHITEFLANK, ID.GREY_ANTWREN, ID.NUNBIRD, ID.SHRIKE_TANAGER]),
  [ID.BOA]: Object.freeze([ID.PECCARY]), // a 30 kg peccary is not boa prey
});

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
/** Ground colours by Cover for the forest reading (look.js COVER_COLOR; [r, g, b] 0-1). All illustrative. */
export const COVER_COLOR = Object.freeze({
  [Cover.SHORTGRASS]: hex(0x6b5b3e), // leaf litter and bare forest floor
  [Cover.MIXEDGRASS]: hex(0x4f6b36), // open understory with herbs
  [Cover.TALLGRASS_SWALE]: hex(0x3d5a2c), // dense low understory
  [Cover.COLONY_CLIPPED]: hex(0x7a6a48), // flock roost clearing: trampled litter
  [Cover.MOUND]: hex(0x5e4f36), // root buttress and fallen-log mounds
  [Cover.WALLOW]: hex(0x6a5a3a), // mud and treefall gap
  [Cover.SHRUB]: hex(0x2f4a24), // dense understory thicket (bamboo, saplings)
  [Cover.RIPARIAN_TREE]: hex(0x254019), // tree crowns
  [Cover.WATER]: hex(0x3a4a48), // oxbow
  [Cover.SNAG]: hex(0x5a4c3e), // dead standing trees
  [Cover.ROCK]: hex(0x6e6a60), // exposed bank
});

/**
 * Floodplain stage (AMZ-2, `hooks.setFlood(stage)`, stage 0-1, default 0 = off and hash-identical). Direction from Rowedder et al. 2021 Forests 12(8):1004
 * doi:10.3390/f12081004 (full text read 2026-12-15): 660 individuals of five understory species were measured; all species stayed in the floodplain forest
 * and "birds migrated vertically to higher forest strata"; "up to fourteen vertical meters of vegetation go underwater for as long as six months or more".
 * The paper gives no metre value for the shift, no alarm behaviour and no ground-animal data, so every factor below is illustrative.
 */
export const FLOOD = Object.freeze({
  MAX_DEPTH_M: 14, // Rowedder 2021 FT: flooding reaches up to 14 m of vegetation (the depth at stage 1 on the deepest floodplain cell)
  PERCH_LIFT_M: 6, // illustrative: floodplain flock perch height rises by this x stage (Rowedder direction only: higher strata, no metre value)
  COVER_RISK_K: 0.5, // illustrative: perceived risk x (1 + K x stage) for floodplain flock members (seek denser cover more)
  COVER_RISK_FLOOR: 0.1, // illustrative: a floodplain member seeks cover at least this hard x stage even when calm
  GROUND_REACH_M: 1, // illustrative, no cited basis: ground animals (PERCH_ALT 0) are barred from cells flooded deeper than this
});
