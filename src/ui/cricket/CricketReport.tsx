import { participantName } from '../../data/games';
import type { GameRecord } from '../../data/db';
import {
  type CricketState,
  type CricketVisit,
  cricketStats,
  describeCricket,
  describeFormat,
  label,
} from '../../engine';
import styles from '../history/history.module.css';
import { legHeading } from '../history/text';
import ui from '../ui.module.css';
import { CricketStatsTable } from './CricketStats';

/** The darts of a visit as text: "T20 S19 –" (misses added by Submit are left out). */
export function cricketVisitText(v: CricketVisit): string {
  return v.darts
    .filter((d) => !d.auto)
    .map((d) => (d.dart.multiplier === 0 ? 'Miss' : label(d.dart)))
    .join(' ');
}

const pointsOf = (v: CricketVisit) => v.darts.reduce((n, d) => n + d.points, 0);

/** Stats and a visit-by-visit scoresheet of a Cricket match. Cricket visits can't be edited yet. */
export function CricketReport({
  state,
  names,
  people,
  rejected,
}: {
  state: CricketState;
  names: string[];
  people?: Record<string, string>;
  rejected: number;
}) {
  const scoring = state.settings.scoring !== 'noscore';
  return (
    <>
      <section className={ui.section} aria-labelledby="stats-h">
        <h2 id="stats-h" className={ui.label}>
          Stats
        </h2>
        <CricketStatsTable state={state} names={names} {...(people ? { people } : {})} />
      </section>

      <section className={ui.section} aria-labelledby="sheet-h">
        <h2 id="sheet-h" className={ui.label}>
          Scoresheet
        </h2>
        {state.legs.map((leg, li) => (
          <div key={li} className={styles.leg}>
            <h3 className={styles.legHeading}>{legHeading(state, li, names)}</h3>
            <table className={styles.sheet}>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Player</th>
                  <th scope="col">Darts</th>
                  <th scope="col">Marks</th>
                  {scoring && <th scope="col">Points</th>}
                </tr>
              </thead>
              <tbody>
                {leg.visits.map((v, vi) => (
                  <tr key={vi} className={v.won ? styles.checkoutRow : undefined}>
                    <td className={ui.muted}>{vi + 1}</td>
                    <td>
                      {(state.participants[v.participant]?.members.length ?? 1) > 1 && people
                        ? (people[v.thrower] ?? '?')
                        : (names[v.participant] ?? '?')}
                    </td>
                    <td className={styles.dartsCell}>{cricketVisitText(v)}</td>
                    <td className={styles.scored}>
                      {v.marks}
                      {v.won && <span className={styles.tag}> ✓</span>}
                    </td>
                    {scoring && <td className={ui.muted}>{pointsOf(v) || ''}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        {rejected > 0 && (
          <p className={ui.error} role="alert" style={{ margin: 0 }}>
            Some saved entries don&rsquo;t fit the rules and are ignored.
          </p>
        )}
      </section>
    </>
  );
}

/** A plain-text report of a Cricket match, for sharing. */
export function cricketReportText(game: GameRecord, state: CricketState, title: string): string {
  const names = game.participants.map((p) => participantName(game.names, p));
  const stats = cricketStats(state).participants;
  const lines: string[] = [title, `${describeCricket(state.settings)} · ${describeFormat(state.settings.format)}`];
  if (state.score.winner !== null) lines.push(`Winner: ${names[state.score.winner] ?? '?'}`);
  lines.push('');
  names.forEach((n, i) => {
    const s = stats[i];
    lines.push(`${n}: ${s?.mpr === null || !s ? '–' : s.mpr.toFixed(2)} marks per round, ${s?.marks ?? 0} marks`);
  });
  state.legs.forEach((leg, i) => {
    lines.push('', legHeading(state, i, names));
    leg.visits.forEach((v, j) => {
      const pts = pointsOf(v);
      lines.push(
        `${j + 1}. ${names[v.participant] ?? '?'}: ${cricketVisitText(v) || '–'} · ${v.marks} mark${v.marks === 1 ? '' : 's'}${pts ? ` · ${pts} pts` : ''}${v.won ? ' (won)' : ''}`,
      );
    });
  });
  return lines.join('\n');
}
