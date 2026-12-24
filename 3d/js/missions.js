// Story mode (Act 1) and jobs for the 3D city, at the real places the storyline names.
// The chapters, lines and pay are the 2D game's (js/story.js, js/missions.js), from the owner's storyline. Only the places
// and distances change for the real map, and chapter 4's chase ends on the ECP, because Changi Airport is off this map.
// Cousin Wing is an original character: the storyline's cousin came from another company's game (see README).
import * as THREE from 'three';
import { edgePose, segDist, rand } from './city.js';
import { Car } from './car.js';
import { Police } from './ai.js';

const $ = id => document.getElementById(id);
const pick = a => a[Math.floor(rand() * a.length)];
const fmt = s => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;
const STORY_C = '#e05cff';
const GANGS = { salakau: { name: 'Salakau', body: '#a8192b', c: '#ff4d4d' }, sakongsa: { name: 'Sakongsa', body: '#16502f', c: '#3ddc84' } };
// the 2D game's colours for each figure; img is the portrait in img/ (drawn from the 2D game's portraits)
const NPC = {
  ma: { name: 'AH MA', img: 'ma', shirt: '#3f6b8a', pants: '#1d1d22', hair: '#cfcac2', skin: '#d9a47a', long: true, style: 5 },
  wing: { name: 'COUSIN WING', img: 'wing', shirt: '#7a1f2b', pants: '#1d1d22', hair: '#121014', skin: '#e0ae86', style: 0 },
  rat: { name: 'THE RAT', img: 'rat', shirt: '#4d5e3a', pants: '#2b2f3a', hair: '#121014', skin: '#e3b28c' },
  bestie: { name: 'EX-BESTIE', img: 'bestie', shirt: '#d9b45a', pants: '#1d1d22', hair: '#3a2418', skin: '#ecc29f', long: true },
};
const CHENG = [{ name: 'CHENG', img: 'cheng-m' }, { name: 'CHENG', img: 'cheng-f' }];
// the storyline cast (js/game.js CAST): name, top, trousers, hair, skin, long hair. The names are placeholders until the storyline names them
const CAST = [['DRAGON', '#141016', '#141016', '#0e0b10', '#f2d3bd', 1], ['SHARP', '#18161a', '#141216', '#121014', '#e0ae86'], ['HOOPS', '#121014', '#18161c', '#2a1c16', '#d9a27c', 1],
  ['PREP', '#22305e', '#7d7f86', '#1a1214', '#ecc29f', 1], ['PATCH', '#141216', '#141216', '#101014', '#d39a6e'], ['DAISY', '#f4f1ec', '#5a78a6', '#4a2a1c', '#e4b48e', 1],
  ['CREAM', '#141216', '#ece4d2', '#121014', '#dba67e'], ['MIDNIGHT', '#151418', '#151418', '#121014', '#d8a178'], ['VIOLET', '#18161a', '#141216', '#6a3424', '#ecc6a6', 1],
  ['CHAIN', '#141216', '#141216', '#0f0e12', '#d29a6c'], ['DENIM', '#141216', '#9db7d2', '#5c3222', '#dcab84', 1], ['CARGO', '#4a2236', '#5a6136', '#121014', '#c99266'],
  ['SCOUT', '#ece6d6', '#17161a', '#111014', '#d39c70'], ['SLATE', '#3e3d40', '#151418', '#121014', '#c48a5e'], ['FROST', '#5b5d60', '#56585c', '#111014', '#e6b991'],
  ['SUEDE', '#b08a5e', '#1d2238', '#121014', '#e0ad85'], ['NAVY', '#1e2a55', '#2a2c33', '#121014', '#e8bf9a'], ['NOIR', '#141317', '#252c44', '#111014', '#e2b18a']]
  .map(([name, shirt, pants, hair, skin, long]) => ({ name, shirt, pants, hair, skin, long: !!long }));
const BAIL = ['Siao liao!', 'Wah piang, run!', 'This one mad!', 'Not worth it!', 'Lari!'];
const DISHES = ['char kway teow', 'chicken rice', 'laksa', 'nasi lemak', 'satay', 'hokkien mee', 'roti prata'];
const RIDERS = ['An office worker heading home', 'An auntie with her marketing', 'A student late for class', 'A couple going for supper', 'An NSF booking out', 'A nurse after a night shift'];
// the places, on real streets (lat, lon, street): each is checked against the map when the city loads
const PLACES = {
  home: [1.3363, 103.8495, 'Lorong 4 Toa Payoh'], // Ah Ma's block: your car is parked outside, Ah Ma waits at the void deck
  wing: [1.3118, 103.8800, 'Geylang Road'],      // Wing's "salon" in a Geylang shophouse
  salon: [1.3043, 103.8322, 'Orchard Road'],     // the Orchard salon, by Orchard MRT
  bugis: [1.3009, 103.8559, 'Victoria Street'],  // outside Bugis MRT
  mark: [1.2829, 103.8597, 'Bayfront Avenue'],   // where the rat (or the ex-bestie) is showing off
  makan: [1.3119, 103.8395, 'Clemenceau Avenue North'], // Newton Food Centre
  orchard: [1.3005, 103.8390, 'Orchard Road'],   // the Orchard job: a mall at the Somerset end of Orchard Road, on foot
  gum: [1.3165, 103.8665, 'Kallang Bahru'],      // a lorry park in Kallang Bahru
  durian: [1.3141, 103.8875, 'Geylang Road'],    // a durian stall on Geylang Road
  party: [1.2785, 103.8545, null],               // a condo party in Marina Bay
};
const GEYLANG = [1.3075, 103.8760, 1.3200, 103.8940]; // south, west, north, east: the gum buyer is somewhere in here
const JOBS = [
  { id: 'makan', name: 'Makan run', l: '$', c: '#ffb347', at: 'makan' },
  { id: 'job', name: 'The Orchard job', l: 'J', c: '#ef3340', at: 'orchard', foot: true },
  { id: 'gum', name: 'Gum run', l: 'G', c: '#7cf0ff', at: 'gum' },
  { id: 'durian', name: 'Durian run', l: 'D', c: '#c6e05a', at: 'durian', car: true },
];
const TIMED = new Set(['makan', 'durian']);

