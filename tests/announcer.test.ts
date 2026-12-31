import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { SAMPLES } from '../src/game/samples';
import { TRACKS } from '../src/game/tracks';

it('has a recording of the announcer for every course', () => {
  for (const { id } of TRACKS) {
    expect(SAMPLES).toContain(`call-${id}`);
    expect(existsSync(`public/sounds/call-${id}.mp3`), id).toBe(true);
  }
});
