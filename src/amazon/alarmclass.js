// Amazon biome: alarm classes (aerial / terrestrial / snake), the calls that signal them, the responses they release and mob bouts.
// Pure ES module, no DOM, no sim imports (docs/AMAZON-PLAN.md section 12, mechanics 1 and 5). Deterministic: only mobBouts() draws, from the rng passed in.
import { ID, THREAT_CLASS, ThreatClass, CLASSED_CALLERS, MOBBERS } from './ids.js';

/**
 * Call acoustics per caller and call type. Titi A and B are measured in C. nigrifrons at Serra do Caraca, Brazil (Casar et al. 2012,
 * Behav Ecol Sociobiol 66:653-667, table of call parameters: A 54 ms +/- 17, F0 5411 Hz +/- 470; B 33 ms +/- 6, F0 3853 Hz +/- 686); the Amazon titi
 * borrows that template. Everything else is illustrative (no measured call frequency was found, amazon-depth.md section 0).
 */
export const CALLS = Object.freeze({
  titiA: { freqKHz: 5.411, durMs: 54, src: 'Casar 2012' },
  titiB: { freqKHz: 3.853, durMs: 33, src: 'Casar 2012' },
  bark: { freqKHz: 1.2, durMs: 120, src: 'illustrative (Wheeler 2010 gives the context, not these numbers)' },
  peep: { freqKHz: 3.0, durMs: 60, src: 'illustrative' },
  trumpAerial: { freqKHz: 1.0, durMs: 200, src: 'illustrative (Seddon 2002 abstract: two referential alarm calls)' },
  trumpTerr: { freqKHz: 0.8, durMs: 150, src: 'illustrative' },
  trumpSnake: { freqKHz: 1.4, durMs: 250, src: 'illustrative (Seddon 2002: distinct call on finding large prey such as snakes)' },
  tamAerial: { freqKHz: 6.0, durMs: 80, src: 'illustrative (Kirchhof & Hammerschmidt 2006: two alarm call types)' },
  tamTerr: { freqKHz: 4.5, durMs: 60, src: 'illustrative' },
  generic: { freqKHz: 4.0, durMs: 80, src: 'illustrative (the undifferentiated alarm)' },
});

/** Share of call A in the first minute, median per context (Casar 2012: raptors 1.0, terrestrial 0; B median 0.906 for terrestrial). Informational. */
export const TITI_A_SHARE = Object.freeze({ aerial: 1.0, terrestrial: 0.0 });
export const TITI_B_SHARE_TERRESTRIAL = 0.906;

const pick = (c) => ({ freqKHz: c.freqKHz, durMs: c.durMs });

/**
 * The call a caller gives to a threat.
 * @returns {{type: string, cls: string, freqKHz: number, durMs: number}} cls is 'aerial' | 'terrestrial' | 'snake', or 'generic' when classes are off,
 * the caller is not a classed caller or the threat has no class. Titi: A to raptors, B to terrestrial threats and snakes (Casar 2012; snakes were not
 * tested there, B is the terrestrial-type call). Capuchin: bark only to aerial threats, peep only to terrestrial threats and snakes (Wheeler 2010:
 * 37 of 37 peep bouts terrestrial; 16 felid, 15 venomous snake, 6 non-venomous snake models).
 */
export function callFor(callerSpeciesId, threatSpeciesId, { classesOn = true } = {}) {
  const cls = THREAT_CLASS[threatSpeciesId];
  if (!classesOn || !cls || !CLASSED_CALLERS.includes(callerSpeciesId)) return { type: 'generic', cls: 'generic', ...pick(CALLS.generic) };
  const aerial = cls === ThreatClass.AERIAL;
  let type;
  switch (callerSpeciesId) {
    case ID.TITI: type = aerial ? 'titiA' : 'titiB'; break;
    case ID.CAPUCHIN: type = aerial ? 'bark' : 'peep'; break;
    case ID.TRUMPETER: type = aerial ? 'trumpAerial' : cls === ThreatClass.SNAKE ? 'trumpSnake' : 'trumpTerr'; break;
    default: type = aerial ? 'tamAerial' : 'tamTerr'; // saddleback and emperor tamarins: aerial vs terrestrial call
  }
  return { type, cls, ...pick(CALLS[type]) };
}

/** Species that live on the ground and cannot climb away from a ground threat; they flee laterally instead (documented design choice). */
export const GROUND_SPECIES = Object.freeze([ID.TRUMPETER, ID.PECCARY]);

