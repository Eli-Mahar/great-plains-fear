// Top End tropical savanna biome (northern Australia): the shared ids, habitats, fire grid, season clock and contract every src/topend
// module agrees on (docs/TOPEND-PLAN.md). Owned by the lead; workers import, never edit. Pure data and tiny pure helpers, no imports, so
// any module can use it without a cycle. Values are illustrative unless RESEARCH §22 is cited. The site is synthetic (a Kakadu-type
// eucalypt savanna with a sandstone rise, a monsoon-forest patch and a seasonal creek; no real coordinates).

/** Species ids (kebab-case, never overlapping the other biomes' ids). Roster: TOPEND-PLAN §4. */
export const ID = Object.freeze({
  // Ground prey that live in the grass and lose it to fire
  PALE_RAT: 'pale-field-rat', // Rattus tunneyi: grass-cover rodent, burrows; one of the cats' main prey on fresh scars
  DELICATE_MOUSE: 'delicate-mouse', // Pseudomys delicatulus: tiny, open-ground tolerant
  MELOMYS: 'grassland-melomys', // Melomys burtoni: climbs grass stems; cover-dependent
  BANDICOOT: 'northern-brown-bandicoot', // Isoodon macrourus: digs, needs dense ground cover by day
  QUOLL: 'northern-quoll', // Dasyurus hallucatus: small carnivorous marsupial; prey of cats and dingoes, hunts insects itself
  FRILLNECK: 'frill-necked-lizard', // Chlamydosaurus kingii: sits on trunks, runs bipedally to a tree; display when cornered
  // Grazers drawn to green pick on burnt ground
  WALLABY: 'agile-wallaby', // Notamacropus agilis: foot-thump alarm; grazes regrowth on fire scars
  WALLAROO: 'antilopine-wallaroo', // Osphranter antilopinus: open-woodland grazer, groups
  // Ground birds
  PIGEON: 'partridge-pigeon', // Geophaps smithii: ground-feeding, freezes then flushes; declining with fire regime
  CURLEW: 'bush-stone-curlew', // Burhinus grallarius: cryptic freeze-crouch; loud night caller
  QUAIL: 'brown-quail', // Synoicus ypsilophorus: covey in grass; flushes at the fire front
  // Sentinels and small hunters
  MAGPIE_LARK: 'magpie-lark', // Grallina cyanoleuca: open-ground forager, mobs raptors (alarm source)
  FRIARBIRD: 'silver-crowned-friarbird', // Philemon argenticeps: loud canopy honeyeater, mobs and alarm-calls
  KOOKABURRA: 'blue-winged-kookaburra', // Dacelo leachii: perch-and-pounce on lizards, rodents and insects; attends fire edges
  // Fire-foraging raptors ("firehawks")
  BLACK_KITE: 'black-kite', // Milvus migrans: gathers in numbers at fire fronts and smoke, hawks flushed animals
  WHISTLING_KITE: 'whistling-kite', // Haliastur sphenurus: fire forager; one of the species reported carrying burning sticks
  BROWN_FALCON: 'brown-falcon', // Falco berigora: fire forager; perch-and-drop and front hawking; reported stick-carrier
  WEDGE_TAIL: 'wedge-tailed-eagle', // Aquila audax: large raptor; wallabies and bandicoots; not a front specialist
  // Ground predators
  DINGO: 'dingo', // Canis dingo: apex; hunts wallabies and suppresses cats
  CAT: 'feral-cat', // Felis catus: moves to fresh fire scars, far better killer in open ground
  KING_BROWN: 'mulga-snake', // Pseudechis australis: active forager in grass and burrows
  GOANNA: 'yellow-spotted-monitor', // Varanus panoptes: active forager, digs out burrows; attends burnt ground
});

/** All ids in roster order. */
export const IDS = Object.freeze(Object.values(ID));

