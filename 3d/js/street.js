// What stands along the streets, at its real place on the map (data/street.json): traffic lights that the traffic obeys,
// crossings, bus stops, road names, benches, playgrounds, road-pricing gantries, and the open-air car parks with cars in them.
// Each kind is drawn from a small pool of copies that moves with the camera, so the whole city costs a few draw calls.
import * as THREE from 'three';
import { Builder, ribbon, dashes, edgePose, segDist } from './city.js';
import { Car, paint, merge } from './car.js';
import { makeCarMesh, fleetParts } from './carbody.js';
import { wetMaterial, lit, lightUniforms, LIGHT, NOMIRROR } from './shade.js';

const CH = 240, HALF = 3, DEEP = 5, WIDE = 2.5; // size of a piece of car park ground; half a lane, a stall's depth and width
const WHITE = [.92, .92, .88], YELLOW = [.95, .66, .08];
const hash = (x, z, s = 0) => { const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); };
const key = (ix, iz) => ix * 100003 + iz, put = (m, k, v) => (m.get(k) || m.set(k, []).get(k)).push(v);
const drives = e => e.k <= 5; // streets proper: not service lanes or slip roads

// ------------------------------------------------------------------ traffic lights
// 0 green, 1 amber, 2 red. g: which half of a junction's 40-second cycle (0 or 1), or 2 for a crossing in the middle of a street
export const phase = (s, t) => { let u = (t + s.off) % 40; if (s.g < 2) { u = (u + s.g * 20) % 40; return u < 15 ? 0 : u < 18 ? 1 : 2; } return u < 26 ? 0 : u < 29 ? 1 : 2; };
const PHASE = 'float lightNow(vec2 s) { float u = mod(uTime + s.x, 40.); if (s.y < 1.5) { u = mod(u + s.y * 20., 40.); return u < 15. ? 0. : u < 18. ? 1. : 2.; } return u < 26. ? 0. : u < 29. ? 1. : 2.; }';
// C.signals: street and direction -> { off, g, s: how far along you stop }. Returns the posts to draw.
function signals(C, flat) {
  const N = C.nodes, grid = new Map(), on = new Set(), alone = [], posts = []; C.signals = new Map();
  N.forEach(([x, z], i) => { if (C.und[i].filter(o => drives(C.edges[o.e])).length > 2) put(grid, key(Math.floor(x / 40), Math.floor(z / 40)), i); });
  for (let q = 0; q < flat.length; q += 2) { const x = flat[q] / 10, z = flat[q + 1] / 10, ix = Math.floor(x / 40), iz = Math.floor(z / 40); let any = false;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const n of grid.get(key(ix + i, iz + j)) || []) if (Math.hypot(N[n][0] - x, N[n][1] - z) < 24) { on.add(n); any = true; }
    if (!any) alone.push([x, z]); }
  const up = new Map([...on].map(i => [i, i])), find = i => { while (up.get(i) !== i) i = up.get(i); return i; }, end = (e, d) => d > 0 ? e.a : e.b; // the corners of one junction are joined by short links
  for (const i of on) for (const { e, d } of C.und[i]) { const E = C.edges[e], j = end(E, -d); if (on.has(j) && E.len < 42) up.set(find(i), find(j)); }
  const J = new Map();
  for (const i of on) for (const { e, d } of C.und[i]) { const E = C.edges[e], from = end(E, -d); if (!drives(E) || (E.o && d > 0) || (on.has(from) && find(from) === find(i))) continue; put(J, find(i), { ei: e, dir: -d, a: edgePose(C, e, E.len, -d, 0).a, w: E.w }); } // the streets that come in
  const post = (ei, dir, s, sig) => { const E = C.edges[ei], big = E.w >= (E.o ? 9 : 12); for (const side of big && E.o ? [1, -1] : [1]) for (const out of [.75, 1.7]) { const p = edgePose(C, ei, s + 1.3, dir, side * (E.w / 2 + out)); if (C.roadAt(p.x, p.z, .25) || C.inBuilding(p.x, p.z)) continue; posts.push({ x: p.x, z: p.z, a: p.a, y: .05, sig: [sig.off, sig.g], arm: big && side > 0 }); break; } };
  for (const [n, list] of J) {
    let cx = 0, cz = 0; for (const q of list) { cx += Math.cos(2 * q.a) * q.w; cz += Math.sin(2 * q.a) * q.w; } const axis = Math.atan2(cz, cx) / 2, off = Math.floor(hash(...N[n]) * 40);
    for (const q of list) { const L = C.edges[q.ei].len, sig = { off, g: Math.abs(Math.cos(q.a - axis)) > .72 ? 0 : 1, s: L > 18 ? L - 8 : Math.max(1, L * .45) }; C.signals.set(q.ei * 2 + (q.dir > 0 ? 0 : 1), sig); if (L > 13) post(q.ei, q.dir, sig.s, sig); }
  }
  for (const [x, z] of alone) { const r = C.roadAt(x, z, 3), E = r && C.edges[r.e]; if (!r || !drives(E) || E.len < 24) continue; const s = E.cum[r.seg] + r.t * (E.cum[r.seg + 1] - E.cum[r.seg]), off = Math.floor(hash(x, z) * 40);
    for (const dir of E.o ? [1] : [1, -1]) { const k = r.e * 2 + (dir > 0 ? 0 : 1), at = (dir > 0 ? s : E.len - s) - 4.5; if (C.signals.has(k) || at < 6) continue; const sig = { off, g: 2, s: at, mid: true }; C.signals.set(k, sig); post(r.e, dir, at, sig); } }
  return posts;
}

