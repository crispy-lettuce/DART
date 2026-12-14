import type { DartEvent, GameEvent, ResolvedEvent, VisitEvent } from './events';

const isInput = (e: ResolvedEvent): e is (DartEvent | VisitEvent) & { part?: number } =>
  e.kind === 'dart' || e.kind === 'visit';

/**
 * Applies undo, correction and truncate events to a log and returns the events that
 * are still in effect, in play order. The log itself is never changed.
 *
 * - **undo** removes the latest dart or keypad visit, and anything after it (a Submit,
 *   so a submitted visit re-opens without that dart). With nothing to undo it does nothing.
 * - **correction** replaces the target darts or visit in place. The replacement keeps the
 *   thrower of the first target: edits never change who threw a dart.
 * - **truncate** drops every effective event after the one with `afterSeq`.
 *
 * Throws if sequence numbers are not strictly increasing.
 */
export function resolve<S>(log: readonly GameEvent<S>[]): ResolvedEvent<S>[] {
  const out: ResolvedEvent<S>[] = [];
  let lastSeq = -Infinity;
  for (const e of log) {
    if (!(e.seq > lastSeq)) throw new Error(`Event seq ${e.seq} is not after ${lastSeq}`);
    lastSeq = e.seq;
    switch (e.kind) {
      case 'undo': {
        const i = out.findLastIndex(isInput);
        if (i >= 0) out.length = i;
        break;
      }
      case 'truncate': {
        const i = out.findLastIndex((x) => x.seq === e.afterSeq);
        if (i >= 0) out.length = i + 1;
        break;
      }
      case 'correction': {
        const targets = new Set(e.targets);
        const first = out.findIndex((x) => isInput(x) && targets.has(x.seq));
        const firstEvent = out[first];
        if (firstEvent === undefined || !isInput(firstEvent)) break;
        const thrower = firstEvent.throwerPlayerId === undefined ? {} : { throwerPlayerId: firstEvent.throwerPlayerId };
        // The replacement keeps the time of the throw it replaces, not the time of the edit, so that
        // fixing a score later doesn't stretch the leg it was in (timings read this).
        const when = firstEvent.createdAt ?? e.createdAt;
        const meta = { seq: e.seq, ...(when === undefined ? {} : { createdAt: when }) };
        const r = e.replacement;
        const replacement: ResolvedEvent<S>[] =
          'total' in r
            ? [{ kind: 'visit', ...meta, ...thrower, ...r }]
            : r.darts.map((dart, part) => ({ kind: 'dart', ...meta, part, ...thrower, dart }));
        const kept = out.filter((x, i) => i < first || !(isInput(x) && targets.has(x.seq)));
        kept.splice(first, 0, ...replacement);
        out.length = 0;
        out.push(...kept);
        break;
      }
      default:
        out.push(e);
    }
  }
  return out;
}
