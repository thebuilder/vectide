import { expect, test } from './game';

// The unit tests ride whole races on every course. This is about what only a browser can show.
for (const [index, id] of ['palms', 'harbor', 'storm', 'spillway', 'floes', 'estuary'].entries())
  test(`${id} opens from the menu and draws without errors`, async ({ page, game }) => {
    await game.start({ course: index });
    await game.autopilot();
    await game.run(4);
    // A shader that does not compile reports it to the console, and that fails the test.
    await page.screenshot({ path: `artifacts/course-${id}.png` });
    const drawn = await page.evaluate(() => {
      const e = (window as any).__testEngine;
      return {
        id: e.track.id,
        racers: e.racers.length,
        triangles: e.renderer.info.render.triangles,
        wake: e.wake.activeSegments,
        speed: Math.hypot(e.player.vx, e.player.vz),
      };
    });
    expect(drawn).toMatchObject({ id, racers: 6 });
    expect(drawn.triangles).toBeGreaterThan(10_000);
    expect(drawn.wake).toBeGreaterThan(0);
    expect(drawn.speed).toBeGreaterThan(10);
  });
