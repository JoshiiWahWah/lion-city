// Turns OpenStreetMap footprints into building meshes for the facade shader: picks a type for each building, fits whole
// window bays to each wall, and adds roofs, rooftop plant rooms and (made-up) company signs.
import * as THREE from 'three';
import { STYLE as S, facadeMaterial, signTexture } from './facade.js';
import { U, LIGHT, lightUniforms } from './shade.js';
import { KINDS } from './goods.js';

const lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const GLASS = ['#7f9fb0', '#5f8fa0', '#8fb0b8', '#6f98a8', '#9aa8ac', '#4f7f94'].map(lin);
const STONE = ['#cfc8bc', '#d8d4cc', '#e0dcd2', '#b8b4ac', '#c4bcb0', '#ece8e0'].map(lin);
const PASTEL = ['#e8b4b4', '#b8dcc0', '#f0dca0', '#a8cce8', '#f4ead8', '#f0c49c', '#c8e0a8', '#e8e0d0'].map(lin);
const BLOCK = ['#d89a94', '#a8c8a0', '#e0c088', '#8fb4cc', '#d8a878', '#b89cc0', '#c86a5a', '#7fa8a0'].map(lin); // the accent colour of an HDB block
const BAY = { [S.glass]: 3, [S.office]: 4.2, [S.shop]: 4.6, [S.corridor]: 3.7, [S.blank]: 4, [S.condo]: 4.1, [S.mall]: 5, [S.flats]: 3.5, [S.fins]: 1.6 };

const area = r => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const inRing = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [e, f] = r[j]; if ((b > z) !== (f > z) && x < (e - a) * (z - b) / (f - b) + a) c = !c; } return c; };

