// People's bodies: smooth clothed figures lofted in code and walked by the vertex shader (hips, knees, ankles, shoulders, elbows).
// A person faces +x, feet at y = 0, about 1.75 m tall. One geometry serves a whole crowd: colours and stride come from each instance.
import * as THREE from 'three';
import { lit, NOMIRROR } from './shade.js';

const SHIRT = 0, PANTS = 1, SKIN = 2, HAIR = 3, SHOE = 4, GLOVE = 5, LENS = 6, FRAME = 7, WHITE = 8; // materials
const BODY = 0, LEG = 1, ARM = 3, HEAD = 5; // limbs (+1 for the other side)
let seed = 31;
const rnd = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };

class Figure {
  constructor(seg, sub) { Object.assign(this, { seg, sub, p: [], n: [], m: [], i: [] }); }
  // rings: [along, centre a, centre b, radius a, radius b, tilt]; along y the radii are x and z, along x they are y and z
  loft(rings, limb, mat, { axis = 'y', sq = 1, fold = 0, seg = this.seg, sub = this.sub } = {}) {
    const R = []; for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sub; k++) { const t = k / sub, g = j => rings[Math.max(0, Math.min(rings.length - 1, j))];
      R.push([0, 1, 2, 3, 4, 5].map(c => { const a = g(i - 1)[c] || 0, b = g(i)[c] || 0, d = g(i + 1)[c] || 0, e = g(i + 2)[c] || 0; return .5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t); })); }
    R.push([...rings[rings.length - 1], 0].slice(0, 6));
    const o = this.p.length / 3, P = [], I = [], y0 = rings[0][0], y1 = rings[rings.length - 1][0];
    for (const [y, a, b, ra, rb, tilt = 0] of R) for (let k = 0; k < seg; k++) { const w = k / seg * Math.PI * 2, c0 = Math.cos(w), s0 = Math.sin(w), e = v => Math.sign(v) * Math.abs(v) ** sq, f = 1 + fold * (Math.sin(w * 3 + y * 13 + 1) + .6 * Math.sin(w * 7 - y * 21)), c = e(c0) * Math.max(0, ra) * f, s = e(s0) * Math.max(0, rb) * f;
      axis === 'y' ? P.push(a + c, y + c0 * tilt, b + s) : P.push(y, Math.max(.002, a + c), b + s); }
    const nr = R.length; for (let r = 0; r < nr - 1; r++) for (let k = 0; k < seg; k++) { const a = r * seg + k, b = r * seg + (k + 1) % seg; I.push(a, b, a + seg, b, b + seg, a + seg); }
    for (const r of [0, nr - 1]) { const c = P.length / 3, v = [0, 0, 0]; for (let k = 0; k < seg; k++) for (let j = 0; j < 3; j++) v[j] += P[(r * seg + k) * 3 + j] / seg; P.push(...v); for (let k = 0; k < seg; k++) { const a = r * seg + k, b = r * seg + (k + 1) % seg; r ? I.push(a, b, c) : I.push(b, a, c); } }
    this.add(P, I, limb, mat, (axis === 'y') === (y1 > y0)); return o;
  }
  add(P, I, limb, mat, flip) {
    const o = this.p.length / 3, N = new Float32Array(P.length), v = k => [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]];
    if (flip) for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]];
    for (let i = 0; i < I.length; i += 3) { const a = v(I[i]), b = v(I[i + 1]), c = v(I[i + 2]), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) N[I[i + k] * 3 + j] += n[j]; }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; this.n.push(N[i] / l, N[i + 1] / l, N[i + 2] / l); this.m.push(limb, mat); }
    this.p.push(...P); for (const k of I) this.i.push(o + k);
  }
  ball(x, y, z, a, b, c, limb, mat, seg = 8) { this.loft([[-1, 0], [-.8, .6], [-.35, .94], [.35, .94], [.8, .6], [1, 0]].map(([t, r]) => [y + t * b, x, z, r * a, r * c]), limb, mat, { seg, sub: 1 }); }
  // one lock of hair: a tapering flat strand from the scalp, out a little, then down
  lock(dir, len, r, long) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z), S = V(dir.x * .100, 1.655 + dir.y * .108, dir.z * .083), j = () => (rnd() - .5), up = Math.max(0, dir.y), hz = up * (long ? .9 : 1.3) / (Math.hypot(dir.x, dir.z) + .05), D = V(dir.x * (.30 + hz) + j() * .5, -1 + .92 * up * up, dir.z * (.22 + hz) + j() * .5).normalize();
    const a = S.clone().addScaledVector(dir, -.01), b = S.clone().addScaledVector(dir, .012).addScaledVector(D, len * .25), c = b.clone().addScaledVector(D, len * .4).addScaledVector(dir, .006 - up * .006).add(V(0, -len * .16 * up, 0)), e = c.clone().addScaledVector(D, len * .42).add(V(j() * .03, -len * .30 * up, j() * .03));
    if (long) { c.y -= len * .18; e.set(c.x + j() * .02 + dir.x * .006, c.y - len * .5, c.z + j() * .02 + dir.z * .006); } // long hair hangs
    const pts = [a, b, c, e], rad = [r * .9, r, r * .72, r * .08], P = [], I = [], n = 5, t = V(0, 0, 0), s = V(0, 0, 0), q = V(0, 0, 0);
    pts.forEach((p, k) => { t.subVectors(pts[Math.min(3, k + 1)], pts[Math.max(0, k - 1)]).normalize(); s.crossVectors(t, dir).normalize(); q.crossVectors(s, t); for (let i = 0; i < n; i++) { const w = i / n * Math.PI * 2; P.push(p.x + (s.x * Math.cos(w) + q.x * Math.sin(w) * .45) * rad[k], p.y + (s.y * Math.cos(w) + q.y * Math.sin(w) * .45) * rad[k], p.z + (s.z * Math.cos(w) + q.z * Math.sin(w) * .45) * rad[k]); if (k) { const A = (k - 1) * n + i, B = (k - 1) * n + (i + 1) % n; I.push(A, B, A + n, B, B + n, A + n); } } });
    this.add(P, I, HEAD, HAIR, false);
  }
  geometry() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('aM', new THREE.Float32BufferAttribute(this.m, 2)); g.setIndex(this.i);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 1.6); return g;
  }
}

