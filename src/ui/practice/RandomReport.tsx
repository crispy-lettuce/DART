import type { GameRecord } from '../../data/db';
import { participantName } from '../../data/games';
import {
  type RandomAttempt,
  type RandomCheckoutState,
  describeRandomCheckout,
  label,
  randomCheckoutStats,
} from '../../engine';
import styles from '../history/history.module.css';
import ui from '../ui.module.css';
import { BracketTable, RandomStatsTable, randomResultLine } from './RandomStats';

const attemptText = (a: RandomAttempt): string =>
  a.visits
    .map((v) =>
      v.darts
        .filter((d) => !d.auto)
        .map((d) => (d.dart.multiplier === 0 ? 'M' : label(d.dart)))
        .join(' '),
    )
    .join(' · ');

/** Stats, finishes by bracket and an attempt-by-attempt scoresheet. */
export function RandomReport({
  state,
  names,
  rejected,
}: {
  state: RandomCheckoutState;
  names: string[];
  rejected: number;
}) {
  const points = state.settings.mode === 'points';
  return (
    <>
      <section className={ui.section} aria-labelledby="stats-h">
        <h2 id="stats-h" className={ui.label}>
          Stats
        </h2>
        <RandomStatsTable state={state} names={names} />
      </section>

      <section className={ui.section} aria-labelledby="brackets-h">
        <h2 id="brackets-h" className={ui.label}>
          Finished / attempts in each bracket
        </h2>
        <BracketTable state={state} names={names} />
      </section>

      <section className={ui.section} aria-labelledby="sheet-h">
        <h2 id="sheet-h" className={ui.label}>
          Attempts
        </h2>
        <table className={styles.sheet}>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Player</th>
              <th scope="col">Finish</th>
              <th scope="col">Darts</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {state.attempts.map((a, i) => (
              <tr key={i} className={a.success ? styles.checkoutRow : undefined}>
                <td className={ui.muted}>{i + 1}</td>
                <td>{names[a.participant] ?? '?'}</td>
                <td>{a.target}</td>
                <td className={styles.dartsCell}>{attemptText(a)}</td>
                <td className={styles.scored}>{a.success ? `✓ ${points ? `+${a.points}` : a.darts}` : '✗'}</td>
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
export function randomReportText(game: GameRecord, state: RandomCheckoutState, title: string): string {
  const names = game.participants.map((p) => participantName(game.names, p));
  const stats = randomCheckoutStats(state);
  const lines = [title, describeRandomCheckout(state.settings)];
  if (state.status === 'finished') lines.push(randomResultLine(state, names));
  lines.push('');
  names.forEach((n, i) => {
    const s = stats[i];
    lines.push(`${n}: ${s?.points ?? 0} points, finished ${s?.successes ?? 0}/${s?.attempts ?? 0}`);
  });
  lines.push('');
  state.attempts.forEach((a, i) => {
    lines.push(
      `${i + 1}. ${names[a.participant] ?? '?'} on ${a.target}: ${attemptText(a) || '–'} ${a.success ? `(finished in ${a.darts})` : '(failed)'}`,
    );
  });
  return lines.join('\n');
}
