'use strict';
// World data: the real city from OpenStreetMap, the same map as the 3D version (3d/data/lion-city.json, fetched by boot.js
// into window.CITY): Toa Payoh down to Marina Bay at 1:1, in pixels at 9 px per metre (a 4.5 m car is 40 px).
// Roads are a graph of edges, driven on the left; buildings, water, parks and plazas are polygons. Drawing lives in draw.js.
const PX = 9; // pixels per metre
const GRASS = 0, ROAD = 1, WALK = 2, WATER = 3;
const PERSP = 0.0055;
const CELL = 240; // px (about 27 m): grid for roads, walls and building tests
const BIG = 2400; // px: grid for drawing

let seed = 20261214;
const srnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const sr = (a, b) => a + srnd() * (b - a);
const pick = a => a[Math.floor(srnd() * a.length)];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const gkey = (ix, iy) => ix * 100003 + iy;

const D = window.CITY;
const [LAT0, LON0] = D.origin, [KX, KZ] = D.k;
const toXY = (lat, lon) => [(lon - LON0) * KX * PX, -(lat - LAT0) * KZ * PX];
const flat = f => { const r = []; for (let i = 0; i < f.length; i += 2) r.push([f[i] * .9, f[i + 1] * .9]); return r; }; // decimetres to px
const [X0, Y0, X1, Y1] = D.bounds.map(v => v * .9);
const WW = X1 - X0, WH = Y1 - Y0;

const W = { b: [], trees: [], lamps: [], neon: [], erp: [], cams: [], covers: [], doors: [], places: {}, parking: [], labels: [], services: [], mrt: null };

// ------------------------------------------------------------------ geometry helpers
function bbox(rings, pad = 0) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const r of rings) for (const [x, y] of r) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
}
function inRing(x, y, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const inPoly = (x, y, p) => inRing(x, y, p.rings[0]) && !p.rings.some((h, i) => i && inRing(x, y, h));
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1), cx = ax + dx * t, cy = ay + dy * t;
  return { d: Math.hypot(px - cx, py - cy), t, cx, cy };
}
function addTo(grid, cell, b, v) {
  for (let ix = Math.floor(b.x / cell); ix <= Math.floor((b.x + b.w) / cell); ix++)
    for (let iy = Math.floor(b.y / cell); iy <= Math.floor((b.y + b.h) / cell); iy++) {
      const k = gkey(ix, iy), c = grid.get(k); if (c) c.push(v); else grid.set(k, [v]);
    }
}
function polyIndex(list, cell) { // point-in-polygon lookup, polygons bucketed by bounding box
  const grid = new Map();
  list.forEach(p => addTo(grid, cell, p, p));
  return (x, y) => { const c = grid.get(gkey(Math.floor(x / cell), Math.floor(y / cell))); return c ? c.find(p => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h && inPoly(x, y, p)) || null : null; };
}
function joinNormal(pts, i) { // unit left normal at vertex i and its mitre factor
  const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
  let d1x = p[0] - a[0], d1y = p[1] - a[1], d2x = b[0] - p[0], d2y = b[1] - p[1];
  const l1 = Math.hypot(d1x, d1y) || 1, l2 = Math.hypot(d2x, d2y) || 1;
  d1x /= l1; d1y /= l1; d2x /= l2; d2y /= l2;
  if (i === 0) { d1x = d2x; d1y = d2y; } if (i === pts.length - 1) { d2x = d1x; d2y = d1y; }
  let nx = d1y + d2y, ny = -d1x - d2x; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
  return [nx, ny, Math.min(2.5, 1 / Math.max(.2, nx * d1y - ny * d1x))];
}
// polyline shifted to the left (of its direction) by off px
const offsetLine = (pts, off) => pts.map((p, i) => { const [nx, ny, m] = joinNormal(pts, i); return [p[0] + nx * off * m, p[1] + ny * off * m]; });
// drawing layers: items bucketed on a coarse grid, fetched by view rectangle without repeats
function layer(items) { const grid = new Map(); for (const it of items) addTo(grid, BIG, { x: it.x, y: it.y, w: it.w || 0, h: it.h || 0 }, it); return { grid }; }
let stampN = 0;
W.inRect = (L, v, pad = 0) => {
  const out = [], s = ++stampN;
  for (let ix = Math.floor((v.x - pad) / BIG); ix <= Math.floor((v.x + v.w + pad) / BIG); ix++)
    for (let iy = Math.floor((v.y - pad) / BIG); iy <= Math.floor((v.y + v.h + pad) / BIG); iy++) {
      const c = L.grid.get(gkey(ix, iy)); if (!c) continue;
      for (const it of c) {
        if (it._s === s) continue; it._s = s;
        if (it.x + (it.w || 0) >= v.x - pad && it.x <= v.x + v.w + pad && it.y + (it.h || 0) >= v.y - pad && it.y <= v.y + v.h + pad) out.push(it);
      }
    }
  return out;
};

