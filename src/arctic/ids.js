// Arctic biome: the shared ids, habitats and contract every src/arctic module agrees on (docs/ARCTIC-PLAN.md §9). Owned by the lead;
// workers import, never edit. Pure data, no imports, so any module can use it without a cycle. Values illustrative unless RESEARCH §17 is cited.

/** Species ids (kebab-case, never overlapping the plains, savanna, reef or Amazon ids). Roster from ARCTIC-PLAN §4 (release one). */
export const ID = Object.freeze({
  BROWN_LEMMING: 'brown-lemming', // Lemmus trimucronatus: subnivean in winter and spring, wet lowland (RESEARCH §17.1, §17.3)
  COLLARED_LEMMING: 'collared-lemming', // Dicrostonyx groenlandicus: drier, higher ground (§17.1)
  PTARMIGAN: 'rock-ptarmigan', // Lagopus muta: surface prey and alarm caller (alarm structure still to check, §17.6)
  BUNTING: 'snow-bunting', // Plectrophenax nivalis: arrives during the melt
  GOOSE: 'greater-snow-goose', // Anser caerulescens atlanticus: nests near snowy owls (Tremblay 1997, Bêty 2001; §17.9)
  FOX: 'arctic-fox', // Vulpes lagopus: listens through the snow, plunges or digs (§17.2, §17.3, §17.9)
  ERMINE: 'ermine', // Mustela erminea: hunts inside the snowpack, success independent of depth (§17.3)
  OWL: 'snowy-owl', // Bubo scandiacus: lemming specialist, hunts the surface (§17.5)
  HAWK: 'rough-legged-hawk', // Buteo lagopus: surface hunter after the melt
  JAEGER: 'long-tailed-jaeger', // Stercorarius longicaudus: surface hunter and nest predator after the melt
  // Depth pass (1.13.0, ARCTIC-PLAN §12; evidence docs/research-drafts/arctic-depth.md, RESEARCH §17.10)
  LONGSPUR: 'lapland-longspur', // Calcarius lapponicus: ground nester, alternative prey whose nest success tracks the lemming cycle
  PLOVER: 'american-golden-plover', // Pluvialis dominica: nest defender with distraction displays; conspicuous neighbour (Giroux 2016)
  SANDPIPER: 'bairds-sandpiper', // Calidris bairdii: small ground-nesting shorebird, a plover neighbour (beacon effect target)
  GULL: 'glaucous-gull', // Larus hyperboreus: islet nester, mobber, goose-egg predator when parents are away (Bêty 2002)
  PJAEGER: 'parasitic-jaeger', // Stercorarius parasiticus: goose-colony egg predator with the fox (Bêty 2002)
  RAVEN: 'common-raven', // Corvus corax: scavenger and fox-cache raider (Careau 2007)
  GYRFALCON: 'gyrfalcon', // Falco rusticolus: ptarmigan specialist, fast aerial pursuit
  HARE: 'arctic-hare', // Lepus arcticus: upland grazer in groups (Ellesmere-type upland; not a Bylot species)
  MUSKOX: 'muskox', // Ovibos moschatus: groups on detection and faces wolves (Mech 2007; Ellesmere-type upland)
  WOLF: 'arctic-wolf', // Canis lupus arctos: pack hunter of muskox and hare (Mech 2007)
});

/** All ids in roster order. */
export const IDS = Object.freeze(Object.values(ID));

