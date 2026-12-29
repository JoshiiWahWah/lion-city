// Tyre smoke and road spray: soft puffs that take the colour of whatever lights are near them (lamps, tail lights, police bars).
import * as THREE from 'three';
import { NOMIRROR, LIGHT, lightUniforms } from './shade.js';

const rnd = Math.random;
export class Spray {
  constructor(scene, max) {
    this.max = max; this.list = [];
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position);
    const at = k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; };
    this.a = at('puff'); this.b = at('tint'); this.geo = g; // (x, y, z, size), (red glow or how sooty, spin, opacity, age 0 to 1)
    const m = this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: lightUniforms(),
      vertexShader: `attribute vec4 puff, tint; varying vec2 vQ; varying vec4 vT; varying vec3 vWP;
        void main() { vQ = position.xy; vT = tint; vec4 p = viewMatrix * vec4(puff.xyz, 1.); p.xy += position.xy * puff.w; vWP = (vec4(p.xyz - viewMatrix[3].xyz, 0.) * viewMatrix).xyz; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec2 vQ; varying vec4 vT; varying vec3 vWP; ${LIGHT}
        void main() { float r = length(vQ); if (r > 1.) discard; float c = cos(vT.y), s = sin(vT.y); vec2 q = mat2(c, -s, s, c) * vQ;
          float n = texture2D(uNoise, q * .21 + vT.y).a * .6 + texture2D(uNoise, q * .47 - vT.y * 2. + vT.w * .15).g * .4, a = smoothstep(1., .1, r + (n - .5) * .9) * vT.z;
          a *= smoothstep(.12, .75, vWP.y) * smoothstep(1.2, 4.5, length(cameraPosition - vWP)); if (a < .004) discard;
          vec3 l = uSkyA * .62 + uSkyB + lampAt(vWP) * .30 + movingLight(vWP, vec3(0., 1., 0.)) * .55 + (vT.x > 1. ? vec3(1., .40, .10) * vT.x * exp(-vT.w * 7.) : vec3(1., .05, .05) * max(vT.x, 0.) * exp(-vT.w * 2.6));
          if (vT.x > 1. || vT.x < 0.) l *= mix(1., .24, vT.x < 0. ? -vT.x : smoothstep(.05, .5, vT.w)); // above 1: fire, that turns to dark smoke; below 0: soot
          gl_FragColor = vec4(fogged(l * (.62 + .55 * n), length(cameraPosition - vWP), vWP.y), a); }` }));
    m.frustumCulled = false; m.renderOrder = 7; m.layers.set(NOMIRROR); scene.add(m);
  }
  add(x, y, z, vx, vy, vz, size, grow, life, alpha, red) { if (this.list.length >= this.max) this.list.shift(); this.list.push({ x, y, z, vx, vy, vz, size, grow, life, alpha, red, t: 0, spin: rnd() * 6.28, w: (rnd() - .5) * .7 }); }
  // cars near the camera throw up spray from wet roads; a sliding one burns its tyres
  update(dt, cars, cam) {
    for (const p of this.list) { p.t += dt / p.life; const k = Math.exp(-dt * 1.7); p.vx *= k; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt; p.spin += p.w * dt; }
    if (this.list.some(p => p.t >= 1)) this.list = this.list.filter(p => p.t < 1);
    for (const o of cars) {
      const d = Math.hypot(o.x - cam.x, o.z - cam.z); if (d > 75 || o.alt > 2) continue;
      const c = Math.cos(o.a), s = Math.sin(o.a), sp = Math.hypot(o.vx, o.vz), slip = Math.abs(-o.vx * s + o.vz * c), main = o.type === 'sports', red = o.mesh.userData.brake.visible ? .75 : .32;
      o.puff = (o.puff || 0) + dt * (sp > 7 ? Math.min(1, (sp - 7) / 22) * (main ? 34 : 16) : 0) + dt * Math.max(0, Math.min(1, (slip - 2.2) / 4)) * 42; const smoke = slip > 2.2;
      while (o.puff > 1) { o.puff--; const w = rnd() < .5 ? .78 : -.78, b = -1.5 - rnd() * .9, x = o.x + c * b - s * w, z = o.z + s * b + c * w;
        if (smoke) this.add(x, .35 + rnd() * .2, z, o.vx * .28 + (rnd() - .5) * 2, .5 + rnd() * .7, o.vz * .28 + (rnd() - .5) * 2, .55, 1.7 + rnd() * 1.2, 1.2 + rnd() * .9, .40, red * .22);
        else this.add(x, .30 + rnd() * .25, z, o.vx * .42 + (rnd() - .5) * 1.4, .35 + rnd() * .6, o.vz * .42 + (rnd() - .5) * 1.4, .35, 1.1 + rnd() * .8, .6 + rnd() * .5, Math.min(.30, .06 + sp * .0075), red); }
    }
    // farthest first, so the puffs blend properly
    const L = this.list; for (const p of L) p.d = (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2; L.sort((a, b) => b.d - a.d);
    for (let i = 0; i < L.length; i++) { const p = L[i]; this.a.setXYZW(i, p.x, p.y, p.z, p.size); this.b.setXYZW(i, p.red, p.spin, p.alpha * Math.min(1, p.t * 8) * (1 - p.t) ** 1.2, p.t); }
    this.geo.instanceCount = L.length; this.a.needsUpdate = this.b.needsUpdate = true; this.mesh.visible = L.length > 0;
  }
  clear() { this.list = []; }
}
