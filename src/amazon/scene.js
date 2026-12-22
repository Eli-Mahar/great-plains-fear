// Amazon biome: what the 2-D map and the 3-D view need to draw a lowland rainforest (mirrors the parts of src/reef/scene.js and
// src/savanna/scene.js that render.js and view3d.js read). Pure data and functions, no DOM, no three.js. Every value is illustrative:
// colours are hand-set for legibility, and the canopy crowns are procedural interpolation of terrain.js canopyH, not measured trees.
import { Cover, FRAME_MIN, FRAME_MAX } from '../contracts.js';

export const SKY = Object.freeze({ top: '#7fa6b8', mid: '#b4c8c4', horizon: '#d6dccf' }); // illustrative: humid, hazy tropical sky
export const FOG_COLOR = 0xb9c6b6; // illustrative: green-grey haze over the canopy
export const SUN_COLOR = 0xfff1d8; // illustrative
export const HEMI_SKY = 0xc8dcd2; // illustrative
export const HEMI_GROUND = 0x3c4a2c; // illustrative: green bounce light from the forest floor and leaves

/** Map colours (0-255 rgb). Illustrative. */
export const MAP = Object.freeze({
  water: [86, 128, 140],
  wet: [104, 122, 92],
  gap: [150, 168, 92], // treefall gap: bright regrowth
  floodLow: [74, 104, 66], // open floodplain forest
  floodHigh: [36, 72, 44],
  terraLow: [64, 96, 58], // terra firme, thin canopy
  terraHigh: [22, 58, 34], // terra firme, closed tall canopy
});

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));

/** 2-D map colour of a terrain sample: darker where the canopy is closed and tall, floodplain greener-grey, water blue-grey, gaps bright. */
export function mapRgb(s) {
  if (!s) return MAP.terraLow;
  if (s.cover === Cover.WATER) return MAP.water;
  if ((s.gaps ?? 0) > 0.5) return mix(MAP.gap, MAP.terraLow, 1 - s.gaps); // gaps is 0-1 (1 at a gap centre)
  const closed = (s.canopy ?? 0.5) * Math.min(1, (s.canopyH ?? 30) / 50);
  const base = (s.flood ?? 0) >= 0.5 ? mix(MAP.floodLow, MAP.floodHigh, closed) : mix(MAP.terraLow, MAP.terraHigh, closed);
  const wet = s.wet ? mix(base, MAP.wet, 0.5 * s.wet) : base;
  return mix(wet, [wet[0] * 0.85, wet[1] * 0.92, wet[2] * 0.85], s.under ?? 0); // dense understory a touch darker
}

/** Canopy crown grid for the 3-D view: spacing near the centre and beyond (m), the inner radius, and crown size as a share of spacing. */
export const CANOPY = Object.freeze({
  NEAR_M: 18, // illustrative: crown spacing within NEAR_R_M of the centre
  FAR_M: 45, // illustrative: coarser beyond, to keep the instance count down
  NEAR_R_M: 380, // illustrative
  APRON_M: 90, // illustrative: crown spacing on the round scenery apron beyond the frame (natural look only; seen only far off, through haze)
  CROWN_FRAC: 0.62, // illustrative: crown radius / spacing
  MIN_H_M: 12, // illustrative: no crown where the canopy is lower (gaps, water edge)
  HIDE_ABOVE_M: 14, // illustrative: with the canopy toggle off, crowns of trees taller than this are not drawn (their trunks stay), so the understory flock is visible
  SNAG_SHARE: 0.012, // illustrative: share of grid cells with a standing dead tree instead of a crown
  PALM_SHARE: [0.06, 0.2], // illustrative: share of cells with an arborescent palm (Iriartea / Socratea type), terra firme and floodplain; more palms where the ground floods
  PALM_TALL: [0.4, 0.6], // illustrative: share of those palms (terra firme, floodplain) that grow up to the canopy surface (Iriartea reaches the subcanopy and some reach the canopy)
  AGUAJAL: { cx: 330, cy: -430, R_M: 190, SHARE: 0.7, STEP_M: 11, FILL: 0.55 }, // illustrative: a Mauritia palm swamp (aguajal) round the oxbow centre: extra palm share at the centre, fading to nothing at R_M; wet ground adds to it; plus a dense STEP_M lattice of palms filled with probability FILL x weight, so the stand shows from above
});

