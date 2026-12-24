// Directions by road to your job, the story or any place you pick on the map, and the full-screen map itself.
import { route } from './city.js';
import { mainNetwork } from './ai.js';
const $ = id => document.getElementById(id), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), far = d => d < 950 ? `${Math.max(10, Math.round(d / 10) * 10)} m` : `${(d / 1000).toFixed(1)} km`;

export class Gps {
  constructor(C) { Object.assign(this, { C, pin: null, goal: null, pts: [], cum: [], turns: [], i: 0, wait: 0, left: 0, el: $('nav'), main: null }); this.arrow = this.el.querySelector('svg'); this.text = this.el.querySelector('b'); this.sub = this.el.querySelector('small'); }
  // the stretch of edge ei from s0 to s1, both measured from its start; backwards when s1 is smaller
  piece(ei, s0, s1) { const e = this.C.edges[ei], at = s => { let i = 1; while (i < e.cum.length - 1 && e.cum[i] < s) i++; const t = (s - e.cum[i - 1]) / (e.cum[i] - e.cum[i - 1] || 1); return [e.pts[i - 1][0] + (e.pts[i][0] - e.pts[i - 1][0]) * t, e.pts[i - 1][1] + (e.pts[i][1] - e.pts[i - 1][1]) * t]; }, mid = []; e.cum.forEach((s, i) => { if (s > Math.min(s0, s1) + .5 && s < Math.max(s0, s1) - .5) mid.push(e.pts[i]); }); if (s1 < s0) mid.reverse(); return [at(s0), ...mid, at(s1)]; }
  on(x, z) { // the road nearest to a place: the one it's on, or the closest of all
    const C = this.C, r = C.roadAt(x, z, 4), hit = (e, i, t) => { const E = C.edges[e]; return { e, s: E.cum[i] + t * (E.cum[i + 1] - E.cum[i]), E }; }; this.main = this.main || new Set(mainNetwork(C)); if (r && this.main.has(r.e)) return hit(r.e, r.seg, r.t); let best = null, bd = 1e18;
    C.edges.forEach((E, e) => { if (!this.main.has(e) || Math.abs(E.pts[0][0] - x) + Math.abs(E.pts[0][1] - z) > 1500 + E.len) return; for (let i = 0; i < E.pts.length - 1; i++) { const [ax, az] = E.pts[i], dx = E.pts[i + 1][0] - ax, dz = E.pts[i + 1][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = ((ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2) ; if (d < bd) { bd = d; best = [e, i, t]; } } });
    return best && hit(...best);
  }
  plan(p, foot) {
    const C = this.C, A = this.on(p.x, p.z), B = this.on(this.goal.x, this.goal.z); this.pts = []; this.turns = []; this.i = 0; if (!A || !B) return;
    const seg = (ei, s0, s1) => legs.push({ e: C.edges[ei], p: this.piece(ei, s0, s1) }), legs = [], h = A.E.pts, up = Math.cos(Math.atan2(h[h.length - 1][1] - h[0][1], h[h.length - 1][0] - h[0][0]) - p.a) >= 0, one = !foot && A.E.o, d = one || up ? 1 : -1;
    if (A.e === B.e && (!one || B.s >= A.s)) seg(A.e, A.s, B.s);
    else {
      let R = route(C, d > 0 ? A.E.b : A.E.a, B.E.a, !foot), dir = d; if (!R) R = route(C, d > 0 ? A.E.b : A.E.a, B.E.a, false); if (!R) return;
      if (R.length && R[0].e === A.e) { dir = R[0].d; R.shift(); } // quicker the other way: turn round now
      seg(A.e, A.s, dir > 0 ? A.E.len : 0); let cut = false; for (const o of R) { const E = C.edges[o.e]; if (o.e === B.e) { seg(o.e, o.d > 0 ? 0 : E.len, B.s); cut = true; break; } seg(o.e, o.d > 0 ? 0 : E.len, o.d > 0 ? E.len : 0); }
      if (!cut) seg(B.e, 0, B.s);
    }
    let s = 0, was = null, ang = 0; const push = q => { const l = this.pts[this.pts.length - 1]; if (l) s += Math.hypot(q[0] - l[0], q[1] - l[1]); this.pts.push(q); this.cum.push(s); }; this.cum = [];
    for (const g of legs) { const P = g.p, n = P.length, a0 = Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]); if (was !== null) { const t = wrap(a0 - was); if (Math.abs(t) > .55) { const l = this.turns[this.turns.length - 1]; if (l && s - l.s < 22 && l.t * t > 0) { l.t = wrap(l.t + t); l.name = g.e.name || l.name; } else this.turns.push({ s, t, name: g.e.name || '' }); } else if (this.turns.length && !this.turns[this.turns.length - 1].name && s - this.turns[this.turns.length - 1].s < 60) this.turns[this.turns.length - 1].name = g.e.name || ''; } P.forEach(push); was = Math.atan2(P[n - 1][1] - P[n - 2][1], P[n - 1][0] - P[n - 2][0]); }
    this.turns = this.turns.filter(t => Math.abs(t.t) > .55); ang = 0;
  }
  // goal: { x, z, n } or null; f: you or your car. Returns true when a place you picked has been reached
  update(dt, f, goal, foot) {
    this.wait -= dt; const el = this.el, near = goal ? Math.hypot(goal.x - f.x, goal.z - f.z) : 0; if (!goal || near < (goal === this.pin ? 22 : 60) || (goal === this.pin && this.pts.length > 1 && this.goal && this.left < 14 && near < 400)) { this.goal = null; this.pts = []; this.left = 1e9; if (!el.hidden) el.hidden = true; return !!goal && goal === this.pin; }
    const moved = !this.goal || Math.hypot(this.goal.x - goal.x, this.goal.z - goal.z) > 12; let best = 1e9, bi = this.i, bt = 0;
    for (let i = this.i; i < Math.min(this.pts.length - 1, this.i + 14); i++) { const [ax, az] = this.pts[i], [bx, bz] = this.pts[i + 1], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((f.x - ax) * dx + (f.z - az) * dz) / l)), d = Math.hypot(ax + dx * t - f.x, az + dz * t - f.z); if (d < best - .01) { best = d; bi = i; bt = t; } }
    this.i = bi; if ((moved || best > (foot ? 60 : 34)) && this.wait <= 0) { this.goal = { x: goal.x, z: goal.z }; this.wait = 1.2; this.plan(f, foot); this.i = 0; bt = 0; }
    if (this.pts.length < 2) { if (!el.hidden) el.hidden = true; return false; }
    const s = this.cum[this.i] + bt * ((this.cum[this.i + 1] ?? this.cum[this.i]) - this.cum[this.i]); this.s = s; this.left = this.cum[this.cum.length - 1] - s; const n = this.turns.find(t => t.s > s + 4), d = n ? n.s - s : this.left, a = !n ? 0 : Math.max(-2.4, Math.min(2.4, n.t));
    if (el.hidden) el.hidden = false; const T = !n || d > 900 ? `${far(this.left)}` : far(d), S = n && d <= 900 ? (n.name || (a > 0 ? 'Turn right' : 'Turn left')) : (goal.n || 'Straight on').replace(/^Story: /, ''); if (this.text.textContent !== T) this.text.textContent = T; if (this.sub.textContent !== S) this.sub.textContent = S; this.arrow.style.transform = `rotate(${n && d <= 900 ? Math.round(a * 57.3) : 0}deg)`; return false;
  }
  // P turns metres into the canvas's own units; keep: which points are worth drawing
  draw(g, P, width, me, keep = () => true) {
    if (this.pts.length < 2) return; for (const [w, c] of [[width * 1.7, '#1a0f2a'], [width, '#c86bff']]) { g.strokeStyle = c; g.lineWidth = w; g.lineJoin = g.lineCap = 'round'; g.beginPath(); g.moveTo(...P(me.x, me.z)); for (let i = this.i + 1; i < this.pts.length; i++) { const q = this.pts[i]; if (!keep(q)) break; g.lineTo(...P(q[0], q[1])); } g.stroke(); }
  }
}

