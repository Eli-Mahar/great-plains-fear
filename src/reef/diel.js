// Reef day and night (added 1.8.0). A clock, the dusk changeover, who is active when, and the French grunt dusk migration.
// Pure functions; sim.js applies them. Every value is illustrative unless RESEARCH §14 is cited.

export const DIEL = Object.freeze({
  START_H: 10, // illustrative: the clock a run starts at (mid-morning), so a short run is all daytime
  SUNRISE_H: 6, // illustrative: Caribbean sunrise and sunset are near 6 and 18 all year (tropical latitude); no site is modelled
  SUNSET_H: 18,
  CHANGEOVER_MIN: 20, // illustrative: the dusk "quiet period" when day fish have sheltered and night fish have not yet come out
  GRUNT_MIGRATE_MIN: [15, 25], // RESEARCH §14: grunts leave 15 min (medium juveniles) to 25 min (large) after sunset (Helfman et al. 1982)
  GRUNT_RETURN_MIN: [-35, -15], // illustrative: back over the reef before sunrise
  GRUNT_ROUTE_M: [100, 300], // RESEARCH §14: migration routes of 100-300 m (Ogden et al. 1977)
  ARRIVE_M: 15, // illustrative: a migrating school counts as arrived, and forages, within this of its spot
});

/**
 * Activity class per species. 'day': active from sunrise to the dusk changeover, sheltering at night. 'night': the reverse.
 * Unlisted ids are active at any hour. Direction from FishBase natural history (RESEARCH §14): squirrelfish, nurse shark, spiny
 * lobster and moray are nocturnal; damselfish, chromis, wrasse, tang, parrotfish, jawfish, goby and trumpetfish feed by day. French grunts rest over the reef by day and feed on the seagrass at night: they migrate instead (gruntSide).
 */
export const ACTIVITY = Object.freeze({
  'bicolor-damselfish': 'day', 'blue-chromis': 'day', 'bluehead-wrasse': 'day', 'blue-tang': 'day', 'stoplight-parrotfish': 'day',
  'yellowhead-jawfish': 'day', 'sharknose-goby': 'day', trumpetfish: 'day',
  'longspine-squirrelfish': 'night', 'nurse-shark': 'night', 'caribbean-spiny-lobster': 'night', 'green-moray': 'night',
  // 1.9.0: green moray nocturnal (morays typically feed at night, Sears et al. 2016); bar jack and barracuda unlisted (no source puts them
  // off at night). Nurse shark nocturnality is a hypothesis: no telemetry found, and a daytime kill is on record (Sears et al. 2016).
});

const wrap24 = (h) => ((h % 24) + 24) % 24;
const wrapMin = (d) => (d > 720 ? d - 1440 : d < -720 ? d + 1440 : d);
/** Hour of day (0-24) after `simS` seconds from a clock that started at `startH`. */
export const hourAt = (startH, simS) => wrap24(startH + simS / 3600);
/** Minutes after sunset, in -720..720 (negative before sunset). */
export const minAfterSunset = (h) => wrapMin((h - DIEL.SUNSET_H) * 60);
/** Minutes after sunrise, in -720..720. */
export const minAfterSunrise = (h) => wrapMin((h - DIEL.SUNRISE_H) * 60);
/** True in the day-fish window: from sunrise to the dusk changeover. */
export const isDayWindow = (h) => minAfterSunrise(h) >= 0 && minAfterSunset(h) < DIEL.CHANGEOVER_MIN;
/** Phase for display: 'day' | 'dusk' | 'night' | 'dawn'. */
export function phase(h) {
  const s = minAfterSunset(h), r = minAfterSunrise(h);
  if (s >= -30 && s < 60) return 'dusk';
  if (r >= -45 && r < 15) return 'dawn';
  return isDayWindow(h) ? 'day' : 'night';
}
/** Whether a species is active (not sheltering) at hour h. */
export function active(speciesId, h) {
  const k = ACTIVITY[speciesId];
  if (k === 'day') return isDayWindow(h);
  if (k === 'night') return !isDayWindow(h);
  return true;
}

/** A deterministic 0-1 value from a string (no rng draw, so the clock does not shift any other random sequence). */
export function hash01(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 100000) / 100000;
}

/**
 * Where a French grunt school should be at hour h: 'night' (out on the seagrass) or 'day' (over its reef). `key` names the school
 * (its day home rounded to 20 m), so a school shares its timing. Leaves 15-25 min after sunset, returns 15-35 min before sunrise.
 */
export function gruntSide(key, h) {
  const u = hash01(key);
  const out = DIEL.GRUNT_MIGRATE_MIN[0] + u * (DIEL.GRUNT_MIGRATE_MIN[1] - DIEL.GRUNT_MIGRATE_MIN[0]);
  const back = DIEL.GRUNT_RETURN_MIN[0] + u * (DIEL.GRUNT_RETURN_MIN[1] - DIEL.GRUNT_RETURN_MIN[0]);
  const s = minAfterSunset(h), r = minAfterSunrise(h);
  // Night side: from `out` minutes after sunset until `back` minutes before sunrise (that window wraps midnight).
  const afterOut = s >= out; // s runs -720..720 around sunset; after midnight it is still positive until 06:00 (sunset + 12 h)
  const beforeBack = r < back; // r is negative from 18:00 to 06:00
  return afterOut && beforeBack ? 'night' : 'day';
}

/** The night feeding spot for a school whose day home is (x, y): 100-300 m out, heading down the apron (-y) within +/-0.6 rad. */
export function gruntNightSpot(key, x, y) {
  const u = hash01(key + '#r'), v = hash01(key + '#a');
  const d = DIEL.GRUNT_ROUTE_M[0] + u * (DIEL.GRUNT_ROUTE_M[1] - DIEL.GRUNT_ROUTE_M[0]);
  const ang = -Math.PI / 2 + (v - 0.5) * 1.2;
  return { x: x + Math.cos(ang) * d, y: y + Math.sin(ang) * d };
}
