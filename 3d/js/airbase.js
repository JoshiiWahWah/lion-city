// Paya Lebar Air Base: the real outline and the real runway line, and nothing else that's real. What stands inside (apron, hangars,
// tower, gate) is made up for the game. Going in without permission brings five stars; three jets stand on the apron.
import * as THREE from 'three';
import { Builder, ribbon, dashes, rand, segDist } from './city.js';
import { wetMaterial, lit, NOMIRROR } from './shade.js';
import { paint, merge } from './car.js';
import { Jet } from './jet.js';

const inside = (x, z, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, az] = P[i], [bx, bz] = P[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c; } return c; };
const solid = (g, c) => paint(g.index ? g.toNonIndexed() : g, c), GATE = [4362, -4480], WHITE = [.92, .92, .88], YELLOW = [.95, .66, .08];

export class Airbase {
  // o: C, scene, G, hud, police; api: focus(), addHeat(n, why)
  constructor(o) {
    Object.assign(this, o, { lights: [], jets: [], near: [], in: false, t: 0, warn: false }); const { C, scene } = this;
    const [A, B] = C.air.runway, L = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L; this.dir = Math.atan2(uz, ux); this.len = L;
    const at = this.at = (s, d) => [A[0] + ux * s - uz * d, A[1] + uz * s + ux * d]; // s metres along the runway, d to the right of it
    const root = new THREE.Group(); scene.add(root); const road = new Builder(), mark = new Builder(), line = (s0, d0, s1, d1) => [at(s0, d0), at(s1, d1)], add = (B2, mat, layer) => { const m = new THREE.Mesh(B2.geometry(), mat); if (layer) m.layers.set(NOMIRROR); root.add(m); return m; };
    // tarmac: the runway, a taxiway beside it with links, the apron, and the lane in from the gate
    ribbon(road, line(-60, 0, L + 60, 0), 22.5, .12, 10); ribbon(road, line(10, 118, 1500, 118), 11, .13, 10); for (const s of [20, 420, 900, 1490]) ribbon(road, line(s, 0, s, 118), 11, .125, 10); ribbon(road, line(170, 225, 690, 225), 107, .11, 10);
    const lane = this.lane = [GATE, [GATE[0] + 70, GATE[1] + 18], at(-105, -110), at(-105, 90), at(-60, 170), at(60, 225), at(190, 225)]; ribbon(road, lane, 4.5, .14, 10);
    // cars drive on the tarmac as they do on a road, not as on grass
    const on = (s, d, s0, d0, s1, d1) => s > s0 && s < s1 && d > d0 && d < d1; C.hard = (x, z) => { if (C.roadAt(x, z, 1) !== null) return true; const X = x - A[0], Z = z - A[1], s = X * ux + Z * uz, d = Z * ux - X * uz; if (s < -140 || s > L + 60 || d < -400 || d > 340) return false;
      return on(s, d, -60, -22, L + 60, 22) || on(s, d, 5, 107, 1505, 129) || on(s, d, 170, 118, 690, 332) || [20, 420, 900, 1490].some(q => Math.abs(s - q) < 11 && d > 0 && d < 118) || lane.some((p, i) => i && segDist(x, z, ...lane[i - 1], ...p).d < 4.5); };
    // paint: threshold bars, centre line, touchdown marks, edges, taxi lines and parking spots
    for (const [s, k] of [[6, 1], [L - 6, -1]]) for (let i = -5; i <= 5; i++) if (i) dashes(mark, line(s, i * 3.6, s + k * 30, i * 3.6), .9, .17, 0, 0, 0, 0, WHITE);
    for (const [s, k] of [[300, 1], [L - 300, -1]]) for (const d of [-9, 9]) dashes(mark, line(s, d, s + k * 45, d), 2.4, .17, 0, 0, 0, 0, WHITE); dashes(mark, line(60, 0, L - 60, 0), .45, .17, 30, 20, 0, 0, WHITE); for (const d of [-21.5, 21.5]) dashes(mark, line(0, d, L, d), .45, .17, 0, 0, 0, 0, WHITE);
    dashes(mark, line(10, 118, 1500, 118), .15, .18, 0, 0, 0, 0, YELLOW); for (const s of [20, 420, 900, 1490]) dashes(mark, line(s, 24, s, 118), .15, .18, 0, 0, 0, 0, YELLOW); dashes(mark, line(170, 190, 690, 190), .15, .17, 0, 0, 0, 0, YELLOW);
    const SPOTS = this.spots = [[300, 235], [365, 235], [430, 235]]; for (const [s, d] of SPOTS) { dashes(mark, line(s, 190, s, d + 8), .15, .17, 0, 0, 0, 0, YELLOW); dashes(mark, line(s - 14, d - 14, s - 14, d + 16), .12, .17, 0, 0, 0, 0, WHITE); dashes(mark, line(s + 14, d - 14, s + 14, d + 16), .12, .17, 0, 0, 0, 0, WHITE); }
    add(road, wetMaterial('road', 6), true); add(mark, wetMaterial('paint', 8), true);

    // hangars with their doors open, a tower, a guardhouse, floodlights
    const grey = [], glow = [], put = (g, s, d, y = 0, a = 0) => { const [x, z] = at(s, d); return g.rotateY(-this.dir + a).translate(x, y, z); }, wall = (s0, d0, s1, d1) => C.addWall(...at(s0, d0), ...at(s1, d1));
    const block = (s0, d0, s1, d1, h) => { wall(s0, d0, s1, d0); wall(s1, d0, s1, d1); wall(s1, d1, s0, d1); wall(s0, d1, s0, d0); this.roof(s0, d0, s1, d1, h); };
    for (const s of [235, 325, 415, 505, 595]) {
      const w = 34, dp = 38, arch = []; for (let i = 0; i <= 14; i++) { const a = Math.PI * i / 14; arch.push([-Math.cos(a) * w / 2, 7 + Math.sin(a) * 6]); }
      const prof = [[-w / 2, 0], ...arch, [w / 2, 0]], shell = new Builder2(); for (let i = 1; i < prof.length; i++) for (const [o2, c] of [[0, [.20, .22, .22]], [-.35, [.26, .26, .25]]]) { const n = o2 ? .985 : 1, [ax, ay] = prof[i - 1], [bx, by] = prof[i]; shell.quad([ax * n, ay * n, 0], [bx * n, by * n, 0], [bx * n, by * n, dp], [ax * n, ay * n, dp], c, !!o2); }
      for (let i = 1; i < prof.length - 1; i++) { shell.tri([-w / 2, 0, dp], [prof[i][0], prof[i][1], dp], [prof[i + 1][0], prof[i + 1][1], dp], [.18, .19, .19]); shell.tri([-w / 2, 0, dp - .3], [prof[i + 1][0], prof[i + 1][1], dp - .3], [prof[i][0], prof[i][1], dp - .3], [.24, .24, .23]); }
      grey.push(put(shell.geometry(), s, 326)); for (const x of [-9, 0, 9]) glow.push(put(new THREE.BoxGeometry(.5, .16, 26).translate(x, 11.2 - Math.abs(x) * .12, 19), s, 326)); this.lights.push([...at(s, 336), 1.7, 1.75, 1.8], [...at(s, 354), 1.5, 1.55, 1.6]);
      wall(s - w / 2, 326, s - w / 2, 364); wall(s - w / 2, 364, s + w / 2, 364); wall(s + w / 2, 364, s + w / 2, 326); this.roof(s - w / 2, 326, s + w / 2, 364, 13);
    }
    const T = [735, 250]; grey.push(put(solid(new THREE.CylinderGeometry(3.0, 3.8, 26, 16).translate(0, 13, 0), [.42, .42, .40]), ...T), put(solid(new THREE.CylinderGeometry(6.2, 5.4, .8, 12).translate(0, 31.4, 0), [.30, .30, .30]), ...T), put(solid(new THREE.CylinderGeometry(5.4, 4.4, 1.6, 12).translate(0, 26.6, 0), [.34, .34, .33]), ...T)); block(T[0] - 3.4, T[1] - 3.4, T[0] + 3.4, T[1] + 3.4, 32);
    const cab = put(new THREE.CylinderGeometry(5.7, 5.0, 3.6, 12, 1, true).translate(0, 29.2, 0), ...T); root.add(new THREE.Mesh(cab, new THREE.MeshBasicMaterial({ color: new THREE.Color(.9, 1.15, 1.0), side: THREE.DoubleSide })));
    for (const [s, d] of [[180, 320], [280, 322], [370, 322], [460, 322], [550, 322], [650, 320], [180, 135], [690, 135], [330, 135], [500, 135]]) { grey.push(put(solid(new THREE.CylinderGeometry(.16, .28, 19, 8).translate(0, 9.5, 0), [.25, .26, .27]), s, d)); glow.push(put(new THREE.BoxGeometry(2.6, .7, .5).translate(0, 19, 0), s, d)); const k = d > 200 ? -1 : 1; this.lights.push([...at(s, d + 9 * k), 2.6, 2.5, 2.2], [...at(s, d + 24 * k), 1.8, 1.75, 1.55]); }
    // the gate: a hut, a raised barrier, and a sign
    const ga = Math.atan2(18, 70), gx = Math.cos(ga), gz = Math.sin(ga), G2 = (f, r) => [GATE[0] + gx * f - gz * r, GATE[1] + gz * f + gx * r], here = (g, f, r) => { const [x, z] = G2(f, r); return g.rotateY(-ga).translate(x, 0, z); };
    grey.push(here(solid(new THREE.BoxGeometry(3.4, 2.7, 2.6).translate(0, 1.35, 0), [.40, .40, .36]), 14, 7.6), here(solid(new THREE.BoxGeometry(4.2, .22, 3.4).translate(0, 2.8, 0), [.12, .20, .14]), 14, 7.6), here(solid(new THREE.BoxGeometry(.35, 1.1, .35).translate(0, .55, 0), [.6, .45, .05]), 11, 5.4)); glow.push(here(new THREE.BoxGeometry(2.6, .8, .06).translate(0, 1.75, -1.33), 14, 7.6));
    for (let i = 0; i < 8; i++) grey.push(here(solid(new THREE.BoxGeometry(.10, .75, .10).translate(0, 1.4 + i * .75, 0), i % 2 ? [.7, .7, .68] : [.6, .03, .03]), 11, 5.4)); { const c = [[-1.7, -1.3], [1.7, -1.3], [1.7, 1.3], [-1.7, 1.3]].map(([f, r]) => G2(14 + f, 7.6 + r)); c.forEach((p, i) => C.addWall(...p, ...c[(i + 1) % 4])); }
    this.lights.push([...G2(12, 3), 1.9, 1.7, 1.2], [...G2(-4, 3), 1.6, 1.4, 1.0]); root.add(new THREE.Mesh(merge(grey), lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, metalness: .1, side: THREE.DoubleSide }), null, .5)));
    for (const g of glow) { g.deleteAttribute('uv'); } root.add(new THREE.Mesh(merge(glow.map(g => solid(g, [1, 1, 1]))), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.8, 4.2), fog: false })));
    const sign = text => { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#e9e6da'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#b01822'; g.fillRect(0, 0, 512, 92); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 58px Arial'; g.fillText(text[0], 256, 48, 480); g.fillStyle = '#1a1a1a'; g.font = '700 44px Arial'; g.fillText(text[1], 256, 140, 480); g.fillText(text[2], 256, 204, 480); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    const plateMat = new THREE.MeshBasicMaterial({ map: sign(['RESTRICTED AREA', 'NO ENTRY', 'without permission']), color: new THREE.Color(.62, .62, .6), side: THREE.DoubleSide }), plate = new THREE.PlaneGeometry(2.4, 1.2);
    for (const r of [-8.2, 10.5]) { const m = new THREE.Mesh(plate, plateMat), [x, z] = G2(-2, r); m.position.set(x, 1.9, z); m.rotation.y = -ga - Math.PI / 2; root.add(m); }

    // the fence, kept clear of the roads that run along it, with a gap at the gate
    const F = C.air.fence, mid = [F.reduce((s, p) => s + p[0], 0) / F.length, F.reduce((s, p) => s + p[1], 0) / F.length], posts = [], wire = { p: [], u: [], i: [] }; let last = null, run = 0;
    for (let i = 0; i < F.length; i++) { const a = F[i], b = F[(i + 1) % F.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(l / 9); let nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; if (!inside((a[0] + b[0]) / 2 + nx * 5, (a[1] + b[1]) / 2 + nz * 5, F)) { nx = -nx; nz = -nz; }
      for (let j = 0; j < n; j++) { let p = null; for (let o2 = 0; o2 <= 36 && !p; o2 += 3) { const x = a[0] + (b[0] - a[0]) * j / n + nx * o2, z = a[1] + (b[1] - a[1]) * j / n + nz * o2; if (!C.roadAt(x, z, 2.5) && !C.inBuilding(x, z)) p = [x, z]; }
        if (p && last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 26 && Math.min(Math.hypot(p[0] - GATE[0] - 6, p[1] - GATE[1]), Math.hypot(last[0] - GATE[0] - 6, last[1] - GATE[1])) > 8.5) { const w = Math.hypot(p[0] - last[0], p[1] - last[1]), k = wire.p.length / 3; wire.p.push(last[0], 0, last[1], p[0], 0, p[1], p[0], 2.7, p[1], last[0], 2.7, last[1]); wire.u.push(run, 0, run + w, 0, run + w, 2.7, run, 2.7); wire.i.push(k, k + 1, k + 2, k, k + 2, k + 3); run += w; C.addWall(last[0], last[1], p[0], p[1]); }
        if (p) posts.push(p); last = p; } }
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d'); g.strokeStyle = '#fff'; g.lineWidth = 7; for (const k of [-1, 1]) for (let i = -2; i < 4; i++) { g.beginPath(); g.moveTo(i * 64 - 10, k > 0 ? -10 : 138); g.lineTo(i * 64 + 138, k > 0 ? 138 : -10); g.stroke(); } const tx = new THREE.CanvasTexture(cv); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(4, 4); tx.anisotropy = 4;
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire.p, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(wire.u, 2)); wg.setIndex(wire.i); wg.computeVertexNormals(); root.add(new THREE.Mesh(wg, lit(new THREE.MeshStandardMaterial({ color: '#7d848a', alphaMap: tx, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: .6, metalness: .3 }), null, .5)));
    const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(.045, .045, 3, 6).translate(0, 1.5, 0), lit(new THREE.MeshStandardMaterial({ color: '#7d848a', roughness: .5, metalness: .4 }), null, .5), posts.length), M = new THREE.Matrix4(); posts.forEach(([x, z], i) => pm.setMatrixAt(i, M.makeTranslation(x, 0, z))); pm.computeBoundingSphere(); root.add(pm);
    // runway lights
    const E = []; for (let s = 0; s <= L; s += 60) for (const d of [-24, 24]) E.push([...at(s, d), s > L - 600 ? [9, 5, 1] : [7, 7, 6]]); for (let i = -5; i <= 5; i++) { E.push([...at(-3, i * 4), [.4, 9, 1.5]], [...at(L + 3, i * 4), [10, .4, .3]]); } for (let s = 10; s <= 1500; s += 50) for (const d of [106, 130]) E.push([...at(s, d), [.3, .9, 12]]);
    const em = new THREE.InstancedMesh(new THREE.SphereGeometry(.17, 6, 4).translate(0, .3, 0), new THREE.MeshBasicMaterial({ fog: false }), E.length), col = new THREE.Color(); E.forEach(([x, z, c], i) => { em.setMatrixAt(i, M.makeTranslation(x, 0, z)); em.setColorAt(i, col.setRGB(...c)); if (i % 2 === 0) this.lights.push([x, z, c[0] * .06, c[1] * .06, c[2] * .06]); }); em.computeBoundingSphere(); root.add(em);
    this.G.places.push({ x: GATE[0], z: GATE[1], l: 'F', c: '#9fd0ff', quiet: true, n: 'Paya Lebar Air Base gate' });
  }
  posts(f) { return [[60, 170], [660, 200], [420, 60], [700, 118], [20, 60], [560, 300], [900, 118], [1500, 60], [2500, 60], [3500, 60]].map(q => this.at(...q)).filter(([x, z]) => { const r = Math.hypot(x - f.x, z - f.z); return r > 110 && r < 420; }); } // where guards set out from
  roof(s0, d0, s1, d1, h) { this.C.buildings.push({ rings: [[this.at(s0, d0), this.at(s1, d0), this.at(s1, d1), this.at(s0, d1)]], h, mh: 0 }); } // for whatever flies over, and the maps
  stock() { for (const [s, d] of this.spots) { const [x, z] = this.at(s, d); if (this.jets.some(j => Math.hypot(j.x - x, j.z - z) < 25)) continue; const j = new Jet(this.scene); j.parked = true; j.place(x, z, this.dir - Math.PI / 2); this.jets.push(j); } } // a missing jet is replaced once you're far away
  take(j) { const i = this.jets.indexOf(j); if (i >= 0) this.jets.splice(i, 1); this.near = this.near.filter(o => o !== j); return i >= 0; }
  update(dt) {
    const G = this.G, f = this.api.focus(), F = this.C.air.fence, d = Math.hypot(f.x - this.at(365, 235)[0], f.z - this.at(365, 235)[1]);
    if ((this.t -= dt) < 0) { this.t = 1; if (d > 1100 && d < 3000 && this.jets.length < 3) this.stock(); else if (d < 3000 && !this.jets.length && !this.stocked) this.stock(); this.stocked = this.jets.length > 0 || this.stocked; this.near = d < 700 ? this.jets : []; for (const j of this.jets) j.mesh.visible = d < 2500; }
    const low = !(f.alt > 25), now = low && inside(f.x, f.z, F), gate = Math.hypot(f.x - GATE[0], f.z - GATE[1]);
    if (gate < 60 && !now && !this.warn && low) { this.warn = true; this.hud.feed('Paya Lebar Air Base. Restricted area: going in means five stars.'); } else if (gate > 200) this.warn = false;
    if (now && !this.in && !G.busy && G.heat < 5) this.api.addHeat(5 - G.heat, 'You broke into the air base!'); this.in = now;
    // guards: patrol cars that start inside the base and drive straight at you across the open ground
    for (const c of this.police.list) { c.direct = now && inside(c.car.x, c.car.z, F); c.vmax = c.direct ? 16 : 0; } if (!now || G.busy) return; G.escapeT = 0;
    if ((this.guard = (this.guard ?? 3) - dt) < 0) { this.guard = 7; if (this.police.list.filter(c => c.active && c.direct && !c.tank).length < 3) { const L = this.posts(f); if (L.length) this.api.guard(...L[Math.floor(rand() * L.length)]); } }
  }
}
class Builder2 { // flat-shaded coloured triangles
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, col) { this.p.push(...a, ...b, ...c); this.c.push(...col, ...col, ...col); }
  quad(a, b, c, d, col, flip) { if (flip) { this.tri(a, c, b, col); this.tri(a, d, c, col); } else { this.tri(a, b, c, col); this.tri(a, c, d, col); } }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals(); return g; }
}