// ------------------------------------------------------------------ the chapters (called with this = the Missions)
const CH = [
  { title: 'Family Business', giver: 'ma',
    intro() { return [
      ['ma', this.MF('Ah boy, come, sit. The whole void deck is talking. They say your father is the big triad boss in Hong Kong.', 'Ah girl, come, sit. The whole void deck is talking. They say your father is the big triad boss in Hong Kong.')],
      ['me', this.MF("Ah Ma, half my uni already thinks I'm a vagrant. Now I'm triad royalty?", "Ah Ma, my uni already thinks I'm an Ah Lian. Now I'm triad royalty?")],
      ['ma', 'Your cousin Wing is in Lion City. Hiding. SPF, INTERPOL, everybody looking for him. He asked for you.'],
      ['ma', "He has a \"salon\" in Geylang. Go and see him. And don't speak Cantonese to him. Your Cantonese damn jialat."]]; },
    obj() { return 'Go and see Cousin Wing at his salon on Geylang Road (W on the map). Your car is parked outside the block.'; },
    marks() { return [this.mk(this.P.wing, 'W')]; },
    tick() {
      if (!this.near(this.P.wing, 12) && !this.near(this.P.wingFoot, 5)) return;
      this.talk([
        ['wing', "So you're Cheng. Ah Ma says you're the only one in the family with guts."],
        ['wing', "My salons don't really cut hair, and my massage parlours don't really massage. Don't ask. Business is business."],
        ['wing', "Problem is, Salakau and Sakongsa smell money. Now they know you're family, they'll come for you too."],
        ['me', this.MF("Let them come. I whacked my CO in NS. Gangsters don't scare me.", "Let them come. I slapped a high roller in front of the whole casino. Gangsters don't scare me.")],
        ['wing', "Good. Go and walk around first. When you're ready, come back. Got work."]], () => this.finish(200));
    } },
  { title: 'Salon Rescue', giver: 'wing',
    intro() { return [
      ['wing', 'Cuz! Salakau boys are smashing up my salon on Orchard Road. Two cars, right outside.'],
      ['wing', 'Go and scare them off. Ram their cars until they run. Nobody dies, bad for business.'],
      ['me', 'Say less.']]; },
    obj() { return this.step === 1 ? "Get a car and drive to Wing's salon on Orchard Road (W on the map)." : `Scare off the Salakau cars: ram them until they bail · ${this.need - this.squad.length}/${this.need}`; },
    marks() { return this.step === 1 ? [this.mk(this.P.salon, 'W')] : []; },
    tick() {
      if (this.step === 1 && this.near(this.P.salon, 250)) {
        this.step = 2; this.spawnSquad(this.P.salon, ['salakau', 'salakau'], 120, 300);
        this.feed('Salakau: "Oi! That\'s the triad kid!"');
      } else if (this.step === 2 && !this.squad.length)
        this.talk([['wing', "Hahaha! My manager sent me the video. Okay lah, cuz. You're hired."]], () => this.finish(600));
    } },
  { title: 'Bugis Pickup', giver: 'wing',
    intro() {
      const pool = [...CAST]; this.pals = [0, 1, 2].map(() => pool.splice(Math.floor(rand() * pool.length), 1)[0]);
      const b = this.P.bugisFoot, l = this.P.bugis.a;
      this.palActs = this.pals.map((p, i) => this.actor(p, b.x + Math.cos(l) * (i - 1) * 2.2, b.z + Math.sin(l) * (i - 1) * 2.2, l + Math.PI / 2, i === 1 ? 'YOUR FRIENDS' : ''));
      return [
        ['wing', 'Bad news, cuz. Sakongsa found out who your friends are.'],
        ['wing', `They've got ${this.names()} cornered outside Bugis MRT. Go and get them out. Bring a car.`],
        ['me', 'Nobody touches my friends.']];
    },
    obj() { return this.step === 1 ? `Pick up ${this.names()} outside Bugis MRT (W on the map). You need a car.` : "Get your friends to Ah Ma's block in Toa Payoh (H). Sakongsa are on your tail."; },
    marks() { return this.step === 1 ? [this.mk(this.P.bugis, 'W')] : [this.mk(this.P.home, 'H')]; },
    tick() {
      if (this.step === 1) {
        if (this.near(this.P.bugis, 120)) this.palActs[1].say = 'Cheng! Here!';
        if (!this.near(this.P.bugis, 14) && !this.near(this.P.bugisFoot, 5)) return;
        if (this.G.foot) { if (!this.toldCar) { this.toldCar = true; this.feed('You need a car to get them out of here.'); } return; }
        if (this.api.player().speed > 8) return;
        this.step = 2; this.dropActors(this.palActs); this.palActs = [];
        this.feed(`${this.names()} pile into the car. "Drive, DRIVE!"`);
        this.spawnSquad(this.api.focus(), ['sakongsa', 'sakongsa'], 200, 400);
      } else {
        if (this.G.foot) return this.fail('You left the car and your friends scattered.');
        if (this.near(this.P.home, 25)) this.talk([
          ['ma', 'Aiyo, all of you come in, come in. Got bee hoon.'],
          ['ma', 'Sakongsa come here? I whack them with my slipper.']], () => this.finish(700));
      }
    } },
  { title: 'Payback', giver: 'ma',
    intro() {
      this.spawnMark();
      return this.MF([
        ['ma', "Ah boy, that NS friend who ratted you out to your CO? He's in Marina Bay, showing off his new car."],
        ['me', 'The brownie-points guy. Finally.'],
        ['ma', "Teach him a lesson. Don't kill him. Ah Ma doesn't want to visit you in Changi Prison."]], [
        ['ma', "Ah girl, that so-called bestie who stole your table? She just knocked off from Marina Bay Sins. She's in Marina Bay now."],
        ['me', 'The one who told the pit boss I started it. Finally.'],
        ['ma', "Teach her a lesson. Don't kill her. Ah Ma doesn't want to visit you in Changi Prison."]]);
    },
    obj() {
      const m = this.mark, hp = m ? Math.max(0, Math.ceil((m.grit - 55) / .45)) : 0; // 0% is where they pull over
      return this.step === 1 ? this.MF("Find the rat's car on Bayfront Avenue, Marina Bay (the ! marker).", "Find your ex-bestie's car on Bayfront Avenue, Marina Bay (the ! marker).")
        : this.MF(`Ram the rat's car until he pulls over, before he gets onto the ECP to the airport · his car ${hp}%`, `Ram your ex-bestie's car until she pulls over, before she gets onto the ECP to the airport · her car ${hp}%`);
    },
    marks() { return this.mark ? [this.mk(this.mark, '!')] : []; },
    tick() {
      const m = this.mark;
      if (!m) return;
      const en = this.gangs.list.find(o => o.car === m);
      if (this.step === 1 && this.near(m, 120)) {
        this.step = 2; m.parked = false; if (en) en.active = true;
        this.feed(this.MF("He's seen you! He's making a run for the ECP and the airport!", "She's seen you! She's making a run for the ECP and the airport!"));
      }
      if (!en || m.grit < 55) { // pulled over (or, with no driver left in it, as good as)
        this.unhook(m); this.mark = null;
        this.talk(this.MF([
          ['rat', 'Cheng, wait! The CO made me do it! I just wanted my promotion!'],
          ['me', "You wanted brownie points? Here's one: never cross a Cheng again."],
          ['rat', 'Okay okay okay! Sorry!']], [
          ['bestie', 'Babe, wait! The pit boss was going to fire me too!'],
          ['me', "You took my table. I just took your bumper. Now we're even, babe."],
          ['bestie', 'Okay okay! Sorry!']]), () => { this.people.driverOut(m, 'Sorry!!', NPC[this.MF('rat', 'bestie')]); this.finish(400); });
      } else if (Math.hypot(m.x - this.P.ecp.x, m.z - this.P.ecp.z) < 60)
        this.fail(this.MF('He made it onto the ECP and caught a flight out.', 'She made it onto the ECP and caught a flight out.'));
    } },
  { title: 'Nobody Touches Ah Ma', giver: 'wing',
    intro() { return [
      ['wing', "Cuz! Salakau and Sakongsa joined forces. Four cars, heading for your Ah Ma's block!"],
      ['me', 'Ah Ma!'],
      ['wing', "Go! I'll… hold the fort here."]]; },
    obj() { return this.step === 1 ? 'Get home to Toa Payoh and protect Ah Ma (H on the map)!' : `Scare off the gangs at Ah Ma's block · ${this.need - this.squad.length}/${this.need}`; },
    marks() { return this.step === 1 ? [this.mk(this.P.home, 'H')] : []; },
    tick() {
      this.acts.ma.say = this.step === 2 ? 'Come lah!' : NPC.ma.name;
      if (this.step === 1 && this.near(this.P.home, 300)) {
        this.step = 2; this.spawnSquad(this.P.home, ['salakau', 'sakongsa', 'salakau'], 120, 300, ['sedan', 'sports', 'sedan']);
        const h = this.P.home, w = new Car('sedan', GANGS.sakongsa.body, this.scene), p = edgePose(this.C, h.ei, Math.min(this.C.edges[h.ei].len - 3, h.s + 24), 1, h.w / 2 - 1.4);
        w.place(p.x, p.z, p.a); Object.assign(w, { hp: 0, parked: true }); this.api.park(w); // the fourth car never stood a chance
        this.feed('One gang car is already a wreck. Ah Ma got to it first.');
      } else if (this.step === 2 && !this.squad.length) {
        this.talk([
          ['ma', 'Hmph. Four cars also cannot. Next time send five.'],
          ['wing', "Cuz, word's out all over the city. Nobody messes with our family now."],
          ['wing', this.MF('All hail the King of the Streets.', 'All hail the Queen of the Streets.')]], () =>
          this.card('ACT 1 COMPLETE', 'The gangs are scared off, for now. More chapters and the 3–4 endings are coming in a future update. The city is yours: every job on the map is still open.',
            'Keep playing', () => this.finish(2000, this.MF('KING OF THE STREETS', 'QUEEN OF THE STREETS'))));
      }
    } },
];

