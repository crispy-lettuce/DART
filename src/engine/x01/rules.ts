import { type Dart, isDouble, isTreble, score } from '../core/dart';
import type { MatchFormat } from '../core/match';
import { validateFormat } from '../core/match';

export type StartRule = 'straight' | 'double' | 'master';
export type FinishRule = 'double' | 'master' | 'straight';

export type FirstStarter =
  { readonly kind: 'chosen'; readonly index: number } | { readonly kind: 'random' } | { readonly kind: 'bullUp' };

export interface X01Settings {
  readonly startScore: number;
  readonly startRule: StartRule;
  readonly finishRule: FinishRule;
  readonly format: MatchFormat;
  /** Random and bull-up need a `starter` event before the first dart. */
  readonly firstStarter: FirstStarter;
}

export const START_SCORE_MIN = 101;
export const START_SCORE_MAX = 1001;

export function validateX01Settings(s: X01Settings, participantCount: number): string[] {
  const errors = [...validateFormat(s.format)];
  if (!Number.isInteger(s.startScore) || s.startScore < START_SCORE_MIN || s.startScore > START_SCORE_MAX) {
    errors.push(`Start score must be a whole number from ${START_SCORE_MIN} to ${START_SCORE_MAX}`);
  }
  if (s.firstStarter.kind === 'chosen') {
    const i = s.firstStarter.index;
    if (!Number.isInteger(i) || i < 0 || i >= participantCount) errors.push('Chosen starter is not in the game');
  }
  return errors;
}

/** Does this dart open scoring under the start rule? Straight in is open from the first dart. */
export function isOpeningDart(d: Dart, rule: StartRule): boolean {
  if (rule === 'straight') return true;
  return isDouble(d) || (rule === 'master' && isTreble(d));
}

/** Can this dart be the one that reaches zero? The bull counts as a double. */
export function isFinishingDart(d: Dart, rule: FinishRule): boolean {
  if (rule === 'straight') return score(d) > 0;
  return isDouble(d) || (rule === 'master' && isTreble(d));
}

/** The lowest score you can be left on without busting: 1 is a bust under Double and Master out. */
export function lowestLeave(rule: FinishRule): number {
  return rule === 'straight' ? 1 : 2;
}

/** Would this score left after a dart be a bust (if it isn't zero)? */
export function isBustLeave(left: number, rule: FinishRule): boolean {
  return left < 0 || (left > 0 && left < lowestLeave(rule));
}

/**
 * Is the score a one-dart finish? Under Double out: even 2–40 and 50. Master out also
 * allows trebles up to 60. A dart thrown on such a score is a checkout attempt (R2).
 * Not defined for Straight out, which has no checkout attempts.
 */
export function isOneDartFinish(left: number, rule: FinishRule): boolean {
  if (rule === 'straight') return false;
  if (left === 50) return true;
  if (left >= 2 && left <= 40 && left % 2 === 0) return true;
  return rule === 'master' && left >= 3 && left <= 60 && left % 3 === 0;
}

/** Highest score that can be finished in one visit: 170 for Double out, 180 otherwise (P5). */
export function maxFinish(rule: FinishRule): number {
  return rule === 'double' ? 170 : 180;
}

/** "Straight in · Double out" */
export function describeRules(s: Pick<X01Settings, 'startRule' | 'finishRule'>): string {
  const name = { straight: 'Straight', double: 'Double', master: 'Master' } as const;
  return `${name[s.startRule]} in · ${name[s.finishRule]} out`;
}