const hash = (i, j, s) => { let h = (i * 374761393 + j * 668265263 + s * 2246822519) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/**
 * Canopy trees as view3d collectTrees entries {x, y, r, h, snag, kind: 'canopy' | 'palm' | 'snag', u}, sampled on a jittered grid from sample().canopyH.
 * Deterministic; skips water, gaps and low canopy. About 3,000 crowns over the 2 km frame.
 */
export function canopyTrees(sample, apronR = 0) {
  const out = [];
  const add = (step, inner, apron = false) => {
    const lo = apron ? -apronR : FRAME_MIN, n = Math.round(((apron ? apronR : FRAME_MAX) - lo) / step);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const cx = lo + (i + 0.5) * step, cy = lo + (j + 0.5) * step;
      const r0 = Math.hypot(cx, cy);
      if (apron) { if (r0 > apronR - step || (cx > FRAME_MIN - step / 2 && cx < FRAME_MAX + step / 2 && cy > FRAME_MIN - step / 2 && cy < FRAME_MAX + step / 2)) continue; } // apron: only the ring outside the frame
      else if (inner ? r0 > CANOPY.NEAR_R_M : r0 <= CANOPY.NEAR_R_M) continue;
      const x = cx + (hash(i, j, step) - 0.5) * step * 0.7, y = cy + (hash(j, i, step + 1) - 0.5) * step * 0.7;
      const s = sample(x, y);
      if (!s || s.cover === Cover.WATER || (s.gaps ?? 0) > 0.5 || !((s.canopyH ?? 0) >= CANOPY.MIN_H_M)) continue;
      if (hash(i, j, step + 2) > (s.canopy ?? 0.8)) continue; // thinner canopy, fewer crowns
      const fl = s.flood ?? 0, q = hash(i, j, step + 5);
      const A = CANOPY.AGUAJAL, swampW = fl * (1 - clamp01((Math.hypot(x - A.cx, y - A.cy) - A.R_M * 0.45) / (A.R_M * 0.55))) + 0.6 * clamp01(((s.wet ?? 0) - 0.1) / 0.5); // 1 in the palm swamp, along the wet margin of the water
      const palmShare = CANOPY.PALM_SHARE[0] + (CANOPY.PALM_SHARE[1] - CANOPY.PALM_SHARE[0]) * fl + A.SHARE * clamp01(swampW);
      const kind = q < CANOPY.SNAG_SHARE ? 'snag' : q < CANOPY.SNAG_SHARE + palmShare ? 'palm' : 'canopy'; // palms more on the floodplain, most in the aguajal
      const e = { x, y, r: step * CANOPY.CROWN_FRAC * (0.8 + 0.4 * hash(i, j, step + 3)), h: s.canopyH * (0.85 + 0.25 * hash(i, j, step + 4)), snag: kind === 'snag', kind, u: hash(i, j, step + 6) };
      if (kind === 'palm') {
        e.swamp = swampW > 0.35; // Mauritia type: tall, reaches the canopy surface
        e.tall = e.swamp || hash(i, j, step + 7) < CANOPY.PALM_TALL[0] + (CANOPY.PALM_TALL[1] - CANOPY.PALM_TALL[0]) * fl;
      }
      out.push(e);
    }
  };
  add(CANOPY.NEAR_M, true);
  add(CANOPY.FAR_M, false);
  { // the aguajal: a dense stand of Mauritia palms on the wet floodplain round the oxbow
    const A = CANOPY.AGUAJAL, n = Math.round((2 * A.R_M) / A.STEP_M);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = A.cx - A.R_M + (i + 0.5 + (hash(i, j, 91) - 0.5) * 0.8) * A.STEP_M, y = A.cy - A.R_M + (j + 0.5 + (hash(j, i, 92) - 0.5) * 0.8) * A.STEP_M;
      const d = Math.hypot(x - A.cx, y - A.cy);
      if (d > A.R_M) continue;
      const s = sample(x, y);
      if (!s || s.cover === Cover.WATER || (s.flood ?? 0) < 0.5 || (s.gaps ?? 0) > 0.5 || !((s.canopyH ?? 0) >= CANOPY.MIN_H_M)) continue;
      const w = (1 - clamp01((d - A.R_M * 0.45) / (A.R_M * 0.55))) + 0.6 * clamp01(((s.wet ?? 0) - 0.1) / 0.5);
      if (hash(i, j, 93) > A.FILL * Math.min(1, w)) continue;
      out.push({ x, y, r: 6, h: s.canopyH * (0.85 + 0.25 * hash(i, j, 94)), snag: false, kind: 'palm', swamp: true, tall: true, u: hash(i, j, 95) });
    }
  }
  if (apronR > 0) add(CANOPY.APRON_M, false, true); // the forest runs on past the frame onto the scenery apron
  return out;
}

// ---------- 3-D natural look (view3d.js wiring; pure data and geometry builders, no three.js) ----------
// Target: a Manu-type lowland forest, 40-60 m canopy (RESEARCH §16.1). Everything below is rendering, not model, and illustrative.

