import { type X01State, describeFormat, winsNeeded } from '../../engine';
import ui from '../ui.module.css';
import styles from './game.module.css';
import { StatsTable } from './sheets';

/** Between legs: who won, the match score, this leg's stats, and Next leg. */
export function LegSummary({
  state,
  names,
  legIndex,
  onNext,
  onUndo,
}: {
  state: X01State;
  names: string[];
  legIndex: number;
  onNext: () => void;
  onUndo: () => void;
}) {
  const leg = state.legs[legIndex];
  if (!leg || leg.winner === null) return null;
  const winner = names[leg.winner] ?? '';
  const finish = leg.visits.at(-1);
  const darts = leg.visits.filter((v) => v.participant === leg.winner).reduce((n, v) => n + v.dartsThrown, 0);
  const withSets = 'sets' in state.settings.format;
  const rule = state.settings.format.legs;
  const need = winsNeeded(rule);
  const current = state.legs.at(-1);
  const nextStarter = current && current !== leg ? names[current.starter] : undefined;
  const setWon = withSets && current !== leg && current?.setNo !== leg.setNo;
  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="leg-title">
      <header className={styles.overlayHead}>
        <span className={ui.label}>
          {withSets ? `Set ${leg.setNo} · ` : ''}Leg {leg.legNo} · {describeFormat(state.settings.format)}
        </span>
        <h1 id="leg-title" className={styles.overlayTitle}>
          {winner} takes the {setWon ? 'set' : 'leg'}
          <span className={ui.dot}>.</span>
        </h1>
        <p className={ui.muted} style={{ margin: 0 }}>
          Checked out {finish?.startScore} in {darts} darts.
        </p>
      </header>
      <div className={styles.matchScore} aria-label="Match score">
        {names.map((n, i) => (
          <div key={n + String(i)} className={styles.matchScoreCell}>
            <span className={styles.matchScoreName}>{n}</span>
            <span className={`${styles.matchScoreNum} ${ui.num}`}>
              {withSets ? `${state.score.sets[i] ?? 0} / ${state.score.legs[i] ?? 0}` : (state.score.legs[i] ?? 0)}
            </span>
            {!withSets && (
              <span className={ui.muted}>
                {need - (state.score.legs[i] ?? 0) === 0 ? 'Won' : `Needs ${need - (state.score.legs[i] ?? 0)}`}
              </span>
            )}
          </div>
        ))}
      </div>
      {withSets && <p className={`${ui.muted} ${styles.scoreNote}`}>Sets / legs in this set</p>}
      <div className={styles.overlayBody}>
        <StatsTable state={state} names={names} leg={leg} />
      </div>
      <div className={styles.overlayFoot}>
        <button type="button" className={ui.primary} onClick={onNext} autoFocus>
          Next leg{nextStarter ? ` · ${nextStarter} throws first` : ''}
        </button>
        <button type="button" className={ui.button} onClick={onUndo}>
          Undo last dart
        </button>
      </div>
    </div>
  );
}

/** Match over: the winner, match stats, Rematch and Home. */
export function MatchResult({
  state,
  names,
  onRematch,
  onHome,
  onUndo,
}: {
  state: X01State;
  names: string[];
  onRematch: () => void;
  onHome: () => void;
  onUndo: () => void;
}) {
  const w = state.score.winner;
  const withSets = 'sets' in state.settings.format;
  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="match-title">
      <header className={styles.overlayHead}>
        <span className={ui.label}>
          {state.settings.startScore} · {describeFormat(state.settings.format)}
        </span>
        <h1 id="match-title" className={styles.overlayTitle}>
          {w === null ? 'Match over' : `${names[w]} wins the match`}
          <span className={ui.dot}>.</span>
        </h1>
      </header>
      <div className={styles.matchScore} aria-label="Final score">
        {names.map((n, i) => (
          <div key={n + String(i)} className={styles.matchScoreCell}>
            <span className={styles.matchScoreName}>
              {n}
              {i === w ? ' ★' : ''}
            </span>
            <span className={`${styles.matchScoreNum} ${ui.num}`}>
              {withSets ? (state.score.sets[i] ?? 0) : (state.score.legs[i] ?? 0)}
            </span>
          </div>
        ))}
      </div>
      <div className={styles.overlayBody}>
        <StatsTable state={state} names={names} />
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
