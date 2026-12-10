// Mangrove delta 2-D map furniture (mirrors src/desert/map.js): habitat colours, feature glyphs, the tide line, the fiddler-colony outlines, the escape-stage marks
// per crab, the recent overhead passes with their responder counts, the fear grid and the legend. Pure data and helpers (no DOM, no three.js); render.js draws and
// mangrove/scene.js reuses the colours in 3-D. Rendering only: nothing here feeds the simulation. Every colour and size is illustrative (hand-set for legibility).
// Reads the sim <-> look contract of docs/MANGROVE-PLAN.md §8b (`sim.mangrove()`); every reader tolerates a missing or partial object.
import { Cover } from '../contracts.js';
import { Habitat, Stage, LAYOUT } from './ids.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const fin = (v) => Number.isFinite(v);

/** Habitat colours (RGB 0-255): the eight habitats of ids.js, plainly distinct on the tiles (bay blue to salt-pan cream, mangroves in three greens). */
export const HABITAT_RGB = Object.freeze({
  [Habitat.BAY]: [64, 118, 150], // subtidal bay water: mid blue
  [Habitat.SANDFLAT]: [222, 206, 160], // low intertidal sand: pale sand
  [Habitat.MUDFLAT]: [138, 118, 96], // mid intertidal mud: grey-brown
  [Habitat.FRINGE]: [88, 150, 84], // Avicennia fringe: grey-green
  [Habitat.FOREST]: [34, 92, 52], // Rhizophora forest: deep green
  [Habitat.BACK]: [184, 172, 66], // Ceriops back mangroves: olive-yellow
  [Habitat.SALTPAN]: [240, 232, 214], // salt pan: cream-white crust
  [Habitat.CREEK]: [92, 158, 190], // tidal creek channel: lighter blue
});
/** Variations inside a habitat. */
const VARIANT = Object.freeze({
  GAP_MUD: [104, 90, 74], // a canopy gap on the fringe: bare dark mud
  THICKET: [70, 112, 62], // a thicket gap in the forest: lighter green
  SUCCULENT: [190, 150, 112], // saltmarsh succulents (samphire): pinkish tan
  CRUST: [226, 216, 196], // salt-pan crust
  BURROW_APRON: [164, 140, 112], // burrow mound apron on the mud: paler
});

/** Map colour [r, g, b] (0-255) of a terrain sample: habitat colour with canopy gaps, thickets, succulents and the mud-to-sand slope shaded. Tide-independent (the tide line is an overlay). */
export function mapRgb(s) {
  switch (s.habitat) {
    case Habitat.BAY: return mix(HABITAT_RGB[Habitat.BAY], [32, 74, 110], clamp(((s.elev ?? -1) + 1) / -1.5, 0, 0.5)); // deeper is darker
    case Habitat.CREEK: return HABITAT_RGB[Habitat.CREEK];
    case Habitat.SANDFLAT: return s.cover === Cover.MOUND ? VARIANT.BURROW_APRON : HABITAT_RGB[Habitat.SANDFLAT];
    case Habitat.MUDFLAT: return s.cover === Cover.MOUND ? VARIANT.BURROW_APRON : mix(HABITAT_RGB[Habitat.MUDFLAT], HABITAT_RGB[Habitat.SANDFLAT], clamp((0.95 - (s.elev ?? 1.3)) * 1.2, 0, 0.5));
    case Habitat.FRINGE: return s.cover === Cover.COLONY_CLIPPED ? VARIANT.GAP_MUD : HABITAT_RGB[Habitat.FRINGE];
    case Habitat.FOREST: return s.cover === Cover.SHRUB ? VARIANT.THICKET : HABITAT_RGB[Habitat.FOREST];
    case Habitat.BACK: return s.cover === Cover.MIXEDGRASS ? mix(HABITAT_RGB[Habitat.BACK], VARIANT.SUCCULENT, 0.5) : HABITAT_RGB[Habitat.BACK];
    default: // SALTPAN
      return s.cover === Cover.MIXEDGRASS ? VARIANT.SUCCULENT : s.cover === Cover.WATER ? VARIANT.CRUST : HABITAT_RGB[Habitat.SALTPAN];
  }
}

