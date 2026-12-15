// Turns OpenStreetMap footprints into building meshes for the facade shader: picks a type for each building, fits whole
// window bays to each wall, and adds roofs, rooftop plant rooms and (made-up) company signs.
import * as THREE from 'three';
import { STYLE as S, facadeMaterial, signTexture } from './facade.js';
import { U, LIGHT, lightUniforms } from './shade.js';

const lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const GLASS = ['#7f9fb0', '#5f8fa0', '#8fb0b8', '#6f98a8', '#9aa8ac', '#4f7f94'].map(lin);
const STONE = ['#cfc8bc', '#d8d4cc', '#e0dcd2', '#b8b4ac', '#c4bcb0', '#ece8e0'].map(lin);
const PASTEL = ['#e8b4b4', '#b8dcc0', '#f0dca0', '#a8cce8', '#f4ead8', '#f0c49c', '#c8e0a8', '#e8e0d0'].map(lin);
const BLOCK = ['#d89a94', '#a8c8a0', '#e0c088', '#8fb4cc', '#d8a878', '#b89cc0', '#c86a5a', '#7fa8a0'].map(lin); // the accent colour of an HDB block
const BAY = { [S.glass]: 3, [S.office]: 4.2, [S.shop]: 4.6, [S.corridor]: 3.7, [S.blank]: 4, [S.condo]: 4.1, [S.mall]: 6, [S.flats]: 3.5, [S.fins]: 1.6 };

const area = r => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const inRing = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [e, f] = r[j]; if ((b > z) !== (f > z) && x < (e - a) * (z - b) / (f - b) + a) c = !c; } return c; };

class Mesher { // indexed quads and triangles in compact vertex formats
  constructor(ox, oz) { this.ox = ox; this.oz = oz; this.p = []; this.n = []; this.c = []; this.w = []; this.i = []; }
  v(x, y, z, n, s, c, st, u, bw, y0, y1) { this.p.push(x - this.ox, y, z - this.oz); this.n.push(n[0] * 127, n[1] * 127, n[2] * 127, s); this.c.push(c[0] * 255, c[1] * 255, c[2] * 255, st); this.w.push(u, bw, y0, y1); return this.p.length / 3 - 1; }
  wall(p, q, y0, y1, s, c, st, u0, wantBay) { // outward normal is to the right of p -> q
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < .05) return;
    const n = [(q[1] - p[1]) / len, 0, -(q[0] - p[0]) / len], k = Math.max(1, Math.round(len / wantBay)), bw = len / k;
    const a = this.v(p[0], y0, p[1], n, s, c, st, u0, bw, y0, y1), b = this.v(q[0], y0, q[1], n, s, c, st, u0 + k, bw, y0, y1), d = this.v(q[0], y1, q[1], n, s, c, st, u0 + k, bw, y0, y1), e = this.v(p[0], y1, p[1], n, s, c, st, u0, bw, y0, y1);
    this.i.push(a, d, b, a, e, d);
  }
  box(cx, cz, dx, dz, l, w, y0, y1, s, c) { // a rooftop box aligned with (dx, dz)
    const P = [[l, w], [l, -w], [-l, -w], [-l, w]].map(([a, b]) => [cx + dx * a - dz * b, cz + dz * a + dx * b]); if (area(P) < 0) P.reverse();
    for (let k = 0; k < 4; k++) this.wall(P[k], P[(k + 1) % 4], y0, y1, s, c, S.blank, k * 3, 4);
    const t = P.map(q => this.v(q[0], y1, q[1], [0, 1, 0], s, c, S.roof, 0, 1, y1, y1 + 9)); this.i.push(t[0], t[2], t[1], t[0], t[3], t[2]);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), drop = function () { this.array = null; };
    const put = (name, arr, size, norm) => g.setAttribute(name, new THREE.BufferAttribute(arr, size, norm).onUpload(drop));
    put('position', new Float32Array(this.p), 3); put('aN', new Int8Array(this.n), 4, true); put('aC', new Uint8Array(this.c), 4, true); put('aW', new Float32Array(this.w), 4);
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.i), 1).onUpload(drop)); g.computeBoundingSphere(); return g;
  }
}

