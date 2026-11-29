import { canFinish } from './checkout';
import { type FinishRule, isBustLeave } from './rules';

/** Totals below 180 that no three darts can make. */
export const IMPOSSIBLE_TOTALS: readonly number[] = Object.freeze([163, 166, 169, 172, 173, 175, 176, 178, 179]);

/** Can three darts (misses allowed) score exactly this? */
export function isPossibleTotal(total: number): boolean {
  return Number.isInteger(total) && total >= 0 && total <= 180 && !IMPOSSIBLE_TOTALS.includes(total);
}

export type KeypadOutcome = 'score' | 'bust' | 'checkout';

/**
 * What a typed visit total means, before any follow-up questions.
 * - `invalid`: not a possible total (rejected).
 * - `askGameShot`: the total equals the score left and that score can be finished, so
 *   the app asks "Game shot?": Yes is a checkout, No is a bust (P2). Under Straight out
 *   there's nothing to ask: it is a checkout.
 * - otherwise the outcome is known.
 */
export type KeypadClass =
  | { readonly kind: 'invalid' }
  | { readonly kind: 'askGameShot' }
  | { readonly kind: 'outcome'; readonly outcome: KeypadOutcome };

export function classifyTotal(left: number, total: number, rule: FinishRule): KeypadClass {
  if (!isPossibleTotal(total)) return { kind: 'invalid' };
  if (total === left) {
    if (!canFinish(left, 3, rule)) return { kind: 'outcome', outcome: 'bust' };
    return rule === 'straight' ? { kind: 'outcome', outcome: 'checkout' } : { kind: 'askGameShot' };
  }
  return { kind: 'outcome', outcome: isBustLeave(left - total, rule) ? 'bust' : 'score' };
}

/** Darts-used answers that make sense for a checkout of this score (the app asks only on a checkout). */
export function dartsUsedOptions(left: number, rule: FinishRule): (1 | 2 | 3)[] {
  return ([1, 2, 3] as const).filter((n) => canFinish(left, n, rule));
}

/**
 * Should the app ask "darts at a double?" for this keypad visit (R1)? Only when the
 * visit could have contained a dart thrown at a one-dart finish: it finished, or it
 * started within reach (170 or less, 180 for Master out) and then busted or ended on a
 * one-dart-finish range (50 or less, 60 for Master out). Never under Straight out, or
 * before a Double/Master-in player has opened.
 */
export function asksDartsAtDouble(
  left: number,
  total: number,
  outcome: KeypadOutcome,
  rule: FinishRule,
  opened: boolean,
): boolean {
  if (rule === 'straight' || !opened) return false;
  if (outcome === 'checkout') return true;
  const reach = rule === 'master' ? 60 : 50;
  if (left > reach + 120) return false;
  return outcome === 'bust' || left - total <= reach;
}