class Mesher { // indexed quads and triangles in compact vertex formats
  constructor(ox, oz) { this.ox = ox; this.oz = oz; this.p = []; this.n = []; this.c = []; this.w = []; this.i = []; }
  v(x, y, z, n, s, c, st, u, bw, y0, y1) { this.p.push(x - this.ox, y, z - this.oz); this.n.push(n[0] * 127, n[1] * 127, n[2] * 127, s); this.c.push(c[0] * 255, c[1] * 255, c[2] * 255, st); this.w.push(u, bw, y0, y1); return this.p.length / 3 - 1; }
  wall(p, q, y0, y1, s, c, st, u0, wantBay, from = y0) { // outward normal is to the right of p -> q; from: leave out what's below this height
    if (from >= y1 - .01) return;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < .05) return;
    const n = [(q[1] - p[1]) / len, 0, -(q[0] - p[0]) / len], k = Math.max(1, Math.round(len / wantBay)), bw = len / k;
    const a = this.v(p[0], from, p[1], n, s, c, st, u0, bw, y0, y1), b = this.v(q[0], from, q[1], n, s, c, st, u0 + k, bw, y0, y1), d = this.v(q[0], y1, q[1], n, s, c, st, u0 + k, bw, y0, y1), e = this.v(p[0], y1, p[1], n, s, c, st, u0, bw, y0, y1);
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

// ------------------------------------------------------------------ where the shops are, and what each one sells
const SALT = 21, DEEP = 4.4, STREETS = [ // the shopping streets, how far each spreads, and what they're known for
  [1.3125, 103.8800, 1100, 'kopi kopi fruit fruit fruit hardware mart barber laundry tea phone kopi'], [1.2825, 103.8445, 600, 'gold gold kopi kopi pharmacy tea fruit clothes bakery cafe mart'], [1.3035, 103.8335, 950, 'clothes clothes clothes phone gold bakery cafe tea books pharmacy cafe'],
  [1.3010, 103.8575, 650, 'clothes books tea cafe phone kopi bakery florist mart barber'], [1.3070, 103.8520, 650, 'gold gold florist florist mart kopi clothes fruit hardware pharmacy phone'], [1.3325, 103.8480, 600, 'kopi mart barber bakery laundry pharmacy hardware fruit tea phone clothes'], [1.2770, 103.8440, 450, 'cafe cafe barber tea kopi bakery clothes books'],
  [1.2885, 103.8475, 500, 'cafe cafe kopi tea bakery mart'], [1.2830, 103.8598, 700, 'clothes cafe gold phone bakery tea pharmacy books'], [1.2850, 103.8320, 350, 'bakery cafe books kopi florist barber mart']].map(([a, b, r, k]) => [a, b, r, k.split(' ')]);
const ANY = 'kopi kopi mart mart bakery tea clothes hardware barber laundry pharmacy fruit florist cafe phone books'.split(' '), INDOOR = 'mart bakery tea phone clothes books pharmacy florist gold cafe barber laundry';
const hash = (x, z, s) => { const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); };
function shopFinder(C) {
  const areas = STREETS.map(([a, b, r, k]) => [...C.toXZ(a, b), r, k]);
  // which bays of a building's outer walls are shops: they face a street, nothing stands in front, and there's room behind for the shop
  return (rings, st, top, col) => {
    const R = rings[0], [x0, z0] = R[0], area = areas.find(a => Math.hypot(a[0] - x0, a[1] - z0) < a[2]), mall = st === S.mall, open = new Map(), shops = [], taken = [], want = BAY[st]; if (!area && !mall && hash(x0, z0, 1) > .72) return { open, shops };
    const walls = R.map((p, i) => { const q = R[(i + 1) % R.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]), k = Math.max(1, Math.round(len / want)), bw = len / k; if (len < 3.4 || bw < 3.4 || bw > 6.3) return null; const dx = (q[0] - p[0]) / len, dz = (q[1] - p[1]) / len, nx = dz, nz = -dx, mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2; let road = null;
      for (const d of [4, 9, 14]) { road = C.roadAt(mx + nx * d, mz + nz * d, 3); if (road) break; } const cls = road ? C.edges[road.e].k : 9; if (area ? cls > 6 && hash(mx, mz, 2) > (mall ? .8 : .35) : cls > 4 && !(mall && cls < 7)) return null; return { i, p, dx, dz, nx, nz, k, bw, rank: cls * 100 - len }; }).filter(Boolean).sort((a, b) => a.rank - b.rank);
    for (const w of walls) { let last = -1; for (let j = 0; j < w.k; j++) { const cx = w.p[0] + w.dx * (j + .5) * w.bw, cz = w.p[1] + w.dz * (j + .5) * w.bw; if ([1.2, 3].some(d => C.inBuilding(cx + w.nx * d, cz + w.nz * d))) continue;
      const h = w.bw / 2 - .05, box = [[-h, -.1], [h, -.1], [h, -DEEP], [-h, -DEEP]].map(([a, b]) => [cx + w.dx * a + w.nx * b, cz + w.dz * a + w.nz * b]); if (![2, 3].every(n => inRing(...box[n], R)) || rings.slice(1).some(H => box.some(q => inRing(...q, H)) || H.some(q => inRing(...q, box)))) continue;
      const apart = (A, B) => { for (const P of [A, B]) for (let e = 0; e < 2; e++) { const ex = P[e + 1][0] - P[e][0], ez = P[e + 1][1] - P[e][1], a = A.map(q => q[0] * ex + q[1] * ez), b = B.map(q => q[0] * ex + q[1] * ez), t = .06 * Math.hypot(ex, ez); if (Math.max(...a) < Math.min(...b) + t || Math.max(...b) < Math.min(...a) + t) return true; } return false; }; if (taken.some(t => !apart(t, box))) continue;
      taken.push(box); (open.get(w.i) || open.set(w.i, new Set()).get(w.i)).add(j); let stock = area ? area[3] : ANY; if (mall) stock = stock.filter(k => INDOOR.includes(k)); let kind = 14; if (hash(cx, cz, 3) > (mall ? .06 : .15)) for (let t = 0; t < 4 && (kind === 14 || kind === last); t++) kind = KINDS.indexOf(stock[Math.floor(hash(cx, cz, 4 + t) * stock.length)]); last = kind;
      shops.push([cx, cz, w.nx, w.nz, w.bw, Math.min(mall ? 4.8 : 4, top), kind, kind * 4 + Math.floor(hash(cx, cz, 9) * 4), ...col, .05 + .95 * hash(cx, cz, 10)]); } }
    return { open, shops };
  };
}

