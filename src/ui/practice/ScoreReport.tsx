import type { GameRecord } from '../../data/db';
import { participantName } from '../../data/games';
import { type ScoreState, describeScore, scoreStats } from '../../engine';
import styles from '../history/history.module.css';
import ui from '../ui.module.css';
import { ScoreStatsTable, scoreResultLine } from './ScoreStats';

/** Stats and a visit-by-visit scoresheet. */
export function ScoreReport({ state, names, rejected }: { state: ScoreState; names: string[]; rejected: number }) {
  // One row per round, one column per player.
  const rounds = Array.from({ length: state.round + (state.status === 'finished' ? 0 : 1) }, (_, r) =>
    names.map((_, p) => state.visits.find((v) => v.round === r && v.participant === p)?.total ?? null),
  ).filter((row) => row.some((t) => t !== null));
  return (
    <>
      <section className={ui.section} aria-labelledby="stats-h">
        <h2 id="stats-h" className={ui.label}>
          Stats
        </h2>
        <ScoreStatsTable state={state} names={names} />
      </section>

      <section className={ui.section} aria-labelledby="sheet-h">
        <h2 id="sheet-h" className={ui.label}>
          Visits
        </h2>
        <table className={styles.sheet}>
          <thead>
            <tr>
              <th scope="col">#</th>
              {names.map((n, i) => (
                <th key={n + String(i)} scope="col">
                  {n}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rounds.map((row, r) => (
              <tr key={r}>
                <td className={ui.muted}>{r + 1}</td>
                {row.map((t, i) => (
                  <td key={i} className={styles.scored}>
                    {t ?? ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {rejected > 0 && (
          <p className={ui.error} role="alert" style={{ margin: 0 }}>
            Some saved entries don&rsquo;t fit the rules and are ignored.
          </p>
        )}
      </section>
    </>
  );
}

/** A plain-text report, for sharing. */
export function scoreReportText(game: GameRecord, state: ScoreState, title: string): string {
  const names = game.participants.map((p) => participantName(game.names, p));
  const stats = scoreStats(state);
  const lines = [title, describeScore(state.settings)];
  if (state.status === 'finished') lines.push(scoreResultLine(state, names));
  lines.push('');
  names.forEach((n, i) => {
    const s = stats[i];
    lines.push(`${n}: total ${s?.total ?? 0}, average ${s?.average?.toFixed(1) ?? '–'}, best ${s?.best ?? '–'}`);
  });
  lines.push('');
  state.visits.forEach((v, i) => lines.push(`${i + 1}. ${names[v.participant] ?? '?'}: ${v.total}`));
  return lines.join('\n');
}