/** Ground albedo (0-1 rgb) for the terrain shader and vertex colours. */
export const GROUND = Object.freeze({
  LITTER_DARKEN: 0.45, // illustrative: the cover colour (src/amazon/tables.js) is a litter brown; the floor is darker in the shade
  SILT: [0.36, 0.32, 0.26], // illustrative: whitewater-floodplain silt, greyer than terra firme
  SILT_MIX: 0.55, // illustrative: how far the floodplain weight pulls the floor toward silt
  MUD: [0.13, 0.1, 0.065], // illustrative: wet ground at the oxbow and stream
  MUD_MIX: 0.7, // illustrative: wet weight to mud
  CLAY: [0.34, 0.22, 0.14], // illustrative: exposed clay (steep banks, bare patches), shader soil albedo
  HUMUS: [0.16, 0.115, 0.075], // illustrative: dark humus under the litter
  SEEDLING: [0.16, 0.3, 0.1], // illustrative: seedling green tinted over litter where the detail map's alpha marks one
  SEEDLING_MIX: 0.7, // illustrative
});
/** Turbid brown-olive whitewater of the oxbow and stream (not the plains blue). */
export const WATER_RGB = Object.freeze({ deep: [0.026, 0.021, 0.011], shallow: [0.06, 0.047, 0.022], sheen: [0.32, 0.32, 0.21], sheenBase: 0.04, fringe: [0.09, 0.17, 0.05], margin: [0.045, 0.035, 0.02] }); // illustrative: dark black-tea tannin water (reads near-black brown from above, with a faint warm sky sheen, not khaki); sheen = sky reflected, warm olive so a steep view stays brown (sheenBase of it even looking straight down; was a grey-green 0.07, which lifted the dark water to grey); fringe = floating leaves; margin = muddy bank

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const mixv = (a, b, t) => a.map((v, i) => v + (b[i] - v) * clamp01(t));

/** Mid- and far-range forest-floor variation (vertex colour, so it survives where the detail texture fades). All illustrative. */
export const FLOOR = Object.freeze({
  TONE_AMP: 0.34, // litter tone: brightness swing of the large mottling (x1 +- this)
  TONE_SCALES_M: [170, 60, 22], // value-noise wavelengths of the mottling
  HUE_SHIFT: 0.22, // red-brown vs grey-olive swing of the mottling
  HOLLOW_DARK: 0.38, // damp hollows are up to this much darker
  HOLLOW_TINT: [0.07, 0.085, 0.05], // and tend toward a wet, mossy dark olive
  HOLLOW_TINT_MIX: 0.4,
  HOLLOW_REF_M: 0.45, // a spot this much lower than the mean of the ground 40 m round it is a full hollow
  UNDER_DARK: 0.16, // dense understory shades the litter a little darker
  GAP_RGB: [0.24, 0.27, 0.1], // treefall gap: lighter, with green regrowth over the litter
  GAP_MIX: 0.7,
  GRID_HALF_M: 1200, GRID_CELL_M: 20, // lattice the hollow field is cached on (hollow is 0 beyond it)
});

const vh = (i, j, s) => { let h = (i * 374761393 + j * 668265263 + s * 2246822519) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vnoise = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (vh(i, j, s) * (1 - u) + vh(i + 1, j, s) * u) * (1 - v) + (vh(i, j + 1, s) * (1 - u) + vh(i + 1, j + 1, s) * u) * v; };
/** Large-scale litter tone at a world point, in [-1, 1] (three octaves of value noise, mean about 0). Pure. */
export function litterTone(x, y) {
  const [a, b, c] = FLOOR.TONE_SCALES_M;
  return (vnoise(x / a, y / a, 11) * 0.5 + vnoise(x / b, y / b, 12) * 0.3 + vnoise(x / c, y / c, 13) * 0.2 - 0.5) * 2.2;
}
/** Damp-hollow field cached on a lattice: hollow(x, y) in [0, 1], 1 where the ground is lower than its surroundings (water collects, litter stays wet). Pure. */
export function hollowField(sample) {
  const n = Math.round((2 * FLOOR.GRID_HALF_M) / FLOOR.GRID_CELL_M) + 1, c = FLOOR.GRID_CELL_M, h0 = -FLOOR.GRID_HALF_M;
  const z = new Float32Array(n * n), out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) z[j * n + i] = sample(h0 + i * c, h0 + j * c)?.dtm ?? 0;
  const at = (i, j) => z[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let m = 0;
    for (const [di, dj] of [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, 1], [1, -1], [-1, -1]]) m += at(i + di, j + dj);
    out[j * n + i] = clamp01((m / 8 - z[j * n + i]) / FLOOR.HOLLOW_REF_M);
  }
  return (x, y) => {
    const fx = (x - h0) / c, fy = (y - h0) / c;
    if (fx < 0 || fy < 0 || fx > n - 1 || fy > n - 1) return 0;
    const i = Math.min(n - 2, Math.floor(fx)), j = Math.min(n - 2, Math.floor(fy)), u = fx - i, v = fy - j;
    return (out[j * n + i] * (1 - u) + out[j * n + i + 1] * u) * (1 - v) + (out[(j + 1) * n + i] * (1 - u) + out[(j + 1) * n + i + 1] * u) * v;
  };
}

