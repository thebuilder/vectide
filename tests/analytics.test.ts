import { expect, it } from 'vitest';
import { withoutRoomCode } from '../src/analytics';

it('reports an invitation without its room code', () => {
  const event = {
    name: 'pageview',
    url: 'https://vectide.thebuilder.dk/?join=ABCD2345&utm_source=x',
  };
  expect(withoutRoomCode(event).url).toBe('https://vectide.thebuilder.dk/?utm_source=x');
  const plain = { name: 'pageview', url: 'https://vectide.thebuilder.dk/' };
  expect(withoutRoomCode(plain)).toBe(plain);
});
