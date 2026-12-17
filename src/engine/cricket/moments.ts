import type { CricketState } from './game';

/**
 * A notable Cricket visit (docs/CELEBRATIONS.md): nine marks, the most three darts can score.
 * It is also a white horse when the three darts are trebles on three different numbers.
 */
export interface CricketMoment {
  readonly kind: 'nine';
  readonly whiteHorse: boolean;
  /** The targets hit, in order (25 for the bull). */
  readonly targets: readonly number[];
}

export function latestCricketMoment(state: CricketState): CricketMoment | null {
  const v = state.legs.flatMap((l) => l.visits).at(-1);
  if (!v || v.marks < 9) return null;
  const hits = v.darts.filter((d) => d.target !== null && d.marks > 0);
  const targets = hits.map((d) => d.target as number);
  const whiteHorse = hits.length === 3 && hits.every((d) => d.dart.multiplier === 3) && new Set(targets).size === 3;
  return { kind: 'nine', whiteHorse, targets };
}
