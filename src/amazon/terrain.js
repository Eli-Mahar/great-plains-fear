// Amazon biome: a synthetic lowland forest modelled on the Manu / Madre de Dios lowlands of south-east Peru (RESEARCH §16.1; no real
// coordinates). Procedural, deterministic, pure (no DOM). Same shape as src/reef/terrain.js (docs/AMAZON-PLAN.md §5, §9).
// sample(x, y) -> { dtm, veg, cover, canopyH, canopy, under, habitat, flood }:
//   dtm      ground elevation (m), kept separate from the canopy (the plains contract).
//   veg      UNDERSTORY vegetation height (m), NOT the canopy. fear.js adds vegetation attenuation where veg > SOUND.VEG_TALL_M (0.5 m), so a
//            dense understory counts as tall vegetation and an open forest floor does not. The canopy lives in canopyH.
//   cover    existing Cover values: dense understory SHRUB, open forest floor SHORTGRASS (the ground value), wet ground TALLGRASS_SWALE,
//            open water WATER (stream and oxbow), emergent-tree trunks RIPARIAN_TREE, logs and root mats MOUND / SHRUB.
//   canopyH  canopy height above ground (m); 0 over open water. canopy cover fraction 0-1; under understory density 0-1.
//   habitat  Habitat.TERRA_FIRME or Habitat.FLOODPLAIN; flood is the smooth floodplain weight 0-1 (habitat is flood >= 0.5).
// Layout in metres, north (+y) to south: terra firme over y > about -200 (the floodplain edge wiggles by up to 40 m); a floodplain below it,
// a few metres lower, crossed by a meandering stream at y about -560 and holding one crescent oxbow lake centred (330, -430).
import { Cover, FRAME_MIN, FRAME_MAX, Profile, profileHeight, fbm2, mulberry32, DEFAULT_SEED } from '../contracts.js';
import { ID, Habitat, SENTINEL_OF, BANDS, PERCH_ALT } from './ids.js';
import { FLOOD } from './tables.js';

export const AMAZON = Object.freeze({
  TF_BASE_M: 8, // illustrative: terra firme ground level above the floodplain datum
  RELIEF_M: 2.5, // illustrative: "a few metres" of gentle undulation on terra firme
  FLOOD_DROP_M: 4, // illustrative: the floodplain sits a few metres lower
  EDGE_Y: -200, // illustrative: mean floodplain edge, close enough to the core for two territories to straddle it
  EDGE_WIGGLE_M: 40, // illustrative: edge meander amplitude
  EDGE_BLEND_M: 15, // illustrative: half-width of the terra firme / floodplain blend
  CANOPY_H: [40, 60], // RESEARCH §16.1 (Los Amigos, 40-60 m canopy)
  FLOOD_CANOPY_K: 0.55, // illustrative: floodplain canopy is lower (about 55% of terra firme height)
  STREAM_HALF_W_M: 4, // illustrative
  STREAM_DEPTH_M: 1.5, // illustrative
  OXBOW: Object.freeze({ x: 330, y: -430, R: 120, hw: 14, a0: 0.35, a1: 4.4 }), // illustrative: crescent lake, radius R, half-width hw, arc angles in rad
  WET_M: 25, // illustrative: wet ground margin round open water
  UNDER_SHRUB_AT: 0.55, // illustrative: understory density at which the floor counts as SHRUB cover
  UNDER_H_M: 3.5, // illustrative: understory height at density 1 (veg = 0.2 + UNDER_H_M * under)
  TERRITORY_R_M: 94, // RESEARCH §16.2 (flock home range 2.76 ha -> radius sqrt(2.76e4 / pi) = 94 m)
  TAMARIN_R_M: 250, // illustrative: one saddleback tamarin group's range (RESEARCH §16.3, ranges 2.6-100 ha)
  CORE_R_M: 600, // illustrative: features are dense within this radius of the centre and sparse beyond
  FEATURES_NEAR: 150, // illustrative: feature count inside CORE_R_M
  FEATURES_FAR: 70, // illustrative: feature count beyond CORE_R_M
});

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const S = DEFAULT_SEED + 1600; // illustrative: seed offset for the amazon fields
const ox = AMAZON.OXBOW;

