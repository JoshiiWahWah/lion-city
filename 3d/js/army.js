// What comes at five stars: two tanks along the roads and two helicopters over them. A tank shrugs off bullets and takes three rockets; a
// helicopter takes one, or most of a magazine. Below five stars the tanks stop where they are and the helicopters fly home.
import * as THREE from 'three';
import { edgePose, wallContacts, rand } from './city.js';
import { Car } from './car.js';
import { tankMesh, heliMesh, RING, GUN, BARREL, BELLY, LAMP } from './armybody.js';
import { groundY, sizeOf } from './people.js';
import { armRocket } from './arms.js';
import { U } from './shade.js';

const TANKS = 2, HELIS = 2, FAST = 170 /* a tank's shell, m/s */, HIGH = RING[1] + GUN[1];
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => v < a ? a : v > b ? b : v, near = (v, to, by) => v + clamp(to - v, -by, by), rnd = Math.random;
const V = new THREE.Vector3(), W = new THREE.Vector3(), Q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);

class Tank extends Car {
  constructor(scene) { super('tank', '', scene, tankMesh()); Object.assign(this, { tank: true, swing: 0, tip: 0, kick: 0, turned: 0 }); }
  step(dt, C, road) { // walls don't hurt it; lamp posts go down and trees stop it
    const hp = this.hp, hit = super.step(dt, C, road), c = Math.cos(this.a), s = Math.sin(this.a); this.hp = hp;
    if (C.posts && this.speed > .3) for (const o of [3, 0, -3]) for (const p of C.postsNear(this.x + c * o, this.z + s * o)) {
      const dx = this.x + c * o - p.x, dz = this.z + s * o - p.z, d = Math.hypot(dx, dz), R = 1.7 + p.r; if (d >= R || d < 1e-4) continue;
      if (p.weak) { C.knock(p, this); continue; } this.x += dx / d * (R - d); this.z += dz / d * (R - d); const v = (this.vx * dx + this.vz * dz) / d; if (v < 0) { this.vx -= v * dx / d; this.vz -= v * dz / d; }
    }
    return hit;
  }
  animate(dt) {
    super.animate(dt); const u = this.mesh.userData, f = this.fwd * dt, w = wrap(this.a - (this.wasT ?? this.a)) * 1.38; this.wasT = this.a; if (u.near && this.hp > 0 && Math.abs(f) + Math.abs(w) > 1e-4) u.run(f + w, f - w); // the left track, the right track
    this.kick *= Math.exp(-dt * 5); u.top.rotation.y = -this.swing; u.barrel.rotation.z = this.hp > 0 ? this.tip : -.1; u.barrel.position.x = GUN[0] - this.kick * .42; u.body.rotation.z += this.kick * .02 * Math.cos(this.swing);
  }
  muzzle() { const a = this.a + this.swing, r = GUN[0] + Math.cos(this.tip) * BARREL; return [this.x + Math.cos(this.a) * RING[0] + Math.cos(a) * r, this.y + HIGH + Math.sin(this.tip) * BARREL, this.z + Math.sin(this.a) * RING[0] + Math.sin(a) * r]; }
}

class Heli extends Car { // alt: its wheels above the ground
  constructor(scene) { super('heli', '', scene, heliMesh(scene)); Object.assign(this, { heli: true, alt: 0, pitch: 0, roll: 0, vy: 0, turn: 1, rate: 0, swing: 0, tip: 0, blades: 0, light: new THREE.Vector3(), lamp: 0 }); }
  step() { return 0; }
  sync() { this.y = this.alt; this.mesh.position.set(this.x, this.alt, this.z); this.mesh.rotation.y = -this.a; if (this.hp > 0 || this.down) this.mesh.userData.body.rotation.set(this.roll, 0, this.pitch); }
  animate(dt) { if (this.hp <= 0 && !this.down) return; const u = this.mesh.userData; this.blades = (this.blades + dt * 33) % 6.2832; u.turn(this.blades); u.chin.rotation.set(0, -this.swing, this.tip); }
  land(y) { const b = this.mesh.userData.body; this.down = false; this.alt = y; this.sync(); b.rotation.set(.09, 0, .02); b.position.y = BELLY - .72; } // on its belly, wheels folded under it
  muzzle(out) { return this.mesh.userData.tip.localToWorld(out.set(1.68, -.14, 0)); }
}

export class Army {
  // C, scene, G, police, traffic, people, arms, spray, sound, camera, airbase; me(): you, or where you went indoors; cars(): every car
  constructor(o) { Object.assign(this, o, { helis: [], tanks: [], v: { x: 0, z: 0 }, was: null, cells: new Map(), sky: new Map() }); this.clear();
    this.spare = [tankMesh(), heliMesh(this.scene)]; this.scene.add(...this.spare); for (const o of [...this.spare, this.spare[1].userData.beam, this.spare[1].userData.glow]) { o.scale.setScalar(1e-4); o.traverse(q => { q.frustumCulled = false; }); } // one of each is drawn, too small to see, behind the title: nothing stutters when the first one turns up
    for (const k of ['rotor', 'tracks', 'tankgun', 'heligun']) this.sound.ready(k); o.C.topAt(0, 0); // the first look at the roofs is the slow one
  }
  clear() { // caught, or in hospital: they're gone
    for (const h of this.helis) h.dispose(this.scene); this.helis = []; this.tanks = []; this.tankT = 4; this.heliT = 2; this.t = 0; this.arms.rockets = this.arms.rockets.filter(r => { if (r.foe) this.scene.remove(r.m); return !r.foe; }); for (const p of U.uSpotP.value) p.w = 0;
  }
  drop(car) { this.helis = this.helis.filter(h => h !== car); }

