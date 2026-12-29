// A fighter jet of the game's own design (no real type, badge or number), and how it flies: easy to keep in the air, hard to land well.
import * as THREE from 'three';
import { Car, paint, merge } from './car.js';
import { wallContacts } from './city.js';
import { lit, NOMIRROR } from './shade.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), UP = 1.95; // the middle of the body, above the wheels
const GREY = [.185, .20, .215], PALE = [.255, .27, .285], DARK = [.030, .032, .036], BLACK = [.010, .010, .012], STEEL = [.22, .22, .23], WHITE = [.55, .55, .55];
const solid = (g, c) => paint(g.index ? g.toNonIndexed() : g, c);
export function body(rings, col, n = 22) { // [x, middle height, half height, half width, squareness] from tail to nose
  const p = [], idx = []; for (const [x, y, h, w, q = 1] of rings) for (let k = 0; k < n; k++) { const a = k / n * 6.28318, e = v => Math.sign(v) * Math.abs(v) ** q; p.push(x, y + e(Math.sin(a)) * h, e(Math.cos(a)) * w); }
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + (k + 1) % n, c = a + n, d = b + n; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.length / 3 * 2), 2)); g.setIndex(idx); g.computeVertexNormals(); return solid(g, col);
}
function plate(pts, thick, place, col) { // a thin wing or fin from its outline [along, out]
  const s = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: thick * .45, bevelSize: thick * .8, bevelSegments: 1 }).translate(0, 0, -thick / 2); place(g); return solid(g, col);
}
export const both = f => [1, -1].flatMap(f), box = (w, h, d, x, y, z, c, rz = 0) => solid(new THREE.BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, z), c);
const flat = s => g => { g.rotateX(Math.PI / 2); if (s < 0) g.scale(1, 1, -1); }; // outline's second number becomes sideways
function fix(g, s) { if (s > 0) return g; const P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i += 3) for (const A of [P, N]) for (let k = 0; k < 3; k++) { const t = A.getComponent(i, k); A.setComponent(i, k, A.getComponent(i + 1, k)); A.setComponent(i + 1, k, t); } return g; } // a mirrored part's triangles face the right way again
let geo = null;
function build() {
  const main = merge([
    body([[-6.6, 0, .62, 1.18, .75], [-5.2, 0, .70, 1.34, .72], [-2.6, .02, .74, 1.42, .70], [0, .04, .74, 1.30, .72], [1.6, .06, .72, .98, .80], [3.2, .06, .64, .70, .95], [5.0, .00, .52, .54, 1], [6.4, -.08, .36, .38, 1], [7.6, -.14, .16, .17, 1], [8.3, -.17, .015, .015, 1]], GREY),
    body([[-5.6, .50, .10, .30], [-3.6, .66, .24, .38], [-.8, .80, .30, .42], [1.4, .84, .30, .42]], GREY, 14), // the spine behind the canopy
    ...both(s => [
      body([[-1.8, -.10, .52, .36, .6], [.6, -.10, .54, .38, .5], [2.05, -.06, .50, .34, .45]], PALE, 16).translate(0, 0, 1.06 * s), box(.06, .84, .54, 2.07, -.06, 1.06 * s, BLACK), // air intakes
      fix(plate([[1.9, .9], [-2.2, 4.9], [-3.5, 4.9], [-3.9, .9]], .10, flat(s), GREY), s), fix(plate([[3.9, .55], [1.7, 1.45], [1.5, .8]], .06, flat(s), PALE), s), fix(plate([[-4.6, 1.0], [-6.7, 2.75], [-7.5, 2.75], [-7.0, 1.0]], .07, flat(s), PALE), s),
      plate([[-3.6, 0], [-5.4, 2.35], [-6.5, 2.35], [-6.2, 0]], .08, g => { g.rotateX(.34 * s); g.translate(0, .42, .92 * s); }, GREY), box(1.0, .28, .05, -5.95, 2.35, 1.72 * s, DARK), // canted tails
      solid(new THREE.CylinderGeometry(.075, .075, 2.7, 10).rotateZ(-Math.PI / 2).translate(-2.7, 0, 4.98 * s), PALE), solid(new THREE.ConeGeometry(.075, .35, 10).rotateZ(-Math.PI / 2).translate(-1.18, 0, 4.98 * s), DARK), solid(new THREE.CylinderGeometry(.11, .11, 2.6, 10).rotateZ(-Math.PI / 2).translate(-1.6, -.42, 2.9 * s), PALE), box(1.0, .30, .06, -1.7, -.20, 2.9 * s, DARK), // stores under the wings
      solid(new THREE.CylinderGeometry(.46, .55, 1.0, 20, 1, true).rotateZ(Math.PI / 2).translate(-7.0, .02, .60 * s), STEEL), solid(new THREE.CircleGeometry(.44, 20).rotateY(-Math.PI / 2).translate(-6.9, .02, .60 * s), BLACK),
    ]), box(.5, .02, .05, 8.6, -.17, 0, STEEL), box(1.2, .06, .3, -1, -.70, 0, DARK),
  ]), gear = merge([box(.10, 1.2, .10, 4.3, -1.1, 0, WHITE), solid(new THREE.CylinderGeometry(.27, .27, .16, 16).rotateX(Math.PI / 2).translate(4.35, -1.68, 0), BLACK), ...both(s => [box(.13, 1.15, .13, -1.6, -1.0, 1.35 * s, WHITE, .1), solid(new THREE.CylinderGeometry(.36, .36, .24, 18).rotateX(Math.PI / 2).translate(-1.66, -1.59, 1.45 * s), BLACK)])]);
  const glass = new THREE.SphereGeometry(1, 24, 14).scale(1.75, .58, .46).rotateZ(-.03).translate(2.55, .62, 0), flame = new THREE.CylinderGeometry(.03, .38, 3.4, 14, 1, true).rotateZ(Math.PI / 2).translate(-1.7, 0, 0);
  return { main, gear, glass, flame };
}
let mats = null;
export function jetMesh() {
  geo = geo || build(); mats = mats || { glass: lit(new THREE.MeshStandardMaterial({ color: '#1a1408', roughness: .05, metalness: .6, envMapIntensity: 1.8 }), null, .5), shade: new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -20, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, uniforms: { k: { value: 1 } },
    vertexShader: 'varying vec2 vQ; void main() { vQ = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 vQ; uniform float k; void main() { gl_FragColor = vec4(vec3(mix(1. - .6 * k, 1., smoothstep(.1, 1., length(vQ)))), 1.); }' }) };
  const skin = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .46, metalness: .35, envMapIntensity: 1.1 }), null, .5), g = new THREE.Group(), tilt = new THREE.Group(), fire = new THREE.MeshBasicMaterial({ color: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const gear = new THREE.Mesh(geo.gear, skin), flames = [1, -1].map(s => { const m = new THREE.Mesh(geo.flame, fire); m.position.set(-7.4, .02, .60 * s); return m; }); tilt.add(new THREE.Mesh(geo.main, skin), new THREE.Mesh(geo.glass, mats.glass), gear, ...flames); tilt.position.y = UP; tilt.rotation.order = 'YZX';
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(17, 9).rotateX(-Math.PI / 2).translate(0, .16, 0), mats.shade); shade.layers.set(NOMIRROR); shade.renderOrder = 6; g.add(tilt, shade); const v = { value: 0 };
  Object.assign(g.userData, { body: tilt, tilt, gear, lit: false, wr: 1, spin: { value: 0 }, steer: { value: 0 }, lamps: { value: 0 }, brake: { visible: false }, free() { skin.dispose(); fire.dispose(); shade.geometry.dispose(); },
    burn() { skin.color.setRGB(.08, .075, .07); skin.roughness = 1; v.value = 0; fire.color.setRGB(0, 0, 0); }, detail() {}, power(k) { fire.color.setRGB(5 * k, 2.1 * k, 3.4 * k); for (const m of flames) { m.visible = k > .02; m.scale.set(.35 + k * (.8 + Math.random() * .15), 1, 1); } }, shade });
  return g;
}

