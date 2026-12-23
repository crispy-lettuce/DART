import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router';
import { db } from '../../data';
import { countFinished } from '../../data/matches';
import { getValue, setValue } from '../../data/settings';
import { useSyncStatus } from '../../data/sync';
import ui from '../ui.module.css';
import styles from './HomeScreen.module.css';
import { LAST_EXPORT_KEY } from './DataSection';

const DAY = 86_400_000;
const SNOOZE_KEY = 'backup.reminderSnoozedUntil';

/** Whether to nudge for a backup: automatic backup off, finished matches, and no backup file for 30 days. */
export function shouldRemind(o: {
  syncOn: boolean;
  finished: number;
  lastExport: number | undefined;
  snoozedUntil: number | undefined;
  now: number;
}): boolean {
  if (o.syncOn || o.finished === 0) return false;
  if (o.snoozedUntil !== undefined && o.now < o.snoozedUntil) return false;
  return o.lastExport === undefined || o.now - o.lastExport > 30 * DAY;
}

export function BackupReminder() {
  const sync = useSyncStatus();
  const info = useLiveQuery(async () => ({
    finished: await countFinished(db),
    lastExport: await getValue<number>(db, LAST_EXPORT_KEY),
    snoozedUntil: await getValue<number>(db, SNOOZE_KEY),
    now: Date.now(),
  }));
  if (!info) return null;
  const { now } = info;
  if (!shouldRemind({ syncOn: sync.enabled, ...info })) return null;
  const days = info.lastExport === undefined ? null : Math.floor((now - info.lastExport) / DAY);
  return (
    <section className={styles.reminder} aria-label="Backup reminder">
      <p style={{ margin: 0 }}>
        <strong>Back up your matches.</strong>{' '}
        {days === null ? 'You have never saved a backup.' : `Your last backup file was ${days} days ago.`} Turn on
        automatic backup or save a file in More.
      </p>
      <div className={styles.reminderActions}>
        <Link to="/more" className={ui.inverse}>
          Back up
        </Link>
        <button type="button" className={ui.button} onClick={() => void setValue(db, SNOOZE_KEY, Date.now() + 7 * DAY)}>
          Remind me later
        </button>
      </div>
    </section>
  );
}
