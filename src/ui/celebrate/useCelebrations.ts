import { useEffect, useRef, useState } from 'react';
import { type X01Moment, type X01State, latestMoment } from '../../engine';

/**
 * The leg and match splashes: shown for a leg or match that finishes while this screen is open,
 * never for one already finished when it opened. Undo lowers the counts, so an undone finish
 * can be celebrated again.
 */
export function useSplashes(completed: number, finished: boolean, on: boolean) {
  const [legAck, setLegAck] = useState<number | null>(null);
  const [matchAck, setMatchAck] = useState<boolean | null>(null);

  const legs = legAck === null ? completed : Math.min(legAck, completed);
  if (legs !== legAck) setLegAck(legs);
  const match = matchAck === null ? finished : matchAck && finished;
  if (match !== matchAck) setMatchAck(match);

  return {
    leg: on && !finished && legAck !== null && completed > legAck,
    match: on && finished && matchAck === false,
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
};

/**
 * The notable shot for the visit just entered (X01). Visits already on the scoresheet when the
 * screen opened are never shown; an undo or the next visit takes it away.
 */
export function useNotable(state: X01State, on: boolean) {
  const count = state.legs.reduce((n, l) => n + l.visits.length, 0);
  const seen = useRef<number | null>(null);
  const [shown, setShown] = useState<{ moment: X01Moment; count: number } | null>(null);

  useEffect(() => {
    const before = seen.current;
    seen.current = count;
    if (before === null || count === before) return;
    const moment = on && count > before ? latestMoment(state) : null;
    setShown(moment ? { moment, count } : null);
    // Only a change in the number of visits matters; the rest of the state is read as it is then.
  }, [count]);

  return {
    moment: shown?.count === count ? shown.moment : null,
    key: shown?.count ?? 0,
    dismiss: () => setShown(null),
  };
}
