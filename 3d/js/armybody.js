// The army's tank and helicopter: the game's own designs, after no real vehicle, with no crest or number. x forward, y up, z right, metres.
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { paint, merge } from './car.js';
import { body, box, both } from './jet.js';
import { lit, LIGHT, lightUniforms, NOMIRROR } from './shade.js';

// colours below 0 are paint the material mixes itself: camouflage, the helicopter's grey-green, glass. Above 1.5 they are lights
const CAMO = [-1, 0, 0], MATT = [-2, 0, 0], GLASS = [-3, 0, 0], STEEL = [.13, .135, .13], IRON = [.045, .046, .044], RUBBER = [.012, .013, .014], DARK = [.004, .004, .004], CANVAS = [[.060, .056, .030], [.085, .070, .038], [.045, .052, .030], [.095, .076, .042]];
const V = a => new THREE.Vector3(...a), flat = (g, c) => paint(g.index ? g.toNonIndexed() : g, c), sides = p => p.flatMap(([x, y, z]) => [[x, y, z], [x, y, -z]]);
const solid = (p, c) => flat(new ConvexGeometry(p.map(V)), c), block = (x0, x1, y0, y1, z0, z1, c) => box(x1 - x0, y1 - y0, Math.abs(z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, c);
const rod = (a, b, r0, r1, c, n = 10) => { const A = V(a), D = V(b).sub(A), l = D.length(); return flat(new THREE.CylinderGeometry(r1, r0, l, n).translate(0, l / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.normalize())).translate(...a), c); };
const pipe = (p, r, c, n = 7) => p.slice(1).map((q, i) => rod(p[i], q, r, r, c, n)), ball = (x, y, z, rx, ry, rz, c, n = 14) => flat(new THREE.SphereGeometry(1, n, Math.ceil(n * .7)).scale(rx, ry, rz).translate(x, y, z), c);
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i)), put = (g, m) => g.map(q => q.applyMatrix4(m));
const at = (x, y, z, yaw = 0, pitch = 0) => new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationY(-yaw)).multiply(new THREE.Matrix4().makeRotationZ(pitch));

