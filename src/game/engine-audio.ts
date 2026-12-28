import { SampleLoop } from './samples';

/** Match the recordings, mastered at 0.1 RMS, to the levels the synth used. */
const MOTOR_LEVEL = 5.5;
const WASH_LEVEL = 1.8;
const THRUST_LEVEL = 0.55;

/** A subdued motor bed under the hull's water rush. Recorded loops replace the synth as they load. */
export class EngineAudio {
  private motor: OscillatorNode;
  private motorGain: GainNode;
  private water: AudioBufferSourceNode;
  private waterFilter: BiquadFilterNode;
  private waterGain: GainNode;
  private motorLoop?: SampleLoop;
  private washLoop?: SampleLoop;
  private thrustLoop?: SampleLoop;
  constructor(
    private context: BaseAudioContext,
    private destination: AudioNode,
    noise: AudioBuffer,
  ) {
    this.motor = context.createOscillator();
    this.motor.type = 'triangle';
    this.motorGain = context.createGain();
    this.motorGain.gain.value = 0;
    this.motor.connect(this.motorGain).connect(destination);
    this.motor.start();
    this.water = context.createBufferSource();
    this.water.buffer = noise;
    this.water.loop = true;
    this.waterFilter = context.createBiquadFilter();
    this.waterFilter.type = 'lowpass';
    this.waterFilter.Q.value = 0.5;
    this.waterGain = context.createGain();
    this.waterGain.gain.value = 0;
    this.water.connect(this.waterFilter).connect(this.waterGain).connect(destination);
    this.water.start();
  }
  useMotor(buffer: AudioBuffer) {
    this.motorLoop ??= new SampleLoop(this.context, this.destination, buffer);
  }
  useWash(buffer: AudioBuffer) {
    this.washLoop ??= new SampleLoop(this.context, this.destination, buffer);
  }
  useThrust(buffer: AudioBuffer) {
    this.thrustLoop ??= new SampleLoop(this.context, this.destination, buffer);
  }
  update(
    speed: number,
    throttle: number,
    active: boolean,
    contact: number,
    boost: number,
    thrust = 0,
  ) {
    const t = this.context.currentTime;
    const pace = Math.min(Math.max(speed, 0) / 30, 1);
    const load = Math.max(0, Math.min(1, throttle));
    const wet = Math.max(0, Math.min(1, contact));
    const surge = Math.max(0, Math.min(1, boost));
    const push = active ? Math.max(0, Math.min(1, thrust)) : 0;
    // An unloaded pump lets the motor race, so the pitch climbs when the hull leaves the water.
    this.motor.frequency.setTargetAtTime(
      38 + pace * 58 + load * 12 + (1 - wet) * load * 14,
      t,
      0.18,
    );
    // A boost belongs to the jet. The motor steps back for it instead of revving along.
    const motor = active ? (0.003 + load * 0.012 + pace * 0.007) * (push ? 0.4 : 1) : 0;
    this.motorGain.gain.setTargetAtTime(this.motorLoop ? 0 : motor, t, 0.16);
    this.motorLoop?.set(
      motor * MOTOR_LEVEL,
      0.62 + pace * 0.42 + load * 0.14 + (1 - wet) * load * 0.24,
      500 + load * 1500 + pace * 1100,
    );
    const rush = active ? wet * (pace * 0.035 + load * 0.012 + surge * 0.065) : 0;
    this.waterFilter.frequency.setTargetAtTime(350 + pace * 950 + surge * 650, t, 0.18);
    this.waterGain.gain.setTargetAtTime(this.washLoop ? 0 : rush, t, 0.12);
    this.washLoop?.set(rush * WASH_LEVEL, 0.8 + pace * 0.3 + surge * 0.1, 700 + pace * 3800);
    // The jet roars for exactly as long as the boost pushes, and dies away when it runs out.
    this.thrustLoop?.set(
      push ? THRUST_LEVEL * (0.6 + 0.4 * push) : 0,
      push ? 0.94 + push * 0.16 : 0.7,
      push ? 5500 + push * 4500 : 900,
      push ? 0.1 : 0.16,
    );
  }
}
