import type { Racer } from './physics';
import { landingStrength } from './rider-load';

/** A short positional kick for blasts and hard hits. The horizon stays level. */
export class CameraShake {
  private strength = 0;
  private time = 0;
  readonly offset = { x: 0, y: 0 };
  hit(strength: number) {
    this.strength = Math.min(1, Math.max(this.strength, strength));
  }
  update(dt: number, reducedMotion: boolean) {
    this.strength = reducedMotion ? 0 : this.strength * Math.exp(-dt * 6.5);
    this.time += dt;
    const reach = this.strength ** 2 * 0.42;
    this.offset.x = Math.sin(this.time * 71) * reach;
    this.offset.y = Math.sin(this.time * 57 + 1.3) * reach * 0.8;
    return this.offset;
  }
  clear() {
    this.strength = 0;
  }
}

/** Small contact compression and a settled three-quarter finish view. No horizon roll. */
export class RideCamera {
  private wet = 1;
  private vy = 0;
  private compression = 0;
  private flight = 0;
  private finishTime = 0;
  update(dt: number, rider: Racer, finished: boolean, reducedMotion: boolean) {
    const landing = landingStrength(rider, this.wet, this.vy);
    this.compression = reducedMotion
      ? 0
      : Math.max(landing * 0.19, this.compression * Math.exp(-dt * 9));
    this.wet = rider.wet;
    this.vy = rider.vy;
    this.finishTime = finished ? this.finishTime + dt : 0;
    const t = reducedMotion ? 0 : Math.min(this.finishTime / 1.6, 1),
      finish = t * t * (3 - 2 * t);
    // Widen the lens at speed and dolly in by the inverse factor.
    // The rider keeps the same projected size as the water rushes past.
    const speed = Math.hypot(rider.vx, rider.vz);
    const spread = reducedMotion ? 1 : 1 + Math.min(speed / 110, 0.34) * (1 - finish);
    // Let small chops pass. Rise behind longer jumps to see the landing,
    // then ease back into the chase view through the splash.
    const air = Math.max(0, Math.min(1, (rider.body.airtime - 0.16) / 0.55));
    this.flight = reducedMotion ? 0 : this.flight + (air - this.flight) * (1 - Math.exp(-dt * 6));
    return {
      yawOffset: finish * 0.4,
      distance: 7.2 / spread + finish * 2.2 + this.flight * 0.85,
      height:
        2.9 / spread + finish * 0.35 + this.flight * 1.45 - (reducedMotion ? 0 : this.compression),
      fov: reducedMotion
        ? 58
        : (360 / Math.PI) * Math.atan(Math.tan((29 * Math.PI) / 180) * spread) - finish * 3,
    };
  }
  clear() {
    this.wet = 1;
    this.vy = 0;
    this.compression = 0;
    this.flight = 0;
    this.finishTime = 0;
  }
}
