// Great Plains Fear Model: movement and rest behaviour helpers (pathing upgrade). Pure JS, no DOM, node-testable.
// sim.js owns the state machine; this file holds the numbers and the small pure pieces it uses: turn-rate-limited
// heading, speed easing, a coarse flow field toward the pool banks, flocking vectors for herd species, flight shapes
// (jink, curve), foraging bouts and the rest schedule.
// Every constant is `illustrative`: hand-set from general natural history (how a bison turns compared with a prairie dog,
// that pronghorn run in long arcs, that grazers alternate steps and bites). Nothing here is measured, nothing feeds
// the fear engine, and the model makes no claim about real activity budgets: bouts are time-compressed so a viewer sees them.
import * as SAV from './savanna/tables.js';
import * as REEF from './reef/tables.js';
import * as AMZ from './amazon/tables.js';
import * as ARC from './arctic/tables.js';
import * as RIV from './river/tables.js';
import * as DES from './desert/tables.js';
import * as MG from './mangrove/tables.js';
import * as TE from './topend/tables.js';

/** Movement classes. turn: [walking, running] turn-rate limit, rad/s; acc and dec: speed easing, m/s^2. All illustrative. */
export const MOVE = Object.freeze({
  heavy: { turn: [1.0, 1.5], acc: 1.2, dec: 2.5 }, // illustrative: bison
  ungulate: { turn: [1.6, 2.6], acc: 3.0, dec: 4.5 }, // illustrative: pronghorn
  canid: { turn: [2.5, 4.5], acc: 3.5, dec: 6 }, // illustrative: coyote, fox
  small: { turn: [4, 9], acc: 5, dec: 9 }, // illustrative: prairie dog, squirrel, ferret, badger
  bird: { turn: [5, 9], acc: 7, dec: 12 }, // illustrative: small birds on the ground
  raptor: { turn: [0.8, 1.6], acc: 2.5, dec: 3 }, // illustrative: wide arcs in flight, no instant snaps
  snake: { turn: [1.5, 2.5], acc: 0.6, dec: 1.5 }, // illustrative
  ...REEF.MOVE, // reef swimming classes (src/reef/tables.js)
  ...AMZ.MOVE, // amazon classes (src/amazon/tables.js)
  ...ARC.MOVE, // arctic classes (src/arctic/tables.js; no name clashes)
  ...RIV.MOVE, // river entries (src/river/tables.js)
  ...DES.MOVE, // desert entries (src/desert/tables.js)
  ...MG.MOVE, // mangrove entries (src/mangrove/tables.js)
  ...TE.MOVE, // top end entries (src/topend/tables.js)
});
const CLASS_OF = {
  'american-bison': 'heavy', pronghorn: 'ungulate', coyote: 'canid', 'swift-fox': 'canid',
  'american-badger': 'small', 'black-footed-ferret': 'small', 'black-tailed-prairie-dog': 'small', 'thirteen-lined-ground-squirrel': 'small',
  'prairie-rattlesnake': 'snake',
  'red-tailed-hawk': 'raptor', 'ferruginous-hawk': 'raptor', 'golden-eagle': 'raptor', 'northern-harrier': 'raptor', 'prairie-falcon': 'raptor',
  ...SAV.MOVE_CLASS, // savanna entries (src/savanna/tables.js)
  ...REEF.MOVE_CLASS, // reef entries (src/reef/tables.js)
  ...AMZ.MOVE_CLASS, // amazon entries
  ...ARC.MOVE_CLASS, // arctic entries
  ...RIV.MOVE_CLASS, // river entries (src/river/tables.js)
  ...DES.MOVE_CLASS, // desert entries (src/desert/tables.js)
  ...MG.MOVE_CLASS, // mangrove entries (src/mangrove/tables.js)
  ...TE.MOVE_CLASS, // top end entries (src/topend/tables.js)
};
/** Movement profile of a species (birds and unknown species use the small-bird profile). */
export const moveProfile = (speciesId) => MOVE[CLASS_OF[speciesId] || 'bird'];

