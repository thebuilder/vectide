import { angle, clamp, type Racer } from './physics';

/** Where a hand is when it leaves the handlebar, measured from the craft. */
export interface HandAway {
  amount: number;
  x: number;
  y: number;
  z: number;
}
/** What a waiting rider adds to the riding stance. All zero is the plain stance. */
export interface IdlePose {
  /** How far the rider sits up from the crouch. */
  rise: number;
  side: number;
  twist: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  /** Left and right. */
  hands: [HandAway, HandAway];
  /** A blip of the throttle, from 0 to 1. */
  rev: number;
}
export type Gesture = 'shake' | 'visor' | 'pat' | 'neck' | 'rev' | 'wave';

const SECONDS: Record<Gesture, number> = {
  shake: 2.6,
  visor: 2.2,
  pat: 2.4,
  neck: 3.4,
  rev: 1.9,
  wave: 2.5,
};
/** What riders do of their own accord. They only wave at someone. */
const HABITS: Gesture[] = ['shake', 'neck', 'visor', 'pat', 'rev'];
const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
/** Out and back within one gesture. */
const swell = (t: number, edge = 0.22) => smooth(t / edge) * smooth((1 - t) / edge);
/** How far a rider looks around with the head alone, and with the shoulders on top. */
const NECK = 1.15;

/**
 * A rider with nothing to do until the race. They breathe, shift their weight, look around, and now
 * and then loosen a hand or check the craft. Something going on nearby takes their attention.
 */
export class IdleRider {
  /** 0 is the riding stance, 1 is at ease. */
  private ease = 0;
  private clock: number;
  private gesture?: { kind: Gesture; age: number; hand: 0 | 1 };
  private nextGesture: number;
  private nextGlance: number;
  private glance = { yaw: 0, pitch: 0 };
  private look = { yaw: 0, pitch: 0 };
  private last?: Gesture;
  constructor(private random: () => number = Math.random) {
    this.clock = random() * 60;
    this.nextGesture = this.clock + 4 + random() * 6;
    this.nextGlance = this.clock + 1.5 + random() * 3;
  }
  get doing() {
    return this.gesture?.kind;
  }
  start(kind: Gesture) {
    this.gesture = { kind, age: 0, hand: this.random() < 0.5 ? 0 : 1 };
    this.last = kind;
    this.nextGesture = this.clock + SECONDS[kind] + 6 + this.random() * 8;
  }
  /**
   * @param waiting at ease until the race calls for the riding stance
   * @param restless free to take a hand off the bar
   */
  update(
    r: Racer,
    dt: number,
    waiting: boolean,
    restless: boolean,
    attention?: { x: number; y: number; z: number },
  ): IdlePose {
    this.clock += dt;
    this.ease += (Number(waiting) - this.ease) * (1 - Math.exp(-dt * (waiting ? 1.6 : 7)));
    if (!waiting && this.ease < 0.002) this.ease = 0;
    const { clock: t, ease } = this;
    if (t >= this.nextGlance) {
      // Mostly the water ahead, where the race will be.
      const away = this.random() < 0.55;
      this.glance = away
        ? { yaw: (this.random() * 2 - 1) * 1.1, pitch: (this.random() - 0.35) * 0.3 }
        : { yaw: (this.random() * 2 - 1) * 0.12, pitch: 0 };
      this.nextGlance = t + (away ? 1.4 : 2.6) + this.random() * 2.6;
    }
    if (restless && waiting && !this.gesture && t >= this.nextGesture) {
      const choices = HABITS.filter((kind) => kind !== this.last);
      this.start(choices[Math.floor(this.random() * choices.length)]);
    }
    let aim = this.glance;
    if (attention) {
      const dx = attention.x - r.x,
        dz = attention.z - r.z;
      aim = {
        yaw: angle(Math.atan2(dx, dz) - r.yaw),
        pitch: -Math.atan2(attention.y - r.y - 1.6, Math.hypot(dx, dz)),
      };
      // Nobody can turn right round, so the nearer shoulder has to do.
      if (Math.abs(aim.yaw) > 2.6) aim.yaw = Math.sign(this.look.yaw || aim.yaw) * 2.6;
    }
    const turn = 1 - Math.exp(-dt * (attention ? 4.5 : 3.2));
    this.look.yaw += (aim.yaw - this.look.yaw) * turn;
    this.look.pitch += (aim.pitch - this.look.pitch) * turn;

    const breath = Math.sin(t * 1.55),
      weight = Math.sin(t * 0.47) * 0.6 + Math.sin(t * 0.29 + 1.3) * 0.4;
    const pose: IdlePose = {
      rise: 0.13 + breath * 0.016,
      side: weight * 0.055,
      twist: clamp(this.look.yaw * 0.32, -0.55, 0.55),
      headYaw: clamp(this.look.yaw * 0.72, -NECK, NECK),
      headPitch: clamp(this.look.pitch, -0.35, 0.45) - breath * 0.012,
      headRoll: 0,
      hands: [
        { amount: 0, x: -0.52, y: 0.9, z: 0.1 },
        { amount: 0, x: 0.52, y: 0.9, z: 0.1 },
      ],
      rev: 0,
    };
    if (this.gesture) {
      this.gesture.age += dt;
      const { kind, age, hand } = this.gesture,
        at = age / SECONDS[kind],
        k = swell(at),
        out = hand ? 1 : -1,
        free = pose.hands[hand];
      if (at >= 1 || !waiting) this.gesture = undefined;
      if (kind === 'shake')
        Object.assign(free, {
          amount: k,
          x: out * (0.6 + Math.sin(age * 21) * 0.035 * k),
          y: 0.86 + Math.cos(age * 19) * 0.03 * k,
          z: -0.36,
        });
      else if (kind === 'visor') {
        Object.assign(free, {
          amount: k,
          x: out * (0.2 - 0.26 * smooth((at - 0.3) / 0.4)),
          y: 1.98,
          z: 0.04,
        });
        pose.headPitch += 0.12 * k;
      } else if (kind === 'pat') {
        Object.assign(free, {
          amount: k,
          x: out * 0.17,
          y: 0.86 + Math.max(0, Math.sin(age * 9)) * 0.09,
          z: 0.42,
        });
        pose.rise -= 0.2 * k;
        pose.headPitch += 0.35 * k;
        pose.headYaw *= 1 - k;
        pose.twist *= 1 - k;
      } else if (kind === 'neck') {
        pose.headRoll = Math.sin(at * Math.PI * 2) * 0.34 * k;
        pose.headPitch += 0.22 * k * Math.cos(at * Math.PI * 2);
        pose.rise += 0.05 * k;
      } else if (kind === 'wave')
        Object.assign(free, {
          amount: k,
          x: out * (0.56 + Math.sin(age * 8.5) * 0.13),
          y: 2.14,
          z: -0.3,
        });
      else {
        pose.rev = Math.max(swell(at / 0.42, 0.3), 0.8 * swell((at - 0.45) / 0.5, 0.3));
        pose.rise -= 0.16 * k;
      }
    }
    for (const key of ['rise', 'side', 'twist', 'headYaw', 'headPitch', 'headRoll', 'rev'] as const)
      pose[key] *= ease;
    for (const h of pose.hands) h.amount *= ease;
    return pose;
  }
}
