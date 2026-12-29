// Sounds for the 3D game's weapons, engines, animals and clubs, made in code like js/sounds.js (no sound files; the tunes are the
// game's own). Each is drawn the first time it's needed.
const SR = 24000, rnd = Math.random, TAU = 6.2832, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const render = (secs, f) => { const n = Math.round(secs * SR), b = new Float32Array(n); f(b, n); return b; };
const peak = (b, to) => { let m = 1e-6; for (const v of b) m = Math.max(m, Math.abs(v)); for (let i = 0; i < b.length; i++) b[i] *= to / m; return b; };
const low = (b, f) => { const k = 1 - Math.exp(-TAU * f / SR); let y = 0; for (let i = 0; i < b.length; i++) b[i] = y += (b[i] - y) * k; return b; };
// a crack and a thump: tone (Hz), how long each lasts, how dull it is
const bang = (thump, body, tail, dull) => peak(low(render(tail * 5, (b, n) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / SR; p += thump * (.45 + Math.exp(-t * 30)) / SR * TAU; b[i] = Math.min(1, t / .0008) * ((rnd() * 2 - 1) * (Math.exp(-t / body) + .28 * Math.exp(-t / tail)) + Math.sin(p) * .9 * Math.exp(-t / (tail * .7))); } }), dull), .9);
const voice = (secs, pitch, wob, form, breath) => peak(render(secs, (b, n) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / n, f = pitch(t); p += f / SR * TAU; let v = 0; for (let k = 1; k < 9; k++) v += Math.sin(p * k + wob * Math.sin(p * .5)) * Math.exp(-(((f * k - form) / 700) ** 2)) + Math.sin(p * k) * .15 / k; b[i] = (v + (rnd() * 2 - 1) * breath) * Math.sin(Math.PI * t ** .6); } }), .8);

