// Ecotone page (1.20.0, Phase 5 of the ecotone study; vault "GPF Upgrade 1 Ecotone Edition"): two biomes side by side, each in its own frame
// (biome.js reads the biome once per page, so one page cannot hold two). This module is pure: the seam geometry, the threat translation and
// the hand-off of airborne alarm calls across the shared edge, the same rules as tools/experiments/ecotone.mjs (phase 1, no strip, no crossing).
// What crosses: airborne calls with a threat, made within BAND_M of the seam, re-emitted in the neighbour at the mirrored position (the seam
// is one line; the two maps continue across it), with the threat translated to the neighbour's equivalent and a cross-biome eavesdropping
// reliability `rx` (sim.hearForeign, foreignR). No study measures alarms crossing a grassland-desert edge (evidence search 2026-11-27): the
// whole coupling is a labelled hypothesis, and rx is a slider.

/** Pairs the page offers: west|east. */
export const PAIRS = Object.freeze({ 'plains+desert': ['plains', 'desert'] });
export const BAND_M = 800; // illustrative: calls made this close to the seam are offered to the neighbour (the harness default)
export const SEAM_PAD_M = 30; // the seam lies this far beyond each map's outermost spawned animal (harness default)
export const RX_DEFAULT = 0.5; // illustrative: cross-biome eavesdropping reliability (harness runs used 0, 0.25, 0.5, 1)

/** Threat translation between rosters (tools/experiments/ecotone.mjs THREAT_MAP). A threat with no entry is dropped: the neighbour has no
 *  equivalent row in its D table. Plains raptors -> nothing in the desert (its D table has no diurnal raptor; a roster gap, vault item 5);
 *  bobcat -> coyote is a lumping to review. */
export const THREAT_MAP = Object.freeze({
  'plains>desert': Object.freeze({ coyote: 'desert-coyote', 'swift-fox': 'kit-fox', 'prairie-rattlesnake': 'western-diamondback' }),
  'desert>plains': Object.freeze({ 'desert-coyote': 'coyote', 'kit-fox': 'swift-fox', bobcat: 'coyote', 'western-diamondback': 'prairie-rattlesnake', 'mojave-rattlesnake': 'prairie-rattlesnake', sidewinder: 'prairie-rattlesnake' }),
});

/** Seam geometry from the two maps' animals: west map's seam x (east of its easternmost animal), east map's seam x (west of its westernmost),
 *  and each map's y centre, so positions carry across: x' = seamTo + (x - seamFrom), y' = y - cyFrom + cyTo. */
export function seams(westAnimals, eastAnimals, pad = SEAM_PAD_M) {
  const ext = (as) => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const a of as) { x0 = Math.min(x0, a.x); x1 = Math.max(x1, a.x); y0 = Math.min(y0, a.y); y1 = Math.max(y1, a.y); } return { x0, x1, cy: (y0 + y1) / 2 }; };
  const w = ext(westAnimals), e = ext(eastAnimals);
  return { west: { seam: Math.min(998, w.x1 + pad), cy: w.cy }, east: { seam: Math.max(-998, e.x0 - pad), cy: e.cy } };
}

const airborne = (e) => !e.channel || e.channel === 'AIR' || e.channel === 'air';

/**
 * Translate one map's new calls for its neighbour. `calls`: sim.calls() entries not yet handed on; `from`/`to`: biome names; `geo`: seams();
 * `fromSide`: 'west' | 'east'; `speciesOf(id)`: the caller's species. Returns { out: events for to.hearForeign, dropped, offered }.
 */
export function handOff(calls, from, to, geo, fromSide, rx, speciesOf = () => undefined, band = BAND_M) {
  const map = THREAT_MAP[`${from}>${to}`] || {};
  const A = geo[fromSide], B = geo[fromSide === 'west' ? 'east' : 'west'];
  const out = []; let dropped = 0, offered = 0;
  for (const e of calls) {
    if (e.threatId == null || !airborne(e)) continue;
    if (String(e.callerId).startsWith('foreign:')) continue; // never echo a call back across the seam
    const s = e.x - A.seam;
    if (Math.abs(s) > band) continue;
    offered++;
    const th = map[e.threatId];
    if (!th) { dropped++; continue; }
    out.push({ callerId: `foreign:${from}:${speciesOf(e.callerId) || 'unknown'}`, type: e.type, threatId: th, sl: e.sl, freqKHz: e.freqKHz, alt: e.alt || 0,
      x: B.seam + s, y: e.y - A.cy + B.cy, foreignR: rx });
  }
  return { out, dropped, offered };
}
