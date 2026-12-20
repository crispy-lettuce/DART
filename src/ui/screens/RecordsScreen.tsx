import { useMemo } from 'react';
import { Link } from 'react-router';
import { useProfiles } from '../../data/hooks';
import { type RecordLine, GAME_LABELS, GAME_ORDER, recordLines } from '../../engine';
import { Header } from '../components/Header';
import { AlsoShow } from '../dashboard/AlsoShow';
import { StatsNav } from '../dashboard/StatsNav';
import { useStatsPlayer } from '../dashboard/useStatsPlayer';
import styles from '../dashboard/dashboard.module.css';
import { dateLabel } from '../history/HistoryScreen';
import ui from '../ui.module.css';
import { formatStat } from './ProfileScreen';

/** How many other players can be shown beside the first. */
const MAX_OTHERS = 2;

/**
 * Personal bests, each with the date and a link to the match it was set in. One player to start
 * with; up to two more can be ticked to see their records on the same lines, the best marked.
 */
export function RecordsScreen() {
  const { update, players, playerId, others, setOthers, loading } = useStatsPlayer(MAX_OTHERS);
  const ids = [playerId, ...others];
  const idsKey = ids.join('|');
  const profiles = useProfiles(ids);
  const lines = useMemo(
    () =>
      profiles ? recordLines(ids.map((id, i) => ({ id, games: profiles[i]?.entries.map((e) => e.game) ?? [] }))) : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ids` is covered by its key
    [profiles, idsKey],
  );
  const names = ids.map((id) => players.find((p) => p.id === id)?.name ?? '?');
  const many = ids.length > 1;

  const header = <Header title="Stats" />;
  if (loading) return header;
  const byGame = GAME_ORDER.map((k) => ({ key: k, rows: lines.filter((r: RecordLine) => r.game === k) })).filter(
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
        <AlsoShow
          players={players}
          primary={playerId}
          chosen={others}
          max={MAX_OTHERS}
          onChange={setOthers}
          legend="Also show records for"
        />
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
          {g.rows.map((r) =>
            many ? (
              <div key={r.label} className={styles.recordGroup} data-testid="record-line">
                <span className={styles.recordName}>{r.label}</span>
                {r.cells.map((c, i) =>
                  c ? (
                    <Link
                      key={ids[i]}
                      to={`/stats/${c.gameId}`}
                      className={styles.recordCell}
                      aria-label={`${names[i]}: ${r.label} ${formatStat(c)}, ${dateLabel(c.at)}${r.best === i ? ', the best' : ''}. Open match`}
                    >
                      <span className={styles.recordWho}>{names[i]}</span>
                      <span className={styles.recordValue}>
                        {formatStat(c)}
                        {r.best === i && <span className={styles.recordBest}> best</span>}
                      </span>
                      <span className={ui.muted}>{dateLabel(c.at)}</span>
                    </Link>
                  ) : (
                    <div key={ids[i]} className={styles.recordCell}>
                      <span className={styles.recordWho}>{names[i]}</span>
                      <span className={styles.recordValue}>–</span>
                      <span className={ui.muted}>none yet</span>
                    </div>
                  ),
                )}
              </div>
            ) : (
              r.cells[0] && (
                <Link key={r.label} to={`/stats/${r.cells[0].gameId}`} className={styles.recordRow}>
                  <span className={styles.recordName}>{r.label}</span>
                  <span className={styles.recordValue}>{formatStat(r.cells[0])}</span>
                  <span className={ui.muted}>{dateLabel(r.cells[0].at)}</span>
                  <span className={ui.muted} style={{ textAlign: 'right' }}>
                    Open match
                  </span>
                </Link>
              )
            ),
          )}
        </section>
      ))}
    </>
  );
}
