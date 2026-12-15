'use strict';
// World drawing: ground, roads, decals, trees, 2.5D buildings, light sources, the underground MRT, overview map.
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) * f, 0, 255) | 0, g = clamp(((n >> 8) & 255) * f, 0, 255) | 0, b = clamp((n & 255) * f, 0, 255) | 0;
  return `rgb(${r},${g},${b})`;
}
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return `${n >> 16 & 255},${n >> 8 & 255},${n & 255}`; }
const inView = (r, v, pad = 0) => r.x + (r.w || 0) > v.x - pad && r.x < v.x + v.w + pad && r.y + (r.h || 0) > v.y - pad && r.y < v.y + v.h + pad;
const polyPath = (c, rings, ox = 0, oy = 0) => { c.beginPath(); for (const r of rings) r.forEach(([x, y], i) => i ? c.lineTo(x + ox, y + oy) : c.moveTo(x + ox, y + oy)); };
const linePath = (c, pts) => pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));

// rippled water: a tile pattern drifted over time
const WAVES = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.strokeStyle = 'rgba(160,210,255,.12)'; g.lineWidth = 1.2; g.beginPath();
  for (const [x, y, l] of [[8, 20, 32], [70, 34, 40], [24, 62, 34], [84, 88, 30], [6, 104, 38], [52, 118, 26]]) { g.moveTo(x, y); g.lineTo(x + l, y); }
  g.stroke(); return c;
})();
let wavePat = null;
// lane lines for an edge, worked out once: dashed lines between lanes, and the centre line of two-way roads
function laneLines(e) {
  if (e.lines) return e.lines;
  const out = [];
  if (e.k < 6 || e.w > 5.5 * PX) {
    if (!e.o) {
      out.push(e.pts);
      const per = Math.max(1, Math.floor(e.lanes / 2));
      for (let i = 1; i < per; i++) for (const s of [1, -1]) out.push(offsetLine(e.pts, s * e.w / 2 * i / per));
    } else for (let i = 1; i < e.lanes; i++) out.push(offsetLine(e.pts, -e.w / 2 + e.w * i / e.lanes));
  }
  return (e.lines = out);
}
const busLines = e => e.busL || (e.busL = (e.o ? [1] : [1, -1]).map(s => ({ strip: offsetLine(e.pts, s * (e.w / 2 - e.busW / 2)), edge: offsetLine(e.pts, s * (e.w / 2 - e.busW)) })));