/** Lemmings: the animals that live under the snow while it is deep enough (snow.js isSubnivean). */
export const SUBNIVEAN = Object.freeze([ID.BROWN_LEMMING, ID.COLLARED_LEMMING]);
/** Hunters that reach prey under the snow: the fox from above (listen, plunge or dig), the ermine from inside. */
export const SNOW_HUNTERS = Object.freeze([ID.FOX, ID.ERMINE]);
/** Hunters that take only prey on the surface (they cannot see or reach a lemming under the snow). */
export const SURFACE_HUNTERS = Object.freeze([ID.OWL, ID.HAWK, ID.JAEGER, ID.GYRFALCON, ID.WOLF]);
/** Ground nesters whose nest (eggs) is a fixed target separate from the bird (nests.js). The parent's distance from the nest sets attack success. */
export const NESTERS = Object.freeze([ID.GOOSE, ID.PLOVER, ID.SANDPIPER, ID.LONGSPUR, ID.PTARMIGAN]);
/** Animals that take eggs from unattended nests (nests.js; Bêty 2002: fox and parasitic jaeger 75-94% of goose-egg loss, gull and raven <13%). */
export const EGG_PREDATORS = Object.freeze([ID.FOX, ID.PJAEGER, ID.JAEGER, ID.GULL, ID.RAVEN]);
/** Conspicuous nest defenders whose displays draw predators to neighbours (Giroux 2016: the beacon effect). */
export const BEACONS = Object.freeze([ID.PLOVER]);
/** Herd that forms a defensive group against the pack hunter (herd.js; Mech 2007). */
export const RING_HERD = Object.freeze([ID.MUSKOX]);
/** Pack hunter. */
export const PACK = Object.freeze([ID.WOLF]);
/** Lemming phase of the cycle (a user control): predators switch onto eggs in a crash (Bêty 2002). */
export const LemmingPhase = Object.freeze({ PEAK: 'peak', CRASH: 'crash' });
/** Birds that arrive during the melt: absent (parked off-stage, `a.away = true`) until the melt fraction passes this. Illustrative. */
export const ARRIVE_AT = Object.freeze({ [ID.BUNTING]: 0.25, [ID.HAWK]: 0.45, [ID.JAEGER]: 0.55,
  [ID.LONGSPUR]: 0.3, [ID.PLOVER]: 0.4, [ID.SANDPIPER]: 0.4, [ID.GULL]: 0.35, [ID.PJAEGER]: 0.5 }); // depth pass: illustrative

/** Habitats of the synthetic Bylot-type tundra valley (ARCTIC-PLAN §4). */
export const Habitat = Object.freeze({
  MESIC: 'mesic', // hummocky upland tundra: collared lemmings, ptarmigan
  WET: 'wet', // sedge meadows and polygons in the lows: brown lemmings, geese
  RIDGE: 'ridge', // wind-scoured crests: thin snow, melt early
  DRIFT: 'drift', // lee drifts below ridges and banks: deep snow, melt last
  GRAVEL: 'gravel', // river bars
  WATER: 'water', // lake and river
});

/**
 * Contract between the Arctic modules (lead, 2026-11-13):
 * - terrain.js sample(x, y) returns the plains contract fields { dtm, veg, cover, ... } plus { habitat, snow0Cm, hardness0 }, where
 *   snow0Cm and hardness0 are the late-winter snowpack (melt 0) from snow.js createSnowpack. terrain.js also exports snowpack()
 *   (the shared createSnowpack instance; hooks call .at(x, y, melt)), owlNests() [{x, y}], gooseColony() {x, y, r}, pools(),
 *   allFeatures(), spawnAll(seed), SCRIPT.
 * - Animal flags set by hooks.js each step: a.sub (true while a lemming or a hunting ermine is under the snow), a.away (a migrant not
 *   yet arrived). sim.js treats a.sub and a.away animals as untargetable by ordinary hunting and invisible to surface scouting.
 * - Every Arctic call travels on the 'tundra' channel (cues.js): air sound, plus snow.js snowLossAtDb once when exactly one end is under
 *   the snow (the split alarm network, ARCTIC-PLAN §5 item 5).
 */
export const CHANNEL = 'tundra';

/** Flight height while hunting or travelling [low, high] (m); ground animals have none. Illustrative. */
export const FLY_ALT = Object.freeze({
  [ID.OWL]: [3, 12], // snowy owls hunt from low perches and short flights (illustrative)
  [ID.HAWK]: [10, 30], // rough-legs hover-hunt (illustrative)
  [ID.JAEGER]: [5, 20], // illustrative
  [ID.PJAEGER]: [5, 20], // illustrative
  [ID.GULL]: [8, 25], // illustrative
  [ID.RAVEN]: [10, 30], // illustrative
  [ID.GYRFALCON]: [15, 40], // illustrative
});