/**
 * Vertex colour of the ground: the (noise-mottled) cover colour darkened to leaf litter, siltier on the floodplain, muddy where wet. Water is left as it is.
 * `m` (optional, { tone, hollow } from litterTone and hollowField): large-scale mottling of the litter, darker mossy damp hollows, lighter green-tinted
 * treefall gaps (s.gaps) and a darker floor under dense understory (s.under). Without `m` only the first three steps apply.
 */
export function groundColor(base, s, m = null) {
  if (!s || s.cover === Cover.WATER) return base;
  // Scalar arithmetic (no per-step arrays): this runs for every mesh vertex and colour-lattice node, so it was a large part of the first 3-D switch.
  const flood = s.flood ?? 0, gaps = s.gaps ?? 0;
  const k = clamp01(GROUND.SILT_MIX * flood * (1 - 0.5 * gaps)), S = GROUND.SILT;
  let r = base[0] * GROUND.LITTER_DARKEN, g = base[1] * GROUND.LITTER_DARKEN, b = base[2] * GROUND.LITTER_DARKEN;
  r += (S[0] - r) * k; g += (S[1] - g) * k; b += (S[2] - b) * k;
  if (m) {
    const t = m.tone ?? 0;
    r *= 1 + FLOOR.TONE_AMP * t + FLOOR.HUE_SHIFT * t * 0.5; g *= 1 + FLOOR.TONE_AMP * t; b *= 1 + FLOOR.TONE_AMP * t - FLOOR.HUE_SHIFT * t * 0.5;
    const gap = clamp01(gaps), kg = clamp01(FLOOR.GAP_MIX * gap), G = FLOOR.GAP_RGB, gt = 1 + 0.25 * t;
    r += (G[0] * gt - r) * kg; g += (G[1] * gt - g) * kg; b += (G[2] * gt - b) * kg;
    const hol = clamp01((m.hollow ?? 0) + 0.5 * flood * (m.hollow ?? 0)) * (1 - gap), kd = 1 - FLOOR.HOLLOW_DARK * hol, kh = clamp01(FLOOR.HOLLOW_TINT_MIX * hol), H = FLOOR.HOLLOW_TINT;
    r *= kd; g *= kd; b *= kd;
    r += (H[0] - r) * kh; g += (H[1] - g) * kh; b += (H[2] - b) * kh;
    const ku = 1 - FLOOR.UNDER_DARK * clamp01(s.under ?? 0) * (1 - gap);
    r *= ku; g *= ku; b *= ku;
  }
  const km = clamp01(GROUND.MUD_MIX * clamp01((s.wet ?? 0) * 1.4 - 0.2)), U = GROUND.MUD;
  return [r + (U[0] - r) * km, g + (U[1] - g) * km, b + (U[2] - b) * km];
}

/** Buttress fin geometry: the inner edge sits at this share of the flare radius, where the fin meets the trunk. */
export const BUTTRESS_RI = 0.3;

/** Tree kinds. trunkFrac: bare trunk share of the height; crownHalf: crown semi-axis as a share of the height; rMul: crown radius multiplier. */
export const TREE = Object.freeze({
  EMERGENT_MIN_H: 55, // illustrative: a tree feature this tall (src/amazon/terrain.js emergents are 60-70 m) is drawn as an emergent
  canopy: { trunkFrac: 0.6, crownHalf: 0.21, rMul: 1, lobes: 6 },
  emergent: { trunkFrac: 0.82, crownHalf: 0.085, rMul: 1.9, lobes: 8, buttressN: [4, 6], buttressH: [5, 9], buttressFlare: [1.7, 2.4] },
  palm: { H: [16, 28], trunkR: [0.1, 0.17], frondL: [4, 6], HIDE_ABOVE_M: 22, REACH: [0.9, 1.1], TALL_FROND_K: 1.55 }, // REACH: a tall or swamp palm's height as a share of the local canopy height (illustrative; the fronds then break the crown surface) // illustrative: a palm taller than HIDE_ABOVE_M counts as canopy layer and loses its fronds with the canopy toggle off
  snag: { hFrac: [0.3, 0.75], trunkR: [0.3, 0.5] },
  bark: [0.4, 0.33, 0.27], // illustrative
  palmBark: [0.55, 0.51, 0.44], // illustrative: pale grey trunk
  snagBark: [0.5, 0.47, 0.42], // illustrative
});

