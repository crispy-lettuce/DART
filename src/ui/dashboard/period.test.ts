import { describe, expect, it } from 'vitest';
import { windowLabel } from './period';

const day = (y: number, m: number, d: number) => new Date(y, m, d).getTime();

describe('windowLabel', () => {
  it('names months, years and closed ranges', () => {
    expect(windowLabel('month', { from: day(2026, 8, 1), to: day(2026, 9, 1) })).toBe('September 2026');
    expect(windowLabel('year', { from: day(2026, 0, 1), to: day(2027, 0, 1) })).toBe('2026');
    expect(windowLabel('custom', { from: day(2026, 0, 1), to: day(2026, 1, 1) })).toBe('1 Jan 2026 – 31 Jan 2026');
  });

  it('says something sensible while a custom range is still open', () => {
    expect(windowLabel('custom', { from: -Infinity, to: Infinity })).toBe('All time');
    expect(windowLabel('custom', { from: day(2026, 0, 1), to: Infinity })).toBe('From 1 Jan 2026');
    expect(windowLabel('custom', { from: -Infinity, to: day(2026, 1, 1) })).toBe('Until 31 Jan 2026');
  });
});
