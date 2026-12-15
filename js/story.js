'use strict';
// Story mode, Act 1, from the owner's storyline: Cheng (male or female), Ah Ma, Cousin Wing,
// and the Salakau and Sakongsa gangs. Cousin Wing is an original character: the storyline's cousin came from
// another company's game and can't appear here (see README).
// A chapter runs as a job (Jobs.cur.id === 'story'), so death, arrest, the map and the LiftLah lock-out treat it like any job.
const STORY_C = '#e05cff';
const MF = (m, f) => G.char === 1 ? f : m; // male / female Cheng
const GANGS = {
  salakau: { name: 'Salakau', body: '#a8192b', stripe: '#141214', c: '#ff4d4d' },
  sakongsa: { name: 'Sakongsa', body: '#16502f', stripe: '#f2c230', c: '#3ddc84' }
};
const NPC = {
  ma: { name: 'AH MA', top: 'shirt', sleeve: 'short', shirt: '#3f6b8a', pants: '#1d1d22', hs: 'tied', hair: '#cfcac2', skin: '#d9a47a', glasses: true },
  wing: { name: 'COUSIN WING', top: 'shirt', sleeve: 'short', shirt: '#7a1f2b', pants: '#1d1d22', hs: 'quiff', hair: '#121014', skin: '#e0ae86', shades: true, chain: true },
  rat: { name: 'THE RAT', top: 'polo', shirt: '#4d5e3a', pants: '#2b2f3a', hs: 'short', hair: '#121014', skin: '#e3b28c', glasses: true },
  bestie: { name: 'EX-BESTIE', top: 'cami', shirt: '#d9b45a', pants: '#1d1d22', hs: 'long', hair: '#3a2418', skin: '#ecc29f', lips: '#b8323e' }
};
const BAIL = ['Siao liao!', 'Wah piang, run!', 'This one mad!', 'Not worth it!', 'Lari!'];

// the title screen story, in the owner's words. Only the lines about the other game's characters are changed.
const BIO = [
  [['🏮 Backstory', "You're Cheng, a young punk who moved from Hong Kong to Lion City as a kid. Raised on the streets by Grandma (the strongest woman you've ever seen) to be ruthless but loyal. Your Hokkien is sick. Your Cantonese? Utter ass."],
    ['🎭 The build-up', 'You never fit in at school. Your elite, sheltered classmates saw you as a vagrant, and the impostor syndrome never let up. During NS with the SPF, you assaulted your overbearing CO and tanked your promotion chances, so you started venting as a drag queen cosplayer.',
      'Everyone wrote it off as a quirky hobby. But behind the anime waifu cosplay, you were building underworld connections, running an estrogen-smuggling side hustle to help boys dodge NS, and plotting revenge on everyone who wronged you, starting with the NS buddy who ratted you out to the CO for brownie points.'],
    ['🔥 The game', "After you ORD and enter uni, word spreads that you're the son of an infamous HK Triad boss. That makes Wing your distant cousin… and he's hiding in Lion City, on the run from the SPF and INTERPOL.",
      "To get by, Wing runs drug joints and prostitution rings disguised as hair salons and massage parlours across Orchard, Bugis and Geylang. Now local gangs like Salakau and Sakongsa have caught wind of your rep, and they're coming for you, your friends and your family.",
      'Armed with your police past, drag cosplay shenanigans and street smarts, you run jobs for Cousin Wing across Lion City to scare off the gangs and crown your family clan King of the Streets 👑']],
  [['🏮 Backstory', "You're Cheng, a young punk who moved from Hong Kong to Lion City as a kid. Raised on the streets by Grandma (the strongest woman you've ever seen) to be every bit as ruthless and loyal as her. Your Hokkien is sick. Your Cantonese? Utter ass."],
    ['🎭 The build-up', 'You never fit in at school. Your elite, sheltered classmates wrote you off as an Ah Lian, and the impostor syndrome never let up. Your first real job? Dealing cards at Marina Bay Sins, until you slapped a sleazy high roller and your so-called bestie told the pit boss you started it, just to steal your table. Fired. Blacklisted from every casino in Lion City.',
      'So you started venting on stage as a getai singer: sequin gowns, Hokkien ballads, carpark stages every Seventh Month. Everyone laughed it off as a cringe side gig. Little did they know the getai circuit was your front for building underworld connections, smuggling vapes and chewing gum (yes, GUM) across the heartlands, and plotting revenge on everyone who wronged you, starting with that bestie.'],
    ['🔥 The game', "When you finally enter uni, word spreads that you're the daughter of an infamous HK Triad boss. That makes Wing your distant cousin… and he's hiding in Lion City, on the run from the SPF and INTERPOL.",
      'To get by, Wing runs drug joints and prostitution rings disguised as hair salons and massage parlours across Orchard, Bugis and Geylang. Now local gangs like Salakau and Sakongsa are coming for you, your friends and Grandma (big mistake).',
      "Armed with your dealer's poker face, getai stage presence and street smarts, you run jobs for Cousin Wing across Lion City to scare off the gangs and put your family clan on top, with you as Queen of the Streets 👑"]]
];