export const RESPONSE = Object.freeze({
  DZ_AERIAL_M: -6, // illustrative: drop about a stratum into denser cover
  DZ_TERRESTRIAL_M: 6, // illustrative: climb out of reach of a ground predator
  DZ_GENERIC_M: -6, // illustrative: the old default, one undifferentiated alarm that always means "drop into cover" (the hawk response)
  MOB_DISTANCE_M: [2, 3], // Dolotovskaya 2019 sections 3.1 and 3.2: mobbers never closer than 2-3 m to the ocelot or the boa
});
const mid = (a) => (a[0] + a[1]) / 2;

/**
 * What a receiver does on hearing an alarm of class cls.
 * @returns {{dz:number, seekCover:boolean, flee:boolean, avoid:boolean, mob:boolean, mobDistM:number|null}}
 * dz: target height change (m, negative down). Arboreal receivers: aerial -> down into cover; terrestrial -> up. Ground species (trumpeter, peccary)
 * cannot go up, so dz is 0: aerial -> seek dense cover, terrestrial -> flee laterally. Snake: MOBBERS approach to the mob distance (a found snake,
 * Dolotovskaya 2019, Bartecki & Heymann 1987); other receivers avoid the place. A resting terrestrial predator (opts.stationary) is also mobbed by MOBBERS
 * (Dolotovskaya 2019 ocelot; Rampim 2020 peccaries and jaguars). classesOn=false: every alarm maps to the generic drop-into-cover response
 * (illustrative), which is wrong for ground threats and snakes.
 */
export function responseTo(receiverSpeciesId, cls, { classesOn = true, stationary = false } = {}) {
  const ground = GROUND_SPECIES.includes(receiverSpeciesId);
  const r = { dz: 0, seekCover: false, flee: false, avoid: false, mob: false, mobDistM: null };
  if (!classesOn || (cls !== 'aerial' && cls !== 'terrestrial' && cls !== 'snake')) {
    r.dz = ground ? 0 : RESPONSE.DZ_GENERIC_M; r.seekCover = true; return r;
  }
  if (cls === 'aerial') { r.dz = ground ? 0 : RESPONSE.DZ_AERIAL_M; r.seekCover = true; return r; }
  const mobber = MOBBERS.includes(receiverSpeciesId);
  if (cls === 'snake') {
    if (mobber) { r.mob = true; r.mobDistM = mid(RESPONSE.MOB_DISTANCE_M); } else r.avoid = true;
    return r;
  }
  if (stationary && mobber) { r.mob = true; r.mobDistM = mid(RESPONSE.MOB_DISTANCE_M); return r; }
  if (ground) r.flee = true; else r.dz = RESPONSE.DZ_TERRESTRIAL_M;
  return r;
}

/** Was the response right for the threat class? For the panel counter. Aerial: into cover, not up. Terrestrial: up, lateral flight, or a mob. Snake: mob or avoid. */
export function isCorrectResponse(response, threatCls) {
  if (!response) return false;
  if (threatCls === 'aerial') return !!response.seekCover && response.dz <= 0;
  if (threatCls === 'terrestrial') return response.dz > 0 || !!response.flee || !!response.mob;
  if (threatCls === 'snake') return !!response.mob || !!response.avoid;
  return false;
}

/**
 * Mob bouts in real minutes (Dolotovskaya 2019 sections 3.1-3.2): ocelot two bouts, 06:50-07:38 (48 min; the paper's discussion says "almost 40")
 * and 07:55-08:03 (8 min); boa about 10 min.
 */
export const MOB_BOUTS_REAL_MIN = Object.freeze({ [ID.OCELOT]: [48, 8], [ID.BOA]: [10] });
/** One run minute stands for this many real minutes, so the 48-min ocelot bout lasts 8 run-minutes in the 15-min run. Illustrative. */
export const MOB_COMPRESSION = 6;
/** Per-bout spread, +/- fraction around the anchored duration. Illustrative. */
export const MOB_SPREAD = 0.25;
/** Bout durations in run seconds for a threat: anchored on the real ones, compressed, jittered. Unknown threats give one 5-real-minute bout. rng() in [0,1). */
export function mobBouts(threatSpeciesId, rng = Math.random) {
  const real = MOB_BOUTS_REAL_MIN[threatSpeciesId] || [5];
  return real.map((m) => ((m * 60) / MOB_COMPRESSION) * (1 + MOB_SPREAD * (2 * rng() - 1)));
}