const edgeY = (x) => AMAZON.EDGE_Y + AMAZON.EDGE_WIGGLE_M * 2 * (fbm2(x, 0, { scale: 300, octaves: 2, seed: S + 1 }) - 0.5); // illustrative
const streamY = (x) => -560 + 70 * Math.sin(x / 170) + 25 * Math.sin(x / 57 + 1); // illustrative meander
const streamSlope = (x) => (70 / 170) * Math.cos(x / 170) + (25 / 57) * Math.cos(x / 57 + 1);
/** Distance (m) to the stream bank-line: negative inside the open channel. */
const streamDist = (x, y) => Math.abs(y - streamY(x)) / Math.sqrt(1 + streamSlope(x) ** 2) - AMAZON.STREAM_HALF_W_M;
/** Distance (m) to the oxbow shore: negative in open water; Infinity far away. The lake tapers to points at both arc ends. */
function oxbowDist(x, y) {
  const dx = x - ox.x, dy = y - ox.y;
  const d = Math.hypot(dx, dy);
  if (Math.abs(d - ox.R) > ox.hw + AMAZON.WET_M + 20) return Infinity; // illustrative margin
  let a = Math.atan2(dy, dx);
  if (a < ox.a0 - 1) a += 2 * Math.PI;
  const t = (a - ox.a0) / (ox.a1 - ox.a0);
  if (t < -0.05 || t > 1.05) return Infinity;
  const hw = ox.hw * Math.sqrt(Math.max(0, Math.sin(Math.PI * clamp(t, 0, 1))));
  return Math.abs(d - ox.R) - hw;
}

/** Terrain with no features. */
function baseSample(x, y) {
  const eY = edgeY(x);
  const flood = 1 - sstep(eY - AMAZON.EDGE_BLEND_M, eY + AMAZON.EDGE_BLEND_M, y); // 1 on the floodplain
  const habitat = flood >= 0.5 ? Habitat.FLOODPLAIN : Habitat.TERRA_FIRME;
  let dtm = AMAZON.TF_BASE_M + AMAZON.RELIEF_M * 2 * (fbm2(x, y, { scale: 130, octaves: 3, seed: S + 2 }) - 0.5) - AMAZON.FLOOD_DROP_M * flood;
  let wet = 0, water = false;
  if (y < -240) { // the stream and oxbow lie in the south (stream and its wet margin stay below -430, the oxbow's below -240); skip the distance work elsewhere
    const ds = y < -380 ? streamDist(x, y) : Infinity;
    const dobx = x > 150 ? oxbowDist(x, y) : Infinity;
    const dw = Math.min(ds, dobx);
    if (dw < 0) { water = true; dtm -= AMAZON.STREAM_DEPTH_M * (ds < 0 ? 1 : 1.3) * clamp(-dw / 2, 0.3, 1); }
    wet = 1 - sstep(0, AMAZON.WET_M, dw);
    if (dw < AMAZON.WET_M) dtm -= 0.6 * wet; // wet ground lies a little lower
  }
  if (water) return { dtm, veg: 0, cover: Cover.WATER, canopyH: 0, canopy: 0, under: 0, habitat, flood, wet: 1 };
  // Vegetation fields (smooth, continuous across tiles).
  const n = (fbm2(x, y, { scale: 220, octaves: 3, seed: S + 3 }) - 0.5) * 2.2 + 0.5; // widen fbm's narrow spread
  let canopyH = AMAZON.CANOPY_H[0] + (AMAZON.CANOPY_H[1] - AMAZON.CANOPY_H[0]) * clamp(n, 0, 1);
  canopyH *= 1 - (1 - AMAZON.FLOOD_CANOPY_K) * flood; // floodplain: lower
  canopyH *= 1 - 0.25 * flood * (fbm2(x, y, { scale: 60, octaves: 2, seed: S + 4 })); // and more broken (illustrative)
  const g = sstep(0.70, 0.78, fbm2(x, y, { scale: 90, octaves: 3, seed: S + 5 })); // treefall gaps: 1 at the centre of a gap. Lead 2026-11-13: thresholds raised from 0.6-0.72 so about 4% of the land is gap (was 15%); old-growth gap cover is a few per cent (illustrative)
  const gaps = g;
  canopyH = canopyH * (1 - 0.8 * gaps) + 0; // gap: canopy collapses toward regrowth height
  let canopy = clamp(0.88 - 0.12 * flood - 0.7 * gaps + 0.1 * (fbm2(x, y, { scale: 150, octaves: 2, seed: S + 6 }) - 0.5), 0, 1);
  let under = clamp(0.4 + 0.5 * (fbm2(x, y, { scale: 70, octaves: 3, seed: S + 7 }) - 0.5) * 2 + 0.45 * gaps + 0.15 * flood + 0.2 * wet, 0, 1);
  const veg = 0.2 + AMAZON.UNDER_H_M * under; // illustrative: understory height
  const cover = wet > 0.5 ? Cover.TALLGRASS_SWALE : under > AMAZON.UNDER_SHRUB_AT ? Cover.SHRUB : Cover.SHORTGRASS;
  return { dtm, veg, cover, canopyH, canopy, under, habitat, flood, wet, gaps };
}

