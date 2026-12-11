/**
 * Every date DART shows, in one place and one style (docs/MODERNIST.md, stage 3). Local time,
 * British order, three-letter months: "9 Dec 2026", "Tue 9 Dec", "December 2026". Written out
 * by hand because the browser's en-GB short month for September is "Sept" on some systems.
 */

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export type DateStyle =
  /** 9 Dec 2026 */
  | 'date'
  /** 9 Dec */
  | 'short'
  /** Tue 9 Dec */
  | 'dayDate'
  /** Tue */
  | 'weekday'
  /** December 2026 */
  | 'month'
  /** 14:05 */
  | 'time';

const pad = (n: number) => String(n).padStart(2, '0');

/** An empty string for a date that isn't one (such as a half-typed date field). */
export function formatDate(ms: number, style: DateStyle = 'date'): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const month = MONTHS[d.getMonth()] as string;
  const mon = month.slice(0, 3);
  const day = DAYS[d.getDay()] as string;
  switch (style) {
    case 'date':
      return `${d.getDate()} ${mon} ${d.getFullYear()}`;
    case 'short':
      return `${d.getDate()} ${mon}`;
    case 'dayDate':
      return `${day} ${d.getDate()} ${mon}`;
    case 'weekday':
      return day;
    case 'month':
      return `${month} ${d.getFullYear()}`;
    case 'time':
      return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
}

/** "just now", "12 min ago", "today 14:05", then "9 Dec". For backups and sign-ins. */
export function formatAgo(ms: number, now = Date.now()): string {
  const mins = Math.floor((now - ms) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const sameDay = new Date(ms).toDateString() === new Date(now).toDateString();
  return sameDay ? `today ${formatDate(ms, 'time')}` : formatDate(ms, 'short');
}
