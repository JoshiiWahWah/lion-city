// Motorbikes: a small street bike of the game's own design, a helmeted rider for the ones in traffic, and a food box on some of
// them. Cheng rides with the same pose (POSES.ride). The whole bike leans into its turns (car.js, animate).
import * as THREE from 'three';
import { paint, merge } from './car.js';
import { lit, NOMIRROR } from './shade.js';
import { bodyGeometry, bodyMaterial, between, code, wear, POSES } from './human.js';

export const SEAT = { x: -.24, y: -.09 }; // where the rider's body sits, from the bike's middle and the ground
const R = .30, FX = .69, RX = -.62; // wheel size, axles
const DARK = [.014, .015, .017], STEEL = [.24, .25, .27], CHROME = [.50, .51, .53], SEATC = [.020, .019, .020], W = [1, 1, 1], GLASS = [.05, .06, .07];
const solid = (g, c) => paint(g.index ? g.toNonIndexed() : g, c);
const box = (w, h, d, x, y, z, c, rz = 0) => solid(new THREE.BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, z), c);
const ball = (a, b, d, x, y, z, c, rz = 0) => solid(new THREE.SphereGeometry(1, 14, 10).scale(a, b, d).rotateZ(rz).translate(x, y, z), c);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function rod(a, b, r0, r1, c, n = 8) { const d = V(...b).sub(V(...a)), g = new THREE.CylinderGeometry(r1, r0, d.length(), n); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return solid(g, c); }
const pair = f => [1, -1].flatMap(f);

