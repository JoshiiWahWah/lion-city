'use strict';
// Game state, input, simulation, rules (heat, fines, arrests), main loop.
const CHARS = [
  { name: 'Cheng (male)', shirt: '#f4f2ee', logo: '#e8833a', pants: '#8f8256', hair: '#141018', skin: '#d6a179', hands: '#141414', glasses: true, messy: true },
  { name: 'Cheng (female)', shirt: '#fbf8f4', ruffle: true, pants: '#a28c69', hair: '#1a1414', skin: '#e2b08a', hands: '#141414', shades: true, messy: true }
];
// storyline characters: not playable. In the order of the cast reel; names are placeholders until the storyline names them
const CAST = [
  { name: 'DRAGON', top: 'qipao', shirt: '#141016', gold: true, dress: true, pants: '#141016', hs: 'long', bangs: true, hair: '#0e0b10', skin: '#f2d3bd', lips: '#b8323e', shades: true, lens: '#7a1d2a' },
  { name: 'SHARP', top: 'shirt', shirt: '#18161a', pants: '#141216', hs: 'short', hair: '#121014', skin: '#e0ae86', shades: true },
  { name: 'HOOPS', top: 'tank', shirt: '#121014', pants: '#18161c', hs: 'long', hair: '#2a1c16', skin: '#d9a27c', shades: true, lens: '#4e3462', hoops: true, chain: true },
  { name: 'PREP', top: 'ringer', shirt: '#22305e', trim: '#f2f2f2', crest: '#f2f2f2', pants: '#7d7f86', hs: 'tied', bangs: true, hair: '#1a1214', skin: '#ecc29f', glasses: true },
  { name: 'PATCH', top: 'shirt', sleeve: 'short', shirt: '#141216', patch: '#e9e6df', pants: '#141216', hs: 'quiff', hair: '#101014', skin: '#d39a6e', shades: true, chain: true },
  { name: 'DAISY', top: 'cami', shirt: '#f4f1ec', dots: '#26222a', pants: '#5a78a6', bag: '#efece6', hs: 'wavy', hair: '#4a2a1c', skin: '#e4b48e', shades: true, chain: true },
  { name: 'CREAM', shirt: '#141216', print: '#e8833a', pants: '#ece4d2', hs: 'short', hair: '#121014', skin: '#dba67e', shades: true },
  { name: 'MIDNIGHT', shirt: '#151418', crest: '#bdbdbd', pants: '#151418', shorts: true, hs: 'fringe', hair: '#121014', skin: '#d8a178', shades: true },
  { name: 'VIOLET', top: 'knit', shirt: '#18161a', scarf: '#4b3470', pants: '#141216', hs: 'shoulder', hair: '#6a3424', skin: '#ecc6a6', shades: true },
  { name: 'CHAIN', shirt: '#141216', print: '#f0b630', pants: '#141216', hs: 'short', hair: '#0f0e12', skin: '#d29a6c', shades: true, chain: true },
  { name: 'DENIM', top: 'halter', shirt: '#141216', pants: '#9db7d2', hs: 'wavy', hair: '#5c3222', skin: '#dcab84', shades: true, chain: true },
  { name: 'CARGO', top: 'polo', shirt: '#4a2236', pants: '#5a6136', pack: '#16151a', hs: 'fringe', hair: '#121014', skin: '#c99266', shades: true },
  { name: 'SCOUT', shirt: '#ece6d6', pants: '#17161a', pack: '#141318', hs: 'short', hair: '#111014', skin: '#d39c70', shades: true },
  { name: 'SLATE', shirt: '#3e3d40', pants: '#151418', shorts: true, hs: 'short', hair: '#121014', skin: '#c48a5e', shades: true },
  { name: 'FROST', top: 'puffer', shirt: '#5b5d60', hood: true, pack: '#141318', pants: '#56585c', hands: '#141414', hs: 'fringe', hair: '#111014', skin: '#e6b991', glasses: true, chain: true },
  { name: 'SUEDE', top: 'jacket', shirt: '#b08a5e', collar: '#efe4cf', inner: '#141216', pants: '#1d2238', hands: '#141414', hs: 'messy', hair: '#121014', skin: '#e0ad85', glasses: true, chain: true },
  { name: 'NAVY', top: 'puffer', shirt: '#1e2a55', inner: '#55565a', pants: '#2a2c33', hands: '#55565a', hs: 'short', hair: '#121014', skin: '#e8bf9a', glasses: true },
  { name: 'NOIR', top: 'coat', shirt: '#141317', inner: '#f2f2f0', mask: '#a9cbe0', pants: '#252c44', hands: '#121212', hs: 'short', hair: '#111014', skin: '#e2b18a', shades: true }
];
const SAVE_KEY = 'lioncity.v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {}; } catch (e) { saved = {}; }
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ cash: G.cash, char: G.char, done: G.done, rode: G.firstRide, bank: G.bank, days: G.days, coe: G.coe, story: G.story })); } catch (e) { } }

