// Top End savanna 3-D look (mirrors src/mangrove/scene.js): a hazy dry-season sky with smoke haze, red lateritic soil under tall cured golden sorghum, open eucalypt woodland
// (Darwin woollybutt and stringybark), pandanus and cycad accents, paperbarks on the creek, a closed dark monsoon-forest patch, a sandstone rise with boulders and spinifex, cathedral
// termite mounds, and the fire: ground colour from the live burn raster (a data texture refreshed a few times a second, read by the terrain shader), a glowing front, flame sprites sized
// by SPREAD[season].flameM, and smoke columns leaning downwind. The pure parts run in Node and are tested; createTopendScene(THREE, ctx) builds the three.js objects and is called by
// view3d.js only when the biome is topend. Rendering only, never read by the model. Every value is illustrative (hand-set for legibility), not measured. Reads `sim.topend()`
// (docs/TOPEND-PLAN.md §8b) defensively: with nothing there it draws the unburnt savanna.
import { Cover, hash2 } from '../contracts.js';
import { Habitat, LAYOUT, Burn, FIRE_GRID, SPREAD, GREEN_PICK_S, ID, Season, creekCenterX, FRAME_HALF_M } from './ids.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mixv = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const fin = (v) => Number.isFinite(v);
const vnoise = (x, y, cell, seed) => {
  const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy);
  let tx = fx - i, ty = fy - j;
  tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const a = hash2(i, j, seed), b = hash2(i + 1, j, seed), c = hash2(i, j + 1, seed), d = hash2(i + 1, j + 1, seed);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export const luma = lum;

// ---------- sky, light ----------
export const SKY = Object.freeze({ top: '#6c97c4', mid: '#adc0cc', horizon: '#ddd6c2' }); // dry-season blue gone pale, a smoky warm horizon
export const FOG_COLOR = 0xd9d4c4;
export const SUN_COLOR = 0xffe6bf;
export const SUN_INTENSITY = 1.0;
export const HEMI_SKY = 0xd0d6da;
export const HEMI_GROUND = 0x7a5a40;
export const HEMI_INTENSITY = 0.62;
/** Shader soil for steep faces (creek banks, gully walls): red lateritic earth. */
export const SOIL_RGB = Object.freeze([0.5, 0.27, 0.17]);

// ---------- ground colours ----------
export const COVER_COLOR = Object.freeze({
  [Cover.SHORTGRASS]: hex(0xb89a62), [Cover.MIXEDGRASS]: hex(0xc4a460), [Cover.TALLGRASS_SWALE]: hex(0xc9a85a), [Cover.COLONY_CLIPPED]: hex(0x9a6a48), [Cover.MOUND]: hex(0xa06a48),
  [Cover.SHRUB]: hex(0x8a8450), [Cover.RIPARIAN_TREE]: hex(0x7a7448), [Cover.WATER]: hex(0x8c6a52), [Cover.SNAG]: hex(0x8a6a4a), [Cover.ROCK]: hex(0x9a6e52),
});
const G = Object.freeze({
  WOODLAND: [0.66, 0.5, 0.28], GRASSLAND: [0.76, 0.62, 0.34], SOIL: [0.5, 0.29, 0.19], ROCK_A: [0.6, 0.4, 0.28], ROCK_B: [0.52, 0.47, 0.42], MONSOON: [0.11, 0.2, 0.1],
  CREEK: [0.64, 0.47, 0.34], TRACK: [0.56, 0.33, 0.22], FAR: [0.58, 0.55, 0.38],
});
/** Habitat of a terrain sample: the sampler's own `habitat` when it has one, else the ids.js layout geometry (so the look never depends on the sampler's version). */
export function habitatOf(s, x = 0, y = 0) {
  if (s && s.habitat) return s.habitat;
  const R = LAYOUT.ROCK, M = LAYOUT.MONSOON, Gr = LAYOUT.GRASSLAND;
  if (Math.hypot(x - R.cx, y - R.cy) < R.r) return Habitat.ROCK;
  if (Math.hypot(x - M.cx, y - M.cy) < M.r) return Habitat.MONSOON;
  if (Math.abs(y - LAYOUT.TRACK.y) < LAYOUT.TRACK.half) return Habitat.TRACK;
  if (Math.abs(x - creekCenterX(y)) < LAYOUT.CREEK.half) return Habitat.CREEK;
  if (Math.hypot(x - Gr.cx, y - Gr.cy) < Gr.r) return Habitat.GRASSLAND;
  return Habitat.WOODLAND;
}
/** Vertex colour (0-1 rgb) of a terrain sample at (x, y). Fire-independent: the live burn is a shader overlay (burnColor), so a rebuilt mesh never bakes a scar in. */
export function groundColor(s, x = 0, y = 0) {
  const n = vnoise(x, y, 3, 601) - 0.5, m = vnoise(x, y, 25, 602) - 0.5, p = vnoise(x, y, 90, 603);
  let base;
  switch (habitatOf(s, x, y)) {
    case Habitat.GRASSLAND: base = mixv(G.GRASSLAND, G.SOIL, 0.12 + 0.2 * sstep(0.55, 0.9, p)); break;
    case Habitat.ROCK: base = mixv(G.ROCK_A, G.ROCK_B, sstep(0.35, 0.75, p)); break;
    case Habitat.MONSOON: base = mixv(G.MONSOON, [0.2, 0.17, 0.1], 0.3 * p); break; // leaf litter under a closed canopy
    case Habitat.CREEK: base = mixv(G.CREEK, G.SOIL, 0.25 * p); break;
    case Habitat.TRACK: base = G.TRACK; break;
    default: base = mixv(G.WOODLAND, G.SOIL, 0.15 + 0.3 * sstep(0.5, 0.85, p)); // woodland: cured grass over red soil, soil showing in the thin patches
  }
  if (s && s.far > 0) base = mixv(base, G.FAR, sstep(0, 500, s.far) * 0.5); // the apron: hazier and greyer
  const f = 1 + 0.12 * n + 0.14 * m;
  return [clamp(base[0] * f, 0, 1), clamp(base[1] * f, 0, 1), clamp(base[2] * f, 0, 1)];
}

// ---------- the ground layer: tall cured grass, green flush on scars, spinifex ----------
export const GRASS_COLOR = Object.freeze({ CURED: [0.82, 0.68, 0.36], GREEN: [0.34, 0.5, 0.18], SPINIFEX: [0.62, 0.62, 0.36] });
const grassHeightOf = (hab) => (hab === Habitat.GRASSLAND ? 1.9 : hab === Habitat.WOODLAND ? 1.55 : hab === Habitat.ROCK ? 0.7 : hab === Habitat.CREEK ? 0.8 : hab === Habitat.MONSOON ? 0.25 : 0);
/** Fraction 0..1 of regrowth for a scar of age `ageS`: nothing for the first GREEN_PICK_S, then green flush building over days, back to full grass by about 150 days. */
export const regrowth = (ageS) => (fin(ageS) ? sstep(GREEN_PICK_S, 150 * 86400, ageS) : 1);
/**
 * Ground-layer plant { h, color, keep } or null. Unburnt: tall (1.5-2 m) cured sorghum in the woodland and grassland, spinifex hummocks on the sandstone, sparse sedge on the creek and
 * ferns under the monsoon forest. Burning and freshly burnt ground (the sampler's `burn` and `burntAgeS`) has no tufts (the ground colour carries the black); a scar older than
 * GREEN_PICK_S shows a short green flush that grows and cures back to full grass. Pure.
 */
