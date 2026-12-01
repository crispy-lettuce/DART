import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useProfile } from '../../data/hooks';
import { type DashPeriod, periodWindow, previousWindow } from '../../data/periods';
import { type DashFilters, type DashRow, type GameKey, GAME_LABELS, dashboard } from '../../engine';
import type { FinishRule } from '../../engine';
import { Header } from '../components/Header';
import { Segmented } from '../components/Segmented';
import { Sparkline, TrendChart } from '../dashboard/TrendChart';
import { StatsNav } from '../dashboard/StatsNav';
import { useStatsPlayer } from '../dashboard/useStatsPlayer';
import styles from '../dashboard/dashboard.module.css';
import ui from '../ui.module.css';
import { formatStat } from './ProfileScreen';

const PERIODS: { value: DashPeriod; label: string }[] = [
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Dates' },
];

const FINISH: { value: FinishRule | ''; label: string }[] = [
  { value: '', label: 'Any finish' },
  { value: 'double', label: 'Double out' },
  { value: 'master', label: 'Master out' },
  { value: 'straight', label: 'Straight out' },
];

const monthName = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const dayName = (ms: number) =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** 2026-06-03 for an <input type="date">, in local time. */
const toInput = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const fromInput = (v: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : null;
};

function windowLabel(period: DashPeriod, w: { from: number; to: number }): string {
  if (period === 'all') return 'All time';
  if (period === 'month') return monthName(w.from);
  if (period === 'year') return String(new Date(w.from).getFullYear());
  return `${dayName(w.from)} – ${dayName(w.to - 1)}`;
}

function change(row: DashRow): { text: string; label: string } | null {
  if (row.value === null || row.previous === null || row.value === row.previous) return null;
  const diff = row.value - row.previous;
  const up = diff > 0;
  const better = up !== row.lowerIsBetter;
  const shown = formatStat({ value: Math.abs(diff), format: row.format });
  return {
    text: `${up ? '▲' : '▼'} ${shown}`,
    label: `${up ? 'up' : 'down'} ${shown} on the period before, ${better ? 'better' : 'worse'}`,
  };
}

function Eye({ on }: { on: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" fill={on ? 'currentColor' : 'none'} />
      {!on && <path d="M4 20 20 4" />}
    </svg>
  );
}