W.drawGround = (ctx, view, time, wet) => {
  ctx.fillStyle = wet ? '#4f4b5a' : '#5d5868'; ctx.fillRect(view.x, view.y, view.w, view.h);
  ctx.fillStyle = wet ? '#5b5767' : '#6a6576';
  for (const p of W.inRect(W.L.plaza, view)) { polyPath(ctx, p.rings); ctx.fill('evenodd'); }
  ctx.fillStyle = wet ? '#284d33' : '#2f5e3a';
  for (const p of W.inRect(W.L.green, view)) { polyPath(ctx, p.rings); ctx.fill('evenodd'); }
  ctx.strokeStyle = wet ? '#5f5b6b' : '#6f6a7b'; ctx.lineCap = ctx.lineJoin = 'round';
  for (const p of W.inRect(W.L.paths, view)) { if (p.br) continue; ctx.lineWidth = p.w; ctx.beginPath(); linePath(ctx, p.pts); ctx.stroke(); }
  const water = W.inRect(W.L.water, view);
  if (water.length) {
    if (!wavePat) wavePat = ctx.createPattern(WAVES, 'repeat');
    wavePat.setTransform(new DOMMatrix().translate(Math.sin(time * .5) * 24, (time * 6) % 128));
    for (const p of water) { polyPath(ctx, p.rings); ctx.fillStyle = '#173a5a'; ctx.fill('evenodd'); ctx.fillStyle = wavePat; ctx.fill('evenodd'); }
  }
  ctx.fillStyle = wet ? '#46424f' : '#524e5c';
  for (const p of W.inRect(W.L.decks, view)) { polyPath(ctx, p.rings); ctx.fill('evenodd'); }
  const edges = W.inRect(W.L.edges, view);
  const low = edges.filter(e => !e.br && e.l <= 0), high = edges.filter(e => e.br || e.l > 0).sort((a, b) => a.l - b.l);
  const asphalt = wet ? '#22212a' : '#2b2a33', kerb = wet ? '#6c6878' : '#7d7888';
  const roads = (list, over) => { // kerbs first, then the asphalt, each batched by width so junctions join up
    const byW = new Map();
    for (const e of list) (byW.get(e.w) || byW.set(e.w, []).get(e.w)).push(e);
    ctx.lineCap = over ? 'butt' : 'round';
    if (over) { // bridges and flyovers: a drop shadow, then their own kerbs, square-ended so they run into the road below
      ctx.strokeStyle = 'rgba(0,0,0,.35)';
      for (const [w, es] of byW) { ctx.lineWidth = w + 3 * PX; ctx.beginPath(); for (const e of es) linePath(ctx, e.pts.map(([x, y]) => [x + 10, y + 14])); ctx.stroke(); }
    }
    ctx.strokeStyle = kerb; for (const [w, es] of byW) { ctx.lineWidth = w + 1.2 * PX; ctx.beginPath(); for (const e of es) linePath(ctx, e.pts); ctx.stroke(); }
    ctx.lineCap = 'round'; ctx.strokeStyle = asphalt; for (const [w, es] of byW) { ctx.lineWidth = w; ctx.beginPath(); for (const e of es) linePath(ctx, e.pts); ctx.stroke(); }
    ctx.lineCap = 'butt'; ctx.setLineDash([3 * PX, 6 * PX]); ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2.5; ctx.beginPath();
    for (const e of list) for (const L of laneLines(e)) linePath(ctx, L);
    ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'round';
    for (const e of list) {
      if (!e.bus) continue;
      for (const L of busLines(e)) {
        ctx.strokeStyle = wet ? 'rgba(150,44,40,.78)' : 'rgba(172,52,44,.85)'; ctx.lineWidth = e.busW; ctx.beginPath(); linePath(ctx, L.strip); ctx.stroke();
        ctx.strokeStyle = '#f2c230'; ctx.lineWidth = 2; ctx.beginPath(); linePath(ctx, L.edge); ctx.stroke();
      }
    }
    if (over) {
      ctx.strokeStyle = '#c9ccd6'; ctx.lineWidth = 4; ctx.beginPath();
      for (const e of list) for (const [ax, ay, bx, by] of e.rails || []) { ctx.moveTo(ax, ay); ctx.lineTo(bx, by); }
      ctx.stroke();
    }
  };
  roads(low, false);
  if (high.length) roads(high, true);
  // BUS LANE lettering every 60 m or so
  ctx.fillStyle = 'rgba(255,240,200,.85)'; ctx.font = 'bold 9px Figtree,sans-serif'; ctx.textAlign = 'center';
  for (const e of edges) {
    if (!e.bus) continue;
    for (let s = 20 * PX; s < e.len; s += 60 * PX) for (const side of e.o ? [1] : [1, -1]) {
      const p = W.pose(e.i, side > 0 ? s : e.len - s, side, e.w / 2 - e.busW / 2);
      if (!inView(p, view, 40)) continue;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a + Math.PI / 2); ctx.fillText('BUS LANE', 0, 3); ctx.restore();
    }
  }
};

W.drawMarks = (ctx, view) => {
  ctx.font = 'bold 11px Figtree,sans-serif'; ctx.textAlign = 'center';
  for (const g of W.erp) { // a gantry across the whole road
    if (!inView(g, view, g.hw + 20)) continue;
    ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.a);
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(2, -g.hw - 6 + 4, 8, 2 * g.hw + 12);
    ctx.fillStyle = '#d8dce6'; ctx.fillRect(-4, -g.hw - 6, 8, 2 * g.hw + 12);
    ctx.fillStyle = '#1f6fd1'; for (const y of [-g.hw / 2, g.hw / 2]) { ctx.save(); ctx.translate(0, y); ctx.rotate(Math.PI / 2); ctx.fillText('ERP', 0, 4); ctx.restore(); }
    ctx.restore();
  }
  for (const c of W.cams) { // a camera post at the left kerb
    const x = c.x + Math.sin(c.a) * (c.hw + 10), y = c.y - Math.cos(c.a) * (c.hw + 10);
    if (!inView({ x, y }, view, 20)) continue;
    ctx.fillStyle = '#e8e3d9'; ctx.fillRect(x - 5, y - 5, 10, 10);
    ctx.fillStyle = c.cd > 4.6 ? '#fff' : '#333'; ctx.fillRect(x - 3, y - 3, 6, 6);
  }
};

