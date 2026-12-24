// Overcast blue hour after the rain: the sky, the city mirrored in wet ground, the bay, and a film-style finish.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { waterShapesGeometry, rand } from './city.js';
import { U, LIGHT, lightUniforms, noiseTexture, bayMaterial, LampMap, MIRROR_Y, NOMIRROR, ONLYMIRROR } from './shade.js';

const SKY = /* glsl */`
  vec3 skyCol(vec3 d) { // broken cloud, darker overhead, a pale band low down where the last daylight comes through
    float h = max(d.y, 0.); vec2 p = d.xz / (h + .22);
    float a = texture2D(uNoise, p * .050 + .13).g, b = texture2D(uNoise, p * .12 + a * .05).g, c = texture2D(uNoise, p * .31 + b * .03).a;
    float n = smoothstep(.22, .78, a * .52 + b * .32 + c * .16);
    vec3 col = mix(vec3(.098, .185, .275), vec3(.235, .395, .545), n);
    col *= mix(1.06, .74, smoothstep(.25, 1., h));
    col = mix(col, vec3(.160, .232, .310), exp(-h * 5.5) * .80);
    return col;
  }`;

function skyDome() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { uNoise: U.uNoise, uFogC: U.uFogC, uBolt: U.uBolt },
    vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform sampler2D uNoise; uniform vec3 uFogC; uniform float uBolt; ${SKY}
      void main() { vec3 d = normalize(vD), s = skyCol(d); gl_FragColor = vec4(mix(uFogC, s + uBolt * (s * 1.5 + vec3(.05, .06, .10)), smoothstep(-.01, .11, d.y)), 1.); }` }));
  m.frustumCulled = false; m.renderOrder = 5; // after the buildings, so hidden sky costs nothing
  return m;
}

// what glass, paint and wet skin mirror: the sky over a generic skyline with lit windows
function environment(renderer) {
  const sc = new THREE.Scene(), m = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { uNoise: U.uNoise }, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 vD; uniform sampler2D uNoise; ${SKY}
      float h1(float n) { return fract(sin(n * 127.1) * 43758.5); } float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
      void main() { vec3 d = normalize(vD); float az = atan(d.z, d.x) * 9.5493, i = floor(az), top = .10 + .36 * pow(h1(i + 61.), 2.2);
        vec3 c = skyCol(d);
        if (d.y < top) { c = vec3(.020, .030, .042) + .05 * vec3(.5, .8, 1.) * step(.6, h1(i + 9.)); vec2 w = vec2(floor(az * 9.), floor(d.y * 70.)); if (h2(w) < .22) c = vec3(.95, .70, .42) * (.4 + h2(w + 3.)); }
        if (d.y < .035) c = mix(vec3(.030, .036, .045), vec3(1.4, .85, .40), step(.80, h2(vec2(floor(az * 5.), 1.))) * step(.004, d.y));
        if (d.y < 0.) c = mix(vec3(.030, .038, .050), vec3(.012, .015, .020), smoothstep(0., -.5, d.y));
        gl_FragColor = vec4(c, 1.); }` }));
  sc.add(m);
  const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  new THREE.CubeCamera(1, 100, cube).update(renderer, sc);
  const pm = new THREE.PMREMGenerator(renderer), tex = pm.fromScene(sc, .01).texture; pm.dispose(); m.geometry.dispose(); m.material.dispose();
  U.uEnv.value = cube.texture;
  return tex;
}

