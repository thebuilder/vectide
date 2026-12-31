/** Recorded sounds. Each cue keeps its synthesized version until its file has decoded. */
export const SAMPLES = [
  'engine',
  'wash',
  'storm',
  'blast',
  'landing',
  'torpedo',
  'mine',
  'boost',
  'wave',
  'knock',
  'dolphin',
  'surface',
  'thrust',
  'thunder',
  'calving',
  // The announcer, one recording for each course.
  'call-palms',
  'call-harbor',
  'call-storm',
  'call-spillway',
  'call-floes',
  'call-estuary',
] as const;
export type SampleName = (typeof SAMPLES)[number];

/** The loop files repeat this much audio at each end, which hides the padding MP3 decoders add. */
const LOOP_MARGIN = 0.15;

export class SampleBank {
  private buffers = new Map<SampleName, AudioBuffer>();
  get size() {
    return this.buffers.size;
  }
  get(name: SampleName) {
    return this.buffers.get(name);
  }
  async load(context: BaseAudioContext, onReady: (name: SampleName) => void = () => {}) {
    await Promise.all(
      SAMPLES.map(async (name) => {
        try {
          const response = await fetch(`/sounds/${name}.mp3`);
          if (!response.ok) return;
          this.buffers.set(name, await context.decodeAudioData(await response.arrayBuffer()));
          onReady(name);
        } catch {
          // The synthesized cue stays in use when a file is missing or cannot be decoded.
        }
      }),
    );
  }
}

/** A looping recording with smoothed level, pitch and brightness. */
export class SampleLoop {
  private source: AudioBufferSourceNode;
  private filter: BiquadFilterNode;
  private gain: GainNode;
  constructor(
    private context: BaseAudioContext,
    destination: AudioNode,
    buffer: AudioBuffer,
  ) {
    this.source = context.createBufferSource();
    this.source.buffer = buffer;
    this.source.loop = true;
    this.source.loopStart = LOOP_MARGIN;
    this.source.loopEnd = buffer.duration - LOOP_MARGIN;
    this.filter = context.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = 0.5;
    this.filter.frequency.value = 9000;
    this.gain = context.createGain();
    this.gain.gain.value = 0;
    this.source.connect(this.filter).connect(this.gain).connect(destination);
    this.source.start(0, LOOP_MARGIN);
  }
  set(level: number, rate = 1, brightness = 9000, ease = 0.14) {
    const t = this.context.currentTime;
    this.gain.gain.setTargetAtTime(level, t, ease);
    this.source.playbackRate.setTargetAtTime(rate, t, 0.16);
    this.filter.frequency.setTargetAtTime(brightness, t, 0.16);
  }
}