const P = { x: WW * .45, y: WH * .4, a: 0, anim: 0, moving: false, kick: 0, hp: 100, hitCD: 0 };
const G = {
  state: 'menu', paused: false, t: 0, clock: 18.75 * 60, rain: true, rainT: 110,
  cash: Number(saved.cash) || 0, char: Number.isInteger(saved.char) && saved.char >= 0 && saved.char < CHARS.length ? saved.char : 0, done: saved.done || {}, firstRide: !!saved.rode,
  heat: 0, cool: 0, crimeCD: 0, caughtT: 0, seen: false, lastSeen: null, cover: null,
  car: null, cars: [], peds: [], cops: [], field: null, fieldT: 0, copT: 0, grassCD: 0,
  shake: 0, flash: 0, zoom: 1.1, cam: { x: 1600, y: 1600 }, parts: [], endT: 0
};
const $ = id => document.getElementById(id);
const ref = () => G.car || P;

function feed(text) {
  const f = $('feed'), d = document.createElement('div');
  d.textContent = text; f.appendChild(d);
  while (f.children.length > 4) f.firstChild.remove();
  setTimeout(() => d.remove(), 4000);
}
let toastTimer = 0;
function toast(big, small, color) {
  const t = $('toast'); t.textContent = big;
  if (small) { const s = document.createElement('small'); s.textContent = small; t.append(s); }
  t.style.color = color || '#fff4ea'; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
const CRIME = { jack: 1, steal: 1, hit: 1, kick: 1, cop: 2, copcar: 2, signal: 1, bus: 1, mrt: 2 };
function crime(kind) {
  const r = ref();
  for (const p of G.peds) if (Math.hypot(p.x - r.x, p.y - r.y) < 260 && p.down <= 0) { p.state = 'flee'; p.t = 3; }
  if (kind === 'job') { G.heat = Math.max(G.heat, 3); G.cool = 0; G.lastSeen = { x: r.x, y: r.y }; return; }
  if (G.crimeCD > 0) return false;
  G.crimeCD = 1.5;
  if (G.heat === 0) feed('Someone called the police.');
  G.heat = Math.min(5, G.heat + CRIME[kind]); G.cool = 0; G.lastSeen = { x: r.x, y: r.y };
  if (Jobs.cur && Jobs.cur.id === 'gum') Life.busted('Police stopped you and found the bubble gum');
  return true;
}
function fine(amt, why) { G.cash -= amt; feed(`${why} · −$${amt}`); Sfx.fine(); }
function hurt(n) { if (P.hitCD > 0) return; P.hitCD = .4; P.hp = Math.max(0, P.hp - n); G.shake = Math.max(G.shake, 6); }
function puff(x, y, c, r, life, vx = 0, vy = 0, grow = 14) { if (G.parts.length < 260) G.parts.push({ x, y, vx, vy, life, max: life, r, c, grow }); }

// ---------- input ----------
const keys = {};
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].includes(k) && G.state !== 'menu') e.preventDefault();
  if (!keys[k]) pressed(k);
  keys[k] = true;
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function pressed(k) {
  if (G.state === 'menu') return;
  if (G.dlg) return Life.dlgKey(k);
  if (k === 'p' || k === 'escape') G.paused = !G.paused;
  if (k === 'm') feed(Sfx.toggle() ? 'Sound off' : 'Sound on');
  if (k === 'tab') $('bigmap').classList.toggle('show');
  if (G.paused || G.state !== 'play') return;
  if (k === 'x') Life.drink();
  if (G.ride) return; // on the train or the coaster
  if (k === 'f') { if (G.car) exitCar(); else if (!Life.use()) enterCar(); }
  if (k === 'q' || k === 'e') Life.signal(k === 'q' ? -1 : 1);
  if (k === 'r') Life.report();
  if (k === 'l') Jobs.gig();
  if (k === 'h' && G.car) Sfx.horn();
  if (k === ' ' && !G.car && P.kick <= 0) kick();
}

