// HUD: speed, stars, area, minimap, banners, touch controls.
const $ = id => document.getElementById(id);

// real district names, by nearest centre (lat, lon)
const AREAS = [['Raffles Place', 1.2840, 103.8515], ['Marina Bay', 1.2825, 103.8590], ['Marina Centre', 1.2915, 103.8590], ['City Hall', 1.2930, 103.8520],
  ['Clarke Quay', 1.2900, 103.8465], ['Fort Canning', 1.2950, 103.8455], ['Bras Basah', 1.2975, 103.8520], ['Chinatown', 1.2830, 103.8440],
  ['Tanjong Pagar', 1.2765, 103.8455], ['Shenton Way', 1.2775, 103.8495], ['Marina South', 1.2740, 103.8600], ['Gardens by the Bay', 1.2815, 103.8645],
  ['Marina Barrage', 1.2805, 103.8710], ['Kallang', 1.2985, 103.8660], ['Bugis', 1.2990, 103.8555], ['Outram', 1.2800, 103.8390], ['Marina East', 1.2900, 103.8700],
  ['Toa Payoh', 1.3345, 103.8490], ['Braddell', 1.3405, 103.8470], ['Balestier', 1.3255, 103.8500], ['Novena', 1.3204, 103.8438], ['Thomson', 1.3300, 103.8380],
  ['Newton', 1.3127, 103.8383], ['Orchard', 1.3043, 103.8322], ['Tanglin', 1.3060, 103.8270], ['Somerset', 1.3005, 103.8390], ['River Valley', 1.2935, 103.8370],
  ['Tiong Bahru', 1.2860, 103.8290], ['Dhoby Ghaut', 1.2990, 103.8456], ['Little India', 1.3066, 103.8518], ['Farrer Park', 1.3124, 103.8543],
  ['Jalan Besar', 1.3100, 103.8580], ['Lavender', 1.3074, 103.8630], ['Bendemeer', 1.3170, 103.8630], ['Whampoa', 1.3225, 103.8560], ['Boon Keng', 1.3195, 103.8617],
  ['Potong Pasir', 1.3313, 103.8690], ['Bidadari', 1.3370, 103.8720], ['Kallang Bahru', 1.3150, 103.8700], ['Geylang', 1.3130, 103.8830],
  ['Aljunied', 1.3200, 103.8850], ['MacPherson', 1.3266, 103.8890], ['Paya Lebar', 1.3170, 103.8925], ['Kampong Glam', 1.3025, 103.8595],
  ['Tanjong Rhu', 1.2985, 103.8750], ['Mountbatten', 1.3060, 103.8830]];

