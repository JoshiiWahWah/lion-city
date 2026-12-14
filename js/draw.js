'use strict';
// World drawing: ground, decals, trees, 2.5D buildings, planes, light sources, overview map.
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) * f, 0, 255) | 0, g = clamp(((n >> 8) & 255) * f, 0, 255) | 0, b = clamp((n & 255) * f, 0, 255) | 0;
  return `rgb(${r},${g},${b})`;
}
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return `${n >> 16 & 255},${n >> 8 & 255},${n & 255}`; }
const inView = (r, v, pad = 0) => r.x + (r.w || 0) > v.x - pad && r.x < v.x + v.w + pad && r.y + (r.h || 0) > v.y - pad && r.y < v.y + v.h + pad;
function zebra(ctx, px, py, v) {
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  for (let i = 0; i < 6; i++) v ? ctx.fillRect(px + 4 + i * 10, py + 2, 6, 12) : ctx.fillRect(px + 2, py + 4 + i * 10, 12, 6);
}

W.drawGround = (ctx, view, time, wet) => {
  const x0 = Math.max(0, Math.floor(view.x / TILE)), y0 = Math.max(0, Math.floor(view.y / TILE));
  const x1 = Math.min(MW - 1, Math.floor((view.x + view.w) / TILE)), y1 = Math.min(MH - 1, Math.floor((view.y + view.h) / TILE));
  const col = [wet ? '#284d33' : '#2f5e3a', wet ? '#22212a' : '#2b2a33', wet ? '#4f4b5a' : '#5d5868', '#173a5a', wet ? '#bba578' : '#d9c08a', wet ? '#33323b' : '#3d3c46'];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * MW + x, t = W.tiles[i], px = x * TILE, py = y * TILE;
    ctx.fillStyle = W.bridge[i] ? '#3a3944' : col[t]; ctx.fillRect(px, py, TILE + 1, TILE + 1);
    if (t === WATER) {
      ctx.strokeStyle = 'rgba(160,210,255,.12)'; ctx.beginPath();
      const s = Math.sin(time * 1.3 + x * .9 + y * .7) * 6;
      ctx.moveTo(px + 8, py + 20 + s); ctx.lineTo(px + 40, py + 20 + s); ctx.moveTo(px + 24, py + 46 - s); ctx.lineTo(px + 58, py + 46 - s);
      ctx.stroke();
    } else if (t === ROAD) {
      const vr = x % BLK < 2, hr = y % BLK < 2;
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      if (vr && !hr && x % BLK === 0) for (let k = 0; k < 2; k++) ctx.fillRect(px + TILE - 1.5, py + 8 + k * 32, 3, 16);
      if (hr && !vr && y % BLK === 0) for (let k = 0; k < 2; k++) ctx.fillRect(px + 8 + k * 32, py + TILE - 1.5, 16, 3);
      if (vr && !hr && W.t(x, y - 1) === ROAD && (y - 1) % BLK < 2) zebra(ctx, px, py, true);
      if (hr && !vr && W.t(x - 1, y) === ROAD && (x - 1) % BLK < 2) zebra(ctx, px, py, false);
      if (W.bridge[i]) { // railings where the bridge meets water
        ctx.fillStyle = '#c9ccd6';
        if (W.t(x - 1, y) === WATER) ctx.fillRect(px, py, 4, TILE);
        if (W.t(x + 1, y) === WATER) ctx.fillRect(px + TILE - 4, py, 4, TILE);
        if (W.t(x, y - 1) === WATER) ctx.fillRect(px, py, TILE, 4);
        if (W.t(x, y + 1) === WATER) ctx.fillRect(px, py + TILE - 4, TILE, 4);
      }
    } else if (t === SAND) { // surf line where sand meets the sea
      const f = 3 + Math.sin(time * 2 + x) * 3;
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      if (W.t(x, y + 1) === WATER || y === MH - 1) ctx.fillRect(px, py + TILE - 6 - f, TILE, 4);
      if (W.t(x + 1, y) === WATER) ctx.fillRect(px + TILE - 6 - f, py, 4, TILE);
    } else if (t === WALK || t === TARMAC) {
      ctx.fillStyle = 'rgba(0,0,0,.08)'; ctx.fillRect(px, py, TILE, 1); ctx.fillRect(px, py, 1, TILE);
    }
  }
  for (const L of W.busLanes) for (let t = L.t0; t <= L.t1; t++) { // red kerbside strips, yellow edge line
    const k0 = L.k * BLK, tx = L.v ? k0 : t, ty = L.v ? t : k0, px = tx * TILE, py = ty * TILE, D2 = 2 * TILE;
    if (laneDir(tx, ty) < 0 || !inView({ x: px, y: py, w: L.v ? D2 : TILE, h: L.v ? TILE : D2 }, view)) continue;
    ctx.fillStyle = wet ? 'rgba(150,44,40,.78)' : 'rgba(172,52,44,.85)';
    if (L.v) { ctx.fillRect(px, py, 22, TILE); ctx.fillRect(px + D2 - 22, py, 22, TILE); } else { ctx.fillRect(px, py, TILE, 22); ctx.fillRect(px, py + D2 - 22, TILE, 22); }
    ctx.fillStyle = '#f2c230';
    if (L.v) { ctx.fillRect(px + 22, py, 2, TILE); ctx.fillRect(px + D2 - 24, py, 2, TILE); } else { ctx.fillRect(px, py + 22, TILE, 2); ctx.fillRect(px, py + D2 - 24, TILE, 2); }
    if (t % 3) continue;
    ctx.fillStyle = 'rgba(255,240,200,.85)'; ctx.font = 'bold 9px Figtree,sans-serif'; ctx.textAlign = 'center';
    for (const [ox, oy] of L.v ? [[11, 32], [D2 - 11, 32]] : [[32, 11], [32, D2 - 11]]) {
      ctx.save(); ctx.translate(px + ox, py + oy); if (L.v) ctx.rotate(-Math.PI / 2); ctx.fillText('BUS LANE', 0, 3); ctx.restore();
    }
  }
  for (const p of W.pools) {
    if (!inView(p, view)) continue;
    ctx.fillStyle = '#eef3f6'; ctx.fillRect(p.x - 3, p.y - 3, p.w + 6, p.h + 6);
    ctx.fillStyle = '#3fb6e0'; ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(p.x + 4, p.y + 4 + Math.sin(time * 2 + p.x) * 2, p.w - 8, 2);
  }
  const r = W.runway;
  if (inView(r, view)) {
    ctx.fillStyle = '#26252d'; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.fillRect(r.x + 4, r.y, 3, r.h); ctx.fillRect(r.x + r.w - 7, r.y, 3, r.h);
    for (let y = r.y + 140; y < r.y + r.h - 140; y += 70) ctx.fillRect(r.x + r.w / 2 - 2, y, 4, 36);
    for (let k = 0; k < 8; k++) { ctx.fillRect(r.x + 14 + k * 17, r.y + 16, 9, 70); ctx.fillRect(r.x + 14 + k * 17, r.y + r.h - 86, 9, 70); }
    ctx.font = 'bold 34px Figtree,sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('20', r.x + r.w / 2, r.y + 130); ctx.fillText('02', r.x + r.w / 2, r.y + r.h - 100);
  }
};