// the whole map: drag to move, wheel or pinch to zoom, click to set where the GPS takes you
export class CityMap {
  constructor(C, hud, gps) {
    Object.assign(this, { C, hud, gps, cv: $('bigmap'), on: false, k: 0, x: 0, z: 0, me: null, marks: [], rows: [], sharp: null, pts: new Map(), moved: 0 }); const cv = this.cv, B = C.bounds; this.min = 0; this.B = B;
    cv.addEventListener('pointerdown', e => { try { cv.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ } this.pts.set(e.pointerId, [e.clientX, e.clientY]); if (this.pts.size === 1) this.moved = 0; });
    cv.addEventListener('pointermove', e => { const o = this.pts.get(e.pointerId); if (!o) return; const n = [e.clientX, e.clientY], others = [...this.pts].filter(([id]) => id !== e.pointerId); this.moved += Math.hypot(n[0] - o[0], n[1] - o[1]); if (others.length) { const q = others[0][1], d0 = Math.hypot(o[0] - q[0], o[1] - q[1]), d1 = Math.hypot(n[0] - q[0], n[1] - q[1]); this.moved = 99; this.zoom(d1 / (d0 || 1), (n[0] + q[0]) / 2, (n[1] + q[1]) / 2); } else if (this.moved > 7) { this.x -= (n[0] - o[0]) / this.k; this.z -= (n[1] - o[1]) / this.k; } this.pts.set(e.pointerId, n); this.draw(); });
    const up = e => { const had = this.pts.delete(e.pointerId); if (had && e.type === 'pointerup' && this.moved <= 7) this.tap(e.clientX, e.clientY, e.pointerType === 'touch' ? 24 : 15); }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * .0014), e.clientX, e.clientY); }, { passive: false });
  }
  open(me, marks) { this.on = true; this.me = me; this.marks = marks; const W = this.cv.clientWidth, H = this.cv.clientHeight; this.min = Math.min(W / (this.B.x1 - this.B.x0), H / (this.B.z1 - this.B.z0)) * .94; this.k = this.k || Math.max(this.min, Math.min(W, H) / 4200); const box = this.C.zones.find(o => me.x > o[0] && me.x < o[2] && me.z > o[1] && me.z < o[3]), mid = (v, lo, hi, half) => hi - lo < half * 2 ? (lo + hi) / 2 : Math.max(lo + half * .92, Math.min(hi - half * .92, v)); this.x = box ? mid(me.x, box[0], box[2], W / 2 / this.k) : me.x; this.z = box ? mid(me.z, box[1], box[3], H / 2 / this.k) : me.z; this.draw(); } // you, but without filling half the screen with the empty edge
  close() { this.on = false; this.pts.clear(); this.sharp = null; clearTimeout(this.timer); }
  zoom(f, px, py) { const k = Math.max(this.min, Math.min(2.2, this.k * f)), W = this.cv.clientWidth, H = this.cv.clientHeight; this.x += (px - W / 2) * (1 / this.k - 1 / k); this.z += (py - H / 2) * (1 / this.k - 1 / k); this.k = k; this.draw(); }
  tap(px, py, r) {
    const W = this.cv.clientWidth, H = this.cv.clientHeight, row = this.rows.find(o => px < o.x + o.w && px > o.x - 14 && Math.abs(py - o.y) < 11), at = (m, d = r) => Math.hypot(W / 2 + (m.x - this.x) * this.k - px, H / 2 + (m.z - this.z) * this.k - py) < d, g = this.gps;
    const m = row ? row.m : this.marks.find(m => at(m)); if (row) { this.x = m.x; this.z = m.z; }
    if (g.pin && at(g.pin) && !row) g.pin = null; else g.pin = m ? { x: m.x, z: m.z, n: (m.n || 'Marker').replace(/^Story: /, '') } : { x: this.x + (px - W / 2) / this.k, z: this.z + (py - H / 2) / this.k, n: 'Your marker' };
    g.wait = 0; g.goal = null; if (this.onpick) this.onpick(); this.draw();
  }
  draw() {
    if (!this.on) return; const cv = this.cv, dpr = Math.min(2, devicePixelRatio), W = cv.clientWidth, H = cv.clientHeight, g = cv.getContext('2d'), k = this.k, B = this.B; this.x = Math.max(B.x0, Math.min(B.x1, this.x)); this.z = Math.max(B.z0, Math.min(B.z1, this.z)); if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const P = (x, z) => [W / 2 + (x - this.x) * k, H / 2 + (z - this.z) * k], pic = m => g.drawImage(m.cv, ...P(m.x0, m.z0), m.cv.width / m.S * k, m.cv.height / m.S * k); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#0d0c13'; g.fillRect(0, 0, W, H); pic(this.hud.map); if (this.sharp && k > .24) pic(this.sharp);
    clearTimeout(this.timer); const need = [this.x - W / 2 / k, this.z - H / 2 / k, this.x + W / 2 / k, this.z + H / 2 / k], S = this.sharp; if (k > .24 && !(S && S.S > k * .75 && S.box[0] <= need[0] && S.box[1] <= need[1] && S.box[2] >= need[2] && S.box[3] >= need[3])) this.timer = setTimeout(() => { if (!this.on) return; const mx = W / k * .2, mz = H / k * .2, box = [need[0] - mx, need[1] - mz, need[2] + mx, need[3] + mz]; this.sharp = { ...this.hud.drawMap(Math.min(k * dpr, 2600 / (box[2] - box[0])), box, S ? S.cv : undefined), box }; this.draw(); }, 130);
    this.gps.draw(g, P, 6, this.me); g.textAlign = 'center'; g.textBaseline = 'middle';
    if (k > .42) { const names = new Map(); for (const e of this.C.edges) { if (!e.name || e.k > 5) continue; const m = e.pts[e.pts.length >> 1]; if (m[0] < need[0] || m[0] > need[2] || m[1] < need[1] || m[1] > need[3]) continue; const o = names.get(e.name); if (!o || e.len > o.len) names.set(e.name, e); } // street names, once each, along their longest stretch in view
      g.font = '600 11px Figtree, sans-serif'; g.lineWidth = 3; for (const [n, e] of names) { if (e.len * k < n.length * 5) continue; const P2 = e.pts, i = Math.max(1, P2.length >> 1), [ax, az] = P(...P2[i - 1]), [bx, bz] = P(...P2[i]); let a = Math.atan2(bz - az, bx - ax); if (Math.cos(a) < 0) a += Math.PI; g.save(); g.translate((ax + bx) / 2, (az + bz) / 2); g.rotate(a); g.strokeStyle = 'rgba(18,19,26,.9)'; g.strokeText(n, 0, 0); g.fillStyle = '#f2ead8'; g.fillText(n, 0, 0); g.restore(); } }
    g.font = '700 13px Figtree, sans-serif'; g.lineWidth = 3; g.strokeStyle = 'rgba(13,12,19,.7)'; const put = []; for (const [n, x, z] of this.hud.areas) { const [a, b] = P(x, z), w = n.length * 4; if (a < -60 || a > W + 60 || b < 0 || b > H || put.some(q => Math.abs(q[0] - a) < q[2] + w && Math.abs(q[1] - b) < 16)) continue; put.push([a, b, w]); g.strokeText(n.toUpperCase(), a, b); g.fillStyle = 'rgba(255,244,234,.75)'; g.fillText(n.toUpperCase(), a, b); }
    for (const m of this.marks) this.hud.pin(g, ...P(m.x, m.z), m, 9);
    if (this.gps.pin) { const [x, y] = P(this.gps.pin.x, this.gps.pin.z); g.fillStyle = '#c86bff'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x - 14, y - 16, x - 9, y - 30, x, y - 30); g.bezierCurveTo(x + 9, y - 30, x + 14, y - 16, x, y); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y - 20, 4, 0, 7); g.fill(); }
    const [px, py] = P(this.me.x, this.me.z); g.save(); g.translate(px, py); g.rotate(this.me.a + Math.PI / 2); g.fillStyle = '#2de2c4'; g.strokeStyle = '#120c1c'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -12); g.lineTo(9, 9); g.lineTo(0, 4); g.lineTo(-9, 9); g.closePath(); g.fill(); g.stroke(); g.restore();
    this.rows = []; const key = this.marks.filter(m => m.n); if (W > 700 && key.length) { const n = Math.min(key.length, Math.floor((H - 80) / 21)); g.fillStyle = 'rgba(13,12,19,.82)'; g.beginPath(); g.roundRect(10, 10, 226, n * 21 + 14, 10); g.fill(); g.font = '700 13px Figtree, sans-serif'; key.slice(0, n).forEach((m, i) => { const y = 28 + i * 21; this.hud.pin(g, 28, y, m, 8); g.textAlign = 'left'; g.font = '700 13px Figtree, sans-serif'; g.fillStyle = '#fff4ea'; g.fillText(m.n, 44, y + .5, 184); this.rows.push({ m, x: 24, y, w: 212 }); }); }
  }
}
