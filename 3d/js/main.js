// Lion City 3D: central Singapore, Toa Payoh to Marina Bay, at true scale. Story mode, jobs, the bay race, the police.
import * as THREE from 'three';
import { loadCity, buildCityMeshes, edgePose, route, segDist, glowTexture, wallContacts } from './city.js';
import { setupFx } from './fx.js';
import { U } from './shade.js';
import { Car } from './car.js';
import { BAR } from './carbody.js';
import { Traffic, Police, collideAll } from './ai.js';
import { Hud, setupTouch } from './hud.js';
import { Sound } from './sound.js';
import { People, Walker, groundY } from './people.js';
import { Missions } from './missions.js';
import { Spray } from './spray.js';

const $ = id => document.getElementById(id);
const SAVE = 'lioncity3d.v1';
const touch = matchMedia('(pointer: coarse)').matches;
const saved = (() => { try { return JSON.parse(localStorage.getItem(SAVE)) || {}; } catch { return {}; } })();
let quality = saved.qualityPick || (touch || Math.min(screen.width, screen.height) < 700 ? 'low' : 'high'); // auto unless the player chose
const QUALITY = {
  high: { mirror: 2, rain: 3200, trees: 2600, traffic: 55, police: 6, peds: 200, pr: Math.min(devicePixelRatio, 1.5), samples: 4, blur: 9, far: 3000, spray: 260 },
  low: { mirror: 4, rain: 900, trees: 700, traffic: 26, police: 4, peds: 90, pr: Math.min(devicePixelRatio, 1.25), samples: 0, blur: 0, far: 2000, spray: 70 },
};
const Q = { ...QUALITY[quality] };
const G = { cash: saved.cash ?? 500, best: saved.best || null, heat: 0, heatCd: 0, escapeT: 0, bustT: 0, spawnT: 0, playing: false, paused: false, busy: false, t: 0, cam: 0, muted: !!saved.muted, foot: false,
  story: Math.max(0, Math.min(5, Math.floor(Number(saved.story) || 0))), done: saved.done && typeof saved.done === 'object' ? saved.done : {}, dlg: false, map: false }; // story: chapters finished
// which Cheng: the 2D game's saved pick (0 male, 1 female)
const look = (() => { try { const c = JSON.parse(localStorage.getItem('lioncity.v1')).char; return c === 1 ? 1 : 0; } catch { return 0; } })();
const save = (pick = saved.qualityPick) => localStorage.setItem(SAVE, JSON.stringify({ qualityPick: pick, cash: Math.floor(G.cash), best: G.best, muted: G.muted, story: G.story, done: G.done }));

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
const sound = new Sound(); sound.setMuted(G.muted);

async function fetchMap(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('map ' + res.status);
  const total = +res.headers.get('content-length') || 0, reader = res.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    parts.push(value); got += value.length;
    $('loadmsg').textContent = total ? `Loading the city… ${Math.round(got / total * 100)}%` : `Loading the city… ${(got / 1e6).toFixed(1)} MB`;
  }
  const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  return JSON.parse(new TextDecoder().decode(all));
}
const frameWait = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

let C, fx, hud, traffic, police, player, city, race, people, walker, missions, spray;
let parked = []; // cars the player got out of and left behind
const focus = () => G.foot ? walker : player; // whoever the camera, traffic and police follow
window.LC3D = { G, scene, camera, renderer, get C() { return C; }, get player() { return player; }, get race() { return race; }, get traffic() { return traffic; }, get police() { return police; },
  get people() { return people; }, get walker() { return walker; }, get parked() { return parked; }, get missions() { return missions; }, get hud() { return hud; }, get fx() { return fx; },
  addHeat: (n, w) => addHeat(n, w), toggleFoot: () => toggleFoot() }; // handle for testing in the console
