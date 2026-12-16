// Great Plains Fear Model: fear overlays, pure helpers (no DOM, no THREE). Used by fear.js (link recording), render.js and view3d.js
// (alarm-link timing and look) and ui.js (the "Mean fear by species" chart). Every number here is a display choice and is tagged
// `illustrative`, except the speed of sound, which is the same 343 m/s that render.js uses for the call rings.

/** Alarm-link display constants. */
export const LINK = Object.freeze({
  MIN_DF: 0.02, // illustrative: a listener's fear rise smaller than this is not drawn as a "who warned whom" link
  CAP: 600, // illustrative: links kept (a ring buffer, oldest overwritten)
  FADE_S: 3, // illustrative: seconds a link takes to fade out once the sound has reached the listener
  GROW_S: 0.35, // illustrative: seconds the arc takes to draw from caller to listener (skipped under reduced motion)
  COLOR_GAIN: 2, // illustrative: tone = min(1, dF * gain), so a rise of 0.5 reads as the deep end of the fear ramp
  WIDTH_MIN_PX: 1, // illustrative: 2-D arc width for the smallest rise
  WIDTH_MAX_PX: 4, // illustrative: ... and for a rise of 1
  BULGE: 0.16, // illustrative: 2-D arc sideways bulge as a fraction of the caller-to-listener distance
  ARROW_PX: 7, // illustrative: 2-D arrowhead length
  SOUND_MS: 343, // speed of sound in air at 20 C (the same value render.js uses for the call rings)
  WATER_SOUND_MS: 1500, // speed of sound in seawater, a standard round value (reef links on the water channel; render.js uses the reef value for rings)
});

/** Fear-chart constants. */
export const SERIES = Object.freeze({
  WINDOW_S: 300, // illustrative: the chart shows the last 5 simulated minutes
  EVERY_S: 1, // illustrative: one sample per simulated second
  MAX_LINES: 8, // illustrative: lines drawn (the species with the highest peak in the window)
  EPS: 0.005, // illustrative: a species counts as having fear in the window if its mean F reached this
});

/** Categorical line colours (illustrative), a light-theme and a dark-theme set; colour-blind-safe hues (Okabe-Ito based). */
export const SERIES_COLORS = Object.freeze({
  light: Object.freeze(['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#9A6A00', '#8A8D00', '#6A3D9A', '#5A6B63']),
  dark: Object.freeze(['#56B4E9', '#E69F00', '#2FD0A0', '#F4A6D0', '#F0E442', '#A3E635', '#C3A6FF', '#B5C4BC']),
});

/** Fixed-capacity ring buffer. at(0) is the oldest item. Pushing past `cap` overwrites the oldest. */
export function createRing(cap) {
  const n0 = Math.max(1, Math.floor(cap) || 1);
  const buf = new Array(n0);
  let head = 0, size = 0; // head: index of the oldest item
  return {
    cap: n0,
    push(x) {
      if (size < n0) { buf[(head + size) % n0] = x; size++; }
      else { buf[head] = x; head = (head + 1) % n0; }
    },
    get size() { return size; },
    at(i) { return i >= 0 && i < size ? buf[(head + i) % n0] : undefined; },
    clear() { buf.fill(undefined); head = 0; size = 0; },
  };
}

/**
 * Timing and strength of an alarm link at sim time `now`. A link `{ t, d, dF }` was created when a call made at time t reached a
 * listener d metres away; it appears when the sound front gets there (t + d / 343), grows to full length over GROW_S (at once if
 * `calm`), then fades linearly over FADE_S. Writes into `out` (no allocation) and returns it: { visible, arrive, age, grow, alpha, tone, width }.
 */
export function linkPhase(link, now, calm, out = {}) {
  const arrive = link.t + (link.d || 0) / (link.channel === 'water' ? LINK.WATER_SOUND_MS : LINK.SOUND_MS);
  const age = now - arrive;
  out.arrive = arrive; out.age = age;
  out.visible = age >= 0 && age < LINK.FADE_S;
  out.grow = calm ? 1 : Math.min(1, age / LINK.GROW_S);
  out.alpha = out.visible ? 1 - age / LINK.FADE_S : 0;
  out.tone = linkTone(link.dF);
  out.width = LINK.WIDTH_MIN_PX + (LINK.WIDTH_MAX_PX - LINK.WIDTH_MIN_PX) * Math.min(1, Math.max(0, link.dF || 0));
  return out;
}
/** Fear-ramp position in [0, 1] for a link's fear rise dF (feed to fearRGB). */
export function linkTone(dF) { return Math.min(1, Math.max(0, (dF || 0) * LINK.COLOR_GAIN)); }

/** Mean fear per species over `animals` ({id, speciesId}); `fearOf(id)` gives F. Returns { speciesId: mean }. */
export function meanFearBySpecies(animals, fearOf) {
  const sum = {}, cnt = {};
  for (const a of animals) {
    const f = Number(fearOf(a.id)) || 0;
    sum[a.speciesId] = (sum[a.speciesId] || 0) + f;
    cnt[a.speciesId] = (cnt[a.speciesId] || 0) + 1;
  }
  const out = {};
  for (const k of Object.keys(sum)) out[k] = sum[k] / cnt[k];
  return out;
}

