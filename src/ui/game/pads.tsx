import { useState } from 'react';
import { type Dart, type NumberSegment, BULLSEYE, MISS, OUTER_BULL } from '../../engine';
import styles from './game.module.css';

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** Visit-total keypad. Undo deletes a typed digit first, then undoes the last visit. */
export function Keypad({
  onDigit,
  onUndo,
  onSubmit,
  disabled,
}: {
  onDigit: (d: string) => void;
  onUndo: () => void;
  onSubmit: () => void;
  disabled?: boolean;
}) {
  return (
    <div className={styles.keypad} aria-label="Keypad">
      {DIGITS.map((d) => (
        <button key={d} type="button" className={styles.key} disabled={disabled} onClick={() => onDigit(d)}>
          {d}
        </button>
      ))}
      <button type="button" className={`${styles.key} ${styles.keyUndo}`} onClick={onUndo} aria-label="Undo">
        Undo
      </button>
      <button type="button" className={styles.key} disabled={disabled} onClick={() => onDigit('0')}>
        0
      </button>
      <button
        type="button"
        className={`${styles.key} ${styles.keySubmit}`}
        disabled={disabled}
        onClick={onSubmit}
        aria-label="Submit visit"
      >
        Submit
      </button>
    </div>
  );
}

type Ring = 1 | 2 | 3;
const RINGS: { ring: Ring; label: string }[] = [
  { ring: 1, label: 'Single' },
  { ring: 2, label: 'Double' },
  { ring: 3, label: 'Treble' },
];

/**
 * Per-dart grid: pick Single/Double/Treble, then a number. The ring goes back to
 * Single after each dart. 25 and 50 are entered directly.
 */
export function DartPad({
  onDart,
  onUndo,
  onSubmit,
  canSubmit,
  missesToAdd,
  locked,
  highlight,
}: {
  onDart: (d: Dart) => void;
  onUndo: () => void;
  onSubmit: () => void;
  canSubmit: boolean;
  /** Darts not yet entered that Submit will count as misses (0 when none). */
  missesToAdd: number;
  locked: boolean;
  /** The dart the checkout route says to throw next (outlined). */
  highlight: Dart | null;
}) {
  const [ring, setRing] = useState<Ring>(1);
  const throwDart = (d: Dart) => {
    onDart(d);
    setRing(1);
  };
  // Outline the ring the suggested dart needs, until it is selected; then the number.
  const onNumber = highlight !== null && highlight.segment !== 0 && highlight.segment !== 25;
  const ringHint = (r: Ring) => !locked && onNumber && highlight.multiplier === r && ring !== r;
  const bullHint = (m: 1 | 2) => !locked && highlight?.segment === 25 && highlight.multiplier === m;
  return (
    <div className={styles.dartPad}>
      <div role="group" aria-label="Ring" className={styles.rings}>
        {RINGS.map((r) => (
          <button
            key={r.ring}
            type="button"
            className={`${styles.ring} ${ringHint(r.ring) ? styles.numberHint : ''}`}
            data-hint={ringHint(r.ring) || undefined}
            aria-pressed={ring === r.ring}
            disabled={locked}
            onClick={() => setRing(r.ring)}
          >
            {r.label}
          </button>
        ))}
        <button
          type="button"
          className={`${styles.ring} ${styles.ringBull} ${bullHint(1) ? styles.numberHint : ''}`}
          data-hint={bullHint(1) || undefined}
          disabled={locked}
          onClick={() => throwDart(OUTER_BULL)}
          aria-label="Outer bull, 25"
        >
          25
        </button>
        <button
          type="button"
          className={`${styles.ring} ${bullHint(2) ? styles.numberHint : ''}`}
          data-hint={bullHint(2) || undefined}
          disabled={locked}
          onClick={() => throwDart(BULLSEYE)}
          aria-label="Bull, 50"
        >
          50
        </button>
      </div>
      <div className={styles.numbers} aria-label="Numbers">
        {Array.from({ length: 20 }, (_, i) => {
          const n = (i + 1) as NumberSegment;
          const hit = !locked && highlight?.segment === n && highlight.multiplier === ring;
          const name = ring === 1 ? 'Single' : ring === 2 ? 'Double' : 'Treble';
          return (
            <button
              key={n}
              type="button"
              className={`${styles.number} ${hit ? styles.numberHint : ''}`}
              data-hint={hit || undefined}
              disabled={locked}
              aria-label={`${name} ${n}`}
              onClick={() => throwDart({ segment: n, multiplier: ring })}
            >
              {n}
            </button>
          );
        })}
      </div>
      <PadFoot
        locked={locked}
        onMiss={() => throwDart(MISS)}
        onUndo={onUndo}
        onSubmit={onSubmit}
        canSubmit={canSubmit}
        missesToAdd={missesToAdd}
      />
    </div>
  );
}

/** Miss, Undo and Submit, shared by the dart grid and the board. */
export function PadFoot({
  locked,
  onMiss,
  onUndo,
  onSubmit,
  canSubmit,
  missesToAdd,
}: {
  locked: boolean;
  onMiss: () => void;
  onUndo: () => void;
  onSubmit: () => void;
  canSubmit: boolean;
  missesToAdd: number;
}) {
  return (
    <div className={styles.padFoot}>
      <button type="button" className={styles.footKey} disabled={locked} onClick={onMiss}>
        Miss
      </button>
      <button type="button" className={`${styles.footKey} ${styles.keyUndo}`} onClick={onUndo} aria-label="Undo">
        Undo
      </button>
      <button
        type="button"
        className={`${styles.footKey} ${styles.keySubmit}`}
        disabled={!canSubmit}
        onClick={onSubmit}
        aria-label="Submit visit"
      >
        Submit
        {missesToAdd > 0 && (
          <span className={styles.footNote}>
            +{missesToAdd} miss{missesToAdd === 1 ? '' : 'es'}
          </span>
        )}
      </button>
    </div>
  );
}