function enterCar() {
  let best = null, bd = 1e9;
  for (const c of G.cars) {
    if (c.wreck || !c.touches(P.x, P.y, 16)) continue;
    const d = Math.hypot(c.x - P.x, c.y - P.y);
    if (d < bd) { bd = d; best = c; }
  }
  if (!best) return;
  if (best.owner === 'player' && Life.expired()) return Life.coeDue();
  if (best.type === 'police') { crime('copcar'); G.cops = G.cops.filter(c => c !== best); best.siren = false; }
  else if (best.driver === 'npc') {
    const s = Math.cos(best.a), n = Math.sin(best.a), p = new Ped(best.x - n * 26, best.y + s * 26);
    p.state = 'flee'; p.t = 4; p.say = 'Oi! My car!'; p.sayT = 2.2; G.peds.push(p);
    crime('jack');
  } else if (best.owner !== 'player') crime('steal');
  best.mode = 'player'; best.driver = 'player'; best.throttle = 0; best.hand = false; G.car = best;
  if (!G.firstRide) { G.firstRide = true; save(); feed('Ride secured. Explore, or pick a job from the map (Tab).'); }
}
function exitCar() {
  const c = G.car, ca = Math.cos(c.a), sa = Math.sin(c.a);
  let placed = false;
  for (const s of [1, -1]) { // right-hand drive: driver's door is on the right
    const x = c.x - sa * s * (c.wid / 2 + 11), y = c.y + ca * s * (c.wid / 2 + 11);
    if (!W.collide(x, y, 8)) { P.x = x; P.y = y; placed = true; break; }
  }
  if (!placed) { P.x = c.x; P.y = c.y; }
  if (c.speed > 220) hurt(12);
  Object.assign(c, { mode: 'parked', throttle: 0, steer: 0, hand: false, driver: null, sig: 0 });
  P.a = c.a; G.car = null;
}
function kick() {
  P.kick = .3; Sfx.thud(.15, 400);
  const fx = Math.cos(P.a), fy = Math.sin(P.a);
  for (const p of G.peds) {
    const dx = p.x - P.x, dy = p.y - P.y;
    if (Math.hypot(dx, dy) < 26 && dx * fx + dy * fy > 0 && p.knock(dx, dy, 22)) crime('kick');
  }
}