export const STEER = Object.freeze({
  LOOK_S: 1.2, // illustrative: look-ahead time, s (distance = speed x this, bounded below)
  LOOK_MIN_M: 2.5, // illustrative: shortest look-ahead, m
  LOOK_MAX_M: 14, // illustrative: longest look-ahead, m
  AVOID_FAN: [0.35, 0.7, 1.05, 1.5, 2.0, 2.6], // illustrative: offsets tried either side of the wanted heading, rad
  TURN_SLOW: 0.5, // illustrative: speed lost while still turning by 90 degrees or more (fraction)
  WATER_CELL_M: 2, // illustrative: cell of the lazily cached water map used for look-ahead
  FIELD_CELL_M: 4, // illustrative: flow field cell
  FIELD_R_M: 320, // illustrative: flow field half-width around a pool
  FIELD_REACH: 2, // illustrative: the path heading aims at the best cell this many cells away (smooths the 8-neighbour zig-zag)
  ARRIVE_DECEL_M: 6, // illustrative: slow to a stop over this distance at a destination
});

/** Wrap an angle to (-pi, pi]. */
export const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** New heading after turning from `hd` toward `want` by at most `maxStep` radians. */
export function turnToward(hd, want, maxStep) {
  const d = wrapPi(want - hd);
  return wrapPi(hd + (d > maxStep ? maxStep : d < -maxStep ? -maxStep : d));
}

/** New speed after easing from `v` toward `want` with acceleration `acc` and deceleration `dec` (m/s^2) over dt seconds. */
export function easeSpeed(v, want, acc, dec, dt) {
  const d = want - v;
  const step = d > 0 ? acc * dt : dec * dt;
  return d > step ? v + step : d < -step ? v - step : want;
}

// ---------- coarse flow field (Dijkstra from the pool access points over a 4 m grid) ----------

/**
 * Cost-to-go field over an n x n grid of square cells starting at (x0, y0). `blocked(x, y)` is called once per cell centre.
 * `seeds` are [x, y] goals (cost 0 even if their cell is blocked). Moves are 8-connected (diagonal cost sqrt 2) and a diagonal
 * never cuts the corner of a blocked cell. Returns { x0, y0, cell, n, dist: Float32Array } (Infinity = unreachable).
 */
export function buildFlowField({ x0, y0, cell, n, blocked, seeds }) {
  const N = n * n;
  const dist = new Float32Array(N).fill(Infinity);
  const wall = new Uint8Array(N);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) wall[j * n + i] = blocked(x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell) ? 1 : 0;
  // binary min-heap of cell indices keyed by dist
  const heap = new Int32Array(N * 2 + 16);
  const key = new Float32Array(N * 2 + 16);
  let hn = 0, popKey = 0;
  const push = (idx, k) => {
    let p = hn++;
    while (p > 0) { const q = (p - 1) >> 1; if (key[q] <= k) break; heap[p] = heap[q]; key[p] = key[q]; p = q; }
    heap[p] = idx; key[p] = k;
  };
  const pop = () => {
    const top = heap[0], last = heap[--hn], lk = key[hn];
    popKey = key[0];
    let p = 0;
    for (;;) {
      let c = 2 * p + 1;
      if (c >= hn) break;
      if (c + 1 < hn && key[c + 1] < key[c]) c++;
      if (key[c] >= lk) break;
      heap[p] = heap[c]; key[p] = key[c]; p = c;
    }
    heap[p] = last; key[p] = lk;
    return top;
  };
  for (const [sx, sy] of seeds) {
    const i = Math.floor((sx - x0) / cell), j = Math.floor((sy - y0) / cell);
    if (i < 0 || j < 0 || i >= n || j >= n) continue;
    wall[j * n + i] = 0;
    dist[j * n + i] = 0;
    push(j * n + i, 0);
  }
  const DIAG = Math.SQRT2;
  while (hn > 0) {
    const idx = pop();
    const d0 = dist[idx];
    if (popKey > d0 + 1e-6) continue; // stale heap entry
    const i = idx % n, j = (idx / n) | 0;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
        const ni2 = nj * n + ni;
        if (wall[ni2]) continue;
        if (di && dj && (wall[j * n + ni] || wall[nj * n + i])) continue;
        const nd = d0 + (di && dj ? DIAG : 1);
        if (nd < dist[ni2]) { dist[ni2] = nd; push(ni2, nd); }
      }
    }
  }
  return { x0, y0, cell, n, dist };
}

