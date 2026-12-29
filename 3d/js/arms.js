// Weapons: what each does, how it looks in Cheng's hands, what it hits, and the police shooting back.
import * as THREE from 'three';
import { rand } from './city.js';
import { paint, merge } from './car.js';
import { lit, U } from './shade.js';
import { POSES, GRIP, handAt } from './human.js';

// kind: melee, gun or rocket. dmg per hit (people have 60, cars 100), every: seconds between shots, range and spread; sold: price, and
// [rounds, price] for a refill. The chainsaw isn't sold: it's hidden somewhere
export const ARMS = {
  fist: { name: 'Fists', kind: 'melee', dmg: 15, reach: 1.35, every: .42 },
  bat: { name: 'Baseball bat', kind: 'melee', dmg: 34, reach: 1.9, every: .55, price: 40 },
  parang: { name: 'Parang', kind: 'melee', dmg: 45, reach: 1.7, every: .45, price: 90 },
  chainsaw: { name: 'Chainsaw', kind: 'melee', saw: true, dmg: 32, reach: 1.9, every: .09 },
  pistol: { name: 'Pistol', kind: 'gun', hand: 'pistol', dmg: 24, every: .24, range: 70, spread: .016, price: 350, ammo: [24, 30], start: 24, snd: 'pistol', tip: [.19, .055] },
  smg: { name: 'SMG', kind: 'gun', hand: 'pistol', auto: true, dmg: 13, every: .075, range: 55, spread: .045, price: 900, ammo: [60, 60], start: 60, snd: 'smg', tip: [.27, .05] },
  shotgun: { name: 'Shotgun', kind: 'gun', hand: 'rifle', dmg: 14, pellets: 8, every: .85, range: 32, spread: .045, price: 1200, ammo: [12, 50], start: 12, snd: 'shotgun', tip: [.66, .05] },
  rifle: { name: 'Assault rifle', kind: 'gun', hand: 'rifle', auto: true, dmg: 24, every: .1, range: 120, spread: .02, price: 2400, ammo: [60, 90], start: 60, snd: 'rifle', tip: [.62, .055] },
  sniper: { name: 'Sniper rifle', kind: 'gun', hand: 'rifle', scope: true, dmg: 130, every: 1.25, range: 420, spread: .0012, price: 4500, ammo: [10, 120], start: 10, snd: 'sniper', tip: [.86, .055] },
  rocket: { name: 'Rocket launcher', kind: 'rocket', hand: 'rifle', dmg: 170, every: 1.7, range: 260, price: 9000, ammo: [2, 400], start: 2, snd: 'rocket', tip: [.62, .16] },
};
export const ORDER = Object.keys(ARMS);
const EMPTY = 'fist', wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// ------------------------------------------------------------------ models: muzzle towards +x, the hand at the origin
const K = { steel: [.045, .048, .054], dark: [.016, .017, .019], wood: [.16, .075, .030], pale: [.42, .29, .15], tan: [.17, .15, .10], green: [.055, .075, .040], chrome: [.42, .44, .47], orange: [.75, .17, .015], red: [.5, .03, .02] };
const B = (w, h, d, x, y, z, c, rz = 0) => paint(new THREE.BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, z).toNonIndexed(), c);
const T = (r0, r1, len, x, y, z, c, n = 10) => paint(new THREE.CylinderGeometry(r1, r0, len, n).rotateZ(-Math.PI / 2).translate(x, y, z).toNonIndexed(), c); // a tube along x, r0 at the back
const MODEL = {
  bat: () => [T(.013, .015, .30, .10, 0, 0, K.wood), T(.015, .033, .34, .42, 0, 0, K.pale, 12), T(.033, .026, .14, .66, 0, 0, K.pale, 12), T(.020, .020, .02, -.05, 0, 0, K.pale)],
  parang: () => [B(.14, .034, .024, .01, 0, 0, K.wood), B(.020, .05, .030, .09, 0, 0, K.steel), B(.30, .050, .005, .25, .006, 0, K.chrome), B(.16, .064, .005, .46, .012, 0, K.chrome, .06), B(.05, .040, .005, .555, .026, 0, K.chrome, .5)],
  pistol: () => [B(.200, .034, .028, .075, .058, 0, K.steel), B(.165, .020, .026, .070, .034, 0, K.dark), B(.040, .105, .028, -.008, -.012, 0, K.dark, .20), T(.007, .007, .02, .180, .058, 0, K.dark), B(.052, .006, .010, .048, .004, 0, K.dark), B(.006, .030, .010, .072, .018, 0, K.dark), B(.012, .010, .006, .165, .079, 0, K.dark), B(.010, .012, .018, -.016, .080, 0, K.dark)],
  smg: () => [B(.27, .058, .042, .085, .050, 0, K.dark), T(.009, .009, .09, .255, .050, 0, K.steel), B(.028, .19, .024, .062, -.070, 0, K.steel, .06), B(.036, .10, .028, -.030, -.020, 0, K.dark, .22), B(.16, .012, .012, -.125, .066, .016, K.steel), B(.012, .085, .034, -.205, .030, 0, K.dark), B(.040, .018, .012, .15, .088, 0, K.steel)],
  shotgun: () => [T(.012, .012, .52, .40, .062, 0, K.steel), T(.013, .013, .40, .34, .034, 0, K.dark), B(.17, .034, .040, .33, .034, 0, K.wood), B(.22, .062, .040, .045, .046, 0, K.steel), B(.30, .070, .036, -.205, .004, 0, K.wood, .16), B(.022, .100, .040, -.350, -.022, 0, K.dark, .12), B(.060, .006, .012, .010, -.004, 0, K.dark)],
  rifle: () => [B(.26, .066, .042, .050, .052, 0, K.dark), B(.20, .052, .044, .275, .056, 0, K.tan), T(.009, .009, .22, .48, .056, 0, K.steel), T(.014, .014, .05, .595, .056, 0, K.dark), B(.050, .120, .026, .118, -.036, 0, K.steel, -.12), B(.048, .090, .026, .142, -.115, 0, K.steel, -.34), B(.038, .100, .030, -.028, -.014, 0, K.dark, .24), B(.22, .040, .034, -.185, .042, 0, K.dark), B(.050, .095, .036, -.275, .022, 0, K.dark), B(.120, .014, .016, .060, .098, 0, K.dark), B(.010, .040, .010, .36, .098, 0, K.dark)],
  sniper: () => [B(.30, .056, .044, .060, .048, 0, K.green), B(.26, .044, .046, .330, .040, 0, K.green), T(.012, .010, .46, .600, .056, 0, K.steel), T(.017, .017, .07, .840, .056, 0, K.dark), T(.021, .021, .22, .070, .118, 0, K.dark, 14), T(.021, .031, .06, .205, .118, 0, K.dark, 14), T(.030, .021, .05, -.060, .118, 0, K.dark, 14), B(.016, .036, .016, .020, .088, 0, K.steel), B(.016, .036, .016, .130, .088, 0, K.steel), B(.044, .095, .028, .080, -.026, 0, K.steel), B(.034, .100, .032, -.045, -.016, 0, K.green, .28), B(.26, .070, .038, -.225, .016, 0, K.green, .10), B(.022, .105, .042, -.355, -.004, 0, K.dark), B(.20, .008, .008, .46, .008, .014, K.dark), B(.20, .008, .008, .46, .008, -.014, K.dark)],
  rocket: () => [T(.050, .050, 1.02, .06, .160, 0, K.green, 16), T(.050, .066, .10, .60, .160, 0, K.dark, 16), T(.070, .050, .10, -.49, .160, 0, K.dark, 16), B(.040, .110, .032, 0, .050, 0, K.dark, .2), B(.036, .100, .030, .26, .055, 0, K.dark), B(.10, .060, .024, .10, .228, .050, K.dark), T(.035, .004, .16, .72, .160, 0, K.red, 12)],
  chainsaw: () => [B(.30, .150, .170, .150, -.010, 0, K.orange), B(.18, .070, .150, .130, .085, 0, K.dark), B(.13, .040, .172, .225, -.070, 0, K.dark), B(.12, .030, .034, -.060, .045, 0, K.dark), B(.030, .130, .034, -.115, -.005, 0, K.dark), B(.13, .030, .034, -.055, -.060, 0, K.dark), T(.012, .012, .16, .30, .125, -.090, K.dark), B(.020, .150, .020, .220, .110, -.110, K.dark), B(.020, .020, .240, .220, .180, 0, K.dark), B(.020, .150, .020, .220, .110, .110, K.dark), B(.016, .100, .200, .325, .120, 0, K.dark, -.35), T(.034, .034, .020, .080, .010, .094, K.chrome),
    B(.50, .070, .010, .545, -.005, .020, K.chrome), T(.035, .035, .010, .795, -.005, .020, K.chrome), ...Array.from({ length: 34 }, (_, i) => { const top = i % 2, x = .31 + (i >> 1) * .0295; return B(.014, .014, .015, x, top ? .034 : -.044, .020, K.dark); }), ...[-.9, -.3, .3, .9].map(a => B(.014, .014, .015, .800 + Math.cos(a) * .038, -.005 + Math.sin(a) * .038, .020, K.dark))],
};
let mat = null; const geos = {};
export function armModel(id) {
  mat = mat || lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .55, envMapIntensity: 1.3 }), null, .5);
  geos[id] = geos[id] || merge(MODEL[id]()); return new THREE.Mesh(geos[id], mat);
}

