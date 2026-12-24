// People's bodies: real human shapes (made by tools/make_people.py from MakeHuman's CC0 body) in clothes, walked by the vertex shader.
// A person faces +x, feet at y = 0, about 1.75 m tall. One geometry serves a whole crowd: who they are, what they wear, the colours
// and the stride all come from each instance. human.js draws them; wardrobe.js decides who wears what.
import * as THREE from 'three';
import { lit, NOMIRROR } from './shade.js';

// what can be switched on for a person, one bit each (the same list as PARTS in tools/make_people.py)
export const PART = Object.fromEntries(['body', 'forearm', 'calf', 'foot', 'tee', 'collar', 'long', 'legs', 'shorts', 'shoes', 'slides', 'hairA', 'hairB', 'hairC', 'cap', 'glasses', 'pack', 'bag', 'card', 'phone', 'skirt', 'longskirt', 'scarf'].map((n, i) => [n, 2 ** i]));
export const wear = (...names) => names.reduce((m, n) => m + PART[n], 0);
const MW = 2048, sets = {}; // width of the shape texture; the bodies by name

// people.bin: a JSON head, then plain arrays. Every body keeps one shape texture: a row per person it can be, then blink, talk and fist
export async function loadBodies(zipped) {
  const buf = await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), at = 4 + n, KIND = { f4: Float32Array, i2: Int16Array, i1: Int8Array, u1: Uint8Array, u2: Uint16Array };
  for (const [name, A] of Object.entries(head.sets)) {
    const get = k => { // 16-bit numbers are kept as steps, value by value, low bytes first
      const [t, off, shape] = A[k], n = shape.reduce((a, b) => a * b, 1); if (t !== 'i2' && t !== 'u2') return new KIND[t](buf, at + off, n);
      const b = new Uint8Array(buf, at + off, n * 2), out = new KIND[t](n), w = shape.length > 1 ? shape.at(-1) : 1; let v = 0; for (let k = 0, i = 0; k < w; k++) for (let j = k; j < n; j += w, i++) out[j] = v = v + b[i] + b[i + n] * 256 & 65535; return out; }, pos = get('pos'), nv = pos.length / 3, who = A.ident[2][0], rows = who + 3, h = Math.ceil(nv * rows / MW), T = new Int16Array(MW * h * 4); T.set(get('ident'));
    ['blink', 'talk', 'fist'].forEach((k, r) => { if (!A[k + 'I']) return; const I = get(k + 'I'), D = get(k + 'D'); for (let i = 0; i < I.length; i++) { const o = ((who + r) * nv + I[i]) * 4; T[o] = D[i * 3]; T[o + 1] = D[i * 3 + 1]; T[o + 2] = D[i * 3 + 2]; } });
    const tex = new THREE.DataTexture(T, MW, h, THREE.RGBAIntegerFormat, THREE.ShortType); tex.internalFormat = 'RGBA16I'; tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.unpackAlignment = 1; tex.needsUpdate = true;
    sets[name] = { pos: Float32Array.from(pos, v => v / 32767 * 2), info: get('info'), aux: get('aux'), idx: get('idx'), who, nv, uni: { uShape: { value: tex }, uSize: { value: new THREE.Vector2(nv, who) }, uFace: { value: new THREE.Vector3(...get('face')) } } };
  }
}
export const bodyUniforms = name => sets[name].uni;
export function bodyGeometry(name) {
  const s = sets[name], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3)); g.setAttribute('normal', g.attributes.position); /* each person's own come from the shape texture */ g.setAttribute('aI', new THREE.BufferAttribute(s.info, 4)); g.setAttribute('aX', new THREE.BufferAttribute(s.aux, 4, true)); g.setIndex(new THREE.BufferAttribute(s.idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 1.6); return g;
}
// who a person is: between body a and body b, t of the way
export const between = (a, b, t) => a + b * 16 + Math.floor(t * 255) * 256;