// ------------------------------------------------------------------ roads: the driving graph
W.nodes = D.nodes.map(([x, y]) => [x * .9, y * .9]);
W.edges = D.edges.map((e, i) => {
  const pts = flat(e.p), cum = [0];
  for (let j = 1; j < pts.length; j++) cum.push(cum[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]));
  const w = e.w * PX, lanes = e.ln || Math.max(1, Math.round(e.w / 3.4));
  return Object.assign(bbox([pts], w / 2 + 2), { i, a: e.a, b: e.b, pts, cum, len: cum[cum.length - 1] || 1, w, k: e.k, o: e.o, name: e.n >= 0 ? D.names[e.n] : '', br: e.br, l: e.l, lanes, lw: w / lanes });
});
W.out = W.nodes.map(() => []); W.und = W.nodes.map(() => []); W.inc = W.nodes.map(() => []);
W.edges.forEach((e, i) => {
  W.und[e.a].push({ e: i, d: 1 }); W.und[e.b].push({ e: i, d: -1 });
  W.out[e.a].push({ e: i, d: 1 }); W.inc[e.b].push({ e: i, from: e.a });
  if (!e.o) { W.out[e.b].push({ e: i, d: -1 }); W.inc[e.a].push({ e: i, from: e.b }); }
});
const roadGrid = new Map();
W.edges.forEach((e, ei) => {
  for (let i = 1; i < e.pts.length; i++) {
    const [ax, ay] = e.pts[i - 1], [bx, by] = e.pts[i], r = e.w / 2 + 20;
    addTo(roadGrid, CELL, { x: Math.min(ax, bx) - r, y: Math.min(ay, by) - r, w: Math.abs(bx - ax) + 2 * r, h: Math.abs(by - ay) + 2 * r }, [ax, ay, bx, by, e.w / 2, ei, i - 1]);
  }
});
// the road under (x, y), allowing `slack` px past its edge; null if none. cx, cy: nearest point on the centreline.
// on, next: the edges you are on and turning into, if known; they win over roads crossing above, below or branching off
W.roadAt = (x, y, slack = 0, on = -1, next = -1) => {
  let best = null;
  const m = Math.max(0, slack - 20);
  for (let ix = Math.floor((x - m) / CELL); ix <= Math.floor((x + m) / CELL); ix++)
    for (let iy = Math.floor((y - m) / CELL); iy <= Math.floor((y + m) / CELL); iy++) {
      const c = roadGrid.get(gkey(ix, iy)); if (!c) continue;
      for (const s of c) {
        const r = segDist(x, y, s[0], s[1], s[2], s[3]), over = r.d - s[4];
        if (over > slack) continue;
        const rank = s[5] === on || s[5] === next ? over - 5 * PX : over;
        if (!best || rank < best.rank) best = { over, rank, d: r.d, e: s[5], seg: s[6], t: r.t, cx: r.cx, cy: r.cy };
      }
    }
  return best;
};
W.along = r => { const e = W.edges[r.e]; return e.cum[r.seg] + r.t * (e.cum[r.seg + 1] - e.cum[r.seg]); }; // distance from the edge's start
// a point s px from the start of travel along an edge (dir +1: a to b), off px to the LEFT of travel, and the heading there
W.pose = (ei, s, dir, off) => {
  const e = W.edges[ei], L = e.len, u = clamp(dir > 0 ? s : L - s, 0, L);
  let i = 1; while (i < e.pts.length - 1 && e.cum[i] < u) i++;
  const [ax, ay] = e.pts[i - 1], [bx, by] = e.pts[i], sl = (e.cum[i] - e.cum[i - 1]) || 1e-6, t = (u - e.cum[i - 1]) / sl;
  let dx = (bx - ax) / sl, dy = (by - ay) / sl;
  if (dir < 0) { dx = -dx; dy = -dy; }
  const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
  return { x: x + dy * off, y: y - dx * off, a: Math.atan2(dy, dx) };
};
// lane centre for a preference 0..1, as an offset to the left of travel; two-way roads use their left half (Singapore drives on the left)
W.laneOff = (e, pref) => {
  if (!e.o) { const per = Math.max(1, Math.floor(e.lanes / 2)), i = Math.min(per - 1, Math.floor(pref * per)); return e.w / 2 * (i + .5) / per; }
  const i = Math.min(e.lanes - 1, Math.floor(pref * e.lanes)); return -e.w / 2 + e.w * (i + .5) / e.lanes;
};
// traffic sticks to the biggest connected part of the network, on roads (not service lanes) at least 15 m long
W.drivable = e => e.k <= 5 || e.k === 7;
{
  const comp = new Int32Array(W.nodes.length).fill(-1); let best = -1, bestN = 0;
  for (let s = 0, id = 0; s < W.nodes.length; s++) {
    if (comp[s] >= 0) continue;
    let n = 0; const st = [s]; comp[s] = id;
    while (st.length) { const u = st.pop(); for (const { e, d } of W.und[u]) { const E = W.edges[e], v = d > 0 ? E.b : E.a; n++; if (comp[v] < 0) { comp[v] = id; st.push(v); } } }
    if (n > bestN) { bestN = n; best = id; }
    id++;
  }
  for (const e of W.edges) e.net = comp[e.a] === best && W.drivable(e) && e.len > 15 * PX;
}
// one-way streets traffic could only get stuck in: every way on from their end is another such street, or none. One flag per edge and direction
const trap = new Uint8Array(W.edges.length * 2), tk = (e, d) => e * 2 + (d > 0 ? 0 : 1);
for (let again = true; again;) {
  again = false;
  W.edges.forEach((e, i) => {
    if (!W.drivable(e)) return;
    for (const d of e.o ? [1] : [1, -1]) {
      if (trap[tk(i, d)]) continue;
      const on = W.out[d > 0 ? e.b : e.a].filter(o => o.e !== i && W.drivable(W.edges[o.e]));
      if (e.o ? !on.some(o => !trap[tk(o.e, o.d)]) : on.length && !on.some(o => !trap[tk(o.e, o.d)])) { trap[tk(i, d)] = 1; again = true; }
    }
  });
}
W.trap = (e, d) => !!trap[tk(e, d)];
W.nearestNode = (x, y) => { let best = 0, bd = 1e18; W.nodes.forEach(([nx, ny], i) => { const d = (nx - x) ** 2 + (ny - y) ** 2; if (d < bd) { bd = d; best = i; } }); return best; };

// a car spot on a road d0..d1 px from (cx, cy): its edge, direction, lane and pose. null if none found
W.roadSpawn = (cx, cy, d0, d1) => {
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * Math.PI * 2, d = d0 + Math.random() * (d1 - d0), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    const r = W.roadAt(x, y, 0); if (!r) continue;
    const e = W.edges[r.e]; if (!e.net || e.br || e.l > 0) continue;
    const dir = e.o || Math.random() < .5 ? 1 : -1; if (W.trap(r.e, dir)) continue;
    const u = W.along(r), s = dir > 0 ? u : e.len - u, pref = Math.random(), off = W.laneOff(e, pref);
    return Object.assign(W.pose(r.e, s, dir, off), { ei: r.e, dir, s, pref, off });
  }
  return null;
};