(async () => {
  try {
    const data = await fetchMap('data/lion-city.json');
    $('loadmsg').textContent = 'Building the city…'; await frameWait();
    C = loadCity(data);
    city = buildCityMeshes(C, scene, Q);
    fx = setupFx(renderer, scene, camera, C, Q, city.lights);
    hud = new Hud(C);
    traffic = new Traffic(C, scene, Q.traffic);
    police = new Police(C, scene, Q.police);
    player = new Car('sports', '#848a91', scene); // the grey sports car from the 2D game
    people = new People(C, scene, Q.peds, camera);
    walker = new Walker(scene, look);
    spray = new Spray(scene, Q.spray);
    race = setupRace();
    missions = new Missions({ C, scene, people, traffic, hud, sound, G, look, touch, ownCar: player, api: {
      player: () => player, focus, cars: () => allCars(), addHeat: (n, why) => addHeat(n, why), park: car => { parked.push(car); trimParked(); },
      raceOn: () => !!(race && race.on), save: () => save() } });
    spawnAtStart();
    for (let i = 0; i < Q.traffic; i++) traffic.spawn(player.x, player.z, i % 10 === 9);
    people.fill(player.x, player.z);
    if (touch) setupTouch(input, togglePause, cycleCam, toggleFoot);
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
  const h = missions.P.home, e = C.edges[h.ei], q = edgePose(C, h.ei, h.s > 30 ? h.s - 25 : Math.min(e.len, h.s + 25), 1, e.w / 2 - 1.4);
  player.place(q.x, q.z, q.a); G.safe = { x: q.x, z: q.z, a: q.a };
  G.camYaw = q.a; camera.position.set(q.x - Math.cos(q.a) * 9, 3.5, q.z - Math.sin(q.a) * 9);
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
const keys = new Set(), input = { tSteer: 0, tGas: 0, tBrake: 0, tHand: 0, tMoveX: 0, tMoveY: 0 };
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
  if (e.code === 'KeyM') { G.muted = !G.muted; sound.setMuted(G.muted); save(); hud.banner(G.muted ? 'Sound off' : 'Sound on', '', 1.2); }
  if (e.code === 'KeyH' && !G.foot) sound.horn(true);
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'KeyH') sound.horn(false); });
addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden && G.playing && !G.paused) togglePause(); });
const down = (...c) => c.some(k => keys.has(k)) ? 1 : 0;
function cycleCam() { G.cam = (G.cam + 1) % 3; }
function togglePause() {
  if (!G.playing || G.dlg) return;
  if (G.map) toggleMap();
  G.paused = !G.paused; $('pause').hidden = !G.paused;
  if (G.paused) { $('gigBtn').textContent = missions.cur && missions.cur.id === 'gig' ? 'LiftLah: go offline' : 'LiftLah: go online (your own car)'; $('resume').focus(); }
}
// markers for the minimap and the full map: the story's and the jobs', and the bay race's start or next gate
function allMarks() {
  const out = race && race.on ? [] : missions.marks(); // a race shows only its gates
  if (race && race.on && race.count <= 0) out.push({ x: race.cps[race.i][0], z: race.cps[race.i][1], c: '#ffd447', l: '' });
  else if (race && !race.on && !missions.cur) out.push({ x: race.start[0], z: race.start[1], c: '#ffb347', l: 'R' });
  return out;
}
function toggleMap() {
  if (!G.playing || G.dlg || G.paused) return;
  G.map = !G.map; $('map').hidden = !G.map;
  if (G.map) { $('map').querySelector('.maptip').textContent = touch ? 'Tap to close' : 'Tab or Esc to close'; hud.bigMap($('bigmap'), focus(), allMarks()); }
}
function resetCar() { if (player.speed > 4 || G.busy) return; placeOnRoad(player, G.safe); }

