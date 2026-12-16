// Ring 4: the outer upland (square annulus, max(|x|,|y|) >= 400, 10 m LOD).
// Eroded breaks and sandstone outcrops, dead cottonwood snags, and the raptors, ungulates and
// songbirds that use them. No human structures: perches are snags and rock only.
import { Cover, Profile, LANDMARKS, DEFAULT_SEED, mulberry32 } from '../contracts.js';
const FRAME_MIN = -500, FRAME_MAX = 500; // the original 1 km frame (ring 4's generator is frozen to it; the contract frame is now 2 km)
import { sampleBaseInner as sampleBase, creekPath, distanceToInnerCreek as distanceToCreek } from './base.js'; // 2 km frame: rings 0-4 keep generating against the original 1 km ground and creek

// ---- illustrative constants ----
const RING_INNER = 400; // ring 4 begins at max(|x|,|y|) = 400 (contract)
const EDGE_PAD = 1; // m of margin kept inside ring and frame
const CREEK_MIN_OUTCROP = 30; // m, outcrops stay this far from the creek
const N_BREAKS_CLUSTERS = 7; // outcrop clusters around the breaks landmark (illustrative)
const BREAKS_SPREAD = 55; // m, cluster-centre scatter around LANDMARKS.breaks (illustrative)
const N_SCATTER_CLUSTERS = 4; // sprinkled elsewhere in ring 4 (illustrative)
const N_LEDGES = 4; // chains of 3-6 outcrops (illustrative)
const N_SNAGS_CREEK = 7; // snags 15-50 m from the creek
const N_SNAGS_UPLAND = 4; // isolated snags on the upland
const SNAG_CREEK_RANGE = [15, 50];
const SEED = DEFAULT_SEED + 4004;

// ---- badlands micro-drainage at the breaks (REALISM #4) ----
// Qualitative source: REALISM §3 / RESEARCH §10, badlands drainage density 48-464 km/km2 (dense dendritic rill and gully nets).
// Chains of small negative bowls (DOME with negative dh, like a wallow) along branching downhill paths. All sizes illustrative.
const SEED_BADLANDS = DEFAULT_SEED + 4104; // illustrative
const BOWL_CREEK_CLEAR = 12; // m beyond the bowl radius: badlands drain toward the creek but never into its water (illustrative)
const N_TRUNKS = 5; // illustrative: main gullies around the breaks landmark
const TRUNK_LEN = [70, 110]; // m, illustrative
const BRANCH_PER_TRUNK = [4, 7]; // illustrative: tributaries per trunk
const BRANCH_LEN = [25, 55]; // m, illustrative
const BRANCH_ANGLE = [0.6, 1.1]; // rad off the parent heading, illustrative
const GULLY_R = [2, 6]; // m, illustrative: 4-12 m wide so some show at 10 m cells
const GULLY_DH = [-2, -1.2]; // m, illustrative: overlaps are limited by BOWL_OVERLAP so the summed depth stays <= 3 m
const RILL_R = [1, 2.5]; // m, illustrative
const RILL_DH = [-1.5, -0.3]; // m, illustrative
const BOWL_OVERLAP = 0.8; // illustrative: a bowl is skipped if closer than this x (r1 + r2) to another bowl (limits additive depth)
const CHAIN_STEP = 1.4; // illustrative: chain spacing in radii, so neighbouring bowls barely overlap
const N_SOD = 5; // illustrative: sod-table remnants (grass-capped flat tops)
const SOD_R = [3, 7]; // m, illustrative
const SOD_DH = [0.5, 1.5]; // m, illustrative
const SOD_VEG = 0.4; // m, illustrative mixed-grass cap
const BADLANDS_SPREAD = 70; // m, illustrative: how far from the landmark the net starts

