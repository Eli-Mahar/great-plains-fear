// Mangrove delta 3-D look (mirrors src/desert/scene.js and the river's water): a bright tropical sky and haze, grey mud, pale sand and salt-pan crust, the water at the current tide
// height (one plane moved every frame, never rebuilt), Avicennia with pneumatophore fields, Rhizophora with stilt roots, Ceriops shrubs, apron scenery beyond the frame (more
// mangroves landward, open water seaward) and the crab poses. The pure parts run in Node and are tested; createMangroveScene(THREE, ctx) builds the three.js objects and is
// called by view3d.js only when the biome is mangrove. Rendering only, never read by the model. Every value is illustrative (hand-set for legibility), not measured. Reads
// `sim.mangrove()` (docs/MANGROVE-PLAN.md §8b) defensively: with nothing there it draws the static delta at the start tide.
import { Cover, hash2 } from '../contracts.js';
import { Habitat, LAYOUT, TIDE, ID, Stage, WET_DEPTH_M } from './ids.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mixv = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const toHex = (c) => (Math.round(clamp(c[0], 0, 1) * 255) << 16) | (Math.round(clamp(c[1], 0, 1) * 255) << 8) | Math.round(clamp(c[2], 0, 1) * 255);
const css = (c) => '#' + toHex(c).toString(16).padStart(6, '0');
const vnoise = (x, y, cell, seed) => {
  const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy);
  let tx = fx - i, ty = fy - j;
  tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const a = hash2(i, j, seed), b = hash2(i + 1, j, seed), c = hash2(i, j + 1, seed), d = hash2(i + 1, j + 1, seed);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
};
const bandElev = (h) => (LAYOUT.BANDS.find((b) => b.habitat === h) || { elev: 1 }).elev;

// ---------- sky, light, water ----------
export const SKY = Object.freeze({ top: '#3f86cc', mid: '#92c2e4', horizon: '#dcebea' }); // humid tropical blue, pale hazy horizon
export const FOG_COLOR = 0xd2e4e4;
export const SUN_COLOR = 0xfff1da;
export const SUN_INTENSITY = 1.0;
export const HEMI_SKY = 0xcfe4f2;
export const HEMI_GROUND = 0x6b624c;
export const HEMI_INTENSITY = 0.62;
/** Shader soil for steep faces (creek banks): grey-brown estuarine mud. */
export const SOIL_RGB = Object.freeze([0.36, 0.31, 0.25]);
/** Water colours (0-1 rgb): the turbid estuary shows the bed through the shallows and goes to a green-brown opaque colour with depth; foam at the line. */
export const WATER_RGB = Object.freeze({ deep: [0.13, 0.28, 0.3], shallow: [0.36, 0.43, 0.36], sheen: [0.6, 0.74, 0.84], foam: [0.92, 0.95, 0.94], surface: 0x3f7f86 });
export const TIDE_LOOK = Object.freeze({ PLANE_OPACITY: 0.5, TURBID_PER_M: 1.7, FOAM_M: 0.1, WET_M: 0.45, WET_DARKEN: 0.32 }); // shader constants: plane opacity, how fast the bed fades with depth (per scene unit), foam band half-width, wet-mud band above the line and its darkening
/** Start-tide height (m above LAT) when the sim has no mangrove state. */
export const DEFAULT_TIDE_M = TIDE.MEAN_M;