// ------------------------------------------------------------------ markers in the world: a tall beam of light with a letter
class Beams {
  constructor(scene) { this.scene = scene; this.pool = []; this.tex = new Map(); }
  letter(l, c) {
    const k = l + c; if (this.tex.has(k)) return this.tex.get(k);
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
    g.fillStyle = c; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fill(); g.lineWidth = 8; g.strokeStyle = '#fff4ea'; g.stroke();
    g.fillStyle = '#120c1c'; g.font = 'bold 70px Figtree, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(l, 64, 68);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; this.tex.set(k, t); return t;
  }
  set(marks, from) { // the beam fades out as you get close, so it never fills the screen
    while (this.pool.length < marks.length) {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 70, 16, 1, true).translate(0, 35, 0),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      const tag = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false, toneMapped: false })); tag.scale.set(3.2, 3.2, 1); tag.position.y = 5;
      const g = new THREE.Group(); g.add(beam, tag); this.scene.add(g); this.pool.push({ g, beam, tag });
    }
    this.pool.forEach((b, i) => {
      const m = marks[i]; b.g.visible = !!m; if (!m) return; b.beam.visible = !m.quiet;
      const d = Math.hypot(m.x - from.x, m.z - from.z);
      b.g.position.set(m.x, 0, m.z); b.beam.material.color.set(m.c).multiplyScalar(1.4); b.beam.material.opacity = .16 * Math.min(1, Math.max(0, (d - 12) / 40));
      b.tag.visible = d > 6; b.tag.position.y = Math.min(5, 2 + d / 20);
      const t = this.letter(m.l, m.c); if (b.tag.material.map !== t) { b.tag.material.map = t; b.tag.material.needsUpdate = true; }
    });
  }
}