// ------------------------------------------------------------------ on foot: get out (driver's door is on the right, Singapore cars are right-hand drive), get in, carjack
function toggleFoot() {
  if (!G.playing || G.paused || G.busy || G.dlg || G.map || (race && race.count > 0)) return;
  if (G.foot) enterCar(); else exitCar();
}
const reachable = (car, x, z) => { const dx = x - car.x, dz = z - car.z, c = Math.cos(car.a), s = Math.sin(car.a); return Math.abs(dx * c + dz * s) < 3.6 && Math.abs(-dx * s + dz * c) < 2.6; };
function nearestCar() { // the closest car Cheng can get into: your own, any parked one, traffic, or a police car
  const all = [player, ...parked, ...traffic.list.map(t => t.car), ...police.list.map(c => c.car)];
  let best = null, bd = 1e9;
  for (const c of all) { if (!reachable(c, walker.x, walker.z)) continue; const d = Math.hypot(c.x - walker.x, c.z - walker.z); if (d < bd) { bd = d; best = c; } }
  return best;
}
function exitCar() {
  const c = player, sp = c.speed, s = Math.sin(c.a), k = Math.cos(c.a);
  let spot = null;
  for (const [side, back] of [[1, 0], [-1, 0], [0, -1], [0, 1]]) { // right door, left door, behind, in front
    const x = c.x - s * side * 1.5 + k * back * 3.4, z = c.z + k * side * 1.5 + s * back * 3.4;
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
  if (c !== player) { parked = parked.filter(o => o !== c); parked.push(player); player = c; trimParked(); }
  player.rolling = player.parked = false; player.vx *= .2; player.vz *= .2;
  G.foot = false; walker.mesh.visible = false; sound.knock(3);
}
function trimParked() { // keep a few left-behind cars about, not every one
  parked = parked.filter(c => { const far = Math.hypot(c.x - focus().x, c.z - focus().z) > 600; if (far) c.dispose(scene); return !far; });
  while (parked.length > 6) parked.shift().dispose(scene);
}
// a crime: heat (once every 1.5 s at most, like the 2D game) and everyone nearby runs
function crime(n, why) {
  const f = focus(); people.scare(f.x, f.z, 50);
  if (G.heatCd > 0) return; G.heatCd = 1.5; addHeat(n, why);
}

$('go').addEventListener('click', () => { $('title').hidden = true; $('hud').hidden = false; $('touch').hidden = !touch; G.playing = true; sound.start(); hud.banner(G.story < 5 ? 'TOA PAYOH' : 'LION CITY', `${touch ? 'GET OUT' : 'F'} to go on foot · ${touch ? 'tap the minimap' : 'Tab'} for the map`, 4.5); });
$('resume').addEventListener('click', togglePause);
$('mapBtn').addEventListener('click', () => { togglePause(); toggleMap(); });
$('gigBtn').addEventListener('click', () => { togglePause(); missions.gig(); });
$('mini').addEventListener('click', () => { if (touch) toggleMap(); });
$('map').addEventListener('click', () => { if (G.map) toggleMap(); });
const qualLabel = () => { $('qual').textContent = `Graphics: ${quality === 'high' ? 'High' : 'Low'} (tap to switch)`; };
qualLabel();
$('qual').addEventListener('click', () => { save(quality === 'high' ? 'low' : 'high'); location.reload(); });
$('snd').addEventListener('click', () => { G.muted = !G.muted; sound.setMuted(G.muted); save(); $('snd').textContent = G.muted ? 'Sound: off' : 'Sound: on'; });
$('snd').textContent = G.muted ? 'Sound: off' : 'Sound: on';
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (fx) fx.resize();
  if (G.map) hud.bigMap($('bigmap'), focus(), allMarks());
});

