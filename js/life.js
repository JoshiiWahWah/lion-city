'use strict';
// Singapore life: indicators and road offences, hawker food, the MRT, banks and their queues, COE and number plates,
// Shiokland, LionWatch crime reports and the bubble gum check. The LiftLah gig and the gum run are jobs in missions.js.
const COE_DAYS = 3650; // ten game years; a game day is 48 real minutes, so about 122 real days of play
const PRICE = { renew: 8000, car: 15000, scrap: 500, ticket: 45, drink: 2, reward: 80 };
const MEALS = { 'chicken rice': 4, 'char kway teow': 5, laksa: 6, 'nasi lemak': 4, satay: 7, 'hokkien mee': 5, 'roti prata': 3 };
const DRINKS = ['kopi peng', 'teh tarik', 'bubble tea', 'sugarcane juice', 'bandung'];
const CAR_COLOURS = ['#8e9096', '#1d1d22', '#f2f2f2', '#b3262e', '#2f5d8a', '#3f6b4a'];
const USE_LABEL = { eat: 'Eat', mrt: 'MRT', bank: 'Bank', park: 'Tickets', cars: 'Cars' };
const money = n => (n < 0 ? '−$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-SG');
const cap = s => s[0].toUpperCase() + s.slice(1);

// a Singapore-style private car plate: S, two letters, a number and the check letter
function makeVRN() {
  const L = 'ABCDEFGHJKLMNPRSTUVXYZ', a = rpick([...L]), b = rpick([...L]), n = 1 + Math.floor(Math.random() * 9999);
  const v = [a.charCodeAt(0) - 64, b.charCodeAt(0) - 64, ...String(n).padStart(4, '0').split('').map(Number)];
  return `S${a}${b} ${n} ${'AZYXUTSRPMLKJHGEDCB'[v.reduce((s, x, i) => s + x * [9, 4, 5, 4, 3, 2][i], 0) % 19]}`;
}

// saved progress for these systems; a save from before v0.5 starts with a fresh ten-year COE on the grey car
G.bank = Number(saved.bank) || 0;
G.days = Number(saved.days) || 0;
G.coe = saved.coe === null ? null : saved.coe && typeof saved.coe.vrn === 'string' && Number.isFinite(saved.coe.end)
  ? saved.coe : { vrn: makeVRN(), end: G.days + COE_DAYS, color: '#8e9096' };

