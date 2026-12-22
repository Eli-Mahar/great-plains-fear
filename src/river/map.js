// Upper Mississippi biome 2-D map furniture and the cue-drawing helpers shared with the 3-D view (scene.js): habitat colours, feature glyphs, the
// legend, flow arrows sampled from the flow field, cue streaks (ellipses from the plume puffs, coloured by sender family, opacity by concentration over
// the response threshold), the cumulative cue heat map and the release points of kills. Pure data and helpers (no DOM, no three.js); render.js draws.
// Rendering only: nothing here feeds the simulation. Every colour and size is illustrative (hand-set for legibility on the map tiles).
import { Cover, FRAME_MIN, FRAME_SIZE } from '../contracts.js';
import { Habitat, ID, FAMILY } from './ids.js';
import { THRESHOLD_CM2_PER_M3, response } from './plume.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Habitat colours (RGB 0-255). Water darkens with depth (see mapRgb). */
export const HABITAT_RGB = Object.freeze({
  [Habitat.MAIN]: [30, 76, 122], // main channel: deep blue
  [Habitat.BORDER]: [78, 132, 164], // channel border: lighter
  [Habitat.SIDE]: [58, 112, 138], // side channel: blue-green
  [Habitat.BACKWATER]: [100, 104, 58], // backwater: olive-brown
  [Habitat.MARSH]: [118, 134, 72], // marsh emergents
  [Habitat.WING_DAM]: [132, 128, 118], // wing-dam rock
  [Habitat.SAND]: [226, 212, 162], // sandbars
  [Habitat.FOREST]: [52, 96, 50], // floodplain forest
});
const LAND = Object.freeze({
  [Cover.SHRUB]: [92, 128, 64], // willow belt
  [Cover.MIXEDGRASS]: [158, 166, 88], // meadow opening
  [Cover.TALLGRASS_SWALE]: [118, 138, 74], // wet meadow
  [Cover.ROCK]: [176, 170, 152], // bluff outcrop (limestone)
  [Cover.MOUND]: [116, 84, 52], // beaver lodge
});

/** Map colour [r, g, b] of a terrain sample: habitat colour, darker where the water is deep, green over a weedbed. */
export function mapRgb(s) {
  if (s.depth > 0) {
    let c = HABITAT_RGB[s.habitat] || HABITAT_RGB[Habitat.MAIN];
    if (s.habitat === Habitat.MAIN || s.habitat === Habitat.BORDER || s.habitat === Habitat.SIDE) c = mix(c, [14, 40, 78], clamp((s.depth - 1) / 6, 0, 1) * 0.55);
    if (s.weed > 0.3) c = mix(c, [86, 126, 58], clamp(s.weed, 0, 1) * 0.5);
    return c;
  }
  if (s.habitat === Habitat.SAND) return HABITAT_RGB[Habitat.SAND];
  return LAND[s.cover] || HABITAT_RGB[s.habitat] || HABITAT_RGB[Habitat.FOREST];
}

// ---------- feature glyphs ----------
export const GLYPH_OF = Object.freeze({ dam_rock: 'rock', beaver_lodge: 'lodge', weedbed: 'weed', snag: 'snag', log: 'log', perch_tree: 'perch' });
export const glyphOf = (kind) => GLYPH_OF[kind] || null;
export const GLYPH = Object.freeze({ rock: '#4b4a46', lodge: '#6b4526', weed: '#a6d070', snag: '#2a1c10', log: '#3a2a1a', perch: '#14361a', dam: '#8b8780', halo: 'rgba(255,255,255,0.8)' });

// ---------- cue colours ----------
/** Streak colour (RGB 0-255) by the family of the species that sent the cue; dye releases are fluorescent green. */
export const CUE_RGB = Object.freeze({ Cyprinidae: [236, 64, 220], Catostomidae: [255, 150, 40], Ictaluridae: [255, 214, 50], other: [210, 240, 255], dye: [90, 255, 60] });
export const KILL_RGB = '#ff3b30';
export function cueRgb(speciesId, kind) {
  if (kind === 'dye') return CUE_RGB.dye;
  return CUE_RGB[FAMILY[speciesId]] || CUE_RGB.other;
}

