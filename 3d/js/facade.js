// Building fronts drawn by one shader: glass towers with lit offices you can see into, HDB corridors with real depth,
// condo balconies, shophouses, shopfronts. Nothing here copies a real building's signs or branding.
import * as THREE from 'three';
import { U, LIGHT, lightUniforms } from './shade.js';
import { shopSigns } from './goods.js';

export const STYLE = { glass: 0, office: 1, shop: 2, corridor: 3, blank: 4, condo: 5, mall: 6, roof: 7, flats: 8, fins: 9 };

export function facadeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: lightUniforms({ uEnv: U.uEnv, uShop: { value: shopSigns() } }),
    vertexShader: /* glsl */`
      attribute vec4 aN; attribute vec4 aC; attribute vec4 aW; // normal + seed, colour + style, (bay number, bay width, foot, top)
      varying vec3 vP, vN; varying vec4 vC, vW; varying float vS;
      void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = aN.xyz; vS = aN.w; vC = aC; vW = aW; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      varying vec3 vP, vN; varying vec4 vC, vW; varying float vS; uniform samplerCube uEnv; uniform sampler2D uShop;
      ${LIGHT}
      float h1(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float in1(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }
      // what a ray sees through the glass: a box room with ceiling lights, partitions and furniture
      vec3 room(vec3 p, vec3 rd, vec3 sz, float id, float blur) {
        vec3 a = max(abs(rd), 1e-3), t = vec3(rd.x > 0. ? sz.x - p.x : p.x, rd.y > 0. ? sz.y - p.y : p.y, sz.z) / a;
        float m = min(t.x, min(t.y, t.z)); vec3 q = p + rd * m; float c;
        if (m == t.y) { vec2 g = fract(q.xz * vec2(.42, .5) + .2); c = rd.y > 0. ? .42 + in1(g.x, .18, .82, .04) * in1(g.y, .36, .64, .06) * 3.6 : .16; }
        else if (m == t.z) { float b = h2(floor(q.xy * vec2(.9, .8)) + id); c = .36 + .2 * b - .22 * step(q.y, 1.1) * step(.35, b); }
        else c = .34;
        return vec3(mix(c * (1. - .35 * q.z / sz.z), .62, blur));
      }
      // an office or hotel lobby: stone walls, lifts, a front desk, pillars, sofas and plants, on a floor that shines
      float strips(vec2 q) { return in1(fract(q.y * .42), .44, .56, .02) * in1(fract(q.x * .36), .08, .92, .02); }
      vec3 lobby(vec3 p, vec3 rd, vec3 sz, float sd, float blur) {
        vec3 a = max(abs(rd), 1e-3), t = vec3(rd.x > 0. ? sz.x - p.x : p.x, rd.y > 0. ? sz.y - p.y : p.y, sz.z) / a, c; float m = min(t.x, min(t.y, t.z)), k = h1(sd + 3.), n; vec3 q = p + rd * m;
        vec3 stone = k < .4 ? vec3(.60, .58, .54) : k < .7 ? vec3(.24, .22, .21) : vec3(.44, .30, .19), cloth = .5 + .5 * cos(6.283 * (h1(sd + 7.) + vec3(0., .33, .67))), wash = vec3(.42 + .75 * smoothstep(.2, sz.y, q.y)) * (1. - .30 * q.z / sz.z);
        vec4 v = texture2D(uNoise, q.xy * vec2(.13, .05) + sd * .1);
        if (m == t.y && rd.y > 0.) c = vec3(.34, .32, .29) + strips(q.xz) * vec3(4.2, 3.9, 3.4);
        else if (m == t.y) { vec3 r = q + vec3(rd.x, -rd.y, rd.z) * sz.y / a.y; vec2 g = abs(fract(q.xz * .8) - .5); c = vec3(.27, .25, .23) * (.8 + .4 * texture2D(uNoise, q.xz * .07).g) * (1. - .4 * smoothstep(.485, .498, max(g.x, g.y))) + strips(r.xz) * step(r.z, sz.z) * vec3(.9, .82, .7) * (.18 + pow(1. - min(a.y, 1.), 4.)); }
        else if (m == t.z) { float s = floor(q.x / 1.3); c = stone * (.82 + .30 * h2(vec2(s, sd))) * (.92 + .16 * smoothstep(.30, .75, v.a)) * (1. - .45 * smoothstep(.03, .01, abs(fract(q.x / 1.3) - .5) * -1.3 + .65)) * wash;
          float lx = mod(q.x, 2.6) - 1.3, right = step(sz.x * .52, q.x); c = mix(c, vec3(.42, .43, .44) * (.55 + .5 * abs(sin(lx * 2.4))) * (1. - .7 * smoothstep(.02, .008, abs(lx))), step(abs(lx), .62) * step(q.y, 2.3) * right); c += vec3(3., 1.6, .6) * step(abs(lx), .12) * in1(q.y, 2.46, 2.58, .01) * right; }
        else c = stone * .8 * (.92 + .16 * v.a) * wash;
        vec2 r = p.xy + rd.xy / rd.z * 6.2; float in_ = step(0., r.x) * step(r.x, sz.x) * step(0., r.y) * step(6.2, sz.z), x = r.x - sz.x * .26; // the desk
        c = mix(c, r.y > 1.04 ? vec3(.62, .60, .56) : vec3(.20, .12, .07) * (.7 + .5 * step(.06, fract(r.x * 2.2))) + vec3(1.5, 1.0, .55) * smoothstep(.10, .0, abs(r.y - .98)), in_ * step(abs(x), 1.8) * step(r.y, 1.1));
        r = p.xy + rd.xy / rd.z * 3.6; x = abs(mod(r.x, sz.x * .5) - sz.x * .25); c = mix(c, stone * (.95 - .9 * x) * (.45 + .6 * smoothstep(0., sz.y, r.y)), step(x, .36) * step(0., r.y) * step(r.y, sz.y)); // pillars
        r = p.xy + rd.xy / rd.z * 2.3; x = mod(r.x + 1.2, sz.x * .5) - sz.x * .25; c = mix(c, mix(vec3(.12, .11, .10), cloth * .20, .45) * (r.y > .44 ? .8 : 1.1) * (.7 + .4 * step(.03, abs(x))), step(abs(x), .95) * step(.10, r.y) * step(r.y, abs(x) > .80 ? .62 : .80)); // sofas
        r = p.xy + rd.xy / rd.z * 1.3; x = mod(r.x, sz.x * .5) - .55; vec2 e = vec2(x, r.y - .42); float len = length(e), an = atan(e.x, e.y) * 3.1 + sd, li = floor(an), leaf = 0.; n = h1(li + sd * 1.7); leaf = step(abs(fract(an) - .5), .40 * (1. - pow(len / (.80 + .55 * n), 3.))) * step(0., e.y); /* long pointed leaves in a fan */ c = mix(c, vec3(.022, .055, .018) * (.7 + 1.1 * n) * (.55 + .9 * len) * (.7 + .6 * step(.5, fract(an))), leaf); c = mix(c, vec3(.36, .35, .33) * (.9 - abs(x) * 1.6), step(abs(x), .23) * step(0., r.y) * step(r.y, .5));
        return mix(c, vec3(.44, .40, .35), blur * .75);
      }
      void main() {
        int st = int(vC.a * 255. + .5);
        vec3 N = normalize(vN), to = cameraPosition - vP; float dist = length(to); vec3 V = to / dist;
        float sd = floor(abs(vS) * 127. + .5), px = dist * uPx;
        float gU = dFdx(vW.x), gV = dFdy(vW.x); vec2 gY = vec2(dFdx(vP.y), dFdy(vP.y));
        vec3 lamp = lampAt(vP), mov = movingLight(vP, N), base = mix(vec3(dot(vC.rgb, vec3(.3, .6, .1))), vC.rgb, .68);
        vec4 nz = texture2D(uNoise, vec2((vP.x + vP.z) * .05, vP.y * .012)), ng = texture2D(uNoise, vec2((vP.x + vP.z), vP.y) * .31);
        vec3 alb, glow = vec3(0.), refl = vec3(0.); float ao = 1.;
        if (st == 7) { // roofs, and the lit undersides of sky bridges
          alb = base * .5 * (.7 + .5 * nz.g); vec3 c = alb * uSkyA * 1.3; if (N.y < -.5) c = alb * uSkyB * 2. + vec3(.190, .072, .092) * step(185., vP.y) * step(vP.y, 215.) * (.5 + .8 * nz.g); gl_FragColor = vec4(fogged(c, dist, vP.y), 1.); return;
        }
        float nv = max(dot(V, N), .03); vec3 T = vec3(-N.z, 0., N.x), rd = vec3(-dot(V, T), -V.y, nv);
        float pxx = px / max(nv, .12) * .6, pxy = px * .7, u = vW.x, bw = vW.y, yb = vP.y - vW.z, far = smoothstep(.10, .55, px);
        float x = fract(u) * bw, bay = floor(u); bool foot = vW.z < 2.6;
        float F = pow(1. - nv, 5.);
        float gH = st == 3 || st == 4 || st == 8 ? 3.4 : st == 2 ? 4. : st == 0 || st == 9 ? 6. : 4.8;
        float H = st == 0 ? 3.7 : st == 9 ? 3.8 : st == 3 || st == 4 || st == 8 ? 2.8 : st == 5 ? 3.1 : 3.6;
        vec3 warm = vec3(1., .63, .29), white = vec3(1., .80, .56), cool = vec3(.72, .88, 1.);
        ao = mix(.42, 1., smoothstep(0., 16., vP.y));
        vec3 amb = mix(uSkyB, uSkyA, .5) * ao;
        float yy = yb - (foot ? gH : 0.), fl = floor(yy / H), fy = yy - fl * H, topGap = vW.w - vP.y;
        // glass mirrors the dusk sky, each pane tilted a hair differently
        vec2 pane = vec2(floor(u * 2.), fl); vec3 Np = normalize(N + T * (h2(pane + sd) - .5) * .05 + vec3(0., (h2(pane * 1.7 + sd) - .5) * .05, 0.));
        vec3 R = reflect(-V, Np), env = textureLod(uEnv, vec3(R.x, abs(R.y) * .97 + .02, R.z), mix(3.2, 1.2, far)).rgb;
        if (R.y < 0.) env = mix(env, uSkyB * .6, smoothstep(0., -.25, R.y));

        if (foot && yb < gH) { // ------------------------------ ground floor
          if (st == 3 || st == 8 || st == 4) { // void deck: columns, a ceiling of strip lights, dark beyond
            float col = 1. - in1(x, .35, bw - .35, pxx + .02), beam = smoothstep(gH - .55 - pxy, gH - .55 + pxy, yb);
            if (st == 4) col = max(col, step(h1(sd + 5.), .55));
            vec3 p = vec3(x, yb, 0.); float tz = 9. / rd.z, ty = (rd.y > 0. ? gH - .5 - yb : yb) / max(abs(rd.y), 1e-3), t = min(tz, ty); vec3 q = p + rd * t;
            float lampx = exp(-pow((fract((u * bw + rd.x * t) / 7.2) - .5) * 5., 2.)) , inl = .35 + .65 * lampx;
            vec3 deep = (t == ty ? (rd.y > 0. ? vec3(.20) + smoothstep(.16, .05, abs(fract(q.z * .33) - .5)) * step(.78, lampx) * 5. : vec3(.12, .115, .11)) : vec3(.15, .14, .13) * (.6 + .6 * h2(floor(vec2((u * bw + rd.x * t) * .4, q.y * .5)) + sd))) * white * inl * .62;
            float solid = max(col, beam); alb = mix(vec3(0.), base * .3 + vec3(.33, .32, .30), solid); glow = deep * (1. - solid); ao = mix(1., .7, solid);
          } else if (st == 2 || st == 6) { // a house, or the side of a shop: doors, windows with grilles, a tiled skirting
            float half_ = bw * .5, xx = fract(u * 2.) * half_, wi = floor(u * 2.), k = h2(vec2(wi, sd + 21.)), dr = st == 2 ? step(k, .30) : step(k, .16), wn = (1. - dr) * step(k, .80), a = mix(.32, half_ * .5 - .48, dr), y0 = mix(1.0, .06, dr), y1 = mix(2.45, 2.25, dr);
            float hole = in1(xx, a, half_ - a, pxx) * in1(yb, y0, y1, pxy) * max(dr, wn); vec2 q = vec2(xx, yb) + rd.xy / rd.z * .16; float deep = in1(q.x, a, half_ - a, .012) * in1(q.y, y0, y1, .012);
            float bar = smoothstep(.022 + pxx, .008, abs(fract((q.x - a) / .16) - .5) * .16) * (1. - far) * wn, on = step(h2(vec2(wi, sd + 41.)), .42) * wn; vec3 lc = mix(warm, white, h2(vec2(wi, sd + 43.)));
            glow = room(vec3(xx, yb, 0.), rd, vec3(half_, 3., 4.), wi + sd, far) * lc * on * hole * deep * (1. - bar * .8) * .55; refl = env * (.05 + .5 * F) * hole * deep * wn;
            vec3 wall = (base * .55 + .05) * (.74 + .34 * nz.g) * (.90 + .2 * ng.r); wall = mix(wall, vec3(.20, .15, .12) * (.8 + .4 * step(.5, fract(yb * 3.3))), (1. - smoothstep(.62 - pxy, .62 + pxy, yb)) * .75); float sill = in1(yb, y0 - .10, y0, pxy) * in1(xx, a - .08, half_ - a + .08, pxx) * wn; wall *= 1. + .4 * sill - .35 * in1(yb, y0 - .22, y0 - .10, pxy) * in1(xx, a, half_ - a, pxx) * wn;
            vec3 door = mix(base * .22, vec3(.16, .09, .05), step(.5, h1(k * 7.))) * (.6 + .6 * step(.10, abs(fract((yb - .1) * 1.4) - .5)) * step(.12, abs(xx / half_ - .5) * 2.)); alb = mix(wall, mix(vec3(.02) + bar * .10, door, dr), hole * deep); alb = mix(alb, wall * .45, hole * (1. - deep));
            float lampy = exp(-dot(vec2(xx - half_ * .5, yb - 2.75), vec2(xx - half_ * .5, yb - 2.75)) * 2.6) * dr; glow += (wall * lampy * .9 + smoothstep(.10 + pxx, .05, length(vec2(xx - half_ * .5, yb - 2.6))) * dr * 2.4) * warm; ao = .55 + .45 * smoothstep(0., .8, yb); // a lamp over the door
          } else { // lobbies
            float lo = .10, open = in1(x, lo, bw - lo, pxx + .01) * smoothstep(.12 - pxy, .12 + pxy, yb) * (1. - smoothstep(gH - 1.35 - pxy, gH - 1.35 + pxy, yb));
            float id = h2(vec2(bay, sd + 11.)), big = .84;
            vec3 lc = mix(warm, id < .25 ? cool : white, h2(vec2(bay, sd + 2.)));
            vec3 in_ = lobby(vec3(mod(u * bw, bw * 4.), yb, 0.), rd, vec3(bw * 4., gH - 1.2, 9.), sd, far) * mix(vec3(1.), lc, .45) * (.40 + .34 * h1(floor(bay / 4.) + sd));
            float on = step(h2(vec2(floor(bay / 4.), sd + 11.)), big); // a lobby runs over several bays
            if (sd > 126.) on = 3.;
            glow = vec3(0.);
            float mul = max(smoothstep(.05 + pxx, .02, abs(fract(x / 1.6) - .5) * 1.6), smoothstep(.04 + pxy, .02, abs(yb - 2.6))) * (1. - far), door = step(abs(mod(bay, 4.) - 1.), .1), dx = abs(x - bw * .5); mul = max(mul * (1. - door * step(dx, .95) * step(yb, 2.55)), door * smoothstep(.05 + pxx, .02, abs(dx - .95)) * step(yb, 2.6) * (1. - far)); float grip = door * in1(dx, .07, .11, pxx) * in1(yb, .85, 1.75, pxy) * (1. - far); mul = max(mul, door * smoothstep(.02 + pxx, .008, dx) * step(yb, 2.55) * (1. - far)); // one bay in four has the glass doors
            glow = in_ * max(on, .10) * open * (1. - mul * .8); refl = env * (F * .8 + .06) * open; alb = base * .55 + .05;
            alb *= 1. - open; alb += grip * .5; glow *= 1. - grip;
            float sgn = in1(yb, gH - 1.2, gH - .35, pxy) * in1(x, .3, bw - .3, pxx); // a lit signboard with lettering too small to read
            float sid = h2(vec2(bay, sd + 31.));
            if (sgn > 0. && sid < .07) {
              float cell = floor(h2(vec2(bay, sd + 57.)) * 64.); vec2 su = vec2(1. - (x - .3) / (bw - .6), (yb - gH + 1.2) / .85), k = vec2(.25, .0625);
              vec3 tx = textureGrad(uShop, (vec2(mod(cell, 4.), floor(cell / 4.)) + clamp(su, .02, .98)) * k, gU * vec2(-bw / (bw - .6), 0.) * k + vec2(0., gY.x / .85) * k, gV * vec2(-bw / (bw - .6), 0.) * k + vec2(0., gY.y / .85) * k).rgb;
              glow += tx * sgn * 1.15; alb *= .3;
            }
          }
        } else if (st == 0) { // ------------------------------ glass tower
          float sp = 1. - in1(fy, .95, H - .12, pxy), mul = smoothstep(.09 + pxx, .03, abs(fract(u * 2.) - .5) * bw * .5 + .0) ;
          mul = 1. - in1(fract(u * 2.) * bw * .5, .05, bw * .5 - .05, pxx);
          float prob = h2(vec2(fl, sd)); prob = prob * prob * .46 + .02 + step(.93, h2(vec2(fl * 3.3, sd))) * .5;
          if (sd > 126.) prob = .55; float rl = sd > 126. ? 1. : 2. + floor(4. * h2(vec2(fl * 1.7, sd + 1.))), run = floor((bay + floor(9. * h1(fl + sd))) / rl), on = step(h2(vec2(run, fl * 3.1 + sd)), prob);
          vec3 lc = mix(white, warm, h2(vec2(run + 3., fl))) * (.55 + .75 * h2(vec2(run, fl + 9.)));
          vec3 in_ = on > 0. ? room(vec3(mod(u * bw, 6.), fy, 0.), rd, vec3(6., H, 7.), run + fl, far) * lc : vec3(.006, .010, .013);
          float g = (1. - sp) * (1. - mul * .85);
          glow = in_ * g * mix(.16, .74, smoothstep(.38, .80, fy / H)) * .8; // desks and people keep the lower half of a lit floor dim
          refl = env * (.050 + .62 * F) * mix(vec3(1.), base * 1.9, .55) * (1. - mul * .55) * mix(1., .72, sp);
          alb = mix(vec3(.010, .014, .018), base * .07, sp) + mul * .02;
        } else if (st == 9) { // ------------------------------ concrete fins and ribbon windows
          float rib = 1. - in1(x, .16, bw - .16, pxx), win = in1(fy, 1.55, H - .10, pxy) * (1. - rib);
          float sh = smoothstep(H - .10, H - .75, fy) ; // the slab above shades the glass
          float on = step(h2(vec2(floor(bay / 3.), fl * 2.3 + sd)), .10 + .30 * pow(h2(vec2(fl, sd)), 3.));
          glow = room(vec3(x, fy, 0.), rd, vec3(bw, H, 6.), bay + fl, far) * mix(white, warm, h2(vec2(bay, fl))) * on * win * .75;
          refl = env * (.05 + .6 * F) * win * mix(.5, 1., sh); alb = mix(base * .34 + .03, vec3(.012), win) * mix(1., .72, in1(fy, 1.2, 1.55, pxy));
        } else if (st == 3) { // ------------------------------ HDB corridor side
          float par = 1. - smoothstep(1.08 - pxy, 1.08 + pxy, fy), slab = smoothstep(H - .22 - pxy, H - .22 + pxy, fy), solid = max(par, slab);
          float tz = 1.5 / rd.z, ty = (rd.y > 0. ? H - .2 - fy : fy) / max(abs(rd.y), 1e-3), t = min(tz, ty); float qx = u * bw + rd.x * t, qy = fy + rd.y * t, qz = rd.z * t;
          float cx = mod(qx, bw), cb = floor(qx / bw), d0 = in1(cx, .35, 1.25, .03) * step(qy, 2.1), w0 = in1(cx, 1.7, bw - .4, .03) * in1(qy, .95, 2.1, .03);
          float lx = fract(qx / (bw * 2.)) - .5, lg = exp(-lx * lx * bw * bw * .55), lon = step(h2(vec2(floor(qx / (bw * 2.)), fl + sd)), .86);
          float home = step(h2(vec2(cb, fl * 1.9 + sd)), .26);
          vec3 wall = mix(vec3(.42, .40, .36), vec3(.16, .11, .08), d0); wall = mix(wall, vec3(.05, .055, .06), w0);
          vec3 lc = mix(white, warm, h1(sd)), inC = wall * lc * lon * (lg * .62 + .05) + (w0 * home) * mix(warm, white, h2(vec2(cb, fl))) * .75;
          if (t == ty) inC = (rd.y > 0. ? vec3(.40) * (lg * .5 + .04) + step(abs(lx) * bw * 2., .55) * step(abs(qz - .75), .09) * 5. : vec3(.14) * lg) * lc * lon;
          inC = mix(inC, lc * lon * .13 + home * warm * .10, far);
          glow = inC * (1. - solid);
          vec3 cream = vec3(.56, .55, .51); float acc = step(.5, h2(vec2(floor(bay / 4.), sd))) ;
          alb = mix(vec3(0.), mix(cream, mix(cream, base, .8), acc * par * step(.16, fy)), solid) * (.72 + .4 * nz.g); alb *= 1. - .35 * in1(fy, .0, .05, pxy) * (1. - far);
          glow += cream * lc * lon * slab * .02;
        } else if (st == 8) { // ------------------------------ HDB window side
          float colm = 1. - in1(x, .22, bw - .22, pxx), win = in1(x, .55, bw - .55, pxx) * in1(fy, .98, 2.28, pxy);
          vec2 q = vec2(x, fy) + rd.xy / rd.z * .14; float deep = in1(q.x, .55, bw - .55, .012) * in1(q.y, .98, 2.28, .012);
          float bar = max(smoothstep(.035 + pxx, .015, abs(fract((x - .55) / (bw - 1.1) * 3.) - .5) * (bw - 1.1) / 3. * 0. + abs(abs(x - bw * .5) - .42)), smoothstep(.03 + pxy, .012, abs(fy - 1.9))) * (1. - far);
          float hh = h2(vec2(bay, fl * 2.7 + sd)), on = step(hh, .24); vec3 lc = hh < .05 ? cool * .8 : mix(warm, white, h2(vec2(bay + 5., fl)));
          vec3 in_ = room(vec3(x, fy, 0.), rd, vec3(bw, H, 3.5), bay * 3. + fl, far) * lc; float cur = .55 + .45 * step(.5, h2(vec2(bay, fl + 33.))); // half have curtains
          glow = mix(in_, lc * .42 * (.8 + .2 * sin(x * 22.)), step(cur, .7)) * on * win * deep * (1. - bar * .85) * .80;
          refl = env * (.05 + .5 * F) * win * deep * (1. - bar); vec3 cream = vec3(.58, .57, .53);
          float pan = in1(x, .40, bw - .40, pxx) * in1(fy, .14, .98, pxy), acc = step(.45, h2(vec2(floor(bay / 2.), sd + 2.)));
          alb = mix(cream, mix(cream * .8, base, .85 * acc), pan) * (1. + colm * .12); alb = mix(alb, vec3(.02), win * deep); alb = mix(alb, cream * .45, win * (1. - deep));
          float ac = in1(x, bw - 1.5, bw - .75, pxx) * in1(fy, .25, .78, pxy) * step(.45, h2(vec2(bay, fl + 71.))); // air-con units on the ledge
          alb = mix(alb, vec3(.62) * (.55 + .45 * smoothstep(.16, .22, length(vec2(x - bw + 1.12, fy - .51)))), ac * (1. - far * .5));
          alb *= (.70 + .42 * nz.g) * (1. - .4 * in1(fy, .02, .10, pxy));
        } else if (st == 4) { // ------------------------------ blank end wall, cast in panels
          float gv = smoothstep(.06 + pxy, .02, min(fy, H - fy)) , bandw = in1(fy, H - .42, H, pxy), jn = smoothstep(.04 + pxx, .012, abs(fract(u * bw / 3.2) - .5) * 3.2) * (1. - far);
          alb = mix(vec3(.50, .51, .50), vec3(.60, .59, .56), bandw) * mix(vec3(1.), base * 1.25, .28) * (1. - .4 * gv) * (1. - .18 * jn) * (.66 + .5 * nz.g) * (.92 + .16 * ng.g);
        } else if (st == 5) { // ------------------------------ condo balconies
          float rail = 1. - smoothstep(1.02 - pxy, 1.02 + pxy, fy), slab = smoothstep(H - .24 - pxy, H - .24 + pxy, fy), colm = 1. - in1(x, .18, bw - .18, pxx), solid = max(slab, colm);
          float tz = 1.5 / rd.z; vec2 q = vec2(x, fy) + rd.xy * tz; float side = step(q.x, .12) + step(bw - .12, q.x), ceil_ = step(H - .24, q.y);
          float hh = h2(vec2(bay, fl * 1.3 + sd)), on = step(hh, .30); vec3 lc = mix(warm, white, h2(vec2(bay, fl + 4.)));
          vec3 back = mix(env * .12 + vec3(.012), room(vec3(clamp(q.x, .1, bw - .1), clamp(q.y, .1, H - .3), 0.), rd, vec3(bw, H, 4.), bay + fl * 2., far) * lc * .8, on);
          back = mix(back, vec3(.30, .28, .25) * (amb * 1.6 + lc * on * .3), clamp(side + ceil_, 0., 1.));
          vec3 gl = env * (.10 + .6 * F); glow = mix(back, back * .55 + gl, rail) * (1. - solid); alb = (base * .55 + .1) * solid * (.75 + .35 * nz.g);
        } else { // ------------------------------ offices, malls, shophouses: windows set into the wall
          float wpb = st == 2 ? 3. : st == 6 ? 1. : 2., cw = bw / wpb, xx = fract(u * wpb) * cw, wi = floor(u * wpb);
          float a = st == 6 ? .05 : st == 2 ? .24 : .22, y0 = st == 2 ? .7 : .95, y1 = st == 2 ? 2.75 : H - .75;
          float win = in1(xx, a, cw - a, pxx) * in1(fy, y0, y1, pxy); vec2 q = vec2(xx, fy) + rd.xy / rd.z * .22; float deep = in1(q.x, a, cw - a, .015) * in1(q.y, y0, y1, .015);
          float on = step(h2(vec2(st == 2 ? wi : floor(wi / 3.), fl * 2.1 + sd)), sd > 126. ? .85 : st == 2 ? .30 : .12 + .35 * pow(h2(vec2(fl, sd)), 2.)); vec3 lc = mix(warm, white, st == 2 ? .2 : h2(vec2(wi, fl)));
          glow = room(vec3(mod(u * bw, bw), fy, 0.), rd, vec3(bw, H, 5.), wi + fl, far) * lc * on * win * deep * (sd > 126. ? 1.7 : .78); refl = env * (.05 + .55 * F) * win * deep;
          vec3 wall = base * .50 * (.72 + .4 * nz.g);
          if (st == 2) { // shutters, cornices
            float sh = in1(xx, a - .16, a + .10, pxx) + in1(xx, cw - a - .10, cw - a + .16, pxx); wall = mix(wall, base * .25, clamp(sh, 0., 1.) * in1(fy, y0, y1, pxy) * (.75 + .25 * step(.5, fract(fy * 9.)))); wall *= 1. + .35 * in1(fy, H - .34, H - .10, pxy) - .3 * in1(fy, H - .42, H - .34, pxy);
          }
          alb = mix(wall, vec3(.015), win * deep); alb = mix(alb, wall * .5, win * (1. - deep));
        }
        if (vW.z > 185. && vW.w < 215.) { float g = clamp(1. - yb / 9., 0., 1.); glow += vec3(.200, .072, .094) * g * g * (.5 + .8 * nz.g); } // a deck in the sky, washed pink from below
        if (topGap < 1.1 && st != 0) { alb = mix(alb, base * .5 + .08, .8); glow *= 0.; refl *= 0.; } // parapet at the roof line
        if (st == 0 && topGap < 7. && vW.w > 70.) { float lv = step(.5, fract(vP.y * 1.6)) * (1. - far) + .5 * far; alb = vec3(.05, .055, .06) * (.5 + lv); glow = h1(sd + 8.) < .34 ? warm * .9 * smoothstep(0., 7., topGap) * (.5 + .5 * lv) : vec3(0.); refl *= .3; } // plant floor, some floodlit
        vec3 c = alb * (amb + lamp * .62 * ao + mov * 1.2) + refl + glow;
        gl_FragColor = vec4(fogged(c, dist, vP.y), 1.);
      }`,
  });
}

// rooftop signs: made-up companies only
export function signTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 512);
  const S = [['KIASU CAPITAL', '#ff2a2a'], ['SHIOK FINANCE', '#ffffff'], ['LEPAK GROUP', '#ff3b30'], ['SELAT MARINE', '#e8f4ff'], ['KOPI HOLDINGS', '#ff5038'], ['ORIONIS', '#ffffff'], ['NUSA TRUST', '#ff2a3a'], ['DURIA TELECOM', '#f4ffd8']];
  S.forEach(([t, col], i) => {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 128; g.fillStyle = col; g.strokeStyle = col;
    g.beginPath(); g.arc(x + 62, y + 64, 34, 0, 7); g.lineWidth = 10; i % 3 === 0 ? g.fill() : g.stroke(); if (i % 3 === 1) { g.fillRect(x + 48, y + 50, 28, 28); } if (i % 3 === 2) { g.fillRect(x + 36, y + 58, 52, 12); }
    let fs = 60; do { g.font = `800 ${fs}px Arial, sans-serif`; fs -= 2; } while (g.measureText(t).width > 385); g.textBaseline = 'middle'; g.fillText(t, x + 112, y + 68);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
