import { type ScoreState, scoreStats } from '../../engine';
import { Sheet } from '../components/Sheet';
import styles from '../game/game.module.css';
import ui from '../ui.module.css';
import { Overlay } from '../components/Overlay';

type Stat = ReturnType<typeof scoreStats>[number];
type Row = [string, (s: Stat) => string];

const ROWS: Row[] = [
  ['Total', (s) => String(s.total)],
  ['Average', (s) => (s.average === null ? '–' : s.average.toFixed(1))],
  ['Best visit', (s) => (s.best === null ? '–' : String(s.best))],
  ['Worst visit', (s) => (s.worst === null ? '–' : String(s.worst))],
  ['100+', (s) => String(s.hundredPlus)],
  ['180s', (s) => String(s.oneEighties)],
];

/** Summary stats for every player. */
export function ScoreStatsTable({ state, names }: { state: ScoreState; names: string[] }) {
  const stats = scoreStats(state);
  return (
    <table className={styles.statsTable}>
      <thead>
        <tr>
          <th scope="col">
            <span className="visually-hidden">Stat</span>
          </th>
          {names.map((n, i) => (
            <th key={n + String(i)} scope="col">
              {n}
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

export function ScoreStatsSheet({
  state,
  names,
  onClose,
}: {
  state: ScoreState;
  names: string[];
  onClose: () => void;
}) {
  return (
    <Sheet title="Stats" onClose={onClose}>
      <ScoreStatsTable state={state} names={names} />
      <button type="button" className={ui.inverse} onClick={onClose}>
        Close
      </button>
    </Sheet>
  );
}

export function scoreResultLine(state: ScoreState, names: string[]): string {
  const w = state.score.winner;
  if (w === null) return state.participants.length > 1 ? 'A draw' : 'Finished';
  return state.participants.length > 1 ? `${names[w]} wins` : `${names[w]} finishes`;
}

/** Game over: the result, stats, Rematch and Home. */
export function ScoreResult({
  state,
  names,
  onRematch,
  onHome,
  onUndo,
}: {
  state: ScoreState;
  names: string[];
  onRematch: () => void;
  onHome: () => void;
  onUndo: () => void;
}) {
  const stats = scoreStats(state);
  return (
    <Overlay className={styles.overlay} labelledBy="score-title">
      <header className={styles.overlayHead}>
        <span className={ui.label}>Score training</span>
        <h1 id="score-title" className={styles.overlayTitle}>
          {scoreResultLine(state, names)}
          <span className={ui.dot}>.</span>
        </h1>
        {state.participants.length === 1 && (
          <p className={ui.muted} style={{ margin: 0 }}>
            {stats[0]?.total ?? 0} in {state.settings.visits} visits.
          </p>
        )}
      </header>
      <div className={styles.overlayBody}>
        <ScoreStatsTable state={state} names={names} />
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
            Undo last visit
          </button>
        </div>
      </div>
    </Overlay>
  );
}