// ------------------------------------------------------------------ tracers, flashes and explosions
class Flashes {
  constructor(scene) {
    this.n = 28; this.list = []; const g = new THREE.BufferGeometry(); this.p = new THREE.BufferAttribute(new Float32Array(this.n * 6), 3); this.c = new THREE.BufferAttribute(new Float32Array(this.n * 6), 3); g.setAttribute('position', this.p); g.setAttribute('color', this.c);
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false };
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, ...add })); this.lines.frustumCulled = false; this.lines.renderOrder = 8; scene.add(this.lines);
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const q = cv.getContext('2d'), r = q.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.25, 'rgba(255,210,140,.8)'); r.addColorStop(1, 'rgba(0,0,0,0)'); q.fillStyle = r; q.fillRect(0, 0, 64, 64); this.tex = new THREE.CanvasTexture(cv);
    this.pool = Array.from({ length: 24 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, ...add })); s.visible = false; s.renderOrder = 8; scene.add(s); return s; }); this.k = 0; this.light = 0; this.at = new THREE.Vector3();
  }
  line(ax, ay, az, bx, by, bz) { if (this.list.length >= this.n) this.list.shift(); this.list.push({ v: [ax, ay, az, bx, by, bz], t: .07 }); }
  spot(x, y, z, size, secs, glow = 3, grow = 0, col = [1, .75, .4]) { const s = this.pool[this.k = (this.k + 1) % this.pool.length]; s.position.set(x, y, z); s.visible = true; s.userData = { t: secs, T: secs, size, grow, glow, col }; if (size > .3) { this.light = Math.max(this.light, size > 2 ? 9 : 2.2); this.at.set(x, y + .4, z); } }
  update(dt) {
    for (const o of this.list) o.t -= dt; this.list = this.list.filter(o => o.t > 0); this.p.array.fill(0);
    this.list.forEach((o, i) => { this.p.array.set(o.v, i * 6); const k = o.t / .07; this.c.array.set([.6 * k, .4 * k, .2 * k, 4 * k, 2.8 * k, 1.5 * k], i * 6); }); this.p.needsUpdate = this.c.needsUpdate = true; this.lines.visible = this.list.length > 0;
    for (const s of this.pool) if (s.visible) { const u = s.userData; if ((u.t -= dt) <= 0) { s.visible = false; continue; } const k = u.t / u.T; s.scale.setScalar(u.size + u.grow * (1 - k)); s.material.color.setRGB(u.col[0] * u.glow * k, u.col[1] * u.glow * k, u.col[2] * u.glow * k); }
    this.light *= Math.exp(-dt * (this.light > 3 ? 4 : 18));
    if (this.light > .05) { U.uPL.value[3].set(this.at.x, this.at.y, this.at.z, 1 / 900); U.uPC.value[3].setRGB(this.light, this.light * .6, this.light * .25); } // borrows the last police light for a moment
  }
}