/** Groups the modules key on. */
export const FIRE_FORAGERS = Object.freeze([ID.BLACK_KITE, ID.WHISTLING_KITE, ID.BROWN_FALCON, ID.KOOKABURRA]); // drawn to smoke and the front
export const STICK_CARRIERS = Object.freeze([ID.BLACK_KITE, ID.WHISTLING_KITE, ID.BROWN_FALCON]); // the firehawk hypothesis (toggle, off)
export const SCAR_HUNTERS = Object.freeze([ID.CAT, ID.DINGO, ID.GOANNA, ID.WEDGE_TAIL]); // hunt better where cover has burnt
export const COVER_PREY = Object.freeze([ID.PALE_RAT, ID.DELICATE_MOUSE, ID.MELOMYS, ID.BANDICOOT, ID.QUOLL, ID.PIGEON, ID.QUAIL, ID.CURLEW]);
export const GRAZERS = Object.freeze([ID.WALLABY, ID.WALLAROO]); // drawn to green pick on scars older than GREEN_PICK_H
export const BURROWERS = Object.freeze([ID.PALE_RAT, ID.DELICATE_MOUSE, ID.BANDICOOT, ID.QUOLL]); // can go below ground as the front passes
export const CLIMBERS = Object.freeze([ID.FRILLNECK, ID.MELOMYS, ID.QUOLL]); // escape upward (trunks, stems, hollows)
export const AERIAL = Object.freeze([ID.BLACK_KITE, ID.WHISTLING_KITE, ID.BROWN_FALCON, ID.WEDGE_TAIL, ID.KOOKABURRA, ID.FRIARBIRD, ID.MAGPIE_LARK]);
/** Intraguild fear: cats avoid dingoes (the mesopredator release question). */
export const CAT_FEARS = Object.freeze([ID.DINGO]);

/** Habitats. */
export const Habitat = Object.freeze({
  WOODLAND: 'eucalypt-woodland', // Eucalyptus miniata / tetrodonta open forest over tall annual sorghum grass: the fire-carrying matrix
  GRASSLAND: 'grassland', // open floodplain-edge grassland (tall grass, few trees): fastest fire
  ROCK: 'sandstone', // sandstone rise: spinifex hummocks, rock cracks as refuges; burns patchily
  MONSOON: 'monsoon-forest', // closed-canopy fire-sensitive patch: does not carry fire; a refuge
  CREEK: 'creek', // seasonal creek line with paperbarks; a fire break when wet
  TRACK: 'track', // a graded vehicle track: a fire break (early-dry burns are lit from tracks)
});

/** Fire cell states (fire.js owns the automaton). */
export const Burn = Object.freeze({
  UNBURNT: 0,
  BURNING: 1, // the front: flame and heat; animals avoid the cell
  BURNT: 2, // black ground; cover gone; ages (burntAge) toward regrowth
  UNBURNABLE: 3, // monsoon forest, creek water, track, bare rock
});

/** The fire grid laid over the 2 km frame. */
export const FIRE_GRID = Object.freeze({ CELL_M: 10, N: 200, X0: -1000, Y0: -1000 }); // 200 x 200 cells, x/y of cell (0,0)'s corner
export const cellOf = (x, y) => {
  const i = Math.floor((x - FIRE_GRID.X0) / FIRE_GRID.CELL_M), j = Math.floor((y - FIRE_GRID.Y0) / FIRE_GRID.CELL_M);
  return i < 0 || j < 0 || i >= FIRE_GRID.N || j >= FIRE_GRID.N ? -1 : j * FIRE_GRID.N + i;
};

/** Seasons: fire in the Top End is set by when in the dry season it burns. */
export const Season = Object.freeze({
  EARLY_DRY: 'early-dry', // May-July: grass partly cured, cool patchy fires, many lit deliberately from tracks (management burns)
  LATE_DRY: 'late-dry', // Aug-Nov: fully cured fuel, hot extensive fires, fast heads, tall flames
});

/** The frame layout (terrain.js owns shapes; these are the anchors other modules may read). +y is north; wind default from the SE. */
export const FRAME_HALF_M = 1000;
export const LAYOUT = Object.freeze({
  ROCK: Object.freeze({ cx: -520, cy: 480, r: 300 }), // sandstone rise in the north-west
  MONSOON: Object.freeze({ cx: 420, cy: -380, r: 150 }), // closed patch at a spring line in the south-east
  CREEK: Object.freeze({ x0: 60, amp: 140, wave: 300, half: 6 }), // runs north-south, x = x0 + amp sin(y / wave)
  TRACK: Object.freeze({ y: -620, half: 3 }), // east-west graded track in the south (ignition line for an early-dry burn)
  GRASSLAND: Object.freeze({ cx: 560, cy: 520, r: 260 }), // open grass in the north-east
});
export const creekCenterX = (y) => LAYOUT.CREEK.x0 + LAYOUT.CREEK.amp * Math.sin(y / LAYOUT.CREEK.wave);