// ------------------------------------------------------------------ club music: sixteen steps a bar, notes as semitones from A2 (null: rest)
const TUNES = {
  // Thai-disco bounce: a skipping three-beat drum and a bright pentatonic lead
  siam: { bpm: 142, kick: 'x..x..x.x..x..x.', clap: '....x.......x..x', hat: 'x.x.x.x.x.x.x.x.', bass: [[0, 0, 7, 0, 0, 0, 7, 10], [-2, -2, 5, -2, 3, 3, 10, 3]], lead: [[24, 27, 29, 31, 34, 31, 29, 27, 29, 27, 24, 22, 24, null, 24, 27], [22, 24, 27, 29, 31, 29, 27, 24, 27, 29, 31, 34, 31, null, 29, 27]], tone: 3, vol: .20 },
  // house: four to the floor
  house: { bpm: 124, kick: 'x...x...x...x...', clap: '....x.......x...', hat: '..x...x...x...x.', bass: [[0, null, 0, 12, null, 0, 3, null], [-4, null, -4, 8, null, -4, -1, null]], lead: [[24, null, null, 27, null, null, 31, null, null, 27, null, null, 24, null, 22, null], [20, null, null, 24, null, null, 27, null, null, 24, null, null, 22, null, 19, null]], tone: 1, vol: .16 },
  // slow and heavy
  slow: { bpm: 88, kick: 'x......x..x.....', clap: '....x.......x...', hat: 'x.x.xxx.x.x.x.xx', bass: [[0, null, null, 0, -2, null, 0, null], [-4, null, null, -4, -5, null, -4, null]], lead: [[null, null, 19, null, 22, null, 24, null, null, null, 22, null, 19, null, 17, null], [null, null, 15, null, 19, null, 20, null, null, null, 19, null, 15, null, 14, null]], tone: 2, vol: .17 },
  // a music box
  cafe: { bpm: 116, kick: '................', clap: '................', hat: '................', bass: [[12, 19, 24, 19, 12, 19, 24, 19], [8, 15, 20, 15, 10, 17, 22, 17]], lead: [[36, null, 40, null, 43, null, 40, 38, 36, null, 38, 40, 38, null, 31, null], [32, null, 36, null, 39, null, 36, 34, 34, null, 38, 41, 43, null, 41, 38]], tone: 0, vol: .15 },
};
function song(T) {
  const step = 15 / T.bpm, bars = 4, len = step * 16 * bars;
  return peak(render(len, (b, n) => {
    const add = (at, secs, f) => { const o = Math.round(at * SR), m = Math.round(secs * SR); for (let i = 0; i < m; i++) b[(o + i) % n] += f(i / SR); };
    for (let bar = 0; bar < bars; bar++) for (let s = 0; s < 16; s++) {
      const at = (bar * 16 + s) * step;
      if (T.kick[s] === 'x') add(at, .28, t => Math.sin(TAU * (48 * t + 9 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 11) * .95);
      if (T.clap[s] === 'x') { let l = 0; add(at, .16, t => { const w = rnd() * 2 - 1; l += (w - l) * .4; return (w - l) * Math.exp(-t * 26) * .42; }); }
      if (T.hat[s] === 'x') { let l = 0; add(at, .05, t => { const w = rnd() * 2 - 1; l += (w - l) * .7; return (w - l) * Math.exp(-t * 90) * .30; }); }
      const bn = s % 2 === 0 ? T.bass[bar >> 1][s / 2] : null, ln = T.lead[bar % 2][s], hz = k => 110 * 2 ** (k / 12);
      if (bn != null) add(at, step * 1.9, t => { const p = TAU * hz(bn - (T.tone ? 12 : 0)) * t; return (T.tone ? Math.sin(p) + .35 * Math.sin(2 * p) : Math.sin(p) * .5) * Math.min(1, t * 200) * Math.exp(-t * 5) * .5; });
      if (ln != null) add(at, T.tone ? step * 1.8 : .7, t => { const p = TAU * hz(ln) * t; return (T.tone === 3 ? Math.sin(p + 1.6 * Math.sin(p) * Math.exp(-t * 7)) : T.tone ? Math.sin(p) + .3 * Math.sin(2 * p + .4) : Math.sin(p) + .4 * Math.sin(4 * p) * Math.exp(-t * 9)) * Math.min(1, t * 180) * Math.exp(-t * (T.tone ? 7 : 5)) * .24; });
    }
  }), .75);
}

export const MAKE = {
  pistol: () => bang(150, .018, .07, 5200), smg: () => bang(170, .013, .045, 5600), shotgun: () => bang(85, .034, .13, 3600), rifle: () => bang(120, .020, .085, 5000), sniper: () => bang(75, .030, .24, 3800),
  cannon: () => bang(100, .02, .06, 3000), rocket: () => peak(low(render(.9, (b, n) => { for (let i = 0; i < n; i++) b[i] = (rnd() * 2 - 1) * Math.min(1, i / 900) * Math.exp(-i / SR * 3.2); }), 1500), .8),
  // the army: a tank's gun, a helicopter's gun, its rotor (21 slaps a second, one blade a little louder than the others) and a tank's diesel and tracks
  tankgun: () => peak(low(render(2.6, (b, n) => { let p = 0, l = 0; for (let i = 0; i < n; i++) { const t = i / SR, w = rnd() * 2 - 1; p += (24 + 60 * Math.exp(-t * 9)) / SR * TAU; l += (w - l) * .05; b[i] = Math.tanh(Math.min(1, t / .0006) * (w * (2.2 * Math.exp(-t / .03) + .5 * Math.exp(-t / .16)) + Math.sin(p) * 1.5 * Math.exp(-t / .34) + l * 5 * Math.min(1, t / .02) * Math.exp(-t / .55))); } }), 2600), .95),
  heligun: () => bang(88, .024, .11, 4600),
  rotor: () => peak(low(render(4, (b, n) => { for (let k = 0; k < 84; k++) { const o = Math.round(k * n / 84), g = [1.12, .94, 1.02, .92][k % 4] * (.95 + rnd() * .1); let p = 0; for (let i = 0; i < 3300; i++) { const t = i / SR; p += (38 + 95 * Math.exp(-t * 60)) / SR * TAU; b[(o + i) % n] += g * Math.min(1, t / .0012) * (Math.sin(p) * Math.exp(-t / .024) * 1.3 + (rnd() * 2 - 1) * Math.exp(-t / .013) * .6); } } let l = 0; for (let i = 0; i < n; i++) { const t = i / SR; l += (rnd() * 2 - 1 - l) * .14; b[i] = Math.tanh(b[i] * .75 + l * .5 * (.62 + .38 * Math.cos(TAU * 21 * t)) + .035 * Math.sin(TAU * 1240 * t) + .02 * Math.sin(TAU * 1865 * t)); } }), 4200), .8),
  tracks: () => peak(low(render(4, (b, n) => { for (let k = 0; k < 720; k++) { const o = Math.round((k + (rnd() - .5) * .1) * n / 720), j = rnd() * 2 - 1, g = 1 + .3 * j + (k % 6 ? 0 : .35); for (let i = 0; i < 1500; i++) { const t = i / SR; b[(o + i + n) % n] += g * .3 * Math.min(1, t * 1000) * (Math.sin(TAU * 58 * t) * Math.exp(-t / .026) + .75 * Math.sin(TAU * 116 * (1 + .02 * j) * t) * Math.exp(-t / .018) + .42 * Math.sin(TAU * 245 * t) * Math.exp(-t / .010)); } }
    for (let k = 0; k < 140; k++) { const o = Math.round((k + (rnd() - .5) * .24) * n / 140), f = 420 + rnd() * 1080, d = .003 + rnd() * .007, g = .15 + rnd() * .35; for (let i = 0; i < 900; i++) { const t = i / SR; b[(o + i + n) % n] += g * (Math.sin(TAU * f * t) + .4 * (rnd() * 2 - 1)) * Math.exp(-t / d); } } for (let i = 0; i < n; i++) b[i] = Math.tanh(b[i]); }), 3800), .75),
  boom: () => peak(low(render(2.2, (b, n) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / SR; p += (30 + 55 * Math.exp(-t * 9)) / SR * TAU; b[i] = Math.sin(p) * Math.exp(-t * 3) + (rnd() * 2 - 1) * (1.6 * Math.exp(-t * 7) + .4 * Math.exp(-t * 2)); } }), 900), .95),
  whoosh: () => peak(low(render(.22, (b, n) => { for (let i = 0; i < n; i++) b[i] = (rnd() * 2 - 1) * Math.sin(Math.PI * i / n) ** 2; }), 1300), .7), thud: () => bang(95, .006, .05, 900), click: () => bang(900, .002, .008, 6000),
  // a lamp post going over, a bin or a sign flying off
  clang: () => peak(render(.9, (b, n) => { const P = [[187, 1, 5], [311, .7, 7], [523, .5, 9], [871, .3, 14], [1409, .18, 22]]; for (let i = 0; i < n; i++) { const t = i / SR; let v = (rnd() * 2 - 1) * Math.exp(-t * 60) * 1.4; for (const [f, a, d] of P) v += Math.sin(TAU * f * t) * a * Math.exp(-t * d); b[i] = v * Math.min(1, t / .0015); } }), .75),
  clatter: () => peak(low(render(.7, (b, n) => { for (const [at, g] of [[0, 1], [.11, .55], [.19, .6], [.31, .35], [.38, .25], [.5, .15]]) { const o = Math.round(at * SR), f = 260 + rnd() * 420; for (let i = 0; o + i < n && i < 2600; i++) { const t = i / SR; b[o + i] += g * ((rnd() * 2 - 1) * Math.exp(-t * 70) + Math.sin(TAU * f * t) * .7 * Math.exp(-t * 34)); } } }), 3600), .8),
  // two notes, short, softened: another driver's horn
  honk: () => peak(low(render(.42, (b, n) => { for (let i = 0; i < n; i++) { const t = i / SR; let v = 0; for (const f of [370, 466]) for (let k = 1; k < 6; k++) v += Math.sin(TAU * f * k * t) / k; b[i] = v * Math.min(1, t / .012, (n - i) / SR / .05); } }), 1900), .8),
  alarm: () => peak(low(render(3.6, (b, n) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / SR, hi = Math.floor(t / .28) % 2; p += (hi ? 880 : 660) / SR * TAU; b[i] = (Math.sin(p) + .25 * Math.sin(p * 3)) * Math.min(1, (t % .28) / .01, (.28 - t % .28) / .02) * Math.min(1, (n - i) / SR / .6); } }), 2600), .7),
  // a small two-stroke: a buzzy, uneven beat
  saw: () => peak(low(render(1.2, (b, n) => { const N = 116; for (let k = 0; k < N; k++) { const o = Math.round((k + (rnd() - .5) * .12) / N * n), g = .8 + rnd() * .4; for (let i = 0; i < 420; i++) { const t = i / SR; b[(o + i + n) % n] += g * (Math.sin(TAU * 210 * t) * Math.exp(-t * 190) + (rnd() * 2 - 1) * .5 * Math.exp(-t * 420)); } } }), 3000), .7),
  jet: () => peak(render(3, (b, n) => { let l = 0, m = 0; for (let i = 0; i < n; i++) { const w = rnd() * 2 - 1, f = Math.min(1, i / 4000, (n - i) / 4000); l += (w - l) * .05; m += (w - m) * .25; b[i] = (l * 3.2 + (m - l) * .8) * (.4 + .6 * f) + .05 * Math.sin(TAU * Math.round(1900 * 3) / 3 * i / SR); } }), .7),
  bark: () => voice(.17, t => 330 - 130 * t, 1.6, 800, .35), meow: () => voice(.55, t => 560 + 260 * Math.sin(t * 2.6) - 180 * t, .25, 1300, .04), chirp: () => peak(render(.09, (b, n) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / n; p += (3100 + 1500 * Math.sin(t * 5)) / SR * TAU; b[i] = Math.sin(p) * Math.sin(Math.PI * t); } }), .7),
  flap: () => peak(low(render(.5, (b, n) => { for (let i = 0; i < n; i++) b[i] = (rnd() * 2 - 1) * Math.max(0, Math.sin(i / SR * TAU * 11)) ** 3 * (1 - i / n); }), 1100), .7),
};
for (const k in TUNES) MAKE['tune_' + k] = () => song(TUNES[k]);

