'use strict';
// Entities: cars (player, traffic, police), pedestrians, people drawing.
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], ANG = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
const rnd = (a, b) => a + Math.random() * (b - a);
const rpick = a => a[Math.floor(Math.random() * a.length)];
const wrapA = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const circ = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
const SAYS = ['Walao!', 'Aiyo!', 'Oi!', 'Siao ah?!', 'Wah lau eh!', 'Eh, watch it!', 'Alamak!'];

const CAR_SPECS = {
  civ: { len: 40, wid: 19, max: 400, acc: 330, grip: 7, you: { accel: 40, top: 58, brake: 48, lat: 34, lock: .8 }, colors: ['#c9ccd4', '#2d3b55', '#8a1f2b', '#e7e3da', '#3a3f45', '#5b6e4a', '#b0874a'] },
  taxi: { len: 40, wid: 19, max: 380, acc: 320, grip: 7, you: { accel: 39, top: 55, brake: 48, lat: 34, lock: .8 }, colors: ['#1f6fd1', '#f2c230', '#e3e3e3'] },
  sport: { len: 44, wid: 20, max: 580, acc: 460, grip: 8, you: { accel: 54, top: 80, brake: 55, lat: 40, lock: .8 }, colors: ['#d22d2d', '#f2f2f2', '#1d1d22', '#f5c400'] },
  police: { len: 42, wid: 20, max: 540, acc: 480, grip: 8.5, you: { accel: 54, top: 74, brake: 55, lat: 40, lock: .8 }, colors: ['#f4f6f8'] },
  van: { len: 50, wid: 22, max: 330, acc: 250, grip: 6, you: { accel: 30, top: 48, brake: 40, lat: 28, lock: .75 }, colors: ['#e9e6df', '#d24b3c', '#3f6fb0'] }
};