// ---------- ground colours ----------
/** Ground-cover colours merged into look.js COVER_COLOR (the vertex colour is groundColor). */
export const COVER_COLOR = Object.freeze({
  [Cover.SHORTGRASS]: hex(0xd8ceb0), [Cover.MIXEDGRASS]: hex(0xb49a72), [Cover.COLONY_CLIPPED]: hex(0x7a6a56), [Cover.MOUND]: hex(0x8e7c64),
  [Cover.SHRUB]: hex(0x4c5a34), [Cover.RIPARIAN_TREE]: hex(0x3c3a2a), [Cover.SNAG]: hex(0x6a5a44), [Cover.ROCK]: hex(0x75665a), [Cover.WATER]: hex(0x486a70),
});
const G = Object.freeze({
  SAND: [0.78, 0.72, 0.58], MUD_LOW: [0.46, 0.4, 0.33], MUD: [0.36, 0.31, 0.26], FRINGE: [0.28, 0.25, 0.21], FOREST: [0.24, 0.22, 0.17], THICKET: [0.26, 0.28, 0.17],
  BACK: [0.38, 0.36, 0.24], SUCCULENT: [0.5, 0.4, 0.3], PAN: [0.83, 0.79, 0.68], CRUST: [0.93, 0.9, 0.82], BED: [0.31, 0.28, 0.23], BAY: [0.6, 0.56, 0.45], APRON: [0.2, 0.22, 0.15],
  APRON_FAR: [0.34, 0.42, 0.34],
});
/** Vertex colour (0-1 rgb) of a terrain sample at (x, y). Tide-independent: the water is drawn by the plane and the terrain shader, so a flooded flat keeps its own colour here. Sand at the low edge shading to mud with elevation, dark organic mud under the mangroves, pale crusted salt pan. */
export function groundColor(s, x = 0, y = 0) {
  const n = vnoise(x, y, 3, 301) - 0.5, m = vnoise(x, y, 25, 302) - 0.5, p = vnoise(x, y, 90, 303);
  const el = Number.isFinite(s.elev) ? s.elev : s.dtm;
  const eSand = bandElev(Habitat.SANDFLAT), eMud = bandElev(Habitat.MUDFLAT);
  let base;
  switch (s.habitat) {
    case Habitat.BAY: base = mixv(G.BAY, G.BED, sstep(bandElev(Habitat.BAY) + 0.2, bandElev(Habitat.BAY) - 0.8, el)); break;
    case Habitat.CREEK: base = mixv(G.BED, G.MUD_LOW, sstep(-0.3, 1.2, el) * 0.6); break;
    case Habitat.SANDFLAT: base = mixv(G.SAND, G.MUD_LOW, sstep(eSand - 0.15, eMud, el) * 0.8); break;
    case Habitat.MUDFLAT: base = mixv(G.MUD_LOW, G.MUD, sstep(eSand, eMud + 0.3, el)); break;
    case Habitat.FRINGE: base = G.FRINGE; break;
    case Habitat.FOREST: base = s.cover === Cover.SHRUB ? G.THICKET : G.FOREST; break;
    case Habitat.BACK: base = s.cover === Cover.MIXEDGRASS ? mixv(G.BACK, G.SUCCULENT, 0.6) : G.BACK; break;
    default: base = mixv(G.PAN, G.CRUST, sstep(0.45, 0.8, p) * 0.9); if (s.cover === Cover.MIXEDGRASS) base = mixv(base, G.SUCCULENT, 0.7);
  }
  if (s.cover === Cover.MOUND) base = mixv(base, [0.52, 0.46, 0.37], 0.5); // pale burrow aprons of excavated mud
  if (s.far > 0) base = mixv(base, G.APRON_FAR, sstep(0, 40, s.far)); // the apron's low far woodland: greener and hazier
  const f = 1 + 0.12 * n + 0.16 * m;
  return [clamp(base[0] * f, 0, 1), clamp(base[1] * f, 0, 1), clamp(base[2] * f, 0, 1)];
}

/** Ground-layer plant { h, color, keep } or null: salt-marsh succulents (samphire) and a few grasses on the back mangrove floor and the pan edge; bare mud everywhere else. */
export function grassSpec(cover, veg, s) {
  switch (cover) {
    case Cover.MIXEDGRASS: return { h: 0.14, color: [0.46, 0.5, 0.26], keep: 0.3 }; // samphire flush
    case Cover.SHRUB: return s && s.habitat === Habitat.BACK ? { h: 0.2, color: [0.36, 0.44, 0.24], keep: 0.12 } : null; // sparse seedlings under Ceriops
    default: return null; // mud, sand, crust, water, canopy floor, snags: bare
  }
}

// ---------- apron: landward woodland rising slowly, open water seaward ----------
export const APRON = Object.freeze({ FROM_M: 1000, RISE_M: 7, TO_M: 2500 });
/** Terrain sampler for the apron: the frame's own terrain inside (identical, so no seam), mangrove woodland that rises a few metres landward of the salt pan, the bands carried sideways, open bay water seaward. */
export function apronSampler(sample) {
  return (x, y) => {
    const s = sample(x, y);
    if (y >= -APRON.FROM_M) return s;
    const rise = APRON.RISE_M * sstep(APRON.FROM_M, APRON.TO_M, -y) * (0.6 + 0.4 * vnoise(x, y, 500, 304));
    const out = { ...s, dtm: s.dtm + rise, elev: s.elev + rise, far: rise, depth: 0 };
    if (rise > 0.8) { out.habitat = Habitat.BACK; out.cover = Cover.SHRUB; out.veg = 2.5; }
    return out;
  };
}