const FORK = [.44, .98]; // the steering head: everything in front of it turns with the bars
const parts = {
  // painted panels (white here, tinted by the bike's colour)
  paint: () => [ball(.27, .125, .125, .10, .845, 0, W, -.12), ball(.16, .10, .11, .27, .80, 0, W, -.35), ball(.24, .060, .085, -.55, .835, 0, W, .20), ball(.13, .050, .070, -.74, .895, 0, W, .30), box(.30, .10, .13, .10, .30, 0, W, .16), ...pair(s => [ball(.22, .12, .025, .22, .66, .125 * s, W, -.5)])],
  frame: () => [rod([.38, .88, 0], [-.10, .62, 0], .035, .035, DARK), rod([.36, .80, 0], [.16, .36, 0], .030, .030, DARK), rod([-.10, .62, 0], [-.16, .34, 0], .038, .038, DARK), ...pair(s => [rod([-.14, .36, .075 * s], [RX, R, .085 * s], .026, .022, STEEL), rod([-.12, .66, .08 * s], [-.62, .80, .07 * s], .018, .016, DARK), rod([-.30, .70, .11 * s], [-.52, .36, .11 * s], .024, .020, CHROME)]),
    box(.30, .20, .24, .04, .44, 0, STEEL), box(.17, .18, .20, .10, .60, 0, DARK, -.25), ...[0, 1, 2, 3].map(i => box(.20, .010, .23, .10 + i * .008, .53 + i * .036, 0, STEEL, -.25)), ball(.09, .09, .15, .02, .42, 0, DARK), // engine and its fins
    ball(.33, .055, .125, -.25, .835, 0, SEATC, .05), ball(.20, .050, .100, -.50, .885, 0, SEATC, .14), // seat
    rod([.16, .52, .10], [.10, .24, .11], .020, .022, CHROME), rod([.10, .24, .11], [-.30, .30, .13], .024, .030, CHROME), rod([-.30, .30, .13], [-.68, .46, .16], .048, .044, DARK, 12), // exhaust
    ...pair(s => [box(.05, .020, .10, .02, .295, .17 * s, DARK), rod([-.15, .42, .10 * s], [-.12, .30, .16 * s], .012, .012, STEEL)]), box(.12, .010, .14, -.86, .70, 0, DARK, .9), box(.012, .09, .16, -.88, .62, 0, [.55, .55, .52], 0)],
  fork: () => [...pair(s => [rod([FORK[0] - .02, .98, .085 * s], [FX, R, .085 * s], .024, .020, CHROME), rod([FORK[0] + .06, .78, .085 * s], [FX, R, .085 * s], .032, .030, DARK), rod([FORK[0] - .04, 1.00, .02 * s], [FORK[0] - .10, 1.03, .33 * s], .013, .012, DARK), rod([FORK[0] - .10, 1.03, .24 * s], [FORK[0] - .115, 1.035, .365 * s], .019, .019, SEATC), rod([FORK[0] - .06, 1.04, .22 * s], [FORK[0] - .02, 1.17, .30 * s], .006, .006, DARK), ball(.018, .042, .060, FORK[0] - .02, 1.185, .31 * s, DARK)]),
    box(.10, .04, .22, FORK[0], .97, 0, DARK), ball(.085, .095, .10, FORK[0] + .11, .90, 0, DARK), box(.05, .07, .16, FORK[0] - .02, 1.04, 0, GLASS, .5), ball(.20, .035, .058, FX + .02, .635, 0, W, -.06)],
  wheel: () => [solid(new THREE.TorusGeometry(R - .052, .052, 10, 30), DARK), solid(new THREE.TorusGeometry(R - .098, .012, 6, 28), CHROME), solid(new THREE.CylinderGeometry(.045, .045, .13, 12).rotateX(Math.PI / 2), STEEL), solid(new THREE.CylinderGeometry(.115, .115, .006, 20).rotateX(Math.PI / 2).translate(0, 0, .055), CHROME), ...[0, 1, 2, 3, 4].map(i => solid(new THREE.BoxGeometry(R - .10, .026, .030).translate((R - .10) / 2, 0, 0).rotateZ(i * 1.2566), STEEL))],
  crate: () => [box(.44, .42, .46, -.72, 1.16, 0, W), box(.45, .02, .47, -.72, 1.375, 0, DARK), box(.45, .015, .47, -.72, 1.16, 0, [.6, .6, .58])],
  helmet: () => [ball(.128, .132, .112, 0, 0, 0, W), ball(.098, .052, .092, .046, -.002, 0, GLASS)],
};
const geo = {}, G = k => geo[k] || (geo[k] = merge(parts[k]()));
const tinted = (c, rough, metal) => lit(new THREE.MeshStandardMaterial({ color: c, vertexColors: true, roughness: rough, metalness: metal, envMapIntensity: 1.15 }), null, .5);
let plain = null, rubber = null, riderGeo = {}, shadowMat = null;
const HELMETS = ['#e8e6e0', '#17181b', '#b3262b', '#2b4f9a', '#d8a52a'], JACKETS = ['#2a3a5a', '#1c1c22', '#7a1f2a', '#3a5a46', '#c86a2a', '#8a8f98'], SKINS = ['#f1c8a5', '#d9a07a', '#c68a62', '#8a5a3c'];
const any = a => a[Math.floor(Math.random() * a.length)];