/**
 * Foliage density 0-1 in each of the 7 doubling height bands (BANDS; Martínez et al. 2018, RESEARCH §16.2) above (x, y), derived from the
 * understory density, canopy cover and canopy height. The cue module attenuates sound and blocks sight with these along a 3-D path.
 * Coefficients illustrative.
 */
export function coverProfile(x, y) {
  const s = baseSample(x, y);
  return profileOf(s);
}
function profileOf(s) {
  const out = new Array(BANDS.length);
  const crownLo = 0.5 * s.canopyH; // illustrative: the crown layer occupies the upper half of the canopy height
  for (let i = 0; i < BANDS.length; i++) {
    const [lo, hi] = BANDS[i];
    const mid = 0.5 * (lo + hi);
    const understory = s.under * Math.exp(-mid / 7); // illustrative: understory foliage thins with height
    const overlap = Math.max(0, Math.min(hi, s.canopyH) - Math.max(lo, crownLo)) / (hi - lo);
    out[i] = clamp(understory + 0.85 * s.canopy * overlap, 0, 1);
  }
  return out;
}

// ---------- Features ----------

function buildFeatures() {
  const rng = mulberry32(S + 10);
  const out = [];
  const lim = FRAME_MAX - 30; // illustrative margin
  const place = (n, near) => {
    for (let tries = 0, made = 0; made < n && tries < n * 40; tries++) {
      let x, y;
      if (near) { const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * AMAZON.CORE_R_M; x = Math.cos(a) * d; y = Math.sin(a) * d; }
      else { x = (rng() * 2 - 1) * lim; y = (rng() * 2 - 1) * lim; if (Math.hypot(x, y) < AMAZON.CORE_R_M) continue; }
      if (Math.abs(x) > lim || Math.abs(y) > lim) continue;
      const b = baseSample(x, y);
      if (b.cover === Cover.WATER || b.wet > 0.2) continue;
      const t = rng();
      if (t < 0.4) out.push({ kind: 'emergent_tree', x, y, r: 5 + rng() * 3, profile: Profile.DOME, dh: 0.4, cover: Cover.RIPARIAN_TREE, veg: 1.5, ch: 60 + rng() * 10, soft: 2, z: 2 }); // illustrative: emergents stand above the 40-60 m canopy
      else if (t < 0.75) out.push({ kind: 'fallen_log', x, y, r: 2 + rng() * 1.5, profile: Profile.DOME, dh: 0.5 + rng() * 0.4, cover: Cover.MOUND, veg: 0.4, soft: 1, z: 1, refuge: true }); // illustrative: a refuge
      else out.push({ kind: 'root_mat', x, y, r: 3.5 + rng() * 2, profile: Profile.DISC, dh: 0.3, cover: Cover.SHRUB, veg: 1, soft: 1.5, z: 1, refuge: true }); // illustrative: a refuge
      made++;
    }
  };
  place(AMAZON.FEATURES_NEAR, true);
  place(AMAZON.FEATURES_FAR, false);
  return out;
}

// ---------- Territories, tamarin range, pools ----------

