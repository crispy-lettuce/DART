import { Link } from 'react-router';
import { useLatestUnfinished, useRecentFinished } from '../../data/hooks';
import { participantName } from '../../data/games';
import ui from '../ui.module.css';
import styles from './HomeScreen.module.css';

const LATER = ['Cricket', 'Practice', 'Killer'];

function when(ms: number | undefined): string {
  if (ms === undefined) return '';
  const d = new Date(ms);
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  if (days < 1) return 'Today';
  if (days < 7) return d.toLocaleDateString('en-GB', { weekday: 'short' });
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function HomeScreen() {
  const resume = useLatestUnfinished();
  const recent = useRecentFinished(5);
  return (
    <>
      <header className={styles.top}>
        <h1 className={styles.mark}>
          DART<span className={ui.dot}>.</span>
        </h1>
      </header>

      {resume && (
        <Link to={`/game/${resume.id}`} className={styles.resume}>
          <span className={styles.resumeLabel}>Game in progress</span>
          <span className={styles.resumeTitle}>Resume X01</span>
          <span className={ui.num}>{resume.summary}</span>
        </Link>
      )}

      <section className={ui.section} aria-labelledby="quick">
        <h2 id="quick" className={ui.label}>
          Quick start
        </h2>
        <div className={styles.tiles}>
          <Link to="/play" className={styles.tileMain}>
            <span className={styles.tileName}>X01</span>
            <span>New match</span>
          </Link>
          {LATER.map((name) => (
            <div key={name} className={styles.tileLater}>
              <span className={styles.tileName}>{name}</span>
              <span>Coming soon</span>
            </div>
          ))}
        </div>
      </section>

      <section className={ui.section} aria-labelledby="results">
        <h2 id="results" className={ui.label}>
          Last results
        </h2>
        {recent && recent.length === 0 && <p className={`${ui.muted} ${styles.empty}`}>No finished matches yet.</p>}
        <ol className={styles.results}>
          {recent?.map((g) => {
            const winner = g.participants.find((p) => p.id === g.winner);
            const others = g.participants.filter((p) => p.id !== g.winner);
            return (
              <li key={g.id} className={ui.row}>
                <span className={styles.resultText}>
                  <strong>{winner ? participantName(g.names, winner) : '?'}</strong>{' '}
                  <span className={ui.muted}>
                    {others.length > 0
                      ? `beat ${others.map((p) => participantName(g.names, p)).join(', ')}`
                      : `· ${g.settings.startScore}`}
                  </span>
                </span>
                <span className={ui.muted}>{when(g.endedAt)}</span>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
