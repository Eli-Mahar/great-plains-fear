// Shared diel clock for the plains and the savanna (PLN-2). Pure. The sun-and-moon arithmetic is copied from src/desert/clock.js (that file is
// untouched); the species-to-period tables are new. Used by src/sim.js only when the sim option `clock` is true (setClock(true)), so a run with it
// off never calls this file and every seeded run is hash-identical to a build without it.
//
// Evidence and depth (docs/swarm/BUILDOUT-PLAN.md PLN-2, docs/swarm/plains-savanna.md section 2 item 2; draft docs/research-drafts/PLN-2.md):
//   Coyote night floor 0.6: Ellington, Muntz & Gehrt 2020 (Oecologia 194:87, Nova Scotia, 15 GPS coyotes), FULL TEXT, read for the desert (src/desert/clock.js).
//     Not encamped 0.75 in crepuscular periods, 0.64 at night, so night is about 85% of twilight; 0.6 is rounded down. A temperate-forest analogue:
//     transfer to the plains is a caveat. This is the only cited number in the file.
//   Direction only, ABSTRACT only (not upgraded): Valeix et al. 2009, Behav Ecol Sociobiol 63:1483, doi:10.1007/s00265-009-0760-3 (DOI from a search result,
//     not confirmed at the publisher): prey avoided waterholes at the dangerous hours, buffalo most. No hour-by-hour number is taken from it.
//   Secondary only: two black-footed ferrets at Meeteetse mainly nocturnal, peak 0100-0359 (USGS record); coyote-badger daily overlap 81% (camera traps,
//     USGS 70255993). Swift fox, badger and prairie-dog diel data were not found. Every other period, floor and width below is therefore `illustrative`
//     natural history, not a measurement.
// Only behaviour changes with the hour. There is no 3-D or 2-D lighting here (Eli list 5).
import { PERIOD as SAV_PERIOD } from './savanna/tables.js';

export const Period = Object.freeze({ DIURNAL: 'diurnal', CREPUSCULAR: 'crepuscular', NOCTURNAL: 'nocturnal' });
const { DIURNAL: D, CREPUSCULAR: C, NOCTURNAL: N } = Period; // the savanna rows use the same strings (src/savanna/tables.js)

export const DIEL = Object.freeze({
  SUNRISE_H: 6, // illustrative: no date or latitude modelled (as desert/clock.js)
  SUNSET_H: 19, // illustrative
  TWILIGHT_H: 0.8, // illustrative: sun light ramps 0..1 across this many hours either side of sunrise and sunset
  MOON_MAX: 0.3, // illustrative: a full moon is this bright relative to day (readout only; no species here is moon-shy)
  MOON_ALT_RAMP: 0.15, // illustrative
  MOON_PHASE: 0.5, // illustrative: full moon, so the night readout is not black
  NIGHT_FLOOR: 0.04, // illustrative: a diurnal species' activity at night
  DAY_FLOOR: 0.04, // illustrative: a nocturnal species' activity by day
  CREP_FLOOR: 0.12, // illustrative: a crepuscular species' activity away from twilight
  CREP_FLOOR_COYOTE: 0.6, // Ellington 2020 full text (header): night about 85% of the twilight level, rounded down to 0.6. Transfer to the plains is a caveat
  CREP_WIDTH_H: 1.2, // illustrative: width of the twilight peak
  BOUT_S: 300, // illustrative: an animal's rest-or-active draw is renewed every five minutes of sim time
});

/** Period by species id. Plains rows here; savanna rows in src/savanna/tables.js. A species with no row is unaffected by the clock (activity 1).
 *  Every row is `illustrative` natural history unless it says otherwise; the clock changes behaviour only, never a species' sensitivity. */
