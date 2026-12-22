// Upper Mississippi biome: the sim hooks (docs/RIVER-PLAN.md §5, §6). sim.js calls these only when biome.js RIVERINE is true, like src/amazon/hooks.js
// and src/arctic/adapter.js. This file owns:
//  - the cue plume (plume.js) driven by the flow field (flow.js) over the terrain's depth, with the river-stage factor from a sim setter;
//  - the cue channel: once per CUE_STEP_S every cue receiver reads the plume where it stands, split by the species that sent it, weighted by
//    tables.js cueR(receiver, sender, learned), turned into a graded response (plume.js response) that raises the fish's fear, and recorded
//    as an alarm event (time, place, upstream or downstream of the release point along the flow) for the stats readout;
//  - cue-attracted predators (tables.js CUE_ATTRACT: pike, bass, walleye): a calm predator that smells the cue above threshold tracks it to the
//    release point of the puff that smells strongest, and the arrival is counted. THE TRACKING RULE IS THE MODEL'S DESIGN: the direction (fish
//    predators are drawn to the cue) is cited (Mathis 1995; Wisenden & Thiel 2002, RESEARCH §18.2), the way they find the source is not. Following
//    the streak upstream (against the local flow, toward higher concentration) ends at the source, and a puff-based plume has no continuous
//    streak to follow, so the predator is given the release point of the strongest puff it can smell (it keeps it for LOSE_S after the last whiff);
//  - releases of cue at every kill of a cue bearer (sim onKill) and from the interactive/scenario releaseCue;
//  - the medium logic (ids.js MEDIUM_OF + canBeAt): blocked(), the cached look-ahead test, the height (alt) invariants and the reach rules for
//    birds that hunt fish from above.
// Everything is deterministic (no Math.random); the plume has its own seeded stream. Every value is illustrative unless noted.
import { mulberry32 } from '../contracts.js';
import { Medium, MEDIUM_OF, ID, LAYOUT, Habitat, SLAP_WATER_M, SWIM_FRAC, CUE_RECEIVERS, CUE_ATTRACTED, FISH_MIN_DEPTH_M, WADE_DEPTH_M, canBeAt } from './ids.js';
import { velocity } from './flow.js';
import { createPlume, response, THRESHOLD_CM2_PER_M3 } from './plume.js';
import { CUE_ATTRACT, CUE_RELEASE_CM2, cueR } from './tables.js';
import { sample as terrainSample } from './terrain.js';
import { createFeatures, WIRE } from './wire.js';
import { chemicalGain } from './vision.js';

/** Hypothesis switches, all default OFF (the baseline is unchanged with them off). `turbidChem` (1.18 A04): a fish's response to an alarm cue scales with
 *  vision.js chemicalGain(turbidity), so turbid water (less visual information) makes the chemical channel count for more. Instances start from these values
 *  (a test sets one before createSim); hooks.setTurbidChem changes a live sim. */
export const HYPOTHESIS = { turbidChem: false };