export function helmet(color) { // worn on a body in the riding pose, which leans .30 forward from the hips
  const m = new THREE.Mesh(G('helmet'), tinted(color, .18, .1)), y = 1.672 - .92; m.position.set(Math.sin(.30) * y + .012, .92 + Math.cos(.30) * y, 0); m.rotation.z = -.22; return m;
}
function rider(female) {
  const v = (c, a = 0) => { const k = code(c, [0, 0, 0, 0]); return { value: new THREE.Vector4(k[0] / 255, k[1] / 255, k[2] / 255, a) }; }, g = new THREE.Group();
  const set = female ? 'womenFar' : 'menFar', mat = bodyMaterial(set, { woman: female, uniforms: { iA: v(any(JACKETS), 17 / 255), iB: v('#23262e', 1 / 255), iC: v(any(SKINS)), iD: v('#141012'), iP: { value: new THREE.Vector4(0, 0, 0, POSES.ride) }, iQ: { value: new THREE.Vector4(wear('body', 'long', 'legs', 'shoes', ...(Math.random() < .3 ? ['pack'] : [])), between(Math.floor(Math.random() * 4), 1, Math.random() * .5), Math.random(), 0) } } });
  const body = new THREE.Mesh(riderGeo[set] = riderGeo[set] || bodyGeometry(set), mat), h = helmet(any(HELMETS)); g.add(body, h); g.position.set(SEAT.x, SEAT.y, 0); g.userData.free = () => { mat.dispose(); h.material.dispose(); }; return g;
}
function shadow() {
  shadowMat = shadowMat || new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -20, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    vertexShader: 'varying vec2 vQ; void main() { vQ = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 vQ; void main() { gl_FragColor = vec4(vec3(mix(.35, 1., smoothstep(.1, 1., length(vQ)))), 1.); }' });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.1).rotateX(-Math.PI / 2).translate(0, .035, 0), shadowMat); m.layers.set(NOMIRROR); m.renderOrder = 6; return m;
}

export function bikeMesh(color, ridden) {
  plain = plain || tinted('#ffffff', .42, .55); rubber = rubber || tinted('#ffffff', .6, .3);
  const g = new THREE.Group(), body = new THREE.Group(), front = new THREE.Group(), shell = tinted(color, .20, .25), head = new THREE.MeshBasicMaterial({ color: 0, fog: false }), tail = new THREE.MeshBasicMaterial({ color: 0, fog: false });
  const mesh = (k, m) => new THREE.Mesh(G(k), m), fw = mesh('wheel', rubber), rw = mesh('wheel', rubber); fw.position.set(FX - FORK[0], R, 0); rw.position.set(RX, R, 0);
  const fork = mesh('fork', plain); fork.position.x = -FORK[0]; const lamp = new THREE.Mesh(new THREE.CircleGeometry(.062, 16).rotateY(Math.PI / 2).translate(FORK[0] + .197 - FORK[0], .90, 0), head); front.position.x = FORK[0]; front.add(fork, fw, lamp);
  const back = new THREE.Mesh(new THREE.BoxGeometry(.018, .040, .11).translate(-.865, .905, 0), tail); body.add(mesh('frame', plain), mesh('paint', shell), rw, front, back);
  const crate = ridden && Math.random() < .45 ? new THREE.Mesh(G('crate'), tinted(any(['#1f8f6a', '#c9562a', '#c23a6a', '#d9b02a']), .7, 0)) : null; if (crate) body.add(crate);
  const man = ridden ? rider(Math.random() < .3) : null; if (man) body.add(man); const shade = shadow(); g.add(body, shade);
  let spin = 0, steer = 0, stop = false, lit2 = 1; const glow = () => { head.color.setRGB(9 * lit2, 8 * lit2, 6.4 * lit2); tail.color.setRGB((stop ? 9 : 2.2) * lit2, .10 * lit2, .08 * lit2); }; glow();
  Object.assign(g.userData, { body, lit: false, lean: true, wr: R, rider: man, crate, spin: { get value() { return spin; }, set value(v) { spin = v; fw.rotation.z = rw.rotation.z = v; } }, steer: { get value() { return steer; }, set value(v) { steer = v; front.rotation.y = v; } },
    lamps: { get value() { return lit2; }, set value(v) { if (v !== lit2) { lit2 = v; glow(); } } }, brake: { get visible() { return stop; }, set visible(v) { if (v !== stop) { stop = v; glow(); } } },
    free() { shell.dispose(); head.dispose(); tail.dispose(); shade.geometry.dispose(); lamp.geometry.dispose(); back.geometry.dispose(); if (crate) crate.material.dispose(); if (man) man.userData.free(); },
    burn() { shell.color.setRGB(.012, .011, .010); shell.roughness = 1; if (man) man.visible = false; }, detail(d) { shade.visible = d < 90; g.visible = d < 420; } });
  return g;
}