export function grassSpec(cover, veg, s) {
  const hab = habitatOf(s, s?.x ?? 0, s?.y ?? 0);
  const full = grassHeightOf(hab);
  if (!full) return null;
  let h = full, color = hab === Habitat.ROCK ? GRASS_COLOR.SPINIFEX : hab === Habitat.MONSOON ? [0.2, 0.34, 0.14] : GRASS_COLOR.CURED, keep = hab === Habitat.WOODLAND || hab === Habitat.GRASSLAND ? 1 : hab === Habitat.ROCK ? 0.5 : 0.3;
  const burn = s?.burn;
  if (burn === Burn.BURNING) return null;
  if (burn === Burn.BURNT) {
    const age = fin(s.burntAgeS) ? s.burntAgeS : 0;
    if (!(age > GREEN_PICK_S)) return null;
    const r = regrowth(age), cure = sstep(60 * 86400, 150 * 86400, age);
    h = full * (0.08 + 0.92 * r * r);
    color = mixv(GRASS_COLOR.GREEN, color, cure);
    keep = 0.55 + 0.45 * r;
  }
  return { h, color, keep };
}

// ---------- the burn raster ----------
// Burnt ground colour by age (s): black ash, greying over three days, a green flush after GREEN_PICK_S (72 h), cured and indistinguishable from grass by about 150 days. The stops are
// brightness-ordered, so the colour only ever lightens with age.
const BURNT_STOPS = Object.freeze([
  [0, [0.035, 0.03, 0.028]], [GREEN_PICK_S / 3, [0.11, 0.105, 0.1]], [GREEN_PICK_S, [0.22, 0.26, 0.17]], [7 * 86400, [0.27, 0.38, 0.16]], [20 * 86400, [0.34, 0.46, 0.2]],
  [60 * 86400, [0.5, 0.52, 0.26]], [120 * 86400, [0.62, 0.53, 0.29]],
]);
export const BURNING_RGB = Object.freeze([1, 0.5, 0.12]);
/** Colour (0-1 rgb) of burnt ground `ageS` seconds after the fire passed. Lightness never falls with age. */
export function burntRgb(ageS) {
  const a = fin(ageS) ? Math.max(0, ageS) : 120 * 86400;
  const S = BURNT_STOPS;
  if (a >= S[S.length - 1][0]) return S[S.length - 1][1].slice();
  let i = 0;
  while (i < S.length - 2 && a > S[i + 1][0]) i++;
  return mixv(S[i][1], S[i + 1][1], (a - S[i][0]) / (S[i + 1][0] - S[i][0]));
}
/** Blend weight 0..1 of the scar colour over the ground colour: full for two months, easing to nothing by 150 days (regrown). */
export const burntWeight = (ageS) => 1 - sstep(60 * 86400, 150 * 86400, fin(ageS) ? ageS : 150 * 86400);
/** { rgb, w, glow } of one fire cell: burning is glowing orange (w 1, glow 1), burnt is the age colour, anything else leaves the ground as it is (w 0). */
export function burnColor(state, ageS) {
  if (state === Burn.BURNING) return { rgb: BURNING_RGB.slice(), w: 1, glow: 1 };
  if (state === Burn.BURNT) return { rgb: burntRgb(ageS), w: burntWeight(ageS), glow: 0 };
  return { rgb: [0, 0, 0], w: 0, glow: 0 };
}
/**
 * Fill RGBA `out` (nx * ny * 4, row j = cell row j from the SOUTH, as the sim's grid) from the sim's fire snapshot { nx, ny, state, age }. Alpha: 0 none, 1..127 the blend weight
 * (x 127), 255 a burning cell (weight 1 and the shader adds glow). Returns { burning, burnt } cell counts. 8-bit and nearest-filtered in the shader.
 */
export const FLAME_S = 6, EDGE_S = 12, EMBER_S = 45; // a cell is the bright flame line for FLAME_S after it ignites, then charred ground with fading embers until EMBER_S
export function burnImage(fire, out, ign = fire && fire.ign) {
  const n = fire && fire.nx > 0 && fire.ny > 0 ? fire.nx * fire.ny : 0;
  let burning = 0, burnt = 0;
  if (!n || !fire.state || out.length < n * 4) return { burning, burnt };
  for (let k = 0; k < n; k++) {
    const st = fire.state[k], o = k * 4;
    if (st === Burn.BURNING) {
      burning++;
      const g = ign ? ign[k] : 0;
      if (!(g >= FLAME_S)) { const f = 1 - clamp(g / FLAME_S, 0, 1); out[o] = 255; out[o + 1] = Math.round(70 + 60 * f); out[o + 2] = Math.round(12 + 20 * f); out[o + 3] = 192 + Math.round(63 * f); continue; } // flame: 192..255
      const e = clamp(1 - (g - FLAME_S) / (EMBER_S - FLAME_S), 0, 1); // smouldering charred ground: 128..190, the ember amount
      out[o] = 9; out[o + 1] = 8; out[o + 2] = 7; out[o + 3] = 128 + Math.round(62 * e); continue;
    }
    if (st === Burn.BURNT) {
      const c = burntRgb(fire.age ? fire.age[k] : Infinity), w = burntWeight(fire.age ? fire.age[k] : Infinity);
      out[o] = Math.round(c[0] * 255); out[o + 1] = Math.round(c[1] * 255); out[o + 2] = Math.round(c[2] * 255); out[o + 3] = w > 0.004 ? Math.max(1, Math.round(w * 127)) : 0;
      burnt++; continue;
    }
    out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
  }
  return { burning, burnt };
}
/** GLSL block for the terrain fragment shader (the view3d.js PYRIC branch): the scar colour over the ground, ragged edges by the detail noise, a flickering glow on burning cells. */
export const FIRE_GLSL = `
  {
    vec2 gpfBo = ( d4.rg - 0.5 ) * 8.0 + ( d2.rg - 0.5 ) * 3.0;
    vec2 gpfBuv = ( vGpfW.xy + gpfBo - uBurnT.xy ) / ( uBurnT.z * uBurnT.w );
    float gpfBin = step( 0.0, gpfBuv.x ) * step( gpfBuv.x, 1.0 ) * step( 0.0, gpfBuv.y ) * step( gpfBuv.y, 1.0 );
    vec4 gpfB = texture2D( uBurnTex, gpfBuv );
    float gpfBwt = gpfB.a > 0.5 ? 1.0 : gpfB.a * 2.0;
    vec3 gpfBc = gpfB.rgb * ( 0.82 + 0.36 * d1.r ) * ( 1.0 + 0.2 * ( d2.g - 0.5 ) );
    float gpfFl = gpfB.a > 0.752 ? ( gpfB.a - 0.752 ) * 4.06 : 0.0;
    float gpfSm = ( gpfB.a > 0.5 && gpfB.a <= 0.752 ) ? ( gpfB.a - 0.502 ) * 4.0 : 0.0;
    vec2 gpfP = floor( vGpfW.xy * 6.0 );
    float gpfH = fract( sin( dot( gpfP, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
    float gpfH2 = fract( sin( dot( floor( vGpfW.xy * 1.3 ), vec2( 269.5, 183.3 ) ) ) * 43758.5453 );
    float gpfLit = gpfFl > 0.0 ? step( gpfH, 0.12 + 0.95 * gpfFl * gpfFl ) : 0.0;
    if ( gpfB.a > 0.5 ) gpfBc = mix( vec3( 0.03, 0.027, 0.025 ) * ( 0.7 + 0.6 * gpfH2 ), gpfBc, gpfLit ); // burning cells only: flame grain on char; burnt cells keep their age colour (review look B1)
    float gpfEm = gpfSm * step( 0.955 - 0.04 * gpfSm, gpfH ) * ( 0.5 + 0.5 * sin( uTime * 3.0 + gpfH2 * 60.0 ) );
    gpfBc = mix( gpfBc, vec3( 0.32, 0.05, 0.02 ), gpfEm );
    col = mix( col, gpfBc, gpfBwt * gpfBin * uBurnOn );
    gpfGlow = gpfBin * uBurnOn * ( gpfLit * gpfFl * ( 0.55 + 0.45 * sin( uTime * 8.0 + gpfH * 50.0 ) ) * ( 0.7 + 0.5 * gpfH2 ) + gpfEm * 0.22 );
  }`;

