import type { X01State } from './game';

/**
 * How long legs and matches took, worked out from the times the app stamped on each entry.
 * Pure: it only reads the times already in the state, never a clock.
 *
 * - **Playing time** adds up the gaps between entries but counts any single gap as at most
 *   `PAUSE_CAP_MS`, so a break, a phone put down or a match left open overnight doesn't make a
 *   leg look hours long. **Wall time** is the plain difference between the first and last times.
 * - A leg starts at its first dart. If the leg was typed on the keypad, so no dart time exists,
 *   it starts when the previous leg ended (the first leg: when the match was set up).
 * - A corrected visit keeps the time of the throw it replaced, so editing a score later doesn't
 *   change how long the leg took (see `resolve`).
 * - Undone darts leave no trace, so their time falls into the gap before the next entry.
 */
export const PAUSE_CAP_MS = 5 * 60_000;

export interface LegTime {
  readonly legIndex: number;
  readonly setNo: number;
  readonly legNo: number;
  /** Participant index, or null while the leg is still being played. */
  readonly winner: number | null;
  readonly startedAt: number;
  readonly endedAt: number;
  /** Milliseconds from the start to the last entry, breaks included. */
  readonly wall: number;
  /** Milliseconds, with every gap capped at `PAUSE_CAP_MS`. */
  readonly playing: number;
}

export interface X01Timing {
  readonly startedAt: number;
  readonly endedAt: number;
  readonly wall: number;
  /** Includes the gaps between legs, each capped. */
  readonly playing: number;
  /** Legs that have at least one timed visit, in play order. */
  readonly legs: readonly LegTime[];
  /**
   * Per participant: visits entered dart by dart, and the time they took from first dart to Submit
   * (each capped). Keypad visits aren't counted: their time can't be told from the previous entry.
   */
  readonly pace: readonly { readonly visits: number; readonly ms: number }[];
}

const capped = (from: number, to: number): number => Math.min(Math.max(to - from, 0), PAUSE_CAP_MS);

/** Timings for a replayed match, or null if it carries no times (a log made before times were kept). */
export function x01Timing(state: X01State): X01Timing | null {
  const pace = state.participants.map(() => ({ visits: 0, ms: 0 }));
  const legs: LegTime[] = [];
  let first: number | undefined;
  let last: number | undefined;
  let playing = 0;
  for (const leg of state.legs) {
    const stamps = leg.visits.flatMap((v) => [v.startedAt, v.endedAt]).filter((t): t is number => t !== undefined);
    if (stamps.length === 0) continue;
    const startedAt = leg.visits[0]?.startedAt ?? last ?? state.createdAt ?? stamps[0]!;
    let at = startedAt;
    let legPlaying = 0;
    for (const t of stamps) {
      legPlaying += capped(at, t);
      at = Math.max(at, t);
    }
    const endedAt = at;
    if (last !== undefined) playing += capped(last, startedAt);
    playing += legPlaying;
    for (const v of leg.visits) {
      const p = pace[v.participant];
      if (p && v.startedAt !== undefined && v.endedAt !== undefined) {
        p.visits++;
        p.ms += capped(v.startedAt, v.endedAt);
      }
    }
    legs.push({
      legIndex: leg.legIndex,
      setNo: leg.setNo,
      legNo: leg.legNo,
      winner: leg.winner,
      startedAt,
      endedAt,
      wall: endedAt - startedAt,
      playing: legPlaying,
    });
    first ??= startedAt;
    last = endedAt;
  }
  if (first === undefined || last === undefined) return null;
  return { startedAt: first, endedAt: last, wall: last - first, playing, legs, pace };
}

/** A duration as "4:12", or "1:04:12" from an hour up. */
export function clockText(ms: number): string {
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
