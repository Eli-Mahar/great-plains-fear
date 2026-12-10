// Desert night and moon (docs/DESERT-PLAN.md §5.3). Pure. Owls hunt better in bright moonlight (Kotler 1991, Negev analogue, abstract);
// no snake moon effect is modelled (the sidewinder dark-night claim was not in Bleicher 2018/2019 on reading the full texts, RESEARCH §19.4); the field record on rodents and the moon is inconsistent, hence the `moonEffect` toggle. All magnitudes illustrative.
import { ID, PERIOD_OF, Period, OWLS } from './ids.js';

export const CONST = Object.freeze({
  SUNRISE_H: 6, // illustrative: no date or latitude modelled
  SUNSET_H: 19, // illustrative
  TWILIGHT_H: 0.8, // illustrative: sun light ramps 0..1 across this many hours either side of sunrise and sunset
  MOON_MAX: 0.3, // illustrative: a full moon is this bright relative to day
  MOON_ALT_RAMP: 0.15, // illustrative: moonlight fades in over this much sine-altitude as the moon clears the horizon
  NIGHT_FLOOR: 0.04, // illustrative: a diurnal species' activity at night
  DAY_FLOOR: 0.04, // illustrative: a nocturnal species' activity by day
  CREP_FLOOR: 0.12, // illustrative: the jackrabbit and cottontail; also the bobcat's MIDDAY floor (Harrison 2010 Southwest Nat 55:374, Chihuahuan Desert NM, 10 bobcats: daytime activity 18.8% vs night 80.6%, abstract only; Elizalde-Arellano 2012, Mapimi: minimum 13:00-16:00, abstract only)
  CREP_NIGHT_BOBCAT: 0.78, // 1.19.4: the bobcat's mid-night floor. Rockhill et al. 2013 PLoS ONE (North Carolina GPS, full text): movement 153 m/hr crepuscular, 120 m/hr in the dark (no moon), 120/153 = 0.78. Same direction: Melville 2020 Wildl Biol (East Texas, full text) crepuscular movement did not differ from night; Hubbard 2022 (US cameras, full text) 65% of detections at night; Harrison 2010 (desert NM, abstract) night activity 80.6%. docs/research-drafts/desert-bobcat-owl.md
  CREP_FLOOR_COYOTE: 0.6, // v1.18: night activity of the coyote. Ellington, Muntz & Gehrt 2020 (Oecologia 194:87, Nova Scotia, 15 GPS-collared coyotes, 2-h fixes, HMM; full text via Europe PMC): snow-free, the share of time NOT encamped was 0.75 in crepuscular periods and 0.64 at night (encamped 0.25 and 0.36), so night is about 85% of the twilight level, not 12%. A temperate-forest analogue; desert coyotes are not measured, so 0.6 is rounded down to allow for heat
  CREP_WIDTH_H: 1.2, // illustrative: width of the twilight peak
  MOON_SUPPRESS: 0.5, // illustrative: share of open-ground activity a nocturnal rodent drops under a full moon when moonEffect (moon effects vary by study)
  OWL_DARK_EFF: 0.5, // illustrative: owl efficiency in darkness; rises to 1 in full light (Kotler 1991 direction)
});

/** Nocturnal rodents that avoid open ground under bright moon (meta-analysis direction: Prugh & Golden 2014, abstract). Merriam's kangaroo rat
 *  is left out: accelerometry showed no drop in foraging or travel with moonlight (Hanscom et al. 2023 Mov Ecol, FT, RESEARCH §19.4). */
export const MOON_SHY = Object.freeze([ID.BANNER_KRAT, ID.DESERT_POCKET, ID.BAILEY_POCKET, ID.CACTUS_MOUSE]);

const wrap24 = (h) => ((h % 24) + 24) % 24;
const smooth = (x) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
const wrapDiff = (h, c) => { let d = wrap24(h) - c; if (d > 12) d -= 24; if (d < -12) d += 24; return d; };

/** Clock hour (0-24) after `tS` seconds, starting at `startHour`, running `hoursPerS` model hours per second. */
export const hourAt = (tS, startHour, hoursPerS) => wrap24(startHour + tS * hoursPerS);

/** Sunlight 0..1, smooth across twilight. */
export function sunLight(hour) {
  const h = wrap24(hour), w = CONST.TWILIGHT_H;
  return Math.min(smooth((h - (CONST.SUNRISE_H - w)) / (2 * w)), smooth((CONST.SUNSET_H + w - h) / (2 * w)));
}

/** Moonlight 0..1 (before MOON_MAX). Phase 0 new, 0.5 full, 1 new. Simple model: illumination (1 - cos 2 pi phase) / 2; the moon transits at
 *  12 + 24 phase hours (new moon with the sun at noon, full moon at midnight), so it is up roughly opposite the sun when full and rises later as it wanes. */
export function moonLight(hour, phase) {
  const illum = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  const alt = Math.cos((2 * Math.PI * wrapDiff(hour, wrap24(12 + 24 * phase))) / 24); // sine of altitude, >0 above the horizon
  return illum * smooth(alt / CONST.MOON_ALT_RAMP);
}

/** Total light 0..1: sun, or the moon at MOON_MAX filling in the dark. */
export function light(hour, phase) {
  const s = sunLight(hour);
  return s + (1 - s) * CONST.MOON_MAX * moonLight(hour, phase);
}

/** Open-ground activity 0..1 by activity period; moon-shy rodents drop it under moonlight when `moonEffect`. */
export function activity(sp, hour, phase, moonEffect = true) {
  const s = sunLight(hour);
  const tw = Math.max(Math.exp(-0.5 * (wrapDiff(hour, CONST.SUNRISE_H) / CONST.CREP_WIDTH_H) ** 2), Math.exp(-0.5 * (wrapDiff(hour, CONST.SUNSET_H) / CONST.CREP_WIDTH_H) ** 2));
  switch (PERIOD_OF[sp]) {
    case Period.DIURNAL: return CONST.NIGHT_FLOOR + (1 - CONST.NIGHT_FLOOR) * s;
    case Period.CREPUSCULAR: { const f = sp === ID.COYOTE ? CONST.CREP_FLOOR_COYOTE : sp === ID.BOBCAT ? CONST.CREP_FLOOR + (CONST.CREP_NIGHT_BOBCAT - CONST.CREP_FLOOR) * (1 - s) : CONST.CREP_FLOOR; return Math.min(1, f + (1 - f) * tw); } // bobcat: high floor at night, low at midday
    case Period.NOCTURNAL: {
      const a = CONST.DAY_FLOOR + (1 - CONST.DAY_FLOOR) * (1 - s);
      return moonEffect && MOON_SHY.includes(sp) ? a * (1 - CONST.MOON_SUPPRESS * moonLight(hour, phase)) : a;
    }
    default: return 1;
  }
}

/** Hunting efficiency multiplier 0..1 at a light level: owls rise with light, others flat; flat for all when `moonEffect` is off. */
export function predatorEfficiency(sp, lightLevel, moonEffect = true) {
  if (!moonEffect) return 1;
  const l = Math.max(0, Math.min(1, lightLevel));
  if (OWLS.includes(sp)) return CONST.OWL_DARK_EFF + (1 - CONST.OWL_DARK_EFF) * l;
  return 1;
}
