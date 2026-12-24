// What you hear besides your own car: the radio, traffic going by, people talking, crickets, thunder and your footsteps.
// The long pieces are made by studio.js in a worker, so nothing stutters; the short ones by noises.js.
import { MAKE } from './noises.js';
export const RADIO = [['', 'Radio off', ''], ['kopi', 'Kopi FM 88.1', 'Kopi at Block 122'], ['neon', 'Neon 95.8', 'Expressway After Rain'], ['disco', 'Siam Disco 99.3', 'Beach Road, Third Floor'], ['gold', 'Merdeka Gold 60.5', 'Katong A-Go-Go'], ['rain', 'Rain 101.2', 'Last Train to Bishan']];
const SR = 24000, rnd = Math.random, TAU = 6.2832, clip = (v, a, b) => v < a ? a : v > b ? b : v;
const short = (secs, f) => { const n = Math.round(secs * SR), b = new Float32Array(n); f(b, n); let m = 1e-6; for (const v of b) m = Math.max(m, Math.abs(v)); for (let i = 0; i < n; i++) b[i] *= .8 / m; return b; };
Object.assign(MAKE, {
  // a sole on wet paving: heel, then the ball of the foot, with a little water in it
  step: () => short(.20, (b, n) => { let y = 0, z = 0; for (let i = 0; i < n; i++) { const t = i / SR, w = rnd() * 2 - 1, e = Math.exp(-t * 95) + .55 * Math.exp(-Math.abs(t - .055) * 90) * (t > .045 ? 1 : 0); y += (w - y) * .30; z += (y - z) * .03; b[i] = (y - z) * e + (w - y) * .16 * Math.exp(-Math.abs(t - .075) * 34) + Math.sin(TAU * 92 * t) * .30 * Math.exp(-t * 60); } }),
  turf: () => short(.22, (b, n) => { let y = 0; for (let i = 0; i < n; i++) { const t = i / SR, w = rnd() * 2 - 1; y += (w - y) * .16; b[i] = y * Math.sin(Math.PI * Math.min(1, t / .2)) ** .6 * Math.exp(-t * 16) + Math.sin(TAU * 70 * t) * .10 * Math.exp(-t * 50); } }),
  land: () => short(.34, (b, n) => { let y = 0, p = 0; for (let i = 0; i < n; i++) { const t = i / SR, w = rnd() * 2 - 1; p += (52 + 60 * Math.exp(-t * 30)) / SR; y += (w - y) * .2; b[i] = Math.sin(TAU * p) * Math.exp(-t * 17) * .8 + y * Math.exp(-t * 30); } }),
  // a bus letting its air out
  air: () => short(.75, (b, n) => { let y = 0; for (let i = 0; i < n; i++) { const t = i / SR, w = rnd() * 2 - 1; y += (w - y) * .35; b[i] = (w - y) * Math.min(1, t / .02) * Math.exp(-t * 5.5); } }),
});