W.drawMarks = (ctx, view) => {
  ctx.font = 'bold 11px Figtree,sans-serif'; ctx.textAlign = 'center';
  for (const g of W.erp) {
    if (!inView(g, view)) continue;
    ctx.fillStyle = '#d8dce6'; ctx.fillRect(g.x, g.y, g.w, g.h);
    ctx.fillStyle = '#1f6fd1'; ctx.fillText('ERP', g.x + g.w / 2, g.y + g.h / 2 + 4);
  }
  for (const c of W.cams) {
    if (!inView(c, view, 20)) continue;
    ctx.fillStyle = '#e8e3d9'; ctx.fillRect(c.x - 5, c.y - 5, 10, 10);
    ctx.fillStyle = c.cd > 4.6 ? '#fff' : '#333'; ctx.fillRect(c.x - 3, c.y - 3, 6, 6);
  }
};

W.drawTrees = (ctx, view, cam) => {
  for (const t of W.trees) {
    if (!inView(t, view, 40)) continue;
    const ox = (t.x - cam.x) * PERSP * 2.2, oy = (t.y - cam.y) * PERSP * 2.2;
    ctx.fillStyle = 'rgba(0,0,0,.25)'; circ(ctx, t.x + 3, t.y + 4, t.r);
    if (t.palm) {
      ctx.fillStyle = '#2f7d3f';
      for (let i = 0; i < 6; i++) {
        ctx.save(); ctx.translate(t.x + ox * 1.6, t.y + oy * 1.6); ctx.rotate(i * Math.PI / 3 + t.x);
        ctx.beginPath(); ctx.ellipse(t.r * .55, 0, t.r * .62, t.r * .2, 0, 0, 7); ctx.fill(); ctx.restore();
      }
      ctx.fillStyle = '#7a5a34'; circ(ctx, t.x + ox * 1.6, t.y + oy * 1.6, 3);
      continue;
    }
    ctx.fillStyle = '#245a32'; circ(ctx, t.x + ox, t.y + oy, t.r);
    ctx.fillStyle = '#3c8a4a'; circ(ctx, t.x + ox * 1.3 - t.r * .25, t.y + oy * 1.3 - t.r * .25, t.r * .6);
  }
};

