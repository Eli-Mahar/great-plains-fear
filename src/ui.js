// Great Plains Fear Model: UI wiring (P3-UI). Pure helpers are exported and DOM-free (test/ui.test.mjs, test/ui-terrain.test.mjs);
// start() does all DOM work. No animation is added here: motion comes only from render.js, which honours
// prefers-reduced-motion. A toy model of how alarm information could spread, not a prediction.
import { LANDMARKS, CallType, DEFAULT_SEED } from './contracts.js';
import { withLionfish, readout as lionReadout } from './reef/lionfish.js';
import { sample, spawnAll, allFeatures, POOLS } from './terrain/index.js';
import {
  SPECIES, SPECIES_BY_ID, D, R, DOM, THREATS, CITATIONS, defaultCall, alarmCall,
} from './species.js';
import { createSim, SCENARIOS, THIRSTY } from './sim.js';
import { ambientNoiseDb, maxAudibleRange } from './fear.js';
import { createRenderer, fitMpp, fearRGB, fearBand, FEAR_BANDS } from './render.js';
import { createView3D } from './view3d.js';
import { createSeries, assignColorSlots, paletteFor, chartYMax, popLines, SERIES, LINK } from './overlay.js';
import { APPEARANCE } from './look.js';
import { sliderToMpp, mppToSlider, ZOOM_BUTTON_FACTOR, ZOOM_MPP_MIN, ZOOM_SLIDER_STEPS, selectedZoomMpp } from './zoom.js';
import { VERSION } from './version.js';
import { BIOME, BIOME_LABEL, LABELS, UNDERWATER, ARBOREAL, NIVAL, RIVERINE, ARID, ROLES } from './biome.js';
const TIDAL = BIOME === 'mangrove'; // mangrove delta (local flag; biome.js TIDAL is the same test)
const PYRIC = BIOME === 'topend'; // Top End savanna (local flag; biome.js PYRIC is the same test)
import { FOREST } from './amazon/cues.js';
import { PERCH_ALT } from './amazon/ids.js';
import { territories as amzTerritories, pools as amzPools, tamarinRange as amzTamarin } from './amazon/terrain.js';
import { buildMapOverlay as amzMapOverlay, LEGEND as AMZ_LEGEND } from './amazon/map.js';
import { owlNests as arcNests, gooseColony as arcColony, pools as arcPools, allFeatures as arcFeatures, warmSnow as arcWarmSnow, snowpack as arcSnowpack } from './arctic/terrain.js';
import { snowFieldFor as arcSnowField, SNOW_FIELD as ARC_SNOW_FIELD } from './arctic/scene.js';
import { buildMapOverlay as arcMapOverlay, LEGEND as ARC_LEGEND } from './arctic/map.js';
import { SUBNIVEAN, FLY_ALT } from './arctic/ids.js';
import { DIEL } from './reef/diel.js';
import { MEDIUM_OF as RIV_MEDIUM, Medium as RIV_M } from './river/ids.js';
import { depthAt as rivDepthAt, wingDams as rivWingDams, lodge as rivLodge } from './river/terrain.js';
import { RIV_LEGEND } from './river/map.js';
import { DESERT_LEGEND } from './desert/map.js';
import { TOPEND_LEGEND, readout as teReadout, frameShare as teShare } from './topend/map.js';
import { Season as TE_SEASON, SPREAD as TE_SPREAD, FIRE_GRID as TE_GRID } from './topend/ids.js';
import { MANGROVE_LEGEND, stageCounts as mgStageCounts } from './mangrove/map.js';
import { LANDMARK_SPOTS as MG_SPOTS } from './mangrove/terrain.js';
import { TIDE as MG_TIDE } from './mangrove/ids.js';
import { ID as RIV_ID } from './river/ids.js';
/** River reading of the strata: each animal has a medium (src/river/ids.js MEDIUM_OF). */
const RIV_STRATUM = (sp) => ({ [RIV_M.WATER]: 'in the water (fish)', [RIV_M.AIR]: 'in the air, perched in floodplain trees', [RIV_M.WADER]: 'wading the shallows and on land', [RIV_M.AMPHIBIOUS]: 'on the water and the bank' }[RIV_MEDIUM[sp.id]] || sp.stratum.toLowerCase().replace('_', '/'));
/** Reef reading of the strata (src/reef/species.js header). */
/** Arctic stratum text: lemmings live under the snow, fliers hunt at a height (ids.js FLY_ALT), the rest are on the ground or low in the tussocks. */
const ARC_STRATUM = (sp) => (SUBNIVEAN.includes(sp.id) ? 'under the snow in winter, on the ground after the melt' : FLY_ALT[sp.id] ? `in the air, ${FLY_ALT[sp.id][0]}-${FLY_ALT[sp.id][1]} m above ground (illustrative)` : sp.stratum === 'GRASS' ? 'low in the sedge and tussocks' : sp.stratum.toLowerCase().replace('_', '/'));
const REEF_STRATUM =Object.freeze({ BURROW: 'crevice or burrow', GROUND: 'on or just over the bottom', SHRUB_RIPARIAN: 'among coral and sea fans', AIR: 'mid-water', GRASS: 'seagrass' });
import { waterNoiseDb, waterAudibleRange } from './reef/cues.js';
import { TERRAIN_SOURCE } from './terrain/source.js';
import { TERRAIN_META } from './terrain/base.js';

const POOL = POOLS[0]; // the original creek pool; the two outer-range pools are POOLS[1..]

// ---------- UI constants ----------
export const UI = Object.freeze({
  TARGET_FPS: 30, // PLAN §4 P1-E: the 3-D view should orbit at 30 fps or better
  BENCH_SECONDS: 8, // spec: length of the 3-D benchmark
  BENCH_SETTLE_MS: 1000, // spec: wait for the view to settle before timing
  PANEL_HZ: 4, // illustrative: live panel refresh rate
  RISK_REFRESH_MS: 1000, // spec: perceived-risk field recomputed at most ~1 Hz
  RISK_CELL_M: 20, // 20 m cell over the 2 km frame: 100 x 100 cells, the same count as the spec's 10 m cell over the old 1 km frame (illustrative)
  CLICK_SLOP_PX: 5, // illustrative: pointer movement under this is a click, not a drag
  LOG_SHOWN: 30, // illustrative: dominance entries shown
  ROW_MAX: 8, // illustrative: rows shown per D/R list
  MAX_RANGE_CAP_M: 1500, // illustrative: cap on the call-ring cut-off distance
  SCENARIO_VIEW: {
    'eagle-overflight': { x: 0, y: 0, mpp: 0.9 },
    'windy-day': { x: 0, y: 0, mpp: 0.9 },
    'coyote-dusk': { x: -150, y: 20, mpp: 0.5 },
    waterhole: { x: POOL.x, y: POOL.y, mpp: 0.5 },
    'badger-coyote': { x: -90, y: 25, mpp: 0.35 },
    // Arctic (src/arctic/terrain.js SCRIPT, goose colony at 330, 95). 'fox-mousing' and 'ermine-hunt' put the hunter by a random lemming, so a wide view;
    // 'plover-display' is re-aimed at the plover's nest when it runs (run()).
    'fox-mousing': { x: 0, y: 0, mpp: 1.2 },
    'ermine-hunt': { x: 0, y: 0, mpp: 1.2 },
    'wolf-muskox': { x: -390, y: 535, mpp: 0.7 },
    'lemming-crash': { x: 330, y: 95, mpp: 0.6 },
    'raven-cache': { x: -300, y: 70, mpp: 0.35 },
    'plover-display': { x: 0, y: 0, mpp: 0.4 },
    // Amazon (src/amazon/terrain.js: tamarin range -160,-50; tf-1 flock -180,140; boa at -48,138; swarm start -300,20)
    'amazon-playback': { x: -140, y: -50, mpp: 0.35 },
    'amazon-control': { x: -140, y: -50, mpp: 0.35 },
    'sentinel-removal': { x: -165, y: 145, mpp: 0.4 },
    'ocelot-floor': { x: -160, y: -60, mpp: 0.35 },
    'harpy-troop': { x: -160, y: -45, mpp: 0.35 },
    'army-ants': { x: -200, y: 140, mpp: 0.3 },
    'false-alarm': { x: -165, y: 145, mpp: 0.4 },
    'titi-boa': { x: -50, y: 135, mpp: 0.2 },
    // River (src/river/terrain.js SCRIPT; backwater lake at 560, 150). 'eagle-overflight' and 'coyote-dusk' are re-aimed for the river when they run (run()).
    'pike-weed-edge': { x: 540, y: 150, mpp: 0.25 },
    'dye-test': { x: 285, y: 230, mpp: 1.4 },
    'barge-passes': { x: 0, y: 0, mpp: 1.6 }, // the tow reaches the middle of the reach after about 5 min
    'flood-pulse': { x: 300, y: 250, mpp: 1.6 },
    'teach-bluegill': { x: 545, y: 160, mpp: 0.25 },
    'osprey-pirate': { x: 190, y: 50, mpp: 0.6 },
    // Desert (src/desert/terrain.js SCRIPT: scenario mound near (-420, -260); squirrel on the low bajada at (620, 120))
    'snake-at-the-mound': { x: -420, y: -260, mpp: 0.1 },
    'squirrel-flags': { x: 620, y: 120, mpp: 0.1 },
    'full-moon': { x: -420, y: -260, mpp: 0.8 },
    'new-moon': { x: -420, y: -260, mpp: 0.8 },
    'owl-pass': { x: -420, y: -260, mpp: 0.6 },
  }, // illustrative camera choices
});

// ---------- Pure helpers ----------
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const shortName = (sp) => (sp ? sp.name.replace(/ \(.*\)$/, '').toLowerCase() : '?');
const nameOf = (byId, id) => shortName(byId[id]);

/** D rows for species `id`: who it endangers (as threat) and what endangers it (as listener), sorted desc. */
export function dRows(Dm, byId, id, max = UI.ROW_MAX) {
  const endangers = [], endangeredBy = [];
  for (const other of Object.keys(byId)) {
    const out = (Dm[id] && Dm[id][other]) || 0;
    const inn = (Dm[other] && Dm[other][id]) || 0;
    if (out > 0) endangers.push({ id: other, name: nameOf(byId, other), v: out });
    if (inn > 0) endangeredBy.push({ id: other, name: nameOf(byId, other), v: inn });
  }
  const by = (a, b) => b.v - a.v || (a.id < b.id ? -1 : 1);
  return { endangers: endangers.sort(by).slice(0, max), endangeredBy: endangeredBy.sort(by).slice(0, max) };
}

/** R row for listener `id`: reliability of other species' alarms. Only callers that have an ALARM call. */
export function rRow(Rm, byId, citations, id, max = UI.ROW_MAX) {
  const rows = [];
  for (const c of Object.keys(byId)) {
    if (c === id || !alarmCall(c)) continue;
    const v = (Rm[c] && Rm[c][id]) || 0;
    const cite = citations[`R:${c}>${id}`] || '';
    rows.push({ id: c, name: nameOf(byId, c), v, sourced: /sourced/.test(cite) });
  }
  return rows.sort((a, b) => b.v - a.v || (a.id < b.id ? -1 : 1)).slice(0, max);
}

/** Citations that mention this species, keyed as in species.js, each already mapped to a RESEARCH.md section. */
export function citationsFor(citations, id) {
  const out = [];
  if (citations[id]) out.push({ key: id, text: citations[id] });
  for (const [k, v] of Object.entries(citations)) {
    if (k === id) continue;
    const m = /^([RD]):(.+)>(.+)$/.exec(k);
    if (m && (m[2] === id || m[3] === id)) out.push({ key: k, text: v });
  }
  if (THIRSTY[id] && citations.DOM) out.push({ key: 'DOM', text: citations.DOM });
  return out;
}

/** Threat for an alarm: the picker value the user chose wins, then the panel's stored pick, then the default. */
export function resolveThreat(chosen, stored, fallback, threats = THREATS) {
  for (const t of [chosen, stored, fallback]) if (t && threats.includes(t)) return t;
  return fallback;
}

/** Verdict text against the PLAN 30 fps target. */
export function benchVerdict(fps, target = UI.TARGET_FPS) {
  return fps >= target ? `meets the ${target} fps target` : `below the ${target} fps target`;
}

export function formatDisplacement(e, byId) {
  const where = e.where === 'kill' ? ' at a kill' : '';
  return `${nameOf(byId, e.winner)} displaced ${nameOf(byId, e.loser)}${where} (p = ${e.p.toFixed(2)})`;
}

/** One line for an ecology event from sim.ecoLog() (kill, escape, assoc, end). */
export const an = (w) => `${/^[aeiou]/i.test(w) ? 'an' : 'a'} ${w}`;
export function formatEco(e, byId) {
  const pred = nameOf(byId, e.predator), prey = e.prey ? nameOf(byId, e.prey) : 'prey';
  const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
  switch (e.kind) {
    case 'kill': return `${cap(an(pred))} caught ${an(prey)}${e.partner ? ` while hunting with ${an(nameOf(byId, e.partner))}` : e.pair ? ' hunting as a pair' : ''}${e.how ? ` by ${e.how === 'ermine' ? 'a strike inside the snow' : `a ${e.how} through the snow`}` : ''}${e.p == null ? '' : ` (p = ${e.p.toFixed(2)})`}`; // arctic snow kills carry how and no p
    case 'egg': return `${cap(an(pred))} took an egg from ${an(prey)}'s nest`;
    case 'cache': return `${cap(an(pred))} ${e.action === 'recovered' ? 'went back for' : 'cached'} ${an(e.item || 'food')}`;
    case 'raid': return `${cap(an(pred))} raided a fox's cache (${e.item})`;
    case 'mob': if (e.amz) return `${cap(prey)} mobbed ${an(pred)} at 2-3 m (${e.n} in this bout)`; return `${cap(prey)}s mobbed ${an(pred)}, which withdrew (${e.n} in the group)`;
    case 'escape': return `${cap(an(prey))} escaped ${an(pred)}${e.refuge ? ` (${e.refuge})` : ''}`;
    case 'assoc': return `${cap(an(pred))} joined a hunting ${prey}`;
    case 'end': return `${cap(an(pred))} gave up on ${an(prey)}: ${e.why}`;
    case 'confused': return `${cap(an(pred))} held off a school of ${e.n} ${prey} (confusion effect, hypothesis)`;
    default: return `${pred}: ${e.kind}`;
  }
}

/** One line for a dynamics event from sim.dynLog() (birth, death, starve). */
export function formatDyn(e, byId) {
  const sp = nameOf(byId, e.speciesId);
  const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
  switch (e.kind) {
    case 'birth': return `${cap(an(sp))} was born (what-if layer)`;
    case 'death': return `${cap(an(sp))} died (what-if layer)`;
    case 'starve': return `${cap(an(sp))} starved (what-if layer)`;
    default: return `${sp}: ${e.kind}`;
  }
}

/** Plain-language label for a sim mode shown in the panel. */
export const MODE_LABEL = Object.freeze({
  forage: 'foraging', alert: 'alert', flee: 'fleeing', hidden: 'in refuge', approach: 'walking to water', drinking: 'drinking',
  retreat: 'displaced', perch: 'perched', hunt: 'hunting (stalking)', chase: 'chasing', feed: 'feeding on a kill',
  scavenge: 'heading for a kill', return: 'flying back to its perch', taken: 'caught by a predator',
  rest: 'resting', rise: 'getting up', coast: 'slowing after a scare',
});

/** What is sourced and what is illustrative, derived from species.js flags and the citation map. */
export function honestyModel(species = SPECIES, citations = CITATIONS) {
  const fields = ['massKg', 'stratum', 'calls', 'halfLifeS', 'refuge'];
  const flagged = fields.map((f) => ({ field: f, n: species.filter((s) => s.illustrative && s.illustrative[f]).length }));
  const sourcedR = Object.entries(citations).filter(([k, v]) => k.startsWith('R:') && /sourced/.test(v)).map(([k]) => k);
  const illustrativeR = Object.keys(citations).filter((k) => k.startsWith('R:') && !sourcedR.includes(k));
  return { total: species.length, flagged, sourcedR, illustrativeRCount: illustrativeR.length };
}

// ---------- Ground surface: modelled | measured (PHASE5-PLAN B1, SITE.md §9) ----------
export const TERRAIN_KEY = 'gpf-terrain'; // localStorage key that terrain/source.js reads; '3dep' selects measured ground, no key means modelled
export const TERRAIN_BLOCKED = 'Measured ground needs browser storage to remember the choice across a reload, and storage is blocked here.';
const GROUND_LABEL = 'Ground elevation:';

/** The terrain clause of the page subtitle. */
export function terrainSubtitle(source = TERRAIN_SOURCE) {
  return source === '3dep' ? 'Measured ground in the central 1 km away from the creek; everything else modelled. Wildlife only.' : 'Procedural terrain, wildlife only.';
}

/** '2018–2020' from META.acquired ('2018-04-22/2020-06-12'); a single year when they match; '' when there is none. */
export function acquisitionYears(acquired) {
  const ys = (String(acquired || '').match(/\b(?:19|20)\d\d\b/g) || []).map(Number);
  if (!ys.length) return '';
  const lo = Math.min(...ys), hi = Math.max(...ys);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
}

/**
 * Honesty disclosure for measured ground, built from TERRAIN_META (project id and acquisition years only).
 * It names no place and gives no coordinates, and it says what stays modelled.
 */
export function measuredGroundText(meta = TERRAIN_META) {
  // '1 m' is the DTM post spacing and '1 km' the measured grid (dtm-data.js header: 1001 posts at 1 m); the frame itself is 2 km (contracts FRAME_MIN..FRAME_MAX)
  const head = ['USGS 3DEP bare-earth DTM', meta.project, acquisitionYears(meta.acquired), '1 m', 'central 1 km only', 'used away from the creek'].filter(Boolean).join(', ');
  return `${GROUND_LABEL} ${head}. Measured elevation covers the central 1 km of the 2 km frame; the outer range is modelled and blends in smoothly. Everything on it is modelled: creek, water, plants, mounds, outcrops, trees, animals. `
    + 'Burrow positions are modelled; mound height comes from the measured ground. '
    + 'The badlands, outcrops and landmarks are procedural and may not match the real ground.';
}

/** localStorage, or null when the browser blocks it (even reading the property can throw). */
export function getStorage(g = globalThis) {
  try { return g.localStorage || null; } catch (_) { return null; }
}

