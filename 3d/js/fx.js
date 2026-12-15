// Blue hour in the rain: sky, reflections, rain, the bay, bloom.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Water } from 'three/addons/objects/Water.js';
import { waterShapesGeometry, rand } from './city.js';

const SKY = { top: new THREE.Color(0x070d22), mid: new THREE.Color(0x1d2a52), low: new THREE.Color(0x5a3f66), glow: new THREE.Color(0x9a5a48) };
export const FOG = 0x2c2a44;

function skyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: SKY.top }, mid: { value: SKY.mid }, low: { value: SKY.low }, glow: { value: SKY.glow } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top, mid, low, glow; varying vec3 vP;
      void main(){ float h = vP.y; vec3 c = mix(low, mid, smoothstep(0.0, 0.25, h)); c = mix(c, top, smoothstep(0.25, 0.9, h));
      c += glow * pow(max(0.0, 1.0 - abs(h) * 6.0), 3.0) * 0.6; gl_FragColor = vec4(c, 1.0); }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(6000, 32, 16), mat); m.frustumCulled = false; m.renderOrder = -1;
  return m;
}

// reflections for wet roads and glass: the sky plus a ring of city glow
function environment(renderer) {
  const env = new THREE.Scene(); env.add(skyDome());
  for (let i = 0; i < 70; i++) {
    const a = rand() * Math.PI * 2, r = 300, h = 20 + rand() * 140;
    const b = new THREE.Mesh(new THREE.BoxGeometry(30 + rand() * 60, h, 30), new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(.08 + rand() * .55, .5, .25 + rand() * .35) }));
    b.position.set(Math.cos(a) * r, h / 2 - 10, Math.sin(a) * r); b.lookAt(0, h / 2, 0); env.add(b);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(env, .02).texture; pm.dispose();
  return tex;
}

function rainLines(count) {
  const g = new THREE.BufferGeometry(), P = new Float32Array(count * 6), E = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = rand() * 90, y = rand() * 50, z = rand() * 90;
    P.set([x, y, z, x, y, z], i * 6); E[i * 2] = 0; E[i * 2 + 1] = 1;
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('endp', new THREE.BufferAttribute(E, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { t: { value: 0 }, cam: { value: new THREE.Vector3() }, wind: { value: new THREE.Vector2(1.5, .8) } },
    vertexShader: `attribute float endp; uniform float t; uniform vec3 cam; uniform vec2 wind; varying float vA;
      void main(){ vec3 p = position; float fall = 28.0;
        p.y = mod(p.y - t * fall, 50.0); p.x = mod(p.x + wind.x * t - cam.x, 90.0) - 45.0 + cam.x; p.z = mod(p.z + wind.y * t - cam.z, 90.0) - 45.0 + cam.z;
        p.y += cam.y - 22.0; p += endp * vec3(wind.x * .045, 1.25, wind.y * .045); vA = 1.0 - endp * .7;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.62, 0.7, 0.85, 0.26 * vA); }',
  });
  const m = new THREE.LineSegments(g, mat); m.frustumCulled = false; m.renderOrder = 3;
  return m;
}

function waterNormals() { // tileable ripple normal map, drawn once
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N), hgt = new Float32Array(N * N);
  const waves = Array.from({ length: 14 }, () => ({ kx: Math.round(rand() * 8 - 4) || 1, kz: Math.round(rand() * 8 - 4) || 1, p: rand() * 6.28, a: .3 + rand() }));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let h = 0; for (const w of waves) h += w.a * Math.sin((w.kx * x + w.kz * y) / N * Math.PI * 2 + w.p);
    hgt[y * N + x] = h;
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = hgt[y * N + (x + 1) % N] - hgt[y * N + (x + N - 1) % N], dy = hgt[((y + 1) % N) * N + x] - hgt[((y + N - 1) % N) * N + x];
    const nx = -dx * .5, ny = -dy * .5, nz = 1, l = Math.hypot(nx, ny, nz), i = (y * N + x) * 4;
    img.data[i] = (nx / l * .5 + .5) * 255; img.data[i + 1] = (ny / l * .5 + .5) * 255; img.data[i + 2] = (nz / l * .5 + .5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function setupFx(renderer, scene, camera, C, q) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
  scene.background = new THREE.Color(FOG);
  scene.fog = new THREE.FogExp2(FOG, .00085);
  const sky = skyDome(); sky.scale.setScalar(.25); scene.add(sky); // 1.5 km round the camera: inside the view distance on low too
  scene.environment = environment(renderer); scene.environmentIntensity = .8;
  scene.add(new THREE.HemisphereLight(0x6b7cac, 0x2a2830, 1.6));
  const moon = new THREE.DirectionalLight(0x8a9ad0, .8); moon.position.set(-300, 500, -200); scene.add(moon);

  // the bay and the river: a real mirror on high quality, a glossy surface on low
  let water;
  const geo = waterShapesGeometry(C);
  // emissive: a dusk-sky tint, as the stored reflections are nearly black at water level
  const glossy = n => { n.repeat.set(60, 60); return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x0b1828, emissive: 0x322f4e, roughness: .12, metalness: .6, normalMap: n, normalScale: new THREE.Vector2(.4, .4), envMapIntensity: 1.5 })); };
  const addWater = () => { water.rotation.x = -Math.PI / 2; water.position.y = .05; scene.add(water); };
  if (q.mirror) {
    water = new Water(geo, { textureWidth: q.mirror, textureHeight: q.mirror, waterNormals: waterNormals(), sunDirection: new THREE.Vector3(-.3, .5, -.2).normalize(),
      sunColor: 0x8899cc, waterColor: 0x0a1a2c, distortionScale: 1.6, fog: true, alpha: 1 });
    water.material.uniforms.size.value = 3.5;
  } else water = glossy(waterNormals());
  addWater();

  const rain = rainLines(q.rain); scene.add(rain);

  // render through a multisampled target so edges stay smooth with bloom on (the bloom pass sizes itself to half the screen)
  const size = renderer.getSize(new THREE.Vector2()), pr = renderer.getPixelRatio();
  const target = (w, h, samples) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples });
  const composer = new EffectComposer(renderer, target(size.x * pr, size.y * pr, q.samples));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), .85, .55, .82);
  composer.addPass(bloom); composer.addPass(new OutputPass());
  composer.setSize(size.x, size.y);

  return {
    composer, bloom, rain,
    update(t, cam) {
      sky.position.copy(cam);
      rain.material.uniforms.t.value = t; rain.material.uniforms.cam.value.copy(cam);
      if (water.material.uniforms && water.material.uniforms.time) water.material.uniforms.time.value = t * .6;
      else if (water.material.normalMap) water.material.normalMap.offset.set(t * .004, t * .003);
    },
    resize(w, h) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); },
    // switch to low quality while running: no mirror, no multisampling, less rain (the caller sets the pixel ratio first)
    low(q, w, h) {
      if (water.material.uniforms) { const n = water.material.uniforms.normalSampler.value; scene.remove(water); water.material.dispose(); water = glossy(n); addWater(); }
      rain.geometry.setDrawRange(0, q.rain * 2);
      composer.reset(target(w, h, q.samples)); this.resize(w, h);
    },
  };
}
