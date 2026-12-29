// Traffic (drives the real road graph, on the left like Singapore) and police chasers.
import { edgePose, route, nearestNode, rand, segDist } from './city.js';
import { Car, collideCars } from './car.js';
import { phase } from './street.js';

const SPEED = [22, 18, 15, 13, 12, 9, 6, 12]; // m/s by road class
const COLORS = ['#d8d8dc', '#1c1c20', '#8a8f96', '#9e2a2a', '#2a4a8a', '#ececec', '#3a5a3a', '#c8b080', '#555a60', '#f4f4f4', '#6a2a4a'];
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function endHeading(C, ei, dir) { const p = C.edges[ei].pts, n = p.length, [a, b] = dir > 0 ? [p[n - 2], p[n - 1]] : [p[1], p[0]]; return Math.atan2(b[1] - a[1], b[0] - a[0]); }
function startHeading(C, ei, dir) { const p = C.edges[ei].pts, n = p.length, [a, b] = dir > 0 ? [p[0], p[1]] : [p[n - 1], p[n - 2]]; return Math.atan2(b[1] - a[1], b[0] - a[0]); }
const okClass = e => e.k <= 5 || e.k === 7;

// the biggest connected part of the network, so nothing spawns on an island of road
export function mainNetwork(C) {
  const comp = new Int32Array(C.nodes.length).fill(-1); let best = -1, bestN = 0;
  for (let s = 0, id = 0; s < C.nodes.length; s++) {
    if (comp[s] >= 0) continue;
    let n = 0; const st = [s]; comp[s] = id;
    while (st.length) { const u = st.pop(); for (const { e, d } of C.und[u]) { const E = C.edges[e], v = d > 0 ? E.b : E.a; n++; if (comp[v] < 0) { comp[v] = id; st.push(v); } } }
    if (n > bestN) { bestN = n; best = id; }
    id++;
  }
  return C.edges.map((e, i) => i).filter(i => comp[C.edges[i].a] === best && okClass(C.edges[i]) && C.edges[i].len > 15);
}

function laneOff(e, pref) {
  const lanes = e.ln || Math.max(1, Math.round(e.w / 3.4));
  if (!e.o) { const per = Math.max(1, Math.floor(lanes / 2)), i = Math.min(per - 1, Math.floor(pref * per)); return e.w / 2 * (i + .5) / per; } // left half: Singapore drives on the left
  const i = Math.min(lanes - 1, Math.floor(pref * lanes)); return -e.w / 2 + e.w * (i + .5) / lanes;
}

