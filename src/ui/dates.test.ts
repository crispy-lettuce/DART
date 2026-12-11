import { describe, expect, it } from 'vitest';
import { formatAgo, formatDate } from './dates';

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m, d, h, min).getTime();

describe('formatDate', () => {
  it('writes each style the one way', () => {
    const t = at(2026, 11, 9, 14, 5); // Wednesday 9 December 2026
    expect(formatDate(t)).toBe('9 Dec 2026');
    expect(formatDate(t, 'short')).toBe('9 Dec');
    expect(formatDate(t, 'dayDate')).toBe('Wed 9 Dec');
    expect(formatDate(t, 'weekday')).toBe('Wed');
    expect(formatDate(t, 'month')).toBe('December 2026');
    expect(formatDate(t, 'time')).toBe('14:05');
  });

  it('uses three letters for every month, September included', () => {
    const short = Array.from({ length: 12 }, (_, m) => formatDate(at(2026, m, 1), 'short'));
    expect(short).toEqual([
      '1 Jan',
      '1 Feb',
      '1 Mar',
      '1 Apr',
      '1 May',
      '1 Jun',
      '1 Jul',
      '1 Aug',
      '1 Sep',
      '1 Oct',
      '1 Nov',
      '1 Dec',
    ]);
    const long = Array.from({ length: 12 }, (_, m) => formatDate(at(2026, m, 1), 'month'));
    expect(long[8]).toBe('September 2026');
    expect(new Set(long).size).toBe(12);
  });

  it('gives an empty string for a date that is not one, rather than failing', () => {
    expect(formatDate(Number.NaN)).toBe('');
    expect(formatDate(Date.parse(''), 'month')).toBe('');
  });

  it('pads the time but not the day', () => {
    expect(formatDate(at(2026, 0, 3, 7, 9), 'time')).toBe('07:09');
    expect(formatDate(at(2026, 0, 3), 'date')).toBe('3 Jan 2026');
  });
});

describe('formatAgo', () => {
  const now = at(2026, 11, 9, 15, 0);
  it('counts minutes, then gives the time today, then the date', () => {
    expect(formatAgo(now - 20_000, now)).toBe('just now');
    expect(formatAgo(now - 12 * 60_000, now)).toBe('12 min ago');
    expect(formatAgo(at(2026, 11, 9, 9, 30), now)).toBe('today 09:30');
    expect(formatAgo(at(2026, 8, 30), now)).toBe('30 Sep');
  });
});
