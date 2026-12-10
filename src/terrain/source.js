// Terrain source switch and measured-DTM codec (PHASE5-PLAN B1). Owner: cloud session (B1 lane).
// 'procedural' (default) leaves every existing module untouched. '3dep' makes loadDtm() return a
// bilinear sampler over the generated src/terrain/dtm-data.js grid (USGS 3DEP 1 m bare-earth DTM).
// The base.js blend that consumes it is not wired yet: it waits on the user's creek decision (SITE.md §6)
// and on the shared base.js work (REALISM #3).

const readSource = () => {
  let v;
  if (typeof process !== 'undefined' && process.env) v = process.env.TERRAIN_SOURCE;
  if (typeof location !== 'undefined' && location.search) {
    const q = new URLSearchParams(location.search).get('terrain');
    if (q) v = q;
  }
  // Published artifacts never receive the query string, so the page's toggle stores the choice and reloads.
  try { if (typeof localStorage !== 'undefined' && localStorage.getItem('gpf-terrain')) v = localStorage.getItem('gpf-terrain'); } catch { /* storage blocked */ }
  return v === '3dep' ? '3dep' : 'procedural';
};

/** 'procedural' | '3dep'. Read once at module load, so a run never mixes sources. */
export const TERRAIN_SOURCE = readSource();

const b64ToBytes = (s) => {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(s, 'base64'));
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const bytesToB64 = (u8) => {
  if (typeof Buffer !== 'undefined') return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
  let s = '';
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s);
};

/**
 * Quantize a row-major Float32/Float64 grid (row 0 = north edge, y = y0 + (ny-1)*step) into the
 * dtm-data.js wire form: { header: {nx, ny, x0, y0, step, zMin, scale}, data: base64 Uint16 LE }.
 * scale is metres per count, chosen so relief fits 0..65535.
 */
export function encodeGrid(z, { nx, ny, x0, y0, step }) {
  if (z.length !== nx * ny) throw new Error(`grid length ${z.length} != ${nx}*${ny}`);
  let zMin = Infinity, zMax = -Infinity;
  for (const v of z) { if (!Number.isFinite(v)) throw new Error('non-finite elevation'); if (v < zMin) zMin = v; if (v > zMax) zMax = v; }
  const scale = Math.max(zMax - zMin, 1e-6) / 65535;
  const u = new Uint16Array(nx * ny);
  for (let i = 0; i < u.length; i++) u[i] = Math.round((z[i] - zMin) / scale);
  const le = new Uint8Array(u.length * 2);
  for (let i = 0; i < u.length; i++) { le[2 * i] = u[i] & 255; le[2 * i + 1] = u[i] >> 8; }
  return { header: { nx, ny, x0, y0, step, zMin, scale }, data: bytesToB64(le) };
}

/** Inverse of encodeGrid. Returns { ...header, z: Float32Array } (metres, row 0 = north). */
export function decodeGrid({ header, data }) {
  const { nx, ny } = header;
  const b = b64ToBytes(data);
  if (b.length !== nx * ny * 2) throw new Error(`payload ${b.length} bytes != ${nx * ny * 2}`);
  const z = new Float32Array(nx * ny);
  for (let i = 0; i < z.length; i++) z[i] = header.zMin + (b[2 * i] | (b[2 * i + 1] << 8)) * header.scale;
  return { ...header, z };
}

/**
 * Bilinear sampler over a decoded grid in frame coordinates (x east, y north, metres).
 * Posts sit at x0 + i*step, y0 + j*step; outside the grid the value is clamped to the edge
 * (base.js blends back to procedural outside the frame).
 */
export function makeSampler(g) {
  const { nx, ny, x0, y0, step, z } = g;
  return (x, y) => {
    const fx = Math.min(Math.max((x - x0) / step, 0), nx - 1);
    const fy = Math.min(Math.max((y - y0) / step, 0), ny - 1);
    const i = Math.min(Math.floor(fx), nx - 2), j = Math.min(Math.floor(fy), ny - 2);
    const tx = fx - i, ty = fy - j;
    const row = (jj) => (ny - 1 - jj) * nx; // row 0 is the north edge
    const a = z[row(j) + i], b = z[row(j) + i + 1], c = z[row(j + 1) + i], d = z[row(j + 1) + i + 1];
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  };
}

/** Resolves to a sampler over the measured DTM, or null in procedural mode. */
export async function loadDtm() {
  if (TERRAIN_SOURCE !== '3dep') return null;
  const mod = await import('./dtm-data.js');
  const g = decodeGrid(mod.DTM);
  return { header: mod.DTM.header, meta: mod.META, sample: makeSampler(g) };
}