// ---------- apron: the woodland carried past the frame ----------
export const APRON = Object.freeze({ RISE_M: 7, TO_M: 1500 });
/** Terrain sampler for the apron: the frame's own terrain inside (identical, so no seam), outside the nearest edge sample with the creek, track and rock turned into woodland and a gentle rise. */
export function apronSampler(sample) {
  return (x, y) => {
    if (Math.abs(x) < FRAME_HALF_M && Math.abs(y) < FRAME_HALF_M) return sample(x, y);
    const cx = clamp(x, -FRAME_HALF_M + 1, FRAME_HALF_M - 1), cy = clamp(y, -FRAME_HALF_M + 1, FRAME_HALF_M - 1);
    const s = sample(cx, cy), d = Math.hypot(x - cx, y - cy);
    const rise = APRON.RISE_M * sstep(0, APRON.TO_M, d) * (0.5 + 0.5 * vnoise(x, y, 450, 604));
    const hab = habitatOf(s, cx, cy);
    return { ...s, habitat: hab === Habitat.CREEK || hab === Habitat.TRACK || hab === Habitat.ROCK ? Habitat.WOODLAND : hab, dtm: s.dtm + rise, far: d, burn: Burn.UNBURNT, burntAgeS: Infinity };
  };
}

// ---------- trees and features ----------
export const SPACING_M = 16;
export const CAPS = Object.freeze({ TREES: 6500, SMALL: 2600, ROCKS: 700, MOUNDS: 700 });
export const KINDS = Object.freeze(['woollybutt', 'stringybark', 'paperbark', 'monsoon', 'pandanus', 'cycad']);
const creekDist = (x, y) => Math.abs(x - creekCenterX(y));
/**
 * Vegetation on a SPACING_M lattice (jittered) from the terrain: [{ x, y, h, r, kind, u, apron? }]. Open eucalypt woodland (woollybutt and stringybark, about one cell in three),
 * paperbarks within 40 m of the creek, a dense closed monsoon-forest patch, a few stunted trees and pandanus on the sandstone, scattered cycads and creek-side pandanus, and a thinned
 * woodland scatter on the apron beyond the frame out to `apronR`. Capped, deterministic, frame stands first.
 */
