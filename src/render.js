// P1-D Renderer shell and 2-D navigation. Canvas 2D, tile cache, minimap, entities, fear glow.
import {
  FRAME_MIN, FRAME_MAX, FRAME_SIZE, RINGS, allTiles, tileBounds, lodForRing, ringAt, COVER_NAMES, noise2, DEFAULT_SEED,
} from './contracts.js';
import { wheelZoomFactor, gestureZoomFactor } from './zoom.js';
import { linkPhase, LINK, grassRGB } from './overlay.js';
import { BIOME, UNDERWATER, ARBOREAL, NIVAL, RIVERINE, ARID } from './biome.js';
const TIDAL = BIOME === 'mangrove'; // mangrove delta (local flag; biome.js TIDAL is the same test)
import * as DM from './desert/map.js';
import * as MM from './mangrove/map.js';
import * as TM from './topend/map.js';
const PYRIC = BIOME === 'topend'; // Top End savanna (local flag; biome.js PYRIC is the same test)
import { elevAt as mgElevAt, colonies as mgColonies, burrows as mgBurrows } from './mangrove/terrain.js';
import * as RM from './river/map.js';
import { wingDams as rivDams } from './river/terrain.js';
import * as AS from './amazon/scene.js';
import * as AM from './amazon/map.js';
import * as AR from './arctic/map.js';
import * as SV from './savanna/scene.js';
import * as RS from './reef/scene.js';

// ---------- Pure helpers ----------

/**
 * Fear levels the displays mark (the same in the 2-D map, the 3-D gauge and the panel): at ALERT an animal turns alert and forages
 * less (sim.js SIM.ALERT_F), at FLEE it runs for its refuge (fear.js FEAR_DEFAULTS.fleeThreshold). test/fear-display checks they agree.
 */
export const FEAR_BANDS = Object.freeze({ ALERT: 0.2, FLEE: 0.6 });
/** Fear colour stops (illustrative): pale amber when barely uneasy, orange at alert, red at the flee level, deep red at 1. Warm hues, outside the terrain ramp. */
export const FEAR_COLORS = Object.freeze([[0, [255, 196, 92]], [FEAR_BANDS.ALERT, [255, 140, 36]], [FEAR_BANDS.FLEE, [232, 60, 36]], [1, [196, 22, 44]]]);
/** [r, g, b] 0-255 for fear F in [0, 1], piecewise linear through FEAR_COLORS. Pass `out` (an array) to fill it instead of allocating. */
export function fearRGB(F, out) {
  const f = Math.min(1, Math.max(0, Number(F) || 0));
  let i = 0;
  while (i < FEAR_COLORS.length - 2 && f > FEAR_COLORS[i + 1][0]) i++;
  const [f0, c0] = FEAR_COLORS[i], [f1, c1] = FEAR_COLORS[i + 1];
  const t = f1 > f0 ? (f - f0) / (f1 - f0) : 0;
  if (out) { for (let k = 0; k < 3; k++) out[k] = Math.round(c0[k] + (c1[k] - c0[k]) * t); return out; } // out: reuse an array (no allocation)
  return c0.map((v, k) => Math.round(v + (c1[k] - v) * t));
}
/** Which band F is in, for labels: 'calm' below ALERT, 'alert' below FLEE, else 'flight'. */
export function fearBand(F) {
  return F >= FEAR_BANDS.FLEE ? 'flight' : F >= FEAR_BANDS.ALERT ? 'alert' : 'calm';
}

const STOPS = [
  [0, [22, 40, 110]],
  [0.33, [25, 95, 150]],
  [0.66, [35, 155, 145]],
  [1, [150, 215, 85]],
];

/** Blue -> teal -> green ramp, t in [0,1]. Luminance increases monotonically. */
export function colormap(t) {
  t = t >= 1 ? 1 : t > 0 ? t : 0; // also maps NaN to 0
  for (let i = 1; i < STOPS.length; i++) {
    if (t <= STOPS[i][0]) {
      const [t0, c0] = STOPS[i - 1];
      const [t1, c1] = STOPS[i];
      const u = (t - t0) / (t1 - t0);
      return [c0[0] + (c1[0] - c0[0]) * u, c0[1] + (c1[1] - c0[1]) * u, c0[2] + (c1[2] - c0[2]) * u];
    }
  }
  return STOPS[STOPS.length - 1][1].slice();
}

export const MPP_MIN = 0.25;
export const MARGIN = 0.05 * FRAME_SIZE; // 100 m pan margin beyond the frame edge (5% of the 2 km frame; it was 10% of the 1 km frame)

/** Meters per pixel at which the whole frame fits the viewport. */
export function fitMpp(w, h) {
  return FRAME_SIZE / Math.max(1, Math.min(w, h));
}

export function makeView(cx, cy, mpp, w, h) {
  return { cx, cy, mpp, w, h };
}
/** World y is north (up); screen y is down. */
export function worldToScreen(view, x, y) {
  return { x: view.w / 2 + (x - view.cx) / view.mpp, y: view.h / 2 - (y - view.cy) / view.mpp };
}
export function screenToWorld(view, sx, sy) {
  return { x: view.cx + (sx - view.w / 2) * view.mpp, y: view.cy - (sy - view.h / 2) * view.mpp };
}
/** factor > 1 zooms in. Only mpp is limited; the point under (sx, sy) stays fixed. */
export function zoomAbout(view, sx, sy, factor) {
  const lo = Math.min(MPP_MIN, fitMpp(view.w, view.h));
  const hi = fitMpp(view.w, view.h);
  const mpp = Math.min(hi, Math.max(lo, view.mpp / factor));
  const p = screenToWorld(view, sx, sy);
  return {
    cx: p.x - (sx - view.w / 2) * mpp,
    cy: p.y + (sy - view.h / 2) * mpp,
    mpp, w: view.w, h: view.h,
  };
}
/** Limits zoom to [0.25 m/px, fit] and the center so the viewport stays within the frame + MARGIN (100 m). */
export function clampView(view) {
  const hi = fitMpp(view.w, view.h);
  const lo = Math.min(MPP_MIN, hi);
  const mpp = Math.min(hi, Math.max(lo, Number.isFinite(view.mpp) ? view.mpp : hi));
  const lim = FRAME_MAX + MARGIN;
  const ax = (a, half) => (half >= lim ? 0 : Math.min(lim - half, Math.max(-lim + half, Number.isFinite(a) ? a : 0)));
  return { cx: ax(view.cx, (view.w * mpp) / 2), cy: ax(view.cy, (view.h * mpp) / 2), mpp, w: view.w, h: view.h };
}
export function easeInOutCubic(t) {
  t = Math.min(1, Math.max(0, t));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// CHM two-segment ramp: 0..CHM_SPLIT_M m takes the lower CHM_LOW_FRAC of the colormap (linear), the rest of
// the height range takes the remainder. Grass is 0.05-1.5 m (RESEARCH.md 8: illustrative canopy heights), so
// a plain linear ramp to cottonwood height leaves it under 10 % of the ramp.
export const CHM_SPLIT_M = 2; // illustrative
export const CHM_LOW_FRAC = 0.7; // illustrative

/** Normalized ramp position in [0,1] for a canopy height h (m) given dom = [0, max]. Monotonic; 0 -> 0, max -> 1. */
export function chmNorm(h, dom) {
  const hi = dom[1];
  if (!(h > 0)) return 0;
  if (h >= hi) return 1;
  if (hi <= CHM_SPLIT_M * 1.25) return h / hi; // no tall canopy: plain linear
  if (h <= CHM_SPLIT_M) return (CHM_LOW_FRAC * h) / CHM_SPLIT_M;
  return CHM_LOW_FRAC + ((1 - CHM_LOW_FRAC) * (h - CHM_SPLIT_M)) / (hi - CHM_SPLIT_M);
}
/** Inverse of chmNorm: ramp position t in [0,1] -> meters. */
export function chmInv(t, dom) {
  const hi = dom[1];
  if (!(t > 0)) return 0;
  if (t >= 1) return hi;
  if (hi <= CHM_SPLIT_M * 1.25) return t * hi;
  if (t <= CHM_LOW_FRAC) return (t * CHM_SPLIT_M) / CHM_LOW_FRAC;
  return CHM_SPLIT_M + ((t - CHM_LOW_FRAC) * (hi - CHM_SPLIT_M)) / (1 - CHM_LOW_FRAC);
}

/**
 * Greedy tick thinning. `positionsPx` are label positions along one axis; `mustKeep` are indices always kept.
 * Returns the sorted indices kept: every other tick survives only if it is >= minPx from all kept ones.
 */
export function thinTicks(positionsPx, minPx, mustKeep = []) {
  const kept = new Set(mustKeep);
  for (let i = 0; i < positionsPx.length; i++) {
    if (kept.has(i)) continue;
    let ok = true;
    for (const k of kept) if (Math.abs(positionsPx[i] - positionsPx[k]) < minPx) { ok = false; break; }
    if (ok) kept.add(i);
  }
  return [...kept].sort((a, b) => a - b);
}
export const TICK_MIN_PX = 11; // legend label spacing, illustrative

/** Clamped fly-to target: destination view at `mpp` (or current) with the current canvas size, clamped. */
export function clampedTarget(view, x, y, mpp) {
  return clampView({ cx: x, cy: y, mpp: mpp == null ? view.mpp : mpp, w: view.w, h: view.h });
}
/** Interpolated fly-to view at t in [0,1] (log-mpp, eased), clamped every step so the margin always holds. */
export function flyPath(from, to, t) {
  const e = easeInOutCubic(t);
  const lm = Math.log(from.mpp) + (Math.log(to.mpp) - Math.log(from.mpp)) * e;
  return clampView({
    cx: from.cx + (to.cx - from.cx) * e,
    cy: from.cy + (to.cy - from.cy) * e,
    mpp: Math.exp(lm), w: from.w, h: from.h,
  });
}

/** Height domains in meters. Mutated in place by computeDomains (scan at 10 m). */
export const domains = { DSM: [0, 25], CHM: [0, 1.5] };

export function computeDomains(sample) {
  let lo = Infinity, hi = -Infinity;
  const veg = [];
  const N = Math.round(FRAME_SIZE / 10); // 10 m scan over the whole frame
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const s = sample(FRAME_MIN + (i + 0.5) * 10, FRAME_MIN + (j + 0.5) * 10);
      const d = s.dtm + s.veg;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
      veg.push(s.veg);
    }
  }
  veg.sort((a, b) => a - b);
  // CHM top is the 99.5th percentile so a few tall trees do not flatten the grass into one color.
  const chmHi = Math.max(0.5, veg[Math.floor(veg.length * 0.995)]);
  domains.DSM = [lo, hi > lo ? hi : lo + 1];
  domains.CHM = [0, chmHi];
  return domains;
}

/** Round scale value: 1, 2 or 5 x 10^n, the largest not above `maxM`. */
export function niceLength(maxM) {
  const p = Math.pow(10, Math.floor(Math.log10(maxM)));
  for (const m of [5, 2, 1]) if (m * p <= maxM) return m * p;
  return p;
}
/** Evenly spaced round tick values in [lo, hi]. */
export function niceTicks(lo, hi, n = 5) {
  const raw = (hi - lo) / n;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) || 10 * p;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}
const fmt = (v) => (Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v * 100) / 100) : v.toFixed(Math.abs(v) < 1 ? 2 : 1).replace(/\.?0+$/, ''));

// ---------- Terrain tile pixels ----------

const AZ = (315 * Math.PI) / 180, ALT = (45 * Math.PI) / 180;
const LIGHT = [Math.cos(ALT) * Math.sin(AZ), Math.cos(ALT) * Math.cos(AZ), Math.sin(ALT)];
const Z_EXAG = 3;

/** Amplitude (m, +/-) of the sensor-texture jitter on the hillshade heights only; 0 disables. RESEARCH §10: 3DEP QL2 allows ~10 cm RMSEz; the +/-7 cm value is illustrative. */
export const LIDAR_NOISE_M = 0.07;
const LIDAR_NOISE_WAVELENGTH_M = 1.5; // illustrative: ~1-2 m grain, like a 1 m LiDAR return spacing
const LIDAR_NOISE_SEED = DEFAULT_SEED + 901; // illustrative: independent of every terrain seed

/** Deterministic jitter in [-amp, +amp] m, a pure function of global (x, y), so tile borders stay seamless. Hillshade only. */
export function lidarNoise(x, y, amp = LIDAR_NOISE_M) {
  if (!amp) return 0;
  const k = 1 / LIDAR_NOISE_WAVELENGTH_M;
  return (noise2(x * k, y * k, LIDAR_NOISE_SEED) * 2 - 1) * amp;
}

/** Render rows [r0, r1) of a tile into RGBA `data`. One sample per pixel at the cell center. */
export function renderTileRows(sample, tile, mode, dom, data, r0, r1, melt = 0) {
  const lod = lodForRing(tile.ring);
  const n = lod.samples, cell = lod.cell;
  const b = tileBounds(tile.tx, tile.ty);
  const [lo, hi] = dom;
  const span = hi - lo || 1;
  const dsm = (x, y) => { const s = sample(x, y); return s.dtm + s.veg + lidarNoise(x, y); }; // jitter feeds the hillshade slopes only, never the color value or the sample
  for (let j = r0; j < r1; j++) {
    const y = b.y1 - (j + 0.5) * cell; // image row 0 is north
    for (let i = 0; i < n; i++) {
      const x = b.x0 + (i + 0.5) * cell;
      const s = sample(x, y);
      const dzdx = ((dsm(x + cell, y) - dsm(x - cell, y)) / (2 * cell)) * Z_EXAG;
      const dzdy = ((dsm(x, y + cell) - dsm(x, y - cell)) / (2 * cell)) * Z_EXAG;
      const inv = 1 / Math.sqrt(dzdx * dzdx + dzdy * dzdy + 1);
      const shade = (-dzdx * LIGHT[0] - dzdy * LIGHT[1] + LIGHT[2]) * inv;
      const m = RIVERINE && mode !== 'CHM' && s.depth > 0 ? 1 : Math.min(1.5, Math.max(0.45, shade / LIGHT[2])); // river: the bed's relief is not shaded under water
      const c = PYRIC && mode !== 'CHM' ? TM.mapRgb(s, x, y) : TIDAL && mode !== 'CHM' ? MM.mapRgb(s) : ARID && mode !== 'CHM' ? DM.mapRgb(s) : RIVERINE && mode !== 'CHM' ? RM.mapRgb(s) : UNDERWATER && mode !== 'CHM' ? RS.mapRgb(s) : ARBOREAL && mode !== 'CHM' ? AS.mapRgb(s) : NIVAL && mode !== 'CHM' ? AR.mapRgb(s, x, y, melt) : colormap(mode === 'CHM' ? chmNorm(s.veg, dom) : (s.dtm + s.veg - lo) / span); // reef: depth shading, tinted by cover
      const k = (j * n + i) * 4;
      data[k] = Math.min(255, c[0] * m);
      data[k + 1] = Math.min(255, c[1] * m);
      data[k + 2] = Math.min(255, c[2] * m);
      data[k + 3] = 255;
    }
  }
}

