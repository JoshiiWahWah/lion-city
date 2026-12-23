// The street trade: buy gum and drugs where they're cheap, sell where they're dear, and don't get searched. On a food delivery you
// can hide goods in the food: then the police only look if you drive badly near them, and the customer pays extra. All of it is
// prices and risk, made up for the game.
import { rand } from './city.js';

export const GOODS = { gum: { name: 'Gum', p: 12 }, meth: { name: 'Meth', p: 60 }, ice: { name: 'Ice', p: 95 }, heroin: { name: 'Heroin', p: 150 } };
export const KINDS = Object.keys(GOODS);
const CAP = 50, BOX = 10, EXTRA = 1.6; // what you can carry, what fits in the food, and what a special order pays over the street price
// m: how this dealer's prices compare with the usual ones, for gum, meth, ice and heroin
const DEALERS = [
  { name: 'LORRY UNCLE', at: [1.3318, 103.9005], where: 'Ubi', m: [.35, 1.05, 1.1, .9], look: ['#5a6e8a', '#4a5a78', '#b8b4b0', '#c68a62'] },
  { name: 'SLIPPERS', at: [1.3148, 103.8842], where: 'Geylang', m: [1.1, .6, .85, 1.15], look: ['#e8c84a', '#3a3a3e', '#141012', '#a8714c'] },
  { name: 'MAMBO', at: [1.2893, 103.8449], where: 'Clarke Quay', m: [1.6, 1.35, 1.0, .75], look: ['#7a1f2a', '#1c1c22', '#1c1612', '#e8b48f'] },
  { name: 'JOJO', at: [1.3012, 103.8575], where: 'Bugis', m: [1.45, .95, 1.3, 1.1], look: ['#d87a9a', '#2a3550', '#6a4a2e', '#f1c8a5', 1] },
  { name: 'KOPI', at: [1.3147, 103.7652], where: 'Clementi', m: [1.3, 1.25, .55, 1.3], look: ['#3a5a46', '#8a7a5a', '#141012', '#d9a07a'] },
  { name: 'SKATES', at: [1.3322, 103.8478], where: 'Toa Payoh', m: [.9, 1.1, 1.05, .6], look: ['#1c1c22', '#5a6a8a', '#3b2a1e', '#e8b48f'] },
  { name: 'VISOR', at: [1.2786, 103.8508], where: 'Shenton Way', m: [1.9, 1.5, 1.4, 1.35], look: ['#f2f2f0', '#1c1c22', '#141012', '#d9a07a'] },
];
const pick = a => a[Math.floor(rand() * a.length)], money = n => '$' + Math.round(n).toLocaleString('en-SG');

export class Trade {
  // o: G, missions, people, traffic, police, hud, sound, panel; api: focus(), addHeat(n, why), save(), armed()
  constructor(o) {
    Object.assign(this, o, { sus: 0, t: 40, hid: {}, busted: false }); const G = this.G; G.trade = this;
    this.dealers = DEALERS.map((d, i) => {
      const p = this.missions.roadSpot(...d.at, null), q = this.people.net.nearest(p.x, p.z, 25) || p, [shirt, pants, hair, skin, long] = d.look;
      const act = this.missions.actor({ shirt, pants, hair, skin, long }, q.x, q.z, Math.atan2(p.z - q.z, p.x - q.x), d.name), k = { ...d, i, x: q.x, z: q.z, act, ph: rand() * 6, hot: null };
      G.spots.push({ x: q.x, z: q.z, r: 6, label: `Deal with ${d.name[0] + d.name.slice(1).toLowerCase()}`, when: () => G.heat === 0, act: () => this.deal(k) }); G.places.push({ x: q.x, z: q.z, l: 'T', c: '#b6f36a', quiet: true, n: `${d.name[0] + d.name.slice(1).toLowerCase()} (trade), ${d.where}` }); return k;
    });
  }
  sum(o) { return KINDS.reduce((s, g) => s + (o[g] || 0), 0); }
  price(d, g) { const slow = 1 + .22 * Math.sin(this.G.t / 70 + d.ph + KINDS.indexOf(g) * 1.9), tip = d.hot && d.hot.g === g ? d.hot.k : 1; return Math.max(1, Math.round(GOODS[g].p * d.m[KINDS.indexOf(g)] * slow * tip)); }
  street(g) { return this.dealers.reduce((s, d) => s + GOODS[g].p * d.m[KINDS.indexOf(g)], 0) / this.dealers.length; }
  list(o) { return KINDS.filter(g => o[g]).map(g => `${o[g]} ${GOODS[g].name.toLowerCase()}`).join(', '); }