// ---------- trees ----------
export const SPACING_M = 16;
export const CAPS = Object.freeze({ TREES: 4200, CERIOPS: 3400, ROOTS: 1400, PNEUMA: 1400, TRUNKS: 40 });
export const LOD = Object.freeze({ ROOTS_NEAR_M: 380, PNEUMA_NEAR_M: 300 });
const KIND = Object.freeze({ [Habitat.FRINGE]: 'avicennia', [Habitat.FOREST]: 'rhizophora', [Habitat.BACK]: 'ceriops' });
/**
 * Mangrove stands from the terrain on a SPACING_M lattice (jittered): [{ x, y, h, r, kind: 'avicennia' | 'rhizophora' | 'ceriops', u, rootH, apron? }] where the sample has a canopy
 * (cover RIPARIAN_TREE in the fringe and forest, SHRUB with veg >= 2 in the back mangroves), plus a thinned scatter of forest and back mangrove on the apron beyond the frame
 * (landward and either side) out to `apronR`. `sample` should be the apron sampler so the apron cells carry their own habitat. Capped, deterministic.
 */
export function mangroveTrees(sample, apronR = 0) {
  const out = [];
  const R = Math.max(1000, apronR) + SPACING_M, N = Math.ceil(R / SPACING_M);
  for (let iy = -N; iy <= N; iy++) for (let ix = -N; ix <= N; ix++) {
    const x = (ix + 0.2 + 0.6 * hash2(ix, iy, 311)) * SPACING_M, y = (iy + 0.2 + 0.6 * hash2(ix, iy, 312)) * SPACING_M;
    const inFrame = Math.abs(x) < 1000 && Math.abs(y) < 1000;
    if (!inFrame && (apronR <= 1000 || Math.hypot(x, y) > apronR - 40 || y > 20)) continue; // the apron carries woodland only on the landward side (the bay is open water)
    if (y > 130 || y < -R) continue;
    const s = sample(x, y), kind = KIND[s.habitat];
    if (!kind) continue;
    const canopy = kind === 'ceriops' ? s.cover === Cover.SHRUB && s.veg >= 1.5 : s.cover === Cover.RIPARIAN_TREE;
    if (!canopy) continue;
    if (!inFrame && hash2(ix, iy, 313) > (kind === 'ceriops' ? 0.05 : kind === 'rhizophora' ? 0.2 : 0.35)) continue; // apron: much thinner (it is seen only at a distance)
    const u = hash2(ix, iy, 314);
    out.push({ x, y, h: Math.max(1, s.veg), r: kind === 'rhizophora' ? 5.5 + 2.2 * u : kind === 'avicennia' ? 3.6 + 1.6 * u : 2 + 0.9 * u, kind, u, rootH: s.rootH || 0, ...(inFrame ? {} : { apron: true }) });
  }
  return out.sort((a, b) => (a.apron ? 1 : 0) - (b.apron ? 1 : 0)); // frame stands first, so a cap trims the apron, never the model's own mangroves
}
/** Tree proportions { trunkH, trunkR, crownR, crownHalf, cz, bark } for { h, r, kind } (heights already scaled). */
export function treeForm(t, rnd = () => 0.5) {
  const riz = t.kind === 'rhizophora', av = t.kind === 'avicennia';
  const trunkH = t.h * (riz ? 0.3 : av ? 0.34 : 0.3), crownHalf = (t.h - trunkH) / 2;
  return { trunkH, trunkR: (riz ? 0.3 : av ? 0.2 : 0.09) * (0.85 + 0.3 * rnd(1)), crownR: t.r, crownHalf, cz: trunkH + crownHalf, bark: riz ? [0.34, 0.24, 0.2] : av ? [0.4, 0.36, 0.3] : [0.34, 0.28, 0.2] };
}
/** Crown colour (0-1 rgb): grey-green silvery Avicennia, deep glossy Rhizophora, yellow-green Ceriops. */
export function crownRgb(kind, u = 0.5) {
  const v = 0.9 + 0.2 * u;
  return kind === 'rhizophora' ? [0.13 * v, 0.3 * v, 0.14 * v] : kind === 'avicennia' ? [0.3 * v, 0.42 * v, 0.28 * v] : [0.32 * v, 0.42 * v, 0.2 * v];
}
/** Crown lobes [{ a, rr, dz, sr, sz, g }] (angle, radial offset share, height offset share, radius share, height share, brightness): broad and many-lobed for Rhizophora, fewer for the rest. */
export function crownLobes(kind, rnd) {
  const n = kind === 'rhizophora' ? 5 : kind === 'avicennia' ? 4 : 3, out = [];
  for (let i = 0; i < n; i++) out.push({ a: (i / n) * 6.283 + rnd(20 + i) * 0.9, rr: 0.2 + 0.4 * rnd(30 + i), dz: -0.2 + 0.6 * rnd(40 + i), sr: 0.5 + 0.14 * rnd(50 + i), sz: 0.4 + 0.2 * rnd(60 + i), g: 0.84 + 0.3 * rnd(70 + i) });
  return out;
}
/** Pneumatophore cluster spikes [{ x, y, h, r }] round a tree at the origin (peg roots 20-35 cm tall, scattered to about 3.4 m): deterministic. */
export function pneumatophores(n = 16, seed = 0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = hash2(i, seed, 321) * 6.283, d = 0.5 + 2.9 * Math.sqrt(hash2(i, seed, 322));
    out.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, h: 0.2 + 0.18 * hash2(i, seed, 323), r: 0.022 + 0.012 * hash2(i, seed, 324) });
  }
  return out;
}
/** Stilt-root arches [{ a, out (m), top (m above the ground), r }] of a Rhizophora of crown radius R: roots leave the trunk about 1.5 m up and plant 1.5-2.5 m out. */
export function stiltRoots(R = 5.5, seed = 0, n = 8) {
  const out = [];
  for (let i = 0; i < n; i++) out.push({ a: (i / n) * 6.283 + hash2(i, seed, 331) * 0.6, out: Math.min(2.6, 0.3 * R + 0.8 + hash2(i, seed, 332)), top: 1.2 + 0.7 * hash2(i, seed, 333), r: 0.05 + 0.03 * hash2(i, seed, 334) });
  return out;
}