// ---------- feature glyphs ----------
/** Feature kind (terrain.js allFeatures) -> glyph name. */
export const GLYPH_OF = Object.freeze({ burrow: 'burrow', root_tangle: 'tangle', trunk: 'trunk', fringe_branch: 'perch', forest_branch: 'perch' });
export const glyphOf = (kind) => GLYPH_OF[kind] || null;
export const GLYPH = Object.freeze({
  burrow: '#2a1a10', burrowRing: 'rgba(240,220,190,0.9)', tangle: '#173a22', tangleFill: 'rgba(40,110,60,0.35)', trunk: '#3a2a1c', perch: '#e8e2b0', perchInk: '#4a3a22', halo: 'rgba(255,255,255,0.8)',
});

// ---------- the tide line ----------
/** Tide-line styling: the water edge (elevation = tide height) as a line, blue-white over a dark halo so it reads on every habitat. */
export const TIDE_LINE = Object.freeze({ rgb: [250, 252, 255], halo: 'rgba(14,52,92,0.85)', width: 2.2, step: 40 });
/** Sample the ground elevation on a regular lattice: { x0, y0, step, nx, ny, z: Float32Array (row-major from y0 up) }. `elevAt` is terrain.js elevAt. */
export function elevGrid(elevAt, { x0 = -1000, y0 = -1000, x1 = 1000, y1 = 1000, step = TIDE_LINE.step } = {}) {
  const nx = Math.floor((x1 - x0) / step) + 1, ny = Math.floor((y1 - y0) / step) + 1, z = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) z[j * nx + i] = elevAt(x0 + i * step, y0 + j * step);
  return { x0, y0, step, nx, ny, z };
}
/** Marching-squares segments [[xa, ya, xb, yb], ...] of the level set z = level on an elevGrid (the waterline at tide height `level`). */
export function contourSegments(g, level) {
  const out = [];
  if (!g || !fin(level)) return out;
  const { nx, ny, z, x0, y0, step } = g;
  const at = (i, j) => z[j * nx + i];
  const lerpPt = (ia, ja, ib, jb) => { const a = at(ia, ja), b = at(ib, jb), t = a === b ? 0.5 : (level - a) / (b - a); return [x0 + (ia + (ib - ia) * t) * step, y0 + (ja + (jb - ja) * t) * step]; };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = [at(i, j) > level, at(i + 1, j) > level, at(i + 1, j + 1) > level, at(i, j + 1) > level]; // 0 = SW, 1 = SE, 2 = NE, 3 = NW corners: above the water?
    const code = (c[0] ? 1 : 0) | (c[1] ? 2 : 0) | (c[2] ? 4 : 0) | (c[3] ? 8 : 0);
    if (code === 0 || code === 15) continue;
    const S = () => lerpPt(i, j, i + 1, j), E = () => lerpPt(i + 1, j, i + 1, j + 1), N = () => lerpPt(i, j + 1, i + 1, j + 1), W = () => lerpPt(i, j, i, j + 1);
    const seg = (p, q) => out.push([p[0], p[1], q[0], q[1]]);
    switch (code) {
      case 1: case 14: seg(S(), W()); break;
      case 2: case 13: seg(S(), E()); break;
      case 3: case 12: seg(W(), E()); break;
      case 4: case 11: seg(E(), N()); break;
      case 6: case 9: seg(S(), N()); break;
      case 7: case 8: seg(W(), N()); break;
      case 5: seg(S(), W()); seg(E(), N()); break; // saddle: two short segments
      case 10: seg(S(), E()); seg(W(), N()); break;
      default: break;
    }
  }
  return out;
}