// ---------- spawning ----------
function ringPoint(r, d0, d1) {
  const a = Math.random() * Math.PI * 2, d = rnd(d0, d1);
  return [r.x + Math.cos(a) * d, r.y + Math.sin(a) * d];
}
function populate(initial) {
  const r = ref();
  G.cars = G.cars.filter(c => c === G.car || c.owner === 'player' || c.target || c.gang || Math.hypot(c.x - r.x, c.y - r.y) < (c.mode === 'cop' && G.heat ? 2600 : 1500));
  G.cops = G.cops.filter(c => G.cars.includes(c));
  G.peds = G.peds.filter(p => Math.hypot(p.x - r.x, p.y - r.y) < 1150);
  let lanes = G.cars.filter(c => c.mode === 'lane').length;
  for (let i = 0; i < (initial ? 400 : 6) && lanes < 24; i++) {
    const [x, y] = ringPoint(r, initial ? 260 : 700, 1100), tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (!W.isRoad(tx, ty)) continue;
    const dir = laneDir(tx, ty);
    if (dir < 0) continue;
    const roll = Math.random(), c = new Car((tx + .5) * TILE, (ty + .5) * TILE, ANG[dir], roll < .2 ? 'taxi' : roll < .28 ? 'van' : roll < .33 ? 'sport' : 'civ');
    if (G.cars.some(o => Math.hypot(o.x - c.x, o.y - c.y) < 80)) continue;
    Object.assign(c, { mode: 'lane', dir, driver: 'npc' }); c.sp = c.cruise;
    G.cars.push(c); lanes++;
  }
  for (let i = 0; i < (initial ? 400 : 6) && G.peds.length < 34; i++) {
    const [x, y] = ringPoint(r, initial ? 150 : 520, 950), t = W.at(x, y);
    if ((t === WALK || t === GRASS || t === SAND) && !W.collide(x, y, 7)) G.peds.push(new Ped(x, y));
  }
  for (const s of W.parking) { // one roll per visit, so a spot doesn't refill in front of you
    const d = Math.hypot(s.x - r.x, s.y - r.y);
    if (s.car && d > 1300 && (!G.cars.includes(s.car) || Math.hypot(s.car.x - s.x, s.car.y - s.y) > 60)) s.car = null;
    if (!s.car && d > 1300) s.roll = false;
    if (s.reserved || s.car || s.roll || d > 1100 || (!initial && d < 600)) continue;
    s.roll = true;
    if (Math.random() > (s.kind === 'lux' ? .8 : .6)) continue;
    const c = new Car(s.x, s.y, s.a, s.kind === 'lux' ? (Math.random() < .5 ? 'sport' : 'civ') : s.kind);
    if (s.kind === 'lux' && c.type === 'civ') c.color = rpick(['#1d1d22', '#f2f2f2', '#3b4d6b']);
    Object.assign(c, { mode: 'parked', driver: null }); G.cars.push(c); s.car = c;
  }
}
function spawnTarget() {
  const p = W.places.bungalow, c = new Car(p.x, p.y, 0, 'sport');
  Object.assign(c, { color: '#f5c400', mode: 'parked', driver: null, target: true, max: 600 });
  G.cars.push(c); return c;
}
function shipTarget(c) {
  if (G.car === c) exitCar();
  G.cars = G.cars.filter(o => o !== c);
  feed('Container sealed. Bye bye supercar.');
}
// the airliner on the runway flattens anything in its path
function jetHits() {
  const j = W.jet;
  if (j.wait > 0 || j.alt > .15 || j.v < 60) return;
  for (const c of G.cars) {
    if (c.wreck || Math.hypot(c.x - j.x, c.y - j.y) > 70) continue;
    c.damage(70); c.vx += (c.x < j.x ? -1 : 1) * 500; c.vy += j.v * -.4;
    if (c === G.car) { G.shake = 12; Sfx.thud(.5); feed('You got clipped by a plane. Walao.'); }
  }
  if (!G.car && G.state === 'play' && Math.hypot(P.x - j.x, P.y - j.y) < 60) { P.hitCD = 0; hurt(100); }
}
function chimneySmoke(dt) {
  for (const b of W.chimneys) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    if (Math.abs(cx - G.cam.x) > 1100 || Math.abs(cy - G.cam.y) > 900 || Math.random() > dt * 4) continue;
    const k = b.ht * PERSP, ox = clamp((cx - G.cam.x) * k, -120, 120), oy = clamp((cy - G.cam.y) * k, -120, 120);
    puff(cx + ox, cy + oy, '205,205,212', 7, 3.2, rnd(8, 22), rnd(-14, -4), 9);
  }
}
function spawnCop() {
  const r = ref();
  for (let i = 0; i < 30; i++) {
    const [x, y] = ringPoint(r, 620, 900), tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (!W.isRoad(tx, ty)) continue;
    const dir = laneDir(tx, ty);
    if (dir < 0) continue;
    const c = new Car((tx + .5) * TILE, (ty + .5) * TILE, ANG[dir], 'police');
    if (G.cars.some(o => Math.hypot(o.x - c.x, o.y - c.y) < 60)) continue;
    Object.assign(c, { mode: 'cop', siren: true, vx: DX[dir] * 150, vy: DY[dir] * 150 });
    G.cars.push(c); G.cops.push(c); return;
  }
}
// breadth-first distance over road tiles from the target, for police routing
function buildField(t, f = G.field || (G.field = new Int16Array(MW * MH))) {
  const q = [];
  f.fill(-1);
  const px = Math.floor(t.x / TILE), py = Math.floor(t.y / TILE);
  for (let rad = 0; rad < 6 && !q.length; rad++)
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++)
      if ((Math.abs(dx) === rad || Math.abs(dy) === rad) && W.isRoad(px + dx, py + dy)) { f[(py + dy) * MW + px + dx] = 0; q.push(px + dx, py + dy); }
  for (let h = 0; h < q.length; h += 2) {
    const x = q[h], y = q[h + 1], v = f[y * MW + x] + 1;
    for (let i = 0; i < 4; i++) {
      const nx = x + DX[i], ny = y + DY[i];
      if (W.isRoad(nx, ny) && f[ny * MW + nx] < 0) { f[ny * MW + nx] = v; q.push(nx, ny); }
    }
  }
}

