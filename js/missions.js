'use strict';
// Jobs: start markers, objectives, rewards. Eight marker jobs across the city, plus the LiftLah gig you start anywhere (L).
// Story chapters (story.js) run through here too, as Jobs.cur.id === 'story'.
const RACES = {
  race: { time: 50, pts: [[jx(8), jx(6)], [jx(8), jx(4)], [jx(8), jx(2)], [jx(5), jx(2)], [jx(5), jx(4)], [jx(3), jx(4)], [jx(3), jx(6)], [W.places.race.x, W.places.race.y]] },
  sentosa: { time: 42, pts: [[jx(7), jx(7)], [jx(7), jx(9)], [jx(3), jx(9)], [jx(3), jx(7)], [W.places.sentosa.x, W.places.sentosa.y]] }
};
const MISSIONS = [
  { id: 'makan', name: 'Makan run', letter: '$', color: '#ffb347', at: W.places.hawker },
  { id: 'race', name: 'Bayfront sprint', letter: 'R', color: '#2de2c4', at: W.places.race, car: true },
  { id: 'job', name: 'The Orchard job', letter: 'J', color: '#ef3340', at: W.places.job, foot: true },
  { id: 'taxi', name: 'Airport run', letter: 'T', color: '#6fa8ff', at: W.places.terminal, car: true },
  { id: 'durian', name: 'Durian run', letter: 'D', color: '#c6e05a', at: W.places.durian, car: true },
  { id: 'boost', name: 'Bungalow boost', letter: 'B', color: '#ff7ac8', at: { x: W.places.bungalow.x - 50, y: W.places.bungalow.y + 57 } },
  { id: 'sentosa', name: 'Sentosa sprint', letter: 'S', color: '#ffe066', at: W.places.sentosa, car: true },
  { id: 'gum', name: 'Gum run', letter: 'G', color: '#7cf0ff', at: W.places.gum }
];
const GIG = { id: 'gig', name: 'LiftLah shift', letter: 'L', color: '#2bd47d' };
const RIDERS = ['An office worker heading home', 'An auntie with her marketing', 'A student late for class', 'A couple going for supper', 'An NSF booking out', 'A nurse after a night shift'];
const TIMED = new Set(['makan', 'race', 'sentosa', 'taxi', 'durian']);
const DISHES = ['char kway teow', 'chicken rice', 'laksa', 'nasi lemak', 'satay', 'hokkien mee', 'roti prata'];
const PAX = ['An auntie with three suitcases', 'A jet-lagged uncle', 'A student back from exchange', 'A tourist clutching a phone map', 'A pilot going off shift'];
const fmt = s => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;

