import { type KillerState, killerStats } from '../../engine';
import { Sheet } from '../components/Sheet';
import styles from '../game/game.module.css';
import ui from '../ui.module.css';
import { Overlay } from '../components/Overlay';

type Stat = ReturnType<typeof killerStats>[number];
type Row = [string, (s: Stat) => string];

const ordinal = (n: number): string => {
  const v = n % 100;
  const suffix = ['th', 'st', 'nd', 'rd'][(v - 20) % 10] ?? ['th', 'st', 'nd', 'rd'][v] ?? 'th';
  return `${n}${suffix}`;
};

const ROWS: Row[] = [
  ['Place', (s) => (s.place === null ? '–' : ordinal(s.place))],
  ['Kills', (s) => String(s.kills)],
  ['Lives taken', (s) => String(s.livesTaken)],
  ['Lives left', (s) => String(s.lives)],
  ['Darts', (s) => String(s.darts)],
  ['Darts per kill', (s) => (s.dartsPerKill === null ? '–' : s.dartsPerKill.toFixed(1))],
];

/** Summary stats for every player. */
export function KillerStatsTable({ state, names }: { state: KillerState; names: string[] }) {
  const stats = killerStats(state);
  return (
    <table className={styles.statsTable}>
      <thead>
        <tr>
          <th scope="col">
            <span className="visually-hidden">Stat</span>
          </th>
          {names.map((n, i) => (
            <th key={n + String(i)} scope="col">
              {n} ({state.players[i]?.number})
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {ROWS.map(([label, f]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            {stats.map((s, i) => (
              <td key={i}>{f(s)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function KillerStatsSheet({
  state,
  names,
  onClose,
}: {
  state: KillerState;
  names: string[];
  onClose: () => void;
}) {
  return (
    <Sheet title="Stats" onClose={onClose}>
      <KillerStatsTable state={state} names={names} />
      <button type="button" className={ui.inverse} onClick={onClose}>
        Close
      </button>
    </Sheet>
  );
}

export function killerResultLine(state: KillerState, names: string[]): string {
  const w = state.score.winner;
  return w === null ? 'Game over' : `${names[w]} wins`;
}

/** Game over: the winner, stats, Rematch and Home. */
export function KillerResult({
  state,
  names,
  onRematch,
  onHome,
  onUndo,
}: {
  state: KillerState;
  names: string[];
  onRematch: () => void;
  onHome: () => void;
  onUndo: () => void;
}) {
  return (
    <Overlay className={styles.overlay} labelledBy="killer-title">
      <header className={styles.overlayHead}>
        <span className={ui.label}>Killer</span>
        <h1 id="killer-title" className={styles.overlayTitle}>
          {killerResultLine(state, names)}
          <span className={ui.dot}>.</span>
        </h1>
      </header>
      <div className={styles.overlayBody}>
        <KillerStatsTable state={state} names={names} />
      </div>
      <div className={styles.overlayFoot}>
        <button type="button" className={ui.primary} onClick={onRematch} autoFocus>
          Rematch
        </button>
        <div className={styles.twoUp}>
          <button type="button" className={ui.button} onClick={onHome}>
            Home
          </button>
          <button type="button" className={ui.button} onClick={onUndo}>
            Undo last dart
          </button>
        </div>
      </div>
    </Overlay>
  );
}