// story places: the 3D version's real streets (world.js W.places), on free pavement or at the kerb
const SPOT = {
  home: W.places.home,       // Lorong 4 Toa Payoh, outside Ah Ma's block
  ma: W.places.ma,           // Ah Ma's void deck
  wingCar: W.places.wing,    // Geylang Road, outside Wing's "salon"
  wing: W.places.wingFoot,   // Wing himself, on the pavement
  salon: W.places.salon,     // the Orchard Road salon, by Orchard MRT
  bugis: W.places.bugisFoot, // outside Bugis MRT on Victoria Street
  mark: W.places.mark,       // Bayfront Avenue, Marina Bay
  ecp: W.places.ecp          // the ECP towards the airport, where the map ends
};
const ACTOR = (spec, p, a) => Object.assign({ x: p.x, y: p.y, a, anim: 0, moving: false, down: 0, kick: 0, tag: spec.name, say: '' }, spec);
const facing = (p, q) => Math.atan2(q.y - p.y, q.x - p.x);
const ACT = { ma: ACTOR(NPC.ma, SPOT.ma, facing(SPOT.ma, SPOT.home)), wing: ACTOR(NPC.wing, SPOT.wing, facing(SPOT.wing, SPOT.wingCar)) };

G.story = clamp(Math.floor(Number(saved.story) || 0), 0, 5); // chapters finished

