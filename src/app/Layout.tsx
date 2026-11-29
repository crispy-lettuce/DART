import { NavLink, Outlet } from 'react-router';
import styles from './Layout.module.css';

const TABS = [
  { to: '/', label: 'Home', end: true },
  { to: '/play', label: 'Play', end: false },
  { to: '/remote', label: 'Remote', end: false },
  { to: '/stats', label: 'Stats', end: false },
  { to: '/more', label: 'More', end: false },
];

/** Screens with the bottom tab bar. The game screen has none. */
export function Layout() {
  return (
    <div className={styles.shell}>
      <div className={styles.content}>
        <Outlet />
      </div>
      <nav aria-label="Main" className={styles.tabs}>
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.end} className={styles.tab ?? ''}>
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