/**
 * Path cost (in cells) from (x, y) to the field's goal; Infinity when unreachable; NaN outside the field. A point that falls in a
 * blocked cell (standing on the bank, inside the 4 m margin) takes the cost of its cheapest neighbour plus one cell.
 */
export function fieldCost(F, x, y) {
  const i = Math.floor((x - F.x0) / F.cell), j = Math.floor((y - F.y0) / F.cell);
  if (i < 0 || j < 0 || i >= F.n || j >= F.n) return NaN;
  const v = F.dist[j * F.n + i];
  if (Number.isFinite(v)) return v;
  let best = Infinity;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const ni = i + di, nj = j + dj;
    if (ni < 0 || nj < 0 || ni >= F.n || nj >= F.n) continue;
    const w = F.dist[nj * F.n + ni];
    if (w < best) best = w;
  }
  return best + 1;
}

/** Heading (rad) of the best cell within `reach` cells of (x, y), or null when outside, unreachable or at the goal. */
export function fieldHeading(F, x, y, reach = STEER.FIELD_REACH) {
  const i = Math.floor((x - F.x0) / F.cell), j = Math.floor((y - F.y0) / F.cell);
  if (i < 0 || j < 0 || i >= F.n || j >= F.n) return null;
  const here = F.dist[j * F.n + i];
  if (here === 0) return null;
  let best = here, bi = i, bj = j, bd = Infinity;
  for (let dj = -reach; dj <= reach; dj++) {
    for (let di = -reach; di <= reach; di++) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= F.n || nj >= F.n) continue;
      const v = F.dist[nj * F.n + ni];
      if (!Number.isFinite(v)) continue;
      const mi = i + (di > 0 ? Math.ceil(di / 2) : Math.floor(di / 2)), mj = j + (dj > 0 ? Math.ceil(dj / 2) : Math.floor(dj / 2));
      if (Number.isFinite(here) && !Number.isFinite(F.dist[mj * F.n + mi])) continue; // no cutting across a wall to a cheaper cell beyond it (an animal standing in the wall margin may step out)
      const dd = di * di + dj * dj;
      if (v < best - 1e-6 || (Math.abs(v - best) < 1e-6 && dd < bd && v < here)) { best = v; bi = ni; bj = nj; bd = dd; }
    }
  }
  if (bi === i && bj === j) return null;
  return Math.atan2(bj - j, bi - i);
}

// ---------- herd and flock species ----------
/**
 * Loose group following for herd and flock species. comfort: m from the group centre inside which there is no pull; sep: m inside which
 * neighbours push apart; coh, align, sepW: weights against the wander vector (weight 1); catchUp: top speed-up for a straggler (fraction).
 * All illustrative.
 */