// ---------- simulation ----------
function blockedAhead(c) {
  const fx = DX[c.dir], fy = DY[c.dir];
  const ahead = (x, y, reach) => {
    const dx = x - c.x, dy = y - c.y, al = dx * fx + dy * fy;
    return al > 0 && al < reach && Math.abs(-dx * fy + dy * fx) < 22;
  };
  for (const o of G.cars) if (o !== c && ahead(o.x, o.y, 64)) return true;
  if (!G.car && !Life.aboard() && ahead(P.x, P.y, 48)) return true;
  for (const p of G.peds) if (p.down <= 0 && ahead(p.x, p.y, 42)) return true;
  return false;
}
function carCollisions() {
  const cs = G.cars;
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    const a = cs[i], b = cs[j];
    if (Math.abs(a.x - b.x) > 60 || Math.abs(a.y - b.y) > 60 || (a.mode === 'lane' && b.mode === 'lane')) continue;
    for (const pa of a.circles()) for (const pb of b.circles()) {
      const dx = pb[0] - pa[0], dy = pb[1] - pa[1], d = Math.hypot(dx, dy), R = (a.wid + b.wid) / 2 + 2;
      if (d >= R || d < 1e-3) continue;
      const nx = dx / d, ny = dy / d, pen = (R - d) / 2;
      a.x -= nx * pen; a.y -= ny * pen; b.x += nx * pen; b.y += ny * pen;
      const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rv >= 0) continue;
      const J = .65 * rv, imp = -rv, va = a.vx * nx + a.vy * ny, vb = -(b.vx * nx + b.vy * ny); // how hard each drove into the other
      a.vx += nx * J; a.vy += ny * J; b.vx -= nx * J; b.vy -= ny * J;
      if (imp > 60) for (const c of [a, b]) if (c.mode === 'lane') c.mode = 'parked';
      if (imp > 120) {
        let ka = 1, kb = 1; // against story cars, whoever rams takes the smaller share
        if ((a.gang && b === G.car) || (b.gang && a === G.car)) {
          const youA = a === G.car, youHit = youA ? va >= vb : vb >= va, kYou = youHit ? .6 : .8, kGang = youHit ? 1.6 : .7;
          ka = youA ? kYou : kGang; kb = youA ? kGang : kYou;
        }
        if (!a.gang || b === G.car) a.damage(imp * .06 * ka);
        if (!b.gang || a === G.car) b.damage(imp * .06 * kb); Sfx.thud(imp / 500);
        for (let k = 0; k < 6; k++) puff((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, '255,210,90', 2, .3, rnd(-160, 160), rnd(-160, 160), 0);
        if (a === G.car || b === G.car) {
          Jobs.bump(imp); G.shake = Math.min(9, imp / 40);
          if (imp > 260) hurt((imp - 260) * .05);
          const o = a === G.car ? b : a;
          if (o.mode === 'cop' && imp > 140 && G.car.speed > o.speed + 40) crime('cop');
        }
      }
    }
  }
}
function updateWorld(dt) {
  const wet = G.rain;
  W.updateJet(dt); jetHits(); chimneySmoke(dt);
  for (const c of G.cars) {
    if (c.mode === 'lane') {
      const b = blockedAhead(c);
      c.blockT = b ? c.blockT + dt : 0;
      if (c.blockT > 2.5) { c.ghost = 1.2; c.blockT = 0; }
      c.ghost = (c.ghost || 0) - dt;
      c.lane(dt, b && c.ghost <= 0);
    } else {
      if (c.mode === 'cop') {
        if (c.task) Life.respond(c, dt);
        else if (c.wreck || !G.heat) { c.throttle = 0; c.steer = 0; c.hand = false; c.siren = false; }
        else { c.siren = true; const t = G.seen ? ref() : (G.lastSeen || ref()); c.chase(dt, t.x, t.y, G.field); }
      } else if (c.mode === 'gang') Story.drive(c, dt);
      const imp = c.physics(dt, wet, W.at(c.x, c.y) === SAND);
      if (c === G.car && imp > 60) { Jobs.bump(imp); G.shake = Math.min(8, imp / 40); Sfx.thud(imp / 600); if (imp > 260) hurt((imp - 260) * .05); }
    }
    if (c.hp < 40 && Math.random() < dt * (c.wreck ? 14 : 6)) {
      const fx = Math.cos(c.a) * c.len * .35, fy = Math.sin(c.a) * c.len * .35;
      puff(c.x + fx, c.y + fy, c.wreck ? '30,28,30' : '90,90,96', 5, 1.6, rnd(-10, 10), rnd(-20, -5));
      if (c.wreck && Math.random() < .5) puff(c.x + fx, c.y + fy, '255,140,40', 4, .4, 0, -20, 4);
    }
  }
  carCollisions();
  const r = ref();
  for (const p of G.peds) p.update(dt, r);
  for (const c of G.cars) {
    if (c.speed < 45) continue;
    for (const p of G.peds) {
      if (p.down > 0 || Math.abs(p.x - c.x) > 40 || Math.abs(p.y - c.y) > 40 || !c.touches(p.x, p.y, 5)) continue;
      p.knock(c.vx, c.vy, 30); Sfx.thud(.2, 900);
      if (c === G.car) crime('hit');
    }
  }
  if (!G.car && G.state === 'play' && !Life.aboard()) {
    P.hitCD -= dt;
    for (const c of G.cars) {
      if (Math.abs(P.x - c.x) > 40 || Math.abs(P.y - c.y) > 40 || !c.touches(P.x, P.y, 7)) continue;
      if (c.speed > 90) { hurt(c.speed * .05); Sfx.thud(.25, 700); }
      const ca = Math.cos(c.a), sa = Math.sin(c.a), dx = P.x - c.x, dy = P.y - c.y, lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
      const ox = c.len / 2 + 7 - Math.abs(lx), oy = c.wid / 2 + 7 - Math.abs(ly);
      if (ox < oy) { const s = Math.sign(lx) || 1; P.x += ca * s * ox; P.y += sa * s * ox; }
      else { const s = Math.sign(ly) || 1; P.x -= sa * s * oy; P.y += ca * s * oy; }
    }
  }
  for (const p of G.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.grow * dt; }
  G.parts = G.parts.filter(p => p.life > 0);
  populate(false);
}

