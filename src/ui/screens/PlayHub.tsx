import { Navigate, Link, useSearchParams } from 'react-router';
import { Header } from '../components/Header';
import ui from '../ui.module.css';
import styles from '../practice/practice.module.css';

const GAMES = [
  { to: '/play/x01', name: 'X01', text: 'Count down from 301, 501 or 701 to exactly zero.' },
  { to: '/play/cricket', name: 'Cricket', text: 'Close the numbers and outscore your opponents.' },
  { to: '/play/practice', name: 'Practice games', text: "Around the Clock, Bob's 27, checkouts and more." },
  { to: '/play/killer', name: 'Killer', text: 'Party game: own a number, then take lives.' },
] as const;

/** The Play tab: pick a game to set it up. */
export function PlayHub() {
  const [params] = useSearchParams();
  // Old links (/play?game=x01) go straight to that game's setup.
  const asked = params.get('game');
  if (asked === 'x01' || asked === 'cricket') return <Navigate to={`/play/${asked}`} replace />;

  return (
    <>
      <Header title="New match" />
      <section className={ui.section} aria-label="Games">
        <div className={styles.tiles}>
          {GAMES.map((g) => (
            <Link key={g.to} to={g.to} className={styles.tile}>
              <span className={styles.tileName}>{g.name}</span>
              <span className={ui.muted}>{g.text}</span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
