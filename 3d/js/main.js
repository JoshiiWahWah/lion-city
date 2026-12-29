// Lion City 3D: central Singapore, Toa Payoh to Marina Bay, at true scale. Story mode, jobs, the bay race, the police.
import * as THREE from 'three';
import { joinMaps, loadCity, buildCityMeshes, edgePose, route, segDist, glowTexture, wallContacts } from './city.js';
import { setupFx } from './fx.js';
import { U } from './shade.js';
import { Car } from './car.js';
import { BAR, makeCarMesh } from './carbody.js';
import { Traffic, Police, collideAll } from './ai.js';
import { Hud, setupTouch } from './hud.js';
import { Sound } from './sound.js';
import { People, Walker, groundY, sizeOf } from './people.js';
import { loadBodies } from './human.js';
import { Missions } from './missions.js';
import { Spray } from './spray.js';
import { Arms, ARMS, ORDER, HiddenSaw } from './arms.js';
import { Panel } from './panel.js';
import { Trade, KINDS } from './trade.js';
import { Animals } from './animals.js';
import { Airbase } from './airbase.js';
import { bikeMesh } from './bike.js';
import { Venues } from './venues.js';
import { addNoises } from './noises.js';
import { Street } from './street.js';
import { Gps, CityMap } from './gps.js';
import { Airs, RADIO } from './airs.js';
import { Coach } from './coach.js';
import { Army } from './army.js';

const $ = id => document.getElementById(id);
const SAVE = 'lioncity3d.v1';
const touch = matchMedia('(pointer: coarse)').matches;
const saved = (() => { try { return JSON.parse(localStorage.getItem(SAVE)) || {}; } catch { return {}; } })();
let quality = saved.qualityPick || (touch || Math.min(screen.width, screen.height) < 700 ? 'low' : 'high'); // auto unless the player chose
const QUALITY = {
  high: { mirror: 2, rain: 3200, trees: 2600, traffic: 84, police: 6, peds: 200, near: 11, fine: 10, pr: Math.min(devicePixelRatio, 1.5), samples: 4, blur: 9, far: 3000, spray: 260, parked: 240, parkedFar: 170, pools: 1 },
  low: { mirror: 4, rain: 900, trees: 700, traffic: 36, police: 4, peds: 90, near: 6, fine: 4, pr: Math.min(devicePixelRatio, 1.25), samples: 0, blur: 0, far: 2000, spray: 70, parked: 80, parkedFar: 100, pools: .6 },
};
const Q = { ...QUALITY[quality] };
const counts = (o, ids) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => ids.includes(k) && Number.isFinite(v) && v >= 0)); // saved amounts, only of things that exist
const G = { cash: saved.cash ?? 500, best: saved.best || null, heat: 0, heatCd: 0, heatN: 0, escapeT: 0, bustT: 0, spawnT: 0, playing: false, paused: false, busy: false, t: 0, cam: 0, muted: !!saved.muted, foot: false,
  story: Math.max(0, Math.min(5, Math.floor(Number(saved.story) || 0))), done: saved.done && typeof saved.done === 'object' ? saved.done : {}, dlg: false, map: false, // story: chapters finished
  tips: saved.tips && typeof saved.tips === 'object' ? saved.tips : {}, radio: saved.radio >= 0 && saved.radio < RADIO.length ? saved.radio : 1, stash: counts(saved.stash, KINDS), arms: counts(saved.arms, ORDER), arm: saved.arm, sawTree: saved.sawTree, ach: saved.ach && typeof saved.ach === 'object' ? saved.ach : {}, camPitch: 0, lookT: -9, press: false, hold: false, aim: false, calm: 0, spots: [], places: [] }; // arms: rounds left for each weapon; spots: things to talk to or go into; places: shown on the map
// which Cheng: the 2D game's saved pick (0 male, 1 female)
const look = (() => { try { const c = JSON.parse(localStorage.getItem('lioncity.v1')).char; return c === 1 ? 1 : 0; } catch { return 0; } })();
const save = (pick = saved.qualityPick) => localStorage.setItem(SAVE, JSON.stringify({ qualityPick: pick, cash: Math.floor(G.cash), best: G.best, muted: G.muted, story: G.story, done: G.done, arms: G.arms, arm: G.arm, sawTree: G.sawTree, ach: G.ach, stash: G.stash, radio: G.radio, tips: G.tips }));
const coach = new Coach(G, touch, () => save());

// ------------------------------------------------------------------ boot
const canvas = $('c');
if (!canvas.getContext('webgl2')) {
  $('loadmsg').textContent = "This device or browser can't run the 3D version (no WebGL 2).";
  $('load').classList.add('fail');
  throw new Error('no webgl2');
}
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Q.pr); renderer.setSize(innerWidth, innerHeight);
// the city's vertex data is dropped once it is on the GPU (city.js), so a lost GPU context can't be rebuilt in place: save, then reload
canvas.addEventListener('webglcontextlost', () => save());
canvas.addEventListener('webglcontextrestored', () => location.reload());
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, .3, Q.far);
const sound = new Sound(); addNoises(sound); sound.setMuted(G.muted);
const airs = new Airs(sound, { G, save: () => save(), bolt: v => fx.bolt(v, G.t), show: (name, title) => { const b = $('tuned'); b.querySelector('b').textContent = name; b.querySelector('small').textContent = title; b.hidden = false; clearTimeout(b.t); b.t = setTimeout(() => { b.hidden = true; }, 3200); $('radio').textContent = `Radio: ${name}`; } });

const fetched = [0, 0, 0, 0]; // bytes so far of the map files and the people
async function fetchMap(url, which, raw = false) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('map ' + res.status);
  const reader = res.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    parts.push(value); got += value.length; fetched[which] = got;
    $('loadmsg').textContent = `Loading the city… ${Math.min(99, Math.round(fetched.reduce((a, b) => a + b) / 12.2e6 * 100))}%`; // about 12 MB in all
  }
  const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  return raw ? all.buffer : JSON.parse(new TextDecoder().decode(all));
}
const frameWait = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

let street, gps, map; // what stands along the streets, and the cars in the car parks; directions, and the full map
let C, fx, hud, traffic, police, player, city, race, people, walker, missions, spray, arms, army, saw, panel, trade, animals, airbase, venues, own; // own: your own grey sports car
let parked = []; // cars the player got out of and left behind
const focus = () => G.foot ? walker : player; // whoever the camera, traffic and police follow
window.LC3D = { G, scene, camera, renderer, get C() { return C; }, get player() { return player; }, get race() { return race; }, get traffic() { return traffic; }, get police() { return police; },
  get people() { return people; }, get walker() { return walker; }, get parked() { return parked; }, get missions() { return missions; }, get hud() { return hud; }, get fx() { return fx; }, get arms() { return arms; }, get army() { return army; }, get saw() { return saw; }, get city() { return city; }, get panel() { return panel; }, get trade() { return trade; }, get animals() { return animals; }, get airbase() { return airbase; }, get venues() { return venues; }, get street() { return street; }, get gps() { return gps; }, get map() { return map; }, airs, sound, step: dt => step(dt),
  addHeat: (n, w) => addHeat(n, w), toggleFoot: () => toggleFoot() }; // handle for testing in the console
