'use strict';
// Rendering: camera, world pass, lighting (night mask + additive glows), rain, HUD, minimap.
const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const Lc = document.createElement('canvas'), lctx = Lc.getContext('2d');
const mm = document.getElementById('minimap'), mmc = mm.getContext('2d');
const big = document.getElementById('bigmap'), bigc = big.getContext('2d');
const MB = W.bounds, mapCv = document.createElement('canvas'); mapCv.width = Math.round(MB.w / (4 * PX)); mapCv.height = Math.round(MB.h / (4 * PX)); W.renderMap(mapCv); // about 4 m a pixel
let dpr = 1, SW = 0, SH = 0, vign = null;

function resize() {
  dpr = Math.min(2, devicePixelRatio || 1); SW = innerWidth; SH = innerHeight;
  cv.width = Lc.width = Math.round(SW * dpr); cv.height = Lc.height = Math.round(SH * dpr);
  vign = document.createElement('canvas'); vign.width = cv.width; vign.height = cv.height;
  const g = vign.getContext('2d'), w = cv.width, h = cv.height;
  const gr = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .35, w / 2, h / 2, Math.max(w, h) * .75);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(12,4,24,.55)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}
addEventListener('resize', resize); resize();

const GLOW = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.45, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return c;
})();
const tints = {};
function tint(rgb) {
  if (tints[rgb]) return tints[rgb];
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return (tints[rgb] = c);
}
const drops = Array.from({ length: 260 }, () => ({ x: Math.random(), y: Math.random(), s: rnd(.8, 1.3) }));

function sky() {
  const h = G.clock / 60;
  let d = h >= 7 && h < 17.6 ? 0 : h >= 17.6 && h < 19.9 ? (h - 17.6) / 2.3 : (h >= 19.9 || h < 5) ? 1 : 1 - (h - 5) / 2;
  const dusk = Math.max(0, 1 - Math.abs(h - 18.6) / 1.3) + Math.max(0, 1 - Math.abs(h - 6)) * .7;
  return { dark: Math.min(.8, d * .7 + (G.rain ? .1 : 0)), dusk };
}
function nearCar() {
  let best = null, bd = 1e9;
  for (const c of G.cars) {
    if (c.wreck || !c.touches(P.x, P.y, 16)) continue;
    const d = Math.hypot(c.x - P.x, c.y - P.y); if (d < bd) { bd = d; best = c; }
  }
  return best;
}
function drawMarker(m) {
  const R = (m.big ? 70 : m.small ? 22 : 30) + Math.sin(G.t * 4) * 3;
  ctx.globalAlpha = m.dim ? .4 : 1;
  ctx.fillStyle = m.c + '33'; circ(ctx, m.x, m.y, R);
  ctx.strokeStyle = m.c; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(m.x, m.y, R, 0, 7); ctx.stroke();
  ctx.fillStyle = m.c; ctx.font = 'bold 20px Figtree,sans-serif'; ctx.textAlign = 'center'; ctx.fillText(m.l, m.x, m.y + 7);
  ctx.globalAlpha = 1;
}