// ------------------------------------------------------------------ story and jobs
export class Missions {
  // o: C, scene, people, traffic, hud, sound, G, look (0 male Cheng, 1 female), touch, ownCar (the grey sports car, for LiftLah);
  // api: player(), focus(), cars(), addHeat(n, why), park(car), raceOn(), save()
  constructor(o) {
    Object.assign(this, o, { cur: null, step: 0, timer: 0, armed: {}, squad: [], need: 0, mark: null, pals: [], palActs: [], toldCar: false, dest: null, bumps: 0, bumpCD: 0, checkT: 0, refuseT: 0 });
    this.gangs = new Police(this.C, this.scene, 8); // gang cars (and the fleeing mark) drive like the police: through the street network, at you
    this.beams = new Beams(this.scene);
    this.P = this.places();
    this.acts = { ma: this.actor(NPC.ma, this.P.maFoot.x, this.P.maFoot.z, this.P.home.a + Math.PI / 2, NPC.ma.name), wing: this.actor(NPC.wing, this.P.wingFoot.x, this.P.wingFoot.z, this.P.wing.a + Math.PI / 2, NPC.wing.name) };
    this.setupDialog();
  }
  MF(m, f) { return this.look === 1 ? f : m; }
  near(p, r) { const f = this.api.focus(); return Math.hypot(f.x - p.x, f.z - p.z) < r; }
  mk(p, l, c = STORY_C) { return { x: p.x, z: p.z, l, c }; }
  feed(text) { this.hud.feed(text); }

