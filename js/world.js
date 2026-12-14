'use strict';
// World data: block layout, districts, buildings, props, parking, collision. Drawing lives in draw.js.
const TILE = 64, BLK = 7, BS = BLK * TILE;
// one letter per city block; roads run between blocks (left-hand traffic)
const LAYOUT = [
  'NNBBTTTIGAA',
  'NNBBTTTIGAA',
  'NNBBTTTIGAA',
  'JJOOOPOOGAA',
  'JJOCCPMMwEE',
  'JJCCCMMMwEE',
  'wwwwwwwwwww',
  'wwwSSSSwwww',
  'wwwSSSSwwww'
];
const NB = LAYOUT[0].length, MB = LAYOUT.length, MW = NB * BLK + 2, MH = MB * BLK + 2, WW = MW * TILE, WH = MH * TILE;
const GRASS = 0, ROAD = 1, WALK = 2, WATER = 3, SAND = 4, TARMAC = 5;
const PERSP = 0.0055;
const NAMES = { N: 'Bukit Timah', B: 'Bukit Timah', T: 'Toa Payoh', I: 'Little India', G: 'Geylang', A: 'Changi', O: 'Orchard',
  P: 'Fort Canning', C: 'Chinatown', M: 'Marina Bay', E: 'East Coast', J: 'Jurong', S: 'Sentosa', w: 'Straits' };

let seed = 20261214;
const srnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const sr = (a, b) => a + srnd() * (b - a);
const pick = a => a[Math.floor(srnd() * a.length)];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const code = (bx, by) => (bx < 0 || by < 0 || bx >= NB || by >= MB) ? null : LAYOUT[by][bx];
const jx = k => (BLK * k + 1) * TILE; // centre of the road between block k-1 and k

const W = {
  tiles: new Uint8Array(MW * MH), bridge: new Uint8Array(MW * MH), b: [], trees: [], lamps: [], neon: [],
  erp: [], cams: [], covers: [], doors: [], places: {}, parking: [], pools: [], chimneys: [], planes: [],
  runway: null, grid: [], labels: [], busLanes: [], services: [], mrt: null, park: null
};
W.t = (x, y) => (x < 0 || y < 0 || x >= MW || y >= MH) ? -1 : W.tiles[y * MW + x];
W.isRoad = (x, y) => W.t(x, y) === ROAD;
W.at = (px, py) => W.t(Math.floor(px / TILE), Math.floor(py / TILE));
W.district = (px, py) => NAMES[code(clamp(Math.floor(px / BS), 0, NB - 1), clamp(Math.floor(py / BS), 0, MB - 1))];
const setT = (x0, x1, y0, y1, t, only) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++)
    if (x >= 0 && y >= 0 && x < MW && y < MH && (only === undefined || W.tiles[y * MW + x] !== only)) W.tiles[y * MW + x] = t;
};

function addB(o) {
  const b = Object.assign({ solid: true, floors: Math.max(1, Math.round(o.ht / 1.6)) }, o);
  W.b.push(b); return b;
}
function shophouses(X, Y, len, depth, horiz, palette, neonChance, face) {
  let p = 0;
  while (p < len - 20) {
    const w = Math.min(sr(34, 58), len - p);
    const b = horiz
      ? addB({ x: X + p, y: Y, w: w - 2, h: depth, ht: sr(2.6, 4), roof: pick(palette), kind: 'shop' })
      : addB({ x: X, y: Y + p, w: depth, h: w - 2, ht: sr(2.6, 4), roof: pick(palette), kind: 'shop' });
    b.wall = b.roof;
    if (srnd() < neonChance) {
      const c = pick(['#ff3d8b', '#2de2c4', '#ffd23f', '#ff5a36', '#7b6cff', '#ff2e4d']);
      W.neon.push(horiz
        ? { x: b.x + 6, y: face < 0 ? b.y - 4 : b.y + b.h, w: b.w - 12, h: 4, c }
        : { x: face < 0 ? b.x - 4 : b.x + b.w, y: b.y + 6, w: 4, h: b.h - 12, c });
    }
    W.doors.push({ x: b.x + b.w / 2 + (horiz ? 0 : face * (depth / 2 + 14)), y: b.y + b.h / 2 + (horiz ? face * (depth / 2 + 14) : 0) });
    p += w;
  }
}
function shopRing(X, Y, S, pal, nc) {
  const d = 60;
  shophouses(X + 8, Y + 8, S - 16, d, true, pal, nc, -1);
  shophouses(X + 8, Y + S - 8 - d, S - 16, d, true, pal, nc, 1);
  shophouses(X + 8, Y + 8 + d + 4, S - 16 - 2 * d - 8, d, false, pal, nc, -1);
  shophouses(X + S - 8 - d, Y + 8 + d + 4, S - 16 - 2 * d - 8, d, false, pal, nc, 1);
}
const grassBlock = (tx, ty) => setT(tx, tx + 4, ty, ty + 4, GRASS);
const palms = (X, Y, n, x0, y0, x1, y1) => { for (let i = 0; i < n; i++) W.trees.push({ x: X + sr(x0, x1), y: Y + sr(y0, y1), r: sr(13, 18), palm: true }); };

