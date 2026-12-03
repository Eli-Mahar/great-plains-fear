// Chihuahuan/Sonoran desert biome: the shared ids, guilds, channels, habitats and layout every src/desert module agrees on
// (docs/DESERT-PLAN.md). Owned by the lead; workers import, never edit. Pure data and tiny pure helpers, no imports, so any module can
// use it without a cycle. Values are illustrative unless RESEARCH §19 is cited. The site is synthetic (Portal-type community; no real
// coordinates).

/** Species ids (kebab-case, never overlapping the other biomes' ids: the plains already owns 'coyote'). Roster: DESERT-PLAN §4. */
export const ID = Object.freeze({
  BANNER_KRAT: 'banner-tailed-kangaroo-rat', // Dipodomys spectabilis: mound builder; foot-drums at snakes (Randall)
  MERRIAM_KRAT: 'merriams-kangaroo-rat', // Dipodomys merriami: open-flat forager; bipedal jump escape from strikes
  DESERT_POCKET: 'desert-pocket-mouse', // Chaetodipus penicillatus: quadrupedal, forages under shrubs
  BAILEY_POCKET: 'baileys-pocket-mouse', // Chaetodipus baileyi: large pocket mouse, rocky and shrub cover
  CACTUS_MOUSE: 'cactus-mouse', // Peromyscus eremicus: shrub and rock cover, climbs
  ROCK_SQUIRREL: 'rock-squirrel', // Otospermophilus variegatus: diurnal; tail-flags at snakes (congener of the California ground squirrel, Rundus 2007)
  ANTELOPE_SQUIRREL: 'white-tailed-antelope-squirrel', // Ammospermophilus leucurus: diurnal open-flat squirrel; flags its tail
  JACKRABBIT: 'black-tailed-jackrabbit', // Lepus californicus: crepuscular; open flats; flees by speed
  COTTONTAIL: 'desert-cottontail', // Sylvilagus audubonii: shrub and wash edge; flees to cover
  QUAIL: 'gambels-quail', // Callipepla gambelii: diurnal covey; alarm calls; wash thickets
  ROADRUNNER: 'greater-roadrunner', // Geococcyx californianus: diurnal; harasses snakes, takes lizards and small rodents
  DIAMONDBACK: 'western-diamondback', // Crotalus atrox: pit viper, sit-and-wait ambusher at rodent runways
  MOJAVE: 'mojave-rattlesnake', // Crotalus scutulatus: pit viper, ambusher on open flats
  SIDEWINDER: 'sidewinder', // Crotalus cerastes: small pit viper of sandy flats; nocturnal ambusher; no moon effect modelled (the dark-night claim is not in Bleicher 2018/2019, RESEARCH §19.4)
  GOPHER_SNAKE: 'gopher-snake', // Pituophis catenifer: active forager, enters burrows; heat-blind (no pits): infrared means nothing to it
  GH_OWL: 'great-horned-owl', // Bubo virginianus: perch-and-pounce; moonlight helps it (Kotler 1991, Negev analogue)
  BARN_OWL: 'barn-owl', // Tyto alba: quarters low over open ground; hunts by ear
  COYOTE: 'desert-coyote', // Canis latrans (desert population): reuses the plains coyote figure
  KIT_FOX: 'kit-fox', // Vulpes macrotis: nocturnal, kangaroo rats a main prey
  BOBCAT: 'bobcat', // Lynx rufus: stalks from cover, crepuscular
});

/** All ids in roster order. */
export const IDS = Object.freeze(Object.values(ID));

/** Pit vipers: they read infrared through the facial pits, so a squirrel's heated tail is a signal to them (Rundus 2007). */
export const PIT_VIPERS = Object.freeze([ID.DIAMONDBACK, ID.MOJAVE, ID.SIDEWINDER]);
/** Snakes without pits: tail-flagging reaches them only visually, never through infrared (Rundus 2007 gave the IR only to rattlesnakes). */
export const HEAT_BLIND_SNAKES = Object.freeze([ID.GOPHER_SNAKE]);
export const SNAKES = Object.freeze([...PIT_VIPERS, ...HEAT_BLIND_SNAKES]);
/** Kangaroo rats that foot-drum: a seismic signal aimed at the snake that also reaches neighbours in their burrows. */
export const DRUMMERS = Object.freeze([ID.BANNER_KRAT, ID.MERRIAM_KRAT]);
/** Squirrels that flag their tails at a snake (visual; plus infrared when the snake is a pit viper). */
export const FLAGGERS = Object.freeze([ID.ROCK_SQUIRREL, ID.ANTELOPE_SQUIRREL]);
/** Birds that harass a found snake (the roadrunner) or give loud alarm calls (the quail): a third, airborne channel. */
export const SNAKE_HARASSERS = Object.freeze([ID.ROADRUNNER]);
export const OWLS = Object.freeze([ID.GH_OWL, ID.BARN_OWL]);
export const MAMMAL_HUNTERS = Object.freeze([ID.COYOTE, ID.KIT_FOX, ID.BOBCAT]);
/** Bipedal ricochet escape (vertical jump away from a strike) vs quadrupedal dash (Freymiller 2024). */
export const BIPEDAL = Object.freeze([ID.BANNER_KRAT, ID.MERRIAM_KRAT]);