export const HOOK = Object.freeze({
  CUE_STEP_S: 1, // illustrative: the plume and every receiver are stepped this often
  FEAR_GAIN: 1, // illustrative: a fish's fear is raised to at least GAIN x response (0..1)
  ALARM_R: 0.1, // illustrative: a response at or above this counts as an alarm event (about 1.3 x the threshold concentration)
  ATTRACT_SPEED_FRAC: 0.5, // illustrative: an attracted predator swims at this fraction of its flee (burst) speed
  ARRIVE_M: 6, // illustrative: a predator within this of the release point has arrived
  LOSE_S: 45, // illustrative: a tracking predator gives up this long after its last whiff
  STAGE_MIN: 0.5, STAGE_MAX: 2, // RIVER-PLAN §5 item 9
  // An alarmed fish in moving water shelters DOWNSTREAM of the cue source, where the current keeps bringing it news of the risk; in still water
  // it takes the nearest shelter. Wisenden et al. 2010 (Anim Behav 79:1101, full text): in a 4.61 cm/s fluvarium zebrafish "preferred to seek
  // shelter downstream, but not upstream, of the cue source", with no flow they used the shelter nearest the source; in Mississippi-headwater
  // and La Salle River sites (mean current 29.1 cm/s) cyprinids vacated the area upstream of the release, not the area downstream, and the
  // up/down difference was gone by the end of the second minute.
  SHELTER_MEMORY_S: 120, // Wisenden 2010 field: the upstream/downstream difference no longer differed by the end of minute 2
  SHELTER_FLOW_MIN: 0.02, // illustrative within (0, 0.046] m/s: 0 flow gave nearest-shelter use, 4.61 cm/s gave downstream use (Wisenden 2010 lab)
  SHELTER_EXTRA_M: 30, // illustrative: a fish goes at most this much farther than its nearest shelter to get downstream of the source
  GAR_REACH_M: 12, // illustrative: about 80% of what a gar can stalk in a 60 s search at 0.28 m/s (sim.js STALK_FRAC x travel speed)
  GAR_SURFACE_M: 1, // illustrative: a gar takes fish within this of the surface
  HERON_REACH_M: 1.2, // illustrative: how far from where it stands a heron can stab (inside the wader strike range, 1.5 m)
  SURFACE_REACH_M: 0.8, // illustrative: a bird takes a fish only when it swims within this of the surface
  SKY_SIGHT_M: 30, // illustrative: a fish sees a bird over the water only this close (and near the surface)
  FLY_MARGIN_M: 3, // illustrative: above this over the local ground or water an animal counts as in the air (sim.js airborne)
  RELEASE_JITTER_M: 0, // reserved
  EVENTS_MAX: 300, // bound on the alarm-event ring
  KEYS_MAX: 60000, // bound on the (fish, release) memo
  RELEASE_MIN_CM2: 1e-3,
});

// ---------- medium logic (pure; ids.js contract) ----------

/** True when `a` may not be at (x, y): fish need water at least ids.js FISH_MIN_DEPTH_M deep, the heron no deeper than WADE_DEPTH_M; fliers and amphibious animals are never blocked. */
export function blocked(a, x, y, sampleFn = terrainSample) {
  const med = MEDIUM_OF[a.speciesId];
  if (med === undefined || med === Medium.AIR || med === Medium.AMPHIBIOUS) return false;
  return !canBeAt(med, sampleFn(x, y).depth + 1e-6); // 1e-6: the wing-dam crest sits at exactly the minimum depth (float noise)
}

const hashFrac = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10007) / 10007; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** An animal in the air or perched high: its height above the local bed or ground is more than FLY_MARGIN_M above the local water depth. */
export function airborne(a, sampleFn = terrainSample) {
  return a.alt !== undefined && a.alt > sampleFn(a.x, a.y).depth + HOOK.FLY_MARGIN_M;
}
/** A flier on the wing (eagle, osprey), not perched: never blocked, ignores obstacles. */
export function flying(a) { return MEDIUM_OF[a.speciesId] === Medium.AIR && a.state !== 'perch'; }

/**
 * Keep the height contract (ids.js): a fish has 0 < alt < depth and drifts toward its own preferred fraction of the depth (SWIM_FRAC); a surface
 * swimmer (duck, beaver, turtle, cormorant) has alt = depth (a diving cormorant, mode hunt or chase, may be anywhere in the water column); the heron
 * stands on the bed (no alt); a bird in flight is above the surface; a perched one keeps its perch height. m is the sim's meta for the animal.
 */