class Car {
  constructor(x, y, a, type = 'civ') {
    Object.assign(this, { x, y, a, vx: 0, vy: 0, type, hp: 100, sp: 0, dir: 0, mode: 'parked', steer: 0, throttle: 0, hand: false,
      wreck: false, stuck: 0, rev: 0, blockT: 0, siren: false, owner: null }, CAR_SPECS[type]);
    this.color = rpick(this.colors);
    this.cruise = rnd(100, 135);
  }
  get speed() { return Math.hypot(this.vx, this.vy); }
  get fwd() { return this.vx * Math.cos(this.a) + this.vy * Math.sin(this.a); }
  // local-space overlap with a circle (people, markers)
  touches(x, y, r) {
    const dx = x - this.x, dy = y - this.y, c = Math.cos(this.a), s = Math.sin(this.a);
    return Math.abs(dx * c + dy * s) < this.len / 2 + r && Math.abs(-dx * s + dy * c) < this.wid / 2 + r;
  }
  circles() {
    const c = Math.cos(this.a) * this.len * .27, s = Math.sin(this.a) * this.len * .27;
    return [[this.x + c, this.y + s], [this.x - c, this.y - s]];
  }
  // arcade physics with drift: velocity is split along / across the car in the old frame
  physics(dt, wet) {
    const ca = Math.cos(this.a), sa = Math.sin(this.a);
    let f = this.vx * ca + this.vy * sa, l = -this.vx * sa + this.vy * ca;
    const th = this.wreck ? 0 : this.throttle;
    if (this === G.car) { // yours: js/handling.js, in metres
      this.throttle = Math.max(0, th); this.brake = Math.max(0, -th);
      [f, l] = Handling.step(this, this.hp < 30 ? { ...this.you, top: this.you.top * .6 } : this.you, f / PX, l / PX, dt, wet ? .82 : 1, false);
      this.throttle = th; f *= PX; l *= PX; this.slip = l; this.a = wrapA(this.a);
      this.vx = f * Math.cos(this.a) - l * Math.sin(this.a); this.vy = f * Math.sin(this.a) + l * Math.cos(this.a);
      return this.move(dt);
    }
    if (th > 0) f += this.acc * th * dt * (f < 0 ? 2.2 : 1);
    else if (th < 0) f += f > 15 ? this.acc * 1.9 * th * dt : this.acc * .55 * th * dt;
    f = clamp(f, -this.max * .35, this.max * (this.hp < 30 ? .6 : 1));
    f -= f * (th === 0 ? .9 : .28) * dt;
    if (this.hand) f -= Math.sign(f) * Math.min(Math.abs(f), 300 * dt);
    const grip = (this.hand ? 1.4 : this.grip) * (wet ? .62 : 1);
    l -= l * Math.min(1, grip * dt);
    const turn = this.steer * 2.7 * clamp(Math.abs(f) / 150, 0, 1) * (f < 0 ? -1 : 1) * (this.hand ? 1.4 : 1);
    this.a = wrapA(this.a + turn * dt);
    this.vx = f * ca - l * sa; this.vy = f * sa + l * ca;
    return this.move(dt);
  }
  move(dt) {
    this.x += this.vx * dt; this.y += this.vy * dt;
    let impact = 0;
    for (const [cx, cy] of this.circles()) {
      const p = W.collide(cx, cy, this.wid / 2 + 2);
      if (!p) continue;
      const m = Math.hypot(p.x, p.y) || 1, nx = p.x / m, ny = p.y / m;
      this.x += p.x; this.y += p.y;
      const vn = this.vx * nx + this.vy * ny;
      if (vn < 0) { this.vx -= 1.35 * vn * nx; this.vy -= 1.35 * vn * ny; impact = Math.max(impact, -vn); if (this === G.car) this.w = (this.w || 0) + clamp(-vn / PX * ((cx - this.x) * ny - (cy - this.y) * nx) / PX * .5, -1.2, 1.2); } // a wall turns the nose along it
    }
    if (impact > 110 && !this.gang) this.damage((impact - 110) * .09); // story cars only give way to you (game.js)
    return impact;
  }
  damage(n) {
    if (this.wreck) return;
    this.hp -= n;
    if (this.hp <= 0) { this.hp = 0; this.wreck = true; this.siren = false; }
  }
  // traffic: follows the real road graph in its lane (Singapore drives on the left), slowing for turns and dead ends.
  // ei, dir, s: edge, direction (+1 a to b) and distance along it; off: px left of the centreline; gx, gy: glide across junctions
  lane(dt, blocked) {
    let e = W.edges[this.ei];
    if (!this.next) this.next = pickNext(this);
    let vt = SPEED[e.k] * PX * this.cruise / 118;
    const rem = e.len - this.s;
    if (this.next && rem < 28 * PX) {
      const turn = Math.abs(wrapA(startHeading(this.next.e, this.next.d) - endHeading(this.ei, this.dir)));
      if (turn > .5) vt = Math.min(vt, (5 + 7 * (1 - turn / Math.PI)) * PX + rem * .35);
    }
    if (!this.next) vt = Math.min(vt, Math.max(0, rem - 4 * PX) * .5 + 8);
    if (blocked) vt = 0;
    const was = this.sp;
    this.sp = Math.max(0, this.sp + clamp(vt - this.sp, -320 * dt, 110 * dt));
    this.brk = this.sp < was - .2 || this.sp < 5;
    this.s += this.sp * dt;
    if (!this.next && e.len - this.s < 4 * PX) { // dead end: turn round on a two-way road; on a one-way one, wait until nobody is looking
      this.sp = 0;
      if (e.o) { if (Math.hypot(this.x - G.cam.x, this.y - G.cam.y) > 900) this.gone = true; this.s = Math.min(this.s, e.len - 3.9 * PX); }
      else {
        const was = W.pose(this.ei, this.s, this.dir, this.off);
        this.dir = -this.dir; this.s = e.len - this.s; this.next = null;
        const now = W.pose(this.ei, this.s, this.dir, this.off); this.gx += was.x - now.x; this.gy += was.y - now.y;
      }
    }
    while (this.s >= e.len && (this.next || (this.next = pickNext(this)))) {
      const prev = W.pose(this.ei, e.len, this.dir, this.off);
      this.s -= e.len; this.ei = this.next.e; this.dir = this.next.d; e = W.edges[this.ei]; this.off = W.laneOff(e, this.pref); this.next = null;
      const now = W.pose(this.ei, 0, this.dir, this.off);
      this.gx += prev.x - now.x; this.gy += prev.y - now.y;
    }
    const p = W.pose(this.ei, this.s, this.dir, this.off), k = Math.exp(-4 * dt);
    this.gx *= k; this.gy *= k;
    this.a = wrapA(this.a + wrapA(p.a - this.a) * Math.min(1, 7 * dt));
    this.x = p.x + this.gx; this.y = p.y + this.gy;
    this.vx = Math.cos(this.a) * this.sp; this.vy = Math.sin(this.a) * this.sp;
  }
  // police and gang steering: along the cheapest way to the target through the street network until close, then straight at it
  chase(dt, tx, ty, field, directed) {
    let gx = tx, gy = ty, cap = Infinity;
    if (field && Math.hypot(tx - this.x, ty - this.y) > 230) {
      const g = W.steer(this, field, directed), h = g && W.steer(this, field, directed, 40 * PX);
      if (g) { gx = g.x; gy = g.y; }
      if (h && h.a !== undefined) cap = 640 - 450 * Math.min(1, Math.abs(wrapA(h.a - this.a)) / 1.4); // slow down for the bend ahead
    }
    const diff = wrapA(Math.atan2(gy - this.y, gx - this.x) - this.a), sp = this.speed;
    if (this.rev > 0) { this.rev -= dt; this.throttle = -1; this.steer = -Math.sign(diff); this.hand = false; return; }
    this.steer = clamp(diff * 2.4, -1, 1);
    this.throttle = sp > cap + 30 ? -.8 : sp > cap ? 0 : Math.abs(diff) > 1.1 && sp > 110 ? -.5 : Math.abs(diff) > 1.1 ? .45 : 1; // slow right down for tight turns, or it circles the corner
    this.hand = Math.abs(diff) > 1.3 && sp > 220;
    if (sp < 25 && this.throttle > 0) { this.stuck += dt; if (this.stuck > .8) { this.rev = .8; this.stuck = 0; } }
    else this.stuck = Math.max(0, this.stuck - dt);
  }
  draw(c, t, night, braking) {
    const L = this.len, H = this.wid;
    c.save(); c.translate(this.x, this.y); c.rotate(this.a);
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.roundRect(-L / 2 + 3, -H / 2 + 4, L, H, 6); c.fill();
    c.fillStyle = this.wreck ? '#2a2524' : this.color; c.beginPath(); c.roundRect(-L / 2, -H / 2, L, H, 6); c.fill();
    if (this.stripe && !this.wreck) { c.fillStyle = this.stripe; c.fillRect(-L / 2 + 3, -2, L - 6, 4); } // gang colours
    if (this.type === 'police' && !this.wreck) { c.fillStyle = '#1d3f8f'; c.fillRect(-L / 2 + 4, -H / 2, L - 8, 3); c.fillRect(-L / 2 + 4, H / 2 - 3, L - 8, 3); }
    if (this.type === 'sport' || this.owner === 'player') { c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(L * .18, -2.5, L * .3, 1.6); c.fillRect(L * .18, 1, L * .3, 1.6); }
    c.fillStyle = this.wreck ? '#120f0f' : 'rgba(18,26,40,.9)'; c.beginPath(); c.roundRect(-L * .24, -H / 2 + 2.5, L * .46, H - 5, 3); c.fill();
    c.fillStyle = this.wreck ? '#2a2524' : this.color; c.fillRect(-L * .13, -H / 2 + 3.5, L * .24, H - 7);
    if (this.type === 'taxi' && !this.wreck) { c.fillStyle = '#fff'; c.fillRect(-3, -4, 6, 8); }
    if (this.type === 'police' && !this.wreck) {
      const on = this.siren && Math.floor(t * 8) % 2;
      c.fillStyle = on ? '#ff2d3a' : '#5a1c22'; c.fillRect(-3, -H / 2 + 3.5, 5, (H - 7) / 2);
      c.fillStyle = on ? '#3a3a5a' : (this.siren ? '#2d6bff' : '#1c2a5a'); c.fillRect(-3, 0, 5, (H - 7) / 2);
    }
    if (!this.wreck) {
      c.fillStyle = night ? '#fffbe0' : '#f3efd8'; c.fillRect(L / 2 - 3, -H / 2 + 2, 3, 4); c.fillRect(L / 2 - 3, H / 2 - 6, 3, 4);
      c.fillStyle = braking ? '#ff3030' : '#8c1a1a'; c.fillRect(-L / 2, -H / 2 + 2, 2.5, 4); c.fillRect(-L / 2, H / 2 - 6, 2.5, 4);
      if (this.sig && Math.floor(t * 3) % 2) { // indicator: +y is the car's right side
        const y = this.sig > 0 ? H / 2 - 3 : 0 - H / 2;
        c.fillStyle = '#ffb000'; c.fillRect(L / 2 - 7, y, 5, 3); c.fillRect(-L / 2 + 1, y, 5, 3);
      }
    }
    c.restore();
  }
}