// ------------------------------------------------------------------ routing: distance to a target for every node
class Heap {
  constructor() { this.a = []; }
  push(n, p) { const a = this.a; a.push([p, n]); let i = a.length - 1; while (i) { const j = (i - 1) >> 1; if (a[j][0] <= a[i][0]) break; [a[i], a[j]] = [a[j], a[i]]; i = j; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; } } return top[1]; }
  get size() { return this.a.length; }
}
W.newField = () => new Float64Array(W.nodes.length);
// fill f with each node's driving distance to (tx, ty), or to graph node `node`; directed keeps to one-way streets (police and gangs ignore them)
W.field = (tx, ty, f, directed, node) => {
  f.fill(Infinity); f.te = -1;
  const h = new Heap(), seedN = (n, v) => { if (v < f[n]) { f[n] = v; h.push(n, v); } };
  const r = node === undefined && W.roadAt(tx, ty, 30 * PX);
  if (node !== undefined) seedN(node, 0);
  else if (r) {
    const e = W.edges[r.e], u = W.along(r);
    f.te = r.e; f.tu = u; seedN(e.a, u); if (!directed || !e.o) seedN(e.b, e.len - u);
  } else seedN(W.nearestNode(tx, ty), 0);
  while (h.size) {
    const v = h.pop(), dv = f[v];
    for (const o of directed ? W.inc[v] : W.und[v]) {
      const E = W.edges[o.e], w = directed ? o.from : (o.d > 0 ? E.b : E.a), c = dv + E.len * (E.k === 6 ? 2 : 1);
      if (c < f[w]) { f[w] = c; h.push(w, c); }
    }
  }
  return f;
};
// a point `ahead` px along the cheapest way to the field's target, for car c, with the heading there; null if no road is near
W.steer = (c, f, directed, ahead = 16 * PX) => {
  const { x, y } = c, r = W.roadAt(x, y, 4 * PX, c.on, c.onto);
  c.on = r ? r.e : -1; c.onto = -1;
  if (!r) { const q = W.roadAt(x, y, 30 * PX); return q ? { x: q.cx, y: q.cy } : null; }
  const keepLeft = E => E.o ? 0 : Math.min(E.w / 4, 1.8 * PX);
  let ei = r.e, e = W.edges[ei]; const u = W.along(r);
  let dir, s;
  if (ei === f.te) { // already on the target's road: head straight along it
    dir = f.tu >= u ? 1 : -1;
    if (directed && e.o && dir < 0) dir = 1;
    else return W.pose(ei, dir > 0 ? Math.min(f.tu, u + ahead) : e.len - Math.max(f.tu, u - ahead), dir, keepLeft(e));
    s = u;
  } else {
    const toB = f[e.b] + e.len - u, toA = directed && e.o ? Infinity : f[e.a] + u;
    if (toA === Infinity && toB === Infinity) return null;
    dir = toB <= toA ? 1 : -1; s = dir > 0 ? u : e.len - u;
  }
  let need = ahead;
  for (let hop = 0; hop < 12; hop++) {
    e = W.edges[ei];
    if (e.len - s >= need) return W.pose(ei, s + need, dir, keepLeft(e));
    need -= e.len - s;
    const node = dir > 0 ? e.b : e.a, T = W.edges[f.te];
    if (T && ei !== f.te && (node === T.a || node === T.b) && !(directed && T.o && node === T.b)) { ei = f.te; dir = node === T.a ? 1 : -1; s = 0; if (!hop) c.onto = ei; continue; } // onto the target's road
    let best = null, bv = Infinity;
    for (const o of directed ? W.out[node] : W.und[node]) {
      if (o.e === ei) continue;
      const N = W.edges[o.e], v = f[o.d > 0 ? N.b : N.a] + N.len;
      if (v < bv) { bv = v; best = o; }
    }
    if (!best) return W.pose(ei, e.len, dir, keepLeft(e));
    ei = best.e; dir = best.d; s = 0; if (!hop) c.onto = ei;
  }
  return W.pose(ei, s, dir, keepLeft(W.edges[ei]));
};

// ------------------------------------------------------------------ water, parks, plazas, piers
const poly = o => { const rings = [flat(o.p), ...(o.h || []).map(flat)]; return Object.assign(bbox(rings), { rings }); };
W.water = D.water.map(poly); W.green = D.green.map(poly); W.plaza = D.plaza.map(poly); W.decks = D.deck.map(poly);
W.paths = D.paths.map(p => { const pts = flat(p.p); return Object.assign(bbox([pts], p.w * PX / 2), { pts, w: p.w * PX, br: p.br }); });
const inWaterPoly = polyIndex(W.water, 900), onDeck = polyIndex(W.decks, 900), inGreen = polyIndex(W.green, 900);
W.inWater = (x, y) => !!inWaterPoly(x, y) && !onDeck(x, y) && !W.roadAt(x, y, 1.5 * PX);
W.at = (x, y) => (x < X0 || y < Y0 || x > X1 || y > Y1) ? -1 : W.roadAt(x, y, 0) ? ROAD : W.inWater(x, y) ? WATER : inGreen(x, y) ? GRASS : WALK;