(async () => {
  try {
    const [main, outskirts, things, bodies] = await Promise.all([fetchMap('data/lion-city.json', 0), fetchMap('data/outskirts.json', 1), fetchMap('data/street.json', 2), fetchMap('data/people.bin', 3, true)]), data = joinMaps(main, outskirts);
    $('loadmsg').textContent = 'Building the city…'; await frameWait();
    await loadBodies(bodies); C = loadCity(data); C.single = things.tree.reduce((a, v, i) => { if (i & 1) a[a.length - 1].push(v / 10); else a.push([v / 10]); return a; }, []);
    city = buildCityMeshes(C, scene, Q);
    airbase = new Airbase({ C, scene, G }); city.lights.push(...airbase.lights);
    street = new Street({ C, scene, q: Q, data: things, lamps: city.lampParts }); city.lights.push(...street.lights);
    fx = setupFx(renderer, scene, camera, C, Q, city.lights);
    hud = new Hud(C); gps = new Gps(C); map = new CityMap(C, hud, gps); map.onpick = () => gps.update(0, G.inside ? G.inside.out : focus(), goal(), G.foot);
    traffic = new Traffic(C, scene, Q.traffic); traffic.cam = camera; traffic.onStop = car => sound.once('air', .16, Math.hypot(car.x - focus().x, car.z - focus().z)); traffic.onHorn = car => sound.once('honk', .30, Math.hypot(car.x - focus().x, car.z - focus().z), car.type === 'bus' ? .72 : car.type === 'bike' ? 1.35 : .9 + (car.x * 7 % 1 + 1) % 1 * .25);
    police = new Police(C, scene, Q.police);
    own = player = new Car('sports', '#848a91', scene); // the grey sports car from the 2D game
    Object.assign(airbase, { hud, police, api: { focus, addHeat: (n, why) => addHeat(n, why), guard: (x, z) => { const car = new Car('police', '#f2f2f2', scene); car.place(x, z, Math.atan2(focus().z - z, focus().x - x)); police.adopt(car).direct = true; } } });
    people = new People(C, scene, Q.peds, camera); people.near = Q.near; people.fine = Q.fine; people.stops = street.pools.shelter; street.net = people.net;
    street.api = { knocked: (p, v) => { sound.once(p.tall ? 'clang' : 'clatter', Math.min(.55, .2 + v * .02), Math.hypot(p.x - focus().x, p.z - focus().z)); for (let i = 0; i < 6; i++) spray.add(p.x, .5 + i * .1, p.z, (Math.random() - .5) * 4, 1 + Math.random() * 2, (Math.random() - .5) * 4, .4, .3, .5, .6, .5); },
      toll: () => { if (G.busy || race && race.on) return; G.cash = Math.max(0, G.cash - 2); sound.tone(1320, .09, .06); sound.tone(1760, .12, .06, .11); hud.feed('ERP: $2.00'); } };
    walker = new Walker(scene, look);
    spray = new Spray(scene, Q.spray);
    animals = new Animals(C, scene, people, camera, sound, quality === 'low');
    race = setupRace();
    missions = new Missions({ C, scene, people, traffic, hud, sound, G, look, touch, ownCar: player, api: {
      player: () => player, focus, cars: () => allCars(), addHeat: (n, why) => addHeat(n, why), park: car => { parked.push(car); trimParked(); },
      raceOn: () => !!(race && race.on), save: () => save() } });
    panel = new Panel(G);
    arms = new Arms({ C, scene, G, people, traffic, police, walker, spray, sound, hud, camera, touch, api: { cars: () => allCars(), player: () => player, crime: (n, why) => crime(n, why), hurt: n => hurt(n), park: car => { parked.push(car); trimParked(); },
      hitStory: (car, dmg) => { if (car.gang || car === missions.mark) car.grit -= dmg; }, wreck: car => wreck(car), equipped: id => { if (id === 'chainsaw') achieve('chainsaw'); } } });
    army = new Army({ C, scene, G, police, traffic, people, arms, spray, sound, camera, airbase, me: () => G.inside ? G.inside.out : focus(), cars: () => allCars() });
    saw = new HiddenSaw({ C, scene, G, net: people.net, found: () => { arms.give('chainsaw'); arms.select('chainsaw'); hud.feed('You found a chainsaw!'); save(); } });
    armsDealer();
    trade = new Trade({ G, missions, people, traffic, police, hud, sound, panel, api: { focus, addHeat: (n, why) => addHeat(n, why), save: () => save(), armed: () => G.arm !== 'fist' } });
    venues = new Venues({ C, scene, G, people, missions, walker, camera, fx, hud, sound, panel, api: { save: () => save(), fade: f => { G.busy = true; $('fade').classList.add('on'); setTimeout(() => { f(); $('fade').classList.remove('on'); G.busy = false; }, 420); } } });
    for (const v of venues.list) { city.shops.cover(v.x, v.z, 5.9); city.clearTrees(v.x + v.nx * 4, v.z + v.nz * 4, 5.5); }
    spawnAtStart();
    for (let i = 0; i < Q.traffic * 1.5 && traffic.list.length < Q.traffic; i++) traffic.spawn(player.x, player.z, i % 10 === 9, true);
    people.fill(player.x, player.z);
    if (touch) setupTouch(input, togglePause, cycleCam, toggleFoot, () => { G.press = true; }, turn);
    renderer.compile(scene, camera);
    $('load').hidden = true; $('title').hidden = false; $('go').focus();
    requestAnimationFrame(frame);
  } catch (err) {
    console.error(err);
    $('loadmsg').textContent = "Couldn't load the city. Check your connection and reload.";
    $('load').classList.add('fail');
  }
})();

// ------------------------------------------------------------------ places
function poseOn(lat, lon, hdg, name) { // a point on a real road (optionally by name) driven at compass heading hdg
  const [x, z] = C.toXZ(lat, lon), hx = Math.sin(hdg * Math.PI / 180), hz = -Math.cos(hdg * Math.PI / 180);
  let best = null;
  C.edges.forEach((e, ei) => {
    if (e.k === 6 || (name === '*' ? e.k > 4 : e.name !== name)) return; // never a service lane
    for (const d of e.o ? [1] : [1, -1]) for (let i = 1; i < e.pts.length; i++) {
      const [ax, az] = e.pts[i - 1], [bx, bz] = e.pts[i], l = Math.hypot(bx - ax, bz - az) || 1;
      if (((bx - ax) * hx + (bz - az) * hz) / l * d < .5) continue;
      const r = segDist(x, z, ax, az, bx, bz);
      if (!best || r.d < best.d) { const s = e.cum[i - 1] + r.t * l; best = { d: r.d, ei, dir: d, s: d > 0 ? s : e.len - s, from: d > 0 ? e.a : e.b, to: d > 0 ? e.b : e.a }; }
    }
  });
  return best;
}
function placeOnRoad(car, pref) { // put the car back on the nearest road, facing its old direction
  const r = C.roadAt(car.x, car.z, 40) || null;
  let x = car.x, z = car.z, a = car.a;
  if (r) { const e = C.edges[r.e], [ax, az] = e.pts[r.seg], [bx, bz] = e.pts[r.seg + 1]; let h = Math.atan2(bz - az, bx - ax); if (Math.cos(h - car.a) < 0 && !e.o) h += Math.PI; if (e.o) h = Math.atan2(bz - az, bx - ax); x = r.cx; z = r.cz; a = h; }
  else if (pref) ({ x, z, a } = pref);
  car.place(x, z, a);
}
function spawnAtStart() { // parked up the road from Ah Ma's block in Toa Payoh, where the story starts
  const h = missions.P.home, name = C.edges[h.ei].name; let ei = h.ei, dir = 1, s = h.s - 24; // a little before her, so she's in view
  if (s < 3) { const o = C.und[C.edges[h.ei].a].find(o => o.e !== h.ei && C.edges[o.e].name === name && !(C.edges[o.e].o && o.d > 0)); if (o) { ei = o.e; dir = -o.d; s = Math.max(3, C.edges[ei].len + s); } else s = 3; }
  const q = edgePose(C, ei, s, dir, C.edges[ei].w / 2 - 1.4);
  player.place(q.x, q.z, q.a); G.safe = { x: q.x, z: q.z, a: q.a };
  G.camYaw = q.a; camera.position.set(q.x - Math.cos(q.a) * 9, 3.5, q.z - Math.sin(q.a) * 9);
}

// ------------------------------------------------------------------ things to talk to or go into (T): { x, z, r, label, foot (only on foot), when(), act() }
function nearSpot() { const f = focus(); let best = null, bd = 1e9; for (const s of G.spots) { const d = Math.hypot(s.x - f.x, s.z - f.z); if (d < s.r && d < bd && (!s.foot || G.foot) && f.speed < 9 && (!s.when || s.when())) { best = s; bd = d; } } return best; }
function useSpot() { if (!G.playing || G.paused || G.busy || G.dlg || G.map) return; const s = nearSpot(); if (s) s.act(); }
const ACHS = { chainsaw: ['Chainsaw Man...?', 'Found and equipped the chainsaw hidden in Firefly Park.'] };
function achieve(id) {
  if (G.ach[id]) return; G.ach[id] = 1; save(); achList();
  const b = $('ach'); b.querySelector('b').textContent = ACHS[id][0]; b.querySelector('small').textContent = ACHS[id][1]; b.hidden = false; sound.chime(); clearTimeout(achieve.t); achieve.t = setTimeout(() => { b.hidden = true; }, 7000);
}
function achList() { const n = Object.keys(ACHS), got = n.filter(k => G.ach[k]); $('achs').textContent = `Achievements ${got.length}/${n.length}: ` + n.map(k => G.ach[k] ? `🏆 ${ACHS[k][0]}` : '???').join(', '); }
achList();
function hurt(n) { G.calm = 0; if (G.foot) walker.hp -= n; else player.hp -= n; sound.knock(4); }
function wreck(car) { // burnt out: whoever was driving it is gone, and the shell stays
  if (car.stall) street.release(car); if (car.heli) army.drop(car);
  car.hp = 0; for (const L of [police.list, missions.gangs.list]) { const i = L.findIndex(o => o.car === car); if (i >= 0) L.splice(i, 1); }
  if (traffic.list.some(t => t.car === car)) traffic.take(car);
  if (car !== player && !parked.includes(car)) { parked.push(car); trimParked(); }
  Object.assign(car, { parked: true, rolling: false, throttle: 0, brake: 0, kin: false }); car.mesh.userData.burn(); car.mesh.userData.lit = false; car.mesh.userData.lamps.value = 0;
}
function armsDealer() { // Uncle Boon sells from a back lane in Geylang
  const p = missions.roadSpot(1.3139, 103.8772, null), q = people.net.nearest(p.x, p.z, 25) || p, a = Math.atan2(p.z - q.z, p.x - q.x);
  missions.actor({ shirt: '#d8c9a4', pants: '#3a3a3e', hair: '#b8b4b0', skin: '#c68a62' }, q.x, q.z, a, 'UNCLE BOON');
  const buy = () => ({ title: 'UNCLE BOON', sub: `"Don't ask, don't tell." You have $${Math.floor(G.cash).toLocaleString('en-SG')}.`, foot: 'Q and E, the mouse wheel or 1 to 9 change weapon. The rounds you have stay when the police catch you.',
    rows: ORDER.filter(id => ARMS[id].price).map(id => { const A = ARMS[id], has = arms.has(id), pay = (n, f) => () => { if (G.cash < n) return; G.cash -= n; f(); sound.cash(); save(); };
      return { t: A.name, s: has ? (A.ammo ? `${G.arms[id]} rounds` : 'Yours') : A.ammo ? `comes with ${A.start} rounds` : 'close range', b: has ? (A.ammo ? [{ t: `+${A.ammo[0]} · $${A.ammo[1]}`, off: G.cash < A.ammo[1], on: pay(A.ammo[1], () => arms.give(id, A.ammo[0])) }] : []) : [{ t: `Buy · $${A.price.toLocaleString('en-SG')}`, off: G.cash < A.price, on: pay(A.price, () => { arms.give(id); arms.select(id); }) }] }; }) });
  G.spots.push({ x: q.x, z: q.z, r: 5, label: 'Buy weapons', when: () => G.heat === 0, act: () => panel.show(buy) }); G.places.push({ x: q.x, z: q.z, l: 'X', c: '#ff7a4d', quiet: true, n: 'Uncle Boon (weapons)' });
}