const FACES = [[0, 1, 0, -1], [1, 2, 1, 0], [2, 3, 0, 1], [3, 0, -1, 0]];
const INSET = new Set(['tower', 'mall', 'hotel', 'hospital', 'police', 'terminal', 'resort', 'ctower', 'market']);
W.drawBuildings = (ctx, view, cam, night, insideCover) => {
  const vis = [];
  for (const b of W.b) if (!b.hidden && inView(b, view, 160)) vis.push(b);
  const dist = b => Math.hypot(b.x + b.w / 2 - cam.x, b.y + b.h / 2 - cam.y);
  vis.sort((a, b) => dist(b) - dist(a));
  for (const b of vis) {
    const k = b.ht * PERSP, ox = clamp((b.x + b.w / 2 - cam.x) * k, -120, 120), oy = clamp((b.y + b.h / 2 - cam.y) * k, -120, 120);
    const P4 = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
    ctx.globalAlpha = insideCover === b ? .28 : 1;
    const order = FACES.slice().sort((f, g) => (g[2] * ox + g[3] * oy) - (f[2] * ox + f[3] * oy));
    for (const [i, j, nx, ny] of order) {
      const a = P4[i], c = P4[j];
      ctx.fillStyle = shade(b.wall || b.roof, nx ? .72 : .58);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(c[0] + ox, c[1] + oy); ctx.lineTo(a[0] + ox, a[1] + oy); ctx.fill();
      if (nx * ox + ny * oy < 0 && b.floors > 1 && b.kind !== 'boom' && b.kind !== 'leg' && b.kind !== 'chimney') {
        ctx.strokeStyle = night ? 'rgba(255,214,140,.55)' : 'rgba(0,0,0,.16)';
        ctx.setLineDash(night ? [5, 6] : []); ctx.lineWidth = 1.5; ctx.beginPath();
        for (let f = 1; f < b.floors; f++) { const s = f / b.floors; ctx.moveTo(a[0] + ox * s, a[1] + oy * s); ctx.lineTo(c[0] + ox * s, c[1] + oy * s); }
        ctx.stroke(); ctx.setLineDash([]);
        if (b.accent) { ctx.strokeStyle = b.accent; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(a[0] + ox * .92, a[1] + oy * .92); ctx.lineTo(c[0] + ox * .92, c[1] + oy * .92); ctx.stroke(); }
      }
    }
    const rx = b.x + ox, ry = b.y + oy;
    ctx.fillStyle = b.roof; ctx.fillRect(rx, ry, b.w, b.h);
    ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.strokeStyle = 'rgba(0,0,0,.2)'; ctx.lineWidth = 2;
    if (b.kind === 'hdb') { ctx.fillRect(rx + b.w * .2, ry + 14, 34, b.h - 28); ctx.fillRect(rx + b.w * .7, ry + 14, 34, b.h - 28); }
    else if (INSET.has(b.kind)) ctx.fillRect(rx + b.w * .25, ry + b.h * .25, b.w * .5, b.h * .5);
    else if (b.kind === 'carpark') { ctx.strokeStyle = 'rgba(255,255,255,.35)'; for (let i = 1; i < 9; i++) { const x = rx + i * b.w / 9; ctx.beginPath(); ctx.moveTo(x, ry + 10); ctx.lineTo(x, ry + 50); ctx.moveTo(x, ry + b.h - 50); ctx.lineTo(x, ry + b.h - 10); ctx.stroke(); } }
    else if (b.kind === 'shop') { ctx.fillStyle = 'rgba(120,40,30,.35)'; ctx.fillRect(rx, ry + b.h * .45, b.w, b.h * .1); }
    else if (b.kind === 'warehouse' || b.kind === 'container') {
      ctx.beginPath(); const n = b.kind === 'warehouse' ? 8 : 6;
      for (let i = 1; i < n; i++) { const x = rx + i * b.w / n; ctx.moveTo(x, ry + 3); ctx.lineTo(x, ry + b.h - 3); }
      ctx.stroke();
    } else if (b.kind === 'boom') {
      ctx.beginPath();
      for (let y = 0; y < b.h - 20; y += 26) { ctx.moveTo(rx + 4, ry + y); ctx.lineTo(rx + b.w - 4, ry + y + 26); ctx.moveTo(rx + b.w - 4, ry + y); ctx.lineTo(rx + 4, ry + y + 26); }
      ctx.stroke();
    } else if (b.kind === 'house') { ctx.beginPath(); ctx.moveTo(rx + 4, ry + b.h / 2); ctx.lineTo(rx + b.w - 4, ry + b.h / 2); ctx.stroke(); }
    else if (b.kind === 'chimney') { ctx.fillStyle = '#1d1a19'; circ(ctx, rx + b.w / 2, ry + b.h / 2, b.w * .32); }
    if (b.num) { ctx.fillStyle = b.accent; ctx.font = 'bold 18px Figtree,sans-serif'; ctx.textAlign = 'center'; ctx.fillText('BLK ' + b.num, rx + b.w / 2, ry + b.h / 2 + 6); }
    if (b.kind === 'hospital') { ctx.fillStyle = '#e03a3e'; ctx.fillRect(rx + b.w / 2 - 6, ry + b.h / 2 - 20, 12, 40); ctx.fillRect(rx + b.w / 2 - 20, ry + b.h / 2 - 6, 40, 12); }
    if (b.label) { ctx.fillStyle = b.kind === 'police' ? '#fff' : b.kind === 'terminal' ? '#24384f' : '#fff3d6'; ctx.font = 'bold 17px Figtree,sans-serif'; ctx.textAlign = 'center'; ctx.fillText(b.label, rx + b.w / 2, ry + b.h / 2 + 6); }
    ctx.globalAlpha = 1;
  }
  for (const n of W.neon) { if (!inView(n, view)) continue; ctx.fillStyle = night ? n.c : shade(n.c, .7); ctx.fillRect(n.x, n.y, n.w, n.h); }
};