export function buildBlocks(C, root, byChunk) {
  let seed = 1; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647; // starts afresh at every building, so changing one never changes the rest
  const findShops = shopFinder(C), shops = [];
  const pick = l => l[Math.floor(rand() * l.length)], near = (x, z, lat, lon, r) => { const [a, b] = C.toXZ(lat, lon); return Math.hypot(x - a, z - b) < r; };
  const town = (x, z) => near(x, z, 1.2815, 103.8510, 1500) || near(x, z, 1.3040, 103.8335, 950) || near(x, z, 1.2955, 103.8575, 850);
  const hdbLine = C.toXZ(1.3095, 103.8705), mat = facadeMaterial(), beacons = [], signs = [], spill = [], CH = 400;
  const [mx, mz] = C.toXZ(1.2863, 103.8593), atMuseum = b => Math.hypot(b.rings[0][0][0] - mx, b.rings[0][0][1] - mz) < 42 && b.h < 40; // drawn as a flower below, not from its footprints
  const list = C.buildings.filter(b => b.rings[0].length >= 3 && !atMuseum(b)); root.add(lotus(mx, mz));
  let chunks = 0;
  for (const group of byChunk(list, b => b.rings[0][0], CH)) {
    const ox = (Math.floor(group[0].rings[0][0][0] / CH) + .5) * CH, oz = (Math.floor(group[0].rings[0][0][1] / CH) + .5) * CH, M = new Mesher(ox, oz); chunks++;
    for (const b of group) {
      seed = 1 + Math.floor(hash(...b.rings[0][0], SALT) * 2147483640); const outer = b.rings[0], foot = Math.abs(area(outer)), top = b.h, bot = b.mh; let s = 1 + Math.floor(rand() * 126);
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
      let u = Math.floor(rand() * 400); const found = (st === S.shop || st === S.mall) && bot < .3 ? findShops(rings, st, top, col) : null; if (found) shops.push(...found.shops);
      for (const r of rings) for (let i = 0; i < r.length; i++) {
        const p = r[i], q = r[(i + 1) % r.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < .05) continue;
        let w = st;
        if (hdb) { const nx = (q[1] - p[1]) / len, nz = -(q[0] - p[0]) / len; w = len < 5 ? S.blank : (nx * .8 + nz * .6) * flip > 0 ? (len > 16 ? S.corridor : S.flats) : len < 13 ? S.blank : S.flats; }
        else if (len < BAY[st] * .5 && st !== S.glass) w = S.blank;
        if (bot < 2.6 && w !== S.blank) { // lit void decks, shops and lobbies spill light onto the ground outside
          const n = Math.floor(len / 22 + rand()), k = hdb ? .50 : st === S.shop || st === S.mall ? .42 : st === S.condo ? .22 : .34;
          for (let j = 0; j < n; j++) { const t = (j + .5) / n; spill.push([p[0] + (q[0] - p[0]) * t + (q[1] - p[1]) / len * 2.5, p[1] + (q[1] - p[1]) * t - (q[0] - p[0]) / len * 2.5, k, k * .72, k * .40]); }
        }
        const open = found && r === rings[0] && found.open.get(i);
        if (open) { // shops have a front of their own (shops.js); the wall carries on above and either side
          const k = Math.max(1, Math.round(len / BAY[w])), at = j => [p[0] + (q[0] - p[0]) * j / k, p[1] + (q[1] - p[1]) * j / k], gH = Math.min(w === S.mall ? 4.8 : 4, top); for (let j = 0, e; j < k; j = e) { const o = open.has(j); for (e = j + 1; e < k && open.has(e) === o; e++); M.wall(at(j), at(e), bot, top, s, col, w, u + j, len / k, o ? gH : bot); }
        } else M.wall(p, q, bot, top, s, col, w, u, BAY[w]);
        u += Math.max(1, Math.round(len / BAY[w]));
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
  return { shops, beaconMat, spill, chunks, beacons: beacons.length, signs: signs.length };
}