const TERR = Object.freeze([ // illustrative placements round the core (within about 400 m of the centre)
  { id: 'tf-1', habitat: Habitat.TERRA_FIRME, x: -180, y: 140, roost: { x: -190, y: 150 } },
  { id: 'tf-2', habitat: Habitat.TERRA_FIRME, x: 170, y: 190, roost: { x: 160, y: 180 } },
  { id: 'fp-1', habitat: Habitat.FLOODPLAIN, x: -150, y: -240, roost: { x: -145, y: -250 } },
  { id: 'fp-2', habitat: Habitat.FLOODPLAIN, x: 130, y: -250, roost: { x: 135, y: -260 } },
]);
const TAMARIN = Object.freeze({ x: -160, y: -50, r: AMAZON.TAMARIN_R_M }); // illustrative: spans tf-1 (180 m) and fp-1 (190 m)
const POOLS = Object.freeze([ // illustrative open-water spots on the oxbow and the stream
  { x: ox.x + ox.R * Math.cos(1.5), y: ox.y + ox.R * Math.sin(1.5), r: 8 },
  { x: ox.x + ox.R * Math.cos(2.6), y: ox.y + ox.R * Math.sin(2.6), r: 8 },
  { x: ox.x + ox.R * Math.cos(3.7), y: ox.y + ox.R * Math.sin(3.7), r: 8 },
  { x: -300, y: streamY(-300), r: 4 },
  { x: 100, y: streamY(100), r: 4 },
]);

let W = null;
function world() {
  if (W) return W;
  const features = buildFeatures();
  const HASH = 10, GN = Math.ceil((FRAME_MAX - FRAME_MIN) / HASH);
  const cells = new Array(GN * GN).fill(null);
  const ci = (v) => clamp(Math.floor((v - FRAME_MIN) / HASH), 0, GN - 1);
  for (const f of features) {
    const e = { f, r2: f.r * f.r };
    for (let cy = ci(f.y - f.r); cy <= ci(f.y + f.r); cy++) for (let cx = ci(f.x - f.r); cx <= ci(f.x + f.r); cx++) (cells[cy * GN + cx] ||= []).push(e);
  }
  for (const c of cells) if (c) c.sort((a, b) => (a.f.z || 0) - (b.f.z || 0));
  W = { features, cells, GN, HASH };
  return W;
}

/** Merged sample at (x, y); see the header for the fields. */
export function sample(x, y) {
  const b = baseSample(x, y);
  if (x < FRAME_MIN || x >= FRAME_MAX || y < FRAME_MIN || y >= FRAME_MAX || b.cover === Cover.WATER) return b;
  const w = world();
  const list = w.cells[Math.floor((y - FRAME_MIN) / w.HASH) * w.GN + Math.floor((x - FRAME_MIN) / w.HASH)];
  if (!list) return b;
  let { dtm, veg, cover, canopyH } = b;
  for (const e of list) {
    const dx = x - e.f.x, dy = y - e.f.y, d2 = dx * dx + dy * dy;
    if (d2 >= e.r2) continue;
    const d = Math.sqrt(d2), f = e.f;
    dtm += profileHeight(f.profile, d / f.r, f.dh);
    const wgt = f.soft ? clamp((f.r - d) / f.soft, 0, 1) : 1;
    if (f.veg !== undefined) veg = veg + (f.veg - veg) * wgt;
    if (f.cover !== undefined && wgt >= 0.5) cover = f.cover;
    if (f.ch !== undefined && f.ch > canopyH) canopyH = canopyH + (f.ch - canopyH) * wgt; // an emergent tree rises above the canopy
  }
  return { ...b, dtm, veg, cover, canopyH };
}

export const allFeatures = () => world().features.slice();
/** Open-water spots on the oxbow and stream; they play the plains "pool" role. */
export const pools = () => POOLS.map((p) => ({ ...p }));
/** The four mixed-flock territories: {id, habitat, x, y, r, roost: {x, y}}. */
export const territories = () => TERR.map((t) => ({ ...t, r: AMAZON.TERRITORY_R_M, roost: { ...t.roost } }));
/** One tamarin group's range {x, y, r}. */
export const tamarinRange = () => ({ ...TAMARIN });