function controls(dt) {
  const k = keys, up = k.w || k.arrowup, dn = k.s || k.arrowdown, lf = k.a || k.arrowleft, rt = k.d || k.arrowright;
  const stick = Touch.m > .15;
  P.kick = Math.max(0, P.kick - dt);
  if (G.car) {
    const c = G.car;
    c.throttle = (up ? 1 : 0) - (dn ? 1 : 0); c.steer = (rt ? 1 : 0) - (lf ? 1 : 0); c.hand = !!k[' '];
    if (stick) touchDrive(c);
    P.x = c.x; P.y = c.y; return;
  }
  let ix = (rt ? 1 : 0) - (lf ? 1 : 0), iy = (dn ? 1 : 0) - (up ? 1 : 0), run = k.shift;
  if (stick) { ix = Touch.x; iy = Touch.y; run = Touch.m > .9; }
  P.moving = !!(ix || iy);
  if (!P.moving) return;
  const m = Math.hypot(ix, iy), sp = (run ? 175 : 95) * Math.min(1, m);
  P.x += ix / m * sp * dt; P.y += iy / m * sp * dt;
  P.a = wrapA(P.a + wrapA(Math.atan2(iy, ix) - P.a) * Math.min(1, 14 * dt));
  P.anim += dt * sp * .3;
  const p = W.collide(P.x, P.y, 8);
  if (p) { P.x += p.x; P.y += p.y; }
}

