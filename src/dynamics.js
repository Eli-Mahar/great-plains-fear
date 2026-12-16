// Great Plains Fear Model: optional ecosystem-dynamics layer. Pure JS, no DOM, node-testable.
//
// WHAT THIS IS: a labelled WHAT-IF ILLUSTRATION, off by default. It lets a viewer watch what would happen if fear changed
// where grazers feed (grass left standing where animals are scared), if predators learned where prey are alert, and if
// kills, starvation and births changed the head-counts. It is NOT a cascade claim: the field evidence for fear-driven
// vegetation cascades is weak (RESEARCH §7; Kauffman et al. 2010, Hobbs et al. 2024), and nothing here is calibrated.
// Every number below is either a sourced functional form with illustrative coefficients, or tagged `illustrative`.
// sim.js owns the state machine; this file holds the frozen constant table and the pure helpers it calls.
// Citations marked [from memory, check] must be verified before they are quoted anywhere (RESEARCH §11 / §12 style).

export const DYN = Object.freeze({
  // ----- grass biomass grid -----
  CELL_M: 20, // illustrative: coarse vegetation cell size
  START_BIOMASS: 0.85, // illustrative: start fraction of carrying capacity on land cells
  CELL_CAP_KG: 40, // illustrative: standing forage dry matter a full 20 m cell holds (0.1 kg/m2 x 400 m2)
  // Logistic regrowth dB/dt = r (B + seed) (1 - B), r per day. Logistic form is the standard single-patch growth model;
  // the rate is illustrative. The seed term (roots, seed bank) lets a fully bare cell recover.
  REGROW_R_PER_DAY: 0.05, // illustrative
  REGROW_SEED: 0.01, // illustrative
  // A 20 min run is far shorter than a grass season, so grazing and regrowth are both sped up by one common factor, which keeps
  // their ratio realistic. One sim second stands for this many seconds of ecological time. Illustrative.
  TIME_COMPRESSION: 600, // illustrative
  // Forage intake (kg dry matter per day) = K x mass^0.75. The mass^0.75 form is Kleiber (1932) metabolic scaling [from memory,
  // check]; the coefficient 0.1 is illustrative (it gives a 600 kg bison about 12 kg/day, roughly 2% of body mass).
  INTAKE_KG_DAY_COEF: 0.1, // illustrative
  INTAKE_EXP: 0.75, // Kleiber 1932 (form sourced, coefficient illustrative)
  VEG_STEP_S: 1, // illustrative: regrowth and fear bookkeeping tick, sim seconds
  // Hunger falls faster on lush ground, slower on bare ground (the fear-hunger trade-off of ecology.js ECO.HUNGER_*).
  LUSH_HUNGER_BARE: 0.2, // illustrative: hunger recovery multiplier on a bare cell
  LUSH_HUNGER_FULL: 1.5, // illustrative: hunger recovery multiplier on a full cell
  // "High-fear" ground for vegSummary: per-cell moving mean of the fear of animals standing there.
  FEAR_EMA_TAU_S: 300, // illustrative: time constant of the fear memory (the landscape of fear fades)
  ALARM_DEPOSIT: 0.3, // illustrative: risk added to the fear memory at an alarm call
  HUNT_DEPOSIT: 0.02, // illustrative: risk added per second around a hunting predator
  FEAR_SPREAD_M: 40, // illustrative: spread of one deposit
  GRAZER_MIN_KG: 0, // illustrative: only grazers at least this heavy draw on the grass grid (0 = every non-predator with a feeding bout)
  RANGE_CELLS: 1, // illustrative: vegSummary compares cells within this many cells of where grazers fed
  HIGH_FEAR: 0.1, // illustrative: a cell at or above this smoothed fear counts as high-fear ground
  // Grazers lean their wander toward lush, low-fear ground and away from remembered fear (behaviourally mediated cascade; Laundre et al. 2010
  // landscape of fear [from memory, check]). All values illustrative.
  PATCH_FEAR_K: 1, // illustrative: feeding in a patch is cut by this x remembered fear (patch-use / giving-up-density idea, Brown 1988 [from memory, check])
  SEEK_HEADINGS: 8, // illustrative
  SEEK_DIST_M: 30, // illustrative
  SEEK_FEAR_K: 6, // illustrative: score = biomass - k x remembered fear
  SEEK_WEIGHT: 1.5, // illustrative: weight of the unit-scaled bias against the unit wander vector
  // ----- predators adapt to prey fear -----
  // Shell-game and landscape-of-fear ideas: Mitchell & Lima 2002; Laundre et al. 2010 [from memory, check]. Direction only.
  FEAR_WEIGHT: 0.7, // illustrative: a prey at fear 1 is this much less attractive to a hunter than a calm one
  EYES_EXP: 1, // illustrative: target weight is divided by manyEyes(n)^this (Pulliam 1973 many-eyes, ecology.js ECO.MANY_EYES_K)
  MEMORY_MAX: 16, // illustrative: alarm locations a predator remembers
  MEMORY_TAU_S: 300, // illustrative: a remembered alarm fades with this time constant
  MEMORY_R_M: 80, // illustrative: a remembered alarm discourages hunting within about this distance
  MEMORY_AVOID: 0.8, // illustrative: strongest discount on a target standing on a freshly alarmed spot
  MEMORY_NOTICE_R_M: 250, // illustrative: a predator notices an alarm call within this
  MULT_FLOOR: 0.05, // illustrative: the target multiplier never drops below this (the weight stays positive)
  // ----- population cycles -----
  POP_CAP_X: 2, // spec: no species grows past this multiple of its starting count
  POP_SAMPLE_S: 10, // spec: population series sampled every 10 sim s
  BIRTH_CHECK_S: 5, // illustrative: births are rolled this often
  // Per-capita birth rate = BIRTH_RATE_REF_PER_S x mass^-0.25 x local biomass. The -1/4 mass exponent is the usual
  // metabolic-theory rate scaling (Brown et al. 2004) [from memory, check]; the reference rate is illustrative.
  BIRTH_RATE_REF_PER_S: 1 / 3600, // illustrative: at 1 kg and a full cell
  BIRTH_EXP: -0.25, // Brown et al. 2004 (form sourced, coefficient illustrative)
  BIRTH_MIN_M: 2, BIRTH_MAX_M: 8, // illustrative: a newborn appears this far from a living conspecific
  BIRTH_TRIES: 6, // illustrative
  // A predator that goes this long without a kill dies: base x mass^0.25 (life-history timescales scale as M^0.25; Calder 1984) [from memory, check].
  STARVE_BASE_S: 1200, // illustrative
  STARVE_EXP: 0.25, // Calder 1984 (form sourced, coefficient illustrative)
  KILLS_TO_BREED: 3, // illustrative: a predator that has made this many kills since it last bred produces a young one
  MIN_ALIVE: 1, // illustrative: the last living member of a species is never killed or starved (stands in for immigration), so the species set stays fixed
  SECONDS_PER_DAY: 86400,
});

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const isNum = (v) => Number.isFinite(v);