// traffic speeds by road class (motorway, trunk, primary, secondary, tertiary, residential, service, slip road), m/s
const SPEED = [22, 18, 15, 13, 12, 9, 6, 12];
function endHeading(ei, dir) { const p = W.edges[ei].pts, n = p.length, [a, b] = dir > 0 ? [p[n - 2], p[n - 1]] : [p[1], p[0]]; return Math.atan2(b[1] - a[1], b[0] - a[0]); }
function startHeading(ei, dir) { const p = W.edges[ei].pts, n = p.length, [a, b] = dir > 0 ? [p[0], p[1]] : [p[n - 1], p[n - 2]]; return Math.atan2(b[1] - a[1], b[0] - a[0]); }
// at the end of an edge: the next one, mostly straight on
function pickNext(c) {
  const e = W.edges[c.ei], node = c.dir > 0 ? e.b : e.a, h = endHeading(c.ei, c.dir);
  let opts = W.out[node].filter(o => o.e !== c.ei && W.drivable(W.edges[o.e]) && !W.trap(o.e, o.d));
  if (!opts.length) opts = W.out[node].filter(o => o.e !== c.ei && W.drivable(W.edges[o.e]));
  if (!opts.length) opts = W.out[node].filter(o => o.e !== c.ei);
  if (!opts.length) return null;
  const w = opts.map(o => (1.2 + Math.cos(wrapA(startHeading(o.e, o.d) - h))) ** 2);
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < opts.length; i++) { r -= w[i]; if (r <= 0) return opts[i]; }
  return opts[opts.length - 1];
}
// a traffic car on a road spot from W.roadSpawn
function laneCar(sp, type) {
  const c = new Car(sp.x, sp.y, sp.a, type);
  Object.assign(c, { mode: 'lane', driver: 'npc', ei: sp.ei, dir: sp.dir, s: sp.s, pref: sp.pref, off: sp.off, next: null, gx: 0, gy: 0 });
  c.sp = SPEED[W.edges[sp.ei].k] * PX * .6; return c;
}

