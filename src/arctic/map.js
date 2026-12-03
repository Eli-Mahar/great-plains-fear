// Arctic biome 2-D map furniture: ground and snow colours (the map follows the melt), feature glyphs, the owl-nest and goose-colony outlines,
// per-state cues for the hunters, and the legend. Pure data and helpers (no DOM, no three.js); render.js draws from this. Every colour and
// size is illustrative (hand-set for legibility on the map tiles); positions and radii come from terrain.js.
import { Cover } from '../contracts.js';
import { Habitat } from './ids.js';
import { snowpack } from './terrain.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------- ground and snow colours ----------

/** Bare-ground colour by habitat (RGB 0-255), as the tundra looks once the snow is off. Illustrative. */
export const GROUND = Object.freeze({
  [Habitat.MESIC]: [138, 132, 84], // hummocky upland tundra: olive-brown
  [Habitat.WET]: [92, 124, 80], // sedge meadow and polygon lows: green
  [Habitat.RIDGE]: [158, 148, 124], // wind-scoured crest: pale lichen and gravel
  [Habitat.DRIFT]: [128, 120, 82], // ground under the lee drifts: like mesic, a little darker
  [Habitat.GRAVEL]: [176, 170, 156], // river bars: grey gravel
  [Habitat.WATER]: [58, 104, 138], // open water
});
const SHRUB = [96, 112, 70], ROCK = [124, 124, 120];
/** Snow colour from fresh and thin (white) to a deep drift (bluish). Illustrative. */
export const SNOWC = Object.freeze({ thin: [248, 250, 252], deep: [186, 206, 236], ice: [214, 230, 244] });
/** Snow depth (cm) at which the drift tint is complete, and the half-width (cm) of the ragged edge where the snow thins to bare ground. */
export const SNOW_TINT_CM = 160;
export const EDGE_CM = 5;

/** Deterministic 0-1 hash of a 2-m cell, so the ragged snow edge does not flicker between redraws. */
export function hash01(x, y, k = 0) {
  const h = Math.sin(Math.floor(x / 2) * 12.9898 + Math.floor(y / 2) * 78.233 + k * 3.1) * 43758.5453;
  return h - Math.floor(h);
}

/** Smooth 0-1 value noise (two octaves, 9 m and 3.5 m cells) for the ragged edge of a melting patch: soft blobs, not a per-cell checkerboard. */
export function edgeNoise(x, y) {
  const oct = (cell, k) => {
    const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy);
    let tx = fx - i, ty = fy - j;
    tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
    const h = (a, b) => hash01(a * 2, b * 2, k);
    return (h(i, j) * (1 - tx) + h(i + 1, j) * tx) * (1 - ty) + (h(i, j + 1) * (1 - tx) + h(i + 1, j + 1) * tx) * ty;
  };
  return 0.65 * oct(9, 5) + 0.35 * oct(3.5, 6);
}

/** Bare-ground RGB for a terrain sample (habitat, with shrub and boulder cover shown). */
export function groundRgb(s) {
  if (s.cover === Cover.ROCK) return ROCK;
  if (s.cover === Cover.SHRUB && s.habitat !== Habitat.WATER) return SHRUB;
  return GROUND[s.habitat] || GROUND[Habitat.MESIC];
}

/**
 * Map colour [r, g, b] of terrain sample `s` at (x, y) with the snow at melt fraction `melt` (0 late winter, 1 gone). Snow is white where
 * snowpack.at(x, y, melt).depthCm > 0, tinted bluish with depth, with a ragged edge a few cm wide so bare ground shows through patchily
 * as it melts; frozen water is ice-coloured until the melt is well along. `pack` defaults to the shared terrain snowpack.
 */
export function mapRgb(s, x, y, melt = 0, pack = snowpack()) {
  const bare = groundRgb(s);
  const depth = pack.at(x, y, melt).depthCm;
  if (s.habitat === Habitat.WATER) {
    const ice = clamp(1 - melt / 0.7, 0, 1); // lake and river ice goes out first
    const c = mix(bare, SNOWC.ice, ice * (depth > 0 ? 0.85 : 0.6));
    return depth > 0 ? mix(c, SNOWC.thin, clamp(depth / 20, 0, 0.6)) : c;
  }
  const cover = clamp((depth + (edgeNoise(x, y) - 0.5) * 2.6 * EDGE_CM) / (2 * EDGE_CM) + 0.5, 0, 1) * (depth > 0 ? 1 : 0);
  if (cover <= 0) return bare;
  const snow = mix(SNOWC.thin, SNOWC.deep, clamp(depth / SNOW_TINT_CM, 0, 1));
  return mix(bare, snow, cover);
}

// ---------- feature glyphs ----------

/** Feature kind (terrain.js buildFeatures) -> glyph name. Every Arctic feature kind has one. */
export const GLYPH_OF = Object.freeze({ ridge: 'crest', drift_bank: 'drift', polygon: 'polygon', boulder: 'boulder', owl_nest: 'nest', goose_colony: 'colony' });
export const glyphOf = (kind) => GLYPH_OF[kind] || null;