/** A predator is any species that endangers some other species (D row has a positive entry); the same rule as species.js THREATS. */
export function isPredator(D, id) {
  const row = D && D[id];
  if (!row) return false;
  for (const k of Object.keys(row)) if (k !== id && row[k] > 0) return true;
  return false;
}

/** A grazer: has a feeding-bout entry (it stops to feed) and is not a predator. */
export function isGrazer(D, BOUT, id) {
  return !!BOUT[id] && !isPredator(D, id);
}

/** Logistic regrowth of one cell over `dtS` sim seconds (time-compressed). Result in [0, 1]. */
export function regrowthStep(b, dtS) {
  const B = clamp01(isNum(b) ? b : 0);
  const r = (DYN.REGROW_R_PER_DAY * DYN.TIME_COMPRESSION) / DYN.SECONDS_PER_DAY;
  const x = Math.max(0, dtS) * r;
  return clamp01(B + x * (B + DYN.REGROW_SEED) * (1 - B));
}

/** Forage eaten (kg dry matter) by an animal of `massKg` in `dtS` sim seconds at foraging rate `rate` in [0, 1] (fear, vigilance already applied). */
export function intakeKg(massKg, rate, dtS) {
  if (!(massKg > 0) || !(dtS > 0)) return 0;
  const perDay = DYN.INTAKE_KG_DAY_COEF * Math.pow(massKg, DYN.INTAKE_EXP);
  return (perDay * DYN.TIME_COMPRESSION * clamp01(isNum(rate) ? rate : 0) * dtS) / DYN.SECONDS_PER_DAY;
}

