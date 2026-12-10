import { type RandomCheckoutState, randomCheckoutStats } from '../../engine';
import { Sheet } from '../components/Sheet';
import styles from '../game/game.module.css';
import ui from '../ui.module.css';
import { Overlay } from '../components/Overlay';

type Stat = ReturnType<typeof randomCheckoutStats>[number];
type Row = [string, (s: Stat) => string];

export const bracketLabel = (b: { lo: number; hi: number }): string =>
  b.lo === b.hi ? String(b.lo) : `${b.lo}–${b.hi}`;

function rowsFor(state: RandomCheckoutState): Row[] {
  const race = state.settings.mode === 'race';
  return [
    race
      ? ['Brackets cleared', (s) => `${s.perBracket.filter((b) => b.successes > 0).length}/${state.sequence.length}`]
      : ['Points', (s) => String(s.points)],
    ['Finished', (s) => `${s.successes}/${s.attempts}`],
    ['Success rate', (s) => (s.successRate === null ? '–' : `${s.successRate.toFixed(0)}%`)],
    ['Darts per finish', (s) => (s.averageDarts === null ? '–' : s.averageDarts.toFixed(1))],
  ];
}

/** Summary stats for every player. */
export function RandomStatsTable({ state, names }: { state: RandomCheckoutState; names: string[] }) {
  const stats = randomCheckoutStats(state);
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

/** Finishes out of attempts in each bracket, for each player. */
export function BracketTable({ state, names }: { state: RandomCheckoutState; names: string[] }) {
  const stats = randomCheckoutStats(state);
  const rows = state.sequence.filter((b) =>
    stats.some((s) => s.perBracket.some((x) => x.bracket === b && x.attempts > 0)),
  );
  return (
    <table className={styles.statsTable}>
      <thead>
        <tr>
          <th scope="col">Bracket</th>
          {names.map((n, i) => (
            <th key={n + String(i)} scope="col">
              {n}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((b) => {
          const br = state.settings.brackets[b];
          return (
            <tr key={b}>
              <th scope="row">
                {br ? bracketLabel(br) : '?'}
                {br && state.settings.mode === 'points' ? ` · ${br.points} pts` : ''}
              </th>
              {stats.map((s, i) => {
                const x = s.perBracket.find((y) => y.bracket === b);
                return <td key={i}>{x && x.attempts > 0 ? `${x.successes}/${x.attempts}` : '–'}</td>;
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function RandomStatsSheet({
  state,
  names,
  onClose,
}: {
  state: RandomCheckoutState;
  names: string[];
  onClose: () => void;
}) {
  return (
    <Sheet title="Stats" onClose={onClose}>
      <RandomStatsTable state={state} names={names} />
      <h3 className={ui.label}>Finished / attempts in each bracket</h3>
      <BracketTable state={state} names={names} />
      <button type="button" className={ui.inverse} onClick={onClose}>
        Close
      </button>
    </Sheet>
  );
}

export function randomResultLine(state: RandomCheckoutState, names: string[]): string {
  const w = state.score.winner;
  if (w === null) return state.participants.length > 1 ? 'A draw' : 'Finished';
  return state.participants.length > 1 ? `${names[w]} wins` : `${names[w]} finishes`;
}

/** Game over: the result, stats, Rematch and Home. */
export function RandomResult({
  state,
  names,
  onRematch,
  onHome,
  onUndo,
}: {
  state: RandomCheckoutState;
  names: string[];
  onRematch: () => void;
  onHome: () => void;
  onUndo: () => void;
}) {
  return (
    <Overlay className={styles.overlay} labelledBy="random-title">
      <header className={styles.overlayHead}>
        <span className={ui.label}>Random Checkout</span>
        <h1 id="random-title" className={styles.overlayTitle}>
          {randomResultLine(state, names)}
          <span className={ui.dot}>.</span>
        </h1>
      </header>
      <div className={styles.overlayBody}>
        <RandomStatsTable state={state} names={names} />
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
