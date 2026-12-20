import { type PracticeState, isRoundsGame, practiceStats } from '../../engine';
import { Sheet } from '../components/Sheet';
import styles from '../game/game.module.css';
import ui from '../ui.module.css';
import { aimShort, practiceTitle } from './text';

type Stat = ReturnType<typeof practiceStats>[number];
type Row = [string, (s: Stat) => string];

const pct = (n: number | null) => (n === null ? '–' : `${n.toFixed(0)}%`);

function rowsFor(state: PracticeState): Row[] {
  const total = state.sequence.length;
  if (isRoundsGame(state.kind)) {
    const bobs = state.kind === 'bobs27';
    const unit = bobs ? 'Doubles' : state.kind === 'shanghai' ? 'Rounds' : 'Targets';
    return [
      ['Final score', (s) => String(s.score ?? '–')],
      [`${unit} played`, (s) => `${s.completed}/${total}`],
      ['Darts hit', (s) => (s.darts === 0 ? '–' : `${s.hits}/${s.darts}`)],
      ['Hit rate', (s) => pct(s.hitRate)],
      [bobs ? 'Best double' : 'Best target', (s) => (s.best === null ? '–' : aimShort(state.kind, s.best))],
    ];
  }
  return [
    ['Darts to finish', (s) => (s.finishedDarts === null ? '–' : String(s.finishedDarts))],
    [state.kind === 'atc' ? 'Numbers done' : 'Doubles done', (s) => `${s.completed}/${total}`],
    ['Darts thrown', (s) => String(s.darts)],
    ['Hit rate', (s) => pct(s.hitRate)],
  ];
}

/** The per-target table scores points in the games that add to a total (apart from Bob's 27), hits and darts otherwise. */
export const scoresPoints = (state: PracticeState): boolean => isRoundsGame(state.kind) && state.kind !== 'bobs27';

export function targetTableTitle(state: PracticeState): string {
  if (scoresPoints(state)) return 'Points at each target';
  return `Hits / darts at each ${state.kind === 'atc' ? 'number' : 'double'}`;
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

/** "3/8 · 38%": the hits and darts at a target, and the share of darts that hit. */
const hitsAndRate = (t: { hits: number; darts: number }) =>
  `${t.hits}/${t.darts} · ${t.darts === 0 ? 0 : Math.round((t.hits / t.darts) * 100)}%`;

/** Hits, darts and hit rate at each target that was aimed at, for each player. */
export function TargetTable({ state, names }: { state: PracticeState; names: string[] }) {
  const stats = practiceStats(state);
  return (
    <table className={styles.statsTable}>
      <thead>
        <tr>
          <th scope="col">{state.kind === 'atc' || scoresPoints(state) ? 'Target' : 'Double'}</th>
          {names.map((n, i) => (
            <th key={n + String(i)} scope="col">
              {n}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {[...new Set(state.sequence)]
          .filter((aim) => stats.some((s) => s.perTarget.some((t) => t.aim === aim)))
          .map((aim) => (
            <tr key={aim}>
              <th scope="row">{aimShort(state.kind, aim)}</th>
              {stats.map((s, i) => {
                const t = s.perTarget.find((x) => x.aim === aim);
                return <td key={i}>{t ? (scoresPoints(state) ? String(t.points) : hitsAndRate(t)) : '–'}</td>;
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
      <h3 className={ui.label}>{targetTableTitle(state)}</h3>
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
  if (state.kind === 'shanghai' && state.visits.some((v) => v.finished)) return `${names[w]} wins with a Shanghai`;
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
        {isRoundsGame(state.kind) && state.participants.length === 1 && (
          <p className={ui.muted} style={{ margin: 0 }}>
            Final score {stats[0]?.score ?? 0}.{' '}
            {state.kind === 'bobs27'
              ? 'A perfect game is 1,437.'
              : state.kind === 'singles'
                ? 'A perfect game is 186.'
                : ''}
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