export class Jet extends Car {
  constructor(scene) { super('jet', '#ffffff', scene, jetMesh()); Object.assign(this, { jet: true, alt: 0, pitch: 0, roll: 0, climb: 0, v: 0, sink: 0, y: 0, gun: 0, power: 0, lost: false }); }
  get speed() { return this.v; }
  get flying() { return this.alt > .05; }
  place(x, z, a) { Object.assign(this, { x, z, a, vx: 0, vz: 0, v: 0, alt: 0, pitch: 0, roll: 0, sink: 0 }); this.sync(); }
  sync() { const u = this.mesh.userData; this.mesh.position.set(this.x, this.alt, this.z); this.mesh.rotation.y = -this.a; u.tilt.rotation.set(this.roll, 0, this.pitch); u.shade.position.y = -this.alt; u.shade.visible = this.alt < 60; u.gear.visible = this.alt < 40; }
  animate(dt) { this.power += ((this.throttle > 0 ? 1 : this.v > 3 && !this.parked ? .25 : 0) - this.power) * Math.min(1, dt * 3); this.mesh.userData.power(this.hp > 0 ? this.power : 0); }
  // one step. throttle and brake 0 to 1, steer -1 to 1 (right), climb -1 to 1 (nose up). Returns how hard it hit something, 99 for a crash
  step(dt, C) {
    const empty = this.parked || this.lost; let hit = 0;
    if (this.hp <= 0) { this.v = this.vx = this.vz = 0; return 0; }
    if (!this.flying) { this.alt = 0; // on its wheels
      this.v += this.throttle > 0 && !empty ? 15 * this.throttle * dt : 0; this.v -= Math.min(this.v, ((this.brake > 0 || empty ? 20 : 0) + .6 + this.v * .012) * dt);
      if (!empty) this.a += this.steer * Math.min(.55, this.v * .05) / (1 + this.v / 45) * dt; const c = Math.cos(this.a), s = Math.sin(this.a);
      this.pitch += (0 - this.pitch) * Math.min(1, dt * 4); this.roll += (0 - this.roll) * Math.min(1, dt * 6);
      this.vx = c * this.v; this.vz = s * this.v; this.x += this.vx * dt; this.z += this.vz * dt;
      for (const [o, r] of [[5.5, 1.1], [0, 1.6], [-4.8, 1.7]]) for (const q of wallContacts(C, this.x + c * o, this.z + s * o, r, [])) { if (this.v > 22) return 99; this.x += q.nx * q.pen; this.z += q.nz * q.pen; hit = Math.max(hit, this.v); this.v *= .3; }
      if (this.v > 70 && this.climb > .1 && !empty) { this.alt = .1; this.pitch = .06; this.sink = 0; }
      if (C.inWater(this.x, this.z)) return 99;
      if (hit > 5) this.hp -= hit * 2;
    } else {
      const edge = C.bounds, far = Math.max(edge.x0 - 400 - this.x, this.x - edge.x1 - 400, edge.z0 - 400 - this.z, this.z - edge.z1 - 400), over = C.inPlay(this.x, this.z, -120); this.turning = far > 0;
      const home = Math.atan2((edge.z0 + edge.z1) / 2 - this.z, (edge.x0 + edge.x1) / 2 - this.x), off = Math.atan2(Math.sin(home - this.a), Math.cos(home - this.a)), steer = far > 0 ? clamp(off * 2, -1, 1) : empty ? .15 : this.steer; // past the edge of the map it turns itself back
      let climb = empty ? -.8 : this.climb; if (!over && !empty && this.alt < 70) climb = Math.max(climb, (70 - this.alt) / 25); // there's no city to land in between the parts of the map
      if (this.alt > 850) climb = Math.min(climb, -.15);
      const want = empty ? this.v : this.throttle > 0 ? 235 : this.brake > 0 ? 72 : 130; this.v += clamp(want - this.v, -17, this.throttle > 0 ? 20 : 8) * dt;
      this.pitch += clamp(climb * .72 - this.pitch, -.9, .9) * dt * 1.9; this.roll += (steer * 1.12 - this.roll) * Math.min(1, dt * 2.6); this.a += Math.sin(this.roll) * (.42 + 40 / Math.max(80, this.v) * .5) * dt;
      this.sink += (Math.max(0, 92 - this.v) * .13 - this.sink) * Math.min(1, dt * 1.5); const cp = Math.cos(this.pitch), up = Math.sin(this.pitch) * this.v - this.sink;
      this.vx = Math.cos(this.a) * cp * this.v; this.vz = Math.sin(this.a) * cp * this.v; this.x += this.vx * dt; this.z += this.vz * dt; this.alt += up * dt; this.up = up;
      if (this.alt < 330) { const c = Math.cos(this.a), s = Math.sin(this.a); for (const [o, w] of [[7, 0], [0, 0], [-1, 4.4], [-1, -4.4]]) if (C.topAt(this.x + c * o - s * w, this.z + s * o + c * w) > this.alt + .6) return 99; }
      if (this.alt <= 0) { // down: gently and level, or not at all
        if (C.inWater(this.x, this.z) || up < -13 || Math.abs(this.roll) > .6 || this.pitch < -.30 || empty) { this.alt = 0; return 99; }
        hit = -up; this.alt = 0; if (up < -6) this.hp -= (-up - 6) * 5; this.touched = true;
      }
    }
    this.sync(); return hit;
  }
}
