import { BULL } from '../core/dart';
import type { X01State, X01Visit } from './game';

/**
 * A notable visit, celebrated on screen straight after it is entered (docs/CELEBRATIONS.md).
 * A checkout is not one of these: the leg and match splashes cover it. A bust is, briefly.
 */
export type X01Moment = 'max' | 'bull' | 'matchHigh' | 'threeMisses' | 'bust';

/** The moment for the latest visit of the match, or null. One per visit, in this order. */
export function latestMoment(state: X01State): X01Moment | null {
  const all = state.legs.flatMap((l) => l.visits);
  const last = all.at(-1);
  if (!last) return null;
  return visitMoment(last, all.slice(0, -1), state);
}

/** The moment for `v`, given every visit of the match before it. */
export function visitMoment(v: X01Visit, before: readonly X01Visit[], state: X01State): X01Moment | null {
  if (v.checkout) return null;
  if (v.bust) return 'bust';
  if (v.points === 180) return 'max';
  if (v.darts.some((d) => d.dart.segment === BULL && d.dart.multiplier === 2)) return 'bull';
  if (v.points > 0 && isMatchHigh(v, before, state.participants.length)) return 'matchHigh';
  if (v.points === 0 && isThreeMisses(v, state)) return 'threeMisses';
  return null;
}

/** Beats every earlier visit of the match, once everyone has thrown at least once. */
function isMatchHigh(v: X01Visit, before: readonly X01Visit[], participants: number): boolean {
  const thrown = new Set(before.map((b) => b.participant));
  if (thrown.size < participants) return false;
  return before.every((b) => v.points > b.points);
}

/**
 * Nothing scored with three darts: three misses entered dart by dart (not ones Submit added),
 * or a keypad 0. A keypad 0 before a Double- or Master-in player has opened is left out:
 * it may have hit the board without counting.
 */
function isThreeMisses(v: X01Visit, state: X01State): boolean {
  if (v.entry === 'keypad') {
    const mayBeUnopened = state.settings.startRule !== 'straight' && v.startScore === state.settings.startScore;
    return !mayBeUnopened;
  }
  return v.darts.length === 3 && v.darts.every((d) => d.dart.multiplier === 0 && !d.auto);
}

/** The best visits of the match so far, highest first (earlier first on a tie). */
export function topVisits(state: X01State, n: number): { visit: X01Visit; number: number }[] {
  const counts: number[] = [];
  const all = state.legs
    .flatMap((l) => l.visits)
    .map((visit) => {
      counts[visit.participant] = (counts[visit.participant] ?? 0) + 1;
      return { visit, number: counts[visit.participant] ?? 1 };
    });
  return all
    .filter((x) => !x.visit.bust && x.visit.points > 0)
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => b.visit.points - a.visit.points || a.i - b.i)
    .slice(0, n)
    .map(({ visit, number }) => ({ visit, number }));
}