const NEAR = 55, FAR = 265, HOW_BUSY = [1.1, 1.3, 1.25, 1.1, .9, .55, 0, .25]; // metres; how much of the traffic each class of road gets
const GRUMBLES = ['Oi! Move lah!', 'Faster can?', 'Hello? Green already!', 'Wah, own the road ah?', 'Eh, buay sai drive!'], SORE = ['Wah lau! My car!', 'You got licence or not?!', 'Aiyo, my bumper!', 'Siao ah?!', 'Who pay for this?!'];
export class Traffic {
  constructor(C, scene, max) {
    Object.assign(this, { C, scene, max, list: [], spawnEdges: mainNetwork(C), nextId: 1, near: [], nx: 1e9, nz: 1e9, now: 0, cam: null, onHorn: null, onStop: null });
  }
  pickNext(t) {
    const C = this.C, e = C.edges[t.ei], node = t.dir > 0 ? e.b : e.a, h = endHeading(C, t.ei, t.dir);
    let opts = C.out[node].filter(o => o.e !== t.ei && okClass(C.edges[o.e]));
    if (!opts.length) opts = C.out[node].filter(o => o.e !== t.ei);
    if (!opts.length) return null;
    const w = opts.map(o => (1.2 + Math.cos(wrap(startHeading(C, o.e, o.d) - h))) ** 2); // prefer going straight
    let r = rand() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < opts.length; i++) { r -= w[i]; if (r <= 0) return opts[i]; }
    return opts[opts.length - 1];
  }
  // the streets round (x, z), each weighted by its length, width and class, so cars go where cars would be
  streets(x, z) {
    if (Math.abs(x - this.nx) + Math.abs(z - this.nz) < 70 && this.near.length) return; this.nx = x; this.nz = z; this.near = []; let sum = 0; const r = this.C.roadAt(x, z, 6), here = r && this.C.edges[r.e].name; // the street you're on gets more
    for (const ei of this.spawnEdges) { const e = this.C.edges[ei], P = e.pts, a = P[0], b = P[P.length - 1], m = P[P.length >> 1], d = Math.min(Math.hypot(a[0] - x, a[1] - z), Math.hypot(b[0] - x, b[1] - z), Math.hypot(m[0] - x, m[1] - z)); if (d < FAR + 40) this.near.push([ei, sum += Math.min(e.len, 300) * Math.min(e.w, 18) * HOW_BUSY[e.k] * (here && e.name === here ? 2.2 : 1)]); }
    this.sum = sum;
  }
  seen(x, z) { // could the player see something appear here?
    const c = this.cam; if (!c) return false; const e = c.matrixWorld.elements, dx = x - c.position.x, dz = z - c.position.z, d = Math.hypot(dx, dz) || 1, fl = Math.hypot(e[8], e[10]) || 1;
    if (-(dx * e[8] + dz * e[10]) / (d * fl) < .5) return false; return d < 60 || this.C.ray(c.position.x, c.position.z, dx / d, dz / d, d) >= d - 6;
  }
  spawn(px, pz, police, first = false) { // first: filling the streets before anyone is looking
    const C = this.C; this.streets(px, pz); if (!this.near.length) return null;
    for (let tries = 0; tries < 10; tries++) {
      const r = rand() * this.sum; let lo = 0, hi = this.near.length - 1; while (lo < hi) { const m = lo + hi >> 1; if (this.near[m][1] < r) lo = m + 1; else hi = m; }
      const ei = this.near[lo][0], e = C.edges[ei], bus = !police && e.name && C.busRoads && C.busRoads.has(e.name) && e.w >= 6 && rand() < .13;
      const dir = e.o ? 1 : rand() < .5 ? 1 : -1, s = rand() * e.len, pref = bus ? .99 : rand(), off = laneOff(e, pref);
      const p = edgePose(C, ei, s, dir, off), d = Math.hypot(p.x - px, p.z - pz);
      if (d < (first ? 30 : NEAR) || d > FAR || (!first && d < 175 && this.seen(p.x, p.z))) continue;
      const gap = bus ? 22 : 13; if (this.list.some(o => { const g = Math.max(gap, o.car.spec.half * 2 + 8); return Math.abs(o.car.x - p.x) < g && Math.abs(o.car.z - p.z) < g; })) continue;
      const car = new Car(police ? 'police' : bus ? 'bus' : rand() < .13 ? 'bike' : rand() < .20 ? 'taxi' : rand() < .13 ? 'van' : 'sedan', police ? '#f2f2f2' : rand() < .18 ? '#2a2a7a' : COLORS[Math.floor(rand() * COLORS.length)], this.scene);
      car.place(p.x, p.z, p.a);
      const t = { car, ei, dir, s, pref, off, v: SPEED[e.k] * .6, vmax: SPEED[e.k] * (bus ? .8 : .85 + rand() * .25), next: null, cx: 0, cz: 0, loose: false, id: this.nextId++, police, gone: false, stopT: 0, bus, dwell: 0, block: 0 };
      this.list.push(t);
      return t;
    }
    return null;
  }
  say(t, text) { t.say = text; t.sayT = 2.4; }
  speakers() { return this.list.filter(t => t.sayT > 0 && !t.police).map(t => ({ x: t.car.x, z: t.car.z, say: t.say, sayT: t.sayT })); }
  // where a car knocked out of its lane can join it again
  rejoin(t) {
    const C = this.C, car = t.car, r = C.roadAt(car.x, car.z, 2.5); if (!r || !okClass(C.edges[r.e])) return false; const e = C.edges[r.e], at = e.cum[r.seg] + r.t * (e.cum[r.seg + 1] - e.cum[r.seg]), h = Math.atan2(e.pts[r.seg + 1][1] - e.pts[r.seg][1], e.pts[r.seg + 1][0] - e.pts[r.seg][0]), dir = e.o || Math.cos(h - car.a) >= 0 ? 1 : -1;
    Object.assign(t, { ei: r.e, dir, s: dir > 0 ? at : e.len - at, off: laneOff(e, t.pref), next: null, loose: false, v: 0, stopT: 0 }); const p = edgePose(C, t.ei, t.s, t.dir, t.off); t.cx = car.x - p.x; t.cz = car.z - p.z; t.ease = 3; return true;
  }
  // others: every other car that traffic should not drive into (player and chasers)
  update(dt, player, others) {
    const C = this.C;
    for (let n = 0; n < 3 && this.list.length < this.max; n++) this.spawn(player.x, player.z, rand() < .1);
    for (const t of this.list) {
      const car = t.car; t.sayT = (t.sayT || 0) - dt;
      const far = Math.hypot(car.x - player.x, car.z - player.z);
      if (far > 90 && (t.look = (t.look || 0) - dt) <= 0) { t.look = .4 + rand() * .3; const lost = far > 235 || t.stopT > (far > 150 ? 40 : 75); if (far > FAR + 45 || (lost && !this.seen(car.x, car.z))) { t.gone = true; continue; } } // out of range, or stuck behind something out of sight
      car.kin = !t.loose; // on rails in its lane (people don't need to jump out of its way)
      if (t.loose) { // knocked out of its lane: it stops, the driver says something, and after a while it drives on
        car.throttle = 0; car.brake = car.fwd > .5 ? 1 : 0; car.hand = false; car.steer = 0; car.step(dt, C, true); t.rest = car.speed < .6 ? (t.rest || 0) + dt : 0; if (t.rest > .4 && !t.moaned && !t.police) { t.moaned = true; if (car.type !== 'bike' && rand() < .7) this.say(t, SORE[Math.floor(rand() * SORE.length)]); }
        if (t.rest > 4.5 && car.hp > 45) { t.rest = 0; t.moaned = false; if (!this.rejoin(t)) t.rest = -6; } continue; }
      let e = C.edges[t.ei];
      if (!t.next) t.next = this.pickNext(t);
      let vt = t.vmax;
      const rem = e.len - t.s, half = car.spec.half, k2 = t.ei * 2 + (t.dir > 0 ? 0 : 1);
      if (t.next && rem < 28) {
        const turn = Math.abs(wrap(startHeading(C, t.next.e, t.next.d) - endHeading(C, t.ei, t.dir)));
        if (turn > .5) vt = Math.min(vt, 5 + 7 * (1 - turn / Math.PI) + rem * .35);
      }
      if (!t.next) vt = Math.min(vt, Math.max(0, rem - 4) * .5);
      const sig = C.signals && C.signals.get(k2), light = (g, d) => { const ph = d > -1.4 ? phase(g, this.now) : 0; if (ph === 2 || (ph === 1 && d > t.v * t.v / 11)) vt = Math.min(vt, d < .4 ? 0 : Math.sqrt(6.4 * d)); }; // a red light, or an amber there's room to stop for
      if (sig) light(sig, sig.s - t.s - half);
      if (C.signals && t.next && rem < 40) { // and the lights past the next junction or two: some stretches are only a few metres long
        let o = t.next, off = rem; const g = C.signals.get(o.e * 2 + (o.d > 0 ? 0 : 1)); if (g) light(g, off + g.s - half);
        else if (C.edges[o.e].len < 30) { off += C.edges[o.e].len; if (!t.then || t.then.of !== o) t.then = { of: o, o: this.pickNext({ ...t, ei: o.e, dir: o.d }) }; o = t.then.o; const h = o && C.signals.get(o.e * 2 + (o.d > 0 ? 0 : 1)); if (h) light(h, off + h.s - half); }
      }
      if (t.bus && t.dwell > 0) { t.dwell -= dt; vt = 0; } else if (t.bus && C.busStops) for (const s of C.busStops.get(k2) || []) { const d = s - t.s; if (d > -.5 && d < 45 && t.served !== s) { vt = Math.min(vt, Math.sqrt(4.4 * Math.max(0, d))); if (d < .7) { t.served = s; t.dwell = 4 + rand() * 5; if (this.onStop) this.onStop(car); } } }
      // keep a gap to whatever is ahead in this lane; at crossings the car with the lower id goes first
      const hx = Math.cos(car.a), hz = Math.sin(car.a);
      const ahead = o => {
        const dx = o.x - car.x, dz = o.z - car.z, f = dx * hx + dz * hz, room = half + (o.spec ? o.spec.half : .4) + 2.6;
        if (f <= 0 || f > 34 + room) return false;
        const lat = Math.abs(-dx * hz + dz * hx);
        if (lat > (o.spec ? 2.5 : 1.9)) return false;
        vt = Math.min(vt, Math.max(0, (f - room) * .85)); return f < room + 4;
      };
      let held = false; for (const o of others) if (ahead(o) && o.spec && !o.gang) held = true;
      for (const o of this.list) {
        if (o === t || o.gone) continue;
        const oc = o.car, dx = oc.x - car.x, dz = oc.z - car.z;
        if (Math.abs(dx) > 46 || Math.abs(dz) > 46) continue;
        const same = Math.cos(oc.a - car.a);
        if (same > .5 || o.loose) ahead(oc);
        else if (same > -.5 && (o.id < t.id || o.v > 4) && o.v > .4) { const f = dx * hx + dz * hz; if (f > 0 && f < 14 + half && Math.abs(-dx * hz + dz * hx) < 7 + oc.spec.half) vt = Math.min(vt, Math.max(0, (f - half - 5) * .6)); }
      }
      t.block = held && t.v < .6 && !(sig && phase(sig, this.now)) ? t.block + dt : 0; if (t.block > 2.2) { t.block = -4 - rand() * 5; if (far < 60 && this.onHorn) this.onHorn(car); if (far < 40 && rand() < .6) this.say(t, GRUMBLES[Math.floor(rand() * GRUMBLES.length)]); } // you're in the way
      const was = t.v;
      t.v += clamp(vt - t.v, -9 * dt, (t.bus ? 1.7 : 3.2) * dt);
      t.stopT = t.v < .3 ? t.stopT + dt : 0;
      t.s += t.v * dt;
      while (t.s >= e.len) {
        if (!t.next) { t.gone = true; break; }
        const prev = edgePose(C, t.ei, e.len, t.dir, t.off);
        t.s -= e.len; t.ei = t.next.e; t.dir = t.next.d; e = C.edges[t.ei]; t.off = laneOff(e, t.pref); t.next = t.then && t.then.of === t.next ? t.then.o : null; t.then = null; t.served = null;
        const now = edgePose(C, t.ei, 0, t.dir, t.off);
        t.cx += prev.x - now.x; t.cz += prev.z - now.z; // glide across the junction instead of jumping lanes
      }
      if (t.gone) continue;
      if (t.ease > 0) t.ease -= dt; const p = edgePose(C, t.ei, t.s, t.dir, t.off), k = Math.exp(-(t.ease > 0 ? .9 : t.bus ? 2.2 : 4) * Math.min(1, t.v / 3) * dt);
      t.cx *= k; t.cz *= k;
      car.a += wrap(p.a - car.a) * Math.min(1, dt * (t.bus ? 3.2 : 7) * Math.min(1, t.v / 3));
      car.x = p.x + t.cx; car.z = p.z + t.cz;
      car.vx = Math.cos(car.a) * t.v; car.vz = Math.sin(car.a) * t.v;
      car.mesh.userData.brake.visible = t.v < was - .02 || t.v < .5;
      car.sync();
    }
    this.list = this.list.filter(t => { if (t.gone) t.car.dispose(this.scene); return !t.gone; });
  }
  loosen(t) { if (!t.loose) { t.loose = true; t.rest = 0; t.moaned = false; t.car.steerNow = 0; } }
  take(car) { if (car.mesh.userData.rider) car.mesh.userData.rider.visible = false; const i = this.list.findIndex(t => t.car === car); if (i >= 0) this.list.splice(i, 1); car.kin = false; } // carjacked: no longer traffic
  clear() { for (const t of this.list) t.car.dispose(this.scene); this.list = []; }
}

