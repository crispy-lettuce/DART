import { describe, expect, test } from 'vitest';
import { ALL_TIME } from '../engine';
import { periodWindow, previousWindow } from './periods';

const NOW = new Date(2026, 5, 20, 12).getTime();

describe('periods', () => {
  test('[DB1] a month or a year is a calendar one, counted back by the offset', () => {
    const june = periodWindow('month', 0, NOW);
    expect(june).toEqual({ from: new Date(2026, 5, 1).getTime(), to: new Date(2026, 6, 1).getTime() });
    expect(periodWindow('month', -1, NOW).from).toBe(new Date(2026, 4, 1).getTime());
    expect(periodWindow('month', -6, NOW).from).toBe(new Date(2025, 11, 1).getTime()); // across a year end
    expect(periodWindow('year', -1, NOW)).toEqual({
      from: new Date(2025, 0, 1).getTime(),
      to: new Date(2026, 0, 1).getTime(),
    });
    expect(periodWindow('all', 0, NOW)).toEqual(ALL_TIME);
  });

  test('[DB2] the period before: the month or year before, the same length before a custom range, none for all time', () => {
    expect(previousWindow('month', 0, NOW)).toEqual(periodWindow('month', -1, NOW));
    expect(previousWindow('year', -1, NOW)).toEqual(periodWindow('year', -2, NOW));
    expect(previousWindow('custom', 0, NOW, { from: 1000, to: 3000 })).toEqual({ from: -1000, to: 1000 });
    expect(previousWindow('all', 0, NOW)).toBeNull();
  });
});
