// Upper Mississippi River biome: per-species tables merged into the plains tables (the ids never overlap), plus the river-only tables the cue
// model and the capture hooks read (CUE_R, CUE_R_LEARNED, CUE_ATTRACT, CUE_RELEASE_CM2, ATTACK_SUCCESS). Pure data, no imports beyond contracts.js
// and ids.js, so biome.js, sim.js, behave.js, ecology.js and look.js can import it without a cycle. Same export shape as src/arctic/tables.js.
// Every value is illustrative unless RESEARCH §18 is cited; §18 gives directions (cue thresholds and active space for a minnow, Pfeiffer's
// cross-family direction, Wisenden 2023 for the learned-recognition split), not per-species magnitudes.
//
// Tables deliberately omitted (no river counterpart in release one): reef water/smell/electric tables, Amazon FLOCK/RELAY, Arctic RUN_S/LISTEN. THIRSTY and
// TRAITS are exported empty (the animals live at the water: no waterhole visits; no mobbing traits).
//
// Mapping onto the model (ids.js contract): alt is the height above the local dtm (the bed under water). Refuge kinds reuse the shared names:
//   'shrub' = backwater weed (SHRUB features), 'burrow' = the bottom, wing-dam rock crevices and the beaver lodge (MOUND features),
//   'tree' = submerged wood (SNAG features), 'flight' = a dash, a dive or a take-off, 'herd' = a school.

import { Cover } from '../contracts.js';
import { ID, FAMILY, CUE_SENDERS, CUE_RECEIVERS } from './ids.js';

/** Mirrors sim.js SPEEDS: id -> [forage, travel, flee] m/s. All illustrative, scaled from body length (fish swim at roughly 1-4 body lengths/s cruising and 8-10 BL/s burst for small fish). */
export const SPEEDS = Object.freeze({
  [ID.EMERALD_SHINER]: [0.15, 0.4, 1.2], // illustrative: ~8 cm
  [ID.SPOTFIN_SHINER]: [0.15, 0.4, 1.2], // illustrative
  [ID.BLUNTNOSE_MINNOW]: [0.1, 0.3, 1.0], // illustrative
  [ID.GIZZARD_SHAD]: [0.3, 0.6, 1.8], // illustrative: ~25 cm
  [ID.WHITE_SUCKER]: [0.15, 0.4, 1.0], // illustrative
  [ID.CHANNEL_CATFISH]: [0.1, 0.3, 0.9], // illustrative
  [ID.BLUEGILL]: [0.1, 0.3, 1.2], // illustrative
  [ID.YELLOW_PERCH]: [0.15, 0.4, 1.4], // illustrative
  [ID.JOHNNY_DARTER]: [0.05, 0.15, 0.6], // illustrative: darts a few body lengths
  [ID.PIKE]: [0.2, 0.6, 3.0], // illustrative: burst strike about 3 m/s
  [ID.BASS]: [0.2, 0.5, 2.5], // illustrative
  [ID.WALLEYE]: [0.3, 0.7, 2.2], // illustrative
  [ID.GAR]: [0.15, 0.4, 2.5], // illustrative: a lunge from the surface
  [ID.EAGLE]: [10, 15, 20], // illustrative: soaring and stooping
  [ID.OSPREY]: [8, 12, 18], // illustrative
  [ID.HERON]: [0.3, 1.2, 10], // illustrative: wades slowly, flies off at about 10 m/s
  [ID.CORMORANT]: [0.8, 10, 15], // illustrative: swims on the surface, flies fast and low
  [ID.WOOD_DUCK]: [0.4, 1.0, 15], // illustrative: paddles, then a fast flush
  [ID.BEAVER]: [0.3, 1.0, 2.5], // illustrative: swimming speed
  [ID.MAP_TURTLE]: [0.15, 0.4, 1.5], // illustrative: a dive from a snag
});

/** Mirrors sim.js THIRSTY: nobody walks to a pool on a schedule (the animals live at the water; illustrative omission). */
export const THIRSTY = Object.freeze({});