// ------------------------------------------------------------------ buildings
const GLASS = ['#7f9fb8', '#6f8fa8', '#9fb2c0', '#8aa0a6', '#a89a86', '#5f7f9a'];
const PASTEL = ['#e8b4b4', '#b8dcc0', '#f0dca0', '#a8cce8', '#f4ead8', '#d4b8e0', '#f0c49c', '#c8e0a8'];
const CONCRETE = ['#cfc8bc', '#b8b4ac', '#d8d0c0', '#a8a49c', '#c4bcb0', '#e0dcd2'];
const ACCENT = ['#3a7bd5', '#2bb07f', '#e04f5f', '#f2a93b', '#9b6bd3'];
const ringArea = r => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
D.buildings.forEach(d => {
  const rings = [flat(d.p), ...(d.h || []).map(flat)], hm = d.y[0], mh = d.y[1], A = ringArea(rings[0]), area = Math.abs(A) / (PX * PX);
  let cx = 0, cy = 0; for (const [x, y] of rings[0]) { cx += x; cy += y; } cx /= rings[0].length; cy /= rings[0].length;
  const b = Object.assign(bbox(rings), { rings, cx, cy, cw: A > 0 ? 1 : -1, hm, mh, ht: Math.min(40, hm / 3.3), base: Math.min(40, mh / 3.3), solid: mh <= 2.5, name: d.n || '' });
  b.floors = Math.max(1, Math.min(24, Math.round(hm / 6)));
  const bb = Math.max(b.w, b.h) / PX, thin = Math.min(b.w, b.h) / PX;
  if (d.g) Object.assign(b, { kind: 'carpark', roof: '#5f5d68', wall: '#9a97a3', solid: false });
  else if (hm >= 60) Object.assign(b, { kind: 'tower', roof: pick(['#253b52', '#2c4560', '#1f3347', '#34495e']), wall: pick(GLASS) });
  else if (hm >= 25 && area > 400 && area < 5000 && bb > 2.2 * thin) Object.assign(b, { kind: 'hdb', roof: '#e9e1d2', wall: '#efe6d6', accent: pick(ACCENT) });
  else if (hm >= 25) Object.assign(b, { kind: 'mid', roof: pick(['#8f9aa5', '#a8a49c', '#7d8794', '#b9b2a6']), wall: pick(CONCRETE) });
  else if (area < 450) { const c = pick(PASTEL); Object.assign(b, { kind: 'shop', roof: c, wall: c }); }
  else Object.assign(b, { kind: 'low', roof: pick(['#3c4a6b', '#4b3c6b', '#2f5e6b', '#8f9aa5', '#9aa38c']), wall: pick(CONCRETE) });
  if (d.c) b.wall = d.c;
  if (/hospital/i.test(b.name) && hm > 10) b.kind = 'hospital';
  if (/neighbourhood police/i.test(b.name)) Object.assign(b, { kind: 'police', roof: '#1d3f8f', label: 'POLICE' });
  W.b.push(b);
});
// walls you can hit: the outlines of buildings that reach the ground, bridge parapets, the edge of the map
const WALL = [], wallGrid = new Map();
const addWall = (ax, ay, bx, by) => {
  const i = WALL.length / 4; WALL.push(ax, ay, bx, by);
  addTo(wallGrid, CELL, { x: Math.min(ax, bx) - 30, y: Math.min(ay, by) - 30, w: Math.abs(bx - ax) + 60, h: Math.abs(by - ay) + 60 }, i);
};
for (const b of W.b) if (b.solid) for (const r of b.rings) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; addWall(p[0], p[1], q[0], q[1]); }
const BWALLS = WALL.length / 4; // up to here the walls are buildings'
for (const e of W.edges) { // parapets where bridges cross water, kept 5 m clear of each end for side roads (as in 3D)
  if (!e.br || e.len < 14 * PX) continue;
  for (const side of [1, -1]) {
    const L = offsetLine(e.pts, side * (e.w / 2 + .35 * PX)), cum = [0];
    for (let i = 1; i < L.length; i++) cum.push(cum[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
    const tot = cum[cum.length - 1];
    for (let i = 1; i < L.length; i++) {
      const sl = cum[i] - cum[i - 1]; if (sl < 1) continue;
      const t0 = Math.max(0, (5 * PX - cum[i - 1]) / sl), t1 = Math.min(1, (tot - 5 * PX - cum[i - 1]) / sl);
      if (t1 <= t0) continue;
      const [px, py] = L[i - 1], [qx, qy] = L[i], ax = px + (qx - px) * t0, ay = py + (qy - py) * t0, bx = px + (qx - px) * t1, by = py + (qy - py) * t1;
      if (!inWaterPoly((ax + bx) / 2, (ay + by) / 2) || onDeck((ax + bx) / 2, (ay + by) / 2)) continue;
      addWall(ax, ay, bx, by); (e.rails || (e.rails = [])).push([ax, ay, bx, by]);
    }
  }
}
addWall(X0, Y0, X1, Y0); addWall(X1, Y0, X1, Y1); addWall(X1, Y1, X0, Y1); addWall(X0, Y1, X0, Y0);
const WALLS = Float64Array.from(WALL), wallSeen = new Uint32Array(WALLS.length / 4); let wallStamp = 0;
const inSolid = polyIndex(W.b.filter(b => b.solid), CELL);
W.inBuilding = (x, y) => !!inSolid(x, y);
const coverAt = polyIndex(W.b.filter(b => b.kind === 'carpark'), CELL);
W.covers = W.b.filter(b => b.kind === 'carpark');
W.coverAt = (x, y) => coverAt(x, y);

// nearest point on any ring of a polygon
function nearestEdge(x, y, rings) {
  let best = null;
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length], s = segDist(x, y, p[0], p[1], q[0], q[1]);
    if (!best || s.d < best.d) best = s;
  }
  return best;
}
const outTo = (x, y, qx, qy, r) => { const dx = qx - x, dy = qy - y, d = Math.hypot(dx, dy) || 1; return { x: dx + dx / d * r, y: dy + dy / d * r }; };
// circle vs buildings, parapets, water and the map edge: the push-out vector, or null. Streets always win: where a
// building's outline overhangs one (link bridges, overlaps in the map data), you pass underneath
W.collide = (x, y, r) => {
  const onRoad = W.roadAt(x, y, -6), b = onRoad ? null : inSolid(x, y);
  if (b) {
    const rd = W.roadAt(x, y, 2 * PX); // half under an overhang: back onto the street
    if (rd) return outTo(x, y, rd.cx, rd.cy, rd.over + 8 - rd.d);
    const q = nearestEdge(x, y, b.rings); return outTo(x, y, q.cx, q.cy, r);
  }
  if (W.inWater(x, y)) { // back to the nearest shore, or onto the bridge you slid off
    const wp = inWaterPoly(x, y), q = nearestEdge(x, y, wp.rings), rd = W.roadAt(x, y, Math.min(q.d, 25 * PX));
    return rd ? outTo(x, y, rd.cx, rd.cy, 0) : outTo(x, y, q.cx, q.cy, r);
  }
  let px = 0, py = 0, hit = false;
  const s = ++wallStamp;
  for (let ix = Math.floor((x - r) / CELL); ix <= Math.floor((x + r) / CELL); ix++)
    for (let iy = Math.floor((y - r) / CELL); iy <= Math.floor((y + r) / CELL); iy++) {
      const c = wallGrid.get(gkey(ix, iy)); if (!c) continue;
      for (const i of c) {
        if (wallSeen[i] === s || (onRoad && i < BWALLS)) continue; wallSeen[i] = s;
        const ax = WALLS[i * 4], ay = WALLS[i * 4 + 1], bx = WALLS[i * 4 + 2], by = WALLS[i * 4 + 3];
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9, t = clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1);
        const ex = x - (ax + dx * t), ey = y - (ay + dy * t), d = Math.hypot(ex, ey);
        if (d >= r || d < 1e-6) continue;
        px += ex / d * (r - d); py += ey / d * (r - d); hit = true;
      }
    }
  return hit ? { x: px, y: py } : null;
};
// nearest point to (x, y) where a circle of radius r stands clear of buildings and water
W.freeSpot = (x, y, r) => {
  for (let d = 0; d <= 400; d += 4) for (let k = 0; k < (d ? 16 : 1); k++) {
    const px = x + Math.cos(k * Math.PI / 8) * d, py = y + Math.sin(k * Math.PI / 8) * d;
    if (!W.collide(px, py, r)) return { x: px, y: py };
  }
  return { x, y };
};
// nearest spot on foot: off the road, clear of buildings and water
W.footSpot = (x, y, r = 9) => {
  for (let d = 0; d <= 600; d += 5) for (let k = 0; k < (d ? 24 : 1); k++) {
    const px = x + Math.cos(k * Math.PI / 12) * d, py = y + Math.sin(k * Math.PI / 12) * d;
    if (!W.roadAt(px, py, r) && !W.collide(px, py, r) && W.at(px, py) !== -1) return { x: px, y: py };
  }
  return W.freeSpot(x, y, r);
};

