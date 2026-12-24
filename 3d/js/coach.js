// Short hints, each shown once, at the moment you need it (instead of a page of keys to learn first).
const el = document.getElementById('coach'), k = s => `<kbd>${s}</kbd>`;
const HINTS = [ // when to show it, what ends it early, the longest it stays (seconds), and the words for keys and for touch
  { id: 'wanted', when: s => s.heat > 0, max: 8, t: ['Police! Get out of sight and stay away until the stars go out.'] },
  { id: 'walk', when: s => s.start && !s.foot && s.speed < 1, done: s => s.foot, max: 25, t: [`${k('F')} to get out. ${k('W')}${k('A')}${k('S')}${k('D')} to walk, ${k('Shift')} to run.`, '<b>GET OUT</b>, then push the left stick to walk.'] },
  { id: 'drive', when: s => !s.foot && !s.start && s.speed < 6, done: s => s.speed > 9, max: 14, t: [`${k('W')} to drive, ${k('S')} to brake, ${k('A')}${k('D')} to steer.`, '<b>GAS</b> to drive. Slide your left thumb to steer.'] },
  { id: 'route', when: s => s.route && !s.foot && s.speed > 6, max: 8, t: [`Follow the purple line. ${k('Tab')} opens the map: click anywhere for directions.`, 'Follow the purple line. Tap the small map to open the big one, then tap anywhere for directions.'] },
  { id: 'drift', when: s => !s.foot && s.speed > 15, done: s => s.hand, max: 8, t: [`Hold ${k('Space')} in a corner to drift.`, 'Hold <b>DRIFT</b> in a corner.'] },
  { id: 'radio', when: s => !s.foot && s.drove > 40, max: 7, t: [`${k('N')} changes the radio. ${k('C')} changes the view.`, '<b>♪</b> changes the radio. <b>CAM</b> changes the view.'] },
  { id: 'jump', when: s => s.foot && s.walked > 5, done: s => s.air, max: 7, t: [`${k('Space')} jumps, and vaults over parked cars. ${k('F')} takes one.`, '<b>JUMP</b> also vaults over parked cars. <b>GET IN</b> takes one.'] },
  { id: 'fire', when: s => s.foot && s.armed, max: 8, t: [`Click to attack, right-click to aim, ${k('Q')}${k('E')} to change weapon.`, '<b>FIRE</b> attacks, <b>AIM</b> aims. Tap the weapon name to change it.'] },
];

export class Coach {
  constructor(G, touch, save) { Object.assign(this, { G, touch, save, on: null, t: 0, gap: 1.5, drove: 0, walked: 0 }); }
  // s: what you're doing now; quiet: something else is on screen
  update(dt, s) {
    if (s.foot) this.walked += s.speed > 1 ? dt : 0; else this.drove += s.speed > 3 ? dt : 0;
    s.drove = this.drove; s.walked = this.walked;
    if (this.on) {
      this.t += dt;
      if (this.t > this.on.max || (this.t > .8 && this.on.done && this.on.done(s))) { this.on = null; this.gap = 2.5; el.hidden = true; }
      else if (s.quiet !== el.hidden) el.hidden = s.quiet;
      return;
    }
    if (s.quiet || (this.gap -= dt) > 0) return;
    const h = HINTS.find(o => !this.G.tips[o.id] && o.when(s));
    if (!h) { this.gap = .5; return; }
    this.on = h; this.t = 0; this.G.tips[h.id] = 1;
    el.innerHTML = h.t[this.touch && h.t[1] ? 1 : 0]; el.hidden = false; this.save();
  }
}
