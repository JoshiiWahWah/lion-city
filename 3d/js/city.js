// The real city from OpenStreetMap: lookups (road graph, collision, water) and the 3D meshes.
// World frame: x east, y up, z south, metres. Map data arrives in decimetres.
import * as THREE from 'three';
import { LIGHT, lightUniforms, lit, wetMaterial, NOMIRROR } from './shade.js';
import { buildBlocks } from './blocks.js';
import { Shops } from './shops.js';
import { plantTrees, KIND } from './greenery.js';

const CELL = 25; // metres, for the road and wall grids
const key = (ix, iz) => ix * 100003 + iz;
export const rand = (() => { let s = 20261214; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();

const pts2 = flat => { const r = []; for (let i = 0; i < flat.length; i += 2) r.push([flat[i] / 10, flat[i + 1] / 10]); return r; };
const area = ring => { let a = 0; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  const cx = ax + dx * t, cz = az + dz * t;
  return { d: Math.hypot(px - cx, pz - cz), t, cx, cz };
}
function inRing(x, z, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}
const inPoly = (x, z, poly) => inRing(x, z, poly.rings[0]) && !poly.rings.slice(1).some(h => inRing(x, z, h));

function polyIndex(list, cell) { // polygons with bounding boxes, bucketed on a coarse grid
  const grid = new Map();
  list.forEach((p, i) => {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const [x, z] of p.rings[0]) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    p.bb = [x0, z0, x1, z1];
    for (let ix = Math.floor(x0 / cell); ix <= Math.floor(x1 / cell); ix++)
      for (let iz = Math.floor(z0 / cell); iz <= Math.floor(z1 / cell); iz++) { const k = key(ix, iz); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
  });
  return (x, z) => {
    const c = grid.get(key(Math.floor(x / cell), Math.floor(z / cell))), i = c && c.find(i => { const b = list[i].bb; return x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && inPoly(x, z, list[i]); });
    return i === undefined ? null : list[i]; // the polygon the point is in
  };
}
const toPoly = o => ({ rings: [pts2(o.p), ...(o.h || []).map(pts2)] });

// the main map plus its add-on (outskirts.json: Clementi and the air base), which numbers its corners and names after the map's
export function joinMaps(d, o) {
  if (d.nodes.length !== o.after[0] || d.names.length !== o.after[1] || d.edges.length !== o.after[2]) throw new Error('outskirts.json was made for another lion-city.json');
  for (const i in o.cut) Object.assign(d.edges[i], o.cut[i]); // streets that gain a junction where new ones join
  for (const k of ['nodes', 'names', 'edges', 'buildings', 'paths', 'water', 'green', 'plaza', 'deck']) d[k] = d[k].concat(o[k]);
  return Object.assign(d, { bounds: o.bounds, zones: o.zones, air: o.air });
}

// ------------------------------------------------------------------ lookups
export function loadCity(data) {
  const [bx0, bz0, bx1, bz1] = data.bounds.map(v => v / 10);
  const C = { data, bounds: { x0: bx0, z0: bz0, x1: bx1, z1: bz1 }, names: data.names };
  // the parts of the map you can go to (left, top, right, bottom); past their edges there is nothing but bare ground
  C.zones = (data.zones || [data.bounds]).map(z => z.map(v => v / 10)); C.rooms = []; // rooms: the clubs' insides, off the map (venues.js)
  C.air = data.air && { fence: pts2(data.air.fence), runway: pts2(data.air.runway) };
  const within = (z, x, y, m) => x > z[0] + m && x < z[2] - m && y > z[1] + m && y < z[3] - m;
  C.inPlay = (x, z, m = 5) => C.zones.some(q => within(q, x, z, m)) || C.rooms.some(q => within(q, x, z, 0));
  C.hold = o => { // the edge of the map is a wall: back inside the nearest part, with a bounce
    if (C.inPlay(o.x, o.z)) return;
    let best = null; for (const q of C.zones) { const x = Math.max(q[0] + 5.01, Math.min(q[2] - 5.01, o.x)), z = Math.max(q[1] + 5.01, Math.min(q[3] - 5.01, o.z)), d = Math.hypot(x - o.x, z - o.z); if (!best || d < best.d) best = { x, z, d }; }
    if (best.x !== o.x) o.vx *= -.3; if (best.z !== o.z) o.vz *= -.3; o.x = best.x; o.z = best.z;
  };
  const [lat0, lon0] = data.origin, [kx, kz] = data.k;
  C.toXZ = (lat, lon) => [(lon - lon0) * kx, -(lat - lat0) * kz];
  C.nodes = data.nodes.map(([x, z]) => [x / 10, z / 10]);
  C.edges = data.edges.map((e, i) => {
    const pts = pts2(e.p), cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { i, a: e.a, b: e.b, pts, cum, len: cum[cum.length - 1] || .01, w: e.w, k: e.k, o: e.o, name: e.n >= 0 ? data.names[e.n] : '', br: e.br, l: e.l, ln: e.ln };
  });
  C.out = C.nodes.map(() => []); C.und = C.nodes.map(() => []);
  C.edges.forEach((e, i) => {
    C.und[e.a].push({ e: i, d: 1 }); C.und[e.b].push({ e: i, d: -1 });
    C.out[e.a].push({ e: i, d: 1 }); if (!e.o) C.out[e.b].push({ e: i, d: -1 });
  });
  // road grid: every road segment, for "am I on a road", names and the water test
  C.roadGrid = new Map();
  C.edges.forEach((e, ei) => {
    for (let i = 1; i < e.pts.length; i++) {
      const [ax, az] = e.pts[i - 1], [bx, bz] = e.pts[i], r = e.w / 2 + 2;
      for (let ix = Math.floor((Math.min(ax, bx) - r) / CELL); ix <= Math.floor((Math.max(ax, bx) + r) / CELL); ix++)
        for (let iz = Math.floor((Math.min(az, bz) - r) / CELL); iz <= Math.floor((Math.max(az, bz) + r) / CELL); iz++) {
          const k = key(ix, iz); (C.roadGrid.get(k) || C.roadGrid.set(k, []).get(k)).push([ax, az, bx, bz, e.w / 2, ei, i - 1]);
        }
    }
  });
  C.roadAt = roadAtFn(C);
  // buildings: walls you can hit (only parts that reach the ground), and an inside test
  C.buildings = data.buildings.map(b => ({ rings: [pts2(b.p), ...(b.h || []).map(pts2)], h: b.y[0], mh: b.y[1], c: b.c, n: b.n }));
  // a few link bridges are mapped as if they reached the ground, right across a street: lift them so you drive underneath
  const low = polyIndex(C.buildings.filter(b => b.mh <= 2.5), 50);
  for (const e of C.edges) if (e.k <= 5) for (let i = 1; i < e.pts.length; i++) {
    const [ax, az] = e.pts[i - 1], [bx, bz] = e.pts[i], n = Math.ceil(Math.hypot(bx - ax, bz - az));
    for (let j = 0; j < n; j++) { const b = low(ax + (bx - ax) * (j + .5) / n, az + (bz - az) * (j + .5) / n); if (b && b.mh <= 2.5) b.mh = Math.min(5.2, Math.max(4, b.h - 3)); }
  }
  C.wallGrid = new Map();
  const addWall = (ax, az, bx, bz) => {
    for (let ix = Math.floor((Math.min(ax, bx) - 3) / CELL); ix <= Math.floor((Math.max(ax, bx) + 3) / CELL); ix++)
      for (let iz = Math.floor((Math.min(az, bz) - 3) / CELL); iz <= Math.floor((Math.max(az, bz) + 3) / CELL); iz++) {
        const k = key(ix, iz); (C.wallGrid.get(k) || C.wallGrid.set(k, []).get(k)).push([ax, az, bx, bz]);
      }
  };
  C.addWall = addWall;
  C.ray = (x, z, dx, dz, max) => { // metres to the first wall along (dx, dz), a unit direction, or max
    let best = max; const seen = new Set();
    for (let s = 0; s <= best + 8; s += 8) for (const w of C.wallGrid.get(key(Math.floor((x + dx * s) / CELL), Math.floor((z + dz * s) / CELL))) || []) {
      if (seen.has(w)) continue; seen.add(w);
      const ex = w[2] - w[0], ez = w[3] - w[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
      const qx = w[0] - x, qz = w[1] - z, t = (qx * ez - qz * ex) / den, u = (qx * dz - qz * dx) / den;
      if (t > .05 && t < best && u >= 0 && u <= 1) best = t;
    }
    return best;
  };
  let tops = null; // the highest roof over a point (0 in the open), for things that fly; indexed the first time it's asked for
  C.topAt = (x, z) => {
    if (!tops) { tops = new Map(); C.buildings.forEach(b => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [px, pz] of b.rings[0]) { x0 = Math.min(x0, px); z0 = Math.min(z0, pz); x1 = Math.max(x1, px); z1 = Math.max(z1, pz); }
      for (let ix = Math.floor(x0 / 50); ix <= Math.floor(x1 / 50); ix++) for (let iz = Math.floor(z0 / 50); iz <= Math.floor(z1 / 50); iz++) { const k = key(ix, iz); (tops.get(k) || tops.set(k, []).get(k)).push(b); } }); }
    let h = 0; for (const b of tops.get(key(Math.floor(x / 50), Math.floor(z / 50))) || []) if (b.h > h && inPoly(x, z, b)) h = b.h;
    return h;
  };
  for (const b of C.buildings) {
    if (b.mh > 2.5) continue;
    for (const ring of b.rings) for (let i = 0; i < ring.length; i++) { const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length]; addWall(ax, az, bx, bz); }
  }
  C.inBuilding = polyIndex(C.buildings.filter(b => b.mh <= 2.5), 50);
  C.water = data.water.map(toPoly); C.decks = data.deck.map(toPoly);
  const inWaterPoly = polyIndex(C.water, 100), onDeck = polyIndex(C.decks, 100);
  C.green = data.green.map(toPoly); C.inGreen = polyIndex(C.green, 100);
  C.plaza = data.plaza.map(toPoly);
  C.paths = data.paths.map(p => ({ pts: pts2(p.p), w: p.w, br: p.br }));
  C.inWater = (x, z) => inWaterPoly(x, z) && !onDeck(x, z) && C.roadAt(x, z, 1.5) === null;
  // pavements: OpenStreetMap maps footpaths along only some streets, so every ordinary street (trunk down to residential, at
  // ground level, not a bridge) gets one on each side, 1.4 m past the kerb, cut wherever it would meet a building, water,
  // another road or a mapped footpath. People walk them, and they're drawn like the mapped ones.
  const PC = 20, pathGrid = new Map();
  for (const p of C.paths) for (let i = 1; i < p.pts.length; i++) {
    const [ax, az] = p.pts[i - 1], [bx, bz] = p.pts[i];
    for (let ix = Math.floor(Math.min(ax, bx) / PC) - 1; ix <= Math.floor(Math.max(ax, bx) / PC) + 1; ix++)
      for (let iz = Math.floor(Math.min(az, bz) / PC) - 1; iz <= Math.floor(Math.max(az, bz) / PC) + 1; iz++) { const k = key(ix, iz); (pathGrid.get(k) || pathGrid.set(k, []).get(k)).push([ax, az, bx, bz, p.w / 2]); }
  }
  const nearPath = (x, z) => (pathGrid.get(key(Math.floor(x / PC), Math.floor(z / PC))) || []).some(q => segDist(x, z, q[0], q[1], q[2], q[3]).d < q[4] + 2);
  for (const e of C.edges) {
    if (e.k < 1 || e.k > 5 || e.br || e.l) continue;
    for (const side of [1, -1]) {
      const L = offsetLine(e.pts, side * (e.w / 2 + 1.4)); let run = [];
      const flush = () => { if (run.length >= 3) C.paths.push({ pts: run, w: 2.2, br: 0 }); run = []; };
      for (let i = 1; i < L.length; i++) {
        const [ax, az] = L[i - 1], [bx, bz] = L[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 5));
        for (let j = i === 1 ? 0 : 1; j <= n; j++) {
          const x = ax + (bx - ax) * j / n, z = az + (bz - az) * j / n;
          if (C.inBuilding(x, z) || C.inWater(x, z) || C.roadAt(x, z, .4) || nearPath(x, z)) flush(); else run.push([x, z]);
        }
      }
      flush();
    }
  }
  pathGrid.clear(); // only needed to place the pavements
  // parapets where bridges cross water, so a car can't slide off a bridge into the bay (kept 5 m clear of each end for side roads)
  C.parapets = [];
  for (const e of C.edges) {
    if (!e.br || e.len < 14) continue;
    for (const side of [1, -1]) {
      const L = offsetLine(e.pts, side * (e.w / 2 + .35)), cum = [0];
      for (let i = 1; i < L.length; i++) cum.push(cum[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
      const tot = cum[cum.length - 1];
      for (let i = 1; i < L.length; i++) {
        const sl = cum[i] - cum[i - 1]; if (sl < .1) continue;
        const t0 = Math.max(0, (5 - cum[i - 1]) / sl), t1 = Math.min(1, (tot - 5 - cum[i - 1]) / sl);
        if (t1 <= t0) continue;
        const [px, pz] = L[i - 1], [qx, qz] = L[i];
        const ax = px + (qx - px) * t0, az = pz + (qz - pz) * t0, bx = px + (qx - px) * t1, bz = pz + (qz - pz) * t1;
        if (!inWaterPoly((ax + bx) / 2, (az + bz) / 2)) continue;
        const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 3), at = j => [ax + (bx - ax) * j / n, az + (bz - az) * j / n];
        for (let j = 0, from = 0; j <= n; j++) { // leave a gap where another road crosses
          const [mx, mz] = at(j + .5); if (j < n && !C.roadAt(mx, mz, .3)) continue;
          if (j > from) { const u = at(from), v = at(j); C.parapets.push([...u, ...v]); addWall(...u, ...v); } from = j + 1;
        }
      }
    }
  }
  return C;
}