// ------------------------------------------------------------------ places, snapped to the real map
// nearest ground-level street point (on the named street, if given), in the left lane by the kerb
W.roadSpot = (lat, lon, name) => {
  const [x, y] = toXY(lat, lon); let best = null;
  W.edges.forEach((e, ei) => {
    if (e.k > 5 || e.br || e.l > 0 || (name && e.name !== name)) return;
    for (let i = 1; i < e.pts.length; i++) {
      const r = segDist(x, y, e.pts[i - 1][0], e.pts[i - 1][1], e.pts[i][0], e.pts[i][1]);
      if (!best || r.d < best.d) best = { d: r.d, ei, s: e.cum[i - 1] + r.t * (e.cum[i] - e.cum[i - 1]) };
    }
  });
  const e = W.edges[best.ei], p = W.pose(best.ei, best.s, 1, e.w / 2 - 1.4 * PX);
  return { x: p.x, y: p.y, a: p.a, ei: best.ei, s: best.s, road: e.name };
};
const at = (lat, lon) => { const [x, y] = toXY(lat, lon); return { x, y }; };
const foot = (lat, lon) => { const p = at(lat, lon); return W.footSpot(p.x, p.y); };
const PL = W.places;
Object.assign(PL, {
  home: W.roadSpot(1.3363, 103.8495, 'Lorong 4 Toa Payoh'),      // Ah Ma's block: your car is parked outside, Ah Ma waits at the void deck
  wing: W.roadSpot(1.3118, 103.8800, 'Geylang Road'),            // Wing's "salon" in a Geylang shophouse
  salon: W.roadSpot(1.3043, 103.8322, 'Orchard Road'),           // the Orchard salon, by Orchard MRT
  bugis: W.roadSpot(1.3009, 103.8559, 'Victoria Street'),        // outside Bugis MRT
  mark: W.roadSpot(1.2829, 103.8597, 'Bayfront Avenue'),         // where the rat (or the ex-bestie) is showing off
  hawker: W.roadSpot(1.3119, 103.8395, 'Clemenceau Avenue North'), // Newton Food Centre: the makan run
  orchard: W.roadSpot(1.3005, 103.8390, 'Orchard Road'),         // the Orchard job: a mall at the Somerset end of Orchard Road
  gum: W.roadSpot(1.3165, 103.8665, 'Kallang Bahru'),            // a lorry park in Kallang Bahru
  durian: W.roadSpot(1.3141, 103.8875, 'Geylang Road'),          // a durian stall on Geylang Road
  party: W.roadSpot(1.2785, 103.8545, null),                     // a condo party in Marina Bay
  hospitals: [['Tan Tock Seng Hospital', 1.3207, 103.8460], ['Singapore General Hospital', 1.2790, 103.8352]].map(([name, la, lo]) => Object.assign(foot(la, lo), { name })),
  stations: [['Orchard Neighbourhood Police Centre', 1.29899, 103.83985], ['Kreta Ayer Neighbourhood Police Post', 1.28657, 103.84712]].map(([name, la, lo]) => Object.assign(foot(la, lo), { name }))
});
{ // your own car: parked on the pavement beside Ah Ma's block, facing along the street
  const h = PL.home, e = W.edges[h.ei], k = W.pose(h.ei, h.s, 1, e.w / 2 + 1.4 * PX), f = W.freeSpot(k.x, k.y, 22); PL.homeCar = { x: f.x, y: f.y, a: h.a };
}
{ const h = PL.home, k = W.pose(h.ei, h.s, 1, W.edges[h.ei].w / 2 + 7 * PX); PL.ma = W.footSpot(k.x, k.y); } // a few metres back from the kerb, at the void deck
PL.wingFoot = W.footSpot(PL.wing.x, PL.wing.y); PL.bugisFoot = W.footSpot(PL.bugis.x, PL.bugis.y); PL.job = W.footSpot(PL.orchard.x, PL.orchard.y);
{ // the hiding place for the Orchard job: the nearest multi-storey carpark
  let best = null; for (const b of W.covers) { const d = Math.hypot(b.cx - PL.job.x, b.cy - PL.job.y); if (!best || d < best.d) best = { d, b }; }
  PL.carpark = { x: best.b.cx, y: best.b.cy };
}
{ // the chase in chapter 4 ends where the ECP leaves the map, eastbound towards the airport
  let best = null;
  W.edges.forEach(e => {
    if (e.name !== 'East Coast Parkway' || !e.o) return;
    const [ax] = e.pts[0], [bx] = e.pts[e.pts.length - 1]; if (bx <= ax) return;
    for (const [x, y] of e.pts) if (x < X1 - 220 * PX && (!best || x > best.x)) best = { x, y };
  });
  PL.ecp = best;
}