  deal(d) {
    const G = this.G, S = G.stash; this.met = true;
    this.panel.show(() => ({ title: d.name, sub: `${d.where} · you have ${money(G.cash)} and ${this.sum(S)}/${CAP} in your bag`,
      foot: 'Prices differ from dealer to dealer and keep moving. A patrol car nearby may search you. On a food delivery you can hide goods in the food.',
      rows: KINDS.map(g => {
        const buy = this.price(d, g), sell = Math.max(1, Math.round(buy * .88)), have = S[g] || 0, usual = this.street(g), n = Math.min(5, CAP - this.sum(S)), B = k => ({ t: `Buy ${k}`, off: G.cash < buy * k || this.sum(S) + k > CAP, on: () => { G.cash -= buy * k; S[g] = (S[g] || 0) + k; this.after(d); } });
        return { t: `${GOODS[g].name}${have ? ` · you have ${have}` : ''}`, s: `${money(buy)} each, buys at ${money(sell)}${buy < usual * .75 ? ' · cheap here' : buy > usual * 1.25 ? ' · pays well here' : ''}`,
          b: [B(1), ...(n > 1 ? [B(5)] : []), { t: 'Sell all', off: !have, on: () => { G.cash += sell * have; S[g] = 0; this.sound.cash(); this.after(d); } }] };
      }) }));
  }
  after() { this.api.save(); if (rand() < .035) { this.panel.close(); this.api.addHeat(2, 'It was a sting!'); } } // now and then the dealer is an undercover officer's friend
  // a food delivery is starting: hide some of it in the food?
  offer(dish) {
    const S = this.G.stash, H = this.hid = {}; if (!this.sum(S)) return;
    const move = (g, n) => { const k = Math.max(-(H[g] || 0), Math.min(n, S[g] || 0, BOX - this.sum(H))); H[g] = (H[g] || 0) + k; S[g] -= k; };
    this.panel.show(() => ({ title: 'HIDE IT IN THE FOOD?', sub: `The ${dish} box has room for ${BOX}. Hidden: ${this.list(H) || 'nothing'}.`,
      foot: `Drive like a normal rider near the police and they won't look: stay under 70 km/h and don't hit anything. This customer pays ${Math.round((EXTRA - 1) * 100)}% over the street price for what's inside.`,
      rows: KINDS.filter(g => (S[g] || 0) + (H[g] || 0) > 0).map(g => ({ t: GOODS[g].name, s: `${S[g] || 0} in your bag, ${H[g] || 0} in the food · worth ${money(this.street(g) * EXTRA)} each`, b: [{ t: 'Hide 1', off: !S[g] || this.sum(H) >= BOX, on: () => move(g, 1) }, { t: 'Hide 5', off: (S[g] || 0) < 2 || this.sum(H) >= BOX - 1, on: () => move(g, 5) }, { t: 'Take out', off: !H[g], on: () => move(g, -99) }] })) }));
    this.panel.after = () => { if (this.sum(H)) this.hud.feed(`${this.list(H)} hidden in the ${dish}. Drive nicely near the police.`); };
  }
  delivered() { const n = this.sum(this.hid); if (!n) return 0; const pay = Math.round(KINDS.reduce((s, g) => s + (this.hid[g] || 0) * this.street(g) * EXTRA, 0)); this.hid = {}; return pay; } // the special order's money
  back() { for (const g of KINDS) if (this.hid[g]) this.G.stash[g] = (this.G.stash[g] || 0) + this.hid[g]; this.hid = {}; } // the food's off: take it out again
  seized() { const n = this.sum(this.G.stash) + this.sum(this.hid); this.G.stash = {}; this.hid = {}; this.sus = 0; return n; }

  bump(v) { if (v > 5 && this.near < 45 && this.G.heat === 0 && this.sum(this.G.stash) + this.sum(this.hid)) this.sus += .4; }
  update(dt) {
    const G = this.G, f = this.api.focus(), open = this.sum(G.stash), hid = this.sum(this.hid);
    // tips: somewhere a price jumps or drops for a while
    if ((this.t -= dt) <= 0) {
      this.t = 110 + rand() * 80; for (const d of this.dealers) d.hot = null;
      if (this.met) { const d = pick(this.dealers), g = pick(KINDS), up = rand() < .6; d.hot = { g, k: up ? 2.1 : .45 }; this.hud.feed(`Tip: ${d.name[0] + d.name.slice(1).toLowerCase()} in ${d.where} ${up ? 'is paying double for' : 'is selling cheap'} ${GOODS[g].name.toLowerCase()}.`); }
    }
    // a patrol car close by gets suspicious of a bag, or of a rider who drives badly
    this.near = 1e9; if (open + hid && G.heat === 0) for (const c of this.traffic.list.filter(t => t.police).concat(this.police.list)) this.near = Math.min(this.near, Math.hypot(c.car.x - f.x, c.car.z - f.z));
    if (this.near < 45) { const fast = f.speed > 70 / 3.6; this.sus += dt * (1.15 - this.near / 55) * ((open ? .13 : 0) + (fast ? .38 : open ? 0 : -.05) + (G.foot && this.api.armed() ? .3 : 0)); }
    else this.sus -= dt * .12;
    this.sus = Math.max(0, open + hid ? this.sus : 0);
    if (this.sus >= 1 && !G.busy && G.heat === 0) this.search(open, hid);
    const el = this.el = this.el || document.getElementById('sus'), on = this.sus > .02 && G.heat === 0; if (el.hidden === on) el.hidden = !on; if (on) el.firstElementChild.style.width = Math.min(100, this.sus * 100) + '%';
  }
  search(open, hid) {
    this.sus = 0;
    if (!open && rand() < .35) { this.sus = .4; this.hud.feed('The officer opens the food box, sniffs, and waves you on. Slow down!'); return; }
    this.api.addHeat(open + hid > 15 ? 4 : 3, `Police check: they found the ${this.list(open ? this.G.stash : this.hid).replace(/\d+ /g, '')}.`);
  }
}
