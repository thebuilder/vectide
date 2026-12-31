import { courseStyle } from './course-style';
import { TRACKS } from './tracks';
import { EngineAudio } from './engine-audio';
import { SoundEffects, type Press } from './sound-effects';
import { SampleBank, SampleLoop } from './samples';
import { MusicSpectrum } from './spectrum';
const TITLE_SONG = { name: 'Before the First Credit', url: '/music/before-the-first-credit.mp3' };
const FREE_RIDE_SONG = { name: 'Horizon Lane', url: '/music/horizon-lane.mp3' };
const COURSE_SONGS = TRACKS.map((track) => courseStyle(track.id).song);
/** Above hearing, so the filter changes nothing out of the water. */
const OPEN_AIR = 20000;
export class RaceAudio {
  private context?: AudioContext;
  private engine?: EngineAudio;
  private effects?: SoundEffects;
  private samples = new SampleBank();
  private weather?: SampleLoop;
  private soundsGain?: GainNode;
  private musicGain?: GainNode;
  private levels = { sounds: 1, music: 0.6 };
  enabled = false;
  private silenced = false;
  readonly spectrum = new MusicSpectrum();
  readonly music = new Audio();
  private analyser?: AnalyserNode;
  /** Everything passes through here, so the sea can close over the whole mix. */
  private ears?: BiquadFilterNode;
  private bins = new Uint8Array(1024);
  private signal = new Uint8Array(2048);
  private suspended = false;
  private starting?: Promise<void>;
  private song = 0;
  private scene: 'title' | 'freeride' | 'race' = 'title';
  error = '';
  constructor() {
    try {
      this.silenced = localStorage.getItem('vectide:muted') === 'true';
      const saved = JSON.parse(localStorage.getItem('vectide:volume') ?? '{}');
      for (const channel of ['sounds', 'music'] as const) {
        if (typeof saved?.[channel] === 'number' && Number.isFinite(saved[channel]))
          this.levels[channel] = Math.max(0, Math.min(1, saved[channel]));
      }
    } catch {
      // Volume controls remain available when storage is unavailable.
    }
    this.music.preload = 'none';
    this.music.src = TITLE_SONG.url;
    this.music.loop = true;
    this.music.addEventListener('error', () => {
      this.error = 'Music unavailable';
    });
  }
  get volumes() {
    return { ...this.levels };
  }
  setVolume(channel: 'sounds' | 'music', value: number) {
    if (!Number.isFinite(value)) return;
    this.levels[channel] = Math.max(0, Math.min(1, value));
    this.syncVolumes();
    try {
      localStorage.setItem('vectide:volume', JSON.stringify(this.levels));
    } catch {
      // Keep the selected levels for this visit if they cannot be saved.
    }
  }
  private syncVolumes() {
    if (!this.context) return;
    const active = this.enabled && !this.suspended;
    // A curved slider gives useful quiet levels instead of scaling amplitude linearly.
    this.soundsGain?.gain.setTargetAtTime(
      active ? this.levels.sounds ** 2 : 0,
      this.context.currentTime,
      0.01,
    );
    this.musicGain?.gain.cancelScheduledValues(this.context.currentTime);
    // Reserve mix headroom for foreground cues instead of matching a mastered track at full gain.
    this.musicGain?.gain.setTargetAtTime(
      active ? this.musicLevel : 0,
      this.context.currentTime,
      0.01,
    );
  }
  private get musicLevel() {
    return this.levels.music ** 2 * 0.5;
  }
  selectCourse(index: number) {
    if (this.song === index) return;
    this.song = index;
    if (this.scene !== 'race') return;
    this.music.src = COURSE_SONGS[index].url;
    this.error = '';
    if (this.enabled && !this.suspended) void this.play();
  }
  private get currentSong() {
    return this.scene === 'title'
      ? TITLE_SONG
      : this.scene === 'freeride'
        ? FREE_RIDE_SONG
        : COURSE_SONGS[this.song];
  }
  setScene(scene: 'title' | 'freeride' | 'race') {
    if (this.scene === scene) return;
    this.scene = scene;
    this.music.loop = true;
    this.music.src = this.currentSong.url;
    this.error = '';
    if (this.enabled && !this.suspended) void this.play();
  }
  private remember(silenced: boolean) {
    this.silenced = silenced;
    try {
      localStorage.setItem('vectide:muted', String(silenced));
    } catch {
      // The choice still holds for this visit.
    }
  }
  /** Start playback from a gesture, unless this player turned the sound off. */
  async enter() {
    if (!this.silenced && !this.enabled) await this.start();
  }
  private async play() {
    try {
      await this.music.play();
      this.error = '';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      this.error = 'Tap SOUND to retry';
    }
  }
  mute() {
    this.remember(true);
    this.enabled = false;
    this.music.pause();
    this.syncVolumes();
  }
  get status() {
    return {
      song: this.currentSong.name,
      enabled: this.enabled,
      playing: !this.music.paused,
      time: this.music.currentTime,
      error: this.error,
      bands: { ...this.spectrum.bands },
      beat: this.spectrum.beat,
      beatStrength: this.spectrum.beatStrength,
      volumes: this.volumes,
      samples: this.samples.size,
    };
  }
  transport(paused: boolean, dt: number) {
    if (paused !== this.suspended) {
      this.suspended = paused;
      this.syncVolumes();
      if (paused) this.music.pause();
      else if (this.enabled) void this.play();
    }
    this.analyser?.getByteFrequencyData(this.bins);
    this.analyser?.getByteTimeDomainData(this.signal);
    this.spectrum.update(
      this.bins,
      (this.context?.sampleRate ?? 48000) / 2048,
      dt,
      this.enabled && !this.music.paused && this.levels.music > 0,
      this.signal,
    );
  }
  dispose() {
    this.music.pause();
    this.music.removeAttribute('src');
    this.music.load();
    void this.context?.close();
  }

