// Desert biome 3-D look (mirrors src/river/scene.js): a sky and light that follow the sim's hour and moon (day, dusk, a moonlit night with a moon disc and
// stars), pale sand, desert pavement, the rocky bajada and the pale wash, the ground layer (sparse bunchgrass), creosote, mesquite, desert willow,
// saguaro and dead mesquite snags, kangaroo-rat mounds with their entrance holes, burrow holes, boulders, the distant ranges on the apron, and the
// signals drawn on the ground (drum ripples, tail-flag markers, ambush rings). The pure parts run in Node and are tested; createDesertScene(THREE, ctx)
// builds the three.js objects and is called by view3d.js only when biome.js ARID is true. Rendering only, never read by the model. Every value is
// illustrative (hand-set for legibility), not measured. Reads `sim.desert()` (docs/DESERT-PLAN.md §8b) defensively: with nothing there it draws the
// static desert at a fixed dusk.
import { Cover, hash2 } from '../contracts.js';
import { Habitat } from './ids.js';
import { sunLight, moonLight } from './clock.js';
import { washAt } from './terrain.js';
import { SNAKE_STATE_RGB, SIGNAL_RGB, ambushMarks, liveDrums, liveFlags, rippleRings } from './map.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mixv = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const toHex = (c) => (Math.round(clamp(c[0], 0, 1) * 255) << 16) | (Math.round(clamp(c[1], 0, 1) * 255) << 8) | Math.round(clamp(c[2], 0, 1) * 255);
const css = (c) => '#' + toHex(c).toString(16).padStart(6, '0');
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const vnoise = (x, y, cell, seed) => {
  const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy);
  let tx = fx - i, ty = fy - j;
  tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const a = hash2(i, j, seed), b = hash2(i + 1, j, seed), c = hash2(i, j + 1, seed), d = hash2(i + 1, j + 1, seed);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
};

// ---------- sky, light and haze: a function of the hour and the moon ----------
/** Fixed hour used when the sim has no desert clock (a dusk: the sun on the horizon). */
export const DEFAULT_HOUR = 19;
export const DEFAULT_MOON = 0.5;
const PAL = Object.freeze({
  day: { top: hex(0x4a82c4), mid: hex(0x9fc2e2), horizon: hex(0xeae2cf) }, // dry, pale-blue sky with a warm dusty horizon
  dusk: { top: hex(0x3a4c86), mid: hex(0xbc7c8c), horizon: hex(0xf59a46) }, // indigo over a rose band and an orange horizon
  newMoon: { top: hex(0x0a1330), mid: hex(0x14224a), horizon: hex(0x22345f) }, // night without the moon: dark blue, starlit
  fullMoon: { top: hex(0x182a5c), mid: hex(0x2c4a86), horizon: hex(0x4a6ba6) }, // moonlit: a lighter blue
});
const LIGHT = Object.freeze({
  sunDay: hex(0xfff6ea), sunDusk: hex(0xffa860), moon: hex(0xb4c8ff),
  hemiSkyDay: hex(0xcfe0f0), hemiGroundDay: hex(0x7a6a4c), hemiSkyNew: hex(0x34467a), hemiSkyFull: hex(0x6c88c4), hemiGroundNew: hex(0x262c44), hemiGroundFull: hex(0x3c4668),
});
/** Palette keys other modules and the tests read: the day sky, as the other biomes' SKY objects. */
export const SKY = Object.freeze({ top: css(PAL.day.top), mid: css(PAL.day.mid), horizon: css(PAL.day.horizon) });
export const FOG_COLOR = toHex(PAL.day.horizon);
export const SUN_COLOR = toHex(LIGHT.sunDay);
export const SUN_INTENSITY = 1.0;
export const HEMI_SKY = toHex(LIGHT.hemiSkyDay);
export const HEMI_GROUND = toHex(LIGHT.hemiGroundDay);
export const HEMI_INTENSITY = 0.62;
/** Shader soil for steep faces and exposed specks: pale desert caliche. */
export const SOIL_RGB = Object.freeze([0.62, 0.52, 0.4]);

