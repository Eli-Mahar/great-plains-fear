// Great Plains Fear Model: species roster and matrices (P1-B).
// Wildlife only: no humans, vehicles or other anthropogenic sources (user decision).
// Masses and strata are typical adult values with no source in RESEARCH (illustrative).
// Everything acoustic, D, R values (only the prairie dog -> owl link is sourced, not its value) and DOM overrides is illustrative.
import { Stratum, CallType } from './contracts.js';
import { BIOME } from './biome.js';
import * as SAV from './savanna/species.js';
import * as REEF from './reef/species.js';
import * as AMZ from './amazon/species.js';
import * as ARC from './arctic/species.js';
import * as RIV from './river/species.js';
import * as DES from './desert/species.js';
import * as MG from './mangrove/species.js';
import * as TE from './topend/species.js';
const pick = (plains, sav, reef, amz, arc, riv, des, mg, te) => (BIOME === 'topend' ? te : BIOME === 'mangrove' ? mg : BIOME === 'savanna' ? sav : BIOME === 'reef' ? reef : BIOME === 'amazon' ? amz : BIOME === 'arctic' ? arc : BIOME === 'river' ? riv : BIOME === 'desert' ? des : plains);

const { BURROW, GROUND, GRASS, SHRUB_RIPARIAN, AIR } = Stratum;
const { PREDATOR_VOCAL, ALARM, CONTACT } = CallType;

const call = (type, sl, freqKHz) => ({ type, sl, freqKHz });

function sp(id, name, massKg, stratum, calls, halfLifeS, refuge) {
  return {
    id, name, massKg, stratum, calls, halfLifeS, refuge,
    illustrative: { massKg: true, stratum: true, calls: true, halfLifeS: true, refuge: true },
  };
}

const PLAINS_SPECIES = [
  // Burrow / ground
  // Alarm freqKHz 3.5 is sourced: RESEARCH §4 (Shannon et al. 2020, Behav Ecol 31(2):393-400): broadband 1 to >8 kHz,
  // peak ~3.5 kHz (colony means 3.0-3.6), no difference across noise gradient (P = 0.24). Bark duration ~0.05-0.06 s
  // (documentation only; the model has no duration term). sl 85 stays illustrative (no calibrated call SPL), so
  // illustrative.calls remains true (that flag is per field, not per number).
  sp('black-tailed-prairie-dog', 'Black-tailed prairie dog', 1.0, BURROW, [call(ALARM, 85, 3.5), call(CONTACT, 75, 3.0)], 40, 'burrow'),
  sp('burrowing-owl', 'Burrowing owl', 0.15, GROUND, [call(ALARM, 85, 2.5), call(CONTACT, 80, 1.0)], 40, 'burrow'),
  sp('black-footed-ferret', 'Black-footed ferret', 0.9, BURROW, [call(PREDATOR_VOCAL, 75, 2.0)], 45, 'burrow'),
  sp('thirteen-lined-ground-squirrel', 'Thirteen-lined ground squirrel', 0.2, BURROW, [call(ALARM, 78, 6.0)], 30, 'burrow'),
  sp('prairie-rattlesnake', 'Prairie rattlesnake', 0.8, GROUND, [], 60, 'burrow'),
  // Grass-layer birds
  sp('western-meadowlark', 'Western meadowlark', 0.1, GRASS, [call(ALARM, 85, 4.0), call(CONTACT, 90, 3.5)], 30, 'shrub'),
  sp('grasshopper-sparrow', 'Grasshopper sparrow', 0.017, GRASS, [call(CONTACT, 78, 8.0)], 20, 'flight'),
  sp('horned-lark', 'Horned lark', 0.03, GRASS, [call(ALARM, 80, 6.0), call(CONTACT, 82, 5.0)], 25, 'flight'),
  sp('mountain-plover', 'Mountain plover', 0.1, GRASS, [call(ALARM, 85, 3.0)], 30, 'flight'),
  // Ground mammals
  sp('american-bison', 'American bison', 600, GROUND, [call(CONTACT, 90, 0.1)], 180, 'herd'),
  sp('pronghorn', 'Pronghorn', 50, GROUND, [call(ALARM, 88, 1.0)], 120, 'flight'),
  sp('coyote', 'Coyote', 13, GROUND, [call(PREDATOR_VOCAL, 105, 0.9)], 90, 'flight'),
  sp('swift-fox', 'Swift fox', 2.2, GROUND, [call(CONTACT, 72, 1.0)], 60, 'burrow'),
  sp('american-badger', 'American badger', 7, GROUND, [call(PREDATOR_VOCAL, 80, 0.5)], 90, 'burrow'),
  // Shrub / riparian
  sp('loggerhead-shrike', 'Loggerhead shrike', 0.045, SHRUB_RIPARIAN, [call(PREDATOR_VOCAL, 82, 3.0)], 25, 'shrub'),
  sp('red-tailed-hawk', 'Red-tailed hawk (perched)', 1.1, SHRUB_RIPARIAN, [call(PREDATOR_VOCAL, 95, 2.5)], 60, 'tree'),
  // Air
  sp('ferruginous-hawk', 'Ferruginous hawk', 1.8, AIR, [call(PREDATOR_VOCAL, 93, 2.0)], 60, 'tree'),
  sp('golden-eagle', 'Golden eagle', 4.5, AIR, [call(PREDATOR_VOCAL, 95, 1.8)], 90, 'tree'),
  sp('northern-harrier', 'Northern harrier', 0.4, AIR, [call(PREDATOR_VOCAL, 88, 2.5)], 45, 'shrub'),
  sp('prairie-falcon', 'Prairie falcon', 0.85, AIR, [call(PREDATOR_VOCAL, 92, 3.0)], 60, 'tree'),
];
/** The roster for this biome (biome.js): the plains list above, or src/savanna/species.js. */
export const SPECIES = pick(PLAINS_SPECIES, SAV.SPECIES, REEF.SPECIES, AMZ.SPECIES, ARC.SPECIES, RIV.SPECIES, DES.SPECIES, MG.SPECIES, TE.SPECIES);

