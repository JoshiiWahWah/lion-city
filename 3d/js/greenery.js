// Rain trees: spreading umbrella crowns made of leaf cards, lit from below by the street lamps. Detailed close to the camera, simpler far away.
import * as THREE from 'three';
import { U, LIGHT, lightUniforms } from './shade.js';

let seed = 5;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function leafTexture() {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  for (let i = 0; i < 900; i++) { // sprays of small leaflets, thinner towards the edge of the card
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 112, x = N / 2 + Math.cos(a) * r, y = N / 2 + Math.sin(a) * r * .92; if (rnd() < (r / 112) ** 3 * .75) continue;
    const v = 110 + rnd() * 145 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.save(); g.translate(x, y); g.rotate(rnd() * 6.28); g.beginPath(); g.ellipse(0, 0, 4 + rnd() * 5, 2 + rnd() * 2.4, 0, 0, 7); g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 2; return t;
}
function crown(cards, size) { // cards on a flattened dome; `normal` points out from the crown's heart so the shading is soft
  const P = [], N = [], UV = [], I = [], v = new THREE.Vector3(), e = new THREE.Euler(), m = new THREE.Matrix4();
  for (let k = 0; k < cards; k++) {
    const a = k * 2.39996 + rnd() * .4, t = (k + .5) / cards, R = 5.1 * Math.sqrt(t) * (.9 + rnd() * .2), cx = Math.cos(a) * R, cz = Math.sin(a) * R, cy = 6.1 + 2.3 * Math.sqrt(Math.max(0, 1 - (R / 5.9) ** 2)) + (rnd() - .5) * .9, s = size * (.8 + rnd() * .45);
    m.makeRotationFromEuler(e.set(-Math.PI / 2 + (rnd() - .5) * 1.5 + Math.sin(a) * .35, (rnd() - .5) * 1.3, rnd() * 6.28, 'XYZ')); const o = P.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { v.set(x * s / 2, y * s / 2, 0).applyMatrix4(m); P.push(cx + v.x, cy + v.y, cz + v.z); const n = new THREE.Vector3(cx + v.x, (cy + v.y - 5.4) * 1.6, cz + v.z).normalize(); N.push(n.x, n.y, n.z); UV.push((x + 1) / 2, (y + 1) / 2); }
    I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I); return g;
}
function wood(detail) { // a trunk that forks into spreading limbs
  const P = [], N = [], I = [], add = (a, b, r0, r1, n) => {
    const d = new THREE.Vector3().subVectors(b, a).normalize(), s = new THREE.Vector3(d.y, -d.x, .01).normalize(), t = new THREE.Vector3().crossVectors(d, s), o = P.length / 3;
    for (let i = 0; i <= n; i++) { const q = i / n * Math.PI * 2, c = Math.cos(q), w = Math.sin(q), nx = s.x * c + t.x * w, ny = s.y * c + t.y * w, nz = s.z * c + t.z * w; P.push(a.x + nx * r0, a.y + ny * r0, a.z + nz * r0, b.x + nx * r1, b.y + ny * r1, b.z + nz * r1); N.push(nx, ny, nz, nx, ny, nz); if (i) I.push(o + i * 2 - 2, o + i * 2, o + i * 2 - 1, o + i * 2 - 1, o + i * 2, o + i * 2 + 1); } };
  const V = (x, y, z) => new THREE.Vector3(x, y, z), f = V(.12, 3.1, .05); add(V(0, 0, 0), f, .38, .25, detail ? 7 : 4);
  if (detail) for (const [x, y, z] of [[2.7, 6.3, .8], [-2.1, 6.5, 1.7], [.4, 6.6, -2.8], [-1.4, 6.9, -1.2], [1.2, 7, 2.2]]) { const k = V(x * .42, 3.1 + (y - 3.1) * .62, z * .42); add(f, k, .20, .13, 5); add(k, V(x, y, z), .13, .05, 4); add(k, V(x * .5 - z * .5, y + .5, z * .5 + x * .5), .09, .04, 4); } // limbs rise, then spread and fork
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}

export function plantTrees(root, trees, byChunk, smooth) { // trees: [x, z]; returns update(camera), which swaps detail by distance
  const vs = `varying vec3 vWP, vN; varying vec2 vU; varying float vT; void main() { vec4 w = instanceMatrix * vec4(position, 1.); vT = fract(instanceMatrix[3].x * .37 + instanceMatrix[3].z * .73);
    w = modelMatrix * w; vWP = w.xyz; vN = normalize(mat3(instanceMatrix) * normal); vU = uv; gl_Position = projectionMatrix * viewMatrix * w; }`;
  const leaf = new THREE.ShaderMaterial({ side: THREE.DoubleSide, alphaToCoverage: smooth, uniforms: lightUniforms({ map: { value: leafTexture() } }), vertexShader: vs,
    fragmentShader: `varying vec3 vWP, vN; varying vec2 vU; varying float vT; uniform sampler2D map; ${LIGHT}
      void main() { if (inTheWay(vWP)) discard; vec4 t = texture2D(map, vU); ${smooth ? 'float a = (t.a - .42) / max(fwidth(t.a), .001) + .5; if (a < .05) discard;' : 'float a = 1.; if (t.a < .42) discard;'}
        vec3 n = normalize(vN), alb = mix(vec3(.015, .024, .010), vec3(.027, .034, .012), vT) * (.35 + t.r * 1.1), lp = lampAt(vWP);
        vec3 c = alb * (mix(uSkyB * .5, uSkyA * 1.05, smoothstep(-.35, 1., n.y)) + lp * 1.7 * (1. - .62 * max(n.y, 0.)) + movingLight(vWP, n) * 1.2);
        gl_FragColor = vec4(fogged(c, length(cameraPosition - vWP), vWP.y), a); }` });
  const bark = new THREE.ShaderMaterial({ uniforms: lightUniforms(), vertexShader: vs,
    fragmentShader: `varying vec3 vWP, vN; ${LIGHT} void main() { if (inTheWay(vWP)) discard; vec3 n = normalize(vN), alb = vec3(.037, .035, .032) * (.5 + texture2D(uNoise, vec2((vWP.x + vWP.z) * 1.6, vWP.y * .35)).r);
      gl_FragColor = vec4(fogged(alb * (mix(uSkyB, uSkyA, n.y * .4 + .35) + lampAt(vWP) * .8 + movingLight(vWP, n) * 1.3), length(cameraPosition - vWP), vWP.y), 1.); }` });
  const G = { near: [wood(true), crown(64, 2.7)], far: [wood(false), crown(10, 6.2)] }, B = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), SZ = 200;
  for (const list of byChunk(trees, t => t, SZ)) {
    const ox = (Math.floor(list[0][0] / SZ) + .5) * SZ, oz = (Math.floor(list[0][1] / SZ) + .5) * SZ, mats = list.map(([x, z]) => { const s = .78 + rnd() * .5; return new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), Q.setFromAxisAngle(Y, rnd() * 6.28), new THREE.Vector3(s, s * (.85 + rnd() * .25), s)); });
    const mk = geos => geos.map((g, i) => { const m = new THREE.InstancedMesh(g, i ? leaf : bark, list.length); mats.forEach((q, k) => m.setMatrixAt(k, q)); m.computeBoundingSphere(); root.add(m); return m; });
    B.push({ x: ox, z: oz, near: mk(G.near), far: mk(G.far) });
  }
  return cam => { for (const b of B) { const d = Math.hypot(cam.x - b.x, cam.z - b.z), n = d < 210; b.near[0].visible = b.near[1].visible = n; b.far[0].visible = !n && d < 520; b.far[1].visible = !n && d < 1500; } };
}
