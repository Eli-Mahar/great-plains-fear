// Great Plains Fear Model: simulation loop (P3-UI). Pure JS, no DOM, node-testable.
// Drives the fear engine (fear.js), then moves animals with a small state machine:
//   forage / alert / flee / hidden / drink (approach + drinking) / retreat (displaced) / perch / rest (bedded, curled up, sunbathing, loafing),
// and with ecology on (default): hunt / chase / feed / scavenge / return (to perch) for predators, taken for caught prey.
// Dominance contests at the creek pools use DOM (species.js); displacements go to a bounded log.
// Everything is deterministic for a fixed seed. A toy model of how alarm information could spread,
// not a prediction. Every constant below is either cited (RESEARCH.md section) or marked `illustrative`.
import * as SAV from './savanna/tables.js';
import { createSavannaHooks } from './savanna/hooks.js';
import * as REEF from './reef/tables.js';
import * as AMZ from './amazon/tables.js';
import { sightMultiplier, createSightCounters } from './sight.js';
import * as DIELC from './diel.js';
import { ROLES, UNDERWATER, ARBOREAL, NIVAL, RIVERINE, ARID, TIDAL, PYRIC, BIOME } from './biome.js';
import { createPlumeField, SMELL, smellSalience, electricRange } from './reef/cues.js';
import { createConfusionGate } from './reef/confusion.js';
import { SCRIPT as REEF_SCRIPT } from './reef/terrain.js';
import { SCRIPT as AMZ_SCRIPT, coverProfile } from './amazon/terrain.js';
import { registerForest } from './amazon/cues.js';
import { createAmazonHooks } from './amazon/hooks.js';
import { createAmazonDepth, PERCH_HUNTERS, GROUND_STALKERS, SIT_AND_WAIT } from './amazon/depth.js';
import * as ARC from './arctic/tables.js';
import { SCRIPT as ARC_SCRIPT } from './arctic/terrain.js';
import { registerTundra } from './arctic/cues.js';
import { createArcticAdapter } from './arctic/adapter.js';
import { DEPTH as ARC_DEPTH } from './arctic/depth.js';
import * as RIV from './river/tables.js';
import { SCRIPT as RIV_SCRIPT } from './river/terrain.js';
import { Medium as RMedium, MEDIUM_OF as RIV_MEDIUM, FISH_MIN_DEPTH_M as RIV_FISH_MIN, ID as RID } from './river/ids.js';
import { createRiverHooks, HOOK as RIV_HOOK } from './river/hooks.js';
import * as DES from './desert/tables.js';
import { SCRIPT as DES_SCRIPT } from './desert/terrain.js';
import { createDesertHooks } from './desert/hooks.js';
import * as MG from './mangrove/tables.js';
import { Medium as MGMedium, MEDIUM_OF as MG_MEDIUM } from './mangrove/ids.js';
import { SCRIPT as MG_SCRIPT } from './mangrove/terrain.js';
import { createMangroveHooks } from './mangrove/hooks.js';
import * as TE from './topend/tables.js';
import { createTopEndHooks, SCRIPT as TE_SCRIPT } from './topend/hooks.js';
import {
  Cover, Stratum, CallType, FRAME_MIN, FRAME_MAX, mulberry32, DEFAULT_SEED,
} from './contracts.js';
import { createFearEngine, FEAR_DEFAULTS, WIND_P90_MS, Channel } from './fear.js';
import { LINK } from './overlay.js';
import * as DL from './reef/diel.js';
import { defaultCall, alarmCall } from './species.js';
import { fidelityRadii } from './fidelity.js';
import * as YG from './young.js';
import { creekPath } from './terrain/base.js';
import {
  STEER, FLIGHT, HERD, BOUT, REST, REST_SYNC_S, REST_MIN_THIRST_S, NBR_REFRESH_S, JINKS,
  MOVE, moveProfile, wrapPi, turnToward, easeSpeed, buildFlowField, fieldCost, fieldHeading, neighbourSummary, flockVector, lerpRange, fleeVector, slideAlongEdge,
} from './behave.js';
import {
  ECO, GUILD, SCAVENGERS, canDigPrey, heavyPreyWeight, partySafety, captureProbability, manyEyes, vigilanceRate, targetWeight, groupSizes, trophicRoles,
} from './ecology.js';
import {
  DYN, ARTH, createArthGrid, arthLush, isPredator, isGrazer, regrowthStep, intakeKg, depleteCell, lushFactor, pushAlarmMemory, huntMultiplier, seekVector, birthRate, starveS, popCap, meanWhere,
} from './dynamics.js';

// ---------- Constants ----------
export const SIM = Object.freeze({
  MAX_SUBSTEP_S: 0.25, // illustrative: largest integration step
  EDGE_PAD_M: 2, // illustrative: animals stay this far inside the frame
  HIDE_RELEASE_F: 0.25, // illustrative: a sheltering animal comes out when F decays below this
  FLEE_END_F: 0.4, // illustrative: flight ends (hysteresis under the fear.js flee threshold 0.6)
  ALERT_F: 0.2, // illustrative: above this an animal is labelled 'alert' and forages at reduced rate
  REFUGE_REACH_M: 1.5, // illustrative: distance at which a refuge counts as reached
  POOL_STANDOFF_M: 1, // brief: never closer than POOL.r + 1 m to the pool centre
  STAGE_MAX_M: 120, // illustrative: waterhole scenario staging threshold
  STAGE_R_M: 80, // illustrative: waterhole scenario staging distance
  HERD_R_M: 300, // illustrative: same-species animals within this of an animal count as its herd (the 2 km frame holds two separate bison groups)
  ACCESS_POINTS: 3, // illustrative: dry spots on the pool bank where animals drink (the creek water limits access)
  ACCESS_JITTER_M: 3, // illustrative: spread of drinkers around an access point
  STUCK_GIVE_UP_S: 15, // illustrative: an animal that cannot make progress toward water gives up and retries later
  HUNT_STUCK_M: 3, // illustrative: a stalking ground hunter that stays within this of one spot...
  HUNT_STUCK_S: 15, // illustrative: ...for this long, with water across the line to its prey, gives up ('no path to prey')
  DRINK_S: 20, // illustrative: time spent drinking
  CONTEST_R_M: 12, // illustrative: two animals of different species within this at the pool contest
  CONTEST_COOLDOWN_S: 15, // illustrative: same pair does not re-contest sooner than this
  RETREAT_S: 12, // illustrative: how long a displaced animal walks away
  RETRY_S: 40, // illustrative: a displaced animal is thirsty again after this
  CALL_LIFE_S: 2, // illustrative: call stays visible ~ time for the ring to reach 600 m at 343 m/s
  MAX_CALLS: 64, // illustrative: bound on live calls
  MAX_LOG: 200, // bound on the dominance log (spec)
  DETECT_AIR_M: 150, // illustrative: predator in the air is detected within this
  DETECT_GROUND_M: 60, // illustrative: ground predator detected within this
  SCOUT_REPEAT_S: 8, // illustrative: a scenario predator provokes a fresh scout alarm this often
  SELF_DETECT: 1, // illustrative: the detecting animal's own fear = SELF_DETECT * D[threat][self]
  TETHER_TURN: 0.6, // illustrative: turn rate (rad/sqrt(s)) of the forage random walk
  STALK_FRAC: 0.7, // illustrative: a ground predator stalks at this fraction of its travel speed
  STRIKE_S: 0.45, // illustrative: a pounce or strike lasts this long (lunge, then the capture roll)
  STRIKE_R_M: { raptor: 4, canid: 3, small: 1.8, snake: 1.2, bird: 1.5, ungulate: 1.2, heavy: 1.2, // illustrative: lunge range by movement class
    // Arctic and Amazon hunters (they fell back to 1.5 m before 1.14.0); reef classes keep the 1.5 m fallback
    arcticCanid: 3, mustelid: 1.8, tundraRaptor: 4, tundraFalcon: 4, accipiter: 4, eagle: 4, felid: 3, treeSnake: 1.2, groundMammal: 1.8,
    predFish: 2.5, wader: 1.5, diver: 2.5, riverRaptor: 4 }, // river hunters (src/river/tables.js MOVE classes); illustrative
  LUNGE_X: 1.4, // illustrative: lunge speed as a multiple of the predator's fastest speed
  NEAR_BANK_X: 3, // illustrative: within this many turning radii of a goal an animal may turn this much harder (banking in to land or catch)
  PROGRESS_M: 8, // illustrative: a drinker that has not got this much nearer (path or straight) in 2 x STUCK_GIVE_UP_S gives up
  GOAL_CLOSE_M: 3, // illustrative: look-ahead is switched off this close to a goal (the bank spot itself may be a metre from water)
  BANK_PROBE_S: 0.4, BANK_PROBE_M: [0.8, 2.5], // illustrative: ground animals test the bank exactly this far ahead (time x speed, bounded), inside the coarse look-ahead
  BLOCK_SLOW: 0.3, // illustrative: speed kept per 0.1 s while blocked (scaled to the step, so frame-rate independent)
  AIR_LOOK_S: 4, AIR_LOOK_M: [20, 120], // illustrative: fliers look this far ahead for the frame edge (they turn in wide arcs)
  ARRIVE_K: 0.6, // illustrative: an animal closing on a goal slows to (0.6 x distance + 0.25) m/s, so it does not overshoot and orbit
  REST_POOL_CLEAR_M: 30, // illustrative: no bedding down this close to a pool (the banks stay clear for drinkers)
  GROUNDED_ALT_M: 0.05, // not a model value: setAlt() lands an animal below this height, so anything above it is in the air
  AMBUSH_RECHECK_S: 1, // illustrative: a snake lying in ambush checks this often whether prey has come within reach
  FEED_ALT_M: 0.5, // illustrative: height a raptor stands at on a kill (the same offset the stoop aims for)
});

/** Speeds, m/s, per species: [forage, travel (to water), flee]. All illustrative. */
export const SPEEDS = Object.freeze({
  'black-tailed-prairie-dog': [0.4, 1.0, 4],
  'burrowing-owl': [0.3, 1.0, 5],
  'black-footed-ferret': [0.4, 1.5, 4],
  'thirteen-lined-ground-squirrel': [0.4, 1.0, 4],
  'prairie-rattlesnake': [0.1, 0.3, 1],
  'western-meadowlark': [0.5, 1.0, 8],
  'grasshopper-sparrow': [0.4, 1.0, 7],
  'horned-lark': [0.5, 1.0, 8],
  'mountain-plover': [0.6, 1.2, 7],
  'american-bison': [0.8, 1.8, 8],
  pronghorn: [0.8, 3.0, 18], // flee 18 m/s: pronghorn ran 11 km in 10 min, about 18 m/s sustained (Lindstedt et al. 1991, Nature; RESEARCH §11); forage and travel illustrative
  coyote: [1.0, 3.0, 8],
  'swift-fox': [0.5, 1.5, 8],
  'american-badger': [0.4, 1.0, 3],
  'loggerhead-shrike': [0, 0, 8],
  'red-tailed-hawk': [8, 8, 12],
  'ferruginous-hawk': [8, 8, 12],
  'golden-eagle': [12, 12, 15],
  'northern-harrier': [6, 6, 10],
  'prairie-falcon': [15, 15, 20],
  ...SAV.SPEEDS, // savanna entries (src/savanna/tables.js); ids never overlap
  ...REEF.SPEEDS, // reef entries (src/reef/tables.js)
  ...AMZ.SPEEDS, // amazon entries (src/amazon/tables.js)
  ...ARC.SPEEDS, // arctic entries (src/arctic/tables.js)
  ...RIV.SPEEDS, // river entries (src/river/tables.js)
  ...DES.SPEEDS, // desert entries (src/desert/tables.js)
  ...MG.SPEEDS, // mangrove entries (src/mangrove/tables.js)
  ...TE.SPEEDS, // top end entries (src/topend/tables.js)
});
const DEFAULT_SPEED = [0.5, 1, 4]; // illustrative fallback

/** Home-range tether radius, m, illustrative. */
const HOME_R = { AIR: 200, GROUND: 150, GRASS: 60, BURROW: 30, SHRUB_RIPARIAN: 20 };

/** Species that periodically walk to the pool (illustrative choice) and their thirst period, s (illustrative). */
export const THIRSTY = Object.freeze({ 'american-bison': 150, pronghorn: 200, coyote: 300, ...SAV.THIRSTY, ...REEF.THIRSTY, ...AMZ.THIRSTY, ...ARC.THIRSTY, ...RIV.THIRSTY, ...DES.THIRSTY, ...MG.THIRSTY, ...TE.THIRSTY }); // reef: visits to a cleaning station

/** Scenario scripts. Positions in metres, speeds in m/s, all illustrative. */
export const SCENARIOS = Object.freeze({
  'eagle-overflight': { label: 'Eagle overflight', wind: FEAR_DEFAULTS.windMs },
  'coyote-dusk': { label: 'Coyote approach', wind: FEAR_DEFAULTS.windMs },
  'windy-day': { label: `Windy day (${WIND_P90_MS} m/s, station P90)`, wind: WIND_P90_MS },
  waterhole: { label: 'Waterhole contest', wind: FEAR_DEFAULTS.windMs },
  'badger-coyote': { label: 'Badger and coyote hunt together', wind: FEAR_DEFAULTS.windMs },
  ...(BIOME === 'plains' || BIOME === 'savanna' ? { // PLN-1 (src/sight.js): plains and savanna only, so the other biomes' scenario lists are unchanged
    'stalk-swale': { label: 'Stalk through the swale (set sightLines on to see the visual channel)', wind: FEAR_DEFAULTS.windMs },
    'dawn-colony': { label: 'Dawn on the colony (set clock on: diurnal colony prey wake as the swift fox and badger go to ground)', wind: FEAR_DEFAULTS.windMs }, // PLN-2 (src/diel.js)
    'night-plains': { label: 'Night on the plains (set clock on: the nocturnal hunters are out and the diurnal raptors and colony prey rest)', wind: FEAR_DEFAULTS.windMs },
  } : {}),
  ...(BIOME === 'savanna' ? { // SCN-6 (PS 8): savanna scenarios reuse the plains scripts through `like`, or place animals in `setup`; toggles stay the user's
    'sav-waterhole-dusk': { label: 'Waterhole at dusk (set clock on: thirsty herds stage at the pool as the light goes)', wind: FEAR_DEFAULTS.windMs, like: 'waterhole', hour: DIELC.DIEL.SUNSET_H - 0.5 },
    'sav-sentinel': { label: 'Jackal approaches the warren (turn ecology on: watch the sentinel and the foragers)', wind: FEAR_DEFAULTS.windMs, like: 'coyote-dusk' },
    'sav-snake-mob': { label: 'Puff adder in the warren (turn ecology on: the meerkats find it and mob it)', wind: FEAR_DEFAULTS.windMs, setup: (c) => { const s = c.animals.find((a) => a.speciesId === 'puff-adder'), g = c.animals.find((a) => a.speciesId === 'meerkat' && !a.taken); if (s && g) c.put(s, g.x + 4, g.y); } }, // 4 m is inside TRAITS.mobFindM (8 m)
  } : {}),
  ...(BIOME === 'reef' ? { // SCN-6 (RR 8)
    'nurse-shark-night': { label: 'Nurse shark at night (a hunt from 23:00 beside the spiny lobsters)', wind: FEAR_DEFAULTS.windMs, reefOnly: true, hour: 23, setup: (c) => c.huntNear('nurse-shark', 'caribbean-spiny-lobster') },
    'grouper-ambush': { label: 'Nassau grouper ambush beside a school', wind: FEAR_DEFAULTS.windMs, reefOnly: true, setup: (c) => c.huntNear('nassau-grouper', 'french-grunt') },
  } : {}),
  ...(BIOME === 'river' ? { // SCN-6 (RR 8)
    'kill-then-sentinel': { label: 'A kill releases alarm cue: who answers downstream and who upstream', wind: FEAR_DEFAULTS.windMs, riverOnly: true, setup: (c) => { const f = c.animals.filter((q) => q.speciesId === RID.BLUNTNOSE_MINNOW && !q.taken); if (f.length && c.river) c.river.release(f[0].x, f[0].y, 2, RID.BLUNTNOSE_MINNOW, c.now, 'kill'); } }, // read river().down and .up
  } : {}),
  'reef-dusk': { label: 'Dusk on the reef', wind: FEAR_DEFAULTS.windMs, reefOnly: true }, // reef only (diel.js): the clock jumps to 10 min after sunset
  'amazon-playback': { label: 'Antshrike alarm played to tamarins', wind: FEAR_DEFAULTS.windMs, amazonOnly: true }, // Martínez et al. 2022 (RESEARCH §16.3)
  'amazon-control': { label: 'Piha song played to tamarins (control)', wind: FEAR_DEFAULTS.windMs, amazonOnly: true }, // the playback's control call
  'sentinel-removal': { label: 'Sentinels removed from the flocks', wind: FEAR_DEFAULTS.windMs, amazonOnly: true }, // Martínez et al. 2018 (RESEARCH §16.2)
  'ocelot-floor': { label: 'Ocelot on the forest floor', wind: FEAR_DEFAULTS.windMs, amazonOnly: true }, // depth pass (docs/AMAZON-PLAN.md §12): a terrestrial alarm
  'harpy-troop': { label: 'Harpy eagle over the troop', wind: FEAR_DEFAULTS.windMs, amazonOnly: true }, // an aerial alarm over the mixed tamarin troop
  'army-ants': { label: 'Army-ant swarm passes', wind: FEAR_DEFAULTS.windMs, amazonOnly: true }, // followers and the forest-falcon at the front
  'false-alarm': { label: 'Shrike-tanager false alarm', wind: FEAR_DEFAULTS.windMs, amazonOnly: true }, // Munn 1986 (abstract): trust in the caller falls
  'titi-boa': { label: 'Titis find a boa', wind: FEAR_DEFAULTS.windMs, amazonOnly: true }, // Dolotovskaya 2019: a mob at 2-3 m
  'fox-mousing': { label: 'Arctic fox listening for lemmings under the snow', wind: 1, arcticOnly: true }, // Bilodeau et al. 2013 (RESEARCH §17.9); calm air
  'ermine-hunt': { label: 'Ermine hunting inside the snow', wind: FEAR_DEFAULTS.windMs, arcticOnly: true }, // RESEARCH §17.3
  'wolf-muskox': { label: 'Wolves meet the muskox herd', wind: FEAR_DEFAULTS.windMs, arcticOnly: true }, // Mech 2007 (RESEARCH §17.10)
  'lemming-crash': { label: 'Lemming crash: predators turn to the nests', wind: FEAR_DEFAULTS.windMs, arcticOnly: true }, // Bêty 2002 (RESEARCH §17.10)
  'raven-cache': { label: "Raven at the fox's cache", wind: FEAR_DEFAULTS.windMs, arcticOnly: true }, // Careau 2007 (RESEARCH §17.10)
  'plover-display': { label: 'Plover distraction display', wind: FEAR_DEFAULTS.windMs, arcticOnly: true }, // Giroux 2016 (RESEARCH §17.10)
  'pike-weed-edge': { label: 'Pike at the weed edge, beside a minnow school', wind: FEAR_DEFAULTS.windMs, riverOnly: true }, // RIVER-PLAN §5b: a pike placed by a bluntnose school; kills release cue (Mathis 1995)
  'barge-passes': { label: 'A barge tow passes: wash, flushes, noise', wind: FEAR_DEFAULTS.windMs, riverOnly: true }, // RIVER-PLAN §5b: tows flush eagles, ducks, herons, beaver and turtles at their flight-initiation distances (Smith 1988; Mayer 2019; abstracts)
  'flood-pulse': { label: 'Flood pulse: stage 1 to 2 and back over 20 min', wind: FEAR_DEFAULTS.windMs, riverOnly: true }, // RIVER-PLAN §5 item 9; the ramp is illustrative
  'teach-bluegill': { label: 'Teach the bluegill: a pike strike, then the cue again', wind: FEAR_DEFAULTS.windMs, riverOnly: true }, // Pollock 2003, Chivers 2002: a cue paired with an attack is learned
  'osprey-pirate': { label: 'Eagle pirates an osprey that carries a fish', wind: FEAR_DEFAULTS.windMs, riverOnly: true }, // RIVER-PLAN §5b; survey: piracy of ospreys [mem], rates illustrative
  'dye-test': { label: 'Dye test: one release in the channel, one in the backwater', wind: FEAR_DEFAULTS.windMs, riverOnly: true }, // RIVER-PLAN §6 check 2: the backwater cue persists, the channel cue is swept away
  'snake-at-the-mound': { label: 'Snake at the mound: a hungry and a sated diamondback', wind: FEAR_DEFAULTS.windMs, desertOnly: true }, // DESERT-PLAN §5 item 5: a drum draws the hungry snake and sends the sated one off (Randall and Matocq 1997, direction)
  'squirrel-flags': { label: 'Squirrel flags at a pit viper and a gopher snake', wind: FEAR_DEFAULTS.windMs, desertOnly: true }, // the infrared tail only reaches the pit viper (Rundus 2007, direction)
  'full-moon': { label: 'Full-moon night', wind: FEAR_DEFAULTS.windMs, desertOnly: true }, // owls hunt better in moonlight (Kotler 1991, direction); the moon toggle decides
  'new-moon': { label: 'New-moon night', wind: FEAR_DEFAULTS.windMs, desertOnly: true },
  'owl-pass': { label: 'Owl pass', wind: FEAR_DEFAULTS.windMs, desertOnly: true }, // a great horned owl crosses the mound field at night
  ...(TIDAL ? { // mangrove scenarios exist only in the mangrove build (the plains suite iterates SCENARIOS)
    'tern-run': { label: 'Tern run: low fast passes over the east-bank colony', wind: FEAR_DEFAULTS.windMs, mangroveOnly: true }, // MANGROVE-PLAN §5 item 6 (Smolka 2011, direction)
    'pelican-passes': { label: 'Pelican passes: habituation, then a tern', wind: FEAR_DEFAULTS.windMs, mangroveOnly: true }, // repeated harmless passes, then a tern from the same and a new sector (Hemmi & Merkle 2009, direction)
    'flood-tide': { label: 'Flood tide: from low water, the guild swap', wind: FEAR_DEFAULTS.windMs, mangroveOnly: true },
    'edge-hunters': { label: 'Edge hunters on the ebb: egret, heron, crocodile', wind: FEAR_DEFAULTS.windMs, mangroveOnly: true },
  } : {}),
  ...(PYRIC ? { // Top End scenarios exist only in the Top End build (TOPEND-PLAN §5.6)
    'early-dry-burn': { label: 'Early-dry burn: lit along the track, cool and patchy', wind: FEAR_DEFAULTS.windMs, topendOnly: true },
    'late-dry-wildfire': { label: 'Late-dry wildfire: lit at the south-west corner, hot and complete', wind: FEAR_DEFAULTS.windMs, topendOnly: true },
    'old-scar': { label: 'Old scar: a 20-day-old western scar, no fire', wind: FEAR_DEFAULTS.windMs, topendOnly: true },
    'no-fire': { label: 'No fire', wind: FEAR_DEFAULTS.windMs, topendOnly: true },
  } : {}),
});
const BADGER_AT = [-60, 15], COYOTE_AT = [-150, 40]; // illustrative: colony edge, and a coyote within joining range
const EAGLE = { from: [-470, -30], to: [470, 30], alt: [80, 40], speed: 15 }; // illustrative
const COYOTE_SPEED = 6; // illustrative trot
const STALK_SPEED = 1.5; // illustrative creep, 'stalk-swale' (PLN-1)

const REFUGE_COVERS = {
  burrow: [Cover.MOUND],
  tree: [Cover.RIPARIAN_TREE, Cover.SNAG],
  shrub: [Cover.SHRUB],
};

const fin = (v, d) => (Number.isFinite(v) ? v : d);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Grid index of feature centres by refuge group, for nearest-refuge queries. Built once. */
function buildRefugeIndex(features) {
  const CELL = 25; // illustrative
  const N = Math.ceil((FRAME_MAX - FRAME_MIN) / CELL);
  const groups = {};
  for (const g of Object.keys(REFUGE_COVERS)) groups[g] = { cells: new Map(), n: 0 };
  const ci = (v) => clamp(Math.floor((v - FRAME_MIN) / CELL), 0, N - 1);
  for (const f of features) {
    for (const [g, covers] of Object.entries(REFUGE_COVERS)) {
      if (f.cover !== undefined && covers.includes(f.cover)) {
        const key = ci(f.y) * N + ci(f.x);
        let a = groups[g].cells.get(key);
        if (!a) groups[g].cells.set(key, (a = []));
        a.push(f);
        groups[g].n++;
      }
    }
  }
  return function nearest(group, x, y, ok = null) { // ok: optional predicate a refuge must pass (river: downstream of an alarm cue's source)
    const G = groups[group];
    if (!G || !G.n) return null;
    const cx = ci(x), cy = ci(y);
    let best = null, bd = Infinity;
    for (let k = 0; k < N; k++) {
      if (best && (k - 1) * CELL > bd) break;
      for (let j = cy - k; j <= cy + k; j++) {
        if (j < 0 || j >= N) continue;
        const edgeRow = j === cy - k || j === cy + k;
        for (let i = cx - k; i <= cx + k; i += edgeRow ? 1 : Math.max(1, 2 * k)) {
          if (i < 0 || i >= N) continue;
          const a = G.cells.get(j * N + i);
          if (!a) continue;
          for (const f of a) {
            if (ok && !ok(f)) continue;
            const d = Math.hypot(f.x - x, f.y - y);
            if (d < bd) { bd = d; best = f; }
          }
        }
      }
    }
    return best;
  };
}

