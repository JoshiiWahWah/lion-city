// Cars: how traffic and police cars move, and wall hits for every car. The car you drive uses js/handling.js.
import * as THREE from 'three';
import { wallContacts } from './city.js';
import { makeCarMesh } from './carbody.js';
import '../../js/handling.js'; // the car you drive, shared with the 2D game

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
const SPECS = {
  sports: { accel: 11, top: 64, brake: 22, grip: 9, steer: .55, mass: 1.2, len: 2.25, r: 1.05, you: { accel: 12.5, top: 64, brake: 18, lat: 21, lock: .58 } },
  sedan: { accel: 7, top: 46, brake: 18, grip: 8, steer: .55, mass: 1.3, len: 2.25, r: 1.0, you: { accel: 8.5, top: 56, brake: 16, lat: 17.5, lock: .58 } },
  taxi: { accel: 7, top: 46, brake: 18, grip: 8, steer: .55, mass: 1.3, len: 2.25, r: 1.0, you: { accel: 8.5, top: 56, brake: 16, lat: 17.5, lock: .58 } },
  van: { accel: 5.5, top: 38, brake: 15, grip: 7, steer: .5, mass: 2, len: 2.35, r: 1.08, tall: 2.1, you: { accel: 6.5, top: 48, brake: 14, lat: 14.5, lock: .55 } },
  police: { accel: 10.5, top: 60, brake: 22, grip: 9.5, steer: .58, mass: 1.5, len: 2.25, r: 1.05, you: { accel: 12, top: 62, brake: 18, lat: 20, lock: .58 } },
  // box: half length and half width, tall: height, seats, reach: how close you must be to get in (along, beside)
  bike: { accel: 9, top: 50, brake: 18, grip: 9, steer: .6, mass: .35, len: 1.1, r: .45, box: [1.05, .4], tall: 1.5, seats: 1, reach: [1.9, 1.8], you: { accel: 14, top: 62, brake: 17, lat: 19, lock: .62 } },
  bus: { accel: 3.4, top: 30, brake: 9, grip: 9, steer: .5, mass: 9, len: 5.8, r: 1.22, box: [5.86, 1.26], tall: 3.6, reach: [6.8, 2.9], discs: [-4.7, -2.35, 0, 2.35, 4.7], half: 5.9, you: { accel: 4.6, top: 34, brake: 11, lat: 10.5, lock: .46 } },
  jet: { mass: 14, len: 6.4, r: 1.7, box: [7.6, 1.5], tall: 3.2, seats: 1, reach: [8, 5.6] }, // flies by jet.js
  tank: { accel: 6.2, top: 19, brake: 11, grip: 12, steer: .62, mass: 38, len: 3.55, r: 1.85, box: [3.6, 1.8], tall: 2.45, discs: [2.1, 0, -2.1], half: 3.6 }, // these two are the army's: army.js
  heli: { mass: 14, len: 6.2, r: 1.6, box: [6.4, 1.2], tall: 3.5 },
};
for (const k in SPECS) { const S = SPECS[k]; S.discs = S.discs || [S.len * .55, 0, -S.len * .55]; S.ends = S.half ? S.discs : [S.len * .55, -S.len * .55]; S.half = S.half || S.len; } // the circles that touch walls, and other cars
const contacts = [];