/** Biomass left in a cell after removing `kg` of forage. Never below 0 (cannot eat more than is there). */
export function depleteCell(b, kg) {
  const B = clamp01(isNum(b) ? b : 0);
  return clamp01(B - Math.max(0, kg) / DYN.CELL_CAP_KG);
}

/** Hunger-recovery multiplier for a grazer standing on a cell of biomass `b`: slower on bare ground, faster on lush ground. */
export function lushFactor(b) {
  const B = clamp01(isNum(b) ? b : 0);
  return DYN.LUSH_HUNGER_BARE + (DYN.LUSH_HUNGER_FULL - DYN.LUSH_HUNGER_BARE) * B;
}

/** Append an alarm location to a bounded predator memory (oldest dropped). */
export function pushAlarmMemory(mem, x, y, t) {
  mem.push({ x, y, t });
  if (mem.length > DYN.MEMORY_MAX) mem.splice(0, mem.length - DYN.MEMORY_MAX);
  return mem;
}

/** How strongly the remembered alarms discourage hunting at (x, y) at time `now`: 0 (none) to 1. Distance and age both fade it. */
export function memoryAvoidance(mem, x, y, now) {
  let s = 0;
  for (const e of mem) {
    const age = Math.max(0, now - e.t);
    s += Math.exp(-Math.hypot(x - e.x, y - e.y) / DYN.MEMORY_R_M) * Math.exp(-age / DYN.MEMORY_TAU_S);
  }
  return clamp01(s);
}

/**
 * Multiplier a hunting predator applies on top of ecology.js targetWeight (the existing weight is kept and multiplied).
 * Less attractive: a prey that is scared now (fear), a prey in a big group (many eyes: manyEyes(n) from ecology.js is passed in as `eyes`),
 * and a prey standing near where alarms were recently raised (decaying memory). Always in [MULT_FLOOR, 1].
 * @param {{fear:number, eyes:number, mem:{x:number,y:number,t:number}[], x:number, y:number, now:number}} o
 */
export function huntMultiplier(o) {
  const fear = clamp01(isNum(o.fear) ? o.fear : 0);
  const eyes = Math.max(1, isNum(o.eyes) ? o.eyes : 1);
  const m = (1 - DYN.FEAR_WEIGHT * fear) / Math.pow(eyes, DYN.EYES_EXP) * (1 - DYN.MEMORY_AVOID * memoryAvoidance(o.mem || [], o.x, o.y, o.now));
  return Math.max(DYN.MULT_FLOOR, Math.min(1, m));
}

/** Per-second, per-animal birth rate of a prey animal of `massKg` on a cell of biomass `b` (0 on bare ground). */
export function birthRate(massKg, b) {
  if (!(massKg > 0)) return 0;
  return DYN.BIRTH_RATE_REF_PER_S * Math.pow(massKg, DYN.BIRTH_EXP) * clamp01(isNum(b) ? b : 0);
}

/** Seconds a predator of `massKg` can go without a kill before it starves. */
export function starveS(massKg) {
  return DYN.STARVE_BASE_S * Math.pow(Math.max(1e-3, massKg), DYN.STARVE_EXP);
}

/** Population ceiling for a species that started with `initial` animals. */
export function popCap(initial) {
  return Math.max(1, Math.floor(initial * DYN.POP_CAP_X));
}

/** Mean biomass over the cells where `pick(i)` is true (null when none). */
export function meanWhere(data, pick) {
  let s = 0, n = 0;
  for (let i = 0; i < data.length; i++) if (pick(i)) { s += data[i]; n++; }
  return { mean: n ? s / n : null, cells: n };
}

/** Unit-scale steering bias from scores sampled on `n` equally spaced headings (starting at angle 0): sum of (score - mean) x direction, scaled to length <= 1. */
export function seekVector(scores) {
  const n = scores.length;
  if (!n) return { x: 0, y: 0 };
  let mean = 0;
  for (const v of scores) mean += v;
  mean /= n;
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI; x += (scores[i] - mean) * Math.cos(a); y += (scores[i] - mean) * Math.sin(a); }
  const l = Math.hypot(x, y);
  if (!(l > 1e-9)) return { x: 0, y: 0 };
  const m = Math.min(1, l * 2 / n * 4); // a clear gradient saturates; a flat field gives nothing
  return { x: (x / l) * m, y: (y / l) * m };
}

