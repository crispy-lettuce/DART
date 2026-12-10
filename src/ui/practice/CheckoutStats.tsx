import { type CheckoutState, checkoutStats } from '../../engine';
import { Sheet } from '../components/Sheet';
import styles from '../game/game.module.css';
import ui from '../ui.module.css';
import { Overlay } from '../components/Overlay';

type Stat = ReturnType<typeof checkoutStats>[number];
type Row = [string, (s: Stat) => string];

const ROWS: Row[] = [
  ['Highest target', (s) => (s.highest === null ? '–' : String(s.highest))],
  ['Finished', (s) => `${s.successes}/${s.attempts}`],
  ['Success rate', (s) => (s.successRate === null ? '–' : `${s.successRate.toFixed(0)}%`)],
  ['Darts per finish', (s) => (s.averageDarts === null ? '–' : s.averageDarts.toFixed(1))],
  ['Best streak', (s) => String(s.bestStreak)],
];

/** Summary stats for every player. */
export function CheckoutStatsTable({ state, names }: { state: CheckoutState; names: string[] }) {
  const stats = checkoutStats(state);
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

export function CheckoutStatsSheet({
  state,
  names,
  onClose,
}: {
  state: CheckoutState;
  names: string[];
  onClose: () => void;
}) {
  return (
    <Sheet title="Stats" onClose={onClose}>
      <CheckoutStatsTable state={state} names={names} />
      <button type="button" className={ui.inverse} onClick={onClose}>
        Close
      </button>
    </Sheet>
  );
}

/** Who won, in words. */
export function checkoutResultLine(state: CheckoutState, names: string[]): string {
  const w = state.score.winner;
  if (w === null) return state.participants.length > 1 ? 'A draw' : 'Finished';
  return state.participants.length > 1 ? `${names[w]} wins` : `${names[w]} finishes`;
}

/** Game over: the result, stats, Rematch and Home. */
export function CheckoutResult({
  state,
  names,
  onRematch,
  onHome,
  onUndo,
}: {
  state: CheckoutState;
  names: string[];
  onRematch: () => void;
  onHome: () => void;
  onUndo: () => void;
}) {
  const stats = checkoutStats(state);
  return (
    <Overlay className={styles.overlay} labelledBy="checkout-title">
      <header className={styles.overlayHead}>
        <span className={ui.label}>{state.settings.start} Checkout</span>
        <h1 id="checkout-title" className={styles.overlayTitle}>
          {checkoutResultLine(state, names)}
          <span className={ui.dot}>.</span>
        </h1>
        {state.participants.length === 1 && (
          <p className={ui.muted} style={{ margin: 0 }}>
            Highest target {stats[0]?.highest ?? '–'}, from {state.settings.attempts} attempts.
          </p>
        )}
      </header>
      <div className={styles.overlayBody}>
        <CheckoutStatsTable state={state} names={names} />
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