export function fixAlt(a, m, dt, sampleFn = terrainSample, altFrac = null) {
  const med = MEDIUM_OF[a.speciesId];
  if (med === undefined) return;
  const d = sampleFn(a.x, a.y).depth;
  if (med === Medium.WATER) {
    const room = Math.max(0.05, d - 0.03);
    const fr = SWIM_FRAC[a.speciesId] || [0.3, 0.7];
    const pref = altFrac !== null && altFrac !== undefined ? d * altFrac : d * (fr[0] + (fr[1] - fr[0]) * hashFrac(a.id)); // a schooling fish follows its school's height (school.js altFrac)
    let alt = a.alt === undefined ? pref : a.alt;
    alt += clamp(pref - alt, -0.5 * dt, 0.5 * dt); // 0.5 m/s: settle to its own height
    a.alt = clamp(alt, 0.03, room);
  } else if (med === Medium.WADER) {
    if (a.alt !== undefined) delete a.alt;
  } else if (med === Medium.AMPHIBIOUS) {
    if (d <= 0) { if (a.alt !== undefined) delete a.alt; }
    else if (a.speciesId === ID.CORMORANT && m && (m.mode === 'hunt' || m.mode === 'chase')) a.alt = clamp(a.alt ?? d, 0.03, d);
    else a.alt = d;
  } else if (med === Medium.AIR) {
    if (a.state === 'perch') return;
    a.alt = Math.max(a.alt ?? 0, d + 0.3);
  }
}

const SCHOOL_SP = [ID.EMERALD_SHINER, ID.SPOTFIN_SHINER, ID.BLUNTNOSE_MINNOW, ID.GIZZARD_SHAD];
const AERIAL = new Set([ID.EAGLE, ID.OSPREY, ID.HERON, ID.CORMORANT]);

/**
 * Reach rules for a hunter against a water-medium prey: an eagle or osprey takes only fish near the surface (RESEARCH §18.4: eagles take fish near
 * the surface), the heron only fish in the shallows it can wade (depth up to WADE + 0.3 m); fish hunters and the cormorant (a diver) reach any depth.
 */
export function canReach(pred, prey, sampleFn = terrainSample) {
  if (MEDIUM_OF[prey.speciesId] !== Medium.WATER) return true;
  const d = sampleFn(prey.x, prey.y).depth;
  if (pred.speciesId === ID.EAGLE || pred.speciesId === ID.OSPREY) return d - (prey.alt ?? 0) <= HOOK.SURFACE_REACH_M;
  if (pred.speciesId === ID.GAR) { // 1.15.12: a lie-in-wait surface hunter: only fish close by and near the surface (Ostrand et al. 2004, spotted gar,
    // abstract: "directed at prey within a short distance and near the surface"; Porter & Motta 2004, Florida gar, abstract: a slow stalk to close
    // lateral range, then a sideways lunge). Distances illustrative.
    return Math.hypot(prey.x - pred.x, prey.y - pred.y) <= HOOK.GAR_REACH_M && d - (prey.alt ?? 0) <= HOOK.GAR_SURFACE_M;
  }
  if (pred.speciesId === ID.HERON) { // a fish in water no deeper than 0.8 m, with standing water (at most WADE_DEPTH_M) within the heron's reach of it
    if (d > 0.8) return false;
    if (d <= WADE_DEPTH_M) return true;
    for (const r of [0.6, HOOK.HERON_REACH_M]) for (let k = 0; k < 8; k++) {
      if (sampleFn(prey.x + Math.cos((k * Math.PI) / 4) * r, prey.y + Math.sin((k * Math.PI) / 4) * r).depth <= WADE_DEPTH_M) return true;
    }
    return false;
  }
  return true;
}
/** Whether prey can see the hunter. Which sight rule runs where: this one (30 m / 1.6 m band, HOOK.SKY_SIGHT_M) is the SCRIPTED-predator scare rule (hooks.canSee, used by
 *  sim.js when a scenario predator scares prey); real hunts use vision.js detectProb (80 m air range, 1 m surface band, turbidity and light) through hooks.visibility.
 *  The two were set separately and are deliberately not unified. A fish sees a bird over the water only very close, and only near the surface; everything else keeps the normal range. */
export function canSee(pred, prey, dist, sampleFn = terrainSample) {
  if (MEDIUM_OF[prey.speciesId] !== Medium.WATER || !AERIAL.has(pred.speciesId) || pred.speciesId === ID.CORMORANT) return true;
  const d = sampleFn(prey.x, prey.y).depth;
  return dist <= HOOK.SKY_SIGHT_M && d - (prey.alt ?? 0) <= 2 * HOOK.SURFACE_REACH_M;
}