const wrapDiff = (h, c) => { let d = (((h % 24) + 24) % 24) - c; if (d > 12) d -= 24; if (d < -12) d += 24; return d; };
const norm = (v) => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
/** Unit direction (x east, y north, z up) of the sun at `hour`: rises in the east at 06:00, crosses the south, sets in the west at 19:00 and runs below the horizon at night. */
export function sunDirAt(hour) {
  const h = ((hour % 24) + 24) % 24;
  const ang = h >= 6 && h <= 19 ? (Math.PI * (h - 6)) / 13 : Math.PI + (Math.PI * (((h - 19) + 24) % 24)) / 11;
  const el = Math.asin(clamp(0.95 * Math.sin(ang), -1, 1));
  const hx = Math.cos(ang), hy = -0.45 * Math.sin(ang), hn = Math.hypot(hx, hy) || 1;
  return norm([(hx / hn) * Math.cos(el), (hy / hn) * Math.cos(el), Math.sin(el)]);
}
/** Unit direction of the moon at `hour` for `phase` (0 new, 0.5 full): transits at 12 + 24 phase hours (clock.js moonLight), so it is up at night when full. */
export function moonDirAt(hour, phase) {
  const th = (2 * Math.PI * wrapDiff(hour, ((12 + 24 * phase) % 24 + 24) % 24)) / 24;
  const alt = Math.cos(th); // sine of the altitude (clock.js)
  const el = Math.asin(clamp(0.85 * alt, -1, 1));
  const hx = -Math.sin(th), hy = -0.4 * Math.abs(Math.cos(th)) - 0.1, hn = Math.hypot(hx, hy) || 1;
  return norm([(hx / hn) * Math.cos(el), (hy / hn) * Math.cos(el), Math.sin(el)]);
}
/**
 * Everything the view needs to light the desert at `hour` with the moon at `phase`: sky colours { top, mid, horizon } and the haze colour (0-1 rgb; the haze is the
 * horizon), the directional light (the sun by day, the moon by night: direction, colour, intensity), the hemisphere light, the moon disc (direction, visibility) and
 * the stars' opacity. A pure function, continuous in the hour.
 */
export function lighting(hour = DEFAULT_HOUR, phase = DEFAULT_MOON) {
  const h = Number.isFinite(hour) ? hour : DEFAULT_HOUR, ph = Number.isFinite(phase) ? clamp(phase, 0, 1) : DEFAULT_MOON;
  const dayK = sunLight(h);
  const tw = 4 * dayK * (1 - dayK); // 1 in the middle of twilight
  const illum = (1 - Math.cos(2 * Math.PI * ph)) / 2;
  const mb = moonLight(h, ph); // 0..1: illumination times the moon's altitude ramp
  const night = (key) => mixv(PAL.newMoon[key], PAL.fullMoon[key], mb);
  const sky = {};
  for (const key of ['top', 'mid', 'horizon']) sky[key] = mixv(mixv(night(key), PAL.day[key], dayK), PAL.dusk[key], tw * 0.85);
  const sunDir = sunDirAt(h), moonDir = moonDirAt(h, ph);
  const sunI = 0.12 + 0.98 * Math.pow(dayK, 0.8), moonI = 0.14 + 0.62 * mb;
  const sunCol = mixv(LIGHT.sunDusk, LIGHT.sunDay, sstep(0.35, 0.95, dayK));
  const lightDir = norm([sunDir[0] * dayK + moonDir[0] * (1 - dayK), sunDir[1] * dayK + moonDir[1] * (1 - dayK), sunDir[2] * dayK + moonDir[2] * (1 - dayK)]);
  if (lightDir[2] < 0.2) { lightDir[2] = 0.2; const n = norm(lightDir); lightDir[0] = n[0]; lightDir[1] = n[1]; lightDir[2] = n[2]; }
  const hemiSkyN = mixv(LIGHT.hemiSkyNew, LIGHT.hemiSkyFull, mb), hemiGroundN = mixv(LIGHT.hemiGroundNew, LIGHT.hemiGroundFull, mb);
  const moonAlt = Math.cos((2 * Math.PI * wrapDiff(h, ((12 + 24 * ph) % 24 + 24) % 24)) / 24);
  return {
    hour: h, phase: ph, dayK, twilight: tw, moonBright: mb, moonIllum: illum,
    sky, fog: sky.horizon,
    sunDir, moonDir, lightDir,
    sunColor: mixv(LIGHT.moon, sunCol, Math.pow(dayK, 0.6)), sunIntensity: sunI * dayK + moonI * (1 - dayK) + 0.0,
    hemiSky: mixv(hemiSkyN, LIGHT.hemiSkyDay, dayK), hemiGround: mixv(hemiGroundN, LIGHT.hemiGroundDay, dayK), hemiIntensity: (0.44 + 0.2 * mb) * (1 - dayK) + 0.62 * dayK,
    skyGlow: sunCol, // colour of the glow round the sun in the dome shader
    moonVisible: sstep(0, 0.12, moonAlt) * (0.12 + 0.88 * Math.pow(illum, 0.7)) * (1 - 0.88 * dayK), // 0..1 brightness of the disc
    starAlpha: Math.max(0, 1 - 2.2 * dayK) * (1 - 0.55 * mb),
  };
}
/** Luminance (0-1) of a lighting() result: the mean of the sky's three bands, for the 'night is darker than noon' checks. */
export const skyLuma = (L) => (lum(L.sky.top) + lum(L.sky.mid) + lum(L.sky.horizon)) / 3;
/** Ground illumination proxy (0-1): the directional light's intensity plus the hemisphere's, weighted as a Lambert ground sees them. */
export const groundLight = (L) => L.sunIntensity * Math.max(0.2, L.lightDir[2]) * lum(L.sunColor) + L.hemiIntensity * 0.5 * (lum(L.hemiSky) + lum(L.hemiGround));

