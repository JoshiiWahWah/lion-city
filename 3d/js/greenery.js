// The trees of Singapore's streets: spreading rain trees, round angsanas and palms. Each kind is grown once from a trunk, limbs and
// twigs with sprays of leaves on them, then drawn at three levels: every leaf spray close to you, bunches further off, a few cards far away.
import * as THREE from 'three';
import { LIGHT, NOMIRROR, lightUniforms } from './shade.js';

let seed = 5;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, span = (a, b) => a + rnd() * (b - a);
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
export const KIND = { rain: 0, round: 1, palm: 2 };

// ------------------------------------------------------------------ leaves: four pictures side by side, stalk at the bottom
const CELL = { spray: 0, broad: 1, frond: 2, blade: 3 };
function leafTexture() {
  const N = 512, c = document.createElement('canvas'); c.width = N * 4; c.height = N; const g = c.getContext('2d');
  const leaf = (x, y, a, l, w, v) => { // one leaf from its stalk at x, y: a lit half, a darker half, a pale rib
    g.save(); g.translate(x, y); g.rotate(a); const col = (k, b = .52) => `rgb(${v * k * .78 | 0},${v * k | 0},${v * k * b | 0})`;
    for (const s of [1, -1]) { g.fillStyle = col(s > 0 ? 1 : .80); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * .25, s * w * .75, l * .7, s * w * .62, l, 0); g.fill(); }
    g.strokeStyle = col(1.22, .7); g.lineWidth = Math.max(.7, w * .07); g.beginPath(); g.moveTo(0, 0); g.lineTo(l * .92, 0); g.stroke(); g.restore(); };
  const stalk = (pts, w) => { g.strokeStyle = 'rgb(86,82,52)'; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(...pts[0]); g.quadraticCurveTo(...pts[1], ...pts[2]); g.stroke(); };
  const tone = () => 128 + rnd() * 110;
  { // rain tree: feathery, small paired leaflets on side stalks
    for (let k = 0; k < 3; k++) { const x0 = 256, lean = [-120, 120, 0][k], tip = [40, 40, 0][k]; stalk([[x0, 510], [x0 + lean * .4, 280], [x0 + lean, 24 + tip]], 5);
      for (let i = 0; i < 9; i++) { const t = .16 + i * .096, u = 1 - t, x = u * u * x0 + 2 * u * t * (x0 + lean * .4) + t * t * (x0 + lean), y = u * u * 510 + 2 * u * t * 280 + t * t * (24 + tip);
        for (const s of [1, -1]) { const L = (165 - Math.abs(t - .5) * 150) * span(.7, 1.15), a = -Math.PI / 2 + s * span(.85, 1.15) + lean * .0016, ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L; stalk([[x, y], [(x + ex) / 2, (y + ey) / 2 + 4], [ex, ey]], 1.8);
          for (let j = 2; j < 11; j++) { const q = j / 10.4, px = x + (ex - x) * q, py = y + (ey - y) * q; for (const o of [1, -1]) leaf(px, py, a + o * span(.8, 1.2), span(13, 19) * (1 - q * .25), span(5.5, 8), tone()); } } } } }
  { // angsana: bigger oval leaves, alternate along drooping stalks
    for (let k = 0; k < 5; k++) { const lean = [-190, 190, -95, 95, 0][k], top = [150, 150, 60, 60, 26][k], x0 = N + 256; stalk([[x0, 510], [x0 + lean * .5, 330], [x0 + lean, top]], 4);
      for (let i = 0; i < 12; i++) { const t = .2 + i * .07, u = 1 - t, x = u * u * x0 + 2 * u * t * (x0 + lean * .5) + t * t * (x0 + lean), y = u * u * 510 + 2 * u * t * 330 + t * t * top; for (const s of [1, -1]) leaf(x, y, -Math.PI / 2 + lean * .003 + s * span(.6, 1.2), span(44, 66), span(20, 28), tone()); } } }
  { // a palm frond: long thin leaflets either side of the rib
    const x0 = N * 2 + 256; for (let i = 0; i < 86; i++) { const y = 500 - i * 5.0, t = i / 86, L = 232 * Math.min(1, .35 + t * 3) * Math.sqrt(1 - t * t * .93); for (const s of [1, -1]) leaf(x0, y, -Math.PI / 2 + s * (1.12 - t * .62 + span(-.07, .07)), L * span(.88, 1), 9, tone()); } stalk([[x0, 512], [x0, 260], [x0, 60]], 7); }
  { // left half: one broad fern blade; right half: a tuft of grass
    const x0 = N * 3; g.save(); g.beginPath(); g.rect(x0, 0, 256, N); g.clip(); leaf(x0 + 128, 510, -Math.PI / 2, 500, 150, 205); for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(20,40,10,${.10 + rnd() * .12})`; g.lineWidth = 2; g.beginPath(); g.moveTo(x0 + 128, 490 - i * 12); g.lineTo(x0 + (i % 2 ? 10 : 246), 440 - i * 12); g.stroke(); } g.restore();
    for (let i = 0; i < 70; i++) { const x = x0 + 384 + span(-46, 46), a = -Math.PI / 2 + (x - x0 - 384) * .009 + span(-.16, .16); leaf(x, 512, a, span(190, 460), span(7, 11), tone()); } }
  const t = new THREE.CanvasTexture(c); t.premultiplyAlpha = true; t.anisotropy = 4; return t;
}

// ------------------------------------------------------------------ geometry
class Wood { // tubes along curves; aW: metres round and along (for the bark), how open to the sky, what it is (0 bark, 1 palm trunk, 2 green shaft, 3 soil)
  constructor() { this.P = []; this.N = []; this.W = []; this.I = []; }
  tube(pts, radii, sides, { ao = 1, what = 0, flare = 0 } = {}) {
    const o = this.P.length / 3, n = pts.length, ref = Math.abs(pts[n - 1].clone().sub(pts[0]).normalize().y) > .9 ? V(1, 0, 0) : UP; let along = 0; const T = V(), S = V(), B = V();
    for (let i = 0; i < n; i++) { T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize(); S.crossVectors(T, ref).normalize(); B.crossVectors(S, T); if (i) along += pts[i].distanceTo(pts[i - 1]);
      for (let k = 0; k <= sides; k++) { const a = k / sides * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), root = flare * Math.max(0, 1 - along / .9) ** 2, r = radii[i] * (1 + root * (.55 + .45 * Math.cos(a * 5 + 1) + .2 * Math.cos(a * 3))); // buttresses spread at the foot
        this.P.push(pts[i].x + (S.x * c + B.x * s) * r, pts[i].y + (S.y * c + B.y * s) * r, pts[i].z + (S.z * c + B.z * s) * r); this.N.push(S.x * c + B.x * s, S.y * c + B.y * s, S.z * c + B.z * s); this.W.push(a * radii[0], along, typeof ao === 'function' ? ao(i / (n - 1)) : ao, what); } }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const a = o + i * (sides + 1) + k, b = a + sides + 1; this.I.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  soil(r) { const o = this.P.length / 3, n = 18; this.P.push(0, .125, 0); this.N.push(0, 1, 0); this.W.push(0, 0, .55, 3); for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; this.P.push(Math.cos(a) * r, .115, Math.sin(a) * r); this.N.push(0, 1, 0); this.W.push(Math.cos(a) * r, Math.sin(a) * r, 1, 4); if (i) this.I.push(o, o + i + 1, o + i); } }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(this.W, 4)); g.setIndex(this.I); return g; }
}
class Leaves { // folded cards; aL: picture's place and how open to the sky, a number of its own for colour and wind
  constructor(heart) { this.heart = heart; this.P = []; this.N = []; this.L = []; this.I = []; }
  card(at, dir, up, len, wide, cell, ao, { bend = 0, fold = .22, steps = 1, half = 0, soft = 1 } = {}) { // grows from `at` along dir, facing up
    const own = rnd(), d = dir.clone().normalize(), s = V().crossVectors(d, up).normalize(), u = V().crossVectors(s, d), p = at.clone(), o = this.P.length / 3, n = V(), q = V();
    const u0 = (cell + (half ? (half - 1) * .5 : 0)) / 4 + .002, u1 = u0 + (half ? .125 : .25) - .004;
    for (let i = 0; i <= steps; i++) { const t = i / steps; for (const k of [-1, 0, 1]) { q.copy(p).addScaledVector(s, k * wide / 2).addScaledVector(u, Math.abs(k) * wide * -fold);
        n.copy(q).sub(this.heart).setY((q.y - this.heart.y) * 1.5).normalize().lerp(u.y < 0 ? n.clone().copy(u).negate() : u, 1 - soft).normalize(); this.P.push(q.x, q.y, q.z); this.N.push(n.x, n.y, n.z); this.L.push(u0 + (u1 - u0) * (k + 1) / 2, t, ao, own); }
      if (i < steps) { p.addScaledVector(d, len / steps); d.applyAxisAngle(s, -bend / steps); u.crossVectors(s, d); } }
    for (let i = 0; i < steps; i++) for (const k of [0, 1]) { const a = o + i * 3 + k, b = a + 3; this.I.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  fern(at, r, ao = .8) { for (let i = 0; i < 11; i++) { const a = i * 2.4 + rnd(), e = span(.5, 1.1); this.card(at, V(Math.cos(a), e, Math.sin(a)), V(-Math.cos(a) * e, 1, -Math.sin(a) * e), r * span(.8, 1.2), r * .26, CELL.blade, ao, { bend: 1.5, fold: .12, steps: 3, half: 1, soft: .35 }); } }
  grass(r) { for (let i = 0; i < 13; i++) { const a = i * 2.4 + rnd(), d = r * Math.sqrt((i + 2) / 15), h = span(.22, .42); this.card(V(Math.cos(a) * d, .08, Math.sin(a) * d), V(span(-.3, .3), 1, span(-.3, .3)), V(Math.cos(a * 3), 0, Math.sin(a * 3)), h, h * .9, CELL.blade, .75, { fold: 0, half: 2, soft: 0 }); } }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('aL', new THREE.Float32BufferAttribute(this.L, 4)); g.setIndex(this.I); return g; }
}
const curve = (a, b, dir, n) => { const c = a.clone().addScaledVector(dir, a.distanceTo(b) * .55), out = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push(V(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y, u * u * a.z + 2 * u * t * c.z + t * t * b.z)); } return out; };
const taper = (n, a, b) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * Math.pow(i / n, .8));

function broadleaf(kind) { // a crown of twig ends, reached from the trunk by limbs, boughs and twigs
  const rain = kind === KIND.rain, tips = [], heart = rain ? V(0, 5.0, 0) : V(0, 6.6, 0), N = rain ? 120 : 125, fork = rain ? 2.9 : 3.3, cell = rain ? CELL.spray : CELL.broad;
  for (let i = 0; i < N; i++) { const a = i * 2.39996 + rnd() * .5;
    if (rain) { const R = 5.5 * Math.sqrt((i + .5) / N) * span(.92, 1.06), low = R > 3.4 && rnd() < .30 ? span(.5, 1.1) : 0; tips.push(V(Math.cos(a) * R, 6.0 + 2.2 * Math.sqrt(Math.max(0, 1 - (R / 6.1) ** 2)) + span(-.40, .30) - low, Math.sin(a) * R)); }
    else { const y = 1 - (i + .5) / N * 1.62, r = Math.sqrt(Math.max(0, 1 - y * y)) * span(.80, 1.05); tips.push(V(Math.cos(a) * r * 3.5, 6.7 + y * 2.9 + span(-.3, .3), Math.sin(a) * r * 3.5)); } }
  const nearest = (p, L) => L.reduce((b, q) => q.at.distanceToSquared(p) < b.at.distanceToSquared(p) ? q : b), limbs = [], n1 = rain ? 6 : 5;
  for (let i = 0; i < n1; i++) { const a = i / n1 * 6.283 + span(-.25, .25), R = rain ? span(2.5, 3.2) : span(1.3, 1.9); limbs.push({ at: V(Math.cos(a) * R, rain ? span(6.0, 6.7) : span(5.8, 7.6), Math.sin(a) * R) }); } limbs.push({ at: V(.2, rain ? 7.2 : 8.4, -.1) });
  const lean = V(.14, fork, .05), trunk = [V(0, -.1, 0), V(.02, .3, 0), V(.06, .8, .02), V(.02, fork * .55, .06), lean];
  for (const l of limbs) { const d = l.at.clone().sub(lean).setY(0); l.pts = curve(lean.clone().add(V(0, span(-.45, .05), 0)), l.at, d.normalize().multiplyScalar(rain ? .55 : .35).add(UP).normalize(), 8); }
  const boughs = []; for (const l of limbs) { const mine = tips.filter(t => nearest(t, limbs) === l), k = Math.max(2, Math.round(mine.length / 6)); for (let i = 0; i < k; i++) { const s = mine[Math.floor((i + .5) / k * mine.length)]; boughs.push({ at: s.clone().lerp(l.at, .38).add(V(0, -.35, 0)), l, from: 4 + i % 5 }); } }
  const twigs = tips.map(t => ({ t, b: nearest(t, boughs) })), open = p => Math.min(1, .42 + .68 * Math.max(0, (p.y - heart.y) / 3.4) + .16 * Math.hypot(p.x, p.z) / (rain ? 5.5 : 3.5));
  const wood = fine => { const W = new Wood(), r0 = rain ? .36 : .30; W.tube(trunk, [r0 * 1.12, r0 * 1.02, r0, r0 * .86, r0 * .80], fine ? 14 : 6, { flare: fine ? .65 : .4, ao: t => .55 + .3 * t });
    for (const l of limbs) W.tube(fine ? l.pts : l.pts.filter((_, i) => i % 2 === 0), taper(fine ? 8 : 4, r0 * .56, .07), fine ? 8 : 4, { ao: .62 });
    if (fine) { for (const b of boughs) { const p = b.l.pts[Math.min(8, b.from)], q = b.l.pts[Math.min(8, b.from) - 1]; b.pts = curve(p, b.at, p.clone().sub(q).normalize(), 4); W.tube(b.pts, taper(4, .075, .034), 5, { ao: .6 }); }
      for (const w of twigs) { const p = w.b.pts[2 + (w.t.x * 7 & 1)]; W.tube(curve(p, w.t, p.clone().sub(w.b.pts[1]).normalize(), 2), [.030, .020, .010], 3, { ao: .62 }); } W.soil(1.25); }
    return W.geometry(); };
  const leaves = level => { const L = new Leaves(heart), list = level === 2 ? tips.filter((_, i) => i % 8 === 0) : tips; seed = 91 + kind;
    for (const t of list) { const out = V(t.x, 0, t.z).normalize(), a0 = Math.atan2(out.z, out.x), k = [6, 1, 1][level], ao = open(t);
      for (let i = 0; i < k; i++) { const a = a0 + (level ? span(-.6, .6) : (i - k / 2) * 1.02 + span(-.4, .4)), e = level ? span(-.35, .25) : span(-.75, .40), d = V(Math.cos(a), e, Math.sin(a)).normalize(), roll = level ? span(-.75, .75) : span(-.95, .95), up = UP.clone().applyAxisAngle(d, roll), len = level === 2 ? span(4.4, 5.4) : level ? span(2.2, 2.7) : rain ? span(1.05, 1.45) : span(1.0, 1.35);
        L.card(t.clone().addScaledVector(d, level ? -len * .5 : -.12), d, up, len, len * (level ? 1 : .92), cell, ao * span(.82, 1), { bend: level ? 0 : span(.2, .8), fold: level ? .06 : .14, steps: level ? 1 : 2, soft: level ? .95 : .72 }); } }
    if (!level) { L.fern(V(lean.x + .12, fork + .25, lean.z + .1), .62, .7); for (const [l, i, r] of rain ? [[0, 3, .55], [2, 4, .48], [4, 3, .5]] : [[1, 3, .45]]) { const p = limbs[l].pts[i]; L.fern(p.clone().add(V(0, .12, 0)), r, .75); } L.grass(1.35); }
    return L.geometry(); };
  return [[wood(true), leaves(0)], [wood(false), leaves(1)], [wood(false), leaves(2)]];
}
function palm() {
  const top = V(.30, 7.4, .12), pts = curve(V(0, -.1, 0), top, V(-.05, 1, 0).normalize(), 9), shaft = [top, top.clone().add(V(.03, .5, .01)), top.clone().add(V(.06, 1.0, .02))], crown = shaft[2], heart = crown.clone().add(V(0, -1.2, 0));
  const wood = fine => { const W = new Wood(); W.tube(fine ? pts : pts.filter((_, i) => i % 3 === 0), pts.filter((_, i) => fine || i % 3 === 0).map((p, i, a) => .135 + .075 * Math.exp(-i / a.length * 9) + .02 * Math.sin(i / a.length * 3)), fine ? 12 : 5, { what: 1, ao: .85 }); W.tube(shaft, [.125, .135, .06], fine ? 10 : 4, { what: 2, ao: .8 }); if (fine) W.soil(.8); return W.geometry(); };
  const leaves = level => { const L = new Leaves(heart), n = [17, 12, 8][level]; seed = 77; for (let i = 0; i < n; i++) { const a = i * 2.39996, e = 1.5 - i / n * 1.75, d = V(Math.cos(a), e, Math.sin(a)).normalize(), up = V(-Math.cos(a) * e, 1, -Math.sin(a) * e); L.card(crown.clone().add(V(0, span(-.12, .05), 0)), d, up, span(2.7, 3.2), 1.15, CELL.frond, .72 + .28 * Math.min(1, Math.max(0, e)), { bend: span(1.3, 1.8), fold: .20, steps: [7, 4, 3][level], soft: .45 }); } if (!level) L.grass(.9); return L.geometry(); };
  return [[wood(true), leaves(0)], [wood(false), leaves(1)], [wood(false), leaves(2)]];
}

// ------------------------------------------------------------------ planting
// trees: [x, z, kind]; returns update(camera), which picks the trees shown in full and swaps the rest by distance
export function plantTrees(root, trees, byChunk, smooth, q) {
  const range = q.trees > 1000 ? 58 : 30, cap = q.trees > 1000 ? [34, 26, 26] : [9, 7, 8], uR = { value: new THREE.Vector3(1e9, 1e9, range) }; // where you are, and how far out trees are shown in full
  const vs = (leaf, full) => `varying vec3 vWP, vN; varying vec4 vK; varying float vT, vF; attribute vec4 ${leaf ? 'aL' : 'aW'}; uniform vec3 uR; uniform float uTime;
    void main() { vec3 at = instanceMatrix[3].xyz; vT = fract(at.x * .37 + at.z * .73); float f = clamp((distance(at.xz, uR.xy) - uR.z) / 7. + 1., 0., 1.); vF = ${full ? '1. - smoothstep(.5, 1., f)' : 'cameraPosition.y < 0. ? 1. : smoothstep(0., .5, f)'}; // the mirror in the wet road always shows the plainer trees
      vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vK = ${leaf ? 'aL' : 'aW'};
      ${leaf ? `float t = uTime * 1.1 + at.x * .3 + at.z * .2, h = max(0., position.y - 1.) * .012; w.x += (sin(t) + .5 * sin(t * 2.3 + position.z)) * h; w.z += cos(t * .8 + position.x * .5) * h; ${full ? 'float r = uTime * 3.1 + aL.w * 40.; w.y += sin(r) * aL.y * .022; w.x += cos(r * 1.3) * aL.y * .014;' : ''}` : ''}
      vWP = w.xyz; vN = normalize(mat3(instanceMatrix) * normal); gl_Position = vF <= 0. ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * w; }`;
  const fade = smooth ? '' : 'if (vF < .99 && vF < fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584))))) discard;', tex = { value: leafTexture() };
  const leafMat = full => new THREE.ShaderMaterial({ side: THREE.DoubleSide, alphaToCoverage: smooth, uniforms: lightUniforms({ map: tex, uR }), vertexShader: vs(true, full),
    fragmentShader: `varying vec3 vWP, vN; varying vec4 vK; varying float vT, vF; uniform sampler2D map; ${LIGHT}
      void main() { ${fade} if (inTheWay(vWP)) discard; vec4 t = texture2D(map, vK.xy); float dist = length(cameraPosition - vWP), cut = mix(.42, .26, smoothstep(12., 90., dist)); ${smooth ? 'float a = clamp((t.a - cut) / max(fwidth(t.a), .001) + .5, 0., 1.); if (a < .05) discard; a *= vF;' : 'float a = 1.; if (t.a < cut) discard;'}
        vec3 n = normalize(vN), tx = t.rgb / max(t.a, .05); float up = n.y * .5 + .5, ao = vK.z, k = fract(vT * 3. + vK.w * .35);
        vec3 alb = tx * mix(vec3(.098, .112, .072), vec3(.158, .150, .078), k) * (.72 + .5 * vK.w), lp = lampAt(vWP);
        vec3 through = tx * vec3(.13, .165, .055) * uSkyA * (1. - .7 * up) * ao; // light coming down through the leaves
        vec3 c = alb * (mix(uSkyB * .8, uSkyA * 1.05, smoothstep(.1, 1., up)) * ao + lp * (1.15 - .62 * up) * mix(.6, 1., ao) + movingLight(vWP, n) * 1.2) + through;
        gl_FragColor = vec4(fogged(c, dist, vWP.y), a); }` });
  const barkMat = full => new THREE.ShaderMaterial({ side: THREE.FrontSide, alphaToCoverage: smooth, uniforms: lightUniforms({ uR }), vertexShader: vs(false, full),
    fragmentShader: `varying vec3 vWP, vN; varying vec4 vK; varying float vT, vF; ${LIGHT}
      void main() { ${fade} if (inTheWay(vWP)) discard; vec3 n = normalize(vN), alb; float dist = length(cameraPosition - vWP), h = 0., what = vK.w;
        vec4 b = texture2D(uNoise, vec2(vK.x * .85 + vT, vK.y * .17)), c2 = texture2D(uNoise, vec2(vK.x * 2.6, vK.y * .62 + vT)), l = texture2D(uNoise, vWP.xz * .11 + vWP.y * .19);
        if (what > 2.5) { float edge = what - 3.; vec4 g = texture2D(uNoise, vWP.xz * .9); if (edge > .55 + g.a * .45) discard; alb = mix(vec3(.060, .046, .034), vec3(.105, .080, .050), g.r) * (.6 + .5 * g.b); if (texture2D(uNoise, vWP.xz * .37).b > .93) alb = vec3(.15, .10, .035); n = vec3(0., 1., 0.); } // bare earth and fallen leaves
        else if (what > 1.5) alb = mix(vec3(.050, .095, .028), vec3(.085, .125, .045), b.g) * (.8 + .3 * c2.r); // a palm's green shaft
        else if (what > .5) { float ring = fract(vK.y * 5.5 + b.g * .35); h = smoothstep(0., .16, ring) * smoothstep(1., .8, ring); alb = vec3(.150, .142, .128) * (.45 + .55 * h) * (.7 + .5 * c2.a); h *= .008; } // ringed grey trunk
        else { float crack = smoothstep(.30, .62, b.r * .55 + c2.r * .55); h = crack * .022 + c2.a * .008; alb = mix(vec3(.030, .024, .019), mix(vec3(.098, .084, .068), vec3(.135, .125, .108), b.a), crack); // cracked bark, pale lichen, moss on top of the limbs
          alb = mix(alb, vec3(.175, .185, .155), smoothstep(.60, .74, l.a) * .55 * crack); alb = mix(alb, vec3(.040, .062, .016), smoothstep(.25, .8, n.y + (l.g - .5) * .8) * .8 * step(1.2, vWP.y)); }
        ${full ? `if (what < 1.5 && dist < 22.) { vec3 sx = dFdx(vWP), sy = dFdy(vWP), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1); n = normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * smoothstep(22., 10., dist)); }` : ''}
        vec3 lp = lampAt(vWP); alb *= vK.z; float side = .5 + .5 * n.y;
        gl_FragColor = vec4(fogged(alb * (mix(uSkyB * 1.3, uSkyA, side * .75 + .1) + lp * (.45 + .4 * max(0., n.y) + .25 * max(0., dot(n, normalize(vec3(.4, .5, .6))))) + movingLight(vWP, n) * 1.3), dist, vWP.y), ${smooth ? 'vF' : '1.'}); }` });
  const G = [broadleaf(0), broadleaf(1), palm()], mats = [[barkMat(true), leafMat(true)], [barkMat(false), leafMat(false)]], chunks = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), SZ = 200; seed = 5;
  for (const list of byChunk(trees, t => t, SZ)) { const box = new THREE.Group(), ox = (Math.floor(list[0][0] / SZ) + .5) * SZ, oz = (Math.floor(list[0][1] / SZ) + .5) * SZ, sorts = []; root.add(box); chunks.push({ x: ox, z: oz, box, sorts }); for (let kind = 0; kind < 3; kind++) {
    const mine = list.filter(t => t[2] === kind); if (!mine.length) continue; const arr = new Float32Array(mine.length * 16);
    mine.forEach(([x, z], i) => { const s = kind === 2 ? span(.82, 1.12) : span(.80, 1.26); M.compose(V(x, 0, z), Q.setFromAxisAngle(UP, rnd() * 6.283), V(s, s * span(.88, 1.12), s)).toArray(arr, i * 16); });
    const share = new THREE.InstancedBufferAttribute(arr, 16), mk = level => G[kind][level].map((g, i) => { const m = new THREE.InstancedMesh(g, mats[1][i], mine.length); m.instanceMatrix = share; m.computeBoundingSphere(); box.add(m); return m; });
    sorts.push({ kind, arr, n: mine.length, mid: mk(1), far: mk(2) });
  } }
  const full = G.map((g, k) => g[0].map((geo, i) => { const m = new THREE.InstancedMesh(geo, mats[0][i], cap[k]); m.count = 0; m.frustumCulled = false; m.layers.set(NOMIRROR); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(m); return m; })); let lx = 1e9, lz = 1e9;
  // take away the trees round a place (a nightclub's door)
  const clear = (x, z, r) => { lx = 1e9; for (const b of chunks) if (Math.abs(b.x - x) < SZ && Math.abs(b.z - z) < SZ) for (const s of b.sorts) for (let i = 0; i < s.n; i++) if (Math.hypot(s.arr[i * 16 + 12] - x, s.arr[i * 16 + 14] - z) < r) { s.arr[i * 16 + 12] = 1e6; s.mid[0].instanceMatrix.needsUpdate = true; } };
  return Object.assign(cam => {
    uR.value.x = cam.x; uR.value.y = cam.z;
    for (const b of chunks) { const d = Math.hypot(cam.x - b.x, cam.z - b.z), n = d < 210; if (!(b.box.visible = d < 1500)) continue; for (const s of b.sorts) { s.mid[0].visible = s.mid[1].visible = n; s.far[0].visible = !n && d < 520; s.far[1].visible = !n; } }
    if (Math.hypot(cam.x - lx, cam.z - lz) < 4) return; lx = cam.x; lz = cam.z; let R = range;
    const near = [[], [], []]; for (const b of chunks) { if (Math.abs(b.x - lx) > SZ / 2 + range + 5 || Math.abs(b.z - lz) > SZ / 2 + range + 5) continue; for (const s of b.sorts) for (let i = 0; i < s.n; i++) { const d = Math.hypot(s.arr[i * 16 + 12] - lx, s.arr[i * 16 + 14] - lz); if (d < range + 5) near[s.kind].push([d, s.arr, i * 16]); } }
    near.forEach((L, k) => { L.sort((a, b) => a[0] - b[0]); if (L.length > cap[k]) { R = Math.min(R, L[cap[k]][0] - 5); L.length = cap[k]; } for (const m of full[k]) { L.forEach(([, a, o], i) => { for (let j = 0; j < 16; j++) m.instanceMatrix.array[i * 16 + j] = a[o + j]; }); m.count = L.length; m.instanceMatrix.needsUpdate = true; } });
    uR.value.z = Math.max(12, R);
  }, { clear });
}