const HDB = ['#d9534f', '#3e8ed0', '#4caf7a', '#f0b429', '#9b6bd3'];
const PASTEL = ['#f4a7b9', '#9fd8cb', '#ffd79a', '#b9c6ff', '#f7c59f', '#c3e6a6', '#ffb3a7'];
const GEY = ['#c98f6b', '#b07a9e', '#8fa7b5', '#d6b46a', '#a8857a'];
const LI = ['#ff4fa3', '#21c7b6', '#ff9a1f', '#ffd12e', '#9be22d', '#8a5cff', '#ff5a5a'];
const GLASS = ['#5d8fb8', '#4a7aa3', '#6aa6c9', '#3f6d8f', '#7fb3c9'];
const BOX = ['#c0392b', '#2e86c1', '#27ae60', '#e67e22', '#7f8c8d', '#8e44ad', '#d4ac0d'];

function buildBlock(bx, by, c) {
  const tx = bx * BLK + 2, ty = by * BLK + 2, X = tx * TILE, Y = ty * TILE, S = 5 * TILE, m = 14;
  if (c !== 'N') for (const [u, v] of [[0, 0], [.5, 0], [1, 0], [0, .5], [1, .5], [0, 1], [.5, 1], [1, 1]])
    W.lamps.push({ x: X + 4 + u * (S - 8), y: Y + 4 + v * (S - 8) });
  if (c === 'T') {
    setT(tx + 1, tx + 3, ty + 1, ty + 3, GRASS);
    if (bx === 5 && by === 1) {
      addB({ x: X + 50, y: Y + 70, w: 220, h: 170, ht: 1.8, roof: '#c8463c', wall: '#e6d2b5', kind: 'hawker', label: 'FOOD CENTRE' });
      W.places.hawker = { x: X + S / 2, y: Y + 40 };
    } else if (bx === 6 && by === 1) {
      W.covers.push(addB({ x: X + 30, y: Y + 40, w: 260, h: 240, ht: 4.5, roof: '#8d8a96', wall: '#bdb8c4', kind: 'carpark', solid: false }));
      W.places.carpark = { x: X + S / 2, y: Y + S / 2 };
      for (const yy of [80, 160, 240]) for (let i = 0; i < 6; i++) W.parking.push({ x: X + 62 + i * 40, y: Y + yy, a: Math.PI / 2, kind: 'civ' });
    } else {
      const acc = HDB[(bx + by * 3) % HDB.length], n = 100 + (by * NB + bx) * 2;
      addB({ x: X + m + 6, y: Y + m + 8, w: S - 2 * m - 12, h: 62, ht: sr(10, 13), roof: '#e9e1d2', wall: '#efe6d6', accent: acc, kind: 'hdb', num: n });
      addB({ x: X + m + 6, y: Y + S - m - 70, w: S - 2 * m - 12, h: 62, ht: sr(10, 13), roof: '#e9e1d2', wall: '#efe6d6', accent: acc, kind: 'hdb', num: n + 1 });
      W.covers.push(addB({ x: X + S / 2 - 9, y: Y + m + 70, w: 18, h: S - 2 * m - 148, ht: .9, roof: '#a33b3b', wall: '#a33b3b', kind: 'linkway', solid: false }));
      for (let i = 0; i < 4; i++) W.trees.push({ x: X + sr(60, S - 60), y: Y + sr(120, S - 120), r: sr(14, 22) });
      if (bx === 4 && by === 0) W.places.home = { x: X + S / 2, y: Y + S - 10, blk: n + 1 };
      W.doors.push({ x: X + S / 2, y: Y + 8 }, { x: X + S / 2, y: Y + S - 8 });
    }
  } else if (c === 'G' || c === 'C' || c === 'I') {
    shopRing(X, Y, S, c === 'G' ? GEY : c === 'I' ? LI : PASTEL, c === 'G' ? .75 : c === 'I' ? .9 : .45);
    if (c === 'G' && srnd() < .5) addB({ x: X + 120, y: Y + 120, w: 80, h: 80, ht: sr(7, 9), roof: '#6b5a7a', wall: '#8a7799', kind: 'hotel' });
    if (c === 'I') addB({ x: X + 100, y: Y + 110, w: 120, h: 100, ht: 2.2, roof: '#3aa17e', wall: '#d9c9a8', kind: 'market', label: 'MARKET' });
    if (c === 'G' && bx === 8 && by === 1) W.places.durian = { x: X - 18, y: Y + S / 2 };
    if (bx === 3 && by === 4) {
      W.places.police = { x: X + S / 2, y: Y + S / 2 };
      addB({ x: X + 100, y: Y + 100, w: 120, h: 120, ht: 5, roof: '#2b4f8c', wall: '#d8dde8', kind: 'police', label: 'POLICE' });
    }
    if (bx === 2 && by === 5) {
      W.places.hospital = { x: X + S / 2, y: Y + S / 2 };
      addB({ x: X + 90, y: Y + 90, w: 140, h: 140, ht: 8, roof: '#e8eef2', wall: '#f2f5f7', kind: 'hospital' });
    }
  } else if (c === 'O') {
    addB({ x: X + 40, y: Y + 40, w: S - 80, h: S - 80, ht: sr(6, 9), roof: pick(['#3c4a6b', '#4b3c6b', '#2f5e6b']), wall: pick(GLASS), kind: 'mall', label: bx === 2 && by === 3 ? 'FOOD COURT' : undefined });
    for (let i = 0; i < 6; i++) { const u = (i + .5) / 6 * (S - 40) + 20; W.trees.push({ x: X + u, y: Y + 18, r: 15 }, { x: X + u, y: Y + S - 18, r: 15 }); }
    W.doors.push({ x: X + S / 2, y: Y + 26 }, { x: X + S / 2, y: Y + S - 26 }, { x: X + 26, y: Y + S / 2 });
    if (bx === 4 && by === 3) W.places.job = { x: X + S / 2, y: Y + S - 26 };
  } else if (c === 'P') {
    grassBlock(tx, ty);
    for (let i = 0; i < 22; i++) W.trees.push({ x: X + sr(20, S - 20), y: Y + sr(20, S - 20), r: sr(16, 28) });
  } else if (c === 'M') {
    const cells = [[0, 0], [1, 0], [0, 1], [1, 1]].sort(() => srnd() - .5).slice(0, 2 + Math.floor(srnd() * 3));
    for (const [u, v] of cells) {
      const w = sr(90, 120), h = sr(90, 120);
      addB({ x: X + 20 + u * 150 + (130 - w) / 2, y: Y + 20 + v * 150 + (130 - h) / 2, w, h, ht: sr(18, 30), roof: pick(['#253b52', '#2c4560', '#1f3347']), wall: pick(GLASS), kind: 'tower' });
    }
    W.doors.push({ x: X + S / 2, y: Y + 8 }, { x: X + 8, y: Y + S / 2 });
  } else if (c === 'N') { // nature reserve: dense rainforest
    grassBlock(tx, ty);
    for (let i = 0; i < 28; i++) W.trees.push({ x: X + sr(16, S - 16), y: Y + sr(16, S - 16), r: sr(18, 32) });
    W.lamps.push({ x: X + 4, y: Y + 4 }, { x: X + S - 4, y: Y + S - 4 });
  } else if (c === 'B') { // landed bungalows with pools
    grassBlock(tx, ty);
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const lx = X + 10 + u * 155, ly = Y + 10 + v * 155;
      addB({ x: lx + 16, y: ly + 18, w: sr(70, 90), h: sr(56, 70), ht: sr(2, 2.8), roof: pick(['#b5523b', '#a0473a', '#5a6470', '#ece8e0', '#7d8b6a']), wall: '#efe9df', kind: 'house' });
      W.pools.push({ x: lx + 16, y: ly + 100, w: 60, h: 28 });
      W.trees.push({ x: lx + 128, y: ly + 28, r: 16 }, { x: lx + 20, y: ly + 140, r: 12 });
      const spot = { x: lx + 110, y: ly + 110, a: 0, kind: 'lux' };
      W.parking.push(spot);
      if (bx === 3 && by === 1 && u === 0 && v === 1) { spot.reserved = true; W.places.bungalow = { x: spot.x, y: spot.y }; }
      W.doors.push({ x: lx + 60, y: v ? Y + S - 4 : Y + 4 });
    }
  } else if (c === 'J') {
    if (by === 5) { // port: container stacks, open lane, cranes over the quay
      for (let row = 0; row < 4; row++) for (let i = 0; i < 4; i++) {
        const col = pick(BOX);
        addB({ x: X + 14 + i * 74, y: Y + 14 + row * 32, w: 66, h: 26, ht: sr(1.2, 2.8), roof: col, wall: col, kind: 'container' });
      }
      for (const cx of [70, 230]) {
        addB({ x: X + cx - 30, y: Y + 236, w: 14, h: 14, ht: 9, roof: '#e0a43a', wall: '#c98a2a', kind: 'leg' });
        addB({ x: X + cx + 16, y: Y + 236, w: 14, h: 14, ht: 9, roof: '#e0a43a', wall: '#c98a2a', kind: 'leg' });
        addB({ x: X + cx - 26, y: Y + 210, w: 52, h: 260, ht: 9.6, roof: '#f0b13e', wall: '#c98a2a', kind: 'boom', solid: false });
      }
      if (bx === 1) W.places.port = { x: X + S / 2, y: Y + 175 };
      if (bx === 0) W.places.gum = { x: X + S / 2, y: Y + 175 };
      for (let i = 0; i < 4; i++) W.parking.push({ x: X + 50 + i * 70, y: Y + 205, a: 0, kind: 'van' });
    } else { // warehouses and a chimney
      addB({ x: X + 20, y: Y + 20, w: 280, h: 120, ht: 2.6, roof: '#8f9aa5', wall: '#b7bec6', kind: 'warehouse' });
      addB({ x: X + 20, y: Y + 172, w: 180, h: 128, ht: 2.4, roof: pick(['#9aa38c', '#a58f7c', '#8f9aa5']), wall: '#c2c6b8', kind: 'warehouse' });
      W.chimneys.push(addB({ x: X + 234, y: Y + 210, w: 30, h: 30, ht: 12, roof: '#5c524d', wall: '#a8998f', kind: 'chimney' }));
      for (let i = 0; i < 4; i++) W.parking.push({ x: X + 50 + i * 60, y: Y + 156, a: 0, kind: 'van' });
      W.doors.push({ x: X + S / 2, y: Y + 8 });
    }
  } else if (c === 'E') { // East Coast park
    grassBlock(tx, ty);
    palms(X, Y, 12, 20, 20, S - 20, S - 20);
    if (bx === 9 && by === 4) {
      addB({ x: X + 60, y: Y + 90, w: 200, h: 120, ht: 1.8, roof: '#e0703a', wall: '#f2dcc0', kind: 'hawker', label: 'SEAFOOD' });
      W.doors.push({ x: X + S / 2, y: Y + 70 });
    }
  } else if (c === 'S' && bx === 6 && by === 7) { // Shiokland theme park: coaster, wheel, castle, carousel
    grassBlock(tx, ty);
    addB({ x: X + 214, y: Y + 200, w: 84, h: 88, ht: 4.2, roof: '#ff7ac8', wall: '#ffd1ea', kind: 'castle', label: 'CASTLE' });
    addB({ x: X + 26, y: Y + 214, w: 70, h: 70, ht: 1.6, roof: '#ffd23f', wall: '#ff5a5a', kind: 'carousel' });
    W.park = { cx: X + 150, cy: Y + 122, rx: 112, ry: 58, wheel: { x: X + 150, y: Y + 262, r: 40 }, sign: { x: X + S / 2, y: Y + 34 } };
    W.places.park = { x: X + S / 2, y: Y + 10 };
    palms(X, Y, 6, 20, 290, S - 20, S - 12);
  } else if (c === 'S') { // Sentosa resorts
    grassBlock(tx, ty);
    const w = sr(160, 220), h = sr(90, 120);
    addB({ x: X + 40, y: Y + 40, w, h, ht: sr(5, 7), roof: pick(['#f4efe6', '#f2d7c9', '#d9eef0']), wall: '#ffffff', kind: 'resort' });
    W.pools.push({ x: X + 50, y: Y + 50 + h, w: w * .6, h: 30 });
    palms(X, Y, 10, 16, 16, S - 16, S - 16);
    W.doors.push({ x: X + S / 2, y: Y + 8 });
    if (bx === 4 && by === 8) W.places.resort = { x: X + S / 2, y: Y + 10 };
  }
}