// ---------- ground colours ----------
/** Ground-cover colours merged into look.js COVER_COLOR (the vertex colour is groundColor). */
export const COVER_COLOR = Object.freeze({
  [Cover.SHORTGRASS]: hex(0xcdb88a), [Cover.MIXEDGRASS]: hex(0xb8a470), [Cover.COLONY_CLIPPED]: hex(0xe6d8b0), [Cover.MOUND]: hex(0x9a7048),
  [Cover.SHRUB]: hex(0x8a8a52), [Cover.RIPARIAN_TREE]: hex(0x707a46), [Cover.SNAG]: hex(0xa8946c), [Cover.ROCK]: hex(0x75665a), [Cover.WATER]: hex(0x4d6262),
});
const G = Object.freeze({
  SAND: [0.74, 0.67, 0.53], ANNUAL: [0.68, 0.62, 0.45], UNDER: [0.6, 0.55, 0.38], TREE_FLOOR: [0.5, 0.47, 0.32], WASH_SAND: [0.86, 0.8, 0.66], BANK: [0.56, 0.45, 0.33],
  BAJADA: [0.62, 0.5, 0.38], PAVEMENT: [0.43, 0.36, 0.3], PAVEMENT_LITE: [0.6, 0.52, 0.41], MOUND: [0.5, 0.33, 0.21], FAR_ROCK: [0.5, 0.4, 0.36], FAR_HAZE: [0.62, 0.5, 0.46],
});
/** Vertex colour (0-1 rgb) of a terrain sample at (x, y): pale tan sand on the flat with darker pavement patches, bare darker soil on the mounds, pale loose sand in the wash floor and dark banks, dark pavement on the bajada, litter under shrubs, rock on the ranges of the apron. */
export function groundColor(s, x = 0, y = 0) {
  const n = vnoise(x, y, 3, 191) - 0.5, m = vnoise(x, y, 25, 192) - 0.5, pav = vnoise(x, y, 160, 194);
  let base;
  switch (s.habitat) {
    case Habitat.WASH: {
      if (s.cover === Cover.COLONY_CLIPPED) { // the floor: pale loose sand, a little darker near the banks
        const wa = washAt(x, y), edge = clamp((wa.dist - wa.half * 0.6) / (wa.half * 0.4), 0, 1);
        base = mixv(G.WASH_SAND, G.BANK, 0.25 * edge * edge);
      } else base = mixv(G.BANK, G.SAND, 0.2 + 0.25 * (vnoise(x, y, 14, 195) - 0.2));
      break;
    }
    case Habitat.BAJADA: base = s.cover === Cover.ROCK ? G.PAVEMENT : mixv(G.BAJADA, G.PAVEMENT, 0.35 * sstep(0.45, 0.8, pav) + clamp((s.dtm - 31) / 90, 0, 0.4)); break;
    case Habitat.MOUND: base = mixv(G.MOUND, G.SAND, 0.15 * (n + 0.5)); break;
    default:
      if (s.cover === Cover.ROCK) base = G.PAVEMENT_LITE;
      else {
        base = s.cover === Cover.MIXEDGRASS ? mixv(G.ANNUAL, G.SAND, 0.3) : mixv(G.SAND, G.PAVEMENT_LITE, 0.55 * sstep(0.55, 0.78, pav)); // the flat: tan sand with darker pavement patches
        if (s.cover === Cover.RIPARIAN_TREE) base = mixv(base, G.TREE_FLOOR, 0.7);
      }
  }
  if (s.bush > 0 && s.habitat !== Habitat.MOUND) base = mixv(base, s.cover === Cover.RIPARIAN_TREE ? G.TREE_FLOOR : G.UNDER, clamp(s.bush, 0, 1) * 0.55); // litter and shade under a canopy
  if (s.far > 0) base = mixv(mixv(base, G.FAR_ROCK, 0.75 * sstep(8, 50, s.far)), G.FAR_HAZE, sstep(40, 170, s.far)); // the distant ranges: rock, paler and bluer with height
  const f = 1 + 0.1 * n + 0.14 * m;
  return [clamp(base[0] * f, 0, 1), clamp(base[1] * f, 0, 1), clamp(base[2] * f, 0, 1)];
}

/**
 * Ground-layer plant { h, color, keep } for a sample, or null (same call shape as the other biomes' grassSpec): sparse bunchgrass tufts of pale straw and bare
 * ground, never a sward. `keep` is the share of the tuft lattice that grows one (view3d drops the rest).
 */
export function grassSpec(cover, veg, s) {
  const hab = s && s.habitat;
  switch (cover) {
    case Cover.SHORTGRASS:
      if (hab === Habitat.WASH) return { h: 0.34, color: [0.7, 0.62, 0.34], keep: 0.1 }; // grasses on the wash banks
      return { h: 0.26, color: [0.74, 0.66, 0.38], keep: hab === Habitat.BAJADA ? 0.08 : 0.07 }; // a bunch here and there
    case Cover.MIXEDGRASS: return { h: 0.34, color: [0.76, 0.68, 0.36], keep: 0.2 }; // annual-grass flush
    case Cover.SHRUB: return { h: 0.24, color: [0.6, 0.6, 0.32], keep: 0.16 }; // a few tufts in the shade of a creosote
    case Cover.RIPARIAN_TREE: return { h: 0.3, color: [0.55, 0.58, 0.3], keep: 0.12 };
    default: return null; // wash floor, mounds, pavement and rock, snags: bare
  }
}

