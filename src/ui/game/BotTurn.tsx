import type { Dart } from '../../engine';
import { BoardArt } from '../board/BoardArt';
import { VIEW } from '../board/geometry';
import ui from '../ui.module.css';
import { DartSlots } from './panels';
import styles from './bot.module.css';

/** Shown in place of the entry pad while DartBot (or a remote opponent) throws: the darts so far, each as a dot on the board, and a way to skip ahead. */
export function BotTurn({
  name,
  darts,
  locked,
  onSkip,
  testId = 'bot-turn',
  children,
}: {
  name: string;
  darts: readonly { dart: Dart }[];
  locked: 'bust' | 'checkout' | null;
  /** DartBot only: skip the animation. */
  onSkip?: () => void;
  testId?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={styles.bot} data-testid={testId}>
      <p className={styles.title} role="status">
        {name} is throwing…
      </p>
      <DartSlots darts={darts} locked={locked} />
      {locked === 'bust' && <p className={styles.bust}>Bust</p>}
      <svg
        className={styles.board}
        viewBox={`${-VIEW} ${-VIEW} ${VIEW * 2} ${VIEW * 2}`}
        role="img"
        aria-label={`Board: where ${name}'s darts landed`}
      >
        <BoardArt />
        {darts.map(({ dart }, i) =>
          dart.x === undefined || dart.y === undefined ? null : (
            <g key={i}>
              <circle cx={dart.x} cy={-dart.y} r={9} className={styles.dot} />
              <text x={dart.x} y={-dart.y} className={styles.dotLabel} textAnchor="middle" dominantBaseline="central">
                {i + 1}
              </text>
            </g>
          ),
        )}
      </svg>
      {onSkip && (
        <button type="button" className={ui.button} onClick={onSkip}>
          Skip
        </button>
      )}
      {children}
    </div>
  );
}
