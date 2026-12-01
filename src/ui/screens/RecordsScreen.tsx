import { useMemo } from 'react';
import { Link } from 'react-router';
import { useProfile } from '../../data/hooks';
import { type PersonalRecord, GAME_LABELS, GAME_ORDER, personalRecords } from '../../engine';
import { Header } from '../components/Header';
import { StatsNav } from '../dashboard/StatsNav';
import { useStatsPlayer } from '../dashboard/useStatsPlayer';
import styles from '../dashboard/dashboard.module.css';
import { dateLabel } from '../history/HistoryScreen';
import ui from '../ui.module.css';
import { formatStat } from './ProfileScreen';

/** A player's personal bests, each with the date and a link to the match it was set in. */
export function RecordsScreen() {
  const { update, players, playerId, loading } = useStatsPlayer();
  const data = useProfile(playerId);
  const records = useMemo(
    () =>
      data
        ? personalRecords(
            playerId,
            data.entries.map((e) => e.game),
          )
        : [],
    [data, playerId],
  );

  const header = <Header title="Stats" />;
  if (loading) return header;
  const byGame = GAME_ORDER.map((k) => ({ key: k, rows: records.filter((r: PersonalRecord) => r.game === k) })).filter(
    (g) => g.rows.length > 0,
  );
  return (
    <>
      {header}
      <StatsNav />
      <section className={ui.section} aria-label="Whose records">
        <label className={styles.field}>
          <span className={ui.label}>Player</span>
          <select
            className={styles.select}
            aria-label="Player"
            value={playerId}
            onChange={(e) => update({ p: e.target.value })}
          >
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.archived ? ' (archived)' : ''}
              </option>
            ))}
          </select>
        </label>
        {players.length === 0 && <p style={{ margin: 0 }}>Add a player and finish a match to set records.</p>}
        {players.length > 0 && byGame.length === 0 && (
          <p style={{ margin: 0 }} data-testid="no-records">
            No records yet. Personal bests appear here once a match is finished.
          </p>
        )}
      </section>
      {byGame.map((g) => (
        <section key={g.key} className={ui.section} aria-label={GAME_LABELS[g.key]}>
          <h2 className={ui.label}>{GAME_LABELS[g.key]}</h2>
          {g.rows.map((r) => (
            <Link key={r.label} to={`/stats/${r.gameId}`} className={styles.recordRow}>
              <span className={styles.recordName}>{r.label}</span>
              <span className={styles.recordValue}>{formatStat(r)}</span>
              <span className={ui.muted}>{dateLabel(r.at)}</span>
              <span className={ui.muted} style={{ textAlign: 'right' }}>
                Open match
              </span>
            </Link>
          ))}
        </section>
      ))}
    </>
  );
}