export const SPECIES_BY_ID = Object.fromEntries(SPECIES.map((s) => [s.id, s]));
const IDS = SPECIES.map((s) => s.id);

// ---------- D: danger of threat to listener (all illustrative, ordinal 0-1) ----------
const PLAINS_D_SPARSE = {
  'golden-eagle': {
    'black-tailed-prairie-dog': 0.85, 'thirteen-lined-ground-squirrel': 0.8, pronghorn: 0.4, // fawns
    'black-footed-ferret': 0.5, 'swift-fox': 0.3, 'burrowing-owl': 0.4, 'western-meadowlark': 0.4,
    'horned-lark': 0.4, 'mountain-plover': 0.4, 'grasshopper-sparrow': 0.3, coyote: 0.05,
    'loggerhead-shrike': 0.3, 'american-badger': 0.05, 'prairie-rattlesnake': 0.3,
  },
  'ferruginous-hawk': {
    'black-tailed-prairie-dog': 0.7, 'thirteen-lined-ground-squirrel': 0.7, 'burrowing-owl': 0.3,
    'western-meadowlark': 0.3, 'horned-lark': 0.3, 'mountain-plover': 0.3, 'grasshopper-sparrow': 0.25,
    'prairie-rattlesnake': 0.25, 'loggerhead-shrike': 0.2,
  },
  'red-tailed-hawk': {
    'black-tailed-prairie-dog': 0.6, 'thirteen-lined-ground-squirrel': 0.65, 'prairie-rattlesnake': 0.3,
    'western-meadowlark': 0.3, 'horned-lark': 0.3, 'mountain-plover': 0.3, 'grasshopper-sparrow': 0.25,
    'burrowing-owl': 0.2, 'loggerhead-shrike': 0.2,
  },
  'northern-harrier': {
    'western-meadowlark': 0.5, 'horned-lark': 0.5, 'mountain-plover': 0.4, 'grasshopper-sparrow': 0.5,
    'thirteen-lined-ground-squirrel': 0.3, 'black-tailed-prairie-dog': 0.1,
  },
  'prairie-falcon': {
    'western-meadowlark': 0.6, 'horned-lark': 0.6, 'mountain-plover': 0.55, 'grasshopper-sparrow': 0.5,
    'thirteen-lined-ground-squirrel': 0.5, 'black-tailed-prairie-dog': 0.2, 'burrowing-owl': 0.25,
    'loggerhead-shrike': 0.4,
  },
  coyote: {
    'black-tailed-prairie-dog': 0.7, 'thirteen-lined-ground-squirrel': 0.5, pronghorn: 0.4, // fawns
    'swift-fox': 0.6, 'black-footed-ferret': 0.3, 'burrowing-owl': 0.3, 'american-badger': 0.1,
    'western-meadowlark': 0.2, 'horned-lark': 0.2, 'mountain-plover': 0.25, 'grasshopper-sparrow': 0.15,
    'prairie-rattlesnake': 0.1, // american-bison stays 0
  },
  'american-badger': {
    'black-tailed-prairie-dog': 0.8, 'thirteen-lined-ground-squirrel': 0.7, 'burrowing-owl': 0.45,
    'black-footed-ferret': 0.2, 'western-meadowlark': 0.15, 'horned-lark': 0.1,
    'mountain-plover': 0.15, 'grasshopper-sparrow': 0.1, 'prairie-rattlesnake': 0.2, 'swift-fox': 0.1,
  },
  'swift-fox': {
    'thirteen-lined-ground-squirrel': 0.5, 'black-tailed-prairie-dog': 0.15, 'burrowing-owl': 0.15,
    'western-meadowlark': 0.2, 'horned-lark': 0.2, 'mountain-plover': 0.2, 'grasshopper-sparrow': 0.2,
  },
  'black-footed-ferret': {
    'black-tailed-prairie-dog': 0.95, 'thirteen-lined-ground-squirrel': 0.5, 'burrowing-owl': 0.1,
  },
  'prairie-rattlesnake': {
    'black-tailed-prairie-dog': 0.5, // pups
    'burrowing-owl': 0.5, 'thirteen-lined-ground-squirrel': 0.5, 'black-footed-ferret': 0.2,
    'swift-fox': 0.1, 'horned-lark': 0.15, 'mountain-plover': 0.15, 'western-meadowlark': 0.15,
    'grasshopper-sparrow': 0.15, 'american-badger': 0.05, coyote: 0.05, pronghorn: 0.05,
  },
  'loggerhead-shrike': {
    'grasshopper-sparrow': 0.15, 'horned-lark': 0.1, 'western-meadowlark': 0.05,
    'thirteen-lined-ground-squirrel': 0.05,
  },
};
const D_SPARSE = pick(PLAINS_D_SPARSE, SAV.D_SPARSE, REEF.D_SPARSE, AMZ.D_SPARSE, ARC.D_SPARSE, RIV.D_SPARSE, DES.D_SPARSE, MG.D_SPARSE, TE.D_SPARSE);

