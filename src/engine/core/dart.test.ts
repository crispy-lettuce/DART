import { describe, expect, test } from 'vitest';
import {
  ALL_DARTS,
  BULLSEYE,
  MISS,
  OUTER_BULL,
  SCORING_DARTS,
  double,
  isDouble,
  isMiss,
  isTreble,
  isValidDart,
  label,
  parseDart,
  parseDarts,
  sameTarget,
  score,
  single,
  treble,
} from './dart';

describe('darts', () => {
  test('scores', () => {
    expect(score(treble(20))).toBe(60);
    expect(score(double(16))).toBe(32);
    expect(score(single(1))).toBe(1);
    expect(score(BULLSEYE)).toBe(50);
    expect(score(OUTER_BULL)).toBe(25);
    expect(score(MISS)).toBe(0);
  });

  test('the bull counts as a double; the outer bull does not', () => {
    expect(isDouble(BULLSEYE)).toBe(true);
    expect(isDouble(OUTER_BULL)).toBe(false);
    expect(isTreble(treble(5))).toBe(true);
    expect(isMiss(MISS)).toBe(true);
    expect(isMiss(single(5))).toBe(false);
  });

  test('labels round-trip through the parser', () => {
    for (const d of ALL_DARTS) expect(sameTarget(parseDart(label(d)), d)).toBe(true);
    expect(label(BULLSEYE)).toBe('BULL');
    expect(label(OUTER_BULL)).toBe('25');
    expect(label(MISS)).toBe('M');
    expect(label(treble(19))).toBe('T19');
  });

  test('the parser accepts common spellings and rejects nonsense', () => {
    expect(parseDart('20')).toEqual(single(20));
    expect(parseDart(' d16 ')).toEqual(double(16));
    expect(parseDart('50')).toEqual(BULLSEYE);
    expect(parseDart('DB')).toEqual(BULLSEYE);
    expect(parseDart('ob')).toEqual(OUTER_BULL);
    expect(parseDart('S25')).toEqual(OUTER_BULL);
    expect(parseDart('D25')).toEqual(BULLSEYE);
    expect(parseDart('miss')).toEqual(MISS);
    expect(parseDarts('T20, T19  D12')).toEqual([treble(20), treble(19), double(12)]);
    for (const bad of ['T21', 'D0', 'X5', '', 'T25', '26']) expect(() => parseDart(bad)).toThrow();
  });

  test('validity', () => {
    expect(isValidDart({ segment: 25, multiplier: 3 })).toBe(false);
    expect(isValidDart({ segment: 0, multiplier: 1 })).toBe(false);
    expect(isValidDart({ segment: 21, multiplier: 1 })).toBe(false);
    expect(isValidDart({ segment: 20, multiplier: 0 })).toBe(false);
    expect(isValidDart({ segment: 1.5, multiplier: 1 })).toBe(false);
    expect(ALL_DARTS.every(isValidDart)).toBe(true);
  });

  test('the lists hold every distinct target once', () => {
    expect(SCORING_DARTS).toHaveLength(62);
    expect(ALL_DARTS).toHaveLength(63);
    expect(new Set(ALL_DARTS.map(label)).size).toBe(63);
  });
});
