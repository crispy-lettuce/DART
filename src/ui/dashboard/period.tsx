import { useMemo, useState } from 'react';
import { type DashPeriod, periodWindow, previousWindow } from '../../data/periods';
import type { Window } from '../../engine';
import { Segmented } from '../components/Segmented';
import ui from '../ui.module.css';
import styles from './dashboard.module.css';
import { formatDate } from '../dates';

const PERIODS: { value: DashPeriod; label: string }[] = [
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Dates' },
];

const monthName = (ms: number) => formatDate(ms, 'month');
const dayName = (ms: number) => formatDate(ms, 'date');
/** 2026-06-03 for an <input type="date">, in local time. */
const toInput = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const fromInput = (v: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : null;
};

/** What a window is called: "December 2026", "2026", "1 Jan 2026 – 31 Jan 2026" or "All time". */
export function windowLabel(period: DashPeriod, w: Window): string {
  if (period === 'all') return 'All time';
  if (period === 'month') return monthName(w.from);
  if (period === 'year') return String(new Date(w.from).getFullYear());
  // A custom range can be open at either end until both dates are typed.
  const from = Number.isFinite(w.from) ? dayName(w.from) : null;
  const to = Number.isFinite(w.to) ? dayName(w.to - 1) : null;
  if (from && to) return `${from} – ${to}`;
  if (from) return `From ${from}`;
  if (to) return `Until ${to}`;
  return 'All time';
}

/**
 * The period a Stats page looks at, kept in the address (`per`, `o`, `from`, `to`) so it can be
 * shared. The clock is read once, when the page opens, so the windows stay steady.
 */
export function usePeriod(params: URLSearchParams) {
  const [now] = useState(() => Date.now());
  const period = (['month', 'year', 'all', 'custom'] as const).find((p) => p === params.get('per')) ?? 'month';
  const offset = Math.min(0, Number(params.get('o')) || 0);
  const custom = useMemo(() => {
    const from = fromInput(params.get('from') ?? '');
    const to = fromInput(params.get('to') ?? '');
    return from !== null && to !== null && to >= from ? { from, to: to + 86_400_000 } : undefined;
  }, [params]);
  const win = useMemo(() => periodWindow(period, offset, now, custom), [period, offset, now, custom]);
  const prev = useMemo(() => previousWindow(period, offset, now, custom), [period, offset, now, custom]);
  return { now, period, offset, win, prev, label: windowLabel(period, win) };
}

/** The period picker: Month, Year, All time or Dates, with arrows for months and years. */
export function PeriodControls({
  params,
  update,
  now,
  period,
  offset,
  win,
  label,
  earliest,
}: {
  params: URLSearchParams;
  update: (changes: Record<string, string | null>) => void;
  now: number;
  period: DashPeriod;
  offset: number;
  win: Window;
  label: string;
  /** When the first match ended, so the back arrow stops there. */
  earliest: number;
}) {
  const defaultFrom = toInput(now - 30 * 86_400_000);
  return (
    <>
      <Segmented<DashPeriod>
        label="Period"
        value={period}
        options={PERIODS}
        onChange={(v) => update({ per: v, o: null })}
      />
      {(period === 'month' || period === 'year') && (
        <div className={styles.stepper}>
          <button
            type="button"
            aria-label={period === 'month' ? 'Previous month' : 'Previous year'}
            disabled={win.from <= earliest}
            onClick={() => update({ o: String(offset - 1) })}
          >
            ‹
          </button>
          <span className={styles.stepperLabel} data-testid="period-label">
            {label}
          </span>
          <button
            type="button"
            aria-label={period === 'month' ? 'Next month' : 'Next year'}
            disabled={offset >= 0}
            onClick={() => update({ o: String(offset + 1) })}
          >
            ›
          </button>
        </div>
      )}
      {period === 'custom' && (
        <div className={styles.dates}>
          <label className={styles.field}>
            <span className={ui.label}>From</span>
            <input
              type="date"
              className={styles.select}
              value={params.get('from') ?? defaultFrom}
              max={params.get('to') ?? toInput(now)}
              onChange={(e) => update({ from: e.target.value, to: params.get('to') ?? toInput(now) })}
            />
          </label>
          <label className={styles.field}>
            <span className={ui.label}>To</span>
            <input
              type="date"
              className={styles.select}
              value={params.get('to') ?? toInput(now)}
              min={params.get('from') ?? undefined}
              onChange={(e) => update({ to: e.target.value, from: params.get('from') ?? defaultFrom })}
            />
          </label>
        </div>
      )}
    </>
  );
}
