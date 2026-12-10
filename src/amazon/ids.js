// Amazon biome: the shared ids and heights every src/amazon module agrees on (docs/AMAZON-PLAN.md §9). Owned by the lead; workers import,
// never edit. Pure data, no imports, so any module can use it without a cycle. Heights are illustrative unless RESEARCH §16 is cited.

/** Species ids (kebab-case, never overlapping the plains, savanna or reef ids). */
export const ID = Object.freeze({
  DUSKY: 'dusky-throated-antshrike', // Thamnomanes ardesiacus: sentinel of terra firme flocks (RESEARCH §16.2)
  SLATE: 'bluish-slate-antshrike', // T. schistogynus: sentinel of the other habitat's flocks (habitat assignment illustrative, §16.2)
  LONGWING: 'long-winged-antwren', // Myrmotherula longipennis: follows the sentinel's repositioning call (§16.2)
  WHITEFLANK: 'white-flanked-antwren', // M. axillaris: core flock member, no follow effect (§16.2)
  NUNBIRD: 'nunbird', // Monasa nigrifrons / M. morphoeus as one group, as Camerlenghi et al. 2026 treat them (§16.4)
  TAMARIN: 'saddleback-tamarin', // Leontocebus (Manu population; name to confirm, §16.3)
  HAWK: 'bicolored-hawk', // Accipiter bicolor: scripted ambush raptor (§16.3)
  // Depth pass (1.13.0, AMAZON-PLAN §12; evidence docs/research-drafts/amazon-depth.md, RESEARCH §16.8)
  EMPEROR: 'emperor-tamarin', // Saguinus imperator: polyspecific troop partner of the saddleback; watches the air (Peres 1993, via moustached tamarin)
  TITI: 'dusky-titi', // Plecturocebus (brunneus group): two alarm classes, aerial A and terrestrial B (Cäsar 2012, C. nigrifrons); mobs ocelot and boa (Dolotovskaya 2019)
  CAPUCHIN: 'brown-capuchin', // Sapajus apella: barks to aerial threats, peeps to terrestrial and snakes (Wheeler 2010)
  SHRIKE_TANAGER: 'white-winged-shrike-tanager', // Lanio versicolor: canopy flock sentinel, false alarms to steal prey (Munn 1986)
  GREY_ANTWREN: 'grey-antwren', // Myrmotherula menetriesii: antshrikes answer its alarms as strongly as their own (Parra 2020)
  ANTBIRD: 'white-throated-antbird', // Gymnopithys salvini: obligate army-ant follower (Willson 2004)
  WOODCREEPER: 'white-chinned-woodcreeper', // Dendrocincla merula: ant follower that also follows peccary herds (Willson 2004)
  TRUMPETER: 'pale-winged-trumpeter', // Psophia leucoptera: ground bird with aerial, terrestrial and snake calls (Seddon 2002)
  PECCARY: 'white-lipped-peccary', // Tayassu pecari: herd beater of arthropods, mobs cats (Willson 2004; Rampim 2020)
  FOREST_FALCON: 'collared-forest-falcon', // Micrastur semitorquatus: ambush raptor at swarm fronts and primate troops (Driver 2018)
  HARPY: 'harpy-eagle', // Harpia harpyja: primate and sloth hunter (Miranda 2015)
  OCELOT: 'ocelot', // Leopardus pardalis: the terrestrial predator (Emmons 1987; Dolotovskaya 2019)
  BOA: 'amazon-tree-boa', // Corallus hortulana: sit-and-wait snake; found and mobbed, not fled (Bartecki & Heymann 1987)
});

/** All ids in roster order. */
export const IDS = Object.freeze(Object.values(ID));

/** Habitats of the synthetic Manu-type forest. Flocks are led by the sentinel of their habitat (§16.2). */
export const Habitat = Object.freeze({ TERRA_FIRME: 'terra-firme', FLOODPLAIN: 'floodplain' });
export const SENTINEL_OF = Object.freeze({ [Habitat.TERRA_FIRME]: ID.DUSKY, [Habitat.FLOODPLAIN]: ID.SLATE });

