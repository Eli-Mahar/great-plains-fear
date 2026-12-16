// Desert pursuit-deterrent signals (docs/DESERT-PLAN.md §5.1). Pure: no DOM, no sim imports, only ids.js. The signals are aimed at the predator.
// Directions from the field record: hungry rattlesnakes approached drumming kangaroo rats and sated ones avoided it (Randall & Matocq 1997, abstract);
// rattlesnakes oriented to a robotic squirrel's heated tail about twice as much as to an unheated one, and ground-squirrel infrared was not given to
// gopher snakes (Rundus 2007 PNAS); kangaroo rats often jump clear of rattlesnake strikes (Whitford et al.; Higham et al. 2017-2019).
// Every magnitude is a named constant in CONST, illustrative until the evidence gate calibrates it.
import { ID, Channel, PIT_VIPERS, DRUMMERS, FLAGGERS, BIPEDAL } from './ids.js';

/** Quadrupedal heteromyids (pocket mice): they jump clear more than other quadrupeds, less than bipeds (Freymiller 2024). */
const HETEROMYID_QUAD = [ID.DESERT_POCKET, ID.BAILEY_POCKET];

export const CONST = Object.freeze({
  DETECT_RANGE_M: 2.5, // illustrative: distance scale over which a prey notices a coiled snake
  DETECT_BASE: 0.9, // illustrative: notice probability at zero distance in full light
  DETECT_LIGHT_FLOOR: 0.35, // illustrative: share of detection kept in darkness (rodents sense by sound and smell too)
  PIT_VIPER_CRYPSIS: 0.6, // illustrative: pit vipers are cryptic and still, so they are noticed less
  SEISMIC_RANGE_M: 12, // illustrative: e-folding distance of a drum through the soil
  BURROW_COUPLING: 1.3, // illustrative: burrow receivers couple somewhat better to the ground
  DRUM_DURATION_MEAN_S: 6, // illustrative
  DRUM_DURATION_SPREAD_S: 3, // illustrative
  DRUM_STROKES_PER_S: 5, // illustrative: foot strokes per second inside a bout
  DRUM_RANGE_M: 25, // illustrative: farthest a drum is worth emitting to (rangeM of the signal)
  FLAG_RANGE_M: 15, // illustrative: line-of-sight range of a tail flag
  HUNGER_TAU_H: 72, // illustrative: hunger rises toward 1 with this time constant since the last meal
  APPROACH_HUNGER: 0.5, // illustrative: a pit viper at or above this hunger approaches a drum (Randall & Matocq 1997 direction)
  GOPHER_ABANDON_HUNGER: 0.4, // illustrative: a gopher snake below this hunger gives up when drummed or flagged at
  ABANDON_DELAY_FLAG_S: 40, // illustrative: pit viper leaves this long after a plain flag
  ABANDON_DELAY_IR_S: 15, // illustrative: shorter once the heated tail is added (Rundus 2007 direction)
  ABANDON_DELAY_DRUM_S: 25, // illustrative: a sated pit viper leaving a drum
  ABANDON_DELAY_GOPHER_S: 90, // illustrative: gopher snake reacts weakly, so slowly
  APPROACH_DELAY_S: 10, // illustrative
  AMBUSH_BASE_S: 4 * 3600, // illustrative: unsignalled ambush residence of a pit viper
  GOPHER_BASE_S: 20 * 60, // illustrative: an active forager does not sit and wait
  AMBUSH_HUNGER_STAY: 1.0, // illustrative: a hungry snake waits up to (1 + this) times longer
  SIGNALLED_FACTOR_SATED: 0.4, // calibrated: mean of sated and hungry ~0.6 = 1/1.58, the per-interaction abandonment hazard ratio (Barbour & Clark
  SIGNALLED_FACTOR_HUNGRY: 0.8, //   2012 Proc R Soc B, FT, RESEARCH §19.2); the hunger split itself is illustrative (Randall & Matocq 1997 direction, abstract only)
  GOPHER_SIGNALLED_FACTOR: 0.85, // illustrative: gopher snake barely changes
  STRIKE_RANGE_M: 0.31, // farthest strike recorded on ground squirrels (Barbour & Clark 2012, FT); typical 0.15-0.19 m (Maag 2023, FT)
  STRIKE_SUCCESS_BIPEDAL: 0.33, // rattlesnake strikes on kangaroo rats, field video (Maag et al. 2023 Ecol Evol, FT, RESEARCH §19.3)
  STRIKE_SUCCESS_HETEROMYID: 0.45, // illustrative: pocket mice jump too, less than bipeds (Freymiller et al. 2024, FT, direction only)
  STRIKE_SUCCESS_QUADRUPED: 0.58, // 7 of 12 strikes hit non-flagging ground squirrels (Barbour & Clark 2012, FT)
  STRIKE_SUCCESS_FLAGGING: 0.2, // illustrative: 5 of 5 tail-flagging squirrels dodged (Barbour & Clark 2012, FT; n = 5, so not 0)
  ENCOUNTER_STRIKE_P: 0.317, // share of prey encounters in which an ambushing rattlesnake struck (Maag 2023, FT)
});

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const isPit = (sp) => PIT_VIPERS.includes(sp);