  // ---------- places, snapped to the real map
  places() {
    const C = this.C, P = {};
    for (const [k, [lat, lon, name]] of Object.entries(PLACES)) P[k] = this.roadSpot(lat, lon, name);
    const foot = p => { const q = this.people.net.nearest(p.x, p.z, 30); return q ? { x: q.x, z: q.z } : edgePose(C, p.ei, p.s, 1, p.w / 2 + 2); };
    P.maFoot = foot(P.home); P.wingFoot = foot(P.wing); P.bugisFoot = foot(P.bugis); P.orchardFoot = foot(P.orchard);
    // the chase in chapter 4 ends where the ECP leaves the map, eastbound towards the airport
    let best = null;
    C.edges.forEach((e, ei) => {
      if (e.name !== 'East Coast Parkway' || !e.o) return;
      const [ax] = e.pts[0], [bx] = e.pts[e.pts.length - 1]; if (bx <= ax) return; // eastbound carriageway
      for (const [x, z] of e.pts) if (x < C.zones[0][2] - 220 && (!best || x > best.x)) best = { x, z, node: e.b }; // node: where the mark's route ends
    });
    P.ecp = best;
    return P;
  }
  roadSpot(lat, lon, name) { // nearest ground-level street point (on the named street, if given), in the left lane by the kerb
    const C = this.C, [x, z] = C.toXZ(lat, lon); let best = null;
    C.edges.forEach((e, ei) => {
      if (e.k > 5 || e.br || e.l > 0 || (name && e.name !== name)) return;
      for (let i = 1; i < e.pts.length; i++) {
        const [ax, az] = e.pts[i - 1], [bx, bz] = e.pts[i], r = segDist(x, z, ax, az, bx, bz);
        if (!best || r.d < best.d) best = { d: r.d, ei, s: e.cum[i - 1] + r.t * (e.cum[i] - e.cum[i - 1]) };
      }
    });
    const e = C.edges[best.ei], p = edgePose(C, best.ei, best.s, 1, e.w / 2 - 1.4);
    return { x: p.x, z: p.z, a: p.a, ei: best.ei, s: best.s, w: e.w, road: e.name, off: best.d };
  }
  // a random kerbside door on an ordinary street, d0 to d1 metres from `from` (inside `area` if given)
  kerb(from, d0, d1, area) {
    const C = this.C, E = this.traffic.spawnEdges;
    for (let i = 0; i < 2000; i++) {
      const ei = E[Math.floor(rand() * E.length)], e = C.edges[ei];
      if (e.k < 3 || e.k > 5 || e.br || e.l > 0 || e.len < 30) continue;
      const p = edgePose(C, ei, 10 + rand() * (e.len - 20), 1, e.w / 2 - 1.4), d = Math.hypot(p.x - from.x, p.z - from.z);
      if (d < d0 || d > d1 || (area && !area(p)) || C.inWater(p.x, p.z) || C.inBuilding(p.x, p.z)) continue;
      return p;
    }
    return d1 < 6000 ? this.kerb(from, d0 * .5, d1 * 2, area) : this.P.home;
  }
  inGeylang(p) { const [s, w, n, e] = GEYLANG, [x0, z1] = this.C.toXZ(s, w), [x1, z0] = this.C.toXZ(n, e); return p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1; }

  // ---------- people in the world: Ah Ma, Wing, your friends (drawn with the pedestrians, but they stay put)
  actor(spec, x, z, a, say) {
    const p = { x, z, a, skin: spec.skin, hair: spec.hair, shirt: spec.shirt, pants: spec.pants, long: !!spec.long, style: spec.style, umb: null, state: 'idle', fall: 0, sp: 0, phase: 0, say, sayT: say ? 1e9 : 0 };
    this.people.extras.push(p); return p;
  }
  dropActors(list) { this.people.extras = this.people.extras.filter(p => !list.includes(p)); }
  names() { const n = this.pals.map(p => p.name); return `${n[0]}, ${n[1]} and ${n[2]}`; }

  // ---------- markers
  available() { // the markers you can start something at, while nothing is running
    const out = JOBS.map(j => ({ ...j, p: this.P[j.at], foot: j.foot }));
    if (this.G.story < CH.length) {
      const d = CH[this.G.story], ma = d.giver === 'ma';
      out.push({ id: 'story', name: d.title, l: ma ? 'A' : 'W', c: STORY_C, p: ma ? this.P.home : this.P.wing, actor: ma ? this.P.maFoot : this.P.wingFoot });
    }
    return out;
  }
  marks() {
    if (!this.cur) return this.available().map(m => ({ x: m.foot ? this.P.orchardFoot.x : m.p.x, z: m.foot ? this.P.orchardFoot.z : m.p.z, l: m.l, c: m.c, n: m.id === 'story' ? `Story: ${m.name}` : m.name }));
    const id = this.cur.id, c = this.cur.c;
    let out = [];
    if (id === 'story') out = CH[this.G.story].marks.call(this);
    else if (this.dest) out = [{ x: this.dest.x, z: this.dest.z, l: this.cur.l, c }];
    else if (id === 'job') out = this.step === 2 ? [{ x: this.P.home.x, z: this.P.home.z, l: 'H', c }] : [];
    for (const car of this.squad) out.push({ x: car.x, z: car.z, l: '!', c: GANGS[car.gang].c, small: true });
    return out;
  }
  speakers() { return this.squad.map(c => ({ x: c.x, z: c.z, say: GANGS[c.gang].name.toUpperCase(), sayT: 1 })); }
  objective() {
    if (this.dlgOpen) return '';
    if (!this.cur) {
      if (this.G.story >= CH.length) return `Free roam. Drive to a lettered marker to start a job. ${this.touch ? 'Tap the small map to see them all.' : 'Tab shows the map.'}`;
      if (this.G.story === 0) return 'Ah Ma wants a word. Walk over to her at the A marker by your block.';
      const d = CH[this.G.story];
      return `Chapter ${this.G.story + 1}: ${d.title}. ${d.giver === 'ma' ? 'Ah Ma is waiting at the A marker' : 'Cousin Wing is waiting at the W marker'} (${this.touch ? 'tap the minimap' : 'Tab'} for the map). Or drive to any lettered marker for a job.`;
    }
    const id = this.cur.id, t = fmt(this.timer);
    if (id === 'story') return CH[this.G.story].obj.call(this);
    if (id === 'makan') { const T = this.G.trade, h = T && T.sum(T.hid); return `Deliver the ${this.info}${h ? ` (${T.list(T.hid)} inside)` : ''} to the marked door · ${t}`; }
    if (id === 'job') return this.step === 1 ? 'Lose the police: get far away from them, and stay away.' : 'Take the bag home to Ah Ma\'s block in Toa Payoh (H on the map).';
    if (id === 'durian') return `Deliver the durians to the Marina Bay condo party · bruised ${this.bumps}/3 · ${t}`;
    if (id === 'gum') return this.bust ? 'They found the gum! Shake off the police, or deliver it anyway.' : 'Deliver the bubble gum to the buyer in Geylang. Stay out of trouble.';
    if (id === 'gig') return this.step === 1 ? `LiftLah · pick up ${this.info.replace(/^An? /, 'the ')} at the marker · ${this.touch ? 'pause menu' : 'L'} to go offline` : `LiftLah · drop off at the marker · tip if you're fast: ${fmt(Math.max(0, this.timer))}`;
    return '';
  }