function buildCity() {
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const rx = x % BLK < 2, ry = y % BLK < 2, bx = Math.floor(x / BLK), by = Math.floor(y / BLK);
    let land = false;
    for (const ax of rx ? [bx - 1, bx] : [bx]) for (const ay of ry ? [by - 1, by] : [by]) { const c = code(ax, ay); if (c && c !== 'w') land = true; }
    W.tiles[y * MW + x] = !land ? WATER : (rx || ry) ? ROAD : WALK;
  }
  // bridges: Sentosa causeway and the bay-mouth bridge
  for (const [x0, x1, y0, y1] of [[35, 36, 44, 48], [58, 62, 42, 43]]) {
    setT(x0, x1, y0, y1, ROAD);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) W.bridge[y * MW + x] = 1;
  }
  for (let by = 0; by < MB; by++) for (let bx = 0; bx < NB; bx++) { const c = code(bx, by); if (c !== 'w' && c !== 'A') buildBlock(bx, by, c); }
  // Changi airport: one tarmac apron over the A blocks, ringed by perimeter roads
  setT(65, 76, 2, 27, TARMAC);
  addB({ x: 66 * TILE, y: 8 * TILE, w: 3 * TILE, h: 12 * TILE, ht: 4, roof: '#cfd8e3', wall: '#9fb4c8', kind: 'terminal', label: 'TERMINAL' });
  addB({ x: 75.3 * TILE, y: 22 * TILE, w: 40, h: 40, ht: 14, roof: '#e8eef2', wall: '#b9c7d3', kind: 'ctower' });
  W.runway = { x: 72.2 * TILE, y: 2.6 * TILE, w: 2.4 * TILE, h: 25 * TILE };
  for (const yy of [9.6, 13.1, 16.6]) {
    W.planes.push({ x: 70.5 * TILE, y: yy * TILE, a: Math.PI, alt: 0 });
    addB({ x: 70.5 * TILE - 74, y: yy * TILE - 9, w: 148, h: 18, ht: 1, kind: 'plane', hidden: true });
  }
  W.jet = { x: 73.4 * TILE, y: 27 * TILE, a: -Math.PI / 2, v: 0, alt: 0, wait: 6 };
  W.places.terminal = { x: 65.4 * TILE, y: 14 * TILE };
  for (let y = 4; y < 26; y += 3) W.lamps.push({ x: 65.2 * TILE, y: y * TILE });
  // beaches replace the coast roads at East Coast and on Sentosa's south shore
  setT(65, 78, 40, 43, SAND, WATER);
  setT(21, 50, 61, 64, SAND, WATER);
  W.places.race = { x: 40 * TILE, y: 42.5 * TILE };
  W.places.sentosa = { x: jx(5), y: jx(7) };
  // ERP gantries (v: across a vertical road at tile row r) and speed cameras
  for (const [k, r, v] of [[5, 24, 1], [8, 32, 1], [3, 10, 1], [3, 30, 0], [5, 45, 0], [4, 60, 0]])
    W.erp.push(v ? { x: k * BLK * TILE, y: r * TILE + 28, w: 2 * TILE, h: 8, cd: 0 } : { x: r * TILE + 28, y: k * BLK * TILE, w: 8, h: 2 * TILE, cd: 0 });
  W.cams.push({ x: 46 * TILE, y: jx(6), cd: 0 }, { x: jx(9), y: 10 * TILE, cd: 0 }, { x: 12 * TILE, y: jx(4), cd: 0 }, { x: jx(5), y: 46 * TILE, cd: 0 });
  // bus lanes: the kerbside strip of both lanes along a stretch of road (v: vertical road k, tiles t0..t1)
  W.busLanes = [{ v: false, k: 3, t0: 14, t1: 41, full: true }, { v: true, k: 5, t0: 2, t1: 20 }, { v: false, k: 5, t0: 35, t1: 55 }];
  // the MRT: one elevated line from Changi Airport west to Jurong East, over the road median
  const T = TILE, pts = [[jx(9), 15 * T], [jx(9), jx(3)], [7 * T, jx(3)]], cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  W.mrt = { pts, cum, len: cum[cum.length - 1], stations: [] };
  for (const [name, x, y, ex, ey] of [['Changi Airport', jx(9), 17.5 * T, jx(9) + 84, 17.5 * T], ['Bugis', 53.5 * T, jx(3), 53.5 * T, jx(3) + 84],
    ['Dhoby Ghaut', 39.5 * T, jx(3), 39.5 * T, jx(3) + 84], ['Orchard', 25.5 * T, jx(3), 25.5 * T, jx(3) + 84], ['Jurong East', 11.5 * T, jx(3), 11.5 * T, jx(3) + 84]]) {
    let s = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      if ((ax === bx && x === ax && (y - ay) * (y - by) <= 0) || (ay === by && y === ay && (x - ax) * (x - bx) <= 0)) { s = cum[i - 1] + Math.hypot(x - ax, y - ay); break; }
    }
    const st = { name, x, y, s, ex, ey };
    W.mrt.stations.push(st); W.services.push({ kind: 'mrt', x: ex, y: ey, st });
  }
  const at = (bx, by, u, v) => ({ x: (bx * BLK + 2) * TILE + u, y: (by * BLK + 2) * TILE + v });
  W.services.push(
    Object.assign(at(5, 1, 60, 40), { kind: 'eat', name: 'Toa Payoh Food Centre' }),
    Object.assign(at(2, 3, 160, 20), { kind: 'eat', name: 'Orchard food court' }),
    Object.assign(at(9, 4, 160, 70), { kind: 'eat', name: 'East Coast seafood centre' }),
    Object.assign(at(4, 1, 160, 8), { kind: 'bank', name: 'Toa Payoh branch' }),
    Object.assign(at(4, 3, 160, 20), { kind: 'bank', name: 'Orchard branch' }),
    Object.assign(at(6, 4, 160, 10), { kind: 'bank', name: 'Marina Bay branch' }),
    { kind: 'park', x: W.places.park.x, y: W.places.park.y },
    Object.assign(at(1, 4, 300, 156), { kind: 'cars', name: 'Jurong car showroom' }));
  // collision grid by city block
  W.grid = Array.from({ length: (NB + 1) * (MB + 1) }, () => []);
  for (const b of W.b) {
    if (!b.solid) continue;
    for (let gy = Math.floor(b.y / BS); gy <= Math.floor((b.y + b.h) / BS); gy++)
      for (let gx = Math.floor(b.x / BS); gx <= Math.floor((b.x + b.w) / BS); gx++)
        if (gx >= 0 && gy >= 0 && gx <= NB && gy <= MB) W.grid[gy * (NB + 1) + gx].push(b);
  }
  // map labels: centre of each district's blocks
  const acc = {};
  for (let by = 0; by < MB; by++) for (let bx = 0; bx < NB; bx++) {
    const n = NAMES[code(bx, by)]; if (n === 'Straits') continue;
    (acc[n] = acc[n] || []).push([(bx + .5) * BS, (by + .5) * BS]);
  }
  W.labels = Object.entries(acc).map(([n, ps]) => [n, ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length]);
}
buildCity();

