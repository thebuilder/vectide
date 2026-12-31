import { expect, test } from './game';

test('recorded sounds keep their balance and stay under the music', async ({ page }) => {
  await page.goto('/');
  const audio = await page.evaluate(async () => {
    const paths = ['engine-audio', 'sound-effects', 'samples'].map((n) => `/src/game/${n}.ts`);
    const [{ EngineAudio }, { SoundEffects }, { SampleBank, SAMPLES }] = await Promise.all(
      paths.map((path) => import(path)),
    );
    const bank = new SampleBank();
    await bank.load(new OfflineAudioContext(1, 48000, 48000));
    const rms = (samples: Float32Array) =>
      Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
    const render = async (seconds: number, play: (context: OfflineAudioContext) => void) => {
      const context = new OfflineAudioContext(1, 48000 * seconds, 48000);
      play(context);
      return (await context.startRendering()).getChannelData(0);
    };
    const motor = async (recorded: boolean, throttle = 1, contact = 1, boost = 0) =>
      rms(
        (
          await render(3, (context) => {
            const { noise } = new SoundEffects(context, context.destination);
            const engine = new EngineAudio(context, context.destination, noise);
            if (recorded) {
              engine.useMotor(bank.get('engine'));
              engine.useWash(bank.get('wash'));
            }
            engine.update(25, throttle, true, contact, boost);
          })
        ).slice(48000),
      );
    const cue = async (play: (effects: any) => void) => {
      const samples = await render(5, (context) =>
        play(new SoundEffects(context, context.destination, bank)),
      );
      return {
        peak: samples.reduce((peak, v) => Math.max(peak, Math.abs(v)), 0),
        tail: rms(samples.slice(48000 * 4.8)),
      };
    };
    const cues: Record<string, { peak: number; tail: number }> = {};
    for (let item = 1; item <= 6; item++) cues[`item ${item}`] = await cue((e) => e.useItem(item));
    cues.landing = await cue((e) => e.landing(1));
    cues.softLanding = await cue((e) => e.landing(0.3));
    cues.knock = await cue((e) => e.knock(1));
    for (const press of ['pick', 'confirm', 'back', 'start'])
      cues[press] = await cue((e) => e.press(press));
    for (const name of SAMPLES.filter((name: string) => name.startsWith('call-')))
      cues[name] = await cue((e) => e.announce(name.slice(5)));
    return {
      loaded: bank.size,
      total: SAMPLES.length,
      synth: await motor(false),
      cruise: await motor(true),
      coasting: await motor(true, 0),
      airborne: await motor(true, 1, 0),
      boost: await motor(true, 1, 1, 1),
      cues,
    };
  });
  expect(audio.loaded).toBe(audio.total);
  // The old buzz measured 0.077. The motor must stay a bed under the music.
  expect(audio.cruise).toBeLessThan(0.077 * 0.25);
  expect(audio.cruise).toBeGreaterThan(audio.synth * 0.6);
  expect(audio.coasting).toBeLessThan(audio.cruise);
  expect(audio.airborne).toBeLessThan(audio.cruise);
  expect(audio.boost).toBeGreaterThan(audio.cruise * 1.1);
  for (const cue of Object.values(audio.cues)) {
    expect(cue.peak).toBeGreaterThan(0.03);
    expect(cue.peak).toBeLessThan(0.6);
    expect(cue.tail).toBeLessThan(0.0005);
  }
  expect(audio.cues.softLanding.peak).toBeLessThan(audio.cues.landing.peak * 0.6);
});
