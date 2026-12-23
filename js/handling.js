'use strict';
// How the car you drive behaves, shared by the 2D and 3D games. Metres, seconds, radians.
// Two axles on tyres that grip up to a limit and then let go gently. The handbrake breaks the back loose, the throttle holds the
// slide, and letting go of the steering straightens it. f and l are the speed along and across the car, w how fast it is turning.
globalThis.Handling = (() => {
  const FRONT = 1.3, REAR = 1.3, BASE = 2.6, SPIN = 1.55, GEARS = [0, 11, 19, 28, 40, 62]; // axle distances, resistance to turning, top speed of each gear (m/s)
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, tyre = x => Math.sin(1.5 * Math.atan(x)); // most grip at x = 1.7, a little less when sliding

  // gearbox: only for the sound and a short dip in the pull at each change
  function gears(c, f, S, dt) {
    const k = S.top / 64, v = Math.abs(f) / k; c.gear = c.gear || 1; c.shift = Math.max(0, (c.shift || 0) - dt);
    if (c.shift <= 0) { if (c.gear < 5 && v > GEARS[c.gear] * (c.throttle > .1 ? .96 : .66)) { c.gear++; c.shift = .2; } else if (c.gear > 1 && v < GEARS[c.gear - 1] * (c.throttle > .1 ? .74 : .5)) { c.gear--; c.shift = .12; } }
    const want = clamp(.16 + .84 * v / GEARS[c.gear], .16, 1), spin = (c.drift || 0) * c.throttle * .22; // wheels spin up in a slide
    c.rpm = (c.rpm ?? .16) + (Math.min(1, want + spin) - (c.rpm ?? .16)) * Math.min(1, dt * (c.shift > 0 ? 16 : 11));
  }

  // one step; c needs steer (-1 to 1), throttle and brake (0 to 1) and hand. S: accel, top, brake, lat (sideways grip, m/s2), lock (steering, rad)
  function step(c, S, f, l, dt, grip, off) {
    c.w = c.w || 0; c.drift = c.drift || 0; c.steerNow = c.steerNow || 0;
    for (let n = Math.max(1, Math.ceil(dt * 119)), h = dt / n; n > 0; n--) {
      gears(c, f, S, h);
      const v = Math.hypot(f, l), mu = S.lat * grip * (off ? .62 : 1), hand = c.hand && v > 1, b = f > 1 ? Math.atan2(l, f) : f < -1 ? Math.atan2(l, -f) : 0; // b: angle between where it points and where it goes
      // steering turns in quickly, centres quicker, and only turns the wheels as far as the tyres can use at this speed
      const back = c.steer * c.steerNow <= 0; c.steerNow += clamp(c.steer - c.steerNow, -h * (back ? 7.5 : 4.6), h * (back ? 7.5 : 4.6));
      const g = f < 0 ? f * 2.2 : f, lock = Math.min(S.lock, Math.atan(BASE * mu / Math.max(1, g * g)) + .15 / (1 + Math.max(0, v - 14) * .05));
      c.pull = hand ? (c.pull || 0) + h : 0; const turn = hand ? clamp((c.pull - .4) / .2, 0, 1) * clamp((19 - v) / 4, 0, 1) : 0; // held on below 60 km/h, it swings the car right round
      c.flick = hand ? .5 : Math.max(0, (c.flick || 0) - h); // a moment after the handbrake in which the slide can still build
      // sliding: starts with the handbrake (or a big enough angle), lasts while you steer into it on the throttle
      const into = c.steer * b < 0, sliding = v > 4 && f > (hand ? -99 : 2) && (hand && Math.abs(c.steer) > .1 || Math.abs(b) > .24 || ((Math.abs(b) > .14 && into || c.flick > 0) && c.throttle > .3 && Math.abs(c.steer) > .1));
      c.drift = clamp(c.drift + (sliding ? 7 : -2.6) * h, 0, 1);
      const D = c.drift, steer = c.steerNow * lock * (1 - D) + clamp(b * .92 + c.steerNow * .30, -.72, .72) * D;
      // along the car
      let ax = 0;
      if (c.throttle > 0) ax += f < -.3 ? S.brake : S.accel * c.throttle * Math.max(0, 1 - f / (S.top * (off ? .55 : 1))) * (c.shift > 0 ? .45 : 1);
      if (c.brake > 0) ax -= f > .5 ? Math.min(S.brake * c.brake, f / h) : f > -11 ? S.accel * .6 * c.brake : 0;
      if (hand) ax -= Math.sign(f) * Math.min(Math.abs(f) / h, 4.5 * (1 - .6 * turn));
      ax -= f * (.10 + (off ? .5 : 0)) + Math.sign(f) * Math.min(Math.abs(f) / h, .35);
      // across the car: each axle pushes against its own sideways slip
      const load = clamp(ax * .008, -.12, .09), cs = Math.cos(steer), sn = Math.sin(steer), lf = l + FRONT * c.w, use = c.brake > 0 && f > .5 ? .8 : 1;
      const Ff = -mu * (.5 - load) * use * tyre(12.5 * Math.atan2(lf * cs - f * sn, Math.abs(f * cs + lf * sn) + .5));
      const Fr = -mu * (.5 + load) * (use + 1) / 2 * (hand ? .36 : 1 - .16 * D * c.throttle) * tyre(15 * Math.atan2(l - REAR * c.w, Math.abs(f) + .5));
      const ay = (Ff * cs + Fr) * (1 - .7 * turn), path = v > 3 ? (ay * f - ax * l) / (v * v) : 0; // path: how fast the direction of travel is turning
      let aw = (FRONT * Ff * cs - REAR * Fr) / SPIN;
      if (D > 0) { // hold the angle you ask for instead of spinning
        const want = into || Math.abs(b) < .1 ? -c.steerNow * (hand ? .95 : .50 + .14 * c.throttle) : 0;
        const hold = 15 * (b - want) - 6.2 * (c.w - path), whip = 12 * (c.steerNow * 3.9 - c.w);
        aw = aw * (1 - .8 * D) + D * (hold * (1 - turn) + whip * turn);
      }
      aw -= (1 - D) * 7 * clamp((v - 8) / 25, 0, 1.3) * (c.w - path); // steady at speed: resists swinging wide of where it is going
      c.w = clamp(c.w + aw * h, -4.5, 4.5);
      const nf = f + (ax - Ff * sn * (1 - .5 * D) + c.w * l) * h, nl = l + (ay - c.w * f) * h; f = nf + (D > 0 && f > 0 && nl * ay < 0 ? Math.abs(Math.sin(b)) * Math.abs(ay) * .35 * D * h : 0); l = nl; // a slide costs less speed than it really would
      // nearly stopped, or backing up: the wheels just roll where they point
      const k = clamp(((f < 0 ? v - 9 : v - 2.5)) / 3, 0, 1);
      if (k < 1) { const wk = f * Math.tan(steer) / BASE, r = Math.min(1, h * 14) * (1 - k); c.w += (wk - c.w) * r; l += (REAR * wk - l) * r; }
      c.a += c.w * h;
    }
    c.slip = l; return [f, l];
  }
  return { step, GEARS };
})();
