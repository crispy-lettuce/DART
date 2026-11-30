import { describe, expect, test } from 'vitest';
import { shouldRemind } from './BackupReminder';

const DAY = 86_400_000;
const base = { syncOn: false, finished: 3, lastExport: undefined, snoozedUntil: undefined, now: 100 * DAY };

describe('backup reminder', () => {
  test('shown when there is something to lose and no recent backup', () => {
    expect(shouldRemind(base)).toBe(true);
    expect(shouldRemind({ ...base, lastExport: 60 * DAY })).toBe(true);
  });
  test('not shown with automatic backup, nothing finished, a recent file, or while snoozed', () => {
    expect(shouldRemind({ ...base, syncOn: true })).toBe(false);
    expect(shouldRemind({ ...base, finished: 0 })).toBe(false);
    expect(shouldRemind({ ...base, lastExport: 80 * DAY })).toBe(false);
    expect(shouldRemind({ ...base, snoozedUntil: 101 * DAY })).toBe(false);
    expect(shouldRemind({ ...base, snoozedUntil: 99 * DAY })).toBe(true);
  });
});