const MINI = 200; // minimap pixels: 10 m per pixel over the 2 km frame
function renderMiniRows(sample, data, r0, r1, melt = 0) {
  const cell = FRAME_SIZE / MINI;
  for (let j = r0; j < r1; j++) {
    for (let i = 0; i < MINI; i++) {
      const mx = FRAME_MIN + (i + 0.5) * cell, my = FRAME_MAX - (j + 0.5) * cell;
      const s = sample(mx, my);
      const c = PYRIC ? TM.mapRgb(s, mx, my) : TIDAL ? MM.mapRgb(s) : ARID ? DM.mapRgb(s) : RIVERINE ? RM.mapRgb(s) : UNDERWATER ? RS.mapRgb(s) : ARBOREAL ? AS.mapRgb(s) : NIVAL ? AR.mapRgb(s, mx, my, melt) : colormap(chmNorm(s.veg, domains.CHM)); // amazon: canopy and understory shading
      const k = (j * MINI + i) * 4;
      data[k] = c[0]; data[k + 1] = c[1]; data[k + 2] = c[2]; data[k + 3] = 255;
    }
  }
}

// ---------- Theme ----------

const THEME_FALLBACK = {
  bg: '#0f1a1c', panel: 'rgba(16,26,28,0.82)', fg: '#e8efe9', muted: '#9fb0a8', line: 'rgba(255,255,255,0.35)', accent: '#ffb84d',
};
function readTheme() {
  const cs = getComputedStyle(document.documentElement);
  const g = (n, f) => cs.getPropertyValue(n).trim() || f;
  return {
    bg: g('--bg', THEME_FALLBACK.bg), panel: g('--panel', THEME_FALLBACK.panel), fg: g('--fg', THEME_FALLBACK.fg),
    muted: g('--muted', THEME_FALLBACK.muted), line: g('--line', THEME_FALLBACK.line), accent: g('--accent', THEME_FALLBACK.accent),
  };
}

// Fear hue: warm orange/red, outside the blue-green terrain ramp.
const FEAR_RGB = '255,106,26';
const SOUND_SPEED = UNDERWATER ? RS.WATER_SOUND_SPEED : 343; // reef: calls travel at the underwater speed (RESEARCH §14)
/**
 * What an animal is doing, as a small ink cue on its 2-D marker (the fear colour stays reserved for fear): 'arrow' = running (a heading
 * arrow: fleeing, chasing or displaced), 'bar' = resting or bedded, 'caret' = alert and upright (also a sentinel on guard), 'dot' =
 * head down at food or water, 'faint' = hidden below ground or in cover, null = nothing to add (foraging, perched, hunting lines are drawn elsewhere).
 */
export function stateCue(state) {
  switch (state) {
    case 'flee': case 'chase': case 'retreat': return 'arrow';
    case 'rest': return 'bar';
    case 'alert': return 'caret';
    case 'drink': case 'feed': return 'dot';
    case 'hidden': return 'faint';
    default: return null;
  }
}
const STRATUM_STYLE = {
  BURROW: { dash: [3, 3], w: 1.6, double: false },
  GROUND: { dash: [], w: 1.6, double: false },
  GRASS: { dash: [1, 2.2], w: 2.2, double: false },
  SHRUB_RIPARIAN: { dash: [], w: 3.2, double: false },
  AIR: { dash: [], w: 1.3, double: true },
};

// ---------- Renderer ----------

