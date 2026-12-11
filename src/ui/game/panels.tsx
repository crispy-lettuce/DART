import { Fragment } from 'react';
import { type Dart, type X01Leg, label as dartLabel } from '../../engine';
import ui from '../ui.module.css';
import styles from './game.module.css';
import type { BoardView, PlayerView } from './view';

/** Phone: the player throwing gets the big panel; everyone else gets a row each. */
export function PhonePlayers({ view, compact }: { view: BoardView; compact: boolean }) {
  const a = view.active;
  const waiting = view.players.filter((p) => !p.active);
  return (
    <>
      {a && (
        <section aria-label={`${a.name}, throwing now`} className={styles.activePanel}>
          <div className={styles.nameBand}>
            <span className={styles.bandName}>{a.name}</span>
            <span className={ui.num}>
              {a.sets !== null && `Sets ${a.sets} · `}Legs {a.legs}
            </span>
          </div>
          {a.thrower && (
            <p className={styles.thrower} data-testid="team-thrower">
              {a.thrower} to throw
            </p>
          )}
          <div className={styles.scoreRow}>
            <span className={`${styles.score} ${compact ? styles.scoreCompact : ''}`} data-testid="active-score">
              {a.remaining}
            </span>
            {view.hints && (
              <span className={styles.inHand}>
                {view.hints.locked ? null : view.hints.dartsLeft === 0 ? (
                  <>
                    Visit done:
                    <br />
                    Submit
                  </>
                ) : (
                  <>
                    {view.hints.dartsLeft} dart{view.hints.dartsLeft === 1 ? '' : 's'}
                    <br />
                    in hand
                  </>
                )}
              </span>
            )}
          </div>
          {!compact && (
            <dl className={styles.statRow}>
              {a.average !== '' && <Stat label="Avg" value={a.average} />}
              <Stat label="Last" value={a.last} />
              <Stat label="Darts" value={String(a.dartsThisLeg)} />
            </dl>
          )}
        </section>
      )}
      {a?.checkout && (
        <div className={styles.checkout} aria-label="Checkout suggestion">
          <span className={ui.label}>Checkout</span>
          <span className={styles.route}>{a.checkout}</span>
        </div>
      )}
      <ul className={styles.waiting} aria-label="Waiting">
        {waiting.map((p) => (
          <li key={p.index} className={styles.waitingRow}>
            <span className={styles.waitingName}>
              {p.name}
              {p.thrower && <span className={ui.muted}> · {p.thrower} next</span>}
            </span>
            <span className={`${ui.muted} ${ui.num} ${styles.waitingStats}`}>
              {p.sets !== null && `S${p.sets} · `}Legs {p.legs}
              {p.average !== '' && ` · Avg ${p.average}`}
            </span>
            <span className={`${styles.waitingScore} ${ui.num}`}>{p.remaining}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.stat}>
      <dt className={ui.label}>{label}</dt>
      <dd className={ui.num}>{value}</dd>
    </div>
  );
}

/** Tablet: a full column per player, side by side. */
export function TabletPlayers({ view }: { view: BoardView }) {
  return (
    <div className={styles.columns} style={{ gridTemplateColumns: `repeat(${view.players.length}, minmax(0, 1fr))` }}>
      {view.players.map((p) => (
        <TabletColumn key={p.index} p={p} count={view.players.length} />
      ))}
    </div>
  );
}

function TabletColumn({ p, count }: { p: PlayerView; count: number }) {
  return (
    <section
      aria-label={p.active ? `${p.name}, throwing now` : p.name}
      className={`${styles.column} ${p.active ? styles.columnActive : ''}`}
    >
      <div className={p.active ? styles.nameBand : styles.nameBandIdle}>
        <span className={styles.bandName}>{p.name}</span>
        <span className={styles.bandTag}>{p.active ? 'Throwing' : ''}</span>
      </div>
      {p.thrower && (
        <p className={styles.thrower} data-testid={p.active ? 'team-thrower' : undefined}>
          {p.thrower} {p.active ? 'to throw' : 'next'}
        </p>
      )}
      <span
        className={`${styles.columnScore} ${ui.num}`}
        style={{ fontSize: count <= 2 ? 'min(11rem, 15vw)' : count === 3 ? 'min(7.5rem, 10vw)' : 'min(5.5rem, 7vw)' }}
        data-testid={p.active ? 'active-score' : undefined}
      >
        {p.remaining}
      </span>
      <div className={styles.columnCheckout}>
        {p.checkout && (
          <>
            <span className={ui.label}>Checkout</span>
            <span className={styles.route}>{p.checkout}</span>
          </>
        )}
      </div>
      <dl className={styles.columnStats}>
        {p.sets !== null && <Stat label="Sets" value={String(p.sets)} />}
        <Stat label="Legs" value={String(p.legs)} />
        {p.average !== '' && <Stat label="Avg" value={p.average} />}
        <Stat label="Last" value={p.last} />
        <Stat label="Darts" value={String(p.dartsThisLeg)} />
      </dl>
    </section>
  );
}

/** Tablet: the current leg, visit by visit. */
export function LegTable({ leg, names }: { leg: X01Leg | undefined; names: string[] }) {
  if (!leg) return null;
  const rounds: (number | null)[][] = [];
  const left: (number | null)[][] = [];
  const counts = names.map(() => 0);
  for (const v of leg.visits) {
    const r = counts[v.participant] ?? 0;
    counts[v.participant] = r + 1;
    rounds[r] ??= names.map(() => null);
    left[r] ??= names.map(() => null);
    rounds[r][v.participant] = v.bust ? -1 : v.points;
    left[r][v.participant] = v.endScore;
  }
  const shown = rounds.slice(-8);
  const offset = rounds.length - shown.length;
  return (
    <table className={styles.legTable}>
      <caption className={ui.label}>This leg</caption>
      <thead>
        <tr>
          <th scope="col" rowSpan={2}>
            Visit
          </th>
          {names.map((n, i) => (
            <th key={i} scope="colgroup" colSpan={2} className={styles.legName}>
              {n}
            </th>
          ))}
        </tr>
        {/* Two levels, so each column says what it holds: "Chris" over "Scored · Left". */}
        <tr>
          {names.map((_, i) => (
            <Fragment key={i}>
              <th scope="col">Scored</th>
              <th scope="col">Left</th>
            </Fragment>
          ))}
        </tr>
      </thead>
      <tbody>
        {shown.map((row, i) => (
          <tr key={i + offset}>
            <td className={ui.muted}>{i + offset + 1}</td>
            {row.map((pts, j) => (
              <Cells key={j} pts={pts} left={left[i + offset]?.[j] ?? null} />
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Cells({ pts, left }: { pts: number | null; left: number | null }) {
  return (
    <>
      <td className={styles.legPts}>{pts === null ? '' : pts === -1 ? 'Bust' : pts}</td>
      <td className={ui.muted}>{left ?? ''}</td>
    </>
  );
}

/** Per-dart entry: the three darts of this visit. */
export function DartSlots({
  darts,
  locked,
  value = (d) => d.segment * d.multiplier,
}: {
  darts: readonly { dart: Dart }[];
  locked: 'bust' | 'checkout' | null;
  /** What is shown under each dart: its score by default. */
  value?: (d: Dart, i: number) => string | number;
}) {
  return (
    <div className={styles.slots} aria-label="This visit">
      {[0, 1, 2].map((i) => {
        const d = darts[i];
        const next = !locked && i === darts.length;
        return (
          <div key={i} className={`${styles.slot} ${next ? styles.slotNext : ''}`}>
            {d ? (
              <>
                <span className={styles.slotDart}>{dartLabel(d.dart)}</span>
                <span className={`${ui.muted} ${ui.num}`}>{value(d.dart, i)}</span>
              </>
            ) : (
              <span className={ui.label}>{locked ? '' : `Dart ${i + 1}`}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
