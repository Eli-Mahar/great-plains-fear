// P1-A Terrain base: upland DTM, creek, floodplain and base cover.
// Pure function of global coordinates and DEFAULT_SEED. No burrow mounds, wallows, pools, snags or outcrops (Phase 2).
// Cover and height ranges follow PLAN.md §4 ranges (illustrative); RESEARCH.md §5 and §8 (procedural terrain, structural dominance of colonies).
// 2 km frame: the original 1 km frame is now the INNER frame (rings 0-4). Everything generated for it is kept exactly as it was
// (creek polyline, draws, trails); outer content (rings 5-9) is appended from separate seeded streams. The `*Inner` exports give
// the old behaviour to the ring 0-4 feature generators so their output cannot change. See test/frame2km.test.mjs.
import { Cover, DEFAULT_SEED, LANDMARKS, fbm2, noise2, hash2, FRAME_MIN, FRAME_MAX } from '../contracts.js';
import { loadDtm } from './source.js';

// PHASE5-PLAN B1: measured ground (USGS 3DEP 1 m bare earth) in '3dep' mode; null (procedural) by default.
const DTM = await loadDtm();

const SEED = DEFAULT_SEED;

// ---------- Upland ----------
const UP_SCALE = 450; // illustrative: feature size (m) of rolling upland
const UP_OCT = 3; // illustrative: octaves of upland fbm
const UP_AMP = 22; // illustrative: fbm-to-meters gain, tuned so total relief is 15-25 m
const TILT = 5; // illustrative: regional drop (m) from NW to SE per TILT_REF_M, creek flows downhill
const TILT_REF_M = 1000; // m: the old 1 km frame size. The tilt is TILT per km (not per frame), so the 2 km frame has twice the regional relief (about +-2*TILT along the diagonal) and the inner 1 km is unchanged. illustrative
const INNER_MIN = -500; // m: the original 1 km frame (rings 0-4), frozen content
const INNER_MAX = 500;

// ---------- Creek channel (illustrative (PLAN §4 range): cut 4-6 m, 20-40 m floodplain, 3-6 m water) ----------
const CUT_MIN = 4; // illustrative (PLAN §4 range): minimum channel cut below upland (m)
const CUT_VAR = 2; // illustrative (PLAN §4 range): cut varies 4-6 m
const FP_MIN = 20; // illustrative (PLAN §4 range): minimum floodplain half-width (m)
const FP_VAR = 20; // illustrative (PLAN §4 range): floodplain half-width 20-40 m
const WATER_HALF_MIN = 1.5; // illustrative (PLAN §4 range): water channel 3-6 m wide, so half-width 1.5-3
const WATER_HALF_VAR = 1.5; // illustrative (PLAN §4 range)
const TERRACE = 0.6; // illustrative: floodplain floor sits at this fraction of full cut
const BANK_W = 5; // illustrative: width (m) of steep bank between bed and terrace
const INFLUENCE = 50; // illustrative: max distance (m) the creek affects terrain; must exceed FP_MIN+FP_VAR

// ---------- Cover ----------
const TREE_T = 0.58; // illustrative: fbm threshold for cottonwood patches at the water's edge
const TREE_FADE = 0.16; // illustrative: extra threshold reached at floodplain edge (trees hug the channel)
const SHRUB_T = 0.5; // illustrative: fbm threshold for shrub thickets
const SWALE_T = 0.36; // illustrative: swale score below which ground is tallgrass swale
const MIXED_T = 0.5; // illustrative: fbm threshold for mixed-grass upland (else shortgrass)

// ---------- Creek polyline ----------
// Control points (m): NW edge -> around the outside of the 200 m core -> pool landmark -> SE edge.
const CONTROL = [
  [-500, 380], [-410, 320], [-340, 180], [-310, 20], [-320, -140], [-280, -280],
  [-150, -320], [0, -290], [100, -255], [LANDMARKS.pool.x, LANDMARKS.pool.y],
  [270, -310], [350, -390], [405, -450], [430, -500],
]; // illustrative
const MEANDER_AMP = 35; // illustrative: meander offset (m)
const MEANDER_LEN = 110; // illustrative: meander wavelength scale (m)
const STEP = 6; // illustrative: polyline vertex spacing (m)
// Outer reaches: the creek continues past each end of the inner polyline to the 2 km frame edge. Each reach leaves the inner end along
// its tangent (first control point is collinear with it), then bends through these control points (m). illustrative
const OUTER_NW = [[-700, 470], [-810, 560], [-900, 600], [-1000, 650]]; // beyond (-500, 380)
const OUTER_SE = [[520, -700], [600, -800], [640, -900], [700, -1000]]; // beyond (430, -500)
const OUTER_LEAD = 90; // m: length of the collinear first leg of each outer reach. illustrative
const OUTER_TAPER = 80; // m: meander grows from zero over this distance from the join (same as the inner ends). illustrative

