// People: pedestrians who walk the real OpenStreetMap footpaths (and wait to cross the road), and Cheng on foot.
// The bodies come from human.js; pedestrians are drawn in two batches, men and women.
import * as THREE from 'three';
import { segDist, wallContacts, rand } from './city.js';
import { paint, merge } from './car.js';
import { lit } from './shade.js';
import { bodyGeometry, bodyMaterial, footShadow, code, HAND } from './human.js';

const CELL = 25, VC = 3, EXTRAS = 12, key = (ix, iz) => ix * 100003 + iz;
const SAYS = ['Walao!', 'Aiyo!', 'Oi!', 'Siao ah?!', 'Wah lau eh!', 'Eh, watch it!', 'Alamak!'];
const SKIN = ['#f1c8a5', '#e8b48f', '#d9a07a', '#c68a62', '#a8714c', '#8a5a3c', '#6e4630'];
const HAIR = ['#141012', '#141012', '#1c1612', '#2a1e16', '#3b2a1e', '#6a4a2e', '#b8b4b0'];
const SHIRT = ['#f2f2f0', '#1c1c22', '#2a3a6a', '#8a8f98', '#c8d4e8', '#e8d8c0', '#7a1f2a', '#3a5a46', '#e8c84a', '#d87a9a', '#5a6e8a', '#ffffff', '#2c2c2c'];
const PANTS = ['#1c1c22', '#2a3550', '#4a5a78', '#8a7a5a', '#3a3a3e', '#c8bca0', '#5a6a8a'];
const UMB = ['#141418', '#1c2a5a', '#7a1a22', '#e8e4dc', '#2a5a3a', '#c8a040', '#5a2a6a'];
const pick = a => a[Math.floor(rand() * a.length)];
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const WHITE = [1, 1, 1], DARK = [.03, .03, .035];

// an umbrella, its origin at the hand: eight panels on ribs, a shaft and a handle
const umbGeo = () => { const top = new THREE.LatheGeometry([[0, .86], [.16, .845], [.32, .80], [.46, .715], [.55, .615]].map(([r, y]) => new THREE.Vector2(r, y)), 8).toNonIndexed(); top.computeVertexNormals();
  return merge([paint(top, WHITE), paint(new THREE.CylinderGeometry(.007, .007, 1.0, 5).translate(0, .41, 0).toNonIndexed(), DARK), paint(new THREE.CylinderGeometry(.015, .015, .14, 6).translate(0, -.03, 0).toNonIndexed(), DARK)]); };
const strideOf = sp => Math.min(sp * .34, .34 + .085 * sp), runOf = sp => Math.max(0, Math.min(1, (sp - 2.3) / 3)); // stride size and how much of a run, from speed

const mtx = new THREE.Matrix4(), tmp = new THREE.Matrix4(), root = new THREE.Matrix4(), quat = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
const vPos = new THREE.Vector3(), vSize = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const local = (x, y, z, rz = 0) => tmp.makeRotationZ(rz).setPosition(x, y, z);
function rootMatrix(x, y, z, a, fall, size = 1) { // yaw, then a fall backwards about the feet
  qa.setFromAxisAngle(Y, -a); qb.setFromAxisAngle(Z, fall * Math.PI / 2); quat.multiplyQuaternions(qa, qb);
  return root.compose(vPos.set(x, y + fall * .1, z), quat, vSize.setScalar(size));
}

