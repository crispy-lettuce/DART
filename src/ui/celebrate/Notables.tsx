import type { CSSProperties } from 'react';
import type { X01Moment, X01State } from '../../engine';
import styles from './celebrate.module.css';
import { lastVisit, matchHigh } from './data';
import { Overlay } from './Overlay';
import { NOTABLE_MS } from './useCelebrations';

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties;

/** The notable shot for the visit just entered. Closes by itself, or at a tap. */
export function Notable({
  moment,
  state,
  names,
  onDone,
}: {
  moment: X01Moment;
  state: X01State;
  names: readonly string[];
  onDone: () => void;
}) {
  const ms = NOTABLE_MS[moment];
  if (moment === 'bull') return <BullBanner state={state} names={names} ms={ms} onDone={onDone} />;
  if (moment === 'max') return <MaxOdometer state={state} names={names} ms={ms} onDone={onDone} />;
  if (moment === 'threeMisses') return <MissSlots state={state} names={names} ms={ms} onDone={onDone} />;
  if (moment === 'bust') return <BustStamp state={state} names={names} ms={ms} onDone={onDone} />;
  return <MatchHighBoard state={state} names={names} ms={ms} onDone={onDone} />;
}

interface Props {
  state: X01State;
  names: readonly string[];
  ms: number;
  onDone: () => void;
}

/** Bullseye: a red band wipes across the scoreboard with the bull and 50. */
function BullBanner({ state, names, ms, onDone }: Props) {
  const { name } = lastVisit(state, names);
  return (
    <Overlay label={`Bullseye, ${name}`} onDone={onDone} autoMs={ms} className={styles.clear}>
      <div className={styles.dim} aria-hidden="true" />
      <div className={styles.band}>
        <svg className={styles.bullMark} viewBox="-50 -50 100 100" aria-hidden="true">
          <circle r="48" fill="var(--board-green)" stroke="var(--paper)" strokeWidth="3" />
          <circle r="22" fill="var(--board-red)" stroke="var(--paper)" strokeWidth="3" />
          <circle r="7" fill="var(--paper)" />
        </svg>
        <div className={styles.bandText}>
          <span className={styles.lab}>{name} · bullseye</span>
          <span className={styles.bandWord}>BULL</span>
        </div>
        <span className={styles.bandNum}>50</span>
      </div>
    </Overlay>
  );
}

const ROLLS: Record<string, number[]> = {
  '1': [5, 2, 7, 4, 9, 0, 3, 6, 8, 1],
  '8': [3, 6, 1, 9, 2, 5, 0, 7, 4, 8],
  '0': [7, 4, 9, 1, 6, 3, 8, 2, 5, 0],
};

/** 180: three windows roll like an odometer and settle on 1-8-0. */
function MaxOdometer({ state, names, ms, onDone }: Props) {
  const { name, number } = lastVisit(state, names);
  return (
    <Overlay label={`One hundred and eighty, ${name}`} onDone={onDone} autoMs={ms} className={styles.max}>
      <span className={styles.lab}>
        {name} · visit {number}
      </span>
      <div className={styles.windows} aria-hidden="true">
        {['1', '8', '0'].map((d, i) => (
          <div key={d} className={styles.window}>
            <div className={styles.roll} style={{ '--dur': `${900 + i * 250}ms` } as CSSProperties}>
              {(ROLLS[d] ?? []).map((x, j) => (
                <div key={j} className={styles.digit}>
                  {x}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className={styles.maxWord}>
        Maximum<span className={styles.inkDot}>.</span>
      </div>
    </Overlay>
  );
}

/** Three misses (or a keyed 0): three circles each get a red cross. */
function MissSlots({ state, names, ms, onDone }: Props) {
  const { name, next } = lastVisit(state, names);
  return (
    <Overlay label={`Three misses, ${name}`} onDone={onDone} autoMs={ms} className={styles.miss}>
      <div className={styles.slots} aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className={styles.slot} style={delay(300 + i * 260)}>
            <svg viewBox="0 0 24 24">
              <path d="M5 5L19 19M19 5L5 19" pathLength={100} style={delay(150 + i * 260)} />
            </svg>
          </div>
        ))}
      </div>
      <div className={styles.missTitle}>
        Three misses<span className={styles.redDot}>.</span>
      </div>
      <span className={styles.missSub}>{next ? `No score this visit · ${next} to throw` : 'No score this visit'}</span>
    </Overlay>
  );
}

/**
 * Bust: a red BUST stamp lands on the scoreboard, which shakes (the screen adds `shake` while it
 * is up). Short, as busts are common.
 */
function BustStamp({ state, names, ms, onDone }: Props) {
  const { visit, name, next } = lastVisit(state, names);
  const back = `${name} stays on ${visit.startScore}`;
  return (
    <Overlay label={`Bust. ${back}`} onDone={onDone} autoMs={ms} className={styles.clear}>
      <div className={styles.bust}>
        <span className={styles.bustStamp} aria-hidden="true">
          BUST
        </span>
        <span className={styles.bustSub}>{next ? `${back} · ${next} to throw` : back}</span>
      </div>
    </Overlay>
  );
}

/** A new match high: it slides in at the top of the match's best visits. */
function MatchHighBoard({ state, names, ms, onDone }: Props) {
  const h = matchHigh(state, names);
  return (
    <Overlay label={`New match high, ${h.points}, ${h.name}`} onDone={onDone} autoMs={ms} className={styles.high}>
      <div className={styles.board}>
        <span className={`${styles.lab} ${styles.boardHead}`}>Highest visits this match</span>
        {h.top.map((t, i) => (
          <div key={`${t.name}-${t.visit}`} className={`${styles.row} ${t.latest ? styles.rowNew : ''}`}>
            <span className={styles.lab}>{i + 1}</span>
            <span className={styles.rowPoints}>{t.points}</span>
            <span className={styles.rowName}>{t.name}</span>
            <span className={styles.rowVisit}>{t.latest ? `Visit ${t.visit} · now` : `Visit ${t.visit}`}</span>
          </div>
        ))}
      </div>
      <div className={styles.highSide}>
        <span className={`${styles.lab} ${styles.redText}`}>New match high</span>
        <span className={styles.highNum}>{h.points}</span>
        <span className={styles.highSub}>{h.beats}</span>
      </div>
    </Overlay>
  );
}