export const PLAINS_PERIOD = Object.freeze({
  'black-tailed-prairie-dog': D, // illustrative: a diurnal colony animal
  'thirteen-lined-ground-squirrel': D, // illustrative
  'western-meadowlark': D, 'grasshopper-sparrow': D, 'horned-lark': D, 'mountain-plover': D, // illustrative: larks and plovers, diurnal
  'loggerhead-shrike': D, // illustrative
  'golden-eagle': D, 'ferruginous-hawk': D, 'red-tailed-hawk': D, 'northern-harrier': D, 'prairie-falcon': D, // illustrative: diurnal raptors
  'burrowing-owl': C, // illustrative
  coyote: C, // crepuscular; floor 0.6 from Ellington 2020 (full text), see CREP_FLOOR_COYOTE
  'swift-fox': N, // illustrative: no swift fox diel data found
  'american-badger': N, // illustrative: only the coyote-badger overlap of 81% (USGS, secondary) bears on it
  'black-footed-ferret': N, // illustrative; two Meeteetse ferrets mainly nocturnal, peak 0100-0359 (USGS, secondary)
  'prairie-rattlesnake': C, // illustrative
  // pronghorn and bison: no row (active through the day and night in this model)
});

export const PERIOD = Object.freeze({ ...PLAINS_PERIOD, ...SAV_PERIOD });

const wrap24 = (h) => ((h % 24) + 24) % 24;
const smooth = (x) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
const wrapDiff = (h, c) => { let d = wrap24(h) - c; if (d > 12) d -= 24; if (d < -12) d += 24; return d; };

/** Sunlight 0..1, smooth across twilight (desert/clock.js arithmetic). */
export function sunLight(hour) {
  const h = wrap24(hour), w = DIEL.TWILIGHT_H;
  return Math.min(smooth((h - (DIEL.SUNRISE_H - w)) / (2 * w)), smooth((DIEL.SUNSET_H + w - h) / (2 * w)));
}
/** Moonlight 0..1 before MOON_MAX. Phase 0 new, 0.5 full (desert/clock.js arithmetic). */
export function moonLight(hour, phase = DIEL.MOON_PHASE) {
  const illum = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  const alt = Math.cos((2 * Math.PI * wrapDiff(hour, wrap24(12 + 24 * phase))) / 24);
  return illum * smooth(alt / DIEL.MOON_ALT_RAMP);
}
/** Total light 0..1. */
export function light(hour, phase = DIEL.MOON_PHASE) { const s = sunLight(hour); return s + (1 - s) * DIEL.MOON_MAX * moonLight(hour, phase); }

/** 'day' | 'dusk' | 'night' | 'dawn' for the readout. */
export function phaseOf(hour) {
  const h = wrap24(hour), w = DIEL.TWILIGHT_H;
  if (Math.abs(wrapDiff(h, DIEL.SUNRISE_H)) <= w) return 'dawn';
  if (Math.abs(wrapDiff(h, DIEL.SUNSET_H)) <= w) return 'dusk';
  return h > DIEL.SUNRISE_H && h < DIEL.SUNSET_H ? 'day' : 'night';
}

/** Activity 0..1 of a species at an hour of the day. A species with no PERIOD row returns 1. */
export function activity(speciesId, hour) {
  const per = PERIOD[speciesId];
  if (!per) return 1;
  const s = sunLight(hour);
  const tw = Math.max(Math.exp(-0.5 * (wrapDiff(hour, DIEL.SUNRISE_H) / DIEL.CREP_WIDTH_H) ** 2), Math.exp(-0.5 * (wrapDiff(hour, DIEL.SUNSET_H) / DIEL.CREP_WIDTH_H) ** 2));
  if (per === D) return DIEL.NIGHT_FLOOR + (1 - DIEL.NIGHT_FLOOR) * s;
  if (per === N) return DIEL.DAY_FLOOR + (1 - DIEL.DAY_FLOOR) * (1 - s);
  const f = speciesId === 'coyote' ? DIEL.CREP_FLOOR_COYOTE : DIEL.CREP_FLOOR;
  return Math.min(1, f + (1 - f) * tw);
}

/** A stable number in [0, 1) per animal id (no rng, so the sim's stream is untouched). */
export function idPhase(id) {
  let h = 0;
  const s = String(id);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return ((Math.sin(h * 12.9898 + 1.234) * 43758.5453) % 1 + 1) % 1;
}

/** Is this animal active now? It is when its activity exceeds a threshold that is fixed per animal within a bout and re-drawn (golden-ratio steps,
 *  no rng) every BOUT_S, so over time the share of bouts it is active is its activity, and nothing consumes the sim's random stream. */
export function isActive(speciesId, id, hour, simS) {
  const act = activity(speciesId, hour);
  if (act >= 1) return true;
  const g = (idPhase(id) + Math.floor(simS / DIEL.BOUT_S) * 0.6180339887) % 1;
  return act > g;
}