/** Glyph colours (CSS). Illustrative; chosen to read on both snow and bare tundra. */
export const GLYPH = Object.freeze({
  crest: '#5a4f3c', // wind-scoured ridge crest: dark brown tick
  drift: '#7d93b8', // drift bank: blue-grey lens
  polygon: '#456a52', // ice-wedge polygon: green ring
  boulder: '#4d4f52', // erratic boulder: dark grey dot
  nest: '#e8a21c', // snowy-owl nest mound: amber ring and dot
  colony: '#e86a2a', // goose colony: orange (outline overlay) with a flock mark
  driftEdge: '#4a5f86',
  edge: '#14181c',
  halo: 'rgba(255, 255, 255, 0.65)', // light halo under thin dark marks so they read on bare tundra and on snow
});

/** Minimum glyph radius in screen px (illustrative); a glyph follows the feature's true radius once that is bigger, except the big ones. */
export const GLYPH_PX = Object.freeze({ crest: 3, drift: 3, polygon: 2.5, boulder: 2, nest: 4, colony: 4 });
/** Largest radius in px a crest or drift glyph grows to (their features are 20 m discs, drawn as small marks, not discs). */
export const GLYPH_MAX_PX = Object.freeze({ crest: 5, drift: 6, polygon: 9, boulder: 8, nest: 12, colony: 8 });
export const glyphRadiusPx = (g, rp) => clamp(Math.max(GLYPH_PX[g] ?? 3, rp), 0, GLYPH_MAX_PX[g] ?? 12);

/**
 * Geometry of one glyph in screen px relative to its centre: { g, r, fill, stroke, parts } where parts is a list of
 * { type: 'poly' | 'circle' | 'line', ... } the renderer fills and strokes in order. `windRad` is the direction the wind blows
 * (the drift lens points along it). `rp` is the feature's radius in px. Every number is finite.
 */
export function glyphGeometry(kind, rp, windRad = 0.5) {
  const g = glyphOf(kind);
  if (!g) return null;
  const r = glyphRadiusPx(g, rp);
  const ring = (n, rad, sx = 1, sy = 1, rot = 0) => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI, px = Math.cos(a) * rad * sx, py = Math.sin(a) * rad * sy;
    return [px * Math.cos(rot) - py * Math.sin(rot), px * Math.sin(rot) + py * Math.cos(rot)];
  });
  const parts = [];
  if (g === 'crest') { // a small chevron (^): the crest line
    parts.push({ type: 'poly', pts: [[-r, r * 0.55], [0, -r * 0.65], [r, r * 0.55]], closed: false, fill: null, stroke: GLYPH.crest, width: 1.4, halo: GLYPH.halo });
  } else if (g === 'drift') { // a lens stretched along the wind, in the lee of the crest
    parts.push({ type: 'poly', pts: ring(14, r, 1.5, 0.55, -windRad), closed: true, fill: GLYPH.drift, stroke: GLYPH.driftEdge, width: 0.8, alpha: 0.7 });
  } else if (g === 'polygon') { // a hexagonal ring: the ice-wedge polygon
    parts.push({ type: 'poly', pts: ring(6, r), closed: true, fill: null, stroke: GLYPH.polygon, width: 1.1, halo: GLYPH.halo });
  } else if (g === 'boulder') {
    parts.push({ type: 'circle', r, fill: GLYPH.boulder, stroke: GLYPH.edge, width: 0.8 });
  } else if (g === 'nest') { // ring and dot on the knoll
    parts.push({ type: 'circle', r, fill: null, stroke: GLYPH.nest, width: 1.8 });
    parts.push({ type: 'circle', r: Math.max(1.4, r * 0.35), fill: GLYPH.nest, stroke: GLYPH.edge, width: 0.8 });
  } else { // colony: a small flock mark (two Vs); the circle itself is the overlay outline
    parts.push({ type: 'poly', pts: [[-r, -r * 0.2], [-r * 0.5, r * 0.4], [0, -r * 0.2]], closed: false, fill: null, stroke: GLYPH.colony, width: 1.6 });
    parts.push({ type: 'poly', pts: [[0, -r * 0.2], [r * 0.5, r * 0.4], [r, -r * 0.2]], closed: false, fill: null, stroke: GLYPH.colony, width: 1.6 });
  }
  return { g, r, parts };
}

// ---------- overlay: owl nests and the goose colony ----------

/** Overlay colours (CSS). Illustrative. */
export const OUTLINE = Object.freeze({
  nest: '#f2b84a', // owl nest: amber
  colony: '#f08a4e', // goose colony: orange
  halo: 'rgba(10, 16, 24, 0.7)', // dark halo under every line and label so it reads on snow and on bare ground
});
export const OUTLINE_STYLE = Object.freeze({
  width: 1.6, haloWidth: 3.6, // px, constant at every zoom
  colonyDash: Object.freeze([7, 4]),
  nestPx: 10, // minimum nest outline radius in px (a nest is 3 m)
  labelMinPx: 18, // a label shows once the outline is at least this many px in radius
  font: '600 11px system-ui, -apple-system, sans-serif',
});

