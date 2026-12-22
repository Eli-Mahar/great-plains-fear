// Amazon biome 2-D map furniture: feature glyph kinds and colours, and the territory / tamarin-range / floodplain-edge overlay geometry.
// Pure data and helpers (no DOM, no three.js); render.js draws from this. Every colour and size is illustrative (hand-set for legibility
// on the dark green map tiles); the radii come from terrain.js (RESEARCH §16.2 for the flock territory, illustrative for the tamarin range).
import { Habitat } from './ids.js';

/** Feature kind (terrain.js buildFeatures) -> glyph name. Every Amazon feature kind has one. */
export const GLYPH_OF = Object.freeze({ emergent_tree: 'crown', fallen_log: 'log', root_mat: 'roots' });
export const glyphOf = (kind) => GLYPH_OF[kind] || null;

/** Glyph colours (CSS). Illustrative. */
export const GLYPH = Object.freeze({
  crown: '#9acb78', // emergent crown: light green against the dark closed canopy
  crownEdge: '#14301c',
  crownLobe: '#c4e49c',
  log: '#b88a5a', // fallen log: bark brown
  logEdge: '#2a1c10',
  roots: '#d2b27c', // root mat: pale tan spokes
  rootsEdge: '#2a1c10',
});

/** Minimum glyph radius in screen px (illustrative); a glyph follows the feature's true radius once that is bigger. */
export const GLYPH_PX = Object.freeze({ crown: 3.5, log: 3, roots: 3.5 });
export const glyphRadiusPx = (g, rp) => Math.max(GLYPH_PX[g] ?? 3, rp);

/** Deterministic 0-1 hash of a feature position (per-feature rotation and lobe jitter, stable across frames and zoom). */
export function hash01(x, y, k = 0) {
  const h = Math.sin(x * 12.9898 + y * 78.233 + k * 3.1) * 43758.5453;
  return h - Math.floor(h);
}
/** Log heading in radians, 0 to pi. */
export const logAngle = (x, y) => hash01(x, y, 7) * Math.PI;

/** Overlay colours (CSS). Illustrative; the flock colours follow the habitat, tamarins and the edge are neutral. */
export const OUTLINE = Object.freeze({
  [Habitat.TERRA_FIRME]: '#ecd47c', // terra firme flocks: pale gold
  [Habitat.FLOODPLAIN]: '#6fd4ea', // floodplain flocks: cyan
  tamarin: '#f6a8d6', // tamarin group range: pink, dashed
  edge: '#e8f2ec', // floodplain edge: near-white, dotted
  halo: 'rgba(8, 20, 14, 0.7)', // dark halo under every line and label so it reads on any tile
});
export const OUTLINE_STYLE = Object.freeze({
  width: 1.6, // illustrative: px, constant at every zoom
  haloWidth: 3.6,
  tamarinDash: Object.freeze([8, 5]),
  edgeDash: Object.freeze([2, 4]),
  labelMinPx: 36, // illustrative: a territory label shows once its circle is at least this many px in radius
  tamarinLabelMinPx: 70,
  font: '600 11px system-ui, -apple-system, sans-serif',
});
/** Live overlay colours (CSS): the army-ant front, a boa site and a mob. Illustrative. */
export const LIVE = Object.freeze({ swarm: '#ff9a3c', boa: '#7de06a', mob: '#ff5a5a' });
export const habitatLabel = (h) => (h === Habitat.FLOODPLAIN ? 'floodplain' : 'terra firme');

/**
 * The floodplain edge as a polyline [{x, y}], west to east: for each x, the y where sample().flood crosses 0.5 (bisection between the
 * terra firme side `yHi` and the floodplain side `yLo`). Columns where the two ends do not bracket 0.5 are skipped.
 */
export function floodEdge(sample, { x0 = -1000, x1 = 1000, step = 20, yHi = -60, yLo = -340 } = {}) {
  const out = [];
  const fl = (x, y) => (sample(x, y).flood ?? 0) >= 0.5;
  for (let x = x0; x <= x1 + 1e-9; x += step) {
    if (fl(x, yHi) || !fl(x, yLo)) continue;
    let hi = yHi, lo = yLo; // hi: terra firme (flood < 0.5), lo: floodplain
    for (let i = 0; i < 14; i++) { const m = 0.5 * (hi + lo); if (fl(x, m)) lo = m; else hi = m; }
    out.push({ x, y: 0.5 * (hi + lo) });
  }
  return out;
}

/**
 * Everything the 2-D overlay draws: {territories: [{id, habitat, x, y, r, color, label}], tamarin: {x, y, r, color, label}, edge: [{x, y}]}.
 * Pass terrain.js territories() and tamarinRange() and a sample function.
 */
export function buildMapOverlay(territories, tamarin, sample) {
  return {
    territories: territories.map((t) => ({ id: t.id, habitat: t.habitat, x: t.x, y: t.y, r: t.r, color: OUTLINE[t.habitat] || OUTLINE.edge, label: t.id })),
    tamarin: tamarin ? { x: tamarin.x, y: tamarin.y, r: tamarin.r, color: OUTLINE.tamarin, label: 'tamarin range' } : null,
    edge: sample ? floodEdge(sample) : [],
  };
}

/** Legend rows for the side panel: [{key, color, text}]. */
export const LEGEND = Object.freeze([
  { key: 'crown', color: GLYPH.crown, text: 'Emergent tree crown' },
  { key: 'log', color: GLYPH.log, text: 'Fallen log (refuge)' },
  { key: 'roots', color: GLYPH.roots, text: 'Root mat (refuge)' },
  { key: Habitat.TERRA_FIRME, color: OUTLINE[Habitat.TERRA_FIRME], text: 'Flock territory, terra firme (tf-)' },
  { key: Habitat.FLOODPLAIN, color: OUTLINE[Habitat.FLOODPLAIN], text: 'Flock territory, floodplain (fp-)' },
  { key: 'tamarin', color: OUTLINE.tamarin, text: 'Tamarin group range (dashed)' },
  { key: 'edge', color: OUTLINE.edge, text: 'Floodplain edge (dotted)' },
  { key: 'swarm', color: LIVE.swarm, text: 'Army-ant front and trail' },
  { key: 'boa', color: LIVE.boa, text: 'Tree boa site' },
  { key: 'mob', color: LIVE.mob, text: 'Mob at a boa or ocelot' },
]);
