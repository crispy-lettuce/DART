import { describe, expect, test } from 'vitest';
import { BULLSEYE, MISS, OUTER_BULL, double, single, treble } from '../core/dart';
import {
  describeRules,
  isBustLeave,
  isFinishingDart,
  isOneDartFinish,
  isOpeningDart,
  lowestLeave,
  maxFinish,
} from './rules';

describe('X01 rule helpers', () => {
  test('opening darts', () => {
    expect(isOpeningDart(single(1), 'straight')).toBe(true);
    expect(isOpeningDart(double(1), 'double')).toBe(true);
    expect(isOpeningDart(BULLSEYE, 'double')).toBe(true);
    expect(isOpeningDart(OUTER_BULL, 'double')).toBe(false);
    expect(isOpeningDart(treble(20), 'double')).toBe(false);
    expect(isOpeningDart(treble(20), 'master')).toBe(true);
    expect(isOpeningDart(single(20), 'master')).toBe(false);
  });

  test('finishing darts', () => {
    expect(isFinishingDart(BULLSEYE, 'double')).toBe(true);
    expect(isFinishingDart(treble(20), 'double')).toBe(false);
    expect(isFinishingDart(treble(20), 'master')).toBe(true);
    expect(isFinishingDart(single(1), 'straight')).toBe(true);
    expect(isFinishingDart(MISS, 'straight')).toBe(false);
  });

  test('busts and leaves', () => {
    expect(lowestLeave('double')).toBe(2);
    expect(lowestLeave('straight')).toBe(1);
    expect(isBustLeave(1, 'double')).toBe(true);
    expect(isBustLeave(1, 'master')).toBe(true);
    expect(isBustLeave(1, 'straight')).toBe(false);
    expect(isBustLeave(-1, 'straight')).toBe(true);
    expect(isBustLeave(0, 'double')).toBe(false);
  });

  test('one-dart finishes (R2)', () => {
    const range = (rule: 'double' | 'master') =>
      Array.from({ length: 61 }, (_, i) => i).filter((n) => isOneDartFinish(n, rule));
    expect(range('double')).toEqual([...Array.from({ length: 20 }, (_, i) => 2 * (i + 1)), 50]);
    expect(range('master')).toContain(57);
    expect(range('master')).toContain(60);
    expect(range('master')).not.toContain(59);
    expect(isOneDartFinish(40, 'straight')).toBe(false);
  });

  test('maximum finish and description', () => {
    expect(maxFinish('double')).toBe(170);
    expect(maxFinish('master')).toBe(180);
    expect(describeRules({ startRule: 'straight', finishRule: 'double' })).toBe('Straight in · Double out');
    expect(describeRules({ startRule: 'master', finishRule: 'master' })).toBe('Master in · Master out');
  });
});