function buildCreek() {
  const P = CONTROL;
  const n = P.length;
  const dense = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = P[Math.max(i - 1, 0)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(i + 2, n - 1)];
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const k = Math.max(2, Math.round(len / STEP));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push({ x: f(p0[0], p1[0], p2[0], p3[0]), y: f(p0[1], p1[1], p2[1], p3[1]) });
    }
  }
  dense.push({ x: P[n - 1][0], y: P[n - 1][1] });
  // arc length
  const s = [0];
  for (let i = 1; i < dense.length; i++) s.push(s[i - 1] + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y));
  const L = s[s.length - 1];
  // pool vertex: the control point is exactly a dense vertex (j === 0 of its segment)
  let pi = 0, pd = Infinity;
  for (let i = 0; i < dense.length; i++) {
    const d = Math.hypot(dense[i].x - LANDMARKS.pool.x, dense[i].y - LANDMARKS.pool.y);
    if (d < pd) { pd = d; pi = i; }
  }
  const sPool = s[pi];
  const sm = (t) => t * t * (3 - 2 * t);
  const out = [];
  for (let i = 0; i < dense.length; i++) {
    const a = dense[Math.max(i - 1, 0)], b = dense[Math.min(i + 1, dense.length - 1)];
    let tx = b.x - a.x, ty = b.y - a.y;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    const env = sm(Math.min(1, Math.abs(s[i] - sPool) / 90)) * sm(Math.min(1, s[i] / 80, (L - s[i]) / 80));
    const off = (noise2(s[i] / MEANDER_LEN, 0.5, SEED + 21) - 0.5) * 2 * MEANDER_AMP * env;
    out.push({ x: dense[i].x - ty * off, y: dense[i].y + tx * off });
  }
  out[pi] = { x: LANDMARKS.pool.x, y: LANDMARKS.pool.y };
  return out;
}

/** Creek centerline of the INNER frame (original 1 km), NW frame edge to SE frame edge, through LANDMARKS.pool. Frozen. */
export const creekPath = buildCreek();

// ---------- Outer reaches (2 km frame) ----------
/** One outer reach: vertices leaving `join` (an inner end vertex) along its tangent, to the last control point. Excludes `join`. */
function buildReach(join, inward, ctrl, seedTag) {
  let ux = join.x - inward.x, uy = join.y - inward.y;
  const ul = Math.hypot(ux, uy) || 1;
  ux /= ul; uy /= ul;
  const e1 = [join.x + ux * OUTER_LEAD, join.y + uy * OUTER_LEAD];
  // phantom point behind the join makes the Catmull-Rom tangent at the join parallel to the inner end tangent
  const C = [[join.x - ux * OUTER_LEAD, join.y - uy * OUTER_LEAD], [join.x, join.y], e1, ...ctrl];
  const n = C.length;
  const dense = [];
  for (let i = 1; i < n - 1; i++) {
    const p0 = C[i - 1], p1 = C[i], p2 = C[i + 1], p3 = C[Math.min(i + 2, n - 1)];
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const k = Math.max(2, Math.round(len / STEP));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push({ x: f(p0[0], p1[0], p2[0], p3[0]), y: f(p0[1], p1[1], p2[1], p3[1]) });
    }
  }
  dense.push({ x: C[n - 1][0], y: C[n - 1][1] });
  const s = [0];
  for (let i = 1; i < dense.length; i++) s.push(s[i - 1] + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y));
  const L = s[s.length - 1];
  const sm = (t) => t * t * (3 - 2 * t);
  const out = [];
  for (let i = 1; i < dense.length; i++) { // dense[0] is the join itself
    const a = dense[i - 1], b = dense[Math.min(i + 1, dense.length - 1)];
    let tx = b.x - a.x, ty = b.y - a.y;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    const env = sm(Math.min(1, s[i] / OUTER_TAPER, (L - s[i]) / OUTER_TAPER));
    const off = (noise2(s[i] / MEANDER_LEN, 0.5 + seedTag, SEED + 221) - 0.5) * 2 * MEANDER_AMP * env;
    out.push({ x: dense[i].x - ty * off, y: dense[i].y + tx * off });
  }
  return out;
}
const reachNW = buildReach(creekPath[0], creekPath[2], OUTER_NW, 10); // runs away from the NW end
const reachSE = buildReach(creekPath[creekPath.length - 1], creekPath[creekPath.length - 3], OUTER_SE, 20);

/** Creek centerline over the whole 2 km frame: NW frame edge to SE frame edge. Its middle is exactly `creekPath`. */
export const creekPathFull = [...reachNW.slice().reverse(), ...creekPath, ...reachSE];

/** Natural pools on the outer reaches: the vertex half way along each reach (illustrative; mirrors the inner pool's role). */
const reachPool = (r) => r[Math.floor(r.length / 2)];
export const OUTER_POOLS = [reachPool(reachNW), reachPool(reachSE)].map((v) => ({ x: v.x, y: v.y }));