class Ped {
  constructor(x, y) {
    Object.assign(this, { x, y, a: Math.random() * Math.PI * 2, sp: rnd(26, 44), state: 'walk', t: rnd(2, 6), down: 0, anim: 0, say: '', sayT: 0,
      shirt: rpick(['#e04f5f', '#f2c230', '#3a7bd5', '#ffffff', '#2bb07f', '#9b6bd3', '#ff8a3d', '#444a55', '#f4a7b9']),
      pants: rpick(['#2b2f3a', '#3f4a66', '#6b5a43', '#1f1f24', '#8a8f99']),
      hair: rpick(['#141018', '#2b2018', '#5a5a5a', '#d8d8d8', '#3a2a1a']),
      skin: rpick(['#f0c8a0', '#d9a47a', '#b07850', '#8a5a3a', '#f3d2b3']),
      umb: Math.random() < .7 ? rpick(['#e04848', '#3a7bd5', '#f2c230', '#2bb07f', '#222', '#f4a7b9']) : null });
  }
  update(dt, threat) {
    this.sayT -= dt;
    if (this.down > 0) { this.down -= dt; if (this.down <= 0) { this.state = 'flee'; this.t = 3; } return; }
    let sp = this.sp;
    if (this.state === 'flee') {
      sp = 125; this.t -= dt;
      if (threat) this.a = Math.atan2(this.y - threat.y, this.x - threat.x);
      if (this.t <= 0) this.state = 'walk';
    } else if ((this.t -= dt) < 0) { this.t = rnd(3, 8); if (Math.random() < .5) this.a += rpick([Math.PI / 2, -Math.PI / 2]); }
    const nx = this.x + Math.cos(this.a) * sp * dt, ny = this.y + Math.sin(this.a) * sp * dt, tt = W.at(nx, ny);
    const ok = this.state === 'flee' ? (tt !== -1 && tt !== WATER) : (tt === WALK || tt === GRASS);
    if (ok && !W.collide(nx, ny, 6)) { this.x = nx; this.y = ny; this.anim += dt * sp * .3; }
    else this.a += rpick([Math.PI / 2, -Math.PI / 2, Math.PI]);
  }
  knock(fx, fy, push) {
    if (this.down > 0) return false;
    this.down = 3; this.say = rpick(SAYS); this.sayT = 2;
    const m = Math.hypot(fx, fy) || 1;
    for (let i = 0; i < 6; i++) { // slide away, stopping at walls
      const nx = this.x + fx / m * push / 6, ny = this.y + fy / m * push / 6;
      if (W.collide(nx, ny, 6)) break; this.x = nx; this.y = ny;
    }
    return true;
  }
}

// Outfit flags used by the cast (CHARS in game.js). Peds use only shirt/pants/skin/hair/umb.
//  top: tee (default) | shirt | polo | ringer | knit | tank | halter | cami | qipao | puffer | jacket | coat
//  hs (hair): messy | short | fringe | quiff | long | wavy | shoulder | tied     (messy: true still works)
//  extras: shades, lens, glasses, bangs, lips, hoops, chain, logo, print, patch, crest, dots, gold,
//          scarf, collar, inner, hood, pack, bag, mask, hands (gloves), shorts, dress, sleeve: 'short', trim
const BARE = { tank: 1, halter: 1, cami: 1 }, BULKY = { puffer: 1, coat: 1, jacket: 1 };
function lift(hex, d) { // add d to each channel, so black cloth can still get a highlight
  const n = parseInt(hex.slice(1), 16), f = v => clamp(v + d, 0, 255) | 0;
  return `rgb(${f(n >> 16 & 255)},${f(n >> 8 & 255)},${f(n & 255)})`;
}