/** Everything the overlay draws: { nests: [{x, y, r, color, label}], colony: {x, y, r, color, label} | null }. Pass terrain.js owlNests() and gooseColony(). */
export function buildMapOverlay(nests, colony, nestR = 3) {
  return {
    nests: (nests || []).map((n, i) => ({ x: n.x, y: n.y, r: n.r ?? nestR, color: OUTLINE.nest, label: `owl nest ${i + 1}` })),
    colony: colony ? { x: colony.x, y: colony.y, r: colony.r, color: OUTLINE.colony, label: 'goose colony' } : null,
  };
}

// ---------- depth pass overlay: nests, caches, the muskox ring (live; src/arctic/depth.js mapState) ----------

/** Colours (CSS) for the live depth marks. Illustrative. */
export const DEPTH_MARK = Object.freeze({
  nestFull: '#f4efd6', // a nest with eggs: filled cream dot
  nestEmpty: '#8a8f99', // a nest emptied by a predator: open grey ring
  cache: '#e0584f', // a fox cache: red diamond
  ring: '#c9a2ff', // the muskox herd ring: violet outline
  halo: OUTLINE.halo,
});

/** Glyph primitives for the live depth marks: { nests: [{x, y, filled, color}], caches: [{x, y, color}], ring: {x, y, r, color, label} | null }. Nests whose parent has not arrived are left out. */
export function buildDepthOverlay(state) {
  const s = state || {};
  return {
    nests: (s.nests || []).filter((n) => !n.away || !n.active).map((n) => ({ x: n.x, y: n.y, filled: !!n.active, color: n.active ? DEPTH_MARK.nestFull : DEPTH_MARK.nestEmpty })),
    caches: (s.caches || []).map((c) => ({ x: c.x, y: c.y, color: DEPTH_MARK.cache })),
    ring: s.ring ? { x: s.ring.x, y: s.ring.y, r: Math.max(s.ring.r, 3), color: DEPTH_MARK.ring, label: s.ring.state === 'ring' ? 'muskox ring' : 'muskox bunching' } : null,
  };
}

// ---------- animal state cues (2-D) ----------

/**
 * Small ink cue for the Arctic hunters' own states (render.js stateCue covers the rest): 'ears' = a fox stopped to listen,
 * 'chevron' = a fox stalking (a heading mark), 'plunge' = a fox mid-plunge (radiating lines), 'dig' = a fox digging (strokes below),
 * 'strike' = an ermine hunting inside the snow (a cross). null = nothing to add ('away' animals are not drawn at all).
 */
export function arcticCue(state) {
  switch (state) {
    case 'listen': return 'ears';
    case 'stalk': return 'chevron';
    case 'plunge': return 'plunge';
    case 'dig': return 'dig';
    case 'hunt': return 'strike';
    default: return null;
  }
}

// ---------- legend ----------

const css = (c) => `rgb(${c.map((v) => Math.round(v)).join(',')})`;
/** Legend rows for the side panel: [{key, color, text}]. One row per feature glyph kind, then the ground, the snow and the outlines. */
export const LEGEND = Object.freeze([
  { key: 'snow', color: css(SNOWC.thin), text: 'Snow (bluer = deeper drift)' },
  { key: Habitat.MESIC, color: css(GROUND[Habitat.MESIC]), text: 'Mesic tundra (bare)' },
  { key: Habitat.WET, color: css(GROUND[Habitat.WET]), text: 'Wet sedge meadow (bare)' },
  { key: Habitat.RIDGE, color: css(GROUND[Habitat.RIDGE]), text: 'Ridge crest, melts first (bare)' },
  { key: 'crest', color: GLYPH.crest, text: 'Ridge crest mark' },
  { key: 'drift', color: GLYPH.drift, text: 'Drift bank (lee of a ridge)' },
  { key: 'polygon', color: GLYPH.polygon, text: 'Ice-wedge polygon' },
  { key: 'boulder', color: GLYPH.boulder, text: 'Boulder' },
  { key: 'nest', color: OUTLINE.nest, text: 'Snowy-owl nest (outlined)' },
  { key: 'colony', color: OUTLINE.colony, text: 'Goose colony (dashed outline)' },
  { key: 'nest-full', color: DEPTH_MARK.nestFull, text: 'Bird nest with eggs (filled dot)' },
  { key: 'nest-empty', color: DEPTH_MARK.nestEmpty, text: 'Nest emptied by a predator (open ring)' },
  { key: 'cache', color: DEPTH_MARK.cache, text: 'Fox cache (red diamond)' },
  { key: 'ring', color: DEPTH_MARK.ring, text: 'Muskox herd ring (violet outline)' },
]);
