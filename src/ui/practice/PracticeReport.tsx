import type { GameRecord } from '../../data/db';
import { participantName } from '../../data/games';
import { type PracticeState, type PracticeVisit, describePractice, label, practiceStats } from '../../engine';
import styles from '../history/history.module.css';
import ui from '../ui.module.css';
import { PracticeStatsTable, TargetTable, resultLine } from './PracticeStats';
import { aimShort } from './text';

const visitText = (v: PracticeVisit): string =>
  v.darts
    .filter((d) => !d.auto)
    .map((d) => (d.dart.multiplier === 0 ? 'Miss' : label(d.dart)))
    .join(' ');

/** Stats, hits at each target and a visit-by-visit scoresheet of a practice session. */
export function PracticeReport({
  state,
  names,
  rejected,
}: {
  state: PracticeState;
  names: string[];
  rejected: number;
}) {
  const bobs = state.kind === 'bobs27';
  return (
    <>
      <section className={ui.section} aria-labelledby="stats-h">
        <h2 id="stats-h" className={ui.label}>
          Stats
        </h2>
        <PracticeStatsTable state={state} names={names} />
      </section>

      <section className={ui.section} aria-labelledby="targets-h">
        <h2 id="targets-h" className={ui.label}>
          Hits / darts at each {state.kind === 'atc' ? 'number' : 'double'}
        </h2>
        <TargetTable state={state} names={names} />
      </section>

      <section className={ui.section} aria-labelledby="sheet-h">
        <h2 id="sheet-h" className={ui.label}>
          Scoresheet
        </h2>
        <table className={styles.sheet}>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Player</th>
              <th scope="col">At</th>
              <th scope="col">Darts</th>
              <th scope="col">{bobs ? 'Score' : 'Hits'}</th>
            </tr>
          </thead>
          <tbody>
            {state.visits.map((v, i) => (
              <tr key={i} className={v.finished ? styles.checkoutRow : undefined}>
                <td className={ui.muted}>{i + 1}</td>
                <td>{names[v.participant] ?? '?'}</td>
                <td>{aimShort(state.kind, v.darts[0]?.aim ?? null)}</td>
                <td className={styles.dartsCell}>{visitText(v)}</td>
                <td className={styles.scored}>
                  {bobs ? `${v.delta > 0 ? '+' : '−'}${Math.abs(v.delta)}` : v.hits}
                  {v.finished && <span className={styles.tag}> ✓</span>}
                </td>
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
export function practiceReportText(game: GameRecord, state: PracticeState, title: string): string {
  const names = game.participants.map((p) => participantName(game.names, p));
  const stats = practiceStats(state);
  const lines = [title, describePractice(state.kind, state.settings)];
  if (state.status === 'finished') lines.push(resultLine(state, names));
  lines.push('');
  names.forEach((n, i) => {
    const s = stats[i];
    const parts =
      state.kind === 'bobs27'
        ? [`score ${s?.score ?? 0}`]
        : [s?.finishedDarts === null || !s ? 'not finished' : `${s.finishedDarts} darts to finish`];
    parts.push(`${s?.completed ?? 0}/${state.sequence.length} done`, `${s?.hits ?? 0}/${s?.darts ?? 0} darts hit`);
    lines.push(`${n}: ${parts.join(', ')}`);
  });
  lines.push('');
  state.visits.forEach((v, i) => {
    const at = aimShort(state.kind, v.darts[0]?.aim ?? null);
    const result = state.kind === 'bobs27' ? ` → ${v.delta > 0 ? '+' : '−'}${Math.abs(v.delta)}` : '';
    lines.push(`${i + 1}. ${names[v.participant] ?? '?'} at ${at}: ${visitText(v) || '–'}${result}`);
  });
  return lines.join('\n');
}
