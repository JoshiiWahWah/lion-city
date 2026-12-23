// The 3D game's sounds: js/sounds.js, shared with the 2D game, plus the names this game calls them by.
import '../../js/sounds.js';
export class Sound extends CitySound {
  constructor() { super(); CitySound.prepare(); }
  // once a frame; near: metres to the closest police car that is after you
  update(car, near, dt, indoors) {
    this.rain(indoors ? .12 : 1); this.siren(near < 260 ? 1 / (1 + (near / 45) ** 2) : 0, dt);
    if (car) this.drive(true, car.rpm || 0, car.throttle, car.speed, car.speed > 3 ? (Math.abs(car.slip || 0) - 1.6) / 6 : 0); else this.drive(false, 0, 0, 0, 0);
  }
  knock(v) { this.hit(v); }
  chime() { this.tone(784, .16, .08); } // a job or chapter starts
  setMuted(m) { this.mute(m); }
}
