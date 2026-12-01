import { Link } from 'react-router';
import { useHistory } from '../../data/hooks';
import { gameLabel, matchNames, matchTitle, scoreLine } from '../../data/history';
import { Header } from '../components/Header';
import ui from '../ui.module.css';
import styles from './history.module.css';

export function dateLabel(ms: number): string {
  return new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** The Stats tab for now: every match, newest first. The stats dashboard arrives in phase 5. */
export function HistoryScreen() {
  const rows = useHistory();
  return (
    <>
      <Header title="Matches" />
      <section className={ui.section} aria-label="Compare">
        <Link to="/stats/compare" className={ui.button}>
          Compare two players
        </Link>
      </section>
      <section className={ui.section} aria-labelledby="hist">
        <h2 id="hist" className={ui.label}>
          History
        </h2>
        {rows && rows.length === 0 && (
          <p className={ui.muted} style={{ margin: 0 }}>
            No matches yet. Start one from Play.
          </p>
        )}
        <ul className={styles.list}>
          {rows?.map(({ game, state }) => {
            const names = matchNames(game);
            const winner = state.score.winner === null ? null : names[state.score.winner];
            const status =
              game.status === 'finished'
                ? `${winner ?? '?'} won ${scoreLine(state)}`
                : game.status === 'abandoned'
                  ? 'Abandoned'
                  : 'In progress';
            return (
              <li key={game.id}>
                <Link to={`/stats/${game.id}`} className={styles.item}>
                  <span className={styles.itemTop}>
                    <strong className={styles.itemTitle}>{matchTitle(game)}</strong>
                    <span className={game.status === 'inProgress' ? styles.live : ui.muted}>{status}</span>
                  </span>
                  <span className={ui.muted}>
                    {dateLabel(game.startedAt)} · {gameLabel(game)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
