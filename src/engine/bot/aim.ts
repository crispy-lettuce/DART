import { type Dart, BULL, SCORING_DARTS, double, isDouble, score, single, treble } from '../core/dart';
import { bestCheckout, minDartsToFinish } from '../x01/checkout';
import { type FinishRule, type StartRule, lowestLeave, maxFinish } from '../x01/rules';

const T20 = treble(20);
const D20 = double(20);

/** Doubles a player would rather be left on, best first (as the checkout chart ranks them). */
const LEAVE_RANK = [16, 20, 8, 12, 10, 18, 4, 6, 14, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];

const routeCache = new Map<string, Dart | null>();
function firstOfRoute(left: number, dartsLeft: number, rule: FinishRule): Dart | null {
  const key = `${left}|${dartsLeft}|${rule}`;
  const hit = routeCache.get(key);
  if (hit !== undefined) return hit;
  const route = bestCheckout(left, dartsLeft, rule);
  const first = route?.[0] ?? null;
  routeCache.set(key, first);
  return first;
}

/** How far a score is from being finished: the darts a finish needs, or more than that if it can't be done in a visit. */
function distance(left: number, rule: FinishRule): number {
  const n = minDartsToFinish(left, rule);
  if (n !== null) return n;
  return 3 + Math.ceil(Math.max(0, left - maxFinish(rule)) / 60) + (left > maxFinish(rule) ? 0 : 1);
}

/** Candidate darts for scoring and set-up: trebles and singles of the high numbers, and the bull. */
const CANDIDATES: readonly Dart[] = SCORING_DARTS.filter((d) => d.multiplier === 3 || d.multiplier === 1);

/** How good a score is to leave, for a tie: an even double leave on a favourite double beats the rest. */
function leaveRank(left: number): number {
  if (left >= 2 && left <= 40 && left % 2 === 0) {
    const i = LEAVE_RANK.indexOf(left / 2);
    return i < 0 ? 20 : i;
  }
  return left === 50 ? 21 : 30;
}

/**
 * What a sensible player throws at: the checkout route's first dart when the score can be
 * finished with the darts left; otherwise the treble 20 while far from a finish, and then the dart
 * that leaves the shortest finish (a favourite double on a tie), never one that busts.
 * Before a Double or Master in player has opened, the double 20 (or treble 20 for Master in).
 */
export function chooseAim(input: {
  readonly left: number;
  readonly dartsLeft: number;
  readonly opened: boolean;
  readonly startRule: StartRule;
  readonly finishRule: FinishRule;
}): Dart {
  const { left, dartsLeft, opened, startRule, finishRule } = input;
  if (!opened) return startRule === 'master' ? T20 : D20;
  const route = firstOfRoute(left, dartsLeft, finishRule);
  if (route) return route;
  if (left > maxFinish(finishRule) + 60) return T20;
  const low = lowestLeave(finishRule);
  let best: Dart = T20;
  let bestKey: [number, number, number] | null = null;
  for (const d of CANDIDATES) {
    const after = left - score(d);
    if (after < low) continue;
    const key: [number, number, number] = [distance(after, finishRule), leaveRank(after), -score(d)];
    if (
      bestKey === null ||
      key[0] < bestKey[0] ||
      (key[0] === bestKey[0] && (key[1] < bestKey[1] || (key[1] === bestKey[1] && key[2] < bestKey[2])))
    ) {
      best = d;
      bestKey = key;
    }
  }
  return bestKey === null ? single(1) : best;
}

/** Is throwing at this dart an attempt at a double (so a custom bot's checkout percentage applies)? */
export const isDoubleAim = (d: Dart): boolean => isDouble(d) || (d.segment === BULL && d.multiplier === 2);