function drawPlane(c, x, y, a, s, shadow) {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s);
  c.beginPath();
  for (const m of [1, -1]) { c.moveTo(14, 8 * m); c.lineTo(-22, 66 * m); c.lineTo(-36, 66 * m); c.lineTo(-14, 8 * m); c.moveTo(-50, 7 * m); c.lineTo(-66, 30 * m); c.lineTo(-76, 30 * m); c.lineTo(-68, 7 * m); }
  c.fill();
  c.beginPath(); c.roundRect(-74, -9, 148, 18, 9); c.fill();
  if (!shadow) {
    c.fillStyle = '#2de2c4'; c.fillRect(-60, -2.5, 112, 5);
    c.fillStyle = '#5b6470'; c.fillRect(-10, -36, 14, 8); c.fillRect(-10, 28, 14, 8);
    c.fillStyle = '#1f2b38'; c.fillRect(60, -5, 7, 10);
  }
  c.restore();
}
W.drawPlanes = (ctx, view, jet) => {
  const list = jet ? [W.jet] : W.planes;
  for (const p of list) {
    if (!inView(p, view, 260) || (jet && p.wait > 0 && p.y > W.runway.y + W.runway.h)) continue;
    const s = 1 + p.alt * .55;
    ctx.fillStyle = 'rgba(0,0,0,.3)'; drawPlane(ctx, p.x + 6 + p.alt * 90, p.y + 8 + p.alt * 130, p.a, 1, true);
    ctx.fillStyle = '#eef1f5'; drawPlane(ctx, p.x, p.y, p.a, s);
  }
};

