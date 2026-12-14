// The real city from OpenStreetMap: lookups (road graph, collision, water) and the 3D meshes.
// World frame: x east, y up, z south, metres. Map data arrives in decimetres.
import * as THREE from 'three';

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
    const c = grid.get(key(Math.floor(x / cell), Math.floor(z / cell)));
    return !!c && c.some(i => { const b = list[i].bb; return x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && inPoly(x, z, list[i]); });
  };
}
const toPoly = o => ({ rings: [pts2(o.p), ...(o.h || []).map(pts2)] });

// ------------------------------------------------------------------ lookups
export function loadCity(data) {
  const [bx0, bz0, bx1, bz1] = data.bounds.map(v => v / 10);
  const C = { data, bounds: { x0: bx0, z0: bz0, x1: bx1, z1: bz1 }, names: data.names };
  const [lat0, lon0] = data.origin, [kx, kz] = data.k;
  C.toXZ = (lat, lon) => [(lon - lon0) * kx, -(lat - lat0) * kz];
  C.nodes = data.nodes.map(([x, z]) => [x / 10, z / 10]);
  C.edges = data.edges.map(e => {
    const pts = pts2(e.p), cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { a: e.a, b: e.b, pts, cum, len: cum[cum.length - 1] || .01, w: e.w, k: e.k, o: e.o, name: e.n >= 0 ? data.names[e.n] : '', br: e.br, l: e.l, ln: e.ln };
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
  C.wallGrid = new Map();
  const addWall = (ax, az, bx, bz) => {
    for (let ix = Math.floor((Math.min(ax, bx) - 3) / CELL); ix <= Math.floor((Math.max(ax, bx) + 3) / CELL); ix++)
      for (let iz = Math.floor((Math.min(az, bz) - 3) / CELL); iz <= Math.floor((Math.max(az, bz) + 3) / CELL); iz++) {
        const k = key(ix, iz); (C.wallGrid.get(k) || C.wallGrid.set(k, []).get(k)).push([ax, az, bx, bz]);
      }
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
        C.parapets.push([ax, az, bx, bz]); addWall(ax, az, bx, bz);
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

// ------------------------------------------------------------------ textures
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// window atlas: 8 x 8 cells, each one window bay by one floor; style 0 glass tower, 1 office, 2 shophouse
function windowTextures(style) {
  const N = 8, S = 64, lit = [];
  for (let i = 0; i < N * N; i++) {
    const row = Math.floor(i / N), band = (row * 7 + 3) % 5 === 0; // some floors fully lit, like late office floors
    lit.push(rand() < (band ? .8 : style === 2 ? .45 : .32) ? (rand() < .7 ? 0 : 1) : -1);
  }
  const warm = ['#ffd9a0', '#ffe7c2'], cool = ['#cfe3ff', '#e4efff'];
  const paint = (g, emissive) => {
    g.fillStyle = emissive ? '#000' : style === 0 ? '#3b4048' : '#d8d4cc'; g.fillRect(0, 0, N * S, N * S);
    for (let i = 0; i < N * N; i++) {
      const x = (i % N) * S, y = Math.floor(i / N) * S, L = lit[i];
      let px, py, pw, ph;
      if (style === 0) { px = x + 3; py = y + 6; pw = S - 6; ph = S - 12; }
      else if (style === 1) { px = x + 12; py = y + 16; pw = S - 24; ph = S - 30; }
      else { px = x + 16; py = y + 12; pw = S - 32; ph = S - 22; }
      if (emissive) {
        if (L >= 0) { g.fillStyle = (L ? cool : warm)[i % 2]; g.globalAlpha = .55 + rand() * .45; g.fillRect(px, py, pw, ph); g.globalAlpha = 1; }
      } else {
        g.fillStyle = L >= 0 ? (L ? '#9fb4cc' : '#c9a878') : style === 0 ? '#1d2836' : '#252a30'; g.fillRect(px, py, pw, ph);
        if (style === 2) { g.fillStyle = 'rgba(0,0,0,.25)'; for (let k = 0; k < 4; k++) g.fillRect(px, py + k * ph / 4, pw, 2); } // shutters
        if (style === 0) { g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(px, py, pw, ph * .45); }
      }
    }
  };
  const map = canvasTex(N * S, N * S, g => paint(g, false)), emi = canvasTex(N * S, N * S, g => paint(g, true));
  for (const t of [map, emi]) { t.anisotropy = 8; t.repeat.set(1 / N, 1 / N); } // geometry uv units are window cells
  return { map, emi };
}
function asphalt() {
  const map = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#5a5a60'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const v = 70 + rand() * 30 | 0; g.fillStyle = `rgb(${v},${v},${v + 3})`; g.fillRect(rand() * w, rand() * h, 2, 2); }
    for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(20,20,24,.35)'; g.beginPath(); g.ellipse(rand() * w, rand() * h, 10 + rand() * 30, 6 + rand() * 14, rand() * 3, 0, 7); g.fill(); }
  });
  const rough = canvasTex(256, 256, (g, w, h) => { // puddles are smooth, so they mirror the lights
    g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) { const r = g.createRadialGradient(0, 0, 0, 0, 0, 1); r.addColorStop(0, '#0c0c0c'); r.addColorStop(1, 'rgba(12,12,12,0)');
      g.save(); g.translate(rand() * w, rand() * h); g.scale(14 + rand() * 30, 8 + rand() * 18); g.fillStyle = r; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); }
  }, false);
  map.anisotropy = rough.anisotropy = 8;
  return { map, rough };
}
export function glowTexture(inner = 'rgba(255,220,170,1)') {
  return canvasTex(128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, inner); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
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
class Builder { // non-indexed triangles with optional colour, in material groups; lean ones keep only position (and colour)
  constructor(groups = 1, lean = false) { this.lean = lean; this.g = Array.from({ length: groups }, () => ({ p: new Buf(), n: new Buf(), u: new Buf(), c: new Buf() })); }
  tri(gi, a, b, c, n, ua, ub, uc, col) {
    const G = this.g[gi]; G.p.put(a); G.p.put(b); G.p.put(c);
    if (!this.lean) { G.n.put(n); G.n.put(n); G.n.put(n); G.u.put(ua || Z2); G.u.put(ub || Z2); G.u.put(uc || Z2); }
    if (col) { G.c.put(col); G.c.put(col); G.c.put(col); }
  }
  get empty() { return this.g.every(G => !G.p.n); }
  geometry(withColor) {
    const geo = new THREE.BufferGeometry(), cat = k => {
      const out = new Float32Array(this.g.reduce((s, G) => s + G[k].n, 0)); let o = 0;
      for (const G of this.g) { out.set(G[k].a.subarray(0, G[k].n), o); o += G[k].n; }
      return out;
    };
    const put = (name, k, size) => geo.setAttribute(name, new THREE.BufferAttribute(cat(k), size).onUpload(dropArray));
    let start = 0;
    this.g.forEach((G, i) => { const cnt = G.p.n / 3; if (cnt) geo.addGroup(start, cnt, i); start += cnt; });
    put('position', 'p', 3);
    if (!this.lean) { put('normal', 'n', 3); put('uv', 'u', 2); }
    if (withColor) put('color', 'c', 3);
    geo.computeBoundingSphere();
    this.g = null; // the scratch buffers can go now
    return geo;
  }
}
const UP = [0, 1, 0], DOWN = [0, -1, 0];
function joinNormal(pts, i) { // unit left normal at vertex i and its mitre factor
  const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
  let d1x = p[0] - a[0], d1z = p[1] - a[1], d2x = b[0] - p[0], d2z = b[1] - p[1];
  const l1 = Math.hypot(d1x, d1z) || 1, l2 = Math.hypot(d2x, d2z) || 1;
  d1x /= l1; d1z /= l1; d2x /= l2; d2z /= l2;
  if (i === 0) { d1x = d2x; d1z = d2z; } if (i === pts.length - 1) { d2x = d1x; d2z = d1z; }
  let nx = d1z + d2z, nz = -d1x - d2x; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
  return [nx, nz, Math.min(2.5, 1 / Math.max(.2, nx * d1z - nz * d1x))];
}
function ribbon(B, gi, pts, hw, y, uScale, col) { // flat strip along a polyline, mitred joins
  if (pts.length < 2) return;
  const L = [], R = [], U = [0];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], [nx, nz, m] = joinNormal(pts, i);
    L.push([p[0] + nx * hw * m, y, p[1] + nz * hw * m]); R.push([p[0] - nx * hw * m, y, p[1] - nz * hw * m]);
    if (i) U.push(U[i - 1] + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) / uScale);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    B.tri(gi, L[i], R[i], L[i + 1], UP, [U[i], 0], [U[i], 1], [U[i + 1], 0], col);
    B.tri(gi, R[i], R[i + 1], L[i + 1], UP, [U[i], 1], [U[i + 1], 1], [U[i + 1], 0], col);
  }
}
function offsetLine(pts, off) { // polyline shifted to the left by off metres
  return pts.map((p, i) => { const [nx, nz, m] = joinNormal(pts, i); return [p[0] + nx * off * m, p[1] + nz * off * m]; });
}
function dashes(B, pts, hw, y, dash, gap, trim0, trim1, col) { // dashed (gap > 0) or solid line along a polyline
  let total = 0; const cum = [0];
  for (let i = 1; i < pts.length; i++) { total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); cum.push(total); }
  const at = s => { let i = 1; while (i < pts.length - 1 && cum[i] < s) i++; const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; };
  const step = gap > 0 ? dash + gap : 6;
  for (let s = trim0; s < total - trim1 - .5; s += step) {
    const e = Math.min(total - trim1, s + (gap > 0 ? dash : step));
    const seg = [at(s)]; for (let i = 1; i < pts.length - 1; i++) if (cum[i] > s && cum[i] < e) seg.push(pts[i]); seg.push(at(e));
    ribbon(B, 0, seg, hw, y, 1, col);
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
  const m = new THREE.Mesh(geo, mat); m.position.y = y; return m;
}
const layerMat = (opts, order) => new THREE.MeshStandardMaterial({ ...opts, polygonOffset: true, polygonOffsetFactor: -order, polygonOffsetUnits: -order * 2 });

