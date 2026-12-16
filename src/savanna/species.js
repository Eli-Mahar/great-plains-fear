// African savanna biome: species roster and matrices (P1-B equivalent).
// Savanna community mapped 1:1 to plains roster. Mirrors src/species.js exactly (same helpers, same formats);
// species.js builds D, R and DOM from these inputs when BIOME is 'savanna'. Wildlife only: no humans or livestock.
import { Stratum, CallType } from '../contracts.js';

const { BURROW, GROUND, GRASS, SHRUB_RIPARIAN, AIR } = Stratum;
const { PREDATOR_VOCAL, ALARM, CONTACT } = CallType;

const call = (type, sl, freqKHz) => ({ type, sl, freqKHz });

function sp(id, name, massKg, stratum, calls, halfLifeS, refuge) {
  return {
    id, name, massKg, stratum, calls, halfLifeS, refuge,
    illustrative: { massKg: true, stratum: true, calls: true, halfLifeS: true, refuge: true },
  };
}

// Burrow / ground / sentinels
// Meerkat alarm calls vary with predator type and urgency (Manser 2001, Proc R Soc B 268:2315, RESEARCH §13).
// Peak frequencies typically 1-10 kHz (illustrative sl, freqKHz).
/** Mirrors species.js SPECIES (use the same sp() and call() helpers, copied). */
export const SPECIES = [
  // Burrow / ground
  sp('meerkat', 'Meerkat', 0.7, BURROW, [call(ALARM, 85, 3.5), call(CONTACT, 75, 3.0)], 40, 'burrow'),
  sp('ant-eating-chat', 'Southern ant-eating chat', 0.08, GROUND, [call(ALARM, 85, 2.5), call(CONTACT, 80, 1.0)], 40, 'burrow'),
  sp('striped-polecat', 'Striped polecat', 1.2, BURROW, [call(PREDATOR_VOCAL, 75, 2.0)], 45, 'burrow'),
  sp('cape-ground-squirrel', 'Cape ground squirrel', 0.2, BURROW, [call(ALARM, 78, 6.0)], 30, 'burrow'),
  sp('puff-adder', 'Puff adder', 0.8, GROUND, [], 60, 'burrow'),
  // Grass-layer birds
  sp('rufous-naped-lark', 'Rufous-naped lark', 0.1, GRASS, [call(ALARM, 85, 4.0), call(CONTACT, 90, 3.5)], 30, 'shrub'),
  sp('zitting-cisticola', 'Zitting cisticola', 0.015, GRASS, [call(CONTACT, 78, 8.0)], 20, 'flight'),
  sp('red-capped-lark', 'Red-capped lark', 0.025, GRASS, [call(ALARM, 80, 6.0), call(CONTACT, 82, 5.0)], 25, 'flight'),
  sp('crowned-lapwing', 'Crowned lapwing', 0.1, GRASS, [call(ALARM, 85, 3.0)], 30, 'flight'),
  // Ground mammals
  sp('african-buffalo', 'African buffalo', 650, GROUND, [call(CONTACT, 90, 0.1)], 180, 'herd'),
  sp('impala', 'Impala', 50, GROUND, [call(ALARM, 88, 1.0)], 120, 'flight'),
  sp('black-backed-jackal', 'Black-backed jackal', 8, GROUND, [call(PREDATOR_VOCAL, 105, 0.9)], 90, 'flight'),
  sp('bat-eared-fox', 'Bat-eared fox', 2.0, GROUND, [call(CONTACT, 72, 1.0)], 60, 'burrow'),
  sp('honey-badger', 'Honey badger', 12, GROUND, [call(PREDATOR_VOCAL, 80, 0.5)], 90, 'burrow'),
  // Shrub / riparian
  sp('southern-fiscal', 'Southern fiscal', 0.04, SHRUB_RIPARIAN, [call(PREDATOR_VOCAL, 82, 3.0)], 25, 'shrub'),
  sp('augur-buzzard', 'Augur buzzard (perched)', 2.2, SHRUB_RIPARIAN, [call(PREDATOR_VOCAL, 95, 2.5)], 60, 'tree'),
  // Air
  sp('tawny-eagle', 'Tawny eagle', 2.0, AIR, [call(PREDATOR_VOCAL, 93, 2.0)], 60, 'tree'),
  sp('martial-eagle', 'Martial eagle', 4.5, AIR, [call(PREDATOR_VOCAL, 95, 1.8)], 90, 'tree'),
  sp('pallid-harrier', 'Pallid harrier', 0.35, AIR, [call(PREDATOR_VOCAL, 88, 2.5)], 45, 'shrub'),
  sp('lanner-falcon', 'Lanner falcon', 0.85, AIR, [call(PREDATOR_VOCAL, 92, 3.0)], 60, 'tree'),
];

