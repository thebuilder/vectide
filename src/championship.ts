/** Points by finishing position. A win is worth two more than second, so one bad race can be made up. */
export const POINTS = [10, 8, 6, 4, 2, 1];

export interface Standing {
  id: number;
  name: string;
  points: number;
}

/** Points over a set of races. A race only counts once the next one starts or the standings show. */
export class Championship {
  round = 0;
  private totals = new Map<number, Standing>();
  /** Finishing order of the last race counted, which settles a tie on points. */
  private last: number[] = [];
  constructor(readonly rounds: number) {}

  get final() {
    return this.round === this.rounds - 1;
  }
  total(id: number) {
    return this.totals.get(id)?.points ?? 0;
  }
  /** Adds the points of a race, given its riders in finishing order. */
  count(order: readonly { id: number; name: string }[]) {
    order.forEach(({ id, name }, i) =>
      this.totals.set(id, { id, name, points: this.total(id) + (POINTS[i] ?? 0) }),
    );
    this.last = order.map((r) => r.id);
    this.round++;
  }
  standings(): Standing[] {
    return [...this.totals.values()].sort(
      (a, b) => b.points - a.points || this.last.indexOf(a.id) - this.last.indexOf(b.id),
    );
  }
}