const R2 = (v, lim) => lim[0] + (lim[1] - lim[0]) * v;

/**
 * Drawn form of one tree: { kind, H, trunkH, trunkR, crownR, crownHalf, cz (crown centre above ground), bark, buttress | null, frondL }.
 * `t` is a collectTrees / canopyTrees entry; `rand(k)` a deterministic number in [0, 1) per integer k. Pure.
 */
export function treeForm(t, rand) {
  const kind = t.snag ? 'snag' : t.kind ?? (t.h >= TREE.EMERGENT_MIN_H ? 'emergent' : 'canopy');
  if (kind === 'snag') {
    const H = Math.max(4, t.h * R2(rand(1), TREE.snag.hFrac));
    return { kind, H, trunkH: H, trunkR: R2(rand(2), TREE.snag.trunkR), crownR: 0, crownHalf: 0, cz: H, bark: TREE.snagBark, buttress: null, frondL: 0 };
  }
  if (kind === 'palm') {
    const reach = !!(t.tall || t.swamp);
    const H = reach ? Math.max(R2(rand(1), TREE.palm.H), t.h * R2(rand(7), TREE.palm.REACH)) : R2(rand(1), TREE.palm.H);
    return { kind, H, trunkH: H, trunkR: R2(rand(2), TREE.palm.trunkR) * (reach ? 1.3 : 1), crownR: 0, crownHalf: 0, cz: H, bark: TREE.palmBark, buttress: null, frondL: R2(rand(3), TREE.palm.frondL) * (reach ? TREE.palm.TALL_FROND_K : 1) };
  }
  const K = TREE[kind], H = t.h, crownHalf = H * K.crownHalf, trunkH = H * K.trunkFrac;
  const trunkR = kind === 'emergent' ? 1 + 0.5 * rand(2) : (0.26 + 0.0065 * H) * (0.85 + 0.3 * rand(2));
  const buttress = kind === 'emergent' ? { n: Math.round(R2(rand(3), K.buttressN)), h: R2(rand(4), K.buttressH), flare: (trunkR * R2(rand(5), K.buttressFlare)) / BUTTRESS_RI } : null;
  return { kind, H, trunkH, trunkR, crownR: t.r * K.rMul, crownHalf, cz: trunkH + crownHalf, bark: TREE.bark, buttress, frondL: 0 };
}

/** Per-crown colour from u in [0, 1): mostly deep, yellow-green and blue-green, a few with dull red / orange new-leaf flush. */
export const CROWN_PALETTE = Object.freeze([ // illustrative
  { w: 0.28, rgb: [0.12, 0.27, 0.11] }, // deep green
  { w: 0.22, rgb: [0.2, 0.34, 0.1] }, // yellow-green
  { w: 0.2, rgb: [0.1, 0.27, 0.2] }, // blue-green
  { w: 0.265, rgb: [0.16, 0.3, 0.13] }, // mid green
  { w: 0.02, rgb: [0.36, 0.19, 0.1] }, // dull red-orange flush
  { w: 0.015, rgb: [0.34, 0.3, 0.13] }, // yellow-brown flush
]);
export function crownRgb(u) {
  let acc = 0;
  for (const p of CROWN_PALETTE) { acc += p.w; if (u < acc) return p.rgb; }
  return CROWN_PALETTE[0].rgb;
}

/**
 * Lobes of one broad crown, as fractions: { a: angle, rr: offset / crown radius, dz: offset / crown semi-axis, sr: lobe radius / crown radius,
 * sz: lobe semi-axis / crown semi-axis, g: brightness }. Lobe 0 is the central top. `rand(k)` in [0, 1). Pure.
 */
export function crownLobes(kind, rand, n = TREE[kind]?.lobes ?? 6) {
  const out = [];
  for (let l = 0; l < n; l++) {
    const a = l * 2.39996 + rand(10 + l) * 1.2; // golden angle with jitter
    if (kind === 'emergent') out.push({ a, rr: l === 0 ? 0.1 : 0.3 + 0.5 * rand(30 + l), dz: (rand(40 + l) - 0.4) * 0.5, sr: 0.36 + 0.2 * rand(50 + l), sz: 0.4 + 0.3 * rand(60 + l), g: 0.85 + 0.3 * rand(70 + l) }); // flat umbrella
    else out.push({ a, rr: l === 0 ? 0.05 : 0.25 + 0.5 * rand(30 + l), dz: l === 0 ? 0.35 : (rand(40 + l) - 0.45) * 0.9, sr: 0.42 + 0.26 * rand(50 + l), sz: 0.5 + 0.35 * rand(60 + l), g: 0.8 + 0.35 * rand(70 + l) });
  }
  return out;
}