// ---------- Coarse grid index over creek segments ----------
const CELL = 20; // illustrative: index cell size (m)
/** Grid index over a polyline covering square [lo, hi)^2. Identical in behaviour to the original single-creek index. */
function makeCreekIndex(path, lo, hi) {
  const GN = Math.ceil((hi - lo) / CELL);
  const SEG = path.length - 1;
  const sx0 = new Float64Array(SEG), sy0 = new Float64Array(SEG), sdx = new Float64Array(SEG), sdy = new Float64Array(SEG), sl2 = new Float64Array(SEG);
  for (let i = 0; i < SEG; i++) {
    const a = path[i], b = path[i + 1];
    sx0[i] = a.x; sy0[i] = a.y; sdx[i] = b.x - a.x; sdy[i] = b.y - a.y;
    sl2[i] = sdx[i] * sdx[i] + sdy[i] * sdy[i] || 1e-12;
  }
  const segDist2 = (i, x, y) => {
    let t = ((x - sx0[i]) * sdx[i] + (y - sy0[i]) * sdy[i]) / sl2[i];
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = sx0[i] + t * sdx[i] - x, ey = sy0[i] + t * sdy[i] - y;
    return ex * ex + ey * ey;
  };
  const cellOff = new Int32Array(GN * GN + 1);
  const lists = Array.from({ length: GN * GN }, () => []);
  const reach = INFLUENCE + CELL * Math.SQRT1_2; // any segment within INFLUENCE of a point in the cell is within reach of its center
  const cidx = (v) => Math.min(GN - 1, Math.max(0, Math.floor((v - lo) / CELL)));
  for (let i = 0; i < SEG; i++) { // segment-major: only cells near the segment's bbox are tested; per-cell lists stay in ascending i
    const xa = Math.min(sx0[i], sx0[i] + sdx[i]) - reach, xb = Math.max(sx0[i], sx0[i] + sdx[i]) + reach;
    const ya = Math.min(sy0[i], sy0[i] + sdy[i]) - reach, yb = Math.max(sy0[i], sy0[i] + sdy[i]) + reach;
    if (xb < lo || xa >= hi || yb < lo || ya >= hi) continue;
    for (let cy = cidx(ya); cy <= cidx(yb); cy++) {
      for (let cx = cidx(xa); cx <= cidx(xb); cx++) {
        const mx = lo + (cx + 0.5) * CELL, my = lo + (cy + 0.5) * CELL;
        if (segDist2(i, mx, my) <= reach * reach) lists[cy * GN + cx].push(i);
      }
    }
  }
  let total = 0;
  for (let c = 0; c < GN * GN; c++) { cellOff[c] = total; total += lists[c].length; }
  cellOff[GN * GN] = total;
  const cellSegs = new Int32Array(total);
  for (let c = 0; c < GN * GN; c++) cellSegs.set(lists[c], cellOff[c]);
  /** Distance to the creek within INFLUENCE m via the grid; Infinity if nothing is that close (or outside the square). */
  const localDist = (x, y) => {
    const cx = Math.floor((x - lo) / CELL), cy = Math.floor((y - lo) / CELL);
    if (cx < 0 || cy < 0 || cx >= GN || cy >= GN) return Infinity;
    const c = cy * GN + cx;
    let best = Infinity;
    for (let k = cellOff[c], e = cellOff[c + 1]; k < e; k++) {
      const d = segDist2(cellSegs[k], x, y);
      if (d < best) best = d;
    }
    return best <= INFLUENCE * INFLUENCE ? Math.sqrt(best) : Infinity;
  };
  // Far-field fallback: exact nearest distance by branch and bound over bounding boxes of runs of GROUP consecutive segments
  // (same minimum as testing every segment, a few times faster; generators call this for points far from the creek).
  const GROUP = 12; // segments per bounding box (a numerical grouping, not a model value)
  const NG = Math.ceil(SEG / GROUP);
  const gx0 = new Float64Array(NG).fill(Infinity), gy0 = new Float64Array(NG).fill(Infinity), gx1 = new Float64Array(NG).fill(-Infinity), gy1 = new Float64Array(NG).fill(-Infinity);
  for (let i = 0; i < SEG; i++) {
    const g = Math.floor(i / GROUP);
    gx0[g] = Math.min(gx0[g], sx0[i], sx0[i] + sdx[i]); gx1[g] = Math.max(gx1[g], sx0[i], sx0[i] + sdx[i]);
    gy0[g] = Math.min(gy0[g], sy0[i], sy0[i] + sdy[i]); gy1[g] = Math.max(gy1[g], sy0[i], sy0[i] + sdy[i]);
  }
  const gd2 = new Float64Array(NG);
  const distance = (x, y) => {
    const d = localDist(x, y);
    if (d !== Infinity) return d;
    let bg = 0, bb = Infinity;
    for (let g = 0; g < NG; g++) {
      const dx = Math.max(gx0[g] - x, 0, x - gx1[g]), dy = Math.max(gy0[g] - y, 0, y - gy1[g]);
      const q = dx * dx + dy * dy;
      gd2[g] = q;
      if (q < bb) { bb = q; bg = g; }
    }
    let best = Infinity;
    for (let i = bg * GROUP, e = Math.min(SEG, i + GROUP); i < e; i++) { const q = segDist2(i, x, y); if (q < best) best = q; }
    for (let g = 0; g < NG; g++) {
      if (g === bg || gd2[g] >= best) continue;
      for (let i = g * GROUP, e = Math.min(SEG, i + GROUP); i < e; i++) { const q = segDist2(i, x, y); if (q < best) best = q; }
    }
    return Math.sqrt(best);
  };
  return { localDist, distance };
}
const INNER_IDX = makeCreekIndex(creekPath, INNER_MIN, INNER_MAX); // the original 1 km creek, for frozen ring 0-4 generators
const FULL_IDX = makeCreekIndex(creekPathFull, FRAME_MIN, FRAME_MAX);