  // ---------- each frame
  update(dt) {
    const G = this.G, f = this.api.focus();
    this.bumpCD -= dt; this.refuseT -= dt;
    this.gangs.update(dt, f, 1);
    // gang cars: rammed hard enough, the driver bails; a car that went into the water is out too
    for (const car of [...this.squad]) {
      if (!this.gangs.list.some(o => o.car === car)) { this.squad = this.squad.filter(c => c !== car); this.feed(`A ${GANGS[car.gang].name} car is out of the fight · ${this.need - this.squad.length}/${this.need}`); }
      else if (car.grit < 55) this.bail(car);
    }
    this.beams.set(this.api.raceOn() ? [] : this.marks().concat(G.places.filter(p => p.l && Math.hypot(p.x - f.x, p.z - f.z) < 150)), f);
    if (this.dlgOpen || G.busy) return;
    if (!this.cur) {
      if (this.api.raceOn()) return;
      for (const m of this.available()) {
        const at = m.foot ? this.P.orchardFoot : m.p, d = Math.hypot(f.x - at.x, f.z - at.z), da = m.actor ? Math.hypot(f.x - m.actor.x, f.z - m.actor.z) : 1e9;
        if (Math.min(d, da) > 40) this.armed[m.id] = true;
        if ((d < 10 || da < 4) && this.armed[m.id] !== false && f.speed < 12) { this.start(m); if (this.cur) { this.armed[m.id] = false; return; } }
      }
      return;
    }
    const id = this.cur.id, near = r => this.dest && this.near(this.dest, r);
    if (id === 'story') return CH[G.story].tick.call(this, dt);
    if (TIMED.has(id) && (this.timer -= dt) <= 0) return this.fail({ makan: 'The food went cold.', durian: 'The durians went off in the heat.' }[id]);
    if (id === 'durian' && G.foot) return this.fail('You left the durians to roast.');
    if (id === 'makan' && near(12)) { const extra = G.trade ? G.trade.delivered() : 0; this.done(Math.round(50 + this.dist / 20 + this.timer * 2) + extra, extra ? `$${extra} of it for what was under the food` : ''); }
    else if (id === 'job') {
      if (this.step === 1 && G.heat === 0) { this.step = 2; this.feed('Clean. Take the bag home.'); }
      if (this.step === 2 && this.near(this.P.home, 15)) this.done(G.done.job ? 600 : 1500);
    } else if (id === 'durian' && near(12)) this.done(Math.max(80, (G.done.durian ? 220 : 400) - this.bumps * 60), this.bumps ? `${this.bumps} bruised` : 'not a single bruise');
    else if (id === 'gum') {
      if (!this.bust && (this.checkT -= dt) <= 0) { // a police check now and then, if a patrol car is close
        this.checkT = 1;
        const cop = this.traffic.list.some(t => t.police && Math.hypot(t.car.x - f.x, t.car.z - f.z) < 35);
        if (cop && rand() < .08) this.api.addHeat(1, 'Random police check.');
      }
      if (near(12)) this.done(G.done.gum ? 300 : 500, this.bust ? 'delivered with the police on you' : 'nobody searched you');
    } else if (id === 'gig') {
      const p = this.api.player();
      if (G.foot || p !== this.ownCar) return this.shift('You left your car, so LiftLah took you offline.');
      this.timer -= dt;
      if (near(12) && p.speed < 6) {
        if (this.step === 1) {
          const from = this.dest; this.step = 2; this.from = from; this.hp0 = p.hp;
          this.dest = this.kerb(from, 900, 2600); this.timer = Math.hypot(this.dest.x - from.x, this.dest.z - from.z) / 10 + 20;
          this.feed(`${this.info} gets in. "Thanks ah, can follow the app."`);
        } else {
          const d = Math.hypot(this.dest.x - this.from.x, this.dest.z - this.from.z), fare = Math.round(6 + d / 60), dent = this.hp0 - p.hp;
          const tip = this.timer > 0 && dent < 5 ? Math.round(3 + this.timer / 4) : 0, stars = tip ? 5 : dent < 15 ? 4 : 3;
          G.cash += fare + tip; this.trips++; this.earned += fare + tip; G.done.gig = (G.done.gig || 0) + 1;
          this.feed(`Trip done · $${fare}${tip ? ` + $${tip} tip` : ''} · rated ${'★'.repeat(stars)}`); this.sound.cash(); this.api.save(); this.next();
        }
      }
    }
  }

