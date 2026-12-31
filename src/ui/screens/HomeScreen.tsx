import { useState } from 'react';
import { Link } from 'react-router';
import { db } from '../../data';
import { useElsewhere, useRecentFinished, useUnfinished } from '../../data/hooks';
import { appendInput, participantName } from '../../data/games';
import type { GameRecord } from '../../data/db';
import { gameShort } from '../../data/history';
import { gameName } from '../../data/rules';
import ui from '../ui.module.css';
import styles from './HomeScreen.module.css';
import { BackupReminder } from './BackupReminder';

function when(ms: number | undefined): string {
  if (ms === undefined) return '';
  const d = new Date(ms);
  // Calendar days: last night is not today. Rounded, as a day the clocks change isn't 24 hours.
  const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(Date.now()) - midnight(ms)) / 86_400_000);
  if (days < 1) return 'Today';
  if (days < 7) return d.toLocaleDateString('en-GB', { weekday: 'short' });
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Abandons a match after one confirming tap. It stays in history, out of win/loss stats. */
function Abandon({ game }: { game: GameRecord }) {
  const [sure, setSure] = useState(false);
  if (!sure) {
    return (
      <button type="button" className={styles.abandon} onClick={() => setSure(true)}>
        Abandon<span className="visually-hidden"> {game.summary}</span>
      </button>
    );
  }
  return (
    <span className={styles.sure}>
      <button type="button" className={ui.inverse} onClick={() => void appendInput(db, game.id, { kind: 'abandon' })}>
        Yes, abandon
      </button>
      <button type="button" className={ui.button} onClick={() => setSure(false)}>
        Keep
      </button>
    </span>
  );
}

export function HomeScreen() {
  const unfinished = useUnfinished();
  const [resume, ...others] = unfinished ?? [];
  const elsewhere = useElsewhere();
  const recent = useRecentFinished(5);
  return (
    <>
      <header className={styles.top}>
        <h1 className={styles.mark}>
          DART<span className={ui.dot}>.</span>
        </h1>
      </header>

      {resume && (
        <>
          <Link to={`/game/${resume.id}`} className={styles.resume}>
            <span className={styles.resumeLabel}>Game in progress</span>
            <span className={styles.resumeTitle}>Resume {gameName(resume.type, resume.settings)}</span>
            <span className={ui.num}>{resume.summary}</span>
          </Link>
          <div className={styles.abandonBar}>
            <Abandon game={resume} />
          </div>
        </>
      )}

      {others.length > 0 && (
        <section className={ui.section} aria-labelledby="others">
          <h2 id="others" className={ui.label}>
            Other matches in progress
          </h2>
          <ul className={styles.results}>
            {others.map((g) => (
              <li key={g.id} className={styles.otherRow}>
                <span className={`${styles.resultText} ${ui.num}`}>
                  <strong>{g.summary}</strong>
                  <span className={ui.muted}> · {when(g.updatedAt)}</span>
                </span>
                <Link to={`/game/${g.id}`} className={ui.inverse}>
                  Resume
                </Link>
                <Abandon game={g} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {elsewhere && elsewhere.length > 0 && (
        <section className={ui.section} aria-labelledby="elsewhere">
          <h2 id="elsewhere" className={ui.label}>
            Being played on another device
          </h2>
          <ul className={styles.results}>
            {elsewhere.map((g) => (
              <li key={g.id} className={styles.otherRow}>
                <span className={`${styles.resultText} ${ui.num}`}>
                  <strong>{g.summary}</strong>
                  <span className={ui.muted}> · {when(g.updatedAt)}</span>
                </span>
                <Link to={`/stats/${g.id}`} className={ui.button}>
                  View<span className="visually-hidden"> {g.summary}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <BackupReminder />

      <section className={ui.section} aria-labelledby="quick">
        <h2 id="quick" className={ui.label}>
          Quick start
        </h2>
        <div className={styles.tiles}>
          <Link to="/play/x01" className={styles.tileMain}>
            <span className={styles.tileName}>X01</span>
            <span>New match</span>
          </Link>
          <Link to="/play/cricket" className={styles.tileMain}>
            <span className={styles.tileName}>Cricket</span>
            <span>New match</span>
          </Link>
          <Link to="/play/practice" className={styles.tileMain}>
            <span className={styles.tileName}>Practice</span>
            <span>Games</span>
          </Link>
          <Link to="/play/killer" className={styles.tileMain}>
            <span className={styles.tileName}>Killer</span>
            <span>Party game</span>
          </Link>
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
                <Link to={`/stats/${g.id}`} className={`${styles.resultText} ${styles.resultLink}`}>
                  {winner ? (
                    <>
                      <strong>{participantName(g.names, winner)}</strong>{' '}
                      <span className={ui.muted}>
                        {others.length > 0
                          ? `beat ${others.map((p) => participantName(g.names, p)).join(', ')}`
                          : `· ${gameShort(g)}`}
                      </span>
                    </>
                  ) : (
                    <>
                      <strong>Draw</strong>{' '}
                      <span className={ui.muted}>
                        · {g.participants.map((p) => participantName(g.names, p)).join(', ')} · {gameShort(g)}
                      </span>
                    </>
                  )}
                </Link>
                <span className={ui.muted}>{when(g.endedAt)}</span>
              </li>
            );
          })}
        </ol>
        <Link to="/stats/matches" className={ui.button}>
          All matches
        </Link>
      </section>
    </>
  );
}
