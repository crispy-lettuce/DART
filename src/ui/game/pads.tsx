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
  locked,
  highlight,
}: {
  onDart: (d: Dart) => void;
  onUndo: () => void;
  onSubmit: () => void;
  canSubmit: boolean;
  locked: boolean;
  /** The dart the checkout route says to throw next (outlined). */
  highlight: Dart | null;
}) {
  const [ring, setRing] = useState<Ring>(1);
  const throwDart = (d: Dart) => {
    onDart(d);
    setRing(1);
  };
  return (
    <div className={styles.dartPad}>
      <div role="group" aria-label="Ring" className={styles.rings}>
        {RINGS.map((r) => (
          <button
            key={r.ring}
            type="button"
            className={styles.ring}
            aria-pressed={ring === r.ring}
            disabled={locked}
            onClick={() => setRing(r.ring)}
          >
            {r.label}
          </button>
        ))}
        <button
          type="button"
          className={`${styles.ring} ${styles.ringBull}`}
          disabled={locked}
          onClick={() => throwDart(OUTER_BULL)}
          aria-label="Outer bull, 25"
        >
          25
        </button>
        <button
          type="button"
          className={styles.ring}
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
          const hit = highlight?.segment === n && highlight.multiplier === ring;
          const name = ring === 1 ? 'Single' : ring === 2 ? 'Double' : 'Treble';
          return (
            <button
              key={n}
              type="button"
              className={`${styles.number} ${hit ? styles.numberHint : ''}`}
              disabled={locked}
              aria-label={`${name} ${n}`}
              onClick={() => throwDart({ segment: n, multiplier: ring })}
            >
              {n}
            </button>
          );
        })}
      </div>
      <div className={styles.padFoot}>
        <button type="button" className={styles.footKey} disabled={locked} onClick={() => throwDart(MISS)}>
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
        </button>
      </div>
    </div>
  );
}