// ---------- ground layer (replaces the plains grass tufts) ----------
/** Ferns, seedlings and broad-leaved herbs by cover. keep: share of the grass lattice that gets a plant (the forest floor is sparse). h in m. */
export const GROUND_LAYER = Object.freeze({
  [Cover.SHORTGRASS]: { hMin: 0.15, hMax: 0.4, color: [0.12, 0.26, 0.09], keep: 0.14 }, // litter floor: scattered seedlings and small ferns
  [Cover.MIXEDGRASS]: { hMin: 0.2, hMax: 0.5, color: [0.14, 0.3, 0.1], keep: 0.25 },
  [Cover.TALLGRASS_SWALE]: { hMin: 0.35, hMax: 0.9, color: [0.17, 0.3, 0.1], keep: 0.4 }, // wet ground: broad-leaved herbs and sedge
  [Cover.SHRUB]: { hMin: 0.3, hMax: 0.8, color: [0.1, 0.24, 0.09], keep: 0.35 }, // dense understory: ferns
  [Cover.MOUND]: { hMin: 0.1, hMax: 0.3, color: [0.14, 0.26, 0.1], keep: 0.2 }, // moss and seedlings on fallen logs
  [Cover.WALLOW]: { hMin: 0.4, hMax: 1.0, color: [0.24, 0.36, 0.1], keep: 0.5 }, // treefall mud: pioneer herbs
});
const GAP_HERB = Object.freeze({ color: [0.28, 0.4, 0.1], keep: 0.55 }); // illustrative: treefall-gap regrowth, a lighter yellow-green

/** Ground-layer plant { h, color, keep } for a sample, or null where none grows. Same call shape as savanna/scene.js grassSpec, plus the sample for gaps. */
export function grassSpec(cover, veg, s) {
  const g = GROUND_LAYER[cover];
  if (!g) return null;
  const gap = (s?.gaps ?? 0) > 0.5;
  const h = Math.min(g.hMax, Math.max(g.hMin, Number.isFinite(veg) ? veg * 0.25 : 0));
  return { h: gap ? Math.max(h, 0.5) : h, color: gap ? GAP_HERB.color : g.color, keep: gap ? GAP_HERB.keep : g.keep };
}

// ---------- understory (dense `under`, Cover.SHRUB candidates) ----------
export const UNDERSTORY = Object.freeze({
  SHARE: [0.5, 0.25], // illustrative: broad-leaved sapling, then understory palm; the rest are Heliconia-like clumps
  RGB: { sapling: [0.12, 0.27, 0.09], palm: [0.1, 0.25, 0.1], heliconia: [0.18, 0.34, 0.09] }, // illustrative
  H_M: { sapling: [1.2, 3], palm: [1.2, 2.6], heliconia: [1.5, 3.2] }, // illustrative: drawn height
  UNDER_SPARSE_AT: 0.3, // illustrative: floor cover SHORTGRASS with understory density above this still gets a thin scatter of plants
  SPARSE_KEEP: 0.25, // illustrative
  KEEP: 0.3, // illustrative: share of the 3 m candidate lattice kept on dense-understory ground (the frame is 2 km wide, so most cells would otherwise be candidates)
});
/** Understory plant { kind, h, w, rgb } from three numbers in [0, 1) and a brightness. Pure. */
export function understoryPlant(u1, u2, u3, g = 1) {
  const kind = u1 < UNDERSTORY.SHARE[0] ? 'sapling' : u1 < UNDERSTORY.SHARE[0] + UNDERSTORY.SHARE[1] ? 'palm' : 'heliconia';
  const h = R2(u2, UNDERSTORY.H_M[kind]);
  return { kind, h, w: kind === 'sapling' ? h * (0.35 + 0.2 * u3) : h * (0.5 + 0.25 * u3), rgb: UNDERSTORY.RGB[kind].map((v) => v * g) };
}

// ---------- geometry builders (flat arrays; view3d.js wraps them in BufferGeometry) ----------
/**
 * A fan of leaves or fronds around +Z, unit length, as non-indexed triangles { pos, col }. Each leaf is a strip along its midrib that rises at
 * elevation el (from elev[0] to elev[1] across the leaves) and arches over under gravity, with a V fold across its width.
 * opts: n leaves, segs per leaf, elev [lo, hi] radians, width (max half-width / length), arch (droop), taper exponent p, fold, tint [base, tip] brightness, vary (0-1: per-leaf jitter of azimuth, elevation, droop, length, width), notch (0-1: alternate nodes pulled in, so the edge is pinnate).
 */
