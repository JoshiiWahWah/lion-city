// The shops along the streets. blocks.js says which bays of which walls are shops; from afar each is one flat panel showing a picture of
// its room, taken once at the start, and the ones near you are the real room, with the panel cut away dot by dot as you walk up.
import * as THREE from 'three';
import { U, LIGHT, NOMIRROR, lightUniforms } from './shade.js';
import { KINDS, paintGoods, shopSigns } from './goods.js';
import { buildKits, TONE, OPENFRONT } from './shopkits.js';

const CH = 400, V = 12; // chunk size; numbers per shop: x, z, normal x, normal z, width, ground-floor height, kind, sign, r, g, b, brightness
const V4 = a => a.map(v => `vec3(${v.map(q => q.toFixed(2))})`).join(', ');
const HEAD = `attribute vec4 iA, iB, iC; uniform vec3 uShopR; const vec3 TONES[16] = vec3[16](${V4(KINDS.map(k => TONE[k]))}); const float GLASS[16] = float[16](${KINDS.map(k => OPENFRONT.includes(k) ? '0.' : '1.')});
  float farness() { return cameraPosition.y < 0. ? 1. : smoothstep(uShopR.z - 5., uShopR.z, distance(uShopR.xy, iA.xy)); }`; // 0: the room itself, 1: the panel; the mirror in the wet road always shows panels
const DOTS = 'float dots = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584))));';
const WALL = `vec3 wallPaint(vec3 c, vec3 p, float shade, vec3 lamp, vec3 mov) { vec3 base = mix(vec3(dot(c, vec3(.3, .6, .1))), c, .68); vec4 nz = texture2D(uNoise, vec2((p.x + p.z) * .05, p.y * .012)), ng = texture2D(uNoise, vec2(p.x + p.z, p.y) * .31); float ao = .42 + .58 * smoothstep(0., 16., p.y);
    return (base * .55 + .05) * (.74 + .34 * nz.g) * (.90 + .2 * ng.r) * shade * (mix(uSkyB, uSkyA, .5) * ao + lamp * .62 * ao + mov * 1.2); }`;
const SIGN = `uniform sampler2D uShop; vec3 signAt(vec2 t, float cell) { vec2 k = vec2(.25, .0625), q = (vec2(mod(cell, 4.), 15. - floor(cell / 4.)) + clamp(t, .012, .988)) * k; vec3 c = textureGrad(uShop, q, dFdx(t) * k, dFdy(t) * k).rgb; return c / (.85 + 1.1 * dot(c, vec3(.3, .6, .1))); }`; // t: across and up the board