// opts: female, seg, sub, gloves, cargo, ruffle, locks (hair strand by strand), long, eyes ('glasses' | 'shades'),
// maid (a knee-length dress, apron and headpiece; the trouser colour is then the stockings), gown (a long dress)
export function bodyGeometry(o = {}) {
  const f = !!o.female, F = new Figure(o.seg || 8, o.sub || 1), w = f ? .88 : 1, sh = f ? .158 : .166, fold = o.sub > 1 ? .020 : 0;
  // top
  F.loft(f ? [[.885, 0, 0, .118, .176], [.96, 0, 0, .110, .162], [1.08, .004, 0, .098, .140], [1.19, .012, 0, .110, .152], [1.27, .020, 0, .120, .163], [1.36, .006, 0, .104, .172], [1.425, -.008, 0, .076, .135], [1.468, -.012, 0, .052, .074]]
    : [[.825, .002, 0, .134, .193], [.90, .001, 0, .128, .184], [.98, 0, 0, .119, .169], [1.07, 0, 0, .113, .159], [1.18, .004, 0, .118, .164], [1.29, .006, 0, .120, .174], [1.37, -.002, 0, .106, .174], [1.42, -.010, 0, .084, .140], [1.455, -.014, 0, .066, .096], [1.485, -.014, 0, .056, .064]], BODY, SHIRT, { sq: .86, fold });
  if (o.ruffle) { F.loft([[.90, 0, 0, .150, .212], [.97, 0, 0, .124, .180], [1.06, 0, 0, .102, .146]], BODY, SHIRT, { fold: .035 }); F.loft([[1.345, .010, 0, .138, .200], [1.385, .004, 0, .118, .186], [1.43, -.008, 0, .080, .138]], BODY, SHIRT, { fold: .035 }); }
  if (o.maid) {
    F.loft([[.500, 0, 0, .250, .285], [.530, 0, 0, .245, .280], [.70, 0, 0, .190, .235], [.88, 0, 0, .130, .185], [.99, 0, 0, .118, .164]], BODY, SHIRT, { fold: .045 }); F.loft([[.478, 0, 0, .245, .280], [.505, 0, 0, .256, .291], [.520, 0, 0, .247, .282]], BODY, WHITE, { fold: .05 });
    F.loft([[.560, .160, 0, .080, .150], [.72, .118, 0, .072, .135], [.90, .078, 0, .058, .115], [.985, .070, 0, .054, .110]], BODY, WHITE); F.loft([[.965, 0, 0, .126, .172], [1.005, 0, 0, .124, .170]], BODY, WHITE); F.loft([[1.0, .070, 0, .054, .086], [1.15, .068, 0, .060, .082], [1.29, .070, 0, .058, .076]], BODY, WHITE);
    for (const s of [1, -1]) { F.ball(-.150, 1.0, .065 * s, .030, .045, .062, BODY, WHITE); F.ball(-.160, .90, .035 * s, .012, .085, .024, BODY, WHITE); }
    F.loft([[1.744, .016, 0, .080, .088], [1.768, .022, 0, .078, .084], [1.800, .026, 0, .070, .076]], HEAD, WHITE, { fold: .05 }); F.loft([[1.425, .010, 0, .062, .070], [1.450, .006, 0, .060, .068]], BODY, WHITE);
  }
  if (o.gown) F.loft([[.045, 0, 0, .250, .270], [.20, 0, 0, .205, .225], [.50, 0, 0, .150, .180], [.74, 0, 0, .128, .176], [.90, 0, 0, .124, .180], [1.0, 0, 0, .108, .152]], BODY, SHIRT, { fold: .035 });
  // trousers and shoes
  F.loft([[.735, 0, 0, .030, .030], [.775, -.002, 0, .078, .100], [.83, -.004, 0, .098, .150], [.92, -.004, 0, .102, f ? .156 : .150], [1.0, 0, 0, .092, f ? .132 : .138]], BODY, PANTS, { sq: .9 });
  for (const [k, s] of [[0, 1], [1, -1]]) {
    const z = .088 * s, c = o.cargo ? 1.10 : f ? .84 : 1, L = LEG + k, A = ARM + k;
    F.loft([[.052, -.008, z, .058 * c, .060 * c], [.085, -.006, z, .068 * c, .066 * c], [.20, -.008, z, .072 * c, .069 * c], [.34, -.010, z, .078 * c, .073 * c], [.46, .002, z, .077 * c, .073 * c], [.52, .006, z, .080 * c, .075 * c], [.66, .002, z, .090 * c, .083 * c], [.80, 0, z * .98, .100 * (1 + (c - 1) * .4), .087], [.92, 0, z * .80, .090, .070]], L, PANTS, { fold: fold * 1.3, sq: .94 });
    if (o.cargo) F.loft([[.575, .004, z + .086 * s, .058, .010], [.585, .004, z + .088 * s, .064, .024], [.70, .004, z + .086 * s, .064, .022], [.715, .004, z + .086 * s, .066, .026], [.75, .004, z + .080 * s, .064, .020], [.757, .004, z + .076 * s, .058, .006]], L, PANTS, { sq: .45 });
    F.loft([[-.098, .046, z, .030, .022], [-.085, .052, z, .050, .038], [-.03, .056, z, .054, .042], [.04, .050, z, .047, .044], [.10, .040, z * 1.03, .038, .049], [.155, .032, z * 1.04, .030, .043], [.185, .026, z * 1.04, .018, .026]], L, SHOE, { axis: 'x', sq: .85 });
    // sleeve, arm, hand
    const x = sh * s, u = w;
    if (o.maid) { F.ball(-.004, 1.345, x + .006 * s, .074, .078, .066, A, SHIRT); F.loft([[1.262, 0, x + .020 * s, .062, .056], [1.285, 0, x + .018 * s, .064, .058]], A, WHITE); F.loft([[.862, .016, x + .062 * s, .032, .028], [.895, .014, x + .061 * s, .033, .029]], A, WHITE); }
    else F.loft([[1.165, 0, x + .042 * s, .064 * u, .058 * u], [1.21, 0, x + .037 * s, .066 * u, .058 * u], [1.30, 0, x + .020 * s, .068 * u, .058 * u], [1.375, -.002, x + .002 * s, .070 * u, .056 * u], [1.425, -.006, x - .030 * s, .056 * u, .042 * u], [1.455, -.010, x - .075 * s, .036, .030]], A, SHIRT, { fold: fold * 1.4 });
    F.loft([[.852, .016, x + .062 * s, .025 * u, .021 * u], [.90, .014, x + .061 * s, .029 * u, .024 * u], [1.02, .004, x + .056 * s, .041 * u, .035 * u], [1.12, 0, x + .050 * s, .040 * u, .037 * u], [1.24, 0, x + .036 * s, .046 * u, .043 * u]], A, SKIN);
    F.loft([[.665, .040, x + .058 * s, .008, .008], [.685, .038, x + .060 * s, .026, .014], [.73, .030, x + .062 * s, .038 * u, .020], [.78, .022, x + .063 * s, .041 * u, .021], [.82, .018, x + .063 * s, .035 * u, .021], [.862, .016, x + .062 * s, (o.gloves ? .032 : .024) * u, (o.gloves ? .028 : .020) * u]], A, o.gloves ? GLOVE : SKIN, { sq: .85 });
    if (o.sub > 1) F.loft([[.735, .066, x + .048 * s, .010, .010], [.77, .058, x + .050 * s, .014, .013], [.81, .036, x + .055 * s, .014, .014]], A, o.gloves ? GLOVE : SKIN, { seg: 7, sub: 2 });
  }
  // neck and head
  F.loft([[1.43, -.012, 0, .056 * w, .060 * w], [1.50, -.004, 0, .050 * w, .050 * w], [1.57, .004, 0, .052 * w, .050 * w]], HEAD, SKIN);
  F.loft([[1.520, .052, 0, .012, .014], [1.530, .044, 0, .044, .036], [1.560, .026, 0, .070, .055], [1.600, .012, 0, .088, .067], [1.645, .004, 0, .097, .074], [1.690, -.002, 0, .096, .075], [1.730, -.004, 0, .080, .064], [1.757, -.004, 0, .044, .036]], HEAD, SKIN, { sq: .95 });
  if (o.sub > 1) { F.ball(.100, 1.612, 0, .014, .016, .013, HEAD, SKIN); F.ball(.096, 1.632, 0, .009, .026, .008, HEAD, SKIN); for (const s of [1, -1]) F.ball(-.004, 1.622, .076 * s, .018, .031, .009, HEAD, SKIN); }
  // hair: a cap lower at the back than the brow, then strands or a long fall
  const hc = o.locks ? -.006 : 0;
  const hy = o.locks ? -.010 : 0; F.loft([[1.612, -.016, 0, .088 + hc, .080 + hc, .052], [1.640, -.013, 0, .101 + hc, .086 + hc, .040], [1.690, -.009, 0, .106 + hc, .087 + hc, .016], [1.735 + hy, -.007, 0, .092 + hc, .076 + hc, .006], [1.768 + hy, -.006, 0, .055, .046], [1.780 + hy, -.006, 0, .015, .013]], HEAD, HAIR);
  if (o.long && !o.locks) F.loft([[1.30, -.085, 0, .014, .062], [1.36, -.084, 0, .028, .082], [1.48, -.072, 0, .038, .090], [1.60, -.052, 0, .056, .092], [1.69, -.040, 0, .056, .084]], HEAD, HAIR);
  if (o.locks) for (let k = 0, n = o.locks; k < n; k++) { // strand by strand, leaving the face clear
    const y = 1 - (k + .5) / n * 1.42, a = k * 2.39996 + rnd() * .3, r = Math.sqrt(Math.max(0, 1 - y * y)), d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r); if (d.x > .30 && y < .45) continue; if (y < -.1 && d.x > -.1) continue;
    const back = Math.max(0, -d.x), len = o.long && d.x < .2 ? .10 + .30 * Math.max(0, .55 - y) * (.5 + back) + rnd() * .04 : (d.x > .2 ? .046 : .048 + back * .050) + rnd() * .030 + Math.max(0, y - .6) * (o.long ? .03 : .07); F.lock(d, len, .011 + rnd() * .008, o.long && d.x < .2);
  }
  if (o.eyes) {
    const dark = o.eyes === 'shades'; for (const s of [1, -1]) {
      F.loft([[1.618, .100, .034 * s, .003, .012], [1.626, .102, .034 * s, .005, .024], [1.646, .103, .034 * s, .005, .027], [1.656, .102, .034 * s, .003, .022]], HEAD, dark ? FRAME : LENS, { seg: 8, sub: 1 });
      F.loft([[-.010, 1.648, .0795 * s, .003, .003], [.050, 1.650, .0780 * s, .003, .003], [.100, 1.650, .0600 * s, .003, .003]], HEAD, FRAME, { axis: 'x', seg: 5, sub: 1 });
    }
    F.loft([[1.655, .104, 0, .003, .058], [1.660, .104, 0, .003, .056]], HEAD, FRAME, { seg: 8, sub: 1 });
  }
  return F.geometry();
}