/** Cue opacity 0..1 for a concentration (cm^2 per m^3): 0 well below the response threshold, a faint trace near it, rising with the graded response above. */
export function cueAlpha(conc) {
  if (!(conc > THRESHOLD_CM2_PER_M3 * 0.15)) return 0;
  if (conc <= THRESHOLD_CM2_PER_M3) return 0.1 + 0.16 * (conc / THRESHOLD_CM2_PER_M3);
  return 0.4 + 0.5 * response(conc);
}

/** Ellipse { rx, ry, theta } (2 sigma along the principal axes of a puff's covariance; theta radians from +x) from a plume puff or a hooks puff (sx, sy). */
export function puffEllipse(p, nSigma = 2) {
  const a = p.cxx ?? (p.sx ?? 1) ** 2, c = p.cyy ?? (p.sy ?? 1) ** 2, b = p.cxy ?? 0;
  const h = (a + c) / 2, d = Math.sqrt(((a - c) / 2) ** 2 + b * b);
  const l1 = Math.max(1e-6, h + d), l2 = Math.max(1e-6, h - d);
  return { rx: nSigma * Math.sqrt(l1), ry: nSigma * Math.sqrt(l2), theta: 0.5 * Math.atan2(2 * b, a - c) };
}

let blobMemo = { river: null, key: '', list: [] };
/**
 * Cue blobs from a river hooks object (sim.riverField()): [{ x, y, rx, ry, theta, rgb, alpha, conc, kind, speciesId, now }], one per puff whose
 * own concentration is at least a sixth of the response threshold. Memoised on the puff set, so the 2-D and 3-D views share one pass per step.
 */
export function cueBlobs(river) {
  const pl = river?.plume?.();
  const raw = pl?.puffs?.() ?? [];
  if (!raw.length) { blobMemo = { river, key: '', list: [] }; return blobMemo.list; }
  let key = raw.length + ':';
  let sum = 0;
  for (const p of raw) sum += p.age + p.x * 1e-3;
  key += sum.toFixed(3);
  if (blobMemo.river === river && blobMemo.key === key) return blobMemo.list;
  const kinds = new Map();
  for (const r of river.releases?.() ?? []) kinds.set(r.id, r.kind);
  const out = [];
  for (const p of raw) {
    const now = (p.t0 ?? 0) + (p.age ?? 0);
    const conc = pl.concentration(p.x, p.y, now, (q) => q === p);
    const alpha = cueAlpha(conc);
    if (alpha <= 0) continue;
    const kind = kinds.get(p.rid) || 'release';
    out.push({ x: p.x, y: p.y, ...puffEllipse(p), rgb: cueRgb(p.speciesId, kind), alpha, conc, kind, speciesId: p.speciesId, now });
  }
  blobMemo = { river, key, list: out };
  return out;
}

/** Release points of kills that are still sending cue (river.releases() with kind 'kill'): [{ x, y, alive }]. */
export function killMarks(river) {
  const out = [];
  for (const r of river?.releases?.() ?? []) if (r.kind === 'kill') out.push({ x: r.x, y: r.y, alive: r.alive !== false });
  return out;
}

// ---------- flow arrows ----------
/**
 * Arrows on a world lattice of `step` metres over the box [x0, x1] x [y0, y1], from river.flow(x, y) -> { vx, vy }: [{ x, y, vx, vy, speed }].
 * Land (zero velocity) is skipped. The lattice is anchored at the origin so arrows do not shuffle when the view pans. At most `cap` arrows.
 */
export function flowArrows(river, x0, y0, x1, y1, step, cap = 2500) {
  const out = [];
  if (!river?.flow || !(step > 0)) return out;
  const i0 = Math.ceil(x0 / step), i1 = Math.floor(x1 / step), j0 = Math.ceil(y0 / step), j1 = Math.floor(y1 / step);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      if (out.length >= cap) return out;
      const x = i * step, y = j * step;
      const f = river.flow(x, y);
      const speed = Math.hypot(f.vx, f.vy);
      if (!(f.kx > 0) || speed < 1e-4) continue; // land, or dead-still water
      out.push({ x, y, vx: f.vx, vy: f.vy, speed });
    }
  }
  return out;
}

