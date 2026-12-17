import { useEffect, useRef, useState } from 'react';
import { type X01Moment, type X01State, latestMoment } from '../../engine';

/**
 * Something to show for the turn just entered, worked out when `count` (visits so far) goes up.
 * Turns already entered when the screen opened are never shown; an undo or the next turn takes it
 * away.
 */
export function useLatest<T>(count: number, on: boolean, compute: () => T | null) {
  const seen = useRef<number | null>(null);
  const [shown, setShown] = useState<{ value: T; count: number } | null>(null);

  useEffect(() => {
    const before = seen.current;
    seen.current = count;
    if (before === null || count === before) return;
    const value = on && count > before ? compute() : null;
    setShown(value === null ? null : { value, count });
    // Only a change in the count matters; the rest of the state is read as it is then.
  }, [count]);

  return {
    value: shown?.count === count ? shown.value : null,
    key: shown?.count ?? 0,
    dismiss: () => setShown(null),
  };
}

/**
 * The leg and match splashes: shown for a leg or match that finishes while this screen is open,
 * never for one already finished when it opened. Undo lowers the counts, so an undone finish
 * can be celebrated again.
 */
export function useSplashes(completed: number, finished: boolean, on: boolean, finalLegFirst = false) {
  const [legAck, setLegAck] = useState<number | null>(null);
  const [matchAck, setMatchAck] = useState<boolean | null>(null);

  const legs = legAck === null ? completed : Math.min(legAck, completed);
  if (legs !== legAck) setLegAck(legs);
  const match = matchAck === null ? finished : matchAck && finished;
  if (match !== matchAck) setMatchAck(match);

  // The deciding leg normally goes straight to the match splash; a special one (a nine-darter or
  // a personal best) gets its own splash first.
  const leg = on && (!finished || finalLegFirst) && legAck !== null && completed > legAck;
  return {
    leg,
    match: on && finished && matchAck === false && !leg,
    ackLeg: () => setLegAck(completed),
    ackMatch: () => {
      setMatchAck(true);
      setLegAck(completed);
    },
  };
}

/** How long each notable shot stays up before closing by itself. */
export const NOTABLE_MS: Record<X01Moment, number> = {
  max: 2600,
  bull: 1900,
  matchHigh: 2300,
  threeMisses: 2100,
  bust: 1300,
};

/** The notable shot for the visit just entered (X01). */
export function useNotable(state: X01State, on: boolean) {
  const count = state.legs.reduce((n, l) => n + l.visits.length, 0);
  const latest = useLatest(count, on, () => latestMoment(state));
  return { moment: latest.value, key: latest.key, dismiss: latest.dismiss };
}