/** True when a key can be written and removed (blocked site data and some private windows fail here). */
export function storageUsable(storage) {
  if (!storage) return false;
  try { storage.setItem('gpf-probe', '1'); storage.removeItem('gpf-probe'); return true; } catch (_) { return false; }
}

/** Remember the choice the way terrain/source.js reads it: '3dep' is stored, 'procedural' removes the key. False when storage refuses. */
export function saveTerrainChoice(storage, source) {
  if (!storage) return false;
  try {
    if (source === '3dep') storage.setItem(TERRAIN_KEY, '3dep'); else storage.removeItem(TERRAIN_KEY);
    return true;
  } catch (_) { return false; }
}

/** The URL without a ?terrain= override, or null when it has none. source.js lets the stored choice outrank the query, but a query left in place wins again once the choice is removed. */
export function urlWithoutTerrain(href) {
  try {
    const u = new URL(href);
    if (!u.searchParams.has('terrain')) return null;
    u.searchParams.delete('terrain');
    return u.toString();
  } catch (_) { return null; }
}

/**
 * Apply a click on the ground-surface control. `current` is the source now showing; deps are
 * { storage, href, replaceUrl(url), reload() }. Returns 'same' (already showing it: no reload, so the run is not reset),
 * 'blocked' (nothing could be remembered) or 'reload'.
 */
export function applyGroundChoice(next, { current = TERRAIN_SOURCE, storage, href = '', replaceUrl = () => {}, reload = () => {} } = {}) {
  if (next === current) return 'same';
  const saved = saveTerrainChoice(storage, next);
  const clean = next === 'procedural' ? urlWithoutTerrain(href) : null; // a ?terrain=3dep left in the URL would bring measured ground back
  if (!saved && !clean) return 'blocked';
  if (clean) { try { replaceUrl(clean); } catch (_) { /* reload on the current URL */ } }
  reload();
  return 'reload';
}

/** Honesty panel body. Measured ground replaces the "procedural, not real LiDAR" bullet, which would be false there. */
export function honestyHTML(source = TERRAIN_SOURCE, meta = TERRAIN_META) {
  const h = honestyModel();
  const ill = h.flagged.filter((f) => f.n > 0).map((f) => `${esc(f.field)} (${f.n} of ${h.total} species)`).join(', ');
  const src = h.sourcedR.map((k) => esc(k.replace('R:', '').replace('>', ' → ').replace(/-/g, ' '))).join('; ');
  const ground = source === '3dep'
    ? `<li><strong>${esc(GROUND_LABEL)}</strong>${esc(measuredGroundText(meta).slice(GROUND_LABEL.length))}</li>`
    : `<li><strong>The landscape is procedural, not real LiDAR.</strong> The terrain, vegetation, burrow mounds, trees, outcrops and the creek pool are generated by code with a fixed seed. Real USGS LiDAR is not used (RESEARCH §8).</li>
    <li>${esc('Measured ground is available as an option: set Ground surface to "measured (USGS 3DEP)" in the toolbar to use USGS 3DEP bare-earth elevation away from the creek in the central 1 km (the outer range of the 2 km frame stays modelled). This view uses the modelled ground.')}</li>`;
  return `
  <p><strong>This is a toy model of how alarm information could spread.</strong> It does not predict what real animals would do.</p>
  <h4>What is not real</h4>
  <ul>
    ${BIOME === 'savanna' ? '<li><strong>Savanna biome: the same model on the same ground.</strong> Landform, creek, pools, wind data and sound physics are the plains frame. Each plains species is replaced by its ecological equivalent (same role, stratum and refuge; RESEARCH §13), and every value carried over is as illustrative as the plains one. It is not a model of any real savanna site. The <em>Waterhole risk memory</em> toggle, off by default, is a hypothesis shaped by Valeix et al. 2009: pools where ground predators were seen or kills happened are remembered as risky, and thirsty animals wait before walking to them.</li>' : ''}
    ${BIOME === 'reef' ? '<li><strong>Reef biome: a generic Caribbean fore-reef, procedural and not any real site.</strong> The seabed, patch reefs, grazing halos, coral, gorgonians and cleaning stations are generated by code with a fixed seed. The model is 2.5-D: depth is a per-animal value (height above the seabed), not a 3-D volume. Fear travels by underwater sound, a drifting smell (alarm and predator cues) and a short-range electric sense for some predators; every cue value that is not cited in RESEARCH §14 is illustrative. The <em>Schooling confusion</em> toggle, off by default, is a hypothesis (Duffield and Ioannou 2017): hunters are less likely to commit to an attack on a fish in a large school. Clients stay at a cleaning station for measured seconds per clean (Dunkley et al. 2019, Tobago: groupers longer than parrotfish). The reef has a clock (Day, Dusk and Night buttons): day fish shelter at night, night fish by day, and French grunt schools move out to the seagrass after dusk. Sunrise and sunset at 06:00 and 18:00 and which species are active when are illustrative (from natural history); only the grunt timing is cited. Only behaviour changes with the hour: the 3-D lighting does not.</li>' : ground}
    ${BIOME === 'reef' ? '<li><strong>There are no divers, boats, boat noise or other human structures or sounds, by design.</strong> Real reefs carry boat and diver noise that can mask fish calls and change behaviour. The only noise here is the natural reef ambient (fish chorus and snapping shrimp), shown in dB re 1 µPa.</li>' : '<li><strong>There are no humans, human structures or human or machine noise, by design.</strong> Real plains rangeland has all of them, and human sound can outweigh predator sound: in Zanette et al. 2023, human voices made savanna mammals run about twice as much as lion calls did (RESEARCH §3). The only noise here is wind.</li>'}
    ${ARBOREAL ? '<li><strong>Amazon biome: a synthetic lowland forest modelled on Manu and Madre de Dios, Peru, not any real site or coordinates.</strong> Ground, floodplain, oxbow, canopy heights, gaps and understory are generated by code; the 3-D canopy crowns are procedural interpolation of those fields, not measured trees. The roster (two antshrike sentinels, two antwrens, nunbirds, saddle-back tamarins and a bicolored hawk) and the flock territories (about 2.76 ha each) follow RESEARCH §16. The <em>directions</em> of the alarm network are from field studies (a follower trusts its own habitat\'s sentinel more; tamarins flee bird alarms more than a control call; flocks without a sentinel seek denser cover; nunbirds relay most alarms and small canopy birds fall silent after one). Every <em>magnitude</em> (call levels, foliage sound loss, detection, D and R values, timings) is illustrative: the full texts with the numbers (RESEARCH §16.6) have not been read yet. The hawk is real danger to the birds but only perceived danger to the tamarins: it never catches one.</li>' : ''}
    ${NIVAL ? '<li><strong>Arctic biome: a synthetic Bylot-type tundra valley, not any real site, with an Ellesmere-type upland added.</strong> The valley, snowpack, melt and nests are generated by code (the melt is compressed into a 15-minute run). The muskox, arctic wolf and arctic hare are not Bylot animals: they come from Ellesmere-type upland (Mech 2007) and live on the valley\'s mesic and ridge ground. Directions and a few magnitudes are cited: nest attack success by the parent\'s distance (Bêty et al. 2002), the beacon effect of plover nests (Giroux et al. 2016), fox caches and raven raids (Careau et al. 2007) and muskox group defence against wolves (Mech 2007, qualitative: no capture rate is measured). Every other magnitude, including the lemming crash multipliers, the muskox ring timings, gull mobbing and the raptors\' roaming, is illustrative. Eggs are a counted event that resets with the run: no population claim is made.</li>' : ''}
    ${ARID ? '<li><strong>Sonoran desert biome: a synthetic creosote flat with a kangaroo-rat mound field, a wash and a rocky bajada, not any real site.</strong> Prey here signal at the predator: kangaroo rats foot-drum and squirrels flag their tails (with a heated tail, an infrared signal, for pit vipers), and a hungry snake may move toward a drum. The moon, giving-up densities and snake behaviour follow the directions cited in RESEARCH §19; the hour clock, the drum range, the snake timings and every magnitude are illustrative. The moon effect and infrared toggles are hypotheses you can switch off.</li>' : ''}
    ${PYRIC ? '<li><strong>Top End biome: a synthetic Kakadu-type eucalypt savanna, not any real site or coordinates.</strong> The fire, grass, sandstone, monsoon patch, creek and track are generated by code. Fire spread rates are derived from measured Kakadu fire intensities (Williams &amp; Cook 2001), not measured directly; cover regrowth after a burn follows ground cover measured at 1 and 3 months after a hot and a patchy fire (Leahy et al. 2015, one Kimberley site); flushing, smoke detection, alarm and most capture numbers are illustrative. Cats\u2019 hunting success by cover (70% open, 17% in cover) and their trips to fresh scars are measured (McGregor et al. 2014-2016, Kimberley); the fire-foraging bird numbers come from a preprint (Jacobs et al. 2026, Arnhem Land, early dry-season burns), and kites spreading fire with burning sticks (Bonta et al. 2017) is reported but not proven, so that toggle is off by default. Dingoes suppressing cats is correlational (RESEARCH \u00a722).</li>' : ''}
    ${RIVERINE ? '<li><strong>Upper Mississippi biome: a synthetic floodplain reach of a navigation pool, not any real site or coordinates.</strong> The main channel, side channel, wing dams, sand islands, backwater lake and floodplain forest are generated by code. Fish alarm in this biome is a chemical cue released when a cyprinid, sucker or catfish is injured: it is carried by a modelled current, spreads, decays over hours and is smelled only by fish that recognise it. The directions are cited (RESEARCH §18: the response threshold and active space of a lake release, the cue lasting three hours but not six, ostariophysans answering related species most, bluegill ignoring unfamiliar cyprinid cue, pike and other predators drawn to it). The current speeds in the main channel, the mixing coefficients, the potency curve between the two lab times, the response grade, the recognition strengths and the way a predator finds the source are illustrative; the streak lengths are this model\'s predictions, not measurements. Fish also learn during a run: a fish that smells another species\' cue while a predator attacks nearby answers that cue afterwards (direction from Pollock 2003 and Chivers 2002; the learning rate is illustrative). The <em>Learned cue recognition</em> toggle, off by default, starts the run with those pairs already learned. The <em>Turbid water: stronger cue response</em> toggle, off by default, makes fish answer the chemical cue less strongly the clearer the water: full strength at 100 NTU, muted at the default 25 NTU and more so in clear water (a laboratory direction, Hartman and Abrahams 2000; the size is illustrative). Barge tows follow the navigation channel: their wash spreads the cue faster and they flush birds, beaver and turtles at flight distances taken from boat studies (eagle 131 m, waterfowl 145 m, abstract level); tow schedule, speed and noise are illustrative. Turbidity, the day and night clock, invertebrate drift, schooling, eagle piracy of ospreys, the turtles\' basking cascade and the flood pulse are illustrative mechanisms with cited directions where RESEARCH §18 has them.</li>' : ''}
    ${ARBOREAL ? '<li><strong>The Flood season switch, off by default,</strong> takes only its direction from a field study (Rowedder et al. 2021, Amazonian floodplain forest: understory birds stayed and moved up to higher strata while up to 14 m of vegetation was under water). How much higher flocks perch, how much harder they seek cover and the 1 m limit for ground animals are illustrative.</li>' : ''}
    ${ARBOREAL ? '<li><strong>How many species in a flock answer a hawk comes from one field study</strong> (Tigreros-Andrade et al. 2026, Madre de Dios: about one in three species called, the same for a live hawk and a painted model); how fast they call, how far away the hawk is seen and every detection range are illustrative.</li>' : ''}
    ${BIOME === 'plains' || BIOME === 'savanna' ? '<li><strong>Vegetation sight lines</strong> (a toggle, off by default) take only their direction from a field study (Hopcraft, Sinclair and Packer 2005: lions kill where prey are catchable, and excess vegetation hampers hunting); how far grass of a given height hides a hunter is illustrative.</li>' : ''}
    ${BIOME === 'reef' ? '<li><strong>Invasive lionfish is a hypothesis switch, off by default.</strong> With it on, six red lionfish join the reef, and prey fish notice a hunting lionfish at 0.625 times the distance, and fear it 0.625 times as much, as a native hunter: a factor inside the 0.5-0.75 range of approach-distance ratios in Anton et al. 2016 (white grunt, a close relative of the French grunt, and five small species). The authors warn that the shorter distance is not a measure of kill risk and may reflect the lionfish\'s short strike distance, so this is a reduced response, not a blind one. Lionfish eat fish of 1-12 cm (Albins and Hixon 2008); their number, swim height, speed, success and hours are the model\'s own. The counter is a direction check against one field experiment (about 79% fewer settling small fish on reefs with a lionfish over five weeks), not a rate or a forecast. <em>Lionfish learn from others</em>, a second switch, off by default: a prey fish that sees a nearby fish fleeing from a hunting lionfish learns to fear it like a native hunter after one sighting, in light or dark, and a fish that only sees something flee with no lionfish near does not. This follows one laboratory study of clownfish and a predator odour (Manassa et al. 2013); the distances, the size of one sighting and the absence of forgetting are the model\'s own.</li>' : ''}
    ${BIOME === 'plains' || BIOME === 'savanna' || BIOME === 'topend' ? '<li><strong>Ground stalkers do not pick prey far heavier than themselves.</strong> A coyote, jackal, feral cat or other lone stalking hunter does not choose prey more than three times its own weight (an adult pronghorn, impala or wallaby), and no hunter on land chooses prey it has no path to. ' + (BIOME === 'topend' ? 'The model has no young wallabies' : 'With the <em>Young animals</em> switch off, the model has no fawns or young') + ', which is what these hunters mostly take from those species in the field; the threefold limit is illustrative. A wolf pack is exempt. Coyotes and jackals now hunt birds, ground squirrels and prairie dogs, and still catch little.</li>' : ''}
    ${BIOME === 'mangrove' || BIOME === 'topend' ? '<li><strong>Some hunters dig prey out of burrows.</strong> Hunters that a burrow protects prey from at most half the time can take an animal that has gone down: in the mangrove the giant mud crab and the rakali, in the Top End the yellow-spotted monitor (a burrow in unburnt cover is safer from it). Which hunters dig follows the model\'s own burrow-safety table; the values are illustrative.</li>' : ''}
    ${RIVERINE || BIOME === 'mangrove' ? '' : '<li><strong>Habituation to harmless alarms is a switch, off by default.</strong> With it on, a listener answers an alarm less each time that caller\'s alarm about that predator comes to nothing (by 3% a time, to about 45% after 26: the measured fall in fiddler crabs shown a dummy tern, Hemmi and Merkle 2009, carried over to birds and mammals as an assumption). A real attack nearby restores and sharpens the response, and it recovers with time. The recovery time and what counts as harmless (no attack within 150 m in 60 s) are illustrative; reviews (Blumstein 2016) describe recovery but give no time. The model\'s own unanswered alarms count, so listeners habituate a little even without false alarms.</li>'}
    ${PYRIC ? '<li><strong>A burrow is only as safe as the cover around it.</strong> After a fire, a fleeing rat, bandicoot or quoll prefers a burrow in an unburnt patch, and hunters judge a burrowing animal by the cover within 15 m of it. The direction is from a radio-tracking study (Leahy et al. 2015, Kimberley: after a hot fire every collared rat that died was taken by a predator, at 20.8 times the unburnt risk, and survivors had denned under unburnt grass or dense canopy); the 15 m radius and the preference weight are illustrative.</li>' : ''}
    ${PYRIC ? '<li><strong>Fire kills frillnecks</strong> (a toggle, off by default) follows one radio-tracking study at Kapalga (Griffiths and Christian 1996: no lizard died in 17 early-dry encounters, six of 24 in late-dry fires, and every lizard in a hollow termite mound survived); the distances a lizard can run to a mound or another tree are illustrative.</li>' : ''}
    ${ARBOREAL ? '<li><strong>Amazon alarm classes, mobbing and false alarms are borrowed from other sites.</strong> The two alarm classes come from Iguaz\u00fa capuchins, Atlantic-forest titis and Urucu tamarins, not Manu; no ground-mammal eavesdropping on these calls was found, so none is modelled as cited. The army-ant swarm, the mixed tamarin troop and the false-alarm rate are directions from abstracts. All magnitudes (heights, trust, timings, rates) are illustrative.</li>' : ''}
    ${ARBOREAL ? '<li><strong>There are no people, roads, boats, chainsaws or other human sounds, by design.</strong> The model is daytime only; night activity is not modelled.</li>' : ''}
    <li><strong>The 3-D "Natural" look is an illustration.</strong> Its colours, grass, shrubs, tree crowns and animal figures are drawn from the modelled cover classes and typical adult proportions; none of it is measured or feeds the model. Far-away animals are drawn larger than life so they stay visible. "Data colours" shows the modelled vegetation height instead.</li>
    <li><strong>3-D height is true scale in the Natural look</strong> and exaggerated 3× in Data colours so low mounds stay visible; the Relief slider changes it. The 2-D map and the model itself always use real heights.</li>
    <li><strong>The optional "Ecosystem dynamics (what-if)" layer is a hypothesis, not a finding.</strong> When switched on, large grazers eat a coarse grass grid, grass regrows, predators lean toward where prey are alert, and births, kills and starvation change head-counts. One simulated second stands for 10 minutes of grazing so a short run shows something. Every coefficient is illustrative, nothing is calibrated, and the field evidence for fear-driven vegetation cascades is weak (RESEARCH §7). It is off by default. Run for an hour or more, it does not settle into a balance: grass never runs short, prey numbers climb to the cap of twice the start, and every predator species falls to a single animal (the floor the layer keeps). That crash is an artifact of these illustrative rules, not a prediction; watch head-counts and kills rather than the grass shading (docs/experiments/E5-E6.md).</li>
    <li><strong>No trophic-cascade or population-level claim is made.</strong> The page shows perceived fear and short-term behavior only. Whether fear restructures vegetation at landscape scale is disputed (RESEARCH §7). This page makes no population or cascade claim either way.</li>
  </ul>
  <h4>What is sourced</h4>
  <ul>
    ${PYRIC ? '' : `<li>That burrowing owls eavesdrop on prairie dog alarms (${src || 'none'}) is sourced: owls responded faster to prairie dog alarm playbacks than to controls (Bryan &amp; Wunder 2014, RESEARCH §4). Only the existence of the link is sourced; its value (0.8) is a modelling choice.</li>`}
    ${PYRIC ? '<li>Wind: the Top End default (4 m/s toward the north-west) and the wind controls are illustrative; no local wind record is used.</li>' : `<li>Wind speeds: the default (3.6 m/s) and the windy-day value (8.2 m/s) are the 10-year median and 90th percentile of hourly 10 m wind at Philip Airport, SD, 2014–2023 (NOAA ISD 726516-24024, RESEARCH §9). That is a regional airport anemometer, not a measurement at this frame. How wind maps to noise (N0, k_w) is still illustrative.</li>`}
    <li>Sound physics: spherical spreading and air absorption (ISO 9613-1, PLAN §4 P1-C) are standard; the fear engine uses them as written.</li>
    <li>The idea that alarm calls can carry information about the predator type and that other species eavesdrop is from the literature (Magrath et al. 2015, ~70 species; Slobodchikoff, on <em>Gunnison's</em> prairie dogs, not black-tailed; RESEARCH §4). The 66% foraging drop at full fear is anchored to a raccoon study (Suraci 2016, RESEARCH §3) and is only a placeholder for other species.</li>
    <li>Dominance starts from a body-mass prior shrunk across taxa (Martin &amp; Ghalambor, RESEARCH §5). That is a birds-only result extrapolated here to mammals and reptiles, and the slope and shrink factor are illustrative.</li>
  </ul>
  <h4>Predators and groups</h4>
  <ul>
    <li><strong>The direction of each interaction is sourced; every number is illustrative</strong> (RESEARCH §11). Predators hunt the species they endanger in D, and fear stops a predator from starting a hunt (mesopredator suppression; Ritchie &amp; Johnson 2009). Coyotes kill swift foxes (Kamler et al. 2003). A coyote may join a hunting badger, which makes burrows unsafe for prey (Minta et al. 1992). Individuals in bigger groups scan less and spot hunters sooner (Pulliam 1973; Hoogland 1979 on prairie dogs). Hungry animals leave cover sooner (Lima &amp; Dill 1990).</li>
    <li><strong>Caught animals come back.</strong> A caught animal reappears at its start point after two minutes, so nothing here counts deaths or predicts numbers. Capture odds, detection ranges, refuge safety by predator type and the hunting schedule are hand-set. An attack's success is set by the predator's hunting style, not by how dangerous it is: hawks, eagles and falcons succeed in about one attack in ten (Cresswell 1996), the rest are illustrative. Time is compressed: predators hunt every few minutes, far more often than in nature, so the map shows many hunts in a short run.</li>
    ${BIOME === 'reef' || ARBOREAL || PYRIC ? '' : '<li><strong>Day and night on the plains and savanna is a switch, off by default.</strong> With it off, nocturnal hunters (black-footed ferret, swift fox, badgers, bat-eared fox, striped polecat) are active at the same hours as daytime prey. With the <em>Day and night clock</em> on, an animal outside its active hours rests instead of foraging or hunting. Only the coyote\'s pattern is from a field study (Ellington et al. 2020, Nova Scotia: most active at dusk and dawn but still often at night; transferring it to the plains is a caveat); every other species\' hours are natural history and illustrative. The ferret and polecat take prey only in burrows either way. With the clock on, the Dawn, Day, Dusk and Night buttons set illustrative hours (05:45, 12:00, 19:30, 01:30); they change only when animals are active, never the 3-D lighting. The <em>Young animals</em> switch, off by default, makes about 30% of the pronghorn (plains) or impala (savanna) young: a fawn under 14 days lies still instead of fleeing, an older one is slower and keeps close to an adult, and a coyote or jackal may pick it because it is light. Fawn mass follows a pronghorn study (Hahn 2024, Oklahoma, where coyotes caused 67% of fawn deaths) and the two-week hiding period is as cited there (Autenrieth &amp; Fichter 1975, not read); the young share, the age spread and every impala value are illustrative. Ages are fixed for the run (a fawn does not grow older). A strike on young prey is likelier to succeed than on an adult (twice for a hider, one and a half times for an older fawn), and a coyote or jackal runs down a fawn that bolts within 60 m; these values are illustrative, and kills of young stay rare in test runs. In the 3-D view the young are the adult figure shrunk evenly by body mass (from about 0.4 of adult length at birth), so they wrongly carry adult horns and proportions; mass is assumed to grow in a straight line to adult at 60 days, which is illustrative and probably too fast. The 2-D map draws young and adults the same size.</li>'}
    <li>Turn off <em>Hunting and groups</em> in the toolbar to compare with the fear-only model.</li>
  </ul>
  <h4>What is illustrative (hand-set)</h4>
  <ul>
    <li>Every entry of the danger matrix D (who endangers whom, ordinal 0\u20131), every eavesdropping entry R including the value of the sourced prairie dog \u2192 burrowing owl link, and every dominance entry DOM. All other R, D and DOM entries are illustrative.</li>
    <li>The default R values (0.3 within a stratum, 0.1 otherwise) and the dominance overrides are hand-set.</li>
    <li>Body masses (typical adult values, not from a cited source) and stratum assignments.</li>
    <li>Per-species fields flagged illustrative in <code>species.js</code>: ${ill}.</li>
    <li>Wind noise floor (25 dB + 2.5 dB per m/s), detection threshold (3 dB), the alarm and flee thresholds, refractory time and latency.</li>
    <li>Everything in the movement rules: speeds, home ranges, which species get thirsty and how often, contest distance, detection ranges of the scripted predators, and the scenario paths.</li>
  </ul>
  <p class="muted">Wildlife only: the roster has ${h.total} species and no domestic animals. Each animal is one point; nothing here is a count of real animals.</p>`;
}

