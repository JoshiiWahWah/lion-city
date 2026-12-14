// Lion City 3D: Marina Bay + CBD at true scale. Drive, race the bay, shake the police.
import * as THREE from 'three';
import { loadCity, buildCityMeshes, edgePose, route, segDist, glowTexture } from './city.js';
import { setupFx } from './fx.js';
import { Car, barMats } from './car.js';
import { Traffic, Police, collideAll } from './ai.js';
import { Hud, setupTouch } from './hud.js';
import { Sound } from './sound.js';

const $ = id => document.getElementById(id);
const SAVE = 'lioncity3d.v1';
const touch = matchMedia('(pointer: coarse)').matches;
const saved = (() => { try { return JSON.parse(localStorage.getItem(SAVE)) || {}; } catch { return {}; } })();
const quality = saved.qualityPick || (touch || Math.min(screen.width, screen.height) < 700 ? 'low' : 'high'); // auto unless the player chose
const Q = {
  high: { mirror: 1024, rain: 9000, trees: 2600, traffic: 55, police: 6, pr: Math.min(devicePixelRatio, 2), samples: 4, far: 3200 },
  low: { mirror: 0, rain: 3000, trees: 900, traffic: 26, police: 4, pr: Math.min(devicePixelRatio, 1.25), samples: 0, far: 2000 },
}[quality];
const G = { cash: saved.cash ?? 500, best: saved.best || null, heat: 0, heatCd: 0, escapeT: 0, bustT: 0, spawnT: 0, playing: false, paused: false, busy: false, t: 0, cam: 0, muted: !!saved.muted };
const save = (pick = saved.qualityPick) => localStorage.setItem(SAVE, JSON.stringify({ qualityPick: pick, cash: Math.floor(G.cash), best: G.best, muted: G.muted }));

// ------------------------------------------------------------------ boot
const canvas = $('c');
if (!canvas.getContext('webgl2')) {
  $('loadmsg').textContent = "This device or browser can't run the 3D preview (no WebGL 2).";
  $('load').classList.add('fail');
  throw new Error('no webgl2');
}
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Q.pr); renderer.setSize(innerWidth, innerHeight);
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

let C, fx, hud, traffic, police, player, city, headlight, race;
window.LC3D = { G, scene, camera, get C() { return C; }, get player() { return player; }, get race() { return race; }, get traffic() { return traffic; }, get police() { return police; }, addHeat: (n, w) => addHeat(n, w) }; // handle for testing in the console
(async () => {
  try {
    const data = await fetchMap('data/marina-cbd.json');
    $('loadmsg').textContent = 'Building Marina Bay…'; await frameWait();
    C = loadCity(data);
    city = buildCityMeshes(C, scene, Q);
    fx = setupFx(renderer, scene, camera, C, Q);
    hud = new Hud(C);
    traffic = new Traffic(C, scene, Q.traffic);
    police = new Police(C, scene, Q.police);
    player = new Car('sports', '#c4c8ce', scene); // the grey sports car from the 2D game, a shade lighter to read at night
    headlight = new THREE.SpotLight(0xfff1dc, 500, 80, .55, .55, 1.5); headlight.position.set(1.6, 1, 0); headlight.target.position.set(18, 0, 0);
    player.mesh.add(headlight, headlight.target);
    race = setupRace();
    spawnAtStart();
    for (let i = 0; i < Q.traffic; i++) traffic.spawn(player.x, player.z, i % 10 === 9);
    if (touch) setupTouch(input, togglePause, cycleCam);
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
function spawnAtStart() {
  const p = poseOn(1.2868, 103.8538, 200, 'Fullerton Road'), q = edgePose(C, p.ei, Math.max(0, p.s - 30), p.dir, 0);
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
    if (G.heat === 0 && !G.busy && Math.hypot(player.x - race.start[0], player.z - race.start[1]) < 8 && player.speed < 14) raceStart();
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
const keys = new Set(), input = { tSteer: 0, tGas: 0, tBrake: 0, tHand: 0 };
addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (!G.playing) return;
  if (e.code === 'KeyC') cycleCam();
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  if (e.code === 'KeyR' && !G.paused) resetCar();
  if (e.code === 'KeyM') { G.muted = !G.muted; sound.setMuted(G.muted); save(); hud.banner(G.muted ? 'Sound off' : 'Sound on', '', 1.2); }
  if (e.code === 'KeyH') sound.horn(true);
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'KeyH') sound.horn(false); });
addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden && G.playing && !G.paused) togglePause(); });
const down = (...c) => c.some(k => keys.has(k)) ? 1 : 0;
function cycleCam() { G.cam = (G.cam + 1) % 3; }
function togglePause() { if (!G.playing) return; G.paused = !G.paused; $('pause').hidden = !G.paused; if (G.paused) $('resume').focus(); }
function resetCar() { if (player.speed > 4 || G.busy) return; placeOnRoad(player, G.safe); }

