/**
 * Rides the ghosts of the time trial again, after a change to the physics or a course.
 *
 *   pnpm ghosts          every course
 *   pnpm ghosts storm    only this one
 *
 * Simulated riders try many ways to take a lap. The best one becomes the expert ghost, and the
 * other two are the laps nearest to 5 and 12 percent slower.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url)),
  out = join(root, 'public/ghosts'),
  TRIES = Number(process.env.TRIES ?? 96),
  PACE = { easy: 1.12, fast: 1.05, expert: 1 };
const server = await createServer({
  root,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
const { TRACKS } = await server.ssrLoadModule('/src/game/tracks.ts');
const wanted = process.argv.slice(2);

if (wanted.length === 1) await record(TRACKS.find((t) => t.id === wanted[0]));
else {
  const queue = TRACKS.map((t) => t.id).filter((id) => !wanted.length || wanted.includes(id));
  const worker = async () => {
    for (let id; (id = queue.shift());)
      await new Promise((done, fail) =>
        spawn(process.execPath, [fileURLToPath(import.meta.url), id], { stdio: 'inherit' }).on(
          'exit',
          (code) => (code ? fail(new Error(`${id} failed`)) : done()),
        ),
      );
  };
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, worker));
}
await server.close();

async function record(track) {
  const { rideLap } = await server.ssrLoadModule('/scripts/ghost-rider.ts');
  const { courseStyle } = await server.ssrLoadModule('/src/game/course-style.ts');
  // The same tries every time, so the files only change when the game does.
  let seed = 11;
  const random = (from, to) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return from + ((to - from) * seed) / 4294967296;
  };
  const laps = [];
  for (let i = 0; i < TRIES; i++) {
    const relaxed = i % 4 === 0;
    const style = {
      difficulty: relaxed ? 'easy' : 'expert',
      effort: relaxed ? random(0.3, 1) : random(0, 1),
      throttle: 1,
      start: relaxed ? 0 : 1,
      drift: relaxed ? 9 : random(0.5, 1.8),
      release: random(0.1, 0.9),
      daring: relaxed ? 9 : random(0.05, 0.4),
      lane: i % 2,
    };
    const ride = rideLap(track, style);
    if (ride) laps.push({ ...ride, style });
  }
  laps.sort((a, b) => a.lap - b.lap);
  const best = laps[0].lap,
    near = (pace) =>
      laps.reduce((a, b) =>
        Math.abs(b.lap - best * pace) < Math.abs(a.lap - best * pace) ? b : a,
      );
  const picked = Object.fromEntries(Object.entries(PACE).map(([name, pace]) => [name, near(pace)]));
  mkdirSync(out, { recursive: true });
  writeFileSync(
    join(out, `${track.id}.json`),
    JSON.stringify({
      course: courseStyle(track.id).records,
      ...Object.fromEntries(Object.entries(picked).map(([name, { ghost }]) => [name, ghost])),
    }),
  );
  console.log(
    track.id.padEnd(9),
    `${laps.length} of ${TRIES} clean |`,
    Object.entries(picked)
      .map(([name, { lap }]) => `${name} ${lap.toFixed(2)}`)
      .join(', '),
    process.env.VERBOSE ? JSON.stringify(picked.expert.style) : '',
  );
}