// police that chase the player through the street network (they ignore one-way signs). The story's gang cars use this too:
// an entry with keep is never left behind however far away it gets, and one with a goal ({x, z}) runs there instead of chasing
// you, keeping to one-way streets where it can and to vmax (m/s)
export class Police {
  constructor(C, scene, max) { Object.assign(this, { C, scene, max, list: [] }); }
  spawnNear(px, pz, spawnEdges) {
    const C = this.C;
    for (let tries = 0; tries < 3000; tries++) { // most tries land elsewhere on the map
      const ei = spawnEdges[Math.floor(rand() * spawnEdges.length)], e = C.edges[ei];
      const p = edgePose(C, ei, rand() * e.len, rand() < .5 ? 1 : -1, 0), d = Math.hypot(p.x - px, p.z - pz);
      if (d < 110 || d > 240) continue;
      const car = new Car('police', '#f2f2f2', this.scene); car.place(p.x, p.z, p.a);
      return this.adopt(car);
    }
    return null;
  }
  adopt(car) { const c = { car, pts: null, wi: 0, replan: 0, stuckT: 0, revT: 0, active: true }; this.list.push(c); return c; }
  way(c, T, dt) { // along the streets to T: the next corner to make for
    const C = this.C, car = c.car;
    c.replan -= dt;
    if (c.replan <= 0 || !c.pts) {
      c.replan = 1.5;
      const from = nearestNode(C, car.x, car.z), to = nearestNode(C, T.x, T.z);
      const r = route(C, from, to, false, 20000);
      c.pts = null;
      if (r && r.length) {
        c.pts = [];
        for (const { e, d } of r) { const P = C.edges[e].pts; for (const q of d > 0 ? P : P.slice().reverse()) c.pts.push(q); }
        // join the route where it passes closest, not at its first junction (often behind the car, which made it U-turn on every replan)
        let bi = 1, bd = 1e18;
        for (let i = 1; i < c.pts.length; i++) { const q = segDist(car.x, car.z, c.pts[i - 1][0], c.pts[i - 1][1], c.pts[i][0], c.pts[i][1]); if (q.d < bd) { bd = q.d; bi = i; } }
        c.wi = bi;
      }
    }
    if (!c.pts) return null;
    while (c.wi < c.pts.length - 1 && Math.hypot(c.pts[c.wi][0] - car.x, c.pts[c.wi][1] - car.z) < 12) c.wi++;
    return c.pts[c.wi];
  }
  update(dt, player, heat) {
    const C = this.C;
    for (const c of this.list) {
      if (c.drive) { c.drive(dt); continue; } // a tank: army.js
      const car = c.car, T = c.goal || player, dist = Math.hypot(T.x - car.x, T.z - car.z);
      if (!c.active || heat === 0) { // stand down: brake to a stop and stay there (braking when stopped would reverse)
        c.active = false; car.throttle = 0; car.brake = car.fwd > .5 ? 1 : 0; car.steer = 0; car.parked = true; car.step(dt, C, true); continue;
      }
      car.parked = false;
      let tx = T.x + (T.vx || 0) * Math.min(1, dist / 40), tz = T.z + (T.vz || 0) * Math.min(1, dist / 40);
      if (c.goal) {
        // a car running somewhere plans once, from the junction ahead of it, and keeps to that route (re-planning every few seconds
        // from the nearest junction flipped it between carriageways and sent it in circles); it re-plans only when knocked off it
        c.replan -= dt;
        const off = c.pts && c.wi > 0 ? segDist(car.x, car.z, c.pts[c.wi - 1][0], c.pts[c.wi - 1][1], c.pts[c.wi][0], c.pts[c.wi][1]).d : 0;
        if (!c.pts || (off > 30 && c.replan <= 0)) {
          c.replan = 3;
          const { node, lead } = aheadNode(C, car), to = c.goal.node ?? nearestNode(C, T.x, T.z);
          const r = route(C, node, to, true, 40000) || route(C, node, to, false, 40000);
          c.pts = lead.slice(); c.wi = 0;
          if (r) for (const { e, d } of r) { const P = C.edges[e].pts; for (const q of d > 0 ? P : P.slice().reverse()) c.pts.push(q); }
          if (!c.pts.length) c.pts = null;
        }
        if (c.pts) {
          while (c.wi < c.pts.length - 1 && Math.hypot(c.pts[c.wi][0] - car.x, c.pts[c.wi][1] - car.z) < 12) c.wi++;
          [tx, tz] = c.pts[c.wi];
        }
      } else if (dist > 70 && !c.direct) { // direct: inside the air base, where there are no streets
        const q = this.way(c, T, dt); if (q) [tx, tz] = q;
      }
      const diff = wrap(Math.atan2(tz - car.z, tx - car.x) - car.a), fwd = car.fwd;
      // close in, then match the player's speed and stop a car length away to box them in, rather than shoving them along
      const vt = Math.min(c.vmax || 99, dist < 16 && !c.goal ? Math.max(0, player.speed + (dist - 7) * 1.2) : 8 + 34 * Math.max(0, 1 - Math.abs(diff) / 1.1));
      if (c.revT > 0) { c.revT -= dt; car.throttle = 0; car.brake = 1; car.steer = -Math.sign(diff); }
      else {
        car.steer = clamp(diff * 2.4, -1, 1); car.throttle = fwd < vt ? 1 : 0; car.brake = fwd > vt + (dist < 16 ? 1 : 4) ? 1 : 0;
        c.stuckT = car.speed < 1.5 && dist > 16 ? c.stuckT + dt : 0;
        if (c.stuckT > 1.3) { c.stuckT = 0; c.revT = 1.2; }
      }
      car.hand = false;
      car.step(dt, C, c.direct || C.hard(car.x, car.z));
      if (C.inWater(car.x, car.z)) c.sunk = true;
    }
    this.list = this.list.filter(c => {
      const far = !c.keep && Math.hypot(c.car.x - player.x, c.car.z - player.z) > (c.active ? c.reach || 700 : 260);
      if (far || c.sunk) c.car.dispose(this.scene);
      return !far && !c.sunk;
    });
  }
  clear() { for (const c of this.list) c.car.dispose(this.scene); this.list = []; }
}