// ------------------------------------------------------------------ race: the Bayfront sprint, a real 3.7 km lap of Marina Bay
const RACE_WP = [['Fullerton Road', 1.2852, 103.8534, 200], ['Collyer Quay', 1.2837, 103.8529, 200], ['*', 1.2805, 103.8546, 123], ['Bayfront Avenue', 1.2830, 103.8598, 20],
  ['Raffles Avenue', 1.2897, 103.8585, 273], ['Esplanade Drive', 1.2903, 103.8547, 225], ['Fullerton Road', 1.2861, 103.8538, 200]];
function setupRace() {
  const P = RACE_WP.map(w => poseOn(w[1], w[2], w[3], w[0]));
  if (P.some(p => !p)) return null;
  const legs = [];
  for (let i = 0; i < P.length; i++) {
    legs.push({ e: P[i].ei, d: P[i].dir });
    if (i < P.length - 1) { const r = route(C, P[i].to, P[i + 1].from, true); if (!r) return null; legs.push(...r); }
  }
  const pts = [];
  for (const { e, d } of legs) { const E = C.edges[e].pts; for (const q of d > 0 ? E : E.slice().reverse()) { const l = pts[pts.length - 1]; if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > .5) pts.push(q); } }
  // trim the first edge to start at the start pose, and the last to end at the finish
  const sPose = edgePose(C, P[0].ei, P[0].s, P[0].dir, 0);
  const cps = []; let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az);
    for (let s = 260 - acc; s < l; s += 260) cps.push([ax + (bx - ax) * s / l, az + (bz - az) * s / l, Math.atan2(bz - az, bx - ax)]);
    acc = (acc + l) % 260;
  }
  const fin = pts[pts.length - 1]; cps.push([fin[0], fin[1], 0]);
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  // markers: a gold start pillar, and one glowing gate for the next checkpoint
  const beam = (col, h, r) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24, 1, true).translate(0, h / 2, 0),
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  const start = beam(new THREE.Color(3, 1.6, .4), 40, 5); start.position.set(sPose.x, 0, sPose.z); scene.add(start);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(7.5, .35, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.6, .6), toneMapped: false }));
  const gate = new THREE.Group(); gate.add(ring, beam(new THREE.Color(2, 1.3, .3), 60, 1.2)); ring.position.y = 7.8; gate.visible = false; scene.add(gate);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTexture('rgba(255,190,80,.7)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  pool.position.y = .3; start.add(pool);
  return { start: [sPose.x, sPose.z], startA: sPose.a, cps, len, on: false, i: 0, t: 0, count: 0, startMesh: start, gate, ring };
}
function raceStart() {
  race.on = true; race.i = 0; race.t = 0; race.count = 3; race.startMesh.visible = false;
  player.place(race.start[0], race.start[1], race.startA);
  hud.banner('BAYFRONT SPRINT', `${(race.len / 1000).toFixed(1)} km round Marina Bay · ${race.cps.length} gates`, 3);
}
function raceStop(msg, sub) { race.on = false; race.count = 0; race.gate.visible = false; race.startMesh.visible = true; hud.race(''); if (msg) hud.banner(msg, sub, 3.5); }
function raceUpdate(dt) {
  if (!race) return;
  if (!race.on) {
    if (G.heat === 0 && !G.busy && !G.foot && !missions.cur && Math.hypot(player.x - race.start[0], player.z - race.start[1]) < 8 && player.speed < 14) raceStart();
    return;
  }
  if (race.count > 0) {
    race.count -= dt; player.vx = player.vz = 0;
    hud.race(race.count > 0 ? String(Math.ceil(race.count)) : 'GO!');
    return;
  }
  race.t += dt;
  const [cx, cz, ca] = race.cps[race.i], last = race.i === race.cps.length - 1;
  race.gate.visible = true; race.gate.position.set(cx, 0, cz); race.gate.rotation.y = -ca + Math.PI / 2;
  race.ring.material.color.setRGB(last ? 4 : 4, last ? .6 : 2.6, last ? 2.4 : .6);
  const best = G.best ? ` · best ${fmt(G.best)}` : '';
  hud.race(`${fmt(race.t)}  ·  gate ${race.i + 1}/${race.cps.length}${best}`);
  const d = Math.hypot(player.x - cx, player.z - cz);
  if (d < 15) {
    race.i++;
    if (race.i >= race.cps.length) {
      const pb = !G.best || race.t < G.best, pay = pb ? 500 : 250;
      if (pb) G.best = race.t; G.cash += pay; save();
      raceStop(pb ? 'NEW BEST!' : 'FINISHED', `${fmt(race.t)} · +$${pay}`);
    }
  } else if (d > 650) raceStop('RACE OVER', 'You left the course.');
}
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