// ------------------------------------------------------------------ shapes (metres; +x along the street unless it says otherwise)
const solid = (g, c) => paint(g.index ? g.toNonIndexed() : g, c), box = (w, h, d, x, y, z, c) => solid(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const rod = (r, h, x, z, c, y = 0, n = 8) => solid(new THREE.CylinderGeometry(r, r, h, n).translate(x, y + h / 2, z), c);
const DARK = [.022, .024, .027], POLE = [.115, .125, .135], STEEL = [.22, .23, .24], GREEN = [.012, .11, .055];
const HEADS = { post: [[3.0, 0]], mast: [[3.0, 0], [5.75, 5.0]] }; // height, and how far out over the lanes (to the right of the traffic it faces)
const lightPole = k => merge([rod(.075, k === 'mast' ? 6.1 : 3.55, 0, 0, POLE), rod(.15, .5, 0, 0, [.35, .27, .03]), ...(k === 'mast' ? [solid(new THREE.CylinderGeometry(.05, .07, 5.2, 7).rotateX(Math.PI / 2).translate(0, 6.0, 2.6), POLE)] : []),
  ...HEADS[k].flatMap(([y, z]) => [box(.05, 1.28, .62, -.13, y, z, [.012, .012, .013]), box(.24, .98, .32, -.24, y, z, DARK), ...[.31, 0, -.31].map(o => box(.20, .025, .27, -.44, y + o + .135, z, DARK))]), box(.13, .62, .27, .16, 2.55, .12, DARK)]);
const lightLamps = k => { const P = [], id = []; const disc = (r, x, y, z, i, back) => { const g = new THREE.CircleGeometry(r, 14).rotateY(back ? Math.PI / 2 : -Math.PI / 2).translate(x, y, z).toNonIndexed(), a = g.attributes.position.array; for (let j = 0; j < a.length; j += 3) { P.push(a[j], a[j + 1], a[j + 2]); id.push(i); } };
  for (const [y, z] of HEADS[k]) [.31, 0, -.31].forEach((o, i) => disc(.125, -.365, y + o, z, i)); disc(.085, .23, 2.70, .12, 3, true); disc(.085, .23, 2.42, .12, 4, true); // the red and green man, for people crossing the other way
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('id', new THREE.Float32BufferAttribute(id, 1)); return g; };
const shelter = () => merge([box(6.4, .10, 2.0, 0, 2.66, .05, [.10, .115, .12]), box(6.4, .22, .05, 0, 2.60, 1.05, [.45, .06, .05]), ...[-2.95, -1, 1, 2.95].map(x => rod(.05, 2.65, x, -.72, STEEL)), box(5.9, .05, .05, 0, 1.05, -.72, STEEL), box(3.3, .06, .40, -.9, .47, -.42, [.26, .16, .08]), ...[-2.2, .4].map(x => box(.06, .45, .32, x, .23, -.42, STEEL)),
  box(.20, 2.02, 1.32, 2.72, 1.19, .08, DARK), rod(.04, 2.95, -4.0, 1.0, STEEL), box(.05, .74, .54, -4.0, 2.62, 1.0, [.02, .07, .30]), box(.012, .30, .40, -4.034, 2.66, 1.0, [.7, .7, .68]), box(.012, .10, .32, -4.042, 2.72, 1.0, [.02, .07, .30]), box(.012, .30, .40, -3.966, 2.66, 1.0, [.7, .7, .68]), box(.012, .10, .32, -3.958, 2.72, 1.0, [.02, .07, .30]), // the stop's pole: a little bus on blue
  solid(new THREE.CylinderGeometry(.24, .20, .80, 12).translate(-3.35, .42, -.45), GREEN)]);
const bench = () => merge([...[-.17, 0, .17].map(z => box(1.7, .035, .13, 0, .46, z, [.21, .13, .07])), ...[0, 1].map(i => box(1.7, .11, .03, 0, .64 + i * .15, -.27, [.21, .13, .07])), ...[-.65, .65].flatMap(x => [box(.05, .46, .42, x, .23, -.02, DARK), box(.05, .5, .04, x, .66, -.29, DARK)]), solid(new THREE.CylinderGeometry(.21, .18, .74, 12).translate(1.45, .38, 0), GREEN), solid(new THREE.CylinderGeometry(.22, .22, .05, 12).translate(1.45, .77, 0), DARK)]);
const nameboard = () => merge([rod(.035, 2.5, -1.05, 0, POLE), rod(.035, 2.5, 1.05, 0, POLE), box(2.76, .40, .08, 0, 2.52, 0, [.10, .11, .11])]);
const playground = () => { const R = [.62, .06, .05], Y = [.75, .42, .03], B = [.03, .16, .50], T = [.02, .32, .27]; return merge([solid(new THREE.CylinderGeometry(6.5, 6.5, .06, 28).translate(1.2, .09, 0), [.20, .055, .035]), ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => rod(.07, 3.3, x, z, B)), box(2.1, .12, 2.1, 0, 1.45, 0, Y), solid(new THREE.ConeGeometry(1.9, 1.1, 4).rotateY(Math.PI / 4).translate(0, 3.8, 0), R),
  ...[-1, 1].map(z => box(2.0, .5, .05, 0, 1.85, z, T)), solid(new THREE.BoxGeometry(3.3, .07, .75).rotateZ(-.47).translate(2.45, .78, 0), Y), ...[-.4, .4].map(z => solid(new THREE.BoxGeometry(3.3, .24, .05).rotateZ(-.47).translate(2.45, .92, z), R)), ...[0, 1, 2, 3].map(i => box(.32, .08, .9, -1.25 - i * .26, 1.2 - i * .33, 0, T)),
  ...[-1.6, 1.6].flatMap(x => [solid(new THREE.CylinderGeometry(.06, .06, 2.7, 7).rotateX(.28).translate(x + 3.5, 1.28, -4.1), B), solid(new THREE.CylinderGeometry(.06, .06, 2.7, 7).rotateX(-.28).translate(x + 3.5, 1.28, -3.3), B)]), solid(new THREE.CylinderGeometry(.06, .06, 3.4, 7).rotateZ(Math.PI / 2).translate(3.5, 2.55, -3.7), B), ...[-.8, .8].flatMap(x => [box(.5, .04, .24, 3.5 + x, .62, -3.7, DARK), box(.02, 1.9, .02, 3.28 + x, 1.57, -3.7, STEEL), box(.02, 1.9, .02, 3.72 + x, 1.57, -3.7, STEEL)])]); };