// top-down person facing +x
function drawPerson(c, p, t, rain) {
  c.save(); c.translate(p.x, p.y); c.rotate(p.a);
  const legs = p.dress ? p.shirt : p.pants;
  if (p.down > 0) {
    c.fillStyle = legs; c.fillRect(-15, -4, 10, 8);
    c.fillStyle = p.shirt; c.fillRect(-6, -6, 11, 12);
    c.fillStyle = p.hair; circ(c, 9, 0, 5); c.restore(); return;
  }
  const bulky = BULKY[p.top], bare = BARE[p.top], hs = p.hs || (p.messy ? 'messy' : 'short'), hy = bulky ? 10 : 8.5;
  c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(2, 3, bulky ? 9.5 : 8, bulky ? 11.5 : 10, 0, 0, 7); c.fill();
  const s = p.moving === false ? 0 : Math.sin(p.anim) * 6;
  c.fillStyle = legs; c.fillRect(-2 + s, -5, 7, 4); c.fillRect(-2 - s, 1, 7, 4);
  if (p.shorts) { c.fillStyle = p.skin; c.fillRect(2 + s, -5, 3, 4); c.fillRect(2 - s, 1, 3, 4); }
  c.fillStyle = p.hands || p.skin; circ(c, -s * .6, -hy, 2.6); circ(c, s * .6, hy, 2.6);
  if (p.kick > 0) { c.fillStyle = legs; c.fillRect(2, -2, 15, 5); c.fillStyle = '#eee'; c.fillRect(15, -2.5, 4, 6); }
  if (bare) {
    c.fillStyle = p.skin; c.beginPath(); c.ellipse(0, 0, 5.5, 8.5, 0, 0, 7); c.fill();
    c.fillStyle = p.shirt; c.beginPath(); c.ellipse(.4, 0, 4.6, 5.8, 0, 0, 7); c.fill();
  } else { c.fillStyle = p.shirt; c.beginPath(); c.ellipse(0, 0, bulky ? 6.8 : 5.5, bulky ? 10 : 8.5, 0, 0, 7); c.fill(); }
  if (p.ruffle) { c.fillStyle = '#ffffff'; for (const y of [-6, -2, 2, 6]) circ(c, 4.2, y, 2); }
  if (p.logo) { c.fillStyle = p.logo; c.beginPath(); c.ellipse(3.6, 0, 1.8, 3, 0, 0, 7); c.fill(); }
  if (p.print || p.patch) { c.fillStyle = p.print || p.patch; circ(c, 3.8, p.patch ? 2 : 0, 1.6); }
  if (p.dots) { c.fillStyle = p.dots; for (const [x, y] of [[2, -3], [3, 2], [0, 0], [-1, 3], [1, -2]]) circ(c, x, y, .7); }
  if (p.gold) { c.fillStyle = '#d8a83a'; for (const [x, y] of [[2, -4], [3, 3], [-1, 5], [0, -6], [-2, 1]]) circ(c, x, y, 1); }
  if (p.inner) { c.fillStyle = p.inner; c.beginPath(); c.ellipse(4.2, 0, 2.2, 3, 0, 0, 7); c.fill(); }
  if (p.pack) { c.fillStyle = p.pack; c.beginPath(); c.roundRect(bulky ? -9.8 : -8.6, -4.5, 5, 9, 1.5); c.fill(); }
  if (p.bag) { c.fillStyle = p.bag; c.beginPath(); c.roundRect(-3, 7.6, 6, 3.6, 1.2); c.fill(); }
  if (p.hood) { c.fillStyle = shade(p.shirt, .8); circ(c, -3.6, 0, 4.6); }
  if (p.scarf || p.collar) { c.fillStyle = p.scarf || p.collar; circ(c, 1, 0, 6.2); }
  c.fillStyle = p.skin; circ(c, 1.5, 0, 4.6);
  c.fillStyle = p.hair; c.beginPath();
  if (hs === 'long' || hs === 'wavy') c.ellipse(-2.6, 0, 6.8, 5.9, 0, 0, 7);
  else if (hs === 'shoulder') c.ellipse(-1.6, 0, 6, 6.4, 0, 0, 7);
  else c.ellipse(hs === 'quiff' ? 0 : -.6, 0, hs === 'quiff' ? 5.6 : 5.3, 5.8, 0, 0, 7);
  c.fill();
  if (hs === 'messy' || hs === 'shoulder') { circ(c, -4, -4.5, 2.4); circ(c, -4.5, 4, 2.4); circ(c, 1, -5.6, 2); circ(c, 1, 5.6, 2); }
  if (hs === 'wavy') { circ(c, -8.4, -4, 2.4); circ(c, -8.4, 4, 2.4); }
  if (hs === 'tied') circ(c, -6.2, 0, 2.6);
  if (p.shades) { c.fillStyle = p.lens || '#0c0c10'; c.fillRect(4.2, -3.8, 1.8, 7.6); }
  if (p.glasses) { c.fillStyle = '#0c0c10'; c.fillRect(4.6, -3.4, 1.4, 2.6); c.fillRect(4.6, .8, 1.4, 2.6); }
  if (rain && p.umb) { c.fillStyle = p.umb; c.globalAlpha = .92; circ(c, 0, 0, 12); c.globalAlpha = 1; c.fillStyle = 'rgba(0,0,0,.2)'; circ(c, 0, 0, 1.6); }
  c.restore();
}

