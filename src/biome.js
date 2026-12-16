// Biome switch: 'plains' (the Great Plains model, default), 'savanna' (the same model and code paths with an African savanna community;
// src/savanna/) or 'reef' (a Caribbean fore-reef with patch reefs, a third community with its own bathymetry and underwater cue channels;
// src/reef/) or 'amazon' (a Manu-type lowland rainforest: understory flocks, tamarins and a canopy alarm relay; src/amazon/). Read once at module load, like terrain/source.js, so a run never mixes biomes. The page's toggle stores the choice and
// reloads. Species-keyed tables (speeds, movement, rest, guilds, appearance) hold every biome's entries side by side; the ids never
// overlap, so only the roster (species.js), the spawns (terrain/index.js) and the roles below switch.
import * as SAV from './savanna/tables.js';
import * as REEF from './reef/tables.js';
import * as AMZ from './amazon/tables.js';
import * as ARC from './arctic/tables.js';
import * as RIV from './river/tables.js';
import * as DES from './desert/tables.js';
import * as MG from './mangrove/tables.js';
import * as TE from './topend/tables.js';

export const BIOMES = Object.freeze(['plains', 'savanna', 'reef', 'amazon', 'arctic', 'river', 'desert', 'mangrove', 'topend']);

/** Pure resolver: the URL ?biome= wins (a shared link opens the biome it names), then the page's stored choice, then GPF_BIOME (Node), else plains. */
export function resolveBiome({ env, query, stored } = {}) {
  for (const v of [query, stored, env]) if (BIOMES.includes(v)) return v;
  return 'plains';
}

const readBiome = () => {
  let env, query, stored;
  if (typeof process !== 'undefined' && process.env) env = process.env.GPF_BIOME;
  if (typeof location !== 'undefined' && location.search) query = new URLSearchParams(location.search).get('biome') || undefined;
  try { if (typeof localStorage !== 'undefined') stored = localStorage.getItem('gpf-biome') || undefined; } catch { /* storage blocked */ }
  return resolveBiome({ env, query, stored });
};

/** 'plains' | 'savanna' | 'reef' | 'amazon' | 'arctic' | 'river' | 'desert'. */
export const BIOME = readBiome();
/** True in the reef biome: the world is underwater (bathymetry, depth above the seabed, water-borne cues). */
export const UNDERWATER = BIOME === 'reef';
/** True in the amazon biome: animals live at heights in the forest (alt above ground from PERCH_ALT); only the hawk flies. */
export const ARBOREAL = BIOME === 'amazon';
/** True in the arctic biome: a snowpack lies over the tundra; lemmings live under it until it melts (src/arctic/, docs/ARCTIC-PLAN.md). */
export const NIVAL = BIOME === 'arctic';
/** True in the river biome: an Upper Mississippi reach where the alarm medium (a chemical cue) moves with a flow field and each animal has a medium (src/river/, docs/RIVER-PLAN.md). */
export const RIVERINE = BIOME === 'river';
/** True in the desert biome: a Chihuahuan/Sonoran rodent community where prey signal at the predator itself (seismic drumming, tail flags with
 *  infrared for pit vipers) under a night-and-moon clock (src/desert/, docs/DESERT-PLAN.md). */
export const ARID = BIOME === 'desert';
/** True in the mangrove biome: a tropical mudflat-and-mangrove delta where the tide swaps the ground, the refuge and the hunter guild twice a day and crabs
 *  judge hunters by their retinal image alone, not range (src/mangrove/, docs/MANGROVE-PLAN.md). */
export const TIDAL = BIOME === 'mangrove';
/** True in the Top End biome: a northern Australian tropical savanna where a moving grass fire strips cover, draws fire-foraging raptors and later feral cats
 *  (src/topend/, docs/TOPEND-PLAN.md). */
export const PYRIC = BIOME === 'topend';
export const BIOME_LABEL = Object.freeze({ plains: 'Great Plains', savanna: 'African savanna', reef: 'Caribbean reef', amazon: 'Amazon rainforest', arctic: 'Arctic tundra', river: 'Upper Mississippi', desert: 'Sonoran desert', mangrove: 'Mangrove delta', topend: 'Top End savanna' });

/**
 * Species that fill the model's fixed roles in sim.js. raptor: flies the overflight scenarios; groundPredator: the dusk approach;
 * digger and follower: the digger-and-follower hunting association (follower shadows digger and takes its target); sentinel: the
 * species whose alarm the scripted raptor triggers.
 */
const PLAINS_ROLES = Object.freeze({
  raptor: 'golden-eagle', groundPredator: 'coyote', digger: 'american-badger', follower: 'coyote', sentinel: 'black-tailed-prairie-dog',
});
export const ROLES = BIOME === 'savanna' ? SAV.ROLES : BIOME === 'reef' ? REEF.ROLES : BIOME === 'amazon' ? AMZ.ROLES : BIOME === 'arctic' ? ARC.ROLES : BIOME === 'river' ? RIV.ROLES : BIOME === 'desert' ? DES.ROLES : BIOME === 'mangrove' ? MG.ROLES : BIOME === 'topend' ? TE.ROLES : PLAINS_ROLES;

/** Scenario and landmark labels for this biome (ids stay the same in every biome). */
const PLAINS_LABELS = Object.freeze({
  scenarios: { 'eagle-overflight': 'Eagle overflight', 'coyote-dusk': 'Coyote approach', waterhole: 'Waterhole contest', 'badger-coyote': 'Badger and coyote hunt together' },
  landmarks: { colony: 'Colony center', pool: 'Creek pool', breaks: 'Breaks and snags' },
});
export const LABELS = BIOME === 'savanna' ? SAV.LABELS : BIOME === 'reef' ? REEF.LABELS : BIOME === 'amazon' ? AMZ.LABELS : BIOME === 'arctic' ? ARC.LABELS : BIOME === 'river' ? RIV.LABELS : BIOME === 'desert' ? DES.LABELS : BIOME === 'mangrove' ? MG.LABELS : BIOME === 'topend' ? TE.LABELS : PLAINS_LABELS;