// ------------------------------------------------------------------ input
const keys = new Set(), input = { tSteer: 0, tGas: 0, tBrake: 0, tHand: 0, tMoveX: 0, tMoveY: 0, tFire: 0 };
addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (!G.playing || G.dlg) return; // the dialogue box takes Enter, Space and F (missions.js)
  if (e.code === 'Tab' || (G.map && e.code === 'Escape')) return toggleMap();
  if (G.map) return;
  if (e.code === 'KeyL' && !G.paused) missions.gig();
  if (e.code === 'KeyC') cycleCam();
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  if (e.code === 'KeyR' && !G.paused && !G.foot) resetCar();
  if (e.code === 'KeyF') toggleFoot();
  if (!G.paused) {
    if (e.code === 'KeyT') useSpot();
    if (e.code === 'KeyX') G.press = true;
    if (e.code === 'KeyN') airs.next();
    if (e.code === 'Space' && G.foot) leap();
    if (e.code === 'KeyQ' || e.code === 'KeyE') arms.cycle(e.code === 'KeyE' ? 1 : -1);
    if (/^Digit[1-9]$/.test(e.code)) { const id = arms.owned()[e.code.slice(5) - 1]; if (id) arms.select(id); }
  }
  if (e.code === 'KeyM') { G.muted = !G.muted; sound.setMuted(G.muted); save(); hud.banner(G.muted ? 'Sound off' : 'Sound on', '', 1.2); }
  if (e.code === 'KeyH' && !G.foot) sound.horn(true);
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'KeyH') sound.horn(false); });
addEventListener('blur', () => { keys.clear(); G.hold = G.aim = false; });
// mouse: the first click takes the pointer to look round on foot; then left fires, right aims, the wheel changes weapon
const inGame = () => G.playing && !G.paused && !G.dlg && !G.map && !G.busy;
canvas.addEventListener('mousedown', e => {
  if (!inGame() || touch) return;
  if (G.foot && document.pointerLockElement !== canvas) { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* not allowed here: firing still works */ } if (e.button === 0 && arms.now.kind !== 'melee') return; }
  if (e.button === 0) { G.press = true; G.hold = true; } else if (e.button === 2) G.aim = true;
});
addEventListener('mouseup', e => { if (e.button === 0) G.hold = false; else if (e.button === 2) G.aim = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { if (inGame()) arms.cycle(e.deltaY > 0 ? 1 : -1); }, { passive: true });
const turn = (dx, dy) => { const k = camera.fov / 60; G.camYaw += dx * k; G.camPitch = Math.max(-1.1, Math.min(.75, G.camPitch - dy * k)); G.lookT = G.t; };
addEventListener('mousemove', e => { if (document.pointerLockElement === canvas && G.foot && inGame()) turn(e.movementX * .0024, e.movementY * .0021); });
document.addEventListener('visibilitychange', () => { if (document.hidden && G.playing && !G.paused) togglePause(); });
function leap() { if (!inGame() || G.inside) return; const k = walker.leap(C, people.net, allCars()); if (k) { sound.once('whoosh', .07, 0, k === 'vault' ? .8 : 1.1); if (k === 'vault') sound.once('thud', .12); } }
const down = (...c) => c.some(k => keys.has(k)) ? 1 : 0;
function cycleCam() { G.cam = (G.cam + 1) % 3; }
function togglePause() {
  if (!G.playing || G.dlg) return;
  if (G.map) toggleMap();
  G.paused = !G.paused; $('pause').hidden = !G.paused; if (G.paused && document.pointerLockElement) document.exitPointerLock();
  if (G.paused) { $('gigBtn').textContent = missions.cur && missions.cur.id === 'gig' ? 'LiftLah: go offline' : 'LiftLah: go online (your own car)'; $('resume').focus(); }
}
// markers for the minimap and the full map: the story's and the jobs', and the bay race's start or next gate
function allMarks() {
  const out = race && race.on ? [] : missions.marks(); // a race shows only its gates
  if (!(race && race.on)) out.push(...G.places);
  if (race && race.on && race.count <= 0) out.push({ x: race.cps[race.i][0], z: race.cps[race.i][1], c: '#ffd447', l: '' });
  else if (race && !race.on && !missions.cur) out.push({ x: race.start[0], z: race.start[1], c: '#ffb347', l: 'R', n: 'Bay race' });
  return out;
}
function toggleMap() {
  if (!G.playing || G.dlg || G.paused) return;
  G.map = !G.map; $('map').hidden = !G.map;
  if (G.map && document.pointerLockElement) document.exitPointerLock();
  if (!G.map) return map.close(); $('map').querySelector('.maptip').textContent = touch ? 'Tap a place for directions · drag to move · pinch to zoom' : 'Click a place for directions · drag to move · wheel to zoom · Tab closes';
  map.open(G.inside ? G.inside.out : focus(), allMarks());
}
// where the GPS is taking you: the place you picked, or else what the job or the story wants next
function goal() {
  if (G.inside || player.jet || (race && race.on)) return null; if (gps.pin) return gps.pin;
  const m = missions.marks(); return missions.cur ? m.find(o => !o.small && !o.quiet) || null : m.find(o => (o.n || '').startsWith('Story')) || null;
}
function resetCar() { if (player.speed > 4 || G.busy) return; placeOnRoad(player, G.safe); }

// ------------------------------------------------------------------ motorbikes left at the kerb in a few places (there are more in the traffic)
const LOTS = [[1.3335, 103.8492], [1.3204, 103.7662], [1.3150, 103.7655], [1.3139, 103.8772], [1.3010, 103.8565], [1.2895, 103.8455], [1.2803, 103.8500], [1.2830, 103.8605], [1.3420, 103.8985], [1.3345, 103.8830]], BIKES = ['#b3262b', '#1d4fa0', '#1f8f6a', '#d8a52a', '#23252a', '#d9d9d6'];
function bikeLots(dt) {
  if ((bikeLots.t = (bikeLots.t || 0) - dt) > 0) return; bikeLots.t = 1; const f = focus();
  LOTS.forEach((p, i) => {
    if (!p.spot) { const r = missions.roadSpot(p[0], p[1], null), e = C.edges[r.ei], q = edgePose(C, r.ei, r.s, 1, e.w / 2 - .55); p.spot = { x: q.x, z: q.z, a: q.a }; }
    const d = Math.hypot(p.spot.x - f.x, p.spot.z - f.z); if (p.car && !parked.includes(p.car)) { if (d > 600) p.car = null; return; } // taken, or tidied away: another turns up later
    if (p.car || d > 320 || d < 45 && G.t > 5) return; const c = p.car = new Car('bike', '', scene, bikeMesh(BIKES[i % BIKES.length], false)); c.place(p.spot.x, p.spot.z, p.spot.a); c.parked = true; parked.push(c);
  });
}
function fallOff(v) { // thrown from a motorbike
  const c = player, vx = c.vx, vz = c.vz; walker.place(c.x, c.z, c.a); walker.knock(vx * .7 || 1, vz * .7, 1.7); walker.hp -= Math.min(60, (v - 5) * 3.4); G.calm = 0; c.rolling = true; c.throttle = 0; c.vx *= .4; c.vz *= .4; G.foot = true; walker.mesh.visible = true; walker.sync(); sound.knock(v);
  if (race && race.on) raceStop('RACE OVER', 'You came off the bike.');
}

// ------------------------------------------------------------------ on foot: get out (driver's door is on the right, Singapore cars are right-hand drive), get in, carjack
function toggleFoot() {
  if (!G.playing || G.paused || G.busy || G.dlg || G.map || (race && race.count > 0)) return;
  if (G.inside) return; if (G.foot) enterCar(); else exitCar();
}
const reachable = (car, x, z) => { const dx = x - car.x, dz = z - car.z, c = Math.cos(car.a), s = Math.sin(car.a), [l, w] = car.spec.reach || [3.6, 2.6]; return Math.abs(dx * c + dz * s) < l && Math.abs(-dx * s + dz * c) < w && !(car.alt > 2); };
function nearestCar() { // the closest car Cheng can get into: your own, any parked one, traffic, or a police car
  if (walker.chute) return null; const all = [player, ...parked, ...street.cars(), ...airbase.near, ...traffic.list.map(t => t.car), ...police.list.filter(c => !c.tank).map(c => c.car)];
  let best = null, bd = 1e9;
  for (const c of all) { // nearest bodywork, and rather the one Cheng is facing
    if (!reachable(c, walker.x, walker.z)) continue;
    const dx = c.x - walker.x, dz = c.z - walker.z, k = Math.cos(c.a), s = Math.sin(c.a), [hl, hw] = sizeOf(c), gap = Math.hypot(Math.max(0, Math.abs(dx * k + dz * s) - hl), Math.max(0, Math.abs(dz * k - dx * s) - hw));
    const d = gap + 1.5 * (1 - (dx * Math.cos(walker.a) + dz * Math.sin(walker.a)) / (Math.hypot(dx, dz) || 1)); if (d < bd) { bd = d; best = c; }
  }
  return best;
}
function exitCar() {
  const c = player, sp = c.speed, s = Math.sin(c.a), k = Math.cos(c.a);
  if (c.jet && c.alt > 12) { // eject: the jet flies on without you, for a while
    walker.place(c.x, c.z, c.a); walker.jump(c.x, c.alt + 4, c.z, c.vx, c.vz); c.throttle = c.brake = c.steer = 0; G.foot = true; G.camPitch = -.12; walker.mesh.visible = true; walker.sync(); sound.once('whoosh', .5); hud.feed('You ejected. Steer the parachute with the walking keys.'); return;
  }
  if (c.jet && sp > 25) { hud.banner(c.alt > 0 ? 'Too low to eject' : 'Slow down first', '', 1.2); return; }
  let spot = null; const out = c.jet ? 3.1 : c.type === 'bus' ? 1.85 : c.spec.seats === 1 ? 1 : 1.5, along = c.jet ? 9.5 : c.type === 'bus' ? 7 : 3.4;
  for (const [side, back] of [[1, 0], [-1, 0], [0, -1], [0, 1]]) { // right door, left door, behind, in front
    const x = c.x - s * side * out + k * (back * along + (c.jet && side ? 4 : c.type === 'bus' && side ? 4 : 0)), z = c.z + k * side * out + s * (back * along + (c.jet && side ? 4 : c.type === 'bus' && side ? 4 : 0));
    if (!C.inWater(x, z) && !C.inBuilding(x, z) && !wallContacts(C, x, z, .35, []).length) { spot = { x, z }; break; }
  }
  if (!spot) { hud.banner('No room to get out', '', 1.2); return; }
  if (race && race.on) raceStop('RACE OVER', 'You got out of the car.');
  walker.place(spot.x, spot.z, c.a); walker.hp = Math.max(walker.hp, 1);
  if (sp > 8) { walker.knock(c.vx * .5, c.vz * .5, 1.2); walker.hp -= Math.min(40, (sp - 8) * 2.5); sound.knock(sp); } // bailed out at speed
  c.rolling = sp > .5; c.throttle = 0; c.steer = 0; c.hand = false; c.brake = 0; c.mesh.userData.brake.visible = false;
  G.foot = true; walker.mesh.visible = true; walker.sync(); // engine and lights off (the headlights follow G.foot)
}
function enterCar() {
  const c = nearestCar();
  if (!c) { hud.banner('No car close enough', '', 1.2); return; }
  if (c.hp <= 0) { hud.banner("That car's a wreck", '', 1.2); return; }
  const t = traffic.list.find(o => o.car === c), cop = police.list.find(o => o.car === c);
  if (t) {
    traffic.take(c); people.driverOut(c, t.police ? 'Eh! Police car!' : 'Oi! My car!');
    if (t.police) crime(2, 'You stole a police car.'); else crime(1, 'Carjacking.');
  } else if (cop) { police.list.splice(police.list.indexOf(cop), 1); c.kin = false; crime(2, 'You stole a police car.'); }
  else if (c.stall) { // out of a car park: some have an alarm, and a patrol car close by will notice
    street.release(c); if (Math.random() < .35) { sound.once('alarm', .4); hud.feed('The car alarm is going off!'); people.scare(c.x, c.z, 12); if (traffic.list.some(o => o.police && Math.hypot(o.car.x - c.x, o.car.z - c.z) < 90)) crime(1, 'Car theft.'); }
  } else if (airbase.take(c)) { G.heatCd = 0; crime(5, 'You stole a fighter jet!'); hud.banner('FIGHTER JET', touch ? 'GAS to take off · pull the stick down to climb' : 'W for power · Space to climb · Shift to dive', 6); }
  if (c !== player) { parked = parked.filter(o => o !== c); parked.push(player); player = c; trimParked(); }
  player.rolling = player.parked = false; player.vx *= .2; player.vz *= .2; if (document.pointerLockElement) document.exitPointerLock();
  G.foot = false; walker.mesh.visible = c.type === 'bike'; sound.knock(3); if (tEl) tEl.root.classList.toggle('jet', !!c.jet);
}
function trimParked() { // keep a few left-behind cars about, not every one; your own car always waits where you left it
  parked = parked.filter(c => { const far = c !== own && Math.hypot(c.x - focus().x, c.z - focus().z) > (c.jet ? 4000 : 600); if (far) c.dispose(scene); return !far; });
  while (parked.length > 14) { let far = -1, d = -1; parked.forEach((c, i) => { const q = c === own ? -1 : Math.hypot(c.x - focus().x, c.z - focus().z); if (q > d) { d = q; far = i; } }); parked.splice(far, 1)[0].dispose(scene); }
}
// a crime: heat (once every 1.5 s at most, like the 2D game) and everyone nearby runs
function crime(n, why) {
  const f = focus(); people.scare(f.x, f.z, 50);
  const told = G.heatCd > 0 ? G.heatN : 0; if (n <= told) return; // what happens within 1.5 s counts as one crime, as bad as the worst of it
  G.heatCd = 1.5; G.heatN = n; addHeat(n - told, why);
}

$('go').addEventListener('click', () => { $('title').hidden = true; $('hud').hidden = false; $('touch').hidden = !touch; G.playing = true; sound.start(); camera.fov = 60; camera.updateProjectionMatrix(); camera.position.set(player.x - Math.cos(player.a) * 9, 3.5, player.z - Math.sin(player.a) * 9); street.warm(camera.position); hud.banner(G.story < 5 ? 'TOA PAYOH' : 'LION CITY', G.story < 5 ? `Chapter ${G.story + 1} of 5` : 'Free roam', 3); });
$('where').textContent = saved.story > 0 || saved.cash > 500 ? `${G.story < 5 ? `Chapter ${G.story + 1} of 5` : 'Act 1 finished'} · $${G.cash.toLocaleString('en-SG')}` : '';
for (const id of ['ctlT', 'ctlP']) $(id).addEventListener('click', () => { $('ctl').hidden = false; $('ctlX').focus(); });
$('ctlX').addEventListener('click', () => { $('ctl').hidden = true; });
$('resume').addEventListener('click', togglePause);
$('mapBtn').addEventListener('click', () => { togglePause(); toggleMap(); });
$('gigBtn').addEventListener('click', () => { togglePause(); missions.gig(); });
$('arm').addEventListener('click', () => { if (inGame()) arms.cycle(1); $('arm').blur(); });
$('hint').addEventListener('click', useSpot);
$('tAim').addEventListener('click', () => { G.aim = !G.aim; });
$('mini').addEventListener('click', () => { if (touch) toggleMap(); });
$('mapX').addEventListener('click', () => { if (G.map) toggleMap(); });
const qualLabel = () => { $('qual').textContent = `Graphics: ${quality === 'high' ? 'High' : 'Low'} (tap to switch)`; };
qualLabel();
$('qual').addEventListener('click', () => { save(quality === 'high' ? 'low' : 'high'); location.reload(); });
$('snd').addEventListener('click', () => { G.muted = !G.muted; sound.setMuted(G.muted); save(); $('snd').textContent = G.muted ? 'Sound: off' : 'Sound: on'; });
$('snd').textContent = G.muted ? 'Sound: off' : 'Sound: on';
$('radio').textContent = `Radio: ${RADIO[G.radio][1]}`; $('radio').addEventListener('click', () => airs.next()); $('tTune').addEventListener('pointerdown', () => airs.next()); $('tJump').addEventListener('pointerdown', () => leap());
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (fx) fx.resize();
  if (G.map) map.draw();
});