export class Shops {
  // list: arrays of V numbers, one per shop
  constructor({ C, root, list, q }) {
    const small = q.trees < 1000, goods = paintGoods(small); this.C = C; this.R = small ? 24 : 40; this.cap = small ? 12 : 46; this.x = this.z = 1e9; this.shown = []; this.count = list.length; this.solid = new Set(); this.panels = new Map(); this.crew = []; this.folk = new Map();
    this.uR = { value: new THREE.Vector3(1e9, 1e9, this.R) }; this.pic = { value: null }; this.signs = { value: shopSigns(small) }; this.shot = { value: 0 };
    this.kits = buildKits(goods.at); this.cells = new Map(); for (const s of list) { const k = this.key(s[0], s[1]); (this.cells.get(k) || this.cells.set(k, []).get(k)).push(s); }
    // the panels
    const quad = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0), mat = this.panelMaterial();
    for (const [k, L] of this.cells) { const g = this.instanced(quad, L.length); L.forEach((s, i) => this.put(g, i, s)); this.panels.set(L, g); const ox = (Math.floor(L[0][0] / CH) + .5) * CH, oz = (Math.floor(L[0][1] / CH) + .5) * CH; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(ox, 3, oz), CH * .75); const m = new THREE.Mesh(g, mat); root.add(m); }
    // the rooms
    const km = this.kitMaterial(goods.map); this.rooms = this.kits.map(k => { const g = this.instanced(this.kitGeometry(k), this.cap); g.instanceCount = 0; const m = new THREE.Mesh(g, km); m.frustumCulled = false; m.layers.set(NOMIRROR); m.visible = false; root.add(m); return m; });
  }
  key(x, z) { return Math.floor(x / CH) * 100003 + Math.floor(z / CH); }
  instanced(base, n) { const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k in base.attributes) if (k !== 'uv') g.setAttribute(k, base.attributes[k]); g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Uint8Array(n * 4), 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Uint8Array(n * 4), 4, true)); g.instanceCount = n; return g; }
  put(g, i, s) { const { iA, iB, iC } = g.attributes; iA.setXYZW(i, s[0], s[1], s[2], s[3]); iB.array.set([Math.ceil(s[4] * 32) + 1, Math.round(s[5] * 40), s[6], s[7]], i * 4); iC.array.set([s[8] * 255, s[9] * 255, s[10] * 255, s[11] * 255], i * 4); }
  kitGeometry({ v, I }) {
    const n = v.length, P = new Float32Array(n * 3), N = new Int8Array(n * 4), C = new Uint8Array(n * 4), T = new Float32Array(n * 2), K = new Uint8Array(n * 4);
    v.forEach((q, i) => { P.set(q.p, i * 3); N.set([q.n[0] * 127, q.n[1] * 127, q.n[2] * 127, 0], i * 4); C.set([...q.c.map(c => Math.min(255, Math.sqrt(Math.min(1.6, c) / 1.6) * 255)), q.ao * 255], i * 4); T.set(q.t, i * 2); K.set([Math.min(255, (q.em || 0) * 25), (q.type || 0), 0, 0], i * 4); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aN', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('aC', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aT', new THREE.BufferAttribute(T, 2)); g.setAttribute('aK', new THREE.BufferAttribute(K, 4)); g.setIndex(I); return g;
  }
  kitMaterial(goods) {
    return new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: lightUniforms({ uEnv: U.uEnv, uGoods: { value: goods }, uShop: this.signs, uShopR: this.uR, uShot: this.shot }),
      vertexShader: `${HEAD} attribute vec4 aN, aC, aK; attribute vec2 aT; varying vec3 vWP, vL, vN, vC; varying vec4 vK; varying vec2 vT; flat varying vec4 vS; flat varying vec3 vTone, vWall, vZ;
        void main() { float bw = iB.x / 32., gH = iB.y / 40.; vec3 X = vec3(iA.w, 0., -iA.z), Z = vZ = vec3(iA.z, 0., iA.w), p = position; if (iC.a == 0.) p.z = min(p.z, 0.); /* something else has been built over this front */ p.x *= bw / 4.6; if (p.y > 3.95) p.y = gH; else if (p.y > gH) p.y = gH;
          vL = position; vWP = vec3(iA.x, 0., iA.y) + X * p.x + Z * p.z + vec3(0., p.y, 0.); vN = X * aN.x + vec3(0., aN.y, 0.) + Z * aN.z; vC = aC.rgb * aC.rgb * 1.6; vK = vec4(aK.x / 25., aK.y, aC.a, 0.); vT = aT; vS = vec4(farness(), GLASS[int(iB.z)], iB.w, .72 + .5 * iC.a); vTone = TONES[int(iB.z)]; vWall = iC.rgb;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWP, 1.); }`,
      fragmentShader: `varying vec3 vWP, vL, vN, vC; varying vec4 vK; varying vec2 vT; flat varying vec4 vS; flat varying vec3 vTone, vWall, vZ; uniform samplerCube uEnv; uniform sampler2D uGoods; uniform float uShot; ${LIGHT} ${WALL} ${SIGN}
        void main() {
          ${DOTS} if (uShot < .5 && (1. - vS.x <= dots || inTheWay(vWP))) discard;
          vec3 alb = vC, to = cameraPosition - vWP, N = normalize(vN); float dist = length(to); vec3 E = to / dist; if (dot(N, E) < 0. && vT.x < 0.) N = -N;
          vec3 lamp = uShot > .5 ? vec3(.10, .08, .05) : lampAt(vWP), mov = uShot > .5 ? vec3(0.) : movingLight(vWP, N), c; float em = vK.x, ao = vK.z, mask = 1.;
          if (vK.y > 1.5) { vec3 s = uShot > .5 ? vec3(.2) : signAt(vT, vS.z); c = s * (em * vS.w * 1.05 + (mix(uSkyB, uSkyA, .5) + lamp * .5) * .5); }
          else if (vK.y > .5) { if (uShot > .5) { gl_FragColor = vec4(vec3(vC.r * ao), 0.); return; } c = wallPaint(vWall, vWP, vC.r * ao, lamp, mov); c += vTone * vS.w * .10 * ao * max(0., -N.y * .8 + .25) * smoothstep(-.2, .02, vL.z + .1); }
          else {
            if (vT.x >= 0.) { vec4 t = texture2D(uGoods, vT); if (t.a < .45) discard; alb *= t.rgb / max(t.a, .5); }
            if (vL.z < -.02 && vTone.x > .3) { // under the shop's own lights, and seen through its window with the evening sky lying on the glass
              vec3 n = vec3(dot(N, vec3(vZ.z, 0., -vZ.x)), N.y, dot(N, vZ)); float l = .30;
              for (int i = 0; i < 3; i++) { vec3 d = vec3(i == 0 ? -1.1 : i == 1 ? 1.1 : 0., 2.65, i < 2 ? -1.0 : -2.9) - vL; float r2 = dot(d, d); l += (max(0., dot(n, d) * inversesqrt(r2)) * .85 + .10) / (.55 + r2 * .42); }
              c = alb * vTone * (l * ao * .86 + em) * vS.w;
              if (vS.y > .5 && uShot < .5) { float F = pow(1. - clamp(dot(E, vZ), 0., 1.), 5.); vec3 R = reflect(-E, vZ); c = c * .93 + textureLod(uEnv, vec3(R.x, abs(R.y) * .97 + .02, R.z), 2.).rgb * (F * .8 + .05); }
            } else { // out on the pavement: dusk, street lamps, and the glow of the shop behind
              float up = N.y * .5 + .5, spill = exp(-max(vL.z, 0.) * .9) * smoothstep(3.6, 1.2, vL.y); c = alb * (mix(uSkyB * 1.4, uSkyA, up) * ao + lamp * (.30 + .5 * max(N.y, 0.)) * ao + mov + vTone * vS.w * (spill * (.10 + .34 * max(0., -N.y)) + em)); }
          }
          if (uShot > .5) { gl_FragColor = vec4(c, 1.); return; }
          gl_FragColor = vec4(fogged(c, dist, vWP.y), 1.); }` });
  }
  panelMaterial() {
    return new THREE.ShaderMaterial({ uniforms: lightUniforms({ uEnv: U.uEnv, uPic: this.pic, uShop: this.signs, uShopR: this.uR }),
      vertexShader: `${HEAD} varying vec3 vWP; varying vec2 vQ; flat varying vec4 vS, vI; flat varying vec3 vWall, vZ;
        void main() { float bw = iB.x / 32., gH = iB.y / 40.; vec3 X = vec3(iA.w, 0., -iA.z); vZ = vec3(iA.z, 0., iA.w); vQ = vec2(position.x * bw, position.y * gH); vWP = vec3(iA.x, vQ.y, iA.y) + X * vQ.x; vS = vec4(farness(), GLASS[int(iB.z)], iB.w, .72 + .5 * iC.a); vI = vec4(bw, gH, iB.z, 0.); vWall = iC.rgb;
          gl_Position = vS.x <= 0. ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(vWP, 1.); }`,
      fragmentShader: `varying vec3 vWP; varying vec2 vQ; flat varying vec4 vS, vI; flat varying vec3 vWall, vZ; uniform samplerCube uEnv; uniform sampler2D uPic; ${LIGHT} ${WALL} ${SIGN}
        void main() {
          if (vS.x < 1.) { ${DOTS} if (vS.x <= dots) discard; }
          vec3 to = cameraPosition - vWP; float dist = length(to); vec3 E = to / dist, X = vec3(vZ.z, 0., -vZ.x), rd = vec3(-dot(E, X), -E.y, max(dot(E, vZ), .12)); // the way you're looking, into the wall
          vec2 p = vec2(vQ.x * 4.6 / vI.x, vQ.y), q = p, st = vec2(p.x / 3.94 + .5, (p.y - 2.83) / .79);
          vec3 board = signAt(st, vS.z); // read everywhere, so its sharpness is right at the edges
          if (abs(p.x) < 2.06 && p.y > .1 && p.y < 2.64) { float d = 1.7; q = (p + rd.xy / rd.z * d + vec2(0., 1.7) * d / 7.) / (1. + d / 7.); q = clamp(q, vec2(-2.05, .12), vec2(2.05, 2.62)); } // things inside shift as you pass
          vec2 k = (q / vec2(4.6, 4.) + vec2(.5, 0.)); vec2 cell = vec2(mod(vI.z, 4.), floor(vI.z / 4.)), dx = dFdx(p) / vec2(4.6, 4.) * .25, dy = dFdy(p) / vec2(4.6, 4.) * .25;
          vec4 t = textureGrad(uPic, (cell + clamp(k, .004, .996)) * .25, dx, dy); if (p.y > 3.99) t = vec4(1., 1., 1., 0.);
          vec3 lamp = lampAt(vWP), c = mix(wallPaint(vWall, vWP, t.r / max(1. - t.a, .2), lamp, movingLight(vWP, vZ)), t.rgb / max(t.a, .2) * vS.w, smoothstep(.2, .8, t.a));
          if (abs(st.x - .5) < .5 && abs(st.y - .5) < .5) c = board * (vI.z == 14. ? .22 : 1.05 * vS.w + .12);
          if (vS.y > .5 && abs(p.x) < 2.06 && p.y > .1 && p.y < 2.64) { float F = pow(1. - clamp(dot(E, vZ), 0., 1.), 5.); vec3 R = reflect(-E, vZ); c += textureLod(uEnv, vec3(R.x, abs(R.y) * .97 + .02, R.z), 2.).rgb * (F * .8 + .05); }
          gl_FragColor = vec4(fogged(c, dist, vWP.y), 1.); }` });
  }
  // a picture of every room from across the pavement, sixteen on one sheet
  photograph(renderer) {
    const S = 1024, T = S / 4, rt = new THREE.WebGLRenderTarget(S, S, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cam = new THREE.PerspectiveCamera(), sc = new THREE.Scene(), n = .5, d = 7, eye = 1.7; rt.texture.anisotropy = 4;
    cam.projectionMatrix.makePerspective(-2.3 * n / d, 2.3 * n / d, (4 - eye) * n / d, -eye * n / d, n, 30, THREE.WebGLCoordinateSystem); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.position.set(0, eye, d); cam.layers.enable(NOMIRROR); cam.updateMatrixWorld();
    const old = this.uR.value.clone(), far = renderer.getRenderTarget(), auto = renderer.autoClear; this.uR.value.set(0, 0, 1e6); this.shot.value = 1; renderer.autoClear = false; rt.scissorTest = true;
    this.kits.forEach((k, i) => { const m = this.rooms[i], g = m.geometry; this.put(g, 0, [0, 0, 0, 1, 4.6, 4, i, 0, 1, 1, 1, .56]); g.instanceCount = 1; for (const a of ['iA', 'iB', 'iC']) g.attributes[a].needsUpdate = true; const v = m.visible; m.visible = true; const p = m.parent; sc.add(m); const x = i % 4 * T, y = Math.floor(i / 4) * T; rt.viewport.set(x, y, T, T); rt.scissor.set(x, y, T, T); renderer.setRenderTarget(rt); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(sc, cam); p.add(m); m.visible = v; g.instanceCount = 0; });
    this.uR.value.copy(old); this.shot.value = 0; renderer.autoClear = auto; renderer.setRenderTarget(far); this.pic.value = rt.texture;
  }
  // each frame: which rooms are near enough, and in view
  update(renderer, camera) {
    if (!this.pic.value) this.photograph(renderer); const c = camera.position, u = this.uR.value; u.x = c.x; u.y = c.z;
    if (Math.hypot(c.x - this.x, c.z - this.z) > 3) { this.x = c.x; this.z = c.z; const L = [], R = this.R + 4; let far = this.R;
      for (let i = Math.floor((c.x - R) / CH); i <= Math.floor((c.x + R) / CH); i++) for (let j = Math.floor((c.z - R) / CH); j <= Math.floor((c.z + R) / CH); j++) for (const s of this.cells.get(i * 100003 + j) || []) { const dx = c.x - s[0], dz = c.z - s[1]; if (Math.abs(dx) < R && Math.abs(dz) < R && dx * s[2] + dz * s[3] > -4) { const d = Math.hypot(dx, dz); if (d < R) L.push([d, s]); } }
      L.sort((a, b) => a[0] - b[0]); if (L.length > this.cap) { far = Math.max(8, L[this.cap][0] - 3.5); L.length = this.cap; } u.z = far; this.shown = L.map(q => q[1]); for (const s of this.shown) this.furnish(s); this.crew = L.filter(q => q[0] < Math.min(28, far - 4)).flatMap(q => this.staff(q[1])).slice(0, 24); }
    const f = camera.getWorldDirection(this.look ||= new THREE.Vector3()), n = this.rooms.map(() => 0); for (const s of this.shown) { if ((s[0] - c.x) * f.x + (s[1] - c.z) * f.z < -6) continue; this.put(this.rooms[s[6]].geometry, n[s[6]]++, s); }
    this.rooms.forEach((m, i) => { const g = m.geometry; g.instanceCount = n[i]; m.visible = n[i] > 0; if (n[i]) for (const a of ['iA', 'iB', 'iC']) { const q = g.attributes[a]; q.clearUpdateRanges(); q.addUpdateRange(0, n[i] * 4); q.needsUpdate = true; } });
  }
  // whoever minds the shop, and a customer or two
  staff(s) {
    if (!s[11]) return []; if (this.folk.has(s)) return this.folk.get(s); const h = n => { const v = Math.sin(s[0] * 12.9898 + s[1] * 78.233 + n * 37.7) * 43758.5453; return v - Math.floor(v); }, pick = (a, n) => a[Math.floor(h(n) * a.length)], X = [s[3], -s[2]];
    const out = this.kits[s[6]].crew.filter((c, i) => !i || h(i) < .62).map((c, i) => { const [x, z] = this.at(s, c.x, c.z), a = Math.atan2(X[1] * Math.sin(c.a) + s[3] * Math.cos(c.a), X[0] * Math.sin(c.a) + s[2] * Math.cos(c.a)), n = i * 9; return { x, z, a, y: c.sit ? -.35 : c.out ? .09 : .1, pose: c.sit ? 9 : c.pose, indoors: !c.out, umb: null, state: 'idle', fall: 0, sp: 0, phase: h(n + 2) * 6, long: h(n + 3) < .5, skin: pick(['#f1c8a5', '#e8b48f', '#d9a07a', '#b57c55', '#8a5a3c'], n + 4), hair: pick(['#100d0d', '#1c1612', '#2a1e16', '#8f8b86'], n + 5), shirt: c.white ? '#f2f2f0' : pick(c.apron ? ['#1d3b2a', '#7a1c22', '#26262a', '#c8a23a'] : ['#e9e8e4', '#22305c', '#6e1b26', '#33503f', '#c06a88', '#5b7f8c', '#d8c8ae'], n + 6), pants: pick(['#17171b', '#23283a', '#33456a', '#4c4a3e'], n + 7) }; });
    this.folk.set(s, out); return out;
  }
  at(s, x, z) { const k = s[4] / 4.6; return [s[0] + s[3] * x * k + s[2] * z, s[1] - s[2] * x * k + s[3] * z]; } // a place in a shop, on the map
  cover(x, z, r) { // a nightclub's front goes up over these shops: shut them, with nothing outside
    for (const L of this.cells.values()) L.forEach((s, i) => { if (Math.hypot(s[0] - x, s[1] - z) < r) { s[6] = 14; s[11] = 0; const g = this.panels.get(L); this.put(g, i, s); for (const a of ['iB', 'iC']) g.attributes[a].needsUpdate = true; } }); }
  furnish(s) { if (!s[11] || this.solid.has(s)) return; this.solid.add(s); for (const [x, z, r] of this.kits[s[6]].posts) this.C.addPost?.(...this.at(s, x, z), r); } // what stands outside is solid
}
