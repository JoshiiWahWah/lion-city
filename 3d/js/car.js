// Cars: low-poly models built in code, and arcade physics (wet roads, handbrake drifts, wall hits).
import * as THREE from 'three';
import { wallContacts } from './city.js';

// side profile (length along x, height y), extruded across the width
const PROFILES = {
  sports: [[-2.25, .32], [2.3, .32], [2.35, .6], [1.6, .82], [.7, .9], [-.1, 1.28], [-1.05, 1.3], [-1.9, 1.0], [-2.3, .95]],
  sedan: [[-2.3, .34], [2.3, .34], [2.35, .7], [1.4, .9], [.75, .95], [.1, 1.45], [-1.3, 1.47], [-1.9, 1.02], [-2.32, .98]],
  van: [[-2.4, .36], [2.35, .36], [2.4, .9], [1.9, 1.1], [1.35, 1.95], [-2.35, 2.0], [-2.42, 1.0]],
};
const GLASS = { sports: [[1.55, .84], [.72, .92], [-.08, 1.25], [-1.0, 1.27], [-1.8, 1.0], [.7, .9]], sedan: [[1.35, .92], [.75, .97], [.12, 1.42], [-1.28, 1.44], [-1.85, 1.03], [.7, .95]],
  van: [[1.85, 1.12], [1.33, 1.9], [-2.3, 1.95], [-2.36, 1.12]] };

function extrudeProfile(pts, width, bevel) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  return g.index ? g.toNonIndexed() : g;
}
export function paint(geo, rgb) {
  const n = geo.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(rgb, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); geo.deleteAttribute('uv');
  return geo;
}
export function merge(geos) {
  const total = geos.reduce((s, g) => s + g.attributes.position.count, 0), out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const arr = new Float32Array(total * 3); let o = 0;
    for (const g of geos) { const a = g.attributes[name].array; arr.set(a, o); o += a.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  out.computeBoundingSphere();
  return out;
}
const box = (w, h, d, x, y, z, rgb) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed(), rgb);
const rgbOf = c => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };

const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3, metalness: .35, envMapIntensity: 1.4 });
const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
export const barMats = [new THREE.MeshBasicMaterial({ color: new THREE.Color(5, .3, .3), toneMapped: false }), new THREE.MeshBasicMaterial({ color: new THREE.Color(.3, .6, 6), toneMapped: false }),
  new THREE.MeshBasicMaterial({ color: 0x222228 })];
const brakeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, .15, .1), toneMapped: false });

function policeDecal() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#1b2a6b'; g.fillRect(0, 40, 256, 24);
  g.fillStyle = '#1b2a6b'; g.font = 'bold 34px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('POLICE', 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let decalMat = null;
const geoCache = new Map(); // car geometry is shared by every car of the same type and colour, so spawning traffic doesn't leak GPU memory
const cached = (k, make) => geoCache.get(k) || geoCache.set(k, make()).get(k);

export function makeCarMesh(type, color) {
  const prof = type === 'van' ? 'van' : type === 'sports' ? 'sports' : 'sedan';
  const width = prof === 'van' ? 2.0 : prof === 'sports' ? 1.95 : 1.85;
  const g = new THREE.Group();
  g.add(new THREE.Mesh(cached(`body|${type}|${color}`, () => bodyGeometry(type, prof, width, color)), bodyMat));
  const front = prof === 'van' ? 2.42 : 2.36, back = prof === 'van' ? -2.44 : -2.34, hy = prof === 'van' ? .85 : .62;
  g.add(new THREE.Mesh(cached(`lights|${prof}`, () => merge([box(.06, .14, .42, front, hy, .62, [6, 5.6, 4.6]), box(.06, .14, .42, front, hy, -.62, [6, 5.6, 4.6]),
    box(.06, .12, .5, back, hy + .12, .6, [2.2, .1, .08]), box(.06, .12, .5, back, hy + .12, -.6, [2.2, .1, .08])])), lightMat));
  const brake = new THREE.Mesh(cached(`brake|${prof}`, () => merge([box(.05, .13, .52, back - .03, hy + .12, .6, [1, 1, 1]), box(.05, .13, .52, back - .03, hy + .12, -.6, [1, 1, 1])])), brakeMat);
  brake.visible = false; g.add(brake); g.userData.brake = brake;
  if (type === 'police') {
    decalMat = decalMat || new THREE.MeshStandardMaterial({ map: policeDecal(), roughness: .4 });
    const plane = cached('decal', () => new THREE.PlaneGeometry(2.4, .5));
    for (const s of [1, -1]) { const d = new THREE.Mesh(plane, decalMat); d.position.set(0, .66, s * (width / 2 + .01)); if (s < 0) d.rotation.y = Math.PI; g.add(d); }
    const red = new THREE.Mesh(cached('barR', () => new THREE.BoxGeometry(.3, .14, .5).translate(-.5, 1.55, .3)), barMats[0]);
    const blue = new THREE.Mesh(cached('barB', () => new THREE.BoxGeometry(.3, .14, .5).translate(-.5, 1.55, -.3)), barMats[1]);
    g.add(red, blue); g.userData.bar = [red, blue];
  }
  return g;
}

