import { NavLink } from 'react-router';
import styles from './dashboard.module.css';

const LINKS = [
  { to: '/stats', label: 'Dashboard', end: true },
  { to: '/stats/records', label: 'Records', end: false },
  { to: '/stats/heatmap', label: 'Heatmap', end: false },
  { to: '/stats/matches', label: 'Matches', end: false },
  { to: '/stats/compare', label: 'Compare', end: false },
];

/** The pages of the Stats tab. */
export function StatsNav() {
  return (
    <nav aria-label="Stats pages" className={styles.nav}>
      {LINKS.map((l) => (
        <NavLink key={l.to} to={l.to} end={l.end} className={styles.navLink ?? ''}>
          {l.label}
        </NavLink>
      ))}
    </nav>
  );
}