const PASTEL = ['#e8b4b4', '#b8dcc0', '#f0dca0', '#a8cce8', '#f4ead8', '#d4b8e0', '#f0c49c', '#c8e0a8'];
const GLASS = ['#7f9fb8', '#6f8fa8', '#9fb2c0', '#8aa0a6', '#a89a86', '#5f7f9a'];
const CONCRETE = ['#cfc8bc', '#b8b4ac', '#d8d0c0', '#a8a49c', '#c4bcb0', '#e0dcd2'];
const hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const pick = list => list[Math.floor(rand() * list.length)];

// ------------------------------------------------------------------ meshes
export function buildCityMeshes(C, scene, q) {
  const root = new THREE.Group(); scene.add(root);
  const { x0, z0, x1, z1 } = C.bounds, W = x1 - x0, H = z1 - z0;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(W + 3000, H + 3000).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x2c2b2f, roughness: .95 }));
  ground.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); root.add(ground);
  root.add(flatMesh(C.green, .06, layerMat({ color: 0x2f4a2c, roughness: 1 }, 2)));
  root.add(flatMesh(C.plaza, .07, layerMat({ color: 0x5f5a54, roughness: .7 }, 3)));
  // footpaths, roads, road paint and buildings go in 500 m chunks, so the ones off screen are skipped; each chunk is built and let go in turn
  const byChunk = (list, at, CH = 500) => {
    const m = new Map();
    for (const it of list) { const [x, z] = at(it), k = key(Math.floor(x / CH), Math.floor(z / CH)); (m.get(k) || m.set(k, []).get(k)).push(it); }
    return [...m.values()];
  };
  const pathMat = layerMat({ color: 0x6b6660, roughness: .55 }, 4);
  for (const list of byChunk(C.paths, p => p.pts[0])) {
    const PB = new Builder();
    for (const p of list) ribbon(PB, 0, p.pts, p.w / 2, p.br ? .17 : .09, 4);
    root.add(new THREE.Mesh(PB.geometry(), pathMat));
  }
  root.add(flatMesh(C.decks, .16, layerMat({ color: 0x77757a, roughness: .6 }, 5)));

  // roads and Singapore-style markings: white dashed lanes, single yellow kerb lines
  const tex = asphalt(), deg = C.und.map(a => a.length), WHITE = [.92, .92, .88], YELLOW = [.95, .72, .12];
  const roadMat = layerMat({ map: tex.map, roughnessMap: tex.rough, roughness: 1, metalness: 0, color: 0xffffff, envMapIntensity: 1.8 }, 6);
  const paintMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xa8a8a8, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 }); // road paint is retroreflective, so it reads at night
  for (const list of byChunk(C.edges, e => e.pts[0])) {
    const RB = new Builder(), MB = new Builder(1, true);
    for (const e of list) {
      const y = .18 + Math.max(0, e.l) * .012;
      ribbon(RB, 0, e.pts, e.w / 2, y, 10);
      if (e.k === 6) continue;
      const t0 = deg[e.a] >= 3 ? 8 : 0, t1 = deg[e.b] >= 3 ? 8 : 0, my = y + .03;
      dashes(MB, offsetLine(e.pts, e.w / 2 - .35), .07, my, 0, 0, t0, t1, YELLOW);
      dashes(MB, offsetLine(e.pts, -e.w / 2 + .35), .07, my, 0, 0, t0, t1, YELLOW);
      const lanes = e.ln || Math.max(1, Math.round(e.w / 3.4));
      if (!e.o && e.w >= 6) {
        dashes(MB, e.pts, .08, my, 3, 6, t0, t1, WHITE);
        const per = Math.max(1, Math.floor(lanes / 2));
        for (let i = 1; i < per; i++) { const o = (e.w / 2) * i / per; dashes(MB, offsetLine(e.pts, o), .06, my, 3, 6, t0, t1, WHITE); dashes(MB, offsetLine(e.pts, -o), .06, my, 3, 6, t0, t1, WHITE); }
      } else if (e.o && lanes >= 2) {
        for (let i = 1; i < lanes; i++) dashes(MB, offsetLine(e.pts, -e.w / 2 + e.w * i / lanes), .06, my, 3, 6, t0, t1, WHITE);
      }
    }
    root.add(new THREE.Mesh(RB.geometry(), roadMat));
    if (!MB.empty) root.add(new THREE.Mesh(MB.geometry(true), paintMat));
  }
  const PP = new Builder();
  for (const [ax, az, bx, bz] of C.parapets) {
    const l = Math.hypot(bx - ax, bz - az), n = [(bz - az) / l, 0, -(bx - ax) / l], m = [-n[0], 0, -n[2]];
    const a0 = [ax, .15, az], b0 = [bx, .15, bz], a1 = [ax, 1.05, az], b1 = [bx, 1.05, bz];
    PP.tri(0, a0, b1, b0, n); PP.tri(0, a0, a1, b1, n); PP.tri(0, a0, b0, b1, m); PP.tri(0, a0, b1, a1, m);
  }
  if (C.parapets.length) root.add(new THREE.Mesh(PP.geometry(), new THREE.MeshStandardMaterial({ color: 0x8c8a86, roughness: .8 })));

  // buildings
  const styles = [windowTextures(0), windowTextures(1), windowTextures(2)];
  const wallMats = styles.map((s, i) => new THREE.MeshStandardMaterial({ map: s.map, emissiveMap: s.emi, emissive: 0xffffff, emissiveIntensity: 1.25, vertexColors: true,
    roughness: i === 0 ? .25 : .8, metalness: i === 0 ? .55 : 0, envMapIntensity: i === 0 ? 1.4 : .5 }));
  for (const m of wallMats) m.onBeforeCompile = sh => { // a lit window right beside the camera is a soft glow, not a floodlight (it's the far ones that make the skyline)
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= mix(.3, 1., smoothstep(6., 32., length(vViewPosition)));');
  };
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x55545a, roughness: .9, vertexColors: true });
  const beacons = [], chunks = byChunk(C.buildings.filter(b => b.rings[0].length >= 3), b => b.rings[0][0]);
  for (const list of chunks) {
    const B = new Builder(4);
    for (const b of list) {
      const outer = b.rings[0];
      const foot = Math.abs(area(outer)), style = b.h >= 60 ? 0 : (b.h <= 16 && foot < 900 ? 2 : 1);
      const col = hex(b.c || pick(style === 0 ? GLASS : style === 2 ? PASTEL : CONCRETE));
      const bay = style === 0 ? 3 : style === 2 ? 4.5 : 3.6, floor = style === 0 ? 4 : 3.5, u0 = Math.floor(rand() * 8), v0 = Math.floor(rand() * 8);
      const rings = b.rings.map((r, i) => (i === 0) === (area(r) > 0) ? r : r.slice().reverse()); // outer positive, holes negative
      const top = b.h, bot = b.mh;
      for (const r of rings) {
        let u = u0;
        for (let i = 0; i < r.length; i++) {
          const p = r[i], qq = r[(i + 1) % r.length], len = Math.hypot(qq[0] - p[0], qq[1] - p[1]); if (len < .05) continue;
          const n = [(qq[1] - p[1]) / len, 0, -(qq[0] - p[0]) / len];
          const pb = [p[0], bot, p[1]], qb = [qq[0], bot, qq[1]], qt = [qq[0], top, qq[1]], pt = [p[0], top, p[1]];
          const ua = u, ub = u + len / bay, vb = v0 + bot / floor, vt = v0 + top / floor;
          B.tri(style, pb, qt, qb, n, [ua, vb], [ub, vt], [ub, vb], col);
          B.tri(style, pb, pt, qt, n, [ua, vb], [ua, vt], [ub, vt], col);
          u = ub;
        }
      }
      const contour = rings[0].map(([x, z]) => new THREE.Vector2(x, z)), holes = rings.slice(1).map(r => r.map(([x, z]) => new THREE.Vector2(x, z)));
      let faces; try { faces = THREE.ShapeUtils.triangulateShape(contour, holes); } catch { faces = []; }
      const all = [...contour, ...holes.flat()], rc = col.map(v => v * .55 + .12);
      for (const [i, j, k] of faces) {
        const A = all[i], Bv = all[j], Cv = all[k];
        const cross = (Bv.x - A.x) * (Cv.y - A.y) - (Bv.y - A.y) * (Cv.x - A.x);
        const [p1, p2] = cross > 0 ? [Bv, Cv] : [Cv, Bv]; // wind every roof triangle to face up
        B.tri(3, [A.x, top, A.y], [p2.x, top, p2.y], [p1.x, top, p1.y], UP, null, null, null, rc);
        if (bot > .5) B.tri(3, [A.x, bot, A.y], [p1.x, bot, p1.y], [p2.x, bot, p2.y], DOWN, null, null, null, rc);
      }
      if (b.h >= 120 && bot < 3) { let cx = 0, cz = 0; for (const [x, z] of outer) { cx += x; cz += z; } beacons.push([cx / outer.length, top + 1, cz / outer.length]); }
    }
    root.add(new THREE.Mesh(B.geometry(true), [...wallMats, roofMat]));
  }

  // red aviation lights on the tall towers
  const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, .25, .2), toneMapped: false });
  const bm = new THREE.InstancedMesh(new THREE.SphereGeometry(1.1, 8, 6), beaconMat, Math.max(1, beacons.length));
  const M = new THREE.Matrix4(); beacons.forEach((p, i) => bm.setMatrixAt(i, M.makeTranslation(...p))); bm.count = beacons.length; root.add(bm);

  // street lamps along main roads, with light pools on the wet road
  const lamps = [];
  C.edges.forEach((e, ei) => {
    if (e.k > 5 && e.k !== 7) return;
    const step = e.k <= 2 ? 30 : 38, sides = e.w >= 10 ? [1, -1] : [1];
    for (const side of sides) for (let s = 8 + rand() * 10; s < e.len - 4; s += step) {
      const p = edgePose(C, ei, s, 1, side * (e.w / 2 + .9));
      if (C.inBuilding(p.x, p.z) || C.inWater(p.x, p.z)) continue;
      lamps.push([p.x, p.z, p.a + (side > 0 ? -Math.PI / 2 : Math.PI / 2)]);
    }
  });
  // lamps and trees are instanced in 1 km blocks, so the blocks off screen are skipped too
  const blocks = list => byChunk(list, it => it, 1000);
  const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = n; return m; };
  const poleGeo = new THREE.CylinderGeometry(.11, .16, 9, 6).translate(0, 4.5, 0), poleMat = new THREE.MeshStandardMaterial({ color: 0x5a5e66, roughness: .6, metalness: .6 });
  const headGeo = new THREE.BoxGeometry(1.6, .22, .5).translate(.8, 8.9, 0), headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.5, 1.7), toneMapped: false });
  const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    poolMat = new THREE.MeshBasicMaterial({ map: glowTexture('rgba(255,205,150,0.55)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const Q = new THREE.Quaternion(), S1 = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0), P3 = new THREE.Vector3(), SP = new THREE.Vector3(15, 1, 15);
  for (const list of blocks(lamps)) {
    const pole = inst(poleGeo, poleMat, list.length), head = inst(headGeo, headMat, list.length), pool = inst(poolGeo, poolMat, list.length);
    list.forEach(([x, z, a], i) => {
      Q.setFromAxisAngle(Y, -a); M.compose(P3.set(x, 0, z), Q, S1); pole.setMatrixAt(i, M); head.setMatrixAt(i, M);
      M.compose(P3.set(x + Math.cos(a) * 2.2, .26, z + Math.sin(a) * 2.2), Q, SP); pool.setMatrixAt(i, M);
    });
    pool.renderOrder = 2; root.add(pole, head, pool);
  }

  // rain trees: in parks and along the big roads. q.trees is per 13.4 km² (the Marina Bay slice it was tuned on); every park
  // and road gets its share, thinned evenly rather than filling the first ones listed
  const perArea = q.trees * Math.max(1, W * H / 13.4e6), parkT = [], roadT = [];
  for (const g of C.green) {
    const [bx0, bz0, bx1, bz1] = g.bb, n = Math.min(60, Math.floor((bx1 - bx0) * (bz1 - bz0) / 500));
    for (let i = 0; i < n * 3; i++) {
      const x = bx0 + rand() * (bx1 - bx0), z = bz0 + rand() * (bz1 - bz0);
      if (inPoly(x, z, g) && !C.inBuilding(x, z) && !C.roadAt(x, z, 2)) parkT.push([x, z]);
    }
  }
  C.edges.forEach((e, ei) => {
    if (e.k > 3) return;
    for (let s = 6; s < e.len - 6; s += 13) {
      const p = edgePose(C, ei, s, 1, e.w / 2 + 3.5);
      if (!C.inBuilding(p.x, p.z) && !C.inWater(p.x, p.z) && !C.roadAt(p.x, p.z, 1.2)) roadT.push([p.x, p.z]);
    }
  });
  const thin = (list, n) => list.length <= n ? list : list.filter(() => rand() < n / list.length);
  const trees = [...thin(parkT, perArea), ...thin(roadT, perArea * .6)];
  const trunkGeo = new THREE.CylinderGeometry(.25, .4, 4.6, 5).translate(0, 2.3, 0), trunkMat = new THREE.MeshStandardMaterial({ color: 0x3a2c22, roughness: 1 });
  const crownGeo = new THREE.IcosahedronGeometry(1, 1).scale(4.2, 2.1, 4.2).translate(0, 6, 0), crownMat = new THREE.MeshStandardMaterial({ color: 0x2f5636, roughness: .9 });
  for (const list of blocks(trees)) {
    const trunk = inst(trunkGeo, trunkMat, list.length), crown = inst(crownGeo, crownMat, list.length);
    // canopies start 3.5 m up or more, above a person on the pavement and the camera behind them
    list.forEach(([x, z], i) => { const s = .7 + rand() * .6, sy = .9 + rand() * .4; Q.setFromAxisAngle(Y, rand() * 6.28); M.compose(P3.set(x, 0, z), Q, new THREE.Vector3(s, sy, s)); trunk.setMatrixAt(i, M); crown.setMatrixAt(i, M); });
    root.add(trunk, crown);
  }

  return { root, beaconMat, counts: { buildings: C.buildings.length, chunks: chunks.length, lamps: lamps.length, trees: trees.length, beacons: beacons.length } };
}

export function waterShapesGeometry(C) {
  return new THREE.ShapeGeometry(shapesOf(C.water));
}