/** Start and end points for scripted events (sim.js scenarios). Illustrative. */
export const SCRIPT = Object.freeze({
  hawkIn: { from: [-470, 360], to: [-180, 140], alt: [PERCH_ALT[ID.HAWK][1] - 2, PERCH_ALT[ID.HAWK][0] + 2], speed: 6 }, // a bicolored hawk gliding through the subcanopy to the tf-1 flock (core flock)
  pihaAt: [-120, 80], // where the screaming-piha playback (the no-alarm control, RESEARCH §16.3) is played: inside tf-1 and the tamarin range
  // Depth pass (AMAZON-PLAN §12), illustrative. An ocelot walking in over the forest floor to the tamarin range (the terrestrial alarm scenario)
  ocelotIn: { from: [-420, -160], to: [-160, -60], speed: 1.5 },
  // A harpy eagle gliding from an emergent perch down to the crown layer over the tamarin range (the aerial alarm scenario); alt: [start, end] in m
  harpyIn: { from: [-420, 320], to: [-160, -40], alt: [PERCH_ALT[ID.HARPY][1] - 4, PERCH_ALT[ID.HARPY][0] + 2], speed: 8 },
});

/** Where the army-ant swarm front starts and which way it heads (rad, 0 = +x), deterministic. Illustrative: terra firme, west of the tamarin range. */
const SWARM = Object.freeze({ x: -300, y: 20, heading: 0.35 });
export const swarmStart = () => ({ ...SWARM });

/** The two tree boas' fixed low perches {x, y, alt} (alt within PERCH_ALT[BOA]); the second hangs near the first titi group. Illustrative. */
const BOAS = Object.freeze([{ x: -205, y: -85, alt: 3 }, { x: -48, y: 138, alt: 4 }]);
export const boaSites = () => BOAS.map((b) => ({ ...b }));

/** Titi group centres (two groups of three; terra firme) and the capuchin troop, trumpeter group and peccary herd centres. Illustrative. */
const TITI_AT = Object.freeze([{ x: -60, y: 130 }, { x: 90, y: 60 }]);
const CAPUCHIN_AT = Object.freeze({ x: 230, y: -110 });
const TRUMPETER_AT = Object.freeze({ x: 60, y: 110 });
const PECCARY_AT = Object.freeze({ x: -300, y: 120 });

