import { ALL_DARTS, score } from '../core/dart';
import { canFinish } from './checkout';
import { type FinishRule, type StartRule, isBustLeave, isFinishingDart, isOpeningDart } from './rules';

/** Totals below 180 that no three darts can make. */
export const IMPOSSIBLE_TOTALS: readonly number[] = Object.freeze([163, 166, 169, 172, 173, 175, 176, 178, 179]);

/** Can three darts (misses allowed) score exactly this? */
export function isPossibleTotal(total: number): boolean {
  return Number.isInteger(total) && total >= 0 && total <= 180 && !IMPOSSIBLE_TOTALS.includes(total);
}

/**
 * Before a Double or Master in player has opened, darts before the opening dart score nothing,
 * so fewer totals are possible: at most 170 (bull, treble 20, treble 20), and not 1, 162, 165,
 * 168, 171, 174, 177 or 180. Master in also rules out 1. Maps each possible total to the fewest
 * darts that make it, and likewise for an opening visit that also finishes the leg.
 */
const openingCache = new Map<string, { totals: Map<number, number>; checkouts: Map<number, number> }>();
function openingTables(start: StartRule, finish: FinishRule) {
  const key = `${start}|${finish}`;
  const hit = openingCache.get(key);
  if (hit) return hit;
  const totals = new Map<number, number>();
  const checkouts = new Map<number, number>();
  const note = (m: Map<number, number>, total: number, darts: number) => {
    const cur = m.get(total);
    if (cur === undefined || darts < cur) m.set(total, darts);
  };
  const openers = ALL_DARTS.filter((d) => isOpeningDart(d, start));
  for (const d1 of openers) {
    const a = score(d1);
    note(totals, a, 1);
    if (isFinishingDart(d1, finish)) note(checkouts, a, 1);
    for (const d2 of ALL_DARTS) {
      const b = a + score(d2);
      note(totals, b, 2);
      if (isFinishingDart(d2, finish)) note(checkouts, b, 2);
      for (const d3 of ALL_DARTS) {
        const c = b + score(d3);
        note(totals, c, 3);
        if (isFinishingDart(d3, finish)) note(checkouts, c, 3);
      }
    }
  }
  totals.set(0, 0);
  const out = { totals, checkouts };
  openingCache.set(key, out);
  return out;
}

/** Totals a Double/Master in player who has not opened can score in one visit (0 included). */
export function isPossibleOpeningTotal(total: number, start: StartRule, finish: FinishRule): boolean {
  return start === 'straight' ? isPossibleTotal(total) : openingTables(start, finish).totals.has(total);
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

/** Set when the player must still open (Double or Master in). Applies from rules 2. */
export interface Opening {
  readonly start: StartRule;
}

export function classifyTotal(left: number, total: number, rule: FinishRule, opening?: Opening): KeypadClass {
  if (!isPossibleTotal(total)) return { kind: 'invalid' };
  if (opening && opening.start !== 'straight') {
    if (!isPossibleOpeningTotal(total, opening.start, rule)) return { kind: 'invalid' };
    if (total === left) {
      if (!openingTables(opening.start, rule).checkouts.has(left)) return { kind: 'outcome', outcome: 'bust' };
      return rule === 'straight' ? { kind: 'outcome', outcome: 'checkout' } : { kind: 'askGameShot' };
    }
  }
  if (total === left) {
    if (!canFinish(left, 3, rule)) return { kind: 'outcome', outcome: 'bust' };
    return rule === 'straight' ? { kind: 'outcome', outcome: 'checkout' } : { kind: 'askGameShot' };
  }
  return { kind: 'outcome', outcome: isBustLeave(left - total, rule) ? 'bust' : 'score' };
}

/** Darts-used answers that make sense for a checkout of this score (the app asks only on a checkout). */
export function dartsUsedOptions(left: number, rule: FinishRule, opening?: Opening): (1 | 2 | 3)[] {
  if (opening && opening.start !== 'straight') {
    const min = openingTables(opening.start, rule).checkouts.get(left);
    return ([1, 2, 3] as const).filter((n) => min !== undefined && n >= min);
  }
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