// ---------- apron: distant ranges low on the horizon ----------
export const RANGE = Object.freeze({ FROM_M: 1000, TO_M: 2450, RISE_M: 170 });
/** Terrain sampler for the apron (and the camera clearance): the frame's own terrain, plus low ranges that stand up out of the flat beyond the frame. Identical inside the frame. */
export function apronSampler(sample) {
  return (x, y) => {
    const s = sample(x, y);
    const m = Math.max(Math.abs(x), Math.abs(y));
    if (m <= RANGE.FROM_M) return s;
    const ridge = 0.3 + 0.7 * (1 - Math.abs(2 * vnoise(x, y, 640, 196) - 1)) * (0.55 + 0.45 * vnoise(x, y, 230, 197)); // ridged noise: spurs and saddles
    const gap = 0.35 + 0.65 * sstep(0.28, 0.62, vnoise(x, y, 1700, 198)); // some stretches of the horizon stay low
    const rise = RANGE.RISE_M * sstep(RANGE.FROM_M, RANGE.TO_M, m) * ridge * gap;
    const out = { ...s, dtm: s.dtm + rise, far: rise };
    if (rise > 14) { out.cover = Cover.ROCK; out.veg = 0.1; out.bush = 0; out.habitat = Habitat.BAJADA; }
    return out;
  };
}

// ---------- trees ----------
/** Mesquite and desert willow crowns for the natural tree path: from the terrain features, plus a thin scatter on the apron just past the frame. { x, y, h, r, kind, u }. */
export function desertTrees(features, apronR = 0) {
  const out = [];
  for (const f of features || []) if (f.kind === 'mesquite' || f.kind === 'desert_willow') out.push({ x: f.x, y: f.y, h: f.veg, r: f.r, kind: f.kind, u: hash2(Math.round(f.x), Math.round(f.y), 91) });
  if (apronR > 1000) {
    const C = 90, N = Math.ceil(apronR / C);
    for (let iy = -N; iy <= N; iy++) for (let ix = -N; ix <= N; ix++) {
      const x = (ix + 0.2 + 0.6 * hash2(ix, iy, 92)) * C, y = (iy + 0.2 + 0.6 * hash2(ix, iy, 93)) * C, m = Math.max(Math.abs(x), Math.abs(y));
      if (m < 1010 || m > 1500 || Math.hypot(x, y) > apronR - 40 || hash2(ix, iy, 94) > 0.28) continue;
      out.push({ x, y, h: 2.6 + 2.4 * hash2(ix, iy, 95), r: 3.4 + 2.4 * hash2(ix, iy, 96), kind: 'mesquite', u: hash2(ix, iy, 97), apron: true });
    }
  }
  return out;
}
/** Mesquite and willow proportions for a tree { h (already scaled), r, kind }: a short crooked trunk under a low spreading crown (mesquite) or a taller, narrower one (desert willow). */
export function treeForm(t, rnd) {
  const willow = t.kind === 'desert_willow', H = t.h;
  const trunkH = H * (willow ? 0.4 : 0.3), crownHalf = (H - trunkH) / 2;
  return {
    trunkR: (willow ? 0.14 : 0.24) * (0.85 + 0.3 * rnd(1)), trunkH, crownR: t.r * (willow ? 0.8 : 1), crownHalf, cz: trunkH + crownHalf,
    bark: willow ? [0.36, 0.3, 0.24] : [0.28, 0.2, 0.15],
  };
}
/** Crown lobes for the multi-lobe tree path: [{ a, rr, dz, sr, sz, g }] (angle, radial offset share of the crown radius, height offset share, radius share, height share, brightness). Mesquite: broad, low and many-lobed; willow: fewer and upright. */
export function crownLobes(kind, rnd) {
  const willow = kind === 'desert_willow', n = willow ? 4 : 6, out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      a: (i / n) * 6.283 + rnd(20 + i) * 0.9, rr: willow ? 0.12 + 0.28 * rnd(30 + i) : 0.28 + 0.34 * rnd(30 + i), dz: willow ? -0.1 + 0.6 * rnd(40 + i) : -0.25 + 0.65 * rnd(40 + i),
      sr: willow ? 0.42 + 0.14 * rnd(50 + i) : 0.46 + 0.14 * rnd(50 + i), sz: willow ? 0.55 + 0.25 * rnd(60 + i) : 0.34 + 0.2 * rnd(60 + i), g: 0.82 + 0.3 * rnd(70 + i),
    });
  }
  return out;
}
/** Crown colour (0-1 rgb): dark feathery green for mesquite, a greyer, lighter green for desert willow. */
export function crownRgb(kind, u = 0.5) {
  const v = 0.9 + 0.2 * u;
  return kind === 'desert_willow' ? [0.3 * v, 0.4 * v, 0.2 * v] : [0.18 * v, 0.3 * v, 0.12 * v];
}