  // ------------------------------------------------------------------ the city from above
  roof(x, z, r) { // the highest thing within r metres; roofs are looked up once, in 5 m squares
    let top = 0; for (let ix = Math.floor((x - r) / 5); ix <= Math.floor((x + r) / 5); ix++) for (let iz = Math.floor((z - r) / 5); iz <= Math.floor((z + r) / 5); iz++) {
      const k = (ix + 8192) * 16384 + iz + 8192; let h = this.cells.get(k); if (h === undefined) { const x0 = ix * 5 + 2.5, z0 = iz * 5 + 2.5, T = this.C.topAt; h = Math.max(T(x0, z0), T(x0 - 2.4, z0 - 2.4), T(x0 + 2.4, z0 - 2.4), T(x0 - 2.4, z0 + 2.4), T(x0 + 2.4, z0 + 2.4)); this.cells.set(k, h); }
      if (h > top) top = h;
    }
    return top;
  }
  // the quickest way through the air: along streets and over low roofs, and over a tower only if going round takes longer (A*, 10 m squares). Returns [[x, z, roof]...]
  skyWay(x, z, tx, tz, cruise) {
    const f = v => Math.floor(v / 10), ax = f(x), az = f(z), bx = f(tx), bz = f(tz), x0 = Math.min(ax, bx) - 14, z0 = Math.min(az, bz) - 14, w = Math.abs(ax - bx) + 29, h = Math.abs(az - bz) + 29; if (w * h > 20000) return [];
    const top = (i, j) => { const k = (i + 4096) * 8192 + j + 4096; let t = this.sky.get(k); if (t === undefined) this.sky.set(k, t = this.roof(i * 10 + 5, j * 10 + 5, 7.5)); return t; };
    const best = new Float64Array(w * h).fill(1e18), back = new Int32Array(w * h).fill(-1), S = (az - z0) * w + ax - x0, E = (bz - z0) * w + bx - x0, left = i => 10 * Math.hypot(i % w - E % w, Math.floor(i / w) - Math.floor(E / w)), H = []; // H: a heap of [cost, square]
    const push = (c, i) => { let k = H.push([c, i]) - 1; while (k) { const p = k - 1 >> 1; if (H[p][0] <= H[k][0]) break; [H[p], H[k]] = [H[k], H[p]]; k = p; } };
    const pop = () => { const t = H[0], l = H.pop(); if (H.length) { H[0] = l; for (let k = 0; ;) { let c = 2 * k + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[k][0] <= H[c][0]) break; [H[c], H[k]] = [H[k], H[c]]; k = c; } } return t; };
    best[S] = 0; push(left(S), S);
    while (H.length) {
      const [c, i] = pop(); if (i === E) break; if (c > best[i] + left(i) + 1e-6) continue; const cx = i % w, cz = Math.floor(i / w);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const nx = cx + dx, nz = cz + dz; if ((!dx && !dz) || nx < 0 || nx >= w || nz < 0 || nz >= h) continue; const j = nz * w + nx, q = best[i] + (dx && dz ? 14.142 : 10) * (1 + .12 * Math.max(0, top(x0 + nx, z0 + nz) + 5 - cruise)); if (q < best[j]) { best[j] = q; back[j] = i; push(q + left(j), j); } }
    }
    const out = []; if (back[E] >= 0) for (let i = E; i !== S; i = back[i]) { const cx = x0 + i % w, cz = z0 + Math.floor(i / w); out.unshift([cx * 10 + 5, cz * 10 + 5, top(cx, cz)]); } return out;
  }

  // ------------------------------------------------------------------ once a frame
  update(dt) {
    const { G, C } = this, m = this.me(), inside = !!G.inside, foot = G.foot, chute = foot && !!m.chute, fly = !foot && m.alt > 8, on = G.heat >= 5; this.t += dt; if (this.spare[0].visible) { for (const o of this.spare) o.visible = false; this.spare[1].userData.dark(); }
    const v = this.was && Math.hypot(m.x - this.was[0], m.z - this.was[1]) < 12 ? [(m.x - this.was[0]) / dt, (m.z - this.was[1]) / dt] : [0, 0], k = Math.min(1, dt * 8); this.v.x += (v[0] - this.v.x) * k; this.v.z += (v[1] - this.v.z) * k; this.was = [m.x, m.z];
    this.camera.getWorldDirection(V); const l = Math.hypot(V.x, V.z) || 1; Object.assign(this, { you: { x: m.x, z: m.z, y: (foot ? m.y || 0 : m.alt || 0) + (foot ? 1.2 : m.jet ? 1.9 : .9), v: Math.hypot(this.v.x, this.v.z) }, look: [V.x / l, V.z / l], on, fly, fight: on && !G.busy && !chute && !inside });
    for (const c of this.tanks) if (!this.police.list.includes(c)) { if (c.car.hp <= 0) this.tankT = 25; else if (on) this.tankT = Math.min(this.tankT, 2); } this.tanks = this.tanks.filter(c => this.police.list.includes(c)); // a burnt-out one is replaced after a while, one you left behind sooner
    if (!on) { this.tankT = Math.max(this.tankT, 4); this.heliT = Math.max(this.heliT, 2); }
    else if (!G.busy) {
      if (this.tanks.length < TANKS && !fly && !chute && (this.tankT -= dt) <= 0) this.tankT = this.sendTank() ? 8 : 1;
      if (this.helis.length < HELIS && (this.heliT -= dt) <= 0) this.heliT = this.sendHeli() ? 6 : 1;
    }
    for (const c of this.tanks) this.tankGun(c, dt);
    for (const h of this.helis.slice()) {
      if (h.hp <= 0) { this.fall(h, dt); continue; }
      this.flyHeli(h, dt); if (Math.hypot(h.x - m.x, h.z - m.z) > (on ? 900 : 420)) { this.drop(h); h.dispose(this.scene); continue; } // home, or left far behind
      h.sync(); this.heliGun(h, dt); if (h.hp < 60 && rnd() < dt * (h.hp < 30 ? 40 : 18)) this.spray.add(h.x - Math.cos(h.a) * 1.5, h.alt + 2.5, h.z - Math.sin(h.a) * 1.5, h.vx * .4, 1, h.vz * .4, .5, 2.4, 1.2 + rnd(), h.hp < 30 ? .6 : .35, h.hp < 30 ? -.9 : -.4);
    }
    this.lights(dt); this.noise(m, inside);
  }
  sees() { return this.on && this.helis.some(h => h.hp > 0 && h.seen < 3); } // no losing them while one of the helicopters has you
  noise(m) {
    const quiet = this.G.busy || this.G.inside ? .25 : 1; let r = 1e9, t = 1e9, go = 0; for (const h of this.helis) r = Math.min(r, Math.hypot(h.x - m.x, h.z - m.z, h.alt)); for (const c of this.tanks) { const d = Math.hypot(c.car.x - m.x, c.car.z - m.z); if (d < t) { t = d; go = Math.min(1, c.car.speed / 8); } }
    this.sound.hum('rotor', r < 400 ? .42 * quiet / (1 + (r / 38) ** 1.7) : 0, 1, (500 + 6500 / (1 + (r / 60) ** 2)) * quiet); this.sound.hum('tracks', t < 160 ? (.10 + .24 * go) * quiet / (1 + (t / 16) ** 1.7) : 0, .72 + .34 * go, (400 + 5200 / (1 + (t / 30) ** 2)) * quiet);
  }

  // ------------------------------------------------------------------ tanks: the police steer nothing here, only keep the list
  sendTank() {
    const { C, you } = this, base = this.airbase.in, [lx, lz] = this.look, drive = !this.G.foot && you.v > 8, cars = this.cars(); let at = null; if (base) { const L = this.airbase.posts(you); if (L.length) { const [x, z] = L[Math.floor(rand() * L.length)]; at = { x, z, a: Math.atan2(you.z - z, you.x - x) }; } }
    else { this.traffic.streets(you.x, you.z); const L = this.traffic.near; for (let i = 0; i < 900 && L.length && !at; i++) {
      const ei = L[Math.floor(rand() * L.length)][0], e = C.edges[ei]; if (e.w < 6) continue; const s = rand() * e.len; let p = edgePose(C, ei, s, 1, 0); const dx = p.x - you.x, dz = p.z - you.z, d = Math.hypot(dx, dz), front = (dx * lx + dz * lz) / d;
      if (d < 110 || d > 240 || (front > .4 && d < 170)) continue; // not out of thin air in front of you
      if (drive && i < 600 && front < .5) continue; // a tank can't catch up with a car: it comes the other way
      if (!e.o && Math.cos(p.a) * dx + Math.sin(p.a) * dz > 0) p = edgePose(C, ei, e.len - s, -1, 0); if (C.inWater(p.x, p.z) || wallContacts(C, p.x, p.z, 2.4, []).length || cars.some(c => Math.hypot(c.x - p.x, c.z - p.z) < 8)) continue; at = p;
    } }
    if (!at) return false; const car = new Tank(this.scene); car.place(at.x, at.z, at.a); const c = Object.assign(this.police.adopt(car), { tank: true, reach: base ? 430 : 280, gun: 2, shells: 0, clearT: 0, clear: false, back: false }); c.drive = dt => this.driveTank(c, dt); this.tanks.push(c); return true;
  }
  driveTank(c, dt) {
    const { C, you } = this, t = c.car, dist = Math.hypot(you.x - t.x, you.z - t.z), road = c.direct || C.hard(t.x, t.z); t.y += (Math.max(.02, groundY(C, this.people.net, t.x, t.z) + .01) - t.y) * Math.min(1, dt * 8); c.active = this.on; if (C.inWater(t.x, t.z)) c.sunk = true;
    if (!this.on) { t.throttle = 0; t.brake = t.fwd > .5 ? 1 : 0; t.steer = 0; t.parked = true; c.revT = c.stuckT = 0; t.step(dt, C, true); return; }
    t.parked = false; const lead = Math.min(1, dist / 40); let tx = you.x + this.v.x * lead, tz = you.z + this.v.z * lead;
    if ((c.clearT -= dt) <= 0) { // straight at you only if no wall and no tree stands between
      c.clearT = .22; c.clear = dist < 70 || !!c.direct; const ux = (you.x - t.x) / (dist || 1), uz = (you.z - t.z) / (dist || 1), out = [];
      for (let l = 3; c.clear && l < dist - 3; l += 2) { const x = t.x + ux * l, z = t.z + uz * l; if (wallContacts(C, x, z, 1.9, out).length || C.inWater(x, z) || (C.posts && C.postsNear(x, z).some(p => !p.weak && Math.hypot(p.x - x, p.z - z) < 1.9 + p.r))) c.clear = false; }
      c.sight = dist < 30 && (c.clear || C.ray(t.x, t.z, ux, uz, dist) >= dist - .1); // near a wall there may be no room to drive to you, and still a clear view of you
    }
    if (!c.clear) { const q = this.police.way(c, you, dt); if (q && (c.wi < c.pts.length - 1 || Math.hypot(q[0] - t.x, q[1] - t.z) > 8)) [tx, tz] = q; }
    for (const o of this.police.list) if (o !== c) { const dx = t.x - o.car.x, dz = t.z - o.car.z, d = Math.hypot(dx, dz); if (d < 9 && d > .1) { tx += dx / d * (9 - d) * .7; tz += dz / d * (9 - d) * .7; } } // spread out
    const diff = wrap(Math.atan2(tz - t.z, tx - t.x) - t.a), f = t.fwd, open = a => C.ray(t.x, t.z, Math.cos(a), Math.sin(a), 26), ahead = open(t.a), wall = ahead < 7.4; // the barrel reaches 6 m ahead of its middle: it stops before that goes into a wall
    const vt = wall ? 0 : c.sight ? Math.max(0, you.v + (dist - 14) * 1.2) : Math.min(ahead < 26 ? Math.sqrt(14 * Math.max(0, ahead - 7)) : 99, 3 + 21 * Math.max(0, 1 - Math.abs(diff) / .8));
    let room = true; for (const o of this.tanks) if (o !== c) { const dx = o.car.x - t.x, dz = o.car.z - t.z, ca = Math.cos(t.a), sa = Math.sin(t.a), x = dx * ca + dz * sa; if (x > 0 && x < 9.5 && Math.abs(dz * ca - dx * sa) < 3.4) room = false; } // it leaves the tank in front of it room to back up
    if (!room || (c.sight && this.G.foot && dist < (f < -.3 ? 12.5 : 10.5))) { t.throttle = 0; t.brake = f > -5 ? 1 : 0; t.steer = 0; c.stuckT = c.revT = 0; } // too close for its gun: it backs off
    else if (c.revT > 0) { c.revT -= dt; t.throttle = 0; t.brake = 1; t.steer = -Math.sign(diff); }
    else {
      t.steer = clamp(diff * 2.4, -1, 1); t.throttle = f < vt ? 1 : 0; t.brake = f > vt + .5 ? 1 : 0;
      c.stuckT = t.speed < 1.5 && dist > 22 && (wall || Math.abs(diff) < .4) ? c.stuckT + dt : 0; if (c.stuckT > (wall ? .25 : 1.3)) { c.stuckT = 0; c.revT = 1.2; }
    }
    if (c.revT <= 0 && vt > 1 && Math.abs(diff) > .25 && open(t.a + .12 * Math.sign(diff)) > 7) t.a = wrap(t.a + clamp(diff, -.8, .8) * Math.max(0, 1 - Math.abs(f) / 9) * dt); // one track forwards, one back: it turns where it stands
    t.step(dt, C, road);
  }
  tankGun(c, dt) {
    const { C, you } = this, t = c.car, fight = this.fight && this.on, ex = t.x, ez = t.z, ey = t.y + HIGH, dx = you.x - ex, dz = you.z - ez, dy = you.y - ey, L = Math.hypot(dx, dy, dz), ax = dx + this.v.x * L / FAST, az = dz + this.v.z * L / FAST;
    const yaw = fight ? wrap(Math.atan2(az, ax) - t.a) : 0, up = fight ? clamp(Math.atan2(dy, Math.max(1, Math.hypot(ax, az))), -.13, .36) : 0, shut = (a, r) => { r += t.speed * .5; return C.ray(ex, ez, Math.cos(t.a + a), Math.sin(t.a + a), r) < r; }; // the barrel is longer than the tank: it must not go through a wall
    const next = wrap(t.swing + clamp(wrap(yaw - t.swing), -.85 * dt, .85 * dt)); if (!shut(next, 7.6)) t.swing = next; else if (shut(t.swing, 7)) for (let d = .08; d < Math.PI; d += .08) { const p = !shut(t.swing + d, 7); if (p || !shut(t.swing - d, 7)) { t.swing = wrap(t.swing + (p ? 1 : -1) * Math.min(d, 3.4 * dt)); break; } } // to whichever side is free
    let low = -.13; const bx = Math.cos(t.a + t.swing), bz = Math.sin(t.a + t.swing), over = (x, z, r, h) => { const px = x - ex, pz = z - ez, f = px * bx + pz * bz, s = Math.abs(px * bz - pz * bx); if (f > 1 && f < 6.6 + r && s < r + .75) low = Math.max(low, Math.atan2(h + .3 - HIGH, Math.max(.9, f - r - .9))); }; // over the heads of whoever stands under it, and over cars
    if (this.G.foot && !this.G.inside) over(you.x, you.z, .35, you.y + .65); for (const p of this.people.list) if (!p.out && Math.abs(p.x - ex) < 9 && Math.abs(p.z - ez) < 9) over(p.x, p.z, .35, 1.85); for (const o of this.cars()) if (o !== t && !(o.alt > 2) && Math.abs(o.x - ex) < 13 && Math.abs(o.z - ez) < 13) over(o.x, o.z, sizeOf(o)[0] * .8, o.spec.tall || 1.5);
    t.tip = near(t.tip, Math.max(up, Math.min(low, .45)), (low > t.tip ? 2.2 : .35) * dt); c.gun -= dt;
    if (t.speed > 2 && rnd() < dt * 16 && t.mesh.userData.near) this.spray.add(ex - Math.cos(t.a) * 3.6, t.y + 1.3, ez - Math.sin(t.a) * 3.6, -Math.cos(t.a), .8, -Math.sin(t.a), .25, 1.6, 1 + rnd() * .7, .22, 0); // what the engine blows out
    if (!fight || c.gun > 0 || L < 9 || L > 150 || Math.abs(wrap(yaw - t.swing)) > .035 || up - t.tip > .03 || t.tip - up > .10) return;
    const [x, y, z] = t.muzzle(), hx = ex + ax - x, hz = ez + az - z, jet = !this.G.foot && this.me().jet; let hy = 0, l = 1, roofs = false, ok = false;
    for (const drop of jet ? [0] : [.8, -.6]) { // at your feet; or, with police cars in between, over their roofs to go off beside you
      hy = ey + dy - drop - y; l = Math.hypot(hx, hy, hz); const see = this.arms.trace(x, y, z, hx / l, hy / l, hz / l, Math.max(1, l - 1), t); ok = !(see.d < l - 9 && !see.car && !see.me) && !(see.car && this.police.list.some(o => o.car === see.car)); if (ok) { roofs = drop < 0; break; }
    }
    if (!ok) { c.gun = .35; return; } // a wall or one of their own in the way
    const miss = c.shells++ ? .6 + rand() * (3 + you.v * .1) : 5.5, side = rand() < .5 ? -1 : 1, n = Math.hypot(hx, hz) || 1; let gx = hx - hz / n * side * miss, gy = hy, gz = hz + hx / n * side * miss; const gl = Math.hypot(gx, gy, gz); gx /= gl; gy /= gl; gz /= gl; // the first one is a warning: it lands beside you
    const m = armRocket(); m.rotation.set(0, -Math.atan2(gz, gx), Math.asin(gy), 'YXZ'); this.scene.add(m); this.arms.rockets.push({ x, y, z, dx: gx, dy: gy, dz: gz, v: FAST, far: roofs ? l + 1 : 260, r: 7, dmg: 85, foe: t, m }); c.gun = 4.4 + rand() * 1.8; t.kick = 1;
    const d = Math.hypot(this.camera.position.x - x, this.camera.position.z - z), fl = this.arms.flash; this.sound.once('tankgun', 1, d * .45); this.arms.shake = Math.max(this.arms.shake || 0, clamp(.4 - d / 90, 0, .3)); fl.spot(x + gx, y + gy, z + gz, 3, .10, 7, 2.4); fl.spot(x + gx * 2.4, y + gy * 2.4, z + gz * 2.4, 1.6, .16, 5, 2.2, [1, .55, .2]);
    for (let i = 0; i < 12; i++) { const s = 1 + rnd() * 11; this.spray.add(x + gx * rnd() * 1.6, y, z + gz * rnd() * 1.6, gx * s + (rnd() - .5) * 3, gy * s + rnd(), gz * s + (rnd() - .5) * 3, .45, 2.6, .9 + rnd() * 1.2, .5, i < 5 ? 1.1 : 0); }
    for (let i = 0; i < 10; i++) { const a = i * .628, s = 3 + rnd() * 3.4; this.spray.add(x + Math.cos(a) * .6, .3, z + Math.sin(a) * .6, Math.cos(a) * s, .5, Math.sin(a) * s, .45, 2.4, 1 + rnd(), .34, 0); } // dust jumps off the ground under the barrel
  }

  // ------------------------------------------------------------------ helicopters
  sendHeli() {
    const { you, G } = this, [lx, lz] = this.look, drive = !G.foot && you.v > 8, v = Math.hypot(this.v.x, this.v.z) || 1;
    for (let i = 0; i < 40; i++) {
      const a = rand() * 6.2832, dx = Math.cos(a), dz = Math.sin(a), r = 330 + rand() * 60, x = you.x + dx * r, z = you.z + dz * r, top = this.roof(x, z, 12), front = dx * lx + dz * lz; if (top > 35 && i < 36) continue;
      if (this.fly ? (dx * this.v.x + dz * this.v.z) / v < .7 && i < 30 : drive && i < 20 ? front < .3 : front > .3 && i < 30) continue; // to somebody driving or flying it comes from ahead, where they see it; otherwise from behind or from the side
      const h = new Heli(this.scene); h.alt = Math.max(top + 25, Math.max(75, you.y) + 14 * this.helis.length); h.turn = this.helis.length ? -this.helis[0].turn : rand() < .5 ? -1 : 1; h.place(x, z, Math.atan2(-dz, -dx)); h.vx = -dx * 30; h.vz = -dz * 30; h.light.set(x, 0, z);
      Object.assign(h, { off: [dx * 30, dz * 30], high: 40, over: 0, via: null, dir: h.a, need: 0, cap: 99, planT: 0, lookT: 0, ax: 0, az: 0, seen: 9, seeT: 0, gunT: 1, burst: 0, left: 0, cool: 0, slot: this.helis.some(o => o.slot === 0) ? 1 : 0 }); this.helis.push(h); return true;
    }
    return false;
  }
  flyHeli(h, dt) {
    const { you, on } = this, foot = this.G.foot, gx = you.x + this.v.x * .8, gz = you.z + this.v.z * .8, far = Math.hypot(h.x - you.x, h.z - you.z), roof = (x, z, r) => this.roof(x, z, r);
    if (on && (h.planT -= dt) <= 0) { // where to hang: beside you, clear of every building, where nothing stands between, always a little further round
      h.planT = .28 + rnd() * .12; let best = 1e9; const a0 = Math.atan2(h.z - gz, h.x - gx) + h.turn * .32, la = Math.atan2(this.look[1], this.look[0]), wide = foot ? 1 : 1.35, see = foot ? 9 : 26, go = foot ? .6 : .32; // someone driving can't look up: it goes further off and ahead of the car
      for (const r0 of [24, 35, 46]) for (let k = 0; k < 29; k++) {
        const r = r0 * wide, a = k < 5 ? la + (k - 2) * .13 : a0 + k * Math.PI / 12, ox = Math.cos(a) * r, oz = Math.sin(a) * r, x = gx + ox, z = gz + oz, high = you.y + 11 + r * (foot ? .22 : .14); if (roof(x, z, 7) > high - 4) continue;
        let cost = Math.hypot(x - h.x, z - h.z) * go + Math.abs(r - 35 * wide) * .5 - see * (ox * this.look[0] + oz * this.look[1]) / r; for (const o of this.helis) if (o !== h) { const l = Math.hypot(x - o.x, z - o.z); if (l < 28) cost += (28 - l) * 4; }
        if (cost < best && !this.arms.sight(x, high + 1, z, you.x, you.y, you.z)) cost += 70; if (cost < best) { best = cost; h.off = [ox, oz]; h.high = high; }
      }
      if (best > 1e8) { h.off = [0, 0]; h.high = roof(gx, gz, 8) + 10; }
      const wx = gx + h.off[0], wz = gz + h.off[1], open = (x, z) => { const l = Math.hypot(x - h.x, z - h.z); for (let s = 6; s < l; s += 6) if (roof(h.x + (x - h.x) * s / l, h.z + (z - h.z) * s / l, 6.3) + 2.5 > h.alt) return false; return true; }; h.via = null;
      if (!open(wx, wz)) { const L = this.skyWay(h.x, h.z, wx, wz, Math.max(you.y + 46, h.alt)); if (L.length) { let k = L.length - 1; while (k > 1 && !open(L[k][0], L[k][1])) k--; h.via = L[k]; h.over = you.y + 46; for (const q of L.slice(0, 14)) h.over = Math.max(h.over, q[2] + 7); } } // a tower in the way
    }
    const via = on && h.via; let tx = (via ? via[0] : on ? gx + h.off[0] : h.x + (h.x - you.x) / (far || 1) * 300) - h.x, tz = (via ? via[1] : on ? gz + h.off[1] : h.z + (h.z - you.z) / (far || 1) * 300) - h.z; const L = Math.hypot(tx, tz), base = Math.atan2(tz, tx), sp = Math.hypot(h.vx, h.vz);
    if ((h.lookT -= dt) <= 0) { // the way there: round the towers if that is short, over them if not
      h.lookT = .15; let best = 1e9; const was = h.dir, look = clamp(L, 12, 28 + sp * 2.2);
      for (const t0 of [0, .3, -.3, .6, -.6, .95, -.95, 1.35, -1.35, 1.9, -1.9]) {
        const cx = Math.cos(base + t0), cz = Math.sin(base + t0); let need = 0, cap = 99; for (let s = 7; s <= look; s += 7) { const y = roof(h.x + cx * s, h.z + cz * s, 6.2) + 2.5; if (y > h.alt) cap = Math.min(cap, Math.max(Math.max(0, s - 6) * 10 / (y - h.alt), .85 * Math.sqrt(56 * Math.max(0, s - 9)))); need = Math.max(need, y); }
        const cost = Math.abs(t0) * 14 + Math.max(0, need - h.alt) * .55 + Math.abs(wrap(base + t0 - was)) * 4; if (cost < best) { best = cost; h.dir = base + t0; h.need = need; h.cap = cap; }
      }
    }
    const dx = Math.cos(h.dir), dz = Math.sin(h.dir), w = Math.min(on ? (via ? Math.sqrt(50 * L) : L * .75) + Math.max(0, .9 * (this.v.x * dx + this.v.z * dz)) : 54, 68, h.cap); let wx = dx * w, wz = dz * w; for (const o of this.helis) if (o !== h) { const x = h.x - o.x, z = h.z - o.z, r = Math.hypot(x, z); if (r < 18 && r > .1) { wx += x / r * (18 - r) * 1.5; wz += z / r * (18 - r) * 1.5; } }
    const ox = h.vx, oz = h.vz, e = Math.hypot(wx - ox, wz - oz) || 1, g = Math.min(e, (L > 40 || via ? 40 : 24) * dt) / e; h.vx += (wx - ox) * g; h.vz += (wz - oz) * g;
    const high = Math.max(h.need > h.alt - 1 ? h.need + 4 : h.need, !on ? 95 : via ? h.over : L > 90 ? you.y + 45 : h.high); h.vy = near(h.vy, clamp((high - h.alt) * 1.1, -16, 16), 20 * dt);
    const here = roof(h.x, h.z, 5.9), next = roof(h.x + h.vx * dt, h.z + h.vz * dt, 5.9); if (!(next <= h.alt - .8 || next <= here)) { // never into a wall: along it, and if there is no way along it, up
      h.vy = Math.max(h.vy, 6); let go = [0, 0]; for (const q of [.35, -.35, .8, -.8, 1.3, -1.3, 1.7, -1.7]) { const c = Math.cos(q), s = Math.sin(q), k = Math.max(.25, c), x = (h.vx * c - h.vz * s) * k, z = (h.vx * s + h.vz * c) * k; if (roof(h.x + x * dt, h.z + z * dt, 5.9) <= h.alt - .8) { go = [x, z]; break; } } [h.vx, h.vz] = go;
    }
    h.x += h.vx * dt; h.z += h.vz * dt; if (h.vy < 0 && roof(h.x, h.z, 5.9) + 1.5 > h.alt + h.vy * dt) h.vy = 0; h.alt += h.vy * dt;
    const fx = far < 170 && on ? you.x - h.x : h.vx, fz = far < 170 && on ? you.z - h.z : h.vz, c = Math.cos(h.a), s = Math.sin(h.a), k = Math.min(1, dt * 3), sw = this.t + h.turn * 20; if (Math.hypot(fx, fz) > 2) { h.rate += (clamp(wrap(Math.atan2(fz, fx) - h.a) * 2.2, -1.3, 1.3) - h.rate) * Math.min(1, dt * 4); h.a = wrap(h.a + h.rate * dt); }
    h.ax += ((h.vx - ox) / dt - h.ax) * k; h.az += ((h.vz - oz) / dt - h.az) * k; // it leans the way it is pushed, and never hangs quite still
    h.pitch += (clamp(-(h.vx * c + h.vz * s) * .0052 - (h.ax * c + h.az * s) * .024, -.38, .30) + .018 * Math.sin(sw * .9) - h.pitch) * k; h.roll += (clamp((h.vz * c - h.vx * s) * .0060 + (h.az * c - h.ax * s) * .030, -.42, .42) + .022 * Math.sin(sw * .7) - h.roll) * k;
  }
  heliGun(h, dt) {
    const { you } = this, u = h.mesh.userData, f = h.muzzle(V), x = f.x, y = f.y, z = f.z, dx = you.x - x, dy = you.y - y, dz = you.z - z, L = Math.hypot(dx, dy, dz) || 1;
    h.seen += dt; if ((h.seeT -= dt) <= 0) { h.seeT = .2; if (L < 240 && !this.G.inside && this.arms.sight(x, y, z, you.x, you.y, you.z)) h.seen = 0; }
    const s = h.seen < 1.5 ? [you.x, you.y - .8, you.z] : [you.x + Math.sin(this.t * .8 + h.turn) * 14, 0, you.z + Math.cos(this.t * .6) * 14], k = Math.min(1, dt * 3.2); h.light.x += (s[0] - h.light.x) * k; h.light.y += (s[1] - h.light.y) * k; h.light.z += (s[2] - h.light.z) * k; // the searchlight: on you, or looking for you
    W.set(dx / L, dy / L, dz / L).applyQuaternion(u.body.getWorldQuaternion(Q).invert()); const aim = this.fight && L < 170, yaw = aim ? clamp(Math.atan2(W.z, W.x), -1.6, 1.6) : 0, up = aim ? clamp(Math.asin(W.y), -1.1, .2) : -.1;
    h.swing = near(h.swing, yaw, 2.6 * dt); h.tip = near(h.tip, up, 2.2 * dt); h.gunT -= dt; h.cool = Math.max(h.cool - dt, -.02); if (!this.fight || h.seen > .5 || L > 125) { h.left = 0; return; }
    if (h.left <= 0) { if (h.gunT > 0 || Math.abs(yaw - h.swing) > .08 || Math.abs(up - h.tip) > .08) return; h.left = h.burst = 10 + Math.floor(rand() * 5); h.gunT = 3.4 + rand() * 1.6; }
    while (h.cool <= 0 && h.left > 0) { // the burst starts short of you and walks up to you
      h.cool += .085; const q = 1 - h.left-- / h.burst, err = (2.6 - 2.05 * q) * (1 + you.v * .045) * (this.G.foot ? 1 : 1.5), n = Math.hypot(dx, dz) || 1, back = 3.6 * (1 - Math.min(1, q * 1.5)), a = rnd() * 6.2832, r = Math.sqrt(rnd()) * err;
      const bx = dx + this.v.x * .06 - dx / n * back + Math.cos(a) * r, by = dy - 1.2 + 1.1 * q + (rnd() - .5) * .6, bz = dz + this.v.z * .06 - dz / n * back + Math.sin(a) * r, l = Math.hypot(bx, by, bz), t = this.arms.trace(x, y, z, bx / l, by / l, bz / l, L + 70, h), fl = this.arms.flash; fl.line(x, y, z, t.x, t.y, t.z); fl.spot(x, y, z, .8, .05, 6); this.sound.once('heligun', .5, L * .6);
      if (t.me) this.arms.api.hurt(this.G.foot ? 6.5 : 3.4); else if (t.d < L + 60) { fl.spot(t.x, Math.max(.2, t.y), t.z, .28, .07, 4); if (rnd() < .5) this.spray.add(t.x, Math.max(.2, t.y), t.z, 0, 1.4, 0, .15, .9, .6, .45, 0); }
    }
  }
  fall(h, dt) { // shot down: round and round, burning, until it meets the ground or a roof
    const { C } = this; if (!h.down) { h.down = h.wreck = true; h.rate = h.turn * 1.2; this.heliT = 28; this.sound.once('boom', .6, Math.hypot(h.x - this.you.x, h.z - this.you.z, h.alt) * .6, 1.2); this.arms.flash.spot(h.x, h.alt + 2.2, h.z, 3, .4, 6, 3); }
    const k = Math.min(1, dt * 1.8); h.vx -= h.vx * .45 * dt; h.vz -= h.vz * .45 * dt; h.vy -= 7.4 * dt; h.rate = clamp(h.rate + h.turn * 2.2 * dt, -5.5, 5.5); h.a = wrap(h.a + h.rate * dt); h.roll += (h.turn * .34 + .12 * Math.sin(this.t * 3) - h.roll) * k; h.pitch += (-.24 + .1 * Math.sin(this.t * 2.3) - h.pitch) * k;
    if (this.roof(h.x + h.vx * dt, h.z + h.vz * dt, 3) > h.alt + 2.5) { h.vx *= -.25; h.vz *= -.25; } else { h.x += h.vx * dt; h.z += h.vz * dt; } h.alt += h.vy * dt;
    const ex = h.x - Math.cos(h.a) * 1.1, ez = h.z - Math.sin(h.a) * 1.1; if (rnd() < dt * 45) this.spray.add(ex, h.alt + 2.6, ez, h.vx * .25, 1.6, h.vz * .25, .6, 3.2, 1.6 + rnd() * 1.4, .7, -1); if (rnd() < dt * 30) this.arms.flash.spot(ex + rnd() - .5, h.alt + 2.3 + rnd() * .6, ez + rnd() - .5, .9, .22, 3, 1.2, [1, .5, .16]);
    const floor = C.topAt(h.x, h.z); if (h.alt > floor) { h.sync(); return; }
    const sea = floor < .5 && C.inWater(h.x, h.z); h.land(floor); this.drop(h); this.arms.explode(h.x, floor + 1, h.z, 10.5, 130, sea ? null : h, h); if (!sea) return; h.dispose(this.scene); for (let i = 0; i < 16; i++) this.spray.add(h.x, .4, h.z, (rnd() - .5) * 9, 6 + rnd() * 6, (rnd() - .5) * 9, 1, 4, 1.6 + rnd(), .7, 0);
  }
  lights(dt) { // the searchlights: a beam through the rain, a pool of light where it lands, and the glare of the lamp itself
    const P = U.uSpotP.value; for (const p of P) p.w = 0; const cam = this.camera.position;
    for (const h of this.helis) {
      const u = h.mesh.userData; if (h.hp <= 0) { u.dark(); continue; } u.body.localToWorld(V.set(LAMP[0], LAMP[1], 0)); W.copy(h.light).sub(V); const l = W.length() || 1; W.divideScalar(l); if ((h.lampT = (h.lampT || 0) - dt) <= 0) { h.lampT = .1; h.lit = this.arms.sight(V.x, V.y, V.z, h.light.x, h.light.y, h.light.z); }
      h.lamp = near(h.lamp, h.lit ? 1 : 0, dt * 5); const long = l + 4; u.beam.position.copy(V); u.beam.quaternion.setFromUnitVectors(X, W); u.beam.scale.set(long, long * .072, long * .072); u.beam.material.uniforms.uLong.value = long; const near2 = clamp((420 - V.distanceTo(cam)) / 200, 0, 1); u.beam.material.uniforms.uOn.value = near2;
      P[h.slot].set(V.x, V.y, V.z, 1.05 * h.lamp); U.uSpotD.value[h.slot].copy(W); const face = Math.max(0, (cam.x - V.x) * W.x + (cam.y - V.y) * W.y + (cam.z - V.z) * W.z) / (V.distanceTo(cam) || 1), g = .5 + 1.6 * face ** 12; u.glow.position.copy(V).addScaledVector(W, .15); u.glow.scale.setScalar(1 + .7 * face ** 12 + V.distanceTo(cam) * .006); u.glow.material.color.setRGB(g * .92, g * .97, g);
    }
  }
}
