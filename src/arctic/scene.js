// Arctic biome: what the 3-D view needs to draw a snow-covered tundra valley (mirrors src/amazon/scene.js; docs/ARCTIC-PLAN.md §5 item 7, §7 Phase 3).
// Pure data and functions, no DOM, no three.js. Rendering only, never read by the model. Every value is illustrative: colours are hand-set for
// legibility, and the snow surface is the snow.js melt model drawn as a shader, not measured snow.
import { Cover, hash2 } from '../contracts.js';
import { Habitat } from './ids.js';
import { SNOW } from './snow.js';

export const SKY = Object.freeze({ top: '#6f93b8', mid: '#aebfcf', horizon: '#e3e8ea' }); // illustrative: pale, cool, low-contrast arctic sky
export const FOG_COLOR = 0xdde4e8; // illustrative: matches the horizon, so far snow fades into the sky
export const SUN_COLOR = 0xeaf0fb; // illustrative: cool, low arctic sun
export const SUN_ALT_DEG = 24; // illustrative: late-May sun at Bylot is never high; long shadows give the drifts their relief
export const SUN_INTENSITY = 1.1; // illustrative: raised against the low altitude (Lambert light is proportional to sin(altitude))
export const HEMI_SKY = 0xbcd0e6; // illustrative
export const HEMI_GROUND = 0x8f9bab; // illustrative: bounce light off snow, blue-grey
export const HEMI_INTENSITY = 0.62; // illustrative

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (v) => clamp(v, 0, 1);
const smoothstep = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mixv = (a, b, t) => a.map((v, i) => v + (b[i] - v) * clamp01(t));

/** Snow-free tundra ground albedo (0-1 rgb) by habitat (src/arctic/ids.js). Seen through thin snow, on bare patches and on melted ground. */
export const GROUND = Object.freeze({
  [Habitat.MESIC]: [0.42, 0.35, 0.24], // illustrative: brown-olive hummocky tundra (moss, sedge litter, dwarf shrubs)
  [Habitat.WET]: [0.32, 0.31, 0.21], // illustrative: green-brown sedge meadow
  [Habitat.RIDGE]: [0.5, 0.45, 0.35], // illustrative: grey-tan gravel and lichen on the wind-scoured crest
  [Habitat.DRIFT]: [0.35, 0.32, 0.22], // illustrative: damp ground under a lee drift, the last to show
  [Habitat.GRAVEL]: [0.5, 0.48, 0.43], // illustrative: river gravel bars
  [Habitat.WATER]: [0.13, 0.19, 0.23], // illustrative: lake and river bed seen through the water
  SHRUB: [0.32, 0.3, 0.19], // illustrative: dwarf-willow patches
  ROCK: [0.45, 0.44, 0.4], // illustrative: boulders and outcrops
  MOUND: [0.42, 0.38, 0.28], // illustrative: owl-nest knoll and hummocks
  COLONY: [0.34, 0.39, 0.22], // illustrative: grazed, manured goose meadow
  TROUGH: [0.22, 0.26, 0.17], // illustrative: wet polygon troughs
  GRAVEL_SOIL: [0.46, 0.43, 0.36], // illustrative: shader soil (steep banks, specks of gravel and lichen in the sward)
});

/** Tundra ground patches the shader tints over the ground colour once the snow is off. All illustrative. */
export const TUNDRA_LOOK = Object.freeze({
  LICHEN: [0.6, 0.6, 0.4], // pale grey-green crustose and foliose lichen
  CRUST: [0.66, 0.42, 0.18], // orange crust lichen on the drier hummocks
  MOSS: [0.2, 0.3, 0.1], // moss cushions in the damp
  LICHEN_MIX: 0.5, CRUST_MIX: 0.4, MOSS_MIX: 0.5, // peak share of each over the ground colour
});

/** Open water of the lake and river (cold, dark blue-grey) and the ice that covers it until the melt (shader). */
export const WATER_RGB = Object.freeze({ deep: [0.045, 0.075, 0.1], shallow: [0.13, 0.19, 0.21], sheen: [0.55, 0.65, 0.78], sheenBase: 0.02 });
export const ICE_RGB = Object.freeze([0.74, 0.82, 0.88]); // illustrative: pale blue lake and river ice
export const ICE_MELT = Object.freeze([0.15, 0.55]); // illustrative: melt fraction over which the ice (and its snow) goes to open water

