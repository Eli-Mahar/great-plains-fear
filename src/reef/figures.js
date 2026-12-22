// Caribbean reef biome: primitive-built figures for the swimming body plans (fish, eel, ray, shark, dolphin, lobster), used by look.js bodyParts()
// until a sculpted figure exists in src/models/ (MODELS falls back to these). Pure, no imports: look.js passes its PART tags in, so there is no
// import cycle. Rendering, not model; every proportion is illustrative. Part format is look.js bodyParts(): body-length units, x forward (nose at
// about +0.5), y left, z up, the lowest point near z = 0. TAIL parts pivot at the caudal peduncle and the shader swings them side to side
// (up and down for the dolphin, see view3d.js); WING_L / WING_R are the pectoral fins or the ray's disc margins; HEAD is the head.

const fract = (v) => v - Math.floor(v);

/** Part list for a reef appearance entry A (src/reef/appearance.js). PART is look.js's tag table. */
export function reefParts(A, PART) {
  const c = A.c, parts = [];
  const add = (shape, p, s, c2, r = [0, 0, 0], part = PART.BODY, pivot = p) => parts.push({ shape, p, s, r, c: c2, part, pivot });
  const col = (k) => (typeof k === 'string' ? c[k] ?? c.body : k);
  const EYE = 0x101010;
  if (A.plan === 'fish') return fish(A, add, col, PART, EYE, parts);
  if (A.plan === 'eel') {
    const zc = 0.05, n = 14, tailFrom = 8;
    const xAt = (i) => 0.42 - (0.92 * i) / (n - 1);
    const pivot = [xAt(tailFrom) + 0.04, 0, zc];
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), x = xAt(i);
      const rz = 0.05 * (1 - 0.55 * Math.max(0, u - 0.5) / 0.5) + 0.012, ry = rz * 0.85;
      add('ellipsoid', [x, 0.012 * Math.sin(u * 9), zc], [0.07, ry, rz], i % 2 ? c.body : c.dark, undefined, i >= tailFrom ? PART.TAIL : PART.BODY, i >= tailFrom ? pivot : undefined);
    }
    add('ellipsoid', [0.2, 0, zc - 0.012], [0.3, 0.04, 0.025], c.belly); // paler throat and belly
    add('ellipsoid', [0.47, 0, zc + 0.004], [0.08, 0.042, 0.048], c.body, undefined, PART.HEAD, [0.4, 0, zc]);
    add('cone', [0.56, 0, zc - 0.006], [0.028, 0.034, 0.045], c.body, [0, Math.PI / 2, 0], PART.HEAD, [0.4, 0, zc]); // snout
    for (const s of [1, -1]) add('ellipsoid', [0.5, s * 0.032, zc + 0.026], [0.011, 0.007, 0.011], EYE, undefined, PART.HEAD, [0.4, 0, zc]);
    add('ellipsoid', [0.0, 0, zc + 0.052], [0.42, 0.004, 0.012], c.dark); // low dorsal fin ridge
    return parts;
  }
  if (A.plan === 'ray') {
    add('ellipsoid', [0, 0, 0.05], [0.3, 0.16, 0.05], c.body); // central body, raised over the disc
    for (const s of [1, -1]) {
      const wing = s > 0 ? PART.WING_L : PART.WING_R, root = [0, s * 0.12, 0.04];
      add('ellipsoid', [0.0, s * 0.28, 0.04], [0.34, 0.24, 0.016], c.body, undefined, wing, root); // disc margin, flaps about the root
      add('ellipsoid', [0.0, s * 0.28, 0.027], [0.33, 0.23, 0.012], c.belly, undefined, wing, root); // pale underside
      add('ellipsoid', [0.2, s * 0.075, 0.093], [0.022, 0.022, 0.014], EYE);
      add('ellipsoid', [0.1, s * 0.1, 0.085], [0.02, 0.012, 0.01], c.dark); // spiracle
    }
    add('ellipsoid', [0.32, 0, 0.04], [0.12, 0.2, 0.035], c.body); // rounded front of the disc
    add('cone', [-0.7, 0, 0.035], [0.022, 0.022, 0.4], c.dark, [0, -Math.PI / 2, 0], PART.TAIL, [-0.3, 0, 0.035]); // whip tail
    return parts;
  }
  if (A.plan === 'shark') {
    const nurse = A.shape === 'nurse', zc = 0.085;
    const hw = nurse ? 0.085 : 0.07, hh = nurse ? 0.07 : 0.078;
    add('ellipsoid', [0.05, 0, zc], [0.4, hw, hh], c.body);
    add('ellipsoid', [0.07, 0, zc - hh * 0.4], [0.36, hw * 0.88, hh * 0.58], c.belly);
    add('ellipsoid', [0.37, 0, zc - 0.005], [0.14, hw * 0.95, hh * 0.78], c.body, undefined, PART.HEAD, [0.28, 0, zc]);
    add('cone', [0.5, 0, zc - 0.012], nurse ? [0.045, 0.07, 0.05] : [0.04, 0.05, 0.075], c.body, [0, Math.PI / 2, 0], PART.HEAD, [0.28, 0, zc]); // snout, blunt on the nurse
    for (const s of [1, -1]) {
      add('ellipsoid', [0.4, s * hw * 0.85, zc + 0.02], [0.012, 0.008, 0.012], EYE, undefined, PART.HEAD, [0.28, 0, zc]);
      if (nurse) add('cone', [0.47, s * 0.025, zc - 0.05], [0.006, 0.006, 0.018], c.dark, [0, 0, 0], PART.HEAD, [0.28, 0, zc]); // barbels
    }
    add('cone', [0.04, 0, zc + hh + 0.05], [nurse ? 0.05 : 0.06, 0.012, 0.06], c.fin, [0, -0.4, 0]); // first dorsal
    add('cone', [-0.2, 0, zc + hh * 0.7 + 0.025], [0.035, 0.01, 0.03], c.fin, [0, -0.4, 0]); // second dorsal
    for (const s of [1, -1]) add('ellipsoid', [0.14, s * (hw + 0.1), zc - 0.045], [nurse ? 0.07 : 0.09, 0.12, 0.008], c.fin, [0, 0, s * 0.5],
      s > 0 ? PART.WING_L : PART.WING_R, [0.16, s * hw * 0.8, zc - 0.035]); // pectoral fins
    const pv = [-0.34, 0, zc];
    add('ellipsoid', [-0.3, 0, zc], [0.12, 0.04, 0.045], c.body, undefined, PART.TAIL, pv); // peduncle
    add('ellipsoid', [-0.47, 0, zc + 0.075], [0.12, 0.01, 0.05], c.fin, [0, 0.6, 0], PART.TAIL, pv); // long upper caudal lobe
    add('ellipsoid', [-0.44, 0, zc - 0.03], [0.06, 0.008, 0.03], c.fin, [0, -0.5, 0], PART.TAIL, pv); // short lower lobe
    return parts;
  }
  if (A.plan === 'dolphin') {
    const zc = 0.12;
    add('ellipsoid', [0, 0, zc], [0.34, 0.1, 0.11], c.body);
    add('ellipsoid', [0.02, 0, zc - 0.045], [0.3, 0.09, 0.06], c.belly);
    add('ellipsoid', [0.33, 0, zc + 0.02], [0.12, 0.075, 0.08], c.body, undefined, PART.HEAD, [0.25, 0, zc]); // melon and head
    add('cone', [0.5, 0, zc - 0.012], [0.025, 0.032, 0.07], c.body, [0, Math.PI / 2, 0], PART.HEAD, [0.25, 0, zc]); // beak
    for (const s of [1, -1]) {
      add('ellipsoid', [0.36, s * 0.07, zc + 0.02], [0.012, 0.008, 0.012], EYE, undefined, PART.HEAD, [0.25, 0, zc]);
      add('ellipsoid', [0.18, s * 0.13, zc - 0.07], [0.06, 0.1, 0.01], c.dark, [0, 0, s * 0.6], s > 0 ? PART.WING_L : PART.WING_R, [0.2, s * 0.08, zc - 0.05]); // flippers
    }
    add('cone', [-0.03, 0, zc + 0.15], [0.05, 0.012, 0.06], c.dark, [0, -0.5, 0]); // dorsal fin
    const pv = [-0.28, 0, zc];
    add('ellipsoid', [-0.35, 0, zc], [0.14, 0.05, 0.07], c.body, undefined, PART.TAIL, pv); // tail stock
    add('ellipsoid', [-0.5, 0, zc], [0.04, 0.17, 0.008], c.dark, undefined, PART.TAIL, pv); // flukes: horizontal, beat up and down
    return parts;
  }
  if (A.plan === 'lobster') {
    add('ellipsoid', [0.1, 0, 0.1], [0.2, 0.1, 0.09], c.body); // carapace
    add('ellipsoid', [0.12, 0, 0.065], [0.17, 0.09, 0.05], c.belly);
    for (const s of [1, -1]) {
      add('ellipsoid', [0.28, s * 0.05, 0.16], [0.02, 0.02, 0.02], EYE);
      add('cyl', [0.62, s * 0.07, 0.15], [0.007, 0.007, 0.36], c.dark, [0, Math.PI / 2, 0]); // long antennae
      add('cyl', [0.42, s * 0.03, 0.14], [0.004, 0.004, 0.14], c.accent, [0, Math.PI / 2, 0]); // short antennules
    }
    const pv = [-0.05, 0, 0.09];
    for (let i = 0; i < 5; i++) add('ellipsoid', [-0.1 - 0.1 * i, 0, 0.085 - 0.004 * i], [0.06, 0.085 - 0.01 * i, 0.065 - 0.006 * i], i % 2 ? c.dark : c.body, undefined, PART.TAIL, pv); // abdomen
    add('ellipsoid', [-0.62, 0, 0.06], [0.06, 0.11, 0.01], c.accent, undefined, PART.TAIL, pv); // tail fan
    const legs = [[0.2, PART.LEG_FL, PART.LEG_FR], [0.1, PART.LEG_FL, PART.LEG_FR], [0.0, PART.LEG_HL, PART.LEG_HR], [-0.08, PART.LEG_HL, PART.LEG_HR]];
    for (const [x, tl, tr] of legs) for (const s of [1, -1]) add('cyl', [x, s * 0.13, 0.045], [0.009, 0.009, 0.05], c.dark, undefined, s > 0 ? tl : tr, [x, s * 0.1, 0.095]);
    return parts;
  }
  return parts;
}