// the bus lane strip under a point (kerbside 22 px of each lane, plain road only), or null
W.busLaneAt = (x, y) => {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  if (laneDir(tx, ty) < 0) return null;
  for (const L of W.busLanes) {
    const along = L.v ? ty : tx, across = L.v ? x : y, k0 = L.k * BLK * TILE, k1 = k0 + 2 * TILE;
    if (along < L.t0 || along > L.t1 || across < k0 || across > k1) continue;
    if (across < k0 + 22 || across > k1 - 22) return L;
  }
  return null;
};
// point and heading at distance s along the MRT line
W.mrtAt = s => {
  const { pts, cum } = W.mrt;
  s = clamp(s, 0, W.mrt.len);
  let i = 1; while (i < pts.length - 1 && cum[i] < s) i++;
  const [ax, ay] = pts[i - 1], [bx, by] = pts[i], k = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
  return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k, a: Math.atan2(by - ay, bx - ax) };
};
// the Shiokland coaster track: a figure of eight
W.coasterAt = u => { const p = W.park; return { x: p.cx + p.rx * Math.sin(u), y: p.cy + p.ry * Math.sin(2 * u), a: Math.atan2(2 * p.ry * Math.cos(2 * u), p.rx * Math.cos(u)) }; };

// the airliner that taxis and takes off from the runway, on a loop
W.updateJet = dt => {
  const j = W.jet;
  if (j.wait > 0) { j.wait -= dt; return; }
  j.v = Math.min(720, j.v + 150 * dt); j.y -= j.v * dt;
  if (j.y < W.runway.y + W.runway.h * .45) j.alt = Math.min(1, j.alt + dt * .5);
  if (j.y < -400) Object.assign(j, { y: 27 * TILE, v: 0, alt: 0, wait: 18 });
};

