import { type Dart, BULL } from '../core/dart';
import { type MatchFormat, validateFormat } from '../core/match';
import type { FirstStarter } from '../x01/rules';

export type CricketVariant = 'cricket' | 'tactics';
/**
 * Standard: extra marks on a number you have closed score its value for you while any
 * opponent has it open. Cut-throat: they add its value to every opponent who has it
 * open. No score: nothing; the first to close everything wins.
 */
export type CricketScoring = 'standard' | 'cutthroat' | 'noscore';

export interface CricketSettings {
  readonly variant: CricketVariant;
  readonly scoring: CricketScoring;
  readonly format: MatchFormat;
  readonly firstStarter: FirstStarter;
}

/** Targets in display order: Cricket 20–15 and bull, Tactics 20–10 and bull. 25 is the bull. */
export function targetsFor(variant: CricketVariant): readonly number[] {
  const top = variant === 'cricket' ? 15 : 10;
  const out: number[] = [];
  for (let n = 20; n >= top; n--) out.push(n);
  out.push(BULL);
  return out;
}

/** Marks a dart puts on its number: single 1, double 2, treble 3; outer bull 1, bull 2. */
export function marksOf(d: Dart): number {
  return d.multiplier;
}

/** Points per extra mark on a target: its number, or 25 for the bull. */
export const targetValue = (t: number): number => t;

export function validateCricketSettings(s: CricketSettings, participantCount: number): string[] {
  const errors = [...validateFormat(s.format)];
  if (s.variant !== 'cricket' && s.variant !== 'tactics') errors.push('Unknown variant');
  if (s.scoring !== 'standard' && s.scoring !== 'cutthroat' && s.scoring !== 'noscore') errors.push('Unknown scoring');
  if (s.firstStarter.kind === 'chosen') {
    const i = s.firstStarter.index;
    if (!Number.isInteger(i) || i < 0 || i >= participantCount) errors.push('Chosen starter is not in the game');
  }
  return errors;
}

export function describeCricket(s: Pick<CricketSettings, 'variant' | 'scoring'>): string {
  const v = s.variant === 'cricket' ? 'Cricket' : 'Tactics';
  const m = { standard: 'Standard', cutthroat: 'Cut-throat', noscore: 'No score' }[s.scoring];
  return `${v} · ${m}`;
}
