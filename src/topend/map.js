// Top End savanna 2-D map furniture (mirrors src/mangrove/map.js): habitat colours, the burn raster (unburnt tan, burning orange, burnt black greying with age, green regrowth), the
// glowing front line, smoke plume outlines, firehawk stick-carry arrows, feature glyphs and the legend. Pure data and helpers (no DOM, no three.js); render.js draws and scene.js
// shares the burn colours with the 3-D ground. Rendering only: nothing here feeds the simulation. Every colour and size is illustrative (hand-set for legibility).
// Reads the sim <-> look contract of docs/TOPEND-PLAN.md §8b (`sim.topend()`); every reader tolerates a missing or partial object.
import { Habitat, Burn, GREEN_PICK_S } from './ids.js';
import { habitatOf, burntRgb, burntWeight, windVec } from './scene.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const fin = (v) => Number.isFinite(v);

/** Habitat colours (RGB 0-255): unburnt tan woodland and grass, orange sandstone, dark-green monsoon forest, a sandy creek and a red track. */
export const HABITAT_RGB = Object.freeze({
  [Habitat.WOODLAND]: [196, 164, 104], // cured grass under open eucalypts: tan
  [Habitat.GRASSLAND]: [214, 184, 112], // open tall grass: paler gold
  [Habitat.ROCK]: [176, 126, 92], // sandstone rise: orange-grey
  [Habitat.MONSOON]: [46, 86, 52], // closed monsoon forest: dark green
  [Habitat.CREEK]: [178, 150, 120], // dry sandy creek line
  [Habitat.TRACK]: [160, 96, 70], // graded track: red-brown
});
/** Map colour [r, g, b] (0-255) of a terrain sample: the habitat colour; the live burn is an overlay (the tile cache is static). */
export function mapRgb(s, x = s?.x ?? 0, y = s?.y ?? 0) {
  const c = HABITAT_RGB[habitatOf(s, x, y)] || HABITAT_RGB[Habitat.WOODLAND];
  const v = fin(s?.veg) ? clamp(0.94 + 0.012 * Math.min(s.veg, 6), 0.9, 1.04) : 1;
  return [clamp(c[0] * v, 0, 255), clamp(c[1] * v, 0, 255), clamp(c[2] * v, 0, 255)];
}

// ---------- feature glyphs ----------
/** Feature kind (terrain.js allFeatures) -> glyph name. */
export const GLYPH_OF = Object.freeze({ termite_mound: 'mound', termite: 'mound', mound: 'mound', burrow: 'burrow', rock_crack: 'crack', outcrop: 'crack', boulder: 'boulder', tree: 'tree', hollow: 'tree' });
export const glyphOf = (kind) => GLYPH_OF[kind] || null;
export const GLYPH = Object.freeze({ mound: '#8a5a3a', mountRing: 'rgba(250,230,200,0.9)', burrow: '#2a1a10', burrowRing: 'rgba(240,220,190,0.9)', crack: '#3a2c24', boulder: '#8a7a6c', tree: '#4c5a2c', treeRing: 'rgba(255,255,255,0.7)' });

// ---------- the burn raster ----------
/** 2-D burn colours (RGB 0-255) for the legend: burning orange, fresh black, ash grey, regrowth green (unburnt is the habitat tan, not drawn). */
export const BURN_RGB = Object.freeze({ burning: [255, 120, 20], fresh: [18, 16, 15], grey: [78, 74, 68], regrowth: [96, 150, 58] });
/** { rgb, alpha } (0-255, 0-1) of one fire cell for the 2-D overlay: burning orange (opaque), burnt black greying with age and greening after GREEN_PICK_S, fading out as it regrows. */
export function burnPixel(state, ageS) {
  if (state === Burn.BURNING) return { rgb: BURN_RGB.burning, alpha: 1 };
  if (state === Burn.BURNT) {
    const c = burntRgb(ageS), w = burntWeight(ageS);
    return { rgb: [Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255)], alpha: w > 0.004 ? clamp(0.15 + 0.8 * w, 0, 0.95) : 0 };
  }
  return { rgb: [0, 0, 0], alpha: 0 };
}
/** Lightness 0-1 of an [r, g, b] 0-255 colour. */
export const luma = (c) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
/**
 * Fill RGBA `out` (nx * ny * 4) for a canvas whose row 0 is the NORTH edge, from the sim's fire snapshot { nx, ny, cell, x0, y0, state, age }. Returns { w, h, x0, y0, x1, y1, burning, burnt }
 * (the world rectangle it covers and the counts), or null when there is no grid.
 */
export function burnImage(fire, out) {
  if (!fire || !(fire.nx > 0) || !(fire.ny > 0) || !fire.state) return null;
  const { nx, ny } = fire;
  if (out.length < nx * ny * 4) return null;
  let burning = 0, burnt = 0;
  for (let j = 0; j < ny; j++) {
    const row = ny - 1 - j;
    for (let i = 0; i < nx; i++) {
      const st = fire.state[j * nx + i], o = (row * nx + i) * 4;
      if (st !== Burn.BURNING && st !== Burn.BURNT) { out[o + 3] = 0; continue; }
      const p = burnPixel(st, fire.age ? fire.age[j * nx + i] : Infinity);
      out[o] = p.rgb[0]; out[o + 1] = p.rgb[1]; out[o + 2] = p.rgb[2]; out[o + 3] = Math.round(255 * p.alpha);
      if (st === Burn.BURNING) burning++; else burnt++;
    }
  }
  return { w: nx, h: ny, x0: fire.x0, y0: fire.y0, x1: fire.x0 + nx * fire.cell, y1: fire.y0 + ny * fire.cell, burning, burnt };
}

