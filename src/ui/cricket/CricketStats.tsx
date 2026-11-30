import { type CricketLeg, type CricketState, type CricketStats, cricketStats } from '../../engine';
import { Sheet } from '../components/Sheet';
import styles from '../game/game.module.css';
import ui from '../ui.module.css';

type Row = [string, (s: CricketStats) => string];

const mpr = (s: CricketStats) => (s.mpr === null ? '–' : s.mpr.toFixed(2));

const ROWS: Row[] = [
  ['Marks per round', mpr],
  ['Marks', (s) => String(s.marks)],
  ['Darts', (s) => String(s.darts)],
  ['Best leg', (s) => (s.bestLeg === null ? '–' : `${s.bestLeg} darts`)],
];

const BANDS = [5, 6, 7, 8, 9] as const;

/** Marks per round and friends, for a whole match or one leg. */
export function CricketStatsTable({ state, names, leg }: { state: CricketState; names: string[]; leg?: CricketLeg }) {
  const stats = cricketStats(leg ? { ...state, legs: [leg] } : state).participants;
  const rows: Row[] = leg ? ROWS.slice(0, 3) : [...ROWS];
  // Only the mark rounds somebody actually hit, so the table stays short.
  for (const b of BANDS) {
    if (stats.some((s) => s.markRounds[b] > 0)) rows.push([`${b}-mark rounds`, (s) => String(s.markRounds[b])]);
  }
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
        {rows.map(([label, f]) => (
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

export function CricketStatsSheet({
  state,
  names,
  onClose,
}: {
  state: CricketState;
  names: string[];
  onClose: () => void;
}) {
  return (
    <Sheet title="Match stats" onClose={onClose}>
      <CricketStatsTable state={state} names={names} />
      <button type="button" className={ui.inverse} onClick={onClose}>
        Close
      </button>
    </Sheet>
  );
}