// adds them to a CitySound: one-shots that fade with distance, and loops that follow what they belong to
export function addNoises(S) {
  const bufs = {}, loops = {}, made = {}; S.ready = k => { made[k] = MAKE[k](); }; // made while the game loads: a long one would stutter if it were made when first heard
  const buf = k => { if (!bufs[k]) { const d = made[k] || MAKE[k](), b = S.ctx.createBuffer(1, d.length, SR); b.getChannelData(0).set(d); bufs[k] = b; } return bufs[k]; };
  S.once = (k, vol = .4, d = 0, rate = 1) => { // d: metres away
    if (!S.ctx || S.muted) return; const g = S.ctx.createGain(), s = S.ctx.createBufferSource(), f = S.ctx.createBiquadFilter(), far = 1 / (1 + (d / 22) ** 1.6); if (vol * far < .003) return;
    s.buffer = buf(k); s.playbackRate.value = rate * (.96 + rnd() * .08); f.type = 'lowpass'; f.frequency.value = 600 + 9000 * far; g.gain.value = vol * far; s.connect(f); f.connect(g); g.connect(S.world); s.start();
  };
  S.hum = (k, vol, rate = 1, cut = 9000) => { // a loop at this loudness from now on; 0 stops it
    if (!S.ctx) return; let l = loops[k];
    if (!l) { if (vol <= .001) return; const s = S.ctx.createBufferSource(), g = S.ctx.createGain(), f = S.ctx.createBiquadFilter(); s.buffer = buf(k); s.loop = true; f.type = 'lowpass'; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(S.world); s.start(); l = loops[k] = { s, g, f, off: 0 }; }
    l.g.gain.setTargetAtTime(vol, S.now, .08); l.s.playbackRate.setTargetAtTime(rate, S.now, .06); l.f.frequency.setTargetAtTime(clamp(cut, 80, 11000), S.now, .1);
    if (vol <= .001) { if (!l.off) l.off = S.now; else if (S.now - l.off > 1.5) { l.s.stop(); l.g.disconnect(); delete loops[k]; } } else l.off = 0;
  };
}