/** Exact distance (m) from (x, y) to the creek centerline over the whole 2 km frame. Fast for points near the creek. */
export function distanceToCreek(x, y) {
  return FULL_IDX.distance(x, y);
}
/** Distance to the ORIGINAL (inner 1 km) creek only. Ring 0-4 generators use this so their output is identical to the 1 km build. */
export function distanceToInnerCreek(x, y) {
  return INNER_IDX.distance(x, y);
}

const UP_OPTS = { scale: UP_SCALE, octaves: UP_OCT, seed: SEED };

// ---------- Upland surface (shared by sampleBase and the draw / trail path builders) ----------
function uplandAt(x, y) {
  return UP_AMP * (fbm2(x, y, UP_OPTS) - 0.5) - TILT * ((x - y) / TILT_REF_M);
}
function uplandGrad(x, y) {
  const e = 4; // m, central-difference step
  return [(uplandAt(x + e, y) - uplandAt(x - e, y)) / (2 * e), (uplandAt(x, y + e) - uplandAt(x, y - e)) / (2 * e)];
}

// ---------- Polyline helper: nearest point on a path, with arc length ----------
function makePath(pts, pad) {
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { pts, s, len: s[s.length - 1], x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, y0: Math.min(...ys) - pad, y1: Math.max(...ys) + pad };
}
/** Nearest point on the path: {d, at} (distance m, arc length m) or null when outside the padded bbox. */
function nearest(path, x, y) {
  if (x < path.x0 || x > path.x1 || y < path.y0 || y > path.y1) return null;
  let bd = Infinity, bs = 0;
  const P = path.pts;
  for (let i = 0; i < P.length - 1; i++) {
    const ax = P[i][0], ay = P[i][1], dx = P[i + 1][0] - ax, dy = P[i + 1][1] - ay;
    const l2 = dx * dx + dy * dy || 1e-12;
    let t = ((x - ax) * dx + (y - ay) * dy) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + t * dx - x, ey = ay + t * dy - y, d2 = ex * ex + ey * ey;
    if (d2 < bd) { bd = d2; bs = path.s[i] + t * (path.s[i + 1] - path.s[i]); }
  }
  return { d: Math.sqrt(bd), at: bs };
}
const ramp = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ---------- Ephemeral draws (REALISM #2) ----------
// Qualitative source: REALISM §3 (drainage density): dry first-order draws feed the creek from the uplands.
// Each draw follows the steepest descent of the upland surface, pulled toward the creek, and stops well short of the creek's INFLUENCE band.
const DRAW_N = 5; // illustrative: 3-6 draws
const DRAW_DEPTH = [0.5, 2]; // m, illustrative V-groove depth
const DRAW_WIDTH = [5, 15]; // m, illustrative full V width
const DRAW_START_D = [140, 320]; // m from creek, illustrative: where a draw heads
const DRAW_STOP_D = 80; // m from creek where a draw ends. Derived: it must exceed INFLUENCE + the widest draw half width (50 + 7.5 = 57.5 m) so a draw never enters the creek band; 80 leaves a margin (illustrative)
const DRAW_TOE_TAPER = 40; // m, illustrative: depth fades to zero over the last stretch
const DRAW_HEAD_TAPER = 25; // m, illustrative: depth grows from zero over the first stretch
const DRAW_SWALE_FRAC = 0.3; // illustrative: draw floor (depth fraction above this) is tallgrass swale
const DRAW_CORE_KEEPOUT = 110; // m, illustrative: draws stay out of ring 0 (max(|x|,|y|) < 110)
const cheb = (x, y) => Math.max(Math.abs(x), Math.abs(y));
const hrand = (i, k) => noise2(i * 7.31 + k * 0.5, k * 3.7 + 0.25, SEED + 601) * 0.999; // deterministic per-index value in [0, 1)
const hrandOuter = (i, k) => hash2(i, k, SEED + 611); // separate uniform stream for the outer range (value noise clusters near 0.5, too narrow for a 2 km scatter), so the inner draws cannot change
const DRAW_N_OUTER = 8; // illustrative: the inner density (5 draws per km^2) over 3 km^2 would be 15, but draws only head where they can reach the creek (start 140-320 m from it), which here is near the two outer reaches, so fewer are found; 8 is a cap
const OUTER_KEEPOUT = 540; // m (Chebyshev): outer draws and trails stay outside this, i.e. 40 m clear of the inner 1 km, so they never touch it. illustrative
const OUTER_LIM = FRAME_MAX - 20; // m: outer draws and trails stop this far inside the frame edge (inner: 480 of 500). illustrative
/** Walks draws. `cfg`: {n, tries, hr, lo, span, dist, keep, lim, sep}. The inner call reproduces the original 1 km build exactly. */
function buildDraws(cfg) {
  const out = [];
  for (let c = 0; c < cfg.tries && out.length < cfg.n; c++) {
    let x = cfg.lo + 20 + cfg.hr(c, 1) * (cfg.span - 40), y = cfg.lo + 20 + cfg.hr(c, 2) * (cfg.span - 40);
    const d0 = cfg.dist(x, y);
    if (d0 < DRAW_START_D[0] || d0 > DRAW_START_D[1] || cheb(x, y) < cfg.keep) continue;
    if (out.some((o) => Math.hypot(o.pts[0][0] - x, o.pts[0][1] - y) < 120)) continue;
    const pts = [[x, y]];
    let ok = false;
    for (let k = 0; k < 120; k++) {
      const g = uplandGrad(x, y), gl = Math.hypot(g[0], g[1]) || 1;
      // toward the creek: finite-difference of the creek distance
      const dx = cfg.dist(x + 3, y) - cfg.dist(x - 3, y), dy = cfg.dist(x, y + 3) - cfg.dist(x, y - 3);
      const dl = Math.hypot(dx, dy) || 1;
      let hx = -g[0] / gl + 0.7 * (-dx / dl), hy = -g[1] / gl + 0.7 * (-dy / dl);
      const hl = Math.hypot(hx, hy) || 1;
      x += (hx / hl) * 6; y += (hy / hl) * 6;
      if (cheb(x, y) < cfg.keep || Math.abs(x) > cfg.lim || Math.abs(y) > cfg.lim) break;
      pts.push([x, y]);
      if (cfg.dist(x, y) < DRAW_STOP_D) { ok = pts.length > 14; break; } // >= ~85 m long
    }
    if (!ok) continue;
    const depth = DRAW_DEPTH[0] + (DRAW_DEPTH[1] - DRAW_DEPTH[0]) * cfg.hr(c, 3);
    const half = (DRAW_WIDTH[0] + (DRAW_WIDTH[1] - DRAW_WIDTH[0]) * cfg.hr(c, 4)) / 2;
    out.push({ ...makePath(pts, half), depth, half });
  }
  return out;
}
/** The original 1 km draws (frozen: built against the inner creek only). */
export const draws = buildDraws({ n: DRAW_N, tries: 400, hr: hrand, lo: INNER_MIN, span: INNER_MAX - INNER_MIN, dist: distanceToInnerCreek, keep: DRAW_CORE_KEEPOUT, lim: 480 });
/** Outer-range draws (rings 5-9), from their own seeded stream, against the whole creek. Never enter the inner 1 km. */
export const drawsOuter = buildDraws({ n: DRAW_N_OUTER, tries: 1200, hr: hrandOuter, lo: FRAME_MIN, span: FRAME_MAX - FRAME_MIN, dist: distanceToCreek, keep: OUTER_KEEPOUT, lim: OUTER_LIM });
const allDraws = [...draws, ...drawsOuter];

/** Draw groove: {depth (m, >= 0), swale (bool)} at (x, y). V cross-section, tapered at head and toe; continuous. */
export function drawAt(x, y) {
  let best = 0, swale = false;
  for (const p of allDraws) {
    const n = nearest(p, x, y);
    if (!n || n.d >= p.half) continue;
    const along = ramp(n.at / DRAW_HEAD_TAPER) * ramp((p.len - n.at) / DRAW_TOE_TAPER);
    const h = p.depth * along * (1 - n.d / p.half);
    if (h > best) best = h;
    if (h > DRAW_SWALE_FRAC * p.depth * 0.5 && along > 0.2) swale = true;
  }
  return { depth: best, swale };
}

// ---------- Bison trails (REALISM #3) ----------
// Sources (per orchestrator, REALISM/RESEARCH §10 to be added): GSA Geology 3(9):498 "Bison trails and their geologic significance"
// (grooves up to a few feet deep, several feet wide, several hundred feet long); ND Geological Survey (wind-aligned NW-SE in low relief,
// contour-following in higher relief). Depth and width values below are illustrative within those descriptions.
const TRAIL_N = 3; // illustrative: 2-4 trails
const TRAIL_DEPTH = [0.2, 0.5]; // m, illustrative groove depth
const TRAIL_WIDTH = [1, 2]; // m, illustrative full width
const TRAIL_START_D = [180, 340]; // m from the pool where a trail begins, illustrative (several hundred feet or more)
const TRAIL_STEP = 5; // m, illustrative: step length of the trail walk
const TRAIL_SLOPE_REF = 0.02; // illustrative: slope (rise/run) at which a trail fully follows contours
const TRAIL_PULL = 0.4; // illustrative: weight of the pull toward the pool that makes trails converge
const TRAIL_STOP = 16; // m from the pool center. Derived: ring23 POOL_MARGIN_R (15 m, illustrative) + 1 m, so trails stop at the trampled margin's edge. Not imported (ring23 imports this file), so keep the two in step
const TRAIL_HEAD_TAPER = 20; // m, illustrative
const TRAIL_TOE_TAPER = 12; // m, illustrative
/** Creek water test without any trail or draw applied (used while the trail paths are built). `idx` is the creek index in use. */
const creekWaterAt = (idx) => (x, y) => {
  const d = idx.localDist(x, y);
  return d !== Infinity && d < WATER_HALF_MIN + WATER_HALF_VAR * noise2(x / 90, y / 90, SEED + 13);
};
const WIND = [Math.SQRT1_2, -Math.SQRT1_2]; // NW -> SE unit vector (x east, y north). RESEARCH §10 bison trails: ND Geological Survey, wind-aligned NW–SE in low relief (a North Dakota observation, applied here as an assumption)
const TRAIL_N_OUTER = 2; // illustrative: per outer pool (the inner pool has 3)
/** Walks trails to `pool`. `cfg`: {n, tries, hr, dist, water, minCheb, lim}. The inner call reproduces the original 1 km build exactly. */
function buildTrails(pool, cfg) {
  const px = pool.x, py = pool.y;
  const out = [];
  for (let c = 0; c < cfg.tries && out.length < cfg.n; c++) {
    const a = cfg.hr(c, 11) * 2 * Math.PI, r0 = TRAIL_START_D[0] + cfg.hr(c, 12) * (TRAIL_START_D[1] - TRAIL_START_D[0]);
    let x = px + Math.cos(a) * r0, y = py + Math.sin(a) * r0;
    if (cheb(x, y) < cfg.minCheb || Math.abs(x) > cfg.lim || Math.abs(y) > cfg.lim) continue; // inner: start in rings 2-4; outer: stay in the outer range
    if (out.some((o) => Math.hypot(o.pts[0][0] - x, o.pts[0][1] - y) < 100)) continue;
    const pts = [[x, y]];
    let ok = false;
    for (let k = 0; k < 400; k++) {
      const tx = px - x, ty = py - y, tl = Math.hypot(tx, ty);
      if (tl < TRAIL_STOP) { ok = true; break; }
      const g = uplandGrad(x, y), gl = Math.hypot(g[0], g[1]) || 1e-9;
      let cx = -g[1] / gl, cy = g[0] / gl; // contour direction
      if (cx * tx + cy * ty < 0) { cx = -cx; cy = -cy; }
      let wx = WIND[0], wy = WIND[1];
      if (wx * tx + wy * ty < 0) { wx = -wx; wy = -wy; }
      const w = Math.min(1, gl / TRAIL_SLOPE_REF); // 0 = flat -> wind-aligned, 1 = sloped -> contour-following
      let hx = w * cx + (1 - w) * wx, hy = w * cy + (1 - w) * wy;
      hx = hx * (1 - TRAIL_PULL) + (tx / tl) * TRAIL_PULL; hy = hy * (1 - TRAIL_PULL) + (ty / tl) * TRAIL_PULL;
      const hl = Math.hypot(hx, hy) || 1;
      x += (hx / hl) * TRAIL_STEP; y += (hy / hl) * TRAIL_STEP;
      if (Math.abs(x) > cfg.lim || Math.abs(y) > cfg.lim) break;
      if (cfg.outer && cheb(x, y) < OUTER_KEEPOUT) break; // outer trails never enter the inner 1 km
      // do not wade the creek away from the pool (bison cross elsewhere, but the model keeps trails on one bank)
      if (tl > 60 && cfg.dist(x, y) < 10) break;
      if (cfg.water(x, y)) { ok = tl < 40; break; } // stop at the water's edge near the pool; a trail never cuts WATER
      pts.push([x, y]);
    }
    if (!ok || pts.length < 30) continue;
    const depth = TRAIL_DEPTH[0] + (TRAIL_DEPTH[1] - TRAIL_DEPTH[0]) * cfg.hr(c, 13);
    const half = (TRAIL_WIDTH[0] + (TRAIL_WIDTH[1] - TRAIL_WIDTH[0]) * cfg.hr(c, 14)) / 2;
    out.push({ ...makePath(pts, half), depth, half });
  }
  return out;
}
/** The original 1 km bison trails (frozen: built against the inner creek only). */
export const trails = buildTrails(LANDMARKS.pool, { n: TRAIL_N, tries: 600, hr: hrand, dist: distanceToInnerCreek, water: creekWaterAt(INNER_IDX), minCheb: 210, lim: 480 });
/** Outer-range bison trails to the outer pools, from their own seeded stream. Never enter the inner 1 km. */
export const trailsOuter = OUTER_POOLS.flatMap((p, i) => buildTrails(p, { n: TRAIL_N_OUTER, tries: 1500, hr: (c, k) => hrandOuter(c + 1000 * (i + 1), k), dist: distanceToCreek, water: creekWaterAt(FULL_IDX), minCheb: OUTER_KEEPOUT, lim: OUTER_LIM, outer: true }));
const allTrails = [...trails, ...trailsOuter];

/** Trail groove depth (m, >= 0) at (x, y). Smooth cosine cross-section, tapered at head and at the pool margin; continuous. */
export function trailAt(x, y) {
  let best = 0;
  for (const p of allTrails) {
    const n = nearest(p, x, y);
    if (!n || n.d >= p.half) continue;
    const along = ramp(n.at / TRAIL_HEAD_TAPER) * ramp((p.len - n.at) / TRAIL_TOE_TAPER);
    const h = p.depth * along * 0.5 * (1 + Math.cos(Math.PI * n.d / p.half));
    if (h > best) best = h;
  }
  return best;
}

// ---------- Terrain ----------
const SWALE_OPTS = { scale: 80, octaves: 2, seed: SEED + 3 }; // illustrative
const GRASS_OPTS = { scale: 60, octaves: 2, seed: SEED + 7 }; // illustrative
const PATCH_OPTS = { scale: 45, octaves: 3, seed: SEED + 5 }; // illustrative: clumped riparian patches
const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const unit = (v) => { const t = (v - 0.3) / 0.4; return t < 0 ? 0 : t > 1 ? 1 : t; }; // spreads noise into 0-1

/** Fraction of the full channel cut applied at distance d, with bed, bank, terrace and blended floodplain edge. */
function cutProfile(d, wHalf, fp) {
  const bed = wHalf + 1; // illustrative: flat bed slightly wider than water
  if (d <= bed) return 1;
  if (d < bed + BANK_W) return 1 - (1 - TERRACE) * sstep((d - bed) / BANK_W);
  if (d < fp) return TERRACE * (1 - sstep((d - bed - BANK_W) / (fp - bed - BANK_W)));
  return 0;
}

// ---------- Measured ground blend (PHASE5-PLAN B1; '3dep' mode only) ----------
// Measured relief replaces the procedural upland away from the modelled creek. Near the creek (where the
// procedural cut, floodplain, pool and creek tests live) the upland stays procedural, with a smooth ramp between.
// The measured grid covers only the central 1 km (it was never fetched for the surroundings: they hold human structures, SITE.md),
// so the weight also fades to zero over EDGE_RAMP m going INWARD from the grid's edge; the 2 km frame outside it is procedural.
const BLEND_NEAR = 60; // m from the creek: fully procedural inside (the cut test samples 60 m out); illustrative
const BLEND_FAR = 160; // m from the creek: fully measured beyond; the 100 m ramp keeps slopes gentle; illustrative
const EDGE_RAMP = 120; // m inside the measured grid's edge over which the weight rises from 0 to 1 (smooth seam into procedural outer ground); illustrative
const EDGE_FADE = 20; // m OUTSIDE the old 1 km edge over which measured ground used to fade back to procedural. Legacy only: ring 0-4 feature generators still sample through it (sampleBaseInner), so their output is unchanged; illustrative
const DGRID = 5; // m, illustrative: spacing of the precomputed creek-distance grid (a numerical resolution, not data; exact distance is too slow per sample)
// Extent of the measured grid, from its header (posts at x0 + i*step).
const DX0 = DTM ? DTM.header.x0 : 0, DY0 = DTM ? DTM.header.y0 : 0;
const DX1 = DTM ? DX0 + (DTM.header.nx - 1) * DTM.header.step : 0, DY1 = DTM ? DY0 + (DTM.header.ny - 1) * DTM.header.step : 0;
const DN = DTM ? Math.round((DX1 - DX0) / DGRID) + 1 : 0;
let dgrid = null, dgridInner = null, dtmRef = 0;
if (DTM) {
  const grid = (dist) => {
    const g = new Float32Array(DN * DN);
    for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) g[j * DN + i] = dist(DX0 + i * DGRID, DY0 + j * DGRID);
    return g;
  };
  dgrid = grid(distanceToCreek); // whole-creek distance: the outer reaches are procedural anyway, but near the edge they count
  dgridInner = grid(distanceToInnerCreek); // the original 1 km creek, for the legacy weight
  // Re-reference measured heights so their mean over the measured grid matches the procedural upland's (keeps both in one height datum).
  let sm = 0, sp = 0, n = 0;
  for (let y = DY0; y <= DY1; y += 20) for (let x = DX0; x <= DX1; x += 20) { sm += DTM.sample(x, y); sp += uplandAt(x, y); n++; }
  dtmRef = (sm - sp) / n;
}
function creekDistCoarse(g, x, y) {
  const fx = Math.min(Math.max((x - DX0) / DGRID, 0), DN - 1), fy = Math.min(Math.max((y - DY0) / DGRID, 0), DN - 1);
  const i = Math.min(Math.floor(fx), DN - 2), j = Math.min(Math.floor(fy), DN - 2), tx = fx - i, ty = fy - j;
  const at = (a, b) => g[b * DN + a];
  return (at(i, j) * (1 - tx) + at(i + 1, j) * tx) * (1 - ty) + (at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx) * ty;
}
/** Weight 0..1 of measured ground at (x, y): 0 near the creek and outside the measured grid; ramps up over EDGE_RAMP m inside its edge. Exported for tests. */
export function measuredWeight(x, y) {
  if (!DTM) return 0;
  const edge = Math.min(x - DX0, DX1 - x, y - DY0, DY1 - y); // < 0 outside the grid
  if (edge <= 0) return 0;
  return ramp((creekDistCoarse(dgrid, x, y) - BLEND_NEAR) / (BLEND_FAR - BLEND_NEAR)) * ramp(edge / EDGE_RAMP);
}
/** The 1 km build's weight (fades over EDGE_FADE m OUTSIDE the old edge, creek distance from the original creek). Used only by sampleBaseInner. */
function measuredWeightInner(x, y) {
  if (!DTM) return 0;
  const edge = Math.min(x - INNER_MIN, INNER_MAX - x, y - INNER_MIN, INNER_MAX - y); // < 0 outside the old frame
  if (edge <= -EDGE_FADE) return 0;
  return ramp((creekDistCoarse(dgridInner, x, y) - BLEND_NEAR) / (BLEND_FAR - BLEND_NEAR)) * ramp((edge + EDGE_FADE) / EDGE_FADE);
}
export const TERRAIN_META = DTM ? { ...DTM.meta, dataset: DTM.meta.source, source: '3dep' } : { source: 'procedural' };