export const D = {};
for (const t of IDS) {
  D[t] = {};
  for (const l of IDS) D[t][l] = t === l ? 0 : (D_SPARSE[t] && D_SPARSE[t][l]) || 0;
}
for (const t of Object.keys(D_SPARSE)) if (!SPECIES_BY_ID[t]) throw new Error('unknown threat ' + t);

export const THREATS = IDS.filter((t) => IDS.some((l) => D[t][l] > 0));

// ---------- R: eavesdropping reliability caller -> listener ----------
// Defaults (illustrative): 1 same species, 0.3 same stratum, 0.1 otherwise.
const PLAINS_R_OVERRIDES = [
  // §4 Bryan & Wunder 2014: link sourced; value 0.8 illustrative.
  ['black-tailed-prairie-dog', 'burrowing-owl', 0.8],
  // Inferred, not sourced for these species pairs (searched 2026-11-13): raises motivated by heterospecific eavesdropping generally
  // (Magrath 2015, §4). Treat each as a hypothesis.
  ['black-tailed-prairie-dog', 'western-meadowlark', 0.5, true],
  ['black-tailed-prairie-dog', 'horned-lark', 0.5, true],
  ['black-tailed-prairie-dog', 'mountain-plover', 0.5, true],
  ['black-tailed-prairie-dog', 'grasshopper-sparrow', 0.4, true],
  ['black-tailed-prairie-dog', 'thirteen-lined-ground-squirrel', 0.5, true],
  ['thirteen-lined-ground-squirrel', 'black-tailed-prairie-dog', 0.5, true],
  ['burrowing-owl', 'black-tailed-prairie-dog', 0.4, true],
  ['western-meadowlark', 'horned-lark', 0.4, true],
  ['horned-lark', 'western-meadowlark', 0.4, true],
  ['mountain-plover', 'horned-lark', 0.4, true],
  ['mountain-plover', 'western-meadowlark', 0.4, true],
  ['pronghorn', 'american-bison', 0.3, true],
];
const R_OVERRIDES = pick(PLAINS_R_OVERRIDES, SAV.R_OVERRIDES, REEF.R_OVERRIDES, AMZ.R_OVERRIDES, ARC.R_OVERRIDES, RIV.R_OVERRIDES, DES.R_OVERRIDES, MG.R_OVERRIDES, TE.R_OVERRIDES);