// ------------------------------------------------------------------ setbacks
function setback(title, sub, fine, where) {
  G.busy = true; if (race && race.on) raceStop();
  missions.setback(); // arrested, wrecked or in the water: the job (or chapter) is off
  hud.banner(title, sub, 3, 'bad'); $('fade').classList.add('on');
  setTimeout(() => {
    G.cash = Math.max(0, G.cash - fine); G.heat = 0; G.escapeT = G.bustT = 0; police.clear(); army.clear();
    walker.place(walker.x, walker.z, walker.a); if (G.foot) { G.foot = false; player.parked = false; where = where || G.safe; } walker.mesh.visible = false; // back in your car
    if (player !== own) { player.dispose(scene); parked = parked.filter(c => c !== own); player = own; own.parked = false; where = where || G.safe; if (tEl) tEl.root.classList.remove('jet'); } // whatever you'd taken is gone, and your own car is back
    if (own.wreck) { scene.remove(own.mesh); own.mesh.userData.free(); own.mesh = makeCarMesh('sports', '#848a91'); scene.add(own.mesh); own.wreck = false; } // burnt out, so you get a new one
    player.hp = 100; walker.hp = 100; player.rolling = false; if (where) player.place(where.x, where.z, where.a); else placeOnRoad(player, G.safe);
    people.clear(); animals.clear(); people.fill(player.x, player.z);
    G.camYaw = player.a; save();
    $('fade').classList.remove('on'); G.busy = false;
  }, 1600);
}
function addHeat(n, why) {
  const was = G.heat; G.heat = Math.min(5, Math.max(G.heat, 0) + missions.heat(n)); G.escapeT = 0; // missions: carrying gum makes any crime 5 stars
  if (was === 0 && G.heat > 0) {
    hud.banner('POLICE!', why, 2.5, 'bad');
    const f = focus();
    for (const t of traffic.list.slice()) if (t.police && Math.hypot(t.car.x - f.x, t.car.z - f.z) < 260) { traffic.take(t.car); police.adopt(t.car); }
  }
}

