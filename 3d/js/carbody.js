// Car bodies: smooth curved panels lofted from a few design curves, with glass, lights, shut-lines, grilles and livery drawn
// by the shader so they stay sharp at any distance. The designs are the game's own; no maker's badge or model is copied.
import * as THREE from 'three';
import { lit, NOMIRROR } from './shade.js';
import { bikeMesh } from './bike.js';
import { busMesh } from './bus.js';

// ------------------------------------------------------------------ design curves: [x, value] pairs, nose at +x
const D = {
  sports: { // a long-bonnet fastback coupe
    hw: [[-2.30, .82], [-2.22, .895], [-2.02, .955], [-1.36, 1.0], [-.75, .945], [0, .915], [.7, .935], [1.38, .985], [1.85, .945], [2.12, .83], [2.28, .66]],
    sh: [[-2.30, .74], [-1.36, .82], [-.4, .71], [.6, .70], [1.38, .77], [2.0, .66], [2.28, .56]],
    by: [[-2.30, .935], [-2.0, .985], [-1.36, .985], [-.6, .905], [.4, .885], [1.0, .880], [1.5, .850], [2.0, .740], [2.28, .620]],
    bw: [[-2.30, .72], [-1.9, .80], [-1.36, .835], [-.6, .80], [.4, .80], [1.0, .80], [1.6, .77], [2.0, .67], [2.28, .50]],
    ry: [[-2.30, .955], [-2.05, 1.005], [-1.6, 1.085], [-1.1, 1.195], [-.6, 1.268], [-.15, 1.288], [.2, 1.262], [.6, 1.120], [1.0, .955], [1.3, .915], [1.8, .830], [2.28, .640]],
    rw: [[-2.30, .50], [-1.9, .53], [-1.4, .55], [-.8, .575], [0, .60], [.3, .63], [.7, .71], [1.0, .75], [1.4, .58], [2.28, .36]],
    lo: [[-2.30, .30], [-2.0, .20], [-1.0, .17], [1.0, .16], [2.0, .17], [2.28, .20]], xf: 1.38, xr: -1.36, wr: .350, ar: .400, zw: .90, ends: [-2.30, 2.28], mirror: [.62, .93, .86] },
  sedan: {
    hw: [[-2.34, .76], [-2.2, .86], [-1.9, .915], [-1.40, .935], [0, .925], [1.40, .925], [1.9, .895], [2.15, .80], [2.32, .62]],
    sh: [[-2.34, .80], [-1.4, .82], [0, .80], [1.4, .78], [2.0, .70], [2.32, .58]],
    by: [[-2.34, 1.000], [-1.9, 1.035], [-1.2, 1.010], [0, .970], [1.0, .950], [1.6, .905], [2.1, .790], [2.32, .680]],
    bw: [[-2.34, .66], [-1.8, .76], [-1.2, .80], [0, .80], [1.0, .79], [1.6, .75], [2.1, .62], [2.32, .46]],
    ry: [[-2.34, 1.015], [-1.95, 1.060], [-1.68, 1.085], [-1.25, 1.290], [-.85, 1.415], [-.3, 1.455], [.15, 1.430], [.5, 1.300], [.95, 1.060], [1.2, .985], [1.8, .895], [2.32, .700]],
    rw: [[-2.34, .50], [-1.75, .64], [-1.2, .60], [-.6, .575], [0, .59], [.4, .645], [.95, .745], [1.3, .62], [2.32, .34]],
    lo: [[-2.34, .30], [-2.0, .21], [0, .19], [2.0, .19], [2.32, .24]], xf: 1.40, xr: -1.40, wr: .335, ar: .382, zw: .825, ends: [-2.34, 2.32], mirror: [.72, 1.0, .85] },
  suv: {
    hw: [[-2.24, .80], [-2.1, .885], [-1.35, .935], [0, .925], [1.38, .935], [1.9, .90], [2.12, .82], [2.26, .66]],
    sh: [[-2.24, .86], [-1.4, .88], [0, .86], [1.4, .86], [2.0, .80], [2.26, .68]],
    by: [[-2.24, 1.10], [-1.4, 1.09], [0, 1.05], [1.0, 1.03], [1.6, 1.00], [2.05, .91], [2.26, .80]],
    bw: [[-2.24, .72], [-1.4, .81], [0, .81], [1.0, .80], [1.6, .77], [2.05, .66], [2.26, .50]],
    ry: [[-2.24, 1.22], [-2.12, 1.40], [-1.85, 1.585], [-1.0, 1.665], [-.2, 1.675], [.25, 1.640], [.6, 1.470], [.98, 1.180], [1.2, 1.085], [1.8, 1.005], [2.26, .815]],
    rw: [[-2.24, .62], [-1.8, .62], [-1, .62], [0, .625], [.4, .67], [.98, .76], [1.3, .64], [2.26, .36]],
    lo: [[-2.24, .36], [-1.9, .27], [0, .26], [2.0, .27], [2.26, .32]], xf: 1.36, xr: -1.34, wr: .365, ar: .415, zw: .83, ends: [-2.24, 2.26], mirror: [.74, 1.12, .87] },
  van: {
    hw: [[-2.42, .90], [-2.3, .965], [0, .975], [1.6, .97], [2.1, .93], [2.28, .84], [2.38, .70]],
    sh: [[-2.42, .95], [0, .95], [1.7, .92], [2.38, .76]],
    by: [[-2.42, 1.16], [0, 1.16], [1.5, 1.14], [2.0, 1.05], [2.38, .90]],
    bw: [[-2.42, .88], [0, .93], [1.5, .91], [2.0, .82], [2.38, .62]],
    ry: [[-2.42, 1.94], [-2.2, 2.02], [0, 2.05], [.9, 2.02], [1.25, 1.90], [1.75, 1.42], [2.0, 1.15], [2.2, 1.03], [2.38, .92]],
    rw: [[-2.42, .76], [0, .80], [.9, .79], [1.4, .81], [1.9, .80], [2.38, .46]],
    lo: [[-2.42, .34], [0, .28], [2.0, .27], [2.38, .32]], xf: 1.52, xr: -1.40, wr: .335, ar: .385, zw: .865, ends: [-2.42, 2.38], mirror: [1.42, 1.22, .99] },
};
function curve(P) { // monotone cubic through the points: smooth, with no overshoot
  const n = P.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return x => { if (x <= P[0][0]) return P[0][1]; if (x >= P[n - 1][0]) return P[n - 1][1]; let i = 0; while (x > P[i + 1][0]) i++;
    const h = P[i + 1][0] - P[i][0], t = (x - P[i][0]) / h, a = t * t, b = a * t; return P[i][1] * (2 * b - 3 * a + 1) + m[i] * h * (b - 2 * a + t) + P[i + 1][1] * (3 * a - 2 * b) + m[i + 1] * h * (b - a); };
}
const mix = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ geometry. uv = (x along the car, s): s 0-9 runs from sill to roof centre; 20+ are separate parts
class Parts {
  constructor() { this.p = []; this.n = []; this.u = []; this.i = []; }
  add(geo, code) { // a three.js primitive as one part
    const g = geo.index ? geo.toNonIndexed() : geo, o = this.p.length / 3, P = g.attributes.position.array, N = g.attributes.normal.array;
    for (let i = 0; i < P.length; i += 3) { this.p.push(P[i], P[i + 1], P[i + 2]); this.n.push(N[i], N[i + 1], N[i + 2]); this.u.push(P[i], code); this.i.push(o + i / 3); }
  }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setIndex(this.i); return g; }
}
function loft(d, nx, ns, out) {
  const f = {}; for (const k of ['hw', 'sh', 'by', 'bw', 'ry', 'rw', 'lo']) f[k] = curve(d[k]);
  const [xa, xb] = d.ends, xs = []; for (let i = 0; i <= nx; i++) xs.push(mix(xa, xb, i / nx));
  for (const c of [d.xf, d.xr]) for (const e of [-1, 1]) xs.push(c + e * d.ar * 1.001, c + e * d.ar * .985, c + e * d.ar * .93, c + e * d.ar * .8); xs.sort((a, b) => a - b);
  const section = x => {
    const w = f.hw(x), sh = f.sh(x), by = f.by(x), bw = f.bw(x), ry = f.ry(x), rw = Math.min(f.rw(x), bw), rl = Math.max(by + .005, ry - .032 - .05 * Math.max(0, ry - by - .1)); let lo = f.lo(x), arch = 0;
    for (const c of [d.xf, d.xr]) { const q = (x - c) / d.ar; if (Math.abs(q) < 1) { const a = d.wr + Math.sqrt(1 - q * q) * d.ar; if (a > lo) { lo = a; arch = 1; } } }
    lo = Math.min(lo, sh - .02); const lip = arch ? .012 : 0, h = sh - lo;
    return [[w * (arch ? .985 : .90) + lip, lo], [w * (arch ? .992 : .965) + lip, lo + h * .16], [w * .982 + lip * .6, lo + h * .52], [w, sh], [mix(w, bw, .42), mix(sh, by, .72)], [bw, by], [mix(bw, rw, .46), mix(by, rl, .56)], [rw, rl], [rw * .56, ry - .006], [0, ry]];
  };
  const at = (S, s) => { // Catmull-Rom round the section, mirrored at the centre line
    const i = Math.min(8, Math.floor(s)), t = s - i, g = k => k < 0 ? [2 * S[0][0] - S[1][0], 2 * S[0][1] - S[1][1]] : k > 9 ? [-S[8][0], S[8][1]] : S[k], a = g(i - 1), b = g(i), c = g(i + 1), e = g(i + 2), T = .5 * .86;
    return [0, 1].map(j => { const m0 = (c[j] - a[j]) * T, m1 = (e[j] - b[j]) * T, t2 = t * t, t3 = t2 * t; return b[j] * (2 * t3 - 3 * t2 + 1) + m0 * (t3 - 2 * t2 + t) + c[j] * (3 * t2 - 2 * t3) + m1 * (t3 - t2); }); };
  const rows = xs.map(x => { const S = section(x); return Array.from({ length: ns + 1 }, (_, k) => { const s = k / ns * 9, q = at(S, s); return [x, q[1], Math.max(0, q[0]), s]; }); });
  // rounded end caps
  const cap = (row, x, dir) => [.97, .90, .76, .5, .2, 0].map((k, j) => { const cy = (row[0][1] + row[ns][1]) / 2; return row.map(p => [x + dir * [.022, .038, .050, .058, .060, .060][j], cy + (p[1] - cy) * k, p[2] * k, 9.5]); });
  const all = [...cap(rows[0], xa, -1).reverse(), ...rows, ...cap(rows[rows.length - 1], xb, 1)], nr = all.length, o = out.p.length / 3, stride = 2 * ns + 1;
  for (const r of all) { for (let k = 0; k < ns; k++) { out.p.push(r[k][0], r[k][1], r[k][2]); out.u.push(r[k][0], r[k][3]); } for (let k = ns; k >= 0; k--) { out.p.push(r[k][0], r[k][1], -r[k][2]); out.u.push(r[k][0], r[k][3]); } }
  const I = []; for (let i = 0; i < nr - 1; i++) for (let k = 0; k < stride - 1; k++) { const a = o + i * stride + k, b = a + 1, c = a + stride, e = c + 1; I.push(a, c, b, b, c, e); }
  // smooth normals from the surface itself
  const N = new Float32Array((all.length * stride) * 3), P = out.p, A = new THREE.Vector3(), B = new THREE.Vector3(), V = k => new THREE.Vector3(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
  for (let i = 0; i < I.length; i += 3) { const a = V(I[i]), b = V(I[i + 1]), c = V(I[i + 2]); A.subVectors(b, a); B.subVectors(c, a); A.cross(B); for (const k of [I[i], I[i + 1], I[i + 2]]) { N[(k - o) * 3] += A.x; N[(k - o) * 3 + 1] += A.y; N[(k - o) * 3 + 2] += A.z; } }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; out.n.push(N[i] / l, N[i + 1] / l, N[i + 2] / l); }
  out.i.push(...I);
  // close the bumper ends underneath, then a flat floor between them
  const under = (list, code, nx, ny, flat) => { const fo = out.p.length / 3; list.forEach((r, i) => { for (const z of [r[0][2], -r[0][2]]) { out.p.push(r[0][0], flat ?? r[0][1], z); out.n.push(nx, ny, 0); out.u.push(r[0][0], code); } if (i) { const a = fo + i * 2 - 2; out.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }); };
  under(all.slice(0, 7), 9.5, -1, 0); under(all.slice(nr - 7), 9.5, 1, 0); under(rows.filter(r => r[0][0] > xa + .3 && r[0][0] < xb - .3), 20, 0, -1, Math.min(...rows.map(r => r[0][1])) + .01);
}
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const ball = (a, b, c, x, y, z, n = 10) => new THREE.SphereGeometry(1, n, Math.ceil(n * .7)).scale(a, b, c).translate(x, y, z);
const BLACK = 20, METAL = 21, PAINT = 22, RED = 23, BLUE = 24, SIGN = 25, LAMP = 26;

function bodyGeometry(shape, type, fine, plain) { // plain: fewer panels, for the many cars that stand in car parks
  const d = D[shape], out = new Parts(); loft(d, fine ? 84 : plain ? 14 : 40, fine ? 34 : plain ? 9 : 18, out);
  out.add(box(d.ends[1] - d.ends[0] - .5, .42, 1.16, 0, .40, 0), BLACK); // underbody, so you can't see through the wheel arches
  for (const c of [d.xf, d.xr]) for (const s of [1, -1]) { const g = new THREE.CylinderGeometry(d.ar * 1.01, d.ar * 1.01, .34, 18, 1, true, 0, Math.PI * 2).rotateX(Math.PI / 2).translate(c, d.wr, s * (d.zw - .10)); const n = g.attributes.normal.array, ix = g.index.array; for (let i = 0; i < n.length; i++) n[i] = -n[i]; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; out.add(g, BLACK); }
  const [mx, my, mz] = d.mirror; for (const s of [1, -1]) { out.add(ball(.075, .062, .105, mx, my + .05, s * (mz + .10)), PAINT); out.add(box(.05, .025, .16, mx + .01, my + .005, s * (mz - .01)), BLACK); }
  if (type === 'sports') {
    out.add(box(.13, .016, 1.20, -2.262, .972, 0).rotateZ(0), BLACK); // tail lip
    for (const z of [.56, .44, -.44, -.56]) out.add(new THREE.CylinderGeometry(.042, .042, .12, 12).rotateZ(Math.PI / 2).translate(-2.315, .372, z), METAL);
    for (const z of [-.3, -.15, 0, .15, .3]) out.add(box(.10, .09, .012, -2.33, .32, z), BLACK);
  }
  if (type === 'police') { out.add(box(.30, .035, 1.22, -.28, 1.475, 0), BLACK); for (const [z, c] of [[.46, RED], [.26, RED], [-.26, BLUE], [-.46, BLUE]]) out.add(box(.27, .085, .17, -.28, 1.53, z), c); out.add(box(.27, .085, .28, -.28, 1.53, 0), LAMP); }
  if (type === 'taxi') out.add(box(.18, .13, .56, -.2, 1.535, 0), SIGN);
  if (shape === 'suv') for (const s of [1, -1]) out.add(box(1.9, .03, .035, -.75, 1.685, s * .60), METAL);
  return out.geometry();
}
function wheelGeometry(shape, fine) { // four wheels in one mesh; each vertex knows its hub, so the shader can spin and steer them
  const d = D[shape], W = new Parts(), r = d.wr, hub = [], n = fine ? 28 : 14;
  for (const [c, f] of [[d.xf, 1], [d.xr, 0]]) for (const s of [1, -1]) {
    const start = W.p.length / 3, w = shape === 'sports' ? .125 : .105, L = new THREE.LatheGeometry([[r * .70, -w], [r * .93, -w], [r, -w * .72], [r, w * .72], [r * .93, w], [r * .74, w * .98], [r * .72, w * .86]].map(([a, b]) => new THREE.Vector2(a, b)), n).rotateX(Math.PI / 2 * s);
    W.add(L, BLACK); W.add(new THREE.CylinderGeometry(r * .72, r * .72, w * 1.1, n, 1, true).rotateX(Math.PI / 2), 28); W.add(new THREE.RingGeometry(r * .665, r * .735, n).rotateY(s > 0 ? 0 : Math.PI).translate(0, 0, s * w * .88), METAL);
    W.add(new THREE.CircleGeometry(r * .5, 16).rotateY(s > 0 ? 0 : Math.PI).translate(0, 0, s * w * .12), 27); W.add(new THREE.CircleGeometry(r * .72, 16).rotateY(s > 0 ? 0 : Math.PI).translate(0, 0, -s * w * .3), 28);
    const k = fine ? 5 : 5; for (let i = 0; i < k; i++) for (const o of [-.16, .16]) W.add(new THREE.BoxGeometry(r * .60, .020, .022).translate(r * .38, 0, s * w * .72).rotateZ(i / k * Math.PI * 2 + o), METAL);
    W.add(new THREE.CylinderGeometry(r * .13, r * .15, .04, 10).rotateX(Math.PI / 2).translate(0, 0, s * w * .72), METAL);
    for (let i = start; i < W.p.length / 3; i++) hub.push(c, r, s * (d.zw - .015), f);
  }
  const g = W.geometry(); g.setAttribute('hub', new THREE.Float32BufferAttribute(hub, 4)); g.computeBoundingSphere(); g.boundingSphere.radius = 3; g.boundingSphere.center.set(0, .4, 0); return g;
}

// ------------------------------------------------------------------ paint, glass and light, drawn on the body in its own coordinates
const SHAPE = { sports: 0, sedan: 1, suv: 2, van: 3 };
export const BAR = { red: { value: new THREE.Color(1, .1, .1) }, blue: { value: new THREE.Color(.1, .2, 1) } }; // police light bars, blinked by main.js
let livery = null;
function policeText() { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#fff'; g.font = '800 104px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('POLICE', 256, 68, 490);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t; }
let plate = null;
function plateText() { const c = document.createElement('canvas'); c.width = 256; c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, 256, 512); g.fillStyle = '#f2f2f2'; g.font = '700 46px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  ['LC 1965 S', 'LC 2741 K', 'LC 808 H', 'LC 5523 M', 'LC 377 A', 'LC 9016 T', 'LC 4182 E', 'LC 6630 B'].forEach((t, i) => g.fillText(t, 128, 34 + i * 64, 236)); // made-up numbers; the first is yours
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t; }

const DETAIL = /* glsl */`
  float ln(float d, float w) { float a = fwidth(d); return 1. - smoothstep(w, w + a * 1.2, abs(d)); }
  float gt(float d) { float a = fwidth(d) * .8 + 1e-5; return smoothstep(-a, a, d); }
  float bx(float x, float a, float b) { return gt(x - a) * gt(b - x); }`;
const PAINTWORK = /* glsl */`{
  float X = vPS.x, s = vPS.y, y = vO.y, az = abs(vO.z); vec3 col = uBody; float ro = uGloss.x, me = uGloss.y; vec3 em = vec3(0.);
  if (s < 10.) {
    float cap = step(9.4, s), sd = 1. - cap, rear = step(X, 0.), gl = 0., trim = 0., gap = 0.;
    #if SHAPE == 0
      float side = bx(s, 5.22, 6.80) * gt(X + 1.22 - (s - 5.2) * .25) * gt(.74 - (s - 5.2) * .30 - X), ws = gt(s - 7.06) * bx(X, .20, 1.0), rg = gt(s - 7.30 - .4 * smoothstep(-1.2, -1.9, X)) * bx(X, -1.90, -.74);
      trim = max(bx(s, 5.02, 6.95) * gt(X + 1.34 - (s - 5.2) * .25) * gt(.86 - (s - 5.2) * .30 - X), max(gt(s - 6.95) * bx(X, .16, 1.07), gt(s - 7.2 - .4 * smoothstep(-1.2, -1.9, X)) * bx(X, -1.95, -.70)));
      gap = max(ln(X - .56 + (y - .6) * .10, .004) * bx(s, .9, 5.), ln(X + .70 - (y - .6) * .35, .004) * bx(s, .9, 5.)); gap = max(gap, ln(s - 5.75, .012) * bx(X, 1.10, 2.02)); gap = max(gap, ln(X - 2.02 + az * .12, .004) * gt(s - 5.75)); gap = max(gap, ln(s - 6.2, .012) * bx(X, -2.2, -1.95));
      float vent = bx(X + y * .5, 1.10, 1.30) * bx(y, .50, .68) * bx(s, 1., 3.4);
      float lampF = bx(X, 1.80, 2.16) * bx(s, 4.15 + (2.16 - X) * .5, 5.05), drl = ln(s - 4.32 - (2.16 - X) * .5, .07) * bx(X, 1.80, 2.16);
    #elif SHAPE == 3
      float side = bx(s, 5.25, 6.72) * bx(X, .62, 1.50 - (s - 5.2) * .22), ws = gt(s - 7.05) * bx(X, 1.12, 1.98), rg = cap * rear * bx(y, 1.25, 1.75) * gt(.62 - az);
      trim = max(bx(s, 5.08, 6.86) * bx(X, .54, 1.58 - (s - 5.2) * .22), gt(s - 6.95) * bx(X, 1.06, 2.04));
      gap = max(ln(X - .52, .005), max(ln(X + 1.0, .005), ln(X - 1.60, .005))) * bx(s, .6, 6.9); gap = max(gap, ln(s - 3.6, .03) * bx(X, -2.3, .5)); float vent = 0.;
      float lampF = bx(X, 2.08, 2.36) * bx(s, 3.4, 4.7), drl = lampF * .4;
    #else
      #if SHAPE == 1
        float f0 = -1.42, f1 = .80, w0 = .40, w1 = 1.0, r0 = -1.66, r1 = -.98;
      #else
        float f0 = -1.86, f1 = .82, w0 = .46, w1 = 1.02, r0 = -9., r1 = -9.;
      #endif
      float side = bx(s, 5.22, 6.80) * gt(X - f0 - (s - 5.2) * .22) * gt(f1 - (s - 5.2) * .28 - X), ws = gt(s - 7.05) * bx(X, w0, w1), rg = gt(s - 7.05) * bx(X, r0, r1);
      trim = max(bx(s, 5.05, 6.94) * gt(X - f0 + .09 - (s - 5.2) * .22) * gt(f1 + .09 - (s - 5.2) * .28 - X), max(gt(s - 6.95) * bx(X, w0 - .04, w1 + .06), gt(s - 6.95) * bx(X, r0 - .05, r1 + .04)));
      #if SHAPE == 2
        rg = rear * gt(-1.80 - X) * bx(y, 1.16, 1.56) * gt(.66 - az); trim = max(trim, rear * gt(-1.80 - X) * bx(y, 1.12, 1.60) * gt(.70 - az));
      #endif
      side *= 1. - max(ln(X + .18, .030), ln(X + 1.12, .022)); gap = max(max(ln(X - .86 + (y - .6) * .08, .004), ln(X + .18, .004)), ln(X + 1.10 - (y - .6) * .30, .004)) * bx(s, .8, 5.); gap = max(gap, ln(s - 5.8, .012) * bx(X, 1.1, 2.06)); gap = max(gap, ln(X - 2.06 + az * .12, .004) * gt(s - 5.8)); float vent = 0.;
      float lampF = bx(X, 1.84, 2.22) * bx(s, 3.75 + (2.2 - X) * .9, 5.0), drl = ln(s - 4.0 - (2.2 - X) * .9, .09) * bx(X, 1.84, 2.22);
      col *= 1. - .0 * s; float hdl = max(bx(X, .02 - .16, .02 + .02), bx(X, -.94 - .16, -.92)) * bx(y, .835, .860) * sd; col = mix(col, vec3(.35), hdl * .7);
    #endif
    gl = max(side, max(ws, rg));
    col = mix(col, vec3(.010), max(trim, vent * .9)); ro = mix(ro, .35, trim); me = mix(me, 0., trim);
    col = mix(col, vec3(.004), gap * .9 * (1. - gl)); ro = mix(ro, .8, gap);
    float sill = gt(lowY - y) * sd; col = mix(col, vec3(.012), sill); ro = mix(ro, .6, sill); me *= 1. - sill;
    // nose: grille, lower intake, lamps
    float fr = step(1.9, X), gr = fr * step(.5, normalO.x) * bx(y, grl.x, grl.y) * gt(grl.z - az - (grl.y - y) * .25);
    if (gr > .01) { float mesh = step(.35, fract(y * 38.)) * .6 + .4 * step(.2, fract(vO.z * 30.)); col = mix(col, vec3(.018) * mesh, gr); ro = mix(ro, .45, gr); }
    float hl = lampF * (1. - cap); col = mix(col, vec3(.02), hl); ro = mix(ro, .08, hl); em += vec3(1., .93, .80) * hl * uLit * (drl * 7. + 1.6 * smoothstep(.10, .02, abs(fract(X * 9.) - .5) * .25));
    // tail: a dark band carrying LED strips, the plate, the diffuser
    float bk = step(X, tail.x) * step(normalO.x, -.15), band = bk * bx(y, tail.y - tail.w * 1.5, tail.y + tail.w * 1.5) * gt(tail.z + .03 - az), strip = bk * bx(y, tail.y - tail.w * .62, tail.y + tail.w * .62) * bx(az, tailIn, tail.z);
    #if SHAPE == 0
      col = mix(col, vec3(.008), band); ro = mix(ro, .12, band); me *= 1. - band; em += vec3(1., .035, .045) * (strip * (2.6 + 9. * uBrake) + band * ln(y - tail.y, .004) * step(az, tailIn) * .9) * uLit;
    #else
      col = mix(col, vec3(.10, .006, .006), strip); ro = mix(ro, .10, strip); me *= 1. - strip; float cell = .35 + .65 * step(.22, abs(fract(az * 14.) - .5) * 2.) ; em += vec3(1., .04, .05) * strip * cell * (1.1 + 7. * uBrake) * uLit * (.45 + .9 * ln(y - tail.y + tail.w * .3, tail.w * .18));
    #endif
    float dif = bk * gt(tail.y - tailLo - y); col = mix(col, vec3(.010), dif); ro = mix(ro, .55, dif); me *= 1. - dif;
    vec2 pu = vec2(vO.z / .50 + .5, (y - plateY) / .115 + .5); if (abs(pu.x - .5) < .5 && abs(pu.y - .5) < .5 && abs(normalO.x) > .5) { float f = X < 0. ? pu.x : 1. - pu.x; col = texture2D(uPlate, vec2(f, 1. - (uNo + 1. - clamp(pu.y, .02, .98)) / 8.)).rgb * .7; ro = .45; me = 0.; em += col * .30 * uLit; }
    float br3 = rg * bx(y, brk.x, brk.x + .018) * gt(brk.y - az) * step(X, 0.); em += vec3(1., .03, .04) * br3 * uBrake * 9.; // the high brake light
    #ifdef POLICE
      vec2 sdv = vec2(X, y); float sw = bx(X - y * .55, -1.42, -1.12) + bx(X - y * .55, -1.06, -.98); float sdm = step(.45, abs(normalO.z)) * bx(y, .30, .95); col = mix(col, vec3(.010, .035, .22), clamp(sw, 0., 1.) * sdm * (1. - gl));
      col = mix(col, vec3(.010, .035, .22), bx(y, .46, .50) * bx(X, -.95, 1.0) * step(.45, abs(normalO.z)));
      vec2 tu = vec2((vO.z > 0. ? X : -X) * .92 + (vO.z > 0. ? .40 : .60), (y - .56) / .235); tu.x = (vO.z > 0. ? (X + .52) : (.62 - X)) / 1.14; if (tu.x > 0. && tu.x < 1. && tu.y > 0. && tu.y < 1. && abs(normalO.z) > .45) col = mix(col, vec3(.010, .035, .22), texture2D(uText, tu).r);
    #endif
    col = mix(col, vec3(.010, .014, .017), gl); ro = mix(ro, .035, gl); me = mix(me, .0, gl); glassy = gl;
  } else if (s < 20.5) { col = vec3(.010); ro = .7; me = 0.; }
  else if (s < 21.5) { col = vec3(.42, .43, .45); ro = .28; me = .9; }
  else if (s < 22.5) { }
  else if (s < 23.5) { col = vec3(.08, .004, .004); ro = .1; em = uBarR; }
  else if (s < 24.5) { col = vec3(.004, .01, .08); ro = .1; em = uBarB; }
  else if (s < 25.5) { col = vec3(.5); em = vec3(1.0, .80, .42) * .85 * uLit; }
  else if (s < 26.5) { col = vec3(.3); ro = .2; em = (uBarR + uBarB) * .10; }
  else if (s < 27.5) { col = vec3(.22); ro = .35; me = .8; }
  else { col = vec3(.006); ro = .8; me = 0.; }
  diffuseColor.rgb = col; roughnessFactor = ro; metalnessFactor = me; totalEmissiveRadiance = em;
}`;

function carMaterial(shape, type, color) {
  const fine = type === 'sports', M = fine ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial, d = D[shape], c = new THREE.Color(color).multiplyScalar(type === 'police' ? .60 : fine ? 1 : .82);
  const mat = new M({ envMapIntensity: 1.15, ...(fine ? { clearcoat: 1, clearcoatRoughness: .04 } : {}) });
  const tail = { sports: [-2.0, .835, .86, .026], sedan: [-2.05, .885, .84, .052], suv: [-2.0, 1.00, .84, .060], van: [-2.2, .90, .90, .11] }[shape], tin = { sports: .24, sedan: .46, suv: .56, van: .74 }[shape];
  const grl = { sports: [.24, .50, .58], sedan: [.40, .64, .56], suv: [.48, .76, .58], van: [.44, .70, .56] }[shape], brk = { sports: [1.165, .30], sedan: [1.36, .22], suv: [1.50, .22], van: [1.70, .2] }[shape];
  livery = livery || policeText(); plate = plate || plateText();
  const u = mat.userData.u = { uBody: { value: c }, uGloss: { value: new THREE.Vector2(fine ? .32 : .17, fine ? .80 : type === 'police' ? .0 : .30) }, uBrake: { value: 0 }, uLit: { value: 1 }, uBarR: BAR.red, uBarB: BAR.blue, uText: { value: livery }, uPlate: { value: plate }, uNo: { value: fine ? 0 : 1 + Math.floor(Math.random() * 7) },
    tail: { value: new THREE.Vector4(...tail) }, grl: { value: new THREE.Vector3(...grl) }, brk: { value: new THREE.Vector2(...brk) } };
  mat.defines = { ...mat.defines, SHAPE: SHAPE[shape] }; if (type === 'police') mat.defines.POLICE = 1;
  const extra = `uniform vec3 uBody, uBarR, uBarB, grl; uniform vec2 uGloss, brk; uniform vec4 tail; uniform float uBrake, uLit, uNo; uniform sampler2D uText, uPlate; varying vec2 vPS; varying vec3 vO, vNO;
    const float tailIn = ${tin.toFixed(2)}, tailLo = ${(shape === 'sports' ? .34 : shape === 'van' ? .42 : .46).toFixed(2)}, lowY = ${(d.lo[2][1] + .075).toFixed(3)}, plateY = ${(shape === 'sports' ? .56 : shape === 'sedan' ? .66 : .74).toFixed(2)}; ${DETAIL}`;
  lit(mat, sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPS; varying vec3 vO, vNO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPS = uv; vO = position; vNO = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${extra}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nvec3 normalO = normalize(vNO); float glassy = 0.;\n${PAINTWORK}`)
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vec3(0.);');
  }, .5);
  mat.customProgramCacheKey = () => `car|${shape}|${type === 'police'}|${fine}`;
  return mat;
}
const wheelMat = () => {
  const mat = new THREE.MeshStandardMaterial({ envMapIntensity: 1 }), u = mat.userData.u = { uSpin: { value: 0 }, uSteer: { value: 0 } };
  lit(mat, sh => {
    Object.assign(sh.uniforms, u);
    const spin = v => `{ float a = uSpin, c = cos(a), s = sin(a); ${v}.xy = mat2(c, s, -s, c) * ${v}.xy; a = uSteer * hub.w; c = cos(a); s = sin(a); ${v}.xz = mat2(c, -s, s, c) * ${v}.xz; }`;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 hub; uniform float uSpin, uSteer; varying float vPart;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${spin('objectNormal')}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvPart = uv.y; ${spin('transformed')} transformed += hub.xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPart;').replace('#include <emissivemap_fragment>', `
      { float p = vPart; diffuseColor.rgb = p < 20.5 ? vec3(.011) : p < 21.5 ? vec3(.20, .21, .23) : p < 27.5 ? vec3(.16) : vec3(.004); roughnessFactor = p < 20.5 ? .55 : p < 21.5 ? .25 : p < 27.5 ? .4 : .9; metalnessFactor = p > 20.5 && p < 27.6 ? .85 : 0.; }`);
  }, .5);
  mat.customProgramCacheKey = () => 'wheel';
  return mat;
};

// soft shadow under a car: overcast light leaves only the dark where the sky can't reach
let shadowMat = null;
const shadowGeo = new THREE.PlaneGeometry(5.7, 2.9).rotateX(-Math.PI / 2).translate(0, .035, 0);
function contactShadow() {
  shadowMat = shadowMat || new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -20, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    vertexShader: 'varying vec2 vQ; void main() { vQ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 vQ; void main() { vec2 q = abs(vQ) - vec2(2.0, .72); float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.); gl_FragColor = vec4(vec3(mix(.10, 1., smoothstep(-.30, .62, d))), 1.); }' });
  const m = new THREE.Mesh(shadowGeo, shadowMat); m.layers.set(NOMIRROR); m.renderOrder = 6; return m;
}

const geoCache = new Map(), cached = (k, make) => geoCache.get(k) || geoCache.set(k, make()).get(k); // shared by every car of a shape, so spawning traffic doesn't leak GPU memory
// a car as shared parts for drawing many at once (street.js): each copy brings its colour and number plate in iCar
export function fleetParts(shape) {
  const type = shape === 'van' ? 'van' : 'sedan', bodyMat = carMaterial(shape, type, '#ffffff'), base = bodyMat.onBeforeCompile; bodyMat.userData.u.uLit.value = 0; contactShadow();
  bodyMat.onBeforeCompile = sh => { base(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iCar; varying vec4 vCar;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = iCar;');
    sh.fragmentShader = sh.fragmentShader.replace('uniform vec3 uBody, uBarR', 'varying vec4 vCar; uniform vec3 uBarR').replace('uBrake, uLit, uNo;', 'uBrake, uLit;').replace(/\buBody\b/g, 'vCar.rgb').replace(/\buNo\b/g, 'floor(vCar.a + .5)'); };
  bodyMat.customProgramCacheKey = () => `fleet|${shape}`;
  const shadeMat = shadowMat.clone(); shadeMat.vertexShader = 'varying vec2 vQ; void main() { vQ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }';
  return { body: bodyGeometry(shape, type, false, true), bodyMat, wheels: wheelGeometry(shape, false), wheelMat: wheelMat(), shade: shadowGeo.clone(), shadeMat };
}
export function makeCarMesh(type, color, as) { // as: this shape, not a random one
  if (type === 'bike') return bikeMesh(color, true); if (type === 'bus') return busMesh();
  const shape = as || (type === 'sports' ? 'sports' : type === 'van' ? 'van' : type === 'sedan' && Math.random() < .42 ? 'suv' : 'sedan'), fine = type === 'sports', g = new THREE.Group();
  const mat = carMaterial(shape, type, color), wm = wheelMat(), body = new THREE.Mesh(cached(`b|${shape}|${type}`, () => bodyGeometry(shape, type, fine)), mat), wheels = new THREE.Mesh(cached(`w|${shape}`, () => wheelGeometry(shape, fine)), wm);
  const shade = contactShadow(); g.add(body, wheels, shade); const u = mat.userData.u, w = wm.userData.u;
  Object.assign(g.userData, { body, lit: type === 'police', wr: D[shape].wr, spin: w.uSpin, steer: w.uSteer, lamps: u.uLit, brake: { get visible() { return u.uBrake.value > 0; }, set visible(v) { u.uBrake.value = v ? 1 : 0; } }, free() { mat.dispose(); wm.dispose(); }, burn() { u.uBody.value.setRGB(.012, .011, .010); u.uGloss.value.set(.95, 0); },
    detail(d) { wheels.visible = d < 190; shade.visible = d < 130; wheels.layers.set(d < 45 ? 0 : NOMIRROR); } }); // from afar, skip what can't be seen
  return g;
}