// nearest road segment that (x, z) is on, allowing `slack` metres past its edge; null if none
export function roadAtFn(C) {
  return (x, z, slack = 0) => {
    const c = C.roadGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!c) return null;
    let best = null;
    for (const s of c) {
      const r = segDist(x, z, s[0], s[1], s[2], s[3]);
      const over = r.d - s[4];
      if (over <= slack && (!best || over < best.over)) best = { over, d: r.d, e: s[5], seg: s[6], t: r.t, cx: r.cx, cz: r.cz };
    }
    return best;
  };
}

export function wallContacts(C, x, z, r, out) {
  out.length = 0;
  const seen = new Set();
  for (let ix = Math.floor((x - r) / CELL); ix <= Math.floor((x + r) / CELL); ix++)
    for (let iz = Math.floor((z - r) / CELL); iz <= Math.floor((z + r) / CELL); iz++) {
      const c = C.wallGrid.get(key(ix, iz));
      if (!c) continue;
      for (const s of c) {
        if (seen.has(s)) continue; seen.add(s);
        const q = segDist(x, z, s[0], s[1], s[2], s[3]);
        if (q.d < r && q.d > 1e-6) out.push({ nx: (x - q.cx) / q.d, nz: (z - q.cz) / q.d, pen: r - q.d });
      }
    }
  return out;
}