const Jobs = {
  cur: null, step: 0, timer: 0, dest: null, cp: 0, info: '', bumps: 0, bumpCD: 0, hp0: 100, target: null, armed: {},
  start(m, inCar) {
    if (m.id === 'story') return Story.start(m);
    if (m.car && !inCar) return feed(`Bring a car to start the ${m.name.toLowerCase()}.`);
    if (m.foot && inCar) return feed('Park up and walk in on foot.');
    this.cur = m; this.step = 1; this.bumps = 0; this.bust = false;
    const far = d => Math.hypot(d.x - m.at.x, d.y - m.at.y);
    if (m.id === 'makan') {
      this.dest = rpick(W.doors.filter(d => far(d) > 900 && far(d) < 2200)); this.info = rpick(DISHES);
      this.timer = far(this.dest) / 150 + 22; feed(`Order up: ${this.info}. Deliver it hot.`);
    } else if (RACES[m.id]) {
      this.cp = 0; this.timer = RACES[m.id].time; feed('Sprint on. Hit every checkpoint.');
    } else if (m.id === 'job') {
      crime('job'); feed('Bag grabbed. Alarm is ringing!');
    } else if (m.id === 'taxi') {
      this.dest = rpick(W.doors.filter(d => far(d) > 1600)); this.timer = far(this.dest) / 170 + 25;
      this.hp0 = G.car.hp; this.info = rpick(PAX); feed(`${this.info} gets in. "Uncle, can go faster or not?"`);
    } else if (m.id === 'durian') {
      this.dest = W.places.resort; this.timer = far(this.dest) / 170 + 25;
      feed('Boot full of Mao Shan Wang for a Sentosa party. Drive smooth.');
    } else if (m.id === 'boost') {
      this.target = spawnTarget(); feed('A buyer wants the yellow supercar parked in a driveway up the road.');
    } else if (m.id === 'gum') {
      this.dest = rpick(W.doors.filter(d => W.district(d.x, d.y) === 'Geylang')); this.info = rpick(['Malaysia', 'Thailand']);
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
      return this.fail({ makan: 'The food went cold.', taxi: 'Your passenger gave up and took the MRT.', durian: 'The durians went off in the heat.' }[id] || 'Out of time.');
    if ((id === 'taxi' || id === 'durian') && !inCar) return this.fail(id === 'taxi' ? 'You left your passenger at the roadside.' : 'You left the durians to roast.');
    if (id === 'makan' && near(this.dest, 38)) {
      this.done(Math.round(50 + Math.hypot(this.dest.x - this.cur.at.x, this.dest.y - this.cur.at.y) / 18 + this.timer * 2));
    } else if (RACES[id]) {
      const pts = RACES[id].pts, [x, y] = pts[this.cp];
      if (Math.hypot(ref.x - x, ref.y - y) < 80) {
        this.cp++; Sfx.tone(1040, .12, 'triangle', .1);
        if (this.cp === pts.length) this.done(G.done[id] ? 150 : id === 'race' ? 450 : 400, `Time ${fmt(RACES[id].time - this.timer)}`);
      }
    } else if (id === 'job') {
      if (this.step === 1 && G.heat === 0) { this.step = 2; feed('Clean. Take the bag home.'); }
      if (this.step === 2 && near(W.places.home, 40)) this.done(G.done.job ? 600 : 1500);
    } else if (id === 'taxi' && near(this.dest, 44)) {
      const fare = Math.round(40 + Math.hypot(this.dest.x - this.cur.at.x, this.dest.y - this.cur.at.y) / 14);
      const tip = Math.max(0, Math.round(this.timer * 2 - (this.hp0 - G.car.hp) * 3));
      this.done(fare + tip, tip ? `fare $${fare} + tip $${tip}` : `fare $${fare}, no tip`);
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
          this.dest = rpick(W.doors.filter(d => { const k = Math.hypot(d.x - from.x, d.y - from.y); return k > 900 && k < 2600; }));
          this.timer = Math.hypot(this.dest.x - from.x, this.dest.y - from.y) / 160 + 20;
          feed(`${this.info} gets in. "Thanks ah, can follow the app."`);
        } else {
          const fare = Math.round(6 + Math.hypot(this.dest.x - this.from.x, this.dest.y - this.from.y) / 45), dent = this.hp0 - G.car.hp;
          const tip = this.timer > 0 && dent < 5 ? Math.round(3 + this.timer / 4) : 0, stars = tip ? 5 : dent < 15 ? 4 : 3;
          G.cash += fare + tip; this.trips++; this.earned += fare + tip; G.done.gig = (G.done.gig || 0) + 1;
          feed(`Trip done · $${fare}${tip ? ` + $${tip} tip` : ''} · rated ${'★'.repeat(stars)}`); Sfx.cash(); save(); this.next();
        }
      }
    } else if (id === 'boost') {
      const t = this.target;
      if (!t || t.wreck) return this.fail('The supercar is wrecked. The buyer walks.');
      if (this.step === 1 && G.car === t) {
        this.step = 2; G.heat = Math.max(G.heat, 2); G.cool = 0; G.lastSeen = { x: t.x, y: t.y };
        feed('Car alarm! Get it into the container at Jurong port.');
      }
      if (this.step === 2 && G.car === t && near(W.places.port, 50)) {
        const pay = Math.max(150, Math.round((G.done.boost ? 700 : 1200) * t.hp / 100)), hp = Math.ceil(t.hp);
        shipTarget(t); this.target = null; this.done(pay, `car at ${hp}%`);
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
    this.dest = rpick(W.doors.filter(d => { const k = Math.hypot(d.x - r.x, d.y - r.y); return k > 350 && k < 1100; }));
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
    if (this.target) { this.target.target = false; this.target = null; }
    toast('JOB FAILED', why, '#ef3340'); Sfx.fail(); this.cur = null;
  },
  objective() {
    const blk = W.places.home.blk;
    if (!this.cur) return Story.hint() || (G.firstRide ? 'Free roam. Drive to a lettered marker to start a job. Tab shows the map.' : `Your ride is parked outside Blk ${blk}. Walk up to it and press F.`);
    const id = this.cur.id, t = fmt(this.timer);
    if (id === 'story') return Story.objective();
    if (id === 'makan') return `Deliver the ${this.info} to the marked door · ${t}`;
    if (RACES[id]) return `Checkpoint ${this.cp + 1} of ${RACES[id].pts.length} · ${t}`;
    if (id === 'job') return this.step === 1 ? 'Lose the police. Break their line, or hide in the multi-storey carpark.' : `Take the bag home to Blk ${blk} (H on the map).`;
    if (id === 'taxi') return `Drop your passenger at the marker · ${t}`;
    if (id === 'durian') return `Deliver the durians to the Sentosa resort · bruised ${this.bumps}/3 · ${t}`;
    if (id === 'gum') return this.bust ? 'They found the gum! Shake off the police, or deliver it anyway.' : 'Deliver the bubble gum to the buyer in Geylang. Stay out of trouble.';
    if (id === 'gig') return this.step === 1 ? `LiftLah · pick up ${this.info.replace(/^An? /, 'the ')} at the marker · ${Touch.on ? 'tap Offline' : 'L'} to go offline` : `LiftLah · drop off at the marker · tip if you're fast: ${fmt(Math.max(0, this.timer))}`;
    return this.step === 1 ? 'Steal the yellow supercar from the bungalow driveway.' : 'Get the supercar to Jurong port. Every dent costs you.';
  },
  markers() {
    if (!this.cur) { const st = Story.avail(); return (st ? MISSIONS.concat(st) : MISSIONS).map(m => ({ x: m.at.x, y: m.at.y, c: m.color, l: m.letter })); }
    const id = this.cur.id, c = this.cur.color;
    if (id === 'story') return Story.markers();
    if (id === 'makan' || id === 'taxi' || id === 'durian' || id === 'gum' || id === 'gig') return [{ x: this.dest.x, y: this.dest.y, c, l: this.cur.letter }];
    if (RACES[id]) return RACES[id].pts.slice(this.cp, this.cp + 2).map(([x, y], i) => ({ x, y, c, l: String(this.cp + i + 1), dim: i > 0, big: true }));
    if (id === 'job') return this.step === 1 ? [{ x: W.places.carpark.x, y: W.places.carpark.y, c: '#b9a6ff', l: 'P', dim: true }] : [{ x: W.places.home.x, y: W.places.home.y, c, l: 'H' }];
    return this.step === 1 && this.target ? [{ x: this.target.x, y: this.target.y, c, l: 'B' }] : [{ x: W.places.port.x, y: W.places.port.y, c, l: 'B' }];
  }
};