// how an arm holds an umbrella, and where that puts the hand (root frame)
const UP = .55, BENT = 1.75;
// where a hand is for a shoulder and elbow angle, and how far the arm swings in across the body (side: 1 right, -1 left)
export function handAt(sh, el, side = 1, across = 0) {
  const x = Math.sin(sh) * .28 + Math.sin(sh + el) * .35, z = .060, c = Math.cos(across), s = Math.sin(across);
  return [x * c + z * s - .004, 1.40 - Math.cos(sh) * .28 - Math.cos(sh + el) * .35, side * (.166 + z * c - x * s)];
}
// what the arms are doing: whole numbers for iP's last value; the part after the point is how far through a swing (SWING) it is
export const POSES = { umbrella: 1, pistol: 2, rifle: 3, carry: 4, swing: 5, ride: 6, dance: 7, tray: 8, sit: 9, chute: 10, wave: 11, hold: 12, leap: 13 };
export const GRIP = { pistol: [1.50, .06, .22], rifle: [.25, 2.0, .42], carry: [.30, 1.0, .25], hold: [.20, .95, 0], swing: q => [2.45 - 1.90 * q, .75 - .63 * q, -.25 + .80 * q] }; // the right arm's shoulder, elbow and across, for the weapon models
export const HAND = [Math.sin(UP) * .28 + Math.sin(UP + BENT) * .35, 1.40 - Math.cos(UP) * .28 - Math.cos(UP + BENT) * .35, -.226];