// ---------- cumulative cue heat map ----------
export const HEAT = Object.freeze({ CELL_M: 20, N: FRAME_SIZE / 20, MAX_DT_S: 120 });
/**
 * Cumulative time (sim seconds) each 20 m cell has spent above the response threshold, accumulated client-side from the plume. add(river, simTime)
 * is cheap (only cells under the puffs' 3-sigma boxes are tested; a cell counts when the cue is above threshold at the point of it nearest a puff's centre, since a 20 m cell is bigger than a backwater patch). A time that goes backwards (reset) clears it.
 */
export function createHeat() {
  const N = HEAT.N, cells = new Float32Array(N * N);
  let last = null, peak = 0;
  const cellOf = (x, y) => [Math.floor((x - FRAME_MIN) / HEAT.CELL_M), Math.floor((y - FRAME_MIN) / HEAT.CELL_M)];
  return {
    cells, N,
    peak: () => peak,
    clear() { cells.fill(0); last = null; peak = 0; },
    add(river, simTime) {
      if (last !== null && simTime < last - 1e-6) { this.clear(); }
      const dt = last === null ? 0 : clamp(simTime - last, 0, HEAT.MAX_DT_S);
      last = simTime;
      const pl = river?.plume?.();
      const raw = pl?.puffs?.() ?? [];
      if (!(dt > 0) || !raw.length) return;
      const seen = new Set();
      for (const p of raw) {
        const e = puffEllipse(p, 3.2), R = Math.max(e.rx, e.ry, HEAT.CELL_M * 0.6);
        const [ci0, cj0] = cellOf(p.x - R, p.y - R), [ci1, cj1] = cellOf(p.x + R, p.y + R);
        const now = (p.t0 ?? 0) + (p.age ?? 0);
        for (let j = Math.max(0, cj0); j <= Math.min(N - 1, cj1); j++) {
          for (let i = Math.max(0, ci0); i <= Math.min(N - 1, ci1); i++) {
            const k = j * N + i;
            if (seen.has(k)) continue;
            seen.add(k);
            const cx0 = FRAME_MIN + i * HEAT.CELL_M, cy0 = FRAME_MIN + j * HEAT.CELL_M; // the point of the cell nearest the puff centre: the cell counts when the cue is above threshold anywhere near its peak in it
            const c = pl.concentration(clamp(p.x, cx0, cx0 + HEAT.CELL_M), clamp(p.y, cy0, cy0 + HEAT.CELL_M), now);
            if (c >= THRESHOLD_CM2_PER_M3) { cells[k] += dt; if (cells[k] > peak) peak = cells[k]; }
          }
        }
      }
    },
  };
}
/** Heat colour { rgb, alpha } for a cumulative time against the peak: yellow to red. */
export function heatColor(t, peak) {
  if (!(t > 0)) return null;
  const u = clamp(t / Math.max(peak, 60), 0, 1);
  return { rgb: mix([255, 236, 90], [214, 30, 40], u), alpha: 0.25 + 0.5 * u };
}

export const RIV_LEGEND = Object.freeze([
  { color: 'rgb(30,76,122)', text: 'main channel' }, { color: 'rgb(78,132,164)', text: 'channel border' }, { color: 'rgb(58,112,138)', text: 'side channel' },
  { color: 'rgb(100,104,58)', text: 'backwater' }, { color: 'rgb(118,134,72)', text: 'marsh' }, { color: 'rgb(226,212,162)', text: 'sandbar' },
  { color: 'rgb(52,96,50)', text: 'floodplain forest' }, { color: 'rgb(132,128,118)', text: 'wing-dam rock' }, { color: 'rgb(116,84,52)', text: 'beaver lodge' },
  { color: 'rgb(236,64,220)', text: 'minnow cue' }, { color: 'rgb(255,150,40)', text: 'sucker cue' }, { color: 'rgb(90,255,60)', text: 'dye' }, { color: '#ff3b30', text: 'kill release point' },
]);
export { ID };