/** Spawn the roster. Counts are the plan's (docs/AMAZON-PLAN.md §5, §9); positions illustrative. Returns {id, speciesId, x, y, state, alt, flockId?, groupId?}. */
export function spawnAll(seed = DEFAULT_SEED) {
  const rng = mulberry32(seed + 41);
  const out = [];
  const count = {};
  const inFrame = (x, y) => x > FRAME_MIN + 3 && x < FRAME_MAX - 3 && y > FRAME_MIN + 3 && y < FRAME_MAX - 3 && sample(x, y).cover !== Cover.WATER;
  const altOf = (sid) => { const [lo, hi] = PERCH_ALT[sid]; return lo + (hi - lo) * rng(); };
  const put = (sid, x, y, extra = {}, state = 'forage') => {
    const n = (count[sid] = (count[sid] ?? -1) + 1);
    out.push({ id: `am-${sid}-${n}`, speciesId: sid, x, y, state, alt: altOf(sid), ...extra });
  };
  const near = (cx, cy, r, extra) => {
    for (let i = 0; i < 30; i++) { const x = cx + (rng() * 2 - 1) * r, y = cy + (rng() * 2 - 1) * r; if (inFrame(x, y)) return [x, y]; }
    return [cx, cy];
  };
  for (const t of territories()) {
    const sent = SENTINEL_OF[t.habitat];
    for (const sid of [sent, sent, ID.LONGWING, ID.LONGWING, ID.WHITEFLANK, ID.WHITEFLANK]) {
      const [x, y] = near(t.roost.x, t.roost.y, 12);
      put(sid, x, y, { flockId: t.id });
    }
  }
  const terr = territories();
  [terr[0], terr[2]].forEach((t, g) => { // two nunbird groups of three in the canopy, over a terra firme and a floodplain territory
    for (let i = 0; i < 3; i++) { const [x, y] = near(t.x, t.y, 30); put(ID.NUNBIRD, x, y, { groupId: `nunbird-${g}` }); }
  });
  for (let i = 0; i < 6; i++) { const [x, y] = near(TAMARIN.x, TAMARIN.y, 12); put(ID.TAMARIN, x, y, { groupId: 'tamarin-0' }); }  // lead 2026-11-13: group spread 12 m (was 60), illustrative
  put(ID.HAWK, SCRIPT.hawkIn.from[0], SCRIPT.hawkIn.from[1], {}, 'perch'); // parked off-stage until a scenario scripts it (as the plains raptors perch)

  // ---- Depth pass (AMAZON-PLAN §12). Appended AFTER everything above so existing ids and seeded positions stay the same.
  for (let i = 0; i < 4; i++) { const [x, y] = near(TAMARIN.x, TAMARIN.y, 12); put(ID.EMPEROR, x, y, { groupId: 'tamarin-0' }); } // 4 emperors join the saddleback group (same groupId): a mixed troop
  TITI_AT.forEach((c, g) => { for (let i = 0; i < 3; i++) { const [x, y] = near(c.x, c.y, 8); put(ID.TITI, x, y, { groupId: `titi-${g}` }); } }); // two family groups of three
  for (let i = 0; i < 8; i++) { const [x, y] = near(CAPUCHIN_AT.x, CAPUCHIN_AT.y, 15); put(ID.CAPUCHIN, x, y, { groupId: 'capuchin-0' }); } // one troop of eight
  [terr[0], terr[1]].forEach((t, g) => { const [x, y] = near(t.x, t.y, 25); put(ID.SHRIKE_TANAGER, x, y, { groupId: `canopy-${g}`, territoryId: t.id }); }); // canopy sentinels over the two terra firme territories
  for (const t of terr) { // 2-3 grey antwrens join each understory flock (same flockId)
    const n = 2 + (rng() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) { const [x, y] = near(t.roost.x, t.roost.y, 12); put(ID.GREY_ANTWREN, x, y, { flockId: t.id }); }
  }
  for (let i = 0; i < 4; i++) { const [x, y] = near(SWARM.x, SWARM.y, 10); put(ID.ANTBIRD, x, y, { groupId: 'swarm-0' }); } // followers at the swarm start
  for (let i = 0; i < 3; i++) { const [x, y] = near(SWARM.x, SWARM.y, 10); put(ID.WOODCREEPER, x, y, { groupId: 'swarm-0' }); }
  for (let i = 0; i < 6; i++) { const [x, y] = near(TRUMPETER_AT.x, TRUMPETER_AT.y, 8); put(ID.TRUMPETER, x, y, { groupId: 'trumpeter-0' }); } // one ground group on terra firme
  for (let i = 0; i < 15; i++) { const [x, y] = near(PECCARY_AT.x, PECCARY_AT.y, 10); put(ID.PECCARY, x, y, { groupId: 'peccary-0' }); } // one herd of fifteen
  { const [x, y] = near(SWARM.x + 70, SWARM.y + 20, 8); put(ID.FOREST_FALCON, x, y, {}, 'perch'); } // perched near the swarm path
  put(ID.HARPY, SCRIPT.harpyIn.from[0], SCRIPT.harpyIn.from[1], {}, 'perch'); // perched in an emergent, off-stage until a scenario scripts it
  put(ID.OCELOT, SCRIPT.ocelotIn.from[0], SCRIPT.ocelotIn.from[1], {}, 'perch'); // parked on the floor until a scenario scripts it
  for (const b of BOAS) put(ID.BOA, b.x, b.y, { alt: b.alt }, 'perch'); // fixed low perches
  return out;
}

/** Flood depth (m) at (x, y) for a stage 0-1: stage x 14 m (Rowedder 2021) x the smooth floodplain weight; 0 on terra firme and at stage 0. Pure; sample() is unchanged. */
export function floodDepth(x, y, stage = 0) {
  if (!(stage > 0)) return 0;
  return stage * FLOOD.MAX_DEPTH_M * baseSample(x, y).flood;
}