/** Mirrors species.js D_SPARSE. */
export const D_SPARSE = {
  'martial-eagle': {
    meerkat: 0.85, 'cape-ground-squirrel': 0.8, impala: 0.4, // calves
    'striped-polecat': 0.5, 'bat-eared-fox': 0.3, 'ant-eating-chat': 0.4, 'rufous-naped-lark': 0.4,
    'red-capped-lark': 0.4, 'crowned-lapwing': 0.4, 'zitting-cisticola': 0.3, 'black-backed-jackal': 0.05,
    'southern-fiscal': 0.3, 'honey-badger': 0.05, 'puff-adder': 0.3,
  },
  'tawny-eagle': {
    meerkat: 0.7, 'cape-ground-squirrel': 0.7, 'ant-eating-chat': 0.3,
    'rufous-naped-lark': 0.3, 'red-capped-lark': 0.3, 'crowned-lapwing': 0.3, 'zitting-cisticola': 0.25,
    'puff-adder': 0.25, 'southern-fiscal': 0.2,
  },
  'augur-buzzard': {
    meerkat: 0.6, 'cape-ground-squirrel': 0.65, 'puff-adder': 0.3,
    'rufous-naped-lark': 0.3, 'red-capped-lark': 0.3, 'crowned-lapwing': 0.3, 'zitting-cisticola': 0.25,
    'ant-eating-chat': 0.2, 'southern-fiscal': 0.2,
  },
  'pallid-harrier': {
    'rufous-naped-lark': 0.5, 'red-capped-lark': 0.5, 'crowned-lapwing': 0.4, 'zitting-cisticola': 0.5,
    'cape-ground-squirrel': 0.3, meerkat: 0.1,
  },
  'lanner-falcon': {
    'rufous-naped-lark': 0.6, 'red-capped-lark': 0.6, 'crowned-lapwing': 0.55, 'zitting-cisticola': 0.5,
    'cape-ground-squirrel': 0.5, meerkat: 0.2, 'ant-eating-chat': 0.25,
    'southern-fiscal': 0.4,
  },
  'black-backed-jackal': {
    meerkat: 0.7, 'cape-ground-squirrel': 0.5, impala: 0.1, // impala 0.1 (was 0.4): jackals take ungulate fawns, not adults (Krofel 2007; RESEARCH §13); the roster has no age classes
    'bat-eared-fox': 0.6, 'striped-polecat': 0.3, 'ant-eating-chat': 0.3, 'honey-badger': 0.1,
    'rufous-naped-lark': 0.2, 'red-capped-lark': 0.2, 'crowned-lapwing': 0.25, 'zitting-cisticola': 0.15,
    'puff-adder': 0.1, // 'african-buffalo' stays 0
  },
  'honey-badger': {
    meerkat: 0.8, 'cape-ground-squirrel': 0.7, 'ant-eating-chat': 0.45,
    'striped-polecat': 0.2, 'rufous-naped-lark': 0.15, 'red-capped-lark': 0.1,
    'crowned-lapwing': 0.15, 'zitting-cisticola': 0.1, 'puff-adder': 0.2, 'bat-eared-fox': 0.1,
  },
  // bat-eared fox: no row. It is an insectivore (harvester termites, beetles; RESEARCH §13), unlike the swift fox it stands in for,
  // so nothing in this roster treats it as a threat. It stays prey of jackals and eagles.
  'striped-polecat': {
    meerkat: 0.1, 'cape-ground-squirrel': 0.5, 'ant-eating-chat': 0.1, // meerkat 0.1 (was 0.95, copied from ferret -> prairie dog; no source for polecats hunting meerkats; 1.9.0)
  },
  'puff-adder': {
    meerkat: 0.5, // pups
    'ant-eating-chat': 0.5, 'cape-ground-squirrel': 0.5, 'striped-polecat': 0.2,
    'bat-eared-fox': 0.1, 'red-capped-lark': 0.15, 'crowned-lapwing': 0.15, 'rufous-naped-lark': 0.15,
    'zitting-cisticola': 0.15, 'honey-badger': 0.05, 'black-backed-jackal': 0.05, impala: 0.05,
  },
  'southern-fiscal': {
    'zitting-cisticola': 0.15, 'red-capped-lark': 0.1, 'rufous-naped-lark': 0.05,
    'cape-ground-squirrel': 0.05,
  },
};