// ---- terracettes (REALISM #9) ----
// Contour-parallel steps. Origin is debated, so this code attributes them to no animal. All values unverified / illustrative.
const N_TERRACETTE_PATCHES = 3; // illustrative
const TERRACETTE_ROWS = 4; // illustrative: steps stacked up the slope per patch
const TERRACETTE_LEN = 9; // illustrative: features per row along the contour
const TERRACETTE_R = 1; // m, illustrative
const TERRACETTE_DH = [0.3, 0.5]; // m, unverified (REALISM survey)
const TERRACETTE_SPACING = [1, 2]; // m between steps up the slope, unverified
const TERRACETTE_SLOPE_TARGET = 0.176; // rise/run, ~10 deg. Unverified, illustrative (REALISM #9 proposes ~25 deg, itself unverified; RESEARCH §10: no procedural ring-4 slope reaches 10 deg); if nothing reaches it the steepest ring-4 zones are used
const TERRACETTE_SLOPE_FLOOR = 0.08; // rise/run, ~4.6 deg: never place on flatter ground, illustrative
const TERRACETTE_CREEK_CLEAR = 40; // m, illustrative

const inside = (x, y, r) => {
  const m = Math.max(Math.abs(x), Math.abs(y));
  return m - r >= RING_INNER + EDGE_PAD && Math.min(x, y) - r >= FRAME_MIN + EDGE_PAD &&
    Math.max(x, y) + r <= FRAME_MAX - EDGE_PAD &&
    // the square footprint must not dip into the inner rings on either axis
    (Math.abs(x) - r >= RING_INNER + EDGE_PAD || Math.abs(y) - r >= RING_INNER + EDGE_PAD);
};

let cache = null;

function build() {
  const rng = mulberry32(SEED);
  const R = (a, b) => a + (b - a) * rng();
  const out = [];
  const outcropOk = (x, y, r) => inside(x, y, r) && distanceToCreek(x, y) >= CREEK_MIN_OUTCROP + r;
  const outcrop = (x, y, r, dh) => {
    if (!outcropOk(x, y, r)) return false;
    out.push({ kind: 'outcrop', x, y, r, profile: rng() < 0.5 ? Profile.CONE : Profile.DOME, dh,
      cover: Cover.ROCK, veg: 0, z: 2 });
    return true;
  };

  // Clusters
  const cluster = (cx, cy) => {
    const n = 3 + Math.floor(rng() * 4);
    for (let i = 0, tries = 0; i < n && tries < 60; tries++) {
      const a = R(0, Math.PI * 2), d = R(0, 22);
      if (outcrop(cx + Math.cos(a) * d, cy + Math.sin(a) * d, R(3, 10), R(1, 3))) i++;
    }
  };
  const b = LANDMARKS.breaks;
  for (let i = 0, t = 0; i < N_BREAKS_CLUSTERS && t < 400; t++) {
    const x = b.x + R(-BREAKS_SPREAD, BREAKS_SPREAD), y = b.y + R(-BREAKS_SPREAD, BREAKS_SPREAD);
    if (outcropOk(x, y, 12)) { cluster(x, y); i++; }
  }
  for (let i = 0, t = 0; i < N_SCATTER_CLUSTERS && t < 800; t++) {
    const x = R(FRAME_MIN, FRAME_MAX), y = R(FRAME_MIN, FRAME_MAX);
    if (Math.hypot(x - b.x, y - b.y) > 120 && outcropOk(x, y, 12)) { cluster(x, y); i++; }
  }
  // Ledges: chains of 3-6 overlapping small outcrops
  for (let i = 0, t = 0; i < N_LEDGES && t < 400; t++) {
    const near = i < 2;
    const x = near ? b.x + R(-70, 70) : R(FRAME_MIN, FRAME_MAX);
    const y = near ? b.y + R(-70, 70) : R(FRAME_MIN, FRAME_MAX);
    const n = 3 + Math.floor(rng() * 4), a = R(0, Math.PI * 2);
    const pts = [];
    let ok = true, r0 = R(3, 5);
    for (let k = 0; k < n; k++) {
      const px = x + Math.cos(a) * k * r0 * 1.4, py = y + Math.sin(a) * k * r0 * 1.4;
      if (!outcropOk(px, py, r0)) { ok = false; break; }
      pts.push([px, py]);
    }
    if (!ok) continue;
    for (const [px, py] of pts) outcrop(px, py, r0 * R(0.9, 1.1), R(1.5, 3));
    i++;
  }

  // Snags
  const snag = (x, y) => {
    if (!inside(x, y, 1.5)) return false;
    out.push({ kind: 'snag', x, y, r: R(1, 1.5), profile: Profile.CONE, dh: 0, cover: Cover.SNAG,
      veg: R(6, 12), z: 3 });
    return true;
  };
  const inRing4 = creekPath.filter((p) => inside(p.x, p.y, 2));
  for (let i = 0, t = 0; i < N_SNAGS_CREEK && inRing4.length && t < 2000; t++) {
    const p = inRing4[Math.floor(rng() * inRing4.length)];
    const a = R(0, Math.PI * 2), d = R(...SNAG_CREEK_RANGE);
    const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
    const dc = distanceToCreek(x, y);
    if (dc >= SNAG_CREEK_RANGE[0] && dc <= SNAG_CREEK_RANGE[1] && snag(x, y)) i++;
  }
  for (let i = 0, t = 0; i < N_SNAGS_UPLAND && t < 2000; t++) {
    const x = R(FRAME_MIN, FRAME_MAX), y = R(FRAME_MIN, FRAME_MAX);
    if (distanceToCreek(x, y) > 80 && snag(x, y)) i++;
  }
  badlands(out);
  terracettes(out);
  return out;
}