// the flower-shaped museum on the bay: ten white fingers of different heights, floodlit from its pond
function lotus(x, z) {
  const P = [], I = [], col = [], H = [56, 48, 38, 30, 24, 22, 25, 32, 41, 51], A = 9, B = 8;
  H.forEach((h, k) => {
    const a0 = k / 10 * Math.PI * 2 + 2.5, R = 24 + h * .34, o = P.length / 3;
    for (let i = 0; i <= A; i++) { const t = i / A, r = 4 + (R - 4) * Math.sin(t * 1.45), y = 7 + (h - 7) * (1 - Math.cos(t * 1.5)) / .93, w = (3.2 + 10.6 * Math.pow(t, .75)) * (.82 + h * .006), dp = 1.4 + 3.6 * t; // up the finger
      for (let j = 0; j <= B; j++) { const b = j / B * Math.PI * 2, s = Math.sin(b) * w * .78, d = Math.cos(b) * dp * (Math.cos(b) > 0 ? .55 : 1); // round it: flat inside, bellied outside
        P.push(Math.cos(a0) * (r - d) - Math.sin(a0) * s, y + d * .55, Math.sin(a0) * (r - d) + Math.cos(a0) * s); const e = .10 + .62 * Math.exp(-(y - 7) / 17) + .08 * Math.max(0, -Math.cos(b)); col.push(e, e * .93, e * .82); } }
    for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = o + i * (B + 1) + j, b = a + B + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
    const c = P.length / 3, e = o + A * (B + 1); let sx = 0, sy = 0, sz = 0; for (let j = 0; j < B; j++) { sx += P[(e + j) * 3]; sy += P[(e + j) * 3 + 1]; sz += P[(e + j) * 3 + 2]; }
    P.push(sx / B, sy / B, sz / B); col.push(.05, .07, .09); for (let j = 0; j < B; j++) I.push(c, e + j, e + j + 1); // a skylight at the tip
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(I); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexColors: true, uniforms: lightUniforms(),
    vertexShader: 'varying vec3 vWP, vN, vC2; void main() { vec4 w = modelMatrix * vec4(position, 1.); vWP = w.xyz; vN = normal; vC2 = color; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vWP, vN, vC2; ${LIGHT} void main() { vec3 V = cameraPosition - vWP; float d = length(V); vec3 N = normalize(vN); if (dot(N, V) < 0.) N = -N; vec3 c = vec3(.62) * mix(uSkyB, uSkyA, N.y * .5 + .5) * .9 + vC2 * vec3(1.06, 1., .88) * (.95 + .7 * max(0., -N.y * .6 + .4)); gl_FragColor = vec4(fogged(c, d, vWP.y), 1.); }` }));
  m.position.set(x, 0, z); return m;
}

export function buildBlocks(C, root, byChunk, rand) {
  const pick = l => l[Math.floor(rand() * l.length)], near = (x, z, lat, lon, r) => { const [a, b] = C.toXZ(lat, lon); return Math.hypot(x - a, z - b) < r; };
  const town = (x, z) => near(x, z, 1.2815, 103.8510, 1500) || near(x, z, 1.3040, 103.8335, 950) || near(x, z, 1.2955, 103.8575, 850);
  const hdbLine = C.toXZ(1.3095, 103.8705), mat = facadeMaterial(), beacons = [], signs = [], spill = [], CH = 400;
  const [mx, mz] = C.toXZ(1.2863, 103.8593), atMuseum = b => Math.hypot(b.rings[0][0][0] - mx, b.rings[0][0][1] - mz) < 42 && b.h < 40; // drawn as a flower below, not from its footprints
  const list = C.buildings.filter(b => b.rings[0].length >= 3 && !atMuseum(b)); root.add(lotus(mx, mz));
  let chunks = 0;
  for (const group of byChunk(list, b => b.rings[0][0], CH)) {
    const ox = (Math.floor(group[0].rings[0][0][0] / CH) + .5) * CH, oz = (Math.floor(group[0].rings[0][0][1] / CH) + .5) * CH, M = new Mesher(ox, oz); chunks++;
    for (const b of group) {
      const outer = b.rings[0], foot = Math.abs(area(outer)), top = b.h, bot = b.mh; let s = 1 + Math.floor(rand() * 126);
      let cx = 0, cz = 0, L = 0, dir = [1, 0]; for (const [x, z] of outer) { cx += x; cz += z; } cx /= outer.length; cz /= outer.length;
      for (let i = 0; i < outer.length; i++) { const p = outer[i], q = outer[(i + 1) % outer.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > L) { L = l; dir = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; } }
      if (near(cx, cz, 1.2838, 103.8600, 330) && bot < 20) s = 127; // the bayfront hotel and its arcade are lit from end to end
      const cbd = town(cx, cz), north = cz < hdbLine[1] || cx > hdbLine[0];
      let st;
      if (top - bot < 4 || (bot > 2.5 && top - bot < 12)) st = S.blank;
      else if (top >= 60 && cbd) st = b.c || rand() < .62 ? S.glass : S.fins;
      else if (top < 18) st = foot > 900 ? (rand() < .6 ? S.mall : S.office) : S.shop;
      else if (cbd) st = rand() < .5 ? S.office : rand() < .6 ? S.fins : S.glass;
      else if (north) st = foot < 420 && rand() < .6 ? S.condo : S.corridor;
      else st = rand() < .75 ? S.condo : S.office;
      const hdb = st === S.corridor, col = hdb ? pick(BLOCK) : b.c ? lin(b.c) : s === 127 ? [.16, .15, .14] : pick(st === S.glass ? GLASS : st === S.shop ? PASTEL : STONE), flip = rand() < .5 ? 1 : -1;
      const rings = b.rings.map((r, i) => (i === 0) === (area(r) > 0) ? r : r.slice().reverse());
      let u = Math.floor(rand() * 400);
      for (const r of rings) for (let i = 0; i < r.length; i++) {
        const p = r[i], q = r[(i + 1) % r.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < .05) continue;
        let w = st;
        if (hdb) { const nx = (q[1] - p[1]) / len, nz = -(q[0] - p[0]) / len; w = len < 5 ? S.blank : (nx * .8 + nz * .6) * flip > 0 ? (len > 16 ? S.corridor : S.flats) : len < 13 ? S.blank : S.flats; }
        else if (len < BAY[st] * .5 && st !== S.glass) w = S.blank;
        if (bot < 2.6 && w !== S.blank) { // lit void decks, shops and lobbies spill light onto the ground outside
          const n = Math.floor(len / 22 + rand()), k = hdb ? .50 : st === S.shop || st === S.mall ? .42 : st === S.condo ? .22 : .34;
          for (let j = 0; j < n; j++) { const t = (j + .5) / n; spill.push([p[0] + (q[0] - p[0]) * t + (q[1] - p[1]) / len * 2.5, p[1] + (q[1] - p[1]) * t - (q[0] - p[0]) / len * 2.5, k, k * .72, k * .40]); }
        }
        M.wall(p, q, bot, top, s, col, w, u, BAY[w]); u += Math.max(1, Math.round(len / BAY[w]));
      }
      const contour = rings[0].map(([x, z]) => new THREE.Vector2(x, z)), holes = rings.slice(1).map(r => r.map(([x, z]) => new THREE.Vector2(x, z)));
      let faces; try { faces = THREE.ShapeUtils.triangulateShape(contour, holes); } catch { faces = []; }
      const all = [...contour, ...holes.flat()], rc = st === S.glass ? [.25, .27, .29] : [col[0] * .4 + .25, col[1] * .4 + .25, col[2] * .4 + .25];
      const lid = (y, up) => { const at = all.map(q => M.v(q.x, y, q.y, [0, up ? 1 : -1, 0], s, rc, S.roof, 0, 1, y, y + 9));
        for (const [i, j, k] of faces) { const A = all[i], B = all[j], D = all[k], cr = (B.x - A.x) * (D.y - A.y) - (B.y - A.y) * (D.x - A.x), f = (cr > 0) === up; M.i.push(at[i], at[f ? k : j], at[f ? j : k]); } };
      lid(top, true); if (bot > .5) lid(bot, false);
      // lift motor rooms, tanks and plant on the roof break up the skyline
      if (top >= 20 && foot > 260 && bot < 2.6 && inRing(cx, cz, outer)) {
        const spread = Math.min(L * .32, 40);
        if (hdb && L > 45) for (const k of [-1, 1]) { const x = cx + dir[0] * spread * k, z = cz + dir[1] * spread * k; if (inRing(x, z, outer)) M.box(x, z, dir[0], dir[1], 3.4, 2.4, top, top + 3.4 + rand() * 1.5, s, STONE[0]); }
        else M.box(cx, cz, dir[0], dir[1], Math.min(L * .22, 9), Math.min(foot / L * .22, 6), top, top + 3 + rand() * 4, s, STONE[3]);
      }
      if (top >= 110 && bot < 3) beacons.push([cx, top + 6, cz]);
      if (top >= 85 && bot < 2.6 && cbd && L > 14 && rand() < .62) for (let i = 0, n = 0, k = Math.floor(rand() * 8); i < rings[0].length && n < 2; i++) {
        const p = rings[0][i], q = rings[0][(i + 1) % rings[0].length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < L * .8) continue; n++;
        const w = Math.min(l * .62, 24), nx = (q[1] - p[1]) / l, nz = -(q[0] - p[0]) / l; signs.push([(p[0] + q[0]) / 2 + nx * .5, top - 4 - w * .125, (p[1] + q[1]) / 2 + nz * .5, (q[0] - p[0]) / l, (q[1] - p[1]) / l, w, k]);
      }
    }
    const mesh = new THREE.Mesh(M.geometry(), mat); mesh.position.set(ox, 0, oz); root.add(mesh);
  }

  // signs: one mesh, additive, so only the lettering shows
  if (signs.length) {
    const P = [], UV = [], I = [];
    for (const [x, y, z, dx, dz, w, k] of signs) { const h = w / 4, o = P.length / 3, u0 = (k % 2) / 2, v0 = 1 - Math.floor(k / 2) / 4;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(x + dx * a * w / 2, y + b * h / 2, z + dz * a * w / 2); UV.push(u0 + (a < 0 ? .5 : 0), v0 - (b < 0 ? .25 : 0)); } I.push(o, o + 2, o + 1, o, o + 3, o + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I);
    root.add(new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: lightUniforms({ map: { value: signTexture() } }),
      vertexShader: 'varying vec2 vU; varying vec3 vWP; void main() { vU = uv; vWP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vU; varying vec3 vWP; uniform sampler2D map; ${LIGHT} void main() { float f = exp(-pow(length(cameraPosition - vWP) * uFogD, 1.35)); gl_FragColor = vec4(texture2D(map, vU).rgb * 4.2 * f, 1.); }` })));
  }
  // red aviation lights on the tall towers
  const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(8, .4, .3), fog: false }), bm = new THREE.InstancedMesh(new THREE.SphereGeometry(.9, 8, 6), beaconMat, Math.max(1, beacons.length)), T = new THREE.Matrix4();
  beacons.forEach((p, i) => bm.setMatrixAt(i, T.makeTranslation(...p))); bm.count = beacons.length; root.add(bm);
  return { beaconMat, spill, chunks, beacons: beacons.length, signs: signs.length };
}
