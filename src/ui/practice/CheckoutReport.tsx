import type { GameRecord } from '../../data/db';
import { participantName } from '../../data/games';
import { type CheckoutAttempt, type CheckoutState, checkoutStats, describeCheckout, label } from '../../engine';
import styles from '../history/history.module.css';
import ui from '../ui.module.css';
import { CheckoutStatsTable, checkoutResultLine } from './CheckoutStats';

/** The darts of an attempt, a visit at a time: "T20 T11 D14", "M M M · D20". */
const attemptText = (a: CheckoutAttempt): string =>
  a.visits
    .map((v) =>
      v.darts
        .filter((d) => !d.auto)
        .map((d) => (d.dart.multiplier === 0 ? 'M' : label(d.dart)))
        .join(' '),
    )
    .join(' · ');

/** Stats and an attempt-by-attempt scoresheet. */
export function CheckoutReport({
  state,
  names,
  rejected,
}: {
  state: CheckoutState;
  names: string[];
  rejected: number;
}) {
  return (
    <>
      <section className={ui.section} aria-labelledby="stats-h">
        <h2 id="stats-h" className={ui.label}>
          Stats
        </h2>
        <CheckoutStatsTable state={state} names={names} />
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
              <th scope="col">Target</th>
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
                <td className={styles.scored}>{a.success ? `✓ ${a.darts}` : '✗'}</td>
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
export function checkoutReportText(game: GameRecord, state: CheckoutState, title: string): string {
  const names = game.participants.map((p) => participantName(game.names, p));
  const stats = checkoutStats(state);
  const lines = [title, describeCheckout(state.settings)];
  if (state.status === 'finished') lines.push(checkoutResultLine(state, names));
  lines.push('');
  names.forEach((n, i) => {
    const s = stats[i];
    lines.push(
      `${n}: highest ${s?.highest ?? '–'}, finished ${s?.successes ?? 0}/${s?.attempts ?? 0}, best streak ${s?.bestStreak ?? 0}`,
    );
  });
  lines.push('');
  state.attempts.forEach((a, i) => {
    lines.push(
      `${i + 1}. ${names[a.participant] ?? '?'} on ${a.target}: ${attemptText(a) || '–'} ${a.success ? `(finished in ${a.darts})` : '(failed)'}`,
    );
  });
  return lines.join('\n');
}