// ------------------------------------------------------------------ the footpath network
export function pathNet(C) {
  const paths = C.paths.filter(p => p.pts.length >= 2), segGrid = new Map(), vtxGrid = new Map();
  const put = (g, k, v) => (g.get(k) || g.set(k, []).get(k)).push(v);
  const crossesRoad = (ax, az, bx, bz) => { // does this footpath segment cross a road's centre line (a zebra or a junction mouth)?
    const seen = new Set();
    for (let ix = Math.floor(Math.min(ax, bx) / CELL); ix <= Math.floor(Math.max(ax, bx) / CELL); ix++)
      for (let iz = Math.floor(Math.min(az, bz) / CELL); iz <= Math.floor(Math.max(az, bz) / CELL); iz++) {
        for (const s of C.roadGrid.get(key(ix, iz)) || []) {
          if (seen.has(s)) continue; seen.add(s);
          const d1 = (s[2] - s[0]) * (az - s[1]) - (s[3] - s[1]) * (ax - s[0]), d2 = (s[2] - s[0]) * (bz - s[1]) - (s[3] - s[1]) * (bx - s[0]);
          const d3 = (bx - ax) * (s[1] - az) - (bz - az) * (s[0] - ax), d4 = (bx - ax) * (s[3] - az) - (bz - az) * (s[2] - ax);
          if (d1 * d2 <= 0 && d3 * d4 <= 0 && (d1 || d2 || d3 || d4)) return true;
        }
      }
    return false;
  };
  paths.forEach((p, pi) => {
    p.cross = new Uint8Array(p.pts.length - 1);
    for (let i = 1; i < p.pts.length; i++) {
      const [ax, az] = p.pts[i - 1], [bx, bz] = p.pts[i];
      for (let ix = Math.floor(Math.min(ax, bx) / CELL); ix <= Math.floor(Math.max(ax, bx) / CELL); ix++)
        for (let iz = Math.floor(Math.min(az, bz) / CELL); iz <= Math.floor(Math.max(az, bz) / CELL); iz++) put(segGrid, key(ix, iz), [pi, i - 1]);
      if (!p.br) p.cross[i - 1] = crossesRoad(ax, az, bx, bz) ? 1 : 0;
    }
    p.pts.forEach(([x, z], i) => put(vtxGrid, key(Math.floor(x / VC), Math.floor(z / VC)), [pi, i]));
  });
  const net = { paths, segGrid };
  net.neighbours = (x, z, notPi) => { // other paths that share (or nearly share) this point
    const out = [];
    for (let ix = Math.floor(x / VC) - 1; ix <= Math.floor(x / VC) + 1; ix++) for (let iz = Math.floor(z / VC) - 1; iz <= Math.floor(z / VC) + 1; iz++)
      for (const [pi, vi] of vtxGrid.get(key(ix, iz)) || []) { if (pi === notPi) continue; const [px, pz] = paths[pi].pts[vi]; if (Math.hypot(px - x, pz - z) < 1.5) out.push([pi, vi]); }
    return out;
  };
  net.nearest = (x, z, maxD = 30) => { // closest point on any footpath: {pi, seg, x, z, d}
    let best = null;
    for (let ix = Math.floor((x - maxD) / CELL); ix <= Math.floor((x + maxD) / CELL); ix++)
      for (let iz = Math.floor((z - maxD) / CELL); iz <= Math.floor((z + maxD) / CELL); iz++)
        for (const [pi, si] of segGrid.get(key(ix, iz)) || []) {
          const P = paths[pi].pts, r = segDist(x, z, P[si][0], P[si][1], P[si + 1][0], P[si + 1][1]);
          if (r.d < maxD && (!best || r.d < best.d)) best = { pi, seg: si, x: r.cx, z: r.cz, d: r.d };
        }
    return best;
  };
  net.onPath = (x, z, slack = 0) => { // footpath under (x, z), or null
    for (const [pi, si] of segGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []) {
      const p = paths[pi], P = p.pts;
      if (segDist(x, z, P[si][0], P[si][1], P[si + 1][0], P[si + 1][1]).d <= p.w / 2 + slack) return p;
    }
    return null;
  };
  return net;
}

// ground height under a person: road deck, footpath, grass or bare ground (matches the meshes in city.js)
export function groundY(C, net, x, z) {
  const r = C.roadAt(x, z, 0);
  if (r) return .18 + Math.max(0, C.edges[r.e].l) * .012;
  const p = net.onPath(x, z);
  if (p) return p.br ? .17 : .09;
  return C.inGreen(x, z) ? .06 : 0;
}

// a car's footprint in its own frame: half length and half width
const HL = 2.35, HW = .97;
function carLocal(car, x, z) { const dx = x - car.x, dz = z - car.z, c = Math.cos(car.a), s = Math.sin(car.a); return [dx * c + dz * s, -dx * s + dz * c]; }