// light sources inside the view, for the lighting pass
W.lights = view => {
  const out = [];
  for (const l of W.lamps) if (inView(l, view, 140)) out.push({ x: l.x, y: l.y, r: 150, c: '255,206,140', a: .4, add: .16 });
  for (const n of W.neon) if (inView(n, view, 100)) out.push({ x: n.x + n.w / 2, y: n.y + n.h / 2, r: 62, c: hexRgb(n.c), a: .4, add: .5 });
  for (const p of W.pools) if (inView(p, view, 80)) out.push({ x: p.x + p.w / 2, y: p.y + p.h / 2, r: 60, c: '90,210,255', a: .3, add: .3 });
  for (const s of W.mrt.stations) if (inView(s, view, 160)) out.push({ x: s.x, y: s.y, r: 150, c: '230,238,255', a: .5, add: .22 });
  const wh = W.park.wheel;
  if (inView(wh, view, 120)) for (let i = 0; i < 4; i++) out.push({ x: wh.x + Math.cos(i * 1.57) * wh.r, y: wh.y - 30 + Math.sin(i * 1.57) * wh.r, r: 70, c: ['255,90,190', '45,226,196', '255,210,63', '123,108,255'][i], a: .4, add: .5 });
  const r = W.runway;
  if (inView(r, view, 60)) for (let y = r.y; y < r.y + r.h; y += 128) for (const x of [r.x + 4, r.x + r.w - 4]) out.push({ x, y, r: 34, c: '255,236,190', a: .5, add: .45 });
  return out;
};

W.renderMap = cv => {
  const g = cv.getContext('2d'), s = cv.width / WW;
  const cs = ['#2f5e3a', '#24232b', '#5d5868', '#1d4a72', '#d9c08a', '#3d3c46'];
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    g.fillStyle = cs[W.tiles[y * MW + x]]; g.fillRect(x * TILE * s, y * TILE * s, TILE * s + .6, TILE * s + .6);
  }
  g.fillStyle = '#26252d'; const r = W.runway; g.fillRect(r.x * s, r.y * s, r.w * s, r.h * s);
  g.fillStyle = '#3fb6e0'; for (const p of W.pools) g.fillRect(p.x * s, p.y * s, p.w * s, p.h * s);
  for (const b of W.b) { if (b.hidden || b.kind === 'boom') continue; g.fillStyle = b.kind === 'linkway' ? b.roof : shade(b.roof, .9); g.fillRect(b.x * s, b.y * s, b.w * s, b.h * s); }
  g.fillStyle = '#eef1f5'; for (const p of W.planes) g.fillRect((p.x - 70) * s, (p.y - 8) * s, 140 * s, 16 * s);
  g.strokeStyle = '#d23a3a'; g.lineWidth = 4; g.lineJoin = 'round'; g.beginPath();
  W.mrt.pts.forEach(([x, y], i) => i ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s)); g.stroke();
  g.fillStyle = '#fff'; for (const st of W.mrt.stations) { g.beginPath(); g.arc(st.x * s, st.y * s, 5, 0, 7); g.fill(); }
};

// the elevated MRT: viaduct over the road median, platforms either side of the track, and the train
W.drawMRT = (ctx, view, tr, night) => {
  const { pts, stations } = W.mrt;
  const line = (ox, oy) => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x + ox, y + oy) : ctx.moveTo(x + ox, y + oy)); ctx.stroke(); };
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 30; line(7, 10);
  ctx.strokeStyle = '#8d8a94'; ctx.lineWidth = 26; line(0, 0);
  ctx.strokeStyle = '#6b6872'; ctx.lineWidth = 1.6;
  for (let i = 1; i < pts.length; i++) { // two rails
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], l = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / l, ny = (bx - ax) / l;
    for (const o of [-5, 5]) { ctx.beginPath(); ctx.moveTo(ax + nx * o, ay + ny * o); ctx.lineTo(bx + nx * o, by + ny * o); ctx.stroke(); }
  }
  ctx.font = 'bold 13px Figtree,sans-serif'; ctx.textAlign = 'center';
  for (const st of stations) {
    if (!inView({ x: st.x - 120, y: st.y - 120, w: 240, h: 240 }, view)) continue;
    ctx.save(); ctx.translate(st.x, st.y); ctx.rotate(W.mrtAt(st.s).a);
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-98, -26, 210, 64);
    for (const y of [-34, 14]) { ctx.fillStyle = '#e9e5dd'; ctx.fillRect(-105, y, 210, 20); ctx.fillStyle = '#d23a3a'; ctx.fillRect(-105, y + (y < 0 ? 0 : 16), 210, 4); }
    ctx.restore();
    ctx.fillStyle = 'rgba(14,8,22,.75)'; const w = ctx.measureText(st.name).width + 12;
    ctx.beginPath(); ctx.roundRect(st.x - w / 2, st.y - 62, w, 19, 5); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(st.name, st.x, st.y - 48);
  }
  for (let i = 0; i < 4; i++) {
    const p = W.mrtAt(tr.s + (i - 1.5) * 47);
    if (!inView(p, view, 40)) continue;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-20, -5, 46, 18);
    ctx.fillStyle = '#eef0f2'; ctx.beginPath(); ctx.roundRect(-22, -8, 44, 16, i === 0 || i === 3 ? 6 : 2); ctx.fill();
    ctx.fillStyle = night ? '#ffe9a8' : '#2a3448'; ctx.fillRect(-18, -6, 36, 3); ctx.fillRect(-18, 3, 36, 3);
    ctx.fillStyle = '#d23a3a'; ctx.fillRect(-22, -1, 44, 2);
    ctx.restore();
  }
};

