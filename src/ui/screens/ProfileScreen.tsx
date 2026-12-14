import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useProfile } from '../../data/hooks';
import { matchTitle, scoreLine } from '../../data/history';
import { type GameSection, type Period, type ProfileStat, buildProfile, clockText, inPeriod } from '../../engine';
import { Header } from '../components/Header';
import { Segmented } from '../components/Segmented';
import { dateLabel } from '../history/HistoryScreen';
import ui from '../ui.module.css';
import { gameLabel } from '../../data/history';
import styles from './ProfileScreen.module.css';
import { doubleLabel } from '../components/DoubleSelect';

const PERIODS: { value: Period; label: string }[] = [
  { value: 'all', label: 'All time' },
  { value: 'year', label: 'Past year' },
  { value: 'month', label: 'Past 30 days' },
];

/** A statistic as it is shown: "167.00", "62.5%", "21 darts", "4:12", or a dash when there is nothing to show. */
export function formatStat(s: Pick<ProfileStat, 'value' | 'format'>): string {
  if (s.value === null) return '–';
  switch (s.format) {
    case 'int':
      return String(Math.round(s.value));
    case 'dec1':
      return s.value.toFixed(1);
    case 'dec2':
      return s.value.toFixed(2);
    case 'pct':
      return `${s.value.toFixed(1)}%`;
    case 'darts':
      return `${Math.round(s.value)} ${Math.round(s.value) === 1 ? 'dart' : 'darts'}`;
    case 'time':
      return clockText(s.value * 1000);
  }
}

const record = (s: Pick<GameSection, 'wins' | 'losses' | 'draws'>): string =>
  s.wins + s.losses + s.draws === 0 ? '' : `${s.wins}–${s.losses}${s.draws > 0 ? `–${s.draws}` : ''}`;

export function ProfileScreen() {
  const { id = '' } = useParams();
  const data = useProfile(id);
  const [period, setPeriod] = useState<Period>('all');
  // The clock is read once, when the screen opens, so the periods are steady while it is on screen.
  const [now] = useState(() => Date.now());

  if (data === undefined) return <Header title="Profile" back="/more/players" />;
  if (data === null) {
    return (
      <>
        <Header title="Profile" back="/more/players" />
        <section className={ui.section}>
          <p style={{ margin: 0 }}>That player isn&rsquo;t on this device.</p>
          <Link to="/more/players" className={ui.button}>
            Players
          </Link>
        </section>
      </>
    );
  }

  const { player, entries } = data;
  const inside = inPeriod(
    entries.map((e) => e.game),
    period,
    now,
  );
  const profile = buildProfile(player.id, inside);
  const keep = new Set(inside.map((g) => g.id));
  const recent = entries.filter((e) => keep.has(e.game.id)).slice(0, 10);
  const subtitle = [
    player.archived ? 'Archived' : null,
    player.preferredDouble ? `Prefers ${doubleLabel(player.preferredDouble)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <Header title={player.name} back="/more/players" />
      {subtitle && (
        <p className={ui.muted} style={{ margin: '0 var(--gutter)' }}>
          {subtitle}
        </p>
      )}

      <section className={ui.section} aria-label="Period">
        <Segmented<Period> label="Period" value={period} onChange={setPeriod} options={PERIODS} />
        <Link to={`/stats/compare?a=${encodeURIComponent(player.id)}`} className={ui.button}>
          Compare {player.name} with…
        </Link>
      </section>

      {entries.length === 0 ? (
        <section className={ui.section}>
          <p style={{ margin: 0 }}>No finished matches yet.</p>
          <p className={ui.muted} style={{ margin: 0 }}>
            Finished matches played with {player.name} as a saved player appear here. Guests don&rsquo;t get a profile.
          </p>
        </section>
      ) : (
        <>
          <section className={ui.section} aria-label="Overview">
            <div className={styles.tiles}>
              <div className={styles.tile}>
                <span className={styles.tileValue} data-testid="matches">
                  {profile.played}
                </span>
                <span className={ui.label}>Matches</span>
              </div>
              <div className={styles.tile}>
                <span className={styles.tileValue} data-testid="wins">
                  {profile.wins}
                </span>
                <span className={ui.label}>Wins</span>
              </div>
              <div className={styles.tile}>
                <span className={styles.tileValue} data-testid="losses">
                  {profile.losses}
                </span>
                <span className={ui.label}>Losses{profile.draws > 0 ? ` · ${profile.draws} drawn` : ''}</span>
              </div>
              <div className={styles.tile}>
                <span className={styles.tileValue} data-testid="winrate">
                  {profile.winRate === null ? '–' : `${profile.winRate.toFixed(0)}%`}
                </span>
                <span className={ui.label}>Win rate</span>
              </div>
            </div>
            <p className={ui.muted} style={{ margin: 0 }}>
              Finished matches only. Wins and losses count matches with two or more players; abandoned and unfinished
              matches are left out.
            </p>
          </section>

          {profile.played === 0 && (
            <section className={ui.section}>
              <p style={{ margin: 0 }}>No finished matches in this period.</p>
            </section>
          )}

          {profile.sections.map((s) => (
            <section key={s.key} className={ui.section} aria-labelledby={`game-${s.key}`}>
              <div className={styles.gameHead}>
                <h2 id={`game-${s.key}`} className={styles.gameTitle}>
                  {s.label}
                </h2>
                <span className={ui.muted}>
                  {s.played} played{record(s) ? ` · ${record(s)}` : ''}
                </span>
              </div>
              <table className={styles.statTable} aria-label={`${s.label} statistics`}>
                <tbody>
                  {s.stats.map((st) => (
                    <tr key={st.id}>
                      <th scope="row">{st.label}</th>
                      <td>{formatStat(st)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}

          {profile.headToHead.length > 0 && (
            <section className={ui.section} aria-labelledby="h2h">
              <h2 id="h2h" className={styles.gameTitle}>
                Head to head
              </h2>
              <table className={styles.statTable}>
                <thead>
                  <tr>
                    <th scope="col">Against</th>
                    <th scope="col">Played</th>
                    <th scope="col">Won</th>
                    <th scope="col">Lost</th>
                    <th scope="col">Drawn</th>
                  </tr>
                </thead>
                <tbody>
                  {profile.headToHead.map((h) => (
                    <tr key={h.opponentId}>
                      <th scope="row">{h.name}</th>
                      <td>{h.played}</td>
                      <td>{h.won}</td>
                      <td>{h.lost}</td>
                      <td>{h.drawn}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {recent.length > 0 && (
            <section className={ui.section} aria-labelledby="recent-h">
              <h2 id="recent-h" className={styles.gameTitle}>
                Recent matches
              </h2>
              <ul className={styles.recent}>
                {recent.map(({ record: g, game }) => {
                  const mine = g.participants.find((p) => p.members.some((m) => m.id === player.id));
                  const result =
                    g.participants.length < 2
                      ? ''
                      : g.winner === undefined
                        ? 'Draw'
                        : g.winner === mine?.id
                          ? 'Won'
                          : 'Lost';
                  return (
                    <li key={g.id}>
                      <Link to={`/stats/${g.id}`} className={styles.recentItem}>
                        <span className={styles.recentTop}>
                          <span className={styles.recentTitle}>{matchTitle(g)}</span>
                          <span className={result === 'Won' ? styles.won : ui.muted}>{result}</span>
                        </span>
                        <span className={ui.muted}>
                          {dateLabel(g.endedAt ?? g.updatedAt)} · {gameLabel(g)} · {scoreLine(game.state)}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}