export function leafFanData({ n = 8, segs = 5, elev = [0.5, 1.3], width = 0.12, arch = 0.6, p = 0.7, fold = 0.5, tint = [0.8, 1.15], vary = 0, notch = 0 } = {}) {
  const pos = [], col = [];
  const tri = (a, b, c, ta, tb, tc) => { pos.push(...a, ...b, ...c); col.push(ta, ta, ta, tb, tb, tb, tc, tc, tc); };
  const rnd = (l, k) => { const v = Math.sin(l * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); }; // deterministic per-leaf jitter (geometry only)
  for (let l = 0; l < n; l++) {
    const az = l * 2.39996 + vary * (rnd(l, 1) - 0.5) * 0.5, el = elev[0] + (elev[1] - elev[0]) * ((l * 0.618034) % 1) + vary * (rnd(l, 2) - 0.5) * 0.3;
    const ar = arch * (1 + vary * (rnd(l, 3) - 0.35)), len = 1 - vary * 0.4 * rnd(l, 4), wk = 1 + vary * (rnd(l, 5) - 0.5) * 0.5; // fronds differ: some stiffer, some drooping low, some short
    const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
    const mid = (t) => { const r = t * ce * len, z = (t * se - ar * t * t) * len; return [ca * r, sa * r, z]; };
    const side = (t, sgn, node) => { // edge point: offset sideways (perpendicular to the azimuth), folded down; alternate nodes pulled in (pinnae)
      const m = mid(t), w = width * wk * Math.sin(Math.PI * Math.pow(t, p)) * sgn * (node % 2 ? 1 - notch : 1);
      return [m[0] - sa * w, m[1] + ca * w, m[2] - Math.abs(w) * fold];
    };
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs, b0 = tint[0] + (tint[1] - tint[0]) * t0, b1 = tint[0] + (tint[1] - tint[0]) * t1;
      const m0 = mid(t0), m1 = mid(t1);
      for (const sgn of [-1, 1]) { const s0 = side(t0, sgn, i), s1 = side(t1, sgn, i + 1); tri(m0, s0, m1, b0, b0, b1); tri(s0, s1, m1, b0, b1, b1); }
    }
  }
  return { pos: Float32Array.from(pos), col: Float32Array.from(col) };
}
export const FROND_PALM = Object.freeze({ n: 10, segs: 6, elev: [0.4, 1.3], width: 0.11, arch: 0.6, p: 0.6, fold: 0.6, tint: [0.85, 1.3] }); // illustrative: starburst of feather fronds, spread wide so it reads from above
export const FROND_FERN = Object.freeze({ n: 8, segs: 4, elev: [0.55, 1.2], width: 0.14, arch: 0.95, p: 0.8, fold: 0.3, vary: 1, notch: 0.45, tint: [0.7, 1.25] }); // illustrative: ground fern, fronds of differing length rise then droop outward in arcs, edges notched like pinnae
/** Palm frond colours (0-1 rgb), lighter yellow-green than the crowns so a palm shows from above. */
export const PALM_RGB = Object.freeze({ iriartea: [0.34, 0.5, 0.14], mauritia: [0.3, 0.46, 0.15] }); // illustrative
export const FROND_HELICONIA = Object.freeze({ n: 5, segs: 3, elev: [1.0, 1.35], width: 0.17, arch: 0.3, p: 0.55, fold: 0.4 }); // illustrative: upright paddle leaves

/**
 * A broad-leaved sapling, unit height around +Z: a thin stem with a few leaf clusters (whorls of two or three leaves at stepped heights and a terminal tuft), as
 * non-indexed triangles { pos, col }. Colour here is a per-vertex RGB multiplier: stem ~ brown, leaves ~ 1, against the plant's instance green.
 */
export function saplingData() {
  const pos = [], col = [];
  const tri = (a, b, c, m) => { pos.push(...a, ...b, ...c); for (let q = 0; q < 3; q++) col.push(...m); };
  const STEM = [4.2, 1.25, 2], LEAF = [1, 1, 1], TIP = [1.2, 1.2, 1.2];
  for (const [ax, ay] of [[1, 0], [0, 1]]) { // stem: two crossed thin tapering ribbons
    const w0 = 0.018, w1 = 0.006, q = (w, z) => [ax * w, ay * w, z];
    tri(q(-w0, 0), q(w0, 0), q(w1, 0.95), STEM); tri(q(-w0, 0), q(w1, 0.95), q(-w1, 0.95), STEM);
  }
  const leaf = (z, az, el, len, wid, m) => { // a folded diamond leaf leaving the stem at height z
    const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
    const at = (t, side, lift) => [ca * ce * t - sa * side, sa * ce * t + ca * side, z + se * t - lift];
    const base = at(0, 0, 0), tip = at(len, 0, len * 0.18), mid = at(len * 0.45, 0, 0), l = at(len * 0.45, -wid, wid * 0.35), r = at(len * 0.45, wid, wid * 0.35);
    tri(base, l, mid, m); tri(l, tip, mid, m); tri(base, mid, r, m); tri(mid, tip, r, m);
  };
  const tiers = [[0.42, 0.28, 0.5], [0.6, 0.3, 0.45], [0.78, 0.26, 0.6]]; // height, leaf length, elevation
  tiers.forEach(([z, len, el], i) => { for (let l = 0; l < 3; l++) leaf(z, i * 1.1 + l * 2.094, el, len, len * 0.38, LEAF); });
  for (let l = 0; l < 3; l++) leaf(0.93, l * 2.094 + 0.5, 0.95, 0.24, 0.1, TIP); // terminal tuft
  return { pos: Float32Array.from(pos), col: Float32Array.from(col) };
}