W.drawTrees = (ctx, view, cam) => {
  for (const t of W.inRect(W.L.trees, view, 40)) {
    const ox = (t.x - cam.x) * PERSP * 2.2, oy = (t.y - cam.y) * PERSP * 2.2;
    ctx.fillStyle = 'rgba(0,0,0,.25)'; circ(ctx, t.x + 3, t.y + 4, t.r);
    ctx.fillStyle = '#245a32'; circ(ctx, t.x + ox, t.y + oy, t.r);
    ctx.fillStyle = '#3c8a4a'; circ(ctx, t.x + ox * 1.3 - t.r * .25, t.y + oy * 1.3 - t.r * .25, t.r * .6);
  }
};

// buildings: each outline pushed up by its height in a gentle oblique view, faces lit by which way they point
W.drawBuildings = (ctx, view, cam, night, insideCover) => {
  const vis = W.inRect(W.L.b, view, 160);
  const dist = b => (b.cx - cam.x) ** 2 + (b.cy - cam.y) ** 2;
  vis.sort((a, b) => dist(b) - dist(a));
  for (const b of vis) {
    const k = b.ht * PERSP, ox = clamp((b.cx - cam.x) * k, -120, 120), oy = clamp((b.cy - cam.y) * k, -120, 120);
    const k0 = b.base * PERSP, bx = clamp((b.cx - cam.x) * k0, -120, 120), by = clamp((b.cy - cam.y) * k0, -120, 120); // raised parts start off the ground
    ctx.globalAlpha = insideCover === b ? .28 : 1;
    const ring = b.rings[0], faces = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < .5) continue;
      const nx = (c[1] - a[1]) / l * b.cw, ny = -(c[0] - a[0]) / l * b.cw; // outward normal
      faces.push([a, c, nx, ny, nx * (ox - bx) + ny * (oy - by)]);
    }
    faces.sort((f, g) => g[4] - f[4]); // the far side first
    const wall = b.wall || b.roof;
    for (const [a, c, nx, ny, facing] of faces) {
      ctx.fillStyle = shade(wall, .58 + .14 * Math.abs(nx));
      ctx.beginPath(); ctx.moveTo(a[0] + bx, a[1] + by); ctx.lineTo(c[0] + bx, c[1] + by); ctx.lineTo(c[0] + ox, c[1] + oy); ctx.lineTo(a[0] + ox, a[1] + oy); ctx.fill();
      if (facing < 0 && b.floors > 1 && b.kind !== 'carpark') { // floors on the faces toward you, lit windows at night
        ctx.strokeStyle = night ? 'rgba(255,214,140,.55)' : 'rgba(0,0,0,.16)';
        ctx.setLineDash(night ? [5, 6] : []); ctx.lineWidth = 1.5; ctx.beginPath();
        for (let f = 1; f < b.floors; f++) { const s = f / b.floors, x0 = bx + (ox - bx) * s, y0 = by + (oy - by) * s; ctx.moveTo(a[0] + x0, a[1] + y0); ctx.lineTo(c[0] + x0, c[1] + y0); }
        ctx.stroke(); ctx.setLineDash([]);
        if (b.accent) { ctx.strokeStyle = b.accent; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(a[0] + ox * .92 + bx * .08, a[1] + oy * .92 + by * .08); ctx.lineTo(c[0] + ox * .92 + bx * .08, c[1] + oy * .92 + by * .08); ctx.stroke(); }
      }
    }
    ctx.fillStyle = b.roof; polyPath(ctx, b.rings, ox, oy); ctx.fill('evenodd');
    const rx = b.cx + ox, ry = b.cy + oy;
    if (b.kind === 'tower' || b.kind === 'mid') { // plant room on the roof: the outline drawn smaller
      ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.beginPath();
      ring.forEach(([x, y], i) => { const px = rx + (x - b.cx) * .45, py = ry + (y - b.cy) * .45; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
      ctx.fill();
    } else if (b.kind === 'carpark') { // the blue P of a public carpark
      ctx.fillStyle = '#1f5fbf'; ctx.beginPath(); ctx.roundRect(rx - 14, ry - 14, 28, 28, 5); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 20px Figtree,sans-serif'; ctx.textAlign = 'center'; ctx.fillText('P', rx, ry + 7);
    }
    if (b.kind === 'hospital') { ctx.fillStyle = '#e03a3e'; ctx.fillRect(rx - 6, ry - 20, 12, 40); ctx.fillRect(rx - 20, ry - 6, 40, 12); }
    if (b.label) { ctx.fillStyle = '#fff'; ctx.font = 'bold 17px Figtree,sans-serif'; ctx.textAlign = 'center'; ctx.fillText(b.label, rx, ry + 6); }
    ctx.globalAlpha = 1;
  }
  ctx.lineCap = 'round';
  for (const n of W.inRect(W.L.neon, view)) { ctx.strokeStyle = night ? n.c : shade(n.c, .7); ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(n.x1, n.y1); ctx.lineTo(n.x2, n.y2); ctx.stroke(); }
};