export const HERD = Object.freeze({
  'american-bison': { comfort: 22, sep: 6, coh: 0.9, align: 0.5, sepW: 1.6, catchUp: 0.6 }, // illustrative
  pronghorn: { comfort: 35, sep: 8, coh: 0.8, align: 0.6, sepW: 1.4, catchUp: 0.5 }, // illustrative
  'horned-lark': { comfort: 12, sep: 2.5, coh: 0.7, align: 0.4, sepW: 1.2, catchUp: 0.5 }, // illustrative
  ...SAV.HERD, // savanna entries (src/savanna/tables.js); ids never overlap
  ...REEF.HERD, // reef schools (src/reef/tables.js)
  ...AMZ.HERD, // amazon flocks and the tamarin group (src/amazon/tables.js)
  ...ARC.HERD, // arctic entries (src/arctic/tables.js)
  ...RIV.HERD, // river entries (src/river/tables.js)
  ...DES.HERD, // desert entries (src/desert/tables.js)
  ...MG.HERD, // mangrove entries (src/mangrove/tables.js)
  ...TE.HERD, // top end entries (src/topend/tables.js)
});
export const ALIGN_R_M = 60; // illustrative: neighbours within this share a heading
export const NBR_REFRESH_S = 0.5; // illustrative: neighbour summaries are recomputed this often

/**
 * Neighbour summary for animal `i` of a same-species list `grp` ({x, y, hd, resting}): centroid within `herdR`, mean heading of
 * moving neighbours within ALIGN_R_M, separation push from those within `sep`, and the count of resting neighbours within 40 m.
 */
export function neighbourSummary(grp, i, herdR, sep) {
  const a = grp[i];
  let cx = 0, cy = 0, n = 0, hx = 0, hy = 0, hn = 0, sx = 0, sy = 0, rest = 0;
  for (let k = 0; k < grp.length; k++) {
    if (k === i) continue;
    const b = grp[k];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d > herdR) continue;
    cx += b.x; cy += b.y; n++;
    if (b.resting) { if (d <= 40) rest++; continue; } // illustrative: bedding synchrony range
    if (d <= ALIGN_R_M) { hx += Math.cos(b.hd); hy += Math.sin(b.hd); hn++; }
    if (d < sep && d > 1e-6) { const w = (sep - d) / sep; sx -= (dx / d) * w; sy -= (dy / d) * w; }
  }
  return { n, cx: n ? cx / n : a.x, cy: n ? cy / n : a.y, hx: hn ? hx / hn : 0, hy: hn ? hy / hn : 0, sx, sy, rest };
}

/**
 * Steering vector from the neighbour summary: cohesion (beyond `comfort`), alignment and separation, unit-ish scale.
 * Returns { x, y, lag } where lag in [0, 1] says how far outside the comfort zone the animal is (0 = inside).
 */
export function flockVector(P, nb, ax, ay) {
  if (!nb || !nb.n) return { x: 0, y: 0, lag: 0 };
  const dx = nb.cx - ax, dy = nb.cy - ay, d = Math.hypot(dx, dy) || 1;
  const lag = Math.min(1, Math.max(0, (d - P.comfort) / P.comfort));
  return {
    x: (dx / d) * P.coh * lag + nb.hx * P.align + nb.sx * P.sepW,
    y: (dy / d) * P.coh * lag + nb.hy * P.align + nb.sy * P.sepW,
    lag,
  };
}

// ---------- flight shapes ----------
export const FLIGHT = Object.freeze({
  JINK_OFF_RAD: [0.35, 0.7], // illustrative: zig-zag offset either side of the line to refuge (small prey)
  JINK_EVERY_S: [0.3, 0.7], // illustrative: time between direction flips
  JINK_END_M: 5, // illustrative: the zig-zag straightens out this close to the refuge
  CURVE_RATE: 0.1, // illustrative: pronghorn-style long arc: rad of drift per second away from the threat line
  CURVE_MAX: 0.9, // illustrative: largest bend of the arc, rad
  COAST_S: { heavy: 4, ungulate: 6, canid: 3, small: 1.2, bird: 1, raptor: 2, snake: 1 }, // illustrative: flight carries on, slowing, after fear drops
  COAST_START: 0.7, // illustrative: speed at the end of the flight, as a fraction of flight speed, when the coast begins
  THREAT_SOFT_M: 15, // illustrative: threats nearer than this all weigh about the same (keeps the away vector finite and steady)
  REAIM_RATE: 0.7, // illustrative: a runner re-aims its flight bearing at most this fast, rad/s (it commits to a line, no flip-flop)
  HOLD_M: 12, // illustrative: with a threat this close (a raptor stooping onto it) the runner keeps its line instead of re-aiming
  EDGE_SLIDE_M: 60, // illustrative: within this of the frame edge the flight line bends to run along the edge
});