// ------------------------------------------------------------------ frame
let last = performance.now(), acc = 0;
// Holds the frame rate by drawing fewer pixels when it dips. If that isn't enough, automatic High drops to Low after two
// 2-second spells under 24 fps. A quality the player picked stays (only its pixel count moves), and nothing is saved: the
// next visit measures again (a laptop may be plugged in by then).
const slow = { auto: quality === 'high' && !saved.qualityPick, warm: 3, n: 0, ms: 0, spells: 0, top: 1, hold: 0, was: 0, from: 1, fixed: false }; // warm: first frames, while shaders compile
document.addEventListener('visibilitychange', () => { slow.warm = 3; slow.n = slow.ms = slow.spells = 0; }); // a hidden tab isn't a slow one
function watchSpeed(ms) {
  if (!fx || document.hidden || (slow.warm > 0 && slow.warm--)) return;
  if (ms > 900) { slow.n = slow.ms = slow.spells = 0; return; } // the browser parks covered windows at one frame a second: not a slow device
  slow.n++; if ((slow.ms += ms) < 2000) return;
  const fps = slow.n / slow.ms * 1000; slow.n = slow.ms = 0;
  // first draw fewer pixels, and win them back when there's time to spare; Low is the last resort
  const rescale = s => { fx.setScale(s); slow.warm = 2; };
  if (--slow.hold < 0) slow.top = 1;
  if (fps >= 42) slow.was = 0;
  else if (!slow.fixed && slow.was && fps < slow.was * 1.04) { slow.fixed = true; rescale(slow.from); } // fewer pixels didn't help: something else sets the pace
  else if (!slow.fixed && fx.scale > .61) { slow.was = fps; slow.from = fx.scale; slow.top = fx.scale - .03; slow.hold = 25; rescale(Math.max(.6, fx.scale * Math.max(.75, Math.sqrt(fps / 50)))); return; }
  if (fps > 56 && fx.scale < slow.top - .01) { rescale(Math.min(slow.top, fx.scale + .1)); return; }
  slow.spells = fps < 24 ? slow.spells + 1 : 0;
  if (slow.auto && slow.spells === 2) { slow.auto = false; goLow(); }
}
function goLow() {
  quality = 'low'; Object.assign(Q, QUALITY.low); qualLabel();
  renderer.setPixelRatio(Q.pr); fx.low(Q);
  camera.far = Q.far; camera.updateProjectionMatrix();
  traffic.max = Q.traffic; police.max = Q.police; people.max = Q.peds; people.near = Q.near; people.fine = Q.fine; animals.max = { dog: 6, cat: 6, bird: 26 };
  const tell = () => hud.feed('3D was running slowly, so graphics are now Low. Change it in the pause menu.');
  if (G.playing) tell(); else $('go').addEventListener('click', tell, { once: true });
}
// the lights that move: your headlights, and the red and blue of the two nearest police cars
function movingLights(blink) {
  const on = !G.foot && !(player.alt > 2), c = Math.cos(player.a), s = Math.sin(player.a);
  U.uHeadP.value.set(player.x + c * 1.9, .75, player.z + s * 1.9); U.uHeadD.value.set(c * .995, -.06, s * .995); U.uHeadC.value.setRGB(on ? 1.5 : 0, on ? 1.35 : 0, on ? 1.1 : 0);
  const f = camera.position, near = allCars().filter(o => o.type === 'police' && o.mesh.userData.lit).sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z));
  for (let i = 0; i < 2; i++) {
    const o = near[i], p = U.uPL.value, k = U.uPC.value;
    if (!o) { k[i * 2].setRGB(0, 0, 0); k[i * 2 + 1].setRGB(0, 0, 0); continue; }
    const sx = -Math.sin(o.a) * .45, sz = Math.cos(o.a) * .45, b = (blink + i) % 2;
    p[i * 2].set(o.x + sx, 1.9, o.z + sz, 1 / 560); p[i * 2 + 1].set(o.x - sx, 1.9, o.z - sz, 1 / 560);
    k[i * 2].setRGB(b ? 1.7 : .1, .015, .05); k[i * 2 + 1].setRGB(.03, b ? .02 : .16, b ? .1 : 1.9);
  }
}
const CAR = new THREE.Vector3(2.7, 2, 1.4), BUS = new THREE.Vector3(6.4, 4.6, 1.6), PERSON = new THREE.Vector3(.9, 2.1, .9); // what motion blur leaves sharp
const fwdV = new THREE.Vector3(), camTarget = new THREE.Vector3(), camWant = new THREE.Vector3();
function titleView(dt) { // behind the title: drifting over Marina Bay, with the towers mirrored in it
  G.t += dt; const [ax, az] = C.toXZ(1.2863, 103.8549), [bx, bz] = C.toXZ(1.2851, 103.8561), [tx, tz] = C.toXZ(1.2826, 103.8599), k = .5 - .5 * Math.cos(G.t * .045), wide = Math.min(1.45, camera.aspect / 1.5), x = ax + (bx - ax) * k, z = az + (bz - az) * k, dx = tx - x, dz = tz - z;
  camera.position.set(x, 7 + k * 5, z); camera.lookAt(tx + dz * .40 * wide, 66, tz - dx * .40 * wide); if (camera.fov !== 58) { camera.fov = 58; camera.updateProjectionMatrix(); } /* the towers sit right of the words */
}
function frame(now) {
  requestAnimationFrame(frame);
  watchSpeed(now - last);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (G.playing && !G.paused && !G.dlg && !G.map) step(dt);
  sound.pause(!G.playing || G.paused || !!G.dlg || !!G.map);
  if (!G.playing) titleView(dt);
  const blink = Math.floor(G.t * 6) % 2;
  movingLights(blink); if (venues) venues.lights();
  BAR.red.value.setRGB(blink ? 20 : 1, .35, .6); BAR.blue.value.setRGB(.4, blink ? .3 : 2.6, blink ? 1.2 : 24);
  city.beaconMat.color.setRGB(Math.sin(G.t * 2.2) > .3 ? 4 : .25, .2, .15);
  if (!G.playing) street.update(0, camera.position, player, false);
  fx.update(G.t); city.updateTrees(camera.position); city.shops.update(renderer, camera); people.crew = city.shops.crew;
  { const f = focus(); U.uSee.value.set(f.x, (G.foot ? walker.y : f.alt || 0) + 1.1, f.z, G.playing ? (G.foot ? 1.1 : sizeOf(f)[0] + .8) : 1e9); }
  const swallowed = G.playing ? allCars().filter(c => { // a bus pulled up behind you, and the camera is inside it: leave it out
    const dx = camera.position.x - c.x, dz = camera.position.z - c.z, k = Math.cos(c.a), s = Math.sin(c.a), [hl, hw] = sizeOf(c);
    return c !== player && c.mesh.visible && camera.position.y < (c.alt || 0) + (c.spec.tall || 1.5) + .5 && Math.abs(dx * k + dz * s) < hl + .7 && Math.abs(dz * k - dx * s) < hw + .7;
  }) : [];
  for (const c of swallowed) c.mesh.visible = false;
  fx.render(dt, G.playing ? focus().mesh : null, G.foot ? PERSON : player.type === 'bus' ? BUS : CAR);
  for (const c of swallowed) c.mesh.visible = true;
}