/**
 * Forest strata by height above ground (m). Martínez et al. 2018 scored cover in doubling bands (0-1, 1-2, 2-4, 4-8, 8-16, 16-32, 32+ m;
 * RESEARCH §16.2); the model groups them into three layers. Boundaries illustrative.
 */
export const LAYER = Object.freeze({
  UNDERSTORY: [0, 8], // bands 0-1 .. 4-8 m: where the flocks forage
  SUBCANOPY: [8, 24], // bands 8-16 and half of 16-32 m: tamarins, nunbirds' lower perches
  CANOPY: [24, 60], // to the 40-60 m canopy at Los Amigos (RESEARCH §16.1)
});
/** The doubling height bands of Martínez et al. 2018 (m); cover profiles are sampled at these. */
export const BANDS = Object.freeze([[0, 1], [1, 2], [2, 4], [4, 8], [8, 16], [16, 32], [32, 60]]);

/** Usual perch or travel height above ground [low, high] (m), per species. All illustrative. */
export const PERCH_ALT = Object.freeze({
  [ID.DUSKY]: [2, 8],
  [ID.SLATE]: [2, 8],
  [ID.LONGWING]: [3, 10],
  [ID.WHITEFLANK]: [1.5, 8],
  [ID.NUNBIRD]: [12, 28],
  [ID.TAMARIN]: [4, 15],
  [ID.HAWK]: [8, 20], // its approach height through the subcanopy
  [ID.EMPEROR]: [8, 22], // higher than the saddleback in mixed troops (vertical split, Peres 1993 via moustached tamarin)
  [ID.TITI]: [3, 12],
  [ID.CAPUCHIN]: [6, 25],
  [ID.SHRIKE_TANAGER]: [15, 35], // canopy flocks
  [ID.GREY_ANTWREN]: [2, 8],
  [ID.ANTBIRD]: [0.3, 2], // low perches over the swarm
  [ID.WOODCREEPER]: [0.5, 4],
  [ID.TRUMPETER]: [0, 0], // ground
  [ID.PECCARY]: [0, 0], // ground
  [ID.FOREST_FALCON]: [4, 15],
  [ID.HARPY]: [20, 40], // perched in the canopy
  [ID.OCELOT]: [0, 0], // ground
  [ID.BOA]: [1, 6], // coiled on low branches
});

/** Predator classes for the alarm vocabulary (aerial vs terrestrial; Wheeler 2010, Cäsar 2012, Seddon 2002). Snakes are terrestrial-class but trigger mobbing. */
export const ThreatClass = Object.freeze({ AERIAL: 'aerial', TERRESTRIAL: 'terrestrial', SNAKE: 'snake' });
export const THREAT_CLASS = Object.freeze({
  [ID.HAWK]: 'aerial', [ID.FOREST_FALCON]: 'aerial', [ID.HARPY]: 'aerial',
  [ID.OCELOT]: 'terrestrial', [ID.BOA]: 'snake',
});
/** Callers with separate aerial and terrestrial alarm calls (the rest give one undifferentiated alarm). */
export const CLASSED_CALLERS = Object.freeze([ID.TITI, ID.CAPUCHIN, ID.TRUMPETER, ID.TAMARIN, ID.EMPEROR]);
/** Polyspecific primate troop partners (Heymann 1990: 72-82% of sightings in mixed troops). */
export const MIXED_TROOP = Object.freeze([ID.TAMARIN, ID.EMPEROR]);
/** Army-ant followers: obligate (antbird) and facultative (woodcreeper; it also follows peccary herds). */
export const ANT_FOLLOWERS = Object.freeze([ID.ANTBIRD, ID.WOODCREEPER]);
/** Mobbers of a found snake or cat (Dolotovskaya 2019; Rampim 2020). */
export const MOBBERS = Object.freeze([ID.TITI, ID.CAPUCHIN, ID.TAMARIN, ID.EMPEROR, ID.PECCARY]);