// ------------------------------------------------------------------ using them
export class Arms {
  // o: C, scene, G, people, traffic, police, gangs, walker, spray, sound, hud, camera; api: cars(), player(), crime(n, why), hurt(n), park(car), hitStory(car, dmg)
  constructor(o) {
    Object.assign(this, o, { cool: 0, swing: 1, saw: 0, hot: 0, flash: new Flashes(o.scene), rockets: [], due: [], held: null, shown: '', kick: 0 });
    const G = this.G; G.arms = G.arms || {}; if (!G.arm || !ARMS[G.arm] || (G.arm !== EMPTY && G.arms[G.arm] === undefined)) G.arm = EMPTY;
  }
  get now() { return ARMS[this.G.arm]; }
  has(id) { return id === EMPTY || this.G.arms[id] !== undefined; }
  owned() { return ORDER.filter(id => this.has(id)); }
  give(id, rounds = ARMS[id].start || 0) { this.G.arms[id] = (this.G.arms[id] || 0) + rounds; }
  select(id) { if (!this.has(id) || id === this.G.arm) return; this.G.arm = id; this.cool = .25; this.swing = 1; this.sound.once('click', .16); if (this.api.equipped) this.api.equipped(id); }
  cycle(d) { const L = this.owned(); this.select(L[(L.indexOf(this.G.arm) + d + L.length) % L.length]); }