// how an arm holds an umbrella, and where that puts the hand (root frame)
const UP = .55, BENT = 1.75;
// where a hand is for a shoulder and elbow angle, and how far the arm swings in across the body (side: 1 right, -1 left)
export function handAt(sh, el, side = 1, across = 0) {
  const x = Math.sin(sh) * .28 + Math.sin(sh + el) * .35, z = .060, c = Math.cos(across), s = Math.sin(across);
  return [x * c + z * s - .004, 1.40 - Math.cos(sh) * .28 - Math.cos(sh + el) * .35, side * (.166 + z * c - x * s)];
}
// what the arms are doing: whole numbers for iP's last value; the part after the point is how far through a swing (SWING) it is
export const POSES = { umbrella: 1, pistol: 2, rifle: 3, carry: 4, swing: 5, ride: 6, dance: 7, tray: 8, sit: 9, chute: 10, wave: 11, hold: 12, leap: 13, phone: 14 };
export const GRIP = { pistol: [1.50, .06, .22], rifle: [.25, 2.0, .42], carry: [.30, 1.0, .25], hold: [.20, .95, 0], swing: q => [2.45 - 1.90 * q, .75 - .63 * q, -.25 + .80 * q] }; // the right arm's shoulder, elbow and across, for the weapon models
export const HAND = [Math.sin(UP) * .28 + Math.sin(UP + BENT) * .35, 1.40 - Math.cos(UP) * .28 - Math.cos(UP + BENT) * .35, -.226];

