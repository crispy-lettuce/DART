import type { CSSProperties } from 'react';
import type { CricketMoment, KillerMoment } from '../../engine';
import { Marks, targetLabel } from '../cricket/Marks';
import styles from './celebrate.module.css';
import { Overlay } from './Overlay';

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties;

/** How long the Cricket and Killer moments stay up before closing by themselves. */
export const CRICKET_MS = 2600;
export const KILLER_MS = 2400;

/**
 * Cricket, nine marks: the board stays in view (with the new marks on it) while a panel slides in
 * with each target's closed mark drawing in, then a big 9. A white horse says so.
 */
export function NineMarks({ moment, name, onDone }: { moment: CricketMoment; name: string; onDone: () => void }) {
  const hits = moment.targets.map((t) => (t === 25 ? 'Bull' : `T${t}`));
  return (
    <Overlay
      label={`Nine marks, ${name}${moment.whiteHorse ? '. A white horse' : ''}`}
      onDone={onDone}
      autoMs={CRICKET_MS}
      className={styles.clear}
    >
      <div className={styles.marksPanel}>
        <span className={`${styles.lab} ${styles.marksKicker}`}>{name}</span>
        <div className={styles.marksHits} aria-hidden="true">
          {moment.targets.map((t, i) => (
            <span key={i} className={styles.marksHit} style={delay(350 + i * 300)}>
              <Marks n={3} size={44} />
              <span>{targetLabel(t)}</span>
            </span>
          ))}
        </div>
        <div className={styles.marksNine}>9</div>
        <div className={styles.marksWord}>
          marks<span className={styles.lightDot}>.</span>
        </div>
        <span className={styles.marksSub}>
          {hits.join(' · ')}
          {moment.whiteHorse && (
            <>
              <br />A white horse
            </>
          )}
        </span>
      </div>
    </Overlay>
  );
}

/** Killer: a red flood from the centre, a crosshair spins onto the player's number, then KILLER. */
export function NewKiller({ moment, name, onDone }: { moment: KillerMoment; name: string; onDone: () => void }) {
  return (
    <Overlay
      label={`${name} is a Killer${moment.regained ? ' again' : ''}`}
      onDone={onDone}
      autoMs={KILLER_MS}
      className={styles.killer}
    >
      <div className={styles.flood} aria-hidden="true" />
      <div className={styles.killerBody}>
        <div className={styles.crosshair} aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="3" className={styles.crossDot} />
            <path d="M12 0v6M12 18v6M0 12h6M18 12h6" />
          </svg>
          <span className={styles.crossNum}>{moment.number}</span>
        </div>
        <div className={styles.killerText}>
          <span className={`${styles.lab} ${styles.killerKicker}`}>
            {name} hits {moment.dart}
          </span>
          <span className={styles.killerWord}>KILLER</span>
          <span className={styles.killerSub}>
            {moment.regained ? `${name} is a Killer again` : `${name} can now take lives`}
          </span>
        </div>
      </div>
    </Overlay>
  );
}
