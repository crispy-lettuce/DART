import { type PracticeState, practiceStats } from '../../engine';
import { Sheet } from '../components/Sheet';
import styles from '../game/game.module.css';
import ui from '../ui.module.css';
import { aimShort, practiceTitle } from './text';

type Stat = ReturnType<typeof practiceStats>[number];
type Row = [string, (s: Stat) => string];

const pct = (n: number | null) => (n === null ? '–' : `${n.toFixed(0)}%`);

function rowsFor(state: PracticeState): Row[] {
  const total = state.sequence.length;
  if (state.kind === 'bobs27') {
    return [
      ['Final score', (s) => String(s.score ?? '–')],
      ['Doubles reached', (s) => `${s.completed}/${total}`],
      ['Darts hit', (s) => (s.darts === 0 ? '–' : `${s.hits}/${s.darts}`)],
      ['Hit rate', (s) => pct(s.hitRate)],
      ['Best double', (s) => (s.best === null ? '–' : aimShort('bobs27', s.best))],
    ];
  }
  return [
    ['Darts to finish', (s) => (s.finishedDarts === null ? '–' : String(s.finishedDarts))],
    [state.kind === 'atc' ? 'Numbers done' : 'Doubles done', (s) => `${s.completed}/${total}`],
    ['Darts thrown', (s) => String(s.darts)],
    ['Hit rate', (s) => pct(s.hitRate)],
  ];
}

/** Summary stats for every player. */
export function PracticeStatsTable({ state, names }: { state: PracticeState; names: string[] }) {
  const stats = practiceStats(state);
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
        {rowsFor(state).map(([label, f]) => (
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

/** Hits and darts at each target that was aimed at, for each player. */
export function TargetTable({ state, names }: { state: PracticeState; names: string[] }) {
  const stats = practiceStats(state);
  return (
    <table className={styles.statsTable}>
      <thead>
        <tr>
          <th scope="col">{state.kind === 'atc' ? 'Number' : 'Double'}</th>
          {names.map((n, i) => (
            <th key={n + String(i)} scope="col">
              {n}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {state.sequence
          .filter((aim) => stats.some((s) => s.perTarget.some((t) => t.aim === aim)))
          .map((aim) => (
            <tr key={aim}>
              <th scope="row">{aimShort(state.kind, aim)}</th>
              {stats.map((s, i) => {
                const t = s.perTarget.find((x) => x.aim === aim);
                return <td key={i}>{t ? `${t.hits}/${t.darts}` : '–'}</td>;
              })}
            </tr>
          ))}
      </tbody>
    </table>
  );
}

export function PracticeStatsSheet({
  state,
  names,
  onClose,
}: {
  state: PracticeState;
  names: string[];
  onClose: () => void;
}) {
  return (
    <Sheet title="Stats" onClose={onClose}>
      <PracticeStatsTable state={state} names={names} />
      <h3 className={ui.label}>Hits / darts at each target</h3>
      <TargetTable state={state} names={names} />
      <button type="button" className={ui.inverse} onClick={onClose}>
        Close
      </button>
    </Sheet>
  );
}

/** Who won, in words. */
export function resultLine(state: PracticeState, names: string[]): string {
  const w = state.score.winner;
  if (w === null) return state.participants.length > 1 ? 'A draw' : 'Finished';
  return state.participants.length > 1 ? `${names[w]} wins` : `${names[w]} finishes`;
}

/** Game over: the result, stats, Rematch and Home. */
export function PracticeResult({
  state,
  names,
  onRematch,
  onHome,
  onUndo,
}: {
  state: PracticeState;
  names: string[];
  onRematch: () => void;
  onHome: () => void;
  onUndo: () => void;
}) {
  const stats = practiceStats(state);
  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="practice-title">
      <header className={styles.overlayHead}>
        <span className={ui.label}>{practiceTitle(state.kind)}</span>
        <h1 id="practice-title" className={styles.overlayTitle}>
          {resultLine(state, names)}
          <span className={ui.dot}>.</span>
        </h1>
        {state.kind === 'bobs27' && state.participants.length === 1 && (
          <p className={ui.muted} style={{ margin: 0 }}>
            Final score {stats[0]?.score ?? 0}. A perfect game is 1,437.
          </p>
        )}
      </header>
      <div className={styles.overlayBody}>
        <PracticeStatsTable state={state} names={names} />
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
    </div>
  );
}