const POSE = /* glsl */`
  attribute vec4 aI, aX; varying vec3 vR, vCol, vAcc; varying vec4 vX; varying float vMat; varying vec3 vWho;
  #ifdef USE_INSTANCING
    attribute vec4 iA, iB, iC, iD, iP, iQ;
  #else
    uniform vec4 iA, iB, iC, iD, iP, iQ;
  #endif
  uniform highp isampler2D uShape; uniform vec2 uSize; uniform float uTime;
  const vec3 ACC[16] = vec3[16](vec3(.80, .79, .76), vec3(.015, .015, .018), vec3(.022, .035, .10), vec3(.33, .02, .03), vec3(.05, .13, .07), vec3(.55, .42, .28), vec3(.42, .16, .25), vec3(.20, .30, .45), vec3(.62, .40, .05), vec3(.12, .12, .13), vec3(.30, .24, .42), vec3(.02, .16, .18), vec3(.45, .43, .40), vec3(.10, .06, .035), vec3(.50, .10, .03), vec3(.62, .52, .48));
  ivec4 shapeAt(int row) { int i = gl_VertexID + row * int(uSize.x); return texelFetch(uShape, ivec2(i & 2047, i >> 11), 0); }
  vec3 octo(int w) { w += 32768; vec2 o = (vec2(float(w >> 8), float(w & 255)) - 128.) / 127.; vec3 v = vec3(o, 1. - abs(o.x) - abs(o.y)); if (v.z < 0.) v.xy = (1. - abs(v.yx)) * vec2(v.x >= 0. ? 1. : -1., v.y >= 0. ? 1. : -1.); return normalize(v); }
  void turn(inout vec3 p, inout vec3 n, vec2 at, float a) { float c = cos(a), s = sin(a); mat2 m = mat2(c, s, -s, c); p.xy = m * (p.xy - at) + at; n.xy = m * n.xy; }
  void spin(inout vec3 p, inout vec3 n, vec2 at, float a) { float c = cos(a), s = sin(a); mat2 m = mat2(c, -s, s, c); p.xz = m * (p.xz - at) + at; n.xz = m * n.xz; }
  // iP: stride phase, stride size, run (0 to 1), and what the arms (and seated legs) are doing: POSES above. iQ: what they wear, who they are, a number of their own (+ 1 inside a shop), cloth pattern (+ .5 while talking)
  void legs(float f, float A, float run, float W, bool second, out float th, out float kn) {
    float k = max(0., cos(f + .45)); th = A * sin(f) + run * .14; kn = k * k * (A * 1.35 + run * .75) + A * .10 + run * .18;
    if (W == 6.) { th = 1.12; kn = 1.42; } else if (W == 9.) { th = 1.48; kn = 1.50; } else if (W == 10.) { th = .30; kn = .55; } else if (W == 13.) { th = second ? -.35 : 1.15; kn = second ? .85 : 1.25; } else if (W == 7.) { th += .16 * max(0., sin(f)); kn += .34 * max(0., sin(f)); }
  }
  void pose(inout vec3 p, inout vec3 n) {
    float L = aI.x, w = aI.w / 255., m = aI.y, ph = iP.x, A = iP.y, run = iP.z, y = p.y, W = floor(iP.w + .001), q = iP.w - W, own = iQ.z * 6.2832, idle = max(0., 1. - A * 6.) * (W == 6. || W == 9. || W == 10. || W == 13. ? 0. : 1.); bool second = L == 2. || L == 4.;
    float th, kn, up = smoothstep(.86, 1.16, y), hips = 0.;
    if (L == 1. || L == 2.) { legs(second ? ph + 3.14159 : ph, A, run, W, second, th, kn);
      if (m != 1.) turn(p, n, vec2(-.008, .08), -(th - kn) * .55 * smoothstep(.135, .075, y)); turn(p, n, vec2(0., .50), -kn * smoothstep(.58, .42, y)); turn(p, n, vec2(0., .92), th * w); up *= 1. - w; }
    else if (L == 6.) { float t1, t2, k1, k2, s = smoothstep(-.11, .11, p.z), f = smoothstep(-.09, .09, p.x); legs(ph, A, run, W, false, t1, k1); legs(ph + 3.14159, A, run, W, true, t2, k2); float lo = min(t1 - k1 * .6, t2 - k2 * .6), hi = max(t1, t2), a = mix(mix(t2, t1, s), mix(lo, hi, f), .72); turn(p, n, vec2(0., .92), a * w * mix(1., .8, smoothstep(.5, .15, y))); up *= 1. - w; }
    else if (L == 3. || L == 4.) { float f = second ? ph : ph + 3.14159, sw = sin(f), sh = A * .72 * sw - run * .10, el = .20 + A * .30 + A * .35 * max(0., sw) + run * 1.15, ac = 0.; el += idle * .10 * (.5 + .5 * sin(own * 3.));
      if (W == 1.) { if (second) { sh = UP; el = BENT; } }
      else if (W == 2.) { if (!second) { sh = PISTOL0; el = PISTOL1; ac = PISTOL2; } }
      else if (W == 3.) { sh = second ? 1.35 : RIFLE0; el = second ? .15 : RIFLE1; ac = second ? .44 : RIFLE2; }
      else if (W == 4.) { sh = second ? .62 : CARRY0; el = second ? .62 : CARRY1; ac = second ? .55 : CARRY2; }
      else if (W == 5.) { if (!second) { sh = mix(2.45, .55, q); el = mix(.75, .12, q); ac = mix(-.25, .55, q); } }
      else if (W == 6.) { sh = .98; el = .30; ac = .10; }
      else if (W == 7.) { sh = 1.25 + .75 * sin(ph + (second ? 1.6 : 0.)); el = 1.05 + .45 * sin(ph * .5 + (second ? 0. : 2.)); ac = -.15; }
      else if (W == 8.) { if (second) { sh = .20; el = 1.38; } }
      else if (W == 9.) { sh = .55; el = .85; ac = .25; }
      else if (W == 13.) { sh = second ? 1.25 : -.75; el = .95; ac = -.12; }
      else if (W == 10.) { sh = 2.75; el = .18; ac = -.10; }
      else if (W == 12.) { if (!second) { sh = HOLD0; el = HOLD1; } }
      else if (W == 14.) { if (!second) { sh = .40; el = 1.72; ac = .55; } } // looking at a phone
      else if (W == 11.) { if (second) { sh = 2.35 + .12 * sin(ph); el = .55 + .35 * sin(ph); } }
      turn(p, n, vec2(0., 1.12), el * smoothstep(1.20, 1.04, y)); turn(p, n, vec2(-.004, 1.40), sh * w);
      if (ac != 0.) { float g = second ? -1. : 1.; spin(p, n, vec2(-.004, .166 * g), ac * g * w); }
    } // hands keep their place when the body leans: weapons and handlebars are put where handAt says
    // the trunk: lean, shoulders against the hips, a breath, the weight on one leg, a look round
    float neck = smoothstep(1.46, 1.57, y) * step(L, .5), t = sin(ph) * A * .20;
    p.x += (.0035 * sin(uTime * 1.7 + own)) * smoothstep(1.0, 1.25, y) * smoothstep(1.45, 1.3, y) * step(L, .5);
    if (neck > 0.) { float look = idle * .55 * sin(uTime * .31 + own) * sin(uTime * .23 + own * 2.) - t * .8; if (W == 14.) { look = .12; turn(p, n, vec2(-.01, 1.50), -.38 * neck); } spin(p, n, vec2(-.004, 0.), look * neck); }
    turn(p, n, vec2(0., .92), -(run * .17 + A * .03 + (W == 6. ? .30 : 0.)) * up); spin(p, n, vec2(0.), t * smoothstep(.95, 1.35, max(y, up * 1.4)) - t * .45 * smoothstep(.70, .92, y) * smoothstep(1.1, .95, y) * step(L, 2.5));
    p.z += (idle * .018 * sin(uTime * .42 + own * 5.) + A * .030 * cos(ph)) * smoothstep(.0, .9, max(y, up));
    p.y -= .84 * (1. - cos(A * sin(ph))) - run * .05 * abs(cos(ph));
  }`.replace(/\b(UP|BENT|(PISTOL|RIFLE|CARRY|HOLD)([012]))\b/g, (s, a, g, i) => (g ? GRIP[g.toLowerCase()][i] : { UP, BENT }[s]).toFixed(3));