$('go').addEventListener('click', () => { $('title').hidden = true; $('hud').hidden = false; $('touch').hidden = !touch; G.playing = true; sound.start(); hud.banner('MARINA BAY', 'Pull up in the gold light ahead to start the Bayfront sprint.', 4.5); });
$('resume').addEventListener('click', togglePause);
$('qual').textContent = `Graphics: ${quality === 'high' ? 'High' : 'Low'} (tap to switch)`;
$('qual').addEventListener('click', () => { save(quality === 'high' ? 'low' : 'high'); location.reload(); });
$('snd').addEventListener('click', () => { G.muted = !G.muted; sound.setMuted(G.muted); save(); $('snd').textContent = G.muted ? 'Sound: off' : 'Sound: on'; });
$('snd').textContent = G.muted ? 'Sound: off' : 'Sound: on';
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (fx) fx.resize(innerWidth, innerHeight);
});

// ------------------------------------------------------------------ setbacks
function setback(title, sub, fine, where) {
  G.busy = true; if (race && race.on) raceStop();
  hud.banner(title, sub, 3, 'bad'); $('fade').classList.add('on');
  setTimeout(() => {
    G.cash = Math.max(0, G.cash - fine); G.heat = 0; G.escapeT = G.bustT = 0; police.clear();
    player.hp = 100; if (where) player.place(where.x, where.z, where.a); else placeOnRoad(player, G.safe);
    G.camYaw = player.a; save();
    $('fade').classList.remove('on'); G.busy = false;
  }, 1600);
}
function addHeat(n, why) {
  const was = G.heat; G.heat = Math.min(5, Math.max(G.heat, 0) + n); G.escapeT = 0;
  if (was === 0 && G.heat > 0) {
    hud.banner('POLICE!', why, 2.5, 'bad');
    for (const t of traffic.list.slice()) if (t.police && Math.hypot(t.car.x - player.x, t.car.z - player.z) < 260) { traffic.list.splice(traffic.list.indexOf(t), 1); police.adopt(t.car); }
  }
}

// ------------------------------------------------------------------ frame
let last = performance.now(), acc = 0;
const fwdV = new THREE.Vector3(), camTarget = new THREE.Vector3(), camWant = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (G.playing && !G.paused) step(dt);
  else if (!G.playing) { G.t += dt; const a = G.t * .05; camera.position.set(player.x + Math.cos(a) * 320, 120, player.z + Math.sin(a) * 320); camera.lookAt(player.x, 40, player.z); }
  const blink = Math.floor(G.t * 6) % 2;
  barMats[0].color.setRGB(blink ? 5 : .25, .2, .2); barMats[1].color.setRGB(.2, .3, blink ? .25 : 6);
  city.beaconMat.color.setRGB(Math.sin(G.t * 2.2) > .3 ? 4 : .25, .2, .15);
  fx.update(G.t, camera.position);
  fx.composer.render();
}

