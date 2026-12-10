// P2-R0 Ring 0: the 200 m x 200 m core, the center of an active black-tailed prairie dog colony (1 m LOD).
// Structural dominance (RESEARCH §5): the colony clips vegetation short and builds mounds, which set sightlines and refuge.
// Every number below is illustrative unless noted; nothing here is surveyed.
import { Cover, Profile, DEFAULT_SEED, mulberry32 } from '../contracts.js';
import { sampleBaseInner as sampleBase } from './base.js'; // 2 km frame: rings 0-4 keep generating against the original 1 km ground
import { TERRAIN_SOURCE } from './source.js';

// ---------- Illustrative constants ----------
export const CLIP = { x: 3, y: -2, r: 95 }; // illustrative: clipped zone; x+r = 98 < 100 keeps it inside ring 0
export const DENSITY_PER_HA = 70; // mounds/ha; RESEARCH §10: Conata Basin 119/ha, general range 50-123 entrances/ha; below Conata because not every entrance carries a mound; exact value illustrative
export const MIN_SPACING = 1.5; // m between mound centers (illustrative)
const CLIP_VEG = 0.05; // m, illustrative (PLAN §4 range 0.03-0.08)
const CLIP_SOFT = 15; // m, edge fade of the clip zone
const MOUND_MARGIN = 2; // illustrative: mounds sit this far inside the clip edge
const N_PARENTS = 12; // illustrative: clump centers
const CLUMP_SIGMA = 7; // illustrative: m, spread of a clump
const BACKGROUND_FRAC = 0.15; // illustrative: share of mounds placed uniformly
const DOME_FRAC = 0.55; // illustrative: share of dome (vs crater) mounds
const WALLOW = { x: -32, y: 24, r: 2.3, dh: -0.3 }; // illustrative position; r 2-2.5, dh -0.3
const FORBS = [ // illustrative: forb patches near the clip edge where clipping is lighter
  { x: 72, y: 38, r: 6 },
  { x: -60, y: -58, r: 7 },
  { x: 18, y: 80, r: 5 },
  { x: -78, y: 30, r: 5.5 },
];
// RESEARCH §10 (Cincotta 1989): dome = primary entrance, wide base, low and rounded; crater = secondary entrance, narrow foundation, steep and taller.
// Mounds reach 1 m tall and 2.5 m across (>50 cm common in older colonies). Heights within each type are illustrative.
const CRATER = { rMin: 0.5, rMax: 0.9, dhMin: 0.3, dhMax: 0.6 };
const DOME = { rMin: 0.9, rMax: 1.25, dhMin: 0.15, dhMax: 0.35 };

let cache = null;

/** @returns {import('../contracts.js').Feature[]} */
export function features() {
  if (!cache) cache = build();
  return cache.slice();
}

