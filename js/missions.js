'use strict';
// Jobs: start markers, objectives, rewards. Five marker jobs at the same real places as the 3D version, plus the LiftLah gig
// you start anywhere (L). Story chapters (story.js) run through here too, as Jobs.cur.id === 'story'.
// Distances and timers are the 3D game's, in metres (PX px each): both versions now share one map at the same scale.
const RACES = { race: { time: Math.round(W.race.len / PX / 20 + 15), pts: W.race.cps } }; // the Bayfront sprint: a real 3.7 km lap of Marina Bay
const MISSIONS = [
  { id: 'makan', name: 'Makan run', letter: '$', color: '#ffb347', at: W.places.hawker },
  { id: 'race', name: 'Bayfront sprint', letter: 'R', color: '#2de2c4', at: W.places.race, car: true },
  { id: 'job', name: 'The Orchard job', letter: 'J', color: '#ef3340', at: W.places.job, foot: true },
  { id: 'durian', name: 'Durian run', letter: 'D', color: '#c6e05a', at: W.places.durian, car: true },
  { id: 'gum', name: 'Gum run', letter: 'G', color: '#7cf0ff', at: W.places.gum }
];
const GIG = { id: 'gig', name: 'LiftLah shift', letter: 'L', color: '#2bd47d' };
const RIDERS = ['An office worker heading home', 'An auntie with her marketing', 'A student late for class', 'A couple going for supper', 'An NSF booking out', 'A nurse after a night shift'];
const TIMED = new Set(['makan', 'race', 'durian']);
const DISHES = ['char kway teow', 'chicken rice', 'laksa', 'nasi lemak', 'satay', 'hokkien mee', 'roti prata'];
const fmt = s => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;
const metres = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) / PX;
// a random kerbside door d0 to d1 metres from `from` (and inside `area`, if given), widening the search if none fits
function kerb(from, d0, d1, area) {
  for (let k = 0; k < 4; k++, d0 *= .5, d1 *= 2) {
    const list = W.doors.filter(d => { const m = metres(d, from); return m > d0 && m < d1 && (!area || area(d)); });
    if (list.length) return rpick(list);
  }
  return W.places.home;
}

