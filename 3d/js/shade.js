// The light every surface shares: overcast blue hour, street lamps, police lights, headlights, and the mirrored city in wet ground.
import * as THREE from 'three';

let seed = 77;
const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

export const NL = 4; // moving lights (the two nearest police cars' red and blue)
export const MIRROR_Y = .19; // height of the road surface, the plane the city is mirrored in
export const NOMIRROR = 1; // layer for things that lie on that plane or shouldn't be mirrored
export const ONLYMIRROR = 2; // layer for plainer stand-ins, seen only in the mirror
export const U = { // uniforms shared by every material, so one update reaches them all
  uTime: { value: 0 }, uBolt: { value: 0 }, uSee: { value: new THREE.Vector4(0, 0, 0, 1e9) }, uNoise: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uPx: { value: .001 },
  uLamp: { value: null }, uLampBox: { value: new THREE.Vector3(0, 0, 1) },
  uPL: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, -999, 0, 1)) }, uPC: { value: Array.from({ length: NL }, () => new THREE.Color(0, 0, 0)) },
  uHeadP: { value: new THREE.Vector3() }, uHeadD: { value: new THREE.Vector3(1, 0, 0) }, uHeadC: { value: new THREE.Color(0, 0, 0) },
  uSpotP: { value: [0, 1].map(() => new THREE.Vector4(0, -999, 0, 0)) }, uSpotD: { value: [0, 1].map(() => new THREE.Vector3(0, -1, 0)) }, // the helicopters' searchlights: where from and how bright, and which way
  uFogC: { value: new THREE.Color(.128, .186, .250) }, uFogD: { value: .00062 },
  uSkyA: { value: new THREE.Color(.205, .335, .455) }, // light from above
  uSkyB: { value: new THREE.Color(.050, .062, .080) }, // light from below
  uEnv: { value: null }, uM0: { value: null }, uM1: { value: null }, uM2: { value: null }, uMirrorOn: { value: 0 },
};

