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
export function CricketStatsTable({
  state,
  names,
  leg,
  people,
}: {
  state: CricketState;
  names: string[];
  leg?: CricketLeg;
  /** Names by player id: in a team match, adds a table of each player's own figures. */
  people?: Record<string, string>;
}) {
  const all = cricketStats(leg ? { ...state, legs: [leg] } : state);
  const stats = all.participants;
  const rows: Row[] = leg ? ROWS.slice(0, 3) : [...ROWS];
  // Only the mark rounds somebody actually hit, so the table stays short.
  for (const b of BANDS) {
    if (stats.some((s) => s.markRounds[b] > 0)) rows.push([`${b}-mark rounds`, (s) => String(s.markRounds[b])]);
  }
  const table = (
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
  const members = state.participants.flatMap((p) => p.members.map((m) => m.id));
  if (!people || state.participants.every((p) => p.members.length < 2)) return table;
  const personRows = rows.filter(([label]) => label !== 'Best leg' && label !== 'Legs won');
  return (
    <>
      {table}
      <h3 className={styles.peopleHeading}>Each player</h3>
      <table className={styles.statsTable} aria-label="Each player">
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Stat</span>
            </th>
            {members.map((id) => (
              <th key={id} scope="col">
                {people[id] ?? '?'}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {personRows.map(([label, f]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {members.map((id) => {
                const s = all.players[id];
                return <td key={id}>{s ? f(s) : '–'}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export function CricketStatsSheet({
  state,
  names,
  people,
  onClose,
}: {
  state: CricketState;
  names: string[];
  people?: Record<string, string>;
  onClose: () => void;
}) {
  return (
    <Sheet title="Match stats" onClose={onClose}>
      <CricketStatsTable state={state} names={names} {...(people ? { people } : {})} />
      <button type="button" className={ui.inverse} onClick={onClose}>
        Close
      </button>
    </Sheet>
  );
}
