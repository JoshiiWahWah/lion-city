'use strict';
// Every sound in the game, made here in code (no sound files), shared by the 2D and 3D games. The loops are drawn once when the
// sound starts: an engine at five speeds that fade into each other, tyres, road and wind, rain, a police siren and crashes.
globalThis.CitySound = (() => {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, REVS = [1000, 1800, 3000, 4600, 6600];
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

  // a second-order filter run round the loop twice, so the end joins the start
  function filter(x, sr, type, f, q) {
    const w = 2 * Math.PI * Math.min(f, sr * .45) / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al, y = new Float32Array(x.length);
    const [b0, b1, b2] = type === 'low' ? [(1 - cs) / 2, 1 - cs, (1 - cs) / 2] : type === 'high' ? [(1 + cs) / 2, -1 - cs, (1 + cs) / 2] : [al, 0, -al];
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < x.length; i++) { const v = (b0 * x[i] + b1 * x1 + b2 * x2 + 2 * cs * y1 - (1 - al) * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
    return y;
  }
  const mix = (...p) => { const o = new Float32Array(p[0][0].length); for (const [x, g] of p) for (let i = 0; i < o.length; i++) o[i] += x[i] * g; return o; };
  const level = (x, rms) => { let s = 0; for (const v of x) s += v * v; const k = rms / Math.sqrt(s / x.length || 1); for (let i = 0; i < x.length; i++) x[i] *= k; return x; };
  const noise = n => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = rnd() * 2 - 1; return x; };

  const make = {
    // a six-cylinder: one soft thump per firing, no two quite alike, ringing down an exhaust pipe
    engine(sr, rpm) {
      const M = Math.max(4, Math.round(1.6 * rpm / 120)), n = Math.round(M * 120 / rpm * sr), x = new Float32Array(n), hiss = new Float32Array(n), cyl = [1, .62, .94, .74, 1.12, .55], late = [0, .10, -.03, .08, .02, .12]; // uneven, so it burbles instead of humming
      for (let k = 0; k < M * 6; k++) {
        const at = (k + late[k % 6] + (rnd() - .5) * .07) / (M * 6) * n, g = cyl[k % 6] * (.86 + rnd() * .28), T = sr * .0013, len = Math.min(n, Math.round(sr * .022));
        for (let i = 0; i < len; i++) { const t = i / T, j = (Math.round(at) + i + n) % n; x[j] += g * (t * Math.exp(1 - t) - .34 * (t / 4) * Math.exp(1 - t / 4)); hiss[j] += g * (rnd() * 2 - 1) * Math.exp(-i / (sr * .0035)); }
      }
      const air = filter(filter(hiss, sr, 'low', 1500, .6), sr, 'high', 250, .6);
      const o = mix([filter(x, sr, 'low', 420, .7), .8], [filter(x, sr, 'band', 82, 1.1), 1.1], [filter(x, sr, 'band', 165, 1.6), .9], [filter(x, sr, 'band', 330, 1.4), .75], [filter(x, sr, 'band', 640, 1.4), .60], [filter(x, sr, 'band', 1150, 1.6), .30], [air, .16]);
      level(o, .4); for (let i = 0; i < n; i++) o[i] = Math.tanh(o[i] * 1.3); return level(filter(o, sr, 'low', 2600, .6), .2);
    },
    // tyres sliding on a wet road: a low, breathy howl that wanders, not a squeal
    skid(sr) {
      const n = sr * 3, a = noise(n), howl = filter(filter(a, sr, 'band', 560, 5), sr, 'band', 600, 3), upper = filter(a, sr, 'band', 930, 6), wash = filter(filter(noise(n), sr, 'low', 1700, .6), sr, 'high', 300, .6);
      const o = mix([level(howl, .2), .75], [level(upper, .2), .32], [level(wash, .2), .75]); for (let i = 0; i < n; i++) o[i] *= .82 + .12 * Math.sin(i / n * 6.2832 * 7) + .06 * Math.sin(i / n * 6.2832 * 19 + 1); return level(o, .2);
    },
    road(sr) { const n = sr * 4, a = noise(n); return level(mix([level(filter(a, sr, 'low', 170, .6), .2), 1], [level(filter(filter(a, sr, 'low', 900, .5), sr, 'high', 200, .5), .2), .42]), .2); },
    rain(sr) {
      const n = sr * 6, bed = level(filter(filter(noise(n), sr, 'low', 1500, .5), sr, 'high', 260, .5), .2), drops = new Float32Array(n);
      for (let k = 0; k < 900; k++) { const at = Math.floor(rnd() * n), w = (500 + rnd() * 1500) * 6.2832 / sr, g = rnd() ** 3; for (let i = 0; i < 420; i++) drops[(at + i) % n] += g * Math.sin(i * w) * Math.exp(-i / 80); }
      return level(mix([bed, 1], [level(drops, .2), .22]), .2);
    },
    // a slow rise and fall with the edge taken off
    siren(sr) {
      const n = Math.round(sr * 4.2), f = new Float32Array(n); let turns = 0; for (let i = 0; i < n; i++) { f[i] = 610 + 330 * (.5 - .5 * Math.cos(i / n * 6.2832)) ** .8; turns += f[i] / sr; }
      const k = Math.round(turns) / turns, o = new Float32Array(n); let p = 0; for (let i = 0; i < n; i++) { p += f[i] * k / sr * 6.2832; o[i] = Math.sin(p) + .20 * Math.sin(2 * p + .4) + .07 * Math.sin(3 * p); } return level(o, .2);
    },
    crash(sr) {
      const n = Math.round(sr * .8), a = noise(n), body = filter(a, sr, 'low', 420, .7), bits = filter(filter(a, sr, 'low', 2600, .6), sr, 'high', 700, .6), o = new Float32Array(n); let p = 0;
      for (let i = 0; i < n; i++) { const t = i / sr, up = Math.min(1, t / .002); p += (48 + 75 * Math.exp(-t * 26)) / sr * 6.2832; o[i] = up * (Math.sin(p) * Math.exp(-t * 11) + body[i] * 1.6 * Math.exp(-t * 13) + bits[i] * .8 * Math.exp(-t * 17)); } let m = 0; for (const v of o) m = Math.max(m, Math.abs(v)); for (let i = 0; i < n; i++) o[i] *= .8 / m; return o;
    },
    scrape(sr) { const n = sr * 2, a = noise(n), o = mix([level(filter(a, sr, 'band', 420, 1.2), .2), 1], [level(filter(a, sr, 'band', 1150, 2.5), .2), .35]); for (let i = 0; i < n; i++) o[i] *= .7 + .3 * Math.sin(i / n * 6.2832 * 23) * Math.sin(i / n * 6.2832 * 9); return level(o, .2); }
  };

  // the loops, made once at 24 kHz (nothing here is brighter than that can hold), a piece at a time while the map loads
  const SR = 24000, KIT = {}, TODO = [...REVS.map(v => ['e' + v, () => make.engine(SR, v)]), ...['skid', 'road', 'rain', 'siren', 'crash', 'scrape'].map(k => [k, () => make[k](SR)])];
  const kit = k => KIT[k] || (KIT[k] = TODO.find(t => t[0] === k)[1]());
  function prepare() { const t = TODO.find(t => !KIT[t[0]]); if (t) { kit(t[0]); setTimeout(prepare, 15); } }

  class CitySound {
    constructor(volume = .8) { this.volume = volume; this.muted = false; this.hitT = -9; this.hitV = 0; this.chase = 0; this.scr = 0; }
    start() {
      if (this.ctx) { if (this.ctx.resume) this.ctx.resume(); return; }
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      const c = this.ctx = new A(); if (c.resume) c.resume(); // phones keep the sound off until a tap
      this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : this.volume;
      const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 5; lim.attack.value = .004; lim.release.value = .22; this.master.connect(lim); lim.connect(c.destination);
      this.world = c.createGain(); this.world.connect(this.master); // everything except menu and pay-day tones: quiet while paused
      const buf = d => { const b = c.createBuffer(1, d.length, SR); b.getChannelData(0).set(d); return b; };
      const loop = (d, to) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = buf(d); s.loop = true; g.gain.value = 0; s.connect(g); g.connect(to); s.start(0, rnd() * d.length / SR); return { s, g: g.gain, rate: s.playbackRate }; };
      const low = (f, to) => { const b = c.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = .5; b.connect(to); return b; };
      this.engF = low(600, this.world); this.eng = REVS.map(r => loop(kit('e' + r), this.engF));
      this.skid = loop(kit('skid'), this.world); this.roadL = loop(kit('road'), this.world); this.rainL = loop(kit('rain'), this.world); this.scrape = loop(kit('scrape'), this.world);
      this.sirF = low(1400, this.world); this.sir = loop(kit('siren'), this.sirF); this.crash = buf(kit('crash'));
    }
    get now() { return this.ctx.currentTime; }
    mute(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.now, .03); }
    pause(p) { if (this.ctx && p !== this.still) { this.still = p; this.world.gain.setTargetAtTime(p ? 0 : 1, this.now, .06); } }
    // your car: revs and throttle from 0 to 1, speed in m/s, slide from 0 to 1; on is false when you are on foot
    drive(on, revs, throttle, speed, slide) {
      if (!this.ctx) return;
      const t = this.now, rpm = clamp(revs, .13, 1) * 6900, i = clamp(REVS.findIndex(r => r > rpm), 1, REVS.length - 1) || REVS.length - 1, k = rpm >= REVS[REVS.length - 1] ? 1 : clamp(Math.log(rpm / REVS[i - 1]) / Math.log(REVS[i] / REVS[i - 1]), 0, 1);
      const at = rpm >= REVS[REVS.length - 1] ? REVS.length - 1 : i, vol = on ? .10 + .08 * revs + .17 * throttle : 0;
      this.eng.forEach((e, n) => { e.rate.setTargetAtTime(rpm / REVS[n], t, .03); e.g.setTargetAtTime(vol * (n === at ? Math.sin(k * 1.5708) : n === at - 1 ? Math.cos(k * 1.5708) : 0), t, .05); });
      this.engF.frequency.setTargetAtTime(420 + revs * 700 + throttle * 1500, t, .09);
      this.roadL.g.setTargetAtTime(on ? clamp(speed / 42, 0, 1) ** 1.4 * .17 : 0, t, .15); this.roadL.rate.setTargetAtTime(.75 + clamp(speed, 0, 50) / 90, t, .2);
      this.skid.g.setTargetAtTime(on ? clamp(slide, 0, 1) * .12 : 0, t, slide > .05 ? .05 : .12); this.skid.rate.setTargetAtTime(.82 + clamp(speed, 0, 45) / 110, t, .1);
      this.scr *= .86; this.scrape.g.setTargetAtTime(on ? this.scr : 0, t, .04);
    }
    // near: 0 far away or nobody after you, 1 right beside you. It backs off after a few seconds, so a long chase doesn't grate
    siren(near, dt) {
      if (!this.ctx) return;
      this.chase = near > 0 ? this.chase + dt : Math.max(0, this.chase - dt * .5); const tired = .42 + .58 * Math.exp(-Math.max(0, this.chase - 5) / 6);
      this.sir.g.setTargetAtTime(clamp(near, 0, 1) ** 1.6 * .085 * tired, this.now, .25); this.sirF.frequency.setTargetAtTime(500 + 1300 * near, this.now, .3);
    }
    rain(g) { if (this.ctx) this.rainL.g.setTargetAtTime(g * .05, this.now, .6); }
    // a knock, by speed in m/s. Leaning on a wall is one knock and then a scrape, not a string of bangs
    hit(v) {
      if (!this.ctx) return;
      const t = this.now, since = t - this.hitT; this.scr = Math.min(.10, this.scr + .014);
      if (since < .16 || (since < .7 && v < this.hitV * 1.5)) return;
      this.hitT = t; this.hitV = v; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
      s.buffer = this.crash; s.playbackRate.value = 1.25 - Math.min(.4, v * .018) + rnd() * .12; f.type = 'lowpass'; f.frequency.value = 500 + v * 170; g.gain.value = Math.min(.75, .10 + v * .034); s.connect(f); f.connect(g); g.connect(this.world); s.start(t);
    }
    horn(on) {
      if (!this.ctx) return;
      if (on && !this.hornO) {
        const c = this.ctx, g = this.hornG = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500; g.gain.value = 0; g.gain.setTargetAtTime(.085, this.now, .015); f.connect(g); g.connect(this.world);
        this.hornO = [392, 494].map(q => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = q; o.connect(f); o.start(); return o; });
      } else if (!on && this.hornO) { this.hornG.gain.setTargetAtTime(0, this.now, .03); for (const o of this.hornO) o.stop(this.now + .2); this.hornO = null; }
    }
    tone(f, dur, vol = .1, delay = 0, slide = 0) { // soft, with no click at either end
      if (!this.ctx) return;
      const c = this.ctx, t = this.now + delay, g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0005, t + dur + .12); g.connect(this.master);
      for (const [k, a] of [[1, 1], [2, .16]]) { const o = c.createOscillator(), q = c.createGain(); q.gain.value = a; o.frequency.setValueAtTime(f * k, t); if (slide) o.frequency.exponentialRampToValueAtTime(f * k * slide, t + dur); o.connect(q); q.connect(g); o.start(t); o.stop(t + dur + .15); }
    }
    cash() { [523, 659, 784].forEach((f, i) => this.tone(f, .16, .09, i * .075)); }
  }
  CitySound.make = make; CitySound.prepare = prepare; CitySound.REVS = REVS;
  return CitySound;
})();