export function savannaTrees(sample, apronR = 0) {
  const out = [];
  const R = Math.max(FRAME_HALF_M, apronR) + SPACING_M, N = Math.ceil(R / SPACING_M);
  const push = (x, y, kind, u, inFrame, h0, h1, r0, r1) => out.push({ x, y, h: h0 + (h1 - h0) * u, r: r0 + (r1 - r0) * hash2(Math.round(x), Math.round(y), 612), kind, u, ...(inFrame ? {} : { apron: true }) });
  for (let iy = -N; iy <= N; iy++) for (let ix = -N; ix <= N; ix++) {
    const x = (ix + 0.15 + 0.7 * hash2(ix, iy, 611)) * SPACING_M, y = (iy + 0.15 + 0.7 * hash2(ix, iy, 612)) * SPACING_M;
    const inFrame = Math.abs(x) < FRAME_HALF_M && Math.abs(y) < FRAME_HALF_M;
    if (!inFrame && (apronR <= FRAME_HALF_M || Math.hypot(x, y) > apronR - 40)) continue;
    const s = sample(x, y), hab = habitatOf(s, x, y), u = hash2(ix, iy, 613), q = hash2(ix, iy, 614), thin = inFrame ? 1 : 0.12;
    if (hab === Habitat.TRACK || Math.abs(y - LAYOUT.TRACK.y) < LAYOUT.TRACK.half + 3) continue;
    const cd = inFrame ? creekDist(x, y) : 1e9;
    if (cd < 40 && hab !== Habitat.MONSOON) { // the creek line: paperbarks and pandanus, never in the channel itself
      if (cd > LAYOUT.CREEK.half + 1 && q < 0.62 * (1 - cd / 50)) push(x, y, u < 0.8 ? 'paperbark' : 'pandanus', u, inFrame, 7, 11, 3.2, 4.6);
      continue;
    }
    if (hab === Habitat.MONSOON) { if (q < 0.8) push(x, y, 'monsoon', u, inFrame, 12, 20, 4, 5.6); continue; }
    if (hab === Habitat.ROCK) { if (q < 0.1) push(x, y, u < 0.7 ? 'stringybark' : 'pandanus', u, inFrame, u < 0.7 ? 6 : 3, u < 0.7 ? 9 : 4.5, u < 0.7 ? 2.4 : 1.9, u < 0.7 ? 3 : 2.4); continue; }
    if (hab === Habitat.GRASSLAND) { if (q < 0.07 * thin) push(x, y, u < 0.6 ? 'woollybutt' : 'pandanus', u, inFrame, u < 0.6 ? 12 : 3, u < 0.6 ? 17 : 4.5, u < 0.6 ? 3.4 : 1.9, u < 0.6 ? 4.2 : 2.4); continue; }
    // woodland: patches of denser and sparser trees from smooth noise
    const dens = 0.3 + 0.4 * vnoise(x, y, 160, 615);
    if (q < dens * thin) push(x, y, u < 0.5 ? 'stringybark' : 'woollybutt', u, inFrame, u < 0.5 ? 14 : 15, u < 0.5 ? 19 : 20, 4.2, 6);
    else if (q > 0.97 && inFrame) push(x, y, 'cycad', u, inFrame, 1.5, 3, 1.2, 1.8);
    else if (q > 0.955 && q <= 0.97 && inFrame) push(x, y, 'pandanus', u, inFrame, 3, 5, 1.8, 2.5);
  }
  return out.sort((a, b) => (a.apron ? 1 : 0) - (b.apron ? 1 : 0));
}
/** Tree proportions { trunkH, trunkR, crownR, crownHalf, cz, bark } for { h, r, kind } (height already scaled). */
export function treeForm(t, rnd = () => 0.5) {
  const k = t.kind, small = k === 'pandanus' || k === 'cycad';
  const trunkH = t.h * (k === 'monsoon' ? 0.5 : k === 'paperbark' ? 0.45 : small ? 0.62 : 0.6), crownHalf = (t.h - trunkH) / 2;
  const trunkR = (k === 'monsoon' ? 0.3 : k === 'paperbark' ? 0.24 : small ? 0.12 : 0.22) * (0.85 + 0.3 * rnd(1));
  const bark = k === 'woollybutt' ? [0.5, 0.34, 0.22] : k === 'stringybark' ? [0.28, 0.23, 0.19] : k === 'paperbark' ? [0.8, 0.74, 0.62] : k === 'monsoon' ? [0.26, 0.2, 0.15] : [0.36, 0.3, 0.2];
  return { trunkH, trunkR, crownR: t.r, crownHalf, cz: trunkH + crownHalf, bark };
}
/** Crown colour (0-1 rgb): sparse olive-grey eucalypt, silver-green paperbark, deep green monsoon forest, bright pandanus, dark cycad. */
export function crownRgb(kind, u = 0.5) {
  const v = 0.9 + 0.2 * u;
  switch (kind) {
    case 'woollybutt': return [0.3 * v, 0.38 * v, 0.2 * v];
    case 'stringybark': return [0.27 * v, 0.34 * v, 0.19 * v];
    case 'paperbark': return [0.36 * v, 0.46 * v, 0.28 * v];
    case 'monsoon': return [0.09 * v, 0.24 * v, 0.1 * v];
    case 'pandanus': return [0.34 * v, 0.5 * v, 0.2 * v];
    default: return [0.18 * v, 0.3 * v, 0.14 * v];
  }
}
/** Crown lobes [{ a, rr, dz, sr, sz, g }] (angle, radial offset share, height offset share, radius share, height share, brightness): few small lobes for the open eucalypts, many broad ones for the monsoon forest. */
export function crownLobes(kind, rnd) {
  const n = kind === 'monsoon' ? 6 : kind === 'paperbark' ? 4 : kind === 'pandanus' || kind === 'cycad' ? 5 : 4, out = [];
  const sparse = kind === 'woollybutt' || kind === 'stringybark';
  for (let i = 0; i < n; i++) {
    const star = kind === 'pandanus' || kind === 'cycad';
    out.push({
      a: (i / n) * 6.283 + rnd(20 + i) * 0.9, rr: star ? 0.45 : 0.25 + 0.4 * rnd(30 + i), dz: sparse ? -0.2 + 0.7 * rnd(40 + i) : -0.2 + 0.5 * rnd(40 + i),
      sr: star ? 0.5 : sparse ? 0.52 + 0.14 * rnd(50 + i) : 0.5 + 0.14 * rnd(50 + i), sz: star ? 0.18 : sparse ? 0.22 + 0.1 * rnd(60 + i) : 0.35 + 0.2 * rnd(60 + i), g: 0.84 + 0.3 * rnd(70 + i),
    });
  }
  return out;
}
/** Termite mounds [{ x, y, h, r, u }]: the tall cathedral mounds of the woodland and grassland, one per about 60 m cell with probability 0.35, 1.5-4.5 m high. Deterministic. */
export function termiteMounds(sample, cap = CAPS.MOUNDS) {
  const out = [], C = 60, N = Math.floor(FRAME_HALF_M / C);
  for (let iy = -N; iy < N; iy++) for (let ix = -N; ix < N; ix++) {
    if (hash2(ix, iy, 621) > 0.35) continue;
    const x = (ix + 0.1 + 0.8 * hash2(ix, iy, 622)) * C, y = (iy + 0.1 + 0.8 * hash2(ix, iy, 623)) * C;
    const hab = habitatOf(sample(x, y), x, y);
    if (hab !== Habitat.WOODLAND && hab !== Habitat.GRASSLAND) continue;
    if (creekDist(x, y) < 14 || Math.abs(y - LAYOUT.TRACK.y) < 8) continue;
    const u = hash2(ix, iy, 624), h = 1.5 + 3 * u * u + (hab === Habitat.GRASSLAND ? 0 : 0.4);
    out.push({ x, y, h, r: 0.5 + 0.22 * h, u });
    if (out.length >= cap) return out;
  }
  return out;
}
/** Sandstone boulders [{ x, y, r, u }] on the rock rise (lattice 14 m, p 0.4 inside the rise, thinned toward its rim). */
export function boulders(sample, cap = CAPS.ROCKS) {
  const out = [], R = LAYOUT.ROCK, C = 14, N = Math.ceil(R.r / C);
  for (let iy = -N; iy <= N; iy++) for (let ix = -N; ix <= N; ix++) {
    const x = R.cx + (ix + 0.2 + 0.6 * hash2(ix, iy, 631)) * C, y = R.cy + (iy + 0.2 + 0.6 * hash2(ix, iy, 632)) * C;
    const d = Math.hypot(x - R.cx, y - R.cy);
    if (d > R.r) continue;
    if (hash2(ix, iy, 633) > 0.42 * (1 - 0.6 * d / R.r)) continue;
    out.push({ x, y, r: 0.8 + 2.4 * hash2(ix, iy, 634) ** 2, u: hash2(ix, iy, 635) });
    if (out.length >= cap) return out;
  }
  return out;
}

// ---------- fire effects (pure sizing) ----------
export const FIRE_FX = Object.freeze({ FLAMES_PER_CELL: { [Season.EARLY_DRY]: 10, [Season.LATE_DRY]: 9 }, FLAME_CAP: 2600, SMOKE_PUFFS: 8, SMOKE_CAP: 520, HAZE_CAP: 320, TEX_HZ: 4, TEX_MIN_MS: 250, GRASS_MS: 2000 });
/** Flame sprite size { w, h } (m) for a season: the height is SPREAD[season].flameM, the width a little over half of it (never under a metre). */
export function flameSize(season) {
  const sp = SPREAD[season] || SPREAD[Season.EARLY_DRY];
  return { w: 0.3 * sp.flameM + 0.45, h: sp.flameM }; // tall and thin: a grass fire is a ragged line of tongues
}
/** Unit wind vector (x east, y north) the smoke leans along, from the contract's `wind.dirDeg` (compass degrees the wind blows TOWARD, 0 = north, 90 = east). */
export function windVec(wind) {
  const d = fin(wind?.dirDeg) ? (wind.dirDeg * Math.PI) / 180 : (315 * Math.PI) / 180; // default: the SE wind of the layout blows to the NW
  return [Math.sin(d), Math.cos(d)];
}
/** Share of a column's height it leans over by its top for a wind of `speedMs` (0 straight up, 0.85 nearly flat at gale). */
export const smokeLean = (speedMs) => 0.18 + 0.67 * clamp((fin(speedMs) ? speedMs : 3) / 12, 0, 1);
/** Puffs [{ x, y, z, r, a }] of one smoke column { x, y, h, r, strength } (z above the ground): a stack leaning downwind and widening upward. Pure. */
export function smokePuffs(col, wind, n = FIRE_FX.SMOKE_PUFFS) {
  const [wx, wy] = windVec(wind), lean = smokeLean(wind?.speedMs), h = Math.max(5, col.h || 60), out = [];
  const lx = fin(col.dx) ? col.dx : wx * h * lean * 1.4, ly = fin(col.dy) ? col.dy : wy * h * lean * 1.4; // fire.smoke(): x,y is the base, (dx,dy) the lean of the top
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, o = t * t;
    out.push({ x: col.x + lx * o, y: col.y + ly * o, z: 1 + t * h, r: Math.max(5, (col.r || 20) * (0.5 + 1.4 * t)), a: clamp((col.strength ?? 0.5) * (0.9 - 0.55 * t) * 0.55, 0.03, 0.55) });
  }
  return out;
}