/** Clock: the fire runs in sim seconds (1:1), so spread rates stay physical (0.1-2 m/s, Williams & Cook 2001; RESEARCH §22.5). Old scars
 *  are made with `preburn(..., ageS)` instead of being simulated. Byram I = H w r with H 20,000 kJ/kg and the Kapalga mean intensities
 *  (early ~2000 kW/m, late ~8000 kW/m) gives head rates of roughly 0.3 m/s (early, ~3 t/ha) and 0.7 m/s (late, ~6 t/ha): derived. */
export const SPREAD = Object.freeze({
  [Season.EARLY_DRY]: Object.freeze({ headMs: 0.3, fuelTHa: 3, intensityKWm: 2000, flameM: 0.8, patchy: true }),
  [Season.LATE_DRY]: Object.freeze({ headMs: 0.7, fuelTHa: 6, intensityKWm: 8000, flameM: 3, patchy: false }),
});
/** Scar age after which grazers find green pick there (illustrative until RESEARCH §22). */
export const GREEN_PICK_S = 72 * 3600;
/** Cats select scars under 90 days old after intense fire (McGregor 2014; RESEARCH §22.2); otherwise avoid burnt ground. */
export const SCAR_FRESH_S = 90 * 86400;
/** Cat hunt success by prey exposure (McGregor 2015, 101 hunts: 70% open, 17% dense grass or complex rock; RESEARCH §22.2). */
export const CAT_SUCCESS = Object.freeze({ OPEN: 0.70, COVER: 0.17 });

/** Contract every module agrees on (who calls whom). TOPEND-PLAN §5 and §8b give the details.
 *  - fire.js (core, pure): `createFire({ seed, season, wind:{dirDeg,speedMs}, fuelAt(x,y)->0..1, burnableAt(x,y)->bool })` -> fire with
 *    `ignite(x, y)`, `igniteLine(x0,y0,x1,y1)`, `step(dtS)`, `stateAt(x, y)` (Burn), `burntAgeAt(x, y)` (s, Infinity if never),
 *    `coverFactor(x, y)` (0..1 multiplier on cover: 1 unburnt, ~0.05 just burnt, regrowing with age), `front()` [{x,y}] burning cells
 *    (sampled, at most 400), `frontDistance(x, y)` (m to nearest burning cell, Infinity if none), `heading(x, y)` (unit vector the fire
 *    is moving at the nearest front point), `smoke()` [{x, y, h, r, strength}] plume columns drifting downwind, `smokeCue(x, y, alt)`
 *    0..1 detectability of the fire for a forager at a point, `stats()` {burning, burnt, unburnt, areaBurntHa, headRateMs}, `snapshot()`
 *    -> {nx, ny, cell, x0, y0, state: Uint8Array, age: Float32Array}; `preburn(polygonOrFn, ageS)` makes an old scar.
 *    Deterministic for a seed. Rate of spread from season, wind, fuel and slope; spot fires (ember throw) downwind in the late dry only.
 *  - forage.js (core, pure): fire-front foraging. `frontFlush(prey, fire)` -> {flushP, dir} (prey ahead of the front are flushed into the
 *    open); `forageTarget(raptor, fire, rng)` -> {x, y, alt} station downwind of / above the front; `hawkSuccess(raptorSp, preySp, flushed)`;
 *    `stickCarry(raptor, fire, rng)` -> {x, y} | null (firehawk spot ignition up to STICK_MAX_M ahead of the front; only when the toggle is on);
 *    `scarPull(predSp, fire, x, y)` -> {x, y, w} best fresh-scar target within range for a scar hunter; `openSuccessMult(coverFactor)`.
 *  - species.js / tables.js / terrain.js / appearance.js: roster, guild tables, sampler (plains contract with cover multiplied by the live
 *    fire's coverFactor), refuges (burrows, rock cracks, trees), spawns.
 *  - hooks.js / wire.js: wire the above into sim.js through guarded PYRIC branches; `sim.topend()` per §8b.
 */