// ------------------------------------------------------------------ pedestrians
export class People {
  constructor(C, scene, max, camera) {
    // extras: story people (Ah Ma, Wing, your friends) who stand where they are put, drawn with everyone else
    Object.assign(this, { C, scene, max, camera, net: pathNet(C), list: [], extras: [], cand: [], candT: 0, says: [] });
    const cap = max + EXTRAS, mat = bodyMaterial();
    const im = (geo, m, n) => { const o = new THREE.InstancedMesh(geo, m, n); o.frustumCulled = false; o.count = 0; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(o); return o; };
    const crowd = female => { // colours (top, trousers + shoe shade, skin, hair) and stride, per person
      const geo = bodyGeometry({ female, long: female }), at = (k, size, A) => { const b = new THREE.InstancedBufferAttribute(new A(cap * size), size, A === Uint8Array); b.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, b); return b; };
      const o = im(geo, mat, cap); o.userData = { iA: at('iA', 4, Uint8Array), iB: at('iB', 4, Uint8Array), iC: at('iC', 4, Uint8Array), iD: at('iD', 4, Uint8Array), iP: at('iP', 4, Float32Array) }; return o; };
    const umb = im(umbGeo(), lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3, side: THREE.DoubleSide, envMapIntensity: 1.1 }), null, .6), cap);
    umb.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); umb.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.m = { men: crowd(false), women: crowd(true), umb, shade: footShadow(cap) }; this.m.shade.frustumCulled = false; this.m.shade.count = 0; this.m.shade.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.m.shade);
    this.col = new THREE.Color(); this.look = new THREE.Vector3();
  }
  // footpath segments within 175 m, refreshed now and then (spawning draws from these)
  refresh(fx, fz) {
    const g = this.net.segGrid, out = [], R = 175;
    for (let ix = Math.floor((fx - R) / CELL); ix <= Math.floor((fx + R) / CELL); ix++)
      for (let iz = Math.floor((fz - R) / CELL); iz <= Math.floor((fz + R) / CELL); iz++) { const c = g.get(key(ix, iz)); if (c) for (const s of c) out.push(s); }
    this.cand = out;
  }
  spawn(fx, fz, minR) {
    const paths = this.net.paths, cam = this.camera, cf = new THREE.Vector3(); cam.getWorldDirection(cf);
    for (let tries = 0; tries < 10 && this.cand.length; tries++) {
      const [pi, si] = this.cand[Math.floor(rand() * this.cand.length)], P = paths[pi], [ax, az] = P.pts[si], [bx, bz] = P.pts[si + 1];
      const t = rand(), x = ax + (bx - ax) * t, z = az + (bz - az) * t, d = Math.hypot(x - fx, z - fz);
      if (d < minR || d > 170 || P.cross[si]) continue;
      // don't pop into view close up
      const cx = x - cam.position.x, cz = z - cam.position.z, cd = Math.hypot(cx, cz) || 1;
      if (minR > 20 && cd < 110 && (cx * cf.x + cz * cf.z) / cd > .55) continue;
      const dir = rand() < .5 ? 1 : -1, female = rand() < .5, umb = rand() < .45;
      const p = { x, z, a: 0, pi, seg: si, dir, tv: dir > 0 ? si + 1 : si, lo: Math.max(0, Math.min(P.w / 2 - .25, .35 + rand() * .5)),
        v: (umb ? 1.05 : 1.2) + rand() * .45, sp: 0, state: 'walk', timer: 0, phase: rand() * 6, fall: 0, wait: 0, vx: 0, vz: 0,
        skin: pick(SKIN), hair: pick(HAIR), shirt: pick(SHIRT), pants: pick(PANTS), long: female && rand() < .8, umb: umb ? pick(UMB) : null };
      p.a = Math.atan2(P.pts[p.tv][1] - z, P.pts[p.tv][0] - x);
      this.list.push(p);
      return p;
    }
    return null;
  }
  fill(fx, fz) { this.refresh(fx, fz); for (let i = 0; i < this.max * 3 && this.list.length < this.max; i++) this.spawn(fx, fz, 8); this.draw(); }
  clear() { this.list = []; }
  say(p, text) { p.say = text; p.sayT = 2.2; }
  // everyone within r metres runs from (x, z)
  scare(x, z, r) { for (const p of this.list) if (p.state !== 'down' && p.state !== 'up' && Math.hypot(p.x - x, p.z - z) < r) this.flee(p, x, z, 3 + rand() * 2); }
  flee(p, x, z, secs) { p.state = 'flee'; p.timer = secs; const a = Math.atan2(p.z - z, p.x - x) + (rand() - .5) * .8; p.vx = Math.cos(a) * 4.6; p.vz = Math.sin(a) * 4.6; }
  knock(p, vx, vz, impact) {
    p.state = 'down'; p.timer = 2.5 + Math.min(3, impact * .15); p.fall = Math.max(p.fall, .01);
    const s = Math.hypot(vx, vz) || 1; p.a = Math.atan2(-vz, -vx); p.vx = vx / s * Math.min(6, impact * .5); p.vz = vz / s * Math.min(6, impact * .5);
    this.say(p, pick(SAYS));
  }
  // a carjacked driver (or a story one, in `look`'s colours): out of the car and away, shouting
  driverOut(car, text, look = {}) {
    const s = Math.sin(car.a), c = Math.cos(car.a), x = car.x - s * 1.6, z = car.z + c * 1.6;
    const p = { x, z, a: car.a, pi: 0, seg: 0, dir: 1, tv: 1, lo: 0, v: 1.3, sp: 0, state: 'walk', timer: 0, phase: 0, fall: 0, wait: 0, vx: 0, vz: 0,
      skin: look.skin || pick(SKIN), hair: look.hair || pick(HAIR), shirt: look.shirt || pick(SHIRT), pants: look.pants || pick(PANTS), long: !!look.long, umb: null };
    this.list.push(p); this.flee(p, car.x, car.z, 4); this.say(p, text);
    if (this.list.length > this.max) this.list.splice(0, 1);
  }
  // crossing pedestrians and anyone else on a road, for traffic to stop for
  onRoad() { return this.list.filter(p => p.cross || (p.state !== 'walk' && p.state !== 'wait' && p.state !== 'down' && this.C.roadAt(p.x, p.z, 0))); }
  safeToCross(p, cars) {
    const P = this.net.paths[p.pi].pts, mx = (P[p.seg][0] + P[p.seg + 1][0]) / 2, mz = (P[p.seg][1] + P[p.seg + 1][1]) / 2;
    for (const c of cars) {
      const dx = mx - c.x, dz = mz - c.z, d = Math.hypot(dx, dz), sp = c.speed;
      if (d > 45 || sp < 1.5) { if (d < 4) return false; continue; }
      if ((dx * c.vx + dz * c.vz) / (d * sp) > .3 && d < 8 + sp * 2.6) return false;
    }
    return true;
  }
  // which way to go next at a path vertex: on along this path, onto another one that meets it, or back
  advance(p) {
    const net = this.net, P = net.paths[p.pi], n = P.pts.length;
    let v = p.tv;
    const end = (v === 0 && p.dir < 0) || (v === n - 1 && p.dir > 0);
    const nb = net.neighbours(P.pts[v][0], P.pts[v][1], p.pi);
    if (nb.length && (end || rand() < .3)) {
      const [pi, vi] = nb[Math.floor(rand() * nb.length)], m = net.paths[pi].pts.length;
      p.pi = pi; v = vi; p.dir = vi === 0 ? 1 : vi === m - 1 ? -1 : rand() < .5 ? 1 : -1;
      p.lo = Math.max(0, Math.min(net.paths[pi].w / 2 - .25, p.lo));
    } else if (end) p.dir = -p.dir;
    p.seg = p.dir > 0 ? v : v - 1; p.tv = v + p.dir;
  }
  // cars: every car that can hit someone; mine: the car the player is driving (null on foot). Returns the hardest hit by the player's car.
  update(dt, fx, fz, cars, mine, walker) {
    const C = this.C, net = this.net;
    if ((this.candT -= dt) <= 0) { this.candT = 1.5; this.refresh(fx, fz); }
    for (let n = 0; n < 4 && this.list.length < this.max; n++) this.spawn(fx, fz, 70);
    let mineHit = 0;
    for (const p of this.list) {
      if (Math.hypot(p.x - fx, p.z - fz) > 200) { p.gone = true; continue; }
      p.sayT = (p.sayT || 0) - dt;
      let mvx = 0, mvz = 0, free = false;
      p.cross = p.state === 'walk' ? net.paths[p.pi].cross[p.seg] : 0;
      if (p.state === 'walk' || p.state === 'wait') {
        const P = net.paths[p.pi].pts;
        if (p.state === 'wait') {
          p.wait += dt; p.sp = 0;
          if ((p.timer -= dt) <= 0) { p.timer = .3; if (this.safeToCross(p, cars) || p.wait > 25) { p.state = 'walk'; p.wait = 0; } }
        } else {
          const [ax, az] = P[p.tv === p.seg ? p.seg + 1 : p.seg], [bx, bz] = P[p.tv], l = Math.hypot(bx - ax, bz - az) || 1;
          const tx = bx + (bz - az) / l * p.lo, tz = bz - (bx - ax) / l * p.lo, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
          if (d < .35) {
            this.advance(p);
            if (net.paths[p.pi].cross[p.seg] && !this.safeToCross(p, cars)) { p.state = 'wait'; p.timer = .3; p.wait = 0; }
          } else { p.sp = p.v; mvx = dx / d * p.v; mvz = dz / d * p.v; }
        }
      } else if (p.state === 'flee' || p.state === 'dodge') {
        free = true; mvx = p.vx; mvz = p.vz; p.sp = Math.hypot(mvx, mvz);
        if ((p.timer -= dt) <= 0) { if (p.state === 'dodge') { p.state = 'flee'; p.timer = 1.5 + rand(); } else p.state = 'return'; }
      } else if (p.state === 'return') { // back to the nearest footpath, then carry on walking
        free = true;
        if ((p.timer -= dt) <= 0) { p.timer = 2; p.back = net.nearest(p.x, p.z, 40); if (!p.back && Math.hypot(p.x - fx, p.z - fz) > 60) p.gone = true; }
        if (!p.back) p.sp = 0;
        if (p.back) {
          const dx = p.back.x - p.x, dz = p.back.z - p.z, d = Math.hypot(dx, dz);
          if (d < .5) { p.pi = p.back.pi; p.seg = p.back.seg; p.dir = rand() < .5 ? 1 : -1; p.tv = p.dir > 0 ? p.seg + 1 : p.seg; p.state = 'walk'; p.back = null; p.lo = 0; }
          else { p.sp = 1.5; mvx = dx / d * 1.5; mvz = dz / d * 1.5; }
        }
      } else if (p.state === 'down') {
        p.fall = Math.min(1, p.fall + dt * 4); free = true;
        mvx = p.vx; mvz = p.vz; const k = Math.exp(-5 * dt); p.vx *= k; p.vz *= k; p.sp = 0;
        if ((p.timer -= dt) <= 0) p.state = 'up';
      } else if (p.state === 'up') {
        p.fall = Math.max(0, p.fall - dt * 2.2); p.sp = 0;
        if (p.fall === 0) this.flee(p, p.x - Math.cos(p.a), p.z - Math.sin(p.a), 2.5);
      }
      // move; off the footpaths, walls and water stop you
      if (mvx || mvz) {
        const nx = p.x + mvx * dt, nz = p.z + mvz * dt;
        if (free && C.inWater(nx, nz) && !net.onPath(nx, nz, .2)) { p.vx = -p.vx; p.vz = -p.vz; }
        else { p.x = nx; p.z = nz; }
        if (free) for (const q of wallContacts(C, p.x, p.z, .3, [])) { p.x += q.nx * q.pen; p.z += q.nz * q.pen; }
        if (p.state !== 'down') p.a += wrap(Math.atan2(mvz, mvx) - p.a) * Math.min(1, dt * 9);
      }
      p.phase += p.sp * dt * 4.4;
      // cars: get hit, get out of the way, or step aside from a slow one
      if (p.state === 'down' || p.state === 'up') continue;
      for (const c of cars) {
        if (Math.abs(c.x - p.x) > 22 || Math.abs(c.z - p.z) > 22) continue;
        const [lx, lz] = carLocal(c, p.x, p.z), sp = c.speed;
        if (Math.abs(lx) < HL + .28 && Math.abs(lz) < HW + .28) {
          if (sp > 2.5) { this.knock(p, c.vx, c.vz, sp); c.vx *= .92; c.vz *= .92; if (c === mine) mineHit = Math.max(mineHit, sp); break; }
          const s = Math.sign(lz) || 1, push = HW + .3 - Math.abs(lz); p.x += -Math.sin(c.a) * s * push; p.z += Math.cos(c.a) * s * push;
        } else if (sp > 5 && !c.kin && p.state !== 'dodge' && (lx > 0) === (c.fwd > 0) && Math.abs(lz) < 2.2 && Math.abs(lx) < 4 + sp * .9 && !p.noDodge) {
          if (rand() < .7) { // jump clear, to whichever side is nearer
            const s = Math.sign(lz) || 1; p.state = 'dodge'; p.timer = .55; p.vx = -Math.sin(c.a) * s * 5; p.vz = Math.cos(c.a) * s * 5;
            if (rand() < .5) this.say(p, pick(SAYS));
          } else p.noDodge = true; // frozen in the headlights
        }
      }
      if (p.state === 'walk') p.noDodge = false;
      // Cheng walks through crowds: people step aside
      if (walker) { const dx = p.x - walker.x, dz = p.z - walker.z, d = Math.hypot(dx, dz); if (d < .6 && d > 1e-3) { p.x += dx / d * (.6 - d); p.z += dz / d * (.6 - d); } }
    }
    if (this.list.some(p => p.gone)) this.list = this.list.filter(p => !p.gone);
    this.draw();
    return mineHit;
  }
  draw() {
    const { men, women, umb, shade } = this.m, C = this.C, net = this.net, cam = this.camera.position, f = this.camera.getWorldDirection(this.look); let nm = 0, nw = 0, nu = 0, ns = 0;
    for (const p of this.extras.length ? this.list.concat(this.extras.slice(0, EXTRAS)) : this.list) {
      p.amp = (p.amp || 0) + (strideOf(p.sp) - (p.amp || 0)) * .16;
      if ((p.x - cam.x) * f.x + (p.z - cam.z) * f.z < -4) continue; // behind you
      const y = p.state === 'walk' || p.state === 'wait' ? (p.cross ? .2 : net.paths[p.pi].br ? .17 : .09) : groundY(C, net, p.x, p.z), size = p.size || (p.size = (p.long ? .92 : .97) + rand() * .07);
      const R = rootMatrix(p.x, y, p.z, p.a, p.fall, size), o = p.long ? women : men, i = p.long ? nw++ : nm++, u = o.userData, held = p.umb && p.fall < .2;
      o.setMatrixAt(i, R); code(p.shirt, u.iA.array, i * 4); code(p.pants, u.iB.array, i * 4, p.shoe ?? (p.shoe = 40 + rand() * 170)); code(p.skin, u.iC.array, i * 4); code(p.hair, u.iD.array, i * 4);
      u.iP.setXYZW(i, p.phase, p.amp, runOf(p.sp), held ? 1 : 0);
      if (held) { umb.setMatrixAt(nu, mtx.multiplyMatrices(R, local(...HAND, .26))); umb.setColorAt(nu++, this.col.set(p.umb)); }
      shade.setMatrixAt(ns++, rootMatrix(p.x, y, p.z, p.a, 0, 1 + p.fall * .9));
    }
    men.count = nm; women.count = nw; umb.count = nu; shade.count = ns;
    for (const o of [men, women]) { o.instanceMatrix.needsUpdate = true; for (const k in o.userData) o.userData[k].needsUpdate = true; }
    umb.instanceMatrix.needsUpdate = umb.instanceColor.needsUpdate = shade.instanceMatrix.needsUpdate = true;
  }
  // the people currently saying something, nearest first
  speakers(x, z, n) { return this.list.concat(this.extras).filter(p => p.sayT > 0).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, n); }
}