// ---------- water tint ----------
/** Water overlay for the base map: every point below the tide gets the bay colour, more opaque with depth. Rendering only (illustrative numbers). */
export const WATER_TINT = Object.freeze({ STEP_M: 5, REDRAW_M: 0.05, EDGE_M: 0.06, ALPHA_MIN: 0.3, ALPHA_MAX: 0.85, DEEP_M: 1.6, RGB: [52, 106, 142] });
/** Alpha 0-255 of the water tint at depth `depthM` (m of water over the ground): 0 on dry ground, easing in over EDGE_M so the shore has no hard seam, then ALPHA_MIN..ALPHA_MAX by depth. */
export function waterAlpha(depthM) {
  if (!(depthM > 0)) return 0;
  const W = WATER_TINT, e = clamp(depthM / W.EDGE_M, 0, 1), d = clamp(depthM / W.DEEP_M, 0, 1);
  return Math.round(255 * e * (W.ALPHA_MIN + (W.ALPHA_MAX - W.ALPHA_MIN) * d));
}
/**
 * Fill RGBA `out` (g.nx * g.ny * 4, row 0 = the NORTH edge) with the water tint for tide height `tideM` over the cached elevation grid `g` (elevGrid). A pure loop over the cached
 * heights, no terrain resampling, so the 2-D view can redraw it whenever the tide has moved WATER_TINT.REDRAW_M. Returns the number of wet cells, or -1 for a bad grid, buffer or tide.
 */
export function waterImage(g, tideM, out) {
  if (!g || !fin(tideM) || !out || out.length < g.nx * g.ny * 4) return -1;
  const { nx, ny, z } = g, c = WATER_TINT.RGB;
  let wet = 0;
  for (let j = 0; j < ny; j++) {
    const row = (ny - 1 - j) * nx * 4;
    for (let i = 0; i < nx; i++) {
      const o = row + i * 4, a = waterAlpha(tideM - z[j * nx + i]);
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = a;
      if (a) wet++;
    }
  }
  return wet;
}
/** The world rectangle { x0, y0, x1, y1 } an elevGrid's cells cover (each cell is centred on its lattice point), for drawing the water image. */
export function gridBox(g) { const h = g.step / 2; return { x0: g.x0 - h, y0: g.y0 - h, x1: g.x0 + (g.nx - 1) * g.step + h, y1: g.y0 + (g.ny - 1) * g.step + h }; }

// ---------- colonies ----------
/** Colony outlines with their burrow count and the share of the crabs working them that are down: [{ id, cx, cy, r, burrows, crabs, down, share }]. */
export function colonyMarks(colonies, burrows, mg) {
  const out = [];
  for (const c of colonies || []) {
    if (!c || !fin(c.cx) || !fin(c.cy) || !(c.r > 0)) continue;
    const inside = (x, y) => Math.hypot(x - c.cx, y - c.cy) <= c.r;
    const burrowsN = (burrows || []).filter((b) => fin(b?.x) && fin(b?.y) && inside(b.x, b.y)).length;
    const crabs = (mg?.crabs || []).filter((q) => fin(q?.x) && fin(q?.y) && inside(q.x, q.y));
    const down = crabs.filter((q) => q.stage === Stage.DOWN).length;
    out.push({ id: c.id, cx: c.cx, cy: c.cy, r: c.r, burrows: burrowsN, crabs: crabs.length, down, share: crabs.length ? down / crabs.length : 0 });
  }
  return out;
}
export const COLONY_RGB = Object.freeze([255, 214, 90]);

