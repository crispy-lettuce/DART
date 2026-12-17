import type { CSSProperties } from 'react';
import styles from './celebrate.module.css';
import type { LegSplash, MatchSplash } from './data';
import { Overlay } from './Overlay';

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties;

/** Leg won: black strips slam in from alternating sides, then LEG WON wipes across. Waits for a tap. */
export function LegShutter({ data, onDone }: { data: LegSplash; onDone: () => void }) {
  return (
    <Overlay
      label={`${data.title === 'SET WON' ? 'Set' : 'Leg'} won by ${data.name}`}
      onDone={onDone}
      className={styles.shutter}
    >
      <div className={styles.strips} aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className={styles.strip} style={delay(i * 45)} />
        ))}
      </div>
      <div className={styles.shutterBody}>
        <span className={`${styles.lab} ${styles.shutterKicker}`}>{data.kicker}</span>
        <h1 className={styles.shutterTitle}>{data.title}</h1>
        <div className={styles.shutterName}>{data.name}</div>
        <div className={styles.shutterDetail}>{data.detail}</div>
      </div>
      <div className={`${styles.foot} ${styles.footDark}`}>
        <span className={styles.footScore}>{data.score}</span>
        <span className={styles.lab}>Tap to continue</span>
      </div>
    </Overlay>
  );
}

/** Match won: each leg (or set) grows up in turn with the running score, then the result. Waits for a tap. */
export function MatchLegByLeg({ data, onDone }: { data: MatchSplash; onDone: () => void }) {
  const n = data.columns.length;
  const step = Math.min(280, Math.round(1100 / Math.max(n, 1)));
  const end = 200 + n * step + 150;
  return (
    <Overlay label={data.headline} onDone={onDone} className={`${styles.legs} ${n > 7 ? styles.compact : ''}`}>
      <div className={styles.legsHead}>
        <span className={styles.lab}>{data.kicker}</span>
      </div>
      <div className={styles.cols}>
        {data.columns.map((c, i) => (
          <div key={c.label} className={styles.col}>
            <span className={`${styles.lab} ${styles.colLabel}`}>{c.label}</span>
            <div className={`${styles.bar} ${c.mine ? styles.barMine : ''}`} style={delay(200 + i * step)}>
              <span className={styles.barName}>{c.name}</span>
              <span className={styles.barDetail}>
                <span className={styles.lab}>{c.detailLabel}</span>
                <span className={styles.barValue}>{c.detail}</span>
              </span>
            </div>
            <span className={styles.running} style={delay(400 + i * step)}>
              {c.running}
            </span>
          </div>
        ))}
      </div>
      <div className={styles.headline} style={delay(end)}>
        <h1 className={styles.headlineText}>{data.headline}</h1>
        <span className={styles.lab}>Tap to continue</span>
      </div>
    </Overlay>
  );
}