/** Snow surface look (shader constants, mirrored by snowCover below). All illustrative. */
export const SNOW_LOOK = Object.freeze({
  RGB: [0.92, 0.95, 0.98], // sunlit snow
  SHADE_RGB: [0.58, 0.69, 0.87], // blue shading of deep snow and hollows
  GHOST_SHALLOW: [0.66, 0.9, 0.96], // X-ray: shallow snow, pale cyan
  GHOST_DEEP: [0.08, 0.42, 0.78], // X-ray: deep snow, strong blue
  COVER_LO_M: 0.015, // depth (plus patch noise) at which the ground starts to show through
  COVER_HI_M: 0.1, // and at which the snow is a continuous white sheet
  PATCH_AMP_M: 0.13, // swing of the patch noise in depth: sets how ragged the edge of a melting patch is
  PROBE_M: 8, // distance of the four depth probes the relief shading reads
  BUMP_K: 2.6, // strength of the sun-side shading of drift slopes
  BLUE_DEPTH_M: 0.9, // snow this deep (or deeper) takes the full blue shade
  XRAY_ALPHA: 0.3, // X-ray: how much of the snow colour stays over the ground
  XRAY_GROUND_LIFT: 1.25, // X-ray: the ground is drawn a little brighter so it reads through the ghosted snow
  CONTOUR_M: 0.25, // X-ray: depth contour spacing
  SPARKLE: 0.35, // fine crystal glitter
  RIPPLE: 0.05, // wind-ripple relief of the snow surface (brightness)
});
/** Colour of an animal under the snow in the X-ray view (emissive tint). */
export const GHOST = Object.freeze({ emissive: 0x1fb8d8, opacity: 0.85 });

// ---------- value noise (colour mottling) ----------
const vnoise = (x, y, cell, seed) => {
  const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy);
  let tx = fx - i, ty = fy - j;
  tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const a = hash2(i, j, seed), b = hash2(i + 1, j, seed), c = hash2(i, j + 1, seed), d = hash2(i + 1, j + 1, seed);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
};

/** Snow-free ground colour (0-1 rgb) at a world point, from the terrain sample's habitat and cover. Vertex colour of the terrain meshes. */
export function groundColor(s, x = 0, y = 0) {
  let base = GROUND[s?.habitat] || GROUND[Habitat.MESIC];
  const cv = s?.cover;
  if (cv === Cover.SHRUB) base = GROUND.SHRUB;
  else if (cv === Cover.ROCK) base = GROUND.ROCK;
  else if (cv === Cover.MOUND) base = GROUND.MOUND;
  else if (cv === Cover.COLONY_CLIPPED && s.habitat !== Habitat.GRAVEL) base = GROUND.COLONY;
  else if (cv === Cover.WALLOW) base = GROUND.TROUGH;
  const n = vnoise(x, y, 3, 177) - 0.5, m = vnoise(x, y, 25, 178) - 0.5, hum = vnoise(x, y, 9, 179) - 0.5; // fine mottling, broad patches, tussock-scale hummocks
  const f = 1 + 0.12 * n + 0.2 * m + 0.14 * hum;
  const c = base.map((v) => clamp01(v * f));
  const wet = clamp01(s?.wet ?? 0);
  return wet > 0 && s?.habitat !== Habitat.WATER ? mixv(c, [c[0] * 0.8, c[1] * 0.88, c[2] * 0.85], wet) : c;
}

/**
 * Ground-layer plant { h, color, keep } for a sample, or null where none grows (same call shape as amazon/scene.js grassSpec). Sedge tufts in
 * the wet meadows, low dwarf-willow and lichen tussocks on mesic ground and under drifts, nothing on ridges, gravel, rock or water.
 * `keep` is the share of lattice points that get a tuft.
 */
export function grassSpec(cover, veg, s) {
  const hab = s?.habitat;
  if (!hab || hab === Habitat.RIDGE || hab === Habitat.GRAVEL || hab === Habitat.WATER) return null;
  if (cover === Cover.WATER || cover === Cover.ROCK || cover === Cover.MOUND || cover === Cover.SNAG) return null;
  const v = Number.isFinite(veg) ? veg : 0.1;
  if (hab === Habitat.WET) return { h: clamp(v * 0.8, 0.12, 0.28), color: hex(0xa0a05a), keep: 0.9 }; // last year's sedge, tawny green
  if (cover === Cover.SHRUB) return { h: 0.18, color: hex(0x6e6a3c), keep: 0.8 }; // dwarf willow
  return { h: clamp(v * 0.9, 0.06, 0.14), color: hex(0x948a52), keep: 0.5 }; // mesic and drift: tussock, moss and lichen
}

/** Dwarf-willow shrub size for the 3-D shrub instances (view3d shrubRow): real dwarf willows are prostrate and buried until the snow thins, not a prairie sagebrush. */
export function shrubForm(veg, u) {
  return { h: clamp(veg * 0.5, 0.08, 0.18) * (0.8 + 0.4 * u), rgb: [0.3, 0.3, 0.17] };
}

