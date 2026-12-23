import { ALL_TIME, type Window } from '../engine';

/** Which stretch of time the dashboard looks at. */
export type DashPeriod = 'month' | 'year' | 'all' | 'custom';

/**
 * The window for a period. A month or a year is a calendar one in local time, `offset` steps
 * back from the current one (0 = this month, -1 = last month). Custom is given by the caller.
 */
export function periodWindow(period: DashPeriod, offset: number, now: number, custom?: Window): Window {
  if (period === 'all') return ALL_TIME;
  if (period === 'custom') return custom ?? ALL_TIME;
  const d = new Date(now);
  if (period === 'month') {
    const from = new Date(d.getFullYear(), d.getMonth() + offset, 1).getTime();
    return { from, to: new Date(d.getFullYear(), d.getMonth() + offset + 1, 1).getTime() };
  }
  return {
    from: new Date(d.getFullYear() + offset, 0, 1).getTime(),
    to: new Date(d.getFullYear() + offset + 1, 0, 1).getTime(),
  };
}

/** The window to compare with: the month or year before, or for a custom range the same length just before it. None for all time. */
export function previousWindow(period: DashPeriod, offset: number, now: number, custom?: Window): Window | null {
  if (period === 'all') return null;
  if (period === 'custom') {
    return custom && Number.isFinite(custom.to)
      ? { from: custom.from - (custom.to - custom.from), to: custom.from }
      : null;
  }
  return periodWindow(period, offset - 1, now);
}

/** The midnight that ends the day starting at `ms` (24 hours later, except when the clocks change). */
export const endOfDay = (ms: number): number => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
};