/** The Stats tab: a player's statistics for one kind of game, over time, with filters and a chart. */
export function DashboardScreen() {
  const { params, update, players, playerId, loading } = useStatsPlayer();
  const data = useProfile(playerId);
  // The clock is read once, when the screen opens, so the windows are steady while it is on screen.
  const [now] = useState(() => Date.now());

  const period = (['month', 'year', 'all', 'custom'] as const).find((p) => p === params.get('per')) ?? 'month';
  const offset = Math.min(0, Number(params.get('o')) || 0);
  const custom = useMemo(() => {
    const from = fromInput(params.get('from') ?? '');
    const to = fromInput(params.get('to') ?? '');
    return from !== null && to !== null && to >= from ? { from, to: to + 86_400_000 } : undefined;
  }, [params]);

  const games = useMemo(() => data?.entries.map((e) => e.game) ?? [], [data]);
  const win = useMemo(() => periodWindow(period, offset, now, custom), [period, offset, now, custom]);
  const prev = useMemo(() => previousWindow(period, offset, now, custom), [period, offset, now, custom]);

  const startRaw = Number(params.get('sc'));
  const finishRaw = FINISH.find((f) => f.value !== '' && f.value === params.get('fr'))?.value ?? null;

  // The kinds of game this player has finished, to choose from; the one in the link if it is one of them.
  const kinds = useMemo(
    () => dashboard(playerId, games, { game: 'x01', startScore: null, finishRule: null }, win, null),
    [playerId, games, win],
  );
  const wanted = params.get('g');
  const game: GameKey = kinds.available.find((k) => k === wanted) ?? kinds.available[0] ?? 'x01';
  const startScore = game === 'x01' && startRaw > 0 ? startRaw : null;
  const finishRule = game === 'x01' ? (finishRaw as FinishRule | null) : null;
  const d = useMemo(
    () => dashboard(playerId, games, { game, startScore, finishRule }, win, prev),
    [playerId, games, game, startScore, finishRule, win, prev],
  );
  const filters: DashFilters = { game, startScore, finishRule };

  const rows = d.rows;
  const selected =
    rows.find((r) => r.id === params.get('s') && r.points.length > 0) ?? rows.find((r) => r.points.length > 0);
  const earliest = games.reduce((m, g) => Math.min(m, g.endedAt), Number.POSITIVE_INFINITY);

  const header = <Header title="Stats" />;
  if (loading) return header;
  if (players.length === 0) {
    return (
      <>
        {header}
        <StatsNav />
        <section className={ui.section}>
          <p style={{ margin: 0 }}>Add a player and finish a match to see statistics.</p>
          <Link to="/more/players" className={ui.button}>
            Players
          </Link>
        </section>
      </>
    );
  }

  const o = d.record;
  const total = o.wins + o.losses + o.draws;
  const periodText = windowLabel(period, win);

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
              onChange={(e) => update({ p: e.target.value, g: null, s: null, sc: null, fr: null })}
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
              disabled={kinds.available.length === 0}
              onChange={(e) => update({ g: e.target.value, s: null, sc: null, fr: null })}
            >
              {kinds.available.length === 0 && <option value="x01">No games yet</option>}
              {kinds.available.map((k) => (
                <option key={k} value={k}>
                  {GAME_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {game === 'x01' && kinds.available.includes('x01') && (
          <div className={styles.pickers}>
            <label className={styles.field}>
              <span className={ui.label}>Start score</span>
              <select
                className={styles.select}
                aria-label="Start score"
                value={filters.startScore === null ? '' : String(filters.startScore)}
                onChange={(e) => update({ sc: e.target.value || null, s: null })}
              >
                <option value="">Any start score</option>
                {d.startScores.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={ui.label}>Finish</span>
              <select
                className={styles.select}
                aria-label="Finish"
                value={filters.finishRule ?? ''}
                onChange={(e) => update({ fr: e.target.value || null, s: null })}
              >
                {FINISH.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <Segmented<DashPeriod>
          label="Period"
          value={period}
          options={PERIODS}
          onChange={(v) => update({ per: v, o: null })}
        />
        {(period === 'month' || period === 'year') && (
          <div className={styles.stepper}>
            <button
              type="button"
              aria-label={period === 'month' ? 'Previous month' : 'Previous year'}
              disabled={win.from <= earliest}
              onClick={() => update({ o: String(offset - 1) })}
            >
              ‹
            </button>
            <span className={styles.stepperLabel} data-testid="period-label">
              {periodText}
            </span>
            <button
              type="button"
              aria-label={period === 'month' ? 'Next month' : 'Next year'}
              disabled={offset >= 0}
              onClick={() => update({ o: String(offset + 1) })}
            >
              ›
            </button>
          </div>
        )}
        {period === 'custom' && (
          <div className={styles.dates}>
            <label className={styles.field}>
              <span className={ui.label}>From</span>
              <input
                type="date"
                className={styles.select}
                value={params.get('from') ?? toInput(now - 30 * 86_400_000)}
                max={params.get('to') ?? toInput(now)}
                onChange={(e) => update({ from: e.target.value, to: params.get('to') ?? toInput(now) })}
              />
            </label>
            <label className={styles.field}>
              <span className={ui.label}>To</span>
              <input
                type="date"
                className={styles.select}
                value={params.get('to') ?? toInput(now)}
                min={params.get('from') ?? undefined}
                onChange={(e) =>
                  update({ to: e.target.value, from: params.get('from') ?? toInput(now - 30 * 86_400_000) })
                }
              />
            </label>
          </div>
        )}
      </section>

      {kinds.available.length === 0 ? (
        <section className={ui.section}>
          <p style={{ margin: 0 }}>No finished matches yet. Statistics appear here once a match is finished.</p>
        </section>
      ) : (
        <>
          <section className={ui.section} aria-label="Results">
            <h2 className={ui.label}>
              {GAME_LABELS[game]} · {periodText}
            </h2>
            {o.played === 0 ? (
              <p style={{ margin: 0 }} data-testid="empty-period">
                No finished {GAME_LABELS[game]} matches in this period.
              </p>
            ) : total === 0 ? (
              <p style={{ margin: 0 }} data-testid="played">
                {o.played} {o.played === 1 ? 'session' : 'sessions'}
              </p>
            ) : (
              <>
                <div
                  className={styles.bar}
                  role="img"
                  aria-label={`${o.wins} won, ${o.losses} lost${o.draws > 0 ? `, ${o.draws} drawn` : ''}`}
                >
                  {o.wins > 0 && <span className={styles.barWin} style={{ flex: o.wins }} />}
                  {o.draws > 0 && <span className={styles.barDraw} style={{ flex: o.draws }} />}
                  {o.losses > 0 && <span className={styles.barLoss} style={{ flex: o.losses }} />}
                </div>
                <div className={styles.barLabels} data-testid="record">
                  <span>Won {o.wins}</span>
                  {o.draws > 0 && <span>Drawn {o.draws}</span>}
                  <span>Lost {o.losses}</span>
                </div>
              </>
            )}
          </section>

          {selected && (
            <section className={ui.section} aria-label="Trend">
              <h2 className={ui.label}>{selected.label}</h2>
              <TrendChart
                points={selected.points}
                label={selected.label}
                kind={selected.format}
                format={(n) => formatStat({ value: n, format: selected.format })}
                previous={selected.previous}
              />
            </section>
          )}

          {rows.length > 0 && o.played > 0 && (
            <section className={ui.section} aria-label="Statistics">
              <h2 className={ui.label}>Statistics</h2>
              <ul className={styles.rows}>
                {rows.map((r) => {
                  const c = change(r);
                  const shown = selected?.id === r.id;
                  return (
                    <li key={r.id} className={styles.statRow} data-selected={shown ? 'true' : undefined}>
                      <span className={styles.statName}>{r.label}</span>
                      <Sparkline points={r.points} />
                      <span className={styles.statFigures}>
                        <span className={styles.statValue}>{formatStat(r)}</span>
                        {c ? (
                          <span className={styles.delta} aria-label={c.label}>
                            {c.text}
                          </span>
                        ) : r.previous !== null ? (
                          <span className={styles.delta}>same as before</span>
                        ) : null}
                      </span>
                      <button
                        type="button"
                        className={styles.eye}
                        aria-pressed={shown}
                        aria-label={`Show ${r.label} on the chart`}
                        disabled={r.points.length === 0}
                        onClick={() => update({ s: r.id })}
                      >
                        <Eye on={shown} />
                      </button>
                    </li>
                  );
                })}
              </ul>
              {prev && rows.some((r) => r.previous !== null) && (
                <p className={ui.muted} style={{ margin: 0 }}>
                  ▲ ▼ compare with {windowLabel(period, prev)}.
                </p>
              )}
            </section>
          )}

          {d.headToHead.length > 0 && (
            <section className={ui.section} aria-label="Head to head">
              <h2 className={ui.label}>Head to head · {periodText}</h2>
              {d.headToHead.slice(0, 5).map((h) => (
                <Link
                  key={h.opponentId}
                  to={`/stats/compare?a=${playerId}&b=${h.opponentId}`}
                  className={styles.rival}
                  aria-label={`${h.name}: won ${h.won}, lost ${h.lost}. Compare`}
                >
                  <strong>{h.name}</strong>
                  <span>
                    {h.won}–{h.lost}
                    {h.drawn > 0 ? `–${h.drawn}` : ''} <span className={styles.muted}>from {h.played}</span>
                  </span>
                </Link>
              ))}
            </section>
          )}
        </>
      )}
    </>
  );
}