function step(dt) {
  G.t += dt;
  // controls
  const steer = Math.max(-1, Math.min(1, down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') + input.tSteer));
  const lock = G.busy || (race && race.count > 0);
  player.throttle = lock ? 0 : Math.max(down('KeyW', 'ArrowUp'), input.tGas);
  player.brake = lock ? 1 : Math.max(down('KeyS', 'ArrowDown'), input.tBrake);
  player.hand = !lock && (down('Space') || input.tHand) > 0;
  player.steer = steer;
  // physics in fixed steps
  acc += dt; let n = 0;
  while (acc >= 1 / 120 && n++ < 8) {
    acc -= 1 / 120;
    const hit = player.step(1 / 120, C, C.roadAt(player.x, player.z, 1) !== null);
    if (hit > 4) sound.knock(hit);
    const { x0, z0, x1, z1 } = C.bounds; // the edge of the map is a wall for now
    if (player.x < x0 + 5 || player.x > x1 - 5) { player.x = Math.max(x0 + 5, Math.min(x1 - 5, player.x)); player.vx *= -.3; }
    if (player.z < z0 + 5 || player.z > z1 - 5) { player.z = Math.max(z0 + 5, Math.min(z1 - 5, player.z)); player.vz *= -.3; }
  }
  acc = Math.min(acc, 1 / 120);
  player.sync();
  traffic.update(dt, player, police.list.map(c => c.car).concat(player));
  police.update(dt, player, G.heat);
  for (const h of collideAll(player, traffic, police)) {
    if (h.a !== player) continue;
    if (h.impact > 3) { player.hp -= (h.impact - 3) * 2.4; sound.knock(h.impact); }
    if (h.fault <= 1) continue; // they hit you: no blame
    if (h.b.type === 'police' && h.impact > 2 && G.heatCd <= 0 && !G.busy) { G.heatCd = 2; addHeat(1, 'You rammed a police car.'); }
    else if (h.impact > 7 && G.heat === 0 && !G.busy && traffic.list.concat(police.list).some(o => (o.police || o.active !== undefined) && Math.hypot(o.car.x - player.x, o.car.z - player.z) < 90)) addHeat(1, 'Hit-and-run in front of the police.');
  }
  G.heatCd -= dt;
  // speeding past a patrol car
  if (G.heat === 0 && !G.busy && player.speed > 100 / 3.6 && traffic.list.some(t => t.police && Math.hypot(t.car.x - player.x, t.car.z - player.z) < 45)) addHeat(1, `Caught doing ${Math.round(player.speed * 3.6)} km/h.`);
  // police pressure, escape and arrest
  if (G.heat > 0 && !G.busy) {
    const active = police.list.filter(c => c.active);
    G.spawnT -= dt;
    if (active.length < Math.min(Q.police, G.heat + 1) && G.spawnT <= 0) { G.spawnT = 2; police.spawnNear(player.x, player.z, traffic.spawnEdges); }
    const near = active.reduce((m, c) => Math.min(m, Math.hypot(c.car.x - player.x, c.car.z - player.z)), 1e9);
    G.escapeT = near > 240 ? G.escapeT + dt : 0;
    if (G.escapeT > 10) { G.escapeT = 0; G.heat--; if (G.heat === 0) { hud.banner('LOST THEM', 'Heat is off.', 2.5); for (const c of police.list) c.active = false; } }
    G.bustT = near < 10 && player.speed < 1.5 ? G.bustT + dt : Math.max(0, G.bustT - dt);
    if (G.bustT > 2.5) setback('KENA CAUGHT', `The police took 10% of your cash.`, Math.floor(G.cash * .1));
  }
  if (!G.busy && player.hp <= 0) setback('DIE LIAO', 'Car wrecked. Hospital bill: 10% of your cash.', Math.floor(G.cash * .1));
  if (!G.busy && C.inWater(player.x, player.z)) setback('SPLASH!', 'Into the bay. Tow and dry-out: $100.', 100, G.safe);
  // remember a safe spot to come back to
  if (!G.busy && G.t - (G.safeT || 0) > 1 && player.speed > 3) {
    const r = C.roadAt(player.x, player.z, 0);
    if (r && !C.inWater(player.x, player.z)) { G.safe = { x: player.x, z: player.z, a: player.a }; G.safeT = G.t; }
  }
  raceUpdate(dt);
  // camera: chase, far chase, bumper
  const sp = player.speed, mode = G.cam;
  G.camYaw += Math.atan2(Math.sin(player.a - G.camYaw), Math.cos(player.a - G.camYaw)) * Math.min(1, dt * (mode === 2 ? 20 : 4));
  const back = [8.5 + sp * .06, 15 + sp * .08, -1.0][mode], up = [3.1, 6.6, 1.25][mode];
  fwdV.set(Math.cos(G.camYaw), 0, Math.sin(G.camYaw));
  camWant.set(player.x - fwdV.x * back, up, player.z - fwdV.z * back);
  if (mode === 2) camera.position.copy(camWant); else camera.position.lerp(camWant, 1 - Math.exp(-dt * 7));
  camTarget.set(player.x + fwdV.x * (mode === 2 ? 20 : 5), mode === 2 ? 1.1 : 1.4, player.z + fwdV.z * (mode === 2 ? 20 : 5));
  camera.lookAt(camTarget);
  const fov = 60 + Math.min(16, sp * .3);
  if (Math.abs(camera.fov - fov) > .05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
  // hud and sound
  const near = police.list.reduce((m, c) => Math.min(m, Math.hypot(c.car.x - player.x, c.car.z - player.z)), 1e9);
  sound.update(sp, player.throttle, G.heat > 0 && police.list.length > 0, near, G.t);
  hud.update(player, G.heat, G.cash, dt);
  hud.minimap(player, police.list, race && race.on && race.count <= 0 ? race.cps[race.i] : null, race && !race.on ? race.start : null);
}