// Shiokland: figure-of-eight coaster, big wheel, the sign
W.drawPark = (ctx, view, u, t) => {
  const p = W.park;
  if (!inView({ x: p.cx - 180, y: p.cy - 140, w: 360, h: 360 }, view)) return;
  const track = (ox, oy) => { ctx.beginPath(); for (let k = 0; k <= 126; k++) { const q = W.coasterAt(k / 20); k ? ctx.lineTo(q.x + ox, q.y + oy) : ctx.moveTo(q.x + ox, q.y + oy); } ctx.stroke(); };
  ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let k = 0; k < 126; k += 7) { const q = W.coasterAt(k / 20); ctx.fillRect(q.x + 2, q.y + 3, 4, 4); }
  ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 9; track(6, 9);
  ctx.strokeStyle = '#3a6fd8'; ctx.lineWidth = 7; track(0, 0);
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 1.6; track(0, 0);
  for (let i = 0; i < 3; i++) {
    const q = W.coasterAt(u - i * .16);
    ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.a);
    ctx.fillStyle = '#ef3340'; ctx.beginPath(); ctx.roundRect(-7, -5, 14, 10, 3); ctx.fill();
    ctx.fillStyle = '#ffe1e6'; ctx.fillRect(-3, -3, 6, 6); ctx.restore();
  }
  const w = p.wheel, hy = w.y - 30; // the wheel stands up, so it is drawn raised off its base
  ctx.strokeStyle = '#7a7486'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(w.x - 22, w.y + 14); ctx.lineTo(w.x, hy); ctx.lineTo(w.x + 22, w.y + 14); ctx.stroke();
  ctx.strokeStyle = '#e8e4f0'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(w.x, hy, w.r, 0, 7); ctx.stroke();
  ctx.lineWidth = 1;
  for (let i = 0; i < 8; i++) {
    const a = t * .35 + i * Math.PI / 4, gx = w.x + Math.cos(a) * w.r, gy = hy + Math.sin(a) * w.r;
    ctx.beginPath(); ctx.moveTo(w.x, hy); ctx.lineTo(gx, gy); ctx.stroke();
    ctx.fillStyle = ['#ff5aa8', '#2de2c4', '#ffd23f', '#7b6cff'][i % 4]; ctx.beginPath(); ctx.roundRect(gx - 5, gy - 3, 10, 9, 2); ctx.fill();
  }
  ctx.font = '22px Anton,Impact,sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#2a1430';
  ctx.strokeText('SHIOKLAND', p.sign.x, p.sign.y); ctx.fillStyle = '#ff7ac8'; ctx.fillText('SHIOKLAND', p.sign.x, p.sign.y);
};

// pill signs for places you can use on foot; the one in reach gets an F bubble
const SIGN = { eat: ['MAKAN', '#ff8a3d'], mrt: ['MRT', '#d23a3a'], bank: ['BANK', '#2bb07f'], park: ['TICKETS', '#ff7ac8'], cars: ['CAR SHOWROOM', '#6fa8ff'] };
W.drawSigns = (ctx, view, list, near) => {
  ctx.font = 'bold 11px Figtree,sans-serif'; ctx.textAlign = 'center';
  for (const s of list) {
    if (!inView(s, view, 80)) continue;
    const [txt, col] = SIGN[s.kind], w = ctx.measureText(txt).width + 14;
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.roundRect(s.x - w / 2 + 2, s.y - 28, w, 18, 5); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(s.x - w / 2, s.y - 30, w, 18, 5); ctx.fill(); circ(ctx, s.x, s.y, 4);
    ctx.fillStyle = '#fff'; ctx.fillText(txt, s.x, s.y - 17);
    if (s === near) {
      ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.roundRect(s.x - 11, s.y - 56, 22, 20, 5); ctx.fill();
      ctx.fillStyle = '#120c1c'; ctx.font = 'bold 14px Figtree,sans-serif'; ctx.fillText('F', s.x, s.y - 41); ctx.font = 'bold 11px Figtree,sans-serif';
    }
  }
};