/** Mirrors species.js R_OVERRIDES. */
export const R_OVERRIDES = [
  // Illustrative: this pair is not documented; motivated by heterospecific eavesdropping generally (Magrath 2015, §13).
  ['meerkat', 'ant-eating-chat', 0.8, true],
  // Illustrative raises, motivated by heterospecific eavesdropping generally (Magrath 2015, §4).
  ['meerkat', 'rufous-naped-lark', 0.5, true],
  ['meerkat', 'red-capped-lark', 0.5, true],
  ['meerkat', 'crowned-lapwing', 0.5, true],
  ['meerkat', 'zitting-cisticola', 0.4, true],
  ['meerkat', 'cape-ground-squirrel', 0.5, true],
  ['cape-ground-squirrel', 'meerkat', 0.5, true],
  ['ant-eating-chat', 'meerkat', 0.4, true],
  ['rufous-naped-lark', 'red-capped-lark', 0.4, true],
  ['red-capped-lark', 'rufous-naped-lark', 0.4, true],
  ['crowned-lapwing', 'red-capped-lark', 0.4, true],
  ['crowned-lapwing', 'rufous-naped-lark', 0.4, true],
  ['impala', 'african-buffalo', 0.3, true],
];

/** Mirrors species.js CLASS (non-birds; unlisted ids count as Aves). */
export const CLASS = {
  'puff-adder': 'Reptilia',
  meerkat: 'Mammalia', 'striped-polecat': 'Mammalia',
  'cape-ground-squirrel': 'Mammalia', 'african-buffalo': 'Mammalia', impala: 'Mammalia',
  'black-backed-jackal': 'Mammalia', 'bat-eared-fox': 'Mammalia', 'honey-badger': 'Mammalia',
};

/** Mirrors species.js DOM_OVERRIDES. */
export const DOM_OVERRIDES = [
  // Martial eagle dominates other raptors at carcasses and perches.
  ['martial-eagle', 'tawny-eagle', 0.85], // illustrative
  ['martial-eagle', 'augur-buzzard', 0.88], // illustrative
  ['martial-eagle', 'lanner-falcon', 0.9], // illustrative
  ['martial-eagle', 'pallid-harrier', 0.93], // illustrative
  // Jackals kill and displace bat-eared foxes (interference competition).
  ['black-backed-jackal', 'bat-eared-fox', 0.92], // illustrative
  // Honey badgers dominate bat-eared fox (formidable for their mass).
  ['honey-badger', 'bat-eared-fox', 0.85], // illustrative
  // Buffalo are not displaced by anything at water regardless of mass.
  ['african-buffalo', 'impala', 0.97], // illustrative
  ['african-buffalo', 'black-backed-jackal', 0.98], // illustrative
];

/** Mirrors species.js CITATIONS entries for this roster. */
export const CITATIONS = {
  meerkat: '§13 Manser 2001, Proc R Soc B 268:2315 (calls vary with predator type and urgency; masses illustrative)',
  'meerkat:alarm-freq': '§13 Manser 2001 (call structure varies with predator type and urgency; freq illustrative)',
  'ant-eating-chat': '§13 illustrative (sentinel bird analogue to burrowing owl)',
  'R:meerkat>ant-eating-chat': '§13 Magrath et al. 2015 (heterospecific eavesdropping is widespread; this pair is not documented); value 0.8 illustrative',
  'R:meerkat>rufous-naped-lark': '§13 Magrath et al. 2015 (general; pair value illustrative)',
  'R:meerkat>red-capped-lark': '§13 Magrath et al. 2015 (general; pair value illustrative)',
  'R:meerkat>crowned-lapwing': '§13 Magrath et al. 2015 (general; pair value illustrative)',
  'R:meerkat>zitting-cisticola': '§13 Magrath et al. 2015 (general; pair value illustrative)',
  'R:meerkat>cape-ground-squirrel': '§13 Magrath et al. 2015 (general; pair value illustrative)',
  'D:martial-eagle>meerkat': '§13 illustrative, hand-set from natural history',
  'D:striped-polecat>meerkat': '§13 (burrow association only); value illustrative',
  'D:honey-badger>meerkat': '§13 illustrative',
  'D:black-backed-jackal>meerkat': '§13 illustrative',
  'D:black-backed-jackal>impala': '§13 illustrative (lamb predation)',
  'D:martial-eagle>impala': '§13 illustrative (calf predation)',
  'D:puff-adder>meerkat': '§13 illustrative (pups)',
  'D:puff-adder>ant-eating-chat': '§13 illustrative',
  'bat-eared-fox': '§13 insectivore (termites and beetles): no danger row, unlike the swift fox; mass illustrative',
};
for (const s of SPECIES) if (!CITATIONS[s.id]) CITATIONS[s.id] = 'typical adult masses; no source in RESEARCH (illustrative)';
