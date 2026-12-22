// Desert biome 2-D map furniture (mirrors src/river/map.js): habitat colours, feature glyphs, the legend, the giving-up-density (GUD) heat map, drum ripples,
// tail-flag marks and the snake ambush sites coloured by state. Pure data and helpers (no DOM, no three.js); render.js draws, desert/scene.js reuses the
// colours in 3-D. Rendering only: nothing here feeds the simulation. Every colour and size is illustrative (hand-set for legibility on the map tiles).
// Reads the sim <-> look contract of docs/DESERT-PLAN.md §8b (`sim.desert()`); every reader tolerates a missing or partial object.
import { Cover } from '../contracts.js';
import { Habitat } from './ids.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Habitat colours (RGB 0-255): the five habitats of ids.js, plainly distinct on the tiles. */
export const HABITAT_RGB = Object.freeze({
  [Habitat.FLAT]: [222, 202, 152], // open sandy flat: pale tan
  [Habitat.BUSH]: [118, 146, 68], // under a creosote or mesquite canopy: olive
  [Habitat.WASH]: [244, 236, 204], // the wash floor: very pale loose sand
  [Habitat.BAJADA]: [156, 114, 94], // rocky bajada: brown-grey
  [Habitat.MOUND]: [184, 112, 62], // banner-tail mound: rust-brown bare soil
});
/** The darker banks of the wash, mesquite crowns, bajada pavement: variations inside a habitat. */
const VARIANT = Object.freeze({
  WASH_BANK: [206, 178, 128], MESQUITE: [84, 112, 66], PAVEMENT: [112, 96, 82], ANNUAL: [200, 184, 120],
});

/** Map colour [r, g, b] (0-255) of a terrain sample: habitat colour, with the wash banks, the mesquite crowns, bajada pavement and annual-grass patches shaded. */
export function mapRgb(s) {
  switch (s.habitat) {
    case Habitat.MOUND: return HABITAT_RGB[Habitat.MOUND];
    case Habitat.WASH:
      if (s.cover === Cover.RIPARIAN_TREE) return mix(VARIANT.MESQUITE, HABITAT_RGB[Habitat.WASH], 0.25);
      if (s.cover === Cover.SHRUB) return mix(HABITAT_RGB[Habitat.BUSH], HABITAT_RGB[Habitat.WASH], 0.35);
      return s.cover === Cover.COLONY_CLIPPED ? HABITAT_RGB[Habitat.WASH] : VARIANT.WASH_BANK;
    case Habitat.BAJADA:
      if (s.cover === Cover.ROCK) return VARIANT.PAVEMENT;
      if (s.cover === Cover.RIPARIAN_TREE) return VARIANT.MESQUITE;
      if (s.cover === Cover.SHRUB) return mix(HABITAT_RGB[Habitat.BUSH], HABITAT_RGB[Habitat.BAJADA], 0.4);
      return HABITAT_RGB[Habitat.BAJADA];
    case Habitat.BUSH: return s.cover === Cover.RIPARIAN_TREE ? VARIANT.MESQUITE : HABITAT_RGB[Habitat.BUSH];
    default:
      if (s.cover === Cover.ROCK) return VARIANT.PAVEMENT;
      return s.cover === Cover.MIXEDGRASS ? VARIANT.ANNUAL : HABITAT_RGB[Habitat.FLAT];
  }
}

// ---------- feature glyphs ----------
/** Feature kind (terrain.js allFeatures) -> glyph name. */
export const GLYPH_OF = Object.freeze({
  krat_mound: 'mound', rock: 'rock', burrow: 'burrow', saguaro: 'saguaro', mesquite_snag: 'snag', creosote: 'creosote', mesquite: 'mesquite', desert_willow: 'willow',
});
export const glyphOf = (kind) => GLYPH_OF[kind] || null;
export const GLYPH = Object.freeze({
  mound: '#7a4426', moundFill: 'rgba(200,128,70,0.55)', rock: '#6f6a62', burrow: '#2a1c12', saguaro: '#1f5a2c', snag: '#3a2c1e', creosote: '#5c6a2a', mesquite: '#2f5a26', willow: '#5f8a3a',
  halo: 'rgba(255,255,255,0.8)',
});