export const R = {};
for (const c of IDS) {
  R[c] = {};
  for (const l of IDS) {
    if (c === l) R[c][l] = 1;
    else R[c][l] = SPECIES_BY_ID[c].stratum === SPECIES_BY_ID[l].stratum ? 0.3 : 0.1;
  }
}
for (const [c, l, v] of R_OVERRIDES) R[c][l] = v;

// ---------- DOM: probability a displaces b at a contested resource ----------
// Logistic on ln(massA/massB), shrunk toward 0.5 across classes (§5 Martin & Ghalambor, birds; extrapolated to other taxa, illustrative).
const PLAINS_CLASS = {
  'prairie-rattlesnake': 'Reptilia',
  'black-tailed-prairie-dog': 'Mammalia', 'black-footed-ferret': 'Mammalia',
  'thirteen-lined-ground-squirrel': 'Mammalia', 'american-bison': 'Mammalia', pronghorn: 'Mammalia',
  coyote: 'Mammalia', 'swift-fox': 'Mammalia', 'american-badger': 'Mammalia',
};
const CLASS = pick(PLAINS_CLASS, SAV.CLASS, REEF.CLASS, AMZ.CLASS, ARC.CLASS, RIV.CLASS, DES.CLASS, MG.CLASS, TE.CLASS);
const classOf = (id) => CLASS[id] || 'Aves';
const LOGIT_SLOPE = 1.0; // illustrative
const CROSS_CLASS_SHRINK = 0.5; // illustrative: fraction of the size advantage kept across classes

// Explicit overrides, p = P(first displaces second); all values illustrative.
const PLAINS_DOM_OVERRIDES = [
  // Golden eagles dominate other raptors at carcasses and perches.
  ['golden-eagle', 'ferruginous-hawk', 0.85], // illustrative
  ['golden-eagle', 'red-tailed-hawk', 0.88], // illustrative
  ['golden-eagle', 'prairie-falcon', 0.9], // illustrative
  ['golden-eagle', 'northern-harrier', 0.93], // illustrative
  // Coyotes kill and displace swift foxes (interference competition).
  ['coyote', 'swift-fox', 0.92], // illustrative
  // Badgers are formidable for their mass and usually beat a swift fox.
  ['american-badger', 'swift-fox', 0.85], // illustrative
  // Bison are not displaced by anything at water regardless of mass logistic saturation.
  ['american-bison', 'pronghorn', 0.97], // illustrative
  ['american-bison', 'coyote', 0.98], // illustrative
];
const DOM_OVERRIDES = pick(PLAINS_DOM_OVERRIDES, SAV.DOM_OVERRIDES, REEF.DOM_OVERRIDES, AMZ.DOM_OVERRIDES, ARC.DOM_OVERRIDES, RIV.DOM_OVERRIDES, DES.DOM_OVERRIDES, MG.DOM_OVERRIDES, TE.DOM_OVERRIDES);