// ---------- poses ----------
/** Ids the mangrove pose table covers. */
export const POSE_IDS = new Set(Object.values(ID));
export const CRAB_IDS = new Set([ID.FIDDLER, ID.SAND_FIDDLER, ID.TREE_CRAB, ID.MUD_CRAB]); // walk sideways (the soldier crab marches forward)
export const SIDEWAYS_RAD = Math.PI / 2;
const smooth01 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Pose tables (illustrative; rad unless noted). Crabs are plan 'lobster': HEAD = eye stalks (head +up), WING_L/WING_R = the claws (`tuck` sweeps them back; the figure's major claw is WING_L on the orange fiddler and WING_R on the sand fiddler), LEG_* legs. */
export const MANGROVE_POSE = Object.freeze({
  CRAB_FREEZE: { head: -0.5, drop: 0.12, tuck: 0.15, bobK: 0, rateK: 0, swingK: 0 }, // stopped, eye stalks raised, claws held in
  CRAB_HOME: { head: -0.2, drop: 0.05, tuck: 0.3, rateK: 1.5 }, // scuttling sideways to the burrow: faster legs
  CRAB_MOUTH: { head: -0.65, drop: 0.5, tuck: 0.25, bobK: 0, rateK: 0, swingK: 0 }, // crouched at the burrow mouth, eyes up
  CRAB_DOWN: { head: -0.4, drop: 0.85, tuck: 0.6, bobK: 0, rateK: 0, swingK: 0 }, // hidden: only the eye stalks show (view3d also sinks the figure)
  WAVE_HZ: 1.1, WAVE_AMP: 0.7, // male fiddler: the big claw sweeps while foraging (tuck 0 .. WAVE_AMP at WAVE_HZ)
  WADER_STALK: { head: 0.5, pitch: 0.12, drop: 0.1, bobK: 0.2 }, WADER_STRIKE: { head: 1.2, pitch: 0.35, bobK: 0 },
  PERCH: { head: -0.1, pitch: -0.25, drop: -0.05, bobK: 0.1 }, // kingfisher upright on its branch, watching the flat
  AMBUSH: { drop: 0, head: -0.08, bobK: 0, swingK: 0, rateK: 0 }, // crocodile sunk so only the eyes, nostrils and scute rows break the water; the head tilts up a little to keep them out (no pose drop: view3d sinks the figure to the water line and a clipping plane hides the rest)
  FISH_CRUISE: { bobK: 0.6, rateK: 0.8 },
  SKIP_REST: { pitch: -0.12, tuck: 0.2, bobK: 0, rateK: 0, flapK: 0, swingK: 0 }, // mudskipper on the mud: propped nose-up on its pectoral fins, tail still (no swimming beat out of water)
  SKIP_MOVE: { pitch: -0.08, bobK: 1, rateK: 1.6, flapK: 1.2 }, // skipping: pectoral 'crutching' and quick tail flicks
  SKIP_MOVING_MS: 0.05, // m/s above which a mudskipper is drawn skipping
});
const WADERS = new Set([ID.EGRET, ID.HERON, ID.WHIMBREL]);
const FISH = new Set([ID.MULLET, ID.TOADFISH, ID.JACK, ID.BARRAMUNDI]); // the mudskipper lives on the mud: its own SKIP poses
/**
 * Pose targets for a mangrove species in `state`, or null to fall through to look.js. `state` is the sim state or, for crabs, the escape stage ('freeze' | 'home' | 'mouth' | 'down')
 * that view3d passes from sim.mangrove().crabs; a foraging fiddler with seed < 0.5 is a male and waves ('forage' or 'wave'). Returns the look.js poseParams shape. Pure.
 */
export function mangrovePose(speciesId, state, speedMs, tSec = 0, seed = 0, o = {}) {
  if (!POSE_IDS.has(speciesId)) return null;
  const out = { head: 0, drop: 0, pitch: 0, tuck: 0, tail: 0, bobK: 1, swingK: 1, rateK: 1, flapK: 1, bounce: 0 };
  const P = MANGROVE_POSE, t = o.calm ? 0 : tSec, amp = o.calm ? 0 : 1;
  const set = (p) => { for (const k of Object.keys(p)) out[k] = p[k]; return out; };
  if (CRAB_IDS.has(speciesId) || speciesId === ID.SOLDIER_CRAB) {
    if (state === Stage.FREEZE || state === 'alert') return set(P.CRAB_FREEZE);
    if (state === Stage.HOME || state === 'flee') return set(P.CRAB_HOME);
    if (state === Stage.MOUTH) return set(P.CRAB_MOUTH);
    if (state === Stage.DOWN || state === 'hidden') return set(P.CRAB_DOWN);
    if ((state === 'wave' || state === 'forage') && (speciesId === ID.FIDDLER || speciesId === ID.SAND_FIDDLER) && seed < 0.5) {
      const w = 0.5 + 0.5 * Math.sin(6.2831853 * (t * P.WAVE_HZ + seed * 7)); // the male's big claw: a slow sweep, and a short rest between waves
      out.tuck = amp * P.WAVE_AMP * w * smooth01(0.2, 0.5, 0.5 + 0.5 * Math.sin(6.2831853 * (t * 0.17 + seed * 3)));
      out.head = -0.15; out.bobK = 0.3;
      return out;
    }
    if (state === 'forage') { const feed = amp * Math.max(0, Math.sin(6.2831853 * (t * 1.6 + seed * 5))); out.head = -0.1 + 0.15 * feed; out.bobK = 0.4; return out; }
    return null;
  }
  if (WADERS.has(speciesId)) {
    if (o.strike || state === 'chase' || state === 'strike') return set(P.WADER_STRIKE);
    if (state === 'hunt' || state === 'stalk') { set(P.WADER_STALK); out.head += amp * 0.05 * Math.sin(6.2831853 * (t * 0.3 + seed)); return out; }
    return null;
  }
  if (speciesId === ID.KINGFISHER && (state === 'perch' || state === 'rest' || state === 'alert')) { set(P.PERCH); out.head += amp * 0.04 * Math.sin(6.2831853 * (t * 0.4 + seed)); return out; }
  if (speciesId === ID.CROCODILE && crocLurks(state)) return set(P.AMBUSH);
  if (speciesId === ID.MUDSKIPPER) return set(Number.isFinite(speedMs) && speedMs > P.SKIP_MOVING_MS ? P.SKIP_MOVE : P.SKIP_REST);
  if (FISH.has(speciesId) && (state === 'cruise' || state === 'transit' || state === 'hunt' || state === 'forage')) return set(P.FISH_CRUISE);
  return null;
}
/** A crocodile lies in wait (eyes and snout only) while it ambushes, rests, or holds an ambush hunt ('hunt'); it surfaces to strike ('chase') or travel. Shared by the pose and view3d's sink. */
export const crocLurks = (state) => state === 'ambush' || state === 'hunt' || state === 'rest';
/** Body lengths a crocodile in ambush is sunk below the water line (rendering aid). Measured on the figure: leg tops 0.126-0.130 body lengths above its feet, back scutes 0.135, eyes and tail
 *  crest 0.138; the surface at 0.131 hides the legs and leaves the eyes, the top of the head and the scute rows, and view3d's clipping plane hides the rest. */
export const AMBUSH_SINK_UNITS = 0.131;
/** Body lengths a swimming rakali is sunk (rendering aid). Measured on the figure: back 0.212, head top 0.192, head bottom 0.051; at 0.14 the head, ears and back ride above the surface as a swimming water rat's do. */
export const RAKALI_SWIM_SINK_UNITS = 0.14;
/**
 * Rendering aid, NOT a model value: crabs (3 cm) and mudskippers (12 cm) are drawn at least DISPLAY_FLOOR_M long once the camera is further than DISPLAY_FAR_M, easing back to true size
 * at DISPLAY_NEAR_M or closer (honest scale only up close). `sc` is the size view3d already chose (true length, or the angular minimum); returns the larger of that and the eased floor.
 */
export const DISPLAY = Object.freeze({ FLOOR_M: 0.17, NEAR_M: 0.6, FAR_M: 3, TINY_M: 0.16 });
export function displayLen(len, camDist, sc = len) {
  if (!(len < DISPLAY.TINY_M)) return sc;
  const w = smooth01(DISPLAY.NEAR_M, DISPLAY.FAR_M, camDist);
  return Math.max(sc, len + (DISPLAY.FLOOR_M - len) * w);
}
/** Metres a crab at `stage` is sunk into the ground for a figure of body width `len` (down: only the eye stalks show; measured on the fiddler figures: body and claws top out at 0.46-0.50 body lengths, eye stalks at 0.72-0.81). */
export function crabSink(stage, len) {
  return stage === Stage.DOWN ? len * 0.55 : stage === Stage.MOUTH ? len * 0.12 : 0;
}

// ---------- water ----------
/** Water-surface height (scene units) for the contract's tide height `tideM` (m above LAT) at relief exaggeration k. */
export const waterZ = (tideM, k = 1) => (Number.isFinite(tideM) ? tideM : DEFAULT_TIDE_M) * k;
/** Depth (m) of water over ground at elevation `elev` for the tide: the sampler's `depth`, recomputed here so the 3-D view never depends on the sim's clock. */
export const depthOver = (elev, tideM) => Math.max(0, (Number.isFinite(tideM) ? tideM : DEFAULT_TIDE_M) - elev);
/** True when a crab's patch is flooded (it is plugged down, and the figure is not drawn). */
export const floodedAt = (elev, tideM) => depthOver(elev, tideM) > WET_DEPTH_M;
/** GLSL for the terrain fragment shader's tidal block (the view3d.js TIDAL branch): the bed below the surface `uTideZ` fades to turbid water with depth, a foam line at the edge, and wet glossy mud just above it. */
export const TIDE_GLSL = `
  {
    float gpfTd = uTideZ - vGpfW.z;
    vec3 gpfWc = mix( vec3( ${WATER_RGB.shallow.map((v) => v.toFixed(3)).join(', ')} ), vec3( ${WATER_RGB.deep.map((v) => v.toFixed(3)).join(', ')} ), smoothstep( 0.0, 1.6, gpfTd ) );
    float gpfFade = 1.0 - exp( -max( gpfTd, 0.0 ) * ${TIDE_LOOK.TURBID_PER_M.toFixed(2)} );
    float gpfWet = ( 1.0 - smoothstep( 0.0, ${TIDE_LOOK.WET_M.toFixed(2)}, -gpfTd ) ) * step( gpfTd, 0.0 );
    col *= 1.0 - ${TIDE_LOOK.WET_DARKEN.toFixed(2)} * gpfWet;
    col = mix( col, gpfWc * ( 0.9 + 0.2 * d2.r ), gpfFade * step( 0.0, gpfTd ) );
    float gpfFoam = ( 1.0 - smoothstep( 0.0, ${TIDE_LOOK.FOAM_M.toFixed(2)}, abs( gpfTd ) ) ) * ( 0.55 + 0.45 * d1.g );
    col = mix( col, vec3( ${WATER_RGB.foam.map((v) => v.toFixed(3)).join(', ')} ), gpfFoam * 0.55 );
    gpfWaterMask = gpfWet * 0.35;
  }`;

// ---------- three.js ----------
/**
 * Build the mangrove vegetation and the water plane in `scene`. ctx: { scene, sample (the frame sampler), apronSample, features, k (relief exaggeration), apronR }.
 * Returns { update({ camera, mg, dist }), dispose(), stats, tideZ() }. One water disc is created once and moved to the tide height every frame; trees are instanced
 * (crowns and trunks for everything, stilt roots and pneumatophores re-placed near the camera only).
 */
export function createMangroveScene(THREE, ctx) {
  const { scene, sample, apronSample = sample, k = 1, apronR = 2600 } = ctx;
  const disposables = [], group = new THREE.Group();
  scene.add(group);
  const own = (o) => { disposables.push(o); return o; };
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  const merge = (list) => {
    const gs = list.map((p) => (p.geo.index ? p.geo.toNonIndexed() : p.geo));
    let total = 0;
    for (const g of gs) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), cols = new Float32Array(total * 3);
    let o = 0;
    gs.forEach((g, gi) => {
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      const c = list[gi].color;
      for (let i = 0; i < g.attributes.position.count; i++) { const tt = 0.85 + 0.3 * clamp(g.attributes.position.getZ(i) / (list[gi].h || 1), 0, 1); cols.set([c[0] * tt, c[1] * tt, c[2] * tt], (o + i) * 3); }
      o += g.attributes.position.count; g.dispose();
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    out.computeBoundingSphere();
    return own(out);
  };
  const stem = (r0, r1, len, lean, az, px, py, pz, seg = 4) => {
    const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1); g.rotateX(Math.PI / 2); g.translate(0, 0, len / 2);
    g.applyMatrix4(new THREE.Matrix4().makeTranslation(px, py, pz).multiply(new THREE.Matrix4().makeRotationZ(az)).multiply(new THREE.Matrix4().makeRotationX(lean)));
    return g;
  };
  const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => { const g = new THREE.IcosahedronGeometry(r, 0); g.scale(sx, sy, sz); g.translate(x, y, z); return g; };
  const mat = own(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const matTwo = own(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const mk = (geo, material, cap, shadow = true) => {
    const m = new THREE.InstancedMesh(geo, material, cap);
    m.setColorAt(0, new THREE.Color(1, 1, 1)); m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true;
    group.add(m); own(m);
    return m;
  };
  const put = (mesh, i, x, y, z, sx, sy, sz, rz, rgb) => {
    dummy.rotation.set(0, 0, rz); dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix); col.setRGB(rgb[0], rgb[1], rgb[2]); mesh.setColorAt(i, col);
  };
  const done = (mesh, n) => { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; };

  // Unit trees (height 1, crown radius 1 horizontally): scaled per instance by (r, r, h). Crowns are lobed balls; the trunk carries the bark colour.
  const crownGeo = (kind) => {
    const parts = [], rnd = (q) => hash2(7, q, 341);
    for (const l of crownLobes(kind, rnd)) {
      const cz = 0.68 + l.dz * 0.18;
      parts.push({ geo: ball(l.sr, Math.cos(l.a) * l.rr, Math.sin(l.a) * l.rr, cz, 1, 1, l.sz * 0.75), color: [l.g, l.g, l.g], h: 1 });
    }
    return merge(parts);
  };
  const trunkGeo = (kind) => {
    const f = treeForm({ h: 1, r: 1, kind }, () => 0.5);
    const parts = [{ geo: stem(0.04, 0.025, f.trunkH * 1.2, 0, 0, 0, 0, 0, 5), color: f.bark, h: 1 }];
    for (let i = 0; i < 3; i++) parts.push({ geo: stem(0.022, 0.012, 0.45, 0.45, i * 2.1, 0, 0, f.trunkH * 0.8, 4), color: f.bark, h: 1 });
    return merge(parts);
  };
  const rootGeo = (() => { // eight stilt-root arches of a unit-radius Rhizophora (scaled by the crown radius): leave the trunk, bow out, plant in the mud
    const parts = [], c = [0.38, 0.27, 0.2];
    for (const s of stiltRoots(5.5, 1, 8)) {
      const dx = Math.cos(s.a), dy = Math.sin(s.a), o = s.out, top = s.top;
      parts.push({ geo: stem(s.r, s.r * 0.8, top * 1.05, 0.0, 0, dx * o * 0.2, dy * o * 0.2, 0, 4), color: c, h: 2 });
      parts.push({ geo: stem(s.r * 0.9, s.r * 0.5, Math.hypot(o, top) * 0.9, Math.atan2(o * 0.8, top) * 1.0, s.a - Math.PI / 2, dx * o * 0.2, dy * o * 0.2, top * 0.75, 4), color: c, h: 2 });
    }
    return merge(parts);
  })();
  const pneumaGeo = (() => {
    const parts = [], c = [0.3, 0.25, 0.2];
    for (const p of pneumatophores(16, 3)) parts.push({ geo: stem(p.r, p.r * 0.4, p.h, 0, 0, p.x, p.y, 0, 3), color: c, h: p.h });
    return merge(parts);
  })();
  const kinds = ['avicennia', 'rhizophora', 'ceriops'];
  const crowns = {}, trunks = {};
  for (const kd of kinds) { crowns[kd] = mk(crownGeo(kd), matTwo, kd === 'ceriops' ? CAPS.CERIOPS : CAPS.TREES); trunks[kd] = mk(trunkGeo(kd), mat, kd === 'ceriops' ? CAPS.CERIOPS : CAPS.TREES); }
  const rootMesh = mk(rootGeo, mat, CAPS.ROOTS, false), pneumaMesh = mk(pneumaGeo, mat, CAPS.PNEUMA, false);

  const ts = 1 + 0.4 * (k - 1);
  const trees = mangroveTrees(apronSample, apronR);
  const counts = { avicennia: 0, rhizophora: 0, ceriops: 0 };
  const placed = trees.filter((t) => { const cap = t.kind === 'ceriops' ? CAPS.CERIOPS : CAPS.TREES; if (counts[t.kind] >= cap) return false; counts[t.kind]++; return true; });
  for (const kd of kinds) {
    let n = 0;
    for (const t of placed) {
      if (t.kind !== kd) continue;
      const z = apronSample(t.x, t.y).dtm * k - 0.05, g = 0.85 + 0.3 * t.u, rgb = crownRgb(kd, t.u), f = treeForm({ ...t, h: t.h * ts }, () => 0.5), rz = t.u * 6.283;
      put(crowns[kd], n, t.x, t.y, z, t.r, t.r, t.h * ts, rz, [rgb[0] * g, rgb[1] * g, rgb[2] * g]);
      put(trunks[kd], n, t.x, t.y, z, f.trunkR / 0.04, f.trunkR / 0.04, t.h * ts, rz, (() => { const q = 0.85 + 0.3 * hash2(n, 3, 342); return [q, q, q]; })());
      n++;
    }
    done(crowns[kd], n); done(trunks[kd], n);
  }
  const near = placed.filter((t) => !t.apron && (t.kind === 'rhizophora' || t.kind === 'avicennia'));
  let lodAt = null;
  function placeNear(cx, cy) {
    let nr = 0, np = 0;
    const R2 = LOD.ROOTS_NEAR_M * LOD.ROOTS_NEAR_M, P2 = LOD.PNEUMA_NEAR_M * LOD.PNEUMA_NEAR_M;
    for (const t of near) {
      const d2 = (t.x - cx) * (t.x - cx) + (t.y - cy) * (t.y - cy);
      if (t.kind === 'rhizophora' && d2 < R2 && nr < CAPS.ROOTS) { const z = sample(t.x, t.y).dtm * k - 0.05, s = t.r / 5.5; put(rootMesh, nr++, t.x, t.y, z, s, s, s * ts, t.u * 6.283, [1, 1, 1]); }
      else if (d2 < P2 && np < CAPS.PNEUMA) { const z = sample(t.x, t.y).dtm * k - 0.02; put(pneumaMesh, np++, t.x, t.y, z, 1, 1, 1, t.u * 6.283, [1, 1, 1]); }
    }
    done(rootMesh, nr); done(pneumaMesh, np);
  }

  // Water: one disc the size of the apron, moved to the tide height each frame (never rebuilt), blended over the bed; the terrain shader tints the bed under it and draws the foam line.
  const waterMat = own(new THREE.MeshPhongMaterial({ color: WATER_RGB.surface, transparent: true, opacity: TIDE_LOOK.PLANE_OPACITY, shininess: 90, specular: 0x7a8f94, depthWrite: false, side: THREE.DoubleSide }));
  const water = new THREE.Mesh(own(new THREE.CircleGeometry(apronR, 72)), waterMat);
  water.renderOrder = 4; water.frustumCulled = false; group.add(water);
  let tideZ = waterZ(DEFAULT_TIDE_M, k);
  water.position.set(0, 0, tideZ);

  const stats = { trees: placed.length, roots: 0, pneuma: 0, tideZ };
  function update({ camera, mg = null, dist = 600 }) {
    const cp = camera.position;
    tideZ = waterZ(mg?.tideM, k);
    water.position.z = tideZ; stats.tideZ = tideZ;
    if (!lodAt || Math.hypot(cp.x - lodAt.x, cp.y - lodAt.y) > Math.max(10, 0.04 * dist)) { lodAt = { x: cp.x, y: cp.y }; placeNear(cp.x, cp.y); stats.roots = rootMesh.count; stats.pneuma = pneumaMesh.count; }
  }
  function dispose() { scene.remove(group); for (const o of disposables) o.dispose?.(); }
  return { update, dispose, stats, group, tideZ: () => tideZ };
}
