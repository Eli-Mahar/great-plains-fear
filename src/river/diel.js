// The river's day and night (RIVER-PLAN §5; modelled on src/reef/diel.js). A clock, a smooth light curve, who is active when, and the eagle's foraging
// peaks. Pure functions. Cited: eagle foraging peaks within 1 h of sunrise and a smaller one in the early afternoon (Mersmann 1989 [abs]).
// Walleye are nocturnal visual hunters, channel catfish and beaver are night and twilight animals (natural history [mem, check]). All hours illustrative.
import { ID } from './ids.js';

export const DIEL = Object.freeze({
  START_H: 9, // illustrative: a run starts mid-morning
  SUNRISE_H: 6, // illustrative: no date or latitude modelled
  SUNSET_H: 18,
  TWILIGHT_H: 0.75, // illustrative: light ramps from 0 to 1 across this many hours either side of sunrise and sunset
  EAGLE_AM_SIGMA_H: 0.6, // Mersmann 1989 [abs]: peak within 1 h of sunrise (width illustrative)
  EAGLE_PM_H: 13.5, // Mersmann 1989 [abs]: smaller early-afternoon peak (hour illustrative)
  EAGLE_PM_SIGMA_H: 1.5,
  EAGLE_PM_AMP: 0.45, // illustrative: the afternoon peak is smaller than the morning one
});

// Deliberately absent: bluntnose-minnow, gizzard-shad and white-sucker. No source was read for their daily rhythm, so no value is invented; activity() treats a
// species with no entry as always active.
export const ACTIVITY = Object.freeze({
  [ID.EMERALD_SHINER]: 'diurnal', [ID.SPOTFIN_SHINER]: 'diurnal', [ID.BLUEGILL]: 'diurnal', [ID.YELLOW_PERCH]: 'diurnal', [ID.JOHNNY_DARTER]: 'diurnal',
  [ID.EAGLE]: 'diurnal', [ID.OSPREY]: 'diurnal', [ID.HERON]: 'diurnal', [ID.CORMORANT]: 'diurnal', [ID.WOOD_DUCK]: 'diurnal', [ID.MAP_TURTLE]: 'diurnal',
  [ID.WALLEYE]: 'nocturnal', [ID.CHANNEL_CATFISH]: 'nocturnal', [ID.BEAVER]: 'crepuscular',
  [ID.PIKE]: 'cathemeral', [ID.BASS]: 'cathemeral', [ID.GAR]: 'cathemeral',
});

const wrap24 = (h) => ((h % 24) + 24) % 24;
const smooth = (x) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
const gauss = (d, s) => Math.exp(-(d * d) / (2 * s * s));
const wrapDiff = (h, c) => { let d = h - c; if (d > 12) d -= 24; if (d < -12) d += 24; return d; };

/** Hour of day (0-24) after `simS` seconds from a clock that started at `startH`. */
export const hourAt = (startH, simS) => wrap24(startH + simS / 3600);
/** Daylight 0..1 (0 night, 1 full day), smooth across twilight. */
export function light(hour) {
  const h = wrap24(hour), w = DIEL.TWILIGHT_H;
  const up = smooth((h - (DIEL.SUNRISE_H - w)) / (2 * w));
  const down = smooth(((DIEL.SUNSET_H + w) - h) / (2 * w));
  return Math.min(up, down);
}
/** Twilight weight 0..1: peaks at sunrise and sunset, 0 at midday and midnight. */
export function twilight(hour) {
  const h = wrap24(hour), w = DIEL.TWILIGHT_H * 1.5;
  return Math.max(gauss(wrapDiff(h, DIEL.SUNRISE_H), w), gauss(wrapDiff(h, DIEL.SUNSET_H), w));
}
/** 'day' | 'dusk' | 'night' | 'dawn' for display. */
export function phase(hour) {
  const h = wrap24(hour);
  if (Math.abs(wrapDiff(h, DIEL.SUNSET_H)) <= 1) return 'dusk';
  if (Math.abs(wrapDiff(h, DIEL.SUNRISE_H)) <= 1) return 'dawn';
  return light(h) > 0.5 ? 'day' : 'night';
}
/** Bald eagle foraging tendency 0..1: peak within an hour of sunrise, smaller early-afternoon peak, little at night (Mersmann 1989 [abs]). */
export function eagleForaging(hour) {
  const h = wrap24(hour);
  const am = gauss(wrapDiff(h, DIEL.SUNRISE_H + 0.5), DIEL.EAGLE_AM_SIGMA_H);
  const pm = DIEL.EAGLE_PM_AMP * gauss(wrapDiff(h, DIEL.EAGLE_PM_H), DIEL.EAGLE_PM_SIGMA_H);
  const base = 0.2 * light(h);
  return Math.min(1, base + 0.8 * am + pm * light(h));
}
/** Activity 0..1 of a species at an hour. Unlisted ids are always 1. */
export function activity(speciesId, hour) {
  if (speciesId === ID.EAGLE) return eagleForaging(hour);
  const L = light(hour), tw = twilight(hour);
  switch (ACTIVITY[speciesId]) {
    case 'diurnal': return 0.05 + 0.95 * L;
    case 'nocturnal': return 0.15 + 0.6 * (1 - L) + 0.25 * tw;
    case 'crepuscular': return Math.min(1, 0.2 + 0.8 * tw + 0.3 * (1 - L));
    case 'cathemeral': return 0.7 + 0.1 * (L - 0.5);
    default: return 1;
  }
}