// ---------- Scene links (1.23.0) ----------
/**
 * Parse a reproducible-scene query: ?scenario=&seed=&t=&sel=&follow=1&view=3d&look=data&mode=chm&paused=1 (with ?biome= read by biome.js).
 * Pure; unknown or malformed values are dropped, so a page with none of them behaves exactly as before. tools/check/scene.mjs runs the
 * same seeded sim headless (spawnAll(seed) + createSim({seed})).
 */
export function sceneQuery(search = '') {
  const q = new URLSearchParams(search), out = {};
  const seed = q.get('seed'); if (seed !== null && /^-?\d{1,9}$/.test(seed)) out.seed = Number(seed);
  const sc = q.get('scenario'); if (sc && Object.prototype.hasOwnProperty.call(SCENARIOS, sc)) out.scenario = sc;
  const t = Number(q.get('t')); if (q.get('t') !== null && Number.isFinite(t) && t > 0) out.t = Math.min(t, 1800);
  const sel = q.get('sel'); if (sel && /^[a-z0-9-]{2,60}$/.test(sel)) out.sel = sel;
  const flag = (k) => /^(1|true|on|yes)$/i.test(q.get(k) || '');
  if (flag('follow')) out.follow = true;
  if (flag('paused')) out.paused = true;
  if (flag('lionfish')) out.lionfish = true;
  if (flag('lionlearn')) out.lionlearn = true; // reef only (REEF-2): lionfish recognition learned from witnesses; needs lionfish=1 // reef only (REEF-1): the invasive lionfish joins at spawn
  const view = (q.get('view') || '').toLowerCase(); if (view === '3d' || view === '2d') out.view = view;
  const look = (q.get('look') || '').toLowerCase(); if (look === 'data' || look === 'natural') out.look = look;
  const mode = (q.get('mode') || '').toUpperCase(); if (mode === 'CHM' || mode === 'DSM') out.mode = mode;
  return out;
}