/** Probability that `prey` (species id) notices a coiled `snake` (species id) at `d` metres in `light` (0..1). Close range; pit vipers cryptic. */
export function detectSnake(prey, snake, d, light) {
  const lf = CONST.DETECT_LIGHT_FLOOR + (1 - CONST.DETECT_LIGHT_FLOOR) * clamp01(light);
  const cryp = isPit(snake) ? CONST.PIT_VIPER_CRYPSIS : 1;
  return clamp01(CONST.DETECT_BASE * Math.exp(-Math.max(0, d) / CONST.DETECT_RANGE_M) * lf * cryp);
}

/** What `senderSp` emits at `snakeSp`: channels (drum; flag; flag plus infrared only for a pit viper), the primary channel and a range. */
export function signalFor(senderSp, snakeSp) {
  if (DRUMMERS.includes(senderSp)) return { channels: [Channel.SEISMIC], channel: Channel.SEISMIC, rangeM: CONST.DRUM_RANGE_M };
  if (FLAGGERS.includes(senderSp)) {
    const channels = isPit(snakeSp) ? [Channel.FLAG, Channel.IR] : [Channel.FLAG];
    return { channels, channel: Channel.FLAG, rangeM: CONST.FLAG_RANGE_M };
  }
  return { channels: [], channel: null, rangeM: 0 };
}

/** One drumming bout: how long and how many foot strokes. `rng` is a () => [0,1) function. */
export function drumBout(rng) {
  const durationS = Math.max(1, CONST.DRUM_DURATION_MEAN_S + (rng() - 0.5) * 2 * CONST.DRUM_DURATION_SPREAD_S);
  return { durationS, footstrokes: Math.max(1, Math.round(durationS * CONST.DRUM_STROKES_PER_S)) };
}

/** How much of a drum reaches a receiver `dM` metres away, 0..1; burrow receivers are somewhat better coupled. */
export function seismicReach(dM, inBurrow) {
  const g = inBurrow ? CONST.BURROW_COUPLING : 1;
  return clamp01(g * Math.exp(-Math.max(0, dM) / CONST.SEISMIC_RANGE_M));
}

/** Hunger 0..1, rising with hours since the last meal. */
export const hungerAfter = (hoursSinceMeal) => 1 - Math.exp(-Math.max(0, hoursSinceMeal) / CONST.HUNGER_TAU_H);

/** The snake's reaction to the channels it received: {action: 'abandon'|'approach'|'stay', delayS}. Infrared counts only for pit vipers. */
export function snakeResponse(snakeSp, channels, hunger) {
  const ch = channels || [];
  const drum = ch.includes(Channel.SEISMIC), flag = ch.includes(Channel.FLAG), ir = ch.includes(Channel.IR) && isPit(snakeSp);
  if (isPit(snakeSp)) {
    if (ir) return { action: 'abandon', delayS: CONST.ABANDON_DELAY_IR_S };
    if (flag) return { action: 'abandon', delayS: CONST.ABANDON_DELAY_FLAG_S };
    if (drum) return hunger >= CONST.APPROACH_HUNGER ? { action: 'approach', delayS: CONST.APPROACH_DELAY_S } : { action: 'abandon', delayS: CONST.ABANDON_DELAY_DRUM_S };
    return { action: 'stay', delayS: 0 };
  }
  // Gopher snake (heat-blind): flag and drum only, weakly, and a hungry one is not put off.
  if ((drum || flag) && hunger < CONST.GOPHER_ABANDON_HUNGER) return { action: 'abandon', delayS: CONST.ABANDON_DELAY_GOPHER_S };
  return { action: 'stay', delayS: 0 };
}

/** Expected seconds an ambusher stays at a site before leaving; shorter once signalled, much shorter if sated. */
export function ambushGiveUpS(snakeSp, signalled, hunger) {
  const h = clamp01(hunger);
  const pit = isPit(snakeSp);
  const base = (pit ? CONST.AMBUSH_BASE_S : CONST.GOPHER_BASE_S) * (1 + CONST.AMBUSH_HUNGER_STAY * h);
  if (!signalled) return base;
  const f = pit ? CONST.SIGNALLED_FACTOR_SATED + (CONST.SIGNALLED_FACTOR_HUNGRY - CONST.SIGNALLED_FACTOR_SATED) * h : CONST.GOPHER_SIGNALLED_FACTOR;
  return base * f;
}

/** Probability a strike on `preySp` hits: bipedal kangaroo rats < pocket mice < other quadrupeds; a tail-flagging squirrel dodges best. */
export function strikeSuccessP(preySp, flagging = false) {
  if (flagging && FLAGGERS.includes(preySp)) return CONST.STRIKE_SUCCESS_FLAGGING;
  if (BIPEDAL.includes(preySp)) return CONST.STRIKE_SUCCESS_BIPEDAL;
  if (HETEROMYID_QUAD.includes(preySp)) return CONST.STRIKE_SUCCESS_HETEROMYID;
  return CONST.STRIKE_SUCCESS_QUADRUPED;
}

/** Does a strike on `preySp` succeed? `flagging` = the prey is a squirrel flagging at this snake (Barbour & Clark 2012). */
export function strikeOutcome(preySp, rng, flagging = false) {
  return rng() < strikeSuccessP(preySp, flagging);
}