  // ---------- starting and ending
  start(m) {
    const G = this.G;
    if (m.id === 'story') return this.startStory(m);
    if (m.car && G.foot) return this.refuse(`Bring a car to start the ${m.name.toLowerCase()}.`);
    if (m.foot && !G.foot) return this.refuse('Park up and walk in on foot.');
    this.cur = m; this.step = 1; this.bumps = 0; this.bust = false; this.dest = null;
    const from = m.foot ? this.P.orchardFoot : m.p;
    if (m.id === 'makan') {
      this.dest = this.kerb(from, 900, 2200); this.info = pick(DISHES);
      this.dist = Math.hypot(this.dest.x - from.x, this.dest.z - from.z); this.timer = this.dist / 9 + 30;
      this.feed(`Order up: ${this.info}. Deliver it hot.`); if (G.trade) G.trade.offer(this.info);
    } else if (m.id === 'job') {
      this.api.addHeat(2, 'The Orchard job: the alarm is ringing!'); this.feed('Bag grabbed. Alarm is ringing!');
    } else if (m.id === 'durian') {
      this.dest = this.P.party; this.timer = Math.hypot(this.dest.x - from.x, this.dest.z - from.z) / 12 + 35; // about 8 minutes across town
      this.feed('Boot full of Mao Shan Wang for a party in Marina Bay. Drive smooth.');
    } else if (m.id === 'gum') {
      this.dest = this.kerb(from, 300, 4000, p => this.inGeylang(p)); this.info = pick(['Malaysia', 'Thailand']);
      this.feed(`A lorry driver back from ${this.info} slips you a carton of bubble gum. Chewing gum is banned here. Don't get searched.`);
    }
    this.sound.chime();
  }
  refuse(why) { if (this.refuseT <= 0) { this.refuseT = 6; this.feed(why); } }
  startStory(m) {
    this.cur = m; this.step = 1;
    Object.assign(this, { squad: [], need: 0, mark: null, pals: [], palActs: [], toldCar: false, dest: null });
    const d = CH[this.G.story];
    this.talk(d.intro.call(this), () => this.feed(`Chapter ${this.G.story + 1}: ${d.title}`), "Let's go");
    this.sound.chime();
  }
  finish(reward, big) {
    const G = this.G, n = G.story, d = CH[n];
    G.cash += reward; G.story = n + 1; this.clear(); this.cur = null;
    this.hud.banner(big || 'SETTLED!', `${big ? '👑 Act 1 complete' : `Chapter ${n + 1} · ${d.title}`} · +$${reward}`, 4); this.sound.cash(); this.api.save();
  }
  done(reward, note) {
    const G = this.G;
    G.cash += reward; G.done[this.cur.id] = (G.done[this.cur.id] || 0) + 1;
    this.hud.banner('SHIOK!', `+$${reward}${note ? ' · ' + note : ''}`, 3.5); this.sound.cash();
    this.cur = null; this.dest = null; this.api.save();
  }
  fail(why, quiet) { // quiet: the game is already showing its own banner (an arrest, a wreck)
    if (!this.cur) return;
    if (this.cur.id === 'gig') return this.shift(why);
    if (this.G.trade) this.G.trade.back();
    this.clear();
    if (quiet) this.feed(`Job failed: ${why}`); else this.hud.banner('JOB FAILED', why, 3.5, 'bad');
    this.cur = null; this.dest = null;
  }
  setback() { if (this.cur) this.fail(this.cur.id === 'gig' ? 'LiftLah took you offline.' : this.cur.id === 'story' ? 'Chapter failed. Try it again from the marker.' : 'You lost the job.', true); } // arrested, wrecked or drowned
  // a failed or finished chapter: gangs still about give up and run, a fleeing mark just parks, your friends go home
  clear() {
    for (const car of [...this.squad]) this.bail(car, true);
    if (this.mark) { this.unhook(this.mark); this.mark = null; }
    this.dropActors(this.palActs); Object.assign(this, { step: 0, squad: [], palActs: [] });
    this.acts.ma.say = NPC.ma.name;
  }

  // ---------- LiftLah: go online in your own car with L; trips chain until you go offline or leave the car
  gig() {
    if (this.cur && this.cur.id === 'gig') return this.shift('You went offline.');
    if (this.cur || this.api.raceOn()) return this.feed('Finish the job you are on first.');
    if (this.G.foot || this.api.player() !== this.ownCar) return this.feed('LiftLah drivers use their own car. Get in yours first.');
    this.cur = { id: 'gig', name: 'LiftLah shift', l: 'L', c: '#2bd47d' }; this.trips = 0; this.earned = 0; this.next();
    this.feed('LiftLah: you are online. First request coming in.'); this.sound.chime();
  }
  next() { const r = this.api.focus(); this.step = 1; this.info = pick(RIDERS); this.dest = this.kerb(r, 350, 1100); }
  shift(why) { this.hud.banner('SHIFT OVER', `${this.trips} trip${this.trips === 1 ? '' : 's'} · $${this.earned}`, 3); this.feed(why); this.cur = null; this.dest = null; this.api.save(); }