  async start() {
    this.remember(false);
    if (this.starting) {
      // An earlier attempt may be waiting for a gesture the browser accepts.
      void this.context?.resume();
      return this.starting;
    }
    this.starting = this.initialize();
    try {
      await this.starting;
    } finally {
      this.starting = undefined;
    }
  }
  private async initialize() {
    this.context ??= new AudioContext();
    await this.context.resume();
    if (!this.ears) {
      this.ears = this.context.createBiquadFilter();
      this.ears.type = 'lowpass';
      this.ears.Q.value = 0.4;
      this.ears.frequency.value = OPEN_AIR;
      this.ears.connect(this.context.destination);
    }
    if (!this.soundsGain) {
      this.soundsGain = this.context.createGain();
      this.soundsGain.gain.value = 0;
      this.soundsGain.connect(this.ears);
    }
    if (!this.analyser) {
      this.musicGain = this.context.createGain();
      this.musicGain.gain.value = 0;
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.35;
      this.context
        .createMediaElementSource(this.music)
        .connect(this.musicGain)
        .connect(this.analyser)
        .connect(this.ears);
    }
    if (!this.engine) {
      this.effects = new SoundEffects(this.context, this.soundsGain, this.samples);
      this.engine = new EngineAudio(this.context, this.soundsGain, this.effects.noise);
      const { context, engine, soundsGain } = this;
      void this.samples.load(context, (name) => {
        const buffer = this.samples.get(name)!;
        if (name === 'engine') engine.useMotor(buffer);
        if (name === 'wash') engine.useWash(buffer);
        if (name === 'thrust') engine.useThrust(buffer);
        if (name === 'storm') this.weather = new SampleLoop(context, soundsGain, buffer);
      });
    }
    const waking = !this.enabled;
    this.enabled = true;
    this.suspended = false;
    this.syncVolumes();
    // The press that turned the sound on came too early to be heard, so it is answered here.
    if (waking) this.effects?.press('start');
    await this.play();
  }
  update(speed: number, throttle: number, active: boolean, contact = 1, boost = 0, thrust = 0) {
    const on = this.enabled && !this.suspended && active;
    this.engine?.update(speed, throttle, on, contact, boost, thrust);
  }
  /** Muffles the mix while the rider's head is under water. */
  submerge(under: boolean) {
    if (!this.context || !this.ears || under === this.under) return;
    this.under = under;
    this.ears.frequency.setTargetAtTime(
      under ? 520 : OPEN_AIR,
      this.context.currentTime,
      under ? 0.05 : 0.03,
    );
  }
  private under = false;
  dive() {
    if (this.enabled && !this.suspended) this.effects?.dive();
  }
  leap(strength: number) {
    if (this.enabled && !this.suspended) this.effects?.leap(strength);
  }
  /** Rain and wind, from 0 to 1. */
  ambience(level: number) {
    this.weather?.set(this.enabled && !this.suspended ? level * 0.3 : 0, 1, 9000, 0.6);
  }
  knock(strength: number) {
    if (this.enabled && !this.suspended) this.effects?.knock(strength);
  }
  dolphin(sound: 'dolphin' | 'splash', distance: number) {
    if (this.enabled && !this.suspended) this.effects?.dolphin(sound, distance);
  }
  orca(sound: 'blow' | 'crash', distance: number) {
    if (this.enabled && !this.suspended) this.effects?.orca(sound, distance);
  }
  thunder(distance: number) {
    if (this.enabled && !this.suspended) this.effects?.thunder(distance);
  }
  calving(distance: number) {
    if (this.enabled && !this.suspended) this.effects?.calving(distance);
  }
  explosion(distance = 0) {
    if (this.enabled && !this.suspended) this.effects?.explosion(distance);
  }
  landing(strength: number) {
    if (this.enabled && !this.suspended) this.effects?.landing(strength);
  }
  countdownCue(go = false) {
    if (this.enabled && !this.suspended) this.effects?.countdownCue(go);
  }
  finish() {
    if (this.enabled && !this.suspended) this.effects?.finish();
  }
  tone(frequency: number, duration = 0.14) {
    if (this.enabled && !this.suspended) this.effects?.tone(frequency, duration);
  }
  press(kind: Press) {
    if (this.enabled && !this.suspended) this.effects?.press(kind);
  }
  /** Calls out the course, with the music stepping back while the announcer speaks. */
  announce(course: string) {
    if (!this.enabled || this.suspended) return;
    const seconds = this.effects?.announce(course),
      music = this.musicGain?.gain;
    if (!seconds || !music || !this.context) return;
    const now = this.context.currentTime;
    music.setTargetAtTime(this.musicLevel * 0.45, now, 0.05);
    music.setTargetAtTime(this.musicLevel, now + seconds * 0.8, 0.25);
  }
  pickup() {
    if (this.enabled && !this.suspended) this.effects?.pickup();
  }
  stunt(seconds: number) {
    if (this.enabled && !this.suspended) this.effects?.stunt(seconds);
  }
  threat() {
    if (this.enabled && !this.suspended) this.effects?.threat();
  }
  shieldBreak(distance: number) {
    if (this.enabled && !this.suspended) this.effects?.shieldBreak(distance);
  }
  useItem(item: number) {
    if (this.enabled && !this.suspended) this.effects?.useItem(item);
  }
}
