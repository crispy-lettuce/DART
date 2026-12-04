import { useState } from 'react';
import {
  BOT_MAX_AVERAGE,
  BOT_MAX_CHECKOUT,
  BOT_MAX_LEVEL,
  BOT_MIN_AVERAGE,
  BOT_MIN_CHECKOUT,
  BOT_MIN_LEVEL,
  type BotSpec,
  botId,
  botName,
  levelInfo,
} from '../../engine';
import { Segmented } from '../components/Segmented';
import { Sheet } from '../components/Sheet';
import ui from '../ui.module.css';
import styles from './BotSheet.module.css';
import type { Seat } from './setupParts';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n) || lo));

/** Chooses a DartBot to play against: one of 20 levels, or a custom average and checkout percentage. */
export function BotSheet({ onAdd, onBack }: { onAdd: (s: Seat) => void; onBack: () => void }) {
  const [mode, setMode] = useState<'level' | 'custom'>('level');
  const [level, setLevel] = useState(8);
  const [average, setAverage] = useState(60);
  const [finishAuto, setFinishAuto] = useState(true);
  const [finish, setFinish] = useState(25);

  const spec: BotSpec =
    mode === 'level'
      ? { kind: 'level', level }
      : {
          kind: 'custom',
          average: clamp(average, BOT_MIN_AVERAGE, BOT_MAX_AVERAGE),
          checkoutPct: finishAuto ? null : clamp(finish, BOT_MIN_CHECKOUT, BOT_MAX_CHECKOUT),
        };
  const info = levelInfo(level);

  return (
    <Sheet title="Add DartBot" onClose={onBack}>
      <Segmented<'level' | 'custom'>
        label="DartBot type"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'level', label: 'Level' },
          { value: 'custom', label: 'Custom' },
        ]}
      />
      {mode === 'level' ? (
        <>
          <label className={styles.field}>
            <span className={ui.label}>
              Level <strong data-testid="bot-level">{level}</strong> of {BOT_MAX_LEVEL}
            </span>
            <input
              type="range"
              min={BOT_MIN_LEVEL}
              max={BOT_MAX_LEVEL}
              step={1}
              value={level}
              aria-label="Level"
              aria-valuetext={`Level ${level}`}
              onChange={(e) => setLevel(Number(e.target.value))}
              className={styles.range}
            />
          </label>
          <p style={{ margin: 0 }} data-testid="bot-preview">
            Averages about <strong>{Math.round(info.target)}</strong> a three-dart visit, and finishes about{' '}
            <strong>{Math.round(info.checkoutPct)}%</strong> of the doubles it throws at.
          </p>
          <p className={ui.muted} style={{ margin: 0 }}>
            Level 1 averages about 20 and level 20 about 110. The figures come from simulating thousands of legs.
          </p>
        </>
      ) : (
        <>
          <label className={styles.field}>
            <span className={ui.label}>
              Three-dart average ({BOT_MIN_AVERAGE} to {BOT_MAX_AVERAGE})
            </span>
            <input
              className={ui.input}
              type="number"
              inputMode="numeric"
              min={BOT_MIN_AVERAGE}
              max={BOT_MAX_AVERAGE}
              value={average}
              aria-label="Average"
              onChange={(e) => setAverage(Number(e.target.value))}
            />
          </label>
          <Segmented<'auto' | 'set'>
            label="Checkout"
            value={finishAuto ? 'auto' : 'set'}
            onChange={(v) => setFinishAuto(v === 'auto')}
            options={[
              { value: 'auto', label: 'Fits the average' },
              { value: 'set', label: 'Set it' },
            ]}
          />
          {!finishAuto && (
            <label className={styles.field}>
              <span className={ui.label}>
                Checkout % ({BOT_MIN_CHECKOUT} to {BOT_MAX_CHECKOUT})
              </span>
              <input
                className={ui.input}
                type="number"
                inputMode="numeric"
                min={BOT_MIN_CHECKOUT}
                max={BOT_MAX_CHECKOUT}
                value={finish}
                aria-label="Checkout percentage"
                onChange={(e) => setFinish(Number(e.target.value))}
              />
            </label>
          )}
          <p className={ui.muted} style={{ margin: 0 }}>
            A set checkout percentage changes only how well it hits doubles, so its average can move a little from the
            target.
          </p>
        </>
      )}
      <button
        type="button"
        className={ui.inverse}
        onClick={() => onAdd({ id: botId(spec, crypto.randomUUID().slice(0, 6)), name: botName(spec), guest: true })}
      >
        Add {botName(spec)}
      </button>
      <button type="button" className={ui.button} onClick={onBack}>
        Back
      </button>
    </Sheet>
  );
}