// ------------------------------------------------------------------ the tank
export const RING = [-.12, 1.53], GUN = [1.02, .36], BARREL = 5.16; // where the turret turns, where the gun tips (in the turret), and how far its muzzle is from there
const ROAD = range(7, i => [2.40 - i * .80, .395, .335]), ENDS = [[3.02, .70, .27], [-3.02, .70, .28]], SIDE = 1.38, DECK = 1.50;
function hatch(x, y, z, r, scopes) {
  return [rod([x, y - .02, z], [x, y + .08, z], r + .05, r + .04, CAMO, 24), rod([x, y + .08, z], [x, y + .13, z], r, r - .07, CAMO, 24), ...pipe([[x - r * .5, y + .12, z - .08], [x - r * .5, y + .18, z - .08], [x - r * .5, y + .18, z + .08], [x - r * .5, y + .12, z + .08]], .010, CAMO, 6),
    ...range(scopes, i => { const m = at(x, y + .09, z, i * 6.2832 / scopes); return put([block(r + .035, r + .12, -.03, .075, -.065, .065, CAMO), block(r + .117, r + .125, .015, .062, -.052, .052, GLASS)], m); }).flat()];
}
function hull() {
  const g = [
    solid(sides([[3.02, .50, 1.02], [3.40, .90, 1.02], [3.28, 1.10, 1.02], [-3.38, 1.10, 1.02], [-3.42, .78, 1.02], [-3.05, .47, 1.02]]), CAMO),
    solid(sides([[3.40, 1.09, 1.66], [3.40, 1.14, 1.64], [-3.44, 1.09, 1.70], [-3.44, 1.42, 1.70], [1.95, 1.40, 1.70], [-3.44, DECK, 1.60], [1.95, DECK, 1.60]]), CAMO),
    solid(sides([[-1.50, DECK - .02, 1.28], [-1.62, 1.61, 1.22], [-3.40, 1.57, 1.22], [-3.43, DECK - .02, 1.28]]), CAMO), // over the engine
    ...both(s => [rod([-2.35, 1.585, .62 * s], [-2.35, 1.602, .62 * s], .48, .48, DARK, 28), flat(new THREE.TorusGeometry(.51, .035, 6, 32).rotateX(Math.PI / 2).translate(-2.35, 1.60, .62 * s), CAMO), ...range(11, i => { const x = (i - 5) * .086, w = Math.sqrt(Math.max(0, .47 ** 2 - x * x)); return block(-2.35 + x - .010, -2.35 + x + .016, 1.600, 1.626, .62 * s - w, .62 * s + w, CAMO); })]), // two fans under slats
    ...range(9, i => block(-3.15 + i * .035, -3.135 + i * .035, 1.572, 1.590, -1.05, 1.05, DARK)),
    block(-3.455, -3.43, 1.18, 1.44, -.78, .78, DARK), ...range(7, i => box(.05, .012, 1.56, -3.47, 1.22 + i * .038, 0, CAMO, .5)), // the exhaust
    ...hatch(2.02, DECK - .02, -.62, .27, 3), rod([RING[0], 1.47, 0], [RING[0], 1.56, 0], 1.24, 1.20, CAMO, 48),
    ...range(7, i => box(.17, .06, .15, 2.70, 1.345, .375 + i * .165, IRON, -.243)), // spare links on the slope
    rod([1.2, 1.545, 1.34], [-.2, 1.545, 1.34], .018, .018, [.075, .045, .022]), solid(sides([[0, 0, .04], [0, .016, .04], [-.28, 0, .10], [-.28, .016, .10]]).map(([x, y, z]) => [x - .2, y + 1.535, z + 1.34]), STEEL), rod([1.3, 1.54, -1.34], [-.5, 1.54, -1.34], .016, .016, STEEL), // a shovel, a bar
  ];
  for (const s of [1, -1]) {
    for (let i = 0; i < 7; i++) { // skirts: thick in front, sheet behind, each a little out of line, with rubber along the bottom
      const x1 = 3.02 - i * .905, x0 = x1 - .885, t = i < 3 ? .085 : .034, j = (i * 7 % 5 - 2) * .004; g.push(solid([[x0, .66], [x1, i ? .66 : .80], [x1, 1.16], [x0, 1.16]].flatMap(([x, y]) => [[x, y, s * (1.725 + j)], [x, y, s * (1.725 + j + t)]]), CAMO), block(x0 + .01, i ? x1 - .01 : x1 - .14, .50 + Math.abs(j) * 4, .67, s * (1.735 + j), s * (1.755 + j), RUBBER));
      for (const x of [x0 + .10, x0 + .44, x1 - .10]) g.push(rod([x, 1.10, s * (1.725 + j + t)], [x, 1.10, s * (1.742 + j + t)], .017, .013, IRON, 6));
    }
    g.push(block(3.30, 3.66, 1.06, 1.095, s * 1.09, s * 1.72, CAMO), solid([[3.64, 1.08], [3.665, 1.08], [3.70, .70], [3.68, .70]].flatMap(([x, y]) => [[x, y, s * 1.10], [x, y, s * 1.70]]), RUBBER), block(-3.60, -3.575, .55, 1.12, s * 1.10, s * 1.68, RUBBER), block(-3.60, -3.40, 1.09, 1.13, s * 1.09, s * 1.70, CAMO));
    g.push(block(2.76, 2.93, 1.28, 1.47, s * 1.18, s * 1.46, CAMO), rod([2.925, 1.375, s * 1.385], [2.945, 1.375, s * 1.385], .062, .062, STEEL, 20), rod([2.944, 1.375, s * 1.385], [2.950, 1.375, s * 1.385], .046, .046, [5, 4.4, 3.4], 20), rod([2.925, 1.375, s * 1.245], [2.945, 1.375, s * 1.245], .042, .036, DARK, 16), // headlamps behind a guard
      ...[-.17, 0, .17].flatMap(z => pipe([[2.80, 1.27, s * 1.32 + z], [3.02, 1.24, s * 1.32 + z], [3.03, 1.50, s * 1.32 + z], [2.82, 1.52, s * 1.32 + z]], .011, CAMO, 6)), rod([3.03, 1.50, s * 1.32 - .17], [3.03, 1.50, s * 1.32 + .17], .011, .011, CAMO, 6));
    g.push(...pipe([[3.36, .70, s * .74], [3.52, .70, s * .74], [3.56, .78, s * .74], [3.44, .84, s * .74], [3.36, .80, s * .74]], .032, STEEL, 8), ...pipe([[-3.38, .72, s * .74], [-3.54, .72, s * .74], [-3.57, .80, s * .74], [-3.40, .84, s * .74]], .032, STEEL, 8), ...pipe([[1.75, 1.53, s * 1.50], [.4, 1.525, s * 1.545], [-1.0, 1.525, s * 1.53], [-1.35, 1.53, s * 1.46]], .018, IRON, 7)); // tow hooks and a cable
    g.push(block(-3.452, -3.444, 1.27, 1.32, s * 1.42, s * 1.54, [3.2, .10, .05]), block(-3.62, -3.44, 1.16, 1.46, s * .92, s * 1.32, CAMO), ...[1.22, 1.38].map(y => block(-3.628, -3.44, y, y + .02, s * .90, s * 1.34, IRON)));
    for (let i = 0; i < 6; i++) g.push(rod([-3.3 + i * .32, 1.575, s * 1.16], [-3.3 + i * .32, 1.60, s * 1.16], .015, .012, IRON, 6));
  }
  return merge(g);
}
function turret() { // about the middle of its ring
  const g = [rod([0, -.03, 0], [0, .07, 0], 1.10, 1.10, CAMO, 48),
    solid(sides([[1.10, .05, .40], [.80, .05, 1.10], [-1.62, .05, 1.28], [-1.74, .10, 1.06], [.72, .72, .40], [.45, .72, .86], [-1.62, .70, 1.02], [-1.72, .66, .92]]), CAMO), solid(sides([[-1.66, .16, 1.06], [-2.36, .22, .96], [-1.66, .66, .96], [-2.36, .62, .90]]), CAMO)];
  for (const s of [1, -1]) {
    g.push(solid([[1.98, .30, .44], [1.98, .38, .44], [1.62, .30, 1.08], [1.62, .38, 1.08], [.62, .05, .42], [.62, .05, 1.34], [.52, .74, .42], [.52, .72, 1.02], [.62, .30, 1.42], [1.05, .74, .42]].map(([x, y, z]) => [x, y, s * z]), CAMO)); // an arrowhead either side of the gun
    for (let i = 0; i < 3; i++) { const x1 = .56 - i * .70; g.push(solid([x1 - .68, x1].flatMap(x => [[.09, 1.10], [.12, 1.46 - i * .012], [.36, 1.47 - i * .012], [.68, 1.13], [.68, .95]].map(([y, z]) => [x, y, s * z])), CAMO)); }
    for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) g.push(...put([rod([-.02, 0, 0], [.20, 0, 0], .052, .050, CAMO, 14), rod([.199, 0, 0], [.206, 0, 0], .042, .042, DARK, 14)], at(-.28 - i * .16, .47 + r * .13, s * (1.36 - r * .10), s * (28 + i * 9) / 57.3, 22 / 57.3))); // smoke dischargers
    g.push(rod([-1.35, .68, s * .92], [-1.35, .88, s * .92], .035, .014, IRON, 10), ...pipe([[-1.35, .88, s * .92], [-1.40, 1.9, s * .94], [-1.52, 2.95, s * .97]], .007, DARK, 5));
    for (const [x, z] of [[.55, .74], [-1.45, .86]]) g.push(...pipe([[x - .05, .70, s * z], [x - .04, .77, s * z], [x + .04, .77, s * z], [x + .05, .70, s * z]], .013, CAMO, 6));
  }
  for (const y of [.16, .36, .58]) g.push(...pipe([[-1.75, y, 1.18], [-2.62, y, 1.10], [-2.78, y, .94], [-2.78, y, -.94], [-2.62, y, -1.10], [-1.75, y, -1.18]], .013, IRON, 6)); // a rack round the back, and what the crew keeps there
  for (const [x, z] of [[-1.95, 1.165], [-2.30, 1.13], [-1.95, -1.165], [-2.30, -1.13], ...range(7, i => [-2.78, -.9 + i * .3])]) g.push(rod([x, .14, z], [x, .60, z], .010, .010, IRON, 6));
  [[-.62, .30, .36], [-.05, .27, .42], [.46, .22, .33], [.80, .14, .40]].forEach(([z, w, h], i) => g.push(flat(new THREE.SphereGeometry(1, 16, 12).scale(.16, h * .56, w).translate(-2.57, .37 + (h - .36) * .5, z), CANVAS[i])));
  g.push(rod([-2.02, .80, -.72], [-2.02, .80, .72], .115, .115, CANVAS[1], 18), ...[-.45, 0, .42].map(z => rod([-2.02, .80, z], [-2.02, .80, z + .035], .121, .121, RUBBER, 18)));
  g.push(...hatch(-.42, .71, .50, .33, 8), ...hatch(-.42, .71, -.50, .29, 5));
  g.push(rod([.30, .70, .66], [.30, .98, .66], .16, .13, CAMO, 24), block(.12, .48, .97, 1.26, .50, .82, CAMO), block(.478, .488, 1.03, 1.21, .54, .67, GLASS), block(.478, .488, 1.03, 1.21, .69, .78, GLASS), solid([[.60, .70], [.92, .70], [.90, .90], [.60, .92]].flatMap(([x, y]) => [[x, y, -.74], [x, y, -.42]]), CAMO), block(.905, .918, .75, .87, -.70, -.46, GLASS)); // the sights
  g.push(rod([-.05, .71, -.72], [-.05, 1.02, -.72], .05, .03, IRON), block(-.36, .12, 1.02, 1.17, -.765, -.675, IRON), rod([.12, 1.105, -.72], [.36, 1.105, -.72], .038, .038, IRON, 12), rod([.36, 1.105, -.72], [1.02, 1.105, -.72], .017, .017, IRON), rod([1.02, 1.105, -.72], [1.12, 1.105, -.72], .026, .026, IRON), block(-.44, -.36, 1.03, 1.10, -.80, -.64, IRON), block(-.14, .10, .97, 1.15, -.60, -.45, CAMO), rod([-1.15, .70, 0], [-1.15, 1.12, 0], .012, .012, IRON, 6), ball(-1.15, 1.13, 0, .035, .035, .035, IRON, 8)); // the machine gun on the roof
  return merge(g);
}
function gun() { // about the point it tips round
  const T = (x0, x1, r0, r1, c = CAMO, n = 28) => rod([x0, 0, 0], [x1, 0, 0], r0, r1, c, n);
  return merge([solid(sides([[-.05, -.27, .33], [-.05, .30, .33], [.50, -.20, .30], [.62, -.10, .26], [.62, .12, .26], [.46, .26, .30]]), CAMO), T(.55, .80, .21, .19), T(.80, 1.04, .150, .150), T(1.04, 2.32, .122, .114), T(2.32, 2.42, .150, .172), T(2.42, 2.98, .172, .172), T(2.98, 3.08, .172, .125), T(3.08, 4.86, .110, .098), T(4.86, 5.15, .108, .108), T(5.15, 5.161, .098, .098, IRON), T(5.158, 5.164, .061, .061, DARK),
    ...[[1.45, .126], [1.90, .123], [3.55, .114], [4.05, .110], [4.50, .107]].map(([x, r]) => T(x, x + .046, r, r)), block(5.02, 5.10, .10, .15, -.03, .03, CAMO)]);
}
const Z = (z0, z1, r0, r1, c, n = 26) => rod([0, 0, z0], [0, 0, z1], r0, r1, c, n), OLIVE = [.052, .060, .034]; // a wheel's parts, its outer face towards -z
const wheel = () => merge([...[-.155, .155].flatMap(z => [Z(z - .085, z + .085, .335, .335, RUBBER, 32), Z(z - .089, z - .080, .275, .275, OLIVE)]), Z(-.27, -.20, .055, .085, OLIVE, 18), Z(-.246, -.243, .16, .20, OLIVE), ...range(10, i => rod([.215 * Math.cos(i * .6283), .215 * Math.sin(i * .6283), -.244], [.215 * Math.cos(i * .6283), .215 * Math.sin(i * .6283), -.258], .017, .013, IRON, 6))]);
const sprocket = () => merge([...[-.21, .21].flatMap(z => [Z(z - .022, z + .022, .245, .245, IRON), ...range(11, i => box(.06, .05, .044, .265, 0, z, IRON).applyMatrix4(new THREE.Matrix4().makeRotationZ(i * .5712)))]), Z(-.25, .20, .16, .20, IRON), ...range(8, i => rod([.125 * Math.cos(i * .7854), .125 * Math.sin(i * .7854), -.25], [.125 * Math.cos(i * .7854), .125 * Math.sin(i * .7854), -.262], .015, .012, STEEL, 6))]);
const link = () => merge([block(-.074, .074, -.020, .016, -.29, .29, IRON), solid([[-.05, -.02], [.05, -.02], [.02, -.095], [-.02, -.095]].flatMap(([x, y]) => [[x, y, -.028], [x, y, .028]]), IRON), ...[-.29, .29].map(z => block(-.082, .082, -.022, .026, z - .024, z + .024, IRON)), ...[-.135, .135].map(z => block(-.062, .062, .016, .034, z - .115, z + .115, RUBBER))]);
// the line the links run along, round the wheels: 512 places [x, y, cos, sin of the way it runs], along the ground from front to back and home over the top
function track() {
  const P = [...ROAD, ...ENDS].flatMap(([x, y, r]) => range(48, i => [x + (r + .03) * Math.cos(i * .1309), y + (r + .03) * Math.sin(i * .1309)])).sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = L => { const h = []; for (const p of L) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  const H = [...half(P), ...half(P.slice().reverse())].reverse(); let k = 0; H.forEach((p, i) => { if (p[1] * 10 - p[0] < H[k][1] * 10 - H[k][0]) k = i; }); const L = [...H.slice(k), ...H.slice(0, k + 1)], cum = [0]; for (let i = 1; i < L.length; i++) cum.push(cum[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
  const len = cum[cum.length - 1], Q = range(512, j => { const s = j / 512 * len; let i = 1; while (cum[i] < s) i++; const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1]), x = L[i - 1][0] + (L[i][0] - L[i - 1][0]) * t, y = L[i - 1][1] + (L[i][1] - L[i - 1][1]) * t; return [x, y - (y > .9 ? .035 * Math.sin(Math.PI * Math.max(0, Math.min(1, (x + 3) / 6))) : 0)]; });
  return { len, n: Math.round(len / .165), at: Q.map(([x, y], j) => { const [a, b] = Q[(j + 1) % 512], [c, d] = Q[(j + 511) % 512], l = Math.hypot(a - c, b - d); return [x, y, (a - c) / l, (b - d) / l]; }) };
}

// ------------------------------------------------------------------ the helicopter; its origin is the middle of the body, its wheels touch at y = -BELLY
export const BELLY = 1.72, CHIN = [3.42, -.92], LAMP = [2.38, -1.10], MUZZLE = 1.68; const MAST = 2.02, FAN = [-7.62, 1.36, .20];
const smooth = R => R.flatMap((b, i) => { if (i === R.length - 1) return [b]; const a = R[i - 1] || b, c = R[i + 1], d = R[i + 2] || c; return [0, 1 / 3, 2 / 3].map(t => b.map((_, k) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t))); });
function heli() {
  const g = [body(smooth([[-7.3, .32, .17, .11, .9], [-6.2, .28, .235, .175, .86], [-4.2, .24, .32, .25, .82], [-2.8, .22, .48, .40, .72], [-1.8, .13, .74, .62, .60], [-.6, .04, .88, .70, .54], [1.0, -.04, .88, .66, .56], [2.4, -.18, .72, .56, .62], [3.6, -.28, .56, .48, .72], [4.55, -.38, .40, .38, .86], [5.12, -.44, .22, .23, 1], [5.30, -.44, .05, .05, 1]]), MATT, 32),
    body(smooth([[-2.8, .62, .10, .12, .9], [-1.7, .96, .30, .32, .7], [-.5, 1.18, .36, .44, .6], [.75, 1.14, .34, .42, .6], [1.35, .92, .30, .34, .7]]), MATT, 24)];
  const F = [[4.52, .02, .30], [4.30, .10, .36], [2.72, .30, .44], [3.62, .72, .25], [2.78, .84, .28]], R = [[2.80, .30, .45], [1.02, .42, .47], [2.30, 1.22, .28], [1.20, 1.26, .30], [2.72, .52, .45]]; g.push(solid(sides(F), GLASS), solid(sides(R), GLASS)); // two cockpits, one behind and above the other, in flat panes
  for (const s of [1, -1]) {
    for (const p of [[F[0], F[1], F[2]], [F[1], F[3]], [F[3], F[4]], [F[4], F[2]], [[3.42, .20, .40], [3.24, .78, .265]], [R[0], R[1]], [R[4], R[2]], [R[2], R[3]], [R[3], R[1]], [[1.86, .37, .46], [1.78, 1.24, .29]], [R[0], R[4]]]) g.push(...pipe(p.map(([x, y, z]) => [x, y, s * z]), .024, MATT, 6));
    const z0 = s * .69; g.push(body(smooth([[-1.75, .69, .22, .20, .8], [-1.5, .70, .27, .24, .7], [-.7, .74, .35, .30, .6], [.5, .74, .35, .30, .6], [1.12, .70, .25, .22, .7]]), MATT, 24).translate(0, 0, z0), rod([1.09, .70, z0], [1.13, .70, z0], .20, .19, DARK, 24), rod([1.08, .70, z0], [1.22, .70, z0], .10, .01, MATT, 18)); // engines
    g.push(...[[[-1.6, .69, .66], [-1.95, .74, .74], .20, .185], [[-1.95, .74, .74], [-2.18, .84, .94], .185, .17]].map(([a, b, r0, r1]) => rod([a[0], a[1], s * a[2]], [b[0], b[1], s * b[2]], r0, r1, [.060, .050, .044], 20)), rod([-2.17, .836, s * .93], [-2.19, .846, s * .95], .150, .150, DARK, 18), ...range(6, i => block(-.35 - i * .10, -.30 - i * .10, .60, .88, s * .985, s * 1.006, DARK)));
    g.push(solid([[.62, -.02, .55], [.62, .10, .55], [-.52, .00, .55], [-.52, .06, .55], [.30, -.10, 2.18], [.30, -.02, 2.18], [-.42, -.09, 2.18], [-.42, -.05, 2.18]].map(([x, y, z]) => [x, y, s * z]), MATT), ...[1.28, 2.0].map(z => solid([[.35, -.05], [-.38, -.05], [-.28, -.26], [.24, -.26]].flatMap(([x, y]) => [[x, y, s * (z - .035)], [x, y, s * (z + .035)]]), MATT))); // stub wings, and what hangs from them
    g.push(rod([-.78, -.44, s * 1.28], [-.70, -.44, s * 1.28], .13, .185, MATT, 24), rod([-.70, -.44, s * 1.28], [.64, -.44, s * 1.28], .185, .180, MATT, 24), ...[[.055, 4], [.128, 9]].flatMap(([r, n]) => range(n, i => rod([.638, -.44 + r * Math.cos(i * 6.2832 / n), s * 1.28 + r * Math.sin(i * 6.2832 / n)], [.645, -.44 + r * Math.cos(i * 6.2832 / n), s * 1.28 + r * Math.sin(i * 6.2832 / n)], .026, .026, DARK, 10))));
    for (const y of [.07, -.10]) for (const z of [-.10, .10]) g.push(rod([-.72, -.40 + y, s * 2 + z], [.55, -.40 + y, s * 2 + z], .070, .070, MATT, 14), ball(.55, -.40 + y, s * 2 + z, .05, .058, .058, DARK, 10));
    g.push(ball(.02, -.05, s * 2.22, .06, .035, .035, s > 0 ? [.4, 9, 2] : [9, .5, .3], 8), ...[[[1.05, -.55, .52], [1.55, -1.30, .98], .075, .055, MATT], [[1.95, -.60, .50], [1.58, -1.30, .96], .035, .035, MATT], [[1.55, -1.30, .98], [1.62, -1.44, 1.02], .04, .04, STEEL], [[1.62, -1.445, 1.02], [1.62, -1.445, 1.18], .275, .275, RUBBER], [[1.62, -1.445, 1.00], [1.62, -1.445, 1.20], .13, .13, STEEL]].map(([a, b, r0, r1, c]) => rod([a[0], a[1], s * a[2]], [b[0], b[1], s * b[2]], r0, r1, c, 20))); // a light on the tip, and a wheel
    g.push(solid([[-6.35, .20, .10], [-7.05, .20, .10], [-6.35, .26, .10], [-7.05, .24, .10], [-6.65, .21, 1.42], [-7.05, .21, 1.42], [-6.65, .25, 1.42], [-7.05, .24, 1.42]].map(([x, y, z]) => [x, y, s * z]), MATT), ...pipe([[.95, -.60, s * .62], [.95, -.66, s * .74], [.60, -.66, s * .74], [.60, -.60, s * .62]], .014, IRON, 6));
  }
  for (const p of [F[0], F[3], F[4], R[4], R[2], R[3], [3.24, .78, .265], [1.78, 1.24, .29]]) g.push(rod([p[0], p[1], p[2]], [p[0], p[1], -p[2]], .024, .024, MATT, 6));
  g.push(solid(sides([[-6.35, .36, .06], [-7.45, .36, .06], [-7.36, 1.76, .04], [-7.98, 1.80, .04]]), MATT), solid(sides([[-6.7, .24, .03], [-7.3, .24, .03], [-7.45, -.24, .03], [-7.15, -.24, .03]]), MATT), rod([-5.55, .06, 0], [-5.75, -1.30, 0], .065, .045, MATT), rod([-5.0, .02, 0], [-5.72, -1.10, 0], .034, .034, MATT), rod([-5.80, -1.55, -.05], [-5.80, -1.55, .05], .17, .17, RUBBER, 20), rod([-5.75, -1.28, 0], [-5.80, -1.55, .07], .016, .016, STEEL, 6), rod([-5.75, -1.28, 0], [-5.80, -1.55, -.07], .016, .016, STEEL, 6)); // fins and the tail wheel
  g.push(rod([0, 1.40, 0], [0, 1.56, 0], .34, .17, MATT, 28), rod([0, 1.5, 0], [0, 2.0, 0], .10, .085, IRON, 18), rod([0, 1.66, 0], [0, 1.71, 0], .27, .27, IRON, 24), ...range(4, i => rod([.25 * Math.cos(i * 1.5708), 1.70, .25 * Math.sin(i * 1.5708)], [.21 * Math.cos(i * 1.5708 + .3), 2.0, .21 * Math.sin(i * 1.5708 + .3)], .014, .014, STEEL, 6)), rod([FAN[0], FAN[1], -.08], [FAN[0], FAN[1], .17], .12, .08, MATT, 18)); // the mast
  g.push(ball(5.02, -.92, 0, .19, .20, .20, IRON, 18), rod([5.02, -.78, 0], [5.02, -.58, 0], .13, .17, MATT, 18), ball(5.17, -.89, .06, .06, .075, .075, GLASS, 10), ball(5.18, -.93, -.09, .04, .045, .045, GLASS, 8), rod([CHIN[0], -1.02, 0], [CHIN[0], -.76, 0], .17, .20, MATT, 22)); // the eye under the nose, and what the gun hangs from
  g.push(...put([rod([-.16, 0, 0], [.02, 0, 0], .09, .17, IRON, 22), rod([.02, 0, 0], [.10, 0, 0], .175, .175, IRON, 22), rod([.095, 0, 0], [.106, 0, 0], .155, .155, [16, 17, 18], 22)], at(2.25, -1.02, 0, 0, -38 / 57.3)), rod([2.05, -.72, 0], [2.20, -.98, 0], .035, .035, MATT)); // the searchlight
  g.push(rod([-3.4, .60, 0], [-3.62, 1.04, 0], .02, .012, MATT, 6), solid(sides([[-1.9, 1.02, .02], [-2.35, .92, .02], [-2.30, 1.16, .02]]), MATT), ball(-7.70, 1.83, 0, .05, .04, .03, [9, .5, .3], 8), rod([5.28, -.40, 0], [5.75, -.40, 0], .018, .010, IRON, 6));
  return merge(g);
}
const chinGun = () => merge([rod([0, .10, 0], [0, -.06, 0], .09, .09, IRON, 16), ...[-.13, .13].map(z => block(-.16, .22, -.20, 0, z - .018, z + .018, IRON)), block(-.42, .30, -.21, -.07, -.085, .085, IRON), rod([.30, -.14, 0], [.62, -.14, 0], .042, .042, IRON, 14), rod([.62, -.14, 0], [1.52, -.14, 0], .026, .026, IRON, 12), rod([1.52, -.14, 0], [MUZZLE, -.14, 0], .038, .038, IRON, 12)]);
const blade = (r0, r1, w, t, a, droop) => { const n = 6, p = []; for (let i = 0; i <= n; i++) { const x = r0 + (r1 - r0) * i / n, y = -droop * (i / n) ** 2; p.push([[x, y + t, -w / 2], [x, y + t, w / 2], [x, y - t, w / 2], [x, y - t, -w / 2]]); } const g = []; for (let i = 0; i < n; i++) g.push(solid([...p[i], ...p[i + 1]], i === n - 1 ? [.35, .24, .03] : RUBBER)); return put(g, at(0, 0, 0, a)); };
const stopped = () => merge([rod([0, -.10, 0], [0, .12, 0], .16, .12, IRON, 20), ...[[.4, 5.6, .5], [2.0, 3.1, .3], [3.5, 5.6, .9], [5.1, 1.9, .1]].flatMap(([a, r, d]) => blade(.1, r, .38, .022, a, d))]); // what is left of the rotor on the ground: bent, two blades broken

