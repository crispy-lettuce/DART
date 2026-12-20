import type { NumberBreakdown, PracticeType } from '../../engine';
import { aimShort } from '../practice/text';
import styles from './dashboard.module.css';
import { KeyMarker, colourOf } from './TrendChart';

export interface PlayerNumbers {
  readonly id: string;
  readonly name: string;
  readonly numbers: NumberBreakdown;
}

const pct = (n: number) => `${n.toFixed(0)}%`;

/**
 * How often each number (each double, in Doubles training and Bob's 27) was hit over the period,
 * for one player or several side by side. Every figure is written out; the bar is a picture of
 * it. With one player each row also says how it moved on the period before, so a weak double can
 * be watched. The weakest number is named in words.
 */
export function NumberRates({
  game,
  players,
  caption,
}: {
  game: string;
  players: readonly PlayerNumbers[];
  caption: string;
}) {
  const kind = game as PracticeType;
  const aims = [...new Set(players.flatMap((p) => p.numbers.rows.map((r) => r.aim)))].sort(
    (a, b) => (a === 25 ? 26 : a) - (b === 25 ? 26 : b),
  );
  if (aims.length === 0) return null;
  const many = players.length > 1;
  const first = players[0];
  // The weakest number among those with a few darts behind them: a single dart is too little to call.
  const weakest = (first?.numbers.rows ?? [])
    .filter((r) => r.darts >= 6)
    .reduce<{ aim: number; rate: number } | null>((w, r) => (w === null || r.rate < w.rate ? r : w), null);

  return (
    <>
      <table className={styles.table}>
        <caption className={styles.srOnly}>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{game === 'atc' || game === 'singles' || game === 'shanghai' ? 'Number' : 'Double'}</th>
            {players.map((p, i) => (
              <th key={p.id} scope="col">
                {many ? (
                  <span className={styles.keyItem}>
                    <KeyMarker index={i} />
                    {p.name}
                  </span>
                ) : (
                  'Hit rate'
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {aims.map((aim) => (
            <tr key={aim}>
              <th scope="row">{aimShort(kind, aim)}</th>
              {players.map((p, i) => {
                const r = p.numbers.rows.find((x) => x.aim === aim);
                const before = p.numbers.previous.get(aim);
                if (!r) return <td key={p.id}>–</td>;
                const diff = !many && before !== undefined ? Math.round(r.rate) - Math.round(before) : 0;
                return (
                  <td key={p.id} data-testid="number-rate">
                    <span className={styles.rateBar} aria-hidden="true">
                      <span style={{ width: `${r.rate}%`, background: colourOf(i) }} />
                    </span>
                    <strong>{pct(r.rate)}</strong>{' '}
                    <span className={styles.muted}>
                      {r.hits}/{r.darts}
                    </span>
                    {diff !== 0 && (
                      <span
                        className={styles.delta}
                        aria-label={`${diff > 0 ? 'up' : 'down'} ${Math.abs(diff)} points on the period before, ${diff > 0 ? 'better' : 'worse'}`}
                      >
                        {' '}
                        {diff > 0 ? '▲' : '▼'} {Math.abs(diff)}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {weakest && first && (
        <p className={styles.muted} style={{ margin: 0 }} data-testid="weakest-number">
          {many ? `${first.name}'s` : 'Your'} weakest: {aimShort(kind, weakest.aim)} at {pct(weakest.rate)}.
        </p>
      )}
    </>
  );
}