export class Hud {
  constructor(C) {
    this.C = C;
    this.areas = AREAS.map(([n, lat, lon]) => [n, ...C.toXZ(lat, lon)]);
    this.el = { speed: $('spd'), stars: $('stars'), area: $('area'), road: $('road'), cash: $('cash'), banner: $('banner'), race: $('race'), hp: $('hp') };
    this.mini = $('mini'); this.mctx = this.mini.getContext('2d');
    this.map = this.drawMap();
    this.bannerT = 0;
    this.bubbles = [0, 1, 2].map(() => { const d = document.createElement('div'); d.className = 'say'; d.hidden = true; $('hud').append(d); return d; });
    this.hintEl = $('hint'); this.v = null;
    this.objEl = $('obj'); this.feedEl = $('feed');
  }
  drawMap() { // the whole slice drawn once at 0.5 px per metre
    const C = this.C, S = .5, { x0, z0, x1, z1 } = C.bounds, cv = document.createElement('canvas');
    cv.width = Math.ceil((x1 - x0) * S); cv.height = Math.ceil((z1 - z0) * S);
    const g = cv.getContext('2d'), P = ([x, z]) => [(x - x0) * S, (z - z0) * S];
    const fill = (polys, col) => { g.fillStyle = col; for (const p of polys) { g.beginPath(); for (const r of p.rings) r.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...P(q))); g.fill('evenodd'); } };
    g.fillStyle = '#1d1f27'; g.fillRect(0, 0, cv.width, cv.height);
    fill(C.green, '#22382a'); fill(C.water, '#183654'); fill(C.buildings, '#2e3140');
    g.lineCap = g.lineJoin = 'round';
    for (const k of [6, 5, 4, 3, 7, 2, 1, 0]) {
      g.strokeStyle = k <= 2 ? '#d8b56a' : k === 7 ? '#b89a5c' : k === 6 ? '#4a4d58' : '#8d909c';
      for (const e of C.edges) {
        if (e.k !== k) continue;
        g.lineWidth = Math.max(1.4, e.w * S); g.beginPath(); e.pts.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...P(q))); g.stroke();
      }
    }
    return { cv, S };
  }
  // marks: [{x, z, c, l}]: markers past the edge sit on the rim, pointing the way
  minimap(player, police, marks) {
    const g = this.mctx, W = this.mini.width, H = this.mini.height, { cv, S } = this.map, { x0, z0 } = this.C.bounds;
    const zoom = (1.15 - Math.min(.45, player.speed / 90)) * W / 180;
    g.save(); g.clearRect(0, 0, W, H); g.beginPath(); g.arc(W / 2, H / 2, W / 2, 0, 7); g.clip();
    g.fillStyle = '#1d1f27'; g.fillRect(0, 0, W, H);
    g.translate(W / 2, H / 2); g.rotate(-Math.PI / 2 - player.a); g.scale(zoom, zoom);
    g.drawImage(cv, -(player.x - x0) * S, -(player.z - z0) * S);
    const dot = (x, z, col, r) => { g.fillStyle = col; g.beginPath(); g.arc((x - player.x) * S, (z - player.z) * S, r / zoom, 0, 7); g.fill(); };
    for (const c of police) dot(c.car.x, c.car.z, Math.floor(performance.now() / 250) % 2 ? '#ff3b3b' : '#3b7bff', 4.5);
    g.restore();
    const rot = -Math.PI / 2 - player.a, cr = Math.cos(rot), sr = Math.sin(rot), R = W / 2 - 9;
    for (const m of marks) {
      const dx = (m.x - player.x) * S * zoom, dz = (m.z - player.z) * S * zoom;
      let sx = dx * cr - dz * sr, sy = dx * sr + dz * cr; const d = Math.hypot(sx, sy), out = d > R;
      if (out) { sx *= R / d; sy *= R / d; }
      this.pin(g, W / 2 + sx, H / 2 + sy, m, out || m.small ? 6 : 8);
    }
    // north marker, then the player arrow
    const na = -Math.PI / 2 - player.a - Math.PI / 2, r = W / 2 - 10;
    g.fillStyle = '#fff4ea'; g.font = 'bold 12px Figtree, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('N', W / 2 + Math.cos(na) * r, H / 2 + Math.sin(na) * r);
    g.fillStyle = '#2de2c4'; g.beginPath(); g.moveTo(W / 2, H / 2 - 8); g.lineTo(W / 2 + 6, H / 2 + 6); g.lineTo(W / 2, H / 2 + 3); g.lineTo(W / 2 - 6, H / 2 + 6); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 2; g.beginPath(); g.arc(W / 2, H / 2, W / 2 - 1, 0, 7); g.stroke();
  }
  update(player, heat, cash, dt) {
    this.el.speed.textContent = Math.round(player.speed * 3.6);
    this.el.stars.textContent = '★'.repeat(heat) + '☆'.repeat(5 - heat);
    this.el.stars.classList.toggle('hot', heat > 0);
    this.el.cash.textContent = '$' + Math.floor(cash).toLocaleString('en-SG');
    this.el.hp.style.width = Math.max(0, player.hp) + '%';
    this.el.hp.style.background = player.hp > 50 ? '#2de2c4' : player.hp > 25 ? '#ffb347' : '#ef3340';
    let best = null, bd = 1e18;
    for (const [n, x, z] of this.areas) { const d = (x - player.x) ** 2 + (z - player.z) ** 2; if (d < bd) { bd = d; best = n; } }
    this.el.area.textContent = best;
    const r = this.C.roadAt(player.x, player.z, 4);
    this.el.road.textContent = r && this.C.edges[r.e].name ? this.C.edges[r.e].name : '';
    if (this.bannerT > 0 && (this.bannerT -= dt) <= 0) this.el.banner.hidden = true;
    const info = this.objEl.parentNode, hide = this.bannerT > 0; // the objective and messages step aside for a banner
    if (info.hidden !== hide) info.hidden = hide;
  }
  banner(title, sub = '', secs = 3, cls = '') {
    const b = this.el.banner; b.hidden = false; b.className = cls;
    b.innerHTML = ''; const h = document.createElement('b'); h.textContent = title; b.append(h);
    if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s); }
    this.bannerT = secs;
  }
  pin(g, x, y, m, r) { // a marker dot with its letter
    g.fillStyle = m.c; g.strokeStyle = '#120c1c'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
    if (!m.l) return;
    g.fillStyle = '#120c1c'; g.font = `bold ${Math.round(r * 1.3)}px Figtree, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(m.l, x, y + .5);
  }
  // the whole map, to plan a route: districts, markers and you
  bigMap(cv, player, marks) {
    const dpr = Math.min(2, devicePixelRatio), W = cv.clientWidth, H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d'), { cv: map, S } = this.map, { x0, z0 } = this.C.bounds;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const k = Math.min((W - 20) / map.width, (H - 50) / map.height), ox = (W - map.width * k) / 2, oy = (H - 30 - map.height * k) / 2;
    g.drawImage(map, ox, oy, map.width * k, map.height * k);
    const P = (x, z) => [ox + (x - x0) * S * k, oy + (z - z0) * S * k];
    g.font = '700 12px Figtree, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(255,244,234,.55)';
    for (const [n, x, z] of this.areas) g.fillText(n, ...P(x, z));
    for (const m of marks) this.pin(g, ...P(m.x, m.z), m, 9);
    const [px, py] = P(player.x, player.z);
    g.save(); g.translate(px, py); g.rotate(player.a + Math.PI / 2);
    g.fillStyle = '#2de2c4'; g.strokeStyle = '#120c1c'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
  objective(text) { if (this.objEl.textContent !== text) this.objEl.textContent = text; }
  feed(text) { // a short message under the objective; the newest three stay a few seconds
    const d = document.createElement('div'); d.textContent = text; this.feedEl.append(d);
    while (this.feedEl.children.length > 3) this.feedEl.firstChild.remove();
    setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 700); }, 5500);
  }
  race(text) { this.el.race.hidden = !text; this.el.race.textContent = text || ''; }
  hint(text) { if (this.hintEl.textContent !== text) { this.hintEl.textContent = text; this.hintEl.hidden = !text; } }
  // what pedestrians shout, as bubbles over their heads
  speech(list, camera) {
    this.bubbles.forEach((b, i) => {
      const p = list[i];
      if (!p) { b.hidden = true; return; }
      const v = (this.v = this.v || camera.position.clone()).set(p.x, 2.05, p.z).project(camera);
      const on = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && Math.hypot(p.x - camera.position.x, p.z - camera.position.z) < 45;
      b.hidden = !on; if (!on) return;
      if (b.textContent !== p.say) b.textContent = p.say;
      b.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; b.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
    });
  }
}

// on-screen controls for phones and tablets
// in a car the left thumb steers (left and right); on foot it is a stick you push the way you want to walk
export function setupTouch(input, onPause, onCam, onDoor) {
  const zone = $('steerzone'), knob = $('steerknob'), root = $('touch');
  let sid = null, sx = 0, sy = 0;
  zone.addEventListener('pointerdown', e => { sid = e.pointerId; sx = e.clientX; sy = e.clientY; zone.setPointerCapture(sid); knob.style.left = sx + 'px'; knob.style.top = sy + 'px'; knob.classList.add('on'); e.preventDefault(); });
  zone.addEventListener('pointermove', e => {
    if (e.pointerId !== sid) return;
    const dx = e.clientX - sx, dy = e.clientY - sy, foot = root.classList.contains('foot');
    input.tSteer = Math.max(-1, Math.min(1, dx / 70));
    const m = Math.hypot(dx, dy), k = m > 50 ? 50 / m : 1; input.tMoveX = dx * k / 50; input.tMoveY = dy * k / 50;
    knob.querySelector('i').style.transform = foot ? `translate(${dx * k}px, ${dy * k}px)` : `translateX(${Math.max(-50, Math.min(50, dx))}px)`;
  });
  const end = e => { if (e.pointerId !== sid) return; sid = null; input.tSteer = input.tMoveX = input.tMoveY = 0; knob.classList.remove('on'); knob.querySelector('i').style.transform = ''; };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  const hold = (id, k) => {
    const b = $(id);
    b.addEventListener('pointerdown', e => { input[k] = 1; b.classList.add('down'); b.setPointerCapture(e.pointerId); e.preventDefault(); });
    const up = () => { input[k] = 0; b.classList.remove('down'); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  };
  hold('tGas', 'tGas'); hold('tBrake', 'tBrake'); hold('tDrift', 'tHand');
  $('tPause').addEventListener('click', onPause); $('tCam').addEventListener('click', onCam); $('tDoor').addEventListener('click', onDoor);
}