// ------------------------------------------------------------------ the Bayfront sprint: a real 3.7 km lap of Marina Bay (as in 3D)
function poseOn(lat, lon, hdg, name) { // a point on a real road (optionally by name) driven at compass heading hdg
  const [x, y] = toXY(lat, lon), hx = Math.sin(hdg * Math.PI / 180), hy = -Math.cos(hdg * Math.PI / 180);
  let best = null;
  W.edges.forEach((e, ei) => {
    if (e.k === 6 || (name === '*' ? e.k > 4 : e.name !== name)) return;
    for (const d of e.o ? [1] : [1, -1]) for (let i = 1; i < e.pts.length; i++) {
      const [ax, ay] = e.pts[i - 1], [bx, by] = e.pts[i], l = Math.hypot(bx - ax, by - ay) || 1;
      if (((bx - ax) * hx + (by - ay) * hy) / l * d < .5) continue;
      const r = segDist(x, y, ax, ay, bx, by);
      if (!best || r.d < best.d) { const s = e.cum[i - 1] + r.t * l; best = { d: r.d, ei, dir: d, s: d > 0 ? s : e.len - s, from: d > 0 ? e.a : e.b, to: d > 0 ? e.b : e.a }; }
    }
  });
  return best;
}
function route(from, to) { // shortest directed path between nodes, as a list of {e, d}
  const f = W.newField(); W.field(0, 0, f, true, to);
  const path = []; let n = from;
  for (let i = 0; i < 4000 && n !== to; i++) {
    let best = null, bv = Infinity;
    for (const o of W.out[n]) { const E = W.edges[o.e], v = f[o.d > 0 ? E.b : E.a] + E.len; if (v < bv) { bv = v; best = o; } }
    if (!best) return null;
    path.push(best); const E = W.edges[best.e]; n = best.d > 0 ? E.b : E.a;
  }
  return n === to ? path : null;
}
{
  const WP = [['Fullerton Road', 1.2852, 103.8534, 200], ['Collyer Quay', 1.2837, 103.8529, 200], ['*', 1.2805, 103.8546, 123], ['Bayfront Avenue', 1.2830, 103.8598, 20],
    ['Raffles Avenue', 1.2897, 103.8585, 273], ['Esplanade Drive', 1.2903, 103.8547, 225], ['Fullerton Road', 1.2861, 103.8538, 200]];
  const Q = WP.map(w => poseOn(w[1], w[2], w[3], w[0])), legs = [];
  for (let i = 0; i < Q.length; i++) { legs.push({ e: Q[i].ei, d: Q[i].dir }); if (i < Q.length - 1) legs.push(...(route(Q[i].to, Q[i + 1].from) || [])); }
  const pts = [];
  for (const { e, d } of legs) { const E = W.edges[e].pts; for (const q of d > 0 ? E : E.slice().reverse()) { const l = pts[pts.length - 1]; if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > 4) pts.push(q); } }
  const cps = []; let acc = 0, len = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], l = Math.hypot(bx - ax, by - ay);
    for (let s = 260 * PX - acc; s < l; s += 260 * PX) cps.push([ax + (bx - ax) * s / l, ay + (by - ay) * s / l]);
    acc = (acc + l) % (260 * PX); len += l;
  }
  cps.push(pts[pts.length - 1]);
  const st = W.pose(Q[0].ei, Q[0].s, Q[0].dir, 0);
  W.race = { cps, len, start: st };
  PL.race = { x: st.x, y: st.y };
}

// ------------------------------------------------------------------ districts: real names, by nearest centre (as in 3D)
const AREAS = [['Raffles Place', 1.2840, 103.8515], ['Marina Bay', 1.2825, 103.8590], ['Marina Centre', 1.2915, 103.8590], ['City Hall', 1.2930, 103.8520],
  ['Clarke Quay', 1.2900, 103.8465], ['Fort Canning', 1.2950, 103.8455], ['Bras Basah', 1.2975, 103.8520], ['Chinatown', 1.2830, 103.8440],
  ['Tanjong Pagar', 1.2765, 103.8455], ['Shenton Way', 1.2775, 103.8495], ['Marina South', 1.2740, 103.8600], ['Gardens by the Bay', 1.2815, 103.8645],
  ['Marina Barrage', 1.2805, 103.8710], ['Kallang', 1.2985, 103.8660], ['Bugis', 1.2990, 103.8555], ['Outram', 1.2800, 103.8390], ['Marina East', 1.2900, 103.8700],
  ['Toa Payoh', 1.3345, 103.8490], ['Braddell', 1.3405, 103.8470], ['Balestier', 1.3255, 103.8500], ['Novena', 1.3204, 103.8438], ['Thomson', 1.3300, 103.8380],
  ['Newton', 1.3127, 103.8383], ['Orchard', 1.3043, 103.8322], ['Tanglin', 1.3060, 103.8270], ['Somerset', 1.3005, 103.8390], ['River Valley', 1.2935, 103.8370],
  ['Tiong Bahru', 1.2860, 103.8290], ['Dhoby Ghaut', 1.2990, 103.8456], ['Little India', 1.3066, 103.8518], ['Farrer Park', 1.3124, 103.8543],
  ['Jalan Besar', 1.3100, 103.8580], ['Lavender', 1.3074, 103.8630], ['Bendemeer', 1.3170, 103.8630], ['Whampoa', 1.3225, 103.8560], ['Boon Keng', 1.3195, 103.8617],
  ['Potong Pasir', 1.3313, 103.8690], ['Bidadari', 1.3370, 103.8720], ['Kallang Bahru', 1.3150, 103.8700], ['Geylang', 1.3130, 103.8830],
  ['Aljunied', 1.3200, 103.8850], ['MacPherson', 1.3266, 103.8890], ['Paya Lebar', 1.3170, 103.8925], ['Kampong Glam', 1.3025, 103.8595],
  ['Tanjong Rhu', 1.2985, 103.8750], ['Mountbatten', 1.3060, 103.8830]].map(([n, la, lo]) => [n, ...toXY(la, lo)]);
W.district = (x, y) => { let best = AREAS[0], bd = 1e18; for (const a of AREAS) { const d = (a[1] - x) ** 2 + (a[2] - y) ** 2; if (d < bd) { bd = d; best = a; } } return best[0]; };
const MAP_LABELS = new Set(['Toa Payoh', 'Novena', 'Newton', 'Orchard', 'Tanglin', 'Little India', 'Bugis', 'Geylang', 'Kallang', 'City Hall', 'Chinatown', 'Raffles Place', 'Marina Bay',
  'Gardens by the Bay', 'Balestier', 'Paya Lebar', 'River Valley', 'Potong Pasir', 'Tanjong Pagar', 'Lavender']);