const Life = {
  train: { s: W.mrt.stations[0].s, dir: 1, wait: 2 }, cu: 0,
  lane: null, laneCD: 0, sigA: 0, sigT: 0, sigDone: 0, tick: 0, busT: 0, busHit: false,
  q: null, offender: null, offT: 75, field: null, fieldT: 0, takeaway: 0, drinkName: '', coeAsked: false, saveT: 30, opts: null,

  // ---------- choice dialog (keys 1-9, or tap) ----------
  ask(title, text, opts, face) { // face: a person to show beside the title (story scenes)
    $('dlgT').textContent = title; $('dlgP').textContent = text;
    const im = $('dlgI'); im.hidden = !face; if (face) drawBust(im, face);
    const box = $('dlgO'); box.replaceChildren();
    opts.forEach((o, i) => {
      const b = document.createElement('button'), k = document.createElement('kbd'), l = document.createElement('span');
      b.type = 'button'; b.disabled = !!o.off; k.textContent = i + 1; l.textContent = o.label; b.append(k, l);
      if (o.sub) { const s = document.createElement('small'); s.textContent = o.sub; b.append(s); }
      b.addEventListener('click', () => this.pick(i));
      box.append(b);
    });
    this.opts = opts; $('dlg').hidden = false; G.dlg = true;
  },
  pick(i) { const o = this.opts && this.opts[i]; if (!o || o.off) return; this.close(); if (o.fn) o.fn(); },
  close() { $('dlg').hidden = true; G.dlg = false; this.opts = null; },
  dlgKey(k) {
    if (k === 'escape') { if (this.opts.some(o => o.cancel)) this.close(); return; }
    if ((k === 'enter' || k === ' ') && this.opts.length === 1) return this.pick(0);
    const n = Number(k); if (n >= 1 && n <= 9) this.pick(n - 1);
  },

  // ---------- places you use on foot ----------
  near() {
    if (G.car || G.ride || G.state !== 'play') return null;
    let best = null, bd = 36;
    for (const s of W.services) { const d = Math.hypot(s.x - P.x, s.y - P.y); if (d < bd) { bd = d; best = s; } }
    return best;
  },
  use() {
    const s = this.near();
    if (!s) return false;
    if (s.kind !== 'eat' && G.heat > 0) feed('Not with the police on your tail. Lose them first.');
    else this[s.kind](s);
    return true;
  },
  eat(s) {
    const dish = rpick(Object.keys(MEALS)), price = MEALS[dish], drink = rpick(DRINKS);
    this.ask(s.name, `Cash ${money(G.cash)} · health ${Math.round(P.hp)}%`, [
      { label: `Eat ${dish}`, sub: G.cash < price ? `$${price} · not enough cash` : `$${price} · health back to full`, off: G.cash < price,
        fn: () => { G.cash -= price; P.hp = 100; feed(`${cap(dish)} · −$${price} · health full. Shiok!`); Sfx.cash(); save(); } },
      { label: `Takeaway ${drink}`, sub: this.takeaway >= 3 ? 'Your hands are full' : G.cash < PRICE.drink ? `$${PRICE.drink} · not enough cash` : `$${PRICE.drink} · drink it later for +25 health (${Touch.on ? 'Drink button' : 'X'})`,
        off: G.cash < PRICE.drink || this.takeaway >= 3,
        fn: () => { G.cash -= PRICE.drink; this.takeaway++; this.drinkName = drink; feed(`Takeaway ${drink} in a plastic bag · −$${PRICE.drink}`); save(); } },
      { label: 'Not now', cancel: true }
    ]);
  },
  drink() {
    if (!this.takeaway) return;
    this.takeaway--; P.hp = Math.min(100, P.hp + 25); feed(`Sip sip. ${cap(this.drinkName)} · +25 health`);
    if (G.ride && G.ride.kind === 'mrt' && G.ride.phase === 'ride' && !G.ride.ate) { G.ride.ate = true; feed('Eh! No eating or drinking on the MRT.'); }
  },

  // ---------- MRT ----------
  mrt(s) {
    const list = W.mrt.stations, i0 = list.indexOf(s.st);
    const opts = list.filter(t => t !== s.st).map(t => {
      const stops = Math.abs(list.indexOf(t) - i0), fare = stops <= 1 ? 1 : stops <= 3 ? 2 : 3;
      return { label: t.name, sub: G.cash < fare ? `$${fare} · not enough cash` : `$${fare} · ${stops} stop${stops > 1 ? 's' : ''}`, off: G.cash < fare, fn: () => this.board(s.st, t, fare) };
    });
    this.ask(`${s.st.name} MRT`, `Where to? Cash ${money(G.cash)}. No eating or drinking on the train.`, [...opts, { label: 'Not now', cancel: true }]);
  },
  board(from, to, fare) {
    G.cash -= fare; save();
    const dir = Math.sign(to.s - from.s);
    Object.assign(this.train, { s: clamp(from.s - dir * 420, 0, W.mrt.len), dir, wait: 0 });
    G.ride = { kind: 'mrt', phase: 'wait', from, to, ate: false };
    feed(`Tapped in at ${from.name} · −$${fare}. Train arriving.`);
  },
  // move the train toward stop s, easing in; true on arrival
  glide(s, dt) {
    const tr = this.train, dist = Math.abs(s - tr.s);
    if (dist < .5) { tr.s = s; return true; }
    const step = Math.min(dist, Math.min(320, 30 + Math.sqrt(520 * dist)) * dt);
    tr.s += Math.sign(s - tr.s) * step;
    return dist - step < .5;
  },
  aboard() { return !!G.ride && G.ride.phase !== 'wait'; },
  rideStep(dt) {
    const R = G.ride;
    if (R.kind === 'coaster') {
      const p = W.coasterAt(this.cu); P.x = p.x; P.y = p.y; P.a = p.a;
      if ((R.t += dt) > 4 * Math.PI / 1.15) { // two laps
        G.ride = null; P.x = R.svc.x; P.y = R.svc.y; P.hp = 100;
        toast('SHIOK!', 'Best day out in ages · health full', '#ff7ac8'); Sfx.cash();
      }
      return;
    }
    if (R.phase === 'wait') {
      if (this.glide(R.from.s, dt)) { R.phase = 'ride'; feed(`Doors closing. Next stop: ${R.to.name}.`); }
      return;
    }
    if (this.glide(R.to.s, dt)) {
      const ex = W.services.find(s => s.st === R.to);
      G.ride = null; P.x = ex.x; P.y = ex.y; this.train.wait = 3;
      feed(`Arrived at ${R.to.name}.`);
      if (R.ate) { G.crimeCD = 0; crime('mrt'); feed('MRT staff saw you drinking on the train.'); }
      return;
    }
    const p = W.mrtAt(this.train.s); P.x = p.x; P.y = p.y; P.a = p.a;
  },
  // the train shuttles end to end on its own, and the coaster never stops
  anim(dt) {
    this.cu += dt * 1.15;
    if (G.ride && G.ride.kind === 'mrt') return;
    const tr = this.train, stops = W.mrt.stations.map(t => t.s).sort((a, b) => a - b);
    if (tr.wait > 0) { tr.wait -= dt; return; }
    const next = tr.dir > 0 ? stops.find(s => s > tr.s + 1) : stops.filter(s => s < tr.s - 1).pop();
    if (next === undefined) { tr.dir = -tr.dir; return; }
    if (this.glide(next, dt)) { tr.wait = 3.5; if (next === stops[0] || next === stops[stops.length - 1]) tr.dir = -tr.dir; }
  },

  // ---------- Shiokland ----------
  park(s) {
    this.ask('SHIOKLAND', `Theme park day out. Cash ${money(G.cash)}.`, [
      { label: 'Day ticket', sub: G.cash < PRICE.ticket ? `$${PRICE.ticket} · not enough cash` : `$${PRICE.ticket} · two laps on the coaster, health back to full`, off: G.cash < PRICE.ticket,
        fn: () => { G.cash -= PRICE.ticket; save(); G.ride = { kind: 'coaster', phase: 'ride', t: 0, svc: s }; feed(`Ticket bought · −$${PRICE.ticket}. Hold on to your glasses.`); } },
      { label: 'Not now', cancel: true }
    ]);
  },

  // ---------- banks ----------
  bank(s) {
    if (this.q) return feed('You are already in the queue.');
    const h = G.clock / 60, busy = (h >= 11.5 && h < 14) || (h >= 17 && h < 20);
    this.q = { s, no: 1000 + Math.floor(Math.random() * 900), ahead: busy ? 6 + Math.floor(Math.random() * 5) : Math.floor(Math.random() * 2), busy, t: busy ? 2.6 : 1.6 };
    feed(busy ? `Queue ticket ${this.q.no}. Busy hour, so tahan a bit.` : `Queue ticket ${this.q.no}.`);
  },
  queue(dt) {
    const q = this.q;
    if (G.car || G.heat > 0 || Math.hypot(P.x - q.s.x, P.y - q.s.y) > 70) { this.q = null; return feed('You left the queue. Your number is gone.'); }
    if ((q.t -= dt) > 0) return;
    if (q.ahead > 0) { q.ahead--; q.t = q.busy ? rnd(2, 3.2) : 1.6; return; }
    this.q = null; Sfx.tone(988, .15, 'triangle', .1);
    this.teller(q.s, 1 + Math.floor(Math.random() * 6));
  },
  teller(s, n) {
    const c = Math.max(0, G.cash), again = () => this.teller(s, n);
    const out = v => () => { G.bank -= v; G.cash += v; feed(`Withdrew ${money(v)}`); save(); again(); };
    this.ask(`${s.name} · counter ${n}`, `Cash ${money(G.cash)} · Bank ${money(G.bank)}. Cash in your pocket is at risk if you die; the bank is safe.`, [
      { label: 'Deposit all cash', sub: c ? money(c) : 'No cash to deposit', off: !c, fn: () => { G.bank += c; G.cash -= c; feed(`Deposited ${money(c)}`); save(); again(); } },
      { label: 'Withdraw $100', off: G.bank < 100, fn: out(100) },
      { label: 'Withdraw $500', off: G.bank < 500, fn: out(500) },
      { label: 'Withdraw everything', sub: money(G.bank), off: G.bank <= 0, fn: out(G.bank) },
      { label: 'Done', cancel: true }
    ]);
  },

  // ---------- COE and the car you own ----------
  coeLeft() { const d = Math.max(0, G.coe.end - G.days), y = Math.floor(d / 365), r = Math.floor(d % 365); return y ? `${y}y ${r}d` : `${r}d`; },
  expired() { return !!G.coe && G.days >= G.coe.end; },
  mine() { return G.cars.find(c => c.owner === 'player') || null; },
  spawnOwn(x, y, a, free) {
    const p = free ? W.freeSpot(x, y, 26) : { x, y }, c = new Car(p.x, p.y, a, 'sport');
    Object.assign(c, { color: G.coe.color, owner: 'player', mode: 'parked', driver: null });
    G.cars.push(c); return c;
  },
  coeDue() {
    this.coeAsked = true;
    const mine = this.mine(), v = G.coe.vrn, opts = [
      { label: 'Renew the COE', sub: G.bank < PRICE.renew ? `${money(PRICE.renew)} · not enough in the bank` : `${money(PRICE.renew)} from your bank · ten more years`, off: G.bank < PRICE.renew,
        fn: () => { G.bank -= PRICE.renew; G.coe.end = G.days + COE_DAYS; this.coeAsked = false; toast('COE RENEWED', `${v} · ten more years`, '#2bd47d'); save(); } },
      { label: `New car, keep ${v}`, sub: G.bank < PRICE.car ? `${money(PRICE.car)} · not enough in the bank` : `${money(PRICE.car)} from your bank · new car, new COE, same plate`, off: G.bank < PRICE.car,
        fn: () => {
          G.bank -= PRICE.car; G.coe = { vrn: v, end: G.days + COE_DAYS, color: rpick(CAR_COLOURS.filter(c => c !== G.coe.color)) }; this.coeAsked = false;
          if (mine) Object.assign(mine, { color: G.coe.color, hp: 100, wreck: false }); else this.spawnOwn(W.places.home.x - 38, W.places.home.y, 0);
          toast('NEW CAR', `Same plate · ${v}`, '#2bd47d'); save();
        } },
      { label: 'Scrap it', sub: `+${money(PRICE.scrap)} scrap value to your bank · the plate goes`, fn: () => this.scrap() }
    ];
    if (!mine || G.car !== mine) opts.push({ label: 'Decide later', sub: 'The car stays parked until you do', cancel: true });
    this.ask('COE EXPIRED', `Ten years are up for ${v}. Renew the COE, buy a new car and keep the plate, or scrap it. Bank ${money(G.bank)}.`, opts);
  },
  scrap() {
    const mine = this.mine(), v = G.coe.vrn;
    if (mine) { if (G.car === mine) exitCar(); G.cars = G.cars.filter(c => c !== mine); }
    G.bank += PRICE.scrap; G.coe = null; this.coeAsked = false;
    toast('SCRAPPED', `${v} is gone · +${money(PRICE.scrap)} to your bank`, '#ff8a3d');
    feed('Need wheels again? The Jurong car showroom sells new cars.'); save();
  },
  cars(s) {
    if (G.coe) return this.ask(s.name, `You already own ${G.coe.vrn}. Its COE runs another ${this.coeLeft()}.`, [{ label: 'OK', cancel: true }]);
    this.ask(s.name, `Bank ${money(G.bank)}. Every car comes with a ten-year COE and a new number plate.`, [
      { label: 'Buy a new car', sub: G.bank < PRICE.car ? `${money(PRICE.car)} · not enough in the bank` : `${money(PRICE.car)} from your bank`, off: G.bank < PRICE.car,
        fn: () => {
          G.bank -= PRICE.car; G.coe = { vrn: makeVRN(), end: G.days + COE_DAYS, color: rpick(CAR_COLOURS) };
          this.spawnOwn(s.x, s.y + 44, 0, true); toast('NEW CAR', `${G.coe.vrn} · COE ten years`, '#2bd47d'); save();
        } },
      { label: 'Not now', cancel: true }
    ]);
  },

  // ---------- indicators, lane changes, bus lanes ----------
  signal(d) {
    const c = G.car;
    if (!c) return;
    c.sig = c.sig === d ? 0 : d; this.sigA = c.a; this.sigT = 0; this.sigDone = 0;
    Sfx.tone(c.sig ? 1300 : 900, .03, 'square', .04);
  },
  road(dt) {
    const c = G.car;
    if (c.sig) { // indicator ticks, and cancels itself after the lane change or turn
      if ((this.tick -= dt) <= 0) { this.tick = .36; Sfx.tone(1500, .015, 'square', .025); }
      this.sigT += dt;
      if ((this.sigDone && (this.sigDone -= dt) <= 0) || (Math.abs(wrapA(c.a - this.sigA)) > 1.2 && Math.abs(c.steer) < .2) || this.sigT > 20) { c.sig = 0; this.sigDone = 0; }
    }
    const tx = Math.floor(c.x / TILE), ty = Math.floor(c.y / TILE), d = W.isRoad(tx, ty) ? laneDir(tx, ty) : -1;
    let L = null;
    if (d >= 0) { const v = d === 1 || d === 3; L = { road: (v ? 'v' : 'h') + Math.floor((v ? tx : ty) / BLK), side: (v ? tx : ty) % BLK, v }; }
    this.laneCD -= dt;
    if (L && this.lane && L.road === this.lane.road && L.side !== this.lane.side && c.speed > 60 && this.laneCD <= 0) {
      const step = L.side - this.lane.side, s = L.v ? -Math.sin(c.a) * step : Math.cos(c.a) * step; // + means toward the car's right
      if (Math.abs(s) > .5) { // travelling along the road, not driving across it
        if (c.sig === Math.sign(s)) { this.laneCD = 2.5; this.sigDone = .8; }
        else if (crime('signal')) { this.laneCD = 2.5; feed(`Changed lane without signalling (${Touch.on ? '◀ ▶ buttons' : 'Q / E'})`); }
      }
    }
    this.lane = L;
    const bl = W.busLaneAt(c.x, c.y), h = G.clock / 60;
    const on = bl && (bl.full ? h >= 7.5 && h < 23 : (h >= 7.5 && h < 9.5) || (h >= 17 && h < 20));
    if (on && c.speed > 40) {
      if ((this.busT += dt) > 1 && !this.busHit && crime('bus')) {
        this.busHit = true; feed(`Bus lane camera · ${bl.full ? 'full-day bus lane, 7:30am–11pm' : 'bus lane hours 7:30–9:30am and 5–8pm'}`);
      }
    } else if (!bl) { this.busT = 0; this.busHit = false; }
  },

  // ---------- LionWatch: report a crime you see ----------
  report() {
    const o = this.offender;
    if (!o) return feed('Nothing to report. Stay alert, stay safe.');
    if (o.reported) return feed('Already reported. Police are on the way.');
    if (Math.hypot(o.p.x - ref().x, o.p.y - ref().y) > 600) return feed('Too far away to see the thief clearly.');
    o.reported = true; o.t = 0; Sfx.tone(1200, .12, 'triangle', .1);
    feed('LionWatch: report sent. Police are on the way.');
  },
  respond(c, dt) { // a police car sent after a reported thief
    const o = this.offender;
    if (!o || o.cop !== c || c.wreck) { c.task = null; c.siren = false; c.throttle = 0; if (!G.cops.includes(c)) G.cops.push(c); return; }
    if ((this.fieldT -= dt) <= 0) { this.fieldT = .5; buildField(o.p, this.field || (this.field = new Int16Array(MW * MH))); }
    c.siren = true; c.chase(dt, o.p.x, o.p.y, this.field);
    if (Math.hypot(c.x - o.p.x, c.y - o.p.y) < 60) {
      for (let k = 0; k < 8; k++) puff(o.p.x, o.p.y, '120,170,255', 4, .5, rnd(-60, 60), rnd(-60, 60));
      G.peds = G.peds.filter(p => p !== o.p); this.offender = null; c.task = null; G.cops.push(c); // back on normal patrol
      G.cash += PRICE.reward; toast('THIEF CAUGHT', `+$${PRICE.reward} · LionWatch reward`, '#2bd47d'); Sfx.cash(); save();
    }
  },
  crimeWatch(dt) {
    const o = this.offender, r = ref();
    if (!o) {
      if (G.heat || G.ride || (this.offT -= dt) > 0) return;
      const p = G.peds.find(p => p.down <= 0 && p.state === 'walk' && Math.hypot(p.x - r.x, p.y - r.y) > 140 && Math.hypot(p.x - r.x, p.y - r.y) < 380);
      if (!p) { this.offT = 8; return; }
      this.offT = rnd(70, 130); this.offender = { p, t: 0, reported: false, cop: null };
      p.say = 'Heh heh'; p.sayT = 2;
      feed(`Snatch theft! Report the thief on LionWatch (${Touch.on ? 'Report button' : 'R'}).`); Sfx.tone(700, .2, 'sawtooth', .06);
      return;
    }
    o.t += dt;
    const lost = !G.peds.includes(o.p);
    if (!lost) { o.p.state = 'flee'; o.p.t = Math.max(o.p.t, 1); }
    if (lost || (!o.reported && (o.t > 30 || Math.hypot(o.p.x - r.x, o.p.y - r.y) > 950)) || (o.reported && o.t > 45)) {
      this.offender = null; if (!lost) o.p.t = 0;
      return feed('The thief got away.');
    }
    if (o.reported && !o.cop && o.t > 1.5) { // dispatch a car from a road a few blocks off
      for (let i = 0; i < 20 && !o.cop; i++) {
        const [x, y] = ringPoint(o.p, 450, 800), tx = Math.floor(x / TILE), ty = Math.floor(y / TILE), d = laneDir(tx, ty);
        if (!W.isRoad(tx, ty) || d < 0) continue;
        const c = new Car((tx + .5) * TILE, (ty + .5) * TILE, ANG[d], 'police');
        if (G.cars.some(q => Math.hypot(q.x - c.x, q.y - c.y) < 60)) continue;
        Object.assign(c, { mode: 'cop', siren: true, task: o.p }); G.cars.push(c); o.cop = c;
      }
    }
  },
  marks() { const o = this.offender; return o ? [{ x: o.p.x, y: o.p.y, c: '#ff3b5c', l: '!' }] : []; },

  // ---------- bubble gum: chewing gum is banned here ----------
  busted(why) {
    if (Jobs.bust) return;
    Jobs.bust = true; G.heat = 5; G.cool = 0; G.lastSeen = { x: ref().x, y: ref().y };
    toast('KANTOI!', `${why} · 5 stars`, '#ef3340'); Sfx.fail();
  },

  status() {
    const q = this.q, R = G.ride;
    if (q) return `Queue no. ${q.no} · ${q.ahead ? `${q.ahead} ahead of you` : 'you are next'}${q.busy ? ' · busy hour, tahan' : ''} · stay near the counter`;
    if (R && R.kind === 'coaster') return 'Shiokland coaster · wheee!';
    if (R) return R.phase === 'wait' ? `Train to ${R.to.name} arriving` : `MRT to ${R.to.name}${this.takeaway ? ' · no eating or drinking on the train' : ''}`;
    return '';
  },
  update(dt) {
    if (G.car) this.road(dt); else this.lane = null;
    if (this.q) this.queue(dt);
    this.crimeWatch(dt);
    if (Jobs.cur && Jobs.cur.id === 'gum' && !Jobs.bust && G.heat === 0 && Math.random() < dt * .003) this.busted('Random police check found the bubble gum');
    if (G.coe && !this.coeAsked && !G.ride && !G.dlg && this.expired()) this.coeDue();
    if ((this.saveT -= dt) <= 0) { this.saveT = 30; save(); }
  }
};