/** Activity period, read by the clock module (`clock.js activity(sp, hour, moon)`). */
/** Above this height (m) an animal is in the air (a flushed quail): = sim.js GROUNDED_ALT_M; hooks.js and wire.js use this one threshold (1.17.4). */
export const AIRBORNE_ALT_M = 0.05;
export const Period = Object.freeze({ NOCTURNAL: 'nocturnal', DIURNAL: 'diurnal', CREPUSCULAR: 'crepuscular' });
export const PERIOD_OF = Object.freeze({
  [ID.BANNER_KRAT]: Period.NOCTURNAL, [ID.MERRIAM_KRAT]: Period.NOCTURNAL, [ID.DESERT_POCKET]: Period.NOCTURNAL,
  [ID.BAILEY_POCKET]: Period.NOCTURNAL, [ID.CACTUS_MOUSE]: Period.NOCTURNAL, [ID.ROCK_SQUIRREL]: Period.DIURNAL,
  [ID.ANTELOPE_SQUIRREL]: Period.DIURNAL, [ID.JACKRABBIT]: Period.CREPUSCULAR, [ID.COTTONTAIL]: Period.CREPUSCULAR,
  [ID.QUAIL]: Period.DIURNAL, [ID.ROADRUNNER]: Period.DIURNAL, [ID.DIAMONDBACK]: Period.NOCTURNAL, [ID.MOJAVE]: Period.NOCTURNAL,
  [ID.SIDEWINDER]: Period.NOCTURNAL, [ID.GOPHER_SNAKE]: Period.DIURNAL, [ID.GH_OWL]: Period.NOCTURNAL, [ID.BARN_OWL]: Period.NOCTURNAL,
  [ID.COYOTE]: Period.CREPUSCULAR, [ID.KIT_FOX]: Period.NOCTURNAL, [ID.BOBCAT]: Period.CREPUSCULAR,
});

/** Signal channels new to this biome (sim calls carry `channel`; fear.js rAdjust gates who can receive each). */
export const Channel = Object.freeze({
  SEISMIC: 'seismic', // foot-drumming through the ground: received by animals in or on the ground nearby, incl. neighbours in burrows
  FLAG: 'flag', // tail-flagging: visual, line of sight
  IR: 'ir', // the heated tail: received only by pit vipers
  AIR: 'air', // ordinary airborne alarm calls (quail, squirrels' chatter)
});

/** Habitats (microhabitats the giving-up-density literature contrasts: open vs bush), plus the wash and the rocky bajada. */
export const Habitat = Object.freeze({
  FLAT: 'creosote-flat', // open sandy flat between creosote bushes: "open" in GUD studies
  BUSH: 'bush', // under a shrub canopy (creosote, mesquite, acacia): "bush" in GUD studies
  WASH: 'wash', // sandy arroyo with denser mesquite and desert-willow edges
  BAJADA: 'rocky-bajada', // rocky lower slope: rock squirrels, cactus mice, Bailey's pocket mice
  MOUND: 'krat-mound', // a banner-tailed kangaroo rat mound (raised, many burrow entrances)
});

/** The 2 km frame, centred on 0, like every biome. Terrain builder owns the shapes; these are the agreed anchors. */
export const FRAME_HALF_M = 1000;
export const LAYOUT = Object.freeze({
  WASH: Object.freeze({ amp: 140, wave: 330, x0: -120, half: 18 }), // a main wash meandering south to north (x = x0 + amp sin(y/wave))
  BAJADA: Object.freeze({ x0: 520, rise: 60 }), // rocky slope east of x0, rising about `rise` m to the frame edge
  MOUND_FIELD: Object.freeze({ cx: -420, cy: -260, r: 380, spacingM: 40 }), // banner-tail mounds on the flat west of the wash (spacing illustrative)
});
export const washCenterX = (y) => LAYOUT.WASH.x0 + LAYOUT.WASH.amp * Math.sin(y / LAYOUT.WASH.wave);

/** Time and moon. The run's clock starts at START_HOUR; moon phase is a setting (0 = new, 0.5 = full), not advanced in a run. */
export const START_HOUR = 20; // illustrative: dusk, when the nocturnal community emerges
export const SIM_HOURS_PER_REAL_S = 1 / 60; // illustrative: one model hour per minute of run time at speed 1 (clock.js may override)
export const MOON_DEFAULT = 0.5;

/** Contract every module agrees on (who calls whom). Each line names the owner file.
 *  - signal.js (core, pure): pursuit-deterrent signals. `detectSnake(prey, snake, d, light)`; `signalFor(sender, snake)` -> {channels,
 *    channel, rangeM}; `snakeResponse(snake, channels, hunger)` -> {action: 'abandon' | 'approach' | 'stay', delayS}; `seismicReach(dM,
 *    inBurrow)` -> 0..1; `ambushGiveUpS`, `hungerAfter`, `strikeOutcome`, `drumBout`.
 *  - clock.js (pure): hour, light (sun + moon), `activity(sp, hour, moon)`, `predatorEfficiency(sp, light)`.
 *  - gud.js (pure): seed-patch grid; `forage(x, y, dt, riskCost)` harvest with diminishing returns; `gudAt(x, y)` = the landscape of fear.
 *  - species.js / tables.js / terrain.js: roster, guild tables, sampler and spawns (as in the river).
 *  - hooks.js: wires the above into sim.js through guarded ARID branches.
 */
export const DRUM_CHANNEL = Channel.SEISMIC;