W.labels = AREAS.filter(a => MAP_LABELS.has(a[0]));
const inBox = (x, y, [s, w, n, e]) => { const [x0, y1] = toXY(s, w), [x1, y0] = toXY(n, e); return x > x0 && x < x1 && y > y0 && y < y1; };
W.inGeylang = (x, y) => inBox(x, y, [1.3075, 103.8760, 1.3200, 103.8940]); // the gum buyer is somewhere in here

// ------------------------------------------------------------------ the MRT: the North-South line, underground from Braddell to Marina Bay
{
  const ST = [['Braddell', 1.3404, 103.8470], ['Toa Payoh', 1.3327, 103.8474], ['Novena', 1.3204, 103.8438], ['Newton', 1.3138, 103.8383], ['Orchard', 1.3043, 103.8322],
    ['Somerset', 1.3006, 103.8390], ['Dhoby Ghaut', 1.2990, 103.8455], ['City Hall', 1.2931, 103.8520], ['Raffles Place', 1.2840, 103.8515], ['Marina Bay', 1.2762, 103.8546]];
  const pts = ST.map(([, la, lo]) => toXY(la, lo)), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  W.mrt = { pts, cum, len: cum[cum.length - 1], stations: ST.map(([name], i) => { const e = W.footSpot(...pts[i]); return { name, x: pts[i][0], y: pts[i][1], s: cum[i], ex: e.x, ey: e.y }; }) };
  for (const st of W.mrt.stations) W.services.push({ kind: 'mrt', x: st.ex, y: st.ey, st });
}
W.mrtAt = s => { // point and heading at distance s along the MRT line
  const { pts, cum } = W.mrt;
  s = clamp(s, 0, W.mrt.len);
  let i = 1; while (i < pts.length - 1 && cum[i] < s) i++;
  const [ax, ay] = pts[i - 1], [bx, by] = pts[i], k = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
  return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k, a: Math.atan2(by - ay, bx - ax) };
};

// ------------------------------------------------------------------ hawker centres, banks, the car showroom
for (const [kind, name, la, lo] of [
  ['eat', 'Toa Payoh food centre', 1.33602, 103.85293], ['eat', 'Newton food centre', 1.3120, 103.8396], ['eat', 'Maxwell food centre', 1.28048, 103.84465],
  ['eat', 'Golden Mile food centre', 1.30308, 103.86383], ['eat', 'Old Airport Road food centre', 1.30823, 103.88587], ['eat', 'Tiong Bahru market', 1.28483, 103.83251],
  ['bank', 'Toa Payoh branch', 1.3323, 103.8480], ['bank', 'Newton branch', 1.31033, 103.84366], ['bank', 'Orchard branch', 1.3030, 103.8350], ['bank', 'Raffles Place branch', 1.28413, 103.85059],
  ['cars', 'Kallang car showroom', 1.3120, 103.8705]]) W.services.push(Object.assign(foot(la, lo), { kind, name }));

// ------------------------------------------------------------------ road rules: ERP gantries, speed cameras, bus lanes
// a gantry or camera across the nearest stretch of the named road
function across(lat, lon, name) {
  const [x, y] = toXY(lat, lon); let best = null;
  W.edges.forEach(e => {
    if (e.name !== name || e.br) return;
    for (let i = 1; i < e.pts.length; i++) { const r = segDist(x, y, ...e.pts[i - 1], ...e.pts[i]); if (!best || r.d < best.d) best = { d: r.d, e, i, r }; }
  });
  const { e, i, r } = best, a = Math.atan2(e.pts[i][1] - e.pts[i - 1][1], e.pts[i][0] - e.pts[i - 1][0]);
  return { x: r.cx, y: r.cy, a, hw: e.w / 2, cd: 0 };
}
W.erp = [['Orchard Road', 1.3020, 103.8360], ['Bras Basah Road', 1.2972, 103.8505], ['Nicoll Highway', 1.3000, 103.8640], ['Central Expressway', 1.3190, 103.8440],
  ['Thomson Road', 1.3240, 103.8420], ['Marina Boulevard', 1.2795, 103.8560], ['Victoria Street', 1.2990, 103.8540], ['Bukit Timah Road', 1.3090, 103.8440]].map(([n, la, lo]) => across(la, lo, n));
W.cams = [['Thomson Road', 1.3300, 103.8418], ['Sims Avenue', 1.3130, 103.8800], ['Sheares Avenue', 1.2850, 103.8640], ['Balestier Road', 1.3240, 103.8520],
  ['Mountbatten Road', 1.3050, 103.8830], ['River Valley Road', 1.2930, 103.8380]].map(([n, la, lo]) => across(la, lo, n));
// a gantry (or camera) catches a car within `along` px of its line, across the whole road
W.crossing = (g, x, y, along) => { const dx = x - g.x, dy = y - g.y, c = Math.cos(g.a), s = Math.sin(g.a); return Math.abs(dx * c + dy * s) < along && Math.abs(-dx * s + dy * c) < g.hw + 6; };
// bus lanes: the kerbside lane, full day or peak hours only (game rules, not the real timetable)
const BUS = { 'Orchard Road': 'full', 'Victoria Street': 'full', 'Thomson Road': 'peak', 'Serangoon Road': 'peak', 'Geylang Road': 'peak', 'Bras Basah Road': 'peak', 'Lavender Street': 'peak' };
for (const e of W.edges) if (BUS[e.name] && e.k <= 4 && !e.br && e.l <= 0) { e.bus = BUS[e.name]; e.busW = Math.min(3.4 * PX, e.lw); }
W.busLaneAt = (x, y) => {
  const r = W.roadAt(x, y, 0); if (!r) return null;
  const e = W.edges[r.e]; if (!e.bus) return null;
  const [ax, ay] = e.pts[r.seg], [bx, by] = e.pts[r.seg + 1], l = Math.hypot(bx - ax, by - ay) || 1;
  const left = ((x - r.cx) * (by - ay) - (y - r.cy) * (bx - ax)) / l; // px to the left of the edge's direction
  const kerb = e.o ? e.w / 2 - left : e.w / 2 - Math.abs(left);
  return kerb < e.busW ? { full: e.bus === 'full' } : null;
};
// which lane a car is in, for the no-signal offence: whole numbers of f are the painted lines (drawMarks), counted to its right
// from the left edge of a one-way road or the centre line of a two-way one; null at junctions and on turns
W.laneOf = (x, y, a) => {
  const r = W.roadAt(x, y, 0); if (!r) return null;
  const e = W.edges[r.e], [ax, ay] = e.pts[r.seg], [bx, by] = e.pts[r.seg + 1], h = Math.atan2(by - ay, bx - ax), c = Math.cos(a - h);
  if (Math.abs(c) < .92) return null;
  const d = c > 0 ? 1 : -1, fx = Math.cos(h) * d, fy = Math.sin(h) * d; // travel direction along the road
  const right = (x - r.cx) * -fy + (y - r.cy) * fx; // right of travel is (-fy, fx)
  return { e: r.e, f: e.o ? (right + e.w / 2) / e.lw : right / (e.w / 2 / Math.max(1, Math.floor(e.lanes / 2))) };
};