function build() {
  const rng = mulberry32(DEFAULT_SEED);
  const out = [];
  out.push({ kind: 'colony_clip', x: CLIP.x, y: CLIP.y, r: CLIP.r, profile: Profile.DISC, dh: 0,
    cover: Cover.COLONY_CLIPPED, veg: CLIP_VEG, soft: CLIP_SOFT, z: 0 });
  for (const f of FORBS) {
    out.push({ kind: 'forb_patch', x: f.x, y: f.y, r: f.r, profile: Profile.DISC, dh: 0,
      cover: Cover.MIXEDGRASS, veg: 0.25, soft: 2, z: 1 });
  }
  // Bison wallow: a smooth bowl (negative dome) so the rim is continuous.
  out.push({ kind: 'wallow', x: WALLOW.x, y: WALLOW.y, r: WALLOW.r, profile: Profile.DOME, dh: WALLOW.dh,
    cover: Cover.WALLOW, veg: 0, z: 3 });

  // Burrow mounds: clumped (Gaussian clusters around parents plus a uniform background), dart-throwing for spacing.
  const area = Math.PI * CLIP.r * CLIP.r;
  const target = Math.round((DENSITY_PER_HA * area) / 1e4);
  const limit = CLIP.r - MOUND_MARGIN;
  const disc = (rad) => {
    const a = rng() * 2 * Math.PI, d = Math.sqrt(rng()) * rad;
    return [CLIP.x + d * Math.cos(a), CLIP.y + d * Math.sin(a)];
  };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
  const parents = Array.from({ length: N_PARENTS }, () => disc(limit - 10));
  const obstacles = [WALLOW, ...FORBS];
  const mounds = [];
  let guard = 0;
  while (mounds.length < target && guard++ < target * 400) {
    let x, y;
    if (rng() < BACKGROUND_FRAC) [x, y] = disc(limit);
    else {
      const p = parents[Math.floor(rng() * parents.length)];
      x = p[0] + CLUMP_SIGMA * gauss();
      y = p[1] + CLUMP_SIGMA * gauss();
    }
    if (Math.hypot(x - CLIP.x, y - CLIP.y) > limit) continue;
    if (obstacles.some((o) => Math.hypot(x - o.x, y - o.y) < o.r + 1.5)) continue;
    if (mounds.some((m) => Math.hypot(x - m.x, y - m.y) < MIN_SPACING)) continue;
    const dome = rng() < DOME_FRAC;
    const t = dome ? DOME : CRATER;
    mounds.push({
      kind: dome ? 'burrow_mound_dome' : 'burrow_mound_crater', x, y,
      r: t.rMin + rng() * (t.rMax - t.rMin),
      profile: dome ? Profile.DOME : Profile.CRATER,
      dh: t.dhMin + rng() * (t.dhMax - t.dhMin),
      cover: Cover.MOUND, veg: 0, z: 2,
    });
  }
  // '3dep' mode (SITE.md §9): the measured DTM already resolves real mounds, so these keep their position, radius,
  // profile and Cover.MOUND (sim.js reads that cover as the burrow refuge) but add no height of their own.
  // dh is zeroed only after the loop, so the RNG draws, and with them every position and size, match procedural mode.
  if (TERRAIN_SOURCE === '3dep') for (const m of mounds) m.dh = 0;
  return out.concat(mounds);
}

const isMound = (f) => f.kind.startsWith('burrow_mound');
const inBounds = (x, y) => Math.abs(x) < 99 && Math.abs(y) < 99;
const dry = (x, y) => inBounds(x, y) && sampleBase(x, y).cover !== Cover.WATER;

/** @returns {import('../contracts.js').Animal[]} */
export function spawn(rng) {
  const mounds = features().filter(isMound);
  const out = [];
  const pick = () => mounds[Math.floor(rng() * mounds.length)];
  const near = (m, rad) => {
    for (let k = 0; k < 30; k++) {
      const a = rng() * 2 * Math.PI, d = Math.sqrt(rng()) * rad;
      const x = m.x + d * Math.cos(a), y = m.y + d * Math.sin(a);
      if (dry(x, y)) return [x, y];
    }
    return [m.x, m.y];
  };
  const state = () => (rng() < 0.6 ? 'forage' : 'idle');

  const coteries = 5 + Math.floor(rng() * 3); // 5-7
  for (let c = 0; c < coteries; c++) {
    const home = pick();
    const n = 3 + Math.floor(rng() * 6); // 3-8
    for (let i = 0; i < n; i++) {
      const [x, y] = near(home, 8);
      out.push({ id: `r0-prairie-dog-c${c}-a${i}`, speciesId: 'black-tailed-prairie-dog', x, y, state: state() });
    }
  }
  const used = new Set();
  for (let i = 0; i < 2; i++) {
    let m;
    do m = pick(); while (used.has(m));
    used.add(m);
    out.push({ id: `r0-owl-${i}`, speciesId: 'burrowing-owl', x: m.x, y: m.y, alt: 0, state: 'idle' });
  }
  const larks = 3 + Math.floor(rng() * 4); // 3-6
  const inClip = (rad) => {
    for (let k = 0; k < 50; k++) {
      const a = rng() * 2 * Math.PI, d = Math.sqrt(rng()) * rad;
      const x = CLIP.x + d * Math.cos(a), y = CLIP.y + d * Math.sin(a);
      if (dry(x, y)) return [x, y];
    }
    return [CLIP.x, CLIP.y];
  };
  for (let i = 0; i < larks; i++) {
    const [x, y] = inClip(85);
    out.push({ id: `r0-lark-${i}`, speciesId: 'horned-lark', x, y, state: state() });
  }
  const [px, py] = inClip(85);
  out.push({ id: 'r0-plover-0', speciesId: 'mountain-plover', x: px, y: py, state: state() });
  return out;
}