// ---------- poses ----------
/** Pose names of the sim <-> look contract (§8b) that this biome draws. */
export const POSE_NAMES = Object.freeze(['flee', 'freeze', 'thump', 'frill', 'climb', 'hawk', 'walk-burnt', 'stalk', 'down']);
/** Pose tables (illustrative; rad unless noted): head pitch (+ down), drop (fraction of hip height, + down), pitch (+ nose down), tuck, tail, and the gait multipliers. */
export const TOPEND_POSE = Object.freeze({
  flee: { head: -0.05, drop: 0.04, pitch: 0.06, rateK: 1.25, swingK: 1.1 }, // running: low and quick
  freeze: { head: 0.2, drop: 0.38, pitch: 0.05, bobK: 0, swingK: 0, rateK: 0, flapK: 0 }, // curlew, pigeon and quail crouch and stay still
  thump: { head: -0.3, drop: 0, pitch: -0.55, tail: 0.25, bobK: 0, swingK: 0.2, rateK: 0 }, // wallaby up on its hind legs and tail, a foot drummed
  frill: { head: -0.4, drop: -0.05, pitch: -0.4, tail: 0.2, bobK: 0, swingK: 0, rateK: 0 }, // frill-necked lizard reared on its hind legs, mouth open, frill out
  climb: { head: -0.15, drop: 0, pitch: -1.35, swingK: 0.6, rateK: 0.8, bobK: 0.3 }, // head-up on a trunk or stem
  hawk: { head: 0.28, pitch: 0.06, flapK: 0.45, rateK: 0.7, tuck: 0 }, // low over the front: wings out, gliding, head down on the flushed prey
  'walk-burnt': { head: 0.3, pitch: 0.12, bobK: 1.4, swingK: 1.0, rateK: 0.9 }, // a kite walking the black ground, head dipped
  stalk: { head: 0.5, drop: 0.4, pitch: 0.1, bobK: 0.3, swingK: 0.7, rateK: 0.55 }, // cat or dingo, belly low
  down: { head: 0.4, drop: 0.9, bobK: 0, swingK: 0, rateK: 0, flapK: 0 }, // below ground: view3d hides or sinks it
});
const POSE_SPECIES = Object.freeze({
  freeze: new Set([ID.CURLEW, ID.PIGEON, ID.QUAIL]),
  thump: new Set([ID.WALLABY]),
  frill: new Set([ID.FRILLNECK]),
  climb: new Set([ID.FRILLNECK, ID.MELOMYS, ID.QUOLL]),
  hawk: new Set([ID.BLACK_KITE, ID.WHISTLING_KITE, ID.BROWN_FALCON, ID.WEDGE_TAIL, ID.KOOKABURRA]),
  'walk-burnt': new Set([ID.BLACK_KITE, ID.WHISTLING_KITE, ID.BROWN_FALCON]),
  stalk: new Set([ID.CAT, ID.DINGO, ID.GOANNA, ID.KING_BROWN, ID.QUOLL]),
});
export const POSE_IDS = new Set(Object.values(ID));
/**
 * Pose targets for a Top End species in `state` (the sim state or pose name), or null to fall through to look.js: the species-gated poses of POSE_NAMES. Returns the look.js
 * poseParams shape. `o.flight` leaves a bird's flee to the flight pose. Pure and deterministic.
 */
export function topendPose(speciesId, state, speedMs, tSec = 0, seed = 0, o = {}) {
  if (!POSE_IDS.has(speciesId) || typeof state !== 'string') return null;
  const P = TOPEND_POSE[state];
  if (!P) return null;
  const gate = POSE_SPECIES[state];
  if (gate && !gate.has(speciesId)) return null;
  if (state === 'flee' && o.flight) return null;
  const out = { head: 0, drop: 0, pitch: 0, tuck: 0, tail: 0, bobK: 1, swingK: 1, rateK: 1, flapK: 1, bounce: 0 };
  for (const k of Object.keys(P)) out[k] = P[k];
  const amp = o.calm ? 0 : 1, t = o.calm ? 0 : tSec;
  if (state === 'thump') out.tail += amp * 0.05 * Math.max(0, Math.sin(6.2831853 * (t * 1.6 + seed))); // the foot beat
  if (state === 'frill') out.head += amp * 0.06 * Math.sin(6.2831853 * (t * 0.9 + seed));
  if (state === 'hawk') out.head += amp * 0.05 * Math.sin(6.2831853 * (t * 0.5 + seed));
  return out;
}

// ---------- three.js ----------
const BILLBOARD_VS = `
attribute vec4 aC; // centre xyz, width
attribute vec4 aP; // height, phase, alpha, tint
uniform float uTime;
uniform float uCyl; // 1: stays upright (flames); 0: faces the camera (smoke)
varying vec2 vUv;
varying vec3 vP;
void main() {
  vUv = position.xy + 0.5;
  vP = aP.yzw;
  vec3 c = aC.xyz;
  vec3 toCam = cameraPosition - c;
  vec3 up = vec3( 0.0, 0.0, 1.0 );
  vec3 right = normalize( cross( up, vec3( toCam.xy, 0.0001 ) ) );
  float flick = 1.0 + ( 0.2 * sin( uTime * 9.0 + aP.y * 40.0 ) + 0.15 * sin( uTime * 17.0 + aP.y * 91.0 ) ) * uCyl;
  vec3 pos;
  if ( uCyl > 0.5 ) {
    pos = c + right * position.x * aC.w + up * ( position.y + 0.5 ) * aP.x * flick;
  } else {
    vec3 r2 = normalize( cross( up, normalize( toCam ) + vec3( 0.0, 0.0, 0.0001 ) ) );
    vec3 u2 = normalize( cross( normalize( toCam ), r2 ) );
    float sw = 0.08 * sin( uTime * 0.6 + aP.y * 30.0 );
    pos = c + ( r2 * position.x + u2 * position.y ) * aC.w + r2 * sw * aC.w;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4( pos, 1.0 );
}`;
const FLAME_FS = `
uniform float uTime;
varying vec2 vUv;
varying vec3 vP;
void main() {
  float x = abs( vUv.x - 0.5 ) * 2.0, v = vUv.y;
  float w = pow( max( 1.0 - v, 0.0 ), 0.7 ) * ( 0.35 + 0.65 * smoothstep( 0.0, 0.25, v ) ) * ( 0.92 + 0.08 * sin( uTime * 11.0 + vP.x * 50.0 + v * 9.0 ) );
  float a = smoothstep( w, w * 0.55, x ) * vP.y;
  if ( a < 0.01 ) discard;
  vec3 c = mix( vec3( 1.0, 0.92, 0.55 ), vec3( 1.0, 0.42, 0.06 ), smoothstep( 0.0, 0.5, v ) );
  c = mix( c, vec3( 0.7, 0.12, 0.02 ), smoothstep( 0.55, 1.0, v ) );
  gl_FragColor = vec4( c * 1.4, a );
}`;
const SMOKE_FS = `
varying vec2 vUv;
varying vec3 vP;
void main() {
  vec2 d = ( vUv - 0.5 ) * 2.0;
  float r2 = dot( d, d );
  if ( r2 > 1.0 ) discard;
  float a = pow( 1.0 - r2, 2.0 ) * vP.y;
  vec3 c = mix( vec3( 0.2, 0.18, 0.17 ), vec3( 0.62, 0.58, 0.54 ), vP.z );
  gl_FragColor = vec4( c, a );
}`;