// posters in the shelters: the game's own shops and people
function posters() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 384; const g = c.getContext('2d'); g.textAlign = 'center';
  [['#c8321e', '#ffe9c4', 'KOPI', 'UNCLE', 'Shiok since 1965', '☕'], ['#0f8f7c', '#fff6df', "AH MA'S", 'KUEH', 'Toa Payoh, every day', '🍡'], ['#2a2fb0', '#e8ecff', 'LIFT', 'LAH', 'Your ride, lah.', '🚕'], ['#e08a12', '#2b1405', 'DURIAN', 'KING', 'Smell it from here', '👑']].forEach(([bg, ink, a, b, s, e], i) => {
    const x = i * 256; g.fillStyle = bg; g.fillRect(x, 0, 256, 384); g.fillStyle = 'rgba(255,255,255,.13)'; g.beginPath(); g.arc(x + 128, 246, 108, 0, 7); g.fill(); g.fillStyle = ink; g.font = '800 62px Anton, Impact, sans-serif'; g.fillText(a, x + 128, 72, 236); g.fillText(b, x + 128, 138, 236); g.font = '110px sans-serif'; g.fillText(e, x + 128, 288); g.font = '700 23px Figtree, sans-serif'; g.fillText(s, x + 128, 356, 236); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const VERT = (extra, set) => `${extra} varying vec3 vWP; void main() { vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vWP = w.xyz; ${set} gl_Position = projectionMatrix * viewMatrix * w; }`;
const glow = (uniforms, extra, set, frag) => new THREE.ShaderMaterial({ uniforms: lightUniforms(uniforms), side: THREE.DoubleSide, vertexShader: VERT(extra, set), fragmentShader: `varying vec3 vWP; ${extra.replace(/attribute[^;]*;/g, '')} ${LIGHT} ${frag.replace("void main() {", "void main() { if (inTheWay(vWP)) discard;")}` });

// road names, drawn onto one shared picture as they come near
class Names {
  constructor() { this.c = document.createElement('canvas'); this.c.width = this.c.height = 1024; this.t = new THREE.CanvasTexture(this.c); this.t.colorSpace = THREE.SRGBColorSpace; this.t.anisotropy = 4; this.at = new Map(); this.n = 0; }
  slot(name) {
    if (this.at.has(name)) { const s = this.at.get(name); this.at.delete(name); this.at.set(name, s); return s; } // most recently used goes last
    let s = this.n; if (this.n < 32) this.n++; else { const old = this.at.keys().next().value; s = this.at.get(old); this.at.delete(old); } this.at.set(name, s);
    const g = this.c.getContext('2d'), x = s % 2 * 512, y = Math.floor(s / 2) * 64; g.fillStyle = '#0b6a3c'; g.fillRect(x, y, 512, 64); g.strokeStyle = '#f4f4ee'; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, 502, 54); g.fillStyle = '#f8f8f4'; g.font = '700 38px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name.toUpperCase(), x + 256, y + 34, 450); this.t.needsUpdate = true; return s;
  }
}

// ------------------------------------------------------------------ a kind of thing: every one of them on the map, and the copies that show the nearest
class Pool {
  constructor(scene, parts, cap, range, items, extra) { // parts: [geometry, material]; extra: { name, size, of(item) }: a value each copy carries
    Object.assign(this, { cap, range, items, extra, grid: new Map(), shown: [], x: 1e9, z: 1e9 }); for (const o of items) put(this.grid, key(Math.floor(o.x / 80), Math.floor(o.z / 80)), o);
    if (extra) { this.val = new THREE.InstancedBufferAttribute(new Float32Array(cap * extra.size), extra.size); for (const [g] of parts) g.setAttribute(extra.name, this.val); }
    this.m = parts.map(([g, mat]) => { const m = new THREE.InstancedMesh(g, mat, cap); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; });
  }
  within(x, z, r) { const out = []; for (let i = Math.floor((x - r) / 80); i <= Math.floor((x + r) / 80); i++) for (let j = Math.floor((z - r) / 80); j <= Math.floor((z + r) / 80); j++) for (const o of this.grid.get(key(i, j)) || []) { o.d = (o.x - x) ** 2 + (o.z - z) ** 2; if (o.d < r * r) out.push(o); } return out; }
  refresh(x, z) {
    if (Math.abs(x - this.x) + Math.abs(z - this.z) < 9) return false; this.x = x; this.z = z; for (const o of this.shown) o.slot = -1;
    let L = this.within(x, z, this.range); if (L.length > this.cap) L = L.sort((a, b) => a.d - b.d).slice(0, this.cap); this.shown = L;
    L.forEach((o, i) => { o.slot = i; this.pose(o); if (this.extra) this.val.set([].concat(this.extra.of(o)), i * this.extra.size); });
    for (const m of this.m) { m.count = L.length; m.instanceMatrix.needsUpdate = true; } if (this.val) this.val.needsUpdate = true; return true;
  }
  pose(o) { const c = Math.cos(o.a), s = Math.sin(o.a), M = o.fell ? o.fell.m.elements : [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, o.x, o.y || 0, o.z, 1]; for (const m of this.m) m.instanceMatrix.array.set(M, o.slot * 16); }
}

export class Street {
  constructor({ C, scene, q, data, lamps }) {
    Object.assign(this, { C, scene, q, lights: [], live: new Map(), falling: [], t: 0, tick: 0, net: null, api: {}, tolls: [] }); const flat = data;
    const plain = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .12, envMapIntensity: .9 }), null, .5), near = q.pools ?? 1;
    C.posts = new Map(); C.addPost = (x, z, r, o = {}) => { const p = Object.assign(o, { x, z, r }); put(C.posts, key(Math.floor(x / 8), Math.floor(z / 8)), p); return p; }; C.knock = (p, car) => this.knock(p, car);
    C.postsNear = (x, z) => { const ix = Math.floor(x / 8), iz = Math.floor(z / 8), fx = x / 8 - ix > .5 ? 1 : -1, fz = z / 8 - iz > .5 ? 1 : -1, out = []; for (const i of [0, fx]) for (const j of [0, fz]) { const c = C.posts.get(key(ix + i, iz + j)); if (c) for (const p of c) if (!p.fell) out.push(p); } return out; };
    for (const [x, z] of C.trees) C.addPost(x, z, .34);
    this.pools = {}; const pool = (k, ...a) => this.pools[k] = new Pool(scene, ...a), weak = (k, r, m, tall) => { for (const o of this.pools[k].items) C.addPost(o.x, o.z, r, Object.assign(o, { weak: m, tall, pool: this.pools[k] })); }; // weak: how much speed knocking it down costs

    // traffic lights
    const posts = signals(C, flat.lights), bulbs = () => glow({}, 'attribute float id; attribute vec2 sig; varying float vI; varying vec2 vS;', 'vI = id; vS = sig;', `${PHASE} void main() { float s = lightNow(vS), on = vI < .5 ? step(1.5, s) : vI < 1.5 ? step(.5, s) * step(s, 1.5) : vI < 2.5 ? step(s, .5) : vI < 3.5 ? step(s, 1.5) : step(1.5, s);
      vec3 c = vI < .5 || (vI > 2.5 && vI < 3.5) ? vec3(1., .045, .02) : vI < 1.5 ? vec3(1., .42, .02) : vec3(.03, 1., .42); float d = length(cameraPosition - vWP); gl_FragColor = vec4(fogged(c * (on > .5 ? 9. + min(d * .06, 9.) : .035), d, vWP.y), 1.); }`), sig = { name: 'sig', size: 2, of: o => o.sig };
    for (const k of ['post', 'mast']) { pool(k, [[lightPole(k), plain], [lightLamps(k), bulbs()]], Math.round(70 * near), 330, posts.filter(p => p.arm === (k === 'mast')), sig); weak(k, .10, .14, true); }

    // bus stops: a shelter where there's room for one beside the pavement
    const stops = this.stops = []; C.busStops = new Map(); C.busRoads = new Set(); for (const [sx, sz] of flat.stops) { const x = sx / 10, z = sz / 10, r = C.roadAt(x, z, 14), E = r && C.edges[r.e]; if (!r || !drives(E)) continue;
      const [ax, az] = E.pts[r.seg], [bx, bz] = E.pts[r.seg + 1], l = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / l, uz = (bz - az) / l, side = (x - r.cx) * uz - (z - r.cz) * ux >= 0 ? 1 : -1, nx = uz * side, nz = -ux * side, at = (o, s = 0) => [r.cx + nx * o + ux * s, r.cz + nz * o + uz * s]; // n: away from the road, on the stop's side
      if (side > 0 || !E.o) { const s = E.cum[r.seg] + r.t * (E.cum[r.seg + 1] - E.cum[r.seg]); put(C.busStops, r.e * 2 + (side > 0 ? 0 : 1), side > 0 ? s : E.len - s); C.busRoads.add(E.name); } // buses pull up here
      const free = [E.w / 2 + 3.6, E.w / 2 + 2.4].find(o => [-3.2, 0, 3.2].every(s => { const [px, pz] = at(o, s), [qx, qz] = at(o + .8, s); return !C.inBuilding(px, pz) && !C.inBuilding(qx, qz) && !C.roadAt(px, pz, .9) && !C.inWater(px, pz); }) && !stops.some(p => Math.hypot(p.x - at(o)[0], p.z - at(o)[1]) < 9)); if (!free) continue;
      const [px, pz] = at(free), o = { x: px, z: pz, a: Math.atan2(nx, -nz), y: .06, ad: Math.floor(hash(x, z) * 4), kerb: at(E.w / 2 - 1.4), dir: [ux, uz] }; stops.push(o); // its open side faces the road
      const c = Math.cos(o.a), s = Math.sin(o.a), W = (lx, lz) => [px + c * lx - s * lz, pz + s * lx + c * lz]; C.addWall(...W(-3, -.75), ...W(3, -.75)); C.addWall(...W(2.72, -.6), ...W(2.72, .7)); this.lights.push([...W(-1, .1), .55, .58, .56], [...W(2.4, .4), .42, .40, .36]); }
    const pads = new Map(); for (const o of stops) put(pads, key(Math.floor(o.x / 12), Math.floor(o.z / 12)), o);
    C.padAt = (x, z) => { const ix = Math.floor(x / 12), iz = Math.floor(z / 12); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const o of pads.get(key(ix + i, iz + j)) || []) { const c = Math.cos(o.a), s = Math.sin(o.a), dx = x - o.x, dz = z - o.z, w = dz * c - dx * s; if (Math.abs(dx * c + dz * s) < 4.3 && w > -1.35 && w < 4.4) return true; } return false; }; // the paving under a bus shelter
    const strip = new THREE.BoxGeometry(5.3, .035, .14).translate(-.1, 2.59, -.1), ad = [1, -1].map(s => new THREE.PlaneGeometry(1.18, 1.77).rotateY(s * Math.PI / 2).translate(2.72 + s * .108, 1.22, .08)), stripMat = glow({}, '', '', 'void main() { gl_FragColor = vec4(fogged(vec3(3.6, 3.9, 3.7), length(cameraPosition - vWP), 2.), 1.); }');
    const two = new THREE.BufferGeometry(); for (const k of ['position', 'uv']) two.setAttribute(k, new THREE.Float32BufferAttribute(ad.flatMap(g => [...g.toNonIndexed().attributes[k].array]), k === 'uv' ? 2 : 3));
    pool('shelter', [[shelter(), plain], [strip, stripMat], [two, glow({ map: { value: posters() } }, 'attribute float ad; varying vec2 vU;', 'vU = vec2((uv.x + ad) * .25, uv.y);', 'uniform sampler2D map; void main() { vec3 t = texture2D(map, vU).rgb; gl_FragColor = vec4(fogged(t * 1.25, length(cameraPosition - vWP), vWP.y), 1.); }')]], Math.round(16 * near), 230, stops, { name: 'ad', size: 1, of: o => o.ad });

    // benches (with a bin) and playgrounds, off the roads and out of the buildings
    const clear = (x, z, m) => !C.roadAt(x, z, m) && !C.inBuilding(x, z) && !C.inWater(x, z) && C.inPlay(x, z, 12), spots = (f, m) => { const out = []; for (let i = 0; i < f.length; i += 2) { const x = f[i] / 10, z = f[i + 1] / 10; if (clear(x, z, m)) out.push({ x, z, a: hash(x, z) * 6.283, y: .06 }); } return out; };
    pool('bench', [[bench(), plain]], Math.round(24 * near), 150, spots(flat.bench, .8)); weak('bench', .55, .05);
    pool('play', [[playground(), plain]], 5, 240, spots(flat.play, 6).filter(p => [0, 1, 2, 3, 4, 5].every(i => clear(p.x + Math.cos(i * 1.05) * 6, p.z + Math.sin(i * 1.05) * 6, .5)))); for (const p of this.pools.play.items) { const c = Math.cos(p.a), s = Math.sin(p.a), W = (lx, lz) => [p.x + c * lx - s * lz, p.z + s * lx + c * lz], k = [[-1.1, -1.1], [1.1, -1.1], [1.1, 1.1], [-1.1, 1.1]].map(q => W(...q)); k.forEach((u, i) => C.addWall(...u, ...k[(i + 1) % 4])); }

    // road names, on the corners where two named streets meet
    const boards = [], seen = new Map(); C.nodes.forEach(([nx, nz], i) => { const by = new Map(); for (const o of C.und[i]) { const E = C.edges[o.e]; if (drives(E) && E.name && E.len > 14 && !E.br && !E.l && !by.has(E.name)) by.set(E.name, o); } if (by.size < 2) return;
      for (const [name, { e, d }] of by) { if ((seen.get(name) || []).some(p => Math.hypot(p[0] - nx, p[1] - nz) < 70)) continue; const E = C.edges[e];
        for (const side of [1, -1]) { const p = edgePose(C, e, 8.5, d, side * (E.w / 2 + 3.1)); if (C.roadAt(p.x, p.z, 1.3) || C.inBuilding(p.x, p.z) || C.inWater(p.x, p.z)) continue; put(seen, name, [nx, nz]); boards.push({ x: p.x, z: p.z, a: p.a, y: .05, name }); break; } } });
    this.names = new Names(); const face = new THREE.BufferGeometry(), sides = [0, Math.PI].map(r => new THREE.PlaneGeometry(2.66, .33).translate(0, 0, .043).rotateY(r).translate(0, 2.52, 0).toNonIndexed()); for (const k of ['position', 'uv']) face.setAttribute(k, new THREE.Float32BufferAttribute(sides.flatMap(g => [...g.attributes[k].array]), k === 'uv' ? 2 : 3));
    pool('name', [[nameboard(), plain], [face, glow({ map: { value: this.names.t } }, 'attribute float slot; varying vec2 vU;', 'vU = vec2((uv.x + mod(slot, 2.)) * .5, 1. - (floor(slot * .5) + 1. - uv.y) / 16.);', 'uniform sampler2D map; void main() { vec3 t = texture2D(map, vU).rgb; vec3 l = uSkyA * .8 + lampAt(vWP) * .5 + .10 + uHeadC * .5 * smoothstep(60., 8., length(vWP - uHeadP)); gl_FragColor = vec4(fogged(t * l, length(cameraPosition - vWP), vWP.y), 1.); }')]], Math.round(24 * near), 170, boards, { name: 'slot', size: 1, of: o => this.names.slot(o.name) }); weak('name', .5, .05, true);

    this.gantries(flat.gantry);
    // knocked-down lamp posts: hidden in the city's own batches, and shown lying here
    this.pools.lamp = new Pool(scene, [[lamps.geo, lamps.mat]], 14, 200, []); for (const l of C.lamps) C.addPost(l.x, l.z, .10, Object.assign(l, { weak: .12, tall: true, y: 0, lamp: true, pool: this.pools.lamp }));

    // the ground pieces: car park lanes, crossings and bus stop boxes, each built when you first come near
    this.ground = new Map(); const piece = (x, z) => { const ix = Math.floor(x / CH), iz = Math.floor(z / CH), k = key(ix, iz); return this.ground.get(k) || this.ground.set(k, { x: (ix + .5) * CH, z: (iz + .5) * CH, lanes: [], cross: [], stops: [], turns: [], stalls: null, m: null }).get(k); };
    this.laneGrid = new Map(); for (const f of flat.lanes) { const p = []; for (let i = 0; i < f.length; i += 2) p.push([f[i] / 10, f[i + 1] / 10]); piece(...p[0]).lanes.push(p);
      for (let i = 1; i < p.length; i++) { const [ax, az] = p[i - 1], [bx, bz] = p[i], s = [ax, az, bx, bz]; for (let ix = Math.floor((Math.min(ax, bx) - 9) / 25); ix <= Math.floor((Math.max(ax, bx) + 9) / 25); ix++) for (let iz = Math.floor((Math.min(az, bz) - 9) / 25); iz <= Math.floor((Math.max(az, bz) + 9) / 25); iz++) put(this.laneGrid, key(ix, iz), s); } }
    for (let i = 0; i < flat.cross.length; i += 3) piece(flat.cross[i] / 10, flat.cross[i + 1] / 10).cross.push([flat.cross[i] / 10, flat.cross[i + 1] / 10, flat.cross[i + 2]]); for (const o of stops) piece(o.x, o.z).stops.push(o);
    for (const [k, s] of C.signals) { const E = C.edges[k >> 1]; if (E.len > 40 && E.k <= 4) { const p = edgePose(C, k >> 1, s.s - 14, k & 1 ? -1 : 1, 0); piece(p.x, p.z).turns.push([k >> 1, k & 1 ? -1 : 1, s]); } }
    this.mats = [wetMaterial('road', 5), wetMaterial('paint', 8), wetMaterial('path', 3)]; this.taken = new Map(); // taken: where stalls already are
    C.lotAt = (x, z) => this.lane(x, z) < 8.2; const hard = C.hard; C.hard = (x, z) => hard(x, z) || C.lotAt(x, z); // you drive on a car park as on a road

    // cars in the stalls: three shapes, any number of cars, a handful of draw calls
    const cap = this.cap = q.parked ?? 240; this.fleet = ['sedan', 'suv', 'van'].map(shape => { const f = fleetParts(shape), col = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); f.body.setAttribute('iCar', col); const im = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.count = 0; o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.layers.set(NOMIRROR); scene.add(o); return o; };
      const s = im(f.shade, f.shadeMat, cap); s.renderOrder = 6; return { shape, col, body: im(f.body, f.bodyMat, cap), wheels: im(f.wheels, f.wheelMat, 70), shade: s }; }); this.fx = this.fz = 1e9;
  }

  // metres to the middle of the nearest car park lane
  lane(x, z) { let d = 99; for (const s of this.laneGrid.get(key(Math.floor(x / 25), Math.floor(z / 25))) || []) d = Math.min(d, segDist(x, z, s[0], s[1], s[2], s[3]).d); return d; }

  // gantries over the expressways and into town: a beam across the lanes, and two dollars each time you drive under one
  gantries(f) {
    const C = this.C, grey = [], faces = [], c = document.createElement('canvas'); c.width = 256; c.height = 96; const g = c.getContext('2d'); g.fillStyle = '#0a1a4a'; g.fillRect(0, 0, 256, 96); g.fillStyle = '#fff'; g.font = '800 60px Arial'; g.textBaseline = 'middle'; g.fillText('ERP', 14, 50); g.fillStyle = '#ffb02a'; g.font = '800 44px monospace'; g.fillText('$2', 172, 50);
    for (let i = 0; i < f.length; i += 2) { const x = f[i] / 10, z = f[i + 1] / 10, r = C.roadAt(x, z, 4), E = r && C.edges[r.e]; if (!r || E.k > 5 || this.tolls.some(t => t.e === r.e || Math.hypot(t.x - x, t.z - z) < 14)) continue;
      const [ax, az] = E.pts[r.seg], [bx, bz] = E.pts[r.seg + 1], a = Math.atan2(bz - az, bx - ax), w = E.w + 1.8, set = q => q.rotateY(-a).translate(r.cx, 0, r.cz); this.tolls.push({ e: r.e, x: r.cx, z: r.cz, c: Math.cos(a), s: Math.sin(a), w: E.w / 2 + 1 });
      grey.push(set(box(.5, .55, w + .4, 0, 6.0, 0, [.20, .22, .25])), ...[-1, 1].map(k => set(box(.34, 6.2, .34, 0, 3.1, k * w / 2, [.20, .22, .25]))), ...[-1, 0, 1].map(k => set(box(.5, .3, .34, .35, 5.62, k * w * .28, DARK))));
      for (const s of E.o ? [-1] : [-1, 1]) faces.push(set(new THREE.PlaneGeometry(2.9, 1.09).rotateY(s * Math.PI / 2).translate(s * .30, 6.45, 0).toNonIndexed())); }
    if (!grey.length) return; this.scene.add(new THREE.Mesh(merge(grey), lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 }), null, .5)));
    const F = new THREE.BufferGeometry(); for (const k of ['position', 'uv']) F.setAttribute(k, new THREE.Float32BufferAttribute(faces.flatMap(q => [...q.attributes[k].array]), k === 'uv' ? 2 : 3)); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    this.scene.add(new THREE.Mesh(F, new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.5, 1.5, 1.5), side: THREE.DoubleSide, fog: false })));
  }

  // ---------- ground pieces
  findStalls(P) { // stalls down both sides of every lane, wherever nothing else is
    const C = this.C, out = []; const busy = (x, z, a) => { const c = Math.cos(a), s = Math.sin(a), ix = Math.floor(x / 10), iz = Math.floor(z / 10); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const o of this.taken.get(key(ix + i, iz + j)) || []) { const dx = o.x - x, dz = o.z - z; if (Math.abs(dx * c + dz * s) < DEEP - .3 && Math.abs(dz * c - dx * s) < WIDE - .1) return true; } return false; };
    for (const p of P.lanes) for (const side of [1, -1]) for (let i = 1; i < p.length; i++) { const [ax, az] = p[i - 1], [bx, bz] = p[i], l = Math.hypot(bx - ax, bz - az); if (l < 6) continue; const ux = (bx - ax) / l, uz = (bz - az) / l, nx = uz * side, nz = -ux * side, a = Math.atan2(nz, nx);
      for (let s = 1.8 + WIDE / 2; s < l - 1.8; s += WIDE) { const X = o => ax + ux * s + nx * o, Z = o => az + uz * s + nz * o, x = X(HALF + DEEP / 2), z = Z(HALF + DEEP / 2);
        if (this.lane(x, z) < HALF + DEEP / 2 - .3 || C.roadAt(x, z, 2.4) || C.inBuilding(x, z) || C.inBuilding(X(HALF + DEEP), Z(HALF + DEEP)) || C.inWater(x, z) || busy(x, z, a) || this.net && [HALF + .8, HALF + DEEP / 2, HALF + DEEP - .4].some(o => this.net.onPath(X(o), Z(o), .5)) || C.postsNear(x, z).some(t => Math.hypot(t.x - x, t.z - z) < 2.3)) continue;
        const h = hash(x, z), h2 = hash(x, z, 1), o = { x: x - nx * .15, z: z - nz * .15, a: hash(x, z, 3) < .62 ? a : a + Math.PI, face: a, car: h < .60 && C.inPlay(x, z, 12), shape: h2 < .5 ? 0 : h2 < .88 ? 1 : 2, h: hash(x, z, 2), u: [ux, uz] }; out.push(o); put(this.taken, key(Math.floor(x / 10), Math.floor(z / 10)), o); } }
    return out;
  }
  build(P) {
    const C = this.C, A = new Builder(), M = new Builder(), quad = (x, z, ux, uz, nx, nz, l, w, y) => { const p = [[-l, -w], [l, -w], [l, w], [-l, w]].map(([s, o]) => [x + ux * s + nx * o, y, z + uz * s + nz * o]), u = [0, .5]; A.tri(p[0], p[2], p[1], u, u, u); A.tri(p[0], p[3], p[2], u, u, u); }, K = new Builder();
    P.stalls = P.stalls || this.findStalls(P); for (const p of P.lanes) ribbon(A, p, HALF + .05, .10, 10);
    for (const s of P.stalls) { const c = Math.cos(s.face), d = Math.sin(s.face), x = s.x + c * .15, z = s.z + d * .15; quad(x, z, c, d, -d, c, DEEP / 2, WIDE / 2 + .04, .10); for (const o of [-1, 1]) { const ox = x - d * o * WIDE / 2, oz = z + c * o * WIDE / 2; ribbon(M, [[ox - c * DEEP / 2, oz - d * DEEP / 2], [ox + c * DEEP / 2, oz + d * DEEP / 2]], .05, .125, 1, WHITE); } }
    for (const [x, z, k] of P.cross) { const r = C.roadAt(x, z, 1.5), E = r && C.edges[r.e]; if (!r || !drives(E)) continue; const [ax, az] = E.pts[r.seg], [bx, bz] = E.pts[r.seg + 1], l = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / l, uz = (bz - az) / l, y = .21 + Math.max(0, E.l) * .012, at = (s, o) => [r.cx + ux * s + uz * o, r.cz + uz * s - ux * o], W = E.w / 2 - .45;
      if (k) for (const s of [-1.7, 1.7]) dashes(M, [at(s, -W), at(s, W)], .11, y, .5, .5, 0, 0, WHITE); else for (let o = -W + .3; o < W; o += 1.1) ribbon(M, [at(-1.5, o), at(1.5, o)], .28, y, 1, WHITE); }
    for (const o of P.stops) { const c = Math.cos(o.a), s = Math.sin(o.a), pt = (l, w) => [o.x + c * l - s * w, .095, o.z + s * l + c * w], q = [pt(-4.3, -1.35), pt(4.3, -1.35), pt(4.3, 4.4), pt(-4.3, 4.4)]; K.tri(q[0], q[2], q[1]); K.tri(q[0], q[3], q[2]); } /* paving under the shelter, out to the kerb */
    for (const o of P.stops) { const [ux, uz] = o.dir, [x, z] = o.kerb, nx = uz, nz = -ux, at = (s, d) => [x + ux * s + nx * d, z + uz * s + nz * d]; for (const d of [-1.25, 1.25]) dashes(M, [at(-7, d), at(7, d)], .07, .215, 1, .6, 0, 0, YELLOW); for (const s of [-7, 7]) ribbon(M, [at(s, -1.25), at(s, 1.25)], .07, .215, 1, YELLOW); }
    for (const [ei, dir, s] of P.turns) { const E = C.edges[ei], lanes = E.ln || Math.max(1, Math.round(E.w / 3.4)), n = E.o ? lanes : Math.max(1, Math.floor(lanes / 2)), y = .21 + Math.max(0, E.l) * .012; if (s.mid) { const p = edgePose(C, ei, s.s, dir, 0), c = Math.cos(p.a), d = Math.sin(p.a), a = E.o ? -E.w / 2 + .5 : .3, b = E.w / 2 - .5; ribbon(M, [[p.x + d * a, p.z - c * a], [p.x + d * b, p.z - c * b]], .16, y, 1, WHITE); continue; }
      for (let i = 0; i < n; i++) { const off = E.o ? -E.w / 2 + E.w * (i + .5) / n : E.w / 2 * (i + .5) / n, p = edgePose(C, ei, s.s - 14, dir, off), c = Math.cos(p.a), d = Math.sin(p.a), at = (f, r) => [p.x + c * f - d * r, p.z + d * f + c * r], v = (f, r) => { const [x, z] = at(f, r); return [x, y, z]; }; ribbon(M, [at(-2.2, 0), at(1, 0)], .08, y, 1, WHITE); M.tri(v(.9, -.42), v(.9, .42), v(2.4, 0), null, null, null, WHITE); } } // an arrow in each lane
    P.m = [A, M, K].map((B, i) => { if (B.empty) return null; const m = new THREE.Mesh(B.geometry(P.x, P.z), this.mats[i]); m.position.set(P.x, 0, P.z); m.layers.set(NOMIRROR); this.scene.add(m); return m; });
  }

  // ---------- cars in the stalls
  parked(cam) { // fill the batches with the nearest ones
    if (Math.abs(cam.x - this.fx) + Math.abs(cam.z - this.fz) < 8) return; this.fx = cam.x; this.fz = cam.z; const R = this.q.parkedFar ?? 170, L = [];
    for (const P of this.ground.values()) if (P.m && P.stalls && Math.abs(P.x - cam.x) < R + CH && Math.abs(P.z - cam.z) < R + CH) for (const s of P.stalls) if (s.car && !this.live.has(s)) { s.d = Math.hypot(s.x - cam.x, s.z - cam.z); if (s.d < R) L.push(s); }
    L.sort((a, b) => a.d - b.d); L.length = Math.min(L.length, this.cap);
    for (const F of this.fleet) F.n = F.w = 0;
    for (const s of L) { const F = this.fleet[s.shape], c = Math.cos(s.a), d = Math.sin(s.a), M = [c, 0, d, 0, 0, 1, 0, 0, -d, 0, c, 0, s.x, .10, s.z, 1], i = F.n++; F.body.instanceMatrix.array.set(M, i * 16); F.shade.instanceMatrix.array.set(M, i * 16); colour.set(PAINTS[Math.floor(s.h * PAINTS.length)]).multiplyScalar(.82); F.col.setXYZW(i, colour.r, colour.g, colour.b, 1 + Math.floor(s.h * 97) % 7); if (s.d < 75 && F.w < 70) F.wheels.instanceMatrix.array.set(M, F.w++ * 16); }
    for (const F of this.fleet) { F.body.count = F.shade.count = F.n; F.wheels.count = F.w; F.col.needsUpdate = F.body.instanceMatrix.needsUpdate = F.shade.instanceMatrix.needsUpdate = F.wheels.instanceMatrix.needsUpdate = true; }
  }
  // the ones close to you become real cars that can be hit, stolen or blown up; undisturbed, they go back into the batch
  near(f) {
    const R = 13 + f.speed * .45; let changed = false, made = 0;
    for (const [s, car] of this.live) { const d = Math.hypot(s.x - f.x, s.z - f.z); if (d > R + 9) { car.dispose(this.scene); this.live.delete(s); changed = true; } }
    if (this.live.size < 14) for (const P of this.ground.values()) { if (!P.m || !P.stalls || Math.abs(P.x - f.x) > CH + R || Math.abs(P.z - f.z) > CH + R) continue; for (const s of P.stalls) { if (!s.car || this.live.has(s) || made > 3 || Math.abs(s.x - f.x) > R || Math.hypot(s.x - f.x, s.z - f.z) > R) continue;
      const F = this.fleet[s.shape], type = F.shape === 'van' ? 'van' : 'sedan', car = new Car(type, '', this.scene, makeCarMesh(type, PAINTS[Math.floor(s.h * PAINTS.length)], F.shape)); car.y = .10; car.place(s.x, s.z, s.a); car.mesh.userData.lamps.value = 0; car.parked = car.stall = true; this.live.set(s, car); changed = true; made++; } }
    if (changed) this.fx = 1e9;
  }
  cars() { return [...this.live.values()]; }
  release(car) { for (const [s, c] of this.live) if (c === car) { this.live.delete(s); s.car = false; car.stall = false; car.human = true; this.fx = 1e9; return true; } return false; } // it has been moved: an ordinary car from now on, and an empty stall

  // ---------- things you can knock down
  knock(p, car) {
    if (p.fell) return; const v = car.speed, dx = car.vx / (v || 1), dz = car.vz / (v || 1);
    if (p.lamp) { p.batch.forEach(m => { m.setMatrixAt(p.i, ZERO); m.instanceMatrix.needsUpdate = true; }); put(p.pool.grid, key(Math.floor(p.x / 80), Math.floor(p.z / 80)), p); }
    p.fell = { m: new THREE.Matrix4(), th: 0, w: p.tall ? .6 + v * .05 : 7 + v * .25, x: p.x, y: 0, z: p.z, vx: car.vx * (p.tall ? .22 : .85), vz: car.vz * (p.tall ? .22 : .85), vy: p.tall ? 0 : 2 + Math.min(4, v * .14), ax: new THREE.Vector3(dz, 0, -dx), rest: false, stop: p.tall ? 1.53 : Math.PI * (1.5 + Math.floor(v / 14) * 2) }; this.falling.push(p); p.pool.x = 1e9; if (this.api.knocked) this.api.knocked(p, v);
  }
  fall(dt, f) {
    for (const p of this.falling) { const k = p.fell; if (!k.rest) {
        if (p.tall) k.w += Math.sin(k.th) * 5.5 * dt; k.th = Math.min(k.stop, k.th + k.w * dt); k.vy -= 13 * dt; k.y = Math.max(0, k.y + k.vy * dt); if (k.y === 0) { const q = Math.exp(-(p.tall ? 3 : 2.2) * dt); k.vx *= q; k.vz *= q; } k.x += k.vx * dt; k.z += k.vz * dt;
        k.m.makeRotationAxis(k.ax, k.th).multiply(TURN.makeRotationY(-p.a)); k.m.setPosition(k.x, k.y + (p.y || 0) + Math.sin(Math.min(k.th, 1.57)) * (p.tall ? .12 : .25), k.z); if (k.th >= k.stop && k.y === 0 && Math.hypot(k.vx, k.vz) < .2) k.rest = true;
        if (p.slot >= 0) { p.pool.pose(p); for (const m of p.pool.m) m.instanceMatrix.needsUpdate = true; } }
      if (Math.hypot(p.x - f.x, p.z - f.z) > 260) { p.fell = null; if (p.lamp) { const g = p.pool.grid.get(key(Math.floor(p.x / 80), Math.floor(p.z / 80))); g.splice(g.indexOf(p), 1); TURN.makeRotationY(-p.a).setPosition(p.x, 0, p.z); p.batch.forEach(m => { m.setMatrixAt(p.i, TURN); m.instanceMatrix.needsUpdate = true; }); } p.pool.x = 1e9; } } // put back once you're well away
    if (this.falling.some(p => !p.fell)) this.falling = this.falling.filter(p => p.fell);
  }

  // cam: the camera's place; f: you, or the car you're in; inCar: whether a gantry should charge you
  update(dt, cam, f, inCar) {
    this.t += dt; let n = 0; for (const k in this.pools) { if (n > 1) break; if (this.pools[k].refresh(cam.x, cam.z)) n++; } this.fall(dt, f);
    if ((this.tick -= dt) <= 0) { this.tick = .12; let best = null, bd = 330; for (const P of this.ground.values()) { const d = Math.hypot(P.x - cam.x, P.z - cam.z); if (!P.m && d < bd) { bd = d; best = P; } else if (P.m && d > 620) { for (const m of P.m) if (m) { this.scene.remove(m); m.geometry.dispose(); } P.m = null; } } if (best) { this.build(best); this.fx = 1e9; } this.near(f); }
    this.parked(cam); const w = this.was; this.was = inCar ? { x: f.x, z: f.z } : null;
    if (inCar && w && Math.hypot(w.x - f.x, w.z - f.z) < 12) for (const t of this.tolls) { if (Math.abs(t.x - f.x) > 30 || Math.abs(t.z - f.z) > 30) continue; const s = q => (q.x - t.x) * t.c + (q.z - t.z) * t.s; if (s(w) * s(f) <= 0 && Math.abs((f.z - t.z) * t.c - (f.x - t.x) * t.s) < t.w && this.api.toll) this.api.toll(); }
  }
  warm(cam) { for (const k in this.pools) this.pools[k].refresh(cam.x, cam.z); for (const P of this.ground.values()) if (!P.m && Math.hypot(P.x - cam.x, P.z - cam.z) < 260) this.build(P); this.fx = 1e9; this.parked(cam); } // everything near the camera at once, before the first picture
}
const PAINTS = ['#d8d8dc', '#1c1c20', '#8a8f96', '#ececec', '#555a60', '#9e2a2a', '#2a4a8a', '#f4f4f4', '#c8b080', '#2c2f36', '#3a5a3a', '#b8bcc2', '#6a2a4a'], colour = new THREE.Color(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), TURN = new THREE.Matrix4();