// ---------- signals and snakes ----------
export const SIGNAL_RGB = Object.freeze({
  drum: [255, 176, 40], // seismic ripple: amber
  flag: [255, 244, 190], // tail flag (visual only): warm white
  flagIr: [255, 72, 24], // tail flag with the heated tail (infrared): orange-red
});
/** Snake ambush-site colours (RGB 0-255) by state: ambush (waiting, not yet found), found (seen by prey), leave (abandoning), approach (drawn to drumming), strike. */
export const SNAKE_STATE_RGB = Object.freeze({
  ambush: [232, 163, 23], found: [214, 48, 129], leave: [70, 120, 210], approach: [200, 30, 30], strike: [110, 0, 0],
});
export const SNAKE_STATES = Object.freeze(Object.keys(SNAKE_STATE_RGB));

/** Map-state of one snake from `sim.desert().snakes[i]`: 'leave' and 'approach' win, then 'found' (seen by prey) over plain 'ambush'; 'strike' as is; null for a snake that is not at a site. */
export function snakeMarkState(sn) {
  if (!sn) return null;
  if (sn.state === 'leave' || sn.state === 'approach' || sn.state === 'strike') return sn.state;
  if (sn.state === 'ambush') return sn.found ? 'found' : 'ambush';
  return sn.found && sn.site ? 'found' : null;
}
/** Ambush marks [{ x, y, state, rgb, found, id, speciesId }]: at the chosen site when there is one, else at the snake. Snakes that are foraging are not marked. */
export function ambushMarks(desert) {
  const out = [];
  for (const sn of desert?.snakes ?? []) {
    const state = snakeMarkState(sn);
    if (!state) continue;
    const at = sn.site && Number.isFinite(sn.site.x) ? sn.site : sn;
    if (!Number.isFinite(at.x) || !Number.isFinite(at.y)) continue;
    out.push({ x: at.x, y: at.y, state, rgb: SNAKE_STATE_RGB[state], found: !!sn.found, id: sn.id, speciesId: sn.speciesId });
  }
  return out;
}

/** Age (s) of a timed event at sim time `now`: `e.age` when it carries one, else now - e.t (the contract's `t` is the sim time of the bout); clamped at 0. */
export function eventAge(e, now) {
  if (Number.isFinite(e?.age)) return Math.max(0, e.age);
  return Number.isFinite(e?.t) && Number.isFinite(now) ? Math.max(0, now - e.t) : 0;
}
export const RIPPLE = Object.freeze({ KEEP_S: 10, PERIOD_S: 2.2, RINGS: 3, DEFAULT_RANGE_M: 12 });
/** Concentric ripple rings of a drum bout at age `age`: [{ r (m), alpha 0..1 }]; the rings expand to `rangeM` and fade, the whole thing fades over KEEP_S. [] once it is spent. */
export function rippleRings(age, rangeM) {
  if (!(age >= 0) || age >= RIPPLE.KEEP_S) return [];
  const R = rangeM > 0 ? rangeM : RIPPLE.DEFAULT_RANGE_M, whole = 1 - age / RIPPLE.KEEP_S;
  const out = [];
  for (let i = 0; i < RIPPLE.RINGS; i++) {
    const u = (age / RIPPLE.PERIOD_S + i / RIPPLE.RINGS) % 1;
    out.push({ r: R * (0.08 + 0.92 * u), alpha: clamp((1 - u) * whole * 0.95, 0, 1) });
  }
  return out;
}
/** Live drums with their age: [{ x, y, rangeM, age }], spent ones dropped. */
export function liveDrums(desert, now) {
  const out = [];
  for (const d of desert?.drums ?? []) {
    if (!Number.isFinite(d?.x) || !Number.isFinite(d?.y)) continue;
    const age = eventAge(d, now);
    if (age < RIPPLE.KEEP_S) out.push({ x: d.x, y: d.y, rangeM: d.rangeM > 0 ? d.rangeM : RIPPLE.DEFAULT_RANGE_M, age });
  }
  return out;
}
/** Live tail flags: [{ x, y, ir }]. */
export function liveFlags(desert) {
  const out = [];
  for (const f of desert?.flags ?? []) if (Number.isFinite(f?.x) && Number.isFinite(f?.y)) out.push({ x: f.x, y: f.y, ir: !!f.ir });
  return out;
}