// ---------- the chapters ----------
const CH = [
  { title: 'Family Business', giver: 'ma',
    intro: () => [
      ['ma', MF('Ah boy, come, sit. The whole void deck is talking. They say your father is the big triad boss in Hong Kong.', 'Ah girl, come, sit. The whole void deck is talking. They say your father is the big triad boss in Hong Kong.')],
      ['me', MF("Ah Ma, half my uni already thinks I'm a vagrant. Now I'm triad royalty?", "Ah Ma, my uni already thinks I'm an Ah Lian. Now I'm triad royalty?")],
      ['ma', 'Your cousin Wing is in Lion City. Hiding. SPF, INTERPOL, everybody looking for him. He asked for you.'],
      ['ma', "He has a \"salon\" in Geylang. Go and see him. And don't speak Cantonese to him. Your Cantonese damn jialat."]],
    obj: () => `Go and see Cousin Wing at his salon on Geylang Road (W on the map).${G.firstRide ? '' : ' Your car is parked outside the block.'}`,
    marks: () => [{ x: SPOT.wing.x, y: SPOT.wing.y, l: 'W' }],
    tick(dt, r, inCar, near) {
      if (!near(SPOT.wing, 45) && !near(SPOT.wingCar, 90)) return;
      this.scene([
        ['wing', "So you're Cheng. Ah Ma says you're the only one in the family with guts."],
        ['wing', "My salons don't really cut hair, and my massage parlours don't really massage. Don't ask. Business is business."],
        ['wing', "Problem is, Salakau and Sakongsa smell money. Now they know you're family, they'll come for you too."],
        ['me', MF("Let them come. I whacked my CO in NS. Gangsters don't scare me.", "Let them come. I slapped a high roller in front of the whole casino. Gangsters don't scare me.")],
        ['wing', "Good. Go and walk around first. When you're ready, come back. Got work."]], () => this.finish(200));
    } },
  { title: 'Salon Rescue', giver: 'wing',
    intro: () => [
      ['wing', 'Cuz! Salakau boys are smashing up my salon on Orchard Road. Two cars, right outside.'],
      ['wing', 'Go and scare them off. Ram their cars until they run. Nobody dies, bad for business.'],
      ['me', 'Say less.']],
    obj() { return this.step === 1 ? "Get a car and drive to Wing's salon on Orchard Road (W on the map)." : `Scare off the Salakau cars: ram them until they bail · ${this.need - this.gangs.length}/${this.need}`; },
    marks() { return this.step === 1 ? [{ x: SPOT.salon.x, y: SPOT.salon.y, l: 'W' }] : []; },
    tick(dt, r, inCar, near) {
      if (this.step === 1 && near(SPOT.salon, 600)) {
        this.step = 2; this.squad(SPOT.salon, ['salakau', 'salakau'], 250, 520);
        feed('Salakau: "Oi! That\'s the triad kid!"');
      } else if (this.step === 2 && !this.gangs.length)
        this.scene([['wing', "Hahaha! My manager sent me the video. Okay lah, cuz. You're hired."]], () => this.finish(600));
    } },
  { title: 'Bugis Pickup', giver: 'wing',
    intro() {
      const pool = [...CAST]; this.pals = [0, 1, 2].map(() => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
      const b = SPOT.bugis, a = W.places.bugis.a; // in a row along the pavement, facing the road
      this.palActs = this.pals.map((p, i) => Object.assign(ACTOR(p, W.footSpot(b.x + Math.cos(a) * (i - 1) * 26, b.y + Math.sin(a) * (i - 1) * 26, 8), facing(b, W.places.bugis)), { tag: i === 1 ? 'YOUR FRIENDS' : '' }));
      return [
        ['wing', 'Bad news, cuz. Sakongsa found out who your friends are.'],
        ['wing', `They've got ${this.names()} cornered outside Bugis MRT. Go and get them out. Bring a car.`],
        ['me', 'Nobody touches my friends.']];
    },
    obj() { return this.step === 1 ? `Pick up ${this.names()} outside Bugis MRT (W on the map). You need a car.` : "Get your friends to Ah Ma's block in Toa Payoh (H). Sakongsa are on your tail."; },
    marks() { return this.step === 1 ? [{ x: SPOT.bugis.x, y: SPOT.bugis.y, l: 'W' }] : [{ x: SPOT.home.x, y: SPOT.home.y, l: 'H' }]; },
    tick(dt, r, inCar, near) {
      if (this.step === 1) {
        for (const p of this.palActs) p.say = near(SPOT.bugis, 420) ? (p === this.palActs[1] ? 'Cheng! Here!' : '') : '';
        if (!near(SPOT.bugis, 90) && !near(W.places.bugis, 110)) return;
        if (!inCar) { if (!this.toldCar) { this.toldCar = true; feed('You need a car to get them out of here.'); } return; }
        if (G.car.speed > 140) return;
        this.step = 2; this.palActs = [];
        feed(`${this.names()} pile into the car. "Drive, DRIVE!"`);
        this.squad(r, ['sakongsa', 'sakongsa'], 380, 650);
      } else {
        if (!inCar) return Jobs.fail('You left the car and your friends scattered.');
        if (near(SPOT.home, 60)) this.scene([
          ['ma', 'Aiyo, all of you come in, come in. Got bee hoon.'],
          ['ma', 'Sakongsa come here? I whack them with my slipper.']], () => this.finish(700));
      }
    } },
  { title: 'Payback', giver: 'ma',
    intro() {
      const p = SPOT.mark, c = new Car(p.x, p.y, p.a, 'civ');
      Object.assign(c, { color: MF('#e7e3da', '#d24b8a'), mode: 'gang', driver: 'gang', gang: 'mark', run: SPOT.ecp, fleeing: false });
      G.cars = G.cars.filter(o => o === G.car || Math.hypot(o.x - p.x, o.y - p.y) > 60); // clear the spot
      G.cars.push(c); this.mark = c;
      buildField(SPOT.ecp, this.runField || (this.runField = W.newField()), true); // the getaway keeps to one-way streets
      return MF([
        ['ma', "Ah boy, that NS friend who ratted you out to your CO? He's in Marina Bay, showing off his new car."],
        ['me', 'The brownie-points guy. Finally.'],
        ['ma', "Teach him a lesson. Don't kill him. Ah Ma doesn't want to visit you in Changi Prison."]], [
        ['ma', "Ah girl, that so-called bestie who stole your table? She just knocked off from Marina Bay Sins. She's in Marina Bay now."],
        ['me', 'The one who told the pit boss I started it. Finally.'],
        ['ma', "Teach her a lesson. Don't kill her. Ah Ma doesn't want to visit you in Changi Prison."]]);
    },
    obj() {
      const m = this.mark, hp = m ? Math.ceil(m.hp) : 0;
      return this.step === 1 ? MF("Find the rat's car on Bayfront Avenue, Marina Bay (the ! marker).", "Find your ex-bestie's car on Bayfront Avenue, Marina Bay (the ! marker).")
        : MF(`Ram the rat's car until he pulls over, before he gets onto the ECP to the airport · his car ${hp}%`, `Ram your ex-bestie's car until she pulls over, before she gets onto the ECP to the airport · her car ${hp}%`);
    },
    marks() { const m = this.mark; return m ? [{ x: m.x, y: m.y, l: '!' }] : []; },
    tick(dt, r, inCar, near) {
      const m = this.mark;
      if (!m) return;
      if (this.step === 1 && near(m, 330)) {
        this.step = 2; m.fleeing = true;
        feed(MF("He's seen you! He's making a run for the ECP and the airport!", "She's seen you! She's making a run for the ECP and the airport!"));
      }
      if (m === G.car || m.wreck || m.hp < 55) {
        if (m !== G.car) Object.assign(m, { mode: 'parked', throttle: 0, steer: 0, hand: false, driver: null });
        m.gang = null; this.mark = null;
        const foe = MF(NPC.rat, NPC.bestie), s = Math.sin(m.a), k = Math.cos(m.a);
        this.scene(MF([
          ['rat', 'Cheng, wait! The CO made me do it! I just wanted my promotion!'],
          ['me', "You wanted brownie points? Here's one: never cross a Cheng again."],
          ['rat', 'Okay okay okay! Sorry!']], [
          ['bestie', 'Babe, wait! The pit boss was going to fire me too!'],
          ['me', "You took my table. I just took your bumper. Now we're even, babe."],
          ['bestie', 'Okay okay! Sorry!']]), () => {
          const at = W.freeSpot(m.x + s * 28, m.y - k * 28, 7);
          G.peds.push(Object.assign(new Ped(at.x, at.y), foe, { umb: null, state: 'flee', t: 6, say: 'Sorry!!', sayT: 2.5 }));
          this.finish(400);
        });
      } else if (Math.hypot(m.x - m.run.x, m.y - m.run.y) < 160)
        Jobs.fail(MF('He made it onto the ECP and caught a flight out.', 'She made it onto the ECP and caught a flight out.'));
    } },
  { title: 'Nobody Touches Ah Ma', giver: 'wing',
    intro: () => [
      ['wing', "Cuz! Salakau and Sakongsa joined forces. Four cars, heading for your Ah Ma's block!"],
      ['me', 'Ah Ma!'],
      ['wing', "Go! I'll… hold the fort here."]],
    obj() { return this.step === 1 ? 'Get home to Toa Payoh and protect Ah Ma (H on the map)!' : `Scare off the gangs at Ah Ma's block · ${this.need - this.gangs.length}/${this.need}`; },
    marks() { return this.step === 1 ? [{ x: SPOT.home.x, y: SPOT.home.y, l: 'H' }] : []; },
    tick(dt, r, inCar, near) {
      if (this.step === 1 && near(SPOT.home, 650)) {
        this.step = 2; this.squad(SPOT.home, ['salakau', 'sakongsa', 'salakau'], 250, 550, ['civ', 'sport', 'civ']);
        const h = SPOT.home, e = W.edges[h.ei], wp = W.pose(h.ei, Math.min(e.len - 30, h.s + 220), 1, e.w / 2 - 1.4 * PX);
        const w = new Car(wp.x, wp.y, wp.a, 'civ'); // the fourth car never stood a chance
        Object.assign(w, { color: GANGS.sakongsa.body, stripe: GANGS.sakongsa.stripe, hp: 0, wreck: true, mode: 'parked', driver: null });
        G.cars.push(w);
        feed('One gang car is already a wreck. Ah Ma got to it first.');
      } else if (this.step === 2 && !this.gangs.length) {
        this.scene([
          ['ma', 'Hmph. Four cars also cannot. Next time send five.'],
          ['wing', "Cuz, word's out all over the city. Nobody messes with our family now."],
          ['wing', MF('All hail the King of the Streets.', 'All hail the Queen of the Streets.')]], () =>
          Life.ask('ACT 1 COMPLETE', 'The gangs are scared off, for now. More chapters and the 3–4 endings are coming in a future update. The city is yours: every job on the map is still open.',
            [{ label: 'Keep playing', fn: () => this.finish(2000, MF('KING OF THE STREETS', 'QUEEN OF THE STREETS')) }]));
      }
    } }
];

const Story = {
  step: 0, gangs: [], need: 0, mark: null, pals: [], palActs: [], field: null, fieldT: 0, runField: null, toldCar: false, marker: [],

  // the marker for the next chapter, while no job is running
  avail() {
    if (G.story >= CH.length) return null;
    const n = G.story, d = CH[n];
    return this.marker[n] || (this.marker[n] = { id: 'story', name: d.title, letter: d.giver === 'ma' ? 'A' : 'W', color: STORY_C, at: SPOT[d.giver] });
  },
  hint() {
    if (G.story >= CH.length) return '';
    if (G.story === 0) return 'Ah Ma wants a word. Walk over to her at the A marker beside your block.';
    const d = CH[G.story];
    return `Chapter ${G.story + 1}: ${d.title}. ${d.giver === 'ma' ? 'Ah Ma is waiting at the A marker' : 'Cousin Wing is waiting at the W marker'} (${Touch.on ? 'tap the minimap' : 'Tab'} for the map). Or drive to any lettered marker for a job.`;
  },
  start(m) {
    Jobs.cur = m; Jobs.step = 1;
    Object.assign(this, { step: 1, gangs: [], need: 0, mark: null, pals: [], palActs: [], toldCar: false });
    const d = CH[G.story];
    this.scene(d.intro.call(this), () => feed(`Chapter ${G.story + 1}: ${d.title}`), 'Let\'s go');
    Sfx.tone(880, .15, 'triangle', .1);
  },
  update(dt, r, inCar) {
    if (G.dlg) return;
    const near = (p, d) => Math.hypot(r.x - p.x, r.y - p.y) < d;
    if (this.gangs.length && (this.fieldT -= dt) <= 0) { this.fieldT = .5; buildField(r, this.field || (this.field = W.newField())); }
    for (const c of [...this.gangs]) {
      if (!c.wreck && c.hp >= 55 && c !== G.car) continue;
      const name = GANGS[c.gang].name; this.bail(c);
      feed(`${name} driver bails out and runs · ${this.need - this.gangs.length}/${this.need}`);
    }
    CH[G.story].tick.call(this, dt, r, inCar, near);
  },
  objective() { return CH[G.story].obj.call(this); },
  markers() {
    const out = CH[G.story].marks.call(this).map(m => Object.assign(m, { c: STORY_C }));
    for (const c of this.gangs) out.push({ x: c.x, y: c.y, c: GANGS[c.gang].c, l: '!', small: true });
    return out;
  },
  names() { const n = this.pals.map(p => p.name); return `${n[0]}, ${n[1]} and ${n[2]}`; },

  // ---------- dialogue: one line per page, with the speaker's portrait ----------
  scene(lines, done, last = 'OK', i = 0) {
    const [who, text] = lines[i], end = i === lines.length - 1;
    const face = who === 'me' ? CHARS[G.char] : NPC[who];
    Life.ask(who === 'me' ? 'CHENG' : face.name, text,
      [{ label: end ? last : 'Next', fn: () => end ? done && done() : this.scene(lines, done, last, i + 1) }], face);
  },
  finish(reward, big) {
    const n = G.story, d = CH[n];
    G.cash += reward; G.story = n + 1; this.clear(); Jobs.cur = null;
    toast(big || 'SETTLED!', `${big ? '👑 Act 1 complete' : `Chapter ${n + 1} · ${d.title}`} · +$${reward}`, STORY_C); Sfx.cash(); save();
  },
  // a failed or finished chapter: gangs still about give up and run, and a fleeing mark just parks
  clear() {
    for (const c of [...this.gangs]) this.bail(c);
    const m = this.mark;
    if (m && m !== G.car) Object.assign(m, { mode: 'parked', throttle: 0, steer: 0, hand: false, driver: null, gang: null });
    Object.assign(this, { step: 0, gangs: [], mark: null, palActs: [] });
  },

  // ---------- gang cars ----------
  squad(near, gangs, d0, d1, types = []) {
    gangs.forEach((g, i) => this.spawnGang(g, near, d0, d1, types[i] || 'civ'));
    this.need = this.gangs.length;
  },
  spawnGang(gang, near, d0, d1, type) {
    for (let i = 0; i < 8; i++) {
      const sp = W.roadSpawn(near.x, near.y, d0, d1);
      if (!sp || G.cars.some(o => Math.hypot(o.x - sp.x, o.y - sp.y) < 70)) continue;
      const c = new Car(sp.x, sp.y, sp.a, type);
      Object.assign(c, { color: GANGS[gang].body, stripe: GANGS[gang].stripe, gang, mode: 'gang', driver: 'gang' });
      G.cars.push(c); this.gangs.push(c); return c;
    }
    return null;
  },
  // steering for gang cars (updateWorld): chase you, or for the mark, sit tight until spotted and then run for the ECP
  drive(c, dt) {
    if (c.wreck || (c.run && !c.fleeing)) { c.throttle = 0; c.steer = 0; c.hand = !c.wreck; return; }
    if (c.run) return c.chase(dt, c.run.x, c.run.y, this.runField, true);
    const r = ref(); c.chase(dt, r.x, r.y, this.field);
  },
  // the driver jumps out and legs it; the empty car stays where it stopped
  bail(c) {
    this.gangs = this.gangs.filter(o => o !== c);
    const g = GANGS[c.gang], s = Math.sin(c.a), k = Math.cos(c.a);
    if (c !== G.car) Object.assign(c, { mode: 'parked', throttle: 0, steer: 0, hand: false, driver: null });
    c.gang = null;
    const at = W.freeSpot(c.x - s * 26, c.y + k * 26, 7);
    G.peds.push(Object.assign(new Ped(at.x, at.y), { shirt: g.c, umb: null, state: 'flee', t: 5, say: rpick(BAIL), sayT: 2.2 }));
  },

  // ---------- people in the world ----------
  actors() {
    ACT.ma.say = Jobs.cur && Jobs.cur.id === 'story' && G.story === 4 && this.step === 2 ? 'Come lah!' : '';
    return [ACT.ma, ACT.wing, ...this.palActs];
  },
  draw(c, view) { for (const a of this.actors()) if (inView(a, view, 30)) drawPerson(c, a, G.t, false); },
  labels(c, view) {
    c.textAlign = 'center';
    for (const a of this.actors()) {
      if (!inView(a, view, 60)) continue;
      c.font = 'bold 10px Figtree,sans-serif';
      let w = c.measureText(a.tag).width + 10;
      if (a.tag) { c.fillStyle = 'rgba(224,92,255,.9)'; c.beginPath(); c.roundRect(a.x - w / 2, a.y - 30, w, 14, 5); c.fill(); c.fillStyle = '#120c1c'; c.fillText(a.tag, a.x, a.y - 19.5); }
      if (!a.say) continue;
      c.font = 'bold 12px Figtree,sans-serif'; w = c.measureText(a.say).width + 12;
      c.fillStyle = 'rgba(14,8,22,.85)'; c.beginPath(); c.roundRect(a.x - w / 2, a.y - 52, w, 19, 6); c.fill();
      c.fillStyle = '#fff'; c.fillText(a.say, a.x, a.y - 38);
    }
  },

  // ---------- title screen ----------
  bio() {
    const el = $('bio'); el.replaceChildren();
    const h = document.createElement('h2'); h.textContent = `Cheng's story · ${G.char === 1 ? 'female' : 'male'}`; el.append(h);
    for (const [head, ...paras] of BIO[G.char === 1 ? 1 : 0]) {
      const t = document.createElement('h3'); t.textContent = head; el.append(t);
      for (const s of paras) { const p = document.createElement('p'); p.textContent = s; el.append(p); }
    }
  }
};
Story.bio();
