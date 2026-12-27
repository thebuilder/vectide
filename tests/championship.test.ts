import { expect, it } from 'vitest';
import { Championship } from '../src/championship';

const riders = (...ids: number[]) => ids.map((id) => ({ id, name: `R${id}` }));
it('adds points over the races and settles ties by the last one', () => {
  const cup = new Championship(3);
  cup.count(riders(1, 2, 3, 4, 5, 0));
  expect(cup.standings().map((s) => s.points)).toEqual([10, 8, 6, 4, 2, 1]);
  expect(cup.final).toBe(false);
  cup.count(riders(2, 1, 3, 4, 5, 0));
  expect(cup.standings().slice(0, 2)).toEqual([
    { id: 2, name: 'R2', points: 18 },
    { id: 1, name: 'R1', points: 18 },
  ]);
  expect(cup.final).toBe(true);
  cup.count(riders(0, 1, 2, 3, 4, 5));
  expect(cup.total(0)).toBe(12);
  expect(cup.standings()[0].id).toBe(1);
  expect(cup.round).toBe(3);
});