// ------------------------------------------------------------------ setbacks
function setback(title, sub, fine, where) {
  G.busy = true; if (race && race.on) raceStop();
  missions.setback(); // arrested, wrecked or in the water: the job (or chapter) is off
  hud.banner(title, sub, 3, 'bad'); $('fade').classList.add('on');
  setTimeout(() => {
    G.cash = Math.max(0, G.cash - fine); G.heat = 0; G.escapeT = G.bustT = 0; police.clear();
    if (G.foot) { G.foot = false; walker.mesh.visible = false; player.parked = false; where = where || G.safe; } // back in your car
    player.hp = 100; walker.hp = 100; player.rolling = false; if (where) player.place(where.x, where.z, where.a); else placeOnRoad(player, G.safe);
    people.clear(); people.fill(player.x, player.z);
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
  traffic.max = Q.traffic; police.max = Q.police; people.max = Q.peds;
  const tell = () => hud.feed('3D was running slowly, so graphics are now Low. Change it in the pause menu.');
  if (G.playing) tell(); else $('go').addEventListener('click', tell, { once: true });
}
// the lights that move: your headlights, and the red and blue of the two nearest police cars
function movingLights(blink) {
  const on = !G.foot, c = Math.cos(player.a), s = Math.sin(player.a);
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
const CAR = new THREE.Vector3(2.7, 2, 1.4), PERSON = new THREE.Vector3(.9, 2.1, .9); // what motion blur leaves sharp
const fwdV = new THREE.Vector3(), camTarget = new THREE.Vector3(), camWant = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  watchSpeed(now - last);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (G.playing && !G.paused && !G.dlg && !G.map) step(dt);
  sound.pause(!G.playing || G.paused || !!G.dlg || !!G.map);
  if (!G.playing) { G.t += dt; const a = G.t * .05; camera.position.set(player.x + Math.cos(a) * 320, 120, player.z + Math.sin(a) * 320); camera.lookAt(player.x, 40, player.z); }
  const blink = Math.floor(G.t * 6) % 2;
  movingLights(blink);
  BAR.red.value.setRGB(blink ? 20 : 1, .35, .6); BAR.blue.value.setRGB(.4, blink ? .3 : 2.6, blink ? 1.2 : 24);
  city.beaconMat.color.setRGB(Math.sin(G.t * 2.2) > .3 ? 4 : .25, .2, .15);
  fx.update(G.t); city.updateTrees(camera.position);
  fx.render(dt, G.playing ? focus().mesh : null, G.foot ? PERSON : CAR);
}

const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const allCars = () => [player, ...parked, ...traffic.list.map(t => t.car), ...police.list.map(c => c.car), ...missions.gangs.list.map(c => c.car)];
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
  }
  // physics in fixed steps
  acc += dt; let n = 0;
  while (acc >= 1 / 120 && n++ < 8) {
    acc -= 1 / 120;
    player.human = true; const ox = player.x, oz = player.z, hit = player.step(1 / 120, C, C.roadAt(player.x, player.z, 1) !== null);
    if (hit > 4) sound.knock(hit);
    if (!G.foot) missions.bump(hit);
    if (G.foot && C.inWater(player.x, player.z)) { player.x = ox; player.z = oz; player.vx = player.vz = 0; } // an empty car stops at the water's edge
    const { x0, z0, x1, z1 } = C.bounds; // the edge of the map is a wall for now
    if (player.x < x0 + 5 || player.x > x1 - 5) { player.x = Math.max(x0 + 5, Math.min(x1 - 5, player.x)); player.vx *= -.3; }
    if (player.z < z0 + 5 || player.z > z1 - 5) { player.z = Math.max(z0 + 5, Math.min(z1 - 5, player.z)); player.vz *= -.3; }
  }
  acc = Math.min(acc, 1 / 120);
  player.sync();
  if (player.rolling && player.speed < .5) player.rolling = false;
  for (const c of parked) { // cars you left behind settle where they stopped
    c.throttle = 0; c.brake = 0; c.steer = 0; c.hand = false; c.parked = !c.rolling;
    const ox = c.x, oz = c.z; c.step(dt, C, C.roadAt(c.x, c.z, 1) !== null);
    if (C.inWater(c.x, c.z)) { c.x = ox; c.z = oz; c.vx = c.vz = 0; c.sync(); }
    if (c.rolling && c.speed < .5) c.rolling = false;
  }
  // Cheng on foot
  if (G.foot) {
    const mx = clamp(kx + input.tMoveX, -1, 1), my = clamp(ky - input.tMoveY, -1, 1);
    const hit = walker.step(dt, C, people.net, lock ? 0 : mx, lock ? 0 : my, down('ShiftLeft', 'ShiftRight') > 0 || Math.hypot(input.tMoveX, input.tMoveY) > .92, G.camYaw, allCars()); // Shift, or the stick pushed to its edge
    if (hit) { walker.hp -= Math.min(45, 6 + (hit - 3) * 4); sound.knock(hit); }
    walker.sync();
  }
  const f = focus();
  const blockers = police.list.map(c => c.car).concat(player, parked, missions.gangs.list.map(c => c.car), people.onRoad(), G.foot && C.roadAt(walker.x, walker.z, 0) ? [walker] : []);
  traffic.update(dt, f, blockers);
  police.update(dt, f, G.heat);
  for (const h of collideAll([player, ...parked], traffic, { list: police.list.concat(missions.gangs.list) })) {
    if (h.a !== player) continue;
    if (h.impact > 3) { player.hp -= (h.impact - 3) * 2.4; sound.knock(h.impact); }
    if (!G.foot) { missions.hit(h.b, h.impact); missions.bump(h.impact); }
    if (G.foot || h.fault <= 1 || h.b.gang || h.b === missions.mark) continue; // they hit you, nobody's driving, or it's a story car you're meant to ram: no blame
    if (h.b.type === 'police' && h.impact > 2 && G.heatCd <= 0 && !G.busy) { G.heatCd = 2; addHeat(1, 'You rammed a police car.'); }
    else if (h.impact > 7 && G.heat === 0 && !G.busy && traffic.list.concat(police.list).some(o => (o.police || o.active !== undefined) && Math.hypot(o.car.x - player.x, o.car.z - player.z) < 90)) addHeat(1, 'Hit-and-run in front of the police.');
  }
  for (const c of allCars()) { c.animate(dt); c.mesh.userData.detail(Math.hypot(c.x - camera.position.x, c.z - camera.position.z)); }
  spray.update(dt, allCars(), camera.position);
  for (const c of [player, ...parked]) { c.y += (Math.max(.02, groundY(C, people.net, c.x, c.z) + .01) - c.y) * Math.min(1, dt * 10); c.mesh.userData.lamps.value = c === player && !G.foot ? 1 : 0; c.sync(); }
  // pedestrians: walk, wait to cross, get out of the way, or get knocked down
  const pedHit = people.update(dt, f.x, f.z, allCars(), G.foot ? null : player, G.foot ? walker : null);
  if (pedHit > 0 && !G.busy) { sound.knock(pedHit * .6); crime(1, 'You knocked someone down.'); }
  G.heatCd -= dt;
  // speeding past a patrol car
  if (G.heat === 0 && !G.busy && !G.foot && player.speed > 100 / 3.6 && traffic.list.some(t => t.police && Math.hypot(t.car.x - player.x, t.car.z - player.z) < 45)) addHeat(1, `Caught doing ${Math.round(player.speed * 3.6)} km/h.`);
  // police pressure, escape and arrest
  if (G.heat > 0 && !G.busy) {
    const active = police.list.filter(c => c.active);
    G.spawnT -= dt;
    if (active.length < Math.min(Q.police, G.heat + 1) && G.spawnT <= 0) { G.spawnT = 2; police.spawnNear(f.x, f.z, traffic.spawnEdges); }
    const near = active.reduce((m, c) => Math.min(m, Math.hypot(c.car.x - f.x, c.car.z - f.z)), 1e9);
    G.escapeT = near > 240 ? G.escapeT + dt : 0;
    if (G.escapeT > 10) { G.escapeT = 0; G.heat--; if (G.heat === 0) { hud.banner('LOST THEM', 'Heat is off.', 2.5); for (const c of police.list) c.active = false; } }
    G.bustT = near < 10 && (G.foot || player.speed < 1.5) ? G.bustT + dt : Math.max(0, G.bustT - dt); // on foot, a police car alongside you is enough
    if (G.bustT > 2.5) setback('KENA CAUGHT', `The police took 10% of your cash.`, Math.floor(G.cash * .1));
  }
  if (!G.busy && !G.foot && player.hp <= 0) setback('DIE LIAO', 'Car wrecked. Hospital bill: 10% of your cash.', Math.floor(G.cash * .1));
  if (!G.busy && G.foot && walker.hp <= 0) setback('DIE LIAO', 'Hospital bill: 10% of your cash.', Math.floor(G.cash * .1));
  if (!G.busy && !G.foot && C.inWater(player.x, player.z)) setback('SPLASH!', 'Into the bay. Tow and dry-out: $100.', 100, G.safe);
  // remember a safe spot to come back to
  if (!G.busy && !G.foot && G.t - (G.safeT || 0) > 1 && player.speed > 3) {
    const r = C.roadAt(player.x, player.z, 0);
    if (r && !C.inWater(player.x, player.z)) { G.safe = { x: player.x, z: player.z, a: player.a }; G.safeT = G.t; }
  }
  raceUpdate(dt);
  missions.update(dt);
  // camera
  const mode = G.cam, sp = f.speed;
  if (G.foot) { // over the shoulder; it swings round behind you when you walk forwards, not when you sidestep
    const rel = wrapA(walker.a - G.camYaw), follow = walker.speed > .5 ? Math.max(0, Math.cos(rel)) * 2.2 : 0;
    G.camYaw += rel * Math.min(1, dt * follow);
    const back = [4.4, 8, 2.6][mode], up = [2.1, 4, 1.75][mode], side = mode === 2 ? .55 : 0, cx = Math.cos(G.camYaw), cz = Math.sin(G.camYaw);
    camWant.set(walker.x - cx * back - cz * side, walker.y + up, walker.z - cz * back + cx * side);
    for (let i = 1; i <= 8; i++) { // don't put the camera inside a building
      const t = i / 8, px = walker.x + (camWant.x - walker.x) * t, pz = walker.z + (camWant.z - walker.z) * t;
      if (C.inBuilding(px, pz)) { const k = Math.max(.15, (i - 1.5) / 8); camWant.set(walker.x + (camWant.x - walker.x) * k, camWant.y, walker.z + (camWant.z - walker.z) * k); break; }
    }
    camera.position.lerp(camWant, 1 - Math.exp(-dt * 8));
    camTarget.set(walker.x + cx * 1.2 - cz * side, walker.y + 1.5, walker.z + cz * 1.2 + cx * side);
    camera.lookAt(camTarget);
    if (Math.abs(camera.fov - 60) > .05) { camera.fov += (60 - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
  } else { // chase, far chase, bumper
    const look = player.a + (mode !== 2 && player.fwd > 4 ? clamp(Math.atan2(player.slip || 0, player.fwd), -.9, .9) * .5 : 0); // in a slide, look partly where the car is going
    G.camYaw += wrapA(look - G.camYaw) * Math.min(1, dt * (mode === 2 ? 20 : 5));
    const back = [6.9 + sp * .01, 15 + sp * .08, -1.0][mode], up = [2.45, 6.6, 1.25][mode];
    fwdV.set(Math.cos(G.camYaw), 0, Math.sin(G.camYaw));
    camWant.set(player.x - fwdV.x * back, up, player.z - fwdV.z * back);
    if (mode === 2) camera.position.copy(camWant); else camera.position.lerp(camWant, 1 - Math.exp(-dt * (mode ? 7 : 10)));
    camTarget.set(player.x + fwdV.x * (mode === 2 ? 20 : 5), mode === 2 ? 1.1 : 1.4, player.z + fwdV.z * (mode === 2 ? 20 : 5));
    camera.lookAt(camTarget);
    const fov = 60 + Math.min(16, sp * .3);
    if (Math.abs(camera.fov - fov) > .05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
  }
  // hud and sound
  sound.update(G.foot ? null : player, G.heat > 0 ? police.list.reduce((m, c) => c.active ? Math.min(m, Math.hypot(c.car.x - f.x, c.car.z - f.z)) : m, 1e9) : 1e9, dt);
  hud.update(f, G.heat, G.cash, dt);
  hud.minimap(f, police.list, allMarks());
  hud.objective(race && race.on ? '' : missions.objective());
  const dist = p => Math.hypot(p.x - f.x, p.z - f.z);
  hud.speech(people.speakers(f.x, f.z, 3).concat(missions.speakers()).sort((a, b) => dist(a) - dist(b)).slice(0, 3), camera);
  const canEnter = G.foot && !G.busy && !!nearestCar();
  hud.hint(canEnter && !touch ? 'F · get in' : '');
  if (tEl) {
    if (tEl.root.classList.contains('foot') !== G.foot) tEl.root.classList.toggle('foot', G.foot);
    const label = G.foot ? 'GET IN' : 'GET OUT';
    if (tEl.door.textContent !== label) tEl.door.textContent = label;
    tEl.door.classList.toggle('dim', G.foot && !canEnter);
  }
}