/** Movement classes added to behave.js MOVE (turn: [cruising, sprinting] rad/s; acc, dec m/s^2). All illustrative. New names only (no plains class is overridden). */
export const MOVE = Object.freeze({
  smallFish: { turn: [5, 12], acc: 4, dec: 6 }, // illustrative: minnows and shiners turn on the spot
  benthicFish: { turn: [4, 9], acc: 3, dec: 5 }, // illustrative: sucker, catfish, darter, bluegill, perch
  predFish: { turn: [2.5, 6], acc: 4, dec: 5 }, // illustrative: pike, bass, walleye, gar strike in a line
  wader: { turn: [2, 4], acc: 2, dec: 4 }, // illustrative: a heron stepping
  diver: { turn: [2.5, 5], acc: 3, dec: 4 }, // illustrative: cormorant
  waterfowl: { turn: [3, 6], acc: 4, dec: 6 }, // illustrative: wood duck
  beaverClass: { turn: [2, 4], acc: 2, dec: 3 }, // illustrative
  turtle: { turn: [1.5, 3], acc: 1, dec: 2 }, // illustrative
  riverRaptor: { turn: [0.8, 1.6], acc: 2.5, dec: 3 }, // illustrative: the plains 'raptor' profile (eagle, osprey)
});

/** Mirrors behave.js CLASS_OF. */
export const MOVE_CLASS = Object.freeze({
  [ID.EMERALD_SHINER]: 'smallFish', [ID.SPOTFIN_SHINER]: 'smallFish', [ID.BLUNTNOSE_MINNOW]: 'smallFish', [ID.GIZZARD_SHAD]: 'smallFish',
  [ID.WHITE_SUCKER]: 'benthicFish', [ID.CHANNEL_CATFISH]: 'benthicFish', [ID.BLUEGILL]: 'benthicFish', [ID.YELLOW_PERCH]: 'benthicFish', [ID.JOHNNY_DARTER]: 'benthicFish',
  [ID.PIKE]: 'predFish', [ID.BASS]: 'predFish', [ID.WALLEYE]: 'predFish', [ID.GAR]: 'predFish',
  [ID.EAGLE]: 'riverRaptor', [ID.OSPREY]: 'riverRaptor', [ID.HERON]: 'wader', [ID.CORMORANT]: 'diver',
  [ID.WOOD_DUCK]: 'waterfowl', [ID.BEAVER]: 'beaverClass', [ID.MAP_TURTLE]: 'turtle',
});

/** Mirrors behave.js HERD: schools (shiners and shad tight, minnows loose) and flocks. Numbers illustrative. */
export const HERD = Object.freeze({
  [ID.EMERALD_SHINER]: { comfort: 4, sep: 0.3, coh: 1.0, align: 0.8, sepW: 1.4, catchUp: 0.6 }, // illustrative: a tight school
  [ID.GIZZARD_SHAD]: { comfort: 6, sep: 0.5, coh: 0.9, align: 0.8, sepW: 1.4, catchUp: 0.6 }, // illustrative: a tight school
  [ID.SPOTFIN_SHINER]: { comfort: 5, sep: 0.4, coh: 0.8, align: 0.6, sepW: 1.3, catchUp: 0.5 }, // illustrative: a looser shoal
  [ID.BLUNTNOSE_MINNOW]: { comfort: 8, sep: 0.6, coh: 0.5, align: 0.3, sepW: 1.2, catchUp: 0.4 }, // illustrative: a loose group
  [ID.YELLOW_PERCH]: { comfort: 8, sep: 0.8, coh: 0.5, align: 0.3, sepW: 1.2, catchUp: 0.4 }, // illustrative: loose
  [ID.CORMORANT]: { comfort: 15, sep: 3, coh: 0.8, align: 0.6, sepW: 1.3, catchUp: 0.5 }, // illustrative: flocks fish together
  [ID.WOOD_DUCK]: { comfort: 10, sep: 1.5, coh: 0.7, align: 0.5, sepW: 1.2, catchUp: 0.5 }, // illustrative: a pair or small flock
});