// ---------- escape stages ----------
/** Escape-stage colours (RGB 0-255), the four stages of ids.js Stage: freeze, home (running), mouth (waiting at the burrow), down (underground). */
export const STAGE_RGB = Object.freeze({
  [Stage.FREEZE]: [255, 224, 70], // yellow: stopped, eyes up
  [Stage.HOME]: [255, 132, 28], // orange: running for the burrow
  [Stage.MOUTH]: [226, 58, 58], // red: at the burrow mouth
  [Stage.DOWN]: [110, 60, 170], // violet: down the burrow
});
export const STAGES = Object.freeze([Stage.FREEZE, Stage.HOME, Stage.MOUTH, Stage.DOWN]);
/** Marks [{ x, y, stage, rgb, id, speciesId, burrow }] for every crab mid-escape (stage other than none); a crab with no stage, or a bad point, is skipped. */
export function stageMarks(mg) {
  const out = [];
  for (const c of mg?.crabs ?? []) {
    if (!c || !STAGE_RGB[c.stage] || !fin(c.x) || !fin(c.y)) continue;
    const b = c.burrow && fin(c.burrow.x) && fin(c.burrow.y) ? { x: c.burrow.x, y: c.burrow.y } : null;
    out.push({ x: c.x, y: c.y, stage: c.stage, rgb: STAGE_RGB[c.stage], id: c.id, speciesId: c.speciesId, burrow: b });
  }
  return out;
}
/** Counts of crabs by stage { freeze, home, mouth, down } from the live crab list (the panel also shows the cumulative stats). */
export function stageCounts(mg) {
  const n = { [Stage.FREEZE]: 0, [Stage.HOME]: 0, [Stage.MOUTH]: 0, [Stage.DOWN]: 0 };
  for (const c of mg?.crabs ?? []) if (n[c?.stage] !== undefined) n[c.stage]++;
  return n;
}

// ---------- overhead passes ----------
export const PASS = Object.freeze({ KEEP_S: 20, ARROW_M: 150 });
export const PASS_RGB = Object.freeze({ harmless: [70, 150, 220], dangerous: [214, 48, 70] });
/** Where a pass is drawn when the sim gives no point: the sector the bird came from, as an offset from the east-bank colony it crosses (E = east of it, N = bay side). */
const SECTOR_DIR = Object.freeze({ N: [0, 1], S: [0, -1], E: [1, 0], W: [-1, 0] });
const EAST = LAYOUT.COLONIES.find((c) => c.id === 'east-bank') || { cx: 0, cy: 0 };
/** Age (s) of a timed event at sim time `now`: `e.age` when present, else now - e.t; clamped at 0. */
export function eventAge(e, now) {
  if (fin(e?.age)) return Math.max(0, e.age);
  return fin(e?.t) && fin(now) ? Math.max(0, now - e.t) : 0;
}
/**
 * Recent overhead passes: [{ id, speciesId, sector, harmless, responders, age, alpha, x, y, tx, ty, rgb, label }]. A pass with its own point (x, y) is drawn there; otherwise
 * at the PASS.ARROW_M mark on its sector side of the east-bank colony, with the arrow pointing at the colony (tx, ty). Spent passes (older than KEEP_S) are dropped.
 */
export function passMarks(mg, now) {
  const out = [];
  for (const p of mg?.passes ?? []) {
    if (!p) continue;
    const age = eventAge(p, now);
    if (age >= PASS.KEEP_S) continue;
    const dir = SECTOR_DIR[String(p.sector || '').toUpperCase()[0]] || [0, 0];
    const own = fin(p.x) && fin(p.y);
    const x = own ? p.x : EAST.cx + dir[0] * PASS.ARROW_M, y = own ? p.y : EAST.cy + dir[1] * PASS.ARROW_M;
    const n = Math.max(0, Math.floor(Number(p.responders) || 0));
    out.push({ id: p.id, speciesId: p.speciesId, sector: p.sector, harmless: !!p.harmless, responders: n, age, alpha: clamp(1 - age / PASS.KEEP_S, 0.15, 1), x, y, tx: EAST.cx, ty: EAST.cy, rgb: p.harmless ? PASS_RGB.harmless : PASS_RGB.dangerous, label: String(n) });
  }
  return out;
}