function bodyGeometry(type, prof, width, color) {
  const parts = [paint(extrudeProfile(PROFILES[prof], width, .08), rgbOf(color))];
  const glass = paint(extrudeProfile(GLASS[prof], width - .22, 0), [.05, .07, .09]); glass.translate(0, .015, 0); parts.push(glass);
  const wx = prof === 'van' ? 1.05 : 1;
  for (const [x, z] of [[1.45, 1], [-1.45, 1], [1.45, -1], [-1.45, -1]]) {
    parts.push(paint(new THREE.CylinderGeometry(.36, .36, .28, 12).rotateX(Math.PI / 2).translate(x * wx, .36, z * (width / 2 - .08)).toNonIndexed(), [.06, .06, .07]),
      paint(new THREE.CylinderGeometry(.2, .2, .3, 8).rotateX(Math.PI / 2).translate(x * wx, .36, z * (width / 2 - .06)).toNonIndexed(), [.55, .56, .6]));
  }
  if (type === 'taxi') parts.push(box(.7, .18, .35, -.4, 1.56, 0, [.95, .78, .15]));
  return merge(parts);
}

const SPECS = {
  sports: { accel: 11, top: 64, brake: 22, grip: 9, steer: .55, mass: 1.2, len: 2.25, r: 1.05 },
  sedan: { accel: 7, top: 46, brake: 18, grip: 8, steer: .55, mass: 1.3, len: 2.25, r: 1.0 },
  taxi: { accel: 7, top: 46, brake: 18, grip: 8, steer: .55, mass: 1.3, len: 2.25, r: 1.0 },
  van: { accel: 5.5, top: 38, brake: 15, grip: 7, steer: .5, mass: 2, len: 2.35, r: 1.08 },
  police: { accel: 10.5, top: 60, brake: 22, grip: 9.5, steer: .58, mass: 1.5, len: 2.25, r: 1.05 },
};
const contacts = [];