export function createRenderer(canvas, minimapCanvas, sources, opts = {}) {
  const ctx = canvas.getContext('2d');
  const mctx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
  const tiles = allTiles();
  const reduceMQ = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => !!(reduceMQ && reduceMQ.matches);

  let mode = 'DSM';
  let dpr = 1;
  let view = makeView(0, 0, 2, 1000, 1000);
  let theme = readTheme(), themeAt = 0;
  let raf = 0, destroyed = false;
  let anim = null, followId = null, selectedId = null;
  const cbs = [];
  let lastNotified = '';
  const keys = new Set();
  let cursor = null, readout = null, readoutKey = '';
  let focused = false;
  let grassOn = false; // grass overlay (dynamics layer), 2-D only
  let outlinesOn = ARBOREAL || NIVAL; // amazon: flock territory, tamarin range and floodplain edge outlines (default on for the Amazon only)
  let amzOverlay = null; // cached AM.buildMapOverlay result
  let arcOverlay = null; // cached AR.buildMapOverlay result
  let builtMelt = 0; // arctic: the melt fraction the cached base tiles were drawn at (redrawn when the melt moves MELT_REDRAW on)
  const MELT_REDRAW = 0.05; // illustrative: redraw the snow every 5% of melt
  let linksOn = true; // alarm links (who warned whom); the toolbar checkbox sets it
  const linkPos = new Map(), linkPh = {}; // reused every frame
  let lastFrame = performance.now();

  // tile cache: per mode, key -> canvas
  const cache = { DSM: new Map(), CHM: new Map() };
  let queue = []; // jobs
  let miniCanvas = null;
  const stats = { tilesBuilt: 0, buildMs: 0, allBuiltAt: null };

  computeDomains(sources.sample);

  function enqueueMode(m, force) {
    for (const t of tiles) {
      const key = t.tx + ',' + t.ty;
      if (force || !cache[m].has(key)) {
        queue = queue.filter((j) => !(j.kind === 'tile' && j.mode === m && j.key === key));
        queue.push({ kind: 'tile', mode: m, tile: t, key, row: 0, img: null, melt: builtMelt });
      }
    }
  }
  function enqueueMini() {
    queue = queue.filter((j) => j.kind !== 'mini');
    queue.push({ kind: 'mini', row: 0, img: null, melt: builtMelt });
  }
  function work(budgetMs) {
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < budgetMs) {
      const job = queue[0];
      if (job.kind === 'tile') {
        const n = lodForRing(job.tile.ring).samples;
        if (!job.img) { job.img = new ImageData(n, n); job.t0 = performance.now(); job.spent = 0; }
        const s0 = performance.now();
        while (job.row < n) {
          const r1 = Math.min(n, job.row + 4);
          renderTileRows(sources.sample, job.tile, job.mode, domains[job.mode], job.img.data, job.row, r1, job.melt);
          job.row = r1;
          if (performance.now() - t0 >= budgetMs) break;
        }
        job.spent += performance.now() - s0;
        if (job.row >= n) {
          const c = document.createElement('canvas');
          c.width = n; c.height = n;
          c.getContext('2d').putImageData(job.img, 0, 0);
          cache[job.mode].set(job.key, c);
          queue.shift();
          stats.tilesBuilt++;
          stats.buildMs += job.spent;
          if (!queue.some((j) => j.kind === 'tile')) stats.allBuiltAt = performance.now();
        }
      } else {
        if (!job.img) job.img = new ImageData(MINI, MINI);
        while (job.row < MINI) {
          const r1 = Math.min(MINI, job.row + 8);
          renderMiniRows(sources.sample, job.img.data, job.row, r1, job.melt);
          job.row = r1;
          if (performance.now() - t0 >= budgetMs) break;
        }
        if (job.row >= MINI) {
          const c = document.createElement('canvas');
          c.width = MINI; c.height = MINI;
          c.getContext('2d').putImageData(job.img, 0, 0);
          miniCanvas = c;
          queue.shift();
        }
      }
    }
  }
  function rebuildAll() {
    computeDomains(sources.sample);
    cache[mode === 'DSM' ? 'CHM' : 'DSM'].clear();
    queue = [];
    stats.tilesBuilt = 0; stats.buildMs = 0; stats.allBuiltAt = null;
    enqueueMode(mode, true);
    enqueueMini();
  }

  // ----- sizing -----
  let firstSize = true;
  function resize() {
    dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, canvas.clientWidth || canvas.width), h = Math.max(1, canvas.clientHeight || canvas.height);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    if (firstSize) { view = clampView(makeView(0, 0, fitMpp(w, h), w, h)); firstSize = false; }
    else view = clampView({ ...view, w, h });
    if (minimapCanvas) {
      minimapCanvas.style.width = minimapCanvas.style.width || MINI + 'px';
      minimapCanvas.style.height = minimapCanvas.style.height || MINI + 'px';
      minimapCanvas.width = Math.round(MINI * dpr); minimapCanvas.height = Math.round(MINI * dpr);
    }
  }
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(canvas);
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  if (!canvas.getAttribute('aria-label')) canvas.setAttribute('aria-label', 'Terrain map. Arrow keys pan, plus and minus zoom, 0 fits the frame.');
  canvas.style.touchAction = 'none';
  if (minimapCanvas) minimapCanvas.style.touchAction = 'none';
  resize();

  // ----- camera -----
  function setView(v) { view = clampView(v); }
  function now() { return performance.now(); }
  function flyTo(x, y, mpp) {
    const target = clampedTarget(view, x, y, mpp);
    if (reduced()) { view = target; anim = null; return; }
    anim = { t0: now(), dur: 600, from: { ...view }, to: target };
  }
  function fit() {
    followId = null;
    flyTo(0, 0, fitMpp(view.w, view.h));
  }
  function follow(id) { followId = id || null; if (id) selectedId = id; }
  function stepAnim(t) {
    if (!anim) return;
    const u = Math.min(1, (t - anim.t0) / anim.dur);
    view = flyPath({ ...anim.from, w: view.w, h: view.h }, { ...anim.to, w: view.w, h: view.h }, u);
    if (u >= 1) anim = null;
  }
  function userMoved() { anim = null; if (followId) followId = null; }
  /** Zoom by f about screen point (px, py); while following, about the followed animal (the view centre) and follow stays on. */
  function userZoom(px, py, f) {
    anim = null;
    setView(followId ? zoomAbout(view, view.w / 2, view.h / 2, f) : zoomAbout(view, px, py, f));
  }

  // ----- input -----
  const pointers = new Map();
  let pinch = null;
  let dragging = false;
  const local = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function onDown(e) {
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, local(e));
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    }
    dragging = true;
  }
  function onMove(e) {
    const p = local(e);
    cursor = p;
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, p);
    if (pointers.size === 1) {
      userMoved();
      setView({ ...view, cx: view.cx - (p.x - prev.x) * view.mpp, cy: view.cy + (p.y - prev.y) * view.mpp });
    } else if (pointers.size === 2 && pinch) {
      userMoved();
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      let v = { ...view, cx: view.cx - (mx - pinch.mx) * view.mpp, cy: view.cy + (my - pinch.my) * view.mpp };
      v = zoomAbout(v, mx, my, d / pinch.d);
      setView(v);
      pinch = { d, mx, my };
    }
  }
  function onUp(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) dragging = false;
  }
  function onLeave() { if (!dragging) cursor = null; }
  function onWheel(e) {
    e.preventDefault();
    const p = local(e);
    const f = wheelZoomFactor(e); // pinch (ctrlKey), trackpad scroll and mouse wheel each get their own gain
    if (f === 1) return;
    userZoom(p.x, p.y, f);
  }
  // Safari reports a trackpad pinch as gesture events instead of ctrlKey wheel events.
  let gScale = 1;
  function onGestureStart(e) { e.preventDefault(); gScale = 1; }
  function onGestureChange(e) {
    e.preventDefault();
    const f = gestureZoomFactor(e.scale, gScale);
    gScale = e.scale;
    if (f === 1) return;
    const p = local(e);
    userZoom(p.x, p.y, f);
  }
  const PAN_KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1], a: [-1, 0], d: [1, 0], w: [0, 1], s: [0, -1] };
  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (PAN_KEYS[k]) { keys.add(k); e.preventDefault(); return; }
    if (k === '+' || k === '=') { userZoom(view.w / 2, view.h / 2, 1.25); e.preventDefault(); }
    else if (k === '-' || k === '_') { userZoom(view.w / 2, view.h / 2, 1 / 1.25); e.preventDefault(); }
    else if (k === '0') { fit(); e.preventDefault(); }
    else if (k === 'f') {
      const id = opts.getSelected?.() ?? selectedId;
      if (id) follow(id);
      e.preventDefault();
    } else if (k === 'Escape') { followId = null; }
  }
  function onKeyUp(e) { keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key); }
  const onFocus = () => { focused = true; };
  const onBlur = () => { focused = false; keys.clear(); };

  function miniToWorld(e) {
    const r = minimapCanvas.getBoundingClientRect();
    const u = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const v = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    return { x: FRAME_MIN + u * FRAME_SIZE, y: FRAME_MAX - v * FRAME_SIZE };
  }
  let miniDrag = false;
  function mDown(e) { miniDrag = true; minimapCanvas.setPointerCapture?.(e.pointerId); userMoved(); const p = miniToWorld(e); setView({ ...view, cx: p.x, cy: p.y }); }
  function mMove(e) { if (!miniDrag) return; const p = miniToWorld(e); setView({ ...view, cx: p.x, cy: p.y }); }
  function mUp() { miniDrag = false; }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('gesturestart', onGestureStart);
  canvas.addEventListener('gesturechange', onGestureChange);
  canvas.addEventListener('keydown', onKeyDown);
  canvas.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('focus', onFocus);
  canvas.addEventListener('blur', onBlur);
  if (minimapCanvas) {
    minimapCanvas.addEventListener('pointerdown', mDown);
    minimapCanvas.addEventListener('pointermove', mMove);
    minimapCanvas.addEventListener('pointerup', mUp);
    minimapCanvas.addEventListener('pointercancel', mUp);
  }

  // ----- drawing -----
  const snap = (v) => Math.round(v * dpr) / dpr;

  function drawTiles() {
    const map = cache[mode];
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, view.w, view.h);
    for (const t of tiles) {
      const c = map.get(t.tx + ',' + t.ty);
      if (!c) continue;
      const b = tileBounds(t.tx, t.ty);
      const a = worldToScreen(view, b.x0, b.y1);
      const z = worldToScreen(view, b.x1, b.y0);
      if (z.x < 0 || z.y < 0 || a.x > view.w || a.y > view.h) continue;
      const x0 = snap(a.x), y0 = snap(a.y), x1 = snap(z.x), y1 = snap(z.y);
      // Magnified past native resolution: show the LiDAR grid as hard pixels.
      ctx.imageSmoothingEnabled = lodForRing(t.ring).cell / view.mpp <= 1;
      ctx.drawImage(c, x0, y0, x1 - x0, y1 - y0);
    }
  }

  // ----- point-feature glyphs (snags, outcrops, mounds are below the ring-4 10 m cell) -----
  const BUCKET = 100; // m per spatial bucket, illustrative
  const GLYPH_MIN_PX = 2; // features with a footprint radius under this many screen px get a glyph, illustrative
  const MOUND_CAP = 3000; // skip mounds when more than this many are in view, illustrative
  const SAVANNA = BIOME === 'savanna';
  const STONE = SAVANNA ? SV.GLYPH.rock : '#8d8f8b'; // neutral gray, outside the blue-green ramp and the warm fear hue (savanna: warm granite)
  const SNAG_INK = SAVANNA ? SV.GLYPH.snag : '#111'; // dead-tree glyph ink
  let buckets = null, visCache = null;
  const REEF_GLYPH = { patch_reef: 'patch', coral_head: 'head', branching_coral: 'branch', gorgonian: 'fan', jawfish_burrow: 'burrow', rubble: 'rubble' };
  const featKind = (k) => (PYRIC ? TM.glyphOf(k) : TIDAL ? MM.glyphOf(k) : ARID ? DM.glyphOf(k) : RIVERINE ? RM.glyphOf(k) : UNDERWATER ? REEF_GLYPH[k] || null : NIVAL ? AR.glyphOf(k) : ARBOREAL ? AM.glyphOf(k) : k === 'snag' ? 'snag' : k === 'outcrop' ? 'rock' : SV.isMoundKind(k) ? 'mound' : null);
  function buildBuckets() {
    buckets = new Map();
    let list = [];
    try { list = sources.getFeatures?.() || []; } catch (_) { list = []; }
    for (const f of list) {
      const g = featKind(f.kind);
      if (!g) continue;
      const key = Math.floor((f.x - FRAME_MIN) / BUCKET) + ',' + Math.floor((f.y - FRAME_MIN) / BUCKET);
      let a = buckets.get(key);
      if (!a) buckets.set(key, (a = []));
      a.push({ g, kind: f.kind, x: f.x, y: f.y, r: f.r });
    }
  }
  /** Reef glyphs: patch reef outline, coral head dot, branching coral diamond, sea fan fan, jawfish burrow ring, rubble speck (colours: reef/scene.js GLYPH). */
  function drawReefGlyph(f, p, rp) {
    const G = RS.GLYPH;
    if (f.g === 'patch') { // outline only: the tiles already show the reef rock inside it
      if (rp < 3) return;
      ctx.strokeStyle = G.patch; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.75;
      ctx.beginPath(); ctx.arc(p.x, p.y, rp, 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 1;
      return;
    }
    const r = Math.max(2, rp);
    if (f.g === 'head') {
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = G.head; ctx.fill();
      ctx.strokeStyle = theme.bg; ctx.lineWidth = 1; ctx.stroke();
    } else if (f.g === 'branch') {
      ctx.beginPath(); ctx.moveTo(p.x, p.y - r - 1); ctx.lineTo(p.x + r + 1, p.y); ctx.lineTo(p.x, p.y + r + 1); ctx.lineTo(p.x - r - 1, p.y); ctx.closePath();
      ctx.fillStyle = G.branching; ctx.fill(); ctx.strokeStyle = theme.bg; ctx.lineWidth = 1; ctx.stroke();
    } else if (f.g === 'fan') {
      ctx.beginPath(); ctx.moveTo(p.x, p.y + 2.5); ctx.lineTo(p.x - 3, p.y - 2.5); ctx.lineTo(p.x + 3, p.y - 2.5); ctx.closePath();
      ctx.fillStyle = G.gorgonian; ctx.fill();
    } else if (f.g === 'burrow') {
      ctx.strokeStyle = G.burrow; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, 1.8, 0, 6.2832); ctx.stroke();
    } else { // rubble
      ctx.fillStyle = G.rubble; ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
    }
  }
  /** Amazon glyphs: emergent crown (lobed light-green disc), fallen log (rotated bark bar), root mat (spoked tan disc); colours in amazon/map.js. */
  function drawAmazonGlyph(f, p, rp) {
    const G = AM.GLYPH, R = AM.glyphRadiusPx(f.g, rp);
    ctx.lineWidth = 1;
    if (f.g === 'crown') {
      ctx.beginPath();
      const n = 9;
      for (let i = 0; i < n * 2; i++) {
        const a = (i / (n * 2)) * 6.2832, rr = R * (i % 2 ? 0.82 : 1.05) * (0.92 + 0.16 * AM.hash01(f.x, f.y, i));
        ctx[i ? 'lineTo' : 'moveTo'](p.x + rr * Math.cos(a), p.y + rr * Math.sin(a));
      }
      ctx.closePath();
      ctx.fillStyle = G.crown; ctx.fill(); ctx.strokeStyle = G.crownEdge; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x - R * 0.2, p.y - R * 0.2, R * 0.35, 0, 6.2832); ctx.fillStyle = G.crownLobe; ctx.fill();
    } else if (f.g === 'log') {
      const a = AM.logAngle(f.x, f.y), L = R * 1.7, W = Math.max(1.6, R * 0.38);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a);
      ctx.beginPath(); ctx.rect(-L, -W, 2 * L, 2 * W);
      ctx.fillStyle = G.log; ctx.fill(); ctx.strokeStyle = G.logEdge; ctx.stroke();
      ctx.restore();
    } else { // roots
      ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, 6.2832); ctx.fillStyle = G.roots; ctx.globalAlpha = 0.35; ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = G.roots; ctx.lineWidth = 1.2; ctx.beginPath();
      for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832 + AM.hash01(f.x, f.y, 3); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + R * 1.1 * Math.cos(a), p.y + R * 1.1 * Math.sin(a)); }
      ctx.stroke();
      ctx.strokeStyle = G.rootsEdge; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, 6.2832); ctx.stroke();
    }
  }
  /** Amazon overlay: flock territory circles (gold terra firme, cyan floodplain), the tamarin range (pink, dashed) and the floodplain edge (dotted). Constant px line width; labels only when zoomed in. */
  function drawAmazonOutlines() {
    if (!outlinesOn || !sources.getAmazonMap) return;
    if (!amzOverlay) { try { amzOverlay = sources.getAmazonMap(); } catch (_) { amzOverlay = null; } }
    const O = amzOverlay;
    if (!O) return;
    const ST = AM.OUTLINE_STYLE;
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const stroke = (dash, color, trace) => {
      ctx.setLineDash(dash);
      ctx.strokeStyle = AM.OUTLINE.halo; ctx.lineWidth = ST.haloWidth; trace(); ctx.stroke();
      ctx.strokeStyle = color; ctx.lineWidth = ST.width; trace(); ctx.stroke();
    };
    const label = (text, x, y, color) => {
      ctx.setLineDash([]); ctx.font = ST.font; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.strokeStyle = AM.OUTLINE.halo; ctx.lineWidth = 3.5; ctx.strokeText(text, x, y);
      ctx.fillStyle = color; ctx.fillText(text, x, y);
    };
    if (O.edge.length > 1) {
      stroke(ST.edgeDash, AM.OUTLINE.edge, () => {
        ctx.beginPath();
        O.edge.forEach((q, i) => { const s = worldToScreen(view, q.x, q.y); ctx[i ? 'lineTo' : 'moveTo'](s.x, s.y); });
      });
    }
    const circle = (c, dash) => {
      const s = worldToScreen(view, c.x, c.y), rp = c.r / view.mpp;
      if (s.x + rp < 0 || s.y + rp < 0 || s.x - rp > view.w || s.y - rp > view.h) return null;
      stroke(dash, c.color, () => { ctx.beginPath(); ctx.arc(s.x, s.y, rp, 0, 6.2832); });
      return { s, rp };
    };
    for (const t of O.territories) {
      const d = circle(t, []);
      if (d && d.rp >= ST.labelMinPx) label(`${t.label} ${AM.habitatLabel(t.habitat)}`, d.s.x, d.s.y - d.rp - 3, t.color);
    }
    if (O.tamarin) {
      const d = circle(O.tamarin, ST.tamarinDash);
      if (d && d.rp >= ST.tamarinLabelMinPx) label(O.tamarin.label, d.s.x, d.s.y - d.rp - 3, O.tamarin.color);
    }
    drawAmazonLive(label, stroke);
    ctx.restore();
  }
  /** Amazon depth pass, live: the army-ant swarm front (polygon, trail), the boa sites and any mob (src/amazon/depth.js stats). Colours from map.js LIVE. */
  function drawAmazonLive(label, stroke) {
    const L = sources.getAmazonLive && sources.getAmazonLive();
    if (!L) return;
    const P = (q) => worldToScreen(view, q.x, q.y);
    if (L.swarm) {
      const sw = L.swarm;
      if (sw.trail && sw.trail.length > 1) stroke([3, 4], AM.LIVE.swarm, () => { ctx.beginPath(); sw.trail.concat([{ x: sw.x, y: sw.y }]).forEach((q, i) => { const s = P(q); ctx[i ? 'lineTo' : 'moveTo'](s.x, s.y); }); });
      if (sw.front && sw.front.polygon) {
        ctx.globalAlpha = 0.28; ctx.fillStyle = AM.LIVE.swarm; ctx.beginPath(); sw.front.polygon.forEach((q, i) => { const s = P(q); ctx[i ? 'lineTo' : 'moveTo'](s.x, s.y); }); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
        stroke([], AM.LIVE.swarm, () => { ctx.beginPath(); sw.front.polygon.forEach((q, i) => { const s = P(q); ctx[i ? 'lineTo' : 'moveTo'](s.x, s.y); }); ctx.closePath(); });
        const s = P(sw); if (view.mpp < 1.2) label('army-ant front', s.x, s.y - 8, AM.LIVE.swarm);
      }
    }
    for (const b of L.boas || []) { // a coiled snake: a ring with a dot
      const s = P(b), r = Math.max(4, 3 / view.mpp);
      stroke([], AM.LIVE.boa, () => { ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 6.2832); });
      ctx.fillStyle = AM.LIVE.boa; ctx.beginPath(); ctx.arc(s.x, s.y, 1.8, 0, 6.2832); ctx.fill();
    }
    for (const m of L.mobSites || []) { // a mob: a red double ring at the threat
      const s = P(m), r = Math.max(8, 3 / view.mpp);
      stroke([], AM.LIVE.mob, () => { ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 6.2832); ctx.moveTo(s.x + r * 1.6, s.y); ctx.arc(s.x, s.y, r * 1.6, 0, 6.2832); });
      if (view.mpp < 1.2) label('mob', s.x, s.y - r * 1.6 - 3, AM.LIVE.mob);
    }
  }
  /** Arctic glyphs (geometry from arctic/map.js glyphGeometry): crest chevron, drift lens along the wind, polygon hexagon, boulder dot, nest ring. */
  function drawArcticGlyph(f, p, rp) {
    const geo = AR.glyphGeometry(f.kind, rp);
    if (!geo) return;
    ctx.save(); ctx.translate(p.x, p.y); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const part of geo.parts) {
      ctx.globalAlpha = part.alpha ?? 1;
      ctx.beginPath();
      if (part.type === 'circle') ctx.arc(0, 0, part.r, 0, 6.2832);
      else { part.pts.forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](q[0], q[1])); if (part.closed) ctx.closePath(); }
      if (part.halo) { ctx.strokeStyle = part.halo; ctx.lineWidth = (part.width || 1) + 2.4; ctx.stroke(); }
      if (part.fill) { ctx.fillStyle = part.fill; ctx.fill(); }
      if (part.stroke) { ctx.strokeStyle = part.stroke; ctx.lineWidth = part.width || 1; ctx.stroke(); }
    }
    ctx.restore();
  }
  /** Arctic overlay: an amber ring round each snowy-owl nest and a dashed orange circle round the goose colony (halo under each; labels when zoomed in). */
  function drawArcticOutlines() {
    if (!outlinesOn || !sources.getArcticMap) return;
    if (!arcOverlay) { try { arcOverlay = sources.getArcticMap(); } catch (_) { arcOverlay = null; } }
    const O = arcOverlay;
    if (!O) return;
    const ST = AR.OUTLINE_STYLE;
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const ring = (c, dash, minPx) => {
      const s = worldToScreen(view, c.x, c.y), rp = Math.max(minPx, c.r / view.mpp);
      if (s.x + rp < 0 || s.y + rp < 0 || s.x - rp > view.w || s.y - rp > view.h) return;
      ctx.setLineDash(dash);
      ctx.strokeStyle = AR.OUTLINE.halo; ctx.lineWidth = ST.haloWidth; ctx.beginPath(); ctx.arc(s.x, s.y, rp, 0, 6.2832); ctx.stroke();
      ctx.strokeStyle = c.color; ctx.lineWidth = ST.width; ctx.beginPath(); ctx.arc(s.x, s.y, rp, 0, 6.2832); ctx.stroke();
      if (rp >= ST.labelMinPx) {
        ctx.setLineDash([]); ctx.font = ST.font; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.strokeStyle = AR.OUTLINE.halo; ctx.lineWidth = 3.5; ctx.strokeText(c.label, s.x, s.y - rp - 3);
        ctx.fillStyle = c.color; ctx.fillText(c.label, s.x, s.y - rp - 3);
      }
    };
    for (const n of O.nests) ring(n, [], ST.nestPx);
    if (O.colony) ring(O.colony, ST.colonyDash, 0);
    ctx.restore();
  }
  /** Arctic depth marks (arctic/map.js buildDepthOverlay): a filled dot for a nest with eggs, an open ring for an emptied one, a red diamond per fox cache, and the muskox herd ring outline. */
  function drawArcticDepth() {
    if (!sources.getArcticDepth) return;
    let O; try { O = AR.buildDepthOverlay(sources.getArcticDepth()); } catch (_) { return; }
    ctx.save(); ctx.lineJoin = 'round'; ctx.setLineDash([]);
    for (const n of O.nests) {
      const s = worldToScreen(view, n.x, n.y);
      if (s.x < -6 || s.y < -6 || s.x > view.w + 6 || s.y > view.h + 6) continue;
      ctx.beginPath(); ctx.arc(s.x, s.y, n.filled ? 2.6 : 3.2, 0, 6.2832);
      if (n.filled) { ctx.fillStyle = n.color; ctx.fill(); ctx.strokeStyle = AR.DEPTH_MARK.halo; ctx.lineWidth = 1; ctx.stroke(); }
      else { ctx.strokeStyle = AR.DEPTH_MARK.halo; ctx.lineWidth = 3.2; ctx.stroke(); ctx.strokeStyle = n.color; ctx.lineWidth = 1.4; ctx.stroke(); }
    }
    for (const c of O.caches) {
      const s = worldToScreen(view, c.x, c.y);
      if (s.x < -6 || s.y < -6 || s.x > view.w + 6 || s.y > view.h + 6) continue;
      ctx.beginPath(); ctx.moveTo(s.x, s.y - 4.5); ctx.lineTo(s.x + 3.5, s.y); ctx.lineTo(s.x, s.y + 4.5); ctx.lineTo(s.x - 3.5, s.y); ctx.closePath();
      ctx.fillStyle = c.color; ctx.fill(); ctx.strokeStyle = AR.DEPTH_MARK.halo; ctx.lineWidth = 1; ctx.stroke();
    }
    if (O.ring) {
      const s = worldToScreen(view, O.ring.x, O.ring.y), rp = Math.max(8, O.ring.r / view.mpp);
      ctx.strokeStyle = AR.DEPTH_MARK.halo; ctx.lineWidth = 3.6; ctx.beginPath(); ctx.arc(s.x, s.y, rp, 0, 6.2832); ctx.stroke();
      ctx.strokeStyle = O.ring.color; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(s.x, s.y, rp, 0, 6.2832); ctx.stroke();
      if (rp >= 18) {
        ctx.font = AR.OUTLINE_STYLE.font; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.strokeStyle = AR.DEPTH_MARK.halo; ctx.lineWidth = 3.5; ctx.strokeText(O.ring.label, s.x, s.y - rp - 3);
        ctx.fillStyle = O.ring.color; ctx.fillText(O.ring.label, s.x, s.y - rp - 3);
      }
    }
    ctx.restore();
  }
  // ----- River (src/river/map.js): glyphs, wing-dam lines, flow arrows, cue streaks, the cue heat map and the release points of kills -----
  const riv = { arrows: false, streaks: true, heat: false };
  let rivHeat = null, rivHeatAt = -1, rivHeatImg = null, rivHeatPeak = -1;
  const rivDamList = RIVERINE ? rivDams() : [];
  function drawRiverGlyph(f, p, rp) {
    const G = RM.GLYPH;
    if (f.g === 'rock') { ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.6, rp), 0, 6.2832); ctx.fillStyle = G.rock; ctx.fill(); }
    else if (f.g === 'lodge') {
      const r = Math.max(4, rp);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = G.lodge; ctx.fill(); ctx.strokeStyle = theme.bg; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.strokeStyle = '#d9b27c'; ctx.lineWidth = 1; ctx.beginPath(); for (let i = 0; i < 5; i++) { const a = i * 1.26; ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(a) * r * 0.9, p.y + Math.sin(a) * r * 0.9); } ctx.stroke();
    } else if (f.g === 'weed') { if (rp >= 2.5) { ctx.globalAlpha = 0.45; ctx.strokeStyle = G.weed; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, rp, 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 1; } }
    else if (f.g === 'perch') {
      const r = Math.max(3.5, rp * 0.6);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = G.perch; ctx.fill(); ctx.strokeStyle = '#e8d070'; ctx.lineWidth = 1.2; ctx.stroke();
    } else { // snag or driftwood log: a short dark bar
      const L = Math.max(5, rp * 2.2), a = RM.glyphOf && (Math.sin(f.x * 12.9898 + f.y * 78.233) * 43758.5453 % 1) * 3.14;
      ctx.lineCap = 'round'; ctx.strokeStyle = theme.bg; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(p.x - Math.cos(a) * L / 2, p.y - Math.sin(a) * L / 2); ctx.lineTo(p.x + Math.cos(a) * L / 2, p.y + Math.sin(a) * L / 2); ctx.stroke();
      ctx.strokeStyle = f.g === 'log' ? G.log : G.snag; ctx.lineWidth = 2.2; ctx.stroke(); ctx.lineCap = 'butt';
    }
  }
  function drawRiver() {
    if (!RIVERINE) return;
    const river = sources.getRiver?.();
    ctx.setLineDash([]);
    // wing dams as heavy grey bars
    ctx.lineCap = 'round';
    for (const d of rivDamList) {
      const a = worldToScreen(view, d.x0, d.y0), b = worldToScreen(view, d.x1, d.y1);
      ctx.strokeStyle = theme.bg; ctx.lineWidth = Math.max(4, 2 * d.half / view.mpp + 3); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = RM.GLYPH.dam; ctx.lineWidth = Math.max(2.4, 2 * d.half / view.mpp); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.lineCap = 'butt';
    if (!river) return;
    if (!rivHeat) rivHeat = RM.createHeat();
    const tnow = simNow();
    if (tnow !== rivHeatAt) { rivHeat.add(river, tnow); rivHeatAt = tnow; } // accumulate every frame, drawn only when the layer is on
    if (riv.heat) drawRiverHeat();
    if (riv.arrows) drawFlowArrows(river);
    if (riv.streaks) drawCueStreaks(river);
    drawKillMarks(river);
  }
  function drawRiverHeat() {
    const N = rivHeat.N, pk = rivHeat.peak(), c = RM.HEAT.CELL_M;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const t = rivHeat.cells[j * N + i];
      if (!(t > 0)) continue;
      const h = RM.heatColor(t, pk);
      const a = worldToScreen(view, FRAME_MIN + i * c, FRAME_MIN + (j + 1) * c), b = worldToScreen(view, FRAME_MIN + (i + 1) * c, FRAME_MIN + j * c);
      if (b.x < 0 || b.y < 0 || a.x > view.w || a.y > view.h) continue;
      ctx.fillStyle = `rgba(${h.rgb[0] | 0},${h.rgb[1] | 0},${h.rgb[2] | 0},${h.alpha.toFixed(2)})`;
      ctx.fillRect(a.x, a.y, b.x - a.x + 0.5, b.y - a.y + 0.5);
    }
  }
  function drawFlowArrows(river) {
    const tl = screenToWorld(view, 0, 0), br = screenToWorld(view, view.w, view.h);
    const step = Math.max(10, Math.pow(2, Math.round(Math.log2(Math.max(view.mpp * 46, 10)))));
    const list = RM.flowArrows(river, tl.x, br.y, br.x, tl.y, step);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const f of list) {
      const p = worldToScreen(view, f.x, f.y), L = Math.min(26, 8 + 20 * Math.min(1, f.speed / 0.9)), sp = Math.hypot(f.vx, f.vy), ux = f.vx / sp, uy = -f.vy / sp; // screen y is down
      const x0 = p.x - ux * L / 2, y0 = p.y - uy * L / 2, x1 = p.x + ux * L / 2, y1 = p.y + uy * L / 2, h = 4.5;
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass ? 'rgba(235,248,255,0.92)' : 'rgba(10,30,50,0.55)'; ctx.lineWidth = pass ? 1.4 : 3.2;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
        ctx.moveTo(x1 - ux * h - uy * h * 0.6, y1 - uy * h + ux * h * 0.6); ctx.lineTo(x1, y1); ctx.lineTo(x1 - ux * h + uy * h * 0.6, y1 - uy * h - ux * h * 0.6); ctx.stroke();
      }
    }
    ctx.lineCap = 'butt';
  }
  function drawCueStreaks(river) {
    for (const b of RM.cueBlobs(river)) {
      const p = worldToScreen(view, b.x, b.y), rx = Math.max(7, b.rx / view.mpp), ry = Math.max(7, b.ry / view.mpp); // never smaller than a few pixels, so a fresh puff reads
      if (p.x + rx < 0 || p.y + rx < 0 || p.x - rx > view.w || p.y - rx > view.h) continue;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-b.theta); ctx.scale(rx, ry);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1), c = b.rgb.join(',');
      g.addColorStop(0, `rgba(${c},${Math.min(0.9, b.alpha).toFixed(2)})`); g.addColorStop(0.7, `rgba(${c},${(b.alpha * 0.55).toFixed(2)})`); g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, 6.2832); ctx.fill();
      ctx.restore();
    }
  }
  function drawKillMarks(river) {
    for (const k of RM.killMarks(river)) {
      const p = worldToScreen(view, k.x, k.y);
      if (p.x < -20 || p.y < -20 || p.x > view.w + 20 || p.y > view.h + 20) continue;
      ctx.globalAlpha = k.alive ? 1 : 0.45; ctx.strokeStyle = theme.bg; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, 6.2832); ctx.stroke();
      ctx.strokeStyle = RM.KILL_RGB; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, 6.2832); ctx.moveTo(p.x - 9, p.y); ctx.lineTo(p.x + 9, p.y); ctx.moveTo(p.x, p.y - 9); ctx.lineTo(p.x, p.y + 9); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
  // ----- Desert (src/desert/map.js): glyphs, the giving-up-density heat map, drum ripples, tail flags and the snake ambush sites -----
  const des = { gud: false, signals: true };
  let gudCanvas = null, gudAt = -1, gudBox = null;
  function drawDesertGlyph(f, p, rp) {
    const G = DM.GLYPH;
    if (f.g === 'creosote') { if (rp < 0.7 && view.mpp > 6) return; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.3, rp * 0.45), 0, 6.2832); ctx.fillStyle = G.creosote; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1; }
    else if (f.g === 'mesquite' || f.g === 'willow') { const r = Math.max(2.4, rp * 0.6); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = f.g === 'willow' ? G.willow : G.mesquite; ctx.fill(); ctx.strokeStyle = theme.bg; ctx.lineWidth = 1; ctx.stroke(); }
    else if (f.g === 'mound') { const r = Math.max(3, rp); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = G.moundFill; ctx.fill(); ctx.strokeStyle = G.mound; ctx.lineWidth = 1.4; ctx.stroke(); ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, r * 0.22), 0, 6.2832); ctx.fillStyle = G.burrow; ctx.fill(); }
    else if (f.g === 'burrow') { ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, rp), 0, 6.2832); ctx.fillStyle = G.burrow; ctx.fill(); }
    else if (f.g === 'saguaro') { // a column with two up-turned arms
      const H = Math.max(9, Math.min(15, 8 + rp));
      const path = () => { ctx.beginPath(); ctx.moveTo(p.x, p.y + H * 0.5); ctx.lineTo(p.x, p.y - H * 0.55); ctx.moveTo(p.x, p.y + H * 0.05); ctx.lineTo(p.x - H * 0.32, p.y + H * 0.05); ctx.lineTo(p.x - H * 0.32, p.y - H * 0.28); ctx.moveTo(p.x, p.y - H * 0.1); ctx.lineTo(p.x + H * 0.32, p.y - H * 0.1); ctx.lineTo(p.x + H * 0.32, p.y - H * 0.38); ctx.stroke(); };
      ctx.lineCap = 'round'; ctx.strokeStyle = theme.bg; ctx.lineWidth = 5; path(); ctx.strokeStyle = G.saguaro; ctx.lineWidth = 2.6; path(); ctx.lineCap = 'butt';
    } else if (f.g === 'snag') {
      const H = 10; ctx.lineCap = 'round'; ctx.strokeStyle = theme.bg; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(p.x, p.y + H * 0.5); ctx.lineTo(p.x, p.y - H * 0.5); ctx.moveTo(p.x, p.y - H * 0.1); ctx.lineTo(p.x + H * 0.4, p.y - H * 0.5); ctx.stroke();
      ctx.strokeStyle = G.snag; ctx.lineWidth = 2; ctx.stroke(); ctx.lineCap = 'butt';
    } else if (f.g === 'rock') {
      const R = Math.max(2.5, rp * 0.9);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) { const h = Math.sin(f.x * 12.9898 + f.y * 78.233 + i * 3.1) * 43758.5453, jr = R * (0.72 + 0.28 * (h - Math.floor(h))), a = (i / 6) * 6.2832 + 0.4; ctx[i ? 'lineTo' : 'moveTo'](p.x + jr * Math.cos(a), p.y + jr * Math.sin(a)); }
      ctx.closePath(); ctx.fillStyle = G.rock; ctx.fill(); ctx.strokeStyle = theme.bg; ctx.lineWidth = 1; ctx.stroke();
    }
  }
  function drawDesertGud(d) {
    const gud = d?.gud;
    if (!gud || !gud.data) return;
    const tnow = simNow();
    if (!gudCanvas || gudCanvas.width !== gud.nx || gudCanvas.height !== gud.ny) { gudCanvas = document.createElement('canvas'); gudCanvas.width = gud.nx; gudCanvas.height = gud.ny; gudAt = -1; }
    if (tnow !== gudAt) {
      const g2 = gudCanvas.getContext('2d'), img = g2.createImageData(gud.nx, gud.ny);
      gudBox = DM.gudImage(gud, img.data, 255);
      g2.putImageData(img, 0, 0); gudAt = tnow;
    }
    if (!gudBox) return;
    const a = worldToScreen(view, gudBox.x0, gudBox.y1), b = worldToScreen(view, gudBox.x1, gudBox.y0);
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 0.6; ctx.drawImage(gudCanvas, a.x, a.y, b.x - a.x, b.y - a.y); ctx.restore();
  }
  function drawDesert() {
    if (!ARID) return;
    const d = sources.getDesert?.();
    if (!d) return;
    ctx.setLineDash([]);
    if (des.gud) drawDesertGud(d);
    if (!des.signals) return;
    const now = simNow();
    for (const m of DM.ambushMarks(d)) { // ambush sites: a ring in the state colour, a dot at the centre
      const p = worldToScreen(view, m.x, m.y);
      if (p.x < -30 || p.y < -30 || p.x > view.w + 30 || p.y > view.h + 30) continue;
      const r = Math.max(7, 2.4 / view.mpp), c = m.rgb.join(',');
      ctx.strokeStyle = theme.bg; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.stroke();
      ctx.strokeStyle = `rgb(${c})`; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.stroke();
      ctx.fillStyle = `rgb(${c})`; ctx.beginPath(); ctx.arc(p.x, p.y, 2.6, 0, 6.2832); ctx.fill();
    }
    for (const dr of DM.liveDrums(d, now)) { // drum ripples
      const p = worldToScreen(view, dr.x, dr.y);
      for (const r of DM.rippleRings(dr.age, dr.rangeM)) {
        const rp = Math.max(4, r.r / view.mpp);
        if (p.x + rp < 0 || p.y + rp < 0 || p.x - rp > view.w || p.y - rp > view.h) continue;
        ctx.strokeStyle = `rgba(255,176,40,${r.alpha.toFixed(2)})`; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(p.x, p.y, rp, 0, 6.2832); ctx.stroke();
        ctx.strokeStyle = `rgba(70,40,0,${(r.alpha * 0.6).toFixed(2)})`; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(p.x, p.y, rp + 1.6, 0, 6.2832); ctx.stroke();
      }
    }
    for (const f of DM.liveFlags(d)) { // tail flags: a pennant above the animal, orange-red when the tail is heated
      const p = worldToScreen(view, f.x, f.y);
      if (p.x < -20 || p.y < -30 || p.x > view.w + 20 || p.y > view.h + 20) continue;
      const c = (f.ir ? DM.SIGNAL_RGB.flagIr : DM.SIGNAL_RGB.flag).join(',');
      ctx.beginPath(); ctx.moveTo(p.x, p.y - 4); ctx.lineTo(p.x, p.y - 17); ctx.lineTo(p.x + 9, p.y - 13); ctx.lineTo(p.x, p.y - 9); ctx.closePath();
      ctx.fillStyle = `rgb(${c})`; ctx.fill(); ctx.strokeStyle = theme.bg; ctx.lineWidth = 1.2; ctx.stroke();
    }
  }
  // ----- Mangrove delta (src/mangrove/map.js): glyphs, the tide line, colony outlines, escape-stage marks, overhead passes and the fear grid -----
  const mgv = { tide: true, colonies: true, stages: true, passes: true, fear: false };
  let mgWaterGrid = null, mgWaterCanvas = null, mgWaterImg = null, mgWaterBox = null, mgWaterTide = NaN; // cached elevation grid and its water-tint canvas
  let mgGrid = null, mgLine = null, mgLineTide = NaN, fearCanvas = null, fearAt = -1, fearBox = null;
  function drawMangroveGlyph(f, p, rp) {
    const G = MM.GLYPH;
    if (f.g === 'burrow') { const r = Math.max(1.3, rp); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = G.burrow; ctx.fill(); if (r > 3) { ctx.strokeStyle = G.burrowRing; ctx.lineWidth = 1; ctx.stroke(); } }
    else if (f.g === 'tangle') { const r = Math.max(3, rp); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = G.tangleFill; ctx.fill(); ctx.strokeStyle = G.tangle; ctx.lineWidth = 1.2; ctx.stroke(); for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(a) * r * 1.2, p.y + Math.sin(a) * r * 1.2); ctx.stroke(); } }
    else if (f.g === 'trunk') { const r = Math.max(2.2, rp); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = G.trunk; ctx.fill(); ctx.strokeStyle = theme.bg; ctx.lineWidth = 1; ctx.stroke(); }
    else if (f.g === 'perch') { ctx.beginPath(); ctx.moveTo(p.x - 5, p.y + 3); ctx.lineTo(p.x + 5, p.y - 3); ctx.lineWidth = 3.4; ctx.strokeStyle = theme.bg; ctx.stroke(); ctx.lineWidth = 1.8; ctx.strokeStyle = G.perch; ctx.stroke(); ctx.strokeStyle = G.perchInk; ctx.lineWidth = 0.7; ctx.stroke(); }
  }
  function drawMangroveFear(mg) {
    const fear = mg?.fear;
    if (!fear || !fear.data) return;
    const tnow = simNow();
    if (!fearCanvas || fearCanvas.width !== fear.nx || fearCanvas.height !== fear.ny) { fearCanvas = document.createElement('canvas'); fearCanvas.width = fear.nx; fearCanvas.height = fear.ny; fearAt = -1; }
    if (tnow !== fearAt) { const g2 = fearCanvas.getContext('2d'), img = g2.createImageData(fear.nx, fear.ny); fearBox = MM.fearImage(fear, img.data, 255); g2.putImageData(img, 0, 0); fearAt = tnow; }
    if (!fearBox) return;
    const a = worldToScreen(view, fearBox.x0, fearBox.y1), b = worldToScreen(view, fearBox.x1, fearBox.y0);
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 0.65; ctx.drawImage(fearCanvas, a.x, a.y, b.x - a.x, b.y - a.y); ctx.restore();
  }
  function drawMangrove() {
    if (!TIDAL) return;
    const mg = sources.getMangrove?.();
    ctx.setLineDash([]);
    if (mgv.fear && mg) drawMangroveFear(mg);
    if (mgv.tide && mg && Number.isFinite(mg.tideM) && mode !== 'CHM') { // water tint under the tide line: every point below the tide, from a cached 5 m elevation grid (built once), redrawn only when the tide has moved 5 cm
      if (!mgWaterGrid) { mgWaterGrid = MM.elevGrid(mgElevAt, { step: MM.WATER_TINT.STEP_M }); mgWaterCanvas = document.createElement('canvas'); mgWaterCanvas.width = mgWaterGrid.nx; mgWaterCanvas.height = mgWaterGrid.ny; mgWaterImg = mgWaterCanvas.getContext('2d').createImageData(mgWaterGrid.nx, mgWaterGrid.ny); mgWaterBox = MM.gridBox(mgWaterGrid); }
      if (!(Math.abs(mg.tideM - mgWaterTide) <= MM.WATER_TINT.REDRAW_M)) { MM.waterImage(mgWaterGrid, mg.tideM, mgWaterImg.data); mgWaterCanvas.getContext('2d').putImageData(mgWaterImg, 0, 0); mgWaterTide = mg.tideM; }
      const wa = worldToScreen(view, mgWaterBox.x0, mgWaterBox.y1), wb = worldToScreen(view, mgWaterBox.x1, mgWaterBox.y0);
      ctx.save(); ctx.imageSmoothingEnabled = true; ctx.drawImage(mgWaterCanvas, wa.x, wa.y, wb.x - wa.x, wb.y - wa.y); ctx.restore();
    }
    if (mgv.tide && mg && Number.isFinite(mg.tideM)) { // the waterline: the contour of the ground at the tide height, redrawn when the tide has moved 2 cm
      if (!mgGrid) mgGrid = MM.elevGrid(mgElevAt);
      if (!mgLine || Math.abs(mg.tideM - mgLineTide) > 0.02) { mgLine = MM.contourSegments(mgGrid, mg.tideM); mgLineTide = mg.tideM; }
      ctx.lineCap = 'round';
      for (const pass of [[MM.TIDE_LINE.halo, MM.TIDE_LINE.width + 2.4], [`rgb(${MM.TIDE_LINE.rgb.join(',')})`, MM.TIDE_LINE.width]]) {
        ctx.strokeStyle = pass[0]; ctx.lineWidth = pass[1]; ctx.beginPath();
        for (const sg of mgLine) { const a = worldToScreen(view, sg[0], sg[1]), b = worldToScreen(view, sg[2], sg[3]); if ((a.x < -20 && b.x < -20) || (a.y < -20 && b.y < -20) || (a.x > view.w + 20 && b.x > view.w + 20) || (a.y > view.h + 20 && b.y > view.h + 20)) continue; ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
    }
    if (mgv.colonies) {
      for (const c of MM.colonyMarks(mgColonies(), mgBurrows(), mg)) {
        const p = worldToScreen(view, c.cx, c.cy), rp = c.r / view.mpp;
        if (p.x + rp < 0 || p.y + rp < 0 || p.x - rp > view.w || p.y - rp > view.h) continue;
        ctx.setLineDash([7, 5]); ctx.strokeStyle = theme.bg; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.arc(p.x, p.y, rp, 0, 6.2832); ctx.stroke();
        ctx.strokeStyle = `rgb(${MM.COLONY_RGB.join(',')})`; ctx.lineWidth = 1.6; ctx.stroke(); ctx.setLineDash([]);
        if (rp > 30) { ctx.fillStyle = theme.fg; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`${c.id}: ${c.burrows} burrows${c.crabs ? `, ${c.down}/${c.crabs} down` : ''}`, p.x, p.y - rp - 5); ctx.textAlign = 'start'; }
      }
    }
    if (!mg) return;
    if (mgv.stages) {
      for (const m of MM.stageMarks(mg)) {
        const p = worldToScreen(view, m.x, m.y);
        if (p.x < -20 || p.y < -20 || p.x > view.w + 20 || p.y > view.h + 20) continue;
        const c = m.rgb.join(',');
        if (m.burrow && m.stage !== 'down') { const b = worldToScreen(view, m.burrow.x, m.burrow.y); ctx.strokeStyle = `rgba(${c},0.7)`; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
        const r = m.stage === 'down' ? 3 : 4.2;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = `rgb(${c})`; ctx.fill(); ctx.strokeStyle = theme.bg; ctx.lineWidth = 1.4; ctx.stroke();
        if (m.stage === 'mouth') { ctx.strokeStyle = `rgb(${c})`; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(p.x, p.y, r + 3, 0, 6.2832); ctx.stroke(); }
      }
    }
    if (mgv.passes) {
      for (const q of MM.passMarks(mg, simNow())) {
        const p = worldToScreen(view, q.x, q.y), t = worldToScreen(view, q.tx, q.ty);
        if (p.x < -60 || p.y < -60 || p.x > view.w + 60 || p.y > view.h + 60) continue;
        const c = q.rgb.join(',');
        ctx.globalAlpha = q.alpha;
        ctx.strokeStyle = theme.bg; ctx.lineWidth = 4.2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + (t.x - p.x) * 0.8, p.y + (t.y - p.y) * 0.8); ctx.stroke();
        ctx.strokeStyle = `rgb(${c})`; ctx.lineWidth = 2.2; ctx.stroke();
        ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, 6.2832); ctx.fillStyle = `rgb(${c})`; ctx.fill(); ctx.strokeStyle = theme.bg; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = 'bold 10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(q.label, p.x, p.y + 0.5); ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
        ctx.globalAlpha = 1;
      }
    }
  }
  // ----- Top End savanna (src/topend/map.js): the burn raster, the glowing front, smoke plume outlines, firehawk stick arrows and feature glyphs -----
  const tev = { burn: true, front: true, smoke: true, sticks: true };
  let burnCanvas = null, burnImg = null, burnBox = null, burnAt = -1e9, burnT = NaN;
  function drawTopendGlyph(f, p, rp) {
    const G = TM.GLYPH;
    if (f.g === 'mound') { const r = Math.max(2, rp); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = G.mound; ctx.fill(); ctx.strokeStyle = G.mountRing; ctx.lineWidth = 1; ctx.stroke(); }
    else if (f.g === 'burrow') { const r = Math.max(1.3, rp); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = G.burrow; ctx.fill(); if (r > 3) { ctx.strokeStyle = G.burrowRing; ctx.lineWidth = 1; ctx.stroke(); } }
    else if (f.g === 'crack') { ctx.beginPath(); ctx.moveTo(p.x - 4, p.y + 2); ctx.lineTo(p.x + 4, p.y - 2); ctx.strokeStyle = G.crack; ctx.lineWidth = 2; ctx.stroke(); }
    else if (f.g === 'boulder') { const r = Math.max(2, rp); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = G.boulder; ctx.fill(); ctx.strokeStyle = theme.bg; ctx.lineWidth = 1; ctx.stroke(); }
    else if (f.g === 'tree') { const r = Math.max(2.5, rp); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = G.tree; ctx.fill(); ctx.strokeStyle = G.treeRing; ctx.lineWidth = 1; ctx.stroke(); }
  }
  function drawTopend() {
    if (!PYRIC) return;
    let te = null;
    try { te = sources.getTopend?.() || null; } catch (_) { te = null; }
    if (!te) return;
    ctx.setLineDash([]);
    if (tev.burn && te.fire && mode !== 'CHM') { // the burn raster: re-made at most four times a second, nearest-filtered so the 10 m cells show
      const f = te.fire;
      if (!burnCanvas || burnCanvas.width !== f.nx || burnCanvas.height !== f.ny) { burnCanvas = document.createElement('canvas'); burnCanvas.width = f.nx; burnCanvas.height = f.ny; burnImg = burnCanvas.getContext('2d').createImageData(f.nx, f.ny); burnAt = -1e9; }
      const nowMs = performance.now();
      if ((te.t !== burnT && nowMs - burnAt > 250) || !burnBox) { burnBox = TM.burnImage(f, burnImg.data); burnCanvas.getContext('2d').putImageData(burnImg, 0, 0); burnAt = nowMs; burnT = te.t; }
      if (burnBox) {
        const a = worldToScreen(view, burnBox.x0, burnBox.y1), b = worldToScreen(view, burnBox.x1, burnBox.y0);
        ctx.save(); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 0.92; ctx.drawImage(burnCanvas, a.x, a.y, b.x - a.x, b.y - a.y); ctx.restore();
      }
    }
    if (tev.smoke) {
      for (const q of TM.plumeOutlines(te)) {
        const p = worldToScreen(view, q.x, q.y), rx = q.rx / view.mpp, ry = q.ry / view.mpp;
        if (p.x + rx < 0 || p.y + rx < 0 || p.x - rx > view.w || p.y - rx > view.h) continue;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, Math.max(2, rx), Math.max(2, ry), -q.ang, 0, 6.2832);
        ctx.fillStyle = `rgba(120,120,126,${0.12 * q.alpha})`; ctx.fill(); ctx.setLineDash([5, 4]); ctx.strokeStyle = `rgba(70,70,76,${q.alpha})`; ctx.lineWidth = 1.4; ctx.stroke(); ctx.setLineDash([]);
      }
    }
    if (tev.front) {
      const r = Math.max(1.6, Math.min(5, TM.FRONT.dotM / view.mpp));
      for (const pt of TM.frontPoints(te)) {
        const p = worldToScreen(view, pt.x, pt.y);
        if (p.x < -6 || p.y < -6 || p.x > view.w + 6 || p.y > view.h + 6) continue;
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 1, 0, 6.2832); ctx.fillStyle = TM.FRONT.halo; ctx.fill();
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = `rgb(${TM.FRONT.rgb.join(',')})`; ctx.fill();
      }
    }
    if (tev.sticks) {
      for (const a of TM.stickArrows(te, te.t)) {
        const p = worldToScreen(view, a.x0, a.y0), q = worldToScreen(view, a.x1, a.y1), ang = Math.atan2(q.y - p.y, q.x - p.x);
        ctx.globalAlpha = a.alpha; ctx.strokeStyle = theme.bg; ctx.lineWidth = 4.2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
        ctx.strokeStyle = `rgb(${TM.STICK.rgb.join(',')})`; ctx.lineWidth = 2.2; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - 9 * Math.cos(ang - 0.4), q.y - 9 * Math.sin(ang - 0.4)); ctx.lineTo(q.x - 9 * Math.cos(ang + 0.4), q.y - 9 * Math.sin(ang + 0.4)); ctx.closePath(); ctx.fillStyle = `rgb(${TM.STICK.rgb.join(',')})`; ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }
  function drawGlyphs() {
    if (!sources.getFeatures) return;
    if (!buckets) buildBuckets();
    // The culled list depends only on the view object (always replaced, never mutated) and the bucket set: reuse it while both are the same.
    let vis, mounds = 0;
    if (visCache && visCache.view === view && visCache.buckets === buckets) { vis = visCache.vis; mounds = visCache.mounds; }
    else {
    const tl = screenToWorld(view, -8, -8), br = screenToWorld(view, view.w + 8, view.h + 8);
    const bx0 = Math.floor((tl.x - FRAME_MIN) / BUCKET), bx1 = Math.floor((br.x - FRAME_MIN) / BUCKET);
    const by0 = Math.floor((br.y - FRAME_MIN) / BUCKET), by1 = Math.floor((tl.y - FRAME_MIN) / BUCKET);
    vis = [];
    for (let by = by0; by <= by1; by++) {
      for (let bx = bx0; bx <= bx1; bx++) {
        const a = buckets.get(bx + ',' + by);
        if (!a) continue;
        for (const f of a) {
          const rp = f.r / view.mpp;
          const want = ARBOREAL || NIVAL || RIVERINE || ARID || TIDAL || PYRIC || rp < GLYPH_MIN_PX || f.g === 'patch' || (f.g !== 'mound' && ringAt(f.x, f.y) === 4);
          if (!want) continue;
          if (f.g === 'mound') mounds++;
          vis.push(f);
        }
      }
    }
    visCache = { view, buckets, vis, mounds };
    }
    const skipMounds = mounds > MOUND_CAP;
    ctx.setLineDash([]);
    ctx.lineJoin = 'round';
    for (const f of vis) {
      if (f.g === 'mound' && skipMounds) continue;
      const p = worldToScreen(view, f.x, f.y);
      if (p.x < -8 || p.y < -8 || p.x > view.w + 8 || p.y > view.h + 8) continue;
      const rp = f.r / view.mpp;
      if (UNDERWATER) { drawReefGlyph(f, p, rp); continue; }
      if (ARBOREAL) { drawAmazonGlyph(f, p, rp); continue; }
      if (NIVAL) { drawArcticGlyph(f, p, rp); continue; }
      if (RIVERINE) { drawRiverGlyph(f, p, rp); continue; }
      if (ARID) { drawDesertGlyph(f, p, rp); continue; }
      if (TIDAL) { drawMangroveGlyph(f, p, rp); continue; }
      if (PYRIC) { drawTopendGlyph(f, p, rp); continue; }
      if (f.g === 'mound' && SAVANNA && SV.isTermiteKind(f.kind)) { // savanna: a red-earth termite mound, a filled red-brown dot
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2, rp), 0, 6.2832);
        ctx.fillStyle = SV.TERMITE.css; ctx.fill();
        ctx.strokeStyle = SV.TERMITE.cssEdge; ctx.lineWidth = 1; ctx.stroke();
      } else if (f.g === 'mound') {
        ctx.strokeStyle = theme.fg; ctx.lineWidth = 1; ctx.globalAlpha = 0.8;
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.5, rp), 0, 6.2832); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.g === 'rock') {
        const R = Math.max(3.5, rp);
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const h = Math.sin(f.x * 12.9898 + f.y * 78.233 + i * 3.1) * 43758.5453;
          const jr = R * (0.7 + 0.3 * (h - Math.floor(h)));
          const ang = (i / 6) * 6.2832 + 0.4;
          ctx[i ? 'lineTo' : 'moveTo'](p.x + jr * Math.cos(ang), p.y + jr * Math.sin(ang));
        }
        ctx.closePath();
        ctx.fillStyle = STONE; ctx.fill();
        ctx.strokeStyle = theme.bg; ctx.lineWidth = 1.2; ctx.stroke();
      } else {
        // snag: bare dead tree seen obliquely: leaning trunk, two asymmetric upward branches, and a perch
        // marker (small filled triangle) at the tip of the right-hand branch only.
        const H = Math.max(8, Math.min(15, 8 + rp));
        const bx = p.x, by = p.y + H * 0.6;
        const tx = p.x + H * 0.18, ty = p.y - H;
        const at = (u) => [bx + (tx - bx) * u, by + (ty - by) * u];
        const [m1x, m1y] = at(0.5), [m2x, m2y] = at(0.75);
        const l1 = [m1x - H * 0.42, m1y - H * 0.5]; // ~50 deg up-left
        const r1 = [m2x + H * 0.4, m2y - H * 0.3]; // ~37 deg up-right (perch branch)
        const path = () => {
          ctx.beginPath();
          ctx.moveTo(bx, by); ctx.lineTo(tx, ty);
          ctx.moveTo(m1x, m1y); ctx.lineTo(l1[0], l1[1]);
          ctx.moveTo(m2x, m2y); ctx.lineTo(r1[0], r1[1]);
          ctx.stroke();
        };
        ctx.lineCap = 'round';
        ctx.strokeStyle = theme.bg; ctx.lineWidth = 4.2; path();
        ctx.strokeStyle = SNAG_INK; ctx.lineWidth = 2; path();
        ctx.lineCap = 'butt';
        const q = 3.2;
        ctx.beginPath();
        ctx.moveTo(r1[0] + q, r1[1] - q * 0.3); ctx.lineTo(r1[0] - q * 0.4, r1[1] - q); ctx.lineTo(r1[0] - q * 0.4, r1[1] + q * 0.8);
        ctx.closePath();
        ctx.fillStyle = SNAG_INK; ctx.strokeStyle = theme.bg; ctx.lineWidth = 1.2; ctx.stroke(); ctx.fill();
      }
    }
  }

  // ----- grass overlay (ecosystem-dynamics what-if): sources.getVegetation() -> { x0, y0, x1, y1, w, h, cell, data 0..1 }, rebuilt at most every GRASS_REFRESH_MS -----
  const GRASS_REFRESH_MS = 500, GRASS_ALPHA = 0.5; // illustrative
  let grassCache = { canvas: null, at: -Infinity, w: 0, h: 0 };
  const grassTmp = [0, 0, 0];
  function drawGrass() {
    if (!grassOn) return;
    const gv = sources.getVegetation?.();
    if (!gv || !gv.data || !(gv.w > 0) || !(gv.h > 0)) return;
    const nowMs = performance.now();
    if (!grassCache.canvas || grassCache.w !== gv.w || grassCache.h !== gv.h || nowMs - grassCache.at >= GRASS_REFRESH_MS) {
      if (!grassCache.canvas || grassCache.w !== gv.w || grassCache.h !== gv.h) {
        grassCache.canvas = document.createElement('canvas'); grassCache.canvas.width = gv.w; grassCache.canvas.height = gv.h;
        grassCache.img = new ImageData(gv.w, gv.h);
      }
      const d = grassCache.img.data;
      for (let j = 0; j < gv.h; j++) {
        const jj = gv.h - 1 - j; // data row 0 is at y0 (south); image row 0 is north
        for (let i = 0; i < gv.w; i++) {
          const v = gv.data[j * gv.w + i], k = (jj * gv.w + i) * 4;
          if (!(v > 0)) { d[k + 3] = 0; continue; } // 0 = water / not grass land
          grassRGB(v, grassTmp);
          d[k] = grassTmp[0]; d[k + 1] = grassTmp[1]; d[k + 2] = grassTmp[2]; d[k + 3] = Math.round(255 * GRASS_ALPHA);
        }
      }
      grassCache.canvas.getContext('2d').putImageData(grassCache.img, 0, 0);
      grassCache.w = gv.w; grassCache.h = gv.h; grassCache.at = nowMs;
    }
    const a = worldToScreen(view, gv.x0, gv.y1), z = worldToScreen(view, gv.x1, gv.y0);
    ctx.imageSmoothingEnabled = gv.cell / view.mpp <= 1;
    ctx.drawImage(grassCache.canvas, a.x, a.y, z.x - a.x, z.y - a.y);
  }

  // ----- risk-field overlay -----
  const RISK_ALPHA = 0.6; // peak overlay opacity at value 1, illustrative
  let riskCache = { field: null, canvas: null };
  function drawRisk() {
    const rf = sources.getRiskField?.();
    if (!rf || !rf.data || !(rf.w > 0) || !(rf.h > 0)) return;
    if (riskCache.field !== rf) {
      const c = document.createElement('canvas');
      c.width = rf.w; c.height = rf.h;
      const img = new ImageData(rf.w, rf.h);
      const d = img.data;
      const [R, G, B] = FEAR_RGB.split(',').map(Number);
      for (let j = 0; j < rf.h; j++) {
        const jj = rf.h - 1 - j; // data row 0 is at y0 (south); image row 0 is north
        for (let i = 0; i < rf.w; i++) {
          const v = rf.data[j * rf.w + i];
          const k = (jj * rf.w + i) * 4;
          d[k] = R; d[k + 1] = G; d[k + 2] = B;
          d[k + 3] = Math.round(255 * RISK_ALPHA * (v > 0 ? (v < 1 ? v : 1) : 0));
        }
      }
      c.getContext('2d').putImageData(img, 0, 0);
      riskCache = { field: rf, canvas: c };
    }
    const a = worldToScreen(view, rf.x0, rf.y1), z = worldToScreen(view, rf.x1, rf.y0);
    ctx.imageSmoothingEnabled = rf.cell / view.mpp <= 1;
    ctx.drawImage(riskCache.canvas, a.x, a.y, z.x - a.x, z.y - a.y);
  }

  // Fear gauge around a marker (the 3-D view draws the same one on the ground): a soft halo, a ring that fills clockwise from north with
  // F, ticks at the alert and flee levels, and an outward pulse once F is past the flee level. Colour from fearRGB (amber -> red).
  function fearGlow(x, y, r, F, tms) {
    const col = fearRGB(F).join(',');
    if (F > 0.02) {
      const gr = r + 5 + 20 * F;
      const g = ctx.createRadialGradient(x, y, r * 0.6, x, y, gr);
      g.addColorStop(0, `rgba(${col},${(0.5 * F).toFixed(3)})`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, gr, 0, 6.2832); ctx.fill();
    }
    const gr = r + 5, top = -Math.PI / 2;
    ctx.setLineDash([]);
    ctx.lineWidth = 4.5; ctx.strokeStyle = theme.bg; ctx.globalAlpha = 0.7; // contrast backing for the track and the fill
    ctx.beginPath(); ctx.arc(x, y, gr, 0, 6.2832); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 2.5; ctx.strokeStyle = `rgba(${col},0.28)`;
    ctx.beginPath(); ctx.arc(x, y, gr, 0, 6.2832); ctx.stroke();
    if (F > 0.005) { ctx.strokeStyle = `rgb(${col})`; ctx.beginPath(); ctx.arc(x, y, gr, top, top + 6.2832 * Math.min(1, F)); ctx.stroke(); }
    ctx.lineWidth = 1.5; ctx.strokeStyle = theme.fg;
    for (const t of [FEAR_BANDS.ALERT, FEAR_BANDS.FLEE]) {
      const an = top + 6.2832 * t, c = Math.cos(an), s = Math.sin(an);
      ctx.beginPath(); ctx.moveTo(x + c * (gr - 3), y + s * (gr - 3)); ctx.lineTo(x + c * (gr + 3), y + s * (gr + 3)); ctx.stroke();
    }
    if (F >= FEAR_BANDS.FLEE && !reduced()) {
      const ph = ((tms / 1000) * (0.6 + 0.9 * F)) % 1;
      const pr = gr + 3 + (14 + 20 * F) * ph;
      ctx.strokeStyle = `rgba(${col},${(1 - ph).toFixed(3)})`;
      ctx.lineWidth = 1.5 + 1.5 * F;
      ctx.beginPath(); ctx.arc(x, y, pr, 0, 6.2832); ctx.stroke();
    }
  }

  function radiusFor(a) {
    const sp = sources.getSpecies?.(a.speciesId);
    const m = sp && sp.massKg > 0 ? sp.massKg : 1;
    return Math.min(14, Math.max(3, 2.5 * Math.cbrt(m)));
  }

  function simNow() {
    if (opts.getTime) return opts.getTime();
    return performance.now() / 1000;
  }

  // Smell puffs (reef): sources.getPlume?.() -> [{ x, y, r, pot }], drawn as faint green-yellow discs that fade with potency; they drift with the current.
  function drawPlume() {
    const puffs = sources.getPlume?.();
    if (!puffs || !puffs.length) return;
    const [R, G, B] = RS.PLUME_RGB;
    for (const q of puffs) {
      const p = worldToScreen(view, q.x, q.y);
      const rp = Math.max(2, (q.r || 3) / view.mpp);
      if (p.x + rp < 0 || p.y + rp < 0 || p.x - rp > view.w || p.y - rp > view.h) continue;
      const a = 0.08 + 0.22 * Math.min(1, Math.max(0, q.pot ?? 0.5));
      ctx.fillStyle = `rgba(${R},${G},${B},${a.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, rp, 0, 6.2832); ctx.fill();
    }
  }

  function drawCalls() {
    const calls = sources.getCalls?.() || [];
    if (!calls.length) return;
    const t = simNow();
    ctx.setLineDash([]);
    for (const c of calls) {
      if (ARID && (c.channel === 'seismic' || c.channel === 'flag')) continue; // desert: drums and tail flags are drawn as ripples and markers (drawDesert), not as airborne call rings
      const maxR = opts.maxRange?.(c) ?? 600;
      const rm = SOUND_SPEED * (t - c.t);
      if (rm < 0 || rm > maxR) continue;
      const p = worldToScreen(view, c.x, c.y);
      const rp = rm / view.mpp;
      if (p.x + rp < 0 || p.y + rp < 0 || p.x - rp > view.w || p.y - rp > view.h) continue;
      ctx.globalAlpha = 0.85 * (1 - rm / maxR);
      ctx.strokeStyle = theme.fg;
      ctx.lineWidth = c.type === 'ALARM' ? 2.4 : 1.4;
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.5, rp), 0, 6.2832); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Alarm links: an arc from the caller to each listener it alarmed, drawn once the sound front (343 m/s) has reached the listener and fading
  // over LINK.FADE_S. Colour from the fear ramp by the rise dF, width by dF, arrowhead at the listener. Relay chains read as a sequence in time.
  function drawLinks() {
    const ring = linksOn ? sources.getLinks?.() : null;
    if (!ring || !ring.size) return;
    const now = simNow(), calm = reduced();
    let any = false;
    for (let i = 0; i < ring.size; i++) {
      const l = ring.at(i);
      if (linkPhase(l, now, calm, linkPh).visible) { any = true; break; }
    }
    if (!any) return;
    linkPos.clear();
    for (const a of sources.getAnimals() || []) linkPos.set(a.id, a);
    ctx.setLineDash([]); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = 0; i < ring.size; i++) {
      const l = ring.at(i);
      const ph = linkPhase(l, now, calm, linkPh);
      if (!ph.visible) continue;
      const A = l.fromXY || linkPos.get(l.from), B = linkPos.get(l.to); // a smell link (reef) starts at the puff centre, not an animal
      if (!A || !B) continue;
      ctx.setLineDash(l.fromXY ? [4, 4] : []);
      const p = worldToScreen(view, A.x, A.y), q = worldToScreen(view, B.x, B.y);
      if ((p.x < -50 && q.x < -50) || (p.y < -50 && q.y < -50) || (p.x > view.w + 50 && q.x > view.w + 50) || (p.y > view.h + 50 && q.y > view.h + 50)) continue;
      const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const cx = (p.x + q.x) / 2 - (dy / len) * len * LINK.BULGE, cy = (p.y + q.y) / 2 + (dx / len) * len * LINK.BULGE; // control point, same side for every link
      const g = ph.grow, N = Math.max(4, Math.min(16, Math.ceil(len / 24)));
      const col = fearRGB(ph.tone).join(',');
      const bez = (u, k) => { const m = 1 - u; return k ? m * m * p.y + 2 * m * u * cy + u * u * q.y : m * m * p.x + 2 * m * u * cx + u * u * q.x; };
      for (let pass = 0; pass < 2; pass++) { // a thin backing line first, for contrast on any terrain colour
        ctx.globalAlpha = (pass ? 0.9 : 0.5) * ph.alpha;
        ctx.strokeStyle = pass ? `rgb(${col})` : theme.bg;
        ctx.lineWidth = ph.width + (pass ? 0 : 2);
        ctx.beginPath(); ctx.moveTo(p.x, p.y);
        for (let k = 1; k <= N; k++) { const u = (k / N) * g; ctx.lineTo(bez(u, 0), bez(u, 1)); }
        ctx.stroke();
      }
      const hx = bez(g, 0), hy = bez(g, 1), ux = bez(Math.min(1, g + 0.02), 0) - bez(Math.max(0, g - 0.02), 0), uy = bez(Math.min(1, g + 0.02), 1) - bez(Math.max(0, g - 0.02), 1);
      const ul = Math.hypot(ux, uy) || 1, ax = ux / ul, ay = uy / ul, aw = LINK.ARROW_PX * (0.7 + 0.15 * ph.width);
      ctx.globalAlpha = ph.alpha;
      ctx.fillStyle = `rgb(${col})`; ctx.strokeStyle = theme.bg; ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx - ax * aw - ay * aw * 0.45, hy - ay * aw + ax * aw * 0.45);
      ctx.lineTo(hx - ax * aw + ay * aw * 0.45, hy - ay * aw - ax * aw * 0.45);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'butt';
  }

  // Hunts and kills (ecology, optional sources): dashed line hunter -> prey (solid while chasing), x at each carcass.
  function drawHunts() {
    const hunts = sources.getHunts?.() || [];
    const kills = sources.getKills?.() || [];
    if (!hunts.length && !kills.length) return;
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = 0.95;
    for (const h of hunts) {
      const p = worldToScreen(view, h.x0, h.y0), q = worldToScreen(view, h.x1, h.y1);
      ctx.lineWidth = h.chase ? 3 : 2;
      ctx.setLineDash(h.chase ? [] : [7, 5]);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.lineWidth = 2;
    for (const k of kills) {
      const p = worldToScreen(view, k.x, k.y);
      if (p.x < -20 || p.y < -20 || p.x > view.w + 20 || p.y > view.h + 20) continue;
      ctx.beginPath(); ctx.moveTo(p.x - 5, p.y - 5); ctx.lineTo(p.x + 5, p.y + 5); ctx.moveTo(p.x + 5, p.y - 5); ctx.lineTo(p.x - 5, p.y + 5); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawEntities(tms) {
    drawHunts();
    const animals = sources.getAnimals() || [];
    for (const a of animals) {
      if (NIVAL && a.away) continue; // arctic: a migrant not yet arrived is parked off-stage, not drawn
      const p = worldToScreen(view, a.x, a.y);
      if (p.x < -60 || p.y < -60 || p.x > view.w + 60 || p.y > view.h + 60) continue;
      const r = radiusFor(a);
      if (NIVAL && a.sub) { // arctic: under the snow (a lemming, or an ermine on a tunnel hunt): a faint hollow dashed ring, hidden
        ctx.globalAlpha = 0.45; ctx.strokeStyle = theme.fg; ctx.lineWidth = 1; ctx.setLineDash([2, 2.5]);
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.stroke();
        ctx.setLineDash([]); ctx.globalAlpha = 1;
        if (a.id === followId || a.id === selectedId) { ctx.strokeStyle = theme.accent; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, r + 10, 0, 6.2832); ctx.stroke(); }
        continue;
      }
      const F = Math.min(1, Math.max(0, sources.getFear(a.id) || 0));
      if (F > 0.02 || a.id === selectedId) fearGlow(p.x, p.y, r, F, tms);
      const st = STRATUM_STYLE[sources.getSpecies?.(a.speciesId)?.stratum] || STRATUM_STYLE.GROUND;
      const cue = stateCue(a.state);
      const ink = cue === 'faint' ? 0.4 : 1; // a hidden animal's marker is faint
      ctx.fillStyle = theme.bg;
      ctx.globalAlpha = 0.55 * ink;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fill();
      ctx.globalAlpha = ink;
      ctx.strokeStyle = theme.fg;
      ctx.lineWidth = st.w;
      ctx.setLineDash(st.dash);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.stroke();
      if (st.double) { ctx.setLineDash([]); ctx.beginPath(); ctx.arc(p.x, p.y, r + 3, 0, 6.2832); ctx.stroke(); }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      const acue = NIVAL && !cue ? AR.arcticCue(a.state) : null;
      if (acue) { // arctic hunter states (arctic/map.js arcticCue): listen, stalk, plunge, dig, tunnel hunt
        ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.strokeStyle = theme.fg; ctx.fillStyle = theme.fg;
        ctx.beginPath();
        if (acue === 'ears') { // two arcs either side: listening
          ctx.arc(p.x, p.y, r + 3, -0.7, 0.7); ctx.moveTo(p.x - (r + 3) * Math.cos(0.7), p.y - (r + 3) * Math.sin(0.7));
          ctx.arc(p.x, p.y, r + 3, Math.PI - 0.7, Math.PI + 0.7);
        } else if (acue === 'chevron') { // a double chevron along the heading: stalking
          const hd = Number.isFinite(a.hd) ? a.hd : 0, q = worldToScreen(view, a.x + Math.cos(hd), a.y + Math.sin(hd));
          const ux = q.x - p.x, uy = q.y - p.y, ul = Math.hypot(ux, uy) || 1, cx = ux / ul, cy = uy / ul;
          for (const off of [r + 3, r + 8]) { const tx = p.x + cx * off, ty = p.y + cy * off; ctx.moveTo(tx - cx * 3 - cy * 3, ty - cy * 3 + cx * 3); ctx.lineTo(tx, ty); ctx.lineTo(tx - cx * 3 + cy * 3, ty - cy * 3 - cx * 3); }
        } else if (acue === 'plunge') { // radiating lines: the pounce
          for (let i = 0; i < 8; i++) { const an = (i / 8) * 6.2832; ctx.moveTo(p.x + Math.cos(an) * (r + 2), p.y + Math.sin(an) * (r + 2)); ctx.lineTo(p.x + Math.cos(an) * (r + 7), p.y + Math.sin(an) * (r + 7)); }
        } else if (acue === 'dig') { // three short strokes below: digging
          for (const dx of [-4, 0, 4]) { ctx.moveTo(p.x + dx, p.y + r + 2); ctx.lineTo(p.x + dx * 1.4, p.y + r + 8); }
        } else { // strike: a cross
          const h = Math.max(2.5, r * 0.7);
          ctx.moveTo(p.x - h, p.y); ctx.lineTo(p.x + h, p.y); ctx.moveTo(p.x, p.y - h); ctx.lineTo(p.x, p.y + h);
        }
        ctx.stroke(); ctx.lineCap = 'butt';
      }
      if (cue && cue !== 'faint') { // state cue in the marker ink (stateCue)
        ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.fillStyle = theme.fg;
        ctx.beginPath();
        if (cue === 'arrow' && Number.isFinite(a.hd)) {
          const q = worldToScreen(view, a.x + Math.cos(a.hd), a.y + Math.sin(a.hd));
          const ux = q.x - p.x, uy = q.y - p.y, ul = Math.hypot(ux, uy) || 1, cx = ux / ul, cy = uy / ul;
          const tx = p.x + cx * (r + 9), ty = p.y + cy * (r + 9); // tip, outside the fear gauge
          ctx.moveTo(p.x + cx * r, p.y + cy * r); ctx.lineTo(tx, ty);
          ctx.moveTo(tx - cx * 4 - cy * 3, ty - cy * 4 + cx * 3); ctx.lineTo(tx, ty); ctx.lineTo(tx - cx * 4 + cy * 3, ty - cy * 4 - cx * 3);
          ctx.stroke();
        } else if (cue === 'bar') {
          const h = Math.max(2, r * 0.6);
          ctx.moveTo(p.x - h, p.y); ctx.lineTo(p.x + h, p.y); ctx.stroke();
        } else if (cue === 'caret') {
          const h = Math.max(2, r * 0.55);
          ctx.moveTo(p.x - h, p.y + h * 0.6); ctx.lineTo(p.x, p.y - h * 0.7); ctx.lineTo(p.x + h, p.y + h * 0.6); ctx.stroke();
        } else if (cue === 'dot') {
          ctx.arc(p.x, p.y, Math.max(1.2, r * 0.3), 0, 6.2832); ctx.fill();
        }
        ctx.lineCap = 'butt';
      }
      if (a.id === followId || a.id === selectedId) {
        ctx.strokeStyle = theme.accent; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 10, 0, 6.2832); ctx.stroke(); // outside the fear gauge at r + 5
      }
    }
  }

  const FONT = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
  function panel(x, y, w, h) {
    ctx.fillStyle = theme.panel;
    ctx.fillRect(x, y, w, h);
  }

  function drawScaleBar() {
    const len = niceLength(140 * view.mpp);
    const px = len / view.mpp;
    const x = 16, y = view.h - 20;
    const label = (len >= 1000 ? len / 1000 + ' km' : fmt(len) + ' m');
    panel(x - 8, y - 22, px + 16 + 4, 36);
    ctx.strokeStyle = theme.fg; ctx.lineWidth = 2; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x, y); ctx.lineTo(x + px, y); ctx.lineTo(x + px, y - 5); ctx.stroke();
    ctx.fillStyle = theme.fg; ctx.font = FONT; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.fillText(label, x, y - 9);
  }

  let legendCache = { mode: null, canvas: null, lo: 0, hi: 0 };
  function drawLegend() {
    const [lo, hi] = domains[mode];
    if (legendCache.mode !== mode || legendCache.lo !== lo || legendCache.hi !== hi) {
      const c = document.createElement('canvas'); c.width = 1; c.height = 128;
      const g = c.getContext('2d');
      for (let i = 0; i < 128; i++) { const [r, gg, b] = UNDERWATER && mode !== 'CHM' ? RS.depthRgb(-(lo + (1 - i / 127) * (hi - lo))) : colormap(1 - i / 127); g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`; g.fillRect(0, i, 1, 1); }
      legendCache = { mode, canvas: c, lo, hi };
    }
    // Bottom-left, stacked above the scale bar (panel top at view.h - 42), so the bottom-right minimap never covers it.
    const bw = 12;
    const bh = Math.max(48, Math.min(128, view.h - 42 - 8 - 34 - 56)); // leaves room for the readout at the top
    const panelBottom = view.h - 42 - 8;
    const py = panelBottom - 12 - bh - (mode === 'CHM' ? 22 : 0);
    const px = 24;
    panel(px - 16, py - 24, 92, bh + 24 + 12 + (mode === 'CHM' ? 22 : 0));
    ctx.fillStyle = theme.muted; ctx.font = FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(mode === 'DSM' ? (UNDERWATER ? 'Seabed, m' : 'DSM, m') : 'CHM, m', px, py - 8);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(legendCache.canvas, px, py, bw, bh);
    ctx.strokeStyle = theme.line; ctx.lineWidth = 1; ctx.strokeRect(px + 0.5, py + 0.5, bw, bh);
    ctx.fillStyle = theme.fg; ctx.textBaseline = 'middle';
    let ticks, pos, must = [];
    if (mode === 'CHM') {
      // real meter ticks at their non-uniform ramp positions; keep 0, the split and the max
      ticks = [0, 0.5, 1, CHM_SPLIT_M, 5, 10, 20, 40].filter((v) => v < hi - 1e-9);
      ticks.push(hi);
      must = [0, ticks.indexOf(CHM_SPLIT_M), ticks.length - 1].filter((i) => i >= 0);
      pos = (v) => chmNorm(v, domains.CHM);
    } else {
      ticks = niceTicks(lo, hi, 5);
      pos = (v) => (v - lo) / (hi - lo || 1);
    }
    const ys = ticks.map((v) => py + bh - pos(v) * bh);
    for (const ti of thinTicks(ys, TICK_MIN_PX, must)) {
      const v = ticks[ti], y = ys[ti];
      ctx.strokeStyle = theme.fg; ctx.beginPath(); ctx.moveTo(px + bw, y); ctx.lineTo(px + bw + 4, y); ctx.stroke();
      ctx.fillText(fmt(v), px + bw + 7, y);
    }
    if (mode === 'CHM') { ctx.fillStyle = theme.muted; ctx.textBaseline = 'alphabetic'; ctx.fillText('top clipped', px, py + bh + 24); }
  }

  function updateReadout() {
    if (!cursor) { readout = null; return; }
    const key = cursor.x + ',' + cursor.y + ',' + view.cx + ',' + view.cy + ',' + view.mpp;
    if (key === readoutKey) return;
    readoutKey = key;
    const w = screenToWorld(view, cursor.x, cursor.y);
    if (w.x < FRAME_MIN || w.x >= FRAME_MAX || w.y < FRAME_MIN || w.y >= FRAME_MAX) { readout = { out: true, x: w.x, y: w.y }; return; }
    const s = sources.sample(w.x, w.y);
    readout = { x: w.x, y: w.y, dtm: s.dtm, veg: s.veg, cover: COVER_NAMES[s.cover] || String(s.cover), ring: ringAt(w.x, w.y) };
  }
  function drawReadout() {
    updateReadout();
    if (!readout) return;
    const txt = readout.out
      ? `x ${readout.x.toFixed(0)}  y ${readout.y.toFixed(0)}  outside frame`
      : `x ${readout.x.toFixed(1)}  y ${readout.y.toFixed(1)}  DTM ${readout.dtm.toFixed(2)} m  veg ${readout.veg.toFixed(2)} m  ${readout.cover}  ring ${readout.ring}`;
    ctx.font = FONT;
    const w = ctx.measureText(txt).width + 16;
    panel(16, 16, w, 24);
    ctx.fillStyle = theme.fg; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, 24, 28);
  }

  function drawFocusRing() {
    let vis = focused;
    try { vis = focused && canvas.matches(':focus-visible'); } catch (_) { /* older engines */ }
    if (!vis) return;
    ctx.strokeStyle = theme.accent; ctx.lineWidth = 3; ctx.setLineDash([]);
    ctx.strokeRect(1.5, 1.5, view.w - 3, view.h - 3);
  }

  function drawMinimap() {
    if (!mctx) return;
    mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    mctx.fillStyle = theme.bg;
    mctx.fillRect(0, 0, MINI, MINI);
    if (miniCanvas) { mctx.imageSmoothingEnabled = true; mctx.drawImage(miniCanvas, 0, 0, MINI, MINI); }
    const k = MINI / FRAME_SIZE;
    const toM = (x, y) => [(x - FRAME_MIN) * k, (FRAME_MAX - y) * k];
    mctx.strokeStyle = theme.line; mctx.lineWidth = 1; mctx.setLineDash([2, 2]);
    for (let r = 0; r < RINGS - 1; r++) { // ring edges; the 500 m square is the original 1 km frame
      const h = (r + 1) * 100;
      const [x0, y0] = toM(-h, h);
      mctx.strokeRect(x0 + 0.5, y0 + 0.5, 2 * h * k, 2 * h * k);
    }
    mctx.setLineDash([]);
    const tl = screenToWorld(view, 0, 0), br = screenToWorld(view, view.w, view.h);
    const [ax, ay] = toM(tl.x, tl.y), [bx, by] = toM(br.x, br.y);
    mctx.strokeStyle = theme.accent; mctx.lineWidth = 2;
    mctx.strokeRect(ax, ay, bx - ax, by - ay);
    mctx.strokeStyle = theme.fg; mctx.lineWidth = 1;
    mctx.strokeRect(0.5, 0.5, MINI - 1, MINI - 1);
  }

  function notify() {
    const key = view.cx + ',' + view.cy + ',' + view.mpp;
    if (key === lastNotified) return;
    lastNotified = key;
    const v = { cx: view.cx, cy: view.cy, mpp: view.mpp };
    for (const cb of cbs) cb(v);
  }

  function frame(tms) {
    if (destroyed) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (tms - lastFrame) / 1000);
    lastFrame = tms;
    if (tms - themeAt > 500) { theme = readTheme(); themeAt = tms; }

    if (NIVAL) { // arctic: the base map shows the snow at the current melt; redraw it when the melt has moved MELT_REDRAW (or back to the start)
      let m = 0;
      try { m = sources.getMelt?.() ?? 0; } catch (_) { m = 0; }
      if (Math.abs(m - builtMelt) >= MELT_REDRAW || (m === 0 && builtMelt !== 0)) {
        builtMelt = m;
        if (mode === 'DSM') enqueueMode('DSM', true); else cache.DSM.stale = true; // CHM does not show snow; DSM is redrawn when selected
        enqueueMini();
      }
    }
    work(8);

    if (keys.size) {
      let dx = 0, dy = 0;
      for (const k of keys) { const v = PAN_KEYS[k]; if (v) { dx += v[0]; dy += v[1]; } }
      if (dx || dy) {
        userMoved();
        const sp = 0.6 * Math.max(view.w, view.h) * view.mpp * dt;
        setView({ ...view, cx: view.cx + dx * sp, cy: view.cy + dy * sp });
      }
    }
    stepAnim(tms);
    if (followId) {
      const a = (sources.getAnimals() || []).find((q) => q.id === followId);
      if (!a) followId = null; // the followed animal died (or is off the map): follow ends
      else {
        if (anim) { anim.to = clampView({ ...anim.to, cx: a.x, cy: a.y }); }
        else setView({ ...view, cx: a.x, cy: a.y });
      }
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawTiles();
    drawGrass();
    drawRisk();
    drawGlyphs();
    drawAmazonOutlines();
    drawArcticOutlines();
    drawArcticDepth();
    drawRiver();
    drawDesert();
    drawMangrove();
    drawTopend();
    drawPlume();
    drawCalls();
    drawLinks();
    drawEntities(tms);
    drawScaleBar();
    drawLegend();
    drawReadout();
    drawFocusRing();
    drawMinimap();
    notify();
  }

  enqueueMode(mode, true);
  enqueueMini();
  raf = requestAnimationFrame(frame);

  return {
    setMode(m) {
      if (m !== 'DSM' && m !== 'CHM') return;
      mode = m;
      enqueueMode(m, NIVAL && m === 'DSM' && !!cache.DSM.stale);
      if (NIVAL && m === 'DSM') cache.DSM.stale = false;
    },
    flyTo, fit, follow,
    /** Show or hide the alarm links (default on). */
    /** Show or hide the grass overlay (needs sources.getVegetation). */
    setGrass(on) { grassOn = !!on; },
    setLinks(on) { linksOn = !!on; },
    /** Amazon: show or hide the territory, tamarin-range and floodplain-edge outlines (needs sources.getAmazonMap). */
    setOutlines(on) { outlinesOn = !!on; },
    /** River: { arrows, streaks, heat } layers of the 2-D map. */
    setRiverView(v = {}) { for (const k of ['arrows', 'streaks', 'heat']) if (k in v) riv[k] = !!v[k]; },
    getRiverView() { return { ...riv }; },
    /** Desert: { gud: the giving-up-density heat map, signals: drum ripples, flag marks and snake ambush sites }. */
    setDesertView(v = {}) { for (const k of ['gud', 'signals']) if (k in v) des[k] = !!v[k]; },
    getDesertView() { return { ...des }; },
    /** Mangrove: { tide: the waterline, colonies: colony outlines, stages: escape-stage marks per crab, passes: overhead passes with responder counts, fear: the fear grid }. */
    setMangroveView(v = {}) { for (const k of Object.keys(mgv)) if (k in v) mgv[k] = !!v[k]; },
    getMangroveView() { return { ...mgv }; },
    /** Top End: { burn: the burn raster, front: the glowing front, smoke: plume outlines, sticks: firehawk stick-carry arrows }. */
    setTopendView(v = {}) { for (const k of Object.keys(tev)) if (k in v) tev[k] = !!v[k]; },
    getTopendView() { return { ...tev }; },
    clearRiverHeat() { rivHeat = null; rivHeatAt = -1; },
    /** World point under a map pixel (relative to the canvas). */
    worldAt(sx, sy) { return screenToWorld(view, sx, sy); },
    getOutlines() { return outlinesOn; },
    getLinks() { return linksOn; },
    getFollow() { return followId; },
    /** Zoom-slider range and current scale, metres per pixel. */
    getZoom() { const hi = fitMpp(view.w, view.h); return { mpp: view.mpp, min: Math.min(MPP_MIN, hi), max: hi }; },
    /** Set the scale immediately (clamped), centred on world (x, y) when given, else on the current centre. Keeps follow mode. */
    setZoom(mpp, x, y) {
      anim = null;
      setView({ ...view, cx: x == null ? view.cx : x, cy: y == null ? view.cy : y, mpp });
    },
    pick(sx, sy) {
      let best = null, bd = 12 * 12;
      for (const a of sources.getAnimals() || []) {
        const p = worldToScreen(view, a.x, a.y);
        const d = (p.x - sx) * (p.x - sx) + (p.y - sy) * (p.y - sy);
        if (d <= bd) { bd = d; best = a.id; }
      }
      if (best) selectedId = best;
      return best;
    },
    onViewChange(cb) { cbs.push(cb); },
    invalidate() { buckets = null; rebuildAll(); },
    getView() { return { cx: view.cx, cy: view.cy, mpp: view.mpp }; },
    selected() { return selectedId; },
    select(id) { selectedId = id || null; },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('gesturestart', onGestureStart);
      canvas.removeEventListener('gesturechange', onGestureChange);
      canvas.removeEventListener('keydown', onKeyDown);
      canvas.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('focus', onFocus);
      canvas.removeEventListener('blur', onBlur);
      if (minimapCanvas) {
        minimapCanvas.removeEventListener('pointerdown', mDown);
        minimapCanvas.removeEventListener('pointermove', mMove);
        minimapCanvas.removeEventListener('pointerup', mUp);
        minimapCanvas.removeEventListener('pointercancel', mUp);
      }
      cbs.length = 0;
    },
    // extras for tests and the page: build statistics
    stats,
  };
}
