// Evolution lab (draft, not merged): heritable variation, caller cost and kin structure on top of the Model's own fear engine.
// Pure module, no DOM. It imports the Model's real fear.js, species.js and ecology.js unchanged, so every alarm, every received level
// and every capture chance here is the same arithmetic the live page uses. What this file adds is a population of black-tailed prairie
// dogs whose vigilance and calling are heritable, a fitness that comes from survival times food intake, and a Wright-Fisher step.
//
// Sourced directions (values illustrative unless marked):
//   caller cost ratio 2.6 = 13% / 5% of callers vs noncallers stalked or chased, Belding's ground squirrels (Sherman 1977, Science 197:1246)
//   kin-biased calling in this species (Hoogland 1983, Anim Behav 31:472)
//   predators pick less vigilant prey (FitzGibbon 1989, Anim Behav 37:508; cheetahs and Thomson's gazelles)
//   foraging cost of fear: fear.js forageRate (Suraci 2016 anchor), Brown & Kotler 2004
//   heterospecific eavesdropping: burrowing owls on prairie dog alarms (Bryan & Wunder 2014, Ethology)
import { createFearEngine, maxAudibleRange } from './fear.js';
import { SPECIES_BY_ID, D, R, alarmCall } from './species.js';
import { ECO, GUILD, REFUGE_SAFETY, captureProbability, targetWeight } from './ecology.js';
import { CallType, mulberry32, stubSample } from './contracts.js';

export const PD = 'black-tailed-prairie-dog';
export const PREDATORS = ['golden-eagle', 'ferruginous-hawk', 'red-tailed-hawk', 'coyote', 'american-badger'];
export const EAVESDROPPERS = { 'burrowing-owl': 6, 'horned-lark': 8, 'western-meadowlark': 6 };
const AIR = new Set(['golden-eagle', 'ferruginous-hawk', 'red-tailed-hawk']);