// Ground slope (rise/run) of the base surface by central differences.
function slopeAt(x, y) {
  const gx = (sampleBase(x + 3, y).dtm - sampleBase(x - 3, y).dtm) / 6, gy = (sampleBase(x, y + 3).dtm - sampleBase(x, y - 3).dtm) / 6;
  return { s: Math.hypot(gx, gy), gx, gy };
}

function badlands(out) {
  const rng = mulberry32(SEED_BADLANDS);
  const R = (a, b) => a + (b - a) * rng();
  const b = LANDMARKS.breaks;
  const bowls = [];
  const bowl = (x, y, r, dh, kind) => {
    if (!inside(x, y, r) || distanceToCreek(x, y) < BOWL_CREEK_CLEAR + r) return false;
    if (bowls.some((o) => Math.hypot(o.x - x, o.y - y) < BOWL_OVERLAP * (o.r + r))) return false;
    const f = { kind, x, y, r, profile: Profile.DOME, dh, cover: Cover.ROCK, veg: 0, z: 1 };
    bowls.push(f); out.push(f);
    return true;
  };
  // walk a path downhill (with wander); returns the polyline
  const walk = (x, y, heading, len, gully) => {
    const pts = [[x, y]];
    let acc = 0;
    while (acc < len) {
      const r = gully ? R(...GULLY_R) : R(...RILL_R);
      const step = r * CHAIN_STEP;
      const g = slopeAt(x, y);
      const gl = g.s || 1;
      const dh = Math.hypot(Math.cos(heading), Math.sin(heading));
      // blend the current heading with the local downhill direction
      const hx = Math.cos(heading) / dh + (-g.gx / gl) * 0.5, hy = Math.sin(heading) / dh + (-g.gy / gl) * 0.5;
      heading = Math.atan2(hy, hx) + R(-0.25, 0.25);
      let nx = x + Math.cos(heading) * step, ny = y + Math.sin(heading) * step, tries = 0;
      // turn away from the ring edge / frame edge instead of leaving the ring
      while (!inside(nx, ny, r) && tries++ < 8) {
        heading += (tries % 2 ? 1 : -1) * 0.5 * tries;
        nx = x + Math.cos(heading) * step; ny = y + Math.sin(heading) * step;
      }
      if (!inside(nx, ny, r)) break;
      x = nx; y = ny;
      acc += step;
      if (gully) bowl(x, y, r, R(...GULLY_DH), 'gully'); else bowl(x, y, r, R(...RILL_DH), 'rill');
      pts.push([x, y]);
    }
    return { pts, heading };
  };
  for (let t = 0, made = 0; made < N_TRUNKS && t < 200; t++) {
    const sx = b.x + R(-BADLANDS_SPREAD, BADLANDS_SPREAD), sy = b.y + R(-BADLANDS_SPREAD, BADLANDS_SPREAD);
    if (!inside(sx, sy, 8)) continue;
    const g = slopeAt(sx, sy);
    const h0 = Math.atan2(-g.gy, -g.gx);
    const trunk = walk(sx, sy, h0, R(...TRUNK_LEN), true);
    made++;
    const nb = Math.round(R(...BRANCH_PER_TRUNK));
    for (let k = 0; k < nb; k++) {
      const at = trunk.pts[Math.floor(R(2, Math.max(3, trunk.pts.length - 1)))];
      const side = rng() < 0.5 ? -1 : 1;
      const p = at || trunk.pts[0];
      const sub = walk(p[0], p[1], h0 + side * R(...BRANCH_ANGLE), R(...BRANCH_LEN), rng() < 0.4);
      // second-order rills off tributaries
      if (sub.pts.length > 4 && rng() < 0.7) {
        const q = sub.pts[Math.floor(sub.pts.length / 2)];
        walk(q[0], q[1], h0 - side * R(...BRANCH_ANGLE), R(12, 25), false);
      }
    }
  }
  // Sod-table remnants: grass-capped flat tops between the channels.
  for (let i = 0, t = 0; i < N_SOD && t < 400; t++) {
    const x = b.x + R(-BADLANDS_SPREAD, BADLANDS_SPREAD), y = b.y + R(-BADLANDS_SPREAD, BADLANDS_SPREAD), r = R(...SOD_R);
    if (!inside(x, y, r) || distanceToCreek(x, y) < CREEK_MIN_OUTCROP + r) continue;
    if (out.some((f) => Math.hypot(f.x - x, f.y - y) < f.r + r + 2)) continue;
    out.push({ kind: 'sod_table', x, y, r, profile: Profile.DISC, dh: R(...SOD_DH), cover: Cover.MIXEDGRASS, veg: SOD_VEG, soft: 1, z: 1 });
    i++;
  }
}