function rules(dt) {
  const r = ref(), cover = W.coverAt(r.x, r.y);
  G.cover = cover;
  G.seen = G.cops.some(c => !c.wreck && Math.hypot(c.x - r.x, c.y - r.y) < (cover ? 150 : 430));
  if (G.heat > 0) {
    if (G.seen) { G.cool = 0; G.lastSeen = { x: r.x, y: r.y }; }
    else if ((G.cool += dt * (cover ? 2 : 1)) > 6 + G.heat * 2.5) {
      G.heat--; G.cool = 0;
      feed(G.heat ? 'Heat dropping.' : 'You lost them.');
    }
    if ((G.copT -= dt) <= 0 && G.cops.filter(c => !c.wreck).length < [0, 1, 2, 3, 5, 7][G.heat]) { spawnCop(); G.copT = 2.2; }
    if ((G.fieldT -= dt) <= 0) { G.fieldT = .4; buildField(G.seen ? r : (G.lastSeen || r)); }
    const close = G.cops.some(c => !c.wreck && Math.hypot(c.x - r.x, c.y - r.y) < (G.car ? 70 : 50) && (G.car || c.speed < 140));
    G.caughtT = close && (!G.car || G.car.speed < 35) ? G.caughtT + dt : Math.max(0, G.caughtT - dt * .5);
    if (G.caughtT > (G.car ? 1.6 : .7)) return end('caught');
  } else G.caughtT = 0;
  for (const c of W.cams) c.cd -= dt;
  for (const g of W.erp) g.cd -= dt;
  if (G.car) {
    const c = G.car, kmh = c.speed * .4;
    for (const g of W.erp) {
      if (g.cd > 0 || c.x < g.x - 6 || c.x > g.x + g.w + 6 || c.y < g.y - 6 || c.y > g.y + g.h + 6) continue;
      const h = G.clock / 60; g.cd = 5;
      fine((h >= 7 && h < 9.5) || (h >= 17.5 && h < 20) ? 3 : 1, 'ERP charge');
    }
    for (const cam of W.cams) {
      if (cam.cd > 0 || kmh <= 70 || Math.hypot(c.x - cam.x, c.y - cam.y) > 60) continue;
      cam.cd = 5; G.flash = 1; fine(150, `Speed camera · ${Math.round(kmh)} km/h in a 70 zone`);
    }
    if ((G.grassCD -= dt) <= 0 && c.speed > 60 && W.at(c.x, c.y) === GRASS) { G.grassCD = 12; fine(200, 'Driving on the grass'); }
    if (c.wreck) { feed("Car's done for. Get out!"); exitCar(); }
  }
  if (P.hp <= 0) end('dead');
}
function end(kind) {
  const amt = kind === 'caught' ? 100 * G.heat : 100, lost = kind === 'dead' && G.cash > 0 ? Math.round(G.cash * .2) : 0; // banked money is safe
  G.state = kind; G.endT = 3.2; G.cash -= amt + lost;
  if (Jobs.cur) { if (Jobs.cur.id === 'story') Story.clear(); Jobs.cur = null; feed('Job failed.'); }
  kind === 'caught' ? toast('KENA CAUGHT', `Fine paid · $${amt}`, '#7fb0ff') : toast('DIE LIAO', `Hospital bill · $${amt}${lost ? ` · dropped $${lost} cash` : ''}`, '#ef3340');
  Sfx.fail(); save();
}
function respawn() {
  const pl = G.state === 'caught' ? W.places.police : W.places.hospital;
  if (G.car) { Object.assign(G.car, { mode: 'parked', throttle: 0, steer: 0, driver: null }); G.car = null; }
  P.x = pl.x; P.y = (Math.floor(pl.y / TILE / BLK) * BLK + BLK) * TILE + 6; P.hp = 100;
  G.heat = 0; G.cool = 0; G.caughtT = 0; G.state = 'play';
  G.cars = G.cars.filter(c => c.mode !== 'cop'); G.cops = [];
  G.cam.x = P.x; G.cam.y = P.y; populate(true);
}