/** Mirrors behave.js JINKS: small prey that dart on the way to cover. Illustrative. */
export const JINKS = Object.freeze([ID.BLUNTNOSE_MINNOW, ID.JOHNNY_DARTER, ID.YELLOW_PERCH, ID.BLUEGILL]);

/** Mirrors behave.js BOUT: [[stepping s], [feeding s]]. All illustrative. Deliberately absent: the predators (eagle, osprey, cormorant, pike, bass, gar, walleye) and
 *  any other species not listed; no source was read for their bout lengths, so none is invented and they have no feeding bouts. */
export const BOUT = Object.freeze({
  [ID.EMERALD_SHINER]: [[1, 3], [1, 4]], // illustrative
  [ID.SPOTFIN_SHINER]: [[1, 3], [1, 4]], // illustrative
  [ID.BLUNTNOSE_MINNOW]: [[0.6, 2], [1, 3]], // illustrative
  [ID.GIZZARD_SHAD]: [[2, 5], [3, 8]], // illustrative: filter and browse
  [ID.WHITE_SUCKER]: [[2, 5], [2, 6]], // illustrative: grubs on the bed
  [ID.CHANNEL_CATFISH]: [[2, 5], [2, 6]], // illustrative
  [ID.BLUEGILL]: [[1, 3], [1, 3]], // illustrative
  [ID.YELLOW_PERCH]: [[1, 3], [1, 4]], // illustrative
  [ID.JOHNNY_DARTER]: [[0.5, 2], [1, 3]], // illustrative
  [ID.HERON]: [[6, 20], [2, 6]], // illustrative: steps, then a still wait
  [ID.WOOD_DUCK]: [[2, 6], [3, 9]], // illustrative
  [ID.BEAVER]: [[5, 15], [10, 30]], // illustrative: swims to a tree, gnaws
  [ID.MAP_TURTLE]: [[3, 8], [2, 5]], // illustrative
});