export class Airs {
  constructor(S, api) { Object.assign(this, { S, api, got: new Map(), wait: new Map(), beds: {}, n: 0, thunder: 25 + rnd() * 30, stride: 0, tick: 0, on: 0, want: '' }); }
  get worker() {
    if (this.w === undefined) try { this.w = new Worker(new URL('./studio.js', import.meta.url)); this.w.onmessage = ({ data: d }) => { const b = this.S.ctx.createBuffer(2, d.ch[0].length, d.sr); d.ch.forEach((c, i) => b.copyToChannel(c, i)); this.got.set(d.id, b); this.wait.delete(d.id); }; this.w.onerror = () => { this.w = null; }; } catch { this.w = null; } // no worker here: no radio, the rest of the game is unchanged
    return this.w;
  }
  ask(kind) { if (this.got.has(kind)) return this.got.get(kind); if (!this.wait.has(kind) && this.worker) { this.wait.set(kind, 1); this.w.postMessage({ id: kind, kind }); } return null; }
  // a long loop from the studio: loudness, how dull, and where it sits from left to right
  bed(kind, vol, cut = 9000, pan = 0) {
    const c = this.S.ctx; let b = this.beds[kind]; if (!b) { if (vol < .002) return; const d = this.ask(kind); if (!d) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : null; s.buffer = d; s.loop = true; f.type = 'lowpass'; g.gain.value = 0; s.connect(f); f.connect(g); if (p) { g.connect(p); p.connect(this.S.world); } else g.connect(this.S.world); s.start(0, rnd() * d.duration); b = this.beds[kind] = { f, g, p }; }
    b.g.gain.setTargetAtTime(vol, c.currentTime, .35); b.f.frequency.setTargetAtTime(cut, c.currentTime, .2); if (b.p) b.p.pan.setTargetAtTime(clip(pan, -.8, .8), c.currentTime, .12);
  }
  // the radio plays on while you're out of the car, so you come back in the middle of something
  tune(kind, vol) {
    const c = this.S.ctx; if (this.src && this.src.kind !== kind) { const o = this.src; this.src = null; o.g.gain.setTargetAtTime(0, c.currentTime, .05); o.s.stop(c.currentTime + .4); }
    if (!kind) return this.hiss(0); const d = this.ask(kind); if (!d) return this.hiss(vol * .22); this.hiss(0);
    if (!this.src) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = d; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(this.S.world); s.start(0, Date.now() / 1000 % d.duration); this.src = { kind, s, g }; for (const k of this.got.keys()) if (RADIO.some(r => r[0] === k) && k !== kind && k !== this.was) this.got.delete(k); this.was = kind; }
    this.src.g.gain.setTargetAtTime(vol, c.currentTime, .12);
  }
  hiss(v) { if (v > 0 || this.hissed) { this.S.hum('whoosh', v, .8, 2600); this.hissed = v > 0; } } // between stations
  next() { const G = this.api.G; G.radio = (G.radio + 1) % RADIO.length; this.say(); this.api.save(); }
  say() { const [, name, title] = RADIO[this.api.G.radio]; this.api.show(name, title); }
  // f: where you are and how fast; o: { foot, car, jet, inside, camA, C, people, traffic, walker }
  update(dt, f, o) {
    const S = this.S; if (!S.ctx || S.ctx.state !== 'running') return; const G = this.api.G, driving = !o.foot && !o.jet && o.car.type !== 'bike' && !o.inside && !G.busy, kind = RADIO[G.radio][0];
    if (driving && !this.on) { this.on = 1; if (kind && this.said !== o.car) { this.said = o.car; this.say(); } } else if (!driving) this.on = 0; this.tune(kind, driving ? .50 : 0);
    if ((this.tick -= dt) <= 0) { this.tick = .2; // the beds follow what's round you
      const C = o.C, up = o.jet && f.y > 25 ? 0 : 1, k = o.inside ? .10 : driving ? .42 : up, cut = o.inside ? 500 : driving ? 1500 : 9000, near = (L, r) => L.reduce((n, p) => { const d = Math.hypot(p.x - f.x, p.z - f.z); return n + (d < r ? (p.state === 'chat' ? 1.6 : .7) * (1 - d / r) : 0); }, 0);
      let roar = 0, side = 0; for (const t of o.traffic.list) { const dx = t.car.x - f.x, dz = t.car.z - f.z, d = Math.hypot(dx, dz); if (d > 70) continue; const v = t.car.speed / 14 / (1 + (d / 8) ** 2); roar += v; side += v * (dz * Math.cos(o.camA) - dx * Math.sin(o.camA)) / (d + 2); }
      const g = C.inGreen(f.x, f.z) ? 1 : C.trees.length && C.postsNear(f.x, f.z).length ? .45 : .2; this.bed('city', .55 * k, driving ? 420 : 1600); this.bed('tyres', Math.min(.55, roar * .5) * k, cut * .7, side / (roar + .01)); this.bed('crowd', Math.min(.40, near(o.people.list, 24) * .045) * k, cut * .6); this.bed('crickets', (driving ? .10 : .34) * g * k, 9000);
    }
    if (!o.inside && (this.thunder -= dt) <= 0) { const d = rnd(); this.thunder = 45 + rnd() * 80; if (this.api.bolt) this.api.bolt(1 - d * .6); const b = this.ask('thunder'); if (b) { const c = S.ctx, s = c.createBufferSource(), g = c.createGain(), l = c.createBiquadFilter(); s.buffer = b; s.playbackRate.value = .8 + rnd() * .35; l.type = 'lowpass'; l.frequency.value = 1500 - d * 1100; g.gain.value = (.55 - d * .35) * (driving ? .6 : 1); s.connect(l); l.connect(g); g.connect(S.world); s.start(c.currentTime + .4 + d * 2.6); } } else if (this.thunder < 20) this.ask('thunder');
    const w = o.walker; if (o.foot && !w.riding && !w.chute && w.down <= 0 && !w.air) { this.stride += w.speed * dt; const len = w.speed > 4.5 ? 1.25 : .78; if (w.speed < .4) this.stride = len * .6; if (this.stride > len) { this.stride -= len; const soft = !o.inside && o.C.inGreen(w.x, w.z) && !o.people.net.onPath(w.x, w.z); S.once(soft ? 'turf' : 'step', (w.speed > 4.5 ? .17 : .10) * (.8 + rnd() * .4), 0, .88 + rnd() * .24); } }
  }
}