function update(dt) {
  G.t += dt; G.clock = (G.clock + dt / 2) % 1440; G.days += dt / 2880; G.crimeCD -= dt; // a game day is 48 real minutes
  Life.anim(dt);
  G.shake = Math.max(0, G.shake - dt * 20); G.flash = Math.max(0, G.flash - dt * 3);
  if ((G.rainT -= dt) <= 0) { G.rain = !G.rain; G.rainT = G.rain ? rnd(60, 120) : rnd(90, 180); feed(G.rain ? 'Storm rolling in.' : 'Rain has stopped.'); }
  if (G.state !== 'play') { if ((G.endT -= dt) <= 0) respawn(); updateWorld(dt); return; }
  if (G.ride) Life.rideStep(dt); else controls(dt);
  updateWorld(dt);
  rules(dt);
  if (G.state === 'play') { Jobs.update(dt, ref(), !!G.car); Life.update(dt); }
}
function menuTick(dt) { // drifting camera behind the title screen
  G.t += dt; Life.anim(dt);
  P.x = WW * .45 + Math.sin(G.t * .04) * 1400; P.y = WH * .4 + Math.cos(G.t * .03) * 900;
  for (const c of G.cars) if (c.mode === 'lane') c.lane(dt, blockedAhead(c));
  for (const p of G.peds) p.update(dt, null);
  populate(G.t < .1);
}

function startGame() {
  Sfx.start();
  $('menu').hidden = true;
  Object.assign(P, CHARS[G.char], { hp: 100, a: 0 });
  const h = W.places.home;
  P.x = h.x + 42; P.y = h.y;
  G.cars = G.cars.filter(c => Math.hypot(c.x - P.x, c.y - P.y) > 300);
  if (G.coe) Life.spawnOwn(h.x - 38, h.y, 0); // no car if you scrapped it
  G.peds = []; G.cam.x = P.x; G.cam.y = P.y;
  G.state = 'play'; populate(true); save();
  feed('Blue hour in the Lion City.');
}

{
  const box = $('chars');
  CHARS.forEach((ch, i) => {
    const b = document.createElement('button'), c = document.createElement('canvas');
    b.type = 'button'; b.setAttribute('aria-pressed', String(i === G.char));
    c.width = c.height = 192; drawBust(c, ch);
    const s = document.createElement('small'); s.textContent = i ? 'female' : 'male';
    b.append(c, 'CHENG', s); // both looks are Cheng; the storyline differs (story.js)
    b.addEventListener('click', () => { G.char = i; [...box.children].forEach((x, j) => x.setAttribute('aria-pressed', String(j === i))); Story.bio(); });
    box.append(b);
  });
  for (const ch of CAST) { // shown on the title screen, never selectable
    const f = document.createElement('figure'), c = document.createElement('canvas'), n = document.createElement('figcaption');
    c.width = c.height = 128; c.setAttribute('role', 'img'); c.setAttribute('aria-label', ch.name); drawBust(c, ch);
    n.textContent = ch.name; f.append(c, n); $('cast').append(f);
  }
  // 2D (the full game, any device) or 3D (central Singapore with story Act 1 and jobs, in 3d/, needs WebGL 2); remembered in this browser
  let view = '2d'; try { if (localStorage.getItem('lioncity.view') === '3d') view = '3d'; } catch (e) { }
  const vbtn = [...$('view').children], gl2 = !!document.createElement('canvas').getContext('webgl2');
  if (!gl2) { view = '2d'; vbtn[1].disabled = true; vbtn[1].querySelector('small').textContent = 'Needs WebGL 2: not on this device'; }
  const setView = v => { view = v; vbtn.forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === v))); try { localStorage.setItem('lioncity.view', v); } catch (e) { } };
  vbtn.forEach(b => b.addEventListener('click', () => setView(b.dataset.v)));
  setView(view);
  $('go').addEventListener('click', () => { if (view === '3d') { save(); location.href = '3d/'; } else startGame(); });
  let last = performance.now();
  const frame = now => {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (G.state === 'menu') menuTick(dt); else if (!G.paused && !G.dlg) update(dt);
    render(dt);
    requestAnimationFrame(frame);
  };
  // start only once every script has run: a frame can fire between script files
  addEventListener('DOMContentLoaded', () => requestAnimationFrame(frame));
}