// ------------------------------------------------------------------ Cheng on foot, in the 2D game's outfits
const LOOKS = [
  { shirt: '#f4f2ee', print: true, pants: '#80704a', hair: '#141018', skin: '#d6a179', body: { gloves: true, cargo: true, locks: 420, eyes: 'glasses' } }, // Cheng (male): capybara tee, glasses
  { shirt: '#fbf8f4', pants: '#a28c69', hair: '#1a1414', skin: '#e2b08a', body: { female: true, gloves: true, cargo: true, ruffle: true, locks: 420, long: true, eyes: 'shades' } }, // Cheng (female): ruffle top, shades
];
function chengMesh(look) {
  const v = (c, a = 0) => { const k = code(c, [0, 0, 0, 0]); return { value: new THREE.Vector4(k[0] / 255, k[1] / 255, k[2] / 255, a) }; }, pose = { value: new THREE.Vector4() };
  const g = { root: new THREE.Group(), body: new THREE.Group(), pose: pose.value };
  g.body.add(new THREE.Mesh(bodyGeometry({ ...look.body, seg: 22, sub: 3 }), bodyMaterial({ fine: true, print: look.print, uniforms: { iA: v(look.shirt), iB: v(look.pants, .72), iC: v(look.skin), iD: v(look.hair), iP: pose } })));
  g.root.add(g.body, footShadow()); return g;
}