export const DOM = {};
for (const a of IDS) {
  DOM[a] = {};
  DOM[a][a] = 0.5;
}
for (let i = 0; i < IDS.length; i++) {
  for (let j = i + 1; j < IDS.length; j++) {
    const a = IDS[i], b = IDS[j];
    const z = LOGIT_SLOPE * Math.log(SPECIES_BY_ID[a].massKg / SPECIES_BY_ID[b].massKg);
    let p = 1 / (1 + Math.exp(-z));
    if (classOf(a) !== classOf(b)) p = 0.5 + (p - 0.5) * CROSS_CLASS_SHRINK;
    DOM[a][b] = p;
    DOM[b][a] = 1 - p;
  }
}
for (const [a, b, p] of DOM_OVERRIDES) {
  DOM[a][b] = p;
  DOM[b][a] = 1 - p;
}

// ---------- Citations: key -> RESEARCH.md section ----------
const PLAINS_CITATIONS = {
  'black-tailed-prairie-dog': '§4 Slobodchikoff (Gunnison\'s, caution); §5 keystone engineer (Duchardt 2021)',
  'black-tailed-prairie-dog:alarm-freq': '§4 Shannon et al. 2020 (peak ~3.5 kHz, bark ~0.05-0.06 s; freq sourced, sl illustrative)',
  'burrowing-owl': '§4 Bryan & Wunder 2014',
  'R:black-tailed-prairie-dog>burrowing-owl': '§4 Bryan & Wunder 2014: link sourced; value 0.8 illustrative',
  'R:black-tailed-prairie-dog>western-meadowlark': '§4 Magrath et al. 2015 (general; pair value illustrative)',
  'R:black-tailed-prairie-dog>horned-lark': '§4 Magrath et al. 2015 (general; pair value illustrative)',
  'R:black-tailed-prairie-dog>mountain-plover': '§4 Magrath et al. 2015 (general; pair value illustrative)',
  'R:black-tailed-prairie-dog>grasshopper-sparrow': '§4 Magrath et al. 2015 (general; pair value illustrative)',
  'R:black-tailed-prairie-dog>thirteen-lined-ground-squirrel': '§4 Magrath et al. 2015 (general; pair value illustrative)',
  'D:golden-eagle>black-tailed-prairie-dog': '§8 illustrative, hand-set from natural history',
  'D:black-footed-ferret>black-tailed-prairie-dog': '§5 (burrow association only); value illustrative (§8)',
  'D:american-badger>black-tailed-prairie-dog': '§8 illustrative',
  'D:coyote>black-tailed-prairie-dog': '§8 illustrative',
  'D:coyote>pronghorn': '§8 illustrative (fawn predation)',
  'D:golden-eagle>pronghorn': '§8 illustrative (fawn predation)',
  'D:prairie-rattlesnake>black-tailed-prairie-dog': '§8 illustrative (pups)',
  'D:prairie-rattlesnake>burrowing-owl': '§8 illustrative',
  DOM: '§5 Martin & Ghalambor (birds; extrapolated to other taxa, illustrative)',
};
export const CITATIONS = pick(PLAINS_CITATIONS, { ...SAV.CITATIONS, DOM: PLAINS_CITATIONS.DOM }, { ...REEF.CITATIONS, DOM: PLAINS_CITATIONS.DOM }, { ...AMZ.CITATIONS, DOM: PLAINS_CITATIONS.DOM }, { ...ARC.CITATIONS, DOM: PLAINS_CITATIONS.DOM }, { ...RIV.CITATIONS, DOM: PLAINS_CITATIONS.DOM }, { ...DES.CITATIONS, DOM: PLAINS_CITATIONS.DOM }, { ...MG.CITATIONS, DOM: PLAINS_CITATIONS.DOM }, { ...TE.CITATIONS, DOM: PLAINS_CITATIONS.DOM });
for (const s of SPECIES) if (!CITATIONS[s.id]) CITATIONS[s.id] = 'typical adult masses; no source in RESEARCH (illustrative)';

// ---------- Helpers ----------
export function defaultCall(speciesId) {
  const s = SPECIES_BY_ID[speciesId];
  return s && s.calls.length ? s.calls[0] : null;
}
export function alarmCall(speciesId) {
  const s = SPECIES_BY_ID[speciesId];
  return (s && s.calls.find((c) => c.type === CallType.ALARM)) || null;
}
