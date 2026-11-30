import { type CricketState, describeCricket, describeFormat, winsNeeded } from '../../engine';
import { Sheet } from '../components/Sheet';
import styles from '../game/game.module.css';
import ui from '../ui.module.css';
import { CricketStatsTable } from './CricketStats';

/** Someone has closed out during this visit: confirm the leg, or undo the dart. */
export function LegWonSheet({
  name,
  last,
  onYes,
  onUndo,
}: {
  name: string;
  last: string;
  onYes: () => void;
  onUndo: () => void;
}) {
  return (
    <Sheet title="Leg won?">
      <p className={ui.muted} style={{ margin: 0 }}>
        {last ? `${last}: ` : ''}
        {name} has closed everything and is not behind on points. Yes ends the leg.
      </p>
      <div className={styles.twoOne}>
        <button type="button" className={ui.primary} onClick={onYes}>
          Yes, leg won
        </button>
        <button type="button" className={ui.button} onClick={onUndo}>
          Undo
        </button>
      </div>
    </Sheet>
  );
}

function ScoreCells({ state, names, final }: { state: CricketState; names: string[]; final: boolean }) {
  const withSets = 'sets' in state.settings.format;
  const need = winsNeeded(state.settings.format.legs);
  const w = state.score.winner;
  return (
    <div className={styles.matchScore} aria-label={final ? 'Final score' : 'Match score'}>
      {names.map((n, i) => (
        <div key={n + String(i)} className={styles.matchScoreCell}>
          <span className={styles.matchScoreName}>
            {n}
            {final && i === w ? ' ★' : ''}
          </span>
          <span className={`${styles.matchScoreNum} ${ui.num}`}>
            {final
              ? withSets
                ? (state.score.sets[i] ?? 0)
                : (state.score.legs[i] ?? 0)
              : withSets
                ? `${state.score.sets[i] ?? 0} / ${state.score.legs[i] ?? 0}`
                : (state.score.legs[i] ?? 0)}
          </span>
          {!final && !withSets && (
            <span className={ui.muted}>
              {need - (state.score.legs[i] ?? 0) === 0 ? 'Won' : `Needs ${need - (state.score.legs[i] ?? 0)}`}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/** Between legs: who won, the match score, this leg's stats, and Next leg. */
export function CricketLegSummary({
  state,
  names,
  legIndex,
  onNext,
  onUndo,
}: {
  state: CricketState;
  names: string[];
  legIndex: number;
  onNext: () => void;
  onUndo: () => void;
}) {
  const leg = state.legs[legIndex];
  if (!leg || leg.winner === null) return null;
  const winner = names[leg.winner] ?? '';
  const darts = leg.visits.filter((v) => v.participant === leg.winner).reduce((n, v) => n + v.dartsThrown, 0);
  const withSets = 'sets' in state.settings.format;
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
          Closed out in {darts} darts.
        </p>
      </header>
      <ScoreCells state={state} names={names} final={false} />
      {withSets && <p className={`${ui.muted} ${styles.scoreNote}`}>Sets / legs in this set</p>}
      <div className={styles.overlayBody}>
        <CricketStatsTable state={state} names={names} leg={leg} />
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
export function CricketMatchResult({
  state,
  names,
  onRematch,
  onHome,
  onUndo,
}: {
  state: CricketState;
  names: string[];
  onRematch: () => void;
  onHome: () => void;
  onUndo: () => void;
}) {
  const w = state.score.winner;
  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="match-title">
      <header className={styles.overlayHead}>
        <span className={ui.label}>
          {describeCricket(state.settings)} · {describeFormat(state.settings.format)}
        </span>
        <h1 id="match-title" className={styles.overlayTitle}>
          {w === null ? 'Match over' : `${names[w]} wins the match`}
          <span className={ui.dot}>.</span>
        </h1>
      </header>
      <ScoreCells state={state} names={names} final />
      <div className={styles.overlayBody}>
        <CricketStatsTable state={state} names={names} />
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