const POSE = /* glsl */`
  attribute vec2 aM; varying vec3 vR, vCol; varying float vMat;
  #ifdef USE_INSTANCING
    attribute vec4 iA, iB, iC, iD, iP;
  #else
    uniform vec4 iA, iB, iC, iD, iP;
  #endif
  void turn(inout vec3 p, inout vec3 n, vec2 at, float a) { float c = cos(a), s = sin(a); mat2 m = mat2(c, s, -s, c); p.xy = m * (p.xy - at) + at; n.xy = m * n.xy; }
  // iP: stride phase, stride size, run (0 to 1), and what the arms (and seated legs) are doing: POSES above
  void pose(inout vec3 p, inout vec3 n) {
    float L = aM.x, ph = iP.x, A = iP.y, run = iP.z, y = p.y, W = floor(iP.w + .001), q = iP.w - W; bool second = L == 2. || L == 4.;
    if (L == 1. || L == 2.) { float f = second ? ph + 3.14159 : ph, th = A * sin(f) + run * .14, k = max(0., cos(f + .45)), kn = k * k * (A * 1.35 + run * .75) + A * .10 + run * .18;
      if (W == 6.) { th = 1.12; kn = 1.42; } else if (W == 9.) { th = 1.48; kn = 1.50; } else if (W == 10.) { th = .30; kn = .55; } else if (W == 13.) { th = second ? -.35 : 1.15; kn = second ? .85 : 1.25; } else if (W == 7.) { th += .16 * max(0., sin(f)); kn += .34 * max(0., sin(f)); }
      turn(p, n, vec2(-.008, .08), -(th - kn) * .55 * smoothstep(.13, .07, y)); turn(p, n, vec2(0., .50), -kn * smoothstep(.58, .42, y)); turn(p, n, vec2(0., .92), th * smoothstep(1.0, .80, y)); }
    else if (L == 3. || L == 4.) { float f = second ? ph : ph + 3.14159, sw = sin(f), sh = A * .72 * sw - run * .10, el = .20 + A * .30 + A * .35 * max(0., sw) + run * 1.15, ac = 0.;
      if (W == 1.) { if (second) { sh = ${UP.toFixed(3)}; el = ${BENT.toFixed(3)}; } }
      else if (W == 2.) { if (!second) { sh = ${GRIP.pistol[0].toFixed(3)}; el = ${GRIP.pistol[1].toFixed(3)}; ac = ${GRIP.pistol[2].toFixed(3)}; } }
      else if (W == 3.) { sh = second ? 1.35 : ${GRIP.rifle[0].toFixed(3)}; el = second ? .15 : ${GRIP.rifle[1].toFixed(3)}; ac = second ? .44 : ${GRIP.rifle[2].toFixed(3)}; }
      else if (W == 4.) { sh = second ? .62 : ${GRIP.carry[0].toFixed(3)}; el = second ? .62 : ${GRIP.carry[1].toFixed(3)}; ac = second ? .55 : ${GRIP.carry[2].toFixed(3)}; }
      else if (W == 5.) { if (!second) { sh = mix(2.45, .55, q); el = mix(.75, .12, q); ac = mix(-.25, .55, q); } }
      else if (W == 6.) { sh = .98; el = .30; ac = .10; }
      else if (W == 7.) { sh = 1.25 + .75 * sin(ph + (second ? 1.6 : 0.)); el = 1.05 + .45 * sin(ph * .5 + (second ? 0. : 2.)); ac = -.15; }
      else if (W == 8.) { if (second) { sh = .20; el = 1.38; } }
      else if (W == 9.) { sh = .55; el = .85; ac = .25; }
      else if (W == 13.) { sh = second ? 1.25 : -.75; el = .95; ac = -.12; }
      else if (W == 10.) { sh = 2.75; el = .18; ac = -.10; }
      else if (W == 12.) { if (!second) { sh = ${GRIP.hold[0].toFixed(3)}; el = ${GRIP.hold[1].toFixed(3)}; } }
      else if (W == 11.) { if (second) { sh = 2.35 + .12 * sin(ph); el = .55 + .35 * sin(ph); } }
      turn(p, n, vec2(0., 1.12), el * smoothstep(1.20, 1.04, y)); turn(p, n, vec2(-.004, 1.40), sh * smoothstep(1.47, 1.33, y));
      if (ac != 0.) { float g = second ? -1. : 1., a = ac * g * smoothstep(1.47, 1.33, y), c = cos(a), s = sin(a); mat2 m = mat2(c, -s, s, c); p.xz = m * (p.xz - vec2(-.004, .166 * g)) + vec2(-.004, .166 * g); n.xz = m * n.xz; } }
    if (L == 0. || L > 2.5) { turn(p, n, vec2(0., .92), -(run * .17 + A * .03 + (W == 6. ? .30 : 0.)) * smoothstep(.86, 1.16, y)); float t = sin(ph) * A * .16 * smoothstep(.95, 1.35, y) * (L == 5. ? .2 : 1.), c = cos(t), s = sin(t); p.xz = mat2(c, -s, s, c) * p.xz; n.xz = mat2(c, -s, s, c) * n.xz; }
    p.y -= .84 * (1. - cos(A * sin(ph))) - run * .05 * abs(cos(ph));
  }`;
