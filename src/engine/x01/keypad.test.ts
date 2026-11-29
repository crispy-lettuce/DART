import { describe, expect, test } from 'vitest';
import { ALL_DARTS, score } from '../core/dart';
import { IMPOSSIBLE_TOTALS, asksDartsAtDouble, classifyTotal, dartsUsedOptions, isPossibleTotal } from './keypad';

describe('keypad totals', () => {
  test('the impossible totals are exactly what three darts cannot make', () => {
    const possible = new Set<number>();
    for (const a of ALL_DARTS)
      for (const b of ALL_DARTS) for (const c of ALL_DARTS) possible.add(score(a) + score(b) + score(c));
    const impossible = Array.from({ length: 181 }, (_, i) => i).filter((t) => !possible.has(t));
    expect(impossible).toEqual(IMPOSSIBLE_TOTALS);
    for (let t = -5; t <= 200; t++) expect(isPossibleTotal(t)).toBe(possible.has(t));
    expect(isPossibleTotal(60.5)).toBe(false);
  });

  test('classification', () => {
    expect(classifyTotal(100, 179, 'double')).toEqual({ kind: 'invalid' });
    expect(classifyTotal(40, 40, 'double')).toEqual({ kind: 'askGameShot' });
    expect(classifyTotal(40, 40, 'straight')).toEqual({ kind: 'outcome', outcome: 'checkout' });
    expect(classifyTotal(159, 159, 'double')).toEqual({ kind: 'outcome', outcome: 'bust' });
    expect(classifyTotal(40, 39, 'double')).toEqual({ kind: 'outcome', outcome: 'bust' });
    expect(classifyTotal(40, 39, 'straight')).toEqual({ kind: 'outcome', outcome: 'score' });
    expect(classifyTotal(40, 41, 'straight')).toEqual({ kind: 'outcome', outcome: 'bust' });
  });

  test('darts-used choices', () => {
    expect(dartsUsedOptions(40, 'double')).toEqual([1, 2, 3]);
    expect(dartsUsedOptions(100, 'double')).toEqual([2, 3]);
    expect(dartsUsedOptions(170, 'double')).toEqual([3]);
  });

  test('darts-at-double question (R1)', () => {
    expect(asksDartsAtDouble(40, 40, 'checkout', 'straight', true)).toBe(false);
    expect(asksDartsAtDouble(40, 40, 'checkout', 'double', false)).toBe(false);
    expect(asksDartsAtDouble(170, 170, 'checkout', 'double', true)).toBe(true);
    expect(asksDartsAtDouble(171, 60, 'score', 'double', true)).toBe(false);
    expect(asksDartsAtDouble(170, 120, 'score', 'double', true)).toBe(true);
    expect(asksDartsAtDouble(170, 119, 'score', 'double', true)).toBe(false);
    expect(asksDartsAtDouble(180, 120, 'score', 'master', true)).toBe(true);
    expect(asksDartsAtDouble(150, 170 - 0, 'bust', 'double', true)).toBe(true);
  });
});