// ---------- front, smoke, sticks ----------
export const FRONT = Object.freeze({ rgb: [255, 200, 60], halo: 'rgba(120,20,0,0.85)', width: 2.2, dotM: 6 });
/** Front points [{ x, y }] with finite coordinates, at most `cap`. */
export const frontPoints = (te, cap = 400) => (te?.front || []).filter((p) => p && fin(p.x) && fin(p.y)).slice(0, cap);
/**
 * Smoke plume outlines, one per column { x, y, h, r, strength }: an ellipse from the column foot downwind, longer with height and wind: [{ x, y, rx (along the wind), ry (across),
 * ang (rad, direction downwind), alpha }]. Pure.
 */
export function plumeOutlines(te) {
  const [wx, wy] = windVec(te?.wind), sp = fin(te?.wind?.speedMs) ? te.wind.speedMs : 3, out = [];
  for (const c of te?.smoke || []) {
    if (!c || !fin(c.x) || !fin(c.y)) continue;
    const r = Math.max(8, c.r || 20), hasL = fin(c.dx) && fin(c.dy) && Math.hypot(c.dx, c.dy) > 1, len = hasL ? Math.hypot(c.dx, c.dy) : r * (1.5 + 0.35 * sp) + (c.h || 0) * 0.3, ang = hasL ? Math.atan2(c.dy, c.dx) : Math.atan2(wy, wx), ux = Math.cos(ang), uy = Math.sin(ang);
    out.push({ x: c.x + ux * len * 0.5, y: c.y + uy * len * 0.5, rx: len * 0.5 + r * 0.5, ry: r, ang, alpha: clamp(0.25 + 0.5 * (c.strength ?? 0.5), 0.2, 0.8) });
  }
  return out;
}
export const STICK = Object.freeze({ rgb: [255, 90, 30], KEEP_S: 30 });
/** Firehawk stick-carry arrows [{ x0, y0, x1, y1, age, alpha }] still inside their 30 s window. */
export function stickArrows(te, now) {
  const out = [];
  for (const s of te?.sticks || []) {
    if (!s || !fin(s.x0) || !fin(s.y0) || !fin(s.x1) || !fin(s.y1)) continue;
    const age = fin(s.t) && fin(now) ? Math.max(0, now - s.t) : 0;
    if (age >= STICK.KEEP_S) continue;
    out.push({ x0: s.x0, y0: s.y0, x1: s.x1, y1: s.y1, age, alpha: clamp(1 - age / STICK.KEEP_S, 0.2, 1) });
  }
  return out;
}

// ---------- the side-panel stats ----------
/** The readout numbers of the §8b stats with every missing value as 0, plus the cat scar share and the burnt share of kills (NaN with no data). */
export function readout(te) {
  const st = te?.stats || {}, n = (v) => (fin(v) ? v : 0), k = st.kills || {};
  const out = {
    areaBurntHa: n(st.areaBurntHa), burningCells: n(st.burningCells), foragersAtFront: n(st.foragersAtFront), hawks: n(st.hawks), hawkKills: n(st.hawkKills), flushed: n(st.flushed), spotFires: n(st.spotFires),
    killsBurnt: n(k.burnt), killsUnburnt: n(k.unburnt), catScarS: n(st.catScarS), catUnburntS: n(st.catUnburntS), grazerScarS: n(st.grazerScarS), grazerUnburntS: n(st.grazerUnburntS),
  };
  out.catScarShare = out.catScarS + out.catUnburntS > 0 ? out.catScarS / (out.catScarS + out.catUnburntS) : NaN;
  out.killsBurntShare = out.killsBurnt + out.killsUnburnt > 0 ? out.killsBurnt / (out.killsBurnt + out.killsUnburnt) : NaN;
  return out;
}
/** Fraction of the frame burnt, from the hectare count (the 2 km frame is 400 ha). */
export const frameShare = (ha) => clamp((fin(ha) ? ha : 0) / 400, 0, 1);

export const TOPEND_LEGEND = Object.freeze([
  { color: 'rgb(196,164,104)', text: 'woodland (tall cured grass)' }, { color: 'rgb(214,184,112)', text: 'open grassland' }, { color: 'rgb(176,126,92)', text: 'sandstone rise' },
  { color: 'rgb(46,86,52)', text: 'monsoon forest (does not burn)' }, { color: 'rgb(178,150,120)', text: 'creek line' }, { color: 'rgb(160,96,70)', text: 'track (fire break)' },
  { color: 'rgb(255,120,20)', text: 'burning' }, { color: 'rgb(18,16,15)', text: 'burnt (black, greying with age)' }, { color: 'rgb(96,150,58)', text: 'green flush on old scar' },
  { color: 'rgb(255,200,60)', text: 'fire front' }, { color: 'rgb(120,120,126)', text: 'smoke plume (leans downwind)' }, { color: 'rgb(255,90,30)', text: 'firehawk stick carry (arrow)' },
]);
export { GREEN_PICK_S };