  // ---------- hooks from the game
  heat(n) { // any crime with the gum on you is 5 stars
    if (this.cur && this.cur.id === 'gum' && !this.bust) { this.bust = true; this.feed('They found the gum! Five stars.'); return 5; }
    return n;
  }
  hit(car, impact) { // the player's car hit `car`
    if ((car.gang || car === this.mark) && impact > 2) car.grit -= (impact - 2) * 3.5;
  }
  bump(impact) { // the player's car hit something: durians bruise
    if (!this.cur || this.cur.id !== 'durian' || impact < 8 || this.bumpCD > 0) return;
    this.bumpCD = .8; this.bumps++; this.feed(`Durian bruised (${this.bumps}/3)`);
    if (this.bumps >= 3) this.fail('Three bruised durians. The party cancels the order.');
  }

  // ---------- gang cars
  spawnSquad(near, gangs, d0, d1, types = []) {
    gangs.forEach((g, i) => this.spawnGang(g, near, d0, d1, types[i] || 'sedan'));
    this.need = this.squad.length;
  }
  spawnGang(gang, near, d0, d1, type) {
    const C = this.C, E = this.traffic.spawnEdges;
    for (let i = 0; i < 8000; i++) {
      const ei = E[Math.floor(rand() * E.length)], e = C.edges[ei];
      if (e.k > 5 || e.br || e.l > 0) continue;
      const dir = e.o ? 1 : rand() < .5 ? 1 : -1, p = edgePose(C, ei, rand() * e.len, dir, e.w / 4), d = Math.hypot(p.x - near.x, p.z - near.z);
      if (d < d0 || d > d1 || this.api.cars().some(c => Math.hypot(c.x - p.x, c.z - p.z) < 14)) continue;
      const car = new Car(type, GANGS[gang].body, this.scene); car.place(p.x, p.z, p.a);
      Object.assign(car, { gang, grit: 100 });
      this.gangs.adopt(car).keep = true; this.squad.push(car);
      return car;
    }
    return null;
  }
  spawnMark() {
    const p = this.P.mark, car = new Car('sedan', this.MF('#e7e3da', '#d24b8a'), this.scene);
    car.place(p.x, p.z, p.a); Object.assign(car, { grit: 100, parked: true });
    Object.assign(this.gangs.adopt(car), { keep: true, goal: this.P.ecp, vmax: 24, active: false });
    this.mark = car;
  }
  unhook(car) { // out of the story's hands: stops where it is, and stays as a parked car you can take
    const i = this.gangs.list.findIndex(o => o.car === car); if (i >= 0) this.gangs.list.splice(i, 1);
    Object.assign(car, { throttle: 0, brake: 0, steer: 0, hand: false, parked: true }); car.mesh.userData.brake.visible = false;
    if (car.hp > 0 && !this.C.inWater(car.x, car.z)) this.api.park(car); else car.dispose(this.scene);
  }
  bail(car, quiet) {
    const g = GANGS[car.gang];
    this.squad = this.squad.filter(c => c !== car); this.unhook(car); car.gang = null;
    this.people.driverOut(car, pick(BAIL), { shirt: g.c });
    if (!quiet) this.feed(`${g.name} driver bails out and runs · ${this.need - this.squad.length}/${this.need}`);
  }

  // ---------- dialogue: one line at a time, with the speaker's portrait
  setupDialog() {
    this.dlg = { root: $('dlg'), img: $('dlgI'), name: $('dlgN'), text: $('dlgT'), btn: $('dlgB') };
    this.dlg.btn.addEventListener('click', () => this.advance());
    addEventListener('keydown', e => {
      if (!this.dlgOpen || e.repeat || !['Enter', 'Space', 'KeyF', 'NumpadEnter'].includes(e.code)) return;
      e.preventDefault(); this.advance();
    });
  }
  talk(lines, done, last = 'OK') { this.lines = lines; this.li = 0; this.after = done; this.last = last; this.show(); }
  card(title, text, label, done) { this.lines = [[null, text, title]]; this.li = 0; this.after = done; this.last = label; this.show(); }
  show() {
    const [who, text, title] = this.lines[this.li], d = this.dlg, face = who === 'me' ? CHENG[this.look] : who ? NPC[who] : null;
    d.name.textContent = title || face.name; d.text.textContent = text;
    d.img.hidden = !face; if (face) d.img.src = `img/${face.img}.png`;
    d.btn.textContent = this.li === this.lines.length - 1 ? this.last : 'Next';
    this.dlgOpen = true; this.G.dlg = true; d.root.hidden = false; d.btn.focus({ preventScroll: true });
  }
  advance() {
    if (!this.dlgOpen) return;
    if (++this.li < this.lines.length) return this.show();
    this.dlgOpen = false; this.G.dlg = false; this.dlg.root.hidden = true;
    const f = this.after; this.after = null; if (f) f();
  }
}