/** Sample the base terrain over the 2 km frame. Pure in (x, y). Returns {dtm, veg, cover}. */
export function sampleBase(x, y) {
  return baseAt(x, y, false);
}
/**
 * The 1 km build's base terrain: original creek only, original measured-edge weight. Ring 0-4 feature generators sample through this so
 * their placement (and therefore their RNG stream, and spawns) is identical to the 1 km build. Identical to sampleBase in the inner
 * 1 km except within ~60 m of the old edge near the creek ends (outer creek reaches) and, in '3dep' mode, within EDGE_RAMP of the edge.
 */
export function sampleBaseInner(x, y) {
  return baseAt(x, y, true);
}
function baseAt(x, y, inner) {
  const f = fbm2(x, y, UP_OPTS);
  let upland = UP_AMP * (f - 0.5) - TILT * ((x - y) / TILT_REF_M);
  if (DTM) { const w = inner ? measuredWeightInner(x, y) : measuredWeight(x, y); if (w > 0) upland += w * (DTM.sample(x, y) - dtmRef - upland); }
  const d = inner ? INNER_IDX.localDist(x, y) : FULL_IDX.localDist(x, y);
  const dr = drawAt(x, y); // 0 within the creek INFLUENCE band by construction
  let dtm = upland - dr.depth;
  let cover, veg;
  if (d !== Infinity) {
    const cut = CUT_MIN + CUT_VAR * noise2(x / 150, y / 150, SEED + 11);
    const fp = FP_MIN + FP_VAR * noise2(x / 200, y / 200, SEED + 12);
    const wHalf = WATER_HALF_MIN + WATER_HALF_VAR * noise2(x / 90, y / 90, SEED + 13);
    dtm -= cut * cutProfile(d, wHalf, fp);
    if (d < wHalf) return { dtm, veg: 0, cover: Cover.WATER }; // trails never cut WATER
    dtm -= trailAt(x, y);
    if (d < fp) {
      const p = fbm2(x, y, PATCH_OPTS);
      const r = d / fp;
      if (p > TREE_T + TREE_FADE * r) {
        const h = 12 + 13 * unit(noise2(x / 25, y / 25, SEED + 31)); // illustrative (PLAN §4 range): cottonwood 12-25 m
        return { dtm, veg: h, cover: Cover.RIPARIAN_TREE };
      }
      if (p > SHRUB_T) return { dtm, veg: 0.5 + 1.3 * unit(noise2(x / 12, y / 12, SEED + 32)), cover: Cover.SHRUB }; // illustrative (PLAN §4 range): shrub 0.5-1.8 m
      return { dtm, veg: 0.8 + 0.7 * unit(noise2(x / 15, y / 15, SEED + 33)), cover: Cover.TALLGRASS_SWALE }; // illustrative (PLAN §4 range): tallgrass 0.8-1.5 m
    }
  }
  if (d === Infinity) dtm -= trailAt(x, y);
  // Upland cover: lower slopes and swales are tallgrass; otherwise mixed or shortgrass.
  const s = fbm2(x, y, SWALE_OPTS) + 0.6 * (f - 0.5);
  if (s < SWALE_T || dr.swale) return { dtm, veg: 0.8 + 0.7 * unit(noise2(x / 15, y / 15, SEED + 33)), cover: Cover.TALLGRASS_SWALE };
  const g = fbm2(x, y, GRASS_OPTS);
  if (g > MIXED_T) return { dtm, veg: 0.3 + 0.3 * unit(noise2(x / 10, y / 10, SEED + 34)), cover: Cover.MIXEDGRASS }; // illustrative (PLAN §4 range): mixed 0.3-0.6 m
  return { dtm, veg: 0.05 + 0.1 * unit(noise2(x / 10, y / 10, SEED + 35)), cover: Cover.SHORTGRASS }; // illustrative (PLAN §4 range): short 0.05-0.15 m
}
