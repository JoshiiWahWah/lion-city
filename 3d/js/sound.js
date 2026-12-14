// Engine, rain, siren and knocks, all made with Web Audio (no sound files).
export class Sound {
  start() {
    if (this.ctx) return;
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    const c = this.ctx = new A(); if (c.resume) c.resume(); // phones keep audio off until a tap
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : .55; this.master.connect(c.destination);
    const noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = noise;
    // engine: two detuned oscillators through a low-pass that opens with the throttle
    this.eng = [c.createOscillator(), c.createOscillator()]; this.eng[0].type = 'sawtooth'; this.eng[1].type = 'square';
    this.engF = c.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 500;
    this.engG = c.createGain(); this.engG.gain.value = 0;
    for (const o of this.eng) { o.connect(this.engF); o.start(); }
    this.engF.connect(this.engG); this.engG.connect(this.master);
    // rain hiss
    const rs = c.createBufferSource(); rs.buffer = noise; rs.loop = true;
    const rf = c.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 2400; rf.Q.value = .4;
    const rg = c.createGain(); rg.gain.value = .07; rs.connect(rf); rf.connect(rg); rg.connect(this.master); rs.start();
    // siren
    this.sir = c.createOscillator(); this.sir.type = 'triangle'; this.sirG = c.createGain(); this.sirG.gain.value = 0;
    this.sir.connect(this.sirG); this.sirG.connect(this.master); this.sir.start();
  }
  update(speed, throttle, siren, sirenDist, t, engine = true) { // engine: false while Cheng is on foot
    if (!this.ctx) return;
    const now = this.ctx.currentTime, gear = speed < 12 ? speed / 12 : speed < 25 ? (speed - 12) / 13 : (speed - 25) / 30;
    const f = 45 + gear * 70 + speed * 1.2;
    this.eng[0].frequency.setTargetAtTime(f, now, .05); this.eng[1].frequency.setTargetAtTime(f * .503, now, .05);
    this.engF.frequency.setTargetAtTime(380 + throttle * 1100 + speed * 12, now, .08);
    this.engG.gain.setTargetAtTime(engine ? .05 + throttle * .07 : 0, now, .25);
    const on = siren ? Math.max(0, 1 - sirenDist / 260) * .09 : 0;
    this.sirG.gain.setTargetAtTime(on, now, .2);
    this.sir.frequency.setTargetAtTime(650 + 350 * (Math.sin(t * 5.5) > 0 ? 1 : 0), now, .03);
  }
  knock(impact) {
    if (!this.ctx) return;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), now = c.currentTime;
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.value = 600 + impact * 40;
    g.gain.setValueAtTime(Math.min(.9, .15 + impact * .05), now); g.gain.exponentialRampToValueAtTime(.001, now + .35);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(now, Math.random()); s.stop(now + .4);
  }
  horn(on) {
    if (!this.ctx) return;
    if (on && !this.hornO) {
      const c = this.ctx; this.hornO = [c.createOscillator(), c.createOscillator()]; this.hornG = c.createGain(); this.hornG.gain.value = .07;
      this.hornO[0].frequency.value = 415; this.hornO[1].frequency.value = 494;
      for (const o of this.hornO) { o.type = 'square'; o.connect(this.hornG); o.start(); }
      this.hornG.connect(this.master);
    } else if (!on && this.hornO) { for (const o of this.hornO) o.stop(); this.hornO = null; }
  }
  tone(f, dur, type = 'sine', vol = .15, delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay;
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + .02);
  }
  chime() { this.tone(880, .15, 'triangle', .1); } // a job or chapter starts
  cash() { [660, 880, 1320].forEach((f, i) => this.tone(f, .18, 'triangle', .12, i * .07)); } // the 2D game's pay-day jingle
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : .55; }
}