// ---------- fear grid ----------
export const FEAR_MAX_S = 20; // illustrative: seconds lost to escapes in a cell drawn as the top of the ramp
/** Perceptually ordered fear ramp: transparent-looking pale yellow at 0, through orange to dark red; lightness falls monotonically as the lost time rises. */
export const FEAR_STOPS = Object.freeze([[0, [255, 240, 150]], [0.35, [252, 170, 60]], [0.7, [220, 70, 40]], [1, [120, 14, 40]]]);
/** [r, g, b] 0-255 for `s` seconds lost per cell. */
export function fearRgb(s, max = FEAR_MAX_S) {
  const t = clamp((Number.isFinite(s) ? s : 0) / (max > 0 ? max : FEAR_MAX_S), 0, 1);
  let i = 0;
  while (i < FEAR_STOPS.length - 2 && t > FEAR_STOPS[i + 1][0]) i++;
  const [t0, c0] = FEAR_STOPS[i], [t1, c1] = FEAR_STOPS[i + 1];
  return mix(c0, c1, t1 > t0 ? (t - t0) / (t1 - t0) : 0).map((v) => Math.round(v));
}
/** Relative luminance 0-1 of an [r, g, b] 0-255 colour. */
export const luma = (c) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
/**
 * Fill RGBA `out` (nx * ny * 4) from `fear = { nx, ny, cell, x0, y0, data }` for a canvas whose row 0 is the NORTH edge. The alpha follows the value (a cell with nothing lost is clear),
 * up to `alpha`. Returns { w, h, x0, y0, x1, y1 } (the world rectangle it covers), or null when there is no grid.
 */
export function fearImage(fear, out, alpha = 170) {
  if (!fear || !(fear.nx > 0) || !(fear.ny > 0) || !fear.data) return null;
  const { nx, ny, data } = fear;
  if (out.length < nx * ny * 4) return null;
  for (let j = 0; j < ny; j++) {
    const row = ny - 1 - j; // image row 0 is the north edge
    for (let i = 0; i < nx; i++) {
      const g = data[j * nx + i], o = (row * nx + i) * 4;
      if (!Number.isFinite(g) || g <= 0.02) { out[o + 3] = 0; continue; }
      const c = fearRgb(g);
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = Math.round(alpha * clamp(0.35 + g / FEAR_MAX_S, 0, 1));
    }
  }
  return { w: nx, h: ny, x0: fear.x0, y0: fear.y0, x1: fear.x0 + nx * fear.cell, y1: fear.y0 + ny * fear.cell };
}

export const MANGROVE_LEGEND = Object.freeze([
  { color: 'rgb(64,118,150)', text: 'bay' }, { color: 'rgb(222,206,160)', text: 'sand flat' }, { color: 'rgb(138,118,96)', text: 'mud flat' },
  { color: 'rgb(88,150,84)', text: 'Avicennia fringe' }, { color: 'rgb(34,92,52)', text: 'Rhizophora forest' }, { color: 'rgb(184,172,66)', text: 'Ceriops back mangroves' },
  { color: 'rgb(240,232,214)', text: 'salt pan' }, { color: 'rgb(92,158,190)', text: 'tidal creek' },
  { color: 'rgb(250,252,255)', text: 'tide line' }, { color: 'rgb(255,214,90)', text: 'crab colony' },
  { color: 'rgb(255,224,70)', text: 'crab froze' }, { color: 'rgb(255,132,28)', text: 'crab running home' }, { color: 'rgb(226,58,58)', text: 'crab at burrow mouth' }, { color: 'rgb(110,60,170)', text: 'crab down' },
  { color: 'rgb(70,150,220)', text: 'harmless overhead pass (number = crabs that responded)' }, { color: 'rgb(214,48,70)', text: 'dangerous pass' },
  { color: 'rgb(255,240,150)', text: 'fear: little time lost' }, { color: 'rgb(120,14,40)', text: 'fear: much time lost to escapes' },
]);
