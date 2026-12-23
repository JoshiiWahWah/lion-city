// One pop-up list for the arms dealer, the street dealers, the clubs and the cafe: rows with buttons. The game waits while it's open.
const $ = id => document.getElementById(id);
export class Panel {
  constructor(G) {
    this.G = G; this.root = $('panel'); this.open = false;
    $('panelX').addEventListener('click', () => this.close());
    addEventListener('keydown', e => { if (!this.open || e.repeat) return; if (['Escape', 'KeyT', 'KeyF'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); this.close(); } }, true);
  }
  // make() returns { title, sub, rows: [{ t, s, b: [{ t, on, off }] }], foot }; it's asked again after every press, so prices and counts stay right
  show(make) { this.make = make; this.open = true; this.G.dlg = true; this.root.hidden = false; if (document.pointerLockElement) document.exitPointerLock(); this.draw(); const b = this.root.querySelector('.prow button:not(:disabled)') || $('panelX'); b.focus({ preventScroll: true }); }
  draw() {
    const d = this.make(), list = $('panelL'), at = [...list.querySelectorAll('button')].indexOf(document.activeElement); $('panelT').textContent = d.title; $('panelS').textContent = d.sub || ''; $('panelF').textContent = d.foot || ''; list.textContent = '';
    for (const r of d.rows) {
      const row = document.createElement('div'), txt = document.createElement('div'), t = document.createElement('b'), s = document.createElement('small'); row.className = 'prow'; t.textContent = r.t; s.textContent = r.s || ''; txt.append(t, s); row.append(txt);
      for (const b of r.b || []) { const k = document.createElement('button'); k.className = 'ghost'; k.textContent = b.t; k.disabled = !!b.off; k.addEventListener('click', () => { b.on(); if (this.open) this.draw(); }); row.append(k); }
      list.append(row);
    }
    const all = [...list.querySelectorAll('button')]; if (at >= 0 && all[at]) (all[at].disabled ? $('panelX') : all[at]).focus({ preventScroll: true });
  }
  close() { this.open = false; this.root.hidden = true; this.G.dlg = false; const f = this.after; this.after = null; if (f) f(); }
}