/**
 * Flight vector away from every threat in `threats` ({x, y, w}): unit away vectors weighted by w / (d^2 + THREAT_SOFT_M^2), so the
 * nearest and most dangerous dominate but the answer does not jump when two threats swap places as "nearest".
 * Returns { x, y, near } (near = distance to the closest threat, Infinity when there is none; x = y = 0 when they cancel).
 */
export function fleeVector(ax, ay, threats) {
  let x = 0, y = 0, near = Infinity;
  const s2 = FLIGHT.THREAT_SOFT_M * FLIGHT.THREAT_SOFT_M;
  for (const t of threats) {
    const dx = ax - t.x, dy = ay - t.y, d = Math.hypot(dx, dy);
    if (d < near) near = d;
    if (d < 1e-6) continue;
    const w = (t.w === undefined ? 1 : t.w) / (d * d + s2);
    x += (dx / d) * w; y += (dy / d) * w;
  }
  return { x, y, near };
}

const fadeOutward = (vx, vy, x, y, lo, hi, margin) => {
  const k = (d) => Math.max(0, Math.min(1, d / margin));
  if (vx < 0 && x - lo < margin) vx *= k(x - lo); else if (vx > 0 && hi - x < margin) vx *= k(hi - x);
  if (vy < 0 && y - lo < margin) vy *= k(y - lo); else if (vy > 0 && hi - y < margin) vy *= k(hi - y);
  return [vx, vy];
};
/**
 * Bend heading `ang` so it runs along a square frame edge [lo, hi] instead of into it: within `margin` of a wall the outward part of
 * the direction fades to nothing at the wall. A line aimed square at a wall turns along it toward `side` (+1 or -1); deep in a
 * corner it heads for the frame centre. Returns `ang` unchanged away from the edge.
 */
export function slideAlongEdge(ang, x, y, lo, hi, side = 1, margin = FLIGHT.EDGE_SLIDE_M) {
  const c = Math.cos(ang), s = Math.sin(ang);
  let [vx, vy] = fadeOutward(c, s, x, y, lo, hi, margin);
  if (vx === c && vy === s) return ang;
  if (Math.hypot(vx, vy) < 0.25) { // aimed square at the wall: take the tangent
    [vx, vy] = fadeOutward(-s * side, c * side, x, y, lo, hi, margin);
    if (Math.hypot(vx, vy) < 0.25) return Math.atan2((lo + hi) / 2 - y, (lo + hi) / 2 - x);
  }
  return Math.atan2(vy, vx);
}
/** Species that jink toward refuge (small prey with a burrow or cover): burrow and shrub refuge users. */
export const JINKS = Object.freeze(['black-tailed-prairie-dog', 'thirteen-lined-ground-squirrel', 'black-footed-ferret', 'american-badger', 'swift-fox', 'burrowing-owl', 'western-meadowlark', 'loggerhead-shrike', ...SAV.JINKS, ...REEF.JINKS, ...AMZ.JINKS, ...DES.JINKS, ...MG.JINKS]);

