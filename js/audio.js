'use strict';
// The 2D game's sounds: js/sounds.js, shared with the 3D game, plus the names this game calls them by. Started from the Play click.
const Sfx = {
  kit: new CitySound(),
  start() { this.kit.start(); },
  toggle() { this.kit.mute(!this.kit.muted); return this.kit.muted; },
  // once a frame; siren: 0 to 1, louder when they are closer
  set(car, siren, rain, still, dt) {
    const k = this.kit; k.pause(still); if (still) return;
    k.rain(rain ? 1 : 0); k.siren(siren, dt);
    if (car) k.drive(true, car.rpm || 0, Math.max(0, car.throttle), car.speed / PX, car.speed > 40 ? (Math.abs(car.slip || 0) - 2.5) / 8 : 0); else k.drive(false, 0, 0, 0, 0);
  },
  tone(f, dur, type, vol = .1, slide = 0, delay = 0) { this.kit.tone(f, dur, Math.min(vol, .1) * .8, delay, slide); },
  thud(vol = .3) { this.kit.hit(vol * 40); },
  cash() { this.kit.cash(); },
  fine() { this.kit.tone(440, .22, .06, 0, .7); },
  horn() { this.kit.horn(true); setTimeout(() => this.kit.horn(false), 280); },
  fail() { this.kit.tone(294, .3, .07, 0, .8); this.kit.tone(220, .45, .07, .26, .75); }
};
CitySound.prepare();