export const EVO = Object.freeze({
  COTERIES: 10, // illustrative; Hoogland 1995 describes colonies split into family coteries
  COTERIE_SIZE: 8, // illustrative mean (coterie size varies, roughly a handful to a dozen or more)
  COTERIE_SPACING_M: 70, // illustrative
  COTERIE_SPREAD_M: 18, // illustrative: animals forage within this of their coterie centre
  BURROW_DIST_M: [3, 20], // illustrative: distance from a foraging animal to its nearest burrow mouth
  RUN_MS: 3, // illustrative prairie dog dash speed
  PRED_SPEED_MS: { air: 22, ground: 12 }, // illustrative final-approach speeds (a low glide or stoop; a coyote's dash)
  START_R_M: { air: 60, ground: 30 }, // illustrative: the attack starts where a low, concealed approach breaks cover (the search phase is not simulated)
  ATTACKS_PER_GEN: 50, // illustrative
  CALM_S: 120, // foraging time between attacks
  DT_ATTACK: 0.25,
  DT_CALM: 2,
  MAX_ATTACK_S: 45,
  CONCEAL: 0.3, // illustrative: a low, terrain-hugging approach is spotted at this fraction of the Model's stalk detection rate
  SAT: 0.1, // illustrative half-saturation of breeding success on food, as a share of a reference intake (see runGeneration)
  ORIENT_S: 2, // illustrative: seconds a head-down animal needs to locate a threat after hearing a bark
  SURPRISE: 3, // illustrative: an unaware target is this many times easier to catch
  CALLER_COST: 2.6, // Sherman 1977 ratio (13% vs 5%), borrowed across species: illustrative here
  CONSPICUOUS_S: 20, // a caller stays easier to pick for this long
  SELECT_VIG: 0.8, // FitzGibbon 1989 direction; strength illustrative
  HIDE_RELEASE_F: 0.3,
  HIDE_MIN_S: 20,
  MUT_SD: 0.02,
  PHILOPATRY: 0.8, // share of offspring that settle in the parent's coterie (sexless stand-in for female philopatry, Hoogland 1995)
  CAP_FACTOR: 2, // a coterie cannot grow past this many times the mean size
  EARSHOT_M: 60, // radius used for the kin cue
  INIT: { v: [0.3, 0.05], c: [0.5, 0.1], k: [0.0, 0.05] },
});

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function createEvolution(opts = {}) {
  const o = { ...EVO, ...opts };
  let rng = mulberry32(o.seed ?? 20261215);
  const gauss = () => { let u = 0; while (u === 0) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); };
  const pick = (arr, w) => { let s = 0; for (const x of w) s += x; let t = rng() * s; for (let i = 0; i < arr.length; i++) { t -= w[i]; if (t <= 0) return arr[i]; } return arr[arr.length - 1]; };

  // Coterie centres on a grid around (0, 0).
  const cols = Math.ceil(Math.sqrt(o.COTERIES * 2));
  const centres = [];
  for (let i = 0; i < o.COTERIES; i++) {
    const cx = (i % cols) - (cols - 1) / 2, cy = Math.floor(i / cols) - (Math.ceil(o.COTERIES / cols) - 1) / 2;
    centres.push({ x: cx * o.COTERIE_SPACING_M, y: cy * o.COTERIE_SPACING_M });
  }
  const N = o.COTERIES * o.COTERIE_SIZE;
  let nextId = 0;
  const place = (a) => {
    const c = centres[a.coterie];
    const ang = rng() * 2 * Math.PI, r = o.COTERIE_SPREAD_M * Math.sqrt(rng());
    a.x = c.x + r * Math.cos(ang); a.y = c.y + r * Math.sin(ang); a.alt = 0;
  };
  const newPD = (coterie, g) => { const a = { id: `pd-${nextId++}`, speciesId: PD, coterie, g }; place(a); return a; };

  let pop = [];
  for (let i = 0; i < N; i++) pop.push(newPD(i % o.COTERIES, {
    v: clamp01(o.INIT.v[0] + o.INIT.v[1] * gauss()), c: clamp01(o.INIT.c[0] + o.INIT.c[1] * gauss()), k: clamp01(o.INIT.k[0] + o.INIT.k[1] * gauss()),
  }));
  const others = [];
  for (const [sp, n] of Object.entries(o.eavesdroppers ?? EAVESDROPPERS)) for (let i = 0; i < n; i++) {
    const ang = rng() * 2 * Math.PI, r = 160 * Math.sqrt(rng());
    others.push({ id: `${sp}-${i}`, speciesId: sp, x: r * Math.cos(ang), y: r * Math.sin(ang), alt: 0 });
  }

  let windMs = o.windMs ?? 3.6;
  let gen = 0;
  const history = [];

  // Calling rule. A prairie dog that becomes aware of a predator (by seeing it, or by an alarm that crosses the engine's alarm
  // threshold) calls with probability p = (1 - k) c + k m, where m is the share of conspecifics within earshot that are its coterie
  // mates. k = 0: calls at its own rate whoever is listening. k = 1: calls in proportion to how many familiar animals are near.
  // Coterie membership is the kin cue (familiarity), and it only tracks kinship when offspring stay home (philopatry).
  function kinShare(a, live) {
    let mates = 0, all = 0;
    for (const b of live) {
      if (b === a || b.dead) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) > o.EARSHOT_M) continue;
      all++; if (b.coterie === a.coterie) mates++;
    }
    return all ? mates / all : 0;
  }
  const callProb = (a, live) => clamp01((1 - a.g.k) * a.g.c + a.g.k * kinShare(a, live));

  function runGeneration() {
    const live = pop;
    for (const a of live) { a.dead = false; a.intake = 0; a.calls = 0; a.exposures = 0; a.aware = false; a.inBurrow = false; a.hideUntil = -1; a.consp = -1; a.runAt = 0; }
    const engine = createFearEngine({
      species: SPECIES_BY_ID, D, R, sample: stubSample, seed: Math.floor(rng() * 2 ** 31),
      params: { windMs, relayGate: (a) => (a.speciesId === PD ? !a.dead && rng() < callProb(a, live) : true) },
    });
    engine.setAnimals([...live, ...others]);
    const st = { t: 0, deaths: 0, deathsBy: {}, attacks: 0, callsPD: 0, warnedPD: 0, warnedOther: 0, callerDeaths: 0, callerN: 0, quietDeaths: 0, quietN: 0, captures: [], outcomes: {} };
    const tally = (k) => { st.outcomes[k] = (st.outcomes[k] || 0) + 1; };
    const fleeT = 0.6;

    const forage = (dt) => {
      for (const a of live) {
        if (a.dead) continue;
        if (a.inBurrow && st.t >= a.hideUntil && engine.fear(a.id) < o.HIDE_RELEASE_F) { a.inBurrow = false; a.aware = false; }
        if (!a.inBurrow) a.intake += (1 - a.g.v) * engine.forageRate(a.id) * dt;
      }
    };

    for (let k = 0; k < o.ATTACKS_PER_GEN; k++) {
      // calm foraging
      for (let s = 0; s < o.CALM_S; s += o.DT_CALM) { engine.step(o.DT_CALM); st.t += o.DT_CALM; forage(o.DT_CALM); }
      // one attack
      st.attacks++;
      const pw = PREDATORS.map((p) => D[p][PD]);
      const pred = pick(PREDATORS, pw);
      const air = AIR.has(pred);
      const guild = GUILD[pred];
      const ang = rng() * 2 * Math.PI;
      const r0 = air ? o.START_R_M.air : o.START_R_M.ground;
      const edge = centres[Math.floor(rng() * centres.length)]; // the predator breaks cover near a random coterie
      const P = { x: edge.x + r0 * Math.cos(ang), y: edge.y + r0 * Math.sin(ang) };
      const speed = air ? o.PRED_SPEED_MS.air : o.PRED_SPEED_MS.ground;
      const detR = air ? ECO.DETECT_R_M.air : ECO.DETECT_R_M.ground;
      const atkR = air ? ECO.ATTACK_R_M.air : ECO.ATTACK_R_M.ground;
      const dPD = D[pred][PD];
      const exposed = new Set();
      const otherWarned = new Set();
      let callsThisAttack = 0;
      const groupN = (a) => { let n = 0; for (const b of live) if (!b.dead && !b.inBurrow && Math.hypot(a.x - b.x, a.y - b.y) <= ECO.GROUP_R_M) n++; return Math.max(1, n); };
      const choose = (radius) => {
        const cand = [], w = [];
        for (const a of live) {
          if (a.dead || a.inBurrow) continue;
          const d = Math.hypot(a.x - P.x, a.y - P.y);
          if (d > radius) continue;
          let wt = targetWeight(dPD, groupN(a), d) * (1 - o.SELECT_VIG * a.g.v);
          if (st.t < a.consp) wt *= o.CALLER_COST;
          cand.push(a); w.push(Math.max(1e-9, wt));
        }
        return cand.length ? pick(cand, w) : null;
      };
      let target = choose(r0 * 1.5);
      const callOut = (a) => {
        const call = alarmCall(PD);
        engine.emit({ callerId: a.id, type: CallType.ALARM, threatId: pred, sl: call.sl, freqKHz: call.freqKHz, x: a.x, y: a.y, alt: 0 });
        a.calls++; a.consp = st.t + o.CONSPICUOUS_S; st.callsPD++; callsThisAttack++;
      };
      const becomeAware = (a, burrowDist, heard = false) => {
        if (a.aware) return;
        a.aware = true;
        // An animal that saw the predator itself runs at once. One that only heard a bark has to lift its head and find the
        // threat first, and a habitual scanner does that faster: delay = ORIENT_S x (1 - v). Direction from the vigilance
        // literature (Lima and Bednekoff 1999); the size is illustrative.
        a.runAt = st.t + (heard ? o.ORIENT_S * (1 - a.g.v) : 0);
        a.reachBurrow = a.runAt + burrowDist / o.RUN_MS;
        a.hideUntil = st.t + o.HIDE_MIN_S;
      };
      let tA = 0, done = false, chasing = false, chaseT = 0;
      while (!done && tA < o.MAX_ATTACK_S && target) {
        const dt = o.DT_ATTACK;
        tA += dt; st.t += dt;
        // predator moves toward target
        const dx = target.x - P.x, dy = target.y - P.y, dd = Math.hypot(dx, dy);
        const stepM = Math.min(dd, speed * dt);
        if (dd > 0) { P.x += (dx / dd) * stepM; P.y += (dy / dd) * stepM; }
        if (!chasing && dd <= atkR) chasing = true;
        if (chasing) chaseT += dt;
        // detection by sight (vigilance-scaled hazard, many eyes widens range)
        for (const a of live) {
          if (a.dead || a.aware) continue;
          const d = Math.hypot(a.x - P.x, a.y - P.y);
          if (d <= detR * 1.5) exposed.add(a);
          if (d > detR) continue; // many eyes emerges here from each animal looking for itself plus the alarms, so the range is not widened again
          const rate = (chasing ? ECO.DETECT_RATE.chase : ECO.DETECT_RATE.stalk * o.CONCEAL) * (a.g.v / ECO.VIGILANCE_BASE);
          if (rng() < 1 - Math.exp(-rate * dt)) {
            becomeAware(a, o.BURROW_DIST_M[0] + rng() * (o.BURROW_DIST_M[1] - o.BURROW_DIST_M[0]));
            if (rng() < callProb(a, live)) callOut(a);
          }
        }
        // alarms in flight (relays queued by the engine through relayGate)
        const fired = engine.step(dt) || [];
        for (const ev of fired) {
          const a = live.find((b) => b.id === ev.callerId);
          if (a) { a.calls++; a.consp = st.t + o.CONSPICUOUS_S; st.callsPD++; callsThisAttack++; }
        }
        // anyone pushed past the flee threshold by an alarm becomes aware
        for (const a of live) {
          if (a.dead || a.aware) continue;
          if (engine.shouldFlee ? engine.shouldFlee(a.id) : engine.fear(a.id) >= fleeT) {
            becomeAware(a, o.BURROW_DIST_M[0] + rng() * (o.BURROW_DIST_M[1] - o.BURROW_DIST_M[0]), true);
            if (callsThisAttack > 0) st.warnedPD++;
          }
        }
        if (callsThisAttack > 0) for (const b of others) if (!otherWarned.has(b.id) && engine.fear(b.id) >= fleeT) { otherWarned.add(b.id); st.warnedOther++; }
        for (const a of live) if (a.aware && !a.inBurrow && st.t >= a.reachBurrow) a.inBurrow = true;
        // target went to ground: diggers and burrowers keep at it, others switch to someone still in the open
        if (target.inBurrow && !(guild === 'digger' || guild === 'burrower')) {
          const nt = choose(chasing ? atkR * 2 : Infinity);
          if (!nt) { tally('allHidden'); break; } target = nt;
        }
        // retarget toward a fresh caller nearby (callers are easier to pick: Sherman 1977)
        if (chasing && callsThisAttack > 0 && !target.inBurrow) { const nt = choose(atkR * 2); if (nt) target = nt; }
        // contact
        if (Math.hypot(target.x - P.x, target.y - P.y) <= ECO.CAPTURE_R_M) {
          let p;
          if (target.inBurrow) p = captureProbability(dPD, REFUGE_SAFETY.burrow[guild] ?? 1, 1, guild);
          else p = captureProbability(dPD, 0, target.aware && st.t >= target.runAt ? 1 : o.SURPRISE, guild);
          if (rng() < p) { target.dead = true; target.taken = true; st.deaths++; st.deathsBy[pred] = (st.deathsBy[pred] || 0) + 1; st.captures.push({ pred, aware: target.aware && st.t >= target.runAt, burrow: target.inBurrow }); }
          tally(target.inBurrow ? 'contactBurrow' : target.aware ? 'contactAware' : 'contactUnaware');
          done = true;
        }
        if (chaseT > ECO.CHASE_MAX_S) { tally('chaseTimeout'); done = true; }
      }
      for (const a of exposed) { a.exposures++; if (a.calls > 0) { st.callerN++; if (a.dead) st.callerDeaths++; } else { st.quietN++; if (a.dead) st.quietDeaths++; } }
      // everyone above ground resumes; the attack is over
      for (const a of live) { if (!a.dead && !a.inBurrow) a.aware = false; }
    }

    // ---------- selection ----------
    // Fitness = survival x a saturating return on food (asset protection: Clark 1994). Breeding success climbs with intake but
    // levels off, so once an animal is well fed, staying alive matters more than one more bite. K is SAT times the food an animal
    // scanning 30% of the time would get with no fear at all; SAT is illustrative. SAT = 0 restores the linear rule.
    const K = o.SAT * 0.7 * o.ATTACKS_PER_GEN * o.CALM_S;
    const w = live.map((a) => (a.dead ? 0 : K > 0 ? a.intake / (a.intake + K) : a.intake));
    const wbar = w.reduce((s, x) => s + x, 0) / N;
    const stats = summarize(live, w, wbar, st);
    reproduce(live, w);
    gen++;
    stats.gen = gen;
    history.push(stats);
    return stats;
  }

  function summarize(live, w, wbar, st) {
    const out = { N: live.length, deaths: st.deaths, deathsBy: st.deathsBy, survival: 1 - st.deaths / live.length, intake: 0, S: {}, mean: {}, sd: {}, hist: {} };
    const alive = live.filter((a) => !a.dead);
    out.intake = alive.reduce((s, a) => s + a.intake, 0) / Math.max(1, alive.length);
    for (const key of ['v', 'c', 'k']) {
      const z = live.map((a) => a.g[key]);
      const m = z.reduce((s, x) => s + x, 0) / z.length;
      const sd = Math.sqrt(z.reduce((s, x) => s + (x - m) ** 2, 0) / z.length);
      let cov = 0; for (let i = 0; i < z.length; i++) cov += (w[i] - wbar) * (z[i] - m); cov /= z.length;
      out.mean[key] = m; out.sd[key] = sd; out.S[key] = wbar > 0 ? cov / wbar : 0; // Robertson-Price: selection differential S = cov(w, z) / mean w
      const h = new Array(10).fill(0); for (const x of z) h[Math.min(9, Math.floor(x * 10))]++; out.hist[key] = h;
    }
    out.r = relatedness(live, 'c');
    out.callsPerAttack = st.callsPD / st.attacks;
    out.B = st.callsPD ? st.warnedPD / st.callsPD : 0; // conspecifics pushed to flee per call
    out.eaves = st.callsPD ? st.warnedOther / st.callsPD : 0; // heterospecific eavesdroppers pushed to flee per call
    const cr = st.callerN ? st.callerDeaths / st.callerN : 0, qr = st.quietN ? st.quietDeaths / st.quietN : 0;
    out.C = cr - qr; // extra death risk of having called, per exposure (noisy)
    out.callerRisk = cr; out.quietRisk = qr;
    out.outcomes = st.outcomes;
    out.awareCaptures = st.captures.filter((c) => c.aware).length;
    out.range = maxAudibleRange(alarmCall(PD), windMs);
    return out;
  }

  // Relatedness in the regression sense (Queller 1992): the correlation of a trait between coterie mates,
  // computed over all ordered pairs within coteries. Population-wide it is 0 by construction.
  function relatedness(live, key) {
    const z = live.map((a) => a.g[key]);
    const m = z.reduce((s, x) => s + x, 0) / z.length;
    const v = z.reduce((s, x) => s + (x - m) ** 2, 0) / z.length;
    if (v === 0) return 0;
    let num = 0, pairs = 0;
    for (let i = 0; i < live.length; i++) for (let j = 0; j < live.length; j++) {
      if (i === j || live[i].coterie !== live[j].coterie) continue;
      num += (z[i] - m) * (z[j] - m); pairs++;
    }
    return pairs ? num / pairs / v : 0;
  }

  // Wright-Fisher with global density regulation: every one of the N slots in the next generation draws a parent with
  // probability proportional to w. The offspring settles in its parent's coterie with probability PHILOPATRY, otherwise in a
  // random coterie; a coterie that is full (CAP_FACTOR x mean) sends it to a random coterie that is not.
  function reproduce(live, w) {
    const total = w.reduce((s, x) => s + x, 0);
    const parents = total > 0 ? live : live; // if everyone died or ate nothing, draw uniformly
    const weights = total > 0 ? w : live.map(() => 1);
    const cap = Math.ceil(o.CAP_FACTOR * o.COTERIE_SIZE);
    const sizes = new Array(o.COTERIES).fill(0);
    const next = [];
    for (let i = 0; i < N; i++) {
      const p = pick(parents, weights);
      let c = rng() < o.PHILOPATRY ? p.coterie : Math.floor(rng() * o.COTERIES);
      if (sizes[c] >= cap) { const open = sizes.map((s, j) => (s < cap ? j : -1)).filter((j) => j >= 0); c = open[Math.floor(rng() * open.length)]; }
      sizes[c]++;
      const g = {};
      for (const key of ['v', 'c', 'k']) g[key] = clamp01(p.g[key] + o.MUT_SD * gauss());
      next.push(newPD(c, g));
    }
    // a coterie emptied by chance is re-seeded at the next draw only through dispersal, as in a real colony
    pop = next;
  }

  return {
    runGeneration,
    get history() { return history; },
    get population() { return pop; },
    get others() { return others; },
    get centres() { return centres; },
    get gen() { return gen; },
    setWind(w) { windMs = w; },
    setOption(k, v) { o[k] = v; },
    options: o,
  };
}