// ---------- the hooks object ----------

/**
 * ctx: { animals, seed, sample (terrain sample, default the river terrain), fearMap() -> Map id -> fear, meta(a) -> the sim's meta for a, ecoOn() -> bool,
 *        D, R (the species matrices, for the beaver slap) }.
 */
export function createRiverHooks(ctx) {
  const { animals, seed = 1 } = ctx;
  const sample = ctx.sample || terrainSample;
  const fearMap = ctx.fearMap || (() => new Map());
  const metaOf = ctx.meta || (() => null);
  const ecoOn = ctx.ecoOn || (() => true);
  let stage = 1, flowScale = 1, learned = false, feat = null, turbidChem = HYPOTHESIS.turbidChem;
  const flowOpts = { habitatAt: (x, y) => sample(x, y).habitat, depthAt: (x, y) => sample(x, y).depth };
  /**
   * The flow every part of the biome uses (plume, schools, drift, the look): flow.js velocity, then (1) the test-hook flow scale, (2) HOOK: the backwater
   * inlet's exchange flow grows with the stage (flow.js keeps backwaters slack; a flood pushes water through the cut, illustrative), (3) HOOK: prop wash behind
   * tows multiplies the diffusivities (boats.js washAt, up to 4x), so a tow scrambles a streak it crosses.
   */
  const flow = (x, y, s) => {
    const f = velocity(x, y, s, flowOpts);
    if (flowScale !== 1) { f.vx *= flowScale; f.vy *= flowScale; }
    if (feat) {
      if (f.habitat === Habitat.BACKWATER && feat.inInlet(x, y)) { const k = Math.pow(s, WIRE.INLET_STAGE_POW); f.vx *= k; f.vy *= k; }
      const w = feat.wash(x, y);
      if (w > 1) { f.kx *= w; f.ky *= w; f.kFloor = (f.kFloor || 0) * w; }
    }
    return f;
  };
  const plume = createPlume({ seed: seed + 3, flow, stage: () => stage, depthAt: (x, y) => sample(x, y).depth });
  let acc = 0, now0 = 0;
  let releases = [], byRid = new Map(), ridSeq = 0;
  let alarmed = new Set(), cueSrc = new Map(), events = [], track = new Map(), goals = new Map(), arrived = new Set();
  let counts;
  const zero = () => ({ released: 0, killReleases: 0, alarms: 0, down: 0, up: 0, bySpecies: {}, attracted: 0, arrivals: 0, arrivalsBySpecies: {}, slap: 0 });
  counts = zero();
  /** Per-animal learning (learning.js) replaces the static toggle: the toggle pre-seeds sympatric pairs at run start, and pairs form when a receiver smells a cue within ~20 m and ~10 s of a predator attack. */
  feat = createFeatures({
    animals, seed, sample, flow, stage: () => stage, flowScale: () => flowScale, fearMap, metaOf, ecoOn, release,
    cueBase: (r, s) => cueR(r, s, false),
    cueSource: (id, now) => cueSourceOf(id, now),
    setStage(s, fromPulse) { stage = clamp(Number.isFinite(s) ? s : 1, HOOK.STAGE_MIN, HOOK.STAGE_MAX); if (!fromPulse) feat.cancelPulse(); },
    ctx: ctx.api || {},
  });

  /** Unit vector of the downstream direction at (x, y): the local flow, or the plan's downstream sense (ids.js LAYOUT.FLOW_DIR) where it is slack. */
  function downstream(x, y) {
    const f = flow(x, y, stage);
    const sp = Math.hypot(f.vx, f.vy);
    if (sp > 0.02) return [f.vx / sp, f.vy / sp];
    return [LAYOUT.FLOW_DIR[0], LAYOUT.FLOW_DIR[1]];
  }

  /** Release `cm2` of cue from `speciesId` at (x, y) at time `now`. Returns the release record, or null (on land, no cue). */
  function release(x, y, cm2, speciesId, now, kind = 'release') {
    if (!(cm2 > HOOK.RELEASE_MIN_CM2)) return null;
    let puff = plume.release(x, y, cm2, speciesId, now);
    // a kill on the wing-dam rock (0.3 m of water over the crest) leaks into the nearest open water, the cue does not travel over rock
    for (let r = 3; !puff && r <= 12; r += 3) for (let k = 0; k < 8 && !puff; k++) {
      const px = x + Math.cos((k * Math.PI) / 4) * r, py = y + Math.sin((k * Math.PI) / 4) * r;
      if (sample(px, py).depth > 0) { puff = plume.release(px, py, cm2, speciesId, now); if (puff) { x = px; y = py; } }
    }
    if (!puff) return null;
    const rid = ++ridSeq;
    puff.rid = rid;
    const [ux, uy] = downstream(x, y);
    const s = sample(x, y);
    const fs = flow(x, y, stage), flowSp = Math.hypot(fs.vx, fs.vy);
    const rec = { id: rid, t: now, x, y, speciesId, cm2, kind, habitat: s.habitat, ux, uy, flowSp, puff, lastAbove: now, alive: true, peak: 0 };
    releases.push(rec); byRid.set(rid, rec);
    counts.released++;
    if (kind === 'kill') counts.killReleases++;
    return rec;
  }

  function onKill(pred, prey, now) {
    const cm2 = CUE_RELEASE_CM2[prey.speciesId] || 0;
    if (cm2 > 0) release(prey.x, prey.y, cm2, prey.speciesId, now, 'kill');
    feat.onKill(pred, prey, now);
  }

  /** The beaver's tail slap underwater (ids.js SLAP_WATER_M): fish within range hear it, scaled by R (0.25) and D of the threat it warns of. */
  function onAlarm(ev) {
    const caller = animals.find((q) => q.id === ev.callerId);
    if (!caller || caller.speciesId !== ID.BEAVER) return;
    feat.onSlap(caller.x, caller.y, fearTime());
    if (!ctx.D || !ctx.R) return;
    const F = fearMap();
    for (const b of animals) {
      if (b.taken || MEDIUM_OF[b.speciesId] !== Medium.WATER) continue;
      const dist = Math.hypot(b.x - caller.x, b.y - caller.y);
      if (dist > SLAP_WATER_M) continue;
      const dF = clamp((1 - dist / SLAP_WATER_M) * ((ctx.D[ev.threatId] || {})[b.speciesId] || 0) * ((ctx.R[ID.BEAVER] || {})[b.speciesId] || 0), 0, 1);
      if (dF <= 0) continue;
      F.set(b.id, 1 - (1 - (F.get(b.id) || 0)) * (1 - dF));
      counts.slap++;
    }
  }

  const fearTime = () => now0;
  const alongOf = (rec, x, y) => (x - rec.x) * rec.ux + (y - rec.y) * rec.uy;

  function tick(now, h) {
    plume.step(now, h);
    const live = plume.puffs();
    const liveSet = new Set(live);
    for (const r of releases) {
      r.alive = liveSet.has(r.puff);
      if (!r.alive) continue;
      const pk = plume.concentration(r.puff.x, r.puff.y, now, (q) => q === r.puff);
      r.peak = pk;
      if (pk >= THRESHOLD_CM2_PER_M3) r.lastAbove = now;
    }
    if (!live.length) { goals.clear(); return; }
    const F = fearMap();
    // receivers: the fish that answer a cue
    for (const a of animals) {
      if (a.taken || !CUE_RECEIVERS.includes(a.speciesId)) continue;
      const bs = plume.bySource(a.x, a.y, now);
      if (!bs.size) continue;
      let eff = 0;
      for (const [sid, c] of bs) { eff += c * feat.learning.r(a.speciesId, sid, a.id); feat.maybePair(a, sid, c, now); }
      let r = response(eff);
      if (r <= 0) continue; // below the smell threshold nothing changes, whatever the turbidity
      if (turbidChem) r = clamp(r * chemicalGain(feat.turbidity(), WIRE.NTU_MAX), 0, 1); // hypothesis: clearer water mutes the cue response, full at the most turbid (vision.js; 1.19.7: reference 100 NTU, was 25)
      const v = clamp(r * HOOK.FEAR_GAIN, 0, 1);
      if (v > (F.get(a.id) || 0)) F.set(a.id, v);
      if (r < HOOK.ALARM_R) continue;
      let best = null, bc = 0;
      for (const p of live) {
        const c = plume.concentration(a.x, a.y, now, (q) => q === p) * feat.learning.r(a.speciesId, p.speciesId, a.id);
        if (c > bc) { bc = c; best = p; }
      }
      const rec = best && byRid.get(best.rid);
      if (!rec) continue;
      if (rec.flowSp >= HOOK.SHELTER_FLOW_MIN) cueSrc.set(a.id, { x: rec.x, y: rec.y, ux: rec.ux, uy: rec.uy, t: now });
      else cueSrc.delete(a.id);
      const key = `${a.id}|${rec.id}`;
      if (alarmed.has(key)) continue;
      if (alarmed.size >= HOOK.KEYS_MAX) alarmed.clear();
      alarmed.add(key);
      const along = alongOf(rec, a.x, a.y);
      counts.alarms++; if (along > 0) counts.down++; else counts.up++;
      counts.bySpecies[a.speciesId] = (counts.bySpecies[a.speciesId] || 0) + 1;
      if (SCHOOL_SP.includes(a.speciesId)) feat.countSchoolCue();
      events.push({ t: now, id: a.id, speciesId: a.speciesId, x: a.x, y: a.y, releaseId: rec.id, along, side: along > 0 ? 'down' : 'up', r });
      if (events.length > HOOK.EVENTS_MAX) events.splice(0, events.length - HOOK.EVENTS_MAX);
    }
    // cue-attracted predators track the strongest puff they smell to its release point
    if (!ecoOn()) { goals.clear(); return; }
    for (const a of animals) {
      if (a.taken || !CUE_ATTRACTED.includes(a.speciesId)) continue;
      const m = metaOf(a);
      if (!m || m.script || (m.mode !== 'forage' && m.mode !== 'hunt')) { goals.delete(a.id); track.delete(a.id); continue; }
      const att = CUE_ATTRACT[a.speciesId] || {};
      let tot = 0;
      const bs = plume.bySource(a.x, a.y, now);
      for (const [sid, c] of bs) tot += c * (att[sid] || 0);
      let tr = track.get(a.id);
      if (tot > THRESHOLD_CM2_PER_M3) {
        let best = null, bc = 0;
        for (const p of live) { const c = plume.concentration(a.x, a.y, now, (q) => q === p) * (att[p.speciesId] || 0); if (c > bc) { bc = c; best = p; } }
        const rec = best && byRid.get(best.rid);
        // a pair that already arrived is not counted as newly attracted again
        if (rec && (!tr || tr.rid !== rec.id)) { if (!tr && !arrived.has(`${a.id}|${rec.id}`)) counts.attracted++; tr = { rid: rec.id, seen: now }; track.set(a.id, tr); }
        else if (tr) tr.seen = now;
      }
      if (!tr) { goals.delete(a.id); continue; }
      const rec = byRid.get(tr.rid);
      if (!rec || now - tr.seen > HOOK.LOSE_S) { track.delete(a.id); goals.delete(a.id); continue; }
      const dist = Math.hypot(rec.x - a.x, rec.y - a.y);
      if (dist <= HOOK.ARRIVE_M) {
        const k = `${a.id}|${rec.id}`;
        if (!arrived.has(k)) { arrived.add(k); counts.arrivals++; counts.arrivalsBySpecies[a.speciesId] = (counts.arrivalsBySpecies[a.speciesId] || 0) + 1; }
        track.delete(a.id); goals.delete(a.id);
        continue;
      }
      goals.set(a.id, { x: rec.x, y: rec.y, rid: rec.id });
    }
  }

  function step(now, dt) {
    now0 = now;
    feat.step(now, dt);
    acc += dt;
    if (acc < HOOK.CUE_STEP_S - 1e-9) return;
    const h = acc; acc = 0; now0 = now;
    tick(now, h);
  }

  function reset() {
    plume.reset();
    acc = 0; releases = []; byRid = new Map(); ridSeq = 0; alarmed = new Set(); cueSrc = new Map(); events = []; track = new Map(); goals = new Map(); arrived = new Set();
    counts = zero();
    feat.reset();
    if (learned) feat.seedLearned(true);
  }

  /** Where an attracted predator is heading (the release point it tracks), or null. */
  const attractGoal = (a) => goals.get(a.id) || null;

  /** Look-ahead test per medium for sim.js steering (cached 2 m depth grid; the exact test stays in blocked()). edge(x, y) is the sim's frame-edge test. */
  const GN = 1000, GC = 2, G0 = -1000;
  const grid = new Float32Array(GN * GN).fill(NaN);
  const depthCell = (x, y) => {
    const i = clamp(Math.floor((x - G0) / GC), 0, GN - 1), j = clamp(Math.floor((y - G0) / GC), 0, GN - 1), k = j * GN + i;
    let d = grid[k];
    if (d !== d) { d = sample(G0 + (i + 0.5) * GC, G0 + (j + 0.5) * GC).depth; grid[k] = d; }
    return d;
  };
  const softCache = new Map();
  function softTest(a, edge) {
    const med = MEDIUM_OF[a.speciesId];
    let t = softCache.get(med);
    if (!t) {
      t = med === Medium.WATER ? (x, y) => edge(x, y) || depthCell(x, y) < FISH_MIN_DEPTH_M - 1e-6
        : med === Medium.WADER ? (x, y) => edge(x, y) || !canBeAt(Medium.WADER, depthCell(x, y))
          : (x, y) => edge(x, y);
      softCache.set(med, t);
    }
    return t;
  }

  function stats() {
    const fs = feat.stats();
    const act = (r) => r.alive && r.lastAbove >= now0 - 1.5 * HOOK.CUE_STEP_S;
    return {
      stage, flowScale, learned, turbidChem,
      released: counts.released, killReleases: counts.killReleases, puffs: plume.puffs().length,
      alarms: counts.alarms, down: counts.down, up: counts.up, bySpecies: { ...counts.bySpecies },
      attracted: counts.attracted, tracking: goals.size, arrivals: counts.arrivals, arrivalsBySpecies: { ...counts.arrivalsBySpecies }, slap: counts.slap,
      releases: releases.slice(-12).map((r) => ({ id: r.id, t: r.t, x: r.x, y: r.y, speciesId: r.speciesId, cm2: r.cm2, kind: r.kind, habitat: r.habitat, alive: r.alive, active: act(r), aboveS: r.lastAbove - r.t, peak: r.peak })),
      events: events.slice(-40),
      ...fs,
      drift: feat.drift, // the live drift grid object { nx, ny, cell, x0, y0, data } for the look builder; the numbers are in driftStats
      driftStats: fs.drift,
    };
  }

  /**
   * Shelter choice for a fish that smelled an alarm cue in moving water within SHELTER_MEMORY_S: a predicate that keeps only refuges downstream
   * of the cue's source (Wisenden 2010). null when the fish has no such recent cue (it then takes the nearest refuge, as in still water).
   */
  function shelterFilter(a, now) {
    const c = cueSourceOf(a.id, now);
    return c ? (f) => (f.x - c.x) * c.ux + (f.y - c.y) * c.uy > 0 : null;
  }
  /** The source {x, y, ux, uy, t} of the last cue fish `id` was alarmed by in moving water, within SHELTER_MEMORY_S; else null. */
  function cueSourceOf(id, now) {
    const c = cueSrc.get(id);
    if (!c) return null;
    if (now - c.t > HOOK.SHELTER_MEMORY_S) { cueSrc.delete(id); return null; }
    return c;
  }

  /** Where heron `a` should stand to stab fish `t`: the spot within HERON_REACH_M of the fish, in water no deeper than WADE_DEPTH_M, closest to the heron; null if none. */
  function standSpot(a, t) {
    let best = null, bd = Infinity;
    for (const r of [0, 0.6, HOOK.HERON_REACH_M]) for (let k = 0; k < (r ? 8 : 1); k++) {
      const x = t.x + Math.cos((k * Math.PI) / 4) * r, y = t.y + Math.sin((k * Math.PI) / 4) * r;
      if (sample(x, y).depth > WADE_DEPTH_M) continue;
      const d = Math.hypot(x - a.x, y - a.y);
      if (d < bd) { bd = d; best = { x, y }; }
    }
    return best;
  }

  /** Dye test (scenario): the same 2 cm2 emerald-shiner release in the main channel and in the backwater, at the same moment. */
  function scenario(name, now) {
    if (name !== 'dye-test') return feat.scenario(name, now);
    release(24, 300, 2, ID.EMERALD_SHINER, now, 'dye'); // main channel (centre x = 60 sin(300/700))
    release(540, 160, 2, ID.EMERALD_SHINER, now, 'dye'); // backwater lake
    return true;
  }

  return {
    step, reset, release, onKill, onAlarm, scenario, stats, attractGoal, softTest, depthCell, shelterFilter, standSpot,
    blocked: (a, x, y) => !feat.inFlight(a) && blocked(a, x, y, sample), airborne: (a) => airborne(a, sample), flying: (a) => flying(a) || feat.inFlight(a),
    fixAlt: (a, m, dt) => { if (feat.adjustAlt(a, m, dt)) return; fixAlt(a, m, dt, sample, feat.altFrac(a)); const up = feat.facing(a, m); if (up !== null) a.hd = up; },
    canReach: (p, q) => canReach(p, q, sample), canSee: (p, q, d) => (MEDIUM_OF[q.speciesId] === Medium.WATER ? feat.visibility(p, q) > 0.02 : canSee(p, q, d, sample)),
    /** HOOK vision (vision.js detectProb, the current turbidity and light): chance 0..1 that fish q sees hunter p this look; 1 for non-fish. sim.js multiplies the hunter-detection roll by it. */
    visibility: (p, q) => feat.visibility(p, q), onVisual: (p) => feat.noteVisual(p),
    /** HOOK diel: may this predator start a hunt now (diel.js activity at the river hour). */
    huntOk: (a, now) => feat.huntOk(a, now),
    /** HOOK tows: calls in air near a tow are masked by its noise (fear.js rAdjust). */
    mask: (c, l, r) => feat.mask(c, l, r),
    /** HOOK control: runs first in the sim's per-animal update; true = handled here (flights, carrying, piracy chases, dives, basking, schooling). */
    control: (a, m, dt, now, f, wantsFlee) => feat.control(a, m, dt, now, f, wantsFlee),
    /** HOOK kill: an osprey carries its catch to a perch; true = the sim drops the carcass. */
    carryOnKill: (a, m, t, now) => feat.carryOnKill(a, m, t, now),
    hour: () => feat.hour(), setHour: (h) => feat.setHour(h), turbidity: () => feat.turbidity(), setTurbidity: (n) => feat.setTurbidity(n),
    boats: () => feat.boats.boats(),
    setStage(s) { stage = clamp(Number.isFinite(s) ? s : 1, HOOK.STAGE_MIN, HOOK.STAGE_MAX); feat.cancelPulse(); }, // a manual stage ends a flood-pulse ramp
    stage: () => stage,
    /** Test hook: scale every velocity (0 = still water, the diffusion stays). */
    setFlowScale(k) { flowScale = Number.isFinite(k) ? Math.max(0, k) : 1; },
    setLearned(on) { learned = !!on; feat.seedLearned(learned); },
    learned: () => learned,
    setTurbidChem(on) { turbidChem = !!on; },
    turbidChem: () => turbidChem,
    plume: () => plume,
    flow: (x, y) => flow(x, y, stage),
    puffs: () => plume.puffs().map((p) => ({ x: p.x, y: p.y, mass: p.mass, speciesId: p.speciesId, age: p.age, rid: p.rid, sx: Math.sqrt(p.cxx), sy: Math.sqrt(p.cyy) })),
    releases: () => releases,
    events: () => events,
  };
}