function rainLines(count) {
  const g = new THREE.BufferGeometry(), P = new Float32Array(count * 6), E = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = rand() * 60, y = rand() * 36, z = rand() * 60;
    P.set([x, y, z, x, y, z], i * 6); E[i * 2] = 0; E[i * 2 + 1] = 1;
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('endp', new THREE.BufferAttribute(E, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: lightUniforms({ t: U.uTime, cam: { value: new THREE.Vector3() }, wind: { value: new THREE.Vector2(1.5, .8) } }),
    vertexShader: `attribute float endp; uniform float t; uniform vec3 cam; uniform vec2 wind; varying float vA; varying vec3 vWP;
      void main() { vec3 p = position;
        p.y = mod(p.y - t * 17., 36.); p.x = mod(p.x + wind.x * t - cam.x, 60.) - 30. + cam.x; p.z = mod(p.z + wind.y * t - cam.z, 60.) - 30. + cam.z;
        p.y += cam.y - 14.; p += endp * vec3(wind.x * .03, .55, wind.y * .03); vWP = p; vA = (1. - endp * .7) * smoothstep(1.5, 5., length(p - cam));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `varying float vA; varying vec3 vWP; ${LIGHT} void main() { gl_FragColor = vec4((uSkyA * .55 + lampAt(vWP) * .8 + movingLight(vWP, vec3(0., 1., 0.)) * .5) * .085 * vA, 1.); }`,
  });
  const m = new THREE.LineSegments(g, mat); m.frustumCulled = false; m.renderOrder = 8; m.layers.set(NOMIRROR);
  return m;
}

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (uniforms, fragmentShader, extra = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + fragmentShader, depthTest: false, depthWrite: false, ...extra }));

export function setupFx(renderer, scene, camera, C, q, lamps) {
  renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = true;
  U.uNoise.value = noiseTexture();
  scene.background = null;
  scene.environment = environment(renderer); scene.environmentIntensity = 1;
  const sky = skyDome(); scene.add(sky);
  camera.layers.enable(NOMIRROR);

  const water = new THREE.Mesh(waterShapesGeometry(C), bayMaterial()); water.rotation.x = -Math.PI / 2; water.position.y = .05; water.layers.set(NOMIRROR); scene.add(water);
  const rain = rainLines(q.rain); scene.add(rain);
  const lampMap = new LampMap(lamps);

  // small-format HDR targets (4 bytes a pixel) keep integrated graphics moving
  const HDR = { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, depthBuffer: false };
  const size = new THREE.Vector2(), ires = new THREE.Vector2();
  let scale = 1, main = null, /* share of the screen's pixels drawn; main.js adjusts it to hold the frame rate */ mir = [], down = [], first = true;
  const mirCam = new THREE.PerspectiveCamera(); mirCam.matrixAutoUpdate = false; mirCam.layers.set(0); mirCam.layers.enable(ONLYMIRROR);
  const FLIP = new THREE.Matrix4().makeScale(1, -1, 1), MIR = new THREE.Matrix4().makeScale(1, -1, 1).setPosition(0, 2 * MIRROR_Y, 0);

  function alloc() {
    for (const t of [main, ...mir, ...down]) if (t) t.dispose();
    renderer.getDrawingBufferSize(size); const w = Math.max(64, Math.round(size.x * scale)), h = Math.max(64, Math.round(size.y * scale)); ires.set(w, h);
    main = new THREE.WebGLRenderTarget(w, h, { ...HDR, depthBuffer: true, samples: q.samples, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    const mk = (d, depth) => new THREE.WebGLRenderTarget(Math.max(8, Math.round(w / d)), Math.max(8, Math.round(h / d)), { ...HDR, depthBuffer: !!depth });
    const r = q.mirror; mir = r ? [mk(r, true), mk(r * 2), mk(r * 3)] : [];
    U.uM0.value = r ? mir[0].texture : null; U.uM1.value = r ? mir[1].texture : null; U.uM2.value = r ? mir[2].texture : null; U.uMirrorOn.value = r ? 1 : 0;
    down = []; for (let i = 0, d = 2; i < 6; i++, d *= 2) down.push(mk(d));
  }
  renderer.getDrawingBufferSize(size); scale = Math.max(.6, Math.min(1, Math.sqrt(2.2e6 / (size.x * size.y)))); // big screens start a little softer and sharpen if there's time to spare
  alloc();

  // stretch the mirror image up and down: wet tarmac turns lamps into long streaks
  const smear = pass({ t: { value: null }, r: { value: .05 }, px: { value: 1 } }, `uniform sampler2D t; uniform float r, px;
    void main() { vec3 s = vec3(0.); float w = 0.; for (int i = -7; i <= 7; i++) { float f = float(i) / 7., k = exp(-f * f * 2.6); vec2 o = vec2(px * (mod(float(i + 8), 3.) - 1.), f * r); s += texture2D(t, vUv + o).rgb * k; w += k; } gl_FragColor = vec4(s / w, 1.); }`);
  const bright = pass({ t: { value: null }, d: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 d;
    vec3 f(vec2 o) { vec3 c = min(texture2D(t, vUv + o * d).rgb, vec3(24.)); float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.55, 1.6, l); return c / (1. + l * .25); }
    void main() { gl_FragColor = vec4((f(vec2(-1.)) + f(vec2(1., -1.)) + f(vec2(-1., 1.)) + f(vec2(1.))) * .25 * 1.6, 1.); }`);
  const shrink = pass({ t: { value: null }, d: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 d;
    void main() { vec3 c = texture2D(t, vUv).rgb * .25; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1. : 1., i % 2 == 0 ? -1. : 1.); c += texture2D(t, vUv + o * d).rgb * .125 + texture2D(t, vUv + o * d * 2.).rgb * .0625; } gl_FragColor = vec4(c, 1.); }`);
  const grow = pass({ t: { value: null }, d: { value: new THREE.Vector2() }, k: { value: 1 } }, `uniform sampler2D t; uniform vec2 d; uniform float k;
    void main() { vec3 c = texture2D(t, vUv).rgb * .25; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1. : 1., i % 2 == 0 ? -1. : 1.); c += texture2D(t, vUv + o * d).rgb * .0625 + texture2D(t, vUv + (i < 2 ? vec2(o.y, 0.) : vec2(0., o.y)) * d).rgb * .125; } gl_FragColor = vec4(c * k, 1.); }`,
    { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const fin = pass({ tC: { value: null }, tB: { value: null }, tD: { value: null }, inv: { value: new THREE.Matrix4() }, prev: { value: new THREE.Matrix4() }, box: { value: new THREE.Matrix4() }, boxS: { value: new THREE.Vector3(2.7, 2, 1.35) },
    r: { value: new THREE.Vector2() }, amt: { value: 0 }, time: U.uTime, flash: { value: 0 } }, `
    uniform sampler2D tC, tB, tD; uniform mat4 inv, prev, box; uniform vec3 boxS; uniform vec2 r; uniform float amt, time;
    vec3 film(vec3 x) { return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    void main() {
      vec2 px = 1. / r; vec3 c = texture2D(tC, vUv).rgb;
      #if BLUR > 0
      float d = texture2D(tD, vUv).r; vec4 w = inv * vec4(vUv * 2. - 1., d * 2. - 1., 1.); w /= w.w;
      vec4 q = prev * w; vec2 v = (vUv - (q.xy / q.w * .5 + .5)) * amt; vec3 b = abs((box * vec4(w.xyz, 1.)).xyz);
      if (b.x < boxS.x && b.y < boxS.y && b.z < boxS.z) v = vec2(0.); // you and your car stay sharp; the street streaks past
      float L = length(v); v *= min(1., .055 / max(L, 1e-5));
      if (L > .0008) { float j = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584)))) - .5, n = 1.;
        for (int i = 0; i < BLUR; i++) { vec2 o = vUv + v * ((float(i) + j) / float(BLUR) - .5); float k = step(d - .0006, texture2D(tD, o).r); c += texture2D(tC, o).rgb * k; n += k; } c /= n; }
      else
      #endif
      { vec3 a = texture2D(tC, vUv + vec2(px.x, 0.)).rgb + texture2D(tC, vUv - vec2(px.x, 0.)).rgb + texture2D(tC, vUv + vec2(0., px.y)).rgb + texture2D(tC, vUv - vec2(0., px.y)).rgb;
        c = max(c + clamp((c - a * .25) * .32, -.12, .12), 0.); }
      c += texture2D(tB, vUv).rgb;
      vec2 e = vUv - .5; c *= 1. - dot(e, e) * .78;
      c = film(c * 1.02);
      float l = dot(c, vec3(.3, .59, .11));
      c = mix(vec3(l), c, 1.08); c *= mix(vec3(.90, 1.0, 1.10), vec3(1.03, 1., .965), smoothstep(.06, .62, l)); // teal shadows, warm lights
      c = pow(max(c, 0.), vec3(1. / 2.2)); c = mix(c, c * c * (3. - 2. * c), .22);
      float g = fract(sin(dot(gl_FragCoord.xy + fract(time) * 91., vec2(12.9898, 78.233))) * 43758.5453) - .5; c += g * .026 * (1.15 - l);
      gl_FragColor = vec4(c, 1.); }`, { defines: { BLUR: q.blur } });

  const VP = new THREE.Matrix4(), PV = new THREE.Matrix4(), lastPos = new THREE.Vector3();
  function mirror() {
    camera.updateMatrixWorld(); mirCam.projectionMatrix.copy(camera.projectionMatrix); mirCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    mirCam.matrix.multiplyMatrices(MIR, camera.matrixWorld).multiply(FLIP); mirCam.matrix.decompose(mirCam.position, mirCam.quaternion, mirCam.scale); mirCam.matrixWorld.copy(mirCam.matrix); mirCam.matrixWorldInverse.copy(mirCam.matrixWorld).invert();
    renderer.setRenderTarget(mir[0]); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, mirCam);
    const su = smear.material.uniforms;
    su.t.value = mir[0].texture; su.r.value = .050; su.px.value = .7 / mir[0].width; renderer.setRenderTarget(mir[1]); smear.render(renderer);
    su.t.value = mir[1].texture; su.r.value = .165; su.px.value = 1.2 / mir[1].width; renderer.setRenderTarget(mir[2]); smear.render(renderer);
  }
  return {
    rain, water, lampMap, get scale() { return scale; }, get res() { return ires; },
    setScale(s) { scale = s; alloc(); },
    update(t) { const q = t - this.boltT, b = q >= 0 && q < .9 ? this.boltV * (Math.exp(-q * 11) + .75 * Math.exp(-((q - .2) ** 2) * 420)) : 0; U.uTime.value = t; if (b !== U.uBolt.value) { U.uBolt.value = b < .01 ? 0 : b; U.uSkyA.value.setRGB(.205, .335, .455).multiplyScalar(1 + U.uBolt.value * 1.1); } },
    boltT: -9, boltV: 0, bolt(v, t) { this.boltV = v; this.boltT = t; }, // lightning inside the cloud: the sky and the ground brighten twice, briefly
    // subject: the mesh that stays sharp under motion blur (your car, or you on foot)
    render(dt, subject, bx) {
      rain.material.uniforms.cam.value.copy(camera.position);
      lampMap.update(renderer, camera.position.x, camera.position.z);
      U.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / ires.y;
      if (mir.length) { const p = U.uPx.value; U.uPx.value = p * q.mirror; U.uRes.value.set(mir[0].width, mir[0].height); mirror(); U.uPx.value = p; }
      U.uRes.value.copy(ires);
      renderer.setRenderTarget(main); renderer.setClearColor(U.uFogC.value, 1); renderer.clear(); renderer.render(scene, camera);
      const bu = bright.material.uniforms; bu.t.value = main.texture; bu.d.value.set(.9 / ires.x, .9 / ires.y); renderer.setRenderTarget(down[0]); bright.render(renderer);
      for (let i = 1; i < down.length; i++) { const u = shrink.material.uniforms; u.t.value = down[i - 1].texture; u.d.value.set(1 / down[i - 1].width, 1 / down[i - 1].height); renderer.setRenderTarget(down[i]); shrink.render(renderer); }
      renderer.autoClear = false;
      const K = [.55, .75, .85, .9, 1];
      for (let i = down.length - 1; i > 0; i--) { const u = grow.material.uniforms; u.t.value = down[i].texture; u.d.value.set(1 / down[i].width, 1 / down[i].height); u.k.value = K[i - 1]; renderer.setRenderTarget(down[i - 1]); grow.render(renderer); }
      renderer.autoClear = true;
      VP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const fu = fin.material.uniforms; fu.tC.value = main.texture; fu.tB.value = down[0].texture; fu.tD.value = main.depthTexture; fu.r.value.copy(ires); fu.inv.value.copy(VP).invert();
      const cut = first || lastPos.distanceTo(camera.position) > 12; fu.prev.value.copy(cut ? VP : PV); fu.amt.value = cut ? 0 : Math.min(2.6, .021 / Math.max(dt, .004)); first = false;
      if (subject) { fu.box.value.copy(subject.matrixWorld).invert(); fu.boxS.value.copy(bx); }
      PV.copy(VP); lastPos.copy(camera.position);
      renderer.setRenderTarget(null); fin.render(renderer);
    },
    resize() { alloc(); },
    // switch to low quality while running
    low(nq) { q = nq; rain.geometry.setDrawRange(0, q.rain * 2); fin.material.defines.BLUR = q.blur; fin.material.needsUpdate = true; alloc(); },
  };
}