/**
 * @param {{seed?:number, sample:Function, animals:any[], species:any, D:any, R:any, DOM:any, features?:any[], pool:{x:number,y:number,r:number}, pools?:{x:number,y:number,r:number}[], thirstyAtStart?:boolean}} o
 *   `species` may be an array or an id-keyed map. `pool` is the main pool (waterhole scenario); `pools` (optional, default [pool]) lists every
 *   drinking pool, and thirsty animals walk to the nearest.
 */
export function createSim(o) {
  const { seed = DEFAULT_SEED, sample, D, R, DOM, pool } = o;
  const pools = o.pools && o.pools.length ? o.pools : [pool];
  const nearestPool = (x, y) => { let bi = 0, bd = Infinity; pools.forEach((p, i) => { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; bi = i; } }); return bi; };
  const speciesMap = Array.isArray(o.species) ? Object.fromEntries(o.species.map((s) => [s.id, s])) : o.species;
  const animals = o.animals;
  const features = o.features || [];
  const nearestRefuge = buildRefugeIndex(features);
  const nearestRefugeWet = RIVERINE ? buildRefugeIndex(features.filter((f) => sample(f.x, f.y).depth >= RIV_FISH_MIN - 0.01)) : null; // river: a fish flees only to cover that is under water
  const byId = new Map(animals.map((a) => [a.id, a]));
  const snapshot = animals.map((a) => ({ x: a.x, y: a.y, alt: a.alt, state: a.state }));
  const perched = new Set(animals.filter((a) => a.state === 'perch' && !(ARBOREAL && (GROUND_STALKERS.includes(a.speciesId) || SIT_AND_WAIT.includes(a.speciesId)))).map((a) => a.id)); // amazon: the ocelot walks the floor and the boa sits at its site, neither is a perch hunter

  const roles = trophicRoles(D, Object.keys(speciesMap));
  const blindGrazers = o.fearBlindGrazers === true; // counterfactual switch: with dynamics on, grazers ignore fear in feeding, patch use and seeking
  let dynOn = o.dynamics === true; // optional what-if ecosystem layer (dynamics.js): grass cascade, predator adaptation, births and deaths; OFF reproduces the model exactly
  // Site fidelity (1.19.0, fidelity.js, RESEARCH §21): listed predators get a den/site at their spawn point. Wherever an animal would
  // re-anchor its home where it stands (after a hunt, a meal, hiding, drinking), it re-anchors at its site instead once it is more than
  // the radius from it, so it works back toward its range. o.anchor { speciesId: radius m } overrides or adds (tools/experiments);
  // o.anchor === false or o.siteFidelity === false turns it off (the pre-1.19 rule; no rng draw either way).
  const anchorR = o.anchor === false || o.siteFidelity === false ? null : { ...fidelityRadii(BIOME), ...(o.anchor || {}) };
  const settle = (a, m) => { m.home = m.den && Math.hypot(a.x - m.den.x, a.y - m.den.y) > m.denR ? { x: m.den.x, y: m.den.y } : { x: a.x, y: a.y }; };
  let ecoOn = o.ecology !== false; // hunting, group vigilance, hunger (ecology.js); off reproduces the pre-Upgrade-2 model
  const fear = createFearEngine({ species: speciesMap, D, R, sample, seed });
  // Reef clock (diel.js): hour of day = start + sim time. Only the reef uses it.
  let clockStart = o.clockH ?? (ARBOREAL ? AMZ.HOUR_START : DL.DIEL.START_H);
  const hour = () => DL.hourAt(clockStart, fear.time());
  fear.setAnimals(animals);
  let memOn = false; // MEM-3 (src/memory.js): off unless createSim({ memory: true }) or sim.setMemory(true); the river and the mangrove keep their own modules
  if (o.memory === true && !RIVERINE && !TIDAL) { memOn = true; fear.setMemory(true); }
  // Reef: calls travel through water to listeners with their own hearing (src/reef/cues.js, src/reef/tables.js HEARING), fear cuts feeding by
  // the reef's cited share, and a smell plume carries alarm cues downstream from kills.
  if (UNDERWATER) fear.setParams({ env: { hearing: REEF.hearingThreshold }, maxForageReduction: REEF.MAX_FORAGE_REDUCTION });
  const plume = UNDERWATER ? createPlumeField() : null;
  // Amazon: calls travel on the forest channel (air sound plus foliage loss along the 3-D path; src/amazon/cues.js), followers trust their
  // own flock's sentinel more, and only some listeners re-alarm (src/amazon/hooks.js; RESEARCH §16).
  // Arthropod food layer (src/dynamics.js ARTH): Amazon only, on unless o.food === false. Foragers deplete it, flocks move on from poor patches.
  const food0 = ARBOREAL && o.food !== false ? createArthGrid(FRAME_MIN, FRAME_MAX) : null;
  // Amazon depth pass (src/amazon/depth.js): alarm classes, mobbing, mixed troop, army-ant swarm, false alarms; wraps the food layer with the swarm's flushed arthropods.
  const dep = ARBOREAL ? createAmazonDepth({
    animals, getMeta: () => meta, fear, seed: seed + 1409, setAlt: (a, t, dt, r) => setAlt(a, t, dt, r), fearMap: () => fearMap(),
    emitAlarm: (id, th) => emitAlarm(id, th), logEco: (ev) => logEco(ev), startScript: (a, sc) => startScript(a, sc),
    foodAt: (x, y, t) => (food ? food.get(x, y, t) : 0), follow: o.swarmFollow !== false,
  }) : null;
  const food = food0 && dep ? dep.wrapFood(food0) : food0;
  const amz = ARBOREAL ? createAmazonHooks({
    foodAt: food ? (x, y, t) => food.get(x, y, t) : null,
    animals, getMeta: () => meta, fear, seed: seed + 977, massOf: (sid) => speciesMap[sid]?.massKg ?? 0.1, alarmCallOf: (sid) => alarmCall(sid),
  }) : null;
  if (ARBOREAL) {
    registerForest();
    fear.setParams({ env: { profile: coverProfile }, maxForageReduction: AMZ.MAX_FORAGE_REDUCTION, rAdjust: (c, l, r) => dep.rAdjust(c, l, amz.rAdjust(c, l, r)), relayGate: amz.relayGate });
  }
  const alarmHook = (ev) => { if (amz) { amz.onAlarm(ev); dep.onAlarm(ev); } if (river) river.onAlarm(ev); }; // every fired alarm: the canopy silence, then the class responses (src/amazon/depth.js)
  // Arctic: a snowpack over the tundra that melts during the run. Calls cross the snow on the tundra channel (src/arctic/cues.js); the hooks
  // keep lemmings under the snow away from ordinary hunting and run the fox's listen-plunge-dig and the ermine's tunnel hunt (src/arctic/adapter.js, executing the tracking loop of src/arctic/behavior.js).
  let directional = o.directionalPounce === true; // Červený et al. 2011 hypothesis (RESEARCH §17.9), off by default
  const arc = NIVAL ? createArcticAdapter({
    animals, seed: seed + 1201, speedOf: (sid) => spd(sid), windMs: () => wind, directional: () => directional, runS: o.runS,
    sample, bounds: [FRAME_MIN, FRAME_MAX], ecoOn: () => ecoOn, shouldFlee: (id) => fear.shouldFlee(id), fearOf: (id) => fear.fear(id), raiseFear: (id, v) => arcRaiseFear(id, v), detect: (b, p, now) => arcDetect(b, p, now), logEco: (ev) => logEco(ev), meta: (a) => meta.get(a.id),
    take: (p, t, how) => arcTake(p, t, how), escape: (p, t, how) => logEco({ t: fear.time(), kind: 'escape', predator: p.speciesId, prey: t.speciesId, predatorId: p.id, preyId: t.id, how }),
  }) : null;
  if (NIVAL) {
    registerTundra();
    fear.setParams({ env: { snowAt: (x, y) => arc.snowAt(x, y) }, maxForageReduction: ARC.MAX_FORAGE_REDUCTION });
  }
  let smellAt = -Infinity;
  const fearMap = () => fear.state().F; // live map (replaced on reset): used only to add a detecting animal's own (visual) fear
  // River: the chemical alarm cue is its own channel (src/river/hooks.js: plume + flow field, receivers' fear, cue-attracted predators, releases at kills); each
  // animal has a medium (water, air, wader, amphibious: blocked() below); calls in air use the plains sound model and fish do not hear them (the beaver's
  // underwater slap reaches fish within SLAP_WATER_M through the hooks).
  const river = RIVERINE ? createRiverHooks({ animals, seed: seed + 1801, sample, fearMap: () => fearMap(), meta: (a) => meta.get(a.id), ecoOn: () => ecoOn, D, R,
    api: { // what the feature wiring (src/river/wire.js) needs from the sim, by name
      nearestThreat: (a) => nearestThreat(a), endHunt: (a, m, t, why) => endHunt(a, m, t, why), logEco: (ev) => logEco(ev),
      takePrey: (p, t, now) => takePrey(p, meta.get(p.id), t, meta.get(t.id), now, 1, null), emitAlarm: (id, th) => emitAlarm(id, th),
      speedOf: (sid) => spd(sid), alarmLevel: (sid) => (alarmCall(sid) || {}).sl, blocked: (a, x, y) => blocked(a, x, y), kills: () => kills,
    } }) : null;
  if (RIVERINE) fear.setParams({ maxForageReduction: RIV.MAX_FORAGE_REDUCTION, rAdjust: (c, l, r) => (RIV_MEDIUM[l.speciesId] === RMedium.WATER ? 0 : river.mask(c, l, r)) });

  // Desert: prey signal at the predator (seismic drum, tail flag, infrared for pit vipers), pit vipers ambush, a night-and-moon clock gates activity and
  // seed foragers deplete a giving-up-density grid (src/desert/hooks.js, wire.js; DESERT-PLAN §5). Every call below is guarded by ARID.
  const desert = ARID ? createDesertHooks({ animals, seed: seed + 1901, sample, meta: (a) => meta.get(a.id), fearMap: () => fearMap(), ecoOn: () => ecoOn, D, R, speciesMap, time: () => fear.time(),
    api: {
      steer: (a, m, ang, v, dt, ig, run, near) => steer(a, m, ang, v, dt, ig, run, near), hold: (a, m, dt, face) => hold(a, m, dt, face), arriveV: (a, v, d) => arriveV(a, v, d),
      takePrey: (p, t, now) => takePrey(p, meta.get(p.id), t, meta.get(t.id), now, 1, null), logEco: (ev) => logEco(ev), emitAlarm: (id, th) => emitAlarm(id, th),
      emitEvent: (ev) => { const e = { type: CallType.ALARM, ...ev, t: fear.time() }; pushCall(e); fear.emit(e); },
      endHunt: (a, m, now, why) => endHunt(a, m, now, why), speedOf: (sid) => spd(sid), nearestRefuge: (g, x, y) => nearestRefuge(g, x, y),
    } }) : null;
  if (ARID) fear.setParams({ maxForageReduction: DES.MAX_FORAGE_REDUCTION, rAdjust: (c, l, r, ev) => desert.mask(c, l, r, ev) });
  // Savanna waterhole landscape of fear (src/savanna/hooks.js; v1.18 A02, hypothesis: Valeix 2009): off unless o.waterholeRisk === true or setWaterholeRisk(true).
  // `let` (the card's snippet had `const`) so the UI checkbox can switch it live; null = every call below is skipped and the run is the unwired one.
  const makeSav = () => createSavannaHooks({ animals, pools, D, isGroundPredator: (sid) => speciesMap[sid]?.stratum !== Stratum.AIR, thirsty: (sid) => !!THIRSTY[sid] });
  let sav = BIOME === 'savanna' && o.waterholeRisk === true ? makeSav() : null;
  // Vegetation sight lines (src/sight.js; PLN-1, plains and savanna): off unless o.sightLines === true or setSightLines(true); off = no call below runs.
  let sightOn = (BIOME === 'plains' || BIOME === 'savanna') && o.sightLines === true;
  const sightCt = createSightCounters();
  // Shared diel clock (src/diel.js; PLN-2, plains and savanna): off unless o.clock === true or setClock(true); off = none of the calls below runs and the rng is never touched.
  let clockOn = (BIOME === 'plains' || BIOME === 'savanna') && o.clock === true;
  // Young animals (src/young.js; FAWN-1, plains pronghorn and savanna impala): off unless o.young === true or setYoung(true); off = none of the calls below runs, the rng is never touched.
  // setYoung(true) marks a seeded share of the species as young (own hash, not the sim rng): a hider (under 14 days) lies still, a follower is slower and closes up on an adult.
  let youngOn = false;
  const youngAges = new Map(); // animal id -> age in days (young only)
  function setYoungOn(on) {
    if (BIOME !== 'plains' && BIOME !== 'savanna') return;
    youngAges.clear();
    youngOn = !!on;
    if (!youngOn) return;
    animals.forEach((a, i) => { const age = YG.youngAge(seed, i, a.speciesId); if (age != null) youngAges.set(a.id, age); });
  }
  const massOfAnimal = (b) => { const sm = speciesMap[b.speciesId].massKg; const ya = youngOn ? youngAges.get(b.id) : undefined; return ya === undefined ? sm : YG.massKg(sm, ya); };
  // A hider lies still (stays targetable: mode stays 'forage', state 'rest'); a follower out of reach of an adult of its species closes up. Returns true when it handled the step.
  function youngStep(a, m, age, f, dt) {
    if (YG.hides(age)) { m.mode = 'forage'; m.target = null; hold(a, m, dt); a.state = 'rest'; return true; }
    if (YG.stage(age) !== 'follower' || m.mode !== 'forage' || f > 0.05) return false;
    let best = null, bd = Infinity;
    for (const b of animals) {
      if (b === a || b.taken || b.speciesId !== a.speciesId || youngAges.has(b.id)) continue;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d < bd) { bd = d; best = b; }
    }
    if (!best || bd <= YG.YOUNG.FOLLOW_R_M) return false;
    a.state = 'forage';
    steer(a, m, Math.atan2(best.y - a.y, best.x - a.x), spd(a.speciesId)[1] * YG.speedScale(age), dt, false, 0.3);
    return true;
  }
  const dielOk = (a, now) => DIELC.isActive(a.speciesId, a.id, hour(), now); // true when the animal's period lets it forage or hunt now
  const sightMult = (obs, tgt) => sightMultiplier(sample(tgt.x, tgt.y), sample(obs.x, obs.y));

  // Mangrove: the tide clock and media, the crabs' visual escape (retinal cues, habituation, neighbour copying) and the guild swap (src/mangrove/hooks.js, wire.js;
  // MANGROVE-PLAN §5). Every call below is guarded by TIDAL.
  const mg = TIDAL ? createMangroveHooks({ animals, seed: seed + 2101, sample, meta: (a) => meta.get(a.id), fearMap: () => fearMap(), ecoOn: () => ecoOn, D, speciesMap, time: () => fear.time(),
    api: { hold: (a, m, dt, face) => hold(a, m, dt, face), speedOf: (sid) => spd(sid), startScript: (a, sc) => startScript(a, sc) } }) : null;
  if (TIDAL) fear.setParams({ maxForageReduction: MG.MAX_FORAGE_REDUCTION });
  // Top End: the fire, the prey at its front, the fire foragers and the scar hunters (src/topend/hooks.js; TOPEND-PLAN §5). Every call below is guarded by PYRIC.
  const te = PYRIC ? createTopEndHooks({ animals, seed: seed + 2301, meta: (a) => meta.get(a.id), fearMap: () => fearMap(), fearOf: (id) => fear.fear(id), ecoOn: () => ecoOn, speciesMap, time: () => fear.time(),
    settle: (a, m) => settle(a, m),
    api: { steer: (a, m, ang, v, dt, ig, run, near) => steer(a, m, ang, v, dt, ig, run, near), hold: (a, m, dt, face) => hold(a, m, dt, face), setAlt: (a, t, dt, r) => setAlt(a, t, dt, r),
      speedOf: (sid) => spd(sid), startHunt: (a, m, now, kind) => startHunt(a, m, now, kind), huntKind: (a) => huntKind(a), endHunt: (a, m, now, why) => endHunt(a, m, now, why) } }) : null;

  let rng = mulberry32(seed + 7);
  let wind = FEAR_DEFAULTS.windMs;
  let scenario = null;
  let calls = [];
  let log = [];
  let meta = new Map(); // per-animal internal state
  let cooldown = new Map(); // "idA|idB" -> sim time of last contest
  let displacements = 0;
  const scripts = []; // active scenario predators: {id, ...}
  let kills = []; // live carcasses: {id, x, y, t, until, ownerId, prey}
  let ecoLog = []; // hunts, kills, escapes, associations: {t, kind, predator, prey, p, predatorId, preyId}
  let groups = new Map(); // animal id -> group size (ECO.GROUP_R_M), refreshed every ECO.GROUP_REFRESH_S
  let groupsAt = -Infinity;
  let killSeq = 0;

  const spd = (id) => SPEEDS[id] || DEFAULT_SPEED;

  function initMeta() {
    meta = new Map();
    cooldown = new Map();
    for (const a of animals) initOne(a);
  }
  function initOne(a) {
    {
      const sp = speciesMap[a.speciesId] || {};
      const thirstPeriod = THIRSTY[a.speciesId];
      meta.set(a.id, {
        mode: perched.has(a.id) ? 'perch' : 'forage',
        home: { x: a.x, y: a.y },
        heading: rng() * Math.PI * 2,
        thirstAt: thirstPeriod && !(UNDERWATER && pools[nearestPool(a.x, a.y)] && Math.hypot(pools[nearestPool(a.x, a.y)].x - a.x, pools[nearestPool(a.x, a.y)].y - a.y) > REEF.CLEAN_RANGE_M) ? (o.thirstyAtStart ? 0 : rng() * thirstPeriod * 0.5) : Infinity, // reef: only fish living near a cleaning station visit it
        drinkUntil: 0, retreatUntil: 0, target: null, side: rng() < 0.5 ? 1 : -1,
        script: null, lastScout: -Infinity, homeR: (UNDERWATER && REEF.HOME_R[a.speciesId]) || (ARBOREAL && AMZ.HOME_R[a.speciesId]) || (NIVAL && ARC.HOME_R[a.speciesId]) || (RIVERINE && RIV.HOME_R[a.speciesId]) || (ARID && DES.HOME_R[a.speciesId]) || (TIDAL && MG.HOME_R[a.speciesId]) || (PYRIC && TE.HOME_R[a.speciesId]) || HOME_R[sp.stratum] || 60,
        cruiseAlt: RIVERINE || (TIDAL && (MG_MEDIUM[a.speciesId] !== MGMedium.AIR || perched.has(a.id))) ? undefined : UNDERWATER ? (REEF.SWIM_ALT[a.speciesId] ?? a.alt) : // river: hooks.fixAlt keeps every height
           ARBOREAL && a.speciesId !== ROLES.raptor ? a.alt : // amazon: each keeps its perch height in the forest (ids.js PERCH_ALT)
           sp.stratum === Stratum.AIR && !perched.has(a.id) ? a.alt : undefined, // reef: every animal keeps its swimming height
        hunger: 0, hunt: null, perchHome: null, retreatFrom: null, respawnAt: 0, killId: null,
        nextHuntAt: GUILD[a.speciesId] ? ECO.HUNT_FIRST_S[0] + rng() * (ECO.HUNT_FIRST_S[1] - ECO.HUNT_FIRST_S[0]) : Infinity,
        // movement and rest (behave.js)
        hd: 0, v: 0, restAt: Infinity, restUntil: 0, riseUntil: 0, roseAt: -Infinity, feeding: false, boutAt: 0, coastUntil: 0, coastV: 0,
        curve: 0, curveDir: 1, fleeAng: null, guardUntil: 0, mobUntil: 0, mobAt: null, jinkSign: 1, jinkOff: 0.5, jinkUntil: 0, coastDur: 1, strikeEnd: 0, pool: undefined, field: null, access: -1, inField: false,
        progBest: Infinity, progT: 0,
        alarmMem: [], lastFed: 0, kills: 0, // dynamics.js: predator alarm memory, starvation clock, kills since last young
      });
      const m = meta.get(a.id);
      if (anchorR && anchorR[a.speciesId] !== undefined) { m.den = { x: a.x, y: a.y }; m.denR = anchorR[a.speciesId]; }
      m.hd = m.heading;
      const R = REST[a.speciesId];
      if (R && !perched.has(a.id)) m.restAt = rng() * R.every[1] * 0.6; // illustrative: some animals bed down in the first minute
      if (BOUT[a.speciesId]) { m.feeding = rng() < 0.5; m.boutAt = rng() * 4; }
      if (UNDERWATER && a.speciesId === 'french-grunt') { // reef: the school's day reef and its night seagrass spot (diel.js; no rng draw)
        const key = `${Math.round(a.x / 20)},${Math.round(a.y / 20)}`;
        let n = DL.gruntNightSpot(key, a.x, a.y);
        for (let k = 0; k < 8 && !(n.x > FRAME_MIN + 5 && n.x < FRAME_MAX - 5 && n.y > FRAME_MIN + 5 && n.y < FRAME_MAX - 5 && sample(n.x, n.y).cover !== Cover.WATER); k++) n = { x: (n.x + a.x) / 2, y: (n.y + a.y) / 2 };
        m.gruntKey = key; m.gruntDay = { x: a.x, y: a.y }; m.gruntNight = n;
      }
    }
  }
  initMeta();
  if (o.young === true) setYoungOn(true);
  const _dynInit = () => { if (dynOn) enableDyn(); }; // runs once everything below exists (see the end of createSim)

  // ----- geometry / movement -----
  const lo = FRAME_MIN + SIM.EDGE_PAD_M, hi = FRAME_MAX - SIM.EDGE_PAD_M;
  const blocked = (a, x, y) => {
    if (RIVERINE) return river.blocked(a, x, y); // river: each animal's medium (src/river/hooks.js)
    if (TIDAL) return mg.blocked(a, x, y) || inPool(x, y); // mangrove: each animal's medium at the current tide (src/mangrove/hooks.js)
    if (airborneNow(a)) return false; // in the air at any height: the creek does not stop a stooping raptor or a bird coming down
    if (PYRIC && te.fireBlocks(a, x, y)) return true; // top end: nobody walks into flames
    for (const p of pools) if (Math.hypot(x - p.x, y - p.y) < p.r + SIM.POOL_STANDOFF_M - 0.05) return true;
    return sample(x, y).cover === Cover.WATER;
  };
  /** True when the straight line from a toward (x, y) crosses ground a cannot enter (checked every 2 m, or at 60 points on a longer line). */
  const lineBlocked = (a, x, y) => {
    const d = Math.hypot(x - a.x, y - a.y), n = Math.min(60, Math.ceil(d / 2));
    for (let i = 1; i < n; i++) { const f = i / n; if (blocked(a, a.x + (x - a.x) * f, a.y + (y - a.y) * f)) return true; }
    return false;
  };
  /** Move toward heading (dirx, diry) by dist; rotate away from obstacles. Returns true if moved. */
  function move(a, m, dx, dy, dist, ignoreWater) {
    const len = Math.hypot(dx, dy);
    if (!(len > 1e-9) || !(dist > 0)) return false;
    const ux = dx / len, uy = dy / len;
    const tries = ignoreWater ? [0] : [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8];
    for (const off of tries) {
      const ang = off * m.side;
      const c = Math.cos(ang), s = Math.sin(ang);
      const nx = clamp(a.x + (ux * c - uy * s) * dist, lo, hi);
      const ny = clamp(a.y + (ux * s + uy * c) * dist, lo, hi);
      if (!ignoreWater && blocked(a, nx, ny)) continue;
      a.x = nx; a.y = ny;
      return true;
    }
    m.side = -m.side;
    return false;
  }

  // ----- steering: turn-rate-limited heading, speed easing, look-ahead around water (behave.js) -----
  const WN = Math.ceil((FRAME_MAX - FRAME_MIN) / STEER.WATER_CELL_M);
  const waterMap = new Uint8Array(WN * WN); // lazily filled: 0 unknown, 1 dry, 2 water (cover at the cell centre); only used to look ahead
  const wcell = (v) => clamp(Math.floor((v - FRAME_MIN) / STEER.WATER_CELL_M), 0, WN - 1);
  function waterCell(i, j) {
    const k = j * WN + i;
    let w = waterMap[k];
    if (!w) {
      const c = STEER.WATER_CELL_M;
      w = sample(FRAME_MIN + (i + 0.5) * c, FRAME_MIN + (j + 0.5) * c).cover === Cover.WATER ? 2 : 1;
      waterMap[k] = w;
    }
    return w === 2;
  }
  const inPool = (x, y) => {
    for (const p of pools) if (Math.hypot(x - p.x, y - p.y) < p.r + SIM.POOL_STANDOFF_M - 0.05) return true;
    return false;
  };
  /** Cheap obstacle test for ground animals (cached water map plus the pool discs); the frame edge counts as an obstacle. */
  const softBlocked = (x, y) => x < lo || x > hi || y < lo || y > hi || inPool(x, y) || waterCell(wcell(x), wcell(y));
  const teSoft = PYRIC ? (x, y) => softBlocked(x, y) || te.burning(x, y) : null; // top end: flames are a wall for the look-ahead too
  const edgeBlocked = (x, y) => x < lo || x > hi || y < lo || y > hi; // fliers ignore water but still turn back at the frame edge
  function aheadBlocked(x, y, ang, L, test = softBlocked) {
    const c = Math.cos(ang), s = Math.sin(ang);
    // Sample the whole line at the water-map cell size: two probes (L and L/2) let a running animal's look-ahead step over a creek
    // narrower than L/2, and the bump-and-turn below then pinned fleeing pronghorn at the bank for minutes (1.14.0 review).
    for (let d = STEER.WATER_CELL_M; d < L; d += STEER.WATER_CELL_M) if (test(x + c * d, y + s * d)) return true;
    return test(x + c * L, y + s * L);
  }
  const nearPool = (x, y, r) => { for (const p of pools) if (Math.hypot(x - p.x, y - p.y) < p.r + r) return true; return false; };
  // In the air for movement (obstacles, look-ahead). Lower than airborne() below, which asks whether a bird is out of a ground hunter's
  // reach: a raptor stooping under 3 m used to count as a ground animal and stuck at the creek bank.
  const airborneNow = (a) => RIVERINE ? river.flying(a) : TIDAL ? mg.flying(a) : !UNDERWATER && !(ARBOREAL && !freeRaptor(a)) && a.alt !== undefined && a.alt > SIM.GROUNDED_ALT_M && a.state !== 'perch'; // underwater nothing flies over the crest
  /** A flushed grass bird may come down here: not over the creek or a pool (it would land on the water and be stuck there as a ground animal). */
  const canLand = (a) => !inPool(a.x, a.y) && sample(a.x, a.y).cover !== Cover.WATER;

  /**
   * One steering step. Wants to head along `wantAng` at `wantV` m/s. Looks ahead and bends around water and the frame edge,
   * limits the turn to the species' turn rate (running turns wider than walking), eases speed with its acceleration and
   * deceleration, slows while still turning, then moves. `run` in [0, 1] blends walk to run turn rates; `ignore` skips obstacles
   * (airborne); `near` is the distance to a goal, which lets an animal bank harder close in (landing, catching).
   * Returns true when the animal moved.
   */
  function steer(a, m, wantAng, wantV, dt, ignore, run = 0, near = Infinity) {
    const P = moveProfile(a.speciesId);
    ignore = ignore || airborneNow(a);
    let tr = P.turn[0] + (P.turn[1] - P.turn[0]) * clamp(run, 0, 1);
    if (tr < 3 && m.v > 0.3 && near < SIM.NEAR_BANK_X * m.v / tr) tr *= SIM.NEAR_BANK_X;
    m.v = easeSpeed(m.v, wantV, P.acc, P.dec, dt);
    let ang = wantAng;
    if (near > SIM.GOAL_CLOSE_M && (m.v > 0.05 || wantV > 0.05)) { // within GOAL_CLOSE_M of a goal that was picked on dry ground, go straight in
      const vL = Math.max(m.v, wantV * 0.6);
      const test = ignore ? edgeBlocked : RIVERINE ? river.softTest(a, edgeBlocked) : TIDAL ? mg.softTest(a, edgeBlocked) : PYRIC ? teSoft : softBlocked;
      const L = Math.min(ignore ? clamp(vL * SIM.AIR_LOOK_S, SIM.AIR_LOOK_M[0], SIM.AIR_LOOK_M[1]) : clamp(vL * STEER.LOOK_S, STEER.LOOK_MIN_M, STEER.LOOK_MAX_M),
        Math.max(0.6, near - 0.3)); // never look past the goal itself
      // Ground animals also probe the next step or two with the exact bank test: the 2 m map can call a bank corner dry that the step
      // itself refuses, and an animal that only finds out by bumping turns back into it (the bank-corner deadlock). Not at a full run:
      // flight picks its own way along a bank (awayFromThreat).
      const probe = ignore || run >= 1 ? 0 : clamp(vL * SIM.BANK_PROBE_S, SIM.BANK_PROBE_M[0], Math.min(SIM.BANK_PROBE_M[1], L));
      const shut = (g) => aheadBlocked(a.x, a.y, g, L, test) || (probe > 0 && (blocked(a, a.x + Math.cos(g) * probe, a.y + Math.sin(g) * probe) || blocked(a, a.x + Math.cos(g) * probe * 0.5, a.y + Math.sin(g) * probe * 0.5)));
      if (shut(ang)) {
        let found = false;
        for (const off of STEER.AVOID_FAN) {
          for (const sg of [m.side, -m.side]) {
            if (!shut(wantAng + off * sg)) { ang = wantAng + off * sg; m.side = sg; found = true; break; }
          }
          if (found) break;
        }
        if (!found) ang = wantAng + m.side * Math.PI * 0.6; // boxed in: peel away
      }
    }
    if (m.v > 0.05 || wantV > 0.05) m.hd = turnToward(m.hd, ang, tr * dt);
    const turnErr = Math.abs(wrapPi(ang - m.hd));
    const dist = m.v * (1 - STEER.TURN_SLOW * Math.min(1, turnErr / (Math.PI / 2))) * dt;
    if (!(dist > 1e-9)) return false;
    const nx = clamp(a.x + Math.cos(m.hd) * dist, lo, hi), ny = clamp(a.y + Math.sin(m.hd) * dist, lo, hi);
    if (!ignore && blocked(a, nx, ny)) { // the cached map missed it (a cell centre was dry but the bank edge is not): remember, and turn
      waterMap[wcell(ny) * WN + wcell(nx)] = 2; // also marks pool-disc blocks, which keeps later look-aheads off the standoff ring
      m.hd = wrapPi(m.hd + m.side * tr * dt);
      m.v *= Math.pow(SIM.BLOCK_SLOW, dt / 0.1);
      return false;
    }
    a.x = nx; a.y = ny;
    return true;
  }
  /** Speed that lets the animal stop within `d` metres at its deceleration. */
  const arriveV = (a, v, d) => Math.min(v, Math.sqrt(2 * moveProfile(a.speciesId).dec * Math.max(0, d)) * 0.9 + 0.2, SIM.ARRIVE_K * d + 0.25);
  /** Hold position: ease to a stop (and, when `faceAng` is given, turn toward it at the walking turn rate). */
  function hold(a, m, dt, faceAng) {
    const P = moveProfile(a.speciesId);
    m.v = easeSpeed(m.v, 0, P.acc, P.dec, dt);
    if (faceAng !== undefined) m.hd = turnToward(m.hd, faceAng, P.turn[0] * dt);
    if (m.v > 0.02) {
      const nx = clamp(a.x + Math.cos(m.hd) * m.v * dt, lo, hi), ny = clamp(a.y + Math.sin(m.hd) * m.v * dt, lo, hi);
      if (airborneNow(a) || !blocked(a, nx, ny)) { a.x = nx; a.y = ny; } else m.v = 0;
    }
  }

  // Flow fields toward each pool access point (cost-to-go over a 4 m grid, built on first use, ~tens of ms). A cell is blocked when any
  // of the four 2 m water-map cells in it is water, so the path cannot slip across the creek between samples.
  const fields = new Map();
  function fieldFor(pi, k) {
    const key = pi * 8 + k;
    let F = fields.get(key);
    if (F) return F;
    const pool = pools[pi], acc = accessAll[pi][k];
    const cell = STEER.FIELD_CELL_M, n = Math.round((2 * STEER.FIELD_R_M) / cell);
    const blockedCell = (x, y) => {
      if (x < lo || x > hi || y < lo || y > hi || inPool(x, y)) return true;
      const i = wcell(x), j = wcell(y);
      return waterCell(i, j) || waterCell(wcell(x - 1), wcell(y - 1)) || waterCell(wcell(x + 1), wcell(y - 1)) || waterCell(wcell(x - 1), wcell(y + 1)) || waterCell(wcell(x + 1), wcell(y + 1));
    };
    F = buildFlowField({ x0: pool.x - STEER.FIELD_R_M, y0: pool.y - STEER.FIELD_R_M, cell, n, blocked: blockedCell, seeds: [[acc.x, acc.y]] });
    fields.set(key, F);
    return F;
  }

  // Animals that threaten species X (D[b][X] > 0), in animal order: nearestThreat and detectHunters scan these instead of everyone.
  const threatsTo = new Map(), preyOfSp = new Map();
  for (const sid of new Set(animals.map((a) => a.speciesId))) {
    threatsTo.set(sid, animals.filter((b) => (D[b.speciesId] && D[b.speciesId][sid]) > 0));
    preyOfSp.set(sid, animals.filter((b) => (D[sid] && D[sid][b.speciesId]) > 0));
  }
  // Species with their own interaction rules (savanna TRAITS; empty on the plains, where every hook below is a no-op).
  const TRAIT = UNDERWATER ? REEF.TRAITS : ARBOREAL ? AMZ.TRAITS : NIVAL ? ARC.TRAITS : RIVERINE ? RIV.TRAITS : ARID ? DES.TRAITS : TIDAL ? MG.TRAITS : SAV.TRAITS;
  const traitLists = new Map();
  for (const sid of new Set(animals.map((a) => a.speciesId))) if (TRAIT[sid]) traitLists.set(sid, animals.filter((a) => a.speciesId === sid));
  let guarded = new Set(); // animals with a sentinel on duty within ECO.GROUP_R_M (the sentinel included)
  const onGuard = (a, m, now) => m.guardUntil > now && m.mode === 'forage' && !a.taken;
  /** Sentinel duty: a group with no guard gets one, a calm, well-fed member that stands watch for a bout (TRAITS.sentinel). */
  function refreshGuards(now) {
    guarded = new Set();
    for (const [sid, list] of traitLists) {
      const T = TRAIT[sid].sentinel;
      if (!T) continue;
      const guards = list.filter((a) => onGuard(a, meta.get(a.id), now));
      for (const a of list) {
        if (a.taken) continue;
        const m = meta.get(a.id);
        if (onGuard(a, m, now) || guards.some((g) => Math.hypot(g.x - a.x, g.y - a.y) <= ECO.GROUP_R_M)) { guarded.add(a.id); continue; }
        if (m.mode !== 'forage' || m.hunger > T.maxHunger || (groups.get(a.id) || 1) < T.minGroup || fear.fear(a.id) >= SIM.ALERT_F) continue;
        m.guardUntil = now + lerpRange(T.dutyS, rng());
        guards.push(a); guarded.add(a.id);
      }
    }
    // Mobbing: a group that comes across one of the predators it mobs (a snake lying in ambush) within mobFindM gathers round it.
    for (const [sid, list] of traitLists) {
      const T = TRAIT[sid];
      if (!T.mobs) continue;
      for (const p of animals) {
        if (p.taken || !T.mobs.includes(p.speciesId)) continue;
        const mp = meta.get(p.id);
        if (mp.script || mp.mode === 'retreat' || now < (mp.mobbedAt ?? -Infinity) + T.mobAgainS) continue;
        const b = list.find((c) => !c.taken && (groups.get(c.id) || 1) >= T.mobMinGroup && Math.hypot(c.x - p.x, c.y - p.y) <= T.mobFindM && meta.get(c.id).mode === 'forage');
        if (b) { mp.mobbedAt = now; mob(p, mp, b, now); }
      }
    }
  }
  /** A group mobs a predator it has found (TRAITS.mobs): the predator drops its hunt and withdraws; the group gathers round the spot. */
  function mob(p, mp, b, now) {
    const T = TRAIT[b.speciesId];
    logEco({ t: now, kind: 'mob', predator: p.speciesId, prey: b.speciesId, predatorId: p.id, preyId: b.id, n: groups.get(b.id) || 1 });
    mp.mobbedAt = now; // every mob path starts the TRAIT mobAgainS cooldown (1.17.4: the sight path skipped it)
    endHunt(p, mp, now, null);
    mp.mode = 'retreat'; mp.retreatFrom = { x: b.x, y: b.y }; mp.retreatUntil = now + SIM.RETREAT_S;
    for (const c of traitLists.get(b.speciesId) || []) {
      if (c.taken || Math.hypot(c.x - b.x, c.y - b.y) > ECO.GROUP_R_M) continue;
      const mc = meta.get(c.id);
      if (mc.mode !== 'forage' && mc.mode !== 'rest' && mc.mode !== 'rise') continue;
      mc.mode = 'forage'; mc.mobUntil = now + T.mobS; mc.mobAt = { x: p.x, y: p.y };
    }
  }

  function nearestThreat(a) {
    let best = null, bd = 400 * 400; // illustrative: only threats within 400 m matter for flight direction
    for (const b of threatsTo.get(a.speciesId) || []) {
      if (b === a || b.taken) continue;
      const d2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      if (d2 < bd) { bd = d2; best = b; }
    }
    return best;
  }

  function herdCentroid(a) {
    let sx = 0, sy = 0, n = 0;
    for (const b of animals) if (b.speciesId === a.speciesId && b !== a && !b.taken && Math.hypot(b.x - a.x, b.y - a.y) <= SIM.HERD_R_M) { sx += b.x; sy += b.y; n++; }
    return n ? { x: sx / n, y: sy / n } : null;
  }

  // Dry access points on each pool bank: first dry ring point at r = pool.r + 1 ... + 13, at 15 degree steps,
  // then ACCESS_POINTS of them spread at least 90 degrees apart (greedy).
  const accessFor = (pool) => {
    const cand = [];
    for (let k = 0; k < 24; k++) {
      const ang = (k / 24) * 2 * Math.PI;
      for (let r = pool.r + SIM.POOL_STANDOFF_M; r <= pool.r + 14; r += 1) {
        const x = pool.x + Math.cos(ang) * r, y = pool.y + Math.sin(ang) * r;
        if (sample(x, y).cover !== Cover.WATER) { cand.push({ x, y, ang }); break; }
      }
    }
    const out = [];
    for (const c of cand) {
      if (out.length >= SIM.ACCESS_POINTS) break;
      if (out.every((p) => Math.abs(Math.atan2(Math.sin(c.ang - p.ang), Math.cos(c.ang - p.ang))) >= Math.PI / 2 - 1e-9)) out.push(c);
    }
    return out.length ? out : [{ x: pool.x + pool.r + SIM.POOL_STANDOFF_M, y: pool.y, ang: 0 }];
  };
  const accessAll = pools.map(accessFor);

  /**
   * Choose where to drink. Inside a pool's flow field the access point is the cheapest by walking cost (the creek is a wall, so the
   * nearest bank by straight line may be unreachable); outside it, the nearest by straight line. Mostly the best, 25% the runner-up.
   * Returns false when every access point is unreachable from here.
   */
  function pickDrinkTarget(a, m) {
    m.pool = nearestPool(a.x, a.y);
    const pool = pools[m.pool], access = accessAll[m.pool];
    const inside = Math.abs(a.x - pool.x) < STEER.FIELD_R_M && Math.abs(a.y - pool.y) < STEER.FIELD_R_M;
    m.inField = inside;
    const order = access.map((p, k) => {
      const F = inside ? fieldFor(m.pool, k) : null;
      return { p, k, F, c: inside ? fieldCost(F, a.x, a.y) : null, d: Math.hypot(p.x - a.x, p.y - a.y) };
    });
    const usable = inside ? order.filter((o) => Number.isFinite(o.c)) : order;
    if (!usable.length) return false;
    usable.sort((u, v) => (inside ? u.c - v.c : u.d - v.d));
    const pick = usable.length > 1 && rng() < 0.25 ? usable[1] : usable[0]; // illustrative: mostly the best
    let tx = pick.p.x, ty = pick.p.y;
    for (let i = 0; i < 6; i++) {
      const jx = pick.p.x + (rng() - 0.5) * 2 * SIM.ACCESS_JITTER_M, jy = pick.p.y + (rng() - 0.5) * 2 * SIM.ACCESS_JITTER_M;
      if (sample(jx, jy).cover !== Cover.WATER && Math.hypot(jx - pool.x, jy - pool.y) >= pool.r + SIM.POOL_STANDOFF_M) { tx = jx; ty = jy; break; }
    }
    m.target = { x: tx, y: ty };
    m.access = pick.k;
    m.field = pick.F;
    m.stuck = 0;
    m.progBest = Infinity; m.progT = fear.time();
    return true;
  }

  function setAlt(a, target, dt, rate) {
    const cur = a.alt || 0;
    const nxt = cur + clamp(target - cur, -rate * dt, rate * dt);
    if (nxt < 0.05 && target === 0) delete a.alt; else a.alt = nxt;
  }

  // ----- neighbours of herd and flock species (refreshed every NBR_REFRESH_S) -----
  const herdMembers = new Map();
  for (const sid of new Set(animals.map((a) => a.speciesId))) if (HERD[sid]) herdMembers.set(sid, animals.filter((a) => a.speciesId === sid));
  let nbr = new Map(), nbrAt = -Infinity;
  function refreshNbrs(now) {
    if (now - nbrAt < NBR_REFRESH_S) return;
    nbrAt = now;
    for (const [sid, list] of herdMembers) {
      const grp = [];
      for (const a of list) if (!a.taken) { const mm = meta.get(a.id); grp.push({ id: a.id, x: a.x, y: a.y, hd: mm.hd, resting: mm.mode === 'rest' }); }
      for (let i = 0; i < grp.length; i++) nbr.set(grp[i].id, neighbourSummary(grp, i, SIM.HERD_R_M, HERD[sid].sep));
    }
  }
  /** Free-running perch hunters: the Amazon's hawk and, in the Arctic, the owl, hawk, jaegers, gyrfalcon, gull and raven (src/arctic/depth.js). */
  const freeRaptor = (a) => (ARBOREAL && PERCH_HUNTERS.includes(a.speciesId)) || (NIVAL && ARC_DEPTH.FREE_RAPTORS.includes(a.speciesId));
  const HAWK_PERCH = NIVAL ? ARC_DEPTH.PERCH : AMZ.HAWK_PERCH;
  const middayNow = (a) => { const MD = AMZ.MIDDAY[a.speciesId]; if (!MD) return false; const h = hour(); return h >= MD.from && h < MD.to; };
  const classMemo = new Map(); // species id -> movement class name (looked up per fleeing animal per tick: cache the key scan)
  const classOf = (id) => { let c = classMemo.get(id); if (c === undefined) { const P = moveProfile(id); c = Object.keys(MOVE).find((k) => MOVE[k] === P) || 'bird'; classMemo.set(id, c); } return c; };

  // ----- per-animal update -----
  function updateAnimal(a, dt, now) {
    const m = meta.get(a.id);
    const sp = speciesMap[a.speciesId];
    if (!m || !sp) return;
    let [vForage, vTravel, vFlee] = spd(a.speciesId);
    const youngAge = youngOn ? youngAges.get(a.id) : undefined;
    if (youngAge !== undefined) { const k = YG.speedScale(youngAge) || 1; vForage *= k; vTravel *= k; vFlee *= k; } // young: slower while growing (a hider does not move off its bed)
    const f = fear.fear(a.id);

    if (a.taken) { if (!a.dead && now >= m.respawnAt) respawn(a, m); return; } // a dead animal (dynamics) never comes back
    if (m.script) { runScript(a, m, dt, now); return; }
    if (RIVERINE && river.control(a, m, dt, now, f, fear.shouldFlee(a.id))) return; // river: flights, carrying, piracy chases, dives, basking and schooling (src/river/wire.js)
    if (dep) dep.animalStep(a, m, dt, now); // amazon: a held height after an alarm, and the way back to the usual one
    if (arc && arc.controls(a, m, dt, now)) return; // arctic: away migrants, held prey, and the fox's and ermine's snow hunts
    if (ARID && desert.control(a, m, dt, now, f, fear.shouldFlee(a.id))) return; // desert: snake ambush, signallers holding their ground, the activity gate and giving-up densities (src/desert/hooks.js)
    if (PYRIC && te.control(a, m, dt, now)) return; // top end: the front's prey, fire foragers, scar hunters (src/topend/hooks.js)
    if (TIDAL && mg.control(a, m, dt, now)) return; // mangrove: the crabs' visual escape and the tide, fish and edge hunters following the water (src/mangrove/hooks.js, wire.js)
    if (m.mode === 'perch') {
      a.state = 'perch';
      const hawkFree = freeRaptor(a);
      if (hawkFree && hawkLoaf(a, m, now, f)) return; // sitting still between hunts
      if (ecoOn && GUILD[a.speciesId] && now >= m.nextHuntAt && f < ECO.HUNT_MAX_F && (!RIVERINE || river.huntOk(a, now)) && (!ARID || desert.huntOk(a, now)) && (!TIDAL || mg.huntOk(a)) && (!clockOn || dielOk(a, now))) startHunt(a, m, now, 'perch');
      if (m.mode === 'perch' && hawkFree) hawkPerchStep(a, m, now, f);
      if (m.mode === 'perch') return;
    }
    if (ARBOREAL && m.mode === 'forage' && SIT_AND_WAIT.includes(a.speciesId) && boaIdle(a, m, dt, now, f)) return; // the boa sits at its site and strikes only what comes within reach

    if (youngAge !== undefined && youngStep(a, m, youngAge, f, dt)) return; // FAWN-1: a hider lies still instead of fleeing; a follower closes up on an adult
    // Hunger (asset protection, RESEARCH §11): rises while an animal hides or flees instead of feeding. Prey only.
    const hungry = ecoOn && !GUILD[a.speciesId];
    if (hungry && (m.mode === 'hidden' || m.mode === 'flee')) m.hunger = Math.min(1, m.hunger + dt / ECO.HUNGER_UP_S);

    // A bedded or sunbathing animal does not bolt: it first gets up (REST.rise seconds, longer for a bison than a lark), then flees.
    const RS = REST[a.speciesId];
    if (m.mode === 'rest' && sp.refuge && fear.shouldFlee(a.id)) { m.mode = 'rise'; m.riseUntil = now + (RS ? RS.rise : 0.5); }

    // Enter / leave flight. A hunter that is scared enough to flee drops its hunt (fear suppresses hunting).
    if (m.mode !== 'hidden' && m.mode !== 'sleep' && m.mode !== 'flee' && !(m.mode === 'rise' && now < m.riseUntil) && fear.shouldFlee(a.id) && sp.refuge) {
      if (m.hunt || m.mode === 'feed' || m.mode === 'scavenge') endHunt(a, m, now, 'abandoned out of fear');
      m.mode = 'flee';
      m.target = null;
      m.curve = 0; m.curveDir = rng() < 0.5 ? 1 : -1; m.jinkUntil = 0; m.fleeAng = null; // fresh flight shape
      m.guardUntil = 0; m.mobUntil = 0; // a sentinel or mobber that bolts is off duty
      m.fleeFrom = { x: a.x, y: a.y };
      m.retreatFrom = null; // a flight ends any retreat: a later pool retreat must not run from an old kill spot (or skip its thirst retry)
    }
    if (m.mode === 'hidden') {
      const release = SIM.HIDE_RELEASE_F + (hungry ? ECO.HUNGER_RISK * m.hunger : 0);
      if (f < release) { m.mode = 'forage'; settle(a, m); a.state = 'forage'; } else a.state = 'hidden';
      m.v = 0;
      return;
    }
    if (m.mode === 'flee') {
      a.state = 'flee';
      if (f < SIM.FLEE_END_F) {
        settle(a, m);
        if (m.perchHome) { m.mode = 'return'; return; }
        // Flight does not stop the instant fear drops: it carries on, slowing, for a few seconds.
        m.mode = 'coast'; m.coastDur = FLIGHT.COAST_S[classOf(a.speciesId)] || 1; m.coastUntil = now + m.coastDur; m.coastV = m.v;
        return;
      }
      if (dep && dep.coverNear(a, m)) { m.mode = 'hidden'; a.state = 'hidden'; m.target = null; m.v = 0; return; } // amazon: a swarm follower dives into the understory near the front
      fleeStep(a, m, sp, vFlee, dt, now);
      return;
    }
    if (m.mode === 'coast') {
      a.state = 'alert';
      const flusher = sp.refuge === 'flight' && sp.stratum === Stratum.GRASS;
      // A flushed bird comes down only over dry ground: over water it flies on at its coasting speed, and the slow-down starts once it is clear.
      if (flusher && a.alt !== undefined && !canLand(a)) m.coastUntil = now + m.coastDur;
      const left = (m.coastUntil - now) / m.coastDur;
      if (left <= 0) { m.mode = 'forage'; settle(a, m); return; }
      steer(a, m, m.hd, Math.max(vForage, vForage + (m.coastV * FLIGHT.COAST_START - vForage) * left), dt, false, 0.5);
      if (flusher && a.alt !== undefined && canLand(a)) setAlt(a, 0, dt, 4);
      return;
    }
    // Reef: sheltering outside its active hours (diel.js). Wakes when its hours come round; a predator's approach does not flush it
    // (it is in a crevice, like a hidden animal), but an electric probe or a moray can still find it.
    if (m.mode === 'sleep') {
      a.state = 'rest';
      hold(a, m, dt);
      if (DL.active(a.speciesId, hour())) { m.mode = 'forage'; settle(a, m); }
      return;
    }
    // Resting and getting up
    if (m.mode === 'rest') {
      a.state = 'rest';
      hold(a, m, dt);
      if (now >= m.restUntil) { m.mode = 'rise'; m.riseUntil = now + 0.5; } // illustrative: a short stretch and look round
      else if (f > RS.wakeF) { m.mode = 'rise'; m.riseUntil = now + RS.rise; }
      return;
    }
    if (m.mode === 'rise') {
      a.state = 'alert';
      hold(a, m, dt);
      if (now >= m.riseUntil) {
        m.mode = 'forage'; settle(a, m); m.roseAt = now;
        if (RS) m.restAt = now + lerpRange(RS.every, rng());
      }
      return;
    }

    // Predators: hunting, feeding, taking over kills, flying back to a perch
    if (m.mode === 'hunt' || m.mode === 'chase') { huntStep(a, m, dt, now, vTravel, vFlee); return; }
    if (m.mode === 'feed') {
      a.state = 'feed';
      // A scavenger that won the carcass from a few metres off, or from the air, closes in and comes down to it before it eats.
      const k = m.killId && kills.find((q) => q.id === m.killId);
      const dk = k ? Math.hypot(k.x - a.x, k.y - a.y) : 0;
      if (a.alt !== undefined && a.alt > SIM.FEED_ALT_M) setAlt(a, SIM.FEED_ALT_M, dt, UNDERWATER ? REEF.ECO.STOOP_MS : ARBOREAL ? AMZ.ECO.STOOP_MS : 20); // illustrative: the stoop rate (huntStep)
      if (dk > SIM.REFUGE_REACH_M) steer(a, m, Math.atan2(k.y - a.y, k.x - a.x), arriveV(a, Math.max(vTravel, 1), dk), dt, false, 0.3, dk);
      else hold(a, m, dt);
      if (now >= m.feedUntil) { dropKill(m); m.mode = m.perchHome ? 'return' : 'forage'; settle(a, m); }
      return;
    }
    if (m.mode === 'scavenge') { scavengeStep(a, m, dt, now, vTravel); return; }
    if (m.mode === 'return') { returnStep(a, m, dt, vTravel, vFlee); return; }
    if (m.mode === 'relocate') { relocateStep(a, m, dt, now, vTravel); return; }

    // Displaced at the pool or at a kill
    if (m.mode === 'retreat') {
      a.state = 'retreat';
      if (now >= m.retreatUntil) {
        const fromKill = !!m.retreatFrom;
        m.retreatFrom = null;
        m.mode = m.perchHome ? 'return' : 'forage'; settle(a, m);
        if (!fromKill) m.thirstAt = now + SIM.RETRY_S;
        return;
      }
      const from = m.retreatFrom || pools[m.pool || 0];
      steer(a, m, Math.atan2(a.y - from.y, a.x - from.x), vTravel, dt, false, 0.3);
      return;
    }

    // Reef day and night (diel.js): outside its active hours a fish shelters where it is, and a French grunt school swims out to the
    // seagrass after dusk and back over its reef before dawn (RESEARCH §14, Helfman et al. 1982).
    if (UNDERWATER && m.mode === 'forage') {
      const h = hour();
      if (f < SIM.ALERT_F && !DL.active(a.speciesId, h)) { m.mode = 'sleep'; a.state = 'rest'; hold(a, m, dt); return; }
      if (m.gruntKey) {
        const goal = DL.gruntSide(m.gruntKey, h) === 'night' ? m.gruntNight : m.gruntDay;
        const dg = Math.hypot(goal.x - a.x, goal.y - a.y);
        if (dg > DL.DIEL.ARRIVE_M) { a.state = 'transit'; steer(a, m, Math.atan2(goal.y - a.y, goal.x - a.x), arriveV(a, vTravel, dg), dt, false, 0.3, dg); return; }
        if (m.home.x !== goal.x || m.home.y !== goal.y) m.home = { x: goal.x, y: goal.y };
      }
    }
    // Shared diel clock (src/diel.js, plains and savanna, only with o.clock): outside its activity period a calm animal rests where it is instead of foraging
    // or starting a hunt; a hunt already running, a thirst walk already under way and a fleeing animal are not interrupted.
    if (clockOn && m.mode === 'forage' && f < SIM.ALERT_F) {
      if (!dielOk(a, now)) { a.state = 'rest'; hold(a, m, dt); return; }
    }
    // A predator that is calm enough starts a hunt, or goes to take over a nearby kill
    if (ecoOn && m.mode === 'forage' && GUILD[a.speciesId] && f < ECO.HUNT_MAX_F) {
      if (SCAVENGERS.includes(a.speciesId) && seekKill(a, m)) { scavengeStep(a, m, dt, now, vTravel); return; }
      if (now >= m.nextHuntAt && (!RIVERINE || river.huntOk(a, now)) && (!ARID || desert.huntOk(a, now)) && (!TIDAL || mg.huntOk(a)) && startHunt(a, m, now, huntKind(a))) { huntStep(a, m, dt, now, vTravel, vFlee); return; }
    }
    if (RIVERINE && ecoOn && m.mode === 'forage' && f < ECO.HUNT_MAX_F) { // river: a pike, bass or walleye that smells a minnow's cue swims to where it was released (hooks.js attractGoal)
      const g = river.attractGoal(a), dg = g ? Math.hypot(g.x - a.x, g.y - a.y) : 0;
      if (g && dg > 1) { a.state = 'transit'; steer(a, m, Math.atan2(g.y - a.y, g.x - a.x), arriveV(a, Math.max(vTravel, 0.5 * vFlee), dg), dt, false, 0.5, dg); return; }
    }
    if (ARBOREAL && m.mode === 'forage' && f < SIM.ALERT_F) { // amazon: the ocelot walks the floor toward the nearest prey it can reach; a swarm follower returns to the front at travel speed (depth.js travelGoal)
      const g = dep.travelGoal(a, m, now, D), dg = g ? Math.hypot(g.x - a.x, g.y - a.y) : 0;
      if (g && dg > g.arriveM) { a.state = 'transit'; steer(a, m, Math.atan2(g.y - a.y, g.x - a.x), arriveV(a, vTravel, dg), dt, false, 0.3, dg); return; }
    }

    // Thirst: periodic walk to the pool
    if (sav && m.mode === 'forage' && now >= m.thirstAt) { const waitS = sav.thirstDefer(a, m, now); if (waitS > 0) m.thirstAt = now + waitS; } // savanna: a predator at the pool delays the walk
    if (m.mode === 'forage' && now >= m.thirstAt && !(UNDERWATER && !DL.isDayWindow(hour()))) { // reef: cleaner gobies work by day only (diel.js)
      m.mode = 'approach';
      if (!pickDrinkTarget(a, m)) { m.mode = 'forage'; settle(a, m); m.thirstAt = now + SIM.RETRY_S; } // no reachable bank from here
    }
    if (m.mode === 'approach') {
      a.state = 'drink';
      if (!m.inField && Math.abs(a.x - pools[m.pool].x) < STEER.FIELD_R_M && Math.abs(a.y - pools[m.pool].y) < STEER.FIELD_R_M) {
        if (!pickDrinkTarget(a, m)) { m.mode = 'forage'; settle(a, m); m.thirstAt = now + SIM.RETRY_S; return; } // entered the field: re-choose the bank by path cost
      }
      const d = Math.hypot(m.target.x - a.x, m.target.y - a.y);
      if (d < 0.5) {
        m.mode = 'drinking';
        m.drinkUntil = now + (sav ? sav.drinkSeconds(a, m, now, SIM.DRINK_S) : UNDERWATER ? (REEF.CLEAN_S[a.speciesId] ?? SIM.DRINK_S) : SIM.DRINK_S) * (0.75 + 0.5 * rng()); // savanna: longer at a risky pool; reef: measured seconds per clean
        return;
      }
      let ang = Math.atan2(m.target.y - a.y, m.target.x - a.x);
      if (m.field && d > 8) { const h = fieldHeading(m.field, a.x, a.y); if (h !== null) ang = h; } // follow the flow field until the last few metres
      steer(a, m, ang, arriveV(a, vTravel, d), dt, false, 0.3, d);
      // Progress: nearer by path cost (or straight distance outside the field); give up when it stalls
      const c = m.field ? fieldCost(m.field, a.x, a.y) : d;
      const cm = Number.isFinite(c) ? (m.field ? c * STEER.FIELD_CELL_M : c) : Infinity;
      if (cm < m.progBest - 1) { m.progBest = cm; m.progT = now; }
      if (now - m.progT > 2 * SIM.STUCK_GIVE_UP_S) {
        m.mode = 'forage'; settle(a, m); m.thirstAt = now + SIM.RETRY_S;
      }
      return;
    }
    if (m.mode === 'drinking') {
      a.state = 'drink';
      const pl = pools[m.pool || 0];
      hold(a, m, dt, Math.atan2(pl.y - a.y, pl.x - a.x)); // stands facing the water
      if (now >= m.drinkUntil) {
        m.mode = 'forage'; settle(a, m);
        m.thirstAt = now + THIRSTY[a.speciesId] * (0.8 + 0.4 * rng());
      }
      return;
    }

    if (ARBOREAL && m.mode === 'forage' && m.mobUntil > now && m.mobAt) { mobStep(a, m, dt, vTravel); return; } // amazon: a mob closes to 2-3 m of the boa or resting ocelot and holds there (alarmclass.js)
    // Savanna rules (TRAITS): mobbing a found predator, and sentinel duty. Neither feeds, so hunger does not fall.
    if (m.mode === 'forage' && m.mobUntil > now && m.mobAt) {
      a.state = 'alert';
      const dM = Math.hypot(m.mobAt.x - a.x, m.mobAt.y - a.y), angM = Math.atan2(m.mobAt.y - a.y, m.mobAt.x - a.x);
      if (dM > TRAIT[a.speciesId].mobKeepM) steer(a, m, angM, arriveV(a, vTravel, dM), dt, false, 0.3, dM); else hold(a, m, dt, angM);
      return;
    }
    if (ecoOn && m.guardUntil > now && m.mode === 'forage') {
      if (f >= SIM.ALERT_F || m.hunger > 2 * TRAIT[a.speciesId].sentinel.maxHunger) m.guardUntil = 0; // stood down: alarmed, or hungry
      else { a.state = 'alert'; m.feeding = false; hold(a, m, dt); m.hunger = Math.min(1, m.hunger + dt / ECO.HUNGER_UP_S); return; }
    }

    // Bedding spreads through a herd: an animal with a resting neighbour beds down within REST_SYNC_S. Not one that has only just got up:
    // no bout starts sooner after the last than the species' shortest gap (REST.every[0]), or a herd with one animal always down keeps
    // putting the others straight back to bed.
    if (RS && m.mode === 'forage' && herdMembers.has(a.speciesId) && m.restAt > now + REST_SYNC_S && now - m.roseAt >= RS.every[0]) {
      const nb = nbr.get(a.id);
      if (nb && nb.rest > 0 && f < RS.wakeF) m.restAt = now + rng() * REST_SYNC_S;
    }
    if (RS && ARBOREAL && m.mode === 'forage' && middayNow(a)) { // midday rest: the next bout comes sooner while the clock is in the window (tables.js MIDDAY)
      const MD = AMZ.MIDDAY[a.speciesId];
      if (m.restAt > now + MD.every[1]) m.restAt = now + lerpRange(MD.every, rng());
    }
    // Rest: a calm animal beds down, curls up, sunbathes or loafs for a bout, now and then (behave.js REST)
    if (RS && m.mode === 'forage' && f < RS.wakeF && (UNDERWATER || ARBOREAL || RIVERINE || (TIDAL && mg.mayRest(a)) || !a.alt) && now >= m.restAt && !nearPool(a.x, a.y, SIM.REST_POOL_CLEAR_M)) { // below wakeF, or it would get straight up again
      if (m.thirstAt - now > REST_MIN_THIRST_S) {
        m.mode = 'rest';
        m.restUntil = now + lerpRange(middayNow(a) ? AMZ.MIDDAY[a.speciesId].dur : RS.dur, rng());
        a.state = 'rest';
        hold(a, m, dt);
        return;
      }
    }

    // Forage: slow tethered wander (Suraci 2016 anchor, RESEARCH §3; illustrative elsewhere), slowed by fear. Grazers step and feed in bouts,
    // herd and flock species drift together (loose following, not clumping).
    a.state = f > SIM.ALERT_F ? 'alert' : 'forage';
    if (sp.refuge === 'flight' && sp.stratum === Stratum.GRASS && a.alt !== undefined) {
      if (canLand(a)) setAlt(a, 0, dt, 4);
      else { a.state = 'alert'; steer(a, m, Math.atan2(m.home.y - a.y, m.home.x - a.x), vTravel, dt, true, 0.5); return; } // drifted over water while coming down: back to where it meant to land
    }
    if (m.cruiseAlt !== undefined && a.alt !== m.cruiseAlt) setAlt(a, m.cruiseAlt, dt, UNDERWATER ? 1 : 6); // illustrative climb after a stoop (reef: 1 m/s back to swimming height)
    // Fear slows foraging (Suraci anchor); hunger blunts that; group size frees time from scanning (RESEARCH §11).
    const blind = blindGrazers && dynOn && grazerSet.has(a.speciesId);
    let fearCut = blind ? 0 : 1 - fear.forageRate(a.id);
    let vig = 1;
    if (ecoOn) {
      if (hungry) fearCut *= 1 - ECO.HUNGER_BOLD * m.hunger;
      vig = vigilanceRate(groups.get(a.id) || 1);
      if (guarded.has(a.id)) vig = Math.max(vig, TRAIT[a.speciesId].sentinel.vigil); // a sentinel is watching: the foragers barely scan
    }
    const rate = (1 - fearCut) * vig;
    let lush = 1;
    if (dynOn && grazerSet.has(a.speciesId) && (UNDERWATER || TIDAL || !a.alt)) { // dynamics: a grazer eats down the cell it stands on; hunger falls faster on lush ground
      const k = vegIdx(a.x, a.y);
      if (m.feeding) {
        veg.visit[k] = 1;
        const eat = Math.min(intakeKg(massOf(a.speciesId), rate * (blind ? 1 : Math.max(0, 1 - DYN.PATCH_FEAR_K * veg.fear[k])), dt), veg.data[k] * DYN.CELL_CAP_KG);
        veg.data[k] = depleteCell(veg.data[k], eat);
      }
      lush = lushFactor(veg.data[k]);
    }
    const foodW = food ? AMZ.FOOD_EATERS[a.speciesId] : undefined;
    if (foodW) { // Amazon food layer: a feeding insect-eater takes down the patch it stands on; hunger falls faster on a rich patch (dynamics.js ARTH)
      lush = arthLush(m.feeding || !BOUT[a.speciesId] ? food.eat(a.x, a.y, foodW * rate, dt, now) : food.get(a.x, a.y, now));
    }
    if (hungry) m.hunger = Math.max(0, m.hunger - (dt / ECO.HUNGER_DOWN_S) * rate * lush);
    // Step-and-feed bouts (an alert animal stops feeding to look up)
    const B = BOUT[a.speciesId];
    let boost = 1;
    if (B) {
      if (f > SIM.ALERT_F && !blind) m.feeding = false;
      else if (now >= m.boutAt) { m.feeding = !m.feeding; m.boutAt = now + lerpRange(B[m.feeding ? 1 : 0], rng()); }
      boost = (B[0][0] + B[0][1] + B[1][0] + B[1][1]) / (B[0][0] + B[0][1]); // the same ground covered in the stepping share of the time
    }
    const SAL = ARBOREAL ? AMZ.SALLY[a.speciesId] : undefined; // a perch-and-sally bird (tables.js SALLY): the wait shows as 'perch', the dash as 'forage'
    let sallyAng = null;
    if (SAL && B && a.state === 'forage') {
      if (m.feeding) { a.state = 'perch'; m.sally = null; }
      else {
        if (!m.sally || m.sally.key !== m.boutAt) { // a new dash: out along a heading (toward home when it has drifted), then back to the perch
          const hd0 = Math.atan2(m.home.y - a.y, m.home.x - a.x), far = Math.hypot(m.home.x - a.x, m.home.y - a.y) > m.homeR * 0.8;
          m.sally = { key: m.boutAt, t0: now, dur: Math.max(0.5, m.boutAt - now), px: a.x, py: a.y, ang: far ? hd0 + (rng() - 0.5) * 1.2 : rng() * 2 * Math.PI, stay: rng() < SAL.relocateP };
        }
        const S = m.sally, out = S.stay || now - S.t0 < S.dur * SAL.outFrac;
        sallyAng = out ? S.ang : Math.atan2(S.py - a.y, S.px - a.x);
        if (!out && Math.hypot(S.px - a.x, S.py - a.y) < 0.6) sallyAng = NaN; // back on the perch: sit
      }
    }
    const H = HERD[a.speciesId];
    const nb = H ? nbr.get(a.id) : null;
    const fv = H ? flockVector(H, nb, a.x, a.y) : null;
    const v = SAL && B && sallyAng !== null ? (Number.isNaN(sallyAng) ? 0 : SAL.speedMs * rate) : vForage * rate * (m.feeding && B ? 0 : boost * (fv ? 1 + H.catchUp * fv.lag : 1));
    if (sallyAng !== null) { // the dash is steered straight out and back, not wandered
      if (Number.isNaN(sallyAng)) hold(a, m, dt); else steer(a, m, sallyAng, v, dt, false, 0);
      return;
    }
    if (vForage > 0) {
      m.heading += (rng() - 0.5) * 2 * SIM.TETHER_TURN * Math.sqrt(dt);
      m.heading = m.hd + clamp(wrapPi(m.heading - m.hd), -0.6, 0.6); // the wander never runs far ahead of where the animal is pointing
      let vx = Math.cos(m.heading), vy = Math.sin(m.heading);
      const hx = m.home.x - a.x, hy = m.home.y - a.y;
      const hd = Math.hypot(hx, hy);
      if (hd > m.homeR) { const w = Math.min(1, (hd - m.homeR) / m.homeR + 0.3); vx += (hx / hd) * w * 1.5; vy += (hy / hd) * w * 1.5; }
      if (fv) { vx += fv.x; vy += fv.y; }
      if (dynOn && grazerSet.has(a.speciesId) && (UNDERWATER || TIDAL || !a.alt)) { // dynamics: lean toward lush, low-fear ground (landscape of fear)
        const sc = [];
        for (let q = 0; q < DYN.SEEK_HEADINGS; q++) {
          const ang = (q / DYN.SEEK_HEADINGS) * 2 * Math.PI;
          const k = vegIdx(clamp(a.x + Math.cos(ang) * DYN.SEEK_DIST_M, lo, hi), clamp(a.y + Math.sin(ang) * DYN.SEEK_DIST_M, lo, hi));
          sc.push(veg.data[k] - (blind ? 0 : DYN.SEEK_FEAR_K * veg.fear[k]));
        }
        const sv = seekVector(sc);
        vx += sv.x * DYN.SEEK_WEIGHT; vy += sv.y * DYN.SEEK_WEIGHT;
      }
      if (foodW) { // Amazon: lean toward richer patches ahead, away from used-up ones (the arboreal counterpart of the grazers' seek)
        const sc = [];
        for (let q = 0; q < ARTH.SEEK_HEADINGS; q++) {
          const ang = (q / ARTH.SEEK_HEADINGS) * 2 * Math.PI;
          sc.push(food.get(clamp(a.x + Math.cos(ang) * ARTH.SEEK_DIST_M, lo, hi), clamp(a.y + Math.sin(ang) * ARTH.SEEK_DIST_M, lo, hi), now));
        }
        const sv = seekVector(sc);
        vx += sv.x * ARTH.SEEK_WEIGHT; vy += sv.y * ARTH.SEEK_WEIGHT;
      }
      const moved = steer(a, m, Math.atan2(vy, vx), v, dt, false, 0);
      if (!moved && v > 0 && m.v < 0.05) m.heading = m.hd + Math.PI * (0.5 + rng() * 0.5);
    } else hold(a, m, dt);
  }

  /** Amazon: a mobber closes to its mob distance (2-3 m, Dolotovskaya 2019) of the threat, at the threat's height, and holds facing it. */
  function mobStep(a, m, dt, vTravel) {
    a.state = 'alert';
    const dM = Math.hypot(m.mobAt.x - a.x, m.mobAt.y - a.y), angM = Math.atan2(m.mobAt.y - a.y, m.mobAt.x - a.x), keep = m.mobDist || 2.5;
    if (m.baseAlt > 0) setAlt(a, Math.max(0.5, m.mobAt.alt + 0.5), dt, 4); // a climber comes to the snake's branch; ground animals stay on the floor
    if (dM > keep) steer(a, m, angM, arriveV(a, vTravel, dM - keep), dt, false, 0.3, dM - keep); else hold(a, m, dt, angM);
  }
  /** Amazon: the tree boa waits at its site (never wanders) and starts an ambush hunt when prey is in reach (depth.js inReach). True while it just sits. */
  function boaIdle(a, m, dt, now, f) {
    a.state = 'perch';
    if (!m.site) m.site = { x: a.x, y: a.y };
    const d = Math.hypot(m.site.x - a.x, m.site.y - a.y);
    if (d > 0.15) steer(a, m, Math.atan2(m.site.y - a.y, m.site.x - a.x), 0.5, dt, false, 0, d); else hold(a, m, dt);
    return !(ecoOn && f < ECO.HUNT_MAX_F && now >= m.nextHuntAt && startHunt(a, m, now, 'ambush')); // boa: amazon only, not gated by the plains clock
  }

  function fleeStep(a, m, sp, vFlee, dt, now) {
    const refuge = sp.refuge;
    if (refuge === 'burrow' || refuge === 'tree' || refuge === 'shrub') {
      if (!m.target || m.target.group !== refuge) {
        const wet = RIVERINE && RIV_MEDIUM[a.speciesId] === RMedium.WATER;
        const ok = wet ? river.shelterFilter(a, now) : null; // river: after a cue in moving water, shelter downstream of its source (Wisenden 2010)
        let f = (wet ? nearestRefugeWet : nearestRefuge)(refuge, a.x, a.y);
        const fd = ok && f ? nearestRefugeWet(refuge, a.x, a.y, ok) : null;
        if (fd && Math.hypot(fd.x - a.x, fd.y - a.y) <= Math.hypot(f.x - a.x, f.y - a.y) + RIV_HOOK.SHELTER_EXTRA_M) f = fd;
        m.target = f ? { x: f.x, y: f.y, group: refuge } : null;
      }
      if (!m.target) { awayFromThreat(a, m, vFlee, dt); return; }
      const d = Math.hypot(m.target.x - a.x, m.target.y - a.y);
      if (d <= SIM.REFUGE_REACH_M) {
        const TR = TRAIT[a.speciesId] && TRAIT[a.speciesId].referential;
        const t = TR ? nearestThreat(a) : null;
        if (t && !airborne(t) && Math.hypot(t.x - a.x, t.y - a.y) > TR.urgentM) { // a ground predator still far off: stand at the burrow mouth and watch it
          a.state = 'alert'; hold(a, m, dt, Math.atan2(t.y - a.y, t.x - a.x)); return;
        }
        m.mode = 'hidden'; a.state = 'hidden'; m.target = null; m.v = 0; return;
      }
      let ang = Math.atan2(m.target.y - a.y, m.target.x - a.x);
      if (JINKS.includes(a.speciesId) && d > FLIGHT.JINK_END_M) { // small prey zig-zag on the way to cover
        if (now >= m.jinkUntil) { m.jinkSign = -m.jinkSign; m.jinkUntil = now + lerpRange(FLIGHT.JINK_EVERY_S, rng()); m.jinkOff = lerpRange(FLIGHT.JINK_OFF_RAD, rng()); }
        ang += m.jinkSign * m.jinkOff * Math.min(1, (d - FLIGHT.JINK_END_M) / 8); // illustrative: full zig-zag beyond 13 m, straight in the last 5 m
      }
      steer(a, m, ang, vFlee, dt, false, 1, d);
    } else if (refuge === 'herd') {
      // Bison run away from the threat as a bunched herd: heading blends away-from-threat with cohesion, alignment and separation.
      const t = nearestThreat(a);
      const H = HERD[a.speciesId];
      const fv = H ? flockVector(H, nbr.get(a.id), a.x, a.y) : { x: 0, y: 0, lag: 0 };
      let vx = fv.x, vy = fv.y;
      if (t) { const b = slideAlongEdge(fleeBearing(a, m, dt), a.x, a.y, lo, hi, m.side); vx += Math.cos(b); vy += Math.sin(b); }
      else { const c = herdCentroid(a); if (c) { const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy) || 1; if (d > 8) { vx += dx / d; vy += dy / d; } } } // illustrative: 8 m = "in the herd"
      if (Math.hypot(vx, vy) < 1e-6) { a.state = 'alert'; hold(a, m, dt); return; }
      steer(a, m, Math.atan2(vy, vx), vFlee * (1 + (H ? H.catchUp * fv.lag * 0.5 : 0)), dt, false, 1);
    } else if (refuge === 'flight') {
      awayFromThreat(a, m, vFlee, dt);
      if (sp.stratum === Stratum.GRASS) setAlt(a, 6, dt, 4); // illustrative: fly up to 6 m
    } else hold(a, m, dt);
    // refuge null: stay
  }

  /** Threats to `a` within 400 m (illustrative range), weighted by how dangerous each is to it. Horizontal positions only. */
  function threatsNear(a) {
    const out = [];
    for (const b of threatsTo.get(a.speciesId) || []) {
      if (b === a || b.taken) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      if (dx * dx + dy * dy < 400 * 400) out.push({ x: b.x, y: b.y, w: D[b.speciesId][a.speciesId] });
    }
    return out;
  }
  /**
   * Committed flight bearing: away from the weighted sum of nearby threats (behave.js fleeVector), re-aimed at most REAIM_RATE rad/s so
   * the line does not flip when two threats trade places as nearest, and held while a threat is right on top of the animal (a stooping
   * raptor passes overhead; the away direction would swing through a full turn).
   */
  function fleeBearing(a, m, dt) {
    const fv = fleeVector(a.x, a.y, threatsNear(a));
    if (m.fleeAng === null || m.fleeAng === undefined) m.fleeAng = Math.hypot(fv.x, fv.y) > 1e-9 ? Math.atan2(fv.y, fv.x) : m.hd;
    else if (fv.near > FLIGHT.HOLD_M && Math.hypot(fv.x, fv.y) > 1e-9) m.fleeAng = turnToward(m.fleeAng, Math.atan2(fv.y, fv.x), FLIGHT.REAIM_RATE * dt);
    return m.fleeAng;
  }
  /** Run away from the threats; fast ground runners (pronghorn, coyote) bend the line into a long arc, and everyone slides along the frame edge. */
  function awayFromThreat(a, m, v, dt) {
    let ang = fleeBearing(a, m, dt);
    const cls = classOf(a.speciesId);
    const SC = TRAIT[a.speciesId] && TRAIT[a.speciesId].scatter;
    if (SC) { // impala: sharp zig-zag leaps, each animal on its own beat, instead of the long arc
      const now = fear.time();
      if (now >= m.jinkUntil) { m.jinkSign = -m.jinkSign; m.jinkUntil = now + lerpRange(SC.every, rng()); m.jinkOff = lerpRange(SC.off, rng()); }
      // near the frame edge the zig-zag fades out: flipping either side of a line square to the edge would flip the way it runs along it, and it would pace on the spot
      ang += m.jinkSign * m.jinkOff * clamp(Math.min(a.x - lo, hi - a.x, a.y - lo, hi - a.y) / FLIGHT.EDGE_SLIDE_M - 0.5, 0, 1);
    } else if (cls === 'ungulate' || cls === 'canid') {
      m.curve = Math.min(FLIGHT.CURVE_MAX, m.curve + FLIGHT.CURVE_RATE * dt);
      ang += m.curveDir * m.curve;
    }
    let slid = slideAlongEdge(ang, a.x, a.y, lo, hi, m.curveDir);
    if (slid !== ang) m.fleeAng = turnToward(m.fleeAng, slid, FLIGHT.REAIM_RATE * dt); // the committed line follows the edge too, so it does not turn back into it
    if (!airborneNow(a)) { // water across the line (a drinker startled at the bank): pick a side and run the bank, keeping to that side
      const L = clamp(Math.max(m.v, v * 0.6) * STEER.LOOK_S, STEER.LOOK_MIN_M, STEER.LOOK_MAX_M);
      const softA = RIVERINE ? river.softTest(a, edgeBlocked) : TIDAL ? mg.softTest(a, edgeBlocked) : PYRIC ? teSoft : softBlocked;
      if (aheadBlocked(a.x, a.y, slid, L, softA)) {
        let same = null, other = null;
        for (let k = 1; k <= 11 && (same === null || other === null); k++) { // illustrative: 0.26 rad steps out to about 165 degrees
          if (same === null && !aheadBlocked(a.x, a.y, slid + k * 0.26 * m.side, L, softA)) same = k;
          if (other === null && !aheadBlocked(a.x, a.y, slid - k * 0.26 * m.side, L, softA)) other = k;
        }
        if (same !== null || other !== null) {
          if (same === null || (other !== null && other < same - 3)) { m.side = -m.side; same = other; } // illustrative: switch sides only for a clearly shorter way round
          slid += same * 0.26 * m.side;
          m.fleeAng = turnToward(m.fleeAng, slid, 2 * FLIGHT.REAIM_RATE * dt);
        }
      }
    }
    steer(a, m, slid, v, dt, false, 1);
  }

  // ----- ecology: hunting (ecology.js, RESEARCH §11) -----
  const dOf = (t, l) => (D[t] && D[t][l]) || 0;
  const airborne = (a) => RIVERINE ? river.airborne(a) : TIDAL ? mg.airborne(a) : !UNDERWATER && !(ARBOREAL && !freeRaptor(a)) && a.alt !== undefined && a.alt > 3; // underwater every fish is within a hunter's reach; in the forest every perched animal is
  /** How a predator hunts: from a perch, from the air, by ambush (the snakes of either biome) or by stalking on the ground. */
  function huntKind(a) {
    const cl = classOf(a.speciesId);
    if (ARBOREAL && dep.huntKind(a.speciesId)) return dep.huntKind(a.speciesId); // amazon: the boa ambushes, the ocelot stalks on the ground
    if (cl === 'snake' || (UNDERWATER && (cl === 'eel' || a.speciesId === 'graysby'))) return 'ambush'; // reef: the moray and graysby lie in wait
    return speciesMap[a.speciesId]?.stratum === Stratum.AIR ? 'air' : 'ground';
  }
  // Black-footed ferrets (and the striped polecat standing in for them) are nocturnal and fossorial: they take prairie dogs in their
  // burrows, not on the surface by day (Eads et al. 2010; Tretten 2018; RESEARCH §11). They hunt hidden prey only.
  const BURROW_ONLY = new Set(['black-footed-ferret', 'striped-polecat']);
  const RANGE_KIND = (kind) => (kind === 'ambush' ? 4 : ECO.SEARCH_R_M[kind]); // illustrative: a rattlesnake strikes within 4 m
  const ATTACK_KIND = (kind) => (kind === 'ambush' ? 4 : ECO.ATTACK_R_M[kind]);

  function refreshGroups(now) {
    if (now - groupsAt < ECO.GROUP_REFRESH_S) return;
    groupsAt = now;
    groups = groupSizes(animals, ECO.GROUP_R_M, (a) => a.taken || airborne(a));
    if (traitLists.size) refreshGuards(now);
  }

  /** The nearest living animal of a's own species within the pair-hunt radius, or null. */
  function pairMate(a, PH) {
    let best = null, bd = PH.rM;
    for (const b of animals) {
      if (b === a || b.taken || b.speciesId !== a.speciesId) continue;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d <= bd) { bd = d; best = b; }
    }
    return best;
  }

  /** Weighted random prey choice: D / group size / distance discount (dilution). Deterministic via the sim rng. */
  function pickTarget(a, kind) {
    const g = GUILD[a.speciesId];
    const digs = canDigPrey(g); // DIG-1: the burrow refuge protects prey from this guild at most half the time (ecology.js DIG); was a name list (digger, burrower, eel, colubrid)
    const stalks = !UNDERWATER && !RIVERINE && !TIDAL && kind !== 'air' && kind !== 'perch'; // land biomes' ground hunts: the way huntStep checks (no path to prey); the water biomes keep the medium rules (blocked() is each animal's own medium there)
    const electro = UNDERWATER ? REEF.ELECTRO[g] : null;
    const sucker = UNDERWATER && g === 'nurse'; // a nurse shark sucks resting prey from crevices and takes slow crawlers; it does not chase (illustrative rule)
    const R = RANGE_KIND(kind);
    // RIV-1: a stalking ground hunter does not pick prey it cannot close on within its search window (stalk speed x SEARCH_MAX_S + attack radius), like the gar rule (river/hooks.js)
    const reachM = kind === 'ground' ? spd(a.speciesId)[1] * SIM.STALK_FRAC * ECO.SEARCH_MAX_S + ATTACK_KIND(kind) : Infinity;
    const cand = [];
    let total = 0;
    const PH = TRAIT[a.speciesId] && TRAIT[a.speciesId].pairHunt;
    const mate = PH ? pairMate(a, PH) : null; // savanna: a jackal with its mate close by goes for larger prey (TRAITS.pairHunt)
    if (mate) { // and joins the hunt its mate has already started
      const mh = meta.get(mate.id).hunt, mt = mh && byId.get(mh.targetId);
      if (mt && !mt.taken && PH.prey.includes(mt.speciesId)) return mt;
    }
    for (const b of animals) {
      if (b === a || b.taken) continue;
      const d = dOf(a.speciesId, b.speciesId);
      if (!(d > 0)) continue;
      const mb = meta.get(b.id);
      if (!mb || mb.script) continue;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const resting = mb.mode === 'hidden' || mb.mode === 'sleep' || mb.mode === 'rest';
      if (NIVAL && (b.sub || b.away || ARC.NO_CAPTURE[a.speciesId]?.includes(b.speciesId))) continue; // arctic: prey under the snow are reached only by the snow hunts (hooks.js); a fox does not take adult geese
      if (TIDAL && !mg.canReach(a, b)) continue; // mangrove: birds take prey on exposed ground or in the shallows, fish and the mud crab only in water
      if (RIVERINE && !river.canReach(a, b)) continue; // river: a bird takes only fish near the surface (or in the shallows)
      if (ARBOREAL && AMZ.NO_CAPTURE[a.speciesId]?.includes(b.speciesId)) continue; // amazon: the bicolored hawk is perceived danger to tamarins, not a hunter of them (RESEARCH §16.3)
      if (BURROW_ONLY.has(a.speciesId) && mb.mode !== 'hidden') continue; // a ferret or polecat takes prey underground, at night; not on the surface (1.9.0)
      if (sucker && !resting && classOf(b.speciesId) !== 'crawler') continue;
      if ((mb.mode === 'hidden' || mb.mode === 'sleep') && !digs && !(electro && dist <= (sucker ? Infinity : REEF.PROBE_R_M))) continue; // birds and coyotes do not dig prey out; a shark or ray probes nearby crevices and sand
      if (airborne(b) && kind !== 'air' && kind !== 'perch') continue;
      if (dist > R) continue;
      if (dist > reachM) continue;
      if (ARBOREAL && !dep.inReach(a, kind, b, dist)) continue; // amazon: a floor hunter cannot reach the canopy, the boa strikes only what is within a body length
      let w = targetWeight(d, groups.get(b.id) || 1, dist);
      if (w > 0) w *= heavyPreyWeight(a.speciesId, g, speciesMap[a.speciesId].massKg, massOfAnimal(b)); // CAN-1: a non-pack stalker does not pick prey it cannot catch (a jackal pair too: TRAITS.pairHunt's impala is then never picked)
      if (w > 0 && stalks && lineBlocked(a, b.x, b.y)) continue; // CAN-1: no path (water between), do not pick
      if (mate && PH.prey.includes(b.speciesId)) w *= PH.preferX;
      if (dynOn && w > 0) { // dynamics: hunters favour prey that are calm, in small groups and away from recent alarms (shell game; dynamics.js)
        w *= huntMultiplier({ fear: fear.fear(b.id), eyes: manyEyes(groups.get(b.id) || 1), mem: meta.get(a.id).alarmMem, x: b.x, y: b.y, now: fear.time() });
      }
      if (w > 0) { cand.push([b, w]); total += w; }
    }
    if (!cand.length) return null;
    let u = rng() * total;
    for (const [b, w] of cand) { u -= w; if (u <= 0) return b; }
    return cand[cand.length - 1][0];
  }

  function logEco(ev) {
    if (memOn && (ev.kind === 'kill' || ev.kind === 'escape')) { // MEM-3: a real attack sensitises the listeners near it (src/memory.js)
      const at = byId.get(ev.preyId) || byId.get(ev.predatorId);
      if (at) fear.noteAttack(at.x, at.y, ev.predator);
    }
    ecoLog.push(ev);
    if (ecoLog.length > SIM.MAX_LOG) ecoLog.splice(0, ecoLog.length - SIM.MAX_LOG);
  }

  function startHunt(a, m, now, kind) {
    const t = pickTarget(a, kind);
    if (!t) { m.nextHuntAt = now + (kind === 'ambush' ? SIM.AMBUSH_RECHECK_S : 20); return false; } // illustrative: look again in 20 s (an ambusher keeps watching: prey walks past in less)
    if (kind === 'perch' && !m.perchHome) m.perchHome = { x: a.x, y: a.y, alt: a.alt };
    m.hunt = { targetId: t.id, kind, start: now, chaseStart: kind === 'perch' ? now : null, partnerId: null };
    m.mode = kind === 'perch' ? 'chase' : 'hunt';
    return true;
  }

  function endHunt(a, m, now, why) {
    if (m.hunt && why) {
      const t = byId.get(m.hunt.targetId);
      logEco({ t: now, kind: 'end', why, predator: a.speciesId, prey: t ? t.speciesId : null, predatorId: a.id, preyId: t ? t.id : null });
    }
    if (m.hunt && m.hunt.partnerId) {
      const pm = meta.get(m.hunt.partnerId);
      if (pm && pm.hunt && pm.hunt.partnerId === a.id) pm.hunt.partnerId = null;
    }
    if (m.mode === 'feed') dropKill(m);
    m.hunt = null;
    m.target = null;
    m.strikeEnd = 0; delete a.strike;
    m.nextHuntAt = now + ECO.HUNT_GAP_S[0] + rng() * (ECO.HUNT_GAP_S[1] - ECO.HUNT_GAP_S[0]);
    if (m.mode === 'hunt' || m.mode === 'chase' || m.mode === 'scavenge' || m.mode === 'feed') {
      m.mode = m.perchHome ? 'return' : 'forage';
      settle(a, m);
    }
  }

  /** Badger-coyote association (Minta et al. 1992): a hunting coyote near a hunting badger joins it and takes its target. */
  function tryAssociate(a, m, now) {
    if (a.speciesId !== ROLES.follower || m.hunt.partnerId) return;
    for (const b of animals) {
      if (b.speciesId !== ROLES.digger || b.taken) continue;
      const mb = meta.get(b.id);
      if (!mb.hunt || mb.hunt.partnerId) continue;
      if (Math.hypot(b.x - a.x, b.y - a.y) > ECO.ASSOC_JOIN_R_M) continue;
      m.hunt.partnerId = b.id; mb.hunt.partnerId = a.id;
      if (dOf(a.speciesId, (byId.get(mb.hunt.targetId) || {}).speciesId) > 0) m.hunt.targetId = mb.hunt.targetId; // takes the partner's quarry only if it eats it
      logEco({ t: now, kind: 'assoc', predator: a.speciesId, prey: b.speciesId, predatorId: a.id, preyId: b.id });
      return;
    }
  }

  function huntStep(a, m, dt, now, vTravel, vFlee) {
    const h = m.hunt;
    const t = h && byId.get(h.targetId);
    if (!t || t.taken) { endHunt(a, m, now, t ? 'prey already taken' : null); return; }
    if (ARBOREAL && h.kind === 'ground' && !dep.inReach(a, h.kind, t, 0)) { endHunt(a, m, now, 'prey climbed out of reach'); return; } // amazon: the ocelot's reach holds through the chase, not only at the pick
    if (m.mode === 'hunt') tryAssociate(a, m, now);
    const partner = h.partnerId ? byId.get(h.partnerId) : null;
    const d = Math.hypot(t.x - a.x, t.y - a.y);
    const flying = h.kind === 'air' || h.kind === 'perch';
    if (m.mode === 'hunt') {
      a.state = 'hunt';
      if (now - h.start > ECO.SEARCH_MAX_S) { endHunt(a, m, now, 'no chance to attack'); return; }
      const wade = RIVERINE && classOf(a.speciesId) === 'wader'; // river: a heron creeps to within its strike reach and stabs; it does not run fish down (stand-and-wait and walk-slowly foraging, RESEARCH §18.4)
      if (d <= (wade ? Math.max(ECO.CAPTURE_R_M, SIM.STRIKE_R_M.wader || 1.5) : ATTACK_KIND(h.kind))) { m.mode = 'chase'; h.chaseStart = now; return; }
      if (youngOn && h.kind === 'ground' && d <= YG.YOUNG.CHASE_SWITCH_R_M && youngAges.has(t.id) && meta.get(t.id).mode === 'flee') { m.mode = 'chase'; h.chaseStart = now; return; } // FAWN-2: a ground stalker (the canids; kind 'ground') on a young animal runs it down when it bolts, instead of losing it at the stalk pace
      if (d > RANGE_KIND(h.kind) * 1.5) { endHunt(a, m, now, 'lost the prey'); return; }
      if (h.kind === 'ambush') { hold(a, m, dt); return; } // waits
      // An associated coyote shadows its badger; everyone else stalks the prey.
      let gx = t.x, gy = t.y;
      if (wade) { const st = river.standSpot(a, t); if (st) { gx = st.x; gy = st.y; } } // river: a heron walks to where it can stand within reach of the fish
      if (partner && a.speciesId === ROLES.follower) {
        const pd = Math.hypot(partner.x - a.x, partner.y - a.y);
        if (pd > ECO.ASSOC_KEEP_R_M) { gx = partner.x; gy = partner.y; }
      }
      const dg = Math.hypot(gx - a.x, gy - a.y);
      if (!flying && !wade) { // a ground hunter whose straight way to the prey is cut by water could circle on the spot at the shore until the search
        // ran out (1.15.17): it gives up when it has stayed within HUNT_STUCK_M of one spot for HUNT_STUCK_S and the line to the prey crosses water.
        // A hunter that paces along the shore or closes in is left alone (it may yet get round, or the prey may come across).
        if (h.stuckX === undefined || Math.hypot(a.x - h.stuckX, a.y - h.stuckY) > SIM.HUNT_STUCK_M) { h.stuckX = a.x; h.stuckY = a.y; h.stuckT = now; }
        else if (now - h.stuckT > SIM.HUNT_STUCK_S && lineBlocked(a, t.x, t.y)) { endHunt(a, m, now, 'no path to prey'); return; }
      }
      const vS = flying ? vTravel : vTravel * SIM.STALK_FRAC; // a ground hunter creeps; a hawk keeps its speed
      steer(a, m, Math.atan2(gy - a.y, gx - a.x), arriveV(a, vS, dg), dt, flying && airborne(a), 0.2, dg);
      return;
    }
    // chase
    a.state = 'chase';
    if (now - h.chaseStart > ECO.CHASE_MAX_S) { logEco({ t: now, kind: 'escape', predator: a.speciesId, prey: t.speciesId, predatorId: a.id, preyId: t.id, p: 0 }); endHunt(a, m, now, null); return; }
    if (flying) setAlt(a, (t.alt || 0) + (UNDERWATER || ARBOREAL ? 0 : 0.5), dt, UNDERWATER ? REEF.ECO.STOOP_MS : ARBOREAL ? AMZ.ECO.STOOP_MS : 20); // illustrative stoop rate 20 m/s (reef: a mid-water hunter dives at STOOP_MS)
    const v = Math.max(vFlee, vTravel);
    const strikeR = Math.max(ECO.CAPTURE_R_M, SIM.STRIKE_R_M[classOf(a.speciesId)] || 1.5);
    if (m.strikeEnd > 0) {
      // Pounce or strike: a short lunge straight at the prey, then the capture roll (a.strike is read by the 3-D view)
      m.hd = Math.atan2(t.y - a.y, t.x - a.x);
      m.v = v * SIM.LUNGE_X;
      const step = Math.min(d, m.v * dt);
      // The lunge obeys the same ground rule as steer(): a wader does not lunge into water deeper than it wades (buildout item 14: river
      // herons ended 9 of 460 lunges on such cells). It stops at the edge; the roll below then needs the prey within reach of the bank.
      const nx = clamp(a.x + Math.cos(m.hd) * step, lo, hi), ny = clamp(a.y + Math.sin(m.hd) * step, lo, hi);
      if (airborneNow(a) || !blocked(a, nx, ny)) { a.x = nx; a.y = ny; } else m.v = 0;
      if (now >= m.strikeEnd) {
        m.strikeEnd = 0; delete a.strike;
        if (d <= strikeR * 1.8) attemptCapture(a, m, t, partner, now); // otherwise the prey got away from the lunge: the chase goes on
      }
      return;
    }
    if (d <= strikeR) { m.strikeEnd = now + SIM.STRIKE_S; a.strike = 1; return; }
    steer(a, m, Math.atan2(t.y - a.y, t.x - a.x), v, dt, flying && airborne(a), 1, d);
  }

  /** One capture roll: D x (1 - refuge safety against the hunting party) x association bonus. */
  const confusion = UNDERWATER ? createConfusionGate({ seed, enabled: false }) : null; // reef hypothesis toggle (v1.18 A03), default off
  function attemptCapture(a, m, t, partner, now) {
    if (confusion && confusion.abstains(GUILD[a.speciesId], groups.get(t.id) || 1)) { // school size from the sim's own groups map (25 m, same species)
      logEco({ t: now, kind: 'confused', predator: a.speciesId, prey: t.speciesId, predatorId: a.id, preyId: t.id, n: groups.get(t.id) || 1 });
      endHunt(a, m, now, null); return;
    }
    const mt = meta.get(t.id);
    const tsp = speciesMap[t.speciesId];
    let refuge = null;
    if (mt.mode === 'hidden' || mt.mode === 'sleep') refuge = tsp.refuge;
    else if (airborne(t)) refuge = 'flight';
    else if (UNDERWATER && mt.mode === 'flee' && tsp.refuge === 'flight') refuge = 'flight'; // reef: a dash through open water
    else if (tsp.refuge === 'herd' && (groups.get(t.id) || 1) >= 3) refuge = 'herd';
    const partnerNear = partner && Math.hypot(partner.x - a.x, partner.y - a.y) < 40; // illustrative
    const guilds = [GUILD[a.speciesId]];
    if (partnerNear) guilds.push(GUILD[partner.speciesId]);
    const safety = refuge ? partySafety(refuge, guilds) : 0;
    const PH = TRAIT[a.speciesId] && TRAIT[a.speciesId].pairHunt;
    const pair = !!PH && PH.prey.includes(t.speciesId) && !!pairMate(a, PH);
    let p = captureProbability(dOf(a.speciesId, t.speciesId), safety, (partnerNear ? ECO.ASSOC_BONUS : 1) * (pair ? PH.bonus : 1), GUILD[a.speciesId], a.speciesId);
    if (youngOn && youngAges.has(t.id)) p = YG.youngCaptureP(p, youngAges.get(t.id)); // FAWN-2: age term for young prey (illustrative)
    if (PYRIC) p = te.captureP(a, t, p, now); // top end: hawking flushed prey; hunters in the open as the cover goes
    if (ARID) p *= desert.captureMult(a); // desert: an owl hunts better in moonlight (clock.js predatorEfficiency; 1 for everyone else)
    if (UNDERWATER && animals.some((q) => q !== a && q !== partner && !q.taken && GUILD[q.speciesId] && q.speciesId !== t.speciesId && Math.hypot(q.x - t.x, q.y - t.y) <= REEF.SECOND_PREDATOR_R_M)) {
      p = Math.max(0, 1 - Math.min(1, (1 - p) * REEF.SECOND_PREDATOR_ESCAPE_X)); // a second predator at the kill: escape chance x1.375 (RESEARCH §14)
    }
    if (rng() < p) {
      if (te) te.onAttempt(a, t, p, true, now);
      takePrey(a, m, t, mt, now, p, partnerNear ? partner : null, pair);
    } else {
      if (te) te.onAttempt(a, t, p, false, now);
      logEco({ t: now, kind: 'escape', predator: a.speciesId, prey: t.speciesId, predatorId: a.id, preyId: t.id, p, refuge });
      endHunt(a, m, now, null);
    }
  }

  function takePrey(a, m, t, mt, now, p, partner, pair = false) {
    t.taken = true;
    t.state = 'taken';
    mt.mode = 'taken'; mt.target = null; mt.respawnAt = now + ECO.RESPAWN_S;
    if (dynOn && aliveOf(t.speciesId) > DYN.MIN_ALIVE) { t.dead = true; mt.respawnAt = Infinity; } // dynamics: a caught animal is gone for good
    if (mt.hunt) endHunt(t, mt, now, null); // a mesopredator caught mid-hunt
    dropKill(mt); // or caught on its own kill
    mt.mode = 'taken';
    fearMap().set(t.id, 0);
    const k = { id: 'kill-' + (++killSeq), x: t.x, y: t.y, t: now, until: now + ECO.FEED_S, ownerId: a.id, prey: t.speciesId };
    kills.push(k);
    if (sav) sav.onKill({ predator: a.speciesId, preyId: t.id }, now);
    if (plume) plume.deposit(t.x, t.y, now, SMELL.KILL_Q, a.speciesId, 'alarm', t.speciesId, { killId: k.id });
    logEco({ t: now, kind: 'kill', predator: a.speciesId, prey: t.speciesId, predatorId: a.id, preyId: t.id, p, partner: partner ? partner.speciesId : null, pair });
    if (arc) arc.onKill(a, t, now); // arctic: a sated fox caches its kill; raptor surface kills are counted
    if (river) river.onKill(a, t, now); // river: the injured prey releases its alarm cue (CUE_RELEASE_CM2)
    if (desert) desert.onKill(a, t, now); // desert: a snake that eats is sated again
    if (mg) mg.onKill(a, t, now); // mangrove: capture class and tide phase; crabs that saw it are sensitized to the predator
    if (te) te.onKill(a, t, now, ecoLog[ecoLog.length - 1]); // top end: the kill is tagged burnt / unburnt and flushed
    const pm = partner && meta.get(partner.id);
    m.hunt = null;
    m.strikeEnd = 0; delete a.strike; m.v = 0;
    m.mode = 'feed'; m.feedUntil = k.until; m.killId = k.id;
    a.x = t.x; a.y = t.y;
    m.nextHuntAt = k.until + ECO.HUNT_GAP_S[0] + rng() * (ECO.HUNT_GAP_S[1] - ECO.HUNT_GAP_S[0]);
    if (pm && pm.hunt) endHunt(partner, pm, now, null); // the partner's hunt ends with the kill
    if (RIVERINE && river.carryOnKill(a, m, t, now)) dropKill(m); // river: an osprey flies its catch to a perch instead of eating on the water (piracy: wire.js)
    if (dynOn) fedPredator(a, m, t, now);
  }

  /** Arctic: a fox plunge or dig, or an ermine strike, that succeeded (src/arctic/adapter.js) goes through the same kill path as any hunt. */
  function arcTake(a, t, how) {
    const m = meta.get(a.id), mt = meta.get(t.id);
    if (!m || !mt || t.taken) return;
    takePrey(a, m, t, mt, fear.time(), null, null);
    const e = ecoLog[ecoLog.length - 1];
    if (e && e.preyId === t.id && how) e.how = how;
  }

  /** Arctic: a predator is noticed by a nest parent (or other prey): the same fear and alarm a hunting predator causes (detectHunters). */
  function arcDetect(b, p, now) {
    const d = dOf(p.speciesId, b.speciesId);
    if (!(d > 0) || b.taken) return;
    const F = fearMap();
    F.set(b.id, 1 - (1 - (F.get(b.id) || 0)) * (1 - clamp(d * SIM.SELF_DETECT, 0, 1)));
    if (alarmCall(b.speciesId) && now - (fear.state().lastAlarmT.get(b.id) ?? -Infinity) >= FEAR_DEFAULTS.refractoryS) emitAlarm(b.id, p.speciesId);
  }
  /** Arctic: raise an animal's fear to at least v (a gull's dive at a predator). */
  function arcRaiseFear(id, v) { const F = fearMap(); F.set(id, 1 - (1 - (F.get(id) || 0)) * (1 - clamp(v, 0, 1))); }

  function dropKill(m) {
    if (m.killId) kills = kills.filter((k) => k.id !== m.killId);
    m.killId = null;
  }

  /** A calm scavenger that would likely win a contest (DOM > 0.5) heads for a kill within KLEPTO_R_M. */
  function seekKill(a, m) {
    let best = null, bd = ECO.KLEPTO_R_M;
    for (const k of kills) {
      const owner = byId.get(k.ownerId);
      if (!owner || owner === a) continue;
      if (!((DOM[a.speciesId] && DOM[a.speciesId][owner.speciesId]) > 0.5)) continue;
      const d = Math.hypot(k.x - a.x, k.y - a.y);
      if (d < bd) { bd = d; best = k; }
      else if (!best && plume && REEF.SMELL_HUNTERS.includes(a.speciesId) && plume.concentration(a.x, a.y, fear.time(), false, (p) => (p.killId === k.id ? 1 : 0)) > SMELL.THRESH) best = k; // smelled downstream (RESEARCH §14)
    }
    if (!best) return false;
    m.mode = 'scavenge'; m.target = { x: best.x, y: best.y, killId: best.id };
    return true;
  }

  function scavengeStep(a, m, dt, now, vTravel) {
    a.state = 'scavenge';
    const k = m.target && kills.find((q) => q.id === m.target.killId);
    const owner = k && byId.get(k.ownerId);
    const om = owner && meta.get(owner.id);
    if (!k || !om || om.mode !== 'feed' || om.killId !== k.id) { m.mode = 'forage'; m.target = null; settle(a, m); return; }
    const d = Math.hypot(k.x - a.x, k.y - a.y);
    if (d > SIM.CONTEST_R_M) {
      if (a.alt !== undefined) setAlt(a, Math.min(a.alt, SIM.FEED_ALT_M + d / 4), dt, 20); // illustrative: a flying scavenger glides down as it closes (the 1-in-4 slope of the return to a perch)
      steer(a, m, Math.atan2(k.y - a.y, k.x - a.x), Math.max(vTravel, 1), dt, airborne(a), 0.5, d);
      return;
    }
    // Contest at the carcass, same DOM rule and log as at the pool
    const pa = fin(DOM[a.speciesId] && DOM[a.speciesId][owner.speciesId], 0.5);
    const aWins = rng() < pa;
    const win = aWins ? a : owner, lose = aWins ? owner : a;
    const mw = meta.get(win.id), ml = meta.get(lose.id);
    displacements++;
    log.push({ t: now, winner: win.speciesId, loser: lose.speciesId, p: aWins ? pa : 1 - pa, winnerId: win.id, loserId: lose.id, where: 'kill' });
    if (log.length > SIM.MAX_LOG) log.splice(0, log.length - SIM.MAX_LOG);
    if (aWins) {
      om.killId = null; // the carcass changes hands
      mw.mode = 'feed'; mw.killId = k.id; mw.feedUntil = now + ECO.FEED_S * 0.5; mw.target = null; // illustrative: half a meal left
      k.ownerId = win.id; k.until = mw.feedUntil;
    } else {
      mw.target = null;
    }
    ml.mode = 'retreat'; ml.retreatUntil = now + SIM.RETREAT_S; ml.retreatFrom = { x: k.x, y: k.y }; ml.target = null;
  }

  function returnStep(a, m, dt, vTravel, vFlee) {
    a.state = 'return';
    const h = m.perchHome;
    if (!h) { m.mode = 'forage'; return; }
    const d = Math.hypot(h.x - a.x, h.y - a.y);
    const v = Math.max(vTravel, vFlee * 0.6, 1); // illustrative: perch birds fly back at 60% of chase speed
    setAlt(a, Math.max(h.alt || 0, Math.min(20, (h.alt || 0) + d / 4)), dt, 6);
    if (d <= Math.max(v * dt, 1.5)) {
      a.x = h.x; a.y = h.y; a.alt = h.alt; m.mode = 'perch'; a.state = 'perch'; m.v = 0;
      if (freeRaptor(a)) hawkArrive(m, fear.time(), ARBOREAL ? a.speciesId : undefined);
      return;
    }
    steer(a, m, Math.atan2(h.y - a.y, h.x - a.x), arriveV(a, v, d), dt, true, 0.5, d);
  }

  // ----- Amazon: the bicolored hawk's free-run perch hunting (RESEARCH §16.7) -----
  /** On reaching a perch the hawk settles: how long it will wait before moving on, and when it next sits and preens (REST.hawk). */
  function hawkArrive(m, now, sid = ROLES.raptor) {
    m.perchUntil = now + lerpRange(HAWK_PERCH.dwellS, rng());
    m.loafUntil = 0;
    const RS = REST[sid];
    const next = RS ? now + lerpRange(RS.every, rng()) : Infinity; // drawn every arrival to keep the random stream unchanged
    if (m.loafAt === undefined) m.loafAt = next; // the loaf timer runs across perches; resetting it on every arrival meant the hawk never rested
  }
  /** A calm perched hawk loafs for REST.dur now and then. True while it does. */
  function hawkLoaf(a, m, now, f) {
    if (m.perchUntil === undefined) hawkArrive(m, now, ARBOREAL ? a.speciesId : undefined);
    const RS = REST[a.speciesId];
    if (now < m.loafUntil) { if (!RS || f > RS.wakeF || m.nextHuntAt <= now) m.loafUntil = 0; else { a.state = 'rest'; return true; } }
    if (RS && now >= m.loafAt && f < RS.wakeF && !(m.nextHuntAt - now < 5)) { m.loafUntil = now + lerpRange(RS.dur, rng()); m.loafAt = m.loafUntil + lerpRange(RS.every, rng()); a.state = 'rest'; return true; }
    return false;
  }
  /** Still-hunting: after the dwell with nothing taken, fly to another perch in a flock territory (perch to perch in the subcanopy). */
  function hawkPerchStep(a, m, now, f) {
    if (now < m.perchUntil || f >= ECO.HUNT_MAX_F) return;
    const site = NIVAL ? arc.perchSite(a) : a.speciesId === ROLES.raptor ? amz.perchSite() : dep.perchSite(a.speciesId); // the falcon perches near the swarm front, the harpy near the primates
    if (!site) { hawkArrive(m, now, ARBOREAL ? a.speciesId : undefined); return; }
    m.perchGoal = site; m.mode = 'relocate'; a.state = 'transit';
  }
  function relocateStep(a, m, dt, now, vTravel) {
    a.state = 'transit';
    const g = m.perchGoal;
    if (!g) { m.mode = 'perch'; return; }
    const d = Math.hypot(g.x - a.x, g.y - a.y);
    const v = Math.max(vTravel * HAWK_PERCH.moveSpeedFrac, 1);
    setAlt(a, g.alt, dt, 4); // illustrative: climbs or drops to the new perch height at 4 m/s
    if (d <= Math.max(v * dt, 1.5)) {
      a.x = g.x; a.y = g.y; a.alt = g.alt; m.mode = 'perch'; a.state = 'perch'; m.v = 0; m.perchHome = { x: g.x, y: g.y, alt: g.alt }; m.perchGoal = null;
      hawkArrive(m, now, ARBOREAL ? a.speciesId : undefined);
      return;
    }
    steer(a, m, Math.atan2(g.y - a.y, g.x - a.x), arriveV(a, v, d), dt, true, 0.5, d);
  }

  function respawn(a, m) {
    const s = snapshot[animals.indexOf(a)];
    delete a.taken; delete a.strike;
    a.x = s.x; a.y = s.y; a.state = 'forage';
    m.v = 0; m.restAt = REST[a.speciesId] ? fear.time() + lerpRange(REST[a.speciesId].every, rng()) : Infinity;
    if (s.alt === undefined) delete a.alt; else a.alt = s.alt;
    m.mode = perched.has(a.id) ? 'perch' : 'forage'; settle(a, m); m.hunger = 0; m.target = null; m.guardUntil = 0; m.mobUntil = 0;
    fearMap().set(a.id, 0);
  }

  /** Prey notice hunters: detection hazard per second inside a range stretched by group size (many eyes). */
  function detectHunters(dt, now) {
    const lastAlarm = fear.state().lastAlarmT;
    for (const p of animals) {
      const mp = meta.get(p.id);
      if (!mp || p.taken || (mp.mode !== 'hunt' && mp.mode !== 'chase')) continue;
      const rate = mp.mode === 'chase' ? ECO.DETECT_RATE.chase : ECO.DETECT_RATE.stalk;
      const pHit = 1 - Math.exp(-rate * dt);
      const base = airborne(p) ? ECO.DETECT_R_M.air : ECO.DETECT_R_M.ground;
      const nvP0 = speciesMap[p.speciesId]?.naive; // reef lionfish toggle (src/reef/lionfish.js): prey are only part wary of the invader; undefined for every other predator
      for (const b of preyOfSp.get(p.speciesId) || []) {
        if (b === p || b.taken) continue;
        const d = dOf(p.speciesId, b.speciesId);
        if (!(d > 0)) continue;
        const nvP = nvP0 && nvP0.of ? nvP0.of(b, p, now, animals) : nvP0; // REEF-2: per-prey factor (witness learning); absent unless the lionfish option has learning on
        const mb = meta.get(b.id);
        if (!mb || mb.mode === 'hidden' || mb.mode === 'sleep' || mb.mode === 'flee' || mb.script) continue;
        if (TIDAL && mg.isVisual(b)) continue; // mangrove: crabs and mudskippers notice hunters only by sight (the visual escape, src/mangrove/wire.js)
        const seen = sightOn && !airborne(p) ? sightMult(b, p) : 1; // plains/savanna sight lines: grass at the hunter's and the prey's feet scales the range
        if (Math.hypot(b.x - p.x, b.y - p.y) > base * (nvP ? nvP.range : 1) * seen * manyEyes(groups.get(b.id) || 1) * (guarded.has(b.id) ? TRAIT[b.speciesId].sentinel.rangeX : 1)) continue;
        const visR = RIVERINE ? river.visibility(p, b) : 1; // river: fish vision falls with turbidity and light; a fish sees a bird over the water only close in, near the surface (vision.js)
        if (RIVERINE && visR <= 0) continue;
        if (rng() >= pHit * visR) continue;
        if (sightOn) sightCt.record(Math.hypot(b.x - p.x, b.y - p.y));
        if (RIVERINE) river.onVisual(p, b);
        const TB = TRAIT[b.speciesId];
        if (TB && TB.mobs && TB.mobs.includes(p.speciesId) && (groups.get(b.id) || 1) >= TB.mobMinGroup && now >= (mp.mobbedAt ?? -Infinity) + TB.mobAgainS) { mob(p, mp, b, now); break; }
        const F = fearMap();
        F.set(b.id, 1 - (1 - (F.get(b.id) || 0)) * (1 - clamp(d * (nvP ? nvP.alarm : 1) * SIM.SELF_DETECT, 0, 1)));
        if (alarmCall(b.speciesId) && now - (lastAlarm.get(b.id) ?? -Infinity) >= FEAR_DEFAULTS.refractoryS) emitAlarm(b.id, p.speciesId);
        else if (dynOn && !alarmCall(b.speciesId)) noteAlarm(b.x, b.y, now);
      }
    }
  }

  // ----- reef: smell and the electric sense (src/reef/cues.js) -----
  /**
   * Every SMELL.STEP_S, each animal reads the plume where it is. A puff counts by how dangerous its named predator is to the listener and how
   * well the listener knows the victim's cue (same species, same family, other: REEF.SMELL_R). The listener's fear is raised to at least the
   * smell salience: a stale plume keeps an animal wary while it stays inside it.
   */
  function smellStep(now) {
    if (now - smellAt < SMELL.STEP_S) return;
    smellAt = now;
    plume.prune(now);
    if (!plume.size()) return;
    const F = fearMap(), ring = fear.links(), best = {};
    for (const a of animals) {
      if (a.taken) continue;
      const fam = REEF.FAMILY[a.speciesId];
      const c = plume.concentration(a.x, a.y, now, false, (p) => dOf(p.threat, a.speciesId) * (p.victim === a.speciesId ? REEF.SMELL_R.same : REEF.FAMILY[p.victim] === fam && REEF.SMELL_SHARED_FAMILIES.includes(fam) ? REEF.SMELL_R.family : REEF.SMELL_R.other), best);
      const s = smellSalience(c), before = F.get(a.id) || 0;
      if (s <= before) continue;
      F.set(a.id, s);
      // Alarm-link overlay: a smell has no caller, so the link starts at the drifted centre of the puff that contributed most (display only)
      if (s - before >= LINK.MIN_DF) ring.push({ t: now, from: null, fromXY: { x: best.x, y: best.y }, to: a.id, dF: s - before, threat: best.threat, d: 0, type: 'smell', channel: Channel.SMELL });
    }
  }
  /** An electroreceptive hunter that passes within electric reach of a hidden prey senses it and strikes (REEF.ELECTRO, RESEARCH §14). */
  function electroSweep(now) {
    for (const p of animals) {
      const kindE = REEF.ELECTRO[GUILD[p.speciesId]];
      if (!kindE || p.taken) continue;
      const mp = meta.get(p.id);
      if (!mp || mp.script || (mp.mode !== 'forage' && mp.mode !== 'hunt') || fear.fear(p.id) >= ECO.HUNT_MAX_F) continue;
      if (now < (mp.nextElectricAt || 0)) continue; // after an electric strike the hunter waits out a hunt gap before the next one
      for (const b of preyOfSp.get(p.speciesId) || []) {
        if (b.taken) continue;
        const mb = meta.get(b.id);
        if (!mb || (mb.mode !== 'hidden' && mb.mode !== 'sleep')) continue;
        if (Math.hypot(b.x - p.x, b.y - p.y, (b.alt || 0) - (p.alt || 0)) > electricRange(kindE, REEF.TAXON[b.speciesId] || 'teleost')) continue;
        if (mp.hunt) endHunt(p, mp, now, null);
        mp.hunt = { targetId: b.id, kind: 'ground', start: now, chaseStart: now, partnerId: null, electric: true };
        mp.nextElectricAt = now + ECO.HUNT_GAP_S[0] + rng() * (ECO.HUNT_GAP_S[1] - ECO.HUNT_GAP_S[0]);
        mp.mode = 'chase';
        logEco({ t: now, kind: 'electric', predator: p.speciesId, prey: b.speciesId, predatorId: p.id, preyId: b.id });
        break;
      }
    }
  }

  // ----- scenario predators -----
  function runScript(a, m, dt, now) {
    const s = m.script;
    const dx = s.to[0] - a.x, dy = s.to[1] - a.y;
    const d = Math.hypot(dx, dy);
    const step = s.speed * dt;
    if (d <= step) {
      a.x = s.to[0]; a.y = s.to[1];
      m.script = null; m.mode = 'forage'; settle(a, m); a.state = 'idle';
      if (ARBOREAL && PERCH_HUNTERS.includes(a.speciesId)) { // the scripted hawk (or harpy) settles on a perch where its approach ended and hunts from there
        m.mode = 'perch'; a.state = 'perch'; m.perchHome = { x: a.x, y: a.y, alt: a.alt ?? 10 }; hawkArrive(m, now, ARBOREAL ? a.speciesId : undefined);
      } else if (ARBOREAL && GROUND_STALKERS.includes(a.speciesId)) { m.mode = 'rest'; m.restUntil = now + 150; a.state = 'rest'; } // the ocelot lies down where it arrived: a resting terrestrial threat, which the primates mob
      return;
    }
    move(a, m, dx, dy, step, s.air);
    m.hd = Math.atan2(dy, dx);
    s.travelled += step;
    if (s.alt) a.alt = s.alt[0] + (s.alt[1] - s.alt[0]) * clamp(s.travelled / s.length, 0, 1);
    a.state = 'transit';
    scout(a, m, s, now);
  }

  /** The nearest detecting prey raises the alarm naming this predator (illustrative detection ranges). */
  function scout(pred, m, s, now) {
    if (now - m.lastScout < SIM.SCOUT_REPEAT_S) return;
    if (ARBOREAL) { // amazon: detection is a roll against distance and visibility through the foliage (src/amazon/hooks.js scout)
      const who = amz.scout(pred, now, D);
      if (!who) return;
      m.lastScout = now;
      const F = fearMap();
      F.set(who.id, 1 - (1 - (F.get(who.id) || 0)) * (1 - clamp(fin((D[pred.speciesId] || {})[who.speciesId], 0) * SIM.SELF_DETECT, 0, 1)));
      emitAlarm(who.id, pred.speciesId);
      return;
    }
    if (TIDAL) { m.lastScout = now; return; } // mangrove: nothing calls; the crabs see the scripted predator through the visual escape (wire.js)
    if (ARID) { // desert: prey see the scripted predator within its range (shorter in the dark); the nearest air-alarm caller raises the alarm
      m.lastScout = now;
      const who = desert.scout(pred, s.air, now, s.air ? SIM.DETECT_AIR_M : SIM.DETECT_GROUND_M);
      if (who && now - (fear.state().lastAlarmT.get(who.id) ?? -Infinity) >= FEAR_DEFAULTS.refractoryS) emitAlarm(who.id, pred.speciesId);
      return;
    }
    const range = UNDERWATER ? (s.air ? ECO.DETECT_R_M.air : ECO.DETECT_R_M.ground) : s.air ? SIM.DETECT_AIR_M : SIM.DETECT_GROUND_M;
    const lastAlarm = fear.state().lastAlarmT;
    if (RIVERINE) { // river: fish have no call; the ones that can see the scripted predator within its detection range are scared by it (visual)
      const Fm = fearMap();
      for (const b of preyOfSp.get(pred.speciesId) || []) {
        if (b.taken || b.speciesId === pred.speciesId || RIV_MEDIUM[b.speciesId] !== RMedium.WATER) continue;
        const dd = Math.hypot(b.x - pred.x, b.y - pred.y);
        if (dd > (s.air ? ECO.DETECT_R_M.air : ECO.DETECT_R_M.ground) || !river.canSee(pred, b, dd)) continue;
        Fm.set(b.id, 1 - (1 - (Fm.get(b.id) || 0)) * (1 - clamp(fin((D[pred.speciesId] || {})[b.speciesId], 0) * SIM.SELF_DETECT, 0, 1)));
      }
    }
    let best = null, bd = Infinity, bestPd = null, bpd = Infinity;
    for (const b of animals) {
      if (b === pred || b.taken || !alarmCall(b.speciesId) || (NIVAL && (b.sub || b.away))) continue; // arctic: nothing under the snow or not yet arrived sees the hunter
      if (!((D[pred.speciesId] && D[pred.speciesId][b.speciesId]) > 0)) continue;
      if (now - (lastAlarm.get(b.id) ?? -Infinity) < FEAR_DEFAULTS.refractoryS) continue;
      const d = Math.hypot(b.x - pred.x, b.y - pred.y);
      if (d > (sightOn && !s.air ? range * sightMult(b, pred) : range)) continue; // plains/savanna sight lines (src/sight.js)
      if (d < bd) { bd = d; best = b; }
      if (b.speciesId === ROLES.sentinel && d < bpd) { bpd = d; bestPd = b; }
    }
    const who = s.air ? bestPd : best; // PLAN: prairie dogs alarm at the eagle; on the ground the nearest prey does
    if (!who) return;
    m.lastScout = now;
    if (sightOn) sightCt.record(s.air ? bpd : bd);
    const dSelf = fin((D[pred.speciesId] || {})[who.speciesId], 0) * SIM.SELF_DETECT;
    const F = fearMap();
    F.set(who.id, 1 - (1 - (F.get(who.id) || 0)) * (1 - clamp(dSelf, 0, 1)));
    emitAlarm(who.id, pred.speciesId);
  }

  // ----- calls -----
  function pushCall(ev) {
    calls.push(ev);
    if (calls.length > SIM.MAX_CALLS) calls.splice(0, calls.length - SIM.MAX_CALLS);
  }
  function emitCall(animalId) {
    const a = byId.get(animalId);
    if (!a || a.taken) return false;
    const c = defaultCall(a.speciesId);
    if (!c) return false;
    if (c.type === CallType.ALARM) return emitAlarm(animalId, defaultThreat(a.speciesId));
    const ev = {
      callerId: a.id, type: c.type, threatId: c.type === CallType.PREDATOR_VOCAL ? a.speciesId : null,
      sl: c.sl, freqKHz: c.freqKHz, t: fear.time(), x: a.x, y: a.y, ...(c.channel ? { channel: c.channel } : {}), ...(c.alertOnly ? { alertOnly: true } : {}), // reef calls travel by water (fixed 1.8.0)
    };
    pushCall(ev);
    fear.emit(ev);
    return true;
  }
  function emitAlarm(animalId, threatId) {
    const a = byId.get(animalId);
    const c = a && !a.taken && alarmCall(a.speciesId);
    if (!c || !threatId) return false;
    const ev = { callerId: a.id, type: CallType.ALARM, threatId, sl: c.sl, freqKHz: c.freqKHz, t: fear.time(), x: a.x, y: a.y, ...(c.channel ? { channel: c.channel } : {}) }; // reef calls travel by water (fixed 1.8.0)
    pushCall(ev);
    fear.emit(ev);
    alarmHook(ev);
    if (dynOn) noteAlarm(a.x, a.y, ev.t);
    return true;
  }
  /** Most dangerous threat to this species among the species present in the scene: argmax over D[t][species]. */
  const present = new Set(animals.map((a) => a.speciesId));
  function defaultThreat(speciesId) {
    let best = null, bv = 0;
    for (const t of Object.keys(D)) {
      if (!present.has(t)) continue;
      const v = (D[t] && D[t][speciesId]) || 0;
      if (v > bv) { bv = v; best = t; }
    }
    return best;
  }

  // ----- dominance at the pool -----
  function resolveContests(now) {
    const at = [];
    for (const a of animals) {
      const m = meta.get(a.id);
      if (m && (m.mode === 'approach' || m.mode === 'drinking')) at.push(a);
    }
    for (let i = 0; i < at.length; i++) {
      for (let j = i + 1; j < at.length; j++) {
        const a = at[i], b = at[j];
        if (a.speciesId === b.speciesId) continue;
        const ma = meta.get(a.id), mb = meta.get(b.id);
        if ((ma.mode !== 'approach' && ma.mode !== 'drinking') || (mb.mode !== 'approach' && mb.mode !== 'drinking')) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) > SIM.CONTEST_R_M) continue;
        const key = a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id;
        if (now - (cooldown.get(key) ?? -Infinity) < SIM.CONTEST_COOLDOWN_S) continue;
        cooldown.set(key, now);
        const pa = fin(DOM[a.speciesId] && DOM[a.speciesId][b.speciesId], 0.5);
        const aWins = rng() < pa;
        const win = aWins ? a : b, lose = aWins ? b : a;
        const p = aWins ? pa : 1 - pa; // = DOM[winner][loser]
        const ml = meta.get(lose.id);
        ml.mode = 'retreat';
        ml.retreatUntil = now + SIM.RETREAT_S;
        displacements++;
        log.push({ t: now, winner: win.speciesId, loser: lose.speciesId, p, winnerId: win.id, loserId: lose.id });
        if (log.length > SIM.MAX_LOG) log.splice(0, log.length - SIM.MAX_LOG);
      }
    }
  }

  // ----- ecosystem dynamics (dynamics.js): grass cascade, predator adaptation, births and deaths. A what-if layer, off by default. -----
  const predSet = new Set(Object.keys(speciesMap).filter((id) => isPredator(D, id)));
  const grazerSet = new Set(Object.keys(speciesMap).filter((id) => isGrazer(D, BOUT, id) && speciesMap[id].massKg >= DYN.GRAZER_MIN_KG)); // large herbivores draw on the grass grid; small seed- and insect-eaters do not
  const initialN = animals.length;
  const initialCount = new Map();
  for (const a of animals) initialCount.set(a.speciesId, (initialCount.get(a.speciesId) || 0) + 1);
  const massOf = (id) => (speciesMap[id] && speciesMap[id].massKg > 0 ? speciesMap[id].massKg : 1);
  let veg = null; // built on first use: { cell, n, data, land, fear, acc, fsum, fcnt }
  let bornSeq = 0, nextBirthAt = 0, nextSampleAt = 0;
  let dynLog = [];
  let popSeries = { t: [], counts: Object.fromEntries([...initialCount.keys()].map((id) => [id, []])) };

  function ensureVeg() {
    if (veg) return;
    const cell = DYN.CELL_M, n = Math.ceil((FRAME_MAX - FRAME_MIN) / cell);
    veg = { cell, n, data: new Float32Array(n * n), land: new Uint8Array(n * n), visit: new Uint8Array(n * n), fear: new Float32Array(n * n), acc: 0 };
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        veg.land[j * n + i] = sample(FRAME_MIN + (i + 0.5) * cell, FRAME_MIN + (j + 0.5) * cell).cover !== Cover.WATER ? 1 : 0;
      }
    }
    fillVeg();
  }
  function fillVeg() {
    for (let k = 0; k < veg.data.length; k++) veg.data[k] = veg.land[k] ? DYN.START_BIOMASS : 0;
    veg.fear.fill(0); veg.visit.fill(0); veg.acc = 0;
  }
  function vegIdx(x, y) {
    const n = veg.n;
    const i = clamp(Math.floor((x - FRAME_MIN) / veg.cell), 0, n - 1), j = clamp(Math.floor((y - FRAME_MIN) / veg.cell), 0, n - 1);
    return j * n + i;
  }
  const logDyn = (ev) => { dynLog.push(ev); if (dynLog.length > SIM.MAX_LOG) dynLog.splice(0, dynLog.length - SIM.MAX_LOG); };
  const aliveOf = (sid) => { let n = 0; for (const a of animals) if (a.speciesId === sid && !a.dead) n++; return n; };
  function aliveCounts() {
    const c = new Map();
    for (const id of initialCount.keys()) c.set(id, 0);
    for (const a of animals) if (!a.dead) c.set(a.speciesId, (c.get(a.speciesId) || 0) + 1);
    return c;
  }
  function samplePop(t) {
    const c = aliveCounts();
    popSeries.t.push(t);
    for (const [id, arr] of Object.entries(popSeries.counts)) arr.push(c.get(id) || 0);
  }
  function enableDyn() {
    ensureVeg();
    const now = fear.time();
    for (const a of animals) { const m = meta.get(a.id); if (m) { m.lastFed = now; m.kills = 0; } }
    nextBirthAt = now + DYN.BIRTH_CHECK_S;
    if (!popSeries.t.length || popSeries.t[popSeries.t.length - 1] < now - 1e-9) samplePop(now);
    nextSampleAt = now + DYN.POP_SAMPLE_S;
  }
  function resetDyn() {
    bornSeq = 0; dynLog = [];
    popSeries = { t: [], counts: Object.fromEntries([...initialCount.keys()].map((id) => [id, []])) };
    if (veg) fillVeg();
    if (dynOn) enableDyn();
  }
  /** Remove every animal born during the run, so a reset replays the seeded run exactly. */
  function dropNewborns() {
    if (animals.length <= initialN) return;
    for (let i = initialN; i < animals.length; i++) byId.delete(animals[i].id);
    animals.length = initialN;
    snapshot.length = initialN;
    for (const L of [...threatsTo.values(), ...preyOfSp.values(), ...herdMembers.values(), ...traitLists.values()]) { // every list indexNewborn adds to
      const kept = L.filter((x) => !x.born);
      L.length = 0;
      for (const x of kept) L.push(x);
    }
    fear.setAnimals(animals);
  }
  function indexNewborn(nb) {
    for (const [sid, list] of threatsTo) if ((D[nb.speciesId] && D[nb.speciesId][sid]) > 0) list.push(nb);
    for (const [sid, list] of preyOfSp) if ((D[sid] && D[sid][nb.speciesId]) > 0) list.push(nb);
    if (herdMembers.has(nb.speciesId)) herdMembers.get(nb.speciesId).push(nb);
    if (traitLists.has(nb.speciesId)) traitLists.get(nb.speciesId).push(nb);
  }
  /** A newborn appears 2-8 m from a living conspecific, never on water, a pool or outside the frame. Returns it, or null when no dry spot was found. */
  function spawnBirth(parent, now) {
    for (let k = 0; k < DYN.BIRTH_TRIES; k++) {
      const ang = rng() * Math.PI * 2, r = DYN.BIRTH_MIN_M + rng() * (DYN.BIRTH_MAX_M - DYN.BIRTH_MIN_M);
      const x = parent.x + Math.cos(ang) * r, y = parent.y + Math.sin(ang) * r;
      if (x < lo || x > hi || y < lo || y > hi || blocked({ speciesId: parent.speciesId }, x, y)) continue; // the species' medium (river: a fish only in deep enough water)
      const nb = { id: `${parent.speciesId}-born-${++bornSeq}`, speciesId: parent.speciesId, x, y, state: 'forage', born: true };
      if (parent.alt !== undefined) nb.alt = parent.alt;
      animals.push(nb);
      snapshot.push({ x, y, alt: nb.alt, state: nb.state });
      byId.set(nb.id, nb);
      initOne(nb);
      const m = meta.get(nb.id);
      m.lastFed = now;
      for (const key of ['nextHuntAt', 'restAt', 'thirstAt']) if (Number.isFinite(m[key])) m[key] += now; // the init draws are offsets from "now"
      m.boutAt += now;
      indexNewborn(nb);
      fear.setAnimals(animals);
      logDyn({ t: now, kind: 'birth', speciesId: nb.speciesId, id: nb.id });
      return nb;
    }
    return null;
  }
  /** A predator that has just made a kill: feeds it, and after DYN.KILLS_TO_BREED kills it produces a young one (capped at 2x the start count). */
  function fedPredator(a, m, t, now) {
    if (t.dead) logDyn({ t: now, kind: 'death', speciesId: t.speciesId, id: t.id, by: a.speciesId }); // the last of a species is spared (takePrey) and respawns: no death
    if (!predSet.has(a.speciesId)) return;
    m.lastFed = now; m.kills++;
    if (m.kills >= DYN.KILLS_TO_BREED && aliveOf(a.speciesId) < popCap(initialCount.get(a.speciesId) || 1)) {
      if (spawnBirth(a, now)) m.kills = 0;
    }
  }
  /** Predators within noticing range remember where an alarm was raised (decaying memory, dynamics.js). */
  function noteAlarm(x, y, t) {
    const R2 = DYN.MEMORY_NOTICE_R_M * DYN.MEMORY_NOTICE_R_M;
    for (const q of animals) {
      if (q.taken || !GUILD[q.speciesId] || !predSet.has(q.speciesId)) continue;
      if ((q.x - x) ** 2 + (q.y - y) ** 2 > R2) continue;
      pushAlarmMemory(meta.get(q.id).alarmMem, x, y, t);
    }
    depositFear(x, y, DYN.ALARM_DEPOSIT);
  }
  function starve(a, m, now) {
    if (m.hunt || m.mode === 'feed' || m.mode === 'scavenge') endHunt(a, m, now, null);
    dropKill(m);
    if (arc) arc.release(a); // a fox or ermine that starves mid-strike lets its lemming go
    a.taken = true; a.dead = true; a.state = 'taken'; delete a.strike;
    m.mode = 'taken'; m.respawnAt = Infinity; m.v = 0;
    fearMap().set(a.id, 0);
    logDyn({ t: now, kind: 'starve', speciesId: a.speciesId, id: a.id });
  }
  function vegTick(h) {
    const { data, land, fear: fe } = veg;
    for (let k = 0; k < data.length; k++) if (land[k] && data[k] < 1) data[k] = regrowthStep(data[k], h);
    const al = Math.exp(-h / DYN.FEAR_EMA_TAU_S);
    for (let k = 0; k < fe.length; k++) fe[k] *= al; // the landscape of fear fades
    for (const a of animals) { // a hunting predator keeps its surroundings risky
      if (a.taken || !predSet.has(a.speciesId)) continue;
      const m = meta.get(a.id);
      if (m && (m.mode === 'hunt' || m.mode === 'chase')) depositFear(a.x, a.y, DYN.HUNT_DEPOSIT * h);
    }
  }
  /** Add risk to the fear memory around (x, y): fades with distance over DYN.FEAR_SPREAD_M, capped at 1 per cell. */
  function depositFear(x, y, amt) {
    const n = veg.n, c = veg.cell, R = Math.ceil((DYN.FEAR_SPREAD_M * 2) / c);
    const k0 = vegIdx(x, y), ci = k0 % n, cj = (k0 - ci) / n;
    for (let dj = -R; dj <= R; dj++) {
      for (let di = -R; di <= R; di++) {
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= n || j >= n) continue;
        const w = Math.exp(-Math.hypot(di, dj) * c / DYN.FEAR_SPREAD_M);
        const k = j * n + i;
        veg.fear[k] = Math.min(1, veg.fear[k] + amt * w);
      }
    }
  }
  function dynTick(dt, now) {
    veg.acc += dt;
    if (veg.acc >= DYN.VEG_STEP_S - 1e-9) { const h = veg.acc; veg.acc = 0; vegTick(h); }
    if (now >= nextBirthAt - 1e-9) {
      nextBirthAt = now + DYN.BIRTH_CHECK_S;
      const counts = aliveCounts();
      const n0 = animals.length;
      for (let i = 0; i < n0; i++) { // prey births: rate scales with local grass (dynamics.js birthRate)
        const a = animals[i];
        const sid = a.speciesId;
        if (a.taken || predSet.has(sid)) continue;
        const m = meta.get(a.id);
        if (!m || m.script || (counts.get(sid) || 0) >= popCap(initialCount.get(sid) || 1)) continue;
        const p = 1 - Math.exp(-birthRate(massOf(sid), veg.data[vegIdx(a.x, a.y)]) * DYN.BIRTH_CHECK_S);
        if (rng() < p && spawnBirth(a, now)) counts.set(sid, (counts.get(sid) || 0) + 1);
      }
      if (ecoOn) { // predators that go too long without a kill starve (the last of a species is spared)
        for (let i = 0; i < n0; i++) {
          const a = animals[i];
          if (a.taken || !GUILD[a.speciesId] || !predSet.has(a.speciesId)) continue;
          const m = meta.get(a.id);
          if (!m || m.script || now - m.lastFed <= starveS(massOf(a.speciesId)) || (counts.get(a.speciesId) || 0) <= DYN.MIN_ALIVE) continue;
          starve(a, m, now);
          counts.set(a.speciesId, counts.get(a.speciesId) - 1);
        }
      }
    }
    if (now >= nextSampleAt - 1e-9) { samplePop(nextSampleAt); nextSampleAt += DYN.POP_SAMPLE_S; }
  }

  // ----- step -----
  function sub(dt) {
    const fired = fear.step(dt);
    for (const ev of fired) { pushCall({ ...ev }); if ((amz || river) && ev.type === CallType.ALARM) alarmHook(ev); }
    const now = fear.time();
    if (mg) mg.begin(now); // the water level for every medium test this step
    if (te) te.begin(now); // top end: this sim's fire is the terrain's fire source
    if (ecoOn) refreshGroups(now);
    refreshNbrs(now);
    for (const a of animals) {
      const px = a.x, py = a.y;
      updateAnimal(a, dt, now);
      if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) { a.x = px; a.y = py; }
      if (a.alt !== undefined && !Number.isFinite(a.alt)) a.alt = 0;
      const mh = meta.get(a.id);
      if (mh && Number.isFinite(mh.hd)) a.hd = mh.hd; // heading, read by the 3-D view so a standing animal faces the right way
      if (UNDERWATER && a.alt !== undefined) { const room = -sample(a.x, a.y).dtm - 0.3; if (a.alt > room) a.alt = Math.max(0.05, room); } // the surface is the ceiling
      if (TIDAL && !a.taken) { if (mg.blocked(a, a.x, a.y) && !mg.blocked(a, px, py)) { a.x = px; a.y = py; } mg.fixAlt(a, mh, dt); } // mangrove: a lunge or a scripted move never leaves the animal's medium; heights keep their media
      if (RIVERINE) { if (!a.taken && river.blocked(a, a.x, a.y)) { a.x = px; a.y = py; } river.fixAlt(a, mh, dt); } // river: a lunge or a scripted move never leaves the animal's medium; heights keep the ids.js contract
    }
    if (UNDERWATER) { smellStep(now); if (ecoOn) electroSweep(now); } // an electric strike is a hunt: none with Hunting and groups off
    if (amz) { amz.step(now); dep.step(now, dt); }
    if (arc) arc.step(now);
    if (river) river.step(now, dt);
    if (desert) desert.step(now, dt);
    if (mg) mg.step(now, dt);
    if (te) te.step(now, dt); // top end: the fire advances, exposure seconds are counted
    if (sav) sav.step(now);
    resolveContests(now);
    if (ecoOn) { detectHunters(dt, now); kills = kills.filter((k) => now < k.until + 1); }
    if (dynOn) dynTick(dt, now);
    calls = calls.filter((c) => now - c.t <= SIM.CALL_LIFE_S);
  }
  function step(dt) {
    let left = fin(dt, 0);
    if (left <= 0) return;
    while (left > 1e-9) {
      const h = Math.min(left, SIM.MAX_SUBSTEP_S);
      sub(h);
      left -= h;
    }
  }

  // ----- scenarios -----
  function startScript(animal, script) {
    const m = meta.get(animal.id);
    if (ARBOREAL && m.hunt) endHunt(animal, m, fear.time(), null); // the free-run hawk may be mid-hunt
    animal.x = script.from[0]; animal.y = script.from[1];
    if (script.alt) animal.alt = script.alt[0];
    const length = Math.hypot(script.to[0] - script.from[0], script.to[1] - script.from[1]);
    m.script = { ...script, travelled: 0, length: length || 1 };
    m.mode = 'forage';
    animal.state = 'transit';
    scripts.push(animal.id);
  }
  /** A tall-grass (swale) point 90-260 m from the colony, the nearest to 150 m (illustrative), or null; the start of the 'stalk-swale' scenario. */
  function swaleStart() {
    let best = null, bd = Infinity;
    for (let r = 90; r <= 260; r += 10) for (let k = 0; k < 72; k++) {
      const ang = (k / 72) * Math.PI * 2, x = Math.cos(ang) * r, y = Math.sin(ang) * r;
      if (!(x > lo && x < hi && y > lo && y < hi)) continue;
      const q = sample(x, y);
      if (q.cover !== Cover.TALLGRASS_SWALE) continue;
      const d = Math.abs(r - 150) + k * 1e-6;
      if (d < bd) { bd = d; best = [x, y]; }
    }
    return best;
  }
  function groundStart() {
    // A creek point ~240 m from the colony, stepped off the water toward the colony (illustrative distance).
    let best = creekPath[0], bd = Infinity;
    for (const p of creekPath) {
      const d = Math.abs(Math.hypot(p.x, p.y) - 240);
      if (d < bd) { bd = d; best = p; }
    }
    let x = best.x, y = best.y;
    const len = Math.hypot(x, y) || 1;
    for (let i = 0; i < 20 && sample(x, y).cover === Cover.WATER; i++) { x -= (x / len) * 3; y -= (y / len) * 3; }
    return [x, y];
  }
  // A scenario that sets an animal down somewhere else moves its site with it (the setup is the animal's range for that run).
  function runScenario(name) {
    const ok = runScenario0(name);
    if (anchorR) for (const a of animals) { const m = meta.get(a.id); if (m && m.den && (m.den.x !== a.x || m.den.y !== a.y)) { m.den = { x: a.x, y: a.y }; m.home = { x: a.x, y: a.y }; } }
    return ok;
  }
  function runScenario0(name) {
    const sc = SCENARIOS[name];
    if (!sc) return false;
    // a scenario of another biome is refused before anything changes (before 1.15.17 it reset the sim and kept its label, then returned false)
    if (((name === 'reef-dusk' || sc.reefOnly) && !UNDERWATER) || (sc.arcticOnly && !arc) || (sc.riverOnly && !river) || (sc.amazonOnly && !amz) || (sc.desertOnly && !desert) || (sc.mangroveOnly && !mg) || (sc.topendOnly && !te)) return false;
    if ((TIDAL || PYRIC) && (name === 'waterhole' || name === 'badger-coyote')) return false; // no pool visits and no digger-follower association in this biome
    reset();
    scenario = name;
    setWind(SCENARIOS[name].wind);
    const kind = sc.like || name; // SCN-6: a scenario that reuses another's setup names it in `like`; existing scenarios have kind === name
    if (sc.hour !== undefined) clockStart = sc.hour; // SCN-6
    if (sc.setup) { // SCN-6: data-driven setup (placement only; no toggles)
      const put = (a, x, y) => { a.x = x; a.y = y; const m = meta.get(a.id); if (m) m.home = { x, y }; };
      const huntNear = (pid, prid) => { const p = animals.find((q) => q.speciesId === pid && !q.taken), sc2 = animals.filter((q) => q.speciesId === prid && !q.taken); if (!p || !sc2.length) return false; const cx = sc2.reduce((u, q) => u + q.x, 0) / sc2.length, cy = sc2.reduce((u, q) => u + q.y, 0) / sc2.length; const q = sc2.reduce((u, v) => (Math.hypot(v.x - cx, v.y - cy) < Math.hypot(u.x - cx, u.y - cy) ? v : u), sc2[0]); put(p, q.x + 4, q.y); const mp = meta.get(p.id); mp.nextHuntAt = 0; mp.hunt = null; mp.mode = 'forage'; return true; };
      sc.setup({ animals, meta, sample, now: fear.time(), river, put, huntNear });
      return true;
    }
    if (name === 'reef-dusk') { if (!UNDERWATER) return false; clockStart = DL.DIEL.SUNSET_H + 10 / 60; }
    if (name === 'dawn-colony' || name === 'night-plains') { // PLN-2: plains and savanna only; the hour is set whether or not the clock is on, so with it off only the readout changes
      if (BIOME !== 'plains' && BIOME !== 'savanna') return false;
      clockStart = name === 'dawn-colony' ? DIELC.DIEL.SUNRISE_H - 0.25 : 1.5; // 05:45, the colony wakes; 01:30, the middle of the night
    }
    if (SCENARIOS[name].arcticOnly) return arc ? arc.scenario(name) : false;
    if (SCENARIOS[name].desertOnly && name !== 'owl-pass') return desert.scenario(name, fear.time());
    if (SCENARIOS[name].mangroveOnly) return mg.scenario(name, fear.time());
    if (SCENARIOS[name].topendOnly) return te.scenario(name, fear.time());
    if (SCENARIOS[name].riverOnly) {
      if (!river) return false;
      if (name === 'dye-test' || name === 'barge-passes' || name === 'flood-pulse' || name === 'teach-bluegill' || name === 'osprey-pirate') return river.scenario(name, fear.time());
      if (name === 'pike-weed-edge') { // a pike set down a few metres from a bluntnose school at the weed edge, hunting at once
        const school = animals.filter((q) => q.speciesId === RID.BLUNTNOSE_MINNOW && !q.taken);
        const pike = animals.find((q) => q.speciesId === ROLES.groundPredator);
        if (!pike || !school.length) return false;
        const cx = school.reduce((u, q) => u + q.x, 0) / school.length, cy = school.reduce((u, q) => u + q.y, 0) / school.length;
        const c = school.reduce((b, q) => (Math.hypot(q.x - cx, q.y - cy) < Math.hypot(b.x - cx, b.y - cy) ? q : b), school[0]);
        for (let k = 0; k < 48; k++) {
          const ang = (k / 48) * Math.PI * 2, r = 5 + (k % 4) * 2, x = c.x + Math.cos(ang) * r, y = c.y + Math.sin(ang) * r;
          if (sample(x, y).depth >= 0.6) { pike.x = x; pike.y = y; const mp = meta.get(pike.id); mp.home = { x, y }; mp.nextHuntAt = 0; mp.hunt = null; mp.mode = 'forage'; break; }
        }
      }
      return true;
    }
    if (SCENARIOS[name].amazonOnly) {
      if (!amz) return false;
      if (dep.scenario(name)) return true; // the five depth-pass scenarios (src/amazon/depth.js)
      return amz.scenario(name, (ev) => { const e = { ...ev, t: fear.time() }; pushCall(e); fear.emit(e); alarmHook(e); });
    }
    if (name === 'owl-pass') { desert.scenario(name, fear.time()); const e = animals.find((a) => a.speciesId === ROLES.raptor); if (e) startScript(e, { ...DES_SCRIPT.owlPass, air: true }); return true; }
    if (kind === 'eagle-overflight' || kind === 'windy-day') {
      const e = animals.find((a) => a.speciesId === ROLES.raptor);
      if (e) startScript(e, UNDERWATER ? { ...REEF_SCRIPT.dolphinPass, air: true } : ARBOREAL ? { ...AMZ_SCRIPT.hawkIn, air: true } : NIVAL ? { ...ARC_SCRIPT.owlPass, air: true } : PYRIC ? { ...TE_SCRIPT.eaglePass, air: true } : RIVERINE ? { ...RIV_SCRIPT.eaglePass, air: true } : ARID ? { ...DES_SCRIPT.owlPass, air: true } : TIDAL ? { ...MG_SCRIPT.ternPass, air: true } : { ...EAGLE, air: true });
    } else if (kind === 'coyote-dusk') {
      const c = animals.find((a) => a.speciesId === ROLES.groundPredator);
      if (c) startScript(c, UNDERWATER ? { ...REEF_SCRIPT.sharkIn, air: false } : NIVAL ? { ...ARC_SCRIPT.foxIn, air: false } : PYRIC ? { ...TE_SCRIPT.groundIn, air: false } : RIVERINE ? { ...RIV_SCRIPT.pikeIn, air: false } : ARID ? { ...DES_SCRIPT.coyoteIn, air: false } : TIDAL ? { ...MG_SCRIPT.groundIn, air: false } : ARBOREAL ? { ...AMZ_SCRIPT.ocelotIn, air: false } : { from: groundStart(), to: [0, 0], speed: COYOTE_SPEED, air: false });
    } else if (name === 'badger-coyote') {
      // Both start calm and hungry at the colony edge, so the badger hunts at once and the coyote can join it.
      const place = (a, [x, y]) => {
        for (let r = 0; r < 60; r += 3) {
          const px = x + r, py = y;
          if (sample(px, py).cover !== Cover.WATER) { a.x = px; a.y = py; meta.get(a.id).home = { x: px, y: py }; return; }
        }
      };
      const b = animals.find((a) => a.speciesId === ROLES.digger);
      const c = animals.find((a) => a.speciesId === ROLES.follower);
      if (b) { place(b, UNDERWATER ? REEF_SCRIPT.diggerAt : BADGER_AT); meta.get(b.id).nextHuntAt = 0; }
      if (c) { place(c, UNDERWATER ? REEF_SCRIPT.followerAt : COYOTE_AT); meta.get(c.id).nextHuntAt = 2; }
    } else if (name === 'stalk-swale') {
      // PLN-1: a ground predator creeps (illustrative 1.5 m/s) from tall grass toward the colony, so the prey's view of it depends on the cover it walks through.
      const c = animals.find((a) => a.speciesId === ROLES.groundPredator);
      const from = c && swaleStart();
      if (c && from) startScript(c, { from, to: [0, 0], speed: STALK_SPEED, air: false });
    } else if (kind === 'waterhole') {
      for (const a of animals) {
        if (!THIRSTY[a.speciesId]) continue;
        meta.get(a.id).thirstAt = 0;
        // Staging (illustrative): thirsty animals starting farther than STAGE_MAX_M are set down STAGE_R_M from the pool
        // on their own bearing, so the contest happens within the first minute.
        const sp = pools[nearestPool(a.x, a.y)]; // the pool this animal would walk to
        const d = Math.hypot(a.x - sp.x, a.y - sp.y);
        if (d > SIM.STAGE_MAX_M) {
          const ux = (a.x - sp.x) / d, uy = (a.y - sp.y) / d;
          for (let r = SIM.STAGE_R_M; r < 400; r += 5) {
            const x = sp.x + ux * r, y = sp.y + uy * r;
            if (x > lo && x < hi && y > lo && y < hi && sample(x, y).cover !== Cover.WATER) { a.x = x; a.y = y; meta.get(a.id).home = { x, y }; break; }
          }
        }
      }
    }
    return true;
  }

  function setWind(ms) {
    wind = clamp(fin(ms, wind), 0, 12);
    fear.setParams({ windMs: wind });
  }

  function reset() {
    dropNewborns();
    fear.reset();
    setWind(FEAR_DEFAULTS.windMs);
    rng = mulberry32(seed + 7);
    clockStart = o.clockH ?? (ARBOREAL ? AMZ.HOUR_START : DL.DIEL.START_H);
    if (food) food.reset();
    animals.forEach((a, i) => {
      const s = snapshot[i];
      a.x = s.x; a.y = s.y; a.state = s.state;
      delete a.taken; delete a.strike; delete a.hd; delete a.dead;
      if (s.alt === undefined) delete a.alt; else a.alt = s.alt;
    });
    nbr = new Map(); nbrAt = -Infinity;
    waterMap.fill(0); fields.clear(); // a reset replays the seeded run exactly
    calls = []; log = []; displacements = 0; scripts.length = 0; scenario = null;
    kills = []; ecoLog = []; groups = new Map(); groupsAt = -Infinity; killSeq = 0;
    if (plume) { plume.clear(); smellAt = -Infinity; }
    initMeta();
    if (amz) { amz.reset(); dep.reset(); }
    if (arc) arc.reset();
    if (river) river.reset();
    if (desert) desert.reset();
    if (mg) mg.reset();
    if (te) te.reset();
    if (sav) sav.reset();
    sightCt.reset();
    if (confusion) confusion.reset();
    resetDyn();
  }

  function riskField(speciesId, cell = 10) {
    const g = fear.riskField(speciesId, animals, { x0: FRAME_MIN, y0: FRAME_MIN, x1: FRAME_MAX, y1: FRAME_MAX, cell });
    return { x0: FRAME_MIN, y0: FRAME_MIN, x1: FRAME_MAX, y1: FRAME_MAX, cell, w: g.w, h: g.h, data: g.data };
  }

  _dynInit();

  return {
    step, emitCall, emitAlarm, runScenario, reset, riskField,
    /** Wind: setWind(ms) is the sound-propagation wind; in the Top End setWind(dirDeg, speedMs) sets the fire's wind (compass degrees it blows TOWARD) and the same speed. */
    setWind(a, b) { if (te && b !== undefined) { te.setWind(a, b); setWind(b); } else setWind(a); },
    /** Experimental (ecotone coupling, tools/experiments/ecotone.mjs): deliver an alarm whose caller lives in a neighbouring biome's sim.
     *  ev = { callerId (not in this sim), type, threatId (already mapped to this biome), sl, freqKHz, x, y, alt, foreignR }. Not pushed to calls(). */
    hearForeign(ev) { fear.emit({ ...ev, t: fear.time() }); },
    /** Experimental (ecotone phase 3, tools/experiments/ecotone.mjs): x === null parks an animal (it walked into the neighbouring biome's sim:
     *  taken + removed, never respawns, drops its hunt); a number brings it back at (x, y) as a fresh arrival with its home there. Unused in normal runs. */
    transfer(id, x, y, carry) {
      const a = byId.get(id), m = meta.get(id);
      if (!a || !m || a.dead) return false;
      m.hunt = null; m.target = null; m.v = 0; m.killId = null;
      if (x === null) { // park: hand back what travels with the animal (hunger as time since its last meal, and its home)
        a.taken = true; a.removed = true; a.state = 'taken'; delete a.strike; m.mode = 'taken'; m.respawnAt = Infinity;
        return { hunger: m.hunger, sinceFed: fear.time() - m.lastFed, home: { ...m.home }, den: m.den ? { ...m.den } : undefined, denR: m.denR };
      }
      delete a.taken; delete a.removed; delete a.strike;
      a.x = x; a.y = y; a.state = 'forage'; m.mode = 'forage'; m.respawnAt = 0;
      m.home = carry && carry.home ? { ...carry.home } : { x, y }; // carry.home: keep the animal's own range (phase 3b); else settle where it arrives
      if (carry && carry.hunger !== undefined) m.hunger = carry.hunger;
      if (carry && carry.sinceFed !== undefined) m.lastFed = fear.time() - carry.sinceFed;
      if (carry && carry.den) { m.den = { ...carry.den }; m.denR = carry.denR; }
      return true;
    },
    animals: () => animals,
    fear: (id) => fear.fear(id),
    calls: () => calls,
    log: () => log,
    time: () => fear.time(),
    state: () => ({
      t: fear.time(), wind, scenario, displacements, calls: calls.length, fear: fear.state(),
      ecology: ecoOn, kills: killSeq, // every kill since the last reset (the eco log is bounded, so counting its entries stalls on a long run)
    }),
    /** Reef smell plume: drifted puff centres { x, y, r (m), pot 0-1, threat, kind } for drawing; [] outside the reef. */
    plume: () => (plume ? plume.centres(fear.time()) : []),
    /** Reef: the live plume field (src/reef/cues.js createPlumeField), or null. */
    plumeField: () => plume,
    /** Amazon: detections, relays by caller class, playback results, the soundscape and flock status (src/amazon/hooks.js); null elsewhere. */
    amazon: () => (amz ? { ...amz.stats(), depth: dep.stats() } : null),
    /** Amazon: alarm classes on or off (off = one undifferentiated alarm, which is the wrong response to a ground threat or a snake); default on. */
    setAlarmClasses(on) { if (dep) dep.setClasses(on); },
    alarmClasses: () => (dep ? dep.classes() : false),
    /** Amazon: false alarms and receivers' trust on or off (src/amazon/falsealarm.js); default on. */
    setFalseAlarms(on) { if (dep) dep.setFalseAlarms(on); },
    falseAlarms: () => (dep ? dep.falseAlarms() : false),
    /** Amazon food layer: { get(x, y, t), mean(t), cell } or null elsewhere (src/dynamics.js createArthGrid). */
    food: () => food,
    isSilent: (id) => (amz ? amz.isSilent(id) : false),
    /** Arctic: melt fraction, lemmings under the snow and exposed, migrants away, hunters tracking, plunges, digs, ermine attacks and kills, and plunge success by arc (src/arctic/adapter.js); null elsewhere. */
    arctic: () => (arc ? arc.stats() : null),
    /** Arctic: the lemming phase of the cycle, 'peak' (default) or 'crash' (predators turn onto the nests; most lemmings are away). */
    setLemmingPhase(p) { if (arc) arc.setLemmingPhase(p); },
    lemmingPhase: () => (arc ? arc.depth.phase() : null),
    /** Arctic: nests, stored caches and the muskox ring for the 2-D map (src/arctic/depth.js mapState); null elsewhere. */
    arcticDepth: () => (arc ? arc.depth.mapState() : null),
    /** River: cue releases, alarms downstream and upstream of them, active puffs, predators attracted and arrived (src/river/hooks.js stats); null elsewhere. */
    river: () => (river ? river.stats() : null),
    /** River: the river-stage factor 0.5-2 (discharge scales channel velocities; backwaters stay slack). */
    setRiverStage(s) { if (river) river.setStage(s); },
    riverStage: () => (river ? river.stage() : null),
    /** River: test hook, scale every current (0 = still water). */
    setRiverFlowScale(k) { if (river) river.setFlowScale(k); },
    /** River: the learned heterospecific recognition hypothesis (Pollock 2003, Chivers 2002), off by default: non-ostariophysans answer the cyprinid cue when on. */
    setLearnedCues(on) { if (river) river.setLearned(on); },
    learnedCues: () => (river ? river.learned() : false),
    /** River: release `cm2` of alarm cue from species `speciesId` (default emerald shiner) at (x, y) now (the Shift-click release, tests); null on land. */
    /** River: the river hour (0-24; the clock runs at sim speed, starting just after sunrise) and setRiverHour(h) (the Day / Dusk / Night buttons). */
    riverHour: () => (river ? river.hour() : null),
    setRiverHour(h) { if (river) river.setHour(h); },
    /** River: water turbidity in NTU (2-100, default 25, illustrative for an Upper Mississippi pool): fish see predators less far as it rises. */
    setRiverTurbidity(n) { if (river) river.setTurbidity(n); },
    riverTurbidity: () => (river ? river.turbidity() : null),
    releaseCue(x, y, cm2 = 2, speciesId = RID.EMERALD_SHINER) { return river ? river.release(x, y, cm2, speciesId, fear.time(), 'release') : null; },
    /** River: the live hooks (plume puffs, flow field) for the map and the 3-D view; null elsewhere. */
    riverField: () => river,
    /** Desert: hour, moon, light, signals, snakes, the giving-up grid and the stats of DESERT-PLAN §8b; null elsewhere. */
    desert: () => (desert ? desert.snapshot() : null),
    setMoonPhase(p) { if (desert) desert.setMoon(p); },
    setMoonEffect(on) { if (desert) desert.setMoonEffect(on); },
    setIrSignal(on) { if (desert) desert.setIr(on); },
    setDesertHour(h) { if (desert) desert.setHour(h); },
    /** Mangrove: tide, crabs' escape stages, recent passes, the fear grid and the stats of MANGROVE-PLAN §8b; null elsewhere. */
    mangrove: () => (mg ? mg.snapshot() : null),
    /** Savanna: waterhole risk-memory stats (v1.18 A02), or null when off / not savanna. */
    savannaWaterhole: () => (sav ? sav.stats() : null),
    /** Savanna (SCN-6, PS 8): read-only duty counts { guards on sentinel duty, mobbing now, mobs since the log began }; zeros elsewhere. */
    duties() { const now = fear.time(); let guards = 0, mobbing = 0, mobs = 0; for (const a of animals) { const m = meta.get(a.id); if (!m || a.taken || m.mode !== 'forage') continue; if (m.mobUntil > now) mobbing++; else if (m.guardUntil > now) guards++; } for (const e of ecoLog) if (e.kind === 'mob') mobs++; return { guards, mobbing, mobs }; },
    /** Savanna hypothesis toggle (Valeix 2009), default off: a live setter, like setLearnedCues. */
    setWaterholeRisk(on) { if (BIOME !== 'savanna') return; if (on && !sav) sav = makeSav(); else if (!on) sav = null; },
    waterholeRisk: () => !!sav,
    /** Plains/savanna vegetation sight lines (PLN-1, src/sight.js), default off: hunters are seen by prey over a range scaled by the grass at both feet. Other biomes ignore it. */
    setSightLines(on) { if (BIOME !== 'plains' && BIOME !== 'savanna') return; sightOn = !!on; },
    /** Plains/savanna shared diel clock (PLN-2, src/diel.js), default off: outside its activity period an animal rests instead of foraging or starting a hunt. Other biomes ignore it. The hour is setHour(h) / the clockH option. */
    setYoung(on) { setYoungOn(on); },
    /** { on, hiders, followers } herd counts, or one animal's { young, ageDays, stage, massKg } when an id is given. */
    young(id) {
      if (id !== undefined) { const age = youngAges.get(id); return { on: youngOn, young: age !== undefined, ageDays: age ?? null, stage: YG.stage(age), massKg: age === undefined ? null : YG.massKg(speciesMap[byId.get(id).speciesId].massKg, age) }; }
      let hiders = 0, followers = 0; for (const age of youngAges.values()) { if (YG.hides(age)) hiders++; else followers++; }
      return { on: youngOn, hiders, followers };
    },
    /** Drawn size of one animal relative to an adult of its species (young.js sizeScale): 1 for adults and with the switch off. Read-only; the 3-D view calls it per animal per frame. */
    youngSize(id) { const age = youngOn ? youngAges.get(id) : undefined; return age === undefined ? 1 : YG.sizeScale(speciesMap[byId.get(id).speciesId].massKg, age); },
    setClock(on) { if (BIOME !== 'plains' && BIOME !== 'savanna') return; clockOn = !!on; },
    /** { on, hour, phase, light, calm, resting }: the plains/savanna clock readout; calm and resting count the animals the gate would let forage or hunt, and hold, at this hour (computed on demand, no state kept). */
    clock() {
      if (BIOME !== 'plains' && BIOME !== 'savanna') return null;
      const h = hour(), now = fear.time();
      let act = 0, rest = 0;
      for (const a of animals) { if (a.taken || a.dead) continue; if (DIELC.isActive(a.speciesId, a.id, h, now)) act++; else rest++; }
      return { on: clockOn, hour: h, phase: DIELC.phaseOf(h), light: DIELC.light(h), calm: act, resting: rest };
    },
    /** { on, near, mid, far, total }: detections of a hunter under 20 m, 20-40 m and over 40 m, counted only while sightLines is on (reset clears them). */
    sightLines: () => ({ on: sightOn, ...sightCt.snapshot() }),
    /** Reef hypothesis toggle (Duffield & Ioannou 2017), default off: confusion(on?) sets and returns { enabled, ...stats }, null outside the reef. */
    confusion: (on) => { if (!confusion) return null; if (on !== undefined) confusion.setEnabled(on); return { enabled: confusion.enabled(), ...confusion.stats() }; },
    /** River hypothesis toggle (Hartman & Abrahams 2000), default off: turbid water strengthens the response to a chemical cue. */
    setRiverTurbidChem(on) { if (river) river.setTurbidChem(on); },
    riverTurbidChem: () => (river ? river.turbidChem() : false),
    /** MEM-3 habituation (src/memory.js), default off. Alarm calls a listener has heard without an attack nearby lose weight for that caller x threat class
     *  only; a real attack restores it; time restores it. No-op in the river and the mangrove (they keep their own learning.js / habituation.js). */
    setMemory(on) { if (RIVERINE || TIDAL) return; memOn = !!on; fear.setMemory(memOn); },
    memory: () => fear.memory(),
    setSpring(s) { if (mg) mg.setSpring(s); },
    setTideHour(h) { if (mg) mg.setTideHour(h); },
    setDistanceAware(on) { if (mg) mg.setDistanceAware(on); },
    setHabituation(on) { if (mg) mg.setHabituation(on); },
    setCopying(on) { if (mg) mg.setCopying(on); },
    mangroveHooks: () => mg,
    /** Top End: the fire, front, smoke, firehawk sticks and stats of TOPEND-PLAN §8b; null elsewhere. */
    topend: () => (te ? te.snapshot() : null),
    setSeason(s) { if (te) te.setSeason(s); },
    setFirehawks(on) { if (te) te.setFirehawks(on); },
    setDingoes(on) { if (te) te.setDingoes(on); },
    /** Top End hypothesis toggle (TOP-1, Griffiths & Christian 1996), default off: the fire front can kill frillnecks that do not reach a termite mound. */
    setFireKillsReptiles(on) { if (te) te.setFireKillsReptiles?.(on); },
    /** Amazon flood stage (AMZ-2, Rowedder et al. 2021 direction), 0-1, default 0 = off: floodplain flocks perch higher and seek cover harder; ground animals stay off deep water. */
    setFlood(s) { if (amz) amz.setFlood(s); },
    amazonHooks: () => amz,
    ignite(x, y) { return te ? te.ignite(x, y) : false; },
    topendHooks: () => te,
    /** Desert: test hooks (the hooks object, per-animal gate). */
    desertHooks: () => desert,
    /** Arctic: the directional-pounce hypothesis toggle (Červený et al. 2011). */
    setDirectional(on) { directional = !!on; },
    directional: () => directional,
    /** Reef: hour of day (0-24) on the reef clock (diel.js), and its phase 'day' | 'dusk' | 'night' | 'dawn'. */
    hour: () => hour(),
    phase: () => DL.phase(hour()),
    /** Reef: set the clock so that it reads `h` now. */
    setHour(h) { clockStart = h - fear.time() / 3600; },
    /** Ecology events (kills, escapes, associations, abandoned hunts), bounded like the dominance log. */
    ecoLog: () => ecoLog,
    /** Live carcasses. */
    kills: () => kills,
    /** Active hunts as segments hunter -> prey, for drawing. */
    hunts() {
      const out = [];
      for (const a of animals) {
        const m = meta.get(a.id);
        const t = m && m.hunt && (m.mode === 'hunt' || m.mode === 'chase') && byId.get(m.hunt.targetId);
        if (t && !t.taken) out.push({ x0: a.x, y0: a.y, x1: t.x, y1: t.y, chase: m.mode === 'chase', id: a.id });
      }
      return out;
    },
    /** Trophic roles derived from D (ecology.js). */
    roles: () => roles,
    /** Turn hunting, group vigilance and hunger on or off; the change applies from the next step. */
    setEcology(on) {
      ecoOn = !!on;
      if (!ecoOn) {
        for (const a of animals) {
          const m = meta.get(a.id);
          if (a.taken && !a.dead && !a.removed && m.respawnAt !== Infinity) respawn(a, m); // removed animals (amazon sentinel-removal) stay removed
          if (m.hunt || ['hunt', 'chase', 'feed', 'scavenge'].includes(m.mode)) endHunt(a, m, fear.time(), null);
        }
        kills = [];
      }
    },
    ecology: () => ecoOn,
    /** Per-animal ecology details for the panel. */
    info(id) {
      const a = byId.get(id), m = meta.get(id);
      if (!a || !m) return null;
      const t = m.hunt && byId.get(m.hunt.targetId);
      const partner = m.hunt && m.hunt.partnerId ? byId.get(m.hunt.partnerId) : null;
      return {
        mode: m.mode, speed: m.v, heading: m.hd, goal: m.mode === 'approach' && m.target ? { x: m.target.x, y: m.target.y } : null, group: groups.get(id) || 1, hunger: m.hunger, taken: !!a.taken,
        target: t ? t.speciesId : null, partner: partner ? partner.speciesId : null,
        role: roles[a.speciesId] ? roles[a.speciesId].role : null,
        duty: m.mode === 'forage' && m.mobUntil > fear.time() ? 'mobbing' : m.mode === 'forage' && m.guardUntil > fear.time() ? 'on guard' : null,
      };
    },
    /** Optional ecosystem-dynamics layer (dynamics.js), a labelled what-if, off by default. Turning it on keeps everything already dead dead. */
    setDynamics(on) {
      const was = dynOn;
      dynOn = !!on;
      if (dynOn && !was) enableDyn();
    },
    dynamics: () => dynOn,
    /** Grass biomass grid, 0..1 of carrying capacity, row-major (index = j * w + i, cell (i, j) covers x0 + i * cell ...). `data` is live: copy it to keep a snapshot. */
    vegetation() {
      ensureVeg();
      return { x0: FRAME_MIN, y0: FRAME_MIN, x1: FRAME_MAX, y1: FRAME_MAX, cell: veg.cell, w: veg.n, h: veg.n, data: veg.data };
    },
    /**
     * Mean grass biomass on high-fear vs other ground. `high`/`low`/`diff` (= high - low, positive when scared ground is greener) compare only the cells a grazer has stood on ("grazed
     * range"), because a 2 km frame is mostly never grazed in 20 min (range = within DYN.RANGE_CELLS cells of a cell a grazer fed in); `highAll`/`lowAll`/`diffAll` compare every land cell. Water is excluded.
     */
    vegSummary() {
      ensureVeg();
      const n = veg.n, near = new Uint8Array(n * n); // grazed range: within RANGE_CELLS of a cell a grazer has fed in
      for (let k = 0; k < near.length; k++) {
        if (!veg.visit[k]) continue;
        const ci = k % n, cj = (k - ci) / n;
        for (let j = Math.max(0, cj - DYN.RANGE_CELLS); j <= Math.min(n - 1, cj + DYN.RANGE_CELLS); j++) for (let i = Math.max(0, ci - DYN.RANGE_CELLS); i <= Math.min(n - 1, ci + DYN.RANGE_CELLS); i++) near[j * n + i] = 1;
      }
      const f = (i, hiF, rng_) => veg.land[i] && (veg.fear[i] >= DYN.HIGH_FEAR) === hiF && (!rng_ || near[i]);
      const high = meanWhere(veg.data, (i) => f(i, true, true)), low = meanWhere(veg.data, (i) => f(i, false, true));
      const highAll = meanWhere(veg.data, (i) => f(i, true, false)), lowAll = meanWhere(veg.data, (i) => f(i, false, false));
      const d = (h, l) => (h.mean !== null && l.mean !== null ? l.mean - h.mean : null);
      return { high, low, diff: d(low, high), highAll, lowAll, diffAll: d(lowAll, highAll), threshold: DYN.HIGH_FEAR };
    },
    /** Live per-cell fear memory (0..1), same layout as vegetation().data; high-fear = at or above vegSummary().threshold. */
    fearMemory() { ensureVeg(); return veg.fear; },
    /** Population time series sampled every DYN.POP_SAMPLE_S sim s while dynamics is on: { t: [], counts: { speciesId: [] } }. Live arrays. */
    populations: () => popSeries,
    /** Births, kills and starvations while dynamics is on: {t, kind: 'birth'|'death'|'starve', speciesId, id}. Bounded like the other logs. */
    dynLog: () => dynLog,
    /** Species id of the most dangerous threat to `speciesId` (argmax of D), for the UI picker default. */
    defaultThreat,
  };
}
