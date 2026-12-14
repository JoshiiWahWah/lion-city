// HUD: speed, stars, area, minimap, banners, touch controls.
const $ = id => document.getElementById(id);

// real district names, by nearest centre (lat, lon)
const AREAS = [['Raffles Place', 1.2840, 103.8515], ['Marina Bay', 1.2825, 103.8590], ['Marina Centre', 1.2915, 103.8590], ['City Hall', 1.2930, 103.8520],
  ['Clarke Quay', 1.2900, 103.8465], ['Fort Canning', 1.2950, 103.8455], ['Bras Basah', 1.2975, 103.8520], ['Chinatown', 1.2830, 103.8440],
  ['Tanjong Pagar', 1.2765, 103.8455], ['Shenton Way', 1.2775, 103.8495], ['Marina South', 1.2740, 103.8600], ['Gardens by the Bay', 1.2815, 103.8645],
  ['Marina Barrage', 1.2805, 103.8710], ['Kallang', 1.2985, 103.8660], ['Bugis', 1.2990, 103.8555], ['Outram', 1.2800, 103.8390], ['Marina East', 1.2900, 103.8700]];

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
  minimap(player, police, target, raceStart) {
    const g = this.mctx, W = this.mini.width, H = this.mini.height, { cv, S } = this.map, { x0, z0 } = this.C.bounds;
    const zoom = (1.15 - Math.min(.45, player.speed / 90)) * W / 180;
    g.save(); g.clearRect(0, 0, W, H); g.beginPath(); g.arc(W / 2, H / 2, W / 2, 0, 7); g.clip();
    g.fillStyle = '#1d1f27'; g.fillRect(0, 0, W, H);
    g.translate(W / 2, H / 2); g.rotate(-Math.PI / 2 - player.a); g.scale(zoom, zoom);
    g.drawImage(cv, -(player.x - x0) * S, -(player.z - z0) * S);
    const dot = (x, z, col, r) => { g.fillStyle = col; g.beginPath(); g.arc((x - player.x) * S, (z - player.z) * S, r / zoom, 0, 7); g.fill(); };
    if (raceStart) dot(raceStart[0], raceStart[1], '#ffb347', 6);
    if (target) dot(target[0], target[1], '#ffd447', 6);
    for (const c of police) dot(c.car.x, c.car.z, Math.floor(performance.now() / 250) % 2 ? '#ff3b3b' : '#3b7bff', 4.5);
    g.restore();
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
  }
  banner(title, sub = '', secs = 3, cls = '') {
    const b = this.el.banner; b.hidden = false; b.className = cls;
    b.innerHTML = ''; const h = document.createElement('b'); h.textContent = title; b.append(h);
    if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s); }
    this.bannerT = secs;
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
