'use strict';
// Synthesised sound: engine, siren, rain, one-shots. Started from the Play click.
const Sfx = {
  ctx: null, muted: false,
  start() {
    if (this.ctx) { if (this.ctx.resume) this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const a = this.ctx;
    if (a.resume) a.resume(); // iOS starts audio suspended until a tap
    this.master = a.createGain(); this.master.gain.value = .6; this.master.connect(a.destination);
    // engine: sawtooth through a low-pass
    this.eng = a.createOscillator(); this.eng.type = 'sawtooth';
    this.engF = a.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 420;
    this.engG = a.createGain(); this.engG.gain.value = 0;
    this.eng.connect(this.engF).connect(this.engG).connect(this.master); this.eng.start();
    // siren: square wave swept by a slow LFO
    this.sir = a.createOscillator(); this.sir.type = 'square'; this.sir.frequency.value = 780;
    const lfo = a.createOscillator(); lfo.frequency.value = .55; const lg = a.createGain(); lg.gain.value = 190;
    lfo.connect(lg).connect(this.sir.frequency); lfo.start();
    this.sirF = a.createBiquadFilter(); this.sirF.type = 'lowpass'; this.sirF.frequency.value = 1800;
    this.sirG = a.createGain(); this.sirG.gain.value = 0;
    this.sir.connect(this.sirF).connect(this.sirG).connect(this.master); this.sir.start();
    // rain: looping noise through a band-pass
    this.noise = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const rs = a.createBufferSource(); rs.buffer = this.noise; rs.loop = true;
    const rf = a.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 2400; rf.Q.value = .4;
    this.rainG = a.createGain(); this.rainG.gain.value = 0;
    rs.connect(rf).connect(this.rainG).connect(this.master); rs.start();
  },
  toggle() { this.muted = !this.muted; if (this.master) this.master.gain.value = this.muted ? 0 : .6; return this.muted; },
  set(engine, rpm, siren, rain) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engG.gain.setTargetAtTime(engine ? .05 : 0, t, .08);
    this.eng.frequency.setTargetAtTime(38 + rpm * 120, t, .05);
    this.engF.frequency.setTargetAtTime(300 + rpm * 900, t, .05);
    this.sirG.gain.setTargetAtTime(siren * .035, t, .2);
    this.rainG.gain.setTargetAtTime(rain ? .07 : 0, t, .8);
  },
  tone(f, dur, type = 'sine', vol = .15, slide = 0, delay = 0) {
    if (!this.ctx) return;
    const a = this.ctx, t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + .02);
  },
  thud(vol = .3, freq = 600) {
    if (!this.ctx) return;
    const a = this.ctx, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime;
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.value = freq;
    g.gain.setValueAtTime(Math.min(vol, .5), t); g.gain.exponentialRampToValueAtTime(.001, t + .35);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + .4);
  },
  cash() { [660, 880, 1320].forEach((f, i) => this.tone(f, .18, 'triangle', .12, 0, i * .07)); },
  fine() { this.tone(520, .25, 'square', .06, .6); },
  horn() { this.tone(392, .3, 'square', .06); this.tone(494, .3, 'square', .05); },
  fail() { this.tone(330, .6, 'sawtooth', .08, .5); }
};