const LOOK = /* glsl */`{
  float m = floor(vMat + .5); vec3 col = vCol, r = vR; float ro = .86, h = 0.;
  if (m == 0. || m == 1.) { // cloth: soft folds, and the weave dulling highlights
    #ifndef FINE
      col = mix(vec3(dot(col, vec3(.3, .55, .15))), col, .66) * .88; // the crowd dresses quieter than its palette
    #endif
    float g = texture2D(uNoise, vec2(r.z * 1.1 + r.x * .7 + r.y * .30, r.y * .55)).a, g2 = texture2D(uNoise, vec2(r.x + r.z, r.y * .6) * 1.9).g; h = m == 1. ? g * .018 + g2 * .009 : g * .006 + g2 * .004; col *= m == 1. ? .86 + .24 * g : .97 + .05 * g;
    if (m == 0.) { float w = smoothstep(1.20, .92, r.y), f = texture2D(uNoise, vec2(r.y * .85 + r.z * .28 + .13, (r.z - r.x) * .22)).a; h += f * .016 * w; col *= 1. - .08 * w * smoothstep(.60, .30, f); } // a tee gathers in creases above the hem
    if (m == 1.) col *= 1. - .45 * smoothstep(.055, .0, abs(r.z)) * step(.4, r.y) * step(r.y, .82);
    #ifdef PRINT
      if (m == 0. && r.x > .05) { vec2 q = vec2(r.z, r.y - 1.245); float b = smoothstep(.004, -.004, length(q * vec2(1., 1.15)) - .062), e = smoothstep(.003, -.003, length(vec2(abs(q.x) - .042, q.y - .055)) - .016); col = mix(col, vec3(.62, .25, .07), max(b, e)); col = mix(col, vec3(.02), smoothstep(.002, -.002, length(vec2(abs(q.x) - .024, q.y - .014)) - .006) + smoothstep(.003, -.003, length(vec2(q.x, (q.y + .018) * 1.5)) - .014)); }
    #endif
  } else if (m == 2. || m == 6.) { ro = m == 6. ? .12 : .52; col = mix(vec3(dot(col, vec3(.4, .45, .15))), col, .80) * vec3(.88, .90, .98); col *= .90 + .2 * texture2D(uNoise, r.yz * 2.3 + r.x).a; // skin, and a face seen from near
    if (r.y > 1.5 && r.x > .05) { float z = abs(r.z); vec2 e = vec2(z - .033, r.y - 1.637);
      float lid = smoothstep(1.2, .8, length((e + vec2(0., (z - .033) * -.10)) / vec2(.0150, .0046))), iris = smoothstep(1.2, .8, length(e / .0056)); col = mix(col, col * .62, smoothstep(1.7, .9, length(e / vec2(.019, .0105)))); col = mix(col, vec3(.26, .24, .22), lid); col = mix(col, vec3(.016, .010, .008), max(iris * lid, smoothstep(.0016, .0, abs(e.y - .0046 + e.x * e.x * 14.)) * step(abs(e.x), .0155)));
      col = mix(col, col * .22, smoothstep(1.2, .7, length(vec2(z - .035, r.y - 1.657 + (z - .035) * .12) / vec2(.022, .0042)))); col = mix(col, vec3(.30, .12, .10) * (.5 + col), smoothstep(1.2, .7, length(vec2(z, r.y - 1.572) / vec2(.023, .0062))) * .8); col *= 1. - .25 * smoothstep(.010, .0, abs(r.y - 1.590) + z * .5); }
    col *= 1. - .35 * smoothstep(1.535, 1.50, r.y) * step(1.4, r.y);
  } else if (m == 3.) { float s = texture2D(uNoise, vec2((r.z * 1.3 + r.x) * 9., r.y * .4)).r; col *= .55 + .9 * s; ro = .74; }
  else if (m == 4.) { ro = .55; col = r.y < .026 ? vec3(.42, .40, .37) : col * (.75 + .5 * texture2D(uNoise, r.xz * 3. + r.y).a); }
  else if (m == 8.) { ro = .8; col *= .82 + .22 * texture2D(uNoise, vec2(r.z + r.x, r.y) * 1.7).a; }
  else if (m == 5.) { ro = .60; h = texture2D(uNoise, r.zy * 2.).a * .006; }
  else { col = vec3(.012); ro = .25; }
  #ifdef FINE
    vec3 sx = -dFdx(vViewPosition), sy = -dFdy(vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
  #endif
  diffuseColor.rgb = col; roughnessFactor = ro; metalnessFactor = 0.;
}`;
export function bodyMaterial({ fine = false, print = false, uniforms = null } = {}) {
  const mat = new THREE.MeshStandardMaterial({ envMapIntensity: .9 }); mat.defines = { ...mat.defines }; if (fine) mat.defines.FINE = 1; if (print) mat.defines.PRINT = 1;
  lit(mat, sh => {
    if (uniforms) Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${POSE}`)
      .replace('#include <beginnormal_vertex>', `vec3 posed = position, objectNormal = normal; pose(posed, objectNormal); vR = position; vMat = aM.y; { vec3 c = aM.y == 0. ? iA.rgb : aM.y == 1. ? iB.rgb : aM.y == 2. || aM.y == 6. ? iC.rgb : aM.y == 3. ? iD.rgb : aM.y == 4. ? vec3(iB.a) : aM.y == 8. ? vec3(.88) : vec3(.10); vCol = c * c; }`)
      .replace('#include <begin_vertex>', 'vec3 transformed = posed;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vR, vCol; varying float vMat;').replace('#include <emissivemap_fragment>', LOOK);
  }, .5);
  mat.customProgramCacheKey = () => `human|${fine}|${print}|${!!uniforms}`;
  return mat;
}

// the dark where a body keeps the sky off wet ground
const soft = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -20, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
  vertexShader: `varying vec2 vQ; void main() { vQ = position.xz; vec4 p = vec4(position, 1.);\n#ifdef USE_INSTANCING\np = instanceMatrix * p;\n#endif\ngl_Position = projectionMatrix * modelViewMatrix * p; }`,
  fragmentShader: 'varying vec2 vQ; void main() { gl_FragColor = vec4(vec3(mix(.38, 1., smoothstep(.05, .5, length(vQ * vec2(1., 1.15))))), 1.); }' });
const disc = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, .02, 0);
export function footShadow(n) { const m = n ? new THREE.InstancedMesh(disc(), soft(), n) : new THREE.Mesh(disc(), soft()); m.layers.set(NOMIRROR); m.renderOrder = 6; return m; }

const hex = new THREE.Color();
export const code = (c, out, o = 0, a = 0) => { hex.set(c); out[o] = Math.sqrt(hex.r) * 255; out[o + 1] = Math.sqrt(hex.g) * 255; out[o + 2] = Math.sqrt(hex.b) * 255; out[o + 3] = a; return out; }; // square-rooted, so 8 bits are enough in the darks