  // what you'd hit in this direction: the person or car nearest the line. slack: how far off the line still counts (radians)
  // Aiming (tilt: how far up), a helicopter counts only where you point; from the hip it counts like anything else
  target(x, z, yaw, range, slack, tilt = null, y0 = 1.36) {
    let best = null; const hx = Math.cos(yaw), hz = Math.sin(yaw), mine = this.api.player();
    const see = (o, r, bonus, y) => {
      const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz); if (d > range || d < .3) return;
      const off = Math.max(0, Math.abs(wrap(Math.atan2(dz, dx) - yaw)) - Math.atan2(r, d)); if (off > slack) return;
      const score = off * 60 + d * .35 - bonus; if (best && score >= best.score) return;
      if (o.heli ? tilt !== null && Math.abs(Math.atan2(y - y0, d) - tilt) > slack + 2 / d || !this.sight(x, y0, z, o.x, y, o.z) : tilt > .2 || this.C.ray(x, z, dx / d, dz / d, d) < d - 2.4) return; best = { o, d, score, y, r };
    };
    for (const p of this.people.list) if (!p.out && p.state !== 'down') see(p, .4, 0, 1.15);
    for (const c of this.api.cars()) if (c !== mine && c.hp > 0) { const foe = c.gang || (c.type === 'police' && this.G.heat > 0) || (c.tank && this.now.kind === 'rocket'); if (c.heli) { if (this.now.kind !== 'melee') see(c, 1.6, 10, c.alt + 1.7); } else see(c, 1.1, foe ? 25 : -14, c.tank ? 1.3 : .8); }
    return best;
  }
  // metres along the ground (ux, uz) to the first wall or roof a line that starts y up and climbs by rise a metre meets, or max
  wall(x, y, z, ux, uz, rise, max) {
    const C = this.C; let s = y > 8 ? 0 : C.ray(x, z, ux, uz, max); if (s >= max) return max; // from up high it may meet a roof before any wall
    if (y <= 8 && y + rise * s < Math.max(3, C.topAt(x + ux * (s + .4), z + uz * (s + .4)))) return s;
    for (s += .4; s < max; s += 1.5) if (y + rise * s < C.topAt(x + ux * s, z + uz * s)) return s; return max;
  }
  sight(x, y, z, tx, ty, tz) { const d = Math.hypot(tx - x, tz - z); return d < .5 || this.wall(x, y, z, (tx - x) / d, (tz - z) / d, (ty - y) / d, d) >= d; } // nothing stands between?
  // a straight shot: the first thing it meets. Returns { d, p, car }. foe: whose shot it is if not yours: it can hit you (me) and the car you're in, and misses people passing by
  trace(x, y, z, dx, dy, dz, range, foe) {
    const flat = Math.hypot(dx, dz) || 1e-6, ux = dx / flat, uz = dz / flat, rise = dy / flat; let far = this.wall(x, y, z, ux, uz, rise, range * flat), hit = { d: far };
    if (rise < -1e-4) { const g = (y - .05) / -rise; if (g < far) hit = { d: far = g, ground: true }; }
    for (const p of foe ? [] : this.people.list) { if (p.out || Math.abs(p.x - x) > range || Math.abs(p.z - z) > range) continue; const rx = p.x - x, rz = p.z - z, t = rx * ux + rz * uz; if (t < .1 || t > far || Math.abs(rx * uz - rz * ux) > .34) continue; const h = y + rise * t; if (h < 0 || h > (p.fall > .5 ? .6 : 1.85)) continue; far = t; hit = { d: t, p }; }
    const mine = this.api.player(), w = this.walker; if (foe && this.G.foot && !this.G.inside) { const rx = w.x - x, rz = w.z - z, t = rx * ux + rz * uz, h = y + rise * t - w.y; if (t > .1 && t < far && Math.abs(rx * uz - rz * ux) < .34 && h > 0 && h < (w.fall > .5 ? .6 : 1.85)) { far = t; hit = { d: t, me: true }; } }
    for (const c of this.api.cars()) {
      if (c === foe || (c === mine && !this.G.foot && !foe)) continue; const rx = c.x - x, rz = c.z - z; if (Math.abs(rx) > range + 4 || Math.abs(rz) > range + 4) continue;
      const ca = Math.cos(c.a), sa = Math.sin(c.a), ox = -(rx * ca + rz * sa), oz = rx * sa - rz * ca, vx = ux * ca + uz * sa, vz = -ux * sa + uz * ca, [hl, hw] = c.spec.box || [2.3, .95]; let t0 = .1, t1 = far;
      for (const [o, v, h] of [[ox, vx, hl], [oz, vz, hw]]) { if (Math.abs(v) < 1e-6) { if (Math.abs(o) > h) t1 = -1; continue; } const a = (-h - o) / v, b = (h - o) / v; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
      const base = c.alt > 2 ? c.alt : c.y || 0, top = c.spec.tall || 1.5; if (Math.abs(rise) > 1e-6) { const a = (base - y) / rise, b = (base + top - y) / rise; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); } else if (y < base || y > base + top) continue; // and in height
      if (t0 > t1 || t0 >= far) continue; far = t0; hit = { d: t0, car: c, me: c === mine && !this.G.foot };
    }
    return { ...hit, x: x + ux * hit.d, y: y + rise * hit.d, z: z + uz * hit.d, ux, uz };
  }
  strike(h, dmg) { // whatever a shot or a swing met
    if (h.p) { const down = this.people.hurt(h.p, dmg, h.ux * 3, h.uz * 3); this.api.crime(down ? 2 : 1, down ? 'You put someone in hospital.' : 'You attacked someone.'); }
    else if (h.car) this.hurtCar(h.car, dmg, h);
  }
  // how: blast, jet (its cannon) or neither. foe: not your doing, so nobody blames you
  hurtCar(car, dmg, h, how, foe) {
    if (car.wreck) return;
    if (car.tank || car.heli) { // armour: bullets do nothing to a tank
      if (foe || car.hp <= 0) return; car.hp -= dmg * .42 * (car.tank ? how === 'blast' ? .37 : how ? .25 : 0 : how ? 1 : .40); if (h) this.flash.spot(h.x, h.y, h.z, .28, .09, 5); this.api.crime(2, 'You shot at the army.');
      if (car.hp <= 0 && car.tank) { car.wreck = true; this.due.push({ t: .15, x: car.x, z: car.z, y: 1.2, r: 10.5, dmg: 130, car, foe: true }); } return;
    }
    car.hp -= dmg * .42; this.api.hitStory(car, dmg * .5);
    if (h) this.flash.spot(h.x, h.y, h.z, .28, .09, 5);
    if (foe) ; else if (car.type === 'police') this.api.crime(2, 'You attacked the police.'); else if (!car.gang && car !== this.api.player()) this.api.crime(1, "You're wrecking someone's car.");
    const t = this.traffic.list.find(o => o.car === car);
    if (t) { if (car.hp < 55 && !t.police && car.spec.seats !== 1) { this.traffic.take(car); car.rolling = true; this.api.park(car); this.people.driverOut(car, 'Siao ah?!'); } else t.vmax = Math.max(t.vmax, 24); }
    if (car.hp <= 0) { car.wreck = true; this.due.push({ t: .15, x: car.x, z: car.z, y: .7, r: 7.5, dmg: 130, car, foe }); }
  }
  explode(x, y, z, r, dmg, car, foe, met) { // car: what blew up. foe: not your doing. met: the car a rocket hit
    const f = this.flash, g = foe ? Math.min(1, Math.max(.22, Math.hypot(this.camera.position.x - x, this.camera.position.z - z) / 20)) : 1; f.spot(x, y + .6, z, r * .5, .5, 7 * g, r * 1.1); f.spot(x, y + 1.6, z, r * .4, .8, 3.2 * g, r * .9, [1, .45, .15]); // g: a shell beside you doesn't turn the whole screen white
    for (let i = 0; i < 14; i++) { const a = rand() * 6.28, v = rand() * 5; this.spray.add(x + Math.cos(a) * r * .15, y + .5 + rand(), z + Math.sin(a) * r * .15, Math.cos(a) * v, 1.5 + rand() * 3, Math.sin(a) * v, 1.1, 2.6 + rand() * 2, 1.4 + rand() * 1.4, .75, 1.2); }
    const me = this.G.foot ? this.walker : this.api.player(), up = (h, lo = 0) => Math.max(0, Math.abs(y - lo - h) - h - .3), dm = Math.hypot(me.x - x, me.z - z, up(.9, this.G.foot ? me.y : me.alt || 0)), k = (d, R) => Math.max(0, 1 - d / R); this.sound.once('boom', .85, dm); this.shake = Math.max(this.shake || 0, k(dm, 45) * .5);
    this.people.scare(x, z, 70);
    for (const p of this.people.list) { const d = Math.hypot(p.x - x, p.z - z, up(.9)); if (d < r && !p.out) this.people.hurt(p, 200 * k(d, r) + 20, (p.x - x) / (d || 1) * 7, (p.z - z) / (d || 1) * 7); }
    for (const c of this.api.cars()) { const d = c === met ? 0 : Math.hypot(c.x - x, c.z - z, up((c.spec.tall || 1.5) / 2, c.alt || 0)); if (c === car || d > r + 1.5) continue; const q = c.tank ? Math.min(.68, k(d, r + 1.5)) : k(d, r + 1.5); if (c.tank || c.heli) { this.hurtCar(c, dmg * q * 2.4, null, 'blast', foe); continue; } c.vx += (c.x - x) / (d || 1) * 8 * q; c.vz += (c.z - z) / (d || 1) * 8 * q; if (c === this.api.player() && !this.G.foot) c.hp -= dmg * q * .55; else this.hurtCar(c, dmg * q * 2.4 * (foe && this.police.list.some(o => o.car === c) ? .2 : 1), null, 'blast', foe); } // the army doesn't blow up its own
    if (this.G.foot && dm < r) { this.api.hurt(75 * k(dm, r)); this.walker.knock((me.x - x) / (dm || 1) * 6, (me.z - z) / (dm || 1) * 6, 1.6); }
    if (car) { // a burnt-out shell stays behind
      this.api.wreck(car); car.vx = car.vz = 0;
    }
  }

  // trig: the trigger is held; press: it went down this frame. aim: aiming. yaw, pitch: where the camera looks
  update(dt, { trig, press, aim, yaw, pitch }) {
    const G = this.G, w = this.walker, foot = G.foot, A = this.now, driving = !foot; this.cool -= dt; this.kick *= Math.exp(-dt * 9); this.hot = G.heat > 0 ? Math.max(0, this.hot - dt) : 0; this.shake = (this.shake || 0) * Math.exp(-dt * 4);
    let ready = foot && w.down <= 0 && w.fall === 0 && !w.chute && !G.inside /* no weapons indoors */; const oneHand = A.hand === 'pistol';
    this.aiming = ready && aim && A.kind !== 'melee'; this.scoped = this.aiming && !!A.scope;
    // the way Cheng holds it
    const raised = this.aiming || (ready && A.kind !== 'melee' && this.cool > -.7 && this.fired); if (!raised) this.fired = false;
    if (ready) { w.face = this.aiming || raised ? yaw : null; w.pose = A.saw ? POSES.carry : A.kind === 'melee' ? (this.swing < 1 ? POSES.swing + Math.min(.98, this.swing) : G.arm === EMPTY ? 0 : POSES.hold) : oneHand ? (raised ? POSES.pistol : POSES.hold) : raised ? POSES.rifle : POSES.carry; }
    else if (foot) { w.face = null; w.pose = w.chute ? POSES.chute : G.dance ? POSES.dance : 0; }
    if (this.swing < 1) this.swing = Math.min(1, this.swing + dt / (A.every * .62));
    // the chainsaw idles, and revs while you use it
    const sawing = ready && A.saw && trig; this.saw += ((sawing ? 1 : 0) - this.saw) * Math.min(1, dt * 7); this.sound.hum('saw', foot && A.saw && !G.busy ? .05 + .10 * this.saw : 0, .75 + .85 * this.saw, 1600 + 2600 * this.saw);
    if (ready && !G.busy && this.cool <= 0 && (press || (trig && (A.auto || A.saw || A.kind === 'melee')))) {
      if (A.kind === 'melee') this.melee(A, yaw, aim); else if (G.arms[G.arm] > 0) this.shoot(A, w.x, w.y + 1.36, w.z, yaw, pitch, aim); else if (press) { this.sound.once('click', .3); this.hud.feed('Out of ammo. The arms dealer sells more.'); this.cool = .3; }
    } else if (driving && !G.busy && !this.api.player().jet && this.cool <= 0 && (press || (trig && A.auto)) && A.hand === 'pistol') { // one-handed, out of the window
      const c = this.api.player(); if (G.arms[G.arm] > 0) this.shoot(A, c.x, 1.15, c.z, yaw, 0, false, 1.25); else if (press) this.sound.once('click', .3);
    }
    if (driving && this.api.player().jet && this.api.player().hp > 0 && trig && !G.busy && this.cool <= 0) this.cannon(this.api.player());
    this.model(dt);
    // rockets in the air
    for (const r of this.rockets) {
      const n = 4; for (let i = 0; i < n && !r.gone; i++) { const s = r.v * dt / n, h = this.trace(r.x, r.y, r.z, r.dx, r.dy, r.dz, s + .3, r.foe); if (h.d < s * Math.hypot(r.dx, r.dz) || h.p || h.car || h.me || (r.far -= s) < 0) { r.gone = true; this.explode(h.x, Math.max(.2, h.y), h.z, r.r || 9, r.dmg || 170, null, r.foe, h.car); if (!r.foe) this.api.crime(3, 'Explosion reported.'); break; } r.x += r.dx * s; r.y += r.dy * s; r.z += r.dz * s; }
      r.m.position.set(r.x, r.y, r.z); r.puff = (r.puff || 0) + dt * 40; while (r.puff > 1) { r.puff--; this.spray.add(r.x, r.y, r.z, 0, .3, 0, .22, 1.1, .9, .5, 1.1); } this.flash.spot(r.x - r.dx * .5, r.y, r.z - r.dz * .5, .7, .04, 4); if (r.gone) this.scene.remove(r.m);
    }
    this.rockets = this.rockets.filter(r => !r.gone);
    for (const e of this.due) if ((e.t -= dt) <= 0) this.explode(e.car ? e.car.x : e.x, e.y, e.car ? e.car.z : e.z, e.r, e.dmg, e.car, e.foe); this.due = this.due.filter(e => e.t > 0);
    this.shootBack(dt); this.flash.update(dt);
  }
  cannon(p) { // the jet's gun: straight ahead, down to the first roof or the ground
    this.cool = .07; this.hot = 60; const cp = Math.cos(p.pitch), dx = Math.cos(p.a) * cp, dy = Math.sin(p.pitch), dz = Math.sin(p.a) * cp, x = p.x + dx * 7.5, y = p.alt + 1.8 + dy * 7.5, z = p.z + dz * 7.5; let s = 4, hx = 0, hy = 0, hz = 0, hit = false, air = null; const flying = this.api.cars().filter(c => c.heli && c.alt > 2);
    for (; s < 1100 && !hit; s += 5) { hx = x + dx * s; hy = y + dy * s; hz = z + dz * s; air = flying.find(c => Math.hypot(c.x - hx, c.alt + 1.7 - hy, c.z - hz) < 3.4); hit = !!air || hy < .3 || this.C.topAt(hx, hz) > hy || (hy < 3.4 && this.api.cars().some(c => c !== p && Math.hypot(c.x - hx, c.z - hz) < 2.8)); }
    this.flash.line(x, y, z, hx, hy, hz); this.flash.spot(x, y, z, .9, .05, 6); this.sound.once('cannon', .3); if (!hit) return;
    this.flash.spot(hx, Math.max(.4, hy), hz, 1.6, .12, 6, 6); this.people.scare(hx, hz, 45); if (air) this.hurtCar(air, 60, null, 'jet'); if (hy > 5) return;
    for (const c of this.api.cars()) if (c !== p && Math.hypot(c.x - hx, c.z - hz) < 3.6) this.hurtCar(c, 60, null, 'jet'); for (const q of this.people.list) if (!q.out && q.state !== 'down' && Math.hypot(q.x - hx, q.z - hz) < 2.4) this.strike({ p: q, ux: dx, uz: dz }, 60);
    this.api.crime(3, 'A stolen jet opened fire!');
  }
  melee(A, yaw, aim) {
    const w = this.walker, t = this.target(w.x, w.z, w.speed > 1 && !aim ? w.a : yaw, A.reach + 1.2, 1.1); this.cool = A.every;
    if (t) w.a = Math.atan2(t.o.z - w.z, t.o.x - w.x); if (!A.saw) { this.swing = 0; this.sound.once('whoosh', .16); }
    const near = []; const ux = Math.cos(w.a), uz = Math.sin(w.a);
    for (const p of this.people.list) { const dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz); if (!p.out && p.state !== 'down' && d < A.reach && (dx * ux + dz * uz) / (d || 1) > .45) near.push([d, { p, ux, uz, x: p.x, y: 1.1, z: p.z }]); }
    if (!near.length) { const h = this.trace(w.x, .9, w.z, ux, 0, uz, A.reach); if (h.car) near.push([h.d, h]); else if (A.saw && h.d < A.reach - .05) this.flash.spot(h.x, 1, h.z, .22, .08, 5); }
    if (!near.length) return; near.sort((a, b) => a[0] - b[0]); const h = near[0][1]; this.strike(h, A.dmg); if (!A.saw) this.sound.once('thud', .3); else if (h.car) this.flash.spot(h.x + (rand() - .5) * .3, .9 + rand() * .3, h.z + (rand() - .5) * .3, .3, .08, 6);
  }
  shoot(A, x, y, z, yaw, pitch, aim, slack) {
    const G = this.G, foot = G.foot; this.cool = A.every; this.fired = true; this.kick = 1; G.arms[G.arm]--; this.hot = 60;
    const t = this.scoped ? null : this.target(x, z, yaw, A.range, slack ?? (aim ? .045 : this.touch ? .5 : .26), aim ? pitch : null, y); let a = yaw, p = pitch;
    if (t) { const lead = t.o.heli && A.kind === 'rocket' ? t.d / 62 : 0; a = Math.atan2(t.o.z + t.o.vz * lead - z, t.o.x + t.o.vx * lead - x); p = Math.atan2(t.y - y + (t.o.heli ? t.o.vy * lead : (t.o.y || 0) * .5), t.d); if (foot) this.walker.a = a; } else if (!aim) p = 0;
    const m = foot ? this.muzzle(a) : [x + Math.cos(a) * 1.4, y, z + Math.sin(a) * 1.4]; this.sound.once(A.snd, A.kind === 'rocket' ? .4 : .5); this.flash.spot(...m, A.kind === 'gun' ? .55 : .8, .05, 6);
    if (A.kind === 'rocket') { const c = Math.cos(p), r = { x: m[0], y: m[1], z: m[2], dx: Math.cos(a) * c, dy: Math.sin(p), dz: Math.sin(a) * c, v: 62, far: A.range, m: armRocket() }; r.m.rotation.set(0, -a, p, 'YXZ'); this.scene.add(r.m); this.rockets.push(r); }
    else for (let i = 0; i < (A.pellets || 1); i++) {
      const s = A.spread * (aim ? .55 : 1), b = a + (rand() + rand() - 1) * s, q = p + (rand() + rand() - 1) * s, h = this.trace(x, y, z, Math.cos(b) * Math.cos(q), Math.sin(q), Math.sin(b) * Math.cos(q), A.range); this.flash.line(...m, h.x, h.y, h.z);
      if (h.p || h.car) this.strike(h, A.dmg); else if (h.d < A.range - 1) { this.flash.spot(h.x, Math.max(.2, h.y), h.z, .2, .07, 4); if (i < 2) this.spray.add(h.x, Math.max(.2, h.y), h.z, 0, .5, 0, .15, .7, .5, .35, 0); }
    }
    const f = foot ? this.walker : this.api.player(); this.people.scare(f.x, f.z, A.range > 100 ? 80 : 60);
    if (this.traffic.list.some(o => o.police && Math.hypot(o.car.x - f.x, o.car.z - f.z) < 150)) this.api.crime(2, 'Gunshots reported.'); else if (rand() < .12) this.api.crime(1, 'Someone called the police about gunshots.');
  }
  muzzle(a) { const w = this.walker, A = this.now, h = handAt(...GRIP[A.hand || 'pistol'].slice(0, 2), 1, GRIP[A.hand || 'pistol'][2]), c = Math.cos(a), s = Math.sin(a), x = h[0] + A.tip[0]; return [w.x + c * x - s * h[2], w.y + h[1] + A.tip[1], w.z + s * x + c * h[2]]; }
  // active police with a clear line shoot at someone who has been using a gun; a moving target is hard to hit
  shootBack(dt) {
    const G = this.G; if (this.hot <= 0 || G.heat < 2 || G.busy) return; const foot = G.foot, me = foot ? this.walker : this.api.player(); if (me.alt > 8) return;
    for (const c of this.police.list) {
      if (c.tank || !c.active || c.car.hp <= 0 || (c.gun = (c.gun ?? 1.2) - dt) > 0) continue; const dx = me.x - c.car.x, dz = me.z - c.car.z, d = Math.hypot(dx, dz); if (d > 42 || d < 2) continue;
      c.gun = .7 + rand() * 1.1; if (this.C.ray(c.car.x, c.car.z, dx / d, dz / d, d) < d - .5) continue; const sure = rand() < (foot ? (me.speed > 3 ? .22 : .42) : .4), o = sure ? 0 : (rand() < .5 ? 1 : -1) * (.8 + rand() * 1.6);
      this.flash.line(c.car.x, 1.35, c.car.z, me.x - dz / d * o + dx / d * (sure ? 0 : 6), 1.1, me.z + dx / d * o + dz / d * (sure ? 0 : 6)); this.flash.spot(c.car.x + dx / d * 1.4, 1.35, c.car.z + dz / d * 1.4, .5, .05, 6); this.sound.once('pistol', .3, d); if (sure) this.api.hurt(foot ? 7 : 4);
    }
  }
  // the weapon in Cheng's hand
  model(dt) {
    const G = this.G, w = this.walker, id = G.arm;
    if (this.shown !== id) { if (this.held) w.g.body.remove(this.held); this.held = id === EMPTY ? null : armModel(id); if (this.held) w.g.body.add(this.held); this.shown = id; }
    const m = this.held; if (!m) return; m.visible = G.foot && !w.chute && !this.scoped && !G.inside; const P = Math.floor(w.pose), q = w.pose - P, j = this.kick * .05;
    if (this.now.kind === 'melee' && !this.now.saw) { const [s, e, a] = P === POSES.swing ? GRIP.swing(q) : GRIP.hold; m.position.set(...handAt(s, e, 1, a)); m.rotation.set(0, a * .8, s + e + 1.05 - Math.PI / 2); return; }
    const g = P === POSES.pistol ? 'pistol' : P === POSES.rifle ? 'rifle' : P === POSES.hold ? 'hold' : 'carry', [s, e, a] = GRIP[g], h = handAt(s, e, 1, a); m.position.set(h[0] - j, h[1] + (this.now.saw ? .02 : 0), h[2]);
    if (this.now.saw) { const v = .003 + .006 * this.saw, k = this.saw; m.position.x += (rand() - .5) * v + k * .10; m.position.y += (rand() - .5) * v + k * .10; m.rotation.set(0, .16, -.10 + k * .20 + (rand() - .5) * v * 2); }
    else m.rotation.set(0, 0, P === POSES.hold ? .9 : g === 'carry' ? -.42 : (this.aiming ? this.pitch || 0 : 0) + j);
    if (g === 'carry' && !this.now.saw) m.rotation.y = .35;
  }
}
let rocketGeo = null;
export function armRocket() { rocketGeo = rocketGeo || merge([T(.035, .035, .34, 0, 0, 0, K.green, 10), T(.035, .004, .16, .25, 0, 0, K.red, 10), B(.08, .16, .006, -.15, 0, 0, K.dark), B(.08, .006, .16, -.15, 0, 0, K.dark)]); armModel('pistol'); return new THREE.Mesh(rocketGeo, mat); }