export class Car {
  constructor(type, color, scene) {
    Object.assign(this, { type, spec: SPECS[type], x: 0, z: 0, a: 0, vx: 0, vz: 0, steer: 0, throttle: 0, brake: 0, hand: false, hp: 100, steerNow: 0, wet: true });
    this.mesh = makeCarMesh(type, color); scene.add(this.mesh);
  }
  get fwd() { return this.vx * Math.cos(this.a) + this.vz * Math.sin(this.a); }
  get speed() { return Math.hypot(this.vx, this.vz); }
  place(x, z, a) { this.x = x; this.z = z; this.a = a; this.vx = this.vz = 0; this.steerNow = 0; this.sync(); }
  sync() { this.mesh.position.set(this.x, .02, this.z); this.mesh.rotation.y = -this.a; }
  dispose(scene) { scene.remove(this.mesh); }
  // one physics step; returns the hardest wall impact (m/s into the wall)
  step(dt, C, onRoad) {
    const S = this.spec, ca = Math.cos(this.a), sa = Math.sin(this.a);
    let vf = this.vx * ca + this.vz * sa, vr = -this.vx * sa + this.vz * ca;
    const off = !onRoad;
    if (this.throttle > 0) vf += S.accel * this.throttle * Math.max(0, 1 - vf / (S.top * (off ? .55 : 1))) * dt;
    if (this.brake > 0) { if (vf > .5) vf = Math.max(0, vf - S.brake * this.brake * dt); else vf = Math.max(-11, vf - S.accel * .6 * this.brake * dt); }
    if (this.throttle > 0 && vf < -.3) vf = Math.min(0, vf + S.brake * dt);
    vf -= vf * (.12 + (off ? .5 : 0)) * dt + Math.sign(vf) * Math.min(Math.abs(vf), .35 * dt);
    if (this.hand) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 5 * dt);
    if (this.parked) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 9 * dt); // nobody in it: handbrake on, in gear
    const grip = this.hand ? 1.6 : S.grip * (this.wet ? .78 : 1) * (off ? .7 : 1);
    vr *= Math.exp(-grip * dt);
    // steering eases in, and tightens less at speed
    this.steerNow += (this.steer - this.steerNow) * Math.min(1, dt * 7);
    const maxA = S.steer / (1 + Math.abs(vf) / 22);
    this.a += vf / 2.6 * Math.tan(this.steerNow * maxA) * (this.hand ? 1.35 : 1) * dt;
    const c2 = Math.cos(this.a), s2 = Math.sin(this.a);
    this.vx = c2 * vf - s2 * vr; this.vz = s2 * vf + c2 * vr;
    // move in small steps so fast cars can't pass through thin walls
    const n = Math.max(1, Math.ceil(this.speed * dt / .45)), h = dt / n;
    let hit = 0;
    for (let k = 0; k < n; k++) {
      this.x += this.vx * h; this.z += this.vz * h;
      const cc = Math.cos(this.a), ss = Math.sin(this.a);
      for (const o of [S.len * .55, 0, -S.len * .55]) {
        for (const q of wallContacts(C, this.x + cc * o, this.z + ss * o, S.r, contacts)) {
          this.x += q.nx * q.pen; this.z += q.nz * q.pen;
          const vn = this.vx * q.nx + this.vz * q.nz;
          if (vn < 0) { this.vx -= 1.25 * vn * q.nx; this.vz -= 1.25 * vn * q.nz; hit = Math.max(hit, -vn); }
        }
      }
    }
    if (hit > 5) this.hp -= (hit - 5) * 2.2;
    this.mesh.userData.brake.visible = this.brake > 0 && vf > .5 || this.hand;
    this.sync();
    return hit;
  }
}

// circle pairs (front and back) for car vs car; returns the impact speed, or 0
export function collideCars(A, B) {
  if (Math.abs(A.x - B.x) > 7 || Math.abs(A.z - B.z) > 7) return 0;
  const R = A.spec.r + B.spec.r, ca = Math.cos(A.a), sa = Math.sin(A.a), cb = Math.cos(B.a), sb = Math.sin(B.a);
  let best = 0;
  for (const oa of [A.spec.len * .55, -A.spec.len * .55]) for (const ob of [B.spec.len * .55, -B.spec.len * .55]) {
    const dx = (B.x + cb * ob) - (A.x + ca * oa), dz = (B.z + sb * ob) - (A.z + sa * oa), d = Math.hypot(dx, dz);
    if (d >= R || d < 1e-4) continue;
    const nx = dx / d, nz = dz / d, pen = R - d, ka = B.spec.mass / (A.spec.mass + B.spec.mass), kb = 1 - ka;
    A.x -= nx * pen * ka; A.z -= nz * pen * ka; B.x += nx * pen * kb; B.z += nz * pen * kb;
    const rv = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
    if (rv < 0) { const j = -1.3 * rv; A.vx -= nx * j * ka; A.vz -= nz * j * ka; B.vx += nx * j * kb; B.vz += nz * j * kb; best = Math.max(best, -rv); }
  }
  return best;
}