function fish(A, add, col, PART, EYE, parts) {
  const c = A.c, D = A.depth, W = A.width, zc = D / 2;
  const prof = (x) => Math.sqrt(Math.max(0, 1 - ((x - 0.05) / 0.38) ** 2)); // body half-height and half-width profile along x
  const ry = (x) => (W / 2) * prof(x), rz = (x) => (D / 2) * prof(x);
  const headPat = (A.pat || []).find((p) => p.k === 'head');
  add('ellipsoid', [0.05, 0, zc], [0.38, W / 2, D / 2], c.body);
  add('ellipsoid', [0.05, 0, zc - D * 0.14], [0.34, W * 0.46, D * 0.34], c.belly); // paler belly
  add('ellipsoid', [-0.3, 0, zc], [0.14, W * 0.3, D * 0.3], c.body, undefined, PART.TAIL, [-0.4, 0, zc]); // caudal peduncle swings with the tail
  add('ellipsoid', [0.29, 0, zc + D * 0.02], [0.14, W * 0.47, D * 0.44], headPat ? c.accent : c.body, undefined, PART.HEAD, [0.18, 0, zc]);
  const hp = (shape, p, s, c2, r) => add(shape, p, s, c2, r, PART.HEAD, [0.18, 0, zc]);
  if (A.tube) hp('cyl', [0.43 + A.tube / 2, 0, zc], [W * 0.18, W * 0.18, A.tube / 2], c.body, [0, Math.PI / 2, 0]); // trumpetfish tube
  else if (A.snout) hp('cone', [0.42 + A.snout * 0.45, 0, zc - D * 0.03], [D * 0.14, W * 0.3, A.snout * 0.6], c.body, [0, Math.PI / 2, 0]);
  const e = A.eye || 0.025;
  for (const s of [1, -1]) hp('ellipsoid', [0.33, s * W * 0.4, zc + D * 0.1], [e, e * 0.6, e], EYE);
  // dorsal and anal fins
  if (!A.tube) {
    const sp = A.fan ? 0.3 : 0; // fan: the lionfish's tall dorsal spines (REEF-1; used until src/models/red-lionfish.js is registered in look.js)
    add('ellipsoid', [0.0, 0, zc + D * 0.5 + D * (0.05 + sp)], [0.2, 0.01, D * (0.17 + sp)], c.fin);
    add('ellipsoid', [-0.18, 0, zc - D * 0.5 - D * 0.02], [0.1, 0.01, D * 0.12], c.fin);
  } else {
    add('ellipsoid', [-0.22, 0, zc + D * 0.55], [0.08, 0.006, D * 0.35], c.fin);
    add('ellipsoid', [-0.22, 0, zc - D * 0.55], [0.08, 0.006, D * 0.35], c.fin);
  }
  const pf = A.fan ? [0.17, 0.1, 0.012] : [0.06, 0.035, 0.012]; // fan: broad pectoral fans
  for (const s of [1, -1]) add('ellipsoid', [0.15, s * (W / 2 + 0.015), zc - D * 0.08], pf, c.fin, [0, 0, s * (A.fan ? 0.9 : 0.3)],
    s > 0 ? PART.WING_L : PART.WING_R, [0.17, s * W * 0.4, zc - D * 0.08]); // pectoral fins, fanned
  // tail
  const th = A.tailH || D, pv = [-0.4, 0, zc], T = PART.TAIL;
  const lobeC = (s) => (A.lowerDark && s < 0 ? c.dark : c.fin);
  if (A.tail === 'fork' || A.tail === 'lunate') {
    const lun = A.tail === 'lunate';
    for (const s of [1, -1]) add('ellipsoid', [lun ? -0.5 : -0.49, 0, zc + s * th * (lun ? 0.3 : 0.27)], [lun ? 0.12 : 0.09, 0.008, th * (lun ? 0.22 : 0.28)], lobeC(s), [0, s * (lun ? 0.8 : 0.5), 0], T, pv);
  } else if (A.tail === 'truncate') add('box', [-0.45, 0, zc], [0.05, 0.007, th / 2], c.fin, undefined, T, pv);
  else add('ellipsoid', [-0.47, 0, zc], [0.08, 0.008, th / 2], c.fin, undefined, T, pv);
  // markings
  for (const p of A.pat || []) {
    if (p.k === 'bars' || p.k === 'rear') {
      const xs = p.k === 'rear' ? Array.from({ length: 6 }, (_, i) => p.x - i * 0.06) : p.xs, w = p.w || 0.035;
      for (const x of xs) if (x > -0.33) add('ellipsoid', [x, 0, zc], [w, ry(x) * 1.03, rz(x) * 1.03], col(p.c), undefined, x > 0.2 ? PART.HEAD : PART.BODY, [0.18, 0, zc]);
    } else if (p.k === 'stripe') {
      const dz = (p.z || 0) * D;
      for (let x = p.x0; x <= p.x1; x += 0.07) {
        const f = Math.sqrt(Math.max(0.05, 1 - (dz / Math.max(rz(x), 1e-3)) ** 2));
        for (const s of [1, -1]) add('ellipsoid', [x, s * ry(x) * f * 0.99, zc + dz], [0.06, 0.012, Math.max(0.006, D * 0.045)], col(p.c));
      }
    } else if (p.k === 'back') {
      for (let x = -0.28; x <= 0.32; x += 0.07) add('ellipsoid', [x, 0, zc + rz(x) * 0.92], [0.06, ry(x) * 0.5, rz(x) * 0.2], col(p.c));
    } else if (p.k === 'spots') {
      for (let i = 0; i < p.n; i++) {
        const x = -0.28 + 0.62 * fract(i * 0.6180339), side = i % 2 ? 1 : -1;
        const z = zc + (fract(i * 0.381966 + 0.2) - 0.5) * rz(x) * 1.5;
        const f = Math.sqrt(Math.max(0.05, 1 - ((z - zc) / Math.max(rz(x), 1e-3)) ** 2));
        add('ellipsoid', [x, side * ry(x) * f * 0.99, z], [0.025, 0.01, Math.max(0.012, D * 0.07)], col(p.c));
      }
    } else if (p.k === 'spot') {
      for (const s of [1, -1]) add('ellipsoid', [p.x + 0.04, s * W * 0.27, zc], [p.r, 0.012, p.r], col(p.c), undefined, PART.TAIL, pv);
    }
  }
  return parts;
}