// ---------- Arboreal food layer (Amazon biome only; sim.js gates it behind ARBOREAL, so plains, savanna and reef never read it) ----------
// A grid of arthropod availability (0-1). Flock birds and tamarins that are feeding take it down where they stand; it recovers toward 1 on
// its own, and foragers lean toward richer neighbouring cells and move on from poor ones, as plains grazers do with grass. The numbers are
// illustrative: no arthropod density, depletion or recovery rate was read (RESEARCH §16.7). What is sourced is the direction: insects are
// the main food of these birds and insect foraging took 45% of the time of a saddle-back tamarin population (RESEARCH §16.7).
export const ARTH = Object.freeze({
  CELL_M: 10, // illustrative: patch size, about the radius a flock of six stays within (FLOCK.cohesionM 15)
  START: 0.9, // illustrative: availability at the start of a run
  DEPLETE_S: 30, // illustrative: seconds one feeding forager needs to take a full cell to empty
  RECOVER_TAU_S: 400, // illustrative: a depleted cell closes 63% of its gap to full in this long (sim seconds; the run is time-compressed)
  SEEK_HEADINGS: 8, // illustrative
  SEEK_DIST_M: 12, // illustrative: how far ahead a forager samples
  SEEK_WEIGHT: 1.2, // illustrative: weight of the unit-scaled bias against the unit wander vector
  GIVE_UP: 0.35, // illustrative: a flock moves its waypoint on when the cell it works falls below this
  GIVE_UP_MIN_S: 20, // illustrative: ...but not sooner than this after arriving
  WP_CANDIDATES: 3, // illustrative: a sentinel's next waypoint is the richest of this many random spots
  LUSH_BARE: 0.3, // illustrative: hunger recovery multiplier on an empty cell
  LUSH_FULL: 1.3, // illustrative: ...and on a full one
});

/** Availability of a cell after `dtS` seconds of recovery from `b`. Closed form, so a cell is only touched when read. */
export function arthRecover(b, dtS) {
  const B = clamp01(isNum(b) ? b : 0);
  return 1 - (1 - B) * Math.exp(-Math.max(0, dtS) / ARTH.RECOVER_TAU_S);
}
/** Availability left after one forager of eating weight `w` feeds for `dtS` seconds on a cell at `b`. */
export function arthEat(b, w, dtS) {
  return clamp01((isNum(b) ? b : 0) - (Math.max(0, w) * Math.max(0, dtS)) / ARTH.DEPLETE_S);
}
/** Hunger-recovery multiplier on a cell at availability `b`. */
export function arthLush(b) {
  const B = clamp01(isNum(b) ? b : 0);
  return ARTH.LUSH_BARE + (ARTH.LUSH_FULL - ARTH.LUSH_BARE) * B;
}

/** The grid: recovery is applied lazily when a cell is read (get) or fed on (eat), so an idle cell costs nothing. */
export function createArthGrid(frameMin, frameMax) {
  const cell = ARTH.CELL_M, n = Math.ceil((frameMax - frameMin) / cell);
  const data = new Float32Array(n * n), stamp = new Float32Array(n * n);
  const idx = (x, y) => {
    const i = Math.min(n - 1, Math.max(0, Math.floor((x - frameMin) / cell))), j = Math.min(n - 1, Math.max(0, Math.floor((y - frameMin) / cell)));
    return j * n + i;
  };
  const api = {
    cell, n,
    reset() { data.fill(ARTH.START); stamp.fill(0); },
    /** Availability at (x, y) at time `now`. */
    get(x, y, now) { const k = idx(x, y); return arthRecover(data[k], now - stamp[k]); },
    /** One forager of weight w feeds on the cell at (x, y) for dt; returns the availability it found (before eating). */
    eat(x, y, w, dt, now) {
      const k = idx(x, y), b = arthRecover(data[k], now - stamp[k]);
      data[k] = arthEat(b, w, dt); stamp[k] = now;
      return b;
    },
    /** Mean availability over the whole grid at `now`. */
    mean(now) { let s = 0; for (let k = 0; k < data.length; k++) s += arthRecover(data[k], now - stamp[k]); return s / data.length; },
  };
  api.reset();
  return api;
}
