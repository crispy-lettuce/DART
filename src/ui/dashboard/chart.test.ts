import { describe, expect, test } from 'vitest';
import { nearestIndex, niceStep, niceTicks, scale } from './chart';

describe('trend chart arithmetic', () => {
  test('steps are 1, 2 or 5 times a power of ten', () => {
    expect(niceStep(100, 4)).toBe(20);
    expect(niceStep(7, 3)).toBe(2);
    expect(niceStep(0.9, 3)).toBe(0.5);
    expect(niceStep(0, 3)).toBe(1);
  });

  test('ticks cover the data on round numbers', () => {
    const t = niceTicks(48.2, 101.4);
    expect(t[0]).toBeLessThanOrEqual(48.2);
    expect(t.at(-1)).toBeGreaterThanOrEqual(101.4);
    expect(t.every((x) => x % 10 === 0)).toBe(true);
    expect(niceTicks(3, 9, 3)).toEqual([2, 4, 6, 8, 10]);
  });

  test('a single value still gets an axis', () => {
    const t = niceTicks(60, 60);
    expect(t.length).toBeGreaterThanOrEqual(2);
    expect(t[0]).toBeLessThan(60);
    expect(t.at(-1)).toBeGreaterThan(60);
    expect(niceTicks(0, 0).length).toBeGreaterThanOrEqual(2);
  });

  test('whole-number steps for counts, and never below zero for figures that cannot be negative', () => {
    expect(niceTicks(0, 0, 3, { integer: true, nonNegative: true })).toEqual([0, 1]);
    expect(niceTicks(1, 3, 3, { integer: true, nonNegative: true }).every((t) => Number.isInteger(t) && t >= 0)).toBe(
      true,
    );
    expect(niceTicks(0, 1, 3, { integer: true })).toEqual([0, 1]);
    expect(niceTicks(5, 5, 3, { nonNegative: true })[0]).toBeGreaterThanOrEqual(0);
  });

  test('scale maps the domain onto the range, flipped if asked, and a flat domain to the middle', () => {
    expect(scale(0, 10, 0, 100)(5)).toBe(50);
    expect(scale(0, 10, 100, 0)(2)).toBe(80);
    expect(scale(4, 4, 0, 100)(4)).toBe(50);
  });

  test('nearest point', () => {
    expect(nearestIndex([10, 50, 90], 60)).toBe(1);
    expect(nearestIndex([10, 50, 90], 1000)).toBe(2);
    expect(nearestIndex([], 5)).toBe(-1);
    expect(nearestIndex([20, 40], 30)).toBe(0);
  });
});
