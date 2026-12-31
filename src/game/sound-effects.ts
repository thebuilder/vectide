import type { SampleBank, SampleName } from './samples';

const CUE_GAIN = 2.5;

/** What a button does, as far as the ear is concerned. */
export type Press = 'pick' | 'confirm' | 'back' | 'start';

/** Short cues share the sounds volume bus. Recordings are layered in once they have loaded. */
export class SoundEffects {
  readonly noise: AudioBuffer;
  private explosionNoise?: AudioBuffer;
  private effects = new Set<GainNode>();
  constructor(
    private context: BaseAudioContext,
    private destination: AudioNode,
    private recordings?: SampleBank,
  ) {
    this.noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  /** Menu blips in the square waves of an arcade board: up for yes, down for back, a run for go. */
  press(kind: Press) {
    if (kind === 'start') {
      for (const [i, frequency] of [392, 587.33, 783.99, 1174.66, 1567.98].entries())
        this.note(frequency, frequency, i === 4 ? 0.3 : 0.07, 0.024, i * 0.042, 'square');
      // Weight underneath, so the big button is felt as well as heard.
      this.note(98, 196, 0.3, 0.07, 0, 'triangle');
      return;
    }
    const [first, second] = { pick: [880], confirm: [659.25, 987.77], back: [659.25, 440] }[kind];
    this.note(first, first, 0.05, 0.02, 0, 'square');
    if (second) this.note(second, second, 0.1, 0.02, 0.05, 'square');
  }
  /** The announcer. Returns how long the call lasts. */
  announce(course: string) {
    const name = `call-${course}` as SampleName;
    return this.sample(name, 0.62) ? (this.recordings?.get(name)?.duration ?? 0) : 0;
  }
  finish() {
    for (const [i, frequency] of [523.25, 659.25, 783.99, 1046.5].entries())
      this.note(frequency, frequency, i === 3 ? 0.6 : 0.22, 0.045, i * 0.12, 'triangle');
  }
  pickup() {
    for (const [i, frequency] of [660, 990, 1320].entries())
      this.note(frequency, frequency, 0.18, 0.055, i * 0.055, 'triangle');
  }
  landing(strength: number) {
    if (strength < 0.12) return;
    // Heavier entries sound lower as well as louder.
    if (this.sample('landing', 0.5 * strength ** 0.8, 1.22 - strength * 0.34)) return;
    // A short hull slap under the longer wash of displaced water.
    this.note(112, 42, 0.17, 0.085 * strength);
    this.rush(680, 150, 0.24, 0.28 * strength);
    this.rush(3400, 850, 0.32 + strength * 0.55, 0.14 * strength, 0.095);
  }
  /** The hull goes under: a closing slap and a low gulp as the water shuts over it. */
  dive() {
    if (!this.sample('landing', 0.34, 0.8)) this.rush(1500, 180, 0.4, 0.2);
    this.note(210, 58, 0.42, 0.05);
  }
  /** Bursting back out: a hard splash first, then the water falling off the hull. Louder with more upward speed. */
  leap(strength: number) {
    if (this.sample('surface', 0.3 + 0.28 * strength, 1.1 - strength * 0.14)) return;
    this.note(120, 48, 0.2, 0.07 * strength);
    this.rush(2600, 700, 0.5, 0.2 * strength, 0.008);
  }
  /** Boost paid out by a landed trick. Pitch rises with its length. */
  stunt(seconds: number) {
    if (!this.sample('boost', 0.3, 1.04 + seconds * 0.06))
      this.rush(500, 1500 + seconds * 500, 0.3 + seconds * 0.12, 0.16);
    this.note(392, 392 * (1.25 + seconds * 0.2), 0.2, 0.05, 0.02, 'triangle');
  }
  threat() {
    this.note(1240, 1180, 0.07, 0.05, 0, 'triangle');
  }
  useItem(item: number) {
    switch (item) {
      case 1:
      case 2:
        // Both torpedoes share a launch. The note above it tells the homing one apart.
        if (!this.sample('torpedo', 0.34)) this.rush(450, 1600, 0.28, 0.18);
        this.note(item === 2 ? 740 : 220, 110, 0.22, 0.07);
        break;
      case 3:
        if (this.sample('mine', 0.4)) break;
        this.rush(700, 160, 0.3, 0.14);
        this.note(170, 55, 0.3, 0.09);
        break;
      case 4:
        if (this.sample('boost', 0.36, 1.06)) break;
        this.rush(350, 1900, 0.5, 0.23);
        this.note(120, 340, 0.28, 0.055);
        break;
      case 5:
        if (this.sample('boost', 0.42, 0.9)) break;
        this.rush(220, 1400, 0.65, 0.26);
        this.note(95, 220, 0.4, 0.065);
        break;
      case 6:
        if (this.sample('wave', 0.46)) break;
        this.rush(950, 180, 0.55, 0.22);
        this.note(260, 65, 0.5, 0.08);
        break;
      case 7:
        // Two rising notes a fifth apart, so it reads as protection and not as an attack.
        this.note(330, 660, 0.4, 0.06, 0, 'triangle');
        this.note(495, 990, 0.45, 0.045, 0.05, 'triangle');
        this.rush(1200, 3200, 0.35, 0.06);
        break;
    }
  }
  /** A shield breaking takes the note it started with back down. */
  shieldBreak(distance: number) {
    const near = Math.max(0, 1 - distance / 70) ** 2;
    if (near < 0.02) return;
    this.note(990, 330, 0.3, 0.07 * near, 0, 'triangle');
    this.rush(3600, 500, 0.35, 0.16 * near);
  }
  /** Hull against a dock, a pylon or another craft. */
  knock(strength: number) {
    const level = 0.12 + 0.38 * strength;
    if (this.sample('knock', level, 1.15 - strength * 0.25)) return;
    this.note(150, 60, 0.14, 0.1 * level);
    this.rush(900, 240, 0.12, 0.2 * level);
  }
  /** Dolphins only have recordings, and stay silent without them. */
  dolphin(sound: 'dolphin' | 'splash', distance: number) {
    const near = Math.max(0, 1 - distance / 45) ** 2,
      rate = 0.94 + Math.random() * 0.12;
    // A light body hits the water with the same slap as a hull, only smaller and higher.
    if (sound === 'splash') this.sample('landing', 0.24 * near, 1.45 * rate);
    else this.sample('dolphin', 0.16 * near, rate);
  }
  /** A breath across the water, or seven tons falling back into it. */
  orca(sound: 'blow' | 'crash', distance: number) {
    const near = Math.max(0, 1 - distance / 130) ** 2;
    if (sound === 'blow') this.sample('surface', 0.2 * near, 0.72 + Math.random() * 0.1);
    else this.sample('landing', 0.55 * near, 0.55);
  }
  /** Distance rolls the crack off and leaves the rumble. */
  thunder(distance: number) {
    const near = Math.max(0, 1 - distance / 900);
    this.sample('thunder', 0.12 + 0.34 * near * near, 0.72 + 0.26 * near);
  }
  /** The crack, the groan and the splash are one recording, in step with the falling ice. */
  calving(distance: number) {
    const near = Math.max(0, 1 - distance / 420);
    this.sample('calving', 0.08 + 0.4 * near * near);
  }
  /** Returns false while a recording is unavailable, so the caller can synthesize the cue. */
  private sample(name: SampleName, level: number, rate = 1) {
    const buffer = this.recordings?.get(name);
    if (!buffer) return false;
    if (this.effects.size >= 24 || level < 0.004) return true;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    this.effects.add(gain);
    source.buffer = buffer;
    source.playbackRate.value = rate;
    gain.gain.value = level;
    source.connect(gain).connect(this.destination);
    source.start();
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      this.effects.delete(gain);
    };
    return true;
  }
  private note(
    from: number,
    to: number,
    duration: number,
    volume: number,
    delay = 0,
    type: OscillatorType = 'sine',
  ) {
    if (this.effects.size >= 24) return;
    const t = this.context.currentTime + delay;
    const source = this.context.createOscillator();
    const gain = this.context.createGain();
    this.effects.add(gain);
    source.type = type;
    source.frequency.setValueAtTime(from, t);
    source.frequency.exponentialRampToValueAtTime(to, t + duration);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume * CUE_GAIN, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(gain).connect(this.destination);
    source.start(t);
    source.stop(t + duration);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      this.effects.delete(gain);
    };
  }
  private rush(from: number, to: number, duration: number, volume: number, attack = 0.03) {
    if (this.effects.size >= 24) return;
    const t = this.context.currentTime;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    this.effects.add(gain);
    source.buffer = this.noise;
    filter.type = 'bandpass';
    filter.Q.value = 0.65;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + duration);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume * CUE_GAIN, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(filter).connect(gain).connect(this.destination);
    source.start(t);
    source.stop(t + duration);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
      this.effects.delete(gain);
    };
  }
  explosion(distance = 0) {
    if (distance >= 140 || this.effects.size >= 8) return;
    const near = Math.pow(1 - distance / 140, 2);
    // Distance also dulls the crack, which the lower playback rate stands in for.
    if (this.sample('blast', near * 0.62, 0.86 + near * 0.16)) return;
    const context = this.context,
      t = context.currentTime;
    if (!this.explosionNoise) {
      this.explosionNoise = context.createBuffer(
        1,
        Math.ceil(context.sampleRate * 0.65),
        context.sampleRate,
      );
      const samples = this.explosionNoise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const output = context.createGain();
    output.gain.value = near * 0.65;
    output.connect(this.destination);
    this.effects.add(output);
    const noise = context.createBufferSource(),
      filter = context.createBiquadFilter(),
      splash = context.createGain();
    noise.buffer = this.explosionNoise;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, t);
    filter.frequency.exponentialRampToValueAtTime(220, t + 0.6);
    splash.gain.setValueAtTime(0.001, t);
    splash.gain.exponentialRampToValueAtTime(0.9, t + 0.008);
    splash.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
    noise.connect(filter).connect(splash).connect(output);
    const boom = context.createOscillator(),
      envelope = context.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(135, t);
    boom.frequency.exponentialRampToValueAtTime(38, t + 0.4);
    envelope.gain.setValueAtTime(0.7, t);
    envelope.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    boom.connect(envelope).connect(output);
    noise.start(t);
    boom.start(t);
    boom.stop(t + 0.55);
    noise.onended = () => {
      noise.disconnect();
      filter.disconnect();
      splash.disconnect();
      boom.disconnect();
      envelope.disconnect();
      output.disconnect();
      this.effects.delete(output);
    };
  }
  countdownCue(go = false) {
    if (!go) {
      this.tone(520, 0.16);
      return;
    }
    const t = this.context.currentTime;
    for (const [index, frequency] of [660, 880, 1320].entries()) {
      const oscillator = this.context.createOscillator(),
        gain = this.context.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(frequency, t);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.015 + index * 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      oscillator.connect(gain).connect(this.destination);
      oscillator.start(t);
      oscillator.stop(t + 0.7);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
    }
  }
  tone(frequency: number, duration = 0.14) {
    this.note(frequency, frequency, duration, 0.1);
  }
}
