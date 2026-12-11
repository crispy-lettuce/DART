import { NavLink, Outlet } from 'react-router';
import { useUnfinished } from '../data/hooks';
import styles from './Layout.module.css';

const TABS = [
  { to: '/', label: 'Home', end: true },
  { to: '/play', label: 'Play', end: false },
  { to: '/remote', label: 'Remote', end: false },
  { to: '/stats', label: 'Stats', end: false },
  { to: '/more', label: 'More', end: false },
];

/**
 * Screens with the main navigation; the game screen has none. A bottom tab bar on phones, and in the
 * Modernist look from 860px a numbered sidebar ("01 Home"), with the matches in progress counted.
 */
export function Layout() {
  const playing = useUnfinished()?.length ?? 0;
  return (
    <div className={styles.shell}>
      <div className={styles.content}>
        <Outlet />
      </div>
      <nav aria-label="Main" className={styles.tabs}>
        <span className={styles.brand} aria-hidden="true">
          DART
        </span>
        {TABS.map((t, i) => (
          <NavLink key={t.to} to={t.to} end={t.end} className={styles.tab ?? ''}>
            <span className={styles.n} aria-hidden="true">
              {String(i + 1).padStart(2, '0')}
            </span>
            <span>{t.label}</span>
            {t.to === '/' && playing > 0 && (
              <span className={styles.count}>
                {playing}
                <span className="visually-hidden"> in progress</span>
              </span>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