// position on an edge: s metres from the start of travel, dir +1 (a->b) or -1, off metres to the LEFT of travel
export function edgePose(C, ei, s, dir, off) {
  const e = C.edges[ei], L = e.len, u = Math.max(0, Math.min(L, dir > 0 ? s : L - s));
  let i = 1; while (i < e.pts.length - 1 && e.cum[i] < u) i++;
  const [ax, az] = e.pts[i - 1], [bx, bz] = e.pts[i], sl = (e.cum[i] - e.cum[i - 1]) || 1e-6, t = (u - e.cum[i - 1]) / sl;
  let dx = (bx - ax) / sl, dz = (bz - az) / sl;
  if (dir < 0) { dx = -dx; dz = -dz; }
  const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
  return { x: x + dz * off, z: z - dx * off, a: Math.atan2(dz, dx) }; // left of heading (dx,dz) is (dz,-dx)
}

class Heap { constructor() { this.a = []; } push(n, p) { const a = this.a; a.push([p, n]); let i = a.length - 1; while (i) { const j = (i - 1) >> 1; if (a[j][0] <= a[i][0]) break; [a[i], a[j]] = [a[j], a[i]]; i = j; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; } } return top[1]; }
  get size() { return this.a.length; } }

// shortest path between graph nodes: list of {e, d}; directed respects one-way streets
export function route(C, from, to, directed = true, limit = 60000) {
  if (from === to) return [];
  const adj = directed ? C.out : C.und, N = C.nodes, [tx, tz] = N[to];
  const g = new Map([[from, 0]]), prev = new Map(), open = new Heap(); open.push(from, 0);
  let n = 0;
  while (open.size && n++ < limit) {
    const u = open.pop();
    if (u === to) break;
    const gu = g.get(u);
    for (const { e, d } of adj[u]) {
      const E = C.edges[e], v = d > 0 ? E.b : E.a, gv = gu + E.len + (E.k >= 6 ? E.len : 0);
      if (gv < (g.get(v) ?? 1e18)) { g.set(v, gv); prev.set(v, { u, e, d }); open.push(v, gv + Math.hypot(N[v][0] - tx, N[v][1] - tz)); }
    }
  }
  if (!prev.has(to)) return null;
  const path = []; for (let v = to; v !== from;) { const p = prev.get(v); path.push({ e: p.e, d: p.d }); v = p.u; }
  return path.reverse();
}