// tileable noise: R fine grain, G soft clouds, B white noise, A medium blotches
export function noiseTexture() {
  const N = 256, d = new Uint8Array(N * N * 4);
  const lat = p => { const a = new Float32Array(p * p); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
  const val = (a, p, x, y) => { const fx = x / N * p, fy = y / N * p, ix = Math.floor(fx), iy = Math.floor(fy), s = t => t * t * (3 - 2 * t), u = s(fx - ix), v = s(fy - iy), g = (i, j) => a[(j % p) * p + i % p];
    return (g(ix, iy) * (1 - u) + g(ix + 1, iy) * u) * (1 - v) + (g(ix, iy + 1) * (1 - u) + g(ix + 1, iy + 1) * u) * v; };
  const oct = list => { const L = list.map(([p, w]) => [lat(p), p, w]), tot = list.reduce((s, q) => s + q[1], 0); return (x, y) => L.reduce((s, [a, p, w]) => s + val(a, p, x, y) * w, 0) / tot; };
  const R = oct([[64, 1], [128, 1.2]]), G = oct([[4, 1], [8, .55], [16, .3], [32, .16], [64, .08]]), A = oct([[12, 1], [24, .6], [48, .35]]);
  const st = v => Math.max(0, Math.min(255, (v - .5) * 1.7 * 255 + 127.5)) | 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4; d[i] = st(R(x, y)); d[i + 1] = st(G(x, y)); d[i + 2] = rnd() * 255; d[i + 3] = st(A(x, y)); }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export const LIGHT = /* glsl */`
  uniform float uTime; uniform sampler2D uNoise; uniform vec2 uRes; uniform float uPx;
  uniform sampler2D uLamp; uniform vec3 uLampBox; uniform vec4 uPL[${NL}]; uniform vec3 uPC[${NL}];
  uniform vec3 uHeadP, uHeadD, uHeadC, uFogC, uSkyA, uSkyB; uniform float uFogD; uniform vec4 uSpotP[2]; uniform vec3 uSpotD[2];
  // street-lamp light at a point, read from a map of the streets round the camera
  vec3 lampAt(vec3 p) {
    vec2 q = (p.xz - uLampBox.xy) * uLampBox.z, e = abs(q);
    float k = smoothstep(.5, .4, max(e.x, e.y));
    return k <= 0. ? vec3(0.) : texture2D(uLamp, q + .5).rgb * k * exp(-max(p.y - 7., 0.) * .22);
  }
  // whatever comes between the camera and you is left out, dot by dot (uSee: your middle, and how much to keep round you)
  uniform vec4 uSee;
  bool inTheWay(vec3 p) {
    if (uSee.w > 1e6) return false;
    vec3 a = uSee.xyz - cameraPosition, q = p - cameraPosition; float D = length(a) + .001, t = dot(q, a) / D;
    if (t < -1.5 || t > D - uSee.w) return false;
    float r = length(q - a * (t / D)), k = max(1. - smoothstep(.7, 1.5, r), 1. - smoothstep(1., 2., length(q)));
    return k > 0. && k * smoothstep(0., .5, D - uSee.w - t) > fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584))));
  }
  // police lights, the player's headlights and the searchlights
  vec3 movingLight(vec3 p, vec3 n) {
    vec3 l = vec3(0.);
    for (int i = 0; i < ${NL}; i++) { vec3 d = uPL[i].xyz - p; float r2 = dot(d, d), a = max(0., 1. - r2 * uPL[i].w) * smoothstep(.8, 12., r2); l += uPC[i] * a * a * max(0., dot(n, d) * inversesqrt(r2 + .01) * .7 + .3) / (1. + r2 * .03); }
    vec3 h = p - uHeadP; float d = length(h) + .001, c = dot(h, uHeadD) / d;
    if (c > .8) l += uHeadC * smoothstep(.82, .985, c) * (max(0., -dot(n, h) / d) + .06) / (1. + d * d * .010);
    for (int i = 0; i < 2; i++) if (uSpotP[i].w > 0.) { h = p - uSpotP[i].xyz; d = length(h) + .001; c = dot(h, uSpotD[i]) / d; if (c > .994) l += vec3(.90, .96, 1.) * uSpotP[i].w * smoothstep(.9950, .9984, c) * (max(0., -dot(n, h) / d) * .9 + .1); }
    return l;
  }
  vec3 fogged(vec3 c, float dist, float y) {
    float f = 1. - exp(-pow(dist * uFogD, 1.35)); // haze, a little thicker near the ground
    f = min(1., f * mix(1.15, .8, smoothstep(0., 220., y)));
    float m = (1. - exp(-dist * .0042)) * exp(-max(y, 0.) * .075); // spray and lamplight hanging over the road
    return mix(mix(c, vec3(.108, .122, .144), m * .62), uFogC, f);
  }`;
export const lightUniforms = (extra = {}) => ({ uTime: U.uTime, uSee: U.uSee, uNoise: U.uNoise, uRes: U.uRes, uPx: U.uPx, uLamp: U.uLamp, uLampBox: U.uLampBox, uPL: U.uPL, uPC: U.uPC, uHeadP: U.uHeadP, uHeadD: U.uHeadD, uHeadC: U.uHeadC, uSpotP: U.uSpotP, uSpotD: U.uSpotD, uFogC: U.uFogC, uFogD: U.uFogD, uSkyA: U.uSkyA, uSkyB: U.uSkyB, ...extra });

// gives a three.js material (cars, people, trees) the same lamps, police lights and haze; `more` can patch the shader further
export function lit(mat, more, wrap = .45) {
  mat.fog = false;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, lightUniforms());
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 wp = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nwp = instanceMatrix * wp;\n#endif\nvWP = (modelMatrix * wp).xyz; }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;\n${LIGHT}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 nW = inverseTransformDirection(normal, viewMatrix);
          vec3 lp = lampAt(vWP) * (nW.y * ${(1 - wrap).toFixed(2)} * .8 + ${wrap.toFixed(2)} + .1);
          lp = max(lp, 0.); lp *= .42 / (1. + dot(lp, vec3(.16))); // right under a lamp the eye adjusts
          reflectedLight.directDiffuse += material.diffuseContribution * (lp + movingLight(vWP, nW) * .8);
          vec3 hv = normalize(normalize(cameraPosition - vWP) + vec3(0., 1., 0.)); // lamps glint off smooth upward curves
          reflectedLight.directSpecular += (lampAt(vWP) + movingLight(vWP, nW) * 1.5) * material.specularColorBlended * pow(max(dot(nW, hv), 0.), mix(260., 8., material.roughness)) * (1. - material.roughness) * 6.; }`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (inTheWay(vWP)) discard;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = fogged(gl_FragColor.rgb, length(cameraPosition - vWP), vWP.y);');
    if (more) more(sh);
  };
  return mat;
}

// ------------------------------------------------------------------ ground: asphalt, paving, plazas, grass, all of it wet
const KINDS = { road: 0, path: 1, plaza: 2, grass: 3, bare: 4, paint: 5 };
export function wetMaterial(kind, order = 0) {
  const k = KINDS[kind];
  return new THREE.ShaderMaterial({
    polygonOffset: order > 0, polygonOffsetFactor: -order, polygonOffsetUnits: -order * 2, defines: { KIND: k }, vertexColors: k === 5,
    uniforms: lightUniforms({ uM0: U.uM0, uM1: U.uM1, uM2: U.uM2, uMirrorOn: U.uMirrorOn }),
    vertexShader: `varying vec3 vWP; varying vec2 vU;\n#if KIND == 5\nvarying vec3 vCol;\n#endif
      void main() { vec4 w = modelMatrix * vec4(position, 1.); vWP = w.xyz;\n#if KIND == 0\nvU = uv;\n#else\nvU = vec2(.5);\n#endif\n#if KIND == 5\nvCol = color;\n#endif
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vWP; varying vec2 vU;\n#if KIND == 5\nvarying vec3 vCol;\n#endif
      uniform sampler2D uM0, uM1, uM2; uniform float uMirrorOn;
      ${LIGHT}
      float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      vec2 ripple(vec2 p) { // rings where raindrops land in puddles
        vec2 c = floor(p), f = fract(p) - .5; float t = fract(uTime * .9 + h21(c)), r = length(f + (vec2(h21(c + 3.), h21(c + 7.)) - .5) * .5), w = sin((r - t * .55) * 48.) * smoothstep(.09, 0., abs(r - t * .55)) * (1. - t);
        return f / (r + .05) * w; }
      void main() {
        vec3 to = cameraPosition - vWP; float dist = length(to), nv = max(to.y / dist, .004);
        vec2 p = vWP.xz; float near = smoothstep(34., 6., dist);
        vec4 n0 = texture2D(uNoise, p * 1.7), n1 = texture2D(uNoise, p * .23), n2 = texture2D(uNoise, p * .031 + .37);
        vec3 alb; float wet, pud = smoothstep(.50, .72, n2.g * .75 + n1.a * .30);
        #if KIND == 0 || KIND == 5
          float gut = abs(vU.y - .5) * 2.;
          alb = vec3(.058, .061, .070) * (.70 + n0.r * .50 + n0.b * .18) * (.75 + n1.g * .5);
          pud = clamp(pud + smoothstep(.93, .99, gut) * .5, 0., 1.);
          wet = .62 + .38 * n1.g;
          #if KIND == 5
            float worn = smoothstep(.18, .5, n0.a * .6 + n1.r * .55);
            alb = mix(alb, vCol * .62, .35 + .65 * worn); wet *= .8; pud *= .5;
          #endif
        #elif KIND == 1
          vec2 g = abs(fract(p * 1.6667) - .5), tl = floor(p * 1.6667); float jt = smoothstep(.47, .495, max(g.x, g.y)) * near;
          alb = vec3(.165, .155, .142) * (.72 + n1.g * .45 + (h21(tl) - .5) * .14 * near) * (1. - .5 * jt); wet = .42 + .4 * n1.a; pud *= .8;
        #elif KIND == 2
          vec2 g = abs(fract(p * .8333) - .5), tl = floor(p * .8333); float jt = smoothstep(.482, .497, max(g.x, g.y)) * smoothstep(60., 12., dist);
          alb = vec3(.150, .142, .135) * (.7 + n1.g * .4 + (h21(tl) - .5) * .18) * (1. - .55 * jt); wet = .72 + .28 * n1.a;
        #elif KIND == 3
          float bl = texture2D(uNoise, p * vec2(3.1, 2.3)).r;
          alb = mix(vec3(.040, .062, .026), vec3(.074, .100, .044), n1.g) * (.45 + bl * .75 + n0.b * .5 * near); wet = .10; pud *= .25;
        #else
          float turf = smoothstep(.14, .34, n2.a + (n1.r - .5) * .12), bl = texture2D(uNoise, p * vec2(3.1, 2.3)).r; // mown verges and worn concrete
          alb = mix(vec3(.088, .085, .080) * (.7 + n1.g * .4 + n0.r * .25), mix(vec3(.040, .062, .026), vec3(.074, .100, .044), n1.g) * (.45 + bl * .75 + n0.b * .5 * near), turf); wet = .34; pud *= .5;
        #endif
        vec3 lamp = lampAt(vWP), E = uSkyA * 1.12 + lamp * 1.35 + movingLight(vWP, vec3(0., 1., 0.));
        vec3 c = alb * mix(1., .62, wet) * E;
        // the mirrored city: crisp in puddles, smeared into long streaks on wet tarmac
        float F = .022 + .978 * pow(1. - nv, 5.);
        vec2 s = gl_FragCoord.xy / uRes; s.y = 1. - s.y;
        vec2 gr = (n0.rb - .5) * near;
        s += gr * vec2(.006, .034) * (1. - pud * .8) + (n1.ga - .5) * vec2(.006, .012);
        if (pud > .25 && dist < 30.) s += ripple(p * 2.2) * .006 * pud * smoothstep(30., 8., dist);
        vec3 m0 = texture2D(uM0, s).rgb, m1 = texture2D(uM1, s).rgb, m2 = texture2D(uM2, s).rgb;
        float sharp = pud * .60 + .10;
        vec3 m = mix(mix(m2, m1, .52), m0, sharp);
        float gl = mix(wet * .62, 1., pud);
        float k = clamp(F * 1.35 + .060 * gl, 0., .92) * gl;
        #if KIND == 3
          k *= .10;
        #elif KIND == 4
          k *= mix(.30, .08, turf);
        #endif
        c = c * (1. - k * .6) + m * k * uMirrorOn + uSkyA * .55 * k * (1. - uMirrorOn);
        gl_FragColor = vec4(fogged(c, dist, 0.), 1.);
      }`,
  });
}

// ------------------------------------------------------------------ the bay: the same mirror, broken by wind ripples
export function bayMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: lightUniforms({ uM0: U.uM0, uM1: U.uM1, uM2: U.uM2, uMirrorOn: U.uMirrorOn }),
    vertexShader: 'varying vec3 vWP; void main() { vec4 w = modelMatrix * vec4(position, 1.); vWP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vWP; uniform sampler2D uM0, uM1, uM2; uniform float uMirrorOn;
      ${LIGHT}
      void main() {
        vec3 to = cameraPosition - vWP; float dist = length(to), nv = max(to.y / dist, .004); vec2 p = vWP.xz;
        vec2 w = (texture2D(uNoise, p * .055 + uTime * vec2(.012, .008)).ra + texture2D(uNoise, p * .021 - uTime * vec2(.006, .010)).ag + texture2D(uNoise, p * .31 + uTime * vec2(-.03, .02)).ra * .5) / 2.5 - .5;
        vec2 s = gl_FragCoord.xy / uRes; s.y = 1. - s.y;
        float am = mix(.10, .018, smoothstep(20., 500., dist));
        s += w * vec2(am * .35, am);
        float F = .02 + .98 * pow(1. - clamp(nv + w.y * .10, 0., 1.), 5.);
        vec3 m = mix(texture2D(uM1, s).rgb, texture2D(uM0, s).rgb, .55), body = vec3(.010, .026, .034) + vec3(.02, .035, .045) * max(0., w.x + w.y) * .6;
        m = mix(uSkyA * .62, m, uMirrorOn);
        vec3 c = mix(body, m, clamp(F * .9 + .06, 0., 1.)) + lampAt(vWP) * .012;
        gl_FragColor = vec4(fogged(c, dist, 0.), 1.);
      }`,
  });
}