/** Mirrors behave.js REST (wakeF must stay below sim.js SIM.ALERT_F 0.2). All illustrative: a basking turtle, a perched eagle, a drying cormorant. */
export const REST = Object.freeze({
  [ID.MAP_TURTLE]: { every: [100, 300], dur: [60, 200], rise: 0.6, wakeF: 0.1, kind: 'loaf' }, // illustrative: basking (RESEARCH §18.4 natural history)
  [ID.WHITE_SUCKER]: { every: [120, 320], dur: [30, 90], rise: 0.6, wakeF: 0.12, kind: 'bed' }, // illustrative: lies on the bed
  [ID.CHANNEL_CATFISH]: { every: [120, 320], dur: [40, 120], rise: 0.6, wakeF: 0.12, kind: 'bed' }, // illustrative
  [ID.EAGLE]: { every: [240, 600], dur: [60, 160], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // illustrative: a perched eagle sits between hunts
  [ID.OSPREY]: { every: [200, 500], dur: [40, 120], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.CORMORANT]: { every: [150, 400], dur: [40, 120], rise: 0.4, wakeF: 0.15, kind: 'loaf' }, // illustrative: wing-drying
  [ID.HERON]: { every: [150, 400], dur: [30, 100], rise: 0.4, wakeF: 0.12, kind: 'loaf' }, // illustrative
  [ID.WOOD_DUCK]: { every: [100, 300], dur: [20, 60], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // illustrative
  [ID.BEAVER]: { every: [200, 500], dur: [40, 120], rise: 0.6, wakeF: 0.1, kind: 'curl' }, // illustrative
  // 1.15.0 parity audit: the mid-water fish had no rest rows and never rested. Fish hover or hold station near cover between feeding bouts;
  // kind 'loaf' as for reef fish. All illustrative; schoolers rest briefly, ambushers lie still between strikes for long spells.
  [ID.EMERALD_SHINER]: { every: [150, 400], dur: [20, 60], rise: 0.5, wakeF: 0.15, kind: 'loaf' },
  [ID.SPOTFIN_SHINER]: { every: [150, 400], dur: [20, 60], rise: 0.5, wakeF: 0.15, kind: 'loaf' },
  [ID.BLUNTNOSE_MINNOW]: { every: [150, 400], dur: [30, 80], rise: 0.5, wakeF: 0.15, kind: 'loaf' },
  [ID.GIZZARD_SHAD]: { every: [150, 400], dur: [20, 60], rise: 0.5, wakeF: 0.15, kind: 'loaf' },
  [ID.BLUEGILL]: { every: [120, 360], dur: [40, 120], rise: 0.5, wakeF: 0.12, kind: 'loaf' },
  [ID.YELLOW_PERCH]: { every: [120, 360], dur: [40, 120], rise: 0.5, wakeF: 0.12, kind: 'loaf' },
  [ID.JOHNNY_DARTER]: { every: [100, 300], dur: [30, 90], rise: 0.6, wakeF: 0.12, kind: 'bed' },
  [ID.PIKE]: { every: [150, 400], dur: [90, 240], rise: 0.4, wakeF: 0.15, kind: 'loaf' },
  [ID.BASS]: { every: [150, 400], dur: [60, 180], rise: 0.4, wakeF: 0.15, kind: 'loaf' },
  [ID.WALLEYE]: { every: [150, 400], dur: [60, 180], rise: 0.5, wakeF: 0.15, kind: 'bed' },
  [ID.GAR]: { every: [150, 400], dur: [90, 240], rise: 0.4, wakeF: 0.15, kind: 'loaf' },
});

/**
 * Mirrors ecology.js GUILD (which hunting guild sets which refuges protect prey). New guild names (ATTACK_SUCCESS and REFUGE_SAFETY below carry
 * their rows) because the reef's 'lurker'/'stalker'/'pelagic' rows would make a weedbed protect prey from a pike 0.8 (reef value for coral), while
 * a pike hunts FROM the weed:
 *  - northern pike, largemouth bass, longnose gar -> 'ambusher' (lie in wait at the weed edge or surface; the pike is drawn up the cue streak);
 *  - walleye -> 'chaser' (pursues in the open, wing dams and border);
 *  - great blue heron -> 'wader' (stabs in the shallows); double-crested cormorant -> 'diver' (pursuit dive);
 *  - bald eagle, osprey -> 'raptor' (the plains guild: cited attack success 0.1, Cresswell 1996; RESEARCH §11).
 */
export const GUILD = Object.freeze({
  [ID.PIKE]: 'ambusher', [ID.BASS]: 'ambusher', [ID.GAR]: 'ambusher',
  [ID.WALLEYE]: 'chaser',
  [ID.HERON]: 'wader', [ID.CORMORANT]: 'diver',
  [ID.EAGLE]: 'raptor', [ID.OSPREY]: 'plunger', // osprey: a plunge-diving fish specialist, not the plains raptor guild (1.15.0 lead review)
});

/** River additions to ecology.js ECO.ATTACK_SUCCESS (one capture attempt, before D and refuge terms). All illustrative; the raptor value stays the plains 0.1. */
export const ATTACK_SUCCESS = Object.freeze({ ambusher: 0.4, chaser: 0.3, wader: 0.5, diver: 0.3, plunger: 0.4 }); // plunger (osprey) 0.4: dives at fish often succeed [from memory, check; no UMR rate found]

/**
 * River additions to ecology.js REFUGE_SAFETY, by refuge kind (probability prey in that refuge is safe from the guild). All illustrative.
 * 'raptor' rows are the plains ones and are not repeated. burrow = bottom, rock crevices, lodge; shrub = backwater weed; tree = submerged wood;
 * flight = a dash or a dive; herd = a school. A pike lives in the weed (0.4 only); a bird cannot reach the bottom (burrow 1 for the wader).
 */
export const REFUGE_SAFETY = Object.freeze({
  burrow: { ambusher: 0.6, chaser: 0.5, wader: 1, diver: 0.5, plunger: 1 }, // plunger: a dive reaches only the top metre; the bottom and weed are safe from it
  shrub: { ambusher: 0.4, chaser: 0.8, wader: 0.5, diver: 0.8, plunger: 0.8 },
  tree: { ambusher: 0.5, chaser: 0.7, wader: 0.8, diver: 0.7, plunger: 0.8 },
  flight: { ambusher: 0.5, chaser: 0.3, wader: 0.8, diver: 0.3, plunger: 0.6 },
  herd: { ambusher: 0.6, chaser: 0.5, wader: 0.8, diver: 0.5, plunger: 0.5 }, // all illustrative
});

/** Interaction rules (same shape as src/savanna/tables.js TRAITS). None in release one. */
export const TRAITS = Object.freeze({});

/**
 * Mirrors ecology.js SCAVENGERS: the bald eagle takes dead and cold-stressed fish (at least 25% of eagle fish prey was scavenged, Mersmann 1989, abstract,
 * RESEARCH §18.4 survey). Fish predators come to a kill by the cue (CUE_ATTRACT), not by this list.
 */
export const SCAVENGERS = Object.freeze([ID.EAGLE]);

/**
 * River overrides of ecology.js ECO. Sight lines in turbid river water are short (illustrative, as the reef's) while birds see far from above.
 * 'ground' covers a hunter in or at the water, 'air' a hunter on the wing. Illustrative.
 */
export const ECO = Object.freeze({
  DETECT_R_M: { ground: 12, air: 150 }, // illustrative: turbid water for a fish or wader; a clear view from above for a raptor
  SEARCH_R_M: { ground: 70, air: 260, perch: 160 }, // illustrative (feature wiring: raised from 40 and 70 so herons and fishing raptors find prey in a 900 s run; an eagle scans a reach from its perch)
  ATTACK_R_M: { ground: 8, air: 45, perch: 160 }, // illustrative
  ASSOC_JOIN_R_M: 15, // illustrative: no hunting association in release one
  STOOP_MS: 20, // illustrative: the plains raptor stoop (eagle, osprey)
});
/** Reuses the plains anchor (Suraci et al. 2016, raccoon, 0.66, src/fear.js); no river anchor was found (RESEARCH §18). */
export const MAX_FORAGE_REDUCTION = 0.66;

/**
 * Predator -> prey pairs whose capture is disabled while D stays positive. None in release one.
 */
export const NO_CAPTURE = Object.freeze({});

/** Mirrors biome.js PLAINS_ROLES. digger and follower are null (no hunting association in release one). */
export const ROLES = Object.freeze({
  raptor: ID.EAGLE, // the overflight scenario becomes the bald eagle over the channel
  groundPredator: ID.PIKE, // the dusk approach becomes a northern pike at the weed edge
  digger: null,
  follower: null,
  sentinel: ID.WOOD_DUCK, // the alarm caller the scripted predator triggers
});

/** Mirrors biome.js PLAINS_LABELS: same scenario ids as every biome. */
export const LABELS = Object.freeze({
  scenarios: {
    'eagle-overflight': 'Eagle over the channel',
    'coyote-dusk': 'Pike at the weed edge',
    waterhole: 'Backwater (none in this biome)',
    'badger-coyote': 'Hunting association (none in this biome)',
  },
  landmarks: { colony: 'Backwater', pool: 'Wing dam', breaks: 'Sand island' },
});

/**
 * Home radius by species (m), overriding the stratum default. All illustrative: RESEARCH §18 gives no ranges. Darters sit by their stone, schooling
 * shad and the walleye range along the reach, the raptors range over the frame.
 */
export const HOME_R = Object.freeze({
  [ID.EMERALD_SHINER]: 60, [ID.SPOTFIN_SHINER]: 50, [ID.BLUNTNOSE_MINNOW]: 25, [ID.GIZZARD_SHAD]: 150, [ID.WHITE_SUCKER]: 60, [ID.CHANNEL_CATFISH]: 40,
  [ID.BLUEGILL]: 20, [ID.YELLOW_PERCH]: 40, [ID.JOHNNY_DARTER]: 5,
  [ID.PIKE]: 40, [ID.BASS]: 40, [ID.WALLEYE]: 80, [ID.GAR]: 60,
  [ID.EAGLE]: 800, [ID.OSPREY]: 600, [ID.HERON]: 150, [ID.CORMORANT]: 300, [ID.WOOD_DUCK]: 100, [ID.BEAVER]: 60, [ID.MAP_TURTLE]: 30,
});

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
/** Ground colours by Cover for the river reading (look.js COVER_COLOR; [r, g, b] 0-1). All illustrative. */
export const COVER_COLOR = Object.freeze({
  [Cover.SHORTGRASS]: hex(0xa09a62), // dry bank grass
  [Cover.MIXEDGRASS]: hex(0x8a9a52), // floodplain meadow
  [Cover.TALLGRASS_SWALE]: hex(0x6a8a52), // marsh sedge and cattail
  [Cover.COLONY_CLIPPED]: hex(0xd9c9a0), // sand: bars and island margins
  [Cover.MOUND]: hex(0x7a6a50), // beaver lodge and rock mounds
  [Cover.WALLOW]: hex(0x7a6a4a), // mud
  [Cover.SHRUB]: hex(0x6c8a4c), // willow
  [Cover.RIPARIAN_TREE]: hex(0x4a6b3a), // floodplain forest: silver maple, cottonwood
  [Cover.WATER]: hex(0x4d6262), // river water (turbid green-brown)
  [Cover.SNAG]: hex(0x6a5a48), // snags and logs
  [Cover.ROCK]: hex(0x8a8a84), // wing-dam rock and bluff outcrops
});

// ---------- The alarm cue: who answers whose (RESEARCH §18.2) ----------

const FISH = Object.keys(FAMILY);
const NON_OSTARIOPHYSAN_RECEIVERS = CUE_RECEIVERS.filter((id) => !CUE_SENDERS.includes(id)); // bluegill, perch, darter
const SAME_FAMILY = 0.7; // illustrative: a fish answers a related species' cue strongly (direction: Pfeiffer 1963, responses weaker across families)
const OTHER_OSTARIOPHYSAN = 0.4; // illustrative: weaker across ostariophysan families (Pfeiffer 1963 abs: cyprinids responded less to catostomid extract than to cyprinid)
const PERCID_PAIR = 0.35; // illustrative: perch and johnny darter are one family but darter responses are species-specific (Haney 2001 abs: johnny yes, logperch no)
const LEARNED = 0.5; // illustrative: a non-ostariophysan that has met the cyprinids answers their cue (Pollock 2003; Chivers 2002)

/**
 * CUE_R[receiverId][senderId] in 0..1: how strongly a fish responds to the alarm cue released by an injured fish of species sender. Every fish has a row
 * and a column; rows of fish that answer no cue (gizzard shad, the four predators) and columns of fish that release none (shad, predators) are 0.
 *  - conspecific 1 for every cue bearer (ostariophysans and, as their own cue, bluegill, perch, darter: strong reactions to injured conspecifics also
 *    occur in centrarchids and percids, Wisenden 2015 FT);
 *  - same family 0.7; another ostariophysan family 0.4 (Pfeiffer 1963 direction);
 *  - bluegill, perch, darter to an ostariophysan's cue: 0 by default (Wisenden 2023: pumpkinseed and stickleback ignored shiner cue); see CUE_R_LEARNED;
 *  - ostariophysans to bluegill, perch, darter cue: 0 (no source; illustrative);
 *  - gizzard shad: sends nothing, receives 0 (a clupeid: probably no alarm cue, RESEARCH §18.5, mem, check).
 * Predators are not alarmed by the cue; they are drawn to it (CUE_ATTRACT).
 */
export const CUE_R = (() => {
  const t = {};
  for (const r of FISH) {
    t[r] = {};
    for (const s of FISH) {
      let v = 0;
      if (CUE_RECEIVERS.includes(r) && (CUE_SENDERS.includes(s) || NON_OSTARIOPHYSAN_RECEIVERS.includes(s))) {
        if (r === s) v = 1;
        else if (CUE_SENDERS.includes(r) && CUE_SENDERS.includes(s)) v = FAMILY[r] === FAMILY[s] ? SAME_FAMILY : OTHER_OSTARIOPHYSAN;
        else if (NON_OSTARIOPHYSAN_RECEIVERS.includes(r) && NON_OSTARIOPHYSAN_RECEIVERS.includes(s)) v = FAMILY[r] === FAMILY[s] ? PERCID_PAIR : 0;
      }
      t[r][s] = v;
    }
  }
  return Object.freeze(Object.fromEntries(Object.entries(t).map(([k, row]) => [k, Object.freeze(row)])));
})();

/**
 * CUE_R_LEARNED[receiverId][senderId]: the override used when the learned-recognition toggle is ON (RIVER-PLAN §2: Pollock 2003, fathead minnows
 * learned an introduced fish's cue; Chivers 2002, learned recognition delayed pike and perch attacks). Bluegill, perch and darter answer the sympatric
 * cyprinid cue at 0.5 (illustrative). Anything not listed keeps its CUE_R value. Wisenden 2023 (cue ignored without familiarity) is the toggle's "off" case.
 */
export const CUE_R_LEARNED = Object.freeze(Object.fromEntries(NON_OSTARIOPHYSAN_RECEIVERS.map((r) => [r,
  Object.freeze(Object.fromEntries([ID.EMERALD_SHINER, ID.SPOTFIN_SHINER, ID.BLUNTNOSE_MINNOW].map((s) => [s, LEARNED])))])));

/** Response strength of receiver to sender's cue; `learned` switches on the CUE_R_LEARNED overrides (never lowers a value). */
export function cueR(receiverId, senderId, learned = false) {
  const base = CUE_R[receiverId]?.[senderId] ?? 0;
  if (!learned) return base;
  return Math.max(base, CUE_R_LEARNED[receiverId]?.[senderId] ?? 0);
}

/**
 * CUE_ATTRACT[predatorId][senderId] in 0..1: how strongly a fish predator is drawn up the streak of a sender's cue (CUE_ATTRACTED in ids.js).
 * Direction: pike drawn to minnow cue (Mathis 1995 abs; 7 strikes against 1 at skin-scented lures, Wisenden & Thiel 2002); bass present at those
 * lures; walleye attraction unverified (survey mem check). Magnitudes illustrative; gar is not attracted (no data).
 */
export const CUE_ATTRACT = Object.freeze({
  [ID.PIKE]: Object.freeze(Object.fromEntries(CUE_SENDERS.map((s) => [s, 1]))), // illustrative: the strongest
  [ID.BASS]: Object.freeze(Object.fromEntries(CUE_SENDERS.map((s) => [s, 0.7]))), // illustrative
  [ID.WALLEYE]: Object.freeze(Object.fromEntries(CUE_SENDERS.map((s) => [s, 0.5]))), // illustrative
});

/**
 * Alarm cue released by one successful attack, in cm2 of skin equivalents (the plume.js unit; threshold 1 cm2 in 58 m3, Lawrence & Smith 1989 via
 * Wisenden 2008). Roughly the skin area damaged, so it grows with body size. Illustrative; 2 cm2 is the size of Wisenden's lake lures. Non-ostariophysan
 * cue bearers (bluegill, perch, darter) release their own cue (CUE_R conspecific 1); the shad and the predators release none.
 */
export const CUE_RELEASE_CM2 = Object.freeze({
  [ID.EMERALD_SHINER]: 2, [ID.SPOTFIN_SHINER]: 2.5, [ID.BLUNTNOSE_MINNOW]: 2, [ID.GIZZARD_SHAD]: 0, // shad: no cue (RESEARCH §18.5, mem, check)
  [ID.WHITE_SUCKER]: 6, [ID.CHANNEL_CATFISH]: 5, [ID.BLUEGILL]: 4, [ID.YELLOW_PERCH]: 4, [ID.JOHNNY_DARTER]: 1,
  [ID.PIKE]: 0, [ID.BASS]: 0, [ID.WALLEYE]: 0, [ID.GAR]: 0,
});
