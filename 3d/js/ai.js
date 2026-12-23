// Traffic (drives the real road graph, on the left like Singapore) and police chasers.
import { edgePose, route, nearestNode, rand, segDist } from './city.js';
import { Car, collideCars } from './car.js';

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

export class Traffic {
  constructor(C, scene, max) {
    Object.assign(this, { C, scene, max, list: [], spawnEdges: mainNetwork(C), nextId: 1 });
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
  spawn(px, pz, police) {
    const C = this.C;
    for (let tries = 0; tries < 12; tries++) {
      const ei = this.spawnEdges[Math.floor(rand() * this.spawnEdges.length)], e = C.edges[ei];
      const dir = e.o ? 1 : rand() < .5 ? 1 : -1, s = rand() * e.len, pref = rand(), off = laneOff(e, pref);
      const p = edgePose(C, ei, s, dir, off), d = Math.hypot(p.x - px, p.z - pz);
      if (d < 160 || d > 460) continue;
      if (this.list.some(o => Math.abs(o.car.x - p.x) < 14 && Math.abs(o.car.z - p.z) < 14)) continue;
      const car = new Car(police ? 'police' : rand() < .17 ? 'bike' : rand() < .18 ? 'taxi' : rand() < .12 ? 'van' : 'sedan', police ? '#f2f2f2' : rand() < .18 ? '#2a2a7a' : COLORS[Math.floor(rand() * COLORS.length)], this.scene);
      car.place(p.x, p.z, p.a);
      const t = { car, ei, dir, s, pref, off, v: SPEED[e.k] * .6, vmax: SPEED[e.k] * (.85 + rand() * .25), next: null, cx: 0, cz: 0, loose: false, id: this.nextId++, police, gone: false, stopT: 0 };
      this.list.push(t);
      return t;
    }
    return null;
  }
  // others: every other car that traffic should not drive into (player and chasers)
  update(dt, player, others) {
    const C = this.C;
    for (let n = 0; n < 3 && this.list.length < this.max; n++) this.spawn(player.x, player.z, rand() < .1);
    for (const t of this.list) {
      const car = t.car;
      const far = Math.hypot(car.x - player.x, car.z - player.z);
      if (far > 560 || (t.stopT > 12 && far > 120)) { t.gone = true; continue; } // out of range, or stuck behind something out of sight
      car.kin = !t.loose; // on rails in its lane (people don't need to jump out of its way)
      if (t.loose) { car.throttle = 0; car.brake = 1; car.hand = false; car.steer = 0; car.step(dt, C, true); continue; }
      let e = C.edges[t.ei];
      if (!t.next) t.next = this.pickNext(t);
      let vt = t.vmax;
      const rem = e.len - t.s;
      if (t.next && rem < 28) {
        const turn = Math.abs(wrap(startHeading(C, t.next.e, t.next.d) - endHeading(C, t.ei, t.dir)));
        if (turn > .5) vt = Math.min(vt, 5 + 7 * (1 - turn / Math.PI) + rem * .35);
      }
      if (!t.next) vt = Math.min(vt, Math.max(0, rem - 4) * .5);
      // keep a gap to whatever is ahead in this lane; at crossings the car with the lower id goes first
      const hx = Math.cos(car.a), hz = Math.sin(car.a);
      const ahead = o => {
        const dx = o.x - car.x, dz = o.z - car.z, f = dx * hx + dz * hz;
        if (f <= 0 || f > 38) return;
        const lat = Math.abs(-dx * hz + dz * hx);
        if (lat > 2.7) return;
        vt = Math.min(vt, Math.max(0, (f - 7.5) * .85));
      };
      for (const o of others) ahead(o);
      for (const o of this.list) {
        if (o === t || o.gone) continue;
        const oc = o.car, dx = oc.x - car.x, dz = oc.z - car.z;
        if (Math.abs(dx) > 40 || Math.abs(dz) > 40) continue;
        const same = Math.cos(oc.a - car.a);
        if (same > .5 || o.loose) ahead(oc);
        else if (same > -.5 && o.id < t.id) { const f = dx * hx + dz * hz; if (f > 0 && f < 16 && Math.abs(-dx * hz + dz * hx) < 9) vt = Math.min(vt, Math.max(0, (f - 8) * .6)); }
      }
      const was = t.v;
      t.v += clamp(vt - t.v, -9 * dt, 3.2 * dt);
      t.stopT = t.v < .3 ? t.stopT + dt : 0;
      t.s += t.v * dt;
      while (t.s >= e.len) {
        if (!t.next) { t.gone = true; break; }
        const prev = edgePose(C, t.ei, e.len, t.dir, t.off);
        t.s -= e.len; t.ei = t.next.e; t.dir = t.next.d; e = C.edges[t.ei]; t.off = laneOff(e, t.pref); t.next = null;
        const now = edgePose(C, t.ei, 0, t.dir, t.off);
        t.cx += prev.x - now.x; t.cz += prev.z - now.z; // glide across the junction instead of jumping lanes
      }
      if (t.gone) continue;
      const p = edgePose(C, t.ei, t.s, t.dir, t.off), k = Math.exp(-4 * dt);
      t.cx *= k; t.cz *= k;
      car.a += wrap(p.a - car.a) * Math.min(1, dt * 7);
      car.x = p.x + t.cx; car.z = p.z + t.cz;
      car.vx = Math.cos(car.a) * t.v; car.vz = Math.sin(car.a) * t.v;
      car.mesh.userData.brake.visible = t.v < was - .02 || t.v < .5;
      car.sync();
    }
    this.list = this.list.filter(t => { if (t.gone) t.car.dispose(this.scene); return !t.gone; });
  }
  loosen(t) { if (!t.loose) { t.loose = true; t.car.steerNow = 0; } }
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
  update(dt, player, heat) {
    const C = this.C;
    for (const c of this.list) {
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
        if (c.pts) {
          while (c.wi < c.pts.length - 1 && Math.hypot(c.pts[c.wi][0] - car.x, c.pts[c.wi][1] - car.z) < 12) c.wi++;
          [tx, tz] = c.pts[c.wi];
        }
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
      const far = !c.keep && Math.hypot(c.car.x - player.x, c.car.z - player.z) > (c.active ? 700 : 260);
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