// the junction a car is driving towards, and the road points between it and there
function aheadNode(C, car) {
  const r = C.roadAt(car.x, car.z, 4);
  if (!r) return { node: nearestNode(C, car.x, car.z), lead: [] };
  const E = C.edges[r.e], P = E.pts, [ax, az] = P[r.seg], [bx, bz] = P[r.seg + 1];
  return (bx - ax) * Math.cos(car.a) + (bz - az) * Math.sin(car.a) >= 0 ? { node: E.b, lead: P.slice(r.seg + 1) } : { node: E.a, lead: P.slice(0, r.seg + 1).reverse() };
}

// how much faster A was closing on B than B on A, before they touched: over 0 means A did the hitting
function fault(A, B) { const dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz) || 1; return ((A.vx + B.vx) * dx + (A.vz + B.vz) * dz) / d; }
// all the car-to-car contacts this frame: [{a, b, impact, fault}] (a is the player's car when it is involved)
// mine: the player's car first, then any cars the player has left parked
export function collideAll(mine, traffic, police) {
  const hits = [], dyn = [...mine, ...police.list.map(c => c.car)];
  for (let i = 0; i < dyn.length; i++) {
    for (const t of traffic.list) { const f = fault(dyn[i], t.car), imp = collideCars(dyn[i], t.car); if (imp > 0) { traffic.loosen(t); hits.push({ a: dyn[i], b: t.car, impact: imp, fault: f, traffic: t }); } }
    for (let j = i + 1; j < dyn.length; j++) { const f = fault(dyn[i], dyn[j]), imp = collideCars(dyn[i], dyn[j]); if (imp > 0) hits.push({ a: dyn[i], b: dyn[j], impact: imp, fault: f }); }
  }
  return hits;
}