export class Car {
  constructor(type, color, scene, mesh) {
    Object.assign(this, { type, spec: SPECS[type], x: 0, z: 0, a: 0, vx: 0, vz: 0, steer: 0, throttle: 0, brake: 0, hand: false, hp: 100, steerNow: 0, wet: true, y: .19 });
    this.mesh = mesh || makeCarMesh(type, color); scene.add(this.mesh);
  }
  get fwd() { return this.vx * Math.cos(this.a) + this.vz * Math.sin(this.a); }
  get speed() { return Math.hypot(this.vx, this.vz); }
  place(x, z, a) { this.x = x; this.z = z; this.a = a; this.vx = this.vz = 0; this.steerNow = this.w = this.drift = this.slip = 0; this.sync(); }
  sync() { this.mesh.position.set(this.x, this.y, this.z); this.mesh.rotation.y = -this.a; }
  // once a frame: wheels turn with the road, and the body leans and dips on its springs
  animate(dt) {
    const u = this.mesh.userData, f = this.fwd, body = u.body.rotation, acc = dt > 0 ? (f - (this.wasF ?? f)) / dt : 0; this.wasF = f;
    u.spin.value = (u.spin.value - f * dt / u.wr) % 6.2832; u.steer.value = -this.steerNow * .5 / (1 + Math.abs(f) / 30);
    const yaw = this.a - (this.wasA ?? this.a), turn = dt > 0 ? Math.atan2(Math.sin(yaw), Math.cos(yaw)) / dt * f : 0; this.wasA = this.a; const k = Math.min(1, dt * 6);
    if (u.lean) { body.x += (this.hp <= 0 ? 1.35 - body.x : this.parked ? .13 - body.x : Math.max(-.85, Math.min(.85, Math.atan(turn / 13))) - body.x) * k; body.z += (Math.max(-.05, Math.min(.10, acc * .006)) - body.z) * k; return; } // a bike leans in, stands on its side stand, or lies where it blew up
    body.z += (Math.max(-.030, Math.min(.030, acc * .0016)) - body.z) * k; body.x += (Math.max(-.045, Math.min(.045, -turn * .0030)) - body.x) * k;
  }
  dispose(scene) { scene.remove(this.mesh); this.mesh.userData.free(); }
  // one physics step; returns the hardest wall impact (m/s into the wall)
  step(dt, C, onRoad) {
    const S = this.spec, ca = Math.cos(this.a), sa = Math.sin(this.a);
    let vf = this.vx * ca + this.vz * sa, vr = -this.vx * sa + this.vz * ca;
    const off = !onRoad;
    if (this.human) { // yours, or one you left
      [vf, vr] = Handling.step(this, S.you, vf, vr, dt, this.wet ? .9 : 1, off);
      if (this.parked) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 9 * dt);
    } else {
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
    }
    const c2 = Math.cos(this.a), s2 = Math.sin(this.a);
    this.vx = c2 * vf - s2 * vr; this.vz = s2 * vf + c2 * vr;
    // move in small steps so fast cars can't pass through thin walls
    const n = Math.max(1, Math.ceil(this.speed * dt / .45)), h = dt / n;
    let hit = 0;
    for (let k = 0; k < n; k++) {
      this.x += this.vx * h; this.z += this.vz * h;
      const cc = Math.cos(this.a), ss = Math.sin(this.a);
      for (const o of S.discs) {
        if (this.human && C.posts) for (const p of C.postsNear(this.x + cc * o, this.z + ss * o)) { // trees stop you; lamp posts, signs and benches go down
          const px = this.x + cc * o - p.x, pz = this.z + ss * o - p.z, d = Math.hypot(px, pz), R = S.r + p.r; if (d >= R || d < 1e-4) continue;
          if (p.weak && this.speed > 3) { C.knock(p, this); const k = Math.max(.5, 1 - p.weak * 1.3 / S.mass); this.vx *= k; this.vz *= k; if (p.tall) this.hp -= Math.min(3, this.speed * .08); continue; }
          const nx = px / d, nz = pz / d, vn = this.vx * nx + this.vz * nz; this.x += nx * (R - d); this.z += nz * (R - d); if (vn < 0) { this.vx -= 1.2 * vn * nx; this.vz -= 1.2 * vn * nz; hit = Math.max(hit, -vn); this.w += Math.max(-2, Math.min(2, -vn * o * (nz * cc - nx * ss) * .5)); }
        }
        for (const q of wallContacts(C, this.x + cc * o, this.z + ss * o, S.r, contacts)) {
          this.x += q.nx * q.pen; this.z += q.nz * q.pen;
          const vn = this.vx * q.nx + this.vz * q.nz;
          if (vn < 0) {
            this.vx -= 1.25 * vn * q.nx; this.vz -= 1.25 * vn * q.nz; hit = Math.max(hit, -vn);
            if (this.human) this.w += Math.max(-1.2, Math.min(1.2, -vn * o * (q.nz * cc - q.nx * ss) * .5)); // a wall turns the nose along it
          }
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
  const far = A.spec.len + B.spec.len + 3; if (Math.abs(A.x - B.x) > far || Math.abs(A.z - B.z) > far || A.alt > 2 || B.alt > 2) return 0;
  const R = A.spec.r + B.spec.r, ca = Math.cos(A.a), sa = Math.sin(A.a), cb = Math.cos(B.a), sb = Math.sin(B.a);
  let best = 0;
  for (const oa of A.spec.ends) for (const ob of B.spec.ends) {
    const dx = (B.x + cb * ob) - (A.x + ca * oa), dz = (B.z + sb * ob) - (A.z + sa * oa), d = Math.hypot(dx, dz);
    if (d >= R || d < 1e-4) continue;
    const nx = dx / d, nz = dz / d, pen = R - d, ka = B.spec.mass / (A.spec.mass + B.spec.mass), kb = 1 - ka;
    A.x -= nx * pen * ka; A.z -= nz * pen * ka; B.x += nx * pen * kb; B.z += nz * pen * kb;
    const rv = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
    if (rv < 0) { const j = -1.3 * rv; A.vx -= nx * j * ka; A.vz -= nz * j * ka; B.vx += nx * j * kb; B.vz += nz * j * kb; best = Math.max(best, -rv); }
  }
  return best;
}