// ---------- DOM ----------
export function start() {
  const $ = (id) => document.getElementById(id);
  // Per-frame DOM writes skip when nothing changed (a same-value textContent/innerHTML write still replaces the node tree and dirties layout).
  // setText compares with the live text (other handlers also write some of these); setHTML caches the last string per element, because
  // reading innerHTML back would serialise the subtree (only the frame loop writes those panels).
  const setText = (id, s) => { const el = $(id); if (el.textContent !== s) el.textContent = s; };
  const htmlSeen = new WeakMap();
  const setHTML = (id, s) => { const el = $(id); if (htmlSeen.get(el) !== s) { htmlSeen.set(el, s); el.innerHTML = s; } };
  if ($('version')) $('version').textContent = 'v' + VERSION;
  const features = allFeatures();
  const SCENE = sceneQuery(typeof location !== 'undefined' ? location.search : ''); // scene links: the seed must be known before the spawn
  // REEF-1 (src/reef/lionfish.js): the lionfish joins at spawn, so the switch reloads the page with ?lionfish=1; its rows are added to the
  // shared species tables here, once, before anything reads them. Off: none of this runs.
  let animalsOverride = null, lionWitness = null;
  if (BIOME === 'reef' && SCENE.lionfish) {
    const kit = withLionfish({ animals: spawnAll(SCENE.seed), species: SPECIES_BY_ID, D, R, DOM, features, sample, seed: SCENE.seed ?? DEFAULT_SEED, learning: !!SCENE.lionlearn });
    lionWitness = kit.witness || null;
    Object.assign(SPECIES_BY_ID, kit.species); Object.assign(D, kit.D); Object.assign(R, kit.R); Object.assign(DOM, kit.DOM);
    animalsOverride = kit.animals;
  }
  const animals = animalsOverride ?? spawnAll(SCENE.seed);
  const sim = createSim({ sample, animals, species: SPECIES_BY_ID, D, R, DOM, features, pool: POOL, pools: POOLS, ...(SCENE.seed !== undefined ? { seed: SCENE.seed } : {}) });

  let wind = sim.state().wind;
  let selectedId = null;
  let riskOn = false;
  let riskCache = null, riskAt = -Infinity, riskFor = null;
  let paused = false, speed = 1;
  let pickedThreat = null;
  let dim = '2d';

  let linkRing = null, amzMapCache = null, arcMapCache = null;
  let boatsAt = -1, boatsMemo = [];
  /** River tows: sim.riverField().boats (a function or an array) or sim.river().boats; empty when the sim has none. Defensive: read at most about once a second when it comes from the stats. */
  function riverBoats() {
    const f = sim.riverField?.();
    const b = f && f.boats;
    if (typeof b === 'function') return b() || [];
    if (Array.isArray(b)) return b;
    const now = performance.now();
    if (now - boatsAt > 900) { boatsAt = now; const st = sim.river?.(); boatsMemo = (st && Array.isArray(st.boats) ? st.boats : []); }
    return boatsMemo;
  }
  const sources = {
    sample,
    getAnimals: () => sim.animals().filter((a) => !a.taken), // caught animals are off the map until they respawn
    getFear: (id) => sim.fear(id),
    getCalls: () => sim.calls(),
    getPlume: UNDERWATER ? () => sim.plume?.() : undefined, // reef: drifted smell puffs {x, y, r, pot} for the 2-D map
    getLinks: () => (linkRing ||= sim.state().fear.links), // alarm links (fear.js ring buffer; the same object across resets)
    getSpecies: (id) => SPECIES_BY_ID[id],
    getSizeScale: BIOME === 'plains' || BIOME === 'savanna' ? (id) => sim.youngSize(id) : undefined, // young animals are drawn smaller in 3-D (young.js); 1 for adults
    getFeatures: () => features, // same list as allFeatures(), without a copy per call
    getAmazonMap: ARBOREAL ? () => (amzMapCache ||= amzMapOverlay(amzTerritories(), amzTamarin(), sample)) : undefined, // flock territories, tamarin range, floodplain edge
    getAmazonLive: ARBOREAL ? () => { const d = sim.amazon()?.depth; if (!d) return null; return { swarm: d.swarm, boas: d.boas, mobSites: d.mobSites }; } : undefined, // swarm front, boa sites, mobs
    getArcticDepth: NIVAL ? () => sim.arcticDepth() : undefined, // live nests, caches and the muskox ring
    getArcticMap: NIVAL ? () => (arcMapCache ||= arcMapOverlay(arcNests(), arcColony())) : undefined, // owl-nest and goose-colony outlines
    getRiver: RIVERINE ? () => sim.riverField() : undefined, // river: the hooks (plume puffs, releases, flow) for the cue streaks, arrows and heat map in both views
    getRiverBoats: RIVERINE ? riverBoats : undefined, // river: barge tows { id, x, y, heading, lengthM, beamM }, when the sim has them
    getMangrove: TIDAL ? () => sim.mangrove?.() ?? null : undefined, // mangrove: tide, crabs with escape stages, passes, fear grid, stats (MANGROVE-PLAN §8b); undefined until the sim has it
    getTopend: PYRIC ? () => sim.topend?.() ?? null : undefined, // Top End: fire raster, front, smoke, sticks, stats (TOPEND-PLAN §8b); undefined until the sim has it
    getDesert: ARID ? () => sim.desert?.() ?? null : undefined, // desert: hour, moon, snakes, drums, flags, GUD grid, stats (DESERT-PLAN §8b); undefined until the sim has it
    getRiverGeometry: RIVERINE ? () => ({ dams: rivWingDams(), lodge: rivLodge() }) : undefined,
    getMelt: NIVAL ? () => sim.arctic?.()?.melt ?? 0 : undefined, // melt fraction 0-1: the 2-D map redraws the snow from it, the 3-D view reads it too
    getVegetation: () => (sim.dynamics() ? sim.vegetation() : null),
    getHunts: () => sim.hunts(),
    getKills: () => sim.kills(),
    getRiskField: () => {
      if (!riskOn || !selectedId) return null;
      const a = animals.find((x) => x.id === selectedId);
      if (!a) return null;
      const now = performance.now();
      if (riskFor !== a.speciesId || now - riskAt >= UI.RISK_REFRESH_MS) {
        riskCache = sim.riskField(a.speciesId, UI.RISK_CELL_M);
        riskAt = now; riskFor = a.speciesId;
      }
      return riskCache;
    },
  };

  const canvas = $('map');
  const renderer = createRenderer(canvas, $('mini'), sources, {
    getTime: () => sim.time(),
    maxRange: (c) => Math.min(UI.MAX_RANGE_CAP_M, (UNDERWATER ? waterAudibleRange({ sl: c.sl, freqKHz: c.freqKHz }, wind) : maxAudibleRange({ sl: c.sl, freqKHz: c.freqKHz }, wind)) || 1), // reef: underwater call-ring range
  });
  let view3d = null;
  if (NIVAL) { // fill the Arctic snow memo in idle time, so the first switch to 3-D does not (same values either way)
    const idle = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 500 }) : (f) => setTimeout(() => f(null), 50);
    const steps = [(ms) => arcWarmSnow(ms), (ms) => !!arcSnowField(arcSnowpack(), ARC_SNOW_FIELD.FRAME, ms), (ms) => !!arcSnowField(arcSnowpack(), ARC_SNOW_FIELD.APRON, ms)];
    const warm = (dl) => {
      const ms = dl && !dl.didTimeout ? Math.max(4, Math.min(40, dl.timeRemaining() - 2)) : 8;
      while (steps.length && steps[0](ms)) steps.shift();
      if (steps.length) idle(warm);
    };
    idle(warm);
  }
  let lastView = { cx: 0, cy: 0 };
  renderer.onViewChange?.((v) => { lastView = v; syncZoom(); });

  // ----- toolbar -----
  const setPressed = (ids, on) => ids.forEach((i) => $(i).setAttribute('aria-pressed', String(i === on)));
  $('playpause').onclick = () => { paused = !paused; $('playpause').textContent = paused ? 'Play' : 'Pause'; $('playpause').setAttribute('aria-pressed', String(paused)); };
  const setSpeed = (s) => { speed = s; setPressed(['sp1', 'sp4'], s === 1 ? 'sp1' : 'sp4'); };
  $('sp1').onclick = () => setSpeed(1);
  $('sp4').onclick = () => setSpeed(4);

  const setLinks = (on) => { renderer.setLinks(on); view3d?.setLinks?.(on); };
  $('links').onchange = (e) => setLinks(e.target.checked);

  const windOut = () => {
    $('windv').textContent = `${wind.toFixed(1)} m/s`;
    $('noise').textContent = UNDERWATER ? `reef ambient noise ${waterNoiseDb(wind).toFixed(1)} dB re 1 µPa` : ARBOREAL ? `forest noise ${FOREST.NOISE_DB.toFixed(1)} dB (illustrative)` : `noise floor ${ambientNoiseDb(wind).toFixed(1)} dB (illustrative)`;
    $('wind').value = String(wind);
  };
  $('wind').oninput = (e) => { wind = Number(e.target.value); sim.setWind(wind); windOut(); };
  windOut();
  // Reef: wind does not change the modelled reef noise (cues.js NOISE_WIND_DB_PER_MS = 0) and the ground is the reef's own, so the
  // wind slider, the windy-day scenario and the measured-ground toggle would do nothing there; hide them.
  // Plains and savanna hypothesis toggle (1.24.0, PLN-1, src/sight.js): vegetation sight lines, default off.
  if (BIOME === 'plains' || BIOME === 'savanna') {
    $('sight-label').hidden = false;
    $('sight').onchange = (e) => sim.setSightLines(e.target.checked);
    // wave 5, FAWN-1 (src/young.js): young pronghorn (plains) and impala (savanna), default off.
    $('young-label').hidden = false;
    $('young').onchange = (e) => { sim.setYoung(e.target.checked); renderPanel(); view3d?.redraw?.(); }; // the card shows a fawn's own mass; a paused 3-D view resizes the young now
    // 1.25.0, PLN-2 (src/diel.js): the shared day and night clock, default off; the Dawn and Night scenarios set the hour.
    $('clock-label').hidden = false;
    $('clock').onchange = (e) => { sim.setClock(e.target.checked); syncClockTod(); };
    // 1.28.0, UI-5: Dawn / Day / Dusk / Night buttons, shown only while the clock is on. Hours are illustrative (diel.js sunrise 06:00, sunset 18:00;
    // the dawn-colony scenario starts at 05:45 and night-plains at 01:30).
    const CLOCK_TOD = { 'ctod-dawn': 5.75, 'ctod-day': 12, 'ctod-dusk': 19.5, 'ctod-night': 1.5 };
    for (const [id, h] of Object.entries(CLOCK_TOD)) if ($(id)) $(id).onclick = () => { sim.setHour(h); syncClockTod(); };
  }
  // 1.26.0, MEM-3 (src/memory.js): habituation to harmless alarms, default off; the river and mangrove keep their own learning modules.
  if (!RIVERINE && BIOME !== 'mangrove') {
    $('memory-label').hidden = false;
    $('memory').onchange = (e) => sim.setMemory(e.target.checked);
  }
  // Savanna hypothesis toggle (v1.18 A02): same live-setter pattern as the river's learned-cue toggle.
  if (BIOME === 'savanna') {
    $('sav-risk-label').hidden = false; $('sav-duty').hidden = false;
    $('sav-risk').onchange = (e) => sim.setWaterholeRisk(e.target.checked);
  }
  if (UNDERWATER) {
    $('reef-confuse-label').hidden = false; // hypothesis toggle (v1.18 A03), off by default
    $('reef-confuse').onchange = (e) => sim.confusion(e.target.checked);
    $('reef-lionfish-label').hidden = false; // REEF-1 hypothesis, off by default; reloads with or without ?lionfish=1
    $('reef-lionfish').checked = !!SCENE.lionfish;
    $('reef-lionfish').onchange = (e) => { const u = new URL(location.href); if (e.target.checked) u.searchParams.set('lionfish', '1'); else { u.searchParams.delete('lionfish'); u.searchParams.delete('lionlearn'); } location.href = u.href; };
    $('reef-lionlearn-label').hidden = !SCENE.lionfish; // REEF-2 sub-switch, off by default; only with the lionfish on
    $('reef-lionlearn').checked = !!SCENE.lionlearn;
    $('reef-lionlearn').onchange = (e) => { const u = new URL(location.href); if (e.target.checked) u.searchParams.set('lionlearn', '1'); else u.searchParams.delete('lionlearn'); location.href = u.href; };
    $('wind').closest('label').style.display = 'none'; // not .hidden: the .wind and .gs classes set display, which beats the hidden attribute
    $('gs-label').closest('.gs').style.display = 'none';
    // Reef clock (src/reef/diel.js): Day 10:00, Dusk 10 min after sunset, Night 22:00 (illustrative times)
    $('tod-seg').hidden = false;
    const TOD = { 'tod-day': 10, 'tod-dusk': DIEL.SUNSET_H + 10 / 60, 'tod-night': 22 };
    for (const [id, h] of Object.entries(TOD)) $(id).onclick = () => { sim.setHour(h); syncTod(); };
  }

  // Amazon: the measured-ground toggle does nothing (the forest is synthetic); the canopy toggle hides the crowns in 3-D.
  if (ARBOREAL) {
    $('gs-label').closest('.gs').style.display = 'none';
    $('canopy-label').hidden = false;
    $('canopy').onchange = (e) => view3d?.setCanopy?.(e.target.checked);
    $('amz-panel').hidden = false;
    $('amz-classes-label').hidden = false;
    $('amz-classes').onchange = (e) => sim.setAlarmClasses(e.target.checked);
    $('amz-false-label').hidden = false;
    $('amz-false').onchange = (e) => sim.setFalseAlarms(e.target.checked);
    $('amz-flood-label').hidden = false; // 1.25.0, AMZ-2: flood season (stage 1), default off
    $('amz-flood').onchange = (e) => sim.setFlood(e.target.checked ? 1 : 0);
    $('outlines-label').hidden = false;
    $('outlines').onchange = (e) => renderer.setOutlines(e.target.checked);
    renderer.setOutlines($('outlines').checked);
    $('amz-legend').hidden = false;
    $('amz-legend').innerHTML = '<strong>2-D map:</strong> ' + AMZ_LEGEND.map((r) => `<span class="amz-lg"><i style="background:${r.color}"></i>${esc(r.text)}</span>`).join(' ');
  }

  // The grass shading needs the grass grid of the ecosystem-dynamics layer, which means nothing on the tundra or in the rainforest: hide the toggle.
  if (NIVAL || ARBOREAL) $('grass').closest('label').style.display = 'none';
  // Arctic: the measured-ground toggle does nothing (the tundra is synthetic). Outlines, snow X-ray (3-D) and the directional-pounce hypothesis.
  if (NIVAL) {
    $('gs-label').closest('.gs').style.display = 'none';
    $('arc-panel').hidden = false;
    $('arc-outlines-label').hidden = false;
    $('arc-outlines').onchange = (e) => renderer.setOutlines(e.target.checked);
    renderer.setOutlines($('arc-outlines').checked);
    $('arc-xray-label').hidden = false;
    $('arc-xray').onchange = (e) => view3d?.setXray?.(e.target.checked);
    $('arc-dir-label').hidden = false;
    $('arc-dir').onchange = (e) => sim.setDirectional(e.target.checked);
    $('arc-dir-out').hidden = false;
    $('arc-phase-label').hidden = false; // lemming phase: peak (default) or crash (predators turn onto the nests, Bêty 2002)
    $('arc-phase').onchange = (e) => { sim.setLemmingPhase(e.target.checked ? 'crash' : 'peak'); renderDom(true); };
    $('arc-legend').hidden = false;
    $('arc-legend').innerHTML = '<strong>2-D map:</strong> ' + ARC_LEGEND.map((r) => `<span class="amz-lg"><i style="background:${r.color}"></i>${esc(r.text)}</span>`).join(' ');
  }

  // River: the cue panel, the river-stage slider (0.5x-2x discharge) and the learned-recognition hypothesis toggle. The measured-ground toggle and the grass shading mean nothing here.
  if (RIVERINE) {
    $('gs-label').closest('.gs').style.display = 'none';
    $('grass').closest('label').style.display = 'none';
    $('riv-panel').hidden = false;
    $('riv-stage-label').hidden = false;
    $('riv-stage').oninput = (e) => { sim.setRiverStage(Number(e.target.value)); $('riv-stagev').textContent = `${sim.riverStage().toFixed(1)}\u00d7`; };
    $('riv-learn-label').hidden = false;
    $('riv-learn').onchange = (e) => sim.setLearnedCues(e.target.checked);
    $('riv-turbchem-label').hidden = false;
    $('riv-turbchem').onchange = (e) => sim.setRiverTurbidChem(e.target.checked);
    // River view toggles (the look builder's block; the feature controls are #riv-feature-ctl)
    $('riv-view-ctl').hidden = false;
    $('riv-legend').hidden = false;
    $('riv-legend').innerHTML = '<strong>2-D map:</strong> ' + RIV_LEGEND.map((r) => `<span class="amz-lg"><i style="background:${r.color}"></i>${esc(r.text)}</span>`).join(' ');
    var applyRiverView = () => {
      renderer.setRiverView?.({ arrows: $('riv-arrows').checked, streaks: $('riv-streaks').checked, heat: $('riv-heat').checked });
      view3d?.setRiverView?.({ flow: $('riv-arrows').checked, streaks: $('riv-streaks').checked, cut: $('riv-cut').checked });
    };
    for (const id of ['riv-arrows', 'riv-streaks', 'riv-heat', 'riv-cut']) $(id).onchange = applyRiverView;
    applyRiverView();
  }
  // Desert: moon phase, moon effect, infrared signal (the setters of DESERT-PLAN §8b are called only if the sim has them), the GUD map and the signal layer.
  if (ARID) {
    $('gs-label').closest('.gs').style.display = 'none';
    $('des-ctl').hidden = false;
    $('des-panel').hidden = false;
    $('des-legend').hidden = false;
    $('des-legend').innerHTML = '<strong>2-D map:</strong> ' + DESERT_LEGEND.map((r) => `<span class="amz-lg"><i style="background:${r.color}"></i>${esc(r.text)}</span>`).join(' ');
    const moonWord = (p) => (p < 0.08 || p > 0.92 ? 'new' : Math.abs(p - 0.5) < 0.08 ? 'full' : p < 0.5 ? 'waxing' : 'waning');
    $('des-moon').oninput = (e) => { const p = Number(e.target.value); $('des-moonv').textContent = `${p.toFixed(2)} (${moonWord(p)})`; sim.setMoonPhase?.(p); };
    $('des-moon-on').onchange = (e) => sim.setMoonEffect?.(e.target.checked);
    $('des-ir').onchange = (e) => sim.setIrSignal?.(e.target.checked);
    const applyDesertView = () => { renderer.setDesertView?.({ gud: $('des-gud').checked, signals: $('des-signals').checked }); view3d?.setDesertView?.({ signals: $('des-signals').checked }); };
    $('des-gud').onchange = applyDesertView; $('des-signals').onchange = applyDesertView;
    applyDesertView();
    const d0 = sim.desert?.();
    if (d0) { $('des-moon').value = String(d0.moon); $('des-moonv').textContent = `${d0.moon.toFixed(2)} (${moonWord(d0.moon)})`; $('des-moon-on').checked = !!d0.moonEffect; $('des-ir').checked = !!d0.irSignal; }
  }
  // Mangrove: spring-neap and tide-hour sliders, the three hypothesis toggles (setters of MANGROVE-PLAN §8b, called only if the sim has them) and the map layers.
  if (TIDAL) {
    $('gs-label').closest('.gs').style.display = 'none';
    $('mg-ctl').hidden = false; $('mg-panel').hidden = false; $('mg-legend').hidden = false;
    $('mg-legend').innerHTML = '<strong>2-D map:</strong> ' + MANGROVE_LEGEND.map((r) => `<span class="amz-lg"><i style="background:${r.color}"></i>${esc(r.text)}</span>`).join(' ');
    $('mg-spring').oninput = (e) => { const v = Number(e.target.value); $('mg-springv').textContent = v.toFixed(2); sim.setSpring?.(v); };
    $('mg-hour').oninput = (e) => { const v = Number(e.target.value); $('mg-hourv').textContent = `${v.toFixed(1)} h`; sim.setTideHour?.(v); view3d?.redraw?.(); };
    $('mg-dist').onchange = (e) => sim.setDistanceAware?.(e.target.checked);
    $('mg-hab').onchange = (e) => sim.setHabituation?.(e.target.checked);
    $('mg-copy').onchange = (e) => sim.setCopying?.(e.target.checked);
    const mgIds = ['tide', 'colonies', 'stages', 'passes', 'fear'];
    const applyMangroveView = () => { const v = {}; for (const k of mgIds) v[k] = $('mg-' + k).checked; renderer.setMangroveView?.(v); view3d?.setMangroveView?.(v); };
    for (const k of mgIds) $('mg-' + k).onchange = applyMangroveView;
    applyMangroveView();
    const m0 = sim.mangrove?.();
    if (m0) { $('mg-spring').value = String(m0.spring); $('mg-springv').textContent = Number(m0.spring).toFixed(2); $('mg-dist').checked = !!m0.toggles?.distanceAware; $('mg-hab').checked = m0.toggles?.habituation !== false; $('mg-copy').checked = m0.toggles?.copying !== false; }
  }
  // Top End: season, wind direction and speed, the two toggles (firehawks, dingoes; setters of TOPEND-PLAN §8b, called only if the sim has them), the map layers and Shift-click ignition.
  let syncTopend = () => {};
  if (PYRIC) {
    $('gs-label').closest('.gs').style.display = 'none';
    $('wind').closest('label').style.display = 'none'; // one wind control here: #te-wspd sets the fire wind and the sound wind (sim.setWind(dir, spd))
    $('te-ctl').hidden = false; $('te-panel').hidden = false; $('te-legend').hidden = false;
    $('te-legend').innerHTML = '<strong>2-D map:</strong> ' + TOPEND_LEGEND.map((r) => `<span class="amz-lg"><i style="background:${r.color}"></i>${esc(r.text)}</span>`).join(' ');
    const compass = (d) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((d % 360) + 360) % 360) / 45) % 8];
    const applyWind = () => {
      const dir = Number($('te-wdir').value), spd = Number($('te-wspd').value);
      $('te-wdirv').textContent = `to ${compass(dir)} (${Math.round(dir)}\u00b0)`; $('te-wspdv').textContent = `${spd.toFixed(1)} m/s`;
      sim.setWind?.(dir, spd);
      wind = sim.state().wind; windOut(); // the one Top End wind control also drives the sound wind (sim.setWind(dir, spd) sets both): keep the noise floor and call range in step
    };
    $('te-wdir').oninput = applyWind; $('te-wspd').oninput = applyWind;
    $('te-season').onchange = (e) => { sim.setSeason?.(e.target.value); };
    $('te-hawks').onchange = (e) => sim.setFirehawks?.(e.target.checked);
    $('te-dingo').onchange = (e) => sim.setDingoes?.(e.target.checked);
    $('te-frill').onchange = (e) => sim.setFireKillsReptiles?.(e.target.checked); // TOP-1 hypothesis toggle, default off
    const teIds = ['burn', 'front', 'smoke', 'sticks'];
    const applyTopendView = () => { const v = {}; for (const k of teIds) v[k] = $('te-' + k).checked; renderer.setTopendView?.(v); };
    for (const k of teIds) $('te-' + k).onchange = applyTopendView;
    applyTopendView();
    // Controls follow the sim: at start, after a scenario (Late-dry wildfire and Old scar switch the season) and after Reset (release review B2).
    syncTopend = () => {
      const t0 = sim.topend?.();
      if (t0) {
        if (t0.season) $('te-season').value = t0.season;
        if (t0.wind) { $('te-wdir').value = String(Math.round(t0.wind.dirDeg)); $('te-wspd').value = String(t0.wind.speedMs); }
        $('te-hawks').checked = !!t0.toggles?.firehawks; $('te-dingo').checked = t0.toggles?.dingoes !== false;
        $('te-frill').checked = !!sim.topendHooks?.()?.fireKillsReptiles?.();
      }
      const w0 = $('te-wdir'); $('te-wdirv').textContent = `to ${compass(Number(w0.value))} (${w0.value}\u00b0)`; $('te-wspdv').textContent = `${Number($('te-wspd').value).toFixed(1)} m/s`;
    };
    syncTopend();
  }
  // River features block (src/river/wire.js): turbidity slider and the river clock (Day / Dusk / Night; the clock then runs at sim speed). Separate from the look controls.
  if (RIVERINE) {
    $('riv-feature-ctl').hidden = false;
    $('riv-ntu').oninput = (e) => { sim.setRiverTurbidity(Number(e.target.value)); $('riv-ntuv').textContent = `${sim.riverTurbidity()} NTU`; };
    const RIV_TOD = { 'riv-day': 10, 'riv-dusk': 18 + 10 / 60, 'riv-night': 22 };
    for (const [id, h] of Object.entries(RIV_TOD)) $(id).onclick = () => { sim.setRiverHour(h); syncRivFeatures(); };
  }

  const setMode = (m) => {
    renderer.setMode(m);
    view3d?.setMode?.(m);
    setPressed(['m-dsm', 'm-chm'], m === 'DSM' ? 'm-dsm' : 'm-chm');
  };
  $('m-dsm').onclick = () => setMode('DSM');
  $('m-chm').onclick = () => setMode('CHM');

  // Ground surface: modelled | measured (USGS 3DEP). terrain/source.js reads the choice from localStorage at load, so a
  // click stores it and reloads. A blocked store disables "measured" and says why (the title alone is invisible on touch).
  // The HTML ships this clause hidden and both buttons unpressed, so nothing claims a source before this runs.
  $('terrain-sub').textContent = terrainSubtitle();
  $('terrain-sub').hidden = false;
  setPressed(['gs-modelled', 'gs-measured'], TERRAIN_SOURCE === '3dep' ? 'gs-measured' : 'gs-modelled');
  const gsStorage = getStorage();
  const blockMeasured = () => {
    $('gs-measured').disabled = true;
    $('gs-measured').title = TERRAIN_BLOCKED;
    $('gs-note').textContent = TERRAIN_BLOCKED;
    $('gs-note').hidden = false;
  };
  if (!storageUsable(gsStorage)) blockMeasured();
  const chooseGround = (next) => {
    const r = applyGroundChoice(next, {
      storage: gsStorage, href: location.href,
      replaceUrl: (u) => history.replaceState(null, '', u), reload: () => location.reload(),
    });
    if (r === 'blocked') blockMeasured();
  };
  // Biome: Great Plains | savanna. biome.js reads the choice at load (?biome= or localStorage 'gpf-biome'), so a click stores it and reloads.
  setPressed(['bm-plains', 'bm-savanna', 'bm-reef', 'bm-amazon', 'bm-arctic', 'bm-river', 'bm-desert', 'bm-mangrove', 'bm-topend'], BIOME === 'topend' ? 'bm-topend' : BIOME === 'mangrove' ? 'bm-mangrove' : BIOME === 'desert' ? 'bm-desert' : BIOME === 'savanna' ? 'bm-savanna' : BIOME === 'reef' ? 'bm-reef' : BIOME === 'amazon' ? 'bm-amazon' : BIOME === 'arctic' ? 'bm-arctic' : BIOME === 'river' ? 'bm-river' : 'bm-plains');
  document.title = BIOME === 'topend' ? 'Top End Fear Model' : BIOME === 'savanna' ? 'Savanna Fear Model' : BIOME === 'reef' ? 'Reef Fear Model' : BIOME === 'amazon' ? 'Amazon Fear Model' : BIOME === 'arctic' ? 'Arctic Fear Model' : BIOME === 'river' ? 'Upper Mississippi Fear Model' : BIOME === 'desert' ? 'Sonoran Desert Fear Model' : BIOME === 'mangrove' ? 'Mangrove Delta Fear Model' : 'Great Plains Fear Model';
  $('biome-tag').textContent = BIOME_LABEL[BIOME];
  document.querySelectorAll('#lm a').forEach((a) => { const k = a.getAttribute('href').slice(1); if (LABELS.landmarks[k]) a.textContent = LABELS.landmarks[k]; });
  const chooseBiome = (next) => {
    if (next === BIOME) return;
    try { if (next !== 'plains') gsStorage?.setItem('gpf-biome', next); else gsStorage?.removeItem('gpf-biome'); } catch { /* storage blocked: the query string still works */ }
    const u = new URL(location.href);
    if (next !== 'plains') u.searchParams.set('biome', next); else u.searchParams.delete('biome');
    history.replaceState(null, '', u);
    location.reload();
  };
  $('bm-plains').onclick = () => chooseBiome('plains');
  $('bm-savanna').onclick = () => chooseBiome('savanna');
  $('bm-reef').onclick = () => chooseBiome('reef');
  $('bm-amazon').onclick = () => chooseBiome('amazon');
  $('bm-arctic').onclick = () => chooseBiome('arctic');
  $('bm-river').onclick = () => chooseBiome('river');
  $('bm-desert').onclick = () => chooseBiome('desert');
  $('bm-mangrove').onclick = () => chooseBiome('mangrove');
  $('bm-topend').onclick = () => chooseBiome('topend');
  $('gs-modelled').onclick = () => chooseGround('procedural');
  $('gs-measured').onclick = () => { if (!$('gs-measured').disabled) chooseGround('3dep'); };

  // 2-D / 3-D
  const NO_GL = '3-D view needs WebGL, which this browser has turned off.';
  function webglOk() {
    try {
      if (!globalThis.THREE) return false;
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl') || c.getContext('experimental-webgl'));
    } catch (_) { return false; }
  }
  function disable3d(msg) {
    $('d3').disabled = true;
    $('d3').title = msg;
    $('msg3d').textContent = msg;
  }
  if (!webglOk()) disable3d(NO_GL);
  function set2d3d(next) {
    if (next === '3d') {
      if (!view3d) {
        try { view3d = createView3D($('v3'), sources, { look, getTime: () => sim.time(), getWind: () => wind, getTimeScale: () => (paused ? 0 : speed) }); } catch (e) { disable3d(NO_GL); return; }
        view3d.setLinks?.($('links').checked);
        if (ARID) view3d.setDesertView?.({ signals: $('des-signals').checked });
        if (PYRIC) view3d.setTopendView?.({});
        if (TIDAL) view3d.setMangroveView?.({ tide: $('mg-tide').checked, colonies: $('mg-colonies').checked, stages: $('mg-stages').checked, passes: $('mg-passes').checked, fear: $('mg-fear').checked });
        if (RIVERINE) view3d.setRiverView?.({ flow: $('riv-arrows').checked, streaks: $('riv-streaks').checked, cut: $('riv-cut').checked });
        view3d.onViewChange?.(syncZoom);
        view3d.onFollowChange?.((id) => { if (!id && renderer.getFollow?.()) renderer.follow(null); syncZoom(); }); // a 3-D pan ends follow in both views
        if (renderer.getFollow?.()) view3d.follow(renderer.getFollow());
      } else if (dim !== '3d') view3d.follow?.(renderer.getFollow?.() || null); // a 2-D pan, Esc or a caught animal ended the 2-D follow: 3-D follows the same
      view3d.setSelected?.(selectedId);
      $('v3').style.display = 'block';
      canvas.tabIndex = -1; // the hidden 2-D map leaves the tab order while 3-D shows
      $('mini').style.display = 'none';
      const v = renderer.getView?.() || lastView; // shared camera target: 3-D starts where the 2-D view is
      view3d.focus?.(v.cx, v.cy, v.mpp); // before show(): applied immediately while hidden
      view3d.show();
      dim = '3d';
      syncRelief();
    } else {
      view3d?.hide();
      $('v3').style.display = 'none';
      canvas.tabIndex = 0;
      $('mini').style.display = '';
      dim = '2d';
      $('relief-l').hidden = true;
    }
    setPressed(['d2', 'd3'], dim === '3d' ? 'd3' : 'd2');
    syncZoom();
  }

  // ----- zoom control: slider, + / - and "zoom to selected", for both views -----
  // The slider is logarithmic in metres per pixel, from the closest useful zoom to the whole-frame fit.
  // It anchors on the selected animal when there is one, else on the current view centre.
  const zoomState = () => (dim === '3d' && view3d?.getZoom ? view3d.getZoom() : renderer.getZoom());
  const zoomRange = (z) => ({ lo: dim === '3d' ? Math.max(ZOOM_MPP_MIN, z.min) : z.min, hi: Math.max(z.max, z.mpp) }); // the wheel can dolly past the whole-frame fit; keep the slider in range
  const curMpp = () => zoomState().mpp;
  const zoomAnchor = () => (selectedId ? animalOf(selectedId) : null);
  function setZoomMpp(mpp) {
    const a = zoomAnchor();
    if (dim === '3d' && view3d?.setZoom) view3d.setZoom(mpp, a?.x, a?.y);
    else renderer.setZoom(mpp, a?.x, a?.y);
    syncZoom();
  }
  function syncZoom() {
    const sl = $('zoom');
    if (!sl) return;
    const z = zoomState(), { lo, hi } = zoomRange(z);
    sl.value = String(Math.round(mppToSlider(z.mpp, lo, hi) * ZOOM_SLIDER_STEPS));
    const m = z.mpp;
    sl.setAttribute('aria-valuetext', `${m >= 10 ? m.toFixed(0) : m >= 1 ? m.toFixed(1) : m.toFixed(2)} metres per pixel`);
    $('zoom-sel').disabled = !(selectedId && animalOf(selectedId));
    const on = !!selectedId && followingId() === selectedId;
    $('zoom-sel').setAttribute('aria-pressed', on ? 'true' : 'false');
    const fb = $('follow'); if (fb) { fb.textContent = on ? 'Following' : 'Follow'; fb.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  }
  // Follow mode: both views track the same animal so switching 2-D / 3-D keeps it. A pan in either view stops it.
  const followingId = () => (dim === '3d' ? view3d?.getFollow?.() : renderer.getFollow?.()) ?? null;
  function setFollow(id) {
    renderer.follow(id || null);
    view3d?.follow?.(id || null);
    syncZoom();
  }
  function followSelected(zoomIn) {
    const a = zoomAnchor();
    if (!a) return;
    if (zoomIn) {
      // frame the animal by its size (wingspan in flight), never zooming out past the current view; the 3-D orbit rides at its height
      const A = APPEARANCE[a.speciesId], air = RIVERINE ? a.alt > rivDepthAt(a.x, a.y) + 3 : !UNDERWATER && !(ARBOREAL && a.speciesId !== ROLES.raptor) && a.alt > 3; // illustrative: 3 m = airborne (nothing flies on the reef; on the river, 3 m above the water)
      const mpp = Math.min(curMpp(), selectedZoomMpp(A ? (air ? A.span || 1.7 * A.len : A.len) : 0, air)); // illustrative: small-bird span about 1.7 body lengths
      renderer.flyTo(a.x, a.y, mpp); // both views share the target; each respects prefers-reduced-motion
      if (dim === '3d') view3d?.focus?.(a.x, a.y, mpp);
    }
    setFollow(a.id);
  }
  $('zoom').oninput = (e) => {
    const z = zoomState(), { lo, hi } = zoomRange(z);
    setZoomMpp(sliderToMpp(Number(e.target.value) / ZOOM_SLIDER_STEPS, lo, hi));
  };
  $('zoom-in').onclick = () => setZoomMpp(curMpp() / ZOOM_BUTTON_FACTOR);
  $('zoom-out').onclick = () => setZoomMpp(curMpp() * ZOOM_BUTTON_FACTOR);
  // Target button: zoom in on the selected animal and keep following it; pressed again, stop following.
  $('zoom-sel').onclick = () => {
    if (selectedId && followingId() === selectedId) setFollow(null);
    else followSelected(true);
  };
  // 3-D look: natural (look.js rendering) or data colours; remembered only for this page load
  let look = 'natural';
  const setLook = (l) => {
    look = l === 'data' ? 'data' : 'natural';
    view3d?.setLook?.(look);
    syncRelief();
    setPressed(['lk-nat', 'lk-data'], look === 'natural' ? 'lk-nat' : 'lk-data');
    if (dim !== '3d' && !$('d3').disabled) set2d3d('3d'); // the look only shows in 3-D
  };
  // Relief (3-D vertical exaggeration): true scale in the natural look, 3x in data colours, until the slider moves
  function syncRelief() {
    const k = view3d?.getExaggeration?.();
    $('relief-l').hidden = dim !== '3d' || !k;
    if (k) { $('relief').value = String(k); $('reliefv').textContent = `${k}×`; }
  }
  $('relief').oninput = () => {
    const k = Number($('relief').value);
    $('reliefv').textContent = `${k}×`;
    view3d?.setExaggeration?.(k);
  };
  $('lk-nat').onclick = () => setLook('natural');
  $('lk-data').onclick = () => setLook('data');
  $('d2').onclick = () => set2d3d('2d');
  $('d3').onclick = () => { if (!$('d3').disabled) set2d3d('3d'); };

  // Landmarks and anchors
  // Amazon landmarks: the first terra firme flock's roost, the oxbow, and the floodplain edge beside a floodplain flock (src/amazon/terrain.js).
  const AMZ_LM = ARBOREAL ? (() => {
    const t = amzTerritories(), tf = t.find((q) => q.habitat === 'terra-firme') || t[0], fp = t.find((q) => q.habitat === 'floodplain') || t[0], o = amzPools()[0];
    return { colony: { ...tf.roost, mpp: 0.2 }, pool: { x: o.x, y: o.y, mpp: 0.6 }, breaks: { x: fp.x, y: fp.y + fp.r, mpp: 0.5 } };
  })() : {};
  // Arctic landmarks: the lemming meadow (a polygon patch in the wet lows), the lake, and a ridge drift bank (src/arctic/terrain.js).
  const ARC_LM = NIVAL ? (() => {
    const f = arcFeatures(), poly = f.find((q) => q.kind === 'polygon') || { x: 0, y: 0 }, banks = f.filter((q) => q.kind === 'drift_bank'), bank = banks[Math.floor(banks.length / 2)] || { x: 0, y: 0 }, lake = arcPools()[0];
    return { colony: { x: poly.x, y: poly.y, mpp: 0.8 }, pool: { x: lake.x, y: lake.y, mpp: 1.2 }, breaks: { x: bank.x, y: bank.y, mpp: 1 } };
  })() : {};
  // Desert landmarks: the mound field, the wash and the rocky bajada (desert/ids.js LAYOUT)
  // Mangrove landmarks: the east-bank colony, the creek mouth and the fringe (mangrove/terrain.js LANDMARK_SPOTS)
  const MG_LM = TIDAL ? { colony: { x: MG_SPOTS.colony.x, y: MG_SPOTS.colony.y, mpp: MG_SPOTS.colony.mpp }, pool: { x: MG_SPOTS.pool.x, y: MG_SPOTS.pool.y, mpp: MG_SPOTS.pool.mpp }, breaks: { x: MG_SPOTS.breaks.x, y: MG_SPOTS.breaks.y, mpp: MG_SPOTS.breaks.mpp } } : {};
  const DES_LM = ARID ? { colony: { x: -420, y: -260, mpp: 0.9 }, pool: { x: -120, y: 0, mpp: 0.9 }, breaks: { x: 620, y: 100, mpp: 0.9 } } : {};
  function goto(name) {
    if (!Object.hasOwn(LANDMARKS, name)) return false; // only known anchors (no prototype keys such as #constructor)
    const lm = MG_LM[name] ? { ...LANDMARKS[name], ...MG_LM[name] } : DES_LM[name] ? { ...LANDMARKS[name], ...DES_LM[name] } : AMZ_LM[name] ? { ...LANDMARKS[name], ...AMZ_LM[name] } : ARC_LM[name] ? { ...LANDMARKS[name], ...ARC_LM[name] } : LANDMARKS[name];
    if (!lm) return false;
    if (lm.mpp == null) renderer.fit(); else renderer.flyTo(lm.x, lm.y, lm.mpp);
    if (dim === '3d') view3d?.focus?.(lm.x, lm.y, lm.mpp ?? fitMpp($('stage').clientWidth, $('stage').clientHeight));
    return true;
  }
  const hashName = () => { try { return decodeURIComponent(location.hash.replace(/^#/, '')); } catch { return ''; } }; // a malformed #% must not throw
  window.addEventListener('hashchange', () => goto(hashName()));
  document.querySelectorAll('#lm a').forEach((a) => a.addEventListener('click', () => {
    if (location.hash === a.getAttribute('href')) goto(hashName());
  }));
  goto(hashName());

  // Scenarios
  const scen = $('scen');
  const scenLabel = (k) => LABELS.scenarios[k] || SCENARIOS[k].label; // biome names for the same scripts
  const AMZ_HIDDEN = new Set(['coyote-dusk', 'badger-coyote', 'waterhole']); // no ground predator, hunting association or drinking contest in the forest
  const ARC_HIDDEN = new Set(['waterhole', 'badger-coyote']); // no drinking contest and no hunting association on the tundra (arctic/tables.js ROLES, LABELS)
  const RIV_HIDDEN = new Set(['waterhole', 'badger-coyote']); // no drinking contest and no hunting association on the river (river/tables.js ROLES, LABELS)
  const DES_HIDDEN = new Set(['waterhole', 'badger-coyote']); // no waterhole and no hunting association in the desert (desert/tables.js ROLES, LABELS)
  const MG_HIDDEN = new Set(['waterhole', 'badger-coyote']); // no waterhole and no hunting association on the mudflat
  const TE_NAMES = new Set(['early-dry-burn', 'late-dry-wildfire', 'old-scar', 'no-fire']); // sim.js topend scenarios (flagged topendOnly; the names are the fallback)
  const offered = (k) => (PYRIC ? !!SCENARIOS[k].topendOnly || TE_NAMES.has(k) : SCENARIOS[k].topendOnly || TE_NAMES.has(k) ? false : offeredAny(k));
  const offeredAny = (k) => (TIDAL ? !!SCENARIOS[k].mangroveOnly || !(SCENARIOS[k].reefOnly || SCENARIOS[k].amazonOnly || SCENARIOS[k].arcticOnly || SCENARIOS[k].riverOnly || SCENARIOS[k].desertOnly || MG_HIDDEN.has(k)) : !SCENARIOS[k].mangroveOnly && offeredBase(k));
  const offeredBase = (k) => (ARID ? !SCENARIOS[k].reefOnly && !SCENARIOS[k].amazonOnly && !SCENARIOS[k].arcticOnly && !SCENARIOS[k].riverOnly && !DES_HIDDEN.has(k) : RIVERINE ? !SCENARIOS[k].reefOnly && !SCENARIOS[k].amazonOnly && !SCENARIOS[k].arcticOnly && !RIV_HIDDEN.has(k) && !SCENARIOS[k].desertOnly : UNDERWATER ? k !== 'windy-day' && !SCENARIOS[k].amazonOnly && !SCENARIOS[k].arcticOnly && !SCENARIOS[k].riverOnly && !SCENARIOS[k].desertOnly : ARBOREAL ? !SCENARIOS[k].reefOnly && !SCENARIOS[k].arcticOnly && !SCENARIOS[k].riverOnly && !SCENARIOS[k].desertOnly && !AMZ_HIDDEN.has(k) : NIVAL ? !SCENARIOS[k].reefOnly && !SCENARIOS[k].amazonOnly && !SCENARIOS[k].riverOnly && !SCENARIOS[k].desertOnly && !ARC_HIDDEN.has(k) : !SCENARIOS[k].reefOnly && !SCENARIOS[k].amazonOnly && !SCENARIOS[k].arcticOnly && !SCENARIOS[k].riverOnly && !SCENARIOS[k].desertOnly);
  for (const k of Object.keys(SCENARIOS)) if (offered(k)) scen.add(new Option(scenLabel(k), k));
  function run(name) {
    if (!sim.runScenario(name)) return;
    syncTopend();
    renderer.clearRiverHeat?.(); // the river cue heat map is per run, as on Reset
    wind = sim.state().wind; windOut();
    riskCache = null; riskAt = -Infinity;
    if (paused) $('playpause').click();
    let v = UI.SCENARIO_VIEW[name];
    if (RIVERINE && name === 'eagle-overflight') v = { x: 0, y: 150, mpp: 1.6 };
    if (RIVERINE && name === 'coyote-dusk') v = { x: 475, y: 165, mpp: 0.35 };
    if (NIVAL && name === 'plover-display') { const pl = sim.animals().find((q) => q.speciesId === 'american-golden-plover'); if (pl) v = { ...v, x: pl.x, y: pl.y }; }
    if (v) { renderer.flyTo(v.x, v.y, v.mpp); if (dim === '3d') view3d?.focus?.(v.x, v.y, v.mpp); }
    view3d?.redraw?.(); // a paused 3-D view shows the new state now
    renderDom(true);
  }
  $('run').onclick = () => run(scen.value);
  $('reset').onclick = () => { sim.reset(); syncTopend(); renderer.clearRiverHeat?.(); view3d?.redraw?.(); wind = sim.state().wind; windOut(); riskCache = null; riskAt = -Infinity; renderDom(true); };
  $('eco').checked = sim.ecology();
  $('eco').onchange = (e) => { sim.setEcology(e.target.checked); renderDom(true); renderPanel(); };
  $('dyn').checked = sim.dynamics();
  const syncDyn = () => {
    const on = sim.dynamics();
    $('dyn-note').hidden = !on; $('pop-card').hidden = !on; $('grass').disabled = !on;
    if (!on) { $('grass').checked = false; renderer.setGrass(false); }
    renderDom(true);
  };
  $('dyn').onchange = (e) => { sim.setDynamics(e.target.checked); syncDyn(); renderPanel(); };
  $('grass').onchange = (e) => renderer.setGrass(e.target.checked && sim.dynamics());
  $('about').onclick = () => { const d = $('honesty'); d.open = true; d.scrollIntoView({ block: 'start' }); d.querySelector('summary').focus(); };
  $('honesty-body').innerHTML = honestyHTML();

  // ----- 3-D performance check (click only; the db is touched only after a completed run) -----
  const NO_GL_MSG = NO_GL;
  $('bench').onclick = async () => {
    const btn = $('bench'), out = $('bench-out'), save = $('bench-save');
    save.textContent = '';
    if ($('d3').disabled) { out.textContent = NO_GL_MSG; return; }
    btn.disabled = true;
    try {
      if (dim !== '3d') set2d3d('3d');
      if (dim !== '3d' || !view3d?.benchmark) { out.textContent = NO_GL_MSG; return; }
      out.textContent = `Measuring for ${UI.BENCH_SECONDS} s. The camera will orbit.`;
      await new Promise((r) => setTimeout(r, UI.BENCH_SETTLE_MS));
      const b = await view3d.benchmark(UI.BENCH_SECONDS);
      out.textContent = `${b.fps.toFixed(1)} fps, frame time p50 ${b.p50Ms.toFixed(1)} ms, p95 ${b.p95Ms.toFixed(1)} ms (${b.frames} frames). GPU: ${b.renderer}. Canvas ${b.width}\u00d7${b.height} px. Verdict: ${benchVerdict(b.fps)}.`;
      let saved = false;
      try {
        const db = window.claude?.use ? await window.claude.use('db') : null;
        if (db) {
          await db.collection('benchmarks').add({
            ts: new Date().toISOString(), fps: b.fps, p50Ms: b.p50Ms, p95Ms: b.p95Ms, frames: b.frames, seconds: b.seconds,
            renderer: b.renderer, vendor: b.vendor, webgl: b.webgl, width: b.width, height: b.height, dpr: b.dpr,
            ua: navigator.userAgent, trees: b.trees, animals: b.animals,
          });
          saved = true;
        }
      } catch (_) { saved = false; }
      save.textContent = saved ? 'Result saved for Claude to read' : 'Result shown here only (not saved)';
    } catch (e) {
      out.textContent = `Benchmark failed: ${e.message}`;
    } finally {
      btn.disabled = false;
    }
  };

  // ----- species panel -----
  const panel = $('species');
  const animalOf = (id) => animals.find((a) => a.id === id);
  function bars(rows, extra) {
    if (!rows.length) return '<p class="muted">none in the model</p>';
    return `<ul class="rows">${rows.map((r) => `<li><span class="nm">${esc(r.name)}${extra ? extra(r) : ''}</span><span class="bar"><i style="width:${Math.round(r.v * 100)}%"></i></span><span class="val">${r.v.toFixed(2)}</span></li>`).join('')}</ul>`;
  }
  let noteText = '';
  function renderPanel() {
    const a = selectedId && animalOf(selectedId);
    if (!a) {
      panel.innerHTML = '<p class="muted">Click an animal on the map or in the 3-D view to select it; a plain click only inspects and never makes it call. Alt/Option-click fires its default call and Shift-click fires an alarm about the threat chosen here, or use the buttons that appear after you select an animal (Enter fires the call of the selected animal).</p>';
      return;
    }
    const sp = SPECIES_BY_ID[a.speciesId];
    const alarm = alarmCall(sp.id), dc = defaultCall(sp.id);
    const d = dRows(D, SPECIES_BY_ID, sp.id);
    const r = rRow(R, SPECIES_BY_ID, CITATIONS, sp.id);
    if (!pickedThreat || !THREATS.includes(pickedThreat)) pickedThreat = sim.defaultThreat(sp.id) || THREATS[0];
    const cites = citationsFor(CITATIONS, sp.id);
    const kid = BIOME === 'plains' || BIOME === 'savanna' ? sim.young(a.id) : null; // a young animal shows its own mass and age
    const opts = THREATS.map((t) => `<option value="${esc(t)}"${t === pickedThreat ? ' selected' : ''}>${esc(SPECIES_BY_ID[t].name)}</option>`).join('');
    panel.innerHTML = `
      <h3>${esc(sp.name)}</h3>
      <dl class="facts">
        <dt>Mass</dt><dd>${kid?.young ? `${kid.massKg.toFixed(1)} kg <span class="muted small">young, ${Math.floor(kid.ageDays)} days old (adult ${sp.massKg} kg)</span> <span class="tag">illustrative</span>` : `${sp.massKg} kg`}</dd>
        <dt>Stratum</dt><dd>${esc(UNDERWATER ? REEF_STRATUM[sp.stratum] || sp.stratum.toLowerCase() : ARBOREAL ? (PERCH_ALT[sp.id] ? (PERCH_ALT[sp.id][1] === 0 ? 'on the forest floor (ground animal)' : `in the forest, ${PERCH_ALT[sp.id][0]}-${PERCH_ALT[sp.id][1]} m above ground (illustrative)`) : 'forest') : NIVAL ? ARC_STRATUM(sp) : RIVERINE ? RIV_STRATUM(sp) : sp.stratum.toLowerCase().replace('_', '/'))}</dd>
        <dt>Refuge</dt><dd>${esc(sp.refuge || 'none')} <span class="tag">illustrative</span></dd>
        <dt>Role</dt><dd>${esc(sim.roles()[sp.id]?.role || '?')}${(sim.roles()[sp.id]?.preyOf || []).length ? ` <span class="muted small">hunted by ${esc(sim.roles()[sp.id].preyOf.map((t) => shortName(SPECIES_BY_ID[t])).join(', '))}</span>` : ''}</dd>
        <dt>State</dt><dd id="sel-state">${esc(a.state)}</dd>
        <dt>Group</dt><dd id="sel-group">1</dd>
        <dt>Fear F</dt><dd><span class="bar wide fear" style="--alert:${FEAR_BANDS.ALERT * 100}%;--flee:${FEAR_BANDS.FLEE * 100}%" title="Ticks: alert at ${FEAR_BANDS.ALERT}, flight at ${FEAR_BANDS.FLEE}"><i id="sel-bar"></i></span> <span id="sel-f">0.00</span> <span id="sel-band" class="muted small"></span></dd>
      </dl>
      <div class="btns">
        <button id="fire-default" ${dc ? '' : 'disabled'}>Fire ${dc ? esc(dc.type.toLowerCase()) + ' call' : 'call'}</button>
        <button id="follow">Follow</button>
        <button id="deselect">Clear</button>
      </div>
      ${alarm ? `<div class="btns"><label class="inl">Alarm about <select id="threat">${opts}</select></label><button id="fire-alarm">Fire alarm</button></div>`
        : `<p class="muted">${esc(sp.name)} has no alarm call in this model, so it cannot raise an alarm. ${dc ? 'It can still fire its ' + esc(dc.type.toLowerCase()) + ' call.' : 'It has no calls at all.'}</p>`}
      <p class="note" id="note" role="status">${esc(noteText)}</p>
      <label class="inl"><input type="checkbox" id="risk" ${riskOn ? 'checked' : ''}> show perceived-risk field</label>
      <p class="muted small">The field is what a hypothetical ${esc(shortName(sp))} would perceive from each predator's own call (warm colour, not the terrain ramp). Alarm calls are not included. Silent predators (for example the ${UNDERWATER ? 'moray' : BIOME === 'savanna' ? 'puff adder' : 'rattlesnake'}) and non-vocal threats are not drawn in the field; every vocal predator is treated as calling continuously.</p>
      <h4>Who it endangers <span class="muted">(as threat, D)</span></h4>${bars(d.endangers)}
      <h4>What endangers it <span class="muted">(as listener, D)</span></h4>${bars(d.endangeredBy)}
      <h4>Whose alarms it trusts <span class="muted">(R)</span></h4>${bars(r, (x) => (x.sourced ? ' <span class="tag src">link sourced, value illustrative</span>' : ''))}
      <p class="muted small">D and R are ordinal 0–1 values. In R, only the existence of the prairie dog → burrowing owl link is sourced; its value and every other R and D entry are illustrative.</p>
      <h4>Citations</h4>
      <ul class="cites">${cites.map((c) => `<li><code>${esc(c.key)}</code> ${esc(c.text)}</li>`).join('')}</ul>`;
    const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
    on('fire-default', () => fire(a.id, false));
    on('fire-alarm', () => fire(a.id, true));
    on('follow', () => { if (followingId() === a.id) setFollow(null); else followSelected(false); });
    on('deselect', () => select(null));
    const t = $('threat'); if (t) t.onchange = () => { pickedThreat = t.value; };
    $('risk').onchange = (e) => { riskOn = e.target.checked; riskAt = -Infinity; };
    updatePanel();
    syncZoom(); // the rebuilt Follow button takes the follow state (a toggle that re-renders the panel must not reset it)
  }
  function updatePanel() {
    const a = selectedId && animalOf(selectedId);
    if (!a || !$('sel-f')) return;
    const f = sim.fear(a.id);
    setText('sel-f', f.toFixed(2));
    const bar = $('sel-bar'), bw = Math.round(f * 100) + '%', bc = `rgb(${fearRGB(f).join(',')})`; // same amber-to-red as the map and 3-D gauges
    if (bar.style.width !== bw) bar.style.width = bw;
    if (bar.dataset.c !== bc) { bar.dataset.c = bc; bar.style.background = bc; }
    const band = fearBand(f);
    setText('sel-band', band === 'flight' ? 'past the flight level' : band === 'alert' ? 'alert' : 'calm');
    const inf = sim.info(a.id);
    let st = MODE_LABEL[inf?.mode] || a.state;
    if (inf?.target && (inf.mode === 'hunt' || inf.mode === 'chase')) st += ` ${an(shortName(SPECIES_BY_ID[inf.target]))}`;
    if (inf?.partner) st += ` with ${an(shortName(SPECIES_BY_ID[inf.partner]))}`;
    if (inf?.duty) st += ` · ${inf.duty}`;
    if (inf && inf.hunger > 0.05) st += ` · hunger ${inf.hunger.toFixed(2)}`;
    setText('sel-state', st);
    setText('sel-group', sim.ecology() ? `${inf?.group || 1} of its species within 25 m` : 'not modelled (hunting and groups off)');
    const n = $('note'); if (n && n.textContent !== noteText) n.textContent = noteText;
  }
  function select(id) {
    if (id && id === selectedId) return; // same animal: keep the threat picker and note as they are
    if (followingId() && followingId() !== id) setFollow(null); // following stays with the animal it was started on
    selectedId = id;
    noteText = '';
    pickedThreat = null;
    riskAt = -Infinity;
    renderer.select?.(id);
    view3d?.setSelected?.(id);
    const a = id && animalOf(id);
    if (a && dim === '3d') view3d?.focus?.(a.x, a.y, curMpp()); // once, on selection; keeps the current 3-D zoom
    renderPanel();
    syncZoom();
  }
  function fire(id, alarmOnly, chosenThreat) {
    const a = animalOf(id); if (!a || a.dead || a.taken) return; // a caught animal is off the map and cannot call
    const sp = SPECIES_BY_ID[a.speciesId];
    const dc = defaultCall(sp.id);
    if (alarmOnly || (dc && dc.type === CallType.ALARM)) {
      const c = alarmCall(sp.id);
      if (!c) { noteText = `${sp.name} has no alarm call in this model.`; updatePanel(); return; }
      const threat = resolveThreat(chosenThreat || ($('threat') && $('threat').value), pickedThreat, sim.defaultThreat(sp.id));
      sim.emitAlarm(id, threat);
      noteText = `Alarm about ${SPECIES_BY_ID[threat].name.toLowerCase()} fired.`;
    } else if (dc) {
      sim.emitCall(id);
      noteText = `${dc.type.toLowerCase()} call fired.`;
    } else {
      noteText = `${sp.name} has no calls in this model.`;
    }
    updatePanel();
  }

  // Click vs drag on the map, and the same on the 3-D view (primary button only; a plain click inspects, Shift/Alt fire)
  let down = null;
  function clickAnimal(e, id) {
    if (!id) return;
    // A plain click only selects (inspect / follow without disturbing the scene). Firing needs an explicit
    // modifier: Alt/Option-click fires the default call, Shift-click fires an alarm.
    const chosen = e.shiftKey && $('threat') ? $('threat').value : null; // read before select() re-renders the picker
    select(id);
    if (e.shiftKey || e.altKey) fire(id, e.shiftKey, chosen);
  }
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  /** River: Shift-click on water releases a cue puff (2 cm2 of bluntnose minnow skin cue); Alt/Option-click releases a visible dye puff. Returns true when handled. */
  function riverRelease(e, pt) {
    if (!RIVERINE || !(e.shiftKey || e.altKey) || !pt || rivDepthAt(pt.x, pt.y) <= 0) return false;
    if (e.altKey && !e.shiftKey) { sim.riverField().release(pt.x, pt.y, 2, RIV_ID.EMERALD_SHINER, sim.time(), 'dye'); noteText = 'Dye released: watch the current carry it.'; }
    else { sim.releaseCue(pt.x, pt.y, 2, RIV_ID.BLUNTNOSE_MINNOW); noteText = 'Cue puff released (2 cm\u00b2 of minnow skin equivalent).'; }
    updatePanel();
    return true;
  }
  /** Top End: Shift-click on open ground lights a fire there (sim.ignite). Returns true when handled. */
  function topendIgnite(e, pt) {
    if (!PYRIC || !e.shiftKey || !pt || !(Math.abs(pt.x) < 1000 && Math.abs(pt.y) < 1000)) return false;
    const ok = sim.ignite?.(pt.x, pt.y);
    noteText = ok === false ? 'That ground will not burn (creek, track, rock or monsoon forest).' : `Fire lit at ${Math.round(pt.x)}, ${Math.round(pt.y)}.`;
    updatePanel();
    return true;
  }
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > UI.CLICK_SLOP_PX) return;
    const r = canvas.getBoundingClientRect();
    const hit = renderer.pick(e.clientX - r.left, e.clientY - r.top);
    if (!hit && riverRelease(e, renderer.worldAt?.(e.clientX - r.left, e.clientY - r.top))) return;
    if (!hit && topendIgnite(e, renderer.worldAt?.(e.clientX - r.left, e.clientY - r.top))) return;
    clickAnimal(e, hit);
  });
  let down3 = null;
  $('v3').addEventListener('pointerdown', (e) => { down3 = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null; });
  $('v3').addEventListener('pointercancel', () => { down3 = null; });
  $('v3').addEventListener('pointerup', (e) => {
    const d = down3;
    down3 = null;
    if (!d || d.id !== e.pointerId || dim !== '3d' || !view3d?.pick) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) >= UI.CLICK_SLOP_PX) return; // an orbit drag, not a click
    const hit3 = view3d.pick(e.clientX, e.clientY);
    if (!hit3 && riverRelease(e, view3d.waterPoint?.(e.clientX, e.clientY))) return;
    if (!hit3 && topendIgnite(e, view3d.groundPoint?.(e.clientX, e.clientY))) return;
    clickAnimal(e, hit3);
  });
  const onEnter = (e) => {
    if (e.key === 'Enter' && selectedId) { fire(selectedId, e.shiftKey); e.preventDefault(); }
  };
  canvas.addEventListener('keydown', onEnter);
  $('v3').addEventListener('keydown', onEnter); // the 3-D canvas lives inside #v3 (v1.11.1: Enter did nothing in 3-D)

  // ----- interactions log: pool and kill contests (DOM) plus hunts (ecology) -----
  let logSeen = '';
  function renderDom(force) {
    const lg = sim.log(), el = sim.ecoLog();
    const dl = sim.dynamics() ? sim.dynLog() : [];
    const sig = `${sim.state().displacements}|${el.length}|${el.length ? el[el.length - 1].t : 0}|${dl.length}|${dl.length ? dl[dl.length - 1].t : 0}`;
    if (!force && sig === logSeen) return;
    logSeen = sig;
    const ul = $('dom-log');
    const rows = [
      ...lg.map((e) => ({ t: e.t, text: formatDisplacement(e, SPECIES_BY_ID) })),
      ...el.map((e) => ({ t: e.t, text: formatEco(e, SPECIES_BY_ID) })),
      ...dl.map((e) => ({ t: e.t, text: formatDyn(e, SPECIES_BY_ID) })),
    ].sort((x, y) => x.t - y.t);
    if (!rows.length) {
      ul.innerHTML = `<li class="muted">Nothing yet. ${BIOME === 'savanna' ? 'Buffalo, impala and jackals walk to the sand-river pool' : BIOME === 'reef' ? 'Groupers, parrotfish, grunts and barracuda swim to a cleaning station' : PYRIC ? 'Wallabies, wallaroos, dingoes, pigeons, quail and feral cats walk to the creek pools' : ARBOREAL ? 'There are no drinking contests in the forest model (no species walks to water)' : NIVAL ? 'Nobody drinks on the tundra in this model (meltwater is everywhere)' : RIVERINE ? 'Nobody walks to a pool on the river: every animal is at the water' : ARID ? 'No species walks to water in the desert model' : TIDAL ? 'No species walks to water on the tidal flat' : 'Bison, pronghorn and coyote walk to the creek pool'}${ARBOREAL || NIVAL || RIVERINE || ARID || TIDAL ? '' : ' when thirsty (an illustrative rule)'}${sim.ecology() ? ', and predators start hunting within a few minutes' : ''}. Try the ${RIVERINE ? `${esc(scenLabel('pike-weed-edge'))} or ${esc(scenLabel('dye-test'))}` : NIVAL ? `${esc(scenLabel('wolf-muskox'))} or ${esc(scenLabel('lemming-crash'))}` : PYRIC ? `${esc(scenLabel('early-dry-burn'))} or ${esc(scenLabel('late-dry-wildfire'))}` : ARID ? `${esc(scenLabel('snake-at-the-mound'))} or ${esc(scenLabel('squirrel-flags'))}` : TIDAL ? `${esc(scenLabel('tern-run'))} or ${esc(scenLabel('flood-tide'))}` : `${esc(scenLabel('waterhole'))} or ${esc(scenLabel('badger-coyote'))}`} scenarios.</li>`; // 1.23.0: the Top End, desert and mangrove had the plains text
      return;
    }
    ul.innerHTML = rows.slice(-UI.LOG_SHOWN).reverse()
      .map((e) => `<li><span class="muted">${e.t.toFixed(0)} s</span> ${esc(e.text)}</li>`).join('');
  }
  renderDom(true);


  // ----- fear overlays: legend card and the "Mean fear by species" chart -----
  const rampCss = `linear-gradient(90deg, ${[0, FEAR_BANDS.ALERT, FEAR_BANDS.FLEE, 1].map((f) => `rgb(${fearRGB(f).join(',')}) ${f * 100}%`).join(', ')})`;
  {
    const ang = (f) => -Math.PI / 2 + 2 * Math.PI * f, R0 = 20, C = 2 * Math.PI * R0;
    const tick = (f) => { const a = ang(f), c = Math.cos(a), s = Math.sin(a); return `<line x1="${(28 + c * (R0 - 4)).toFixed(1)}" y1="${(28 + s * (R0 - 4)).toFixed(1)}" x2="${(28 + c * (R0 + 4)).toFixed(1)}" y2="${(28 + s * (R0 + 4)).toFixed(1)}" stroke="currentColor" stroke-width="2"/>`; };
    const demoF = 0.45, demoCol = `rgb(${fearRGB(demoF).join(',')})`;
    $('fear-legend').innerHTML = `
      <div class="lg-row">
        <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true" fill="none" role="img">
          <circle cx="28" cy="28" r="${R0}" stroke="${demoCol}" stroke-opacity="0.28" stroke-width="4"/>
          <circle cx="28" cy="28" r="${R0}" stroke="${demoCol}" stroke-width="4" stroke-dasharray="${(C * demoF).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 28 28)"/>
          ${tick(FEAR_BANDS.ALERT)}${tick(FEAR_BANDS.FLEE)}
        </svg>
        <div class="small"><strong>Fear gauge.</strong> The ring fills clockwise from the top with an animal's fear F (0 to 1). Ticks mark the alert level (${FEAR_BANDS.ALERT}) and the flight level (${FEAR_BANDS.FLEE}).</div>
      </div>
      <div class="lg-row"><span class="ramp" style="background:${rampCss}" aria-hidden="true"></span>
        <div class="small">Colour ramp, F from 0 (pale amber) through alert (orange) and flight (red) to 1 (deep red).</div></div>
      <div class="lg-row">
        <svg width="56" height="30" viewBox="0 0 56 30" aria-hidden="true" fill="none"><circle cx="28" cy="15" r="6" stroke="${`rgb(${fearRGB(0.8).join(',')})`}" stroke-width="2"/><circle cx="28" cy="15" r="12" stroke="${`rgb(${fearRGB(0.8).join(',')})`}" stroke-opacity="0.45" stroke-width="1.5"/></svg>
        <div class="small">A pulse spreading outward means F is past the flight level.</div>
      </div>
      <div class="lg-row">
        <svg width="56" height="30" viewBox="0 0 56 30" aria-hidden="true" fill="none"><path d="M4 24 Q28 -2 48 22" stroke="${`rgb(${fearRGB(0.6).join(',')})`}" stroke-width="2.5"/><path d="M52 24 L42 25 L47 17 Z" fill="${`rgb(${fearRGB(0.6).join(',')})`}"/></svg>
        <div class="small">Alarm links: an arc from the animal that called to each animal it alarmed, drawn when the sound arrives and fading over ${LINK.FADE_S} s. A listener that alarms in turn starts the next link, so chains read in order.${UNDERWATER ? ' On the reef a dashed link runs from the drifting smell of a kill to each fish it scared.' : ''} Toggle with &ldquo;Alarm links&rdquo;.</div>
      </div>
      <div class="lg-row">
        <svg width="56" height="30" viewBox="0 0 56 30" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
          <circle cx="8" cy="9" r="5"/><path d="M13 9h8M18 6l3 3-3 3"/>
          <circle cx="36" cy="9" r="5"/><path d="M33 9h6"/>
          <circle cx="8" cy="23" r="5"/><path d="M5.5 25l2.5-4 2.5 4"/>
          <circle cx="36" cy="23" r="5"/><circle cx="36" cy="23" r="1.5" fill="currentColor" stroke="none"/>
        </svg>
        <div class="small">Marker cues on the 2-D map: an arrow is running (fleeing, chasing or displaced), a bar is resting, a caret is alert or on guard, a dot is feeding or drinking, and a faint marker is hidden.</div>
      </div>`;
  }

  const series = createSeries();
  const chartCv = $('fear-chart'), chartLg = $('fear-chart-legend');
  const slots = new Map();
  let chartSig = '';
  // Charts are only drawn while their canvas is on screen and the tab is visible; the series keep sampling regardless.
  // A redraw is owed when the canvas comes back (or when a draw was skipped), so it paints once immediately.
  const chartVisible = new Map(); // canvas -> intersecting
  const chartOwed = new Set();
  const canDraw = (cv) => !document.hidden && chartVisible.get(cv) !== false;
  let chartIO = null;
  if (typeof IntersectionObserver !== 'undefined') {
    chartIO = new IntersectionObserver((es) => { for (const e of es) { chartVisible.set(e.target, e.isIntersecting); if (e.isIntersecting) { chartOwed.add(e.target); drawOwed(); } } });
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) drawOwed(); });
  function drawOwed() {
    if (chartOwed.has(chartCv) && canDraw(chartCv)) { chartOwed.delete(chartCv); drawChart(true); }
    if (chartOwed.has(popCv) && canDraw(popCv) && sim.dynamics()) { chartOwed.delete(popCv); drawPop(true); }
  }
  function drawChart(force) {
    if (!force && !canDraw(chartCv)) { chartOwed.add(chartCv); return; }
    const cs = getComputedStyle(document.documentElement);
    const css = (n, f) => cs.getPropertyValue(n).trim() || f;
    const fg = css('--fg', '#17231f'), muted = css('--muted', '#55655e'), line = css('--line', 'rgba(0,0,0,0.28)'), bg = css('--bg', '#ffffff');
    const palette = paletteFor(css('--panel', bg).startsWith('#') ? css('--panel', bg) : bg);
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, chartCv.clientWidth), h = Math.max(1, chartCv.clientHeight);
    if (chartCv.width !== Math.round(w * dpr) || chartCv.height !== Math.round(h * dpr)) { chartCv.width = Math.round(w * dpr); chartCv.height = Math.round(h * dpr); }
    const g = chartCv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const lines = series.lines(SERIES.MAX_LINES);
    const ids = lines.map((l) => l.id);
    const slotOf = assignColorSlots(slots, ids, palette.length);
    const sig = ids.map((id, i) => id + ':' + palette[slotOf[i]]).join('|');
    if (sig !== chartSig) {
      chartSig = sig;
      chartLg.innerHTML = lines.length ? lines.map((l, i) => `<span class="lgi"><i style="background:${palette[slotOf[i]]}"></i>${esc(shortName(SPECIES_BY_ID[l.id]))}</span>`).join('') : '';
    }
    const L = 30, Rr = 6, T = 6, B = 16, pw = w - L - Rr, ph = h - T - B;
    g.font = '10px system-ui, sans-serif'; g.textBaseline = 'middle';
    if (!lines.length) {
      g.fillStyle = muted; g.textAlign = 'center';
      g.fillText('No fear above zero in the last 5 simulated minutes', w / 2, h / 2);
      return;
    }
    const last = series.last(), tNow = last ? last.t : 0;
    const span = Math.min(SERIES.WINDOW_S, Math.max(30, tNow)), t0 = tNow - span;
    const yMax = chartYMax(Math.max(...lines.map((l) => l.peak)));
    const X = (t) => L + ((t - t0) / span) * pw, Y = (v) => T + ph * (1 - Math.min(1, v / yMax));
    g.lineWidth = 1; g.textAlign = 'right';
    for (const [f, lab] of [[0, '0'], [FEAR_BANDS.ALERT, 'alert'], [FEAR_BANDS.FLEE, 'flight'], [yMax, yMax.toFixed(2)]]) {
      if (f > yMax + 1e-9) continue;
      g.strokeStyle = line; g.setLineDash(f === FEAR_BANDS.ALERT || f === FEAR_BANDS.FLEE ? [3, 3] : []);
      g.beginPath(); g.moveTo(L, Y(f)); g.lineTo(L + pw, Y(f)); g.stroke();
      g.fillStyle = muted; g.fillText(lab, L - 3, Y(f));
    }
    g.setLineDash([]); g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = muted;
    g.fillText(span >= SERIES.WINDOW_S ? '-5 min' : `-${Math.round(span)} s`, L, h - 3);
    g.textAlign = 'right'; g.fillText('now', L + pw, h - 3);
    g.save(); g.beginPath(); g.rect(L, T - 1, pw, ph + 2); g.clip();
    g.lineWidth = 1.75; g.lineJoin = 'round';
    lines.forEach((l, i) => {
      g.strokeStyle = palette[slotOf[i]];
      g.beginPath();
      let started = false;
      for (let k = 0; k < l.t.length; k++) {
        if (l.t[k] < t0) continue;
        const x = X(l.t[k]), y = Y(l.v[k]);
        if (started) g.lineTo(x, y); else { g.moveTo(x, y); started = true; }
      }
      g.stroke();
    });
    g.restore();
    chartCv.setAttribute('aria-label', 'Mean fear by species over the last 5 simulated minutes: ' + lines.map((l) => `${shortName(SPECIES_BY_ID[l.id])} peak ${l.peak.toFixed(2)}`).join(', '));
  }

  // ----- populations chart (dynamics layer) -----
  const popCv = $('pop-chart'), popLg = $('pop-chart-legend');
  const popSlots = new Map();
  let popSig = '';
  function drawPop(force) {
    if ($('pop-card').hidden) return;
    if (!force && !canDraw(popCv)) { chartOwed.add(popCv); return; }
    const cs = getComputedStyle(document.documentElement);
    const css = (n, f) => cs.getPropertyValue(n).trim() || f;
    const muted = css('--muted', '#55655e'), line = css('--line', 'rgba(0,0,0,0.28)');
    const palette = paletteFor(css('--panel', '#ffffff'));
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, popCv.clientWidth), h = Math.max(1, popCv.clientHeight);
    if (popCv.width !== Math.round(w * dpr) || popCv.height !== Math.round(h * dpr)) { popCv.width = Math.round(w * dpr); popCv.height = Math.round(h * dpr); }
    const g = popCv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const lines = popLines(sim.populations());
    const slotOf = assignColorSlots(popSlots, lines.map((l) => l.id), palette.length);
    const sig = lines.map((l, i) => l.id + ':' + palette[slotOf[i]]).join('|');
    if (sig !== popSig) {
      popSig = sig;
      popLg.innerHTML = lines.map((l, i) => `<span class="lgi"><i style="background:${palette[slotOf[i]]}"></i>${esc(shortName(SPECIES_BY_ID[l.id]))}</span>`).join('');
    }
    g.font = '10px system-ui, sans-serif'; g.textBaseline = 'middle';
    if (!lines.length) { g.fillStyle = muted; g.textAlign = 'center'; g.fillText('No head-count has changed yet', w / 2, h / 2); return; }
    let lo = 1, hi = 1;
    for (const l of lines) for (const v of l.v) { if (v < lo) lo = v; if (v > hi) hi = v; }
    lo = Math.max(0, lo - 0.05); hi += 0.05;
    const L = 30, Rr = 6, T = 6, B = 16, pw = w - L - Rr, ph = h - T - B;
    const t0 = lines[0].t[0], t1 = Math.max(lines[0].t[lines[0].t.length - 1], t0 + 1);
    const X = (t) => L + ((t - t0) / (t1 - t0)) * pw, Y = (v) => T + ph * (1 - (v - lo) / (hi - lo));
    g.textAlign = 'right'; g.lineWidth = 1;
    for (const [v, lab] of [[1, '1.0'], [lo, lo.toFixed(2)], [hi, hi.toFixed(2)]]) {
      g.strokeStyle = line; g.setLineDash(v === 1 ? [3, 3] : []);
      g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(L + pw, Y(v)); g.stroke();
      g.fillStyle = muted; g.fillText(lab, L - 3, Y(v));
    }
    g.setLineDash([]); g.textBaseline = 'alphabetic'; g.fillStyle = muted;
    g.textAlign = 'left'; g.fillText(`${Math.round(t0)} s`, L, h - 3); g.textAlign = 'right'; g.fillText(`${Math.round(t1)} s`, L + pw, h - 3);
    g.lineWidth = 1.75; g.lineJoin = 'round';
    lines.forEach((l, i) => {
      g.strokeStyle = palette[slotOf[i]]; g.beginPath();
      l.t.forEach((t, k) => { if (k) g.lineTo(X(t), Y(l.v[k])); else g.moveTo(X(t), Y(l.v[k])); });
      g.stroke();
    });
    popCv.setAttribute('aria-label', 'Population relative to the start: ' + lines.map((l) => `${shortName(SPECIES_BY_ID[l.id])} now ${l.v[l.v.length - 1].toFixed(2)}`).join(', '));
  }
  chartIO?.observe(chartCv); chartIO?.observe(popCv);
  function updateVegLine() {
    if ($('pop-card').hidden) return;
    const vs = sim.vegSummary();
    const f = (x) => (x && x.mean !== null && x.mean !== undefined ? x.mean.toFixed(2) : 'n/a');
    setText('veg-line', `Grass in feared areas vs elsewhere: ${f(vs.high)} vs ${f(vs.low)} (1 = full; cells a grazer has used, fear at least ${vs.threshold}).`);
  }
  // A followed or selected animal that died or was caught (taken: off the map until it returns) leaves follow and selection.
  function dropDead() {
    const fid = followingId();
    if (fid) { const a = animalOf(fid); if (!a || a.dead || a.taken) setFollow(null); }
    if (selectedId) { const a = animalOf(selectedId); if (a && (a.dead || a.taken)) select(null); }
  }

  // ----- main loop -----
  /** Amazon readout (src/amazon/hooks.js stats): who spotted the hawk, who relayed, playback results, the soundscape, flock status. */
  const CLS = { 'small-canopy': 'small canopy', 'small-understory': 'small understory', 'large-canopy': 'large canopy', 'large-understory': 'large understory' };
  const amzName = (id) => esc(shortName(SPECIES_BY_ID[id] || { name: id }));
  function amazonPanel(a) {
    if (!a) return '';
    const det = Object.entries(a.detectedBy).map(([k, v]) => `${amzName(k)} ${v}`).join(', ') || 'none yet';
    const rel = Object.entries(a.relaysBy).map(([k, v]) => `${amzName(k)} ${v}`).join(', ') || 'none yet';
    const pb = a.playbacks.slice(-2).map((p) => `${p.kind === 'bird-alarm' ? 'antshrike alarm' : 'piha control'}: tamarins moved ${p.movedM.toFixed(0)} m in 60 s`).join(' · ') || 'run a playback scenario';
    const snd = Object.entries(a.soundscape).map(([k, v]) => `${CLS[k]} ${v}`).join(', ');
    const fl = a.flocks.map((f) => `${esc(f.id)} (${f.habitat === 'floodplain' ? 'floodplain' : 'terra firme'}): ${f.sentinel ? 'sentinel present' : '<strong>no sentinel</strong>'}, ${f.away} away`).join('; ');
    const fd = sim.food?.();
    const food = fd ? `Arthropod food: ${fd.mean(sim.time()).toFixed(2)} of full on average · patches flocks gave up early: ${a.giveUps ?? 0}<br>` : '';
    const d = a.depth, nm = (o) => Object.entries(o).map(([k, v]) => `${amzName(k)} ${v}`).join(', ') || 'none yet';
    const depth = d ? `<strong>Alarms by class</strong> (${d.classesOn ? 'classes on' : 'classes off: one generic alarm'}) · aerial ${d.alarms.aerial}, terrestrial ${d.alarms.terrestrial}, snake ${d.alarms.snake}, generic ${d.alarms.generic} · responses right for the threat ${d.responses.correct}, wrong ${d.responses.wrong}<br>`
      + `<strong>Mobs</strong> · ${d.mobs.started} animals have mobbed (${d.mobs.now} now), finds ${d.mobs.finds} · <strong>Swarm followers</strong> · ${d.swarm.near} of ${d.swarm.followers} within 25 m of the front${d.swarm.meanDistM != null ? `, mean ${d.swarm.meanDistM.toFixed(0)} m` : ''}<br>`
      + `<strong>False alarms</strong> (${d.falseOn ? 'on' : 'off'}) · given ${d.falseAlarms.given} (${nm(d.falseAlarms.by)}), heard ${d.falseAlarms.heard}, trust now ${Object.entries(d.falseAlarms.trust).map(([k, v]) => `${amzName(k)} ${v.toFixed(2)}`).join(', ') || 'n/a'}<br>` : '';
    return `${depth}<strong>Alarm network</strong> · hawk spotted by: ${det} · relays: ${rel}<br>Playbacks: ${pb}<br>Free to call now: ${snd} (small canopy birds fall silent after an alarm)<br>Flocks: ${fl}<br>${food}<span class="tag">directions from RESEARCH §16; numbers illustrative</span>`;
  }

  /** Arctic readout (src/arctic/adapter.js stats, ecoLog snow kills): the melt, who is under the snow, the snow hunters' attempts and kills, lemming deaths by hunter and how. */
  const pct = (v) => `${Math.round(v * 100)}%`;
  const rate = (att, ok) => `${att} / ${ok}`;
  function arcticPanel(a) {
    if (!a) return '';
    const ph = $('arc-phase'); if (ph) ph.checked = sim.lemmingPhase() === 'crash'; // a scenario may change the phase: keep the toggle in step
    const bar = `<span class="arc-bar" role="img" aria-label="melt ${pct(a.melt)}"><i style="width:${pct(a.melt)}"></i></span>`;
    const byWho = {}, byHow = { plunge: 0, dig: 0, ermine: 0, surface: 0 };
    for (const e of sim.ecoLog()) {
      if (e.kind !== 'kill' || !SUBNIVEAN.includes(e.prey)) continue;
      const who = shortName(SPECIES_BY_ID[e.predator] || { name: e.predator });
      byWho[who] = (byWho[who] || 0) + 1;
      byHow[e.how && e.how in byHow ? e.how : 'surface']++;
    }
    const snowKills = byHow.plunge + byHow.dig + byHow.ermine;
    const who = Object.entries(byWho).map(([k, v]) => `${esc(k)} ${v}`).join(', ') || 'none yet';
    return `<strong>Snow</strong> · melt ${pct(a.melt)} ${bar} · lemmings under the snow <strong>${a.under}</strong>, exposed <strong>${a.exposed}</strong> · migrants still away ${a.away}<br>`
      + `<strong>Snow hunters</strong> (attempts / kills) · fox plunges ${rate(a.plunges, a.plungeKills)}, digs ${rate(a.digs, a.digKills)} · ermine strikes ${rate(a.ermineAttacks, a.ermineKills)} · tracking now ${a.tracking}<br>`
      + `<strong>Lemming kills</strong> · by hunter: ${who} · by how: under the snow ${snowKills} (plunge ${byHow.plunge}, dig ${byHow.dig}, ermine ${byHow.ermine}), surface ${byHow.surface}<br>`
      + depthLines(a.depth)
      + `<span class="tag">directions from RESEARCH §17; numbers illustrative</span>`;
  }
  /** River feature readouts (src/river/wire.js stats): tows and flushes, learned pairs, school alarms by neighbours against by cue, drift, piracy, basking, clock and turbidity. */
  function riverFeatureLines(r) {
    if (!r.tows) return '';
    const nm = (id) => esc(shortName(SPECIES_BY_ID[id] || { name: id }));
    const fl = Object.entries(r.tows.flushes).map(([k, v]) => `${nm(k)} ${v}`).join(', ') || 'none';
    const schoolCue = r.school ? Object.entries(r.bySpecies).filter(([k]) => ['emerald-shiner', 'spotfin-shiner', 'bluntnose-minnow', 'gizzard-shad'].includes(k)).reduce((u, [, v]) => u + v, 0) : 0;
    return `<strong>Tows</strong> · passed <strong>${r.tows.passed}</strong>${r.tows.active ? ` (${r.tows.active} in the reach now)` : ''} · flushes <strong>${r.tows.flushTotal}</strong> (${fl})<br>`
      + `<strong>Learning</strong> · pairings <strong>${r.learning.pairings}</strong> across ${r.learning.associations} learned cue-pairs (per fish; mean strength ${r.learning.meanStrength.toFixed(2)})<br>`
      + `<strong>School alarms</strong> · by neighbours (social facilitation) <strong>${r.school.social}</strong>, by cue <strong>${schoolCue}</strong> · visual detections of hunters <strong>${r.visual.total}</strong><br>`
      + `<strong>Drift food</strong> · mean density <strong>${r.driftStats.mean.toFixed(2)}</strong> items per cell, eaten ${r.driftStats.eaten.toFixed(1)}<br>`
      + `<strong>Piracy</strong> · eagle chases <strong>${r.piracy.chases}</strong>, steals <strong>${r.piracy.steals}</strong>, escapes ${r.piracy.escapes}${r.piracy.carrying ? ` · ${r.piracy.carrying} carrying a fish` : ''}<br>`
      + `<strong>Turtles</strong> · basking <strong>${r.basking.basking}</strong> of ${r.basking.total}, drops ${r.basking.drops} (${r.basking.cascadeDrops} in cascades), slaps heard ${r.basking.slaps}<br>`
      + `<strong>Clock</strong> · ${clock(r.hour)} (${r.phase}) · turbidity <strong>${r.ntu} NTU</strong>${r.pulse ? ' · <em>flood pulse running</em>' : ''}<br>`;
  }
  /** River readout (src/river/hooks.js stats): the cue released, alarms downstream against upstream of each release, active puffs, and predators drawn to the cue. */
  function riverPanel(r) {
    if (!r) return '';
    const nm = (id) => esc(shortName(SPECIES_BY_ID[id] || { name: id }));
    const tot = r.down + r.up, share = tot ? Math.round((100 * r.down) / tot) : null;
    const who = Object.entries(r.bySpecies).map(([k, v]) => `${nm(k)} ${v}`).join(', ') || 'none yet';
    const recent = r.releases.slice(-4).reverse().map((q) => `${esc(q.habitat)} (${q.active ? 'still active' : 'spent'}, above threshold ${Math.round(q.aboveS)} s)`).join(' · ') || 'none yet';
    return `<strong>Cue</strong> · river stage <strong>${r.stage.toFixed(1)}\u00d7</strong> · releases <strong>${r.released}</strong> (${r.killReleases} at kills) · puffs drifting <strong>${r.puffs}</strong>${r.learned ? ' · <em>learned recognition on (hypothesis)</em>' : ''}${r.turbidChem ? ' · <em>turbid cue weighting on (hypothesis)</em>' : ''}<br>`
      + `<strong>Alarms</strong> · downstream of the release <strong>${r.down}</strong>, upstream <strong>${r.up}</strong>${share === null ? '' : ` (${share}% downstream)`} · by species: ${who}<br>`
      + `<strong>Predators drawn to the cue</strong> · tracking now ${r.tracking}, followed to a release ${r.attracted}, arrived at a release site <strong>${r.arrivals}</strong> · beaver slaps heard by fish ${r.slap}<br>`
      + `<strong>Recent releases</strong> · ${recent}<br>`
      + riverFeatureLines(r)
      + `<span class="tag">directions from RESEARCH §18; numbers illustrative</span>`;
  }
  /** Mangrove readout (sim.mangrove(), MANGROVE-PLAN §5.7 and §8b): tide height and phase, exposed fraction, escapes by stage, responses to harmless vs dangerous flyers, habituation, copied escapes, captures by guild and phase. */
  function mangrovePanel(m) {
    if (!m || !m.stats) return '<span class="muted">The mangrove readout appears once the simulation reports it.</span>';
    const st = m.stats, f = (v, n = 2) => (Number.isFinite(v) ? v.toFixed(n) : 'n/a'), c = (v) => (Number.isFinite(v) ? v : 0);
    const pct = (a, b) => (b > 0 ? ` (${Math.round((100 * a) / b)}%)` : '');
    const sc = st.stageCounts || {}, live = mgStageCounts(m), cap = st.captures || {};
    const perPass = (r, n) => (n > 0 ? ` (${(r / n).toFixed(1)} each)` : '');
    const dangPass = c(st.passes) - c(st.passesHarmless), dangResp = c(st.responses) - c(st.responsesHarmless);
    const hab = (m.crabs || []).map((q) => q.habit).filter(Number.isFinite), habMean = hab.length ? hab.reduce((p, q) => p + q, 0) / hab.length : NaN;
    const th = m.toggles || {};
    return `<strong>Tide</strong> · ${f(m.tideM)} m above LAT, <strong>${esc(m.phase || 'n/a')}</strong> · ${Number.isFinite(m.exposed) ? Math.round(100 * m.exposed) : 'n/a'}% of the frame exposed · spring-neap ${f(m.spring)} · tide hour ${f(m.hour, 1)}<br>`
      + `<strong>Escapes by stage</strong> (total) · froze ${c(sc.freeze)}, ran home ${c(sc.home)}, stopped at the burrow mouth ${c(sc.mouth)}, went down ${c(sc.down)} · now: ${live.freeze} frozen, ${live.home} running, ${live.mouth} at the mouth, ${live.down} down<br>`
      + `<strong>Responses to overhead flyers</strong> · crab responses per pass · harmless (pelican, kite, sea eagle) ${c(st.responsesHarmless)} over ${c(st.passesHarmless)} passes${perPass(c(st.responsesHarmless), c(st.passesHarmless))} · dangerous (tern, kingfisher) ${dangResp} over ${dangPass} passes${perPass(dangResp, dangPass)}<br>`
      + `<strong>Habituation</strong> · mean level ${f(habMean)} (0 none, 1 full) · <strong>Copied escapes</strong> ${c(st.copied)}<br>`
      + `<strong>Captures</strong> · by guild: birds ${c(cap.bird)}, fish and mud crabs ${c(cap.fish)}, edge hunters ${c(cap.edge)} · by phase: low tide ${c(st.capturesLow)}, high tide ${c(st.capturesHigh)}<br>`
      + `<strong>Hypotheses</strong> · distance-aware ${th.distanceAware ? 'on' : 'off'} · habituation ${th.habituation === false ? 'off' : 'on'} · copying ${th.copying === false ? 'off' : 'on'}<br>`
      + '<span class="tag">directions from RESEARCH §20; numbers illustrative</span>';
  }
  /** Top End readout (sim.topend().stats, TOPEND-PLAN §8b): area burnt, foragers at the front, hawk kills, kills on burnt against unburnt ground, and cat time on the scar. */
  function topendPanel(t) {
    if (!t || !t.stats) return '<span class="muted">The Top End readout appears once the simulation reports it.</span>';
    const r = teReadout(t), f = (v, n = 1) => (Number.isFinite(v) ? v.toFixed(n) : 'n/a'), pct = (v) => (Number.isFinite(v) ? `${Math.round(100 * v)}%` : 'n/a');
    const sp = TE_SPREAD[t.season];
    const mins = (s) => `${f(s / 60)} min`;
    return `<strong>Fire</strong> \u00b7 ${esc(t.season === TE_SEASON.LATE_DRY ? 'late dry season (hot, fast, complete)' : 'early dry season (cool, patchy)')}${sp ? ` \u00b7 head ${sp.headMs} m/s, flames ${sp.flameM} m` : ''} \u00b7 burning cells ${r.burningCells} \u00b7 <strong>area burnt ${f(r.areaBurntHa)} ha</strong> (${pct(teShare(r.areaBurntHa))} of the frame) \u00b7 spot fires ${r.spotFires}<br>`
      + `<strong>Fire foragers</strong> \u00b7 at the front now <strong>${r.foragersAtFront}</strong> \u00b7 hawking attempts on flushed prey ${r.hawks} \u00b7 <strong>hawk kills ${r.hawkKills}</strong> \u00b7 flushed ${r.flushed}<br>`
      + `<strong>Kills by ground</strong> \u00b7 burnt <strong>${r.killsBurnt}</strong>, unburnt <strong>${r.killsUnburnt}</strong> (${pct(r.killsBurntShare)} on burnt ground)<br>`
      + `<strong>Feral cats</strong> \u00b7 time on the scar ${mins(r.catScarS)}, on unburnt ground ${mins(r.catUnburntS)} (${pct(r.catScarShare)} on the scar) \u00b7 <strong>Grazers</strong> on green pick ${mins(r.grazerScarS)}, unburnt ${mins(r.grazerUnburntS)}<br>`
      + `<strong>Toggles</strong> \u00b7 firehawks ${t.toggles?.firehawks ? 'on' : 'off'} \u00b7 dingoes ${t.toggles?.dingoes === false ? 'off' : 'on'} \u00b7 wind to ${f(t.wind?.dirDeg, 0)}\u00b0 at ${f(t.wind?.speedMs)} m/s \u00b7 Shift-click the ground to light a fire<br>`
      + '<span class="tag">directions from RESEARCH \u00a722; numbers illustrative</span>';
  }
  /** Desert readout (sim.desert().stats, DESERT-PLAN §8b): snakes found, abandoned and approached, strikes, escapes and kills, drums heard, GUD in the open and under bush, the clock and the moon. */
  function desertPanel(d) {
    if (!d || !d.stats) return '<span class="muted">The desert readout appears once the simulation reports it.</span>';
    const st = d.stats, f = (v, n = 2) => (Number.isFinite(v) ? v.toFixed(n) : 'n/a');
    const gapTxt = Number.isFinite(st.gudOpen) && Number.isFinite(st.gudBush) ? ` · open minus bush <strong>${f(st.gudOpen - st.gudBush)}</strong> g` : '';
    return `<strong>Snakes</strong> · found by prey <strong>${st.found ?? 0}</strong>, abandoned the ambush <strong>${st.abandoned ?? 0}</strong>, approached a drum <strong>${st.approached ?? 0}</strong><br>`
      + `<strong>Strikes</strong> · ${st.strikes ?? 0} · escapes <strong>${st.escapes ?? 0}</strong> · kills <strong>${st.kills ?? 0}</strong> · <strong>Drums</strong> heard in burrows ${st.drumsHeard ?? 0}<br>`
      + `<strong>Giving-up density</strong> (seed left, g) · open <strong>${f(st.gudOpen)}</strong>, under bush <strong>${f(st.gudBush)}</strong>${gapTxt}<br>`
      + `<strong>Clock</strong> · ${Number.isFinite(d.hour) ? clock(d.hour) : 'n/a'} · moon phase ${f(d.moon)} (light ${f(d.light)}) · moon effect ${d.moonEffect ? 'on' : 'off'} · infrared ${d.irSignal ? 'on' : 'off'}<br>`
      + '<span class="tag">directions from RESEARCH §19; numbers illustrative</span>';
  }
  /** Depth-pass readout (src/arctic/depth.js stats): eggs lost by predator, nests active, caches, the muskox herd and raptor surface kills. */
  function depthLines(d) {
    if (!d) return '';
    const nm = (id) => esc(shortName(SPECIES_BY_ID[id] || { name: id }));
    const list = (o) => Object.entries(o).map(([k, v]) => `${nm(k)} ${v}`).join(', ') || 'none yet';
    const h = d.herd, c = d.caches;
    return `<strong>Lemming phase</strong> · ${d.phase} · <strong>Nests</strong> · ${d.nestsActive} of ${d.nestsTotal} still have eggs · eggs lost ${d.eggsLostTotal} (${list(d.eggsLost)}) · plover displays that drew a predator off ${d.distracted}<br>`
      + `<strong>Caches</strong> · made ${c.made}, raided by ravens ${c.raided}, recovered by the fox ${c.recovered}, fox charges ${c.charges} · gull dives ${d.mobs}<br>`
      + `<strong>Muskox herd</strong> · ${h.state} · rings formed ${h.ringsFormed}, wolves gave up ${h.giveUps}, calves lost ${h.calvesLost} · <strong>Raptor surface kills</strong> · ${list(d.raptorKills)}<br>`;
  }

  let last = performance.now(), panelAcc = 0;
  // Reef clock readout and the pressed time-of-day button
  /** River features block: the clock readout, the pressed time-of-day button, and the stage slider while a flood pulse moves it. */
  function syncRivFeatures() {
    if (!RIVERINE) return;
    const r = sim.river();
    if (!r) return;
    setPressed(['riv-day', 'riv-dusk', 'riv-night'], r.phase === 'night' ? 'riv-night' : r.phase === 'dusk' ? 'riv-dusk' : r.phase === 'day' ? 'riv-day' : null);
    $('riv-clock').textContent = `${clock(r.hour)} (${r.phase})`;
    if (r.pulse) { $('riv-stage').value = String(sim.riverStage()); $('riv-stagev').textContent = `${sim.riverStage().toFixed(1)}\u00d7`; }
  }
  function syncTod() {
    if (!UNDERWATER) return;
    const ph = sim.phase();
    setPressed(['tod-day', 'tod-dusk', 'tod-night'], ph === 'night' ? 'tod-night' : ph === 'dusk' ? 'tod-dusk' : ph === 'day' ? 'tod-day' : null);
  }
  /** Plains/savanna clock controls (UI-5): show the hour buttons and the "now HH:MM" readout only while the clock is on; runs at the panel cadence. */
  function syncClockTod() {
    if ((BIOME !== 'plains' && BIOME !== 'savanna') || !$('clock-tod')) return;
    const c = sim.clock();
    const on = !!(c && c.on);
    if ($('clock-tod').hidden === on) $('clock-tod').hidden = !on;
    if (on) setText('clock-now', `now ${clock(c.hour)} (${c.phase})`);
  }
  const clock = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
  function frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (!paused) for (let i = 0; i < speed; i++) { sim.step(dt); series.sample(sim.time(), sources.getAnimals, sources.getFear); } // 4x = 4 sub-steps
    panelAcc += dt;
    if (panelAcc >= 1 / UI.PANEL_HZ) {
      panelAcc = 0;
      updatePanel();
      syncTod();
      syncClockTod();
      syncRivFeatures();
      renderDom(false);
      drawChart();
      dropDead(); // kills happen with hunting on even when ecosystem dynamics are off
      if (sim.dynamics()) { drawPop(); updateVegLine(); }
      const st = sim.state();
      setText('status', `t = ${st.t.toFixed(1)} s · ${st.scenario ? scenLabel(st.scenario) : 'free run'} · ${sim.calls().length} calls ${UNDERWATER ? 'in the water' : 'in the air'}${UNDERWATER ? ` · reef time ${clock(sim.hour())} (${sim.phase()})` : ''}${st.ecology ? ` · ${st.kills} caught so far` : ''}`);
      if (ARBOREAL) setHTML('amz-panel', amazonPanel(sim.amazon()));
      if (RIVERINE) setHTML('riv-panel', riverPanel(sim.river()));
      if (BIOME === 'savanna') { const d = sim.duties(); setText('sav-duty', sim.ecology() ? `Sentinels on duty: ${d.guards} · mobbing now: ${d.mobbing} · mobs so far: ${d.mobs}` : 'Sentinels and mobbing: turn ecology on'); } // SCN-6 (PS 8): the TRAITS sentinel and mob rules
      if (BIOME === 'savanna') { const w = sim.savannaWaterhole(); setText('sav-risk-out', w ? `· on: ${w.deferred} waits before drinking, ${w.slowedDrinks} shortened drinks, ${w.waiting} waiting now` : ''); } // v1.18 QA F6
      if (UNDERWATER) { const c = sim.confusion(); setText('reef-confuse-out', c && c.enabled ? `· on: ${c.abstained} of ${c.considered} attacks on schooling fish held off` : ''); }
      if (UNDERWATER && SCENE.lionfish) { const L = lionReadout(sim.ecoLog(), sim.animals(), sim.state().t); setText('reef-lionfish-out', `· on: ${L.lions} lionfish, ${L.kills} small fish taken (${Math.round(L.share * 100)}% of all small-fish kills)${lionWitness ? `, ${Math.round(100 * lionWitness.shareNaive(sim.animals()))}% of prey still naive` : ''}`); }
      if (TIDAL) { const mm = sim.mangrove?.(); setHTML('mg-panel', mangrovePanel(mm)); if (mm && Number.isFinite(mm.hour)) { const hh = ((mm.hour % MG_TIDE.PERIOD_H) + MG_TIDE.PERIOD_H) % MG_TIDE.PERIOD_H; setText('mg-hourv', `${hh.toFixed(1)} h`); if (document.activeElement !== $('mg-hour')) $('mg-hour').value = String(hh.toFixed(1)); } }
      if (PYRIC) setHTML('te-panel', topendPanel(sim.topend?.()));
      if (ARID) { const dd = sim.desert?.(); setHTML('des-panel', desertPanel(dd)); if (dd && Number.isFinite(dd.hour)) setText('des-hour', `hour ${clock(dd.hour)}`); }
      if (NIVAL) { const st = sim.arctic(); setHTML('arc-panel', arcticPanel(st)); if (st) setText('arc-dir-out', `plunges in the favoured direction: ${st.aligned[0] ? `${st.aligned[1]} of ${st.aligned[0]}` : 'none yet'} · other directions: ${st.other[0] ? `${st.other[1]} of ${st.other[0]}` : 'none yet'} (successes of attempts)`); }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  renderPanel();

  function stepSim(seconds, dt = 0.1) {
    let left = seconds;
    while (left > 1e-9) { const h = Math.min(dt, left); sim.step(h); left -= h; }
  }
  // Scene link: look and product first, then the scenario, the fast-forward, the selection, the view and the pause.
  (function applyScene() {
    if (SCENE.mode) setMode(SCENE.mode);
    if (SCENE.look) setLook(SCENE.look);
    if (SCENE.scenario) { scen.value = SCENE.scenario; run(SCENE.scenario); }
    if (SCENE.t) { stepSim(SCENE.t); view3d?.redraw?.(); renderDom(true); }
    if (SCENE.sel) {
      const a = sim.animals().find((q) => q.speciesId === SCENE.sel && !sim.info(q.id)?.taken) || sim.animals().find((q) => q.id === SCENE.sel);
      if (a) { select(a.id); if (SCENE.follow) setFollow(a.id); else renderer.flyTo(a.x, a.y, 0.5); }
    }
    if (SCENE.view === '3d') set2d3d('3d');
    if (SCENE.paused && !paused) $('playpause').click();
  })();
  window.__gpf = {
    sim, renderer, stepSim, select, goto, set2d3d, setMode, setLook,
    get view3d() { return view3d; },
    runScenario: (n) => run(n),
  };
}