function render(dt) {
  const r = ref(), menu = G.state === 'menu';
  const tx = r.x + (G.car ? clamp(G.car.vx * .5, -260, 260) : 0), ty = r.y + (G.car ? clamp(G.car.vy * .5, -200, 200) : 0);
  const k = Math.min(1, dt * (menu ? 2 : 4.5));
  G.cam.x += (tx - G.cam.x) * k; G.cam.y += (ty - G.cam.y) * k;
  const zt = menu ? .8 : G.ride ? .95 : G.car ? 1.05 - Math.min(.32, G.car.speed / 1500) : 1.25;
  G.zoom += (zt - G.zoom) * Math.min(1, dt * 2);
  const z = G.zoom * clamp(Math.min(SW, SH) / 760, .55, 1.2);
  const cam = { x: G.cam.x + (G.shake ? rnd(-G.shake, G.shake) : 0) / z, y: G.cam.y + (G.shake ? rnd(-G.shake, G.shake) : 0) / z };
  const vw = SW / z, vh = SH / z, view = { x: cam.x - vw / 2, y: cam.y - vh / 2, w: vw, h: vh };
  const T = [dpr * z, 0, 0, dpr * z, dpr * (SW / 2 - cam.x * z), dpr * (SH / 2 - cam.y * z)];
  const { dark, dusk } = sky(), night = dark > .3, marks = menu ? [] : Jobs.markers().concat(Life.marks());

  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#173a5a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.setTransform(...T);
  W.drawGround(ctx, view, G.t, G.rain);
  W.drawMarks(ctx, view);
  if (G.rain) {
    ctx.strokeStyle = 'rgba(200,215,255,.35)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 0; i < 18; i++) { const x = view.x + Math.random() * vw, y = view.y + Math.random() * vh; ctx.moveTo(x + 4, y); ctx.arc(x, y, 4, 0, 7); }
    ctx.stroke();
  }
  for (const m of marks) drawMarker(m);
  for (const p of G.peds) if (inView(p, view, 30)) drawPerson(ctx, p, G.t, G.rain);
  for (const c of G.cars) {
    if (!inView(c, view, 50)) continue;
    const braking = c === G.car ? c.throttle < 0 && c.fwd > 10 : c.mode === 'lane' ? c.sp < c.cruise * .6 : c.mode === 'cop' && c.throttle < 0;
    c.draw(ctx, G.t, night, braking);
  }
  Story.draw(ctx, view);
  if (!menu && !G.car && !Life.aboard()) drawPerson(ctx, G.state === 'dead' ? Object.assign({}, P, { down: 1 }) : P, G.t, false);
  W.drawMRT(ctx, view, Life.train, !!G.ride);
  W.drawTrees(ctx, view, cam);
  W.drawBuildings(ctx, view, cam, night, G.cover);
  for (const p of G.parts) { ctx.globalAlpha = Math.max(0, p.life / p.max) * .8; ctx.fillStyle = `rgb(${p.c})`; circ(ctx, p.x, p.y, p.r); }
  ctx.globalAlpha = 1;
  ctx.font = 'bold 12px Figtree,sans-serif'; ctx.textAlign = 'center';
  for (const p of G.peds) {
    if (p.sayT <= 0 || !inView(p, view)) continue;
    const w = ctx.measureText(p.say).width + 12;
    ctx.fillStyle = 'rgba(14,8,22,.8)'; ctx.beginPath(); ctx.roundRect(p.x - w / 2, p.y - 36, w, 19, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(p.say, p.x, p.y - 22);
  }
  Story.labels(ctx, view);
  if (!menu) W.drawSigns(ctx, view, W.services, Life.near());
  if (G.state === 'play' && !G.car && !G.ride && !Life.near()) {
    const c = nearCar();
    if (c) { ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.roundRect(c.x - 11, c.y - 40, 22, 20, 5); ctx.fill(); ctx.fillStyle = '#120c1c'; ctx.font = 'bold 14px Figtree,sans-serif'; ctx.fillText('F', c.x, c.y - 25); }
  }
  lighting(T, view, dark, marks);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (dusk > 0) { ctx.fillStyle = `rgba(255,70,150,${.13 * Math.min(1, dusk)})`; ctx.fillRect(0, 0, cv.width, cv.height); }
  if (G.rain) drawRain(dt);
  if (G.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${G.flash * .6})`; ctx.fillRect(0, 0, cv.width, cv.height); }
  if (!menu && P.hp < 40) { ctx.fillStyle = `rgba(200,0,40,${(40 - P.hp) / 160})`; ctx.fillRect(0, 0, cv.width, cv.height); }
  ctx.drawImage(vign, 0, 0);
  if (G.paused) {
    ctx.fillStyle = 'rgba(14,8,22,.6)'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#fff4ea'; ctx.font = `${64 * dpr}px Anton,Impact,sans-serif`; ctx.textAlign = 'center';
    ctx.fillText('PAUSED', cv.width / 2, cv.height / 2); ctx.font = `${16 * dpr}px Figtree,sans-serif`; ctx.fillText(Touch.on ? 'Tap ▶ to carry on' : 'Press P to carry on', cv.width / 2, cv.height / 2 + 34 * dpr);
  }
  hud(dt);
}

function lighting(T, view, dark, marks) {
  const lights = dark > .02 ? W.lights(view) : [];
  if (dark > .02) {
    lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.globalCompositeOperation = 'source-over'; lctx.globalAlpha = 1;
    lctx.clearRect(0, 0, Lc.width, Lc.height); lctx.fillStyle = `rgba(14,10,40,${dark})`; lctx.fillRect(0, 0, Lc.width, Lc.height);
    lctx.setTransform(...T); lctx.globalCompositeOperation = 'destination-out';
    for (const l of lights) { lctx.globalAlpha = l.a; lctx.drawImage(GLOW, l.x - l.r, l.y - l.r, l.r * 2, l.r * 2); }
    for (const c of G.cars) {
      if (c.wreck || !inView(c, view, 220)) continue;
      lctx.save(); lctx.translate(c.x, c.y); lctx.rotate(c.a); lctx.globalAlpha = .9;
      lctx.drawImage(GLOW, c.len / 2 - 14, -48, 210, 96); lctx.restore();
    }
    const r = ref(); lctx.globalAlpha = .55; lctx.drawImage(GLOW, r.x - 70, r.y - 70, 140, 140);
    for (const m of marks) { lctx.globalAlpha = .6; lctx.drawImage(GLOW, m.x - 80, m.y - 80, 160, 160); }
    lctx.globalAlpha = 1; lctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(Lc, 0, 0);
  }
  ctx.setTransform(...T); ctx.globalCompositeOperation = 'lighter';
  for (const l of lights) {
    ctx.globalAlpha = l.add * dark; ctx.drawImage(tint(l.c), l.x - l.r * .8, l.y - l.r * .8, l.r * 1.6, l.r * 1.6);
    if (G.rain) { ctx.globalAlpha = l.add * dark * .6; ctx.drawImage(tint(l.c), l.x - l.r * .22, l.y, l.r * .44, l.r * 1.6); }
  }
  if (dark > .02) for (const c of G.cars) {
    if (c.wreck || !inView(c, view, 60)) continue;
    ctx.globalAlpha = .5 * dark;
    ctx.drawImage(tint('255,40,40'), c.x - Math.cos(c.a) * c.len / 2 - 14, c.y - Math.sin(c.a) * c.len / 2 - 14, 28, 28);
  }
  for (const c of G.cars) {
    if (!c.siren || !inView(c, view, 120)) continue;
    ctx.globalAlpha = .45 + dark * .4;
    ctx.drawImage(tint(Math.floor(G.t * 8) % 2 ? '255,40,60' : '50,100,255'), c.x - 60, c.y - 60, 120, 120);
  }
  for (const m of marks) { ctx.globalAlpha = (m.dim ? .2 : .45) * (.5 + dark); ctx.drawImage(tint(hexRgb(m.c)), m.x - 60, m.y - 60, 120, 120); }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

function drawRain(dt) {
  ctx.strokeStyle = 'rgba(190,205,255,.3)'; ctx.lineWidth = 1.2 * dpr; ctx.beginPath();
  for (const d of drops) {
    if (!G.paused) { d.y += dt * 1.5 * d.s; d.x += dt * .22 * d.s; if (d.y > 1) { d.y -= 1; d.x = Math.random(); } if (d.x > 1) d.x -= 1; }
    const x = d.x * cv.width, y = d.y * cv.height;
    ctx.moveTo(x, y); ctx.lineTo(x - 4 * dpr * d.s, y - 18 * dpr * d.s);
  }
  ctx.stroke();
}

let hudT = 0;
function hud(dt) {
  const hudEl = $('hud');
  if (hudEl.hidden !== (G.state === 'menu')) hudEl.hidden = G.state === 'menu';
  if (G.state === 'menu') return;
  drawMini();
  if (big.classList.contains('show')) drawBig();
  // engine, siren and rain sound follow the scene
  let siren = 0;
  for (const c of G.cops) if (c.siren) siren = Math.max(siren, 1 - Math.hypot(c.x - P.x, c.y - P.y) / 900);
  Sfx.set(!!G.car && !G.paused, G.car ? Math.min(1, Math.abs(G.car.fwd) / G.car.max) + (G.car.throttle > 0 ? .15 : 0) : 0, G.paused ? 0 : siren, G.rain && !G.paused);
  if ((hudT -= dt) > 0) return;
  hudT = .1;
  const cash = $('cash');
  cash.textContent = (G.cash < 0 ? '−$' : '$') + Math.abs(G.cash).toLocaleString('en-SG');
  cash.style.color = G.cash < 0 ? '#ff6b6b' : '';
  $('bank').textContent = `Bank ${money(G.bank)}`;
  const heat = $('heat');
  [...heat.children].forEach((e, i) => e.classList.toggle('on', i < G.heat));
  heat.classList.toggle('flash', G.heat > 0 && G.seen && Math.floor(G.t * 3) % 2 === 0);
  $('hp').firstElementChild.style.width = P.hp + '%';
  const r = ref(), hh = Math.floor(G.clock / 60), mi = Math.floor(G.clock % 60);
  $('where').textContent = `${W.district(r.x, r.y)} · ${String(hh).padStart(2, '0')}:${String(mi).padStart(2, '0')}${G.rain ? ' · rain' : ''}${G.cover && G.heat ? ' · hidden' : ''}`;
  const sp = $('speed');
  sp.hidden = !G.car;
  if (G.car) {
    const own = G.car.owner === 'player' && G.coe, sg = $('sig'), plate = $('plate');
    sp.firstChild.nodeValue = Math.round(Math.abs(G.car.fwd) * .4) + ' ';
    sp.querySelector('small').textContent = `km/h · car ${Math.ceil(G.car.hp)}%${own ? ` · COE ${Life.coeLeft()}` : ''}`;
    sg.textContent = G.car.sig ? (G.car.sig < 0 ? '◀' : '▶') : ''; sg.classList.toggle('lit', Math.floor(G.t * 3) % 2 === 1);
    plate.hidden = !own; if (own && plate.textContent !== G.coe.vrn) plate.textContent = G.coe.vrn;
  }
  $('obj').textContent = G.state === 'play' ? Life.status() || Jobs.objective(!!G.car) : '';
}

function drawMini() {
  const S = mm.width, span = 2400, k = S / span, s = mapCv.width / MB.w, r = ref();
  mmc.save(); mmc.fillStyle = '#120c1c'; mmc.fillRect(0, 0, S, S);
  mmc.drawImage(mapCv, (r.x - span / 2 - MB.x) * s, (r.y - span / 2 - MB.y) * s, span * s, span * s, 0, 0, S, S);
  // the roads drawn sharp on top of the overview
  mmc.save(); mmc.setTransform(k, 0, 0, k, S / 2 - r.x * k, S / 2 - r.y * k); mmc.lineCap = mmc.lineJoin = 'round'; mmc.strokeStyle = '#1b1a21';
  const near = W.inRect(W.L.edges, { x: r.x - span / 2, y: r.y - span / 2, w: span, h: span });
  for (const e of near) { mmc.lineWidth = Math.max(1.6 / k, e.w); mmc.beginPath(); e.pts.forEach(([x, y], i) => i ? mmc.lineTo(x, y) : mmc.moveTo(x, y)); mmc.stroke(); }
  mmc.restore();
  const dot = (x, y, c, rad, edge) => {
    let mx = (x - r.x) * k + S / 2, my = (y - r.y) * k + S / 2;
    if (edge) { mx = clamp(mx, 7, S - 7); my = clamp(my, 7, S - 7); } else if (mx < 0 || my < 0 || mx > S || my > S) return;
    mmc.fillStyle = c; circ(mmc, mx, my, rad);
  };
  for (const m of Jobs.markers().concat(Life.marks())) if (!m.dim) dot(m.x, m.y, m.c, 5.5, true);
  for (const c of G.cops) if (!c.wreck) dot(c.x, c.y, Math.floor(G.t * 6) % 2 ? '#ff3048' : '#3d7bff', 4);
  mmc.translate(S / 2, S / 2); mmc.rotate(G.car ? G.car.a : P.a);
  mmc.fillStyle = '#fff'; mmc.strokeStyle = '#120c1c'; mmc.lineWidth = 2;
  mmc.beginPath(); mmc.moveTo(9, 0); mmc.lineTo(-6, -6); mmc.lineTo(-2, 0); mmc.lineTo(-6, 6); mmc.closePath(); mmc.stroke(); mmc.fill();
  mmc.restore();
}
function drawBig() {
  const S = big.width, k = Math.min(S / MB.w, S / MB.h), ox = (S - MB.w * k) / 2 - MB.x * k, oy = (S - MB.h * k) / 2 - MB.y * k, r = ref();
  bigc.fillStyle = '#173a5a'; bigc.fillRect(0, 0, S, S);
  bigc.drawImage(mapCv, ox + MB.x * k, oy + MB.y * k, MB.w * k, MB.h * k);
  bigc.strokeStyle = 'rgba(210,58,58,.85)'; bigc.lineWidth = 2; bigc.setLineDash([6, 4]); bigc.beginPath(); // the MRT line
  W.mrt.pts.forEach(([x, y], i) => i ? bigc.lineTo(ox + x * k, oy + y * k) : bigc.moveTo(ox + x * k, oy + y * k)); bigc.stroke(); bigc.setLineDash([]);
  bigc.font = 'bold 15px Figtree,sans-serif'; bigc.textAlign = 'center';
  for (const [n, x, y0] of W.labels) {
    const y = n === 'Gardens by the Bay' ? y0 + 22 / k : y0; // clear of the Marina Bay label
    bigc.fillStyle = 'rgba(14,8,22,.8)'; bigc.fillText(n, ox + x * k + 1, oy + y * k + 1); bigc.fillStyle = '#fff4ea'; bigc.fillText(n, ox + x * k, oy + y * k);
  }
  for (const s of W.services) { bigc.fillStyle = SIGN[s.kind][1]; bigc.fillRect(ox + s.x * k - 5, oy + s.y * k - 5, 10, 10); }
  bigc.font = 'bold 12px Figtree,sans-serif'; bigc.textAlign = 'left';
  let lx = 14;
  for (const [kind, name] of [['eat', 'Food'], ['mrt', 'MRT'], ['bank', 'Bank'], ['cars', 'Car showroom']]) {
    bigc.fillStyle = SIGN[kind][1]; bigc.fillRect(lx, S - 22, 10, 10); bigc.fillStyle = '#fff4ea'; bigc.fillText(name, lx + 14, S - 12.5);
    lx += 24 + bigc.measureText(name).width;
  }
  bigc.font = 'bold 11px Figtree,sans-serif'; bigc.textAlign = 'center';
  for (const m of Jobs.markers().concat(Life.marks())) { bigc.fillStyle = m.c; circ(bigc, ox + m.x * k, oy + m.y * k, m.dim ? 5 : 8); bigc.fillStyle = '#120c1c'; bigc.fillText(m.l, ox + m.x * k, oy + m.y * k + 4); }
  for (const c of G.cops) if (!c.wreck) { bigc.fillStyle = '#ff3048'; circ(bigc, ox + c.x * k, oy + c.y * k, 4); }
  bigc.fillStyle = '#fff'; circ(bigc, ox + r.x * k, oy + r.y * k, 7); bigc.fillStyle = '#ef3340'; circ(bigc, ox + r.x * k, oy + r.y * k, 4);
}