// ---------- giving-up-density heat map ----------
/**
 * Perceptually ordered palette for seed left in a patch: low GUD (the forager worked it down: fearless, used) is dark violet, rising through teal to bright
 * yellow for a patch left rich (feared, avoided). Lightness rises monotonically with the density (a viridis-like ramp), so the order reads in greyscale too.
 */
export const GUD_STOPS = Object.freeze([[0, [58, 6, 84]], [0.28, [58, 82, 140]], [0.55, [30, 146, 130]], [0.8, [128, 200, 64]], [1, [252, 232, 36]]]);
export const GUD_MAX_G = 5; // illustrative: seed density (g) drawn as the top of the ramp (the richest seed patch is 5 g, gud.js CONST.SEED_G)
/** [r, g, b] 0-255 for a seed density g (grams per cell). */
export function gudRgb(g, max = GUD_MAX_G) {
  const t = clamp((Number.isFinite(g) ? g : 0) / (max > 0 ? max : GUD_MAX_G), 0, 1);
  let i = 0;
  while (i < GUD_STOPS.length - 2 && t > GUD_STOPS[i + 1][0]) i++;
  const [t0, c0] = GUD_STOPS[i], [t1, c1] = GUD_STOPS[i + 1];
  return mix(c0, c1, t1 > t0 ? (t - t0) / (t1 - t0) : 0).map((v) => Math.round(v));
}
/** Relative luminance 0-1 of an [r, g, b] 0-255 colour (Rec. 709 weights on the display values). */
export const luma = (c) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
/**
 * Fill RGBA `out` (nx * ny * 4) from the sim's seed grid `gud = { nx, ny, cell, x0, y0, data }` for a canvas whose row 0 is the NORTH edge. Cells that are not
 * finite are left transparent. Returns the image size { w, h } and the world rectangle it covers, or null when there is no grid.
 */
export function gudImage(gud, out, alpha = 150) {
  if (!gud || !(gud.nx > 0) || !(gud.ny > 0) || !gud.data) return null;
  const { nx, ny, data } = gud;
  if (out.length < nx * ny * 4) return null;
  for (let j = 0; j < ny; j++) {
    const row = ny - 1 - j; // image row 0 is the north edge
    for (let i = 0; i < nx; i++) {
      const g = data[j * nx + i], o = (row * nx + i) * 4;
      if (!Number.isFinite(g)) { out[o + 3] = 0; continue; }
      const c = gudRgb(g);
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = alpha;
    }
  }
  return { w: nx, h: ny, x0: gud.x0, y0: gud.y0, x1: gud.x0 + nx * gud.cell, y1: gud.y0 + ny * gud.cell };
}

export const DESERT_LEGEND = Object.freeze([
  { color: 'rgb(222,202,152)', text: 'open flat' }, { color: 'rgb(118,146,68)', text: 'under a bush' }, { color: 'rgb(244,236,204)', text: 'wash' },
  { color: 'rgb(156,114,94)', text: 'rocky bajada' }, { color: 'rgb(184,112,62)', text: 'kangaroo-rat mound' },
  { color: 'rgb(255,176,40)', text: 'drum ripple' }, { color: 'rgb(255,72,24)', text: 'tail flag with heat (infrared)' },
  { color: 'rgb(232,163,23)', text: 'snake ambush' }, { color: 'rgb(214,48,129)', text: 'snake found' }, { color: 'rgb(70,120,210)', text: 'snake leaving' },
  { color: 'rgb(200,30,30)', text: 'snake approaching a drum' },
  { color: 'rgb(58,6,84)', text: 'GUD low (used)' }, { color: 'rgb(252,232,36)', text: 'GUD high (feared)' },
]);
