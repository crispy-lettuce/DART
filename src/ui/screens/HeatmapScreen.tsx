import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useProfile } from '../../data/hooks';
import { GAME_LABELS, GAME_ORDER, type GameKey, dartSpots, gameKey, heatCells, summariseSpots } from '../../engine';
import { BoardArt } from '../board/BoardArt';
import { VIEW } from '../board/geometry';
import { Header } from '../components/Header';
import styles from '../dashboard/dashboard.module.css';
import { PeriodControls, usePeriod } from '../dashboard/period';
import { StatsNav } from '../dashboard/StatsNav';
import { useStatsPlayer } from '../dashboard/useStatsPlayer';
import ui from '../ui.module.css';

/** Beyond this many darts, single darts are hidden until asked for: the density says more. */
const MANY = 150;
const CELL = 6;
const RADIUS = 12;

/** Where a player's darts have landed, over every match with positions in the period and kind of game chosen. */
export function HeatmapScreen() {
  const { params, update, players, playerId, loading } = useStatsPlayer();
  const data = useProfile(playerId);
  const { now, period, offset, win, label } = usePeriod(params);
  const [showDarts, setShowDarts] = useState<boolean | null>(null);
  const blur = useId();

  const games = useMemo(() => data?.entries.map((e) => e.game) ?? [], [data]);
  const earliest = games.reduce((m, g) => Math.min(m, g.endedAt), Number.POSITIVE_INFINITY);
  const kinds = useMemo(() => GAME_ORDER.filter((k) => games.some((g) => gameKey(g.state) === k)), [games]);
  const wanted = params.get('g');
  const game: GameKey | '' = kinds.find((k) => k === wanted) ?? '';

  const { spots, matches } = useMemo(() => {
    const inScope = games.filter(
      (g) =>
        g.endedAt >= win.from &&
        g.endedAt < win.to &&
        g.state.status === 'finished' &&
        (game === '' || gameKey(g.state) === game),
    );
    const per = inScope.map((g) => dartSpots(g.state, playerId));
    return { spots: per.flat(), matches: per.filter((p) => p.length > 0).length };
  }, [games, win, game, playerId]);
  const cells = useMemo(() => heatCells(spots, CELL, RADIUS), [spots]);
  const summary = useMemo(() => summariseSpots(spots), [spots]);
  const dots = showDarts ?? spots.length <= MANY;

  const header = <Header title="Stats" />;
  if (loading) return header;
  const name = players.find((p) => p.id === playerId)?.name ?? 'the player';
  return (
    <>
      {header}
      <StatsNav />
      <section className={ui.section} aria-label="What to show">
        <div className={styles.pickers}>
          <label className={styles.field}>
            <span className={ui.label}>Player</span>
            <select
              className={styles.select}
              aria-label="Player"
              value={playerId}
              onChange={(e) => update({ p: e.target.value, g: null })}
            >
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.archived ? ' (archived)' : ''}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            <span className={ui.label}>Game</span>
            <select
              className={styles.select}
              aria-label="Game"
              value={game}
              onChange={(e) => update({ g: e.target.value || null })}
            >
              <option value="">All games</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {GAME_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <PeriodControls
          params={params}
          update={update}
          now={now}
          period={period}
          offset={offset}
          win={win}
          label={label}
          earliest={earliest}
        />
      </section>

      {spots.length === 0 ? (
        <section className={ui.section}>
          <p style={{ margin: 0 }} data-testid="no-spots">
            No darts with a position in this period. Darts have a position when they are entered on the dartboard (in a
            match, choose dart by dart, then the board icon); darts entered with the grid or the keypad don&rsquo;t.
          </p>
          <Link to="/play" className={ui.button}>
            Play
          </Link>
        </section>
      ) : (
        <>
          <section className={ui.section} aria-label="Heatmap">
            <h2 className={ui.label}>
              {name} · {game === '' ? 'All games' : GAME_LABELS[game]} · {label}
            </h2>
            <svg
              className={styles.heatBoard}
              viewBox={`${-VIEW} ${-VIEW} ${VIEW * 2} ${VIEW * 2}`}
              role="img"
              aria-label={`Heatmap of where ${name}'s darts landed: ${spots.length} darts from ${matches} ${matches === 1 ? 'match' : 'matches'}`}
              data-testid="heatmap-all"
            >
              <BoardArt />
              <defs>
                <filter id={blur} x="-10%" y="-10%" width="120%" height="120%">
                  <feGaussianBlur stdDeviation="3.2" />
                </filter>
              </defs>
              <g filter={`url(#${blur})`}>
                {cells.map((c, i) => (
                  <rect
                    key={i}
                    x={c.x - CELL / 2}
                    y={-c.y - CELL / 2}
                    width={CELL}
                    height={CELL}
                    className={styles.heatCell}
                    style={{ fillOpacity: 0.2 + 0.7 * c.w }}
                  />
                ))}
              </g>
              {dots && spots.map((p, i) => <circle key={i} cx={p.x} cy={-p.y} r={2.2} className={styles.heatDot} />)}
            </svg>
            <p className={ui.muted} style={{ margin: 0 }} data-testid="heatmap-all-count">
              {spots.length} {spots.length === 1 ? 'dart' : 'darts'} with a position, from {matches}{' '}
              {matches === 1 ? 'match' : 'matches'}. Darker means more darts.
            </p>
            <button type="button" className={styles.linkButton} aria-pressed={dots} onClick={() => setShowDarts(!dots)}>
              {dots ? 'Hide each dart' : 'Show each dart'}
            </button>
          </section>
          <section className={ui.section} aria-label="Most hit">
            <h2 className={ui.label}>Most hit</h2>
            <ul className={styles.rows}>
              {summary.top.map((t) => (
                <li key={t.label} className={styles.hitRow}>
                  <strong>{t.label}</strong>
                  <span>
                    {t.count} <span className={styles.muted}>of {summary.count}</span>
                  </span>
                </li>
              ))}
              <li className={styles.hitRow}>
                <strong>Missed the board or scored nothing</strong>
                <span>{summary.misses}</span>
              </li>
            </ul>
          </section>
        </>
      )}
    </>
  );
}
