'use strict';
// Touch controls: a floating thumbstick on the left, action buttons on the right.
// The stick feeds Touch (read by controls() in game.js); buttons reuse the keyboard actions.
const Touch = { on: false, x: 0, y: 0, m: 0, rev: false };
{
  const el = $('touch'), zone = $('stickzone'), base = $('stick'), knob = base.firstElementChild, R = 56;
  const enable = () => { if (Touch.on) return; Touch.on = true; document.body.classList.add('touch'); };
  if (matchMedia('(pointer: coarse)').matches) enable();
  addEventListener('touchstart', enable, { passive: true });

  let sid = null, ox = 0, oy = 0;
  const move = e => {
    let dx = e.clientX - ox, dy = e.clientY - oy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    Touch.x = dx / R; Touch.y = dy / R; Touch.m = Math.min(1, d / R);
  };
  zone.addEventListener('pointerdown', e => {
    if (sid !== null) return;
    sid = e.pointerId;
    try { zone.setPointerCapture(sid); } catch (err) { /* synthetic pointers can't be captured */ }
    ox = e.clientX; oy = e.clientY;
    base.style.left = ox + 'px'; base.style.top = oy + 'px'; base.classList.add('on');
    move(e); e.preventDefault();
  });
  zone.addEventListener('pointermove', e => { if (e.pointerId === sid) move(e); });
  const end = e => {
    if (e.pointerId !== sid) return;
    sid = null; Object.assign(Touch, { x: 0, y: 0, m: 0, rev: false });
    base.style.left = base.style.top = ''; knob.style.transform = ''; base.classList.remove('on');
  };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);

  const btn = (id, down, up) => {
    const b = $(id), release = () => { b.classList.remove('down'); if (up) up(); };
    b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('down'); down(); });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, release);
  };
  btn('bF', () => pressed('f'));
  btn('bAct', () => { if (!G.car) pressed(' '); keys[' '] = true; }, () => { keys[' '] = false; });
  btn('bHorn', () => pressed('h'));
  btn('bPause', () => pressed('p'));
  btn('bSigL', () => pressed('q'));
  btn('bSigR', () => pressed('e'));
  btn('bX', () => pressed('x'));
  btn('bR', () => pressed('r'));
  btn('bL', () => pressed('l'));
  for (const id of ['minimap', 'bigmap']) $(id).addEventListener('pointerdown', () => { if (Touch.on) pressed('tab'); });

  // show only in play, and relabel the buttons for what they do right now
  setInterval(() => {
    el.hidden = !Touch.on || G.state === 'menu';
    if (el.hidden) return;
    const svc = Life.near(), f = $('bF'), act = $('bAct'), fl = G.car ? 'Get out' : svc ? USE_LABEL[svc.kind] : 'Get in', al = G.car ? 'Drift' : 'Kick';
    if (f.textContent !== fl) f.textContent = fl;
    if (act.textContent !== al) act.textContent = al;
    f.classList.toggle('dim', !!G.ride || (!G.car && !svc && !nearCar()));
    $('bHorn').hidden = !G.car;
    $('bSigL').hidden = $('bSigR').hidden = !G.car;
    $('bSigL').classList.toggle('lit', !!G.car && G.car.sig < 0); $('bSigR').classList.toggle('lit', !!G.car && G.car.sig > 0);
    $('bX').hidden = !Life.takeaway;
    $('bR').hidden = !Life.offender || Life.offender.reported;
    const own = !!G.car && G.car.owner === 'player', gig = !!Jobs.cur && Jobs.cur.id === 'gig', ll = gig ? 'Offline' : 'LiftLah';
    $('bL').hidden = !own && !gig;
    if ($('bL').textContent !== ll) $('bL').textContent = ll;
    $('bPause').textContent = G.paused ? '▶' : 'II';
  }, 150);
}

// the stick points where you want to go: steer toward it, or back up if it points behind a slow car
function touchDrive(c) {
  const want = Math.atan2(Touch.y, Touch.x), diff = wrapA(want - c.a);
  if (Touch.rev ? Math.abs(diff) > 1.8 : Math.abs(diff) > 2.3 && c.fwd < 120) {
    Touch.rev = true; c.throttle = -Touch.m; c.steer = -clamp(wrapA(want - c.a - Math.PI) * 2.2, -1, 1);
  } else {
    Touch.rev = false; c.throttle = Touch.m * (Math.abs(diff) > 1.6 ? .35 : 1); c.steer = clamp(diff * 2.2, -1, 1);
  }
}
