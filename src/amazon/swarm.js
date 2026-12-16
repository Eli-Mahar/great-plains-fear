// Amazon biome: the army-ant raid front as a moving food patch (docs/AMAZON-PLAN.md section 12, mechanic 3). Pure ES module, no DOM, no sim imports.
// Willson 2004 (Ornithol Monogr 55; abstract): obligate followers use swarms, which shrink their home ranges; white-chinned woodcreeper also uses peccary
// herds as beaters. Driver 2018 (abstract): a collared forest-falcon attended a raid. All magnitudes below are illustrative.
import { ID, ANT_FOLLOWERS } from './ids.js';
import { mulberry32 } from '../contracts.js';

export const SWARM = Object.freeze({
  SPEED_M_PER_MIN: 3, // illustrative: "a few m/min", faster than a real raid so the front visibly moves in a 15-min run
  HEADING_WOBBLE_RAD_PER_S: 0.004, // illustrative: seeded random turn rate (rad / sqrt(s)) so the raid meanders
  FRONT_HALF_WIDTH_M: 8, // illustrative: lateral half width of the front
  AHEAD_SIGMA_M: 4, // illustrative: food falls off quickly ahead of the front
  BEHIND_SIGMA_M: 9, // illustrative: flushed arthropods trail behind the front
  LATERAL_SIGMA_M: 7, // illustrative
  FOOD_MAX: 1, // illustrative: arthropod flushing bonus at the front (adds to the baseline food density)
  ATTRACT_RANGE_M: 60, // illustrative: distance scale of the follower's attraction
  FALCON_RADIUS_M: 12, // illustrative: the forest-falcon hunts within this of the front (Driver 2018, direction only)
  HERD_RADIUS_M: 15, // illustrative: peccary herd beating radius
  HERD_FOOD_MAX: 0.6, // illustrative: a herd beats fewer arthropods than a swarm
});
/** Attraction weight per follower species: the obligate antbird strong, the woodcreeper moderate (Willson 2004: obligate vs selective use). Illustrative magnitudes. */
export const FOLLOW_WEIGHT = Object.freeze({ [ID.ANTBIRD]: 1.0, [ID.WOODCREEPER]: 0.5 });
/** Weight for herd following: only the woodcreeper (Willson 2004 abstract: peccary herds as beaters for D. merula). */
export const HERD_WEIGHT = Object.freeze({ [ID.WOODCREEPER]: 0.7 });

/** Arthropod food bonus around a peccary herd centroid (a second moving beater). */
export function peccaryBeaterBonus(herdCentroid, x, y) {
  const d = Math.hypot(x - herdCentroid.x, y - herdCentroid.y);
  return SWARM.HERD_FOOD_MAX * Math.exp(-((d / SWARM.HERD_RADIUS_M) ** 2));
}

/** Attraction (0-1) of a follower to a peccary herd; peaks at the herd, woodcreeper only. */
export function herdAttraction(speciesId, herdCentroid, x, y) {
  const w = HERD_WEIGHT[speciesId] || 0;
  return w * Math.exp(-Math.hypot(x - herdCentroid.x, y - herdCentroid.y) / SWARM.ATTRACT_RANGE_M);
}

/**
 * An army-ant raid. Give start {x,y} and heading (radians), or path [{x,y}, ...] to follow at the swarm speed. Deterministic for a seed.
 */
export function createSwarm({ start = { x: 0, y: 0 }, heading = 0, path = null, seed = 1, speedMPerMin = SWARM.SPEED_M_PER_MIN } = {}) {
  const rng = mulberry32(seed);
  const s = { x: path && path.length ? path[0].x : start.x, y: path && path.length ? path[0].y : start.y, heading, leg: 1, age: 0, travelled: 0 };
  const speed = speedMPerMin / 60;
  const gauss = () => { const u = Math.max(rng(), 1e-9), v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const frame = (x, y) => { // metres ahead of (a) and left of (l) the front, in the swarm's heading
    const dx = x - s.x, dy = y - s.y, c = Math.cos(s.heading), n = Math.sin(s.heading);
    return { a: dx * c + dy * n, l: -dx * n + dy * c };
  };
  const foodBonusAt = (x, y) => {
    const { a, l } = frame(x, y);
    const sa = a >= 0 ? SWARM.AHEAD_SIGMA_M : SWARM.BEHIND_SIGMA_M;
    return SWARM.FOOD_MAX * Math.exp(-((a / sa) ** 2)) * Math.exp(-((l / SWARM.LATERAL_SIGMA_M) ** 2));
  };
  const swarm = {
    get x() { return s.x; }, get y() { return s.y; }, get heading() { return s.heading; }, get age() { return s.age; }, get travelled() { return s.travelled; },
    step(dt) {
      s.age += dt;
      if (path && path.length > 1) {
        let move = speed * dt;
        while (move > 0 && s.leg < path.length) {
          const t = path[s.leg], d = Math.hypot(t.x - s.x, t.y - s.y);
          s.heading = Math.atan2(t.y - s.y, t.x - s.x);
          if (d <= move) { s.x = t.x; s.y = t.y; move -= d; s.travelled += d; s.leg++; } else { s.x += Math.cos(s.heading) * move; s.y += Math.sin(s.heading) * move; s.travelled += move; move = 0; }
        }
        return;
      }
      s.heading += SWARM.HEADING_WOBBLE_RAD_PER_S * Math.sqrt(dt) * gauss();
      s.x += Math.cos(s.heading) * speed * dt; s.y += Math.sin(s.heading) * speed * dt; s.travelled += speed * dt;
    },
    /** Front as a point, radius and a 4-corner polygon (width 2 x FRONT_HALF_WIDTH_M, depth AHEAD+BEHIND sigma). */
    front() {
      const c = Math.cos(s.heading), n = Math.sin(s.heading), w = SWARM.FRONT_HALF_WIDTH_M, ah = SWARM.AHEAD_SIGMA_M, bh = SWARM.BEHIND_SIGMA_M;
      const P = (a, l) => ({ x: s.x + a * c - l * n, y: s.y + a * n + l * c });
      return { x: s.x, y: s.y, radius: w, polygon: [P(ah, -w), P(ah, w), P(-bh, w), P(-bh, -w)] };
    },
    /** Arthropod flushing bonus at a point, peaking at the front and trailing behind it. */
    foodBonusAt,
    /** Attraction (0-1) of a species to the front: obligate antbird strong, woodcreeper moderate, others 0; peaks at the front. Optional herds [{x,y}] add the woodcreeper's peccary pull (max of the two). */
    attractionAt(speciesId, x, y, { herds = [] } = {}) {
      let v = 0;
      if (ANT_FOLLOWERS.includes(speciesId)) v = (FOLLOW_WEIGHT[speciesId] || 0) * Math.exp(-Math.hypot(x - s.x, y - s.y) / SWARM.ATTRACT_RANGE_M);
      for (const h of herds) v = Math.max(v, herdAttraction(speciesId, h, x, y));
      return v;
    },
    /** Forest-falcon hunting hotspot at the front: point, radius and intensity (0-1) at (x, y); the ambush site is the swarm front (Driver 2018, direction only). */
    falconHotspot: () => ({ x: s.x, y: s.y, radius: SWARM.FALCON_RADIUS_M }),
    falconIntensityAt: (x, y) => Math.exp(-((Math.hypot(x - s.x, y - s.y) / SWARM.FALCON_RADIUS_M) ** 2)),
  };
  return swarm;
}