/** Rolling per-species mean-fear history, sampled once per `everyS` simulated seconds. A sim time that goes backwards (reset) clears it. */
export function createSeries({ windowS = SERIES.WINDOW_S, everyS = SERIES.EVERY_S } = {}) {
  const ring = createRing(Math.ceil(windowS / everyS) + 1);
  let lastT = -Infinity;
  return {
    windowS, everyS,
    /** Offer the current sim time; takes a sample if `everyS` has passed. Returns true if one was taken. */
    sample(t, animals, fearOf) {
      if (!Number.isFinite(t)) return false;
      if (t < lastT) { ring.clear(); lastT = -Infinity; }
      if (t - lastT < everyS) return false;
      lastT = t;
      ring.push({ t, m: meanFearBySpecies(typeof animals === 'function' ? animals() : animals, fearOf) }); // a function defers building the list until a sample is due
      return true;
    },
    clear() { ring.clear(); lastT = -Infinity; },
    get size() { return ring.size; },
    last() { return ring.at(ring.size - 1); },
    /**
     * The lines to draw for the last `windowS` seconds: species whose mean F reached `eps`, highest peak first, at most `max`.
     * Each is { id, peak, t: [...], v: [...] } (v is 0 where a species had no animals).
     */
    lines(max = SERIES.MAX_LINES, eps = SERIES.EPS) {
      const peak = new Map();
      for (let i = 0; i < ring.size; i++) {
        const s = ring.at(i);
        for (const id of Object.keys(s.m)) if (s.m[id] > (peak.get(id) || 0)) peak.set(id, s.m[id]);
      }
      const ids = [...peak.keys()].filter((id) => peak.get(id) >= eps)
        .sort((a, b) => peak.get(b) - peak.get(a) || (a < b ? -1 : 1)).slice(0, max);
      return ids.map((id) => {
        const t = [], v = [];
        for (let i = 0; i < ring.size; i++) { const s = ring.at(i); t.push(s.t); v.push(s.m[id] || 0); }
        return { id, peak: peak.get(id), t, v };
      });
    },
  };
}

/**
 * Keep each species on the same palette slot while it stays on the chart. `slots` is a persistent Map(id -> index); new ids take the
 * lowest slot not held by another currently shown id (falling back to id order modulo n). Returns the slot for each id in `ids`.
 */
export function assignColorSlots(slots, ids, n = SERIES_COLORS.light.length) {
  const shown = new Set(ids);
  for (const [id] of slots) if (!shown.has(id)) slots.delete(id);
  const used = new Set(slots.values());
  for (const id of ids) {
    if (slots.has(id)) continue;
    let k = 0;
    while (k < n && used.has(k)) k++;
    if (k >= n) k = slots.size % n;
    slots.set(id, k); used.add(k);
  }
  return ids.map((id) => slots.get(id));
}

/** Palette for a background colour string ('#rrggbb' or 'rgb(...)'): the dark set when the background is dark. */
export function paletteFor(bg) {
  const str = String(bg || '');
  let c = null;
  const h = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(str.trim());
  if (h) c = [h[1], h[2], h[3]].map((x) => parseInt(x, 16));
  else { const r = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(str); if (r) c = [Number(r[1]), Number(r[2]), Number(r[3])]; }
  if (!c) return SERIES_COLORS.light;
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < 128 ? SERIES_COLORS.dark : SERIES_COLORS.light;
}

/** Y-axis maximum for a peak mean F: 0.25, 0.5 or 1 (so the alert and flight ticks stay readable). */
export function chartYMax(peak) { return peak <= 0.25 ? 0.25 : peak <= 0.5 ? 0.5 : 1; }

/**
 * Lines for the populations chart from sim.populations() ({ t: [], counts: { id: [] } }): each species' count divided by its first
 * sampled count (1.0 = when the layer was switched on). Only species whose count changed, largest swing first, at most `max`.
 * Returns [{ id, dev, t, v }].
 */
export function popLines(pop, max = SERIES.MAX_LINES) {
  if (!pop || !pop.t || !pop.t.length || !pop.counts) return [];
  const out = [];
  for (const id of Object.keys(pop.counts)) {
    const c = pop.counts[id], c0 = c[0];
    if (!(c0 > 0)) continue;
    let dev = 0;
    const v = c.map((x) => { const r = x / c0; dev = Math.max(dev, Math.abs(r - 1)); return r; });
    if (dev > 0) out.push({ id, dev, t: pop.t, v });
  }
  return out.sort((a, b) => b.dev - a.dev || (a.id < b.id ? -1 : 1)).slice(0, max);
}

/** Grass ramp (illustrative): bare = tan, full = yellow-green; distinct from the fear hue and the terrain ramp. Returns [r, g, b] for biomass v in (0, 1]. */
export const GRASS_BARE = Object.freeze([198, 168, 118]); // illustrative
export const GRASS_FULL = Object.freeze([134, 184, 40]); // illustrative
export function grassRGB(v, out = [0, 0, 0]) {
  const u = Math.min(1, Math.max(0, Number(v) || 0));
  for (let k = 0; k < 3; k++) out[k] = Math.round(GRASS_BARE[k] + (GRASS_FULL[k] - GRASS_BARE[k]) * u);
  return out;
}
