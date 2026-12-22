// Reef schooling confusion effect (v1.18, card A03). Pure and unwired: sim.js calls it from attemptCapture only when the toggle is on
// (docs/v118/a03-reef-depth.md, "Integrator snippets"). No DOM, no sim imports; deterministic for a seed; its own rng stream, so
// the gate adds no draw to the sim's stream, and with the toggle off nothing changes.
//
// The mechanism: a visually hunting predator facing a large school of look-alike prey is less likely to commit to an attack at all
// (a sensory bottleneck: many targets to track). Evidence read at depth:
//  - Duffield & Ioannou 2017, Behav Ecol 28:1283, doi:10.1093/beheco/arx090 [lead, full text via PMC5873256]: three-spined sticklebacks
//    attacking virtual prey groups of 2, 4, 8, 16, 32 (same spacing). The probability that a fish attacked at all fell with group size
//    (GLM LRT 8.40, P = 0.004); "less than 40% of individuals made an attack on larger groups compared with over 70% ... on smaller
//    groups". Group size 32 vs 2 is the experiment's range; the text does not state which sizes the 40% and 70% belong to (Fig. 3a not read).
//    Confusion acted on whether an attack was made (and, with density, how many attacks in the first bout), NOT on marginal targeting.
//  - Hogan et al. 2017, R Soc Open Sci 4:160564, doi:10.1098/rsos.160564 [lead, abstract]: the confusion effect is "decreasing predator
//    attack success with increasing prey group size"; a (human) predator did worse in larger and denser simulated starling flocks.
//  - Tosh, Jackson & Ruxton 2006, Am Nat 167:E52, doi:10.1086/499413 [lead, abstract]: the effect is relieved by group heterogeneity and by an
//    isolated target. Here: only look-alike (same species) neighbours count, so a lone or odd prey is not protected.
//  - Counter-case: Brighton et al. 2021, Behav Ecol 32:464, doi:10.1093/beheco/araa145 [lead, abstract]: Swainson's hawks attacking bat
//    columns were no more successful on lone bats, so hunting efficiency was not lowered by group vigilance or confusion. The effect is
//    not universal: it is a vision-bottleneck effect, so it is modelled only for hunters that stalk and strike by sight.
// Hunters that locate prey by non-visual senses (reef shark, nurse shark, ray: electric and smell; dolphin: echolocation) are not
// confusable here. That is a model choice, labelled so (no paper read tests a shark or ray against school size).
import { mulberry32 } from '../contracts.js';

export const CONFUSION = Object.freeze({
  N_SMALL: 2, // Duffield & Ioannou 2017: the smallest group tested; at or below it there is no confusion
  N_LARGE: 32, // the largest group tested; the effect is held flat above it (no data beyond; the U shape in Tosh 2006 is not modelled)
  ATTACK_P_SMALL: 0.7, // "over 70%" attacked small groups (Duffield & Ioannou 2017, text; the size is not stated, see header)
  ATTACK_P_LARGE: 0.4, // "less than 40%" attacked large groups (same sentence; an upper bound, so the real drop is at least this)
  SCHOOL_R_M: 3, // illustrative: radius that counts a look-alike neighbour as part of the target's school (no reef value found)
});

/** Guilds (tables.js GUILD) that stalk and strike by sight and so can be confused. Model choice; see the header. */
export const CONFUSABLE_GUILDS = Object.freeze(['pelagic', 'lurker', 'stalker']);

/** True if a hunter of this guild can be confused. */
export const isConfusable = (guild) => CONFUSABLE_GUILDS.includes(guild);

/**
 * Multiplier on the chance that a hunter commits to an attack on a target in a school of n look-alikes (target included).
 * 1 at n <= N_SMALL, falling linearly in log2(n) to ATTACK_P_LARGE / ATTACK_P_SMALL at N_LARGE, flat above. Monotone non-increasing.
 */
export function attackMultiplier(n, C = CONFUSION) {
  if (!(n > C.N_SMALL)) return 1;
  const floor = C.ATTACK_P_LARGE / C.ATTACK_P_SMALL;
  const f = Math.min(1, Math.log2(n / C.N_SMALL) / Math.log2(C.N_LARGE / C.N_SMALL));
  return 1 - (1 - floor) * f;
}

/** Chance the hunter abstains (does not commit) at school size n. */
export const abstainProbability = (n, C = CONFUSION) => 1 - attackMultiplier(n, C);

/** Number of look-alike prey (same species, not taken) within r of the target, target included. For tests and as a fallback to the sim's group map. */
export function schoolSize(target, animals, r = CONFUSION.SCHOOL_R_M) {
  let n = 1;
  const r2 = r * r;
  for (const b of animals) {
    if (b === target || b.taken || b.speciesId !== target.speciesId) continue;
    if ((b.x - target.x) ** 2 + (b.y - target.y) ** 2 <= r2) n++;
  }
  return n;
}

/**
 * The gate sim.js asks before a capture roll. Disabled by default. When disabled, or the hunter is not confusable, or the school is
 * at or below N_SMALL, it draws nothing from its stream and never abstains.
 */
export function createConfusionGate({ seed = 1, enabled = false } = {}) {
  let rng = mulberry32(seed + 41);
  let on = !!enabled;
  let considered = 0, abstained = 0;
  return {
    setEnabled(v) { on = !!v; },
    enabled: () => on,
    reset() { rng = mulberry32(seed + 41); considered = 0; abstained = 0; },
    /** true = the hunter abstains from this attack (the caller ends the hunt without a capture roll). */
    abstains(guild, n) {
      if (!on || !isConfusable(guild) || !(n > CONFUSION.N_SMALL)) return false;
      considered++;
      const ab = rng() < abstainProbability(n);
      if (ab) abstained++;
      return ab;
    },
    stats: () => ({ considered, abstained }),
  };
}