// ------------------------------------------------------------------ materials
const CLOTH = `
  { float s = vColor.r; if (s < -.5) {
      vec4 a = texture2D(uNoise, vec2(vO.x + vO.z * .4, vO.y * 1.2 + vO.z * .8) * .15), b = texture2D(uNoise, vec2(vO.x - vO.z * .3, vO.z + vO.y * 1.3) * .8), w = texture2D(uNoise, vec2(vO.x * .9 + vO.z * .9, vO.y * .22) * .55); vec3 c; float up = clamp(vNO.y, 0., 1.), ro = .60, me = .05;
      if (s < -2.5) { c = vec3(.004, .006, .007); ro = .05; me = .55; }
      else if (s < -1.5) { c = vec3(.112, .128, .112) * (.80 + .22 * a.g + .22 * b.r); float ln = abs(mod(vO.x + 40., 1.18) - .6); c *= 1. - .55 * smoothstep(.012 + fwidth(vO.x), .004, ln) * step(-7., vO.x); c = mix(c, c * .55, smoothstep(.55, .85, w.g) * smoothstep(.4, -.2, vNO.y)); ro = .52; me = .15; }
      else { c = mix(vec3(.108, .134, .066), vec3(.150, .118, .076), smoothstep(.56, .60, a.g)); c = mix(c, vec3(.026, .028, .024), smoothstep(.68, .71, texture2D(uNoise, vec2(vO.z * .7 - vO.x, vO.y * 1.4 - vO.z) * .13 + .37).g)); c *= .84 + .30 * b.r; // three colours, sprayed on
        c = mix(c, vec3(.150, .118, .080) * (.7 + .5 * b.r), clamp(smoothstep(1.35, .35, vO.y + uLift) * (.30 + .5 * w.g), 0., .75)); c *= 1. - .30 * smoothstep(.55, .9, w.g) * (1. - up); } // dust low down, rain streaks on the sides
      float wet = up * smoothstep(.35, .7, a.a); ro = mix(ro, .24, wet * .8); c *= 1. - .35 * wet; // rain lies on what faces the sky
      diffuseColor.rgb = c * diffuse; roughnessFactor = max(ro, uChar); metalnessFactor = me * (1. - uChar);
    } else if (max(vColor.r, vColor.g) > 1.5) { diffuseColor.rgb = vec3(0.); totalEmissiveRadiance = vColor.rgb * (1. - uChar); }
    else { roughnessFactor = max(vColor.r < .03 ? .75 : .42, uChar); metalnessFactor = (vColor.r < .03 ? 0. : .45) * (1. - uChar); } }`;