const LOOK = /* glsl */`{
  float m = floor(vMat + .5), ro = .86, h = 0., ao = vX.z, own = fract(vWho.x); vec3 col = vCol, r = vR, glow = vec3(0.);
  if (m == 0. || m == 1. || m == 11. || m == 13.) { // cloth
    if (m > 10.) col = vAcc;
    #ifndef FINE
      else col = mix(vec3(dot(col, vec3(.3, .55, .15))), col, .74) * .86; // the crowd dresses quieter than its palette
    #endif
    float st = m == 0. ? floor(vWho.y + .001) : 0., u = r.z + r.x * .55, front = step(.035, r.x), g = texture2D(uNoise, vec2(u * .9, r.y * .55)).a, g2 = texture2D(uNoise, vec2(u, r.y * .6) * 1.9).g; bool button = st >= 8.; if (button) st -= 8.;
    if (st == 1.) col = mix(col, vAcc, smoothstep(.02, .0, abs(fract(r.y * 21.) - .5) - .22) * .9);
    else if (st == 2.) { vec2 q = abs(fract(vec2(u, r.y) * vec2(17., 15.)) - .5); col = mix(col, vAcc, (smoothstep(.02, .0, q.x - .11) + smoothstep(.02, .0, q.y - .11)) * .40); }
    else if (st == 3. && r.x > .04) { vec2 q = vec2(r.z, r.y - 1.255); float b = own * 7.; float s = b < 2.5 ? smoothstep(.003, -.003, length(q * vec2(1., 1.1)) - .055) - smoothstep(.003, -.003, length(q * vec2(1., 1.1) - vec2(.012, .010)) - .036) : b < 5. ? smoothstep(.003, -.003, max(abs(q.x) - .072, abs(q.y - .02) - .019)) * step(.30, texture2D(uNoise, vec2(q.x * 1.6 + own, .3 + own)).b) + smoothstep(.003, -.003, max(abs(q.x) - .05, abs(q.y + .015) - .005)) : smoothstep(.004, -.004, abs(q.x) * .9 + abs(q.y) - .062) * step(.45, fract((q.x + q.y) * 34.)); col = mix(col, vAcc, clamp(s, 0., 1.) * .92); }
    else if (st == 4.) col = mix(col, vAcc, smoothstep(1.262, 1.265, r.y));
    else if (st == 5.) { vec2 q = vec2(u, r.y) * 13., c = floor(q); vec4 k = texture2D(uNoise, (c + .5) / 256. * 7.3 + own); q = fract(q) - .5 - (k.bg - .5) * .35; float a = atan(q.y, q.x) + k.r * 6.; col = mix(col, vAcc, smoothstep(.03, -.03, length(q) - .27 - .09 * cos(a * 5.))); col = mix(col, vec3(.55, .42, .10), smoothstep(.02, -.02, length(q) - .08)); }
    else if (st == 6.) col = mix(col, vAcc, smoothstep(.10, .02, abs(fract(u * 42.) - .5)) * .45);
    else if (st == 7.) col = mix(col, vAcc, front * smoothstep(.0015, -.0015, max(abs(r.z - .062) - .011, abs(r.y - 1.305) - .008)));
    #ifdef CAPY
      if (m == 0. && r.x > .04) { vec2 q = vec2(-r.z, r.y - 1.225); // a capybara sitting down, in sunglasses and pearls
        #define EL(c, s) ((length((q - vec2 c) / vec2 s) - 1.) * min(vec2 s.x, vec2 s.y))
        float body = min(EL((.016, -.040), (.046, .052)), EL((-.004, -.018), (.034, .050))), head = min(EL((-.012, .046), (.034, .026)), EL((-.034, .040), (.024, .019))), ear = min(EL((.012, .070), (.008, .009)), EL((-.004, .072), (.007, .008))), feet = min(min(EL((-.018, -.088), (.018, .008)), EL((.030, -.088), (.020, .009))), EL((-.012, -.066), (.012, .026))), all_ = min(min(body, head), min(ear, feet)), px = .0012;
        vec3 fur = mix(vec3(.62, .20, .035), vec3(.42, .11, .018), smoothstep(-.02, .03, q.x + q.y * .3)) * (.85 + .3 * texture2D(uNoise, q * vec2(9., 14.)).r); vec3 k = fur; k = mix(k, fur * .62, smoothstep(px, -px, abs(EL((.022, -.052), (.030, .036))) - .0010)); k = mix(k, vec3(.10, .03, .01), smoothstep(px, -px, feet) * step(q.y, -.082)); k = mix(k, vec3(.05, .02, .01), smoothstep(px, -px, EL((-.054, .044), (.005, .004))));
        k = mix(k, vec3(.70, .66, .58), smoothstep(px, -px, length(vec2(fract((q.x + .05) * 118.) - .5, (q.y - .012 + (q.x + .006) * (q.x + .006) * -9.) * 118.)) / 118. - .0036) * step(abs(q.x + .004), .034)); float gl = min(EL((-.026, .056), (.013, .009)), EL((-.002, .057), (.011, .009))); gl = min(gl, max(abs(q.y - .061) - .0018, abs(q.x + .008) - .030)); k = mix(k, vec3(.008), smoothstep(px, -px, gl));
        col = mix(col, vec3(.02), smoothstep(px, -px, all_ - .0022)); col = mix(col, k, smoothstep(px, -px, all_)); }
    #endif
    if (m == 0.) { float e = vX.y * .06; col *= 1. - .14 * smoothstep(.0016, .0004, abs(e - .017)); if (r.y > 1.33) col *= 1. - .10 * step(e, .015) * step(.5, fract(atan(r.z, r.x + .02) * 38.)); // stitched hems, ribbed neck
      if (button && front > 0.) { col *= 1. - .22 * smoothstep(.0014, .0004, abs(r.z + .013)); float b = length(vec2(r.z, (fract(r.y * 12.5 + .3) - .5) / 12.5)); col = mix(col, vec3(.62, .60, .55), smoothstep(.0052, .0044, b) * step(r.y, 1.42)); col *= 1. - .3 * smoothstep(.0012, .0, abs(b - .0055)); } }
    if (m == 1.) { float ps = vWho.z; col *= 1. - .22 * smoothstep(.0016, .0004, abs(vX.y * .06 - .022)) * step(r.y, .6); float sd = sign(r.z), out_ = atan(r.x + .01, (abs(r.z) - .088) + .001);
      if (ps == 1.) { col *= .72 + .75 * smoothstep(.25, .75, g2) * smoothstep(.9, .55, r.y) * smoothstep(.1, .3, r.y) * smoothstep(-.02, .06, r.x) + .10 * texture2D(uNoise, vec2(u * 3., r.y * .35)).r; col *= .93 + .14 * step(.5, fract((u + r.y) * 210.)); }
      if (ps == 2. && r.y < .93) col = mix(col, vec3(.62), smoothstep(.09, .06, abs(abs(out_) * .8 - .10)) * step(.09, abs(r.z))); // stripes down the side
      col *= 1. - .30 * smoothstep(.0016, .0, abs(r.x + .006)) * step(.098, abs(r.z)) * step(r.y, .92); col *= 1. - .35 * smoothstep(.0018, .0, abs(r.x + r.y - .985)) * step(.10, abs(r.z)) * step(.88, r.y) * front; col *= 1. - .30 * smoothstep(.0016, .0, abs(r.z)) * step(.80, r.y) * front; }
    if (m == 13.) { ro = .62; col *= 1. - .35 * smoothstep(.003, .001, abs(abs(r.z) - .09)) * step(r.x, -.1); }
    #ifdef FINE
      h = g * .0045 + g2 * .0050 + (texture2D(uNoise, vec2(u, r.y) * 6.).r - .5) * .00016; col *= .93 + .12 * g;
      ro = .84;
    #endif
  } else if (m == 2.) { ro = .54; float w = texture2D(uNoise, r.yz * 2.3 + r.x).a, z = abs(r.z); vec3 blood = col * vec3(1.10, .74, .66); col = mix(vec3(dot(col, vec3(.4, .45, .15))), col, .88) * (.90 + .16 * w);
    if (r.y > 1.50) { vec2 e = vec2(z - uFace.z, r.y - uFace.y); float f = smoothstep(.03, .06, r.x), male = step(vWho.y, 99.) * vWho.z;
      col = mix(col, blood, f * (.20 * smoothstep(.034, .003, length(vec2(z - .045, r.y - 1.606))) + .28 * smoothstep(.020, .006, length(vec2(z, r.y - 1.612))))); col = mix(col, blood, .35 * smoothstep(.072, .080, z)); // cheeks, nose, ears
      col *= 1. - .30 * f * smoothstep(1.7, .7, length((e - vec2(.0, .0035)) / vec2(.022, .012))); // the sockets
      vec2 l = vec2(z / .0205, r.y - uFace.x); float bow = .0072 * (1. - .28 * smoothstep(.30, .0, l.x)) * sqrt(max(0., 1. - l.x * l.x)), low = .0098 * sqrt(max(0., 1. - pow(l.x, 2.4))), lip = f * smoothstep(1.02, .94, l.x) * smoothstep(.0012, -.0008, l.y - bow) * smoothstep(.0014, -.0010, -l.y - low); col = mix(col, mix(col * vec3(.82, .52, .50), vCol * vec3(.95, .30, .30), LIPS * vWho.z), lip * .85); ro = mix(ro, .34, lip); col *= 1. - .50 * f * smoothstep(.0011, .0002, abs(l.y)) * smoothstep(1.06, .9, l.x);
      float bx = (z - uFace.z - .001) / .0200, by = r.y - uFace.y - .0200 + .0045 * bx * bx - .0015 * bx, hs = texture2D(uNoise, vec2(z * 3.2 + r.y * 5., r.y * 1.1 - z * 2.)).r; float brow = f * smoothstep(1.10, .75, abs(bx)) * smoothstep(1.2, .35, abs(by) / (BROW * (1. - .35 * smoothstep(.0, 1., bx)))); col = mix(col, vHair * .55, brow * (.42 + .75 * hs));
      col *= 1. - vWho.z * BEARD * (.35 + .4 * texture2D(uNoise, r.zy * 11.).b) * smoothstep(.022, .007, r.y - uFace.x + .35 * max(0., z - .045)) * smoothstep(1.52, 1.545, r.y) * smoothstep(-.01, .04, r.x); }
    else if (r.y < .82 && r.y > .6) col = mix(col, blood, .35 * smoothstep(.72, .69, r.y));
    #ifdef FINE
      h = texture2D(uNoise, r.yz * 3.5).r * .00006;
    #endif
  } else if (m == 3. || m == 14.) { normal = normalize(vNormal); float s; ro = .52; { vec3 v_ = normalize(vViewPosition); normal = normalize(normal + v_ * max(0., .42 - dot(normal, v_)) * 1.2); }
    if (m == 3.) { float a = vX.x, v = vX.y, k = vX.w; s = texture2D(uNoise, vec2(a * .036 + k * 17.3, v * .0035 + k * 5.1), -2.).b; float s2 = texture2D(uNoise, vec2(a * .11 + k * 9.1, v * .006), -1.).b; if (mix(s, s2, .25) < smoothstep(.30, 1.05, v) * .88 + smoothstep(.55, 1.02, abs(a * 2. - 1.)) * .70) discard; s = mix(s, s2, .5); col *= .75 + .5 * k; }
    else { s = texture2D(uNoise, vec2(r.z * 1.7 + r.x * .5, r.y * .25 + r.x * .3) * 3.).b; if (vX.y > .02 && s * .9 + .06 < vX.y) discard; col *= .85; }
    col *= .55 + .85 * s; vec3 V_ = normalize(vViewPosition), up_ = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz); float bandy = dot(normal, normalize(V_ + up_ * 1.3)); glow += (col + .008) * vec3(.80, .88, 1.) * pow(max(0., bandy), 14.) * (.3 + s) * ao * .55; ao = mix(ao, 1., .15); ao *= ao; }
  else if (m == 4.) { ro = .50; col = vShoe; float top = smoothstep(.060, .066, r.y + (r.x - .05) * .45); col *= 1. - .25 * smoothstep(.0022, .0008, abs(r.x - .145 + abs(abs(r.z) - .088) * .5)); if (abs(abs(r.z) - .088) < .017 && r.x > .045 && r.x < .125 && r.y > .05) col = mix(col, vec3(.62), step(.52, fract(r.x * 88.))); 
    #ifdef ZEBRA
      float zb = texture2D(uNoise, vec2(r.x * 1.1 + r.y * .9, r.z * .5 + r.x * .3)).a; col = mix(vec3(.72, .70, .66), vec3(.03), step(.5, fract(zb * 3.5 + r.x * 9.)));
    #endif
  }
  else if (m == 10.) { ro = .7; col = mix(vec3(.50, .49, .46), vShoe, step(.5, fract(own * 5.)) * .8) * (.8 + .2 * smoothstep(.0, .02, r.y)); }
  else if (m == 5.) { ro = .60; col = vec3(.014); h = texture2D(uNoise, r.zy * 2.).a * .006; }
  else if (m == 6.) { ro = .08; col = mix(vec3(.10, .008, .012), vec3(.004), smoothstep(.15, .75, vX.y)); }
  else if (m == 8.) { ro = .8; col = vec3(.70, .69, .67) * (.82 + .22 * texture2D(uNoise, vec2(r.z + r.x, r.y) * 1.7).a); }
  else if (m == 9.) { vec2 q = (vX.xy - .5) * 2.; q -= vec2(sin(uTime * .37 + own * 40.) * .10, .0) * step(.6, fract(uTime * .11 + own)); float d = length(q); ro = .06; col = mix(vec3(.60, .56, .54), vec3(.45, .22, .18), smoothstep(.45, 1., d) * .6); vec3 ir = mix(vec3(.030, .014, .008), vec3(.09, .045, .02), smoothstep(.15, .32, d)); col = mix(col, ir * smoothstep(.41, .34, d), smoothstep(.42, .385, d)); col = mix(col, vec3(.002), smoothstep(.17, .145, d)); col *= smoothstep(.62, .12, q.y); col = mix(col, vCol * .62, smoothstep(.45, .8, vAcc.x)); ro = mix(ro, .6, vAcc.x); } // a closing lid covers it
  else if (m == 12.) { ro = .2; col = vec3(.02); vec2 q = vec2(r.z, r.y); float row = step(.35, fract(r.y * 70.)) * step(.3, texture2D(uNoise, vec2(floor(r.y * 70.) * .13 + own, .2)).b + .2); glow = mix(vec3(.50, .62, .85), vec3(.75, .72, .66), row) * (.55 + .3 * row); }
  else { col = vec3(.012); ro = .28; if (vX.y > .02 && r.y > 1.5) { ro = .8; if (vX.y > mix(.45 + .55 * abs(fract(r.z * 420.) * 2. - 1.), .30, vAcc.x)) discard; } } // frames, belts; lashes are strands, and a thin line when shut
  col *= mix(.30, 1., ao);
  #ifdef FINE
    vec3 sx = -dFdx(vViewPosition), sy = -dFdy(vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
  #endif
  diffuseColor.rgb = col; roughnessFactor = ro; metalnessFactor = 0.; totalEmissiveRadiance += glow;
}`;
// woman: whose face is painted; fine: close-up cloth and skin; uniforms: for one body on its own (iA to iQ)
export function bodyMaterial(name, { fine = false, woman = false, zebra = false, capy = false, uniforms = null } = {}) {
  const mat = new THREE.MeshStandardMaterial({ envMapIntensity: .9, side: THREE.DoubleSide }); mat.defines = { ...mat.defines, BROW: woman ? '.0026' : '.0040', LIPS: woman ? '1.' : '0.', BEARD: woman ? '0.' : '1.' }; if (fine) mat.defines.FINE = 1; if (zebra) mat.defines.ZEBRA = 1; if (capy) mat.defines.CAPY = 1;
  lit(mat, sh => {
    Object.assign(sh.uniforms, bodyUniforms(name), uniforms || {});
    const V = 'varying vec3 vR, vCol, vAcc, vShoe, vHair; varying vec4 vX; varying float vMat; varying vec3 vWho;';
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${POSE.replace(/varying vec3 vR.*vWho;/, V)}`)
      .replace('#include <beginnormal_vertex>', `vec3 posed = position, objectNormal = normal; vR = position; vMat = aI.y; vX = aX; bool shown = mod(floor(iQ.x / exp2(aI.z)), 2.) > .5; float bt = fract(uTime * .23 + iQ.z * 7.) * 4.3, blink = smoothstep(0., .07, bt) * smoothstep(.22, .11, bt);
        if (shown) { int who = int(iQ.y + .5); ivec4 a = shapeAt(who & 15), b = shapeAt((who >> 4) & 15); float k = float(who >> 8) / 255.; vec3 d = mix(vec3(a.xyz), vec3(b.xyz), k); int V = int(uSize.y);
          if (aI.y == 2. || aI.y == 5. || aI.y == 7.) { if (position.y > 1.5) { d += vec3(shapeAt(V).xyz) * blink; if (fract(iQ.w) > .25) d += vec3(shapeAt(V + 1).xyz) * max(0., sin(uTime * 11. + iQ.z * 9.) * .6 + sin(uTime * 17.) * .5); }
            else if (position.y < .92) { float W = floor(iP.w + .001), rt = step(0., position.z); d += vec3(shapeAt(V + 2).xyz) * (W == 3. || W == 4. || W == 6. ? 1. : W == 2. || W == 5. || W == 12. ? rt : W == 1. || W == 8. ? 1. - rt : W == 14. ? rt * .45 : iP.z * .55); } }
          posed += d * (.25 / 32767.); objectNormal = normalize(mix(octo(a.w), octo(b.w), k)); pose(posed, objectNormal); float W = floor(iP.w + .001); if (aI.y < 1. && (W == 7. || W == 10. || W == 11. || W == 13.)) vX.z = max(vX.z, .75); } // no armpit shade with the arms up
        int ca = int(iA.a * 255. + .5), cb = int(iB.a * 255. + .5); vAcc = ACC[(aI.y == 13. ? ca >> 4 : ca) & 15]; vShoe = ACC[cb & 15]; vHair = iD.rgb * iD.rgb; vWho = vec3(iQ.z, iQ.w, aI.y == 1. ? float(cb >> 4) : iC.a);
        { vec3 c = aI.y == 0. ? iA.rgb : aI.y == 1. ? iB.rgb : aI.y == 2. || aI.y == 9. ? iC.rgb : iD.rgb; vCol = c * c; if (aI.y == 9. || aI.y == 7.) vAcc = vec3(blink); }`)
      .replace('#include <begin_vertex>', 'vec3 transformed = posed;').replace('#include <project_vertex>', '#include <project_vertex>\nif (!shown) gl_Position = vec4(0., 0., 9., 1.);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uFace;\n${V}`).replace('#include <emissivemap_fragment>', LOOK)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        if (vWho.x >= 1.) reflectedLight.directDiffuse += material.diffuseContribution * vec3(1., .93, .82) * (.30 + .55 * (inverseTransformDirection(normal, viewMatrix).y * .5 + .5)); // indoors, under a shop's lights`);
  }, .5);
  mat.customProgramCacheKey = () => `human|${fine}|${woman}|${zebra}|${capy}|${!!uniforms}`;
  return mat;
}
// the dark where a body keeps the sky off wet ground
const soft = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -20, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
  vertexShader: `varying vec2 vQ; void main() { vQ = position.xz; vec4 p = vec4(position, 1.);\n#ifdef USE_INSTANCING\np = instanceMatrix * p;\n#endif\ngl_Position = projectionMatrix * modelViewMatrix * p; }`,
  fragmentShader: 'varying vec2 vQ; void main() { gl_FragColor = vec4(vec3(mix(.38, 1., smoothstep(.05, .5, length(vQ * vec2(1., 1.15))))), 1.); }' });
const disc = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, .02, 0);
export function footShadow(n) { const m = n ? new THREE.InstancedMesh(disc(), soft(), n) : new THREE.Mesh(disc(), soft()); m.layers.set(NOMIRROR); m.renderOrder = 6; return m; }

const hex = new THREE.Color();
export const code = (c, out, o = 0, a = 0) => { hex.set(c); out[o] = Math.sqrt(hex.r) * 255; out[o + 1] = Math.sqrt(hex.g) * 255; out[o + 2] = Math.sqrt(hex.b) * 255; out[o + 3] = a; return out; }; // square-rooted, so 8 bits are enough in the darks