// ---------- tundra ground layer geometry ----------
/**
 * A sedge tussock / dwarf-shrub cushion, unit height round +Z, footprint radius about 0.55: a dark, low hump of old leaf bases under a crown of
 * arching leaves whose tips droop outward (the tufted-sedge and cottongrass habit), not the spiky upright blades of the plains tuft.
 * Non-indexed triangles { pos, col }; col is a brightness multiplier on the instance colour (base dark, tips pale). Pure; illustrative.
 */
export function tussockData(n = 9) {
  const pos = [], col = [];
  const T = (a, b, c, ta, tb, tc) => { pos.push(...a, ...b, ...c); col.push(ta, ta, ta, tb, tb, tb, tc, tc, tc); };
  // the cushion: a low dome of 7 sides in 2 rings
  const ring = (r, z, k) => Array.from({ length: 7 }, (_, i) => { const a = (i / 7) * Math.PI * 2 + k; return [Math.cos(a) * r, Math.sin(a) * r, z]; });
  const r0 = ring(0.4, 0.0, 0), r1 = ring(0.3, 0.17, 0.2), top = [0, 0, 0.24];
  for (let i = 0; i < 7; i++) {
    const j = (i + 1) % 7;
    T(r0[i], r0[j], r1[i], 0.45, 0.45, 0.6); T(r0[j], r1[j], r1[i], 0.45, 0.6, 0.6); T(r1[i], r1[j], top, 0.6, 0.6, 0.75);
  }
  // the leaves: each rises from near the centre, bends at the knee and droops; a triangle fan of 3 triangles
  for (let l = 0; l < n; l++) {
    const a = l * 2.39996 + 0.4, h = 0.75 + 0.25 * (((l * 0.618034) % 1)), ca = Math.cos(a), sa = Math.sin(a);
    const rise = 0.08 + 0.1 * (l % 3) / 2, reach = 0.4 + 0.2 * (((l * 0.381966) % 1));
    const at = (r, z, w) => [ca * r - sa * w, sa * r + ca * w, z];
    const w0 = 0.06, w1 = 0.04;
    const b = [at(0.08, 0.14, -w0), at(0.08, 0.14, w0)];
    const m = [at(0.08 + rise, 0.14 + 0.78 * h, -w1), at(0.08 + rise, 0.14 + 0.78 * h, w1)];
    const tip = at(reach + 0.08, 0.14 + 0.4 * h, 0);
    T(b[0], b[1], m[0], 0.8, 0.8, 1.15); T(b[1], m[1], m[0], 0.8, 1.15, 1.15);
    T(m[0], m[1], tip, 1.15, 1.15, 1.6);
  }
  return { pos: Float32Array.from(pos), col: Float32Array.from(col) };
}

// ---------- the snow surface ----------
// The sim's snowpack (snow.js createSnowpack.at) gives depth(m) = d0 * (1 - (m / tOut)^MELT_SHAPE) while m < tOut, and 0 after. The shader needs
// d0 and tOut per point. snow.js does not export tOut, so it is recovered from two calls to at(): d0 = at(x, y, 0).depthCm and the depth at a
// small probe melt PROBE_MELT (below the smallest possible tOut, SNOW.MELT_MIN_TOUT): depthProbe = d0 * (1 - (PROBE / tOut)^S), so
// tOut = PROBE / (1 - depthProbe / d0)^(1 / S). Exact up to float error.

export const PROBE_MELT = 0.08; // below SNOW.MELT_MIN_TOUT (0.1), so the point is always still snow-covered at the probe

/** Melt fraction at which a point is bare, from its late-winter depth d0 and its depth at PROBE_MELT (both cm). */
export function tOutFromProbe(d0Cm, probeCm) {
  if (!(d0Cm > 0)) return 1;
  const r = clamp(probeCm / d0Cm, 0, 1 - 1e-9);
  return PROBE_MELT / Math.pow(1 - r, 1 / SNOW.MELT_SHAPE);
}

/** Snow depth (cm) at melt fraction `melt` for a point with late-winter depth snow0Cm and bare-at melt tOut. Same formula as snowpack.at(...).depthCm. */
export function snowDepthCm(melt, snow0Cm, tOut) {
  const m = clamp01(melt);
  return m >= tOut ? 0 : snow0Cm * (1 - Math.pow(m / tOut, SNOW.MELT_SHAPE));
}