const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const allCars = () => [player, ...parked, ...street.cars(), ...airbase.near, ...traffic.list.map(t => t.car), ...police.list.map(c => c.car), ...missions.gangs.list.map(c => c.car), ...(army ? army.helis : [])];
const tEl = touch ? { root: $('touch'), door: $('tDoor') } : null;
function step(dt) {
  G.t += dt;
  // controls
  const lock = G.busy || (race && race.count > 0);
  const kx = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft'), ky = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown');
  player.parked = G.foot && !player.rolling; // the car you left rolls to a stop, then stays put (brake would mean reverse)
  if (G.foot) { player.throttle = 0; player.brake = 0; player.hand = false; player.steer = 0; }
  else {
    player.throttle = lock ? 0 : Math.max(down('KeyW', 'ArrowUp'), input.tGas);
    player.brake = lock ? 1 : Math.max(down('KeyS', 'ArrowDown'), input.tBrake);
    player.hand = !lock && (down('Space') || input.tHand) > 0;
    player.steer = clamp(kx + input.tSteer, -1, 1);
    if (player.jet) player.climb = lock ? 0 : clamp(down('Space') - down('ShiftLeft', 'ShiftRight') + input.tHand + input.tMoveY, -1, 1);
  }
  let worst = 0;
  // physics in fixed steps
  acc += dt; let n = 0;
  while (acc >= 1 / 120 && n++ < 8) {
    acc -= 1 / 120;
    player.human = true; const ox = player.x, oz = player.z, hit = player.step(1 / 120, C, C.hard(player.x, player.z));
    if (hit > 4) sound.knock(hit); worst = Math.max(worst, hit);
    if (!G.foot) { missions.bump(hit); trade.bump(hit); }
    if (player.jet) { if (hit >= 99 && player.hp > 0) { arms.explode(player.x, player.alt + 1, player.z, 13, 200, player); break; } if (player.alt > 2) continue; }
    if (G.foot && C.inWater(player.x, player.z)) { player.x = ox; player.z = oz; player.vx = player.vz = 0; } // an empty car stops at the water's edge
    C.hold(player);
  }
  acc = Math.min(acc, 1 / 120);
  player.sync(); if (player.type === 'bike' && worst > 8 && !G.foot && !G.busy) fallOff(worst);
  if (player.rolling && player.speed < .5) player.rolling = false;
  bikeLots(dt); airbase.update(dt);
  for (const c of parked) { // cars you left behind settle where they stopped
    c.throttle = 0; c.brake = 0; c.steer = 0; c.hand = false; c.parked = !c.rolling;
    const ox = c.x, oz = c.z, bang = c.step(dt, C, C.hard(c.x, c.z)); if (c.jet && bang >= 99) arms.explode(c.x, c.alt + 1, c.z, 13, 200, c);
    if (C.inWater(c.x, c.z)) { c.x = ox; c.z = oz; c.vx = c.vz = 0; c.sync(); }
    if (c.rolling && c.speed < .5) c.rolling = false;
  }
  // weapons: where the camera points is where they shoot
  const trig = !lock && !G.inside && (G.hold || down('KeyX') || input.tFire) > 0, aim = !lock && (G.aim || down('KeyZ') > 0) && G.foot; let sx = kx, sy = ky, yaw = G.foot ? G.camYaw : player.a, pitch = 0;
  if (G.foot && arms.aiming) {
    if (arms.scoped && document.pointerLockElement !== canvas) { turn((kx + input.tMoveX) * dt * .9, (input.tMoveY - ky) * dt * .9); sx = sy = 0; input.held = true; } else input.held = false; // no mouse: the walking keys move the scope
    camera.getWorldDirection(fwdV); const c0 = camera.position, r = arms.trace(c0.x + fwdV.x * 2.6, c0.y + fwdV.y * 2.6, c0.z + fwdV.z * 2.6, fwdV.x, fwdV.y, fwdV.z, 400), dx = r.x - walker.x, dz = r.z - walker.z;
    if (Math.hypot(dx, dz) > 1.2) { yaw = Math.atan2(dz, dx); pitch = Math.atan2(r.y - walker.y - 1.36, Math.hypot(dx, dz)); } arms.pitch = pitch;
  } else input.held = false;
  arms.update(dt, { trig, press: G.press && !lock, aim, yaw, pitch }); G.press = false; saw.update(dt, walker, arms.flash);
  G.calm += dt; if (G.calm > 7 && walker.hp > 0 && walker.hp < 100) walker.hp = Math.min(100, walker.hp + dt * 4); // you get your breath back
  // Cheng on foot
  if (G.foot) {
    const mx = input.held ? 0 : clamp(sx + input.tMoveX, -1, 1), my = input.held ? 0 : clamp(sy - input.tMoveY, -1, 1);
    const hit = walker.step(dt, C, people.net, lock ? 0 : mx, lock ? 0 : my, down('ShiftLeft', 'ShiftRight') > 0 || Math.hypot(input.tMoveX, input.tMoveY) > .92, G.camYaw, allCars()); // Shift, or the stick pushed to its edge
    if (hit) { walker.hp -= Math.min(45, 6 + (hit - 3) * 4); G.calm = 0; sound.knock(hit); }
    if (walker.landed > 2) sound.once('land', .16); walker.sync(); walker.mesh.visible = !arms.scoped;
  }
  const f = focus(), g = G.inside ? G.inside.out : f; // g: where you are as far as the street is concerned
  const blockers = police.list.map(c => c.car).concat(player.alt > 2 ? [] : player, parked, missions.gangs.list.map(c => c.car), people.onRoad(), G.foot && C.roadAt(walker.x, walker.z, 0) ? [walker] : []);
  traffic.now = G.t; traffic.update(dt, g, blockers);
  army.update(dt); police.update(dt, g, G.heat);
  for (const h of collideAll([player, ...parked, ...street.cars(), ...airbase.near], traffic, { list: police.list.concat(missions.gangs.list) })) {
    const tank = [h.a, h.b].find(c => c.tank && c.hp > 0), other = tank === h.a ? h.b : h.a; if (tank && other !== player && h.impact > 1) arms.hurtCar(other, (h.impact - 1) * 10, null, null, true); // a tank goes through whatever is in its way
    if (h.a !== player) continue;
    if (h.impact > (tank ? 1 : 3)) { player.hp -= tank ? Math.min(45, (h.impact - 1) * 4) : (h.impact - 3) * 2.4; sound.knock(h.impact); }
    if (h.b.type === 'bike' && h.impact > 4 && h.traffic && h.b.mesh.userData.rider.visible) { // the rider comes off
      traffic.take(h.b); h.b.rolling = true; parked.push(h.b); trimParked(); people.driverOut(h.b, 'Wah lau!'); const p = people.list[people.list.length - 1]; people.hurt(p, 60, player.vx * .4, player.vz * .4); if (!G.foot && h.fault > 1) crime(1, 'You knocked a rider down.');
    }
    if (player.type === 'bike' && !G.foot && !G.busy && h.impact > 7) fallOff(h.impact);
    if (!G.foot) { missions.hit(h.b, h.impact); missions.bump(h.impact); trade.bump(h.impact); }
    if (G.foot || h.fault <= 1 || h.b.gang || h.b === missions.mark) continue; // they hit you, nobody's driving, or it's a story car you're meant to ram: no blame
    if ((h.b.type === 'police' || tank) && h.impact > 2 && G.heatCd <= 0 && !G.busy) { G.heatCd = 2; G.heatN = 1; addHeat(1, tank ? 'You rammed a tank.' : 'You rammed a police car.'); }
    else if (h.impact > 7 && G.heat === 0 && !G.busy && traffic.list.concat(police.list).some(o => (o.police || o.active !== undefined) && Math.hypot(o.car.x - player.x, o.car.z - player.z) < 90)) addHeat(1, 'Hit-and-run in front of the police.');
  }
  for (const c of street.cars()) if (c.speed > .2 || c.hp < 100) { street.release(c); c.rolling = true; parked.push(c); trimParked(); } // knocked out of its stall
  if (!G.inside) street.update(dt, camera.position, f, !G.foot && !player.jet);
  for (const c of allCars()) { c.animate(dt); c.mesh.userData.detail(Math.hypot(c.x - camera.position.x, c.z - camera.position.z)); }
  spray.update(dt, allCars(), camera.position);
  for (const c of [player, ...parked]) { if (c.jet || c.heli) continue; c.y += (Math.max(.02, groundY(C, people.net, c.x, c.z) + .01) - c.y) * Math.min(1, dt * 10); c.mesh.userData.lamps.value = c === player && !G.foot ? 1 : 0; c.sync(); }
  if (!G.foot && player.type === 'bike') walker.ride(player); for (const j of airbase.near) j.sync();
  // pedestrians: walk, wait to cross, get out of the way, or get knocked down
  const pedHit = people.update(dt, g.x, g.z, allCars(), G.foot ? null : player, G.foot ? walker : null);
  animals.update(dt, g, allCars(), G.foot); venues.update(dt, f);
  if (pedHit > 0 && !G.busy) { sound.knock(pedHit * .6); crime(1, 'You knocked someone down.'); }
  G.heatCd -= dt;
  // speeding past a patrol car
  const high = (G.foot ? walker.chute ? walker.y : 0 : player.alt || 0) > 8; // up in the air, nobody on the ground can stop you
  if (G.heat === 0 && !G.busy && !G.foot && !high && player.speed > 100 / 3.6 && traffic.list.some(t => t.police && Math.hypot(t.car.x - player.x, t.car.z - player.z) < 45)) addHeat(1, `Caught doing ${Math.round(player.speed * 3.6)} km/h.`);
  // police pressure, escape and arrest
  if (G.heat > 0 && !G.busy) {
    const active = police.list.filter(c => c.active && !c.tank);
    G.spawnT -= dt;
    if (active.length < Math.min(Q.police, G.heat + 1) && G.spawnT <= 0 && !high && !airbase.in) { G.spawnT = 2; police.spawnNear(f.x, f.z, traffic.spawnEdges); }
    const near = active.reduce((m, c) => Math.min(m, Math.hypot(c.car.x - f.x, c.car.z - f.z)), 1e9);
    G.escapeT = !army.sees() && (high || Math.min(near, ...army.tanks.map(c => Math.hypot(c.car.x - f.x, c.car.z - f.z))) > 240) ? G.escapeT + dt * (high ? .6 : 1) : 0;
    if (G.escapeT > 10) { G.escapeT = 0; G.heat--; if (G.heat === 0) { hud.banner('LOST THEM', 'Heat is off.', 2.5); for (const c of police.list) c.active = false; } }
    G.bustT = near < 10 && !high && arms.hot < 57 && (G.foot || player.speed < 1.5) ? G.bustT + dt : Math.max(0, G.bustT - dt); // on foot, a police car alongside you is enough, unless you've fired in the last 3 seconds
    if (G.bustT > 2.5) { const had = trade.seized(); setback('KENA CAUGHT', `The police took 10% of your cash${had ? ' and everything you were smuggling' : ''}.`, Math.floor(G.cash * .1)); }
  }
  if (!G.busy && !G.foot && player.hp <= 0) setback('DIE LIAO', `${player.jet ? 'Jet crashed' : player.type === 'bike' ? 'Bike wrecked' : 'Car wrecked'}. Hospital bill: 10% of your cash.`, Math.floor(G.cash * .1), player.jet ? G.safe : undefined);
  if (!G.busy && G.foot && walker.splash) setback('SPLASH!', 'You came down in the water. Rescue boat: $100.', 100, G.safe);
  if (!G.busy && G.foot && walker.hp <= 0) setback('DIE LIAO', 'Hospital bill: 10% of your cash.', Math.floor(G.cash * .1));
  if (!G.busy && !G.foot && !player.jet && C.inWater(player.x, player.z)) setback('SPLASH!', 'Into the bay. Tow and dry-out: $100.', 100, G.safe);
  // remember a safe spot to come back to
  if (!G.busy && !G.foot && !player.jet && !airbase.in && G.t - (G.safeT || 0) > 1 && player.speed > 3) {
    const r = C.roadAt(player.x, player.z, 0);
    if (r && !C.inWater(player.x, player.z)) { G.safe = { x: player.x, z: player.z, a: player.a }; G.safeT = G.t; }
  }
  raceUpdate(dt);
  if (!high) { missions.update(dt); trade.update(dt); } // jobs and dealers are on the ground
  // camera
  const mode = G.cam, sp = f.speed;
  if (G.foot) { // over the shoulder; it swings round behind you when you walk forwards, not when you sidestep
    const aiming = arms.aiming, looked = G.t - G.lookT < 2.5 || aiming, rel = wrapA(walker.a - G.camYaw), follow = walker.speed > .5 && !looked ? Math.max(0, Math.cos(rel)) * 2.2 : 0;
    G.camYaw += rel * Math.min(1, dt * follow); if (!looked) G.camPitch *= Math.exp(-dt * 2);
    const tp = Math.tan(G.camPitch), back = (aiming ? 1.9 : [4.4, 8, 2.6][mode]) * Math.cos(G.camPitch), up = aiming ? 1.72 : [2.1, 4, 1.75][mode], side = aiming ? .58 : mode === 2 ? .55 : 0, cx = Math.cos(G.camYaw), cz = Math.sin(G.camYaw);
    camWant.set(walker.x - cx * back - cz * side, Math.max(walker.y + .35, walker.y + up - tp * back), walker.z - cz * back + cx * side);
    for (let i = 1; i <= 8; i++) { // don't put the camera inside a building
      const t = i / 8, px = walker.x + (camWant.x - walker.x) * t, pz = walker.z + (camWant.z - walker.z) * t;
      if (C.inBuilding(px, pz)) { const k = Math.max(.15, (i - 1.5) / 8); camWant.set(walker.x + (camWant.x - walker.x) * k, camWant.y, walker.z + (camWant.z - walker.z) * k); break; }
    }
    venues.hold(camWant); if (arms.scoped) camera.position.set(walker.x + cx * .3, walker.y + 1.56, walker.z + cz * .3); else camera.position.lerp(camWant, 1 - Math.exp(-dt * (aiming ? 22 : 8)));
    const far = aiming ? 12 : 1.2, eye = arms.scoped ? 1.56 : aiming ? 1.72 : 1.5; // aiming: look straight along the line you point at
    camTarget.set(walker.x + cx * far - (arms.scoped ? 0 : cz * side), walker.y + eye + tp * far, walker.z + cz * far + (arms.scoped ? 0 : cx * side));
    if (arms.shake > .003) { camera.position.y += (Math.random() - .5) * arms.shake; camTarget.y += (Math.random() - .5) * arms.shake; }
    camera.lookAt(camTarget);
    const fov = arms.scoped ? 11 : aiming ? 44 : 60;
    if (Math.abs(camera.fov - fov) > .05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * (aiming ? 14 : camera.fov < 30 ? 20 : 5)); camera.updateProjectionMatrix(); }
  } else if (player.jet) { // behind the jet, looking where it's going
    const p = player, near = p.alt < 5 && p.v < 30, back = [near ? 17 : 21 + p.v * .02, 38, -7][mode], up = [near ? 5.5 : 5.2, 10, 2.6][mode], cp = Math.cos(p.pitch), sp2 = Math.sin(p.pitch); G.camYaw += wrapA(p.a - G.camYaw) * Math.min(1, dt * (mode === 2 ? 30 : 3.4));
    const cx = Math.cos(G.camYaw), cz = Math.sin(G.camYaw); camWant.set(p.x - cx * back * cp, Math.max(1.2, p.alt + 2 + up - sp2 * back * .85), p.z - cz * back * cp); if (mode === 2 || p.v > 40) camera.position.copy(camWant); else camera.position.lerp(camWant, 1 - Math.exp(-dt * 6));
    camTarget.set(p.x + cx * 40 * cp, p.alt + 2.4 + sp2 * 40, p.z + cz * 40 * cp); camera.up.set(-Math.sin(G.camYaw) * Math.sin(p.roll) * (mode === 2 ? 1 : .35), 1, Math.cos(G.camYaw) * Math.sin(p.roll) * (mode === 2 ? 1 : .35)); camera.lookAt(camTarget); camera.up.set(0, 1, 0);
    const fov = 60 + Math.min(18, p.v * .08); if (Math.abs(camera.fov - fov) > .05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
  } else { // chase, far chase, bumper
    const look = player.a + (mode !== 2 && player.fwd > 4 ? clamp(Math.atan2(player.slip || 0, player.fwd), -.9, .9) * .5 : 0); // in a slide, look partly where the car is going
    G.camYaw += wrapA(look - G.camYaw) * Math.min(1, dt * (mode === 2 ? 20 : 5));
    const big = player.type === 'bus' ? 1 : 0, back = [6.9 + sp * .01 + big * 7, 15 + sp * .08 + big * 5, -1.0 - big * 5.2][mode], up = [2.45 + big * 2.6, 6.6 + big * 2, 1.25 + big * .8][mode];
    fwdV.set(Math.cos(G.camYaw), 0, Math.sin(G.camYaw));
    camWant.set(player.x - fwdV.x * back, up, player.z - fwdV.z * back);
    if (mode === 2) camera.position.copy(camWant); else camera.position.lerp(camWant, 1 - Math.exp(-dt * (mode ? 7 : 10)));
    camTarget.set(player.x + fwdV.x * (mode === 2 ? 20 : 5), mode === 2 ? 1.1 : 1.4, player.z + fwdV.z * (mode === 2 ? 20 : 5));
    camera.lookAt(camTarget);
    const fov = 60 + Math.min(16, sp * .3);
    if (Math.abs(camera.fov - fov) > .05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
  }
  // hud and sound
  const jet = !G.foot && player.jet; sound.hum('jet', jet && !G.busy ? .10 + .20 * player.power : 0, jet ? .7 + player.v / 260 : .7, jet ? 1400 + 5200 * player.power : 1400);
  if (jet) hud.race(player.flying ? `Altitude ${Math.round(player.alt)} m${player.turning ? ' · turning back, edge of the map' : player.alt < 60 && player.up < -13 ? ' · PULL UP' : ''}` : player.v > 70 ? (touch ? 'Pull the stick down to climb' : 'Space to climb') : player.v > 3 ? `Take off at 250 km/h` : ''); else if (player.jet || G.wasJet) hud.race(''); G.wasJet = !!jet;
  sound.update(G.foot || jet ? null : player, G.heat > 0 ? police.list.reduce((m, c) => c.active && !c.tank ? Math.min(m, Math.hypot(c.car.x - f.x, c.car.z - f.z)) : m, 1e9) : 1e9, dt, !!G.inside);
  hud.update(G.inside ? Object.assign(g, { hp: walker.hp }) : f, G.heat, G.cash, dt);
  if (gps.update(dt, g, goal(), G.foot)) { gps.pin = null; hud.feed('You have arrived.'); }
  hud.minimap(g, police.list, allMarks(), gps, army.helis);
  airs.update(dt, f, { foot: G.foot, car: player, jet, inside: !!G.inside, camA: Math.atan2(camera.matrixWorld.elements[10], camera.matrixWorld.elements[8]) + Math.PI, C, people, traffic, walker });
  coach.update(dt, { quiet: G.busy || !!G.inside || !!jet || !!(race && race.on) || hud.bannerT > 0, start: G.story === 0 && !missions.cur, foot: G.foot, speed: f.speed, heat: G.heat, route: gps.pts.length > 1, hand: player.hand, air: !!walker.air, armed: arms.owned().length > 1 });
  hud.objective(race && race.on ? '' : missions.objective());
  const dist = p => Math.hypot(p.x - f.x, p.z - f.z);
  hud.speech(people.speakers(f.x, f.z, 3).concat(missions.speakers(), traffic.speakers()).sort((a, b) => dist(a) - dist(b)).slice(0, 3), camera);
  const canEnter = G.foot && !G.busy && !!nearestCar(), spot = G.busy ? null : nearSpot();
  hud.hint(spot ? (touch ? spot.label : `T · ${spot.label}`) : canEnter && !touch ? 'F · get in' : '');
  hud.weapon(arms.now, arms.owned().length > 1 && !G.inside && (G.foot || (arms.now.hand === 'pistol' && !player.jet)), G.arms[G.arm], arms.aiming, arms.scoped);
  if (tEl) {
    if (tEl.root.classList.contains('foot') !== G.foot) tEl.root.classList.toggle('foot', G.foot);
    const label = G.foot ? 'GET IN' : 'GET OUT';
    if (tEl.door.textContent !== label) tEl.door.textContent = label;
    tEl.door.classList.toggle('dim', G.foot && !canEnter);
  }
}