export class Walker {
  constructor(scene, lookIndex) {
    this.g = chengMesh(LOOKS[lookIndex] || LOOKS[0]);
    this.mesh = this.g.root; this.mesh.visible = false; scene.add(this.mesh);
    Object.assign(this, { x: 0, z: 0, a: 0, vx: 0, vz: 0, hp: 100, phase: 0, amp: 0, down: 0, fall: 0, y: 0 });
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get fwd() { return this.vx * Math.cos(this.a) + this.vz * Math.sin(this.a); }
  place(x, z, a) { Object.assign(this, { x, z, a, vx: 0, vz: 0, down: 0, fall: 0 }); }
  knock(vx, vz, secs) { this.down = secs; const s = Math.hypot(vx, vz) || 1; this.a = Math.atan2(-vz, -vx); this.vx = vx / s * Math.min(5, s); this.vz = vz / s * Math.min(5, s); }
  // mx, my: stick or keys (right, forward) relative to the camera's heading; returns the hardest hit by a car
  step(dt, C, net, mx, my, sprint, camYaw, cars) {
    let hit = 0;
    if (this.down > 0) {
      this.down -= dt; this.fall = Math.min(1, this.fall + dt * 4);
      const k = Math.exp(-4 * dt); this.vx *= k; this.vz *= k;
    } else {
      this.fall = Math.max(0, this.fall - dt * 2.5);
      const mag = Math.min(1, Math.hypot(mx, my)), want = this.fall > 0 ? 0 : mag < .1 ? 0 : (sprint ? 6.4 : 3.3) * Math.max(.45, mag);
      const fx = Math.cos(camYaw), fz = Math.sin(camYaw), dx = fx * my - fz * mx, dz = fz * my + fx * mx, dl = Math.hypot(dx, dz) || 1;
      const k = 1 - Math.exp(-dt * 10);
      this.vx += (dx / dl * want - this.vx) * k; this.vz += (dz / dl * want - this.vz) * k;
      if (want > 0) this.a += wrap(Math.atan2(dz, dx) - this.a) * Math.min(1, dt * 12);
    }
    const nx = this.x + this.vx * dt, nz = this.z + this.vz * dt, { x0, z0, x1, z1 } = C.bounds;
    if (!(C.inWater(nx, nz) && !net.onPath(nx, nz, .2)) && nx > x0 + 5 && nx < x1 - 5 && nz > z0 + 5 && nz < z1 - 5) { this.x = nx; this.z = nz; } else { this.vx = this.vz = 0; }
    for (const q of wallContacts(C, this.x, this.z, .32, [])) { this.x += q.nx * q.pen; this.z += q.nz * q.pen; }
    // cars are solid; a moving one knocks you down
    for (const c of cars) {
      if (Math.abs(c.x - this.x) > 8 || Math.abs(c.z - this.z) > 8) continue;
      const [lx, lz] = carLocal(c, this.x, this.z), px = HL + .32 - Math.abs(lx), pz = HW + .32 - Math.abs(lz);
      if (px <= 0 || pz <= 0) continue;
      const ca = Math.cos(c.a), sa = Math.sin(c.a);
      // pushed out the shortest way; lying down, you're shoved aside, not pushed along ahead of the car
      let nx2, nz2; if (px < pz && this.down <= 0) { const s = Math.sign(lx) || 1; nx2 = ca * s; nz2 = sa * s; this.x += nx2 * px; this.z += nz2 * px; }
      else { const s = Math.sign(lz) || 1; nx2 = -sa * s; nz2 = ca * s; this.x += nx2 * pz; this.z += nz2 * pz; }
      const rs = Math.hypot(c.vx - this.vx, c.vz - this.vz), toward = (this.x - c.x) * c.vx + (this.z - c.z) * c.vz > 0;
      if (rs > 3 && toward && this.down <= 0) { // thrown clear to the side; the car takes a knock too
        const sd = Math.sign(lz) || 1; hit = Math.max(hit, rs); this.knock(c.vx * .5 - sa * sd * 4, c.vz * .5 + ca * sd * 4, 1.4); c.vx *= .8; c.vz *= .8;
      }
    }
    this.phase += this.speed * dt * 6.2832 / (1.3 + .25 * this.speed); this.amp += (strideOf(this.speed) - this.amp) * Math.min(1, dt * 10);
    this.y = groundY(C, net, this.x, this.z);
    return hit;
  }
  sync() {
    const g = this.g; g.pose.set(this.phase, this.amp, runOf(this.speed), 0);
    g.root.position.set(this.x, this.y, this.z); g.root.rotation.y = -this.a; g.body.rotation.z = this.fall * Math.PI / 2; g.body.position.y = this.fall * .13;
  }
}