function skin(lift = 0) { // lift: how high the part's own middle is above the ground, for the dust
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 1.1 }), u = m.userData.u = { uChar: { value: 0 }, uLift: { value: lift } };
  lit(m, sh => { Object.assign(sh.uniforms, u); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO, vNO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vNO = normal;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO, vNO; uniform float uChar, uLift;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${CLOTH}`); }, .5);
  m.customProgramCacheKey = () => 'army'; return m;
}
const char = L => { for (const m of L) { m.color.setRGB(.13, .12, .11); m.userData.u.uChar.value = .95; } };
let shadeMat = null; // the dark under it, where the sky can't reach
function shade(l, w) {
  shadeMat = shadeMat || new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -20, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    vertexShader: 'varying vec2 vQ, vS; void main() { vQ = position.xz; vS = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 vQ, vS; void main() { vec2 q = abs(vQ) - vS; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.); gl_FragColor = vec4(vec3(mix(.10, 1., smoothstep(-.35, .75, d))), 1.); }' });
  const g = new THREE.PlaneGeometry(l * 2 + 1.7, w * 2 + 1.7).rotateX(-Math.PI / 2).translate(0, .035, 0), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, l, w); const m = new THREE.Mesh(g, shadeMat); m.layers.set(NOMIRROR); m.renderOrder = 6; return m;
}
const SEE = 'varying vec3 vWP, vP, vN; void main() { vP = position; vec4 w = modelMatrix * vec4(position, 1.); vWP = w.xyz; mat3 m = mat3(modelMatrix); vN = normalize(m * (normal / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2])))); gl_Position = projectionMatrix * viewMatrix * w; }';
// turning blades as the eye sees them: a grey disc, darker just behind each blade
const discMat = (n, tip) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: lightUniforms({ uTurn: { value: 0 } }), vertexShader: SEE,
  fragmentShader: `varying vec3 vWP, vP, vN; uniform float uTurn; ${LIGHT} void main() { float r = length(vP.xz); if (r > 1.) discard; float a = fract((atan(vP.z, vP.x) - uTurn) * ${(n / 6.28318).toFixed(5)}), k = .15 + .34 * pow(a, 9.) * smoothstep(1., .97, a); k *= smoothstep(.05, .12, r) * smoothstep(1., .985, r) * (1.25 - .55 * r);
    vec3 c = mix(vec3(.020, .021, .022), vec3(.34, .24, .03), smoothstep(${tip.toFixed(3)}, ${(tip + .008).toFixed(3)}, r)) * (uSkyA + lampAt(vWP) * .3 + .15); gl_FragColor = vec4(fogged(c, length(cameraPosition - vWP), vWP.y), k); }` });
const discGeo = r => { const g = new THREE.RingGeometry(.05, 1, 56, 4).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, .022 * Math.hypot(p.getX(i), p.getZ(i)) ** 2); return g.scale(r, r, r); }; // it cones a little

let kit = null;
const parts = () => kit = kit || { hull: hull(), turret: turret(), gun: gun(), wheel: wheel(), sprocket: sprocket(), link: link(), track: track(), heli: heli(), chin: chinGun(), stopped: stopped(), disc: discGeo(1), beam: new THREE.CylinderGeometry(1, .035, 1, 40, 1, true).translate(0, .5, 0).rotateZ(-Math.PI / 2) };
const many = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; return o; };

export function tankMesh() {
  const K = parts(), g = new THREE.Group(), tilt = new THREE.Group(), top = new THREE.Group(), S = [skin(), skin(RING[1]), skin(RING[1] + GUN[1])], barrel = new THREE.Mesh(K.gun, S[2]), wheels = many(K.wheel, S[0], ROAD.length * 2), ends = many(K.sprocket, S[0], ENDS.length * 2), links = many(K.link, S[0], K.track.n * 2), dark = shade(3.3, 1.55);
  top.add(new THREE.Mesh(K.turret, S[1]), barrel); top.position.set(RING[0], RING[1], 0); barrel.position.set(GUN[0], GUN[1], 0); tilt.add(new THREE.Mesh(K.hull, S[0]), top); g.add(tilt, wheels, ends, links, dark); let near = true;
  const roll = new Float32Array(2), M = (o, i, c, s, x, y, z, turn) => { const a = o.instanceMatrix.array, k = i * 16; a[k] = c * turn; a[k + 1] = s * turn; a[k + 4] = -s; a[k + 5] = c; a[k + 10] = turn; a[k + 12] = x; a[k + 13] = y; a[k + 14] = z; a[k + 15] = 1; };
  const run = (l, r) => { // how far each track has gone
    roll[0] += l; roll[1] += r; [-1, 1].forEach((s, j) => { const d = roll[j], T = K.track;
      ROAD.forEach(([x, y, q], i) => M(wheels, i + j * ROAD.length, Math.cos(d / q), -Math.sin(d / q), x, y, s * SIDE, -s)); ENDS.forEach(([x, y, q], i) => M(ends, i + j * 2, Math.cos(d / q), -Math.sin(d / q), x, y, s * SIDE, -s));
      for (let i = 0; i < T.n; i++) { const u = ((i / T.n + d / T.len) % 1 + 1) % 1 * 512, k = u | 0, f = u - k, a = T.at[k], b = T.at[(k + 1) % 512]; M(links, i + j * T.n, a[2], a[3], a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, s * SIDE, 1); } });
    wheels.instanceMatrix.needsUpdate = ends.instanceMatrix.needsUpdate = links.instanceMatrix.needsUpdate = true;
  }; run(0, 0);
  Object.assign(g.userData, { body: tilt, top, barrel, get near() { return near; }, run, lit: false, wr: 1, spin: { value: 0 }, steer: { value: 0 }, lamps: { value: 0 }, brake: { visible: false }, free() { for (const m of S) m.dispose(); for (const o of [wheels, ends, links]) o.dispose(); dark.geometry.dispose(); }, burn() { char(S); },
    detail(d) { near = d < 150; wheels.visible = ends.visible = links.visible = d < 260; for (const o of [wheels, ends, links]) o.layers.set(d < 45 ? 0 : NOMIRROR); dark.visible = d < 150; } });
  return g;
}

export function heliMesh(scene) {
  const K = parts(), g = new THREE.Group(), tilt = new THREE.Group(), S = [skin()], chin = new THREE.Group(), tip = new THREE.Mesh(K.chin, S[0]), D = [discMat(4, .955), discMat(4, .90)], rotor = new THREE.Mesh(K.disc, D[0]), fan = new THREE.Mesh(K.disc, D[1]), bent = new THREE.Mesh(K.stopped, S[0]), dark = shade(4.2, .8);
  chin.position.set(CHIN[0], CHIN[1], 0); chin.add(tip); chin.rotation.order = 'YZX'; rotor.position.y = MAST; rotor.scale.setScalar(5.6); fan.position.set(...FAN); fan.scale.setScalar(1.12); fan.rotation.x = Math.PI / 2; bent.position.y = MAST; bent.visible = dark.visible = false; tilt.rotation.order = 'YZX'; tilt.position.y = BELLY; tilt.add(new THREE.Mesh(K.heli, S[0]), chin, rotor, fan, bent); g.add(tilt, dark);
  const beam = new THREE.Mesh(K.beam, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: lightUniforms({ uOn: { value: 1 }, uLong: { value: 1 } }), vertexShader: SEE, // rain and mist in the searchlight
    fragmentShader: `varying vec3 vWP, vP, vN; uniform float uOn, uLong; ${LIGHT} void main() { vec3 e = normalize(cameraPosition - vWP); float t = vP.x, edge = pow(abs(dot(normalize(vN), e)), 1.6), n = texture2D(uNoise, vec2(t * uLong * .05 - uTime * .22, atan(vP.z, vP.y) * .3)).g, a = edge * (.30 / (.22 + t) - .20) * smoothstep(1., .82, t) * (.7 + .6 * n) * smoothstep(1.5, 7., length(cameraPosition - vWP)) * uOn; gl_FragColor = vec4(vec3(.62, .72, .80) * max(a, 0.) * .42, 1.); }` })); beam.frustumCulled = false; beam.renderOrder = 7; beam.layers.set(NOMIRROR); scene.add(beam);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glare(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); glow.renderOrder = 8; scene.add(glow);
  Object.assign(g.userData, { body: tilt, chin, tip, beam, glow, turn(a) { D[0].uniforms.uTurn.value = a; D[1].uniforms.uTurn.value = a * 4.3; }, lit: false, wr: 1, spin: { value: 0 }, steer: { value: 0 }, lamps: { value: 0 }, brake: { visible: false }, detail() {},
    dark() { beam.visible = glow.visible = false; }, burn() { char(S); rotor.visible = fan.visible = false; bent.visible = dark.visible = true; this.dark(); }, free() { for (const m of [...S, ...D, beam.material, glow.material]) m.dispose(); dark.geometry.dispose(); scene.remove(beam, glow); } });
  return g;
}
let glareTex = null;
function glare() { if (glareTex) return glareTex; const c = document.createElement('canvas'); c.width = c.height = 128; const q = c.getContext('2d'), r = q.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(.08, 'rgba(235,245,255,.75)'); r.addColorStop(.3, 'rgba(190,215,240,.16)'); r.addColorStop(1, 'rgba(0,0,0,0)'); q.fillStyle = r; q.fillRect(0, 0, 128, 128); return glareTex = new THREE.CanvasTexture(c); }