export function nearestNode(C, x, z, needOut = false) {
  let best = -1, bd = 1e18;
  C.nodes.forEach(([nx, nz], i) => { if (needOut && !C.out[i].length) return; const d = (nx - x) ** 2 + (nz - z) ** 2; if (d < bd) { bd = d; best = i; } });
  return best;
}

export function glowTexture(inner = 'rgba(255,220,170,1)') {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, inner); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ------------------------------------------------------------------ geometry helpers
class Buf { // growable Float32Array
  constructor() { this.a = new Float32Array(3072); this.n = 0; }
  put(v) {
    if (this.n + v.length > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
    for (let i = 0; i < v.length; i++) this.a[this.n++] = v[i];
  }
}
const Z2 = [0, 0];
function dropArray() { this.array = null; } // once on the GPU the CPU copy is dead weight (main.js reloads if the GPU context is lost)
export class Builder { // flat triangles: positions, plus road coordinates or colours when a mesh needs them
  constructor() { this.p = new Buf(); this.u = new Buf(); this.c = new Buf(); }
  tri(a, b, c, ua, ub, uc, col) {
    this.p.put(a); this.p.put(b); this.p.put(c);
    if (ua) { this.u.put(ua); this.u.put(ub || Z2); this.u.put(uc || Z2); }
    if (col) { this.c.put(col); this.c.put(col); this.c.put(col); }
  }
  get empty() { return !this.p.n; }
  geometry(ox = 0, oz = 0) {
    const geo = new THREE.BufferGeometry(), put = (name, B, size) => B.n && geo.setAttribute(name, new THREE.BufferAttribute(B.a.slice(0, B.n), size).onUpload(dropArray));
    for (let i = 0; i < this.p.n; i += 3) { this.p.a[i] -= ox; this.p.a[i + 2] -= oz; }
    put('position', this.p, 3); put('uv', this.u, 2); put('color', this.c, 3);
    geo.computeBoundingSphere(); this.p = this.u = this.c = null;
    return geo;
  }
}
function joinNormal(pts, i) { // unit left normal at vertex i and its mitre factor
  const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
  let d1x = p[0] - a[0], d1z = p[1] - a[1], d2x = b[0] - p[0], d2z = b[1] - p[1];
  const l1 = Math.hypot(d1x, d1z) || 1, l2 = Math.hypot(d2x, d2z) || 1;
  d1x /= l1; d1z /= l1; d2x /= l2; d2z /= l2;
  if (i === 0) { d1x = d2x; d1z = d2z; } if (i === pts.length - 1) { d2x = d1x; d2z = d1z; }
  let nx = d1z + d2z, nz = -d1x - d2x; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
  return [nx, nz, Math.min(2.5, 1 / Math.max(.2, nx * d1z - nz * d1x))];
}
function lapped(pts) { // 12 cm longer at both ends, so no hairline of ground shows where two pieces of road meet
  const past = (p, q) => { const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1; return [p[0] + (p[0] - q[0]) / l * .12, p[1] + (p[1] - q[1]) / l * .12]; }, n = pts.length;
  return n < 2 ? pts : [past(pts[0], pts[1]), ...pts.slice(1, -1), past(pts[n - 1], pts[n - 2])];
}
export function ribbon(B, pts, hw, y, uScale, col) { // flat strip along a polyline, mitred joins
  if (pts.length < 2) return;
  const L = [], R = [], U = [0];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], [nx, nz, m] = joinNormal(pts, i);
    L.push([p[0] + nx * hw * m, y, p[1] + nz * hw * m]); R.push([p[0] - nx * hw * m, y, p[1] - nz * hw * m]);
    if (i) U.push(U[i - 1] + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) / uScale);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    B.tri(L[i], R[i], L[i + 1], [U[i], 0], [U[i], 1], [U[i + 1], 0], col);
    B.tri(R[i], R[i + 1], L[i + 1], [U[i], 1], [U[i + 1], 1], [U[i + 1], 0], col);
  }
}
function offsetLine(pts, off) { // polyline shifted to the left by off metres
  return pts.map((p, i) => { const [nx, nz, m] = joinNormal(pts, i); return [p[0] + nx * off * m, p[1] + nz * off * m]; });
}
export function dashes(B, pts, hw, y, dash, gap, trim0, trim1, col) { // dashed (gap > 0) or solid line along a polyline
  let total = 0; const cum = [0];
  for (let i = 1; i < pts.length; i++) { total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); cum.push(total); }
  const at = s => { let i = 1; while (i < pts.length - 1 && cum[i] < s) i++; const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; };
  const step = gap > 0 ? dash + gap : 6;
  for (let s = trim0; s < total - trim1 - .5; s += step) {
    const e = Math.min(total - trim1, s + (gap > 0 ? dash : step));
    const seg = [at(s)]; for (let i = 1; i < pts.length - 1; i++) if (cum[i] > s && cum[i] < e) seg.push(pts[i]); seg.push(at(e));
    ribbon(B, seg, hw, y, 1, col);
  }
}
function shapesOf(polys) { // THREE shapes in the x/-z plane (rotate -90 deg about x to lay them flat)
  return polys.filter(p => p.rings[0].length >= 3).map(p => {
    const s = new THREE.Shape(p.rings[0].map(([x, z]) => new THREE.Vector2(x, -z)));
    for (const h of p.rings.slice(1)) if (h.length >= 3) s.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
    return s;
  });
}
function flatMesh(polys, y, mat) {
  const geo = new THREE.ShapeGeometry(shapesOf(polys)); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat); m.position.y = y; m.layers.set(NOMIRROR); return m;
}