// ---------- scenery colours ----------
export const SCENERY = Object.freeze({
  creosote: Object.freeze({ stem: [0.46, 0.38, 0.28], leaf: [0.4, 0.45, 0.22], far: [0.34, 0.4, 0.2] }),
  saguaro: Object.freeze([0.2, 0.36, 0.2]),
  snag: Object.freeze([0.62, 0.57, 0.5]),
  hole: Object.freeze([0.07, 0.05, 0.04]),
  rock: Object.freeze({ varnish: [0.28, 0.23, 0.19], light: [0.45, 0.4, 0.34] }),
});
export const CAPS = Object.freeze({ CREOSOTE: 3200, SAGUARO: 32, SNAG: 32, HOLES: 1024, ROCKS: 512, FLAGS: 64, RIPPLE_RINGS: 36, AMBUSH_RINGS: 24, STARS: 700 });
export const LOD = Object.freeze({ CREOSOTE_NEAR_M: 260 });

// ---------- three.js ----------
/**
 * Build the desert scenery and the signal layer in `scene`. ctx: { scene, sample, features, k (relief exaggeration), apronR }. Returns
 * { update({ camera, desert, now, dist, light }), dispose(), stats }. `light` is the lighting() result view3d already computed this frame.
 */
export function createDesertScene(THREE, ctx) {
  const { scene, sample, features = [] } = ctx;
  const k = ctx.k || 1;
  const disposables = [], group = new THREE.Group();
  scene.add(group);
  const own = (o) => { disposables.push(o); return o; };
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  const whiten = (g) => g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  /** Merge geometries (each given its own flat colour, shaded a little by height) into one non-indexed, vertex-coloured geometry. */
  const merge = (list) => {
    const gs = list.map((p) => (p.geo.index ? p.geo.toNonIndexed() : p.geo));
    let total = 0;
    for (const g of gs) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), cols = new Float32Array(total * 3);
    let o = 0;
    gs.forEach((g, gi) => {
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      const c = list[gi].color;
      for (let i = 0; i < g.attributes.position.count; i++) { const t = 0.85 + 0.3 * clamp(g.attributes.position.getZ(i) / (list[gi].h || 1), 0, 1); cols.set([c[0] * t, c[1] * t, c[2] * t], (o + i) * 3); }
      o += g.attributes.position.count; g.dispose();
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    out.computeBoundingSphere();
    return own(out);
  };
  /** A tapered stem from the origin along +Z: radius r0 at the base, r1 at the top, then tilted by `lean` about X and turned by `az` about Z, starting at (px, py, pz). */
  const stem = (r0, r1, len, lean, az, px, py, pz, seg = 4) => {
    const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1); g.rotateX(Math.PI / 2); g.translate(0, 0, len / 2);
    const m = new THREE.Matrix4().makeTranslation(px, py, pz).multiply(new THREE.Matrix4().makeRotationZ(az)).multiply(new THREE.Matrix4().makeRotationX(lean));
    g.applyMatrix4(m);
    return g;
  };
  const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, detail = 0) => { const g = new THREE.IcosahedronGeometry(r, detail); g.scale(sx, sy, sz); g.translate(x, y, z); return g; };
  const mat = own(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const matTwo = own(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const mk = (geo, material, cap) => {
    const m = new THREE.InstancedMesh(geo, material, cap);
    m.setColorAt(0, new THREE.Color(1, 1, 1)); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true;
    group.add(m); own(m);
    return m;
  };
  const putI = (mesh, i, x, y, z, sx, sy, sz, rz, rgb) => {
    dummy.rotation.set(0, 0, rz); dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix); col.setRGB(rgb[0], rgb[1], rgb[2]); mesh.setColorAt(i, col);
  };
  const done = (mesh, n) => { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; };
  const zAt = (x, y) => sample(x, y).dtm * k;
  const of = (kind) => features.filter((f) => f.kind === kind);

  // ---- creosote: many thin stems with small olive leaf clusters (near), a lumpy blob (far) ----
  const C = SCENERY.creosote;
  const creosoteNear = (() => {
    const parts = [];
    for (let i = 0; i < 13; i++) {
      const az = i * 2.39996 + 0.4, lean = 0.3 + 0.35 * hash2(i, 1, 101), len = 0.72 + 0.28 * hash2(i, 2, 102), rb = 0.06 * hash2(i, 3, 103);
      parts.push({ geo: stem(0.022, 0.008, len, lean, az, Math.cos(az) * rb, Math.sin(az) * rb, 0, 3), color: C.stem, h: 1 });
      const tip = [Math.sin(lean) * Math.sin(az) * len, -Math.sin(lean) * Math.cos(az) * len, Math.cos(lean) * len];
      parts.push({ geo: ball(0.14, tip[0], tip[1], tip[2], 1, 1, 0.8), color: C.leaf, h: 1 });
      parts.push({ geo: ball(0.1, tip[0] * 0.66, tip[1] * 0.66, tip[2] * 0.66 + 0.08, 1, 1, 0.8), color: mixv(C.leaf, [0.45, 0.5, 0.22], 0.4), h: 1 });
    }
    return merge(parts);
  })();
  const creosoteFar = (() => { const g = ball(0.95, 0, 0, 0.5, 1, 1, 0.55, 1); g.attributes.position.needsUpdate = true; return merge([{ geo: g, color: C.far, h: 1 }]); })();
  const meshNear = mk(creosoteNear, matTwo, 640), meshFar = mk(creosoteFar, mat, CAPS.CREOSOTE);
  const shrubs = of('creosote').slice(0, CAPS.CREOSOTE).map((f, i) => ({ x: f.x, y: f.y, z: zAt(f.x, f.y) - 0.03, w: f.r * 0.8, h: f.veg * (0.85 + 0.3 * hash2(i, 5, 104)), rot: hash2(i, 6, 105) * 6.28, g: 0.85 + 0.3 * hash2(i, 7, 106) }));
  // apron creosote on a lattice just past the frame (the apron's own ground only carries the colour)
  {
    const S = 40;
    for (let iy = -33; iy <= 33; iy++) for (let ix = -33; ix <= 33; ix++) {
      const x = (ix + 0.15 + 0.7 * hash2(ix, iy, 107)) * S, yy = (iy + 0.15 + 0.7 * hash2(ix, iy, 108)) * S, mm = Math.max(Math.abs(x), Math.abs(yy));
      if (mm < 1005 || mm > 1360 || hash2(ix, iy, 109) > 0.45 || shrubs.length >= CAPS.CREOSOTE) continue;
      shrubs.push({ x, y: yy, z: zAt(x, yy) - 0.03, w: 1.8 + 1.6 * hash2(ix, iy, 110), h: 1.1 + 0.9 * hash2(ix, iy, 111), rot: hash2(ix, iy, 112) * 6.28, g: 0.85 + 0.3 * hash2(ix, iy, 113) });
    }
  }
  let lodAt = null;
  function placeShrubs(cx, cy) {
    let nN = 0, nF = 0;
    const R2 = LOD.CREOSOTE_NEAR_M * LOD.CREOSOTE_NEAR_M;
    for (const s of shrubs) {
      const d2 = (s.x - cx) * (s.x - cx) + (s.y - cy) * (s.y - cy);
      if (d2 < R2 && nN < 640) { putI(meshNear, nN++, s.x, s.y, s.z, s.w, s.w, s.h, s.rot, [s.g, s.g, s.g]); } else putI(meshFar, nF++, s.x, s.y, s.z, s.w, s.w, s.h * 0.9, s.rot, [s.g, s.g, s.g]);
    }
    done(meshNear, nN); done(meshFar, nF);
  }

  // ---- saguaro: a fluted column with a rounded top and three upturned arms; dead mesquite snags: a grey bare trunk with two limbs ----
  const saguaroGeo = (() => {
    const parts = [], c = SCENERY.saguaro;
    parts.push({ geo: new THREE.CylinderGeometry(0.27, 0.31, 5.0, 8).rotateX(Math.PI / 2).translate(0, 0, 2.5), color: c, h: 6 });
    parts.push({ geo: ball(0.27, 0, 0, 5.0, 1, 1, 0.9, 1), color: c, h: 6 });
    for (const [z, az, out, up] of [[2.3, 0.3, 0.95, 1.7], [3.1, 3.5, 1.05, 1.5], [3.7, 1.9, 0.7, 1.1]]) {
      const dx = Math.cos(az), dy = Math.sin(az);
      parts.push({ geo: stem(0.17, 0.17, out, Math.PI / 2 - 0.1, az - Math.PI / 2, 0, 0, z, 6), color: c, h: 6 }); // the elbow, out from the column
      parts.push({ geo: stem(0.17, 0.15, up, 0, 0, dx * out, dy * out, z + 0.04, 6), color: c, h: 6 }); // the arm, turned up
      parts.push({ geo: ball(0.16, dx * out, dy * out, z + up + 0.04, 1, 1, 0.9, 1), color: c, h: 6 });
    }
    return merge(parts);
  })();
  const snagGeo = (() => {
    const c = SCENERY.snag;
    return merge([
      { geo: stem(0.22, 0.12, 3.0, 0.08, 0.5, 0, 0, 0, 5), color: c, h: 4 },
      { geo: stem(0.1, 0.05, 1.5, 0.9, 2.2, 0.05, 0, 1.9, 4), color: c, h: 4 },
      { geo: stem(0.09, 0.04, 1.3, -0.8, 0.6, -0.05, 0, 2.5, 4), color: c, h: 4 },
      { geo: stem(0.07, 0.03, 0.9, 0.7, 4.4, 0, 0, 2.9, 4), color: c, h: 4 },
    ]);
  })();
  const meshSag = mk(saguaroGeo, mat, CAPS.SAGUARO), meshSnag = mk(snagGeo, mat, CAPS.SNAG);
  {
    let n = 0;
    for (const f of of('saguaro').slice(0, CAPS.SAGUARO)) { const s = (f.veg || 6) / 6; putI(meshSag, n, f.x, f.y, zAt(f.x, f.y) - 0.05, s, s, s, hash2(n, 1, 114) * 6.28, [1, 1, 1]); n++; }
    done(meshSag, n);
    n = 0;
    for (const f of of('mesquite_snag').slice(0, CAPS.SNAG)) { const s = (f.veg || 4) / 3.4; putI(meshSnag, n, f.x, f.y, zAt(f.x, f.y) - 0.05, s, s, s, hash2(n, 2, 115) * 6.28, [1, 1, 1]); n++; }
    done(meshSnag, n);
  }

  // ---- boulders on the bajada and a few on the flat ----
  const rockGeo = (() => {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, nrm = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 1 + 0.4 * (hash2(Math.round(x * 50), Math.round(y * 50) + Math.round(z * 50) * 7, 121) - 0.5);
      p.setXYZ(i, x * f, y * f, z * f); nrm[i * 3] = x; nrm[i * 3 + 1] = y; nrm[i * 3 + 2] = z;
    }
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); whiten(g);
    return own(g);
  })();
  const meshRock = mk(rockGeo, mat, CAPS.ROCKS);
  {
    let n = 0;
    for (const f of of('rock').slice(0, CAPS.ROCKS)) {
      const u = hash2(n, 3, 122), c = mixv(SCENERY.rock.varnish, SCENERY.rock.light, u * u), sh = 0.85 + 0.3 * hash2(n, 4, 123);
      putI(meshRock, n, f.x, f.y, zAt(f.x, f.y) - f.r * 0.12, f.r * 0.95, f.r * (0.7 + 0.25 * hash2(n, 5, 124)), f.r * 0.5, hash2(n, 6, 125) * 6.28, [c[0] * sh, c[1] * sh, c[2] * sh]);
      n++;
    }
    done(meshRock, n);
  }

  // ---- entrance holes of the mounds and the burrows: dark discs lying on the slope ----
  const holeGeo = (() => { const g = new THREE.CircleGeometry(1, 10); whiten(g); return own(g); })();
  const holeMat = own(new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const meshHole = new THREE.InstancedMesh(holeGeo, holeMat, CAPS.HOLES);
  meshHole.setColorAt(0, new THREE.Color(1, 1, 1)); meshHole.count = 0; meshHole.frustumCulled = false; group.add(meshHole); own(meshHole);
  {
    const up = new THREE.Vector3(0, 0, 1), nv = new THREE.Vector3(), q = new THREE.Quaternion();
    let n = 0;
    const hole = (x, y, r, shade) => {
      if (n >= CAPS.HOLES) return;
      const e = 0.4, nx = zAt(x - e, y) - zAt(x + e, y), ny = zAt(x, y - e) - zAt(x, y + e), z = zAt(x, y);
      nv.set(nx, ny, 2 * e).normalize(); q.setFromUnitVectors(up, nv);
      dummy.position.set(x, y, z + 0.035); dummy.quaternion.copy(q); dummy.scale.set(r, r * (0.8 + 0.2 * hash2(n, 8, 126)), 1); dummy.updateMatrix();
      meshHole.setMatrixAt(n, dummy.matrix); col.setRGB(SCENERY.hole[0] * shade, SCENERY.hole[1] * shade, SCENERY.hole[2] * shade); meshHole.setColorAt(n, col); n++;
    };
    for (const f of of('krat_mound')) for (const e of f.entrances || []) hole(e.x, e.y, 0.06 + 0.03 * hash2(Math.round(e.x * 10), Math.round(e.y * 10), 127), 1); // entrances about 12-18 cm across [from memory, check]: smaller than the 0.32 m rat
    for (const f of of('burrow')) hole(f.x, f.y, 0.06, 1.2); // pocket-mouse and squirrel burrows, about 12 cm across [from memory, check]
    done(meshHole, n);
    dummy.quaternion.identity();
  }

  // ---- signals: ripples at drums, markers over flagging squirrels, rings at the ambush sites of found snakes ----
  const ringGeo = (() => { const g = new THREE.RingGeometry(0.88, 1, 48); return own(g); })();
  const ringMesh = (rgb, n) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(ringGeo, own(new THREE.MeshBasicMaterial({ color: new THREE.Color(rgb[0], rgb[1], rgb[2]), transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false })));
      m.renderOrder = 20; m.frustumCulled = false; m.visible = false; group.add(m); out.push(m);
    }
    return out;
  };
  const ripples = ringMesh([SIGNAL_RGB.drum[0] / 255, SIGNAL_RGB.drum[1] / 255, SIGNAL_RGB.drum[2] / 255], CAPS.RIPPLE_RINGS);
  const ambush = ringMesh([1, 1, 1], CAPS.AMBUSH_RINGS);
  const flagGeo = own(new THREE.SphereGeometry(1, 10, 8));
  const flagMat = own(new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.95, fog: false }));
  const flagMesh = new THREE.InstancedMesh(flagGeo, flagMat, CAPS.FLAGS);
  flagMesh.setColorAt(0, new THREE.Color(1, 1, 1)); flagMesh.count = 0; flagMesh.frustumCulled = false; flagMesh.renderOrder = 21; group.add(flagMesh); own(flagMesh);

  // ---- sky extras: the moon disc and the stars (they follow the camera, as the sky dome does) ----
  const moonMat = own(new THREE.MeshBasicMaterial({ color: 0xf2f0dc, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }));
  const moon = new THREE.Mesh(own(new THREE.CircleGeometry(1, 40)), moonMat);
  moon.renderOrder = -99; moon.frustumCulled = false; moon.visible = false; group.add(moon);
  const halo = new THREE.Mesh(own(new THREE.CircleGeometry(1, 40)), own(new THREE.MeshBasicMaterial({ color: 0x9fb4e8, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false })));
  halo.renderOrder = -99.5; halo.frustumCulled = false; halo.visible = false; group.add(halo);
  const starsMat = own(new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }));
  const stars = (() => {
    const pos = new Float32Array(CAPS.STARS * 3);
    for (let i = 0; i < CAPS.STARS; i++) {
      const a = hash2(i, 1, 131) * 6.283, z = 0.04 + 0.96 * Math.pow(hash2(i, 2, 132), 0.8), r = Math.sqrt(1 - z * z);
      pos.set([Math.cos(a) * r * 3900, Math.sin(a) * r * 3900, z * 3900], i * 3);
    }
    const g = own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(g, starsMat); p.renderOrder = -99.8; p.frustumCulled = false; p.visible = false; group.add(p);
    return p;
  })();

  const stats = { shrubs: shrubs.length, near: 0, far: 0 };
  const v3 = new THREE.Vector3();
  function update({ camera, desert, now = 0, dist = 600, light = null }) {
    const cp = camera.position;
    // creosote level of detail: re-placed once the camera has moved a little
    if (!lodAt || Math.hypot(cp.x - lodAt.x, cp.y - lodAt.y) > Math.max(8, 0.03 * dist)) { lodAt = { x: cp.x, y: cp.y }; placeShrubs(cp.x, cp.y); stats.near = meshNear.count; stats.far = meshFar.count; }
    // sky extras
    const L = light || lighting(desert?.hour, desert?.moon);
    const mv = clamp(L.moonVisible, 0, 1);
    moon.visible = halo.visible = mv > 0.01;
    if (moon.visible) {
      v3.set(L.moonDir[0], L.moonDir[1], L.moonDir[2]).multiplyScalar(3500).add(cp);
      moon.position.copy(v3); moon.lookAt(cp); moon.scale.setScalar(125); moonMat.opacity = mv;
      halo.position.copy(v3).addScaledVector(v3.clone().sub(cp).normalize(), -5); halo.lookAt(cp); halo.scale.setScalar(420); halo.material.opacity = 0.16 * mv;
    }
    stars.visible = L.starAlpha > 0.02; stars.position.copy(cp); starsMat.opacity = clamp(L.starAlpha, 0, 1);
    // ripples
    let ri = 0;
    for (const d of liveDrums(desert, now)) {
      const z = zAt(d.x, d.y) + 0.3;
      for (const r of rippleRings(d.age, d.rangeM)) {
        if (ri >= ripples.length) break;
        const m = ripples[ri++];
        m.visible = true; m.position.set(d.x, d.y, z); m.scale.set(r.r, r.r, 1); m.material.opacity = r.alpha;
      }
    }
    for (; ri < ripples.length; ri++) ripples[ri].visible = false;
    // ambush rings of found snakes (and of the others, fainter): the ring marks where the snake lies in wait
    let ai = 0;
    for (const m of ambushMarks(desert)) {
      if (ai >= ambush.length) break;
      if (!m.found && m.state === 'ambush') continue; // an unseen snake gives nothing away; only found ones, and those leaving or approaching
      const r = ambush[ai++], c = SNAKE_STATE_RGB[m.state];
      r.visible = true; r.position.set(m.x, m.y, zAt(m.x, m.y) + 0.25); r.scale.set(2.4, 2.4, 1); r.material.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255); r.material.opacity = 0.42;
    }
    for (; ai < ambush.length; ai++) ambush[ai].visible = false;
    // flag markers
    let fi = 0;
    const size = Math.max(0.16, 0.0085 * dist), pulse = 0.85 + 0.15 * Math.sin(now * 9);
    for (const f of liveFlags(desert)) {
      if (fi >= CAPS.FLAGS) break;
      const c = f.ir ? SIGNAL_RGB.flagIr : SIGNAL_RGB.flag;
      dummy.rotation.set(0, 0, 0); dummy.position.set(f.x, f.y, zAt(f.x, f.y) + 0.9 + size); dummy.scale.setScalar(size * pulse); dummy.updateMatrix();
      flagMesh.setMatrixAt(fi, dummy.matrix); col.setRGB(c[0] / 255, c[1] / 255, c[2] / 255); flagMesh.setColorAt(fi, col); fi++;
    }
    flagMesh.count = fi; flagMesh.instanceMatrix.needsUpdate = true; if (flagMesh.instanceColor) flagMesh.instanceColor.needsUpdate = true;
  }
  function dispose() {
    scene.remove(group);
    for (const o of disposables) o.dispose?.();
  }
  return { update, dispose, stats, group };
}