// ---------- foraging bouts ----------
/** Step-and-feed cycles: [step s range, feed s range]. Grazers move a few paces then lower the head; illustrative. */
export const BOUT = Object.freeze({
  'american-bison': [[3, 8], [5, 14]], // illustrative
  pronghorn: [[3, 7], [4, 11]], // illustrative
  'black-tailed-prairie-dog': [[1.5, 4], [3, 9]], // illustrative
  'thirteen-lined-ground-squirrel': [[1, 3], [2, 6]], // illustrative
  'western-meadowlark': [[0.8, 2], [1, 3]], // illustrative
  'grasshopper-sparrow': [[0.6, 1.5], [1, 3]], // illustrative
  'horned-lark': [[0.6, 1.5], [1, 3]], // illustrative
  'mountain-plover': [[0.6, 1.5], [1, 3]], // illustrative
  coyote: [[10, 25], [0.5, 2]], // illustrative: a searching trot with short sniffing stops
  'swift-fox': [[4, 10], [1, 3]], // illustrative
  'american-badger': [[3, 8], [3, 9]], // illustrative
  ...SAV.BOUT, // savanna entries (src/savanna/tables.js); ids never overlap
  ...REEF.BOUT, // reef entries
  ...AMZ.BOUT, // amazon entries
  ...ARC.BOUT, // arctic entries
  ...RIV.BOUT, // river entries (src/river/tables.js)
  ...DES.BOUT, // desert entries (src/desert/tables.js)
  ...MG.BOUT, // mangrove entries (src/mangrove/tables.js)
  ...TE.BOUT, // top end entries (src/topend/tables.js)
});

// ---------- rest ----------
/**
 * Rest bouts, time-compressed (illustrative). every: s between bouts (drawn per animal), dur: bout length, rise: s to get up when
 * disturbed (a bedded bison is slower to rise than a lark), wakeF: fear above which a rester gets up, flushF: nothing here; the sim's
 * flee test decides. kind names the posture for animation: bed (lie down, ruminate), curl (curled up), sun (sunbathe, upright and still),
 * loaf (feathers fluffed, bird sits).
 */
export const REST = Object.freeze({
  'american-bison': { every: [150, 420], dur: [40, 110], rise: 2.2, wakeF: 0.12, kind: 'bed' }, // illustrative
  pronghorn: { every: [140, 380], dur: [30, 90], rise: 1.2, wakeF: 0.1, kind: 'bed' }, // illustrative
  coyote: { every: [160, 420], dur: [35, 100], rise: 1.0, wakeF: 0.1, kind: 'curl' }, // illustrative
  'swift-fox': { every: [150, 400], dur: [35, 90], rise: 0.8, wakeF: 0.1, kind: 'curl' }, // illustrative
  'american-badger': { every: [150, 400], dur: [35, 90], rise: 0.8, wakeF: 0.1, kind: 'curl' }, // illustrative
  'black-tailed-prairie-dog': { every: [70, 220], dur: [15, 50], rise: 0.3, wakeF: 0.15, kind: 'sun' }, // illustrative
  'thirteen-lined-ground-squirrel': { every: [70, 220], dur: [12, 40], rise: 0.3, wakeF: 0.15, kind: 'sun' }, // illustrative
  'western-meadowlark': { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  'grasshopper-sparrow': { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  'horned-lark': { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  'mountain-plover': { every: [60, 200], dur: [10, 35], rise: 0.2, wakeF: 0.15, kind: 'loaf' }, // illustrative
  'burrowing-owl': { every: [60, 200], dur: [15, 50], rise: 0.3, wakeF: 0.15, kind: 'loaf' }, // illustrative
  ...SAV.REST, // savanna entries (src/savanna/tables.js); ids never overlap
  ...REEF.REST, // reef entries
  ...AMZ.REST, // amazon entries
  ...ARC.REST, // arctic entries
  ...RIV.REST, // river entries (src/river/tables.js)
  ...DES.REST, // desert entries (src/desert/tables.js)
  ...MG.REST, // mangrove entries (src/mangrove/tables.js)
  ...TE.REST, // top end entries (src/topend/tables.js)
});
export const REST_SYNC_S = 8; // illustrative: a herd animal with a resting neighbour beds down within this long
export const REST_MIN_THIRST_S = 10; // illustrative: no new rest bout when a drink is due sooner than this

/** A value in [lo, hi] from a unit random number. */
export const lerpRange = (r, u) => r[0] + (r[1] - r[0]) * u;