// ------------------------------------------------------------------ meshes
export function buildCityMeshes(C, scene, q) {
  const root = new THREE.Group(); scene.add(root);
  const { x0, z0, x1, z1 } = C.bounds, W = x1 - x0, H = z1 - z0;
  const limited = [], upTo = (m, x, z, far) => { limited.push([m, x, z, far]); return m; }; // things too fine to see from afar are only drawn within `far` metres
  const flat = (geo, mat, x = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, 0, z); m.layers.set(NOMIRROR); root.add(m); return m; };
  flat(new THREE.PlaneGeometry(W + 6000, H + 6000).rotateX(-Math.PI / 2), wetMaterial('bare'), (x0 + x1) / 2, (z0 + z1) / 2);
  root.add(flatMesh(C.green, .06, wetMaterial('grass', 2)), flatMesh(C.plaza, .07, wetMaterial('plaza', 3)));
  // footpaths, roads, road paint and buildings go in square chunks, so the ones off screen are skipped; each chunk is built and let go in turn
  const byChunk = (list, at, CH = 500) => {
    const m = new Map();
    for (const it of list) { const [x, z] = at(it), k = key(Math.floor(x / CH), Math.floor(z / CH)); (m.get(k) || m.set(k, []).get(k)).push(it); }
    return [...m.values()];
  };
  const mid = (p, CH = 500) => [(Math.floor(p[0] / CH) + .5) * CH, (Math.floor(p[1] / CH) + .5) * CH];
  const pathMat = wetMaterial('path', 4);
  for (const list of byChunk(C.paths, p => p.pts[0])) {
    const PB = new Builder(), o = mid(list[0].pts[0]);
    for (const p of list) ribbon(PB, p.pts, p.w / 2, p.br ? .17 : .09, 4);
    upTo(flat(PB.geometry(...o), pathMat, ...o), ...o, 1400);
  }
  root.add(flatMesh(C.decks, .16, wetMaterial('plaza', 5)));

  // roads and Singapore-style markings: white dashed lanes, stop lines, single yellow kerb lines, and raised kerbs (striped black and white on the main roads)
  const deg = C.und.map(a => a.length), WHITE = [.92, .92, .88], YELLOW = [.95, .66, .08], roadMat = wetMaterial('road', 6), paintMat = wetMaterial('paint', 8);
  const kerbMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: lightUniforms(),
    vertexShader: 'varying vec3 vWP; varying vec2 vU; void main() { vec4 w = modelMatrix * vec4(position, 1.); vWP = w.xyz; vU = uv; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vWP; varying vec2 vU; ${LIGHT}
      void main() { float d = length(cameraPosition - vWP), aa = clamp(d * uPx * 2., .01, .5), s = smoothstep(.25 - aa * .5, .25 + aa * .5, abs(fract(vU.x) - .5)), n = texture2D(uNoise, vec2(vWP.x + vWP.z, vWP.y) * .13).g;
        vec3 alb = vU.y > .5 ? mix(vec3(.035), vec3(.46, .45, .42), s) : vec3(.19, .185, .175); alb *= .65 + .5 * n;
        vec3 l = lampAt(vWP); gl_FragColor = vec4(fogged(alb * (uSkyA * .8 + l + movingLight(vWP, vec3(0., 1., 0.))), d, 0.), 1.); }` });
  for (const list of byChunk(C.edges, e => e.pts[0])) {
    const RB = new Builder(), MB = new Builder(), KB = new Builder(), o = mid(list[0].pts[0]);
    for (const e of list) {
      const y = .18 + Math.max(0, e.l) * .012;
      ribbon(RB, lapped(e.pts), e.w / 2, y, 10);
      if (e.k === 6) continue;
      const t0 = deg[e.a] >= 3 ? 8 : 0, t1 = deg[e.b] >= 3 ? 8 : 0, my = y + .03;
      dashes(MB, offsetLine(e.pts, e.w / 2 - .35), .07, my, 0, 0, t0, t1, YELLOW);
      dashes(MB, offsetLine(e.pts, -e.w / 2 + .35), .07, my, 0, 0, t0, t1, YELLOW);
      const lanes = e.ln || Math.max(1, Math.round(e.w / 3.4));
      if (!e.o && e.w >= 6) {
        if (e.w >= 13) for (const o2 of [.16, -.16]) dashes(MB, offsetLine(e.pts, o2), .06, my, 0, 0, t0, t1, WHITE); // double white line down the middle of wide two-way roads
        else dashes(MB, e.pts, .08, my, 3, 6, t0, t1, WHITE);
        const per = Math.max(1, Math.floor(lanes / 2));
        for (let i = 1; i < per; i++) { const o2 = (e.w / 2) * i / per; dashes(MB, offsetLine(e.pts, o2), .06, my, 3, 6, t0, t1, WHITE); dashes(MB, offsetLine(e.pts, -o2), .06, my, 3, 6, t0, t1, WHITE); }
      } else if (e.o && lanes >= 2) {
        for (let i = 1; i < lanes; i++) dashes(MB, offsetLine(e.pts, -e.w / 2 + e.w * i / lanes), .06, my, 3, 6, t0, t1, WHITE);
      }
      if (e.k <= 4 && e.len > 24 && !e.br) for (const [t, back] of [[t1, false], [t0, true]]) { // stop lines, across the lanes that arrive at the junction
        if (!t || (back && e.o)) continue;
        const P = edgePose(C, e.i, e.len - 8, back ? -1 : 1, 0), dx = Math.cos(P.a), dz = Math.sin(P.a), a = e.o ? -e.w / 2 + .5 : .3, b = e.w / 2 - .5; // left of travel is (dz, -dx)
        ribbon(MB, [[P.x + dz * a, P.z - dx * a], [P.x + dz * b, P.z - dx * b]], .16, my, 1, WHITE);
      }
      if (e.k <= 5) for (const side of [1, -1]) { // kerbs, left out where another road joins
        const L = offsetLine(e.pts, side * (e.w / 2 + .14)), v = e.k <= 2 ? 1 : 0; let run = [], u = 0;
        const flush = () => { if (run.length > 1) for (let i = 1; i < run.length; i++) { const [ax, az, au] = run[i - 1], [bx, bz, bu] = run[i], l = Math.hypot(bx - ax, bz - az) || 1, nx = (bz - az) / l * .12, nz = -(bx - ax) / l * .12, hy = y + .14;
          const q = (p1, p2, p3, p4) => { KB.tri(p1, p2, p3, [au, v], [bu, v], [bu, v]); KB.tri(p1, p3, p4, [au, v], [bu, v], [au, v]); };
          q([ax - nx, hy, az - nz], [bx - nx, hy, bz - nz], [bx + nx, hy, bz + nz], [ax + nx, hy, az + nz]); q([ax - nx, y - .12, az - nz], [bx - nx, y - .12, bz - nz], [bx - nx, hy, bz - nz], [ax - nx, hy, az - nz]); q([ax + nx, y - .12, az + nz], [bx + nx, y - .12, bz + nz], [bx + nx, hy, bz + nz], [ax + nx, hy, az + nz]); } run = []; };
        for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], [bx, bz] = L[i], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / 7)); let pend = null;
          for (let j = i === 1 ? 0 : 1; j <= n; j++) { const x = ax + (bx - ax) * j / n, z = az + (bz - az) * j / n; if (C.roadAt(x, z, .06)) { if (pend) { run.push(pend); pend = null; } flush(); } else if (!run.length || j === n) { run.push([x, z, (u + l * j / n) / 2]); pend = null; } else pend = [x, z, (u + l * j / n) / 2]; } u += l; }
        flush();
      }
    }
    flat(RB.geometry(...o), roadMat, ...o);
    if (!MB.empty) upTo(flat(MB.geometry(...o), paintMat, ...o), ...o, 950);
    if (!KB.empty) upTo(flat(KB.geometry(...o), kerbMat, ...o), ...o, 850);
  }
  // railings: bridge parapets (a concrete upstand with steel rails) and the promenades along the water, which also get low lamps
  const railMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, alphaToCoverage: q.samples > 0, uniforms: lightUniforms(),
    vertexShader: 'varying vec3 vWP; varying vec2 vU; void main() { vec4 w = modelMatrix * vec4(position, 1.); vWP = w.xyz; vU = uv; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vWP; varying vec2 vU; ${LIGHT}
      float bar(float x, float w, float a) { return clamp((w + a - abs(x)) / (2. * a), 0., 1.) * min(1., w / a); }
      void main() { float d = length(cameraPosition - vWP), a = max(d * uPx * .6, .002), y = vWP.y, wall = step(0., vU.y), px = clamp(fwidth(vU.x) * .6, a, .5);
        float post = bar(fract(vU.x / 1.8) * 1.8 - .9, .028, px), top = bar(y - 1.06, .035, a), c = max(top, post * step(y, 1.07)); for (int i = 0; i < 4; i++) c = max(c, bar(y - .30 - float(i) * .19, .011, a));
        float base = wall * step(y, .62); c = max(c, base); ${q.samples > 0 ? 'if (c < .02) discard;' : 'if (c < .4) discard; c = 1.;'}
        float n = texture2D(uNoise, vec2(vU.x, y) * .16).g, jn = 1. - .4 * smoothstep(.02 + px, .0, abs(fract(vU.x / 3.6) - .5) * 3.6); vec3 alb = mix(vec3(.10, .105, .115), vec3(.27, .265, .25) * (.6 + .6 * n) * jn * (.72 + .28 * smoothstep(.2, .6, y)), base);
        gl_FragColor = vec4(fogged(alb * (uSkyA * .75 + uSkyB + lampAt(vWP) * .8 + movingLight(vWP, vec3(0., 1., 0.))), d, y), c); }` });
  const PP = new Builder(), bollards = [];
  const rail = (ax, az, bx, bz, u, v, h) => { const l = Math.hypot(bx - ax, bz - az), t = [u, v], r = [u + l, v]; PP.tri([ax, .1, az], [bx, .1, bz], [bx, h, bz], t, r, r); PP.tri([ax, .1, az], [bx, h, bz], [ax, h, az], t, r, t); return u + l; };
  for (const [ax, az, bx, bz] of C.parapets) rail(ax, az, bx, bz, 0, 1, 1.12);
  const walk = new Set(), WC = 8, wk = (x, z) => key(Math.floor(x / WC), Math.floor(z / WC));
  for (const p of C.paths) for (let i = 1; i < p.pts.length; i++) { const [ax, az] = p.pts[i - 1], [bx, bz] = p.pts[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 4) || 1; for (let j = 0; j <= n; j++) walk.add(wk(ax + (bx - ax) * j / n, az + (bz - az) * j / n)); }
  const strolled = (x, z) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (walk.has(wk(x + i * WC, z + j * WC))) return true; return false; };
  for (const w of C.water) for (const ring of w.rings) { let u = 0, next = 6;
    for (let i = 0; i < ring.length; i++) { const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], l = Math.hypot(bx - ax, bz - az); if (l < .3) continue;
      const nx = (bz - az) / l, nz = -(bx - ax) / l, n = Math.max(1, Math.round(l / 5)), mx = (ax + bx) / 2, mz = (az + bz) / 2, s = inPoly(mx + nx * 1.5, mz + nz * 1.5, w) ? -1 : 1;
      for (let j = 0; j < n; j++, u += l / n) { const px = t => ax + (bx - ax) * t + nx * s * .5, pz = t => az + (bz - az) * t + nz * s * .5, x = px((j + .5) / n), z = pz((j + .5) / n);
        if (!C.inPlay(x, z, 15) || !strolled(x, z) || C.roadAt(x, z, .8) || C.inBuilding(x, z) || C.inWater(x + nx * s * 2, z + nz * s * 2)) continue;
        rail(px(j / n), pz(j / n), px((j + 1) / n), pz((j + 1) / n), u, -1, 1.12); if (u > next) { next = u + 11; bollards.push([x + nx * s * .4, z + nz * s * .4]); } } } }
  if (!PP.empty) root.add(new THREE.Mesh(PP.geometry(), railMat));

  const blocks = buildBlocks(C, root, byChunk), shops = new Shops({ C, root, list: blocks.shops, q }), fronts = new Set(); // paving along the shopfronts, and no trees in the way
  for (const list of byChunk(blocks.shops, s => s)) { const PB = new Builder(), o = mid(list[0]); for (const [x, z, nx, nz, bw] of list) { const h = bw / 2 + .02, at = (a, b) => [x + nz * a + nx * b, .09, z - nx * a + nz * b], [a, b, c, d] = [at(-h, -.1), at(h, -.1), at(h, 2.6), at(-h, 2.6)]; PB.tri(a, d, b); PB.tri(d, c, b); for (const k of [-h, 0, h]) for (const j of [.5, 2.4]) { const q = at(k, j); fronts.add(key(Math.round(q[0] / 2), Math.round(q[2] / 2))); } } upTo(flat(PB.geometry(...o), pathMat, ...o), ...o, 1400); }

  // street lamps along the roads: a tapering pole, a curved arm and a small bright head
  const lamps = [], lights = []; C.lamps = [];
  C.edges.forEach((e, ei) => {
    if (e.k > 5 && e.k !== 7) return;
    const step = e.k <= 2 ? 30 : 36, sides = e.w >= 10 ? [1, -1] : [1], warm = e.k <= 2 ? [1.75, 1.18, .66] : [1.6, .98, .46];
    for (const side of sides) for (let s = 8 + rand() * 10; s < e.len - 4; s += step) {
      const p = edgePose(C, ei, s, 1, side * (e.w / 2 + .9));
      if (C.inBuilding(p.x, p.z) || C.inWater(p.x, p.z) || C.roadAt(p.x, p.z, .2)) continue;
      const a = p.a + (side > 0 ? Math.PI / 2 : -Math.PI / 2); lamps.push([p.x, p.z, a]); lights.push([p.x + Math.cos(a) * 2.4, p.z + Math.sin(a) * 2.4, ...warm]);
    }
  });
  for (const [x, z] of bollards) lights.push([x, z, .42, .28, .13]);
  const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = n; return m; };
  const arm = new THREE.CatmullRomCurve3([[0, 0, 0], [0, 4, 0], [0, 7.6, 0], [.25, 8.7, 0], [1.1, 9.15, 0], [2.1, 9.2, 0]].map(p => new THREE.Vector3(...p)));
  const poleGeo = new THREE.TubeGeometry(arm, 10, .075, 5), headGeo = new THREE.SphereGeometry(1, 6, 4).scale(.42, .075, .17).translate(2.45, 9.13, 0);
  const poleMat = lit(new THREE.MeshStandardMaterial({ color: 0x3c4046, roughness: .5, metalness: .5 })), headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(26, 17.5, 9.5), fog: false });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S1 = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0), P3 = new THREE.Vector3();
  for (const list of byChunk(lamps, it => it, 400)) {
    const pole = inst(poleGeo, poleMat, list.length), head = inst(headGeo, headMat, list.length);
    list.forEach(([x, z, a], i) => { M.compose(P3.set(x, 0, z), Q.setFromAxisAngle(Y, -a), S1); pole.setMatrixAt(i, M); head.setMatrixAt(i, M); C.lamps.push({ x, z, a, i, batch: [pole, head] }); });
    pole.computeBoundingSphere(); head.computeBoundingSphere(); root.add(pole, head); const o = mid(list[0], 400); upTo(pole, ...o, 750); upTo(head, ...o, 2300);
  }

  // promenade lamps, never drawn smaller than a pixel or two so a far shore keeps its string of lights
  if (bollards.length) {
    const g = new THREE.InstancedBufferGeometry(), pq = new THREE.PlaneGeometry(2, 2); g.index = pq.index; g.setAttribute('position', pq.attributes.position); g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(bollards.flat()), 2)); g.instanceCount = bollards.length;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: lightUniforms(),
      vertexShader: 'attribute vec2 at; uniform float uPx; varying vec2 vQ; varying float vK, vD; void main() { vQ = position.xy; vec4 p = viewMatrix * vec4(at.x, 1.25, at.y, 1.); float d = -p.z, r = max(.16, d * uPx * 1.5); vK = .16 / r * .16 / r; vK = max(vK, .10); vD = d; p.xy += position.xy * r; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying vec2 vQ; varying float vK, vD; uniform float uFogD; void main() { float r = length(vQ); gl_FragColor = vec4(vec3(11., 7., 3.2) * vK * smoothstep(1., .5, r) * exp(-pow(vD * uFogD, 1.35)), 1.); }' }));
    m.frustumCulled = false; m.renderOrder = 6; root.add(m);
  }

  // rain trees: in parks and along the big roads. q.trees is per 13.4 km² (the Marina Bay slice it was tuned on); every park
  // and road gets its share, thinned evenly rather than filling the first ones listed
  const perArea = q.trees * Math.max(1, C.zones.reduce((s, r) => s + (r[2] - r[0]) * (r[3] - r[1]), 0) / 13.4e6), parkT = [], roadT = [], firefly = C.inGreen(...C.toXZ(1.3205, 103.7648)); // Firefly Park keeps all its trees: one of them hides something
  for (const g of C.green) {
    const [bx0, bz0, bx1, bz1] = g.bb, n = Math.min(60, Math.floor((bx1 - bx0) * (bz1 - bz0) / 500));
    if (g === firefly) { C.fireflyTrees = []; for (let i = 0; i < 400 && C.fireflyTrees.length < 26; i++) { const x = bx0 + rand() * (bx1 - bx0), z = bz0 + rand() * (bz1 - bz0); if (inPoly(x, z, g) && !C.inBuilding(x, z) && !C.roadAt(x, z, 3) && !C.fireflyTrees.some(t => Math.hypot(t[0] - x, t[1] - z) < 9)) C.fireflyTrees.push([x, z]); } continue; }
    for (let i = 0; i < n * 3; i++) {
      const x = bx0 + rand() * (bx1 - bx0), z = bz0 + rand() * (bz1 - bz0);
      if (inPoly(x, z, g) && !C.inBuilding(x, z) && !C.roadAt(x, z, 2)) parkT.push([x, z]);
    }
  }
  C.edges.forEach((e, ei) => {
    if (e.k > 4 || e.br || e.l) return;
    for (const side of [1, -1]) for (let s = 6 + rand() * 6; s < e.len - 6; s += e.k <= 2 ? 11 : 14) {
      const p = edgePose(C, ei, s, 1, side * (e.w / 2 + 3.5));
      if (!C.inBuilding(p.x, p.z) && !C.inWater(p.x, p.z) && !C.roadAt(p.x, p.z, 1.2)) roadT.push([p.x, p.z]);
    }
  });
  const thin = (list, n) => list.length <= n ? list : list.filter(() => rand() < n / list.length);
  const trees = [...(C.fireflyTrees || []), ...thin(parkT, perArea), ...thin(roadT, perArea * 3)]; for (const [x, z] of C.single || []) if (!C.inBuilding(x, z) && !C.roadAt(x, z, 1.2) && !C.inWater(x, z)) trees.push([x, z]); /* single: trees mapped one by one */
  const plots = new Set(); C.trees = trees.splice(0).filter(([x, z]) => { const i = Math.round(x / 3), j = Math.round(z / 3); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (plots.has(key(i + a, j + b))) return false; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (fronts.has(key(Math.round(x / 2) + a, Math.round(z / 2) + b))) return false; plots.add(key(i, j)); return true; }); trees.push(...C.trees); // one tree to a spot
  // which kind stands where: palms along the water, groves of one kind or another elsewhere, angsanas down Orchard Road
  const [ox, oz] = C.toXZ(1.3035, 103.8335), dice = (x, z, s) => { const v = Math.sin(x * 12.9898 + z * 78.233 + s) * 43758.5453; return v - Math.floor(v); };
  for (const t of trees) { const [x, z] = t, wet = [[26, 0], [-26, 0], [0, 26], [0, -26]].some(([a, b]) => C.inWater(x + a, z + b)), grove = dice(Math.floor(x / 140), Math.floor(z / 140), 3), d = dice(x, z, 1); t[2] = wet ? (d < .6 ? KIND.palm : KIND.rain) : Math.hypot(x - ox, z - oz) < 750 ? (d < .75 ? KIND.round : KIND.rain) : d < .07 ? KIND.palm : (d < .85 ? grove : d * 7 % 1) < .56 ? KIND.rain : KIND.round; }
  const swapTrees = plantTrees(root, trees, byChunk, q.samples > 0, q), updateTrees = cam => { swapTrees(cam); for (const [m, x, z, far] of limited) m.visible = Math.hypot(cam.x - x, cam.z - z) < far; };

  root.updateMatrixWorld(true); root.updateMatrixWorld = () => {}; // the city never moves: without this, three.js works out where all of its pieces are again, several times a frame
  const clearTrees = (x, z, r) => { swapTrees.clear(x, z, r); for (const [k, L] of C.posts) if (L.some(p => p.r === .34)) C.posts.set(k, L.filter(p => p.r !== .34 || Math.hypot(p.x - x, p.z - z) >= r)); };
  return { root, shops, clearTrees, lights: lights.concat(blocks.spill), updateTrees, lampParts: { geo: poleGeo, mat: poleMat }, beaconMat: blocks.beaconMat, counts: { buildings: C.buildings.length, chunks: blocks.chunks, signs: blocks.signs, lamps: lamps.length, trees: trees.length, bollards: bollards.length, beacons: blocks.beacons } };
}

export function waterShapesGeometry(C) {
  return new THREE.ShapeGeometry(shapesOf(C.water));
}