// ------------------------------------------------------------------ the chainsaw, left in front of one of Firefly Park's trees (a different tree for each player)
export class HiddenSaw {
  constructor({ C, scene, G, net, found }) {
    const T = C.fireflyTrees; if (!T.length || G.arms.chainsaw !== undefined) return;
    if (!(Number.isInteger(G.sawTree) && T[G.sawTree])) G.sawTree = Math.floor(Math.random() * T.length);
    const [x, z] = T[G.sawTree], q = net.nearest(x, z, 60), a = q ? Math.atan2(q.z - z, q.x - x) : 0; // the side facing the nearest path
    Object.assign(this, { G, scene, found, t: 0, x: x + Math.cos(a) * .85, z: z + Math.sin(a) * .85 });
    this.m = armModel('chainsaw'); this.m.position.set(this.x, .16, this.z); this.m.rotation.set(0, -a + 1.9, .06, 'YXZ'); scene.add(this.m);
  }
  update(dt, w, flash) {
    if (!this.m) return; const d = Math.hypot(w.x - this.x, w.z - this.z); this.m.visible = d < 120;
    if (d < 18 && (this.t -= dt) < 0) { this.t = 2.6; flash.spot(this.x, .32, this.z, .16, .35, 2.2, .1, [.8, .9, 1]); } // a glint off the bar
    if (d < 1.15 && this.G.foot && w.down <= 0) { this.scene.remove(this.m); this.m = null; this.found(); }
  }
}
