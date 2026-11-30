import type { GameRecord } from '../../data/db';
import { participantName } from '../../data/games';
import { type KillerDart, type KillerState, describeKiller, killerStats, label } from '../../engine';
import styles from '../history/history.module.css';
import ui from '../ui.module.css';
import { KillerStatsTable, killerResultLine } from './KillerStats';

/** One dart as text: "D19", with what it did: "D19 −1 Sam", "D20 Killer". */
export function killerDartText(d: KillerDart, names: string[]): string {
  const base = d.dart.multiplier === 0 ? 'Miss' : label(d.dart);
  const who = d.target === null ? '' : (names[d.target] ?? '?');
  switch (d.effect) {
    case 'becameKiller':
    case 'regained':
      return `${base} Killer`;
    case 'attack':
      return `${base} −${d.livesLost} ${who}${d.eliminated ? ' out' : ''}`;
    case 'self':
      return `${base} −${d.livesLost} self${d.eliminated ? ' out' : ''}`;
    default:
      return base;
  }
}

/** Stats and a visit-by-visit scoresheet. */
export function KillerReport({ state, names, rejected }: { state: KillerState; names: string[]; rejected: number }) {
  return (
    <>
      <section className={ui.section} aria-labelledby="stats-h">
        <h2 id="stats-h" className={ui.label}>
          Stats
        </h2>
        <KillerStatsTable state={state} names={names} />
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
              <th scope="col">Darts</th>
            </tr>
          </thead>
          <tbody>
            {state.visits.map((v, i) => (
              <tr key={i} className={v.darts.some((d) => d.eliminated) ? styles.checkoutRow : undefined}>
                <td className={ui.muted}>{i + 1}</td>
                <td>{names[v.participant] ?? '?'}</td>
                <td className={styles.dartsCell}>
                  {v.darts
                    .filter((d) => !d.auto)
                    .map((d) => killerDartText(d, names))
                    .join(' · ')}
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
export function killerReportText(game: GameRecord, state: KillerState, title: string): string {
  const names = game.participants.map((p) => participantName(game.names, p));
  const stats = killerStats(state);
  const lines = [title, describeKiller(state.settings)];
  if (state.status === 'finished') lines.push(killerResultLine(state, names));
  lines.push('');
  names.forEach((n, i) => {
    const s = stats[i];
    lines.push(
      `${n} (${state.players[i]?.number}): ${s?.kills ?? 0} kills, ${s?.livesTaken ?? 0} lives taken, ${s?.lives ?? 0} left`,
    );
  });
  lines.push('');
  state.visits.forEach((v, i) => {
    const darts = v.darts.filter((d) => !d.auto).map((d) => killerDartText(d, names));
    lines.push(`${i + 1}. ${names[v.participant] ?? '?'}: ${darts.join(', ') || '–'}`);
  });
  return lines.join('\n');
}