/** Buttress fins around +Z: unit height, flare radius 1 (inner edge at BUTTRESS_RI), n fins, each two thin faces with a concave outer edge. */
/**
 * Fallen logs (1.15.15): a trunk lying on each 'fallen_log' refuge feature (src/amazon/terrain.js: footprint r 2-3.5 m, mound dh 0.5-0.9 m).
 * Length about 3 x the footprint radius (6-10 m), radius half the mound height, half sunk into the moss mound, bark grading to moss green.
 * Rendering only; illustrative.
 */
export const FALLEN_LOG = Object.freeze({ CAP: 512, LEN_K: [2.6, 3.4], R_K: 0.5, SINK: 0.45, BARK: [0.33, 0.26, 0.18], MOSS: [0.22, 0.3, 0.12] });
/** {len, r, lift, rot, tilt, rgb} for a fallen-log feature; rnd(q) gives hashes in [0, 1). */
export function fallenLogForm(f, rnd) {
  const F = FALLEN_LOG, r = Math.max(0.2, (Number(f.dh) || 0.6) * F.R_K) * (0.85 + 0.3 * rnd(1));
  const len = Math.max(2, (Number(f.r) || 2.5) * (F.LEN_K[0] + (F.LEN_K[1] - F.LEN_K[0]) * rnd(2)));
  const m = 0.25 + 0.6 * rnd(3); // share of moss on the bark
  const rgb = [0, 1, 2].map((i) => (F.BARK[i] + (F.MOSS[i] - F.BARK[i]) * m) * (0.85 + 0.3 * rnd(4)));
  return { len, r, lift: r * (1 - 2 * F.SINK), rot: rnd(5) * Math.PI * 2, tilt: (rnd(6) - 0.5) * 0.08, rgb };
}

export function buttressData(n = 6) {
  const pos = [], col = [];
  for (let f = 0; f < n; f++) {
    const a = (f / n) * Math.PI * 2 + 0.3 * Math.sin(f * 5.1), ca = Math.cos(a), sa = Math.sin(a);
    const at = (r, z, w) => [ca * r - sa * w, sa * r + ca * w, z];
    const th = 0.07; // illustrative: fin half-thickness as a fraction of the flare radius
    for (const w of [-th, th]) {
      pos.push(...at(BUTTRESS_RI * 0.8, 0, w), ...at(BUTTRESS_RI * 0.8, 1, w), ...at(0.62, 0.22, w));
      pos.push(...at(BUTTRESS_RI * 0.8, 0, w), ...at(0.62, 0.22, w), ...at(1, 0, w));
      col.push(1.1, 1.1, 1.1, 1, 1, 1, 0.9, 0.9, 0.9, 1.1, 1.1, 1.1, 0.9, 0.9, 0.9, 0.8, 0.8, 0.8);
    }
  }
  return { pos: Float32Array.from(pos), col: Float32Array.from(col) };
}

/** A liana: two crossed vertical ribbons, unit width, hanging from z = 0 to z = -1. */
export function lianaData() {
  const pos = [], col = [];
  for (const [ax, ay] of [[1, 0], [0, 1]]) {
    const q = (x, z) => [ax * x * 0.5, ay * x * 0.5, z];
    pos.push(...q(-1, 0), ...q(1, 0), ...q(1, -1), ...q(-1, 0), ...q(1, -1), ...q(-1, -1));
    col.push(1.2, 1.2, 1.2, 1.2, 1.2, 1.2, 0.8, 0.8, 0.8, 1.2, 1.2, 1.2, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8);
  }
  return { pos: Float32Array.from(pos), col: Float32Array.from(col) };
}
export const LIANA = Object.freeze({ SHARE: 0.22, LEN_M: [8, 22], WIDTH_M: 0.12, RGB: [0.1, 0.12, 0.07], CAP: 2048 }); // illustrative: share of crowns with a hanging liana; length; ribbon width; colour; instance cap