function terracettes(out) {
  const rng = mulberry32(DEFAULT_SEED + 4204);
  const R = (a, b) => a + (b - a) * rng();
  // candidate sites: the steepest ring-4 zones (10 m grid), away from the creek
  const cand = [];
  for (let x = -495; x < 500; x += 10) {
    for (let y = -495; y < 500; y += 10) {
      if (!inside(x, y, 10) || distanceToCreek(x, y) < TERRACETTE_CREEK_CLEAR) continue;
      const g = slopeAt(x, y);
      if (g.s >= TERRACETTE_SLOPE_FLOOR) cand.push({ x, y, ...g });
    }
  }
  cand.sort((a, c) => c.s - a.s);
  const sites = [];
  for (const c of cand) {
    if (sites.length >= N_TERRACETTE_PATCHES) break;
    if (sites.every((q) => Math.hypot(q.x - c.x, q.y - c.y) > 40)) sites.push(c);
  }
  for (const c of sites) {
    const gl = c.s || 1;
    const ux = -c.gx / gl, uy = -c.gy / gl; // downhill unit vector
    const cx = -uy, cy = ux; // contour unit vector
    const last = TERRACETTE_ROWS * TERRACETTE_SPACING[1] + 2;
    const dir = inside(c.x - ux * last, c.y - uy * last, TERRACETTE_R + 6) ? 1 : -1; // stack up the slope, or down it if that would leave the ring
    let off = 0;
    for (let row = 0; row < TERRACETTE_ROWS; row++) {
      off += dir * R(...TERRACETTE_SPACING); // step spacing along the slope, unverified
      for (let k = 0; k < TERRACETTE_LEN; k++) {
        const along = (k - TERRACETTE_LEN / 2) * TERRACETTE_R * 1.6;
        const x = c.x + cx * along - ux * off, y = c.y + cy * along - uy * off; // off > 0 goes uphill
        if (!inside(x, y, TERRACETTE_R) || sampleBase(x, y).cover === Cover.WATER) continue;
        out.push({ kind: 'terracette', x, y, r: TERRACETTE_R, profile: Profile.CONE, dh: R(...TERRACETTE_DH), z: 1 }); // height only: cover and veg stay as the base
      }
    }
  }
}