// front-view bust for the character picker, in the cast's hand-on-the-shades pose
function drawBust(cv, ch) {
  const c = cv.getContext('2d'), w = cv.width, s = w / 96, top = ch.top || 'tee', hs = ch.hs || (ch.messy ? 'messy' : 'short');
  const bare = BARE[top], bulky = BULKY[top], tw = bulky ? 35 : 30;
  const sleeve = bare ? ch.skin : ch.shirt, longSleeve = top === 'qipao' || top === 'knit' || bulky || (top === 'shirt' && ch.sleeve !== 'short');
  const path = pts => { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); c.fill(); };
  const line = (col, lw, pts) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.stroke(); };
  c.clearRect(0, 0, w, w); c.save(); c.scale(s, s);

  // hair that falls behind the shoulders, and a hood
  c.fillStyle = ch.hair;
  if (hs === 'long' || hs === 'wavy') {
    c.beginPath(); c.moveTo(31, 32); c.lineTo(25, 86); c.quadraticCurveTo(48, 92, 71, 86); c.lineTo(65, 32); c.fill();
    if (hs === 'wavy') for (const [x, y] of [[25, 62], [24, 74], [27, 85], [71, 62], [72, 74], [69, 85]]) circ(c, x, y, 5);
  }
  if (hs === 'shoulder' || hs === 'tied') {
    c.beginPath(); c.moveTo(31, 32); c.lineTo(28, 62); c.quadraticCurveTo(48, 68, 68, 62); c.lineTo(65, 32); c.fill();
    if (hs === 'shoulder') for (const [x, y] of [[27, 50], [28, 61], [69, 50], [68, 61]]) circ(c, x, y, 5.5);
  }
  if (ch.hood) { c.fillStyle = shade(ch.shirt, .75); c.beginPath(); c.ellipse(48, 58, 25, 11, 0, 0, 7); c.fill(); }

  // torso and neck
  c.fillStyle = bare ? ch.skin : ch.shirt;
  c.beginPath(); c.moveTo(48 - tw, 97); c.quadraticCurveTo(50 - tw, 66, 48, 63); c.quadraticCurveTo(46 + tw, 66, 48 + tw, 97); c.fill();
  c.fillStyle = ch.skin; c.fillRect(43, 50, 10, 15);

  // the garment
  const hi = lift(ch.shirt, 34), lo = lift(ch.shirt, -40);
  if (top === 'tee' || top === 'ringer') {
    c.fillStyle = ch.skin; c.beginPath(); c.ellipse(48, 64, 7, 3.6, 0, 0, Math.PI); c.fill();
    c.strokeStyle = ch.trim || hi; c.lineWidth = ch.trim ? 2.2 : 1.3; c.beginPath(); c.ellipse(48, 64, 7.4, 4, 0, 0, Math.PI); c.stroke();
    if (ch.trim) { line(ch.trim, 2.2, [19, 84, 25, 90]); line(ch.trim, 2.2, [77, 84, 71, 90]); }
  }
  if (top === 'shirt' || top === 'polo') {
    c.fillStyle = hi; path([40, 61, 48, 67, 42, 73]); path([56, 61, 48, 67, 54, 73]);
    line(lo, 1, [48, 67, 48, top === 'polo' ? 79 : 97]);
    c.fillStyle = hi; for (let y = 72; y < (top === 'polo' ? 80 : 96); y += 7) circ(c, 48, y, 1);
  }
  if (top === 'knit') for (let x = 22; x <= 74; x += 4) line(hi, .6, [x, 70, x + (x - 48) * .08, 97]);
  if (top === 'tank') { c.fillStyle = ch.shirt; path([33, 97, 34, 71, 38, 66, 40.5, 66, 48, 76, 55.5, 66, 58, 66, 62, 71, 63, 97]); }
  if (top === 'halter') { c.fillStyle = ch.shirt; path([44, 60, 32, 80, 33, 97, 63, 97, 64, 80, 52, 60, 48, 81]); }
  if (top === 'cami') {
    c.fillStyle = ch.shirt; c.beginPath(); c.moveTo(32, 97); c.lineTo(33, 76); c.quadraticCurveTo(48, 80, 63, 76); c.lineTo(64, 97); c.fill();
    line(ch.shirt, 1.4, [36, 77, 39, 64]); line(ch.shirt, 1.4, [60, 77, 57, 64]);
  }
  if (ch.dots) { c.fillStyle = ch.dots; for (let y = 81, r = 0; y < 97; y += 4.5, r++) for (let x = 35.5 + (r % 2) * 2.5; x < 62; x += 5) circ(c, x, y, .9); }
  if (top === 'qipao') {
    for (const [x, y, r] of [[30, 84, 5], [37, 93, 4], [63, 80, 4.5], [58, 91, 5], [69, 92, 3.5], [24, 94, 3]]) { c.strokeStyle = '#d8a83a'; c.lineWidth = 1.3; c.beginPath(); c.arc(x, y, r, .4, 5.4); c.stroke(); }
    c.fillStyle = '#c23a32'; for (const [x, y] of [[34, 77], [65, 87], [51, 94]]) circ(c, x, y, 2.1);
    c.strokeStyle = '#d8a83a'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(48, 65); c.quadraticCurveTo(56, 69, 60, 76); c.stroke();
    c.fillStyle = ch.shirt; c.fillRect(41, 57, 14, 7); c.strokeStyle = '#d8a83a'; c.lineWidth = 1; c.strokeRect(41, 57, 14, 7);
  }
  if (top === 'puffer') {
    for (const y of [74, 83, 92]) { c.strokeStyle = lo; c.lineWidth = 1.3; c.beginPath(); c.moveTo(14, y + 2); c.quadraticCurveTo(48, y - 3, 82, y + 2); c.stroke(); }
    if (ch.inner) { c.fillStyle = ch.inner; path([43, 63, 48, 81, 53, 63]); }
    line(lo, 1.2, [48, ch.inner ? 81 : 63, 48, 97]);
    c.fillStyle = ch.shirt; c.beginPath(); c.roundRect(37, 55, 9, 11, 3); c.roundRect(50, 55, 9, 11, 3); c.fill();
    if (!ch.inner) c.fillRect(42, 57, 12, 9);
  }
  if (top === 'jacket') {
    c.fillStyle = ch.inner; path([41, 64, 55, 64, 57, 97, 39, 97]);
    c.fillStyle = ch.collar; path([37, 59, 44, 64, 42, 83, 32, 70]); path([59, 59, 52, 64, 54, 83, 64, 70]);
  }
  if (top === 'coat') {
    c.fillStyle = ch.inner; path([43, 62, 53, 62, 51, 97, 45, 97]);
    line(hi, 1.2, [42, 62, 37, 80, 44, 97]); line(hi, 1.2, [54, 62, 59, 80, 52, 97]);
  }

  // prints, straps and accessories
  if (ch.ruffle) { c.fillStyle = '#fff'; for (let x = 26; x <= 70; x += 8) circ(c, x, 72, 4.5); c.fillStyle = ch.skin; c.fillRect(40, 62, 16, 8); }
  if (ch.logo) { c.fillStyle = ch.logo; c.beginPath(); c.ellipse(48, 84, 11, 8, 0, 0, 7); c.fill(); c.fillStyle = '#5a3a22'; circ(c, 56, 81, 1.4); }
  if (ch.print) { c.fillStyle = ch.print; c.beginPath(); c.roundRect(43, 73, 10, 8, 3); c.fill(); }
  if (ch.patch) { c.fillStyle = ch.patch; c.beginPath(); c.roundRect(52, 72, 10, 12, 2); c.fill(); c.fillStyle = '#3a3a40'; circ(c, 57, 76.5, 1.8); c.fillRect(54.5, 80, 5, 1.4); }
  if (ch.crest) { c.fillStyle = ch.crest; c.beginPath(); c.roundRect(55, 73, 6, 4.5, 1.2); c.fill(); }
  if (ch.pack) { c.fillStyle = ch.pack; c.beginPath(); c.roundRect(bulky ? 25 : 28, 63, 6, 34, 2); c.roundRect(bulky ? 65 : 62, 63, 6, 34, 2); c.fill(); }
  if (ch.bag) { line(ch.bag, 2.4, [62, 64, 66, 84]); c.fillStyle = ch.bag; c.beginPath(); c.roundRect(62, 82, 16, 15, 4); c.fill(); }
  if (ch.scarf) {
    c.fillStyle = ch.scarf; path([33, 59, 48, 70, 63, 59, 66, 67, 61, 97, 52, 97, 54, 73, 48, 76, 42, 73, 44, 97, 35, 97, 30, 67]);
    c.fillStyle = shade(ch.scarf, .45); for (const [x, y] of [[35, 65], [43, 70], [53, 70], [61, 65], [38, 78], [58, 80], [39, 88], [57, 89], [41, 95], [55, 95], [33, 72], [63, 72]]) circ(c, x, y, 1.6);
  }
  if (ch.chain) { c.strokeStyle = '#e0b84a'; c.lineWidth = 1.2; c.beginPath(); c.ellipse(48, 63, 6.5, 8, 0, .15, Math.PI - .15); c.stroke(); }

  // head
  c.fillStyle = ch.skin; circ(c, 31.5, 43, 3.2); circ(c, 64.5, 43, 3.2); circ(c, 48, 40, 17);
  c.strokeStyle = ch.lips || shade(ch.skin, .62); c.lineWidth = ch.lips ? 2.2 : 1.4;
  c.beginPath(); c.moveTo(44.5, 50.5); c.quadraticCurveTo(48, 52.3, 51.5, 50.5); c.stroke();
  if (ch.mask) { c.fillStyle = ch.mask; c.beginPath(); c.roundRect(38, 54, 20, 6, 3); c.fill(); }

  // hair in front
  c.fillStyle = ch.hair;
  if (hs === 'messy') for (const [x, y, r] of [[48, 26, 17], [33, 36, 9], [63, 36, 9], [31, 48, 7], [65, 48, 7], [40, 24, 9], [57, 24, 9], [44, 31, 8], [54, 31, 7]]) circ(c, x, y, r);
  else {
    c.beginPath(); c.moveTo(30.5, 44); c.quadraticCurveTo(27, 15, 48, 16.5); c.quadraticCurveTo(69, 15, 65.5, 44);
    c.quadraticCurveTo(63, 31, 55, 29); c.quadraticCurveTo(44, 26.5, 34, 31); c.quadraticCurveTo(31.5, 35, 30.5, 44); c.fill();
    if (hs === 'quiff') { c.beginPath(); c.moveTo(33, 30); c.quadraticCurveTo(34, 13, 50, 12); c.quadraticCurveTo(64, 13, 63, 28); c.quadraticCurveTo(50, 22, 33, 30); c.fill(); }
    if (hs === 'fringe') path([33, 29, 63, 29, 63.5, 34, 59, 32, 55.5, 35.5, 51.5, 32.5, 47.5, 36, 43.5, 32.5, 39.5, 35.5, 35.5, 32.5, 32.5, 35]);
    if (hs === 'long' || hs === 'wavy' || hs === 'shoulder' || hs === 'tied') {
      const low = hs === 'tied' ? 52 : 62;
      path([31, 31, 28, low, 34, low - 2, 36, 32]); path([65, 31, 68, low, 62, low - 2, 60, 32]);
      if (hs === 'wavy' || hs === 'shoulder') { circ(c, 29, low - 3, 3.5); circ(c, 67, low - 3, 3.5); }
    }
    if (ch.bangs) for (const [x, y] of [[37, 30], [43, 31.5], [49, 31.5], [55, 31], [60, 32]]) circ(c, x, y, 4.6);
  }

  // eyewear, earrings
  if (ch.glasses) {
    c.fillStyle = '#1a1420'; circ(c, 41, 42.5, 1.3); circ(c, 55, 42.5, 1.3);
    c.strokeStyle = '#0c0c10'; c.lineWidth = 2; c.strokeRect(36, 39, 10, 7); c.strokeRect(50, 39, 10, 7); c.beginPath(); c.moveTo(46, 42); c.lineTo(50, 42); c.stroke();
  }
  if (ch.shades) {
    c.fillStyle = ch.lens || '#1a1420'; c.beginPath(); c.roundRect(34, 38, 12, 8, 3); c.roundRect(50, 38, 12, 8, 3); c.fill();
    c.fillStyle = '#1a1420'; c.fillRect(45, 40, 6, 2);
    c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(36, 39.5, 3, 1.4); c.fillRect(52, 39.5, 3, 1.4);
  }
  if (ch.hoops) { c.strokeStyle = '#e0b84a'; c.lineWidth = 1.3; c.beginPath(); c.arc(31, 50, 3.4, 0, 7); c.moveTo(68.4, 50); c.arc(65, 50, 3.4, 0, 7); c.stroke(); }

  // right hand up at the frames, like every portrait in the cast reel
  const arm = longSleeve ? sleeve : ch.skin;
  if (!longSleeve && !bare) { c.fillStyle = ch.shirt; circ(c, 20, 80, 7); }
  c.strokeStyle = arm; c.lineWidth = 7; c.lineCap = 'round';
  c.beginPath(); c.moveTo(18, 86); c.lineTo(22, 60); c.lineTo(31, 45); c.stroke(); c.lineCap = 'butt';
  c.fillStyle = ch.hands || ch.skin; circ(c, 33, 41, 4.4); c.fillRect(33, 37.5, 5, 3);
  c.restore();
}
