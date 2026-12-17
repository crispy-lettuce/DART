import type { CSSProperties } from 'react';
import styles from './celebrate.module.css';
import type { LegBest } from '../../engine';
import type { LegSplash, MatchSplash, NineSplash } from './data';
import { Overlay } from './Overlay';

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties;

const STAR = 'M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5 1.4-7.1-5.3-5 7.2-.9z';

/**
 * Leg won: black strips slam in from alternating sides, then LEG WON wipes across. A red ribbon
 * slides in under it for each personal best set in the leg. Waits for a tap.
 */
export function LegShutter({
  data,
  bests = [],
  onDone,
}: {
  data: LegSplash;
  bests?: readonly LegBest[];
  onDone: () => void;
}) {
  const pb = bests.length === 0 ? '' : `. Personal best: ${bests.map((b) => `${b.label}, ${b.value}`).join('; ')}`;
  return (
    <Overlay
      label={`${data.title === 'SET WON' ? 'Set' : 'Leg'} won by ${data.name}${pb}`}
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
        {bests.length > 0 && (
          <div className={styles.ribbons}>
            {bests.map((b, i) => (
              <div key={b.label} className={styles.ribbon} style={delay(1350 + i * 180)}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={STAR} />
                </svg>
                <span className={`${styles.lab} ${styles.ribbonTag}`}>Personal best</span>
                <span className={styles.ribbonLabel}>{b.label}</span>
                <span className={styles.ribbonValue}>{b.value}</span>
                <span className={styles.ribbonWas}>{b.was}</span>
              </div>
            ))}
          </div>
        )}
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

/** A nine-darter: the nine darts slam into a 3 × 3 grid, then NINE DARTER. Waits for a tap. */
export function NineDarter({ data, onDone }: { data: NineSplash; onDone: () => void }) {
  // One tile a dart; a typed visit has no darts, so its total takes a whole row.
  const tiles: { text: string; dart: number; wide: boolean }[] = [];
  let dart = 0;
  for (const v of data.visits) {
    if (typeof v === 'number') {
      tiles.push({ text: String(v), dart, wide: true });
      dart += 3;
    } else {
      for (const d of v) tiles.push({ text: d, dart: dart++, wide: false });
    }
  }
  return (
    <Overlay label={`Nine-darter. ${data.name} takes the leg in nine darts`} onDone={onDone} className={styles.nine}>
      <div className={styles.nineBody}>
        <div className={styles.nineGrid} aria-hidden="true">
          {tiles.map((t) => (
            <div
              key={t.dart}
              className={`${styles.nineTile} ${t.wide ? styles.nineWide : ''} ${t.dart + (t.wide ? 2 : 0) === 8 ? styles.nineLast : ''}`}
              style={delay(150 + t.dart * 130)}
            >
              {t.text}
            </div>
          ))}
        </div>
        <div className={styles.nineText}>
          <span className={`${styles.lab} ${styles.nineKicker}`}>{data.kicker}</span>
          <h1 className={styles.nineTitle}>
            NINE
            <br />
            DARTER<span className={styles.lightDot}>.</span>
          </h1>
          <div className={styles.nineName}>{data.name}</div>
          <div className={styles.nineSub}>501 in nine darts · a perfect leg</div>
        </div>
      </div>
      <div className={`${styles.foot} ${styles.footDark} ${styles.nineFoot}`}>
        <span className={styles.footScore}>{data.score}</span>
        <span className={styles.lab}>Tap to continue</span>
      </div>
    </Overlay>
  );
}