/** Share of the ground the snow covers (0-1) for a snow depth in cm and a patch-noise offset in m: what the shader draws (thin snow shows the ground). */
export function coverOf(depthCm, noiseM = 0) {
  return smoothstep(SNOW_LOOK.COVER_LO_M, SNOW_LOOK.COVER_HI_M, depthCm / 100 + noiseM);
}

/** { depthCm, cover } of the snow at melt `melt` for a point (snow0Cm, tOut): the helper the shader mirrors. cover is 0 once the depth is 0. */
export function snowCoverAt(melt, snow0Cm, tOut) {
  const depthCm = snowDepthCm(melt, snow0Cm, tOut);
  return { depthCm, cover: coverOf(depthCm) };
}

// ---------- snow field texture (what the shader reads) ----------
// RGBA8, one texel per `cell` metres, texel centres at x0 + (i + 0.5) * cell: R = d0 / MAX_CM, G = tOut, B = 0, A = 255.
export const SNOW_FIELD = Object.freeze({
  FRAME: { x0: -1000, y0: -1000, cell: 5, n: 400 }, // illustrative: the 2 km frame at 5 m (about 0.9 s to build); beyond it the apron field is read
  APRON: { x0: -2640, y0: -2640, cell: 40, n: 132 }, // illustrative: the scenery apron (radius 2.6 km) at 40 m
});

/** One row j of a snow field into data (see buildSnowField). */
function snowFieldRow(snowpack, data, { x0, y0, cell, n }, j) {
  const y = y0 + (j + 0.5) * cell;
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * cell;
    const d0 = snowpack.at(x, y, 0).depthCm;
    const tOut = tOutFromProbe(d0, snowpack.at(x, y, PROBE_MELT).depthCm);
    const o = (j * n + i) * 4;
    data[o] = Math.round(clamp01(d0 / SNOW.MAX_CM) * 255);
    data[o + 1] = Math.round(clamp01(tOut) * 255);
    data[o + 3] = 255;
  }
}

/** Build a snow-field texture for a region from a snowpack ({ at(x, y, meltFrac) }). Returns { data: Uint8Array, x0, y0, cell, n }. */
export function buildSnowField(snowpack, { x0, y0, cell, n }) {
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) snowFieldRow(snowpack, data, { x0, y0, cell, n }, j);
  return { data, x0, y0, cell, n };
}

const FIELD_MEMO = new WeakMap(); // snowpack -> Map(spec -> { data, j })
/**
 * buildSnowField memoised per snowpack and spec, filled a few rows at a time: returns the field once complete, else null after about
 * budgetMs of work (default: no limit). ui.js warms it in idle time after load, so the first switch to 3-D reuses it. Same values as
 * buildSnowField.
 */
export function snowFieldFor(snowpack, spec, budgetMs = Infinity) {
  let m = FIELD_MEMO.get(snowpack);
  if (!m) FIELD_MEMO.set(snowpack, (m = new Map()));
  let e = m.get(spec);
  if (!e) m.set(spec, (e = { data: new Uint8Array(spec.n * spec.n * 4), j: 0 }));
  const end = performance.now() + budgetMs;
  while (e.j < spec.n) {
    snowFieldRow(snowpack, e.data, spec, e.j++);
    if (performance.now() > end && e.j < spec.n) return null;
  }
  return { data: e.data, x0: spec.x0, y0: spec.y0, cell: spec.cell, n: spec.n };
}

/** Bilinear read of a snow field at a world point, as the GPU does it (clamped at the edge): { d0Cm, tOut }. */
export function sampleSnowField(field, x, y) {
  const { data, x0, y0, cell, n } = field;
  const fx = clamp((x - x0) / cell - 0.5, 0, n - 1), fy = clamp((y - y0) / cell - 0.5, 0, n - 1);
  const i = Math.min(n - 2, Math.floor(fx)), j = Math.min(n - 2, Math.floor(fy)), u = fx - i, v = fy - j;
  const at = (a, b, c) => data[((j + b) * n + i + a) * 4 + c];
  const l = (c) => (at(0, 0, c) * (1 - u) + at(1, 0, c) * u) * (1 - v) + (at(0, 1, c) * (1 - u) + at(1, 1, c) * u) * v;
  return { d0Cm: (l(0) / 255) * SNOW.MAX_CM, tOut: l(1) / 255 };
}

/** Snow depth in metres at a world point and melt fraction, from a field (the frame field inside the frame, else the apron field). */
export function fieldDepthM(frame, apron, x, y, melt) {
  const f = x >= frame.x0 && y >= frame.y0 && x < frame.x0 + frame.n * frame.cell && y < frame.y0 + frame.n * frame.cell ? frame : apron;
  const s = sampleSnowField(f, x, y);
  return snowDepthCm(melt, s.d0Cm, s.tOut) / 100;
}