// light sources inside the view, for the lighting pass
W.lights = view => {
  const out = [];
  for (const l of W.inRect(W.L.lamps, view, 140)) out.push({ x: l.x, y: l.y, r: 150, c: '255,206,140', a: .4, add: .16 });
  for (const n of W.inRect(W.L.neon, view, 100)) out.push({ x: (n.x1 + n.x2) / 2, y: (n.y1 + n.y2) / 2, r: 62, c: hexRgb(n.c), a: .4, add: .5 });
  for (const s of W.mrt.stations) if (inView({ x: s.ex, y: s.ey }, view, 160)) out.push({ x: s.ex, y: s.ey, r: 110, c: '230,238,255', a: .5, add: .22 });
  return out;
};

// the whole map, drawn once: the minimap and the big map are cut from it
W.renderMap = cv => {
  const g = cv.getContext('2d'), s = cv.width / W.bounds.w;
  g.setTransform(s, 0, 0, s, -W.bounds.x * s, -W.bounds.y * s);
  g.fillStyle = '#5d5868'; g.fillRect(W.bounds.x, W.bounds.y, W.bounds.w, W.bounds.h);
  const fill = (list, col) => { g.fillStyle = col; for (const p of list) { polyPath(g, p.rings); g.fill('evenodd'); } };
  fill(W.green, '#2f5e3a'); fill(W.water, '#1d4a72');
  for (const b of W.b) { g.fillStyle = shade(b.roof, .9); polyPath(g, b.rings); g.fill('evenodd'); }
  g.lineCap = g.lineJoin = 'round';
  for (const k of [6, 5, 4, 3, 7, 2, 1, 0]) {
    g.strokeStyle = k <= 1 ? '#3a3640' : '#24232b';
    for (const e of W.edges) { if (e.k !== k) continue; g.lineWidth = Math.max(1.6 / s, e.w); g.beginPath(); linePath(g, e.pts); g.stroke(); }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
};

// the underground MRT: drawn only while you ride it, as the tunnel seen through the street and the train in it
W.drawMRT = (ctx, view, tr, riding) => {
  if (!riding) return;
  const { pts } = W.mrt;
  ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(8,6,16,.55)'; ctx.lineWidth = 40; ctx.beginPath(); linePath(ctx, pts); ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const p = W.mrtAt(tr.s + (i - 2.5) * 47);
    if (!inView(p, view, 40)) continue;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
    ctx.fillStyle = '#eef0f2'; ctx.beginPath(); ctx.roundRect(-22, -8, 44, 16, i === 0 || i === 5 ? 6 : 2); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.fillRect(-18, -6, 36, 3); ctx.fillRect(-18, 3, 36, 3);
    ctx.fillStyle = '#d23a3a'; ctx.fillRect(-22, -1, 44, 2);
    ctx.restore();
  }
};

// pill signs for places you can use on foot; the one in reach gets an F bubble
const SIGN = { eat: ['MAKAN', '#ff8a3d'], mrt: ['MRT', '#d23a3a'], bank: ['BANK', '#2bb07f'], cars: ['CAR SHOWROOM', '#6fa8ff'] };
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