// ------------------------------------------------------------------ street furniture: trees, lamps, neon, kerbside doors, parked cars
const clear = (x, y, r) => !W.roadAt(x, y, r) && !W.collide(x, y, r) && W.at(x, y) !== -1;
for (const g of W.green) { // trees in the parks
  const n = Math.min(260, Math.floor(g.w * g.h / (PX * PX) / 260));
  for (let i = 0; i < n; i++) {
    const x = g.x + srnd() * g.w, y = g.y + srnd() * g.h;
    if (inPoly(x, y, g) && clear(x, y, 14)) W.trees.push({ x, y, r: sr(15, 30) });
  }
}
for (const e of W.edges) { // street trees, lamps and doors along ordinary streets
  if (e.br || e.l > 0) continue;
  if (e.k >= 2 && e.k <= 4) for (let s = 10 * PX, side = 1; s < e.len - 6 * PX; s += 22 * PX, side = -side) {
    const p = W.pose(e.i, s, 1, side * (e.w / 2 + 2.4 * PX)); if (clear(p.x, p.y, 16)) W.trees.push({ x: p.x, y: p.y, r: sr(13, 20) });
  }
  if (e.k <= 5) for (let s = 12 * PX, side = 1; s < e.len - 4 * PX; s += 34 * PX, side = e.o ? 1 : -side) {
    const p = W.pose(e.i, s, 1, side * (e.w / 2 + .8 * PX)); if (!W.inWater(p.x, p.y)) W.lamps.push({ x: p.x, y: p.y });
  }
  if (e.k >= 3 && e.k <= 5 && e.net && e.len > 30 * PX) for (let s = 15 * PX; s < e.len - 15 * PX; s += 150 * PX) {
    const p = W.pose(e.i, s, 1, e.w / 2 - 1.4 * PX); if (!W.inWater(p.x, p.y) && !W.inBuilding(p.x, p.y)) W.doors.push({ x: p.x, y: p.y });
  }
  if ((e.k === 5 || e.k === 6) && e.len > 25 * PX) for (let s = 12 * PX, side = 1; s < e.len - 10 * PX; s += 55 * PX, side = -side) {
    const p = W.pose(e.i, s, 1, side * (e.w / 2 + 1.3 * PX));
    if (W.roadAt(p.x, p.y, 1.1 * PX) || W.collide(p.x, p.y, 14) || W.at(p.x, p.y) !== WALK) continue;
    const kind = inBox(p.x, p.y, [1.300, 103.826, 1.320, 103.845]) ? 'lux' : inBox(p.x, p.y, [1.310, 103.862, 1.322, 103.878]) ? 'van' : 'civ';
    W.parking.push({ x: p.x, y: p.y, a: p.a + (side < 0 ? Math.PI : 0), kind });
  }
}
for (const b of W.covers) { // parked cars inside the multi-storey carparks too
  let longest = 0, a = 0;
  for (let i = 0; i < b.rings[0].length; i++) { const p = b.rings[0][i], q = b.rings[0][(i + 1) % b.rings[0].length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > longest) { longest = l; a = Math.atan2(q[1] - p[1], q[0] - p[0]); } }
  for (let i = 0, n = 0; i < 12 && n < 3; i++) {
    const x = b.x + srnd() * b.w, y = b.y + srnd() * b.h;
    if (inPoly(x, y, b) && !W.collide(x, y, 16) && !W.roadAt(x, y, 0)) { W.parking.push({ x, y, a, kind: 'civ' }); n++; }
  }
}
const NEON = [[1.3075, 103.8760, 1.3200, 103.8940], [1.3030, 103.8480, 1.3110, 103.8580], [1.2780, 103.8410, 1.2860, 103.8470], [1.2990, 103.8560, 1.3040, 103.8620], [1.2880, 103.8440, 1.2910, 103.8480]];
for (const b of W.b) { // shopfront neon in Geylang, Little India, Chinatown, Kampong Glam and Clarke Quay
  if (b.kind !== 'shop' && b.kind !== 'low' || !NEON.some(box => inBox(b.cx, b.cy, box))) continue;
  const r = b.rings[0];
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 4 * PX || srnd() > .45) continue;
    const nx = (q[1] - p[1]) / l * b.cw, ny = -(q[0] - p[0]) / l * b.cw, mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    if (!W.roadAt(mx + nx * 7 * PX, my + ny * 7 * PX, 0)) continue;
    const c = pick(['#ff3d8b', '#2de2c4', '#ffd23f', '#ff5a36', '#7b6cff', '#ff2e4d']), k = .15;
    const x1 = p[0] + (q[0] - p[0]) * k + nx * 3, y1 = p[1] + (q[1] - p[1]) * k + ny * 3, x2 = q[0] - (q[0] - p[0]) * k + nx * 3, y2 = q[1] - (q[1] - p[1]) * k + ny * 3;
    W.neon.push(Object.assign(bbox([[[x1, y1], [x2, y2]]], 4), { x1, y1, x2, y2, c }));
  }
}

// ------------------------------------------------------------------ drawing layers
W.L = {
  edges: layer(W.edges), b: layer(W.b), water: layer(W.water), green: layer(W.green), plaza: layer(W.plaza), decks: layer(W.decks), paths: layer(W.paths),
  trees: layer(W.trees), lamps: layer(W.lamps), neon: layer(W.neon)
};
W.bounds = { x: X0, y: Y0, w: WW, h: WH };
W.toXY = toXY;
