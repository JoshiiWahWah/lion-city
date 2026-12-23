// Dogs on leads beside their owners, community cats, and pigeons and mynahs that fly up when you come near. They always get out of
// the way of cars, and nothing you do can hurt them.
import * as THREE from 'three';
import { rand } from './city.js';
import { lit } from './shade.js';
import { groundY } from './people.js';
import { footShadow } from './human.js';

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), pick = a => a[Math.floor(rand() * a.length)];
const LEG = [1, 2, 3, 4], HEAD = 5, TAIL = 6, WING = 7; // which part of the body a point belongs to, so the shader can move it
class Kit { // shapes joined into one mesh: colour, part and the joint it turns about
  constructor() { this.p = []; this.n = []; this.c = []; this.l = []; }
  add(g, col, part = 0, hx = 0, hy = 0) { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { this.p.push(p.getX(i), p.getY(i), p.getZ(i)); this.n.push(n.getX(i), n.getY(i), n.getZ(i)); this.c.push(...col); this.l.push(part, hx, hy); } return this; }
  ball(x, y, z, a, b, c, col, part, hx, hy, rz = 0) { return this.add(new THREE.SphereGeometry(1, 12, 8).scale(a, b, c).rotateZ(rz).translate(x, y, z), col, part, hx, hy); }
  rod(x0, y0, z0, x1, y1, z1, r0, r1, col, part, hx, hy) { const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), d = b.clone().sub(a), g = new THREE.CylinderGeometry(r1, r0, d.length(), 7); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return this.add(g, col, part, hx, hy); }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('limb', new THREE.Float32BufferAttribute(this.l, 3)); return g; }
}
const W = [1, 1, 1], PALE = [1.25, 1.22, 1.15], DARK = [.02, .018, .018];
function dogGeo() {
  const k = new Kit(); k.ball(-.02, .42, 0, .30, .125, .105, W).ball(.16, .415, 0, .16, .155, .115, W).ball(-.21, .43, 0, .13, .13, .10, W).ball(.17, .35, 0, .12, .09, .085, PALE);
  k.rod(.24, .48, 0, .39, .64, 0, .088, .066, W); // neck
  const h = [HEAD, .36, .60]; k.ball(.44, .675, 0, .105, .084, .076, W, ...h).ball(.545, .650, 0, .078, .042, .041, PALE, ...h).ball(.618, .664, 0, .017, .014, .018, DARK, ...h).ball(.545, .628, 0, .060, .018, .030, DARK, ...h);
  for (const s of [1, -1]) { k.ball(.508, .706, .044 * s, .012, .012, .010, DARK, ...h).ball(.395, .700, .076 * s, .034, .070, .016, [.62, .58, .55], ...h, .25);
    k.rod(.19, .37, .072 * s, .195, .16, .072 * s, .046, .028, W, LEG[s > 0 ? 0 : 1], .19, .38).rod(.195, .17, .072 * s, .195, .02, .072 * s, .026, .021, W, LEG[s > 0 ? 0 : 1], .19, .38).ball(.212, .018, .072 * s, .036, .019, .026, PALE, LEG[s > 0 ? 0 : 1], .19, .38);
    k.rod(-.21, .40, .070 * s, -.245, .20, .070 * s, .062, .030, W, LEG[s > 0 ? 2 : 3], -.21, .40).rod(-.245, .21, .070 * s, -.225, .02, .070 * s, .025, .020, W, LEG[s > 0 ? 2 : 3], -.21, .40).ball(-.205, .018, .070 * s, .036, .019, .026, PALE, LEG[s > 0 ? 2 : 3], -.21, .40); }
  const t = [TAIL, -.32, .48]; k.rod(-.31, .48, 0, -.43, .58, 0, .030, .024, W, ...t).rod(-.43, .58, 0, -.47, .70, 0, .024, .010, PALE, ...t); k.rod(.275, .515, 0, .305, .545, 0, .094, .090, [.8, .06, .05]); return k.geo(); // a red collar
}
function catGeo() {
  const k = new Kit(); k.ball(0, .225, 0, .19, .078, .068, W).ball(.11, .220, 0, .092, .080, .066, W).ball(-.12, .225, 0, .088, .080, .068, W).ball(.12, .185, 0, .07, .045, .045, PALE);
  k.rod(.15, .25, 0, .215, .30, 0, .048, .042, W); const h = [HEAD, .20, .285]; k.ball(.238, .322, 0, .058, .052, .056, W, ...h).ball(.288, .306, 0, .024, .018, .026, PALE, ...h).ball(.312, .312, 0, .006, .005, .007, [.5, .15, .15], ...h);
  for (const s of [1, -1]) { k.add(new THREE.ConeGeometry(.024, .050, 5).translate(.226, .386, .032 * s), W, ...h).ball(.284, .332, .024 * s, .010, .010, .008, [.25, .32, .05], ...h).ball(.291, .332, .025 * s, .005, .008, .004, DARK, ...h);
    k.rod(.12, .20, .036 * s, .125, .015, .036 * s, .024, .014, W, LEG[s > 0 ? 0 : 1], .12, .20).ball(.134, .012, .036 * s, .021, .012, .016, PALE, LEG[s > 0 ? 0 : 1], .12, .20).rod(-.13, .21, .038 * s, -.150, .10, .038 * s, .034, .018, W, LEG[s > 0 ? 2 : 3], -.13, .21).rod(-.150, .105, .038 * s, -.135, .015, .038 * s, .016, .013, W, LEG[s > 0 ? 2 : 3], -.13, .21).ball(-.124, .012, .038 * s, .021, .012, .016, PALE, LEG[s > 0 ? 2 : 3], -.13, .21); }
  const t = [TAIL, -.19, .245]; k.rod(-.185, .245, 0, -.28, .29, 0, .016, .015, W, ...t).rod(-.28, .29, 0, -.33, .39, 0, .015, .014, W, ...t).rod(-.33, .39, 0, -.31, .47, 0, .014, .008, PALE, ...t); return k.geo();
}
function birdGeo(mynah) {
  const B = mynah ? [.045, .035, .030] : [.30, .32, .37], H = mynah ? [.012, .012, .013] : [.10, .16, .15], Y = mynah ? [.85, .50, .03] : [.28, .10, .09], k = new Kit();
  k.ball(0, .100, 0, .105, .052, .052, B, 0, 0, 0, .22).ball(.055, .110, 0, .055, .052, .048, mynah ? H : [.16, .12, .20]); const h = [HEAD, .07, .13]; k.ball(.095, .168, 0, .032, .030, .028, H, ...h).rod(.078, .135, 0, .095, .165, 0, .032, .025, H, ...h);
  k.add(new THREE.ConeGeometry(.008, .034, 5).rotateZ(-Math.PI / 2).translate(.140, .164, 0), Y, ...h); for (const s of [1, -1]) k.ball(.108, .176, .024 * s, .005, .005, .004, mynah ? Y : DARK, ...h);
  k.add(new THREE.BoxGeometry(.11, .008, .055).rotateZ(.20).translate(-.140, .078, 0), mynah ? H : [.12, .13, .16]);
  for (const s of [1, -1]) { k.rod(.0, .06, .018 * s, .008, .004, .020 * s, .005, .004, Y).add(new THREE.BoxGeometry(.034, .004, .012).translate(.014, .003, .020 * s), Y);
    const w = new THREE.SphereGeometry(1, 10, 6).scale(.062, .009, .135).translate(-.012, .128, .165 * s); k.add(w, B, WING, .04, .128); k.add(new THREE.BoxGeometry(.05, .007, .07).translate(-.02, .132, .20 * s), mynah ? [.8, .8, .78] : [.10, .11, .13], WING, .04, .128); }
  return k.geo();
}
// iQ: stride phase, stride size, head down, and 1 sitting + the tail's swing (birds: the wing angle, or -9 when folded)
const animalMat = () => { const m = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, envMapIntensity: .8 }), sh => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
    attribute vec3 limb; attribute vec4 iQ;
    void spin2(inout vec3 p, inout vec3 n, vec2 h, float a) { float c = cos(a), s = sin(a); mat2 m = mat2(c, s, -s, c); p.xy = m * (p.xy - h) + h; n.xy = m * n.xy; }
    void move(inout vec3 p, inout vec3 n) {
      float L = limb.x; vec2 h = limb.yz;
      if (L > 6.5) { float s = sign(p.z), z = abs(p.z) - h.x; if (iQ.w < -5.) { p.z = s * (h.x + .012 + z * .06); p.x -= z * .55; p.y -= .012 + z * .10; } else { float a = iQ.w; p.y += sin(a) * z; p.z = s * (h.x + cos(a) * z); n = normalize(vec3(0., n.y, -s * sin(a) * n.y + .001)); } return; }
      float sit = iQ.w > .9 ? 1. : 0., wag = iQ.w - sit;
      if (L > .5 && L < 4.5) { bool diag = L == 1. || L == 4.; float a = sin(iQ.x + (diag ? 0. : 3.1416)) * iQ.y; if (sit > .5) a = L < 2.5 ? -.62 : 1.05; spin2(p, n, h, a); }
      else if (L == 5.) spin2(p, n, h, -iQ.z);
      else if (L == 6.) { float a = wag * 1.6 * sin(iQ.x * 1.7), c = cos(a), s = sin(a); p.xz = mat2(c, s, -s, c) * (p.xz - vec2(h.x, 0.)) + vec2(h.x, 0.); }
      if (sit > .5) { spin2(p, n, vec2(-.17, .25), .62); p.y -= .175; }
    }`).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n{ vec3 q = position; move(q, objectNormal); }').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 q = normal; move(transformed, q); }');
}, .5); m.customProgramCacheKey = () => 'animal'; return m; };

const DOGS = [['#b98a56', .95], ['#1a1614', .95], ['#d9b27a', 1.1], ['#8a5a34', .62], ['#e9e4da', .58], ['#4a3526', .8], ['#c9c4bc', 1.05]], CATS = ['#c08a56', '#2a2624', '#8a8580', '#e8e0d2', '#5a4a3c', '#a8703a'];
export class Animals {
  constructor(C, scene, people, camera, sound, low) {
    Object.assign(this, { C, people, camera, sound, dogs: [], cats: [], birds: [], t: 0, max: low ? { dog: 6, cat: 6, bird: 26 } : { dog: 14, cat: 12, bird: 60 } });
    const mat = animalMat(), im = (g, n) => { const o = new THREE.InstancedMesh(g, mat, n); o.frustumCulled = false; o.count = 0; const q = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iQ', q); o.userData.q = q; o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); scene.add(o); return o; };
    this.m = { dog: im(dogGeo(), 14), cat: im(catGeo(), 12), pigeon: im(birdGeo(false), 60), mynah: im(birdGeo(true), 60) };
    this.shade = footShadow(30); this.shade.frustumCulled = false; scene.add(this.shade);
    const g = new THREE.BufferGeometry(); this.lead = new THREE.BufferAttribute(new Float32Array(14 * 4 * 6), 3); g.setAttribute('position', this.lead); this.leads = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#7a2222' })); this.leads.frustumCulled = false; scene.add(this.leads);
    this.o = new THREE.Object3D(); this.col = new THREE.Color(); this.dir = new THREE.Vector3(); people.onScare = (x, z, r) => this.scare(x, z, r);
  }
  hidden(x, z, far) { const c = this.camera.position, dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz) || 1; this.camera.getWorldDirection(this.dir); return d > far || (dx * this.dir.x + dz * this.dir.z) / d < .45; } // out of sight, so nothing pops up in front of you
  spot(d0, d1, fx, fz, off) { // a clear bit of ground beside a footpath
    const P = this.people, L = P.cand; for (let i = 0; i < 8 && L.length; i++) { const [pi, si] = L[Math.floor(rand() * L.length)], p = P.net.paths[pi], [ax, az] = p.pts[si], [bx, bz] = p.pts[si + 1], t = rand(), l = Math.hypot(bx - ax, bz - az) || 1, s = (rand() < .5 ? 1 : -1) * off * rand();
      const x = ax + (bx - ax) * t - (bz - az) / l * s, z = az + (bz - az) * t + (bx - ax) / l * s, d = Math.hypot(x - fx, z - fz); if (d > d0 && d < d1 && !this.C.inBuilding(x, z) && !this.C.inWater(x, z) && !this.C.roadAt(x, z, .5) && this.hidden(x, z, 60)) return [x, z]; }
    return null;
  }
  scare(x, z, r) { for (const c of this.cats) if (Math.hypot(c.x - x, c.z - z) < r) this.bolt(c, x, z); for (const b of this.birds) if (Math.hypot(b.x - x, b.z - z) < r) this.fly(b, x, z); }
  bolt(c, x, z) { const a = Math.atan2(c.z - z, c.x - x) + (rand() - .5); c.run = 1.6; c.sit = 0; c.tx = c.x + Math.cos(a) * 9; c.tz = c.z + Math.sin(a) * 9; }
  fly(b, x, z) { if (b.up) return; b.up = 1; b.wait = rand() * .25; b.a = Math.atan2(b.z - z, b.x - x) + (rand() - .5) * 1.2; b.v = 3 + rand() * 2; b.vy = 2.4 + rand() * 1.4; if ((this.flapT || 0) < this.t) { this.flapT = this.t + .6; const c = this.camera.position; this.sound.once('flap', .22, Math.hypot(b.x - c.x, b.z - c.z)); } }
  update(dt, f, cars, foot) {
    this.t += dt; const C = this.C, net = this.people.net, near = (o, r) => Math.hypot(o.x - f.x, o.z - f.z) < r, room = C.rooms.some(r => f.x > r[0] && f.x < r[2] && f.z > r[1] && f.z < r[3]);
    // ---------- dogs walk with their owners
    if (this.dogs.length < this.max.dog && rand() < dt * 3) { const L = this.people.list, p = L[Math.floor(rand() * L.length)]; if (p && p.state === 'walk' && !p.umb && !p.dog && !p.out && p.v < 1.8 && this.hidden(p.x, p.z, 55)) { const [c, s] = pick(DOGS); p.dog = { p, x: p.x + .8, z: p.z, a: p.a, sp: 0, ph: rand() * 6, col: c, s: s * (.94 + rand() * .12), bark: 2 + rand() * 8 }; this.dogs.push(p.dog); } }
    for (const d of this.dogs) {
      const p = d.p, gone = p.gone || !this.people.list.includes(p); if (gone || !near(d, 190)) { d.gone = true; p.dog = null; continue; }
      const lead = p.sp > .3 ? .55 : .2, c = Math.cos(p.a), s = Math.sin(p.a), tx = p.x + c * lead + s * .72, tz = p.z + s * lead - c * .72, dx = tx - d.x, dz = tz - d.z, l = Math.hypot(dx, dz), want = l < .12 ? 0 : Math.min(6, l * 3 + p.sp * .6);
      d.sp += (want - d.sp) * Math.min(1, dt * 6); if (l > .05) { d.x += dx / l * Math.min(l, d.sp * dt); d.z += dz / l * Math.min(l, d.sp * dt); } if (d.sp > .25) d.a += wrap(Math.atan2(dz, dx) - d.a) * Math.min(1, dt * 7); else if (foot && near(d, 4)) d.a += wrap(Math.atan2(f.z - d.z, f.x - d.x) - d.a) * Math.min(1, dt * 4); d.ph += d.sp * dt * 9 / d.s + dt * 1.5;
      if ((d.bark -= dt) < 0) { d.bark = 6 + rand() * 14; if (near(d, 26) && (near(d, 5) || rand() < .3)) { const r = 1.35 - d.s * .4; this.sound.once('bark', .3, Math.hypot(d.x - f.x, d.z - f.z), r); if (rand() < .6) setTimeout(() => this.sound.once('bark', .26, Math.hypot(d.x - f.x, d.z - f.z), r), 260); } }
    }
    // ---------- cats sit about, stroll a little, and bolt from trouble
    if (this.cats.length < this.max.cat && !room && rand() < dt * 2) { const q = this.spot(18, 120, f.x, f.z, 4); if (q) this.cats.push({ x: q[0], z: q[1], a: rand() * 6.28, sp: 0, ph: rand() * 6, col: pick(CATS), s: .92 + rand() * .2, sit: 1, rest: rand() * 12, run: 0, tx: q[0], tz: q[1], mew: rand() * 6 }); }
    for (const c of this.cats) {
      if (!near(c, 170)) { c.gone = true; continue; }
      c.run = Math.max(0, c.run - dt); if (near(c, 2.6) && f.speed > 4 && !c.run) this.bolt(c, f.x, f.z);
      if (c.sit) { if ((c.rest -= dt) < 0) { c.sit = 0; const a = rand() * 6.28, r = 2 + rand() * 6; c.tx = c.x + Math.cos(a) * r; c.tz = c.z + Math.sin(a) * r; } if (foot && near(c, 3.5)) { c.a += wrap(Math.atan2(f.z - c.z, f.x - c.x) - c.a) * Math.min(1, dt * 3); if ((c.mew -= dt) < 0) { c.mew = 5 + rand() * 8; this.sound.once('meow', .22, 2, .9 + rand() * .25); } } }
      const dx = c.tx - c.x, dz = c.tz - c.z, l = Math.hypot(dx, dz), want = c.sit || l < .2 ? 0 : c.run ? 6 : .9; if (!c.sit && l < .2) { c.sit = 1; c.rest = 6 + rand() * 20; }
      c.sp += (want - c.sp) * Math.min(1, dt * 8); if (c.sp > .05 && l > .05) { const nx = c.x + dx / l * c.sp * dt, nz = c.z + dz / l * c.sp * dt; if (C.inBuilding(nx, nz) || C.inWater(nx, nz) || (!c.run && C.roadAt(nx, nz, 0))) { c.tx = c.x; c.tz = c.z; } else { c.x = nx; c.z = nz; } c.a += wrap(Math.atan2(dz, dx) - c.a) * Math.min(1, dt * 9); } c.ph += c.sp * dt * 16;
    }
    // ---------- birds peck about in flocks, and all go up together
    if (this.birds.length < this.max.bird - 8 && !room && rand() < dt * 1.2) { const q = this.spot(30, 110, f.x, f.z, 3); if (q) { const mynah = rand() < .45, n = 3 + Math.floor(rand() * 6); for (let i = 0; i < n; i++) { const a = rand() * 6.28, r = rand() * 2.4, x = q[0] + Math.cos(a) * r, z = q[1] + Math.sin(a) * r; if (!C.inBuilding(x, z)) this.birds.push({ x, z, y: 0, a: rand() * 6.28, mynah, up: 0, ph: rand() * 6, hop: rand() * 3, head: 0, s: .95 + rand() * .15 }); } } }
    for (const b of this.birds) {
      if (!near(b, 150) || b.y > 30) { b.gone = true; continue; }
      if (!b.up) {
        if (near(b, foot ? (f.speed > 4 ? 6 : 2.6) : 9) || (b.near = cars.find(c => Math.abs(c.x - b.x) < 6 && Math.abs(c.z - b.z) < 6 && c.speed > 2))) { const s = b.near || f; for (const o of this.birds) if (Math.hypot(o.x - b.x, o.z - b.z) < 5) this.fly(o, s.x, s.z); }
        if ((b.hop -= dt) < 0) { b.hop = .4 + rand() * 2.4; if (rand() < .5) b.head = b.head ? 0 : .95; else { b.a += (rand() - .5) * 1.6; b.step = .25; b.head = 0; } }
        if (b.step > 0) { b.step -= dt; const nx = b.x + Math.cos(b.a) * dt * .8, nz = b.z + Math.sin(b.a) * dt * .8; if (!C.inBuilding(nx, nz)) { b.x = nx; b.z = nz; } b.y0 = undefined; }
      } else if ((b.wait -= dt) < 0) { b.v = Math.min(9, b.v + dt * 5); b.y += b.vy * dt; b.x += Math.cos(b.a) * b.v * dt; b.z += Math.sin(b.a) * b.v * dt; b.ph += dt * 26; b.a += Math.sin(this.t + b.ph * .02) * dt * .4; }
    }
    for (const k of ['dogs', 'cats', 'birds']) if (this[k].some(o => o.gone)) this[k] = this[k].filter(o => !o.gone);
    this.draw();
  }
  draw() {
    const m = this.m, C = this.C, net = this.people.net, o = this.o, col = this.col; let ns = 0, nl = 0;
    const put = (mesh, i, b, y, s, pitch, q) => { o.position.set(b.x, y, b.z); o.rotation.set(0, -b.a, pitch, 'YXZ'); o.scale.setScalar(s); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); mesh.userData.q.setXYZW(i, ...q); if (b.col) mesh.setColorAt(i, col.set(b.col)); };
    this.dogs.forEach((d, i) => { const y = d.y = groundY(C, net, d.x, d.z), still = d.sp < .2; put(m.dog, i, d, y, d.s, 0, [d.ph, Math.min(.62, d.sp * .26), still ? 0 : .05, .55]); o.scale.setScalar(d.s * .85); o.updateMatrix(); this.shade.setMatrixAt(ns++, o.matrix);
      const p = d.p, c = Math.cos(p.a), s = Math.sin(p.a), hx = p.x + s * .27 + c * .06, hz = p.z - c * .27 + s * .06, hy = y + .82, ex = d.x + Math.cos(d.a) * .29 * d.s, ez = d.z + Math.sin(d.a) * .29 * d.s, ey = y + .57 * d.s; let ax = hx, ay = hy, az = hz; // the lead sags a little
      for (let k = 1; k <= 4; k++) { const t = k / 4, bx = hx + (ex - hx) * t, by = hy + (ey - hy) * t - .10 * Math.sin(t * Math.PI), bz = hz + (ez - hz) * t; this.lead.setXYZ(nl++, ax, ay, az); this.lead.setXYZ(nl++, bx, by, bz); ax = bx; ay = by; az = bz; } });
    this.cats.forEach((c, i) => { put(m.cat, i, c, groundY(C, net, c.x, c.z), c.s, 0, [c.sit ? this.t * 1.1 + i : c.ph, Math.min(.75, c.sp * .5), c.sit ? .55 : 0, (c.sit ? 1 : 0) + .3]); o.scale.setScalar(c.s * .5); o.updateMatrix(); this.shade.setMatrixAt(ns++, o.matrix); });
    let np = 0, nm = 0; for (const b of this.birds) { if (!b.up && b.y0 === undefined) b.y0 = groundY(C, net, b.x, b.z); const fl = b.up && b.wait < 0; put(b.mynah ? m.mynah : m.pigeon, b.mynah ? nm++ : np++, b, (b.y0 || 0) + b.y, b.s * 1.12, fl ? .25 : 0, [0, 0, b.up ? 0 : b.head, fl ? Math.sin(b.ph) * .95 + .15 : -9]); }
    m.dog.count = this.dogs.length; m.cat.count = this.cats.length; m.pigeon.count = np; m.mynah.count = nm; for (const k in m) { m[k].instanceMatrix.needsUpdate = m[k].userData.q.needsUpdate = m[k].instanceColor.needsUpdate = true; }
    this.shade.count = ns; this.shade.instanceMatrix.needsUpdate = true; this.leads.geometry.setDrawRange(0, nl); this.lead.needsUpdate = true;
  }
  clear() { for (const d of this.dogs) d.p.dog = null; this.dogs = []; this.cats = []; this.birds = []; }
}