/**
 * Build the Top End scenery in `scene`. ctx: { scene, sample (the frame sampler), apronSample, k (relief exaggeration), apronR }. Returns { update({ camera, te, dist, nowMs }),
 * dispose(), stats, group, uniforms }. Trees, pandanus, cycads, boulders and termite mounds are instanced once; the burn raster is one 200 x 200 data texture refreshed at most
 * TEX_HZ times a second (and only when the sim time has moved); flames and smoke are two instanced billboard draws. `update` returns { grassDirty } (the fire changed enough that
 * the ground layer should be re-placed; at most every GRASS_MS).
 */
export function createTopendScene(THREE, ctx) {
  const { scene, sample, apronSample = sample, features = [], k = 1, apronR = 2600 } = ctx;
  const disposables = [], group = new THREE.Group();
  scene.add(group);
  const own = (o) => { disposables.push(o); return o; };
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  const merge = (list) => {
    const gs = list.map((p) => (p.geo.index ? p.geo.toNonIndexed() : p.geo));
    let total = 0;
    for (const g of gs) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), cols = new Float32Array(total * 3);
    let o = 0;
    gs.forEach((g, gi) => {
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      const c = list[gi].color;
      for (let i = 0; i < g.attributes.position.count; i++) { const tt = 0.85 + 0.3 * clamp(g.attributes.position.getZ(i) / (list[gi].h || 1), 0, 1); cols.set([c[0] * tt, c[1] * tt, c[2] * tt], (o + i) * 3); }
      o += g.attributes.position.count; g.dispose();
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    out.computeBoundingSphere();
    return own(out);
  };
  const stem = (r0, r1, len, lean, az, px, py, pz, seg = 5) => {
    const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1); g.rotateX(Math.PI / 2); g.translate(0, 0, len / 2);
    g.applyMatrix4(new THREE.Matrix4().makeTranslation(px, py, pz).multiply(new THREE.Matrix4().makeRotationZ(az)).multiply(new THREE.Matrix4().makeRotationX(lean)));
    return g;
  };
  const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, detail = 0) => { const g = new THREE.IcosahedronGeometry(r, detail); g.scale(sx, sy, sz); g.translate(x, y, z); return g; };
  const mat = own(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const matTwo = own(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const mk = (geo, material, cap, shadow = true) => {
    const m = new THREE.InstancedMesh(geo, material, cap);
    m.setColorAt(0, new THREE.Color(1, 1, 1)); m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true;
    group.add(m); own(m);
    return m;
  };
  const put = (mesh, i, x, y, z, sx, sy, sz, rz, rgb) => {
    dummy.rotation.set(0, 0, rz); dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix); col.setRGB(rgb[0], rgb[1], rgb[2]); mesh.setColorAt(i, col);
  };
  const done = (mesh, n) => { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; };

  // Unit trees (height 1, crown radius 1 horizontally): scaled per instance by (r, r, h). Crowns are lobed balls (the star kinds are flat fans); the trunk carries the bark colour.
  const crownGeo = (kind) => {
    const parts = [], rnd = (q) => hash2(7, q, 641);
    for (const l of crownLobes(kind, rnd)) {
      const small = kind === 'pandanus' || kind === 'cycad', cz = small ? 0.96 : 0.7 + l.dz * 0.2;
      parts.push({ geo: ball(l.sr, Math.cos(l.a) * l.rr, Math.sin(l.a) * l.rr, cz, small ? 1.5 : 1, small ? 0.5 : 1, small ? 0.7 * l.sz : l.sz * 0.75), color: [l.g, l.g, l.g], h: 1 });
    }
    return merge(parts);
  };
  const trunkGeo = (kind) => {
    const f = treeForm({ h: 1, r: 1, kind }, () => 0.5), eu = kind === 'woollybutt' || kind === 'stringybark';
    const parts = [{ geo: stem(0.04, kind === 'monsoon' ? 0.03 : 0.022, f.trunkH * 1.15, 0, 0, 0, 0, 0, 6), color: f.bark, h: 1 }];
    if (eu || kind === 'paperbark') for (let i = 0; i < 3; i++) parts.push({ geo: stem(0.02, 0.01, 0.34, 0.55, i * 2.1 + 0.4, 0, 0, f.trunkH * 0.85, 4), color: f.bark, h: 1 });
    return merge(parts);
  };
  const crowns = {}, trunks = {};
  for (const kd of KINDS) { const cap = kd === 'pandanus' || kd === 'cycad' ? CAPS.SMALL : CAPS.TREES; crowns[kd] = mk(crownGeo(kd), matTwo, cap); trunks[kd] = mk(trunkGeo(kd), mat, cap); }
  const ts = 1 + 0.4 * (k - 1);
  const trees = savannaTrees(apronSample, apronR);
  for (const f of features) if ((f.kind === 'tree' || f.kind === 'hollow') && fin(f.x) && fin(f.y)) trees.unshift({ x: f.x, y: f.y, h: clamp(f.veg || 10, 4, 22), r: 2.8 + 0.6 * hash2(Math.round(f.x), Math.round(f.y), 690), kind: f.kind === 'hollow' ? 'stringybark' : 'woollybutt', u: hash2(Math.round(f.x), Math.round(f.y), 691) }); // the model's refuge trees (terrain.js) are always drawn
  const counts = {};
  const placed = trees.filter((t) => { const cap = t.kind === 'pandanus' || t.kind === 'cycad' ? CAPS.SMALL : CAPS.TREES; counts[t.kind] = (counts[t.kind] || 0) + 1; return counts[t.kind] <= cap; });
  for (const kd of KINDS) {
    let n = 0;
    for (const t of placed) {
      if (t.kind !== kd) continue;
      const z = apronSample(t.x, t.y).dtm * k - 0.05, g = 0.85 + 0.3 * t.u, rgb = crownRgb(kd, t.u), f = treeForm({ ...t, h: t.h * ts }, () => 0.5), rz = t.u * 6.283;
      put(crowns[kd], n, t.x, t.y, z, t.r, t.r, t.h * ts, rz, [rgb[0] * g, rgb[1] * g, rgb[2] * g]);
      const q = 0.85 + 0.3 * hash2(n, 3, 642);
      put(trunks[kd], n, t.x, t.y, z, f.trunkR / 0.04, f.trunkR / 0.04, t.h * ts, rz, [q, q, q]);
      n++;
    }
    done(crowns[kd], n); done(trunks[kd], n);
  }
  // Scorched trunks: a black sleeve on the lower trunk of each eucalypt or paperbark standing on burning or burnt ground; height 3 m per 1000 kW/m (Kakadu fire intensity), never above the trunk.
  const scorchables = [];
  for (const t of placed) {
    if (t.kind !== 'woollybutt' && t.kind !== 'stringybark' && t.kind !== 'paperbark') continue;
    const f = treeForm({ ...t, h: t.h * ts }, () => 0.5);
    scorchables.push({ x: t.x, y: t.y, z: apronSample(t.x, t.y).dtm * k - 0.05, r: f.trunkR, th: f.trunkH, u: hash2(Math.round(t.x), Math.round(t.y), 695) });
  }
  const sleeveGeo = own((() => { const g = new THREE.CylinderGeometry(0.72, 1, 1, 6, 1); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.5); return g; })());
  const sleeveMesh = new THREE.InstancedMesh(sleeveGeo, own(new THREE.MeshLambertMaterial({ color: 0x14100d })), Math.max(1, scorchables.length));
  sleeveMesh.count = 0; sleeveMesh.frustumCulled = false; sleeveMesh.receiveShadow = true; group.add(sleeveMesh); own(sleeveMesh);
  let sleeveSig = '', lastSleeve = -1e9;
  function updateSleeves(f, season) {
    const I = (SPREAD[season] || SPREAD[Season.EARLY_DRY]).intensityKWm, sc = 3 * I / 1000;
    let n = 0;
    for (const t of scorchables) {
      const i = Math.floor((t.x - f.x0) / f.cell), j = Math.floor((t.y - f.y0) / f.cell);
      if (i < 0 || j < 0 || i >= f.nx || j >= f.ny) continue;
      const st = f.state[j * f.nx + i];
      if (st !== Burn.BURNING && st !== Burn.BURNT) continue;
      const h = Math.min(t.th * 1.02, Math.max(0.6, sc * (0.55 + 0.45 * t.u)));
      dummy.rotation.set(0, 0, 0); dummy.position.set(t.x, t.y, t.z); dummy.scale.set(t.r * 1.1, t.r * 1.1, h); dummy.updateMatrix();
      sleeveMesh.setMatrixAt(n++, dummy.matrix);
    }
    sleeveMesh.count = n; sleeveMesh.instanceMatrix.needsUpdate = true; stats.scorched = n;
  }

  // Sandstone boulders and cathedral termite mounds.
  const rockGeo = merge([{ geo: ball(1, 0, 0, 0.55, 1.1, 0.9, 0.7, 1), color: [1, 1, 1], h: 1 }, { geo: ball(0.6, 0.7, 0.3, 0.35, 1, 1, 0.8, 1), color: [0.92, 0.9, 0.88], h: 1 }]);
  const rockMesh = mk(rockGeo, mat, CAPS.ROCKS);
  const rocks = boulders(apronSample);
  for (const f of features) if (f.kind === 'boulder' && fin(f.x) && fin(f.y)) rocks.unshift({ x: f.x, y: f.y, r: Math.max(1, f.r || 2), u: hash2(Math.round(f.x), Math.round(f.y), 692) });
  rocks.length = Math.min(rocks.length, CAPS.ROCKS);
  rocks.forEach((b, i) => { const v = 0.85 + 0.3 * b.u, c = mixv([0.6, 0.4, 0.28], [0.52, 0.47, 0.42], b.u); put(rockMesh, i, b.x, b.y, apronSample(b.x, b.y).dtm * k - 0.1, b.r, b.r, b.r * (0.8 + 0.4 * b.u), b.u * 6.283, [c[0] * v, c[1] * v, c[2] * v]); });
  done(rockMesh, rocks.length);
  const moundGeo = (() => { // a ridged cone with a few buttresses: base radius 1, height 1
    const parts = [{ geo: stem(1, 0.18, 1, 0, 0, 0, 0, 0, 9), color: [1, 1, 1], h: 1 }];
    for (let i = 0; i < 5; i++) parts.push({ geo: stem(0.28, 0.06, 0.7, 0.22, i * 1.26, Math.cos(i * 1.26) * 0.55, Math.sin(i * 1.26) * 0.55, 0, 5), color: [0.95, 0.92, 0.9], h: 1 });
    return merge(parts);
  })();
  const moundMesh = mk(moundGeo, mat, CAPS.MOUNDS);
  const mounds = termiteMounds(sample);
  mounds.forEach((m, i) => { const v = 0.85 + 0.3 * m.u, c = mixv([0.62, 0.4, 0.26], [0.58, 0.5, 0.42], m.u * 0.8); put(moundMesh, i, m.x, m.y, sample(m.x, m.y).dtm * k - 0.1, m.r, m.r, m.h, m.u * 6.283, [c[0] * v, c[1] * v, c[2] * v]); });
  done(moundMesh, mounds.length);

  // The burn raster: one data texture over the fire grid, nearest-filtered (the shader roughens the edges); the uniforms go to the terrain material.
  const NX = FIRE_GRID.N, NY = FIRE_GRID.N;
  const burnData = new Uint8Array(NX * NY * 4);
  const burnTex = new THREE.DataTexture(burnData, NX, NY, THREE.RGBAFormat);
  burnTex.magFilter = burnTex.minFilter = THREE.NearestFilter; burnTex.generateMipmaps = false; burnTex.wrapS = burnTex.wrapT = THREE.ClampToEdgeWrapping; burnTex.needsUpdate = true;
  own(burnTex);
  const uniforms = { uBurnTex: { value: burnTex }, uBurnT: { value: new THREE.Vector4(FIRE_GRID.X0, FIRE_GRID.Y0, FIRE_GRID.CELL_M, FIRE_GRID.N) }, uBurnOn: { value: 0 } };

  // Flames and smoke: instanced billboards (unit quad), one attribute pair per instance.
  const billboard = (cap, vs, fs, { cyl, ...opts }) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const aC = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), aP = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    aC.setUsage?.(THREE.DynamicDrawUsage); aP.setUsage?.(THREE.DynamicDrawUsage);
    g.setAttribute('aC', aC); g.setAttribute('aP', aP);
    g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, ...opts,
      uniforms: { uTime: { value: 0 }, uCyl: { value: cyl ? 1 : 0 } } });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false; mesh.renderOrder = cyl ? 7 : 6;
    group.add(mesh); own(g); own(m);
    return { mesh, aC, aP, g, m };
  };
  const flames = billboard(FIRE_FX.FLAME_CAP, BILLBOARD_VS, FLAME_FS, { cyl: true, blending: THREE.AdditiveBlending });
  const smoke = billboard(FIRE_FX.SMOKE_CAP + FIRE_FX.HAZE_CAP, BILLBOARD_VS, SMOKE_FS, { cyl: false });

  const stats = { scorched: 0, haze: 0, trees: placed.length, rocks: rocks.length, mounds: mounds.length, texUpdates: 0, flames: 0, smokePuffs: 0, burning: 0, burnt: 0, burnSig: '' };
  let ignTrack = null, prevState = null; // fallback when the snapshot carries no `ign`: time each cell was first seen burning (cells already alight at first sight count as old)
  function ignOf(f, t) {
    if (f.ign) return f.ign;
    const n = f.nx * f.ny;
    if (!ignTrack || ignTrack.length !== n) { ignTrack = new Float32Array(n).fill(NaN); prevState = null; }
    const out = new Float32Array(n);
    let dist = null; // cells already alight at first sight: age from the chamfer distance (m) to the nearest unburnt cell over the head rate
    const rate = Math.max(0.3, (SPREAD[Season.LATE_DRY] || {}).headMs || 0.7);
    for (let c = 0; c < n; c++) {
      if (f.state[c] === Burn.BURNING) {
        if (Number.isNaN(ignTrack[c])) {
          if (prevState && prevState[c] === Burn.UNBURNT) ignTrack[c] = t;
          else {
            if (!dist) {
              dist = new Float32Array(n); const NXd = f.nx, NYd = f.ny, B = 1e4;
              for (let q = 0; q < n; q++) dist[q] = f.state[q] === Burn.UNBURNT ? 0 : B;
              for (let j = 0; j < NYd; j++) for (let i = 0; i < NXd; i++) { const q = j * NXd + i; let d = dist[q]; if (i > 0) d = Math.min(d, dist[q - 1] + 1); if (j > 0) d = Math.min(d, dist[q - NXd] + 1); dist[q] = d; }
              for (let j = NYd - 1; j >= 0; j--) for (let i = NXd - 1; i >= 0; i--) { const q = j * NXd + i; let d = dist[q]; if (i < NXd - 1) d = Math.min(d, dist[q + 1] + 1); if (j < NYd - 1) d = Math.min(d, dist[q + NXd] + 1); dist[q] = d; }
            }
            ignTrack[c] = t - Math.max(0, dist[c] - 1) * f.cell / rate;
          }
        }
        out[c] = Math.max(0, t - ignTrack[c]);
      } else out[c] = Infinity;
    }
    prevState = f.state.slice();
    return out;
  }
  let lastTex = -1e9, lastT = NaN, lastFx = -1e9, lastGrass = -1e9, grassSig = '';
  let curIgn = null;
  function update({ camera, te = null, dist = 600, nowMs = 0 } = {}) {
    const tsec = nowMs / 1000;
    flames.m.uniforms.uTime.value = tsec; smoke.m.uniforms.uTime.value = tsec;
    let grassDirty = false;
    if (!te || !te.fire) { // no fire state: the unburnt savanna
      if (uniforms.uBurnOn.value) { uniforms.uBurnOn.value = 0; burnData.fill(0); burnTex.needsUpdate = true; grassDirty = true; }
      flames.g.instanceCount = 0; smoke.g.instanceCount = 0; stats.flames = 0; stats.smokePuffs = 0;
      return { grassDirty };
    }
    const f = te.fire;
    if (f.nx === NX && f.ny === NY && (nowMs - lastTex >= FIRE_FX.TEX_MIN_MS) && te.t !== lastT) {
      const ignA = ignOf(f, te.t), c = burnImage(f, burnData, ignA); curIgn = ignA;
      burnTex.needsUpdate = true; uniforms.uBurnOn.value = 1; uniforms.uBurnT.value.set(f.x0, f.y0, f.cell, f.nx);
      lastTex = nowMs; lastT = te.t; stats.texUpdates++; stats.burning = c.burning; stats.burnt = c.burnt;
      const sig = `${c.burning}:${c.burnt}`;
      if (sig !== grassSig && nowMs - lastGrass >= FIRE_FX.GRASS_MS) { grassSig = sig; lastGrass = nowMs; grassDirty = true; }
      stats.burnSig = grassSig;
    }
    if (nowMs - lastSleeve >= 1000 && curIgn) { const sg = `${stats.burning}:${stats.burnt}`; if (sg !== sleeveSig) { sleeveSig = sg; updateSleeves(f, te.season); } lastSleeve = nowMs; }
    if (nowMs - lastFx >= 120) { // flames and smoke follow the sim snapshot a few times a second
      lastFx = nowMs;
      const sz = flameSize(te.season), per = FIRE_FX.FLAMES_PER_CELL[te.season] || 2, cell = f.cell || FIRE_GRID.CELL_M;
      let n = 0;
      const A = flames.aC.array, P = flames.aP.array;
      const ig = curIgn, NXc = f.nx, edge = [];
      if (ig) for (let c = 0; c < f.state.length; c++) {
        if (f.state[c] !== Burn.BURNING || !(ig[c] < FLAME_S)) continue; // only where the ground still shows flame (review look S3)
        const i = c % NXc, j = (c - i) / NXc;
        if ((i > 0 && f.state[c - 1] === Burn.UNBURNT) || (i < NXc - 1 && f.state[c + 1] === Burn.UNBURNT) || (j > 0 && f.state[c - NXc] === Burn.UNBURNT) || (j < f.ny - 1 && f.state[c + NXc] === Burn.UNBURNT)) edge.push(c);
      }
      const keep = Math.min(1, FIRE_FX.FLAME_CAP / Math.max(1, edge.length * per));
      for (const c of edge) {
        const i = c % NXc, j = (c - i) / NXc, cx = f.x0 + (i + 0.5) * cell, cy = f.y0 + (j + 0.5) * cell, fade = 1 - 0.6 * sstep(FLAME_S * 0.5, EDGE_S, ig[c]);
        const tw = 0.6 + 0.4 * Math.sin(tsec * 2.3 + hash2(i, j, 655) * 30); // tongues come and go
        for (let q = 0; q < per && n < FIRE_FX.FLAME_CAP; q++) {
          const ph = hash2(i * 7 + q, j, 670);
          if (hash2(i, j * 5 + q, 656) > keep * (0.55 + 0.45 * tw)) continue;
          const x = cx + (hash2(i, j, 650 + q) - 0.5) * cell, y = cy + (hash2(i, j, 660 + q) - 0.5) * cell, z = sample(x, y).dtm * k, s2 = (0.7 + 0.7 * ph) * fade;
          A[n * 4] = x; A[n * 4 + 1] = y; A[n * 4 + 2] = z - 0.05; A[n * 4 + 3] = sz.w * (0.8 + 0.4 * ph);
          P[n * 4] = sz.h * s2; P[n * 4 + 1] = ph; P[n * 4 + 2] = 0.85; P[n * 4 + 3] = 0;
          n++;
        }
      }
      flames.g.instanceCount = n; stats.flames = n; flames.aC.needsUpdate = true; flames.aP.needsUpdate = true;
      let m = 0;
      const SA = smoke.aC.array, SP = smoke.aP.array;
      for (const c of te.smoke || []) {
        const gz = sample(c.x, c.y).dtm * k;
        for (const p of smokePuffs(c, te.wind)) {
          if (m >= FIRE_FX.SMOKE_CAP) break;
          SA[m * 4] = p.x; SA[m * 4 + 1] = p.y; SA[m * 4 + 2] = gz + p.z * k; SA[m * 4 + 3] = p.r * 2;
          SP[m * 4] = 0; SP[m * 4 + 1] = hash2(m, Math.round(c.x), 680); SP[m * 4 + 2] = p.a; SP[m * 4 + 3] = clamp(0.2 + 0.5 * (p.z / Math.max(1, c.h || 60)), 0, 1);
          m++;
        }
      }
      let hz = 0; // a thin low haze over the smouldering ground
      if (curIgn) for (let c = 0; c < f.state.length && hz < FIRE_FX.HAZE_CAP; c += 3) {
        if (f.state[c] !== Burn.BURNING || !(curIgn[c] >= FLAME_S && curIgn[c] < EMBER_S)) continue;
        const i = c % NXc, j = (c - i) / NXc;
        if (hash2(i, j, 657) > 0.5) continue;
        const x = f.x0 + (i + hash2(i, j, 658)) * cell, y = f.y0 + (j + hash2(i, j, 659)) * cell, gz = sample(x, y).dtm * k;
        SA[m * 4] = x; SA[m * 4 + 1] = y; SA[m * 4 + 2] = gz + 1.5 + 2.5 * hash2(i, j, 653) + 0.8 * Math.sin(tsec * 0.4 + i); SA[m * 4 + 3] = 14 + 8 * hash2(i, j, 654);
        SP[m * 4] = 0; SP[m * 4 + 1] = hash2(i, j, 652); SP[m * 4 + 2] = 0.11 * (1 - sstep(FLAME_S, EMBER_S, curIgn[c])); SP[m * 4 + 3] = 0.35;
        m++; hz++;
      }
      stats.haze = hz;
      smoke.g.instanceCount = m; stats.smokePuffs = m; smoke.aC.needsUpdate = true; smoke.aP.needsUpdate = true;
    }
    return { grassDirty };
  }
  function dispose() { scene.remove(group); for (const o of disposables) o.dispose?.(); }
  return { update, dispose, stats, group, uniforms, burnTex };
}