// ------------------------------------------------------------------ the lamp map: every street lamp within 210 m, seen from above
export class LampMap {
  constructor(lamps) { // lamps: [x, z, r, g, b]
    this.size = 420; this.cell = 60; this.grid = new Map(); this.x = this.z = 1e9;
    for (const l of lamps) { const k = this.key(l[0], l[1]); (this.grid.get(k) || this.grid.set(k, []).get(k)).push(l); }
    this.rt = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: false });
    U.uLamp.value = this.rt.texture; U.uLampBox.value.set(0, 0, 1 / this.size);
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position);
    this.max = 3000; this.a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 2), 2); this.c = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3), 3);
    g.setAttribute('at', this.a); g.setAttribute('tint', this.c); this.geo = g;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { half_: { value: this.size / 2 } },
      vertexShader: 'attribute vec2 at; attribute vec3 tint; uniform float half_; varying vec2 vQ; varying vec3 vT; void main() { vQ = position.xy * 26.; vT = tint; gl_Position = vec4((at + vQ) / half_, 0., 1.); }',
      fragmentShader: 'varying vec2 vQ; varying vec3 vT; void main() { float r2 = dot(vQ, vQ) / 52.; float k = 1. / ((1. + r2) * sqrt(1. + r2)); k *= smoothstep(26., 14., length(vQ)); gl_FragColor = vec4(vT * k, 1.); }' }));
    m.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(m); this.cam = new THREE.Camera();
  }
  add(l) { const k = this.key(l[0], l[1]); (this.grid.get(k) || this.grid.set(k, []).get(k)).push(l); this.x = 1e9; } // one more lamp, after the start
  key(x, z) { return Math.floor(x / this.cell) * 100003 + Math.floor(z / this.cell); }
  update(renderer, x, z) {
    if (Math.hypot(x - this.x, z - this.z) < 35) return;
    const t = this.size / 512; this.x = Math.round(x / t) * t; this.z = Math.round(z / t) * t; U.uLampBox.value.set(this.x, this.z, 1 / this.size);
    let n = 0; const R = this.size / 2 + 26;
    for (let gx = this.x - R; gx < this.x + R + this.cell; gx += this.cell) for (let gz = this.z - R; gz < this.z + R + this.cell; gz += this.cell)
      for (const l of this.grid.get(this.key(gx, gz)) || []) { if (n >= this.max) break; this.a.setXY(n, l[0] - this.x, l[1] - this.z); this.c.setXYZ(n, l[2], l[3], l[4]); n++; }
    this.geo.instanceCount = n; this.a.needsUpdate = this.c.needsUpdate = true;
    renderer.setRenderTarget(this.rt); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(this.scene, this.cam); renderer.setRenderTarget(null);
  }
}