W.solidAt = (px, py) => { const t = W.at(px, py); return t === -1 || t === WATER; };
// circle vs solid buildings and water; returns the push-out vector or null
W.collide = (x, y, r) => {
  let px = 0, py = 0, hit = false;
  const gx0 = Math.max(0, Math.floor((x - r) / BS)), gx1 = Math.min(NB, Math.floor((x + r) / BS));
  const gy0 = Math.max(0, Math.floor((y - r) / BS)), gy1 = Math.min(MB, Math.floor((y + r) / BS));
  const seen = new Set();
  for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) for (const b of W.grid[gy * (NB + 1) + gx]) {
    if (seen.has(b) || x + r < b.x || x - r > b.x + b.w || y + r < b.y || y - r > b.y + b.h) continue;
    seen.add(b);
    const cx = clamp(x, b.x, b.x + b.w), cy = clamp(y, b.y, b.y + b.h);
    let dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
    if (d >= r) continue;
    if (d < 1e-3) {
      const l = x - b.x, rr = b.x + b.w - x, t = y - b.y, bb = b.y + b.h - y, m = Math.min(l, rr, t, bb);
      if (m === l) { dx = -1; dy = 0; d = -l; } else if (m === rr) { dx = 1; dy = 0; d = -rr; } else if (m === t) { dx = 0; dy = -1; d = -t; } else { dx = 0; dy = 1; d = -bb; }
      px += dx * (r - d); py += dy * (r - d);
    } else { px += dx / d * (r - d); py += dy / d * (r - d); }
    hit = true;
  }
  for (const [ax, ay] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
    if (!W.solidAt(x + ax, y + ay)) continue;
    hit = true;
    const tx = Math.floor((x + ax) / TILE), ty = Math.floor((y + ay) / TILE);
    if (ax > 0) px += tx * TILE - (x + r); else if (ax < 0) px += (tx + 1) * TILE - (x - r);
    if (ay > 0) py += ty * TILE - (y + r); else if (ay < 0) py += (ty + 1) * TILE - (y - r);
  }
  return hit ? { x: px, y: py } : null;
};
W.coverAt = (x, y) => W.covers.find(c => x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.h) || null;
// nearest point to (x, y) where a circle of radius r stands clear of buildings and water
W.freeSpot = (x, y, r) => {
  for (let d = 0; d <= 160; d += 4) for (let k = 0; k < (d ? 16 : 1); k++) {
    const px = x + Math.cos(k * Math.PI / 8) * d, py = y + Math.sin(k * Math.PI / 8) * d;
    if (!W.collide(px, py, r)) return { x: px, y: py };
  }
  return { x, y };
};
for (const s of W.services) Object.assign(s, W.freeSpot(s.x, s.y, 10));