const Jobs = {
  cur: null, step: 0, timer: 0, dest: null, cp: 0, info: '', bumps: 0, bumpCD: 0, hp0: 100, dist: 0, armed: {},
  start(m, inCar) {
    if (m.id === 'story') return Story.start(m);
    if (m.car && !inCar) return feed(`Bring a car to start the ${m.name.toLowerCase()}.`);
    if (m.foot && inCar) return feed('Park up and walk in on foot.');
    this.cur = m; this.step = 1; this.bumps = 0; this.bust = false;
    if (m.id === 'makan') {
      this.dest = kerb(m.at, 900, 2200); this.info = rpick(DISHES);
      this.dist = metres(this.dest, m.at); this.timer = this.dist / 9 + 30; feed(`Order up: ${this.info}. Deliver it hot.`);
    } else if (RACES[m.id]) {
      this.cp = 0; this.timer = RACES[m.id].time; feed(`Sprint on. ${(W.race.len / PX / 1000).toFixed(1)} km round Marina Bay: hit every checkpoint.`);
    } else if (m.id === 'job') {
      crime('job'); feed('Bag grabbed. Alarm is ringing!');
    } else if (m.id === 'durian') {
      this.dest = W.places.party; this.timer = metres(this.dest, m.at) / 12 + 35; // about 8 minutes across town
      feed('Boot full of Mao Shan Wang for a party in Marina Bay. Drive smooth.');
    } else if (m.id === 'gum') {
      this.dest = kerb(m.at, 300, 4000, d => W.inGeylang(d.x, d.y)); this.info = rpick(['Malaysia', 'Thailand']);
      feed(`A lorry driver back from ${this.info} slips you a carton of bubble gum. Chewing gum is banned here. Don't get searched.`);
    }
    Sfx.tone(880, .15, 'triangle', .1);
  },
  update(dt, ref, inCar) {
    this.bumpCD -= dt;
    if (!this.cur) {
      const st = Story.avail();
      for (const m of st ? MISSIONS.concat(st) : MISSIONS) {
        const d = Math.hypot(ref.x - m.at.x, ref.y - m.at.y);
        if (d > 90) this.armed[m.id] = true;
        if (d < 40 && this.armed[m.id] !== false) { this.armed[m.id] = false; this.start(m, inCar); if (this.cur) return; }
      }
      return;
    }
    const id = this.cur.id, near = (p, r) => Math.hypot(ref.x - p.x, ref.y - p.y) < r;
    if (id === 'story') return Story.update(dt, ref, inCar);
    if (TIMED.has(id) && (this.timer -= dt) <= 0)
      return this.fail({ makan: 'The food went cold.', durian: 'The durians went off in the heat.' }[id] || 'Out of time.');
    if (id === 'durian' && !inCar) return this.fail('You left the durians to roast.');
    if (id === 'makan' && near(this.dest, 38)) {
      this.done(Math.round(50 + this.dist / 20 + this.timer * 2));
    } else if (RACES[id]) {
      const pts = RACES[id].pts, [x, y] = pts[this.cp];
      if (Math.hypot(ref.x - x, ref.y - y) < 120) {
        this.cp++; Sfx.tone(1040, .12, 'triangle', .1);
        if (this.cp === pts.length) this.done(G.done[id] ? 150 : 450, `Time ${fmt(RACES[id].time - this.timer)}`);
      }
    } else if (id === 'job') {
      if (this.step === 1 && G.heat === 0) { this.step = 2; feed('Clean. Take the bag home.'); }
      if (this.step === 2 && near(W.places.home, 60)) this.done(G.done.job ? 600 : 1500);
    } else if (id === 'durian' && near(this.dest, 44)) {
      this.done(Math.max(80, (G.done.durian ? 220 : 400) - this.bumps * 60), this.bumps ? `${this.bumps} bruised` : 'not a single bruise');
    } else if (id === 'gum' && near(this.dest, 40)) {
      this.done(G.done.gum ? 300 : 500, this.bust ? 'delivered with the police on you' : 'nobody searched you');
    } else if (id === 'gig') {
      if (!inCar || G.car.owner !== 'player') return this.shift('You left your car, so LiftLah took you offline.');
      this.timer -= dt;
      if (near(this.dest, 44)) {
        if (this.step === 1) {
          const from = this.dest; this.step = 2; this.from = from; this.hp0 = G.car.hp;
          this.dest = kerb(from, 900, 2600); this.timer = metres(this.dest, from) / 10 + 20;
          feed(`${this.info} gets in. "Thanks ah, can follow the app."`);
        } else {
          const fare = Math.round(6 + metres(this.dest, this.from) / 60), dent = this.hp0 - G.car.hp;
          const tip = this.timer > 0 && dent < 5 ? Math.round(3 + this.timer / 4) : 0, stars = tip ? 5 : dent < 15 ? 4 : 3;
          G.cash += fare + tip; this.trips++; this.earned += fare + tip; G.done.gig = (G.done.gig || 0) + 1;
          feed(`Trip done · $${fare}${tip ? ` + $${tip} tip` : ''} · rated ${'★'.repeat(stars)}`); Sfx.cash(); save(); this.next();
        }
      }
    }
  },
  // LiftLah: go online in your own car anywhere with L; trips chain until you press L again or leave the car
  gig() {
    if (this.cur && this.cur.id === 'gig') return this.shift('You went offline.');
    if (this.cur) return feed('Finish the job you are on first.');
    if (!G.car || G.car.owner !== 'player') return feed('LiftLah drivers use their own car. Get in yours first.');
    this.cur = GIG; this.trips = 0; this.earned = 0; this.next();
    feed('LiftLah: you are online. First request coming in.'); Sfx.tone(880, .15, 'triangle', .1);
  },
  next() {
    const r = ref(); this.step = 1; this.info = rpick(RIDERS);
    this.dest = kerb(r, 350, 1100);
  },
  shift(why) {
    toast('SHIFT OVER', `${this.trips} trip${this.trips === 1 ? '' : 's'} · $${this.earned}`, '#2bd47d'); feed(why);
    this.cur = null; save();
  },
  bump(imp) {
    if (!this.cur || this.cur.id !== 'durian' || imp < 130 || this.bumpCD > 0) return;
    this.bumpCD = .8; this.bumps++; feed(`Durian bruised (${this.bumps}/3)`);
    if (this.bumps >= 3) this.fail('Three bruised durians. The party cancels the order.');
  },
  done(reward, note) {
    G.cash += reward; G.done[this.cur.id] = (G.done[this.cur.id] || 0) + 1;
    toast('SHIOK!', `+$${reward}${note ? ' · ' + note : ''}`, '#ffb347'); Sfx.cash();
    this.cur = null; save();
  },
  fail(why) {
    if (!this.cur) return;
    if (this.cur.id === 'story') Story.clear();
    toast('JOB FAILED', why, '#ef3340'); Sfx.fail(); this.cur = null;
  },
  objective() {
    if (!this.cur) return Story.hint() || (G.firstRide ? 'Free roam. Drive to a lettered marker to start a job. Tab shows the map.' : 'Your ride is parked outside the block. Walk up to it and press F.');
    const id = this.cur.id, t = fmt(this.timer);
    if (id === 'story') return Story.objective();
    if (id === 'makan') return `Deliver the ${this.info} to the marked door · ${t}`;
    if (RACES[id]) return `Checkpoint ${this.cp + 1} of ${RACES[id].pts.length} · ${t}`;
    if (id === 'job') return this.step === 1 ? 'Lose the police. Break their line, or hide in a multi-storey carpark (P).' : "Take the bag home to Ah Ma's block in Toa Payoh (H on the map).";
    if (id === 'durian') return `Deliver the durians to the condo party in Marina Bay · bruised ${this.bumps}/3 · ${t}`;
    if (id === 'gum') return this.bust ? 'They found the gum! Shake off the police, or deliver it anyway.' : 'Deliver the bubble gum to the buyer in Geylang. Stay out of trouble.';
    return this.step === 1 ? `LiftLah · pick up ${this.info.replace(/^An? /, 'the ')} at the marker · ${Touch.on ? 'tap Offline' : 'L'} to go offline` : `LiftLah · drop off at the marker · tip if you're fast: ${fmt(Math.max(0, this.timer))}`;
  },
  markers() {
    if (!this.cur) { const st = Story.avail(); return (st ? MISSIONS.concat(st) : MISSIONS).map(m => ({ x: m.at.x, y: m.at.y, c: m.color, l: m.letter })); }
    const id = this.cur.id, c = this.cur.color;
    if (id === 'story') return Story.markers();
    if (id === 'makan' || id === 'durian' || id === 'gum' || id === 'gig') return [{ x: this.dest.x, y: this.dest.y, c, l: this.cur.letter }];
    if (RACES[id]) return RACES[id].pts.slice(this.cp, this.cp + 2).map(([x, y], i) => ({ x, y, c, l: String(this.cp + i + 1), dim: i > 0, big: true }));
    return this.step === 1 ? [{ x: W.places.carpark.x, y: W.places.carpark.y, c: '#b9a6ff', l: 'P', dim: true }] : [{ x: W.places.home.x, y: W.places.home.y, c, l: 'H' }]; // the Orchard job
  }
};