/** @returns {import('../contracts.js').Feature[]} */
export function features() {
  if (!cache) cache = build();
  return cache.map((f) => ({ ...f }));
}

// Merge rule (contract, PLAN §2): highest z wins, base WATER always wins unless the feature is WATER.
function coverAt(feats, x, y) {
  const base = sampleBase(x, y);
  if (base.cover === Cover.WATER) return Cover.WATER;
  let best = null;
  for (const f of feats) {
    if (Math.abs(x - f.x) < f.r && Math.abs(y - f.y) < f.r && Math.hypot(x - f.x, y - f.y) < f.r &&
      f.cover !== undefined && (!best || (f.z || 0) > (best.z || 0))) best = f;
  }
  return best ? best.cover : base.cover;
}

/** @returns {import('../contracts.js').Animal[]} */
export function spawn(rng) {
  const feats = features();
  const R = (a, b) => a + (b - a) * rng();
  const RI = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const snags = feats.filter((f) => f.kind === 'snag');
  const outs = feats.filter((f) => f.kind === 'outcrop');
  const out = [];
  const add = (sp, n, x, y, extra) => out.push({ id: `r4-${sp}-${n}`, speciesId: sp, x, y, ...extra });
  const free = (x, y, pad = 1) => inside(x, y, pad) && coverAt(feats, x, y) !== Cover.WATER;
  const open = () => {
    for (let t = 0; t < 5000; t++) {
      const x = R(FRAME_MIN, FRAME_MAX), y = R(FRAME_MIN, FRAME_MAX);
      if (free(x, y, 2)) return [x, y];
    }
    return [-450, 450];
  };
  const near = (f, spread) => {
    for (let t = 0; t < 200; t++) {
      const a = R(0, Math.PI * 2), d = R(f.r + 1, f.r + spread);
      const x = f.x + Math.cos(a) * d, y = f.y + Math.sin(a) * d;
      if (free(x, y, 1)) return [x, y];
    }
    return [f.x, f.y];
  };

  const nh = RI(1, 2);
  for (let i = 0; i < nh && i < snags.length; i++) {
    const s = snags[(i * 5 + Math.floor(rng() * snags.length)) % snags.length];
    add('ferruginous-hawk', i, s.x, s.y, { alt: s.veg, state: 'perch' });
  }
  { const [x, y] = open(); add('golden-eagle', 0, x, y, { alt: R(80, 150), state: 'idle' }); }
  { const [x, y] = open(); add('northern-harrier', 0, x, y, { alt: R(3, 8), state: 'forage' }); }
  if (outs.length) { const o = outs[Math.floor(rng() * outs.length)]; add('prairie-falcon', 0, o.x, o.y, { alt: o.dh, state: 'perch' }); }
  { const [x, y] = open(); add('coyote', 0, x, y, { state: 'idle' }); const [x2, y2] = free(x + 6, y + 4, 2) ? [x + 6, y + 4] : [x, y]; add('coyote', 1, x2, y2, { state: 'idle' }); }
  { const [cx, cy] = open(); const n = RI(3, 6);
    for (let i = 0; i < n; i++) { let x = cx + R(-25, 25), y = cy + R(-25, 25); if (!free(x, y, 2)) { x = cx; y = cy; } add('pronghorn', i, x, y, { state: 'forage' }); } }
  const nb = RI(4, 8);
  for (let i = 0; i < nb; i++) { const [x, y] = open(); add(i % 2 ? 'western-meadowlark' : 'horned-lark', i, x, y, { state: 'forage' }); }
  if (outs.length) { const o = outs[Math.floor(rng() * outs.length)]; const [x, y] = near(o, 8); add('prairie-rattlesnake', 0, x, y, { state: 'idle' }); }
  return out;
}
